/**
 * ToneStyles "contourportrait" and "tickhatch".
 *
 * contourportrait: the picture is cut into subject and background by a tone cutoff. An exact distance
 * transform (Felzenszwalb) gives the distance of every subject cell to the silhouette; iso-lines of that
 * distance are offset lines of the outline, spaced `spacingMm` apart, traced with marching squares
 * (Vectura.ContourTrace). Where the tone is darker than `breakTone` the lines break (a shadow pocket
 * is left open). The picture border counts as a silhouette edge unless `edgeIsBoundary` is off.
 *
 * tickhatch: comma-shaped ticks on staggered rows. Each tick lies along the fold (the direction at right angles to
 * the tone gradient). Where the slope is weak the tick uses the base angle. Length follows tone and slope. A tick
 * is dropped when it would come closer than the pen clamp to an earlier tick. Dark areas keep more ticks.
 * Both styles are bounded by a point/tick budget; notes name Spacing / Row Spacing.
 */
(function registerPortraitTickStyles(root) {
  'use strict';

  const Vectura = (root.Vectura = root.Vectura || {});
  const ToneStyles = Vectura.ToneStyles;
  const U = Vectura.ToneLineUtil;
  const CT = Vectura.ContourTrace;
  if (!ToneStyles || !U || !CT) return;
  const cfg = () => Vectura.TONE_CONFIG || { defaultPenWidthMm: 0.3 };
  const { clamp, num } = U;

  // 1D squared distance transform (Felzenszwalb & Huttenlocher) over f (INF where no feature)
  const INF = 1e12;
  const edt1d = (f, n, d, v, z) => {
    let k = 0; v[0] = 0; z[0] = -INF; z[1] = INF;
    for (let q = 1; q < n; q++) {
      let s;
      for (;;) {
        s = ((f[q] + q * q) - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k]);
        if (s <= z[k] && k > 0) k--; else break;
      }
      if (s <= z[k]) { v[k] = q; z[k + 1] = INF; continue; }
      k++; v[k] = q; z[k] = s; z[k + 1] = INF;
    }
    k = 0;
    for (let q = 0; q < n; q++) {
      while (z[k + 1] < q) k++;
      d[q] = (q - v[k]) * (q - v[k]) + f[v[k]];
    }
  };

  /** Distance (in cells) from every cell to the nearest cell where bg[i] = 1. */
  const distanceToBackground = (bg, cols, rows) => {
    const n = Math.max(cols, rows);
    const f = new Float64Array(n); const d = new Float64Array(n); const v = new Int32Array(n); const z = new Float64Array(n + 1);
    const g = new Float64Array(cols * rows);
    for (let i = 0; i < g.length; i++) g[i] = bg[i] ? 0 : INF;
    for (let x = 0; x < cols; x++) {
      for (let y = 0; y < rows; y++) f[y] = g[y * cols + x];
      edt1d(f, rows, d, v, z);
      for (let y = 0; y < rows; y++) g[y * cols + x] = d[y];
    }
    for (let y = 0; y < rows; y++) {
      for (let x = 0; x < cols; x++) f[x] = g[y * cols + x];
      edt1d(f, cols, d, v, z);
      for (let x = 0; x < cols; x++) g[y * cols + x] = d[x];
    }
    const out = new Float32Array(cols * rows);
    for (let i = 0; i < out.length; i++) out[i] = Math.sqrt(g[i]);
    return out;
  };

  const hash2 = (i, j, seed) => {
    let h = (Math.imul(i + 374761393, 668265263) ^ Math.imul(j + 1274126177, 2246822519) ^ Math.imul(seed + 97, 3266489917)) >>> 0;
    h = Math.imul(h ^ (h >>> 15), 2246822519) >>> 0;
    h = Math.imul(h ^ (h >>> 13), 3266489917) >>> 0;
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
  };

  const sampleGrid = (tone, g) => {
    const cols = Math.ceil(tone.widthMm / g) + 1; const rows = Math.ceil(tone.heightMm / g) + 1;
    const xs = new Float32Array(cols); const ys = new Float32Array(rows);
    for (let i = 0; i < cols; i++) xs[i] = Math.min(tone.x0 + tone.widthMm, tone.x0 + i * g);
    for (let j = 0; j < rows; j++) ys[j] = Math.min(tone.y0 + tone.heightMm, tone.y0 + j * g);
    const F = new Float32Array(cols * rows);
    for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) F[j * cols + i] = tone.sample(xs[i], ys[j]);
    return { cols, rows, xs, ys, F };
  };

  ToneStyles.register('contourportrait', {
    label: 'Contour Portrait',
    defaults: { spacingMm: 1.2, bgCutoff: 0.1, breakTone: 0.8, detailMm: 0.6, smoothMm: 1, minIslandMm2: 6, edgeIsBoundary: true, maxLevels: 300, maxPoints: 1500000 },
    generate(tone, params) {
      const c = cfg(); const p = params || {};
      const penW = num(p.penWidthMm, c.defaultPenWidthMm);
      const minGap = ToneStyles.minGapMm(penW);
      const paths = [];
      let g = Math.max(0.15, num(p.detailMm, 0.6));
      const maxCells = 400000;
      while ((Math.ceil(tone.widthMm / g) + 1) * (Math.ceil(tone.heightMm / g) + 1) > maxCells) g *= 1.25;
      if (g > Math.max(0.15, num(p.detailMm, 0.6)) + 1e-9) U.addNote(paths, 'Detail', 'Grid coarsened to stay within budget: raise Detail (mm) or use a smaller picture area.');
      const grid = sampleGrid(tone, g);
      const { cols, rows } = grid;
      let T = grid.F;
      T = CT.boxBlur(T, cols, rows, Math.round(num(p.smoothMm, 1) / g));
      const cutoff = clamp(num(p.bgCutoff, 0.1), 0, 0.95);
      // subject mask; with a padded border when the picture edge counts as a silhouette edge
      const pad = p.edgeIsBoundary === false ? 0 : 1;
      const pc = cols + 2 * pad; const pr = rows + 2 * pad;
      let mask = new Uint8Array(cols * rows);
      for (let i = 0; i < mask.length; i++) mask[i] = T[i] >= cutoff ? 1 : 0;
      mask = CT.removeSmallIslands(mask, cols, rows, g, Math.max(0, num(p.minIslandMm2, 6)));
      const bg = new Uint8Array(pc * pr);
      for (let j = 0; j < pr; j++) {
        for (let i = 0; i < pc; i++) {
          const ii = i - pad; const jj = j - pad;
          bg[j * pc + i] = ii < 0 || jj < 0 || ii >= cols || jj >= rows ? (pad ? 1 : 0) : (mask[jj * cols + ii] ? 0 : 1);
        }
      }
      const dist = distanceToBackground(bg, pc, pr);
      const D = new Float32Array(cols * rows);
      let dMax = 0;
      for (let j = 0; j < rows; j++) {
        for (let i = 0; i < cols; i++) {
          const dv = mask[j * cols + i] ? dist[(j + pad) * pc + i + pad] * g : 0;
          D[j * cols + i] = dv; if (dv > dMax) dMax = dv;
        }
      }
      if (dMax <= 0) { U.addNote(paths, 'Background Cutoff', 'No subject found: lower Background Cutoff.'); return paths; }
      const spacing = Math.max(num(p.spacingMm, 1.2), minGap, g);
      const maxLevels = Math.max(1, Math.floor(num(p.maxLevels, 300)));
      let step = spacing;
      if (dMax / spacing > maxLevels) { step = dMax / maxLevels; U.addNote(paths, 'Offset Spacing', 'Offset line cap reached: raise Offset Spacing to cover the whole subject.'); }
      const levels = [g * 0.5];
      for (let d = step; d < dMax; d += step) levels.push(d);
      const breakTone = clamp(num(p.breakTone, 0.8), 0.05, 1.01);
      const inside = (x, y) => tone.sample(x, y) < breakTone;
      const traced = CT.traceLevels(D, { xs: grid.xs, ys: grid.ys, cols, rows }, levels, {
        smoothPasses: 3, inside: breakTone > 1 ? null : inside, minGapMm: minGap, maxPoints: Math.max(1000, Math.floor(num(p.maxPoints, 1500000))), meta: { algorithm: 'tone-contourportrait' },
      });
      if (traced.capped) U.addNote(paths, 'Offset Spacing', 'Point budget reached: raise Offset Spacing or Detail.');
      traced.forEach((l) => paths.push(l));
      return paths;
    },
  });

  ToneStyles.register('tickhatch', {
    label: 'Tick Hatch',
    defaults: {
      rowMm: 1.6, tickGapMm: 2.2, minLenMm: 1.2, maxLenMm: 4.5, curl: 0.9, rowAngleDeg: 20, baseAngleDeg: 60, follow: 0.85,
      slopeSmoothMm: 2, lightCut: 0.1, maxTicks: 60000,
    },
    generate(tone, params, rng) {
      const c = cfg(); const p = params || {};
      const penW = num(p.penWidthMm, c.defaultPenWidthMm);
      const minGap = ToneStyles.minGapMm(penW);
      const R = U.rectOf(tone);
      const paths = [];
      let row = Math.max(num(p.rowMm, 1.6), minGap);
      const tgap = Math.max(num(p.tickGapMm, 2.2), minGap);
      const minLen = Math.max(0.3, num(p.minLenMm, 1.2)); const maxLen = Math.max(minLen, num(p.maxLenMm, 4.5));
      const maxTicks = Math.max(100, Math.floor(num(p.maxTicks, 60000)));
      if ((tone.widthMm * tone.heightMm) / (row * tgap) > maxTicks * 2) {
        row = (tone.widthMm * tone.heightMm) / (tgap * maxTicks * 2);
        U.addNote(paths, 'Row Spacing', 'Tick budget reached: raise Row Spacing to keep the full picture.');
      }
      const sg = Math.max(0.5, num(p.slopeSmoothMm, 2) / 2);
      const grid = sampleGrid(tone, sg);
      const B = CT.boxBlur(grid.F, grid.cols, grid.rows, 1);
      const at = (i, j) => B[clamp(j, 0, grid.rows - 1) * grid.cols + clamp(i, 0, grid.cols - 1)];
      const grad = (x, y) => {
        const gx = clamp((x - R.x0) / sg, 0, grid.cols - 1); const gy = clamp((y - R.y0) / sg, 0, grid.rows - 1);
        const i = Math.round(gx); const j = Math.round(gy);
        return { x: (at(i + 1, j) - at(i - 1, j)) / (2 * sg), y: (at(i, j + 1) - at(i, j - 1)) / (2 * sg) };
      };
      const lightCut = clamp(num(p.lightCut, 0.1), 0, 0.95);
      const follow = clamp(num(p.follow, 0.85), 0, 1);
      const curl = clamp(num(p.curl, 0.9), 0, 2);
      const base = (num(p.baseAngleDeg, 60) * Math.PI) / 180;
      const ra = (num(p.rowAngleDeg, 20) * Math.PI) / 180;
      const seed = (rng && typeof rng.nextInt === 'function' ? rng.nextInt() : Math.floor(num(p.seed, 1))) | 0;
      const idx = CT.createClearanceIndex(minGap);
      const rc = Math.cos(ra); const rs = Math.sin(ra);
      // row lattice in a frame rotated by ra, covering the rectangle
      const cx = (R.x0 + R.x1) / 2; const cy = (R.y0 + R.y1) / 2;
      const half = Math.hypot(R.x1 - R.x0, R.y1 - R.y0) / 2;
      const nRows = Math.ceil(half / row);
      let count = 0; let capped = false;
      for (let r = -nRows; r <= nRows && !capped; r++) {
        const off = (r & 1) ? tgap / 2 : 0;
        const nCols = Math.ceil(half / tgap);
        for (let k = -nCols; k <= nCols; k++) {
          const u = k * tgap + off; const v = r * row;
          const x = cx + u * rc - v * rs; const y = cy + u * rs + v * rc;
          if (x < R.x0 || x > R.x1 || y < R.y0 || y > R.y1) continue;
          const t = tone.sample(x, y);
          if (t < lightCut) continue;
          if (hash2(r, k, seed) > clamp(0.3 + t * 1.3, 0, 1)) continue;
          const gr = grad(x, y);
          const gm = Math.hypot(gr.x, gr.y);
          const s = clamp(gm * 10, 0, 1); // slope strength (tone change over 10 mm)
          const fold = Math.atan2(gr.y, gr.x) + Math.PI / 2;
          // blend base angle toward the fold angle (shortest way, direction-less)
          let dA = fold - base; dA = Math.atan2(Math.sin(2 * dA), Math.cos(2 * dA)) / 2;
          const ang = base + dA * s * follow;
          const len = minLen + (maxLen - minLen) * clamp(0.6 * t + 0.4 * s, 0, 1);
          const n = 6;
          const pts = [];
          let px = x; let py = y; let ok = true;
          const sgn = (r & 1) ? -1 : 1;
          for (let q = 0; q <= n; q++) {
            if (q > 0) {
              const uMid = (q - 0.5) / n;
              const th = ang + sgn * curl * uMid * uMid;
              px += Math.cos(th) * (len / n); py += Math.sin(th) * (len / n);
            }
            if (px < R.x0 || px > R.x1 || py < R.y0 || py > R.y1) { ok = false; break; }
            pts.push({ x: px, y: py });
          }
          if (!ok) continue;
          let clear = true;
          for (let q = 1; q < pts.length && clear; q++) for (const sp of idx.dense(pts[q - 1], pts[q])) if (idx.near(sp[0], sp[1])) { clear = false; break; }
          if (!clear) continue;
          pts.meta = { algorithm: 'tone-tick' };
          idx.add(pts);
          paths.push(pts);
          count += 1;
          if (count >= maxTicks) { capped = true; break; }
        }
      }
      if (capped) U.addNote(paths, 'Row Spacing', 'Tick cap reached: raise Row Spacing or Tick Gap.');
      return paths;
    },
  });
}(typeof window !== 'undefined' ? window : globalThis));
