/**
 * InkSeparation (w3-image-a) - pure helpers for Image Trace.
 *
 *  - separate(img, mode)        picture -> one grey raster per ink (Black, Duotone, CMYK)
 *  - registrationMarks(...)     identical corner marks, one copy per ink
 *  - residual helpers           tone copy that loses the darkness earlier styles deposited
 *
 * DOM free. Used by src/core/algorithms/image-trace.js; when this file is absent Image Trace behaves as before.
 */
(function registerInkSeparation(root) {
  'use strict';

  const Vectura = (root.Vectura = root.Vectura || {});
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

  const MODES = Object.freeze({
    off: { label: 'Off', inks: [] },
    black: { label: 'Black', inks: [{ id: 'black', label: 'Black', color: '#111111', angleDeg: 0 }] },
    duotone: {
      label: 'Duotone',
      inks: [
        { id: 'shadow', label: 'Shadow ink', color: '#111111', angleDeg: 0 },
        { id: 'accent', label: 'Accent ink', color: '#b03a2e', angleDeg: 30 },
      ],
    },
    cmyk: {
      label: 'CMYK',
      // angles are offsets from the style's own angle (45 deg hatch gives the classic 15 / 75 / 0 / 45 screens)
      inks: [
        { id: 'cyan', label: 'Cyan', color: '#00aeef', angleDeg: -30 },
        { id: 'magenta', label: 'Magenta', color: '#ec008c', angleDeg: 30 },
        { id: 'yellow', label: 'Yellow', color: '#fff200', angleDeg: -45 },
        { id: 'black', label: 'Black', color: '#111111', angleDeg: 0 },
      ],
    },
  });
  const modeOf = (mode) => (Object.prototype.hasOwnProperty.call(MODES, mode) ? mode : 'off');
  const inksFor = (mode) => MODES[modeOf(mode)].inks;

  // Amount (0..1) of each ink for one pixel. r, g, b in 0..1 (already composited over white).
  const amounts = (mode, r, g, b) => {
    const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
    const d = 1 - lum;
    if (mode === 'black') return [d];
    if (mode === 'duotone') {
      // shadow ink carries the deep tones, accent ink the lights and mids
      return [Math.pow(d, 1.6), Math.pow(d, 0.7) * (1 - 0.8 * Math.pow(d, 1.6))];
    }
    const k = 1 - Math.max(r, g, b);
    const den = 1 - k;
    if (den < 1e-6) return [0, 0, 0, 1];
    return [(1 - r - k) / den, (1 - g - k) / den, (1 - b - k) / den, k];
  };

  /** Picture -> [{ ...ink, raster: { width, height, data } }]; each raster is grey, luminance = 1 - ink amount. */
  const separate = (img, mode) => {
    const m = modeOf(mode);
    const inks = MODES[m].inks;
    if (!inks.length || !img || !img.data) return [];
    const n = img.width * img.height;
    const rasters = inks.map(() => new Uint8ClampedArray(n * 4));
    for (let i = 0; i < n; i++) {
      const a = (img.data[i * 4 + 3] || 0) / 255;
      const r = (img.data[i * 4] / 255) * a + (1 - a);
      const g = (img.data[i * 4 + 1] / 255) * a + (1 - a);
      const b = (img.data[i * 4 + 2] / 255) * a + (1 - a);
      const am = amounts(m, r, g, b);
      for (let k = 0; k < inks.length; k++) {
        const v = Math.round(255 * (1 - clamp(am[k], 0, 1)));
        const o = i * 4;
        rasters[k][o] = rasters[k][o + 1] = rasters[k][o + 2] = v; rasters[k][o + 3] = 255;
      }
    }
    return inks.map((ink, k) => ({ ...ink, raster: { width: img.width, height: img.height, data: rasters[k] } }));
  };

  /** Pen for ink index i: pens in document order (ink 1 -> pen 1 ...), wrapping when there are fewer pens. */
  const penForInk = (index, pens) => (Array.isArray(pens) && pens.length ? pens[index % pens.length] : null);

  /** Space the picture leaves free at each corner of the drawable area when registration marks are on. */
  const MARK_RADIUS_MM = 1.5;
  const markInsetMm = (radiusMm = MARK_RADIUS_MM) => radiusMm * 5.5;

  /**
   * Four corner marks (circle + cross) in the corners of the drawable area `area` = { x0, y0, w, h }.
   * They sit inside the margin box, so the sheet's margin truncation keeps them.
   */
  const registrationMarks = (area, opts = {}) => {
    const r = Number.isFinite(opts.radiusMm) ? opts.radiusMm : MARK_RADIUS_MM;
    const arm = r * 2;
    const c = arm + 0.5;
    const xs = [area.x0 + c, area.x0 + area.w - c];
    const ys = [area.y0 + c, area.y0 + area.h - c];
    const paths = [];
    const add = (pts) => { pts.meta = { registration: true }; paths.push(pts); };
    for (const x of xs) {
      for (const y of ys) {
        const ring = [];
        for (let i = 0; i <= 24; i++) {
          const t = (i / 24) * Math.PI * 2;
          ring.push({ x: x + Math.cos(t) * r, y: y + Math.sin(t) * r });
        }
        add(ring);
        add([{ x: x - arm, y }, { x: x + arm, y }]);
        add([{ x, y: y - arm }, { x, y: y + arm }]);
      }
    }
    return paths;
  };

  // ---- residual darkness ------------------------------------------------------------------------------
  const boxBlur = (src, cols, rows, r) => {
    if (r < 1) return src;
    let from = src;
    for (let pass = 0; pass < 2; pass++) {
      const tmp = new Float32Array(src.length);
      for (let j = 0; j < rows; j++) {
        for (let i = 0; i < cols; i++) {
          let s = 0;
          for (let k = -r; k <= r; k++) s += from[j * cols + clamp(i + k, 0, cols - 1)];
          tmp[j * cols + i] = s / (2 * r + 1);
        }
      }
      const out = new Float32Array(src.length);
      for (let j = 0; j < rows; j++) {
        for (let i = 0; i < cols; i++) {
          let s = 0;
          for (let k = -r; k <= r; k++) s += tmp[clamp(j + k, 0, rows - 1) * cols + i];
          out[j * cols + i] = s / (2 * r + 1);
        }
      }
      from = out;
    }
    return from;
  };

  /** A ToneMap view that shares everything with `tone` except its coverage grid. */
  const toneWithCoverage = (tone, coverage) => {
    const view = Object.create(tone);
    view.coverage = coverage;
    return view;
  };

  /**
   * Darkness a set of strokes deposits, in tone units (1 = a full-black fill at the minimum line gap).
   * Strokes are rasterised at pen width, then spread over about 2.5 line gaps so a single line does not
   * punch a one-cell stripe into the residual.
   */
  const depositGrid = (tone, paths, penWidthMm, minGapFactor) => {
    const { cols, rows, cellSizeMm: cell } = tone;
    const area = new Float32Array(cols * rows);
    const step = Math.max(cell * 0.5, 0.05);
    for (const path of paths) {
      for (let i = 1; i < path.length; i++) {
        const a = path[i - 1]; const b = path[i];
        const len = Math.hypot(b.x - a.x, b.y - a.y);
        if (len <= 0) continue;
        const n = Math.max(1, Math.ceil(len / step));
        const seg = len / n;
        for (let k = 0; k < n; k++) {
          const t = (k + 0.5) / n;
          const gi = Math.round((a.x + (b.x - a.x) * t - tone.x0) / cell);
          const gj = Math.round((a.y + (b.y - a.y) * t - tone.y0) / cell);
          if (gi < 0 || gj < 0 || gi >= cols || gj >= rows) continue;
          area[gj * cols + gi] += (seg * penWidthMm) / (cell * cell);
        }
      }
    }
    const radius = Math.max(1, Math.round((2.5 * minGapFactor * penWidthMm) / cell));
    const spread = boxBlur(area, cols, rows, radius);
    for (let i = 0; i < spread.length; i++) spread[i] = clamp(spread[i] * minGapFactor, 0, 1);
    return spread;
  };

  /** Next residual: residual - usage * deposited, floored at 0. Returns a new Float32Array. */
  const consume = (residual, deposit, usage) => {
    const u = clamp(Number.isFinite(usage) ? usage : 1, 0.05, 1);
    const out = new Float32Array(residual.length);
    for (let i = 0; i < out.length; i++) out[i] = Math.max(0, residual[i] - u * deposit[i]);
    return out;
  };

  Vectura.InkSeparation = {
    MODES, modeOf, inksFor, separate, penForInk, registrationMarks, markInsetMm, toneWithCoverage, depositGrid, consume,
    USAGE_MIN: 0.05, USAGE_MAX: 1,
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = Vectura.InkSeparation;
}(typeof window !== 'undefined' ? window : globalThis));
