# Wave 4 lane image-d: Flow direction fields, Superformula Marks

## Built
Most of the Flow direction-field menu already shipped in wave 2 (image-b): follow image edges, flowing noise, circles, rays, straight,
waves, "Bend Along Edges" share (`edgeBlend`), gap in pen widths (`gapPens`), clearance share (`clearance`) and seeds random / center-out / grid.
This lane adds what was missing and the new style.
- Flow gets the `petals` direction field ("Petal rings"): rings around the centre that swell into lobes, the level sets of
  r x (1 + depth x cos(k x theta)). New params `petalCount` (2-16) and `petalDepth` (0-0.9). Depth 0 equals Circles exactly.
  The Bend Along Edges share still blends the petal rings with image edges.
- New Image Trace style `superflower` (Superformula Marks): one closed Gielis superformula mark per grid cell (optionally staggered),
  sized by tone. Shape menu Flower, Star, Blob; Lobes / Points; Sharpness; Rings Per Mark (shrinking copies kept a pen gap apart);
  Smallest Mark; Random Spin; Blank Below Tone. The biggest mark stays 1.45 pen widths from its neighbours and inside the picture.
  Mark cap `maxMarks` raises the cell size and the note names Cell Size.
- Default Flow output is unchanged (legacy golden test passes; new params only act in `petals` mode).
- Presets: flow-petal-rings, superformula-flowers (`user-presets/imageTrace/`).

## Files touched
New: `src/core/tone/styles/superformula-marks.js`, `tests/unit/tone/tone-styles-w4-image-d.test.js` (11 tests),
`tests/integration/image-trace-w4-image-d.test.js` (2 tests), 2 presets, `docs/punchlist-w4/shots/image-d-*.png`, this note.
Shared (small, additive, `w4-image-d` marks): `src/core/tone/styles/flow.js` (petals case, 2 defaults, header text),
`src/ui/panels/image-trace-panel.js` (menu option, 2 flow controls, superflower META block), `index.html` (one script tag),
`src/config/user-presets.js` (generated).

## CHANGELOG lines
- Added a Petal rings direction field to the Image Trace Flow style (lobed rings with Petal Count and Petal Depth).
- Added Superformula Marks to Image Trace: flower, star and blob marks sized by tone, with optional inner rings.

## README lines
- Image Trace tone styles: Superformula Marks joins the list; Flow direction fields now include Petal rings.

## Help guide text
Flow draws evenly spaced lines along a direction field. Pick Direction Field (Image edges, Flowing noise, Circles, Rays, Straight,
Waves or Petal rings). Raise Bend Along Edges to pull any field toward the edges of the picture. Seeds sets where lines start.
Superformula Marks draws one flower, star or blob per cell; dark areas get bigger marks. Raise Cell Size if a message appears.
No new shortcuts.

## Known gaps
- Petal rings are level sets of a closed formula, not true petal outlines; the centre has a singularity like Circles.
- Superformula marks do not follow image direction; spin is random. Marks fit one cell, so they never overlap or merge.
- Live check used the built-in sphere source (the store image I set was not the displayed source); presets not tuned on real photographs.
- No Web Worker; main thread only (hundreds of marks draw instantly).

## PRH ideas
- Fuzz superflower with 0.02 mm pens and huge sheets against the mark cap.
- Mark sizes that follow local gradient direction, and tone-driven lobe count.
