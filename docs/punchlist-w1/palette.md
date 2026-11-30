# Wave 1 — palette lane (command palette)

## What was built

A keyboard-first command palette. **Shift+Cmd/Ctrl+P** opens it (toggles closed again). Fuzzy search with
highlighted matched letters over:

- **Commands** — every visible menu bar item (File, Edit, Object, View, Insert, Help; Effect too once that menu is
  unhidden), harvested from the live `#top-menubar` DOM on every open, so labels, enabled state, checkmarks and
  shortcut hints stay in sync with the menus. Disabled items are dimmed and show the menu item's `title` as the
  reason when it has one (for example "Add a layer to enable export"). Rows of a submenu are listed as
  "Open Recent: Name".
- **Context-aware layer verbs** — "Hide layer 'Waves'" / "Show layer 'Waves'", "Lock layer 'Waves'" (and group
  wording for groups), taken from the layer context menu so the labels are not re-implemented.
- **Algorithms** — "New layer: Flowfield" for every drawable algorithm (same path as Add Layer), plus
  "Switch layer to: Spiral" for the active layer (drives the docked Algorithm select, so history, regen and
  rebuild are the app's own).
- **Presets** — "Preset: Calm" for the active layer's preset library (built-in and user), current one checked.
- **Panels** — Show/Hide Generator / Layers / Formula panel, "Go to tab: Effects", "Go to panel: Algorithm
  Configuration" (expands a collapsed section and focuses its header).

Group headers (Recent, Commands, Algorithms, Presets, Panels), shortcut hints on the right, recent commands float
to a "Recent" section on an empty query and get a score bonus while searching. Esc closes, Up/Down/PageUp/PageDown
move, Enter runs, mouse hover/click works, Tab is trapped, focus returns to the element that had it. Disabled
rows can be highlighted but Enter does not run them (the live region announces why).

## Decision for the lead: the shortcut

The brief asked for Shift+Cmd/Ctrl+P, but **Shift+Cmd/Ctrl+P is already Import SVG** (File menu, `shortcuts.js`)
and Cmd/Ctrl+K is Document Setup. I did not remove or move either. The palette uses **Shift+Cmd/Ctrl+P** instead.
It is one constant (`OPEN_SHORTCUT` in `command-palette.js`); to switch to Shift+Cmd/Ctrl+P, also re-home Import SVG
and update its menu hint in `index.html` plus the help guide row. A regression test pins that Shift+Ctrl+P still
fires Import SVG and Ctrl+K still opens Document Setup.

## Files

New:
- `src/ui/shell/command-registry.js` — `UI.CommandRegistry`: `fuzzyMatch`, `harvestMenus`, `createRegistry` (sources, recents, search, run)
- `src/ui/shell/command-sources.js` — `UI.CommandSources`: menu / layer / algorithm / preset / panel sources
- `src/ui/shell/command-palette.js` — `UI.CommandPalette`: overlay, `open()`, `close()`, `toggle()`, `isOpen()`
- `tests/unit/command-registry.test.js`, `tests/unit/command-sources.test.js`, `tests/integration/command-palette.test.js`
- `docs/punchlist-w1/palette.md` (this file)

Shared files touched (additive only):
- `index.html` — three script tags after `shell/header.js`
- `src/ui/skin/components.css` — one block at the end, `/* === w1-palette start/end === */`

## CHANGELOG lines (Unreleased / next version)

- Added a command palette (Shift+Cmd/Ctrl+P): fuzzy search over every menu command, "New layer" and "Switch layer to" algorithm commands, the active layer's presets and panels/tabs, with highlighted matches, shortcut hints, dimmed unavailable commands with the reason, and recent commands first.

## README lines

- Features → UI & Workflow: "Command palette — Shift+Cmd/Ctrl+P opens a searchable list of every menu command, algorithm, preset of the current layer and panel; recent commands rise to the top."
- Keyboard shortcuts table: `Shift+Cmd/Ctrl+P` — Command palette.

## Help guide text and shortcut list

Help guide (a short "Command palette" section, near the keyboard/shortcut material):

> **Command palette.** Press Shift+Cmd/Ctrl+P to search everything the menus can do. Type a few letters of a
> command, algorithm or preset ("hatch", "export", "new layer flow"); matching letters are highlighted. Use the
> Up and Down arrows to move, Enter to run, Esc to close. Commands that are unavailable right now are dimmed and
> say why. Recently used commands appear first. "New layer: …" adds a layer; "Switch layer to: …" changes the
> current layer's algorithm; "Preset: …" applies a preset to the current layer.

Shortcut list entries:
- `Shift+Cmd/Ctrl+P` — Open the command palette (press again, or Esc, to close)
- Inside the palette: `Up` / `Down` — Move, `PageUp` / `PageDown` — Move by 8, `Enter` — Run, `Esc` — Close

## Known gaps

- No visible button for touch/phone (there is no keyboard shortcut there). A header or Help-menu entry that calls `Vectura.UI.CommandPalette.open()` is the obvious follow-up; it needs an `index.html` header edit, which I left out of this lane.
- The Effect menu is hidden in the current build, so its commands are not listed; its submenus are filled lazily on open and are not harvested.
- The layer verbs use the layer context menu's `_itemsFor` / `_runAction` (documented there as test helpers) so the labels stay single-source. If those are renamed, `layerSource` quietly lists nothing; a small public `LayerContext.verbsFor(layer)` would be cleaner.
- Panel commands cover the left pane sections/tabs and pane toggles; right-pane (layers) sub-panels and Document Setup tabs are not listed yet.
- Fuzzy matching is label-first, with category/keywords as a fallback (no highlight for fallback hits). No typo tolerance.

## PRH hardening ideas

- Persist per-command usage counts (not just the last 8) to rank by frequency as well as recency.
- Add a `commands` section to `docs/` describing how other lanes register palette commands via `UI.CommandPalette.getRegistry().addSource(fn)` so new features appear without touching the menu.
- E2E (Playwright) pass for the palette on the touch roster once a touch entry point exists.


## Lead change at integration

Owner call (2026-11-29): the palette uses Shift+Cmd/Ctrl+P, the VS Code convention. Import SVG moved from Shift+Cmd/Ctrl+P to Cmd/Ctrl+I (menu hint, shortcut handler and help list updated).
