// A real model, by hand: CURRENT_ASSISTANT_SOCKET=tests/out/a.sock current --selftest=tests/local-real.js (Ollama running with qwen3.5:4b)
const base = new URL('../src/js/', import.meta.url).href;
const M = decodeURIComponent(new URL('./media/', import.meta.url).pathname);
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
document.querySelector('.start button.primary')?.click(); await wait(400);
localStorage.setItem('current.assistant', JSON.stringify({ frames: true, seenNote: true, service: 'local', model: 'qwen3.5:4b', seenLocalNote: true }));
const A = await import(base + 'actions.js'); const st = await import(base + 'state.js'); const P = await import(base + 'ui/panel.js');
let m1; try { [m1] = await A.importPaths([M + 'test1.mp4']); } catch (e) { console.log('REAL import error', e.message); } await wait(500);
const t0 = Date.now();
await P.sendToClaude('Put the video test1.mp4 on the timeline, then add a title that says Hello at the start.');
const until = async (f, ms) => { const t = Date.now(); while (!f() && Date.now() - t < ms) await wait(300); return f(); };
await until(() => document.querySelector('.ap-foot'), 280000);
console.log('REAL secs', Math.round((Date.now() - t0) / 1000));
console.log('REAL steps', [...document.querySelectorAll('.ap-step')].map(s => s.textContent).join(' | '));
console.log('REAL reply', [...document.querySelectorAll('.ap-claude')].map(s => s.textContent).join(' / ').slice(0, 400));
console.log('REAL notes', [...document.querySelectorAll('.ap-note')].map(s => s.textContent).join(' / '));
console.log('REAL clips', st.store.project.clips.map(c => c.type + ':' + (c.name || '')).join(', '));
console.log('REAL foot', document.querySelector('.ap-foot')?.textContent);
window.native.selftestDone(0);
