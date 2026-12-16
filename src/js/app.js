// Current: application bootstrap, top bar, menus, start screen, shortcuts and project files.
import { h, icon, clamp, fmtDur, keyLabel, IS_MAC } from './util.js';
import { store, newProject, undo, redo, ASPECTS, changed, select } from './state.js';
import { Compositor } from './engine/renderer.js';
import { Player } from './engine/player.js';
import { warm } from './engine/media.js';
import { initLibrary, doImport, setTab, renderGrid, TABS } from './ui/library.js';
import { initPreview, busy } from './ui/preview.js';
import { initTimeline, zoomFit, setZoom, render as renderTimeline } from './ui/timeline.js';
import { initInspector } from './ui/inspector.js';
import { openExport } from './ui/export.js';
import { openVoiceover } from './ui/voiceover.js';
import { openScreenRecord } from './ui/screenrec.js';
import { openCaptions, openCaptionEditor } from './ui/captions.js';
import { loadBrand } from './brand.js';
import { brandChip, brandMenu, openBrandKits } from './ui/brand.js';
import { clipItems, toolsItems, selectedClip, inspect } from './ui/clipmenu.js';
import { assistantPill } from './ui/assistant.js';
import { initPanel, panelButton, openPanel } from './ui/panel.js';
import { ONLINE, TRADEMARK } from './agent/privacy.js';
import { initConnector } from './agent/connector.js';
import { buildDemo } from './templates/demos.js';
import { demoGrid } from './ui/demo-gallery.js';
import { projectDocument, resolvePackMedia } from './engine/pack-paths.js';
import { PROJECT_TEMPLATES } from './templates/projects.js';
import { packById } from './templates/packs.js';
import { drawPreview, makeThumbCanvas } from './ui/previews.js';
import { showMenu, closeMenu, modal, toast, initTips, setNativeMenus, menuData } from './ui/widgets.js';
import { initMacMedia } from './ui/macmedia.js';
import { startTheme, themeMenuItem } from './ui/theme.js';
import { openSettings } from './ui/macsettings.js';
import {
  app, buildFromTemplate, splitAtPlayhead, deleteSelected, duplicateSelected, copySelected, cutSelected, paste, selectAll, freezeFrame, detachAudio, nudgeSelection,
} from './actions.js';

const FONT_FAMILIES = ['Montserrat', 'Poppins', 'Inter', 'Oswald', 'Bebas Neue', 'Anton', 'Archivo Black', 'Playfair Display', 'Abril Fatface', 'Lobster', 'Pacifico', 'Dancing Script', 'Great Vibes', 'Caveat', 'Permanent Marker', 'Bangers', 'Righteous', 'Orbitron', 'Monoton', 'Press Start 2P', 'Rubik Mono One', 'Space Grotesk', ...(IS_MAC ? ['Noto Sans', 'DejaVu Serif', 'Liberation Mono'] : [])];

let nameInput, dirtyDot;

import { scenePhotosReady } from './templates/photo-scenes.js';

async function boot() {
  await scenePhotosReady;
  document.documentElement.classList.toggle('mac', IS_MAC); // macOS look: see html.mac in app.css
  if (IS_MAC) { // fonts Ubuntu has installed, bundled for macOS
    const css = h('link', { rel: 'stylesheet', href: 'css/mac-fonts.css' });
    await new Promise((r) => { css.onload = css.onerror = r; document.head.append(css); });
  }
  await Promise.all(FONT_FAMILIES.flatMap((f) => ['400', '700', '800', '900'].map((w) => document.fonts.load(`${w} 40px "${f}"`).catch(() => {}))));
  await document.fonts.load('40px "Noto Color Emoji"').catch(() => {});
  store.project = newProject();
  const canvas = document.createElement('canvas');
  let comp;
  try { comp = new Compositor(canvas); } catch (e) {
    document.body.innerHTML = `<div style="padding:40px;font:15px sans-serif;color:#eee">Current needs WebGL 2, which is not available: ${e.message}</div>`;
    return;
  }
  const player = new Player(comp);
  app.player = player;
  app.compositor = comp;
  app.busy = (msg) => busy(msg);
  window.__currentDirty = () => store.dirty;

  startTheme();
  buildTopbar();
  loadBrand();
  initLibrary(document.getElementById('library'));
  initPreview(document.getElementById('preview'), canvas);
  initInspector(document.getElementById('inspector'));
  initTimeline(document.getElementById('timeline'));
  initTips();
  initSplitters();
  initShortcuts();
  initConnector();
  initPanel();
  store.on('change', updateTitle);
  store.on('media', updateTitle);
  if (IS_MAC) { initMacMenus(); initMacMedia(); }
  window.addEventListener('dragover', (e) => e.preventDefault());
  window.addEventListener('drop', (e) => e.preventDefault());
  player.seek(0);
  if (!(await window.native.gstCheck())) toast(/Mac/.test(navigator.platform) ? 'The video encoder that comes with Current was not found, so export will not work. Reinstall Current from its .dmg.' : 'GStreamer encoders were not found, so export will not work. Install gstreamer1.0-plugins-ugly and gstreamer1.0-libav.', 'err', 12000);
  await showStart();
}

// The logo in the top bar, start screen and About box: the Mac version matches the Mac app icon.
const LOGO = IS_MAC ? 'img/logo-mac.svg' : 'img/logo.svg';

// ---------- top bar ----------
const menuDefs = []; // [label, () => items] for each menu in the top bar
function buildTopbar() {
  const bar = document.getElementById('topbar');
  const menu = (label, items) => {
    menuDefs.push([label, items]);
    const b = h('button.menu-btn', label);
    b.addEventListener('click', () => {
      const r = b.getBoundingClientRect();
      const m = showMenu(r.left, r.bottom + 4, items());
      b.classList.add('open');
      return m;
    });
    return b;
  };
  nameInput = h('input', { type: 'text', value: store.project.name, title: 'Project name' });
  nameInput.addEventListener('change', () => { store.project.name = nameInput.value.trim() || 'My Video'; store.dirty = true; updateTitle(); });
  dirtyDot = h('span.dirty.hidden', { title: 'Unsaved changes' });
  bar.append(
    h('div.brand', h('img', { src: LOGO, alt: '' }), 'Current'),
    menu('File', () => [
      { label: 'New project', icon: 'plus', kbd: 'Ctrl+N', run: newProjectFlow },
      { label: 'Open project…', icon: 'folder', kbd: 'Ctrl+O', run: () => openProject() },
      { label: 'Save', icon: 'save', kbd: 'Ctrl+S', run: () => saveProject(false) },
      { label: 'Save as…', icon: 'save', kbd: 'Ctrl+Shift+S', run: () => saveProject(true) },
      '-',
      { label: 'Import media…', icon: 'upload', kbd: 'Ctrl+I', run: doImport },
      { label: 'Export…', icon: 'download', kbd: 'Ctrl+E', run: openExport },
      '-',
      { label: 'Start screen', icon: 'film', run: showStart },
    ]),
    menu('Edit', () => [
      { label: 'Undo', icon: 'undo', kbd: 'Ctrl+Z', disabled: !store.undoStack.length, run: undo },
      { label: 'Redo', icon: 'redo', kbd: 'Ctrl+Shift+Z', disabled: !store.redoStack.length, run: redo },
      '-',
      { label: 'Cut', kbd: 'Ctrl+X', run: cutSelected },
      { label: 'Copy', icon: 'copy', kbd: 'Ctrl+C', run: copySelected },
      { label: 'Paste', kbd: 'Ctrl+V', run: paste },
      { label: 'Duplicate', kbd: 'Ctrl+D', run: duplicateSelected },
      { label: 'Select all', kbd: 'Ctrl+A', run: selectAll },
      '-',
      { label: 'Delete', icon: 'trash', kbd: 'Del', run: () => deleteSelected(false) },
      { label: 'Ripple delete', kbd: 'Shift+Del', run: () => deleteSelected(true) },
    ]),
    menu('Clip', () => {
      const c = selectedClip();
      return [
        ...(c ? [] : [{ label: 'Select a clip on the timeline to change it', icon: 'info', disabled: true }, '-']),
        { label: 'Split at playhead', icon: 'split', kbd: 'Ctrl+B', run: splitAtPlayhead },
        ...clipItems(c),
      ];
    }),
    menu('Tools', toolsItems),
    menu('View', () => [
      { ...themeMenuItem(), label: 'Theme…', run: () => openSettings() }, // macOS menus can't hold the picker, so it opens in Settings
      '-',
      { label: 'Zoom in', icon: 'zoomIn', kbd: '+', run: () => setZoom(store.zoom * 1.4) },
      { label: 'Zoom out', icon: 'zoomOut', kbd: '−', run: () => setZoom(store.zoom / 1.4) },
      { label: 'Fit timeline', icon: 'fit', kbd: 'Shift+Z', run: zoomFit },
      '-',
      ...TABS.map((t, i) => ({ label: t.label, icon: t.icon, kbd: `Alt+${i + 1}`, run: () => setTab(t.id) })),
    ]),
    menu('Brand', brandMenu),
    menu('Help', () => [
      { label: 'What’s new in Current 1.7', icon: 'news', run: () => showWhatsNew() },
      { label: 'Keyboard shortcuts', icon: 'keyboard', kbd: '?', run: showShortcuts },
      { label: 'About Current', icon: 'info', run: showAbout },
    ]),
    h('div.proj-name', dirtyDot, nameInput),
    h('div.top-right',
      assistantPill(),
      panelButton(),
      brandChip(),
      h('button.btn', { onclick: () => saveProject(false) }, icon('save', 15), 'Save'),
      h('button.btn.primary', { onclick: openExport }, icon('download', 15), 'Export')),
  );
}

// macOS: the top bar's menus go in the system menu bar instead (self-tests keep the in-page menus they click).
// The menus change with the selection and the undo history, so they are rebuilt shortly after each change.
const EDIT_OPS = { Undo: 'undo', Redo: 'redo', Cut: 'cut', Copy: 'copy', Paste: 'paste', 'Select all': 'selectAll' };
let macRuns = [], macTimer = 0;
const editingText = () => { const a = document.activeElement; return !!a && (a.isContentEditable || a.tagName === 'TEXTAREA' || (a.tagName === 'INPUT' && !['range', 'checkbox', 'color', 'button'].includes(a.type))); };
function syncMacMenus() {
  clearTimeout(macTimer);
  macTimer = setTimeout(() => {
    const runs = [];
    window.native.setAppMenu(menuDefs.map(([label, items]) => ({ label, items: menuData(items(), runs, label === 'Edit' ? EDIT_OPS : {}) })));
    macRuns = runs;
  }, 120);
}
async function initMacMenus() {
  const info = await window.native.info();
  if (info.selftest) return;
  setNativeMenus(true);
  document.documentElement.classList.add('native-menus');
  window.native.onMenuRun((id) => macRuns[id]?.());
  // Edit menu: in a text box it edits the text; anywhere else it acts on clips.
  window.native.onMenuEdit((op, id) => { if (editingText()) window.native.editText(op); else macRuns[id]?.(); });
  window.native.onMenuSettings(openSettings);
  for (const ev of ['change', 'selection', 'media', 'brand']) store.on(ev, syncMacMenus);
  window.addEventListener('focus', syncMacMenus);
  syncMacMenus();
}

function updateTitle() {
  nameInput.value = store.project.name;
  dirtyDot.classList.toggle('hidden', !store.dirty);
  window.native.setTitle(`${store.dirty ? '• ' : ''}${store.project.name} – Current`);
}

// ---------- projects ----------
function serialise(path) {
  return JSON.stringify(projectDocument(store.project,path), null, 1);
}

async function saveProject(as) {
  let path = store.path;
  if (!path || as) path = await window.native.saveProjectDialog(store.project.name);
  if (!path) return false;
  try {
    await window.native.writeText(path, serialise(path));
    store.path = path;
    store.dirty = false;
    await window.native.recentAdd({ path, name: store.project.name, thumb: frameThumb(), duration: store.project.clips.reduce((m, c) => Math.max(m, c.start + c.duration), 0), aspect: `${store.project.width}x${store.project.height}` });
    updateTitle();
    toast('Project saved');
    return true;
  } catch (e) { toast(`Could not save: ${e.message}`, 'err'); return false; }
}

function frameThumb() {
  try {
    const c = document.createElement('canvas');
    const src = app.compositor.canvas;
    c.width = 320; c.height = Math.round(320 * src.height / src.width);
    c.getContext('2d').drawImage(src, 0, 0, c.width, c.height);
    return c.toDataURL('image/jpeg', 0.7);
  } catch { return null; }
}

async function confirmDiscard() {
  if (!store.dirty || !store.project.clips.length) return true;
  const r = await window.native.message({ type: 'question', buttons: ['Save', 'Discard', 'Cancel'], defaultId: 0, cancelId: 2, message: 'Save changes to this project first?' });
  if (r === 0) return saveProject(false);
  return r === 1;
}

function loadProject(proj, path) {
  app.player.pause();
  for (const id of [...app.player.els.keys()]) app.player.dropEntry(id);
  store.project = proj;
  store.path = path;
  store.undoStack = []; store.redoStack = [];
  store.selection.clear();
  store.selectedTransition = null;
  store.time = 0;
  store.dirty = false;
  for (const m of proj.media) warm(m);
  changed('load');
  store.dirty = false;
  store.emit('selection');
  store.emit('media');
  updateTitle();
  renderGrid();
  requestAnimationFrame(() => { zoomFit(); app.player.seek(0); });
}

async function openProject(path) {
  if (!(await confirmDiscard())) return;
  path ||= await window.native.openProjectDialog();
  if (!path) return;
  try {
    const proj = JSON.parse(await window.native.readText(path));
    if (!proj.tracks || !proj.clips) throw new Error('This is not a Current project.');
    delete proj.app;
    resolvePackMedia(proj,path);
    const missing = [];
    for (const m of proj.media) { m.missing = !(await window.native.exists(m.path)); if (m.missing) missing.push(m.name); }
    loadProject(proj, path);
    closeStart();
    await window.native.recentAdd({ path, name: proj.name, thumb: null, aspect: `${proj.width}x${proj.height}` });
    if (missing.length) toast(`${missing.length} media file${missing.length > 1 ? 's are' : ' is'} missing: ${missing.slice(0, 3).join(', ')}`, 'err', 8000);
  } catch (e) { toast(`Could not open project: ${e.message}`, 'err', 6000); }
}

async function newProjectFlow() {
  if (!(await confirmDiscard())) return;
  showStart();
}

// ---------- start screen ----------
let startEl = null;
async function showStart() {
  closeStart();
  let aspect = '16:9';
  const asp = h('div.aspects', Object.keys(ASPECTS).map((k) => {
    const [w, hh] = ASPECTS[k];
    const s = 26 / Math.max(w, hh);
    return h('div.aspect', { class: `aspect${k === aspect ? ' on' : ''}`, 'data-a': k, onclick: () => { aspect = k; asp.querySelectorAll('.aspect').forEach((a) => a.classList.toggle('on', a.dataset.a === k)); } },
      h('i', { style: { width: w * s + 'px', height: hh * s + 'px' } }), k, h('small', { style: { color: 'var(--fg3)', fontSize: '10px' } }, { '16:9': 'Widescreen', '9:16': 'Vertical', '1:1': 'Square', '4:5': 'Portrait', '4:3': 'Classic', '21:9': 'Cinema' }[k]));
  }));
  const recent = await window.native.recentList();
  const recentGrid = h('div.recent', recent.length ? recent.map((r) => h('div.recent-card', { onclick: () => openProject(r.path) },
    h('div.rt', { style: { backgroundImage: r.thumb ? `url(${r.thumb})` : 'none' } }),
    h('div.ri', h('b', r.name || r.path.split('/').pop()), h('small', `${r.aspect?.replace('x', '×') || ''}${r.duration ? ' · ' + fmtDur(r.duration) : ''} · ${new Date(r.opened).toLocaleDateString()}`)),
    h('button.ibtn.sm.rm', { title: 'Remove from list', onclick: async (e) => { e.stopPropagation(); await window.native.recentRemove(r.path); showStart(); } }, icon('x', 14)))) : [h('div.hint', 'Projects you save will show up here.')]);
    startEl = h('div.start',
    h('div.start-side',
      h('div.start-logo', h('img', { src: LOGO, alt: '' }), 'Current'),
      h('div.start-size', h('div.hint', 'Aspect ratio'), asp), // centred in the panel
      h('div.start-actions', // anchored to the bottom
        h('button.btn.primary.big', { onclick: () => { const ok = !store.dirty || !store.project.clips.length; if (!ok && !confirm('Discard the current project?')) return; loadProject(newProject({ aspect }), null); closeStart(); } }, icon('plus', 18), 'New Project'),
        h('button.btn.big', { onclick: () => openProject() }, icon('folder', 18), 'Open Project'),
        store.project.clips.length ? h('button.btn.ghost', { onclick: closeStart }, 'Back to current project') : null),
    ),
    h('div.start-main',
      h('h2', 'Recent projects'),
      recentGrid,
      h('details.demo-projects',
        h('summary','Explore demo projects'),
        h('div.hint','Five editable short films with photography, titles and music. Open any demo as a new project.'),
        demoGrid(startDemo)),
      h('h2', { style: { marginTop: '36px' } }, 'Start from a template'),
      h('div.hint', { style: { margin: '-10px 0 16px' } }, 'Optional. Each one lays out an intro, scenes for your clips, captions, an outro and music. Drop your own clips on the “Your clip” blocks to replace them.'),
      templateGrid(() => aspect),
    ),
  );
  document.body.append(startEl);
}
async function startDemo(demo) {
  if (store.dirty && store.project.clips.length && !confirm('Discard the current project?')) return;
  const screen=startEl;
  const cards=screen.querySelectorAll('.demo-card');
  cards.forEach(c=>c.disabled=true);
  const button=[...cards].find(c=>c.querySelector('b').textContent===demo.name);
  const label=button.querySelector('small');
  label.textContent='Preparing photos and music…';
  try {
    const project=await buildDemo(demo);
    if (screen!==startEl) return;
    loadProject(project,null);
    closeStart();
    toast('Demo ready. Edit the layers and save your own copy.');
  } catch(e) { toast('Could not prepare demo. '+e.message,'err'); }
  finally {
    label.textContent=demo.desc;
    cards.forEach(c=>c.disabled=false);
  }
}

function templateGrid() {
  return h('div.tpl-grid', PROJECT_TEMPLATES.map((tpl) => {
    const cv = makeThumbCanvas();
    const pk = packById(tpl.preview);
    const [aw, ah] = ASPECTS[tpl.aspect];
    drawPreview(cv, 'pack', tpl.preview, Math.min(2.4, pk.dur * 0.5), pk.dur, tpl.introTexts);
    let raf = 0;
    const card = h('div.tpl-card', { onclick: () => startFromTemplate(tpl) },
      h('div.tpl-thumb', cv, h('span.badge', tpl.aspect)),
      h('div.ri', h('b', tpl.name), h('small', tpl.desc)));
    card.addEventListener('mouseenter', () => { const t0 = performance.now(); const loop = () => { drawPreview(cv, 'pack', tpl.preview, ((performance.now() - t0) / 1000) % pk.dur, pk.dur, tpl.introTexts); raf = requestAnimationFrame(loop); }; raf = requestAnimationFrame(loop); });
    card.addEventListener('mouseleave', () => { cancelAnimationFrame(raf); drawPreview(cv, 'pack', tpl.preview, Math.min(2.4, pk.dur * 0.5), pk.dur, tpl.introTexts); });
    return card;
  }));
}

async function startFromTemplate(tpl) {
  if (store.dirty && store.project.clips.length && !confirm('Discard the current project?')) return;
  loadProject(newProject({ aspect: tpl.aspect, name: tpl.name }), null);
  closeStart();
  const stop = busy(`Building ${tpl.name}…`);
  try { await buildFromTemplate(tpl); } finally { stop(); }
  store.dirty = false;
  updateTitle();
  requestAnimationFrame(() => zoomFit());
  toast('Template ready. Drop your clips on the “Your clip” blocks to replace them.', '', 6000);
}

function closeStart() { startEl?.remove(); startEl = null; }

// ---------- panels ----------
function initSplitters() {
  const root = document.documentElement;
  const ws = document.getElementById('workspace');
  document.querySelectorAll('.splitter').forEach((sp) => {
    sp.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      sp.classList.add('drag');
      const r = ws.getBoundingClientRect();
      const move = (ev) => {
        if (sp.dataset.split === 'lib') root.style.setProperty('--lib-w', clamp(ev.clientX - r.left, 300, r.width * 0.5) + 'px');
        else root.style.setProperty('--insp-w', clamp(r.right - ev.clientX, 260, r.width * 0.4) + 'px');
      };
      const up = () => { sp.classList.remove('drag'); removeEventListener('pointermove', move); removeEventListener('pointerup', up); };
      addEventListener('pointermove', move); addEventListener('pointerup', up);
    });
  });
  const hs = document.getElementById('hsplit');
  hs.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    hs.classList.add('drag');
    const move = (ev) => root.style.setProperty('--top-h', clamp(ev.clientY - 44, 260, innerHeight - 220) + 'px');
    const up = () => { hs.classList.remove('drag'); removeEventListener('pointermove', move); removeEventListener('pointerup', up); renderTimeline(); };
    addEventListener('pointermove', move); addEventListener('pointerup', up);
  });
}

// ---------- keyboard ----------
const SHORTCUTS = [
  ['Playback', [['Space', 'Play / pause'], ['← / →', 'Previous / next frame (Shift: 1 second)'], ['Home / End', 'Go to start / end'], ['J / K / L', 'Back 5 s / pause / forward 5 s']]],
  ['Editing', [['Ctrl+B', 'Split at playhead'], ['Delete', 'Delete selection'], ['Shift+Delete', 'Ripple delete'], ['Ctrl+D', 'Duplicate'],
    ['Ctrl+C / X / V', 'Copy / cut / paste'], ['Ctrl+A', 'Select all'], ['Ctrl+Z', 'Undo'], ['Ctrl+Shift+Z / Ctrl+Y', 'Redo'], [', / .', 'Nudge selected clips by a frame']]],
  ['Timeline', [['+ / −', 'Zoom timeline'], ['Shift+Z', 'Fit timeline'], ['N', 'Toggle snapping']]],
  ['Recording', [['R', 'Record a voiceover at the playhead'], ['Shift+R', 'Record the screen, with a webcam bubble']]],
  ['Files and panels', [['Ctrl+N', 'New project'], ['Ctrl+O', 'Open'], ['Ctrl+S', 'Save'], ['Ctrl+Shift+S', 'Save as'], ['Ctrl+I', 'Import media'], ['Ctrl+E', 'Export'],
    [`Alt+1…${TABS.length}`, `Library tabs (${TABS.map((t) => t.label).join(', ')})`], ['?', 'This list']]],
];
function showShortcuts() {
  modal({ title: 'Keyboard shortcuts', body: h('div.kbd-list', SHORTCUTS.flatMap(([group, rows]) => [h('div.kbd-group', group),
    ...rows.flatMap(([k, d]) => [h('span', k.split(' / ').map((x, i) => [i ? ' / ' : '', h('kbd', keyLabel(x))])), h('span', d)])])) });
}

// What's new in 1.7, 1.6 and 1.5, then every 1.4 feature: where to find each, and a button that opens it where that makes sense.
function showWhatsNew() {
  const c = selectedClip();
  const sound = c && (c.type === 'audio' || c.type === 'video');
  const rows = [
    ['chat', 'Assistant: edit with Claude', 'New in 1.7: ask Claude to edit this video, in the Assistant panel (the speech bubble at the top right) with your own Claude API key, or from Claude’s own apps through Tools › Assistant. Each request undoes in one step.', () => openPanel()],
    ['wand', 'A first cut from your media', 'New in 1.7: add your clips to Project Media, then press Make a first cut in the Assistant panel. Claude picks the best moments, puts them in order and adds an intro, outro, music and captions.', () => openPanel()],
    ['audio', 'A new music engine', 'New in 1.7: all 50 tracks were remade with real-sounding instruments, verses and choruses, and tunes of their own. Audio › Music.', () => setTab('audio', 'Music')],
    ['aspect', 'A cleaner look', 'New in 1.7: a simpler start screen, softer buttons, rounder menus and dialogs, and thin scrollbars.', null],
    ['star', 'Favorites', 'New in 1.6: hover over anything in Audio, Sequences, Titles, Transitions, Effects, Filters or Stickers and click its star. Each of those tabs keeps a Favorites group.', () => setTab('pack', 'Favorites')],
    ['film', 'News, Gaming and Travel sequences', 'New in 1.6: 40 pieces in each, with intros, mid-rolls and outros under their own headings. The Sequences tab on the left.', () => setTab('pack', 'News')],
    ['midroll', 'Mid-rolls: Education and Professional', 'New in 1.5: 80 pieces for the middle of a video; + puts one in at the playhead. In 1.6 the chart pieces gave way to general ones, and Activity Timer counts down for real: type any time.', () => setTab('pack', 'Education')],
    ['mic', 'Record a voiceover', 'Tools › Record voiceover, the microphone button above the timeline, or press R. Recording starts at the playhead after a short countdown.', openVoiceover],
    ['screen', 'Record your screen', 'Tools › Record screen, the screen button above the timeline, or Shift+R. Add a round webcam bubble and your microphone.', openScreenRecord],
    ['cc', 'Automatic captions', 'Tools › Generate captions, or the CC button above the timeline. Made on this computer; edit any line in Tools › Edit captions.', openCaptions],
    ['brand', 'Brand kits', 'The Brand menu, or the Brand button at the top right. Save your colours, font and logo, keep several, or switch branding off.', openBrandKits],
    ['film', 'Professional intros, outros and lower thirds', 'The Sequences tab on the left, and Titles › Professional.', () => setTab('pack')],
    ['volume', 'Auto-ducking', 'Music dips under voices by itself. Choose Voice, Music or Sound effect in a clip’s Audio tab, under Clip type.', sound ? () => inspect('audio', 'Clip type') : null],
    ['pauses', 'Remove pauses', 'Clip › Remove pauses, or right-click a clip with sound.', sound ? () => inspect('audio', 'Remove pauses') : null],
    ['zoomArea', 'Zoom to area', 'Clip › Zoom to area, then drag a box over the preview.', c && (c.type === 'video' || c.type === 'image') ? () => inspect('video', 'Zoom to area') : null],
    ['shape', 'Shapes and outline', 'Clip › Shape and outline: show a video or photo as a rounded rectangle or a circle.', c && (c.type === 'video' || c.type === 'image') ? () => inspect('video', 'Shape') : null],
  ];
  const dlg = modal({
    title: 'What’s new in Current 1.7',
    body: h('div.news', rows.map(([ic, name, where, run]) => h('div.news-row',
      h('span.ic', icon(ic, 18)),
      h('div', h('b', name), h('div.where', where)),
      run && !startEl ? h('button.btn.small', { onclick: () => { dlg.close(); run(); } }, 'Open') : h('span')))),
    actions: [{ label: 'Close', primary: true, run: (close) => close() }],
  });
}
async function showAbout() {
  const info = await window.native.info();
  modal({ title: 'About Current', body: h('div', { style: { width: '420px', lineHeight: 1.6 } }, h('div.start-logo', h('img', { src: LOGO }), 'Current'), h('p', `Version ${info.version}. A template-rich video editor by webhookstudios. Part of the Sedge family of apps.`), h('p.hint', `Rendering uses WebGL; export uses ${/Mac/.test(navigator.platform) ? 'ffmpeg' : 'GStreamer'} (x264, VP9, AAC, Opus, LAME). Bundled fonts are under the SIL Open Font License. The Assistant uses Anthropic’s SDK (Apache 2.0).`), h('p.hint', ONLINE), h('p.hint', TRADEMARK)) });
}

function initShortcuts() {
  document.addEventListener('keydown', (e) => {
    const tag = e.target.tagName;
    const typing = (tag === 'INPUT' && !['range', 'checkbox', 'color'].includes(e.target.type)) || tag === 'TEXTAREA' || tag === 'SELECT';
    const ctrl = e.ctrlKey || e.metaKey;
    const k = e.key;
    if (document.querySelector('.modal-back') && !ctrl) return;
    if (ctrl && k.toLowerCase() === 's') { e.preventDefault(); saveProject(e.shiftKey); return; }
    if (ctrl && k.toLowerCase() === 'o') { e.preventDefault(); openProject(); return; }
    if (ctrl && k.toLowerCase() === 'n') { e.preventDefault(); newProjectFlow(); return; }
    if (ctrl && k.toLowerCase() === 'i') { e.preventDefault(); doImport(); return; }
    if (ctrl && k.toLowerCase() === 'e') { e.preventDefault(); openExport(); return; }
    if (typing) return;
    const p = app.player;
    const fps = store.project.fps || 30;
    if (startEl) return;
    const digit = /^[1-9]$/.test(k) ? k : IS_MAC ? /^Digit([1-9])$/.exec(e.code)?.[1] : null; // Option+1 types ¡ on a Mac, so use the key's position there
    if (e.altKey && digit && TABS[+digit - 1]) { setTab(TABS[+digit - 1].id); e.preventDefault(); return; }
    switch (true) {
      case k === ' ': e.preventDefault(); p.toggle(); break;
      case k === 'ArrowLeft': e.preventDefault(); p.seek(store.time - (e.shiftKey ? 1 : 1 / fps)); break;
      case k === 'ArrowRight': e.preventDefault(); p.seek(store.time + (e.shiftKey ? 1 : 1 / fps)); break;
      case k === 'Home': p.seek(0); break;
      case k === 'End': p.seek(store.project.clips.reduce((m, c) => Math.max(m, c.start + c.duration), 0)); break;
      case k === 'j' || k === 'J': p.seek(store.time - 5); break;
      case k === 'k' || k === 'K': p.pause(); break;
      case k === 'l' || k === 'L': p.seek(store.time + 5); break;
      case ctrl && k.toLowerCase() === 'z' && !e.shiftKey: e.preventDefault(); undo(); break;
      case ctrl && (k.toLowerCase() === 'y' || (k.toLowerCase() === 'z' && e.shiftKey)): e.preventDefault(); redo(); break;
      case ctrl && k.toLowerCase() === 'b': e.preventDefault(); splitAtPlayhead(); break;
      case ctrl && k.toLowerCase() === 'd': e.preventDefault(); duplicateSelected(); break;
      case ctrl && k.toLowerCase() === 'c': if (IS_MAC) e.preventDefault(); copySelected(); break;
      case ctrl && k.toLowerCase() === 'x': if (IS_MAC) e.preventDefault(); cutSelected(); break;
      case ctrl && k.toLowerCase() === 'v': if (IS_MAC) e.preventDefault(); paste(); break;
      case ctrl && k.toLowerCase() === 'a': e.preventDefault(); selectAll(); break;
      case k === 'Delete' || k === 'Backspace': deleteSelected(e.shiftKey); break;
      case k === '+' || k === '=': setZoom(store.zoom * 1.4); break;
      case k === '-' || k === '_': setZoom(store.zoom / 1.4); break;
      case k === 'Z' && e.shiftKey: zoomFit(); break;
      case k === 'R' && e.shiftKey && !ctrl && !e.altKey: openScreenRecord(); break;
      case k === 'r' && !ctrl && !e.altKey: openVoiceover(); break;
      case k === 'n' || k === 'N': store.snap = !store.snap; document.querySelector('[data-tip^="Snapping"]')?.classList.toggle('on', store.snap); toast(`Snapping ${store.snap ? 'on' : 'off'}`); break;
      case k === ',' && !(IS_MAC && ctrl): nudgeSelection(-1 / fps); break; // ⌘, opens Settings on a Mac
      case k === '.': nudgeSelection(1 / fps); break;
      case k === '?': showShortcuts(); break;
      case k === 'Escape': closeMenu(); select([]); break;
      default: return;
    }
  });
}

export const editorReady = boot().catch((e) => { console.error(e); document.body.insertAdjacentHTML('beforeend', `<pre style="position:fixed;bottom:0;left:0;color:#f88;background:#000;padding:10px;z-index:9999">${e.stack}</pre>`); });
