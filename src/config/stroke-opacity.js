/**
 * Stroke opacity profile configuration — window.Vectura.STROKE_OPACITY (w3 ink-a).
 * Pure data for src/core/stroke-opacity.js and the Stroke options control.
 *
 *   KINDS     profile kinds in menu order (off first)
 *   DEFAULTS  profile a layer gets when a kind is first chosen
 *   LIMITS    clamps for low / high / cycles
 *   PREVIEW   ink-renderer preview: bucket length in screen px, bucket cap per stroke, alpha quantum
 *   TEXT      control copy
 */
(() => {
  const G = (typeof window !== 'undefined' ? window : globalThis);
  const Vectura = G.Vectura = G.Vectura || {};

  Vectura.STROKE_OPACITY = Object.freeze({
    KINDS: Object.freeze(['off', 'linear', 'middle', 'wave']),
    DEFAULTS: Object.freeze({ kind: 'off', low: 0.25, high: 1, cycles: 3, reverse: false }),
    LIMITS: Object.freeze({ low: Object.freeze([0, 1]), high: Object.freeze([0, 1]), cycles: Object.freeze([1, 24]) }),
    PREVIEW: Object.freeze({ bucketPx: 3, maxBuckets: 240, alphaQuantum: 1 / 32 }),
    TEXT: Object.freeze({
      SECTION: 'Opacity along stroke:',
      KIND_LABEL: Object.freeze({ off: 'Off', linear: 'Linear', middle: 'Middle peak', wave: 'Wave' }),
      LOW: 'Low:',
      HIGH: 'High:',
      CYCLES: 'Waves:',
      REVERSE: 'Reverse',
      TITLE: 'How dark each stroke draws from its start to its end. The ink preview shows it. Machine output reads it as pen depth.',
    }),
  });
})();
