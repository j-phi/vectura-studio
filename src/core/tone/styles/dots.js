/**
 * ToneStyles "dots" — ordered-dither dots on a staggered (hex-like) lattice.
 *
 *   ToneStyles.generate('dots', tone, { spacingMm, dotSizeMm, sizeByTone, angleDeg, ditherSize, penWidthMm, ... }, rng)
 *
 * Every lattice site gets a threshold from a Bayer matrix (indexed by the site's lattice column/row,
 * offset by the seed). A dot is drawn where tone exceeds that threshold, so the fraction of dots present
 * tracks tone. With `sizeByTone` the dot radius also grows with tone (still never closer than the pen gap).
 * Dots are circles: `meta.kind = 'circle'` with a densely sampled closed loop, so they stay smooth.
 *
 * The lattice pitch is clamped so neighbouring dot outlines keep a gap of at least 1.45 x pen width.
 * Work cap: when more than `maxDots` dots would be drawn, the pitch is enlarged and the returned array has
 * `.capped = true` and a `.message` naming the control to change.
 */
(function registerDotsStyle(root) {
  'use strict';

  const Vectura = (root.Vectura = root.Vectura || {});
  const ToneStyles = Vectura.ToneStyles;
  if (!ToneStyles || typeof ToneStyles.register !== 'function') return;

  const num = (v, d) => (v !== null && v !== '' && v !== undefined && Number.isFinite(Number(v)) ? Number(v) : d);
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const MIN_GAP_FACTOR = 1.45;
  const TAU = Math.PI * 2;

  const mulberry32 = (seed) => {
    let a = (seed >>> 0) || 1;
    return () => {
      a = (a + 0x6D2B79F5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  };
  const makeRand = (rng, params) => mulberry32(rng && typeof rng.nextInt === 'function' ? rng.nextInt() : Math.floor(num(params.seed, 1)));

  // Bayer matrix of side n (power of two): values 0..n*n-1.
  const bayer = (n) => {
    let m = [[0]];
    for (let size = 1; size < n; size *= 2) {
      const next = Array.from({ length: size * 2 }, () => new Array(size * 2).fill(0));
      for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
        const v = m[y][x] * 4;
        next[y][x] = v; next[y][x + size] = v + 2; next[y + size][x] = v + 3; next[y + size][x + size] = v + 1;
      }
      m = next;
    }
    return m;
  };

  const circleLoop = (cx, cy, r) => {
    const n = clamp(Math.ceil((TAU * r) / 0.35), 16, 64);
    const pts = [];
    for (let i = 0; i < n; i++) { const a = (i / n) * TAU; pts.push({ x: cx + Math.cos(a) * r, y: cy + Math.sin(a) * r }); }
    pts.push({ x: pts[0].x, y: pts[0].y });
    pts.meta = { algorithm: 'tone-dots', kind: 'circle', cx, cy, r, closed: true };
    return pts;
  };

  const DEFAULTS = {
    spacingMm: 1.2, // lattice pitch between neighbouring sites
    dotSizeMm: 0.6, // dot diameter (largest diameter when sizeByTone is on)
    sizeByTone: false, // dot radius also follows tone
    minDotSizeMm: 0.25, // smallest diameter when sizeByTone is on
    angleDeg: 0, // lattice rotation
    ditherSize: 8, // Bayer matrix side: 2, 4, 8 or 16
    toneCutoff: 0.03, // below this coverage no dot is drawn
    penWidthMm: 0.3,
    maxDots: 30000, // work cap: drawn dots
  };

  ToneStyles.register('dots', {
    label: 'Dots',
    defaults: { ...DEFAULTS },
    generate(toneMap, params, rng) {
      const p = { ...DEFAULTS, ...(params || {}) };
      const rand = makeRand(rng, p);
      const penW = Math.max(0.01, num(p.penWidthMm, DEFAULTS.penWidthMm));
      const gap = MIN_GAP_FACTOR * penW;
      const maxDots = Math.max(1, Math.floor(num(p.maxDots, DEFAULTS.maxDots)));
      const cutoff = clamp(num(p.toneCutoff, DEFAULTS.toneCutoff), 0, 0.99);
      const sizeByTone = !!p.sizeByTone && p.sizeByTone !== 'false';
      const x0 = toneMap.x0; const y0 = toneMap.y0;
      const W = Math.max(0, num(toneMap.widthMm, 0)); const H = Math.max(0, num(toneMap.heightMm, 0));
      const out = [];
      out.capped = false; out.message = ''; out.stats = { dots: 0, spacingMm: 0 };
      if (W <= 0 || H <= 0) return out;

      let dSize = clamp(Math.floor(num(p.ditherSize, 8)), 2, 16);
      dSize = 2 ** Math.round(Math.log2(dSize));
      const matrix = bayer(dSize); const cellsInMatrix = dSize * dSize;
      const ox = Math.floor(rand() * dSize); const oy = Math.floor(rand() * dSize);
      const rMax0 = Math.max(0.05, num(p.dotSizeMm, DEFAULTS.dotSizeMm) / 2);
      const rMin0 = sizeByTone ? Math.min(rMax0, Math.max(0.05, num(p.minDotSizeMm, DEFAULTS.minDotSizeMm) / 2)) : rMax0;
      const th = (num(p.angleDeg, 0) * Math.PI) / 180;
      const cs = Math.cos(th); const sn = Math.sin(th);
      const cx = x0 + W / 2; const cy = y0 + H / 2;
      const half = Math.hypot(W, H) / 2;

      // Collect lattice sites that draw a dot at a given pitch.
      const sites = (pitch) => {
        const rowStep = pitch * Math.sqrt(3) / 2;
        const rows = Math.ceil(half / rowStep);
        const cols = Math.ceil(half / pitch);
        const list = [];
        for (let j = -rows; j <= rows; j++) {
          const shift = (((j % 2) + 2) % 2) * 0.5;
          for (let i = -cols; i <= cols; i++) {
            const lx = (i + shift) * pitch; const ly = j * rowStep;
            const x = cx + lx * cs - ly * sn; const y = cy + lx * sn + ly * cs;
            if (x < x0 || x > x0 + W || y < y0 || y > y0 + H) continue;
            const t = toneMap.sample(x, y);
            if (t <= cutoff) continue;
            const thr = (matrix[((j + oy) % dSize + dSize) % dSize][((i + ox) % dSize + dSize) % dSize] + 0.5) / cellsInMatrix;
            if (t <= thr) continue;
            list.push([x, y, t]);
          }
        }
        return list;
      };

      // Pitch: dot outlines (at full size) must keep the pen gap, so pitch >= 2 r + gap.
      const requested = Math.max(0.05, num(p.spacingMm, DEFAULTS.spacingMm));
      let pitch = Math.max(requested, 2 * rMax0 + gap);
      let capped = false;
      // Never walk more than ~4x maxDots lattice sites (the dither draws a fraction of them).
      const minPitch = Math.sqrt((Math.PI * half * half) / (0.866 * maxDots * 4));
      if (pitch < minPitch) { pitch = minPitch; capped = true; }
      let list = sites(pitch);
      for (let guard = 0; list.length > maxDots && guard < 12; guard++) {
        pitch *= Math.sqrt(list.length / maxDots) * 1.02;
        capped = true;
        list = sites(pitch);
      }
      if (capped) {
        out.capped = true;
        out.message = `Dots spacing was raised to ${pitch.toFixed(2)} mm to stay within ${maxDots} dots. Increase Spacing or raise Max Dots for finer dots.`;
      }
      const rCap = (pitch - gap) / 2; // radius at which neighbouring outlines still keep the pen gap
      for (const [x, y, t] of list) {
        const r = Math.min(rCap, sizeByTone ? rMin0 + (rMax0 - rMin0) * clamp(t, 0, 1) : rMax0);
        out.push(circleLoop(x, y, Math.max(0.03, r)));
      }
      out.stats = { dots: out.length, spacingMm: pitch };
      return out;
    },
  });
}(typeof window !== 'undefined' ? window : globalThis));
