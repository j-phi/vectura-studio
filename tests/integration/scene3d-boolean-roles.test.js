/**
 * Boolean group default roles: larger operand is Solid; Swap flips them.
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

  describe('boolean roles', () => {
    it('the larger operand by bounding volume is Solid, the other a Hole, whatever the order', () => {
      const { engine, sid } = fresh();
      const sphere = engine.addObjectToScene(sid, 'sphere'); // r25 -> 50^3
      const bigBox = engine.addObjectToScene(sid, 'box');
      engine.getLayerById(bigBox).params.params = { sx: 80, sy: 80, sz: 80 };
      const gid = engine.createBooleanGroupFromSelection([sphere, bigBox]);
      expect(engine.getLayerById(bigBox).params.role).toBe('solid');
      expect(engine.getLayerById(sphere).params.role).toBe('hole');
      expect(gid).toBeTruthy();
    });
    it('equal size: the first in Layers order is Solid', () => {
      const { engine, sid } = fresh();
      const a = engine.addObjectToScene(sid, 'box');
      const b = engine.addObjectToScene(sid, 'box');
      engine.createBooleanGroupFromSelection([a, b]);
      expect(engine.getLayerById(a).params.role).toBe('solid');
      expect(engine.getLayerById(b).params.role).toBe('hole');
    });
    it('swapBooleanRoles flips Solid and Hole', () => {
      const { engine, sid } = fresh();
      const a = engine.addObjectToScene(sid, 'box');
      const b = engine.addObjectToScene(sid, 'box');
      const gid = engine.createBooleanGroupFromSelection([a, b]);
      expect(engine.swapBooleanRoles(gid)).toBe(true);
      expect(engine.getLayerById(a).params.role).toBe('hole');
      expect(engine.getLayerById(b).params.role).toBe('solid');
    });
  });
});
