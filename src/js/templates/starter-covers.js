import { animText, growRect, inout, piece } from './textfx.js';
import { drawScenePhoto } from './photo-scenes.js';

function text(ctx,S,index,x,y,size,color,width,options={}) {
  animText(ctx,S,S.texts[index],x,y,{ size,color,maxWidth:width/S.W,weight:700,
    anim:'mask',delay:.2+index*.12,stagger:0,inDur:.5,outDur:.25,...options });
}

function photo(ctx,S,index,id,x,y,w,h,tilt=0) {
  const {u} = S;
  const alpha = inout(S,.04+index*.08,.5,.28);
  piece(ctx,{x,y,w,h},c=>{
    if (!alpha) return;
    c.globalAlpha *= alpha;
    c.translate(x+w/2,y+h/2+(1-alpha)*24*u);
    c.rotate(tilt);
    c.fillStyle = '#f8f3eb';
    c.fillRect(-w/2-7*u,-h/2-7*u,w+14*u,h+14*u);
    drawScenePhoto(c,id,-w/2,-h/2,w,h,1,S.photos?.[index], S.params?.photoCrops?.[index]);
  },'image');
}

function journal(ctx,S) {
  const {W,H,u,colors}=S, tall=W<H;
  photo(ctx,S,0,'venice',tall ? W*.095 : W*.54,H*.12,tall ? W*.81 : W*.39,H*(tall?.43:.76));
  const x=W*.085, w=W*(tall?.83:.43);
  const y=H*(tall?.71:.47);
  text(ctx,S,2,x,y-228*u,35,colors[1],w,{align:'left',spacing:.09,delay:.16});
  text(ctx,S,0,x,y,146,colors[0],w,{align:'left',weight:650});
  growRect(ctx,x,y+174*u,120*u,5*u,inout(S,.35,.45,.28),'l',colors[1]);
  text(ctx,S,1,x,y+248*u,52,colors[0],w,{align:'left',weight:500});
}

function product(ctx,S) {
  const {W,H,u,colors}=S, tall=W<H;
  const x=W*.07, tw=W*(tall?.85:.42), y=H*(tall?.7:.47);
  photo(ctx,S,0,'starter-headset',tall?W*.12:W*.54,H*(tall?.14:.275),W*(tall?.76:.39),H*(tall?.37:.45));
  text(ctx,S,2,x,y-180*u,31,colors[1],tw,{align:'left',spacing:.12,delay:.14});
  text(ctx,S,0,x,y,124,colors[0],tw,{align:'left',weight:800});
  text(ctx,S,1,x,y+191*u,51,colors[0],tw,{align:'left',weight:550});
  growRect(ctx,x,y+268*u,124*u,8*u,inout(S,.43,.4,.28),'l',colors[1]);
}

function birthday(ctx,S) {
  const {W,H,u,colors}=S, tall=W<H;
  const x=W*(tall?.5:.312), y=H*(tall?.72:.48);
  photo(ctx,S,0,'starter-balloons',W*(tall?.17:.60),H*(tall?.12:.24),W*(tall?.66:.33),H*(tall?.4:.53),.095);
  const w=W*(tall?.85:.45);
  text(ctx,S,2,x,y-224*u,38,colors[1],w,{spacing:.09,delay:.14});
  text(ctx,S,0,x,y,156,colors[0],w,{weight:650});
  text(ctx,S,1,x,y+193*u,53,colors[1],w,{weight:550});
  growRect(ctx,x-37*u,y+250*u,74*u,7*u,inout(S,.48,.36,.26),'c',colors[2]);
}

function reel(ctx,S) {
  const {W,H,u,colors}=S, tall=W<H;
  const pw=W*(tall?.83:.56), px=W-pw-W*.083;
  photo(ctx,S,0,'starter-paint',px,H*.18,pw,H*(tall?.39:.64));
  const x=W*.085, y=H*(tall?.73:.47), w=W*(tall?.83:.31);
  text(ctx,S,2,x,H*.095,38,colors[1],W*.83,{align:'left',spacing:.09,delay:.14});
  text(ctx,S,0,x,y,168,colors[0],w,{align:'left',weight:800});
  text(ctx,S,1,x,H*(tall?.889:.79),55,colors[0],w,{align:'left',weight:550});
  growRect(ctx,x,H*.937,85*u,7*u,inout(S,.38,.4,.28),'l',colors[1]);
}

function yearbook(ctx,S) {
  const {W,H,u,colors}=S, tall=W<H;
  const x=W*.074, gap=W*.022;
  const photos=['dusk','venice','shore'], w=(W-2*x-2*gap)/3;
  for (const [i,id] of photos.entries()) photo(ctx,S,i,id,x+i*(w+gap),H*.54,w,H*(tall?.19:.25));
  text(ctx,S,2,x,H*.12,35,colors[1],W*.85,{align:'left',spacing:.11,delay:.13});
  text(ctx,S,0,x,H*.33,254,colors[0],W*.85,{align:'left',weight:650});
  text(ctx,S,1,x,H*.903,56,colors[0],W*.85,{align:'left',weight:550});
}

export const STARTER_COVERS = [
  ['weekend','Weekend Journal','Playfair Display',['#292822','#a4412f'],journal],
  ['launch','Product Launch','Space Grotesk',['#fafcf6','#ccf46e'],product],
  ['birthday','Birthday Photo Album','Playfair Display',['#3f1834','#853352','#bd4685'],birthday],
  ['reel','Process Reel','Oswald',['#fff9e8','#ff895d'],reel],
  ['yearbook','Yearbook','Playfair Display',['#fcf0df','#e5b77e'],yearbook],
].map(([id,name,font,colors,draw])=>({
  id:'starter-cover-'+id, name, font, colors, texts:[], cat:'Sequences', seq:true, dur:4,
  draw(ctx,S) { draw(ctx,{ ...S, font:S.font || font }); },
}));
