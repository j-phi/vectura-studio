/**
 * ToneStyles "radial" — straight rays from a centre point. Density and length follow tone.
 *
 * Rays are ranked by a van der Corput sequence, so any prefix of the ranking is evenly spread around
 * the circle. Ray k is drawn only where the tone exceeds its rank threshold (dark = more rays, and
 * rays reach farther into lighter ground). Near the centre rays would crowd, so a ray of level L
 * (one of the 2^L evenly spaced rays) only starts beyond the radius where 2^L rays are the pen clamp
 * apart. No two rays are ever closer than max(Spacing, pen clamp). Rays are plain 2-point lines.
 */
(function registerRadialStyle(root) {
  'use strict';

  const Vectura = (root.Vectura = root.Vectura || {});
  const ToneStyles = Vectura.ToneStyles;
  const U = Vectura.ToneLineUtil;
  if (!ToneStyles || !U) return;
  const cfg = () => Vectura.TONE_CONFIG || { defaultPenWidthMm: 0.3 };
  const { clamp, num } = U;

  const vdc = (k) => { let f = 0.5; let r = 0; let n = k; while (n > 0) { if (n & 1) r += f; n >>= 1; f /= 2; } return r; };

  ToneStyles.register('radial', {
    label: 'Radial',
    defaults: { spacingMm: 1.2, centerX: 50, centerY: 50, startAngleDeg: 0, stepMm: 0.4, maxRays: 8192, maxSamples: 1500000 },
    generate(tone, params) {
      const c = cfg(); const p = params || {};
      const penW = num(p.penWidthMm, c.defaultPenWidthMm);
      const minGap = ToneStyles.minGapMm(penW);
      const pitch = Math.max(num(p.spacingMm, 1.2), minGap);
      const R = U.rectOf(tone);
      const cx = R.x0 + (tone.widthMm * clamp(num(p.centerX, 50), 0, 100)) / 100;
      const cy = R.y0 + (tone.heightMm * clamp(num(p.centerY, 50), 0, 100)) / 100;
      const maxR = Math.max(Math.hypot(cx - R.x0, cy - R.y0), Math.hypot(R.x1 - cx, cy - R.y0), Math.hypot(cx - R.x0, R.y1 - cy), Math.hypot(R.x1 - cx, R.y1 - cy));
      const maxRays = Math.max(8, Math.floor(num(p.maxRays, 8192)));
      const paths = [];
      let pitchEff = pitch;
      if ((2 * Math.PI * maxR) / pitchEff > maxRays) {
        pitchEff = (2 * Math.PI * maxR) / maxRays;
        U.addNote(paths, 'Ray Spacing', 'Radial ray cap reached: raise Ray Spacing to keep the full picture.');
      }
      // number of rays: smallest power of two with outer spacing <= pitch
      let levels = 0;
      while ((2 * Math.PI * maxR) / 2 ** levels > pitchEff && levels < 20) levels += 1;
      const N = 2 ** levels;
      const rMinOf = (L) => ((2 ** L) * pitchEff) / (2 * Math.PI);
      let step = Math.max(0.1, num(p.stepMm, 0.4));
      const maxSamples = Math.max(1000, Math.floor(num(p.maxSamples, 1500000)));
      if ((N * maxR) / step > maxSamples) {
        step = (N * maxR) / maxSamples;
        U.addNote(paths, 'Ray Spacing', 'Radial sampling budget reached: raise Ray Spacing.');
      }
      const a0 = (num(p.startAngleDeg, 0) * Math.PI) / 180;
      const inside = (x, y) => x >= R.x0 - 1e-9 && x <= R.x1 + 1e-9 && y >= R.y0 - 1e-9 && y <= R.y1 + 1e-9;
      for (let k = 0; k < N; k++) {
        const L = k === 0 ? 0 : Math.ceil(Math.log2(k + 1));
        const rStart = rMinOf(L);
        if (rStart >= maxR) continue;
        const thr = clamp((k + 0.5) / N, 0.02, 0.98);
        const ang = a0 + 2 * Math.PI * vdc(k);
        const ca = Math.cos(ang); const sa = Math.sin(ang);
        let start = null; let last = null;
        const emit = () => {
          if (start && last && Math.hypot(last.x - start.x, last.y - start.y) > 1e-6) {
            const path = [start, last]; path.meta = { algorithm: 'tone-radial', straight: true }; paths.push(path);
          }
          start = null; last = null;
        };
        const m = Math.ceil((maxR - rStart) / step);
        for (let i = 0; i <= m; i++) {
          const r = rStart + (i / m) * (maxR - rStart);
          const x = cx + ca * r; const y = cy + sa * r;
          if (!inside(x, y)) { emit(); continue; }
          if (tone.sample(x, y) >= thr) {
            if (!start) start = { x: x - ca * step * 0.5, y: y - sa * step * 0.5 };
            last = { x: x + ca * step * 0.5, y: y + sa * step * 0.5 };
            if (!inside(start.x, start.y)) start = { x: clamp(start.x, R.x0, R.x1), y: clamp(start.y, R.y0, R.y1) };
            if (!inside(last.x, last.y)) last = { x: clamp(last.x, R.x0, R.x1), y: clamp(last.y, R.y0, R.y1) };
          } else emit();
        }
        emit();
      }
      return paths;
    },
  });
}(typeof window !== 'undefined' ? window : globalThis));
