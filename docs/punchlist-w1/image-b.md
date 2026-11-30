# image-b: four tone styles for Image Trace

## What was built
Four `Vectura.ToneStyles` styles, one file each in `src/core/tone/styles/`, registered through the documented
`ToneStyles.register(id, { label, defaults, generate(toneMap, params, rng) })` interface. All take a ToneMap and return
arrays of `{x, y}` points in mm. Every returned array also carries `.capped` (bool), `.message` (string naming the
control to change, empty when not capped) and `.stats`.

- `flow`: Jobard-Lefer evenly spaced streamlines. `flowMode` `contour` (follow iso-tone contours, falling back to `angleDeg`
  where tone is flat) or `angle`. Separation tightens with darkness; the collision distance never drops below 1.45 x pen width.
- `dots`: Bayer ordered dither on a staggered lattice; dot where tone > threshold. Optional `sizeByTone`. Dots are
  `meta.kind = 'circle'` closed loops. Pitch clamped so outlines keep 1.45 x pen width.
- `stipple`: variable-radius Bridson Poisson-disc, density linear in tone, optional relaxation, dot as tiny circle or `tap`.
- `scribble`: stipple points joined by a grid-accelerated nearest-neighbour tour, broken where the jump is too long, then a
  centripetal Catmull-Rom spline sampled densely. Uses `ToneStyles.poissonPoints` (exposed by `stipple.js`), so both files load.

Params (all have `defaults` on the registered style): flow `spacingMm, lightSpacingFactor, flowMode, angleDeg,
contourSmoothMm, toneCutoff, stepMm, minLengthMm, maxLines, maxPoints`; dots `spacingMm, dotSizeMm, sizeByTone, minDotSizeMm,
angleDeg, ditherSize, toneCutoff, maxDots`; stipple `minDistanceMm, sparseFactor, dotMode, dotSizeMm, relaxIterations,
toneCutoff, maxDots`; scribble `minDistanceMm, sparseFactor, maxJumpFactor, smoothness, stepMm, minPoints, maxPoints, maxSamples`.
All also read `penWidthMm`. Randomness: `rng.nextInt()` seeds a local mulberry32 (falls back to `params.seed`).

## Files touched
New: `src/core/tone/styles/{flow,dots,stipple,scribble}.js`, `tests/helpers/load-tone-styles.js`,
`tests/unit/tone/tone-styles-image-b.test.js`, this file. Shared: `index.html` (four script tags after the last `stroke-styles.js` tag).

## Integration notes
- `index.html` currently has the wave 0 block twice (two `stroke-styles.js` tags); the styles are loaded after the second one.
  If the first block is removed or reordered, keep the four tags after `stroke-styles.js`.
- The Image Trace style picker lists `ToneStyles.list()`; labels are Flow, Dots, Stipple, Scribble.
- Surface `paths.capped` / `paths.message` in the panel. Messages name "Spacing", "Min Distance", "Max Lines/Dots/Points".

## CHANGELOG lines
- Added four tone styles for Image Trace: Flow (contour-following streamlines), Dots (ordered-dither lattice), Stipple (weighted Poisson-disc), Scribble (continuous nearest-neighbor pen line).

## README lines
- Tone styles: Flow, Dots, Stipple and Scribble join Hatch as ways to render a picture's tones as pen strokes.

## Help-guide text
Flow draws evenly spaced lines that follow the shapes in the picture (or a fixed angle) and bunch up where it is dark. Dots
places a dither pattern of small circles. Stipple scatters dots, denser where it is dark. Scribble connects stipple points
into one continuous squiggly line. If a style stops early, a message names the control to raise or lower.

## Shortcuts
None.

## Known gaps
- Flow in contour mode on a hard-edged shape gives rings plus a fixed-angle interior (by design); no per-region angle control.
- Scribble is a greedy nearest-neighbor tour (no 2-opt), so it wanders; lines may cross.
- Dots only re-phases the dither matrix with the seed.
- Presets and the panel controls belong to the Image Trace lane (image-a).

## PRH hardening ideas
- Fuzz tone maps with NaN/extreme cell sizes and 1000 mm sheets with 0.02 mm pens for all four styles.
- Property test: no two flow lines closer than 1.45 x pen on random photos.
- Time budget guard (ms) in addition to the point caps for scribble on very large sheets.
