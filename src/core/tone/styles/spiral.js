/**
 * ToneStyles "spiral" — one Archimedean spiral (radius grows `spacingMm` per turn) carrying a sine
 * squiggle whose amplitude follows the picture's tone: dark = big swing, white = plain (or no) line.
 *
 * The standalone "Squiggle Spiral" layer type does the same idea with its own picture controls; it is
 * not a ToneStyle, so it cannot join the Image Trace style stack. This style is the stackable version
 * and reads the layer's tone map (with masks and pens). Amplitude is capped so neighbouring turns stay
 * at least the pen clamp apart: pitch >= clamp + 2 x amplitude. The line is sampled densely (the layer's
 * Curves fit makes it smooth) and cut where it leaves the picture or tone is below the cutoff.
 */
(function registerSpiralStyle(root) {
  'use strict';

  const Vectura = (root.Vectura = root.Vectura || {});
  const ToneStyles = Vectura.ToneStyles;
  const U = Vectura.ToneLineUtil;
  if (!ToneStyles || !U) return;
  const cfg = () => Vectura.TONE_CONFIG || { defaultPenWidthMm: 0.3 };
  const { clamp, num } = U;

  ToneStyles.register('spiral', {
    label: 'Spiral',
    defaults: { spacingMm: 2.4, amplitudeMm: 1.0, wavelengthMm: 3.6, centerX: 50, centerY: 50, toneCutoff: 0.03, stepMm: 0.3, maxPoints: 600000 },
    generate(tone, params) {
      const c = cfg(); const p = params || {};
      const penW = num(p.penWidthMm, c.defaultPenWidthMm);
      const minGap = ToneStyles.minGapMm(penW);
      const pitch = Math.max(num(p.spacingMm, 2.4), minGap);
      const amp = clamp(num(p.amplitudeMm, 1), 0, Math.max(0, (pitch - minGap) / 2));
      const wl = Math.max(0.4, num(p.wavelengthMm, 2.4));
      const cutoff = clamp(num(p.toneCutoff, 0.03), 0, 0.5);
      const maxPoints = Math.max(1000, Math.floor(num(p.maxPoints, 600000)));
      const R = U.rectOf(tone);
      const cx = R.x0 + (tone.widthMm * clamp(num(p.centerX, 50), 0, 100)) / 100;
      const cy = R.y0 + (tone.heightMm * clamp(num(p.centerY, 50), 0, 100)) / 100;
      const maxR = Math.max(Math.hypot(cx - R.x0, cy - R.y0), Math.hypot(R.x1 - cx, cy - R.y0), Math.hypot(cx - R.x0, R.y1 - cy), Math.hypot(R.x1 - cx, R.y1 - cy));
      const paths = [];
      let step = Math.max(0.05, Math.min(num(p.stepMm, 0.3), wl / 8));
      // total arc length ~ pi * maxR^2 / pitch
      const arc = (Math.PI * maxR * maxR) / pitch;
      if (arc / step > maxPoints) {
        step = arc / maxPoints;
        U.addNote(paths, 'Turn Spacing', 'Spiral sampling budget reached: raise Turn Spacing so the squiggle stays smooth.');
      }
      const inside = (x, y) => x >= R.x0 - 1e-9 && x <= R.x1 + 1e-9 && y >= R.y0 - 1e-9 && y <= R.y1 + 1e-9;
      const b = pitch / (2 * Math.PI);
      let theta = 0; let phase = 0; let run = [];
      const flush = () => { if (run.length > 1) { run.meta = { algorithm: 'tone-spiral' }; paths.push(run); } run = []; };
      let guard = 0;
      while (b * theta <= maxR + pitch && guard < maxPoints * 2) {
        guard += 1;
        const r = b * theta;
        const bx = cx + r * Math.cos(theta); const by = cy + r * Math.sin(theta);
        // advance by arc length `step`: ds = sqrt(r^2 + b^2) dtheta
        theta += step / Math.max(Math.hypot(r, b), 0.2);
        if (!inside(bx, by)) { flush(); continue; }
        const cov = tone.sample(bx, by);
        if (cov < cutoff) { flush(); continue; }
        phase += (2 * Math.PI * step) / wl;
        const d = Math.sin(phase) * amp * cov;
        // normal of the spiral ~ radial direction
        const rl = Math.max(Math.hypot(bx - cx, by - cy), 1e-6);
        run.push({ x: clamp(bx + ((bx - cx) / rl) * d, R.x0, R.x1), y: clamp(by + ((by - cy) / rl) * d, R.y0, R.y1) });
      }
      flush();
      return paths;
    },
  });
}(typeof window !== 'undefined' ? window : globalThis));
