# Wave 2 - gen-c lane

## Built
- Marbling (type `marbling`): ink drops as concentric closed rings; gestures Drop (area-preserving p' = c + (p-c)*sqrt(1 + r^2/|p-c|^2)), Rake (alpha*lambda/(d+lambda) falloff), Comb (multi-tine sinusoidal profile) and Swirl (smoothstep radial falloff) stored as an ordered list in `params.gestures` and replayed from an empty tray on every generate. Rings are resampled after every gesture (Catmull-Rom preimage, sag tolerance 0.04 mm) so each ring stays one smooth closed polyline. Point budget 160000 with a notice naming Resample Step. Panel: gesture list with numeric fields, move up/down, delete, add (type picker), Undo Last Gesture (exactly the list minus its last entry).
- Radial Rays (type `radialRays`): staggered hairline spokes in rings around a hole; per-ring spoke count (Spokes + Spokes per Ring), ray length and growth, gap law (constant, linear, geometric), angular stagger, dashes per ray; perpendicular wave that grows along the ray; tilt (elliptical squash with direction); arch mode (sweep and direction); halo rings with ragged lengths; outer-edge noise from the shared Noise Rack on the last N rings; stacked instances with offset, scale and rotation; optional hole outline. Budget 24000 rays (stride thinning, message names Spokes/Rings/Dashes/Instances). Straight spokes are 2-point `meta.straight` lines.
- 6 presets (3 Marbling, 4 Radial Rays) plus synthesized Defaults.

## Files touched
New: src/core/algorithms/marbling.js, src/core/algorithms/radial-rays.js, src/config/gen-c.js, src/ui/panels/w2-gen-c-panels.js, user-presets/marbling/, user-presets/radialRays/, tests/unit/gen-c-marbling-rays.test.js, tests/integration/gen-c-menu.test.js.
Shared (small, additive, w2-gen-c blocks): index.html (script tags), src/config/defaults.js, src/config/descriptions.js, src/config/preset-name-heuristics.js, src/config/start-page-picks.js, src/config/user-presets.js (bundled output), src/ui/controls-registry.js, src/ui/icons.js, src/ui/panels/algo-config-panel.js (`marblingGestures` control type), src/ui/panels/noise-rack-panel.js and src/ui/randomization-utils.js (radialRays joins the wavetable-rack layer types). src/core/algorithms/index.js needed no edit (it spreads the registry). Updated test: tests/integration/morph-all-algorithms.test.js (two new types).

## CHANGELOG
- Added Marbling generator: ink drops deformed by an editable, replayable list of drop, rake, comb and swirl gestures.
- Added Radial Rays generator: staggered dashed spoke rings, wavy arch fans, Noise Rack halo and stacked annuli.

## README
- Generators: Marbling (editable gesture history), Radial Rays (burst/halo rings).

## Help guide
- Marbling: add a Drop first, then Rake, Comb or Swirl. Gestures run top to bottom; reorder or delete any of them, or use Undo Last Gesture. X/Y are millimeters from the page center. If the point message appears, raise Resample Step or remove gestures.
- Radial Rays: Hole Radius sets the empty center, Rings and Spokes set density, Tilt squashes the burst, Arch Mode limits the sweep, Wave bends the rays, Halo adds ragged outer rays, Instances stacks copies. If the ray message appears, lower Spokes, Rings, Dashes or Instances.
- No new shortcuts.

## Known gaps
- Marbling has no canvas gesture mode (drag to rake/drop on the artwork); the gesture list is the only editor. Needs renderer.js pointer handling.
- Marbling replay is O(gestures x points); at 60 gestures with fine resample it can take seconds (bounded by the point budget).
- Field changes in the gesture list regenerate on every input event (no debounce beyond the app's PreviewScheduler).
- Radial Rays per-ring overrides are expressed as progressions (step/growth/gap law), not an editable per-ring table.
- The Marbling budget hint reads the notice cached by the last generate (document bounds); before the first generate it falls back to default bounds. Marbling is in HEAVY_ALGORITHMS.
- Past the point cap, rings are uniformly decimated (not re-smoothed), so an over-budget piece can look slightly faceted; the notice says to raise Resample Step.

## PRH ideas
- Fuzz Marbling with 60 overlapping huge drops and tiny Resample Step; Radial Rays with archSweep 10 and 360 spokes, tilt 80, instanceScale -40.
