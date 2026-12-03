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
  if (!ToneStyles || !U || !Vectura.ContourTrace) return;
  const cfg = () => Vectura.TONE_CONFIG || { defaultPenWidthMm: 0.3 };

  const CT = Vectura.ContourTrace;
  const { boxBlur, traceLevel, smoothLine } = CT || {};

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
