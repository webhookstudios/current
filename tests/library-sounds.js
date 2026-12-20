import { editorReady } from '../src/js/app.js';
import { app, insertItem } from '../src/js/actions.js';
import { store } from '../src/js/state.js';
import { setTab, stopPreview } from '../src/js/ui/library.js';
import { AUDIO_LIBRARY, librarySound } from '../src/js/templates/audiolib.js';
import { canBufferPreview } from '../src/js/engine/audio.js';
const wait = ms => new Promise(resolve => setTimeout(resolve,ms));
const check = (ok,label) => { if (!ok) throw Error(label); };
try {
  await editorReady;
  document.querySelector('.start button.primary').click();
  check(!await canBufferPreview('test',3600),'long file buffered');
  setTab('audio','Music');
  const ctx = app.player.actx;
  const create = ctx.createBufferSource.bind(ctx);
  const started = [];
  ctx.createBufferSource = () => {
    const node = create();
    const start = node.start.bind(node);
    node.start = (...args) => { started.push(node); start(...args); };
    return node;
  };
  for (const id of ['m-chill','m-rock']) {
    const item = AUDIO_LIBRARY.find(a => a.id === id);
    const button = [...document.querySelectorAll('.card')].find(c => c.title === item.name).querySelector('.audio-play');
    const count = started.length;
    button.click();
    for(let i=0;i<500 && started.length===count;i++) await wait(40);
    check(started.length===count+1 && button.classList.contains('playing'),item.name+' preview');
    stopPreview();
    check(!button.classList.contains('playing'),'stop '+id);
    await insertItem({kind:'audio-lib', id});
    const clip = store.project.clips.find(c => c.name===item.name);
    app.player.seek(clip.start+0.2);
    app.player.play();
    await wait(450);
    const entry=app.player.els.get(clip.id);
    check(entry?.playhead && !entry.a, item.name+' timeline');
    app.player.pause();
    console.log('[test] played',item.name);
  }
  app.player.seek(0);
  check(app.player.els.size===1,'stale players');
  for (const item of AUDIO_LIBRARY) {
    const { buffer } = await librarySound(item);
    check(buffer.duration>0 && buffer.getChannelData(0).some(v=>Math.abs(v)>.001),item.name+' silence');
  }
  console.log('[test] ALL OK', AUDIO_LIBRARY.length);
  await window.native.selftestDone(0);
} catch(e) { console.error('[test] FAILED',String(e),e.stack); await window.native.selftestDone(1); }
