/*
 * Pendula + Lissajous -> Harmonograph: the converted presets and the migrated old documents draw what
 * the retired layers drew. The fixtures in tests/fixtures/harmonograph-merge/ hold the OLD geometry on
 * the default A4 document (captured by scripts/capture-harmonograph-merge-fixtures.js before the old
 * algorithms were retired).
 *
 * Metric: symmetric nearest-distance (every point of A to the nearest SEGMENT of B, both ways).
 * Bound: Hausdorff <= 1.0 mm, mean <= 0.2 mm.
 */
const fs = require('fs');
const path = require('path');
const { loadVecturaRuntime } = require('../helpers/load-vectura-runtime');
const { clone, applyPresetHeadless, layerPaths, symmetricDistance, PRESET_TABLE } = require('../helpers/harmonograph-merge');

const FIX = path.resolve(__dirname, '../fixtures/harmonograph-merge');
const readFixture = (id) => JSON.parse(fs.readFileSync(path.join(FIX, `${id}.json`), 'utf8'));
const fixturePaths = (fx) => fx.paths.map((p) => p.map(([x, y]) => ({ x, y })));

const MAX_MM = 1.0;
const MEAN_MM = 0.2;

describe('Harmonograph merge parity', () => {
  let runtime;
  let V;

  beforeAll(async () => {
    runtime = await loadVecturaRuntime();
    V = runtime.window.Vectura;
  });

  afterAll(() => {
    runtime.cleanup();
  });

  const report = (id, d) => `${id}: mean ${d.mean.toFixed(4)} mm, max ${d.max.toFixed(4)} mm (AB ${d.meanAB.toFixed(4)}/${d.maxAB.toFixed(4)}, BA ${d.meanBA.toFixed(4)}/${d.maxBA.toFixed(4)})`;
  const expectWithin = (id, d) => {
    const msg = report(id, d);
    if (process.env.HARMONOGRAPH_PARITY_REPORT) console.log(msg);
    expect(d.max, msg).toBeLessThanOrEqual(MAX_MM);
    expect(d.mean, msg).toBeLessThanOrEqual(MEAN_MM);
  };

  const newLayerPaths = (presetId) => {
    const engine = new V.VectorEngine();
    engine.layers = [];
    const id = engine.addLayer('harmonograph');
    const layer = engine.getLayerById(id);
    applyPresetHeadless(runtime.window, layer, presetId);
    engine.generate(id);
    return layerPaths(layer);
  };

  describe.each(PRESET_TABLE)('preset %s -> %s', (oldId, newId) => {
    const fx = readFixture(oldId);

    test('the new preset exists in the bundle', () => {
      const hit = V.PRESETS.find((p) => p.id === newId);
      expect(hit && hit.preset_system).toBe('harmonograph');
    });

    test('a new Harmonograph layer with the preset matches the old figure', () => {
      const paths = newLayerPaths(newId);
      expect(paths.length).toBeGreaterThan(0);
      expectWithin(newId, symmetricDistance(paths, fixturePaths(fx)));
    });

    test('an OLD v5 document holding the old layer migrates to the same figure', () => {
      const engine = new V.VectorEngine();
      engine.layers = [];
      engine.importState({
        formatVersion: 5,
        activeLayerId: 'old1',
        layers: [{ id: 'old1', type: fx.layerType, name: 'Old', params: { ...clone(fx.params), seed: 1 }, paramStates: {}, effects: [] }],
      });
      const layer = engine.getLayerById('old1');
      expect(layer.type).toBe('harmonograph');
      engine.generate('old1');
      expectWithin(`${oldId} (v5 doc)`, symmetricDistance(layerPaths(layer), fixturePaths(fx)));
    });
  });

  test('pendula conversions are exact: same params, same geometry as the fixture params through harmonograph', () => {
    PRESET_TABLE.filter(([oldId]) => oldId.startsWith('pendula-')).forEach(([oldId, newId]) => {
      const fx = readFixture(oldId);
      const fromPreset = newLayerPaths(newId);
      const gen = V.Algorithms.harmonograph.generate(
        { ...clone(fx.params), seed: 1 }, new V.SeededRNG(1), new V.SimpleNoise(1), { width: 279.4, height: 215.9 },
      ).map((p) => p.map((pt) => ({ x: pt.x, y: pt.y })));
      expect(fromPreset.length).toBe(gen.length);
      fromPreset.forEach((p, i) => {
        expect(p.length).toBe(gen[i].length);
        p.forEach((pt, j) => {
          expect(Math.abs(pt.x - gen[i][j].x)).toBeLessThan(1e-9);
          expect(Math.abs(pt.y - gen[i][j].y)).toBeLessThan(1e-9);
        });
      });
    });
  });

  test('the Lissajous parametric shape places a Harmonograph that matches the old shape', () => {
    const fx = readFixture('shape-lissajous');
    const shape = V.PARAMETRIC_SHAPES.find((s) => s.id === 'lissajous');
    const engine = new V.VectorEngine();
    engine.layers = [];
    let id;
    V.UI.ShapeFlyout.withSeededDefaults(shape, () => { id = engine.addLayer(shape.algo); });
    engine.generate(id);
    expectWithin('shape-lissajous', symmetricDistance(layerPaths(engine.getLayerById(id)), fixturePaths(fx)));
  });

  test('the old Lissajous parametric-shape layer in a v5 document migrates to the same figure', () => {
    const fx = readFixture('shape-lissajous');
    const engine = new V.VectorEngine();
    engine.layers = [];
    engine.importState({
      formatVersion: 5,
      activeLayerId: 's1',
      layers: [{ id: 's1', type: 'lissajous', name: 'Shape', params: { ...clone(fx.params), seed: 1 }, paramStates: {}, effects: [] }],
    });
    engine.generate('s1');
    expectWithin('shape-lissajous (v5 doc)', symmetricDistance(layerPaths(engine.getLayerById('s1')), fixturePaths(fx)));
  });
});
