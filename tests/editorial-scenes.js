import { insertItem } from '../src/js/actions.js';
import { store } from '../src/js/state.js';
import { run } from '../src/js/ui/export.js';
import { packById } from '../src/js/templates/packs.js';
import { titleById } from '../src/js/templates/titles.js';
import { scenePhotosReady } from '../src/js/templates/photo-scenes.js';
import { drawPreview, makeThumbCanvas } from '../src/js/ui/previews.js';

const out = decodeURIComponent(new URL('./out/', import.meta.url).pathname);
const ids = [
  'travel-road', 'travel-peaks', 'travel-boarding', 'travel-postcard',
  'travel-polaroids', 'travel-weather', 'travel-checkin', 'outro-goodnight',
  'intro-aurora', 'intro-neon-sign', 'outro-neon-bye', 'intro-comic',
  'intro-chill', 'outro-subscribe', 'outro-comment', 'outro-like-share',
];
let bad = 0;
try {
  if ((await scenePhotosReady).some(x => x.status !== 'fulfilled')) throw Error('Photo failed to decode');
  await document.fonts.ready;
  const sheet = makeThumbCanvas(1440, 4*220);
  const ctx = sheet.getContext('2d');
  ctx.fillStyle = '#20252a';
  ctx.fillRect(0,0,sheet.width,sheet.height);
  ids.forEach((id, i) => {
    const pack = packById(id);
    if (!pack) throw Error(id);
    const x = i%4*360, y = Math.floor(i/4)*220;
    const landscape = makeThumbCanvas(235,132);
    const portrait = makeThumbCanvas(107,190);
    for (const frame of [landscape,portrait]) drawPreview(frame,'pack',id,2.4,pack.dur);
    ctx.drawImage(landscape,x+4,y+30);
    ctx.drawImage(portrait,x+245,y+4);
    ctx.font = '16px sans-serif';
    ctx.fillStyle = '#fff';
    ctx.fillText(pack.name,x+4,y+191,235);
  });
  if (!titleById('seq-travel-road') || !titleById('seq-travel-road-editorial')) throw Error('Legacy title or new title unavailable');
  await window.native.writeText(out+'editorial-scenes.b64',sheet.toDataURL('image/jpeg',.94).split(',')[1]);

  document.querySelector('.start button.primary')?.click();
  await insertItem({ kind:'pack', id:'travel-road' });
  const background = store.project.clips.find(c => c.template === 'bg-photo-highway');
  if (!background || !store.project.clips.some(c => c.template === 'seq-travel-road-editorial')) throw Error('Timeline clips missing');
  const path = out + 'editorial-road.mp4';
  await run({path,format:'mp4',width:320,height:180,fps:12,quality:'high',captions:'burn'});
  if (![...document.querySelectorAll('h2,h3,.modal-title')].some(el => el.textContent === 'Export complete') &&
    !document.body.innerText.includes('Export complete')) {
    throw Error(document.body.innerText.slice(-350));
  }
  console.log('[test] ALL OK', ids.length, 'redesigned packs and Road Trip export');
} catch (e) { bad++; console.log('[test] FAIL',String(e),e.stack); }
await window.native.selftestDone(bad);
