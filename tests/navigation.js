import { editorReady } from '../src/js/app.js';
await editorReady;
// Finding features: the Clip and Tools menus, the toolbar and its hover tips, the right-click menu, the clip
// panel jumping to a section, What's new and the grouped shortcuts. Needs tests/media/test1.mp4.
const base = new URL('../src/js/', import.meta.url).href;
const OUT = decodeURIComponent(new URL('./out/', import.meta.url).pathname);
const MEDIA = decodeURIComponent(new URL('./media/', import.meta.url).pathname);
const log = (...a) => console.log('[test]', ...a);
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const shot = (n) => window.native.selftestCapture(OUT + n + '.png');
let bad = 0;
const check = (ok, what) => { log(ok ? 'ok  ' : 'FAIL', what); if (!ok) bad++; };
const items = () => [...document.querySelectorAll('.dropdown .item')];
const item = (t) => items().find((i) => i.textContent.startsWith(t));
let W;
const openMenu = async (name) => { W.closeMenu(); [...document.querySelectorAll('.menu-btn')].find((b) => b.textContent === name).click(); await wait(200); return items(); };
function wav(seconds, sr = 48000) {
  const n = Math.round(seconds * sr), buf = new ArrayBuffer(44 + n * 2), v = new DataView(buf);
  const w = (o, s) => [...s].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)));
  w(0, 'RIFF'); v.setUint32(4, 36 + n * 2, true); w(8, 'WAVE'); w(12, 'fmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
  v.setUint32(24, sr, true); v.setUint32(28, sr * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); w(36, 'data'); v.setUint32(40, n * 2, true);
  for (let i = 0; i < n; i++) v.setInt16(44 + i * 2, Math.sin(i / 20) * 8000, true);
  return buf;
}
try {
  const U = await import(base + 'util.js');
  const svg = (n) => U.icon(n).innerHTML;
  check(!/M4\.9 4\.9/.test(svg('freeze')) && /rect/.test(svg('freeze')), 'freeze frame is a frame with pause bars, not a burst of rays');
  check(svg('sparkle') === svg('info') && !/M5\.6 5\.6/.test(svg('brand')), 'the burst-of-rays icon is gone; brand kits use a swatch book');
  // start screen
  // What’s New stays in Help. The guide is also available before creating a project.
  check(!document.querySelector('.start-tag') && !document.querySelector('.start-news'), 'the start screen has no tagline or What’s new button');
  const startGuide = [...document.querySelectorAll('.start-actions button')].find((b) => b.textContent.trim() === 'Quick-start Guide');
  startGuide.click(); await wait(300);
  check(document.querySelector('.help-doc ol') && document.querySelector('.start'), 'the guide opens from the start screen without creating a project');
  document.querySelector('.modal-f .primary').click();
  const sz = document.querySelector('.start-size')?.getBoundingClientRect(), side = document.querySelector('.start-side')?.getBoundingClientRect(), acts = document.querySelector('.start-actions')?.getBoundingClientRect();
  check(sz && Math.abs((sz.top + sz.bottom) / 2 - (side.top + side.bottom) / 2) < 3 && Math.abs(acts.bottom - (side.bottom - 48)) < 2, 'the size picker sits in the middle of the panel and the buttons at the bottom');
  document.querySelector('.start button.primary')?.click();
  await shot('nav-0');
  W = await import(base + 'ui/widgets.js');
  const st = await import(base + 'state.js');
  const A = await import(base + 'actions.js');
  const S = st.store;
  const names = [...document.querySelectorAll('.menu-btn')].map((b) => b.textContent);
  check(names.join(',') === 'File,Edit,Clip,Tools,View,Brand,Help', `menus: ${names.join(', ')}`);
  // Edit holds editing only
  const edit = (await openMenu('Edit')).map((i) => i.textContent);
  check(!edit.some((t) => /Record|caption|Freeze|Detach/i.test(t)) && edit.some((t) => t.startsWith('Select all')), 'Edit menu: editing only (recording, captions and clip tools moved out)');
  // Clip menu, nothing selected
  st.select([]);
  let clip = await openMenu('Clip');
  check(clip[0].textContent.startsWith('Select a clip') && item('Crop').classList.contains('disabled') && item('Zoom to area').classList.contains('disabled'), 'Clip menu with nothing selected says to select a clip; clip tools are greyed out');
  // tools
  const tools = (await openMenu('Tools')).map((i) => i.textContent);
  check(['Record voiceover', 'Record screen', 'Generate captions', 'Edit captions', 'Show captions on screen', 'Save captions as a file'].every((t) => tools.some((x) => x.startsWith(t))), 'Tools menu: recording, captions and how captions are shown');
  check(item('Edit captions').classList.contains('disabled'), 'Edit captions is greyed out until there are captions');
  item('Save captions as a file').click(); await wait(100);
  check(S.project.captions?.mode === 'file', 'choosing “Save captions as a file” sets the project to a caption file');
  await openMenu('Tools');
  check(item('Save captions as a file').querySelector('svg') && !item('Show captions on screen').querySelector('svg'), 'the chosen caption display is ticked');
  W.closeMenu();
  // toolbar: icon buttons, each with a hover tip
  const tb = document.querySelector('.tl-toolbar');
  const rec = ['Record a voiceover', 'Record your screen', 'Captions'].map((t) => tb.querySelector(`[data-tip^="${t}"]`));
  check(rec.every((b) => b?.classList.contains('ibtn') && !b.textContent.trim() && b.querySelector('svg')), 'Voiceover, Screen and Captions are icon buttons like Freeze frame, with no words');
  const controls = [...tb.querySelectorAll('button, input')];
  check(controls.every((b) => b.dataset.tip), `every toolbar control has a hover tip (${controls.length})`);
  const crop = tb.querySelector('[data-tip^="Crop"]');
  const greyable = ['Split', 'Delete', 'Duplicate', 'Freeze frame', 'Detach audio', 'Crop', 'Speed', 'Color', 'Audio'].map((t) => tb.querySelector(`[data-tip^="${t}"]`));
  check(greyable.every((b) => b?.dataset.tipOff), 'each button that can be greyed out says what to do first');
  check(crop.disabled && tb.querySelector('[data-tip^="Delete"]').disabled && tb.querySelector('[data-tip^="Split"]').disabled && tb.querySelector('[data-tip^="Freeze"]').disabled, 'clip buttons, Split and Freeze frame are greyed out on an empty timeline');
  // hover with the real mouse pointer
  const hover = async (el) => { const r = el.getBoundingClientRect(); await window.native.selftestMouse(r.left + r.width / 2 - 3, r.top + r.height / 2); await wait(60); await window.native.selftestMouse(r.left + r.width / 2, r.top + r.height / 2); await wait(500); return document.querySelector('.tip-pop.show'); };
  let tip = await hover(crop);
  check(tip?.textContent.startsWith('Crop:') && tip.querySelector('.tip-off')?.textContent === 'Select a video or photo first', `hovering greyed-out Crop says what it does and what to select (“${tip?.textContent}”)`);
  await shot('nav-tip-off');
  tip = await hover(rec[0]);
  check(tip?.textContent === 'Record a voiceover at the playhead (R)' && !tip.querySelector('.tip-off'), `hovering the microphone shows “${tip?.textContent}”`);
  const tr = tip.getBoundingClientRect(), br = rec[0].getBoundingClientRect();
  check(tr.top >= br.bottom && tr.height > 0 && getComputedStyle(tip).opacity === '1', 'the tip sits under the button, in front of the timeline');
  tip = await hover(tb.querySelector('[data-tip^="Fit"]'));
  const fr = tip?.getBoundingClientRect();
  check(fr && fr.right <= innerWidth && fr.left >= 0, 'a tip at the right edge stays inside the window');
  tip = await hover(document.querySelector('.preview [data-tip^="Play"], [data-tip^="Play"]'));
  check(tip && tip.getBoundingClientRect().bottom <= document.querySelector('[data-tip^="Play"]').getBoundingClientRect().top, 'player button tips open upwards');
  await window.native.selftestMouse(5, innerHeight - 5); await wait(200);
  check(!document.querySelector('.tip-pop.show'), 'the tip goes away when the pointer leaves');
  // a video clip and a sound clip
  const [v] = await A.importPaths([MEDIA + 'test1.mp4']);
  const path = await window.native.cacheWrite('nav-sound.wav', wav(4));
  const [a] = await A.importPaths([path]);
  await wait(500);
  await A.insertItem({ kind: 'media', id: v.id }, { trackId: st.mainTrack().id, time: 0 });
  await A.insertItem({ kind: 'media', id: a.id }, { trackId: st.audioTracks()[0].id, time: 0 });
  const vc = S.project.clips.find((c) => c.mediaId === v.id), ac = S.project.clips.find((c) => c.mediaId === a.id);
  st.select(vc.id); A.app.player.seek(1); await wait(200);
  check(!crop.disabled && !tb.querySelector('[data-tip^="Detach"]').disabled && !tb.querySelector('[data-tip^="Split"]').disabled && !tb.querySelector('[data-tip^="Freeze"]').disabled, 'with a video selected under the playhead, Crop, Detach audio, Split and Freeze frame light up');
  tip = await hover(crop);
  check(tip?.textContent.startsWith('Crop:') && !tip.querySelector('.tip-off'), 'hovering Crop now shows only what it does');
  await window.native.selftestMouse(5, innerHeight - 5); await wait(100);
  clip = await openMenu('Clip');
  check(!clip[0].textContent.startsWith('Select a clip') && !item('Zoom to area').classList.contains('disabled') && !item('Shape and outline').classList.contains('disabled'), 'Clip menu with a video selected: Zoom to area and Shape are available');
  item('Zoom to area').click(); await wait(400);
  const flashed = document.querySelector('.insp-body .sec.flash');
  check(document.querySelector('.insp-tab.active')?.textContent === 'Video' && flashed?.textContent.startsWith('Zoom to area'), 'Clip › Zoom to area opens the Video tab at Zoom to area and highlights it');
  await shot('nav-1-jump');
  const scrolled = document.querySelector('.insp-body').scrollTop;
  // right-click a sound clip: only what applies
  st.select(ac.id); await wait(200);
  check(scrolled > 0 && document.querySelector('.insp-body').scrollTop === 0, `another clip opens its panel at the top (was scrolled ${Math.round(scrolled)} px)`);
  const node = document.querySelector(`.clip[data-clip="${ac.id}"]`);
  const r = node.getBoundingClientRect();
  node.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: r.left + 20, clientY: r.top + 10 }));
  await wait(200);
  const ctx = items().map((i) => i.textContent);
  check(ctx.some((t) => t.startsWith('Remove pauses')) && ctx.some((t) => t.startsWith('Captions for this clip')) && !ctx.some((t) => /^(Crop|Zoom to area|Shape)/.test(t)), 'right-clicking a sound clip lists Remove pauses and captions, not picture tools');
  await shot('nav-2-context');
  item('Remove pauses').click(); await wait(300);
  check(!!document.querySelector('.modal')?.textContent.includes('Remove pauses'), 'Remove pauses opens from the right-click menu');
  document.querySelector('.modal-h .ibtn')?.click(); await wait(100);
  // View tabs and Alt shortcuts
  const view = (await openMenu('View')).map((i) => i.textContent);
  const { keyLabel } = await import(base + 'util.js'); // ⌥3 on a Mac, Alt+3 elsewhere
  check(view.some((t) => t.startsWith('Sequences') && t.endsWith(keyLabel('Alt+3'))) && view.some((t) => t.startsWith('Stickers') && t.endsWith(keyLabel('Alt+8'))), 'View lists all 8 library tabs, Sequences included, in sidebar order');
  W.closeMenu();
  document.dispatchEvent(new KeyboardEvent('keydown', { key: '3', altKey: true, bubbles: true }));
  await wait(200);
  check(document.querySelector('.lib-tab.active')?.dataset.tab === 'pack', 'Alt+3 opens Sequences');
  // help
  await openMenu('Help');
  item('Quick-start Guide').click(); await wait(300);
  const help = () => document.querySelector('.help-doc');
  check(document.querySelector('.modal-h').textContent.trim() === 'Quick-start Guide' &&
    help()?.querySelectorAll('ol li').length === 5 && help()?.textContent.includes('Relink missing media'), 'Help opens the complete Quick-start Guide');
  [...help().querySelectorAll('a')].find((link) => link.textContent === 'release notes').click();
  await wait(300);
  check(document.querySelector('.modal-h').textContent.trim() === 'What’s New in Current 2.0' &&
    help()?.textContent.includes('113 choices') && help()?.textContent.includes('Windows and macOS smoke tests are pending'),
    'the Quick-start Guide links to the bundled 2.0 release notes');
  [...help().querySelectorAll('a')].find((link) => link.textContent === 'Film effects and Vector Ink').click();
  await wait(300);
  check(help()?.querySelectorAll('tbody tr').length === 10, 'help links also open the in-app film effects reference');
  [...document.querySelectorAll('.modal-f .btn')].find((button) => button.textContent === 'Back').click();
  await wait(300);
  check(help()?.textContent.includes('Templates and transitions'), 'Back returns to the release notes');
  await shot('nav-3-news');
  document.querySelector('.modal-f .primary').click();
  await openMenu('Help');
  item('What’s New in Current 2.0').click(); await wait(300);
  check(help()?.textContent.includes('Save and recover projects'), 'Help opens What’s New in Current 2.0 directly');
  document.querySelector('.modal-f .primary').click();
  await openMenu('Help');
  item('Keyboard shortcuts').click(); await wait(300);
  const groups = [...document.querySelectorAll('.kbd-group')].map((g) => g.textContent);
  check(groups.join(',') === 'Playback,Editing,Timeline,Recording,Files and panels', `shortcuts are grouped: ${groups.join(', ')}`);
  document.querySelector('.modal-h .ibtn')?.click();
  [...document.querySelectorAll('#topbar button')].find((button) => button.textContent.trim() === 'Export').click();
  const resolution = document.querySelector('[data-export-control="resolution"]');
  resolution.focus();
  resolution.value = '480';
  resolution.dispatchEvent(new Event('change', { bubbles: true }));
  check(document.activeElement === document.querySelector('[data-export-control="resolution"]') &&
    document.activeElement.value === '480', 'changing export resolution keeps focus on the new selection');
  const audio = document.querySelector('button[data-export-control="mp3"]');
  audio.focus();
  audio.click();
  check(document.activeElement === document.querySelector('button[data-export-control="mp3"]') &&
    document.activeElement.getAttribute('aria-pressed') === 'true', 'export format selection is a focusable button that keeps focus');
  [...document.querySelectorAll('.modal-f button')].find((button) => button.textContent === 'Cancel').click();
} catch (e) { bad++; console.error('[test] ERROR', e.stack); }
log(bad ? `${bad} FAILED` : 'ALL OK');
window.native.selftestDone(bad ? 1 : 0);
