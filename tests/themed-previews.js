// Run with rust/app/target/release/current --selftest=tests/themed-previews.js
import { previewThemes, previewSubject, samplePair, previewFrame, projectSample } from '../src/js/ui/preview-media.js';
import { postersReady, makeThumbCanvas, drawPreview } from '../src/js/ui/previews.js';
import { titleById } from '../src/js/templates/titles.js';
import { packById } from '../src/js/templates/packs.js';
import { transitionById } from '../src/js/templates/transitions.js';
import { setTab } from '../src/js/ui/library.js';
import { store, newProject } from '../src/js/state.js';
import { importPaths } from '../src/js/actions.js';

const check = (ok, msg) => { if (!ok) throw Error(msg); };
const path = name => decodeURIComponent(new URL(name,import.meta.url).pathname);
const wait = ms => new Promise(resolve => setTimeout(resolve,ms));
let bad = 0;
try {
  document.querySelector('.start button.primary')?.click();
  store.project ||= newProject();
  check((await postersReady).every(x => x.status === 'fulfilled'), 'poster decode');
  for (const theme of previewThemes) {
    const pair = samplePair(titleById('basic-fade'),theme);
    check(pair[0] !== pair[1] && pair.every((_,i) => previewFrame(pair,i).naturalWidth === 320),theme);
  }
  for (const [theme, id] of [['Interview','interview'],['Sports','lanes'],['Product','pour'],['Education','workshop']]) {
    check(samplePair(titleById('basic-fade'),theme,id)[0] === id, theme + ' footage option');
  }
  for (const family of ['baseline','index','briefing','folio','meridian','postcard']) {
    const theme = previewSubject(transitionById('tr-'+family));
    for (const role of ['open','lt','chapter','sub','callout','credit','outro'])
      check(previewSubject(titleById(role+'-'+family)) === theme, family+' '+role);
  }
  const examples = [
    ['title','pro-lesson','Education'],['title','lt-news','News'],['title','fun-pixel','Gaming'],
    ['title','lt-location','Travel'],['title','open-brand','Business'],['title','open-elegant','Wedding'],
    ['title','studio-wave','Music'],['title','open-folio','Art'],['title','open-postcard','Family'],
    ['pack','travel-stamp','Travel'],['pack','edu-term','Education'],['pack','game-press-start','Gaming'],
    ['pack','news-globe','News'],['filter','food','Food'],['transition','tr-meridian','Travel'],
    ['pack','news-scores','Sports'],['title','call-sale','Product'],['title','studio-candles','Celebration'],
  ];
  const sheet = document.createElement('canvas');
  sheet.width=996; sheet.height=1260;
  const sx=sheet.getContext('2d'), cv=makeThumbCanvas();
  sx.fillStyle='#161819'; sx.fillRect(0,0,sheet.width,sheet.height);
  function paint([kind,id,theme],i) {
    const item = kind==='title' ? titleById(id) : kind==='pack' ? packById(id) : {id};
    check(previewSubject(item)===theme,id+' resolved to '+previewSubject(item));
    const pair=samplePair(item);
    drawPreview(cv,kind,id,kind==='transition'?0.28:2,item.dur,undefined,undefined,pair);
    const x=i%3*332, y=Math.floor(i/3)*210;
    sx.drawImage(cv,x,y);
    sx.fillStyle='#eee'; sx.font='12px Inter'; sx.fillText(theme+'   /   '+(item.name || id),x+2,y+198);
  }
  examples.forEach(paint);
  await document.fonts.ready;
  examples.forEach(paint);
  await window.native.writeText(path('./out/themes.b64'),sheet.toDataURL('image/jpeg',0.94).split(',')[1]);
  const [photo,video] = await importPaths([path('./media/photo.png'),path('./media/test1.mp4')]);
  check(photo && video,'fixture import');
  const initial = JSON.stringify(store.project.clips);
  const select = document.querySelector('.preview-media select');
  const choose = value => {
    select.value=value;
    select.dispatchEvent(new Event('change'));
    check(select.value===value,'selection '+value);
  };
  setTab('pack','Intros');
  check(select.value==='original','authored intro background');
  setTab('pack','Travel');
  check(select.value==='auto','themed sequences');
  choose('original');
  check(select.value==='original','original sequence');
  choose('auto');
  setTab('title','Essential');
  choose('Gaming');
  const shot = document.querySelector('select[aria-label="Preview shot"]');
  check(!shot.hidden && shot.options.length >= 3,'shot picker');
  shot.value='keyboard';
  shot.dispatchEvent(new Event('change'));
  check(shot.value==='keyboard','shot selection');
  check(samplePair(titleById('lt-news'),'Gaming',shot.value)[0]==='keyboard','shot override');
  choose('media:'+photo.id);
  check(shot.hidden,'shot picker should be hidden');
  await wait(150);
  const thumb=document.querySelector('.lib-main .thumb canvas');
  check(thumb?.getContext('2d').getImageData(0,0,320,180).data.some(v => v>0),'selected photo thumbnail');
  setTab('transition','Basic');
  check(select.value==='media:'+photo.id,'project selection lost');
  choose('media:'+video.id);
  const videoRef=projectSample(video);
  await videoRef.ready;
  const pixels = () => videoRef.frame(1)?.toDataURL();
  const distinct = new Set([pixels()]);
  for (let i=0; i<120 && distinct.size<4; i++) { await wait(100); distinct.add(pixels()); }
  videoRef.stop();
  check(distinct.size>=4,'project video did not advance');
  store.project.media=[];
  store.emit('media');
  check(select.value==='auto','removed media fallback');
  check(initial===JSON.stringify(store.project.clips),'changed timeline');
  console.log('[test] ALL OK', previewThemes.length, 'preview themes');
} catch(e) { bad++; console.log('[test] FAIL',String(e),e.stack); }
await window.native.selftestDone(bad);
