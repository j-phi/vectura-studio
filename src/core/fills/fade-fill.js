/**
 * FadeFill (w3-fills-a): thin any fill along an axis so the density ramps from `start`% to `end`%.
 *
 *   Vectura.FadeFill.densityAt(opts, x, y) -> 0..1
 *   Vectura.FadeFill.apply(paths, opts)    -> paths (new array; meta kept; `.stats` = { before, after, capped })
 *
 * opts: { ax, ay, bx, by (axis, doc mm), start, end (percent 0..100), bias (-1..1), stepMm }
 *
 * Method: every path gets a stable threshold u from a golden-ratio sequence. A piece of a path survives where the
 * local density d(p) is at least u. A long line crossing the ramp therefore ends where d falls below u, and a
 * field of parallel lines thins out evenly (d = 0.5 keeps every second line, in a well spread pattern). Small paths
 * (dots, rings) are kept or dropped whole, judged at their centre. The pieces are cut at the exact crossing.
 * Pure and DOM-free.
 */
(function registerFadeFill(root) {
  'use strict';
  const Vectura = (root.Vectura = root.Vectura || {});
  const GOLDEN = 0.6180339887498949;
  const num = (v, d) => (v !== null && v !== '' && v !== undefined && Number.isFinite(Number(v)) ? Number(v) : d);
  const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);

  const makeRamp = (opts) => {
    const ax = num(opts.ax, 0); const ay = num(opts.ay, 0);
    let dx = num(opts.bx, 1) - ax; let dy = num(opts.by, 0) - ay;
    let len2 = dx * dx + dy * dy;
    if (len2 < 1e-9) { dx = 1; dy = 0; len2 = 1; }
    const start = clamp01(num(opts.start, 100) / 100);
    const end = clamp01(num(opts.end, 0) / 100);
    const bias = Math.max(-1, Math.min(1, num(opts.bias, 0)));
    const g = Math.pow(4, bias); // bias > 0 keeps the density near `start` for longer
    return (x, y) => {
      const t = clamp01(((x - ax) * dx + (y - ay) * dy) / len2);
      const tb = Math.pow(t, g);
      return start + (end - start) * tb;
    };
  };

  const densityAt = (opts, x, y) => makeRamp(opts)(x, y);

  const bboxOf = (path) => {
    let minX = Infinity; let minY = Infinity; let maxX = -Infinity; let maxY = -Infinity;
    for (const p of path) {
      if (p.x < minX) minX = p.x; if (p.x > maxX) maxX = p.x;
      if (p.y < minY) minY = p.y; if (p.y > maxY) maxY = p.y;
    }
    return { minX, minY, maxX, maxY };
  };

  const pathLength = (path) => {
    let s = 0;
    for (let i = 1; i < path.length; i++) s += Math.hypot(path[i].x - path[i - 1].x, path[i].y - path[i - 1].y);
    return s;
  };

  const dropCollinear = (pts) => {
    if (pts.length < 3) return pts;
    const out = [pts[0]];
    for (let i = 1; i < pts.length - 1; i++) {
      const a = out[out.length - 1]; const b = pts[i]; const c = pts[i + 1];
      const cross = (b.x - a.x) * (c.y - b.y) - (b.y - a.y) * (c.x - b.x);
      const dot = (b.x - a.x) * (c.x - b.x) + (b.y - a.y) * (c.y - b.y);
      if (Math.abs(cross) < 1e-9 && dot > 0) continue;
      out.push(b);
    }
    out.push(pts[pts.length - 1]);
    return out;
  };

  const apply = (paths, opts = {}) => {
    const ramp = makeRamp(opts);
    const step = Math.max(0.1, num(opts.stepMm, 0.5));
    const maxSamples = num(opts.maxSamples, 600000);
    const out = [];
    out.stats = { before: Array.isArray(paths) ? paths.length : 0, after: 0, capped: false };
    if (!Array.isArray(paths)) return out;
    let budget = maxSamples;
    paths.forEach((path, index) => {
      if (!Array.isArray(path) || path.length < 1) return;
      const u = (((index + 0.5) * GOLDEN) % 1);
      const meta = path.meta;
      const keepWhole = (() => {
        if (path.length === 1) return true;
        const bb = bboxOf(path);
        const ext = Math.max(bb.maxX - bb.minX, bb.maxY - bb.minY);
        return ext <= Math.max(3 * step, 2.5) || path.length <= 12 && ext <= 6;
      })();
      if (keepWhole) {
        const bb = bboxOf(path);
        const d = ramp((bb.minX + bb.maxX) / 2, (bb.minY + bb.maxY) / 2);
        if (d >= u - 1e-12) { if (meta && !path.meta) path.meta = meta; out.push(path); }
        return;
      }
      // Walk the path at `step` spacing; split where d(p) - u changes sign.
      let run = null;
      const flush = () => {
        if (run && run.length >= 2) {
          const piece = dropCollinear(run);
          if (meta) piece.meta = meta;
          out.push(piece);
        }
        run = null;
      };
      let prev = path[0];
      let prevD = ramp(prev.x, prev.y) - u;
      if (prevD >= 0) run = [{ x: prev.x, y: prev.y }];
      let keptAll = prevD >= 0;
      for (let i = 1; i < path.length; i++) {
        const b = path[i];
        const segLen = Math.hypot(b.x - prev.x, b.y - prev.y);
        const n = Math.max(1, Math.ceil(segLen / step));
        if (budget - n < 0) { out.stats.capped = true; break; }
        budget -= n;
        for (let k = 1; k <= n; k++) {
          const t = k / n;
          const cx = prev.x + (b.x - prev.x) * t;
          const cy = prev.y + (b.y - prev.y) * t;
          const dv = ramp(cx, cy) - u;
          if (dv >= 0 && prevD >= 0) {
            run.push({ x: cx, y: cy });
          } else if (dv >= 0 && prevD < 0) {
            const tt = (k - 1) / n;
            const px = prev.x + (b.x - prev.x) * tt; const py = prev.y + (b.y - prev.y) * tt;
            const f = prevD / (prevD - dv);
            run = [{ x: px + (cx - px) * f, y: py + (cy - py) * f }, { x: cx, y: cy }];
            keptAll = false;
          } else if (dv < 0 && prevD >= 0) {
            const tt = (k - 1) / n;
            const px = prev.x + (b.x - prev.x) * tt; const py = prev.y + (b.y - prev.y) * tt;
            const f = prevD / (prevD - dv);
            if (run) run.push({ x: px + (cx - px) * f, y: py + (cy - py) * f });
            flush();
            keptAll = false;
          } else {
            keptAll = false;
          }
          prevD = dv;
        }
        prev = b;
      }
      if (run) flush();
      // A path that survived untouched keeps its original vertices (smooth curves stay smooth).
      if (keptAll && !out.stats.capped) {
        const last = out[out.length - 1];
        if (last && last.length >= 2) {
          out[out.length - 1] = path;
        }
      }
    });
    out.stats.after = out.length;
    return out;
  };

  Vectura.FadeFill = { apply, densityAt, makeRamp };
  if (typeof module !== 'undefined' && module.exports) module.exports = Vectura.FadeFill;
}(typeof window !== 'undefined' ? window : globalThis));
