/**
 * Parameter info copy for "grid". See common.js for the entry schema.
 */
(() => {
  const G = (typeof window !== 'undefined' ? window : globalThis);
  const Vectura = (G.Vectura = G.Vectura || {});
  Object.assign((Vectura.PARAM_INFO = Vectura.PARAM_INFO || {}), {
    'grid.rows': {
      title: 'Rows',
      description: 'Number of horizontal grid lines.',
    },
    'grid.cols': {
      title: 'Cols',
      description: 'Number of vertical grid lines.',
    },
    'grid.distortion': {
      title: 'Distortion',
      description: 'Strength of the grid displacement.',
    },
    'grid.noiseScale': {
      title: 'Noise Scale',
      description: 'Controls the scale of this Noise Rack layer inside the grid field. For polygon noise, larger values produce a larger polygon footprint.',
    },
    'grid.noiseOffsetX': {
      title: 'Noise Offset X',
      description: 'Shifts a grid noise layer on the X axis before sampling.',
    },
    'grid.noiseOffsetY': {
      title: 'Noise Offset Y',
      description: 'Shifts a grid noise layer on the Y axis before sampling.',
    },
    'grid.fieldWeight': {
      title: 'Field Weight',
      description: 'Controls how strongly this noise layer contributes to the combined grid field.',
    },
    'grid.octaves': {
      title: 'Octaves',
      description: 'Number of octave samples inside this grid noise layer.',
    },
    'grid.lacunarity': {
      title: 'Lacunarity',
      description: 'Controls how quickly frequency increases across grid-layer octaves.',
    },
    'grid.gain': {
      title: 'Gain',
      description: 'Controls how much each octave contributes to the grid-layer field.',
    },
    'grid.chaos': {
      title: 'Chaos',
      description: 'Random jitter added after distortion.',
    },
    'grid.type': {
      title: 'Mode',
      description: 'Warp bends both axes; Shift offsets rows vertically using noise.',
    },
  });
})();
