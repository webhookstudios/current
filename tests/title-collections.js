import { SIGNATURE_TITLES } from '../src/js/templates/signature-titles.js';
import { COLLECTION_TITLES } from '../src/js/templates/title-collections.js';
import { TITLES, titleById } from '../src/js/templates/titles.js';
import { drawTemplateTo } from '../src/js/engine/renderer.js';
import { postersReady, drawPreview, makeThumbCanvas } from '../src/js/ui/previews.js';

let bad = 0;
try {
  await postersReady;
  document.querySelector('.start button.primary')?.click();
  const { setTab } = await import('../src/js/ui/library.js');
  const { store, newProject } = await import('../src/js/state.js');
  store.project ||= newProject();
  for (const category of new Set(COLLECTION_TITLES.flatMap(t => [t.cat, t.role]))) {
    setTab('title', category);
    const names = [...document.querySelectorAll('.lib-main .card')].map(el => el.title);
    for (const t of COLLECTION_TITLES.filter(t => t.cat === category || t.role === category)) {
      if (names.filter(name => name === t.name).length !== 1) throw Error(category + ' missing ' + t.name);
    }
  }
  const search = document.querySelector('.lib-head input');
  search.value = 'Meridian';
  search.dispatchEvent(new Event('input'));
  if (document.querySelectorAll('.lib-main .card').length !== 7) throw Error('Search results');
  const { PROJECT_TEMPLATES } = await import('../src/js/templates/projects.js');
  const { PACKS, packById } = await import('../src/js/templates/packs.js');
  const { buildCaptions } = await import('../src/js/ui/captions.js');
  const { buildFromTemplate } = await import('../src/js/actions.js');
  const { TRANSITIONS } = await import('../src/js/templates/transitions.js');
  const transitions = TRANSITIONS.filter(t => t.id.startsWith('tr-'));
  const cv = makeThumbCanvas(), ctx = cv.getContext('2d');
  const find = id => TITLES.find(t => t.id === id);
  const check = (ok, msg) => { if (!ok) { console.log('[test] FAIL', msg); bad++; } };
  const frames = (id,t) => {
    drawPreview(cv,'transition',id,t,2.4,undefined,undefined,['cascade','falls']);
    return ctx.getImageData(0,0,320,180).data;
  };
  check(transitions.length === 6, 'transition count');
  for (const tr of transitions) {
    for (const time of [0,1.81]) {
      const a = frames(tr.id,time), b = frames('dissolve',time);
      check(!a.some((v,i) => Math.abs(v-b[i]) > 2),tr.id + ' endpoint ' + time);
    }
    const a = frames(tr.id,0.9), b = frames('dissolve',0.9);
    check(a.some((v,i) => Math.abs(v-b[i]) > 10),tr.id + ' midpoint');
  }
  const extra = ['fun-comic','open-retro','open-year','open-vlog','open-welcome','open-brand','open-elegant','fun-pixel','end-chapter','studio-wave','studio-ridge','studio-candles','studio-album','open-minimal','lt-underline'].map(find);
  for (const t of [...COLLECTION_TITLES, ...extra]) {
    check(TITLES.filter(v => v.id === t.id).length === 1,t.id);
    if (t.cat === 'Subtitles') {
      const [clip] = buildCaptions([{t0:0,t1:0.6,text:'Hello'}],{style:t.id});
      check(clip.caption && clip.template === t.id && clip.params.texts[0] === 'Hello',t.id);
    }
    for (const [w,h] of [[960,540],[540,960],[540,540]]) {
      const cell = document.createElement('canvas');
      cell.width = w; cell.height = h;
      for (const params of [{}, { texts: t.texts.map(() => 'A much longer headline for an interview with the director'), font: 'Inter' }]) {
        const parts = [];
        drawTemplateTo(cell.getContext('2d'), {type:'title',template:t.id,start:0,duration:5,params}, w,h,2,parts);
        const boxes = parts.filter(b => b.type === 'text').sort((a,b) => a.y - b.y);
        check(boxes.length === t.texts.length && !boxes.some((b,i) => b.x < 0 || b.y < 0 || b.x+b.w > w || b.y+b.h > h ||
          (i && boxes[i-1].y + boxes[i-1].h * 0.9 > b.y + b.h * 0.1)), [t.id,w,h].join(' '));
      }
    }
  }
  async function sheet(file, items, cols) {
    const sheet = document.createElement('canvas');
    sheet.width = cols*332; sheet.height = Math.ceil(items.length/cols)*210;
    const sx = sheet.getContext('2d');
    sx.fillStyle = '#151719'; sx.fillRect(0,0,sheet.width,sheet.height);
    const render = t => drawPreview(cv,t.kind || 'title',t.id,t.kind === 'transition' ? (t.id === 'tr-meridian' ? 0.28 : 0.84) : 2,t.dur);
    items.forEach(render);
    await document.fonts.ready;
    items.forEach((t,i) => {
      const x = i%cols*332, y = Math.floor(i/cols)*210;
      render(t);
      sx.drawImage(cv,x,y);
      sx.fillStyle = '#eee'; sx.font = '12px Inter'; sx.fillText(t.name,x+3,y+197);
    });
    await window.native.writeText(decodeURIComponent(new URL('./out/'+file+'.b64',import.meta.url).pathname),sheet.toDataURL('image/jpeg',0.94).split(',')[1]);
  }
  const pairs = SIGNATURE_TITLES.filter(t => ['Openers','Lower Thirds'].includes(t.role));
  const cards = SIGNATURE_TITLES.filter(t => !pairs.includes(t));
  check(pairs.length===10 && cards.length===20,'signature collection size');
  await sheet('signature',pairs,2);
  await sheet('signature-cards',cards,4);
  // Match the export reel at frame 36 of each 60-frame shot.
  const reference = makeThumbCanvas(6*240,5*135);
  const preview = makeThumbCanvas(960,540);
  const rc = reference.getContext('2d');
  for (const [i,t] of SIGNATURE_TITLES.entries()) {
    drawPreview(preview,'title',t.id,1.5,2.5);
    rc.drawImage(preview,(i%6)*240,Math.floor(i/6)*135,240,135);
  }
  const path = decodeURIComponent(new URL('./out/signature-reference.b64',import.meta.url).pathname);
  await window.native.writeText(path,reference.toDataURL('image/png').split(',')[1]);
  await sheet('starters',PROJECT_TEMPLATES.map(t => ({...packById(t.preview),kind:'pack',name:t.name})),3);
  await sheet('collections',transitions.flatMap(tr => [...COLLECTION_TITLES.filter(t => t.id.endsWith(tr.id.slice(2))), {...tr,kind:'transition'}]),4);
  for (const id of ['open-gradient','open-chrome','fun-rainbow','basic-wave']) {
    check(!find(id),id+' should not be selectable');
    check(!PACKS.some(p => p.layers.some(l => l.id === id)),id+' still in a pack');
    const old = titleById(id);
    check(drawTemplateTo(ctx,{ type:'title',template:id,start:0,duration:old.dur,params:{} },320,180,1.5)
      && ctx.getImageData(0,0,320,180).data.some(v => v > 0),id+' legacy rendering');
  }
  const refreshed = ['intro-neon','outro-neon-thanks','intro-comic','outro-see-ya','intro-party','outro-party',
    'intro-vlog','intro-travel','outro-travel','intro-corporate','intro-welcome','intro-podcast','intro-year',
    'outro-next-year','intro-chrome','intro-gaming','outro-gg','outro-contact'];
  await sheet('refreshed',refreshed.map(id => ({...packById(id),kind:'pack'})),3);
  await sheet('essential',['open','lt','chapter','sub','callout','credit','outro'].flatMap(role =>
    ['baseline','index'].map(family => find(role+'-'+family))),2);
  for (const tpl of PROJECT_TEMPLATES) {
    store.project = newProject({aspect:tpl.aspect,name:tpl.name});
    store.selection.clear();
    await buildFromTemplate(tpl);
    const clips = store.project.clips;
    check(clips.filter(c => c.name.startsWith('Your clip')).length === tpl.scenes.length,tpl.id);
    for (const id of [tpl.preview,tpl.outro]) {
      const layer = packById(id).layers.find(l => l.kind === 'title');
      check(clips.some(c => c.template === layer.id && c.params.texts[0] === layer.texts[0]),id);
    }
    console.log('[test] built',tpl.id);
  }
} catch(e) { console.log('[test]',String(e),e.stack); bad++; }
console.log('[test]',bad ? bad + ' FAILED' : 'ALL OK');
await window.native.selftestDone(bad ? 1 : 0);
