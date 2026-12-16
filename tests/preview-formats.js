// Compare the original-background preview to a stack of independent timeline
// layers rendered with the shared export renderer. No media encoder is involved.
import { makeThumbCanvas, drawPreview, postersReady } from '../src/js/ui/previews.js';
import { drawTemplateTo } from '../src/js/engine/renderer.js';
import { packById } from '../src/js/templates/packs.js';
import { samplePair } from '../src/js/ui/preview-media.js';
import { titleById } from '../src/js/templates/titles.js';

let bad = 0;
try {
  await postersReady;
  await document.fonts.ready;
  const sheet = makeThumbCanvas(1104, 5*396);
  const out = sheet.getContext('2d');
  out.fillStyle='#141517'; out.fillRect(0,0,sheet.width,sheet.height);
  for (const [w,h,x] of [[640,360,12],[360,360,506],[360,640,794]]) {
    const cv=makeThumbCanvas(w,h), expected=makeThumbCanvas(w,h), layer=makeThumbCanvas(w,h);
    const ctx=expected.getContext('2d');
    for (const id of ['intro-pro-block','intro-pro-panel','intro-pro-lesson','intro-pro-frame','intro-pro-bands']) {
      const pack=packById(id);
      for (const t of [0.6,2.5,4.5]) {
        ctx.fillStyle='#000'; ctx.fillRect(0,0,w,h);
        for (const l of pack.layers) {
          if (l.kind==='audio') continue;
          const clip={type:l.kind,template:l.id,start:l.at||0,duration:l.dur??pack.dur-(l.at||0),
            params:{colors:l.colors,texts:l.texts,...l.params}};
          if (!drawTemplateTo(layer.getContext('2d'),clip,w,h,t)) throw Error(l.id);
          ctx.drawImage(layer,0,0);
        }
        drawPreview(cv,'pack',id,t,pack.dur);
        if (cv.toDataURL()!==expected.toDataURL()) throw Error([id,w,h,t].join(' '));
      }
    }
    ['index','briefing','meridian','folio','postcard'].forEach((name,row)=>{
      const item=titleById('open-'+name);
      drawPreview(cv,'title',item.id,2.5,item.dur,undefined,undefined,samplePair(item));
      const height=h>w?352:270;
      const top=row*396;
      out.drawImage(cv,x,top+12+(352-height)/2,w*height/h,height);
      out.fillStyle='#fff'; out.font='15px sans-serif';
      out.fillText(item.cat+' / '+item.name,x,top+384);
    });
  }
  const path=decodeURIComponent(new URL('./out/formats.b64',import.meta.url).pathname);
  await window.native.writeText(path,sheet.toDataURL('image/jpeg',0.94).split(',')[1]);
  console.log('[test] ALL OK 45 preview comparisons');
} catch(e) {bad++; console.log('[test] FAIL',String(e),e.stack);}
await window.native.selftestDone(bad);
