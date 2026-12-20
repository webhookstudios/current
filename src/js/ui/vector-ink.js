import { h } from '../util.js';
import { edit } from '../state.js';
import { slider, toggle } from './widgets.js';
import { vectorPath } from '../templates/vector-ink.js';

export function inkControls(tpl,p,live,duration) {
  const limit=Math.max(.05,Math.floor(duration*75)/100);
  const input=h('textarea',{rows:3,maxLength:4096,value:p.path || tpl.vector,'aria-label':'SVG path data'});
  const message=h('div.hint',{'aria-live':'polite'});
  const apply=()=>{
    const path=input.value.trim();
    if (!vectorPath(path)) {
      message.textContent='Use one continuous path starting with M. Lines and Bézier curves are supported. The current drawing is unchanged.';
      return;
    }
    if (path !== (p.path || tpl.vector)) edit(()=>{p.path=path;});
    message.textContent='Path applied.';
  };
  return [
    slider({label:'Stroke',min:2,max:56,value:p.weight ?? tpl.weight,reset:tpl.weight,...live(v=>p.weight=v)}),
    slider({label:'Draw time',min:.05,max:limit,step:.01,unit:'s',value:Math.min(limit,p.drawTime ?? 1.12),reset:Math.min(limit,1.12),...live(v=>p.drawTime=v)}),
    toggle({label:'Reverse direction',value:p.reverse,onChange:v=>edit(()=>p.reverse=v)}),
    toggle({label:'Outline',value:p.outline!==false,onChange:v=>edit(()=>p.outline=v)}),
    h('details',h('summary','Custom SVG path'),
      h('div.hint','Paste one path’s d value. Use M, L, H, V, C, S, Q, T or Z. The drawing fits automatically.'),
      input,h('div.row',h('button.btn.small',{onclick:apply},'Apply path'),
        h('button.btn.small',{onclick:()=>{input.value=tpl.vector;message.textContent='';if(p.path) edit(()=>delete p.path);}},'Reset path')),message),
  ];
}
