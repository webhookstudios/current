import { editorReady } from '../src/js/app.js';
// Encode a 30 fps source at HD and UHD. Verify with check-export.py --matrix.
const base = new URL('../src/js/', import.meta.url).href;
const media = decodeURIComponent(new URL('./media/', import.meta.url).pathname).replace(/^\/([A-Za-z]:\/)/, '$1');
let failed = 0;
try {
  await editorReady;
  document.querySelector('.start button.primary')?.click();
  await new Promise(r => setTimeout(r, 400));
  const { store } = await import(base + 'state.js');
  const A = await import(base + 'actions.js');
  const { run } = await import(base + 'ui/export.js');
  const [m] = await A.importPaths([media + 'test1.mp4']);
  await A.insertItem({ kind: 'media', id: m.id });
  const clip = store.project.clips.find(c => c.type === 'video');
  Object.assign(clip, { start: 0, in: 5, duration: 1.2, muted: true });
  for (const height of [1080, 2160]) {
    for (const fps of [30, 60]) {
      const path = media + 'stage8-' + height + '-' + fps + '.mp4';
      const start = performance.now();
      await run({ path, format: 'mp4', width: height * 16 / 9, height, fps, quality: 'medium' });
      if (!document.body.innerText.includes('Export complete')) throw new Error(document.body.innerText.slice(-400));
      console.log('[test] output', path, 'seconds', (performance.now() - start) / 1000);
      document.querySelector('.modal button.primary')?.click();
    }
  }
} catch (e) {
  console.error('[test] FAILED', String(e), e.stack);
  failed++;
}
console.log('[test]', failed ? 'FAILED' : 'ALL OK');
await window.native.selftestDone(failed);
