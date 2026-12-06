/*
 * Spiral squiggle (the old Squiggle Spiral, merged into Spiral in v1.5.80): one continuous spiral
 * whose carrier wave amplitude follows a picture, a radial ramp or the Noise Rack.
 */
const fs = require('fs');
const path = require('path');
const { loadVecturaRuntime } = require('../helpers/load-vectura-runtime');
const { pathSignature } = require('../helpers/path-signature');

describe('Spiral squiggle', () => {
  let runtime;
  let V;

  beforeAll(async () => {
    runtime = await loadVecturaRuntime();
    V = runtime.window.Vectura;
  });
  afterAll(() => runtime.cleanup());

  const bounds = { width: 400, height: 400, m: 20, dW: 360, dH: 360 };
  const SQUIGGLE = {
    spacingMode: 'pitch', sampleBy: 'arc', arcStep: 0.5, carrierEnabled: true, carrierEnvelope: 'none',
    carrierWavelength: 2.5, carrierDetail: 16, pitch: 3, startR: 2, noises: [], noiseAmp: 0,
  };
  const gen = (extra, b = bounds) =>
    V.AlgorithmRegistry.spiral.generate(
      { ...V.ALGO_DEFAULTS.spiral, ...SQUIGGLE, ...extra },
      new V.SeededRNG(2), new V.SimpleNoise(2), b,
    );

  const planted = (id, fn) => {
    const w = 32; const h = 32;
    const data = new Uint8ClampedArray(w * h * 4);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const v = fn(x / (w - 1), y / (h - 1));
        const i = (y * w + x) * 4;
        data[i] = data[i + 1] = data[i + 2] = v; data[i + 3] = 255;
      }
    }
    V.ImageSource.store[id] = { width: w, height: h, data };
    return id;
  };

  const center = { x: 200, y: 200 };
  const radii = (p) => p.map((pt) => Math.hypot(pt.x - center.x, pt.y - center.y));
  const devFrom = (pt, pitch, startR = 2) => {
    const r = Math.hypot(pt.x - center.x, pt.y - center.y);
    const a = Math.atan2(pt.y - center.y, pt.x - center.x);
    const k = pitch / (Math.PI * 2);
    const turn = Math.round((r - startR - k * a) / pitch);
    return Math.abs(r - (startR + k * a + turn * pitch));
  };
  const mean = (a) => a.reduce((s, v) => s + v, 0) / Math.max(1, a.length);

  test('emits exactly one path with finite points', () => {
    const paths = gen({});
    expect(paths).toHaveLength(1);
    expect(paths[0].length).toBeGreaterThan(500);
    expect(paths[0].every((pt) => Number.isFinite(pt.x) && Number.isFinite(pt.y))).toBe(true);
  });

  test('with no squiggle the radius grows monotonically at Line Spacing per turn', () => {
    const [p] = gen({ carrierEnabled: false, pitch: 4, startR: 2 });
    const r = radii(p);
    for (let i = 1; i < r.length; i++) expect(r[i]).toBeGreaterThanOrEqual(r[i - 1] - 1e-9);
    expect(r[0]).toBeCloseTo(2, 5);
    const angle = (pt) => Math.atan2(pt.y - center.y, pt.x - center.x);
    let crossings = 0;
    for (let i = 1; i < p.length; i++) {
      if (angle(p[i - 1]) < 0 && angle(p[i]) >= 0 && Math.abs(angle(p[i]) - angle(p[i - 1])) < 1) crossings += 1;
    }
    expect(crossings).toBeGreaterThan(10);
    // one turn later the radius has grown by exactly the pitch (up to arc-sampling error)
    const dev = p.slice(1000).map((pt) => devFrom(pt, 4));
    expect(Math.max(...dev)).toBeLessThan(0.05);
  });

  test('picture envelope: dark half squiggles bigger than the light half', () => {
    const id = planted('sps-split', (u) => (u < 0.5 ? 0 : 255));
    const sq = gen({ carrierAmp: 3, pitch: 10, imageId: id, carrierEnvelope: 'image' })[0];
    const left = []; const right = [];
    sq.forEach((pt) => { (pt.x < center.x - 10 ? left : pt.x > center.x + 10 ? right : []).push(devFrom(pt, 10)); });
    expect(mean(left)).toBeGreaterThan(1.0);
    expect(mean(right)).toBeLessThan(0.2);
  });

  test('Invert flips which side squiggles', () => {
    const id = planted('sps-split2', (u) => (u < 0.5 ? 0 : 255));
    const normal = gen({ carrierAmp: 3, imageId: id, carrierEnvelope: 'image', invert: false })[0];
    const inverted = gen({ carrierAmp: 3, imageId: id, carrierEnvelope: 'image', invert: true })[0];
    expect(pathSignature([normal])).not.toBe(pathSignature([inverted]));
  });

  test('radial ramp grows outward; the Noise Rack envelope is deterministic and differs from radial', () => {
    const pitch = 6;
    const p = gen({ carrierEnvelope: 'radial', carrierAmp: 3, pitch })[0];
    const devAt = (lo, hi) => mean(p.filter((pt) => {
      const r = Math.hypot(pt.x - center.x, pt.y - center.y);
      return r >= lo && r <= hi;
    }).map((pt) => devFrom(pt, pitch)));
    expect(devAt(120, 160)).toBeGreaterThan(devAt(20, 60) * 1.5);
    const rack = { noises: V.ALGO_DEFAULTS.spiral.noises };
    const n1 = pathSignature(gen({ carrierEnvelope: 'noise', ...rack }));
    expect(pathSignature(gen({ carrierEnvelope: 'noise', ...rack }))).toBe(n1);
    expect(n1).not.toBe(pathSignature(gen({ carrierEnvelope: 'radial' })));
  });

  test('no private noise: the envelope follows the shared Noise Rack', () => {
    const preset = JSON.parse(fs.readFileSync(path.join(__dirname, '../../user-presets/spiral/spiral-squiggle-noise-ripple.vectura'), 'utf8'));
    const params = preset.layers[0].params;
    const more = JSON.parse(JSON.stringify(params));
    more.noises[0].zoom = params.noises[0].zoom * 3;
    const run = (extra) => pathSignature(gen({ ...extra }));
    expect(run(params)).not.toBe(run(more));
  });

  test('every waveform option and every shape draws a different line', () => {
    const sigs = ['sine', 'triangle', 'square', 'saw'].map((w) => pathSignature(gen({ carrierWave: w })));
    expect(new Set(sigs).size).toBe(4);
    const shapes = ['circle', 'square', 'rose'].map((s) => pathSignature(gen({ spiralShape: s })));
    expect(new Set(shapes).size).toBe(3);
  });

  test('Line Spacing sets the turn count; Center X moves the spiral', () => {
    const tight = gen({ carrierEnabled: false, pitch: 2 })[0];
    const loose = gen({ carrierEnabled: false, pitch: 8 })[0];
    expect(tight.length).toBeGreaterThan(loose.length * 2);
    const shifted = gen({ carrierEnabled: false, centerX: 30, centerY: 50 })[0];
    expect(shifted[0].x).toBeCloseTo(20 + 360 * 0.3 + 2, 3);
  });

  test('is deterministic', () => {
    expect(pathSignature(gen({}))).toBe(pathSignature(gen({})));
  });

  test('the squiggle is smooth: no sharp direction jump between samples', () => {
    const [path0] = gen({ carrierAmp: 1.2, carrierWavelength: 2.5, carrierDetail: 16, pitch: 4 });
    // The tight centre (radius under 15 mm) bends faster than the squiggle is long: skip it.
    let first = 0;
    path0.forEach((pt, i) => { if (Math.hypot(pt.x - center.x, pt.y - center.y) <= 15) first = i + 1; });
    const p = path0.slice(first);
    let maxTurn = 0;
    for (let i = 2; i < p.length; i++) {
      const a = Math.atan2(p[i - 1].y - p[i - 2].y, p[i - 1].x - p[i - 2].x);
      const b = Math.atan2(p[i].y - p[i - 1].y, p[i].x - p[i - 1].x);
      let d = Math.abs(b - a);
      if (d > Math.PI) d = Math.PI * 2 - d;
      maxTurn = Math.max(maxTurn, d);
    }
    expect(maxTurn).toBeLessThan(1.3);
  });

  test('point budget: extreme settings stay bounded, name the controls, and still fill the page', () => {
    const extreme = { pitch: 0.3, carrierWavelength: 0.5, carrierDetail: 48, carrierAmp: 0.3 };
    const reg = V.AlgorithmRegistry.spiral;
    const notice = reg.getNotice({ ...V.ALGO_DEFAULTS.spiral, ...SQUIGGLE, ...extreme }, bounds);
    expect(notice).toBeTruthy();
    expect(notice.message).toMatch(/Line Spacing/);
    expect(notice.message).toMatch(/Squiggle/);
    const [p] = gen(extreme);
    expect(p.length).toBeLessThanOrEqual(V.PathCarrier.MAX_POINTS * 1.01);
    expect(radii(p).reduce((a, b) => Math.max(a, b), 0)).toBeGreaterThan(150);
    expect(reg.getNotice({ ...V.ALGO_DEFAULTS.spiral, ...SQUIGGLE }, bounds)).toBeNull();
  });

  test('classic spiral (defaults and every pre-existing preset) stays on the classic path', () => {
    const isShaped = V.AlgorithmRegistry.spiral.isShaped;
    expect(isShaped(V.ALGO_DEFAULTS.spiral)).toBe(false);
    const classic = (V.PRESETS || []).filter((pr) => pr.preset_system === 'spiral' && !/^spiral-squiggle-/.test(pr.id));
    expect(classic.length).toBeGreaterThanOrEqual(5);
    classic.forEach((pr) => expect(isShaped({ ...V.ALGO_DEFAULTS.spiral, ...pr.params })).toBe(false));
    ['default', 'galaxy', 'pulsing-vortex', 'simple-spiral', 'tight-coil'].forEach((name) => {
      const file = path.join(__dirname, `../../user-presets/spiral/${name}.vectura`);
      const params = JSON.parse(fs.readFileSync(file, 'utf8')).layers[0].params;
      expect(isShaped({ ...V.ALGO_DEFAULTS.spiral, ...params })).toBe(false);
    });
    const squiggle = (V.PRESETS || []).filter((pr) => /^spiral-squiggle-/.test(pr.id));
    expect(squiggle).toHaveLength(7);
    squiggle.forEach((pr) => expect(isShaped({ ...V.ALGO_DEFAULTS.spiral, ...pr.params })).toBe(true));
  });

  test('Squiggle Spiral is gone: no layer type, defaults or description', () => {
    expect(V.AlgorithmRegistry.squiggleSpiral).toBeUndefined();
    expect(V.ALGO_DEFAULTS.squiggleSpiral).toBeUndefined();
    expect(V.DESCRIPTIONS.squiggleSpiral).toBeUndefined();
    expect(V.DESCRIPTIONS.spiral).toMatch(/Squiggle Spiral/);
  });
});
