/**
 * InfluenceMaps — per-layer painted influence maps (density / angle / size) stored in the document.
 *
 * A layer owns at most one FieldMap whose versioned serialization lives in `layer.params.influenceMaps`
 * as `{ v: 1, field: <FieldMap.serialize()> }`. Because it is plain JSON inside params, the .vectura file,
 * layer duplication and the app-wide undo history carry it with no extra plumbing, and documents without
 * the key load exactly as before. Algorithms read it through the sampling API below; an absent map (or an
 * unpainted channel) means "no influence", so consumers must behave byte-identically in that case.
 *
 * Pure and DOM-free (needs Vectura.FieldMap). Coordinates are document millimetres.
 */
(function registerInfluenceMaps(root) {
  'use strict';

  const Vectura = (root.Vectura = root.Vectura || {});
  const KEY = 'influenceMaps';
  const VERSION = 1;

  const CHANNELS = Object.freeze({
    density: Object.freeze({ type: 'scalar', min: 0, max: 1, default: 0, label: 'Density' }),
    angle: Object.freeze({ type: 'angle', label: 'Angle' }),
    size: Object.freeze({ type: 'scalar', min: 0, max: 1, default: 0.5, label: 'Size' }),
  });
  const MODES = Object.freeze(['add', 'subtract', 'set', 'smooth']);

  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

  // Params of a layer, or a params bag itself.
  const paramsOf = (src) => {
    if (!src || typeof src !== 'object') return null;
    if (src[KEY] !== undefined) return src;
    if (src.params && typeof src.params === 'object') return src.params;
    return src;
  };

  // doc object -> live FieldMap. Keyed by the serialized document object so any params replacement
  // (undo, load, duplicate) naturally misses the cache and re-deserializes.
  const cache = new WeakMap();

  const fieldFromDoc = (doc) => {
    if (!doc || typeof doc !== 'object') return null;
    if (cache.has(doc)) return cache.get(doc);
    let field = null;
    try { field = Vectura.FieldMap.deserialize(doc); } catch (_err) { field = null; }
    cache.set(doc, field);
    return field;
  };

  /** The layer's live FieldMap, or null when it has none. */
  const getField = (src) => {
    const p = paramsOf(src);
    const entry = p && p[KEY];
    if (!entry || typeof entry !== 'object' || entry.v > VERSION) return null;
    return fieldFromDoc(entry.field);
  };

  const hasChannel = (src, channel) => {
    const f = getField(src);
    return !!(f && f.hasChannel(channel));
  };

  /** Create (or return) the layer's map covering widthMm x heightMm; it is NOT written until commit(). */
  const ensure = (layer, dims = {}) => {
    const existing = getField(layer);
    if (existing) return existing;
    const field = new Vectura.FieldMap({
      widthMm: dims.widthMm || 210, heightMm: dims.heightMm || 297, cellSizeMm: dims.cellSizeMm,
      channels: Object.keys(CHANNELS).reduce((acc, k) => { acc[k] = CHANNELS[k]; return acc; }, {}),
    });
    return field;
  };

  /** Write the field into the layer's params (serialized, versioned) and prime the cache. */
  const commit = (layer, field) => {
    const p = layer && layer.params;
    if (!p || !field) return null;
    const doc = field.serialize();
    p[KEY] = { v: VERSION, field: doc };
    cache.set(doc, field);
    return p[KEY];
  };

  /** Remove every map from the layer (back to a file without maps). */
  const remove = (layer) => {
    if (layer && layer.params) delete layer.params[KEY];
  };

  /** True when the channel exists and has any painted content (scalar != default, or angle strength > 0). */
  const isPainted = (src, channel) => {
    const f = getField(src);
    if (!f || !f.hasChannel(channel)) return false;
    const ch = f.channels[channel];
    if (ch.type === 'angle') {
      for (let i = 0; i < ch.a.length; i++) if (ch.a[i] !== 0 || ch.b[i] !== 0) return true;
      return false;
    }
    for (let i = 0; i < ch.data.length; i++) if (Math.abs(ch.data[i] - ch.def) > 1e-6) return true;
    return false;
  };

  /**
   * Public sampling API. Returns null when the layer has no such map; otherwise the bilinear value
   * (scalar in channel range, angle in radians).
   */
  const sample = (src, channel, x, y) => {
    const f = getField(src);
    if (!f || !f.hasChannel(channel)) return null;
    return f.sample(channel, x, y);
  };

  /** Angle confidence 0..1 (0 where never painted); null when the layer has no such map. */
  const strength = (src, channel, x, y) => {
    const f = getField(src);
    if (!f || !f.hasChannel(channel)) return null;
    return f.sampleStrength(channel, x, y);
  };

  /**
   * Consumer accessor for generators: `null` when the layer has no painted content in any channel it asked
   * for, so the "absent map" path stays a single falsy check. { density, angle } are booleans naming which
   * channels carry paint.
   */
  const forGenerator = (src) => {
    const f = getField(src);
    if (!f) return null;
    const density = f.hasChannel('density') && isPainted(src, 'density');
    const angle = f.hasChannel('angle') && isPainted(src, 'angle');
    const size = f.hasChannel('size') && isPainted(src, 'size');
    if (!density && !angle && !size) return null;
    return {
      density, angle, size,
      sampleDensity: (x, y) => f.sample('density', x, y),
      sampleAngle: (x, y) => f.sample('angle', x, y),
      angleStrength: (x, y) => f.sampleStrength('angle', x, y),
      sampleSize: (x, y) => f.sample('size', x, y),
    };
  };

  // ── Brush ──────────────────────────────────────────────────────────────────

  const FALLOFF = {
    smooth: (t) => { const u = 1 - t; return u * u * (3 - 2 * u); },
  };

  // Neighbour-average relaxation inside the brush: each node moves toward the mean of its 8 neighbours.
  const smoothStamp = (field, channel, x, y, brush) => {
    const ch = field.channels[channel];
    if (!ch) return 0;
    const r = Math.max(1e-6, brush.radiusMm);
    const soft = clamp(brush.softness == null ? 0.35 : brush.softness, 0, 1);
    const cell = field.cellSizeMm;
    const i0 = Math.max(0, Math.floor((x - r - field.x0) / cell));
    const i1 = Math.min(field.cols - 1, Math.ceil((x + r - field.x0) / cell));
    const j0 = Math.max(0, Math.floor((y - r - field.y0) / cell));
    const j1 = Math.min(field.rows - 1, Math.ceil((y + r - field.y0) / cell));
    const arrays = ch.type === 'angle' ? [ch.a, ch.b] : [ch.data];
    const updates = [];
    for (let j = j0; j <= j1; j++) {
      for (let i = i0; i <= i1; i++) {
        const t = Math.hypot(field.x0 + i * cell - x, field.y0 + j * cell - y) / r;
        if (t > 1) continue;
        let w = FALLOFF.smooth(t);
        if (soft > 0 && t > 1 - soft) { const e = (1 - t) / soft; w *= e * e * (3 - 2 * e); }
        w *= clamp(brush.strength == null ? 0.5 : brush.strength, 0, 1);
        if (w <= 0) continue;
        const k = j * field.cols + i;
        const vals = arrays.map((arr) => {
          let sum = 0; let n = 0;
          for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
            if (!di && !dj) continue;
            const idx = field.index(i + di, j + dj);
            if (idx >= 0) { sum += arr[idx]; n++; }
          }
          return n ? arr[k] + (sum / n - arr[k]) * w : arr[k];
        });
        updates.push([k, vals]);
      }
    }
    updates.forEach(([k, vals]) => vals.forEach((v, a) => { arrays[a][k] = v; }));
    return updates.length;
  };

  const walkDabs = (points, spacing, cb) => {
    if (!points.length) return;
    if (points.length === 1) { cb(points[0].x, points[0].y, null); return; }
    let carry = 0;
    for (let s = 0; s < points.length - 1; s++) {
      const p = points[s]; const q = points[s + 1];
      const len = Math.hypot(q.x - p.x, q.y - p.y);
      if (len === 0) continue;
      const ang = Math.atan2(q.y - p.y, q.x - p.x);
      let d = s === 0 ? 0 : carry;
      for (; d <= len; d += spacing) cb(p.x + ((q.x - p.x) * d) / len, p.y + ((q.y - p.y) * d) / len, ang);
      carry = d - len;
    }
  };

  /**
   * Paint a polyline of {x,y} (mm) into one channel.
   * brush: { radiusMm, strength 0..1, softness 0..1, mode 'add'|'subtract'|'set'|'smooth', value }
   * The angle channel paints the stroke direction (FieldMap followStroke). Add/subtract scalar dabs are
   * attenuated so a normal drag builds up gradually instead of saturating on the first pass.
   */
  const paint = (field, channel, points, brush = {}) => {
    if (!field || !field.hasChannel(channel) || !points || !points.length) return 0;
    const ch = field.channels[channel];
    const mode = MODES.includes(brush.mode) ? brush.mode : 'add';
    const radiusMm = Math.max(0.1, Number(brush.radiusMm) || 12);
    const strengthV = clamp(brush.strength == null ? 0.5 : Number(brush.strength), 0, 1);
    const softness = clamp(brush.softness == null ? 0.5 : Number(brush.softness), 0, 1);
    if (mode === 'smooth') {
      let n = 0;
      const spacing = Math.max(field.cellSizeMm * 0.5, radiusMm * 0.25);
      walkDabs(points, spacing, (x, y) => { n += smoothStamp(field, channel, x, y, { radiusMm, strength: strengthV, softness }); });
      return n;
    }
    const isAngle = ch.type === 'angle';
    const attenuate = !isAngle && (mode === 'add' || mode === 'subtract') ? 0.3 : 1;
    return field.stroke(channel, points, {
      radiusMm, softness, mode, falloff: 'smooth',
      strength: strengthV * attenuate,
      value: isAngle ? (Number(brush.angle) || 0) : (brush.value == null ? 1 : Number(brush.value)),
      followStroke: isAngle,
    });
  };

  /** Reset a channel to unpainted. */
  const clearChannel = (field, channel) => { if (field && field.hasChannel(channel)) field.clear(channel); };

  // Undo helpers for one brush stroke: the caller takes a snapshot before the stroke, restores it to cancel.
  const beginStroke = (field) => field.snapshot();
  const cancelStroke = (field, snap) => field.restore(snap);

  // Layer types whose generator reads painted maps (only these get the Paint influence panel).
  const CONSUMERS = Object.freeze(['flowfield']);
  const consumes = (layer) => !!layer && (CONSUMERS.includes(layer.type) || !!(layer.params && layer.params[KEY]));

  Vectura.InfluenceMaps = {
    KEY, VERSION, CHANNELS, MODES, CONSUMERS, consumes,
    getField, hasChannel, ensure, commit, remove, isPainted,
    sample, strength, forGenerator,
    paint, clearChannel, beginStroke, cancelStroke,
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = Vectura.InfluenceMaps;
}(typeof window !== 'undefined' ? window : globalThis));
