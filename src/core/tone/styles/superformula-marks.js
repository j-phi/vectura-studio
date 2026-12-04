/**
 * ToneStyles "superflower" — Superformula Marks (w4-image-d).
 *
 *   ToneStyles.generate('superflower', tone, { shape: 'flower'|'star'|'blob', cellMm, lobes, ... }, rng)
 *
 * One closed mark per cell of a (optionally staggered) grid. The mark is a Gielis superformula curve
 *   r(phi) = ( |cos(L phi / 2)|^n2 + |sin(L phi / 2)|^n3 ) ^ (-1 / n1)
 * with L lobes, normalised to a largest radius of 1. The shape menu picks the exponents (flower: round petals,
 * star: sharp points, blob: soft lumps); `sharpness` slides between rounder and pointier. Mark size follows tone:
 * scale = lerp(minScale, 1, tone). Cells lighter than `lightCut` stay empty. `rings` draws shrinking copies inside
 * a mark, only as many as keep a 1.45 x pen width gap. The biggest mark never reaches closer than 1.45 x pen width
 * to the next one. Work cap `maxMarks` enlarges the cell and notes it (names Cell Size).
 *
 * Output: closed arrays of {x, y} (mm), `meta.kind = 'superflower'`. The array carries `.capped`, `.message`, `.stats`.
 * Deterministic from the rng / seed. DOM-free.
 */
(function registerSuperflowerStyle(root) {
  'use strict';

  const Vectura = (root.Vectura = root.Vectura || {});
  const ToneStyles = Vectura.ToneStyles;
  if (!ToneStyles || typeof ToneStyles.register !== 'function') return;

  const num = (v, d) => (v !== null && v !== '' && v !== undefined && Number.isFinite(Number(v)) ? Number(v) : d);
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const lerp = (a, b, t) => a + (b - a) * t;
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

  const DEFAULTS = {
    shape: 'flower', // 'flower' | 'star' | 'blob'
    cellMm: 8, // grid pitch; the biggest mark fits inside one cell
    lobes: 6, // petals or points
    sharpness: 0.5, // 0 round .. 1 pointy
    minScale: 0.2, // mark size at the lightest inked tone, share of the biggest mark
    rings: 1, // 1..4 shrinking copies inside each mark
    stagger: true, // offset every second row by half a cell
    spin: 0.3, // 0..1 random turn per mark (1 = up to one lobe)
    lightCut: 0.06, // cells lighter than this stay blank
    penWidthMm: 0.3,
    maxMarks: 6000, // work cap: marks
  };

  // Exponents (n1, n2, n3) per shape, from round (sharpness 0) to pointy (sharpness 1).
  const EXPONENTS = {
    flower: { round: [2.2, 1.6, 1.6], sharp: [0.9, 1.0, 1.0] },
    star: { round: [1.0, 1.0, 1.0], sharp: [0.35, 0.35, 0.35] },
    blob: { round: [4.0, 2.4, 2.4], sharp: [2.2, 1.6, 1.6] },
  };
  const exponentsFor = (shape, sharp) => {
    const e = EXPONENTS[shape] || EXPONENTS.flower;
    return [0, 1, 2].map((i) => lerp(e.round[i], e.sharp[i], sharp));
  };

  const radiusAt = (phi, lobes, ex) => {
    const c = Math.abs(Math.cos((lobes * phi) / 2)); const s = Math.abs(Math.sin((lobes * phi) / 2));
    const v = Math.pow(c, ex[1]) + Math.pow(s, ex[2]);
    return v > 1e-12 ? Math.pow(v, -1 / ex[0]) : 0;
  };

  // Normalised outline (largest radius 1) sampled on `n` points; also the smallest radius (for ring gaps).
  const makeOutline = (lobes, ex, n) => {
    const raw = []; let rMax = 0; let rMin = Infinity;
    for (let i = 0; i < n; i++) {
      const r = radiusAt((i / n) * TAU, lobes, ex);
      raw.push(r); if (r > rMax) rMax = r; if (r < rMin) rMin = r;
    }
    const norm = rMax > 1e-9 ? rMax : 1;
    return { r: raw.map((v) => v / norm), rMin: Math.max(0.02, rMin / norm) };
  };

  ToneStyles.register('superflower', {
    label: 'Superformula Marks',
    defaults: { ...DEFAULTS },
    generate(toneMap, params, rng) {
      const p = { ...DEFAULTS, ...(params || {}) };
      const rand = makeRand(rng, p);
      const penW = Math.max(0.01, num(p.penWidthMm, DEFAULTS.penWidthMm));
      const gap = MIN_GAP_FACTOR * penW;
      const x0 = toneMap.x0; const y0 = toneMap.y0;
      const W = Math.max(0, num(toneMap.widthMm, 0)); const H = Math.max(0, num(toneMap.heightMm, 0));
      const out = [];
      out.capped = false; out.message = ''; out.stats = { marks: 0, cellMm: 0 };
      if (W <= 0 || H <= 0) return out;

      const shape = EXPONENTS[p.shape] ? p.shape : 'flower';
      const lobes = clamp(Math.round(num(p.lobes, DEFAULTS.lobes)), 2, 16);
      const ex = exponentsFor(shape, clamp(num(p.sharpness, DEFAULTS.sharpness), 0, 1));
      const minScale = clamp(num(p.minScale, DEFAULTS.minScale), 0.05, 1);
      const lightCut = clamp(num(p.lightCut, DEFAULTS.lightCut), 0, 0.95);
      const ringsWanted = clamp(Math.round(num(p.rings, DEFAULTS.rings)), 1, 4);
      const stagger = p.stagger !== false && p.stagger !== 'false';
      const spin = clamp(num(p.spin, DEFAULTS.spin), 0, 1);
      const maxMarks = Math.max(1, Math.floor(num(p.maxMarks, DEFAULTS.maxMarks)));
      const cutoff = Math.max(lightCut, 0.001);
      const minCell = 4 * gap; // smallest mark must still be drawable
      let cell = Math.max(minCell, num(p.cellMm, DEFAULTS.cellMm));
      const outline = makeOutline(lobes, ex, 360);

      // Marks (centre + tone) for a given cell size; also gives the count for the budget check.
      const layout = (c) => {
        const rowPitch = stagger ? c * 0.8660254 : c;
        const list = [];
        const h = c / 2; // a mark never leaves the picture: its centre stays one half cell inside
        for (let j = 0, y = y0 + h; y <= y0 + H - h + 1e-9; j++, y += rowPitch) {
          for (let x = x0 + h + (stagger && j % 2 ? h : 0); x <= x0 + W - h + 1e-9; x += c) {
            const t = toneMap.sample(x, y);
            if (t > cutoff) list.push([x, y, t]);
          }
        }
        return list;
      };
      let marks = layout(cell);
      for (let tries = 0; marks.length > maxMarks && tries < 16; tries++) {
        cell *= Math.sqrt(marks.length / maxMarks) * 1.05;
        out.capped = true;
        marks = layout(cell);
      }
      if (marks.length > maxMarks) { marks.length = maxMarks; out.capped = true; }

      const rBig = Math.max(0.2, cell / 2 - gap / 2 - 0.0001);
      const n = clamp(Math.ceil((TAU * rBig) / 0.35), 12 * lobes, 200);
      const stepIdx = outline.r.length / n;
      for (const [cx, cy, t] of marks) {
        const scale = lerp(minScale, 1, clamp(t, 0, 1));
        const R = rBig * scale;
        const rot = (rand() - 0.5) * spin * (TAU / lobes);
        const ringGap = gap / outline.rMin; // radial step that keeps the inner copy a pen gap from the outer one
        const rings = Math.max(1, Math.min(ringsWanted, 1 + Math.floor((R * 0.85) / Math.max(ringGap, 1e-6))));
        const ringStep = rings > 1 ? Math.min(R * 0.85 / (rings - 1), R / rings) : 0;
        for (let k = 0; k < rings; k++) {
          const Rk = R - k * ringStep;
          if (Rk * outline.rMin < gap / 2 && k > 0) break;
          const pts = [];
          for (let i = 0; i < n; i++) {
            const a = (i / n) * TAU;
            const r = outline.r[Math.floor(i * stepIdx) % outline.r.length] * Rk;
            pts.push({ x: cx + Math.cos(a + rot) * r, y: cy + Math.sin(a + rot) * r });
          }
          pts.push({ x: pts[0].x, y: pts[0].y });
          pts.meta = { algorithm: 'tone-superflower', kind: 'superflower', closed: true, cx, cy };
          out.push(pts);
        }
      }
      out.stats = { marks: marks.length, cellMm: cell };
      if (out.capped) out.message = `Superformula Marks cell size was raised to ${cell.toFixed(1)} mm to stay within ${maxMarks} marks. Increase Cell Size for fewer, bigger marks.`;
      return out;
    },
  });
}(typeof window !== 'undefined' ? window : globalThis));
