/**
 * ToneStyles "continuous" — Continuous Line: ONE pen stroke through the whole picture.
 *
 * 1. Tone-weighted points: a jittered grid (cell = Spacing) keeps a point per cell with probability
 *    equal to the local tone, and shadows (tone above Shadow Starts) get extra points, so the line
 *    revisits dark areas (extra passes).
 * 2. A nearest-neighbour tour (grid accelerated) chains the points, then 2-opt with neighbour lists
 *    shortens it. The improvement is bounded by `optimizeEffort` (a deterministic work budget: each
 *    evaluated candidate and each reversed point costs one unit) plus a wall-clock safety valve.
 * 3. Gesture looseness relaxes the points toward their neighbours, then a centripetal Catmull-Rom
 *    spline is sampled densely (the layer's Curves fit turns it into beziers).
 * Point count is capped by `maxPoints`; the cap and the time valve add notes naming the control.
 */
(function registerContinuousStyle(root) {
  'use strict';

  const Vectura = (root.Vectura = root.Vectura || {});
  const ToneStyles = Vectura.ToneStyles;
  const U = Vectura.ToneLineUtil;
  if (!ToneStyles || !U) return;
  const cfg = () => Vectura.TONE_CONFIG || { defaultPenWidthMm: 0.3 };
  const { clamp, num } = U;

  const mulberry32 = (seed) => {
    let a = (seed >>> 0) || 1;
    return () => {
      a = (a + 0x6d2b79f5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  };
  const makeRand = (rng, p) => mulberry32(rng && typeof rng.nextInt === 'function' ? rng.nextInt() : Math.floor(num(p.seed, 1)));

  const WALL_CLOCK_MS = 3000;
  const now = () => (typeof performance !== 'undefined' && performance.now ? performance.now() : Date.now());

  // Nearest-neighbour tour over a uniform bucket grid. Returns an index order (open path).
  const nearestTour = (pts, bucketMm, R) => {
    const n = pts.length;
    const gw = Math.max(1, Math.ceil((R.x1 - R.x0) / bucketMm)); const gh = Math.max(1, Math.ceil((R.y1 - R.y0) / bucketMm));
    const cellOf = (q) => Math.min(gw - 1, Math.max(0, Math.floor((q.x - R.x0) / bucketMm))) + Math.min(gh - 1, Math.max(0, Math.floor((q.y - R.y0) / bucketMm))) * gw;
    const buckets = Array.from({ length: gw * gh }, () => []);
    pts.forEach((q, i) => buckets[cellOf(q)].push(i));
    const used = new Uint8Array(n);
    // start at the point nearest the top-left corner (deterministic)
    let cur = 0; let best = Infinity;
    for (let i = 0; i < n; i++) { const d = (pts[i].x - R.x0) + (pts[i].y - R.y0); if (d < best) { best = d; cur = i; } }
    const order = [cur]; used[cur] = 1;
    const remove = (i) => { const b = buckets[cellOf(pts[i])]; const k = b.indexOf(i); if (k >= 0) { b[k] = b[b.length - 1]; b.pop(); } };
    remove(cur);
    for (let step = 1; step < n; step++) {
      const q = pts[cur];
      const cx = Math.min(gw - 1, Math.max(0, Math.floor((q.x - R.x0) / bucketMm)));
      const cy = Math.min(gh - 1, Math.max(0, Math.floor((q.y - R.y0) / bucketMm)));
      let found = -1; let bd = Infinity;
      const maxRing = Math.max(gw, gh);
      for (let ring = 0; ring <= maxRing; ring++) {
        for (let yy = cy - ring; yy <= cy + ring; yy++) {
          if (yy < 0 || yy >= gh) continue;
          const edgeRow = yy === cy - ring || yy === cy + ring;
          for (let xx = cx - ring; xx <= cx + ring; xx += edgeRow ? 1 : Math.max(1, 2 * ring)) {
            if (xx < 0 || xx >= gw) continue;
            const b = buckets[xx + yy * gw];
            for (let k = 0; k < b.length; k++) {
              const j = b[k]; const d = (pts[j].x - q.x) ** 2 + (pts[j].y - q.y) ** 2;
              if (d < bd || (d === bd && j < found)) { bd = d; found = j; }
            }
          }
        }
        // anything in a farther ring is at least ring * bucketMm away
        if (found >= 0 && Math.sqrt(bd) <= ring * bucketMm) break;
      }
      if (found < 0) break;
      used[found] = 1; remove(found); order.push(found); cur = found;
    }
    return order;
  };

  // 2-opt over an open path using K-nearest-neighbour candidate lists. Mutates `tour` (indices).
  const twoOpt = (pts, tour, bucketMm, R, budgetUnits, deadline) => {
    const n = tour.length;
    if (n < 4 || budgetUnits <= 0) return { units: 0, exhausted: false };
    const K = 8;
    const gw = Math.max(1, Math.ceil((R.x1 - R.x0) / bucketMm)); const gh = Math.max(1, Math.ceil((R.y1 - R.y0) / bucketMm));
    const buckets = Array.from({ length: gw * gh }, () => []);
    const bx = (q) => Math.min(gw - 1, Math.max(0, Math.floor((q.x - R.x0) / bucketMm)));
    const by = (q) => Math.min(gh - 1, Math.max(0, Math.floor((q.y - R.y0) / bucketMm)));
    pts.forEach((q, i) => buckets[bx(q) + by(q) * gw].push(i));
    const neigh = new Array(pts.length);
    for (let i = 0; i < pts.length; i++) {
      const q = pts[i]; const cx = bx(q); const cy = by(q);
      let cand = [];
      for (let ring = 1; ring <= 4 && cand.length < K * 2; ring++) {
        cand = [];
        for (let yy = Math.max(0, cy - ring); yy <= Math.min(gh - 1, cy + ring); yy++) {
          for (let xx = Math.max(0, cx - ring); xx <= Math.min(gw - 1, cx + ring); xx++) {
            for (const j of buckets[xx + yy * gw]) if (j !== i) cand.push(j);
          }
        }
      }
      cand.sort((a, b) => ((pts[a].x - q.x) ** 2 + (pts[a].y - q.y) ** 2) - ((pts[b].x - q.x) ** 2 + (pts[b].y - q.y) ** 2) || a - b);
      neigh[i] = cand.slice(0, K);
    }
    const d = (a, b) => Math.hypot(pts[a].x - pts[b].x, pts[a].y - pts[b].y);
    const pos = new Int32Array(pts.length);
    tour.forEach((c, i) => { pos[c] = i; });
    let units = 0; let improved = true; let exhausted = false; let tick = 0;
    while (improved && !exhausted) {
      improved = false;
      for (let i = 0; i < n - 1 && !exhausted; i++) {
        const a = tour[i]; const b = tour[i + 1]; const dab = d(a, b);
        for (const c of neigh[a]) {
          units += 1;
          const dac = d(a, c);
          if (dac >= dab) break;
          const j = pos[c];
          const lo = Math.min(i, j); const hi = Math.max(i, j);
          if (hi - lo < 2) continue;
          const x = tour[lo]; const y = tour[lo + 1]; const z = tour[hi]; const w = hi + 1 < n ? tour[hi + 1] : -1;
          const delta = d(x, z) + (w >= 0 ? d(y, w) : 0) - d(x, y) - (w >= 0 ? d(z, w) : 0);
          if (delta < -1e-9) {
            for (let l = lo + 1, r = hi; l < r; l++, r--) { const t = tour[l]; tour[l] = tour[r]; tour[r] = t; pos[tour[l]] = l; pos[tour[r]] = r; }
            units += hi - lo; improved = true;
            break;
          }
        }
        if (units >= budgetUnits) exhausted = true;
        if ((tick += 1) % 256 === 0 && now() > deadline) { exhausted = true; units = Infinity; }
      }
    }
    return { units, exhausted };
  };

  // Centripetal Catmull-Rom through pts, sampled about every stepMm.
  const spline = (pts, stepMm, R) => {
    const out = [];
    const n = pts.length;
    if (n < 2) return pts.slice();
    const P = (i) => pts[Math.max(0, Math.min(n - 1, i))];
    const knot = (a, b) => Math.sqrt(Math.max(1e-6, Math.hypot(b.x - a.x, b.y - a.y)));
    out.push({ x: pts[0].x, y: pts[0].y });
    for (let i = 0; i < n - 1; i++) {
      const p0 = P(i - 1); const p1 = P(i); const p2 = P(i + 1); const p3 = P(i + 2);
      const t0 = 0; const t1 = t0 + knot(p0, p1); const t2 = t1 + knot(p1, p2); const t3 = t2 + knot(p2, p3);
      const seg = Math.hypot(p2.x - p1.x, p2.y - p1.y);
      const m = Math.max(2, Math.min(24, Math.ceil(seg / stepMm)));
      for (let s = 1; s <= m; s++) {
        const t = t1 + ((t2 - t1) * s) / m;
        const lerp = (a, b, ta, tb) => ({ x: a.x + ((b.x - a.x) * (t - ta)) / (tb - ta), y: a.y + ((b.y - a.y) * (t - ta)) / (tb - ta) });
        const A1 = lerp(p0, p1, t0, t1); const A2 = lerp(p1, p2, t1, t2); const A3 = lerp(p2, p3, t2, t3);
        const B1 = lerp(A1, A2, t0, t2); const B2 = lerp(A2, A3, t1, t3);
        const C = lerp(B1, B2, t1, t2);
        out.push({ x: clamp(C.x, R.x0, R.x1), y: clamp(C.y, R.y0, R.y1) });
      }
    }
    return out;
  };

  ToneStyles.register('continuous', {
    label: 'Continuous Line',
    defaults: {
      spacingMm: 1.8, shadowStart: 0.6, shadowPasses: 1, looseness: 0.35, optimizeEffort: 60, toneCutoff: 0.04, stepMm: 0.5, maxPoints: 9000,
    },
    generate(tone, params, rng) {
      const c = cfg(); const p = params || {};
      const penW = num(p.penWidthMm, c.defaultPenWidthMm);
      const minGap = ToneStyles.minGapMm(penW);
      let cell = Math.max(num(p.spacingMm, 1.8), minGap);
      const R = U.rectOf(tone);
      const W = R.x1 - R.x0; const H = R.y1 - R.y0;
      const maxPoints = Math.max(50, Math.floor(num(p.maxPoints, 9000)));
      const passes = clamp(Math.floor(num(p.shadowPasses, 1)), 0, 3);
      const shadowStart = clamp(num(p.shadowStart, 0.6), 0.05, 1);
      const cutoff = clamp(num(p.toneCutoff, 0.04), 0, 0.5);
      const loose = clamp(num(p.looseness, 0.35), 0, 1);
      const paths = [];
      // the densest case (every cell kept, all shadow passes) must fit the point budget
      const worst = (W / cell) * (H / cell) * (1 + passes);
      if (worst > maxPoints * 2.2) {
        cell *= Math.sqrt(worst / (maxPoints * 2.2));
        U.addNote(paths, 'Point Spacing', 'Continuous Line point cap reached: raise Point Spacing to keep the full picture.');
      }
      const rand = makeRand(rng, p);
      const pts = [];
      const nx = Math.max(1, Math.ceil(W / cell)); const ny = Math.max(1, Math.ceil(H / cell));
      for (let j = 0; j < ny; j++) {
        for (let i = 0; i < nx; i++) {
          const x0 = R.x0 + i * cell; const y0 = R.y0 + j * cell;
          const cw = Math.min(cell, R.x1 - x0); const ch = Math.min(cell, R.y1 - y0);
          const ux = rand(); const uy = rand(); const keep = rand(); const ex = rand(); const ey = rand();
          const sx = x0 + cw * (0.15 + 0.7 * ux); const sy = y0 + ch * (0.15 + 0.7 * uy);
          const cov = tone.sample(sx, sy);
          if (cov < cutoff) continue;
          if (keep < cov) pts.push({ x: sx, y: sy });
          if (passes > 0 && cov > shadowStart) {
            const extra = Math.min(passes, Math.ceil(((cov - shadowStart) / (1 - shadowStart + 1e-9)) * passes + 1e-9));
            for (let e = 0; e < extra; e++) {
              const a = (ex + e * 0.37) * Math.PI * 2; const rr = cell * 0.3 * (0.6 + ey * 0.4);
              pts.push({ x: clamp(sx + Math.cos(a) * rr * (e + 1) * 0.6, R.x0, R.x1), y: clamp(sy + Math.sin(a) * rr * (e + 1) * 0.6, R.y0, R.y1) });
            }
          }
        }
      }
      if (pts.length > maxPoints) {
        // keep an even sample (not the first rows) so the whole picture stays covered
        const n = pts.length;
        const kept = new Array(maxPoints);
        for (let i = 0; i < maxPoints; i++) kept[i] = pts[Math.floor((i * n) / maxPoints)];
        pts.length = 0; for (const q of kept) pts.push(q);
        U.addNote(paths, 'Point Spacing', 'Continuous Line point cap reached: raise Point Spacing to keep every point.');
      }
      if (pts.length < 2) return paths;
      const bucket = cell * 2;
      const order = nearestTour(pts, bucket, R);
      const effort = clamp(num(p.optimizeEffort, 60), 0, 100);
      const budget = Math.floor(effort * effort * 40 * (1 + pts.length / 200));
      const opt = twoOpt(pts, order, bucket, R, budget, now() + WALL_CLOCK_MS);
      if (opt.units === Infinity) U.addNote(paths, 'Tour Effort (2-opt)', 'Continuous Line stopped improving early to keep the app responsive: lower Tour Effort (2-opt) or raise Point Spacing.');
      let line = order.map((i) => ({ x: pts[i].x, y: pts[i].y }));
      // gesture looseness: relax each point toward the midpoint of its neighbours (a few passes)
      const relax = Math.round(loose * 6);
      for (let it = 0; it < relax; it++) {
        const next = line.map((q, i) => {
          if (i === 0 || i === line.length - 1) return q;
          const a = line[i - 1]; const b = line[i + 1];
          const k = 0.5 * loose;
          return { x: q.x + ((a.x + b.x) / 2 - q.x) * k, y: q.y + ((a.y + b.y) / 2 - q.y) * k };
        });
        line = next;
      }
      const dense = spline(line, Math.max(0.1, num(p.stepMm, 0.5)), R);
      dense.meta = { algorithm: 'tone-continuous' };
      paths.push(dense);
      return paths;
    },
  });
}(typeof window !== 'undefined' ? window : globalThis));
