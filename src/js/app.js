import { findMissingMedia, openRelinkMedia } from './ui/relink.js';
import { draftId, revision, noteChange, clearDraft, startDraft } from './recovery.js';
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
import { loadBrand } from './brand.js';
import { brandChip, brandMenu } from './ui/brand.js';
import { clipItems, toolsItems, selectedClip } from './ui/clipmenu.js';
import { assistantPill } from './ui/assistant.js';
import { initPanel, panelButton } from './ui/panel.js';
import { openHelp } from './ui/help.js';
import { ONLINE, TRADEMARK } from './agent/privacy.js';
import { initConnector } from './agent/connector.js';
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
  window.__currentBeforeClose = async () => {
    if (!(await confirmDiscard())) return false;
    try {
      await clearDraft();
      return true;
    } catch (e) {
      toast('Could not clear the recovery copy: ' + (e.message || e), 'err');
      return false;
    }
  };

  await startTheme();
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
  store.on('change', noteChange);
  store.on('change', kind => {
    if (kind !== 'history') return;
    app.player.exact.clear();
    for (const media of store.project.media) warm(media);
  });
  store.on('change', updateTitle);
  store.on('media', updateTitle);
  store.on('scene-photo', () => player.requestRender());
  if (IS_MAC) { initMacMenus(); initMacMedia(); }
  window.addEventListener('dragover', (e) => e.preventDefault());
  window.addEventListener('drop', (e) => e.preventDefault());
  player.seek(0);
  showStart();
  document.getElementById('startup')?.remove();
  document.body.classList.remove('starting');
  window.native.gstCheck().then(available => {
    if (!available) toast(
      IS_MAC || /Win/.test(navigator.platform)
        ? 'The bundled FFmpeg encoder is missing or incomplete. Reinstall Current to restore export.'
        : 'Current couldn’t find FFmpeg with the required encoders. Install or update FFmpeg, then reopen Current to restore export.',
      'err', 12000);
  }).catch(err => console.warn('Could not check video encoders', err));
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
  nameInput.addEventListener('change', () => { store.project.name = nameInput.value.trim() || 'My Video'; changed(); });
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
      { label: 'Relink missing media…', icon: 'media', disabled: !store.project.media.length, run: async () => {
        try { if (await findMissingMedia()) openRelinkMedia(); }
        catch (e) { toast('Could not check media: ' + (e.message || e),'err'); }
      } },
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
      { label: 'Quick-start Guide', icon: 'text', run: () => openHelp('quick-start') },
      { label: 'What’s New in Current 2.0', icon: 'news', run: () => openHelp('release-notes') },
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
let savePending = null;
function saveProject(as) {
  if (!savePending) savePending = performSave(as).finally(() => { savePending = null; });
  return savePending;
}

async function performSave(as) {
  const target = draftId();
  try {
    const path = !store.path || as ? await window.native.saveProjectDialog(store.project.name) : store.path;
    if (!path || target !== draftId()) return false;
    const version = revision(), time = store.time;
    const project = store.project;
    const entry = {
      path, name: project.name, thumb: frameThumb(),
      duration: project.clips.reduce((end,c) => Math.max(end,c.start+c.duration),0),
      aspect: `${project.width}x${project.height}`,
    };
    await window.native.writeText(path, JSON.stringify({ ...projectDocument(project,path), editorTime: time },null,1));
    if (target === draftId()) {
      store.path = path;
      if (version === revision()) {
        store.dirty = false;
        clearDraft().catch(err => console.warn('Could not clear saved recovery draft',err));
      }
      updateTitle();
      toast(store.dirty ? 'Saved. Newer changes are still unsaved.' : 'Project saved');
    }
    window.native.recentAdd(entry).catch(err => console.warn('Could not update recent projects',err));
    return true;
  } catch (e) {
    toast(`Could not save: ${e.message || e}`, 'err');
    return false;
  }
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
  if (!store.dirty) return true;
  const r = await window.native.message({ type: 'question', buttons: ['Save', 'Discard', 'Cancel'], defaultId: 0, cancelId: 2, message: 'Save changes to this project first?' });
  if (r === 0) return (await saveProject(false)) && !store.dirty;
  return r === 1;
}

function loadProject(proj, path, { time = 0, recoveredId } = {}) {
  startDraft(recoveredId);
  app.player.pause();
  for (const id of [...app.player.els.keys()]) app.player.dropEntry(id);
  store.project = proj;
  store.path = path;
  store.undoStack = []; store.redoStack = [];
  store.selection.clear();
  store.selectedPiece = null;
  store.selectedTransition = null;
  store.time = time;
  store.dirty = !!recoveredId;
  for (const m of proj.media) warm(m);
  changed('load');
  store.dirty = !!recoveredId;
  store.emit('selection');
  store.emit('media');
  updateTitle();
  renderGrid();
  requestAnimationFrame(() => { if (store.project === proj) { zoomFit(); app.player.seek(time); } });
}

async function restoreProject(proj, sourcePath, recovered) {
  if (!Array.isArray(proj?.tracks) || !Array.isArray(proj.clips) || !Array.isArray(proj.media))
    throw new Error('This is not a Current project.');
  const savedTime = recovered?.time ?? proj.editorTime;
  const time = Number.isFinite(savedTime) && savedTime >= 0 ? savedTime : 0;
  delete proj.app;
  delete proj.editorTime;
  if (sourcePath) resolvePackMedia(proj,sourcePath);
  for (const clip of proj.clips) {
    if (/^seq-travel-polaroids(-end)?(-editorial)?$/.test(clip.template)) {
      if (clip.name === 'Polaroids') clip.name = 'Instant Photo Triptych';
      if (clip.name === 'Polaroids Sign-off') clip.name = 'Instant Photo Triptych Sign-off';
    }
  }
  await Promise.all(proj.media.map(async m => { m.missing = !(await window.native.exists(m.path)); }));
  const path = recovered && (!sourcePath || !(await window.native.exists(sourcePath))) ? null : sourcePath;
  loadProject(proj,path,{ time, recoveredId: recovered?.id });
  closeStart();
  if (proj.media.some(m => m.missing)) openRelinkMedia();
  if (recovered) toast('Recovered unsaved changes. Save to keep them.');
  else window.native.recentAdd({ path, name: proj.name, thumb: null, aspect: `${proj.width}x${proj.height}` })
    .catch(err => console.warn('Could not update recent projects',err));
}

async function openProject(path) {
  if (!(await confirmDiscard())) return;
  path ||= await window.native.openProjectDialog();
  if (!path) return;
  try {
    await restoreProject(JSON.parse(await window.native.readText(path)),path);
  } catch (e) { toast(`Could not open project: ${e.message || e}`, 'err', 6000); }
}

async function recoverProject(id) {
  if (!(await confirmDiscard())) return;
  try {
    const draft = await window.native.recoveryRead(id);
    await restoreProject(draft.project,draft.path,{ id, time: draft.time });
  } catch (e) { toast(`Could not recover project: ${e.message || e}`, 'err', 6000); }
}

function newProjectFlow() {
  showStart();
}

// ---------- start screen ----------
let startEl = null;
function showStart() {
  closeStart();
  let aspect = '16:9';
  const asp = h('div.aspects', Object.keys(ASPECTS).map((k) => {
    const [w, hh] = ASPECTS[k];
    const s = 26 / Math.max(w, hh);
    return h('div.aspect', { class: `aspect${k === aspect ? ' on' : ''}`, 'data-a': k, onclick: () => { aspect = k; asp.querySelectorAll('.aspect').forEach((a) => a.classList.toggle('on', a.dataset.a === k)); } },
      h('i', { style: { width: w * s + 'px', height: hh * s + 'px' } }), k, h('small', { style: { color: 'var(--fg3)', fontSize: '10px' } }, { '16:9': 'Widescreen', '9:16': 'Vertical', '1:1': 'Square', '4:5': 'Portrait', '4:3': 'Classic', '21:9': 'Cinema' }[k]));
  }));
  const recoveryGrid = h('section.start-recovery', { hidden:true });
  const recentGrid = h('div.recent', h('div.hint', 'Loading recent projects…'));
  const showRecents = recent => {
    if (!recentGrid.isConnected) return;
    recentGrid.replaceChildren(...(recent.length ? recent.map(r => h('div.recent-card', { onclick: () => openProject(r.path) },
      h('div.rt', { style: { backgroundImage: r.thumb ? `url(${r.thumb})` : 'none' } }),
      h('div.ri', h('b', r.name || r.path.split('/').pop()), h('small', `${r.aspect?.replace('x', '×') || ''}${r.duration ? ' · ' + fmtDur(r.duration) : ''} · ${new Date(r.opened).toLocaleDateString()}`)),
      h('button.ibtn.sm.rm', { title: 'Remove from list', onclick: async e => {
        e.stopPropagation(); await window.native.recentRemove(r.path);
        if (recentGrid.isConnected) showStart();
      } }, icon('x', 14)))) : [h('div.hint', 'Projects you save will show up here.')]));
  };
  startEl = h('div.start',
    h('div.start-side',
      h('div.start-logo', h('img', { src: LOGO, alt: '' }), 'Current'),
      h('div.start-size', h('div.hint', 'Aspect ratio'), asp), // centred in the panel
      h('div.start-actions', // anchored to the bottom
        h('button.btn.primary.big', { onclick: async () => { if (store.dirty && !(await confirmDiscard())) return; loadProject(newProject({ aspect }), null); closeStart(); } }, icon('plus', 18), 'New Project'),
        h('button.btn.big', { onclick: () => openProject() }, icon('folder', 18), 'Open Project'),
        h('button.btn.ghost', { onclick: () => openHelp('quick-start') }, icon('text', 16), 'Quick-start Guide'),
        (store.path || store.dirty || store.project.clips.length) ? h('button.btn.ghost', { onclick: closeStart }, 'Back to current project') : null),
    ),
    h('div.start-main',
      recoveryGrid,
      h('h2', 'Recent projects'),
      recentGrid,
      h('h2', { style: { marginTop: '36px' } }, 'Start from a template'),
      h('div.hint', { style: { margin: '-10px 0 16px' } }, 'Optional. Each one lays out an intro, scenes for your clips, captions, an outro and music. Drop your own clips on the “Your clip” blocks to replace them.'),
      templateGrid(),
    ),
  );
  document.body.append(startEl);
  window.native.recoveryList?.().then(drafts => {
    if (!recoveryGrid.isConnected) return;
    const available = drafts.filter(draft => draft.id !== draftId());
    if (!available.length) return;
    recoveryGrid.hidden = false;
    recoveryGrid.append(h('h2','Recover unsaved changes'), ...available.map(draft => h('div.recovery-row',
      h('div.grow', h('b',draft.name), h('div.hint',new Date(draft.updated).toLocaleString())),
      h('button.btn.primary', { onclick: () => recoverProject(draft.id) }, 'Recover'),
      h('button.btn', { onclick: async () => {
        const choice = await window.native.message({
          type:'question', message:'Discard this recovery copy?', buttons:['Discard','Cancel'],
          defaultId:1, cancelId:1,
        });
        if (choice !== 0) return;
        try { await clearDraft(draft.id); if (recoveryGrid.isConnected) showStart(); }
        catch (e) { toast('Could not discard recovery copy: ' + (e.message || e), 'err'); }
      } }, 'Discard'))));
  }).catch(err => console.warn('Could not list recovery drafts',err));
  window.native.recentList().then(showRecents).catch(err => {
    console.warn('Could not load recent projects', err);
    if (recentGrid.isConnected) recentGrid.replaceChildren(h('div.hint', 'Recent projects are unavailable.'));
  });
}
function templateGrid() {
  return h('div.tpl-grid', PROJECT_TEMPLATES.map((tpl) => {
    const [aw, ah] = ASPECTS[tpl.aspect];
    const scale = 480 / Math.max(aw, ah);
    const cv = makeThumbCanvas(Math.round(aw*scale),Math.round(ah*scale));
    const pk = packById(tpl.preview);
    drawPreview(cv, 'pack', tpl.preview, Math.min(2.4, pk.dur * 0.5), pk.dur, tpl.introTexts);
    let raf = 0;
    const card = h('div.tpl-card', { onclick: () => startFromTemplate(tpl) },
      h('div.tpl-thumb', cv, h('span.badge', tpl.aspect)),
      h('div.ri', h('b', tpl.name), h('small', tpl.desc)));
    card.addEventListener('mouseenter', () => {
      cancelAnimationFrame(raf);
      const t0 = performance.now();
      let last = -Infinity;
      const loop = now => {
        if (!card.isConnected || !card.matches(':hover')) return;
        if (now - last >= 48) {
          drawPreview(cv, 'pack', tpl.preview, Math.max(0, now - t0) / 1000 % pk.dur, pk.dur, tpl.introTexts);
          last = now;
        }
        raf = requestAnimationFrame(loop);
      };
      raf = requestAnimationFrame(loop);
    });
    card.addEventListener('mouseleave', () => { cancelAnimationFrame(raf); drawPreview(cv, 'pack', tpl.preview, Math.min(2.4, pk.dur * 0.5), pk.dur, tpl.introTexts); });
    return card;
  }));
}

async function startFromTemplate(tpl) {
  if (store.dirty && !(await confirmDiscard())) return;
  loadProject(newProject({ aspect: tpl.aspect, name: tpl.name }), null);
  closeStart();
  const stop = busy(`Building ${tpl.name}…`);
  try { await buildFromTemplate(tpl); }
  catch (e) { toast('Could not finish building the template: ' + (e.message || e), 'err'); return; }
  finally { stop(); }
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

async function showAbout() {
  const info = await window.native.info();
  modal({ title: 'About Current', body: h('div', { style: { width: '420px', lineHeight: 1.6 } }, h('div.start-logo', h('img', { src: LOGO }), 'Current'), h('p', `Version ${info.version}. A template-rich video editor by webhookstudios. Part of the Sedge family of apps.`), h('p.hint', 'Rendering uses WebGL. Export uses FFmpeg (x264, VP9, AAC, Opus, LAME). Bundled fonts are under the SIL Open Font License. The Assistant uses Anthropic’s SDK (Apache 2.0).'), h('p.hint', ONLINE), h('p.hint', TRADEMARK)) });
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
      case k === 'Delete' || k === 'Backspace':
        e.preventDefault();
        if (!e.repeat) deleteSelected(e.shiftKey);
        break;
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

export const editorReady = boot().catch(e => {
  console.error(e);
  document.getElementById('startup')?.remove();
  document.body.append(h('pre', { style: {
    position:'fixed', bottom:0, left:0, color:'#f88', background:'#000', padding:'10px', zIndex:9999,
  } }, e.stack || String(e)));
});
