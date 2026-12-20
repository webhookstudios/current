// Export all six titles in each family over their preview photos on a separate track.
import { SIGNATURE_TITLES } from '../src/js/templates/signature-titles.js';
import { store, makeClip } from '../src/js/state.js';
import { images } from '../src/js/engine/media.js';
import { samplePair } from '../src/js/ui/preview-media.js';
import { run } from '../src/js/ui/export.js';

try {
  document.querySelector('.start button.primary')?.click();
  await new Promise(r=>setTimeout(r,350));
  const p = store.project;
  p.fps = 24;
  const [top,base] = p.tracks.filter(t=>t.kind==='video');
  for (const [i,t] of SIGNATURE_TITLES.entries()) {
    const start = i*2.5;
    {
      const [id] = samplePair(t);
      const image = images.get(id) || new Image();
      if (!images.has(id)) {
        image.src = new URL('../src/img/previews/'+id+'.jpg',import.meta.url).href;
        await image.decode();
        images.set(id,image);
      }
      const photo = makeClip('image',{trackId:base.id,mediaId:id,start,duration:2.5});
      const aspect = image.naturalWidth/image.naturalHeight;
      photo.transform.scale = Math.max(aspect*9/16,16/9/aspect);
      p.clips.push(photo);
    }
    p.clips.push(makeClip('title',{trackId:top.id,template:t.id,start,duration:2.5,params:{texts:t.texts,colors:t.colors}}));
  }
  await document.fonts.ready;
  const path=decodeURIComponent(new URL('./out/Current-8C.mp4',import.meta.url).pathname);
  await run({path,format:'mp4',width:960,height:540,fps:24,quality:'high'});
  if (!document.body.innerText.includes('Export complete')) throw Error(document.body.innerText.slice(-180));
  console.log('[test] ALL OK',path);
  window.native.selftestDone(0);
} catch (error) {
  console.error('[test] FAILED',String(error),error.stack);
  window.native.selftestDone(1);
}
