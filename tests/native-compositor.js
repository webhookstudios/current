// Run tests/make-media.sh first, then current --selftest=tests/native-compositor.js.
// Requires a physical GPU. Outputs and profile data are for comparison across desktop platforms.
const base = new URL('../src/js/', import.meta.url).href;
const media = decodeURIComponent(new URL('./media/', import.meta.url).pathname)
  .replace(/^\/([A-Za-z]:\/)/, '$1');
const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
const log = (...args) => console.log('[test]', ...args);
let status = 0;
try {
  await import(base + 'app.js');
  const S = await import(base + 'state.js');
  const { store } = S;
  const A = await import(base + 'actions.js');
  const { run } = await import(base + 'ui/export.js');
  for (let i = 0; i < 100 && !A.app.player; i++) await wait(250);
  if (!A.app.player) throw new Error('Editor unavailable: ' + document.body.innerText.slice(-500));
  document.querySelector('.start button.primary')?.click();
  const { player, compositor } = A.app;
  if (!await window.native.exportGpuReady()) throw new Error('A physical GPU is required for this test');
  const video = (id, name, width, height, duration) => ({
    id, name, type:'video', width,height,duration,path:media + name,hasAudio:false,
  });
  const main = video('main','test1.mp4',1920,1080,20);
  const green = video('key','green.mp4',1280,720,5);
  store.project.media.push(main, green);
  const [photo] = await A.importPaths([media + 'photo.png']);
  if (!photo) throw new Error('Could not load still fixture');
  await A.insertItem({kind:'media',id:main.id});
  const clip = store.project.clips.find(c => c.type === 'video');
  Object.assign(clip,{start:0,in:5,duration:3,muted:true});
  Object.assign(store.project,{width:1920,height:1080,fps:30});

  window.__currentNativePreview = true;
  const shown = [];
  let verifiedPixels = false;
  const present = compositor.presentNative.bind(compositor);
  compositor.presentNative = pixels => {
    const ok = present(pixels);
    if (ok) {
      shown.push({time:store.time, playing:store.playing, source:player.preview.get(clip.id)?.native?.time});
      if (!verifiedPixels) {
        const readback = compositor.readPixels();
        verifiedPixels = pixels.some((value, i) => i % 4 !== 3 && value > 30) &&
          readback.every((value, i) => value === pixels[i]);
      }
    }
    return ok;
  };
  for (const time of [1.9,0.3,1.3,0.7]) {
    const start = shown.length;
    player.seek(time);
    for (let n=0;n<120 && !shown.slice(start).some(f=>f.time===time); n++) await wait(25);
    if (!shown.slice(start).some(f=>f.time===time)) throw new Error('Native scrub missed ' + time);
  }
  if (!verifiedPixels) throw new Error('The preview framebuffer did not match Rust output');
  player.seek(0.4);
  player.play();
  await wait(1400);
  player.pause();
  const playing = shown.filter(f => f.playing);
  const distinct = new Set(playing.map(frame => frame.source)).size;
  if (distinct < 6) throw new Error('Only ' + distinct + ' distinct native frames during playback');
  log('preview',JSON.stringify({scrubPositions:4,playingPresentations:playing.length,distinctPlayingFrames:distinct}));
  clip.effects = [{id:'vhs',amount:.2}];
  const old = shown.length;
  player.seek(1.42);
  await wait(400);
  if (shown.length !== old) throw new Error('Unsupported effect presented a stale native frame');
  clip.effects = [];
  window.__currentNativePreview = false;

  const photoTrack = S.ensureTrack('video','top');
  await A.insertItem({kind:'media',id:photo.id},{trackId:photoTrack.id,time:.3});
  Object.assign(store.project.clips.find(c=>c.type==='image'), {
    duration:2.4, tIn:{id:'wipe-right',duration:.4},tOut:{id:'wipe-down',duration:.4},
    transform:{scale:.26,x:.27,y:.27,opacity:.9},
  });
  const keyTrack = S.ensureTrack('video','top');
  await A.insertItem({kind:'media',id:green.id},{trackId:keyTrack.id,time:.6});
  Object.assign(store.project.clips.find(c=>c.mediaId===green.id), {
    duration:1.8,muted:true,transform:{scale:.6,x:-.16,y:.03},
    chroma:{on:true,color:'#00c040',similarity:.2,smooth:.1,spill:.5},
    effects:[{id:'vignette',amount:.3}],
    color:{saturation:-15,temperature:20,highlights:8},
  });
  const titleTrack = S.ensureTrack('video','top');
  await A.insertItem({kind:'title',id:'basic-fade'},{trackId:titleTrack.id,time:.8});
  Object.assign(store.project.clips.find(c=>c.type==='title'),{duration:1.3});
  S.changed();
  const gpu = window.native.exportGpuFrame;
  for (const renderer of ['native','webgl','fallback']) {
    window.native.exportGpuFrame = renderer === 'webgl' ? null : gpu;
    if (renderer === 'fallback') {
      const track = S.ensureTrack('video', 'top');
      await A.insertItem({kind:'effect',id:'vhs'},{trackId:track.id,time:1.25});
      const adjustment = store.project.clips.find(c => c.type === 'adjust');
      adjustment.duration = 0.5;
    }
    let profile = null;
    const started = performance.now();
    await run({path:media+'compositor-check-'+renderer+'.mp4',format:'mp4',width:1920,height:1080,fps:60,
      quality:'medium',onProfile:stats=>profile=stats});
    if (!document.body.innerText.includes('Export complete')) throw new Error(document.body.innerText.slice(-800));
    const expected = { native:180, webgl:0, fallback:150 }[renderer];
    if (profile.nativeFrames !== expected || profile.nativeFrames + profile.webglFrames !== 180) throw new Error(renderer+' route counts '+JSON.stringify(profile));
    log(renderer,JSON.stringify({...profile, elapsedMs:performance.now()-started}));
    document.querySelector('.modal button.primary')?.click();
  }
  log('ALL OK');
} catch(e) {
  status=1;
  log('FAILED',String(e),e.stack||'');
}
await window.native.selftestDone(status);
