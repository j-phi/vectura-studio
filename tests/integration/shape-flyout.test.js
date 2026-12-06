const { loadVecturaRuntime } = require('../helpers/load-vectura-runtime');

/**
 * Parametric shapes (spiral, spirograph, Lissajous) sit in the Shape flyout next to
 * rect/oval/polygon/line, are placed with the algorithm-draw gesture, and stay editable as layers.
 */
describe('parametric shapes in the Shape flyout', () => {
  let runtime;
  let window;
  let document;
  let app;

  beforeAll(async () => {
    runtime = await loadVecturaRuntime({
      includeRenderer: true, includeUi: true, includeApp: true, includeMain: false, useIndexHtml: true,
    });
    window = runtime.window;
    document = runtime.document;
    window.app = new window.Vectura.App();
    app = window.app;
    await Promise.resolve();
    window.Vectura.UI.ShapeFlyout.install();
  });

  afterAll(() => {
    runtime?.cleanup?.();
    runtime = null;
  });

  const place = (toolId, rect = { x: 20, y: 20, w: 120, h: 80 }) => {
    app.engine.layers.length = 0;
    app.ui.setActiveTool(toolId);
    expect(app.renderer.activeTool).toBe('algo-draw');
    app.renderer.onAlgoDrawComplete({ algoType: app.renderer.algoDraftType, rect });
    return app.engine.layers[app.engine.layers.length - 1];
  };

  test('the flyout lists rect, oval, line, polygon, then the three parametric shapes', () => {
    const subs = Array.from(document.querySelectorAll('.tool-sub-btn[data-shape]')).map((b) => b.dataset.shape);
    expect(subs).toEqual(['rect', 'oval', 'line', 'polygon', 'spiral', 'spirograph', 'lissajous']);
  });

  test.each([
    ['shape-spiral', 'spiral', 'spiral', { loops: 5 }],
    ['shape-spirograph', 'spirograph', 'spirograph', {}],
    // The Lissajous shape entry stays; it now places a harmonograph layer (Lissajous merged into Harmonograph).
    ['shape-lissajous', 'lissajous', 'harmonograph', {}],
  ])('%s (%s) places a %s layer sized to the drag box, with its parameters', (tool, _shape, algo, params) => {
    const layer = place(tool);
    expect(layer.type).toBe(algo);
    Object.entries(params).forEach(([k, v]) => expect(layer.params[k]).toBe(v));
    expect(layer.paths.length).toBeGreaterThan(0);
    expect(layer.params.scaleX).not.toBe(1); // sized to the box
  });

  test('a placed shape stays editable: changing a parameter regenerates it', () => {
    const layer = place('shape-spiral');
    const before = JSON.stringify(layer.paths);
    layer.params.loops = 9;
    app.engine.generate(layer.id);
    expect(JSON.stringify(layer.paths)).not.toBe(before);
  });

  test('placing a spiral shape does not leak its loops into the next plain Spiral layer', () => {
    const plain = window.Vectura.ALGO_DEFAULTS.spiral.loops;
    expect(plain).not.toBe(5);
    place('shape-spiral');
    expect(window.Vectura.ALGO_DEFAULTS.spiral.loops).toBe(plain);
  });

  test('the removed Curve Shape generator has no menu entry, controls or shape tools', () => {
    expect(app.ui.controls.curveShape).toBeUndefined();
    const items = Array.from(document.getElementById('lvl-algo-submenu').querySelectorAll('.lvl-algo-sub-item'));
    expect(items.length).toBeGreaterThan(0);
    expect(items.map((i) => i.dataset.algoType)).not.toContain('curveShape');
    expect(items.map((i) => (i.textContent || '').trim())).not.toContain('Curve Shape');
    ['shape-star', 'shape-heart', 'shape-rose'].forEach((tool) => {
      expect(document.querySelector(`[data-tool="${tool}"]`)).toBeNull();
      expect(window.Vectura.UI.ShapeFlyout.byTool(tool)).toBeNull();
    });
  });
});
