/**
 * Pen Paint commit pipeline perf (full stack): one stroke over a doc holding an expanded
 * flowfield (~thousands of paths) plus many small shape layers. The stroke must run ONE
 * display pass, not one per changed layer. Generous absolute ceiling; the numbers are logged.
 */
const { loadVecturaRuntime } = require('../helpers/load-vectura-runtime');

const FULL_STACK = { includeRenderer: true, includeUi: true, includeApp: true, includeMain: false, useIndexHtml: true };

describe('Pen Paint tool perf', () => {
  let runtime; let window;
  beforeAll(async () => {
    runtime = await loadVecturaRuntime(FULL_STACK);
    ({ window } = runtime);
  }, 120000);
  afterAll(() => { runtime?.cleanup?.(); runtime = null; });

  test('stroke over an expanded flowfield plus 40 shape layers commits under budget with one display pass', async () => {
    const app = new window.Vectura.App();
    window.app = app;
    const tool = window.Vectura.UI.PenPaintTool;
    tool.start();
    tool.setAutoExpand(true);
    const engine = app.engine;
    engine.layers.length = 0;
    const pens = window.Vectura.SETTINGS.pens;
    const { width, height } = engine.currentProfile;

    const flow = engine.addLayer('flowfield');
    const shapeIds = [];
    for (let i = 0; i < 40; i++) {
      const y = 20 + (i * (height - 40)) / 40;
      const paths = [];
      for (let k = 0; k < 20; k++) {
        const x0 = 10 + k * 8;
        paths.push([{ x: x0, y }, { x: x0 + 6, y: y + 3 }, { x: x0 + 12, y }]);
      }
      shapeIds.push(engine.addShapeLayer(`S${i}`, paths));
    }
    // Expand the flowfield up front so the measured stroke is the paint itself.
    app.ui.expandLayerToLines(engine.getLayerById(flow), { skipHistory: true, suppressRender: true });
    const nPaths = engine.getLayerById(flow).sourcePaths.length;

    let displayPasses = 0;
    const orig = engine.computeAllDisplayGeometry.bind(engine);
    engine.computeAllDisplayGeometry = () => { displayPasses++; return orig(); };

    const samples = [];
    for (let i = 0; i <= 40; i++) samples.push({ x: width * 0.1 + (i / 40) * width * 0.8, y: height * 0.5 + Math.sin(i * 0.3) * height * 0.3 });
    const stroke = { samples, radius: 12, penId: pens[1].id };
    const t0 = performance.now();
    const res = await tool.apply(stroke);
    const ms = performance.now() - t0;
    const line = `[pen-paint tool perf] ${ms.toFixed(0)} ms, expandedPaths ${nPaths}, changedLayers ${res.changedLayerIds.length}, displayPasses ${displayPasses}`;
    // eslint-disable-next-line no-console
    console.log(line);
    if (process.env.PP_PERF_OUT) require('fs').appendFileSync(process.env.PP_PERF_OUT, `${line}\n`);
    expect(res.changedLayerIds.length).toBeGreaterThan(10);
    expect(displayPasses).toBe(1);
    expect(ms).toBeLessThan(6000);
  }, 120000);
});
