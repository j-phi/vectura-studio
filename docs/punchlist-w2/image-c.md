# Wave 2 lane image-c: Smart Trace

## What was built
- `smartTrace` layer type ("Smart Trace", category Image). Chosen as its own algorithm rather than an Image Trace mode: Image Trace is
  tone -> hatch strokes with a style stack, while Smart Trace emits closed bezier outlines (one pen per colour) or centre-line strokes with a
  different control set and a worker pipeline.
- Shapes mode: box-average downsample (long side 480), deterministic k-means (k-means++ from a fixed LCG) to 2-16 colours, background
  cluster (owner of the raster border) optionally skipped, per-colour mask blurred and traced with marching squares, even-odd holes (hole
  rings flagged), speckle/sliver filter, RDP simplify, dense-contour corner detection (local maxima of turning angle), least-squares
  (Schneider-style) bezier handle fit; corners stay sharp. Each colour goes on its own pen when the document has more than one pen.
- Centre-line mode: threshold (with Invert), speckle removal, Zhang-Suen thinning, skeleton graph, spur pruning by length, smoothing, open beziers.
- Controls: Mode, Colors, Skip Background Color, One Pen Per Color, Threshold, Invert, Speckle Filter (mm^2), Corner Threshold, Smoothing, Prune Length.
- Heavy trace runs in `src/core/trace/smart-trace-worker.js` through `Vectura.PreviewScheduler` (worker adapter, latest wins, terminate on
  supersede). `generate()` returns a 128 px draft at once and the app regenerates when the full result lands. Without Worker (file://, tests) it runs sync.
  Budgets: 3000 rings, 40000 nodes, 3000 strokes; a chip note names the slider (Speckle / Colors / Prune Length).
- Built-in logo sample (ring, disc with plus hole) shows until a picture is chosen. Presets: Logo 4 Colors, Two Color Sharp, Line Drawing Centre-line.

## Files touched
New: `src/core/algorithms/smart-trace.js`, `src/core/trace/smart-trace-core.js`, `src/core/trace/smart-trace-worker.js`, `src/config/smart-trace.js`,
`user-presets/smartTrace/*`, `tests/unit/smart-trace.test.js`, `tests/integration/smart-trace-app.test.js`.
Shared (small, additive, `w2-image-c` blocks): `index.html` (3 script tags), `src/config/defaults.js` (smartTrace defaults),
`src/config/descriptions.js`, `src/config/start-page-picks.js`, `src/ui/controls-registry.js` (controls + `PRESET_CONTROL_SYSTEMS`),
`src/ui/icons.js`, `src/config/user-presets.js` (generated), `tests/integration/morph-all-algorithms.test.js` (added `smartTrace` to ALGO_TYPES).

## CHANGELOG lines
- Added Smart Trace: turns a logo or line drawing into editable bezier vectors, as color-quantized filled shapes (one pen per color, holes kept) or single-line centre-line strokes.
- Smart Trace runs in a background worker with an instant low-resolution draft, and has Colors, Threshold, Speckle Filter, Corner Threshold, Smoothing and Prune Length controls.

## README lines
- **Smart Trace** (Image): bitmap to editable vectors. Shapes mode (k-means colors, smooth beziers, sharp corners, holes) or Centre-line mode (thinning, pruned skeleton strokes).

## Help-guide text
Smart Trace: choose a picture (best with logos and line drawings). Shapes mode reduces it to the number of Colors you pick and draws each
color as closed outlines on its own pen, so fills can fill them; raise Speckle Filter to drop specks and lower Corner Threshold to keep more
sharp corners. Centre-line mode draws one line down the middle of dark strokes; Threshold sets what counts as dark and Prune Length removes short spurs.
No new keyboard shortcuts.

## Known gaps
- Click-to-prune (stretch) not built; prune is by length only.
- Centre-line curves follow the pixel skeleton and can look slightly wobbly on thick strokes; raise Smoothing.
- The Picture control reuses the shared `imageUpload` row, whose empty-state text says "Built-in sphere"; Smart Trace shows a built-in logo instead.
- Palette colors per layer type (`defaults.js` palettes) are not added; Smart Trace uses the default layer color.
- Traced raster is capped at 480 px on the long side; very fine line art loses detail.
- Per-colour pens use pens in document order (colour index modulo pen count), not a nearest-pen-colour match.

## PRH ideas
- Match each traced colour to the nearest pen color; panel readout of colors with swatches and shape counts (the report data is already exposed via `Vectura.SmartTrace.reportFor`).
- Click-to-prune on skeleton branches; photo mode (more colors with gradient-aware merging).
