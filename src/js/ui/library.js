import { openRelinkMedia } from './relink.js';
import { vectorImport } from './vector-art.js';
// Left panel: Media, Audio, Titles, Transitions, Effects, Filters, Stickers.
import { h, icon, fmtDur, fileUrl } from '../util.js';
import { store, ASPECTS, changed } from '../state.js';
import { TITLES, TITLE_CATS, titleById, titleCategory } from '../templates/titles.js';
import { TRANSITIONS, TRANSITION_CATS } from '../templates/transitions.js';
import { EFFECTS, EFFECT_CATS, FILTERS, FILTER_CATS } from '../templates/effects.js';
import { ELEMENTS, ELEMENT_CATS, BACKGROUNDS, BACKGROUND_CATS } from '../templates/elements.js';
import { AUDIO_LIBRARY, AUDIO_CATS, librarySound } from '../templates/audiolib.js';
import { thumbs } from '../engine/media.js';
import { PACKS, PACK_CATS } from '../templates/packs.js';
import { suggestedMatches } from '../templates/matches.js';
import { SECTION_CATS } from '../templates/sequences.js';
import { insertItem, importPaths, app } from '../actions.js';
import { drawPreview, makeThumbCanvas, postersReady, plainBacking } from './previews.js';
import { previewThemes, previewSubject, samplePair, projectSample, shotsFor, shotNames, motionShot } from './preview-media.js';
import { dnd } from './dnd.js';
import { showMenu, toast, modal } from './widgets.js';

export const TABS = [
  { id: 'media', label: 'Media', icon: 'media' },
  { id: 'audio', label: 'Audio', icon: 'audio' },
  { id: 'pack', label: 'Sequences', icon: 'film' },
  { id: 'title', label: 'Titles', icon: 'title' },
  { id: 'transition', label: 'Transitions', icon: 'transition' },
  { id: 'effect', label: 'Effects', icon: 'effect' },
  { id: 'filter', label: 'Filters', icon: 'filter' },
  { id: 'element', label: 'Stickers', icon: 'sticker' },
];

const state = { tab: 'media', cat: {}, q: '' };

// ---------- favourites: starred items, kept between sessions, with their own category per tab ----------
const FAV = 'Favorites', FAV_KEY = 'current.favorites';
const favs = (() => { try { return new Set(JSON.parse(localStorage.getItem(FAV_KEY) || '[]')); } catch { return new Set(); } })();
export const isFavorite = (kind, id) => favs.has(`${kind}:${id}`);
export function toggleFavorite(kind, id) {
  const k = `${kind}:${id}`;
  if (favs.has(k)) favs.delete(k); else favs.add(k);
  try { localStorage.setItem(FAV_KEY, JSON.stringify([...favs])); } catch { /* still works for this session */ }
  return favs.has(k);
}
let root, grid, catsEl, searchEl, observer, previewBar, previewSelect, relinkButton;
let choice = 'auto', projectRefs = [], mediaReady = postersReady;
let originalPacks, shotChoice = '', shotSelect;

function updatePreviewBar() {
  const packs = state.tab === 'pack';
  previewBar.hidden = ['media', 'audio', 'background'].includes(state.tab) ||
    (packs && ['Education','Professional'].includes(state.cat.pack)) ||
    (state.tab === 'element' && /^(Emoji|Annotate|Arrows|Shapes)/.test(state.cat.element)) ||
    (state.tab === 'title' && state.cat.title === 'Callouts');
  if (previewBar.hidden) return;
  const media = store.project.media.filter(m => ['image','video'].includes(m.type) && !m.missing);
  const option = (value, label) => h('option', { value }, label);
  const files = media.map(m => option('media:' + m.id, m.name));
  previewSelect.replaceChildren(...(packs ? [option('original', 'Original background')] : []),
    option('auto', 'Suggested by theme'),
    h('optgroup', { label: 'Sample media' }, previewThemes.map(theme => option(theme, theme))),
    ...(files.length ? [h('optgroup', { label: 'Project media' }, files)] : []));
  const selected = media.findIndex(m => 'media:' + m.id === choice);
  if (choice.startsWith('media:') && selected < 0) choice = 'auto';
  // Hand-designed intro/outro covers open as authored. Subject sections
  // initially show their themes. Respect an explicit selection in either.
  const covers = ['Intros','Outros'].includes(state.cat.pack);
  const original = originalPacks ?? (covers && choice === 'auto');
  previewSelect.value = packs && original ? 'original' : choice;
  const shots = shotsFor(previewSelect.value);
  shotSelect.hidden = !shots.length;
  if (shots.length) {
    shotSelect.replaceChildren(option('', 'Variety'), ...shots.map(id =>
      option(id, shotNames[id] + (motionShot(id) ? ' · Video' : ''))));
    shotSelect.value = shotChoice;
  }
  if (selected >= 0 && previewSelect.value !== 'original') {
    projectRefs = [projectSample(media[selected])];
    if (state.tab === 'transition' && media.length > 1) projectRefs.push(projectSample(media[(selected+1)%media.length]));
    mediaReady = Promise.all([postersReady, ...projectRefs.map(ref => ref.ready)]);
  }
}

function cardMedia(item) {
  if (item.kind === 'pack' && (previewSelect.value === 'original' || !item.layers.some(l => l.kind === 'title'))) return;
  if (item.kind === 'pack' && choice === 'auto' && !projectRefs.length &&
      (item.id.endsWith('-arcade') || item.layers.some(l => l.kind === 'background' && (l.id.startsWith('bg-photo-') || l.id === 'bg-blackboard') ||
        l.kind === 'title' && /-(editorial|slate)$/.test(l.id)))) return;
  if (item.kind === 'background' || plainBacking(item) || item.authored) return;
  if (projectRefs.length) return [projectRefs[0], projectRefs[1] || 'lake'];
  return samplePair(item, choice, shotChoice);
}

export function initLibrary(el) {
  root = el;
  store.on('play', playing => {
    if (!playing) return;
    stopPreview();
    for (const video of grid.querySelectorAll('video.hover')) releaseVideo(video);
    projectRefs.forEach(ref => ref.stop());
  });
  const tabs = h('div.lib-tabs', TABS.map((t) => h('button.lib-tab', { 'data-tab': t.id, onclick: () => setTab(t.id) }, icon(t.icon, 20), t.label)));
  catsEl = h('div.lib-cats');
  searchEl = h('input', { type: 'text', placeholder: 'Search', oninput: () => { state.q = searchEl.value.trim().toLowerCase(); renderGrid(); } });
  const importBtn = h('button.btn.small', { onclick: doImport, title: 'Import media files' }, icon('upload', 15), 'Import');
  relinkButton = h('button.btn.small', { onclick: () => openRelinkMedia(), title:'Relink missing media' }, 'Relink');
  grid = h('div.grid');
  previewSelect = h('select', { 'aria-label': 'Preview background', onchange: () => {
    originalPacks = state.tab === 'pack' ? previewSelect.value === 'original' : undefined;
    if (previewSelect.value !== 'original') {
      choice = previewSelect.value;
      shotChoice = '';
    }
    renderGrid();
  } });
  shotSelect = h('select', { 'aria-label': 'Preview shot', onchange: () => {
    shotChoice = shotSelect.value;
    renderGrid();
  } });
  previewBar = h('div.preview-media', { title: 'Changes library previews only. Transitions use the next project item as the second shot when available.' }, 'Preview on', previewSelect, shotSelect);
  const main = h('div.lib-main', h('div.lib-head', h('div.search', icon('search', 15), searchEl), relinkButton, importBtn), previewBar, grid);
  root.append(tabs, h('div.lib-body', catsEl, main));
  // file drops from the desktop
  grid.addEventListener('dragover', (e) => { if (e.dataTransfer.types.includes('Files')) { e.preventDefault(); grid.classList.add('drop-glow'); } });
  grid.addEventListener('dragleave', () => grid.classList.remove('drop-glow'));
  grid.addEventListener('drop', async (e) => {
    grid.classList.remove('drop-glow');
    if (!e.dataTransfer.files.length) return;
    e.preventDefault();
    const paths = [...e.dataTransfer.files].map((f) => window.native.pathForFile(f)).filter(Boolean);
    setTab('media');
    await importPaths(paths);
  });
  observer = new IntersectionObserver((entries) => entries.forEach((en) => { if (en.isIntersecting) { en.target.__paint?.(); observer.unobserve(en.target); } }), { root: grid, rootMargin: '200px' });
  store.on('media', () => {
    if (state.tab === 'media' || choice.startsWith('media:')) renderGrid();
    else if (state.tab !== 'audio') updatePreviewBar();
  });
  store.on('scene-photo', id => {
    for (const thumb of grid.querySelectorAll('[data-scene-photo]')) {
      if (thumb.dataset.scenePhoto === id) thumb.__paint?.();
    }
  });
  store.on('brand', () => { if (state.tab !== 'media' && state.tab !== 'audio') renderGrid(); });
  store.on('change', (k) => { if (state.tab === 'media' && k === 'history') renderGrid(); });
  store.on('selection', refreshSuggestions);
  store.on('change', kind => { if (kind !== 'drag') refreshSuggestions(); });
  setTab('media');
}

export async function doImport() {
  const paths = await window.native.importMedia();
  if (paths.length) { setTab('media', 'Project Media'); await importPaths(paths); }
}

export function setTab(id, cat) {
  const previousTab = state.tab;
  const previousCategory = state.cat[previousTab];
  stopPreview();
  state.tab = id;
  if (cat) state.cat[id] = id === 'title' ? titleCategory(cat) : cat;
  root.querySelectorAll('.lib-tab').forEach((b) => b.classList.toggle('active', b.dataset.tab === id));
  renderCats();
  renderGrid();
  if (id !== previousTab || state.cat[id] !== previousCategory) grid.scrollTop = 0;
}

function catsFor(tab) {
  switch (tab) {
    case 'media': return ['Project Media', ...BACKGROUND_CATS];
    case 'audio': return ['Project Audio', FAV, ...AUDIO_CATS];
    case 'pack': return [FAV, ...PACK_CATS];
    case 'title': return ['All', FAV, ...TITLE_CATS];
    case 'transition': return ['All', FAV, ...TRANSITION_CATS];
    case 'effect': return ['All', FAV, ...EFFECT_CATS];
    case 'filter': return ['All', FAV, ...FILTER_CATS];
    case 'element': return ['All', FAV, ...ELEMENT_CATS];
    default: return [];
  }
}

// Every item a tab offers from the built-in library (the ones that can be starred).
function libraryFor(tab) {
  const as = (list, kind) => list.map((x) => ({ ...x, kind }));
  switch (tab) {
    case 'audio': return as(AUDIO_LIBRARY, 'audio-lib');
    case 'pack': return as(PACKS, 'pack');
    case 'title': return as(TITLES.filter((t) => !t.seq), 'title');
    case 'transition': return as(TRANSITIONS, 'transition');
    case 'effect': return as(EFFECTS, 'effect');
    case 'filter': return as(FILTERS, 'filter');
    case 'element': return as(ELEMENTS, 'element');
    default: return [];
  }
}

function itemsFor(tab, cat) {
  if (cat === FAV) return libraryFor(tab).filter((x) => isFavorite(x.kind, x.id));
  const all = (list, kind) => list.filter(x => cat === 'All' || (kind === 'title'
    ? titleCategory(x.cat) === cat || titleCategory(x.role) === cat
    : x.cat === cat)).map(x => ({ ...x, kind }));
  switch (tab) {
    case 'media':
      if (cat === 'Project Media') return store.project.media.filter((m) => m.type !== 'audio').map((m) => ({ kind: 'media', id: m.id, name: m.name, m }));
      return BACKGROUNDS.filter((b) => b.cat === cat).map((b) => ({ ...b, kind: 'background' }));
    case 'audio':
      if (cat === 'Project Audio') return store.project.media.filter((m) => m.type === 'audio' && !m.library).map((m) => ({ kind: 'media', id: m.id, name: m.name, m }));
      return AUDIO_LIBRARY.filter((a) => a.cat === cat).map((a) => ({ ...a, kind: 'audio-lib' }));
    case 'pack': return PACKS.filter((x) => x.cat === cat).map((x) => ({ ...x, kind: 'pack' }));
    case 'title': return all(TITLES.filter((t) => !t.seq), 'title');
    case 'transition': return all(TRANSITIONS, 'transition');
    case 'effect': return all(EFFECTS, 'effect');
    case 'filter': return all(FILTERS, 'filter');
    case 'element': return all(ELEMENTS, 'element');
    default: return [];
  }
}

function renderCats() {
  const cats = catsFor(state.tab);
  if (!cats.includes(state.cat[state.tab])) state.cat[state.tab] = cats.find((c) => c !== FAV);
  catsEl.replaceChildren(...cats.map((c) => h('div.lib-cat', { class: `lib-cat${c === state.cat[state.tab] ? ' active' : ''}${c === FAV ? ' fav-cat' : ''}`, 'data-cat': c, onclick: () => setTab(state.tab, c) },
    c === FAV ? h('i', icon('star', 12), c) : c, h('span', countFor(c)))));
}
const countFor = (c) => { const n = itemsFor(state.tab, c).length; return n || ''; };

function usedIds() {
  const s = new Set();
  for (const c of store.project.clips) { if (c.mediaId) s.add(c.mediaId); if (c.template) s.add(c.template); }
  return s;
}

function refreshSuggestions() {
  if (!grid || !store.project) return;
  const items = state.q || state.cat[state.tab] === FAV
    ? [] : suggestedMatches(store.project.clips, store.selection, state.tab);
  const old = grid.querySelector('.suggested-matches');
  const key = JSON.stringify(items.map(({ id, source }) => [id, source]));
  if (old?.dataset.matches === key) return;
  if (old) {
    for (const thumb of old.querySelectorAll('.thumb')) observer.unobserve(thumb);
    old.remove();
  }
  if (!items.length) return;
  const used = usedIds();
  const cards = items.map(it => {
    const el = card(it, used);
    el.append(h('div.match-reason', 'Matches ' + it.source));
    return el;
  });
  grid.prepend(h('section.suggested-matches', { 'data-matches': key, 'aria-label': 'Suggested matches' },
    h('div.grid-head', 'Suggested matches'), h('div.match-cards', cards)));
}

export function renderGrid() {
  if (!grid) return;
  relinkButton.classList.toggle('hidden', !['media','audio'].includes(state.tab) || !store.project.media.some(m => m.missing));
  observer.disconnect();
  projectRefs.forEach(ref => ref.stop());
  projectRefs = [];
  mediaReady = postersReady;
  updatePreviewBar();
  grid.classList.toggle('text-cards', state.tab === 'title' || state.tab === 'pack');
  const cat = state.cat[state.tab];
  let items = state.q
    ? catsFor(state.tab).filter((c) => c !== 'All' && c !== FAV).flatMap((c) => itemsFor(state.tab, c))
    : itemsFor(state.tab, cat);
  if (state.q) items = items.filter((i, idx, arr) => (i.kind === 'title' ? [i.cat, titleCategory(i.cat), i.name, i.role].join(' ') : i.name).toLowerCase().includes(state.q) && arr.findIndex((x) => x.id === i.id) === idx);
  const used = usedIds();
  const kids = [];
  if(state.tab==='element' && cat==='Vector Ink' && !state.q) kids.push(vectorImport(insertItem));
  if ((state.tab === 'media' && cat === 'Project Media') || (state.tab === 'audio' && cat === 'Project Audio')) {
    if (!state.q) kids.push(h('div.import-tile', { onclick: doImport }, icon('upload', 22), 'Import media', h('span.hint', 'or drop files here')));
  }
  // Themed sequence sections hold intros, mid-rolls and outros: show each kind under its own heading.
  const grouped = state.tab === 'pack' && SECTION_CATS.includes(cat) && !state.q;
  if (grouped) {
    const ROLES = [['intro', 'Intros', 'added at the start'], ['mid', 'Mid-rolls', 'added at the playhead'], ['outro', 'Outros', 'added at the end']];
    for (const [role, label, where] of ROLES) {
      const list = items.filter((i) => i.role === role);
      if (!list.length) continue;
      kids.push(h('div.grid-head', { 'data-role': role }, label, h('span', ` · ${where}`)));
      for (const it of list) kids.push(card(it, used));
    }
  } else for (const it of items) kids.push(card(it, used));
  if (!items.length && state.tab === 'media' && cat === 'Project Media' && !state.q) kids.push(h('div.empty-note', 'Import videos, photos and music, or drag files in from your file manager.'));
  if (!items.length && state.q) kids.push(h('div.empty-note', 'Nothing matches that search.'));
  if (!items.length && cat === FAV && !state.q) kids.push(h('div.empty-note', 'Nothing starred yet. Hover over anything in this tab and click its star to keep it here.'));
  for (const video of grid.querySelectorAll('video.hover')) releaseVideo(video);
  grid.replaceChildren(...kids);
  refreshSuggestions();
  if (preview.btn && !grid.contains(preview.btn)) stopPreview();
}

// Enlarged, pausable proof with selectable text for details too small to fit
// on a library card. Play from the entrance and let the user pause or scrub.
function inspectTemplate(it, pair, trigger) {
  stopPreview();
  if (store.playing) app.player.pause();
  const canvas = makeThumbCanvas(1280);
  const duration = it.dur || 5;
  const labels = it.kind === 'pack'
    ? it.layers.filter(l => l.kind === 'title').flatMap(l => l.texts || titleById(l.id)?.texts || [])
    : it.texts || [];
  const copy = h('div.proof-copy', labels.filter(Boolean).map(text => h('div', String(text))));
  const play = h('button.btn.small', { type: 'button' }, 'Play');
  const scrub = h('input', { type: 'range', min: 0, max: duration, step: 0.01, 'aria-label': 'Preview time' });
  const time = h('span');
  const formats = { '16:9': [1280,720], '9:16': [720,1280], '1:1': [720,720] };
  const format = h('select', { 'aria-label': 'Preview aspect ratio' },
    Object.keys(formats).map(label => h('option', label)));
  const controls = h('div.proof-controls', play, scrub, time, format);
  format.onchange = () => {
    [canvas.width, canvas.height] = formats[format.value];
    paint(position, !!raf);
  };
  const refs = [...projectRefs];
  let raf = 0, position = 0;
  const paint = (t, moving) => {
    position = t;
    scrub.value = t;
    scrub.style.setProperty('--fill', `${(scrub.valueAsNumber / duration) * 100}%`);
    time.textContent = t.toFixed(1) + ' / ' + duration + ' s';
    drawPreview(canvas, it.kind, it.id, t, duration, undefined, moving ? t : undefined, pair);
  };
  function pause() {
    cancelAnimationFrame(raf);
    raf = 0;
    play.textContent = 'Play';
    refs.forEach(ref => ref.stop());
  }
  play.onclick = () => {
    if (raf) { pause(); return; }
    const start = performance.now() - position*1000;
    play.textContent = 'Pause';
    let last = -Infinity;
    const tick = now => {
      if (!canvas.isConnected) { pause(); return; }
      if (now - last >= 1000 / 30 - 1) {
        paint(Math.max(0, (now-start)/1000) % duration, true);
        last = now;
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
  };
  scrub.oninput = () => { pause(); paint(Number(scrub.value), false); };
  if (it.kind === 'pack' && pair) {
    const original = h('input', { type: 'checkbox' });
    const sample = pair;
    original.onchange = () => {
      pause();
      pair = original.checked ? undefined : sample;
      paint(position, false);
    };
    controls.append(h('label', original, ' Original background'));
  }
  modal({
    title: it.name, width: 'min(1050px, 94vw, 110vh)',
    body: h('div.template-proof', canvas, controls, copy),
    actions: [{ label: 'Add to timeline', primary: true, run: close => {
      close();
      insertItem({ kind: it.kind, id: it.id }).catch(err => toast(err.message, 'err'));
    } }],
    onClose: () => { pause(); trigger.focus({preventScroll:true}); },
  });
  paint(position, false);
  play.focus();
  play.click();
}

function card(it, used) {
  const pl = { kind: it.kind, id: it.id };
  const isAudio = it.kind === 'audio-lib' || (it.kind === 'media' && it.m.type === 'audio');
  let thumb;
  if (it.kind === 'media' && !isAudio) {
    thumb = h('div.thumb', { style: { backgroundImage: thumbs.get(it.id) ? `url(${thumbs.get(it.id)})` : '' } },
      it.m.type === 'video' ? h('span.badge', fmtDur(it.m.duration)) : h('span.badge', 'Photo'));
    if (it.m.type === 'video' && !it.m.missing) {
      // hover: silent looping preview; button: play with sound
      const btn = h('button.audio-play', { title: 'Preview with sound', onclick: (e) => { e.stopPropagation(); togglePreview(it, btn, thumb); } }, icon('play', 18));
      thumb.append(btn);
      if (preview.id === it.id) { setBtn(btn, true); preview.btn = btn; }
      thumb.addEventListener('mouseenter', () => { if (!store.playing && preview.id !== it.id) hoverVideo(it, thumb); });
      thumb.addEventListener('mouseleave', () => { if (preview.id !== it.id) releaseVideo(thumb.querySelector('video.hover')); });
    }
  } else if (isAudio) {
    const dur = it.kind === 'audio-lib' ? it.dur : it.m.duration;
    const btn = h('button.audio-play', { title: 'Preview', onclick: (e) => { e.stopPropagation(); togglePreview(it, btn); } }, icon('play', 18));
    if (preview.id === it.id) { btn.classList.add('playing'); btn.replaceChildren(icon('pause', 18)); preview.btn = btn; }
    thumb = h('div.thumb', icon(it.cat === 'Music' || it.kind === 'media' ? 'audio' : 'zap', 26), btn, h('span.badge', fmtDur(dur)));
  } else {
    const hasText = it.kind === 'title' || it.kind === 'pack';
    const cv = makeThumbCanvas(hasText ? 480 : 320);
    thumb = h('div.thumb', cv);
    if (it.kind === 'background' && it.id.startsWith('bg-photo-')) thumb.dataset.scenePhoto = it.id.slice(9);
    const midT = it.kind === 'pack' ? Math.min(2.4, it.dur * 0.5) : it.kind === 'transition' ? (it.id === 'tr-meridian' ? 0.28 : 1.0) : it.kind === 'title' ? Math.min(2.2, (it.dur || 5) * 0.5) : it.kind === 'element' ? 1.5 : 1.5;
    const pair = cardMedia(it);
    if (pair) {
      const label = typeof pair[0] === 'string' ? shotNames[pair[0]] : previewSelect.selectedOptions[0]?.textContent;
      const theme = choice === 'auto' ? previewSubject(it) + ' · ' : '';
      thumb.title = theme + label + (it.kind === 'pack' ? ' (preview only)' : '');
    }
    if (hasText) {
      thumb.tabIndex = 0;
      thumb.setAttribute('role','button');
      thumb.setAttribute('aria-label','Enlarge ' + it.name);
      thumb.title = 'Enlarge preview' + (thumb.title ? ' · ' + thumb.title : '');
      const open = () => {
        cancelAnimationFrame(raf);
        raf = 0;
        paintPoster();
        inspectTemplate(it, pair, thumb);
      };
      thumb.addEventListener('click', open);
      thumb.addEventListener('keydown', e => {
        if (e.key !== 'Enter' && e.key !== ' ') return;
        e.preventDefault(); e.stopPropagation(); open();
      });
    }
    const paintPoster = () => drawPreview(cv, it.kind, it.id, midT, it.dur, undefined, undefined, pair);
    thumb.__paint = () => mediaReady.then(() => {
      if (!raf && cv.isConnected) paintPoster();
    });
    observer.observe(thumb);
    let raf = 0, t0 = 0;
    thumb.addEventListener('mouseenter', () => {
      if (raf || store.playing) return;
      t0 = performance.now();
      let last = -Infinity;
      const loop = now => {
        if (!cv.isConnected || store.playing || !thumb.matches(':hover')) { raf = 0; return; }
        if (now - last < 48) { raf = requestAnimationFrame(loop); return; }
        last = now;
        const t = Math.max(0, (now - t0) / 1000);
        drawPreview(cv, it.kind, it.id, it.kind === 'transition' ? t : t % (it.dur || 5), it.dur, undefined, t, pair);
        raf = requestAnimationFrame(loop);
      };
      raf = requestAnimationFrame(loop);
    });
    thumb.addEventListener('mouseleave', () => { cancelAnimationFrame(raf); raf = 0; projectRefs.forEach(ref => ref.stop()); paintPoster(); });
  }
  const addBtn = it.m?.missing
    ? h('button.add.missing-link', { title:'Relink missing media', 'aria-label':'Relink '+it.m.name,
        onclick:e => { e.stopPropagation(); openRelinkMedia(it.id); } }, icon('media',14))
    : h('button.add', { title: 'Add to timeline', onclick: (e) => { e.stopPropagation(); insertItem(pl).catch((err) => toast(err.message, 'err')); } }, icon('plus', 15));
  let star = null;
  if (it.kind !== 'media' && it.kind !== 'background') {
    const tip = (on) => (on ? 'Remove from Favorites' : 'Add to Favorites');
    const on = isFavorite(it.kind, it.id);
    star = h('button.fav', { class: `fav${on ? ' on' : ''}`, title: tip(on), onclick: (e) => {
      e.stopPropagation();
      const now = toggleFavorite(it.kind, it.id);
      star.classList.toggle('on', now); star.title = tip(now);
      renderCats();
      if (state.cat[state.tab] === FAV && !state.q) renderGrid();
    } }, icon('star', 14));
  }
  const el = h('div.card', { class: `card${isAudio ? ' audio' : ''}${it.m?.missing ? ' missing' : ''}`, draggable: true, title: it.m?.missing ? `${it.name} (missing)` : it.name },
    thumb, addBtn, star, used.has(it.id) ? h('span.used', icon('check', 11)) : null, h('div.name', it.name));
  el.addEventListener('dragstart', (e) => {
    dnd.payload = pl;
    dnd.duration = it.kind === 'media' ? (it.m.type === 'image' ? 5 : it.m.duration) : it.kind === 'audio-lib' ? it.dur : it.kind === 'transition' ? 1 : it.dur || 5;
    e.dataTransfer.setData('text/plain', it.name);
    e.dataTransfer.effectAllowed = 'copy';
  });
  el.addEventListener('dragend', () => { dnd.payload = null; store.emit('dndend'); });
  if (isAudio) el.addEventListener('dblclick', () => el.querySelector('.audio-play')?.click());
  if (it.kind === 'media') {
    el.addEventListener('contextmenu', (e) => {
      e.preventDefault();
      showMenu(e.clientX, e.clientY, [
        { label: 'Add to timeline', icon: 'plus', disabled:it.m.missing, run: () => insertItem(pl) },
        { label: 'Relink file…', icon:'media', run:() => openRelinkMedia(it.id) },
        { label: 'Show in folder', icon: 'folder', disabled:it.m.missing, run: () => window.native.showItem(it.m.path) },
        '-',
        { label: 'Remove from project', icon: 'trash', run: () => removeMedia(it.id) },
      ]);
    });
  }
  return el;
}

function removeMedia(id) {
  const n = store.project.clips.filter((c) => c.mediaId === id || c.params?.journal?.mediaId === id || c.params?.photos?.includes(id) || c.anim?.matte?.mediaId === id).length;
  if (n) { toast(`Used by ${n} clip${n > 1 ? 's' : ''} on the timeline. Delete those first.`, 'err'); return; }
  store.project.media = store.project.media.filter((m) => m.id !== id);
  changed();
  store.emit('media');
}

export { ASPECTS };

// ---------- audio preview (play / pause on audio cards) ----------
const preview = { id: null, el: null, btn: null, source: null, serial: 0 };
function releaseVideo(video) {
  if (!video) return;
  if (video === preview.el) { stopPreview(); return; }
  video.pause();
  video.removeAttribute('src');
  video.load();
  video.remove();
}
function setBtn(btn, playing) { if (!btn) return; btn.classList.toggle('playing', playing); btn.replaceChildren(icon(playing ? 'pause' : 'play', 18)); }
function hoverVideo(it, thumb) {
  let v = thumb.querySelector('video.hover');
  if (!v) {
    v = h('video.hover', { muted: true, loop: true, playsInline: true, preload: 'auto' });
    v.muted = true;
    v.src = fileUrl(it.m.proxy || it.m.path);
    v.currentTime = Math.min(1, it.m.duration * 0.1);
    thumb.prepend(v);
  }
  v.play().catch(() => {});
  return v;
}
export function stopPreview() {
  preview.serial++;
  if (preview.source) {
    preview.source.onended = null;
    preview.source.stop();
    preview.source.disconnect();
    preview.source = null;
  }
  if (preview.el) {
    preview.el.pause();
    preview.el.onended = null;
    preview.el.removeAttribute('src');
    preview.el.load();
    preview.el.remove();
  }
  setBtn(preview.btn, false);
  Object.assign(preview, { id: null, el: null, btn: null });
}
async function togglePreview(it, btn, thumb) {
  if (preview.id === it.id) { stopPreview(); return; }
  stopPreview();
  if (store.playing) app.player.pause();
  const serial = preview.serial;
  preview.id = it.id; preview.btn = btn;
  setBtn(btn, true);
  if (thumb) {
    const v = hoverVideo(it, thumb);
    v.muted = false; v.loop = false;
    preview.el = v;
    v.onended = () => { if (preview.el === v) stopPreview(); };
    v.play().catch(() => { if (preview.serial !== serial) return; stopPreview(); toast('Could not play this video.', 'err'); });
    return;
  }
  try {
    if (it.kind === 'audio-lib') {
      const ctx = app.player.actx;
      await ctx.resume();
      if (preview.serial !== serial) return;
      const { buffer } = await librarySound(it);
      if (preview.serial !== serial) return;
      const source = preview.source = ctx.createBufferSource();
      source.buffer = buffer;
      source.connect(ctx.destination);
      source.onended = () => { if (preview.source === source) stopPreview(); };
      source.start();
      return;
    }
    const path = it.m.proxy || it.m.path;
    const a = new Audio(fileUrl(path));
    preview.el = a;
    a.onended = () => { if (preview.el === a) stopPreview(); };
    await a.play();
  } catch (e) { if (preview.serial !== serial) return; stopPreview(); toast('Could not play this sound.', 'err'); }
}
