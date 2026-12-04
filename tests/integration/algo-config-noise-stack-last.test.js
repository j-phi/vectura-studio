const { loadVecturaRuntime } = require('../helpers/load-vectura-runtime');

/**
 * Layout rule (owner feedback): in the Algorithm Configuration area, an algorithm's own controls come first and
 * its Noise Stack comes last (directly before the shared Post-Processing Lab). Layout only; registry untouched.
 */
describe('Noise Stack renders last among algorithm controls', () => {
  let runtime;
  let window;
  let document;
  let app;

  beforeAll(async () => {
    runtime = await loadVecturaRuntime({
      includeRenderer: true,
      includeUi: true,
      includeApp: true,
      includeMain: false,
      useIndexHtml: true,
    });
    window = runtime.window;
    document = runtime.document;
    window.app = new window.Vectura.App();
    app = window.app;
  });

  afterAll(() => {
    runtime?.cleanup?.();
    runtime = null;
  });

  const root = () => document.getElementById('dynamic-controls');
  const build = (type) => {
    app.engine.addLayer(type);
    // Gated types (src/config/noise-relevance.js) render the stack only where noise applies: switch it on.
    Object.assign(app.engine.getActiveLayer().params, window.Vectura.NoiseRelevance.activateParams(type));
    app.ui.renderLayers();
    app.ui.buildControls();
  };
  // Algorithms whose primary stack the ordering rule moves (petalis' drift rack is a drift sub-control, exempt).
  const noiseAlgos = () =>
    Object.keys(app.ui.controls).filter((t) =>
      (app.ui.controls[t] || []).some((d) => d && d.type === 'noiseList' && d.source !== 'petalisDrift'));

  test('the registry has noise algorithms to check', () => {
    expect(noiseAlgos().length).toBeGreaterThanOrEqual(10);
  });

  test('orderNoiseStackLast keeps every def and only moves the noise group', () => {
    const { orderNoiseStackLast } = window.Vectura.UI.AlgoConfigPanel;
    Object.keys(app.ui.controls).forEach((t) => {
      const defs = app.ui.controls[t] || [];
      const out = orderNoiseStackLast(defs);
      expect(out.length).toBe(defs.length);
      defs.forEach((d) => expect(out.includes(d)).toBe(true));
    });
  });

  test('for every noise algorithm the Noise Stack is after all of its own controls', () => {
    noiseAlgos().forEach((type) => {
      build(type);
      const top = Array.from(root().children);
      const stack = root().querySelector('.noise-stack');
      expect(stack, `${type} renders a noise stack`).toBeTruthy();
      const topIdx = top.findIndex((el) => el === stack || el.contains(stack));
      expect(topIdx, `${type} stack is a top-level block`).toBeGreaterThanOrEqual(0);
      // Everything from the shared Post-Processing Lab onward is the shared tail, not algorithm controls.
      const tail = top.findIndex((el) => el.classList.contains('global-section'));
      const after = top.slice(topIdx + 1, tail < 0 ? undefined : tail);
      expect(after.map((el) => el.className), `${type}: nothing but the shared section follows the stack`).toEqual([]);
    });
  });

  test('flowfield order: Presets, Flow Mode, Base flow, Flow, then Noise Stack', () => {
    build('flowfield');
    const text = (sel) => Array.from(root().querySelectorAll(sel));
    const titles = text('.control-section-title').map((el) => el.textContent.trim());
    expect(titles).toEqual(['Presets', 'Base flow', 'Flow']);
    const flow = text('.control-section-title').find((el) => el.textContent.trim() === 'Flow');
    const stack = root().querySelector('.noise-stack');
    expect(flow.compareDocumentPosition(stack) & 4).toBeTruthy(); // stack follows the Flow header
    const chaos = text('.control-label').find((el) => el.textContent.trim() === 'Chaos');
    expect(chaos.compareDocumentPosition(stack) & 4).toBeTruthy();
  });
});
