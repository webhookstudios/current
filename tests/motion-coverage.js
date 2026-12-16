import { TITLES } from '../src/js/templates/titles.js';
import { drawTemplateTo } from '../src/js/engine/renderer.js';

await document.fonts.ready;
const cv = Object.assign(document.createElement('canvas'),{width:384,height:216});
const ctx = cv.getContext('2d',{willReadFrequently:true});
const missing = [];
for (const tpl of TITLES) {
  if (tpl.timer != null) continue;
  const clip = {type:'title',start:0,duration:tpl.dur || 5,template:tpl.id,params:{}};
  const motion = {style:'stamp',unit:'letter',duration:1,gap:.09,exit:true};
  const frame = (t,typeMotion) => {
    clip.params.typeMotion = typeMotion;
    drawTemplateTo(ctx,clip,cv.width,cv.height,t);
    return ctx.getImageData(0,0,cv.width,cv.height).data;
  };
  if (![.15,.31,.72,.88].some(f=>{
    const t = f*clip.duration;
    const a = frame(t,null), b = frame(t,motion);
    return a.some((v,i)=>Math.abs(v-b[i])>4);
  })) missing.push(tpl.id);
}
console.log('[test]',missing.length ? 'FAILED' : 'ALL OK',JSON.stringify(missing));
window.native.selftestDone(missing.length ? 1 : 0);
