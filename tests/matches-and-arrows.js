import { editorReady } from '../src/js/app.js';
import { app, insertItem } from '../src/js/actions.js';
import { setTab } from '../src/js/ui/library.js';
import { suggestedMatches } from '../src/js/templates/matches.js';
import { PACKS } from '../src/js/templates/packs.js';
import { arrowPoints } from '../src/js/templates/callout-arrow.js';
import { drawTemplateTo } from '../src/js/engine/renderer.js';
import { clipById, select, store, undo } from '../src/js/state.js';

const check = (ok, message) => { if (!ok) throw Error(message); };
const grid = () => document.querySelector('#library .grid');
const row = () => grid().querySelector('.suggested-matches');
const names = () => [...grid().children].filter(el=>el.classList.contains('card')).map(el=>el.title);
const inRow = name => [...(row()?.querySelectorAll('.card') || [])].some(card=>card.title===name);

try {
  await editorReady;
  document.querySelector('.start button.primary').click();
  setTab('title','Callouts');
  const baseOrder = names();
  check(!row(),'suggestions in empty project');
  await insertItem({kind:'title', id:'open-meridian'},{time:0});
  check(inRow('Meridian Lower Third'),'missing cross-category title match');
  check(names().join()===baseOrder.join(),'category list reordered');
  check(row().textContent.includes('Matches Meridian Opener'),'missing match reason');
  setTab('transition','All');
  check(inRow('Meridian Film Fade'),'missing transition match');
  await insertItem({kind:'pack',id:'intro-travel'},{time:8});
  setTab('pack','Intros');
  check(inRow('Next Adventure'),'missing matching outro');
  check(!inRow('Travel Journal'),'suggested already-used intro');
  undo();
  check(!inRow('Next Adventure'),'stale match after undo');
  await insertItem({kind:'title',id:'open-briefing'},{time:9});
  select(store.project.clips.find(c=>c.template==='open-briefing').id);
  setTab('transition','All');
  check(row().querySelector('.card').title==='Briefing Rule Wipe','selected family not prioritized');
  const search = document.querySelector('#library .search input');
  search.value='Meridian'; search.dispatchEvent(new Event('input'));
  check(!row() && names().includes('Meridian Film Fade'),'suggestions interfered with search');
  search.value=''; search.dispatchEvent(new Event('input'));
  setTab('transition','Favorites');
  check(!row(),'suggestions in Favorites');
  check(suggestedMatches([{id:'old',template:'travel-notes',params:{}}],new Set(),'pack')
    .some(item=>item.id==='outro-travel'),'old intro could not find its match');
  check(suggestedMatches([{id:'chapter',template:'chapter-book',params:{}}],new Set(),'title')
    .some(item=>item.id==='lt-pro-number'),'chapter opener did not suggest its lower third');
  await insertItem({kind:'pack',id:'intro-schoolhouse'},{time:10});
  setTab('pack','Intros');
  check(['Class Dismissed · Chalk','Fun Fact','Formula','Fill in the Blank'].every(inRow),
    'shared Chalk Lesson suggestions are incomplete');
  const strip = row().querySelector('.match-cards');
  check(strip.scrollWidth>strip.clientWidth,'suggested matches did not overflow in test');
  strip.scrollLeft=150;
  check(strip.scrollLeft>0 && getComputedStyle(strip).overflowX==='auto','suggested matches did not scroll');
  const scrollbarRule = [...document.styleSheets].flatMap(sheet=>[...sheet.cssRules])
    .find(rule=>rule.selectorText==='.match-cards::-webkit-scrollbar-thumb');
  check(scrollbarRule?.style.getPropertyValue('background')==='var(--fg3)',
    'suggested matches scrollbar is invisible before hovering');
  check(!inRow('Lesson Agenda') && !inRow('Formula · Paper'),'related subject overrode visual identity');
  for (const family of [
    p=>p.layers.some(l=>l.id==='bg-blackboard'),
    p=>p.layers.some(l=>l.id==='bg-newsprint'),
    p=>p.id.endsWith('-arcade'),
    p=>p.layers.some(l=>['daily-notes','travel-notes'].includes(l.id)),
  ]) {
    const group=PACKS.filter(family);
    const source=group[0];
    const matches=new Set(suggestedMatches([{id:'clip',sourcePackId:source.id}],new Set(['clip']),'pack').map(m=>m.id));
    check(group.length>2 && group.slice(1).every(pack=>matches.has(pack.id)) && !matches.has(source.id),
      'incomplete visual matches for '+source.name);
  }

  await insertItem({kind:'title',id:'call-arrow'},{time:16});
  const id = store.project.clips.find(c=>c.template==='call-arrow').id;
  select(id);
  app.player.seek(18);
  const clip = () => clipById(id);
  const point = key => document.querySelector(`[data-arrow-point="${key}"]`);
  check(point('tail') && point('tip'),'missing arrow controls in preview');
  const {width,height} = store.project;
  const before = arrowPoints(width,height,clip().params.arrow);
  const original = point('tip').getBoundingClientRect();
  const cx = original.x+original.width/2, cy = original.y+original.height/2;
  point('tip').dispatchEvent(new PointerEvent('pointerdown',{button:0,bubbles:true,clientX:cx,clientY:cy}));
  window.dispatchEvent(new PointerEvent('pointermove',{clientX:cx+75,clientY:cy-20}));
  window.dispatchEvent(new PointerEvent('pointerup'));
  const adjusted = arrowPoints(width,height,clip().params.arrow);
  check(adjusted.tip[0]>before.tip[0] && adjusted.tip[1]<before.tip[1] && adjusted.tail.join()===before.tail.join(),'tip drag moved wrong endpoint');
  const shape = [...document.querySelectorAll('.insp-body select')].find(el=>[...el.options].some(o=>o.value==='elbow'));
  check(shape,'missing shape selector');
  shape.value='elbow'; shape.dispatchEvent(new Event('change'));
  check(clip().params.arrow.style==='elbow','style did not save');
  const canvas = document.createElement('canvas');
  canvas.width=640; canvas.height=360;
  const ctx = canvas.getContext('2d');
  drawTemplateTo(ctx,clip(),640,360,18);
  const [x,y] = adjusted.tip;
  const [r,g,b,a] = ctx.getImageData(Math.round(x*640),Math.round(y*360),1,1).data;
  check(r>180 && g>130 && b<120 && a>100,'rendered arrow did not reach dragged tip');
  undo(); undo();
  check(!clip().params.arrow,'undo did not restore original arrow');
  console.log('[test] ALL OK');
  await window.native.selftestDone(0);
} catch(e) { console.error('[test] FAILED',String(e),e.stack); await window.native.selftestDone(1); }
