import { inout, piece } from './textfx.js';
import { ease } from '../util.js';

export const ARROW_CALLOUT = 'call-arrow';
export const arrowPieceKey = 'p1'; // The existing text remains p0.
export const arrowDefaults = { style: 'curved', bend: 30, width: 10, head: 45 };

export function arrowPoints(width, height, settings = {}) {
  const unit = Math.min(width, height) / 1080;
  return {
    tail: settings.tail ?? [.62, .3 + 40*unit/height],
    tip: settings.tip ?? [.62 - 200*unit/width, .3 + 200*unit/height],
  };
}

export function drawCalloutArrow(ctx, S, color) {
  const settings = { ...arrowDefaults, ...S.params?.arrow };
  const { tail, tip } = arrowPoints(S.W, S.H, settings);
  const x = tail[0]*S.W, y = tail[1]*S.H;
  const dx = tip[0]*S.W-x, dy = tip[1]*S.H-y;
  const progress = inout(S, 0, .7, .4, ease.outCubic);
  const mid = settings.style === 'elbow' ? [x+dx,y] : [
    x+dx/2 - dy*settings.bend/100, y+dy/2 + dx*settings.bend/100,
  ];
  const point = t => {
    if (settings.style === 'straight') return [x+dx*t,y+dy*t];
    if (settings.style === 'elbow') {
      const turn = Math.abs(dx)/(Math.abs(dx)+Math.abs(dy));
      return t <= turn && turn > 0
        ? [x+dx*t/turn,y] : [x+dx,y+dy*(t-turn)/(1-turn)];
    }
    return [(1-t)**2*x+2*(1-t)*t*mid[0]+t*t*(x+dx),
      (1-t)**2*y+2*(1-t)*t*mid[1]+t*t*(y+dy)];
  };
  const pad = Math.max(settings.width,settings.head)*S.u;
  const xs = [x,x+dx,mid[0]], ys = [y,y+dy,mid[1]];
  const left = Math.min(...xs)-pad, top = Math.min(...ys)-pad;
  piece(ctx, { x:left, y:top, w:Math.max(...xs)+pad-left, h:Math.max(...ys)+pad-top }, c => {
    if (progress <= 0 || Math.hypot(dx,dy) < 1) return;
    c.strokeStyle = color;
    c.lineWidth = settings.width*S.u;
    c.lineCap = c.lineJoin = 'round';
    c.beginPath();
    c.moveTo(x,y);
    const segments = Math.ceil(32*progress);
    // The last segment reaches the exact point, even during the reveal.
    for (let i=1; i<=segments; i++) c.lineTo(...point(progress*i/segments));
    c.stroke();
    if (progress < .95) return;
    const [px,py] = point(progress), [previousX,previousY] = point(progress-.01);
    const angle = Math.atan2(py-previousY,px-previousX);
    const head = Math.min(settings.head*S.u,Math.hypot(dx,dy)*.75);
    c.beginPath();
    c.moveTo(px-head*Math.cos(angle-.6),py-head*Math.sin(angle-.6));
    c.lineTo(px,py);
    c.lineTo(px-head*Math.cos(angle+.6),py-head*Math.sin(angle+.6));
    c.stroke();
  }, 'arrow');
}
