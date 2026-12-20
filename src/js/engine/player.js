// Preview playback: keeps one media element per clip in sync with the timeline clock,
// routes clip audio through effect chains, and drives the compositor.
import { store, mediaById, projectDuration } from '../state.js';
import { fileUrl, hexToRgb } from '../util.js';
import { visualSource, visualStack, sortedByTrack, audibleAt, sourceTime, videoFrameSample, clipGain } from './scene.js';
import { buildChain, canBufferPreview, decodeFile } from './audio.js';
import { duckGain } from './duck.js';
import { images, playPath } from './media.js';
import { BLEND_MODES } from './renderer.js';
import { nativePlacement } from './native-composition.js';

const START_TIMEOUT = 1600;
const PREVIEW_LOOKAHEAD = 1.25;
const PREVIEW_FRAME_LAG = 0.15;
const TRANSITION_FRAME_LAG = 0.25;

function previewVideos(project, time, byTrack) {
  const clips = new Map();
  for (const { state } of visualStack(project, time, byTrack)) {
    for (const layer of [state.a, state.b]) {
      const clip = visualSource(layer);
      if (clip?.type === 'video') clips.set(clip.id, clip);
    }
  }
  return clips;
}

export class Player {
  constructor(compositor) {
    this.comp = compositor;
    this.actx = new AudioContext({ latencyHint: 'interactive' });
    this.master = this.actx.createGain();
    this.analyser = this.actx.createAnalyser();
    this.analyser.fftSize = 1024;
    this.master.connect(this.analyser);
    this.analyser.connect(this.actx.destination);
    this.els = new Map(); // clipId -> entry
    this.previewSerial = 0;
    this.nativePreviewEpoch = 0;
    this.preview = new Map();
    this.exact = new Map();
    this.exactTimers = new Map();
    this.raf = 0;
    this.renderQueued = false;
    this.scale = 0.5;
    this.loopRange = null;
    this.onFrame = null;
    this.startPending = null;
    this.scrubbing = false;
    this.previewWaiting = false;
  }

  // ---------- media elements ----------
  entry(c) {
    let e = this.els.get(c.id);
    const m = c.mediaId ? mediaById(c.mediaId) : null;
    if (!m || m.missing) { if (e) this.dropEntry(c.id); return null; }
    const wantVideo = c.type === 'video';
    const audioPath = c.audioFx?.denoisePath || null;
    const srcPath = playPath(m);
    const library = !!m.library && !wantVideo && !audioPath && (c.speed || 1) === 1;
    if (e && (e.library !== library || e.srcPath !== srcPath || e.audioPath !== audioPath)) { this.dropEntry(c.id); e = null; }
    if (e) return e;
    e = { library, clipId: c.id, srcPath, audioPath, v: null, a: null, gain: this.actx.createGain(), chain: null, fxKey: '' };
    e.gain.connect(this.master);
    if (wantVideo) {
      const v = document.createElement('video');
      v.preload = 'auto';
      v.playsInline = true;
      if (c.embedded) v.muted = true;
      v.src = fileUrl(srcPath);
      v.preservesPitch = true;
      v.addEventListener('seeked', () => this.requestRender());
      v.addEventListener('loadeddata', () => this.requestRender());
      v.addEventListener('error', () => this.requestRender());
      e.v = v;
    }
    const soundPath = audioPath || (c.type === 'audio' ? srcPath : null);
    if (soundPath && !library) {
      const a = new Audio();
      a.preload = 'auto';
      a.src = fileUrl(soundPath);
      a.preservesPitch = true;
      e.a = a;
      if (e.v) e.v.muted = true;
    }
    const sound = e.a || e.v;
    if (sound) {
      try { e.node = this.actx.createMediaElementSource(sound); } catch { e.node = null; }
    }
    // WebKitGTK can stall the media clock after a seek. Share the decoded
    // waveform buffer with Web Audio rather than seeking the audio track on
    // every preview tick. The element remains available for pitch correction.
    if (library) {
      e.bufferPending = true;
      decodeFile(srcPath).then(buffer => { e.buffer = buffer; }).finally(() => { e.bufferPending = false; });
    } else if (!c.embedded && window.native.decodeFrame && /Linux/.test(navigator.userAgent) && m.hasAudio !== false) {
      const path = soundPath || srcPath;
      canBufferPreview(path, m.duration).then(ok => {
        if (ok && this.els.get(c.id) === e) decodeFile(path).then(buffer => { e.buffer = buffer; });
      });
    }
    this.els.set(c.id, e);
    return e;
  }
  dropEntry(id) {
    const e = this.els.get(id);
    if (!e) return;
    this.stopBuffer(e);
    for (const el of [e.v, e.a]) if (el) { el.pause(); el.removeAttribute('src'); el.load(); }
    try { e.node?.disconnect(); } catch { /* */ }
    e.chain?.dispose();
    try { e.gain.disconnect(); } catch { /* */ }
    this.els.delete(id);
    this.comp.dropTexture('c:' + id);
  }
  fxChain(e, c) {
    const key = JSON.stringify(c.audioFx || {});
    if (e.fxKey === key && e.chain) return;
    e.fxKey = key;
    try { e.node?.disconnect(); } catch { /* */ }
    e.chain?.dispose();
    this.stopBuffer(e);
    e.chain = buildChain(this.actx, c.audioFx);
    e.node?.connect(e.chain.input);
    e.chain.output.connect(e.gain);
  }

  stopBuffer(e) {
    if (!e.playhead) return;
    e.playhead.source.stop();
    e.playhead.source.disconnect();
    e.playhead = null;
  }

  syncBuffer(e, want) {
    const now = this.actx.currentTime;
    if (e.playhead && Math.abs(now - e.playhead.origin - want) < 0.09) return;
    this.stopBuffer(e);
    if (want >= e.buffer.duration) return;
    const source = this.actx.createBufferSource();
    source.buffer = e.buffer;
    source.connect(e.chain.input);
    source.start(now, want);
    e.playhead = { source, origin: now - want };
  }

  nativePreviewPlan(t, byTrack) {
    // Validation switch for the single-video pilot. The normal preview path
    // stays in place until presentation is verified on every desktop platform.
    if (window.__currentNativePreview !== true || this.nativePreviewUnavailable ||
        !window.native.previewGpuFrame || this.suspended) return null;
    const project = store.project;
    const stack = visualStack(project, t, byTrack);
    if (stack.length !== 1 || stack[0].state.tr) return null;
    const clip = stack[0].state.a;
    const media = clip?.type === 'video' && mediaById(clip.mediaId);
    if (!media?.width || !media.height || media.missing) return null;
    const width = Math.max(2, Math.round(project.width * this.scale / 2) * 2);
    const height = Math.max(2, Math.round(project.height * this.scale / 2) * 2);
    if (width * height > 1920 * 1080) return null;
    const placement = nativePlacement(clip, t, width, height, media.width, media.height);
    if (!placement) return null;
    const background = hexToRgb(project.background || '#000000');
    if (!background.every(Number.isFinite)) return null;
    const blend = Math.max(0, BLEND_MODES.indexOf(clip.blend));
    const fps = store.playing ? Math.min(30, project.fps || 30) : project.fps || 30;
    const { time } = videoFrameSample(clip, Math.max(0, Math.floor(t * fps + 1e-7)) / fps, media.duration, fps);
    const key = JSON.stringify([this.nativePreviewEpoch, playPath(media), width, height, background, blend, placement]);
    // Playback may display a completed frame a few ticks behind the audio
    // clock. Paused scrubbing still requires the requested frame exactly.
    const maxLag = store.playing ? 3 * (clip.speed || 1) / fps : 0;
    return { id: clip.id, size: [width, height], time, maxLag, background, blend, placement, key };
  }

  async decodePreview(request, plan) {
    if (plan) {
      try {
        const pixels = await window.native.previewGpuFrame({
          size: plan.size, background: plan.background, preview: true,
          tracks: [{ left: { source: { kind: 'video', ...request }, ...plan.placement },
            blend: plan.blend, transition: 0, progress: 0 }],
        });
        if (pixels === false) this.nativePreviewUnavailable = true;
        if (pixels && pixels.byteLength === plan.size[0] * plan.size[1] * 4) {
          return { native: { pixels, time: request.time, key: plan.key } };
        }
      } catch (error) {
        console.warn('Native compositor preview fell back:', String(error));
      }
    }
    return { el: await window.native.decodeFrame(request) };
  }

  // One outstanding decode per visible clip. Animation ticks never queue
  // behind FFmpeg. When a result arrives, request the newest position next.
  previewAt(t, byTrack, prefetch) {
    if (!window.native.decodeFrame || this.suspended) return;
    const p = store.project;
    const fps = store.playing ? Math.min(30, p.fps || 30) : p.fps || 30;
    const native = this.nativePreviewPlan(t, byTrack);
    const visible = previewVideos(p, t, byTrack);
    const requests = [...visible.values()].map((clip) => ({ clip, at: t }));
    if (prefetch) {
      const upcoming = [];
      for (const track of p.tracks) {
        if (track.kind !== 'video' || track.hidden) continue;
        const clips = byTrack.get(track.id) || [];
        for (let i = 0; i < clips.length; i++) {
          const item = clips[i];
          if (item.start <= t || item.start - (item.tIn?.duration || 0) / 2 > t + PREVIEW_LOOKAHEAD) continue;
          const clip = visualSource(item);
          if (clip?.type !== 'video' || visible.has(clip.id)) continue;
          const prev = clips[i - 1];
          const adjacent = prev && Math.abs(prev.start + prev.duration - item.start) < 0.01;
          const lead = adjacent && item.tIn ? Math.min(item.tIn.duration, prev.duration * 2, item.duration) / 2 : 0;
          const at = item.start - lead;
          if (at > t && at <= t + PREVIEW_LOOKAHEAD) upcoming.push({ clip, at });
        }
      }
      requests.push(...upcoming.sort((a, b) => a.at - b.at).slice(0, 2));
    }
    const active = new Set();
    for (const { clip: c, at } of requests) {
      const m = mediaById(c.mediaId);
      if (!m?.width || !m.height || m.missing) continue;
      active.add(c.id);
      const sample = videoFrameSample(c, Math.max(0, Math.floor(at * fps + 1e-7)) / fps, m.duration, fps);
      const { time } = sample;
      const scale = Math.min(1, Math.max(p.width * this.scale / m.width, p.height * this.scale / m.height));
      const width = Math.max(1, Math.round(m.width * scale));
      const height = Math.max(1, Math.round(m.height * scale));
      const path = playPath(m);
      let slot = this.preview.get(c.id);
      if (!slot || slot.path !== path || slot.width !== width || slot.height !== height) {
        this.releasePreview(c.id);
        slot = { path, width, height, id: 'preview-' + c.id + '-' + (++this.previewSerial) };
        this.preview.set(c.id, slot);
      }
      // During an overlap, a slightly older picture lets the transition keep
      // moving while the two decoders catch up. Scrubbing still settles exactly.
      slot.maxLag = visible.size > 1 ? TRANSITION_FRAME_LAG : PREVIEW_FRAME_LAG;
      slot.want = time;
      const plan = native?.id === c.id ? native : null;
      const nativeReady = plan && slot.native?.time === time && slot.native.key === plan.key;
      if (slot.pending || slot.failed || nativeReady || (!plan && slot.frame?.time === time) ||
          (plan && slot.failedPlan?.time === time && slot.failedPlan.key === plan.key)) continue;
      clearTimeout(slot.idle);
      slot.pending = true;
      const request = { id: slot.id, path, width, height, ...sample };
      this.decodePreview(request, plan)
        .then(result => {
          if (this.preview.get(c.id) !== slot) return;
          if (result.native) slot.native = result.native;
          else {
            slot.frame = { el: result.el, w: m.width, h: m.height, time };
            if (plan) slot.failedPlan = { time, key: plan.key };
          }
          if (!store.playing) this.requestRender();
        }).catch(err => {
          slot.failed = true;
          console.warn('Using the media element for preview:', String(err));
          this.requestRender();
        }).finally(() => {
          slot.pending = false;
          if (this.preview.get(c.id) !== slot) window.native.decodeClose(slot.id).catch(console.warn);
          else slot.idle = setTimeout(() => window.native.decodeClose(slot.id).catch(console.warn), 1200);
        });
    }
    for (const id of this.preview.keys()) if (!active.has(id)) this.releasePreview(id);
  }

  releasePreview(id) {
    const slot = this.preview.get(id);
    if (!slot) return;
    this.preview.delete(id);
    clearTimeout(slot.idle);
    if (!slot.pending) window.native.decodeClose(slot.id).catch(console.warn);
  }

  // Frame source for the compositor.
  source = (c) => {
    if (mediaById(c.mediaId)?.missing) return null;
    if (c.type === 'image') {
      const img = images.get(c.mediaId);
      return img ? { el: img, w: img.naturalWidth, h: img.naturalHeight } : null;
    }
    const exact = this.exact.get(c.id);
    if (exact) return exact;
    const slot = this.preview.get(c.id);
    const advancing = store.playing && !this.startPending;
    const maxLag = slot?.maxLag ?? PREVIEW_FRAME_LAG;
    const frameLag = advancing ? maxLag * (c.speed || 1) : 0.00001;
    if (!slot?.failed && slot?.frame && Math.abs(slot.frame.time - slot.want) <= frameLag) return slot.frame;
    const e = this.els.get(c.id);
    const v = e?.v;
    const rate = c.speed || 1;
    const tolerance = (advancing ? maxLag : 1.5 / (store.project.fps || 30)) * rate;
    if (!v || v.readyState < 2 || v.seeking || Math.abs(v.currentTime - e.want) > tolerance) return null;
    return { el: v, w: v.videoWidth, h: v.videoHeight, time: v.currentTime };
  };

  pictureReady(t, byTrack, settling) {
    const plan = this.nativePreviewPlan(t, byTrack);
    for (const c of previewVideos(store.project, t, byTrack).values()) {
      const m = mediaById(c.mediaId);
      if (!m || m.missing) continue;
      const slot = this.preview.get(c.id);
      const entry = this.els.get(c.id);
      if (entry?.v?.error && (!window.native.decodeFrame || slot?.failed || !m.width || !m.height)) continue;
      if (plan?.id === c.id && slot?.native?.key === plan.key &&
          plan.time - slot.native.time >= 0 && plan.time - slot.native.time <= (settling ? 0 : plan.maxLag)) continue;
      const picture = this.source(c);
      const want = slot?.want ?? entry?.want;
      const lag = (settling ? 1.5 / (store.project.fps || 30) : slot?.maxLag ?? PREVIEW_FRAME_LAG) * (c.speed || 1);
      if (!picture || !Number.isFinite(want) || Math.abs(picture.time - want) > lag) return false;
    }
    return true;
  }

  // Which clips need elements at t (visual + audible + upcoming).
  needed(t, lookahead = 0) {
    const p = store.project;
    const set = new Map();
    const byTrack = sortedByTrack(p);
    for (const { state } of visualStack(p, t, byTrack)) for (const layer of [state.a, state.b]) {
      const c = visualSource(layer);
      if (c?.type === 'video') set.set(c.id, c);
    }
    for (const c of audibleAt(p, t)) set.set(c.id, c);
    if (lookahead) for (const c of p.clips) if ((c.type === 'video' || c.type === 'audio') && c.start > t && c.start < t + lookahead) set.set(c.id, c);
    return { set, byTrack };
  }

  sync(t, playing) {
    const { set, byTrack } = this.needed(t, playing ? 2 : 0);
    this.exact.clear();
    this.previewAt(t, byTrack, playing);
    const muted = new Set(store.project.tracks.filter((tr) => tr.muted).map((tr) => tr.id));
    for (const id of this.els.keys()) {
      if (!set.has(id)) this.dropEntry(id);
    }
    for (const c of set.values()) {
      const e = this.entry(c);
      if (!e) continue;
      this.fxChain(e, c);
      const m = mediaById(c.mediaId);
      const upcoming = c.start > t;
      const audible = !upcoming && t < c.start + c.duration && !muted.has(c.trackId) && !c.muted && m?.hasAudio !== false;
      const want = sourceTime(c, upcoming ? c.start : t, m?.duration);
      e.want = c.type === 'video' ? sourceTime(c, t, m?.duration) : want;
      const g = audible ? clipGain(c, t) * duckGain(c, t) : 0;
      e.gain.gain.setTargetAtTime(g, this.actx.currentTime, 0.012);
      if (playing && audible && e.buffer && (c.speed || 1) === 1 &&
          this.actx.state === 'running' && (!e.v || (this.preview.get(c.id)?.frame && !this.preview.get(c.id).failed))) {
        if (!e.playhead) { e.v?.pause(); e.a?.pause(); }
        this.syncBuffer(e, want);
        continue;
      }
      this.stopBuffer(e);
      for (const el of [e.v, e.a]) {
        if (!el) continue;
        const slot = this.preview.get(c.id);
        if (playing && !audible && el === e.v && slot?.frame && !slot.failed) {
          if (!el.paused) el.pause();
          continue;
        }
        const position = el === e.v ? e.want : want;
        const rate = c.speed || 1;
        if (el.playbackRate !== rate) el.playbackRate = rate;
        if (playing && !upcoming) {
          // Let WebKit finish the previous seek before asking for another.
          if (el.seeking) continue;
          if (el.paused) { if (Math.abs(el.currentTime - position) > 0.05) el.currentTime = position; el.play().catch(() => {}); }
          else if (Math.abs(el.currentTime - position) > 0.15 * rate) el.currentTime = position;
        } else {
          if (!el.paused) el.pause();
          if (Math.abs(el.currentTime - position) > 0.5 / (store.project.fps || 30) && !el.seeking) el.currentTime = position;
        }
      }
    }
    return byTrack;
  }

  // ---------- transport ----------
  holdForPicture(time) {
    this.startPending = { time, until: performance.now() + START_TIMEOUT };
    for (const e of this.els.values()) {
      this.stopBuffer(e);
      e.v?.pause();
      e.a?.pause();
    }
  }

  setPreviewWaiting(waiting) {
    if (waiting === !!this.previewWaiting) return;
    this.previewWaiting = waiting;
    store.emit('previewwait', waiting);
  }

  // openEnded: keep going past the end of the project instead of stopping there (used while
  // recording a voiceover, which may run longer than the video, or start after it).
  play({ openEnded = false } = {}) {
    if (store.playing) return;
    if (this.actx.state === 'suspended') this.actx.resume();
    const dur = projectDuration();
    this.openEnded = openEnded;
    if (!openEnded && store.time >= dur - 0.05) store.time = 0;
    this.nativePreviewEpoch++;
    store.playing = true;
    this.t0 = store.time;
    this.p0 = performance.now();
    if (!openEnded) this.holdForPicture(store.time);
    store.emit('play', true);
    let lastFrame = -1;
    const tick = (now) => {
      if (!store.playing) return;
      const pending = this.startPending;
      let t = pending?.time ?? this.t0 + (now - this.p0) / 1000;
      const end = this.loopRange ? this.loopRange[1] : projectDuration();
      if (t >= end && !this.openEnded) {
        if (this.loopRange) { this.seek(this.loopRange[0]); this.raf = requestAnimationFrame(tick); return; }
        store.time = end; this.pause(); return;
      }
      store.time = t;
      if (!pending) store.emit('time', t);
      let byTrack = this.sync(t, !pending);
      const ready = this.pictureReady(t, byTrack, !!pending);
      const audioReady = !pending || !audibleAt(store.project, t).some((c) => !c.muted && this.els.get(c.id)?.bufferPending);
      if (pending && !this.scrubbing && ((ready && audioReady) || now >= pending.until)) {
        this.t0 = t;
        this.p0 = now;
        this.startPending = null;
        byTrack = this.sync(t, true);
        lastFrame = -1;
        store.emit('time', t);
      }
      this.setPreviewWaiting(!!this.startPending && !this.scrubbing && now > this.startPending.until - START_TIMEOUT + 220);
      const frame = Math.floor(t * Math.min(60, store.project.fps || 30));
      if (ready && frame !== lastFrame && this.comp.previewReady()) {
        this.renderNow(t, byTrack);
        this.comp.markPreview();
        lastFrame = frame;
      }
      this.raf = requestAnimationFrame(tick);
    };
    this.raf = requestAnimationFrame(tick);
  }
  pause() {
    store.playing = false;
    this.openEnded = false;
    this.startPending = null;
    this.scrubbing = false;
    this.setPreviewWaiting(false);
    cancelAnimationFrame(this.raf);
    this.comp.clearPreviewFence();
    for (const e of this.els.values()) { this.stopBuffer(e); e.v?.pause(); e.a?.pause(); }
    store.emit('play', false);
    this.seek(store.time);
  }
  toggle() { store.playing ? this.pause() : this.play(); }
  beginScrub() { this.scrubbing = store.playing && !this.openEnded; }
  endScrub() {
    this.scrubbing = false;
    if (this.startPending) this.startPending.until = performance.now() + START_TIMEOUT;
  }

  seek(t) {
    this.nativePreviewEpoch++;
    const was = store.playing;
    if (was) {
      this.t0 = Math.max(0, t);
      this.p0 = performance.now();
      if (!this.openEnded) this.holdForPicture(this.t0);
      store.time = this.t0;
      store.emit('time', this.t0);
      return;
    }
    store.time = Math.max(0, t);
    store.emit('time', store.time);
    this.sync(store.time, false);
    this.requestRender();
  }

  requestRender() {
    if (store.playing || this.renderQueued) return;
    this.renderQueued = true;
    requestAnimationFrame(() => {
      this.renderQueued = false;
      if (store.playing || this.suspended) return;
      const byTrack = this.sync(store.time, false);
      if (this.pictureReady(store.time, byTrack, true)) this.renderNow(store.time, byTrack);
    });
  }

  renderNow(t, byTrack) {
    const p = store.project;
    if (!p) return;
    const s = this.scale;
    this.comp.setSize(p.width * s, p.height * s);
    const plan = this.nativePreviewPlan(t, byTrack);
    const slot = plan && this.preview.get(plan.id);
    const picture = slot?.native;
    const lag = plan && picture ? plan.time - picture.time : Infinity;
    if (!plan || !picture || picture.key !== plan.key || lag < 0 || lag > plan.maxLag ||
        !this.comp.presentNative(picture.pixels)) {
      this.comp.render(p, t, this.source, { byTrack });
    }
    this.onFrame?.(t);
  }

  // ---------- export support ----------
  // Seek every element needed at t to the exact frame and wait for it.
  async prepareExact(t, fps = store.project.fps || 30) {
    const { set, byTrack } = this.needed(t);
    this.exact.clear();
    if (window.native.decodeFrame) {
      const frames = new Map();
      for (const { state } of visualStack(store.project, t, byTrack)) {
        for (const layer of [state.a, state.b]) {
          const c = visualSource(layer);
          if (c?.type !== 'video' || frames.has(c.id)) continue;
          const m = mediaById(c.mediaId);
          if (!m?.width || !m.height || m.missing) continue;
          const id = 'exact-' + c.id;
          const sample = videoFrameSample(c, t, m.duration, fps);
          const el = await window.native.decodeFrame({ id, path: playPath(m), width: m.width, height: m.height,
            ...sample });
          frames.set(c.id, { el, w: m.width, h: m.height, time: sample.time });
          clearTimeout(this.exactTimers.get(id));
          this.exactTimers.set(id, setTimeout(() => {
            this.exactTimers.delete(id);
            window.native.decodeClose(id).catch(console.warn);
          }, 1000));
        }
      }
      this.exact = frames;
      return byTrack;
    }
    const waits = [];
    for (const c of set.values()) {
      if (c.type !== 'video') continue;
      const e = this.entry(c);
      if (!e?.v) continue;
      const m = mediaById(c.mediaId);
      const want = sourceTime(c, t, m?.duration) + 0.001;
      const v = e.v;
      v.pause();
      if (v.readyState < 2) waits.push(new Promise((r) => { const f = () => { v.removeEventListener('loadeddata', f); r(); }; v.addEventListener('loadeddata', f); setTimeout(r, 8000); }));
      if (Math.abs(v.currentTime - want) > 1e-4) {
        waits.push(new Promise((r) => {
          const done = () => { v.removeEventListener('seeked', done); r(); };
          v.addEventListener('seeked', done);
          v.currentTime = want;
          setTimeout(done, 5000);
        }));
      }
    }
    await Promise.all(waits);
    // when seek lands on the same frame Chromium may not fire a new paint; give it one frame
    return byTrack;
  }

  muteAll(m) { this.master.gain.value = m ? 0 : 1; }
}
