const { loadVecturaRuntime } = require('../helpers/load-vectura-runtime');

/** w2-gen-c: Marbling and Radial Rays in the app (menus, engine, controls, gesture editor). */
describe('marbling and radial rays in the app', () => {
  let runtime;
  let window;
  let document;
  let app;

  beforeAll(async () => {
    runtime = await loadVecturaRuntime({ includeRenderer: true, includeUi: true, includeApp: true, includeMain: false, useIndexHtml: true });
    window = runtime.window;
    document = runtime.document;
    window.app = new window.Vectura.App();
    app = window.app;
    await Promise.resolve();
  });
  afterAll(() => { runtime?.cleanup?.(); runtime = null; });

  const addLayer = (type) => {
    const id = app.engine.addLayer(type);
    return app.engine.layers.find((l) => l.id === id) || app.engine.getActiveLayer();
  };

  test('both appear in the add-layer algorithm submenu', () => {
    const items = Array.from(document.getElementById('lvl-algo-submenu').querySelectorAll('.lvl-algo-sub-item'));
    const byType = Object.fromEntries(items.map((i) => [i.dataset.algoType, i.textContent.trim()]));
    expect(byType.marbling).toMatch(/Marbling/);
    expect(byType.radialRays).toMatch(/Radial Rays/);
  });

  test.each(['marbling', 'radialRays'])('%s generates, has presets and a description', (type) => {
    const layer = addLayer(type);
    expect(layer.type).toBe(type);
    expect(layer.paths.length).toBeGreaterThan(10);
    expect(window.Vectura.DESCRIPTIONS[type]).toBeTruthy();
    expect((window.Vectura.PresetLibraries[type] || []).length).toBeGreaterThanOrEqual(4);
    app.ui.renderLayers();
    app.ui.buildControls();
    expect(document.querySelectorAll('#dynamic-controls .control-label, #dynamic-controls .control-section').length).toBeGreaterThan(2);
  });

  test('radial rays keeps the noise stack last and shows a default noise layer', () => {
    const defs = app.ui.controls.radialRays;
    expect(defs[defs.length - 1].type).toBe('noiseList');
    const layer = addLayer('radialRays');
    expect(app.ui.ensureWavetableNoises(layer).length).toBe(1);
  });

  test('marbling gesture editor adds, reorders, deletes and undoes the last gesture', () => {
    const layer = addLayer('marbling');
    app.ui.buildControls();
    const root = () => document.querySelector('[data-w2gc="marbling-gestures"]');
    expect(root()).toBeTruthy();
    const start = layer.params.gestures.length;
    root().querySelector('[data-w2gc="gesture-type"]').value = 'rake';
    root().querySelector('[data-w2gc="add-gesture"]').click();
    expect(layer.params.gestures.length).toBe(start + 1);
    expect(layer.params.gestures[start].type).toBe('rake');
    const withRake = layer.paths.map((p) => p[0].x).join();
    root().querySelector('[data-w2gc="undo-gesture"]').click();
    expect(layer.params.gestures.length).toBe(start);
    expect(layer.paths.map((p) => p[0].x).join()).not.toBe(withRake);
    root().querySelector('[aria-label="Delete gesture 1"]').click();
    expect(layer.params.gestures.length).toBe(start - 1);
    root().querySelector('[aria-label="Move gesture 1 down"]').click();
    expect(layer.params.gestures.length).toBe(start - 1);
  });
});
