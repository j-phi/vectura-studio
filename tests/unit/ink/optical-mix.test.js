const { loadFoundationModules } = require('../../helpers/load-foundation-modules');
const { imageFrom } = require('../../helpers/load-tone-styles');

const load = () => loadFoundationModules([
  'src/core/rng.js', 'src/config/fields.js', 'src/core/fields/field-map.js',
  'src/core/algorithms/image-source-util.js', 'src/config/tone.js', 'src/core/tone/tone-map.js',
  'src/core/tone/stroke-styles.js', 'src/core/tone/line-style-util.js',
  'src/config/ink-sets.js', 'src/core/ink-mix.js', 'src/core/tone/styles/optical-mix.js',
]);

const flat = (V, level, w = 40, h = 30) => V.ToneMap.fromImageData(
  imageFrom(32, 32, () => 1 - level), { x0: 0, y0: 0, widthMm: w, heightMm: h, cellSizeMm: 0.5 },
);
const length = (paths) => paths.reduce((s, p) => s + Math.hypot(p[1].x - p[0].x, p[1].y - p[0].y), 0);

describe('opticalmix coverage', () => {
  const V = load();
  const S = V.OpticalMix;
  it('each pen coverage is monotone in tone and pens start at spread * i / n', () => {
    for (let n = 1; n <= 5; n++) for (let i = 0; i < n; i++) {
      let prev = -1;
      for (let c = 0; c <= 1.0001; c += 0.05) {
        const v = S.coverageFor(c, i, n, 0.85);
        expect(v).toBeGreaterThanOrEqual(prev - 1e-12);
        prev = v;
      }
      expect(S.coverageFor(1, i, n, 0.85)).toBeCloseTo(1, 9);
      expect(S.coverageFor(0, i, n, 0.85)).toBe(0);
    }
    expect(S.coverageFor(0.2, 1, 2, 0.85)).toBe(0); // pen 1 of 2 starts at 0.425
  });
});

describe('opticalmix geometry', () => {
  const V = load();
  const gen = (level, params) => V.ToneStyles.generate('opticalmix', flat(V, level), { penWidthMm: 0.3, spacingMm: 1, pens: 3, ...params });

  it('ink length is monotone in tone (dither coverage)', () => {
    let prev = -1;
    [0, 0.1, 0.25, 0.4, 0.55, 0.7, 0.85, 1].forEach((level) => {
      const len = length(gen(level));
      expect(len).toBeGreaterThanOrEqual(prev - 1e-6);
      prev = len;
    });
    expect(length(gen(0))).toBe(0);
    expect(prev).toBeGreaterThan(0);
  });

  it('pen i hatches at base + 180 * i / n and carries its role', () => {
    const paths = gen(1, { pens: 3, angleDeg: 10 });
    const byRole = {};
    paths.forEach((p) => {
      const ang = ((Math.atan2(p[1].y - p[0].y, p[1].x - p[0].x) * 180 / Math.PI) % 180 + 180) % 180;
      (byRole[p.meta.role] = byRole[p.meta.role] || new Set()).add(Math.round(ang));
    });
    expect(Object.keys(byRole).sort()).toEqual(['accent', 'key', 'shadow']);
    expect([...byRole.key]).toEqual([10]);
    expect([...byRole.shadow]).toEqual([70]);
    expect([...byRole.accent]).toEqual([130]);
  });

  it('strokes are straight two-point lines inside the field, never closer than the pen clamp', () => {
    const paths = gen(1, { pens: 1, angleDeg: 0, spacingMm: 0.1, penWidthMm: 0.5 });
    paths.forEach((p) => {
      expect(p.length).toBe(2);
      expect(p[0].x).toBeGreaterThanOrEqual(-1e-6); expect(p[1].x).toBeLessThanOrEqual(40 + 1e-6);
    });
    const ys = [...new Set(paths.map((p) => Math.round(p[0].y * 1e4) / 1e4))].sort((a, b) => a - b);
    for (let i = 1; i < ys.length; i++) expect(ys[i] - ys[i - 1]).toBeGreaterThanOrEqual(0.5 * 1.5 - 1e-6);
  });

  it('pens=0 follows the sheet count', () => {
    V.SETTINGS = { pens: [{}, {}], inkMix: { count: 2 } };
    const roles = new Set(V.ToneStyles.generate('opticalmix', flat(V, 1), { penWidthMm: 0.3, spacingMm: 1, pens: 0 }).map((p) => p.meta.role));
    expect([...roles].sort()).toEqual(['key', 'shadow']);
  });

  it('names the Line Spacing control when the stroke budget runs out', () => {
    const paths = V.ToneStyles.generate('opticalmix', flat(V, 1, 400, 400), { penWidthMm: 0.05, spacingMm: 0.1, segmentMm: 0.2, pens: 5 });
    expect(paths.capped).toBe(true);
    expect(paths.notes[0].control).toBe('Line Spacing');
  });
});
