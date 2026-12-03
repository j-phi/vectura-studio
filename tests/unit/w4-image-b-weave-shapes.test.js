/*
 * w4-image-b: Weave wave shapes (sine / triangle / sawtooth / square / small loops), spiral layout with a movable
 * centre, and the optional second perpendicular set. Default output must not change.
 */
const crypto = require('crypto');
const { loadFoundationModules } = require('../helpers/load-foundation-modules');

const FILES = ['src/core/algorithms/image-source-util.js', 'src/core/algorithms/image-weave.js'];
const bounds = { width: 400, height: 400, m: 20, dW: 360, dH: 360 };
const base = { lineCount: 160, lineAngle: 0, amplitude: 1.4, frequency: 5000, detail: 72, continuity: 'none', drawWhiteAreas: true };
const hash = (paths) => crypto.createHash('sha1')
  .update(JSON.stringify(paths.map((p) => p.map((q) => [Math.round(q.x * 1000), Math.round(q.y * 1000)])))).digest('hex');

describe('w4 image-b weave shapes', () => {
  let V;
  beforeAll(() => { V = loadFoundationModules(FILES); });
  const gen = (extra = {}) => V.AlgorithmRegistry.imageWeave.generate({ ...base, ...extra }, null, null, bounds);
  // A flat black picture: darkness 1 everywhere, so the wave offset equals amplitude * unit wave.
  const black = (id = 'w4-black') => {
    const w = 8; const h = 8; const data = new Uint8ClampedArray(w * h * 4);
    for (let i = 0; i < w * h; i++) { data[i * 4 + 3] = 255; }
    V.ImageSource.store[id] = { width: w, height: h, data };
    return { imageId: id, imageSrc: 'x' };
  };

  test('default output is unchanged (pinned from the pre-wave-4 engine)', () => {
    expect(hash(gen())).toBe('ea255a1fa9b1ecdb5f0e16ba425d0f49b2349163');
    expect(hash(gen({ continuity: 'single' }))).toBe('cca6409153a9f0d14b1967bc4b09345ceb716ebd');
    expect(hash(gen({ continuity: 'double' }))).toBe('7aa6325124d5d8d6ada42d64f8fef404d11efe25');
    expect(hash(gen({ lineAngle: 30, drawWhiteAreas: false }))).toBe('f1539ad93e124c725b28abe8df865e2da5d12df5');
  });

  test('explicit sine and rows equal the defaults', () => {
    expect(hash(gen({ waveShape: 'sine', weaveLayout: 'rows', crossSet: false }))).toBe(hash(gen()));
  });

  test('each shape draws a different line, with the same row count', () => {
    const sigs = ['sine', 'triangle', 'sawtooth', 'square', 'loops'].map((s) => gen({ waveShape: s }));
    expect(new Set(sigs.map(hash)).size).toBe(5);
    sigs.forEach((r) => expect(r.length).toBe(sigs[0].length));
  });

  test('waves stay inside the amplitude; square reaches both extremes, triangle ramps between', () => {
    const pic = black();
    const spread = (shape) => {
      const row = gen({ ...pic, lineCount: 10, amplitude: 2, waveShape: shape, frequency: 600, detail: 100, lineAngle: 0 })[4];
      const ys = row.map((q) => q.y);
      const mid = (Math.max(...ys) + Math.min(...ys)) / 2;
      return { ys, mid, max: Math.max(...ys) - mid, min: mid - Math.min(...ys) };
    };
    const sq = spread('square'); const tri = spread('triangle'); const saw = spread('sawtooth');
    [sq, tri, saw].forEach((s) => { expect(s.max).toBeLessThanOrEqual(2 + 1e-6); expect(s.min).toBeLessThanOrEqual(2 + 1e-6); });
    // Square: most samples sit at an extreme. Triangle: samples spread through the middle too.
    const nearEdge = (s) => s.ys.filter((y) => Math.abs(Math.abs(y - s.mid) - 2) < 0.2).length / s.ys.length;
    expect(nearEdge(sq)).toBeGreaterThan(0.6);
    expect(nearEdge(tri)).toBeLessThan(0.4);
    expect(saw.max).toBeGreaterThan(1.5);
  });

  test('small loops fold the line back on itself along the row; sine never does', () => {
    const pic = black();
    const backwards = (shape) => {
      const row = gen({ ...pic, lineCount: 10, amplitude: 1.5, waveShape: shape, frequency: 600, detail: 100, lineAngle: 0 })[4];
      let n = 0; for (let i = 1; i < row.length; i++) if (row[i].x < row[i - 1].x - 1e-9) n++;
      return n;
    };
    expect(backwards('loops')).toBeGreaterThan(5);
    expect(backwards('sine')).toBe(0);
  });

  test('second perpendicular set doubles the lines and the new set runs at right angles', () => {
    const one = gen({ lineCount: 30 });
    const two = gen({ lineCount: 30, crossSet: true });
    expect(two.length).toBe(one.length * 2);
    const second = two.slice(one.length);
    const spanX = (ps) => Math.max(...ps.flatMap((p) => p.map((q) => q.x))) - Math.min(...ps.flatMap((p) => p.map((q) => q.x)));
    const avgW = (ps) => ps.reduce((s, p) => s + (Math.max(...p.map((q) => q.x)) - Math.min(...p.map((q) => q.x))), 0) / ps.length;
    const avgH = (ps) => ps.reduce((s, p) => s + (Math.max(...p.map((q) => q.y)) - Math.min(...p.map((q) => q.y))), 0) / ps.length;
    expect(avgW(one)).toBeGreaterThan(avgH(one) * 3);
    expect(avgH(second)).toBeGreaterThan(avgW(second) * 3);
    expect(spanX(one)).toBeGreaterThan(100);
  });

  test('spiral: one connected line with Continuity Single, arms wind outward from the centre', () => {
    const pic = black();
    const r = gen({ ...pic, weaveLayout: 'spiral', lineCount: 40, continuity: 'single', amplitude: 0.4, frequency: 800 });
    expect(r).toHaveLength(1);
    expect(r[0].length).toBeGreaterThan(2000);
    // Radius from the picture centre grows along the line.
    const d = (q) => Math.hypot(q.x - 200, q.y - 200);
    const pts = r[0];
    expect(d(pts[Math.floor(pts.length * 0.9)])).toBeGreaterThan(d(pts[Math.floor(pts.length * 0.2)]));
  });

  test('spiral centre moves with Spiral Centre X / Y', () => {
    const pic = black();
    const first = (cxu, cyu) => gen({ ...pic, weaveLayout: 'spiral', lineCount: 40, continuity: 'single', amplitude: 0, spiralCenterX: cxu, spiralCenterY: cyu })[0][0];
    const a = first(0.5, 0.5); const b = first(0.2, 0.8);
    expect(a.x).toBeCloseTo(200, 0); expect(a.y).toBeCloseTo(200, 0);
    expect(b.x).toBeCloseTo(20 + 360 * 0.2, 0); expect(b.y).toBeCloseTo(20 + 360 * 0.8, 0);
  });

  test('a spiral that needs too many points names the slider to lower', () => {
    gen({ lineCount: 1000, weaveLayout: 'spiral', detail: 100, frequency: 10000 });
    const n = V.AlgorithmRegistry.imageWeave.noticeForParams({ ...base, lineCount: 1000, weaveLayout: 'spiral', detail: 100, frequency: 10000 });
    expect(n && n.message).toMatch(/Lines|Detail/);
    expect(V.AlgorithmRegistry.imageWeave.noticeForParams({ ...base, weaveLayout: 'rows' })).toBeNull();
  });
});
