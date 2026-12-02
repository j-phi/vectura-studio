/**
 * Vectura Studio - JSON path import limits and units (wave 2, workflow lane).
 * Format reference: docs/json-path-format.md. Consumed by src/core/json-path-import.js.
 */
/* w2-workflow */
(() => {
  const G = (typeof window !== 'undefined' ? window : globalThis);
  const Vectura = G.Vectura = G.Vectura || {};

  Vectura.JSON_PATH_IMPORT = {
    defaultUnits: 'mm',
    // Millimeters per unit. `px` is a CSS pixel (96 per inch), the same convention as SVG import.
    unitsToMm: { mm: 1, cm: 10, in: 25.4, pt: 25.4 / 72, px: 25.4 / 96 },
    // Budgets: a file past either limit is refused with a message that names the limit.
    maxPaths: 200000,
    maxPoints: 2000000,
    // A one-point path is a pen tap: a near-zero-length stroke this long (mm), like tone-stipple taps.
    tapLengthMm: 0.02,
    defaultLayerName: 'JSON Layer',
    defaultStrokeWidthMm: 0.3,
    accept: '.json,application/json',
  };
})();
/* end w2-workflow */
