import { animText, kin, fo, tx, piece, ease } from './scenekit.js';

// Original pixel art. 1 is the shadow, 2 the main enamel, 3 the highlight.
const trophy = [
  '...33333333333...', '...32222222221...', '.222222333222222.',
  '.2.32233222221.1.', '.2.32222222221.1.', '.222322222221111.',
  '...12222222221...', '....122222221....', '.....1122211.....',
  '.......321.......', '......33221......', '.....2222221.....',
  '....111111111....', '....122222221....',
];
const golem = [
  '...11111111111...', '..1222333332221..', '.122222222222211.',
  '.122111111111211.', '11211111111111211', '12213321112331221',
  '12211222122211221', '11211111111111211', '.122221111122221.',
  '..1112222222111..', '...12121112121...', '...12121112121...',
  '....111111111....',
];
const pad = [
  '...2222.....2222...', '..233332222233332..', '.23333333333333332.',
  '.23311333333332332.', '2331111333333232332', '2333113311133323332',
  '2333333333333333332', '2333322222222233332', '233321.......123332',
  '23321.........12332', '.221...........122.',
];

function sprite(ctx,S,rows,centerY) {
  const {W,u,colors} = S;
  const size = 16*u, w = size*rows[0].length, h = size*rows.length;
  piece(ctx,{x:(W-w)/2,y:centerY-h/2,w,h},c=>{
    const k = kin(S,.05,.48,ease.outBack);
    c.translate(W/2, centerY + Math.round(Math.sin(S.t*3)*.6)*size);
    c.scale(k,k);
    c.globalAlpha = fo(S);
    const palette = [null,colors[2],colors[1],colors[0]];
    rows.forEach((row,y)=>[...row].forEach((pixel,x)=>{
      if (pixel === '.') return;
      c.fillStyle = palette[pixel];
      c.fillRect(x*size-w/2,y*size-h/2,size+.4,size+.4);
    }));
  });
}

function pixelLabel(ctx,S,index,y,size,color,delay) {
  animText(ctx,S,tx(S,index),S.W/2,y,{
    font:'Press Start 2P',weight:400,size,color,upper:true,maxWidth:.84,
    anim:'fade',delay,inDur:.28,outDur:.28,stagger:0,
  });
}

function headline(ctx,S,index,y,size) {
  animText(ctx,S,tx(S,index),S.W/2,y,{
    font:'Bangers',weight:400,size,color:S.colors[0],spacing:.035,upper:true,maxWidth:.83,
    stroke:{color:'#130f26',width:8},extrude:S.colors[2],
    anim:'mask',delay:.34,inDur:.43,outDur:.32,
  });
}

export function arcadeCard(ctx,S,mode) {
  const {W,H,u,colors} = S;
  const mid = H/2;
  if (mode === 'grid') {
    // Keep the type in the sky above the bright horizon.
    pixelLabel(ctx,S,2,H*.083,35,colors[0],.1);
    headline(ctx,S,0,H*.227,192);
    pixelLabel(ctx,S,1,H*.78,34,colors[0],.62);
    const w = Math.min(W*.84,1320*u);
    piece(ctx,{x:(W-w)/2,y:H*.59,w,h:60*u},c=>{
      const cell = w/44;
      c.globalAlpha = fo(S)*kin(S,.3,.45);
      c.fillStyle = colors[1];
      for (let i=0;i<44;i++) c.fillRect((W-w)/2+i*cell,H*.59+(i%2)*cell,cell,cell);
    });
    return;
  }
  const won = mode === 'victory', boss = mode === 'boss';
  sprite(ctx,S,won ? trophy : boss ? golem : pad,mid-288*u);
  if (won) {
    piece(ctx,{x:0,y:0,w:W,h:H},c=>{
      c.globalAlpha = kin(S,.25,.55)*fo(S);
      for (let i=0;i<55;i++) {
        const x=((i*173)%97)/97;
        const y=(i*.381+S.t*.23)%1;
        if (x>.08 && x<.92 && y>.35 && y<.82) continue;
        c.fillStyle = colors[i%3];
        c.fillRect(W*x,H*y,10*u,22*u);
      }
    });
  }
  pixelLabel(ctx,S,boss ? 0 : 1,mid-86*u,36,colors[1],.24);
  headline(ctx,S,boss ? 1 : 0,mid+59*u,210);
  pixelLabel(ctx,S,2,mid+233*u,33,colors[0],.72);
  if (won) return;
  const w = Math.min(W*.69,1030*u);
  piece(ctx,{x:(W-w)/2,y:mid+314*u,w,h:40*u},c=>{
    c.globalAlpha = fo(S);
    const step = w/24;
    for (let i=0;i<24;i++) {
      const lit = boss ? i < 24*kin(S,.58,1.2) : (24+Math.floor(S.t*10)-i)%24 < 6;
      c.fillStyle = lit ? colors[1] : colors[2];
      c.fillRect((W-w)/2+i*step,mid+314*u,step*.82,40*u);
    }
  });
}
