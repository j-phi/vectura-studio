# Wave 3 lane: fills-a (Fade fill, 2D fill styles, wave cap, movable centre, shared lattice)

## Built
- Fade fill (`Vectura.FadeFill`, `src/core/fills/fade-fill.js`): a "Fade" switch in the Paint Bucket for any fill type. Density ramps from Fade start % to Fade end % along an axis, with a Fade bias (-1..1; plus keeps the density near the start for longer). Method: each path gets a stable threshold from a golden-ratio sequence and survives where the local density is at or above it. Long lines end where the ramp drops below their threshold; a field of parallel lines thins evenly; dots and small rings are kept or dropped whole. Cuts are exact at the crossing. A sample budget stops fading early and the note names Density.
- 2D fill styles (`Vectura.Fills2D`, `src/core/fills/fills-2d.js`): eight new fill types for any closed shape (holes stay empty): Concentric (scaled copies of the outline toward the centre), Wave (capped), Organic stipple (relaxed blue-noise dots, seeded, optional Center bias), Rays (alternating long and short spokes), Scribble line (one continuous seeded random walk), Hilbert curve, Archimedean chords (chords between points of an Archimedean spiral, Chord skip), Octagram spiral (nested rotating {n/k} stars; Star points, Star step, Twist). Budgets (rings, rays, chords, stars, Hilbert order 8, stipple dots, scribble points) cap the work and add a note that names Density.
- Non-crossing amplitude cap (Wave capped): Waveform smooth, zigzag, square or noise; Phase per line; Amplitude; Frequency. With the cap on (default) the amplitude is lowered to the largest value for which neighbouring lines cannot touch (measured from the waveform and the phase step); a note names Amplitude and says so. "Let lines cross" turns the cap off.
- Movable fill centre: Concentric, Rays, Hilbert, Chords, Octagram and Scribble use `centerX/centerY` (default: shape centre). Drag the green crosshair on the canvas; it may sit outside the shape. The Fade axis (teal arrow) has two draggable ends. Drags write to every fill of the active batch, are one undo step, and the panel params follow, so later slider changes keep the point (`Vectura.FillHandles`, `src/core/fills/fill-handles.js`).
- Same center for all shapes + shared lattice: one switch. With it on, centre-based fills of every shape in the batch use one point (default: the document centre) and Hatch, V/D/Cross hatch and Wave capped anchor their rows to one global grid through that point, so rows line up across separate shapes at any angle.
- Glue: `Vectura.FillsW3A` (`src/core/fills/fills-w3a.js`) wraps `generatePatternFillPaths`. A fill with none of the new options set takes the original path untouched (`_w3skip` re-enters the original code; a unit test compares both byte for byte for 14 fill types on two shapes). `src/config/fills-w3a.js` extends `FILLS_GUIDED_CONFIG.PARAMS`, so the record, panel defaults, retarget map and adopt-from-fill need no extra edits.

## Files touched
New: `src/config/fills-w3a.js`, `src/core/fills/fade-fill.js`, `src/core/fills/fills-2d.js`, `src/core/fills/fills-w3a.js`, `src/core/fills/fill-handles.js`, `tests/unit/fills-w3a.test.js`, `tests/e2e/fills-w3a-handles.spec.js`, `docs/punchlist-w3/shots/fills-a-*.png`, this file.
Shared (small, wrapped in `w3-fills-a` comments): `index.html` (5 script tags), `src/core/algorithms/pattern.js` (dispatch hook in `generatePatternFillPaths`), `src/ui/fill-control-surface.js` (type options, `bucketOnly` / `visibleFn` / `rerender` row flags, 15 control rows), `src/ui/ui-fill-panel.js` (FILL_CAPS for 8 types), `src/render/renderer.js` (4 hooks: draw, down, move, up).

## CHANGELOG lines
- Added Fade to the Paint Bucket: density ramps from a start % to an end % along an axis you drag on the canvas, with a bias, on any fill type.
- Added eight 2D fill styles: Concentric, Wave (capped), Organic stipple, Rays, Scribble line, Hilbert curve, Archimedean chords and Octagram spiral.
- Added a non-crossing amplitude cap to Wave (capped) with smooth, zigzag, square and noise forms, a phase shift per line and a "Let lines cross" override.
- Added a movable fill centre (drag on the canvas, may sit outside the shape) and "Same center for all shapes", which also anchors hatch rows to one shared grid.

## README lines
- Fade fill, 2D fill styles (concentric, capped wave, organic stipple, rays, scribble, Hilbert, Archimedean chords, octagram spiral), movable fill centre and a shared lattice.

## Help guide text
"Fade: switch Fade on in the Paint Bucket, then drag the teal arrow on the canvas. Density goes from Fade start to Fade end along it; Fade bias moves the middle. New 2D fills: Concentric, Rays, Hilbert curve, Archimedean chords and Octagram spiral grow from a centre. Drag the green crosshair to move it, even outside the shape. Switch on Same center for all shapes to give every shape one centre and one hatch grid. Wave (capped) lowers the amplitude so lines never touch; turn on Let lines cross to use the full amplitude."

## Shortcuts
None.

## Known gaps
- The existing Radial, Spiral, Contour and Scribble fills do not read the movable centre; only the new centre-based types do.
- A canvas drag writes the same point or axis to every fill of the active batch (the bucket retargets the batch from its panel params), so a per-shape centre needs one pour per shape.
- The new types show as text buttons in the Fill type grid (no icons yet).
- Hilbert is capped at order 8 and clips one long polyline, so very dense Hilbert fills on large shapes show the cap note instead of finer cells.
- Pen down does not apply to the new fill types. Fade is not offered on the Type Fill tab or other hosts (Bucket only).
- The shared lattice anchors rows in document space, which holds while the fill is regenerated in place; a layer that is later moved by a transform moves its rows with it.
- Scribble line is one long stroke; very large shapes hit the point budget and the note names Density.

## PRH hardening ideas
- Icons for the eight new fill types and a live preview of the fade ramp.
- A per-shape centre mode (independent centres inside one batch).
- Optional ramp easing curves for Fade and a vertical-gradient preset.
