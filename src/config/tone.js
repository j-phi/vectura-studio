/**
 * Tone engine config — window.Vectura.TONE_CONFIG. Consumed by src/core/tone/*.
 * Lengths are document millimetres; tone/coverage values are 0..1 (1 = full ink).
 */
(function registerToneConfig(root) {
  const Vectura = (root.Vectura = root.Vectura || {});
  Vectura.TONE_CONFIG = Object.freeze({
    cellSizeMm: 0.5,
    maxCells: 2000000,
    // Neutral adjustments (luminance domain, 1 = white).
    adjustments: Object.freeze({
      brightness: 0, // -1..1, added to luminance
      contrast: 0, // -1..1, factor = 1 + contrast about 0.5
      gamma: 1, // > 0, L^(1/gamma) like ImageSource.adjust
      blackPoint: 0, // 0..1 levels
      whitePoint: 1, // 0..1 levels
      blurMm: 0,
      invert: false,
      autoInvert: false, // flip coverage when paperLuminance < darkPaperThreshold
      paperLuminance: 1,
    }),
    darkPaperThreshold: 0.5,
    // Pen-aware spacing: no style may place parallel strokes closer than factor * pen width.
    minGapPenFactor: 1.5,
    /* w2-image-b: params seeded on NEW Image Trace stack entries only (a saved layer without them keeps its old behavior) */
    newEntryParams: Object.freeze({ flow: Object.freeze({ turnLimitDeg: 45 }) }),
    /* end w2-image-b */
    defaultPenWidthMm: 0.3,
    hatch: Object.freeze({
      angleDeg: 45,
      spacingMm: 0.6, // spacing at full ink, before the pen-width clamp
      stepMm: 0.25, // sampling step along a line
      toneCutoff: 0.02, // below this coverage no line is drawn
      maxLines: 4000, // candidate-line cap; pitch is enlarged (never below the pen clamp) to fit
      maxSamples: 2000000, // total tone-sample budget per generate; step is enlarged to fit
    }),
  });
}(typeof window !== 'undefined' ? window : globalThis));
