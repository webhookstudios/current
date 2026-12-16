import { h } from '../util.js';
import { edit } from '../state.js';
import { slider, select, toggle, toast } from './widgets.js';
import { artwork, drawArtwork } from '../templates/vector-art.js';

export function vectorImport(insert) {
  const input=h('input',{type:'file',accept:'.svg,.json',hidden:true});
  input.onchange=async()=>{
    const file=input.files[0];
    if(!file) return;
    try {
      if(file.size>1024*1024) throw Error('Choose an SVG or Lottie JSON up to 1 MB.');
      const source=await file.text();
      const art=artwork(source);
      const ctx=document.createElement('canvas').getContext('2d');
      for(const t of [0,.5,.99]) {
        const d=art.duration||4;
        drawArtwork(ctx,{W:100,H:100,u:100/1080,d,t:t*d,params:{},colors:[]},source);
      }
      await insert({kind:'artwork',name:file.name,source,duration:art.duration||4});
    } catch(e) { toast('Cannot import artwork. '+e.message,'err'); }
    finally {input.value='';}
  };
  return h('button.import-tile',{type:'button',onclick:e=>{if(e.target!==input) input.click();}},
    'Import vector',h('span.hint','SVG or Lottie JSON'),input);
}

export function artControls(tpl,p,live,duration) {
  let art;
  try {art=artwork(tpl.source||p.artwork);}
  catch(e) {return [h('div.hint',e.message)];}
  const reveal=p.reveal||(art.duration?'none':'cascade');
  const controls=[
    select({label:'Reveal',options:[['none','None'],['cascade','By layer'],['wipe','Wipe']],value:reveal,onChange:v=>edit(()=>p.reveal=v)}),
    toggle({label:'Reverse',value:p.reverse,onChange:v=>edit(()=>p.reverse=v)}),
    toggle({label:'One colour',value:p.tint,onChange:v=>edit(()=>p.tint=v)}),
  ];
  if(reveal!=='none') controls.push(slider({label:'Reveal time',min:.05,max:Math.max(.05,duration*.8),step:.05,
    value:p.drawTime??1,unit:'s',...live(v=>p.drawTime=v)}));
  if(art.duration) controls.push(
    slider({label:'Speed',min:10,max:400,step:5,value:(p.rate??1)*100,unit:'%',reset:100,...live(v=>p.rate=v/100)}),
    toggle({label:'Loop',value:p.loop??!!tpl.source,onChange:v=>edit(()=>p.loop=v)}));
  const list=h('details',h('summary','Layers ('+art.parts.length+')'));
  art.parts.forEach((part,i)=>{
    const visible=h('input',{type:'checkbox',checked:!p.hidden?.includes(i),'aria-label':'Show '+part.name,
      onchange:()=>edit(()=>{p.hidden=visible.checked?p.hidden.filter(n=>n!==i):[...(p.hidden||[]),i];})});
    const ink=h('input',{type:'color',value:p.inks?.[i]||'#ffffff',disabled:!!p.tint,'aria-label':'Recolor '+part.name,
      onchange:()=>edit(()=>{p.inks={...p.inks,[i]:ink.value};})});
    list.append(h('div.row',visible,h('span.grow',part.name),ink));
  });
  list.append(h('button.btn.small',{onclick:()=>edit(()=>{delete p.inks;delete p.hidden;delete p.tint;})},'Restore layers'));
  return [...controls,list];
}
