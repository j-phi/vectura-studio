# Team D — noise-stack control relevance (w5/noise-stack-ui)

Task (Jay): on every noise stack, hide Blend on the first noise when it has no effect, and hide every
per-layer control that has no effect for the selected noise type.

## Surfaces (all go through `_buildNoiseRack`, src/ui/panels/noise-rack-panel.js)

| Surface | Call site | Def list |
|---|---|---|
| Algorithm `noiseList` (every algorithm with `params.noises`) | algo-config-panel.js ~4102 | per source: WAVE, RINGS, TOPO, RASTER_PLANE, FLOWFIELD, GRID, PHYLLA, PETALIS_DRIFT |
| Petalis modifier racks | noise-rack-panel.js ~1578 | PETALIS_DRIFT |
| Noise displace effect | noise-rack-panel.js ~1748 (`mountEffectNoiseRack`) | FLOWFIELD (effect ranges) |

Scene3D has no noise stack. Before this work only the Noise displace effect hid Blend (`effectiveBlendOnly`).

## Blend on the first layer

`NoiseRack.combineBlend` returns `value` when `combined === undefined`. Every algorithm filters disabled
layers first, and every algorithm starts `combined` undefined, so the first enabled layer's blend is a
no-op. Exceptions:

- **flowfield**: `combined` starts at `sampleBase() * baseWeight` when `baseFlow !== 'none'`
  (flowfield.js:73, :101). Blend on layer 1 matters then.
- **rasterPlane**: `imageSource` layers are filtered out of the combine (raster-plane.js:88). The first
  effective layer is the first enabled non-`imageSource` layer.
- No algorithm ignores blend on layers 2+.

## Per-type sampler relevance (src/core/noise-rack.js)

Zoom, freq, angle, shiftX, shiftY act on every type (`sampleScalar` coordinate transform).

| Type | patternScale | warpStrength | cellular scale/jitter | stepsCount | seed |
|---|---|---|---|---|---|
| simplex, billow, ridged, turbulence, fbm, grain | n | n | n | n | n |
| value, perlin | n | n | n | n | y |
| steps | n | n | n | y | y |
| facet | n | n | n | y | **n** (UI showed it) |
| cellular, voronoi, crackle | n | n | y | n | n |
| warp, domain | n | y | n | n | n |
| pattern types (stripes … dunes) | y | y | n | n | n |
| triangle | y (UI hid it) | y | n | n | n |
| radial | y | y | n | n | **y** (UI hid it) |
| polygon | y | y | n | n | n |
| image | n | n | n | n | n |

Polygon reads its own `polygon*` keys; image reads `noiseStyle`, `noiseThreshold`, `microFreq`,
`imageInvert*`.

## Tile Mode / Tile Padding (algorithm-dependent)

- `noise-rack.js` reads `tileMode` only for `image` (wrap vs clamp). It never reads `tilePadding`.
- wavetable, rainfall, spiral, topo, rasterPlane run their own `applyTile` for every type: Tile Mode and
  Tile Padding both matter there.
- Everywhere else Tile Mode matters only for `image`, and Tile Padding never matters.

## Known hidden-but-relevant (left as is, flagged for Jay)

- Octaves / lacunarity / gain on non-fbm types in the Wave and Topo lists: `sampleScalar` loops octaves for
  every non-fbm type, but those lists show the three only for fbm. At the default (octaves 1) they do nothing.

Resolved in the follow-up:
- Freq on `image` now shows (the label reads "Scale" there, via the def `labelFor(noise)` hook). It scales image
  coordinates, so the drift test checks relevant <=> output changes.
- The FLOWFIELD / GRID / PHYLLA / PETALIS_DRIFT lists already carry always-visible Octaves / Lacunarity / Gain
  (the earlier note was wrong). Every sampler passes the layer to `sampleScalar`, so they change fbm output in
  flowfield, grid, phylla, svgDistort, petalis drift and the Noise displace effect. The hard-coded octaves
  1 in grid.js:30 and petalis.js:123 are only the fallback layer; stored layers override them.
  flowfield.js:84 pins octaves 1 on the Base Flow "drift" layer only, not on the user stack. Drift test covers all six.

The encoded rule lives in `src/config/noise-relevance.js` (`controlRelevant`).
