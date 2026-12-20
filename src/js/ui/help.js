// Render the bundled guides with DOM nodes so the in-app copy follows the repository docs.
import { h } from '../util.js';
import { modal } from './widgets.js';

const pages = {
  'quick-start': { title: 'Quick-start Guide', file: 'docs/quick-start.md' },
  'release-notes': { title: 'What’s New in Current 2.0', file: 'RELEASE-NOTES.md' },
  'film-and-vector-ink': { title: 'Film Effects and Vector Ink', file: 'docs/film-and-vector-ink.md' },
};
const root = new URL('../../../', import.meta.url);
const docUrl = (id) => new URL(pages[id].file, root);
const helpUrl = (id) => window.__CURRENT_SCHEME__
  ? new URL('/__help/' + id, document.baseURI)
  : docUrl(id);

function inline(text, page, follow) {
  const nodes = [];
  let end = 0;
  for (const match of text.matchAll(/\*\*([^*]+)\*\*|`([^`]+)`|\[([^\]]+)\]\(([^)]+)\)/g)) {
    if (match.index > end) nodes.push(text.slice(end, match.index));
    if (match[1] !== undefined) nodes.push(h('strong', match[1]));
    else if (match[2] !== undefined) nodes.push(h('code', match[2]));
    else {
      const url = new URL(match[4], docUrl(page));
      const id = Object.keys(pages).find((key) => docUrl(key).href === url.href);
      if (id) {
        nodes.push(h('a', { href: helpUrl(id).href, onclick: (e) => { e.preventDefault(); follow(id); } }, match[3]));
      } else if (url.protocol === 'https:' && window.native.openExternal) {
        nodes.push(h('a', { href: url.href, onclick: (e) => { e.preventDefault(); window.native.openExternal(url.href); } }, match[3]));
      } else nodes.push(match[3]);
    }
    end = match.index + match[0].length;
  }
  if (end < text.length) nodes.push(text.slice(end));
  return nodes;
}

const listItem = /^(?:\d+\.|-)\s+/;
const tableCell = (row) => row.trim().slice(1, -1).split('|').map((cell) => cell.trim());

function renderGuide(markdown, page, follow) {
  const lines = markdown.split(/\r?\n/);
  const rendered = [];
  const format = (text) => inline(text, page, follow);
  const block = (line) => /^#|^```|^\|/.test(line) || listItem.test(line);

  for (let i = 0; i < lines.length;) {
    const line = lines[i++].trim();
    if (!line || /^# /.test(line)) continue; // The dialog already supplies the document title.
    const heading = /^(#{2,3}) (.+)/.exec(line);
    if (heading) rendered.push(h('h' + heading[1].length, format(heading[2])));
    else if (line.startsWith('```')) {
      const code = [];
      while (i < lines.length && !lines[i].startsWith('```')) code.push(lines[i++]);
      i++;
      rendered.push(h('pre', h('code', code.join('\n'))));
    } else if (listItem.test(line)) {
      const items = [line];
      const ordered = /^\d/.test(line);
      while (i < lines.length && listItem.test(lines[i]) && /^\d/.test(lines[i]) === ordered) items.push(lines[i++]);
      rendered.push(h(ordered ? 'ol' : 'ul', items.map((item) => h('li', format(item.replace(listItem, ''))))));
    } else if (line.startsWith('|') && /^\|[ :|-]+\|$/.test(lines[i] || '')) {
      const rows = [];
      i++; // Markdown table separator.
      while (lines[i]?.startsWith('|')) rows.push(tableCell(lines[i++]));
      rendered.push(h('table',
        h('thead', h('tr', tableCell(line).map((cell) => h('th', { scope: 'col' }, format(cell))))),
        h('tbody', rows.map((row) => h('tr', row.map((cell) => h('td', format(cell))))))));
    } else {
      const paragraph = [line];
      while (lines[i]?.trim() && !block(lines[i])) paragraph.push(lines[i++].trim());
      rendered.push(h('p', format(paragraph.join(' '))));
    }
  }
  return rendered;
}

export function openHelp(id, previous) {
  const { title } = pages[id];
  const body = h('article.help-doc', h('p', { role: 'status' }, 'Opening guide…'));
  const actions = [{ label: 'Close', primary: true, run: (close) => close() }];
  if (previous) actions.unshift({ label: 'Back', run: (close) => { close(); openHelp(previous); } });
  const { el, close } = modal({ title, body, actions, width: '680px' });
  el.setAttribute('role', 'dialog');
  el.setAttribute('aria-modal', 'true');
  el.setAttribute('aria-label', title);
  const scroll = body.parentElement;
  scroll.tabIndex = 0;
  scroll.focus();
  fetch(helpUrl(id))
    .then((response) => {
      if (!response.ok) throw Error('Help is unavailable');
      return response.text();
    })
    .then((markdown) => {
      if (body.isConnected) body.replaceChildren(...renderGuide(markdown, id, (next) => { close(); openHelp(next, id); }));
    })
    .catch(() => {
      if (body.isConnected) body.replaceChildren(h('p', { role: 'status' }, 'Couldn’t open this help page.'));
    });
}
