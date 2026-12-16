# Film effects and Vector Ink

## Working with footage

Select a clip and open **Effects**. Apply a texture or a cinematic effect, then adjust **Strength** and the second control in the inspector. To treat several clips together, put the effect on an adjustment layer above them.

| Effect | Second control | What to look for |
| --- | --- | --- |
| Cotton Paper | Fiber size | Fine irregular fibers and a warm paper tone |
| 35 mm Grain | Grain size | Moving grain in the midtones, sampled at 24 Hz |
| Linen Weave | Thread size | Interlaced threads |
| Brushed Metal | Brush size | Directional lines and a cool metallic sheen |
| Offset Halftone | Dot size | A regular printed dot pattern |
| Highlight Halation | Radius | Warm spill around bright edges |
| Anamorphic Streaks | Reach | Horizontal reflections around small bright lights |
| Edge Dispersion | Spread | Colour separation toward the corners |
| Aperture Stars | Ray length | Six rays from concentrated highlights |
| Portrait Focus | Focus area | A sharp centre with softer edges |

Portrait Focus is centred on the frame and does not track faces. Sound Levels is a looping graphic and does not analyse audio.

## Adding vector artwork

Open **Stickers → Vector Ink**. Choose a preset or use **Import vector** to add a local SVG or Lottie JSON file at the playhead. Imported source is embedded in the project. The file size limit is 1 MiB.

- **Loop Arrow, Marker Circle and Ridgeline** animate a continuous stroke. Use **Custom SVG path** to paste a single path's coordinate data. Change the stroke, outline, draw time or direction in Style.
- **Field Compass, Focus Marks, Place Pin and Check Seal** use separate SVG shapes. Choose a layer cascade, wipe or immediate reveal. Open **Layers** to hide or recolour a shape. **One colour** overrides the individual colours until switched off.
- **Sound Levels** uses the Lottie shape renderer. Imported Lottie files start at their original playback rate. Change Speed, Loop or Reverse independently of the clip duration. Extend the clip to show more repeats.

### Supported file subset

For SVG, use a viewBox or numeric width and height, plain groups and paths, rectangles, circles, ellipses, lines, polygons or polylines. Use solid fills and strokes. The importer exposes individual painted shapes and limits artwork to 512 shapes. Convert text to outlines and expand referenced symbols before importing. Avoid stylesheets, filters, gradients, masks and external resources.

For Lottie, use self-contained 2D shape layers in JSON, up to 256 layers. Supported features include groups, rectangles, ellipses, Bézier shapes, solid fills and strokes, transforms and keyframes. Keep fills and strokes in the same group as their shapes. Precompositions, text, expressions, linked assets, masks, parenting, 3D, trim paths and other advanced operators are outside this subset. Check the preview against the original animation before exporting.
