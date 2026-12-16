import { TITLES } from '../src/js/templates/titles.js';
import { drawTemplateTo } from '../src/js/engine/renderer.js';
const canvas=document.createElement('canvas');
canvas.width=320; canvas.height=180;
const ctx=canvas.getContext('2d',{willReadFrequently:true});
let fields=0,bad=0;
await document.fonts.ready;
for(const tpl of TITLES){
  const texts=tpl.texts || [];
  const clip={type:'title',template:tpl.id,start:0,duration:tpl.dur,params:{texts:[...texts]}};
  const frame=t=>{
    drawTemplateTo(ctx,clip,320,180,t);
    return new Uint32Array(ctx.getImageData(0,0,320,180).data.buffer);
  };
  const cache=new Map();
  for(const [i,value] of texts.entries()){
    if (i === tpl.timer) continue; // Timer length retimes the clip in sections.js.
    fields++;
    const replacement=tpl.id.includes('news-weather')&&i===12?'snow storm sun rain fog':/^[\d.,; %]+$/.test(value)&&/[ ,;]\d/.test(value)?'18 32 10 25 5 10':'37';
    const changed=[.58,.28,.83,.1,1-1/tpl.dur].some(k=>{
      if(!cache.has(k))cache.set(k,frame(k*tpl.dur));
      clip.params.texts[i]=replacement;
      const edited=frame(k*tpl.dur);
      clip.params.texts[i]=value;
      return cache.get(k).some((v,j)=>edited[j]!==v);
    });
    if(!changed){console.log('[test] unchanged',tpl.id,i,value);bad++;}
  }
}
console.log('[test]',bad?'FAILED '+bad:'ALL OK',fields);
window.native.selftestDone(bad?1:0);
