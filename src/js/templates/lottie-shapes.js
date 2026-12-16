// A timeline sampler for self-contained 2D shape layers. No external assets,
// scripts, DOM player, or animation clock. Every frame is independently seekable.
import { bezierAt } from './motion.js';
import { clamp } from '../util.js';

const first = value => Array.isArray(value) ? value[0] : value;
function interpolate(a,b,t) {
  if (Array.isArray(a)) return a.map((n,i)=>interpolate(n,b[i],t));
  if (a && a.v) return {c:a.c,v:interpolate(a.v,b.v,t),i:interpolate(a.i,b.i,t),o:interpolate(a.o,b.o,t)};
  return a + (b-a)*t;
}

export function property(prop,frame,fallback) {
  if (!prop || prop.k == null) return fallback;
  const keys=prop.k;
  if (!Array.isArray(keys) || keys[0]?.t == null) return keys;
  let i=0;
  while (i+1<keys.length && keys[i+1].t<=frame) i++;
  const a=keys[i], b=keys[i+1];
  if (!b || frame<=a.t || a.h===1) return a.s ?? keys[i-1]?.e ?? keys[i-1]?.s ?? fallback;
  const to=a.e ?? b.s;
  if (!to) return a.s;
  let k=clamp((frame-a.t)/(b.t-a.t));
  if (a.o && a.i) k=bezierAt(k,[first(a.o.x),first(a.o.y),first(a.i.x),first(a.i.y)]);
  if (a.to && a.ti) {
    const q=1-k;
    return a.s.map((v,j)=>v*q**3+3*(v+a.to[j])*k*q*q+3*(to[j]+a.ti[j])*k*k*q+to[j]*k**3);
  }
  return interpolate(a.s,to,k);
}
const scalar=(p,t,def=0)=>first(property(p,t,def));
const point=(p,t)=>p?.s===true?[scalar(p.x,t),scalar(p.y,t)]:property(p,t,[0,0]);

function transform(ctx,ks,t) {
  if (!ks) return;
  const [x,y]=point(ks.p,t), [ax,ay]=point(ks.a,t);
  const [sx,sy]=property(ks.s,t,[100,100]);
  ctx.translate(x,y);
  ctx.rotate(scalar(ks.r,t)*Math.PI/180);
  ctx.scale(sx/100,sy/100);
  ctx.translate(-ax,-ay);
  ctx.globalAlpha*=clamp(scalar(ks.o,t,100)/100);
}

function shape(path,item,t) {
  if (item.ty==='sh') {
    const data=first(property(item.ks,t));
    const {v,i,o,c}=data;
    path.moveTo(...v[0]);
    for(let j=1;j<v.length+Number(!!c);j++) {
      const n=j%v.length, m=j-1;
      path.bezierCurveTo(v[m][0]+o[m][0],v[m][1]+o[m][1],
        v[n][0]+i[n][0],v[n][1]+i[n][1],...v[n]);
    }
    if (c) path.closePath();
  } else {
    const [x,y]=point(item.p,t), [w,h]=point(item.s,t);
    if(item.ty==='el') {
      path.moveTo(x+w/2,y);
      path.ellipse(x,y,Math.abs(w/2),Math.abs(h/2),0,0,Math.PI*2);
      path.closePath();
    } else {
      const radius=Math.max(0,scalar(item.r,t));
      if (radius && path.roundRect) path.roundRect(x-w/2,y-h/2,w,h,radius);
      else path.rect(x-w/2,y-h/2,w,h);
    }
  }
}

function group(items,depth=0) {
  if (!Array.isArray(items) || depth>24) throw Error('Invalid or deeply nested shape group.');
  const active=items.filter(s=>!s.hd);
  const tr=active.find(s=>s.ty==='tr');
  if (tr?.sk?.a || tr?.sk?.k) throw Error('Skewed shape groups are unsupported.');
  const draws=[], geometry=[], paints=[];
  for (const s of active) {
    if(s.ty==='gr') draws.push(group(s.it,depth+1));
    else if(['sh','rc','el'].includes(s.ty)) geometry.push(s);
    else if(s.ty==='fl'||s.ty==='st') {
      if(s.d?.length) throw Error('Dashed Lottie strokes are unsupported.');
      paints.push(s);
    } else if(s.ty!=='tr') throw Error('Unsupported Lottie shape operator '+s.ty+'.');
  }
  if(geometry.length && !paints.length) throw Error('Each shape group needs its own fill or stroke.');
  return (ctx,t,tint)=>{
    ctx.save();
    try {
      transform(ctx,tr,t);
      if (geometry.length) {
        const path=new Path2D();
        for (const s of geometry) shape(path,s,t);
        for(let i=paints.length-1;i>=0;i--) {
          const paint=paints[i];
          const color=property(paint.c,t,[0,0,0]).slice(0,3).map(v=>Math.round(clamp(v)*255));
          const alpha=ctx.globalAlpha;
          ctx.globalAlpha*=clamp(scalar(paint.o,t,100)/100);
          const ink=tint || 'rgb('+color.join(',')+')';
          if(paint.ty==='fl') {
            ctx.fillStyle=ink; ctx.fill(path,paint.r===2?'evenodd':'nonzero');
          } else {
            const width=scalar(paint.w,t,1);
            ctx.strokeStyle=ink;ctx.lineWidth=width;
            ctx.lineCap=['','butt','round','square'][paint.lc]||'butt';
            ctx.lineJoin=['','miter','round','bevel'][paint.lj]||'miter';
            if(width>0) ctx.stroke(path);
          }
          ctx.globalAlpha=alpha;
        }
      }
      for(let i=draws.length-1;i>=0;i--) draws[i](ctx,t,tint);
    } finally {ctx.restore();}
  };
}

export function lottieShapes(data) {
  const {w,h,fr,ip=0,op,layers}=data;
  if(![w,h,fr,ip,op].every(Number.isFinite)||w<=0||h<=0||fr<=0||op<=ip||!Array.isArray(layers)||layers.length>256)
    throw Error('Expected Lottie JSON with dimensions, a frame range and shape layers.');
  const parts=layers.filter(l=>!l.hd).reverse().map((l,index)=>{
    if(l.ty!==4||l.ddd||l.parent!=null||l.tt||l.hasMask||l.masksProperties?.length||l.ef?.length)
      throw Error('Use 2D shape layers without parenting, masks, effects or linked assets.');
    const draw=group(l.shapes);
    return {name:l.nm || 'Shape '+(index+1),draw(ctx,time,tint){
      const f=Math.min(op-.0001,ip+time*fr);
      if(f<l.ip||f>=l.op) return;
      const t=(f-(l.st||0))/(l.sr||1);
      transform(ctx,l.ks,t);
      draw(ctx,t,tint);
    }};
  });
  if(!parts.length) throw Error('No visible shape layers found.');
  return {w,h,duration:(op-ip)/fr,parts};
}
