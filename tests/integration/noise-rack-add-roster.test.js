const { loadVecturaRuntime } = require('../helpers/load-vectura-runtime');

const FULL_STACK = {
  includeRenderer: true,
  includeUi: true,
  includeApp: true,
  includeMain: false,
  useIndexHtml: true,
};

/*
 * "Add noise" must add a noise on every algorithm that shows a Noise stack.
 *
 * Bug (punchlist w4): each ensure<Source>Noises() hard-coded a layer-type allowlist and returned a
 * fresh, unattached [] for any other type. Algorithms added later that declare a `noiseList` control
 * (cellMosaic, diffGrowth, noiseTorus via source 'flowfield'; truchet, scaleTess, isoVoxel via the
 * default 'wavetable' source) got that throwaway array: the click wrote one noise to params but the
 * rack rebuilt from a new [], so no row appeared and every further click replaced the stack.
 *
 * The roster is derived from CONTROL_DEFS, so a new algorithm with a noise stack is covered automatically.
 */
describe('Noise rack — Add noise works on every algorithm with a noise stack', () => {
  let runtime, window, document, app;

  beforeAll(async () => {
    runtime = await loadVecturaRuntime(FULL_STACK);
    ({ window, document } = runtime);
    window.app = new window.Vectura.App();
    app = window.app;
  });
  afterAll(() => { runtime?.cleanup?.(); runtime = null; });

  const rosterTypes = () => {
    const defs = window.Vectura.UI.CONTROL_DEFS || {};
    const algos = window.Vectura.ALGO_DEFAULTS || {};
    return Object.keys(defs).filter((type) => algos[type]
      && Array.isArray(defs[type])
      && defs[type].some((d) => d && d.type === 'noiseList' && d.source !== 'petalisDrift'));
  };

  const mount = (type) => {
    const id = app.engine.addLayer(type);
    app.engine.activeLayerId = id;
    if (app.renderer.setSelection) app.renderer.setSelection([id], id);
    // Gated types (src/config/noise-relevance.js) show the rack only where noise applies: switch it on first.
    Object.assign(app.engine.getActiveLayer().params, window.Vectura.NoiseRelevance.activateParams(type));
    app.ui.renderLayers();
    app.ui.buildControls();
    return app.engine.getActiveLayer();
  };
  const rack = () => document.querySelector('#dynamic-controls .noise-list:not(.fx-noise-list)');
  const cardCount = () => rack().querySelectorAll('.noise-card').length;

  test('the roster includes the algorithms from the user report', () => {
    const roster = rosterTypes();
    ['cellMosaic', 'diffGrowth', 'noiseTorus', 'truchet', 'scaleTess', 'isoVoxel', 'wavetable', 'flowfield'].forEach((t) => {
      expect(roster).toContain(t);
    });
  });

  test('each click adds exactly one row and one noise, and the rows track the params', () => {
    const failures = [];
    rosterTypes().forEach((type) => {
      const layer = mount(type);
      if (!rack()) { failures.push(`${type}: no noise rack rendered`); return; }
      const rows0 = cardCount();
      const noises0 = (layer.params.noises || []).length;
      for (let i = 1; i <= 2; i += 1) {
        const addBtn = rack().querySelector('.noise-add');
        if (!addBtn) { failures.push(`${type}: no Add noise button`); return; }
        addBtn.click();
        const live = app.engine.getActiveLayer();
        const noises = (live.params.noises || []).length;
        const rows = cardCount();
        if (rows !== rows0 + i || noises !== noises0 + i || rows !== noises) {
          failures.push(`${type}: click ${i} -> rows ${rows0}->${rows}, noises ${noises0}->${noises}`);
          return;
        }
      }
    });
    expect(failures).toEqual([]);
  });
});
