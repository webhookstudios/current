import { editorReady } from '../src/js/app.js';
import { PROJECT_TEMPLATES } from '../src/js/templates/projects.js';
import { packById } from '../src/js/templates/packs.js';
import { drawPreview, makeThumbCanvas } from '../src/js/ui/previews.js';
import { drawTemplateTo } from '../src/js/engine/renderer.js';
import { app } from '../src/js/actions.js';
import { select, store } from '../src/js/state.js';

const check = (ok,msg) => { if (!ok) throw Error(msg); };
const wait = ms => new Promise(r=>setTimeout(r,ms));
const cards = () => [...document.querySelectorAll('.start .tpl-card')];
try {
  await editorReady;
  check(document.querySelector('.start button.primary') && !document.querySelector('#startup'),'start screen did not take over');
  const source = await window.native.readText(decodeURIComponent(new URL('../src/index.html',import.meta.url).pathname));
  const initial = new DOMParser().parseFromString(source,'text/html');
  check(initial.body.classList.contains('starting') && initial.querySelector('#startup[role=status]'),'no pre-JavaScript startup cover');
  check(!document.querySelector('.start .demo-projects, .start .demo-card'),'demo gallery present');
  const replacements = [['vlog','Weekend Journal'], ['promo','Product Launch'], ['reel','Process Reel'],
    ['birthday','Birthday Photo Album'], ['recap','Yearbook']];
  check(replacements.every(([,name])=>cards().some(card=>card.querySelector('b').textContent===name)),'missing starter replacements');
  check(!/Iceland/i.test(PROJECT_TEMPLATES.find(template=>template.id==='travel-highlights').desc),'location in starter description');
  const sheet = makeThumbCanvas(720,684), ctx = sheet.getContext('2d');
  ctx.fillStyle='#171b20';ctx.fillRect(0,0,720,684);
  for (const [i,[id,name]] of replacements.entries()) {
    const starter = PROJECT_TEMPLATES.find(template=>template.id===id);
    const portrait = starter.aspect==='9:16', w=portrait?270:480,h=portrait?480:270;
    const card = cards().find(c=>c.querySelector('b').textContent===name);
    check(card.querySelector('canvas').width===w && card.querySelector('canvas').height===h,'starter thumbnail aspect');
    for (const pack of [packById(starter.intro),packById(starter.outro)]) {
      const layer=pack.layers.find(l=>l.kind==='title');
      check(layer.id.startsWith('starter-cover-'),'starter did not use the new cover');
      const canvas=makeThumbCanvas(w,h);
      drawPreview(canvas,'pack',pack.id,2,4);
      const parts=[];
      drawTemplateTo(canvas.getContext('2d'),{type:'title',template:layer.id,start:0,duration:4,
        params:{texts:layer.texts}},w,h,2,parts);
      check(parts.some(p=>p.type==='image') && parts.some(p=>p.type==='text'),'cover missing editable pieces');
      check(parts.filter(p=>p.type==='text').every(p=>p.x>=-1 && p.y>=-1 && p.x+p.w<=w+1 && p.y+p.h<=h+1),'starter text spills: '+pack.id);
    }
    const x=i%2*360,y=Math.floor(i/2)*228;
    ctx.drawImage(card.querySelector('canvas'),x+(360-(portrait?112:350))/2,y+4,portrait?112:350,197);
    ctx.fillStyle='white'; ctx.font='14px sans-serif'; ctx.fillText(name,x+8,y+222);
  }
  const output=decodeURIComponent(new URL('./out/starter-cover-review.b64',import.meta.url).pathname);
  await window.native.writeText(output,sheet.toDataURL('image/png').split(',')[1]);

  // Opening the start screen again should show usable controls before recent files arrive.
  document.querySelector('.start button.primary').click();
  let finishRecents;
  const recentList=window.native.recentList;
  window.native.recentList=()=>new Promise(resolve=>{finishRecents=resolve;});
  [...document.querySelectorAll('.menu-btn')].find(b=>b.textContent==='File').click();
  [...document.querySelectorAll('.dropdown .item')].find(i=>i.textContent.startsWith('Start screen')).click();
  check(document.querySelector('.start button.primary') && typeof finishRecents==='function','start waited on recent list');
  finishRecents([{path:'/tmp/sample.splice',name:'A saved project',opened:Date.now()}]);
  window.native.recentList=recentList;
  await wait(50);
  check(document.querySelector('.recent-card')?.textContent.includes('A saved project'),'recent project did not appear');

  cards().find(card=>card.querySelector('b').textContent==='Process Reel').click();
  for (let i=0;i<100 && !store.project.clips.some(c=>c.sourcePackId==='outro-starter-reel');i++) await wait(50);
  check(store.project.width<store.project.height,'project is not vertical');
  check(store.project.clips.some(c=>c.sourcePackId==='outro-starter-reel') &&
    store.project.clips.some(c=>c.name.startsWith('Your clip:')),'starter did not build the rest of the timeline');
  const cover=store.project.clips.find(c=>c.template==='starter-cover-reel');
  select(cover.id);
  store.emit('inspect','text');
  app.player.seek(2);
  check(document.querySelector('[aria-label="Cover photo"]') && document.querySelector('.part.t-image'),
    'starter photo cannot be edited on the timeline');
  console.log('[test] ALL OK');
  await window.native.selftestDone(0);
} catch(e) { console.error('[test] FAILED',String(e),e.stack); await window.native.selftestDone(1); }
