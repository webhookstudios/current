import { store, select, undo, redo, clipById, splitClip } from '../src/js/state.js';
import { app, importPaths, insertItem } from '../src/js/actions.js';
import { run } from '../src/js/ui/export.js';
import { projection } from '../src/js/templates/route-map.js';
import { drawTemplateTo } from '../src/js/engine/renderer.js';
import { PACKS } from '../src/js/templates/packs.js';
import { visualSource } from '../src/js/engine/scene.js';
const wait = () => new Promise(resolve => setTimeout(resolve,180));
const check = (ok,msg) => { if (!ok) throw Error(msg); };
const path = name => decodeURIComponent(new URL(name,import.meta.url).pathname);
const field = label => document.querySelector('.insp-body [aria-label="'+label+'"]');
const change = async (label, value) => {
  const input=field(label);
  check(input,label);
  input.value=value;
  input.dispatchEvent(new Event('change'));
  await wait();
};
async function click(name) {
  [...document.querySelectorAll('.insp-body button')].find(e=>e.textContent===name).click();
  await wait();
}
async function add(id,template) {
  await insertItem({kind:'pack',id});
  const clip=store.project.clips.find(c=>c.template===template);
  check(clip,template);
  select(clip.id); store.emit('inspect','text'); await wait();
  return clip;
}
try {
  document.querySelector('.start button.primary')?.click();
  await wait();
  const [photo,video]=await importPaths([path('../src/img/scenes/alpine.jpg'),path('media/test1.mp4')]);
  check(photo && video,'import');
  const flight=await add('travel-flight','seq-travel-flight-motion');
  await change('From city','San Francisco');
  await change('To city','Auckland');
  check(flight.params.texts[2]==='Auckland','arrival preset');
  await change('To latitude',-36);
  await change('To longitude',175);
  check(flight.params.route.at(-1).join(',')==='175,-36','manual arrival');
  await change('To city','Tokyo');
  check(flight.params.texts[1]==='San Francisco','departure');
  const positions=projection(flight.params.route,false).positions;
  check(positions[0][0]>positions[1][0],'Pacific crossing');
  await click('Add stop');
  await change('City','Honolulu');
  await click('Reverse');
  check(flight.params.route.length===3 && flight.params.texts[1]==='Tokyo','reverse');
  undo(); await wait();
  check(clipById(flight.id).params.texts[1]==='San Francisco','undo');
  redo(); await wait();
  const map=await add('travel-map-fold-end','seq-travel-map-fold-end-motion');
  await change('Route stop','1');
  await click('Remove');
  check(map.params.route.length===5,'remove stop');
  await change('From latitude',49);
  await change('From longitude',10);
  check(map.params.route[0].join(',')==='10,49','manual coordinates');
  const canvas=document.querySelector('.route-map'), box=canvas.getBoundingClientRect();
  canvas.dispatchEvent(new MouseEvent('click',{clientX:box.left+box.width/2,clientY:box.top+box.height/2}));
  check(map.params.route[0].every(v=>Math.abs(v)<2),'map click');
  await click('Reset route');
  const journal=await add('intro-travel','travel-notes');
  await change('Journal media',photo.id);
  check(journal.params.journal.mediaId===photo.id,'photo');
  await click('Restore original photo');
  check(!journal.params.journal,'restore');
  await change('Journal media',photo.id);
  const daily=await add('intro-vlog','daily-notes');
  await change('Journal media',video.id);
  const num=document.querySelector('.insp-body .sec input.val');
  num.value=5; num.dispatchEvent(new Event('change')); await wait();
  check(visualSource(daily).in===5,'offset');
  const right=splitClip(daily,daily.start+1);
  check(visualSource(right).in===6 && visualSource(daily).in===5,'split');
  const gallery=await add('travel-polaroids','seq-travel-polaroids-editorial');
  check(gallery.name==='Instant Photo Triptych' && !PACKS.some(p=>p.name.includes('Polaroid')),'template name');
  const pictures = document.createElement('canvas');
  pictures.width = 640; pictures.height = 360;
  const ctx = pictures.getContext('2d');
  const pixels = () => {
    drawTemplateTo(ctx,gallery,640,360,gallery.start+2);
    return ctx.getImageData(0,0,640,360).data;
  };
  const galleryBefore = pixels();
  await change('Center photo',photo.id);
  const galleryAfter = pixels();
  check(gallery.params.photos[1]===photo.id && !gallery.params.photos[0] && !gallery.params.photos[2],'independent photo choices');
  check(galleryAfter.some((v,i)=>v!==galleryBefore[i]),'replacement did not render');
  await change('Left photo',photo.id);
  await change('Right photo',photo.id);
  await change('Left photo','');
  check(!gallery.params.photos[0] && gallery.params.photos[1]===photo.id && gallery.params.photos[2]===photo.id,'restore one original');
  await insertItem({kind:'background',id:'bg-photo-alpine'},{time:20});
  const backdrop = store.project.clips.find(c=>c.template==='bg-photo-alpine');
  select(backdrop.id); store.emit('inspect','style'); await wait();
  await change('Background photo',photo.id);
  check(backdrop.params.photos[0]===photo.id,'photo background inspector');
  const project=store.project;
  const bgTrack=project.tracks.filter(t=>t.kind==='video').at(-1);
  const bgs=['bg-navy','bg-paper','bg-notebook'].map((template,i)=>({
    type:'background',template,id:'bg'+i,start:i*3,duration:3,trackId:bgTrack.id,
    params:i ? {} : {colors:['#0d2030']}
  }));
  const ids=[flight.id,journal.id,daily.id,gallery.id];
  project.clips=ids.map((id,i)=>({...clipById(id),start:i*3,duration:3}));
  project.clips[0].params.texts[0]='Across the Pacific';
  project.clips[0].params.texts[3]='Via Honolulu';
  project.clips[1].params.texts=['Alpine air','Above the valley','Travel journal'];
  project.clips.push(...bgs);
  project.background='#0d2030';
  store.time=7;
  await app.player.prepareExact(7);
  check(app.player.source(visualSource(daily))?.el,'exact frame');
  console.log('[test] editing passed, starting export');
  await run({path:path('out/travel-demo-'+Date.now()+'.mp4'),format:'mp4',width:640,height:360,fps:12,quality:'medium'});
  check(document.body.innerText.includes('Export complete'),document.body.innerText.slice(-300));
  console.log('[test] ALL OK');
  window.native.selftestDone(0);
} catch(e) {
  console.error('[test] FAILED',String(e),e.stack);
  window.native.selftestDone(1);
}
