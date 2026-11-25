/**
 * Effect slider drags on dense layers (layer-effects W3 fix, review P2-2).
 *
 * Count-based, never wall-clock (this box runs under heavy parallel load). A drag frame is the
 * `preview` tier: it must hand the renderer a bounded number of vertices, for layer effects and
 * group effects alike, while the release pass stays full quality.
 */
const { loadVecturaRuntime } = require('../helpers/load-vectura-runtime');

const total = (paths) => (paths || []).reduce((n, p) => n + (Array.isArray(p) ? p.length : 0), 0);

describe('effect drag preview tier', () => {
  let runtime; let V; let E;
  beforeAll(async () => {
    runtime = await loadVecturaRuntime();
    V = runtime.window.Vectura;
    E = V.Effects;
  }, 120000);
  afterAll(() => runtime && runtime.cleanup());

  const ripple = (amplitude = 1.5) => { const e = E.create('ripple'); e.params = { ...e.params, amplitude, wavelength: 6 }; return e; };
  const dense = () => {
    const engine = new V.VectorEngine();
    const id = engine.addLayer('flowfield');
    const layer = engine.layers.find((l) => l.id === id);
    layer.params.seed = 4242;
    engine.generate(id);
    return { engine, id, layer };
  };
  const budget = () => V.EFFECTS_CONFIG.adaptive.previewOutputPoints;

  test('a layer effect preview stays within the preview budget; the release pass is the full output', () => {
    const { engine, id, layer } = dense();
    layer.effects = [ripple()];
    engine.regenerateEffects([id], { preview: true });
    const preview = total(layer.paths);
    engine.regenerateEffects([id], { preview: false });
    const full = total(layer.paths);
    expect(preview).toBeLessThanOrEqual(budget() * 1.3);
    expect(full).toBeGreaterThan(preview * 2);
  }, 120000);

  test('a group effect preview takes the same coarse tier, and the release pass does not', () => {
    const engine = new V.VectorEngine();
    const id = engine.addLayer('flowfield');
    const layer = engine.layers.find((l) => l.id === id);
    layer.params.seed = 4242;
    engine.generate(id);
    const gid = engine.addGroupLayer();
    layer.parentId = gid;
    const group = engine.layers.find((l) => l.id === gid);
    group.effects = [ripple()];
    engine.computeAllDisplayGeometry();
    const full = total(engine.getRenderablePaths(layer));

    const seen = [];
    const orig = E.applyList;
    E.applyList = (paths, effects, ctx) => { seen.push(Boolean(ctx && ctx.preview)); return orig(paths, effects, ctx); };
    try {
      engine.regenerateEffects([gid], { preview: true });
      const preview = total(engine.getRenderablePaths(layer));
      expect(seen.length).toBeGreaterThan(0);
      expect(seen.every(Boolean)).toBe(true);
      expect(preview).toBeLessThanOrEqual(budget() * 1.3);
      expect(full).toBeGreaterThan(preview * 2);
      seen.length = 0;
      engine.regenerateEffects([gid], { preview: false });
      expect(seen.length).toBeGreaterThan(0);
      expect(seen.some(Boolean)).toBe(false);
      expect(total(engine.getRenderablePaths(layer))).toBe(full);
    } finally {
      E.applyList = orig;
    }
  }, 120000);
});
