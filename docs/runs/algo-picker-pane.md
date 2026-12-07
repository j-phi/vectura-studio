# Run log: algorithm picker pane (Option G)

Branch: claude/funny-montalcini-daa6a7. Spec: .scratch/algo-picker-pane/OptionG.dc.html (git-ignored).

## Phases
1. [x] Read code, plan (done: reuse `getAlgoMenuColor/Icon`, `PresetLibraries`, `StartPageArtRenderer`, `ui._applyActivePreset`)
2. [x] Config: `src/config/algorithm-tags.js`, strings in `src/config/onboarding.js`, `recentAlgorithms` pref
3. [x] Module `src/ui/shell/algorithm-picker-pane.js` + wiring in `canvas-onboarding.js`
4. [x] CSS (components.css / motion.css)
5. [ ] Tests (unit + e2e), RED proof
6. [ ] Docs, live verify, commit

## Decisions
- Start path: one `ui.addAlgorithmLayer(type, {presetId})` helper in shortcuts.js; the old menu click handler calls the same code.

## Status at pause
- Phases 1-4 done; tests and docs written (phase 5/6 partly): unit 8/10 on first run, the 2 failures were test bugs, fixed, NOT re-run.
- Shared test queue was 12+ deep (holder: w5-ship-iso-voxel touch e2e, 20+ min), so no queued run finished a second time. Nothing committed.
- Resume: `npm run test:vitest -- run tests/unit/algorithm-tags.test.js tests/unit/algorithm-picker-pane.test.js tests/unit/canvas-onboarding.test.js`, then `npm run test:playwright -- tests/e2e/start-from-algorithm.spec.js tests/e2e/canvas-onboarding.spec.js --reporter=line`, then test:feedback, test:integration, test:e2e; capture RED by moving src/config/algorithm-tags.js aside and running the tags test; commit explicit files.
- Probe scripts: .scratch/algo-picker-pane/{probe*.js,shots.js} (serve with python3 -m http.server 8791).
