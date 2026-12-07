// w5 U2: Isometric Voxel Field shading on the exact isometric triangle lattice.
// One light model: same orientation -> same tone, exact cast shadows, one shadow overlay, exact edges.
// `params._occupancyOverride = { n, maxH, cells: [[x, y, z], ...] }` is a TEST-ONLY hook honoured by the generator.
const { loadVecturaRuntime } = require('../helpers/load-vectura-runtime');

const clone = (v) => JSON.parse(JSON.stringify(v));
const BOUNDS = { width: 200, height: 140, m: 10, dW: 180, dH: 120, truncate: true };
const C30 = Math.cos(Math.PI / 6);
const DEG = Math.PI / 180;
const TONE_EVERY = [0, 3, 2, 1];

describe('isoVoxel shading model (w5 U2)', () => {
  let rt;
  let V;
  beforeAll(async () => {
    rt = await loadVecturaRuntime();
    V = rt.window.Vectura;
  });
  afterAll(() => rt.cleanup());

  const run = (ov = {}) => {
    const p = { ...clone(V.ALGO_DEFAULTS.isoVoxel), ...ov, seed: 5 };
    return V.AlgorithmRegistry.isoVoxel.generate(p, new V.SeededRNG(5), new V.SimpleNoise(5), BOUNDS);
  };
  const of = (paths, kind) => paths.filter((p) => p.meta && p.meta.kind === kind);
  const mid = (p) => ({ x: (p[0].x + p[1].x) / 2, y: (p[0].y + p[1].y) / 2 });
  const len = (p) => Math.hypot(p[1].x - p[0].x, p[1].y - p[0].y);
  const angle = (p) => {
    const a = (Math.atan2(p[1].y - p[0].y, p[1].x - p[0].x) * 180) / Math.PI;
    return ((a % 180) + 180) % 180;
  };
  const near = (a, b) => Math.min(Math.abs(a - b), 180 - Math.abs(a - b)) < 0.6;
  const lightVec = (bearingDeg, elevDeg) => {
    const b = bearingDeg * DEG;
    const e = elevDeg * DEG;
    const lsx = Math.sin(b);
    const lsy = -Math.cos(b);
    let la = (lsx / C30 + 2 * lsy) / 2;
    let lb = (2 * lsy - lsx / C30) / 2;
    const h = Math.hypot(la, lb);
    la /= h;
    lb /= h;
    return [Math.cos(e) * la, Math.cos(e) * lb, Math.sin(e)];
  };
  const cellsOf = ({ occ, n, maxH }) => {
    const out = [];
    for (let z = 0; z < maxH; z++) for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (occ[(z * n + y) * n + x]) out.push([x, y, z]);
    return out;
  };
  const makeProj = (paths) => {
    const { S, ox, oy } = paths.projection;
    return (x, y, z) => ({ x: ox + (x - y) * C30 * S, y: oy + ((x + y) * 0.5 - z) * S });
  };
  const inPoly = (pt, poly, shrink = 0) => {
    let sign = 0;
    for (let i = 0; i < poly.length; i++) {
      const a = poly[i];
      const b = poly[(i + 1) % poly.length];
      const ex = b.x - a.x;
      const ey = b.y - a.y;
      const c = (ex * (pt.y - a.y) - ey * (pt.x - a.x)) / Math.hypot(ex, ey);
      if (Math.abs(c) <= shrink) return false;
      const s = c > 0 ? 1 : -1;
      if (sign && s !== sign) return false;
      sign = s;
    }
    return true;
  };

  test('a: same orientation draws the same tone (no face jumps to full tone in shadow)', () => {
    const paths = run({ castShadow: true, shadeFaces: true, outline: false, topFill: 1, leftFill: 2, rightFill: 2, hatchSpacing: 1.4 });
    const spacing = 1.4;
    const fills = { top: 1, left: 2, right: 2 };
    const ang = { top: 0, left: 90, right: 30 };
    const base = of(paths, 'hatch');
    expect(base.length).toBeGreaterThan(100);
    const seen = new Set();
    base.forEach((p) => {
      const cls = p.meta.face;
      seen.add(cls);
      expect(near(angle(p), ang[cls]), `${cls} angle`).toBe(true);
      const a = ang[cls] * DEG;
      const k = (p[0].x * -Math.sin(a) + p[0].y * Math.cos(a)) / spacing;
      expect(Math.abs(k - Math.round(k)), `${cls} lattice`).toBeLessThan(1e-4);
      const every = TONE_EVERY[fills[cls]];
      expect(((Math.round(k) % every) + every) % every, `${cls} tone every ${every}`).toBe(0);
    });
    expect(seen.size).toBe(3);
  });

  describe('exact cast shadow on a face (column beside a slab)', () => {
    const cells = [];
    for (let x = 0; x < 6; x++) for (let y = 0; y < 6; y++) cells.push([x, y, 0]);
    for (let z = 1; z <= 4; z++) cells.push([2, 2, z]);
    const BEARING = 270;
    const ELEV = 30;
    const paths = () => run({
      _occupancyOverride: { n: 6, maxH: 6, cells }, mode: 'noise', outline: false, castShadow: false, shadeFaces: true,
      lightAzimuth: BEARING, lightElevation: ELEV, hatchMode: 'perFace', topFill: 0, leftFill: 0, rightFill: 0, hatchSpacing: 0.5, sizePct: 90, crossHatch: 'off',
    });

    test('b: the column shades part of a slab top face, not all of it', () => {
      const out = paths();
      const shadow = of(out, 'shadow').filter((p) => p.meta.on === 'top');
      expect(shadow.length).toBeGreaterThan(3);
      const proj = makeProj(out);
      const L = lightVec(BEARING, ELEV);
      const occ = new Set(cells.map((c) => c.join(',')));
      const truthShadow = (px, py, pz) => {
        let x = px; let y = py; let z = pz + 1e-6;
        for (let i = 0; i < 400; i++) {
          x += L[0] * 0.02; y += L[1] * 0.02; z += L[2] * 0.02;
          if (z >= 6) return false;
          if (occ.has(`${Math.floor(x)},${Math.floor(y)},${Math.floor(z)}`)) return true;
        }
        return false;
      };
      let partial = 0;
      for (let fx = 0; fx < 6; fx++) {
        for (let fy = 0; fy < 6; fy++) {
          if ((fx === 2 && fy === 2)) continue;
          // Top face of slab voxel (fx, fy, 0) at plane z = 1 (skip faces covered by the column).
          if (occ.has(`${fx},${fy},1`)) continue;
          let inS = 0; const N = 12;
          for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) if (truthShadow(fx + (i + 0.5) / N, fy + (j + 0.5) / N, 1)) inS++;
          const frac = inS / (N * N);
          if (frac < 0.3 || frac > 0.7) continue;
          const poly = [proj(fx, fy, 1), proj(fx + 1, fy, 1), proj(fx + 1, fy + 1, 1), proj(fx, fy + 1, 1)];
          const onFace = shadow.filter((p) => inPoly(mid(p), poly, 1e-4));
          // Not the whole face: fewer shadow segments than a fully shaded face, and at least one.
          const fullFace = (Math.abs(poly[0].x - poly[2].x) + Math.abs(poly[0].y - poly[2].y)) / 0.5;
          expect(onFace.length, `face ${fx},${fy}`).toBeGreaterThan(0);
          expect(onFace.length, `face ${fx},${fy}`).toBeLessThan(fullFace);
          // Every segment midpoint lies in true shadow.
          onFace.filter((p) => len(p) > 1).forEach((p) => { // tiny slivers sit on the shadow boundary
            const m = mid(p);
            // invert the face affine map: m = proj(fx + a, fy + b, 1)
            const dx = (m.x - proj(fx, fy, 1).x) / (C30 * out.projection.S);
            const dy = (m.y - proj(fx, fy, 1).y) / out.projection.S;
            const a = (dx / 1 + 2 * dy) / 2;
            const b = (2 * dy - dx) / 2;
            expect(truthShadow(fx + a, fy + b, 1), `midpoint on face ${fx},${fy}`).toBe(true);
          });
          partial++;
        }
      }
      expect(partial).toBeGreaterThan(0);
    });
  });

  test('c: ground shadow never lies inside the block silhouette', () => {
    const paths = run({ mode: 'radial', gridSize: 8, maxHeight: 8, castShadow: true, outline: false, hatchSpacing: 0.6, lightAzimuth: 300, lightElevation: 25 });
    const ground = of(paths, 'shadow').filter((p) => p.meta.on === 'ground');
    expect(ground.length).toBeGreaterThan(10);
    const proj = makeProj(paths);
    const hexes = cellsOf(paths.occupancy).map(([x, y, z]) => [proj(x, y, z + 1), proj(x + 1, y, z + 1), proj(x + 1, y, z), proj(x + 1, y + 1, z), proj(x, y + 1, z), proj(x, y + 1, z + 1)]);
    const margin = 1e-3 * paths.projection.S;
    ground.forEach((p) => {
      const m = mid(p);
      hexes.forEach((h) => expect(inPoly(m, h, margin)).toBe(false));
    });
  });

  describe('d: exact edges', () => {
    const edges = (cells, n = 4) => run({
      _occupancyOverride: { n, maxH: 3, cells }, outline: true, castShadow: false, shadeFaces: false, topFill: 0, leftFill: 0, rightFill: 0,
    });
    test('one voxel has 9 outline edges (6 silhouette + 3 inner)', () => {
      expect(of(edges([[1, 1, 0]]), 'outline').length).toBe(9);
    });
    test('flush voxels: no shared edge, no duplicate or touching collinear segments', () => {
      const out = edges([[1, 1, 0], [2, 1, 0]]);
      const ol = of(out, 'outline');
      const proj = makeProj(out);
      const e0 = proj(2, 1, 1);
      const e1 = proj(2, 2, 1);
      const m = { x: (e0.x + e1.x) / 2, y: (e0.y + e1.y) / 2 };
      ol.forEach((p) => {
        const dx = p[1].x - p[0].x; const dy = p[1].y - p[0].y;
        const d = Math.abs(dx * (m.y - p[0].y) - dy * (m.x - p[0].x)) / Math.hypot(dx, dy);
        const t = ((m.x - p[0].x) * dx + (m.y - p[0].y) * dy) / (dx * dx + dy * dy);
        expect(d < 1e-4 && t > 0 && t < 1, 'shared flush edge drawn').toBe(false);
      });
      for (let i = 0; i < ol.length; i++) {
        for (let j = i + 1; j < ol.length; j++) {
          if (!near(angle(ol[i]), angle(ol[j]))) continue;
          const dx = ol[i][1].x - ol[i][0].x; const dy = ol[i][1].y - ol[i][0].y;
          const l = Math.hypot(dx, dy);
          const off = Math.abs(dx * (ol[j][0].y - ol[i][0].y) - dy * (ol[j][0].x - ol[i][0].x)) / l;
          if (off > 1e-4) continue;
          const t = (q) => ((q.x - ol[i][0].x) * dx + (q.y - ol[i][0].y) * dy) / l;
          const a0 = Math.min(t(ol[j][0]), t(ol[j][1]));
          const a1 = Math.max(t(ol[j][0]), t(ol[j][1]));
          const gap = Math.max(a0 - l, -a1);
          expect(gap, `collinear segments ${i},${j} overlap or touch`).toBeGreaterThan(1e-4);
        }
      }
    });
  });

  test('e: base hatch lies on the visible face (never inside a nearer face)', () => {
    const paths = run({ outline: false, castShadow: false, hatchSpacing: 0.8 });
    const proj = makeProj(paths);
    const S = paths.projection.S;
    const cells = cellsOf(paths.occupancy);
    const hexes = cells.map(([x, y, z]) => ({ x, y, z, sum: x + y + z, c: proj(x + 1, y + 1, z + 1), hex: [proj(x, y, z + 1), proj(x + 1, y, z + 1), proj(x + 1, y, z), proj(x + 1, y + 1, z), proj(x, y + 1, z), proj(x, y + 1, z + 1)] }));
    const base = of(paths, 'hatch');
    expect(base.length).toBeGreaterThan(200);
    let checked = 0;
    base.forEach((p) => {
      const m = mid(p);
      let best = null;
      hexes.forEach((h) => {
        if (inPoly(m, h.hex, 1e-3 * S) && (!best || h.sum > best.sum)) best = h;
      });
      if (!best) return;
      const dx = (m.x - best.c.x) / (C30 * S);
      const dy = (m.y - best.c.y) / S;
      const cls = dy < -Math.abs(dx) * 0.5 ? 'top' : dx > 0 ? 'right' : 'left';
      if (Math.abs(dy + Math.abs(dx) * 0.5) < 2e-3 || Math.abs(dx) < 2e-3) return;
      expect(p.meta.face).toBe(cls);
      checked++;
    });
    expect(checked).toBeGreaterThan(100);
  });
});
