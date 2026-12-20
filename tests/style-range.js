import { drawPreview, makeThumbCanvas } from '../src/js/ui/previews.js';
import { packById } from '../src/js/templates/packs.js';
const pages = [
 ['edu-formula','edu-blank','edu-fun-fact','intro-schoolhouse'],
 ['edu-formula-paper','edu-blank-paper','edu-fun-fact-paper','intro-lesson'],
 ['outro-like-share-print','outro-swipe-print','outro-comment-print','outro-subscribe-print'],
 ['outro-like-share-classic','outro-watch-next-classic','outro-endscreen-classic','outro-swipe-classic'],
 ['game-neon-grid','game-boss','game-boss-end','game-starting'],
 ['game-neon-grid-arcade','game-boss-arcade','game-boss-end-arcade','game-starting-arcade']
];
const path=decodeURIComponent(new URL('out/style-range.mp4',import.meta.url).pathname);
const cv=makeThumbCanvas(960), tile=makeThumbCanvas(480);
const c=cv.getContext('2d',{willReadFrequently:true});
c.translate(0,540); c.scale(1,-1);
try{
 await window.native.exportStart({path,format:'mp4',width:960,height:540,fps:24,quality:'high'});
 for (const page of pages) for(let i=0;i<96;i++){
   page.forEach((id,j)=>{
     drawPreview(tile,'pack',id,i/24,packById(id).dur);
     c.drawImage(tile,j%2*480,Math.floor(j/2)*270);
   });
   await window.native.exportFrame(new Uint8Array(c.getImageData(0,0,960,540).data.buffer));
 }
 await window.native.exportFinish();
 console.log('[test] ALL OK');
}catch(e){ console.log('[test] FAIL',String(e)); await window.native.exportCancel(); }
await window.native.selftestDone(0);
