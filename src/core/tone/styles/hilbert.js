/**
 * ToneStyles "hilbert" — an adaptive Hilbert curve: the picture's tone sets how deep each part of the
 * curve subdivides (dark = fine, tight folds; light = big, loose folds). The curve visits the centre of
 * every leaf cell in Hilbert order; corners are rounded with Chaikin smoothing (Roundness) so the line is
 * made of smooth curves. White areas (tone below the cutoff) are skipped and break the stroke.
 *
 * Smallest cell = max(Min Cell, pen clamp); neighbouring leaf cells are never smaller, so the line never
 * folds closer than the clamp. The leaf count is capped (Max Points) and the message names the control.
 */
(function registerHilbertStyle(root) {
  'use strict';

  const Vectura = (root.Vectura = root.Vectura || {});
  const ToneStyles = Vectura.ToneStyles;
  const U = Vectura.ToneLineUtil;
  if (!ToneStyles || !U) return;
  const cfg = () => Vectura.TONE_CONFIG || { defaultPenWidthMm: 0.3 };
  const { clamp, num } = U;

  const chaikin = (pts, iterations) => {
    let cur = pts;
    for (let it = 0; it < iterations; it++) {
      if (cur.length < 3) break;
      const out = [cur[0]];
      for (let i = 0; i < cur.length - 1; i++) {
        const a = cur[i]; const b = cur[i + 1];
        out.push({ x: a.x * 0.75 + b.x * 0.25, y: a.y * 0.75 + b.y * 0.25 }, { x: a.x * 0.25 + b.x * 0.75, y: a.y * 0.25 + b.y * 0.75 });
      }
      out.push(cur[cur.length - 1]);
      cur = out;
    }
    return cur;
  };

  ToneStyles.register('hilbert', {
    label: 'Hilbert',
    defaults: { minCellMm: 1.2, maxCellMm: 10, roundness: 2, contrast: 1, toneCutoff: 0.04, maxPoints: 60000 },
    generate(tone, params) {
      const c = cfg(); const p = params || {};
      const penW = num(p.penWidthMm, c.defaultPenWidthMm);
      const minGap = ToneStyles.minGapMm(penW);
      const R = U.rectOf(tone);
      const W = R.x1 - R.x0; const H = R.y1 - R.y0;
      const S0 = Math.max(W, H);
      const paths = [];
      const maxPoints = Math.max(100, Math.floor(num(p.maxPoints, 60000)));
      let minLeaf = Math.max(num(p.minCellMm, 1.2), minGap);
      let dMax = Math.max(1, Math.floor(Math.log2(S0 / minLeaf) + 1e-9));
      let capped = false;
      // the finest depth can hold at most (W*H)/leaf^2 leaves; shrink dMax until that fits the cap
      while (dMax > 1 && (W * H) / (S0 / 2 ** dMax) ** 2 > maxPoints) { dMax -= 1; capped = true; }
      if (capped) U.addNote(paths, 'Finest Cell', 'Hilbert point cap reached: raise Finest Cell to keep the full picture.');
      const maxCell = Math.max(num(p.maxCellMm, 10), minLeaf);
      const dMin = clamp(Math.ceil(Math.log2(S0 / maxCell)), 0, dMax);
      const contrast = clamp(num(p.contrast, 1), 0.2, 4);
      const cutoff = clamp(num(p.toneCutoff, 0.04), 0, 0.5);
      const inRect = (x, y) => x >= R.x0 - 1e-9 && x <= R.x1 + 1e-9 && y >= R.y0 - 1e-9 && y <= R.y1 + 1e-9;
      const strokes = []; let cur = [];
      const flush = () => { if (cur.length > 1) strokes.push(cur); cur = []; };
      let leaves = 0;
      const avgTone = (x0, y0, xi, xj, yi, yj) => {
        const pts = [[0.5, 0.5], [0.2, 0.2], [0.8, 0.2], [0.2, 0.8], [0.8, 0.8]];
        let s = 0; let n = 0;
        for (const [u, v] of pts) {
          const x = x0 + xi * u + yi * v; const y = y0 + xj * u + yj * v;
          if (inRect(x, y)) { s += tone.sample(x, y); n += 1; }
        }
        return n ? s / n : -1;
      };
      const rec = (x0, y0, xi, xj, yi, yj, depth) => {
        const cxm = x0 + (xi + yi) / 2; const cym = y0 + (xj + yj) / 2;
        const size = Math.abs(xi) + Math.abs(xj);
        // cell entirely outside the picture -> skip (breaks the stroke)
        const half = size / 2;
        if (cxm + half < R.x0 || cxm - half > R.x1 || cym + half < R.y0 || cym - half > R.y1) { flush(); return; }
        const t = avgTone(x0, y0, xi, xj, yi, yj);
        const target = t < 0 ? dMin : dMin + Math.round(Math.pow(clamp(t, 0, 1), 1 / contrast) * (dMax - dMin));
        if (depth < dMin || (depth < dMax && depth < target)) {
          rec(x0, y0, yi / 2, yj / 2, xi / 2, xj / 2, depth + 1);
          rec(x0 + xi / 2, y0 + xj / 2, xi / 2, xj / 2, yi / 2, yj / 2, depth + 1);
          rec(x0 + xi / 2 + yi / 2, y0 + xj / 2 + yj / 2, xi / 2, xj / 2, yi / 2, yj / 2, depth + 1);
          rec(x0 + xi / 2 + yi, y0 + xj / 2 + yj, -yi / 2, -yj / 2, -xi / 2, -xj / 2, depth + 1);
          return;
        }
        const tc = tone.sample(clamp(cxm, R.x0, R.x1), clamp(cym, R.y0, R.y1));
        if (t < 0 || tc < cutoff || !inRect(cxm, cym)) { flush(); return; }
        leaves += 1;
        cur.push({ x: cxm, y: cym });
      };
      // root square anchored at the rectangle's top-left; (xi,xj)=(S0,0), (yi,yj)=(0,S0) gives a Hilbert curve
      // starting top-left that opens down.
      rec(R.x0, R.y0, S0, 0, 0, S0, 0);
      flush();
      const iters = clamp(Math.floor(num(p.roundness, 2)), 0, 3);
      for (const pts of strokes) {
        const sm = chaikin(pts, iters).map((q) => ({ x: clamp(q.x, R.x0, R.x1), y: clamp(q.y, R.y0, R.y1) }));
        sm.meta = { algorithm: 'tone-hilbert' };
        paths.push(sm);
      }
      return paths;
    },
  });
}(typeof window !== 'undefined' ? window : globalThis));
