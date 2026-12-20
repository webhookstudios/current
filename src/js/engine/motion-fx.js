import { clamp, ease } from '../util.js';

export const mattes = [
  ['none','None'], ['right','Wipe right'], ['left','Wipe left'], ['up','Wipe up'], ['down','Wipe down'],
  ['diagonal','Diagonal'], ['iris','Iris'], ['split','Center split'], ['blinds','Blinds'],
  ['diamond','Diamond'], ['luma','Image brightness'], ['alpha','Image alpha'],
];

export const imageMatte = m => m?.mode === 'luma' || m?.mode === 'alpha';
export const hasMotionFx = c => !!(c.anim?.matte || c.anim?.shutter > 0);

export function revealAt(c, t) {
  const m = c.anim?.matte;
  if (!m) return 1;
  const span = Math.max(0,m.enter) + Math.max(0,m.exit);
  const fit = span > c.duration ? c.duration/span : 1;
  const enter = m.enter > 0 ? (t-c.start)/(fit*m.enter) : 1;
  const exit = m.exit > 0 ? (c.start+c.duration-t)/(fit*m.exit) : 1;
  const p = clamp(Math.min(enter,exit));
  return m.linear ? p : ease.inOutCubic(p);
}

// Sample the same placement function as playback. Each row maps an output
// pixel back to source UVs at a different instant of the shutter interval.
export function shutterSamples(clip, t, fps, placement) {
  const angle = clamp(clip.anim?.shutter || 0, 0, 360);
  if (!angle) return null;
  const span = angle / (360 * (fps || 30));
  const first = placement(t-span/2), last = placement(t+span/2);
  const travel = Math.hypot(last.cx-first.cx,last.cy-first.cy) +
    Math.hypot(last.w-first.w,last.h-first.h)/2 +
    Math.abs(last.rot-first.rot)*Math.hypot(first.w,first.h)/2;
  if (travel < .45) return null;
  const count = clamp(Math.ceil(travel/1.5), 3, 12);
  const rows = new Float32Array(count*8);
  for (let i=0;i<count;i++) {
    const {cx,cy,w,h,rot,ad} = placement(t+span*((i+.5)/count-.5));
    if (!w || !h) continue;
    const cos = Math.cos(rot), sin = Math.sin(rot);
    rows.set([cos/w,sin/w,.5-(cos*cx+sin*cy)/w,ad.opacity,
      -sin/h,cos/h,.5+(sin*cx-cos*cy)/h,0],i*8);
  }
  return { rows, count };
}

export const matteGLSL = `
uniform int uMatteMode;
uniform vec3 uMatte; // progress, feather, reverse
uniform sampler2D uMatteImage;
float coverage(vec2 uv) {
  if (uMatteMode == 0 || uMatte.x >= 1.0) return 1.0;
  if (uMatte.x <= 0.0) return 0.0;
  vec2 d = abs(uv*2.0-1.0);
  float v = uv.x;
  if (uMatteMode == 2) v = 1.0-uv.x;
  else if (uMatteMode == 3) v = 1.0-uv.y;
  else if (uMatteMode == 4) v = uv.y;
  else if (uMatteMode == 5) v = (uv.x+uv.y)*.5;
  else if (uMatteMode == 6) v = length(d*vec2(uAspect,1.0))/length(vec2(uAspect,1.0));
  else if (uMatteMode == 7) v = d.x;
  else if (uMatteMode == 8) v = fract(uv.x*8.0);
  else if (uMatteMode == 9) v = (d.x+d.y)*.5;
  else if (uMatteMode >= 10) {
    vec4 img = texture(uMatteImage,uv);
    v = 1.0 - (uMatteMode == 10 ? luma(img.rgb)*img.a : img.a);
  }
  if (uMatte.z > 0.5) v = 1.0-v;
  float edge = max(.0005,uMatte.y);
  float p = mix(-edge,1.0+edge,uMatte.x);
  return smoothstep(v-edge,v+edge,p);
}`;

export const shutterGLSL = `
uniform vec4 uRows[24];
uniform int uCount;
uniform vec4 uCrop;
uniform vec2 uFlip, uRes;
void main(){
  vec3 pos = vec3(gl_FragCoord.x,uRes.y-gl_FragCoord.y,1.0);
  vec4 sum = vec4(0.0);
  for (int i=0; i<12; i++) {
    if (i>=uCount) break;
    vec4 a=uRows[i*2], b=uRows[i*2+1];
    vec2 local=vec2(dot(a.xyz,pos),dot(b.xyz,pos));
    vec2 quad=(local-uCrop.xy)/max(vec2(.00001),1.0-uCrop.xy-uCrop.zw);
    if (all(greaterThanEqual(quad,vec2(0.0))) && all(lessThanEqual(quad,vec2(1.0))))
      sum += placed(mix(local,1.0-local,uFlip),quad)*a.w;
  }
  o=sum*(uOpacity/float(uCount));
}`;
