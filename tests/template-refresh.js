import { drawPreview,makeThumbCanvas,postersReady } from '../src/js/ui/previews.js';
import { packById, PACKS } from '../src/js/templates/packs.js';
import { titleById } from '../src/js/templates/titles.js';
import { ELEMENTS } from '../src/js/templates/elements.js';
const groups=[
 ['intro-travel','intro-vlog','intro-pro-number','outro-pro-number'],
 ['travel-flight','travel-map-fold','travel-stamp','news-weather'],
 ['game-hearts','game-loading','game-glitch','game-versus'],
 ['intro-logo','intro-logo-orbit','intro-logo-shutter','intro-leader'],
 ['game-hearts-end','game-loading-end','game-glitch-end','game-versus-end'],
 ['travel-flight-end','travel-map-fold-end','travel-stamp-end','outro-travel']
];
const out=decodeURIComponent(new URL('./out/',import.meta.url).pathname);
let bad=0;
try{
  await postersReady;
  for(const p of PACKS) for(const l of p.layers) if(l.kind==='title'&&!titleById(l.id))throw Error(p.id+' '+l.id);
  const sheet=makeThumbCanvas(1320,6*216),ctx=sheet.getContext('2d');
  ctx.fillStyle='#161a21';ctx.fillRect(0,0,1320,1296);
  const tile=makeThumbCanvas(480);
  for(const [i,id] of groups.flat().entries()){
    const p=packById(id);
    drawPreview(tile,'pack',id,2.65,p.dur);
    const x=i%4*330,y=Math.floor(i/4)*216;
    ctx.drawImage(tile,x,y,320,180);ctx.font='15px sans-serif';ctx.fillStyle='#fff';ctx.fillText(p.name,x+4,y+201);
  }
  await window.native.writeText(out+'refresh.b64',sheet.toDataURL('image/jpeg',.94).split(',')[1]);
  for(const [kind,id] of [['pack','intro-pro-chart'],['pack','intro-pro-stack'],['title','pro-chart'],['title','call-speech'],['element',ELEMENTS.find(e=>e.emoji).id]]){
    const render = src=>{drawPreview(tile,kind,id,2,5,undefined,undefined,[src,'shore']);return tile.toDataURL();};
    if(render('lake')!==render('keyboard'))throw Error(id+' lost solid backing');
  }
  const video=makeThumbCanvas(960),c=video.getContext('2d',{willReadFrequently:true});
  c.translate(0,540);c.scale(1,-1);
  await window.native.exportStart({path:out+'refresh.mp4',format:'mp4',width:960,height:540,fps:24,quality:'high'});
  for(const group of groups) for(let i=0;i<96;i++){
    group.forEach((id,j)=>{
      const p=packById(id);
      drawPreview(tile,'pack',id,i*p.dur/96,p.dur);
      c.drawImage(tile,j%2*480,Math.floor(j/2)*270);
    });
    await window.native.exportFrame(new Uint8Array(c.getImageData(0,0,960,540).data.buffer));
  }
  await window.native.exportFinish();
  console.log('[test] ALL OK',PACKS.length);
}catch(e){bad++;console.log('[test] FAIL',String(e),e.stack);await window.native.exportCancel();}
await window.native.selftestDone(bad);
