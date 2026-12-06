/*
 * Noise Rack type `pointWave`: the old Wave Interference field (add combine) as a rack layer.
 * Parity witness: AlgorithmRegistry.waveInterference.sampleField, which is the old field.
 */
const { loadVecturaRuntime } = require('../helpers/load-vectura-runtime');

describe('pointWave rack type', () => {
  let runtime;
  let V;
  const bounds = { width: 210, height: 297, m: 20, dW: 170, dH: 257, truncate: false };

  beforeAll(async () => {
    runtime = await loadVecturaRuntime();
    V = runtime.window.Vectura;
  });
  afterAll(() => runtime.cleanup());

  const wi = (extra = {}) => ({ ...V.ALGO_DEFAULTS.waveInterference, ...extra });
  const points = [];
  for (let i = 0; i < 25; i++) points.push([5 + ((i * 37) % 200), 3 + ((i * 91) % 290)]);

  // Translate WI params to the equivalent pointWave layer.
  const layerFor = (p) => {
    const n = p.sourceCount;
    const waveSources = [];
    for (let i = 1; i <= n; i++) {
      waveSources.push({
        x: p[`s${i}x`], y: p[`s${i}y`], wavelength: p[`s${i}wavelength`],
        phase: p[`s${i}phase`], amplitude: p[`s${i}amplitude`],
      });
    }
    return {
      type: 'pointWave', waveSourceCount: n, waveSources,
      waveArrangement: p.arrangement || 'manual', waveArrangeRadius: p.arrangeRadius ?? 60,
      waveArrangeRotation: p.arrangeRotation ?? 0, waveJitter: p.placementJitter ?? 0,
      waveform: p.waveform || 'sine', waveAttenuation: p.attenuation ?? 0, seed: p.seed ?? 0,
    };
  };
  const rackAt = (layer, x, y, extraMeta = {}) => {
    const rack = V.NoiseRack.createEvaluator({ noise: new V.SimpleNoise(1), seed: layer.seed ?? 0, bounds });
    return rack.sampleScalar(0.3, 0.7, layer, { worldX: x, worldY: y, ...extraMeta });
  };
  const expectParity = (p) => {
    const layer = layerFor(p);
    const rack = V.NoiseRack.createEvaluator({ noise: new V.SimpleNoise(1), seed: layer.seed, bounds });
    points.forEach(([x, y]) => {
      const want = V.AlgorithmRegistry.waveInterference.sampleField(p, bounds, x, y);
      const got = rack.sampleScalar(9.1, -4.2, layer, { worldX: x, worldY: y });
      expect(Math.abs(got - want)).toBeLessThan(1e-9);
    });
  };

  test('defaults match the old field', () => expectParity(wi()));

  test.each(['ring', 'line', 'grid', 'random'])('arrangement %s (with rotation) matches', (arrangement) => {
    expectParity(wi({ arrangement, sourceCount: 5, arrangeRotation: 20, arrangeRadius: 70, seed: 7 }));
  });

  test('random arrangement with jitter matches', () => {
    expectParity(wi({ arrangement: 'random', sourceCount: 6, placementJitter: 12, seed: 11 }));
    expectParity(wi({ arrangement: 'ring', sourceCount: 4, placementJitter: 20, seed: 3 }));
  });

  test.each(['sine', 'triangle', 'square', 'saw'])('waveform %s with attenuation matches', (waveform) => {
    expectParity(wi({ waveform, attenuation: 35 }));
  });

  test('two single-source layers with blend multiply equal the old multiply combine', () => {
    const p = wi({ sourceCount: 2, combine: 'multiply', waveform: 'triangle', attenuation: 10 });
    const evalr = V.NoiseRack.createEvaluator({ noise: new V.SimpleNoise(1), seed: 0, bounds });
    const base = layerFor(p);
    const single = (i) => ({ ...base, waveSourceCount: 1, waveSources: [base.waveSources[i]] });
    const layers = [{ ...single(0), amplitude: 1, blend: 'add' }, { ...single(1), amplitude: 1, blend: 'multiply' }];
    points.forEach(([x, y]) => {
      const want = V.AlgorithmRegistry.waveInterference.sampleField(p, bounds, x, y);
      const a = evalr.sampleScalar(0, 0, layers[0], { worldX: x, worldY: y });
      const b = evalr.sampleScalar(0, 0, layers[1], { worldX: x, worldY: y });
      expect(Math.abs(V.NoiseRack.combineBlend({ combined: a, value: b, blend: 'multiply' }) - want)).toBeLessThan(1e-9);
    });
  });

  test('ignores noise-space coordinates, zoom, frequency, angle, shift and octaves', () => {
    const layer = layerFor(wi());
    const base = rackAt(layer, 80, 120);
    const busy = { ...layer, zoom: 9, freq: 3, angle: 40, shiftX: 5, shiftY: 7, octaves: 4, patternScale: 3, warpStrength: 2 };
    expect(rackAt(busy, 80, 120)).toBe(base);
  });

  test('bounds come from meta.bounds first, then the evaluator option', () => {
    const layer = { type: 'pointWave', waveSourceCount: 1, waveSources: [{ x: 50, y: 50, wavelength: 40, phase: 0, amplitude: 1 }] };
    const rack = V.NoiseRack.createEvaluator({ noise: new V.SimpleNoise(1), bounds });
    const big = { m: 0, width: 400, height: 400, dW: 400, dH: 400 };
    const atCentreOfBig = rack.sampleScalar(0, 0, { ...layer }, { worldX: 200, worldY: 200, bounds: big });
    expect(atCentreOfBig).toBeCloseTo(1, 9);
    const atCentreOfOpt = rack.sampleScalar(0, 0, { ...layer }, { worldX: 20 + 85, worldY: 20 + 128.5 });
    expect(atCentreOfOpt).toBeCloseTo(1, 9);
  });
});
