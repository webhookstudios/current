import { setTab } from '../src/js/ui/library.js';
import { store, undo, redo, clipById } from '../src/js/state.js';
import { drawTemplateTo } from '../src/js/engine/renderer.js';
import { artwork } from '../src/js/templates/vector-art.js';
import { property } from '../src/js/templates/lottie-shapes.js';

const check=(result,label)=>{if(!result) throw Error(label);};
const canvas=Object.assign(document.createElement('canvas'),{width:320,height:180});
const ctx=canvas.getContext('2d',{willReadFrequently:true});
const draw=(clip,time)=>{
  drawTemplateTo(ctx,clip,320,180,clip.start+time);
  return canvas.toDataURL();
};
async function imported(name,source) {
  setTab('element','Vector Ink');
  const input=document.querySelector('.import-tile input[type=file]');
  const list=new DataTransfer();
  list.items.add(new File([source],name));
  input.files=list.files;
  await input.onchange();
  const clip=store.project.clips.find(c=>c.name===name);
  check(clip?.params.artwork===source,name+' embedded');
  const saved=JSON.parse(JSON.stringify(clip));
  check(draw(saved,.4)===draw(clip,.4),name+' project round trip');
  return clip;
}
try {
  document.querySelector('.start button.primary')?.click();
  await new Promise(r=>setTimeout(r,350));
  for(const value of ['<svg/>','<svg viewBox="0 0 100 100"><image href="no.jpg"/></svg>',
    '{"layers":[]}', '{"w":24,"h":24,"op":30,"fr":30,"layers":[{"ty":5}]}']) {
    let rejected=false;
    try {artwork(value);}catch {rejected=true;}
    check(rejected,'unsupported document');
  }
  const svg=await imported('Window.svg','<svg xmlns="http://www.w3.org/2000/svg" viewBox="10 10 100 100"><g transform="translate(10,10)" fill="#226699"><rect width="100" height="100"/><circle id="Sun" fill="red" cx="50" cy="50" r="24"/></g></svg>');
  const original=draw(svg,2);
  check(ctx.getImageData(160,90,1,1).data[0]===255,'foreground');
  store.emit('inspect','style');
  const visible=document.querySelector('[aria-label="Show Sun"]');
  check(visible,'layer controls');
  visible.click();
  check(draw(svg,2)!==original&&ctx.getImageData(160,90,1,1).data[0]===34,'hide foreground');
  undo();check(draw(clipById(svg.id),2)===original,'undo layer edit');
  redo();check(draw(clipById(svg.id),2)!==original,'redo layer edit');
  const move={a:1,k:[{t:0,s:[20,50]},{t:20,s:[80,50]}]};
  const lottie=await imported('Crossing.json',JSON.stringify({w:100,h:100,ip:0,op:20,fr:10,layers:[
    {ty:4,ks:{p:move},shapes:[{ty:'gr',it:[{ty:'el',p:{k:[0,0]},s:{k:[18,18]}},{ty:'fl',c:{k:[1,0,0]}}]}]},
  ]}));
  check(lottie.duration===2,'native duration');
  const left=draw(lottie,.25);
  check(draw(lottie,1.75)!==left,'keyframed motion');
  lottie.params.reverse=true;
  check(draw(lottie,1.75)===left,'reverse');
  lottie.params.reverse=false;lottie.params.loop=true;
  lottie.duration=4;
  check(draw(lottie,2.25)===left,'loop');
  check(property({k:[{t:0,s:[1],h:1},{t:10,s:[2]}]},5)[0]===1,'hold');
  console.log('[test] ALL OK');
  window.native.selftestDone(0);
} catch(e){console.error('[test] FAILED',String(e),e.stack);window.native.selftestDone(1);}
