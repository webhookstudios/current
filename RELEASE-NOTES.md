# Current 2.0.2

**Ubuntu 26.04 LTS (x86-64) · Windows (64-bit) · macOS 12 or newer (Apple Silicon and Intel)**

## New in 2.0.2

- **Windows installer:** now includes the licences for the FFmpeg and whisper.cpp programs that come with it. Nothing else in the app has changed.

## New in 2.0.1

- **Shared themes.** Open **View → Themes** to choose a theme or accent. Enable **Apply to all apps** to sync with other Sedge apps, or choose **Manage in Grove** to open its Appearance page.
- **Title editing.** Switching between text boxes takes one click, and typing stays in the field.
- **Starter clips.** Drop a video or photo onto a **Your clip** block to fill that slot. Longer videos trim to fit. Shorter videos hold their final frame for the remaining time.
- **Video thumbnails.** Imported videos use decoded frames for their thumbnails, including when a saved project is reopened.

## From Current 2.0

## Templates and transitions

- Start with refreshed templates such as **Product Launch**, **Process Reel**, and **Birthday Photo Album**. Many library cards preview on themed photography or footage. Use **Preview on** to see supported items against your own media.
- **Suggested matches** shows pieces from the same visual family as designs you’ve used in the project. You can find a matching chapter card, caption, or outro from its own tab.
- The transition library has **113 choices**, including **22 additions**. The former Essential transitions are now in **Basic**. **Professional** and **Cinematic** each have 10 options, and every built-in category has at least five. Try **Column Reveal** for a clean editorial cut, **Rack Focus** for an optical transition, or **Sticker Pop** for a playful one.
- Edit pieces of supported templates individually. Move, resize, rotate, or remove a line of text or a graphic. Replace template photos and crop them inside their frames. Supported travel templates let you change route endpoints and stops. Weather Forecast lets you choose each day’s weather icon.
- Use animated mattes and motion blur, add film grain or highlight halation, and import supported SVG or Lottie artwork through **Vector Ink**. [Film effects and Vector Ink](docs/film-and-vector-ink.md)

## Timeline, playback, and audio

- Trimming snaps to frames and stops at adjacent clips. Ripple delete on the main track closes the gap across unlocked tracks so footage, titles, and audio stay aligned.
- Add keyframes to animate position, scale, rotation, opacity, or volume. Use the timeline diamonds to jump to a keyframe.
- Playback waits for the requested picture, holds audio while you scrub, and prepares incoming footage before a cut or dissolve. The preview includes a peak reading in dBFS and a clipping indicator. Overlapping audio fades use the same gain curve in preview and export.
- The two shots in a transition decode independently, reducing preview stalls while the incoming shot loads.
- MP4 export preserves freeze frames, the final source picture, and a final partial timeline frame. Audio streams with a delayed start keep that offset.

## Save and recover projects

- Save your edit as a `.splice` project, then reopen it from **Recent projects** or **Open Project**. After an interruption, the start screen can offer a recovery copy of unsaved changes.
- Use **Relink missing media** to reconnect moved files while preserving timeline edits and crops. After you locate one file, Current checks the same folder for other matching filenames.

## Optional Assistant

Use the Assistant to draft a first cut or request an edit. Choose **Local model (on this computer)** in Assistant settings to use an Ollama model.

## Download and install

- **Windows:** run `Current-2.0.2-windows-x64-setup.exe`. It is not code-signed, so if SmartScreen warns you, choose **More info**, then **Run anyway**.
- **macOS:** open `Current-2.0.2-mac-universal.dmg` and drag Current to Applications. It is not notarized, so try to open it once, then choose **Open Anyway** under **System Settings → Privacy & Security**.
- **Ubuntu:** download `current_2.0.2_amd64.deb`, then run this from the download folder and open **Current** from the apps menu.

```bash
sudo apt install ./current_2.0.2_amd64.deb
```

**Testing:** the Ubuntu release passed editing, recovery, relinking, portrait export, and a longer 1080p mixed-media export. The Windows build passed the automated editing and export tests. The macOS editor has not been through automated testing. Captions, recording and the Assistant have not been tested on Windows or macOS.

**Included components:** the Windows installer includes a GPL build of FFmpeg from [BtbN/FFmpeg-Builds](https://github.com/BtbN/FFmpeg-Builds) ([FFmpeg source](https://github.com/FFmpeg/FFmpeg), [license](https://www.gnu.org/licenses/gpl-3.0.html)). The macOS app carries its FFmpeg license and source links inside it. Both include [whisper.cpp](https://github.com/ggml-org/whisper.cpp) (MIT).

Open **Quick-start Guide** from the start screen or **Help**, or read the [Quick-start guide](docs/quick-start.md) alongside the app. When an export finishes, **Play video** opens it in your default player.

Report issues on [GitHub](https://github.com/webhookstudios/current/issues).
