import { editorReady } from '../src/js/app.js';
import { app, importPaths, insertItem } from '../src/js/actions.js';
import { edit, mainTrack, select, store } from '../src/js/state.js';
import { draftId } from '../src/js/recovery.js';
import { drawTemplateTo } from '../src/js/engine/renderer.js';
import { themeStore } from '../src/js/ui/theme.js';

const path = file => decodeURIComponent(new URL(file,import.meta.url).pathname).replace(/^\/([A-Za-z]:\/)/, '$1');
const check = (ok, label) => { if (!ok) throw Error(label); };
const wait = ms => new Promise(r=>setTimeout(r,ms));
async function until(fn,label) {
  for(let i=0;i<160;i++) { if (await fn()) return; await wait(50); }
  throw Error(label);
}
const btn = label => [...document.querySelectorAll('#topbar button')].find(el=>el.textContent.trim()===label);
const projectFile = path('out/recovery-original.splice');
const coverOf = project => project.clips.find(c=>c.template==='starter-cover-weekend');

if (!(await window.native.exists(path('out/recovery-crash-mode')))) {
  console.log('[test] SKIPPED run with bash rust/scripts/check-recovery.sh');
  await window.native.selftestDone(0);
} else try {
  await editorReady;
  const newProject = document.querySelector('.start button.primary');
  for (const scheme of ['dark','light']) {
    themeStore.set('theme','slate'); themeStore.set('scheme',scheme);
    newProject.blur();
    const normal = getComputedStyle(newProject).backgroundColor;
    newProject.focus();
    const bg = getComputedStyle(newProject).backgroundColor;
    const fg = getComputedStyle(newProject).color;
    const luminance = color => color.match(/\d+(?:\.\d+)?/g).slice(0,3).map(Number)
      .map(v=>v/255).map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4)
      .reduce((sum,v,i)=>sum+v*[.2126,.7152,.0722][i],0);
    const levels = [luminance(bg),luminance(fg)].sort((a,b)=>b-a);
    check(newProject.matches(':focus-visible') && bg!==normal && (levels[0]+.05)/(levels[1]+.05)>=4.5,scheme+' Slate button contrast '+bg+' / '+fg);
  }
  newProject.click();
  const sample = path('media/recovery-footage.mp4');
  const [video, photo] = await importPaths([await window.native.exists(sample) ? sample : path('media/test1.mp4'), path('../src/img/scenes/shore.jpg')]);
  check(video?.type==='video' && photo?.type==='image','real media import');
  const trackId = mainTrack().id;
  await insertItem({kind:'pack',id:'intro-starter-vlog'},{time:0,trackId});
  await insertItem({kind:'media',id:video.id},{time:4,trackId});
  const videoClip = store.project.clips.find(c=>c.mediaId===video.id);
  edit(() => { videoClip.duration=3; videoClip.tIn={id:'dissolve',duration:.45}; });
  await insertItem({kind:'media',id:photo.id},{time:7,trackId});
  const still = store.project.clips.find(c=>c.type==='image');
  edit(() => { still.duration=2; });
  await insertItem({kind:'audio-lib',id:'m-chill'},{time:0});
  edit(() => {
    store.project.clips.find(c=>c.type==='audio').duration=9;
    store.project.name='Mixed Media Recovery Check';
  });
  const cover = coverOf(store.project);
  select(cover.id);
  store.emit('inspect','text');
  app.player.seek(2.4);
  const picker = document.querySelector('[aria-label="Cover photo"]');
  picker.value=photo.id;
  picker.dispatchEvent(new Event('change'));
  await until(()=>cover.params.photos?.[0]===photo.id,'replaced photo never applied');
  const cv = Object.assign(document.createElement('canvas'), {width:480,height:270});
  const picture = () => { drawTemplateTo(cv.getContext('2d'),cover,480,270,2.4); return cv.toDataURL(); };
  const before = picture();
  for (const [label, value] of [['Zoom',235], ['Horizontal',72], ['Vertical',23]]) {
    const details = document.querySelector('details.template-photo-crop');
    details.open=true;
    const row = [...details.querySelectorAll('.row')].find(el=>el.querySelector('label')?.textContent===label);
    const input = row.querySelector('input.val');
    input.value=String(value); input.dispatchEvent(new Event('change'));
  }
  check(picture()!==before && cover.params.photoCrops[0].zoom===2.35 &&
    cover.params.photoCrops[0].x===.72 && cover.params.photoCrops[0].y===.23,'crop controls did not reframe the photo');
  edit(() => { cover.params.texts[0]='Saved coast cut'; });
  window.native.saveProjectDialog=async()=>path('out/nonexistent-parent/check.splice');
  btn('Save').click();
  await until(()=>document.getElementById('toasts').textContent.includes('Could not save'),'save failure not shown');
  check(store.dirty && !store.path,'failure cleared the working copy');

  // The first active write has captured its snapshot. Editing while it is
  // pending must leave the newer revision dirty and recoverable.
  const writeText = window.native.writeText;
  let releaseWrite;
  window.native.writeText=(file,text)=>new Promise((resolve,reject)=>{
    releaseWrite=()=>writeText(file,text).then(resolve,reject);
  });
  window.native.saveProjectDialog=async()=>projectFile;
  window.native.recentAdd=async()=>{ throw Error('simulated recent-list write failure'); };
  btn('Save').click();
  await until(()=>releaseWrite,'save never reached native write');
  edit(() => { cover.params.texts[0]='Recovered coast cut'; });
  app.player.seek(6.2);
  releaseWrite();
  window.native.writeText=writeText;
  await until(()=>store.path===projectFile,'successful save never assigned its path');
  check(store.dirty,'an edit made during save was marked clean');
  const saved = JSON.parse(await window.native.readText(projectFile));
  check(saved.editorTime===2.4 && coverOf(saved).params.texts[0]==='Saved coast cut','wrong saved revision');
  await until(async()=>{
    try { return coverOf((await window.native.recoveryRead(draftId())).project).params.texts[0]==='Recovered coast cut'; }
    catch { return false; }
  },'latest edit was not written to recovery');
  const draft = await window.native.recoveryRead(draftId());
  check(draft.path===projectFile && draft.time===6.2 && coverOf(draft.project).params.photoCrops[0].y===.23,'recovery state incomplete');
  await window.native.writeText(path('out/recovery-ready.json'),JSON.stringify({id:draftId(), projectFile}));
  console.log('[test] ready for forced termination');
  // The isolated runner kills the app here without running close handlers.
} catch(e) { console.error('[test] FAILED',String(e),e.stack); await window.native.selftestDone(1); }
