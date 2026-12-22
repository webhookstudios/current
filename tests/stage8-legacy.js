import { editorReady } from '../src/js/app.js';
// Exercise version-one projects containing titles retired from the picker.
import { newProject, makeClip, store } from '../src/js/state.js';
import { Compositor } from '../src/js/engine/renderer.js';
import { projectDocument } from '../src/js/engine/pack-paths.js';

const path = decodeURIComponent(new URL('./out/legacy-long.splice', import.meta.url).pathname).replace(/^\/([A-Za-z]:\/)/, '$1');
const ids = ['open-gradient', 'open-chrome', 'fun-rainbow', 'basic-wave'];
try {
  await editorReady;
  const p = newProject();
  for (let i = 0; i < 300; i++) {
    p.clips.push(makeClip('title', {
      trackId: p.tracks[0].id, start: i * 5, duration: 5,
      template: ids[i % ids.length], params: { texts: ['Chapter ' + i] },
    }));
  }
  await window.native.writeText(path, JSON.stringify({ app: 'splice', ...p }));
  window.native.openProjectDialog = async () => path;
  document.dispatchEvent(new KeyboardEvent('keydown', { key: 'o', ctrlKey: true, bubbles: true }));
  for (let i = 0; i < 160 && store.path !== path; i++) await new Promise(r => setTimeout(r, 50));
  if (store.path !== path) throw Error('Open failed');
  const project = store.project;
  project.clips[0].params.texts[0] = 'Edited';
  const saved = JSON.parse(JSON.stringify(projectDocument(project, path)));
  if (saved.clips.length !== 300 || saved.clips.some((c, i) =>
    c.template !== ids[i % 4] || c.params.texts[0] !== (i ? 'Chapter ' + i : 'Edited')
  )) throw Error('Legacy edit lost');
  const comp = new Compositor(document.createElement('canvas'));
  comp.setSize(640, 360);
  const times = [];
  for (let i = 0; i < 300; i++) {
    const start = performance.now();
    comp.render(saved, (i * 37 % 300) * 5 + 2, () => null, { offscreen: true });
    const pixels = comp.readPixels();
    times.push(performance.now() - start);
    if (!pixels.some((v, j) => j % 4 !== 3 && v > 128)) throw Error('Blank frame ' + i);
    if ((i + 1) % 30 === 0) {
      if (comp.canvases.size > 120 || comp.textures.size > 125) throw Error('Idle clips retained');
      await new Promise(r => setTimeout(r, 0));
    }
  }
  times.sort((a, b) => a - b);
  console.log('[test] ALL OK median ms', times[149], 'p95 ms', times[284], 'canvases', comp.canvases.size, 'textures', comp.textures.size);
  window.native.selftestDone(0);
} catch (e) {
  console.error('[test] FAILED', String(e), e.stack);
  window.native.selftestDone(1);
}
