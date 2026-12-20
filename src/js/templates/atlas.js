import { mapImage, stopsFor, projection } from './route-map.js';
import { piece, animText, tx, kin, fo, ease } from './scenekit.js';
import { drawScenePhoto } from './photo-scenes.js';
import { hash } from '../util.js';

function text(ctx,S,i,x,y,size,color,width,extra={}) {
  animText(ctx,S,tx(S,i),x,y,{font:'Inter',size,color,weight:700,maxWidth:width/S.W,
    anim:'mask',delay:.3,inDur:.46,stagger:0,...extra});
}

export function route(ctx,S,fold,reverse) {
  const { W,H,u,colors } = S;
  const w = W*.9, h = Math.min(w*.55,H*.57), x = (W-w)/2, y = H*.44-h/2;
  const points = stopsFor(S.params,fold,reverse);
  const view = projection(points,fold);
  const positions = view.positions;
  piece(ctx,{x,y,w,h},c=>{
    c.globalAlpha=fo(S);
    const image=mapImage(fold,view);
    const panels=fold?6:1;
    const k=kin(S,.02,fold?.94:.38);
    const pw=w/panels;
    for(let i=0;i<panels;i++){
      const left=x+w*(1-k)/2+i*pw*k;
      const lift=fold ? 48*u*(1-k)*(i%2?1:-1) : 0;
      c.save();
      c.translate(left,y+lift);
      c.transform(1,-2*lift/Math.max(1,pw*k),0,1,0,0);
      c.drawImage(image,i*1920/panels,0,1920/panels,960,0,0,pw*k+.5,h);
      if(fold){
        c.fillStyle=i%2?'#5a47371c':'#fffde823'; c.fillRect(0,0,pw*k,h);
        c.fillStyle='#544b3826';c.fillRect(0,0,2*u,h);
      }
      c.restore();
    }
    const fraction=kin(S,fold?.88:.52,1.58,ease.inOutCubic);
    if(!fraction)return;
    const pos=t=>{
      const n=t*(points.length-1),i=Math.min(points.length-2,Math.floor(n));
      const mix=j=>positions[i][j]+(positions[i+1][j]-positions[i][j])*(n-i);
      const arc = fold ? 0 : .24 * Math.sin((n-i)*Math.PI);
      return [x+w*mix(0), y+h*(mix(1)-arc)];
    };
    c.strokeStyle=colors[1]; c.fillStyle=colors[1];c.lineWidth=7*u;c.lineJoin='round';
    c.beginPath();
    for(let i=0;i<=100;i++) c.lineTo(...pos(i*fraction/100));
    c.stroke();
    points.forEach((_,i)=>{
      if(i/(points.length-1)>fraction)return;
      c.beginPath(); c.arc(...pos(i/(points.length-1)),11*u,0,7);c.fill();
    });
    if(!fold){
      const [px,py]=pos(fraction),[ax,ay]=pos(Math.max(0,fraction-.01));
      c.translate(px,py);c.rotate(Math.atan2(py-ay,px-ax));c.scale(u,u);
      c.fillStyle='#fff';c.fill(new Path2D('M36 0 L-22 -20 L-12 0 L-22 20 Z'));
    }
  });
  if(!fold) for(let i=0;i<2;i++){
    const [px,py]=positions[i ? positions.length-1 : 0];
    const close = Math.abs(positions[0][0]-positions.at(-1)[0]) < .27 && Math.abs(positions[0][1]-positions.at(-1)[1])*h < 80*u;
    const above = close && (positions[0][1] < positions.at(-1)[1] ? !i : i);
    text(ctx,S,i+1,x+w*px,y+h*py+(above?-54:54)*u,43,'#fff',w*.25,{delay:.52+i*.9});
  }
  text(ctx,S,fold?2:3,W/2,y-56*u,39,colors[0],w,{upper:true,spacing:.1});
  text(ctx,S,0,W/2,y+h+95*u,102,colors[0],w,{font:'Space Grotesk'});
  if(fold)text(ctx,S,1,W/2,y+h+185*u,44,colors[0],w,{weight:500});
}

export function stamp(ctx,S) {
  const {W,H,u,colors}=S,tall=W<=H;
  const x=tall?W/2:W*.25,y=tall?H*.31:H/2,r=(tall?186:246)*u;
  const k=kin(S,.24,.36,ease.outBack);
  piece(ctx,{x:x-r,y:y-r,w:r*2,h:r*2},c=>{
    if(!k)return;
    c.translate(x,y);c.rotate(-.19);c.scale(1.4-.4*k,1.4-.4*k);
    c.globalAlpha=k*fo(S);c.strokeStyle=colors[1];
    for(const edge of [1,.91]){
      c.lineWidth=(edge===1?10:4)*u;c.beginPath();c.arc(0,0,r*edge,0,7);c.stroke();
    }
    c.lineWidth=6*u;
    for(const offset of [-.42,.08,.44]){
      c.beginPath();c.moveTo(-r*.74,r*offset);c.lineTo(r*.74,r*offset);c.stroke();
    }
    for(let i=0;i<15;i++) {
      const a=(i-7)*.12;
      for(const sign of [-1,1]){c.beginPath();c.arc(r*.76*Math.sin(a),sign*r*.76*Math.cos(a),4*u,0,7);c.stroke();}
    }
  });
  ctx.save();ctx.translate(x,y);ctx.rotate(-.19);ctx.translate(-x,-y);
  text(ctx,S,0,x,y-r*.17,85,colors[1],r*1.43,{upper:true,delay:.25,inDur:.12,anim:'fade'});
  text(ctx,S,1,x,y+r*.26,40,colors[1],r*1.43,{delay:.25,inDur:.12,anim:'fade'});
  ctx.restore();
  piece(ctx,{x:x-r,y:y-r,w:2*r,h:2*r},c=>{
    c.globalCompositeOperation='destination-out';c.fillStyle='#0009';
    for(let i=0;i<1100;i++) c.fillRect(x+r*(hash(i)-.5)*2,y+r*(hash(i+314)-.5)*2,hash(i+2)*10*u,3*u);
  });
  const cx=tall?W*.5:W*.672,cy=tall?H*.67:H*.46,width=W*(tall?.86:.49);
  text(ctx,S,2,cx,cy,137,colors[0],width,{font:'Playfair Display',delay:.51});
  text(ctx,S,3,cx,cy+133*u,51,colors[0],width,{font:'Caveat',delay:.7});
}

export function journal(ctx,S,travel) {
  const {W,H,u,colors}=S,tall=W<=H;
  const x=tall?W*.5:W*.29,y=tall?H*.3:H*.49;
  const w=Math.min(W*(tall?.58:.39),H*(tall?.53:.72)), h=w*.8;
  const k=kin(S,.05,.65,ease.outBack);
  piece(ctx,{x:x-w/2,y:y-h/2,w,h},c=>{
    if(!k)return;
    c.globalAlpha=fo(S);c.translate(x,y);c.rotate(travel?-.09:.065);c.scale(k,k);
    c.shadowColor='#1b171858';c.shadowBlur=24*u;c.shadowOffsetY=12*u;
    c.fillStyle='#fffdf5';c.fillRect(-w/2,-h/2,w,h);
    c.shadowColor='transparent';
    const dx=-w*.465, dy=-h*.46, dw=w*.93, dh=h*.84;
    if (!S.params?.journal) drawScenePhoto(c,travel?'venice':'shore',dx,dy,dw,dh,1+.04*S.t/S.d);
    else if (S.media?.el) {
      const {el,w:sw,h:sh} = S.media;
      const slot = S.params.journal;
      const zoom = Math.max(dw/sw,dh/sh) * (slot.zoom || 1);
      const cw=dw/zoom, ch=dh/zoom;
      c.drawImage(el,(sw-cw)*(slot.x ?? .5),(sh-ch)*(slot.y ?? .5),cw,ch,dx,dy,dw,dh);
    } else {
      c.fillStyle='#253342'; c.fillRect(dx,dy,dw,dh);
    }
    c.fillStyle=travel?'#c89458bc':'#fbc767df';
    c.rotate(-.12);c.fillRect(-w*.18,-h*.56,w*.36,h*.12);
  }, 'image');
  const cx=tall?W*.5:W*.732,cy=tall?H*.691:H*.45,width=W*(tall?.8:.43);
  text(ctx,S,2,cx,cy-136*u,40,colors[1],width,{upper:true,spacing:.13});
  text(ctx,S,0,cx,cy,travel?144:180,colors[0],width,{font:travel?'Playfair Display':'Caveat',delay:.47});
  text(ctx,S,1,cx,cy+149*u,travel?67:51,colors[0],width,{font:travel?'Caveat':'Inter',weight:600,delay:.68});
  piece(ctx,{x:cx-width*.28,y:cy+83*u,w:width*.56,h:14*u},c=>{
    c.globalAlpha=fo(S);c.strokeStyle=colors[1];c.lineWidth=6*u;
    c.beginPath();const length=width*.56*kin(S,.7,.49);
    c.moveTo(cx-width*.28,cy+94*u);c.quadraticCurveTo(cx-width*.28+length/2,cy+78*u,cx-width*.28+length,cy+91*u);c.stroke();
  });
}
