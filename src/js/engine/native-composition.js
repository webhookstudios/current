import { clipPlacement, gradeParams } from './renderer.js';
import { hasMotionFx } from './motion-fx.js';
import { effectById } from '../templates/effects.js';
import { hexToRgb } from '../util.js';

// Keep these indices aligned with the native shader. Unlisted transitions
// retain the existing WebGL implementation.
const transitions = ['dissolve', 'fade-black', 'fade-white',
  'wipe-right', 'wipe-left', 'wipe-up', 'wipe-down', 'soft-wipe'];
export const nativeTransition = (tr) => tr ? transitions.indexOf(tr.id) + 1 : 0;

const pointGrades = new Set(['exposure', 'brightness', 'contrast', 'temperature',
  'tint', 'highlights', 'shadows', 'saturation', 'vibrance', 'hue', 'splitAmt',
  'shadowCol', 'highCol', 'bw', 'sepia', 'fade', 'vignette']);

const pointEffects = ['invert', 'posterize', 'vignette'];

export function nativePlacement(clip, t, width, height, sw, sh) {
  if (clip.params?.journal || hasMotionFx(clip) ||
      clip.shape === 'rounded' || clip.shape === 'circle' || clip.border?.width > 0) return null;
  const effects = [];
  for (const effect of clip.effects || []) {
    const mode = pointEffects.indexOf(effect.id) + 1;
    if (!mode || effects.length === 8) return null;
    effects.push([mode, effect.amount ?? effectById(effect.id).def, 0, 0]);
  }
  const grade = gradeParams(clip) || {};
  const keys = Object.keys(grade);
  if (keys.some(key => !pointGrades.has(key) && grade[key] !== 0)) return null;

  const { tf, ad, w, h, cx, cy, rot } = clipPlacement(clip, t, width, height, sw, sh);
  if (!w || !h) return null;
  const cos = Math.cos(rot), sin = Math.sin(rot);
  const crop = clip.crop || { l: 0, t: 0, r: 0, b: 0 };
  const g = key => grade[key] ?? 0;
  const placement = [
    [cos / w, sin / w, 0.5 - (cos * cx + sin * cy) / w, +!!tf.flipH],
    [-sin / h, cos / h, 0.5 + (sin * cx - cos * cy) / h, +!!tf.flipV],
    [crop.l, crop.t, crop.r, crop.b],
    [(tf.opacity ?? 1) * ad.opacity, 0, 0, 0],
    [g('exposure'), g('brightness'), g('contrast'), +!!keys.length],
  ];
  const color = [
    [g('temperature'), g('tint'), g('highlights'), g('shadows')],
    [g('saturation'), g('vibrance'), g('hue'), g('splitAmt')],
    [...(grade.shadowCol || [0, 0, 0]), g('bw')],
    [...(grade.highCol || [0, 0, 0]), g('sepia')],
    [g('fade'), g('vignette'), 0, 0],
  ];
  const ck = clip.chroma;
  const chroma = ck?.on ? [
    [...hexToRgb(ck.color), 1],
    [ck.similarity * 0.35, Math.max(0.002, ck.smooth * 0.3), ck.spill, 0],
  ] : [[0, 0, 0, 0], [0, 0, 0, 0]];
  if (![...placement, ...color, ...chroma, ...effects].every(row => row.length === 4 && row.every(Number.isFinite))) return null;
  return { placement, color, chroma, effects };
}
