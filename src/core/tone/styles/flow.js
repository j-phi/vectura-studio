/**
 * ToneStyles "flow" — evenly spaced streamlines over a ToneMap.
 *
 *   ToneStyles.generate('flow', tone, { spacingMm, flowMode: 'contour'|'angle', angleDeg, penWidthMm, ... }, rng)
 *
 * Method (Jobard-Lefer evenly-spaced streamlines): a direction (orientation) field is built from the
 * tone gradient. In 'contour' mode lines follow the iso-tone contours (perpendicular to the gradient)
 * and fall back to `angleDeg` where the tone is flat; in 'angle' mode every line follows `angleDeg`.
 * Lines are integrated with RK2, seeded beside existing lines at the local separation, and stop when
 * they get closer than the local test distance to another line, leave the map, or reach light tone.
 * Local separation tightens with darkness: sep(t) = lerp(spacing * lightSpacingFactor, spacing, t).
 * The test distance is never below 1.45 x pen width, so the pen never overlaps itself.
 *
 * w2-image-b: portrait streamlines. `flowMode` picks the direction field: 'contour' (tone iso-lines, legacy),
 * 'edges' (structure-tensor tangents of the picture), 'noise' (flowing SimpleNoise), 'circles', 'rays',
 * 'straight' ('angle' is an alias), 'waves' and (w4-image-d) 'petals' (rings that swell into lobes: petalCount, petalDepth). `edgeBlend` bends any pattern along image edges (weighted by edge
 * strength); `clearance` is the share of the local gap below which a line stops; `gapPens` sets the full-ink gap in
 * pen widths (0 = use `spacingMm`); `turnLimitDeg` caps the turn per mm so lines stay smooth; `seedMode` starts new
 * lines at random, center-out or on a grid. Field from hand-drawn guide curves is not implemented (see lane note).
 *
 * Output: arrays of {x, y} (mm) densely sampled along smooth curves (no `straight` flag).
 * The returned array carries `.capped` (bool), `.message` (string naming the control) and `.stats`.
 * Deterministic: all randomness comes from the supplied rng (or `params.seed`).
 */
(function registerFlowStyle(root) {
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
    spacingMm: 0.8, // line separation at full ink (clamped to >= 1.45 x pen width)
    lightSpacingFactor: 3, // separation at the lightest inked tone = spacing x this
    flowMode: 'contour', // 'contour' follows tone contours, 'angle' uses angleDeg everywhere
    angleDeg: 45, // direction in 'angle' mode and where tone is flat in 'contour' mode
    contourSmoothMm: 6, // how far the tone gradient is smoothed when finding contours
    toneCutoff: 0.04, // lines stop below this coverage
    stepMm: 0.35, // integration step (reduced automatically so spacing stays honest)
    minLengthMm: 3, // shorter lines are dropped
    penWidthMm: 0.3,
    /* w2-image-b */
    edgeBlend: 0.5, // 0..1: share of image-edge direction blended into circles/rays/noise/waves/straight
    clearance: 0.8, // a line stops when closer than this share of the local gap to another line
    gapPens: 0, // full-ink gap in pen widths (0 = use spacingMm)
    // turnLimitDeg (max turn per mm) has no default here: layers saved without it keep the old unlimited turn and
    // two-sided first step. New layers get 45 from TONE_CONFIG.newEntryParams.flow.
    seedMode: 'random', // 'random' | 'center' | 'grid'
    centerX: 0.5, // circles/rays centre and center-out start, 0..1 across the picture
    centerY: 0.5,
    noiseScaleMm: 40, // feature size of the flowing noise
    waveLengthMm: 30, // 'waves' mode
    waveAmpDeg: 30,
    /* end w2-image-b */
    /* w4-image-d */
    petalCount: 6, // 'petals' mode: lobes around the centre
    petalDepth: 0.35, // 'petals' mode: how far the rings swell and shrink (0 = plain circles)
    /* end w4-image-d */
    maxLines: 3000, // work cap: streamlines
    maxPoints: 300000, // work cap: total sampled points
  };

  ToneStyles.register('flow', {
    label: 'Flow',
    defaults: { ...DEFAULTS },
    generate(toneMap, params, rng) {
      const p = { ...DEFAULTS, ...(params || {}) };
      const rand = makeRand(rng, p);
      const penW = Math.max(0.01, num(p.penWidthMm, DEFAULTS.penWidthMm));
      const gap = MIN_GAP_FACTOR * penW;
      const maxLines = Math.max(1, Math.floor(num(p.maxLines, DEFAULTS.maxLines)));
      const maxPoints = Math.max(10, Math.floor(num(p.maxPoints, DEFAULTS.maxPoints)));
      const cutoff = clamp(num(p.toneCutoff, DEFAULTS.toneCutoff), 0, 0.99);
      const factor = Math.max(1, num(p.lightSpacingFactor, DEFAULTS.lightSpacingFactor));
      const x0 = toneMap.x0; const y0 = toneMap.y0;
      const W = Math.max(0, num(toneMap.widthMm, 0)); const H = Math.max(0, num(toneMap.heightMm, 0));
      const x1 = x0 + W; const y1 = y0 + H;
      const out = [];
      out.capped = false; out.message = ''; out.stats = { lines: 0, points: 0, spacingMm: 0 };
      if (W <= 0 || H <= 0) return out;

      const clearance = clamp(num(p.clearance, DEFAULTS.clearance), 0.3, 0.95); // w2-image-b
      const gapPens = Math.max(0, num(p.gapPens, 0));
      let spacing = Math.max(gapPens > 0 ? gapPens * penW : num(p.spacingMm, DEFAULTS.spacingMm), gap / clearance);
      const sepAt = (t, sp) => sp * (1 + (factor - 1) * Math.pow(1 - clamp(t, 0, 1), 1.5));

      // Pre-estimate the work with a coarse tone grid and enlarge spacing when it would blow the budget.
      const estimate = (sp) => {
        const gx = Math.min(96, Math.max(8, Math.ceil(W / 2))); const gy = Math.min(96, Math.max(8, Math.ceil(H / 2)));
        const cw = W / gx; const ch = H / gy; let total = 0; let stepMm = Math.max(0.05, Math.min(num(p.stepMm, DEFAULTS.stepMm), gap * 0.35));
        for (let j = 0; j < gy; j++) for (let i = 0; i < gx; i++) {
          const t = toneMap.sample(x0 + (i + 0.5) * cw, y0 + (j + 0.5) * ch);
          if (t > cutoff) total += (cw * ch) / sepAt(t, sp) / stepMm;
        }
        return total;
      };
      const budget = Math.min(maxPoints, maxLines * 200) * 0.9;
      const est0 = estimate(spacing);
      if (est0 > budget) {
        // Total length scales ~ 1/spacing, so scale spacing by the ratio (with a little headroom).
        spacing *= (est0 / budget) * 1.05;
        out.capped = true;
      }
      const dtestAt = (t) => Math.max(gap, clearance * sepAt(t, spacing));
      // Step size: small enough that point-to-point checks track polyline spacing (<= ~0.35 x gap).
      const step = Math.max(0.05, Math.min(num(p.stepMm, DEFAULTS.stepMm), gap * 0.35));
      const minLen = Math.max(0, num(p.minLengthMm, DEFAULTS.minLengthMm));
      const maxTurn = p.turnLimitDeg == null ? Infinity : (clamp(num(p.turnLimitDeg, 45), 1, 360) * Math.PI / 180) * step; // radians per step; Infinity = limit off (old layers)

      // ---- Orientation field (doubled-angle vectors on a grid, bilinear) ----
      const fieldCell = Math.max(0.4, Math.max(W, H) / 400, toneMap.cellSizeMm || 0.5);
      const fc = Math.ceil(W / fieldCell) + 1; const fr = Math.ceil(H / fieldCell) + 1;
      const fa = new Float32Array(fc * fr); const fb = new Float32Array(fc * fr);
      const modeRaw = String(p.flowMode || 'contour');
      const mode = modeRaw === 'angle' ? 'straight' : modeRaw;
      const base = (num(p.angleDeg, 45) * Math.PI) / 180;
      const ca = Math.cos(2 * base); const sa = Math.sin(2 * base);
      const smoothRad = Math.max(1, Math.round(num(p.contourSmoothMm, DEFAULTS.contourSmoothMm) / fieldCell / 2));
      const blurGrid = (src, rad) => {
        const blur = (a, len, count, stride, stp) => {
          const dst = new Float32Array(a.length);
          for (let line = 0; line < count; line++) {
            const o = line * stride; let sum = 0;
            for (let k = -rad; k <= rad; k++) sum += a[o + clamp(k, 0, len - 1) * stp];
            for (let i = 0; i < len; i++) {
              dst[o + i * stp] = sum / (2 * rad + 1);
              sum += a[o + clamp(i + rad + 1, 0, len - 1) * stp] - a[o + clamp(i - rad, 0, len - 1) * stp];
            }
          }
          return dst;
        };
        let g = src;
        for (let n = 0; n < 2; n++) { g = blur(g, fc, fr, fc, 1); g = blur(g, fr, fc, 1, fc); }
        return g;
      };
      // Tone resampled on the field grid and blurred so gradients are isotropic and smooth.
      const smoothTone = () => {
        const g = new Float32Array(fc * fr);
        for (let j = 0; j < fr; j++) for (let i = 0; i < fc; i++) g[j * fc + i] = toneMap.sample(x0 + i * fieldCell, y0 + j * fieldCell);
        return blurGrid(g, smoothRad);
      };
      const gradAt = (g, i, j) => [
        (g[j * fc + Math.min(fc - 1, i + 1)] - g[j * fc + Math.max(0, i - 1)]) / (2 * fieldCell),
        (g[Math.min(fr - 1, j + 1) * fc + i] - g[Math.max(0, j - 1) * fc + i]) / (2 * fieldCell),
      ];
      if (mode === 'contour') {
        const g = smoothTone();
        for (let j = 0; j < fr; j++) for (let i = 0; i < fc; i++) {
          const [gxv, gyv] = gradAt(g, i, j);
          const mag = Math.hypot(gxv, gyv);
          const w = clamp(mag / 0.002, 0, 1); // 0.002 coverage per mm = full contour weight
          const th = Math.atan2(gxv, -gyv); // contour direction = gradient rotated 90 degrees
          fa[j * fc + i] = w * Math.cos(2 * th) + (1 - w) * ca;
          fb[j * fc + i] = w * Math.sin(2 * th) + (1 - w) * sa;
        }
      } else {
        // Pattern angle (radians) at a point for the chosen direction field.
        const cx = x0 + clamp(num(p.centerX, 0.5), 0, 1) * W; const cy = y0 + clamp(num(p.centerY, 0.5), 0, 1) * H;
        const noiseScale = Math.max(1, num(p.noiseScaleMm, DEFAULTS.noiseScaleMm));
        const waveLen = Math.max(1, num(p.waveLengthMm, DEFAULTS.waveLengthMm));
        const waveAmp = (num(p.waveAmpDeg, DEFAULTS.waveAmpDeg) * Math.PI) / 180;
        const NoiseCtor = Vectura.SimpleNoise;
        // Only 'noise' draws from the RNG here: any other mode must leave the stream untouched (legacy 'angle' parity).
        const noise = mode === 'noise' && NoiseCtor ? new NoiseCtor(Math.floor(rand() * 100000)) : null;
        const pattern = (x, y) => {
          switch (mode) {
            case 'circles': return Math.atan2(y - cy, x - cx) + Math.PI / 2;
            case 'petals': { // w4-image-d: level sets of r * (1 + depth * cos(k * theta)); tangent = gradient angle + 90 degrees
              const th = Math.atan2(y - cy, x - cx); const k = Math.max(1, Math.round(num(p.petalCount, DEFAULTS.petalCount)));
              const d = clamp(num(p.petalDepth, DEFAULTS.petalDepth), 0, 0.95);
              return th + Math.atan2(-d * k * Math.sin(k * th), 1 + d * Math.cos(k * th)) + Math.PI / 2;
            }
            case 'rays': return Math.atan2(y - cy, x - cx);
            case 'waves': return base + waveAmp * Math.sin((2 * Math.PI * ((x - x0) * Math.cos(base) + (y - y0) * Math.sin(base))) / waveLen);
            case 'noise': return noise ? noise.noise2D(x / noiseScale, y / noiseScale) * Math.PI * 1.5 + base : base;
            default: return base; // 'straight'
          }
        };
        const blend = mode === 'edges' ? 1 : modeRaw === 'angle' ? 0 : clamp(num(p.edgeBlend, DEFAULTS.edgeBlend), 0, 1);
        let ex = null; let ey = null; let ew = null;
        if (blend > 0) {
          // Structure tensor J = G_rho * (grad g)(grad g)^T; edge tangent = minor eigenvector.
          const g = smoothTone();
          const jxx = new Float32Array(fc * fr); const jyy = new Float32Array(fc * fr); const jxy = new Float32Array(fc * fr);
          for (let j = 0; j < fr; j++) for (let i = 0; i < fc; i++) {
            const [gxv, gyv] = gradAt(g, i, j);
            jxx[j * fc + i] = gxv * gxv; jyy[j * fc + i] = gyv * gyv; jxy[j * fc + i] = gxv * gyv;
          }
          const bxx = blurGrid(jxx, smoothRad); const byy = blurGrid(jyy, smoothRad); const bxy = blurGrid(jxy, smoothRad);
          ex = new Float32Array(fc * fr); ey = new Float32Array(fc * fr); ew = new Float32Array(fc * fr);
          for (let n = 0; n < fc * fr; n++) {
            const a = bxx[n] - byy[n]; const b = 2 * bxy[n]; const mag = Math.hypot(a, b);
            if (mag > 1e-12) { ex[n] = -a / mag; ey[n] = -b / mag; } // tangent = gradient angle + 90 degrees (doubled: negate)
            ew[n] = clamp(Math.sqrt(mag) / 0.002, 0, 1);
          }
        }
        for (let j = 0; j < fr; j++) for (let i = 0; i < fc; i++) {
          const n = j * fc + i;
          const th = pattern(x0 + i * fieldCell, y0 + j * fieldCell);
          const pa = Math.cos(2 * th); const pb = Math.sin(2 * th);
          const k = ew ? blend * ew[n] : 0;
          fa[n] = (1 - k) * pa + k * (ex ? ex[n] : 0); fb[n] = (1 - k) * pb + k * (ey ? ey[n] : 0);
        }
      }
      let lastAngle = base;
      const orient = (x, y) => {
        const gx = clamp((x - x0) / fieldCell, 0, fc - 1); const gy = clamp((y - y0) / fieldCell, 0, fr - 1);
        const i0 = Math.floor(gx); const j0 = Math.floor(gy);
        const i1 = Math.min(fc - 1, i0 + 1); const j1 = Math.min(fr - 1, j0 + 1);
        const tx = gx - i0; const ty = gy - j0;
        const lerp2 = (d) => (d[j0 * fc + i0] * (1 - tx) + d[j0 * fc + i1] * tx) * (1 - ty) + (d[j1 * fc + i0] * (1 - tx) + d[j1 * fc + i1] * tx) * ty;
        const a = lerp2(fa); const b = lerp2(fb);
        if (a * a + b * b > 1e-8) lastAngle = 0.5 * Math.atan2(b, a);
        return lastAngle;
      };
      // Direction vector at (x,y) choosing the sign closest to (px,py).
      const dirAt = (x, y, px, py) => {
        const th = orient(x, y); let dx = Math.cos(th); let dy = Math.sin(th);
        if (dx * px + dy * py < 0) { dx = -dx; dy = -dy; }
        return [dx, dy];
      };

      // ---- Occupancy grid of accepted points ----
      const cell = gap;
      const gc = Math.ceil(W / cell) + 1; const gr = Math.ceil(H / cell) + 1;
      const buckets = new Map();
      const keyOf = (i, j) => j * gc + i;
      const addPoint = (x, y, lineId) => {
        const k = keyOf(Math.floor((x - x0) / cell), Math.floor((y - y0) / cell));
        let b = buckets.get(k); if (!b) { b = []; buckets.set(k, b); }
        b.push(x, y, lineId);
      };
      // True when another line lies within r of (x,y).
      const blocked = (x, y, r) => {
        const ci = Math.floor((x - x0) / cell); const cj = Math.floor((y - y0) / cell);
        const span = Math.ceil(r / cell); const r2 = r * r;
        for (let j = Math.max(0, cj - span); j <= Math.min(gr - 1, cj + span); j++) {
          for (let i = Math.max(0, ci - span); i <= Math.min(gc - 1, ci + span); i++) {
            const b = buckets.get(keyOf(i, j)); if (!b) continue;
            for (let n = 0; n < b.length; n += 3) {
              const dx = b[n] - x; const dy = b[n + 1] - y;
              if (dx * dx + dy * dy < r2) return true;
            }
          }
        }
        return false;
      };
      const inside = (x, y) => x >= x0 && x <= x1 && y >= y0 && y <= y1;

      let lineCount = 0; let pointCount = 0; let truncated = false;
      const lines = [];
      // The line under construction is not in the grid yet: a head point must stay r away from every earlier
      // point of this line except the `lookback` points just behind the head. `other` is the already-traced half.
      const selfBlocked = (x, y, r, other, pts, lookback) => {
        const r2 = r * r;
        for (let n = 0; n < pts.length - lookback; n++) {
          const dx = pts[n].x - x; const dy = pts[n].y - y;
          if (dx * dx + dy * dy < r2) return true;
        }
        for (let n = lookback; n < other.length; n++) {
          const dx = other[n].x - x; const dy = other[n].y - y;
          if (dx * dx + dy * dy < r2) return true;
        }
        return false;
      };
      // Integrate one direction from (sx,sy).
      const trace = (sx, sy, dirSign, other, initDir) => {
        let x = sx; let y = sy; let px = initDir[0] * dirSign; let py = initDir[1] * dirSign;
        const pts = [];
        const lookback = Math.ceil(1.5 * Math.max(gap, spacing) / step) + 2;
        for (let n = 0; n < 20000; n++) {
          const [d1x, d1y] = dirAt(x, y, px, py);
          let [d2x, d2y] = dirAt(x + d1x * step * 0.5, y + d1y * step * 0.5, d1x, d1y);
          if (n === 0 && maxTurn < Math.PI / 2) { d2x = px; d2y = py; } // first step goes straight so the two halves join without a double turn
          else if (maxTurn < Math.PI / 2) { // w2-image-b: limit the turn per step so lines stay smooth
            const cr = px * d2y - py * d2x; const dt = px * d2x + py * d2y;
            const dl = Math.atan2(cr, dt);
            if (Math.abs(dl) > maxTurn) {
              const a = Math.atan2(py, px) + Math.sign(dl) * maxTurn;
              d2x = Math.cos(a); d2y = Math.sin(a);
            }
          }
          const nx = x + d2x * step; const ny = y + d2y * step;
          if (!inside(nx, ny)) break;
          const t = toneMap.sample(nx, ny);
          if (t <= cutoff) break;
          const r = dtestAt(t);
          if (blocked(nx, ny, r) || selfBlocked(nx, ny, r, other, pts, lookback)) break;
          pts.push({ x: nx, y: ny });
          x = nx; y = ny; px = d2x; py = d2y;
          if (pointCount + pts.length > maxPoints) { truncated = true; break; }
        }
        return pts;
      };

      const queue = [];
      const startLine = (sx, sy) => {
        const lineId = lines.length + 1;
        if (!inside(sx, sy)) return false;
        const t = toneMap.sample(sx, sy);
        if (t <= cutoff || blocked(sx, sy, dtestAt(t))) return false;
        const d0 = (() => { const th = orient(sx, sy); return [Math.cos(th), Math.sin(th)]; })();
        const seed = [{ x: sx, y: sy }];
        const fwd = trace(sx, sy, 1, seed, d0);
        const bwd = trace(sx, sy, -1, seed.concat(fwd), d0);
        const pts = bwd.reverse().concat(seed, fwd);
        // Drop lines that are too short.
        let len = 0;
        for (let i = 1; i < pts.length; i++) len += Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y);
        if (len < minLen || pts.length < 3) return false;
        lines.push(pts);
        for (const q of pts) addPoint(q.x, q.y, lineId);
        lineCount++; pointCount += pts.length;
        queue.push(pts);
        return true;
      };

      // Seed points beside existing lines at the local separation.
      const tryNeighbors = (pts) => {
        const stride = Math.max(1, Math.round((0.8 * gap) / step));
        for (let n = 0; n < pts.length; n += stride) {
          if (lineCount >= maxLines) { truncated = true; return; }
          if (pointCount >= maxPoints) { truncated = true; return; }
          const q = pts[n];
          const a = pts[Math.max(0, n - 1)]; const b = pts[Math.min(pts.length - 1, n + 1)];
          let tx = b.x - a.x; let ty = b.y - a.y; const tl = Math.hypot(tx, ty) || 1; tx /= tl; ty /= tl;
          const t = toneMap.sample(q.x, q.y);
          const sep = sepAt(t, spacing);
          for (const s of [1, -1]) {
            const sx = q.x - ty * sep * s; const sy = q.y + tx * sep * s;
            startLine(sx, sy);
          }
        }
      };

      // Initial seeds: random tries (default), or a lattice taken center-out / in grid order (w2-image-b).
      // After each exhausted region the next seed is tried so separate dark areas are reached.
      const tries = 400;
      let seedTries = 0;
      const seedMode = String(p.seedMode || 'random');
      let lattice = null; let latticeAt = 0;
      if (seedMode === 'center' || seedMode === 'grid') {
        const pitch = Math.max(spacing * 2, Math.sqrt((W * H) / 3000), gap * 2);
        const cxs = x0 + clamp(num(p.centerX, 0.5), 0, 1) * W; const cys = y0 + clamp(num(p.centerY, 0.5), 0, 1) * H;
        lattice = [];
        for (let yy = y0 + pitch / 2; yy < y1; yy += pitch) for (let xx = x0 + pitch / 2; xx < x1; xx += pitch) {
          lattice.push([xx + (rand() - 0.5) * pitch * 0.3, yy + (rand() - 0.5) * pitch * 0.3]);
        }
        if (seedMode === 'center') lattice.sort((m, n) => Math.hypot(m[0] - cxs, m[1] - cys) - Math.hypot(n[0] - cxs, n[1] - cys));
      }
      const nextSeed = () => {
        if (lattice) {
          while (latticeAt < lattice.length) {
            const [sx, sy] = lattice[latticeAt++];
            if (toneMap.sample(sx, sy) > cutoff * 2 && startLine(sx, sy)) return true;
          }
          return false;
        }
        while (seedTries < tries * 5) {
          seedTries++;
          const sx = x0 + rand() * W; const sy = y0 + rand() * H;
          if (toneMap.sample(sx, sy) > cutoff * 2 && startLine(sx, sy)) return true;
        }
        return false;
      };
      let go = nextSeed();
      while (go && !truncated) {
        while (queue.length && !truncated) tryNeighbors(queue.shift());
        if (truncated) break;
        go = nextSeed();
      }
      if (truncated) out.capped = true;

      // Light smoothing (3-point) keeps the curves free of integration wobble; endpoints stay put.
      for (const pts of lines) {
        const sm = pts.slice();
        for (let pass = 0; pass < 2; pass++) {
          for (let i = 1; i < sm.length - 1; i++) {
            const a = pts[i - 1]; const b = pts[i]; const c = pts[i + 1];
            sm[i] = { x: (a.x + 2 * b.x + c.x) / 4, y: (a.y + 2 * b.y + c.y) / 4 };
          }
        }
        sm.meta = { algorithm: 'tone-flow' };
        out.push(sm);
      }
      out.stats = { lines: out.length, points: pointCount, spacingMm: spacing };
      if (out.capped) {
        out.message = truncated
          ? `Flow reached its line/point limit (${maxLines} lines / ${maxPoints} points). Increase Spacing or raise Max Lines to cover the whole image.`
          : `Flow spacing was raised to ${spacing.toFixed(2)} mm to stay within ${maxLines} lines / ${maxPoints} points. Increase Spacing or raise Max Lines for denser lines.`;
      }
      return out;
    },
  });
}(typeof window !== 'undefined' ? window : globalThis));
