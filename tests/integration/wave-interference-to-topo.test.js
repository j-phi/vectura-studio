/*
 * Wave Interference was merged into Topo (Noise Rack "pointWave" layers + Topo level spread / offset / circle clip).
 * The fixtures in tests/fixtures/wave-interference-legacy hold the OLD generator's output for its default and five
 * presets. This file proves (1) every converted preset draws nearly the same lines, (2) a v5 document with a
 * waveInterference layer opens as Topo and draws the same, (3) saved presets and old type names resolve to Topo.
 *
 * Tolerance (mm, symmetric nearest-point distance of 1 mm resamples): mean <= 0.5, p95 <= 1.5, length ratio 0.9-1.1.
 * Measured at the time of writing (mean / p95 / ratio): default 0.043/0.084/0.990, Moire Pair 0.085/0.244/1.005, Pond Drops 0.043/0.084/0.991, Ring Of Six 0.043/0.100/1.005, Standing Lattice 0.102/0.261/1.010, Triangle Grid 0.110/0.273/0.999.
 *
 * Moire Pair: the old generator trimmed it to 24 of its 30 contours (its own "too many points" notice, 150k point
 * budget); Topo draws all 30. The comparison therefore uses the first 24 Topo levels for that one preset.
 */
const fs = require('fs');
const path = require('path');
const { loadVecturaRuntime } = require('../helpers/load-vectura-runtime');
const { cloudDistance, pathsFromFlat } = require('../helpers/point-cloud-distance');

const dir = path.join(__dirname, '../fixtures/wave-interference-legacy');
const FIXTURES = fs.readdirSync(dir).filter((f) => f.endsWith('.json')).sort();
const PRESET_OF = (f) => (f.includes('default') ? 'topo-wave-interference' : `topo-${f.replace('waveinterference-', '').replace('.json', '')}`);
const OLD_LEVELS_DRAWN = { 'waveinterference-moire-pair.json': 24 };
const clone = (o) => JSON.parse(JSON.stringify(o));
const load = (f) => JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8'));

describe('Wave Interference -> Topo', () => {
  let runtime;
  let V;
  let savedOrientation;
  let savedTruncate;
  beforeAll(async () => {
    runtime = await loadVecturaRuntime();
    V = runtime.window.Vectura;
    // The fixtures were captured on a portrait A4 page, 20 mm margin, no truncate: engines below use it too (newEngine).
    savedOrientation = V.SETTINGS.paperOrientation;
    V.SETTINGS.paperOrientation = 'portrait';
    savedTruncate = V.SETTINGS.truncate;
    V.SETTINGS.truncate = false; // the capture bounds have truncate: false (no inset to the margin)
  });
  afterAll(() => {
    V.SETTINGS.paperOrientation = savedOrientation;
    V.SETTINGS.truncate = savedTruncate;
    runtime.cleanup();
  });

  const newEngine = () => {
    const e = new V.VectorEngine();
    e.setProfile('a4');
    expect(e.currentProfile).toMatchObject({ width: 210, height: 297 });
    return e;
  };
  const compare = (fx, paths, f) => {
    const keep = OLD_LEVELS_DRAWN[f];
    const sel = keep ? paths.filter((q) => q.meta && q.meta.level < keep) : paths;
    return cloudDistance(pathsFromFlat(fx.paths, fx._capture.coordScale), sel);
  };
  const expectClose = (r) => {
    expect(r.mean).toBeLessThanOrEqual(0.5);
    expect(r.p95).toBeLessThanOrEqual(1.5);
    expect(r.lengthRatio).toBeGreaterThanOrEqual(0.9);
    expect(r.lengthRatio).toBeLessThanOrEqual(1.1);
  };
  // The app's engine: a new topo layer, the preset overlaid on its factory params, then the engine's own generate.
  const engineDraw = (engine, id) => {
    engine.generate(id);
    return engine.layers.find((l) => l.id === id).paths;
  };

  test('format version 6 stamps new documents; the old type name resolves to Topo', () => {
    expect(V.VECTURA_FORMAT_VERSION).toBe(9);
    expect(V.LEGACY_TYPE_MAP).toEqual({ waveInterference: 'topo', pendula: 'harmonograph', lissajous: 'harmonograph', noiseTorus: 'topoform' });
    const e = new V.VectorEngine();
    const id = e.addLayer('waveInterference');
    expect(e.layers.find((l) => l.id === id).type).toBe('topo');
  });

  test('the old algorithm and its preset directory are gone', () => {
    expect(V.AlgorithmRegistry.waveInterference).toBeUndefined();
    expect(V.ALGO_DEFAULTS.waveInterference).toBeUndefined();
    expect((V.PRESETS || []).filter((p) => p.preset_system === 'waveInterference')).toHaveLength(0);
  });

  test.each(FIXTURES)('converted preset for %s draws like the old generator', (f) => {
    const fx = load(f);
    const id = PRESET_OF(f);
    const preset = (V.PRESETS || []).find((p) => p.id === id && p.preset_system === 'topo');
    expect(preset).toBeTruthy();
    const e = newEngine();
    const lid = e.addLayer('topo');
    const layer = e.layers.find((l) => l.id === lid);
    Object.assign(layer.params, clone(preset.params));
    layer.params.preset = id;
    const r = compare(fx, engineDraw(e, lid), f);
    console.log(`[parity] ${id} mean=${r.mean.toFixed(3)} p95=${r.p95.toFixed(3)} ratio=${r.lengthRatio.toFixed(3)}`);
    expectClose(r);
  });

  const OLD_VERSIONS = [5, 6];
  test.each(FIXTURES.flatMap((f) => OLD_VERSIONS.map((v) => [f, v])))('a v%2$s document with a waveInterference layer (%1$s) opens as Topo and draws the same', (f, version) => {
    const fx = load(f);
    const e = newEngine();
    const state = {
      formatVersion: version,
      activeLayerId: 'w1',
      layers: [
        { id: 'g1', type: 'group', name: 'G', isGroup: true, effects: [], params: {}, children: [] },
        { id: 'w1', type: 'waveInterference', name: 'Wave Interference', isGroup: false, effects: [], parentId: 'g1', params: clone(fx.params) },
      ],
    };
    const frozen = clone(state);
    e.importState(state);
    expect(state).toEqual(frozen); // the payload is migrated in a copy
    const layer = e.layers.find((l) => l.id === 'w1');
    expect(layer.type).toBe('topo');
    expect(layer.params.noises.every((n) => n.type === 'pointWave')).toBe(true);
    expect(e.exportState().formatVersion).toBe(9);
    const r = compare(fx, engineDraw(e, 'w1'), f);
    expectClose(r);
  });

  test('a document that is already v8 is not touched', () => {
    const e = new V.VectorEngine();
    e.importState({ formatVersion: 8, activeLayerId: 'a', layers: [{ id: 'a', type: 'topo', name: 'T', isGroup: false, effects: [], params: { ...clone(V.ALGO_DEFAULTS.topo), levels: 7 } }] });
    expect(e.layers[0].type).toBe('topo');
    expect(e.layers[0].params.levels).toBe(7);
    expect(e.layers[0].params.noises[0].type).toBe('simplex');
  });

  describe('waveInterferenceToTopo', () => {
    const M = () => V.WaveInterferenceMigrations;
    test('maps the contour controls', () => {
      const t = M().waveInterferenceToTopo({ contourCount: 22, levelSpread: 70, levelOffset: -10, resolution: 140, contourSmoothing: 0, clipShape: 'circle', clipRadius: 60, seed: 9, curves: false });
      expect(t).toMatchObject({ levels: 22, levelSpread: 70, levelOffset: -10, resolution: 140, mappingMode: 'marching', clipShape: 'circle', clipRadius: 60, sensitivity: 1, thresholdOffset: 0, seed: 9, curves: false });
      expect(M().waveInterferenceToTopo({ contourSmoothing: 1 }).mappingMode).toBe('smooth');
      expect(M().waveInterferenceToTopo({ contourSmoothing: 3 }).mappingMode).toBe('bezier');
    });
    test('an empty params object is the old default look: 14 levels, 90 % spread, three sources', () => {
      const t = M().waveInterferenceToTopo({});
      expect([t.levels, t.levelSpread, t.mappingMode, t.resolution]).toEqual([14, 90, 'bezier', 160]);
      expect(t.noises).toHaveLength(1);
      expect(t.noises[0]).toMatchObject({ type: 'pointWave', blend: 'add', waveSourceCount: 3 });
      expect(t.noises[0].waveSources[2]).toEqual({ x: 50, y: 72, wavelength: 52, phase: 120, amplitude: 1 });
    });
    test('Add keeps every source in one layer with the arrangement keys', () => {
      const t = M().waveInterferenceToTopo({ sourceCount: 5, arrangement: 'ring', arrangeRadius: 40, arrangeRotation: 15, placementJitter: 3, waveform: 'saw', attenuation: 25, seed: 4, s2wavelength: 21 });
      expect(t.noises).toHaveLength(1);
      expect(t.noises[0]).toMatchObject({ waveSourceCount: 5, waveArrangement: 'ring', waveArrangeRadius: 40, waveArrangeRotation: 15, waveJitter: 3, waveform: 'saw', waveAttenuation: 25, seed: 4 });
      expect(t.noises[0].waveSources[1].wavelength).toBe(21);
    });
    test('Multiply becomes one multiply layer per source, with ring positions resolved to percent', () => {
      const t = M().waveInterferenceToTopo({ sourceCount: 4, combine: 'multiply', arrangement: 'ring', arrangeRadius: 60 }, { width: 210, height: 297, m: 20, dW: 170, dH: 257 });
      expect(t.noises).toHaveLength(4);
      t.noises.forEach((n) => expect(n).toMatchObject({ type: 'pointWave', blend: 'multiply', waveSourceCount: 1, waveArrangement: 'manual', waveJitter: 0, waveArrangeRotation: 0 }));
      // ring: first source at the top of the circle (angle -90 deg): x = centre (50 %), y = 50 % - R / dH
      const R = 0.6 * (170 / 2);
      expect(t.noises[0].waveSources[0].x).toBeCloseTo(50, 6);
      expect(t.noises[0].waveSources[0].y).toBeCloseTo(50 - (R / 257) * 100, 6);
    });
    test('group children are migrated and non-wave layers are left alone', () => {
      const layers = [{ type: 'group', children: [{ type: 'waveInterference', name: 'Wave Interference', params: { contourCount: 9, preset: 'waveinterference-pond-drops' } }, { type: 'wavetable', params: { lines: 5 } }] }];
      V.WaveInterferenceMigrations.migrateLegacyLayers(layers);
      const [wi, wt] = layers[0].children;
      expect(wi.type).toBe('topo');
      expect(wi.name).toBe('Topo');
      expect(wi.params.levels).toBe(9);
      expect(wi.params.preset).toBe('topo-pond-drops');
      expect(wt).toEqual({ type: 'wavetable', params: { lines: 5 } });
    });
  });

  describe('saved presets', () => {
    test('a stored waveInterference entry migrates to a Topo entry once', () => {
      const entry = { id: 'u-1', params: { contourCount: 20, sourceCount: 2 } };
      V.NoiseRack.migrateLegacyPresetEntry(entry, 'waveInterference');
      expect(entry.formatVersion).toBe(8);
      expect(entry.params.levels).toBe(20);
      expect(entry.params.noises[0].type).toBe('pointWave');
      const again = clone(entry);
      V.NoiseRack.migrateLegacyPresetEntry(again, 'waveInterference');
      expect(again).toEqual(entry);
    });
    test('saved user presets of the old system move to the Topo list', () => {
      const mem = {};
      const store = { getItem: (k) => (k in mem ? mem[k] : null), setItem: (k, v) => { mem[k] = String(v); }, removeItem: (k) => { delete mem[k]; } };
      store.setItem('vectura.user_presets.waveInterference', JSON.stringify([{ id: 'waveinterference-mine', name: 'Mine', params: { contourCount: 11 } }]));
      store.setItem('vectura.user_presets.topo', JSON.stringify([{ id: 'topo-x', name: 'X', params: {} }]));
      expect(V.WaveInterferenceMigrations.migrateStoredUserPresets(store)).toBe(1);
      expect(store.getItem('vectura.user_presets.waveInterference')).toBeNull();
      const topo = JSON.parse(store.getItem('vectura.user_presets.topo'));
      expect(topo.map((p) => p.id)).toEqual(['topo-x', 'topo-mine']);
      expect(topo[1].params.levels).toBe(11);
      expect(V.WaveInterferenceMigrations.migrateStoredUserPresets(store)).toBe(0);
    });
  });
});
