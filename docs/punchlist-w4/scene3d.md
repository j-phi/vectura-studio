# Wave 4 lane scene3d: shared-screen hatch fill law

## What was built
A post-compose fill law on a scene GROUP, in the same family as the wave 3 reading map. `params.sharedHatch` is stripped from the
assembled scene (`Engine._w3Strip`), so the compose key, the memo, the surface-lock caches and the pose snapshot never see it.
Absent or `enabled: false`, `_w3Spec` returns null and nothing runs: the ink is byte for byte the old ink (tested). Saved files:
one additive key, no SCENE_VERSION change.

- **One lattice for everything.** One hatch line set (angle, spacing, anchored at the page origin) covers every visible face and
  the cast shadow. A class draws only the lattice lines that fall inside its mask, so face and shadow lines meet on the same
  lines and read as one family (the 2D idea of the Isometric Voxel Field "Shared Screen Hatch", now on Scene3D meshes).
- **Classes.** Lit faces, Mid-tone faces, Faces turned from the light (tone from the reading map's Light channel, edges at 1/3 and
  2/3 darkness), and Cast shadow. Each class has a density (No lines, every line, every 2nd to 6th line), an optional angle offset
  (-90 to 90 degrees; 0 keeps the shared family) and an optional pen. Defaults: lit every 3rd, mid every 2nd, dark and shadow
  every line.
- **Masking.** A face wins over the shadow. The shadow mask is the picking polygon of the existing shadow ink, so the law needs no
  shadow recompute. Run ends are bisected, so a line stops within about 0.03 mm of the class edge.
- **What it replaces.** Visible fill lines and the cast-shadow ink. Outlines, creases, the ground edges and hidden (x-ray) fill stay.
  The reading map and the pass stack run after the law, so they still act on its lines (the new paths are `sceneFill` and, for the
  shadow class, `castShadow`, and carry `meta.sharedHatch`).
- **Budget.** More than 4000 lines per class raises the spacing and sets a notice naming Spacing (shown in the panel).
- **Panel.** A "Shared hatch" block at the end of the "Sheet and legend" section (`scene3d-sheet.js`): switch, Angle, Spacing,
  then density, angle offset and pen per class. Every edit is one undo step.
- Works in a multiview sheet (applied per view, before the reading map).

## Files touched
New: `src/core/scene3d/shared-hatch.js`, `tests/unit/scene3d-w4-shared-hatch.test.js`,
`tests/integration/scene3d-shared-hatch-panel.test.js`, `docs/punchlist-w4/scene3d.md`, `docs/punchlist-w4/shots/scene3d-*.png`.
Shared (small, marked `w4-scene3d`): `src/core/engine.js` (`_w3Spec`, `_w3Strip`, `_w3Finish`, the sheet loop, and one new
`_w4SharedHatch` method), `src/ui/panels/scene3d-sheet.js` (one render function and one call), `index.html` (one script tag),
`tests/helpers/runtime-profiles.js` (one SCENE3D_FILES entry). The module is not in the compose worker manifest: it runs on the
main thread after the compose.

## CHANGELOG lines
- Scene 3D: a Shared hatch fill law draws faces and cast shadow from one screen-space hatch line set; each face class (lit, mid-tone, turned from the light) and the shadow keeps every Nth line, with an optional angle offset or pen per class.

## README lines
- Scene 3D shared-screen hatch: one hatch family across faces and cast shadow, with per-class density, angle offset and pen.

## Help guide text
"Shared hatch: draw the faces and the cast shadow with one set of hatch lines. Angle and Spacing set the lines. For each class (lit faces, mid-tone faces, faces turned from the light, cast shadow) choose how many of the lines it keeps: every line, every 2nd, every 3rd and so on. An angle offset turns one class away from the shared family, and a pen gives it its own ink. If a hint says the spacing was raised, move Spacing up."

## Shortcuts
None added.

## Known gaps
- The face tone ignores faces shadowed by another object (the Light channel has no occlusion), so a face in the shadow of a neighbour keeps its lit density.
- The shadow mask is the outer ring of each shadow region; holes in a shadow are hatched as shadow.
- The law replaces per-object fill styles (pen, mapper, density) for visible faces. Only the class pen remains.
- Class edges are fixed (1/3, 2/3 darkness); there is no threshold slider.
- A sheet runs the law once per view on the main thread.
- `scene3d-surface-lock-config` fingerprint tests (6) fail on unmodified main in this sandbox, as noted in waves 2 and 3.

## PRH ideas
- Per-object class override (one object keeps its own fill while the rest share the lattice).
- Class thresholds and a "full tone in shadow" switch that uses real light occlusion.
- Cross-hatch family (second lattice at a second angle for the darkest class).
