/**
 * New scene objects land beside existing ones, resting on the ground.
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

  describe('placement', () => {
    const box = (engine, id) => {
      const L = engine.getLayerById(id); const t = L.params.transform; const h = (L.params.params.sx || 40) / 2;
      return { x: t.x, y: t.y, lo: t.x - h, hi: t.x + h };
    };
    it('a new object lands beside the existing ones along X, clear of them', () => {
      const { engine, sid } = fresh();
      const a = engine.addObjectToScene(sid, 'box');
      const b = engine.addObjectToScene(sid, 'box');
      const c = engine.addObjectToScene(sid, 'box');
      const A = box(engine, a); const B = box(engine, b); const C = box(engine, c);
      expect(A.x).toBe(0);
      expect(B.lo).toBeGreaterThan(A.hi);
      expect(C.lo).toBeGreaterThan(B.hi);
    });
    it('rests on the ground whatever the shape', () => {
      const { engine, sid } = fresh();
      const s = engine.addObjectToScene(sid, 'sphere');
      expect(engine.getLayerById(s).params.transform.y).toBeCloseTo(engine.getLayerById(s).params.params.radius, 3);
      const k = engine.addObjectToScene(sid, 'box');
      expect(engine.getLayerById(k).params.transform.y).toBeCloseTo(20, 3);
    });
    it('an operand added straight into a boolean group is not pushed away from it', () => {
      const { engine, sid } = fresh();
      const a = engine.addObjectToScene(sid, 'box');
      const b = engine.addObjectToScene(sid, 'box');
      const gid = engine.createBooleanGroupFromSelection([a, b]);
      const c = engine.addObjectToScene(gid, 'sphere');
      expect(engine.getLayerById(c).params.transform.x).toBe(0);
    });
  });
});
