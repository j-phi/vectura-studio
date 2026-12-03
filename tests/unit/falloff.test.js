const { loadVecturaRuntime } = require('../helpers/load-vectura-runtime');

describe('Vectura.Falloff', () => {
  let runtime;
  let F;
  beforeAll(async () => {
    runtime = await loadVecturaRuntime();
    F = runtime.window.Vectura.Falloff;
  });
  afterAll(() => runtime.cleanup());

  const bbox = { minX: 0, minY: 0, w: 100, h: 50 };
  const ctx = { bbox, anchor: { x: 50, y: 25 }, R: 50 };

  describe('edgeWeight / verticalWeight', () => {
    test('both: dampened zone is half the threshold at each edge', () => {
      const o = { side: 'both', amount: 1, threshold: 0.4, feather: 0 };
      expect(F.edgeWeight(0, o)).toBe(0);
      expect(F.edgeWeight(0.2, o)).toBe(0);
      expect(F.edgeWeight(0.21, o)).toBe(1);
      expect(F.edgeWeight(1, o)).toBe(0);
      expect(F.edgeWeight(0.5, o)).toBe(1);
    });
    test('left and right only dampen their own side', () => {
      const l = { side: 'left', amount: 0.5, threshold: 0.3, feather: 0 };
      const r = { side: 'right', amount: 0.5, threshold: 0.3, feather: 0 };
      expect(F.edgeWeight(0.1, l)).toBe(0.5);
      expect(F.edgeWeight(0.9, l)).toBe(1);
      expect(F.edgeWeight(0.9, r)).toBe(0.5);
      expect(F.edgeWeight(0.1, r)).toBe(1);
    });
    test('feather ramps linearly from 1-amount to 1', () => {
      const o = { side: 'left', amount: 1, threshold: 0.2, feather: 0.4 };
      expect(F.edgeWeight(0.2, o)).toBe(0);
      expect(F.edgeWeight(0.4, o)).toBeCloseTo(0.5, 10);
      expect(F.edgeWeight(0.7, o)).toBe(1);
    });
    test('zero amount or zero threshold is identity', () => {
      expect(F.edgeWeight(0.01, { side: 'both', amount: 0, threshold: 0.5, feather: 0.5 })).toBe(1);
      expect(F.edgeWeight(0.01, { side: 'both', amount: 1, threshold: 0, feather: 0.5 })).toBe(1);
    });
    test('vertical maps top/bottom like left/right', () => {
      const t = { side: 'top', amount: 1, threshold: 0.3, feather: 0 };
      expect(F.verticalWeight(0.1, t)).toBe(0);
      expect(F.verticalWeight(0.9, t)).toBe(1);
      expect(F.verticalWeight(0.9, { ...t, side: 'bottom' })).toBe(0);
    });
    test('invert flips attenuation: 1 - amount*(1-a)', () => {
      const o = { side: 'left', amount: 0.5, threshold: 0.3, feather: 0.2 };
      const plain = F.edgeWeight(0.35, o);
      const inv = F.edgeWeight(0.35, { ...o, invert: true });
      const a = (1 - plain) / 0.5;
      expect(inv).toBeCloseTo(1 - 0.5 * (1 - a), 10);
      expect(F.edgeWeight(0.1, { ...o, invert: true })).toBe(1); // fully dampened -> full effect
      expect(F.edgeWeight(0.9, { ...o, invert: true })).toBe(0.5);
    });
  });

  describe('radial / band / noise', () => {
    test('radial: full inside from, 1-amount beyond to, linear between', () => {
      const o = { from: 0.2, to: 0.6, amount: 1, feather: 0 };
      expect(F.radialWeight(0.1, o)).toBe(1);
      expect(F.radialWeight(0.8, o)).toBe(0);
      expect(F.radialWeight(0.4, o)).toBeCloseTo(0.5, 10);
      expect(F.radialWeight(0.1, { ...o, invert: true })).toBe(0);
      expect(F.radialWeight(0.8, { ...o, invert: true })).toBe(1);
    });
    test('band: dampened inside the center band, feathered out', () => {
      const o = { amount: 1, threshold: 0.2, feather: 0.2 };
      expect(F.bandWeight(0.5, o)).toBe(0);
      expect(F.bandWeight(0.0, o)).toBe(1);
      expect(F.bandWeight(0.5 + 0.1 + 0.05, o)).toBeGreaterThan(0);
      expect(F.bandWeight(0.5 + 0.1 + 0.05, o)).toBeLessThan(1);
    });
    test('noise weight is deterministic, seed-sensitive and in [0,1]', () => {
      const f = F.create('noise', { amount: 100, threshold: 50, feather: 20, seed: 7, scale: 0.1 });
      const g = F.create('noise', { amount: 100, threshold: 50, feather: 20, seed: 8, scale: 0.1 });
      const pts = Array.from({ length: 40 }, (_, i) => ({ x: i * 2.3, y: i * 1.1 }));
      const a = pts.map((p) => F.weight(f, p, ctx));
      const b = pts.map((p) => F.weight(f, p, ctx));
      const c = pts.map((p) => F.weight(g, p, ctx));
      expect(a).toEqual(b);
      expect(a).not.toEqual(c);
      a.forEach((w) => { expect(w).toBeGreaterThanOrEqual(0); expect(w).toBeLessThanOrEqual(1); });
      expect(Math.min(...a)).toBeLessThan(Math.max(...a));
    });
    test('noise weight honors a ctx.noise sampler', () => {
      const f = F.create('noise', { amount: 100, threshold: 50, feather: 0 });
      expect(F.weight(f, { x: 0, y: 0 }, { ...ctx, noise: () => -1 })).toBe(0);
      expect(F.weight(f, { x: 0, y: 0 }, { ...ctx, noise: () => 1 })).toBe(1);
    });
  });

  describe('create / weight / combine', () => {
    test('create fills defaults and normalizes mode and side', () => {
      const e = F.create('edges');
      expect(e).toMatchObject({ mode: 'edges', side: 'both', amount: 100, invert: false });
      expect(F.create('bogus').mode).toBe('edges');
      expect(F.create('vertical').side).toBe('both');
      expect(F.create('edges', { side: 'top' }).side).toBe('both');
      expect(F.create('vertical', { side: 'top' }).side).toBe('top');
      expect(F.create('edges', { amount: 400 }).amount).toBe(100);
    });
    test('weight normalizes through the bbox / anchor', () => {
      const e = F.create('edges', { side: 'left', amount: 100, threshold: 30, feather: 0 });
      expect(F.weight(e, { x: 10, y: 0 }, ctx)).toBe(0);
      expect(F.weight(e, { x: 40, y: 0 }, ctx)).toBe(1);
      const v = F.create('vertical', { side: 'bottom', amount: 100, threshold: 50, feather: 0 });
      expect(F.weight(v, { x: 0, y: 40 }, ctx)).toBe(0);
      expect(F.weight(v, { x: 0, y: 5 }, ctx)).toBe(1);
      const r = F.create('radial', { from: 20, to: 60, amount: 100, feather: 0 });
      expect(F.weight(r, { x: 50, y: 25 }, ctx)).toBe(1);
      expect(F.weight(r, { x: 100, y: 25 }, ctx)).toBe(0);
    });
    test('combine multiplies, ignores null, and empty list is 1', () => {
      const a = F.create('edges', { side: 'left', amount: 50, threshold: 50, feather: 0 });
      const b = F.create('vertical', { side: 'top', amount: 50, threshold: 50, feather: 0 });
      const pt = { x: 10, y: 5 };
      expect(F.combine([a, b], pt, ctx)).toBe(F.weight(a, pt, ctx) * F.weight(b, pt, ctx));
      expect(F.combine([a, null, b], pt, ctx)).toBe(0.25);
      expect(F.combine([], pt, ctx)).toBe(1);
      expect(F.combine(null, pt, ctx)).toBe(1);
    });
    test('disabled falloff is identity', () => {
      const a = F.create('edges', { side: 'left', amount: 100, threshold: 50, enabled: false });
      expect(F.weight(a, { x: 1, y: 1 }, ctx)).toBe(1);
    });
  });

  describe('wavetable param mapping', () => {
    test('fromWavetableParams maps modes, drops none, defaults invalid to both', () => {
      const out = F.fromWavetableParams({
        edgeFadeMode: 'left', edgeFade: 40, edgeFadeThreshold: 30, edgeFadeFeather: 50,
        verticalFadeMode: 'none', verticalFade: 10,
      });
      expect(out.edges).toMatchObject({ mode: 'edges', side: 'left', amount: 40, threshold: 30, feather: 50 });
      expect(out.vertical).toBeNull();
      const dflt = F.fromWavetableParams({ edgeFade: 5, verticalFade: 5, edgeFadeMode: 'zzz' });
      expect(dflt.edges.side).toBe('both');
      expect(dflt.vertical.side).toBe('both');
    });
    test('round trips the saved keys', () => {
      const p = {
        edgeFadeMode: 'right', edgeFade: 60, edgeFadeThreshold: 30, edgeFadeFeather: 40,
        verticalFadeMode: 'bottom', verticalFade: 25, verticalFadeThreshold: 45, verticalFadeFeather: 10,
      };
      expect(F.toWavetableParams(F.fromWavetableParams(p))).toEqual(p);
      expect(F.toWavetableParams({ edges: null, vertical: null })).toMatchObject({
        edgeFadeMode: 'none', verticalFadeMode: 'none', edgeFade: 0, verticalFade: 0,
      });
    });
    test('edgeWeight matches the legacy taper formula', () => {
      const legacy = (xNorm, mode, fade, thr, fea) => {
        const s = Math.min(1, fade / 100), z0 = Math.min(1, thr / 100), f = Math.min(1, fea / 100);
        if (s <= 0 || z0 <= 0 || mode === 'none') return 1;
        const t = Math.max(0, Math.min(1, xNorm));
        let d, zone;
        if (mode === 'left') { d = t; zone = z0; } else if (mode === 'right') { d = 1 - t; zone = z0; } else { d = Math.min(t, 1 - t); zone = z0 / 2; }
        if (d <= zone) return Math.max(0, 1 - s);
        if (f <= 0) return 1;
        const fz = Math.max(0.0001, f / (mode === 'both' ? 2 : 1));
        if (d > zone + fz) return 1;
        return Math.max(0, (1 - s) + Math.max(0, Math.min(1, (d - zone) / fz)) * s);
      };
      for (const mode of ['left', 'right', 'both']) {
        for (let i = 0; i <= 100; i++) {
          const t = i / 100;
          const f = F.fromWavetableParams({ edgeFadeMode: mode, edgeFade: 70, edgeFadeThreshold: 25, edgeFadeFeather: 35 }).edges;
          expect(F.edgeWeight(t, { side: f.side, amount: 0.7, threshold: 0.25, feather: 0.35 })).toBe(legacy(t, mode, 70, 25, 35));
        }
      }
    });
  });
  describe('rotation (falloff rotation)', () => {
    const sq = { bbox: { minX: 0, minY: 0, w: 100, h: 100 }, anchor: { x: 50, y: 50 }, R: 50 };
    const base = { enabled: true, amount: 100, threshold: 40, feather: 0, invert: false };
    const grid = [];
    for (let y = 0; y <= 50; y += 5) for (let x = 0; x <= 100; x += 5) grid.push({ x, y });

    test('rotation 0 or absent is byte-identical for every mode', () => {
      const fs = [
        { ...base, mode: 'edges', side: 'both', feather: 20 },
        { ...base, mode: 'vertical', side: 'top', feather: 20 },
        { ...base, mode: 'band', axis: 'y', feather: 20 },
        { ...base, mode: 'band', axis: 'x' },
        { ...base, mode: 'noise', scale: 0.05, seed: 3, feather: 30 },
        { ...base, mode: 'radial', from: 10, to: 80 },
      ];
      fs.forEach((f) => grid.forEach((pt) => {
        const w0 = F.weight(f, pt, ctx);
        expect(F.weight({ ...f, rotation: 0 }, pt, ctx)).toBe(w0);
        expect(F.weight({ ...f, rotation: 360 }, pt, ctx)).toBe(w0);
      }));
    });

    test('vertical rotated 90 is a horizontal gradient (top becomes right)', () => {
      const v = { ...base, mode: 'vertical', side: 'top', rotation: 90 };
      const e = { ...base, mode: 'edges', side: 'right' };
      grid.forEach((pt) => {
        expect(F.weight(v, pt, sq)).toBeCloseTo(F.weight(e, pt, sq), 9);
      });
      // and it does not depend on y any more
      expect(F.weight(v, { x: 90, y: 5 }, sq)).toBeCloseTo(F.weight(v, { x: 90, y: 95 }, sq), 9);
      expect(F.weight(v, { x: 90, y: 50 }, sq)).toBe(0);
      expect(F.weight(v, { x: 10, y: 50 }, sq)).toBe(1);
    });

    test('vertical rotated 90 on a wide box spans the full width', () => {
      const v = { ...base, mode: 'vertical', side: 'top', rotation: 90, threshold: 50 };
      expect(F.weight(v, { x: 99, y: 25 }, ctx)).toBe(0);
      expect(F.weight(v, { x: 51, y: 25 }, ctx)).toBe(0);
      expect(F.weight(v, { x: 49, y: 25 }, ctx)).toBe(1);
    });

    test('band rotated 90 swaps its axis; 180 leaves a symmetric band unchanged', () => {
      const bx = { ...base, mode: 'band', axis: 'x', rotation: 90 };
      const by = { ...base, mode: 'band', axis: 'y' };
      grid.forEach((pt) => expect(F.weight(bx, pt, sq)).toBeCloseTo(F.weight(by, pt, sq), 9));
      const b0 = { ...base, mode: 'band', axis: 'x', threshold: 42 };
      grid.forEach((pt) => expect(F.weight({ ...b0, rotation: 180 }, pt, sq)).toBeCloseTo(F.weight(b0, pt, sq), 9));
    });

    test('band at 45 degrees follows the diagonal through the centre', () => {
      const b = { ...base, mode: 'band', axis: 'x', rotation: 45, threshold: 20 };
      // the band axis is the (1,1)/sqrt2 line; its centre line is the anti-diagonal through (50,50)
      expect(F.weight(b, { x: 30, y: 70 }, sq)).toBe(0);
      expect(F.weight(b, { x: 70, y: 30 }, sq)).toBe(0);
      expect(F.weight(b, { x: 20, y: 20 }, sq)).toBe(1);
    });

    test('edges pivot about the bbox centre: the centre line is unmoved', () => {
      const e = { ...base, mode: 'edges', side: 'both', threshold: 30, rotation: 30 };
      expect(F.weight(e, { x: 50, y: 50 }, sq)).toBe(1);
      // (5, 50) sits in the unrotated left zone, but outside the rotated one (its frame x is 5 + 45 * cos30 from the edge)
      expect(F.weight({ ...e, rotation: 0 }, { x: 5, y: 50 }, sq)).toBe(0);
      expect(F.weight(e, { x: 5, y: 50 }, sq)).toBe(1);
      // the same point mirrored through the centre behaves the same (frame is symmetric about the centre)
      expect(F.weight(e, { x: 95, y: 50 }, sq)).toBe(1);
      // and a point on the rotated edge band is dampened
      expect(F.weight(e, { x: 50 - 62 * Math.cos(Math.PI / 6), y: 50 - 62 * Math.sin(Math.PI / 6) }, sq)).toBe(0);
    });

    test('noise rotates its domain about the bbox centre', () => {
      const n = { ...base, mode: 'noise', scale: 0.05, seed: 2, feather: 30, threshold: 50 };
      const c0 = { x: 50, y: 50 };
      const rot = { ...n, rotation: 90 };
      let differs = 0;
      grid.forEach((pt) => {
        // rotating the point by -90 about the centre (clockwise-positive) reproduces the unrotated lookup
        const q = { x: c0.x + (pt.y - c0.y), y: c0.y - (pt.x - c0.x) };
        expect(F.weight(rot, pt, sq)).toBeCloseTo(F.weight(n, q, sq), 9);
        if (F.weight(rot, pt, sq) !== F.weight(n, pt, sq)) differs += 1;
      });
      expect(differs).toBeGreaterThan(5);
    });

    test('radial ignores rotation (a circle about the anchor)', () => {
      const r = { ...base, mode: 'radial', from: 10, to: 80 };
      grid.forEach((pt) => expect(F.weight({ ...r, rotation: 33 }, pt, ctx)).toBe(F.weight(r, pt, ctx)));
      expect(F.isRotatable('radial')).toBe(false);
      ['edges', 'vertical', 'band', 'noise'].forEach((m) => expect(F.isRotatable(m)).toBe(true));
    });

    test('create keeps a rotation only for rotatable modes and omits zero', () => {
      expect(F.create('band', { rotation: 45 }).rotation).toBe(45);
      expect('rotation' in F.create('band', { rotation: 0 })).toBe(false);
      expect('rotation' in F.create('edges')).toBe(false);
      expect('rotation' in F.create('radial', { rotation: 45 })).toBe(false);
    });
  });
});
