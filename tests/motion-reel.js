// Compare the real clip animation function at identical times and distances.
import { animDelta } from '../src/js/templates/anims.js';
import { curves } from '../src/js/templates/motion.js';
import { scenePhotosReady, drawScenePhoto } from '../src/js/templates/photo-scenes.js';
const out = decodeURIComponent(new URL('./out/',import.meta.url).pathname);
const canvas = document.createElement('canvas');
canvas.width=1080; canvas.height=720;
const c=canvas.getContext('2d',{willReadFrequently:true});
const fps=30;
let failed=0;
try {
  await Promise.all([scenePhotosReady,document.fonts.ready]);
  await window.native.exportStart({path:out+'motion-curves.mp4',format:'mp4',width:1080,height:720,fps,quality:'high'});
  c.translate(0,720); c.scale(1,-1);
  for (let frame=0;frame<240;frame++) {
    const t=(frame%120)/fps, reverse=t>=2;
    c.fillStyle='#101519'; c.fillRect(0,0,1080,720);
    c.fillStyle='#eef4f6'; c.font='700 28px Inter'; c.fillText('Motion curves',48,54);
    c.fillStyle='#88dacb'; c.font='600 18px Inter'; c.textAlign='right';
    c.fillText((reverse?'EXIT':'ENTRANCE')+'   /   '+(t%2).toFixed(2)+' s',1030,52); c.textAlign='left';
    const album=frame<120?'alpine':'venice';
    Object.entries(curves).forEach(([id,[name]],i)=>{
      const y=119+i*86;
      const clip={duration:4, anim:{in:'slide-right',out:'slide-right',inDur:1.8,outDur:1.8,inCurve:id,outCurve:id}};
      const value=animDelta(clip,t).x+1, x=260+value*660;
      c.fillStyle='#313d45';c.fillRect(48,y-43,984,1);
      c.fillStyle='#eff4f7';c.font='600 18px Inter';c.fillText(name,48,y+6);
      c.fillStyle='#3b4951';c.fillRect(260,y,770,2);
      c.fillStyle='#66cebb';c.fillRect(260,y,x-260,2);
      c.save(); c.beginPath(); c.roundRect(x,y-31,110,62,5); c.clip();
      drawScenePhoto(c,album,x,y-31,110,62);
      c.restore();
    });
    await window.native.exportFrame(new Uint8Array(c.getImageData(0,0,1080,720).data.buffer));
  }
  await window.native.exportFinish();
  console.log('[test] ALL OK');
} catch (e) {
  failed=1; console.log('[test] FAILED',String(e)); await window.native.exportCancel();
}
await window.native.selftestDone(failed);
