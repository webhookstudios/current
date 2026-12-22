import { openRelinkMedia } from './relink.js';
import { templatePhotoControls } from './template-photos.js';
import { ARROW_CALLOUT, arrowDefaults, arrowPieceKey, arrowPoints } from '../templates/callout-arrow.js';
import { artControls } from './vector-art.js';
import { inkControls } from './vector-ink.js';
import { effectsControls, coordinatedControls } from './motion-fx.js';
import { motionControls } from './motion-controls.js';
import { travelControls } from './travel-controls.js';
// Right panel: properties of the selected clip, transition, or the project.
import { h, icon, fmtDur, fmtTime, clamp, FONTS } from '../util.js';
import { store, selectedClips, clipById, checkpoint, changed, edit, mediaById, clampClip, ASPECTS, defaultColor, defaultTransform, prevAdjacent, trackById } from '../state.js';
import { app, setSpeed, detachAudio, retimeTimer } from '../actions.js';
import { TIMER, clock, parseClock } from '../templates/scenekit.js';
import { conditions, forecastDays, weatherIcon } from '../templates/weather.js';
import { titleById } from '../templates/titles.js';
import { elementById, backgroundById } from '../templates/elements.js';
import { EFFECTS, FILTERS, effectById, filterById } from '../templates/effects.js';
import { TRANSITIONS, transitionById } from '../templates/transitions.js';
import { ANIM_IN, ANIM_OUT, ANIM_LOOP } from '../templates/anims.js';
import { AUDIO_PRESETS, denoiseSource, decodeFile, normalizeGain } from '../engine/audio.js';
import { clipKeys, keyAt, keyTime, putKey, removeKey, setClipTransform, setClipVolume, transformAt, visibleKeys, volumeAt } from '../engine/keyframes.js';
import { BLEND_MODES } from '../engine/renderer.js';
import { loadPeaks, playPath } from '../engine/media.js';
import { setCropMode, startColorPick, cancelColorPick, isPicking, startAreaPick } from './preview.js';
import { slider, select, toggle, colorRow, section, toast } from './widgets.js';
import { ROLES, roleOf } from '../engine/duck.js';
import { openRemovePauses } from './silence.js';

const COLORS = { video: 'var(--video)', image: 'var(--image)', title: 'var(--title)', element: 'var(--element)', background: 'var(--background)', adjust: 'var(--adjust)', audio: 'var(--audio)' };

let root, tabsEl, bodyEl, headEl;
let tab = null;
let shownTab = null; // the tab last drawn, to tell a tab switch from a redraw
let currentKey = '';
let keyframeUpdates = [];
let committingText = false;

export function initInspector(el) {
  root = el;
  headEl = h('div');
  tabsEl = h('div.insp-tabs');
  bodyEl = h('div.insp-body');
  root.append(headEl, tabsEl, bodyEl);
  store.on('selection', () => render(true));
  store.on('media', () => render(false));
  store.on('change', (k) => { if (k !== 'drag') render(false); else updateKeyframeControls(); });
  store.on('time', updateKeyframeControls);
  store.on('inspect', (t, sec) => { if (t) tab = t; render(true); if (sec) focusSection(sec); });
  render(true);
}

// live-edit helpers: one undo step per drag
const live = (fn) => ({ onStart: () => checkpoint(), onInput: (v) => { fn(v); changed('drag'); app.player.requestRender(); }, onChange: () => changed() });

const atPlayhead = (c, channel) => keyTime(c, store.time, store.project.fps || 30, channel);
const canKey = (c) => store.time >= c.start - 0.00001 && store.time <= c.start + c.duration + 0.00001 && !trackById(c.trackId)?.locked;
const channelValue = (c, channel, time) => channel === 'volume' ? volumeAt(c, time) : transformAt(c, time);
function updateKeyframeControls() { for (const update of keyframeUpdates) update(); }

function keyframeControls(c, channel) {
  const previous = h('button.ibtn.sm', { title: 'Previous keyframe', 'aria-label': 'Previous keyframe' }, '‹');
  const next = h('button.ibtn.sm', { title: 'Next keyframe', 'aria-label': 'Next keyframe' }, '›');
  const toggleKey = h('button.btn.small');
  const keysAround = () => {
    const at = atPlayhead(c, channel);
    const keys = visibleKeys(c, channel);
    const current = canKey(c) ? keyAt(c, channel, at) : null;
    return [keys.findLast((k) => c.start + k.at < store.time - 0.00001 && k !== current),
      keys.find((k) => c.start + k.at > store.time + 0.00001 && k !== current)];
  };
  const jump = (index) => { const key = keysAround()[index]; if (key) app.player.seek(c.start + key.at); };
  previous.onclick = () => jump(0);
  next.onclick = () => jump(1);
  toggleKey.onclick = () => {
    if (!canKey(c)) return;
    const at = atPlayhead(c, channel);
    edit(() => {
      if (keyAt(c, channel, at)) removeKey(c, channel, at);
      else putKey(c, channel, at, channelValue(c, channel, c.start + at));
    });
    app.player.requestRender();
  };
  const update = () => {
    const at = canKey(c) && keyAt(c, channel, atPlayhead(c, channel));
    const text = at ? 'Remove keyframe' : 'Add keyframe';
    if (toggleKey.textContent !== text) toggleKey.textContent = text;
    toggleKey.disabled = !canKey(c);
    toggleKey.title = toggleKey.disabled ? 'Move the playhead onto an unlocked clip'
      : `${text} at ${fmtTime(c.start + atPlayhead(c, channel), store.project.fps)}`;
    const [before, after] = keysAround();
    previous.disabled = !before;
    next.disabled = !after;
  };
  keyframeUpdates.push(update);
  update();
  return h('div.row.keyframe-controls', h('label', 'Keyframes'), h('div.chips', previous, toggleKey, next));
}

function keyedSlider(c, channel, settings, read, write) {
  const value = () => read(channelValue(c, channel, store.time));
  const unavailable = () => trackById(c.trackId)?.locked || (clipKeys(c, channel).length && !canKey(c));
  const control = slider({ ...settings, value: value(), ...live((v) => {
    if (!unavailable()) write(atPlayhead(c, channel), v);
  }) });
  const inputs = [...control.querySelectorAll('input')];
  let dragging = false, displayed;
  // A focused range can still be updated on a later seek, but never mid-drag.
  inputs[0].addEventListener('pointerdown', () => { dragging = true; });
  inputs[0].addEventListener('change', () => { dragging = false; });
  inputs[0].addEventListener('blur', () => { dragging = false; });
  inputs[0].addEventListener('pointerup', () => { dragging = false; });
  inputs[0].addEventListener('pointercancel', () => { dragging = false; });
  const update = () => {
    for (const input of inputs) input.disabled = !!unavailable();
    if (dragging || document.activeElement === inputs[1]) { displayed = undefined; return; }
    const next = value();
    if (next !== displayed) { control.set(next); displayed = next; }
  };
  keyframeUpdates.push(update);
  update();
  return control;
}

// Scroll a section of the open tab into view and highlight it for a moment (menus open a feature this way).
function focusSection(title) {
  const sec = [...bodyEl.querySelectorAll('.sec')].find((el) => el.querySelector('.sec-h span')?.textContent === title);
  if (!sec) return;
  sec.scrollIntoView({ block: 'start', behavior: 'smooth' });
  sec.classList.remove('flash');
  void sec.offsetWidth;
  sec.classList.add('flash');
  setTimeout(() => sec.classList.remove('flash'), 1600);
}

export function tabsFor(c) {
  if (!c) return [];
  switch (c.type) {
    case 'video': return [['video', 'Video'], ['crop', 'Crop'], ['chroma', 'Green Screen'], ['color', 'Color'], ['effects', 'Effects'], ['anim', 'Animation'], ['speed', 'Speed'], ['audio', 'Audio']];
    case 'image': return [['video', 'Image'], ['crop', 'Crop'], ['chroma', 'Green Screen'], ['color', 'Color'], ['effects', 'Effects'], ['anim', 'Animation']];
    case 'title': return [['text', 'Text'], ['video', 'Transform'], ['effects', 'Effects'], ['anim', 'Animation']];
    case 'element': case 'background': return [['style', 'Style'], ['video', 'Transform'], ['color', 'Color'], ['effects', 'Effects'], ['anim', 'Animation']];
    case 'adjust': return [['adjust', 'Adjustment'], ['color', 'Color']];
    case 'audio': return [['audio', 'Audio'], ['speed', 'Speed']];
    default: return [];
  }
}

function render(full) {
  const sel = selectedClips();
  const tr = store.selectedTransition;
  const key = tr ? `t:${tr.clipId}:${tr.side}` : sel.map((c) => c.id).join(',');
  // Don't redraw under someone who is typing. Only text boxes count: a focused button, menu,
  // switch or slider must not stop the panel from showing a change (e.g. an effect added or removed).
  const f = document.activeElement;
  const typing = f && root.contains(f) && (f.tagName === 'TEXTAREA' || f.isContentEditable || (f.tagName === 'INPUT' && !['range', 'checkbox', 'radio', 'color', 'button'].includes(f.type)));
  if (!full && key === currentKey && (typing || committingText)) return;
  keyframeUpdates = [];
  const prevKey = currentKey;
  currentKey = key;
  const scrollTop = bodyEl.scrollTop;
  if (tr) { setCropMode(null); cancelColorPick(); return renderTransition(clipById(tr.clipId), tr.side); }
  if (sel.length !== 1) { setCropMode(null); cancelColorPick(); return renderProject(sel.length); }
  const c = sel[0];
  const tabs = tabsFor(c);
  if (tab === 'transition' || !tabs.some(([id]) => id === tab)) {
    const alias = { speed: 'speed', audio: 'audio', chroma: 'chroma', color: 'color', video: 'video', crop: 'crop' }[tab];
    tab = tabs.find(([id]) => id === alias)?.[0] || tabs[0][0];
  }
  headEl.replaceChildren(h('div.insp-title', h('span.chip', { style: { background: COLORS[c.type] } }), c.name, h('span.sub', fmtDur(c.duration))));
  tabsEl.replaceChildren(...tabs.map(([id, label]) => h('button.insp-tab', { class: `insp-tab${id === tab ? ' active' : ''}`, onclick: () => { tab = id; render(true); } }, label)));
  setCropMode(tab === 'crop' ? c.id : null);
  if (tab !== 'chroma' && full) cancelColorPick();
  const panel = { video: videoTab, crop: cropTab, chroma: chromaTab, color: colorTab, effects: effectsTab, anim: animTab, speed: speedTab, audio: audioTab, text: textTab, style: styleTab, adjust: adjustTab }[tab];
  const missing = [...new Set([c.mediaId,c.params?.journal?.mediaId,...(c.params?.photos || []),c.anim?.matte?.mediaId])]
    .map(mediaById).filter(m=>m?.missing);
  bodyEl.replaceChildren(...missing.map(m => h('div.row.relink-inspector',
    h('div.hint.grow',m.name + ' is missing'),
    h('button.btn.small',{ onclick:() => openRelinkMedia(m.id) },'Relink…'))),
    ...[].concat(panel(c)));
  // the same clip and tab keep their place; another clip or tab starts at the top
  bodyEl.scrollTop = key === prevKey && tab === shownTab ? scrollTop : 0;
  shownTab = tab;
}

// ---------- project ----------
function renderProject(n) {
  const p = store.project;
  headEl.replaceChildren(h('div.insp-title', icon('film', 16), n > 1 ? `${n} clips selected` : 'Project'));
  tabsEl.replaceChildren();
  const aspect = Object.entries(ASPECTS).find(([, [w, hh]]) => w === p.width && hh === p.height)?.[0] || 'custom';
  bodyEl.replaceChildren(
    ...coordinatedControls(selectedClips()),
    section('Project settings',
      select({ label: 'Aspect ratio', value: aspect, options: [...Object.keys(ASPECTS).map((k) => [k, { '16:9': '16:9 Widescreen', '9:16': '9:16 Vertical', '1:1': '1:1 Square', '4:5': '4:5 Portrait', '4:3': '4:3 Standard', '21:9': '21:9 Cinema' }[k]]), ...(aspect === 'custom' ? [['custom', 'Custom']] : [])], onChange: (v) => edit(() => { [p.width, p.height] = ASPECTS[v]; }) }),
      select({ label: 'Resolution', value: String(p.height <= p.width ? p.height : p.width), options: [['720', '720p'], ['1080', '1080p'], ['1440', '1440p'], ['2160', '4K']], onChange: (v) => edit(() => { const s = +v / Math.min(p.width, p.height); p.width = Math.round(p.width * s / 2) * 2; p.height = Math.round(p.height * s / 2) * 2; }) }),
      select({ label: 'Frame rate', value: String(p.fps), options: [['24', '24 fps'], ['25', '25 fps'], ['30', '30 fps'], ['50', '50 fps'], ['60', '60 fps']], onChange: (v) => edit(() => { p.fps = +v; }) }),
      colorRow({ label: 'Background', value: p.background, onStart: checkpoint, onInput: (v) => { p.background = v; changed('drag'); app.player.requestRender(); }, onChange: () => changed() }),
      h('div.hint', `${p.width} × ${p.height} · ${p.media.length} media files · ${p.clips.length} clips`)),
    section('Getting started', h('div.hint', { html: 'Drag media, titles, transitions, effects and stickers from the left onto the timeline.<br><br>Put a clip on a track <b>above</b> another to layer it: use <b>Green Screen</b> to key out a background, or right-click it and choose <b>Picture in picture</b>.<br><br>Drop a transition between two clips on the same track. Double-click a clip to edit it here. Right-click a clip, or open the <b>Clip</b> menu, for everything you can do to it.<br><br>Record a voiceover or your screen, and make captions, from the <b>Tools</b> menu or the buttons above the timeline. Set up your colors and logo in <b>Brand</b>. <b>Help › What’s new</b> shows the newest features.' })),
  );
}

// ---------- transitions ----------
function renderTransition(c, side) {
  if (!c) return renderProject(0);
  const tr = side === 'in' ? c.tIn : c.tOut;
  if (!tr) return renderProject(0);
  headEl.replaceChildren(h('div.insp-title', icon('transition', 16), transitionById(tr.id).name, h('span.sub', side === 'in' && prevAdjacent(c) ? 'Between clips' : side === 'in' ? 'Clip start' : 'Clip end')));
  tabsEl.replaceChildren();
  bodyEl.replaceChildren(
    section('Transition',
      slider({ label: 'Duration', min: 0.1, max: Math.min(5, c.duration), step: 0.05, value: tr.duration, unit: 's', ...live((v) => { tr.duration = v; }) }),
      select({ label: 'Type', value: tr.id, options: TRANSITIONS.map((t) => [t.id, `${t.cat} · ${t.name}`]), onChange: (v) => edit(() => { tr.id = v; }) }),
      h('div.row', h('button.btn.danger.small', { onclick: () => edit(() => { if (side === 'in') c.tIn = null; else c.tOut = null; store.selectedTransition = null; }) }, icon('trash', 14), 'Remove transition'))),
    section('Apply to all', h('div.hint', 'Use this transition at every cut on the same track.'), h('div.row', h('button.btn.small', {
      onclick: () => edit(() => { for (const o of store.project.clips) if (o.trackId === c.trackId && prevAdjacent(o)) o.tIn = { ...tr }; toast('Applied to every cut on this track'); }),
    }, 'Apply to all cuts'))),
  );
}

// ---------- video / transform ----------
function videoTab(c) {
  const tf = c.transform;
  const set = (values) => {
    if (trackById(c.trackId)?.locked || (clipKeys(c, 'transform').length && !canKey(c))) return;
    edit(() => setClipTransform(c, atPlayhead(c, 'transform'), values));
  };
  const control = (name, factor, settings) => keyedSlider(c, 'transform', settings,
    (pose) => pose[name] * factor, (at, v) => setClipTransform(c, at, { [name]: v / factor }));
  const out = [
    section('Transform', h('div.sec-actions', h('button.ibtn.sm', { title: 'Reset', onclick: () => {
      if (clipKeys(c, 'transform').length) set(defaultTransform());
      else if (!trackById(c.trackId)?.locked) edit(() => { c.transform = defaultTransform(); });
    } }, icon('reset', 14))),
      keyframeControls(c, 'transform'),
      control('scale', 100, { label: 'Scale', min: 1, max: 400, unit: '%', reset: 100 }),
      control('x', 100, { label: 'Position X', min: -100, max: 100, step: 0.5, reset: 0 }),
      control('y', 100, { label: 'Position Y', min: -100, max: 100, step: 0.5, reset: 0 }),
      control('rotation', 1, { label: 'Rotate', min: -180, max: 180, unit: '°', reset: 0 }),
      h('div.row', h('label', 'Flip'), h('div.chips',
        h('button.chip-btn', { class: `chip-btn${tf.flipH ? ' on' : ''}`, onclick: () => edit(() => { tf.flipH = !tf.flipH; }) }, 'Horizontal'),
        h('button.chip-btn', { class: `chip-btn${tf.flipV ? ' on' : ''}`, onclick: () => edit(() => { tf.flipV = !tf.flipV; }) }, 'Vertical'))),
      h('div.row', h('label', 'Quick place'), h('div.chips', [['Full', 1, 0, 0], ['PiP ↗', 0.35, 0.3, -0.28], ['PiP ↘', 0.35, 0.3, 0.28], ['PiP ↙', 0.35, -0.3, 0.28], ['PiP ↖', 0.35, -0.3, -0.28], ['Left half', 0.5, -0.25, 0], ['Right half', 0.5, 0.25, 0]].map(([n, s, x, y]) =>
        h('button.chip-btn', { onclick: () => set({ scale: s, x, y }) }, n))))),
    section('Compositing',
      control('opacity', 100, { label: 'Opacity', min: 0, max: 100, unit: '%', reset: 100 }),
      select({ label: 'Blend mode', value: c.blend || 'normal', options: BLEND_MODES.map((b) => [b, b[0].toUpperCase() + b.slice(1)]), onChange: (v) => edit(() => { c.blend = v; }) })),
  ];
  if (c.type === 'video' || c.type === 'image') out.push(shapeSection(c), zoomSection(c));
  return out;
}

// ---------- shape (rectangle, rounded, circle) and an outline ----------
function shapeSection(c) {
  const bd = c.border || { width: 0, color: '#ffffff' };
  return section('Shape',
    h('div.chips', [['rect', 'Rectangle'], ['rounded', 'Rounded'], ['circle', 'Circle']].map(([id, n]) =>
      h('button.chip-btn', { class: `chip-btn${(c.shape || 'rect') === id ? ' on' : ''}`, onclick: () => edit(() => { c.shape = id === 'rect' ? null : id; }) }, n))),
    slider({ label: 'Outline', min: 0, max: 24, step: 1, value: bd.width, unit: 'px', reset: 0, ...live((v) => { c.border = { ...(c.border || { color: '#ffffff' }), width: v }; }) }),
    bd.width > 0 ? colorRow({ label: 'Outline color', value: bd.color, onStart: checkpoint, onInput: (v) => { c.border = { ...c.border, color: v }; changed('drag'); app.player.requestRender(); }, onChange: () => changed() }) : null,
    h('div.hint', 'Circle keeps the middle of the picture. Crop it to a square first for a perfect circle, like a webcam bubble.'));
}

// ---------- zoom to area ----------
function zoomSection(c) {
  const zs = c.zooms || [];
  const fps = store.project.fps || 30;
  const add = () => {
    const at = clamp(store.time - c.start, 0, Math.max(0, c.duration - 1));
    startAreaPick((r) => edit(() => { (c.zooms ||= []).push({ at, dur: Math.min(3, c.duration - at), ...r }); c.zooms.sort((a, b) => a.at - b.at); }));
  };
  return section('Zoom to area',
    h('div.hint', 'Zooms smoothly into part of the picture and back out, like pointing at a menu in a screen recording.'),
    ...zs.map((z, i) => h('div.zoom-item',
      h('div.top', icon('zoomIn', 14), `Zoom ${i + 1}`, h('span.hint', ` at ${fmtDur(z.at)}`), h('span.sp'),
        h('button.ibtn.sm', { title: 'Show it', onclick: () => app.player.seek(c.start + z.at + Math.min(1, z.dur / 2)) }, icon('play', 13)),
        h('button.ibtn.sm', { title: 'Change the area', onclick: () => startAreaPick((r) => edit(() => Object.assign(z, r)), z) }, icon('crop', 14)),
        h('button.ibtn.sm', { title: 'Remove', onclick: () => edit(() => { c.zooms.splice(i, 1); }) }, icon('x', 14))),
      slider({ label: 'Starts at', min: 0, max: Math.max(0.1, c.duration - 0.5), step: 1 / fps, value: z.at, unit: 's', ...live((v) => { z.at = v; z.dur = Math.min(z.dur, c.duration - v); }) }),
      slider({ label: 'Length', min: 0.8, max: Math.max(0.8, c.duration - z.at), step: 0.1, value: z.dur, unit: 's', ...live((v) => { z.dur = v; }) }),
      slider({ label: 'Ease', min: 0.1, max: 2, step: 0.05, value: z.ramp ?? 0.6, unit: 's', reset: 0.6, ...live((v) => { z.ramp = v; }) }))),
    h('div.row', h('button.btn.small', { onclick: add }, icon('plus', 14), 'Add zoom at playhead')));
}

// ---------- crop ----------
function cropTab(c) {
  const cr = c.crop || (c.crop = { l: 0, t: 0, r: 0, b: 0 });
  const p = store.project;
  const m = mediaById(c.mediaId);
  const sw = m?.width || p.width, sh = m?.height || p.height;
  // Centred crop to an aspect ratio (w:h), as large as the picture allows.
  const toAspect = (aw, ah) => edit(() => {
    const target = aw / ah, src = sw / sh;
    let fw = 1, fh = 1;
    if (target > src) fh = src / target; else fw = target / src;
    Object.assign(c.crop, { l: (1 - fw) / 2, r: (1 - fw) / 2, t: (1 - fh) / 2, b: (1 - fh) / 2 });
  });
  // Scale so the cropped area fills (or fits) the frame, centred.
  const place = (fill) => edit(() => {
    const cw = sw * (1 - cr.l - cr.r), ch = sh * (1 - cr.t - cr.b);
    const fit = Math.min(p.width / sw, p.height / sh);
    const s = (fill ? Math.max : Math.min)(p.width / (cw * fit), p.height / (ch * fit));
    const tf = c.transform;
    const ux = ((cr.l + 1 - cr.r) / 2 - 0.5) * (tf.flipH ? -1 : 1), vy = ((cr.t + 1 - cr.b) / 2 - 0.5) * (tf.flipV ? -1 : 1);
    setClipTransform(c, atPlayhead(c, 'transform'), { scale: s, rotation: 0, x: -(ux * sw * fit * s) / p.width, y: -(vy * sh * fit * s) / p.height });
  });
  return [
    section('Crop', h('div.sec-actions', h('button.ibtn.sm', { title: 'Reset crop', onclick: () => edit(() => { c.crop = { l: 0, t: 0, r: 0, b: 0 }; }) }, icon('reset', 14))),
      h('div.hint', { style: { marginBottom: '8px' } }, 'Drag the white handles in the preview, or drag inside the box to move the crop. Everything outside it is removed.'),
      ...[['l', 'Left'], ['r', 'Right'], ['t', 'Top'], ['b', 'Bottom']].map(([k, n]) => slider({ label: n, min: 0, max: 95, step: 0.5, value: Math.round(cr[k] * 1000) / 10, unit: '%', reset: 0, ...live((v) => { cr[k] = Math.min(v / 100, 0.95 - cr[{ l: 'r', r: 'l', t: 'b', b: 't' }[k]]); }) }))),
    section('Aspect ratio', h('div.chips', [['16:9', 16, 9], ['9:16', 9, 16], ['1:1', 1, 1], ['4:3', 4, 3], ['4:5', 4, 5], ['21:9', 21, 9], ['Project', p.width, p.height]].map(([n, aw, ah]) =>
      h('button.chip-btn', { onclick: () => toAspect(aw, ah) }, n)))),
    section('After cropping', h('div.chips',
      h('button.chip-btn', { onclick: () => place(true) }, 'Fill frame'),
      h('button.chip-btn', { onclick: () => place(false) }, 'Fit in frame'),
      h('button.chip-btn', { onclick: () => edit(() => Object.assign(c.transform, { scale: 1, x: 0, y: 0, rotation: 0 })) }, 'Original position')),
      h('div.hint', { style: { marginTop: '8px' } }, 'For a green screen that does not reach the edges, crop off the uncovered parts here, then key it in the Green Screen tab.')),
  ];
}

function chromaTab(c) {
  const ck = c.chroma;
  const pick = (col) => edit(() => { ck.on = true; ck.color = col; });
  return [
    section('Chroma key',
      toggle({ label: 'Remove background color', value: ck.on, onChange: (v) => edit(() => { ck.on = v; }) }),
      h('div.row', h('label', 'Key color'), h('div.chips',
        h('button.chip-btn', { class: `chip-btn${ck.color === '#00ff00' ? ' on' : ''}`, onclick: () => pick('#00ff00') }, 'Green screen'),
        h('button.chip-btn', { class: `chip-btn${ck.color === '#0047ff' ? ' on' : ''}`, onclick: () => pick('#0047ff') }, 'Blue screen'))),
      colorRow({ label: 'Custom', value: ck.color, onStart: checkpoint, onInput: (v) => { ck.color = v; ck.on = true; changed('drag'); app.player.requestRender(); }, onChange: () => changed() }),
      h('div.row', h('label', ''), h('button.btn.small', { onclick: (e) => samplePick(c, e.currentTarget) }, icon('color', 14), h('span', 'Pick from preview'))),
      slider({ label: 'Tolerance', min: 0, max: 100, value: Math.round(ck.similarity * 100), reset: 15, ...live((v) => { ck.similarity = v / 100; }) }),
      slider({ label: 'Edge softness', min: 0, max: 100, value: Math.round(ck.smooth * 100), reset: 8, ...live((v) => { ck.smooth = v / 100; }) }),
      slider({ label: 'Spill removal', min: 0, max: 100, value: Math.round(ck.spill * 100), reset: 50, ...live((v) => { ck.spill = v / 100; }) })),
    section('How to use', h('div.hint', { html: 'Put your green-screen clip on a track <b>above</b> the background clip, then turn on the key. Raise <b>Tolerance</b> until the background disappears; use <b>Edge softness</b> for hair and <b>Spill removal</b> for green fringes. Crop away anything outside the screen in the Video tab.' })),
  ];
}

// Pick the key colour by clicking anywhere in the preview (one click, then back to normal).
function samplePick(c, btn) {
  if (isPicking()) { cancelColorPick(); return; }
  btn.classList.add('primary');
  btn.lastChild.textContent = 'Picking… Esc cancels';
  const off = store.on('picker', () => { off(); btn.classList.remove('primary'); btn.lastChild.textContent = 'Pick from preview'; });
  startColorPick((hex) => edit(() => { c.chroma.color = hex; c.chroma.on = true; }), c);
}

// ---------- color ----------
function colorTab(c) {
  const col = c.color || (c.color = defaultColor());
  const S = (k, label) => slider({ label, min: -100, max: 100, value: col[k] || 0, reset: 0, ...live((v) => { col[k] = v; }) });
  const filterRow = c.filter ? [h('div.fx-item', h('div.top', icon('filter', 14), filterById(c.filter.id)?.name, h('button.ibtn.sm', { onclick: () => edit(() => { c.filter = null; }) }, icon('x', 14))),
    slider({ label: 'Amount', min: 0, max: 100, value: Math.round((c.filter.amount ?? 1) * 100), unit: '%', ...live((v) => { c.filter.amount = v / 100; }) }))] : [h('div.hint', 'No filter. Pick one below, or drag one from the Filters tab onto the clip.')];
  return [
    section('Filter', ...filterRow, h('div.row', h('select.grow', { onchange: (e) => edit(() => { c.filter = e.target.value ? { id: e.target.value, amount: 1 } : null; }) },
      h('option', { value: '' }, '— Choose filter —'), FILTERS.map((f) => h('option', { value: f.id, selected: c.filter?.id === f.id }, `${f.cat} · ${f.name}`))))),
    section('Light', h('div.sec-actions', h('button.ibtn.sm', { title: 'Reset all', onclick: () => edit(() => { c.color = defaultColor(); }) }, icon('reset', 14))),
      S('exposure', 'Exposure'), S('brightness', 'Brightness'), S('contrast', 'Contrast'), S('highlights', 'Highlights'), S('shadows', 'Shadows')),
    section('Color', S('saturation', 'Saturation'), S('temperature', 'Temperature'), S('tint', 'Tint'), S('hue', 'Hue')),
    section('Detail', slider({ label: 'Vignette', min: 0, max: 100, value: col.vignette || 0, reset: 0, ...live((v) => { col.vignette = v; }) }),
      slider({ label: 'Sharpen', min: 0, max: 100, value: col.sharpen || 0, reset: 0, ...live((v) => { col.sharpen = v; }) })),
    section('Auto', h('div.row', h('button.btn.small', { onclick: () => edit(() => Object.assign(col, { contrast: 12, saturation: 15, vignette: 15, sharpen: 15 })) }, icon('wand', 14), 'Auto enhance'))),
  ];
}

// ---------- effects ----------
function effectsTab(c) {
  const list = (c.effects || []).map((fx, i) => {
    const E = effectById(fx.id);
    return h('div.fx-item',
      h('div.top', icon('effect', 14), E?.name || fx.id, h('button.ibtn.sm', { title: 'Remove', onclick: () => edit(() => c.effects.splice(i, 1)) }, icon('x', 14))),
      slider({ label: 'Strength', min: 0, max: 100, value: Math.round((fx.amount ?? E?.def ?? 0.7) * 100), unit: '%', ...live((v) => { fx.amount = v / 100; }) }),
      E?.control && slider({ label: E.control, min: 25, max: 300, step: 5, unit: '%', reset: 100,
        value: Math.round((fx.size ?? 1)*100), ...live(v => { fx.size = v/100; }) }));
  });
  return [
    section('Applied effects', ...(list.length ? list : [h('div.hint', 'No effects yet. Drag one from the Effects tab onto this clip, or add one here.')])),
    section('Add effect', h('div.row', h('select.grow', { onchange: (e) => { if (e.target.value) edit(() => c.effects.push({ id: e.target.value, amount: effectById(e.target.value).def })); } },
      h('option', { value: '' }, '— Add an effect —'), EFFECTS.map((f) => h('option', { value: f.id }, `${f.cat} · ${f.name}`))))),
  ];
}

// ---------- animation ----------
function animTab(c) {
  const a = c.anim || (c.anim = { in: null, out: null, loop: null, inDur: 0.6, outDur: 0.6 });
  const grid = (list, key) => h('div.mini-grid', [{ id: null, name: 'None' }, ...list].map((x) => h('div.mini', { class: `mini${a[key] === x.id ? ' on' : ''}`, onclick: () => edit(() => { a[key] = x.id; }) }, x.name)));
  const extras = effectsControls(c, live);
  const jumps = extras.map(panel => {
    const label = panel.querySelector('.sec-h span').textContent;
    return h('button.chip-btn',{onclick:()=>focusSection(label)},label);
  });
  return [
    h('div.chips',jumps),
    section('In', grid(ANIM_IN, 'in'), motionControls(c, 'in', live)),
    section('Out', grid(ANIM_OUT, 'out'), motionControls(c, 'out', live)),
    section('Motion (whole clip)', grid(ANIM_LOOP, 'loop'), motionControls(c, 'loop', live)),
    ...extras,
  ];
}

// ---------- speed ----------
function speedTab(c) {
  return [
    section('Speed',
      h('div.chips', [0.25, 0.5, 0.75, 1, 1.5, 2, 4, 8].map((s) => h('button.chip-btn', { class: `chip-btn${Math.abs((c.speed || 1) - s) < 0.001 ? ' on' : ''}`, onclick: () => edit(() => setSpeed(c, s)) }, `${s}×`))),
      slider({ label: 'Custom', min: 0.1, max: 8, step: 0.05, value: c.speed || 1, unit: '×', reset: 1, ...live((v) => setSpeed(c, v)) }),
      h('div.hint', `Duration at this speed: ${fmtDur(c.duration)}. Pitch is kept natural in preview and export.`)),
  ];
}

// ---------- audio ----------
function audioTab(c) {
  const m = mediaById(c.mediaId);
  const fx = c.audioFx || (c.audioFx = { preset: 'none', mix: 1, low: 0, mid: 0, high: 0, lowCut: false, compress: false, denoise: 0, denoisePath: null });
  const noAudio = c.type === 'video' && m?.hasAudio === false;
  if (noAudio) return [section('Audio', h('div.hint', 'This video has no sound track.'))];
  const prog = h('div.progress.hidden', h('i'));
  const runDenoise = async (level) => {
    if (!level) { edit(() => { fx.denoise = 0; fx.denoisePath = null; }); return; }
    prog.classList.remove('hidden');
    try {
      const path = await denoiseSource(playPath(m), level, (p) => { prog.firstChild.style.width = `${Math.round(p * 100)}%`; });
      edit(() => { fx.denoise = level; fx.denoisePath = path; });
      loadPeaks(path).then(() => store.emit('waveform'));
      toast('Background noise removed');
    } catch (e) { toast(e.message, 'err'); } finally { prog.classList.add('hidden'); }
  };
  const normalize = async () => {
    if (trackById(c.trackId)?.locked || (clipKeys(c, 'volume').length && !canKey(c))) return;
    const at = atPlayhead(c, 'volume');
    const buf = await decodeFile(fx.denoisePath || playPath(m));
    if (!buf) { toast('Could not read this audio.', 'err'); return; }
    if (clipById(c.id) !== c || trackById(c.trackId)?.locked) return;
    const g = normalizeGain(buf, c.in || 0, (c.in || 0) + c.duration * (c.speed || 1));
    const gain = clamp(Math.round(g * 100) / 100, 0, 4);
    edit(() => setClipVolume(c, at, gain));
    toast(`Volume set to ${Math.round(gain * 100)}%`);
  };
  return [
    section('Volume',
      toggle({ label: 'Mute this clip', value: c.muted, onChange: (v) => edit(() => { c.muted = v; }) }),
      keyframeControls(c, 'volume'),
      keyedSlider(c, 'volume', { label: 'Volume', min: 0, max: 400, unit: '%', reset: 100 },
        (v) => v * 100, (at, v) => setClipVolume(c, at, v / 100)),
      slider({ label: 'Fade in', min: 0, max: Math.min(10, c.duration), step: 0.1, value: c.fadeIn || 0, unit: 's', reset: 0, ...live((v) => { c.fadeIn = v; }) }),
      slider({ label: 'Fade out', min: 0, max: Math.min(10, c.duration), step: 0.1, value: c.fadeOut || 0, unit: 's', reset: 0, ...live((v) => { c.fadeOut = v; }) }),
      h('div.row', h('button.btn.small', { title: 'Set gain toward a −1 dB source peak', onclick: normalize }, icon('volume', 14), 'Normalize peak'), c.type === 'video' ? h('button.btn.small', { onclick: detachAudio }, icon('detach', 14), 'Detach audio') : null)),
    section('Clip type',
      h('div.chips', ROLES.map(([id, name]) => h('button.chip-btn', { class: `chip-btn${roleOf(c) === id ? ' on' : ''}`, onclick: () => edit(() => { c.role = id; if (id === 'music' && !c.duck) c.duck = { on: true, amount: 12 }; }) }, name))),
      roleOf(c) === 'music'
        ? [toggle({ label: 'Lower under voices (auto-ducking)', value: !!c.duck?.on, onChange: (v) => edit(() => { c.duck = { amount: 12, ...(c.duck || {}), on: v }; }) }),
          c.duck?.on ? slider({ label: 'Lower by', min: 3, max: 30, step: 1, value: c.duck.amount ?? 12, unit: 'dB', reset: 12, ...live((v) => { c.duck.amount = v; }) }) : null,
          h('div.hint', 'The music dips while a clip marked Voice is talking, and comes back up in the pauses.')]
        : h('div.hint', roleOf(c) === 'voice' ? 'Music set to lower under voices dips while this clip is talking.' : 'Sound effects never make the music dip.')),
    section('Remove pauses',
      h('div.hint', 'Cuts the quiet stretches out of this clip and closes the gaps, for tighter talking and voiceovers.'),
      h('div.row', h('button.btn.small', { onclick: () => openRemovePauses(c) }, icon('split', 14), 'Remove pauses…'))),
    section('Noise removal',
      h('div.hint', 'Removes steady background noise: hum, hiss, fans, air conditioning, wind rumble and room tone.'),
      h('div.chips', [[0, 'Off'], [1, 'Light'], [2, 'Medium'], [3, 'Strong']].map(([lv, n]) => h('button.chip-btn', { class: `chip-btn${(fx.denoise || 0) === lv ? ' on' : ''}`, onclick: () => runDenoise(lv) }, n))),
      prog),
    section('Voice & effects',
      h('div.mini-grid', AUDIO_PRESETS.map((pr) => h('div.mini', { class: `mini${fx.preset === pr.id ? ' on' : ''}`, onclick: () => edit(() => { fx.preset = pr.id; }) }, pr.name))),
      fx.preset !== 'none' ? slider({ label: 'Effect mix', min: 0, max: 100, value: Math.round((fx.mix ?? 1) * 100), unit: '%', ...live((v) => { fx.mix = v / 100; }) }) : null),
    section('Equalizer', h('div.sec-actions', h('button.ibtn.sm', { title: 'Reset', onclick: () => edit(() => Object.assign(fx, { low: 0, mid: 0, high: 0 })) }, icon('reset', 14))),
      slider({ label: 'Bass', min: -15, max: 15, step: 0.5, value: fx.low, unit: 'dB', reset: 0, ...live((v) => { fx.low = v; }) }),
      slider({ label: 'Mid', min: -15, max: 15, step: 0.5, value: fx.mid, unit: 'dB', reset: 0, ...live((v) => { fx.mid = v; }) }),
      slider({ label: 'Treble', min: -15, max: 15, step: 0.5, value: fx.high, unit: 'dB', reset: 0, ...live((v) => { fx.high = v; }) }),
      toggle({ label: 'Low cut (remove rumble below 85 Hz)', value: fx.lowCut, onChange: (v) => edit(() => { fx.lowCut = v; }) }),
      toggle({ label: 'Compressor (even out loud and quiet parts)', value: fx.compress, onChange: (v) => edit(() => { fx.compress = v; }) })),
  ];
}

// ---------- text ----------
const fieldLabels = {
  'seq-travel-flight': ['Title', 'Departure label', 'Arrival label', 'Trip details'],
  'seq-travel-map-fold': ['Title', 'Subtitle', 'Trip details'],
  'seq-count': ['Title', 'Subtitle', 'Heading', 'Count to', 'Bar values'],
  'seq-biz-kpi': ['Metric', 'Count to', 'Change', 'Note'],
  'seq-game-loot': ['Label', 'Count to', 'Description', 'Badge'],
  'seq-donut': ['Title', 'Subtitle', 'Heading', 'Count to', 'Caption', 'Segment values'],
  'seq-line': ['Title', 'Subtitle', 'Heading', 'Count to', 'Line values'],
  'seq-rank': ['Title', 'Subtitle', 'Heading', 'Name 1', 'Name 2', 'Name 3', 'Name 4', 'Four bar values'],
  'seq-stack': ['Title', 'Subtitle', 'Heading', 'Series 1', 'Series 2', 'Series 3', 'Column labels', 'Series 1 values', 'Series 2 values', 'Series 3 values'],
  'pro-chart': ['Title', 'Subtitle', 'Heading', 'Bar values (2–12)'],
  'timer-slate': ['Count down from (1–99)', 'Finish text'],
  'seq-news-weather': ['Heading', 'Forecast title'],
};

function forecastRows(p, areas) {
  const days = forecastDays(p.texts[12]);
  const rows = days.map((kind, i) => {
    const preview = h('canvas', { width: 68, height: 68, style: { width: '34px', height: '34px', background: '#183959', borderRadius: '5px' } });
    const paint = value => {
      const ctx = preview.getContext('2d');
      ctx.clearRect(0, 0, 68, 68);
      weatherIcon(ctx, value, 34, 34, 33);
    };
    paint(kind);
    const picker = select({ options: conditions, value: kind, onChange: value => edit(() => {
      const values = forecastDays(p.texts[12]);
      values[i] = value;
      p.texts[12] = values.join(' ');
      paint(value);
      app.player.requestRender();
    }) });
    picker.setAttribute('aria-label', 'Day ' + (i + 1) + ' weather');
    const fields = [areas[2 + i], areas[7 + i]].map((area, j) => {
      const input = area.querySelector('textarea');
      input.rows = 1;
      input.setAttribute('aria-label', 'Day ' + (i + 1) + (j ? ' temperature' : ' label'));
      return input;
    });
    return h('div.forecast-day', h('div.row', ...fields), h('div.row', preview, picker));
  });
  return section('Five-day forecast', h('div.hint', 'Day and temperature'), ...rows);
}

function textTab(c) {
  const tpl = titleById(c.template);
  const p = c.params;
  p.texts ||= [...(tpl?.texts || [])];
  p.colors ||= [...(tpl?.colors || [])];
  const runTime = () => clock(c.duration - TIMER.lead - TIMER.tail);
  const key = c.template.replace(/-motion$/, '').replace(/-end$/, '');
  const labels = fieldLabels[key];
  const forecast = key === 'seq-news-weather';
  // Older chart clips have only the original label fields.
  if (labels && p.texts.length < tpl.texts.length) p.texts.push(...tpl.texts.slice(p.texts.length));
  const areas = p.texts.map((t, i) => {
    // A countdown's time box shows the clip's real length and sets it when you leave the box.
    const timer = i === tpl?.timer;
    const ta = h('textarea', { rows: timer ? 1 : Math.min(6, Math.max(2, t.split('\n').length + 1)), value: timer ? runTime() : t });
    let started = false;
    ta.addEventListener('focus', () => { started = false; });
    ta.addEventListener('input', () => { if (!started) { checkpoint(); started = true; } p.texts[i] = ta.value; changed('drag'); app.player.requestRender(); });
    ta.addEventListener('blur', () => {
      if (!started) return;
      started = false;
      if (timer) {
        const secs = parseClock(ta.value);
        if (secs != null) retimeTimer(c, secs);
        ta.value = p.texts[i] = runTime();
        if (currentKey === c.id) headEl.querySelector('.sub').textContent = fmtDur(c.duration);
      }
      // The pointer or Tab key may already be moving to another inspector control.
      // Keep that control attached while notifying the timeline and autosave.
      committingText = true;
      try { changed(); } finally { committingText = false; }
    });
    if (timer) ta.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); ta.blur(); } });
    return h('div', { style: { marginBottom: '8px' } }, h('div.hint', { style: { marginBottom: '4px' } }, timer ? 'Timer length' : labels?.[i] ?? (i === 0 ? 'Main text' : `Text ${i + 1}`)), ta,
      timer ? h('div.hint', { style: { marginTop: '4px' } }, 'Type a time like 1:00, 5:00 or 10 min. The clock counts down in real time, the clip grows or shrinks to match, and anything after it moves along.') : null);
  });
  return [
    ...travelControls(c, live),
    ...templatePhotoControls(c, live),
    ...(c.template === ARROW_CALLOUT ? [arrowControls(c)] : []),
    section('Text', ...(forecast ? areas.slice(0, 2) : areas), h('div.hint',
      key === 'seq-stack' ? 'Separate labels and values with spaces. Enter one value per column in each series (up to six columns).' : labels?.some(label => label.includes('values')) ? 'Separate chart values with spaces.' : 'Press Enter for a new line.')),
    ...(forecast ? [forecastRows(p, areas)] : []),
    section('Layout',
      h('div.hint', 'Select a dashed box in the preview. Drag a corner to resize, the round handle to rotate, or the box to move. Press Delete to remove the piece. Shift-drag moves the whole title.'),
      restorePiecesButton(p),
      Object.keys(p.pieceScales || {}).length ? h('button.btn.small', {
        onclick: () => edit(() => { delete p.pieceScales; }),
      }, icon('reset',14), 'Reset piece sizes') : null,
      h('div.row', h('button.btn.small', { disabled: !p.offsets || !Object.keys(p.offsets).length, onclick: () => edit(() => { p.offsets = {}; }) }, icon('reset', 14), 'Reset piece positions'))),
    section('Style',
      h('div.row', h('label', 'Font'), h('select.grow', { onchange: (e) => edit(() => { p.font = e.target.value || null; }) }, h('option', { value: '' }, `Template (${tpl?.font || 'default'})`), FONTS.map((f) => h('option', { value: f, selected: p.font === f, style: { fontFamily: f } }, f)))),
      slider({ label: 'Size', min: 20, max: 300, value: Math.round((p.size || 1) * 100), unit: '%', reset: 100, ...live((v) => { p.size = v / 100; }) }),
      ...p.colors.map((col, i) => colorRow({ label: i === 0 ? 'Main color' : i === 1 ? 'Accent' : `Color ${i + 1}`, value: col, onStart: checkpoint, onInput: (v) => { p.colors[i] = v; changed('drag'); app.player.requestRender(); }, onChange: () => changed() })),
      h('div.row', h('label', 'Presets'), h('div.chips', [['#ffffff', '#ff4d6d'], ['#111111', '#ffd60a'], ['#ffffff', '#1fd1b9'], ['#fff6e5', '#c9a227'], ['#ffffff', '#3a86ff']].map((pair) =>
        h('button.chip-btn', { style: { background: `linear-gradient(90deg, ${pair[0]} 50%, ${pair[1]} 50%)`, width: '34px', height: '22px', padding: 0 }, onclick: () => edit(() => { p.colors = pair.concat(p.colors.slice(2)); }) }))))),
    section('Duration', slider({ label: 'Length', min: 0.5, max: tpl?.timer != null ? Math.max(3 * 3600 + 4, c.duration) : 60, step: 0.1, value: c.duration, unit: 's', ...live((v) => { c.duration = v; clampClip(c); }) })),
  ];
}

function arrowControls(c) {
  const p = c.params;
  const settings = { ...arrowDefaults, ...p.arrow };
  const { width, height } = store.project;
  const short = Math.min(width,height);
  const { tail, tip } = arrowPoints(width,height,settings);
  const dx = (tip[0]-tail[0])*width, dy = (tip[1]-tail[1])*height;
  const angle = Math.atan2(dy,dx);
  const length = Math.hypot(dx,dy);
  const update = (key,value) => { p.arrow = { ...p.arrow, [key]: value }; };
  const point = (r,a) => [tail[0]+Math.cos(a)*r/width,tail[1]+Math.sin(a)*r/height];
  if (p.hiddenPieces?.[arrowPieceKey]) return section('Arrow', h('button.btn.small', {
    onclick: () => edit(() => { delete p.hiddenPieces[arrowPieceKey]; }),
  }, 'Restore arrow'));
  return section('Arrow',
    h('div.hint', 'Drag Tip to aim the arrow and Tail to set where it starts.'),
    select({ label:'Shape', value:settings.style,
      options:[['curved','Curved'], ['straight','Straight'], ['elbow','Elbow']],
      onChange: style => edit(() => update('style',style)) }),
    slider({ label:'Length', min:1, max:Math.max(250,Math.ceil(length/short*100)),
      value:length/short*100, unit:'%', ...live(v => update('tip',point(short*v/100,angle))) }),
    slider({ label:'Direction', min:-180, max:180, value:angle*180/Math.PI,
      unit:'°', ...live(v => update('tip',point(length,v*Math.PI/180))) }),
    settings.style === 'curved' ? slider({ label:'Bend', min:-100, max:100, value:settings.bend,
      unit:'%', ...live(v => update('bend',v)) }) : null,
    slider({ label:'Thickness', min:2, max:40, value:settings.width, ...live(v => update('width',v)) }),
    slider({ label:'Arrowhead', min:8, max:120, value:settings.head, ...live(v => update('head',v)) }),
    h('button.btn.small', { disabled: !p.arrow, onclick: () => edit(() => { delete p.arrow; }) }, 'Reset arrow'));
}

function restorePiecesButton(p) {
  if (!Object.keys(p.hiddenPieces || {}).length) return null;
  return h('button.btn.small', { onclick: () => edit(() => { delete p.hiddenPieces; }) },
    icon('reset', 14), 'Restore removed pieces');
}

function styleTab(c) {
  const tpl = c.type === 'element' ? elementById(c.template) : backgroundById(c.template);
  const p = c.params;
  p.colors ||= [...(tpl?.colors || [])];
  const rows = p.colors.map((col, i) => colorRow({ label: i === 0 ? 'Color' : `Color ${i + 1}`, value: col, onStart: checkpoint, onInput: (v) => { p.colors[i] = v; changed('drag'); app.player.requestRender(); }, onChange: () => changed() }));
  const extra = [];
  if (tpl?.art) {
    extra.push(...artControls(tpl,p,live,c.duration));
    if (!p.tint) rows.length=0;
  }
  if (tpl?.vector) extra.push(...inkControls(tpl,p,live,c.duration));
  if (tpl?.emoji) {
    const inp = h('input.grow', { type: 'text', value: p.emoji || tpl.emoji, style: { fontSize: '18px' } });
    inp.addEventListener('change', () => edit(() => { p.emoji = inp.value; }));
    extra.push(h('div.row', h('label', 'Emoji'), inp));
  }
  // stickers with their own editable text or numbers
  const FIELDS = {
    'el-frame-polaroid': [['caption', 'Caption', 'good times ♥']],
    'el-tooltip': [['label', 'Label', 'Click here']],
    'el-number-badge': [['label', 'Number', '1']],
    'el-question': [['label', 'Symbol', '?']],
    'el-badge-burst': [['label', 'Label', 'NEW!']],
    'el-logo-badge': [['initials', 'Initials', 'AB']],
    'el-stars-rating': [['rating', 'Stars (0–5)', '5', 'number']],
    'bg-reel': [['startNumber', 'Count down from', '5', 'number']],
    'el-like-count': [['count', 'Count to', '9999', 'number']],
  };
  for (const [key, label, def, type] of FIELDS[c.template] || []) {
    const inp = h('input.grow', { type: type === 'number' ? 'number' : 'text', value: p[key] ?? def });
    if (key === 'startNumber') { inp.min = 1; inp.max = 99; }
    inp.addEventListener('change', () => edit(() => {
      p[key] = type === 'number' ? Number(inp.value) : inp.value;
      if (key === 'startNumber') inp.value = p[key] = clamp(Math.round(p[key]), 1, 99);
    }));
    extra.push(h('div.row', h('label', label), inp));
  }
  if (c.template === 'el-endcards') {
    [0, 1].forEach((i) => {
      const inp = h('input.grow', { type: 'text', value: p.labels?.[i] ?? ['Watch next', 'Best of'][i] });
      inp.addEventListener('change', () => edit(() => { p.labels = [...(p.labels || ['Watch next', 'Best of'])]; p.labels[i] = inp.value; }));
      extra.push(h('div.row', h('label', `Box ${i + 1}`), inp));
    });
  }
  return [
    ...templatePhotoControls(c, live),
    ...(c.template.startsWith('bg-photo-') ? [section('Overlay', toggle({
      label:'Shade for text', value:p.photoShade ?? !!c.sourcePackId,
      onChange:value => edit(() => { p.photoShade = value; }),
    }))] : []),
    section('Style', ...extra, ...rows, restorePiecesButton(p), slider({ label: 'Size', min: 20, max: 300, value: Math.round((p.size || 1) * 100), unit: '%', reset: 100, ...live((v) => { p.size = v / 100; }) })),
    section('Duration', slider({ label: 'Length', min: 0.5, max: 120, step: 0.1, value: c.duration, unit: 's', ...live((v) => { c.duration = v; }) })),
  ];
}

function adjustTab(c) {
  return [
    section('Adjustment layer', h('div.hint', 'Everything on the tracks below this clip gets these looks while it plays.')),
    ...effectsTab(c),
    section('Filter', h('div.row', h('select.grow', { onchange: (e) => edit(() => { c.filter = e.target.value ? { id: e.target.value, amount: c.filter?.amount ?? 1 } : null; }) },
      h('option', { value: '' }, '— None —'), FILTERS.map((f) => h('option', { value: f.id, selected: c.filter?.id === f.id }, `${f.cat} · ${f.name}`)))),
    c.filter ? slider({ label: 'Amount', min: 0, max: 100, value: Math.round((c.filter.amount ?? 1) * 100), unit: '%', ...live((v) => { c.filter.amount = v / 100; }) }) : null),
  ];
}
