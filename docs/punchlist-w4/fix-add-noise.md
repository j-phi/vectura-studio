# Fix: "Add noise" does nothing on some algorithms

## Root cause

Each `ensure<Source>Noises(layer)` in `src/ui/panels/noise-rack-panel.js` had a hard-coded layer-type allowlist. For any other layer type it returned a new, unattached `[]`.

The algorithm panel picks the rack source from the `noiseList` control (`source`, else a type-based default of `wavetable`). Algorithms added in punchlist waves 2 and 3 (#215, #217) declare a `noiseList`, but nobody added them to the allowlists. Their rack therefore got the throwaway array:

- The rack showed no rows, including the noise the layer already had.
- "Add noise" pushed into the throwaway array and assigned `params.noises = [newNoise]`. This replaced any existing noise.
- The rebuild called `ensure*` again, got a new `[]`, and showed no row. Every click repeated this.

This was not a regression in PR #216. The affected algorithms never worked.

## Algorithms affected

| Algorithm | Rack source | Symptom |
|---|---|---|
| Cellular Mosaic (`cellMosaic`) | flowfield | no row; each click reset the stack to one noise |
| Differential Growth (`diffGrowth`) | flowfield | same |
| Noise Torus (`noiseTorus`) | flowfield | same |
| Truchet Tiles (`truchet`) | wavetable (default) | default noise hidden; click replaced it |
| Scale Tessellation (`scaleTess`) | wavetable (default) | same |
| Isometric Voxel Field (`isoVoxel`) | wavetable (default) | same |

The other 16 racks (wavetable, rings, topo, rainfall, flowfield, radialRays, moire, spiral, halftone, grid, phylla, terrain, rasterPlane, group, svgDistort, petalisDesigner) worked before and after the fix.

## Fix

Two new helpers in `noise-rack-panel.js`:

- `declaredNoiseRackSource(layer)` resolves the source a layer's `noiseList` control declares. It uses the same default as the algorithm panel.
- `declaredRackNoises(layer, source)` returns the live `layer.params.noises` array when the layer declares that source, and `[]` if not. It does not synthesize a legacy row, because legacy keys belong to the native algorithm.

Every `ensure<Source>Noises` guard falls through to `declaredRackNoises`. A new algorithm that declares a `noiseList` now gets a working rack with no allowlist edit.

Note: Cellular Mosaic uses its noise stack only when Size Field is "Noise". With Radial, Linear or Uniform, the new row appears but the output does not change. This is the algorithm's design and this fix does not change it.

## Test

`tests/integration/noise-rack-add-roster.test.js` takes its roster from `CONTROL_DEFS` (every algorithm with a `noiseList`). It clicks Add noise twice per algorithm and checks rows, params, and that they match.

## CHANGELOG line

- Fixed: "Add noise" now adds a noise row on Cellular Mosaic, Differential Growth, Noise Torus, Truchet Tiles, Scale Tessellation and Isometric Voxel Field. Before, the click did nothing visible and replaced the existing noise.
