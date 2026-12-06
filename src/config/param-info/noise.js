/**
 * Parameter info copy for "noise". See common.js for the entry schema.
 * Keys are '<type>.<paramId>' (noise rack params: 'noise.<key>').
 * Most Noise Rack controls use the 'wavetable.*' and 'topo.*' keys; see those files.
 */
(() => {
  const G = (typeof window !== 'undefined' ? window : globalThis);
  const Vectura = (G.Vectura = G.Vectura || {});
  const POLY = { lines: 16, lineStructure: 'horizontal', gap: 1, tilt: 0, lineOffset: 180, continuity: 'none' };
  const polygonLayer = { type: 'polygon', amplitude: 8, zoom: 0.02, polygonSides: 6, polygonRadius: 1.2 };
  Object.assign((Vectura.PARAM_INFO = Vectura.PARAM_INFO || {}), {
    'noise.polygonTileScale': {
      title: 'Tile Scale',
      description: 'Scales the polygon field before the shape is drawn. Higher values make the polygon smaller and the surrounding area larger.',
      illustrate: true,
      preview: {
        type: 'wavetable',
        base: POLY,
        noiseOverrides: polygonLayer,
        variants: [
          { label: 'Scale 0.7', overrides: { noiseOverrides: { polygonTileScale: 0.7 } } },
          { label: 'Scale 2', overrides: { noiseOverrides: { polygonTileScale: 2 } } },
        ],
      },
    },
    'noise.polygonTileShiftX': {
      title: 'Tile X-Shift',
      description: 'Moves the polygon sideways inside the noise field, in field units. 0 keeps it centered.',
      illustrate: false,
    },
    'noise.polygonTileShiftY': {
      title: 'Tile Y-Shift',
      description: 'Moves the polygon up or down inside the noise field, in field units. 0 keeps it centered.',
      illustrate: false,
    },
  });
})();
