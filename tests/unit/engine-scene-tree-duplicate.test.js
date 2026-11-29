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

  test('duplicating a Ground is refused when the scene already has one', () => {
    const { e, ground } = setup();
    const n = e.layers.length;
    expect(e.duplicateLayer(ground.id)).toBeNull();
    expect(e.layers.length).toBe(n);
  });

  test('object copy slides +30 on X; original untouched', () => {
    const { e, obj } = setup();
    const x0 = Number(obj.params.transform.x) || 0;
    const dup = e.duplicateLayer(obj.id);
    expect(dup.params.transform.x).toBe(x0 + 30);
    expect(obj.params.transform.x).toBe(x0);
  });

  test('sun copy turns +40, point copy slides +30, ambient unchanged', () => {
    const { e, gid, light } = setup();
    const az = light.params.azimuth;
    const sun = e.duplicateLayer(light.id);
    expect(sun.params.azimuth).toBe((az + 40) % 360);
    const pid = e.addLightToScene(gid, 'point');
    const p = e.getLayerById(pid);
    const pc = e.duplicateLayer(pid);
    expect(pc.params.position.x).toBe(p.params.position.x + 30);
    const aid = e.addLightToScene(gid, 'ambient');
    const ac = e.duplicateLayer(aid);
    expect(ac.params).toEqual(e.getLayerById(aid).params);
  });

  test('a scene copy is offset once as a whole', () => {
    const { e, gid, obj } = setup();
    const x0 = obj.params.transform.x;
    const dup = e.duplicateLayer(gid);
    const copyObj = e.getLayerDescendants(dup.id).find((l) => l.type === 'object3d');
    expect(copyObj.params.transform.x).toBe(x0 + 30);
  });

  test('a boolean group copy offsets its operands once', () => {
    const { e, gid } = setup();
    const a = e.getLayerDescendants(gid).find((l) => l.type === 'object3d');
    const bId = e.addObjectToScene ? e.addObjectToScene(gid) : null;
    expect(bId).toBeTruthy();
    const bg = e.createBooleanGroupFromSelection([a.id, bId]);
    const x0 = a.params.transform.x;
    const dup = e.duplicateLayer(bg);
    const ops = e.getLayerChildren(dup.id);
    expect(ops.length).toBe(2);
    expect(ops[0].params.transform.x).toBe(x0 + 30);
  });

  test('the copy’s scene is regenerated', () => {
    const { e, gid, obj } = setup();
    const scene = e.getLayerById(gid);
    const before = JSON.stringify(scene.scenePaths);
    e.duplicateLayer(obj.id);
    expect(JSON.stringify(scene.scenePaths)).not.toBe(before);
  });
});
