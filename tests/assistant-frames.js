// Simulate WebKit refusing a second video decoder, with a real native source.
import { editorReady } from '../src/js/app.js';
import { mediaFrame, contactSheet } from '../src/js/agent/analyze.js';
await editorReady;
const path = decodeURIComponent(new URL('./media/test1.mp4', import.meta.url).pathname).replace(/^\/([A-Za-z]:\/)/, '$1');
const video = { type: 'video', path, width: 1920, height: 1080, duration: 20 };
const create = document.createElement;
let failed = 0;
try {
  document.createElement = function(tag, ...args) {
    if (tag !== 'video') return create.call(this, tag, ...args);
    return {
      set src(value) { queueMicrotask(() => this.onerror?.()); },
      removeAttribute() {}, load() {},
    };
  };
  const a = await mediaFrame(video, 1);
  const b = await mediaFrame(video, 7);
  if (a.data === b.data || a.width !== 1024 || b.height !== 576) throw Error('Incorrect stills');
  const grid = await contactSheet(video, { count: 16 });
  if (grid.times.length !== 16 || grid.data.length < 10000) throw Error('Missing contact sheet');
  console.log('[test] ALL OK');
} catch (error) {
  console.error('[test] FAILED', String(error), error.stack);
  failed++;
} finally {
  document.createElement = create;
}
await window.native.selftestDone(failed);
