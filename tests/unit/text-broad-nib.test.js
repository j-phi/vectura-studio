/*
 * w3-lettering: broad-nib (parallel pen) mode. Pure nib geometry, text-layer stamping,
 * type size that follows the nib, and byte-identical output while the mode is off.
 */
const { loadVecturaRuntime } = require('../helpers/load-vectura-runtime');

describe('Broad-nib lettering', () => {
  let runtime; let V; let N;
  beforeAll(async () => {
    runtime = await loadVecturaRuntime();
    V = runtime.window.Vectura; N = V.TextNib;
  });
  afterAll(() => runtime.cleanup());

  const bounds = { width: 400, height: 300, m: 20, dW: 360, dH: 260, penWidth: 0.35 };
  const gen = (extra) => V.AlgorithmRegistry.text.generate(
    { ...V.ALGO_DEFAULTS.text, text: 'Hamburg nib', ...extra }, new V.SeededRNG(1), new V.SimpleNoise(1), bounds,
  );
  const plain = (paths) => JSON.stringify(paths.map((p) => p.map((pt) => [pt.x, pt.y])));

  test('defaults live in config and the mode is off', () => {
    const d = V.ALGO_DEFAULTS.text;
    expect([d.broadNib, d.nibWidth, d.nibAngle, d.nibPreview, d.nibSizeFollow]).toEqual([false, 2, 40, true, false]);
  });

  test('thickness: full width across the nib, hairline along it, 45 deg between', () => {
    const e = N.edge(40);
    expect(N.thickness(e.x, e.y, 2, 40)).toBeCloseTo(0, 9);
    expect(N.thickness(-e.x, -e.y, 2, 40)).toBeCloseTo(0, 9);
    expect(N.thickness(-e.y, e.x, 2, 40)).toBeCloseTo(2, 9); // perpendicular to the edge
    expect(N.thickness(1, 0, 2, 0)).toBeCloseTo(0, 9);
    expect(N.thickness(0, 1, 2, 0)).toBeCloseTo(2, 9);
    expect(N.thickness(1, 1, 2, 0)).toBeCloseTo(2 * Math.SQRT1_2, 9);
  });

  test('sweepPolygons: one quad per segment plus the touch-down bar, nib edge preserved', () => {
    const polys = N.sweepPolygons([{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 10 }], 4, 0);
    expect(polys.length).toBe(3);
    expect(polys[0][0].x).toBeCloseTo(-2, 9);
    expect(polys[0][1].x).toBeCloseTo(2, 9);
    expect(polys[0][0].y).toBeCloseTo(0, 9);
    // a 0 degree nib moving along x: the quad is a hairline (zero area)
    const area = (q) => Math.abs(q.reduce((s, a, i) => { const b = q[(i + 1) % q.length]; return s + a.x * b.y - b.x * a.y; }, 0) / 2);
    expect(area(polys[1])).toBeCloseTo(0, 9);
    expect(area(polys[2])).toBeCloseTo(4 * 10, 9); // moving down across a horizontal edge: full width
  });

  test('capHeightFor maps nib widths to mm and clamps', () => {
    expect(N.capHeightFor(2, 7)).toBe(14);
    expect(N.capHeightFor(1000, 7)).toBe(280);
  });

  test('specimen fan covers 0..165 deg and is thinnest along the nib angle', () => {
    const s = N.specimenPaths(3, 45);
    expect(s.length).toBe(12);
    const thinnest = s.reduce((a, b) => (b.thickness < a.thickness ? b : a));
    expect(thinnest.angle).toBe(45);
  });

  test('off by default: output is identical with and without the new params', () => {
    const base = gen({});
    const withParams = gen({ broadNib: false, nibWidth: 5, nibAngle: 10, nibSizeFollow: true });
    expect(plain(withParams)).toBe(plain(base));
    expect(base.some((p) => p.meta && p.meta.nib)).toBe(false);
  });

  test('on: geometry unchanged (centreline plots), every stroke carries meta.nib', () => {
    const base = gen({ fitToFrame: false, fontSize: 20 });
    const on = gen({ fitToFrame: false, fontSize: 20, broadNib: true, nibWidth: 2.5, nibAngle: 35 });
    expect(plain(on)).toBe(plain(base));
    expect(on.every((p) => p.meta && p.meta.nib && p.meta.nib.width === 2.5 && p.meta.nib.angle === 35)).toBe(true);
  });

  test('size follows the nib: cap height = capNibs x nib width, independent of fontSize', () => {
    const a = gen({ fitToFrame: false, fontSize: 10, text: 'H', broadNib: true, nibSizeFollow: true, nibWidth: 2, nibCapNibs: 7 });
    const b = gen({ fitToFrame: false, fontSize: 90, text: 'H', broadNib: true, nibSizeFollow: true, nibWidth: 2, nibCapNibs: 7 });
    const ref = gen({ fitToFrame: false, fontSize: 14, text: 'H' });
    expect(plain(a)).toBe(plain(b));
    expect(plain(a)).toBe(plain(ref));
    const c = gen({ fitToFrame: false, fontSize: 10, text: 'H', broadNib: true, nibSizeFollow: true, nibWidth: 4, nibCapNibs: 7 });
    const ref28 = gen({ fitToFrame: false, fontSize: 28, text: 'H' });
    expect(plain(c)).toBe(plain(ref28));
  });
});
