import { editorReady } from '../src/js/app.js';
import { app, insertItem } from '../src/js/actions.js';
import { store } from '../src/js/state.js';
import { scenePhotos, warmScenePhoto } from '../src/js/templates/photo-scenes.js';
import { setTab } from '../src/js/ui/library.js';
import { drawPreview, makeThumbCanvas } from '../src/js/ui/previews.js';
import { drawTemplateTo } from '../src/js/engine/renderer.js';
import { packById } from '../src/js/templates/packs.js';

const check = (ok,label) => { if (!ok) throw Error(label); };
const wait = ms => new Promise(r=>setTimeout(r,ms));
try {
  await editorReady;
  document.querySelector('.start button.primary').click();
  setTab('media','Photography');
  const ids = Object.keys(scenePhotos);
  const options = [...document.querySelectorAll('#library .grid .card')].map(c=>c.title);
  check(ids.length===30 && ids.every(id=>options.includes(scenePhotos[id])),'missing new options');
  const cv=makeThumbCanvas(320), ctx=cv.getContext('2d');
  const pixels=[];
  for (const id of ids) {
    await warmScenePhoto(id);
    drawPreview(cv,'background','bg-photo-'+id,2,5);
    pixels.push(cv.toDataURL());
  }
  check(new Set(pixels).size===30,'duplicate or blank photos');
  const brightness=()=>{
    const data=ctx.getImageData(0,0,cv.width,cv.height).data;
    let sum=0;
    for(let i=0;i<data.length;i+=4) sum+=.2126*data[i]+.7152*data[i+1]+.0722*data[i+2];
    return sum/(data.length/4);
  };
  const clip={type:'background',template:'bg-photo-shore',start:0,duration:5,params:{}};
  drawTemplateTo(ctx,clip,cv.width,cv.height,2);
  const natural=brightness();
  clip.params.photoShade=true;
  drawTemplateTo(ctx,clip,cv.width,cv.height,2);
  check(natural>brightness()*1.4,'default photo is still shaded');
  check(packById('intro-chill').layers.find(layer=>layer.id==='bg-photo-shore').params.photoShade,'title preset lost its shade');
  await insertItem({kind:'background',id:'bg-photo-shore'},{time:0});
  const controls = [...document.querySelectorAll('.insp-body .row')].find(el=>el.textContent.includes('Shade for text'));
  check(controls?.querySelector('input') && !controls.querySelector('input').checked,'standalone overlay starts on');
  controls.querySelector('input').click(); await wait(100);
  check(store.project.clips[0].params.photoShade && app.compositor.errors.length===0,'overlay toggle');
  console.log('[test] ALL OK 30 distinct Photography backgrounds');
  await window.native.selftestDone(0);
} catch(e) { console.error('[test] FAILED',String(e),e.stack); await window.native.selftestDone(1); }
