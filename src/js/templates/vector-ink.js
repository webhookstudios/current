import { clamp, ease } from '../util.js';

// One continuous contour. Cache geometry, never the animated dash or colour.
// This accepts path coordinates only. No SVG markup is mounted in the page.
const paths = new Map();
export function vectorPath(data) {
  if (typeof data !== 'string' || data.length > 4096) return null;
  if (paths.has(data)) return paths.get(data);
  const tokens = data.match(/[a-z]|[-+]?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?|[^,\s]/gi) || [];
  if (!/^[Mm]$/.test(tokens[0]) || tokens.length > 1000) return null;
  const counts = {M:2,L:2,H:1,V:1,Q:4,C:6,S:4,T:2};
  let cmd, i=0;
  const normalized=[];
  while (i<tokens.length) {
    if (/^[a-z]$/i.test(tokens[i])) {
      cmd=tokens[i++];
      if (i>1 && /[mM]/.test(cmd)) return null;
      if (/[zZ]/.test(cmd) && i===tokens.length) { normalized.push('Z'); break; }
      normalized.push(cmd);
    }
    const count=counts[cmd.toUpperCase()];
    if (!count || i+count>tokens.length) return null;
    for(let j=0;j<count;j++) {
      const v=Number(tokens[i++]);
      if(!Number.isFinite(v) || Math.abs(v)>1e6) return null;
      normalized.push(v);
    }
  }
  const d=normalized.join(' ');
  const guide=document.createElementNS('http://www.w3.org/2000/svg','path');
  guide.setAttribute('d',d);
  const length=guide.getTotalLength();
  if (!Number.isFinite(length) || length<=0) return null;
  let left=Infinity, right=-Infinity, top=Infinity, bottom=-Infinity;
  for(let j=0;j<=128;j++) {
    const {x,y}=guide.getPointAtLength(j/128*length);
    left=Math.min(left,x); right=Math.max(right,x);
    top=Math.min(top,y); bottom=Math.max(bottom,y);
  }
  const extent=Math.max(right-left,bottom-top);
  if (!(extent>1e-6)) return null;
  const result={path:new Path2D(d),length,extent,x:(left+right)/2,y:(top+bottom)/2};
  if (paths.size>=48) paths.delete(paths.keys().next().value);
  paths.set(data,result);
  return result;
}

function ink(id,name,vector,colors,weight) {
  return {id,cat:'Vector Ink',name,vector,colors,weight,dur:4,draw(ctx,S) {
    const p=S.params || {};
    const geo=vectorPath(p.path) || vectorPath(vector);
    const duration=Math.min(S.d*.75,p.drawTime ?? 1.12);
    const progress=ease.inOutCubic(clamp(S.t/Math.max(.01,duration)));
    if(!geo || !progress) return;
    const size=S.u*(S.scale || 1), zoom=805*size/geo.extent;
    const width=(p.weight ?? weight)*size/zoom;
    ctx.save();
    ctx.globalAlpha*=clamp((S.d-S.t)/Math.min(.32,S.d*.2));
    ctx.translate(S.W/2,S.H/2);
    ctx.scale(zoom,zoom);
    ctx.translate(-geo.x,-geo.y);
    ctx.lineJoin='round'; ctx.lineCap='round';
    if(progress<1) {
      ctx.setLineDash([geo.length,geo.length]);
      ctx.lineDashOffset=(p.reverse?-1:1)*(1-progress)*geo.length;
    }
    if (p.outline!==false) {
      ctx.strokeStyle=S.colors[1] || colors[1]; ctx.lineWidth=width*1.46;
      ctx.stroke(geo.path);
    }
    ctx.strokeStyle=S.colors[0] || colors[0]; ctx.lineWidth=width; ctx.stroke(geo.path);
    ctx.restore();
  }};
}

export const vectorElements = [
  ink('ink-pointer','Loop Arrow','M 2 111 C 83 139 192 47 134 38 C 75 29 89 164 303 9 L 254 10 L 303 9 L 287 58',['#ffda5b','#231c23'],13),
  ink('ink-oval','Marker Circle','M 270 19 C 166 -5 8 7 8 84 C 8 160 310 151 315 77 C 319 23 174 3 69 38',['#ff6153','#391f2c'],16),
  ink('ink-trace','Ridgeline','M 0 143 L 48 89 62 102 99 57 115 69 159 4 185 47 200 37 265 112 283 91 330 143',['#fff9df','#0b252d'],10),
];
