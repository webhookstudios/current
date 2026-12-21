// Media library: probing imported files, proxies for unsupported formats, thumbnails,
// timeline filmstrips and audio waveforms.
import { fileUrl, baseName, mediaKind, uid, sleep } from '../util.js';
import { canBufferPreview, decodeFile, peaksFrom } from './audio.js';
import { store } from '../state.js';

export const thumbs = new Map(); // mediaId -> dataURL
export const strips = new Map(); // mediaId -> [{t, img}]
export const peaks = new Map(); // path -> Float32Array (50/s)
export const images = new Map(); // mediaId -> HTMLImageElement (decoded)
const mediaCaches = new Map();

function loadVideoMeta(path) {
  return new Promise((resolve, reject) => {
    const v = document.createElement('video');
    v.preload = 'auto';
    v.muted = true;
    v.src = fileUrl(path);
    const done = () => { v.onloadeddata = v.onerror = null; };
    v.onloadeddata = () => { done(); resolve(v); };
    v.onerror = () => { done(); reject(new Error('unsupported')); };
    setTimeout(() => { if (v.readyState < 2) { done(); reject(new Error('timeout')); } }, 15000);
  });
}

function loadImage(path) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Could not read this image.'));
    img.src = fileUrl(path);
  });
}

function snap(el, w, h, tw = 240) {
  const c = document.createElement('canvas');
  c.width = tw; c.height = Math.round((tw * h) / w) || 135;
  c.getContext('2d').drawImage(el, 0, 0, c.width, c.height);
  return c;
}

// WebKitGTK sometimes never reports 'seeked'. Skip that filmstrip sample instead of capturing an empty frame.
const seek = (v, t) => new Promise((r) => {
  const ready = () => !v.seeking && v.readyState >= 2;
  if (Math.abs(v.currentTime - t) < 0.001) return r(ready());
  const fin = () => { clearTimeout(limit); v.onseeked = null; r(ready()); };
  const limit = setTimeout(fin, 2000);
  v.onseeked = fin; v.currentTime = t;
});

let posterQueue = Promise.resolve();
function videoPoster(m, mediaElement, current = () => true) {
  const path = playPath(m);
  const task = posterQueue.then(async () => {
    if (!current()) return null;
    if (window.native.decodeFrame && m.width && m.height) {
      const scale = 240 / Math.max(m.width, m.height);
      const width = Math.max(1, Math.round(m.width * scale));
      const height = Math.max(1, Math.round(m.height * scale));
      const id = `thumb-${m.id}`;
      const time = Math.min((m.duration || 0) * 0.1, 1);
      try {
        const pixels = await window.native.decodeFrame({ id, path, width, height, time, rate: 30, index: 0 });
        const canvas = Object.assign(document.createElement('canvas'), { width, height });
        canvas.getContext('2d').putImageData(pixels, 0, 0);
        return canvas.toDataURL('image/jpeg', 0.75);
      } catch { /* Fall back to a decoded media element. */ }
      finally { await window.native.decodeClose(id).catch(() => {}); }
    }
    if (!current()) return null;
    let video = mediaElement;
    try {
      video ||= await loadVideoMeta(path);
      return snap(video, video.videoWidth, video.videoHeight).toDataURL('image/jpeg', 0.75);
    } catch { return null; }
    finally { if (video && !mediaElement) { video.removeAttribute('src'); video.load(); } }
  });
  posterQueue = task.catch(() => {});
  return task;
}

// Probe a file and return a media record (not yet added to the project).
export async function probe(path, onStatus) {
  const kind = mediaKind(path);
  if (!kind) throw new Error(`${baseName(path)} is not a supported media file.`);
  const m = { id: uid('m'), type: kind, path, name: baseName(path) };
  if (kind === 'image') {
    const img = await loadImage(path);
    Object.assign(m, { width: img.naturalWidth, height: img.naturalHeight, duration: 0 });
    images.set(m.id, img);
    thumbs.set(m.id, snap(img, m.width, m.height).toDataURL('image/jpeg', 0.8));
    return m;
  }
  if (kind === 'audio') {
    const a = new Audio();
    a.preload = 'metadata';
    a.src = fileUrl(path);
    await new Promise((res, rej) => { a.onloadedmetadata = res; a.onerror = () => rej(new Error('unsupported')); }).catch(async () => {
      onStatus?.('Converting audio…');
      m.proxy = await window.native.proxy(path);
      a.src = fileUrl(m.proxy);
      await new Promise((res, rej) => { a.onloadedmetadata = res; a.onerror = () => rej(new Error(`Could not read ${m.name}.`)); });
    });
    m.duration = a.duration;
    m.hasAudio = true;
    return m;
  }
  let v;
  try { v = await loadVideoMeta(path); } catch {
    onStatus?.(`Optimizing ${m.name} for editing…`);
    m.proxy = await window.native.proxy(path);
    v = await loadVideoMeta(m.proxy);
  }
  Object.assign(m, { width: v.videoWidth, height: v.videoHeight, duration: v.duration });
  try {
    const poster = await videoPoster(m, v);
    if (poster) thumbs.set(m.id, poster);
  } finally { v.removeAttribute('src'); v.load(); }
  return m;
}

export const playPath = m => m.proxy || m.path;

export function clearMediaCache(id) {
  mediaCaches.delete(id);
  thumbs.delete(id);
  strips.delete(id);
  images.delete(id);
}

function mediaCache(m) {
  let cache = mediaCaches.get(m.id);
  if (cache?.path !== playPath(m)) {
    // A freshly probed record already has a thumbnail; only clear if the
    // same ID was previously loaded from a different path.
    if (cache) clearMediaCache(m.id);
    cache = { path: playPath(m) };
    mediaCaches.set(m.id,cache);
  }
  return cache;
}

export function adoptMediaCache(probed, media) {
  const image = images.get(probed.id), thumb = thumbs.get(probed.id);
  clearMediaCache(probed.id);
  clearMediaCache(media.id);
  mediaCache(media);
  if (image) images.set(media.id,image);
  if (thumb) thumbs.set(media.id,thumb);
}


// After a project loads: rebuild thumbnails, decoded images and peaks for every media item.
export async function warm(m) {
  if (m.missing) { clearMediaCache(m.id); return; }
  const cache = mediaCache(m);
  if (cache.ready || cache.pending) return cache.pending;
  const current = () => mediaCaches.get(m.id) === cache;
  cache.pending = (async () => {
    try {
      if (m.type === 'image' && !images.has(m.id)) {
        const img = await loadImage(cache.path);
        if (!current()) return;
        images.set(m.id,img);
        thumbs.set(m.id,snap(img,img.naturalWidth,img.naturalHeight).toDataURL('image/jpeg',.8));
      } else if (m.type === 'video' && !thumbs.has(m.id)) {
        const poster = await videoPoster(m, null, current);
        if (!current()) return;
        if (poster) thumbs.set(m.id, poster);
      }
      cache.ready = true;
      store.emit('media');
      if (m.type !== 'image') loadPeaks(cache.path,m);
      if (m.type === 'video') buildStrip(m,cache);
    } catch {
      if (current()) {
        const media = store.project?.media.find(item => item.id === m.id && playPath(item) === cache.path);
        if (media) media.missing = true;
        clearMediaCache(m.id);
        store.emit('media');
      }
    }
  })();
  try { await cache.pending; } finally { cache.pending = null; }
}

const waveformJobs = new Map();
export async function loadPeaks(path, m) {
  if (peaks.has(path)) return peaks.get(path);
  if (waveformJobs.has(path)) return waveformJobs.get(path);
  const job = readPeaks(path, m).finally(() => waveformJobs.delete(path));
  waveformJobs.set(path, job);
  return job;
}

async function readPeaks(path, m) {
  let values;
  if (window.native.waveform && !await canBufferPreview(path, m?.duration)) {
    // No full-file read or fallback allocation if native extraction fails.
    // Waveform failure alone does not mean the source has no audio.
    try { values = Float32Array.from(await window.native.waveform(path)); }
    catch { return null; }
  } else {
    const buffer = await decodeFile(path);
    if (!buffer) return null;
    values = peaksFrom(buffer);
  }
  if (!values.length) return null;
  if (m) m.hasAudio = true;
  peaks.set(path, values);
  store.emit('waveform');
  return values;
}

// Small frames across the video for timeline clips.
let stripQueue = Promise.resolve();
function buildStrip(m, cache) {
  if (strips.has(m.id)) return;
  strips.set(m.id,[]);
  const current = () => mediaCaches.get(m.id) === cache;
  stripQueue = stripQueue.then(async () => {
    if (!current()) return;
    let v;
    try {
      v = await loadVideoMeta(cache.path);
      const n = Math.min(60, Math.max(4, Math.ceil(m.duration / 2)));
      const frames = [];
      for (let i=0;i<n;i++) {
        const t = (i/n)*m.duration+.05;
        const ready = await seek(v, Math.max(0, Math.min(t, m.duration - .05)));
        if (!current()) return;
        if (!ready) continue;
        frames.push({ t, img:snap(v,m.width,m.height,120) });
        if (i%6===5) { strips.set(m.id,frames.slice()); store.emit('strip'); await sleep(0); }
      }
      if (current()) { strips.set(m.id,frames); store.emit('strip'); }
    } catch { /* filmstrips are optional */ }
    finally { if (v) { v.removeAttribute('src'); v.load(); } }
  });
}

export function stripFrameAt(mediaId, t) {
  const s = strips.get(mediaId);
  if (!s || !s.length) return null;
  let best = s[0];
  for (const f of s) { if (f.t <= t + 0.01) best = f; else break; }
  return best.img;
}
