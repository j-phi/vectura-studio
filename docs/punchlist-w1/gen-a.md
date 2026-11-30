# Wave 1, lane gen-a: Stitch and Moire curtain

## What was built
- **Stitch** (`type: stitch`, `src/core/algorithms/stitch.js`): string art. Two guide curves (Line Pair, Circle, Two Arcs, Circle + Line, Polygon Edges), N points on each, a straight 2-point thread from point i on A to point `round(i * Step + Offset) mod N` on B. Controls: Curve Type, Sides, Spread, Size, Rotation, Position X/Y, Show Guide Curves, Points, Step, Offset, Thread Skip, Repeats, Repeat Rotation. Threads carry `meta.straight`; guide circles and arcs are dense samples fitted to beziers by the layer's Curves option (on by default); polygon and line guides are exact 2-point lines.
- **Moire curtain** (`type: moire`, `src/core/algorithms/moire.js`): 2 to 4 fields of parallel lines or concentric circles, each warped by a sine wave plus the shared Noise Rack, offset by a per-field phase and angle. Each field is stamped with successive pens (`meta.penId` from `SETTINGS.pens`, toggle "One Pen per Field"). Lines are clipped to the page. Noise stack renders last (existing noise-last rule).
- Budgets: Stitch caps at 6000 threads (thins via Thread Skip, `paths.notice.control = 'threadSkip'`); Moire caps at 1200 lines (widens spacing, `notice.control = 'spacing'`). Both still emit geometry. Panel hints ("Too many threads: lower Points or Repeats, or raise Thread Skip." / "Too many lines: raise Line Spacing or lower Fields.") show while the estimate is over budget.
- 3 presets each in `user-presets/stitch/` and `user-presets/moire/`.

## Files touched
New: `src/core/algorithms/stitch.js`, `moire.js`, `user-presets/stitch/*`, `user-presets/moire/*`, `tests/unit/stitch-moire-geometry.test.js`, `tests/integration/stitch-moire-menu.test.js`.
Shared (additive): `index.html` (2 script tags before `algorithms/index.js`), `src/config/defaults.js` (two ALGO_DEFAULTS blocks after `lissajous`), `src/ui/controls-registry.js` (CONTROL_DEFS before spirograph, plus `'stitch', 'moire'` in PRESET_CONTROL_SYSTEMS), `src/config/descriptions.js`, `src/config/start-page-picks.js`, `src/config/preset-name-heuristics.js`, `src/ui/icons.js`, `src/ui/panels/noise-rack-panel.js` (allow `moire` in `ensureWavetableNoises`), `src/ui/randomization-utils.js` (`moire` in WAVE_RACK_LAYER_TYPES), `src/config/user-presets.js` (REGENERATE with `npm run user-presets:bundle` after merging), `tests/integration/preset-corpus-fields-and-terrain.test.js` and `morph-all-algorithms.test.js` (rosters).

## CHANGELOG lines
- Added Stitch generator: string art between two guide curves with step, offset, repeat-with-rotation and thread skip.
- Added Moire Curtain generator: 2 to 4 warped line or circle fields that interfere, one pen per field, Noise Rack warp.

## README lines
- Stitch: string-art threads between two guide curves (line pair, circle, two arcs, circle + line, polygon edges).
- Moire Curtain: interfering warped line or concentric-circle fields, one pen per field.

## Help-guide text
- Stitch: "Pick two guide curves and a point count. Each thread joins point i on the first curve to point i x Step + Offset on the second. Step 2 on a circle draws a cardioid; raise Thread Skip for open weaves; Repeats rotate copies about the center."
- Moire Curtain: "Stack 2 to 4 line fields and warp each with Warp Amplitude, Frequency and the noise stack. Phase per Field shifts each field so they beat against each other. Each field plots with the next pen."
- No shortcuts added.

## Known gaps
- Moire pen assignment reads `Vectura.SETTINGS.pens` in order from pen 1 (not from the layer's own pen); with one pen all fields use the layer pen.
- Moire's panel hint estimates lines for an A4-landscape-sized page, not the live page size (the generator itself budgets against the real bounds).
- Circle warp frequency is rounded to whole lobes so rings close without a seam.
- Stitch open guides wrap indices modulo N; no separate "reverse B" control (use negative Step with Offset N-1).
- `src/config/user-presets.js` is generated; expect a merge conflict with gen-b, regenerate.
- Scene `ALGO` palette colors per theme not added (falls back to `_default`).

## PRH ideas
- Moire: sample step could adapt to Noise Rack zoom (currently driven by Warp Frequency only).
- Stitch/Moire: web-worker generation for the largest Moire settings (about 200k points).
