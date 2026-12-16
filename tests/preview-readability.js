// Exercise the actual library, preview dialog and motion samples in a private display.
import { TITLES } from '../src/js/templates/titles.js';
import { PACKS } from '../src/js/templates/packs.js';
import { makeThumbCanvas, drawPreview, postersReady, sampleShade } from '../src/js/ui/previews.js';
import { shotNames, motionShot, previewFrame, samplePair } from '../src/js/ui/preview-media.js';
import { setTab } from '../src/js/ui/library.js';
import { store, newProject } from '../src/js/state.js';

const check = (ok, label) => { if (!ok) throw Error(label); };
const wait = ms => new Promise(resolve => setTimeout(resolve,ms));
function luminance(rgb) {
  const [r,g,b] = rgb.map(x => x / 255).map(x => x <= 0.04045 ? x / 12.92 : ((x + 0.055)/1.055)**2.4);
  return 0.2126*r + 0.7152*g + 0.0722*b;
}
let bad = 0;
try {
  document.querySelector('.start button.primary')?.click();
  store.project ||= newProject();
  const before = JSON.stringify(store.project.clips);
  await postersReady;
  const cv = makeThumbCanvas(), ctx = cv.getContext('2d', {willReadFrequently:true});
  const colors = new Set(TITLES.flatMap(t => t.colors || []).filter(c => /^#[0-9a-f]{6}$/i.test(c)));
  for (const color of colors) {
    const lum = luminance(color.slice(1).match(/../g).map(v => parseInt(v,16)));
    for (const bg of ['white','black']) {
      ctx.fillStyle=bg; ctx.fillRect(0,0,1,1);
      ctx.fillStyle=sampleShade(color); ctx.fillRect(0,0,1,1);
      const under = luminance([...ctx.getImageData(0,0,1,1).data]);
      check((Math.max(lum,under)+0.05)/(Math.min(lum,under)+0.05) >= 4.5, color+' on '+bg);
    }
  }
  const titles = TITLES.filter(t => !t.seq);
  for (const item of [...titles, ...PACKS]) {
    const kind = item.layers ? 'pack' : 'title';
    const t = Math.min(item.dur/2,2.2);
    drawPreview(cv,kind,item.id,t,item.dur,undefined,undefined,samplePair(item));
  }
  const movies = Object.keys(shotNames).filter(motionShot);
  for (const id of movies) {
    let a;
    for (let i=0;i<50;i++) {
      a=previewFrame([id],0,0);
      if (a instanceof HTMLCanvasElement) break;
      await wait(50);
    }
    check(a instanceof HTMLCanvasElement,id+' not decoded');
    const first = a.toDataURL();
    check(previewFrame([id],0,1.25).toDataURL() !== first,id+' static');
    check(previewFrame([id],0,5).toDataURL() === first,id+' loop drift');
  }
  for (const [tab,cat] of [['title','Essential'],['pack','Education']]) {
    setTab(tab,cat);
    await wait(100);
    const thumb = document.querySelector('.text-cards .thumb[role=button]');
    check(thumb,cat+' open control');
    thumb.click();
    const proof=document.querySelector('.template-proof');
    check(proof.querySelector('canvas').width===1280,'full-size canvas');
    const ratio = proof.querySelector('select');
    for (const [label,w,h] of [['9:16',720,1280],['1:1',720,720],['16:9',1280,720]]) {
      ratio.value=label; ratio.dispatchEvent(new Event('change'));
      const canvas=proof.querySelector('canvas');
      check(canvas.width===w && canvas.height===h && canvas.getBoundingClientRect().height<=innerHeight*.58+1,label);
    }
    const copy=proof.querySelector('.proof-copy');
    check(copy.innerText.length && parseFloat(getComputedStyle(copy).fontSize)>=16,'readable text');
    const play=proof.querySelector('button'), slider=proof.querySelector('input[type=range]');
    const initial=slider.value;
    play.click();
    for (let i=0; i<60 && slider.value===initial; i++) await wait(50);
    play.click();
    check(slider.value!==initial && play.innerText==='Play','play and pause');
    slider.value='0.5'; slider.dispatchEvent(new Event('input'));
    check(proof.querySelector('span').textContent.startsWith('0.5'),'scrub');
    if (tab==='pack') check(!proof.querySelector('input[type=checkbox]'),'authored background');
    document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape'}));
    check(!proof.isConnected,'close');
  }
  check(before===JSON.stringify(store.project.clips),'preview changed timeline');
  console.log('[test] ALL OK',colors.size,'colors',titles.length,'titles',PACKS.length,'packs',movies.length,'movies');
} catch(e) {bad++; console.log('[test] FAIL',String(e),e.stack);}
await window.native.selftestDone(bad);
