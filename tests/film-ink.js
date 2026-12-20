import { artElements, artwork } from '../src/js/templates/vector-art.js';
import { setTab } from '../src/js/ui/library.js';
import { filmEffects } from '../src/js/templates/film-effects.js';
import { vectorPath, vectorElements } from '../src/js/templates/vector-ink.js';
import { drawTemplateTo, Compositor } from '../src/js/engine/renderer.js';
import { images } from '../src/js/engine/media.js';
import { makeThumbCanvas, drawPreview, postersReady } from '../src/js/ui/previews.js';
import { samplePair } from '../src/js/ui/preview-media.js';
import { store, makeClip, select, undo, redo, clipById } from '../src/js/state.js';
import { insertItem } from '../src/js/actions.js';
import { run } from '../src/js/ui/export.js';

const check=(v,msg)=>{if(!v) throw Error(msg);};
const pathFor=name=>decodeURIComponent(new URL('./out/'+name,import.meta.url).pathname);
const changed=(a,b)=>a.some((v,i)=>Math.abs(v-b[i])>4);
try {
  document.querySelector('.start button.primary')?.click();
  await Promise.all([document.fonts.ready,postersReady,new Promise(r=>setTimeout(r,350))]);
  for(const d of ['','M 2 3','<svg/>','M 0 0 L1 2 M3 4','M1 0 L8','M1e900 0 L2 4'])
    check(!vectorPath(d),'invalid '+d);
  check(vectorPath('m1,2 h50 v5 q5 20 30 2 z'),'relative path');
  const canvas=makeThumbCanvas(), ctx=canvas.getContext('2d',{willReadFrequently:true});
  for(const el of vectorElements) {
    const c=makeClip('element',{template:el.id,duration:3,params:{}});
    const frame=t=>{
      drawTemplateTo(ctx,c,320,180,t);
      return ctx.getImageData(0,0,320,180).data;
    };
    const first=frame(.45), full=frame(1.5);
    check(changed(first,full),el.id+' motion');
    c.params.reverse=true;
    check(changed(first,frame(.45)) && !changed(full,frame(1.5)),el.id+' reverse');
    c.params.path='M0 0L1 1';
    check(changed(full,frame(1.5)),el.id+' edit');
  }
  for(const t of artElements) {
    const c=makeClip('element',{template:t.id,duration:3,params:{}});
    const pixels=time=>{
      drawTemplateTo(ctx,c,320,180,time);
      return ctx.getImageData(0,0,320,180).data;
    };
    const full=pixels(1.5);
    check(full.some(v=>v>0),t.id+' visible');
    check(changed(pixels(.23),full),t.id+' animation');
    c.params.hidden=artwork(t.source).parts.map((_,i)=>i);
    check(!pixels(1.5).some(v=>v>0),t.id+' hide');
    c.params={artwork:t.source}; c.template='ink-artwork';
    check(!changed(full,pixels(1.5)),t.id+' embedded');
  }
  setTab('element','Vector Ink');
  check(document.querySelector('.lib-main .import-tile input[type=file]'),'import control');
  await insertItem({kind:'element',id:'ink-oval'});
  const item=store.project.clips[0];
  select(item.id);store.emit('inspect','style');
  const input=document.querySelector('[aria-label="SVG path data"]');
  check(input,'style editor');
  const apply=[...input.closest('details').querySelectorAll('button')][0];
  input.value='invalid';apply.click();check(!item.params.path,'invalid edit');
  input.value='M1 2L3 4';apply.click();check(item.params.path===input.value,'path change');
  undo();check(!clipById(item.id).params.path,'path undo');
  redo();check(clipById(item.id).params.path===input.value,'path redo');

  const p=store.project;
  p.fps=24; p.clips=[];
  const [top,base]=p.tracks.filter(t=>t.kind==='video');
  const W=640,H=360, comp=new Compositor(makeThumbCanvas(W,H));
  comp.setSize(W,H);
  const source=c=>{
    const el=images.get(c.mediaId);
    return el && {el,w:el.naturalWidth,h:el.naturalHeight};
  };
  const frame=t=>{
    comp.render(p,t,source,{offscreen:true,fps:24});
    check(!comp.gl.getError(),'WebGL '+t);
    return comp.readPixels();
  };
  const entries=[...filmEffects,...vectorElements,...artElements];
  const sheet=makeThumbCanvas(664,210*Math.ceil(entries.length/2)), board=sheet.getContext('2d');
  const proof=makeThumbCanvas(984,filmEffects.length*310), print=proof.getContext('2d');
  print.fillStyle='#141719';print.fillRect(0,0,984,proof.height);
  const still=(pixels,x,y)=>{
    const cv=makeThumbCanvas(W,H), g=cv.getContext('2d');
    g.putImageData(new ImageData(new Uint8ClampedArray(pixels),W,H),0,0);
    print.save();print.translate(x,y+270);print.scale(1,-1);
    print.drawImage(cv,0,0,480,270);print.restore();
  };
  board.fillStyle='#141719'; board.fillRect(0,0,664,sheet.height);
  const checks=[];
  for(const [i,t] of entries.entries()) {
    const [id]=samplePair(t), el=new Image();
    el.src=new URL('../src/img/previews/'+id+'.jpg',import.meta.url).href;
    await el.decode(); images.set(id,el);
    const start=i*2.5;
    const plate=makeClip('image',{trackId:base.id,mediaId:id,start,duration:2.5});
    const ratio=el.naturalWidth/el.naturalHeight;
    plate.transform.scale=Math.max(ratio*9/16,16/9/ratio);
    p.clips.push(plate);
    drawPreview(canvas,t.vector||t.art?'element':'effect',t.id,1.5,2.5);
    const x=(i%2)*332+6,y=Math.floor(i/2)*210+6;
    board.drawImage(canvas,x,y);
    board.fillStyle='#fff'; board.font='14px Inter'; board.fillText(t.name,x+3,y+199);
    if (t.vector || t.art) {
      p.clips.push(makeClip('element',{template:t.id,trackId:top.id,start,duration:2.5,params:{}}));
    } else {
      const original=frame(start+.5);
      const fx={id:t.id,amount:0};
      plate.effects=[fx];
      check(!changed(original,frame(start+.5)),t.id+' bypass');
      fx.amount=t.def;
      const on=frame(start+.5);
      check(changed(original,on),t.id+' effect');
      still(original,8,i*310+8);still(on,496,i*310+8);
      print.fillStyle='#fff';print.font='16px Inter';
      print.fillText('Original',10,i*310+301);
      print.fillText(t.name,498,i*310+301);
      check(!changed(on,frame(start+.5)),t.id+' seek');
      check(changed(on,frame(start+.65))===(t.id==='negative-grain'),t.id+' cadence');
      fx.size=2;
      check(changed(on,frame(start+.5)),t.id+' size');
      fx.size=1;
    }
    for(const step of [10,37]) checks.push([i*60+step,frame(start+step/24)]);
  }
  await window.native.writeText(pathFor('film-ink.b64'),sheet.toDataURL('image/jpeg',.96).split(',')[1]);
  await window.native.writeText(pathFor('film-comparison.b64'),proof.toDataURL('image/png').split(',')[1]);
  const path=pathFor('Current-8D.mp4');
  await run({path,format:'mp4',width:W,height:H,fps:24,quality:'high'});
  check(document.body.innerText.includes('Export complete'),document.body.innerText.slice(-180));
  const id='ink-test';
  try {
    for (const [index,expected] of checks) {
      const actual=await window.native.decodeFrame({id,path,index,time:index/24,rate:24,width:W,height:H});
      let sum=0;
      for(let j=0;j<expected.length;j++) sum+=Math.abs(actual.data[j]-expected[(H-1-Math.floor(j/(W*4)))*W*4+j%(W*4)]);
      const error=sum/expected.length;
      console.log('[test] frame',index,error.toFixed(2));
      check(error<7,'export mismatch '+index);
    }
  } finally {await window.native.decodeClose(id);}
  console.log('[test] ALL OK',checks.length);
  window.native.selftestDone(0);
} catch(e) {console.error('[test] FAILED',String(e),e.stack);window.native.selftestDone(1);}
