/**
 * ToneStyles "stipple" — weighted Poisson-disc stipple, optionally relaxed.
 *
 *   ToneStyles.generate('stipple', tone, { minDistanceMm, sparseFactor, dotMode: 'circle'|'tap', dotSizeMm,
 *                                          relaxIterations, penWidthMm, maxDots, ... }, rng)
 *
 * Bridson Poisson-disc sampling with a tone-dependent radius: the local minimum distance is
 *   r(t) = minDistance / sqrt(lerp(1/sparseFactor^2, 1, t))
 * so dot DENSITY (1/r^2) rises linearly with tone: full ink gets minDistance, light tone is sparser, tone below
 * `toneCutoff` gets nothing. Optional relaxation pushes dots apart (never closer than the global minimum).
 * Dots are tiny circles (`meta.kind = 'circle'`, smooth) or taps (a near-zero-length pen touch).
 * The minimum distance is clamped to 2 x dot radius + 1.45 x pen width for circles (1.45 x pen for taps).
 * Work cap: if more than `maxDots` dots would result, minDistance is enlarged and the returned array has
 * `.capped = true` and a `.message` naming the control. Deterministic from the rng / seed.
 */
(function registerStippleStyle(root) {
  'use strict';

  const Vectura = (root.Vectura = root.Vectura || {});
  const ToneStyles = Vectura.ToneStyles;
  if (!ToneStyles || typeof ToneStyles.register !== 'function') return;

  const num = (v, d) => (v !== null && v !== '' && v !== undefined && Number.isFinite(Number(v)) ? Number(v) : d);
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const MIN_GAP_FACTOR = 1.45;
  const TAU = Math.PI * 2;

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

  const circleLoop = (cx, cy, r) => {
    const n = clamp(Math.ceil((TAU * r) / 0.3), 12, 48);
    const pts = [];
    for (let i = 0; i < n; i++) { const a = (i / n) * TAU; pts.push({ x: cx + Math.cos(a) * r, y: cy + Math.sin(a) * r }); }
    pts.push({ x: pts[0].x, y: pts[0].y });
    pts.meta = { algorithm: 'tone-stipple', kind: 'circle', cx, cy, r, closed: true };
    return pts;
  };

  const DEFAULTS = {
    minDistanceMm: 0.9, // distance between dots at full ink
    sparseFactor: 5, // distance at the lightest inked tone = minDistance x this
    dotMode: 'circle', // 'circle' (tiny circle) or 'tap' (pen touch)
    dotSizeMm: 0.4, // circle diameter
    relaxIterations: 2, // 0..8 repulsion passes
    toneCutoff: 0.04,
    candidates: 24, // Bridson attempts per active point
    penWidthMm: 0.3,
    maxDots: 20000, // work cap: dots
  };

  /**
   * Variable-radius Poisson-disc sampling. Exposed as `ToneStyles.poissonPoints` so scribble can reuse it.
   * radiusAt(x,y) -> radius or 0/Infinity when no dot belongs there.
   */
  const samplePoints = (toneMap, opts, rand) => {
    const { rMin, rMax, radiusAt, candidates, maxPoints } = opts;
    const x0 = toneMap.x0; const y0 = toneMap.y0; const W = toneMap.widthMm; const H = toneMap.heightMm;
    const cell = rMin;
    const gc = Math.ceil(W / cell) + 1; const gr = Math.ceil(H / cell) + 1;
    const grid = new Map();
    const pts = [];
    const key = (i, j) => j * gc + i;
    const near = (x, y, r) => {
      const ci = Math.floor((x - x0) / cell); const cj = Math.floor((y - y0) / cell);
      const span = Math.ceil(r / cell); const r2 = r * r;
      for (let j = Math.max(0, cj - span); j <= Math.min(gr - 1, cj + span); j++) {
        for (let i = Math.max(0, ci - span); i <= Math.min(gc - 1, ci + span); i++) {
          const b = grid.get(key(i, j)); if (!b) continue;
          for (let n = 0; n < b.length; n++) {
            const q = pts[b[n]]; const dx = q[0] - x; const dy = q[1] - y;
            if (dx * dx + dy * dy < r2) return true;
          }
        }
      }
      return false;
    };
    const active = [];
    let overflow = false;
    const tryAdd = (x, y) => {
      if (x < x0 || x > x0 + W || y < y0 || y > y0 + H) return false;
      const r = radiusAt(x, y);
      if (!(r > 0) || r === Infinity) return false;
      if (near(x, y, r)) return false;
      if (pts.length >= maxPoints) { overflow = true; return false; }
      const idx = pts.length; pts.push([x, y, r]);
      const k = key(Math.floor((x - x0) / cell), Math.floor((y - y0) / cell));
      let b = grid.get(k); if (!b) { b = []; grid.set(k, b); }
      b.push(idx); active.push(idx);
      return true;
    };
    // Random starts so separate dark regions are all reached (bounded tries keep it deterministic and cheap).
    const startTries = Math.min(20000, Math.max(300, Math.ceil((W * H) / (rMin * rMin)) / 4));
    let startsDone = 0;
    const nextStart = () => {
      while (startsDone < startTries && !overflow) {
        startsDone++;
        if (tryAdd(x0 + rand() * W, y0 + rand() * H)) return true;
      }
      return false;
    };
    let more = nextStart();
    while (more && !overflow) {
      while (active.length && !overflow) {
        const ai = Math.floor(rand() * active.length);
        const base = pts[active[ai]];
        let found = false;
        for (let k = 0; k < candidates; k++) {
          const a = rand() * TAU; const d = base[2] * (1 + rand());
          if (tryAdd(base[0] + Math.cos(a) * d, base[1] + Math.sin(a) * d)) { found = true; break; }
        }
        if (!found) { active[ai] = active[active.length - 1]; active.pop(); }
      }
      more = nextStart();
    }
    return { points: pts, overflow };
  };

  const relax = (pts, toneMap, rand, iterations, minDist, radiusAt, cutoff) => {
    let cur = pts.map((q) => [q[0], q[1]]);
    const x0 = toneMap.x0; const y0 = toneMap.y0; const x1 = x0 + toneMap.widthMm; const y1 = y0 + toneMap.heightMm;
    void rand;
    for (let it = 0; it < iterations; it++) {
      const cell = Math.max(minDist, 1e-3) * 2;
      const gc = Math.ceil(toneMap.widthMm / cell) + 1;
      const grid = new Map();
      cur.forEach((q, idx) => {
        const k = Math.floor((q[1] - y0) / cell) * gc + Math.floor((q[0] - x0) / cell);
        let b = grid.get(k); if (!b) { b = []; grid.set(k, b); } b.push(idx);
      });
      const nbrs = (x, y, rad) => {
        const ci = Math.floor((x - x0) / cell); const cj = Math.floor((y - y0) / cell); const res = [];
        const span = Math.ceil(rad / cell);
        for (let j = cj - span; j <= cj + span; j++) for (let i = ci - span; i <= ci + span; i++) {
          if (i < 0 || j < 0) continue;
          const b = grid.get(j * gc + i); if (b) for (const n of b) res.push(n);
        }
        return res;
      };
      const next = cur.map((q) => q.slice());
      for (let a = 0; a < cur.length; a++) {
        const q = cur[a]; const rl = radiusAt(q[0], q[1]); if (!(rl > 0)) continue;
        let px = 0; let py = 0;
        for (const b of nbrs(q[0], q[1], rl * 1.3)) {
          if (b === a) continue;
          const dx = q[0] - cur[b][0]; const dy = q[1] - cur[b][1]; const d = Math.hypot(dx, dy) || 1e-6;
          const reach = rl * 1.2;
          if (d < reach) { const f = (reach - d) / reach; px += (dx / d) * f; py += (dy / d) * f; }
        }
        const nx = clamp(q[0] + px * rl * 0.25, x0, x1); const ny = clamp(q[1] + py * rl * 0.25, y0, y1);
        const t = radiusAt(nx, ny);
        if (!(t > 0)) continue;
        // Accept the move only if it keeps the global minimum distance to current neighbours.
        let ok = true;
        for (const b of nbrs(nx, ny, minDist * 1.01)) {
          if (b === a) continue;
          if (Math.hypot(cur[b][0] - nx, cur[b][1] - ny) < minDist) { ok = false; break; }
        }
        if (ok) { next[a][0] = nx; next[a][1] = ny; }
      }
      // Moves were checked against the pre-move positions; verify pairs after moving and revert offenders.
      const g2 = new Map();
      next.forEach((q, idx) => {
        const k = Math.floor((q[1] - y0) / cell) * gc + Math.floor((q[0] - x0) / cell);
        let b = g2.get(k); if (!b) { b = []; g2.set(k, b); } b.push(idx);
      });
      for (let a = 0; a < next.length; a++) {
        const q = next[a];
        const ci = Math.floor((q[0] - x0) / cell); const cj = Math.floor((q[1] - y0) / cell);
        let bad = false;
        for (let j = cj - 1; j <= cj + 1 && !bad; j++) for (let i = ci - 1; i <= ci + 1 && !bad; i++) {
          if (i < 0 || j < 0) continue;
          const b = g2.get(j * gc + i); if (!b) continue;
          for (const n of b) if (n !== a && Math.hypot(next[n][0] - q[0], next[n][1] - q[1]) < minDist * 0.999) { bad = true; break; }
        }
        if (bad) { next[a][0] = cur[a][0]; next[a][1] = cur[a][1]; }
      }
      cur = next;
    }
    void cutoff;
    return cur;
  };

  const style = {
    label: 'Stipple',
    defaults: { ...DEFAULTS },
    generate(toneMap, params, rng) {
      const p = { ...DEFAULTS, ...(params || {}) };
      const rand = makeRand(rng, p);
      const penW = Math.max(0.01, num(p.penWidthMm, DEFAULTS.penWidthMm));
      const gap = MIN_GAP_FACTOR * penW;
      const maxDots = Math.max(1, Math.floor(num(p.maxDots, DEFAULTS.maxDots)));
      const cutoff = clamp(num(p.toneCutoff, DEFAULTS.toneCutoff), 0, 0.99);
      const tap = String(p.dotMode) === 'tap';
      const dotR = tap ? 0 : Math.max(0.03, num(p.dotSizeMm, DEFAULTS.dotSizeMm) / 2);
      const sparse = Math.max(1, num(p.sparseFactor, DEFAULTS.sparseFactor));
      const W = Math.max(0, num(toneMap.widthMm, 0)); const H = Math.max(0, num(toneMap.heightMm, 0));
      const out = [];
      out.capped = false; out.message = ''; out.stats = { dots: 0, minDistanceMm: 0 };
      if (W <= 0 || H <= 0) return out;

      let minDist = Math.max(num(p.minDistanceMm, DEFAULTS.minDistanceMm), 2 * dotR + gap);
      // Estimated dot count = integral of density; enlarge minDistance to fit the cap before sampling.
      const estimate = (md) => {
        const gx = Math.min(80, Math.max(6, Math.ceil(W / 2))); const gy = Math.min(80, Math.max(6, Math.ceil(H / 2)));
        const cw = W / gx; const ch = H / gy; let total = 0;
        for (let j = 0; j < gy; j++) for (let i = 0; i < gx; i++) {
          const t = toneMap.sample(toneMap.x0 + (i + 0.5) * cw, toneMap.y0 + (j + 0.5) * ch);
          if (t > cutoff) total += (cw * ch) / (md * md) * (1 / sparse / sparse + (1 - 1 / sparse / sparse) * t) * 1.15;
        }
        return total;
      };
      let capped = false;
      const e0 = estimate(minDist);
      if (e0 > maxDots * 0.95) { minDist *= Math.sqrt(e0 / (maxDots * 0.95)); capped = true; }
      const lo = 1 / (sparse * sparse);
      const radiusAt = (x, y) => {
        const t = toneMap.sample(x, y);
        if (t <= cutoff) return 0;
        return minDist / Math.sqrt(lo + (1 - lo) * clamp(t, 0, 1));
      };
      let res = samplePoints(toneMap, { rMin: minDist, rMax: minDist * sparse, radiusAt, candidates: Math.max(4, Math.floor(num(p.candidates, 24))), maxPoints: maxDots }, rand);
      if (res.overflow) capped = true;
      let pts = res.points;
      const iters = clamp(Math.floor(num(p.relaxIterations, DEFAULTS.relaxIterations)), 0, 8);
      if (iters > 0 && pts.length > 1) pts = relax(pts, toneMap, rand, iters, minDist, radiusAt, cutoff);
      for (const q of pts) {
        if (tap) {
          const d = [{ x: q[0], y: q[1] }, { x: q[0] + 0.02, y: q[1] }];
          d.meta = { algorithm: 'tone-stipple', tap: true };
          out.push(d);
        } else {
          out.push(circleLoop(q[0], q[1], dotR));
        }
      }
      out.stats = { dots: out.length, minDistanceMm: minDist };
      if (capped) {
        out.capped = true;
        out.message = res.overflow
          ? `Stipple reached its dot limit (${maxDots}). Increase Min Distance or raise Max Dots to stipple the whole image.`
          : `Stipple min distance was raised to ${minDist.toFixed(2)} mm to stay within ${maxDots} dots. Increase Min Distance or raise Max Dots for denser stipple.`;
      }
      return out;
    },
  };
  ToneStyles.register('stipple', style);
  ToneStyles.poissonPoints = samplePoints;
}(typeof window !== 'undefined' ? window : globalThis));
