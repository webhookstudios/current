# Current quick-start guide

Use Current 2.0 on Ubuntu to put two clips on a timeline, try a transition, and export your first MP4.

## Open Current

Download the [Current 2.0 Ubuntu package](https://github.com/webhookstudios/current/releases/tag/linux-2.0.0) for Ubuntu 26.04 LTS on x86-64. In the folder containing the downloaded file, run the following command.

```bash
sudo apt install ./current_2.0.0_amd64.deb
```

Open **Current** from the apps menu. You can return to this guide from the start screen or the editor’s **Help** menu. The shortcuts below are for Ubuntu.

## Make your first cut

1. On the start screen, choose **16:9 Widescreen** for a landscape video or **9:16 Vertical** for a phone-first edit. Click **New Project**. To start with a layout, choose a card under **Start from a template**, such as **Process Reel**.
2. Click **Import** in the left library and choose two videos or photos. For a blank project, drag them next to each other on the main video track, **Track 1**. If you picked a starter template, drag your files onto its **Your clip** placeholders.
3. Try dragging the right edge of the last clip inward to shorten it without leaving a gap at the cut. To split inside a clip, select it, move the playhead to the cut, and press **Ctrl+B**. Press **Space** to play or pause, or drag the playhead to scrub.
4. Open **Transitions** on the left. Try **Professional › Column Reveal**, **Cinematic › Rack Focus**, or **Playful › Sticker Pop**. Hover over the card to preview it, then drag it onto the seam between two adjacent clips. Click the transition on the timeline to change its **Duration** in the right panel.
5. Click **Save** or press **Ctrl+S** to create a `.splice` project. Click **Export**, choose **MP4**, and select the resolution, frame rate, and quality. Click **Export** again and choose where to save the video. In **Export complete**, click **Play video** to check the first cut and final frame, or **Show in folder** to find the MP4.

## Customize the edit

- **Add a title or sequence.** Open **Titles** or **Sequences** and drag a card onto the timeline. Put a title on a track above your footage to show it as an overlay. Select the title to change its text on the right. When a template shows dashed boxes in the preview, select one to move, resize, rotate, or delete that piece.
- **Replace or reframe a photo.** Select a template clip with a photo slot. In **Photo** or **Photos** on the right, choose an imported image or click **Import photo…**. Open the slot’s **Crop** section and adjust **Zoom**, **Horizontal**, and **Vertical**.
- **Keep a style consistent.** After adding a design, look for **Suggested matches** in the relevant library tabs. Use **Preview on** to try supported cards against different sample footage or your own media before adding them.

## Adjust motion and sound

- **Animate an edit.** Select a clip and move the playhead to the place where the animation should begin. In **Transform** or **Volume**, click **Add keyframe**. Move the playhead farther into the clip, then change a value such as **Scale** or **Volume** to set another keyframe. Click a diamond on the timeline to jump to it.
- **Balance music and speech.** Add music from the **Audio** tab on a separate audio track. Select it and adjust **Volume**, **Fade in**, and **Fade out** in the right panel. Play the loudest section and lower levels if the preview meter shows **CLIP**.
- **Remove a section and close the gap.** Split around the section, select it on the main track, and press **Shift+Delete**. This closes the same interval on unlocked tracks. Lock any track you want to keep in place before using ripple delete.

## Reopen, recover, or relink

- **Reopen a saved edit.** Pick it under **Recent projects** or click **Open Project** and select its `.splice` file. Keep the original media files available. If their locations change, use **Relink missing media…**.
- **Recover unsaved changes.** If the start screen shows **Recover unsaved changes**, click **Recover** on the draft you want. Review it and click **Save** to keep the recovered edits.
- **Reconnect moved media.** If Current flags a missing file, choose **File › Relink missing media…**. Click **Locate…** next to a file and select the moved original. Current checks that folder for other missing files with matching names. Locate any remaining files manually, then click **Done** and save the project.

## Two optional tools

- **Captions** are available under **Tools › Generate captions**. Read through them in **Tools › Edit captions**. In **Export**, choose on-screen captions, a separate `.srt` file, or both.
- **Assistant** can propose a first cut after you import your media. Open its panel and choose **Make a first cut…**. To use an Ollama model, select **Local model (on this computer)** in **Assistant settings**.

Press **?** in the editor to see all keyboard shortcuts. See the [release notes](../RELEASE-NOTES.md) for what changed in 2.0 and which platforms are available.
