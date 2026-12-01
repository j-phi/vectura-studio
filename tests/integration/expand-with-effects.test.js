/**
 * Expanding an algorithm layer that owns effects must not change the canvas, and the
 * Effects-group "Expand effects" command must also split the algorithm into child layers.
 */
const { loadVecturaRuntime } = require('../helpers/load-vectura-runtime');

const FULL_STACK = { includeRenderer: true, includeUi: true, includeApp: true, includeMain: false, useIndexHtml: true };

describe('expand with effects', () => {
  let runtime; let window; let app; let engine; let V;

  beforeEach(async () => {
    runtime = await loadVecturaRuntime(FULL_STACK);
    ({ window } = runtime);
    V = window.Vectura;
    app = new V.App();
    engine = app.engine;
  });
  afterEach(() => { runtime?.cleanup?.(); runtime = null; });

  const setup = () => {
    const id = engine.addLayer('rings');
    const layer = engine.getLayerById(id);
    layer.params.seed = 1234;
    const m1 = V.Effects.create('mirror', { subtype: 'line' });
    const m2 = V.Effects.create('mirror', { subtype: 'line' });
    m2.params = { ...m2.params, angle: 33 };
    layer.effects = [m1, m2];
    engine.generate(id);
    engine.computeAllDisplayGeometry();
    return { id, layer };
  };

  const keyOf = (pt) => `${pt.x.toFixed(2)},${pt.y.toFixed(2)}`;
  const pointSet = (paths) => {
    const s = new Set();
    paths.forEach((p) => (Array.isArray(p) ? p : []).forEach((pt) => s.add(keyOf(pt))));
    return s;
  };
  const displayOf = (ownerId) => {
    const owner = engine.getLayerById(ownerId);
    const leaves = owner.isGroup ? engine.getLayerDescendants(ownerId).filter((l) => !l.isGroup) : [owner];
    return leaves.flatMap((l) => engine.getRenderablePaths(l) || []);
  };
  const expectSameGeometry = (before, after) => {
    expect(after.size).toBeGreaterThan(0);
    expect(after.size).toBe(before.size);
    const missing = [...before].filter((k) => !after.has(k));
    expect(missing).toEqual([]);
  };

  test('Expand layer keeps the drawn geometry identical when effects are present', () => {
    const { id } = setup();
    const before = pointSet(displayOf(id));
    expect(before.size).toBeGreaterThan(0);
    const children = app.ui.expandLayer(engine.getLayerById(id), { returnChildren: true, suppressRender: true });
    expect(children.length).toBeGreaterThan(1);
    engine.computeAllDisplayGeometry();
    expectSameGeometry(before, pointSet(displayOf(id)));
  });

  test('Expand effects bakes and splits the algorithm into child layers', () => {
    const { id } = setup();
    const before = pointSet(displayOf(id));
    const res = app.ui.effects.run('expand', { ownerId: id });
    expect(res.ok).toBe(true);
    const group = engine.getLayerById(id);
    expect(group.isGroup).toBe(true);
    const kids = engine.getLayerDescendants(id).filter((l) => !l.isGroup);
    expect(kids.length).toBeGreaterThan(1);
    expect(kids.every((k) => k.type === 'shape')).toBe(true);
    engine.computeAllDisplayGeometry();
    expectSameGeometry(before, pointSet(displayOf(id)));
  });

  test('duplicate-all duplicates the whole effect stack', () => {
    const { id, layer } = setup();
    const n = layer.effects.length;
    expect(app.ui.effects.can('duplicate-all', { ownerId: id }).enabled).toBe(true);
    const res = app.ui.effects.run('duplicate-all', { ownerId: id });
    expect(res.ok).toBe(true);
    expect(engine.getLayerById(id).effects.length).toBe(n * 2);
    const ids = new Set(engine.getLayerById(id).effects.map((e) => e.id));
    expect(ids.size).toBe(n * 2);
  });
});
