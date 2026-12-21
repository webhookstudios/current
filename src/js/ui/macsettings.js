// macOS: Current › Settings… (⌘,). System menus can only hold plain items, so the shared theme picker
// that sits at the top of the View menu on Linux opens here instead.
import { h } from '../util.js';
import { modal } from './widgets.js';
import { themeSettings } from './theme.js';

export function openSettings() {
  if (document.querySelector('.settings-picker')) return;
  modal({ title: 'Settings', width: '520px',
    body: h('div.settings', h('div.hint', { style: { marginBottom: '12px' } }, 'Choose colors for the header, side rails, and accent.'), h('div.menu-el.settings-picker', themeSettings())),
    actions: [{ label: 'Done', primary: true, run: (close) => close() }] });
}
