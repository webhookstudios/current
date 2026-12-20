// The Sedge theme picker (shared with every webhookstudios app, sedge-design/web/themes.js) mapped onto
// Current. The places you work (library, preview, inspector, timeline, dialogs) always stay a dark
// neutral grey; a theme colours the header, the side rails and the start screen's side panel, and its
// accent becomes Current's accent. A light theme gives a light header and rails over the dark workspace.
import { LocalStore, palette, clean, mix, luma, themePicker } from '../../css/sedge/themes.js';

export const themeStore = new LocalStore('current.theme');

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
  const state = { theme: themeStore.get('theme'), scheme: themeStore.get('scheme'), accent: themeStore.get('accent') };
  const { vars, light } = currentColors(state, matchMedia('(prefers-color-scheme: dark)').matches);
  for (const k of VARS) root.style.removeProperty(k);
  for (const [k, val] of Object.entries(vars || {})) root.style.setProperty(k, val);
  root.dataset.chrome = light ? 'light' : 'dark';
  root.dataset.theme = clean(state).theme;
  root.style.colorScheme = 'dark'; // the work areas, and so their form controls, are always dark
}

/** Keeps Current in the chosen theme. Call once, before the first paint. */
export function startTheme() {
  apply();
  matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => apply());
  themeStore.onChanged(() => apply());
}

/** The picker, for the top of the View menu. */
export const themeMenuItem = () => ({ el: themePicker(themeStore) });
