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
| 1 | Engine proof: the editor page and its suites in WebKit (macOS), WebView2 (Windows), WebKitGTK (Ubuntu) | 007 | macOS done 2026-11-20 (all 25 checks, `rust/engine-probe`); Ubuntu open; Windows last |
| 2 | Tauri shell: replaces main.js and preload.js (windows, menus, dialogs, files, recent, settings) | 001, 005, 014 | macOS done 2026-11-20: `rust/app`; 13 of 14 editor suites ALL OK in Tauri, smoke passes up to export (stage 3); clippy -D warnings, tests ok |
| 3 | encoder.js → Rust: export, proxy and recording commands, bundled ffmpeg on all platforms | 008, 011 | open |
| 4 | Captions: whisper-cli runner and parser in Rust, bundled whisper-cli | 008 | open |
| 5 | assistant.js → Rust: Claude API over HTTPS, keychain | 009 | open |
| 6 | mcp/bridge.js and the connector socket → Rust with rmcp; named pipe on Windows | 010 | open |
| 7 | Packaging: .dmg, .exe, .deb | 012 | open |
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
