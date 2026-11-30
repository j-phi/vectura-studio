/*
 * Wall-clock bound for the Send to Plotter dense-document optimizer: with >=100k points the job is computed in
 * slices and no single slice may block longer than 100 ms. It lived in tests/integration/modals/send-to-plotter.test.js,
 * where the instrumented coverage shards measured the instrumentation (129.79 ms vs 100). Timing belongs in the
 * uninstrumented `perf` job; the budget moved unchanged. The slicing witness (blocks > 5) and the
 * "result equals buildJob" assertions stay in the integration test.
 */
const { loadVecturaRuntime } = require('../helpers/load-vectura-runtime');

const FULL_STACK = { includeRenderer: true, includeUi: true, includeApp: true, includeMain: false, useIndexHtml: true };

describe('Send to Plotter dense document responsiveness budget', () => {
  let runtime; let window; let document; let app; let STP; let panel;

  beforeAll(async () => {
    runtime = await loadVecturaRuntime(FULL_STACK);
    ({ window, document } = runtime);
    app = new window.Vectura.App();
    window.app = app;
    STP = window.Vectura.UI.Modals.SendToPlotter;
    for (let k = 0; k < 4; k += 1) app.engine.addLayer('flowfield');
    for (let k = 0; k < 3; k += 1) app.engine.addLayer('spiral');
    document.getElementById('btn-send-to-plotter').dispatchEvent(new window.MouseEvent('click', { bubbles: true }));
    panel = STP.getPanel();
    await STP.disconnectSession();
  }, 240000);

  afterAll(async () => {
    try { await STP.disconnectSession(); } catch (e) { /* ignore */ }
    STP.getPanel()?.close();
    runtime?.cleanup?.();
  });
  afterEach(() => { STP.jobOptions = null; });

  test('a >=100k-point document is optimized in slices; the longest block stays under 100 ms', async () => {
    const queue = [];
    STP.jobOptions = { asyncPointThreshold: 0, yieldFn: (cb) => queue.push(cb), sliceMs: 8 };
    panel.refreshGeometry();
    expect(panel.s.geometry.pointCount).toBeGreaterThanOrEqual(100000);
    expect(panel.s.building).toBe(true);
    let longest = 0; let blocks = 0;
    const t00 = Date.now();
    while (panel.s.building && Date.now() - t00 < 50000) {
      while (queue.length) {
        const t0 = performance.now();
        queue.shift()();
        longest = Math.max(longest, performance.now() - t0);
        blocks += 1;
      }
      await new Promise((r) => setTimeout(r, 10));
    }
    expect(panel.s.building).toBe(false);
    expect(blocks).toBeGreaterThan(5);
    // eslint-disable-next-line no-console
    console.log(`DENSE slices=${blocks} longestSliceMs=${Math.round(longest)}`);
    expect(longest).toBeLessThan(100);
  }, 60000);
});
