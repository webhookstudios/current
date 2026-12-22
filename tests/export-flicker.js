// The export loop, without encoding: every frame of a short clip is rendered the way ui/export.js does it
// and its average brightness is read back. A frame that is empty (the background only) between full frames
// is the flicker seen in a 60 fps export.
//   npx electron . --selftest=tests/export-flicker.js
const base = new URL('../src/js/', import.meta.url).href;
const M = decodeURIComponent(new URL('./media/', import.meta.url).pathname);
const log = (...a) => console.log('[test]', ...a);
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
let bad = 0;
try {
  document.querySelector('.start button.primary')?.click();
  await wait(400);
  const st = await import(base + 'state.js');
  const A = await import(base + 'actions.js');
  const { app } = A;
  const [m] = await A.importPaths([M + 'test1.mp4']);
  await A.insertItem({ kind: 'media', id: m.id });
  await A.insertItem({ kind: 'pack', id: 'intro-logo' }); // an intro first, as in a real project: the video starts after it
  const S = st.store, p = S.project;
  const W = 320, H = 180, fps = 60, n = 76, t0 = 5.0, comp = app.compositor, player = app.player;
  player.suspended = true;
  const px = new Uint8Array(W * H * 4);
  const avg = () => { let s = 0; for (let i = 0; i < px.length; i += 4 * 97) s += px[i] + px[i + 1] + px[i + 2]; return s / (px.length / (4 * 97)) / 3; };
  for (const mode of ['always-offscreen', 'every15']) {
    const lum = [];
    for (let i = 0; i < n; i++) {
      const t = t0 + i / fps;
      const byTrack = await player.prepareExact(t, fps);
      comp.setSize(W, H);
      comp.render(p, t, player.source, { byTrack, offscreen: mode === 'always-offscreen' ? true : (i % 15) !== 0, keepTextures: true });
      comp.readPixels(px);
      lum.push(avg());
      if (mode === 'every15' && i % 15 === 0) await new Promise((r) => requestAnimationFrame(() => r()));
    }
    const mean = lum.reduce((a, b) => a + b, 0) / n;
    const dark = lum.map((v, i) => [v, i]).filter(([v]) => v < mean * 0.3).map(([, i]) => i);
    log(mode, 'mean', mean.toFixed(1), 'empty frames', dark.length, dark.slice(0, 12).join(','));
    if (dark.length) bad++;
  }
} catch (e) { bad++; log('FAIL error', e.stack || e.message); }
log(bad ? `${bad} FAILED` : 'ALL OK');
await window.native.selftestDone(bad ? 1 : 0);
