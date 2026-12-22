import { editorReady } from '../src/js/app.js';
import { loadPeaks } from '../src/js/engine/media.js';
try {
  await editorReady;
  const path = decodeURIComponent(new URL('./media/test1.mp4',import.meta.url).pathname).replace(/^\/([A-Za-z]:\/)/, '$1');
  const m = {type:'video',duration:3600};
  const read = window.native.readBinary;
  let reads = 0;
  window.native.readBinary = (...args) => {
    if (args[0]===path) reads++;
    return read(...args);
  };
  const [a,b] = await Promise.all([loadPeaks(path,m),loadPeaks(path,m)]);
  if (reads || !a || a!==b || !m.hasAudio || a.length<1000 || a.length>1100 || !a.some(v=>v>0))
    throw Error('unexpected waveform '+a?.length+' reads '+reads);
  const missing = {duration:3600};
  if (await loadPeaks(path+'.missing', missing) || missing.hasAudio===false) throw Error('decode error changed clip');
  console.log('[test] ALL OK', a.length);
  await window.native.selftestDone(0);
} catch(e) { console.error('[test] FAILED',String(e),e.stack); await window.native.selftestDone(1); }
