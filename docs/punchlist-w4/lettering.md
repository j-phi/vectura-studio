# Wave 4 - lettering lane (nib-sized blackletter faces)

Branch `pw4/lettering`, base `feat/punchlist-w4` (v1.5.76).

## Built
- Three new single-stroke faces drawn for the wave 3 broad nib: **Textura (Gothic)** (`ss-textura`), **Blackletter** (`ss-blackletter`) and **Rotunda** (`ss-rotunda`). They list after the bundled pack in the font picker under Single-stroke.
- Authored in nib widths. One nib width is 2 font units, the nib angle is 40 degrees (the Text panel default). Capitals are 14 units, seven nib widths. The x-height is 10 units, five nib widths. Ascenders reach the cap line and descenders go to 18.4.
- Thick and thin come from the nib, not from the data. Stems are vertical strokes (about 1.5 of 2 units wide under the nib). Hairlines run along the nib edge (rising to the right at 40 degrees): flags on stem tops, the join strokes of n, m, h, r, and one diagonal of v, w, x, A, Z. A diamond is a short stroke across the edge, so foot diamonds, dots and tittles come from the nib. With the nib preview off the plot shows the plain centreline.
- Textura: tight, broken (octagonal) bowls, angular arches, diamond feet. Blackletter: angular bowls with rounded shoulders, diamond feet. Rotunda: round bowls and shoulders, hairline flick feet, wider letters.
- Cover: A-Z, a-z, 0-9 and punctuation `. , : ; ! ? - en-dash ' " ` ( ) [ ] { } / \ | + = * < > # % & @ $ ^ ~ _ degree`. Every printable ASCII character has strokes. Accents compose from the base glyph through the existing Latin-1 mechanism.
- Face data carries a `nib` record `{angle: 40, capNibs: 7, xNibs: 5, widthUnits: 2}`. New loader accessor `Vectura.StrokeFont.faceNib(id)` returns it (null for other faces) so a later UI step can auto-fill the nib angle.
- Glyph data is our own drawing, generated from `scripts/stroke-fonts/nibfaces.js` (edit the generator, then run `node scripts/stroke-fonts/nibfaces.js`). Nothing is copied from any font.

## Files touched
New: `scripts/stroke-fonts/nibfaces.js`, `src/core/text/fonts/textura.js`, `src/core/text/fonts/blackletter.js`, `src/core/text/fonts/rotunda.js`, `tests/unit/stroke-font-nib-faces.test.js`, `docs/punchlist-w4/lettering.md`, `docs/punchlist-w4/shots/lettering-*.png`.
Shared (small, additive, marked `w4-lettering`): `index.html` (3 script tags), `src/core/algorithms/stroke-font.js` (PACK_ORDER push, `faceNib`), `src/core/text/fonts/LICENSE` (names), `tests/unit/stroke-font-pack.test.js` (face list now has 11 faces).

## CHANGELOG
- Added three nib-sized blackletter single-stroke faces (Textura, Blackletter, Rotunda) drawn in nib widths for Broad Nib mode: capitals seven nib widths tall, thick stems, diamonds and hairlines from the nib.

## README
- Text: Textura (Gothic), Blackletter and Rotunda single-stroke faces authored for the broad nib (capitals seven nibs tall; A-Z, a-z, 0-9, punctuation).

## Help guide
"Textura (Gothic), Blackletter and Rotunda are single-stroke faces drawn for a flat nib. Turn on Broad Nib, keep the angle at 40 degrees and turn on Size Follows Nib: capitals are then seven nib widths tall, the stems come out thick and the diamonds and hairlines appear. Without Broad Nib they plot as a plain single line."

## Shortcuts
None added.

## Known gaps
- Letters are drawn for a 40 degree nib. At other angles the thick and thin parts shift (hairlines thicken or stems thin); the shapes stay legible but the contrast drops.
- Picking the face does not yet switch Broad Nib on or set the angle; `StrokeFont.faceNib(id)` is the hook for that.
- Capitals are simplified (no Lombardic or Fraktur swashes). Textura has no ligatures or long s, and no alternate double-story a.
- The symbols `# % & @ $ ^ ~ { } [ ] / \ | + = * < >` are plain geometry, not nib-tuned.
- The Text panel face preview still shows the plain centreline; the nib shape appears on the canvas.
- Plot output draws the diamond feet and dots as short ticks (the centreline); they only look like diamonds with a real flat nib or the preview.

## PRH ideas
- Auto-apply `faceNib` (angle, cap nibs) when the user picks a nib face.
- Kerning pairs for the Textura minims (the stem-to-stem spacing is uniform today).
- Golden image of each face under the nib sweep.
