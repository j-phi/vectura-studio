/* w4-output-a */
/**
 * Defaults for resumable plots and the plot log. Edit here, not in the UI or the controllers.
 */
(() => {
  const PLOT_RESUME = {
    backupMm: 5, // default distance to back up when a plot continues, so no gap is left at the restart
    backupMaxMm: 100,
    logKey: 'vectura.plotLog.v1',
    logSnapshotPrefix: 'vectura.plotLog.snap.',
    logMax: 200, // entries kept in local storage
    noteMax: 500, // characters in a log note
    snapshotEntryMaxChars: 900000, // a project larger than this is not kept with its log entry
    snapshotTotalMaxChars: 3000000, // all kept projects together; the oldest are dropped first
  };
  if (typeof window !== 'undefined') {
    const Vectura = (window.Vectura = window.Vectura || {});
    Vectura.PLOT_RESUME = PLOT_RESUME;
  }
  if (typeof module !== 'undefined' && module.exports) module.exports = { PLOT_RESUME };
})();
/* end w4-output-a */
