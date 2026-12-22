import { editorReady } from '../src/js/app.js';
import { app, insertItem } from '../src/js/actions.js';
import { store } from '../src/js/state.js';
try {
  await editorReady;
  document.querySelector('.start button.primary').click();
  await insertItem({kind:'pack', id:'intro-kinetic'},{time:0});
  const project = store.project;
  const title = project.clips.find(c=>c.template==='kinetic-bold');
  if (!title) throw Error('missing title');
  const comp = app.compositor;
  const draws = {};
  const draw = comp.drawTemplate.bind(comp);
  comp.drawTemplate = (clip,...args) => {
    draws[clip.template] = (draws[clip.template] || 0)+1;
    return draw(clip,...args);
  };
  comp.setSize(1920,1080);
  const render = t => comp.render(project,t,()=>null,{offscreen:true});
  const pixels = new Uint8Array(1920*1080*4);
  for (let pass=0;pass<3;pass++) {
    for (let i=0;i<120;i++) {
      render(i/30);
      if (i%10===0) comp.readPixels(pixels);
    }
  }
  console.log('[test] draws',JSON.stringify(draws));
  if (draws['bg-charcoal']!==1 || !(draws['kinetic-bold']>100 && draws['kinetic-bold']<170)) throw Error('unexpected draw count');
  render(2);
  const before = comp.readPixels();
  title.params.texts = ['GO','FOR','IT'];
  render(2);
  if (!comp.readPixels().some((v,i)=>v!==before[i])) throw Error('stale edited title');
  title.params.typeMotion = {unit:'letter',style:'lift'};
  const count = draws['kinetic-bold'];
  render(2); render(2.1);
  if (draws['kinetic-bold']!==count+2 || comp.gl.getError() || comp.errors.length) throw Error('motion or GL error');
  console.log('[test] ALL OK');
  await window.native.selftestDone(0);
} catch(e) { console.error('[test] FAILED',String(e),e.stack); await window.native.selftestDone(1); }
