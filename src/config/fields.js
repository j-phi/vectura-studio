/**
 * Field map defaults and limits — window.Vectura.FIELD_CONFIG.
 * Consumed by src/core/fields/field-map.js. All lengths are document millimetres.
 */
(function registerFieldConfig(root) {
  const Vectura = (root.Vectura = root.Vectura || {});
  Vectura.FIELD_CONFIG = Object.freeze({
    version: 1,
    cellSizeMm: 2,
    minCellSizeMm: 0.1,
    maxCells: 4000000,
    // Quantization used by serialize(): scalar channels map [min,max] onto 0..255.
    scalarBits: 8,
    defaultScalarRange: Object.freeze({ min: 0, max: 1 }),
    brush: Object.freeze({
      radiusMm: 10,
      strength: 1,
      softness: 0.35,
      falloff: 'smooth',
      mode: 'add',
      strokeSpacing: 0.25,
    }),
    falloffCurves: Object.freeze(['linear', 'smooth', 'sharp', 'constant']),
    modes: Object.freeze(['add', 'subtract', 'set', 'erase']),
  });
}(typeof window !== 'undefined' ? window : globalThis));
