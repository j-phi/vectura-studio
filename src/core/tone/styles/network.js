/**
 * ToneStyles "network" — Point-network marks. One tone-weighted point set (the stipple sampler: dark = dense)
 * is joined in one of four ways:
 *
 *   mode 'voronoi'  walls between neighbouring points (dual of the Delaunay mesh), clipped to the picture
 *   mode 'delaunay' the triangle mesh; edges longer than Link Limit x the local point radius are dropped
 *   mode 'mst'      minimum spanning branches; links longer than the limit are cut, so the tree breaks into twigs
 *   mode 'route'    one nearest-neighbour route tidied by 2-opt; hops longer than the limit start a new stroke
 *
 * `loops` adds a small circle round each point (Delaunay / MST edges stop at the loop). Points keep at least the
 * pen gap (plus loop width) apart. The point count is capped (Max Points); the note names Point Spacing.
 * Deterministic from the rng. Uses ToneStyles.poissonPoints (stipple.js).
 */
(function registerNetworkStyle(root) {
  'use strict';

  const Vectura = (root.Vectura = root.Vectura || {});
  const ToneStyles = Vectura.ToneStyles;
  const U = Vectura.ToneLineUtil;
  if (!ToneStyles || !U) return;
  const { clamp, num } = U;
  const TAU = Math.PI * 2;

  const DEFAULTS = {
    mode: 'voronoi',
    spacingMm: 2.2, // point distance at full ink
    sparseFactor: 3, // distance at the lightest inked tone = spacing x this
    linkFactor: 2.2, // links longer than this x the local point radius are cut
    loops: false, // small circle round each point
    loopMm: 0.5, // loop radius
    tidyEffort: 40, // route mode: 2-opt passes = effort / 10
    toneCutoff: 0.05,
    penWidthMm: 0.3,
    maxPoints: 3500,
  };

  const mulberry32 = (seed) => {
    let a = (seed >>> 0) || 1;
    return () => {
      a = (a + 0x6D2B79F5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  };

  /** Bowyer-Watson. Returns { tris: [{a,b,c,cx,cy}], n } with indices >= n being the super triangle. */
  const delaunay = (pts) => {
    const n = pts.length;
    let x0 = Infinity; let y0 = Infinity; let x1 = -Infinity; let y1 = -Infinity;
    for (const q of pts) { x0 = Math.min(x0, q[0]); y0 = Math.min(y0, q[1]); x1 = Math.max(x1, q[0]); y1 = Math.max(y1, q[1]); }
    const d = Math.max(x1 - x0, y1 - y0, 1) * 30; const mx = (x0 + x1) / 2; const my = (y0 + y1) / 2;
    const vx = pts.map((q) => q[0]).concat([mx - d, mx, mx + d]);
    const vy = pts.map((q) => q[1]).concat([my - d, my + d, my - d]);
    const make = (a, b, c) => {
      const ax = vx[a]; const ay = vy[a]; const bx = vx[b] - ax; const by = vy[b] - ay; const cx = vx[c] - ax; const cy = vy[c] - ay;
      const D = 2 * (bx * cy - by * cx);
      if (Math.abs(D) < 1e-12) return { a, b, c, cx: ax, cy: ay, r2: Infinity };
      const b2 = bx * bx + by * by; const c2 = cx * cx + cy * cy;
      const ux = (cy * b2 - by * c2) / D; const uy = (bx * c2 - cx * b2) / D;
      return { a, b, c, cx: ax + ux, cy: ay + uy, r2: ux * ux + uy * uy };
    };
    let tris = [make(n, n + 1, n + 2)];
    for (let i = 0; i < n; i++) {
      const px = vx[i]; const py = vy[i];
      const keep = []; const edges = new Map();
      for (const t of tris) {
        const dx = px - t.cx; const dy = py - t.cy;
        if (dx * dx + dy * dy < t.r2 * (1 + 1e-12)) {
          for (const [u, v] of [[t.a, t.b], [t.b, t.c], [t.c, t.a]]) {
            const k = u < v ? `${u}_${v}` : `${v}_${u}`;
            if (edges.has(k)) edges.delete(k); else edges.set(k, [u, v]);
          }
        } else keep.push(t);
      }
      for (const [u, v] of edges.values()) keep.push(make(i, u, v));
      tris = keep;
    }
    return { tris, n };
  };

  /** Join segments [ax,ay,bx,by] into polylines, continuing as straight as possible. */
  const chain = (segs) => {
    const key = (x, y) => `${Math.round(x * 1000)},${Math.round(y * 1000)}`;
    const nodes = new Map();
    const node = (x, y) => { const k = key(x, y); let nd = nodes.get(k); if (!nd) { nd = { x, y, e: [] }; nodes.set(k, nd); } return nd; };
    const es = segs.map((s) => { const a = node(s[0], s[1]); const b = node(s[2], s[3]); const e = { a, b, used: false }; a.e.push(e); b.e.push(e); return e; });
    const out = [];
    const walk = (start) => {
      const pts = [{ x: start.x, y: start.y }];
      let cur = start; let px = null; let py = null;
      for (;;) {
        let best = null; let bestDot = -Infinity;
        for (const e of cur.e) {
          if (e.used) continue;
          const o = e.a === cur ? e.b : e.a;
          const dx = o.x - cur.x; const dy = o.y - cur.y; const len = Math.hypot(dx, dy) || 1;
          const dot = px === null ? 0 : (dx * px + dy * py) / len;
          if (dot > bestDot) { bestDot = dot; best = { e, o, dx: dx / len, dy: dy / len }; }
        }
        if (!best) break;
        best.e.used = true; pts.push({ x: best.o.x, y: best.o.y });
        px = best.dx; py = best.dy; cur = best.o;
      }
      if (pts.length > 1) out.push(pts);
    };
    for (const nd of nodes.values()) if (nd.e.length % 2 === 1) while (nd.e.some((e) => !e.used)) walk(nd);
    for (const e of es) if (!e.used) walk(e.a);
    return out;
  };

  const clipSeg = (s, R) => {
    const [ax, ay, bx, by] = s; let t0 = 0; let t1 = 1;
    const dx = bx - ax; const dy = by - ay;
    const test = (p, q) => {
      if (Math.abs(p) < 1e-12) return q >= 0;
      const r = q / p;
      if (p < 0) { if (r > t1) return false; if (r > t0) t0 = r; } else { if (r < t0) return false; if (r < t1) t1 = r; }
      return true;
    };
    if (!(test(-dx, ax - R.x0) && test(dx, R.x1 - ax) && test(-dy, ay - R.y0) && test(dy, R.y1 - ay))) return null;
    return [ax + dx * t0, ay + dy * t0, ax + dx * t1, ay + dy * t1];
  };

  const loopPath = (cx, cy, r) => {
    const n = clamp(Math.ceil((TAU * r) / 0.3), 10, 40);
    const pts = [];
    for (let i = 0; i < n; i++) { const a = (i / n) * TAU; pts.push({ x: cx + Math.cos(a) * r, y: cy + Math.sin(a) * r }); }
    pts.push({ x: pts[0].x, y: pts[0].y });
    pts.meta = { algorithm: 'tone-network', kind: 'circle', cx, cy, r, closed: true };
    return pts;
  };

  const twoOpt = (order, pts, passes) => {
    const d = (a, b) => Math.hypot(pts[a][0] - pts[b][0], pts[a][1] - pts[b][1]);
    const n = order.length; const win = 60;
    for (let pass = 0; pass < passes; pass++) {
      let improved = false;
      for (let i = 0; i < n - 2; i++) {
        for (let j = i + 2; j < Math.min(n - 1, i + win); j++) {
          const a = order[i]; const b = order[i + 1]; const c = order[j]; const e = order[j + 1];
          if (d(a, c) + d(b, e) < d(a, b) + d(c, e) - 1e-9) {
            for (let l = i + 1, r = j; l < r; l++, r--) { const t = order[l]; order[l] = order[r]; order[r] = t; }
            improved = true;
          }
        }
      }
      if (!improved) break;
    }
  };

  /** Nearest-neighbour visiting order over a bucket grid. */
  const nearestOrder = (pts, R, cell) => {
    const n = pts.length; const used = new Uint8Array(n); const order = [0]; used[0] = 1;
    const gw = Math.ceil((R.x1 - R.x0) / cell) + 1;
    const grid = new Map();
    pts.forEach((q, i) => {
      const k = Math.floor((q[1] - R.y0) / cell) * gw + Math.floor((q[0] - R.x0) / cell);
      const b = grid.get(k); if (b) b.push(i); else grid.set(k, [i]);
    });
    const maxRing = Math.ceil(Math.max(R.x1 - R.x0, R.y1 - R.y0) / cell) + 1;
    let cur = 0;
    for (let step = 1; step < n; step++) {
      let best = -1; let bd = Infinity; let found = 0;
      const ci = Math.floor((pts[cur][0] - R.x0) / cell); const cj = Math.floor((pts[cur][1] - R.y0) / cell);
      for (let ring = 0; ring <= maxRing; ring++) {
        for (let j = cj - ring; j <= cj + ring; j++) {
          for (let i = ci - ring; i <= ci + ring; i++) {
            if (Math.max(Math.abs(i - ci), Math.abs(j - cj)) !== ring) continue;
            const b = grid.get(j * gw + i); if (!b) continue;
            for (const m of b) {
              if (used[m]) continue;
              const dd = (pts[m][0] - pts[cur][0]) ** 2 + (pts[m][1] - pts[cur][1]) ** 2;
              if (dd < bd) { bd = dd; best = m; }
            }
          }
        }
        if (best >= 0) { found += 1; if (found > 1) break; } // one extra ring: a closer point may sit just outside
      }
      used[best] = 1; order.push(best); cur = best;
    }
    return order;
  };

  ToneStyles.register('network', {
    label: 'Point network',
    defaults: { ...DEFAULTS },
    generate(tone, params, rng) {
      const p = { ...DEFAULTS, ...(params || {}) };
      const out = [];
      const W = num(tone.widthMm, 0); const H = num(tone.heightMm, 0);
      if (!(W > 0) || !(H > 0)) return out;
      const sampler = ToneStyles.poissonPoints;
      if (typeof sampler !== 'function') { U.addNote(out, 'Style', 'Point network needs the Stipple style to be loaded.'); return out; }
      const R = U.rectOf(tone);
      const rand = mulberry32(rng && typeof rng.nextInt === 'function' ? rng.nextInt() : 1);
      const penW = Math.max(0.01, num(p.penWidthMm, DEFAULTS.penWidthMm));
      const gap = ToneStyles.minGapMm(penW);
      const mode = ['voronoi', 'delaunay', 'mst', 'route'].includes(p.mode) ? p.mode : 'voronoi';
      const loops = !!p.loops;
      const lr = loops ? Math.max(0.05, num(p.loopMm, DEFAULTS.loopMm)) : 0;
      const cutoff = clamp(num(p.toneCutoff, DEFAULTS.toneCutoff), 0, 0.95);
      const sparse = Math.max(1, num(p.sparseFactor, DEFAULTS.sparseFactor));
      const maxPoints = Math.max(50, Math.floor(num(p.maxPoints, DEFAULTS.maxPoints)));
      const linkF = Math.max(0.5, num(p.linkFactor, DEFAULTS.linkFactor));
      let minDist = Math.max(num(p.spacingMm, DEFAULTS.spacingMm), gap * 1.6, loops ? 2 * lr + gap * 1.5 : 0);
      const lo = 1 / (sparse * sparse);
      // estimate the point count and widen the spacing to fit the cap (same integral the stipple style uses)
      const estimate = (md) => {
        const gx = Math.min(80, Math.max(6, Math.ceil(W / 2))); const gy = Math.min(80, Math.max(6, Math.ceil(H / 2)));
        const cw = W / gx; const ch = H / gy; let total = 0;
        for (let j = 0; j < gy; j++) {
          for (let i = 0; i < gx; i++) {
            const t = tone.sample(R.x0 + (i + 0.5) * cw, R.y0 + (j + 0.5) * ch);
            if (t > cutoff) total += ((cw * ch) / (md * md)) * (lo + (1 - lo) * t) * 1.15;
          }
        }
        return total;
      };
      const e0 = estimate(minDist);
      if (e0 > maxPoints * 0.95) {
        minDist *= Math.sqrt(e0 / (maxPoints * 0.95));
        U.addNote(out, 'Point Spacing', `Point network spacing was raised to ${minDist.toFixed(2)} mm to stay within ${maxPoints} points: raise Point Spacing for a cleaner result.`);
      }
      const radiusAt = (x, y) => {
        const t = tone.sample(x, y);
        if (t <= cutoff) return 0;
        return minDist / Math.sqrt(lo + (1 - lo) * clamp(t, 0, 1));
      };
      const res = sampler(tone, { rMin: minDist, rMax: minDist * sparse, radiusAt, candidates: 20, maxPoints }, rand);
      const pts = res.points;
      if (res.overflow) U.addNote(out, 'Point Spacing', `Point network reached ${maxPoints} points: raise Point Spacing to cover the whole picture.`);
      out.stats = { points: pts.length, minDistanceMm: minDist, mode };
      if (pts.length < 2) return out;

      const push = (path) => { path.meta = { algorithm: 'tone-network', ...(path.meta || {}) }; out.push(path); };
      const radiusOf = (a, b) => Math.max(pts[a][2], pts[b][2]);
      const toneAt = (x, y) => tone.sample(clamp(x, R.x0, R.x1), clamp(y, R.y0, R.y1));

      if (mode === 'route') {
        const order = nearestOrder(pts, R, minDist * 2);
        twoOpt(order, pts, Math.round(clamp(num(p.tidyEffort, DEFAULTS.tidyEffort), 0, 100) / 10));
        let run = [];
        const flush = () => { if (run.length > 1) push(run); run = []; };
        order.forEach((idx, k) => {
          if (k > 0) {
            const prev = order[k - 1];
            if (Math.hypot(pts[idx][0] - pts[prev][0], pts[idx][1] - pts[prev][1]) > linkF * radiusOf(idx, prev)) flush();
          }
          run.push({ x: pts[idx][0], y: pts[idx][1] });
        });
        flush();
      } else {
        const dt = delaunay(pts);
        const n = dt.n;
        let segs = [];
        const edgeKey = (u, v) => (u < v ? u * 100000 + v : v * 100000 + u);
        if (mode === 'voronoi') {
          const adj = new Map();
          for (const t of dt.tris) {
            for (const [u, v] of [[t.a, t.b], [t.b, t.c], [t.c, t.a]]) {
              if (u >= n || v >= n) continue;
              const k = edgeKey(u, v);
              const b = adj.get(k); if (b) b.push(t); else adj.set(k, [t]);
            }
          }
          for (const ts of adj.values()) {
            if (ts.length !== 2) continue;
            const c = clipSeg([ts[0].cx, ts[0].cy, ts[1].cx, ts[1].cy], R);
            if (!c || Math.hypot(c[2] - c[0], c[3] - c[1]) < gap * 0.5) continue;
            if (toneAt((c[0] + c[2]) / 2, (c[1] + c[3]) / 2) <= cutoff) continue;
            segs.push(c);
          }
        } else {
          const seen = new Set(); const edges = [];
          for (const t of dt.tris) {
            for (const [u, v] of [[t.a, t.b], [t.b, t.c], [t.c, t.a]]) {
              if (u >= n || v >= n) continue;
              const k = edgeKey(u, v);
              if (seen.has(k)) continue;
              seen.add(k);
              const len = Math.hypot(pts[u][0] - pts[v][0], pts[u][1] - pts[v][1]);
              if (len > linkF * radiusOf(u, v)) continue;
              if (toneAt((pts[u][0] + pts[v][0]) / 2, (pts[u][1] + pts[v][1]) / 2) <= cutoff) continue;
              edges.push({ u, v, len });
            }
          }
          let chosen = edges;
          if (mode === 'mst') {
            edges.sort((a, b) => a.len - b.len || a.u - b.u || a.v - b.v);
            const parent = new Int32Array(n).map((_, i) => i);
            const find = (x) => { let r = x; while (parent[r] !== r) r = parent[r]; return r; };
            chosen = [];
            for (const e of edges) { const ra = find(e.u); const rb = find(e.v); if (ra !== rb) { parent[ra] = rb; chosen.push(e); } }
          }
          segs = chosen.map((e) => [pts[e.u][0], pts[e.u][1], pts[e.v][0], pts[e.v][1]]);
          if (loops) {
            for (const s of segs) {
              const len = Math.hypot(s[2] - s[0], s[3] - s[1]);
              if (len <= 2 * lr + 0.05) continue;
              const ux = (s[2] - s[0]) / len; const uy = (s[3] - s[1]) / len;
              push([{ x: s[0] + ux * lr, y: s[1] + uy * lr }, { x: s[2] - ux * lr, y: s[3] - uy * lr }]);
            }
            segs = [];
          }
        }
        for (const path of chain(segs)) push(path);
      }
      if (loops) for (const q of pts) push(loopPath(q[0], q[1], lr));
      return out;
    },
  });
}(typeof window !== 'undefined' ? window : globalThis));
