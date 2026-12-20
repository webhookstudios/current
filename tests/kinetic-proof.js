import { drawPreview, makeThumbCanvas } from '../src/js/ui/previews.js';
import { packById } from '../src/js/templates/packs.js';
const out = decodeURIComponent(new URL('./out/', import.meta.url).pathname);
const pack = packById('intro-kinetic');
const original = pack.layers.some(l => l.id === 'el-speed-lines');
const name = original ? 'kinetic-before' : 'kinetic-after';
const canvas = makeThumbCanvas(960);
const result = makeThumbCanvas(960);
const ctx = result.getContext('2d', {willReadFrequently:true});
ctx.translate(0,540);
ctx.scale(1,-1);
let bad = 0;
try {
  await document.fonts.ready;
  await window.native.exportStart({path:out+name+'.mp4',format:'mp4',width:960,height:540,fps:30,quality:'high'});
  for (let i=0;i<120;i++) {
    drawPreview(canvas,'pack',pack.id,i/30,4);
    ctx.drawImage(canvas,0,0);
    await window.native.exportFrame(new Uint8Array(ctx.getImageData(0,0,960,540).data.buffer));
  }
  await window.native.exportFinish();
  const sheet = makeThumbCanvas(1152,640);
  const c = sheet.getContext('2d');
  for (const [x,w,h] of [[0,640,360],[648,224,398],[880,272,272]]) {
    const frame = makeThumbCanvas(w,h);
    drawPreview(frame,'pack',pack.id,2,4);
    c.drawImage(frame,x,0);
    drawPreview(frame,'pack',pack.id,2,4,['Build','your','momentum']);
    c.drawImage(frame,x,404,w*.58,h*.58);
  }
  await window.native.writeText(out+name+'.b64',sheet.toDataURL().split(',')[1]);
  console.log('[test] ALL OK',name);
} catch(e) {bad++; console.log('[test] FAIL',String(e));await window.native.exportCancel();}
await window.native.selftestDone(bad);
