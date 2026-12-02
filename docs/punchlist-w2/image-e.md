# Wave 2 - image-e lane

## Built
- Weave "Engraved Ribbon" and "Stepped Bars" styles (`weaveStyle` ribbon/block; default `wave` = classic, byte-identical). Lines widen in shadow and vanish in light via several parallel offset passes inside a tone-driven ribbon. Controls: Lines, Line Angle, Max Width, Width Law (gamma), Light Cutoff, Width Passes, Pen Gap, Posterize Levels, Cell Width (bars), Relief Source (tone / blurred mask / none), Relief, Mask Blur, Carrier Wave (amp, length, row shift), Second Pen Offset (second copy on the next pen). Point budget with a note naming Lines / Width Passes / Cell Width.
- Dotscreen "Glyph Field" (`glyphMode` on halftone.js, default off): square, hex, golden-angle, concentric lattices; glyphs cross, plus, x, dash, ellipse, circle, pen tap; size / angle / aspect from tone, fixed, or Noise Rack channels 1-4; collinear overlapping arms merge into one woven line; tone bands (1-4) pick pens; drop-out via Light Cutoff (dotThreshold). Halftone hosts a Noise Rack stack (last in the panel; its starter row is on so Noise Channel 1 works). Weave does not read a Noise Rack.
- Presets: weave-engraved-portrait, weave-block-bars, dotscreen-cross-lattice-moire.

## Files touched
New: src/core/algorithms/{image-weave-ribbon,halftone-glyph,image-noise-field}.js, tests/unit/image-e-ribbon-glyph.test.js, user-presets/imageWeave/{weave-engraved-portrait,weave-block-bars}.vectura, user-presets/halftone/dotscreen-cross-lattice-moire.vectura.
Shared (small, additive, w2-image-e blocks): index.html (3 script tags), src/config/defaults.js, src/config/descriptions.js, src/core/algorithms/halftone.js, src/core/algorithms/image-weave.js, src/ui/controls-registry.js, src/ui/panels/noise-rack-panel.js, src/config/user-presets.js (bundled output).

## CHANGELOG
- Weave gains Engraved Ribbon and Stepped Bars styles (tone-width ribbons, relief, carrier wave, posterize, second pen).
- Dotscreen gains Glyph Mode (lattices, glyphs, tone or Noise Rack driven size/angle/aspect, woven merge, tone-band pens).

## README
- Weave: engraved ribbon / stepped bars. Dotscreen: glyph field lattices.

## Help guide
- Weave: pick Style > Engraved Ribbon, raise Width Passes for heavier lines, Relief bows lines with the picture. Dotscreen: turn on Glyph Mode, make Max Size above 1 so arms overlap into a woven lattice.

## Shortcuts
- None.

## Known gaps
- Ribbon and ellipse/circle glyph strokes are dense samples; they are no longer flagged straight, so the layer's Curves toggle fits beziers, but with Curves off they draw as polylines.
- Lattices over 600k nodes are spread to a wider node pitch (note names Dot Spacing) rather than truncated.
- A Noise Channel Source whose rack row is off or missing still falls back to tone.
- Glyph node order is top to bottom, so hitting Max Dots leaves the bottom empty (note names Max Dots).
- Second-pen offset and tone bands only assign pens when the document has more than one pen.
- Visual check used busy line-art/mosaic reference images, not a smooth-tone portrait; preset tuning on a real photograph is not verified.

## PRH ideas
- Fuzz ribbon with lineCount 1000, widthPasses 9, huge relief; glyph field at spacing 0.6 on large pages.
