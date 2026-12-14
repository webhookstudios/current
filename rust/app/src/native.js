// Current - Rust: the `window.native` bridge the editor page expects (Electron's preload.js), on
// Tauri commands and events. Injected before the page's own scripts run. Calls that belong to later
// stages answer "not available yet" with the stage that brings them (rust/MAP.md).
(() => {
  if (window.native) return;
  // This script runs before Tauri sets up window.__TAURI__: calls reach it when they happen, and
  // event listeners attach once it is there.
  const tauri = () => window.__TAURI__ || window.__TAURI_INTERNALS__ && null;
  const whenReady = new Promise((res) => { const t = () => (window.__TAURI__ ? res(window.__TAURI__) : setTimeout(t, 5)); t(); });
  const invoke = (cmd, args, opts) => (tauri() ? tauri().core.invoke(cmd, args, opts) : whenReady.then((T) => T.core.invoke(cmd, args, opts)));
  const listen = (ev, cb) => whenReady.then((T) => T.event.listen(ev, cb));
  const SCHEME = '@@SCHEME@@'; // filled in by main.rs
  window.__CURRENT_SCHEME__ = SCHEME; // util.fileUrl builds media URLs on it (ADR-014)

  // WebKitGTK (Linux) cannot play <video>/<audio> from a custom-scheme or http URL (FormatError),
  // but plays the same bytes from a blob URL. So on Linux a media element's current:// src is
  // fetched once into a blob (cached per URL) and that is played instead. Stage 3's proxy comes
  // on top of this for formats the engine cannot decode.
  if (/Linux/.test(navigator.userAgent) && !/Android/.test(navigator.userAgent)) {
    const blobs = new Map();
    const blobFor = (url) => {
      if (!blobs.has(url)) blobs.set(url, fetch(url).then((r) => { if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.blob(); }).then((b) => URL.createObjectURL(b)));
      return blobs.get(url);
    };
    const patch = (proto) => {
      const d = Object.getOwnPropertyDescriptor(proto, 'src');
      Object.defineProperty(proto, 'src', {
        configurable: true, enumerable: d.enumerable, get: d.get,
        set(v) {
          const url = String(v);
          if (!url.startsWith(SCHEME + '/')) return d.set.call(this, v);
          const token = (this.__blobToken = (this.__blobToken || 0) + 1);
          blobFor(url).then(
            (b) => { if (this.__blobToken === token) d.set.call(this, b); },
            () => { if (this.__blobToken === token) d.set.call(this, url); },
          );
        },
      });
    };
    patch(HTMLMediaElement.prototype);
    const NativeAudio = window.Audio;
    window.Audio = function Audio(src) { const a = new NativeAudio(); if (src !== undefined) a.src = src; return a; };
    window.Audio.prototype = NativeAudio.prototype;
  }

  // Self-tests: mirror the page's console to the app's stdout, as Electron's --log did.
  if (@@SELFTEST@@) { // filled in by main.rs
    for (const level of ['log', 'info', 'warn', 'error']) {
      const orig = console[level].bind(console);
      console[level] = (...a) => { orig(...a); invoke('selftest_log', { text: a.map((x) => (typeof x === 'string' ? x : (() => { try { return JSON.stringify(x); } catch { return String(x); } })())).join(' ') }).catch(() => {}); };
    }
    window.addEventListener('error', (e) => console.error(`${e.message}  (${String(e.filename).split('/').pop()}:${e.lineno})`));
    window.addEventListener('unhandledrejection', (e) => console.error('unhandled rejection', e.reason && (e.reason.stack || e.reason)));
  }

  const call = (cmd, names = []) => (...a) => invoke(cmd, Object.fromEntries(names.map((n, i) => [n, a[i]])));
  // binary bodies go as raw bytes, with the name in a header
  const raw = (cmd) => (data, name = '') => invoke(cmd, new Uint8Array(data), { headers: { 'x-name': encodeURIComponent(name) } });
  // binary data goes over the same-origin scheme (ADR-014): fast, unlike Tauri's postMessage fallback
  const fileURL = (p) => SCHEME + String(p).replace(/\\/g, '/').split('/').map(encodeURIComponent).join('/').replace(/^(?!\/)/, '/');
  const post = async (call, data, query = '') => {
    const r = await fetch(`${SCHEME}/__native/${call}${query}`, { method: 'POST', body: data });
    const t = await r.text();
    if (!r.ok) throw new Error(t);
    return t;
  };
  const notYet = (what, stage) => () => Promise.reject(new Error(`${what} is not available in Current - Rust yet (stage ${stage}).`));

  // file drops: Tauri hands over paths; the page expects a DOM drop with File objects
  const dropPaths = new WeakMap();
  listen('tauri://drag-drop', (e) => {
    const { paths = [], position = { x: 0, y: 0 } } = e.payload || {};
    const x = position.x / devicePixelRatio, y = position.y / devicePixelRatio;
    const target = document.elementFromPoint(x, y) || document.body, dt = new DataTransfer();
    for (const p of paths) { const f = new File([], p.split(/[\\/]/).pop()); dropPaths.set(f, p); dt.items.add(f); }
    for (const type of ['dragenter', 'dragover', 'drop']) target.dispatchEvent(new DragEvent(type, { bubbles: true, cancelable: true, clientX: x, clientY: y, dataTransfer: dt }));
  });

  // closing with unsaved changes asks first, as Current does
  listen('app:close-requested', async () => {
    const dirty = window.__currentDirty ? window.__currentDirty() : false;
    if (dirty) {
      const r = await invoke('dialog_message', { opts: { type: 'question', buttons: ['Discard changes', 'Cancel'], defaultId: 1, cancelId: 1, message: 'Close without saving?', detail: 'Your project has unsaved changes.' } });
      if (r !== 0) return;
    }
    invoke('close_now');
  });

  let assistCall = null, assistEv = null; // one listener each, as preload.js keeps
  window.native = {
    // stage 2: dialogs, files, brand kits, recent projects, app, window
    importMedia: call('dialog_import_media'),
    openProjectDialog: call('dialog_open_project'),
    saveProjectDialog: call('dialog_save_project', ['suggested']),
    exportPathDialog: call('dialog_export_path', ['suggested', 'ext']),
    message: call('dialog_message', ['opts']),
    chooseImage: call('dialog_choose_image', ['title']),
    brandLoad: call('brand_load'),
    brandSave: call('brand_save', ['data']),
    readText: call('fs_read_text', ['p']),
    writeText: call('fs_write_text', ['p', 'text']),
    readBinary: async (p) => { const r = await fetch(fileURL(p)); if (!r.ok) throw new Error(`ENOENT: no such file or directory, open '${p}'`); return r.arrayBuffer(); },
    exists: call('fs_exists', ['p']),
    stat: call('fs_stat', ['p']),
    cacheWrite: (name, data) => post('cache-write', data, `?name=${encodeURIComponent(name)}`),
    cachePath: call('fs_cache_path', ['name']),
    saveVoiceover: (data) => post('voiceover-save', data),
    showItem: call('shell_show_item', ['p']),
    openExternal: call('shell_open_external', ['url']),
    info: call('app_info'),
    setTitle: call('win_set_title', ['t']),
    minimize: call('win_minimize'),
    restoreWindow: call('win_restore'),
    recentList: call('recent_list'),
    recentAdd: call('recent_add', ['entry']),
    recentRemove: call('recent_remove', ['p']),
    pathForFile: (file) => dropPaths.get(file) || '',
    // macOS menus (the page sends its menus; clicks come back as events)
    setAppMenu: call('menu_set_app', ['menus']),
    popupMenu: call('menu_popup', ['items']),
    editText: async () => {}, // text commands are the system's own Edit menu items in Current - Rust
    onMenuRun: (cb) => { listen('menu:run', (e) => cb(e.payload)); },
    onMenuEdit: () => {},
    onMenuSettings: (cb) => { listen('menu:settings', () => cb()); },
    // privacy prompts: WebKit asks for the camera and microphone itself; screen recording comes with stage 3
    mediaAccess: async () => 'granted',
    openPrivacy: async () => {},
    onScreenPick: () => {},

    // stage 3: export, proxies, recording clean-up (bundled ffmpeg)
    gstCheck: call('gst_check'),
    proxy: call('media_proxy', ['src']),
    exportStart: async (opts) => {
      const o = { ...opts };
      if (o.audioWav) { o.audioPath = await post('export-audio', o.audioWav); delete o.audioWav; }
      return invoke('export_start', { opts: o });
    },
    exportFrame: (data) => post('export-frame', data),
    exportFinish: call('export_finish'),
    exportCancel: call('export_cancel'),
    saveRecording: (data, name, ext = 'webm') => post('recording-save', data, `?name=${encodeURIComponent(name)}&ext=${encodeURIComponent(ext)}`),
    // stage 4: captions
    captionsStatus: call('captions_status'),
    captionsDownload: call('captions_download', ['id']),
    captionsTranscribe: call('captions_transcribe', ['wavPath', 'id', 'lang']),
    captionsCancel: call('captions_cancel'),
    onCaptionsProgress: (cb) => { const un = listen('captions:progress', (e) => cb(e.payload)); return () => { un.then((f) => f()); }; },
    // stages 5 and 6: the Assistant and the connector
    assistantGet: async () => ({ connector: false, running: false, lastUsed: null, claudeCode: '', mcpConfig: '' }),
    assistantSet: notYet('The connector', 6),
    assistantSaveBundle: notYet('The connector', 6),
    onAssistantCall: (cb) => { if (assistCall) assistCall.then((f) => f()); assistCall = listen('assistant:call', (e) => cb(e.payload)); },
    assistantResult: (id, out) => invoke('assistant_result', { id, out }),
    assistantReady: () => invoke('assistant_ready'),
    assistantKeyStatus: call('assistant_key_status'),
    assistantSaveKey: call('assistant_save_key', ['raw']),
    assistantRemoveKey: call('assistant_remove_key'),
    assistantPanelSend: call('assistant_panel_send', ['request']),
    assistantPanelStop: call('assistant_panel_stop'),
    assistantPanelReset: call('assistant_panel_reset'),
    onAssistantPanelEvent: (cb) => { if (assistEv) assistEv.then((f) => f()); assistEv = listen('assistant:panelEvent', (e) => cb(e.payload)); },

    // self-tests
    selftestCapture: (file) => invoke('selftest_capture', { file }),
    selftestMouse: async (x, y) => { // DOM events stand in for Electron's synthetic mouse
      const el = document.elementFromPoint(x, y); if (!el) return true;
      for (const type of ['pointerover', 'mouseover', 'pointermove', 'mousemove']) el.dispatchEvent(new PointerEvent(type, { bubbles: true, clientX: x, clientY: y, relatedTarget: document.body }));
      return true;
    },
    selftestDone: (code) => invoke('selftest_done', { code: code || 0 }),
    selftestWriteText: (file, text) => invoke('selftest_write_text', { file, text }),
    selftestFakeClaude: call('selftest_fake_claude', ['turns']),
    selftestFakeClaudeRequests: call('selftest_fake_claude_requests'),
    selftestBridge: notYet('The connector bridge', 6),
  };
})();
