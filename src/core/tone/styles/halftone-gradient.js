/**
 * ToneStyles "halftone" — a screen-print gradient. A density ramp (linear or radial) drives one of three mark
 * families, on a screen turned by `screenAngleDeg`:
 *
 *   dots   a dot grid; dot area follows density; big dots are filled with concentric rings one pen gap apart
 *   lines  parallel lanes; lane weight follows density as parallel strands on a fixed pen-gap lattice
 *   bands  parallel stripes drawn as closed outlines whose width follows density (a single centre line when thin)
 *
 * Ink 1 carries the ramp value; with `inks` = 2 the second ink carries the complement (1 - ramp) on a grid shifted
 * half a cell (dots: also turned 45 degrees), so the two inks never touch. Ink 2 goes on document pen
 * `ink2PenSlot` (path.meta.penId). `imageMix` multiplies the ramp by the picture tone (0 = pure gradient).
 * Mark size is clamped by the pen gap; the path count is capped (Max Paths) and the note names Screen Spacing.
 * Why a style and not a generator: it must sit in the Image Trace stack beside other styles, share the tone mask,
 * pens and budget, and can follow the picture through Image Mix. Deterministic (no randomness).
 */
(function registerHalftoneStyle(root) {
  'use strict';

  const Vectura = (root.Vectura = root.Vectura || {});
  const ToneStyles = Vectura.ToneStyles;
  const U = Vectura.ToneLineUtil;
  if (!ToneStyles || !U) return;
  const { clamp, num } = U;
  const TAU = Math.PI * 2;
  const RAD = Math.PI / 180;

  const DEFAULTS = {
    family: 'dots',
    shape: 'linear',
    inks: 1,
    spacingMm: 3, // screen pitch
    screenAngleDeg: 45,
    gradientAngleDeg: 0, // linear: ramp runs along this direction (0 = left to right)
    centerX: 0.5, // radial centre across the picture
    centerY: 0.5,
    startDensity: 1, // ramp value at the start (left / centre)
    endDensity: 0, // ramp value at the end (right / edge)
    bias: 1, // >1 keeps the start dense longer
    imageMix: 0,
    ink2PenSlot: 2,
    toneCutoff: 0.04,
    penWidthMm: 0.3,
    maxPaths: 30000,
  };

  const circle = (cx, cy, r, ink) => {
    const n = clamp(Math.ceil((TAU * r) / 0.3), 8, 48);
    const pts = [];
    for (let i = 0; i < n; i++) { const a = (i / n) * TAU; pts.push({ x: cx + Math.cos(a) * r, y: cy + Math.sin(a) * r }); }
    pts.push({ x: pts[0].x, y: pts[0].y });
    pts.meta = { algorithm: 'tone-halftone', kind: 'circle', cx, cy, r, closed: true, ink };
    return pts;
  };

  ToneStyles.register('halftone', {
    label: 'Halftone gradient',
    defaults: { ...DEFAULTS },
    generate(tone, params) {
      const p = { ...DEFAULTS, ...(params || {}) };
      const out = [];
      const W = num(tone.widthMm, 0); const H = num(tone.heightMm, 0);
      if (!(W > 0) || !(H > 0)) return out;
      const R = U.rectOf(tone);
      const penW = Math.max(0.01, num(p.penWidthMm, DEFAULTS.penWidthMm));
      const gap = ToneStyles.minGapMm(penW);
      const family = ['dots', 'lines', 'bands'].includes(p.family) ? p.family : 'dots';
      const radial = p.shape === 'radial';
      const inks = Math.round(num(p.inks, 1)) >= 2 ? 2 : 1;
      const cutoff = clamp(num(p.toneCutoff, DEFAULTS.toneCutoff), 0, 0.9);
      const mix = clamp(num(p.imageMix, 0), 0, 1);
      const v0 = clamp(num(p.startDensity, 1), 0, 1); const v1 = clamp(num(p.endDensity, 0), 0, 1);
      const bias = clamp(num(p.bias, 1), 0.2, 5);
      const maxPaths = Math.max(100, Math.floor(num(p.maxPaths, DEFAULTS.maxPaths)));

      // pitch: pen clamp, then the path budget
      let pitch = Math.max(num(p.spacingMm, DEFAULTS.spacingMm), gap * (inks === 2 ? 3 : 2.2));
      const area = W * H;
      const estimate = (pp) => {
        if (family === 'dots') {
          const rMax = pp / 2 - gap * 0.7;
          return inks * (area / (pp * pp)) * (1 + Math.max(0, (rMax / gap) * 0.67));
        }
        const perLane = family === 'lines' ? Math.max(1, Math.floor(pp / gap) * 0.5) : 1.5;
        return inks * (Math.hypot(W, H) * 1.2 / pp) * perLane * 2;
      };
      const pitch0 = pitch;
      for (let k = 0; k < 40 && estimate(pitch) > maxPaths; k++) pitch *= 1.12;
      if (pitch > pitch0 + 1e-9) U.addNote(out, 'Screen Spacing', `Halftone would pass ${maxPaths} paths: spacing was raised to ${pitch.toFixed(2)} mm. Raise Screen Spacing to keep it clean.`);

      const cx = R.x0 + clamp(num(p.centerX, 0.5), 0, 1) * W; const cy = R.y0 + clamp(num(p.centerY, 0.5), 0, 1) * H;
      const gA = num(p.gradientAngleDeg, 0) * RAD; const gdx = Math.cos(gA); const gdy = Math.sin(gA);
      const corners = [[R.x0, R.y0], [R.x1, R.y0], [R.x0, R.y1], [R.x1, R.y1]];
      let gMin = Infinity; let gMax = -Infinity; let rFar = 0;
      for (const [x, y] of corners) {
        const g = x * gdx + y * gdy; gMin = Math.min(gMin, g); gMax = Math.max(gMax, g);
        rFar = Math.max(rFar, Math.hypot(x - cx, y - cy));
      }
      const ramp = (x, y) => {
        const u = radial ? Math.hypot(x - cx, y - cy) / (rFar || 1) : (x * gdx + y * gdy - gMin) / ((gMax - gMin) || 1);
        const t = Math.pow(clamp(u, 0, 1), bias);
        return v0 + (v1 - v0) * t;
      };
      const imageScale = (x, y) => (mix > 0 ? 1 - mix + mix * clamp(tone.sample(clamp(x, R.x0, R.x1), clamp(y, R.y0, R.y1)), 0, 1) : 1);
      const density = (x, y, ink) => (ink === 1 ? ramp(x, y) : 1 - ramp(x, y)) * imageScale(x, y);
      const inRect = (x, y) => x >= R.x0 - 1e-9 && x <= R.x1 + 1e-9 && y >= R.y0 - 1e-9 && y <= R.y1 + 1e-9;
      const IC = Vectura.IndexContour;
      const ink2Pen = inks === 2 && IC && typeof IC.penIdForSlot === 'function' ? IC.penIdForSlot(p.ink2PenSlot) : null;
      let truncated = false;
      const push = (path, ink) => {
        if (out.length >= maxPaths) { truncated = true; return; }
        path.meta = { algorithm: 'tone-halftone', ink, ...(path.meta || {}) };
        if (ink === 2 && ink2Pen) path.meta.penId = ink2Pen;
        out.push(path);
      };

      const screenA = num(p.screenAngleDeg, 45) * RAD;
      for (let ink = 1; ink <= inks; ink++) {
        const ang = family === 'dots' && ink === 2 ? screenA + Math.PI / 4 : screenA;
        const ca = Math.cos(ang); const sa = Math.sin(ang);
        // rotated frame about the picture centre: s along the screen, u across it
        const toXY = (s, u) => [cx + s * ca - u * sa, cy + s * sa + u * ca];
        let sMin = Infinity; let sMax = -Infinity; let uMin = Infinity; let uMax = -Infinity;
        for (const [x, y] of corners) {
          const s = (x - cx) * ca + (y - cy) * sa; const u = -(x - cx) * sa + (y - cy) * ca;
          sMin = Math.min(sMin, s); sMax = Math.max(sMax, s); uMin = Math.min(uMin, u); uMax = Math.max(uMax, u);
        }
        const shift = ink === 2 ? pitch / 2 : 0;
        if (family === 'dots') {
          const rMax = pitch / 2 - gap * 0.7;
          const k0 = Math.floor((uMin - shift) / pitch) - 1; const k1 = Math.ceil((uMax - shift) / pitch) + 1;
          const i0 = Math.floor((sMin - shift) / pitch) - 1; const i1 = Math.ceil((sMax - shift) / pitch) + 1;
          for (let j = k0; j <= k1; j++) {
            for (let i = i0; i <= i1; i++) {
              const [x, y] = toXY(i * pitch + shift, j * pitch + shift);
              if (!inRect(x, y)) continue;
              const d = density(x, y, ink);
              if (d < cutoff) continue;
              const r = rMax * Math.sqrt(clamp(d, 0, 1));
              if (r < penW * 0.45) continue;
              if (x - r < R.x0 || x + r > R.x1 || y - r < R.y0 || y + r > R.y1) continue;
              for (let rr = r; rr >= Math.max(penW * 0.45, 0.02); rr -= gap) { if (rr < gap * 0.5 && rr < r) break; push(circle(x, y, rr, ink), ink); }
            }
          }
        } else {
          const fac = inks === 2 ? (pitch - 2 * gap) / pitch : (pitch - gap) / pitch;
          const step = clamp(pitch / 3, 0.3, 1);
          const M = Math.floor((fac * pitch) / 2 / gap);
          const k0 = Math.floor((uMin - shift) / pitch) - 1; const k1 = Math.ceil((uMax - shift) / pitch) + 1;
          const ns = Math.ceil((sMax - sMin) / step) + 1;
          for (let k = k0; k <= k1; k++) {
            const u = k * pitch + shift;
            const widths = new Float32Array(ns); const ok = new Uint8Array(ns);
            for (let n = 0; n < ns; n++) {
              const [x, y] = toXY(sMin + n * step, u);
              if (!inRect(x, y)) continue;
              const d = density(x, y, ink);
              if (d >= cutoff) { widths[n] = fac * pitch * clamp(d, 0, 1); ok[n] = 1; }
            }
            if (family === 'lines') {
              for (let m = -M; m <= M; m++) {
                const off = m * gap; let run = [];
                const flush = () => { if (run.length > 1) push(run, ink); run = []; };
                for (let n = 0; n < ns; n++) {
                  if (ok[n] && Math.abs(off) <= widths[n] / 2 + 1e-9) { const [x, y] = toXY(sMin + n * step, u + off); if (inRect(x, y)) run.push({ x, y }); else flush(); } else flush();
                }
                flush();
              }
            } else {
              // bands: closed outlines where the stripe is wide enough, a centre line where it is thin
              let start = -1; let wide = false;
              const closeRun = (a, b) => {
                if (b - a < 1) return;
                if (wide) {
                  const left = []; const right = [];
                  for (let n = a; n <= b; n++) {
                    const [lx, ly] = toXY(sMin + n * step, u - widths[n] / 2); const [rx, ry] = toXY(sMin + n * step, u + widths[n] / 2);
                    left.push({ x: clamp(lx, R.x0, R.x1), y: clamp(ly, R.y0, R.y1) }); right.push({ x: clamp(rx, R.x0, R.x1), y: clamp(ry, R.y0, R.y1) });
                  }
                  const poly = left.concat(right.reverse());
                  poly.push({ x: poly[0].x, y: poly[0].y });
                  poly.meta = { closed: true };
                  push(poly, ink);
                } else {
                  const line = [];
                  for (let n = a; n <= b; n++) { const [x, y] = toXY(sMin + n * step, u); line.push({ x, y }); }
                  push(line, ink);
                }
              };
              for (let n = 0; n <= ns; n++) {
                const here = n < ns && ok[n] === 1; const isWide = here && widths[n] >= gap * 1.5;
                if (start >= 0 && (!here || isWide !== wide)) { closeRun(start, n - 1); start = -1; }
                if (here && start < 0) { start = n; wide = isWide; }
              }
            }
          }
        }
      }
      if (truncated) U.addNote(out, 'Screen Spacing', `Halftone reached ${maxPaths} paths and stopped: raise Screen Spacing.`);
      out.stats = { paths: out.length, pitchMm: pitch };
      return out;
    },
  });
}(typeof window !== 'undefined' ? window : globalThis));
