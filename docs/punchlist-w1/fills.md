# Wave 1 lane: fills (Influence maps)

## What was built
- `Vectura.InfluenceMaps` (`src/core/fields/influence-maps.js`): per-layer FieldMap with channels `density`, `angle`, `size`, stored as `layer.params.influenceMaps = { v:1, field:<FieldMap.serialize()> }`. Files without the key load unchanged; the app-wide undo, duplicate and .vectura save carry it because it is plain params JSON. Sampling API: `sample(layerOrParams, channel, x, y)` (null when absent), `strength(...)` (angle confidence), `forGenerator(params)` (null when nothing is painted), plus `ensure/commit/remove/paint/clearChannel/beginStroke/cancelStroke`. Brush modes add / subtract / set / smooth; angle paints the stroke direction.
- Paint influence mode + heat overlay (`src/ui/panels/influence-panel.js`): floating "Influence maps" panel at the bottom-right of the canvas (channel, mode, size, strength, softness, set value, Show map, Clear channel). An overlay canvas captures the pointer while the mode is on; heat view for scalar channels, short direction ticks for angle. Never exported (plain DOM canvas). Esc leaves the mode (and cancels a stroke in progress). One history step per stroke (push-before-change); pointercancel restores the FieldMap snapshot and drops that step.
- Flowfield consumer: angle map blends each step's angle toward the painted direction by paint strength; density map adds extra seeds (up to 3x base count where density = 1) by rejection sampling after the base seeds, so base paths are unchanged. No map = identical output (existing hash tests pass).

## Files touched
New: `src/core/fields/influence-maps.js`, `src/ui/panels/influence-panel.js`, `tests/unit/influence-maps.test.js`, `tests/integration/influence-paint-mode.test.js`, this file.
Shared (additive): `src/core/algorithms/flowfield.js` (generator refactor into `traceFrom` + influence hooks), `index.html` (two script tags), `src/ui/skin/components.css` (w1-fills block).

## CHANGELOG lines
- Added influence maps: paint density, angle and size maps on a layer with the new Paint influence brush (add, subtract, set, smooth), with a heat overlay and Show map toggle.
- Flowfield now follows a painted angle map and adds seeds where a density map is painted.

## README lines
- Influence maps: paint where a generator should be denser or follow a direction; saved in the document.

## Help guide text
"Influence maps: open Influence maps (bottom-right of the canvas), choose a channel, press Paint influence and drag on the canvas. Angle paints the direction of your stroke. Flowfield uses Angle and Density. Esc leaves paint mode. Show map keeps the overlay visible; it is never exported."

## Shortcut entries
Esc: leave Paint influence mode (no new key to enter it).

## Known gaps
- `size` channel is stored/painted but no generator consumes it yet.
- Map is in document space sized to the document at first paint; changing document size afterward does not resize it.
- Entry point is the floating panel; not a toolbar button (toolbar.js untouched). Pan while painting needs leaving the mode (wheel zoom is forwarded).
- Presets that capture params will include a painted map.
- Pre-existing: index.html already lists the wave 0 foundation script tags twice (lead commit plus original block).

## PRH hardening ideas
- Resize/re-grid the map on document size change; cap serialized map size in params for very large documents.
- Pointer-pan (space/middle button) forwarding from the overlay; touch pressure for strength.
