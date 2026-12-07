/**
 * Spirograph draft preview must not undersample the pen loops.
 *
 * Bug (v1.5.79): the draft ("Draft preview" badge) step count was resolution * loops * 0.24 / 8.
 * With the Default preset that is about 36 samples per polar loop while the pen turns about 4.9 times
 * per loop, so about 7 samples per pen revolution: the chords cut the loops into lumpy polygons with
 * notches and steps on the edges. The draft must keep the same shape as the full render.
 */
const { loadVecturaRuntime } = require('../helpers/load-vectura-runtime');

const clone = (v) => JSON.parse(JSON.stringify(v));
const BOUNDS = { width: 320, height: 220, m: 20, dW: 280, dH: 180, truncate: true };

describe('spirograph draft sampling', () => {
  let rt;
  let V;
  beforeAll(async () => {
    rt = await loadVecturaRuntime();
    V = rt.window.Vectura;
  });
  afterAll(() => rt.cleanup());

  // The shipped Default preset (user-presets/spirograph/default.vectura) is what a new layer gets.
  const PRESET = { gearTeeth: 61, penOffset: 82 };
  const run = (ov, bounds) => {
    const p = { ...clone(V.ALGO_DEFAULTS.spirograph), ...PRESET, ...ov, seed: 1 };
    return V.Algorithms.spirograph.generate(p, new V.SeededRNG(1), new V.SimpleNoise(1), { ...BOUNDS, ...bounds });
  };
  const DRAFT = { fastPreview: true, preview3dQuality: 'draft' };

  // Median heading change between consecutive segments, in degrees. A loop sampled N times per pen
  // turn turns about 360 / N per segment. Measured on the Default preset: 20 deg before the fix (outside roll), 12 deg after (draft keeps 12 samples per turn).
  const medianTurnDeg = (path) => {
    const turns = [];
    for (let i = 2; i < path.length; i++) {
      const a = Math.atan2(path[i - 1].y - path[i - 2].y, path[i - 1].x - path[i - 2].x);
      const b = Math.atan2(path[i].y - path[i - 1].y, path[i].x - path[i - 1].x);
      let d = Math.abs(b - a);
      if (d > Math.PI) d = 2 * Math.PI - d;
      turns.push((d * 180) / Math.PI);
    }
    turns.sort((x, y) => x - y);
    return turns[Math.floor(turns.length / 2)];
  };

  test('default preset draft keeps at least 12 samples per pen revolution', () => {
    const p = { ...V.ALGO_DEFAULTS.spirograph, ...PRESET };
    const paths = run({}, DRAFT);
    expect(paths).toHaveLength(2);
    const { mainTeeth: M, gearTeeth: G } = p;
    const loops = G; // gcd(240, 61) = 1
    // Outside roll: the pen turns (M + G) / G times per polar loop.
    const outsideRevs = (loops * (M + G)) / G;
    const outside = paths.find((path) => path.meta.rollMode === 'outside');
    expect((outside.length - 1) / outsideRevs).toBeGreaterThanOrEqual(12);
  });

  test('default preset draft loops are smooth, not polygonal', () => {
    run({}, DRAFT).forEach((path) => {
      expect(medianTurnDeg(path)).toBeLessThanOrEqual(14);
    });
  });

  test('draft paths stay closed', () => {
    run({}, DRAFT).forEach((path) => {
      expect(Math.hypot(path[0].x - path[path.length - 1].x, path[0].y - path[path.length - 1].y)).toBeLessThan(1e-6);
    });
  });
});
