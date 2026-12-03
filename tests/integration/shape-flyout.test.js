const { loadVecturaRuntime } = require('../helpers/load-vectura-runtime');

/**
 * Parametric shapes (star, heart, spiral, spirograph, Lissajous, rose) sit in the Shape flyout next to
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

  test('the flyout lists rect, oval, line, polygon, then the six parametric shapes', () => {
    const subs = Array.from(document.querySelectorAll('.tool-sub-btn[data-shape]')).map((b) => b.dataset.shape);
    expect(subs).toEqual(['rect', 'oval', 'line', 'polygon', 'star', 'heart', 'spiral', 'spirograph', 'lissajous', 'rose']);
  });

  test.each([
    ['shape-star', 'curveShape', { kind: 'star' }],
    ['shape-heart', 'curveShape', { kind: 'heart' }],
    ['shape-rose', 'curveShape', { kind: 'rose' }],
    ['shape-spiral', 'spiral', {}],
    ['shape-spirograph', 'spirograph', {}],
    ['shape-lissajous', 'lissajous', {}],
  ])('%s places a %s layer sized to the drag box, with its kind', (tool, algo, params) => {
    const layer = place(tool);
    expect(layer.type).toBe(algo);
    Object.entries(params).forEach(([k, v]) => expect(layer.params[k]).toBe(v));
    expect(layer.paths.length).toBeGreaterThan(0);
    expect(layer.params.scaleX).not.toBe(1); // sized to the box
  });

  test('a placed shape stays editable: changing a parameter regenerates it', () => {
    const layer = place('shape-star');
    const before = JSON.stringify(layer.paths[0]);
    layer.params.points = 9;
    app.engine.generate(layer.id);
    expect(layer.paths[0].length).toBe(9 * 2 + 1);
    expect(JSON.stringify(layer.paths[0])).not.toBe(before);
  });

  test('placing a heart does not leak its kind into the next plain Curve Shape layer', () => {
    place('shape-heart');
    expect(window.Vectura.ALGO_DEFAULTS.curveShape.kind).toBe('star');
    const id = app.engine.addLayer('curveShape');
    expect(app.engine.layers.find((l) => l.id === id).params.kind).toBe('star');
  });

  test('Curve Shape controls and menu entry exist, with the noise-free control set', () => {
    const ids = app.ui.controls.curveShape.map((d) => d.id).filter(Boolean);
    ['kind', 'points', 'innerRatio', 'heartWidth', 'petals', 'petalDenominator', 'size'].forEach((id) => expect(ids).toContain(id));
    const items = Array.from(document.getElementById('lvl-algo-submenu').querySelectorAll('.lvl-algo-sub-item'));
    expect(items.map((i) => i.dataset.algoType)).toContain('curveShape');
  });
});
