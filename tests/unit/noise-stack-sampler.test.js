/**
 * NoiseRack.createStackSampler / sampleStack: the shared per-layer stack loop
 * (consolidation study 5.6). It must reproduce the loop every consumer used to
 * hand-copy: drop disabled layers, sample, scale by amplitude, blend.
 */
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const loadNoiseRack = () => {
  const filePath = path.resolve(__dirname, '../../src/core/noise-rack.js');
  const context = {
    window: { Vectura: { AlgorithmUtils: {
      clamp: (v, lo, hi) => Math.min(hi, Math.max(lo, v)),
      clamp01: (v) => Math.max(0, Math.min(1, v)),
      lerp: (a, b, t) => a + (b - a) * t,
      frac: (v) => v - Math.floor(v),
      applyPad: (t) => t,
    } } } },
    Math,
  };
  vm.createContext(context);
  vm.runInContext(fs.readFileSync(filePath, 'utf8'), context, { filename: filePath });
  return context.window.Vectura.NoiseRack;
};

const noise = {
  noise2D(x, y) {
    const n = Math.sin(x * 12.9898 + y * 78.233) * 43758.5453;
    return (n - Math.floor(n)) * 2 - 1;
  },
};

const STACK = [
  { type: 'simplex', blend: 'add', amplitude: 1.2, zoom: 0.02, angle: 30, shiftX: 12 },
  { type: 'ridged', blend: 'multiply', amplitude: 0.7, zoom: 0.015, angle: -45, octaves: 3 },
  { enabled: false, type: 'billow', blend: 'add', amplitude: 5 },
  { type: 'cellular', blend: 'hatch-dark', amplitude: 0.8, zoom: 0.03 },
  { type: 'value', blend: 'min', amplitude: 0.4, zoom: 0.04 },
];

// The loop as consumers hand-copied it before the refactor.
const handLoop = (NR, rack, layers, x, y, base) => {
  const live = layers.filter((l) => l.enabled !== false);
  const maxAmp = live.reduce((s, l) => s + Math.abs(l.amplitude ?? 0), 0) || 1;
  let combined = base;
  live.forEach((l) => {
    const value = rack.sampleScalar(x, y, l, { worldX: x, worldY: y }) * (l.amplitude ?? 1);
    combined = NR.combineBlend({ combined, value, blend: l.blend || 'add', maxAmplitude: maxAmp });
  });
  return combined;
};

describe('NoiseRack.createStackSampler', () => {
  const NR = loadNoiseRack();
  const rack = NR.createEvaluator({ noise, seed: 3 });

  test('matches the hand-copied loop bit for bit, with and without a base value', () => {
    const sample = NR.createStackSampler({ layers: STACK, rack });
    expect(sample.count).toBe(4);
    for (let i = 0; i < 40; i += 1) {
      const x = i * 7.3 - 90;
      const y = i * -3.1 + 40;
      expect(sample(x, y)).toBe(handLoop(NR, rack, STACK, x, y));
      expect(sample(x, y, undefined, 0.25)).toBe(handLoop(NR, rack, STACK, x, y, 0.25));
    }
  });

  test('the first layer blend is a no-op; a base value makes it blend', () => {
    const one = [{ type: 'simplex', blend: 'multiply', amplitude: 2, zoom: 0.05 }];
    const sample = NR.createStackSampler({ layers: one, rack });
    const raw = rack.sampleScalar(10, 20, one[0], { worldX: 10, worldY: 20 }) * 2;
    expect(sample(10, 20)).toBe(raw);
    expect(sample(10, 20, undefined, 0.5)).toBe(0.5 * raw);
  });

  test('an empty or all-disabled stack returns the base value', () => {
    expect(NR.createStackSampler({ layers: [], rack })(1, 2)).toBeUndefined();
    expect(NR.createStackSampler({ layers: [{ enabled: false, amplitude: 1 }], rack })(1, 2, undefined, 0.3)).toBe(0.3);
  });

  test('project, amplitude and maxAmplitude hooks replace the defaults; ctx reaches the projection', () => {
    const seen = [];
    const sample = NR.createStackSampler({
      layers: [{ k: 2, blend: 'add' }, { k: 3, blend: 'hatch-light', amplitude: 9 }],
      rack,
      project: (layer, r, index) => (x, y, ctx) => { seen.push([index, ctx]); return layer.k * x + y; },
      amplitude: (layer) => layer.k,
      maxAmplitude: 4,
    });
    const ctx = { t: 0.5 };
    const a = 2 * (2 * 1 + 1);
    const b = 3 * (3 * 1 + 1);
    expect(sample(1, 1, ctx)).toBe(NR.combineBlend({ combined: a, value: b, blend: 'hatch-light', maxAmplitude: 4 }));
    expect(seen).toEqual([[0, ctx], [1, ctx]]);
  });

  test('sampleStack is the one-shot form', () => {
    const live = STACK.filter((l) => l.enabled !== false);
    expect(NR.sampleStack(STACK, 33, -12, { rack })).toBe(handLoop(NR, rack, STACK, 33, -12));
    expect(NR.sampleStack(STACK, 33, -12, { noise, seed: 3 })).toBe(handLoop(NR, rack, STACK, 33, -12));
    expect(NR.sampleStack(STACK, 33, -12, { rack, base: 1 })).toBe(handLoop(NR, rack, STACK, 33, -12, 1));
    expect(NR.stackMaxAmplitude(live)).toBeCloseTo(3.1, 12);
  });
});
