import { h } from '../util.js';
import { store, edit, trackById } from '../state.js';
import { section, select, slider, toggle } from './widgets.js';
import { imageMatte, mattes } from '../engine/motion-fx.js';
import { titleById } from '../templates/titles.js';
import { textStyles } from '../templates/type-motion.js';

function choice(label, options, value, change) {
  const field = select({options,value,onChange: v => edit(()=>change(v))});
  field.setAttribute('aria-label',label);
  return h('div.row',h('label',label), field);
}
function control(live, obj, key, label, min, max, step, unit, factor=1) {
  const row = slider({label,min,max,step,unit,value:obj[key]*factor,...live(v=>obj[key]=v/factor)});
  for (const input of row.querySelectorAll('input')) input.setAttribute('aria-label',label);
  return row;
}

export function effectsControls(c, live) {
  const a = c.anim, m = a.matte, p = c.params;
  const images = store.project.media.filter(m=>m.type==='image' && !m.missing);
  const mask = choice('Reveal',mattes,m?.mode || 'none',mode=>{
    if (mode==='none') { delete a.matte; return; }
    const next = {enter:.7,exit:.5,feather:.015,...m,mode};
    if (imageMatte(next)) next.mediaId ||= images[0]?.id;
    else delete next.mediaId;
    a.matte=next;
  });
  const detail = [];
  if (imageMatte(m)) {
    detail.push(choice('Matte image',[['','Choose photo…'],...images.map(img=>[img.id,img.name])],m.mediaId || '',id=>m.mediaId=id),
      h('div.hint',m.mediaId ? (m.mode==='alpha' ? 'Opaque areas appear first.' : 'Light areas appear first.') : 'Import an image into Project Media and choose it here before export.'));
  }
  if (m) {
    detail.push(control(live,m,'enter','Reveal time',0,c.duration,.01,'s'),
      control(live,m,'exit','Hide time',0,c.duration,.01,'s'),
      control(live,m,'feather','Feather',0,50,.5,'%',100),
      toggle({label:'Reverse pattern',value:m.reverse,onChange:v=>edit(()=>m.reverse=v)}),
      toggle({label:'Constant speed',value:m.linear,onChange:v=>edit(()=>m.linear=v)}),
      h('div.hint','Set either time to zero to skip that phase.'));
  }
  const panels = [section('Animated matte',mask,...detail),
    section('Motion blur',slider({label:'Shutter',unit:'°',min:0,max:360,step:5,value:a.shutter || 0,reset:0,
      ...live(v=>a.shutter=v)}),
    h('div.hint','Applies to clip movement, rotation and zoom. Try 180° for natural motion or 0° for a sharp frame.'))];
  if (c.type !== 'title' || c.caption) return panels;
  const tpl = titleById(c.template);
  if (tpl?.timer != null) return panels; // The clock is tied to real seconds.
  if (tpl?.seq && tpl.dur) {
    panels.push(section('Template timing',
      choice('Timing',[['original','Original timing'],['fit','Fit clip length']],p.fitTemplate?'fit':'original', v=>{
        if (v==='fit') p.fitTemplate=true; else delete p.fitTemplate;
      }),
      h('div.hint','Fit the built-in text, graphics and counters to the clip together. Audio timing stays unchanged.')));
  }
  const motion = p.typeMotion;
  const style = choice('Text style',textStyles,motion?.style || 'original',style=>{
    if (style==='original') delete p.typeMotion;
    else p.typeMotion={unit:'word',gap:.075,duration:.44,amount:1,exit:true,...motion,style};
  });
  panels.push(section('Text motion',style,...(motion ? [
    choice('Animate by',[['letter','Letter'],['word','Word'],['line','Line']],motion.unit,v=>motion.unit=v),
    control(live,motion,'gap','Stagger',0,400,5,'ms',1000),
    control(live,motion,'duration','Move time',.05,2,.01,'s'),
    motion.style!=='fade' && control(live,motion,'amount','Distance',0,180,1,'%',100),
    toggle({label:'Reverse order',value:motion.reverse,onChange:v=>edit(()=>motion.reverse=v)}),
    toggle({label:'Stagger exit',value:motion.exit,onChange:v=>edit(()=>motion.exit=v)}),
    h('div.hint','Long text fits the available time. Choose Template animation to restore the original timing.'),
  ] : [])));
  return panels;
}

// Multi-selection never moves clips or rewrites their media, audio or text.
export function coordinatedControls(selection) {
  const clips = selection.filter(c=>c.anim && !c.caption && !trackById(c.trackId)?.locked);
  if (clips.length<2) return [];
  const entrance = select({options:[['fade','Fade'],['slide-up','Slide up'],['slide-right','Slide from left'],['zoom-in','Zoom in'],['pop','Pop']],value:'fade',onChange:()=>{}});
  const order = select({options:[['forward','Selection order'],['back','Reverse order'],['sync','Together']],value:'forward',onChange:()=>{}});
  const exit = select({options:[['keep','Keep current exits'],['mirror','Reverse sequence'],['sync','Exit together']],value:'keep',onChange:()=>{}});
  let gap=.12, duration=.6;
  const field=(label,input)=>{
    input.setAttribute('aria-label',label);
    return h('div.row',h('label',label),input);
  };
  const apply = () => edit(()=>{
    const ordered = order.value==='back' ? [...clips].reverse() : clips;
    ordered.forEach((clip,i)=>{
      const delay = order.value==='sync' ? 0 : i*gap;
      const a=clip.anim;
      Object.assign(a,{in:entrance.value,inCurve:'smooth',inDur:duration,inDelay:delay,fitTiming:true});
      if (exit.value!=='keep') Object.assign(a,{out:entrance.value,outCurve:'smooth',outDur:duration,outDelay:exit.value==='mirror'?delay:0});
    });
  });
  return [section('Coordinate motion',h('div.hint','Apply to '+clips.length+' unlocked visual layers. Timing is relative to each clip.'),
    field('Entrance',entrance),field('Order',order),field('Exit',exit),
    slider({label:'Stagger',min:0,max:600,step:10,value:120,unit:'ms',onInput:v=>gap=v/1000}),
    slider({label:'Duration',min:.05,max:3,step:.05,value:.6,unit:'s',onInput:v=>duration=v}),
    h('button.btn.small',{onclick:apply},'Apply motion to selection'))];
}
