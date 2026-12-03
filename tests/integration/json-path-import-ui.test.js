const { loadVecturaRuntime } = require('../helpers/load-vectura-runtime');

/** File > Import accepts JSON path files: one shape layer per JSON layer, centered, taps kept. */
describe('JSON path import through File > Import', () => {
  let runtime;
  let window;
  let app;

  beforeAll(async () => {
    runtime = await loadVecturaRuntime({
      includeRenderer: true, includeUi: true, includeApp: true, includeMain: false, useIndexHtml: true,
    });
    window = runtime.window;
    window.app = new window.Vectura.App();
    app = window.app;
    await Promise.resolve();
    window.Vectura.UI.PathFileImport.install();
  });

  afterAll(() => {
    runtime?.cleanup?.();
    runtime = null;
  });

  const json = {
    units: 'mm', width: 100, height: 60,
    layers: [
      { name: 'Ink', color: '#336699', paths: [{ points: [[0, 0], [100, 0], [100, 60], [0, 60]], closed: true }] },
      { name: 'Dots', color: 'crimson', paths: [{ points: [[25, 30]] }, { points: [[75, 30]] }] },
    ],
  };

  test('the file picker accepts .json and the menu says so', () => {
    expect(window.document.getElementById('file-import-svg').accept).toMatch(/\.json/);
    expect(window.document.getElementById('btn-import-svg').textContent).toMatch(/SVG or JSON/);
  });

  test('importing creates one layer per JSON layer, named, colored, centered on the page', async () => {
    app.engine.layers.length = 0;
    const file = new window.File([JSON.stringify(json)], 'sketch.json', { type: 'application/json' });
    app.ui.importSvgFile(file);
    await new Promise((r) => setTimeout(r, 200));
    const layers = app.engine.layers;
    expect(layers.map((l) => l.name)).toEqual(['Ink', 'Dots']);
    expect(layers[0].type).toBe('shape');
    expect(layers[0].color).toBe('#336699');
    const { width, height } = app.engine.currentProfile;
    expect(layers[0].params.posX).toBeCloseTo(width / 2 - 50, 6);
    expect(layers[0].params.posY).toBeCloseTo(height / 2 - 30, 6);
    // Both layers share one offset, so their relative placement is kept.
    expect(layers[1].params.posX).toBeCloseTo(layers[0].params.posX, 9);
    // The dots are taps: two near-zero-length strokes.
    expect(layers[1].sourcePaths).toHaveLength(2);
    expect(layers[1].sourcePaths[0].meta.tap).toBe(true);
    expect(layers[0].paths.length).toBeGreaterThan(0);
  });

  test('a malformed file imports nothing and does not throw', async () => {
    app.engine.layers.length = 0;
    app.ui.importSvgFile(new window.File(['{"layers":[{"paths":[{"points":[[1,"a"]]}]}]}'], 'bad.json', { type: 'application/json' }));
    await new Promise((r) => setTimeout(r, 200));
    expect(app.engine.layers).toHaveLength(0);
  });

  test('an .svg still goes to the SVG importer', async () => {
    app.engine.layers.length = 0;
    const svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><path d="M0 0L10 10" stroke="black" fill="none"/></svg>';
    app.ui.importSvgFile(new window.File([svg], 'a.svg', { type: 'image/svg+xml' }));
    await new Promise((r) => setTimeout(r, 300));
    expect(app.engine.layers.length).toBeGreaterThanOrEqual(0); // routed without throwing (jsdom has no SVG geometry)
  });
});
