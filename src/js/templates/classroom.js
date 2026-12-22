import { animText, measure, piece, wrapO, kin, fo, tx } from './scenekit.js';

// Stable surface grain. Only the chalk marks animate, including during exports.
let grain;
function chalkDust() {
  if (grain) return grain;
  grain = document.createElement('canvas');
  grain.width = grain.height = 512;
  const ctx = grain.getContext('2d');
  let seed = 641;
  const random = () => (seed = seed * 16807 % 2147483647) / 2147483647;
  const pixels = ctx.createImageData(512,512);
  for (let i=0; i<pixels.data.length; i+=4) {
    pixels.data[i] = pixels.data[i+1] = pixels.data[i+2] = random() > .5 ? 255 : 0;
    pixels.data[i+3] = random() ** 3 * 29;
  }
  ctx.putImageData(pixels,0,0);
  return grain;
}

export function board(ctx, S) {
  const { W,H,u } = S;
  ctx.fillStyle = S.colors[0];
  ctx.fillRect(0,0,W,H);
  const light = ctx.createRadialGradient(W*.4,H*.32,0,W*.4,H*.32,Math.max(W,H)*.76);
  light.addColorStop(0,'rgba(155,211,175,.11)');
  light.addColorStop(1,'rgba(0,12,18,.43)');
  ctx.fillStyle = light;
  ctx.fillRect(0,0,W,H);
  ctx.fillStyle = ctx.createPattern(chalkDust(),'repeat');
  ctx.fillRect(0,0,W,H);
  const y = H-44*u;
  ctx.fillStyle = '#10201e';
  ctx.fillRect(0,y,W,44*u);
  ctx.fillStyle = '#a87447';
  ctx.fillRect(0,y+7*u,W,37*u);
  ctx.fillStyle = '#d7a570';
  ctx.fillRect(0,y+7*u,W,6*u);
  for (const [i, color] of ['#ffd567','#f7efe4','#fc9985'].entries()) {
    ctx.fillStyle = color;
    ctx.fillRect(W*.9-(i+1)*108*u,y-17*u,94*u,17*u);
  }
}

function stroke(ctx,S,x,y,width,color,delay) {
  const u = S.u;
  piece(ctx,{x,y:y-8*u,w:width,h:16*u},c=>{
    const k = kin(S,delay,.48);
    c.strokeStyle = color;
    c.lineCap = 'round';
    c.lineWidth = 5*u;
    for (let j=0;j<5;j++) {
      c.globalAlpha = fo(S)*.43;
      c.beginPath();
      for (let i=0;i<=80*k;i++) {
        const t = i/80;
        c.lineTo(x+t*width,y+u*(Math.sin(i*3+j)*2+j*2-7*t));
      }
      c.stroke();
    }
  });
}

const marker = {font:'Permanent Marker',weight:400};
const handwriting = {font:'Caveat',weight:700};

function question(ctx,S) {
  const {W,H,u} = S;
  const [ink,yellow,mint] = S.colors;
  const sentence = tx(S,1).replace(/\s+/g,' ').trim();
  const gap = /_{2,}/.exec(sentence);
  const before = gap ? sentence.slice(0,gap.index).trimEnd() : sentence;
  const after = gap ? sentence.slice(gap.index+gap[0].length).trimStart() : '';
  const punctuation = /^[.,!?]+$/.test(after);
  const answer = tx(S,2).replace(/\s+/g,' ') + (punctuation ? after : '');
  const style = {...handwriting,size:106};
  const width = text => measure(ctx,S,text,style).w;
  const answerWidth = Math.min(W*.6,Math.max(274*u,width(answer)+48*u));
  const total = width(before)+width(after)+answerWidth+32*u;
  const stacked = total>W*.83 || !gap;
  const start = stacked ? W/2 : (W-total)/2;
  const x = stacked ? W/2 : start+width(before)+20*u+answerWidth/2;
  const y = H/2+(stacked ? 137 : 32)*u;
  const prompt = stacked ? wrapO(ctx,S,before,style,.82) : before;
  const promptSize = Math.min(106,206/prompt.split('\n').length);
  animText(ctx,S,prompt,start,stacked ? y-222*u : y,{...style,size:promptSize,align:stacked?'center':'left',
    maxWidth:.84,color:ink,anim:'fade',delay:.28});
  stroke(ctx,S,x-answerWidth/2,y+68*u,answerWidth,mint,.63);
  animText(ctx,S,punctuation ? '' : after,stacked ? W/2 : x+answerWidth/2+12*u,stacked ? y+135*u : y,
    {...style,align:stacked?'center':'left',color:ink,size:stacked?77:106,maxWidth:.82,anim:'fade',delay:.3});
  animText(ctx,S,answer,x,y,{...marker,size:86,maxWidth:(answerWidth-16*u)/W,color:yellow,
    anim:'pop',delay:2.3,stagger:0,inDur:.4});
  piece(ctx,{x:x-60*u,y:y-146*u,w:120*u,h:52*u},c=>{
    const burst = kin(S,2.28,.42);
    c.strokeStyle=yellow; c.lineWidth=8*u; c.lineCap='round';
    c.globalAlpha=burst*(1-kin(S,2.82,.4))*fo(S);
    for (const i of [-1,0,1]) {
      c.beginPath(); c.moveTo(x+i*44*u,y-92*u);
      c.lineTo(x+i*(44+28*burst)*u,y-(92+44*burst)*u); c.stroke();
    }
  });
}

export function chalkLesson(ctx,S,kind) {
  const { W,H,u }=S;
  const [ink,yellow,mint]=S.colors;
  const y=H/2;
  const heading = kind==='lesson' ? tx(S,1) : tx(S,0);
  const head = animText(ctx,S,heading,W/2,y-296*u,{...marker,size:76,color:yellow,
    maxWidth:.8,anim:'up',stagger:0,inDur:.42});
  stroke(ctx,S,W/2-head.w/2,y-235*u,head.w,yellow,.3);
  if (kind==='blank') return question(ctx,S);
  const formula = kind==='formula';
  const text = tx(S,kind==='lesson'?0:1);
  const style = formula ? {font:'Space Grotesk',size:154,weight:700} : {...handwriting,size:120};
  const words = formula ? text : wrapO(ctx,S,text,style,.8);
  const rows=words.split('\n').length;
  animText(ctx,S,words,W/2,y+(formula?0:52)*u,{...style,size:Math.min(style.size,410/rows),
    maxWidth:.82,color:ink,anim:formula?'type':'up',delay:.5,stagger:formula?Math.min(.065,1/words.length):0,cursor:false});
  if (formula) animText(ctx,S,tx(S,2),W/2,y+217*u,{...handwriting,size:74,color:mint,maxWidth:.83,anim:'fade',delay:1.28});
}
