# Wave 4: heatmap lane (ink build-up heat map)

## Built
- Shared module `Vectura.InkHeatmap` (`src/core/ink-heatmap.js`, config `src/config/ink-heatmap.js`). It counts how many passes touch each region of the sheet. A pass is one path; a path counts once per cell even when it doubles back, and a second path over the same cell counts again (so pen "passes" repeats and overlapping layers add up). A path's footprint is a band as wide as its pen. Cells are square (default 1 mm) and grow automatically so one map never holds more than 250,000 cells. Output is a `Uint16Array` grid plus `max`; `colorFor` / `toRGBA` map 1 pass to grey and 6 or more passes to purple.
- `computeAsync` runs the same self-contained function in a Web Worker (Blob URL) and falls back to the main thread when no Worker exists or it fails.
- Budget: above 600,000 segments the map refuses and the message names the Density or Resolution slider.
- Output simulation (`src/ui/panels/output-sim.js`): new "Ink heat map" toggle in the transport row and a legend entry ("1 pass to N+ passes"). The map is built from the plot job (real pen widths, repeated passes already in the path list) and drawn over the drawn ink, in paper coordinates.
- Canvas: View > Ink Build-up Heat Map toggle (checkmark) and a bottom-centre chip that restores with one click. `src/ui/ink-heatmap-view.js` builds the map from `engine.getRenderablePaths` and layer pen widths, caches it by a geometry signature, and redraws when the worker answers. Off clears the cache. Not saved in documents.
- Overlay only: no export module refers to the heat map (a test reads the SVG, plot-job, G-code and AxiDraw sources to check this).

## Files touched
New: `src/config/ink-heatmap.js`, `src/core/ink-heatmap.js`, `src/ui/ink-heatmap-view.js`, `tests/unit/ink/ink-heatmap.test.js`, `tests/integration/modals/ink-heatmap.test.js`, `docs/punchlist-w4/shots/heatmap-*.png`, this file.
Shared (small, additive, marked `w4-heatmap`): `index.html` (3 script tags, View menu item, chip), `src/render/renderer.js` (one line after the lights-off call), `src/ui/shell/menubar.js` (wire + chip), `src/ui/panels/output-sim.js` (toggle, legend, paint block, `setHeat` / `heatmap()` on the API), `src/ui/skin/components.css` (block at end).

## CHANGELOG lines
- Added an ink build-up heat map: grey for one pass to purple for six or more, shown from View > Ink Build-up Heat Map on the canvas and from the Ink heat map toggle in the Output simulation. View only; never exported.

## README lines
- Ink build-up heat map: see how many passes hit each region (pen widths and repeated passes counted), on the canvas and in the plot simulation.

## Help guide text
"Ink build-up heat map (View menu, or Send to Plotter > Simulate plot > Ink heat map) shows how many passes cross each part of the sheet. Grey is one pass. Purple is six or more. Use it to spot places where wet ink may pool or paper may wear. It is a view only: it is never saved and never exported. If the drawing has too many line segments, lower the Density or Resolution slider."

## Shortcuts
None.

## Known gaps
- Passes count paths, not time: two strokes plotted minutes apart count the same as two wet-on-wet strokes (the drying schedule models time; this does not).
- The count uses the pen's nominal width, not the laid width from the pen model or paper bleed.
- Cell test is the centre line within max(half pen, half cell) of the cell centre; at a 1 mm cell a 0.3 mm pen paints whole cells, so thin lines look wider than they are.
- The canvas overlay is source-over at 75 % opacity and covers ink beneath it; there is no opacity control or number readout under the cursor.
- The canvas map is rebuilt whenever the path signature changes; it is not incremental, and 3D scene layers use their renderable paths only.
- Sim heat shows the whole job, not only what has been drawn so far.

## PRH ideas
- Hover readout of the pass count under the pointer, and a threshold slider that highlights cells at or above N passes.
- Weight each pass by drying state (join with the drying schedule) for a "wet overlap" mode.
- Use the laid width from `PenModel.resolveTraits` per pen and paper.
- Export the map as a PNG for the plot log.
