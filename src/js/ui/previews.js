// Library card previews: sample scenes, template thumbnails and hover animations.
import { samplePair, previewFrame } from './preview-media.js';
export { postersReady } from './preview-media.js';
import { transitionById } from '../templates/transitions.js';
import { effectById, filterById } from '../templates/effects.js';
import { Compositor, drawTemplateTo } from '../engine/renderer.js';
import { previewColors, previewFont } from '../brand.js';
import { titleById } from '../templates/titles.js';
import { elementById, backgroundById } from '../templates/elements.js';
import { packById } from '../templates/packs.js';

const PW = 320, PH = 180;

let glc = null;
function gl() {
  if (!glc) {
    const cv = document.createElement('canvas');
    glc = new Compositor(cv);
    glc.setSize(PW, PH);
  }
  return glc;
}

export function makeThumbCanvas(width = PW, height = Math.round(width * PH / PW)) {
  const c = document.createElement('canvas');
  c.width = width; c.height = height;
  return c;
}

// Draw one frame of a library item into a 2D canvas.
export function plainBacking(item) {
  if (item.emoji) return '#ffffff';
  if (item.id.startsWith('pro-')) {
    const id = item.id.replace(/-end$/, '');
    if (id === 'pro-number') return '#18181b';
    if (id === 'pro-agenda') return '#f7f7fb';
    const base = packById('intro-' + id)?.layers.find(l => l.kind === 'background');
    if (base) return base.colors?.[0] || backgroundById(base.id)?.colors[0];
  }
  if (item.cat === 'Callouts' || ['Annotate','Arrows','Shapes'].includes(item.cat)) {
    return ['el-tooltip','el-spot-focus'].includes(item.id) ? '#dde4e8' : '#263241';
  }
}

export function drawPreview(canvas, kind, id, t, dur, texts, motionTime, pair) {
  const ctx = canvas.getContext('2d');
  const W = canvas.width, H = canvas.height;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalAlpha = 1; ctx.filter = 'none'; ctx.globalCompositeOperation = 'source-over';
  if (kind === 'transition') {
    const g = gl();
    const p = Math.min(1, Math.max(0, (t % 2.4) / 1.8));
    pair ||= samplePair(transitionById(id));
    const a = previewFrame(pair, 0, motionTime), b = previewFrame(pair, 1, motionTime);
    if (!a || !b) return;
    g.previewTransition(id, a, b, p);
    ctx.drawImage(g.canvas, 0, 0, W, H);
    return;
  }
  if (kind === 'effect' || kind === 'filter') {
    const g = gl();
    pair ||= samplePair(kind === 'filter' ? filterById(id) : effectById(id));
    const source = previewFrame(pair, 0, motionTime);
    if (!source) return;
    g.previewEffect(kind, id, source, t);
    ctx.drawImage(g.canvas, 0, 0, W, H);
    return;
  }
  if (kind === 'pack') {
    const pack = packById(id);
    drawPack(ctx, pack, t, texts, !pack?.authored && pair && previewFrame(pair, 0, motionTime, true));
    return;
  }
  const tpl = kind === 'title' ? titleById(id) : kind === 'element' ? elementById(id) : backgroundById(id);
  if (!tpl) return;
  const colors = previewColors(tpl.colors || [], kind, id);
  if (kind === 'background') ctx.clearRect(0, 0, W, H);
  else if (plainBacking(tpl)) {
    ctx.fillStyle = plainBacking(tpl);
    ctx.fillRect(0, 0, W, H);
  } else {
    const source = previewFrame(pair || samplePair(tpl), 0, motionTime, true);
    // These designs already provide a backing or contrast shade.
    const panel = tpl.art || tpl.vector || tpl.selfBacked || /^(open|lt)-(index|briefing)$/.test(id);
    drawSample(ctx, source, panel ? null : colors[0], kind === 'element');
  }
  const d = dur || tpl.dur || 5;
  if (kind === 'element' && !tpl.vector && !tpl.art) {
    const S = { W: PW, H: PH, u: PH / 1080, t, d, texts: tpl.texts || [], colors, font: null, scale: 1, params: {} };
    zoomedSticker(ctx, tpl, S);
    return;
  }
  if (kind === 'title' || tpl.vector || tpl.art) {
    const params = { texts: texts || tpl.texts, colors, font: previewFont() };
    const layer = renderLayer(W, H, { type: kind, template: id, params, start: 0, duration: d }, t);
    ctx.drawImage(layer, 0, 0);
    return;
  }
  ctx.save();
  try { tpl.draw(ctx, { W, H, u: H/1080, t, d, texts: [], colors, scale: 1, params: {} }); }
  finally { ctx.restore(); }
}

// Tone the sample only. Never recolor the title, its own backing panels or
// transition/filter comparisons. A constant shade avoids pumping as video moves.
export function sampleShade(color) {
  if (!/^#[0-9a-f]{6}$/i.test(color)) return '#000b';
  const [r,g,b] = color.match(/[a-f0-9]{2}/gi).map(hex => {
    const c = parseInt(hex,16)/255;
    return c <= 0.04045 ? c/12.92 : ((c+0.055)/1.055)**2.4;
  });
  const light = r*0.2126 + g*0.7152 + b*0.0722;
  // Bound the worst case even over solid white or black. Use whichever
  // direction gives the text more headroom at a 4.5:1 contrast target.
  const encode = c => c <= 0.0031308 ? c*12.92 : 1.055*c**(1/2.4)-0.055;
  if (light > 0.179) {
    const opacity = Math.min(1, 1.01 - encode(Math.max(0, (light+0.05)/4.5-0.05)));
    return 'rgba(0,0,0,' + opacity + ')';
  }
  const opacity = Math.min(1, encode((light+0.05)*4.5-0.05)+0.01);
  return 'rgba(255,255,255,' + opacity + ')';
}

function drawSample(ctx, source, foreground, sticker = false) {
  const {width, height} = ctx.canvas;
  ctx.fillStyle = '#23272b';
  ctx.fillRect(0,0,width,height);
  if (source) {
    const w = source.videoWidth || source.naturalWidth || source.width;
    const h = source.videoHeight || source.naturalHeight || source.height;
    const scale = Math.max(width/w, height/h);
    ctx.drawImage(source,(width-w*scale)/2,(height-h*scale)/2,w*scale,h*scale);
  }
  if (foreground === null) return;
  ctx.fillStyle = sticker ? 'rgba(0,0,0,0.4)' : sampleShade(foreground);
  ctx.fillRect(0,0,width,height);
}

export const PREVIEW_W = PW;
export const PREVIEW_H = PH;

// Composite every visual layer of an intro/outro pack, with its placement.
// Render lettering at the requested resolution instead of enlarging a thumbnail.
const layers = new Map();
function renderLayer(W, H, clip, t) {
  const key = W + 'x' + H;
  if (!layers.has(key)) layers.set(key, makeThumbCanvas(W,H));
  const layer = layers.get(key);
  drawTemplateTo(layer.getContext('2d'), clip, W, H, t);
  return layer;
}
function drawPack(ctx, pk, t, texts, sample) {
  const {width: W, height: H} = ctx.canvas;
  let firstTitle = true;
  if (!pk) return;
  ctx.fillStyle = '#000'; ctx.fillRect(0, 0, W, H);
  // In the optional footage view preview the editable layers over a sample.
  // Start-screen cards and the original view always keep the actual background.
  if (sample) {
    const title = pk.layers.find(l => l.kind === 'title');
    const palette = title?.colors || titleById(title?.id)?.colors || [];
    const fg = previewColors(palette, 'title', title?.id)[0];
    drawSample(ctx, sample, fg);
  }
  for (const L of pk.layers) {
    if (L.kind === 'audio' || (sample && L.kind === 'background')) continue;
    const at = L.at || 0, dur = L.dur ?? pk.dur - at;
    if (t < at || t >= at + dur) continue;
    const tpl = L.kind === 'title' ? titleById(L.id) : L.kind === 'element' ? elementById(L.id) : backgroundById(L.id);
    if (!tpl) continue;
    const override = L.kind === 'title' && firstTitle && texts;
    if (L.kind === 'title') firstTitle = false;
    const params = { texts: override || L.texts || tpl.texts, colors: previewColors(L.colors || tpl.colors, L.kind, L.id), ...(L.params || {}) };
    if (L.kind === 'title' && previewFont()) params.font = previewFont();
    const layer = renderLayer(W, H, { type: L.kind, template: L.id, params, start: at, duration: dur }, t);
    ctx.save();
    ctx.translate(W / 2 + (L.x || 0) * W, H / 2 + (L.y || 0) * H);
    ctx.scale(L.scale || 1, L.scale || 1);
    ctx.drawImage(layer, -W / 2, -H / 2);
    ctx.restore();
  }
}

// Stickers are often small; enlarge the drawn part so the card shows it clearly.
let stickerCv = null;
const stickerZoom = new Map(); // id -> [x, y, w, h] crop, measured once at mid-animation
function zoomedSticker(ctx, tpl, S) {
  stickerCv ||= document.createElement('canvas');
  stickerCv.width = PW; stickerCv.height = PH;
  const sc = stickerCv.getContext('2d', { willReadFrequently: true });
  const draw = (t) => { sc.setTransform(1, 0, 0, 1, 0, 0); sc.clearRect(0, 0, PW, PH); sc.save(); try { tpl.draw(sc, { ...S, t }); } catch (e) { console.error(e); } sc.restore(); };
  if (!stickerZoom.has(tpl.id)) {
    let x0 = PW, y0 = PH, x1 = -1, y1 = -1;
    for (const f of [0.35, 0.55, 0.75]) {
      draw(S.d * f);
      const px = sc.getImageData(0, 0, PW, PH).data;
      for (let y = 0; y < PH; y++) for (let x = 0; x < PW; x++) if (px[(y * PW + x) * 4 + 3] > 20) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
    }
    let box = [0, 0, PW, PH];
    if (x1 > x0) {
      const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
      const z = Math.min(3, Math.max(1, Math.min(PW * 0.75 / (x1 - x0 + 1), PH * 0.75 / (y1 - y0 + 1))));
      const w = PW / z, hh = PH / z;
      box = [Math.min(Math.max(0, cx - w / 2), PW - w), Math.min(Math.max(0, cy - hh / 2), PH - hh), w, hh];
    }
    stickerZoom.set(tpl.id, box);
  }
  draw(S.t);
  const [bx, by, bw, bh] = stickerZoom.get(tpl.id);
  ctx.drawImage(stickerCv, bx, by, bw, bh, 0, 0, ctx.canvas.width, ctx.canvas.height);
}
