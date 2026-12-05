# Control audit (punchlist w4)

Branch `pw4/control-audit`. User report: on a Cellular Mosaic layer, the "Live" switch and the "Generate" button seem to do nothing. Request: explain them, then audit every algorithm panel control.

## What Live and Generate are

Cellular Mosaic is in `Vectura.HEAVY_ALGORITHMS` (`src/config/heavy-algorithms.js`). Every heavy algorithm gets a Live switch at the top of Algorithm Configuration (`src/ui/live-gate.js`, wave 1 foundation).

- **Live on** (the default). Every edit regenerates the layer at once. The Generate button is hidden, because there is never anything to apply.
- **Live off**. Edits are kept (and recorded for undo), but the canvas keeps its last result. The panel shows "Pending changes". **Generate** (or the G key with focus outside a text field) runs one regeneration. Switching Live back on also applies the pending edits once.
- The state is per layer and per session. It is not saved in the file.

What the user saw: the mechanism works (checked in the running app: with Live off, a Cells edit is held, Generate applies it, and switching Live on flushes it). The UI was misleading:

1. Switching Live off changed nothing visible except the knob. The Generate button appeared, but disabled (45 % opacity) because nothing was pending. There was no text to say why. So both controls "did nothing".
2. On a fast algorithm with Live on, there is nothing for Generate to do. That is correct, and the button is hidden in that state.

Fix (`src/ui/live-gate.js`, `src/ui/skin/components.css`):

- Live off with nothing queued now shows "Paused until Generate" beside the switch.
- When an edit is queued, the hint is replaced by "Pending changes", and Generate becomes enabled and highlighted. This behavior is unchanged.
- The Generate tooltip now gives the reason for its state: "Nothing to apply yet. Change a setting, then press Generate (G)" or "Apply the pending changes".
- The switch's accessible name now says what Live does.

Shots: `shots/control-audit-live-on.png`, `shots/control-audit-live-off-paused.png`, `shots/control-audit-live-off-pending.png`, `shots/control-audit-after-generate.png`.

Not changed (reported): with Live off and edits pending, SVG export and Save write the stale on-canvas geometry while the params hold the new values. Consider flushing pending layers before export.

## Method

`tests/helpers/control-sweep.js` adds a fresh layer of a type (factory defaults and preset applied). It then drives every control in `#dynamic-controls` through the DOM from the same baseline:

- range: set to about 73 % of its span, fire input and change;
- select: pick the next option;
- checkbox: toggle;
- radiogroup: click another option.

It compares `layer.params` with a hash of the whole document's geometry (coordinates, bezier anchors and primitive meta such as pens and dash patterns).

Each control gets one status:

- **ok**: params and output changed.
- **paramOnly**: params changed, output did not.
- **noParam**: nothing was written.
- **renderOnly** (browser run only): the canvas changed but the geometry did not.

The browser run (system Chrome, `http://localhost:8422`) covered every layer type: **1,095 controls across 54 types**. The committed test `tests/integration/control-sweep-roster-{1..5}.test.js` runs the same sweep in jsdom over 45 algorithm types. Scene-tree, group, shape, svgDistort and codeSketch are skipped, with reasons in `tests/helpers/control-sweep-roster.js`. Each control must be ok, or be listed with a reason in `tests/fixtures/control-sweep-expected.json` (166 entries; the seed is pinned to 4242 so results are repeatable). A new control that does nothing fails the test.

Not driven: the preset picker (the pw4/fix-preset-switch lane), "Add noise" and the other rack buttons (the pw4/fix-add-noise lane), and the Transform & Seed inputs. The Transform & Seed inputs were checked by hand on Cellular Mosaic.

## Cellular Mosaic (all ok after the fixes)

| Control | Status |
|---|---|
| Live switch, Generate button, G key | fixed (UI was silent, see above) |
| Cells, Relaxation, Variation (Seed), Clip To | ok |
| Variation (Seed) slider range | fixed (max was 9999, but new layers roll seeds up to 99999, so the thumb was pinned at the end and any drag threw the seed away) |
| Size Field, Size Ratio, Invert Field, Center X, Center Y | ok (Direction / Default Noise Scale are hidden by the mode switch, by design) |
| Gap Between Cells, Contours Per Cell, Contour Spacing, Fillet Radius | ok |
| Smoothing, Simplify | ok |
| Curves | fixed (re-rendered only; the curve fit is made at generate time, so the old fit stayed) |
| Reset to Defaults, Randomize, dice, seed input, per-control reset dot, slider double-click reset, value chip edit | ok |
| Locks | none on this panel (padlocks exist only on Harmonograph pendulums) |
| Add noise | not tested here (pw4/fix-add-noise lane) |

## Audit table: every control that is not plain "ok"

Statuses: ok / fixed / broken-not-fixed / no-effect-by-design. Counts per type are from the browser run after the fixes (controls, ok).

| Algorithm | Control | Status | Note |
|---|---|---|---|
| 24 types in jsdom (lissajous, wavetable, rings, topo, cellMosaic, flowfield, boids, grid, moire, truchet, conformal, diffGrowth, squiggleSpiral, waveInterference, marbling, rainfall, pendula, spirograph, pattern, scaleTess, lsystem, hyphae, noiseTorus, reactionDiffusion, ...) | Curves | fixed | toggle now regenerates |
| isoVoxel | Top / Left / Right / Shadow / Edge Pen, Top / Left / Right Face Tone | fixed | numeric option values were stored as strings, then snapped to the first option on rebuild ("Full" became "Outline only", every pen became Pen 1) |
| scaleTess | Fan Turn (hexFan mode) | fixed | same numeric-select bug |
| petalisDesigner | per-band sliders (Petal Scale, Bloom, Asymmetry, Cupping, Width Ratio, Tip Sharpness, Tip Rotate, Tip Curl, Base Flare, Base Pinch, Edge Wave) | fixed | editor opened on the empty inner band (innerCount 0); now opens on the populated band |
| petalisDesigner | Seed | fixed | first edit clamped the layer seed to 9999 |
| cellMosaic, diffGrowth, lsystem, reactionDiffusion, noiseTorus, codeSketch | Variation (Seed) | fixed | slider max 9999 vs seeds up to 99999 |
| wavetable | Line Gap (above 1) | broken-not-fixed | height is clamped to the frame, so 1 to 3 does nothing. Fix needs a slider-range or algorithm decision; saved files depend on it |
| rings | Ring Gap (above 1) | broken-not-fixed | overflow is rescaled back; same decision |
| 16 types (stitch, radialRays, halftone, imageWeave, isoVoxel, phylla, aperiodic, ...) | Smoothing / Simplify / Curves | no-effect-by-design | output is straight segments, circles or already-fitted curves, which the universal fit leaves alone. The control is still shown (showIf gap) |
| grid, halftone, phylla, terrain, topo, rings, moire, spiral, radialRays, flowfield, wavetable, rasterPlane | noise entry settings (Blend mode, Tile mode, Lacunarity, Gain, ...) | no-effect-by-design | single-layer blend, tile off, amplitude or influence 0, one octave; halftone ignores the rack unless Glyph mode is on (showIf gap) |
| wavetable | Edge / Vertical Dampening Amount, Thickness Progression | no-effect-by-design | gated by Threshold > 0 / Extra Passes > 0 |
| halftone / radialRays / shapePack / polyhedron | Offset Direction / Gap Law / Perspective / Hidden Faces | no-effect-by-design | gated by another value still at 0 or by mode |
| spirograph | Width, Height, Shape (oval) | no-effect-by-design | circle uses the smaller side; oval at 100/100 equals a circle |
| diffGrowth, flowfield, hyphae, shapePack | Boundary Size, Growth Iterations, Boundary, Max Steps, Max Branches, Max Count | no-effect-by-design | saturated: a budget is reached first |
| harmonograph, pendula | Settle Cutoff | no-effect-by-design | the default duration never settles |
| harmonograph, pendula | Reveal, Speed, Show Guides | no-effect-by-design | virtual-plotter playback and overlay, not layer params |
| spiralizer | Hidden Lines, Emphasize Outline, Simplify | no-effect-by-design | See-through forces hidden lines; outline mode None |
| topoform | Scene Lighting, Show Creases | no-effect-by-design | hatch off; sphere has no creases |
| rainfall | Noise Target | no-effect-by-design | the default noise entry is off |
| isoVoxel | Right Face Tone | no-effect-by-design | the default light already shades every right face |
| aperiodic | Outline (each edge once) | no-effect-by-design | off falls back to the outline, with a notice |
| rasterPlane, imageTrace, smartTrace | Map Type, image noise, Compensate Pen Coverage, residual stack, Speckle Filter | no-effect-by-design | needs a raster, paper type or stacked layer |
| text | signature, strikethrough, underline selects, Specimen guide overlay | no-effect-by-design | features off by default; overlay is a view preference. Weight loads a web font asynchronously |
| marbling | gesture-type picker | no-effect-by-design | picks the type for "Add Gesture"; not a param |
| pattern | designer selection, gap tolerance, Filter, Remove seams | no-effect-by-design | Pattern Designer editor state |
| petalisDesigner | jitter, drift, ring spacing, center density, center-modifier settings | no-effect-by-design | gated by values at 0 or a single populated ring |
| scene3d (browser run) | tone thresholds and coverage, crease/hidden edge pen and weight, Style mapper | no-effect-by-design (low confidence) | v2 tone model ignores the v1 thresholds; the default scene has no creases or hidden edges. Not in the committed sweep |
| sceneLight3d, sceneGround3d, booleanGroup3d (bare) | all | no-effect-by-design | a bare leaf has no scene group to draw through |

Nothing in the noise rack itself was found broken. Nothing in the sweep touched the Add Noise button or the preset picker.

## Root causes of the fixed controls

1. **Curves only re-rendered** (`src/ui/panels/algo-config-panel.js`). The toggle called `app.render()` for 2D algorithms on the assumption that curves were drawn at render time. The universal curve fit now runs in `engine.generate` (bezier anchors on `meta`), so the canvas kept the old fit. The toggle now always regenerates.
2. **Numeric select options** (`algo-config-panel.js`, select branch). `e.target.value` is a string. The rebuild compared it strictly with numeric option values, failed, and reset the param to `options[0]`. Options are now matched by string, and the option's own value is stored.
3. **Seed slider range** (`src/ui/controls-registry.js`, `src/ui/panels/control-defs-data.js`, `src/ui/ui-petal-designer.js`). `Layer` rolls seeds in 0..99999. Six "Variation (Seed)" sliders and the Petal Designer seed stopped at 9999, and the Petal Designer clamped the stored seed on its first sync. The sliders now go to 99999; `randomMax: 9999` keeps Randomize rolling the same seeds as before (a wider roll changed the random stream and found a blank Reaction Diffusion draw in `randomize-never-blank`).
4. **Petal Designer band** (`ui-petal-designer.js` `ensurePetalDesignerState`). The active band came from `petalShape` ('inner') even when the inner band has no petals. The editor now starts on the outer band when the inner one is empty.
5. **Live / Generate silence** (`src/ui/live-gate.js`). There was no status text for "Live off, nothing queued", and the disabled button gave no reason.

## Tests

- `tests/integration/control-audit-fixes.test.js`: 6 targeted regressions (Curves, seed range, numeric select, Petal band, Petal seed, Live hint). All 6 failed before the fix.
- `tests/integration/control-sweep-roster-{1..5}.test.js` with `tests/fixtures/control-sweep-expected.json`: the roster sweep. Before the fix, it failed on 42 controls (25 Curves toggles across 24 types, 5 isoVoxel pens, 11 Petal Designer sliders, hyphae Smoothing).

Also updated: `tests/integration/raster-plane-curves-toggle.test.js` asserted that a 2D Curves toggle does not regenerate. That contract changed on purpose (root cause 1), so the test now expects one regeneration.

Pre-existing failures on `feat/punchlist-w4`, the same with and without this branch's changes: `legacy-vectura-corpus` (2 scene files, lissajous golden drift: 200 vs 8084 points) and `scene3d-seed` (a) golden drift.

## CHANGELOG lines

- Fixed: Curves toggle had no effect on most 2D algorithms until another setting changed. It now regenerates the layer.
- Fixed: isoVoxel pen and face-tone choices (and Scale Tessellation Fan Turn) snapped back to the first option.
- Fixed: Variation (Seed) sliders stopped at 9999 while new layers use seeds up to 99999. The Petal Designer no longer clamps the seed on the first edit.
- Fixed: Petal Designer opened on the empty inner band of a new layer, so its petal-shape sliders did nothing.
- Changed: with Live off, the panel now says "Paused until Generate", and the Generate tooltip explains when there is nothing to apply.
- Tests: control sweep over every algorithm panel (each control must change params and output, or be listed with a reason).
