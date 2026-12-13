// macOS: Current › Settings… (⌘,). System menus can only hold plain items, so the shared theme picker
// that sits at the top of the View menu on Linux opens here instead.
import { h } from '../util.js';
import { modal } from './widgets.js';
import { themeMenuItem } from './theme.js';

export function openSettings() {
  modal({ title: 'Settings', width: '520px',
    body: h('div.settings', h('div.hint', { style: { marginBottom: '12px' } }, 'Colors the header, side rails and accent. The places you work stay dark. Remembered on this computer.'), h('div.menu-el.settings-picker', themeMenuItem().el)),
    actions: [{ label: 'Done', primary: true, run: (close) => close() }] });
}
