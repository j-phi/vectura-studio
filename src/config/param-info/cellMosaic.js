/**
 * Parameter info copy for "cellMosaic". See common.js for the entry schema.
 * Keys are '<type>.<paramId>' (noise rack params: 'noise.<key>').
 */
(() => {
  const G = (typeof window !== 'undefined' ? window : globalThis);
  const Vectura = (G.Vectura = G.Vectura || {});
  // Small, quick scene: few cells, one contour per cell, even size.
  const B = { cells: 60, relax: 4, contours: 1, contourSpacing: 1.2, gap: 2, fillet: 0, curves: false, sizeField: 'uniform', cellStyle: 'contours', stretch: 1, dropout: 0, clipShape: 'rectangle' };
  const V = (label, overrides) => ({ label, overrides });
  Object.assign((Vectura.PARAM_INFO = Vectura.PARAM_INFO || {}), {
    'cellMosaic.preset': {
      title: 'Preset',
      description: 'Loads a saved set of settings for this algorithm. It replaces the current values of this layer.',
      illustrate: false,
    },
    'cellMosaic.cells': {
      title: 'Cells',
      description: 'Sets how many cells fill the page. Higher values give smaller cells and more lines to plot.',
      illustrate: false,
    },
    'cellMosaic.relax': {
      title: 'Relaxation',
      description: 'Moves each cell seed toward the middle of its cell, several times. At 0 the cells are ragged; higher values make them even and rounder.',
      illustrate: true,
      preview: {
        base: { ...B },
        variants: [V('Relax 0', { relax: 0 }), V('Relax 12', { relax: 12 })],
      },
    },
    'cellMosaic.seed': {
      title: 'Variation (Seed)',
      description: 'Picks a different random layout of cell seeds. The same seed gives the same cells.',
      illustrate: false,
    },
    'cellMosaic.clip': {
      title: 'Clip To',
      description: 'Sets the area the cells fill. Page Margin stays inside the margin; Page fills the whole sheet.',
      illustrate: false,
    },
    'cellMosaic.clipShape': {
      title: 'Clip Shape',
      description: 'Cuts the mosaic to a rectangle, a circle or a hexagon. The shape is centered in the area and fits its shorter side.',
      illustrate: true,
      preview: {
        base: { ...B, cells: 50 },
        variants: [V('Rectangle', { clipShape: 'rectangle' }), V('Circle', { clipShape: 'circle' })],
      },
    },
    'cellMosaic.sizeField': {
      title: 'Size Field',
      description: 'Picks how cell size changes across the page. Radial makes cells larger away from a center point, Linear grows them along a direction, and Noise uses the noise rack. Uniform keeps all cells equal.',
      illustrate: true,
      preview: {
        base: { ...B, cells: 90, sizeRatio: 4 },
        variants: [V('Uniform', { sizeField: 'uniform' }), V('Radial', { sizeField: 'radial' })],
      },
    },
    'cellMosaic.sizeRatio': {
      title: 'Size Ratio',
      description: 'Sets how much bigger the largest cells are than the smallest, in edge length. At 1 all cells match.',
      illustrate: true,
      preview: {
        base: { ...B, cells: 90, sizeField: 'linear', fieldAngle: 0 },
        variants: [V('Ratio 1', { sizeRatio: 1 }), V('Ratio 6', { sizeRatio: 6 })],
      },
    },
    'cellMosaic.invertField': {
      title: 'Invert Field',
      description: 'Swaps which end of the size field has small cells and which has large ones. Not used for Uniform.',
      illustrate: false,
    },
    'cellMosaic.fieldX': {
      title: 'Center X',
      description: 'Sets the horizontal position of the radial size field, from 0% (left) to 100% (right). Cells are smallest here. Only for the Radial field.',
      illustrate: false,
    },
    'cellMosaic.fieldY': {
      title: 'Center Y',
      description: 'Sets the vertical position of the radial size field, from 0% (top) to 100% (bottom). Cells are smallest here. Only for the Radial field.',
      illustrate: false,
    },
    'cellMosaic.fieldAngle': {
      title: 'Direction',
      description: 'Sets the direction in which cells grow larger across the page, in degrees. Only for the Linear field.',
      illustrate: false,
    },
    'cellMosaic.noiseScale': {
      title: 'Default Noise Scale',
      description: 'Sets the size of the noise patches when no Noise Rack layer is on. Lower values give broad patches; higher values give small ones.',
      illustrate: false,
    },
    'cellMosaic.gap': {
      title: 'Gap Between Cells',
      description: 'Sets the space left between neighbouring cells in millimeters. Each cell shrinks by half of this on every side.',
      illustrate: false,
    },
    'cellMosaic.cellStyle': {
      title: 'Cell Style',
      description: 'Picks how each cell is drawn: nested outlines, parallel hatch lines, concentric circles, or spokes from the center to the corners.',
      illustrate: true,
      preview: {
        base: { ...B, cells: 24, contours: 3, contourSpacing: 3 },
        variants: [V('Contours', { cellStyle: 'contours' }), V('Hatched', { cellStyle: 'hatch' })],
      },
    },
    'cellMosaic.hatchAngle': {
      title: 'Hatch Angle',
      description: 'Sets the direction of the hatch lines in each cell, in degrees. Only for the Hatched style.',
      illustrate: false,
    },
    'cellMosaic.hatchJitter': {
      title: 'Hatch Angle Jitter',
      description: 'Turns the hatch lines of each cell by a random amount, up to this many degrees either way. At 0 all cells share one angle.',
      illustrate: false,
    },
    'cellMosaic.contours': {
      title: 'Contours Per Cell',
      description: 'Sets how many nested outlines each cell gets. Each one sits inside the last. Also sets how many circles the Circles style draws.',
      illustrate: false,
    },
    'cellMosaic.contourSpacing': {
      title: 'Contour Spacing',
      description: 'Sets the distance between nested outlines in millimeters. In the Hatched style it sets the distance between hatch lines.',
      illustrate: false,
    },
    'cellMosaic.contourBySize': {
      title: 'Contours by Size',
      description: 'Gives big cells more outlines than small ones. At 0 every cell gets the same number; at 1 the smallest cells get just one.',
      illustrate: false,
    },
    'cellMosaic.fillet': {
      title: 'Fillet Radius',
      description: 'Rounds the corners of each cell outline, in millimeters. At 0 the corners are sharp.',
      illustrate: true,
      preview: {
        base: { ...B, cells: 30, gap: 3 },
        variants: [V('Fillet 0', { fillet: 0 }), V('Fillet 4', { fillet: 4 })],
      },
    },
    'cellMosaic.dropout': {
      title: 'Cell Dropout',
      description: 'Leaves a random share of the cells empty. At 0 every cell is drawn; higher values punch more holes in the mosaic.',
      illustrate: false,
    },
    'cellMosaic.stretch': {
      title: 'Cell Stretch',
      description: 'Stretches the cells along one direction. At 1 the cells are even; above 1 they grow long, and below 1 they grow short.',
      illustrate: true,
      preview: {
        base: { ...B, cells: 50, stretchAngle: 0 },
        variants: [V('Stretch 1', { stretch: 1 }), V('Stretch 3', { stretch: 3 })],
      },
    },
    'cellMosaic.stretchAngle': {
      title: 'Stretch Angle',
      description: 'Sets the direction of the stretch in degrees. The cells grow long along this angle. Only when Cell Stretch is not 1.',
      illustrate: false,
    },
  });
})();
