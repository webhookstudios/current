import { editorReady } from '../src/js/app.js';
import { DEMOS, buildDemo } from '../src/js/templates/demos.js';
import { store } from '../src/js/state.js';
import { run } from '../src/js/ui/export.js';
import { projectDocument, resolvePackMedia } from '../src/js/engine/pack-paths.js';

const output=file=>decodeURIComponent(new URL('./out/'+file,import.meta.url).pathname);
const check=(ok,label)=>{if(!ok) throw Error(label);};
try {
  await editorReady;
  const cards=[...document.querySelectorAll('.demo-card')];
  check(cards.length===5,'gallery');
  const sheet=Object.assign(document.createElement('canvas'),{width:960,height:810});
  const ctx=sheet.getContext('2d');
  cards.forEach((card,i)=>ctx.drawImage(card.querySelector('canvas'),i%2*480,Math.floor(i/2)*270));
  await window.native.writeText(output('demo-gallery.b64'),sheet.toDataURL('image/jpeg',.95).split(',')[1]);
  cards[0].click();
  for(let j=0;j<300 && cards[0].isConnected;j++) {
    if(!cards[0].disabled) throw Error(document.querySelector('#toasts')?.innerText||'gallery failed');
    await new Promise(r=>setTimeout(r,100));
  }
  check(!cards[0].isConnected && !store.path && !store.dirty,'fresh demo');
  const projects=[];
  for(const [index,demo] of DEMOS.entries()) {
    const p=index?await buildDemo(demo):store.project;
    check(p.name===demo.name && p.clips.length===15,'project '+demo.name);
    const music=p.clips.find(c=>c.type==='audio');
    check(music.duration===21.5,'score duration '+music.duration);
    check(p.clips.filter(c=>c.mediaId).every(c=>p.media.some(m=>m.id===c.mediaId)),'media');
    const pack={...p,app:'splice',mediaLayout:'current-pack-v1',media:p.media.map(m=>({...m,path:'Media/'+m.path.split(/[\\/]/).pop()}))};
    for(const dest of ['/tmp/Pack A/test.splice','C:\\Demo Projects\\test.splice']){
      const opened=JSON.parse(JSON.stringify(pack));
      resolvePackMedia(opened,dest);
      check(opened.media.every(m=>m.path.startsWith(dest.slice(0,-11))),'local media paths');
      check(projectDocument(opened,dest).media.every((m,i)=>m.path===pack.media[i].path),'save relative');
      check(projectDocument(opened,'/other/save.splice').media[0].path===opened.media[0].path,'save as');
    }
    projects.push([demo,p,pack]);
    console.log('[test] prepared',demo.id);
  }
  await window.native.writeText(output('demo-build.json'),JSON.stringify(projects));
  for(const [demo,p] of projects){
    store.project=p;
    await run({path:output(demo.id+'.mp4'),format:'mp4',width:640,height:360,fps:24,quality:'high'});
    check(document.body.innerText.includes('Export complete'),document.body.innerText.slice(-250));
    document.querySelector('.modal-back .modal-f .primary')?.click();
    console.log('[test] exported',demo.id);
  }
  console.log('[test] ALL OK');
  window.native.selftestDone(0);
}catch(e){console.error('[test] FAILED',String(e),e.stack);window.native.selftestDone(1);}
