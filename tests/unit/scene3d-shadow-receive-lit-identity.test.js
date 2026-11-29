/**
 * With Receive ON, everything OUTSIDE the shadow footprint must be identical to
 * Receive OFF (same grader: rank grading + the narrow-facet grant), and inside the
 * footprint the receiver must be clearly denser.
 */
const { loadVecturaRuntime } = require('../helpers/load-vectura-runtime');
const S = require('../helpers/shadow-receive-scene');

describe('shadow receive — lit area identity and footprint visibility', () => {
  let runtime; let V; let render;
  beforeAll(async () => { runtime = await loadVecturaRuntime(); V = runtime.window.Vectura; render = S.makeRender(V); });
  afterAll(() => runtime.cleanup());

  // Analytic centre of the sphere's shadow on the box top plane (y = 30), sun az135/el55.
  const shadowCentreScreen = (sun, caster, planeY) => {
    const az = sun.azimuth * Math.PI / 180; const el = sun.elevation * Math.PI / 180;
    const travel = { x: -Math.cos(el) * Math.sin(az), y: -Math.sin(el), z: -Math.cos(el) * Math.cos(az) };
    const t = (planeY - caster.y) / travel.y;
    const w = { x: caster.x + travel.x * t, y: planeY, z: caster.z + travel.z * t };
    const proj = (pt) => V.Scene3D.Scene.projectWorldPoint(pt, S.CAMERA, S.BOUNDS);
    const c = proj(w);
    const e = proj({ x: w.x + 1, y: w.y, z: w.z });
    return { c, scale: Math.hypot(e.x - c.x, e.y - c.y) };
  };

  const segs = (paths) => paths.map((q) => S.pts(q)).filter((a) => a.length >= 2)
    .flatMap((a) => a.slice(1).map((pt, i) => [a[i], pt]));
  const distSegPoint = ([a, b], c) => {
    const dx = b.x - a.x; const dy = b.y - a.y; const l2 = dx * dx + dy * dy || 1e-9;
    const t = Math.max(0, Math.min(1, ((c.x - a.x) * dx + (c.y - a.y) * dy) / l2));
    return Math.hypot(a.x + dx * t - c.x, a.y + dy * t - c.y);
  };
  const key = ([a, b]) => [a, b].map((p) => `${p.x.toFixed(3)},${p.y.toFixed(3)}`).sort().join('|');

  const cases = {
    'default ladder': {},
    'tight 4-band ladder': { tone: { bands: 3, thresholds: [0.3, 0.6], ladder: [0.2, 0.55, 0.9] } },
  };
  Object.entries(cases).forEach(([name, extra]) => {
    test(`${name}: ON equals OFF outside the footprint, path for path`, () => {
      const { c, scale } = shadowCentreScreen(S.SUN, { x: 0, y: 50, z: 0 }, 30);
      const R = 12 * scale * 2.6;
      const far = (s) => distSegPoint(s, c) > R;
      const off = segs(S.fillsOf(render({ receive: false, ...extra }), 'receiver')).filter(far).map(key).sort();
      const on = segs(S.fillsOf(render({ receive: true, ...extra }), 'receiver')).filter(far).map(key).sort();
      expect(off.length).toBeGreaterThan(8);
      expect(on).toEqual(off);
    });
  });

  test('inside the footprint the receiver is clearly denser than with Receive OFF', () => {
    const { c, scale } = shadowCentreScreen(S.SUN, { x: 0, y: 50, z: 0 }, 30);
    const R = 12 * scale * 0.7;
    // Ink length lying inside the disc (segments sampled), not whole segments that merely pass by.
    const inkIn = (arr) => arr.reduce((sum, [a, b]) => {
      const len = Math.hypot(b.x - a.x, b.y - a.y); const n = Math.max(1, Math.ceil(len / 0.1));
      let k = 0;
      for (let i = 0; i < n; i++) {
        const t = (i + 0.5) / n;
        if (Math.hypot(a.x + (b.x - a.x) * t - c.x, a.y + (b.y - a.y) * t - c.y) < R) k += 1;
      }
      return sum + (len * k) / n;
    }, 0);
    const off = inkIn(segs(S.fillsOf(render({ receive: false }), 'receiver')));
    const on = inkIn(segs(S.fillsOf(render({ receive: true }), 'receiver')));
    expect(on).toBeGreaterThan(off * 1.5);
  });
});
