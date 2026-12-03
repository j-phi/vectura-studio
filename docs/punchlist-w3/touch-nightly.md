# Touch nightly (touch-e2e-nightly) — punchlist wave 3

Branch: `pw3/touch-nightly` (from `feat/punchlist-w3` at `26a125e9`).

## Evidence

Scheduled run 46816645289 (main, `0c10d7f0`) failed 11 touch-e2e-nightly jobs. Every job failed on the same test:

- `tests/e2e/touch/targets-panels.spec.js` › TUX-041 B4 › `pens-rich: every panel target is at least 44 x 44`
  (every chromium and webkit touch project).

There was one other entry: `tests/e2e/touch/shape-bar.spec.js:33` (pointercancel on the polygon sides slider) on
`touch-iphone-landscape-chrome`. It passed on retry, so it was flaky and did not fail the job. It is a #191-type flake
and is not changed here.

The workflow config is not a cause. Each project failed one real test, and the shard/project matrix ran as designed.

## Root causes and fixes

### 1. Pens tab: pen cards spill over Auto-Colorization on touch (the nightly failure)

- Cause: the Dec-1 punchlist (v1.5.67) added
  `#right-tab-panel-pens:has(#auto-colorization-section:not(.collapsed)) #pen-list { max-height: 240px; }`.
  On a coarse pointer, the touch block sets `#pen-list { overflow: visible }`, because the Pens tab stacks at natural
  height and the tab panel scrolls. With the 240 px cap and no clipping, pen cards 2 to 5 painted over the
  Auto-Colorization section. They took its taps, and it took theirs. The test saw 0x0 hit areas and a
  33 px model chip. A screenshot confirmed the overlap.
- Fix (source): `src/ui/skin/components.css` adds `@media (pointer: coarse) { … #pen-list { max-height: none; } }`.
  The desktop 240 px scroller is unchanged.

### 2. Roster drift: 15 wave-3 generators missing from the B4 roster (would turn the nightly red after merge)

- `every algorithm parameter panel: the roster matches the app generator list` failed on the integration tip.
  The contract legitimately changed, because new generators were added. `ALGO_TYPES` in `targets-panels.spec.js`
  now lists aperiodic, cellMosaic, codeSketch, conformal, curveShape, diffGrowth, isoVoxel, lsystem, marbling,
  noiseTorus, radialRays, reactionDiffusion, scaleTess, smartTrace and truchet. Each one now gets its own 44 px test.
- Of the 15 new per-generator tests, 14 passed at once. **Marbling** failed: its gesture list set 28/30 px sizes
  inline (`src/ui/panels/w2-gen-c-panels.js`). Fix (source): the inline sizes moved to classes
  (`.w2gc-btn/.w2gc-num/.w2gc-type/.w2gc-action`) with the same desktop sizes and 44 px under `body.touch-ui`.

### 3. Fill type grid: a long text label spills into the next cell (would turn the nightly red after merge)

- `fill-controls` failed on the tip with `button.Octagram.spiral 50x40`. The new fill types have no icon, so
  each cell shows its name. "OCTAGRAM SPIRAL" overflowed its 50 x 44 cell and took pixels from the cells beside it.
- Fix (source): `.pb-variant-text` now wraps inside the cell (`max-width: 100%`, `overflow-wrap: anywhere`,
  `pointer-events: none`). A text-labelled `.pb-variant-btn` clips its overflow.

### 4. Static touch guard (tests/unit/touch-static-guard.test.js) — new wave-3 hits

- R4 `src/render/paper-gradient-editor.js`: `pointerup` had no `pointercancel`. A cancelled touch left the drag armed,
  so the next pointermove kept editing the gradient. Fix: `pointercancel` also ends the drag.
- R5, same file: double-click to remove a stop had no touch alternative. The `touch-alt` marker cap (25) is
  already full, so there is now a real touch path instead. A touch/pen long-press on a stop removes it,
  through `UI.TouchHold`, bound in capture before the editor's own pointerdown. It is one undo step.
- R10 `src/ui/shell/stroke-select.js`: a raw `e.shiftKey` read. Fix: it uses `mods.rawShift` from
  `getModifierState`, which is the same value read through the helper.
- The guard was not loosened. No baseline or allowlist entry was added.

## Verification

Local runs used a temporary wrapper config that puts the chromium touch projects on system Chrome, because the bundled
Playwright chromium is not installed on this machine. The wrapper is not committed.

- RED, before the fix: `pens-rich` on touch-ipad-portrait failed with the same 21-entry list as CI.
  `fill-controls`, the roster test and `algorithm marbling` failed on touch-ipad-portrait, touch-iphone-landscape
  and touch-coarse-wide. The guard tests R4, R5 and R10 and the 2 new paper-gradient integration tests failed.
- GREEN (retries 0): targets-panels.spec.js + shape-bar.spec.js on touch-ipad-portrait, touch-iphone-landscape,
  touch-coarse-wide and touch-iphone-portrait: 288 passed, 0 failed. Vitest (touch-static-guard, paper-gradient,
  stroke-select unit + integration, gen-c-menu): 44 passed. A pens-rich screenshot shows the pen cards no longer
  overlap Auto-Colorization.
- **Not verified locally:** the WebKit projects (no WebKit build installed). Every CI failure on WebKit was the
  same `pens-rich` list, and the cause is plain CSS. The fix is not engine-specific, so I expect WebKit to pass.
  The next nightly confirms it.
- Not done: a full 11-project touch run. Only the specs above were re-run.
