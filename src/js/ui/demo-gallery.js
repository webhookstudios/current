import { h } from '../util.js';
import { DEMOS } from '../templates/demos.js';
import { drawScenePhoto } from '../templates/photo-scenes.js';
import { drawTemplateTo } from '../engine/renderer.js';

export function demoGrid(open) {
  return h('div.tpl-grid', DEMOS.map(demo=>{
    const canvas=h('canvas',{width:480,height:270});
    const [photo,,...texts]=demo.shots[0];
    const ctx=canvas.getContext('2d');
    const title=h('canvas',{width:480,height:270});
    drawScenePhoto(ctx,photo,0,0,480,270,1.09);
    drawTemplateTo(title.getContext('2d'),{type:'title',template:'open-'+demo.id,
      params:{texts},start:0,duration:3},480,270,1.5);
    ctx.drawImage(title,0,0);
    return h('button.tpl-card.demo-card',{type:'button',onclick:()=>open(demo)},
      h('div.tpl-thumb',canvas,h('span.badge',demo.style)),
      h('div.ri',h('b',demo.name),h('small',demo.desc)));
  }));
}
