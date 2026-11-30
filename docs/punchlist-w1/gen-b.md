# Wave 1 / gen-b: Squiggle Spiral and Wave Interference

## What was built

- **Squiggle Spiral** (`squiggleSpiral`, `src/core/algorithms/squiggle-spiral.js`): one continuous Archimedean
  spiral (a single path). A sine squiggle runs perpendicular to the line; its amplitude follows a tone field
  (darker = bigger). Amplitude source: Picture (reuses `Vectura.ImageSource`, built-in sphere when none),
  Radial Ramp, or Noise. Controls: Spacing, Start Radius, Center X/Y, Squiggle Frequency (per cm), Max/Min
  Amplitude, Squiggle Detail (samples per squiggle), Tone (brightness, contrast, gamma, black/white point,
  invert). Sampling is by arc length so the sine is always smooth; the engine's Curves fit makes beziers.
- **Wave Interference** (`waveInterference`, `src/core/algorithms/wave-interference.js`): 2-12 circular wave
  sources (X, Y, Wavelength, Phase, Amplitude each; default 3), summed (Add) or multiplied (Multiply) into one
  field; evenly spaced iso-contours via marching squares, linked by shared grid edge (exact joins), then smoothed
  with Chaikin corner cutting (Contour Smoothing 0-3) and fitted to beziers by the engine's Curves option.
  Controls: Sources, Combine, Contour Count, Level Spread, Level Offset, Contour Smoothing, Resolution, and a
  collapsed per-source section (Source 1..12) for each active source.
- Budgets: Squiggle Spiral caps at 400,000 points (first lowers Squiggle Detail to 6, then Squiggle Frequency);
  Wave Interference caps at 150,000 points (first lowers Contour Smoothing, then trims contours from the
  outside in) and 45,000 grid cells. Both show a hint in the panel that names the controls to change.
- 3 presets each: `user-presets/squiggleSpiral/` (Vortex Portrait, Radial Bloom, Noise Ripple) and
  `user-presets/waveInterference/` (Pond Drops, Moire Pair, Standing Lattice).

## Files touched

New: `src/core/algorithms/squiggle-spiral.js`, `src/core/algorithms/wave-interference.js`,
`user-presets/squiggleSpiral/*.vectura`, `user-presets/waveInterference/*.vectura`,
`tests/unit/squiggle-spiral.test.js`, `tests/unit/wave-interference.test.js`,
`tests/integration/gen-b-algorithms.test.js`, this file.

Shared (additive): `index.html` (2 script tags before `algorithms/index.js`), `src/config/defaults.js` (two
`ALGO_DEFAULTS` entries before `text`, two colors in each of the 9 `LAYER_PALETTES` entries),
`src/config/descriptions.js`, `src/ui/icons.js`, `src/ui/controls-registry.js` (two control lists before
`text`, two ids in `PRESET_CONTROL_SYSTEMS`), `src/ui/panels/algo-config-panel.js` (one line: a `sectionHint`
`text` may be a function of the layer params), `src/config/user-presets.js` (regenerated: re-run
`npm run user-presets:bundle` after merging; it is generated).
(`src/core/algorithms/index.js` needs no edit: it spreads `AlgorithmRegistry`.)

## CHANGELOG lines (Unreleased / Added)

- Added the Squiggle Spiral algorithm: one continuous spiral with a sine squiggle whose amplitude follows a
  picture, a radial ramp or noise, with a point budget and 3 presets.
- Added the Wave Interference algorithm: 2-12 circular wave sources summed or multiplied into a field, drawn
  as smooth evenly spaced contours, with a point budget and 3 presets.

## README lines

- Squiggle Spiral: an Archimedean spiral whose squiggle amplitude follows tone (picture, radial ramp or noise).
- Wave Interference: contour lines of the interference of 2-12 circular wave sources (add or multiply).

## Help guide text

- **Squiggle Spiral.** Spacing sets the gap between turns, Squiggle Frequency the waves per centimeter, Max
  Amplitude the biggest squiggle. Amplitude From chooses what makes squiggles big: a picture's dark areas, a
  radial ramp (bigger outward), or noise. If a "Too many points" hint appears, raise Spacing or lower Squiggle
  Frequency.
- **Wave Interference.** Each source is a ripple; Add sums them, Multiply makes a lattice. Contour Count sets how
  many lines are drawn; Level Spread and Level Offset choose which part of the field they cover. Open a source's
  section to change its position, wavelength, phase and amplitude.

No new shortcuts.

## Known gaps / follow-ups

- Sources are not draggable on the canvas: the app has no on-canvas handle mechanism for algorithm points, so
  positions are X/Y percent controls. Follow-up: a generic "algorithm point handles" overlay in the renderer.
- Per-source controls are 12 collapsed sections of flat params (`s1x` ... `s12amplitude`), not a list control.
- The picture is fitted ("contain") to the page; outside it the amplitude is zero (plain spiral).
- Panel hint is evaluated when the panel renders; it was not checked for every slider-drag redraw path.
- `src/config/start-page-picks.js` was not given an entry (falls back to the Studies collection).

## PRH hardening ideas

- Generic generate-notice channel (`result.notice` copied to the layer) instead of pure `getNotice()` helpers.
- Tests that sweep every `ALGO_DEFAULTS` type for an icon, description and palette color automatically.
