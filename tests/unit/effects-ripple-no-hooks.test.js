// F22: Ripple at defaults left S-hooks (~0.3 mm loops) at former grid vertices. The bezier fit allowed handles up to
// 3x their segment's chord, so a cubic could bulge past its next anchor and curl back. Handles are now capped
// (adaptive.fitMaxHandle), so a path whose source polyline does not loop never gets a loop from the fit.
const { loadVecturaRuntime } = require('../helpers/load-vectura-runtime');

const segInt = (a, b, c, d) => {
  const o = (p, q, r) => (q.x - p.x) * (r.y - p.y) - (q.y - p.y) * (r.x - p.x);
  return o(a, b, c) * o(a, b, d) < 0 && o(c, d, a) * o(c, d, b) < 0;
};
const loops = (poly, win = 40) => {
  for (let i = 0; i < poly.length - 1; i += 1) {
    for (let j = i + 2; j < poly.length - 1 && j < i + win; j += 1) if (segInt(poly[i], poly[i + 1], poly[j], poly[j + 1])) return true;
  }
  return false;
};
const flatten = (an) => {
  const poly = [];
  for (let i = 0; i < an.length - 1; i += 1) {
    const a = an[i]; const b = an[i + 1]; const c1 = a.out || a; const c2 = b.in || b;
    for (let k = 0; k <= 12; k += 1) {
      const t = k / 12; const s = 1 - t;
      poly.push({
        x: s * s * s * a.x + 3 * s * s * t * c1.x + 3 * s * t * t * c2.x + t * t * t * b.x,
        y: s * s * s * a.y + 3 * s * s * t * c1.y + 3 * s * t * t * c2.y + t * t * t * b.y,
      });
    }
  }
  return poly;
};

describe('Ripple fit has no S-hooks', () => {
  let runtime; let V;
  beforeAll(async () => { runtime = await loadVecturaRuntime(); V = runtime.window.Vectura; }, 120000);
  afterAll(() => runtime && runtime.cleanup());

  test('a default grid with default Ripple has no micro-loops the source lacked', () => {
    const e = new V.VectorEngine();
    const id = e.addLayer('grid');
    const layer = e.layers.find((l) => l.id === id);
    layer.params.seed = 1234;
    e.generate(id);
    const src = layer.paths.map((p) => { const q = p.map((pt) => ({ x: pt.x, y: pt.y })); q.meta = p.meta; return q; });
    const out = V.Effects.applyList(src, [V.Effects.create('ripple')], { anchor: { x: 105, y: 74 }, simplify: 0 });
    let tested = 0; let bad = 0;
    out.paths.forEach((path) => {
      const an = path.meta && path.meta.anchors;
      if (!an || loops(path)) return; // skip paths whose raw geometry already folds
      tested += 1;
      if (loops(flatten(an))) bad += 1;
    });
    expect(tested).toBeGreaterThan(10);
    expect(bad).toBe(0);
  }, 60000);
});
