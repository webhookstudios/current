import { app, relinkMedia } from '../actions.js';
import { clearMediaCache, warm } from '../engine/media.js';
import { store } from '../state.js';
import { h } from '../util.js';
import { modal, toast } from './widgets.js';

export async function findMissingMedia() {
  const project = store.project;
  const entries = await Promise.all(project.media.map(async media => {
    const path = media.path;
    return { media, path, missing: !(await window.native.exists(path)) };
  }));
  if (store.project !== project) return false;
  for (const { media, path, missing } of entries) {
    if (!project.media.includes(media) || media.path !== path) continue;
    const returned = media.missing && !missing;
    media.missing = missing;
    if (missing) clearMediaCache(media.id);
    else if (returned) warm(media);
  }
  app.player.requestRender();
  store.emit('media');
  return true;
}

function folderOf(path) {
  const lastSlash = Math.max(path.lastIndexOf('/'),path.lastIndexOf('\\'));
  return path.slice(0,lastSlash+1);
}
const filename = path => path.slice(folderOf(path).length);

export function openRelinkMedia(id) {
  const project = store.project;
  const items = project.media.filter(m => m.id === id || m.missing);
  if (!items.length) { toast('No missing media files.'); return; }
  if (id) items.sort((a,b) => Number(b.id===id)-Number(a.id===id));
  const rows = new Map();
  const summary = h('div.hint', { role:'status' });
  let busy = false;

  function paintLinked(mediaId,path,automatic = false) {
    const row = rows.get(mediaId);
    if (!row) return;
    row.status.classList.remove('relink-error');
    row.status.textContent = (automatic ? 'Found in the same folder · ' : 'Linked to ') + filename(path);
    row.detail.textContent = path;
    row.detail.title = path;
    row.button.textContent = 'Change…';
  }

  function paintError(mediaId,error) {
    const row = rows.get(mediaId);
    if (!row) return;
    row.status.textContent = error.message || String(error);
    row.status.classList.add('relink-error');
  }

  async function linkSiblings(path) {
    const folder = folderOf(path);
    const windows = /^[a-z]:|^\\\\/i.test(folder);
    const key = value => windows ? value.replaceAll('\\','/').toLowerCase() : value;
    const missing = project.media.filter(media => media.missing);
    if (!folder || !missing.length) return;
    summary.textContent = 'Checking this folder for other missing files…';
    // Two different originals can share a name. Leave those for manual
    // selection, along with names already in use by another recoverable item.
    const counts = new Map();
    for (const media of missing) {
      const name = key(filename(media.path));
      counts.set(name,(counts.get(name)||0)+1);
    }
    const used = new Set(project.media.filter(m => !m.missing).map(m => key(m.path)));
    let found = 0;
    for (const media of missing) {
      if (store.project !== project || !summary.isConnected) return;
      if (!media.missing || !project.media.includes(media)) continue;
      const name = filename(media.path);
      const candidate = folder+name;
      if (!name || name === '.' || name === '..' || counts.get(key(name)) !== 1 || used.has(key(candidate))) continue;
      try {
        if (!(await window.native.exists(candidate)) || store.project !== project || !summary.isConnected) continue;
        await relinkMedia(media.id,candidate,{ matchOriginal:true });
        used.add(key(candidate));
        paintLinked(media.id,candidate,true);
        found++;
      } catch (e) { paintError(media.id,e); }
    }
    summary.textContent = found
      ? `Relinked ${found} more file${found===1?'':'s'} from this folder.`
      : 'No other files could be matched in this folder.';
  }

  async function locate(media) {
    if (busy) return;
    busy = true;
    for (const row of rows.values()) row.button.disabled = true;
    const { status, button } = rows.get(media.id);
    status.textContent = '';
    status.classList.remove('relink-error');
    summary.textContent = '';
    try {
      const path = window.native.relinkMediaDialog
        ? await window.native.relinkMediaDialog(media.type,media.name)
        : (await window.native.importMedia())?.[0];
      if (!path || !button.isConnected || store.project !== project) return;
      status.textContent = 'Checking file…';
      await relinkMedia(media.id,path);
      paintLinked(media.id,path);
      await linkSiblings(path);
    } catch (e) { paintError(media.id,e); }
    finally {
      busy = false;
      for (const row of rows.values()) row.button.disabled = false;
    }
  }

  const list = items.map(media => {
    const detail = h('div.hint.relink-detail', { title: media.path },media.path);
    const status = h('div.hint.relink-status', { role:'status' });
    const button = h('button.btn', {
      type:'button', 'aria-label':'Locate '+media.name, onclick: () => locate(media),
    }, 'Locate…');
    rows.set(media.id,{detail,status,button});
    return h('div.relink-row', { 'data-media':media.id },
      h('div.relink-file', h('b',media.name),detail,status),button);
  });
  modal({
    title:'Relink media', width:'min(660px, 90vw)',
    body:h('div.relink-list',
      h('div.hint','Locate a file to check that folder for other missing files with the same filenames.'),
      list,summary),
    actions:[{ label:'Done', primary:true, run:close=>close() }],
  });
}
