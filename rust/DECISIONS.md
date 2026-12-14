# Decisions

Architecture decision records for Current - Rust. Numbered in order, never renumbered; a changed
decision gets a new ADR that supersedes the old one.

## ADR-001: A Tauri app around the current editor, then editor pieces into Rust
Status: accepted (2026-11-20)
Context: Current is an Electron app. Its main process (main.js, encoder.js, assistant.js,
mcp/bridge.js, about 1,050 lines) is ordinary Node code. Its editor (src/, about 16,600 lines:
timeline, WebGL renderer, 326 Canvas 2D title designs, effects, music engine, Assistant tools) is a
web page whose five folders import each other, so it can only move as one tangled piece.
Decision: Replace Electron with Tauri. Everything outside the editor page moves to Rust first;
the editor page is kept as it is. Then editor pieces move into Rust one at a time (music engine,
renderer, …), each proven identical to the original before it is switched on.
Consequences: the app works early and stays runnable. A native-GUI rewrite (egui, iced, Slint) is
out of scope unless a later ADR says otherwise.

## ADR-002: Repository
Status: accepted (2026-11-20)
Context: The owner wants a new webhookstudios project, public only once it is done.
Decision: `webhookstudios/current-rust`, private until launch. Display name "Current - Rust".
It starts from a copy of Current at dc79dc4 (the mac branch with color themes); the original
repository is not changed.
Consequences: history starts fresh; Current remains the reference and the shipped app.

## ADR-003: Platforms
Status: accepted (2026-11-20)
Decision: macOS (universal), Windows, and Linux (mostly Ubuntu).
Consequences: Windows is new compared with Current: its own packaging, ffmpeg and whisper
builds, a named pipe for the connector (ADR-010), and WebView2 as the engine (ADR-007).

## ADR-004: Scope
Status: accepted (2026-11-20)
Decision: Every feature of Current: editing, export (MP4, MOV, WebM, MP3), proxies, screen,
webcam and voiceover recording, captions, color themes, the Assistant panel and the connector
for Claude's apps.

## ADR-005: Compatibility with Current
Status: accepted (2026-11-20)
Decision: The same `.splice` project files; the same settings and cache folders
(`~/Library/Application Support/Current`, `%APPDATA%\Current`, `~/.config/Current`); the same
connector socket and tools; export, proxy and recording commands with the same arguments, proven
against recordings of the original.

## ADR-006: Cutover
Status: accepted (2026-11-20)
Decision: Side by side. Current stays the shipped app until the Rust app matches every recorded
case and the owner approves the switch.

## ADR-007: Prove each platform's web engine before porting
Status: accepted (2026-11-20)
Context: Tauri uses the system engine (WebKit on macOS, WebKitGTK on Linux, WebView2 on
Windows). Current relies on Chromium features: WebGL 2, OfflineAudioContext, MediaRecorder with
H.264, getDisplayMedia, canvas.captureStream.
Decision: Stage 1 loads Current's editor page in each engine and runs its own test suites there.
A platform whose engine cannot run them uses CEF (Chromium embedded) instead.
Consequences: no porting until the results are reported to the owner.

## ADR-008: Encoding with bundled ffmpeg everywhere
Status: accepted (2026-11-20)
Decision: ffmpeg is bundled on all three platforms, with the arguments Current already uses on
macOS (encoder.js, the ffmpeg backend). GStreamer is not used. whisper-cli is bundled on all three.

## ADR-009: Claude API over HTTPS
Status: accepted (2026-11-20)
Context: There is no official Rust SDK.
Decision: `reqwest` with streaming, sending the same requests Current's SDK sends. The API key is
kept in the system keychain with the `keyring` crate. Current's safeStorage-encrypted key cannot
be read across, so people paste their key once.

## ADR-010: The connector with rmcp
Status: accepted (2026-11-20)
Decision: The official Rust MCP SDK (`rmcp`), the same tools and protocol as mcp/bridge.js. A Unix
socket on macOS and Linux (same path as Current), a named pipe on Windows.

## ADR-011: Equivalence bar
Status: accepted (2026-11-20)
Decision: Files, settings, connector messages and ffmpeg/whisper arguments match exactly. Code that
computes sound or pictures may differ by float rounding only once it moves to Rust: audio samples
within 1e-6, video pixels within 1 level of 255.

## ADR-012: Minimum versions and packaging
Status: accepted (2026-11-20)
Decision: macOS 12+, Windows 10+, Ubuntu 22.04+, stable Rust. A universal .dmg, a Windows .exe
installer, an Ubuntu .deb. Unsigned at first; anything that costs money is asked first.

## ADR-013: Checkpoints
Status: accepted (2026-11-20)
Decision: Stop and report after each stage: the engine proof (ADR-007), the Tauri shell, then each
editor piece moved into Rust. Ask before every commit, push or anything public.

## ADR-014: One same-origin `current://` scheme for the editor and media
Status: accepted (2026-11-20)
Context: Electron runs the editor with webSecurity off: it loads media from `file://` paths, draws
those videos into WebGL without tainting, and the self-tests import modules and media by absolute
path. A Tauri page (origin `tauri://localhost`) can do none of that, and the asset protocol is a
different origin, so video frames drawn into WebGL would be blocked.
Decision: Register one custom scheme, `current://localhost/<absolute path>`, that serves the editor
page, its modules and the person's media files from their real paths, with byte ranges (video
seeking) and correct MIME types. The window loads `src/index.html` through it, `util.fileUrl`
returns such URLs in the Tauri app, and everything is same-origin. On Windows the same scheme
appears as `http://current.localhost/...` (WebView2's form for custom schemes).
Consequences: the page can read local files, as it could in Electron (it only ever runs the app's
own code). Paths in self-tests stay real filesystem paths, so the suites run unchanged.

## ADR-015: The connector bridge is written by hand, not with rmcp
Status: accepted (2026-12-14), changes ADR-010
Context: ADR-010 chose rmcp. The current rmcp (3.x) has its own typed messages, a newer protocol and
task support; the equivalence bar (ADR-011) says connector messages match Current's exactly, and
Claude's apps already speak to mcp/bridge.js's four protocol versions and its result shapes.
Decision: `rust/app/src/connector.rs` implements the same MCP subset as bridge.js (initialize, ping,
tools/list, prompts/list, prompts/get, tools/call with progress notes) with serde_json, over the same
socket protocol. It runs as `current --mcp-bridge`, so Claude Code needs no Node. The `.mcpb` for Claude's
desktop app still holds the Node `mcp/bridge.js` (Claude's app runs it with its own Node); both speak to
the same socket. rmcp can replace the hand-written part later if it proves worth it.
Consequences: no new dependencies; the Windows named pipe is open (the socket server and the bridge are
Unix-socket code, `cfg(unix)`, until the Windows stage).

## ADR-016: Packaging: the Ubuntu .deb uses the system's ffmpeg and whisper.cpp
Status: accepted (2026-12-14), refines ADR-008 and ADR-012
Context: ADR-008 said ffmpeg and whisper-cli are bundled on all three platforms. On Ubuntu both are in
the archive, kept up to date by the distribution; a bundled static ffmpeg would add about 80 MB to a 6 MB
package and miss its security updates.
Decision: the Ubuntu .deb `Depends: ffmpeg` and `Recommends: whisper.cpp` (as the Electron package did), and
the program finds them on the PATH. The macOS .dmg and the Windows installer bundle both, as sidecars next to
the program (the program already looks there first). The editor page ships as `resources/src`, which the program
finds next to itself (`paths::app_root`).
Consequences: `rust/scripts/build-deb.sh` builds `dist/current_<version>_amd64.deb` (about 6 MB). The .dmg and
.exe need a Mac and a Windows machine, the ffmpeg and whisper-cli binaries for each, and (to be signed) an Apple
Developer account and a Windows certificate, which cost money and are the owner's call (ADR-012).
