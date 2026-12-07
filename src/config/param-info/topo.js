/**
 * Parameter info copy for "topo". See common.js for the entry schema.
 *
 * Fractal controls (Octaves, Lacunarity, Gain) use the 'topo.*' keys in every algorithm that offers
 * the Fractal noise type, so their copy and previews are written for any noise layer.
 */
(() => {
  const G = (typeof window !== 'undefined' ? window : globalThis);
  const Vectura = (G.Vectura = G.Vectura || {});

  // Small contour map: coarse grid and few levels keep the preview fast and readable.
  const TOPO = { resolution: 70, levels: 8, indexEvery: 0, indexCoast: false, thresholdOffset: 0, sensitivity: 1, mappingMode: 'marching' };
  // Fractal preview on a small wavetable: lines show every octave as extra wobble.
  const WT = { lines: 16, lineStructure: 'horizontal', gap: 1, tilt: 0, lineOffset: 180, continuity: 'none' };
  const fractal = (extra, variants) => ({
    type: 'wavetable',
    base: WT,
    noiseOverrides: { type: 'fbm', zoom: 0.015, amplitude: 9, octaves: 4, lacunarity: 2, gain: 0.5, ...extra },
    variants,
  });

  Object.assign((Vectura.PARAM_INFO = Vectura.PARAM_INFO || {}), {
    'topo.preset': {
      title: 'Preset',
      description: 'Loads a saved set of topo settings. Choosing one replaces the current values.',
      illustrate: false,
    },
    'topo.resolution': {
      title: 'Resolution',
      description: 'Sets how many grid points sample the height field. Higher values trace smoother contours but take longer.',
      illustrate: false,
    },
    'topo.levels': {
      title: 'Contour Levels',
      description: 'Sets how many contour lines are drawn between the lowest and highest point of the field.',
      illustrate: false,
    },
    'topo.indexEvery': {
      title: 'Index Every Nth',
      description: 'Marks every Nth contour as an index line, so it can plot with a different pen. 0 turns this off.',
      illustrate: false,
    },
    'topo.indexPenSlot': {
      title: 'Index Pen (0 = Same)',
      description: 'Picks which pen from the Pens list draws index lines and the coastline. 0 keeps the layer pen.',
      illustrate: false,
    },
    'topo.indexCoast': {
      title: 'Coastline At Sea Level',
      description: 'Adds one extra contour at the Sea Level height and marks it as the coastline.',
      illustrate: false,
    },
    'topo.seaLevel': {
      title: 'Sea Level',
      description: 'Sets the height of the coastline contour, from 0 (lowest point) to 1 (highest point).',
      illustrate: false,
    },
    'topo.fieldWeight': {
      title: 'Field Weight',
      description: 'Sets how much this noise layer counts in the combined height field. Negative values turn hills into valleys.',
      illustrate: false,
    },
    'topo.noiseType': {
      title: 'Noise Type',
      description: 'Selects the base noise pattern used to build the height field.',
      illustrate: false,
    },
    'topo.noiseScale': {
      title: 'Noise Scale',
      description: 'Sets how fine the noise is. Higher values give smaller, busier shapes. For Polygon, higher values make a larger polygon.',
      illustrate: true,
      preview: {
        type: 'topo',
        base: TOPO,
        variants: [
          { label: 'Scale 0.002', overrides: { noiseOverrides: { zoom: 0.002 } } },
          { label: 'Scale 0.006', overrides: { noiseOverrides: { zoom: 0.006 } } },
        ],
      },
    },
    'topo.noiseOffsetX': {
      title: 'Noise Offset X',
      description: 'Slides the noise field sideways without changing its shape.',
      illustrate: false,
    },
    'topo.noiseOffsetY': {
      title: 'Noise Offset Y',
      description: 'Slides the noise field up or down without changing its shape.',
      illustrate: false,
    },
    'topo.octaves': {
      title: 'Octaves',
      description: 'Sets how many layers of detail Fractal noise adds. Each layer is finer and fainter than the one before.',
      illustrate: true,
      preview: fractal({}, [
        { label: '1 octave', overrides: { noiseOverrides: { octaves: 1 } } },
        { label: '5 octaves', overrides: { noiseOverrides: { octaves: 5 } } },
      ]),
    },
    'topo.lacunarity': {
      title: 'Lacunarity',
      description: 'Sets how much finer each added layer is in Fractal noise. Higher values make the added detail much tighter.',
      illustrate: true,
      preview: fractal({}, [
        { label: 'Lacunarity 1.4', overrides: { noiseOverrides: { lacunarity: 1.4 } } },
        { label: 'Lacunarity 3.5', overrides: { noiseOverrides: { lacunarity: 3.5 } } },
      ]),
    },
    'topo.gain': {
      title: 'Gain',
      description: 'Sets how strong each added layer stays in Fractal noise. Low values keep the shape smooth. High values keep fine detail strong.',
      illustrate: true,
      preview: fractal({}, [
        { label: 'Gain 0.25', overrides: { noiseOverrides: { gain: 0.25 } } },
        { label: 'Gain 0.85', overrides: { noiseOverrides: { gain: 0.85 } } },
      ]),
    },
    'topo.sensitivity': {
      title: 'Sensitivity',
      description: 'Changes how contour lines spread over the heights. Above 1 packs them around the middle height. Below 1 packs them toward peaks and valleys.',
      illustrate: true,
      preview: {
        type: 'topo',
        base: TOPO,
        variants: [
          { label: 'Sensitivity 0.5', overrides: { sensitivity: 0.5 } },
          { label: 'Sensitivity 2', overrides: { sensitivity: 2 } },
        ],
      },
    },
    'topo.thresholdOffset': {
      title: 'Threshold Offset',
      description: 'Shifts all contour heights up or down together. Large values push lines off the field and can leave the layer empty.',
      illustrate: true,
      preview: {
        type: 'topo',
        base: TOPO,
        variants: [
          { label: 'Offset 0', overrides: { thresholdOffset: 0 } },
          { label: 'Offset 0.5', overrides: { thresholdOffset: 0.5 } },
        ],
      },
    },
    'topo.mappingMode': {
      title: 'Mapping Mode',
      description: 'Sets how contour lines are drawn from the field: straight segments, smoothed, rounded curves, or refined along the slope.',
      illustrate: false,
    },
    'topo.levelSpread': {
      title: 'Level Spread',
      description: 'Narrows the band the contour levels cover. 100% spans the whole height range; lower values pack the lines around the middle of the range.',
      illustrate: false,
    },
    'topo.levelOffset': {
      title: 'Level Offset',
      description: 'Slides the whole set of contour levels up or down the height range, as a percent of that range.',
      illustrate: false,
    },
    'topo.clipShape': {
      title: 'Clip Shape',
      description: 'Page keeps every contour inside the drawable area. Circle also cuts the contours to a disc around the page centre.',
      illustrate: false,
    },
    'topo.clipRadius': {
      title: 'Clip Radius',
      description: 'Radius in millimetres of the disc that clips the contours when Clip Shape is Circle.',
      illustrate: false,
    },
  });
})();
