/**
 * ContourTrace — reusable contour tracing for scalar rasters (tone, travel time, depth). Pure; no DOM.
 * Registers `Vectura.ContourTrace`. Shared by the Contour and Topography tone styles and intended for the
 * later depth-map contour portrait.
 *
 *   boxBlur(F, cols, rows, r)                      two-pass box blur (radius in cells)
 *   traceLevel(F, xs, ys, cols, rows, level)       marching squares -> polylines of {x,y} (closed loops repeat point 0)
 *   smoothLine(pts, passes)                        moving-average smoothing, endpoints/loop closure kept
 *   polygonArea(pts) / isClosed(pts)               shoelace area (mm^2) / loop test
 *   removeSmallIslands(mask, cols, rows, cellMm, minAreaMm2)
 *                                                  4-connected components of a 0/1 mask smaller than the area are cleared
 *   clipToMask(lines, inside)                      keeps the runs of polylines whose segment midpoints satisfy inside(x, y)
 *   dropSmallLoops(lines, minAreaMm2)              removes closed loops enclosing less than the area
 *   createClearanceIndex(minGapMm)                 .near(x, y) / .add(polyline): sampled at half the gap (true clearance >= ~0.96 x gap)
 *   fastMarch(speed, cols, rows, cellMm, sx, sy)   Eikonal travel times from a source (grid units)
 *   traceLevels(F, grid, levels, opts)             levels -> paths with clip, island filter and clearance (see below)
 */
(function registerContourTrace(root) {
  'use strict';

  const Vectura = (root.Vectura = root.Vectura || {});
  const U = Vectura.ToneLineUtil || {
    clamp: (v, a, b) => (v < a ? a : v > b ? b : v),
  };

  const boxBlur = (src, cols, rows, r) => {
    if (r < 1) return src;
    let a = src;
    for (let pass = 0; pass < 2; pass++) {
      const tmp = new Float32Array(a.length);
      for (let j = 0; j < rows; j++) {
        for (let i = 0; i < cols; i++) {
          let s = 0;
          for (let k = -r; k <= r; k++) s += a[j * cols + U.clamp(i + k, 0, cols - 1)];
          tmp[j * cols + i] = s / (2 * r + 1);
        }
      }
      const out = new Float32Array(a.length);
      for (let j = 0; j < rows; j++) {
        for (let i = 0; i < cols; i++) {
          let s = 0;
          for (let k = -r; k <= r; k++) s += tmp[U.clamp(j + k, 0, rows - 1) * cols + i];
          out[j * cols + i] = s / (2 * r + 1);
        }
      }
      a = out;
    }
    return a;
  };

  // Marching squares for one level. Returns polylines of {x,y}; closed loops repeat the first point.
  const traceLevel = (F, xs, ys, cols, rows, level) => {
    const segs = []; // [keyA, ax, ay, keyB, bx, by]
    const hKey = (i, j) => j * cols + i; // edge (i,j)-(i+1,j)
    const vOff = cols * rows;
    const vKey = (i, j) => vOff + j * cols + i; // edge (i,j)-(i,j+1)
    for (let j = 0; j < rows - 1; j++) {
      for (let i = 0; i < cols - 1; i++) {
        const v00 = F[j * cols + i]; const v10 = F[j * cols + i + 1];
        const v01 = F[(j + 1) * cols + i]; const v11 = F[(j + 1) * cols + i + 1];
        let idx = 0;
        if (v00 >= level) idx |= 1; if (v10 >= level) idx |= 2; if (v11 >= level) idx |= 4; if (v01 >= level) idx |= 8;
        if (idx === 0 || idx === 15) continue;
        const lerp = (a, b) => (level - a) / (b - a);
        const top = () => { const t = lerp(v00, v10); return [hKey(i, j), xs[i] + (xs[i + 1] - xs[i]) * t, ys[j]]; };
        const bottom = () => { const t = lerp(v01, v11); return [hKey(i, j + 1), xs[i] + (xs[i + 1] - xs[i]) * t, ys[j + 1]]; };
        const left = () => { const t = lerp(v00, v01); return [vKey(i, j), xs[i], ys[j] + (ys[j + 1] - ys[j]) * t]; };
        const right = () => { const t = lerp(v10, v11); return [vKey(i + 1, j), xs[i + 1], ys[j] + (ys[j + 1] - ys[j]) * t]; };
        const add = (a, b) => segs.push([a[0], a[1], a[2], b[0], b[1], b[2]]);
        switch (idx) {
          case 1: case 14: add(top(), left()); break;
          case 2: case 13: add(top(), right()); break;
          case 3: case 12: add(left(), right()); break;
          case 4: case 11: add(right(), bottom()); break;
          case 6: case 9: add(top(), bottom()); break;
          case 7: case 8: add(left(), bottom()); break;
          case 5: case 10: {
            const centre = (v00 + v10 + v01 + v11) / 4 >= level;
            if ((idx === 5) === centre) { add(top(), right()); add(left(), bottom()); } else { add(top(), left()); add(right(), bottom()); }
            break;
          }
          default: break;
        }
      }
    }
    // Chain segments by shared edge key.
    const byKey = new Map();
    segs.forEach((s, n) => {
      [s[0], s[3]].forEach((k) => { if (!byKey.has(k)) byKey.set(k, []); byKey.get(k).push(n); });
    });
    const used = new Uint8Array(segs.length);
    const lines = [];
    const next = (key, from) => {
      const list = byKey.get(key) || [];
      for (const n of list) if (!used[n] && n !== from) return n;
      return -1;
    };
    for (let s0 = 0; s0 < segs.length; s0++) {
      if (used[s0]) continue;
      used[s0] = 1;
      const s = segs[s0];
      const pts = [{ x: s[1], y: s[2] }, { x: s[4], y: s[5] }];
      let endKey = s[3]; let startKey = s[0];
      const extend = (forward) => {
        for (;;) {
          const key = forward ? endKey : startKey;
          const n = next(key, -1);
          if (n < 0) return;
          used[n] = 1;
          const g = segs[n];
          const fromA = g[0] === key;
          const p = fromA ? { x: g[4], y: g[5] } : { x: g[1], y: g[2] };
          const k2 = fromA ? g[3] : g[0];
          if (forward) { pts.push(p); endKey = k2; } else { pts.unshift(p); startKey = k2; }
          if (endKey === startKey) return;
        }
      };
      extend(true);
      if (endKey !== startKey) extend(false);
      if (endKey === startKey && pts.length > 2) pts.push({ x: pts[0].x, y: pts[0].y });
      lines.push(pts);
    }
    return lines;
  };

  // Moving-average smoothing that keeps open endpoints (and the rectangle edge) fixed.
  const smoothLine = (pts, passes) => {
    if (pts.length < 4 || passes < 1) return pts;
    const closed = Math.hypot(pts[0].x - pts[pts.length - 1].x, pts[0].y - pts[pts.length - 1].y) < 1e-9;
    let cur = closed ? pts.slice(0, -1) : pts.slice();
    for (let n = 0; n < passes; n++) {
      const m = cur.length;
      cur = cur.map((p, i) => {
        if (!closed && (i === 0 || i === m - 1)) return p;
        const a = cur[(i - 1 + m) % m]; const b = cur[(i + 1) % m];
        return { x: (a.x + 2 * p.x + b.x) / 4, y: (a.y + 2 * p.y + b.y) / 4 };
      });
    }
    if (closed) cur.push({ x: cur[0].x, y: cur[0].y });
    return cur;
  };

  const isClosed = (pts) => pts.length > 3 && Math.hypot(pts[0].x - pts[pts.length - 1].x, pts[0].y - pts[pts.length - 1].y) < 1e-9;

  const polygonArea = (pts) => {
    let s = 0;
    for (let i = 0; i < pts.length - 1; i++) s += pts[i].x * pts[i + 1].y - pts[i + 1].x * pts[i].y;
    return Math.abs(s) / 2;
  };

  const dropSmallLoops = (lines, minAreaMm2) => (minAreaMm2 > 0
    ? lines.filter((l) => !(isClosed(l) && polygonArea(l) < minAreaMm2))
    : lines);

  // Clears 4-connected components of `mask` (1 = keep) whose area (cells x cell^2) is below minAreaMm2.
  const removeSmallIslands = (mask, cols, rows, cellMm, minAreaMm2) => {
    const out = Uint8Array.from(mask);
    const seen = new Uint8Array(mask.length);
    const minCells = Math.max(0, minAreaMm2) / (cellMm * cellMm);
    const stack = []; let removed = 0;
    for (let s = 0; s < mask.length; s++) {
      if (!mask[s] || seen[s]) continue;
      const comp = []; stack.push(s); seen[s] = 1;
      while (stack.length) {
        const c = stack.pop(); comp.push(c);
        const i = c % cols; const j = (c - i) / cols;
        if (i > 0 && mask[c - 1] && !seen[c - 1]) { seen[c - 1] = 1; stack.push(c - 1); }
        if (i < cols - 1 && mask[c + 1] && !seen[c + 1]) { seen[c + 1] = 1; stack.push(c + 1); }
        if (j > 0 && mask[c - cols] && !seen[c - cols]) { seen[c - cols] = 1; stack.push(c - cols); }
        if (j < rows - 1 && mask[c + cols] && !seen[c + cols]) { seen[c + cols] = 1; stack.push(c + cols); }
      }
      if (comp.length < minCells) { removed++; for (const c of comp) out[c] = 0; }
    }
    out.removed = removed;
    return out;
  };

  // Splits polylines where a segment midpoint falls outside the mask; returns the kept runs.
  const clipToMask = (lines, inside) => {
    const out = [];
    for (const line of lines) {
      let run = [];
      for (let i = 1; i < line.length; i++) {
        const a = line[i - 1]; const b = line[i];
        if (inside((a.x + b.x) / 2, (a.y + b.y) / 2)) { if (!run.length) run.push(a); run.push(b); } else { if (run.length > 1) out.push(run); run = []; }
      }
      if (run.length > 1) out.push(run);
    }
    return out;
  };

  const createClearanceIndex = (minGapMm) => {
    const cell = minGapMm; const map = new Map();
    const key = (cx, cy) => cx * 100003 + cy;
    const step = minGapMm / 2;
    const near = (x, y) => {
      const cx = Math.floor(x / cell); const cy = Math.floor(y / cell);
      for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) {
        const list = map.get(key(cx + a, cy + b));
        if (list) for (let n = 0; n < list.length; n += 2) if (Math.hypot(list[n] - x, list[n + 1] - y) < minGapMm) return true;
      }
      return false;
    };
    const dense = (a, b) => {
      const n = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / step)); const out = [];
      for (let s = 0; s <= n; s++) out.push([a.x + ((b.x - a.x) * s) / n, a.y + ((b.y - a.y) * s) / n]);
      return out;
    };
    const add = (line) => {
      for (let i = 1; i < line.length; i++) for (const q of dense(line[i - 1], line[i])) {
        const k = key(Math.floor(q[0] / cell), Math.floor(q[1] / cell));
        let l = map.get(k); if (!l) { l = []; map.set(k, l); } l.push(q[0], q[1]);
      }
    };
    return { near, add, dense };
  };


  /**
   * First-order fast marching (Eikonal |grad T| = 1 / speed) on a cols x rows grid with node spacing `cellMm`.
   * `speed` is a Float32Array of positive values (clamped to >= 1e-4). The source node is the one nearest (sx, sy)
   * given in grid units (fractional allowed). Returns Float64Array of travel times (same units as mm / speed).
   * Deterministic; O(n log n).
   */
  const fastMarch = (speed, cols, rows, cellMm, sx, sy) => {
    const n = cols * rows;
    const T = new Float64Array(n).fill(Infinity); // Float64: heap keys are doubles, a Float32 store would make the stale-entry test skip real nodes
    const done = new Uint8Array(n);
    const heapT = []; const heapI = [];
    const push = (t, i) => {
      let c = heapT.length; heapT.push(t); heapI.push(i);
      while (c > 0) {
        const par = (c - 1) >> 1;
        if (heapT[par] <= t) break;
        heapT[c] = heapT[par]; heapI[c] = heapI[par]; c = par;
      }
      heapT[c] = t; heapI[c] = i;
    };
    const pop = () => {
      const t0 = heapT[0]; const i0 = heapI[0];
      const t = heapT.pop(); const i = heapI.pop();
      const len = heapT.length;
      if (len > 0) {
        let c = 0;
        for (;;) {
          let l = 2 * c + 1; if (l >= len) break;
          if (l + 1 < len && heapT[l + 1] < heapT[l]) l++;
          if (heapT[l] >= t) break;
          heapT[c] = heapT[l]; heapI[c] = heapI[l]; c = l;
        }
        heapT[c] = t; heapI[c] = i;
      }
      return [t0, i0];
    };
    const at = (i, j) => (i < 0 || j < 0 || i >= cols || j >= rows ? Infinity : T[j * cols + i]);
    const solve = (i, j) => {
      const a = Math.min(at(i - 1, j), at(i + 1, j)); const b = Math.min(at(i, j - 1), at(i, j + 1));
      const h = cellMm / Math.max(1e-4, speed[j * cols + i]);
      if (!Number.isFinite(a) && !Number.isFinite(b)) return Infinity;
      const lo = Math.min(a, b); const hi = Math.max(a, b);
      if (!Number.isFinite(hi) || hi - lo >= h) return lo + h;
      return (a + b + Math.sqrt(2 * h * h - (a - b) * (a - b))) / 2;
    };
    const si = Math.max(0, Math.min(cols - 1, Math.round(sx))); const sj = Math.max(0, Math.min(rows - 1, Math.round(sy)));
    T[sj * cols + si] = 0; push(0, sj * cols + si);
    while (heapT.length) {
      const [t, idx] = pop();
      if (done[idx] || t > T[idx]) continue;
      done[idx] = 1;
      const i = idx % cols; const j = (idx - i) / cols;
      const nb = [[i - 1, j], [i + 1, j], [i, j - 1], [i, j + 1]];
      for (const [ni, nj] of nb) {
        if (ni < 0 || nj < 0 || ni >= cols || nj >= rows) continue;
        const k = nj * cols + ni;
        if (done[k]) continue;
        const nt = solve(ni, nj);
        if (nt < T[k]) { T[k] = nt; push(nt, k); }
      }
    }
    return T;
  };

  /**
   * Traces `levels` (array of numbers) on F over `grid` = { xs, ys, cols, rows }. Options:
   *   smoothPasses (3), minGapMm (0 = no clearance between levels), inside(x,y) (clip), minIslandMm2 (drop small loops),
   *   maxPoints (budget), meta (merged into path.meta, plus `level` index).
   * Levels are traced in the order given; a level never comes closer than minGapMm to an earlier one (the offending
   * stretch is dropped). Returns paths with `.capped` (bool).
   */
  const traceLevels = (F, grid, levels, opts) => {
    const o = opts || {};
    const { xs, ys, cols, rows } = grid;
    const idx = o.minGapMm > 0 ? createClearanceIndex(o.minGapMm) : null;
    const paths = []; paths.capped = false; let total = 0;
    for (let k = 0; k < levels.length && !paths.capped; k++) {
      let lines = traceLevel(F, xs, ys, cols, rows, levels[k]).map((l) => smoothLine(l, o.smoothPasses == null ? 3 : o.smoothPasses));
      if (o.inside) lines = clipToMask(lines, o.inside).concat([]);
      lines = dropSmallLoops(lines, o.minIslandMm2 || 0);
      const accepted = [];
      for (const line of lines) {
        let run = [];
        const flush = () => { if (run.length > 1) { accepted.push(run); total += run.length; } run = []; };
        for (let i = 1; i < line.length; i++) {
          const a = line[i - 1]; const b = line[i];
          let ok = true;
          if (idx && k > 0) for (const q of idx.dense(a, b)) if (idx.near(q[0], q[1])) { ok = false; break; }
          if (ok) { if (!run.length) run.push(a); run.push(b); } else flush();
        }
        flush();
        if (o.maxPoints && total > o.maxPoints) { paths.capped = true; break; }
      }
      for (const run of accepted) {
        run.meta = { ...(o.meta || {}), level: k };
        paths.push(run);
        if (idx) idx.add(run);
      }
    }
    return paths;
  };

  Vectura.ContourTrace = {
    boxBlur, traceLevel, smoothLine, polygonArea, isClosed, removeSmallIslands, clipToMask, dropSmallLoops,
    createClearanceIndex, traceLevels, fastMarch,
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = Vectura.ContourTrace;
}(typeof window !== 'undefined' ? window : globalThis));
