/**
 * noise-rack-3d: 3D simplex noise, the 3D rack evaluator and the 3D stack sampler.
 */
const { loadVecturaRuntime } = require('../helpers/load-vectura-runtime');

describe('noise-rack-3d', () => {
  let runtime;
  let V;
  const makeNoise = (seed) => new V.SimpleNoise(seed);

  beforeAll(async () => {
    runtime = await loadVecturaRuntime();
    V = runtime.window.Vectura;
  });
  afterAll(() => runtime.cleanup());

  describe('SimpleNoise.noise3D', () => {
    it('is installed on the prototype', () => {
      expect(typeof V.SimpleNoise.prototype.noise3D).toBe('function');
    });

    it('is deterministic per seed and differs between seeds', () => {
      const a = makeNoise(7);
      const b = makeNoise(7);
      const c = makeNoise(8);
      let diff = 0;
      for (let i = 0; i < 50; i++) {
        const x = i * 0.37; const y = i * 0.21 - 3; const z = i * 0.13 + 1;
        expect(a.noise3D(x, y, z)).toBe(b.noise3D(x, y, z));
        if (a.noise3D(x, y, z) !== c.noise3D(x, y, z)) diff++;
      }
      expect(diff).toBeGreaterThan(40);
    });

    it('stays within [-1, 1], uses the full range and is continuous', () => {
      const n = makeNoise(3);
      let lo = Infinity; let hi = -Infinity;
      for (let i = 0; i < 4000; i++) {
        const x = (i % 20) * 0.31; const y = Math.floor(i / 20) * 0.27; const z = i * 0.011;
        const v = n.noise3D(x, y, z);
        expect(Number.isFinite(v)).toBe(true);
        lo = Math.min(lo, v); hi = Math.max(hi, v);
        expect(Math.abs(v - n.noise3D(x + 1e-4, y, z))).toBeLessThan(0.01);
      }
      expect(lo).toBeGreaterThanOrEqual(-1);
      expect(hi).toBeLessThanOrEqual(1);
      expect(hi - lo).toBeGreaterThan(1.2);
    });
  });

  describe('createEvaluator3', () => {
    const layer = (over = {}) => ({ ...V.NoiseRack.baseLayerShape(), zoom: 0.1, ...over });

    it('exposes sampleScalar3', () => {
      const ev = V.NoiseRack.createEvaluator3({ noise: makeNoise(1), seed: 1 });
      expect(typeof ev.sampleScalar3).toBe('function');
    });

    it('native 3D types vary along z and stay in [-1, 1]', () => {
      const ev = V.NoiseRack.createEvaluator3({ noise: makeNoise(1), seed: 1 });
      ['simplex', 'fbm', 'ridged', 'billow', 'turbulence', 'warp', 'domain', 'value', 'value-smooth', 'cellular', 'voronoi', 'crackle', 'perlin'].forEach((type) => {
        const l = layer({ type, octaves: type === 'fbm' ? 3 : 1 });
        const seen = new Set();
        for (let z = 0; z < 30; z++) {
          const val = ev.sampleScalar3(3.3, 4.1, z * 3.7, l, {});
          expect(Number.isFinite(val)).toBe(true);
          expect(Math.abs(val)).toBeLessThanOrEqual(1.0001);
          seen.add(val.toFixed(4));
        }
        expect(seen.size, type).toBeGreaterThan(3);
      });
      expect(V.NoiseRack.NATIVE_3D_TYPES).toContain('fbm');
    });

    it('is deterministic and seed dependent', () => {
      const l = layer({ type: 'fbm', octaves: 3 });
      const a = V.NoiseRack.createEvaluator3({ noise: makeNoise(4), seed: 4 });
      const b = V.NoiseRack.createEvaluator3({ noise: makeNoise(4), seed: 4 });
      const c = V.NoiseRack.createEvaluator3({ noise: makeNoise(5), seed: 5 });
      expect(a.sampleScalar3(1.2, 3.4, 5.6, l)).toBe(b.sampleScalar3(1.2, 3.4, 5.6, l));
      expect(a.sampleScalar3(1.2, 3.4, 5.6, l)).not.toBe(c.sampleScalar3(1.2, 3.4, 5.6, l));
    });

    it('2D-only types fall back to triplanar blending and respond to the normal', () => {
      const ev = V.NoiseRack.createEvaluator3({ noise: makeNoise(2), seed: 2 });
      const l = layer({ type: 'stripes', zoom: 0.05 });
      const ev2 = V.NoiseRack.createEvaluator({ noise: makeNoise(2), seed: 2 });
      const p = [2.5, 7.1, 11.9];
      const yz = ev2.sampleScalar(p[1], p[2], l, {});
      const xz = ev2.sampleScalar(p[0], p[2], l, {});
      const xy = ev2.sampleScalar(p[0], p[1], l, {});
      expect(ev.sampleScalar3(...p, l, { normal: { x: 1, y: 0, z: 0 } })).toBeCloseTo(yz, 9);
      expect(ev.sampleScalar3(...p, l, { normal: { x: 0, y: 1, z: 0 } })).toBeCloseTo(xz, 9);
      expect(ev.sampleScalar3(...p, l, { normal: { x: 0, y: 0, z: -1 } })).toBeCloseTo(xy, 9);
      expect(ev.sampleScalar3(...p, l, {})).toBeCloseTo((yz + xz + xy) / 3, 9);
      expect(V.NoiseRack.NATIVE_3D_TYPES).not.toContain('stripes');
    });
  });

  describe('sampleStack3 / createStackSampler3', () => {
    const opts = (seed = 1) => ({ noise: new V.SimpleNoise(seed), seed });

    it('empty stack uses one default layer at the given zoom and equals the sampler', () => {
      const o = { ...opts(), zoom: 0.05 };
      const direct = V.NoiseRack.sampleStack3([], 3, 4, 5, o);
      const base = { ...V.NoiseRack.baseLayerShape(), zoom: 0.05 };
      const ev = V.NoiseRack.createEvaluator3({ noise: o.noise, seed: 1 });
      expect(direct).toBeCloseTo(ev.sampleScalar3(3, 4, 5, base, {}), 9);
      const sampler = V.NoiseRack.createStackSampler3([], o);
      expect(sampler(3, 4, 5)).toBe(direct);
      expect(Math.abs(direct)).toBeLessThanOrEqual(1);
    });

    it('ignores disabled layers (treated as empty stack)', () => {
      const o = opts();
      const off = [{ type: 'ridged', enabled: false, amplitude: 3 }];
      expect(V.NoiseRack.sampleStack3(off, 1, 2, 3, o)).toBe(V.NoiseRack.sampleStack3([], 1, 2, 3, o));
    });

    it('normalizes by summed amplitude and clamps to [-1, 1]', () => {
      const o = opts();
      const L = (amp, blend) => ({ type: 'simplex', zoom: 0.1, amplitude: amp, blend });
      const single = V.NoiseRack.sampleStack3([L(2, 'add')], 3, 4, 5, o);
      const unit = V.NoiseRack.sampleStack3([L(1, 'add')], 3, 4, 5, o);
      expect(single).toBeCloseTo(unit, 9);
      for (let i = 0; i < 40; i++) {
        const val = V.NoiseRack.sampleStack3([L(2, 'add'), L(1, 'multiply'), L(1, 'subtract')], i, i * 0.5, 2, o);
        expect(Math.abs(val)).toBeLessThanOrEqual(1);
      }
    });

    it('combines layers with the rack blend modes', () => {
      const o = opts();
      const a = { type: 'simplex', zoom: 0.1, amplitude: 1, blend: 'add' };
      const b = { type: 'ridged', zoom: 0.07, amplitude: 1, blend: 'subtract' };
      const only = V.NoiseRack.sampleStack3([a], 3, 4, 5, o);
      const both = V.NoiseRack.sampleStack3([a, b], 3, 4, 5, o);
      expect(both).not.toBe(only);
      const mx = V.NoiseRack.sampleStack3([a, { ...b, blend: 'max' }], 3, 4, 5, o);
      expect(mx).toBeGreaterThanOrEqual(only - 1e-9);
    });
  });
});
