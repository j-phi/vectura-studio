/*
 * The legacy Wave Interference fixtures (tests/fixtures/wave-interference-legacy) are the parity
 * target for the Wave Interference -> Topo merge. This proves they are a faithful capture: the
 * CURRENT waveInterference generator must reproduce them (distance ~ 0). Delete with the algorithm.
 */
const fs = require('fs');
const path = require('path');
const { loadVecturaRuntime } = require('../helpers/load-vectura-runtime');
const { cloudDistance, pathsFromFlat } = require('../helpers/point-cloud-distance');

const dir = path.join(__dirname, '../fixtures/wave-interference-legacy');
const files = fs.existsSync(dir) ? fs.readdirSync(dir).filter((f) => f.endsWith('.json')).sort() : [];

describe('legacy Wave Interference fixtures', () => {
  let runtime;
  let V;
  beforeAll(async () => {
    runtime = await loadVecturaRuntime();
    V = runtime.window.Vectura;
  });
  afterAll(() => runtime.cleanup());

  test('default plus the five shipped presets are captured, each within 250 KB', () => {
    expect(files).toHaveLength(6);
    expect(files).toContain('waveinterference-default.json');
    files.forEach((f) => expect(fs.statSync(path.join(dir, f)).size).toBeLessThanOrEqual(250 * 1024));
  });

  test.each(files)('%s matches the current generator', (f) => {
    const fx = JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8'));
    expect(fx._capture.bounds).toEqual({ width: 210, height: 297, m: 20, dW: 170, dH: 257, truncate: false });
    expect(fx._capture.spacingMm).toBeGreaterThan(0);
    const live = V.AlgorithmRegistry.waveInterference.generate(
      fx.params, new V.SeededRNG(2), new V.SimpleNoise(2), fx._capture.bounds,
    );
    const r = cloudDistance(pathsFromFlat(fx.paths, fx._capture.coordScale), live);
    // Fixtures are simplified (RDP, tolerance recorded in _capture), so ~0 not exactly 0.
    expect(r.mean).toBeLessThan(0.15);
    expect(r.p95).toBeLessThan(0.4);
    expect(r.lengthRatio).toBeGreaterThan(0.98);
    expect(r.lengthRatio).toBeLessThan(1.02);
  });
});
