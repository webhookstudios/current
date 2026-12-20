import { motionLabel } from './type-motion.js';
import { piece, tx, kin, ease } from './scenekit.js';
import { fontStr } from './textfx.js';

// Measure the visible ink so the rows line up with the stamp regardless
// of the typeface's ascenders or the length of the editable phrase.
function fitWord(ctx, S, text, w, h) {
  const family = S.font || 'Anton';
  const size = Math.max(1, h * S.scale);
  const font = fontStr(family, 400, size);
  ctx.font = font;
  const m = ctx.measureText(text);
  const width = Math.max(1, m.actualBoundingBoxRight + m.actualBoundingBoxLeft);
  const height = Math.max(1, m.actualBoundingBoxAscent + m.actualBoundingBoxDescent);
  const scale = Math.min(w/width, h/height, 1.3);
  return {
    width: width*scale, height: height*scale,
    draw(c, color) {
      c.save();
      c.font = font;
      c.fillStyle = color;
      c.scale(scale, scale);
      motionLabel(c, S, text, (m.actualBoundingBoxLeft-m.actualBoundingBoxRight)/2,
        (m.actualBoundingBoxAscent-m.actualBoundingBoxDescent)/2);
      c.restore();
    },
  };
}

export function kineticBold(ctx, S) {
  const { W,H,colors } = S;
  const words = [0,1,2].map(i => tx(S,i).trim().replace(/\s+/g,' ').toUpperCase());
  const beat = Math.min(1, S.d/2.2);
  const enter = (delay, duration, curve) => kin(S, delay*beat, duration*beat, curve);
  const exit = enter(S.d/beat-.42,.42,ease.inCubic);
  const tall = W < H;
  const width = Math.min(W*.78,H*1.28);
  const height = Math.min(H*.285,width*.32);
  const gap = height*.105;
  const stampW = words[1] ? Math.min(width*.42, Math.max(width*.22, words[1].length*height*.24)) : 0;
  ctx.save();
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  const first = fitWord(ctx,S,words[0],width-(tall ? 0 : stampW+gap),height);
  const last = fitWord(ctx,S,words[2],width,height);
  const stamp = fitWord(ctx,S,words[1],stampW*.81,height*.62);
  const row = first.width + (stampW ? gap+stampW : 0);
  const topY = H/2 - (tall ? height*1.13 : (height+gap)/2);
  const bottomY = H-topY;
  const firstX = tall ? W/2 : (W-row+first.width)/2;
  const stampX = tall ? W/2 : (W+row-stampW)/2;
  const stampY = tall ? H/2 : topY;
  const hit = enter(.37,.38,ease.inOutCubic);
  const punch = enter(0,.32,ease.outBack);
  const land = enter(.64,.29,ease.outBack);
  const rise = enter(.85,.42,ease.outExpo);

  piece(ctx,{x:firstX-first.width/2,y:topY-height/2,w:first.width,h:height},c=>{
    if (!punch) return;
    c.translate(W/2+(firstX-W/2)*hit-exit*W, H/2+(topY-H/2)*hit);
    const scale = punch*(1+(1-hit)*.45);
    c.transform(scale,0,-.085*scale,scale,0,0);
    first.draw(c,colors[0]);
  });

  piece(ctx,{x:stampX-stampW/2,y:stampY-height/2,w:stampW,h:height},c=>{
    if (!land || !stampW) return;
    c.translate(stampX+exit*W,stampY);
    c.rotate(-.09+(1-land)*.32);
    c.scale(land,land);
    c.fillStyle = colors[2];
    c.fillRect(-stampW/2,-height*.44,stampW,height*.88);
    stamp.draw(c,colors[3]);
  });

  piece(ctx,{x:(W-last.width)/2,y:bottomY-height/2,w:last.width,h:height},c=>{
    if (!rise) return;
    c.beginPath();
    c.rect(0,bottomY-height*.53,W,height*1.1);
    c.clip();
    c.translate(W/2,bottomY+(1-rise+exit)*height*1.15);
    c.transform(1,0,-.085,1,0,0);
    last.draw(c,colors[1]);
  });
  ctx.restore();
}
