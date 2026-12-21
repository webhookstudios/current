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
      if (!blobs.has(url)) blobs.set(url, fetch(url).then((r) => { if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.blob(); }));
      return blobs.get(url);
    };
    // The editor sets src and then at once currentTime / play(), as it can with a plain URL. While the blob is
    // still coming, those are held and applied when it arrives.
    const M = HTMLMediaElement.prototype;
    const srcD = Object.getOwnPropertyDescriptor(M, 'src');
    const timeD = Object.getOwnPropertyDescriptor(M, 'currentTime');
    const nativePlay = M.play, nativePause = M.pause, nativeLoad = M.load;
    const cancelPlay = (el) => {
      el.__wantPlay?.rej(new DOMException('Playback interrupted', 'AbortError'));
      el.__wantPlay = null;
    };
    const resetSource = (el) => {
      cancelPlay(el);
      el.__blobToken = (el.__blobToken || 0) + 1;
      el.__pending = false;
      if (el.__ownUrl) URL.revokeObjectURL(el.__ownUrl);
      el.__ownUrl = null;
    };
    Object.defineProperty(M, 'src', {
      configurable: true, enumerable: srcD.enumerable, get: srcD.get,
      set(v) {
        const url = String(v);
        resetSource(this);
        if (!url.startsWith(SCHEME + '/')) return srcD.set.call(this, v);
        const token = this.__blobToken;
        this.__pending = true; this.__wantTime = undefined; this.__wantPlay = null;
        const apply = (target) => {
          if (this.__blobToken !== token) return;
          srcD.set.call(this, target); // still "pending": the player's seeks and play() keep being held until the first frame
          const go = () => {
            if (this.__blobToken !== token) return;
            this.__pending = false;
            const t = this.__wantTime, w = this.__wantPlay;
            this.__wantTime = undefined;
            const play = () => {
              if (!w || this.__wantPlay !== w || this.__blobToken !== token) return;
              this.__wantPlay = null;
              nativePlay.call(this).then(w.res, w.rej);
              // WebKitGTK now and then leaves a seek-then-play stuck at the same time: ask again, twice at most
              let tries = 0;
              const watch = (at) => setTimeout(() => {
                if (this.__blobToken !== token || this.paused || this.__pending || tries >= 2) return;
                if (Math.abs(timeD.get.call(this) - at) < 0.02) { tries++; if (t !== undefined) timeD.set.call(this, Math.max(timeD.get.call(this), t)); nativePlay.call(this).catch(() => {}); }
                watch(timeD.get.call(this));
              }, 700);
              watch(timeD.get.call(this));
            };
            if (t !== undefined && Math.abs(timeD.get.call(this) - t) > 0.001) {
              let done = false;
              const fin = () => { if (!done) { done = true; this.removeEventListener('seeked', fin); play(); } };
              this.addEventListener('seeked', fin); setTimeout(fin, 1500);
              timeD.set.call(this, t);
            } else play();
          };
          this.addEventListener('loadeddata', go, { once: true });
          this.addEventListener('error', go, { once: true });
        };
        // every element gets its own blob URL: several players reading one URL at once get garbled data
        blobFor(url).then((b) => { if (this.__blobToken !== token) return; this.__ownUrl = URL.createObjectURL(b); apply(this.__ownUrl); }, () => apply(url));
      },
    });
    Object.defineProperty(M, 'currentTime', {
      configurable: true, enumerable: timeD.enumerable,
      get: timeD.get,
      set(v) { if (this.__pending) this.__wantTime = +v; else timeD.set.call(this, v); },
    });
    M.play = function play() {
      if (!this.__pending) return nativePlay.call(this);
      if (!this.__wantPlay) {
        const pending = {};
        pending.promise = new Promise((res, rej) => Object.assign(pending, { res, rej }));
        this.__wantPlay = pending;
      }
      return this.__wantPlay.promise;
    };
    M.pause = function pause() { cancelPlay(this); return nativePause.call(this); };
    M.load = function load() {
      if (!this.hasAttribute('src')) resetSource(this);
      return nativeLoad.call(this);
    };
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

  let closing = false;
  listen('app:close-requested', async () => {
    if (closing) return;
    closing = true;
    try {
      if (!window.__currentBeforeClose || await window.__currentBeforeClose()) await invoke('close_now');
    } finally {
      closing = false;
    }
  });

  let assistCall = null, assistEv = null; // one listener each, as preload.js keeps
  const composeGpuFrame = async (route, frame, images) => {
    const metadata = new TextEncoder().encode(JSON.stringify(frame));
    const start = 4 + metadata.byteLength;
    const size = images.reduce((total, bytes) => total + bytes.byteLength, start);
    // WebKitGTK can crash when a custom scheme receives a Blob body.
    const body = new Uint8Array(size);
    new DataView(body.buffer).setUint32(0, metadata.byteLength, true);
    body.set(metadata, 4);
    let offset = start;
    for (const bytes of images) {
      body.set(bytes, offset);
      offset += bytes.byteLength;
    }
    const r = await fetch(SCHEME + '/__native/' + route, { method: 'POST', body });
    if (r.status === 422) return null;
    if (r.status === 503) return false;
    if (!r.ok) throw new Error(await r.text());
    return new Uint8Array(await r.arrayBuffer());
  };

  window.native = {
    // stage 2: dialogs, files, brand kits, recent projects, app, window
    importMedia: call('dialog_import_media'),
    openProjectDialog: call('dialog_open_project'),
    relinkMediaDialog: call('dialog_relink_media', ['kind', 'name']),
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
    openExportedFile: call('shell_open_export', ['p']),
    openExternal: call('shell_open_external', ['url']),
    themeState: call('theme_state', ['init']),
    saveTheme: call('theme_save', ['look', 'enabled']),
    openThemeGrove: call('theme_open_grove'),
    info: call('app_info'),
    setTitle: call('win_set_title', ['t']),
    minimize: call('win_minimize'),
    restoreWindow: call('win_restore'),
    recoveryWrite: call('recovery_write', ['id', 'draft']),
    recoveryRead: call('recovery_read', ['id']),
    recoveryRemove: call('recovery_remove', ['id']),
    recoveryList: call('recovery_list'),
    recentList: call('recent_list'),
    recentAdd: call('recent_add', ['entry']),
    recentRemove: call('recent_remove', ['p']),
    pathForFile: (file) => dropPaths.get(file) || '',
    // macOS menus (the page sends its menus; clicks come back as events)
    setAppMenu: call('menu_set_app', ['menus']),
    popupMenu: call('menu_popup', ['items']),
    editText: call('menu_edit_text', ['op']),
    onMenuRun: (cb) => { listen('menu:run', (e) => cb(e.payload)); },
    onMenuEdit: (cb) => { listen('menu:edit', (e) => cb(...e.payload)); },
    onMenuSettings: (cb) => { listen('menu:settings', () => cb()); },
    // WebKit presents the system display picker through getDisplayMedia.
    mediaAccess: call('media_access', ['kind']),
    openPrivacy: call('open_privacy', ['kind']),
    onScreenPick: () => {},

    // stage 3: export, proxies, recording clean-up (bundled ffmpeg)
    gstCheck: call('gst_check'),
    proxy: call('media_proxy', ['src']),
    waveform: call('media_waveform', ['src']),
    exportStart: async (opts) => {
      const o = { ...opts };
      if (o.audioWav) { o.audioPath = await post('export-audio', o.audioWav); delete o.audioWav; }
      return invoke('export_start', { opts: o });
    },
    decodeFrame: async (opts) => {
      const r = await fetch(SCHEME + '/__native/decode-frame', { method: 'POST', body: JSON.stringify(opts) });
      if (!r.ok) throw new Error(await r.text());
      return new ImageData(new Uint8ClampedArray(await r.arrayBuffer()), opts.width, opts.height);
    },
    decodeTimedAudio: async (path) => {
      const r = await fetch(SCHEME + '/__native/decode-timed-audio', { method: 'POST', body: JSON.stringify(path) });
      return r.ok ? r.arrayBuffer() : null;
    },
    gpuGrade: async (rgba, grade) => {
      const q = new URLSearchParams(Object.entries(grade).map(([k, v]) => [k, String(v)]));
      const r = await fetch(`${SCHEME}/__native/gpu-grade?${q}`, { method: 'POST', body: rgba });
      if (!r.ok) throw new Error(await r.text());
      return new Uint8Array(await r.arrayBuffer());
    },
    exportGpuReady: async () => {
      const r = await fetch(SCHEME + '/__native/export-gpu-ready', { method: 'POST' });
      return r.ok;
    },
    exportGpuFrame: (frame, images) => composeGpuFrame('export-gpu-frame', frame, images),
    previewGpuFrame: (frame) => composeGpuFrame('preview-gpu-frame', frame, []),
    decodeClose: (id) => post('decode-close', new Uint8Array(1), '?id=' + encodeURIComponent(id)),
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
    assistantGet: call('assistant_get'),
    assistantSet: call('assistant_set', ['change']),
    assistantSaveBundle: call('assistant_save_bundle', ['catalog']),
    onAssistantCall: (cb) => { if (assistCall) assistCall.then((f) => f()); assistCall = listen('assistant:call', (e) => cb(e.payload)); },
    assistantResult: (id, out) => invoke('assistant_result', { id, out }),
    assistantReady: () => invoke('assistant_ready'),
    assistantKeyStatus: call('assistant_key_status', ['service']),
    assistantSaveKey: call('assistant_save_key', ['raw', 'service', 'address']),
    assistantRemoveKey: call('assistant_remove_key', ['service']),
    assistantServices: call('assistant_services'),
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
    // local models (Ollama): list, download with progress, cancel, remove
    localStatus: call('local_status'),
    localPull: call('local_pull', ['id']),
    localCancel: call('local_cancel', ['id']),
    localRemove: call('local_remove', ['id']),
    onLocalProgress: (cb) => { const un = listen('local:progress', (e) => cb(e.payload)); return () => { un.then((f) => f()); }; },
    selftestFakeClaude: call('selftest_fake_claude', ['turns']),
    selftestFakeClaudeRequests: call('selftest_fake_claude_requests'),
    selftestBridge: call('selftest_bridge', ['messages', 'env']),
  };
})();
