# Current - Rust: map

Goal: Current, remade as a Rust (Tauri) app for macOS, Windows and Linux, compatible with Current's
projects and settings, proven identical on recorded cases. Decisions: [DECISIONS.md](DECISIONS.md)
(ADR-001 to ADR-013). Terms: [GLOSSARY.md](GLOSSARY.md). Generated state: `PORT_MAP.md`
(`rust-anything map --write`).

The original source (Electron) stays in the repository root as the reference until the cutover
(ADR-006).

## Stages

| # | Stage | ADRs | State |
|---|---|---|---|
| 1 | Engine proof: the editor page and its suites in WebKit (macOS), WebView2 (Windows), WebKitGTK (Ubuntu) | 007 | macOS done 2026-11-20 (all 25 checks, `rust/engine-probe`); Ubuntu open; Windows last |
| 2 | Tauri shell: replaces main.js and preload.js (windows, menus, dialogs, files, recent, settings) | 001, 005 | open |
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

- Ubuntu engine proof: run on the Ubuntu PC (its Claude session can run the probe once the repo exists).
- Windows comes last (owner, 2026-11-20): the Windows machine is not connected yet. Every stage is done
  for macOS and Ubuntu first; Windows is checked and packaged at the end.
- macOS must run on Intel and Apple Silicon (owner, 2026-11-20): universal builds (ADR-003); the
  Apple Silicon half can only be built and inspected here (this Mac is Intel), not run.

## Out of scope

- A native (non-web) GUI, unless a later ADR adds it.
- GStreamer (ADR-008).
