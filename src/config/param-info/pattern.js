/**
 * Parameter info copy for "pattern". See common.js for the entry schema.
 */
(() => {
  const G = (typeof window !== 'undefined' ? window : globalThis);
  const Vectura = (G.Vectura = G.Vectura || {});
  Object.assign((Vectura.PARAM_INFO = Vectura.PARAM_INFO || {}), {
    'pattern.patternFilter': {
      title: 'Filter',
      description: 'Limits which patterns Randomize picks from: all, only line patterns, or only patterns with fills. It does not hide patterns in the list.',
      illustrate: false,
    },
    'pattern.scale': {
      title: 'Scale',
      description: 'Scales every tile. Higher values give bigger tiles and fewer repeats.',
      illustrate: false,
    },
    'pattern.originX': {
      title: 'X Origin Offset',
      description: 'Shifts the tiling sideways in millimeters. Tiles wrap around, so the pattern slides.',
      illustrate: false,
    },
    'pattern.originY': {
      title: 'Y Origin Offset',
      description: 'Shifts the tiling up or down in millimeters. Tiles wrap around, so the pattern slides.',
      illustrate: false,
    },
    'pattern.tileMethod': {
      title: 'Tile Method',
      description: 'Sets how tiles repeat. Off draws one tile. Grid lines tiles up. Brick shifts every second row by half a tile. Hexagonal also packs the rows closer.',
      illustrate: true,
      preview: { base: { scale: 1.4, tileSpacingX: 0, tileSpacingY: 0 }, variants: [{ label: 'Grid', overrides: { tileMethod: 'grid' } }, { label: 'Brick', overrides: { tileMethod: 'brick' } }] },
    },
    'pattern.tileSpacingX': {
      title: 'Tile Spacing X',
      description: 'Adds space between tiles sideways, in pattern units. Negative values make tiles overlap. Scale also changes it.',
      illustrate: false,
    },
    'pattern.tileSpacingY': {
      title: 'Tile Spacing Y',
      description: 'Adds space between tiles up and down, in pattern units. Negative values make tiles overlap. Scale also changes it.',
      illustrate: false,
    },
    'pattern.removeSeams': {
      title: 'Remove seams at join',
      description: 'Deletes doubled lines where tiles meet and joins the pieces. The plotter then draws each line once. Only when tiling is on.',
      illustrate: false,
    },
    'pattern.curves': {
      title: 'Curves',
      description: 'Smooths the pattern lines into curves instead of straight segments.',
      illustrate: false,
    },
    'pattern.tileEdgeCurves': {
      title: 'Curves at tile edges',
      description: 'Also curves the lines where they meet tile edges. Off keeps sharp corners at the edges. Only with Curves on.',
      illustrate: false,
    },
  });
})();
