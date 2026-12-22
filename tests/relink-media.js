import { editorReady } from '../src/js/app.js';
import { app } from '../src/js/actions.js';
import { store, undo, redo, select } from '../src/js/state.js';
import { images, playPath } from '../src/js/engine/media.js';
import { drawTemplateTo } from '../src/js/engine/renderer.js';
import { run } from '../src/js/ui/export.js';

const path = name => decodeURIComponent(new URL(name,import.meta.url).pathname).replace(/^\/([A-Za-z]:\/)/, '$1');
const wait = ms => new Promise(r=>setTimeout(r,ms));
const check = (ok,message) => { if (!ok) throw Error(message); };
async function until(fn,label) {
  for(let i=0;i<180;i++) { if (await fn()) return; await wait(50); }
  throw Error(label);
}

if (!(await window.native.exists(path('out/relink-fixture.json')))) {
  console.log('[test] SKIPPED requires a copy of the recovered mixed-media project with relocated files');
  await window.native.selftestDone(0);
} else try {
  await editorReady;
  const fixture = JSON.parse(await window.native.readText(path('out/relink-fixture.json')));
  const file = fixture.projectFile;
  const original = JSON.parse(await window.native.readText(file));
  const originalClips = JSON.stringify(original.clips);
  let chosen = null;
  window.native.relinkMediaDialog = async () => chosen;
  window.native.openProjectDialog = async () => file;
  const projectOpen = [...document.querySelectorAll('.start button')].find(b=>b.textContent.trim()==='Open Project');
  projectOpen.click();
  await until(()=>document.querySelectorAll('.relink-row').length===2,'missing-media dialog did not show both files');
  const photoId = original.media.find(m=>m.type==='image').id;
  const videoId = original.media.find(m=>m.type==='video').id;
  const media = id => store.project.media.find(m=>m.id===id);
  const modalRow = id => document.querySelector(`.relink-row[data-media="${id}"]`);
  const locate = async (id,next) => {
    chosen = next;
    const button = modalRow(id).querySelector('button');
    button.click();
    await until(()=>!button.disabled,'file chooser did not return');
  };
  check(media(photoId).missing && media(videoId).missing && !store.dirty,'missing-file status changed saved edits');
  check(document.querySelector('#library button[title="Relink missing media"]:not(.hidden)'),'no relink shortcut in Media');

  await locate(photoId,null);
  check(media(photoId).missing && !store.dirty,'cancel changed the project');
  await locate(videoId,fixture.photo);
  check(modalRow(videoId).querySelector('.relink-error')?.textContent.includes('same media type') && !store.dirty,
    'wrong file type was accepted');
  await locate(videoId,fixture.shortVideo);
  check(modalRow(videoId).querySelector('.relink-error')?.textContent.includes('too short') && !store.dirty,
    'too-short file was accepted');

  const cv=Object.assign(document.createElement('canvas'),{width:480,height:270});
  const sample=()=>{
    const cover=store.project.clips.find(c=>c.template==='starter-cover-weekend');
    drawTemplateTo(cv.getContext('2d'),cover,480,270,2.4);
    return cv.toDataURL();
  };
  const before=sample();
  await locate(photoId,fixture.photo);
  const after=sample();
  check(images.get(photoId)?.naturalWidth && after!==before && !media(photoId).missing,'photo slot did not refresh');
  check(media(videoId).missing,'relink guessed a renamed recording');
  if (fixture.autoVideo) {
    await locate(photoId,fixture.autoPhoto);
    check(!media(videoId).missing && modalRow(videoId).textContent.includes('Found in the same folder'),
      'locating the photo did not also find the video');
  } else await locate(videoId,fixture.video);
  const videoPath = fixture.autoVideo || fixture.video;
  check(!media(videoId).missing && playPath(media(videoId))===videoPath,'video was not relinked');
  check(store.dirty && JSON.stringify(store.project.clips)===originalClips,'relink rewrote clip edits');
  document.querySelector('.modal-f .primary').click();
  undo(); undo();
  if (fixture.autoVideo) undo();
  check(media(photoId).missing && media(videoId).missing && sample()===before,'undo retained a stale photo or video');
  redo(); redo();
  if (fixture.autoVideo) redo();
  await until(()=>images.get(photoId)?.naturalWidth,'redo did not load relinked photo');
  check(sample()===after && JSON.stringify(store.project.clips)===originalClips,'redo changed the trim or crop');

  const video=store.project.clips.find(c=>c.type==='video');
  select(video.id);
  await app.player.prepareExact(video.start+.6);
  check(app.player.source(video)?.el && media(videoId).path===videoPath,'could not decode moved video');
  const saved=path('out/relinked-project.splice');
  window.native.saveProjectDialog=async()=>saved;
  document.dispatchEvent(new KeyboardEvent('keydown',{key:'S',ctrlKey:true,shiftKey:true,bubbles:true}));
  await until(()=>store.path===saved && !store.dirty,'Save As did not finish');
  check(JSON.stringify(JSON.parse(await window.native.readText(saved)).clips)===originalClips,'save changed clip data');
  window.native.openProjectDialog=async()=>saved;
  const oldProject=store.project;
  document.dispatchEvent(new KeyboardEvent('keydown',{key:'o',ctrlKey:true,bubbles:true}));
  await until(()=>store.project!==oldProject && store.path===saved,'reopen failed');
  check(store.project.media.every(m=>!m.missing) && JSON.stringify(store.project.clips)===originalClips &&
    !document.querySelector('.relink-row'),'reopen lost the relink or edits');
  check(JSON.stringify(JSON.parse(await window.native.readText(file)).clips)===originalClips,'original project changed');
  await run({path:path('out/relinked-export.mp4'),format:'mp4',width:640,height:360,fps:12,quality:'medium'});
  check(document.body.innerText.includes('Export complete'),'relinked media export failed');
  console.log('[test] ALL OK relinked photo and video; trims, transitions and template photo crop match exactly');
  await window.native.selftestDone(0);
} catch(e) { console.error('[test] FAILED',String(e),e.stack); await window.native.selftestDone(1); }
