import { lottieShapes } from './lottie-shapes.js';
import { clamp, ease } from '../util.js';

// Interpret a detached geometric document. Never insert supplied nodes into
// the UI or load referenced files. Only serializable source lives in a clip.
const cache=new Map();
const numbers=s=>s.trim().split(/[\s,]+/).map(Number);
function svgShapes(source) {
  if (/<!DOCTYPE|<!ENTITY|<\?xml-stylesheet/i.test(source)) throw Error('Use a self-contained SVG without external declarations.');
  const doc=new DOMParser().parseFromString(source,'image/svg+xml');
  const root=doc.documentElement;
  if(root.localName!=='svg'||doc.querySelector('parsererror')) throw Error('Invalid SVG document.');
  const [x,y,w,h]=root.hasAttribute('viewBox')?numbers(root.getAttribute('viewBox')):
    [0,0,parseFloat(root.getAttribute('width')),parseFloat(root.getAttribute('height'))];
  if(![x,y,w,h].every(Number.isFinite)||w<=0||h<=0) throw Error('SVG needs a viewBox or a width and height.');
  const parts=[];
  function visit(el,style,matrix,opacity,depth) {
    const tag=el.localName;
    if(['title','desc','metadata'].includes(tag)) return;
    if(depth>24||parts.length>=512) throw Error('Simplify the SVG to 512 shapes or fewer.');
    if(!['svg','g','path','circle','ellipse','rect','line','polygon','polyline'].includes(tag)||
       ['filter','clip-path','mask','class'].some(a=>el.hasAttribute(a))||el.style?.transform)
      throw Error('Use plain SVG shapes, solid paints and groups. Unsupported element or styling on '+tag+'.');
    const attr=(k,def)=>el.style?.getPropertyValue(k)||el.getAttribute(k)||def;
    if(attr('display')==='none'||attr('visibility')==='hidden') return;
    if(attr('filter')||attr('clip-path')||attr('mask')||attr('stroke-dasharray'))
      throw Error('Use solid strokes without filters, masks or clipping.');
    const paint={...style};
    for(const key of Object.keys(style)) paint[key]=attr(key,style[key]);
    opacity*=Number(attr('opacity',1));
    const local=el.transform?.baseVal?.consolidate()?.matrix;
    if(local) matrix=matrix.multiply(new DOMMatrix([local.a,local.b,local.c,local.d,local.e,local.f]));
    if(tag==='g'||tag==='svg') {
      for(const child of el.children) visit(child,paint,matrix,opacity,depth+1);
      return;
    }
    for (const color of [paint.fill,paint.stroke]) {
      if(color!=='none'&&(!CSS.supports('color',color)||/var\(|currentColor/i.test(color)))
        throw Error('SVG paint must be a solid color.');
    }
    const val=k=>Number(el.getAttribute(k)||0);
    const path=tag==='path'?new Path2D(el.getAttribute('d')||''):new Path2D();
    if(tag==='rect'){
      const args=[val('x'),val('y'),val('width'),val('height')];
      if(path.roundRect&&val('rx')) path.roundRect(...args,val('rx'));
      else path.rect(...args);
    } else if(tag==='circle'||tag==='ellipse'){
      path.ellipse(val('cx'),val('cy'),val('r')||val('rx'),val('r')||val('ry'),0,0,Math.PI*2);
    } else if(tag==='line') {
      path.moveTo(val('x1'),val('y1'));path.lineTo(val('x2'),val('y2'));
    } else if(tag==='polyline'||tag==='polygon'){
      const coords=numbers(el.getAttribute('points')||'');
      if(coords.length%2||!coords.every(Number.isFinite)) throw Error('Invalid SVG coordinates.');
      for(let j=0;j<coords.length;j+=2) path.lineTo(coords[j],coords[j+1]);
      if(tag==='polygon') path.closePath();
    }
    const width=parseFloat(paint['stroke-width']);
    if(paint.fill==='none'&&(paint.stroke==='none'||!width)) return;
    parts.push({name:el.id||tag+' '+(parts.length+1),draw(ctx,time,tint){
      ctx.transform(matrix.a,matrix.b,matrix.c,matrix.d,matrix.e,matrix.f);
      const alpha=ctx.globalAlpha*opacity;
      if(paint.fill!=='none') {
        ctx.globalAlpha=alpha*Number(paint['fill-opacity']);
        ctx.fillStyle=tint||paint.fill;
        ctx.fill(path,paint['fill-rule']==='evenodd'?'evenodd':'nonzero');
      }
      if(paint.stroke!=='none'&&width>0) {
        ctx.globalAlpha=alpha*Number(paint['stroke-opacity']);
        ctx.strokeStyle=tint||paint.stroke; ctx.lineWidth=width;
        ctx.lineCap=paint['stroke-linecap'];ctx.lineJoin=paint['stroke-linejoin'];
        ctx.stroke(path);
      }
    }});
  }
  visit(root,{fill:'black',stroke:'none','stroke-width':'1','stroke-linecap':'butt','stroke-linejoin':'miter',
    'fill-rule':'nonzero','fill-opacity':'1','stroke-opacity':'1'},new DOMMatrix().translate(-x,-y),1,0);
  if(!parts.length) throw Error('No visible vector shapes found.');
  return {w,h,parts};
}

export function artwork(source) {
  if(typeof source!=='string'||source.length>1024*1024) throw Error('Choose an SVG or Lottie JSON up to 1 MB.');
  if(cache.has(source)) return cache.get(source);
  const art=source.trimStart().startsWith('<')?svgShapes(source):lottieShapes(JSON.parse(source));
  if(cache.size>=16) cache.delete(cache.keys().next().value);
  cache.set(source,art);
  return art;
}

export function drawArtwork(ctx,S,source) {
  const p=S.params||{}, art=artwork(source);
  const scale=840*S.u*(S.scale||1)/Math.max(art.w,art.h);
  const elapsed=S.t*(p.rate??1);
  let time=art.duration && (p.loop??!p.artwork) ? elapsed%art.duration : elapsed;
  if (art.duration && p.reverse) time=Math.max(0,art.duration-time);
  const mode=p.reveal || (art.duration?'none':'cascade');
  const k=clamp(S.t/Math.max(.01,Math.min(S.d*.8,p.drawTime??1)));
  ctx.save();
  try {
    ctx.translate(S.W/2,S.H/2);ctx.scale(scale,scale);ctx.translate(-art.w/2,-art.h/2);
    const width=mode==='wipe'?art.w*ease.inOutCubic(k):art.w;
    ctx.beginPath();ctx.rect(p.reverse?art.w-width:0,0,width,art.h);ctx.clip();
    art.parts.forEach((part,i)=>{
      if(p.hidden?.includes(i)) return;
      ctx.save();
      try {
        if (mode==='cascade') {
          const rank=(p.reverse?art.parts.length-1-i:i)/Math.max(1,art.parts.length-1);
          const v=clamp((k-rank*.65)/.35);
          ctx.globalAlpha*=v;ctx.translate(0,(1-ease.outCubic(v))*art.h*.085);
        }
        part.draw(ctx,time,p.tint?S.colors[0]:p.inks?.[i]);
      } finally {ctx.restore();}
    });
  } finally {ctx.restore();}
}

export const fileArt={id:'ink-artwork',name:'Vector artwork',cat:'Vector Ink',art:true,colors:['#ffffff'],dur:4,
  draw:(ctx,S)=>drawArtwork(ctx,S,S.params.artwork)};

// Original geometric artwork. The presets and file importer share a renderer.
function preset(id,name,source) {
  return {...fileArt,id,name,source,draw:(ctx,S)=>drawArtwork(ctx,S,source)};
}
const svg=body=>'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 400">'+body+'</svg>';
const meters=Array.from({length:13},(_,i)=>{
  const height=j=>28+Math.round((.5+.5*Math.sin(i*7.2+j*1.9))*(195-19*Math.abs(i-6)));
  const keys=Array.from({length:9},(_,j)=>({t:j*6,s:[16,height(j%8)],o:{x:.34,y:0},i:{x:.66,y:1}}));
  return {ty:4,nm:'Band '+(i+1),ip:0,op:48,ks:{p:{k:[32+28*i,200]}},shapes:[
    {ty:'rc',p:{k:[0,0]},s:{a:1,k:keys},r:{k:8}},
    {ty:'fl',c:{k:i%3?[1,.94,.76]:[1,.46,.18]}},
  ]};
});
export const artElements=[
  preset('ink-compass','Field Compass',svg(`
    <circle id="Dial" cx="200" cy="200" r="158" fill="#102d39" stroke="#fff1c9" stroke-width="5"/>
    <path id="Ticks" stroke="#fff1c9" stroke-width="6" d="M200 58V90 M200 310V342 M58 200H90 M310 200H342 M99 99L115 115 M285 285L301 301 M99 301L115 285 M285 115L301 99"/>
    <g transform="rotate(28 200 200)">
      <polygon id="South" fill="#fff1c9" points="158 200 200 331 242 200"/>
      <polygon id="North" fill="#fd7659" points="158 200 200 69 242 200"/>
    </g>
    <circle id="Pivot" fill="#102d39" cx="200" cy="200" r="14"/>`)),
  preset('ink-frame','Focus Marks',svg(`
    <g fill="none" stroke="#fff9ed" stroke-width="6" stroke-linecap="round">
      <path d="M16 143 V78 H81"/><path d="M319 78 H384 V143"/>
      <path d="M384 257 V322 H319"/><path d="M81 322 H16 V257"/>
      <path d="M176 200H224 M200 176V224" stroke-width="3"/>
    </g><circle id="Light" fill="#ff503d" cx="344" cy="117" r="12"/>`)),
  preset('ink-pin','Place Pin',svg(`
    <ellipse id="Ground" fill="#122133" opacity=".65" cx="200" cy="342" rx="94" ry="17"/>
    <path id="Pin" fill="#f84943" stroke="white" stroke-width="8" d="M200 339 C180 302 85 220 85 151 C85 0 315 0 315 151 C315 220 220 302 200 339Z"/>
    <circle id="Centre" fill="white" cx="200" cy="151" r="48"/>`)),
  preset('ink-verified','Check Seal',svg(`
    <circle id="Seal" cx="200" cy="200" r="140" fill="#136553" stroke="#edffd8" stroke-width="9"/>
    <path id="Check" d="M129 199 L179 249 L277 145" fill="none" stroke="#edffd8" stroke-width="26" stroke-linecap="round" stroke-linejoin="round"/>`)),
  preset('ink-meters','Sound Levels',JSON.stringify({w:400,h:400,ip:0,op:48,fr:24,layers:meters})),
];
