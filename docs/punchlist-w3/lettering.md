# Wave 3 - lettering lane (broad-nib mode)

Branch `pw3/lettering`, base 502d4f94 (v1.5.69).

## Built
- Broad-nib (parallel pen) mode for Text layers. Params: `broadNib` (off by default), `nibWidth` (mm), `nibAngle` (degrees, counter-clockwise from horizontal, default 40), `nibPreview`, `nibSizeFollow`, `nibCapNibs` (default 7). Defaults are in `src/config/defaults.js`.
- Plotted output stays the single centreline of each stroke (a parallel pen draws the width itself). Every stroke gets `meta.nib = { width, angle }` so machine output and the preview can read it. With the mode off, output is byte-identical (proved by a unit test).
- Swept-nib preview: the canvas draws each stroke as a flat nib lays it down. The nib edge sweeps along the stroke, so a stroke across the edge is full width and a stroke along the edge is a hairline. Preview only; export is unchanged. Drawn by `Renderer.drawNibPreviews()` from pure geometry in `Vectura.TextNib`.
- Swept-nib specimen in the Text panel: twelve test strokes every 15 degrees, drawn with the live nib width and angle.
- Size follows the nib: with "Size Follows Nib" on, cap height = `nibCapNibs` x nib width (default 7 nib widths). The Size control dims while this is on.
- Rotation warning: the panel states that broad-nib text cannot be rotated. If the layer rotation is not 0, it shows a stronger warning with the angle. The preview nib angle stays fixed to the paper, so a rotated layer shows the true thick and thin result.
- Existing nib support: the pen model has a `nibDirectional` width variation for fountain pens (ink renderer). It is a width wobble, not a flat-nib sweep, so this lane did not reuse it and did not touch `ink-renderer.js`.

## Files touched
New: `src/core/text/nib.js`, `tests/unit/text-broad-nib.test.js`, `tests/integration/text-broad-nib-panel.test.js`, `docs/punchlist-w3/lettering.md`, `docs/punchlist-w3/shots/lettering-*.png`.
Shared (small, additive, marked `w3-lettering`): `index.html` (1 script tag), `src/config/defaults.js` (text params), `src/core/algorithms/text.js` (size follow, meta stamp), `src/render/renderer.js` (one overlay method and one call), `src/ui/ui-text-panel.js` (section, 2 scrubs), `src/ui/skin/components.css` (one block at the end).

## CHANGELOG
- Added Broad Nib mode for Text: preview each stroke as a flat nib draws it (thick across, hairline along) from nib width and angle, with a nib specimen, a no-rotation warning and an option to size the type in nib widths.

## README
- Text: Broad Nib (parallel pen) mode with a swept-nib canvas preview, a specimen, and type size that follows the nib. Output stays single-line.

## Help guide
"Turn on Broad Nib to letter for a parallel pen. Set Nib Width and Nib Angle (about 40 degrees suits italic hands). The canvas shows each stroke as the flat nib draws it: full width across the nib edge and a hairline along it. The plot itself is the single line. Size Follows Nib sets the cap height to seven nib widths. A real nib cannot turn with the text, so do not rotate a broad-nib layer; change the nib angle instead."

## Shortcuts
None added.

## Known gaps
- The preview does not use the ink renderer (no bleed or texture); it is a flat fill in the pen colour.
- The Size field still shows the old value while Size Follows Nib is on (it is dimmed, not rewritten). In fit-to-frame mode the fit rescales the nib-sized text.
- Size follow and the nib angle apply to stroke faces; web (outline) faces ignore the sweep meaningfully (they are outlines).
- The rotation warning in the panel updates when the panel refreshes, not live while rotating on canvas.
- No machine-side use of `meta.nib` yet (for example automatic pen angle for a nib holder).
- Preview is hidden from the optimization and draw-order reveal views (it draws as a plain overlay).

## PRH ideas
- Offer a "nib-true" export: flat-nib thick strokes as filled outlines or hatch for pens that are not parallel pens.
- Per-stroke nib angle drift (hand-held nib wobble) with a seed.
- Golden image of the specimen at several nib angles.
