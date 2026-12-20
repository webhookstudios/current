import { warmScenePhoto } from '../templates/photo-scenes.js';
// Export: settings dialog, offline audio mixdown, frame-by-frame render piped to the native encoder.
import { h, icon, fmtTime, fmtBytes, clamp, nextFrame, hexToRgb } from '../util.js';
import { ducks, duckCurve } from '../engine/duck.js';
import { store, projectDuration, mediaById } from '../state.js';
import { app } from '../actions.js';
import { modal, toast } from './widgets.js';
import { decodeFile, buildChain, encodeWav } from '../engine/audio.js';
import { images, playPath, warm } from '../engine/media.js';
import { nativePlacement, nativeTransition } from '../engine/native-composition.js';
import { imageMatte } from '../engine/motion-fx.js';
import { clipFades, visualSource, sortedByTrack, videoFrameSample, visualStack } from '../engine/scene.js';
import { clipKeys, volumeAt } from '../engine/keyframes.js';
import { BLEND_MODES, drawTemplateTo, templateOf } from '../engine/renderer.js';
import { captionClips, captionsSrt, CAPTION_MODES, captionMode } from './captions.js';

const FORMATS = [
  { id: 'mp4', name: 'MP4', sub: 'H.264 · works everywhere', ext: 'mp4' },
  { id: 'mov', name: 'MOV', sub: 'H.264 · QuickTime', ext: 'mov' },
  { id: 'webm', name: 'WebM', sub: 'VP9 · for the web', ext: 'webm' },
  { id: 'mp3', name: 'MP3', sub: 'Audio only', ext: 'mp3' },
];

export function openExport() {
  const p = store.project;
  const dur = projectDuration();
  if (dur <= 0) { toast('Add something to the timeline first.', 'err'); return; }
  app.player.pause();
  const short = Math.min(p.width, p.height);
  const s = { format: 'mp4', name: p.name || 'My Video', res: short, fps: p.fps, quality: 'high', captions: captionMode() };
  const hasCaptions = captionClips().length > 0;
  const body = h('div.exp');
  const fmts = h('div.exp-formats');
  const set = h('div.exp-set');
  body.append(fmts, set);
  const thumb = document.createElement('canvas');
  thumb.width = 320; thumb.height = Math.round(320 * p.height / p.width);
  try { thumb.getContext('2d').drawImage(app.compositor.canvas, 0, 0, thumb.width, thumb.height); } catch { /* */ }

  const draw = () => {
    const focused = body.contains(document.activeElement) ? document.activeElement.dataset.exportControl : null;
    fmts.replaceChildren(...FORMATS.map((f) => h('button.exp-fmt', {
      type: 'button', class: `exp-fmt${s.format === f.id ? ' on' : ''}`,
      'aria-pressed': String(s.format === f.id), 'data-export-control': f.id,
      onclick: () => { s.format = f.id; draw(); },
    }, h('b', f.name), h('small', f.sub))));
    const isAudio = s.format === 'mp3';
    const sizes = [480, 720, 1080, 1440, 2160].filter((r) => r <= Math.max(2160, short));
    const dims = (r) => { const k = r / short; return [Math.round(p.width * k / 2) * 2, Math.round(p.height * k / 2) * 2]; };
    const [W, H] = dims(s.res);
    const est = isAudio ? dur * 32000 : dur * W * H * s.fps * ({ high: 0.11, medium: 0.07, low: 0.04 }[s.quality]) / 8 * (s.format === 'webm' ? 0.8 : 1) + dur * 32000;
    const nameIn = h('input.grow', { type: 'text', 'aria-label': 'Name', value: s.name, oninput: () => { s.name = nameIn.value; } });
    // Rows that don't apply are null; replaceChildren would print them as the word "null", so drop them.
    set.replaceChildren(...[
      h('div.exp-thumb', thumb),
      h('div.row', h('label', 'Name'), nameIn),
      isAudio ? null : h('div.row', h('label', 'Resolution'), h('select.grow', { 'aria-label': 'Resolution', 'data-export-control': 'resolution', onchange: (e) => { s.res = +e.target.value; draw(); } }, sizes.map((r) => { const [w, hh] = dims(r); return h('option', { value: r, selected: r === s.res }, `${r === 2160 ? '4K' : r + 'p'} · ${w}×${hh}`); }))),
      isAudio ? null : h('div.row', h('label', 'Frame rate'), h('select.grow', { 'aria-label': 'Frame rate', 'data-export-control': 'frame-rate', onchange: (e) => { s.fps = +e.target.value; draw(); } }, [24, 25, 30, 50, 60].map((f) => h('option', { value: f, selected: f === s.fps }, `${f} fps`)))),
      h('div.row', h('label', 'Quality'), h('div.chips', ['low', 'medium', 'high'].map((q) => h('button.chip-btn', {
        class: `chip-btn${s.quality === q ? ' on' : ''}`, 'aria-pressed': String(s.quality === q), 'data-export-control': q,
        onclick: () => { s.quality = q; draw(); },
      }, q[0].toUpperCase() + q.slice(1))))),
      hasCaptions ? h('div.row', h('label', 'Captions'), h('select.grow', { onchange: (e) => { s.captions = e.target.value; } }, CAPTION_MODES.map(([v, n]) => h('option', { value: v, selected: s.captions === v }, n)))) : null,
      h('div.row', h('label', 'Duration'), h('span', fmtTime(dur, p.fps).replace(/^00:/, ''))),
      h('div.row', h('label', 'Estimated size'), h('span', `about ${fmtBytes(est)}`)),
    ].filter(Boolean));
    if (focused) body.querySelector(`[data-export-control="${focused}"]`)?.focus();
  };
  draw();
  modal({
    title: 'Export',
    body,
    actions: [
      { label: 'Cancel', run: (c) => c() },
      { label: 'Export', primary: true, run: async (c) => {
        const f = FORMATS.find((x) => x.id === s.format);
        const path = await window.native.exportPathDialog(s.name, f.ext);
        if (!path) return;
        c();
        const k = s.res / short;
        if (hasCaptions) store.project.captions = { ...(store.project.captions || {}), mode: s.captions };
        run({ path, format: s.format, width: Math.round(p.width * k / 2) * 2, height: Math.round(p.height * k / 2) * 2, fps: s.fps, quality: s.quality, captions: hasCaptions ? s.captions : null });
      } },
    ],
  });
}

// The decoder advances once per output tick. A transition may need two
// independent positions in the same file, so key streams by clip, not path.
class ExportFrames {
  frames = new Map();
  streams = new Set();
  cachedImages = new Set();
  imageIds = new WeakMap();
  nextImageId = 1;
  raster = null;
  gpuReady = null;

  source = (c) => this.frames.get(c.id) || app.player.source(c);

  async releaseExcept(active) {
    for (const id of this.streams) {
      if (active?.has(id)) continue;
      await window.native.decodeClose(id);
      this.frames.delete(id);
      this.streams.delete(id);
    }
  }

  async prepare(stack, index, fps) {
    const t = index / fps;
    for (const {state} of stack) for (const layer of [state.a,state.b]) {
      const m = layer?.anim?.matte;
      if (imageMatte(m) && !this.source({type:'image',mediaId:m.mediaId})?.el)
        throw new Error('Select an available image for the animated matte on ' + layer.name);
    }
    if (!window.native.decodeFrame) return app.player.prepareExact(t);
    const active = new Map();
    for (const { state } of stack) {
      for (const layer of [state.a, state.b]) {
        const c = visualSource(layer);
        if (c?.type === 'video') active.set(c.id, c);
        if (c?.embedded && c.type === 'image' && !this.source(c)?.el)
          throw new Error('Journal photo unavailable. Relink or replace the photo before exporting.');
      }
    }
    await this.releaseExcept(active);
    for (const [id, c] of active) {
      const request = this.request(c, index, fps);
      // Hold the boundary frame while a transition extends past the media.
      if (this.frames.get(id)?.time === request.time) continue;
      this.streams.add(id);
      const el = await window.native.decodeFrame(request);
      this.frames.set(id, { el, w: request.width, h: request.height, time: request.time });
    }
  }

  request(c, index, fps) {
    const m = mediaById(c.mediaId);
    if (!m?.width || !m.height) throw new Error('Missing video metadata for ' + (m?.name || c.id));
    return {
      id: c.id, path: m.path || playPath(m), width: m.width, height: m.height,
      ...videoFrameSample(c, index / fps, m.duration, fps),
    };
  }

  nativeLayer(clip, index, o) {
    const { width, height } = o;
    let source, raster;
    if (clip.type === 'video') {
      const video = this.request(clip, index, o.fps);
      // Keep a boundary frame already held by WebGL instead of seeking again.
      if (this.frames.get(clip.id)?.time === video.time) return null;
      source = { kind: 'video', ...video };
    } else if (clip.type === 'image') {
      const still = this.source(clip);
      if (!still?.w || !still.h) return null;
      let image = this.imageIds.get(still.el);
      if (image === undefined) {
        image = this.nextImageId++;
        this.imageIds.set(still.el, image);
      }
      source = { kind: 'pixels', width: still.w, height: still.h, image };
      raster = still.el;
    } else if (['title', 'element', 'background'].includes(clip.type) && templateOf(clip)) {
      source = { kind: 'pixels', width, height, premultiply: true };
      raster = clip;
    } else return null;
    const options = nativePlacement(clip, index / o.fps, width, height, source.width, source.height);
    return options && { source, ...options, raster };
  }

  rasterize(layer, raster, t) {
    const { width, height, premultiply } = layer.source;
    this.raster ||= document.createElement('canvas');
    const ctx = this.raster.getContext('2d', { willReadFrequently: true });
    // Reset styles, clips and paths before drawing a different template.
    if (this.raster.width !== width || this.raster.height !== height || !ctx.reset) {
      this.raster.width = width;
      if (this.raster.height !== height) this.raster.height = height;
    } else ctx.reset();
    if (premultiply) drawTemplateTo(ctx, raster, width, height, t);
    else ctx.drawImage(raster, 0, 0);
    return ctx.getImageData(0, 0, width, height).data;
  }

  releaseRaster() {
    if (this.raster) this.raster.width = 0;
    this.raster = null;
  }

  async nativeFrame(p, stack, index, o, preview, profile) {
    const tracks = [];
    const active = new Set();
    let bytes = 0;
    let uploadBytes = 0;
    const images = new Set();
    for (const { state: { a, b, p: progress, tr } } of stack) {
      if (o.captions === 'file' && (a?.caption || b?.caption)) continue;
      const transition = nativeTransition(tr);
      if (tr && !transition) return null;
      const left = a && this.nativeLayer(a, index, o);
      const right = b && this.nativeLayer(b, index, o);
      if ((a && !left) || (b && !right)) return null;
      for (const layer of [left, right]) {
        if (!layer) continue;
        const { id, width, height } = layer.source;
        if (layer.source.kind === 'video') active.add(id);
        else if (layer.source.image === undefined || !images.has(layer.source.image)) {
          const image = layer.source.image;
          if (image === undefined || !this.cachedImages.has(image)) uploadBytes += width * height * 4;
          if (image !== undefined) images.add(image);
        }
        bytes += width * height * 4;
      }
      const blend = Math.max(0, BLEND_MODES.indexOf((b || a)?.blend));
      tracks.push({ left, right, transition, progress: progress ?? 0, blend });
    }
    // Bound the packed source buffer and the number of sequential shader layers.
    if (tracks.length > 8 || bytes > 128 * 1024 * 1024 || uploadBytes > 64 * 1024 * 1024) return null;
    if (uploadBytes) {
      this.gpuReady ??= await window.native.exportGpuReady();
      if (!this.gpuReady) return false;
    }
    const rasterStart = profile ? performance.now() : 0;
    const payload = [];
    const offsets = new Map();
    let offset = 0;
    try {
      for (const { left, right } of tracks) {
        for (const layer of [left, right]) {
          if (!layer?.raster) continue;
          const { image } = layer.source;
          const raster = layer.raster;
          delete layer.raster;
          if (image !== undefined && this.cachedImages.has(image)) continue;
          if (image !== undefined && offsets.has(image)) {
            layer.source.offset = offsets.get(image);
            continue;
          }
          const data = this.rasterize(layer, raster, index / o.fps);
          layer.source.offset = offset;
          if (image !== undefined) offsets.set(image, offset);
          payload.push(data);
          offset += data.byteLength;
        }
      }
    } catch (error) {
      if (error.name === 'SecurityError' || error.name === 'IndexSizeError') return null;
      throw error;
    }
    if (profile) {
      profile.rasterMs += performance.now() - rasterStart;
      profile.rasterBytes += offset;
    }
    if (!uploadBytes) this.releaseRaster();
    await this.releaseExcept(active);
    for (const id of active) {
      this.streams.add(id);
      this.frames.delete(id);
    }
    const { width, height } = o;
    const dispatchStart = profile ? performance.now() : 0;
    const result = await window.native.exportGpuFrame({
      tracks, size: [width, height], background: hexToRgb(p.background || '#000000'), preview,
    }, payload);
    if (profile) profile.nativeRequestMs += performance.now() - dispatchStart;
    if (result) this.cachedImages = images;
    return result;
  }
}

export async function run(o) {
  const p = store.project;
  const dur = projectDuration();
  // Include a final partial frame and mix to the same end time as the picture.
  const total = Math.max(1, Math.ceil(dur * o.fps - 0.0000001));
  let cancelled = false;
  const pct = h('div.big', '0%');
  const bar = h('i');
  const info = h('div.hint', 'Mixing audio…');
  const preview = document.createElement('canvas');
  preview.width = 480; preview.height = Math.round(480 * o.height / o.width);
  const m = modal({
    title: 'Exporting',
    closable: false,
    body: h('div.exp-progress', h('div.exp-thumb', { style: { aspectRatio: `${o.width}/${o.height}`, maxHeight: '300px' } }, preview), pct, h('div.progress', bar), info),
    actions: [{ label: 'Cancel', run: async () => { cancelled = true; await window.native.exportCancel(); } }],
  });
  const frames = new ExportFrames();
  const player = app.player;
  const comp = app.compositor;
  player.suspended = true;
  player.muteAll(true);
  const t0 = performance.now();
  const profile = o.onProfile && {
    rasterMs: 0, rasterBytes: 0, nativeRequestMs: 0, nativeFrames: 0,
    webglRenderMs: 0, webglDecodeMs: 0, webglEncodeMs: 0, webglFrames: 0,
  };
  try {
    if (o.format !== 'mp3') {
      const backgrounds = new Set(p.clips.filter(clip => clip.template?.startsWith('bg-photo-') && !clip.params?.photos?.[0])
        .map(clip => clip.template.slice(9)));
      await Promise.all([...backgrounds].map(warmScenePhoto));
      const replacements = new Map();
      for (const clip of p.clips) {
        for (const id of clip.params?.photos || []) if (id) replacements.set(id, clip.name);
      }
      for (const [id, label] of replacements) {
        const photo = mediaById(id);
        if (photo?.type === 'image' && !photo.missing) await warm(photo);
        if (photo?.missing || !images.get(id)?.naturalWidth)
          throw new Error('Relink or replace the photo on ' + label + ' before exporting.');
      }
    }
    const wav = await mixAudio(p, o.format === 'mp3' ? dur : total / o.fps);
    if (o.format === 'mp3' && !wav) throw new Error('There is no audio to export.');
    if (cancelled) throw new Error('cancelled');
    await window.native.exportStart({ path: o.path, format: o.format, width: o.width, height: o.height, fps: o.fps, quality: o.quality, audioWav: wav });
    if (o.format !== 'mp3') {
      const byTrack = sortedByTrack(p);
      let px;
      let nativeEnabled = !!window.native.exportGpuFrame;
      const pctx = preview.getContext('2d');
      let snap = null;
      for (let i = 0; i < total; i++) {
        if (cancelled) throw new Error('cancelled');
        const t = i / o.fps;
        const makePreview = i % 15 === 0;
        const stack = visualStack(p, t, byTrack);
        const nativePixels = nativeEnabled ? await frames.nativeFrame(p, stack, i, o, makePreview, profile) : null;
        if (nativePixels === false) nativeEnabled = false;
        if (nativePixels && profile) profile.nativeFrames++;
        if (!nativePixels) {
          frames.releaseRaster();
          let started = profile ? performance.now() : 0;
          await frames.prepare(stack, i, o.fps);
          if (profile) {
            profile.webglDecodeMs += performance.now() - started;
            started = performance.now();
          }
          comp.setSize(o.width, o.height);
          if (comp.W !== o.width || comp.H !== o.height) throw new Error('Size mismatch');
          comp.render(p, t, frames.source, { byTrack, stack, fps: o.fps, offscreen: true, skip: o.captions === 'file' ? (c) => c.caption : null });
          px ||= new Uint8Array(o.width * o.height * 4);
          comp.readPixels(px);
          if (profile) {
            profile.webglRenderMs += performance.now() - started;
            started = performance.now();
          }
          await window.native.exportFrame(px);
          if (profile) {
            profile.webglEncodeMs += performance.now() - started;
            profile.webglFrames++;
          }
        }
        if (makePreview) {
          // Both renderers supply bottom-row-first pixels. Keep preview draws off the editor canvas.
          const pixels = nativePixels || px;
          if (!snap || snap.width !== o.width || snap.height !== o.height) { snap = document.createElement('canvas'); snap.width = o.width; snap.height = o.height; }
          snap.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(pixels.buffer, pixels.byteOffset, pixels.byteLength), o.width, o.height), 0, 0);
          pctx.save(); pctx.translate(0, preview.height); pctx.scale(1, -1); pctx.drawImage(snap, 0, 0, preview.width, preview.height); pctx.restore();
          const done = (i + 1) / total;
          const el = (performance.now() - t0) / 1000;
          const eta = el / done - el;
          pct.textContent = `${Math.round(done * 100)}%`;
          bar.style.width = `${done * 100}%`;
          info.textContent = `Frame ${i + 1} of ${total} · ${(i / el).toFixed(1)} fps · about ${fmtTime(eta, 1, false)} left`;
          await nextFrame();
        }
      }
    }
    info.textContent = 'Finishing file…';
    const res = await window.native.exportFinish();
    let srt = null;
    if (o.captions === 'file' || o.captions === 'both') {
      srt = res.path.replace(/\.[^./]+$/, '') + '.srt';
      await window.native.writeText(srt, captionsSrt(p));
    }
    m.back.remove();
    const secs = (performance.now() - t0) / 1000;
    modal({
      title: 'Export complete',
      body: h('div', { style: { width: '460px' } }, h('div.row', icon('check', 22), h('b', res.path.split('/').pop())), h('div.hint', `${fmtBytes(res.size)} · ${o.format === 'mp3' ? 'audio' : `${o.width}×${o.height} at ${o.fps} fps`} · took ${fmtTime(secs, 1, false)}`), h('div.hint', { style: { marginTop: '6px', wordBreak: 'break-all' } }, res.path), srt ? h('div.hint', { style: { marginTop: '6px' } }, `Captions saved next to it as ${srt.split('/').pop()}. Most players and video sites pick it up.`) : null),
      actions: [
        ...(window.native.openExportedFile ? [{ label: o.format === 'mp3' ? 'Play audio' : 'Play video', run: async () => {
          try { await window.native.openExportedFile(res.path); }
          catch { toast('Couldn’t open a media player. Use Show in folder to find the export.', 'err'); }
        } }] : []),
        { label: 'Show in folder', run: async (close) => {
          try { await window.native.showItem(res.path); close(); }
          catch { toast('Couldn’t open the folder. The export path is shown above.', 'err'); }
        } },
        { label: 'Done', primary: true, run: (close) => close() },
      ],
    });
  } catch (e) {
    m.back.remove();
    await window.native.exportCancel();
    if (e.message !== 'cancelled') modal({ title: 'Export failed', body: h('div.hint', { style: { width: '480px', whiteSpace: 'pre-wrap', userSelect: 'text' } }, e.message), actions: [{ label: 'OK', primary: true, run: (c) => c() }] });
    else toast('Export canceled');
  } finally {
    frames.releaseRaster();
    await frames.releaseExcept().catch(console.warn);
    player.suspended = false;
    player.muteAll(false);
    player.seek(store.time);
    o.onProfile?.(profile);
  }
}

// ---------- audio mixdown ----------
export async function mixAudio(p, dur) {
  const sr = 48000;
  const octx = new OfflineAudioContext(2, Math.max(1, Math.round(dur * sr)), sr);
  const muted = new Set(p.tracks.filter((t) => t.muted).map((t) => t.id));
  const media = new Map(p.media.map((m) => [m.id, m]));
  let any = false;
  for (const c of p.clips) {
    if (!(c.type === 'video' || c.type === 'audio') || c.muted || muted.has(c.trackId)) continue;
    const m = media.get(c.mediaId);
    if (!m || m.hasAudio === false) continue;
    const buf = await decodeFile(c.audioFx?.denoisePath || playPath(m));
    if (!buf) continue;
    const speed = c.speed ?? 1;
    if (speed < 0.05) continue;
    let seg = buf, offset = Math.max(0, c.in || 0);
    let length = Math.min(c.duration * speed, buf.duration - offset);
    if (length <= 0) continue;
    if (Math.abs(speed - 1) > 0.001) { seg = timeStretch(octx, buf, offset, length, speed); offset = 0; length = seg.duration; }
    const src = octx.createBufferSource();
    src.buffer = seg;
    const chain = buildChain(octx, c.audioFx);
    const volume = octx.createGain();
    const s = c.start, e = c.start + c.duration;
    volume.gain.setValueAtTime(volumeAt(c, s), s);
    const keys = clipKeys(c, 'volume');
    for (const { at, value } of keys) {
      if (at > 0 && s + at < e) volume.gain.linearRampToValueAtTime(value, s + at);
    }
    if (keys.length) volume.gain.linearRampToValueAtTime(volumeAt(c, e), e);
    src.connect(chain.input);
    if (ducks(c) && e - s > 0.05) {
      // auto-ducking: the music dips while a voice is talking
      const dg = octx.createGain();
      dg.gain.setValueCurveAtTime(duckCurve(c, s, e), s, e - s);
      chain.output.connect(dg);
      dg.connect(volume);
    } else chain.output.connect(volume);
    const [fadeIn, fadeOut] = clipFades(c);
    let output = volume;
    // Separate gain nodes keep overlapping ramps multiplicative, as in playback.
    for (const [from, to, a, b] of [[s, s + fadeIn, 0, 1], [e - fadeOut, e, 1, 0]]) {
      if (from === to) continue;
      const fade = octx.createGain();
      fade.gain.setValueAtTime(a, from);
      fade.gain.linearRampToValueAtTime(b, to);
      output.connect(fade);
      output = fade;
    }
    output.connect(octx.destination);
    src.start(s, offset, Math.min(length, seg.duration - offset));
    src.stop(e + 0.01);
    any = true;
  }
  if (!any) return null;
  const out = await octx.startRendering();
  return encodeWav(out);
}

// Speed change without pitch change (WSOLA): grains are re-spaced and aligned by cross-correlation.
function timeStretch(ctx, buf, from, length, speed) {
  const sr = buf.sampleRate;
  const N = 2048, Ho = 512, search = 384, overlap = 256;
  const s0 = Math.floor(from * sr), inLen = Math.min(buf.length - s0, Math.floor(length * sr));
  const outLen = Math.max(1, Math.floor(inLen / speed));
  const out = ctx.createBuffer(buf.numberOfChannels, outLen, sr);
  const win = new Float32Array(N);
  for (let i = 0; i < N; i++) win[i] = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / N);
  const ref = buf.getChannelData(0);
  const norm = new Float32Array(outLen + N);
  const chans = [...Array(buf.numberOfChannels)].map((_, c) => ({ inp: buf.getChannelData(c), acc: new Float32Array(outLen + N) }));
  let prevPos = s0;
  for (let o = 0; o < outLen; o += Ho) {
    let ip = s0 + Math.floor(o * speed);
    if (o > 0) {
      // natural continuation of the previous grain
      const nat = prevPos + Ho;
      let best = 0, bestC = -Infinity;
      for (let d = -search; d <= search; d += 8) {
        const q = ip + d;
        if (q < s0 || q + overlap >= s0 + inLen) continue;
        let cc = 0;
        for (let k = 0; k < overlap; k += 4) cc += ref[q + k] * ref[nat + k];
        if (cc > bestC) { bestC = cc; best = d; }
      }
      ip += best;
    }
    prevPos = ip;
    for (const ch of chans) for (let i = 0; i < N; i++) { const si = ip + i; if (si >= s0 + inLen) break; ch.acc[o + i] += ch.inp[si] * win[i]; }
    for (let i = 0; i < N; i++) norm[o + i] += win[i];
  }
  chans.forEach((ch, c) => { const d = out.getChannelData(c); for (let i = 0; i < outLen; i++) d[i] = norm[i] > 1e-3 ? ch.acc[i] / norm[i] : 0; });
  return out;
}

export { clamp };
