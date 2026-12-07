/*
 * Format v6: Squiggle Spiral was merged into Spiral. Old documents and saved user presets
 * that hold squiggleSpiral open as Spiral.
 */
const { loadVecturaRuntime } = require('../helpers/load-vectura-runtime');

describe('Squiggle Spiral -> Spiral migration', () => {
  let runtime;
  let V;
  beforeAll(async () => { runtime = await loadVecturaRuntime(); V = runtime.window.Vectura; });
  afterAll(() => runtime.cleanup());

  const legacy = require('../fixtures/squiggle-spiral-legacy.json');
  const vortex = () => ({ ...legacy.presets['squigglespiral-vortex-portrait'].params, preset: 'squigglespiral-vortex-portrait' });
  const doc = (formatVersion) => ({
    formatVersion,
    activeLayerId: 'l1',
    layers: [{ id: 'l1', type: 'squiggleSpiral', name: 'Old', isGroup: false, effects: [], params: vortex() }],
  });

  test('importState turns a v5 squiggleSpiral layer into a Spiral layer that renders', () => {
    expect(V.VECTURA_FORMAT_VERSION).toBeGreaterThanOrEqual(6);
    const e = new V.VectorEngine();
    const state = doc(5);
    const frozen = JSON.parse(JSON.stringify(state));
    e.importState(state);
    expect(state).toEqual(frozen); // payload untouched, the migration works on a copy
    const layer = e.layers.find((l) => l.id === 'l1');
    expect(layer.type).toBe('spiral');
    expect(layer.params.carrierEnabled).toBe(true);
    expect(layer.params.carrierEnvelope).toBe('image');
    expect(layer.params.spacingMode).toBe('pitch');
    expect(layer.params.preset).toBe('spiral-squiggle-vortex-portrait');
    expect(layer.params.wobble).toBeUndefined();
    e.generate('l1');
    expect(layer.paths.length).toBeGreaterThan(0);
    expect(layer.paths[0].length).toBeGreaterThan(100);
    expect(e.exportState().formatVersion).toBe(V.VECTURA_FORMAT_VERSION);
  });

  test('a v6 document is not migrated again and a Spiral layer is left alone', () => {
    const e = new V.VectorEngine();
    const id = e.addLayer('spiral');
    const before = JSON.stringify(e.getLayerById(id).params);
    const e2 = new V.VectorEngine();
    e2.importState(JSON.parse(JSON.stringify(e.exportState())));
    expect(e2.getLayerById(id).type).toBe('spiral');
    expect(JSON.stringify(e2.getLayerById(id).params)).toBe(before);
  });

  test('squiggleSpiral is no longer a layer type', () => {
    const e = new V.VectorEngine();
    expect(V.AlgorithmRegistry.squiggleSpiral).toBeUndefined();
    expect(V.ALGO_DEFAULTS.squiggleSpiral).toBeUndefined();
    expect(e.getLayerById(e.addLayer('squiggleSpiral')).type).not.toBe('squiggleSpiral');
  });

  test('saved user presets under the squiggleSpiral system move to Spiral', () => {
    const store = {};
    const storage = { getItem: (k) => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); }, removeItem: (k) => { delete store[k]; } };
    store['vectura.user_presets.squiggleSpiral'] = JSON.stringify([
      { id: 'squigglespiral-vortex-portrait', name: 'Vortex', group: 'User', params: vortex() },
      { id: 'user-squigglespiral-mine', name: 'Mine', group: 'User', params: { spacing: 5, maxAmplitude: 2, frequency: 3 } },
    ]);
    store['vectura.user_presets.spiral'] = JSON.stringify([{ id: 'user-spiral-keep', name: 'Keep', params: {} }]);
    expect(V.SpiralMigrations.moveLegacyUserPresets(storage)).toBe(2);
    expect('vectura.user_presets.squiggleSpiral' in store).toBe(false);
    const list = JSON.parse(store['vectura.user_presets.spiral']);
    expect(list.map((p) => p.id)).toEqual(['user-spiral-keep', 'spiral-squiggle-vortex-portrait', 'user-squigglespiral-mine']);
    const mine = list.find((p) => p.id === 'user-squigglespiral-mine');
    expect(mine.params.spacingMode).toBe('pitch');
    expect(mine.params.pitch).toBe(5);
    expect(mine.params.carrierAmp).toBe(2);
    expect(mine.params.carrierWavelength).toBeCloseTo(10 / 3, 6);
    // nothing left to move: a second run is a no-op
    expect(V.SpiralMigrations.moveLegacyUserPresets(storage)).toBe(0);
  });

  test('a preset bundle import with squiggleSpiral entries lands under Spiral', () => {
    const w = runtime.window;
    w.localStorage.clear();
    const res = V.PresetBundle.importBundle({
      schema: V.PresetBundle.SCHEMA, version: V.PresetBundle.VERSION,
      presets: { squiggleSpiral: [{ id: 'user-squigglespiral-bundle', name: 'B', params: { spacing: 4 } }] },
    });
    expect(res.imported).toBe(1);
    expect(w.localStorage.getItem('vectura.user_presets.squiggleSpiral')).toBeNull();
    const list = JSON.parse(w.localStorage.getItem('vectura.user_presets.spiral'));
    expect(list[0].id).toBe('user-squigglespiral-bundle');
    expect(list[0].params.spacingMode).toBe('pitch');
  });
});
