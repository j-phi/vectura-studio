# Wave 2 / gen-b: Differential Growth and Cellular Mosaic

## What was built

- **Differential Growth** (`diffGrowth`, `src/core/algorithms/diff-growth.js`): a closed loop (or open line) of
  nodes that folds like coral inside a boundary (Circle, Rectangle, Page Margin). Each iteration: attraction
  (springs to both neighbors), alignment (pull toward the neighbor midpoint, keeps the curve smooth) and
  repulsion from every other node in range, found through a uniform spatial hash. Edges longer than 1.5 x
  Spacing split at the midpoint, so the line keeps lengthening and has to fold. Curl Bias rotates the repulsion
  push so folds spiral. Controls: Boundary, Boundary Size, Start Curve, Start Size, Growth Iterations, Spacing,
  Max Nodes, Growth Rate, Attraction, Repulsion, Alignment, Curl Bias, Variation (Seed), then Noise Influence
  and the shared Noise Rack stack (last), which makes some regions repel and grow faster. Output is one path
  (closed for a loop); the engine's Curves fit makes it a smooth bezier curve.
- **Cellular Mosaic** (`cellMosaic`, `src/core/algorithms/cell-mosaic.js`): size-graded Voronoi cells. Seeds are
  rejection-sampled from a size field (Radial, Linear, Noise, Uniform) and relaxed with density-weighted Lloyd
  iterations. Each convex cell is shrunk by half the Gap, drawn as N nested contours (Contour Spacing apart),
  with corners rounded by a true arc (Fillet Radius; inset by t+f then offset out by f), clipped to the page
  margin or the page. Noise field uses the Noise Rack stack (a default simplex layer with Default Noise Scale
  when the stack is empty).
- Both are in `Vectura.HEAVY_ALGORITHMS`, so they get the wave 1 Live / Generate switch (G key) in the panel.
- Budgets: Differential Growth stops at Max Nodes (hard ceiling 12,000) or a 90M neighbor-test work budget;
  Cellular Mosaic thins contours when Cells x Contours exceeds 12,000 paths, and reports when Gap erases every
  cell. Hints in the panel name the slider to move (Max Nodes / Spacing / Growth Iterations; Contours Per Cell /
  Cells; Gap).
- Presets (default is synthesized by the bundler): Coral Reef, Brain Fold, Fern Line (diffGrowth); Stained Glass,
  Pebble Field, Noise Cobbles (cellMosaic).

## Files touched

New: `src/core/algorithms/diff-growth.js`, `src/core/algorithms/cell-mosaic.js`,
`user-presets/diffGrowth/*` and `user-presets/cellMosaic/*` (`.gitkeep` + 3 `.vectura` each),
`tests/unit/diff-growth.test.js`, `tests/unit/cell-mosaic.test.js`, `tests/integration/gen-b2-algorithms.test.js`,
`tests/integration/preset-corpus-w2-gen-b.test.js`, this file.

Shared (additive, `w2-gen-b` blocks): `index.html` (2 script tags after wave-interference.js),
`src/config/defaults.js` (two `ALGO_DEFAULTS` entries before `squiggleSpiral`, two colors per `LAYER_PALETTES`
entry), `src/config/descriptions.js`, `src/config/heavy-algorithms.js` (two ids), `src/ui/icons.js`,
`src/ui/controls-registry.js` (two control lists before `text`, two ids in `PRESET_CONTROL_SYSTEMS`),
`tests/integration/morph-all-algorithms.test.js` (two ids in `ALGO_TYPES`),
`src/config/user-presets.js` (regenerated: re-run `npm run user-presets:bundle` after merging).
`src/core/algorithms/index.js` needs no edit (it spreads `AlgorithmRegistry`).

## CHANGELOG lines (Unreleased / Added)

- Added the Differential Growth algorithm: a loop or line that folds like coral inside a circle, rectangle or
  page margin, with a node budget, Live / Generate switch, Noise Rack modulation and 3 presets.
- Added the Cellular Mosaic algorithm: size-graded, Lloyd-relaxed Voronoi cells with nested contours, a gap,
  rounded corners and a radial, linear or noise size field, with a path budget and 3 presets.

## README lines

- Differential Growth: a curve that grows and folds like coral inside a boundary (attraction, repulsion, alignment, curl).
- Cellular Mosaic: size-graded Voronoi cells drawn with nested contours, gaps and rounded corners.

## Help guide text

- **Differential Growth.** Growth Iterations is how long it grows; Spacing is the gap between nodes (smaller
  means finer folds and more nodes). Repulsion pushes folds apart, Alignment smooths them, Curl Bias twists
  them. If a "Node budget reached" hint appears, raise Max Nodes or Spacing. Turn Live off to tweak several
  sliders, then press Generate (or G).
- **Cellular Mosaic.** Cells sets how many cells; Size Field chooses where they are small (Radial: small in the
  middle, Linear: across a direction, Noise: from the Noise Rack). Size Ratio is how much bigger the largest
  cell is than the smallest. Contours Per Cell, Contour Spacing, Gap and Fillet Radius shape the drawing.

No new shortcuts (G for Generate is wave 1).

## Known gaps / follow-ups

- Start Size is now the full length of a line and the diameter of a loop (the Fern Line preset moved from 40 to 80 to keep its look). The panel hint cache is keyed by page size and margin too.
- The simulation runs synchronously on the main thread. It is bounded (about 0.15-0.3 s natively for the
  defaults and presets) and gated by the Live switch, but it is not moved into a worker and does not use
  `PreviewScheduler` / draft-then-refine: generators have no async path in `Engine.generate` yet.
- Differential Growth has no fixed attractor shapes (start is a circle or a horizontal line only) and the
  Rectangle/Page Margin boundary clamps nodes rather than steering them, so folds can pile along walls.
- Cellular Mosaic cells are straight-sided Voronoi (convex); no per-cell jitter, no non-rectangular clip.
- Noise controls reuse the flowfield noise defs (`source: 'flowfield'`); a dedicated def set would allow
  clearer labels ("Field Weight" is shown).
- `tests/e2e/algorithm-boot.spec.js` (iterates every algorithm) was not run; the visual check covered both.
- `src/config/start-page-picks.js` and `preset-name-heuristics.js` were not given entries.

## PRH hardening ideas

- Worker-backed generator path through `PreviewScheduler` for simulation algorithms (draft = fewer iterations).
- A shared "generate notice" channel so panel hints do not depend on a per-algorithm cache.
