// The theme picker (the shared Sedge one) at the top of the View menu: themes colour the header, the side
// rails and the start screen's side panel, and set the accent; the work areas stay dark neutral grey.
//   npx electron . --selftest=tests/themes.js
// (add --ozone-platform=headless to run it without a window on screen)
const base = new URL('../src/js/', import.meta.url).href;
const OUT = decodeURIComponent(new URL('./out/', import.meta.url).pathname);
const log = (...a) => console.log('[test]', ...a);
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
let bad = 0;
const check = (ok, msg) => { if (!ok) bad++; log(ok ? 'ok  ' : 'FAIL', msg); };
const $ = (s) => document.querySelector(s);
const $$ = (s) => [...document.querySelectorAll(s)];
const css = (el, p) => getComputedStyle(el).getPropertyValue(p).trim();
const hex = (c) => {
  // macOS draws the header and rails as frosted glass: the chrome colour at part opacity, reported as color(srgb r g b / a)
  const f = c.match(/^color\(srgb ([\d.]+) ([\d.]+) ([\d.]+)/);
  if (f) return '#' + f.slice(1, 4).map((x) => Math.round(+x * 255).toString(16).padStart(2, '0')).join('');
  const m = c.match(/\d+(\.\d+)?/g); return m ? '#' + m.slice(0, 3).map((x) => (+x).toString(16).padStart(2, '0')).join('') : c;
};
const shot = (n) => { document.getAnimations().filter((x) => x.effect?.getComputedTiming().iterations !== Infinity).forEach((x) => x.finish()); return window.native.selftestCapture(OUT + n + '.png'); };
const before = localStorage.getItem('current.theme');

try {
  const T = await import(base + 'ui/theme.js');
  const K = await import(base + '../css/sedge/themes.js');
  const S = T.themeStore;
  const root = document.documentElement;
  const set = async (o) => { for (const [k, v] of Object.entries(o)) S.set(k, v); await wait(120); };
  await set({ theme: 'sedge', scheme: 'dark', accent: '' });
  await shot('theme-start-sedge');
  $('.start button.primary').click();
  await wait(400);
  const bar = $('.topbar'), rail = $('.lib-tabs'), panel = $('.panel'), tl = $('#timeline');
  const work = () => [hex(css(panel, 'background-color')), hex(css(tl, 'background-color'))].join(' ');
  const work0 = work();

  // 1. Current's own look by default
  check(root.dataset.chrome === 'dark' && !root.style.getPropertyValue('--chrome') && hex(css(bar, 'background-color')) === '#17201c',
    `Sedge (dark) keeps Current's own look: pine header ${hex(css(bar, 'background-color'))}, no overrides`);

  // 2. the picker at the top of the View menu
  [...$$('.menu-btn')].find((b) => b.textContent === 'View').click(); await wait(200);
  const menu = $('.dropdown');
  const pick = menu?.firstElementChild?.querySelector('.sedge-theme-picker');
  check(!!pick, 'the View menu opens with the theme picker at the top');
  const dots = pick ? [...pick.querySelectorAll('.sedge-dots')[0].children] : [];
  const accents = pick ? [...pick.querySelectorAll('.sedge-dots')[1].children] : [];
  check(dots.length === Object.keys(K.THEMES).length && dots.length === 12, `${dots.length} themes`);
  check(accents.length === K.ACCENTS.length && pick.querySelectorAll('.sedge-scheme button').length === 3, `${accents.length} accents and Light / Dark / System`);
  check(menu.children[1]?.classList.contains('sep') && /Zoom in/.test(menu.children[2]?.textContent), 'then a line, then the View items');
  await shot('theme-menu-sedge');

  // 3. Ember (always dark): the header and rails turn ember, the accent follows, the work areas don't
  dots[Object.keys(K.THEMES).indexOf('ember')].click(); await wait(150);
  check(!!$('.dropdown'), 'clicking a theme keeps the menu open, to try the next one');
  const [ember] = K.palette({ theme: 'ember' });
  check(root.dataset.chrome === 'dark' && hex(css(bar, 'background-color')) === ember.window_bg.toLowerCase() && hex(css(rail, 'background-color')) === ember.window_bg.toLowerCase(),
    `Ember: header and rails ${hex(css(bar, 'background-color'))}`);
  const acc = css(root, '--accent');
  check(acc && acc !== '#4fb3a5' && K.luma(acc) >= 0.5, `Ember's accent ${acc} (bright enough for the dark work areas)`);
  check(work() === work0, `the work areas stay neutral grey (${work()})`);
  check(hex(css($('.top-right .btn.primary'), 'background-color')) !== '#4fb3a5' || /gradient/.test(css($('.top-right .btn.primary'), 'background-image')), 'Export uses the theme accent');
  await shot('theme-menu-ember');
  document.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true })); await wait(100);
  await shot('theme-editor-ember');

  // 4. Sky (always light): a light header and rails with dark text, over the dark work areas
  await set({ theme: 'sky' });
  const [sky] = K.palette({ theme: 'sky' });
  check(root.dataset.chrome === 'light' && hex(css(bar, 'background-color')) === sky.headerbar_bg.toLowerCase(), `Sky: light header ${hex(css(bar, 'background-color'))}`);
  const menuText = css($('.menu-btn'), 'color'), railText = css($('.lib-tab:not(.active)'), 'color');
  check(K.luma(hex(menuText)) < 0.45 && K.luma(hex(railText)) < 0.6, `with dark text on it (menus ${hex(menuText)}, rail ${hex(railText)})`);
  check(work() === work0 && root.style.colorScheme === 'dark', 'the work areas and their form controls stay dark');
  check(K.luma(hex(css($('.lib-tab.active'), 'color'))) < 0.5, `the active rail tab uses the darker accent (${hex(css($('.lib-tab.active'), 'color'))})`);
  await shot('theme-editor-sky');
  [...$$('.menu-btn')].find((b) => b.textContent === 'View').click(); await wait(200);
  await shot('theme-menu-sky');
  document.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true })); await wait(100);

  // 5. Light / Dark / System only for Sedge
  const scheme = () => $('.dropdown .sedge-scheme');
  [...$$('.menu-btn')].find((b) => b.textContent === 'View').click(); await wait(150);
  check(scheme()?.getAttribute('aria-disabled') === 'true', 'Light / Dark / System is greyed out for Sky');
  document.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true })); await wait(100);
  await set({ theme: 'sedge', scheme: 'light' });
  check(root.dataset.chrome === 'light', 'Sedge with Light gives the light header');
  await set({ scheme: 'dark' });
  check(root.dataset.chrome === 'dark' && !root.style.getPropertyValue('--chrome'), 'and Dark goes back to Current\'s own look');

  // 6. a custom accent
  const [red] = K.ACCENTS.find(([c, n]) => c && /red/i.test(n)) || K.ACCENTS[2];
  await set({ accent: red });
  const a2 = css(root, '--accent');
  check(root.dataset.chrome === 'dark' && a2 && a2 !== '#4fb3a5' && K.luma(a2) >= 0.5 && css(root, '--accent-rgb').split(',').length === 3, `custom accent ${red} → ${a2}, tints follow (--accent-rgb ${css(root, '--accent-rgb')})`);
  check(hex(css($('.lib-tab.active'), 'color')) === a2.toLowerCase(), 'the active rail tab takes it');
  await shot('theme-editor-accent');

  // 7. remembered
  check(JSON.parse(localStorage.getItem('current.theme')).accent === red, 'the choice is saved');
  const again = new K.LocalStore('current.theme');
  check(again.get('theme') === 'sedge' && again.get('accent') === red, 'and read back next time');

  // 8. the start screen's side panel follows too
  await set({ theme: 'sky', accent: '' });
  document.querySelector('.menu-btn')?.click(); await wait(100);
  const start = [...$$('.dropdown .item')].find((i) => /Start screen/.test(i.textContent)); start?.click(); await wait(300);
  check(hex(css($('.start-side'), 'background-color')) === sky.headerbar_bg.toLowerCase(), 'the start screen\'s side panel is light in Sky');
  await shot('theme-start-sky');
} catch (e) {
  bad++; console.error('[test] FAIL', e?.stack || e);
} finally {
  if (before == null) localStorage.removeItem('current.theme'); else localStorage.setItem('current.theme', before);
  log(bad ? `${bad} FAILED` : 'ALL PASSED');
  window.native.selftestDone(bad ? 1 : 0);
}
