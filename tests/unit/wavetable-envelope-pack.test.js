const fs = require('fs');
const path = require('path');
const { loadVecturaRuntime } = require('../helpers/load-vectura-runtime');
const { pathSignature } = require('../helpers/path-signature');

const clone = (v) => JSON.parse(JSON.stringify(v));
const BOUNDS = { width: 320, height: 220, m: 20, dW: 280, dH: 180, truncate: true };
const PRESET_DIR = path.join(__dirname, '..', '..', 'user-presets', 'wavetable');
const OLD_PRESETS = ['billowing-fabric', 'chain-link', 'interference', 'ripple-field', 'rolling-hills', 'storm-waves'];

describe('wavetable envelope pack', () => {
  let rt;
  let V;
  beforeAll(async () => {
    rt = await loadVecturaRuntime();
    V = rt.window.Vectura;
  });
  afterAll(() => rt.cleanup());

  const gen = (ov = {}, base = null) => {
    const p = { ...clone(base || V.ALGO_DEFAULTS.wavetable), ...ov, seed: 4242 };
    return V.Algorithms.wavetable.generate(p, new V.SeededRNG(4242), new V.SimpleNoise(4242), BOUNDS);
  };
  const presetParams = (name) => {
    const doc = JSON.parse(fs.readFileSync(path.join(PRESET_DIR, `${name}.vectura`), 'utf8'));
    return { ...clone(V.ALGO_DEFAULTS.wavetable), ...doc.layers[0].params };
  };

  // Signatures of the six shipped wavetable presets on the code before the envelope pack (v1.5.67).
  const GOLDEN = {
    'billowing-fabric': '132230d38bb71097b2232349f583390eb6f73ac33aeb1d8a3e5db16ea9fd8e12',
    'chain-link': 'ac71313de9ba012e3ec8329e474c9ff33dc910d22cff20508760e65a6ddf3d2f',
    interference: '02401574801142bdf600e5ef0f1e412dd24b2703cdb28ef5c96ffdd497134d1f',
    'ripple-field': 'c1bc067abc90051c0a3d13696c647cb5bf6f704c3b833c9c19f56ac4ad993b65',
    'rolling-hills': '714a7f8de2934bd0fd22fab843f6bb5a4db091dd7aafae0251939a6d471f606a',
    'storm-waves': 'eccae85292943c808ef48eb01d96a68836dab23ff6ef3adab0748683cc89b06c',
  };
  const OFF = {
    quantizeLevels: 0, spacingLaw: 'even', thicknessLaw: 'off', thicknessPasses: 0, envelopeShape: 'off',
    envelopeLift: 0, fanMode: 'off', dropoutRamp: 0, jitter: 0,
  };
  const FLAT = { noises: [{ enabled: false }], amplitude: 0, lines: 12, gap: 1 };

  describe('old presets are unchanged', () => {
    test.each(OLD_PRESETS)('%s matches the pre-pack golden signature', (name) => {
      expect(pathSignature(gen({}, presetParams(name)))).toBe(GOLDEN[name]);
    });
    test.each(OLD_PRESETS)('%s with the new controls explicitly off is identical', (name) => {
      expect(pathSignature(gen(OFF, presetParams(name)))).toBe(GOLDEN[name]);
    });
    test('the new controls ship off in the defaults', () => {
      const d = V.ALGO_DEFAULTS.wavetable;
      expect(d.quantizeLevels).toBe(0);
      expect(d.spacingLaw).toBe('even');
      expect(d.thicknessPasses).toBe(0);
      expect(d.envelopeShape).toBe('off');
      expect(d.fanMode).toBe('off');
      expect(d.dropoutRamp).toBe(0);
      expect(d.jitter).toBe(0);
    });
  });

  const rowYs = (paths) => paths.map((p) => p[0].y);
  const distinctY = (path) => new Set(path.map((pt) => Math.round(pt.y * 1000))).size;

  test('quantize levels turn a row into a staircase of a few distinct heights', () => {
    const smooth = gen({ lines: 6 });
    const stairs = gen({ lines: 6, quantizeLevels: 4, quantizeSoftness: 0 });
    expect(distinctY(smooth[2])).toBeGreaterThan(40);
    expect(distinctY(stairs[2])).toBeLessThanOrEqual(5);
    expect(distinctY(stairs[2])).toBeGreaterThan(1);
  });

  test('soft steps keep the staircase but ease between levels', () => {
    const hard = gen({ lines: 6, quantizeLevels: 4, quantizeSoftness: 0 });
    const soft = gen({ lines: 6, quantizeLevels: 4, quantizeSoftness: 0.8 });
    expect(distinctY(soft[2])).toBeGreaterThan(distinctY(hard[2]));
  });

  test('spacing law redistributes rows but keeps both end rows fixed', () => {
    const even = rowYs(gen({ ...FLAT }));
    const easeIn = rowYs(gen({ ...FLAT, spacingLaw: 'easeIn', spacingAmount: 0.8 }));
    expect(easeIn[0]).toBeCloseTo(even[0], 6);
    expect(easeIn[easeIn.length - 1]).toBeCloseTo(even[even.length - 1], 6);
    const gaps = easeIn.slice(1).map((y, i) => y - easeIn[i]);
    expect(gaps[0]).toBeLessThan(gaps[gaps.length - 1] * 0.5);
    gaps.forEach((g) => expect(g).toBeGreaterThan(0));
    const center = rowYs(gen({ ...FLAT, spacingLaw: 'center', spacingAmount: 0.8 }));
    const cg = center.slice(1).map((y, i) => y - center[i]);
    expect(cg[Math.floor(cg.length / 2)]).toBeLessThan(cg[0]);
  });

  test('thickness progression adds parallel passes that grow along the page', () => {
    const base = gen({ ...FLAT });
    const thick = gen({ ...FLAT, thicknessLaw: 'grow', thicknessPasses: 3, thicknessGap: 0.5 });
    expect(base.length).toBe(12);
    expect(thick.length).toBeGreaterThan(base.length);
    const extras = thick.filter((p) => p.meta && p.meta.thicknessPass);
    const byRow = (p) => Math.round(p[0].y);
    const topExtras = extras.filter((p) => byRow(p) < 110).length;
    const bottomExtras = extras.filter((p) => byRow(p) >= 110).length;
    expect(bottomExtras).toBeGreaterThan(topExtras);
  });

  test('single bump envelope calms the noise outside the bump and lifts inside it', () => {
    const flat = gen({ ...FLAT, lines: 5 });
    const calm = gen({ lines: 5, envelopeShape: 'bump', envelopeWidth: 30, envelopeCenter: 0 });
    const row = 2;
    const edge = calm[row][2];
    const flatEdge = flat[row][2];
    expect(edge.y).toBeCloseTo(flatEdge.y, 6);
    const mid = calm[row][Math.floor(calm[row].length / 2)];
    const flatMid = flat[row][Math.floor(flat[row].length / 2)];
    expect(Math.abs(mid.y - flatMid.y)).toBeGreaterThan(0.2);
    const lifted = gen({ ...FLAT, lines: 5, envelopeShape: 'bump', envelopeLift: 20 });
    expect(flat[row][Math.floor(flat[row].length / 2)].y - lifted[row][Math.floor(lifted[row].length / 2)].y).toBeCloseTo(20, 4);
    expect(lifted[row][2].y).toBeCloseTo(flat[row][2].y, 6);
  });

  test('polar fan wraps rows onto arcs spanning the sweep', () => {
    const fan = gen({ ...FLAT, lines: 8, fanMode: 'polar', fanSweep: 120, fanInner: 20 });
    const ox = BOUNDS.width / 2;
    const oy = BOUNDS.height - BOUNDS.m;
    const radii = fan[3].map((pt) => Math.hypot(pt.x - ox, pt.y - oy));
    expect(Math.max(...radii) - Math.min(...radii)).toBeLessThan(1e-6);
    const angs = fan[3].map((pt) => (Math.atan2(pt.y - oy, pt.x - ox) * 180) / Math.PI);
    expect(Math.max(...angs) - Math.min(...angs)).toBeCloseTo(120, 0);
    const inner = Math.hypot(fan[0][0].x - ox, fan[0][0].y - oy);
    const outer = Math.hypot(fan[7][0].x - ox, fan[7][0].y - oy);
    expect(outer).toBeGreaterThan(inner);
    expect(inner / outer).toBeCloseTo(0.2, 2);
  });

  test('polar fan never mirrors points through the center when Inner Radius is 0', () => {
    const fan = gen({ lines: 30, fanMode: 'polar', fanSweep: 120, fanInner: 0, amplitude: 60 });
    const ox = BOUNDS.width / 2;
    const oy = BOUNDS.height - BOUNDS.m;
    fan.forEach((path) => path.forEach((pt) => {
      const deg = (Math.atan2(pt.y - oy, pt.x - ox) * 180) / Math.PI;
      if (Math.hypot(pt.x - ox, pt.y - oy) > 1e-6) {
        expect(deg).toBeLessThanOrEqual(-30 + 1e-6);
        expect(deg).toBeGreaterThanOrEqual(-150 - 1e-6);
      }
    }));
  });

  test('dropout fragments lines into dashes, more toward the end of the gradient', () => {
    const solid = gen({ ...FLAT, lines: 30 });
    const dashed = gen({ ...FLAT, lines: 30, dropoutRamp: 1, dropoutDash: 6, dropoutDirection: 'down' });
    expect(dashed.length).toBeGreaterThan(solid.length);
    const inkIn = (lo, hi) => dashed.filter((p) => p[0].y >= lo && p[0].y < hi).reduce((s, p) => s + p.length, 0);
    const top = inkIn(0, 80);
    const bottom = inkIn(140, 220);
    expect(top).toBeGreaterThan(bottom * 1.5);
    const up = gen({ ...FLAT, lines: 30, dropoutRamp: 1, dropoutDirection: 'up' });
    const upTop = up.filter((p) => p[0].y < 80).reduce((s, p) => s + p.length, 0);
    const upBottom = up.filter((p) => p[0].y >= 140).reduce((s, p) => s + p.length, 0);
    expect(upBottom).toBeGreaterThan(upTop * 1.5);
  });

  test('jitter nudges whole lines, deterministically', () => {
    const a = gen({ ...FLAT, jitter: 0.8 });
    const b = gen({ ...FLAT, jitter: 0.8 });
    const flat = gen({ ...FLAT });
    expect(pathSignature(a)).toBe(pathSignature(b));
    expect(pathSignature(a)).not.toBe(pathSignature(flat));
    const ys = a[3].map((pt) => pt.y);
    expect(Math.max(...ys) - Math.min(...ys)).toBeLessThan(1e-9);
  });

  test('every new mode emits finite points', () => {
    const all = gen({
      quantizeLevels: 6, spacingLaw: 'edges', thicknessLaw: 'center', thicknessPasses: 2, envelopeShape: 'notch',
      fanMode: 'polar', dropoutRamp: 0.6, jitter: 0.3,
    });
    expect(all.length).toBeGreaterThan(20);
    all.forEach((p) => p.forEach((pt) => expect(Number.isFinite(pt.x) && Number.isFinite(pt.y)).toBe(true)));
  });
});
