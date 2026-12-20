import { forecastDays, weatherIcon } from './weather.js';
import { piece, drawText, animText, tx, fo, kin, ease, numOf, growRect } from './scenekit.js';
import { hash } from '../util.js';

function type(c,S,value,x,y,size,color,extra={}) {
  animText(c,S,value,x,y,{font:'Inter',weight:700,color,size,anim:'mask',delay:.26,
    stagger:0,inDur:.44,maxWidth:.84,...extra});
}

export function hearts(ctx,S) {
  const {W,H,u,colors}=S;
  const n=Math.max(0,Math.min(12,Math.round(numOf(tx(S,0),5))));
  const unit=Math.min(16*u,W*.8/(Math.max(n,1)*13));
  const rows=['01110001110','12221012221','12322122221','12322222221','12222222221','01222222210','00122222100','00012221000','00001210000','00000100000'];
  piece(ctx,{x:W*.09,y:H/2-330*u,w:W*.82,h:182*u},c=>{
    for(let j=0;j<n;j++){
      const d=.28+j*Math.min(.19,1.36/n);
      const k=kin(S,d,.36,ease.outBack);
      c.save();
      c.translate(W/2+(j-(n-1)/2)*13*unit,H/2-238*u-14*u*Math.sin(S.t*3-j*.7));
      c.scale(unit*k,unit*k);
      c.globalAlpha=fo(S);
      rows.forEach((row,y)=>[...row].forEach((p,x)=>{
        if(p==='0')return;
        c.fillStyle=[null,colors[2],colors[1],colors[0]][p];
        c.fillRect(x-5.5,y-5,1.02,1.02);
      }));
      c.restore();
    }
  });
  type(ctx,S,tx(S,0),W/2,H/2-80*u,37,colors[0],{font:'Press Start 2P',weight:400});
  type(ctx,S,tx(S,1),W/2,H/2+68*u,153,colors[0],{font:'Bangers',weight:400,spacing:.04,extrude:colors[2]});
  type(ctx,S,tx(S,2),W/2,H/2+218*u,45,colors[3]);
}

export function loading(ctx,S) {
  const {W,H,u,colors}=S;
  const w=Math.min(W*.79,1330*u),x=(W-w)/2,y=H/2;
  const k=Math.min(1,Math.max(0,(S.t-.25)/(S.d*.73)));
  const progress=k+.022*Math.sin(k*Math.PI*8);
  type(ctx,S,tx(S,1),x,y-165*u,113,colors[0],{align:'left',font:'Space Grotesk',maxWidth:w/W});
  type(ctx,S,tx(S,0),x,y-25*u,43,colors[1],{upper:true,spacing:.1,align:'left',maxWidth:w*.65/W});
  type(ctx,S,Math.round(progress*100)+'%',x+w,y-25*u,54,colors[0],{align:'right',maxWidth:w*.28/W});
  piece(ctx,{x,y:y+30*u,w,h:64*u},c=>{
    c.globalAlpha=fo(S);
    for(let i=0;i<32;i++){
      c.fillStyle=colors[2];c.fillRect(x+i*w/32,y+30*u,w/36,64*u);
      c.fillStyle=colors[1];c.fillRect(x+i*w/32,y+30*u,w/36*Math.min(1,Math.max(0,32*progress-i)),64*u);
    }
  });
  type(ctx,S,tx(S,2),x,y+182*u,44,colors[3],{align:'left',maxWidth:w/W,delay:.65});
}

export function glitch(ctx,S) {
  const {W,H,u,colors}=S;
  const tick=Math.floor(S.t*24);
  const intensity=1-kin(S,.18,.78)+kin(S,S.d-.44,.4);
  type(ctx,S,tx(S,2),W/2,H/2-200*u,43,colors[1],{spacing:.12});
  // The three channel passes form one movable title, including its scan lines.
  piece(ctx,{x:W*.08,y:H/2-142*u,w:W*.84,h:284*u},c=>{
    for(const [side,color] of [[-1,colors[1]],[1,colors[2]],[0,colors[0]]]){
      drawText(c,S,tx(S,0),W/2+side*(5+60*intensity)*u,H/2,{
        font:'Anton',weight:400,size:245,color,upper:true,maxWidth:.84,
        anim:'fade',inDur:.12,delay:.08,outDur:.32,stagger:0,
      });
    }
    if(intensity<=.01)return;
    const origin=c.getTransform();
    for(let i=0;i<6;i++){
      const offset=(hash(tick+i)-.5)*intensity*180*u;
      const y=Math.floor(H/2+(hash(tick*7+i)-.5)*220*u);
      const h=Math.max(1,Math.round(14*u));
      c.drawImage(c.canvas,0,y+origin.f,W,h,offset-origin.e,y,W,h);
    }
  });
  type(ctx,S,tx(S,1),W/2,H/2+205*u,51,colors[0],{delay:.6});
}

export function versus(ctx,S) {
  const {W,H,u,colors}=S;
  const stack=W<=H;
  for(let i=0;i<2;i++){
    const dir=i?1:-1,k=kin(S,i*.09,.58)*fo(S);
    const x=stack?W/2:W*(i?.75:.25),y=H/2+dir*(stack?184:0)*u;
    const w=stack?W*.84:W*.49,h=(stack?235:392)*u;
    piece(ctx,{x:x-w/2,y:y-h/2,w,h},c=>{
      c.translate(x+dir*(1-k)*W,y);c.transform(1,0,-.13,1,0,0);
      c.fillStyle=colors[i+1];c.fillRect(-w/2,-h/2,w,h);
      c.fillStyle='#ffffff32';
      for(let j=0;j<5;j++) c.fillRect(dir*(w*.38-j*24*u),-h/2,9*u,h);
    });
    type(ctx,S,tx(S,i),x,y,132,colors[0],{font:'Anton',weight:400,upper:true,maxWidth:stack?.69:.32,delay:.39});
  }
  growRect(ctx,W/2-124*u,H/2-82*u,248*u,164*u,kin(S,.48,.35)*fo(S),'c','#111824');
  type(ctx,S,tx(S,2),W/2,H/2,84,colors[0],{maxWidth:210*u/W,delay:.68});
  type(ctx,S,tx(S,3),W/2,H/2+(stack?390:301)*u,48,colors[3],{delay:.76,upper:true,spacing:.055});
}

export function forecast(ctx,S) {
  const {W,H,u,colors}=S,stack=W<H;
  const x=W*.075,w=W*.85,y=H*.33,h=H*.5;
  const kinds = forecastDays(tx(S, 12));
  type(ctx,S,tx(S,0),x,H*.13,44,colors[1],{align:'left',upper:true,spacing:.12});
  type(ctx,S,tx(S,1),x,H*.224,82,colors[0],{align:'left'});
  for(let i=0;i<5;i++){
    const a=x+(stack?0:i*w/5), b=y+(stack?i*h/5:0);
    const width=stack?w:w/5-8*u,height=stack?h/5-9*u:h;
    const delay=.25+i*.11;
    const k=kin(S,delay,.48)*fo(S);
    growRect(ctx,a,b,width,height,k,'u',i===0?colors[2]:colors[3]);
    growRect(ctx,a,b,width,9*u,k,'l',colors[1]);
    const cx=a+width/2,cy=b+height/2;
    const r=Math.min(width*.31,height*.32,83*u);
    piece(ctx,{x:cx-r,y:cy-r,w:r*2,h:r*2},c=>{
      c.globalAlpha=k;
      weatherIcon(c, kinds[i], cx, cy + Math.sin(S.t*2+i)*6*u, r*k);
    });
    const maxWidth=width*(stack?.32:.84)/W;
    type(ctx,S,tx(S,2+i),stack?a+width*.19:cx,stack?cy:b+h*.17,47,colors[0],{maxWidth,delay:delay+.2});
    type(ctx,S,tx(S,7+i),stack?a+width*.81:cx,stack?cy:b+h*.81,83,colors[0],{maxWidth,delay:delay+.31});
  }
}

export function chapterCard(ctx,S) {
  const {W,H,u,colors}=S,tall=W<=H;
  const w=tall?W:W*.36, h=tall?H*.43:H, cx=w/2;
  const k=kin(S,.08,.59)*fo(S);
  growRect(ctx,0,0,w,h,k,'l',colors[1]);
  // Slide the ribbon, its tails, and the number along the same path.
  // Keep the existing piece order so saved text and shape offsets still apply.
  ctx.save();
  ctx.translate(0, -h * (1 - k));
  growRect(ctx,w*.18,0,w*.64,h*.87,1,'d',colors[2]);
  piece(ctx,{x:w*.18,y:h*.86,w:w*.64,h:h*.1},c=>{
    c.fillStyle=colors[2];
    c.beginPath();c.moveTo(w*.18,h*.86);c.lineTo(w*.82,h*.86);c.lineTo(w*.82,h*.96);c.lineTo(cx,h*.86);c.lineTo(w*.18,h*.96);c.fill();
  });
  type(ctx,S,tx(S,0),cx,h*.46,Math.min(358,h/u*.58),colors[1],{font:'Anton',weight:400,maxWidth:w*.46/W,delay:.44});
  ctx.restore();
  const x=tall?W*.09:w+W*.07,y=tall?H*.66:H*.47,maxWidth=(W-x-W*.07)/W;
  type(ctx,S,tx(S,1),x,y,120,colors[0],{align:'left',maxWidth,delay:.53});
  growRect(ctx,x,y+95*u,Math.min(330*u,W*.26),8*u,kin(S,.68,.51)*fo(S),'l',colors[2]);
  type(ctx,S,tx(S,2),x,y+171*u,54,colors[0],{align:'left',weight:500,maxWidth,delay:.81});
}

export function logoMark(ctx,S,mode) {
  const {W,H,u,colors}=S, x=W/2,y=H*.43;
  const k=kin(S,.05,.68)*fo(S);
  piece(ctx,{x:x-197*u,y:y-197*u,w:394*u,h:394*u},c=>{
    c.translate(x,y); c.scale(u,u);
    c.fillStyle=colors[1]; c.strokeStyle=colors[1];
    if(mode==='orbit'){
      c.rotate((1-k)*Math.PI);
      for(const r of [158,184]){
        c.lineWidth=r===158?10:3;
        c.beginPath();c.arc(0,0,r,0,k*Math.PI*2);c.stroke();
      }
    } else {
      for(let i=0;i<7;i++){
        const width=350*kin(S,i*.055,.45)*fo(S);
        c.fillRect(i%2?175-width:-175,i*50-175,width,51);
      }
    }
  });
  type(ctx,S,tx(S,0),x,y,115,mode==='orbit'?colors[1]:colors[0],{maxWidth:246*u/W,delay:.52});
  type(ctx,S,tx(S,1),x,y+287*u,63,colors[1],{delay:.73,spacing:.07});
}

export function leader(ctx,S) {
  const {W,H,u,t,colors}=S;
  const frame=Math.floor(t*24);
  const start = Math.max(1, Math.min(99, Math.round(S.params?.startNumber ?? 5)));
  const tick = t * start / S.d;
  ctx.fillStyle=colors[0];ctx.fillRect(0,0,W,H);
  ctx.save();
  ctx.translate(W/2+(hash(frame)-.5)*6*u,H/2+(hash(frame+30)-.5)*7*u);
  ctx.fillStyle='#29231e48';ctx.beginPath();ctx.moveTo(0,0);
  ctx.arc(0,0,Math.hypot(W,H),-Math.PI/2,Math.PI*(2*(tick%1)-.5));ctx.fill();
  ctx.strokeStyle='#15161888';ctx.lineWidth=4*u;ctx.beginPath();
  ctx.moveTo(-W,0);ctx.lineTo(W,0);ctx.moveTo(0,-H);ctx.lineTo(0,H);ctx.stroke();
  ctx.fillStyle=colors[1];ctx.textAlign='center';ctx.textBaseline='middle';
  ctx.font='400 '+(495*u)+'px "Anton",sans-serif';
  ctx.fillText(String(Math.max(1,start-Math.floor(tick))),0,18*u);
  ctx.strokeStyle='#fff8e3';ctx.lineWidth=8*u;
  for(const r of [350,394]) {ctx.beginPath();ctx.arc(0,0,r*u,0,7);ctx.stroke();}
  ctx.restore();
  const v=ctx.createRadialGradient(W/2,H/2,0,W/2,H/2,Math.hypot(W,H)/2);
  v.addColorStop(.46,'transparent');v.addColorStop(1,'#21190dbb');ctx.fillStyle=v;ctx.fillRect(0,0,W,H);
  for(let i=0;i<550;i++){
    const n=frame*550+i;
    ctx.fillStyle=i%2?'#1f1a1755':'#fff8da77';
    ctx.fillRect(hash(n)*W,hash(n+702)*H,u*(2+hash(i)*4),u*2);
  }
  ctx.fillStyle='#fff7ce50';ctx.fillRect(W*.79+Math.sin(t*3)*8*u,0,2*u,H);
  ctx.fillStyle='#191816';
  for(const x of [0,W-81*u]){
    ctx.fillRect(x,0,81*u,H);ctx.fillStyle='#e4d8b9';
    for(let y=-120*u+(frame%4)*30*u;y<H;y+=120*u)ctx.fillRect(x+19*u,y,43*u,62*u);
    ctx.fillStyle='#191816';
  }
}
