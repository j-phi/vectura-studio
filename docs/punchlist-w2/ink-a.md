# Wave 2 — ink-a lane (ink sets, My ink sets, optical mixing)

## What was built

1. **Ink sets with roles and a pen-count fallback.** An ink set names five roles: Key, Shadow, Accent, Tint, Paper.
   Choosing n pens (1 to 5) uses the first n roles; a role without a pen falls back Tint -> Accent -> Shadow -> Key
   (Paper borrows the Tint chain), so every count gives a coherent sheet. New "Ink set" section in the Pen / Paper
   tab (between Paper and Pens) with a set picker, role swatches (roles beyond the count are dimmed and say which role
   stands in), and a 1 to 5 pen stepper. Stepping up adds the pens the count needs, colored from the set, and never
   recolors existing pens. `Vectura.InkMix` (`src/core/ink-mix.js`) is the resolver API; a generator or tone style
   puts `meta.role` on a stroke (or `entry.role` on an Image Trace stack entry) and Image Trace maps it to a pen.
   Documented in `docs/foundation-interfaces.md` F5.
2. **Palette library.** Five built-in sets plus My ink sets on a `Vectura.UserLibraryStore` (`vectura.inkSets`,
   outside any document). Save as set takes the first n pens' colors. Export my ink sets / Import ink sets…, rename,
   delete. Apply adds missing pens only; Apply and recolor also recolors the pens in use. Each is one undo step.
3. **Optical colour mixing** as a new Image Trace tone style, `opticalmix` ("Optical mix"). A tone field is
   separated into n pens; pen i hatches at base + 180 * i / n degrees; each pen's coverage rises with tone like a
   cross-hatch layer; coverage becomes straight two-point segments by ordered (Bayer) threshold dither along each
   hatch line. Strokes carry the role, not a color, so a palette switch (recolor) repaints without regenerating, and a
   pen-count change regenerates. Line pitch clamps to 1.45 x the widest pen in use.
   Why a tone style and not a new algorithm: it reuses the Image Trace picture source, tone adjustments (gamma,
   levels, blur, invert), stack (tonal masks, several styles per layer), ink report and thumbnail UI with no new
   generator, defaults, preset or panel plumbing; the stack already carries per-entry pens.

## Review fixes

- The Ink set pen count is saved in the document (`settings.inkMix.count`; absent in older files = follow the pen list), tracked by the unsaved-changes fingerprint and by undo history.
- Stepping the count with no set chosen now pushes history; the regenerate step only touches Image Trace layers with a role or Optical mix entry.
- Visual check (Playwright, in-process server, 1600x1000): Ink set section opened, stepper 1 to 5, Apply and recolor, Save as set prompt; Optical mix on a synthetic photo (lit sphere) on Kraft paper with Kraft and white at 5 pens (white pen included); switching to Process mix recolored the pens with the geometry object unchanged (same path array, 22437 paths) and no console errors.

## Files touched

New:
- `src/config/ink-sets.js`, `src/core/ink-mix.js`, `src/core/ink-library.js`
- `src/core/tone/styles/optical-mix.js`
- `src/ui/panels/ink-set-panel.js`
- `tests/unit/ink/ink-mix.test.js`, `tests/unit/ink/optical-mix.test.js`
- `tests/integration/ink-set-panel.test.js`, `tests/integration/optical-mix.test.js`
- `docs/punchlist-w2/ink-a.md`

Shared (additive, `w2-ink-a` blocks):
- `index.html` — Ink set section markup (before `#pens-global-section`), script tags for the config/core files, the panel and the tone style
- `src/app/app.js` — captureState / applyState / _documentFingerprint carry `inkMix.count`
- `src/ui/ui.js` — `InkSetPanel.installOn` and one `initInkSetSection()` call
- `src/ui/skin/components.css` — one block at the end
- `src/core/algorithms/image-trace.js` — `inkRolePen` / `roleWidthMm`, `role` kept by `normalizeStack`, role -> `meta.penId`
- `src/ui/panels/image-trace-panel.js` — control labels for `opticalmix`
- `docs/foundation-interfaces.md` — new section F5

No edits to the pen / paper catalogue data, `pen-picker-popover.js`, `pen-models.js`, `palettes.js`.

## CHANGELOG lines

- Added ink sets: five roles (Key, Shadow, Accent, Tint, Paper) with a pen-count stepper (1 to 5) in the Pen / Paper tab; roles without a pen fall back to the nearest role that has one.
- Added My ink sets: save the sheet's inks as a named set, export and import them, and apply a set without recoloring existing pens (or with Apply and recolor).
- Added the Optical mix style to Image Trace: a picture is hatched in the sheet's pens at spread screen angles so the colors mix optically; switching the ink set recolors it instantly.

## README lines

- Features -> Pens & Paper: "Ink sets — named sets of five pen roles (Key, Shadow, Accent, Tint, Paper) with a 1 to 5 pen stepper and automatic fallback; save, export and import your own."
- Features -> Image Trace: "Optical mix style — crossed hatching in several pens at spread screen angles."

## Help guide text

> **Ink sets.** Open Pen / Paper > Ink set. A set names five roles: Key (darks), Shadow, Accent, Tint and Paper (a
> paper-colored highlight pen). Use the Pens stepper to choose how many pens the sheet uses: with 3 pens the Tint
> role is drawn by Accent, with 1 pen everything is Key. Apply adds the pens the set needs and leaves your inks
> alone; Apply and recolor also changes the colors of the pens in use. Save as set… keeps the current inks in My ink
> sets, which you can export and import from the ⋯ menu.
>
> **Optical mix.** In Image Trace, pick the Optical mix style. Each pen hatches at its own angle, so where the lines
> cross the eye blends the colors. "Pens (0 = sheet)" follows the Pens stepper. Changing the ink set recolors the
> drawing without redrawing it.

## Shortcuts

None.

## Known gaps

- Optical mix separates by tone only (a darkness field shared by all pens); the palette supplies the hue. A
  colour-accurate separation (solving each pixel's color from the pens' inks) is the stretch goal and is not built.
- The sheet pen count (`SETTINGS.inkMix`) is not saved inside a document: a reopened document uses
  min(pen count, 5) until the stepper is touched. Layers that set `Pens` explicitly are unaffected.
- Only Image Trace resolves roles. Other generators can set `meta.role` but nothing resolves it for them yet.
- The Image Trace panel has no per-entry role picker (the API exists as `entry.role`).
- The Paper role is a pen (a paper-colored highlight pen, e.g. white on kraft); applying a set does not change the paper color.
- Visual check not observed in this VM (see the lane report): headless Chromium could not launch (missing libXdamage).
- Pen-count changes regenerate Image Trace layers only.

## PRH hardening ideas

- Property test: for random pen counts and roles, every stroke's resolved pen exists in the document.
- Fuzz My ink sets import (poisoned keys, huge names, 64+ sets).
- Playwright pass: stepper and Apply on touch, kraft paper with a white Key pen.
