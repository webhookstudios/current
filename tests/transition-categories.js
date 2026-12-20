import { editorReady } from '../src/js/app.js';
import { addTransitionAtPlayhead, app } from '../src/js/actions.js';
import { makeClip, mainTrack, newProject, select, store, changed } from '../src/js/state.js';
import { Compositor } from '../src/js/engine/renderer.js';
import { setTab } from '../src/js/ui/library.js';
import { run } from '../src/js/ui/export.js';
import { TRANSITION_CATS, TRANSITIONS, transitionById } from '../src/js/templates/transitions.js';

const check = (condition, label) => { if (!condition) throw new Error(label); };
const W = 160, H = 90;
function source(top, bottom) {
  const canvas = Object.assign(document.createElement('canvas'), { width: W, height: H });
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = top;
  ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = bottom;
  ctx.fillRect(0, 0, W * 0.65, H * 0.58);
  ctx.fillStyle = '#ffffff55';
  for (let y = 0; y < H; y += 7) for (let x = y % 2 ? 2 : 0; x < W; x += 7) {
    ctx.fillRect(x, y, 3, 3);
  }
  return canvas;
}
const difference = (a, b) => a.reduce((sum, value, i) => sum + Math.abs(value - b[i]), 0) / a.length;

try {
  await editorReady;
  document.querySelector('.start button.primary')?.click();
  check(!TRANSITION_CATS.some((cat) => /^essentials?$/i.test(cat)), 'Essentials still appears separately');
  for (const id of ['tr-index', 'tr-baseline']) check(transitionById(id).cat === 'Basic', id + ' did not move into Basic');
  check(new Set(TRANSITIONS.map(({ id }) => id)).size === TRANSITIONS.length, 'Duplicate transition IDs');
  for (const cat of TRANSITION_CATS) {
    const items = TRANSITIONS.filter((item) => item.cat === cat);
    check(['Cinematic', 'Professional'].includes(cat) ? items.length === 10 : items.length >= 5,
      cat + ' has ' + items.length + ' items');
    setTab('transition', cat);
    const cards = new Set([...document.querySelectorAll('.lib-main .card')].map((node) => node.title));
    check(items.every(({ name }) => cards.has(name)), 'Missing transition cards in ' + cat);
  }
  console.log('[test] every category meets its minimum and Professional and Cinematic each have ten');

  const featured = TRANSITIONS.filter(({ id }) => id.startsWith('cut-'));
  check(featured.length === 22, 'Expected 22 new transitions');
  const comp = new Compositor(document.createElement('canvas'));
  comp.setSize(W, H);
  const a = source('#993e1f', '#eacc48'), b = source('#315b86', '#1b8062');
  const frames = document.createElement('canvas');
  frames.width = W; frames.height = H;
  const ctx = frames.getContext('2d', { willReadFrequently: true });
  const render = (id, at) => {
    comp.previewTransition(id, a, b, at);
    ctx.drawImage(comp.canvas, 0, 0);
    return ctx.getImageData(0, 0, W, H).data;
  };
  const first = render('dissolve', 0), last = render('dissolve', 1), cross = render('dissolve', 0.5);
  check(difference(first, last) > 20, 'Test sources did not render');
  for (const { id } of featured) {
    check(difference(render(id, 0), first) < 0.1 && difference(render(id, 1), last) < 0.1, id + ' changed an endpoint');
    const midpoint = difference(render(id, 0.5), cross);
    check(midpoint > 2, id + ' rendered too close to a plain dissolve (' + midpoint.toFixed(2) + ')');
    check(difference(render(id, 0.24), render(id, 0.76)) > 6, id + ' did not animate through the cut');
  }
  console.log('[test] all 22 new shaders render distinct motion and clean endpoints');

  const project = newProject();
  store.project = project;
  for (let i = 0; i <= featured.length; i++) {
    const clip = makeClip('background', { trackId: mainTrack().id, start: i * 0.35, duration: 0.35,
      template: 'bg-white', params: { colors: [i % 2 ? '#315b86' : '#eacc48'] } });
    project.clips.push(clip);
    if (!i) continue;
    select(clip.id);
    app.player.seek(clip.start);
    addTransitionAtPlayhead(featured[i - 1].id);
    clip.tIn.duration = 0.24;
  }
  changed();
  const next = project.clips[1];
  document.querySelector(`.trans[data-trans="${next.id}"]`).dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0 }));
  const timeField = [...document.querySelectorAll('.insp-body .row')].find((row) => row.firstChild?.textContent === 'Duration').querySelector('input.val');
  timeField.value = '0.20';
  timeField.dispatchEvent(new Event('change', { bubbles: true }));
  check(next.tIn.duration === 0.20, 'Transition duration was not editable');
  const path = decodeURIComponent(new URL('out/transition-categories.mp4', import.meta.url).pathname).replace(/^\/([A-Za-z]:\/)/, '$1');
  await run({ path, format: 'mp4', width: 320, height: 180, fps: 24, quality: 'medium' });
  check(document.body.innerText.includes('Export complete'), 'Transition reel export failed');
  console.log('[test] ALL OK transition categories, presets, duration editing and MP4 export');
  await window.native.selftestDone(0);
} catch (error) {
  console.error('[test] FAILED', error.message, error.stack);
  await window.native.selftestDone(1);
}
