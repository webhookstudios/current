// Run after scripts/package-demos.py, with Current-Demos.zip extracted
// beneath tests/out/demo-packs/Moved Projects. Exercise the app's Open flow.
import { DEMOS } from '../src/js/templates/demos.js';
import { store } from '../src/js/state.js';
import { images, warm } from '../src/js/engine/media.js';
import { decodeFile } from '../src/js/engine/audio.js';
const root=decodeURIComponent(new URL('./out/demo-packs/Moved Projects/Current-Demos/',import.meta.url).pathname);
const check=(ok,msg)=>{if(!ok)throw Error(msg);};
try {
  for (const demo of DEMOS) {
    const path=root+demo.name+'.splice';
    window.native.openProjectDialog=async()=>path;
    document.dispatchEvent(new KeyboardEvent('keydown',{key:'o',ctrlKey:true,bubbles:true}));
    for(let i=0;i<150 && store.path!==path;i++) await new Promise(r=>setTimeout(r,30));
    check(store.path===path,'open '+path);
    for(const m of store.project.media) {
      await warm(m);
      check(!m.missing && m.path.startsWith(root+'Media/'),'missing '+m.path);
      if(m.type==='image') check(images.get(m.id)?.naturalWidth===m.width,'photo '+m.name);
      else check((await decodeFile(m.path)).duration>=21.5,'score '+m.name);
    }
    console.log('[test] opened',demo.id);
  }
  console.log('[test] ALL OK');
  window.native.selftestDone(0);
} catch(e) {console.error('[test] FAILED',String(e),e.stack);window.native.selftestDone(1);}
