// The Assistant on ChatGPT, Gemini, Kimi and Other (the common chat-completions API): the service list in
// the settings menu, a key for each service (kept apart), "Other" with its own address and model, a request
// that calls a tool, and what is sent. Needs the stand-in for the API:
//   python3 tests/fake-ollama.py 11999 tests/out/ollama-chats.json &
//   CURRENT_FAKE_CLAUDE=1 CURRENT_ASSISTANT_SOCKET=tests/out/assistant.sock npx electron . --selftest=tests/services.js
const base = new URL('../src/js/', import.meta.url).href;
const CHATS = decodeURIComponent(new URL('./out/ollama-chats.json', import.meta.url).pathname);
const log = (...a) => console.log('[test]', ...a);
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
let bad = 0;
const check = (ok, msg) => { if (!ok) bad++; log(ok ? 'ok  ' : 'FAIL', msg); };
const until = async (f, ms = 8000) => { const t0 = Date.now(); while (!f() && Date.now() - t0 < ms) await wait(50); return f(); };
const $ = (s) => document.querySelector(s);
const $$ = (s) => [...document.querySelectorAll(s)];
const menu = () => $$('.dropdown .item').map((i) => i.textContent);
const openMenu = async () => { $$('.ibtn.sm').find((b) => b.dataset.tip === 'Assistant settings').click(); await wait(200); };
const choose = async (label) => { $$('.dropdown .item').find((i) => i.textContent.startsWith(label)).click(); await wait(500); };

try {
  document.querySelector('.start button.primary')?.click();
  await wait(400);
  try { localStorage.removeItem('current.assistant'); } catch { /* fine */ }
  const P = await import(base + 'ui/panel.js');
  for (const s of ['claude', 'openai', 'gemini', 'kimi', 'other']) await window.native.assistantRemoveKey(s);

  $('.ap-toggle').click(); await wait(400);
  await openMenu();
  const items = menu();
  check(['Claude', 'ChatGPT', 'Gemini', 'Kimi', 'Other'].every((n) => items.some((i) => i.startsWith(n))) && items.some((i) => /Local model/.test(i)), `the settings menu lists the services (${items.slice(0, 6).join(', ')})`);

  // ChatGPT: its own key card, and a key that is refused or accepted
  await choose('ChatGPT');
  check(/ChatGPT API key/.test($('.ap-card b').textContent) && $('.ap-card input[type=password]').placeholder === 'API key' && /OpenAI/.test($('.ap-card').textContent) && /platform\.openai\.com/.test($('.ap-card').textContent), 'ChatGPT asks for its own key, made at OpenAI');
  $('.ap-card input[type=password]').value = 'bad-key-0123456789'; $('.ap-card .btn.primary').click(); await wait(600);
  check(/didn’t accept this API key/.test($('.ap-card .hint').textContent), 'a key the service refuses is not saved');
  $('.ap-card input[type=password]').value = 'sk-test-0123456789ab'; $('.ap-card .btn.primary').click();
  await until(() => /Before you start/.test($('.ap-card')?.textContent || ''));
  check(/OpenAI what you ask/.test($('.ap-card').textContent) && (await window.native.assistantKeyStatus('openai')).hasKey && !(await window.native.assistantKeyStatus('claude')).hasKey && !(await window.native.assistantKeyStatus('gemini')).hasKey, 'a good key is saved for ChatGPT only, and the note names OpenAI');
  $$('.ap-card .btn.primary').find((b) => /Got it/.test(b.textContent)).click(); await wait(300);
  check(!!$('.ap-empty') && $('.ap-by').textContent === 'Uses ChatGPT' && /Ask ChatGPT/.test($('.ap-input').placeholder), 'the panel is ready, and says it uses ChatGPT');
  await openMenu();
  check(menu().some((m) => m.startsWith('Model: GPT-5.5')) && menu().some((m) => /GPT-6\.2 Sol/.test(m)), 'ChatGPT lists its models');
  document.body.click();

  // Gemini and Kimi each ask for their own key
  await openMenu(); await choose('Gemini');
  check(/Gemini API key/.test($('.ap-card b').textContent) && /aistudio\.google\.com/.test($('.ap-card').textContent), 'Gemini asks for its own key, made at Google');
  await openMenu(); await choose('Kimi');
  check(/Kimi API key/.test($('.ap-card b').textContent) && /moonshot/.test($('.ap-card').textContent), 'Kimi asks for its own key, made at Moonshot AI');

  // Other: an address, a model and a key (here the stand-in server)
  await openMenu(); await choose('Other');
  check(/any service/.test($('.ap-card b').textContent) && $$('.ap-card input[type=text]').length === 2, 'Other asks for an address and a model name too');
  const [addr, mod] = $$('.ap-card input[type=text]');
  addr.value = 'http://127.0.0.1:11999/v1/'; addr.dispatchEvent(new Event('input')); mod.value = 'test-model'; mod.dispatchEvent(new Event('input'));
  $('.ap-card input[type=password]').value = 'other-key-0123456789'; $('.ap-card .btn.primary').click();
  await until(() => /Before you start/.test($('.ap-card')?.textContent || ''));
  check(/127\.0\.0\.1:11999 what you ask/.test($('.ap-card').textContent), 'the key is checked at that address, and the note names it');
  $$('.ap-card .btn.primary').find((b) => /Got it/.test(b.textContent)).click(); await wait(300);
  await P.sendToClaude('What is in my project?');
  await until(() => !!$('.ap-foot'), 15000);
  const steps = $$('.ap-step').map((s) => s.textContent);
  check(steps.length === 1 && /Reading the timeline/.test(steps[0]) && /The project is empty/.test($$('.ap-claude').at(-1)?.textContent || ''), `the model's tool call is a step and its answer is shown (${steps.join(' | ')})`);
  check(/tokens/.test($('.ap-foot').textContent) && !/\$/.test($('.ap-foot').textContent), `the footer counts tokens without a price (${$('.ap-foot').textContent})`);
  const chats = JSON.parse(await window.native.readText(CHATS).catch(() => '[]')).filter((c) => c.path === '/v1/chat/completions');
  const c0 = chats[0] || {};
  check(c0.model === 'test-model' && c0.auth === 'Bearer other-key-0123456789' && (c0.tools || []).length > 20 && c0.tools[0].type === 'function', 'the request carries the model, the key and the tools in the common format');
  check(chats.length === 2 && chats[1].messages.some((m) => m.role === 'tool' && m.tool_call_id === 'call_9') && chats[1].messages.some((m) => m.role === 'assistant' && m.tool_calls?.[0]?.id === 'call_9'), 'the tool result goes back with the same call id');

  // switching back and forth keeps each key
  await openMenu(); await choose('ChatGPT');
  check(!!$('.ap-empty, .ap-log') && (await window.native.assistantKeyStatus('openai')).hasKey && (await window.native.assistantKeyStatus('other')).hasKey, 'each service keeps its own key when you switch');
} catch (e) { bad++; log('FAIL error', e.stack || e.message); }
log(bad ? `${bad} FAILED` : 'ALL OK');
await window.native.selftestDone(bad ? 1 : 0);
