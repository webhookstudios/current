// The Sedge theme picker (shared with every webhookstudios app, sedge-design/web/themes.js) mapped onto
// Current. The places you work (library, preview, inspector, timeline, dialogs) always stay a dark
// neutral grey; a theme colours the header, the side rails and the start screen's side panel, and its
// accent becomes Current's accent. A light theme gives a light header and rails over the dark workspace.
import { LocalStore, THEMES, palette, clean, mix, luma, swatch, themePicker } from '../../css/sedge/themes.js';
import { h } from '../util.js';
import { toast } from './widgets.js';

export const themeStore = new LocalStore('current.theme');
const getLook = () => clean({ theme: themeStore.get('theme'), scheme: themeStore.get('scheme'), accent: themeStore.get('accent') });
let shared = null, revision = 0, writes = Promise.resolve();
const syncControls = new Set();

function updateControls() {
  for (const sync of syncControls) sync();
}

async function pollTheme(init) {
  const before = revision;
  await writes;
  try {
    const state = await window.native.themeState(init);
    if (before !== revision) return;
    shared = state;
    if (state.follow && state.shared) themeStore.replace(state.shared);
    updateControls();
  } catch (error) {
    console.warn('Could not read shared appearance settings:', error);
  }
}

function saveTheme(enabled) {
  const look = getLook();
  revision++;
  if (enabled !== undefined) {
    shared = { ...shared, follow: enabled };
    updateControls();
  }
  writes = writes.then(() => window.native.saveTheme(look, enabled)).catch(error => {
    toast('Could not update shared appearance settings: ' + error, 'err');
  });
}

const pickerStore = {
  get: key => themeStore.get(key),
  onChanged: fn => themeStore.onChanged(fn),
  set(key, value) {
    if (themeStore.get(key) === value) return;
    themeStore.set(key, value);
    if (shared?.follow) saveTheme();
  },
};

const VARS = ['--chrome', '--chrome-line', '--chrome-fg', '--chrome-fg2', '--chrome-hover', '--chrome-btn',
  '--chrome-accent', '--chrome-accent-rgb', '--chrome-accent-fill', '--chrome-accent-ink', '--chrome-accent-hover',
  '--accent', '--accent-rgb', '--accent2', '--accent-hi', '--accent-hi2', '--accent-ink', '--focus'];
const rgbOf = (c) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16)).join(', ');

// An accent that reads well on the dark work areas: lighter until it is bright enough.
function brightAccent(c) {
  let a = c;
  for (let i = 0; i < 8 && luma(a) < 0.5; i++) a = mix(a, '#ffffff', 0.12);
  return a;
}

/** The CSS variables for a theme choice: {vars, light} (vars is null for Current's own look). */
export function currentColors(state, systemDark) {
  const s = clean(state);
  const [pal, dark] = palette(s, systemDark);
  if (s.theme === 'sedge' && dark && !s.accent) return { vars: null, light: false }; // app.css as it is
  const v = {};
  const a = brightAccent(s.accent || (s.theme === 'sedge' ? '#4fb3a5' : pal.accent_bg));
  Object.assign(v, {
    '--accent': a, '--accent-rgb': rgbOf(a), '--accent2': mix(a, '#101112', 0.34),
    '--accent-hi': mix(a, '#ffffff', 0.1), '--accent-hi2': mix(a, '#ffffff', 0.2),
    '--accent-ink': mix(a, '#000000', 0.86), '--focus': `rgba(${rgbOf(a)}, 0.55)`,
  });
  if (dark) {
    const chrome = pal.window_bg;
    Object.assign(v, { '--chrome': chrome, '--chrome-line': mix(chrome, pal.line, 0.55) });
  } else {
    const chrome = pal.headerbar_bg;
    const accent = s.accent ? mix(s.accent, '#000000', 0.12) : pal.accent;
    Object.assign(v, {
      '--chrome': chrome, '--chrome-line': pal.line, '--chrome-fg': pal.window_fg, '--chrome-fg2': pal.muted,
      '--chrome-hover': mix(chrome, pal.window_fg, 0.08), '--chrome-btn': mix(chrome, '#ffffff', 0.55),
      '--chrome-accent': accent, '--chrome-accent-rgb': rgbOf(accent),
      '--chrome-accent-fill': pal.accent_bg, '--chrome-accent-ink': pal.accent_fg,
      '--chrome-accent-hover': mix(pal.accent_bg, luma(pal.accent_fg) > .5 ? '#000000' : '#ffffff', .12),
    });
  }
  return { vars: v, light: !dark };
}

function apply(root = document.documentElement) {
  const state = getLook();
  const { vars, light } = currentColors(state, matchMedia('(prefers-color-scheme: dark)').matches);
  for (const k of VARS) root.style.removeProperty(k);
  for (const [k, val] of Object.entries(vars || {})) root.style.setProperty(k, val);
  root.dataset.chrome = light ? 'light' : 'dark';
  root.dataset.theme = state.theme;
  root.style.colorScheme = 'dark'; // the work areas, and so their form controls, are always dark
}

/** Keeps Current in the chosen theme. Call once, before the first paint. */
export async function startTheme() {
  apply();
  matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => apply());
  themeStore.onChanged(() => apply());
  if (!window.native.themeState) return;
  let existing = false;
  try { existing = localStorage.getItem('current.theme') !== null; } catch { /* localStorage can be disabled */ }
  await pollTheme({ look: getLook(), existing });
  async function refresh() {
    await pollTheme(shared ? undefined : { look: getLook(), existing });
    setTimeout(refresh, 1000);
  }
  setTimeout(refresh, 1000);
}

function appearancePicker(onTheme) {
  const picker = themePicker(pickerStore);
  const scheme = picker.querySelector('.sedge-scheme');
  const fixed = h('div.theme-fixed');
  scheme.after(fixed);
  const detail = h('span.theme-follow-detail');
  const toggle = h('input', { type: 'checkbox', role: 'switch', 'aria-label': 'Apply to all apps', onchange: (e) => saveTheme(e.target.checked) });
  const manage = h('button.theme-grove', { type: 'button', onclick: async () => {
    try { await window.native.openThemeGrove(); }
    catch (error) { toast('Could not open Grove: ' + error, 'err'); }
  } }, 'Manage in Grove');
  const follow = h('div.theme-follow', h('label.theme-follow-toggle', 'Apply to all apps', toggle),
    h('div.theme-follow-meta', detail, manage));
  const refresh = () => {
    const state = getLook();
    const theme = THEMES[state.theme];
    const fixedScheme = theme.dark !== null;
    scheme.hidden = fixedScheme;
    fixed.hidden = !fixedScheme;
    fixed.textContent = `${theme.label} is a ${theme.dark ? 'dark' : 'light'} theme`;
    follow.hidden = !window.native.themeState;
    toggle.disabled = !shared;
    toggle.checked = !!shared?.follow;
    manage.hidden = !shared?.grove;
    detail.textContent = !shared ? 'Shared appearance is unavailable'
      : !shared.follow ? 'Only Current uses this look'
      : shared.following > 1 ? `${shared.following} apps follow` : 'Apps you install later use it too';
    onTheme?.(theme, state);
  };
  themeStore.onChanged(refresh);
  syncControls.add(refresh);
  refresh();
  return h('div.current-theme', picker, follow);
}

let themeMenu;
export function themeMenuItem() {
  if (!themeMenu) {
    const label = h('span');
    const sample = h('span.theme-sample', { 'aria-hidden': 'true' });
    const picker = appearancePicker((theme, state) => {
      label.textContent = `Themes · ${theme.label}`;
      const [background, accent] = swatch(state.theme);
      sample.style.background = `linear-gradient(135deg, ${background} 50%, ${state.accent || accent} 50%)`;
    });
    themeMenu = h('details.current-theme-menu', h('summary', label, sample), picker);
  }
  return { el: themeMenu };
}

let settingsPicker;
export function themeSettings() {
  return settingsPicker ??= appearancePicker();
}
