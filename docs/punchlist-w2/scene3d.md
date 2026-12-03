# Wave 2 lane scene3d: pass stack, level hatching and echo / jitter

## What was built
- **Level hatching.** Generators tag crossing / third hatch families: `meta.hatchFam >= 1` on the pose path (faceted `crossFamilies` and `pushFamily`, curved `SurfaceFill` via `tagHatchLayers`: per side, the first family opened is primary, later ones cross) and on the surface-locked frame (MarkSet `runFamily`, carried through a side `WeakMap` so frame lines stay byte-identical). A fill pass takes a hatch layer: All / Primary / Crossing. The pass stack splits them without recomputing anything.
- **Real light occlusion in the tone mask.** A tone-masked pass can set Shading to "Objects shade each other": the tone sampler casts a ray per sampled point through `ShadowReceive` (the PRH-130 occluder set, only objects whose cast toggle is on, never against the receiver itself). Drag frames and frames without a compose key use a coarse grid (1.5 mm vs 0.5 mm). Samplers are cached per compose key and mode; a pass edit never rebuilds them.
- **Level hatching style**: Level 1 primary hatch in the light, Level 2 crossing hatch in the shadow (second pen), then outline, creases, cast shadow, ground. Panel controls: Hatch, Cut (tone threshold), Shading.
- **Echo and jitter** per pass (post-pass only): 1 to 4 offset copies (gap, angle) and a deterministic drift (seeded). Jitter shifts a path rigidly (curve anchors follow) and bends only long unanchored paths on a 14 mm wavelength; a 2-point line stays straight.
- New pass fields (`layer`, `occlusion`, `echo`, `echoOffset`, `echoAngle`, `jitter`, `jitterSeed`) are additive and default to off: a saved pass without them is the wave 1 pass. No SCENE_VERSION change.

## Files touched
New: `tests/unit/scene3d-passes-level.test.js`, `tests/unit/scene3d-passes-echo-jitter.test.js`, `docs/punchlist-w2/scene3d.md`.
Shared (small, wrapped in `w2-scene3d` comments): `src/core/algorithms/scene3d.js` (hatch tagging helpers, emit stamps), `src/core/scene3d/passes.js`, `src/core/scene3d/surface-lock.js` (side table, 3 lines), `src/core/engine.js` (`_assembleScenePasses` sampler modes), `src/ui/panels/scene3d-passes.js`, `tests/integration/scene3d-passes-panel.test.js`.

## CHANGELOG lines
- Scene 3D passes: a fill pass can take the primary or the crossing hatch, and a tone-masked pass can test light with real occlusion (objects shade each other). New "Level hatching" style.
- Scene 3D passes: Echo (1 to 4 offset copies) and Jitter (smooth hand drift) per pass. Pass edits never recompute the scene.

## README lines
- Scene 3D passes: hatch layers, light-occlusion tone masks, level hatching style, echo and jitter.

## Help guide text
"Hatch: split a fill pass into the primary ruling and the crossing hatch. Cut: where light turns to shadow for a Light or Shadow tone. Shading: let objects shade each other so one object's shadow reads as shadow on the next. Echo draws offset copies of the pass; Jitter adds a slow hand-drawn drift."
(Jitter now resamples a path at 1.5 mm before bending and closes the bend on closed outlines.)

## Shortcuts
None added.

## Known gaps
- **Form-following engraving along surface parameter curves within a pass's tonal mask: not built.** Needs a pass-level request into the surface-lock bakers (a parametric ruling family clipped by the mask); today a pass only filters lines the fill already drew.
- **Hidden lines dashed** already exists from wave 1 (Hidden only / Both visibility). **Halos** (a knockout gap around visible lines) not built.
- **Horizon profiles:** not built.
- Tagging heuristic: on the curved pose path the first family a side opens is "primary"; a law that opens several primary families in sequence (coarse / wide tiers) reads the later ones as crossing.
- A level-hatch pass with Shading on builds a ray-tested sampler. Cells are shaded once after depth resolve (no rays for overwritten cells). Drag frames use the coarse grid, are cached by an assembled-state key, and are capped at `Passes.DRAFT_RAY_BUDGET` rays (block-lattice sampling above it). A drag frame at a new pose still rebuilds the (budgeted) sampler.
- `scene3d-surface-lock-config` and `scene3d-surface-lock-frame-identity` fingerprint tests fail on unmodified main in this sandbox as well. `npm run test:feedback`: 79 vitest tests pass; the Playwright step cannot launch a browser here.

## PRH ideas
- Per-vertex tone for smooth shapes to soften mask boundaries.
- Level passes by tone band count (3 to 5 levels) generated from one preset control.
- Halo as a line-knockout pass using the clipper's visibility oracle.
