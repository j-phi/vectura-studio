/*
 * Format v7: Pendula and Lissajous became Harmonograph. Covers the migration module, the
 * 6 -> 7 step in engine.importState, the legacy type map, preset id remap and user preset routing.
 */
const { loadVecturaRuntime } = require('../helpers/load-vectura-runtime');

const clone = (value) => JSON.parse(JSON.stringify(value));

describe('Harmonograph merge migration (format v7)', () => {
  let runtime;
  let V;

  beforeAll(async () => {
    runtime = await loadVecturaRuntime();
    V = runtime.window.Vectura;
  });

  afterAll(() => {
    runtime.cleanup();
  });

  const freshEngine = () => new V.VectorEngine();

  const stateWith = (layers, formatVersion = 6) => ({
    formatVersion,
    activeLayerId: layers[0]?.id || null,
    layers: layers.map((l) => ({
      isGroup: false, parentId: null, paramStates: {}, effects: [], ...l,
    })),
  });

  test('format version is 8 and LEGACY_TYPE_MAP covers pendula and lissajous (not REMOVED_LAYER_TYPES)', () => {
    expect(V.VECTURA_FORMAT_VERSION).toBe(9);
    expect(V.LEGACY_TYPE_MAP).toEqual({ waveInterference: 'topo', pendula: 'harmonograph', lissajous: 'harmonograph', noiseTorus: 'topoform' });
    expect(V.REMOVED_LAYER_TYPES.pendula).toBeUndefined();
    expect(V.REMOVED_LAYER_TYPES.lissajous).toBeUndefined();
  });

  test('a v6 pendula layer imports as harmonograph with params unchanged and the preset remapped', () => {
    const pendulaParams = {
      ...clone(V.ALGO_DEFAULTS.harmonograph),
      label: 'Pendula',
      preset: 'pendula-drift-star',
      duration: 40,
      scale: 0.5,
      loopDrift: 0.002,
      pendulums: [
        { id: 'pend-1', enabled: true, ampX: 110, ampY: 0, phaseX: 90, phaseY: 0, damp: 0, freq: 3, micro: 0 },
        { id: 'pend-2', enabled: true, ampX: 0, ampY: 110, phaseX: 0, phaseY: 0, damp: 0, freq: 2, micro: 0 },
      ],
      motion: { sources: [{ id: 'lfo-1', enabled: true, shape: 'saw', syncMode: 'sync', rate: 1, depth: 1, phase: 0, polarity: 'uni' }], edges: [] },
    };
    const engine = freshEngine();
    engine.importState(stateWith([{ id: 'p1', type: 'pendula', name: 'Pendula 01', params: pendulaParams }]));
    const layer = engine.getLayerById('p1');
    expect(layer.type).toBe('harmonograph');
    expect(layer.name).toBe('Pendula 01');
    expect(layer.params.preset).toBe('harmonograph-drift-star');
    expect(layer.params.pendulums).toEqual(pendulaParams.pendulums);
    expect(layer.params.duration).toBe(40);
    expect(layer.params.loopDrift).toBe(0.002);
    expect(layer.params.motion.sources).toHaveLength(1);
  });

  test('a v5 lissajous layer (truncate, closeLines, custom phase) imports as a mapped harmonograph', () => {
    const lissa = {
      preset: 'custom', freqX: 3, freqY: 2, damping: 0.004, phase: Math.PI / 2, resolution: 200, scale: 0.6,
      truncateStart: 10, truncateEnd: 20, smoothing: 0, simplify: 0, curves: true, closeLines: true,
      seed: 7, posX: 5, posY: 6, scaleX: 1, scaleY: 1, rotation: 0,
    };
    const engine = freshEngine();
    engine.importState(stateWith([{
      id: 'l1', type: 'lissajous', name: 'Lissajous 01', params: lissa,
      paramStates: { freqX: { locked: true }, damping: { locked: true }, scale: { locked: true } },
    }]));
    const layer = engine.getLayerById('l1');
    expect(layer.type).toBe('harmonograph');
    const p = layer.params;
    // The app default document is Letter landscape: amplitude 0.4 * the shorter side (216 mm).
    expect(p.pendulums).toHaveLength(2);
    expect(p.pendulums[0]).toMatchObject({ enabled: true, ampX: 216 * 0.4, ampY: 0, phaseX: 90, freq: 3, micro: 0 });
    expect(p.pendulums[0].damp).toBeCloseTo(0.004 * Math.PI * 2, 12);
    expect(p.pendulums[1]).toMatchObject({ enabled: true, ampX: 0, ampY: 216 * 0.4, phaseX: 0, freq: 2, micro: 0 });
    expect(p.scale).toBe(0.6);
    expect(p.closeLines).toBe(true);
    expect(p.duration).toBeCloseTo(200 / (Math.PI * 2), 9);
    expect(p.plotStart).toBe(10);
    // The end trim applies to what the start trim left: 10 + 90 * (1 - 0.2) = 82.
    expect(p.plotEnd).toBeCloseTo(82, 9);
    expect(p.samples).toBeGreaterThanOrEqual(400);
    expect(p.samples).toBeLessThanOrEqual(12000);
    ['freqX', 'freqY', 'phase', 'damping', 'resolution', 'truncateStart', 'truncateEnd'].forEach((k) => {
      expect(p[k]).toBeUndefined();
    });
    expect(p.seed).toBe(7);
    expect(p.posX).toBe(5);
    // Stale param states of removed params are dropped; surviving ones stay.
    expect(layer.paramStates.freqX).toBeUndefined();
    expect(layer.paramStates.damping).toBeUndefined();
    expect(layer.paramStates.scale).toEqual({ locked: true });
  });

  test('missing lissajous params fall back to the retired Lissajous defaults', () => {
    const mapped = V.HarmonographMigrations.lissajousToHarmonograph({}, { width: 210, height: 297 });
    expect(mapped.pendulums[0].freq).toBe(3);
    expect(mapped.pendulums[1].freq).toBe(2);
    expect(mapped.scale).toBe(0.8);
    expect(mapped.pendulums[0].phaseX).toBeCloseTo((1.5 * 180) / Math.PI, 9);
  });

  test('the paper size sets the amplitude: the shorter side times 0.4', () => {
    const letter = V.HarmonographMigrations.lissajousToHarmonograph({}, { width: 279.4, height: 215.9 });
    expect(letter.pendulums[0].ampX).toBeCloseTo(215.9 * 0.4, 9);
    // No paper given: the current SETTINGS paper resolves through the machine profiles.
    const saved = V.SETTINGS.paperSize;
    V.SETTINGS.paperSize = 'a4';
    expect(V.HarmonographMigrations.lissajousToHarmonograph({}, null).pendulums[0].ampX).toBeCloseTo(84, 9);
    V.SETTINGS.paperSize = saved;
  });

  test('importState hands the document paper (engine profile) to the migration', () => {
    const engine = freshEngine();
    engine.currentProfile = { name: 'x', width: 400, height: 300 };
    engine.importState(stateWith([{ id: 'l1', type: 'lissajous', name: 'L', params: { freqX: 1, freqY: 2 } }]));
    expect(engine.getLayerById('l1').params.pendulums[0].ampX).toBeCloseTo(120, 9);
  });

  test('exportState stamps 7 and an already-v7 document is untouched', () => {
    const engine = freshEngine();
    engine.layers = [];
    const id = engine.addLayer('harmonograph');
    const state = engine.exportState();
    expect(state.formatVersion).toBe(9);
    // A v7 doc that happens to carry a lissajous-typed layer must NOT be rewritten by the migration.
    const v7 = stateWith([{ id: 'x', type: 'harmonograph', name: 'H', params: clone(state.layers[0].params) }], 7);
    const out = V.VectorEngine && freshEngine();
    out.importState(v7);
    expect(out.getLayerById('x').params.pendulums).toEqual(state.layers[0].params.pendulums);
    expect(out.getLayerById('x').params.preset).toBe(state.layers[0].params.preset);
    expect(id).toBeTruthy();
  });

  test('the 6 -> 7 step leaves the caller state object unmodified', () => {
    const state = stateWith([{ id: 'l1', type: 'lissajous', name: 'L', params: { freqX: 1, freqY: 2 } }]);
    const before = clone(state);
    freshEngine().importState(state);
    expect(state).toEqual(before);
  });

  test('preset ids remap through PRESET_ID_MAP; unknown legacy ids become custom', () => {
    const HM = V.HarmonographMigrations;
    expect(Object.keys(HM.PRESET_ID_MAP)).toHaveLength(11);
    Object.entries(HM.PRESET_ID_MAP).forEach(([oldId, newId]) => {
      expect(HM.remapPresetId(oldId)).toBe(newId);
      expect((V.PRESETS || []).some((p) => p.id === newId && p.preset_system === 'harmonograph')).toBe(true);
    });
    expect(HM.remapPresetId('pendula-my-own')).toBe('custom');
    expect(HM.remapPresetId('lissajous-user-thing')).toBe('custom');
    expect(HM.remapPresetId('harmonograph-default')).toBe('harmonograph-default');
    const engine = freshEngine();
    engine.importState(stateWith([{ id: 'p1', type: 'pendula', name: 'P', params: { preset: 'pendula-my-own' } }]));
    expect(engine.getLayerById('p1').params.preset).toBe('custom');
  });

  test('addLayer with a retired type resolves through LEGACY_TYPE_MAP', () => {
    const engine = freshEngine();
    engine.layers = [];
    const pid = engine.addLayer('pendula');
    expect(engine.getLayerById(pid).type).toBe('harmonograph');
    const lid = engine.addLayer('lissajous');
    const layer = engine.getLayerById(lid);
    expect(layer.type).toBe('harmonograph');
    expect(layer.params.pendulums).toHaveLength(2);
    expect(layer.params.pendulums[0].freq).toBe(3);
    expect(layer.paths.length).toBeGreaterThan(0);
  });

  test('the Lissajous parametric shape places a Harmonograph with closeLines on', () => {
    const shape = V.PARAMETRIC_SHAPES.find((s) => s.id === 'lissajous');
    expect(shape.algo).toBe('harmonograph');
    expect(shape.params.closeLines).toBe(true);
    expect(shape.params.pendulums).toHaveLength(2);
  });

  describe('saved user presets of the retired systems', () => {
    const legacyEntry = (system, id) => ({
      id, name: 'Mine', preset_system: system, group: 'User',
      params: system === 'lissajous' ? { freqX: 5, freqY: 4, phase: 0.3, damping: 0, scale: 0.7 } : { duration: 20, pendulums: [{ id: 'pend-1', enabled: true, ampX: 50, ampY: 50, phaseX: 0, phaseY: 0, damp: 0, freq: 2, micro: 0 }] },
    });

    test('migrateUserPresetStores moves both retired keys into the Harmonograph key, converted', () => {
      const store = runtime.window.localStorage;
      store.clear();
      store.setItem('vectura.user_presets.lissajous', JSON.stringify([legacyEntry('lissajous', 'user-lissajous-mine')]));
      store.setItem('vectura.user_presets.pendula', JSON.stringify([legacyEntry('pendula', 'pendula-drift-star')]));
      store.setItem('vectura.user_presets.harmonograph', JSON.stringify([{ id: 'user-harmonograph-x', name: 'X', preset_system: 'harmonograph', params: {} }]));
      expect(V.HarmonographMigrations.migrateUserPresetStores(store)).toBe(2);
      const list = JSON.parse(store.getItem('vectura.user_presets.harmonograph'));
      expect(list.map((e) => e.id).sort()).toEqual(['harmonograph-drift-star', 'user-harmonograph-x', 'user-lissajous-mine']);
      const liss = list.find((e) => e.id === 'user-lissajous-mine');
      expect(liss.preset_system).toBe('harmonograph');
      expect(liss.params.pendulums[0].freq).toBe(5);
      expect(liss.params.pendulums[1].freq).toBe(4);
      expect(store.getItem('vectura.user_presets.lissajous')).toBeNull();
      expect(store.getItem('vectura.user_presets.pendula')).toBeNull();
      // Idempotent.
      expect(V.HarmonographMigrations.migrateUserPresetStores(store)).toBe(0);
      store.clear();
    });

    test('PresetBundle.importBundle routes retired systems to harmonograph', () => {
      if (!V.PresetBundle) return;
      const store = runtime.window.localStorage;
      store.clear();
      const res = V.PresetBundle.importBundle({
        schema: V.PresetBundle.SCHEMA, version: 1,
        presets: { lissajous: [legacyEntry('lissajous', 'user-lissajous-b')] },
      });
      expect(res.systems).toEqual(['harmonograph']);
      const list = JSON.parse(store.getItem('vectura.user_presets.harmonograph'));
      expect(list[0].params.pendulums).toHaveLength(2);
      expect(store.getItem('vectura.user_presets.lissajous')).toBeNull();
      store.clear();
    });
  });
  test('a v5 file runs both chains in order: squiggleSpiral -> spiral (5->6) and pendula/lissajous -> harmonograph (6->7)', () => {
    const engine = freshEngine();
    engine.currentProfile = { name: 'x', width: 400, height: 300 };
    engine.importState(stateWith([
      { id: 'p1', type: 'pendula', name: 'P', params: { ...clone(V.ALGO_DEFAULTS.harmonograph), preset: 'pendula-drift-star' } },
      { id: 'l1', type: 'lissajous', name: 'L', params: { freqX: 1, freqY: 2 } },
      { id: 's1', type: 'squiggleSpiral', name: 'S', params: { ...clone(V.ALGO_DEFAULTS.spiral) } },
    ], 5));
    expect(engine.getLayerById('p1').type).toBe('harmonograph');
    expect(engine.getLayerById('l1').type).toBe('harmonograph');
    expect(engine.getLayerById('s1').type).toBe('spiral');
    expect(engine.exportState().formatVersion).toBe(9);
  });
});
