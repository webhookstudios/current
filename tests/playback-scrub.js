// Playback and rapid scrubbing on the saved, relinked mixed-media project.
import { editorReady } from '../src/js/app.js';
import { app } from '../src/js/actions.js';
import { changed, store } from '../src/js/state.js';
import { sourceTime, visualStack } from '../src/js/engine/scene.js';
import { playPath, probe } from '../src/js/engine/media.js';
import { decodeFile } from '../src/js/engine/audio.js';

const path = decodeURIComponent(new URL('out/relinked-project.splice', import.meta.url).pathname).replace(/^\/([A-Za-z]:\/)/, '$1');
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const frame = () => new Promise((resolve) => requestAnimationFrame(resolve));
const log = (...args) => console.log('[test]', ...args);
async function until(test, label, timeout = 4500) {
  const end = performance.now() + timeout;
  while (performance.now() < end) {
    if (test()) return;
    await wait(15);
  }
  throw new Error(label);
}

if (!(await window.native.exists(path))) {
  log('SKIPPED requires the relinked mixed-media project');
  await window.native.selftestDone(0);
} else try {
  await editorReady;
  const original = await window.native.readText(path);
  const player = app.player;
  const failures = [];
  function check(ok, label) { if (!ok) { failures.push(label); log('FAIL', label); } }
  const firstDraws = [];
  const measured = [];
  let lastPausedDraw;
  const sourceFor = (clip, time) => {
    const shown = player.source(clip);
    const want = sourceTime(clip, time, store.project.media.find((m) => m.id === clip.mediaId)?.duration);
    const actual = shown?.time ?? shown?.el?.currentTime;
    return { actual, want, lag: Number.isFinite(actual) ? Math.abs(actual - want) : Infinity };
  };
  const render = player.renderNow.bind(player);
  player.renderNow = (time, byTrack) => {
    const videoLayers = visualStack(store.project, time, byTrack).flatMap(({ state }) =>
      [state.a, state.b].filter((clip) => clip?.type === 'video'));
    const picture = videoLayers.map((clip) => sourceFor(clip, time));
    const music = store.project.clips.find((clip) => clip.type === 'audio');
    const e = music && player.els.get(music.id);
    const clock = e?.playhead && player.actx.currentTime - e.playhead.origin;
    if (store.playing && videoLayers.length) firstDraws.push({ time, picture });
    if (store.playing) measured.push({ time, picture, music: e?.playhead ? clock : undefined });
    else lastPausedDraw = time;
    return render(time, byTrack);
  };
  window.native.openProjectDialog = async () => path;
  [...document.querySelectorAll('.start button')].find((b) => b.textContent.trim() === 'Open Project').click();
  await until(() => store.path === path && !document.querySelector('.start'), 'Could not open the mixed-media project');
  const video = store.project.clips.find((clip) => clip.type === 'video');
  const photo = store.project.clips.find((clip) => clip.type === 'image');
  const title = store.project.clips.find((clip) => clip.type === 'title');
  check(title.params.photos?.length > 0 && video.tIn.id === 'dissolve', 'Fixture lost its photo title or dissolve');
  await frame();
  const start = 4.8;
  const cold = performance.now();
  player.seek(start);
  player.play();
  await until(() => firstDraws.length > 0, 'No first picture after Play');
  const first = firstDraws[0];
  log(`Cold Play at ${start}s: first draw at ${first.time.toFixed(3)}s, ${Math.round(performance.now() - cold)} ms, picture lag ${first.picture[0].lag.toFixed(3)}s`);
  check(Math.abs(first.time - start) < 0.07 && first.picture[0].lag < 0.085, 'Cold Play moved past the requested first frame or drew it without a ready picture');
  await until(() => store.time > 5.25, 'Playback did not advance from the first picture');
  player.pause();

  const scrub = document.querySelector('.scrub');
  const bounds = scrub.getBoundingClientRect();
  const point = (type, time, target) => target.dispatchEvent(new PointerEvent(type, {
    bubbles: true, button: 0, clientX: bounds.left + bounds.width * time / 9,
    clientY: bounds.top + bounds.height / 2, pointerId: 1,
  }));
  point('pointerdown', 6.6, scrub);
  for (const time of [7.5, 4.1, 2.4, 7.9, 6.5, 4.65]) { point('pointermove', time, window); await frame(); }
  point('pointerup', 4.65, window);
  await until(() => lastPausedDraw === store.time && sourceFor(video, store.time).lag < 0.055, 'Final scrub frame did not settle');
  check(Math.abs(store.time - 4.65) < 0.03, 'Scrub settled on the wrong timeline position');

  firstDraws.length = 0;
  measured.length = 0;
  player.seek(3.2);
  player.play();
  await until(() => store.time > 7.25, 'Playback did not pass the cut to the photo', 8000);
  player.pause();
  const transition = measured.filter(({ time }) => time >= 3.81 && time < 4.22);
  const cut = measured.filter(({ time }) => time >= 6.9 && time < 7.2);
  const allReady = (samples) => samples.every(({ picture }) => picture.every(({ lag }) => lag < 0.18));
  check(transition.length >= 3 && allReady(transition), 'Dissolve showed a missing or late picture');
  check(cut.some((f) => f.picture.length) && cut.some((f) => !f.picture.length) && allReady(cut), 'Hard cut to the photo went out of sync');
  const audible = measured.filter(({ music }) => Number.isFinite(music));
  const worst = Math.max(...audible.map(({ music, time }) => Math.abs(music - time)));
  log(`Dissolve ${transition.length} samples, photo cut ${cut.length}, music clock max difference ${worst.toFixed(3)}s`);
  check(audible.length > 30 && worst < 0.115, 'Music timing drifted across the cuts');

  player.seek(5.5);
  player.play();
  await until(() => store.time > 5.65, 'Playback did not begin before the live scrub');
  point('pointerdown', 5.1, scrub);
  point('pointermove', 6.2, window);
  await wait(140);
  const target = store.time;
  const musicId = store.project.clips.find((clip) => clip.type === 'audio').id;
  check(Math.abs(target - 6.2) < 0.03 && !player.els.get(musicId)?.playhead,
    'Dragging the playhead advanced the clock or let audio continue');
  firstDraws.length = 0;
  point('pointerup', 6.2, window);
  await until(() => store.time > target + 0.18, 'Playback did not resume after the live scrub');
  check(firstDraws.length && Math.abs(firstDraws[0].time - target) < 0.07 && firstDraws[0].picture[0].lag < 0.085,
    'Live scrub resumed with the wrong first picture');
  check(Math.abs(player.actx.currentTime - player.els.get(musicId)?.playhead?.origin - store.time) < 0.115,
    'Music resumed at the wrong point after the live scrub');
  player.pause();

  // Stress the same timeline with two moving images through the dissolve.
  // The outgoing source includes its own sound so the test can catch leaks past the cut.
  const sample = decodeURIComponent(new URL('media/test1.mp4', import.meta.url).pathname).replace(/^\/([A-Za-z]:\/)/, '$1');
  const soundVideo = await probe(sample);
  if (!(await decodeFile(playPath(soundVideo)))) throw new Error('Test video has no decodable audio');
  const coastalId = video.mediaId;
  store.project.media.push(soundVideo);
  Object.assign(video, { mediaId: soundVideo.id, in: 3 });
  Object.assign(photo, {
    type: 'video', mediaId: coastalId, in: 0.45, speed: 1, muted: true,
    tIn: { id: 'dissolve', duration: 0.6 },
  });
  changed();
  measured.length = 0;
  player.seek(4.45);
  player.play();
  await until(() => store.time > 5.25, 'Two-video playback did not start');
  const outgoingActive = player.els.get(video.id);
  const outgoingTime = outgoingActive?.playhead && player.actx.currentTime - outgoingActive.playhead.origin;
  check(Number.isFinite(outgoingTime) && Math.abs(outgoingTime - sourceTime(video, store.time, soundVideo.duration)) < 0.115,
    'Outgoing video audio did not follow the playhead before its cut');
  const warmDeadline = 6.7;
  await until(() => store.time >= warmDeadline || player.preview.get(photo.id)?.frame,
    'The playhead did not reach the two-video dissolve');
  check(store.time < warmDeadline && player.preview.get(photo.id)?.frame, 'Incoming video was not decoded ahead of the dissolve');
  await until(() => store.time > 7.095, 'Two-video dissolve did not reach the sound cut');
  const outgoing = player.els.get(video.id);
  check(outgoing && !outgoing.playhead && outgoing.gain.gain.value < 0.05, 'Outgoing audio leaked past the cut');
  await until(() => store.time > 7.35, 'Did not finish the two-video dissolve');
  player.pause();
  const crossfade = measured.filter(({ time }) => time > 6.7 && time < 7.3);
  check(crossfade.length >= 8 && crossfade.every(({ picture }) => picture.length === 2) && allReady(crossfade),
    'The video-to-video dissolve lost or delayed a layer');
  log(`Video-to-video dissolve: ${crossfade.length} composite frames, outgoing audio stopped at the cut`);
  check(await window.native.readText(path) === original, 'The saved project was modified');
  log(failures.length ? `FAILED ${failures.length}` : 'ALL OK mixed-media cold Play, scrubbing, dissolve and hard cut');
  await window.native.selftestDone(failures.length ? 1 : 0);
} catch (error) {
  log('FAILED', error.message, error.stack);
  await window.native.selftestDone(1);
}
