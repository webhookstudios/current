// The six titles in a family share their palette and type, independently of preview media.
import { signatureCards } from './signature-cards.js';
import { animText, growRect, inout, piece } from './textfx.js';
import { ease } from '../util.js';

export const SIGNATURE_TITLES = [];

function family(cat, id, name, font, colors, opener, strap, draw) {
  const cards = [
    ['open','Openers','Opener',opener,draw],
    ['lt','Lower Thirds','Lower Third',strap,draw],
    ...signatureCards(id),
  ];
  for (const [kind,role,label,texts,render] of cards) {
    const lower = kind === 'lt';
    SIGNATURE_TITLES.push({
      cat, id: kind + '-' + id, role, name: name + ' ' + label, selfBacked: true,
      font, colors: [...colors], texts, dur: kind === 'credit' ? 7 : 5,
      draw(ctx,S) {
        const { W,H,u } = S;
        const beat = Math.min(1,S.d/2);
        const enter = (delay=0,dur=.68,curve=ease.outCubic) => inout(S,delay*beat,dur*beat,.42*beat,curve);
        const c = colors.map((v,i)=>S.colors[i] || v);
        const text = (i,x,y,size,width,opts={}) => {
          const label = String(S.texts[i] ?? '').trim().replace(/\s+/g,' ');
          animText(ctx,S,label,x,y,{
            font:i ? 'Inter' : font,weight:700,size,color:c[i],anim:'mask',stagger:0,
            ...opts,maxWidth:width/W,delay:(opts.delay ?? .18+i*.12)*beat,
            inDur:.6*beat,outDur:.32*beat,
          });
        };
        render({ctx,W,H,u,c,text,lower,enter,kind,font});
      },
    });
  }
}

// A tide gauge draws outward above the location. The shaded area stays
// behind the type even when the footage cuts from dark water to white surf.
family('Essential','soundings','Soundings','Inter',['#ffffff','#b8f6ef','#062336'],
  ['Pacific coast','FIELD RECORDINGS   /   07'], ['Nora Bell','Marine ecologist'],
  ({ctx,W,H,u,c,text,lower,enter}) => {
    const x=W*.073, y=H*(lower ? .79:.69), s=lower ? .68:1;
    const width=Math.min(W*.85,1260*u*s), k=enter();
    piece(ctx,{x:0,y:y-270*u*s,w:W,h:H-y+270*u*s},g=>{
      const shade=g.createLinearGradient(0,y-320*u*s,0,y+35*u*s);
      shade.addColorStop(0,'transparent'); shade.addColorStop(1,c[2]);
      g.globalAlpha=k*.85; g.fillStyle=shade; g.fillRect(0,0,W,H);
      g.fillStyle=c[1];
      for(let j=0;j<31*k;j++) {
        const h=(j%5===0?36:15)*u*s;
        g.fillRect(x+j*13*u*s,y-106*u*s-h,3*u*s,h);
      }
    });
    text(0,x,y,145*s,width,{align:'left',weight:800});
    text(1,x,y+131*u*s,(lower ? 41 : 45),width,{align:'left',spacing:lower ? .03:.13,anim:'fade'});
  });

// A bound report cover. The spine opens first and the folio tab slides out.
family('Professional','ledger','Ledger','Space Grotesk',['#102640','#ffffff','#f8f6ee','#1649bd'],
  ['Market outlook','Q3   /   RESEARCH'], ['Elliot Kim','Research director'],
  ({ctx,W,H,u,c,text,lower,enter}) => {
    const x=W*.064, y=H*(lower ? .78:.53), s=lower ? .71:1;
    const w=Math.min(W*.86,1120*u*s), h=237*u*s, pad=56*u*s;
    growRect(ctx,x,y-h/2,w,h,enter(.05),'l',c[2]);
    growRect(ctx,x,y-h/2,16*u*s,h,enter(0,.31),'u',c[3]);
    const tab=Math.min(w*.86,610*u*s);
    growRect(ctx,x,y-h/2-88*u*s,tab,88*u*s,enter(.12),'l',c[3]);
    text(1,x+pad,y-h/2-44*u*s,(lower ? 39 : 46),tab-2*pad,{align:'left',spacing:.08,delay:.32});
    text(0,x+pad,y,135*s,w-2*pad,{align:'left',delay:.24});
  });

// A thin sliver of moonlight precedes the title. No blur on the type.
family('Cinematic','nocturne','Nocturne','Playfair Display',['#fff8e6','#ffd692','#080b17'],
  ['After Hours','A FILM BY LENA PARK'], ['Leon Vale','Director of photography'],
  ({ctx,W,H,u,c,text,lower,enter}) => {
    const s=lower ? .56:1, width=Math.min(W*.86,1500*u*s);
    const x=lower?W*.075:W/2, y=H*(lower ? .78:.49), k=enter(0,1.1);
    const align=lower?'left':'center';
    piece(ctx,{x:lower?x:0,y:y-310*u*s,w:lower?width:W,h:580*u*s},g=>{
      const shade=g.createLinearGradient(0,y-370*u*s,0,y+125*u*s);
      shade.addColorStop(0,'transparent'); shade.addColorStop(.6,c[2]);
      g.fillStyle=lower ? shade : c[2]; g.globalAlpha=(lower ? .82 : .62)*k;
      g.fillRect(0,0,W,H);
      const r=56*u*s, cx=lower?x+r:x, cy=y-187*u*s;
      g.globalAlpha=k; g.fillStyle=c[1];
      g.beginPath();
      g.arc(cx,cy,r,-Math.PI/2,Math.PI/2);
      g.bezierCurveTo(cx+r*(1.33-k*.55),cy+r,cx+r*(1.33-k*.55),cy-r,cx,cy-r);
      g.fill();
    });
    text(0,x,y,185*s,width,{align,weight:400,anim:'track',spacing:.035,delay:.18,shadow:{blur:12,y:4}});
    text(1,x,y+180*u*s,(lower ? 40 : 46),width,{align,spacing:lower ? .09:.22,anim:'fade',delay:.56});
  });

// Torn screen-print stock and a script label. Fixed edge pattern
// keeps the paper stationary when frames are rendered out of order.
family('Creative','overprint','Overprint','Anton',['#161516','#fffbee','#ffce37','#db3424'],
  ['OFF REGISTER','studio sessions'], ['Mira Wells','printmaker'],
  ({ctx,W,H,u,c,text,lower,enter}) => {
    const s=lower ? .55:1,w=Math.min(W*.86,1360*u*s),h=290*u*s;
    const x=lower?W*.07:(W-w)/2, y=H*(lower ? .76:.47),k=enter(0,.5);
    piece(ctx,{x,y:y-h/2,w,h},g=>{
      g.beginPath(); g.rect(x-20*u*s,y-h,w*k+35*u*s*k,2*h); g.clip();
      g.translate(x,y); g.fillStyle=c[2];
      g.beginPath();
      for(const sign of [-1,1]) for(let j=0;j<=96;j++){
        const i=sign===-1?j:96-j;
        g.lineTo(i*w/96,sign*h/2+(Math.sin(i*137+sign)*6-i*.28)*u*s);
      }
      g.closePath(); g.fill();
    });
    const tag=Math.min(w*.83,700*u*s);
    growRect(ctx,x+w-tag,y+h*.36,tag,124*u*s,enter(.26,.44),'r',c[3]);
    text(0,x+w/2,y-14*u*s,211*s,w*.9,{weight:400,anim:'mask',delay:.12});
    text(1,x+w-tag/2,y+h*.36+60*u*s,(lower ? 59 : 86),tag*.88,{font:'Caveat',anim:'fade',delay:.44});
  });

// A die-cut admission ticket. The chasing bulbs stop as the type lands.
family('Playful','matinee','Matinee','Lobster',['#fff5cc','#242039','#cb2845','#ffe278','#25203e'],
  ['Movie Night','ADMIT ONE'], ['Penny Lane','Your host'],
  ({ctx,W,H,u,c,text,lower,enter}) => {
    const s=lower ? .56:1,w=Math.min(W*.84,1310*u*s),h=403*u*s;
    const x=lower?W*.075:(W-w)/2, y=H*(lower ? .76:.48), k=enter(0,.55,ease.outBack);
    piece(ctx,{x,y:y-h/2,w,h},g=>{
      g.translate(x+w/2,y); g.scale(k,k);
      const ticket=(color,offset)=>{
        const r=48*u*s,a=w/2,b=h/2;
        g.save(); g.translate(0,offset); g.fillStyle=color;
        g.beginPath(); g.moveTo(-a,-b); g.lineTo(a,-b);
        g.arc(a,0,r,-Math.PI/2,Math.PI/2,true);
        g.lineTo(a,b); g.lineTo(-a,b); g.arc(-a,0,r,Math.PI/2,-Math.PI/2,true);
        g.closePath(); g.fill(); g.restore();
      };
      ticket(c[4],22*u*s); ticket(c[2],0);
      const lights=enter(.22,.86);
      for(let i=0;i<=22;i++) for(const side of [-1,1]){
        g.fillStyle=i<=22*lights?c[3]:c[4];
        g.beginPath(); g.arc((i/22-.5)*w*.92,side*(h/2-33*u*s),10*u*s,0,Math.PI*2);g.fill();
      }
    });
    const tag=Math.min(w*.58,554*u*s);
    growRect(ctx,x+(w-tag)/2,y+h/2-61*u*s,tag,117*u*s,enter(.29),'c',c[3]);
    text(0,x+w/2,y-12*u*s,214*s,w*.81,{anim:'zoom',weight:400,shadow:{color:c[4],y:10,blur:0}});
    text(1,x+w/2,y+h/2,(lower ? 39 : 54),tag*.85,{spacing:.12,weight:900,anim:'fade',delay:.47});
  });
