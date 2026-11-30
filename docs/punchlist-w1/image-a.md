# Wave 1 lane image-a: Image Trace

## What was built
- `imageTrace` layer type ("Image Trace", category Image) in `src/core/algorithms/image-trace.js`. The picture goes through
  `Vectura.ToneMap.fromImageData` (brightness, contrast, gamma, black/white point, blur in mm, invert, auto-invert on
  dark paper) and up to 3 stacked `Vectura.ToneStyles` styles. Each stack entry has: style, visibility, tonal mask
  (all / light 0-35% ink / mid 35-65% / shadow 65-100% / custom range), pen, and its own style params.
- Masks clip the style's strokes against the tone (bisected cuts), so any registered style works, including image-b's.
- Spacing clamp: every style gets `penWidthMm` scaled so `ToneStyles.minGapMm` equals exactly 1.45 x the pen width of the
  entry's pen (the foundation factor is 1.5), and `spacingMm` is raised to that minimum. Chip: "min X mm, 1.45 x the Y mm pen".
- Ink length readout in metres (chip), warning chip over 40 m, stronger chip over 80 m. Budget/cap messages from styles
  (`paths.notes = [{ control, message }]`, non-enumerable) are shown as chips naming the control; unknown style or
  generation errors give a message instead of a blank result. Layer-wide cap: 100,000 strokes.
- Styles (own files in `src/core/tone/styles/`): `hatch.js` (wraps the reference hatch from stroke-styles.js, adds label,
  panel defaults and a "Spacing" cap note), `cross-hatch.js` (id `crosshatch`, 1-4 angle layers at rising thresholds),
  `waves.js`, `contour.js` (marching squares, smoothed, pen clearance between levels). Shared helpers:
  `src/core/tone/line-style-util.js` (`Vectura.ToneLineUtil`).
- Panel (`src/ui/panels/image-trace-panel.js`): source row (thumbnail, file name, size, Replace/Clear), tone controls
  (generic range controls), style picker (thumbnails of the user's own picture, lazy, latest-wins via PreviewScheduler
  'idle', cached), stack list (eye, select, up, down, delete, Add style), selected-entry editor (mask, custom range,
  pen select, per-style sliders generated from each style's `defaults` plus a label/range table `META`; unknown styles
  and keys get an inferred label/range, so image-b's styles appear and are editable automatically).
- Presets: `user-presets/imageTrace/` (clean-hatch, cross-hatch-study, wave-lines, contour-shadow-hatch); bundle regenerated.
- Curves: layer default `curves: true`, so the engine's bezier fit smooths waves/contour; hatch lines are `meta.straight`.

## Files touched
New: `src/core/algorithms/image-trace.js`, `src/core/tone/line-style-util.js`, `src/core/tone/styles/{hatch,cross-hatch,waves,contour}.js`,
`src/ui/panels/image-trace-panel.js`, `user-presets/imageTrace/*`, `tests/unit/image-trace.test.js`,
`tests/unit/image-trace-styles.test.js`, `tests/integration/image-trace-app.test.js`.
Shared (small, additive): `index.html` (6 core script tags before `algorithms/index.js` + 1 UI tag after algo-config-panel),
`src/config/defaults.js` (imageTrace defaults + `imageTrace` color in each palette), `src/config/descriptions.js`,
`src/config/start-page-picks.js`, `src/config/user-presets.js` (generated), `src/ui/controls-registry.js` (controls +
`PRESET_CONTROL_SYSTEMS`), `src/ui/icons.js`, `src/ui/panels/algo-config-panel.js` (one hook for `imageTraceSource` /
`imageTraceStack` control types), `src/app/app.js` (one line in `regen()` calling `ui._activeImageTraceRefresh`),
`src/ui/skin/components.css` (w1-image-a block).

## CHANGELOG lines
- Added Image Trace: turns a photo into pen strokes with Hatch, Cross-hatch, Waves and Contour styles chosen from thumbnails of your own picture.
- Image Trace stacks up to three styles, each with a tonal mask (all, light, mid, shadow, custom) and its own pen.
- Image Trace keeps line spacing at least 1.45 times the pen width and shows the metres of ink, with warnings over 40 m and 80 m.

## README lines
- **Image Trace** (Image): photo to pen strokes via the tone engine; stackable styles with tonal masks and per-style pens, spacing clamp, ink-length readout.

## Help-guide text
Image Trace: choose a picture, then pick a style from the thumbnails (each is drawn from your picture). Add up to three
styles with "Add style"; give each a tonal mask (for example Contour for all tones plus Hatch in Shadow) and a pen.
Line spacing never goes below 1.45 times the pen width. The ink chip shows metres of ink and turns amber over 40 m and red over 80 m.
No new keyboard shortcuts.

## Known gaps
- Stack rows have no drag-to-reorder (up/down buttons only); no per-style randomize; per-style params are not in the Randomize button.
- Pen select is a plain select (no swatch dropdown).
- Contour clearance is checked on points sampled at half the minimum gap (true clearance >= ~0.96 x the gap) and only
  between different levels; hatch/waves are exact.
- Thumbnails show each style's defaults (not the selected entry's custom values) at a fixed 60 mm swatch scale.
- Ink readout is the generator output before layer effects/optimization.
- Spacing clamp applies to styles that take `spacingMm` or honor `penWidthMm`/`ToneStyles.minGapMm`; image-b styles must do so.
- `index.html` already contained the wave 0 foundation tags twice (lead commit 544fe2c5 plus the originals); harmless but worth removing one set.
- `npm run user-presets:bundle` output (`src/config/user-presets.js`) will conflict with other lanes: rerun it after merge.
- Visual verification used synthetic photo-like images (no photo exists in the repo).

## PRH hardening ideas
- Dense 2-point hatch lines drawn through the mask clipper do many `tone.sample` calls; a spatial mask raster would be cheaper at 80 m+.
- A generic `ToneStyles.register` option for `params` descriptors (label/min/max) would replace the `META` table.
- Warn when a picture is much larger than the 600 px decode cap (detail is lost silently).
