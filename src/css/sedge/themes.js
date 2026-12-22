// Sedge color themes and the theme picker for web pages and Electron apps (Current).
//
//     import {LocalStore, startThemes, themePicker} from './css/sedge/themes.js';
//     const store = new LocalStore();            // or any object with get(key), set(key, value), onChanged(fn)
//     startThemes(store);                        // keeps the page in the chosen theme
//     menu.prepend(themePicker(store));          // theme, light/dark and accent, at the top of the main menu
//
// The colors land in the Sedge kit's CSS variables (--sg-window-bg and the rest, see sedge.css),
// so everything styled with the kit follows. A theme choice is three strings: theme (a key of
// THEMES), scheme ('system', 'light' or 'dark'; only the Sedge theme follows it) and accent
// ('' for the theme's own, or '#rrggbb').
//
// This file is copied in by sedge-design/sync.py. Change the kit there.
import {ACCENTS, THEMES} from './themes-data.js';

export {ACCENTS, THEMES};
export const DEFAULTS = {theme: 'sedge', scheme: 'system', accent: ''};
export const SCHEMES = [['system', 'System'], ['light', 'Light'], ['dark', 'Dark']];

const rgb = c => [1, 3, 5].map(i => parseInt(c.slice(i, i + 2), 16));
const hex = v => `#${v.map(x => Math.max(0, Math.min(255, Math.round(x))).toString(16).padStart(2, '0')).join('')}`;

export function mix(a, b, t) {
  const [x, y] = [rgb(a), rgb(b)];
  return hex(x.map((v, i) => v + (y[i] - v) * t));
}

export function luma(c) {
  const [r, g, b] = rgb(c).map(v => v / 255);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function clean(state) {
  const s = {...DEFAULTS};
  for (const k of Object.keys(DEFAULTS)) if (state && typeof state[k] === 'string') s[k] = state[k];
  if (!Object.hasOwn(THEMES, s.theme)) s.theme = 'sedge';
  if (!['system', 'light', 'dark'].includes(s.scheme)) s.scheme = 'system';
  if (s.accent && !/^#[0-9a-fA-F]{6}$/.test(s.accent)) s.accent = '';
  return s;
}

/** true or false when the choice fixes light or dark, null to follow the system. */
export function forcedDark(state) {
  const s = clean(state);
  const theme = THEMES[s.theme];
  if (theme.dark === null) return s.scheme === 'light' ? false : s.scheme === 'dark' ? true : null;
  return theme.dark;
}

/** [colors, dark] for a choice, accent applied. */
export function palette(state, systemDark = false) {
  const s = clean(state);
  const theme = THEMES[s.theme];
  const forced = forcedDark(s);
  const dark = forced === null ? systemDark : forced;
  const pal = {...(theme.dark === null ? theme[dark ? 'dark_colors' : 'light_colors'] : theme.colors)};
  if (s.accent) {
    pal.accent_bg = s.accent;
    pal.accent = dark ? mix(s.accent, '#ffffff', 0.45) : mix(s.accent, '#000000', 0.12);
    delete pal.accent_fg;
  }
  pal.accent_fg ??= luma(pal.accent_bg) > 0.55 ? '#1a1206' : '#ffffff';
  pal.badge_bg = mix(pal.accent_bg, pal.view_bg, dark ? 0.72 : 0.84);
  return [pal, dark];
}

export function swatch(themeId) {
  const [pal] = palette({theme: themeId, scheme: 'light'});
  return [pal.window_bg, pal.accent_bg];
}

// The Sedge kit's CSS variables (web/sedge.css) with the palette color each one takes.
export const WEB_VARS = [
  ['--sg-accent-bg', 'accent_bg'], ['--sg-accent', 'accent'], ['--sg-accent-fg', 'accent_fg'],
  ['--sg-window-bg', 'window_bg'], ['--sg-window-fg', 'window_fg'], ['--sg-view-bg', 'view_bg'],
  ['--sg-view-fg', 'window_fg'], ['--sg-headerbar-bg', 'headerbar_bg'], ['--sg-card-bg', 'card_bg'],
  ['--sg-dialog-bg', 'dialog_bg'], ['--sg-popover-bg', 'popover_bg'], ['--sg-muted', 'muted'],
  ['--sg-line', 'line'], ['--sg-badge-bg', 'badge_bg'],
];

/** Writes a choice's colors into the page. Returns [colors, dark]. */
export function applyTheme(state, systemDark, root = document.documentElement) {
  const [pal, dark] = palette(state, systemDark);
  for (const [v, k] of WEB_VARS) root.style.setProperty(v, pal[k]);
  root.style.colorScheme = dark ? 'dark' : 'light';
  root.dataset.sedgeTheme = clean(state).theme;
  root.dataset.sedgeDark = String(dark);
  return [pal, dark];
}

/** The theme choice in localStorage. */
export class LocalStore {
  constructor(key = 'sedge-theme') {
    this.key = key;
    this.listeners = new Set();
    try { this.s = clean(JSON.parse(localStorage.getItem(key))); } catch { this.s = {...DEFAULTS}; }
    addEventListener('storage', e => {
      if (e.key !== this.key) return;
      try { this.s = clean(JSON.parse(e.newValue)); } catch { this.s = {...DEFAULTS}; }
      for (const fn of [...this.listeners]) fn('theme');
    });
  }
  get(key) { return this.s[key]; }
  set(key, value) {
    this.replace({...this.s, [key]: value}, key);
  }
  replace(state, key = 'theme') {
    const next = clean(state);
    if (Object.keys(DEFAULTS).every(k => next[k] === this.s[k])) return;
    this.s = next;
    try { localStorage.setItem(this.key, JSON.stringify(this.s)); } catch { /* still applies until the page closes */ }
    for (const fn of [...this.listeners]) fn(key);
  }
  onChanged(fn) { this.listeners.add(fn); return () => this.listeners.delete(fn); }
}

const stateOf = store => clean(Object.fromEntries(Object.keys(DEFAULTS).map(k => [k, store.get(k)])));

/** Keeps the page in the chosen theme, following the system's light or dark when it should.
 *  Returns {palette(), stop()}. */
export function startThemes(store, root = document.documentElement) {
  const media = matchMedia('(prefers-color-scheme: dark)');
  let current = applyTheme(stateOf(store), media.matches, root);
  const refresh = () => { current = applyTheme(stateOf(store), media.matches, root); };
  media.addEventListener('change', refresh);
  const off = store.onChanged(refresh);
  return {palette: () => current[0], stop: () => { media.removeEventListener('change', refresh); off(); }};
}

const PICKER_CSS = `
.sedge-theme-picker { display: grid; gap: 6px; padding: 6px; font: inherit; }
.sedge-theme-picker .sedge-picker-label { font-size: .8em; font-weight: 700; opacity: .6; margin: 2px 4px 0; }
.sedge-theme-picker .sedge-dots { display: grid; grid-template-columns: repeat(6, 32px); gap: 4px; justify-content: center; }
.sedge-theme-picker .sedge-dot { width: 28px; height: 28px; margin: 2px; padding: 0; border: 0; border-radius: 999px; cursor: pointer;
  box-shadow: inset 0 0 0 1px rgb(128 128 128 / 45%); }
.sedge-theme-picker .sedge-dot:hover { box-shadow: inset 0 0 0 1px rgb(128 128 128 / 45%), 0 0 0 2px rgb(128 128 128 / 35%); }
.sedge-theme-picker .sedge-dot[aria-pressed="true"] { box-shadow: 0 0 0 2px var(--sg-window-bg), 0 0 0 4px var(--sg-accent-bg); }
.sedge-theme-picker .sedge-dot:focus-visible { outline: 2px solid var(--sg-accent-bg); outline-offset: 3px; }
.sedge-theme-picker .sedge-scheme { display: flex; justify-content: center; }
.sedge-theme-picker .sedge-scheme button { font: inherit; font-size: .9em; padding: 4px 12px; border: 1px solid var(--sg-line);
  background: transparent; color: inherit; cursor: pointer; }
.sedge-theme-picker .sedge-scheme button:first-child { border-radius: 8px 0 0 8px; }
.sedge-theme-picker .sedge-scheme button:last-child { border-radius: 0 8px 8px 0; }
.sedge-theme-picker .sedge-scheme button + button { border-left: 0; }
.sedge-theme-picker .sedge-scheme button[aria-pressed="true"] { background: var(--sg-badge-bg); font-weight: 700; }
.sedge-theme-picker .sedge-scheme[aria-disabled="true"] { opacity: .45; }
.sedge-theme-picker .sedge-scheme[aria-disabled="true"] button { cursor: default; }
`;

function addCss() {
  if (document.getElementById('sedge-theme-picker-css')) return;
  const style = document.createElement('style');
  style.id = 'sedge-theme-picker-css';
  style.textContent = PICKER_CSS;
  document.head.append(style);
}

function el(tag, attrs = {}, ...kids) {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === 'style') n.style.cssText = v; else n.setAttribute(k, v);
  }
  n.append(...kids);
  return n;
}

/** Theme swatches, light/dark/system, and accent colors, as one element. */
export function themePicker(store, {showScheme = true} = {}) {
  addCss();
  const root = el('div', {class: 'sedge-theme-picker', role: 'group', 'aria-label': 'Theme'});
  const themeBtns = new Map(), accentBtns = new Map(), schemeBtns = new Map();
  root.append(el('div', {class: 'sedge-picker-label'}, 'Theme'));
  const themes = el('div', {class: 'sedge-dots'});
  for (const [id, theme] of Object.entries(THEMES)) {
    const [win, accent] = swatch(id);
    const b = el('button', {type: 'button', class: 'sedge-dot', title: theme.label, 'aria-label': `${theme.label} theme`,
      style: `background: linear-gradient(135deg, ${win} 50%, ${accent} 50%)`});
    b.addEventListener('click', () => store.set('theme', id));
    themeBtns.set(id, b);
    themes.append(b);
  }
  root.append(themes);
  let scheme = null;
  if (showScheme) {
    scheme = el('div', {class: 'sedge-scheme', role: 'group', 'aria-label': 'Light or dark'});
    for (const [key, label] of SCHEMES) {
      const b = el('button', {type: 'button'}, label);
      b.addEventListener('click', () => { if (scheme.getAttribute('aria-disabled') !== 'true') store.set('scheme', key); });
      schemeBtns.set(key, b);
      scheme.append(b);
    }
    root.append(scheme);
  }
  root.append(el('div', {class: 'sedge-picker-label'}, 'Accent color'));
  const accents = el('div', {class: 'sedge-dots'});
  for (const [color, name] of ACCENTS) {
    const b = el('button', {type: 'button', class: 'sedge-dot', title: name, 'aria-label': `${name} accent`,
      style: color ? `background: ${color}` : ''});
    b.addEventListener('click', () => store.set('accent', color));
    accentBtns.set(color, b);
    accents.append(b);
  }
  root.append(accents);
  const sync = () => {
    const s = stateOf(store);
    for (const [id, b] of themeBtns) b.setAttribute('aria-pressed', String(id === s.theme));
    for (const [c, b] of accentBtns) b.setAttribute('aria-pressed', String(c === s.accent));
    const [win, accent] = swatch(s.theme);
    accentBtns.get('').style.background = `linear-gradient(135deg, ${accent} 50%, ${win} 50%)`;
    if (scheme) {
      const follows = THEMES[s.theme].dark === null;
      scheme.setAttribute('aria-disabled', String(!follows));
      scheme.title = follows ? '' : 'Pick the Sedge theme first. The other themes are always light or always dark.';
      for (const [k, b] of schemeBtns) b.setAttribute('aria-pressed', String(k === s.scheme));
    }
  };
  store.onChanged(sync);
  sync();
  return root;
}
