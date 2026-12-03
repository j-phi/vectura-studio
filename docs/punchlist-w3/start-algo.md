# Wave 3 - start-algo lane

## Built
- **Start from algorithm** on the empty-canvas starting card (the wave 2 card in `src/ui/shell/canvas-onboarding.js`). It is the fourth action, after Draw, Write and Import. It has the same card button look, a wave icon in the same stroke style, and a description line.
- The button opens the existing Add Layer algorithm list (`#lvl-algo-submenu`, built and wired in `src/ui/shortcuts.js`). There is no second list. The list opens under the button (above it when there is more room there), clamped to the viewport, with its height capped to the free room.
- A pick runs the existing Add Layer handler: one history step, `engine.addLayer` (defaults plus factory preset), selection, the "Added <type> layer" toast, layer list and controls refresh. The card goes away because the sheet now has a layer. One undo removes the layer and brings the card back.
- Cancel: Escape, Tab, a second press on the button, or a press outside the list and the button. Nothing is added and the card stays as it was. Escape and Tab return focus to the button.
- Keyboard: Enter or Space on the button opens the list and focuses the first algorithm. Arrow Up/Down, Home and End move; Enter or Space picks. The button has `aria-haspopup="menu"` and `aria-expanded`; the list gets `role="menu"`, its rows `role="menuitem"`.
- Touch: tap opens, tap a row picks (the list's existing touch sizing applies).
- The action row is now an even grid: four across on a wide sheet, two by two on a phone.

## Files touched
New: `tests/e2e/start-from-algorithm.spec.js`, `docs/punchlist-w3/start-algo.md`, `docs/punchlist-w3/shots/start-algo-{desktop,mobile}-{menu,picker,result}.png`.
Shared (small, additive, marked `w3-start-algo`):
- `src/config/onboarding.js` - the `algorithm` action and the `algorithmPickerLabel` string.
- `src/ui/shell/canvas-onboarding.js` - icon, `openAlgorithmPicker` / `closeAlgorithmPicker`, the `picker` branch in `runAction`, close-on-hide in `refresh`.
- `src/ui/shortcuts.js` - one guard line: the mouse-leave hide timer of `#lvl-algo-submenu` skips while the card owns the list.
- `src/ui/skin/components.css` - one `w3-start-algo` block after the `w2-workflow` block (grid row, open state, focus ring).
- `src/ui/modals/help-shortcuts.js` - help text for the empty sheet.
- Tests updated for the new contract: `tests/e2e/canvas-onboarding.spec.js` (four actions), `tests/unit/canvas-onboarding.test.js` (action ids).

## CHANGELOG line
- Added "Start from algorithm" to the empty-canvas starting card: it opens the Add Layer algorithm list and adds the picked layer with its usual settings (one undo removes it).

## README line
- Empty sheet: start with Draw, Write, Import or Start from algorithm (the Add Layer algorithm list, right on the canvas).

## Help guide text
- On an empty sheet pick Draw, Write, Import or Start from algorithm. Start from algorithm opens the Add Layer algorithm list and adds the one you pick with its usual settings (Escape cancels; one undo removes it). (Landed in `help-shortcuts.js`.)
- No new keyboard shortcuts.

## Known gaps
- On a phone the list opens above the button and can overlap the top bar; it stays inside the viewport and scrolls.
- On a phone the controls pane does not open by itself after the pick. This matches Add Layer on a phone (the layer is selected and the context bar shows it).
- The list stays the plain Add Layer list: no search field and no preset thumbnails.
- The `role`/`tabindex` attributes stay on `#lvl-algo-submenu` rows after the first use (harmless for the Layers panel route).

## PRH ideas
- Type-ahead search in the shared algorithm list (Layers panel, context bar and this card at once).

## Tests
- RED against base 502d4f94: `tests/e2e/start-from-algorithm.spec.js`, 3 failed (no `algorithm` action on the card).
- GREEN: `tests/e2e/start-from-algorithm.spec.js` and `tests/e2e/canvas-onboarding.spec.js`, 7 passed. `tests/unit/canvas-onboarding.test.js`, 5 passed.
- Not run here (the orchestrator's queue policy): `test:feedback` and the full suites. The integrator runs them after merge.
- Live: Playwright on http://localhost:8323 at 1440x900 and 390x844 (touch). The pick added one `spiral` layer, hid the card and the list, and set the Algorithm control to Spiral. No page errors.
