// Run with rust/app/target/release/current --selftest=tests/preview-footage.js
import { drawPreview, makeThumbCanvas, postersReady } from '../src/js/ui/previews.js';

let bad = 0;
try {
  if ((await postersReady).some(r => r.status !== 'fulfilled')) throw Error('Poster load failed');
  const cv = makeThumbCanvas();
  const read = (kind, id, t, motion) => {
    drawPreview(cv, kind, id, t, 5, undefined, motion, ['cascade','falls']);
    return cv.getContext('2d').getImageData(0, 0, cv.width, cv.height).data;
  };
  const diff = (a, b) => {
    let d = 0;
    for (let i = 0; i < a.length; i += 4) d += Math.abs(a[i] - b[i]);
    return d / (a.length / 4);
  };
  for (const [kind, id, t] of [['transition', 'dissolve', 0], ['transition', 'dissolve', 2], ['filter', 'warm', 1], ['title', 'basic-fade', 2]]) {
    const poster = read(kind, id, t);
    read(kind, id, t, 0);
    await new Promise(resolve => setTimeout(resolve, 500));
    const a = read(kind, id, t, 0), b = read(kind, id, t, 1);
    const motion = diff(a, b), restore = diff(poster, read(kind, id, t));
    console.log('[test]', kind, t, 'motion', motion, 'poster drift', restore);
    if (motion < 0.1 || restore > 0.1 || diff(a, poster) > 6) bad++;
  }
} catch (e) { console.error('[test]', String(e), e.stack); bad++; }
console.log('[test]', bad ? bad + ' FAILED' : 'ALL OK');
await window.native.selftestDone(bad ? 1 : 0);
