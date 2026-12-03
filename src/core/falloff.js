/*
 * Vectura Studio - Falloff core (Vectura.Falloff), layer-effects 1B.
 *
 * Pure, deterministic spatial weights in [0,1] (1 = full effect). One Falloff
 * is a plain object; several multiply (combine). Used by the Effects envelope,
 * and by wavetable's Edge / Vertical Noise Dampening (param keys edgeFade*,
 * verticalFade* are unchanged; see fromWavetableParams / toWavetableParams).
 *
 * Units: Falloff objects store UI percents (0-100). The low-level weight
 * functions (edgeWeight, verticalWeight, radialWeight, bandWeight) take
 * fractions (0-1) and a normalized position, so a caller in a hot loop can
 * precompute them (see axisFn).
 *
 * Dampened-zone convention (edges, vertical, band, noise): inside the zone the
 * weight is 1 - amount; across the feather it ramps linearly back to 1.
 * Invert: with attenuation a = (1 - w) / amount, inverted w' = 1 - amount * (1 - a)
 * (= 2 - amount - w), so the dampened zone becomes the full-effect zone.
 */
(() => {
  const Vectura = (window.Vectura = window.Vectura || {});

  const MODES = ['edges', 'vertical', 'radial', 'band', 'noise'];
  const SIDES = { edges: ['left', 'right', 'both'], vertical: ['top', 'bottom', 'both'] };
  const clamp01 = (v) => Math.max(0, Math.min(1, v));
  const pct = (v, dflt) => Math.min(100, Math.max(0, v ?? dflt));
  // percent (already clamped to 0-100) -> fraction; same operation order the
  // legacy wavetable code used, so results are bit-identical.
  const frac = (percent) => Math.min(1, percent / 100);

  const invertWeight = (w, amount) => (amount > 0 ? 1 - amount * (1 - (1 - w) / amount) : w);

  // Shared dampened-zone profile along one distance axis.
  // dist: distance from the dampened origin; zone: width of the full-dampen
  // zone; featherZone: width of the linear ramp back to 1.
  const zoneProfile = (dist, zone, featherZone, amount) => {
    if (dist <= zone) return Math.max(0, 1 - amount);
    if (featherZone <= 0) return 1;
    const fz = Math.max(0.0001, featherZone);
    if (dist > zone + fz) return 1;
    const eased = clamp01((dist - zone) / fz);
    return Math.max(0, (1 - amount) + eased * amount);
  };

  // side: 'start' | 'end' | 'both' along a normalized 0-1 axis.
  const axisWeight = (tNorm, side, o) => {
    const amount = clamp01(o.amount ?? 1);
    const threshold = clamp01(o.threshold ?? 0);
    const feather = clamp01(o.feather ?? 0);
    if (amount <= 0 || threshold <= 0) return 1;
    const t = clamp01(tNorm);
    let dist;
    let zone;
    if (side === 'start') {
      dist = t;
      zone = threshold;
    } else if (side === 'end') {
      dist = 1 - t;
      zone = threshold;
    } else {
      dist = Math.min(t, 1 - t);
      zone = threshold / 2;
    }
    const w = zoneProfile(dist, zone, feather / (side === 'both' ? 2 : 1), amount);
    return o.invert ? invertWeight(w, amount) : w;
  };

  const edgeWeight = (tNorm, o = {}) =>
    axisWeight(tNorm, o.side === 'left' ? 'start' : o.side === 'right' ? 'end' : 'both', o);
  const verticalWeight = (tNorm, o = {}) =>
    axisWeight(tNorm, o.side === 'top' ? 'start' : o.side === 'bottom' ? 'end' : 'both', o);

  // Full effect inside `from`, 1 - amount beyond `to`, linear (feather-eased) between.
  const radialWeight = (rNorm, o = {}) => {
    const amount = clamp01(o.amount ?? 1);
    if (amount <= 0) return 1;
    const from = Math.max(0, o.from ?? 0);
    const to = Math.max(from, o.to ?? 1);
    const feather = clamp01(o.feather ?? 0);
    const t = to - from <= 1e-6 ? (rNorm > from ? 1 : 0) : clamp01((rNorm - from) / (to - from));
    const smooth = t * t * (3 - 2 * t);
    const eased = t + (smooth - t) * feather;
    const w = 1 - amount * eased;
    return o.invert ? invertWeight(w, amount) : w;
  };

  // tNorm: 0-1 along the band axis; dampened around the center (0.5).
  const bandWeight = (tNorm, o = {}) => {
    const amount = clamp01(o.amount ?? 1);
    const threshold = clamp01(o.threshold ?? 0);
    const feather = clamp01(o.feather ?? 0);
    if (amount <= 0 || threshold <= 0) return 1;
    const dist = Math.abs(clamp01(tNorm) - 0.5) * 2;
    const w = zoneProfile(dist, threshold, feather, amount);
    return o.invert ? invertWeight(w, amount) : w;
  };

  // Deterministic seeded value noise in [-1, 1]; no external dependencies.
  const lattice = (ix, iy, seed) => {
    let h = Math.imul(ix | 0, 374761393) ^ Math.imul(iy | 0, 668265263) ^ Math.imul((seed | 0) + 1013, 2246822519);
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    h ^= h >>> 16;
    return ((h >>> 0) / 4294967295) * 2 - 1;
  };
  const valueNoise = (x, y, seed) => {
    const x0 = Math.floor(x);
    const y0 = Math.floor(y);
    const fx = x - x0;
    const fy = y - y0;
    const sx = fx * fx * (3 - 2 * fx);
    const sy = fy * fy * (3 - 2 * fy);
    const a = lattice(x0, y0, seed);
    const b = lattice(x0 + 1, y0, seed);
    const c = lattice(x0, y0 + 1, seed);
    const d = lattice(x0 + 1, y0 + 1, seed);
    return (a + (b - a) * sx) + ((c + (d - c) * sx) - (a + (b - a) * sx)) * sy;
  };

  // Where the noise value (0-1) is at or below `threshold`, the weight is 1 - amount.
  const noiseWeight = (pt, f = {}, ctx = {}) => {
    const amount = clamp01((f.amount ?? 100) / 100);
    const threshold = clamp01((f.threshold ?? 50) / 100);
    const feather = clamp01((f.feather ?? 0) / 100);
    if (amount <= 0 || threshold <= 0) return 1;
    const scale = f.scale ?? 0.02;
    const n = typeof ctx.noise === 'function'
      ? ctx.noise(pt.x * scale, pt.y * scale)
      : valueNoise(pt.x * scale, pt.y * scale, f.seed ?? 0);
    const v = clamp01((n + 1) / 2);
    // distance above the threshold, so v <= threshold is the dampened zone
    const w = zoneProfile(v - threshold <= 0 ? 0 : v - threshold, 0, feather, amount);
    return f.invert ? invertWeight(w, amount) : w;
  };

  // Rotation (degrees, clockwise on screen). Rotatable: every mode but radial, which is a circle about the
  // anchor (rotation-invariant). Frame modes (edges, vertical, band) work in a frame rotated about the bbox
  // centre; its axis-aligned box is the bbox's projection, so the ramp still spans the whole box at any
  // angle. Noise rotates its domain about the bbox centre. Rotation 0 (or absent) takes the old code path.
  const ROTATABLE = ['edges', 'vertical', 'band', 'noise'];
  const isRotatable = (mode) => ROTATABLE.includes(mode);
  const rotationOf = (f) => {
    const r = f && isRotatable(f.mode) ? Number(f.rotation) : 0;
    return Number.isFinite(r) && r % 360 !== 0 ? r : 0;
  };
  const toRad = (deg) => (deg * Math.PI) / 180;
  // The bbox's size in the rotated frame, and the point's frame-space position (pivot = bbox centre).
  const rotatedFrame = (bbox, deg) => {
    const a = toRad(deg);
    const co = Math.cos(a);
    const si = Math.sin(a);
    const cx = bbox.minX + bbox.w / 2;
    const cy = bbox.minY + bbox.h / 2;
    const w = Math.abs(bbox.w * co) + Math.abs(bbox.h * si);
    const h = Math.abs(bbox.w * si) + Math.abs(bbox.h * co);
    return { cx, cy, co, si, w, h, minX: cx - w / 2, minY: cy - h / 2 };
  };
  // inverse rotation of pt about the frame centre (world -> frame)
  const toFrame = (fr, pt) => {
    const dx = pt.x - fr.cx;
    const dy = pt.y - fr.cy;
    return { x: fr.cx + dx * fr.co + dy * fr.si, y: fr.cy - dx * fr.si + dy * fr.co };
  };

  const create = (mode, overrides = {}) => {
    const m = MODES.includes(mode) ? mode : 'edges';
    const o = overrides || {};
    const f = {
      mode: m,
      enabled: o.enabled !== false,
      amount: pct(o.amount, 100),
      threshold: pct(o.threshold, 50),
      feather: pct(o.feather, 0),
      invert: Boolean(o.invert),
    };
    if (SIDES[m]) f.side = SIDES[m].includes(o.side) ? o.side : 'both';
    if (m === 'radial') {
      f.from = pct(o.from, 0);
      f.to = Math.max(f.from, pct(o.to, 100));
    }
    if (m === 'band') f.axis = o.axis === 'y' ? 'y' : 'x';
    if (m === 'noise') {
      f.scale = Number.isFinite(o.scale) ? Math.max(0.0001, o.scale) : 0.02;
      f.seed = Number.isFinite(o.seed) ? Math.floor(o.seed) : 0;
    }
    if (isRotatable(m) && Number.isFinite(o.rotation) && o.rotation % 360 !== 0) f.rotation = o.rotation;
    if (o.id != null) f.id = o.id;
    return f;
  };

  const optsOf = (f) => ({
    side: f.side,
    amount: frac(f.amount),
    threshold: frac(f.threshold),
    feather: frac(f.feather),
    invert: f.invert,
  });

  const resolveCtx = (ctx = {}) => {
    const bbox = ctx.bbox || { minX: 0, minY: 0, w: 1, h: 1 };
    const anchor = ctx.anchor || { x: bbox.minX + bbox.w / 2, y: bbox.minY + bbox.h / 2 };
    return { bbox, anchor, R: ctx.R > 0 ? ctx.R : 1, noise: ctx.noise };
  };

  const weight = (f, pt, ctx) => {
    if (!f || f.enabled === false) return 1;
    const c = resolveCtx(ctx);
    const rot = rotationOf(f);
    switch (f.mode) {
      case 'edges':
      case 'vertical': {
        if (rot) {
          const fr = rotatedFrame(c.bbox, rot);
          const q = toFrame(fr, pt);
          return f.mode === 'edges'
            ? edgeWeight((q.x - fr.minX) / Math.max(1e-6, fr.w), optsOf(f))
            : verticalWeight((q.y - fr.minY) / Math.max(1e-6, fr.h), optsOf(f));
        }
        return f.mode === 'edges'
          ? edgeWeight((pt.x - c.bbox.minX) / Math.max(1e-6, c.bbox.w), optsOf(f))
          : verticalWeight((pt.y - c.bbox.minY) / Math.max(1e-6, c.bbox.h), optsOf(f));
      }
      case 'radial': {
        const r = Math.hypot(pt.x - c.anchor.x, pt.y - c.anchor.y) / c.R;
        return radialWeight(r, { ...optsOf(f), from: f.from / 100, to: f.to / 100 });
      }
      case 'band': {
        let q = pt;
        let bb = c.bbox;
        if (rot) {
          const fr = rotatedFrame(c.bbox, rot);
          q = toFrame(fr, pt);
          bb = { minX: fr.minX, minY: fr.minY, w: fr.w, h: fr.h };
        }
        const t = f.axis === 'y'
          ? (q.y - bb.minY) / Math.max(1e-6, bb.h)
          : (q.x - bb.minX) / Math.max(1e-6, bb.w);
        return bandWeight(t, optsOf(f));
      }
      case 'noise':
        return noiseWeight(rot ? toFrame(rotatedFrame(c.bbox, rot), pt) : pt, f, c);
      default:
        return 1;
    }
  };

  const combine = (list, pt, ctx) => {
    if (!Array.isArray(list) || !list.length) return 1;
    let w = 1;
    for (let i = 0; i < list.length; i++) {
      if (list[i]) w *= weight(list[i], pt, ctx);
    }
    return w;
  };

  // Precompiled weight for a normalized axis position (hot loops). Only the
  // edges and vertical modes have a normalized-axis form; others return null.
  const axisFn = (f) => {
    if (!f || f.enabled === false) return null;
    if (f.mode !== 'edges' && f.mode !== 'vertical') return null;
    const o = optsOf(f);
    return f.mode === 'edges' ? (t) => edgeWeight(t, o) : (t) => verticalWeight(t, o);
  };

  const EDGE_SIDES = ['none', 'left', 'right', 'both'];
  const VERT_SIDES = ['none', 'top', 'bottom', 'both'];

  // edgeFade* / verticalFade* (saved wavetable params) -> Falloff objects.
  // Mode 'none' gives null. Unknown modes fall back to 'both' (legacy behavior).
  const fromWavetableParams = (p = {}) => {
    const edgeMode = EDGE_SIDES.includes(p.edgeFadeMode) ? p.edgeFadeMode : 'both';
    const vertMode = VERT_SIDES.includes(p.verticalFadeMode) ? p.verticalFadeMode : 'both';
    return {
      edges: edgeMode === 'none' ? null : create('edges', {
        side: edgeMode,
        amount: pct(p.edgeFade, 0),
        threshold: pct(p.edgeFadeThreshold, 0),
        feather: pct(p.edgeFadeFeather, 0),
      }),
      vertical: vertMode === 'none' ? null : create('vertical', {
        side: vertMode,
        amount: pct(p.verticalFade, 0),
        threshold: pct(p.verticalFadeThreshold, 0),
        feather: pct(p.verticalFadeFeather, 0),
      }),
    };
  };

  // Falloff objects ({edges, vertical} or an array) -> the saved wavetable keys.
  const toWavetableParams = (falloffs) => {
    let edges = null;
    let vertical = null;
    if (Array.isArray(falloffs)) {
      edges = falloffs.find((f) => f && f.mode === 'edges') || null;
      vertical = falloffs.find((f) => f && f.mode === 'vertical') || null;
    } else if (falloffs) {
      edges = falloffs.edges || null;
      vertical = falloffs.vertical || null;
    }
    return {
      edgeFade: edges ? edges.amount : 0,
      edgeFadeThreshold: edges ? edges.threshold : 0,
      edgeFadeFeather: edges ? edges.feather : 0,
      edgeFadeMode: edges ? edges.side : 'none',
      verticalFade: vertical ? vertical.amount : 0,
      verticalFadeThreshold: vertical ? vertical.threshold : 0,
      verticalFadeFeather: vertical ? vertical.feather : 0,
      verticalFadeMode: vertical ? vertical.side : 'none',
    };
  };

  Vectura.Falloff = Object.assign(Vectura.Falloff || {}, {
    MODES,
    create,
    weight,
    combine,
    axisFn,
    edgeWeight,
    verticalWeight,
    radialWeight,
    bandWeight,
    noiseWeight,
    ROTATABLE,
    isRotatable,
    rotationOf,
    rotatedFrame,
    toFrame,
    fromWavetableParams,
    toWavetableParams,
  });
})();
