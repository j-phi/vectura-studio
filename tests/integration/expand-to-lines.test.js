const { loadVecturaRuntime } = require('../helpers/load-vectura-runtime');

const FULL_STACK = {
  includeRenderer: true,
  includeUi: true,
  includeApp: true,
  includeMain: false,
  useIndexHtml: true,
};

// expandLayerToLines: one algorithm layer -> ONE shape layer (same id/slot) holding every baked
// path, instead of one child layer per path.
describe('ui.expandLayerToLines', () => {
  let runtime, window;

  beforeAll(async () => {
    runtime = await loadVecturaRuntime(FULL_STACK);
    ({ window } = runtime);
  });
  afterAll(() => {
    runtime?.cleanup?.();
    runtime = null;
  });

  const setup = (type = 'flowfield') => {
    const app = new window.Vectura.App();
    const { engine, ui } = app;
    engine.layers.length = 0;
    const id = engine.addLayer(type);
    const layer = engine.getLayerById(id);
    engine.generate(id);
    return { app, engine, ui, layer, id };
  };
  const snap = (paths) => (paths || []).map((p) => (Array.isArray(p) ? p.map((pt) => [pt.x, pt.y]) : p));
  const expectSame = (a, b) => {
    expect(b.length).toBe(a.length);
    for (let i = 0; i < a.length; i++) {
      expect(b[i].length).toBe(a[i].length);
      for (let k = 0; k < a[i].length; k++) {
        expect(Math.abs(b[i][k][0] - a[i][k][0])).toBeLessThan(1e-6);
        expect(Math.abs(b[i][k][1] - a[i][k][1])).toBeLessThan(1e-6);
      }
    }
  };

  test('algorithm layer becomes one shape layer, same id and index, same display geometry', () => {
    const { engine, ui, layer, id } = setup();
    const other = engine.addLayer('lissajous');
    engine.layers.unshift(engine.layers.pop()); // put another layer before ours
    const idx = engine.layers.findIndex((l) => l.id === id);
    const count = engine.layers.length;
    const before = snap(engine.getRenderablePaths(layer));
    expect(before.length).toBeGreaterThan(10);
    const name = layer.name;
    const penId = layer.penId;

    const out = ui.expandLayerToLines(layer, { skipHistory: true, suppressRender: true });
    expect(out).toBe(layer);
    expect(engine.layers.length).toBe(count);
    expect(engine.layers.findIndex((l) => l.id === id)).toBe(idx);
    expect(layer.type).toBe('shape');
    expect(layer.name).toBe(name);
    expect(layer.penId).toBe(penId);
    expect(layer.sourcePaths.length).toBe(before.length);
    expectSame(before, snap(engine.getRenderablePaths(layer)));
    expect(other).toBeTruthy();
  });

  test('per-path meta.penId survives', () => {
    const { engine, ui, layer } = setup();
    layer.paths.forEach((p, i) => { if (Array.isArray(p) && i % 2 === 0) { p.meta = { ...(p.meta || {}), penId: 'pen-2' }; } });
    const tagged = layer.paths.filter((p) => p.meta?.penId === 'pen-2').length;
    expect(tagged).toBeGreaterThan(0);
    ui.expandLayerToLines(layer, { skipHistory: true, suppressRender: true });
    expect(layer.sourcePaths.filter((p) => p.meta?.penId === 'pen-2').length).toBe(tagged);
    expect(engine.getRenderablePaths(layer).filter((p) => p.meta?.penId === 'pen-2').length).toBe(tagged);
  });

  test('locked layer, group, shape layer: null and unchanged', () => {
    const { engine, ui, layer, id } = setup();
    ui.layerLockedIds.add(id);
    expect(ui.expandLayerToLines(layer, { skipHistory: true, suppressRender: true })).toBeNull();
    expect(layer.type).toBe('flowfield');
    ui.layerLockedIds.delete(id);

    const g = new window.Vectura.Layer('grp-x', 'group', 'G');
    g.isGroup = true;
    engine.layers.push(g);
    expect(ui.expandLayerToLines(g, { skipHistory: true, suppressRender: true })).toBeNull();

    expect(ui.expandLayerToLines(layer, { skipHistory: true, suppressRender: true })).toBe(layer);
    expect(ui.expandLayerToLines(layer, { skipHistory: true, suppressRender: true })).toBeNull();
  });

  test('one undo step restores the algorithm layer', () => {
    const { app, engine, ui, layer, id } = setup();
    app.pushHistory(); // baseline entry so undo has something to pop
    const depth = app.history.length;
    ui.expandLayerToLines(layer, { suppressRender: true });
    expect(app.history.length).toBe(depth + 1);
    expect(engine.getLayerById(id).type).toBe('shape');
    app.undo();
    const restored = engine.getLayerById(id);
    expect(restored.type).toBe('flowfield');
    expect(app.history.length).toBe(depth);
  });

  test('large layer converts fast', () => {
    const { engine, ui, layer } = setup();
    const base = layer.paths.slice();
    const big = [];
    while (big.length < 5000) base.forEach((p) => big.push(Array.isArray(p) ? Object.assign(p.map((pt) => ({ ...pt })), { meta: p.meta }) : p));
    layer.paths = big;
    const t0 = Date.now();
    ui.expandLayerToLines(layer, { skipHistory: true, suppressRender: true });
    const ms = Date.now() - t0;
    expect(layer.sourcePaths.length).toBeGreaterThanOrEqual(5000);
    expect(ms).toBeLessThan(2000); // generous CI bound; local run is well under 200 ms
    expect(engine.layers.length).toBe(1);
  });
});
