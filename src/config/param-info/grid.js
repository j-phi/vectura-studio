/**
 * Parameter info copy for "grid". See common.js for the entry schema.
 */
(() => {
  const G = (typeof window !== 'undefined' ? window : globalThis);
  const Vectura = (G.Vectura = G.Vectura || {});
  // Shared scene for the grid previews: a coarse grid with no jitter.
  const SCENE = { rows: 8, cols: 8, distortion: 6, chaos: 0, type: 'warp' };
  Object.assign((Vectura.PARAM_INFO = Vectura.PARAM_INFO || {}), {
    'grid.preset': {
      title: 'Preset',
      description: 'Loads a saved set of grid values. Choose Custom to keep your own values.',
      illustrate: false,
    },
    'grid.rows': {
      title: 'Rows',
      description: 'Sets how many rows of cells the grid has. Higher values draw more horizontal lines.',
      illustrate: false,
    },
    'grid.cols': {
      title: 'Cols',
      description: 'Sets how many columns of cells the grid has. Higher values draw more vertical lines.',
      illustrate: false,
    },
    'grid.distortion': {
      title: 'Distortion',
      description: 'Sets how far the noise pushes each grid point, in millimeters. At 0 the grid stays straight.',
      illustrate: true,
      preview: {
        base: { ...SCENE },
        variants: [
          { label: 'Distortion 0', overrides: { distortion: 0 } },
          { label: 'Distortion 10', overrides: { distortion: 10 } },
        ],
      },
    },
    'grid.noiseScale': {
      title: 'Noise Scale',
      description: 'Sets the zoom of this noise layer. Low values give wide, gentle bends; high values give small, tight ripples.',
      illustrate: true,
      preview: {
        base: { ...SCENE, rows: 12, cols: 12 },
        variants: [
          { label: 'Scale 0.01', overrides: { noiseOverrides: { zoom: 0.01 } } },
          { label: 'Scale 0.08', overrides: { noiseOverrides: { zoom: 0.08 } } },
        ],
      },
    },
    'grid.noiseOffsetX': {
      title: 'Noise Offset X',
      description: 'Slides this noise layer sideways, in millimeters, before the grid reads it. The bends move with it.',
      illustrate: false,
    },
    'grid.noiseOffsetY': {
      title: 'Noise Offset Y',
      description: 'Slides this noise layer up or down, in millimeters, before the grid reads it. The bends move with it.',
      illustrate: false,
    },
    'grid.fieldWeight': {
      title: 'Field Weight',
      description: 'Sets how strongly this noise layer bends the grid. At 0 the layer has no effect; negative values reverse the bend.',
      illustrate: false,
    },
    'grid.octaves': {
      title: 'Octaves',
      description: 'Sets how many layers of noise detail are stacked in this layer. More octaves add finer ripples to the bends.',
      illustrate: false,
    },
    'grid.lacunarity': {
      title: 'Lacunarity',
      description: 'Sets how much finer each extra octave is than the one before. Higher values add finer detail. Needs 2 or more octaves.',
      illustrate: false,
    },
    'grid.gain': {
      title: 'Gain',
      description: 'Sets how strong each extra octave is compared with the one before. Higher values make the fine ripples stand out. Needs 2 or more octaves.',
      illustrate: false,
    },
    'grid.chaos': {
      title: 'Chaos',
      description: 'Moves each grid point a small random distance, up to half this value in millimeters. At 0 the lines stay smooth.',
      illustrate: true,
      preview: {
        base: { ...SCENE, distortion: 0 },
        variants: [
          { label: 'Chaos 0', overrides: { chaos: 0 } },
          { label: 'Chaos 6', overrides: { chaos: 6 } },
        ],
      },
    },
    'grid.type': {
      title: 'Mode',
      description: 'Warp pushes points in any direction, so both line sets bend. Shift only moves points up and down, so vertical lines stay straight.',
      illustrate: true,
      preview: {
        base: { ...SCENE },
        variants: [
          { label: 'Warp', overrides: { type: 'warp' } },
          { label: 'Shift', overrides: { type: 'shift' } },
        ],
      },
    },
  });
})();
