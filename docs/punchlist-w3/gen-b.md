# Wave 3 / gen-b: Plants and L-Systems

## What was built

- **Plants & L-Systems** (`lsystem`, `src/core/algorithms/lsystem.js`): a standalone bracketed turtle grammar generator
  (it does not reuse the L-system fill in `pattern.js`; that code is a region fill with its own presets).
  - Turtle symbols: `F` (and `A`, `B` in the Sierpinski grammar) draw, `f` moves, `+` `-` turn, `|` reverses, `^` points up,
    `[` `]` push and pop a branch.
  - Rules have weighted alternatives (seeded, deterministic). Custom grammar: Axiom field plus a Rules field,
    one rule per line: `X = 0.5: F[+X]` (weight optional).
  - Built-in grammars: Tree, Shrub, Grass, Fern, Dragon, Hilbert, Koch Snowflake, Sierpinski Arrowhead, Custom.
  - Controls: Grammar, Iterations, Angle Adjust (added to the grammar's own angle), Angle Jitter, Length Jitter,
    Length Decay (step x decay^depth), Wind Bend (tips lean toward one side, more at higher depth), Trunk Passes,
    Taper by Depth, Pass Spacing (taper = parallel offset passes, because pens are fixed width), Size, Ground Line,
    Ground Width, Variation (Seed).
  - Output is fitted to the page margin box (plants sit on a baseline, curves are centred). One path per branch
    segment run, plus a ground line path when enabled.
- Budgets: derivation capped at 600,000 symbols, 120,000 drawn segments, 400,000 output points. When a cap trips,
  the drawing stops early and a panel hint names the slider to move (Iterations, Trunk Passes). A custom grammar
  with no valid rule shows a hint with a rule example.
- In `Vectura.HEAVY_ALGORITHMS` (Live / Generate switch).
- Presets (default synthesized by the bundler): Windswept Tree, Shrub Hedge, Meadow Grass, Barnsley Fern,
  Dragon Curve, Hilbert Curve, Koch Snowflake, Sierpinski Arrowhead.

## Files touched

New: `src/core/algorithms/lsystem.js`, `user-presets/lsystem/` (`.gitkeep` + 8 `.vectura`),
`tests/unit/lsystem.test.js`, `tests/integration/gen-b3-algorithms.test.js`,
`tests/integration/preset-corpus-w3-gen-b.test.js`, `docs/punchlist-w3/shots/gen-b-*.png`, this file.

Shared (additive, `w3-gen-b` blocks): `index.html` (1 script tag), `src/config/defaults.js` (one `ALGO_DEFAULTS` entry,
one color per `LAYER_PALETTES` entry), `src/config/descriptions.js`, `src/config/heavy-algorithms.js`,
`src/ui/icons.js`, `src/ui/controls-registry.js` (control list, id in `PRESET_CONTROL_SYSTEMS`),
`tests/integration/morph-all-algorithms.test.js` (one id), `src/config/user-presets.js` (regenerated: re-run
`npm run user-presets:bundle` after merging). `scripts/test-shard-weights.json` has no entry for the new corpus file yet.

## CHANGELOG lines (Unreleased / Added)

- Added the Plants & L-Systems generator: a bracketed turtle grammar with weighted stochastic rules, angle and
  length jitter, per-depth length decay, wind bend, taper by parallel passes and an optional ground line. Tree,
  Shrub, Grass, Fern, Dragon, Hilbert, Koch, Sierpinski and Custom grammars, a path budget and 8 presets.

## README lines

- Plants & L-Systems: grows trees, shrubs, grass, ferns and recursive curves from a turtle grammar (or your own rules).

## Help guide text

- **Plants & L-Systems.** Pick a Grammar and raise Iterations to grow it. Angle Jitter and Length Jitter make each
  plant different (change Variation for a new one). Length Decay shortens twigs, Wind Bend leans the tips. Trunk
  Passes draws the trunk as several parallel lines and thins them toward the tips (Taper by Depth). For your own
  grammar choose Custom, set the Axiom, and write one rule per line, for example `X = 0.5: F[+X]`. A hint appears
  if the drawing hits a limit; lower Iterations.

No new shortcuts.

## Known gaps / follow-ups

- Rules are context-free (no parametric or context-sensitive rules, no `(x)` parameters). Symbols `F A B` draw, `f` moves.
- Taper is parallel offset passes with a plain per-vertex normal; sharp bends can overlap passes slightly.
- Wind is a fixed left or right lean (sign of Wind Bend); no animated or noise-driven gusts.
- Custom grammar draws only `F`, and keeps a fixed 25 degree base angle (use Angle Adjust).
- Defaults per grammar (iterations) are not switched when you change Grammar; presets carry their own.
- Runs on the main thread; bounded by the caps above.
- `tests/e2e/algorithm-boot.spec.js` was not run separately; the live check covered boot, switching grammar through the panel and Custom.

## PRH hardening ideas

- Parametric L-systems (`F(len)`), leaf and flower glyph symbols, and a grammar library file format.
- Worker-backed generation for large derivations.
