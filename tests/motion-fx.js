import { store, select, undo, redo, clipById, ensureTrack, makeClip } from '../src/js/state.js';
import { insertItem } from '../src/js/actions.js';
import { Compositor, drawTemplateTo } from '../src/js/engine/renderer.js';
import { mattes, imageMatte } from '../src/js/engine/motion-fx.js';
import { textUnits, sequenceText } from '../src/js/templates/type-motion.js';
import { run } from '../src/js/ui/export.js';

const check=(ok,msg)=>{if(!ok)throw Error(msg);};
const canvas=(w,h)=>Object.assign(document.createElement('canvas'),{width:w,height:h});
const change=(name,v)=>{
  const input=document.querySelector('.insp-body select[aria-label="'+name+'"], .insp-body input.val[aria-label="'+name+'"]');
  check(input,name);
  input.value=v; input.dispatchEvent(new Event('change'));
};
try {
  document.querySelector('.start button.primary')?.click();
  await new Promise(r=>setTimeout(r,250));
  await insertItem({kind:'background',id:'bg-white'});
  store.project.background='#000000';
  const plate=store.project.clips.find(c=>c.template==='bg-white');
  plate.duration=2;
  select(plate.id); store.emit('inspect','anim');
  change('Reveal','right'); change('Reveal time',1); change('Hide time',1);
  const comp=new Compositor(canvas(320,180));
  const matte=canvas(320,180), ink=matte.getContext('2d');
  ink.fillStyle='white'; ink.fillRect(0,0,160,180);
  const frame=t=>{
    comp.render(store.project,t,()=>({el:matte,w:320,h:180}),{offscreen:true,fps:24});
    check(!comp.gl.getError(),'GL error at '+t);
    return comp.readPixels();
  };
  const row=p=>Array.from({length:320},(_,i)=>p[4*(90*320+i)]);
  for(const [w,h] of [[320,180],[180,320],[240,240]]){
    comp.setSize(w,h);
    for(const [mode] of mattes.slice(1)){
      const m=plate.anim.matte;
      m.mode=mode;
      if(imageMatte(m))m.mediaId='test';
      check(frame(0)[0]===0,mode+' start');
      const mid=frame(.5);
      check(mid.some((v,i)=>i%4===0&&v>245)&&mid.some((v,i)=>i%4===0&&v<10),mode+' reveal');
      check(frame(1)[0]===255 && frame(1.99)[0]===0,mode+' hold/exit');
      if(imageMatte(m)){
        check(mid[0]===255,'matte orientation');
        m.reverse=true; check(frame(.5)[0]===0,'inverse'); m.reverse=false;
      }
    }
  }
  comp.setSize(320,180);
  change('Reveal','none');
  Object.assign(plate.anim,{in:'slide-left',inDur:1,inCurve:'linear'});
  const sharp=row(frame(.5));
  plate.anim.shutter=360;
  const blur=row(frame(.5));
  check(sharp.filter(v=>v>0&&v<255).length===0 && blur.filter(v=>v>0&&v<255).length>=9,'moving edge');
  check(row(frame(1.5)).every(v=>v===255),'static edge');
  // Compare the single-pass shader with 48 sharp exposures. Asymmetric
  // content catches UV flips and rotation errors that a white plate hides.
  ink.fillStyle='#ef3812'; ink.fillRect(10,15,80,40);
  ink.fillStyle='#3caaff'; ink.fillRect(105,71,154,55);
  const patternClip=makeClip('image',{trackId:plate.trackId,mediaId:'pattern',duration:2});
  Object.assign(patternClip.transform,{flipV:true,flipH:true,rotation:16,scale:.8});
  patternClip.crop={l:.09,r:.02,t:.04,b:.14};
  store.project.clips=[patternClip];
  for(const [motion,time] of [['slide-up',.72],['spin',.76],['zoom-in',.62],['area',.3]]){
    patternClip.anim={in:motion==='area'?null:motion,inDur:1,inCurve:'linear',shutter:360};
    patternClip.zooms=motion==='area'?[{at:0,dur:2,ramp:.6,x:.32,y:.2,w:.51,h:.51}]:[];
    const actual=frame(time).slice();
    patternClip.anim.shutter=0;
    const sum=new Float32Array(actual.length);
    for(let n=0;n<48;n++){
      const sharp=frame(time+((n+.5)/48-.5)/24);
      for(let j=0;j<sum.length;j++) sum[j]+=sharp[j]/48;
    }
    let error=0, signal=0;
    const center=frame(time);
    for(let j=0;j<sum.length;j++){
      error+=Math.abs(sum[j]-actual[j]);
      signal+=Math.abs(sum[j]-center[j]);
    }
    console.log('[test] shutter',motion,'MAE',error/sum.length,'sharp',signal/sum.length);
    check(error/sum.length<1 && error<signal*.6,'shutter reference '+motion);
  }
  store.project.clips=[plate];
  for(const [w,h] of [[1280,720],[1920,1080]]){
    comp.setSize(w,h);
    for(const shutter of [0,180]){
      plate.anim.shutter=shutter;
      frame(.4);
      const start=performance.now();
      for(let i=1;i<=12;i++) frame(i/24);
      console.log('[test] benchmark',w,h,shutter,'ms/frame incl readback',((performance.now()-start)/12).toFixed(2));
    }
  }
  comp.setSize(320,180);
  const title=makeClip('title',{template:'basic-fade',trackId:ensureTrack('video','top').id,duration:2,params:{texts:['One two\nThree four']}});
  store.project.clips.push(title);select(title.id);store.emit('inspect','anim');
  change('Text style','reveal');change('Animate by','word');change('Stagger',150);
  const settings=title.params.typeMotion;
  check(settings.gap===.15 && textUnits('Á🌊').length===2,'grapheme and stagger');
  const layout=['One two','Three four'].map(line=>({chars:[...line].map(ch=>({ch}))}));
  for(const [unit,ranks] of [['letter',[0,3,6]],['word',[0,1,2]],['line',[0,0,1]]]){
    const show=sequenceText(layout,{...settings,unit},{t:.03,d:2},{});
    const glyphs=[layout[0].chars[0],layout[0].chars[4],layout[1].chars[0]];
    check(glyphs.every((g,i)=>g.rank===ranks[i])&&show(glyphs[0])>show(glyphs[2]),unit+' ranks');
  }
  const ctx=canvas(320,180).getContext('2d');
  const render=t=>{drawTemplateTo(ctx,title,320,180,t);return ctx.canvas.toDataURL();};
  const still=render(1);
  for(const style of ['fade','reveal','lift','focus','stamp']){
    settings.style=style;
    check(render(.15)!==still && render(1)===still && render(1.95)!==still,style+' text animation');
  }
  const count = makeClip('title',{template:'seq-count',duration:5,params:{texts:['Clients','This year','Growth','8,765','3 5 7 8']}});
  const counterFrame=t=>{drawTemplateTo(ctx,count,320,180,t);return ctx.canvas.toDataURL();};
  const regular=counterFrame(2.5);
  count.duration=1; count.params.fitTemplate=true;
  check(counterFrame(.5)===regular,'fit whole counter and bars');
  const sound=makeClip('audio',{duration:2});
  store.project.clips.push(sound);
  select([plate.id,title.id,sound.id]);
  change('Entrance','slide-up');change('Exit','mirror');
  [...document.querySelectorAll('.insp-body button')].find(b=>b.textContent==='Apply motion to selection').click();
  check(title.anim.inDelay===.12 && title.anim.outDelay===.12 && plate.anim.inDelay===0 && !sound.anim,'coordination');
  undo();check(!clipById(title.id).anim.in,'batch undo');
  redo();check(clipById(title.id).anim.in==='slide-up','batch redo');
  store.project.clips=[clipById(plate.id)];
  const clip=store.project.clips[0];
  clip.anim={in:'slide-left',inDur:1,inCurve:'linear',shutter:360,matte:{mode:'right',enter:0,exit:1,linear:true,feather:.03}};
  const path=decodeURIComponent(new URL('./out/motion-fx-'+Date.now()+'.mp4',import.meta.url).pathname);
  await run({path,format:'mp4',width:320,height:180,fps:24,quality:'medium'});
  check(document.body.innerText.includes('Export complete'),document.body.innerText.slice(-180));
  const id='motion-fx';
  try {
    for(let i=0;i<48;i++){
      const actual=await window.native.decodeFrame({id,path,index:i,time:i/24,rate:24,width:320,height:180});
      const expected=row(frame(i/24)), recorded=row(actual.data);
      const mae=expected.reduce((sum,v,j)=>sum+Math.abs(v-recorded[j]),0)/320;
      check(mae<2,'export mismatch '+i+' '+mae);
    }
  }finally{await window.native.decodeClose(id);}
  console.log('[test] ALL OK',path);
  window.native.selftestDone(0);
}catch(e){console.error('[test] FAILED',String(e),e.stack);window.native.selftestDone(1);}
