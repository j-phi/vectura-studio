# Team C: Isometric Voxel Field fixes (w5/iso-voxel)

Lead: Opus. Implementers: Sonnet, serial (iso-voxel.js is the hub).
QA server: `python3 -m http.server 8413` in this worktree.
Render probe: a Playwright script that draws `generate()` paths (scratchpad `iso.js`).

## Diagnosis

### (a) Shading is not intuitive
Root causes in `src/core/algorithms/iso-voxel.js`:
1. Cast shadow on faces is a per-face binary test. `blocked(f)` marches one ray from the face centre.
   A face that is half in shadow is drawn fully lit or fully "shaded". Neighbouring faces of the same
   orientation flip between two tones in a patchwork.
2. A face in shadow changes its own hatch to the class family at full tone (dense horizontal on tops).
   The ground shadow uses a different family (Shadow Hatch Angle). One shadow reads as two unrelated
   textures, and a shadowed top looks like a different face class.
3. The default Shadow Hatch Angle (30) equals the default Right Face Angle (30). Shaded right faces and
   the ground shadow merge into one sheet. This reads as "shadow hatch bleeds over geometry".
4. Edges use per-face edge keys plus painter clipping with a 0.02 tolerance. Some depth-discontinuity
   edges between faces of the same class are not drawn.

### (b) Floating pieces
Not a deliberate mode. Erosion (per-voxel removal) and Band Shift (sideways layer shift) remove or move
the support under voxels. Randomize puts Erosion in 0..0.5 and Band Shift in -4..4, so floating blocks
appear often. Cast shadows of floating blocks start far from any block and look detached (image 3).

### (f) Dials
- Light Direction is a world azimuth (cos, sin on world x/y). The panel shows a compass dial
  (0 = up, clockwise). 90 on the dial points right on screen, but the light comes from screen
  lower-left (world +y). Dial and picture disagree.
- Light Height (8..80) gets the generic range gauge: 8 points left, 80 points right.
  The pin angle is not the elevation angle.
- Hatch angle dials (0..180 range gauge) are correct: the pin line matches the screen hatch line.

## Plan (serial units)
- U1: (b) + (f). Floating Blocks option (default off: keep only voxels face-connected to the ground).
  Light Direction = screen compass bearing of the light source. Light Height dial = elevation
  protractor. Migrate defaults and presets so their look is kept.
- U2: (a) exact rendering on the iso triangle lattice: visibility per lattice triangle, exact edges,
  exact cast shadows on faces and ground, one shadow treatment (overlay of the shadow family).
- U3: (c) per-group spacing, (d) per-group cross-hatch, (e) per-group fill style from the shared
  pattern-fill library (`AlgorithmRegistry._generatePatternFillPaths`).
- QA: before/after shots at Jay's settings, zoomed regions, `archive/decision-support/2026-12-06-team-e-shots/iso-voxel/teamC-*.png` (outside the repo).

## Status
- [x] U1 17bb9293
- [x] U2 cfa43652
- [x] U3 16d65662
- [x] QA (shots in archive/decision-support/2026-12-06-team-e-shots/iso-voxel/teamC-*.png) + docs
