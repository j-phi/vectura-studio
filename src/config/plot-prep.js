/* w3-output-a */
/**
 * Defaults for drying-aware scheduling and the plot preparation panel.
 * Every value here is a starting point. Real drying time depends on the ink, the paper and the room.
 */
(() => {
  const DRYING_DEFAULTS = {
    enabled: false,
    cellMm: 8, // size of one wet-region cell
    maxWet: 3, // wet strokes one cell may hold at once (the wet-pass cap)
    drySeconds: 20, // how long a stroke stays wet
    window: 64, // how many upcoming paths the scheduler may look at
    maxPaths: 60000, // above this the scheduler refuses and says what to lower
    liftSeconds: 0.4, // pen up and down allowance per path, for the clock only
  };
  const PREP_DEFAULTS = {
    join: true,
    joinTolerance: 0.1, // mm
    removeDuplicates: true,
    duplicateTolerance: 0.05, // mm
    protectLayers: [],
    maxPaths: 200000,
  };
  const api = { DRYING_DEFAULTS, PREP_DEFAULTS };
  if (typeof window !== 'undefined') {
    const Vectura = (window.Vectura = window.Vectura || {});
    Vectura.PLOT_PREP = api;
  }
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})();
/* end w3-output-a */
