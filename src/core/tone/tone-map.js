/**
 * ToneMap — a 0..1 ink-coverage raster over a document-space (mm) rectangle.
 *
 *   ToneMap.fromImageData(imageData, { widthMm, heightMm, x0, y0, cellSizeMm, ...adjustments })
 *   ToneMap.fromField(fieldMap, channel, { x0, y0, widthMm, heightMm, ...adjustments })
 *   tone.sample(xMm, yMm) -> coverage 0..1 (bilinear, edge-clamped)
 *   tone.withAdjustments({ gamma, contrast, ... }) -> new ToneMap (re-derived from the source luminance)
 *
 * Internally the raw source is kept as luminance (1 = white) so adjustments are re-runnable.
 * Image luminance reuses Vectura.ImageSource.sampleRaster (Rec.709, composited over white).
 * Adjustment order: brightness, contrast, levels, gamma, blur, then coverage = 1 - L,
 * invert, auto-invert (dark paper). See docs/foundation-interfaces.md.
 */
(function registerToneMap(root) {
  'use strict';

  const Vectura = (root.Vectura = root.Vectura || {});
  const cfg = () => Vectura.TONE_CONFIG || {
    cellSizeMm: 0.5, maxCells: 2000000, darkPaperThreshold: 0.5,
    adjustments: { brightness: 0, contrast: 0, gamma: 1, blackPoint: 0, whitePoint: 1, blurMm: 0, invert: false, autoInvert: false, paperLuminance: 1 },
  };
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const num = (v, d) => (Number.isFinite(Number(v)) && v !== null && v !== '' ? Number(v) : d);

  // Two box passes of radius r (cells), separable, edge-clamped, deterministic.
  const boxBlur = (src, cols, rows, r) => {
    if (r < 1) return src;
    const tmp = new Float32Array(src.length);
    const out = new Float32Array(src.length);
    const pass = (from, to, len, count, stride, step) => {
      for (let line = 0; line < count; line++) {
        const base = line * stride;
        let sum = 0;
        for (let k = -r; k <= r; k++) sum += from[base + clamp(k, 0, len - 1) * step];
        for (let i = 0; i < len; i++) {
          to[base + i * step] = sum / (2 * r + 1);
          sum += from[base + clamp(i + r + 1, 0, len - 1) * step] - from[base + clamp(i - r, 0, len - 1) * step];
        }
      }
    };
    for (let n = 0; n < 2; n++) {
      pass(n === 0 ? src : out, tmp, cols, rows, cols, 1);
      pass(tmp, out, rows, cols, 1, cols);
    }
    return out;
  };

  class ToneMap {
    constructor({ x0 = 0, y0 = 0, widthMm, heightMm, cellSizeMm, luminance, adjustments }) {
      this.x0 = x0; this.y0 = y0;
      this.widthMm = widthMm; this.heightMm = heightMm;
      this.cellSizeMm = cellSizeMm;
      this.cols = Math.ceil(widthMm / cellSizeMm) + 1;
      this.rows = Math.ceil(heightMm / cellSizeMm) + 1;
      this.source = luminance; // raw luminance, 1 = white, node-sampled
      this.adjustments = { ...cfg().adjustments, ...(adjustments || {}) };
      this.coverage = ToneMap._derive(luminance, this.cols, this.rows, cellSizeMm, this.adjustments);
    }

    static _grid(opts, aspect) {
      const widthMm = Math.max(0.001, num(opts.widthMm, 100));
      const heightMm = Math.max(0.001, num(opts.heightMm, aspect ? widthMm / aspect : 100));
      const c = cfg();
      let cell = Math.max(0.01, num(opts.cellSizeMm, c.cellSizeMm));
      while ((Math.ceil(widthMm / cell) + 1) * (Math.ceil(heightMm / cell) + 1) > c.maxCells) cell *= 1.25;
      return { x0: num(opts.x0, 0), y0: num(opts.y0, 0), widthMm, heightMm, cellSizeMm: cell };
    }

    static _derive(lum, cols, rows, cell, a) {
      const n = lum.length;
      let L = new Float32Array(n);
      const bAdd = num(a.brightness, 0);
      const cMul = 1 + num(a.contrast, 0);
      const gamma = num(a.gamma, 1);
      const bp = clamp(num(a.blackPoint, 0), 0, 0.98);
      const wp = clamp(num(a.whitePoint, 1), bp + 0.02, 1);
      const invGamma = gamma > 0 ? 1 / gamma : 1;
      for (let i = 0; i < n; i++) {
        let l = lum[i] + bAdd;
        l = (l - 0.5) * cMul + 0.5;
        l = (clamp(l, 0, 1) - bp) / (wp - bp);
        l = clamp(l, 0, 1);
        if (invGamma !== 1) l = Math.pow(l, invGamma);
        L[i] = l;
      }
      const r = Math.round(num(a.blurMm, 0) / cell);
      if (r >= 1) L = boxBlur(L, cols, rows, r);
      const flip = !!a.invert !== (!!a.autoInvert && num(a.paperLuminance, 1) < cfg().darkPaperThreshold);
      const cov = new Float32Array(n);
      for (let i = 0; i < n; i++) cov[i] = flip ? L[i] : 1 - L[i];
      return cov;
    }

    /** Build from an ImageData-like { width, height, data(RGBA) }, stretched over the mm rectangle. */
    static fromImageData(img, opts = {}) {
      const IS = Vectura.ImageSource;
      if (!IS || typeof IS.sampleRaster !== 'function') throw new Error('ToneMap.fromImageData needs Vectura.ImageSource (image-source-util.js)');
      if (!img || !img.width || !img.height || !img.data) throw new Error('ToneMap.fromImageData: invalid image');
      const g = ToneMap._grid(opts, img.width / img.height);
      const cols = Math.ceil(g.widthMm / g.cellSizeMm) + 1; const rows = Math.ceil(g.heightMm / g.cellSizeMm) + 1;
      const lum = new Float32Array(cols * rows);
      for (let j = 0; j < rows; j++) {
        const v = clamp((j * g.cellSizeMm) / g.heightMm, 0, 1);
        for (let i = 0; i < cols; i++) lum[j * cols + i] = IS.sampleRaster(img, clamp((i * g.cellSizeMm) / g.widthMm, 0, 1), v);
      }
      return new ToneMap({ ...g, luminance: lum, adjustments: opts });
    }

    /** Build from a FieldMap scalar channel; the channel's [min,max] maps to coverage 0..1. */
    static fromField(field, channel, opts = {}) {
      const ch = field.channels && field.channels[channel];
      if (!ch || ch.type !== 'scalar') throw new Error(`ToneMap.fromField: "${channel}" is not a scalar channel`);
      const g = ToneMap._grid({
        x0: field.x0, y0: field.y0, widthMm: field.widthMm, heightMm: field.heightMm, cellSizeMm: field.cellSizeMm, ...opts,
      });
      const cols = Math.ceil(g.widthMm / g.cellSizeMm) + 1; const rows = Math.ceil(g.heightMm / g.cellSizeMm) + 1;
      const span = ch.max - ch.min || 1;
      const lum = new Float32Array(cols * rows);
      for (let j = 0; j < rows; j++) {
        for (let i = 0; i < cols; i++) {
          const cov = clamp((field.sample(channel, g.x0 + i * g.cellSizeMm, g.y0 + j * g.cellSizeMm) - ch.min) / span, 0, 1);
          lum[j * cols + i] = 1 - cov;
        }
      }
      return new ToneMap({ ...g, luminance: lum, adjustments: opts });
    }

    /** New ToneMap with the adjustments replaced (merged over neutral defaults, not over the current ones). */
    withAdjustments(adj) {
      return new ToneMap({
        x0: this.x0, y0: this.y0, widthMm: this.widthMm, heightMm: this.heightMm, cellSizeMm: this.cellSizeMm, luminance: this.source, adjustments: adj,
      });
    }

    contains(xMm, yMm) {
      return xMm >= this.x0 && yMm >= this.y0 && xMm <= this.x0 + this.widthMm && yMm <= this.y0 + this.heightMm;
    }

    /** Bilinear coverage 0..1 at (xMm, yMm); clamped to the edge outside the rectangle. */
    sample(xMm, yMm) {
      if (!Number.isFinite(xMm) || !Number.isFinite(yMm)) return 0;
      const gx = clamp((xMm - this.x0) / this.cellSizeMm, 0, this.cols - 1);
      const gy = clamp((yMm - this.y0) / this.cellSizeMm, 0, this.rows - 1);
      const i0 = Math.floor(gx); const j0 = Math.floor(gy);
      const i1 = Math.min(this.cols - 1, i0 + 1); const j1 = Math.min(this.rows - 1, j0 + 1);
      const tx = gx - i0; const ty = gy - j0; const W = this.cols; const d = this.coverage;
      return (d[j0 * W + i0] * (1 - tx) + d[j0 * W + i1] * tx) * (1 - ty) + (d[j1 * W + i0] * (1 - tx) + d[j1 * W + i1] * tx) * ty;
    }

    /** Mean coverage over the whole map (handy for tests and auto-levelling). */
    mean() {
      let s = 0;
      for (let i = 0; i < this.coverage.length; i++) s += this.coverage[i];
      return s / this.coverage.length;
    }
  }

  Vectura.ToneMap = ToneMap;
  if (typeof module !== 'undefined' && module.exports) module.exports = ToneMap;
}(typeof window !== 'undefined' ? window : globalThis));
