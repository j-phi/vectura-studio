# Wave 3 lane scene3d: multiview sheets, vector legend, reading maps

## What was built
All three features are post-compose steps on a scene GROUP. None is a compose input: the engine strips `params.sheet`,
`params.legend` and `params.readMap` from the assembled scene (`Engine._w3Strip`, same idea as the pass stack), so the compose key,
the memo, the surface-lock caches and the pose snapshot never see them. A scene with none of the keys takes no new code path:
`_w3Spec` returns null and the ink is the same array it was. Saved files: all three keys are additive, no SCENE_VERSION change.

- **Multiview and turntable sheets** (`src/core/scene3d/sheet.js`, `Engine._w3ComposeSheet`). Modes: Plan / Front / Side / Iso
  (orthographic), Plan / Front / Side, and Turntable (2 to 12 views, the scene camera stepped in yaw by 360 / N). Each view is one
  compose at its own camera. A flat measure pass sizes every view, the final compose runs at one common zoom, so all views share one
  scale and hatch spacing stays true. Views sit in equal grid cells (the column count with the largest cell; a short last row is
  centred), each with a single-line label (PLAN, FRONT, 60 DEG ...). Ground and cast shadow are clipped to their cell so views never
  overlap. The pass stack and the reading map run per view. Settled sheets are memoised on the compose key plus the sheet / map spec;
  drag frames compose at the draft tier. A sheet always composes on the main thread (`beginSceneAsync` returns null) and has no spin ring.
- **Vector legend cartouche** (`Sheet.legendPaths`). A framed box in one of four corners (optional title) with an ink ramp (five tone
  steps, or one swatch per chosen ramp pen), a scale bar of a round length (1, 2, 5, 10, 20, 50 ... scene mm; length follows zoom,
  and the common scale on a sheet), the camera yaw and pitch, and the first light's azimuth and elevation. All lettering is the
  single-line stroke font, one pen pass. Legend paths carry `meta.kind: 'sceneLegend'` and an optional pen. On a sheet the legend
  reserves a strip at its edge, so no view runs under it.
- **Reading maps with ink bands** (`src/core/scene3d/reading-map.js`). A depth-resolved raster of the visible faces gives one value
  per 0.5 mm cell (1.5 mm while dragging). Channels: Light, Height, Depth, Slope, Curvature, Thickness, Face direction. Fill lines are
  sampled every 0.6 mm and cut where the value crosses a band edge. Ink modes: **Bands** (2 to 5 bands, one pen per band), **Dither**
  (ordered 4x4 pattern thins the light side), **Density** (seeded random thinning), and **Two-pen blend** (the share of pen 2 rises
  with the map; this is the "face-normal pen with a two-pen ratio" item when the map is Face direction). Only visible fill lines are
  touched; outlines, creases, shadow and ground stay as drawn. Invert flips light and dark. The field is cached on the group by compose
  key, so a pen or band edit never rasters again.
- **Panel**: new "Sheet and legend" section in the scene panel (`src/ui/panels/scene3d-sheet.js`) with Sheet, Legend and Reading map
  blocks. Every edit is one undo step; turning a feature off removes its key.

## Files touched
New: `src/core/scene3d/sheet.js`, `src/core/scene3d/reading-map.js`, `src/ui/panels/scene3d-sheet.js`,
`tests/unit/scene3d-w3-sheet-legend-readmap.test.js`, `tests/integration/scene3d-sheet-panel.test.js`,
`docs/punchlist-w3/scene3d.md`, `docs/punchlist-w3/shots/scene3d-*.png`.
Shared (small, marked `w3-scene3d`): `src/core/engine.js` (`_w3*` methods before `_assembleScenePasses`, five small hooks in
`_composeSceneGroupInk` and `beginSceneAsync`), `src/ui/panels/scene3d-panel.js` (section mount, 3 lines), `src/ui/skin/components.css`
(block at the end), `index.html` (three script tags), `tests/helpers/runtime-profiles.js` (two SCENE3D_FILES entries).
The two new core modules are not in the compose worker manifest: they only run on the main thread after the compose.

## CHANGELOG lines
- Scene 3D: a Sheet turns the scene into a multiview sheet (plan, front, side, iso) or a 2 to 12 view turntable on one artboard, all at one scale, each view labelled.
- Scene 3D: an optional Legend cartouche draws an ink ramp, a scale bar, and the camera and light angles in single-line lettering.
- Scene 3D: Reading maps cut the fill into ink bands by light, height, depth, slope, curvature, thickness or face direction, as one pen per band, dither, density or a two-pen blend.

## README lines
- Scene 3D sheets (multiview, turntable), vector legend and reading maps with ink bands.

## Help guide text
"Sheet: show the scene as plan, front, side and iso views, or as a turntable of 2 to 12 views, on one sheet at one scale. Legend: add a framed key with an ink ramp, a scale bar and the camera and light angles. Reading map: cut the hatching into bands by what the surface is doing (light, height, depth, slope, curvature, thickness, face direction) and give each band its own pen, thin the lines with a dither or random density, or blend two pens."

## Shortcuts
None added.

## Known gaps
- **Fill-law pack: not built** (3D scalar-field iso-lines per face such as wood grain through sliced cubes, ring decals, boxes scattered on a surface, dotted 3D lattice). Each is a new surface-fill law (baker, MarkSet, tone gate, UI) in the 14 k-line `surface-fill.js`; it did not fit this lane. The face-normal pen with a two-pen ratio blend IS covered by the reading map (Face direction channel, Two-pen blend mode).
- **Principal-curvature flow: not built** (low priority).
- Reading maps act on the finished fill lines, so a map never adds ink: it cuts, recolours or thins what the fill drew. Band edges are cut at a 0.6 mm sampling step.
- Thickness reads the nearest back face behind the front surface. For a non-convex solid it measures the first wall, not the full path through.
- Face direction is the compass angle of the face normal in world space. A face that points straight up or down has no direction and reads 0.
- A sheet needs one full compose per view on a settled frame (plus one flat measure pass each). A 12-view turntable of a heavy scene is slow; the draft tier is used while dragging. No point budget message yet.
- The pose-warp drag tier, the spin ring and the off-thread worker settle do not run for a sheet (they would draw one view).
- Ground and shadow are clipped at the cell edge, so ground edge lines can end as short stubs inside a cell.
- The sheet legend's scale bar is exact for orthographic views; in perspective it is the scale at the scene centre.
- `scene3d-surface-lock-config` and `scene3d-surface-lock-frame-identity` fingerprint tests fail on unmodified main in this sandbox (noted in wave 2).

## PRH ideas
- Reading map from a painted mask (a region the user draws) instead of a measured channel.
- Sheet cell templates (title block, third-angle projection arrows, section views).
- Legend text lines the user can edit (notes, date, scale as a ratio).
- Per-view camera overrides (a custom view list, not only the two presets).
