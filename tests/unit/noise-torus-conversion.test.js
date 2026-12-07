/*
 * Noise Torus -> Topoform conversion.
 *
 * Noise Torus was removed. Its 5 presets became Topoform presets (Ring Lines + mesh modifiers), and old
 * documents migrate through LegacyMigrations (engine format 5 -> 6). tests/fixtures/noise-torus-legacy/ holds
 * the old generator's output (A4 portrait, 20 mm margin) captured before the removal. Every converted preset
 * must stay close to its fixture: symmetric mean nearest-point distance (chamfer) <= 2.5 % of the old bbox
 * diagonal, 95th percentile <= 7 %, bbox IoU >= 0.85, line-length ratio 0.75..1.33. The noise field differs
 * (3D instead of a 2D embedding), so the bar is "very similar", not pixel equal.
 */
const fs = require('fs');
const path = require('path');
const { loadVecturaRuntime } = require('../helpers/load-vectura-runtime');
const { compareDrawings } = require('../helpers/ring-distance');
const { pathSignature } = require('../helpers/path-signature');

const FIXTURE_DIR = path.join(__dirname, '..', 'fixtures', 'noise-torus-legacy');
const fixtures = fs.readdirSync(FIXTURE_DIR).filter((f) => f.endsWith('.json')).sort()
  .map((f) => JSON.parse(fs.readFileSync(path.join(FIXTURE_DIR, f), 'utf8')));
const topoformIdOf = (fx) => `topoform-noise-torus-${fx.presetId.replace(/^noisetorus-/, '')}`;

const LIMITS = { meanPct: 2.5, p95Pct: 7, iou: 0.85, lenMin: 0.75, lenMax: 1.33 };
const expectClose = (id, r) => {
  // eslint-disable-next-line no-console
  console.log(`${id}: mean ${r.meanPct.toFixed(2)}% p95 ${r.p95Pct.toFixed(2)}% iou ${r.iou.toFixed(3)} length x${r.lengthRatio.toFixed(3)}`);
  expect(r.meanPct).toBeLessThanOrEqual(LIMITS.meanPct);
  expect(r.p95Pct).toBeLessThanOrEqual(LIMITS.p95Pct);
  expect(r.iou).toBeGreaterThanOrEqual(LIMITS.iou);
  expect(r.lengthRatio).toBeGreaterThanOrEqual(LIMITS.lenMin);
  expect(r.lengthRatio).toBeLessThanOrEqual(LIMITS.lenMax);
};

describe('Noise Torus -> Topoform conversion', () => {
  let runtime;
  let V;
  beforeAll(async () => {
    runtime = await loadVecturaRuntime();
    V = runtime.window.Vectura;
    V.SETTINGS.paperOrientation = 'portrait';
    V.SETTINGS.paperSize = 'a4';
  });
  afterAll(() => runtime.cleanup());

  const newEngine = () => { const e = new V.VectorEngine(); e.setProfile('a4'); return e; };
  const layerOf = (engine, id) => engine.layers.find((l) => l.id === id);

  // The preset-apply path: onto ALGO_DEFAULTS (the preset is not the factory one), never onto the layer's own params.
  const generatePreset = (presetId, mutate) => {
    const preset = (V.PRESETS || []).find((p) => p.id === presetId);
    expect(preset).toBeTruthy();
    expect(preset.preset_system).toBe('topoform');
    const engine = newEngine();
    const id = engine.addLayer('topoform');
    const layer = layerOf(engine, id);
    layer.params = { ...JSON.parse(JSON.stringify(V.ALGO_DEFAULTS.topoform)), ...JSON.parse(JSON.stringify(preset.params)), preset: presetId };
    if (mutate) mutate(layer.params);
    engine.generate(id);
    return { engine, layer, paths: layer.paths };
  };

  test('the fixtures cover all five legacy presets and the old algorithm is gone', () => {
    expect(fixtures.map((f) => f.presetId)).toEqual([
      'noisetorus-ghost-ring', 'noisetorus-lobed-weave', 'noisetorus-lumpy-donut',
      'noisetorus-parallel-bagel', 'noisetorus-twisted-ribbon',
    ]);
    expect(V.AlgorithmRegistry.noiseTorus).toBeUndefined();
    expect(V.ALGO_DEFAULTS.noiseTorus).toBeUndefined();
    expect(V.LEGACY_TYPE_MAP.noiseTorus).toBe('topoform');
    expect((V.PRESETS || []).filter((p) => p.preset_system === 'noiseTorus')).toHaveLength(0);
  });

  describe.each(fixtures.map((fx) => [fx.presetId, fx]))('%s', (_name, fx) => {
    test('the converted preset stays close to the legacy drawing', () => {
      const { paths } = generatePreset(topoformIdOf(fx));
      expectClose(fx.presetId, compareDrawings(fx.paths, paths));
    });

    test('the converted preset draws rings only, seeded and deterministic', () => {
      const a = generatePreset(topoformIdOf(fx)).paths;
      const b = generatePreset(topoformIdOf(fx)).paths;
      expect(pathSignature(a)).toBe(pathSignature(b));
      expect(a.length).toBeGreaterThan(0);
      a.forEach((p) => { expect(p.meta.ring).toBe(true); expect(p.meta.silhouette).toBeUndefined(); });
      // Budget: the old generator capped one layer at 120 000 ring samples.
      expect(a.reduce((n, p) => n + p.length, 0)).toBeLessThan(120000);
    });
  });

  test('a different seed moves the noise; no noise (amount 0) does not depend on the seed', () => {
    const id = 'topoform-noise-torus-lumpy-donut';
    const s1 = pathSignature(generatePreset(id, (p) => { p.seed = 1; }).paths);
    const s9 = pathSignature(generatePreset(id, (p) => { p.seed = 9; }).paths);
    expect(s1).not.toBe(s9);
    const smooth = (seed) => generatePreset(id, (p) => { p.seed = seed; p.meshModifiers = []; }).paths;
    expect(pathSignature(smooth(1))).toBe(pathSignature(smooth(9)));
  });

  test('Ghost Ring shows the hidden back: closed rings are whole or split into front and dashed back runs', () => {
    const { paths } = generatePreset('topoform-noise-torus-ghost-ring');
    const ids = new Set(paths.map((p) => `${p.meta.ringFamily}:${p.meta.ringIndex}`));
    expect(ids.size).toBe(60);
    expect(paths.some((p) => p.meta.hiddenLine)).toBe(true);
  });

  describe('old documents (format 5) migrate to Topoform', () => {
    const v5Document = (engine, fx) => {
      const id = engine.addLayer('topoform');
      const state = JSON.parse(JSON.stringify(engine.exportState()));
      const data = state.layers.find((l) => l.id === id);
      data.type = 'noiseTorus';
      data.name = 'Noise Torus 01';
      data.params = JSON.parse(JSON.stringify(fx.params));
      state.formatVersion = 5;
      return { state, id };
    };

    test('the format version covers the Noise Torus step (8 -> 9)', () => {
      expect(V.VECTURA_FORMAT_VERSION).toBeGreaterThanOrEqual(9);
      expect(newEngine().exportState().formatVersion).toBe(V.VECTURA_FORMAT_VERSION);
    });

    test.each(fixtures.map((fx) => [fx.presetId, fx]))('%s imports as a topoform layer with a close drawing', (_name, fx) => {
      const source = newEngine();
      const { state, id } = v5Document(source, fx);
      const engine = newEngine();
      engine.importState(state);
      const layer = layerOf(engine, id);
      expect(layer.type).toBe('topoform');
      expect(layer.name).toBe('Topoform 01');
      expect(layer.params.renderMode).toBe('rings');
      engine.generate(id);
      expectClose(`${fx.presetId} (migrated v5)`, compareDrawings(fx.paths, layer.paths));
      expect(engine.exportState().layers.find((l) => l.id === id).type).toBe('topoform');
    });

    test('keeps the Noise Rack rows and the layer transform of the old layer', () => {
      const fx = fixtures[2];
      const { state, id } = v5Document(newEngine(), fx);
      const data = state.layers.find((l) => l.id === id);
      data.params.noises = [{ id: 'noise-1', enabled: true, type: 'simplex', blend: 'add', amplitude: 1, zoom: 0.05 }];
      data.params.posX = 12;
      const engine = newEngine();
      engine.importState(state);
      const layer = layerOf(engine, id);
      expect(layer.params.noises).toHaveLength(1);
      expect(layer.params.posX).toBe(12);
    });

    test('a converted preset and a migrated document agree (one mapping)', () => {
      const fx = fixtures[2];
      const preset = V.PRESETS.find((p) => p.id === topoformIdOf(fx));
      const mapped = V.LegacyMigrations.noiseTorusToTopoform({ ...fx.params, seed: fx.presetParams.seed ?? 1 }, fx.bounds);
      expect(preset.params.meshModifiers).toEqual(mapped.meshModifiers);
      ['yaw', 'pitch', 'roll', 'primitiveDetail', 'primitiveScaleX', 'primitiveScaleY', 'ringFamily', 'ringStride'].forEach((k) => {
        expect(preset.params[k]).toBe(mapped[k]);
      });
    });
  });

  test('saved Noise Torus user presets move to the Topoform list, once', () => {
    const data = {};
    const store = { getItem: (k) => (k in data ? data[k] : null), setItem: (k, v) => { data[k] = v; }, removeItem: (k) => { delete data[k]; } };
    const fx = fixtures[2];
    data['vectura.user_presets.noiseTorus'] = JSON.stringify([{ id: 'user-nt-1', name: 'Mine', group: 'User', preset_system: 'noiseTorus', params: fx.params }]);
    expect(V.LegacyMigrations.migrateUserPresetStorage(store)).toBe(1);
    expect(data['vectura.user_presets.noiseTorus']).toBeUndefined();
    const list = JSON.parse(data['vectura.user_presets.topoform']);
    expect(list).toHaveLength(1);
    expect(list[0].id).toBe('user-nt-1');
    expect(list[0].params.renderMode).toBe('rings');
    expect(V.LegacyMigrations.migrateUserPresetStorage(store)).toBe(0);
  });

  test('a preset bundle with a noiseTorus system folds into topoform', () => {
    const fx = fixtures[0];
    const folded = V.LegacyMigrations.migrateBundlePresets({ noiseTorus: [{ id: 'a', name: 'A', params: fx.params }], topoform: [{ id: 'b', params: {} }] });
    expect(folded.noiseTorus).toBeUndefined();
    expect(folded.topoform.map((e) => e.id)).toEqual(['b', 'a']);
  });
});
