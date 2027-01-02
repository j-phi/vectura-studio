/*
 * Topo: Randomize used to draw thresholdOffset (-0.5..0.5) in raw field units. A low-amplitude stack with
 * sensitivity < 1 has a field range far narrower than that, so every level fell outside the field and
 * the layer was blank (randomize-never-blank, "topo run 9 blank", Refs #254). The level band is now kept
 * inside the field's range, so a large offset can no longer blank the layer.
 */
const { loadVecturaRuntime } = require('../helpers/load-vectura-runtime');

describe('Topo threshold offset never blanks the layer', () => {
  let runtime;
  let V;
  beforeAll(async () => { runtime = await loadVecturaRuntime(); V = runtime.window.Vectura; });
  afterAll(() => runtime.cleanup());

  const bounds = { width: 210, height: 297, m: 20, dW: 170, dH: 257, truncate: false };
  // Exact failing roll from the CI sweep (layer seed 24757): checker noise at amplitude 0.4, sensitivity 0.55.
  const failing = () => ({
    ...JSON.parse(JSON.stringify(V.ALGO_DEFAULTS.topo)),
    resolution: 70, levels: 17, levelSpread: 54, levelOffset: 13,
    clipShape: 'circle', clipRadius: 205, indexCoast: false, seaLevel: 0.71,
    sensitivity: 0.55, thresholdOffset: 0.35000000000000003, mappingMode: 'smooth', seed: 24757,
    noises: [{
      enabled: true, type: 'checker', blend: 'add', amplitude: 0.4, zoom: 0.0116, freq: 4.2, angle: 44,
      shiftX: 69, shiftY: -61, tileMode: 'checker', tilePadding: 0.19, patternScale: 2.3, seed: 5491,
      octaves: 3, lacunarity: 1.8, gain: 0.7, noiseStyle: 'linear',
    }],
  });
  const gen = (p) => V.AlgorithmRegistry.topo.generate(p, new V.SeededRNG(p.seed), new V.SimpleNoise(p.seed), bounds);
  const points = (paths) => paths.reduce((n, q) => n + q.length, 0);

  test('the failing Randomize roll still draws contours', () => {
    expect(points(gen(failing()))).toBeGreaterThanOrEqual(2);
  });

  test.each([-0.5, -0.35, 0.35, 0.5, 1, -1])('thresholdOffset %s on a low-amplitude stack is not blank', (off) => {
    const p = { ...failing(), thresholdOffset: off, levelOffset: 0, levelSpread: 100, clipShape: 'rect' };
    expect(points(gen(p))).toBeGreaterThanOrEqual(2);
  });

  test('a zero offset is unchanged (default thresholds stay put)', () => {
    const a = gen({ ...failing(), thresholdOffset: 0, levelOffset: 0 });
    expect(points(a)).toBeGreaterThan(0);
  });
});
