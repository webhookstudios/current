// Run after relink-media to exercise the recovered mixed-media project.
import { editorReady } from '../src/js/app.js';
import { app } from '../src/js/actions.js';
import { clipById, edit, select, store, trackById, undo } from '../src/js/state.js';
import { clipPlacement } from '../src/js/engine/renderer.js';
import { clipGain } from '../src/js/engine/scene.js';
import { mixAudio, run } from '../src/js/ui/export.js';

const path = (name) => decodeURIComponent(new URL(name, import.meta.url).pathname).replace(/^\/([A-Za-z]:\/)/, '$1');
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const near = (a, b, tolerance = 0.001) => Math.abs(a - b) < tolerance;
function check(ok, label) {
  if (!ok) throw Error(label);
}
async function until(test, label) {
  for (let i = 0; i < 150; i++) { if (test()) return; await wait(50); }
  throw Error(label);
}
const key = (key, modifiers = {}) => document.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, ...modifiers }));
const clipNode = (id) => document.querySelector(`.clip[data-clip="${id}"]`);
function dragTrim(id, edge, delta, modifiers = {}) {
  const handle = clipNode(id).querySelector(`.trim.${edge}`);
  const box = handle.getBoundingClientRect();
  const common = { button: 0, bubbles: true, clientY: box.top + box.height / 2, ...modifiers };
  const x = box.left + box.width / 2;
  handle.dispatchEvent(new PointerEvent('pointerdown', { ...common, clientX: x }));
  window.dispatchEvent(new PointerEvent('pointermove', { ...common, clientX: x + delta * store.zoom }));
  window.dispatchEvent(new PointerEvent('pointerup', { ...common, clientX: x + delta * store.zoom }));
}
function inspectorButton(label) {
  const button = [...document.querySelectorAll('.insp-body button')].find((b) => b.textContent === label);
  check(button && !button.disabled, `Missing inspector action ${label}`);
  return button;
}
function setLevel(label, value) {
  const row = [...document.querySelectorAll('.insp-body .row')].find((el) => el.firstChild?.textContent === label && el.querySelector('input.val'));
  check(row, `Missing slider ${label}`);
  const input = row.querySelector('input.val');
  check(!input.disabled, `${label} is disabled`);
  input.value = value;
  input.dispatchEvent(new Event('change', { bubbles: true }));
}
function rms(wav, time) {
  const pcm = new DataView(wav);
  const rate = pcm.getUint32(24, true), stride = pcm.getUint16(32, true);
  const first = Math.round((time - 0.018) * rate), n = Math.round(rate * 0.036);
  let sum = 0;
  for (let i = first; i < first + n; i++) sum += (pcm.getInt16(44 + i * stride, true) / 32768) ** 2;
  return Math.sqrt(sum / n);
}

const original = path('out/relinked-project.splice');
if (!(await window.native.exists(original))) {
  console.log('[test] SKIPPED requires the relinked mixed-media project');
  await window.native.selftestDone(0);
} else try {
  await editorReady;
  const input = await window.native.readText(original);
  window.native.openProjectDialog = async () => original;
  [...document.querySelectorAll('.start button')].find((b) => b.textContent.trim() === 'Open Project').click();
  await until(() => store.path === original && !document.querySelector('.start'), 'Could not open mixed-media project');

  const id = (type) => store.project.clips.find((c) => c.type === type).id;
  const videoId = id('video'), photoId = id('image'), musicId = id('audio'), titleId = id('title');
  const get = clipById;
  check(store.project.media.every((m) => !m.missing) && !document.querySelector('.relink-row'), 'Fixture has missing media');

  select(videoId);
  const history = store.undoStack.length;
  dragTrim(videoId, 'r', 1, { shiftKey: true });
  check(near(get(videoId).duration, 3) && near(get(photoId).duration, 2) && store.undoStack.length === history,
    'Blocked trim changed the neighboring photo or undo history');
  dragTrim(videoId, 'l', 0.49, { shiftKey: true });
  check(near(get(videoId).start, 4.5) && near(get(videoId).in, 0.5) &&
    near(get(videoId).duration, 2.5), 'Left trim missed the frame grid or failed to update source in');
  undo();
  check(near(get(videoId).in, 0) && near(get(videoId).duration, 3), 'Undo did not restore the trim');
  console.log('[test] trim is frame-aligned and preserves adjacent footage');

  const audioTrackId = get(musicId).trackId;
  edit(() => { trackById(audioTrackId).locked = true; });
  select(videoId);
  key('Delete', { shiftKey: true });
  check(!get(videoId) && near(get(photoId).start, 4), 'Ripple delete left a gap on the main track');
  check(near(get(musicId).duration, 9), 'Ripple delete changed locked music');
  undo();
  undo();
  select(videoId);
  key('Delete', { shiftKey: true });
  const musicParts = store.project.clips.filter((c) => c.type === 'audio').sort((a, b) => a.start - b.start);
  check(!get(videoId) && near(get(photoId).start, 4) && near(get(titleId).duration, 4), 'Ripple delete broke another visual track');
  check(musicParts.length === 2 && near(musicParts[0].duration, 4) && near(musicParts[1].start, 4) &&
    near(musicParts[1].in, 7) && near(musicParts[1].duration, 2), 'Ripple delete did not keep the music in sync');
  undo();
  console.log('[test] ripple delete follows the main edit and respects track locks');

  select(photoId);
  store.emit('inspect', 'video');
  app.player.seek(7);
  inspectorButton('Add keyframe').click();
  app.player.seek(8);
  inspectorButton('Add keyframe').click();
  setLevel('Position X', 20);
  setLevel('Rotate', 30);
  setLevel('Scale', 80);
  setLevel('Opacity', 60);
  const pose = (clip, time) => clipPlacement(clip, time, 640, 360, 640, 360).tf;
  const mid = pose(get(photoId), 7.5);
  check(near(mid.x, 0.1) && near(mid.rotation, 15) && near(mid.scale, 0.9) && near(mid.opacity, 0.8),
    'Transform keyframes did not interpolate at the midpoint');
  check(clipNode(photoId).querySelectorAll('.clip-keyframe').length === 2, 'Timeline keyframes are missing');
  clipNode(photoId).querySelector('.clip-keyframe').click();
  check(near(store.time, 7) && inspectorButton('Remove keyframe'), 'Timeline marker did not navigate to its keyframe');
  dragTrim(photoId, 'l', 0.3);
  check(near(get(photoId).start, 7.3) && near(pose(get(photoId), 7.5).x, mid.x), 'Trimming changed the transform animation');
  undo();
  app.player.seek(7.5);
  key('b', { ctrlKey: true });
  const right = store.project.clips.find((c) => c.type === 'image' && c.id !== photoId);
  check(right && near(pose(right, 7.75).x, 0.15), 'Splitting changed the transform animation');
  undo();
  console.log('[test] transform keys interpolate and survive trimming and splitting');

  const cleanAudio = await mixAudio(store.project, 9);
  check(cleanAudio && rms(cleanAudio, 3) > 0.005, 'Fixture audio is silent');
  select(musicId);
  store.emit('inspect', 'audio');
  app.player.seek(0);
  inspectorButton('Add keyframe').click();
  setLevel('Volume', 50);
  app.player.seek(8);
  inspectorButton('Add keyframe').click();
  setLevel('Volume', 100);
  setLevel('Fade in', 6);
  setLevel('Fade out', 6);
  const automated = await mixAudio(store.project, 9);
  for (const time of [2.5, 3.5, 4.5, 5.5, 7.5]) {
    const measured = rms(automated, time) / rms(cleanAudio, time);
    const preview = clipGain(get(musicId), time);
    check(near(measured, preview, 0.025), `Audio export gain at ${time}s was ${measured.toFixed(3)}, expected ${preview.toFixed(3)}`);
  }
  check(document.querySelector('.meter-readout')?.textContent.endsWith('dBFS'), 'Preview has no dBFS meter');
  console.log('[test] volume automation and overlapping audio fades match the exported PCM');

  select(videoId);
  dragTrim(videoId, 'r', -0.4);
  check(near(get(videoId).duration, 2.6) && near(get(photoId).start, 7), 'Right trim did not leave the requested gap');
  const saved = path('out/everyday-editing.splice');
  const savedClips = JSON.stringify(store.project.clips);
  window.native.saveProjectDialog = async () => saved;
  key('S', { ctrlKey: true, shiftKey: true });
  await until(() => store.path === saved && !store.dirty, 'Save As did not finish');
  window.native.openProjectDialog = async () => saved;
  const project = store.project;
  key('o', { ctrlKey: true });
  await until(() => store.project !== project && store.path === saved, 'Reopen did not finish');
  check(JSON.stringify(store.project.clips) === savedClips, 'Reopen changed the keyframes, trims or crop');
  check(await window.native.readText(original) === input, 'Original mixed-media project was changed');

  await run({ path: path('out/everyday-editing.mp4'), format: 'mp4', width: 640, height: 360, fps: 12, quality: 'medium' });
  check(document.body.innerText.includes('Export complete'), 'Mixed-media export failed');
  console.log('[test] ALL OK mixed-media editing, save, reopen and export');
  await window.native.selftestDone(0);
} catch (error) {
  console.error('[test] FAILED', error.stack);
  await window.native.selftestDone(1);
}
