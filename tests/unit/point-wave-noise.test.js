/*
 * Noise Rack type `pointWave`: the old Wave Interference field (add combine) as a rack layer.
 * Parity witness: `refField` below, a self-contained copy of the removed generator's field and source
 * placement (the generator was deleted when Wave Interference merged into Topo).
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

  const TAU = Math.PI * 2;
  const TABLE = [
    [28, 32, 38, 0], [72, 38, 44, 60], [50, 72, 52, 120], [17, 44, 33, 188], [79, 32, 40, 235], [41, 83, 47, 282],
    [34, 20, 54, 329], [82, 62, 36, 16], [19, 63, 43, 63], [64, 19, 50, 110], [60, 82, 32, 157], [21, 33, 39, 204],
  ];
  const wi = (extra = {}) => {
    const p = {
      sourceCount: 3, combine: 'add', waveform: 'sine', attenuation: 0, arrangement: 'manual',
      arrangeRadius: 60, arrangeRotation: 0, placementJitter: 0, seed: 0,
    };
    TABLE.forEach(([x, y, wl, ph], i) => {
      p[`s${i + 1}x`] = x; p[`s${i + 1}y`] = y; p[`s${i + 1}wavelength`] = wl; p[`s${i + 1}phase`] = ph; p[`s${i + 1}amplitude`] = 1;
    });
    return { ...p, ...extra };
  };
  const wrap = (x) => ((x % TAU) + TAU) % TAU;
  const FORMS = {
    sine: Math.cos,
    triangle: (x) => (2 / Math.PI) * Math.abs(wrap(x) - Math.PI) - 1,
    square: (x) => Math.tanh(4 * Math.cos(x)),
    saw: (x) => 1 - wrap(x) / Math.PI,
  };
  // The removed generator's field at page point (x, y): placement (arrangement, rotation, seeded jitter) then the sum.
  const refField = (p, b, x, y) => {
    const { m, dW, dH } = b;
    const ccx = m + dW / 2;
    const ccy = m + dH / 2;
    const n = p.sourceCount;
    const minDim = Math.min(dW, dH);
    const R = (p.arrangeRadius / 100) * (minDim / 2);
    const rng = new V.SeededRNG(Math.round(p.seed) + 313);
    let src = [];
    for (let i = 1; i <= n; i++) {
      const k = i - 1;
      let px = m + (dW * p[`s${i}x`]) / 100;
      let py = m + (dH * p[`s${i}y`]) / 100;
      if (p.arrangement === 'ring') {
        const a = -Math.PI / 2 + (k / n) * TAU; px = ccx + Math.cos(a) * R; py = ccy + Math.sin(a) * R;
      } else if (p.arrangement === 'line') {
        px = ccx + (n > 1 ? -R + (2 * R * k) / (n - 1) : 0); py = ccy;
      } else if (p.arrangement === 'grid') {
        const cols = Math.ceil(Math.sqrt(n)); const rows = Math.ceil(n / cols);
        px = ccx + (cols > 1 ? -R + (2 * R * (k % cols)) / (cols - 1) : 0);
        py = ccy + (rows > 1 ? -R + (2 * R * Math.floor(k / cols)) / (rows - 1) : 0);
      } else if (p.arrangement === 'random') {
        px = m + dW * rng.nextFloat(); py = m + dH * rng.nextFloat();
      }
      src.push({ px, py, wl: p[`s${i}wavelength`], ph: (p[`s${i}phase`] * Math.PI) / 180, amp: p[`s${i}amplitude`] });
    }
    const rot = (p.arrangeRotation * Math.PI) / 180;
    if (rot !== 0) {
      src = src.map((s) => {
        const dx = s.px - ccx; const dy = s.py - ccy;
        return { ...s, px: ccx + dx * Math.cos(rot) - dy * Math.sin(rot), py: ccy + dx * Math.sin(rot) + dy * Math.cos(rot) };
      });
    }
    const jitter = (p.placementJitter / 100) * minDim;
    if (jitter > 0) {
      const jr = new V.SeededRNG(Math.round(p.seed) + 517);
      src = src.map((s) => {
        const a = jr.nextFloat() * TAU; const d = jitter * Math.sqrt(jr.nextFloat());
        return { ...s, px: s.px + Math.cos(a) * d, py: s.py + Math.sin(a) * d };
      });
    }
    const wave = FORMS[p.waveform] || FORMS.sine;
    const att = p.attenuation / 100;
    const k = att > 0 ? (att * 4) / Math.max(1, Math.hypot(dW, dH)) : 0;
    let v = p.combine === 'multiply' ? 1 : 0;
    src.forEach((s) => {
      const d = Math.hypot(x - s.px, y - s.py);
      let term = s.amp * wave((TAU * d) / s.wl + s.ph);
      if (k > 0) term *= Math.exp(-k * d);
      if (p.combine === 'multiply') v *= term; else v += term;
    });
    return v;
  };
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
      const want = refField(p, bounds, x, y);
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
      const want = refField(p, bounds, x, y);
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
