// The Assistant on a model on this computer (Ollama): switching to "Local model", downloading one in
// the download window (progress, Downloaded), choosing it, the privacy note, a request that calls a
// tool (the model's reply and step shown, no cost), what is sent to the runner, and Remove.
// Needs the stand-in for Ollama's API:
//   python3 tests/fake-ollama.py 11999 tests/out/ollama-chats.json &
//   CURRENT_OLLAMA=http://127.0.0.1:11999 CURRENT_ASSISTANT_SOCKET=tests/out/assistant.sock \
//   npx electron . --selftest=tests/local-models.js
const base = new URL('../src/js/', import.meta.url).href;
const log = (...a) => console.log('[test]', ...a);
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
let bad = 0;
const check = (ok, msg) => { if (!ok) bad++; log(ok ? 'ok  ' : 'FAIL', msg); };
const until = async (f, ms = 8000) => { const t0 = Date.now(); while (!f() && Date.now() - t0 < ms) await wait(50); return f(); };
const $ = (s) => document.querySelector(s);
const $$ = (s) => [...document.querySelectorAll(s)];
const CHATS = decodeURIComponent(new URL('./out/ollama-chats.json', import.meta.url).pathname);

try {
  document.querySelector('.start button.primary')?.click();
  await wait(400);
  try { localStorage.removeItem('current.assistant'); } catch { /* fine */ }
  const P = await import(base + 'ui/panel.js');
  await window.native.assistantRemoveKey();

  // 1. the key card offers a model on this computer
  $('.ap-toggle').click(); await wait(300);
  check(!!$('.ap-card input[type=password]') && $$('.ap-card a').some((a) => /Use a model on this computer/.test(a.textContent)), 'the key card offers a model on this computer');
  $$('.ap-card a').find((a) => /Use a model on this computer/.test(a.textContent)).click();
  await until(() => /No models yet/.test($('.ap-card')?.textContent || ''));
  check(/Local model/.test($('.ap-card').textContent) && /No models yet/.test($('.ap-card').textContent) && $('.ap-by').textContent === 'Runs on this computer', 'Local model: no models yet, and the header says it runs on this computer');

  // 2. the download window
  $$('.ap-card .btn').find((b) => /Download a model/.test(b.textContent)).click();
  await until(() => $$('.lm-offer').length === 3);
  const offers = $$('.lm-offer').map((o) => o.textContent);
  check(offers.length === 3 && /Qwen 3\.5 · 4B/.test(offers[0]) && /8 GB memory/.test(offers[0]) && /Qwen 3 · 14B/.test(offers[2]) && /Can edit your video/.test(offers[1]), `three models are offered with their memory (${offers.length})`);
  $$('.lm-offer')[0].querySelector('.btn.primary').click();
  await until(() => /Downloading/.test($$('.lm-offer')[0].textContent));
  check(!!$$('.lm-offer')[0].querySelector('.progress') && /Downloading/.test($$('.lm-offer')[0].textContent), 'a download shows its progress');
  await until(() => /Downloaded/.test($$('.lm-offer')[0].textContent), 15000);
  check(/Downloaded/.test($$('.lm-offer')[0].textContent) && !!$$('.lm-offer')[0].querySelector('.lm-chip') && /Remove/.test($$('.lm-offer')[0].textContent), 'it ends as Downloaded, with the gold chip and a Remove button');
  $$('.modal-f .btn').find((b) => /Done/.test(b.textContent)).click();
  await until(() => !!$('.lm-row'));

  // 3. choose it, the note, then a request
  check($$('.lm-row').length === 1 && /Qwen 3\.5 · 4B/.test($('.lm-row').textContent) && !!$('.lm-row .lm-chip'), 'the downloaded model is listed with the chip');
  $('.lm-row').click();
  await until(() => /Before you start/.test($('.ap-card')?.textContent || ''));
  check(/nothing is sent to Claude/.test($('.ap-card').textContent), 'the note says it stays on this computer');
  $$('.ap-card .btn.primary').find((b) => /Got it/.test(b.textContent)).click(); await wait(300);
  check(!!$('.ap-empty') && !$('.ap-compose').classList.contains('hidden'), 'the conversation opens');
  await P.sendToClaude('What is in my project?');
  await until(() => !!$('.ap-foot'), 15000);
  const steps = $$('.ap-step').map((s) => s.textContent);
  check(steps.length === 1 && /Reading the timeline/.test(steps[0]), `the model's tool call is listed as a step (${steps.join(' | ')})`);
  check(/The project is empty/.test($$('.ap-claude').at(-1)?.textContent || ''), 'and its answer is shown');
  check(/tokens, on this computer/.test($('.ap-foot')?.textContent || '') && !/\$/.test($('.ap-foot').textContent), `what it used says "on this computer", no price (${$('.ap-foot')?.textContent})`);

  // 4. what was sent to the runner
  const chats = JSON.parse(await window.native.readText(CHATS).catch(() => '[]')).filter((c) => !c.path); // the runner's own chat, not the common API's
  const c0 = chats[0] || {};
  check(c0.model === 'qwen3.5:4b' && c0.think === false && c0.options?.num_ctx === 20480 && c0.stream === false, 'the request goes to the chosen model with thinking off and a large room');
  check((c0.tools || []).length > 20 && !(c0.tools || []).some((t) => /view_frame|view_media/.test(t.function.name)) && /small model running on the person/.test(c0.messages?.[0]?.content || ''), `its tools are the editing tools, without the picture ones (${(c0.tools || []).length})`);
  check(chats.length === 2 && chats[1].messages.some((m) => m.role === 'tool' && m.tool_name === 'get_project'), 'the tool result goes back to the model');

  // 5. remove it
  $$('.ibtn.sm').find((b) => b.dataset.tip === 'Assistant settings').click(); await wait(200);
  check($$('.dropdown .item').some((i) => /Local model/.test(i.textContent)) && $$('.dropdown .item').some((i) => /Download a model/.test(i.textContent)), 'the settings menu switches service and opens the download window');
  $$('.dropdown .item').find((i) => /Download a model/.test(i.textContent)).click();
  await until(() => $$('.lm-offer').length === 3);
  $$('.lm-offer')[0].querySelector('.btn').click();
  await until(() => !/Downloaded/.test($$('.lm-offer')[0].textContent));
  check(!/Downloaded/.test($$('.lm-offer')[0].textContent) && /Download/.test($$('.lm-offer')[0].textContent), 'Remove takes the model off the computer');
  $$('.modal-f .btn').find((b) => /Done/.test(b.textContent)).click();
  await wait(400);
  check(!!$('.ap-card') && /No models yet/.test($('.ap-card').textContent), 'with no model left the panel asks for one again');
} catch (e) { bad++; log('FAIL error', e.stack || e.message); }
log(bad ? `${bad} FAILED` : 'ALL OK');
await window.native.selftestDone(bad ? 1 : 0);
