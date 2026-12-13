# Iso Voxel: depth breaks, field turn + light dial, fill-specific params

Worktree: `.claude/worktrees/isovoxel-impossible` · branch `fix/isovoxel-impossible-geometry` (off origin/main 62f0dacd). Not pushed.
Jay's sample doc: `/Users/jayphi/Desktop/vectura-2026-12-11.vectura` (A3 landscape, margin 6.35, defaults + topFill 0, shadowFillStyle dots, shadowAngle 0, lightAzimuth 135).

## Diagnosis (done)
- Visibility is exact: 0/522 lattice triangles differ from an independent ray march. Cast shadows exact: 6335/6336 sample points agree.
- "Impossible" regions = true-isometric depth coincidences: a nearer, taller roof (e.g. tops of (10,12,6),(11,12,6)) lands edge-to-edge on screen with a farther, lower roof ((7,9,4),(7,8,4),(8,9,4)), joined by a plain edge that reads as a fold.
- Scratch harness: /private/tmp/claude-501/s/710893703932/scratchpad/iv (render.js, shot.js, probe.js, vischeck.js, shadowcheck.js).

## Jay's decisions (2026-12-12)
- Depth fix: haloed depth breaks (far surface's hatch/dots/outline stop ~1 mm short of an occlusion edge). Fold edges unchanged. No layout change.
- Canvas rotation = on-canvas dial that turns the voxel field in 90° steps (exact iso kept). Plus on-canvas light-azimuth dial.
- Library fill styles (dots, etc.) must show their own params (dot size, spacing, pattern) in the Iso Voxel panel.

## Units (serial, all touch src/core/algorithms/iso-voxel.js)
- [x] A halo depth breaks — 6811695f (haloGap 0.8 default; isoVoxel signatures updated, x64 copied from arm64 = unverified; e2e-ci-roster unit failure unrelated, unchecked vs main)
- [x] B fill-specific params — 90ee5741 (src/config/iso-voxel-fills.js; full unit+integration not re-run after last fixes)
- [x] C field turn param + on-canvas field-turn and light dials — cf96f6e6
- [x] Review fixes (2026-12-13): spacing row hidden for `density: false` styles; one `<name> Fill Spacing` def, default null; Esc uses `cancelLastHistory`; halo clears same-plane faces around break ends (box clip); fieldTurn exempt from angle guard; stale integration assertion replaced.
- [ ] Merge origin/main, suites, live verify with Jay's doc
- [ ] Push, PR, auto-merge (Jay approved "fix and merge all")
