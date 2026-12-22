// Builds the same editing/export sequence on every smoke-test runner.
import { editorReady } from '../src/js/app.js';
import { makeClip, newProject } from '../src/js/state.js';

const path = (name) => decodeURIComponent(new URL('out/' + name, import.meta.url).pathname).replace(/^\/([A-Za-z]:\/)/, '$1');
try {
  await editorReady;
  const project = newProject({ name: 'Release smoke test' });
  const { photoWidth, photoHeight } = JSON.parse(await window.native.readText(path('release-fixture.json')));
  const [overlay, main, audio] = project.tracks.slice(1, 4);
  project.media = [
    { id: 'footage', type: 'video', name: 'Moving footage', path: path('smoke-video.mp4'), width: 320, height: 180, duration: 5, hasAudio: false },
    { id: 'photo', type: 'image', name: 'Coastal photo', path: path('smoke-photo.jpg'), width: photoWidth, height: photoHeight, duration: 0 },
    { id: 'sound', type: 'audio', name: 'Music bed', path: path('smoke-music.wav'), duration: 51, hasAudio: true },
  ];
  const clip = (type, track, opts) => makeClip(type, { trackId: track.id, ...opts });
  const footage = clip('video', main, { mediaId: 'footage', start: 4, duration: 3 });
  footage.tIn = { id: 'dissolve', duration: 0.45 };
  project.clips = [
    clip('background', main, { template: 'bg-white', duration: 4 }),
    clip('title', overlay, {
      template: 'starter-cover-weekend', duration: 4, name: 'Weekend Journal',
      params: { photos: ['photo'], photoCrops: [{ zoom: 2, x: 0.62, y: 0.38 }] },
    }),
    footage,
    clip('image', main, { mediaId: 'photo', start: 7, duration: 2 }),
    clip('audio', audio, { mediaId: 'sound', duration: 9 }),
  ];
  await window.native.writeText(path('relinked-project.splice'), JSON.stringify(project));
  console.log('[test] ALL OK release fixture ready');
  await window.native.selftestDone(0);
} catch (error) {
  console.error('[test] FAILED', error.message, error.stack);
  await window.native.selftestDone(1);
}
