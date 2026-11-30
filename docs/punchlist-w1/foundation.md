# Wave 1 - foundation lane: panel affordances

Four generic control-panel affordances on top of the controls registry, `ParamSchema` and `PreviewScheduler`.

## What was built

1. **Seed-relevance notice.** `src/config/seed-relevance.js` (`Vectura.SeedRelevance`) declares, per layer type, which
   settings make the seed matter, using `ParamSchema.seedRelevant` / `seedAffectsOutput`. Declared: spirograph and
   lissajous (pure math, never), harmonograph (only while `gapRandomness > 0`). Undeclared types are "seed-live", so the dice are
   never greyed by mistake. `applySeedReach` (algo-config-panel) now evaluates it for every layer, greys the seed
   input and dice, sets their title, and adds the line "This result is exact math, so the seed has no effect."
   `App.regen` calls `ui.updateSeedReach(layer)` so it re-evaluates on every settings change. It reuses the existing
   3D "No effect for this style" mechanism (`.seed-inert-info`, `.is-seed-inert`).
2. **Live / Generate.** `src/config/heavy-algorithms.js` lists scene3d, hyphae, boids, rasterPlane, imageWeave, topoform,
   flowfield, shapePack (generate time of a default layer measured at 150-600 ms in jsdom; scene3d is heavier with fills).
   `src/ui/live-gate.js` (`Vectura.LiveGate`): a Live switch row at the top of the algorithm controls. With Live off,
   `App.regen` returns early (first line), the layer is flagged pending, and "Pending changes" plus an enabled Generate
   button show. Generate (button or plain `G`) calls `app.regen({ force: true })`. Turning Live back on flushes once.
   A layer with no geometry yet is never held. State is session-only, keyed by layer id (the file format has no clean
   per-layer UI-state slot; a reopened document comes up Live).
3. **Reset arrows.** The existing "moved off its default" dot (`.control-modified`) is now a small reset arrow (CSS mask
   in the w1-foundation block); same element, same one-undo-step click. The comparison/reset logic moved to
   `src/ui/param-reset.js` (`Vectura.ParamReset`). The existing "Reset to Defaults" button is the "Reset algorithm"
   button (label unchanged because `algorithm-switch-loads-factory-default.test.js` finds it by text; its title says
   "Reset algorithm ..."); it now keeps locked controls.
4. **Draft-then-refine chip.** `src/ui/preview-status.js` (`Vectura.UI.PreviewStatus`): `draft/refine/progress/ready/clear`,
   `syncLayer`, `track(scheduler, key, spec)` (PreviewScheduler wrapper; `spec.run(ctx, report)` may call `report(fraction)`).
   Chip `#preview-status-chip` is created lazily in `#viewport-container` (bottom left). Wired: `App.regen` ->
   `syncLayer` (draft-tier ink shows "Draft preview", a full pass settles it); `engine._scheduleBakeSettle` (Scene3D
   worker bake) -> `refine` / `ready`.

## Files touched

New: `src/config/heavy-algorithms.js`, `src/config/seed-relevance.js`, `src/ui/param-reset.js`, `src/ui/live-gate.js`,
`src/ui/preview-status.js`, `tests/unit/{seed-relevance,param-reset,preview-status}.test.js`,
`tests/integration/foundation-panel-affordances.test.js`.
Shared (small, additive): `index.html` (5 script tags before algo-config-panel.js), `src/app/app.js` (`regen`: gate +
seed reach + chip sync), `src/core/engine.js` (`_previewStatus`, 3 lines in `_scheduleBakeSettle`),
`src/ui/panels/algo-config-panel.js` (mount, reset, modified-arrow via ParamReset, seed reach),
`src/ui/shortcuts.js` (G branch), `src/ui/skin/components.css` (one w1-foundation block at the end).

## CHANGELOG lines

- Seed row: algorithms whose output is exact math (Spirograph, Lissajous) grey the seed and dice and say "This result is exact math, so the seed has no effect."
- Heavy algorithms (Scene 3D, Hyphae, Boids, Raster Plane, Image Weave, Topoform, Flowfield, Shape Pack) have a Live switch; with it off, edits wait for Generate (G).
- The "changed from default" dot is now a reset arrow; Reset to Defaults keeps locked controls.
- A small status chip over the canvas shows Draft preview, Refining, and Ready.

## README lines

- Heavy algorithms: turn Live off to batch edits, then press Generate (G).

## Help guide / shortcut entries

- Shortcut: `G` - Generate (heavy algorithm with Live switched off), when focus is not in a text field. `G` was unbound; Cmd/Ctrl+G combos are unchanged.
- Help: "Live switch", "Reset arrow", "Seed has no effect" notice, "Draft preview / Ready chip".

## Known gaps

- Nothing reports a percentage today: the Scene3D compose worker returns only a final result (no progress messages),
  and `PreviewScheduler` has no progress event. The chip shows "Refining..." for the bake, and supports percentages
  through `progress(key, fraction)` / `track()`'s `report`. Real fractions need worker progress messages (a PRH item).
- There are no generic per-control padlocks on main (only pendulum padlocks, `pendulumParamLocks`). Reset honors
  `params.paramLocks[id]` (generic hook for the padlock lane) and pendulum locks (the pendulum list is kept whole). The
  per-control arrow ignores locks (an explicit click); say if it should not.
- Harmonograph/Lissajous hide the seed row entirely (`SEEDLESS_ALGOS_LIST`), so their declarations only matter if that list shrinks. Harmonograph gap jitter does use the seed while the row is hidden.
- Live state is session-only.
- `index.html` loads the wave 0 foundation scripts twice (lead's commit lists them in two blocks); harmless, but one block can go.

## PRH hardening ideas

- Persist Live per layer once the layer format has a UI-state slot.
- Add progress messages to `compose-worker.js` and `ComposeClient.run({ onProgress })`, then call `PreviewStatus.progress`.
- Declare seed relevance for more algorithms (needs a per-algorithm audit of rng/noise use).
