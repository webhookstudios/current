// Real editor exports of a portrait timeline and a longer edit. See check-export-projects.py.
import { editorReady } from '../src/js/app.js';
import { changed, cloneClip, makeClip, store } from '../src/js/state.js';
import { run } from '../src/js/ui/export.js';

const path = (name) => decodeURIComponent(new URL('out/' + name, import.meta.url).pathname).replace(/^\/([A-Za-z]:\/)/, '$1');
const projectPath = path('relinked-project.splice');
const cases = [
  { name: 'portrait', width: 432, height: 768, fps: 60 },
  { name: 'long', width: 640, height: 360, fps: 30 },
];
const check = (ok, label) => { if (!ok) throw new Error(label); };
async function until(test) {
  const deadline = performance.now() + 10000;
  while (!test() && performance.now() < deadline) await new Promise((r) => setTimeout(r, 30));
  check(test(), 'Could not open the recovered project');
}

async function exportCase(settings, original) {
  const p = JSON.parse(original);
  const video = p.clips.find((c) => c.type === 'video');
  const photo = p.clips.find((c) => c.type === 'image');
  const music = p.clips.find((c) => c.type === 'audio');
  const trackId = video.trackId;
  const add = (type, name, start, duration, opts = {}) => {
    const clip = makeClip(type, { name, start, duration, trackId, ...opts });
    p.clips.push(clip);
    return clip;
  };
  const clock = (name, width, height) => {
    const asset = { id: name, name, path: path(name + '.mp4'), width, height, type: 'video', duration: 2, hasAudio: true };
    p.media.push(asset);
    return asset.id;
  };
  const mark = (mediaId, start, duration = 2, at = 0) => add('video', 'Sync marker', start, duration, { mediaId, in: at });
  const insert = (source, start, duration, transition) => {
    const c = cloneClip(source);
    Object.assign(c, { start, duration, tIn: transition || null });
    p.clips.push(c);
  };
  music.volume = 0.14;
  Object.assign(p, { width: settings.width, height: settings.height, fps: settings.fps });
  if (settings.name === 'portrait') {
    // Fill the portrait with the real source while keeping the intro and its cropped photo.
    for (const clip of [video, photo]) {
      const media = p.media.find((m) => m.id === clip.mediaId);
      const aspectRatio = (media.width / media.height) / (p.width / p.height);
      clip.transform.scale = Math.max(aspectRatio, 1 / aspectRatio);
    }
    const marker = clock('clock-portrait', 180, 320);
    mark(marker, 9);
    const hold = mark(marker, 11, 2, 1.2);
    hold.speed = 0.0001;
    hold.muted = true;
    // A sliver of a final shot must still render at the last sample.
    add('background', 'Last frame', 13, 0.006, { template: 'bg-white' });
  } else {
    const marker = clock('clock-landscape', 320, 180);
    const delayed = clock('clock-delayed', 320, 180);
    mark(marker, 9);
    for (const start of [11, 15, 19, 23]) {
      insert(video, start, 2, { id: 'dissolve', duration: 0.3 });
      insert(photo, start + 2, 2);
    }
    mark(delayed, 27, 1.6, 0.2);
    for (const start of [28.6, 32.6, 36.6, 40.6, 44.6]) {
      insert(video, start, 2, { id: 'dissolve', duration: 0.3 });
      insert(photo, start + 2, 2);
    }
    mark(marker, 48.6);
    add('background', 'Last frame', 50.6, 0.012, { template: 'bg-white' });
    music.duration = 48.5;
  }
  store.project = p;
  changed('load');
  let profile;
  await run({ ...settings, path: path('audit-' + settings.name + '.mp4'), format: 'mp4', quality: 'medium',
    onProfile: (value) => { profile = value; } });
  const dialog = [...document.querySelectorAll('.modal')].at(-1);
  const result = dialog?.textContent || '';
  dialog?.querySelector('button.primary')?.click();
  check(result.includes('Export complete'), result || 'Export did not finish');
  console.log('[test]', settings.name, 'export completed', JSON.stringify(profile));
}

if (!(await window.native.exists(projectPath)) || !(await window.native.exists(path('clock-delayed.mp4')))) {
  console.log('[test] SKIPPED requires relinked-project.splice and the generated clock media');
  await window.native.selftestDone(0);
} else {
  let errors = 0;
  try {
    await editorReady;
    window.native.openProjectDialog = async () => projectPath;
    [...document.querySelectorAll('.start button')].find((b) => b.textContent.trim() === 'Open Project').click();
    await until(() => store.path === projectPath && !document.querySelector('.start'));
    const original = await window.native.readText(projectPath);
    for (const settings of cases) {
      try { await exportCase(settings, original); }
      catch (error) { errors++; console.log('[test] FAILED', settings.name, error.message); }
    }
    check(await window.native.readText(projectPath) === original, 'The source project changed');
  } catch (error) { errors++; console.log('[test] FAILED', error.message, error.stack); }
  if (!errors) console.log('[test] ALL OK portrait and long file exports');
  await window.native.selftestDone(errors ? 1 : 0);
}
