# Wave 3 - ink-a lane (pen-coverage compensation, stroke opacity profile)

## Built

1. **Pen-coverage compensation** (`Vectura.PenCoverage`, `src/core/pen-coverage.js`, config `src/config/pen-coverage.js`).
   - Model: parallel lines of laid width w at spacing s cover min(1, w / s). Laid width = the pen model's laid width on the paper (nib + bleed, `PenModel.resolveTraits`) times a calibrated gain per pen and paper.
   - `compensateSpacing(spacing, designWidth, effectiveWidth)` keeps the designed coverage on the real pen; `spacingFor(coverage, effWidth)` returns a spacing never below the clog floor (1.45 x effective width, the number Image Trace already uses) and says when it clamped; `maxCoverage()` is 1 / 1.45.
   - **Printable tone strip.** "Tone strip test" (Pen Studio, Lab action bar) adds a shape layer with three rows of ten patches for the pen and paper under test: Tune row (spacing falls from 2.2x to 0.55x the laid width, counting ticks above each patch), Designed row (coverage ramp 10-95 % at the nominal width, what an uncompensated style draws) and Compensated row (same ramp, effective width, clog floor). The studio adds the pen to the document if it is not there yet.
   - **Tune coverage.** After plotting, "Tune coverage" asks for the first patch of the Tune row where the lines merge into solid ink. The real width sits between that patch spacing and the previous one (geometric mean); the gain is saved per pen and paper in `localStorage` (`vectura.penCoverage`, outside any document, capped, clamped 0.5-3). Reset clears it.
   - **Use in Image Trace.** New layer switch "Compensate Pen Coverage" (`coverageComp`, default off). On: each style's spacing is scaled by effective / design width and the pitch floor and the style clamp use the effective width. Report `penWidthMm` is unchanged; `coverageEffMm` is added per entry.
2. **Stroke opacity profile** (`Vectura.StrokeOpacity`, `src/core/stroke-opacity.js`, config `src/config/stroke-opacity.js`).
   - Profiles: Linear (low to high, optional Reverse), Middle peak, Wave (N cycles, starts at low). Low and High 0-1.
   - Set per layer in Stroke options ("Opacity along stroke") or per path through `path.meta.opacityProfile` (meta wins). Layer field `opacityProfile` is saved in `.vectura` files, copied by duplicate, junk loads as none.
   - Ink-renderer preview: a profiled stroke is drawn as short butt-capped buckets whose alpha follows the profile (alpha quantised to 1/32, equal neighbours merged, 3 px buckets, at most 240 per stroke). Strokes without a profile take the unchanged code path. `InkRenderer.drawSample` paths accept `profile` too.
   - Machine metadata: SVG export writes `data-vectura-opacity="<kind>:<low>-<high>[x<cycles>][:rev]"` on every profiled path. `StrokeOpacity.depthAt(profile, t)` is the pen-depth mapping for a driver; `StrokeOpacity.stamp(paths, profile)` writes `meta.opacityProfile`.

Options off = identical: `tests/unit/ink/ink-a-off-identical.test.js` pins the sha256 of an ink-renderer `drawRun` call log and of Image Trace output, recorded on the base commit before any change.

## Files touched

New:
- `src/config/pen-coverage.js`, `src/core/pen-coverage.js`, `src/config/stroke-opacity.js`, `src/core/stroke-opacity.js`
- `tests/unit/ink/pen-coverage.test.js`, `tests/unit/ink/stroke-opacity.test.js`, `tests/unit/ink/ink-a-off-identical.test.js`
- `tests/integration/ink-a-w3.test.js`, `tests/integration/ink-a-w3-svg.test.js`
- `docs/punchlist-w3/ink-a.md`, `docs/punchlist-w3/shots/ink-a-*.png`

Shared (small, additive, `w3-ink-a` markers):
- `index.html` - two script tag pairs (config after `pen-studio.js`, core after `ink-mix.js`)
- `src/render/ink-renderer.js` - `strokeProfiled` / `drawProfiledItems`, a guarded branch in `drawRun`, `profile` in `drawSamplePaths`
- `src/core/layer.js`, `src/core/engine.js` - `opacityProfile` field (constructor, exportState, importState, duplicate)
- `src/core/algorithms/image-trace.js` - `compCtx` argument of `generateEntry` and its caller (inside `w3-ink-a` blocks; image-a owns the stack logic, take theirs and re-apply these two blocks on conflict)
- `src/config/defaults.js` (`imageTrace.coverageComp: false`), `src/ui/controls-registry.js` (one checkbox)
- `src/ui/panels/stroke-options.js` - one new row; `src/ui/export-svg-builder.js` - one attribute
- `src/ui/pen-studio/lab-view.js`, `src/ui/pen-studio/dialogs.js` - two buttons and the Tune coverage dialog
- `src/ui/skin/components.css` - one block at the end
- Not touched: `renderer.js`, paper code, pen-model files.

## CHANGELOG lines

- Added pen-coverage compensation: a printable tone-strip test in Pen Studio tunes the real laid width per pen and paper, and Image Trace can space lines for it so dark tones stop clogging.
- Added an opacity-along-stroke profile (Linear, Middle peak, Wave) in Stroke options, previewed in the ink renderer and written to the SVG as `data-vectura-opacity` for machine output.

## README lines

- Pens: "Pen Studio > Tone strip test / Tune coverage - plot a strip of tone patches, tell the studio which patch turned solid, and Image Trace (Compensate Pen Coverage) spaces its lines for the real laid width."
- Strokes: "Opacity along stroke (Linear, Middle peak, Wave) previews in the ink renderer and travels with each stroke as metadata."

## Help guide text

> **Pen coverage.** A pen lays a line wider than its nib, so dark tones fill in and clog. In Pen Studio pick a pen and paper, then Tone strip test. Plot the strip. In the top row, find the first patch where the lines merge into solid ink, then Tune coverage and choose that patch number. Turn on Compensate Pen Coverage in an Image Trace layer to space its lines for the real width. Tuning belongs to the pen and paper, not to the document.
>
> **Opacity along stroke.** Stroke options > Opacity along stroke. Linear fades each stroke from Low to High, Middle peak is faint at both ends, Wave repeats. The ink preview shows it. The SVG carries it on each path as `data-vectura-opacity` so a machine driver can map it to pen depth. Plain pens on plain paper show no preview (see Known gaps).

## Shortcuts

None.

## Known gaps

- Compensation is wired into Image Trace styles that expose `spacingMm`. Styles without a spacing control only get the clog floor. Other generators are not wired; `PenCoverage` is ready for them.
- Calibration is stored in the browser (per pen model, size, paper), not in the document. A shared file does not carry it.
- The Tune row relies on the user's eye for "first solid patch". Gain is clamped 0.5-3. No scan or photo input.
- Tone strip patches are horizontal lines only (angle is config `strip.angleDeg`, no UI).
- Opacity preview is ink-renderer only: a plain pen on no paper (legacy path) does not preview it. `renderer.js` was left alone because ink-b owns it this wave. Profiled strokes draw single-pass (no overlap darkening, no width wobble) with butt ends.
- Opacity profile has no per-path UI (metadata only) and no export beyond the SVG attribute: no HPGL/G-code/plot-simulation mapping yet.
- Visual: Playwright against `python3 -m http.server 8314` with system Chrome (bundled Chromium missing). Shots in `docs/punchlist-w3/shots/`.

## PRH ideas

- PRH: fuzz the `vectura.penCoverage` storage payload (huge, poisoned keys, NaN gains).
- PRH: property test, for random width, spacing and calibration, compensated predicted coverage never exceeds `maxCoverage`.
- PRH: plot simulation and time estimate could read `meta.opacityProfile` as pen depth (pressure) once a driver exposes it.
