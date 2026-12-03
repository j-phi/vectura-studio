/**
 * Vectura Studio - freehand stroke cleanup defaults (wave 2, workflow lane).
 * Consumed by src/core/freehand-cleanup.js and src/ui/shell/freehand-tool.js.
 */
/* w2-workflow */
(() => {
  const G = (typeof window !== 'undefined' ? window : globalThis);
  const Vectura = G.Vectura = G.Vectura || {};

  Vectura.FREEHAND = {
    // Smoothing strength is 0..1. 0 keeps the stroke close to the raw samples; 1 gives the fewest anchors.
    defaults: { smoothing: 0.5, autoClose: true },
    // Fit error (screen px) for smoothing 0 and 1. Divided by the view scale before use.
    minErrorPx: 0.75,
    maxErrorPx: 9,
    // Raw samples closer than this (screen px) to the previous sample are dropped.
    minSampleGapPx: 1.5,
    // The end of a stroke within this distance (screen px) of its start closes the path.
    closeRadiusPx: 16,
    // A stroke shorter than this (screen px) is treated as an accidental tap and dropped.
    minStrokePx: 4,
    // Fewer raw samples than this make a straight segment, not a curve.
    minCurveSamples: 4,
    strings: {
      smoothing: 'Smoothing',
      autoClose: 'Auto-close',
      groupLabel: 'Freehand cleanup',
    },
  };
})();
/* end w2-workflow */
