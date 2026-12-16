import { h, clamp } from '../util.js';
import { edit, checkpoint, changed } from '../state.js';
import { app } from '../actions.js';
import { curves, handlesFor, validHandles, timing } from '../templates/motion.js';
import { select, slider } from './widgets.js';

const labels = { in: 'Entrance', out: 'Exit', loop: 'Motion' };
const round = n => Math.round(n*1000)/1000;

function curveControl(a, key) {
  const field = key + 'Curve', handles = key + 'Handles';
  const label = labels[key];
  const points = [...handlesFor(a,key)];
  const picker = select({
    value: a[field] || '',
    options: [['','Preset default'], ...Object.entries(curves).map(([id,[name]]) => [id,name]), ['custom','Custom Bézier']],
    onChange: value => edit(() => {
      if (value === 'custom' && !validHandles(a[handles])) a[handles] = [...points];
      if (value) a[field] = value;
      else delete a[field];
    }),
  });
  picker.setAttribute('aria-label',label+' easing');
  const graph = h('div.motion-graph');
  const canvas = h('canvas', { width: 600, height: 208 });
  const ctx = canvas.getContext('2d');
  const readout = h('div.hint.motion-values');
  const knobs = [0,2].map((n,i) => {
    const b = h('button.motion-knob', { type:'button', 'aria-label':label+' control point '+(i+1),
      title:'Drag or use arrow keys. Hold Shift for larger steps.' });
    let active = null, moved = false;
    const set = (x,y) => {
      points[n] = round(clamp(x)); points[n+1] = round(clamp(y));
      a[field] = picker.value = 'custom';
      a[handles] = [...points];
      paint();
      changed('drag');
      app.player.requestRender();
    };
    b.onpointerdown = e => {
      if (e.button || active !== null) return;
      b.setPointerCapture(e.pointerId);
      active = e.pointerId;
      moved = false;
    };
    b.onpointermove = e => {
      if (active !== e.pointerId) return;
      if (!moved) { checkpoint(); moved = true; }
      const rect = canvas.getBoundingClientRect();
      set((e.clientX-rect.left)/rect.width, 1-(e.clientY-rect.top)/rect.height);
    };
    b.onlostpointercapture = () => {
      active = null;
      if (moved) { moved = false; changed(); }
    };
    b.onkeydown = e => {
      const direction = { ArrowLeft:[-1,0], ArrowRight:[1,0], ArrowDown:[0,-1], ArrowUp:[0,1] }[e.key];
      if (!direction) return;
      e.preventDefault(); e.stopPropagation();
      if (!e.repeat) checkpoint();
      const step = e.shiftKey ? .1 : .01;
      set(points[n]+direction[0]*step, points[n+1]+direction[1]*step);
    };
    // A blur can be the next handle receiving focus. Leave the controls
    // mounted so that arrow-key edits do not discard the next click.
    b.onkeyup = e => { if (e.key.startsWith('Arrow')) e.stopPropagation(); };
    return b;
  });
  function paint() {
    const [x1,y1,x2,y2] = points;
    const w = canvas.width, h = canvas.height;
    ctx.clearRect(0,0,w,h);
    ctx.lineWidth = 2;
    ctx.strokeStyle = '#88888845';
    ctx.beginPath();
    for (let i=1;i<4;i++) {
      ctx.moveTo(w*i/4,0); ctx.lineTo(w*i/4,h);
      ctx.moveTo(0,h*i/4); ctx.lineTo(w,h*i/4);
    }
    ctx.stroke();
    ctx.beginPath();
    ctx.strokeStyle = '#999da6';
    ctx.moveTo(0,h); ctx.lineTo(x1*w,(1-y1)*h);
    ctx.moveTo(w,0); ctx.lineTo(x2*w,(1-y2)*h);
    ctx.stroke();
    ctx.beginPath();
    ctx.strokeStyle = getComputedStyle(document.documentElement).getPropertyValue('--accent').trim() || '#4fb3a5';
    ctx.lineWidth = 5;
    ctx.moveTo(0,h); ctx.bezierCurveTo(x1*w,(1-y1)*h,x2*w,(1-y2)*h,w,0);
    ctx.stroke();
    knobs.forEach((b,i) => {
      b.style.left = (points[i*2]*100)+'%';
      b.style.top = ((1-points[i*2+1])*100)+'%';
      b.setAttribute('aria-description','Time '+round(points[i*2])+', progress '+round(points[i*2+1]));
    });
    readout.textContent = points.map(v=>v.toFixed(2)).join('   ');
  }
  graph.append(canvas,...knobs);
  paint();
  return h('div.motion-editor', h('div.row', h('label','Easing'), picker),
    h('div.motion-plot',graph),h('div.motion-foot',h('span.hint','Time →'),readout));
}

export function motionControls(c, key, live) {
  const a = c.anim;
  if (!a[key]) return null;
  const label = labels[key];
  if (key === 'loop') {
    if (/^(pan-|ken-burns-)/.test(a.loop)) return curveControl(a,key);
    return slider({label:'Speed', min:.1, max:4, step:.1, unit:'×', value:a.loopRate ?? 1, reset:1, ...live(v=>a.loopRate=v)});
  }
  const duration = key+'Dur', delay = key+'Delay';
  const range = h('div.hint.motion-window');
  const describe = () => {
    const t = timing(c);
    const start = key === 'in' ? t[delay] : c.duration-t[delay]-t[duration];
    const fitted = t[duration] < (a[duration] ?? .6) - .0001;
    range.textContent = Math.max(0,start).toFixed(2)+' – '+(start+t[duration]).toFixed(2)+' s'+(fitted ? ' · fitted to clip' : '');
  };
  describe();
  const timeField = (field,name,min,base) => {
    const row = slider({label:name, min, max:Math.max(min,c.duration,a[field] || 0), step:.01, value:a[field] ?? base, unit:'s', reset:base,
      ...live(value => { a[field]=value; a.fitTiming=true; describe(); })});
    for (const input of row.querySelectorAll('input')) input.setAttribute('aria-label', label+' '+name.toLowerCase());
    return row;
  };
  const reset = h('button.btn.small', { onclick:()=>edit(()=>{
    a[duration]=.6;
    for (const suffix of ['Delay','Curve','Handles']) delete a[key+suffix];
    const other = key === 'in' ? 'out' : 'in';
    if (!a[other+'Delay'] && a[other+'Dur'] === .6) delete a.fitTiming;
  }) },'Reset timing');
  return h('div.motion-controls',
    timeField(duration,'Duration',.05,.6), timeField(delay,key==='in'?'Start delay':'End early',0,0),
    h('div.motion-foot',range,reset),curveControl(a,key));
}
