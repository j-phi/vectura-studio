# Wave 2 / gen-d: Scale Tessellation and the wavetable envelope pack

## Built
- Scale Tessellation (`scaleTess`, new algorithm, `src/core/algorithms/scale-tess.js`). Chosen over a Pattern mode because
  Pattern is a 4,000-line shared file other lanes edit; a new file means zero merge churn and its own controls/presets.
  Modes: Fish Scales (seigaiha), Wave Fans (adds straight ribs) and Hex String Fan.
  - Scales/Fans: staggered lattice (Tile Size, Row Stagger), each cell a stack of 1-10 concentric arcs (Arcs per Tile),
    Round or Pointed shape, Fan Sweep, optional dotted outer ring (size, count). Each cell hides its neighbors through
    painter-order clipping (`Vectura.PathBoolean.segmentPathByPolygons`); Occlusion Order = top rows in front, bottom rows in
    front, or no hiding.
  - Hex String Fan: hex lattice, each tile carries 1-3 straight-thread fans (Threads per Fan, Fans per Tile, Fan Turn per
    Tile for pinwheels). Threads are exact two-point lines.
  - Pen Cycle 1-4: strokes cycle through the document pens (`meta.penId`), same approach as Moire.
  - Erosion: a gradient (direction) perturbed by the shared Noise Rack (Erosion Noise Mix) drops tiles. Noise Rack stack is last.
  - Budget: past about 1,300 tiles or 7,000 threads the tile size is raised and a panel hint names Tile Size / Threads per Fan.
- Wavetable envelope pack (`wavetable.js`, all new params default off, saved files unchanged):
  Quantize Levels + Step Softness (staircase transfer), Spacing Law (tight at top/bottom/center/edges) + Amount, Thickness
  Progression (extra parallel passes growing along the page), Line Jitter, Envelope Shape (single bump / calm center) with
  Width, Center, Bump Lift, Polar Fan (x to angle, y to radius; Sweep, Inner Radius), Dropout Ramp with gradient direction
  and dash length (noise-driven dashes, more dropout along the gradient).
- Presets: `scaleTess-scale-tessellation-seigaiha`, `scaleTess-fan-tiling-hex-pinwheel`, `wavetable-eroding-sea`.
- Old-file safety: `tests/unit/wavetable-envelope-pack.test.js` pins the six shipped wavetable presets to golden signatures
  taken on v1.5.67 code, both as saved and with every new control set explicitly off.

## Files touched
New: `src/core/algorithms/scale-tess.js`, `user-presets/scaleTess/` (.gitkeep + 2 presets),
`user-presets/wavetable/eroding-sea.vectura`, `tests/unit/scale-tess.test.js`, `tests/unit/wavetable-envelope-pack.test.js`,
`tests/integration/gen-d-algorithms.test.js`, this file.

Shared (additive, `w2-gen-d` comment blocks): `index.html` (one script tag), `src/config/defaults.js` (scaleTess entry before
squiggleSpiral, wavetable params, one color per LAYER_PALETTES entry), `src/config/descriptions.js`, `src/ui/icons.js`,
`src/ui/controls-registry.js` (scaleTess list, wavetable controls, one id in PRESET_CONTROL_SYSTEMS),
`src/core/algorithms/wavetable.js`, `src/config/user-presets.js` (regenerated; rerun `npm run user-presets:bundle` after merge),
`tests/integration/morph-all-algorithms.test.js` (one type added to the sweep list).
`src/core/algorithms/index.js` needs no edit (spreads `AlgorithmRegistry`).

## CHANGELOG lines (Unreleased / Added)
- Added the Scale Tessellation algorithm: overlapping fish-scale and wave-fan tiles with painter-order hiding, a hex string-art fan
  mode cycling up to four pens, and a Noise Rack erosion field, with 2 presets.
- Wavetable: added a staircase (quantize) transfer, spacing laws, thickness progression, line jitter, a single-bump envelope, a
  polar fan mode and a noise dropout ramp, plus an Eroding Sea preset. Existing files render unchanged.

## README lines
- Scale Tessellation: seigaiha scales, wave fans and hex string-art fans with occlusion, pen cycling and erosion.

## Help guide text
- **Scale Tessellation.** Pick Fish Scales, Wave Fans or Hex String Fan. Tile Size and Row Stagger set the lattice; Arcs per Tile
  stacks concentric arcs; Occlusion Order decides which row hides its neighbor. Turn on Dotted Outer Ring for the beaded edge.
  Erosion drops tiles along a direction, roughened by the Noise Rack. Pen Cycle rotates strokes through up to four pens. If a
  hint says tile size was raised, raise Tile Size yourself or lower Threads per Fan.
- **Wavetable envelope.** Quantize Levels makes each line a staircase; Spacing Law bunches lines; Thickness Progression adds
  parallel passes; Envelope Shape confines or calms the noise to a bump; Polar Fan wraps the rows into arcs; Dropout Ramp breaks
  lines into dashes toward one side.

No new shortcuts.

## Known gaps / follow-ups
- Scale Tessellation is in HEAVY_ALGORITHMS (Live / Generate switch). Occlusion uses a spatial grid plus bounding-box rejects, and
  paths fully inside the page skip the page clip, so the default is well under 300 ms headless (was about 1.5 s).
- Polar fan radius is clamped at 0, so noise below the first row no longer mirrors through the center. Dot rings cut by the page
  edge are open (closed: false); only whole rings are closed.
- Pen Cycle uses the document pens as-is (no per-cycle pen picker); with one pen it does nothing.
- Hex Fan is hex-only; triangle and square lattices are not offered.
- Wavetable thickness passes and dropout are horizontal-structure only (hidden elsewhere); polar fan likewise.
- Quantize uses the stack's total amplitude as full scale, so it is coarse when only one of many layers is large.
- Erosion is per tile, not per stroke, so a tile never half-erodes.

## PRH hardening ideas
- A shared "draw budget notice" channel so `paths.notice` shows without a per-algorithm `noticeForParams`.
- Golden-signature test helper that snapshots every shipped preset per algorithm automatically.
