/**
 * FieldMap — document-space (mm) raster field with named channels. Pure and deterministic.
 *
 * Channel types:
 *   scalar  one Float32 per cell (density, size, seed ...), clamped to [min,max].
 *   angle   stored as a unit-ish vector (cos, sin) per cell so blending never wraps.
 *           Sampling returns radians; vector length is the "confidence" (0 = unset).
 *
 * Grid: node-sampled. Node (i,j) sits at (x0 + i*cell, y0 + j*cell); cols = ceil(w/cell)+1.
 * See docs/foundation-interfaces.md.
 */
(function registerFieldMap(root) {
  'use strict';

  const Vectura = (root.Vectura = root.Vectura || {});
  const cfg = () => Vectura.FIELD_CONFIG || {
    version: 1, cellSizeMm: 2, minCellSizeMm: 0.1, maxCells: 4000000,
    defaultScalarRange: { min: 0, max: 1 },
    brush: { radiusMm: 10, strength: 1, softness: 0.35, falloff: 'smooth', mode: 'add', strokeSpacing: 0.25 },
  };

  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

  const b64encode = (bytes) => {
    let out = '';
    for (let i = 0; i < bytes.length; i += 3) {
      const a = bytes[i]; const b = i + 1 < bytes.length ? bytes[i + 1] : 0; const c = i + 2 < bytes.length ? bytes[i + 2] : 0;
      out += B64[a >> 2] + B64[((a & 3) << 4) | (b >> 4)];
      out += i + 1 < bytes.length ? B64[((b & 15) << 2) | (c >> 6)] : '=';
      out += i + 2 < bytes.length ? B64[c & 63] : '=';
    }
    return out;
  };
  const b64decode = (str) => {
    const clean = String(str == null ? '' : str).replace(/=+$/, '');
    if (clean.length % 4 === 1) throw new Error('FieldMap: invalid base64 data (corrupt length)');
    const out = new Uint8Array(Math.floor((clean.length * 3) / 4));
    let acc = 0; let bits = 0; let n = 0;
    for (let i = 0; i < clean.length; i++) {
      const v = B64.indexOf(clean[i]);
      if (v < 0) throw new Error('FieldMap: invalid base64 data (corrupt character)');
      acc = ((acc << 6) | v) & 0xffffff;
      bits += 6;
      if (bits >= 8) { bits -= 8; out[n++] = (acc >> bits) & 255; }
    }
    return out.subarray(0, n);
  };
  // Run-length coding: (count 1..255, value) pairs. Fields are mostly flat, so this is cheap and exact.
  // Encodes straight into a growing typed array (no giant plain JS array for large noisy fields).
  const rleEncode = (bytes) => {
    let out = new Uint8Array(Math.min(Math.max(64, bytes.length), 1 << 16));
    let o = 0;
    for (let i = 0; i < bytes.length;) {
      const v = bytes[i]; let n = 1;
      while (i + n < bytes.length && bytes[i + n] === v && n < 255) n++;
      if (o + 2 > out.length) { const grown = new Uint8Array(out.length * 2); grown.set(out); out = grown; }
      out[o++] = n; out[o++] = v; i += n;
    }
    return out.subarray(0, o);
  };
  const rleDecode = (pairs, length) => {
    if (pairs.length % 2 !== 0) throw new Error('FieldMap.deserialize: corrupt channel data (odd run-length stream)');
    const out = new Uint8Array(length);
    let p = 0;
    for (let i = 0; i + 1 < pairs.length; i += 2) {
      const n = pairs[i]; const v = pairs[i + 1];
      if (n === 0 || p + n > length) throw new Error('FieldMap.deserialize: corrupt channel data (run overflows the grid)');
      out.fill(v, p, p + n); p += n;
    }
    if (p !== length) throw new Error(`FieldMap.deserialize: truncated channel data (${p} of ${length} bytes)`);
    return out;
  };

  const FALLOFF = {
    constant: () => 1,
    linear: (t) => 1 - t,
    smooth: (t) => { const u = 1 - t; return u * u * (3 - 2 * u); },
    sharp: (t) => { const u = 1 - t; return u * u * u; },
  };

  class FieldMap {
    /**
     * @param {{widthMm:number, heightMm:number, x0?:number, y0?:number, cellSizeMm?:number,
     *          channels?:Object<string,{type?:'scalar'|'angle', default?:number, min?:number, max?:number}>}} opts
     */
    constructor(opts = {}) {
      const c = cfg();
      this.widthMm = Math.max(0.001, Number(opts.widthMm) || 1);
      this.heightMm = Math.max(0.001, Number(opts.heightMm) || 1);
      this.x0 = Number(opts.x0) || 0;
      this.y0 = Number(opts.y0) || 0;
      let cell = Math.max(c.minCellSizeMm, Number(opts.cellSizeMm) || c.cellSizeMm);
      // Enlarge the cell rather than exceed the memory budget.
      while ((Math.ceil(this.widthMm / cell) + 1) * (Math.ceil(this.heightMm / cell) + 1) > c.maxCells) cell *= 1.25;
      this.cellSizeMm = cell;
      this.cols = Math.ceil(this.widthMm / cell) + 1;
      this.rows = Math.ceil(this.heightMm / cell) + 1;
      this.channels = {};
      Object.keys(opts.channels || {}).forEach((name) => this.addChannel(name, opts.channels[name]));
    }

    addChannel(name, spec = {}) {
      const n = this.cols * this.rows;
      const type = spec.type === 'angle' ? 'angle' : 'scalar';
      if (type === 'angle') {
        this.channels[name] = { type, a: new Float32Array(n), b: new Float32Array(n) }; // cos, sin
      } else {
        const r = cfg().defaultScalarRange;
        const min = Number.isFinite(spec.min) ? spec.min : r.min;
        const max = Number.isFinite(spec.max) ? spec.max : r.max;
        const def = clamp(Number.isFinite(spec.default) ? spec.default : min, min, max);
        const data = new Float32Array(n);
        if (def !== 0) data.fill(def);
        this.channels[name] = { type, min, max, def, data };
      }
      return this;
    }

    hasChannel(name) { return !!this.channels[name]; }
    channelNames() { return Object.keys(this.channels); }
    _ch(name) {
      const ch = this.channels[name];
      if (!ch) throw new Error(`FieldMap: unknown channel "${name}"`);
      return ch;
    }

    /** Cell index for node coordinates; null when outside the grid. */
    index(i, j) { return i < 0 || j < 0 || i >= this.cols || j >= this.rows ? -1 : j * this.cols + i; }

    clear(name) {
      const names = name ? [name] : this.channelNames();
      names.forEach((nm) => {
        const ch = this._ch(nm);
        if (ch.type === 'angle') { ch.a.fill(0); ch.b.fill(0); } else ch.data.fill(ch.def);
      });
      return this;
    }

    /** Fill a scalar channel with a constant, or an angle channel with a direction (radians). */
    fill(name, value) {
      const ch = this._ch(name);
      if (!Number.isFinite(Number(value))) return this; // ignore invalid fills
      value = Number(value);
      if (ch.type === 'angle') { ch.a.fill(Math.cos(value)); ch.b.fill(Math.sin(value)); } else ch.data.fill(clamp(value, ch.min, ch.max));
      return this;
    }

    /** Bilinear sample at (xMm, yMm). Scalar -> value. Angle -> radians (0 where unset). */
    sample(name, xMm, yMm) {
      const ch = this._ch(name);
      if (!Number.isFinite(xMm) || !Number.isFinite(yMm)) return ch.type === 'angle' ? 0 : ch.def;
      const gx = clamp((xMm - this.x0) / this.cellSizeMm, 0, this.cols - 1);
      const gy = clamp((yMm - this.y0) / this.cellSizeMm, 0, this.rows - 1);
      const i0 = Math.floor(gx); const j0 = Math.floor(gy);
      const i1 = Math.min(this.cols - 1, i0 + 1); const j1 = Math.min(this.rows - 1, j0 + 1);
      const tx = gx - i0; const ty = gy - j0;
      const W = this.cols;
      const lerp2 = (arr) => {
        const top = arr[j0 * W + i0] * (1 - tx) + arr[j0 * W + i1] * tx;
        const bot = arr[j1 * W + i0] * (1 - tx) + arr[j1 * W + i1] * tx;
        return top * (1 - ty) + bot * ty;
      };
      if (ch.type === 'angle') return Math.atan2(lerp2(ch.b), lerp2(ch.a));
      return lerp2(ch.data);
    }

    /** Angle-channel confidence at a point: 0 (never painted) .. 1. */
    sampleStrength(name, xMm, yMm) {
      const ch = this._ch(name);
      if (ch.type !== 'angle') return 1;
      if (!Number.isFinite(xMm) || !Number.isFinite(yMm)) return 0;
      const gx = clamp((xMm - this.x0) / this.cellSizeMm, 0, this.cols - 1);
      const gy = clamp((yMm - this.y0) / this.cellSizeMm, 0, this.rows - 1);
      const i0 = Math.floor(gx); const j0 = Math.floor(gy);
      const i1 = Math.min(this.cols - 1, i0 + 1); const j1 = Math.min(this.rows - 1, j0 + 1);
      const tx = gx - i0; const ty = gy - j0; const W = this.cols;
      const l = (arr) => (arr[j0 * W + i0] * (1 - tx) + arr[j0 * W + i1] * tx) * (1 - ty)
        + (arr[j1 * W + i0] * (1 - tx) + arr[j1 * W + i1] * tx) * ty;
      return Math.min(1, Math.hypot(l(ch.a), l(ch.b)));
    }

    /**
     * Stamp one brush dab.
     * opts: radiusMm, strength 0..1, falloff ('linear'|'smooth'|'sharp'|'constant'), softness 0..1
     * (fraction of the radius that is a soft edge; 0 = hard edge), mode 'add'|'subtract'|'set'|'erase',
     * value (scalar amount/target, or angle radians for angle channels).
     * Returns the number of cells touched.
     */
    stamp(name, xMm, yMm, opts = {}) {
      const ch = this._ch(name);
      const b = cfg().brush;
      const fin = (v, d) => (v == null || !Number.isFinite(Number(v)) ? d : Number(v));
      if (!Number.isFinite(xMm) || !Number.isFinite(yMm)) return 0; // invalid stamps are ignored
      if (opts.value != null && !Number.isFinite(Number(opts.value))) return 0;
      const r = Math.max(1e-6, Number(opts.radiusMm) || b.radiusMm);
      const strength = clamp(fin(opts.strength, b.strength), 0, 1);
      const softness = clamp(fin(opts.softness, b.softness), 0, 1);
      const curve = FALLOFF[opts.falloff] || FALLOFF[b.falloff];
      const mode = opts.mode || b.mode;
      const value = opts.value == null ? 1 : Number(opts.value);
      const cell = this.cellSizeMm;
      const i0 = Math.max(0, Math.floor((xMm - r - this.x0) / cell));
      const i1 = Math.min(this.cols - 1, Math.ceil((xMm + r - this.x0) / cell));
      const j0 = Math.max(0, Math.floor((yMm - r - this.y0) / cell));
      const j1 = Math.min(this.rows - 1, Math.ceil((yMm + r - this.y0) / cell));
      const hard = 1 - softness; // normalized radius where the soft edge begins
      let touched = 0;
      const tc = Math.cos(value); const ts = Math.sin(value);
      for (let j = j0; j <= j1; j++) {
        const dy = this.y0 + j * cell - yMm;
        for (let i = i0; i <= i1; i++) {
          const dx = this.x0 + i * cell - xMm;
          const t = Math.sqrt(dx * dx + dy * dy) / r;
          if (t > 1) continue;
          // Falloff shapes the whole radius; the soft edge additionally feathers the outer band.
          let w = curve(t);
          if (softness > 0 && t > hard) { const e = (1 - t) / softness; w *= e * e * (3 - 2 * e); }
          w *= strength;
          if (w <= 0) continue;
          const k = j * this.cols + i;
          if (ch.type === 'angle') {
            if (mode === 'erase' || mode === 'subtract') {
              ch.a[k] *= 1 - w; ch.b[k] *= 1 - w;
            } else {
              // Blend vector toward target; vector length encodes confidence.
              ch.a[k] += (tc - ch.a[k]) * w;
              ch.b[k] += (ts - ch.b[k]) * w;
            }
          } else if (mode === 'add') ch.data[k] = clamp(ch.data[k] + value * w, ch.min, ch.max);
          else if (mode === 'subtract') ch.data[k] = clamp(ch.data[k] - value * w, ch.min, ch.max);
          else if (mode === 'set') ch.data[k] += (clamp(value, ch.min, ch.max) - ch.data[k]) * w;
          else if (mode === 'erase') ch.data[k] += (ch.def - ch.data[k]) * w;
          touched++;
        }
      }
      return touched;
    }

    /**
     * Stamp along a polyline of {x,y} (mm). Dabs are spaced at strokeSpacing * radius (never less than
     * a quarter cell). For angle channels, opts.followStroke=true paints the local stroke direction.
     * Strength is applied per dab, so overlapping dabs accumulate (like a real brush).
     */
    stroke(name, points, opts = {}) {
      if (!points || !points.length) return 0;
      const b = cfg().brush;
      const r = Number(opts.radiusMm) || b.radiusMm;
      const spacing = Math.max(this.cellSizeMm * 0.25, r * (opts.spacing == null ? b.strokeSpacing : opts.spacing));
      let dabs = 0;
      const dab = (x, y, ang) => {
        const o = opts.followStroke && ang != null ? { ...opts, value: ang } : opts;
        this.stamp(name, x, y, o); dabs++;
      };
      if (points.length === 1) { dab(points[0].x, points[0].y, null); return dabs; }
      let carry = 0;
      for (let s = 0; s < points.length - 1; s++) {
        const p = points[s]; const q = points[s + 1];
        const len = Math.hypot(q.x - p.x, q.y - p.y);
        if (len === 0) continue;
        const ang = Math.atan2(q.y - p.y, q.x - p.x);
        let d = s === 0 ? 0 : carry;
        for (; d <= len; d += spacing) dab(p.x + ((q.x - p.x) * d) / len, p.y + ((q.y - p.y) * d) / len, ang);
        carry = d - len;
      }
      return dabs;
    }

    /** Cheap exact snapshot for undo (typed-array copies). */
    snapshot() {
      const out = {};
      Object.keys(this.channels).forEach((n) => {
        const ch = this.channels[n];
        out[n] = ch.type === 'angle' ? { a: ch.a.slice(), b: ch.b.slice() } : { data: ch.data.slice() };
      });
      return { cols: this.cols, rows: this.rows, channels: out };
    }

    restore(snap) {
      if (!snap || snap.cols !== this.cols || snap.rows !== this.rows) throw new Error('FieldMap.restore: grid mismatch');
      Object.keys(snap.channels).forEach((n) => {
        const ch = this.channels[n]; const s = snap.channels[n];
        if (!ch) return;
        if (ch.type === 'angle') { ch.a.set(s.a); ch.b.set(s.b); } else ch.data.set(s.data);
      });
      return this;
    }

    /** Versioned, quantized, deterministic JSON-safe form for .vectura files. */
    serialize() {
      const out = {
        v: cfg().version, widthMm: this.widthMm, heightMm: this.heightMm, x0: this.x0, y0: this.y0,
        cellSizeMm: this.cellSizeMm, cols: this.cols, rows: this.rows, channels: {},
      };
      Object.keys(this.channels).sort().forEach((n) => {
        const ch = this.channels[n];
        if (ch.type === 'angle') {
          const bytes = new Uint8Array(ch.a.length * 2);
          for (let i = 0; i < ch.a.length; i++) {
            bytes[i * 2] = Math.round(clamp(ch.a[i], -1, 1) * 127) + 128;
            bytes[i * 2 + 1] = Math.round(clamp(ch.b[i], -1, 1) * 127) + 128;
          }
          out.channels[n] = { type: 'angle', data: b64encode(rleEncode(bytes)) };
        } else {
          const span = ch.max - ch.min || 1;
          const bytes = new Uint8Array(ch.data.length);
          for (let i = 0; i < bytes.length; i++) bytes[i] = Math.round(((ch.data[i] - ch.min) / span) * 255);
          out.channels[n] = { type: 'scalar', min: ch.min, max: ch.max, default: ch.def, data: b64encode(rleEncode(bytes)) };
        }
      });
      return out;
    }

    static deserialize(doc) {
      if (!doc || typeof doc !== 'object' || doc.v == null) throw new Error('FieldMap.deserialize: not a field document');
      if (doc.v > cfg().version) throw new Error(`FieldMap.deserialize: unsupported version ${doc.v}`);
      const fm = new FieldMap({ widthMm: doc.widthMm, heightMm: doc.heightMm, x0: doc.x0, y0: doc.y0, cellSizeMm: doc.cellSizeMm });
      if (fm.cols !== doc.cols || fm.rows !== doc.rows) throw new Error('FieldMap.deserialize: grid mismatch');
      const n = fm.cols * fm.rows;
      Object.keys(doc.channels || {}).forEach((name) => {
        const d = doc.channels[name];
        fm.addChannel(name, d);
        const ch = fm.channels[name];
        if (d.type === 'angle') {
          const bytes = rleDecode(b64decode(d.data), n * 2);
          for (let i = 0; i < n; i++) { ch.a[i] = (bytes[i * 2] - 128) / 127; ch.b[i] = (bytes[i * 2 + 1] - 128) / 127; }
        } else {
          const bytes = rleDecode(b64decode(d.data), n);
          const span = ch.max - ch.min;
          for (let i = 0; i < n; i++) ch.data[i] = ch.min + (bytes[i] / 255) * span;
        }
      });
      return fm;
    }
  }

  Vectura.FieldMap = FieldMap;
  if (typeof module !== 'undefined' && module.exports) module.exports = FieldMap;
}(typeof window !== 'undefined' ? window : globalThis));
