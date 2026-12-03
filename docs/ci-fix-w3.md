# CI fix w3: red `main` coverage shards

Branch `fix/main-ci-w3`, based on `origin/main` at 13abea08 (v1.5.69).

## Failures

| Run | Commit | Event | Failed jobs | Test | Kind |
|---|---|---|---|---|---|
| 47011518609 | c69756dd | push | coverage-shard (4) | `tests/unit/scale-tess.test.js` "default generates well under 300 ms" (401 ms) | timing under coverage |
| 47020150704 | 13abea08 | push | coverage-shard (7) | `tests/unit/fills-guided.test.js` "a long dense guide layer at Reach 200 stays fast" (1123 ms, budget 1000 ms) | timing under coverage |
| 47020150704 | 13abea08 | push | coverage-shard (9) | `tests/integration/expand-scene3d-child-fidelity.test.js` "negative guard — expanding a NON-3D layer" | 180 s test timeout |
| 47011534116 | c69756dd | workflow_dispatch (nightly) | visual-nightly, 22 touch-e2e-nightly legs | visual: `main-shell.png`, `document-dimensions-canvas.png`; touch: canvas-share pane widths (`share 33.7`) | different class, not fixed here |

The three push failures are not the same test. Two of them are the same class: a wall-clock budget
that V8 coverage instrumentation on the hosted Linux x64 runner breaks. The scale-tess one was
already fixed on `main` by #216 (coverage-aware budget), so 13abea08 does not fail it.

## Root causes and fixes

### 1. Expand was O(N²) (real regression, source fix)

`LayersPanel.expandLayer` called `engine.generate(child.id)` once per child. Each `generate()`
ends in `computeAllDisplayGeometry()` over every layer. Expanding an N-path layer therefore ran N
all-layer display passes. A default flowfield (about 1140 paths) took about 40 s to expand
uninstrumented on an M-series Mac, and more than 180 s on a hosted coverage shard. Users saw the
same 40 s freeze in the app.

Fix (`src/ui/panels/layers-panel.js`): generate each child with `{ skipDisplay: true }`, then run
`computeAllDisplayGeometry()` once. This matches `effects-expand.js`. The final state is identical:
a script compared every layer's `displayPaths`, `effectivePaths` and optimized path count after the
new expand against a re-run of the old per-child full pass, for flowfield (1140 children), spiral
and rings with a live Mirror effect (the `fxFrame` branch). All three were equal. Expand of the
default flowfield: 40 414 ms before, 203 ms after.

New test: "expand runs the all-layer display pass once, not once per child" counts
`computeAllDisplayGeometry` calls during an expand (deterministic, no timing).

### 2. Guided fill budget under coverage (stale assertion for coverage runs)

The algorithm is fine. Local timings of the measured call: 187 ms plain, 459 ms with
`NODE_V8_COVERAGE`. Hosted x64 coverage measured 1123 ms. The test now uses the repo's established
coverage budget (4x, via `isCoverageRun()`, as in `scale-tess` and `randomize-never-blank`); plain
runs keep 1000 ms.

Mutation proof that the coverage budget still guards the fix: with `GUIDE_CELL_CAP` set to `1e9`
(the unbounded guide search the test was written for), the measured call takes 3329 ms plain and
8380 ms under local coverage. Both fail their budgets (1000 ms and 4000 ms).

A warm-up call was tried and rejected: `guided-fill` caches its direction field by key, so a
repeated identical call measures the cache, and the unbounded mutation then passes in about 30 ms.

## Verification

- RED (source fix reverted, new test kept): `expand-scene3d-child-fidelity.test.js` 1 failed | 3
  passed, `AssertionError: expected 19 to be 1` (19 display passes for a 19-path rings expand).
  The file took 52 s; the flowfield negative guard alone is most of it.
- GREEN, plain: the 7 expand integration files + `fills-guided` + `scale-tess`: 9 files, 73 tests
  passed.
- GREEN, coverage (`VECTURA_TEST_COVERAGE=1 ... --coverage`): `fills-guided`,
  `expand-scene3d-child-fidelity`, `scale-tess`: 3 files, 44 tests passed in 15 s. (The run exits 1
  only on the global coverage threshold, as any file subset does.)
- `npm run test:feedback`: passed (12 files, 79 tests + smoke).
- Live app (Chrome, Playwright script, `localhost`): add a default flowfield (1140 paths), call
  `app.ui.expandLayer`. Expand took 520 ms including render. All 1140 children have display geometry,
  the canvas draws the same field, no page errors.

## Only hosted CI can prove

- That `coverage-shard (7)` and `(9)` pass on hosted Linux x64 with coverage. The local coverage
  timings above are from macOS arm64.
- The nightly visual and touch failures (run 47011534116) are a separate problem: screenshot
  baselines and touch pane-share widths. They are out of scope for this minimal fix and still need
  their own triage.
