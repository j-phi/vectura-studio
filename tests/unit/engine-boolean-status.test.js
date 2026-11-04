const { loadVecturaRuntime } = require('../helpers/load-vectura-runtime');

describe('engine copies scene3d booleanStatus onto layers', () => {
  let runtime;
  let VectorEngine;
  beforeAll(async () => {
    runtime = await loadVecturaRuntime();
    VectorEngine = runtime.window.Vectura.VectorEngine;
  });
  afterAll(() => runtime.cleanup());

  const build = () => {
    const e = new VectorEngine();
    const gid = e.addSceneTree();
    const a = e.getLayerDescendants(gid).find((l) => l.type === 'object3d');
    const b = e.addObjectToScene(gid);
    // New objects spawn beside the others; overlap them so the carve is real.
    e.getLayerById(b).params.transform.x = a.params.transform.x;
    const bg = e.createBooleanGroupFromSelection([a.id, b]);
    return { e, gid, bg };
  };

  test('status lands on the scene layer and the matching boolean group, and is not saved', () => {
    const { e, gid, bg } = build();
    const algo = runtime.window.Vectura.Algorithms.scene3d;
    const orig = algo.generate;
    algo.generate = (...args) => {
      const out = orig.apply(algo, args);
      Object.defineProperty(out, 'booleanStatus', { value: { [bg]: 'empty' }, enumerable: false, configurable: true });
      return out;
    };
    try {
      e.generate(gid);
    } finally { algo.generate = orig; }
    expect(e.getLayerById(gid).booleanStatus).toEqual({ [bg]: 'empty' });
    expect(e.getLayerById(bg).booleanStatus).toBe('empty');
    expect(JSON.stringify(e.exportState())).not.toMatch(/booleanStatus/);
  });

  test('a real compose reports every group (plain union is "ok"), never a stale value', () => {
    // Scene3D.Scene now always reports a status per boolean group, so an
    // untouched compose yields 'ok' rather than leaving the fields undefined.
    const { e, gid, bg } = build();
    e.generate(gid);
    expect(e.getLayerById(gid).booleanStatus).toEqual({ [bg]: 'ok' });
    expect(e.getLayerById(bg).booleanStatus).toBe('ok');
  });
});
