# Wave 2 - image-b lane (Image Trace: portrait streamlines, topography)

## Built
- Flow style (extends the wave 1 `flow` tone style, no copy): direction field menu `flowMode` = contour (legacy tone iso-lines), edges (structure-tensor tangents), noise (flowing SimpleNoise), circles, rays, straight, waves; `angle` stays as a legacy alias with no edge blend. `edgeBlend` bends any pattern along image edges (weighted by edge strength). `clearance` (share of the local gap below which a line stops), `gapPens` (full-ink gap in pen widths, 0 = Line Gap), `turnLimitDeg` (max turn per mm; first step of each line is straight so halves join cleanly; only set on NEW Image Trace entries via `TONE_CONFIG.newEntryParams`, so saved layers without it draw exactly as v1.5.67), `seedMode` random / center-out / grid with `centerX/centerY`, noise scale, wave length/strength.
- Topography style (new): fast-marching Eikonal travel-time contours from a source point (`seedX/seedY`), speed from tone (`toneInfluence`), pen-safe spacing by construction (speed floor) plus a clearance check, background removal (`backgroundCutoff` + `minIslandMm2` island filter, contours clipped to the kept mask), level and point budgets that name Spacing / Detail.
- `Vectura.ContourTrace` (new reusable module): boxBlur, marching squares `traceLevel`, `smoothLine`, `removeSmallIslands`, `clipToMask`, `dropSmallLoops`, clearance index, `fastMarch`, `traceLevels`. The Contour style now uses it (behavior unchanged).
- Image Trace panel: select-type style parameters (Direction Field, Seeds) and labeled ranges for Flow and Topography.

## Files touched
New: src/core/tone/contour-trace.js, src/core/tone/styles/topography.js, tests/unit/tone/portrait-flow-topography.test.js, this note.
Shared: index.html (2 script tags, w2-image-b blocks), src/core/tone/styles/flow.js and contour.js (wave 1 files, extended), src/ui/panels/image-trace-panel.js (META + select control, w2-image-b blocks), tests/unit/image-trace.test.js and image-trace-styles.test.js (file lists gain contour-trace.js).

## CHANGELOG lines
- Image Trace Flow gains a direction-field menu (image edges, flowing noise, circles, rays, straight, waves), edge bending, turn limit, gap in pen widths and center-out/grid seeding.
- Added a Topography style to Image Trace: fast-marching contours from a source point with background removal.

## README lines
- Image Trace: portrait streamlines in six direction fields and fast-marching topography contours.

## Help guide text
Flow draws evenly spaced lines in the field you pick; Bend Along Edges pulls them toward the picture's edges. Topography draws contour lines of travel time spreading from a source point; dark areas slow the wave so lines bunch up. Raise Background Cutoff to drop light backgrounds, and Smallest Island to drop specks. If a message appears, raise the named control.

## Shortcuts
None.

## Known gaps
- Topography has a work budget (`maxWork`, grid cells x contour levels); a large picture such as A4 at default spacing gets wider contour spacing and a message naming Contour Spacing.
- The select-control render block in image-trace-panel.js (w2-image-b) duplicates the one image-a/other lanes added; after merge only one `d.type === 'select'` branch should remain (lead to dedupe).
- Hand-drawn guide curves as a field source are not implemented (needs a curve picker in the panel).
- Controls are not hidden per mode (all Flow sliders show for every field).
- Edges mode produces short fragments where the tensor field is isotropic (faces with soft shading); a larger Field Smoothing helps.
- Topography sources are a single point.

## PRH ideas
- Fuzz fastMarch with NaN/zero speeds and 1-cell grids; property test that Flow lines never come closer than clearance x gap on random photos.
