# Wave 3 / gen-d: Isometric Voxel Field

## Built
- New algorithm `isoVoxel` ("Isometric Voxel Field", `src/core/algorithms/iso-voxel.js`). It is standalone 2D with its own isometric
  projection. No Scene3D file is touched.
- Occupancy rules: Noise Heightfield (shared Noise Rack, Fill sets coverage), Radial Tower (falloff, noise wobble) and Nested Rooms
  (wall thickness, gap, height drop per room, doorways). Erosion Holes remove voxels (hash plus Noise Rack mix). Band Shift shears
  stacked height bands sideways (Band Height, Band Shift).
- Face visibility by painter order. Faces, hatch lines and edges are cut by the convex hexagon of every nearer voxel (larger x+y+z).
  The cut is exact interval subtraction on each line, with a screen-space hash for candidates. No global hidden-line pass.
- Hatching: Per Face mode (own angle, tone and pen for top, left and right) or Shared Screen Hatch (one angle, one global line
  lattice; every face class draws every 1st, 2nd or 3rd line of that lattice by its tone level). Faces turned from the light or
  blocked from it (ray march in the grid) get full tone ("Full Tone for Faces in Shadow").
- Long hard-edged cast shadow on the ground: per vertical run of voxels a projected convex hull, merged per line, hatched in the
  same family as the faces (shared angle, or Shadow Hatch Angle), then cut by the blocks. Light Direction and Light Height set it.
- Edges: unique visible edges drawn once; edges between two same-class (flush) faces are dropped. Pens: Pen 1-4 per class, shadow
  and edges (uses the document pens; one pen does nothing).
- Budget: more than 9,000 blocks trims Grid Size; more than about 14,000 lines raises Hatch Spacing. Both set `paths.notice`
  naming the slider, shown by the panel hint. An empty field names Fill. Listed in HEAVY_ALGORITHMS (Live / Generate switch).
- Presets: `isoVoxel-impossible-cube-field` (noise, band shift, shared hatch), `isoVoxel-nested-room` (per-face pens),
  `isoVoxel-eroded-tower` (radial, erosion, shared hatch, low sun).
- Default layer: about 2,300 paths, about 15 ms generate in a browser.

## Files touched
New: `src/core/algorithms/iso-voxel.js`, `user-presets/isoVoxel/` (.gitkeep + 3 presets), `tests/unit/iso-voxel.test.js`,
`tests/integration/gen-d-w3-isovoxel.test.js`, `docs/punchlist-w3/gen-d.md`, `docs/punchlist-w3/shots/gen-d-*.png`.

Shared (additive, `w3-gen-d` blocks): `index.html` (one script tag), `src/config/defaults.js` (isoVoxel entry after scaleTess; one
colour per palette), `src/config/descriptions.js`, `src/config/heavy-algorithms.js`, `src/ui/icons.js`,
`src/ui/controls-registry.js` (CONTROL_DEFS.isoVoxel and one id in PRESET_CONTROL_SYSTEMS),
`src/config/user-presets.js` (regenerated; rerun `npm run user-presets:bundle` after merge),
`tests/integration/morph-all-algorithms.test.js` (one type added).

## CHANGELOG lines (Unreleased / Added)
- Added the Isometric Voxel Field algorithm: block fields from noise, radial towers or nested rooms with erosion holes and band
  shift, painter-order face visibility, per-face pens and hatch angles or one shared screen hatch, and a hatched ground cast shadow,
  with 3 presets.

## README lines
- Isometric Voxel Field: isometric block fields with hidden faces removed, per-face or shared hatching and a cast shadow.

## Help guide text
- **Isometric Voxel Field.** Pick an Occupancy Rule: Noise Heightfield, Radial Tower or Nested Rooms. Grid Size and Max Height set
  the block count. Erosion Holes cuts gaps; Band Shift slides height bands sideways. In Hatch Mode, Per Face gives each face its own
  angle and pen; Shared Screen Hatch draws one line set and lets each face show every 1st, 2nd or 3rd line by tone. Light Direction
  and Light Height aim the cast shadow. If a hint says the grid was trimmed or the spacing raised, move the slider it names.

No new shortcuts.

## Known gaps / follow-ups
- Shadows fall on the ground and on faces by tone only; a block does not cast hatched shadow onto another block's face.
- The ground is infinite and clipped to the page margin; there is no ground plate outline.
- Only one grid; no import of an image or Scene3D as occupancy.
- No "impossible figure" (Penrose) occlusion cheat; the preset name refers to the sheared band look.
- Pens map by document pen order; there is no per-class pen picker beyond Pen 1-4.

## PRH ideas
- Shared helper for convex-polygon interval clipping (also used by scale-tess painter order).
- Cast shadow onto block faces using the same shadow hulls.
