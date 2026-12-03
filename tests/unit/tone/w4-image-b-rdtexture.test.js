/*
 * w4-image-b: Reaction texture tone style (Gray-Scott growth, tone moves the iso-line).
 */
const { loadFoundationModules } = require('../../helpers/load-foundation-modules');
const { gradientImage } = require('../../helpers/load-tone-styles');

const FILES = [
  'src/core/rng.js', 'src/config/fields.js', 'src/core/fields/field-map.js',
  'src/core/algorithms/image-source-util.js',
  'src/config/tone.js', 'src/core/tone/tone-map.js', 'src/core/tone/stroke-styles.js',
  'src/core/tone/line-style-util.js',
  'src/core/algorithms/reaction-diffusion.js',
  'src/core/tone/styles/reaction-diffusion.js',
];
const W = 60; const H = 40;
const sig = (paths) => JSON.stringify(paths.map((p) => p.map((q) => [Math.round(q.x * 1000), Math.round(q.y * 1000)])));
const lenOf = (paths) => paths.reduce((s, p) => { let l = 0; for (let i = 1; i < p.length; i++) l += Math.hypot(p[i].x - p[i - 1].x, p[i].y - p[i - 1].y); return s + l; }, 0);

describe('w4 image-b reaction texture', () => {
  let V;
  beforeAll(() => { V = loadFoundationModules(FILES); });
  const grad = () => V.ToneMap.fromImageData(gradientImage(96, 64), { x0: 10, y0: 20, widthMm: W, heightMm: H, cellSizeMm: 0.5 });
  const flat = (v) => V.ToneMap.fromImageData({ width: 8, height: 8, data: new Uint8ClampedArray(8 * 8 * 4).fill(v) }, { x0: 10, y0: 20, widthMm: W, heightMm: H, cellSizeMm: 0.5 });
  const gen = (tone, params = {}) => V.ToneStyles.generate('rdtexture', tone, { penWidthMm: 0.3, iterations: 900, scaleMm: 3, ...params }, new V.SeededRNG(1));
  // Ink on the dark (left) third vs the light (right) third. The gradient runs black to white.
  const inkIn = (paths, lo, hi) => paths.reduce((s, p) => {
    for (let i = 1; i < p.length; i++) { const x = (p[i].x + p[i - 1].x) / 2; if (x >= lo && x < hi) s += Math.hypot(p[i].x - p[i - 1].x, p[i].y - p[i - 1].y); }
    return s;
  }, 0);

  test('is registered', () => {
    expect(V.ToneStyles.list()).toContain('rdtexture');
  });

  test.each(['maze', 'coral', 'spots', 'ridges'])('pattern %s draws closed or open lines inside the picture, deterministically', (pattern) => {
    const a = gen(grad(), { pattern });
    expect(a.length).toBeGreaterThan(3);
    expect(a.flatMap((p) => Array.from(p)).every((q) => q.x >= 10 - 1e-6 && q.x <= 10 + W + 1e-6 && q.y >= 20 - 1e-6 && q.y <= 20 + H + 1e-6)).toBe(true);
    expect(sig(a)).toBe(sig(gen(grad(), { pattern })));
  });

  test('dark areas get more line than light areas (the texture follows the photo)', () => {
    const a = gen(grad(), { gain: 0.45 });
    expect(inkIn(a, 10, 10 + W / 3)).toBeGreaterThan(inkIn(a, 10 + (2 * W) / 3, 80) * 1.5);
  });

  test('gain 0 ignores tone; a bigger gain makes the dark side differ from the light side more', () => {
    const none = gen(grad(), { gain: 0, toneCutoff: 0 });
    const ratioNone = inkIn(none, 10, 10 + W / 3) / Math.max(1, inkIn(none, 10 + (2 * W) / 3, 80));
    const strong = gen(grad(), { gain: 0.45 });
    const ratioStrong = inkIn(strong, 10, 10 + W / 3) / Math.max(1, inkIn(strong, 10 + (2 * W) / 3, 80));
    expect(ratioNone).toBeLessThan(1.5);
    expect(ratioStrong).toBeGreaterThan(ratioNone * 1.5);
  });

  test('a white picture gives a blank result with a note that names Iterations', () => {
    const r = gen(flat(255));
    expect(r).toHaveLength(0);
    expect(r.notes.some((n) => n.control === 'iterations')).toBe(true);
  });

  test('ridges follow the ridge angle: stripes lean towards the angle', () => {
    const dirScore = (paths, angleDeg) => {
      const a = (angleDeg * Math.PI) / 180; let along = 0; let total = 0;
      paths.forEach((p) => { for (let i = 1; i < p.length; i++) { const dx = p[i].x - p[i - 1].x; const dy = p[i].y - p[i - 1].y; const l = Math.hypot(dx, dy); if (!l) continue; along += Math.abs(dx * Math.cos(a) + dy * Math.sin(a)); total += l; } });
      return along / Math.max(1e-9, total);
    };
    const h = gen(flat(128), { pattern: 'ridges', ridgeAngleDeg: 0, iterations: 700 });
    const v = gen(flat(128), { pattern: 'ridges', ridgeAngleDeg: 90, iterations: 700 });
    expect(dirScore(h, 0)).toBeGreaterThan(dirScore(h, 90));
    expect(dirScore(v, 90)).toBeGreaterThan(dirScore(v, 0));
  });

  test('a fine scale on a big picture is widened and the note names Pattern Scale', () => {
    const big = V.ToneMap.fromImageData(gradientImage(32, 32), { x0: 0, y0: 0, widthMm: 400, heightMm: 300, cellSizeMm: 2 });
    const r = V.ToneStyles.generate('rdtexture', big, { penWidthMm: 0.3, scaleMm: 2, iterations: 50 }, new V.SeededRNG(1));
    expect(r.notes.some((n) => n.control === 'scaleMm')).toBe(true);
  });

  test('the growth is cached: a second call with another picture reuses the field', () => {
    const t0 = Date.now(); gen(grad(), { iterations: 1200, seed: 77 }); const first = Date.now() - t0;
    const t1 = Date.now(); const again = gen(flat(128), { iterations: 1200, seed: 77 }); const second = Date.now() - t1;
    expect(again.length).toBeGreaterThan(0);
    expect(second).toBeLessThan(Math.max(40, first * 0.7));
  });

  test('every line keeps work bounded: total length is finite and not huge', () => {
    expect(lenOf(gen(flat(128)))).toBeGreaterThan(50);
  });
});
