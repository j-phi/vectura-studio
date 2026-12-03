# Wave 3 lane image-a: Image Trace multi-ink separation and residual style stack

## Built
- **Ink separation** (`inkSeparation`: off / black / duotone / cmyk, default off). The picture is split into one grey tone raster per ink
  (`Vectura.InkSeparation.separate`). Each ink runs the whole style stack on its own tone and prints on its own pen: ink 1 -> pen 1,
  ink 2 -> pen 2 ... in document pen order (wraps when there are fewer pens; a message in the report names the shortfall).
  CMYK: C/M/Y/K from RGB with full black generation (neutral greys print black only; pure red prints magenta + yellow). Duotone: a shadow ink
  (deep tones) and an accent ink (lights and mids). Styles that have `angleDeg` get a per-ink angle offset (CMYK 15/75/0/45 on a 45 degree hatch;
  duotone 45/75) so the inks do not stack in the same direction. Strokes carry `meta.ink`.
- **Registration marks** (`registrationMarks`, shown when separation is on; also works with it off). Four circle-and-cross marks in the corners
  of the drawable area, identical on every ink pen. The picture is fitted inside them (inset 8.25 mm per side) so margin truncation keeps the marks.
- **Residual stack** (`residualStack`, switch "Next layer only fills what is left", default off) with a per-style `usage` 0.05-1 slider
  ("Usage (share of darkness consumed)", shown in the style editor while the switch is on). After a style draws, its strokes are rasterised at pen
  width, spread over about 2.5 line gaps, and `usage * deposited` is subtracted from a working copy of the tone; the next style reads that
  residual. Tonal masks still use the original tone. With separation on, each ink has its own residual.
- Image Trace panel: Inks section (select + marks checkbox), the residual switch above the style stack, an "Inks: Cyan = Pen 1, ..." chip in the style editor.
- Existing output is byte-identical with every new option off (test compares against a build without the new module).

## Files touched
New: `src/core/tone/ink-separation.js`, `tests/unit/image-trace-w3-image-a.test.js`, `docs/punchlist-w3/shots/image-a-*.png`, this note.
Shared (small, additive, `w3-image-a` blocks): `src/core/algorithms/image-trace.js` (stack loop restructured into per-ink passes; tone cache is a small Map; `usage` in `normalizeStack`; `maskTone` arg on `generateEntry`),
`src/config/defaults.js` (3 imageTrace keys), `src/ui/controls-registry.js` (Inks section, residual switch), `src/ui/panels/image-trace-panel.js` (usage slider, ink chip), `index.html` (1 script tag).

## CHANGELOG lines
- Image Trace: multi-ink separation (Black, Duotone, CMYK) with one pen per ink and optional registration marks.
- Image Trace: "Next layer only fills what is left" makes each stacked style consume the darkness it drew (usage 5-100% per style).

## README lines
- Image Trace can separate a picture into CMYK or duotone inks, one pen each, with registration marks, and stack styles that only fill the darkness earlier styles left.

## Help guide text
Ink Separation splits the picture into inks. Each ink uses the next pen in your pen list, so add 2 pens for Duotone and 4 for CMYK (Cyan, Magenta, Yellow, Black).
Turn on Registration Marks to print four corner marks on every pen; line them up when you swap pens. Turn on "Next layer only fills what is left" to make
each style subtract the darkness it drew; lower a style's Usage to leave more for the styles after it. No new shortcuts.

## Known gaps
- Pens are matched to inks by list order, not by pen colour.
- Residual usage is an area estimate (stroke length x pen width, blurred); it is not a pixel-exact ink model. Styles that internally call `tone.withAdjustments` would ignore the residual (none of the built-in ones do).
- Duotone curves are fixed (no balance slider); inks do not yet use Ink set roles.
- The residual deposit runs a stroke walk per style per ink, so very dense stacks on huge sheets are slower (no extra budget beyond the stroke cap).
- Marks are fixed at 1.5 mm radius; the picture shrinks 8.25 mm per side when they are on.

## PRH ideas
- Match inks to pens by colour distance with an override picker.
- Property test: residual never goes negative and never increases for random stacks.
