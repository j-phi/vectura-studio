/* w4-output-b */
/**
 * Per-pen speed settings and the paper-alignment test sheet. Pure data.
 * A pen keeps its drawing and moving speed as a share (percent) of the machine's maximum feed.
 */
(() => {
  const PEN_SPEED = {
    minPct: 1,
    maxPct: 100,
    fallbackMaxFeed: 6000, // mm/min, used by the pen UI only when no machine profile is known
    labels: {
      title: 'Plot speed',
      draw: 'Drawing',
      travel: 'Moving',
      global: 'global',
      useAll: 'Use on all pens',
      useGlobal: 'Use global speeds',
      note: 'Share of the machine maximum. It sets the time estimate, the plot simulation and the G-code. Empty = the global speed.',
      noteMax: 'Machine maximum: {max} mm/min ({maxMmS} mm/s).',
    },
  };
  const ALIGN_SHEET = {
    defaultTitle: 'Paper alignment test',
    margin: 10, // mm from the paper edge to the centre of an edge mark
    markSize: 6, // mm, arm length of each cross
    border: true,
    borderInset: 5, // mm from the paper edge
    titleHeight: 6, // mm, capital height of the title
    titleMaxChars: 60,
    sizeLimits: { min: 40, max: 2000 }, // mm
    fontId: 'ss-sans',
    layerNames: { marks: 'Alignment marks', title: 'Alignment title', border: 'Alignment border' },
  };
  if (typeof window !== 'undefined') {
    const Vectura = (window.Vectura = window.Vectura || {});
    Vectura.PEN_SPEED = PEN_SPEED;
    Vectura.ALIGN_SHEET = ALIGN_SHEET;
  }
  if (typeof module !== 'undefined' && module.exports) module.exports = { PEN_SPEED, ALIGN_SHEET };
})();
/* end w4-output-b */
