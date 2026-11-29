/** Footprint rulings must never leave the receiving face (low sun, grazing footprints). */
const { loadVecturaRuntime } = require('../helpers/load-vectura-runtime');
const S = require('../helpers/shadow-receive-scene');

describe('shadow receive — no ink outside the receiving box', () => {
  let runtime; let V; let render;
  beforeAll(async () => { runtime = await loadVecturaRuntime(); V = runtime.window.Vectura; render = S.makeRender(V); });
  afterAll(() => runtime.cleanup());

  const hullOf = (pts) => {
    const cr = (o, a, b) => (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);
    const sorted = pts.slice().sort((a, b) => a.x - b.x || a.y - b.y);
    const lo = []; sorted.forEach((p) => { while (lo.length >= 2 && cr(lo[lo.length - 2], lo[lo.length - 1], p) <= 0) lo.pop(); lo.push(p); });
    const up = []; sorted.slice().reverse().forEach((p) => { while (up.length >= 2 && cr(up[up.length - 2], up[up.length - 1], p) <= 0) up.pop(); up.push(p); });
    return lo.slice(0, -1).concat(up.slice(0, -1));
  };
  const silhouette = () => {
    const proj = (pt) => V.Scene3D.Scene.projectWorldPoint(pt, S.CAMERA, S.BOUNDS);
    const corners = [];
    [0, 30].forEach((y) => [-35, 35].forEach((x) => [-35, 35].forEach((z) => corners.push(proj({ x, y, z })))));
    return hullOf(corners);
  };
  const depth = (H, pt) => {
    let m = Infinity;
    for (let i = 0; i < H.length; i++) {
      const a = H[i]; const b = H[(i + 1) % H.length];
      m = Math.min(m, ((b.x - a.x) * (pt.y - a.y) - (b.y - a.y) * (pt.x - a.x)) / Math.hypot(b.x - a.x, b.y - a.y));
    }
    return m;
  };

  [8, 12, 20, 30, 55].forEach((elevation) => {
    test(`elevation ${elevation}: every Receive ON fill point lies inside the box silhouette`, () => {
      const H = silhouette();
      const lights = [{ ...S.SUN, elevation }];
      const on = S.fillsOf(render({ receive: true, lights }), 'receiver');
      const off = S.fillsOf(render({ receive: false, lights }), 'receiver');
      expect(on.length).toBeGreaterThan(0);
      const worst = (ps) => Math.min(...ps.flatMap((q) => S.pts(q).map((pt) => depth(H, pt))));
      expect(worst(off)).toBeGreaterThan(-0.3);   // anti-vacuity: the OFF drawing is inside
      expect(worst(on)).toBeGreaterThan(-0.3);
    });
  });
});
