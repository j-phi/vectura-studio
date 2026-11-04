const { loadVecturaRuntime } = require('../helpers/load-vectura-runtime');

describe('engine scene-tree duplicate / reparent / ungroup', () => {
  let runtime;
  let VectorEngine;
  beforeAll(async () => {
    runtime = await loadVecturaRuntime();
    VectorEngine = runtime.window.Vectura.VectorEngine;
  });
  afterAll(() => runtime.cleanup());

  const setup = () => {
    const e = new VectorEngine();
    const gid = e.addSceneTree();
    const kids = e.getLayerDescendants(gid);
    return {
      e, gid,
      obj: kids.find((l) => l.type === 'object3d'),
      light: kids.find((l) => l.type === 'sceneLight3d'),
      ground: kids.find((l) => l.type === 'sceneGround3d'),
    };
  };

  test('ungroup on a scene group is refused', () => {
    const { e, gid } = setup();
    const n = e.layers.length;
    const r = e.ungroupLayer(gid);
    expect(r.ok).toBe(false);
    expect(r.message).toMatch(/can't be ungrouped/);
    expect(e.layers.length).toBe(n);
    expect(e.getLayerDescendants(gid).length).toBeGreaterThan(0);
  });
});
