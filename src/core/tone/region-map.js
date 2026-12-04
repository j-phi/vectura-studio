/**
 * RegionMap (w4-image-a) - painted regions and paper-aware inversion for Image Trace.
 *
 *  - build(p, rect, tone, IS)   -> { count, at(x, y) -> region index, colors, mode } or null (regions off)
 *      mode 'tone': three automatic bands (light, mid, shadow) from the tone raster
 *      mode 'map' : a flat-colour picture, up to six regions; colours are sorted dark to light so the order is stable
 *  - quantize(img, max)         -> { labels, w, h, palette } nearest-colour labelling of a flat-colour raster
 *  - paperFlags(p, paperLum)    -> { invert, autoInvert, flipped } paper-aware tone inversion
 *
 * DOM free. Used by src/core/algorithms/image-trace.js; when this file is absent Image Trace behaves as before.
 */
(function registerRegionMap(root) {
  'use strict';

  const Vectura = (root.Vectura = root.Vectura || {});
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const finite = (v, d) => (v !== null && v !== '' && Number.isFinite(Number(v)) ? Number(v) : d);

  const MAX_REGIONS = 6;
  const MERGE_DIST = 40; // palette colours closer than this (RGB distance) are one region
  const SAMPLE_SIDE = 96;
  const MIN_SHARE = 0.02; // a colour needs this share of the picture to be a region

  const BAND_LABELS = ['Light tones', 'Mid tones', 'Shadow tones'];

  const lum = (r, g, b) => (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;

  /**
   * Find up to `max` flat colours (most frequent first, merging near colours), then label every pixel with the
   * nearest one. Palette is returned sorted dark to light.
   */
  const quantize = (img, max = MAX_REGIONS) => {
    const w = img.width; const h = img.height; const d = img.data;
    const sx = Math.max(1, Math.floor(w / SAMPLE_SIDE)); const sy = Math.max(1, Math.floor(h / SAMPLE_SIDE));
    const buckets = new Map();
    for (let y = 0; y < h; y += sy) {
      for (let x = 0; x < w; x += sx) {
        const i = (y * w + x) * 4;
        const a = d[i + 3] / 255;
        // composite over white so transparent pixels read as paper
        const r = Math.round(d[i] * a + 255 * (1 - a)); const g = Math.round(d[i + 1] * a + 255 * (1 - a)); const b = Math.round(d[i + 2] * a + 255 * (1 - a));
        const key = ((r >> 4) << 8) | ((g >> 4) << 4) | (b >> 4);
        const e = buckets.get(key);
        if (e) { e.n += 1; e.r += r; e.g += g; e.b += b; } else buckets.set(key, { n: 1, r, g, b });
      }
    }
    let total = 0; buckets.forEach((e) => { total += e.n; });
    const list = [...buckets.values()].map((e) => ({ n: e.n, r: e.r / e.n, g: e.g / e.n, b: e.b / e.n })).sort((a, b) => b.n - a.n);
    const palette = [];
    for (const c of list) {
      if (palette.length >= max) break;
      if (palette.length && c.n < MIN_SHARE * total) break; // anti-aliased edge blends are rare colours: they join the nearest region
      if (palette.every((q) => Math.hypot(q.r - c.r, q.g - c.g, q.b - c.b) > MERGE_DIST)) palette.push({ r: c.r, g: c.g, b: c.b });
    }
    if (!palette.length) palette.push({ r: 255, g: 255, b: 255 });
    palette.sort((a, b) => lum(a.r, a.g, a.b) - lum(b.r, b.g, b.b));
    const labels = new Uint8Array(w * h);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const i = (y * w + x) * 4;
        const a = d[i + 3] / 255;
        const r = d[i] * a + 255 * (1 - a); const g = d[i + 1] * a + 255 * (1 - a); const b = d[i + 2] * a + 255 * (1 - a);
        let best = 0; let bd = Infinity;
        for (let k = 0; k < palette.length; k++) {
          const q = palette[k];
          const dist = (q.r - r) * (q.r - r) + (q.g - g) * (q.g - g) + (q.b - b) * (q.b - b);
          if (dist < bd) { bd = dist; best = k; }
        }
        labels[y * w + x] = best;
      }
    }
    const hex = (n) => Math.round(n).toString(16).padStart(2, '0');
    return { labels, w, h, palette, colors: palette.map((c) => `#${hex(c.r)}${hex(c.g)}${hex(c.b)}`) };
  };

  const quantCache = new Map();
  const quantized = (img, key) => {
    const k = `${key}|${img.width}x${img.height}`;
    if (!quantCache.has(k)) {
      if (quantCache.size >= 4) quantCache.delete(quantCache.keys().next().value);
      quantCache.set(k, quantize(img, MAX_REGIONS));
    }
    return quantCache.get(k);
  };

  const bandThresholds = (p) => {
    const a = clamp(finite(p.regionBand1, 35) / 100, 0.02, 0.97);
    const b = clamp(finite(p.regionBand2, 65) / 100, 0.03, 0.98);
    return a <= b ? [a, b] : [b, a];
  };

  /** Region lookup over the picture rectangle, or null when regions are off. */
  const build = (p, rect, tone, IS) => {
    const mode = p && p.regionMode;
    if (mode === 'tone') {
      const [t1, t2] = bandThresholds(p);
      return {
        mode, count: 3, colors: ['#e8e8e8', '#9a9a9a', '#2a2a2a'], labels: BAND_LABELS,
        at: (x, y) => { const c = tone.sample(x, y); return c < t1 ? 0 : c < t2 ? 1 : 2; },
      };
    }
    if (mode === 'map') {
      const id = p.regionMapId;
      const img = id && IS && IS.store && IS.store[id];
      if (!img) return { mode, pending: true, count: 0, colors: [], labels: [], at: () => -1 };
      const q = quantized(img, id);
      const { w, h, labels } = q;
      return {
        mode, count: q.palette.length, colors: q.colors, labels: q.colors.map((c, i) => `Region ${i + 1}`),
        at: (x, y) => {
          const u = clamp((x - rect.x0) / rect.w, 0, 0.999999); const v = clamp((y - rect.y0) / rect.h, 0, 0.999999);
          return labels[Math.floor(v * h) * w + Math.floor(u * w)];
        },
      };
    }
    return null;
  };

  /** Decode the persisted region map picture into the image store (after a reload only the data URL survives). */
  const ensureMap = (p, IS, onReady) => {
    if (!p || !p.regionMapSrc || !IS) return false;
    if (p.regionMapId && IS.store[p.regionMapId]) return true;
    p.regionMapId = IS.decode(p.regionMapSrc, (id) => { if (id) p.regionMapId = id; if (onReady) onReady(id); });
    return Boolean(p.regionMapId && IS.store[p.regionMapId]);
  };

  const THEME_BG = ['#121214', '#ffffff', '#fff'];
  /**
   * True when the user chose a paper: a stock other than 'none', or a colour that is not a plain theme background.
   * The dark-theme document background (#121214) is not a paper, so Auto must not flip on it.
   */
  const paperChosen = (S) => {
    const paper = S && S.paper;
    if (!paper || typeof paper !== 'object') return false;
    if (paper.type && paper.type !== 'none') return true;
    const c = String((S && S.bgColor) || paper.color || '').toLowerCase();
    return Boolean(c) && !THEME_BG.includes(c);
  };

  /**
   * Paper-aware tone inversion. `p.paperInvert`: 'auto' flips when the paper is dark or strongly coloured,
   * 'normal' never flips for paper, 'invert' always flips. A missing key keeps the old Auto-Invert checkbox.
   * Returns the flags ToneMap understands plus the net flip state (for the panel readout).
   */
  const paperFlags = (p, paperLum, threshold = 0.5) => {
    const mode = p && p.paperInvert;
    const manual = !!(p && p.invert);
    let autoInvert; let invert = manual;
    if (mode === 'auto') autoInvert = true;
    else if (mode === 'normal') autoInvert = false;
    else if (mode === 'invert') { autoInvert = false; invert = !manual; } else autoInvert = !!(p && p.autoInvert);
    const flipped = invert !== (autoInvert && paperLum < threshold);
    return { invert, autoInvert, flipped };
  };

  Vectura.RegionMap = { MAX_REGIONS, BAND_LABELS, quantize, build, ensureMap, paperFlags, paperChosen, bandThresholds };
})(typeof window !== 'undefined' ? window : globalThis);
