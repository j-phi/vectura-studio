// Haloed depth breaks: where a nearer roof lands edge to edge with a farther, lower surface on screen, the edge is a
// depth break (the faces do not meet in 3D). The far surface keeps a gap (haloGap mm) from the break: no hatch, no
// fill-library mark and no outline stub inside the strip. Fold edges (faces that meet in 3D) are untouched.
const { loadVecturaRuntime } = require('../helpers/load-vectura-runtime');

const clone = (v) => JSON.parse(JSON.stringify(v));
const BOUNDS = { width: 200, height: 140, m: 10, dW: 180, dH: 120, truncate: true };
// Far roof voxel (0,0,0). Near column (2,1,0)+(2,1,1): its top lands exactly on the lower-right edge of the far top
// (centres differ by (1,1) on the lattice, view-ray shift of one voxel along (1,1,1)).
const DEPTH_CELLS = [[0, 0, 0], [2, 1, 0], [2, 1, 1]];
const CUBE_CELLS = [[0, 0, 0]];
const C30 = Math.cos(Math.PI / 6);

describe('isoVoxel haloed depth breaks', () => {
  let rt;
  let V;
  beforeAll(async () => {
    rt = await loadVecturaRuntime();
    V = rt.window.Vectura;
  });
  afterAll(() => rt.cleanup());

  const run = (cells, ov = {}) => {
    const p = { ...clone(V.ALGO_DEFAULTS.isoVoxel), ...ov, seed: 5 };
    p._occupancyOverride = { n: 4, maxH: 3, cells };
    return V.AlgorithmRegistry.isoVoxel.generate(p, new V.SeededRNG(5), new V.SimpleNoise(5), BOUNDS);
  };
  const sig = (paths) => {
    let h = 0;
    paths.forEach((q) => q.forEach((pt) => { h = (h * 31 + Math.round(pt.x * 1000) * 7 + Math.round(pt.y * 1000)) % 1000000007; }));
    return `${paths.length}:${h}`;
  };
  // Geometry of the break edge on the far top: lattice edge (0,0)-(1,-1), far triangle (0,-2),(0,0),(1,-1).
  const geo = (paths) => {
    const { S, ox, oy } = paths.projection;
    const lat = (u, w) => ({ x: ox + u * C30 * S, y: oy + w * 0.5 * S });
    const A = lat(0, 0);
    const B = lat(1, -1);
    const T = lat(0, -2);
    const ex = B.x - A.x;
    const ey = B.y - A.y;
    const len = Math.hypot(ex, ey);
    const side = Math.sign(ex * (T.y - A.y) - ey * (T.x - A.x));
    // Perpendicular distance from the break line, positive on the far (T) side.
    const dist = (q) => (side * (ex * (q.y - A.y) - ey * (q.x - A.x))) / len;
    const along = (q) => ((q.x - A.x) * ex + (q.y - A.y) * ey) / (len * len);
    const inFar = (q) => {
      const tri = [lat(0, -2), lat(0, 0), lat(1, -1)];
      let sgn = 0;
      for (let i = 0; i < 3; i++) {
        const a = tri[i];
        const b = tri[(i + 1) % 3];
        const c = (b.x - a.x) * (q.y - a.y) - (b.y - a.y) * (q.x - a.x);
        if (!sgn) sgn = Math.sign((b.x - a.x) * (tri[(i + 2) % 3].y - a.y) - (b.y - a.y) * (tri[(i + 2) % 3].x - a.x));
        if (c * sgn < -1e-9) return false;
      }
      return true;
    };
    return { S, dist, along, inFar, lat };
  };
  // Samples of a path list (points, plus points along segments) inside the strip: far triangle, nearer than gap to the break.
  const inStrip = (paths, g, gap) => {
    let n = 0;
    paths.forEach((q) => {
      for (let i = 0; i < q.length; i++) {
        const a = q[i];
        const b = q[i + 1] || q[i];
        const steps = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / 0.05));
        for (let s = 0; s <= steps; s++) {
          const pt = { x: a.x + ((b.x - a.x) * s) / steps, y: a.y + ((b.y - a.y) * s) / steps };
          const al = g.along(pt);
          if (g.inFar(pt) && al > 0.02 && al < 0.98 && g.dist(pt) > 0.01 && g.dist(pt) < gap - 0.02) n++; // on the break itself (near-side hatch) does not count
        }
      }
    });
    return n;
  };

  it('haloGap is a registered default (0.8 mm)', () => {
    expect(V.ALGO_DEFAULTS.isoVoxel.haloGap).toBe(0.8);
  });

  it('(a) keeps base hatch of the far surface out of the strip', () => {
    const on = run(DEPTH_CELLS, { haloGap: 1 });
    const off = run(DEPTH_CELLS, { haloGap: 0 });
    const g = geo(on);
    const top = (paths) => paths.filter((q) => q.meta.kind === 'hatch' && q.meta.face === 'top');
    expect(inStrip(top(off), g, 1)).toBeGreaterThan(5); // the old output hatches right up to the break
    expect(inStrip(top(on), g, 1)).toBe(0);
    // The near roof still hatches to the edge: only the far side is cut.
    expect(top(on).length).toBeGreaterThan(0);
  });

  it('(a) keeps fill-library marks of the far surface out of the strip', () => {
    const style = { topFillStyle: 'dots', hatchSpacing: 0.5 };
    const on = run(DEPTH_CELLS, { ...style, haloGap: 1 });
    const off = run(DEPTH_CELLS, { ...style, haloGap: 0 });
    const g = geo(on);
    const lib = (paths) => paths.filter((q) => q.meta.fillStyle === 'dots');
    expect(inStrip(lib(off), g, 1)).toBeGreaterThan(0);
    expect(inStrip(lib(on), g, 1)).toBe(0);
    expect(lib(on).length).toBeGreaterThan(0);
  });

  it('(b) stops far-surface outline edges haloGap short of the break', () => {
    const gap = 1;
    const on = run(DEPTH_CELLS, { haloGap: gap });
    const off = run(DEPTH_CELLS, { haloGap: 0 });
    const g = geo(on);
    // The far top's upper-right silhouette edge (0,-2)-(1,-1) ends on the break at lattice point (1,-1).
    const P0 = g.lat(0, -2);
    const P1 = g.lat(1, -1);
    // Samples of outline paths that lie on the far edge (t in [0, 1] along P0 to P1); merged runs are sampled, not trusted.
    const D2 = (P1.x - P0.x) ** 2 + (P1.y - P0.y) ** 2;
    const edgeSamples = (paths) => {
      const out = [];
      paths.filter((q) => q.meta.kind === 'outline').forEach((q) => {
        const a = q[0];
        const b = q[1];
        const steps = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / 0.02));
        for (let s = 0; s <= steps; s++) {
          const pt = { x: a.x + ((b.x - a.x) * s) / steps, y: a.y + ((b.y - a.y) * s) / steps };
          const t = ((pt.x - P0.x) * (P1.x - P0.x) + (pt.y - P0.y) * (P1.y - P0.y)) / D2;
          const d = Math.hypot(pt.x - (P0.x + t * (P1.x - P0.x)), pt.y - (P0.y + t * (P1.y - P0.y)));
          if (d < 1e-6 && t >= -1e-6 && t < 1 - 1e-4) out.push({ pt, t });
        }
      });
      return out;
    };
    const endGap = (paths) => {
      const smp = edgeSamples(paths);
      const last = smp.reduce((m, s) => (s.t > m.t ? s : m), { t: -1 });
      return g.dist(last.pt);
    };
    expect(edgeSamples(off).length).toBeGreaterThan(0);
    expect(endGap(off)).toBeLessThan(0.05); // old output: the edge runs into the break
    expect(endGap(on)).toBeGreaterThan(gap - 0.03);
    expect(endGap(on)).toBeLessThan(gap + 0.03);
    // The break edge itself is drawn in full.
    const A = g.lat(0, 0);
    const B = g.lat(1, -1);
    const full = on.filter((q) => q.meta.kind === 'outline' && [q[0], q[1]].every((pt) => Math.abs(g.dist(pt)) < 1e-6) && Math.min(g.along(q[0]), g.along(q[1])) < 0.01 && Math.max(g.along(q[0]), g.along(q[1])) > 0.99);
    expect(full.length).toBeGreaterThan(0);
    expect(Math.hypot(A.x - B.x, A.y - B.y)).toBeGreaterThan(1);
  });

  it('(e) clears the far surface around the ends of the break, not only inside the far triangle', () => {
    const gap = 1.2;
    const ov = { hatchSpacing: 0.4 };
    const on = run(DEPTH_CELLS, { ...ov, haloGap: gap });
    const off = run(DEPTH_CELLS, { ...ov, haloGap: 0 });
    const g = geo(on);
    const A = g.lat(0, 0);
    const B = g.lat(1, -1);
    // Far top rhombus: the far triangle (0,-2),(0,0),(1,-1) plus its mirror (0,-2),(0,0),(-1,-1).
    const inTri = (q, tri) => {
      let sgn = 0;
      for (let i = 0; i < 3; i++) {
        const a = tri[i];
        const b = tri[(i + 1) % 3];
        const c = tri[(i + 2) % 3];
        if (!sgn) sgn = Math.sign((b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x));
        if (((b.x - a.x) * (q.y - a.y) - (b.y - a.y) * (q.x - a.x)) * sgn < -1e-9) return false;
      }
      return true;
    };
    const mirror = [g.lat(0, -2), g.lat(0, 0), g.lat(-1, -1)];
    const inRhombus = (q) => g.inFar(q) || inTri(q, mirror);
    const segDist = (q) => {
      const ex = B.x - A.x;
      const ey = B.y - A.y;
      const t = Math.max(0, Math.min(1, ((q.x - A.x) * ex + (q.y - A.y) * ey) / (ex * ex + ey * ey)));
      return Math.hypot(q.x - (A.x + t * ex), q.y - (A.y + t * ey));
    };
    // Smallest distance from the break segment of any far-top hatch sample (near-roof hatch on the line itself is skipped).
    const minDist = (paths) => {
      let m = Infinity;
      paths.filter((q) => q.meta.kind === 'hatch' && q.meta.face === 'top').forEach((q) => {
        for (let i = 0; i + 1 < q.length; i++) {
          const a = q[i];
          const b = q[i + 1];
          const steps = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / 0.05));
          for (let s = 0; s <= steps; s++) {
            const pt = { x: a.x + ((b.x - a.x) * s) / steps, y: a.y + ((b.y - a.y) * s) / steps };
            if (g.dist(pt) > 0.01 && inRhombus(pt)) m = Math.min(m, segDist(pt));
          }
        }
      });
      return m;
    };
    expect(minDist(off)).toBeLessThan(0.5 * gap);
    // The cut is exact (box clip), so only sampling slack is allowed. Before the end clip, hatch in the mirror triangle
    // reached about 0.9 * gap from the end point (0,0).
    expect(minDist(on)).toBeGreaterThanOrEqual(0.97 * gap);
  });

  it('(c) leaves fold edges and break-free scenes untouched', () => {
    expect(sig(run(CUBE_CELLS, { haloGap: 0.8 }))).toBe(sig(run(CUBE_CELLS, { haloGap: 0 })));
    const on = run(DEPTH_CELLS, { haloGap: 1 });
    const off = run(DEPTH_CELLS, { haloGap: 0 });
    const left = (paths) => paths.filter((q) => q.meta.kind === 'hatch' && q.meta.face === 'left');
    expect(sig(left(on))).toBe(sig(left(off)));
  });

  it('(d) haloGap 0 reproduces the pre-halo output exactly', () => {
    expect(sig(run(DEPTH_CELLS, { haloGap: 0 }))).toBe('203:259321620');
  });
});
