# Wave 4 - presentation lane

## Built
- **Gallery** (View > Gallery). A dialog of 14 finished projects. Each tile shows a drawing of the project and one button: "Open an editable copy".
  - Every item is a full project. Six are `.vectura` files that ship in `examples/`. Eight are bundled presets that the Start Page turns into a project (`StartPageArtRenderer.presetPayload`). An item whose preset is missing is left out.
  - The copy is a deep clone of the source. The layers keep their generator type and settings, so every control still works. The first layer is selected.
  - The copy is named "<title> copy", is marked unsaved, has no recent id and no file handle. Save never writes over the source, and the source object is never changed (tested with a before/after JSON compare, and by editing the copy and opening it again).
  - It asks before it replaces unsaved work (same dialog as Open). A failed load shows a toast and a status line and opens nothing.
  - Thumbnails render one after another through the Start Page renderer, on a private engine. The live editor is not touched.
- **Generator field guide** (View > Generator Field Guide). A searchable page of 47 generators and 21 layer effects (68 cards).
  - Each card has a preview, a plain blurb and a badge (Stable, Beta, Experimental).
  - Generator blurbs are the first sentence of `descriptions.js`. Effect blurbs and all badges live in `src/config/presentation-guide.js`. Generator previews are drawn lazily from a bundled preset of that type. Effect previews use the existing `EffectThumb.sample` drawings. 3D, code and image generators draw no preview (list in config).
  - Search needs every word and matches name, type id, blurb and badge. A menu filters by kind and by stability.
  - "Add layer" on a generator card adds that layer (one undo step) and closes the guide.
- Both dialogs close with Escape, a click outside, or Close. Focus returns to the opener.

## Files touched
New: `src/config/presentation-guide.js`, `src/ui/panels/presentation-gallery.js`, `src/ui/panels/presentation-fieldguide.js`, `tests/integration/presentation-w4.test.js`, `tests/e2e/presentation-w4.spec.js`, `docs/punchlist-w4/presentation.md`, `docs/punchlist-w4/shots/presentation-*.png`.
Shared (small, additive, `w4-presentation` blocks): `index.html` (two View menu items, three script tags), `src/main.js` (one init line), `src/ui/skin/components.css` (one block after `w3-presentation`).

## CHANGELOG
- Added Gallery (View menu): finished projects open as editable copies tied to their generator. The copy is unsaved and never overwrites the gallery original.
- Added Generator Field Guide (View menu): a searchable page of every generator and layer effect with a preview, a plain blurb and a Stable, Beta or Experimental badge, plus an Add layer button.

## README
- Gallery: open any gallery project as an editable copy from View > Gallery. Generator field guide: search all generators and effects from View > Generator Field Guide.

## Help guide text
- Open View > Gallery. Press "Open an editable copy" on a project. It opens as a new, unsaved project named "<title> copy". Change anything: the original in the gallery stays as it is.
- Open View > Generator Field Guide. Type to search. Use the menus to show only generators, only effects or one stability level. Press "Add layer" to start a layer from a generator. Esc closes the guide.

## Known gaps
- The gallery list is fixed in config. Users cannot add their own items yet, and there is no "save to gallery".
- Gallery files load with `fetch`, so they need http(s). Opened from `file://` the six file items show a load error; the eight preset items still work.
- The `petalis-bloom.vectura` example draws no paths in the private thumbnail renderer (0 paths), so it is not in the gallery.
- Stability badges are a hand-kept map in config, not read from the code. A new generator is Stable until someone lists it.
- Effects with no description-style blurb in `descriptions.js` have their blurbs in the new config file. 3D, code and image generators show no preview.
- Previews are drawn once per session and use the fixed Start Page pen and paper, not the user's.

## PRH ideas
- Read stability from a field on each algorithm definition. Let users pin a project to their own gallery. Cache gallery thumbnails in the Start Page IndexedDB store.
