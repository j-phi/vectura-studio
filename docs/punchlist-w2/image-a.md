# Wave 2 lane image-a: Image Trace tone styles

## What was built
Six new `Vectura.ToneStyles` for Image Trace (one file each in `src/core/tone/styles/`), all honoring the 1.45x pen spacing
clamp (`ToneStyles.minGapMm`), the tonal-mask style stack, and bounded work with notes that name the control to move.
- `continuous` (Continuous Line): one stroke. Tone-weighted jittered points, extra points in shadows (Shadow Starts /
  Shadow Passes), grid-accelerated nearest-neighbour tour, budgeted 2-opt (Tour Effort, deterministic work units plus a
  wall-clock valve), Gesture Looseness relaxation, then a Catmull-Rom spline (curve-fit to beziers by the layer).
- `burin` (Burin Engraving): parallel lines bent by the smoothed tone gradient (Relief Bend), swelling in shadows through
  up to 5 back-and-forth strands inside a tone-driven ribbon; strands alternate direction. Points pushed outside the picture
  end the run (no clamping onto the edge).
- `spiral`: stackable version of the Squiggle Spiral idea (the standalone layer is not a ToneStyle, so it could not join the stack).
- `radial`: rays from a centre, count follows tone, angular gap never below the clamp.
- `truchet`: tile arcs, 1-4 arcs per corner by tone level; tile size raised so arcs keep the clamp.
- `hilbert`: adaptive Hilbert curve, depth follows local tone; finest cell never below the clamp; Chaikin rounding.
Panel: labels/ranges for the new styles added to the `META` table in `image-trace-panel.js`; thumbnails appear automatically.

## Files touched
New: `src/core/tone/styles/{continuous-line,burin,spiral,radial,truchet,hilbert}.js`,
`tests/unit/tone/tone-styles-image-a2.test.js` (51 tests: registered, deterministic, darker = more ink, inside rect, bounded),
integration test added to `tests/integration/image-trace-app.test.js`.
Shared (small, additive, wrapped in `w2-image-a` comments): `index.html` (6 script tags after contour.js),
`src/ui/panels/image-trace-panel.js` (META block).

## CHANGELOG lines
- Added Continuous Line, Burin Engraving, Spiral, Radial, Truchet and Hilbert styles to Image Trace.

## README lines
- Image Trace styles now also include Continuous Line (one stroke), Burin Engraving, Spiral, Radial, Truchet and Hilbert.

## Help guide text
Image Trace style notes: Continuous Line draws the whole picture as a single stroke; raise Tour Effort for a tidier
line and Shadow Passes for darker shadows. Burin Engraving bends parallel lines with the picture's relief and thickens
shadows with extra strands. Spiral, Radial, Truchet and Hilbert follow tone with their own geometry. All keep lines at
least 1.45 times the pen width apart. No new shortcuts.

## Known gaps
- Continuous Line runs synchronously inside `generate` (bounded by an internal point cap (evenly subsampled, message names Point Spacing), effort units and a time valve); only the
  style thumbnails go through PreviewScheduler. No Web Worker yet.
- Continuous Line reads as a loose maze at default settings; tone contrast improves with lower Point Spacing.
- No new presets in `user-presets/imageTrace/`.
- Visual check used a synthetic photo-like image (no real photo in the repo).

## PRH hardening ideas
- Worker-based Continuous Line generation with progressive refinement.
- Tone-contrast exponent for Continuous Line point selection.
