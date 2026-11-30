/**
 * ToneStyles — registry of tone-driven stroke styles.
 *
 *   ToneStyles.register(id, { label?, defaults?, generate(toneMap, params, rng) -> paths })
 *   ToneStyles.get(id) / list() / generate(id, toneMap, params, rng)
 *
 * Paths use the engine's normal format: arrays of {x, y} points (mm) with an optional `.meta`.
 * Reference style: `hatch` — parallel lines whose local spacing follows tone.
 *
 * Hatch method: candidate lines sit at a fixed pitch (the full-ink spacing, clamped to at least
 * minGapPenFactor x pen width). Each candidate gets a threshold from the base-2 radical inverse of
 * its index, and is drawn only where coverage exceeds that threshold. At coverage t about a fraction
 * t of the candidates is present, spread evenly, so local spacing ~ pitch / t. Lines are never closer
 * than the clamped pitch, so the pen never overlaps itself.
 */
(function registerToneStyles(root) {
  'use strict';

  const Vectura = (root.Vectura = root.Vectura || {});
  const cfg = () => Vectura.TONE_CONFIG || {
    minGapPenFactor: 1.5, defaultPenWidthMm: 0.3, hatch: { angleDeg: 45, spacingMm: 0.6, stepMm: 0.25, toneCutoff: 0.02, maxLines: 4000, maxSamples: 2000000 },
  };
  const num = (v, d) => (v !== null && v !== '' && Number.isFinite(Number(v)) ? Number(v) : d);

  const styles = new Map();
  const ToneStyles = {
    register(id, def) {
      if (!id || !def || typeof def.generate !== 'function') throw new Error('ToneStyles.register needs an id and { generate }');
      styles.set(String(id), { id: String(id), label: def.label || String(id), defaults: def.defaults || {}, generate: def.generate });
      return ToneStyles;
    },
    get(id) { return styles.get(id) || null; },
    list() { return Array.from(styles.keys()); },
    generate(id, toneMap, params, rng) {
      const s = styles.get(id);
      if (!s) throw new Error(`ToneStyles: unknown style "${id}"`);
      return s.generate(toneMap, { ...s.defaults, ...(params || {}) }, rng);
    },
    /** The effective minimum gap between parallel strokes for a pen width. */
    minGapMm(penWidthMm) {
      const c = cfg();
      return c.minGapPenFactor * num(penWidthMm, c.defaultPenWidthMm);
    },
  };

  const radicalInverse2 = (n) => {
    let r = 0; let f = 0.5;
    for (let k = n; k > 0; k >>= 1, f *= 0.5) if (k & 1) r += f;
    return r;
  };

  // Parameter interval [t0,t1] of the line p + d*t that lies inside the rectangle.
  const clipLine = (px, py, dx, dy, x0, y0, x1, y1) => {
    let t0 = -Infinity; let t1 = Infinity;
    const axis = (p, d, lo, hi) => {
      if (Math.abs(d) < 1e-12) return p >= lo && p <= hi;
      let a = (lo - p) / d; let b = (hi - p) / d;
      if (a > b) { const t = a; a = b; b = t; }
      t0 = Math.max(t0, a); t1 = Math.min(t1, b);
      return t0 <= t1;
    };
    return axis(px, dx, x0, x1) && axis(py, dy, y0, y1) ? [t0, t1] : null;
  };

  const hatch = {
    label: 'Hatch',
    defaults: {},
    generate(toneMap, params) { // rng accepted by the style API; hatch is fully determined by tone
      const c = cfg(); const h = c.hatch;
      const p = params || {};
      const penW = num(p.penWidthMm, c.defaultPenWidthMm);
      const maxLines = Math.max(1, Math.floor(num(p.maxLines, h.maxLines || 4000)));
      const maxSamples = Math.max(1, Math.floor(num(p.maxSamples, h.maxSamples || 2000000)));
      const width = Math.max(0, num(toneMap.widthMm, 0)); const height = Math.max(0, num(toneMap.heightMm, 0));
      const diag = Math.hypot(width, height);
      // Pitch never drops below the pen clamp; it is only enlarged to keep the line count within budget.
      let pitch = Math.max(num(p.spacingMm, h.spacingMm), ToneStyles.minGapMm(penW));
      if (diag / pitch > maxLines) pitch = diag / maxLines;
      // Step is enlarged so (total line length / step) stays within the sample budget.
      let step = Math.max(0.01, num(p.stepMm, h.stepMm));
      const estLength = (width * height) / pitch + diag;
      if (estLength / step > maxSamples) step = estLength / maxSamples;
      const cutoff = num(p.toneCutoff, h.toneCutoff);
      const th = (num(p.angleDeg, h.angleDeg) * Math.PI) / 180;
      const dx = Math.cos(th); const dy = Math.sin(th);
      const nx = -dy; const ny = dx;
      const x0 = toneMap.x0; const y0 = toneMap.y0;
      const x1 = x0 + toneMap.widthMm; const y1 = y0 + toneMap.heightMm;
      const cx = (x0 + x1) / 2; const cy = (y0 + y1) / 2;
      const half = Math.hypot(toneMap.widthMm, toneMap.heightMm) / 2;
      const K = Math.ceil(half / pitch);
      const paths = [];
      for (let k = -K; k <= K; k++) {
        const thr = Math.max(cutoff, radicalInverse2(k + K));
        const off = k * pitch;
        const px = cx + nx * off; const py = cy + ny * off;
        const iv = clipLine(px, py, dx, dy, x0, y0, x1, y1);
        if (!iv) continue;
        const [t0, t1] = iv;
        const len = t1 - t0;
        if (len <= 0) continue;
        const n = Math.max(1, Math.ceil(len / step));
        let runStart = -1;
        // A run of "on" samples runStart..last covers half a step beyond each end sample, so single-sample
        // runs survive and runs reach the true end instead of stopping one step short.
        const flush = (last) => {
          if (runStart < 0) return;
          const a = t0 + (Math.max(0, runStart - 0.5) / n) * len; const b = t0 + (Math.min(n, last + 0.5) / n) * len;
          if (b - a > 1e-9) {
            const path = [{ x: px + dx * a, y: py + dy * a }, { x: px + dx * b, y: py + dy * b }];
            path.meta = { algorithm: 'tone-hatch', straight: true };
            paths.push(path);
          }
          runStart = -1;
        };
        for (let i = 0; i <= n; i++) {
          const t = t0 + (i / n) * len;
          const on = toneMap.sample(px + dx * t, py + dy * t) > thr;
          if (on && runStart < 0) runStart = i;
          else if (!on) flush(i - 1);
        }
        flush(n);
      }
      return paths;
    },
  };
  ToneStyles.register('hatch', hatch);

  Vectura.ToneStyles = ToneStyles;
  if (typeof module !== 'undefined' && module.exports) module.exports = ToneStyles;
}(typeof window !== 'undefined' ? window : globalThis));
