/**
 * ToneStyles "scribble" — tone-weighted stipple points joined into continuous pen-down lines.
 *
 *   ToneStyles.generate('scribble', tone, { minDistanceMm, sparseFactor, maxJumpFactor, smoothness, penWidthMm, maxPoints, ... }, rng)
 *
 * Points come from the stipple sampler (`ToneStyles.poissonPoints`, so it must be loaded too), density rising with
 * tone. They are joined by a nearest-neighbour tour (grid-accelerated). When the next nearest point is farther than
 * `maxJumpFactor` x the local spacing the line ends and a new one starts, so the result is one or a few continuous
 * pen-down lines and never a long straight jump across the page. Each tour is turned into a smooth curve with a
 * centripetal Catmull-Rom spline sampled densely (no polygon corners).
 * Work caps: `maxPoints` tour points and `maxSamples` curve samples; when tripped the minimum distance is enlarged and
 * the returned array has `.capped = true` and a `.message` naming the control. Deterministic from the rng / seed.
 */
(function registerScribbleStyle(root) {
  'use strict';

  const Vectura = (root.Vectura = root.Vectura || {});
  const ToneStyles = Vectura.ToneStyles;
  if (!ToneStyles || typeof ToneStyles.register !== 'function') return;

  const num = (v, d) => (v !== null && v !== '' && v !== undefined && Number.isFinite(Number(v)) ? Number(v) : d);
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const MIN_GAP_FACTOR = 1.45;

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
  const makeRand = (rng, params) => mulberry32(rng && typeof rng.nextInt === 'function' ? rng.nextInt() : Math.floor(num(params.seed, 1)));

  const DEFAULTS = {
    minDistanceMm: 1.2, // point spacing at full ink
    sparseFactor: 4, // spacing at the lightest inked tone = minDistance x this
    maxJumpFactor: 3, // break the line when the next point is farther than this x local spacing
    smoothness: 0.5, // 0 = hug the points, 1 = loosest; scales the sampling step
    toneCutoff: 0.05,
    stepMm: 0.3, // curve sampling step
    minPoints: 4, // tours with fewer points are dropped
    penWidthMm: 0.3,
    maxPoints: 6000, // work cap: tour points
    maxSamples: 400000, // work cap: sampled curve points
  };

  // Centripetal Catmull-Rom through pts, sampled about every `step` mm.
  const spline = (pts, step) => {
    const out = [];
    const n = pts.length;
    const P = (i) => pts[clamp(i, 0, n - 1)];
    // Mirror the end points so the curve starts and ends exactly at the first/last point.
    const ext = (i) => {
      if (i < 0) return { x: 2 * pts[0].x - pts[1].x, y: 2 * pts[0].y - pts[1].y };
      if (i > n - 1) return { x: 2 * pts[n - 1].x - pts[n - 2].x, y: 2 * pts[n - 1].y - pts[n - 2].y };
      return P(i);
    };
    out.push({ x: pts[0].x, y: pts[0].y });
    for (let i = 0; i < n - 1; i++) {
      const p0 = ext(i - 1); const p1 = ext(i); const p2 = ext(i + 1); const p3 = ext(i + 2);
      const t0 = 0;
      const t1 = t0 + Math.sqrt(Math.hypot(p1.x - p0.x, p1.y - p0.y)) || 1e-3;
      const t2 = t1 + Math.sqrt(Math.hypot(p2.x - p1.x, p2.y - p1.y)) || t1 + 1e-3;
      const t3 = t2 + Math.sqrt(Math.hypot(p3.x - p2.x, p3.y - p2.y)) || t2 + 1e-3;
      const segLen = Math.hypot(p2.x - p1.x, p2.y - p1.y);
      const m = Math.max(1, Math.ceil((segLen * 1.15) / step));
      for (let k = 1; k <= m; k++) {
        const t = t1 + ((t2 - t1) * k) / m;
        const lerp = (a, b, ta, tb) => ({ x: a.x + ((b.x - a.x) * (t - ta)) / (tb - ta), y: a.y + ((b.y - a.y) * (t - ta)) / (tb - ta) });
        const A1 = lerp(p0, p1, t0, t1); const A2 = lerp(p1, p2, t1, t2); const A3 = lerp(p2, p3, t2, t3);
        const B1 = lerp(A1, A2, t0, t2); const B2 = lerp(A2, A3, t1, t3);
        out.push(lerp(B1, B2, t1, t2));
      }
    }
    return out;
  };

  ToneStyles.register('scribble', {
    label: 'Scribble',
    defaults: { ...DEFAULTS },
    generate(toneMap, params, rng) {
      const p = { ...DEFAULTS, ...(params || {}) };
      const rand = makeRand(rng, p);
      const penW = Math.max(0.01, num(p.penWidthMm, DEFAULTS.penWidthMm));
      const gap = MIN_GAP_FACTOR * penW;
      const maxPoints = Math.max(2, Math.floor(num(p.maxPoints, DEFAULTS.maxPoints)));
      const maxSamples = Math.max(10, Math.floor(num(p.maxSamples, DEFAULTS.maxSamples)));
      const cutoff = clamp(num(p.toneCutoff, DEFAULTS.toneCutoff), 0, 0.99);
      const sparse = Math.max(1, num(p.sparseFactor, DEFAULTS.sparseFactor));
      const jumpF = Math.max(1, num(p.maxJumpFactor, DEFAULTS.maxJumpFactor));
      const step = Math.max(0.05, num(p.stepMm, DEFAULTS.stepMm) * (0.6 + 0.8 * clamp(num(p.smoothness, 0.5), 0, 1)));
      const W = Math.max(0, num(toneMap.widthMm, 0)); const H = Math.max(0, num(toneMap.heightMm, 0));
      const out = [];
      out.capped = false; out.message = ''; out.stats = { points: 0, lines: 0, samples: 0, minDistanceMm: 0 };
      if (W <= 0 || H <= 0) return out;
      const sampler = ToneStyles.poissonPoints;
      if (typeof sampler !== 'function') throw new Error('scribble needs the stipple style (src/core/tone/styles/stipple.js) to be loaded');

      let minDist = Math.max(num(p.minDistanceMm, DEFAULTS.minDistanceMm), gap);
      const lo = 1 / (sparse * sparse);
      const estimate = (md) => {
        const gx = Math.min(80, Math.max(6, Math.ceil(W / 2))); const gy = Math.min(80, Math.max(6, Math.ceil(H / 2)));
        const cw = W / gx; const ch = H / gy; let total = 0;
        for (let j = 0; j < gy; j++) for (let i = 0; i < gx; i++) {
          const t = toneMap.sample(toneMap.x0 + (i + 0.5) * cw, toneMap.y0 + (j + 0.5) * ch);
          if (t > cutoff) total += ((cw * ch) / (md * md)) * (lo + (1 - lo) * t) * 1.15;
        }
        return total;
      };
      let capped = false;
      const e0 = estimate(minDist);
      const budget = Math.min(maxPoints, (maxSamples * step * 0.5) / (minDist * 1.2)) * 0.95;
      if (e0 > budget) { minDist *= Math.sqrt(e0 / budget); capped = true; }
      const radiusAt = (x, y) => {
        const t = toneMap.sample(x, y);
        return t <= cutoff ? 0 : minDist / Math.sqrt(lo + (1 - lo) * clamp(t, 0, 1));
      };
      const res = sampler(toneMap, { rMin: minDist, rMax: minDist * sparse, radiusAt, candidates: 20, maxPoints }, rand);
      if (res.overflow) capped = true;
      const pts = res.points;
      const N = pts.length;

      // Nearest-neighbour tour on a grid; visited points are removed from their bucket.
      const cell = minDist * 1.5;
      const gc = Math.ceil(W / cell) + 1; const gr = Math.ceil(H / cell) + 1;
      const grid = new Map();
      const keyOf = (x, y) => Math.floor((y - toneMap.y0) / cell) * gc + Math.floor((x - toneMap.x0) / cell);
      for (let i = 0; i < N; i++) {
        const k = keyOf(pts[i][0], pts[i][1]);
        let b = grid.get(k); if (!b) { b = []; grid.set(k, b); } b.push(i);
      }
      let remaining = N;
      const take = (i) => {
        const b = grid.get(keyOf(pts[i][0], pts[i][1]));
        b.splice(b.indexOf(i), 1);
        remaining--;
      };
      const nearest = (x, y, maxD) => {
        const ci = Math.floor((x - toneMap.x0) / cell); const cj = Math.floor((y - toneMap.y0) / cell);
        let best = -1; let bestD = Infinity;
        const maxRing = Math.ceil(maxD / cell) + 1;
        for (let ring = 0; ring <= maxRing; ring++) {
          if (best >= 0 && (ring - 1) * cell > bestD) break;
          for (let j = cj - ring; j <= cj + ring; j++) {
            for (let i = ci - ring; i <= ci + ring; i++) {
              if (Math.max(Math.abs(i - ci), Math.abs(j - cj)) !== ring) continue;
              if (i < 0 || j < 0 || i >= gc || j >= gr) continue;
              const b = grid.get(j * gc + i); if (!b) continue;
              for (const n of b) {
                const d = Math.hypot(pts[n][0] - x, pts[n][1] - y);
                if (d < bestD || (d === bestD && n < best)) { bestD = d; best = n; }
              }
            }
          }
        }
        return best >= 0 && bestD <= maxD ? best : -1;
      };
      // First unvisited point in index order (deterministic) starts each new tour.
      let scan = 0;
      const firstLeft = () => {
        while (scan < N) {
          const b = grid.get(keyOf(pts[scan][0], pts[scan][1]));
          if (b && b.indexOf(scan) >= 0) return scan;
          scan++;
        }
        return -1;
      };
      let samples = 0; let tours = 0;
      while (remaining > 0) {
        const s = firstLeft(); if (s < 0) break;
        take(s);
        const tour = [{ x: pts[s][0], y: pts[s][1] }];
        let cur = s;
        while (remaining > 0) {
          const nx = nearest(pts[cur][0], pts[cur][1], pts[cur][2] * jumpF);
          if (nx < 0) break;
          take(nx); tour.push({ x: pts[nx][0], y: pts[nx][1] }); cur = nx;
        }
        if (tour.length < Math.max(2, Math.floor(num(p.minPoints, DEFAULTS.minPoints)))) continue;
        const curve = spline(tour, step);
        // Catmull-Rom can overshoot a little at sharp turns; keep every sample inside the tone map rectangle.
        for (const q of curve) { q.x = clamp(q.x, toneMap.x0, toneMap.x0 + W); q.y = clamp(q.y, toneMap.y0, toneMap.y0 + H); }
        samples += curve.length;
        curve.meta = { algorithm: 'tone-scribble' };
        out.push(curve); tours++;
        if (samples > maxSamples) { capped = true; break; }
      }
      out.stats = { points: N, lines: tours, samples, minDistanceMm: minDist };
      if (capped) {
        out.capped = true;
        out.message = `Scribble was limited to ${maxPoints} points / ${maxSamples} samples (min distance ${minDist.toFixed(2)} mm). Increase Min Distance or raise Max Points to cover the whole image.`;
      }
      return out;
    },
  });
}(typeof window !== 'undefined' ? window : globalThis));
