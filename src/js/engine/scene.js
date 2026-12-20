// What is visible/audible at time t: per-track states including transitions.
import { clamp, ease } from '../util.js';
import { volumeAt } from './keyframes.js';

const ADJ = 0.01;

// Returns the state of one track at t:
//   null | { a, b, p, tr }  where a/b are clips (either may be null for fades) and tr the transition,
//   or { a } for a single clip.
export function trackStateAt(clips, t) {
  // clips must be sorted by start
  for (let i = 0; i < clips.length; i++) {
    const c = clips[i];
    if (c.tIn) {
      const d = Math.min(c.tIn.duration, c.duration);
      const prev = clips.find((o) => o !== c && Math.abs(o.start + o.duration - c.start) < ADJ);
      if (prev) {
        const dd = Math.min(d, prev.duration * 2, c.duration * 2);
        const s = c.start - dd / 2;
        if (t >= s && t < s + dd) return { a: prev, b: c, p: (t - s) / dd, tr: c.tIn };
      } else if (t >= c.start && t < c.start + d) return { a: null, b: c, p: (t - c.start) / d, tr: c.tIn };
    }
    if (c.tOut) {
      const d = Math.min(c.tOut.duration, c.duration);
      const end = c.start + c.duration;
      const next = clips.find((o) => o !== c && Math.abs(o.start - end) < ADJ && o.tIn);
      if (!next && t >= end - d && t < end) return { a: c, b: null, p: (t - (end - d)) / d, tr: c.tOut };
    }
  }
  for (const c of clips) if (t >= c.start && t < c.start + c.duration) return { a: c };
  return null;
}

export function sortedByTrack(project) {
  const m = new Map(project.tracks.map((t) => [t.id, []]));
  for (const c of project.clips) m.get(c.trackId)?.push(c);
  for (const arr of m.values()) arr.sort((x, y) => x.start - y.start);
  return m;
}

// Visual layers bottom to top: [{ track, state }]
export function visualStack(project, t, byTrack = sortedByTrack(project)) {
  const out = [];
  const vids = project.tracks.filter((tr) => tr.kind === 'video');
  for (let i = vids.length - 1; i >= 0; i--) {
    const tr = vids[i];
    if (tr.hidden) continue;
    const st = trackStateAt(byTrack.get(tr.id) || [], t);
    if (st) out.push({ track: tr, state: st });
  }
  return out;
}

export function audibleAt(project, t) {
  const muted = new Set(project.tracks.filter((tr) => tr.muted).map((tr) => tr.id));
  return project.clips.filter((c) => (c.type === 'video' || c.type === 'audio') && !muted.has(c.trackId) && t >= c.start && t < c.start + c.duration);
}

export function sourceTime(c, t, mediaDur) {
  const st = (c.in || 0) + (t - c.start) * (c.speed || 1);
  return clamp(st, 0, Math.max(0, (mediaDur || Infinity) - 0.04));
}

// Native decoding can read the final picture right up to the end of the media.
// Freeze-frame clips request the same picture at an ordinary decoder frame rate.
export function videoFrameSample(c, t, mediaDuration, fps) {
  const speed = c.speed ?? 1;
  const held = speed < 0.001;
  const rate = held ? fps : fps / speed;
  const position = (c.in || 0) + (held ? 0 : (t - c.start) * speed);
  const time = clamp(position, 0, Math.max(0, (mediaDuration || Infinity) - 0.000001));
  return { time, rate, index: Math.floor(time * rate + 0.5 + 0.0000001) };
}

export const localTime = (c, t) => clamp(t - c.start, 0, c.duration);

export function clipFades(c) {
  return [clamp(c.fadeIn || 0, 0, c.duration), clamp(c.fadeOut || 0, 0, c.duration)];
}

// Clip gain at t, including the product of any overlapping fades.
export function clipGain(c, t) {
  if (c.muted) return 0;
  let g = volumeAt(c, t);
  const lt = t - c.start;
  const [fadeIn, fadeOut] = clipFades(c);
  if (fadeIn) g *= clamp(lt / fadeIn);
  if (fadeOut) g *= clamp((c.duration - lt) / fadeOut);
  return g;
}

// Zoom to area at clip time lt: { k: 0..1 how far in, x, y, w, h: the area as fractions of the frame }.
// Each zoom eases in, holds, and eases back out within its own time.
export function zoomAt(c, lt) {
  for (const z of c.zooms || []) {
    if (lt < z.at || lt > z.at + z.dur) continue;
    const ramp = Math.min(z.ramp ?? 0.6, z.dur / 3);
    const into = (lt - z.at) / ramp, outOf = (z.at + z.dur - lt) / ramp;
    const k = ease.inOutCubic(clamp(Math.min(into, outOf, 1)));
    return { k, x: z.x, y: z.y, w: z.w, h: z.h };
  }
  return null;
}

// A journal frame uses the normal image/video pipeline without adding a visible
// timeline clip or a second audio source. A replacement gets its own decoder.
export function visualSource(clip) {
  const slot = clip?.params?.journal;
  if (!slot || clip.type !== 'title') return clip;
  return {
    id: clip.id + '-journal-' + slot.mediaId, mediaId: slot.mediaId, type: slot.type,
    start: clip.start, duration: clip.duration, trackId: clip.trackId,
    in: slot.offset || 0, muted: true, embedded: true,
  };
}
