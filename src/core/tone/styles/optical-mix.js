/**
 * ToneStyles "opticalmix" — optical colour mixing with crossed hatching in the sheet's pens.
 *
 * A smooth tone field (an image or gradient, through the ToneMap) is separated into n pens. Pen i
 * hatches at angle base + 180 * i / n degrees (Vectura.InkMix.screenAngles), so the pens cross at spread
 * screen angles and the eye mixes them. Each pen's coverage grows with tone like cross-hatch layers:
 * pen i starts at tone spread * i / n and reaches full coverage at black, so lights are mostly the Key
 * pen and deep tones stack every pen.
 *
 * Coverage becomes geometry by threshold dither: each hatch line is cut into segments on a fixed grid
 * along the line, and a segment is drawn when the local coverage exceeds an ordered-dither threshold
 * (4x4 Bayer, phase shifted per line). The fraction of drawn segments therefore rises monotonically with
 * coverage. Every stroke is a straight two-point line that carries meta.role (key, shadow, ...), not a pen
 * color: Image Trace resolves the role to a pen at generation time, so recoloring pens (a palette switch)
 * repaints without regenerating, and a pen-count change regenerates.
 *
 * The first cut separates by tone (the palette supplies hue); a colour-accurate separation solver is a
 * stretch goal. Line pitch never drops below the pen clamp (ToneStyles.minGapMm, 1.45 x pen width in
 * Image Trace); the stroke budget names the Line Spacing control.
 */
(function registerOpticalMixStyle(root) {
  'use strict';

  const Vectura = (root.Vectura = root.Vectura || {});
  const ToneStyles = Vectura.ToneStyles;
  const U = Vectura.ToneLineUtil;
  const M = Vectura.InkMix;
  if (!ToneStyles || !U || !M) return;

  const cfg = () => (Vectura.INK_SETS && Vectura.INK_SETS.OPTICAL) || {
    maxSegments: 400000, bayer: [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5],
  };

  /** Coverage 0..1 that pen `i` of `n` takes at tone `c` (monotone nondecreasing in c). */
  const coverageFor = (c, i, n, spread) => {
    const t0 = U.clamp(spread, 0, 0.95) * i / Math.max(1, n);
    const v = U.clamp(c, 0, 1);
    return v <= t0 ? 0 : (v - t0) / (1 - t0);
  };

  /** Dither threshold in (0,1) for segment j on line k. Lines are phase shifted so the pattern does not stripe. */
  const thresholdAt = (j, k) => {
    const b = cfg().bayer;
    return (b[(((j + 2 * k) & 3) << 2) | (k & 3)] + 0.5) / 16;
  };

  const resolveCount = (pens) => {
    const n = Math.round(U.num(pens, 0));
    return n > 0 ? M.clampCount(n) : M.sheetCount();
  };

  ToneStyles.register('opticalmix', {
    label: 'Optical mix',
    defaults: { angleDeg: 15, spacingMm: 0.9, pens: 0, spread: 0.85, segmentMm: 1.6 },
    generate(tone, params) {
      const p = params || {};
      const n = resolveCount(p.pens);
      const spread = U.clamp(U.num(p.spread, 0.85), 0, 0.95);
      const penW = U.num(p.penWidthMm, 0.3);
      const pitch = Math.max(U.num(p.spacingMm, 0.9), ToneStyles.minGapMm(penW));
      const seg = Math.max(0.2, U.num(p.segmentMm, 1.6));
      const angles = M.screenAngles(n, U.num(p.angleDeg, 15));
      const roleIds = M.roleIds();
      const r = U.rectOf(tone);
      const cx = (r.x0 + r.x1) / 2; const cy = (r.y0 + r.y1) / 2;
      const half = Math.hypot(r.x1 - r.x0, r.y1 - r.y0) / 2;
      const out = [];
      let budget = cfg().maxSegments;
      let capped = false;
      for (let i = 0; i < n && !capped; i++) {
        const a = (angles[i] * Math.PI) / 180;
        const dx = Math.cos(a); const dy = Math.sin(a);
        const nx = -dy; const ny = dx;
        const kMax = Math.ceil(half / pitch);
        for (let k = -kMax; k <= kMax && !capped; k++) {
          const px = cx + nx * k * pitch; const py = cy + ny * k * pitch;
          const clip = U.rectClip ? U.rectClip(px, py, dx, dy, r) : clipRect(px, py, dx, dy, r);
          if (!clip) continue;
          const j0 = Math.floor(clip[0] / seg); const j1 = Math.floor(clip[1] / seg);
          let run = null;
          const flush = () => {
            if (run && run.b - run.a > 1e-6) {
              const path = [{ x: px + dx * run.a, y: py + dy * run.a }, { x: px + dx * run.b, y: py + dy * run.b }];
              path.meta = { algorithm: 'tone-opticalmix', kind: 'line', role: roleIds[i], pen: i };
              out.push(path);
            }
            run = null;
          };
          for (let j = j0; j <= j1; j++) {
            if ((budget -= 1) < 0) { capped = true; break; }
            const a0 = Math.max(clip[0], j * seg); const b0 = Math.min(clip[1], (j + 1) * seg);
            if (b0 - a0 <= 1e-9) continue;
            const mid = (a0 + b0) / 2;
            const cov = coverageFor(tone.sample(px + dx * mid, py + dy * mid), i, n, spread);
            if (cov > thresholdAt(j, k) && cov > 0.001) {
              if (run && Math.abs(run.b - a0) < 1e-9) run.b = b0; else { flush(); run = { a: a0, b: b0 }; }
            } else flush();
          }
          flush();
        }
      }
      if (capped) U.addNote(out, 'Line Spacing', 'Optical mix stopped early: raise Line Spacing or Segment Length, or use fewer pens.');
      out.capped = capped;
      return out;
    },
  });

  Vectura.OpticalMix = { coverageFor, thresholdAt, resolveCount };

  function clipRect(px, py, dx, dy, r) {
    let t0 = -Infinity; let t1 = Infinity;
    const axis = (p, d, lo, hi) => {
      if (Math.abs(d) < 1e-12) return p >= lo && p <= hi;
      let a = (lo - p) / d; let b = (hi - p) / d;
      if (a > b) { const t = a; a = b; b = t; }
      t0 = Math.max(t0, a); t1 = Math.min(t1, b);
      return t0 <= t1;
    };
    return axis(px, dx, r.x0, r.x1) && axis(py, dy, r.y0, r.y1) ? [t0, t1] : null;
  }
}(typeof window !== 'undefined' ? window : globalThis));
