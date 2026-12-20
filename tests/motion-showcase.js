// Export a visual review reel with real timeline layers and bundled photography.
import { store, makeClip } from '../src/js/state.js';
import { scenePhotosReady } from '../src/js/templates/photo-scenes.js';
import { run } from '../src/js/ui/export.js';

try {
  document.querySelector('.start button.primary')?.click();
  await Promise.all([scenePhotosReady, document.fonts.ready, new Promise(r => setTimeout(r, 350))]);
  const p = store.project;
  p.background = '#101721';
  p.fps = 24;
  const tracks = p.tracks.filter(t => t.kind === 'video');
  const shots = [
    ['alpine', 'The high country', 'IRIS   /   MASKED RISE', 'iris', 'reveal'],
    ['venice', 'A city on water', 'DIAGONAL   /   LIFT', 'diagonal', 'lift'],
    ['city', 'After dark', 'CENTER SPLIT   /   MOTION BLUR', 'split', 'fade'],
    ['shore', 'Along the coast', 'WIPE UP   /   TRACKING', 'up', 'focus'],
  ];
  shots.forEach(([photo, title, label, mode, style], i) => {
    function add(track, template, params, anim, transform = {}) {
      const clip = makeClip(track === 2 ? 'background' : 'title', {
        trackId: tracks[track].id, start: i * 4, duration: 4, template, params,
      });
      Object.assign(clip.anim, anim);
      Object.assign(clip.transform, transform);
      p.clips.push(clip);
    }
    add(2, 'bg-photo-' + photo, {}, { matte: { mode, enter: 1, exit: .7, feather: .035 } });
    add(0, 'basic-fade', {
      texts: ['0' + (i + 1) + '     /     ' + label], colors: ['#ffe3a1'],
      typeMotion: { style: 'fade', unit: 'letter', gap: .025, duration: .35, amount: 1, exit: true },
    }, {}, { scale: .385, y: -.116 });
    add(1, 'basic-fade', {
      texts: [title], colors: ['#ffffff'],
      typeMotion: { style, unit: i % 2 ? 'letter' : 'word', gap: i % 2 ? .045 : .16, duration: .65, amount: 1, exit: true },
    }, i === 2 ? {
      in: 'slide-right', inCurve: 'glide', inDur: 1.1, out: 'slide-left', outDur: .72, outCurve: 'accelerate', shutter: 200,
    } : {}, { scale: 1.18, y: .025 });
  });
  const path = decodeURIComponent(new URL('./out/Current-Motion.mp4', import.meta.url).pathname);
  await run({ path, format: 'mp4', width: 960, height: 540, fps: 24, quality: 'high' });
  if (!document.body.innerText.includes('Export complete')) throw Error(document.body.innerText.slice(-180));
  console.log('[test] ALL OK', path);
  window.native.selftestDone(0);
} catch (error) {
  console.error('[test] FAILED', String(error), error.stack);
  window.native.selftestDone(1);
}
