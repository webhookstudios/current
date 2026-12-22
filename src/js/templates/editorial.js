import { chalkLesson } from './classroom.js';
import { animText, measure, growRect, kin, fo, tx, wrapO, frame, area, piece } from './scenekit.js';
import { drawScenePhoto } from './photo-scenes.js';

const ink = '#f6f8fa';
const teal = '#92ebd5';
const slate = '#b6c7d5';

function label(ctx, S, text, x, y, size, color, options = {}) {
  animText(ctx, S, text, x, y, {
    font: 'Inter', weight: 700, size, color, maxWidth: .82,
    anim: 'mask', stagger: 0, delay: .28, inDur: .5, outDur: .34, ...options,
  });
}

function photo(ctx, S, id, x, y, w, h, delay = 0, slot = 0) {
  piece(ctx, { x, y, w, h }, c => {
    const k = kin(S, delay, .6)*fo(S);
    c.beginPath();
    c.rect(x, y, w*k, h);
    c.clip();
    drawScenePhoto(c, id, x, y, w, h, 1.08 - .06*S.t/S.d,S.photos?.[slot], S.params?.photoCrops?.[slot]);
  }, 'image');
}

function graphPaper(ctx, S) {
  const { W, H, u } = S;
  piece(ctx, { x: 0, y: 0, w: W, h: H }, c => {
    c.globalAlpha = .087*fo(S);
    c.fillStyle = S.colors[1];
    for (let x = W/2% (58*u); x < W; x += 58*u) c.fillRect(x, 0, 1.6*u, H);
    for (let y = H/2% (58*u); y < H; y += 58*u) c.fillRect(0, y, W, 1.6*u);
  });
}

function lesson(ctx, S) {
  const { W, H, u } = S;
  const { x0, cw } = area(frame(S));
  graphPaper(ctx, S);
  const style = { font: 'Space Grotesk', size: 136, weight: 700 };
  const title = wrapO(ctx, S, tx(S, 0), style, cw/W);
  const height = measure(ctx, S, title, style).h;
  const top = (H-height)/2;
  growRect(ctx, x0, top-123*u, 14*u, 78*u, kin(S, .05, .4)*fo(S), 'd', '#d95732');
  label(ctx, S, tx(S, 1), x0+40*u, top-84*u, 52, S.colors[1], { align: 'left', maxWidth: (cw-40*u)/W });
  label(ctx, S, title, x0, H/2, 136, S.colors[0], { ...style, align: 'left', maxWidth: cw/W });
  growRect(ctx, x0, H-top+44*u, cw, 5*u, kin(S, .48, .7)*fo(S), 'l', S.colors[1]);
}

export function lessonCard(ctx, S, kind) {
  const { W, H, u } = S;
  const [main, accent, , muted] = S.colors;
  const { cw, x0 } = area(frame(S));
  if (kind === 'formula') {
    graphPaper(ctx, S);
    const y = H*.49;
    label(ctx, S, tx(S, 0), W/2, y-170*u, 50, accent, { upper:true, spacing:.12 });
    label(ctx, S, tx(S, 1), W/2, y, 156, main, {font:'Space Grotesk',delay:.55});
    label(ctx, S, tx(S, 2), W/2, y+164*u, 48, muted, {weight:500,delay:.85});
    return;
  }
  const fact = kind === 'fact';
  const style = { font: fact ? 'Playfair Display' : 'Inter', size: fact ? 108 : 88, weight: 700 };
  const text = wrapO(ctx, S, tx(S, 1), style, cw/W);
  const height = measure(ctx, S, text, style).h;
  const y = H/2 - (fact ? 0 : 54*u);
  const top = y-height/2;
  growRect(ctx, x0, top-136*u, cw, 5*u, kin(S, .1, .48)*fo(S), 'l', accent);
  label(ctx, S, tx(S, 0), x0, top-73*u, 48, accent, { align:'left', upper:true, spacing:.09 });
  label(ctx, S, text, x0, y, style.size, main, { ...style, align:'left', maxWidth:cw/W, delay:.46 });
  const bottom = y+height/2+47*u;
  if (fact) {
    growRect(ctx, x0, bottom, cw, 5*u, kin(S, .18, .58)*fo(S), 'r', accent);
  } else {
    growRect(ctx, x0, bottom, cw, 118*u, kin(S, 2.16, .35)*fo(S), 'l', accent);
    label(ctx, S, tx(S, 2), x0+32*u, bottom+59*u, 67, '#ffffff',
      { align:'left', maxWidth:(cw-64*u)/W, delay:2.32, anim:'up' });
  }
}

function emblem(ctx, S, victory) {
  const { W, H, u } = S;
  piece(ctx, { x:W/2-125*u, y:H/2-384*u, w:250*u, h:212*u }, c => {
    c.translate(W/2, H/2-270*u);
    const k = kin(S, .05, .52);
    c.globalAlpha = k*fo(S);
    c.scale(u*k,u*k);
    c.fillStyle = S.colors[1];
    c.beginPath();
    const outline = victory
      ? [[-118,-70],[-50,-21],[0,-100],[50,-21],[118,-70],[82,57],[-82,57]]
      : [[-108,-92],[-41,-46],[0,-65],[41,-46],[108,-92],[82,12],[38,45],[27,88],[-27,88],[-38,45],[-82,12]];
    for (const [x,y] of outline) c.lineTo(x,y);
    c.closePath(); c.fill();
    if (victory) c.fillRect(-82,74,164,14);
    else {
      c.fillStyle = '#271d1c';
      for (const side of [-1,1]) {
        c.beginPath(); c.moveTo(12*side,1); c.lineTo(62*side,-21); c.lineTo(46*side,13); c.lineTo(16*side,19); c.fill();
      }
    }
  });
}

export function gamingCard(ctx, S, mode) {
  const { W, H, u } = S;
  const { cw, x0 } = area(frame(S));
  const [main, accent, , detail] = S.colors;
  const grid = mode === 'grid', stream = mode === 'stream';
  if (grid) {
    photo(ctx, S, 'downtown', 0, 0, W, H);
    growRect(ctx, 0, 0, W, H, 1, 'l', '#090820', 0, .68);
    piece(ctx, { x:0, y:H*.73, w:W, h:H*.27 }, c => {
      c.strokeStyle = accent;
      c.globalAlpha = .6*kin(S, .3, .7)*fo(S);
      c.lineWidth = 2.5*u;
      c.beginPath();
      for (let i=-18; i<=18; i++) {
        c.moveTo(W*(.5+i*.03),H*.73); c.lineTo(W*(.5+i*.16),H);
      }
      for (let i=0; i<10; i++) {
        const y = H*(.73+.27*((i+S.t%1)/10)**2);
        c.moveTo(0,y); c.lineTo(W,y);
      }
      c.stroke();
    });
  } else if (stream) {
    piece(ctx, { x:x0, y:H*.68, w:cw, h:170*u }, c => {
      c.fillStyle = accent;
      const step = cw/65;
      for (let i=0;i<65;i++) {
        const envelope = Math.sin(Math.PI*i/65);
        const h = u*(8+126*envelope*Math.abs(Math.sin(i*.92+S.t*3)*Math.cos(i*.18-S.t*2)));
        c.globalAlpha = kin(S,i*.009,.32)*fo(S)*(.5+.5*envelope);
        c.fillRect(x0+step*i,H*.75-h/2,step*.48,h);
      }
    });
  } else emblem(ctx, S, mode === 'victory');
  const title = mode === 'boss' ? 1 : 0;
  const y = H/2 + (grid || stream ? -44 : 87)*u;
  label(ctx,S,tx(S,grid ? 2 : 1-title),W/2,y-164*u,46,accent,{upper:true,spacing:.1});
  label(ctx,S,tx(S,title),W/2,y,206,main,{font:'Anton',weight:400,upper:true,delay:.38});
  label(ctx,S,tx(S,grid ? 1 : 2),W/2,y+168*u,49,detail,{delay:.58,weight:600});
}

function social(ctx, S) {
  const { W, H, u } = S;
  const swipe = S.params.swipe;
  piece(ctx, {x:W/2-100*u,y:H/2-323*u,w:200*u,h:200*u}, c => {
    c.translate(W/2,H/2-220*u - 18*u*Math.sin(S.t*4));
    c.scale(u,u);
    c.globalAlpha = kin(S,.1,.4)*fo(S);
    c.lineWidth = 14;
    c.lineJoin = c.lineCap = 'round';
    c.strokeStyle = S.colors[1];
    if (!swipe) c.rotate(Math.PI/4);
    c.beginPath(); c.moveTo(-68,0); c.lineTo(0,-68); c.lineTo(68,0);
    c.moveTo(0,-68); c.lineTo(0,78); c.stroke();
  });
  label(ctx,S,tx(S,0),W/2,H/2,156,S.colors[0],{font:'Space Grotesk',weight:800});
  label(ctx,S,tx(S,1),W/2,H/2+150*u,53,S.colors[1],{delay:.54});
}

function logo(ctx, S) {
  const { W, H, u } = S;
  const edge = 302*u;
  const y = H*.43;
  const reveal = kin(S,.05,.55)*fo(S);
  growRect(ctx, W/2-edge/2, y-edge/2, edge/2, edge, reveal, 'u', S.colors[1]);
  growRect(ctx, W/2, y-edge/2, edge/2, edge, reveal, 'd', S.colors[0]);
  animText(ctx, S, tx(S, 0), W/2, y, { font: 'Space Grotesk', weight: 800, size: 142,
    maxWidth: edge*.85/W, color: '#ffffff', anim: 'fade', delay: .44 });
  animText(ctx, S, tx(S, 1), W/2, y+237*u, { font: 'Inter', weight: 750, size: 61,
    maxWidth: .8, color: S.colors[0], anim: 'fade', delay: .66 });
}

function chapter(ctx, S) {
  const { W, H, u } = S;
  const tall = W <= H;
  const left = tall ? W*.1 : W*.445;
  const y = tall ? H*.66 : H*.5;
  const w = tall ? W : W*.38, h = tall ? H*.46 : H;
  photo(ctx, S, 'alpine', 0, 0, w, h);
  growRect(ctx, 0, 0, w, h, 1, 'l', '#0c2133', 0, .52);
  label(ctx, S, tx(S,0), w/2, h/2, 320, S.colors[0],
    { font:'Anton', weight:400, maxWidth:w*.75/W, delay:.44 });
  const maxWidth = (W-left-W*.065)/W;
  growRect(ctx, left, y-151*u, 128*u, 10*u, kin(S,.36,.48)*fo(S), 'l', S.colors[1]);
  label(ctx, S, tx(S,1), left, y-29*u, 112, S.colors[0], { align:'left', maxWidth, delay:.42 });
  label(ctx, S, tx(S,2), left, y+93*u, 50, S.colors[2], { align:'left', maxWidth, delay:.68 });
}

function countdown(ctx, S) {
  const count = Math.max(1, Math.min(99, parseInt(tx(S, 0), 10) || 3));
  const span = S.d*.8;
  const index = Math.floor(S.t/span*count);
  const number = index < count ? String(count-index).padStart(2, '0') : tx(S, 1);
  const { W, H, u } = S;
  piece(ctx, { x: W/2-376*u, y: H/2-376*u, w: 752*u, h: 752*u }, c => {
    c.translate(W/2,H/2);
    c.scale(u,u);
    for (let i=0;i<60;i++) {
      c.fillStyle = i/60 < S.t/span ? S.colors[1] : S.colors[2];
      c.globalAlpha = fo(S)*(i/60 < S.t/span ? 1 : .34);
      c.fillRect(-5,-376,10,i%5 === 0 ? 68 : 33);
      c.rotate(Math.PI/30);
    }
  });
  label(ctx,S,number,W/2,H/2,316,S.colors[0],{font:'Anton',weight:400,upper:true,maxWidth:520*u/W,anim:'fade',delay:0,inDur:.12});
}

function endCards(ctx, S) {
  const f = frame(S), { x0, cw } = area(f);
  const { H, u } = S;
  const gap = 44*u;
  const stacked = f.tall || f.square;
  const w = Math.min(stacked ? cw*.8 : (cw-gap)/2, H*(stacked ? .20 : .32)*16/9);
  const h = w*9/16;
  const left = x0 + (cw-(stacked ? w : w*2+gap))/2;
  const top = H*.30;
  animText(ctx, S, tx(S, 0), S.W/2, H*.17, { font: 'Inter', weight: 800, size: 88,
    maxWidth: cw/S.W, color: S.colors[0], anim: 'fade', delay: .12 });
  for (let i=0; i<2; i++) {
    const x = left + (stacked ? 0 : i*(w+gap));
    const y = top + (stacked ? i*(h+92*u) : 0);
    const progress = kin(S, .3+i*.15, .38)*fo(S);
    growRect(ctx, x, y, w, h, progress, 'l', S.colors[3]);
    const pair = tx(S,3) ? ['highway','dusk'] : ['venice','shore'];
    photo(ctx, S, pair[i], x, y, w, h, .35+i*.15,i);
    growRect(ctx, x, y, w, 5*u, progress, 'l', S.colors[1]);
    animText(ctx, S, tx(S, i+1), x, y+h+36*u, { font: 'Inter', weight: 650, size: 42, align: 'left',
      maxWidth: w/S.W, color: S.colors[0], anim: 'fade', delay: .58+i*.15 });
  }
  if (tx(S, 3)) animText(ctx, S, tx(S, 3), S.W/2, H*.91, { font: 'Inter', weight: 600, size: 42,
    maxWidth: cw/S.W, color: S.colors[1], anim: 'fade', delay: .9 });
}

export const EDITORIAL_TITLES = [
  ['chalk-lesson', 'Chalk Lesson', ['Working with formulas','Lesson 01'], (ctx,S) => chalkLesson(ctx,S,'lesson')],
  ['logo-slate', 'Brand Slate', ['AB', 'Your brand'], logo],
  ['chapter-slate', 'Chapter Slate', ['02', 'Chapter Two', 'Working with formulas'], chapter],
  ['timer-slate', 'Countdown Slate', ['3', 'Go'], countdown],
  ['lesson-slate', 'Lesson Slate', ['Working with formulas', 'Lesson 01'], lesson],
  ['social-slate', 'Social Slate', ['Share this video', 'If it helped, pass it along'], social],
  ['endcards-slate', 'End Screen Slate', ['Thanks for watching', 'Latest episode', 'From the archive', 'Subscribe for new episodes'], endCards],
].map(([id, name, texts, draw]) => ({
  id, name, texts, draw, cat: 'Sequences', seq: true, colors: [ink, teal, slate, '#293946'], dur: 6,
  font: 'Inter',
}));
