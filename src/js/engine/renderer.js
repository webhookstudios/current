import { images } from './media.js';
// WebGL2 compositor: places each clip into a frame-sized layer (transform, crop, chroma key),
// grades it, runs its effects, mixes transitions and blends layers bottom to top.
import { TRANSITION_HEADER, transitionById } from '../templates/transitions.js';
import { EFFECT_HEADER, GRADE_SHADER, GRADE_KEYS, effectById, filterById } from '../templates/effects.js';
import { titleById } from '../templates/titles.js';
import { elementById, backgroundById } from '../templates/elements.js';
import { mattes, imageMatte, revealAt, shutterSamples, matteGLSL, shutterGLSL } from './motion-fx.js';
import { animDelta } from '../templates/anims.js';
import { beginParts, endParts } from '../templates/textfx.js';
import { visualSource, visualStack, sortedByTrack, localTime, zoomAt } from './scene.js';
import { hexToRgb } from '../util.js';
import { transformAt } from './keyframes.js';

const VS_QUAD = `#version 300 es
in vec2 aPos; out vec2 vUv;
void main(){ vUv = aPos; gl_Position = vec4(aPos * 2.0 - 1.0, 0.0, 1.0); }`;

const VS_PLACE = `#version 300 es
in vec2 aPos;
uniform mat3 uM; uniform vec2 uRes; uniform vec4 uCrop; uniform vec2 uFlip;
out vec2 vUv; out vec2 vQuad;
void main(){
  vQuad = aPos;
  vec2 local = mix(uCrop.xy, vec2(1.0) - uCrop.zw, aPos);
  vec3 p = uM * vec3(local, 1.0);
  vec2 c = p.xy / uRes * 2.0 - 1.0;
  gl_Position = vec4(c.x, -c.y, 0.0, 1.0);
  vUv = vec2(uFlip.x > 0.5 ? 1.0 - local.x : local.x, uFlip.y > 0.5 ? 1.0 - local.y : local.y);
}`;

const placementShader = (blur) => `#version 300 es
precision highp float;
uniform sampler2D uTex; uniform float uOpacity; uniform float uPremult;
uniform int uKey; uniform vec3 uKeyCol; uniform float uSim, uSmooth, uSpill;
uniform int uShape; uniform float uAspect; uniform float uBorderW; uniform vec3 uBorderCol;
${blur ? '' : 'in vec2 vUv; in vec2 vQuad;'} out vec4 o;
// Signed distance to the clip's shape, in units of its height (negative inside).
float shapeDist(vec2 vQuad){
  vec2 q = (vQuad - 0.5) * vec2(uAspect, 1.0);
  if (uShape == 2) return length(q) - 0.5 * min(uAspect, 1.0);
  vec2 hb = vec2(0.5 * uAspect, 0.5);
  float r = uShape == 1 ? 0.12 * min(uAspect, 1.0) : 0.0;
  vec2 d = abs(q) - hb + r;
  return length(max(d, 0.0)) + min(max(d.x, d.y), 0.0) - r;
}
vec2 cbcr(vec3 c){ return vec2(-0.168736*c.r - 0.331264*c.g + 0.5*c.b, 0.5*c.r - 0.418688*c.g - 0.081312*c.b); }
float luma(vec3 c){ return dot(c, vec3(0.299, 0.587, 0.114)); }
${matteGLSL}
vec4 placed(vec2 vUv, vec2 vQuad){
  vec4 c = texture(uTex, vUv);
  if (uPremult < 0.5) c.rgb *= c.a;
  if (uKey == 1) {
    vec3 rgb = c.a > 0.0 ? c.rgb / c.a : c.rgb;
    float d = distance(cbcr(rgb), cbcr(uKeyCol));
    float a = smoothstep(uSim, uSim + uSmooth, d);
    float sp = 1.0 - smoothstep(uSim, uSim + uSmooth + 0.25, d);
    vec3 desat = vec3(luma(rgb));
    // suppress the key colour's dominant channel bleeding onto edges
    vec3 k = uKeyCol;
    if (k.g >= k.r && k.g >= k.b) rgb.g = mix(rgb.g, min(rgb.g, max(rgb.r, rgb.b)), uSpill * sp * 2.0);
    else if (k.b >= k.r) rgb.b = mix(rgb.b, min(rgb.b, max(rgb.r, rgb.g)), uSpill * sp * 2.0);
    else rgb = mix(rgb, desat, uSpill * sp);
    c = vec4(rgb * c.a * a, c.a * a);
  }
  if (uShape > 0 || uBorderW > 0.0) {
    float d = shapeDist(vQuad);
    float aa = max(fwidth(d), 1e-4);
    float inside = 1.0 - smoothstep(-aa, aa, d);
    if (uBorderW > 0.0) {
      float ring = smoothstep(-uBorderW - aa, -uBorderW + aa, d);
      c = mix(c, vec4(uBorderCol, 1.0), ring);
    }
    c *= inside;
  }
  return c * coverage(vQuad);
}
${blur ? shutterGLSL : 'void main(){ o = placed(vUv,vQuad) * uOpacity; }'}`;

const FS_COPY = `#version 300 es
precision highp float; uniform sampler2D uTex; in vec2 vUv; out vec4 o;
void main(){ o = texture(uTex, vUv); }`;

const FS_BLEND = `#version 300 es
precision highp float;
uniform sampler2D uBase; uniform sampler2D uTop; uniform int uMode;
in vec2 vUv; out vec4 o;
vec3 ov(vec3 b, vec3 t){ return mix(2.0*b*t, 1.0 - 2.0*(1.0-b)*(1.0-t), step(0.5, b)); }
void main(){
  vec4 B = texture(uBase, vUv), T = texture(uTop, vUv);
  if (T.a <= 0.0) { o = B; return; }
  vec3 b = B.a > 0.0 ? B.rgb / B.a : vec3(0.0), t = T.rgb / T.a;
  vec3 m;
  if (uMode == 1) m = b * t;
  else if (uMode == 2) m = 1.0 - (1.0 - b) * (1.0 - t);
  else if (uMode == 3) m = ov(b, t);
  else if (uMode == 4) m = min(b + t, 1.0);
  else if (uMode == 5) m = min(b, t);
  else if (uMode == 6) m = max(b, t);
  else if (uMode == 7) m = abs(b - t);
  else if (uMode == 8) m = ov(t, b);
  else m = t;
  vec3 mixed = mix(t, m, B.a);
  o = vec4(mixed * T.a + B.rgb * (1.0 - T.a), T.a + B.a * (1.0 - T.a));
}`;

export const BLEND_MODES = ['normal', 'multiply', 'screen', 'overlay', 'add', 'darken', 'lighten', 'difference', 'soft light'];

function ortho3(tx, ty, rot, sx, sy) {
  // pixel transform: translate(tx,ty) * rotate(rot) * scale(sx,sy) * translate(-0.5,-0.5); column-major mat3
  const c = Math.cos(rot), s = Math.sin(rot);
  const a = c * sx, b = s * sx, cc = -s * sy, d = c * sy;
  const e = tx - 0.5 * a - 0.5 * cc, f = ty - 0.5 * b - 0.5 * d;
  return new Float32Array([a, b, 0, cc, d, 0, e, f, 1]);
}

export function clipPlacement(clip, t, W, H, sw, sh) {
  const tf = transformAt(clip, t);
  const ad = animDelta(clip, localTime(clip, t));
  const fit = Math.min(W / sw, H / sh);
  const sc = (tf.scale ?? 1) * ad.scale;
  let w = sw * fit * sc * ad.scaleX, h = sh * fit * sc;
  let cx = W / 2 + ((tf.x || 0) + ad.x) * W, cy = H / 2 + ((tf.y || 0) + ad.y) * H;
  // zoom to area: move the chosen rectangle of the frame toward the middle and scale it up to fill it
  const z = zoomAt(clip, localTime(clip, t));
  if (z) {
    const s = 1 + (Math.min(1 / z.w, 1 / z.h) - 1) * z.k;
    const rx = (z.x + z.w / 2) * W, ry = (z.y + z.h / 2) * H;
    cx = (cx - rx) * s + rx + (W / 2 - rx) * z.k;
    cy = (cy - ry) * s + ry + (H / 2 - ry) * z.k;
    w *= s; h *= s;
  }
  const rot = (((tf.rotation || 0) + ad.rotation) * Math.PI) / 180;
  return { tf, ad, w, h, cx, cy, rot };
}

export class Compositor {
  constructor(canvas) {
    this.canvas = canvas;
    const gl = canvas.getContext('webgl2', { alpha: false, antialias: false, premultipliedAlpha: true, preserveDrawingBuffer: true });
    if (!gl) throw new Error('WebGL2 is not available.');
    this.gl = gl;
    this.programs = new Map();
    this.free = [];
    this.textures = new Map(); // key -> { tex, w, h, stamp }
    this.frameNo = 0;
    this.canvases = new Map(); // clipId -> canvas for template clips
    this.W = 0; this.H = 0;
    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), gl.STATIC_DRAW);
    this.vao = gl.createVertexArray();
    gl.bindVertexArray(this.vao);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    this.pPlace = this.program(VS_PLACE, placementShader(false));
    this.pCopy = this.program(VS_QUAD, FS_COPY);
    this.pBlend = this.program(VS_QUAD, FS_BLEND);
    this.pGrade = this.program(VS_QUAD, GRADE_SHADER);
    this.errors = [];
  }

  program(vs, fs) {
    const key = vs.length + ':' + fs;
    if (this.programs.has(key)) return this.programs.get(key);
    const gl = this.gl;
    const sh = (type, src) => {
      const s = gl.createShader(type);
      gl.shaderSource(s, src);
      gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s) + '\n' + src.split('\n').slice(-12).join('\n'));
      return s;
    };
    const p = gl.createProgram();
    gl.attachShader(p, sh(gl.VERTEX_SHADER, vs));
    gl.attachShader(p, sh(gl.FRAGMENT_SHADER, fs));
    gl.bindAttribLocation(p, 0, 'aPos');
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
    const prog = { p, u: new Map() };
    prog.loc = (n) => { if (!prog.u.has(n)) prog.u.set(n, gl.getUniformLocation(p, n)); return prog.u.get(n); };
    this.programs.set(key, prog);
    return prog;
  }

  safeProgram(vs, fs, label) {
    try { return this.program(vs, fs); } catch (e) {
      if (!this.errors.includes(label)) { this.errors.push(label); console.error('Shader failed:', label, e.message); }
      return null;
    }
  }

  setSize(w, h) {
    w = Math.max(2, Math.round(w / 2) * 2); h = Math.max(2, Math.round(h / 2) * 2);
    if (w === this.W && h === this.H) return;
    this.W = w; this.H = h;
    this.canvas.width = w; this.canvas.height = h;
    const gl = this.gl;
    for (const t of this.free) { gl.deleteTexture(t.tex); gl.deleteFramebuffer(t.fb); }
    this.free = [];
  }

  target() {
    const gl = this.gl;
    const t = this.free.pop();
    if (t && t.w === this.W && t.h === this.H) return t;
    if (t) { gl.deleteTexture(t.tex); gl.deleteFramebuffer(t.fb); }
    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA8, this.W, this.H);
    this.texParams(gl.LINEAR);
    const fb = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    return { tex, fb, w: this.W, h: this.H };
  }
  release(t) { if (t) this.free.push(t); }
  texParams(filter) {
    const gl = this.gl;
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  }

  bindTarget(t) {
    const gl = this.gl;
    gl.bindFramebuffer(gl.FRAMEBUFFER, t ? t.fb : null);
    gl.viewport(0, 0, this.W, this.H);
  }
  clear(t, r = 0, g = 0, b = 0, a = 0) {
    const gl = this.gl;
    this.bindTarget(t);
    gl.clearColor(r, g, b, a);
    gl.clear(gl.COLOR_BUFFER_BIT);
  }
  draw() { this.gl.drawArrays(this.gl.TRIANGLE_STRIP, 0, 4); }

  // Only live playback may skip a frame. Never wait synchronously for the GPU
  // or queue more full-frame effects when the previous draw is still running.
  previewReady() {
    const gl = this.gl;
    if (gl.isContextLost()) return false;
    if (!this.previewFence) return true;
    const status = gl.clientWaitSync(this.previewFence, 0, 0);
    if (status === gl.TIMEOUT_EXPIRED) return false;
    this.clearPreviewFence();
    return status !== gl.WAIT_FAILED;
  }

  markPreview() {
    const gl = this.gl;
    this.previewFence = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
  }

  clearPreviewFence() {
    if (this.previewFence) this.gl.deleteSync(this.previewFence);
    this.previewFence = null;
  }

  // Upload an element/canvas to a cached texture.
  upload(key, el, w, h, always) {
    const gl = this.gl;
    let e = this.textures.get(key);
    if (!e) {
      e = { tex: gl.createTexture(), w: 0, h: 0, ok: false };
      gl.bindTexture(gl.TEXTURE_2D, e.tex);
      this.texParams(gl.LINEAR);
      this.textures.set(key, e);
    }
    e.lastUsedFrame = this.frameNo;
    if (!always && e.ok && e.src === el) return e;
    gl.bindTexture(gl.TEXTURE_2D, e.tex);
    try {
      if (e.ok && e.w === w && e.h === h && el instanceof HTMLCanvasElement) {
        gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, gl.RGBA, gl.UNSIGNED_BYTE, el);
      } else {
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, el);
      }
      e.ok = true; e.w = w; e.h = h; e.src = el;
    } catch { /* not ready */ }
    return e;
  }
  dropTexture(key) {
    const e = this.textures.get(key);
    if (e) { this.gl.deleteTexture(e.tex); this.textures.delete(key); }
  }

  // Full-frame canvas for template-drawn clips.
  clipCanvas(id) {
    let c = this.canvases.get(id);
    if (!c) { c = document.createElement('canvas'); this.canvases.set(id, c); }
    c.__lastUsedFrame = this.frameNo;
    if (c.width !== this.W || c.height !== this.H) { c.width = this.W; c.height = this.H; }
    return c;
  }

  drawTemplate(clip, t, src) {
    const cv = this.clipCanvas(clip.id);
    const media = clip.params?.journal && src?.(visualSource(clip));
    let frame = media;
    if (media?.el instanceof ImageData) {
      // Native decoding returns pixels, sometimes at reduced preview resolution.
      const tmp = this.journalCanvas ||= document.createElement('canvas');
      if (tmp.width !== media.el.width) tmp.width = media.el.width;
      if (tmp.height !== media.el.height) tmp.height = media.el.height;
      tmp.getContext('2d').putImageData(media.el, 0, 0);
      frame = { el: tmp, w: tmp.width, h: tmp.height };
    } else if (media?.el?.videoWidth) {
      frame = { el: media.el, w: media.el.videoWidth, h: media.el.videoHeight };
    }
    return drawTemplateTo(cv.getContext('2d'), clip, cv.width, cv.height, t, null, frame) ? cv : null;
  }

  /*
   * Render the project at time t into the canvas (or keep result for readPixels).
   * src(clip) returns { el, w, h, live } for video/image clips.
   */
  render(project, t, src, opts = {}) {
    const gl = this.gl;
    this.frameNo++;
    this.motionFps = opts.fps || project.fps || 30;
    const [br, bg, bb] = hexToRgb(project.background || '#000000');
    let acc = this.target();
    this.clear(acc, br, bg, bb, 1);
    const byTrack = opts.byTrack || sortedByTrack(project);
    const stack = opts.stack || visualStack(project, t, byTrack);
    for (const { state } of stack) {
      if (opts.skip && ((state.a && opts.skip(state.a)) || (state.b && opts.skip(state.b)))) continue; // e.g. captions saved as a file only
      const single = state.a && !state.tr ? state.a : null;
      if (single && single.type === 'adjust') { acc = this.adjust(acc, single, t); continue; }
      let layer;
      if (single) layer = this.layer(single, t, src, project);
      else {
        const A = state.a && state.a.type !== 'adjust' ? this.layer(state.a, t, src, project) : null;
        const B = state.b && state.b.type !== 'adjust' ? this.layer(state.b, t, src, project) : null;
        layer = this.transition(A, B, state.p, state.tr.id);
        this.release(A); this.release(B);
      }
      if (!layer) continue;
      const blend = (single || state.b || state.a).blend || 'normal';
      acc = this.composite(acc, layer, blend);
      this.release(layer);
    }
    this.result = acc;
    if (!opts.offscreen) {
      this.bindTarget(null);
      gl.useProgram(this.pCopy.p);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, acc.tex);
      gl.uniform1i(this.pCopy.loc('uTex'), 0);
      gl.disable(gl.BLEND);
      this.draw();
    }
    this.release(acc);
    // Retain recently used media during scrubbing and free idle textures and
    // template backing stores even when the clip is still on the timeline.
    // A 4K canvas and its texture occupy about 64 MiB together. Evict
    // inactive templates by pixel cost as well as by age.
    const maxCanvases = Math.max(1, Math.floor(96 * 1024 * 1024 / (8 * this.W * this.H)));
    if (!opts.keepTextures && (this.frameNo % 30 === 0 || this.canvases.size > maxCanvases)) {
      const cutoff = this.frameNo - 120;
      for (const [key, entry] of this.textures) {
        if ((key.startsWith('c:') || key.startsWith('m:')) && entry.lastUsedFrame <= cutoff) this.dropTexture(key);
      }
      for (const [id, canvas] of this.canvases) {
        if (canvas.__lastUsedFrame <= cutoff ||
            (this.canvases.size > maxCanvases && canvas.__lastUsedFrame < this.frameNo)) {
          this.dropTexture('c:' + id);
          canvas.width = canvas.height = 0;
          this.canvases.delete(id);
        }
      }
    }
  }

  presentNative(pixels) {
    if (pixels.byteLength !== this.W * this.H * 4 || this.gl.isContextLost()) return false;
    const gl = this.gl;
    const out = this.target();
    gl.bindTexture(gl.TEXTURE_2D, out.tex);
    // Native readback already supplies the bottom row first, like readPixels.
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, this.W, this.H, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
    this.result = out;
    this.show(out);
    return true;
  }

  readPixels(out) {
    const gl = this.gl;
    this.bindTarget(this.result);
    out ||= new Uint8Array(this.W * this.H * 4);
    gl.readPixels(0, 0, this.W, this.H, gl.RGBA, gl.UNSIGNED_BYTE, out);
    return out;
  }

  layer(clip, t, src, project) {
    const gl = this.gl;
    let tex, sw, sh, premult = 0;
    if (clip.type === 'video' || clip.type === 'image') {
      const s = src(clip);
      if (!s || !s.el) return null;
      const key = clip.type === 'image' ? 'm:' + clip.mediaId : 'c:' + clip.id;
      const e = this.upload(key, s.el, s.w, s.h, clip.type === 'video' && !(s.el instanceof ImageData));
      if (!e.ok) return null;
      tex = e.tex; sw = s.w; sh = s.h;
    } else if (clip.type === 'title' || clip.type === 'element' || clip.type === 'background') {
      // Reuse only the artwork. Transforms, effects and transitions still run every frame.
      const key = 'c:' + clip.id;
      const tpl = templateOf(clip);
      const fit = clip.params?.fitTemplate && clip.duration > 0;
      const held = tpl?.still || (tpl?.held && !clip.params?.typeMotion &&
        tpl.held(localTime(clip,t) * (fit ? tpl.dur/clip.duration : 1), fit ? tpl.dur : clip.duration));
      const signature = held ? JSON.stringify([clip.template, clip.params]) : null;
      let e = this.textures.get(key);
      if (signature && e?.ok && e.signature === signature && e.w === this.W && e.h === this.H) {
        e.lastUsedFrame = e.src.__lastUsedFrame = this.frameNo;
      } else {
        const cv = this.drawTemplate(clip, t, src);
        if (!cv) return null;
        gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
        e = this.upload(key, cv, cv.width, cv.height, true);
        gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
        e.signature = signature;
      }
      tex = e.tex; sw = e.w; sh = e.h; premult = 1;
    } else return null;

    const W = this.W, H = this.H;
    const { tf, ad, w, h, cx, cy, rot } = clipPlacement(clip, t, W, H, sw, sh);
    const out = this.target();
    this.clear(out);
    const samples = shutterSamples(clip,t,this.motionFps,time => clipPlacement(clip,time,W,H,sw,sh));
    const P = samples ? (this.pShutter ||= this.program(VS_QUAD, placementShader(true))) : this.pPlace;
    gl.useProgram(P.p);
    if (samples) {
      gl.uniform1i(P.loc('uCount'),samples.count);
      gl.uniform4fv(P.loc('uRows[0]'),samples.rows);
    }
    const m = clip.anim?.matte;
    const reveal = revealAt(clip,t);
    let mode = m && reveal < 1 ? Math.max(0,mattes.findIndex(([id])=>id===m.mode)) : 0;
    if (mode && imageMatte(m)) {
      const img = m.mediaId && src({type:'image',mediaId:m.mediaId});
      if (img?.el) {
        gl.activeTexture(gl.TEXTURE1);
        const entry = this.upload('m:'+m.mediaId,img.el,img.w,img.h,false);
        gl.bindTexture(gl.TEXTURE_2D,entry.tex);
        if (!entry.ok) mode = 0;
      } else mode = 0;
    }
    gl.uniform1i(P.loc('uMatteImage'),mode >= 10 ? 1 : 0);
    gl.uniform1i(P.loc('uMatteMode'),mode);
    gl.uniform3f(P.loc('uMatte'),reveal,m?.feather ?? .02,m?.reverse ? 1 : 0);
    gl.uniformMatrix3fv(P.loc('uM'), false, ortho3(cx, cy, rot, w, h));
    gl.uniform2f(P.loc('uRes'), W, H);
    const cr = clip.crop || { l: 0, t: 0, r: 0, b: 0 };
    gl.uniform4f(P.loc('uCrop'), cr.l, cr.t, cr.r, cr.b);
    gl.uniform2f(P.loc('uFlip'), tf.flipH ? 1 : 0, tf.flipV ? 1 : 0);
    gl.uniform1f(P.loc('uOpacity'), (tf.opacity ?? 1) * (samples ? 1 : ad.opacity));
    gl.uniform1f(P.loc('uPremult'), premult);
    const shape = { rounded: 1, circle: 2 }[clip.shape] || 0;
    const qw = Math.abs(w) * (1 - (cr.l || 0) - (cr.r || 0)), qh = Math.abs(h) * (1 - (cr.t || 0) - (cr.b || 0));
    gl.uniform1i(P.loc('uShape'), shape);
    gl.uniform1f(P.loc('uAspect'), qh > 0 ? qw / qh : 1);
    gl.uniform1f(P.loc('uBorderW'), clip.border?.width > 0 && qh > 0 ? (clip.border.width * (H / 1080)) / qh : 0);
    gl.uniform3fv(P.loc('uBorderCol'), hexToRgb(clip.border?.color || '#ffffff'));
    const ck = clip.chroma;
    gl.uniform1i(P.loc('uKey'), ck?.on ? 1 : 0);
    if (ck?.on) {
      gl.uniform3fv(P.loc('uKeyCol'), hexToRgb(ck.color));
      gl.uniform1f(P.loc('uSim'), ck.similarity * 0.35);
      gl.uniform1f(P.loc('uSmooth'), Math.max(0.002, ck.smooth * 0.3));
      gl.uniform1f(P.loc('uSpill'), ck.spill);
    }
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.uniform1i(P.loc('uTex'), 0);
    this.draw();
    return this.postProcess(out, clip, t);
  }

  // Grade + effects on a frame-sized texture. Consumes `inp`, returns a target.
  postProcess(inp, clip, t) {
    let cur = inp;
    const g = gradeParams(clip);
    if (g) cur = this.grade(cur, g, t);
    for (const fx of clip.effects || []) {
      const E = effectById(fx.id);
      if (!E) continue;
      const prog = this.safeProgram(VS_QUAD, EFFECT_HEADER + E.glsl, 'effect ' + E.id);
      if (!prog) continue;
      cur = this.pass(cur, prog, (gl) => {
        gl.uniform1f(prog.loc('uAmt'), fx.amount ?? E.def);
        if (E.control) gl.uniform1f(prog.loc('uSize'), Math.max(.25,Math.min(3,fx.size ?? 1)));
        gl.uniform1f(prog.loc('uTime'), localTime(clip, t));
      });
    }
    return cur;
  }

  pass(inp, prog, setU) {
    const gl = this.gl;
    const out = this.target();
    this.clear(out);
    gl.useProgram(prog.p);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, inp.tex);
    gl.uniform1i(prog.loc('uTex'), 0);
    gl.uniform2f(prog.loc('uRes'), this.W, this.H);
    setU?.(gl);
    this.draw();
    this.release(inp);
    return out;
  }

  grade(inp, g, t) {
    const P = this.pGrade;
    return this.pass(inp, P, (gl) => {
      for (const k of GRADE_KEYS) gl.uniform1f(P.loc(k), g[k] || 0);
      gl.uniform3fv(P.loc('shadowCol'), g.shadowCol || [0, 0, 0]);
      gl.uniform3fv(P.loc('highCol'), g.highCol || [0, 0, 0]);
      gl.uniform1f(P.loc('uTime'), t);
    });
  }

  // Adjustment clip: apply its filter/effects to everything below.
  adjust(acc, clip, t) {
    return this.postProcess(acc, clip, t);
  }

  transition(A, B, p, id) {
    const gl = this.gl;
    const tr = transitionById(id);
    const prog = this.safeProgram(VS_QUAD, TRANSITION_HEADER + tr.glsl, 'transition ' + tr.id);
    const empty = (!A || !B) ? this.target() : null;
    if (empty) this.clear(empty);
    const a = A || empty, b = B || empty;
    const out = this.target();
    this.clear(out);
    if (prog) {
      gl.useProgram(prog.p);
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, a.tex); gl.uniform1i(prog.loc('uA'), 0);
      gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, b.tex); gl.uniform1i(prog.loc('uB'), 1);
      gl.uniform1f(prog.loc('uP'), p);
      gl.uniform2f(prog.loc('uRes'), this.W, this.H);
      this.draw();
      gl.activeTexture(gl.TEXTURE0);
    }
    this.release(empty);
    return out;
  }

  composite(base, top, mode) {
    const gl = this.gl;
    const out = this.target();
    this.bindTarget(out);
    const P = this.pBlend;
    gl.useProgram(P.p);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, base.tex); gl.uniform1i(P.loc('uBase'), 0);
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, top.tex); gl.uniform1i(P.loc('uTop'), 1);
    gl.uniform1i(P.loc('uMode'), Math.max(0, BLEND_MODES.indexOf(mode)));
    this.draw();
    gl.activeTexture(gl.TEXTURE0);
    this.release(base);
    return out;
  }

  // Render a single transition/effect/filter preview between two images (library thumbnails).
  previewTransition(id, imgA, imgB, p) {
    const a = this.imageTarget('pa', imgA), b = this.imageTarget('pb', imgB);
    const out = this.transition(a, b, p, id);
    this.release(a); this.release(b);
    this.show(out);
  }
  previewEffect(kind, id, img, t, amount) {
    let cur = this.imageTarget('pa', img);
    if (kind === 'filter') {
      const g = gradeParams({ filter: { id, amount: amount ?? 1 } });
      if (g) cur = this.grade(cur, g, t);
    } else cur = this.postProcess(cur, { effects: [{ id, amount }], duration: 10, start: 0 }, t);
    this.show(cur);
  }
  imageTarget(key, img) {
    const gl = this.gl;
    const e = this.upload('p:' + key, img, img.width, img.height, img instanceof HTMLCanvasElement);
    const out = this.target();
    this.clear(out);
    const P = this.pPlace;
    gl.useProgram(P.p);
    gl.uniform1i(P.loc('uMatteMode'),0);
    gl.uniform1i(P.loc('uMatteImage'),0);
    gl.uniformMatrix3fv(P.loc('uM'), false, ortho3(this.W / 2, this.H / 2, 0, this.W, this.H));
    gl.uniform2f(P.loc('uRes'), this.W, this.H);
    gl.uniform4f(P.loc('uCrop'), 0, 0, 0, 0);
    gl.uniform2f(P.loc('uFlip'), 0, 0);
    gl.uniform1f(P.loc('uOpacity'), 1);
    gl.uniform1f(P.loc('uPremult'), 0);
    gl.uniform1i(P.loc('uKey'), 0);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, e.tex); gl.uniform1i(P.loc('uTex'), 0);
    this.draw();
    return out;
  }
  show(t) {
    const gl = this.gl;
    this.bindTarget(null);
    gl.useProgram(this.pCopy.p);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, t.tex); gl.uniform1i(this.pCopy.loc('uTex'), 0);
    this.draw();
    this.release(t);
  }
}

export const templateOf = (clip) => (clip.type === 'title' ? titleById(clip.template) : clip.type === 'element' ? elementById(clip.template) : backgroundById(clip.template));

// Draw a title/element/background clip at timeline time t into a W x H 2D context.
export function drawTemplateTo(ctx, clip, W, H, t, rec, media) {
  const tpl = templateOf(clip);
  if (!tpl) return false;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalAlpha = 1; ctx.filter = 'none'; ctx.globalCompositeOperation = 'source-over';
  ctx.clearRect(0, 0, W, H);
  const p = clip.params || {};
  const fit = p.fitTemplate && tpl.seq && tpl.timer == null && tpl.dur && clip.duration > 0;
  const S = {
    W, H, u: Math.min(W, H) / 1080,
    t: localTime(clip, t) * (fit ? tpl.dur/clip.duration : 1), d: fit ? tpl.dur : clip.duration,
    texts: p.texts || tpl.texts || [], colors: p.colors || tpl.colors || [], font: p.font || null, scale: p.size || 1, params: p, rec, media,
    photos: p.photos?.map(id => images.get(id)),
    photoShade: p.photoShade ?? !!clip.sourcePackId,
  };
  beginParts(S);
  try { tpl.draw(ctx, S); } catch (e) { console.error('template', tpl.id, e); } finally { endParts(); }
  return true;
}

// Combine manual color adjustments and the filter preset into grade uniforms, or null if neutral.
export function gradeParams(clip) {
  const g = {};
  let any = false;
  const c = clip.color;
  if (c) {
    for (const k of Object.keys(c)) {
      const v = c[k] / 100;
      if (!v) continue;
      any = true;
      if (k === 'exposure') g.exposure = v * 2;
      else if (k === 'hue') g.hue = v;
      else g[k] = v;
    }
  }
  const f = clip.filter && filterById(clip.filter.id);
  if (f) {
    any = true;
    const a = clip.filter.amount ?? 1;
    for (const [k, v] of Object.entries(f.v)) {
      if (Array.isArray(v)) g[k] = v.map((x, i) => (g[k]?.[i] || 0) + x);
      else g[k] = (g[k] || 0) + v * (k === 'bw' || k === 'sepia' || k === 'splitAmt' ? a : a);
    }
    if (f.v.splitAmt) g.splitAmt = f.v.splitAmt * a;
  }
  return any ? g : null;
}
