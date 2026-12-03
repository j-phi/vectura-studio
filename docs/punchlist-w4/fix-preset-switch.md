# fix-preset-switch: preset picker does not apply a preset

Branch `pw4/fix-preset-switch` (from `feat/punchlist-w4`).

## Reproduction

In a clean profile with Developer Mode off, picking a preset works on all 45 algorithms that have 2+ presets. A Playwright roster sweep found no failure there. The failure needs Developer Mode, which is the curator's normal setting:

- With `SETTINGS.devMode` on, a click on a preset row did not apply the preset. This failed on **45 of 45** algorithms, Cellular Mosaic included. There was no console error.

## Root cause

1. **Dev-mode row controls take the click (main cause).** Developer Mode adds a group `<select>`, a Set-as-default star and a Delete X to each row. The left-pane skin rule made the select a 96 x 30 px native box in the middle of the row. The star and X are `display:none` until hover. When the pointer moved onto the row, they appeared and the row reflowed. The label shrank to about 52 px and the select moved under the pointer. The click then went to the select (`stopPropagation`), so `onApply` never ran. Two-word names such as "Noise Cobbles" wrap, so on Cellular Mosaic most of the row was the select.
2. **Override precedence (same symptom).** The gallery shows localStorage entries under a built-in id as overrides. These come from Dev-mode "Overwrite existing" or a folder pull. The gallery lists, thumbnails and divergence-checks the override. `lookupPreset` in the apply path read the bundled preset first. Picking an overridden preset therefore applied the old bundled params, and the trigger went straight back to "Custom".

## Fix

- `src/ui/skin/components.css`: the dev group select is now an 18 px folder-icon control beside the star and X (44 px wide on coarse pointers). The label gets `min-width: 0` and fills the row. The section title already names the group, and the select title shows it ("Move to group (now: Mosaic)").
- `src/ui/panels/algo-config-panel.js`: `lookupPreset` resolves the localStorage entry first, then falls back to the bundled preset. This applies to the docked gallery and the context-bar Presets flyout.
- `src/ui/components/harmonograph-preset-gallery.js`: the select title includes the current group.

## Tests

- `tests/e2e/preset-pick-dev-mode.spec.js`: roster loop in Developer Mode. For each algorithm with 2+ presets, a mouse click on a non-default preset row must apply it. RED: 45/45 failed. GREEN after the fix.
- `tests/integration/preset-apply-override.test.js`: localStorage override of a built-in id (cellMosaic, flowfield, diffGrowth, lissajous). RED: 4/4 failed (for example "expected 3 to be 10"). GREEN after the fix.

## Not changed (noted)

- Live off on a heavy algorithm (Cellular Mosaic is heavy) also holds a preset pick until Generate. This is by design in `live-gate.js`. A product decision could make a preset pick force one regeneration.
- On short windows the popover opens downward past the panel bottom. `overscroll-behavior: contain` on the popover stops wheel-scrolling the panel while the pointer is over it.
- Fresh flowfield, grid, halftone, moire, petalisDesigner, radialRays, rainfall and phylla layers show "Custom" in the trigger before any edit.

## CHANGELOG line

- Fixed: picking a preset did nothing in Developer Mode. The row's group menu took the click on every algorithm. A preset overwritten in the browser now applies its saved values instead of the bundled ones.

## Screenshots

- `shots/fix-preset-switch-1-devmode-popover.png`: Developer Mode popover, compact row controls.
- `shots/fix-preset-switch-2-stained-glass-applied.png`: Stained Glass applied by a row click.
- `shots/fix-preset-switch-3-noise-cobbles-applied.png`: Noise Cobbles applied next.
