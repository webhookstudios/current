// Generate review pages from the actual library preview at the settled pose.
import { PACKS } from '../src/js/templates/packs.js';
import { drawPreview, makeThumbCanvas } from '../src/js/ui/previews.js';
const out=decodeURIComponent(new URL('./out/',import.meta.url).pathname);
await document.fonts.ready;
const cv=makeThumbCanvas();
const sheet=makeThumbCanvas(1024,16*91), ctx=sheet.getContext('2d');
for (let first=0;first<PACKS.length;first+=128) {
  sheet.height=Math.min(16,Math.ceil((PACKS.length-first)/8))*91;
  ctx.fillStyle='#222'; ctx.fillRect(0,0,sheet.width,sheet.height);
  for (const [i,p] of PACKS.slice(first,first+128).entries()) {
    drawPreview(cv,'pack',p.id,Math.min(p.dur*.6,2.6),p.dur);
    const x=i%8*128,y=Math.floor(i/8)*91;
    ctx.drawImage(cv,x,y,126,71);
    ctx.fillStyle='#fff'; ctx.font='11px sans-serif'; ctx.fillText(p.name,x,y+84,124);
  }
  await window.native.writeText(out+'packs-'+first+'.b64',sheet.toDataURL('image/jpeg',.9).split(',')[1]);
}
console.log('[test] ALL OK',PACKS.length);
await window.native.selftestDone(0);
