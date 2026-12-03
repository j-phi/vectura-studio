# Wave 3 / gen-e: Conformal Grid and the Moire Perspective Tunnel

## Built
- Conformal Grid (`conformal`, new algorithm, `src/core/algorithms/conformal.js`). A new file, so zero merge churn.
  A rectangular or polar parameter grid goes through a complex map. Five maps:
  - Bipolar: Apollonian circles round two foci and the arcs through them (a dipole field).
  - Elliptic: confocal ellipses and hyperbolas (an ellipse-family dipole), z = cosh(w).
  - Log-Polar: rings and rays, or log spirals when Spiral Twist is not zero.
  - Power: a square grid under z = w^n (n = 2 gives confocal parabolas).
  - Inverse: a square grid under z = 1/w (tangent circle families).
  - Draw: Grid Lines (Ring Lines and Arc Lines) or Field Dashes (short tangent dashes on a lattice; Dashes Follow picks the ring or
    arc direction; Dash Rows, Dash Columns, Dash Length).
  - Focus Density crowds ring lines toward the foci. Scale, Grid Extent, Rotation and Center X/Y place the map.
  - Clip To Disc (radius in mm) or Page. One Pen per Family stamps the two families with successive document pens.
  - Budget: line counts are capped by the sliders (80 + 80). Past 6,000 dashes the lattice is thinned and the notice names Dash Rows / Dash Columns.
- Perspective Tunnel (a new Moire Mode, `moireMode: 'tunnel'`, in `src/core/algorithms/moire.js`). Frustum slices shrink toward a
  vanishing point. Each of four walls is hatched in its own pen and angle (First Wall Angle, Angle per Wall), or with rays that
  converge on the vanishing point. A per-wall misregistration nudges every wall by a small seeded offset. There is no hidden-line
  removal. Tunnel Warp bends the far end (Bend Amount, Bend Waves, Bend Direction). Controls: Slices, Far End Size, Depth Spacing,
  Frame Size, Vanishing Point X/Y, Draw Slice Frames, Hatch Spacing. Budget: past 5,000 lines the spacing widens and the notice names
  Hatch Spacing and Slices.
- Old-file safety: `moireMode` defaults to `curtain`. `tests/unit/moire-tunnel.test.js` pins the defaults and the three shipped
  moire presets to golden signatures taken on v1.5.69 code, both as saved and with every tunnel parameter set while the mode is
  curtain. The RED proof for the tunnel tests is that all six tunnel behavior tests fail on the unmodified v1.5.69 `moire.js`.
- Presets: `conformal-bipolar-dipole`, `conformal-elliptic-dash-field`, `conformal-log-spiral-web`, `conformal-parabola-sheaf`,
  `moire-hatched-corridor`, `moire-bent-tunnel`.

## Files touched
New: `src/core/algorithms/conformal.js`, `user-presets/conformal/` (.gitkeep + 4 presets),
`user-presets/moire/moire-hatched-corridor.vectura`, `user-presets/moire/moire-bent-tunnel.vectura`,
`tests/unit/conformal.test.js`, `tests/unit/moire-tunnel.test.js`, `tests/integration/gen-e-algorithms.test.js`,
`tests/integration/preset-corpus-w3-gen-e.test.js`, `docs/punchlist-w3/shots/gen-e-*.png`, this file.

Shared (additive, `w3-gen-e` comment blocks): `index.html` (one script tag), `src/config/defaults.js` (conformal entry after
scaleTess, tunnel params in the moire entry, one color per LAYER_PALETTES entry), `src/config/descriptions.js`,
`src/ui/icons.js`, `src/ui/controls-registry.js` (conformal list, Moire Mode select and tunnel controls, one id in
PRESET_CONTROL_SYSTEMS), `src/core/algorithms/moire.js`, `src/config/user-presets.js` (regenerated; rerun
`npm run user-presets:bundle` after merge), `tests/integration/morph-all-algorithms.test.js` (one type added to the sweep list).
`src/core/algorithms/index.js` needs no edit.

## CHANGELOG lines (Unreleased / Added)
- Added the Conformal Grid algorithm: a line grid mapped through bipolar, elliptic, log-polar, power or inverse complex maps, drawn
  as lines or field-tangent dashes, with focus density, disc clip and one pen per family, plus 4 presets.
- Moire: added a Perspective Tunnel mode (frustum slices, four walls hatched in their own pen and angle with slight
  misregistration, tunnel warp) and 2 presets. Existing Moire files render unchanged.

## README lines
- Conformal Grid: complex-map grids (bipolar dipole, confocal ellipses, log spirals, parabolas, inversion) as lines or field dashes.
- Moire Curtain: Perspective Tunnel mode with per-wall pens, angles and misregistration.

## Help guide text
- **Conformal Grid.** Pick a Complex Map. Bipolar draws circles and arcs round two foci; Elliptic draws confocal ellipses; Log-Polar
  draws spirals when Spiral Twist is not zero; Power and Inverse bend a square grid. Ring Lines and Arc Lines set the density, and
  Focus Density crowds rings toward the foci. Switch Draw to Field Dashes for short dashes that follow the field. Clip To a disc or the
  page. If a hint says dashes were thinned, lower Dash Rows or Dash Columns.
- **Moire Perspective Tunnel.** Set Moire Mode to Perspective Tunnel. Slices and Far End Size shape the frustum; move the vanishing
  point with Vanishing Point X/Y. Each wall gets its own pen and hatch angle (First Wall Angle, Angle per Wall); Misregistration
  shifts each wall a little so the pens do not line up. Bend Amount warps the tunnel. Raise Hatch Spacing if a hint says it was widened.

No new shortcuts.

## Known gaps / follow-ups
- Conformal Grid has no Noise Rack stack and no image-driven density. Maps are fixed (no Mobius or user-typed formula).
- Dashes use a regular (u, v) lattice, so their on-page density follows the map; there is no equal-spacing streamline placement.
- Bipolar and the other open families are sampled at a fixed 360 points per line; very large Scale values can show facets.
- Tunnel walls are hatched per slice quad with global line families. Bend values near the maximum can make a quad concave and drop
  hatch pieces. There is no per-wall pen picker (successive document pens are used) and no hidden-line removal option.
- Tunnel perspective-correct hatch spacing (spacing shrinking with depth) is only done in the Converging style.

## PRH hardening ideas
- A shared "complex map" helper so Conformal and a later warp effect can share one map registry.
- A per-layer slice-frame pen picker for the tunnel.
