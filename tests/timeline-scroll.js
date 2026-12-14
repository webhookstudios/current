// The timeline's horizontal scroll bar: visible when the timeline is wider than the window, its thumb
// follows the scroll position, dragging the thumb scrolls, and a click on the empty track pages along.
const base = new URL('../src/js/', import.meta.url).href;
const M = decodeURIComponent(new URL('./media/', import.meta.url).pathname);
const log = (...a) => console.log('[test]', ...a);
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
let bad = 0;
const check = (ok, msg) => { if (!ok) bad++; log(ok ? 'ok  ' : 'FAIL', msg); };
const $ = (s) => document.querySelector(s);
try {
  document.querySelector('.start button.primary')?.click();
  await wait(400);
  const A = await import(base + 'actions.js');
  const T = await import(base + 'ui/timeline.js');
  const [m] = await A.importPaths([M + 'test1.mp4']);
  await A.insertItem({ kind: 'media', id: m.id });
  T.setZoom(4, 0); await wait(200);
  const bar = $('.tl-hbar'), thumb = $('.tl-hthumb'), sc = $('.tl-scroll');
  check(!!bar && !!thumb, 'the bar is there');
  T.zoomFit(); await wait(200); 
  check(Math.abs(thumb.offsetWidth - (sc.clientWidth / sc.scrollWidth) * (bar.clientWidth - 150)) < 3, 'the thumb is as wide as the part in view is of the whole timeline (which keeps spare room at the end)');
  T.setZoom(300, 0); await wait(300);
  check(!bar.classList.contains('off') && thumb.offsetWidth >= 36 && thumb.offsetWidth < bar.clientWidth - 150, `zoomed in, the thumb shows how much is in view (${thumb.offsetWidth} of ${bar.clientWidth - 150} px)`);
  const r = thumb.getBoundingClientRect();
  const fire = (el, type, x) => el.dispatchEvent(new PointerEvent(type, { bubbles: true, clientX: x, clientY: r.top + 4, pointerId: 1, button: 0 }));
  fire(thumb, 'pointerdown', r.left + 10); fire(thumb, 'pointermove', r.left + 90); fire(thumb, 'pointerup', r.left + 90);
  await wait(100);
  check(sc.scrollLeft > 200, `dragging the thumb scrolls the timeline (${Math.round(sc.scrollLeft)} px)`);
  const before = sc.scrollLeft;
  check(Math.abs(thumb.offsetLeft - (150 + (sc.scrollLeft / (sc.scrollWidth - sc.clientWidth)) * (bar.clientWidth - 150 - thumb.offsetWidth))) < 2, 'and the thumb sits where the scroll position says');
  sc.scrollLeft = 0; await wait(100);
  check(thumb.offsetLeft <= 151, 'scrolling by other means (wheel, playhead) moves the thumb too');
  const br = bar.getBoundingClientRect();
  fire(bar, 'pointerdown', br.right - 10); await wait(700);
  check(sc.scrollLeft > sc.clientWidth * 0.5, `a click on the track pages toward it (${Math.round(sc.scrollLeft)} px)`);
  T.setZoom(300, 0);
  check(before > 0, 'done');
} catch (e) { bad++; log('FAIL error', e.stack || e.message); }
log(bad ? `${bad} FAILED` : 'ALL OK');
await window.native.selftestDone(bad ? 1 : 0);
