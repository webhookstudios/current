import { editorReady } from '../src/js/app.js';
import { edit, store } from '../src/js/state.js';
import { draftId } from '../src/js/recovery.js';
import { run } from '../src/js/ui/export.js';

const path = file => decodeURIComponent(new URL(file,import.meta.url).pathname).replace(/^\/([A-Za-z]:\/)/, '$1');
const check = (ok,label) => { if(!ok) throw Error(label); };
const wait = ms => new Promise(r=>setTimeout(r,ms));
async function until(fn,label) {
  for(let i=0;i<160;i++) { if (await fn()) return; await wait(50); }
  throw Error(label);
}
const coverOf = project => project.clips.find(c=>c.template==='starter-cover-weekend');
const openStart = () => {
  [...document.querySelectorAll('.menu-btn')].find(b=>b.textContent==='File').click();
  [...document.querySelectorAll('.dropdown .item')].find(i=>i.textContent.startsWith('Start screen')).click();
};

if (!(await window.native.exists(path('out/recovery-crash-mode')))) {
  console.log('[test] SKIPPED run with bash rust/scripts/check-recovery.sh');
  await window.native.selftestDone(0);
} else try {
  await editorReady;
  const marker = JSON.parse(await window.native.readText(path('out/recovery-ready.json')));
  await until(()=>document.querySelector('.recovery-row'),'startup omitted recovery from interrupted session');
  const draft = await window.native.recoveryRead(marker.id);
  check(draft.project.clips.some(c=>c.type==='video') && draft.project.clips.some(c=>c.type==='audio') &&
    draft.project.clips.some(c=>c.type==='image'),'mixed media missing from draft');
  // Verify the ordinary file independently before accepting recovery.
  window.native.openProjectDialog=async()=>marker.projectFile;
  [...document.querySelectorAll('.start button')].find(b=>b.textContent.trim()==='Open Project').click();
  await until(()=>store.path===marker.projectFile,'normal open failed');
  check(!store.dirty && Math.abs(store.time-2.4)<.01 && coverOf(store.project).params.texts[0]==='Saved coast cut',
    'normal reopen selected the wrong data');
  check(store.project.media.every(m=>!m.missing) && coverOf(store.project).params.photoCrops[0].x===.72,'reopen lost media or crop');
  openStart();
  await until(()=>document.querySelector('.recovery-row .primary'),'recovery was lost when opening saved file');
  document.querySelector('.recovery-row .primary').click();
  await until(()=>store.dirty && coverOf(store.project)?.params.texts[0]==='Recovered coast cut','restore failed');
  check(Math.abs(store.time-6.2)<.01 && draftId()===marker.id && store.path===marker.projectFile,'recovered time/path');
  const other = path('out/recovery-saved-as.splice');
  window.native.saveProjectDialog=async()=>other;
  document.dispatchEvent(new KeyboardEvent('keydown',{key:'S',ctrlKey:true,shiftKey:true,bubbles:true}));
  await until(()=>store.path===other && !store.dirty,'Save As did not finish');
  const [original,recovered] = await Promise.all([marker.projectFile,other]
    .map(async file=>JSON.parse(await window.native.readText(file))));
  check(coverOf(original).params.texts[0]==='Saved coast cut' &&
    coverOf(recovered).params.texts[0]==='Recovered coast cut','Save As overwrote original');
  await until(async()=>!(await window.native.recoveryList()).some(d=>d.id===marker.id),'saved copy left a stale recovery');
  await run({path:path('out/recovery-export.mp4'),format:'mp4',width:640,height:360,fps:12,quality:'medium'});
  check(document.body.innerText.includes('Export complete'),'recovered project failed export');
  document.querySelector('.modal-f .primary')?.click();

  edit(()=>{ store.project.name='Testing discard on close'; });
  await until(async()=>(await window.native.recoveryList()).some(d=>d.id===draftId()),'second draft missing');
  window.native.message=async()=>2;
  check(!(await window.__currentBeforeClose()) && (await window.native.recoveryList()).some(d=>d.id===draftId()),
    'cancel close discarded draft');
  window.native.message=async()=>1;
  check(await window.__currentBeforeClose() && !(await window.native.recoveryList()).some(d=>d.id===draftId()),
    'discard on close did not clear draft');
  console.log('[test] ALL OK saved, killed, reopened, recovered, saved as, exported, discarded');
  await window.native.selftestDone(0);
} catch(e) { console.error('[test] FAILED',String(e),e.stack); await window.native.selftestDone(1); }
