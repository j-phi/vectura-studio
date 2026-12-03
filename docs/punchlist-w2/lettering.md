# Wave 2 - lettering lane

## Built
- JSON stroke fonts: Import JSON font (button or drop a file on the Text panel) and Export face under the font picker. Schema in docs/stroke-font-json.md (grid-unit polylines per glyph, advances, capHeight/baseline metrics, optional curve flags and aliases). Polite validation errors, 2 MB cap. Imported faces list under "Imported" and travel with the layer (`params.customFontData`). Bundled faces and the built-in face export in the same format.
- Box-drawing frames and dingbats: the dingbats face now has light, heavy and double lines, corners, tees and crosses (33 glyphs, all 10 units wide, arms meet at identical edge points), plus 18 geometric dingbats (square, triangle, diamond, circle with filled variants, stars, check, cross, arrows). These characters resolve in every stroke face and the built-in face by falling back to the dingbats face.
- Accent composition: Latin-1 accented letters (acute, grave, circumflex, tilde, diaeresis, ring, cedilla) are composed from the base glyph plus a mark placed from the base glyph's bounds, for all 7 text faces and the built-in face. Lowercase i drops its dot under the mark. A face's own glyph always wins.
- Signature mode (Text panel > Signature): natural-size text pinned to a corner (6 choices) inside the margins or centered in the margin band, optional date line (ISO or "Dec 2, 2026"), knockout that clears every other layer's lines behind a padded box per text line (shared mask clipper, keep-outside mode), and plot order: signature ink is stamped `meta.plotLast` and plots right after its pen's other lines in SVG export, plot polylines and the plot-physics stats.

## Files touched
New: src/core/text/stroke-font-json.js, docs/stroke-font-json.md, tests/unit/stroke-font-json.test.js, tests/unit/stroke-font-frames-accents.test.js, tests/integration/text-json-font-panel.test.js, tests/integration/text-signature.test.js, tests/integration/text-signature-panel.test.js, this note.
Shared (small, additive, marked `w2-lettering`): index.html (1 script tag), src/config/defaults.js (text params), src/core/algorithms/stroke-font.js, src/core/algorithms/text.js, src/core/engine.js (knockout in computeLayerDisplayGeometry, plotLast in physics), src/ui/export-svg-builder.js (plotLast partition), src/ui/ui-text-panel.js, src/ui/skin/components.css (one block at the end), scripts/stroke-fonts/dingbats.js + src/core/text/fonts/dingbats.js (regenerated, only that face changed).

## CHANGELOG
- Added JSON stroke-font import and export in the Text panel (schema in docs/stroke-font-json.md).
- Added box-drawing frames (light, heavy, double) and geometric dingbats; they work in every stroke face.
- Added Latin-1 accented letters for all stroke faces, composed from the base letter and a mark.
- Added Signature mode for text: pin to a corner or margin, optional date, knock out lines behind it, plot it last in its pen.

## README
- Text: JSON stroke-font import/export, box-drawing and dingbat frames, composed Latin-1 accents, and a Signature mode that clears lines behind it and plots last.

## Help guide
"Import JSON font loads a single-line font from a file (see docs/stroke-font-json.md); Export face saves the current one. Box-drawing characters (U+2500 range) and shapes like squares, triangles and arrows work in any single-stroke face and join edge to edge. Accented letters such as e-acute are built from the base letter automatically. Turn on Signature to pin the text to a corner of the sheet at its natural size; Knock Out clears other layers' lines behind it by the Padding amount, and the signature plots after the rest of its pen."

## Shortcuts
None added.

## Known gaps
- Knockout is a padded rectangle per text line, not the glyph outline; it only reaches the display/export geometry that goes through displayPaths (like parent masks), not a line-sort optimized layer with optimization on.
- The on-canvas draw-order preview does not yet reflect plotLast; export, plot polylines and stats do.
- Box-drawing heavy weight is a tight double strike (0.6 unit apart), not a filled stroke; mixed-weight junctions (U+250x mixed) are not drawn.
- Composed marks use one size rule (width based); very slanted or script faces may want per-face tuning. Marks are not part of face data, so JSON export lists the face's own glyphs only.
- Signature is point text only (area text ignores it); the date is a fixed stamped value, not "today" at plot time.

## PRH ideas
- Fuzz JSON import with huge counts, NaN, deep nesting and 2 MB files; fuzz knockout with thousands of lines under a signature.
- Golden snapshots of the frame set and accent set per face; a join check for rounded corners with straight lines.

## Review fixes
- Imported-font ids: a different font arriving under a taken name gets a hash-suffixed id; `ensure()` re-registers a layer's own `customFontData` when its id holds another font, so two same-named fonts no longer collide. Layers saved before this keep their old (unsuffixed) ids; two such layers with different data under one id both render correctly because each re-registers its own source on generate.
- `metrics.capHeight` must be 0.001 to 100000 grid units, and other metric and advance values are bounded, so a tiny cap height can no longer produce NaN coordinates.
