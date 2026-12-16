import { growRect, piece, roundRect } from './textfx.js';
import { ease } from '../util.js';

const families = {
  soundings: [soundings, ['The shallows','CHAPTER 02'], ['Low tide','06:24 AM'],
    ['Nora Bell','FIELD PRODUCER','Finn Reid','SOUND RECORDIST'], ['Beyond the reef','NEXT EPISODE']],
  ledger: [ledger, ['Demand forecast','SECTION 02'], ['18% growth','YEAR OVER YEAR'],
    ['Elliot Kim','RESEARCH','Mina Shah','DATA ANALYSIS'], ['Questions?','research@example.com']],
  nocturne: [nocturne, ['Night Crossing','ACT II'], ['East Station','11:47 PM'],
    ['Lena Park','DIRECTED BY','Leon Vale','CINEMATOGRAPHY'], ['The End','AN AFTER HOURS FILM']],
  overprint: [overprint, ['IN THE STUDIO','Take two'], ['WET INK','Layer 03'],
    ['MIRA WELLS','Printmaker','JO LEE','Art direction'], ['THAT’S A WRAP','See you next week']],
  matinee: [matinee, ['Double Feature','REEL TWO'], ['Encore!','BY REQUEST'],
    ['Penny Lane','HOST','Jules Hall','PRODUCER'], ['The End!','THANKS FOR COMING']],
};

export function signatureCards(id) {
  const [draw,chapter,note,credits,outro] = families[id];
  return [
    ['chapter','Chapter Cards','Chapter',chapter,draw],
    ['callout','Callouts','Callout',note,draw],
    ['credit','End Credits','Credits',credits,draw],
    ['outro','Outros','Outro',outro,draw],
  ];
}

// Two editable role/name pairs. Delay each name until its role is visible.
function byline({text,u,font},x,y,width,{align='center',name,label,size=92,style={}}) {
  for (let i=0;i<2;i++) {
    const dy=y+(i-.5)*242*u, delay=.15+.29*i;
    text(i*2+1,x,dy-70*u,45,width,{color:label,align,spacing:.1,anim:'fade',delay,...style});
    text(i*2,x,dy+37*u,size,width,{color:name,font,align,delay:delay+.11});
  }
}

function disc(g,x,y,r,ink) {
  g.fillStyle=ink; g.beginPath(); g.arc(x,y,r,0,Math.PI*2); g.fill();
}

// A chart leader grows out from its anchor. Kept separate from the label so
// editors can move it over the point of interest with the existing handles.
function leader(ctx,x,y,len,u,color,k) {
  piece(ctx,{x:x-len,y,w:len,h:138*u},g=>{
    g.globalAlpha=k;
    g.lineWidth=5*u; g.strokeStyle=color; g.lineCap='round';
    g.beginPath(); g.moveTo(x-len,y+138*u);
    g.lineTo(x-len+len*.56*k,y+138*u*(1-k));
    g.lineTo(x-len+len*k,y+138*u*(1-k)); g.stroke();
    disc(g,x-len,y+138*u,15*u,color);
  });
}

function soundings(S) {
  const {ctx,W,H,u,c,text,enter,kind}=S;
  const k=enter(), mid=H/2;
  if (kind==='callout') {
    const x=W*.45,y=H*.39,w=Math.min(W*.49,590*u);
    leader(ctx,x,y,Math.min(W*.32,364*u),u,c[1],enter(0,.38));
    growRect(ctx,x,y-112*u,w,224*u,enter(.16),'l',c[2],0,.94);
    text(0,x+39*u,y-31*u,88,w-78*u,{align:'left',delay:.32});
    text(1,x+39*u,y+58*u,43,w-78*u,{align:'left',spacing:.11,delay:.41});
    return;
  }
  const credit=kind==='credit', end=kind==='outro';
  const w=end ? W : Math.min(W,1130*u), x=Math.min(W*.09,w*.14);
  growRect(ctx,0,0,w,H,k,'l',c[2],0,credit ? .97:.89);
  const base=mid+(credit ? 323 : 211)*u;
  piece(ctx,{x:0,y:base-80*u,w,h:170*u},g=>{
    g.beginPath(); g.rect(0,base-90*u,w*enter(.12,.89),190*u); g.clip();
    for(let j=0;j<4;j++){
      g.strokeStyle=c[1]; g.lineWidth=(j===0?5:2)*u; g.globalAlpha=.95-j*.19;
      g.beginPath();
      for(let i=0;i<=140;i++){
        const p=i/140;
        const depth=34*Math.sin(p*10+j*.24)+19*Math.cos(p*17)+j*21;
        g.lineTo(p*w,base+depth*u);
      }
      g.stroke();
    }
  });
  if(credit) return byline(S,x,mid-40*u,w-2*x,{align:'left',name:c[0],label:c[1]});
  const anchor=end?W/2:x, align=end?'center':'left';
  text(1,anchor,mid-153*u,46,w-2*x,{align,spacing:.17,anim:'fade',delay:.2});
  text(0,anchor,mid+5*u,end?158:129,w-2*x,{align,weight:800,delay:.34});
}

// Report pages use the blue binding as an index, with a compact statistic
// card over footage and a full-width closing slide for contact information.
function ledger(S) {
  const {ctx,W,H,u,c,text,enter,kind}=S;
  const note=kind==='callout', credit=kind==='credit', end=kind==='outro';
  const w=Math.min(W*.86,(note?770:1390)*u),h=(note?290:credit?650:542)*u;
  const x=note?W*.07:(W-w)/2, y=(note?H*.36:H/2)-h/2;
  const pad=(note?56:87)*u, width=w-2*pad, k=enter();
  if(end) growRect(ctx,0,0,W,H,k,'u',c[3]);
  growRect(ctx,x,y,w,h,k,'l',end?c[3]:c[2]);
  growRect(ctx,x,y,19*u,h,enter(.08),'d',end?c[2]:c[3]);
  if(credit) {
    growRect(ctx,x+pad,y+h/2,width,3*u,enter(.25),'l',c[3]);
    return byline(S,x+pad,y+h/2,width,{align:'left',name:c[0],label:c[3]});
  }
  if(note) {
    text(0,x+pad,y+99*u,108,width,{align:'left',weight:700});
    text(1,x+pad,y+202*u,42,width,{align:'left',color:c[3],spacing:.1});
    growRect(ctx,x+pad,y+h-39*u,width,9*u,enter(.2,.84),'l',c[3]);
    return;
  }
  if(end) {
    text(0,x+pad,y+h*.34,180,width,{color:c[1],align:'left'});
    text(1,x+pad,y+h*.75,66,width,{align:'left',weight:400,anim:'fade'});
    return;
  }
  const tab=Math.min(550*u,w*.65);
  growRect(ctx,x,y,tab,123*u,enter(.1),'l',c[3]);
  text(1,x+tab/2,y+62*u,52,tab-70*u,{spacing:.1});
  text(0,x+pad,y+308*u,138,width,{align:'left',delay:.29});
  for(let i=0;i<5;i++) growRect(ctx,x+pad+i*width/5,y+h-69*u,width*.18,12*u,enter(.24+i*.08),'l',c[3],0,1-i*.17);
}

// Lunar phases are cut out with arcs rather than a background-colored disc,
// so the footage remains visible through the unlit part of the moon.
function phases(ctx,x,y,r,n,color,enter) {
  piece(ctx,{x:x-r*n*2,y:y-r,w:r*n*4,h:2*r},g=>{
    g.fillStyle=color;
    for(let i=0;i<n;i++){
      const phase=i-(n-1)/2;
      g.save(); g.translate(x+phase*r*4,y);
      g.globalAlpha=enter(.07*Math.abs(phase),.72);
      g.scale(phase<0?-1:1,1);
      g.beginPath(); g.arc(0,0,r,-Math.PI/2,Math.PI/2);
      const control=r*1.33*(Math.abs(phase)*1.64/Math.max(1,(n-1)/2)-1);
      g.bezierCurveTo(control,r,control,-r,0,-r); g.fill(); g.restore();
    }
  });
}

function nocturne(S) {
  const {ctx,W,H,u,c,text,enter,kind}=S;
  const x=W/2,y=H/2,w=W*.84,k=enter(0,1);
  if(kind==='callout'){
    const left=W*.075,width=Math.min(W*.84,900*u),cy=H*.7;
    growRect(ctx,left,cy-140*u,width,280*u,k,'l',c[2],0,.88);
    phases(ctx,left+100*u,cy,35*u,1,c[1],enter);
    text(0,left+190*u,cy-40*u,93,width-230*u,{align:'left',weight:400,anim:'fade'});
    text(1,left+190*u,cy+63*u,44,width-230*u,{align:'left',spacing:.16});
    return;
  }
  const credit=kind==='credit', end=kind==='outro';
  growRect(ctx,0,0,W,H,1,'l',c[2],0,k*(end ? .97:.73));
  phases(ctx,x,y-(credit?339:end?221:239)*u,(end?26:34)*u,end?7:5,c[1],enter);
  if(credit) return byline(S,x,y+20*u,w,{name:c[0],label:c[1],size:99});
  text(0,x,y,end?216:164,w,{anim:'track',weight:400,spacing:.018,delay:.3});
  text(1,x,y+184*u,48,w,{anim:'fade',spacing:.22,delay:.55});
}

// Two passes of ink on a torn sheet. Edge noise is spatial only.
function overprint(S) {
  const {ctx,W,H,u,c,text,enter,kind}=S;
  const note=kind==='callout', credit=kind==='credit', end=kind==='outro';
  const w=Math.min(W*.84,(note?760:1390)*u), h=(credit?640:note?232:375)*u;
  const x=note?W*.095:(W-w)/2, y=H*(note ? .39:.5);
  const k=enter(0,.48);
  if(end) growRect(ctx,0,0,W,H,k,'d',c[0]);
  piece(ctx,{x,y:y-h/2,w,h},g=>{
    g.beginPath(); g.rect(x-30*u,y-h,(w+60*u)*k,2*h); g.clip();
    g.translate(x+w/2,y);
    for(const back of [true,false]){
      g.save();
      g.rotate(back ? .047:-.024);
      g.fillStyle=back?c[3]:c[2];
      g.beginPath();
      for(const sign of [-1,1]) for(let j=0;j<=120;j++){
        const i=sign>0?120-j:j;
        g.lineTo((i/120-.5)*w,sign*h/2+u*(6*Math.sin(33*i)+4*Math.cos(i*135)));
      }
      g.closePath(); g.fill(); g.restore();
    }
    // Screen dots fade down the right margin.
    for(let i=0;i<6;i++) for(let j=0;j<8;j++){
      disc(g,w/2-(16+14*i)*u,-h/2+(13+14*j)*u,Math.max(0,6-.55*(i+j))*u,c[0]);
    }
  });
  if(credit) return byline(S,x+w/2,y,w*.77,{name:c[0],label:c[0],size:105,
    style:{font:'Caveat',spacing:0,size:65}});
  const tag=Math.min(w*.76,(note?360:734)*u), tx=note?x+w-tag:x;
  const ty=y+(end||note?1:-1)*h*.5;
  growRect(ctx,tx,ty-64*u,tag,128*u,enter(.22,.36),note?'r':'l',c[3]);
  text(0,x+w/2,y,note?146:219,w*.8,{weight:400,anim:'mask',delay:.16});
  text(1,tx+tag/2,ty,87,tag*.9,{font:'Caveat',anim:'fade',delay:.38});
}

// The marquee expands from its center. Bulbs switch on in pairs and settle
// rather than blinking behind the text during the reading interval.
function matinee(S) {
  const {ctx,W,H,u,c,text,enter,kind}=S;
  const note=kind==='callout', credit=kind==='credit', end=kind==='outro';
  const w=Math.min(W*.83,(note?708:1370)*u),h=(credit?710:note?315:470)*u;
  const x=note?W*.09+w/2:W/2,y=H*(note ? .39:.5);
  const k=enter(0,.57,ease.outBack);
  if(end) growRect(ctx,0,0,W,H,1,'c',c[4],0,enter()*.91);
  piece(ctx,{x:x-w/2,y:y-h/2,w,h},g=>{
    g.translate(x,y); g.scale(k,k);
    for(const [inset,ink] of [[0,c[4]],[12,c[3]],[23,c[2]],[58,c[4]]]){
      const d=inset*u;
      roundRect(g,-w/2+d,-h/2+d,w-2*d,h-2*d,Math.max(12*u,75*u-d));
      g.fillStyle=ink; g.fill();
    }
    const n=Math.floor((w-160*u)/(51*u));
    for(const side of [-1,1]) {
      for(let j=0;j<=n;j++){
        const p=j/n-.5;
        disc(g,p*(w-160*u),side*(h/2-40*u),10*u,Math.abs(p)*2<=enter(.15,.95)?c[0]:c[4]);
      }
      for(let j=-1;j<=1;j++) disc(g,side*(w/2-40*u),j*52*u,10*u,c[3]);
    }
  });
  if(credit) return byline(S,x,y,w-190*u,{name:c[0],label:c[3],size:107});
  const tag=Math.min(w*.76,(note?468:740)*u);
  const ty=y+(end||note?1:-1)*h*.5;
  growRect(ctx,x-tag/2,ty-60*u,tag,120*u,enter(.22,.46),'c',c[3],18*u);
  text(1,x,ty,54,tag*.88,{weight:900,spacing:.09,anim:'fade',delay:.39});
  text(0,x,y,note?137:201,w-199*u,{weight:400,anim:'zoom',shadow:{color:c[2],y:8,blur:0}});
}
