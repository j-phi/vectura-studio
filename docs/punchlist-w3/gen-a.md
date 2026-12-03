# Wave 3 - gen-a lane

## Built
- **Reaction Diffusion** (`type: reactionDiffusion`, `src/core/algorithms/reaction-diffusion.js`): Gray-Scott two-chemical simulation on a grid masked to a container (Circle, Rectangle, Page Margin; zero-flux walls, so the pattern bounces off the container edge). Chemical V is seeded in ragged blobs (Seeds: Center, Ring, Scatter; Seed Count, Seed Size, Variation) and grows into Coral, Maze, Spots or Dividing Cells (Feed / Kill pairs after Pearson and Karl Sims), or Custom Feed / Kill sliders. **Iterations is the moment you keep** (0 to 12,000; the same seed at 800 and at 3,000 are two frames of one growth). Output is the V = Contour Level iso-line by marching squares (saddles resolved by the cell centre), chained into long polylines; closed loops repeat their first point. Resolution (30 to 300 cells across the container) sets feature size: a pattern wavelength is about 16 cells.
- **Worker with fallback.** `runGrayScott` is self-contained and is serialised with `toString()` into a Blob Web Worker, so main thread and worker run one function body. A run above 6M cell-updates uses the worker when one exists: the layer shows a short preview at once (about 3M cell-updates), a hint says "Computing the full growth in the background", and the layer regenerates when the field arrives (fields are cached by simulation signature, so moving Contour Level never re-simulates). If the worker fails to start or errors, the same run happens on the main thread. Without Worker support (tests, old browsers) the full run is synchronous.
- **Budget.** Cells x Iterations is capped at 3e8; when it trips, iterations are cut and the hint names Iterations and Resolution. More than 6,000 contours keeps the longest and names Resolution and Contour Level.
- **Noise Torus** (`type: noiseTorus`, `src/core/algorithms/noise-torus.js`): a lumpy donut as a stack of rings. Tube radius is pushed in and out by the shared Noise Rack (one simplex layer at Default Noise Scale when the stack is empty; the noise reads a seamless two-circle embedding, so no seam in either angle). Rings are Tube Rings (cross-section circles) or Parallel Rings (loops around the big circle). Controls: Major / Minor Radius, Fit to Page, Ring Count, Samples Per Ring, Tilt / Turn / Roll (3D rotation), Noise Amount, Hidden Back (Remove or Show), seed.
- **Hidden-back removal** is a depth buffer: the noisy surface mesh (220 x 90 quads) is rasterised once at 6 px/mm, every ring sample is compared with the buffer, and each ring is cut into its visible runs (whole rings stay closed paths).
- **Budget.** Ring Count x Samples is capped at 120,000 points; the hint names Ring Count and Samples Per Ring.
- Both are in `Vectura.HEAVY_ALGORITHMS` (Live / Generate switch). Presets: `user-presets/reactionDiffusion/` (Maze Garden, Coral Disc, Cell Division, Spot Scatter) and `user-presets/noiseTorus/` (Lumpy Donut, Parallel Bagel, Ghost Ring); the default presets are synthesised by the bundler.

## Files touched
New: `src/core/algorithms/reaction-diffusion.js`, `src/core/algorithms/noise-torus.js`, `user-presets/reactionDiffusion/*`, `user-presets/noiseTorus/*`, `tests/unit/reaction-diffusion.test.js`, `tests/unit/noise-torus.test.js`, `tests/integration/gen-a-w3-algorithms.test.js`, `tests/integration/preset-corpus-w3-gen-a.test.js`, `docs/punchlist-w3/shots/gen-a-*.png`.
Shared (additive, `w3-gen-a` blocks): `index.html` (2 script tags after cell-mosaic.js), `src/config/defaults.js` (two ALGO_DEFAULTS blocks before `smartTrace`, two colors in every `LAYER_PALETTES` entry), `src/config/descriptions.js`, `src/config/heavy-algorithms.js`, `src/config/start-page-picks.js`, `src/config/preset-name-heuristics.js`, `src/ui/icons.js`, `src/ui/controls-registry.js` (CONTROL_DEFS before `text`, both types in `PRESET_CONTROL_SYSTEMS`), `tests/integration/morph-all-algorithms.test.js` (roster), `src/config/user-presets.js` (REGENERATE with `npm run user-presets:bundle` after merging).

## CHANGELOG lines
- Added the Reaction Diffusion generator: Gray-Scott coral, maze, spots and dividing cells grown from seeds inside a container, iteration count as the moment you keep, contour polylines out, Web Worker with main-thread fallback and a work budget.
- Added the Noise Torus generator: a lumpy donut as a stack of rings, rotated in 3D with the hidden back removed (depth buffer), Noise Rack lumps and a point budget.

## README lines
- Reaction Diffusion: Gray-Scott growth (coral, maze, spots, cells) from seeds in a container; output is the contour line.
- Noise Torus: a lumpy donut as a stack of rings, rotated in 3D with the hidden back removed.

## Help guide text
- **Reaction Diffusion.** Pick a Pattern and a Container, then set Iterations: the growth is the same each time, so a low number shows an early frame and a high number a late one. Resolution sets how fine the pattern is (a feature is about 16 cells wide, so raise Resolution for thinner lines). Contour Level moves the drawn line in or out of the pattern and does not re-run the growth. Large runs compute in the background; a hint tells you while a preview shows.
- **Noise Torus.** Major and Minor Radius set the donut, Ring Count the number of rings, Tilt, Turn and Roll the viewpoint. Noise Amount and the Noise stack make the lumps. Hidden Back removes rings behind the surface.
- No shortcuts added.

## Known gaps
- The worker re-generates every Reaction Diffusion layer of the document when a field arrives (cheap, cached) and calls `app.render()`; it does not push an undo step.
- Reaction Diffusion has no "freeze and continue" (iteration N+1 re-runs from the start unless cached); a long growth scrubbed with the Iterations slider re-simulates each step through the worker.
- Zero-flux walls only (no wrap); no per-region feed/kill gradient and no image-driven seeding.
- Noise Torus hidden-line removal is depth-buffer based (6 px/mm, tolerance 12 percent of the minor radius), so a ring can break a fraction of a millimetre early at grazing silhouettes. Rings are cut at visibility changes without refining the cut point.
- Noise Torus uses orthographic projection only (no perspective), and only the shared Noise Rack stack (no per-ring noise offset).
- `src/config/user-presets.js` is generated; expect a merge conflict with the other lanes, regenerate.
- Scene `ALGO` palette colors per theme not added (falls back to `_default`).

## PRH ideas
- Reaction Diffusion: a Feed / Kill gradient across the container and image-driven seeds.
- Reaction Diffusion: keep the field between iteration changes so the Iterations slider scrubs a frame sequence in real time.
- Noise Torus: perspective camera, and a knot or twisted-torus option.
