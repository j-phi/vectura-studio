/**
 * Scene-tree creation names: by shape / light type / op, per-kind counters.
 */
const { loadVecturaRuntime } = require('../helpers/load-vectura-runtime');

describe('scene tree creation defaults', () => {
  let runtime; let window; let document; let V;
  beforeAll(async () => { runtime = await loadVecturaRuntime(); ({ window, document } = runtime); V = window.Vectura; });
  afterAll(() => runtime.cleanup());

  const fresh = () => {
    const engine = new V.VectorEngine();
    engine.layers = [];
    const sid = engine.addSceneGroup();
    return { engine, sid };
  };
  const names = (engine, sid, type) => engine.getLayerDescendants(sid).filter((l) => l.type === type).map((l) => l.name);

  describe('names', () => {
    it('objects are named by shape with a per-shape counter', () => {
      const { engine, sid } = fresh();
      engine.addObjectToScene(sid, 'sphere');
      engine.addObjectToScene(sid, 'box');
      engine.addObjectToScene(sid, 'box');
      engine.addObjectToScene(sid, 'torusKnot');
      expect(names(engine, sid, 'object3d')).toEqual(['Sphere 1', 'Box 1', 'Box 2', 'Torus Knot 1']);
    });
    it('lights are named by type, the ground is just Ground', () => {
      const { engine, sid } = fresh();
      engine.addLightToScene(sid, 'directional');
      engine.addLightToScene(sid, 'point');
      engine.addLightToScene(sid, 'point');
      engine.addGroundToScene(sid);
      expect(names(engine, sid, 'sceneLight3d')).toEqual(['Sun 1', 'Point 1', 'Point 2']);
      expect(names(engine, sid, 'sceneGround3d')).toEqual(['Ground']);
    });
    it('boolean groups are named by operation and follow it until the user renames them', () => {
      const { engine, sid } = fresh();
      const a = engine.addObjectToScene(sid, 'box');
      const b = engine.addObjectToScene(sid, 'sphere');
      const gid = engine.createBooleanGroupFromSelection([a, b]);
      expect(engine.getLayerById(gid).name).toBe('Subtract 1');
      engine.setBooleanGroupOp(gid, 'union');
      expect(engine.getLayerById(gid).params.op).toBe('union');
      expect(engine.getLayerById(gid).name).toBe('Union 1');
      engine.getLayerById(gid).name = 'My cutter';
      engine.setBooleanGroupOp(gid, 'intersect');
      expect(engine.getLayerById(gid).name).toBe('My cutter');
    });
    it('swapping the shape renames an auto-named object, never a renamed or legacy one', () => {
      const { engine, sid } = fresh();
      const a = engine.addObjectToScene(sid, 'box');
      const b = engine.addObjectToScene(sid, 'box');
      const c = engine.addObjectToScene(sid, 'box');
      engine.getLayerById(b).name = 'Pedestal';
      engine.getLayerById(c).name = 'Object 07';
      engine.setObjectPrimitive(a, 'sphere');
      engine.setObjectPrimitive(b, 'sphere');
      engine.setObjectPrimitive(c, 'sphere');
      expect(engine.getLayerById(a).name).toBe('Sphere 1');
      expect(engine.getLayerById(b).name).toBe('Pedestal');
      expect(engine.getLayerById(c).name).toBe('Object 07');
    });
  });
});
