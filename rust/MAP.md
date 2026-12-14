# Current - Rust: map

Goal: Current, remade as a Rust (Tauri) app for macOS, Windows and Linux, compatible with Current's
projects and settings, proven identical on recorded cases. Decisions: [DECISIONS.md](DECISIONS.md)
(ADR-001 to ADR-014). Terms: [GLOSSARY.md](GLOSSARY.md). Generated state: `PORT_MAP.md`
(`rust-anything map --write`).

The original source (Electron) stays in the repository root as the reference until the cutover
(ADR-006).

## Stages

| # | Stage | ADRs | State |
|---|---|---|---|
| 1 | Engine proof: the editor page and its suites in WebKit (macOS), WebView2 (Windows), WebKitGTK (Ubuntu) | 007 | macOS done 2026-11-20 (all 25 checks, `rust/engine-probe`); Ubuntu done 2026-12-13 (25 of 25, WebKitGTK 2.52.6); Windows last |
| 2 | Tauri shell: replaces main.js and preload.js (windows, menus, dialogs, files, recent, settings) | 001, 005, 014 | macOS done 2026-11-20: `rust/app`; 13 of 14 editor suites ALL OK in Tauri, smoke passes up to export (stage 3); clippy -D warnings, tests ok |
| 3 | encoder.js → Rust: export, proxy and recording commands, bundled ffmpeg on all platforms | 008, 011 | commands done 2026-12-13 (`rust/app/src/encoder.rs`, argument tests against encoder.js); ffmpeg is found on PATH or next to the app, bundling comes with stage 7; smoke passes through a real export on Ubuntu; slow, see gaps |
| 4 | Captions: whisper-cli runner and parser in Rust, bundled whisper-cli | 008 | commands done 2026-12-13 (`rust/app/src/captions.rs`: status, model download with SHA-256, transcribe, cancel, word parser with tests); captions and agent-tools suites ALL OK with the fake transcript; captions-real makes 30 captions on Ed Video Sample, 1 timing check open; whisper-cli bundling comes with stage 7 |
| 5 | assistant.js → Rust: Claude API over HTTPS, keychain | 009 | done 2026-12-13 (`rust/app/src/assistant.rs`: keychain key, streaming Messages API with tools, Stop, plain-word errors, the page bridge `ask_page` that stage 6 reuses); panel suite ALL OK with the scripted Claude; SSE parser tested against a local server; not tried against the real API yet (needs the owner's key pasted once) |
| 6 | mcp/bridge.js and the connector socket → Rust; named pipe on Windows | 010, 015 | done for macOS and Linux 2026-12-14 (`rust/app/src/connector.rs`: socket server, `current --mcp-bridge`, settings, .mcpb bundle); connector suite ALL OK; hand-written instead of rmcp (ADR-015); Windows named pipe open |
| 7 | Packaging: .dmg, .exe, .deb | 012, 016 | .deb done 2026-12-14 (`rust/scripts/build-deb.sh`, about 6 MB, runs from its installed layout; ffmpeg and whisper.cpp from Ubuntu); `bundle.resources` set for the Mac and Windows bundles; .dmg and .exe open (need a Mac, a Windows PC, the sidecar binaries, signing) |
| 8+ | Editor pieces into Rust, one at a time (music engine first, then renderer, …) | 001, 011 | open |

## Units (from `rust-anything analyze --whole-app`)

| Unit | Lines | Wave | Plan | State |
|---|---|---|---|---|
| encoder.js | 117 | 0 | stage 3 | open |
| assistant.js | 177 | 0 | stage 5 | open |
| mcp/ | 125 | 0 | stage 6 | open |
| preload.js | 75 | 0 | stage 2 (Tauri commands) | open |
| scripts/ | 25 | 0 | stage 7 (icon) | open |
| main.js | 636 | 1 | stages 2-6 | open |
| src/js/ + agent/ + engine/ + templates/ + ui/ | 16,632 | 0, tangled | kept as the editor page (ADR-001); pieces from stage 8 | open |

## Open questions

- Ubuntu engine proof: waiting for the Ubuntu PC's Claude session to come back (2026-11-20: its address
  was stale). Send it the probe request then: clone, Tauri Linux packages, build and run
  rust/engine-probe, report the JSON, exit code and WebKitGTK version, no commits.
- Windows comes last (owner, 2026-11-20): the Windows machine is not connected yet. Every stage is done
  for macOS and Ubuntu first; Windows is checked and packaged at the end.
- macOS must run on Intel and Apple Silicon (owner, 2026-11-20): universal builds (ADR-003); the
  Apple Silicon half can only be built and inspected here (this Mac is Intel), not run.

## Known gaps after stage 2 (macOS)

- voiceover suite: "level meter moves" fails. WebKit has no fake microphone (Electron's tests use
  Chromium's `--use-fake-device-for-media-stream`), and an unbundled build has no microphone
  permission. To do with recording (stage 3): a test microphone the page supplies, and real
  permission prompts in the bundled app.
- `selftestCapture` (Electron's capturePage) has no Tauri equivalent yet: screenshots in the suites
  are skipped, not faked.
- Native menu shortcuts: Tauri cannot show a shortcut without registering it, so only ⌘ and ⌥
  shortcuts appear in the macOS menus; plain keys (N, ⇧Z, +, ?, Delete) are still handled by the editor.
- Edit menu items act on text boxes (system items); clicking Copy or Paste in the menu does not act
  on clips (the ⌘C/⌘V keys still do).
- Tauri's binary IPC channel is not reachable from a `current://` page; binary data goes over the
  scheme (`/__native/…`, ADR-014). Small calls use Tauri's postMessage channel.
- WebKit reports test1.mp4 as 20.88 s, Chromium as 20.90 s (the audio decodes as 20.90 s in both).
  Watch for it when export lengths are compared in stage 3.
- Buttons are flat (no gradient, highlight or shadow), at the owner's request (2026-11-20).

## Out of scope

- A native (non-web) GUI, unless a later ADR adds it.
- GStreamer (ADR-008).

## Ubuntu (WebKitGTK) findings, 2026-12-13

- Media from `current://` or http URLs does not play (MediaPlayer FormatError). `native.js` fetches each
  `current://` media source once into a blob URL on Linux, which plays.
- The VA-API H.264 decoder (`vah264dec`) makes seeks into a clip's first group of pictures fail, so the app
  ranks it 0 at start (`CURRENT_HW_DECODE=1` keeps it). Software-decoded frames then reach canvas/WebGL
  as empty pictures unless `WEBKIT_DISABLE_DMABUF_RENDERER=1`, which the app also sets (unless already set).
- Export works but the frame loop is slow on Ubuntu (smoke, 640x360, 240 frames: 0.7 fps), because the editor
  seeks a `<video>` for every frame. The real fix is decoding with ffmpeg in Rust (stage 8, renderer).
- Still failing on Ubuntu: captions (stage 4), panel (5), connector (6), voiceover and screenrec (test
  microphone and screen share), playback and ui2 (the player's video does not advance, audio and hover
  previews).

## Local models (2026-12-14)

The Assistant can run on a model on this computer instead of Claude (Ollama, shared with Fleece and the
other apps; the same offers and loop-control notes as Quill, Plot, Dais and Folio).
- `rust/app/src/local_models.rs`: model list (only the three offers that can call tools), download with
  progress events, cancel, remove, and one Assistant turn on a model (`/api/chat` with a 20,480 room,
  thinking off, written-out tool calls read, nudges for empty or announced replies, wrap-up after 24 turns).
- The panel: Assistant settings menu > Local model, the model list with the gold chip, the download window
  (`ui/panel.js`). Pictures are never sent to a local model (the picture tools are left out).
- Tests: `tests/local-models.js` with `tests/fake-ollama.py` (17 checks), four Rust tests, and `tests/local-real.js`
  for a real model by hand (Qwen 3.5 4B added a clip and a title in 17 s on this PC).
- Not done: installing Ollama from the app (the window links to ollama.com/download).

## Other AI services (2026-12-14)

The Assistant also works with ChatGPT (OpenAI), Gemini (Google), Kimi (Moonshot AI) and Other (any service at an
address that takes the common chat-completions API): the same list as Quill, Plot, Dais and Folio.
- `rust/app/src/providers.rs`: the presets (address, models, where a key is made), the key check (the service's
  model list), and one request per turn with the Assistant's tools, answered in Claude's shape so a conversation can
  carry on after a switch. Gemini's thought signatures are passed back with the call; a tool's pictures go in a
  message of their own after its results.
- Each service has its own key in the keychain (`<service> API key`; Claude's keeps its old name).
- The panel: the settings menu lists the services; each has its own key card, note naming who gets the data, and
  model list; Other asks for an address and a model name. Cost is shown as tokens (no price: each service bills itself).
- Tests: `tests/services.js` with `tests/fake-ollama.py` (15 checks), three Rust tests. Not tried against the real
  services (needs a key for each).
