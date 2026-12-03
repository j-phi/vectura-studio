const { loadFoundationModules } = require('../../helpers/load-foundation-modules');

const memStore = () => { const m = {}; return { getItem: (k) => (k in m ? m[k] : null), setItem: (k, v) => { m[k] = String(v); }, m }; };

const CORE = ['src/config/pen-coverage.js', 'src/core/pen-coverage.js'];

describe('PenCoverage maths', () => {
  let V; let PC;
  beforeEach(() => { V = loadFoundationModules(CORE); PC = V.PenCoverage; PC.setStorage(memStore()); });

  test('coverage is width over spacing, capped at 1', () => {
    expect(PC.coverage(0.3, 0.6)).toBeCloseTo(0.5, 6);
    expect(PC.coverage(0.3, 0.2)).toBe(1);
    expect(PC.coverage(0.3, 0)).toBe(1);
  });

  test('spacing for a dark target never drops below the clog floor and reports the clamp', () => {
    const light = PC.spacingFor(0.25, 0.3);
    expect(light.spacingMm).toBeCloseTo(1.2, 6);
    expect(light.clamped).toBe(false);
    const dark = PC.spacingFor(0.95, 0.3);
    expect(dark.spacingMm).toBeCloseTo(0.3 * V.PEN_COVERAGE.minGapFactor, 6);
    expect(dark.clamped).toBe(true);
    expect(PC.maxCoverage()).toBeCloseTo(1 / V.PEN_COVERAGE.minGapFactor, 6);
  });

  test('compensated spacing keeps the designed coverage on a wider real pen', () => {
    const s = PC.compensateSpacing(1.0, 0.3, 0.45);
    expect(s).toBeCloseTo(1.5, 6);
    expect(PC.coverage(0.45, s)).toBeCloseTo(PC.coverage(0.3, 1.0), 6);
    expect(PC.compensateSpacing(0.35, 0.3, 0.45)).toBeCloseTo(PC.minSpacing(0.45), 6);
  });

  test('gain calibration is stored per pen and paper, clamped, and clearable', () => {
    const pen = { model: 'm', size: '05', width: 0.3 };
    expect(PC.getGain(pen, 'kraft')).toBe(1);
    expect(PC.setGain(pen, 'kraft', 1.4)).toBe(true);
    expect(PC.getGain(pen, 'kraft')).toBeCloseTo(1.4, 6);
    expect(PC.getGain(pen, 'bristol-smooth')).toBe(1);
    PC.setGain(pen, 'kraft', 99);
    expect(PC.getGain(pen, 'kraft')).toBe(V.PEN_COVERAGE.gainRange[1]);
    PC.clearGain(pen, 'kraft');
    expect(PC.hasGain(pen, 'kraft')).toBe(false);
    expect(PC.effectiveWidth({ width: 0.3 }, 'none')).toEqual({ laidMm: 0.3, gain: 1, effMm: 0.3 });
  });

  test('calibrating from the first solid patch gives the width between two patch spacings', () => {
    const sp = PC.tuneSpacings(0.3, 10);
    expect(sp).toHaveLength(10);
    for (let i = 1; i < sp.length; i += 1) expect(sp[i]).toBeLessThan(sp[i - 1]);
    // lines are really 0.45 mm wide: patches at spacing <= 0.45 look solid
    const k = sp.findIndex((s) => s <= 0.45) + 1;
    const gain = PC.calibrateFromStrip(0.3, sp, k);
    expect(gain * 0.3).toBeGreaterThan(sp[k - 1] - 1e-9);
    expect(gain * 0.3).toBeLessThanOrEqual(sp[k - 2] + 1e-9);
    expect(PC.calibrateFromStrip(0.3, sp, 1)).toBeCloseTo(sp[0] / 0.3, 3);
  });
});

describe('PenCoverage tone strip', () => {
  let V; let PC;
  beforeEach(() => { V = loadFoundationModules(CORE); PC = V.PenCoverage; PC.setStorage(memStore()); });

  test('has three rows of n patches with counting ticks and stays inside the width cap', () => {
    const s = PC.toneStrip({ pen: { width: 0.3 }, paperType: 'none', steps: 8, originMm: { x: 10, y: 20 }, maxWidthMm: 120 });
    expect(s.patches).toHaveLength(24);
    ['tune', 'designed', 'compensated'].forEach((row) => expect(s.patches.filter((p) => p.row === row)).toHaveLength(8));
    expect(s.widthMm).toBeLessThanOrEqual(120 + 1e-9);
    expect(s.paths.filter((p) => p.meta.row === 'tick')).toHaveLength(36); // 1 + 2 + ... + 8
    let maxX = -Infinity; let minX = Infinity;
    s.paths.forEach((p) => p.forEach((pt) => { maxX = Math.max(maxX, pt.x); minX = Math.min(minX, pt.x); }));
    expect(minX).toBeGreaterThanOrEqual(10 - 1e-9);
    expect(maxX).toBeLessThanOrEqual(10 + 120 + 1e-9);
  });

  test('tune row spacing falls patch by patch; every strip line is a straight two-point stroke with meta', () => {
    const s = PC.toneStrip({ pen: { width: 0.3 }, paperType: 'none' });
    const tune = s.patches.filter((p) => p.row === 'tune').map((p) => p.spacingMm);
    for (let i = 1; i < tune.length; i += 1) expect(tune[i]).toBeLessThan(tune[i - 1]);
    s.paths.forEach((p) => { expect(p.length).toBe(2); expect(p.meta.algorithm).toBe('penToneStrip'); });
  });

  test('compensated row never clogs; designed row can', () => {
    PC.setGain({ width: 0.3 }, 'none', 1.5);
    const s = PC.toneStrip({ pen: { width: 0.3 }, paperType: 'none' });
    const eff = 0.45;
    const comp = s.patches.filter((p) => p.row === 'compensated');
    comp.forEach((p) => expect(p.spacingMm).toBeGreaterThanOrEqual(PC.minSpacing(eff) - 1e-9));
    const designed = s.patches.filter((p) => p.row === 'designed');
    expect(designed.some((p) => p.spacingMm < PC.minSpacing(eff))).toBe(true);
    // the compensated row predicts at most the clog coverage
    comp.forEach((p) => expect(p.coverage).toBeLessThanOrEqual(PC.maxCoverage() + 1e-3));
  });
});

describe('Image Trace coverage compensation', () => {
  const FILES = [
    'src/config/pen-coverage.js', 'src/core/pen-coverage.js',
    'src/config/fields.js', 'src/core/fields/field-map.js', 'src/core/algorithms/image-source-util.js', 'src/config/tone.js',
    'src/core/tone/tone-map.js', 'src/core/tone/stroke-styles.js', 'src/core/tone/line-style-util.js', 'src/core/tone/contour-trace.js',
    'src/core/tone/styles/hatch.js', 'src/core/algorithms/image-trace.js',
  ];
  let V;
  beforeEach(() => {
    V = loadFoundationModules(FILES);
    const w = 32; const h = 32; const data = new Uint8ClampedArray(w * h * 4);
    for (let i = 0; i < w * h; i++) { data[i * 4] = data[i * 4 + 1] = data[i * 4 + 2] = 40; data[i * 4 + 3] = 255; }
    V.IMAGE_SOURCES['t-dark'] = { width: w, height: h, data };
    V.SETTINGS = { pens: [{ id: 'pk', width: 0.3, color: '#000' }] };
    V.PenCoverage.setStorage(memStore());
  });
  const run = (extra) => {
    const p = { imageId: 't-dark', imageSrc: '', brightness: 0, contrast: 0, gamma: 1, blackPoint: 0, whitePoint: 100, ...extra,
      stack: [{ id: 's1', style: 'hatch', visible: true, mask: 'all', maskLo: 0.3, maskHi: 1, penId: 'pk', params: { angleDeg: 0, spacingMm: 0.5 } }] };
    return V.AlgorithmRegistry.imageTrace.generate(p, null, null, { width: 297, height: 210, m: 20, dW: 257, dH: 170, penWidth: 0.3 });
  };
  const pitch = (paths) => {
    const ys = [...new Set(paths.map((q) => Math.round(q[0].y * 1e4) / 1e4))].sort((a, b) => a - b);
    let min = Infinity; for (let i = 1; i < ys.length; i++) min = Math.min(min, ys[i] - ys[i - 1]);
    return min;
  };

  test('off is the default and ignores calibration', () => {
    const a = run({});
    V.PenCoverage.setGain({ width: 0.3 }, 'none', 1.6);
    const b = run({});
    expect(b.length).toBe(a.length);
  });

  test('on widens the pitch with the calibrated width and keeps the clog floor', () => {
    const off = run({ coverageComp: false });
    V.PenCoverage.setGain({ width: 0.3 }, 'none', 1.6); // laid 0.3 -> effective 0.48 mm
    const on = run({ coverageComp: true });
    expect(on.length).toBeLessThan(off.length);
    expect(pitch(on)).toBeGreaterThanOrEqual(0.48 * V.PEN_COVERAGE.minGapFactor - 1e-3);
    expect(pitch(on)).toBeCloseTo(0.5 * 1.6, 1);
  });

  test('on with no calibration and a plain pen changes nothing', () => {
    const off = run({ coverageComp: false });
    const on = run({ coverageComp: true });
    expect(on.length).toBe(off.length);
  });
});
