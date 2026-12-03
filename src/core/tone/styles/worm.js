/**
 * ToneStyles "worm" — tone stipple and worm dither (the white-dot-on-black look).
 *
 *   ToneStyles.generate('worm', tone, { minDistanceMm, sparseFactor, threshold, wormLength, flowSmoothMm, angleDeg,
 *                                       edgeFadeMm, invert, dotMode, dotSizeMm, penWidthMm, toneCutoff, maxDots }, rng)
 *
 * Points are placed with the Stipple style's weighted Poisson-disc sampler (`ToneStyles.poissonPoints`). Where the tone
 * is BELOW `threshold` a point is drawn as a dot (tiny circle or tap); where it is ABOVE, neighbouring points are
 * linked into short self-avoiding worm curves that run along a flow field (the iso-tone direction, falling back to
 * `angleDeg` on flat tone). `edgeFadeMm` > 0 fades dot density with the distance from the silhouette edge (the border of
 * the inked region): densest at the edge, 25% of that `edgeFadeMm` inside. `invert` flips the tone (dark paper).
 * Spacing is clamped to 2 x dot radius + 1.45 x pen width. Work is bounded by `maxDots` points (0 = auto: 700): the spacing is enlarged
 * to fit and the array gets `.capped`, `.message` and non-enumerable `.notes` naming Min Distance. Deterministic.
 */
(function registerWormStyle(root) {
  'use strict';

  const Vectura = (root.Vectura = root.Vectura || {});
  const ToneStyles = Vectura.ToneStyles;
  if (!ToneStyles || typeof ToneStyles.register !== 'function') return;

  const num = (v, d) => (v !== null && v !== '' && v !== undefined && Number.isFinite(Number(v)) ? Number(v) : d);
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const MIN_GAP_FACTOR = 1.45;
  const TAU = Math.PI * 2;
  const AUTO_DOTS = 700; // default point budget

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
    pts.meta = { algorithm: 'tone-worm', kind: 'circle', cx, cy, r, closed: true };
    return pts;
  };
  const chaikin = (pts, passes) => {
    let cur = pts;
    for (let n = 0; n < passes; n++) {
      if (cur.length < 3) break;
      const o = [cur[0]];
      for (let i = 0; i < cur.length - 1; i++) {
        const a = cur[i]; const b = cur[i + 1];
        o.push({ x: a.x * 0.75 + b.x * 0.25, y: a.y * 0.75 + b.y * 0.25 });
        o.push({ x: a.x * 0.25 + b.x * 0.75, y: a.y * 0.25 + b.y * 0.75 });
      }
      o.push(cur[cur.length - 1]);
      cur = o;
    }
    return cur;
  };
  const segCross = (a, b, c, d) => {
    const o = (p, q, r) => (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]);
    return o(a, b, c) * o(a, b, d) < 0 && o(c, d, a) * o(c, d, b) < 0;
  };

  const DEFAULTS = {
    minDistanceMm: 1.1, // spacing between points at full ink
    sparseFactor: 4, // spacing at the lightest inked tone = minDistance x this
    threshold: 0.6, // tone below: dots; above: worms
    wormLength: 7, // points per worm
    flowSmoothMm: 3, // distance used to measure the tone's flow direction
    angleDeg: 45, // worm direction where the tone is flat
    edgeFadeMm: 0, // 0 = off; else density fades over this distance from the silhouette edge
    invert: false, // flip the tone (dark paper, white dots)
    dotMode: 'circle', // circle | tap
    dotSizeMm: 0.4,
    toneCutoff: 0.04,
    penWidthMm: 0.3,
    maxDots: 0, // work cap: points; 0 = auto (AUTO_DOTS, about 200 ms; keeps an A4 page interactive)
  };

  const style = {
    label: 'Worm Stipple',
    defaults: { ...DEFAULTS },
    generate(toneMap, params, rng) {
      const p = { ...DEFAULTS, ...(params || {}) };
      const rand = makeRand(rng, p);
      const out = [];
      const notes = [];
      Object.defineProperty(out, 'notes', { value: notes, enumerable: false });
      out.capped = false; out.message = ''; out.stats = { dots: 0, worms: 0, points: 0, minDistanceMm: 0 };
      const W = Math.max(0, num(toneMap.widthMm, 0)); const H = Math.max(0, num(toneMap.heightMm, 0));
      if (W <= 0 || H <= 0) return out;
      const sampler = ToneStyles.poissonPoints;
      if (typeof sampler !== 'function') {
        notes.push({ control: 'Style', message: 'Worm Stipple needs the Stipple style to be loaded.' });
        return out;
      }
      const penW = Math.max(0.01, num(p.penWidthMm, DEFAULTS.penWidthMm));
      const gap = MIN_GAP_FACTOR * penW;
      const tap = String(p.dotMode) === 'tap';
      const dotR = tap ? 0 : Math.max(0.03, num(p.dotSizeMm, DEFAULTS.dotSizeMm) / 2);
      const cutoff = clamp(num(p.toneCutoff, DEFAULTS.toneCutoff), 0, 0.95);
      const thr = clamp(num(p.threshold, DEFAULTS.threshold), cutoff + 0.02, 1);
      const sparse = Math.max(1, num(p.sparseFactor, DEFAULTS.sparseFactor));
      const wormLen = clamp(Math.floor(num(p.wormLength, DEFAULTS.wormLength)), 2, 40);
      const userMax = Math.floor(num(p.maxDots, DEFAULTS.maxDots));
      const maxDots = userMax > 0 ? Math.max(10, userMax) : AUTO_DOTS;
      const invert = !!p.invert;
      const x0 = toneMap.x0; const y0 = toneMap.y0;
      const tv = (x, y) => { const t = toneMap.sample(x, y); return invert ? 1 - t : t; };

      // Distance (mm) from the silhouette edge (the border of the inked region), chamfer transform on a coarse grid.
      const fadeMm = Math.max(0, num(p.edgeFadeMm, 0));
      let edgeMult = null;
      if (fadeMm > 0) {
        let dp = clamp(Math.max(0.5, toneMap.cellSizeMm || 0.5), 0.5, 2);
        while ((Math.ceil(W / dp) + 1) * (Math.ceil(H / dp) + 1) > 40000) dp *= 1.15;
        const gc = Math.ceil(W / dp) + 1; const gr = Math.ceil(H / dp) + 1;
        const dist = new Float32Array(gc * gr); let anyEdge = false;
        for (let j = 0; j < gr; j++) for (let i = 0; i < gc; i++) {
          const inside = tv(x0 + i * dp, y0 + j * dp) > cutoff;
          dist[j * gc + i] = inside ? 1e9 : 0; if (!inside) anyEdge = true;
        }
        if (anyEdge) {
          const dg = dp * 1.4142;
          for (let j = 0; j < gr; j++) for (let i = 0; i < gc; i++) {
            const k = j * gc + i; let d = dist[k];
            if (i > 0) d = Math.min(d, dist[k - 1] + dp);
            if (j > 0) { d = Math.min(d, dist[k - gc] + dp); if (i > 0) d = Math.min(d, dist[k - gc - 1] + dg); if (i < gc - 1) d = Math.min(d, dist[k - gc + 1] + dg); }
            dist[k] = d;
          }
          for (let j = gr - 1; j >= 0; j--) for (let i = gc - 1; i >= 0; i--) {
            const k = j * gc + i; let d = dist[k];
            if (i < gc - 1) d = Math.min(d, dist[k + 1] + dp);
            if (j < gr - 1) { d = Math.min(d, dist[k + gc] + dp); if (i < gc - 1) d = Math.min(d, dist[k + gc + 1] + dg); if (i > 0) d = Math.min(d, dist[k + gc - 1] + dg); }
            dist[k] = d;
          }
          edgeMult = (x, y) => {
            const i = clamp(Math.round((x - x0) / dp), 0, gc - 1); const j = clamp(Math.round((y - y0) / dp), 0, gr - 1);
            const d = dist[j * gc + i]; if (d >= 1e8) return 1;
            return 1 - 0.75 * clamp(d / fadeMm, 0, 1);
          };
        }
      }

      const lo = 1 / (sparse * sparse);
      let minDist = Math.max(num(p.minDistanceMm, DEFAULTS.minDistanceMm), 2 * dotR + gap);
      let res = null; let capped = false; let radiusAt = null;
      // Estimate the point count on a coarse tone grid and widen Min Distance up front, so the first attempt
      // fits the budget instead of burning time on attempts that overflow and are thrown away.
      {
        const gn = 48; let S = 0;
        for (let j = 0; j < gn; j++) for (let i = 0; i < gn; i++) {
          const t = tv(x0 + ((i + 0.5) / gn) * W, y0 + ((j + 0.5) / gn) * H);
          if (t > cutoff) S += lo + (1 - lo) * clamp(t, 0, 1);
        }
        S *= (W * H) / (gn * gn);
        const need = Math.sqrt((0.32 * S) / maxDots);
        if (need > minDist * 1.02) { minDist = need; capped = true; }
      }
      for (let attempt = 0; attempt < 5; attempt++) {
        const md = minDist;
        radiusAt = (x, y) => {
          const t = tv(x, y); if (t <= cutoff) return 0;
          let r = md / Math.sqrt(lo + (1 - lo) * clamp(t, 0, 1));
          if (edgeMult) r /= Math.sqrt(edgeMult(x, y));
          return r;
        };
        res = sampler(toneMap, { rMin: md, rMax: md * sparse * 2, radiusAt, candidates: 20, maxPoints: maxDots }, rand);
        if (!res.overflow) break;
        capped = true; minDist *= 1.26;
      }
      const pts = res.points; // [x, y, radius]
      const N = pts.length;
      const used = new Uint8Array(N);

      // Worm candidates: points in the dark (above-threshold) part, bucketed on a grid.
      const isWorm = new Uint8Array(N);
      for (let i = 0; i < N; i++) isWorm[i] = tv(pts[i][0], pts[i][1]) > thr ? 1 : 0;
      const cellG = minDist * 2.6;
      const gc2 = Math.ceil(W / cellG) + 1;
      const grid = new Map();
      for (let i = 0; i < N; i++) if (isWorm[i]) {
        const k = Math.floor((pts[i][1] - y0) / cellG) * gc2 + Math.floor((pts[i][0] - x0) / cellG);
        let b = grid.get(k); if (!b) { b = []; grid.set(k, b); } b.push(i);
      }
      const fh = Math.max(0.3, num(p.flowSmoothMm, DEFAULTS.flowSmoothMm));
      const baseAng = (num(p.angleDeg, DEFAULTS.angleDeg) * Math.PI) / 180;
      const flowAt = (x, y) => {
        const gx = tv(x + fh, y) - tv(x - fh, y); const gy = tv(x, y + fh) - tv(x, y - fh);
        const m = Math.hypot(gx, gy);
        if (m < 0.02) return [Math.cos(baseAng), Math.sin(baseAng)];
        return [-gy / m, gx / m];
      };
      const nearbyFree = (i, reach) => {
        const ci = Math.floor((pts[i][0] - x0) / cellG); const cj = Math.floor((pts[i][1] - y0) / cellG);
        const res2 = [];
        for (let j = cj - 1; j <= cj + 1; j++) for (let ii = ci - 1; ii <= ci + 1; ii++) {
          if (ii < 0 || j < 0) continue;
          const b = grid.get(j * gc2 + ii); if (!b) continue;
          for (const n of b) if (n !== i && !used[n] && Math.hypot(pts[n][0] - pts[i][0], pts[n][1] - pts[i][1]) <= reach) res2.push(n);
        }
        return res2;
      };
      // Extends `chain` (point indices) from its last point; `dir` is the heading or null for the first step.
      const extend = (chain, dir) => {
        while (chain.length < wormLen) {
          const h = chain[chain.length - 1]; const hx = pts[h][0]; const hy = pts[h][1];
          const f = flowAt(hx, hy);
          let pref = f;
          if (dir) { const s = f[0] * dir[0] + f[1] * dir[1] < 0 ? -1 : 1; const px = dir[0] * 0.6 + f[0] * s * 0.4; const py = dir[1] * 0.6 + f[1] * s * 0.4; const m = Math.hypot(px, py) || 1; pref = [px / m, py / m]; }
          let best = -1; let bestS = -Infinity; let bestDir = null;
          for (const n of nearbyFree(h, pts[h][2] * 2.1)) {
            const vx = pts[n][0] - hx; const vy = pts[n][1] - hy; const d = Math.hypot(vx, vy) || 1e-6;
            let c = (vx * pref[0] + vy * pref[1]) / d;
            if (!dir) c = Math.abs(c); // first step may go either way along the flow
            if (c < 0.25) continue;
            const s = c - (d / (pts[h][2] * 2.1)) * 0.5;
            if (s <= bestS) continue;
            // self-avoiding: the new segment must not cross an earlier one of this worm
            let ok = true;
            for (let q = 0; q + 2 < chain.length; q++) if (segCross(pts[chain[q]], pts[chain[q + 1]], pts[h], pts[n])) { ok = false; break; }
            if (ok) { bestS = s; best = n; bestDir = [vx / d, vy / d]; }
          }
          if (best < 0) break;
          used[best] = 1; chain.push(best); dir = bestDir;
        }
      };

      const emitDot = (i) => {
        if (tap) { const d = [{ x: pts[i][0], y: pts[i][1] }, { x: pts[i][0] + 0.02, y: pts[i][1] }]; d.meta = { algorithm: 'tone-worm', tap: true }; out.push(d); }
        else out.push(circleLoop(pts[i][0], pts[i][1], dotR));
        out.stats.dots++;
      };
      for (let i = 0; i < N; i++) {
        if (used[i]) continue;
        if (!isWorm[i]) { used[i] = 1; emitDot(i); continue; }
        used[i] = 1;
        const chain = [i];
        extend(chain, null);
        if (chain.length < wormLen && chain.length > 1) { // grow the other end too
          chain.reverse();
          const a = pts[chain[chain.length - 1]]; const b = pts[chain[chain.length - 2]];
          const m = Math.hypot(a[0] - b[0], a[1] - b[1]) || 1;
          extend(chain, [(a[0] - b[0]) / m, (a[1] - b[1]) / m]);
        }
        if (chain.length < 3) { chain.forEach((n) => emitDot(n)); continue; } // too short to read as a worm: plain dots
        const line = chaikin(chain.map((n) => ({ x: pts[n][0], y: pts[n][1] })), 3);
        line.meta = { algorithm: 'tone-worm', kind: 'worm' };
        out.push(line); out.stats.worms++;
      }
      out.stats.points = N; out.stats.minDistanceMm = minDist;
      if (capped) {
        out.capped = true;
        out.message = `Worm Stipple raised Min Distance to ${minDist.toFixed(2)} mm to stay within ${maxDots} points. Raise Max Dots (0 = auto) or shrink the picture for denser work.`;
        notes.push({ control: 'Min Distance', message: out.message });
      }
      return out;
    },
  };
  ToneStyles.register('worm', style);
}(typeof window !== 'undefined' ? window : globalThis));
