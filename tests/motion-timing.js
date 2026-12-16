import { store, select, undo, redo, clipById } from '../src/js/state.js';
import { insertItem } from '../src/js/actions.js';
import { clipPlacement } from '../src/js/engine/renderer.js';
import { animDelta, ANIM_IN, ANIM_OUT } from '../src/js/templates/anims.js';
import { bezierAt, curves, timing } from '../src/js/templates/motion.js';
import { ease } from '../src/js/util.js';
import { run } from '../src/js/ui/export.js';

function assert(ok, msg) { if (!ok) throw Error(msg); }
const near = (x,y) => Math.abs(x-y)<.00001;
const ui = s => document.querySelector('.insp-body '+s);
const change = (label, value) => {
  const input = ui('select[aria-label="'+label+'"], .insp-body input.val[aria-label="'+label+'"]');
  assert(input, label);
  input.value = value;
  input.dispatchEvent(new Event('change'));
};
const choose = (i,name) => {
  const grid = document.querySelectorAll('.insp-body .mini-grid')[i];
  [...grid.children].find(e=>e.textContent===name).click();
};
try {
  document.querySelector('.start button.primary')?.click();
  await new Promise(r=>setTimeout(r,300));
  for (const [key,list] of [['in',ANIM_IN],['out',ANIM_OUT]]) {
    for (const type of list) for (let i=0;i<20;i++) {
      const t = i/20;
      const clip = {duration:2,anim:{[key]:type.id,[key+'Dur']:1}};
      const ad = animDelta(clip,key==='in'?t:2-t);
      for (const [k,v] of Object.entries(type.f(ease[type.e](t)))) assert(near(ad[k],v),'legacy '+type.id+' '+key);
    }
  }
  for(const [,points] of Object.values(curves)) {
    let previous = 0;
    for(let i=0;i<=100;i++) {
      const x = bezierAt(i/100,points);
      assert(x>=previous && x<=1,'curve range');
      previous=x;
    }
  }
  assert(near(bezierAt(.5,[.42,0,1,1]),.315357),'inverse Bézier');
  await insertItem({kind:'background',id:'bg-white'});
  store.project.background='#000000';
  const id=store.project.clips.find(c=>c.template==='bg-white').id;
  const current=()=>clipById(id);
  current().duration=3;
  select(id); store.emit('inspect','anim');
  choose(0,'Slide from Right'); choose(1,'Slide to Right');
  change('Entrance duration',1);
  change('Exit duration',1);
  change('Entrance start delay',.25);
  change('Exit end early',.25);
  change('Entrance easing','accelerate');
  change('Exit easing','decelerate');
  const clean = JSON.stringify(current());
  assert(near(animDelta(current(),.75).x,.684643),'entrance direction');
  assert(near(animDelta(current(),2.25).x,.684643),'exit direction');
  assert(animDelta(current(),.1).opacity===0 && animDelta(current(),2.95).opacity===0,'hidden interval');
  assert(animDelta(current(),1.5).x===0,'hold');
  const short={...current(),duration:1};
  const fitted=timing(short);
  assert(near(fitted.inDur,.4) && near(fitted.outDelay,.1),'fit after trim');
  assert(JSON.stringify(current())===clean,'trim changed original');
  const knob=ui('.motion-knob');
  knob.dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowRight'}));
  assert(near(current().anim.inHandles[0],.43) && current().anim.inCurve==='custom','custom handle');
  undo(); assert(current().anim.inCurve==='accelerate','undo');
  redo(); assert(current().anim.inCurve==='custom','redo');
  undo();
  const saved=JSON.parse(JSON.stringify(current()));
  assert(near(clipPlacement(saved,.75,320,180,320,180).cx/320,.5+.684643),'placement');
  for (const section of document.querySelectorAll('.insp-body .sec')) assert(section.scrollWidth<=section.clientWidth+2,'overflow');
  choose(2,'Pan Right'); change('Motion easing','smooth');
  assert(animDelta(current(),.75).x < .684643-.03,'pan timing');
  choose(2,'Pulse');
  const speed= document.querySelectorAll('.insp-body .sec')[2].querySelector('input.val');
  speed.value='2'; speed.dispatchEvent(new Event('change'));
  assert(near(animDelta(current(),1.5).scale,1+Math.sin(18)*.04),'loop speed');
  choose(2,'None');
  ui('.motion-controls button').click();
  assert(current().anim.inDur===.6 && !current().anim.inCurve && !current().anim.inDelay,'reset');
  undo();
  const path=decodeURIComponent(new URL('./out/motion-'+Date.now()+'.mp4',import.meta.url).pathname);
  await run({path,format:'mp4',width:320,height:180,fps:24,quality:'medium'});
  assert(document.body.innerText.includes('Export complete'),document.body.innerText.slice(-200));
  // Measure the edge of a solid plate in the actual encoded frames.
  if (window.native.decodeFrame) {
    const stream = 'timing-check';
    try {
      for (let i=0; i<72; i++) {
        const frame = await window.native.decodeFrame({id:stream, path, width:320, height:180, time:i/24, rate:24, index:i});
        const delta = animDelta(saved,i/24);
        const expected = delta.opacity ? 320*(1-delta.x) : 0;
        let width = 0;
        for (let x=0;x<320;x++) if (frame.data[4*(90*320+x)]>127) width++;
        assert(Math.abs(width-expected)<=1,'frame '+i+' width '+width+' expected '+expected);
      }
    } finally { await window.native.decodeClose(stream); }
  }
  console.log('[test] ALL OK',path);
  window.native.selftestDone(0);
} catch(e) {
  console.error('[test] FAILED', String(e),e.stack);
  window.native.selftestDone(1);
}
