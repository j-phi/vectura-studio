const { loadVecturaRuntime } = require('../helpers/load-vectura-runtime');

/**
 * The Curve Shape generator was removed. Its layer type must be gone from every registry,
 * and an old document that still holds a curveShape layer must open without throwing:
 * that layer is skipped and reported by name so the file loader can tell the user.
 */
describe('removed generator: Curve Shape', () => {
  let runtime;
  let V;

  beforeAll(async () => {
    runtime = await loadVecturaRuntime();
    V = runtime.window.Vectura;
  });

  afterAll(() => {
    runtime?.cleanup?.();
  });

  test('curveShape is gone from the algorithm, defaults, descriptions, presets and shape registries', () => {
    expect(V.Algorithms.curveShape).toBeUndefined();
    expect(V.ALGO_DEFAULTS.curveShape).toBeUndefined();
    expect((V.DESCRIPTIONS || {}).curveShape).toBeUndefined();
    expect((V.PRESETS || []).filter((p) => p.preset_system === 'curveShape')).toEqual([]);
    expect((V.PARAMETRIC_SHAPES || []).filter((s) => s.algo === 'curveShape')).toEqual([]);
    expect(V.REMOVED_LAYER_TYPES.curveShape).toBe('Curve Shape');
  });

  test('a document with a curveShape layer opens without throwing; the layer is skipped and reported', () => {
    const engine = new V.VectorEngine();
    const keepId = engine.addLayer('harmonograph');
    const state = engine.exportState();
    const keep = state.layers.find((l) => l.id === keepId);
    state.layers.push({
      ...JSON.parse(JSON.stringify(keep)),
      id: 'legacy-curve-shape',
      type: 'curveShape',
      name: 'My Star',
      params: { ...keep.params, kind: 'star', points: 5, innerRatio: 0.45, size: 60 },
    });
    state.activeLayerId = 'legacy-curve-shape';

    const fresh = new V.VectorEngine();
    expect(() => fresh.importState(state)).not.toThrow();
    expect(fresh.layers.map((l) => l.type)).toEqual(['harmonograph']);
    expect(fresh.layers.some((l) => l.id === 'legacy-curve-shape')).toBe(false);
    expect(fresh.activeLayerId).toBe(keepId);
    expect(fresh.removedLayersReport).toEqual([{ id: 'legacy-curve-shape', type: 'curveShape', label: 'Curve Shape', name: 'My Star' }]);
  });

  test('a document without removed types leaves no report', () => {
    const engine = new V.VectorEngine();
    engine.addLayer('harmonograph');
    const fresh = new V.VectorEngine();
    fresh.importState(engine.exportState());
    expect(fresh.removedLayersReport).toBeNull();
  });
});
