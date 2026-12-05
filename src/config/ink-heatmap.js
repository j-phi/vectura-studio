/**
 * Ink build-up heat map configuration - window.Vectura.INK_HEATMAP (w4 heatmap).
 * Pure data for src/core/ink-heatmap.js and src/ui/ink-heatmap-view.js.
 *
 *   cellMm        wanted cell size in mm (raised automatically when the sheet would need too many cells)
 *   maxCells      cell budget for one map
 *   maxSegments   segment budget for one map (above it the map refuses and names the slider to move)
 *   saturateAt    pass count that shows full purple
 *   alpha         overlay opacity, 0-1
 *   ramp          grey (one pass) to purple (saturateAt passes), as [r,g,b]
 */
(() => {
  const G = (typeof window !== 'undefined' ? window : globalThis);
  const Vectura = G.Vectura = G.Vectura || {};

  Vectura.INK_HEATMAP = Object.freeze({
    cellMm: 1,
    maxCells: 250000,
    maxSegments: 600000,
    saturateAt: 6,
    alpha: 0.75,
    ramp: Object.freeze({ low: Object.freeze([200, 200, 206]), high: Object.freeze([112, 36, 190]) }),
  });

  Vectura.INK_HEATMAP_TEXT = Object.freeze({
    MENU: 'Ink Build-up Heat Map',
    CHIP: 'Ink heat map',
    TOO_MANY: 'Too many line segments for the heat map ({n}). Lower the Density or Resolution slider, then try again.',
    NOTE: 'Ink build-up: grey is one pass, purple is {max} or more passes. View only; never exported.',
    EMPTY: 'No lines to measure.',
    LEGEND_LOW: '1 pass',
    LEGEND_HIGH: '{max}+ passes',
  });
})();
