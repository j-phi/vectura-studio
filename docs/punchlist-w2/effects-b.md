# Wave 2 - effects lane B

## Built
- Roughen (distort): noise roughening of existing lines along their own normals. Size (mm, or percent of the art's longest side), Detail (roughened points per mm), Smooth (guaranteed-smooth bezier anchors through the points) or Corner (straight, sharp edges), seed. Uses the shared Noise Rack evaluator, one simplex layer; not a second noise stack. Differs from Noise displace (a full user-built noise stack moving points in x and y): one knob set, normal-direction only, re-spaced points. Point budget with a message naming Detail.
- Line filter (shape): Window (start %, end %, offset % that wraps) or Every Nth (N, phase) of the plot's drawing order (meta.lineSortOrder when every path has it, otherwise arrival order), Inside or Outside. Kept paths are the same objects, so anchors and pens ride along.
- Image overlay (distort): lines wiggle with amplitude set by a picture (shared ImageSource raster store + ToneMap coverage, so Contrast and Invert behave as elsewhere). Amplitude, Frequency (wiggles per mm), Sine or Zigzag, Dark/Light, Contrast, Fit/Fill/Stretch, picture picker (stored by id: the pixels, downscaled to 1024 px, live in the shared image store that the project file saves, and the effect params keep only the id and a small preview; built-in sphere when none). Frequency is capped at one wiggle per 3 pen widths (note shown); point budget lowers Frequency with a note. Sine leaves as smooth bezier anchors; Zigzag has sharp corners at peaks.
- Editors in the Mirror visual language: category colors, picture toggles, paired sliders, info triggers, picture block with Choose and Clear.

## Files touched
New: src/core/effects/{roughen,line-filter,image-overlay}.js, src/ui/effects/editors/w2-b-editors.js, tests/unit/effects-w2b-kernels.test.js, tests/integration/effects-w2b.test.js.
Shared (small, additive, w2-effects-b blocks): index.html (script tags), src/config/effects.js, src/config/effects-ui.js, src/core/effects/registry.js (cache signature gains ASSET_EPOCH and pen width), src/core/engine.js (effect context gains penWidthMm), src/ui/skin/components.css (one block at the end). Updated tests: effects-registry (13+ types), effect-menus (Add effect list).

## CHANGELOG
- Added Roughen, Line filter and Image overlay layer effects.

## README
- Effects: Roughen (noise roughening), Line filter (show part of the drawing order), Image overlay (picture revealed through line wiggle).

## Help guide
- Roughen: Size is how far points stray; Detail is points per mm; Smooth gives curves, Corner gives sharp edges. Line filter: scrub Offset to reveal the drawing in plot order; Every Nth thins the drawing. Image overlay: dark parts of the picture wiggle; if a note says Frequency was capped, use a thinner pen or lower Frequency.
- No new shortcuts.

## Known gaps
- Image overlay pictures chosen before this review round are embedded in the effect params as a data URL. They still load and draw (decoded once, cache keys use a short hash), but those documents keep the data URL in undo snapshots until the picture is chosen again.
- A picture stored by id adds its raw pixels (up to 1024 px on the long side) to the project file's image section, a few MB for a large picture.
- Roughen drag previews use a 60,000 point budget (config `roughen.previewMaxPointsTotal`) on the same noise field; the release pass draws every point.
- Line filter: Start after End wraps around the end of the drawing order. Roughen's Size label shows mm or % beside it.
- Group effect lists do not pass the pen width; Image overlay then uses the first pen's width.
- Roughen Smooth anchors are every roughened point (heavy at Detail 5 on long art; the budget bounds it).
- Image overlay wiggles each path from its own start, so neighboring hatch lines share phase.
- Visual check in the running app was not done by this lane (see final report).

## PRH ideas
- Fuzz Image overlay with huge bboxes (Fill with a thin picture), zero-height bboxes and 100k-point paths; Line filter with lineSortOrder on a subset of paths.
