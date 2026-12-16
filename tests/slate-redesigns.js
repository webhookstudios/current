import { drawPreview, makeThumbCanvas, postersReady } from '../src/js/ui/previews.js';
import { packById } from '../src/js/templates/packs.js';
import { titleById } from '../src/js/templates/titles.js';
import { drawTemplateTo } from '../src/js/engine/renderer.js';

const groups = [
  ['edu-formula','edu-blank','edu-fun-fact','intro-lesson','outro-chalk','intro-logo','outro-logo','intro-pro-number','outro-pro-number','intro-countdown'],
  ['outro-like-share','outro-watch-next','outro-endscreen','outro-swipe','game-neon-grid','game-neon-grid-end','game-boss','game-boss-end','game-starting','game-starting-end'],
];
let failures = 0;
try {
  await postersReady;
  await document.fonts.ready;
  const out = decodeURIComponent(new URL('./out/', import.meta.url).pathname);
  for (const [groupIndex, ids] of groups.entries()) {
    const sheet = makeThumbCanvas(1380,ids.length/2*176);
    const ctx = sheet.getContext('2d');
    ctx.fillStyle='#252a30';
    ctx.fillRect(0,0,sheet.width,sheet.height);
    for (const [i,id] of ids.entries()) {
      const pack = packById(id);
      if (!pack) throw Error(id);
      const x=i%2*690, y=Math.floor(i/2)*176;
      for (const [width,height,offset] of [[270,152,0],[86,152,280],[152,152,376]]) {
        const frame=makeThumbCanvas(width,height);
        drawPreview(frame,'pack',id,id==='edu-blank'?3.3:2.2,pack.dur);
        ctx.drawImage(frame,x+offset,y);
      }
      ctx.fillStyle='#fff';
      ctx.font='14px sans-serif';
      ctx.fillText(pack.name,x+2,y+170);
    }
    await window.native.writeText(out+'slate-redesigns-'+groupIndex+'.b64',sheet.toDataURL('image/jpeg',.94).split(',')[1]);
  }
  for (const id of ['seq-edu-blank','seq-game-boss','pro-number','open-countdown']) {
    if (!titleById(id)) throw Error('Legacy title unavailable '+id);
  }
  const cv = makeThumbCanvas(), ctx = cv.getContext('2d');
  const blank = 'seq-edu-blank-editorial';
  for (const [time,expected] of [[1,2],[3.3,3]]) {
    const words=[];
    drawTemplateTo(ctx,{type:'title',template:blank,start:0,duration:7},cv.width,cv.height,time,words);
    // Editable handles exist for the answer during the reveal and while paused before it.
    if (words.filter(p=>p.type==='text').length < expected) throw Error('Fill in the Blank pieces');
  }
  console.log('[test] ALL OK 20 sequences in three formats');
} catch (e) { failures++; console.log('[test] FAIL',String(e),e.stack); }
await window.native.selftestDone(failures);
