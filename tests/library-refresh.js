import { editorReady } from '../src/js/app.js';
import { drawTemplateTo } from '../src/js/engine/renderer.js';
import { setTab } from '../src/js/ui/library.js';
import { BACKGROUNDS, backgroundById } from '../src/js/templates/elements.js';
import { PACKS } from '../src/js/templates/packs.js';
import { scenePhotos } from '../src/js/templates/photo-scenes.js';
import { SOCIAL_PLAYFUL_TITLES } from '../src/js/templates/social-playful.js';
import { drawPreview, makeThumbCanvas, postersReady } from '../src/js/ui/previews.js';

const check = (ok, label) => { if (!ok) throw Error(label); };
const cards = () => [...document.querySelectorAll('#library .grid > .card')].map(el=>el.title);

try {
  await editorReady;
  document.querySelector('.start button.primary').click();
  for (const [cat,count,oldName] of [['Social',10,'Subscribe Button'],['Playful',6,'Comic Burst']]) {
    setTab('title',cat);
    const list = cards();
    const additions = SOCIAL_PLAYFUL_TITLES.filter(t=>t.cat===cat);
    check(additions.length===count && additions.every(t=>list.includes(t.name)),cat+' additions');
    check(list.includes(oldName),cat+' existing options');
  }
  setTab('title','Essential');
  check(cards().includes('Simple Fade'),'Basic title missing in Essential');
  check(!document.querySelector('[data-cat="Basic"], [data-cat="Fun"]'),'duplicate category');

  const cv = document.createElement('canvas'), ctx = cv.getContext('2d');
  for (const [w,h] of [[480,270],[270,480],[360,360]]) {
    cv.width=w; cv.height=h;
    const stills=new Set();
    for (const t of SOCIAL_PLAYFUL_TITLES) {
      const clip={type:'title',template:t.id,start:0,duration:t.dur,params:{}};
      const frame = time => { drawTemplateTo(ctx,clip,w,h,time); return cv.toDataURL(); };
      const entrance=frame(.16), settled=frame(2.7);
      check(entrance!==settled && frame(2.7)===settled,t.id+' animation');
      const parts=[];
      drawTemplateTo(ctx,clip,w,h,2.7,parts);
      check(parts.filter(p=>p.type==='text').every(p=>p.x>=-2 && p.y>=-2 && p.x+p.w<=w+2 && p.y+p.h<=h+2),t.id+' text overflow');
      clip.params.texts=['Edited title',...t.texts.slice(1)];
      check(frame(2.7)!==settled,t.id+' editable text');
      stills.add(settled);
    }
    check(stills.size===16,'duplicate rendered titles');
  }
  const retired=['bg-chalkboard','bg-night-city','bg-mountains','bg-beach',
    'bg-clouds','bg-leader','bg-concrete','bg-lava','bg-liquid'];
  for (const id of retired) {
    check(backgroundById(id) && !BACKGROUNDS.some(b=>b.id===id),'retirement '+id);
    check(!PACKS.some(p=>p.layers.some(layer=>layer.id===id)),'visible pack used retired '+id);
  }
  setTab('media','Animated');
  check(cards().includes('Vintage Film Leader'),'Vintage Film Leader missing');
  check(['Drifting Clouds','Film Leader','Lava Lamp','Liquid Stripes'].every(name=>!cards().includes(name)),
    'retired animated background visible');
  setTab('media','Scenes & Textures');
  check(!cards().includes('Concrete'),'Concrete still visible');
  setTab('media','Photography');
  check(Object.values(scenePhotos).every(name=>cards().includes(name)),'photo background missing');

  await postersReady;
  const candidates=['bg-leader','bg-clouds','bg-concrete','bg-journal','bg-liquid','bg-waves',
    'bg-fireflies','bg-hex-pulse','bg-aurora','bg-lava','bg-reel','bg-photo-flight'];
  const sheet=makeThumbCanvas(960,660), c=sheet.getContext('2d'), thumb=makeThumbCanvas(312,140);
  c.fillStyle='#141923'; c.fillRect(0,0,960,660);
  for (const [i,id] of candidates.entries()) {
    const x=i%3*320, y=Math.floor(i/3)*165;
    drawPreview(thumb,'background',id,2,5);
    c.drawImage(thumb,x+4,y+3);
    c.font='14px sans-serif'; c.fillStyle='white';
    c.fillText(backgroundById(id).name,x+8,y+159);
  }
  const output=decodeURIComponent(new URL('./out/background-review.b64',import.meta.url).pathname);
  await window.native.writeText(output,sheet.toDataURL('image/png').split(',')[1]);
  console.log('[test] ALL OK');
  await window.native.selftestDone(0);
} catch(e) { console.error('[test] FAILED',String(e),e.stack); await window.native.selftestDone(1); }
