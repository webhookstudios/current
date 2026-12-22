import { clamp, ease } from '../util.js';

export const textStyles = [
  ['original','Template animation'], ['reveal','Masked rise'], ['lift','Lift'],
  ['fade','Fade'], ['focus','Tracking'], ['stamp','Stamp'],
];

// Assign ranks after layout so changes in timing never move a selection handle.
// An emoji or a letter with combining marks should appear as one unit.
const segmenter = typeof Intl.Segmenter === 'function' && new Intl.Segmenter(undefined,{granularity:'grapheme'});
export function textUnits(line) {
  return segmenter ? Array.from(segmenter.segment(line),x=>x.segment) : [...line];
}

export function sequenceText(layout, settings, S, o) {
  let count = 0;
  for (const line of layout) {
    let newWord = true, newLine = true;
    for (const glyph of line.chars) {
      const space = /^\s+$/u.test(glyph.ch);
      if (!space && (newLine || settings.unit === 'letter' || (settings.unit === 'word' && newWord))) count++;
      glyph.rank = Math.max(0,count-1);
      newWord = space;
      if (!space) newLine = false;
    }
  }
  const start = Math.min(o.delay || 0, S.d*.65);
  const end = Math.max(start,S.d-(o.outEarly || 0));
  const gap = Math.max(0,settings.gap ?? .065);
  const dur = Math.max(.05,settings.duration ?? .42);
  const span = dur + Math.max(0,count-1)*gap;
  const fit = Math.min(1, .46*(end-start)/span);
  return glyph => {
    const rank = settings.reverse ? count-1-glyph.rank : glyph.rank;
    const k = ease.outQuart(clamp(((S.t-start)/Math.max(.0001,fit)-rank*gap)/dur));
    const q = settings.exit
      ? ease.outQuart(clamp(((end-S.t)/Math.max(.0001,fit)-rank*gap)/dur))
      : 1-ease.inCubic(clamp(1-(end-S.t)/Math.max(.01,Math.min(o.outDur ?? .5,(end-start)*.4))));
    return k*q;
  };
}

// Labels inside custom artwork already have a font, baseline, transform and
// alignment. Use the original canvas call at rest to preserve text shaping.
export function motionLabel(ctx, S, text, x, y, options = {}) {
  const { maxWidth, outline, delay = 0 } = options;
  const motion = S.params?.typeMotion;
  function paint(str, px, py, width) {
    if (outline) ctx.strokeText(str, px, py);
    if (width == null) ctx.fillText(str, px, py);
    else ctx.fillText(str, px, py, width);
  }
  if (!motion || !text) return paint(text, x, y, maxWidth);
  const parts = motion.unit === 'letter' ? textUnits(text)
    : motion.unit === 'word' ? text.split(/(\s+)/u).filter(Boolean) : [text];
  const chars = parts.map(ch => ({ ch }));
  const visibility = sequenceText([{chars}], motion, S, { delay });
  if (chars.every(c => visibility(c) === 1)) return paint(text, x, y, maxWidth);

  const m = ctx.measureText(text);
  if (!m.width) return;
  const size = Math.max(1, m.actualBoundingBoxAscent + m.actualBoundingBoxDescent);
  const centerY = (m.actualBoundingBoxDescent - m.actualBoundingBoxAscent) / 2;
  const left = ctx.textAlign === 'center' ? -m.width / 2 : ctx.textAlign === 'right' ? -m.width : 0;
  ctx.save();
  ctx.translate(x, y + centerY);
  if (maxWidth && m.width > maxWidth) ctx.scale(maxWidth / m.width, 1);
  ctx.textAlign = 'center';
  if (motion.style === 'reveal') {
    ctx.beginPath();
    ctx.rect(left - size, -size * .65, m.width + 2 * size, size * 1.3);
    ctx.clip();
  }
  let prefix = '';
  for (const c of chars) {
    prefix += c.ch;
    const k = visibility(c);
    if (!k || !c.ch.trim()) continue;
    const cx = left + ctx.measureText(prefix).width - ctx.measureText(c.ch).width / 2;
    const fx = glyphMotion(motion, k, cx - left - m.width / 2, size, size * 1.3);
    ctx.save();
    ctx.globalAlpha *= fx.alpha;
    ctx.translate(cx + fx.dx, fx.dy);
    ctx.scale(fx.scale, fx.scale);
    paint(c.ch, 0, -centerY);
    ctx.restore();
  }
  ctx.restore();
}

export function glyphMotion({style, amount = 1}, k, offset, size, lineHeight) {
  const travel = (1 - k) * amount;
  return {
    dx: style === 'focus' ? offset * travel * .42 : 0,
    dy: style === 'reveal' ? lineHeight * travel : style === 'lift' ? size * .65 * travel : 0,
    scale: style === 'stamp' ? 1 + .8 * travel : 1,
    alpha: style === 'reveal' ? Math.min(1, k * 4) : k,
  };
}
