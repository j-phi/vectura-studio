/**
 * ToneStyles "contour" — iso-lines of tone (like a topographic map of the picture). The tone is
 * sampled to a grid, smoothed, and traced with marching squares at evenly spaced levels; the
 * polylines are smoothed again and emitted densely (the layer's Curves fit makes them beziers).
 * Spacing clamp: a level never comes closer than the pen clamp to a lower level, so dense steep
 * areas drop the offending stretch of the later level rather than overlapping the pen. Clearance is
 * checked on points sampled at half the minimum gap (true clearance >= ~0.96 x the gap).
 */
(function registerContourStyle(root) {
  'use strict';

  const Vectura = (root.Vectura = root.Vectura || {});
  const ToneStyles = Vectura.ToneStyles;
  const U = Vectura.ToneLineUtil;
  if (!ToneStyles || !U) return;
  const cfg = () => Vectura.TONE_CONFIG || { defaultPenWidthMm: 0.3 };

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

  ToneStyles.register('contour', {
    label: 'Contour',
    defaults: { levels: 6, detailMm: 0.6, smoothMm: 1.2, minTone: 0.08, maxTone: 0.92, maxPoints: 1500000, /* w2-fills */ indexEvery: 0, indexPenSlot: 0 /* end w2-fills */ },
    generate(tone, params) {
      const c = cfg(); const p = params || {};
      const penW = U.num(p.penWidthMm, c.defaultPenWidthMm);
      const minGap = ToneStyles.minGapMm(penW);
      const levels = U.clamp(Math.round(U.num(p.levels, 6)), 1, 24);
      const lo = U.clamp(U.num(p.minTone, 0.08), 0.01, 0.98); const hi = U.clamp(U.num(p.maxTone, 0.92), lo, 0.99);
      const maxPoints = Math.max(1000, Math.floor(U.num(p.maxPoints, 1500000)));
      const paths = [];
      let g = Math.max(0.1, U.num(p.detailMm, 0.6));
      const maxCells = 400000;
      while ((Math.ceil(tone.widthMm / g) + 1) * (Math.ceil(tone.heightMm / g) + 1) > maxCells) g *= 1.25;
      if (g > Math.max(0.1, U.num(p.detailMm, 0.6)) + 1e-9) U.addNote(paths, 'Detail', 'Contour grid coarsened to stay within budget: raise Detail (mm) or use a smaller picture area.');
      const cols = Math.ceil(tone.widthMm / g) + 1; const rows = Math.ceil(tone.heightMm / g) + 1;
      const xs = new Float32Array(cols); const ys = new Float32Array(rows);
      for (let i = 0; i < cols; i++) xs[i] = Math.min(tone.x0 + tone.widthMm, tone.x0 + i * g);
      for (let j = 0; j < rows; j++) ys[j] = Math.min(tone.y0 + tone.heightMm, tone.y0 + j * g);
      let F = new Float32Array(cols * rows);
      for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) F[j * cols + i] = tone.sample(xs[i], ys[j]);
      F = boxBlur(F, cols, rows, Math.round(U.num(p.smoothMm, 1.2) / g));

      const sampleStep = minGap / 2;
      const hash = new Map();
      const cell = minGap;
      const hk = (x, y) => Math.floor(x / cell) * 100003 + Math.floor(y / cell);
      const near = (x, y) => {
        const cx = Math.floor(x / cell); const cy = Math.floor(y / cell);
        for (let a = -1; a <= 1; a++) {
          for (let b = -1; b <= 1; b++) {
            const list = hash.get((cx + a) * 100003 + (cy + b));
            if (list) for (let n = 0; n < list.length; n += 2) if (Math.hypot(list[n] - x, list[n + 1] - y) < minGap) return true;
          }
        }
        return false;
      };
      let pointTotal = 0; let capped = false;
      for (let k = 0; k < levels && !capped; k++) {
        const level = levels === 1 ? (lo + hi) / 2 : lo + ((hi - lo) * k) / (levels - 1);
        const lines = traceLevel(F, xs, ys, cols, rows, level);
        const accepted = [];
        for (const raw of lines) {
          const line = smoothLine(raw, 3);
          let run = [line[0]];
          const denseOf = (a, b) => {
            const len = Math.hypot(b.x - a.x, b.y - a.y);
            const n = Math.max(1, Math.ceil(len / sampleStep));
            const out = [];
            for (let s = 0; s <= n; s++) out.push([a.x + ((b.x - a.x) * s) / n, a.y + ((b.y - a.y) * s) / n]);
            return out;
          };
          const flush = () => {
            if (run.length > 1) {
              run.meta = { algorithm: 'tone-contour', level: k };
              accepted.push(run); pointTotal += run.length;
            }
            run = [];
          };
          let prevOk = !(k > 0 && near(line[0].x, line[0].y));
          if (!prevOk) run = [];
          for (let i = 1; i < line.length; i++) {
            const a = line[i - 1]; const b = line[i];
            let ok = true;
            if (k > 0) for (const q of denseOf(a, b)) if (near(q[0], q[1])) { ok = false; break; }
            if (ok) { if (!run.length) run.push(a); run.push(b); } else flush();
          }
          flush();
          if (pointTotal > maxPoints) { capped = true; break; }
        }
        for (const run of accepted) {
          paths.push(run);
          for (let i = 1; i < run.length; i++) {
            for (const q of denseOf2(run[i - 1], run[i], sampleStep)) {
              const key = hk(q[0], q[1]);
              let list = hash.get(key); if (!list) { list = []; hash.set(key, list); }
              list.push(q[0], q[1]);
            }
          }
        }
      }
      if (capped) U.addNote(paths, 'Levels', 'Contour point budget reached: lower Levels or raise Detail (mm).');
      /* w2-fills: every Nth contour to a second pen */
      if (Vectura.IndexContour && U.num(p.indexEvery, 0) >= 1) {
        Vectura.IndexContour.apply(paths, { every: U.num(p.indexEvery, 0), penSlot: U.num(p.indexPenSlot, 0) });
      }
      /* end w2-fills */
      return paths;
    },
  });

  function denseOf2(a, b, step) {
    const len = Math.hypot(b.x - a.x, b.y - a.y);
    const n = Math.max(1, Math.ceil(len / step));
    const out = [];
    for (let s = 0; s <= n; s++) out.push([a.x + ((b.x - a.x) * s) / n, a.y + ((b.y - a.y) * s) / n]);
    return out;
  }
}(typeof window !== 'undefined' ? window : globalThis));
