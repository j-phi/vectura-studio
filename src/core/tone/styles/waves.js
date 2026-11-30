/**
 * ToneStyles "waves" — parallel lines displaced sideways by tone. Amplitude follows coverage (dark =
 * big swing) and the wave tightens a little with tone. Amplitude is capped so two neighbouring lines
 * can never come closer than the pen clamp (pitch - 2 * amplitude >= minGap). Lines are sampled
 * densely; the layer's Curves fit turns them into smooth beziers. Output is clamped to the rectangle.
 */
(function registerWavesStyle(root) {
  'use strict';

  const Vectura = (root.Vectura = root.Vectura || {});
  const ToneStyles = Vectura.ToneStyles;
  const U = Vectura.ToneLineUtil;
  if (!ToneStyles || !U) return;
  const cfg = () => Vectura.TONE_CONFIG || { defaultPenWidthMm: 0.3, hatch: { maxSamples: 2000000 } };

  ToneStyles.register('waves', {
    label: 'Waves',
    defaults: { angleDeg: 0, spacingMm: 2.2, amplitudeMm: 1.6, wavelengthMm: 3, tighten: 0.4, skipLight: true, stepMm: 0.4 },
    generate(tone, params) {
      const c = cfg(); const p = params || {};
      const penW = U.num(p.penWidthMm, c.defaultPenWidthMm);
      const minGap = ToneStyles.minGapMm(penW);
      const pitch = Math.max(U.num(p.spacingMm, 2.2), minGap);
      const maxAmp = Math.max(0, (pitch - minGap) / 2);
      const amp = Math.min(Math.max(0, U.num(p.amplitudeMm, 1.6)), maxAmp);
      const wl = Math.max(0.4, U.num(p.wavelengthMm, 3));
      const tighten = U.clamp(U.num(p.tighten, 0.4), 0, 0.9);
      const skipLight = p.skipLight !== false;
      const cutoff = 0.03;
      const maxSamples = Math.max(1000, Math.floor(U.num(p.maxSamples, (c.hatch && c.hatch.maxSamples) || 2000000)));
      const maxLines = Math.max(1, Math.floor(U.num(p.maxLines, 4000)));
      const R = U.rectOf(tone);
      const th = (U.num(p.angleDeg, 0) * Math.PI) / 180;
      const dx = Math.cos(th); const dy = Math.sin(th); const nx = -dy; const ny = dx;
      const cx = (R.x0 + R.x1) / 2; const cy = (R.y0 + R.y1) / 2;
      const half = Math.hypot(tone.widthMm, tone.heightMm) / 2;
      const paths = [];
      let rowPitch = pitch;
      if ((2 * half) / rowPitch > maxLines) {
        rowPitch = (2 * half) / maxLines;
        U.addNote(paths, 'Spacing', 'Waves line cap reached: raise Spacing to keep the full picture.');
      }
      let step = Math.max(0.05, Math.min(U.num(p.stepMm, 0.4), wl / 8));
      const estSamples = ((2 * half) / rowPitch) * ((2 * half) / step);
      if (estSamples > maxSamples) {
        step = (((2 * half) / rowPitch) * (2 * half)) / maxSamples;
        U.addNote(paths, 'Spacing', 'Waves sampling budget reached: raise Spacing or Wavelength so the waves stay smooth.');
      }
      const K = Math.ceil(half / rowPitch);
      const clampPt = (x, y) => ({ x: U.clamp(x, R.x0, R.x1), y: U.clamp(y, R.y0, R.y1) });
      const inside = (x, y) => x >= R.x0 - 1e-9 && x <= R.x1 + 1e-9 && y >= R.y0 - 1e-9 && y <= R.y1 + 1e-9;
      for (let k = -K; k <= K; k++) {
        const off = k * rowPitch;
        const px = cx + nx * off; const py = cy + ny * off;
        const n = Math.ceil((2 * half) / step);
        let run = [];
        let phase = 0;
        const flush = () => {
          if (run.length > 1) { run.meta = { algorithm: 'tone-waves' }; paths.push(run); }
          run = [];
        };
        for (let i = 0; i <= n; i++) {
          const t = -half + (i / n) * (2 * half);
          const bx = px + dx * t; const by = py + dy * t;
          if (!inside(bx, by)) { flush(); continue; }
          const cov = tone.sample(bx, by);
          if (skipLight && cov < cutoff) { flush(); continue; }
          phase += (2 * Math.PI * step) / (wl * (1 - tighten * cov * 0.5));
          const d = Math.sin(phase) * amp * cov;
          run.push(clampPt(bx + nx * d, by + ny * d));
        }
        flush();
      }
      return paths;
    },
  });
}(typeof window !== 'undefined' ? window : globalThis));
