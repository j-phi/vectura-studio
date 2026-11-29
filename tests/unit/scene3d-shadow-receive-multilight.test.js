/**
 * Flat faces: every shadow-casting light lands its own footprint (not only the first
 * non-ambient one), crossed hatch families split by the footprint too, and the ground
 * never gets a second (receiver) shadow path.
 */
const { loadVecturaRuntime } = require('../helpers/load-vectura-runtime');
const S = require('../helpers/shadow-receive-scene');

describe('shadow receive — multi-light, crosshatch, ground', () => {
  let runtime; let V; let render;
  beforeAll(async () => { runtime = await loadVecturaRuntime(); V = runtime.window.Vectura; render = S.makeRender(V); });
  afterAll(() => runtime.cleanup());

  const proj = (pt) => V.Scene3D.Scene.projectWorldPoint(pt, S.CAMERA, S.BOUNDS);
  const shadowCentre = (sun, planeY = 30, caster = { x: 0, y: 50, z: 0 }) => {
    const az = sun.azimuth * Math.PI / 180; const el = sun.elevation * Math.PI / 180;
    const tr = { x: -Math.cos(el) * Math.sin(az), y: -Math.sin(el), z: -Math.cos(el) * Math.cos(az) };
    const t = (planeY - caster.y) / tr.y;
    const w = { x: caster.x + tr.x * t, y: planeY, z: caster.z + tr.z * t };
    const c = proj(w); const e = proj({ ...w, x: w.x + 1 });
    return { c, r: 12 * Math.hypot(e.x - c.x, e.y - c.y) * 0.7 };
  };
  const inkIn = (paths, { c, r }) => paths.reduce((sum, q) => {
    const a = S.pts(q);
    for (let i = 1; i < a.length; i++) {
      const len = Math.hypot(a[i].x - a[i - 1].x, a[i].y - a[i - 1].y); const n = Math.max(1, Math.ceil(len / 0.1));
      let k = 0;
      for (let m = 0; m < n; m++) {
        const t = (m + 0.5) / n;
        if (Math.hypot(a[i - 1].x + (a[i].x - a[i - 1].x) * t - c.x, a[i - 1].y + (a[i].y - a[i - 1].y) * t - c.y) < r) k += 1;
      }
      sum += (len * k) / n;
    }
    return sum;
  }, 0);

  const sunA = { ...S.SUN, id: 'a', azimuth: 135 };
  const sunB = { ...S.SUN, id: 'b', azimuth: 315, intensity: 0.8 };
  const amb = { id: 'amb', type: 'ambient', intensity: 0.15, castShadows: false };

  [['two suns', [sunA, sunB]], ['ambient first', [amb, sunA, sunB]]].forEach(([name, lights]) => {
    test(`${name}: each light's shadow lands on the box top`, () => {
      const off = S.fillsOf(render({ receive: false, lights }), 'receiver');
      const on = S.fillsOf(render({ receive: true, lights }), 'receiver');
      [sunA, sunB].forEach((sun) => {
        const reg = shadowCentre(sun);
        expect(inkIn(on, reg)).toBeGreaterThan(inkIn(off, reg) * 1.4);
      });
    });
  });

  test('crosshatch: ON equals OFF away from the shadow and is denser inside it', () => {
    const style = { penId: null, mapper: 'crosshatch', params: { fillAngle: 0, fillDensity: 80, toneLaw: 'ladder' } };
    const reg = shadowCentre(S.SUN);
    const off = S.fillsOf(render({ receive: false, style }), 'receiver');
    const on = S.fillsOf(render({ receive: true, style }), 'receiver');
    const farR = { c: reg.c, r: reg.r * 3.7 };
    const total = (ps) => S.inkLength(ps);
    const outsideOff = total(off) - inkIn(off, farR);
    const outsideOn = total(on) - inkIn(on, farR);
    expect(outsideOff).toBeGreaterThan(50);
    expect(outsideOn).toBeCloseTo(outsideOff, 1);
    expect(inkIn(on, reg)).toBeGreaterThan(inkIn(off, reg) * 1.4);
  });

  ['additive', 'inverse'].forEach((mode) => {
    test(`ground (${mode} shadow mode): Receive ON adds no second ground path`, () => {
      const g = (receive) => render({ receive, ground: true, shadow: { shadowMode: mode } })
        .filter((q) => q.meta && q.meta.sceneTarget && q.meta.sceneTarget.objectId === 'ground');
      const off = g(false); const on = g(true);
      expect(off.length).toBeGreaterThan(0);
      expect(S.sig(on)).toBe(S.sig(off));
    });
  });
});
