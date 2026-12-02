/*
 * Smart Trace configuration (bitmap -> editable vector paths). Limits, not UI defaults: the layer's
 * parameter defaults live in defaults.js (ALGO_DEFAULTS.smartTrace).
 */
(function registerSmartTraceConfig(root) {
  'use strict';
  const Vectura = (root.Vectura = root.Vectura || {});
  Vectura.SMART_TRACE_CONFIG = Object.freeze({
    maxSide: 480,          // longest side of the raster that is traced (the picture is box-averaged down to it)
    draftSide: 128,        // quick synchronous pass shown while the worker refines
    minColors: 2,
    maxColors: 16,
    kmeansSamples: 6000,   // pixels sampled to fit the palette
    kmeansIterations: 14,
    minShapeWidthPx: 2,    // anti-aliasing slivers thinner than this (in traced pixels) are dropped
    maxRings: 3000,        // closed outlines per layer
    maxNodes: 40000,       // bezier nodes per layer
    maxStrokes: 3000,      // centre-line strokes per layer
    fitTolerancePx: 0.45,  // base simplify tolerance in traced pixels (grows with Smoothing)
    fitToleranceSmoothPx: 2.2,
    cornerWindowPx: 3,
    cornerWindowSmoothPx: 5,
    previewDelayMs: 90,
  });
  if (typeof module !== 'undefined' && module.exports) module.exports = Vectura.SMART_TRACE_CONFIG;
}(typeof window !== 'undefined' ? window : globalThis));
