import { animText, inout, piece, roundRect } from './textfx.js';
import { clamp, ease, hash } from '../util.js';

const ink = '#151923';
const white = '#ffffff';

function layout(S, y = .68, width = 1050, height = 226) {
  const w = Math.min(S.W*.88,width*S.u);
  return { x:(S.W-w)/2, y:S.H*y-height*S.u/2, w, h:height*S.u };
}

function panel(ctx,S,box,color,paint,delay=0) {
  const {x,y,w,h}=box;
  const k=inout(S,delay,.46,.35,ease.outCubic);
  piece(ctx,box,c=>{
    if (k<=0) return;
    c.globalAlpha *= k;
    c.translate(0,(1-k)*24*S.u);
    c.fillStyle=color;
    roundRect(c,x,y,w,h,22*S.u);
    c.fill();
    paint?.(c);
  });
}

function type(ctx,S,text,x,y,size,options={}) {
  animText(ctx,S,text,x,y,{
    font:S.font,weight:750,size,color:S.colors[1],maxWidth:.78,anim:'mask',stagger:0,
    delay:.16,inDur:.43,outDur:.28,...options,
  });
}

function badge(ctx,S,x,y,r,color,draw) {
  const box={x:x-r,y:y-r,w:r*2,h:r*2};
  piece(ctx,box,c=>{
    const k=inout(S,.03,.45,.3,ease.outBack);
    if (k<=0) return;
    c.translate(x,y); c.scale(k,k);
    c.fillStyle=color;
    c.beginPath(); c.arc(0,0,r,0,Math.PI*2); c.fill();
    if (draw) {
      c.strokeStyle=S.colors[0]; c.fillStyle=S.colors[0]; c.lineWidth=4*S.u;
      c.lineCap='round'; c.lineJoin='round'; draw(c,r);
    }
  });
}

function socialText(ctx,S,box,{inset=42,right=36,hero=80,tag=35}={}) {
  const {x,y,w,h}=box, u=S.u;
  const left=x+inset*u, maxWidth=(w-(inset+right)*u)/S.W;
  type(ctx,S,S.texts[0],left,y+h*.63,hero,{align:'left',maxWidth});
  type(ctx,S,S.texts[1],left,y+h*.26,tag,{align:'left',color:S.colors[2],maxWidth,delay:.1});
}

function linkCard(ctx,S) {
  const box=layout(S,.73,860,166), { x,y,w,h }=box, u=S.u;
  panel(ctx,S,box,S.colors[0]);
  socialText(ctx,S,box,{right:130,hero:57,tag:29});
  badge(ctx,S,x+w-73*u,y+h/2,38*u,S.colors[2],(c,r)=>{
    c.beginPath(); c.moveTo(-r*.34,r*.36); c.lineTo(r*.36,-r*.36);
    c.lineTo(r*.36,r*.11); c.moveTo(r*.36,-r*.36); c.lineTo(-r*.11,-r*.36); c.stroke();
  });
}

function saveCard(ctx,S) {
  const box=layout(S,.74,940,160), {x,y,w,h}=box, u=S.u;
  panel(ctx,S,box,S.colors[0]);
  badge(ctx,S,x+81*u,y+h/2,41*u,S.colors[2],(c,r)=>{
    c.beginPath(); c.moveTo(-r*.29,-r*.45); c.lineTo(r*.29,-r*.45); c.lineTo(r*.29,r*.45);
    c.lineTo(0,r*.18); c.lineTo(-r*.29,r*.45); c.closePath(); c.stroke();
  });
  socialText(ctx,S,box,{inset:148,hero:66,tag:28});
}

function pinnedCard(ctx,S) {
  const box=layout(S,.7,1140,224), {x,y,w,h}=box, u=S.u;
  panel(ctx,S,box,S.colors[0]);
  const badgeBox={x:x+30*u,y:y-29*u,w:260*u,h:57*u};
  panel(ctx,S,badgeBox,S.colors[2]);
  type(ctx,S,S.texts[1],badgeBox.x+badgeBox.w/2,y,32,{color:S.colors[0],maxWidth:badgeBox.w*.85/S.W});
  type(ctx,S,S.texts[0],x+38*u,y+h*.57,67,{align:'left',maxWidth:w*.9/S.W});
}

function voteCard(ctx,S) {
  const box=layout(S,.61,1110,308), {x,y,w,h}=box, u=S.u, gap=18*u;
  panel(ctx,S,box,S.colors[0]);
  type(ctx,S,S.texts[0],x+w/2,y+h*.26,68,{maxWidth:w*.86/S.W});
  for (let i=0;i<2;i++) {
    const bw=(w-gap*3)/2, part={x:x+gap+i*(bw+gap),y:y+h*.54,w:bw,h:h*.33};
    const color=i?S.colors[1]:S.colors[2];
    panel(ctx,S,part,color,null,.19+i*.08);
    type(ctx,S,S.texts[i+1],part.x+bw/2,part.y+part.h/2,48,{color:S.colors[0],maxWidth:bw*.83/S.W,delay:.29+i*.08});
  }
}

function postCard(ctx,S) {
  const box=layout(S,.7,970,190), {x,y,w,h}=box;
  panel(ctx,S,box,S.colors[0],c=>{
    c.fillStyle=S.colors[2]; c.fillRect(x+20*S.u,y+h*.16,8*S.u,h*.68);
  });
  socialText(ctx,S,box,{inset:52,hero:70,tag:29});
}

function collabCard(ctx,S) {
  const box=layout(S,.74,1050,164), {x,y,w,h}=box, u=S.u;
  panel(ctx,S,box,S.colors[0]);
  type(ctx,S,S.texts[0],x+w/2,y+h*.24,30,{color:S.colors[2],maxWidth:w*.85/S.W});
  for (let i=0;i<2;i++) {
    type(ctx,S,S.texts[i+1],x+w*(i?.75:.25),y+h*.64,52,{maxWidth:w*.42/S.W,delay:.22+i*.12});
  }
  badge(ctx,S,x+w/2,y+h*.65,22*u,S.colors[2],(c,r)=>{
    c.beginPath(); c.moveTo(-r*.38,0); c.lineTo(r*.38,0); c.moveTo(0,-r*.38); c.lineTo(0,r*.38); c.stroke();
  });
}

function liveCard(ctx,S) {
  const box=layout(S,.72,1040,190), {x,y,w,h}=box;
  panel(ctx,S,box,S.colors[0]);
  badge(ctx,S,x+56*S.u,y+h*.26,12*S.u,S.colors[2]);
  socialText(ctx,S,box,{inset:91,hero:66,tag:31});
}

function promptCard(ctx,S) {
  const box=layout(S,.69,1050,208), {x,y,w,h}=box, u=S.u;
  panel(ctx,S,box,S.colors[0]);
  piece(ctx,{x:x+w*.65,y:y+h,w:50*u,h:43*u},c=>{
    const k=inout(S,.12,.4,.3);
    c.globalAlpha *= k; c.fillStyle=S.colors[0];
    c.beginPath(); c.moveTo(x+w*.65,y+h-2*u); c.lineTo(x+w*.65+50*u,y+h-2*u);
    c.lineTo(x+w*.65+28*u,y+h+43*u); c.closePath(); c.fill();
  });
  socialText(ctx,S,box,{hero:67,tag:31});
}

function milestoneCard(ctx,S) {
  const box=layout(S,.63,850,276), {x,y,w,h}=box;
  panel(ctx,S,box,S.colors[0]);
  const raw=String(S.texts[0] ?? '');
  const number=/^\d[\d,]*$/.test(raw.trim()) ? Number(raw.replaceAll(',','')) : NaN;
  const progress=ease.outCubic(clamp((S.t-.22)/Math.min(1.45,S.d*.5)));
  const value=Number.isSafeInteger(number) ? Math.round(number*progress).toLocaleString('en-US') : raw;
  type(ctx,S,value,x+w/2,y+h*.44,142,{color:S.colors[2],maxWidth:w*.86/S.W,delay:.09});
  type(ctx,S,S.texts[1],x+w/2,y+h*.79,48,{maxWidth:w*.86/S.W,delay:.32});
}

function sendCard(ctx,S) {
  const box=layout(S,.72,1000,174), {x,y,w,h}=box, u=S.u;
  panel(ctx,S,box,S.colors[0]);
  badge(ctx,S,x+87*u,y+h/2,43*u,S.colors[2],(c,r)=>{
    c.beginPath(); c.moveTo(-r*.48,-r*.13); c.lineTo(r*.55,-r*.41); c.lineTo(r*.25,r*.5);
    c.lineTo(-r*.02,r*.13); c.closePath(); c.moveTo(-r*.02,r*.13); c.lineTo(r*.55,-r*.41); c.stroke();
  });
  socialText(ctx,S,box,{inset:153,hero:64,tag:29});
}

function playfulText(ctx,S,box,size=124) {
  const {x,y,w,h}=box;
  type(ctx,S,S.texts[0],x+w/2,y+h*.43,size,{maxWidth:w*.79/S.W,anim:'pop',inDur:.58});
  type(ctx,S,S.texts[1],x+w/2,y+h*.77,38,{maxWidth:w*.78/S.W,delay:.47});
}

function ticket(ctx,S) {
  const box=layout(S,.56,1040,282), {x,y,w,h}=box, u=S.u;
  piece(ctx,box,c=>{
    const k=inout(S,.04,.52,.36,ease.outBack);
    if (k<=0) return;
    c.translate(x+w/2,y+h/2); c.rotate(-.065); c.scale(k,k); c.translate(-w/2,-h/2);
    c.fillStyle=S.colors[0]; roundRect(c,0,0,w,h,17*u); c.fill();
    c.globalCompositeOperation='destination-out';
    for (const side of [0,w]) { c.beginPath(); c.arc(side,h/2,25*u,0,Math.PI*2); c.fill(); }
    c.globalCompositeOperation='source-over';
    c.strokeStyle=S.colors[2]; c.lineWidth=3*u; c.setLineDash([7*u,8*u]);
    c.strokeRect(33*u,22*u,w-66*u,h-44*u);
  });
  playfulText(ctx,S,box);
}

function sticker(ctx,S) {
  const box=layout(S,.53,1040,286), {x,y,w,h}=box, u=S.u;
  piece(ctx,box,c=>{
    const k=inout(S,.04,.59,.35,ease.outBack);
    if (k<=0) return;
    c.translate(x+w/2,y+h/2); c.scale(k,k);
    for (const [offset,color,angle] of [[20,S.colors[2],.12],[0,S.colors[0],-.08]]) {
      c.save(); c.translate(offset*u,0); c.rotate(angle);
      c.fillStyle=color; c.strokeStyle=white; c.lineWidth=10*u;
      roundRect(c,-w/2,-h/2,w,h,55*u); c.fill(); c.stroke(); c.restore();
    }
  });
  playfulText(ctx,S,box,118);
}

function speech(ctx,S) {
  const box=layout(S,.53,980,276), {x,y,w,h}=box, u=S.u;
  panel(ctx,S,box,S.colors[0],c=>{
    c.beginPath(); c.moveTo(x+w*.2,y+h-3*u); c.lineTo(x+w*.34,y+h-3*u);
    c.lineTo(x+w*.195,y+h+65*u); c.closePath(); c.fill();
    c.strokeStyle=S.colors[2]; c.lineWidth=6*u;
    roundRect(c,x+11*u,y+11*u,w-22*u,h-22*u,16*u); c.stroke();
  });
  playfulText(ctx,S,box);
}

function prize(ctx,S) {
  const box=layout(S,.52,1010,268), {x,y,w,h}=box;
  const u=S.u;
  badge(ctx,S,x+w/2,y-52*u,63*u,S.colors[2],(c,r)=>{
    c.beginPath();
    for(let i=0;i<10;i++){
      const a=(i*.2-.5)*Math.PI, d=i%2?r*.28:r*.63;
      c.lineTo(Math.cos(a)*d,Math.sin(a)*d);
    }
    c.closePath(); c.fill();
  });
  panel(ctx,S,box,S.colors[0],c=>{
    c.fillStyle=S.colors[2];
    c.fillRect(x,y+h*.81,w,h*.08);
  });
  const textBox={...box,h:h*.89};
  playfulText(ctx,S,textBox,120);
}

function paper(ctx,S) {
  const box=layout(S,.55,880,300), {x,y,w,h}=box, u=S.u;
  panel(ctx,S,box,S.colors[0],c=>{
    c.strokeStyle=S.colors[2]; c.globalAlpha *= .25; c.lineWidth=2*u;
    for (let i=1;i<=5;i++) {
      c.beginPath(); c.moveTo(x+18*u,y+h*i/6); c.lineTo(x+w-18*u,y+h*i/6); c.stroke();
    }
  });
  const tape={x:x+w/2-106*u,y:y-30*u,w:212*u,h:62*u};
  panel(ctx,S,tape,S.colors[2],null,.15);
  playfulText(ctx,S,box,110);
}

function confetti(ctx,S) {
  const box=layout(S,.55,1020,280), {x,y,w,h}=box, u=S.u;
  piece(ctx,{x:x-40*u,y:y-82*u,w:w+80*u,h:h+164*u},c=>{
    const k=ease.outCubic(clamp((S.t-.1)/.85)), opacity=inout(S,.1,.25,.46);
    c.globalAlpha *= opacity;
    for (let i=0;i<30;i++) {
      const a=hash(i*8.1)*Math.PI*2, r=.57+hash(i+300)*.14;
      c.save(); c.translate(x+w/2+Math.cos(a)*w*r*k,y+h/2+Math.sin(a)*h*r*k*1.28);
      c.rotate(a+k); c.fillStyle=i%3?S.colors[2]:S.colors[0];
      c.fillRect(-5*u,-4*u,10*u,19*u); c.restore();
    }
  });
  panel(ctx,S,box,S.colors[0]);
  playfulText(ctx,S,box,118);
}

const groups = {
  Social: [
    ['link-card','Link in Bio',['Find the full guide','LINK IN BIO'],['#10221d','#fff8e8','#6ce9b4'],linkCard],
    ['save-card','Save for Later',['Save this for later','QUICK TIP'],['#2a1f39','#fff2ff','#f7b4ed'],saveCard],
    ['pinned-card','Pinned Comment',['What should we try next?','PINNED COMMENT'],['#1c253e','#f6f7ff','#9bb7ff'],pinnedCard],
    ['vote-card','Quick Poll',['Which look wins?','Warm','Cool'],['#191720','#ffdbfa','#f9f07f'],voteCard],
    ['post-card','New Post',['The guide is up','JUST POSTED'],['#291d17','#fff4e6','#ffb574'],postCard],
    ['collab-card','Creator Collab',['MADE TOGETHER','@alex','@jamie'],['#1d2131','#fff8ee','#efbeff'],collabCard],
    ['live-card','Next Live',['Friday at 7 PM','NEXT LIVE'],['#2a171c','#fff5ee','#ff777d'],liveCard],
    ['prompt-card','Question for Viewers',['What do you think?','YOUR TURN'],['#0e2830','#e9fcff','#9efbf1'],promptCard],
    ['milestone-card','Follower Milestone',['10000','Thanks for being here'],['#202038','#f9f4ff','#ecff94'],milestoneCard],
    ['send-card','Send to a Friend',['Send this to a friend','PASS IT ON'],['#142939','#edfcff','#83e8fa'],sendCard],
  ],
  Playful: [
    ['ticket','Golden Ticket',['You’re invited!','ONE NIGHT ONLY'],['#ffca63','#491e1b','#97562a'],ticket,'Archivo Black'],
    ['sticker','Sticker Stack',['BIG MOOD','THE GOOD STUFF'],['#ffd5f3','#401d55','#714bce'],sticker,'Archivo Black'],
    ['speech','Comic Speech Bubble',['Surprise!','WAIT FOR IT'],['#fff074',ink,'#cf4d38'],speech,'Barlow Condensed'],
    ['prize','Prize Badge',['First place!','WELL DESERVED'],['#6835bb','#fff8f0','#ffd983'],prize,'Archivo Black'],
    ['paper','Sticky Note',['Plot twist!','A LITTLE REMINDER'],['#b8ebfc','#203b52','#f297ba'],paper,'Caveat'],
    ['confetti','Confetti Pop',['We did it!','LET’S CELEBRATE'],['#ff6f70','#2d1727','#a3f7c1'],confetti,'Archivo Black'],
  ],
};

export const SOCIAL_PLAYFUL_TITLES = Object.entries(groups).flatMap(([cat, items]) =>
  items.map(([id,name,texts,colors,draw,font='Inter']) => ({
    id:(cat==='Social'?'social-':'fun-')+id, cat, name, texts, colors, draw, font, dur:5,
  })));
