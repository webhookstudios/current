// Exercise the actual encoder and every 15th preview update at twice the input fps.
const base = new URL('../src/js/', import.meta.url).href;
const media = decodeURIComponent(new URL('./media/', import.meta.url).pathname);
let failed = 0;
try {
  document.querySelector('.start button.primary')?.click();
  await new Promise(r => setTimeout(r, 400));
  const { store } = await import(base + 'state.js');
  const A = await import(base + 'actions.js');
  const { run } = await import(base + 'ui/export.js');
  const [m] = await A.importPaths([media + 'test1.mp4']);
  // Two clips of the same file can overlap at different offsets and speeds.
  const read = (id, rate, index, start) => window.native.decodeFrame({
    id, rate, index, time: start + index / rate, path: m.path, width: 128, height: 72,
  });
  const same = (a, b) => a.data.every((v, i) => v === b.data[i]);
  try {
    const first = await read('slow', 60, 0, 5);
    const later = await read('fast', 15, 0, 8);
    if (same(first, later)) throw new Error('Overlapping clips shared a frame');
    if (!same(first, await read('slow', 60, 1, 5))) throw new Error('Expected a repeated frame');
    const fast = await read('fast', 15, 1, 8);
    if (same(fast, later)) throw new Error('Fast clip did not advance');
    if (!same(later, await read('slow', 60, 0, 8))) throw new Error('Seek did not restart decoder');
  } finally {
    await window.native.decodeClose('slow');
    await window.native.decodeClose('fast');
  }
  await A.insertItem({ kind: 'media', id: m.id });
  const clip = store.project.clips.find(c => c.type === 'video');
  Object.assign(clip, { start: 0, in: 5, duration: 1.5, muted: true });
  const path = media + 'native-' + Date.now() + '.mp4';
  const start = performance.now();
  await run({ path, format: 'mp4', width: 640, height: 360, fps: 60, quality: 'medium' });
  if (!document.body.innerText.includes('Export complete')) throw new Error(document.body.innerText.slice(-400));
  console.log('[test] output', path, 'seconds', (performance.now() - start) / 1000);
} catch (e) {
  console.error('[test] FAILED', String(e), e.stack);
  failed++;
}
console.log('[test]', failed ? 'FAILED' : 'ALL OK');
await window.native.selftestDone(failed);
