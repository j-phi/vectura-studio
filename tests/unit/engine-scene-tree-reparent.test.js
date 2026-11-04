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

  test('re-parenting an object between scenes regenerates the moved object and both scenes', () => {
    const { e, gid, obj } = setup();
    const gid2 = e.addSceneTree();
    const s1 = e.getLayerById(gid);
    const s2 = e.getLayerById(gid2);
    const b1 = JSON.stringify(s1.scenePaths);
    const b2 = JSON.stringify(s2.scenePaths);
    e.setObjectLayerParent(obj.id, gid2);
    expect(JSON.stringify(s1.scenePaths)).not.toBe(b1);
    expect(JSON.stringify(s2.scenePaths)).not.toBe(b2);
  });

  test('moving an object out to the root regenerates it as a standalone', () => {
    const { e, obj } = setup();
    e.setObjectLayerParent(obj.id, null);
    expect((e.getLayerById(obj.id).paths || []).length).toBeGreaterThan(0);
  });
});
