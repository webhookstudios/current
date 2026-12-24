# Current

*Part of the Sedge family of webhookstudios apps.*

A video editor built around ready-made templates. Drag animated titles, transitions, effects, color filters, stickers, backgrounds, music and sound effects onto a multi-track timeline, layer clips with green screen and picture-in-picture, clean up audio, and export to MP4, MOV, WebM or MP3.

Current 2.0 is available for Ubuntu, Windows and macOS. The Windows and macOS versions are new, so please report anything that does not work.

[Download Current 2.0.2](https://github.com/webhookstudios/current/releases/tag/2.0.2) · [Quick-start guide](docs/quick-start.md) · [Release notes](RELEASE-NOTES.md)

![The Current editor](docs/screenshots/editor.png)

## What's in the box

| Library | Examples |
|---|---|
| Starter templates | Process Reel, Product Launch, Birthday Photo Album, Travel Highlights, Podcast Clip, and more |
| Sequences | Editable intros, outros, chapter cards, and designs for education, business, news, gaming, and travel |
| Titles | Openers, lower thirds, social titles, captions, callouts, countdowns, and credits |
| Transitions | 113 options, including dissolves, Rack Focus, Column Reveal, light leaks, and film burns |
| Effects and filters | Blur, tilt shift, chroma key, film grain, vintage looks, and color grading |
| Stickers and backgrounds | Animated emoji, adjustable callouts, photography, solid colors, patterns, and textures |
| Audio and fonts | Built-in music, sound effects, and bundled fonts |

Every card animates when you hover over it, and the **+** button adds it at the playhead. Hover a music, sound or video card and press play to hear it first. Click the star on any card in Audio, Sequences, Titles, Transitions, Effects, Filters or Stickers to keep it in that tab’s **Favorites** group.

Start with a blank project or choose a starter template. Drop your own media onto the template’s **Your clip** blocks.

![The start screen with starter templates](docs/screenshots/start.png)

## Editing

- **Multi-track timeline** with snapping, trimming, ripple delete, split (Ctrl+B), duplicate, copy/paste, marquee selection, undo/redo, and track hide, mute and lock.
- **Layering:** clips on higher tracks sit on top. Each clip has position, scale, rotation, flip, crop, opacity and 9 blend modes, with drag handles in the preview.
- **Crop** with drag handles in the preview, aspect presets (16:9, 9:16, 1:1…) and fill/fit after cropping.
- **Green screen / blue screen:** chroma key with tolerance (default 15), edge softness, spill removal and a color picker that samples the preview.
- The move/resize box hugs the actual sticker or text, and scaling or rotating keeps it in place.
- **Editable template pieces.** In supported templates, select an individual line, graphic, or photo to move, resize, rotate, or delete it.
- **Pick from preview** samples any pixel, including a keyed clip on top; one click picks and returns to normal, Esc cancels.
- **Picture in picture:** right-click a clip and choose *Picture in picture*, or use the corner presets in the Video tab.
- **Adjustment layers:** drop an effect or filter on an empty part of a track to apply it to everything below.
- **Zoom to area:** drag a box over the preview and the clip smoothly zooms into it and back out, like pointing at a menu in a screen recording. Each clip can have several zooms, each with its own start, length and ease.
- **Shapes:** show any video or photo as a rectangle, a rounded rectangle or a circle, with an outline in any color.
- **Animation:** 14 entrance and exit motions and 9 continuous ones (Ken Burns, pan, pulse, float, shake…).
- **Speed** from 0.1× to 8×, freeze frame and color correction (exposure, contrast, highlights, shadows, temperature, tint, hue, vignette, sharpen).

## Recording and captions

- **Record your screen** (Tools › Record screen, <kbd>Shift</kbd>+<kbd>R</kbd>, or the screen button above the timeline). Your desktop asks which screen or window to share. Add a webcam and it lands as a round, outlined bubble in the bottom-right corner; your microphone goes on its own audio track, marked as Voice. Current can hide itself while you record; stop from its floating panel, with Space, or with the stop button your desktop shows in the top bar. Recordings are saved in `~/Videos/Current recordings`.
- **Automatic captions** (Tools › Generate captions, or the **CC** button above the timeline). Speech is turned into captions on this computer with whisper.cpp, in 17 languages or detected automatically; nothing is uploaded. The speech model (60 MB, or 190 MB for the most accurate one) downloads once and is checked against its published checksum. Each caption appears as its words are spoken: word times come from whisper's alignment and are matched to the sound, so captions leave during pauses. Long sentences are split into even parts, so no word is left on its own. Captions use any subtitle style (Word Highlight lights up each word as it is spoken), and sit on their own Captions track.
- **Edit captions** fixes wording line by line, deletes lines and changes the style of all of them. Each caption is also a normal title you can move, retime or restyle.
- **Show captions** always on screen (burned in), as an `.srt` caption file saved next to the exported video for viewers to turn on, or both. Choose in the Tools menu, the captions window or Export.

## Brand kits

Save your colors, a heading font, a logo, your company name and initials as a brand kit. Keep as many kits as you like, pick the one in use from the Brand menu or the button in the top bar, or switch branding off entirely. While a kit is on, the titles, stickers and sequences you add take its colors and font (whites, blacks and grays stay, so text stays readable), the library previews show your look, and the Monogram intro and lower third use your initials. **Apply brand** recolors clips you already added, and **Add logo at playhead** puts your logo in the corner.

## Editing with Claude

Ask Claude to edit the project you have open. For example: "make a 60-second travel recap from my clips, upbeat, with captions", or "cut the long pauses and add the Boarding Pass intro". Claude builds or changes the video while you watch, and the top bar shows when it is working. There are two ways in:

- **The Assistant panel in Current** (the speech-bubble button in the top bar). Paste your own Claude API key once; requests are billed to that Claude developer account. A small edit usually costs a few cents, and a first cut about a dollar. The panel lists each step Claude takes, then what it changed and what it used, with **Undo all of this**. The key is kept encrypted with your system's keyring.
- **Claude's own apps, with your Claude plan.** Turn on **Tools › Assistant › Let Claude edit in Current**, then ask in Claude's desktop app or Claude Code.

Either way:

- **A first cut from your own media.** Add your videos, photos and sound to Project Media. Claude looks through them, picks and orders the best moments, trims them, and adds an intro and outro, titles, music, transitions and captions. In the panel, press **Make a first cut…** and say what the video is (length, mood and what to include are optional). In Claude's apps, pick the ready-made **First cut** prompt, or just describe the video.
- **Undo takes it back.** Changes Claude makes close together undo in one step, and anything you change by hand in the meantime stays its own step.
- **What Claude sees:** what you ask, the project outline (clip and file names, times, texts and captions), transcripts of what is said, and the still frames it asks to see. Your video and sound files stay on this computer: shot changes, dark, blurry and shaky stretches, quiet parts and transcripts are all worked out here. Claude can't export, save or delete files. See [Privacy](#privacy) for where that goes.
- **Setting it up:**
  - **Claude's desktop app:** in the Assistant window, **Save the connector file** and open it with Claude's desktop app.
  - **Claude Code:** the Assistant window shows a one-line command to copy.
  - **Other apps that take connectors:** the window shows the configuration to copy.
- Claude uses your own Claude account: your plan through Claude's apps, or your developer account through your API key in the panel. Current never signs you in to Claude.

## Audio

![Audio tools](docs/screenshots/audio.png)

- **Record a voiceover** (<kbd>R</kbd>, or the microphone button above the timeline): pick your microphone and check its level, set a countdown (3 seconds unless you change it, 0 to start at once), then talk while the video plays from the playhead. A small panel shows the time, the level and **Stop recording**; drag it anywhere so it doesn't cover the picture. Space also stops. The take lands on a free audio track where you started, and is saved as a WAV file in `~/Videos/Current voiceovers`.
- Volume up to 400%, fade in and out, mute per clip or track, and **Normalize loudness** (peaks to −1 dB).
- **Noise removal** (light, medium, strong): spectral gating that learns the noise floor from the quietest parts of the clip and removes hum, hiss, fans and room tone.
- **Voice and effect presets:** voice enhance, podcast voice, telephone, old radio, megaphone, echo, small room, concert hall, cathedral, underwater, next room, bass boost, robot and lo-fi, each with a dry/wet mix.
- **Equalizer** (bass, mid, treble), low-cut filter and compressor.
- **Auto-ducking:** music dips while someone is talking and comes back up in the pauses. Every sound clip is marked Voice, Music or Sound effect (Current guesses: voiceovers, recordings and video sound are voice); music clips added from now on duck by default, by 12 dB unless you change it.
- **Remove pauses:** cut the quiet stretches out of a voiceover or talking-head clip in one go. A preview shades what will be cut; later clips on the same track move up to close the gaps.
- Split audio clips like any other clip, and **Detach audio** from a video to edit it on its own track.
- Speed changes keep the natural pitch.

## Install on Windows and macOS

Download from the [2.0.2 release](https://github.com/webhookstudios/current/releases/tag/2.0.2).

- **Windows (64-bit):** run `Current-2.0.2-windows-x64-setup.exe`. The installer is not code-signed, so if SmartScreen warns you, choose **More info**, then **Run anyway**.
- **macOS 12 or newer (Apple Silicon and Intel):** open `Current-2.0.2-mac-universal.dmg` and drag Current to Applications. The app is not notarized by Apple, so macOS blocks the first launch. Try to open it, then go to **System Settings → Privacy & Security** and choose **Open Anyway**.

## Install on Ubuntu

The Current 2.0 package is for Ubuntu 26.04 LTS on x86-64 PCs. Current needs a WebGL 2-capable GPU. APT installs the runtime dependencies, including FFmpeg.

Download `current_2.0.2_amd64.deb` from the [2.0.2 release](https://github.com/webhookstudios/current/releases/tag/2.0.2). Open a terminal in the download folder and run the following command.

```bash
sudo apt install ./current_2.0.2_amd64.deb
```

Open **Current** from the apps menu. To remove the package, run `sudo apt remove current`.

## Using it

| To do this | Do this |
|---|---|
| Start a project | Pick an aspect ratio (16:9 widescreen, 9:16 vertical, 1:1 square, 4:5 portrait, 4:3 classic or 21:9 cinema) and click **New Project** |
| Add media | Click **Import**, or drop files on the library or straight onto the timeline |
| Add a template | Drag it to a track, or hover and click **+** |
| Add a transition | Drop it on the cut between two clips (or on a clip's start or end to fade from or to black) |
| Apply an effect or filter to one clip | Drop it on the clip |
| Edit a clip | Select it and use the panel on the right, or right-click it (or open the **Clip** menu) for everything you can do to it |
| Crop a clip | Select it, open **Crop**, and drag the handles in the preview |
| Key out a green screen | Put the clip on a track above the background, crop off anything the screen does not cover, then **Green Screen → Remove background color** |
| Add an intro or outro | Open **Sequences** and click **+** (intros go first, outros go last). In News, Gaming and Travel they sit under their own headings |
| Add a mid-roll | Put the playhead where it should go, open **Sequences › Education**, **Professional**, or a mid-roll in **News**, **Gaming** or **Travel**, and click **+**: the clip under the playhead is split and everything after it moves along |
| Set a countdown | Add **Sequences › Education › Activity Timer**, select its title and type a time in **Timer length** (like 1:00, 5:00 or 10 min): it counts down in real time and anything after it moves along |
| Record a voiceover | Put the playhead where it should start, press **R** (or **Tools › Record voiceover**, or the microphone button above the timeline), pick your microphone, then **Start recording**. Press **Stop recording** or Space when you're done |
| Record your screen | Press **Shift+R** (or **Tools › Record screen**), choose a webcam and microphone, press **Start recording**, then pick the screen or window |
| Add captions | **Tools › Generate captions**, choose the language and style, and how to show them; fix any line in **Tools › Edit captions** |
| Use your brand | **Brand › Brand kits…**, make a kit, and switch it on |
| Zoom into part of a clip | Select it, **Clip › Zoom to area…**, **Add zoom at playhead**, and drag a box over the preview |
| Tighten a voiceover | Select it, **Clip › Remove pauses…** |
| Clean up a voice | Select the clip, **Audio → Noise removal**, then try **Voice Enhance** |
| Export | Click **Export**, pick a format, resolution, frame rate and quality |

Hover any button to see what it does; a greyed-out one also says what to select first. Press **?** in the app for all keyboard shortcuts, and see **Help › What’s new** for the newest features and where to find them.

## Build and test on Ubuntu

Install a current stable Rust toolchain and the build dependencies. Run these commands from the [2.0 source checkout](https://github.com/webhookstudios/current/tree/2.0.2).

```bash
sudo apt install build-essential pkg-config libssl-dev libdbus-1-dev libgtk-3-dev libwebkit2gtk-4.1-dev libsoup-3.0-dev ffmpeg xz-utils
cargo build --manifest-path rust/app/Cargo.toml --locked --release
bash rust/scripts/build-deb.sh
```

The Ubuntu package is written to `dist/`. To run the build from the checkout, use `rust/app/target/release/current`.

Generate the test media and run the editor smoke test from a desktop session.

```bash
bash tests/make-media.sh
rust/app/target/release/current --selftest=tests/smoke.js
```

The [release smoke runner](rust/scripts/release-smoke.py) exercises editing, project save and reopen, and export. The desktop shell uses Rust and Tauri. WebGL and Canvas composite the picture, Web Audio mixes the sound, and FFmpeg decodes source media and encodes exports.

## Support

Report installation, editing, or export issues on [GitHub Issues](https://github.com/webhookstudios/current/issues). Include the Current version, Ubuntu version, and steps to reproduce the problem. Keep private project media out of public reports.

## Privacy

Current has no accounts, analytics or tracking, and sends nothing to webhookstudios. Your projects, media and settings stay on your computer. Current goes online only:

- **The first time you make captions,** to download the speech model (60 MB, or 190 MB for the most accurate one) from Hugging Face. It is checked against its published checksum. The speech itself is heard on your computer.
- **When you use the Assistant,** to reach Claude, which Anthropic runs:
  - **In the panel,** Current sends Anthropic what you ask, the project outline (clip and file names, times, texts and captions), transcripts of what is said, and the still frames Claude asks to see, using your own API key. Anthropic handles this under your API agreement with them ([Commercial Terms](https://www.anthropic.com/legal/commercial-terms), [Usage Policy](https://www.anthropic.com/legal/aup)) and its [Privacy Policy](https://www.anthropic.com/legal/privacy).
  - **Through Claude's own apps,** the same information goes to Anthropic through that app, under your Claude plan's terms and Anthropic's Privacy Policy.
  - Your video and sound files are never sent, and webhookstudios never sees any of it. You can stop Claude looking at frames in the panel's menu.
- **The API key** is kept encrypted with your system's keyring (the Keychain on a Mac), in Current's settings folder (`~/.config/Current` on Ubuntu, `~/Library/Application Support/Current` on a Mac), and is sent only to Anthropic. **Remove API key** in the panel's menu deletes it.

## License

GPL-2.0-or-later, with a [plugin exception](LICENSE-EXCEPTION.md): plugins that use only Current's plugin interface can carry their own license. Bundled fonts are under the SIL Open Font License 1.1, except DejaVu Serif (its own free licence, `src/fonts/LICENSE-DejaVu.txt`). The Windows and macOS installers include FFmpeg (GPL) and whisper.cpp (MIT). The Ubuntu package uses the system FFmpeg and lists bundled component notices in `/usr/share/doc/current/copyright`.

Claude is a trademark of Anthropic, PBC. Current is an independent app, not made or endorsed by Anthropic.
