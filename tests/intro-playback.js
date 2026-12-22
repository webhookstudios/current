import { editorReady } from '../src/js/app.js';
import { app, insertItem } from '../src/js/actions.js';
import { store } from '../src/js/state.js';
import { setTab } from '../src/js/ui/library.js';
const wait = ms => new Promise(resolve => setTimeout(resolve,ms));
const check = (ok,label) => { if (!ok) throw Error(label); };
try {
  await editorReady;
  document.querySelector('.start button.primary').click();
  setTab('pack','Intros');
  for (const name of ['Kinetic Bold','Chalk Lesson','Chapter Number','Logo Reveal','Travel Journal']) {
    const card = [...document.querySelectorAll('#library .card')].find(c=>c.title===name);
    check(card,'missing '+name);
    card.querySelector('.thumb').click();
    const modal = document.querySelector('.template-proof');
    const canvas = modal.querySelector('canvas'), slider = modal.querySelector('input[type=range]');
    const first = canvas.toDataURL();
    for (let n=0; n<80 && +slider.value<.65; n++) await wait(50);
    check(+slider.value>.5 && first!==canvas.toDataURL(),name+' did not animate');
    modal.querySelector('button').click();
    const stopped = slider.value;
    await wait(100);
    check(stopped===slider.value,'pause');
    modal.querySelector('button').click();
    const count = store.project.clips.length;
    modal.closest('.modal').querySelector('.modal-f button.primary').click();
    for (let n=0; n<100 && store.project.clips.length===count; n++) await wait(50);
    check(!modal.isConnected && store.project.clips.length>count,'add '+name);
    const added = store.project.clips.slice(count);
    const at = Math.min(...added.map(c=>c.start));
    app.player.seek(at);
    const frame = app.compositor.frameNo;
    app.player.play();
    await wait(name==='Kinetic Bold' ? 4300 : 1200);
    app.player.pause();
    check(app.compositor.frameNo>frame+1 && store.time>at+.5,'playback '+name);
    check(slider.value===stopped,'orphan animation');
    console.log('[test]',name,app.compositor.frameNo-frame,'frames');
  }
  await insertItem({kind:'effect',id:'film-halation'},{time:0});
  app.player.seek(0);
  const start = app.compositor.frameNo;
  app.player.play();
  await wait(1800);
  app.player.pause();
  check(app.compositor.frameNo>start+1 && !app.compositor.errors.length,'effect playback');
  console.log('[test] ALL OK');
  await window.native.selftestDone(0);
} catch(e) { console.error('[test] FAILED',String(e),e.stack); await window.native.selftestDone(1); }
