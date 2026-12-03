/**
 * Pen coverage configuration — window.Vectura.PEN_COVERAGE (w3 ink-a).
 * Pure data for src/core/pen-coverage.js. Copy for the Pen Studio parts lives in Vectura.PEN_COVERAGE_TEXT (same file).
 *
 *   minGapFactor        spacing never drops below this x the laid line width (same number Image Trace uses)
 *   gainRange           the calibrated width gain is clamped to this range
 *   minSpacingMm        absolute floor for a strip patch spacing
 *   strip               tone-strip test geometry (mm): patch size, gap, steps, coverage range
 *   storageKey          localStorage key of the per-pen, per-paper calibration (outside any document)
 *   maxEntries          cap on stored calibrations
 */
(() => {
  const G = (typeof window !== 'undefined' ? window : globalThis);
  const Vectura = G.Vectura = G.Vectura || {};

  Vectura.PEN_COVERAGE = Object.freeze({
    minGapFactor: 1.45,
    gainRange: Object.freeze([0.5, 3]),
    minSpacingMm: 0.12,
    strip: Object.freeze({
      steps: 10,
      patchMm: Object.freeze({ w: 16, h: 12 }),
      gapMm: 3,
      rowGapMm: 8,
      coverageMin: 0.1,
      coverageMax: 0.95,
      angleDeg: 0,
      layerName: 'Tone strip test',
    }),
    storageKey: 'vectura.penCoverage',
    maxEntries: 200,
  });

  Vectura.PEN_COVERAGE_TEXT = Object.freeze({
    BUTTON: 'Tone strip test',
    BUTTON_TITLE: 'Add a printable strip of tone patches for this pen and paper to the document, then plot it to tune coverage compensation.',
    ADDED: 'Added the tone strip. Plot it, then use Tune coverage.',
    TUNE: 'Tune coverage',
    TUNE_TITLE: 'Tell the studio which patch of the printed strip turned solid.',
    DIALOG_TITLE: 'Tune coverage',
    DIALOG_SUB: 'Look at the top row of the plotted strip. Patch 1 has the widest spacing. Pick the first patch where the lines merge into solid ink.',
    PATCH_LABEL: 'First solid patch',
    SAVE: 'Save',
    RESET: 'Reset',
    CANCEL: 'Close',
    SAVED: 'Saved. Coverage compensation now uses a laid width of {mm} mm for this pen on this paper.',
    CLEARED: 'Coverage tuning cleared for this pen on this paper.',
    NO_PEN: 'Add this pen to the document first.',
  });
})();
