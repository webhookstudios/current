// The first and last points are fixed at (0,0) and (1,1). Control points
// stay in the unit square so opacity and scale remain valid for all clips.
export const curves = {
  linear: ['Linear', [0, 0, 1, 1]],
  accelerate: ['Ease in', [.42, 0, 1, 1]],
  decelerate: ['Ease out', [0, 0, .58, 1]],
  smooth: ['Ease in and out', [.42, 0, .58, 1]],
  glide: ['Glide', [.26, .75, .39, 1]],
  snap: ['Snap and settle', [.06, .98, .12, 1]],
  dramatic: ['Slow, fast, slow', [.76, 0, .24, 1]],
};

export const validHandles = p => Array.isArray(p) && p.length === 4 &&
  p.every(v => Number.isFinite(v) && v >= 0 && v <= 1);

export function handlesFor(a, key) {
  const curve = a[key + 'Curve'];
  if (curve === 'custom' && validHandles(a[key + 'Handles'])) return a[key + 'Handles'];
  if (Object.hasOwn(curves, curve)) return curves[curve][1];
  if (key === 'loop' || ['pop', 'bounce', 'swing'].includes(a[key])) return curves.linear[1];
  // Cubic in/out drawn exactly as a parametric curve with x(t) = t.
  return [1/3, key === 'in' ? 1 : 0, 2/3, key === 'in' ? 1 : 0];
}

function cubic(t, a, b) {
  const s = 1 - t;
  return 3*s*t*(s*a + t*b) + t*t*t;
}

// Invert the time coordinate. Bisection also works for vertical tangents.
export function bezierAt(x, [x1,y1,x2,y2]) {
  if (x <= 0 || x >= 1 || (x1 === y1 && x2 === y2)) return Math.max(0, Math.min(1,x));
  let lo = 0, hi = 1;
  for (let i = 0; i < 22; i++) {
    const t = (lo + hi) / 2;
    if (cubic(t, x1, x2) < x) lo = t;
    else hi = t;
  }
  return cubic((lo + hi) / 2, y1, y2);
}

export function curvedTime(a, key, progress) {
  const id = a[key + 'Curve'];
  if (Object.hasOwn(curves, id)) return bezierAt(progress, curves[id][1]);
  if (id === 'custom' && validHandles(a[key + 'Handles'])) return bezierAt(progress, a[key + 'Handles']);
  return null; // Preserve the original preset's exact math on existing clips.
}

// Only explicitly edited timing is fitted. A later trim scales both motions
// proportionally without losing the stored durations when the clip grows again.
export function timing(c) {
  const a = c.anim || {};
  const positive = (v, fallback) => Number.isFinite(v) && v > 0 ? v : fallback;
  const t = {
    inDur: a.in ? Math.max(.05, positive(a.inDur,.6)) : 0,
    outDur: a.out ? Math.max(.05, positive(a.outDur,.6)) : 0,
    inDelay: a.in ? positive(a.inDelay,0) : 0,
    outDelay: a.out ? positive(a.outDelay,0) : 0,
  };
  const total = t.inDur + t.outDur + t.inDelay + t.outDelay;
  if (a.fitTiming && total > c.duration) {
    for (const k of Object.keys(t)) t[k] *= c.duration / total;
  }
  return t;
}
