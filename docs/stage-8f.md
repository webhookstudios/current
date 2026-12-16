# Stage 8F integration checks

The Rust app combines the Stage 8 creative tools and demos with native playback,
decoding and export. The WebGL preview remains the default. Native GPU preview
is an opt-in pilot for single-video playback.

## Repeatable Linux checks

Build from a checkout with the dependencies described in [the port map](../rust/MAP.md).
Use an isolated test profile. The media generator replaces synthetic fixtures.
The self-tests write files in tests/out and tests/media.

```sh
(cd rust/app && cargo test --locked && cargo build --release --locked)
bash tests/make-media.sh
bin=rust/app/target/release/current
"$bin" --selftest=tests/stage8-legacy.js
python3 tests/check-export.py
"$bin" --selftest=tests/stage8-export.js
python3 tests/check-export.py --matrix
"$bin" --selftest=tests/assistant-frames.js
"$bin" --selftest=tests/native-compositor.js
CURRENT_DEB_VERSION=2.0.0~test4 bash rust/scripts/build-deb.sh
```

Read the page's test result as well as the process exit code. Use a physical
GPU and a working audio clock for playback checks. A software display running
parallel exports can miss the playback deadline. Screen recording and voiceover
checks use simulated devices. They do not establish that desktop permissions work.

## Local results on December 16, 2026

- All 41 core editor suites passed across the initial run and targeted reruns.
  The recording suites used mock devices. The assistant panel used scripted
  responses, and the local model was tested separately.
- The Linux release build and 20 Rust tests passed. The Windows GNU target
  passed an offline cargo check. Native Windows and macOS installers still
  need separate verification.
- The 25-minute version-one test project opened, preserved edits to retired
  titles through serialization and rendered 300 random-access frames at
  640 × 360. It retained 120 canvases and 120 textures at the last sweep.
  This measures the compositor cache, not total process memory.
- All 90 frames of the trimmed export and all 216 frames across the four
  1080p and 2160p exports matched the synthetic pattern and expected cadence.
  The matrix uses 1.2 seconds of a 30 fps source at a five-second trim.
- Each 1080p60 compositor run produced 180 frames. Native and WebGL output
  measured 0.9982 SSIM. The mixed export used 150 native and 30 WebGL frames.
- Five demo projects opened after relocation. Real local speech recognition
  passed the caption timing checks. The installed Qwen model added a test
  video and an editable title to the timeline.
- The preview image source records ship alongside the images in
  [scenes](../src/img/scenes/SOURCES.md) and [previews](../src/img/previews/SOURCES.md).

These synthetic exports do not verify a particular user's original source
project or guarantee identical output on other graphics drivers.
