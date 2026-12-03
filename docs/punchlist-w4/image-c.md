# Wave 4 - image-c lane (Image Trace: Depth Contours, Dither Marks)

## Built
- **Depth Contours** tone style (`depthportrait`, label "Depth Contours"). Closed contours of a height field, like a relief map of the picture.
  - Height comes from a **16-bit PNG depth map** or, with no map, from the photo brightness (bright = high). `Vectura.DepthPng` (`src/core/tone/depth-png.js`) is a small sync PNG reader with its own inflate. It keeps the full 65536 steps, because the browser canvas squashes a 16-bit PNG to 8 bits. It reads grey, RGB, grey+alpha and RGBA at 8 or 16 bits, no interlace. A bad file gives a note ("using the photo brightness instead") and never an empty plot.
  - The map is stretched over the picture rectangle (bilinear). White is near and high; `Flip Near And Far` reverses it.
  - `Photo Relief` (`reliefMix`) mixes the photo brightness into the depth, so dark pulls the height down. `Relief Limit` caps the height: the top becomes a flat plateau with no lines.
  - `Sea Level` leaves everything below it blank. The line at the sea level is the coastline (`meta.role = 'coast'`); `Draw Coastline` turns it off. `Smallest Island` drops specks of land and tiny loops (`ContourTrace.removeSmallIslands` and `dropSmallLoops`).
  - `Contour Count` levels are spread from sea level to the highest land (or the relief limit), so a map with a small height range still fills its levels.
  - `Shadow Contours` add extra contours of the photo darkness above `Shadows Start At Tone`. They are traced after the height lines and kept the pen clamp away from them (`meta.role = 'shadow'`).
  - `Second-pen Every Nth`, `Nth-contour Pen` and `Coastline Pen` reuse `Vectura.IndexContour`, as the Contour style does: every Nth height contour and the coastline get `meta.penId`.
  - Reuses `Vectura.ContourTrace` (`boxBlur`, `traceLevels`, `removeSmallIslands`, `createClearanceIndex`). Budgets: grid cap (note names Detail) and point cap (note names Contour Count / Detail).
- **Dither Marks** tone style (`dithermarks`, label "Dither Marks"). A pattern-filled halftone: one mark per cell on a square grid.
  - `Mark Choice`: Ordered threshold (Bayer 8x8), Error diffusion (Floyd-Steinberg, serpentine) or Tone-sized halftone (every cell above `Blank Below Tone`, mark area follows tone).
  - `Mark`: circle, square, dot (one pen tap: a 2-point stroke with the same point twice), angled line, x, plus. `Mark Angle` turns the line and the square.
  - Rows plot left to right, then right to left, top to bottom. Mark size is capped at the cell size less the pen clamp, so marks never touch. `Cell Size` is raised when the mark cap is hit (note names Cell Size).
- **Depth map control.** A `file` control type in the Image Trace style panel (`Depth Map (16-bit PNG)` with Choose, Replace and Clear). It stores the PNG as a data URL in the stack entry params (`depthPng`), so it saves with the project.
- Four presets in `user-presets/imageTrace/`: depth-contours-relief (photo source, so it needs no map), dither-ordered-circles, dither-diffusion-dots, dither-sized-plus.

## Files touched
New: `src/core/tone/depth-png.js`, `src/core/tone/styles/depth-portrait.js`, `src/core/tone/styles/dither-marks.js`, `tests/unit/tone/w4-image-c-depth-dither.test.js`, four `user-presets/imageTrace/*.vectura`, `docs/punchlist-w4/shots/image-c-*.png`, this note.
Shared (additive, `w4-image-c` blocks): `index.html` (3 script tags), `src/ui/panels/image-trace-panel.js` (META block, `file` type in `paramDefs` and in the control renderer), `src/config/user-presets.js` (generated). `image-trace.js` is not touched.

## CHANGELOG lines
- Added Depth Contours to Image Trace: closed relief contours from a 16-bit PNG depth map (read at full precision) or photo brightness, with photo relief, relief limit, sea level, coastline, island filter, shadow contours and a second pen for every Nth contour and the coastline.
- Added Dither Marks to Image Trace: ordered, error-diffusion or tone-sized halftone with one mark per cell (circle, square, dot, angled line, x, plus), plotted row by row.

## README lines
- Image Trace tone styles: Depth Contours (depth-map relief portrait) and Dither Marks (pattern halftone) join the list.

## Help guide text
Depth Contours draws a relief map of the picture. Choose a 16-bit PNG depth map (white is near) with Depth Map; with none, it follows the photo brightness. Sea Level leaves the low background blank, and the coastline is its own line. Raise Smallest Island to drop specks. Photo Relief mixes the photo darkness into the depth, and Relief Limit flattens the top. Shadow Contours add extra lines in the darks. Set Second-pen Every Nth and a pen to draw every Nth contour and the coastline with a second pen. Dither Marks fills the picture with one mark per cell: Ordered threshold and Error diffusion mark or skip each cell; Tone-sized halftone makes the mark bigger in the darks. Pick a mark (circle, square, dot, line, x, plus). Marks plot row by row. If a message appears, raise the control it names.

## Shortcuts
None.

## Known gaps
- The depth map is stretched to the picture rectangle; it is not cropped or aligned separately from the photo.
- The depth PNG is stored as a data URL in the layer params: a big map makes a big project file and each undo step copies it. A shared image store (like `ImageCodec`) would fix that.
- Only non-interlaced, non-palette PNG. A 16-bit file saved with an alpha-only or palette mode shows a note and falls back to the photo.
- The depth decode runs on the main thread (a 4k x 4k map takes a moment on first use; it is cached for the next regeneration).
- Shadow contours come from the photo tone only (not from the depth map).
- Depth contours have no Web Worker path.
- Dot marks are 2-point strokes with equal points: a plotter driver that drops zero-length strokes will skip them. Check with your driver; the pen-tap path is the standard dot form.
- Dither: no screen angle, no hex stagger, no per-mark jitter.
- The real depth-map workflow was checked with a synthetic 16-bit dome, not with a map from a depth-estimation tool.

## PRH ideas
- A worker for the depth decode and contour trace on large maps.
- Align or crop the depth map separately from the photo; a depth-map preview in the panel.
- Stipple-like jitter and hex stagger for Dither Marks; blue-noise threshold matrix as a fourth mark choice.
