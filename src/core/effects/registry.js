/*
 * Vectura Studio - Effects registry (Vectura.Effects).
 *
 * Layer Effects are post-generation, per-owner (layer or group) geometry
 * operations. This module owns the registry contract, the pure `applyList`
 * pipeline, normalization/clamping, cloning and summaries. Kernels register
 * from effects/basic.js, effects/mirror.js and effects/noise-displace.js.
 *
 * Everything here is pure and deterministic: no Math.random, no mutation of
 * input paths. Every random draw is seeded from `effect.seed`.
 */
(() => {
  const Vectura = (window.Vectura = window.Vectura || {});
  const CFG = () => Vectura.EFFECTS_CONFIG || {};

  const defs = new Map();
  let idCounter = 0;

  const deepClone = (v) => (v === undefined ? undefined : JSON.parse(JSON.stringify(v)));
  const isObj = (v) => v && typeof v === 'object' && !Array.isArray(v);
  const num = (v, fallback) => (Number.isFinite(Number(v)) && v !== null && v !== '' ? Number(v) : fallback);
  const clampNum = (v, min, max) => {
    let out = v;
    if (Number.isFinite(min)) out = Math.max(min, out);
    if (Number.isFinite(max)) out = Math.min(max, out);
    return out;
  };

  // ------------------------------------------------------- adaptive sampling
  // A displacing effect resamples only as finely as its own spatial frequency
  // demands. `stepHint(params, ctx)` returns a step in mm, or Infinity when the
  // effect cannot bend a straight segment (zero amplitude / angle). Kernels
  // declare their own hint; the Noise displace hint lives here because that
  // kernel's file belongs to the Noise Rack owner.
  const ADAPT = () => CFG().adaptive || {};
  const noiseHint = (p) => {
    const NR = Vectura.NoiseRack;
    const a = ADAPT();
    const layers = (Array.isArray(p && p.noises) ? p.noises : []).filter((nl) => nl && nl.enabled !== false && Math.abs(nl.amplitude ?? 1) > 1e-6);
    if (!layers.length) return Infinity;
    let cell = Infinity;
    layers.forEach((nl) => {
      const zoom = NR && NR.resolveEffectiveZoom ? NR.resolveEffectiveZoom(nl, nl.zoom ?? 1) : Math.max(1e-4, nl.zoom ?? 1);
      const freq = Math.max(0.05, nl.freq ?? 1);
      const lac = Math.max(1.05, nl.lacunarity ?? 2);
      const oct = Math.max(1, Math.floor(nl.octaves ?? 1));
      const f = zoom * freq * (oct > 1 ? Math.pow(lac, oct - 1) : 1);
      cell = Math.min(cell, 1 / Math.max(1e-6, f));
    });
    return cell / (a.noiseSamplesPerCell || 6);
  };
  const STEP_HINTS = { noise: noiseHint };

  const register = (type, def) => {
    if (!type || !def) return null;
    const entry = {
      type,
      label: def.label || type,
      category: def.category || 'distort',
      menuGroup: def.menuGroup || 'Distort',
      subtypes: def.subtypes || null,
      defaults: typeof def.defaults === 'function' ? def.defaults : () => ({}),
      schema: Array.isArray(def.schema) ? def.schema : [],
      envelope: { strength: false, falloff: false, seed: false, ...(def.envelope || {}) },
      pointwise: Boolean(def.pointwise),
      needsResample: Boolean(def.needsResample),
      keepMeta: Boolean(def.keepMeta),
      rough: Boolean(def.rough),
      stepHint: typeof def.stepHint === 'function' ? def.stepHint : (STEP_HINTS[type] || null),
      resampleAxis: typeof def.resampleAxis === 'function' ? def.resampleAxis : null,
      apply: def.apply,
      summary: typeof def.summary === 'function' ? def.summary : () => '',
      scaleParams: typeof def.scaleParams === 'function' ? def.scaleParams : null,
      guides: typeof def.guides === 'function' ? def.guides : () => [],
    };
    defs.set(type, entry);
    return entry;
  };
  const get = (type) => defs.get(type) || null;
  const types = () => Array.from(defs.keys());

  const newId = (prefix = 'fx') => {
    idCounter += 1;
    const rand = Math.floor(Math.random() * 0x7fffffff).toString(36).padStart(6, '0').slice(-6);
    return `${prefix}_${rand}${idCounter.toString(36)}`;
  };

  const defaultEnvelope = () => ({ strength: 100, falloffs: [] });

  const create = (type, opts = {}) => {
    const def = get(type);
    if (!def) return null;
    const params = { ...def.defaults(opts.subtype), ...(opts.params ? deepClone(opts.params) : {}) };
    const effect = {
      id: newId('fx'),
      type,
      enabled: true,
      locked: false,
      envelope: defaultEnvelope(),
      params,
    };
    if (def.envelope.seed) effect.seed = 0;
    return effect;
  };

  const clampParams = (def, params) => {
    const out = { ...params };
    def.schema.forEach((c) => {
      if (!c || !c.key || !(c.key in out)) return;
      if (c.type === 'range' || c.type === 'angle') {
        out[c.key] = clampNum(num(out[c.key], c.min ?? 0), c.min, c.max);
      } else if (c.type === 'seg' && Array.isArray(c.options)) {
        const ok = c.options.map((o) => (isObj(o) ? o.value ?? o.id : o));
        if (!ok.includes(out[c.key])) out[c.key] = def.defaults()[c.key];
      } else if (c.type === 'checkbox') {
        out[c.key] = Boolean(out[c.key]);
      }
    });
    return out;
  };

  const normalize = (effect) => {
    if (!isObj(effect)) return null;
    const def = get(effect.type);
    if (!def) return { ...deepClone(effect), unknown: true };
    const src = deepClone(effect);
    const env = isObj(src.envelope) ? src.envelope : {};
    const out = {
      id: typeof src.id === 'string' && src.id ? src.id : newId('fx'),
      type: src.type,
      enabled: src.enabled !== false,
      locked: Boolean(src.locked),
      envelope: {
        strength: clampNum(num(env.strength, 100), 0, 100),
        falloffs: Array.isArray(env.falloffs) ? env.falloffs.filter(isObj) : [],
      },
      params: clampParams(def, { ...def.defaults(), ...(isObj(src.params) ? src.params : {}) }),
    };
    if (def.envelope.seed) out.seed = Math.max(0, Math.floor(num(src.seed, 0)));
    // Mirror keeps its own axis list; defaults() would otherwise append a fresh axis.
    if (isObj(src.params) && Array.isArray(src.params.mirrors)) out.params.mirrors = src.params.mirrors;
    if (isObj(src.params) && Array.isArray(src.params.noises)) out.params.noises = src.params.noises;
    return out;
  };
  // A Mirror effect holds exactly one mirror. Split one that carries several axes into consecutive
  // one-axis Mirror effects, in axis order (the kernels run as a reduce over the axes, so the geometry
  // is the same). The first piece keeps the effect's id; the others get fresh ids. Effect-level fields
  // are copied. Effect disabled OR axis disabled gives a disabled piece; effect locked OR axis locked
  // gives a locked one. Empty or single-axis effects come back as they are, so this is idempotent.
  const splitMirrorEffect = (effect) => {
    const axes = effect && effect.type === 'mirror' && isObj(effect.params) && Array.isArray(effect.params.mirrors)
      ? effect.params.mirrors : null;
    if (!axes || axes.length <= 1) return [effect];
    return axes.map((axis, i) => {
      const piece = deepClone(effect);
      const a = deepClone(axis);
      if (i > 0) {
        piece.id = newId('fx');
        if (piece.envelope && Array.isArray(piece.envelope.falloffs)) {
          piece.envelope.falloffs.forEach((f) => { if (f) f.id = newId('fo'); });
        }
      }
      piece.enabled = effect.enabled !== false && a.enabled !== false;
      piece.locked = Boolean(effect.locked) || Boolean(a.locked);
      a.enabled = true;
      a.locked = false;
      piece.params.mirrors = [a];
      return piece;
    });
  };
  const splitMirrorEffects = (list) => {
    if (!Array.isArray(list)) return [];
    const out = [];
    list.forEach((e) => splitMirrorEffect(e).forEach((x) => out.push(x)));
    return out;
  };

  const normalizeList = (list) => (Array.isArray(list) ? splitMirrorEffects(list.map(normalize).filter(Boolean)) : []);

  const clone = (effects, { newIds = true } = {}) =>
    (Array.isArray(effects) ? effects : []).map((e) => {
      const c = deepClone(e);
      if (newIds) {
        c.id = newId('fx');
        if (c.envelope && Array.isArray(c.envelope.falloffs)) {
          c.envelope.falloffs.forEach((f) => { if (f) f.id = newId('fo'); });
        }
      }
      return c;
    });

  // Deep equality that ignores generated `id` and `color` keys (mirror axes
  // draw those from a counter, so two fresh defaults never share them).
  const sameIgnoringIds = (a, b) => {
    if (a === b) return true;
    if (Array.isArray(a) && Array.isArray(b)) {
      return a.length === b.length && a.every((v, i) => sameIgnoringIds(v, b[i]));
    }
    if (isObj(a) && isObj(b)) {
      const keys = new Set([...Object.keys(a), ...Object.keys(b)].filter((k) => k !== 'id' && k !== 'color'));
      for (const k of keys) if (!sameIgnoringIds(a[k], b[k])) return false;
      return true;
    }
    return false;
  };

  const isDefault = (effect) => {
    const def = effect && get(effect.type);
    if (!def) return false;
    const candidates = def.subtypes ? def.subtypes.map((s) => def.defaults(s.id)) : [def.defaults()];
    return candidates.some((d) => sameIgnoringIds(effect.params, d));
  };

  const fmt = (n) => `${Math.round(Number(n) * 100) / 100}`;
  const summary = (effect) => {
    const def = effect && get(effect.type);
    if (!def) return effect && effect.type ? `${effect.type} (unavailable)` : '';
    const detail = def.summary(effect.params || {}, effect);
    return detail ? `${def.label} · ${detail}` : def.label;
  };

  const scaleEffect = (effect, s) => {
    const def = effect && get(effect.type);
    const out = deepClone(effect);
    if (!def || !Number.isFinite(s) || s <= 0) return out;
    if (def.scaleParams) {
      out.params = def.scaleParams(out.params, s);
    } else {
      def.schema.forEach((c) => {
        if (!c.scale || !(c.key in out.params)) return;
        out.params[c.key] = c.scale === 'mm' ? out.params[c.key] * s : out.params[c.key] / s;
      });
    }
    return normalize(out);
  };

  // ---------------------------------------------------------------- geometry
  const flattenKeys = ['kind', 'anchors', 'shape', 'straight', 'baked', 'originalAnchors', 'cx', 'cy', 'r', 'rx', 'ry', 'rotation'];
  const circlePoints = (meta, step) => {
    const rx = Math.abs(num(meta.rx, num(meta.r, 0)));
    const ry = Math.abs(num(meta.ry, num(meta.r, rx)));
    const circ = Math.PI * 2 * Math.max(rx, ry);
    const n = Math.max(48, Math.min(720, Math.ceil(circ / Math.max(0.1, step * 2))));
    const rot = num(meta.rotation, 0);
    const cr = Math.cos(rot);
    const sr = Math.sin(rot);
    const pts = [];
    for (let i = 0; i <= n; i += 1) {
      const a = (i / n) * Math.PI * 2;
      const lx = Math.cos(a) * rx;
      const ly = Math.sin(a) * ry;
      pts.push({ x: num(meta.cx, 0) + lx * cr - ly * sr, y: num(meta.cy, 0) + lx * sr + ly * cr });
    }
    return pts;
  };

  // D18: point-wise kernels work on plain polylines. Bezier anchors, circle
  // primitives and the `straight`/`baked` markers are flattened away.
  const flattenPaths = (paths, step) => {
    const out = [];
    (paths || []).forEach((path) => {
      if (!Array.isArray(path)) return;
      const meta = path.meta;
      let pts = path;
      if (meta && meta.kind === 'circle' && path.length < 3) pts = circlePoints(meta, step);
      if (pts.length < 2) return;
      const next = pts.map((p) => (p.c ? { x: p.x, y: p.y, c: 1 } : { x: p.x, y: p.y }));
      if (meta) {
        const m = {};
        Object.keys(meta).forEach((k) => { if (!flattenKeys.includes(k)) m[k] = meta[k]; });
        if (Object.keys(m).length) next.meta = m;
      }
      out.push(next);
    });
    return out;
  };

  // Subdivide long segments to `stepMm`. `opts.axis` ('x'|'y') measures segment
  // length along that axis only (an axis-aligned ripple does not bend a segment
  // that runs along the other axis); `opts.weight(pt)` skips segments that lie
  // wholly outside the effect's falloff (weight 0).
  const keep = (pt) => (pt.c ? { x: pt.x, y: pt.y, c: 1 } : { x: pt.x, y: pt.y });
  const resamplePaths = (paths, stepMm, opts = {}) => {
    const cfg = CFG();
    let step = Math.max(0.05, stepMm || cfg.resampleMm || 0.5);
    const axis = opts.axis;
    const weight = typeof opts.weight === 'function' ? opts.weight : null;
    const seglen = (a, b) => (axis === 'x' ? Math.abs(b.x - a.x) : axis === 'y' ? Math.abs(b.y - a.y) : Math.hypot(b.x - a.x, b.y - a.y));
    let total = 0;
    paths.forEach((p) => {
      for (let i = 1; i < p.length; i += 1) total += seglen(p[i - 1], p[i]);
    });
    const budget = Math.min(cfg.maxTotalPoints || 1500000, opts.budget || Infinity);
    if (total / step > budget) step = total / budget;
    const perPath = cfg.maxPointsPerPath || 20000;
    return paths.map((p) => {
      let len = 0;
      for (let i = 1; i < p.length; i += 1) len += seglen(p[i - 1], p[i]);
      const s = len / step > perPath ? len / perPath : step;
      const out = [keep(p[0])];
      for (let i = 1; i < p.length; i += 1) {
        const a = p[i - 1];
        const b = p[i];
        const d = seglen(a, b);
        let n = Math.max(1, Math.ceil(d / s - 0.25));
        if (n > 1 && weight) {
          const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
          if (weight(a) <= 0 && weight(b) <= 0 && weight(mid) <= 0) n = 1;
        }
        for (let k = 1; k < n; k += 1) {
          const t = k / n;
          out.push({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
        }
        out.push(keep(b));
      }
      if (p.meta) out.meta = p.meta;
      return out;
    });
  };

  // Flag the source geometry's genuine corners (`c`) before anything displaces it, so
  // the bezier pass can keep them sharp. A sampled curve's own turning is not a corner:
  // only the *input* vertices are judged, and the flag rides along each effect.
  const markCorners = (paths) => {
    const min = (((ADAPT().cornerMinDeg) ?? 40) * Math.PI) / 180;
    const cosMin = Math.cos(min);
    paths.forEach((p) => {
      const n = p.length;
      if (n < 3) return;
      const closed = Math.hypot(p[0].x - p[n - 1].x, p[0].y - p[n - 1].y) < 1e-6;
      const test = (a, b, c) => {
        const ux = b.x - a.x; const uy = b.y - a.y; const vx = c.x - b.x; const vy = c.y - b.y;
        const lu = Math.hypot(ux, uy); const lv = Math.hypot(vx, vy);
        if (lu < 1e-12 || lv < 1e-12) return false;
        return (ux * vx + uy * vy) / (lu * lv) < cosMin;
      };
      for (let i = 1; i < n - 1; i += 1) if (test(p[i - 1], p[i], p[i + 1])) p[i].c = 1;
      if (closed && n > 3 && test(p[n - 2], p[0], p[1])) { p[0].c = 1; p[n - 1].c = 1; }
    });
    return paths;
  };

  // Drop vertices that sit within `tol` mm of the chord between their kept
  // neighbours (greedy strip, O(n)). Endpoints always survive, so open ends and
  // closed seams stay put. Anchored/straight paths are returned untouched.
  const simplifyPolyline = (p, tol) => {
    const n = p.length;
    if (n < 3) return p;
    const out = [p[0]];
    let a = 0;
    const maxRun = 96;
    while (a < n - 1) {
      let best = a + 1;
      const ax = p[a].x;
      const ay = p[a].y;
      for (let j = a + 2; j < n && j - a <= maxRun; j += 1) {
        const dx = p[j].x - ax;
        const dy = p[j].y - ay;
        const l2 = dx * dx + dy * dy;
        let ok = true;
        for (let k = a + 1; k < j; k += 1) {
          const px = p[k].x - ax;
          const py = p[k].y - ay;
          let t = l2 > 1e-18 ? (px * dx + py * dy) / l2 : 0;
          t = t < 0 ? 0 : t > 1 ? 1 : t;
          const ex = px - t * dx;
          const ey = py - t * dy;
          if (ex * ex + ey * ey > tol * tol) { ok = false; break; }
        }
        if (!ok) break;
        best = j;
      }
      out.push(p[best]);
      a = best;
    }
    if (p.meta) out.meta = p.meta;
    return out;
  };
  const simplifyPaths = (paths, tol) =>
    paths.map((p) => {
      const m = p.meta;
      if (m && (Array.isArray(m.anchors) || m.straight || m.baked || m.kind === 'circle')) return p;
      return simplifyPolyline(p, tol);
    });

  // Compact bezier anchors for a sampled polyline. Tangents come from the
  // samples (Catmull-Rom); a greedy pass then merges runs of samples into single
  // cubics (least-squares handle lengths, as in Schneider's fit but with the
  // tangents fixed, so it is O(n) with no Newton iteration) while every sample
  // stays within `tol` mm. Genuine corners of the source geometry (an isolated
  // sharp turn, unlike the steady turning of a sampled curve) stay sharp anchors.
  // The point array is unchanged; anchors ride on meta exactly where
  // GeometryUtils.applyCurveFit puts them, so the engine's own fit skips them.
  const anchorPaths = (paths, tol) => {
    const a = ADAPT();
    const maxRun = a.fitMaxRun || 28;
    return paths.map((p) => {
      const m = p.meta;
      if (p.length < 3 || (m && (Array.isArray(m.anchors) || m.straight || m.baked || m.kind === 'circle'))) return p;
      const closed = Math.hypot(p[0].x - p[p.length - 1].x, p[0].y - p[p.length - 1].y) < 1e-6;
      const n = closed ? p.length - 1 : p.length;
      if (n < 3) return p;
      // Coordinates with one wrap-around guard cell each side, so index i+-1 never branches.
      const X = new Float64Array(n + 2); const Y = new Float64Array(n + 2);
      for (let i = 0; i < n; i += 1) { X[i + 1] = p[i].x; Y[i + 1] = p[i].y; }
      if (closed) { X[0] = X[n]; Y[0] = Y[n]; X[n + 1] = X[1]; Y[n + 1] = Y[1]; }
      else { X[0] = X[1]; Y[0] = Y[1]; X[n + 1] = X[n]; Y[n + 1] = Y[n]; }
      // Sample i (0-based, 0..n for closed paths revisiting 0) lives at cell idx(i).
      const idx = (i) => (closed && i >= n ? i - n : i) + 1;
      const corner = new Uint8Array(n);
      for (let i = 0; i < n; i += 1) corner[i] = (!closed && (i === 0 || i === n - 1)) || p[i].c ? 1 : 0;
      const tx = new Float64Array(n); const ty = new Float64Array(n);
      for (let i = 0; i < n; i += 1) {
        const x = X[i + 2] - X[i]; const y = Y[i + 2] - Y[i];
        const l = Math.hypot(x, y) || 1;
        tx[i] = x / l; ty[i] = y / l;
      }
      const last = closed ? n : n - 1;
      const anchors = [];
      const mk = (i) => ({ x: X[idx(i)], y: Y[idx(i)], in: null, out: null, corner: corner[i % n] === 1 });
      let cur = mk(0);
      anchors.push(cur);
      const t1 = [0, 0]; const t2 = [0, 0];
      const chordDir = (v, i, j) => {
        const dx = X[idx(j)] - X[idx(i)]; const dy = Y[idx(j)] - Y[idx(i)]; const l = Math.hypot(dx, dy) || 1;
        v[0] = dx / l; v[1] = dy / l;
      };
      let i = 0;
      while (i < last) {
        let best = i + 1;
        let bestFit = null;
        if (corner[i % n]) chordDir(t1, i, i + 1); else { t1[0] = tx[i % n]; t1[1] = ty[i % n]; }
        for (let j = i + 1; j <= last && j - i <= maxRun; j += 1) {
          if (corner[j % n]) chordDir(t2, j - 1, j); else { t2[0] = tx[j % n]; t2[1] = ty[j % n]; }
          const fit = fitSegment(X, Y, idx, i, j, t1, t2, tol);
          if (!fit) { if (j > i + 1) break; } else { best = j; bestFit = fit; }
          if (corner[j % n] && j < last) break; // never merge across a corner
        }
        if (!bestFit) {
          if (corner[best % n]) chordDir(t2, best - 1, best); else { t2[0] = tx[best % n]; t2[1] = ty[best % n]; }
          bestFit = fitSegment(X, Y, idx, i, best, t1, t2, Infinity);
        }
        cur.out = bestFit.c1;
        const wrap = best === last && closed;
        const next = wrap ? anchors[0] : mk(best);
        next.in = bestFit.c2;
        if (!wrap) anchors.push(next);
        cur = next;
        i = best;
      }
      const out = p.slice();
      out.meta = { ...(m || {}), anchors, closed, forceCurves: true };
      return out;
    });
  };

  // Fit one cubic to samples i..j with fixed end tangents (t1 leaving i, t2
  // arriving at j). Returns {c1, c2} when every interior sample is within tol.
  const fitSegment = (X, Y, idx, i, j, t1, t2, tol) => {
    const i0 = idx(i); const i3 = idx(j);
    const p0x = X[i0]; const p0y = Y[i0]; const p3x = X[i3]; const p3y = Y[i3];
    const chord = Math.hypot(p3x - p0x, p3y - p0y);
    if (j === i + 1) {
      const h = chord / 3;
      return { c1: { x: p0x + t1[0] * h, y: p0y + t1[1] * h }, c2: { x: p3x - t2[0] * h, y: p3y - t2[1] * h } };
    }
    const k = j - i;
    const u = new Float64Array(k + 1);
    for (let q = 1; q <= k; q += 1) {
      const A = idx(i + q - 1); const B = idx(i + q);
      u[q] = u[q - 1] + Math.hypot(X[B] - X[A], Y[B] - Y[A]);
    }
    const total = u[k] || 1;
    let c00 = 0; let c01 = 0; let c11 = 0; let x0 = 0; let x1 = 0;
    for (let q = 1; q < k; q += 1) {
      const t = u[q] / total; const s = 1 - t;
      const b1 = 3 * s * s * t; const b2 = 3 * s * t * t;
      const b0 = s * s * s; const b3 = t * t * t;
      const a1x = t1[0] * b1; const a1y = t1[1] * b1;
      const a2x = -t2[0] * b2; const a2y = -t2[1] * b2;
      c00 += a1x * a1x + a1y * a1y;
      c01 += a1x * a2x + a1y * a2y;
      c11 += a2x * a2x + a2y * a2y;
      const w = idx(i + q);
      const rx = X[w] - (p0x * (b0 + b1) + p3x * (b2 + b3));
      const ry = Y[w] - (p0y * (b0 + b1) + p3y * (b2 + b3));
      x0 += a1x * rx + a1y * ry;
      x1 += a2x * rx + a2y * ry;
    }
    const det = c00 * c11 - c01 * c01;
    let al = chord / 3; let ar = chord / 3;
    if (Math.abs(det) > 1e-12) {
      const l = (x0 * c11 - x1 * c01) / det;
      const r = (c00 * x1 - c01 * x0) / det;
      const hMax = chord * (ADAPT().fitMaxHandle || 1);
      if (l > chord * 1e-3 && r > chord * 1e-3 && l < hMax && r < hMax) { al = l; ar = r; }
    }
    const c1x = p0x + t1[0] * al; const c1y = p0y + t1[1] * al;
    const c2x = p3x - t2[0] * ar; const c2y = p3y - t2[1] * ar;
    if (tol !== Infinity) {
      const tol2 = tol * tol;
      for (let q = 1; q < k; q += 1) {
        const t = u[q] / total; const s = 1 - t;
        const b0 = s * s * s; const b1 = 3 * s * s * t; const b2 = 3 * s * t * t; const b3 = t * t * t;
        const w = idx(i + q);
        const ex = b0 * p0x + b1 * c1x + b2 * c2x + b3 * p3x - X[w];
        const ey = b0 * p0y + b1 * c1y + b2 * c2y + b3 * p3y - Y[w];
        if (ex * ex + ey * ey > tol2) return null;
      }
    }
    return { c1: { x: c1x, y: c1y }, c2: { x: c2x, y: c2y } };
  };

  const strideThin = (paths, maxPts) => {
    let total = 0;
    paths.forEach((p) => { total += p.length; });
    if (total <= maxPts) return paths.map((p) => p.map((pt) => ({ x: pt.x, y: pt.y })));
    const k = Math.ceil(total / maxPts);
    return paths.map((p) => {
      const out = [];
      for (let i = 0; i < p.length; i += k) out.push({ x: p[i].x, y: p[i].y });
      const last = p[p.length - 1];
      if (out[out.length - 1] !== last) out.push({ x: last.x, y: last.y });
      return out;
    });
  };

  // Preview-only thinning: coarse simplify, then a stride when still over budget. Closed paths
  // keep their end vertices; meta rides along.
  const thinForPreview = (paths, adapt) => {
    const budget = adapt.previewOutputPoints || 30000;
    const total = (list) => list.reduce((n, p) => n + (Array.isArray(p) ? p.length : 0), 0);
    let count = total(paths);
    if (count <= budget) return paths;
    let out = simplifyPaths(paths, adapt.previewSimplifyTolMm || 0.12);
    count = total(out);
    if (count <= budget * 1.25) return out;
    const k = Math.ceil(count / budget);
    out = out.map((p) => {
      if (!Array.isArray(p) || p.length < 8) return p;
      const thin = [];
      for (let i = 0; i < p.length; i += k) thin.push(p[i]);
      if (thin[thin.length - 1] !== p[p.length - 1]) thin.push(p[p.length - 1]);
      if (p.meta) thin.meta = p.meta;
      return thin;
    });
    return out;
  };

  const sameShape = (a, b) =>
    a.length === b.length && a.every((p, i) => Array.isArray(p) && Array.isArray(b[i]) && p.length === b[i].length);

  const applyEnvelope = (input, output, effect, ctx) => {
    const strength = clampNum(num(effect.envelope && effect.envelope.strength, 100), 0, 100) / 100;
    const falloffs = (effect.envelope && effect.envelope.falloffs) || [];
    const activeFalloffs = falloffs.filter((f) => f && f.enabled !== false);
    if (strength >= 1 && !activeFalloffs.length) return output;
    if (!sameShape(input, output)) return output;
    const F = Vectura.Falloff;
    return output.map((path, pi) => {
      const src = input[pi];
      const out = path.map((pt, i) => {
        let w = strength;
        if (activeFalloffs.length && F && typeof F.weight === 'function') {
          for (const f of activeFalloffs) w *= num(F.weight(f, src[i], ctx), 1);
        }
        const q = { x: src[i].x + w * (pt.x - src[i].x), y: src[i].y + w * (pt.y - src[i].y) };
        if (src[i].c) q.c = 1;
        return q;
      });
      if (path.meta) out.meta = path.meta;
      return out;
    });
  };

  // The effect's envelope as a point weight (null when it is uniformly 1).
  const envelopeWeight = (effect, ctx) => {
    const env = effect.envelope || {};
    const strength = clampNum(num(env.strength, 100), 0, 100) / 100;
    const falloffs = (env.falloffs || []).filter((f) => f && f.enabled !== false);
    const F = Vectura.Falloff;
    if (!falloffs.length || !F || typeof F.weight !== 'function') return strength >= 1 ? null : () => strength;
    return (pt) => {
      let w = strength;
      for (let i = 0; i < falloffs.length && w > 0; i += 1) w *= num(F.weight(falloffs[i], pt, ctx), 1);
      return w;
    };
  };

  // Resample step (mm) for one effect, or null to leave the geometry alone.
  const adaptiveStep = (def, effect, ctx) => {
    const a = ADAPT();
    const base = ctx.resampleMm || CFG().resampleMm || 0.5;
    let hint = def.stepHint ? def.stepHint(effect.params || {}, ctx) : base;
    if (!Number.isFinite(hint)) return null;
    const lo = a.minStepMm || 0.25;
    const hi = a.maxStepMm || 2;
    hint = Math.min(hi, Math.max(lo, hint));
    if (ctx.preview) hint = Math.min(hi * (a.previewStepFactor || 2), hint * (a.previewStepFactor || 2));
    return hint;
  };

  // Cache key stand-in for the effect params: an embedded picture (a data URL from documents saved before pictures
  // were stored by id) is replaced by a short content hash, so a pass never stringifies megabytes. Hashes are
  // remembered per string (a few entries) so an unchanged picture costs one map lookup.
  const srcHashes = new Map();
  const shortSrcHash = (src) => {
    let h = srcHashes.get(src);
    if (h === undefined) {
      let x = 2166136261 >>> 0;
      for (let i = 0; i < src.length; i += 1) { x ^= src.charCodeAt(i); x = Math.imul(x, 16777619); }
      h = `src:${src.length}:${(x >>> 0).toString(36)}`;
      if (srcHashes.size >= 8) srcHashes.delete(srcHashes.keys().next().value);
      srcHashes.set(src, h);
    }
    return h;
  };
  const paramsKey = (params) => {
    if (!params || typeof params.imageSrc !== 'string' || params.imageSrc.length < 256) return params;
    return { ...params, imageSrc: shortSrcHash(params.imageSrc) };
  };

  const sigOf = (ctx) => JSON.stringify([
    ctx.anchor, ctx.bbox, ctx.R, ctx.pageAnchor, ctx.resampleMm, Boolean(ctx.preview), ctx.simplify || 0,
    ctx.docBounds && [ctx.docBounds.width, ctx.docBounds.height], Boolean(ctx.captureStages),
    /* w2-effects-b */ (window.Vectura && window.Vectura.ASSET_EPOCH) || 0, ctx.docBounds && ctx.docBounds.penWidth, ctx.penWidthMm /* end w2-effects-b */,
    /* w3-effects-b */ ctx.guideSig, ctx.penId /* end w3-effects-b */
  ]);
  const countPts = (paths) => paths.reduce((n, p) => n + p.length, 0);

  // Drag-preview input thinning. A resample only ever adds vertices, so a dense source (a 140k-point
  // flowfield) would stay 140k points through every stage of a drag frame. The preview takes a
  // stride of the source instead (same path count, ends kept, meta and corner flags ride along), once
  // per input array: the WeakMap keeps it identical across the frames of a gesture, so the stage
  // cache keeps hitting. Release passes never call this.
  const thinInputs = new WeakMap();
  const thinInput = (paths, budget) => {
    const hit = thinInputs.get(paths);
    if (hit && hit.budget === budget) return hit.out;
    const total = countPts(paths);
    let out = paths;
    if (total > budget * 1.25) {
      const k = Math.ceil(total / budget);
      out = paths.map((p) => {
        if (!Array.isArray(p) || p.length < 8) return p;
        const thin = [];
        for (let i = 0; i < p.length; i += k) thin.push(p[i]);
        if (thin[thin.length - 1] !== p[p.length - 1]) thin.push(p[p.length - 1]);
        if (p.meta) thin.meta = p.meta;
        return thin;
      });
    }
    thinInputs.set(paths, { budget, out });
    return out;
  };

  // Chunked map over a path list for the time-sliced release pass: `fn` sees whole paths only, in
  // order, and the pieces are concatenated, so the result equals fn(list) for any per-path fn. Without
  // `slice` the list goes through in one call (the synchronous path).
  function* mapChunks(list, fn, slice) {
    const size = slice && slice.points;
    if (!size) return fn(list);
    const out = [];
    let from = 0;
    let n = 0;
    for (let i = 0; i < list.length; i += 1) {
      n += Array.isArray(list[i]) ? list[i].length : 1;
      if (n >= size) {
        const part = fn(list.slice(from, i + 1));
        for (let k = 0; k < part.length; k += 1) out.push(part[k]);
        from = i + 1;
        n = 0;
        yield;
      }
    }
    if (from < list.length) {
      const part = fn(list.slice(from));
      for (let k = 0; k < part.length; k += 1) out.push(part[k]);
    }
    return out;
  }

  const resampleSize = (paths, stepMm, axis) => {
    const cfg = CFG();
    const step = Math.max(0.05, stepMm || cfg.resampleMm || 0.5);
    const seglen = (a, b) => (axis === 'x' ? Math.abs(b.x - a.x) : axis === 'y' ? Math.abs(b.y - a.y) : Math.hypot(b.x - a.x, b.y - a.y));
    let total = 0;
    paths.forEach((p) => { for (let i = 1; i < p.length; i += 1) total += seglen(p[i - 1], p[i]); });
    return { step, global: total / step > Math.min(cfg.maxTotalPoints || 1500000, Infinity) };
  };

  // `ctx.cache` (optional, owned by the caller) keeps each stage's output keyed by
  // the chain of effect definitions that produced it, so editing effect k re-runs
  // only effects k..n. It resets whenever the input paths or the context change.
  //
  // applyListGen is the one implementation. applyList drains it in a single call; the time-sliced
  // release pass (`ctx.slice = { points }`) drains it a step at a time from the engine, which yields
  // control between steps. Chunking never changes a result (per-path kernels only), so both drains
  // are bit-identical (tests/unit/effects-sliced-apply.test.js).
  function* applyListGen(paths, effects, ctx = {}) {
    const stages = [];
    let current = paths || [];
    const list = Array.isArray(effects) ? effects : [];
    if (ctx.hidden || ctx.effectsEnabled === false || !list.length) return { paths: current, stages };
    const cfg = CFG();
    const adapt = ADAPT();
    const cache = ctx.cache && typeof ctx.cache === 'object' ? ctx.cache : null;
    const slice = ctx.slice && ctx.slice.points ? ctx.slice : null;
    let slot = 0;
    let chain = '';
    let displaced = false;
    let marked = false;
    let flat = false; // `current` is already plain polylines from a pointwise stage (a flatten would be a copy)
    if (cache) {
      const sig = sigOf(ctx);
      if (cache.input !== paths || cache.sig !== sig) { cache.input = paths; cache.sig = sig; cache.stages = []; cache.final = null; }
      if (!Array.isArray(cache.stages)) cache.stages = [];
    }
    if (ctx.preview && list.some((e) => { const d = e && e.enabled !== false && get(e.type); return d && d.needsResample && !d.rough; })) {
      current = thinInput(current, adapt.previewMaxPoints || 40000);
    }
    let finalKey = '';
    for (const effect of list) {
      if (!effect || effect.enabled === false) continue;
      const def = get(effect.type);
      if (!def || typeof def.apply !== 'function') continue;
      if (def.needsResample && !def.rough) displaced = true;
      if (cache) {
        chain += `${JSON.stringify([effect.type, effect.seed ?? 0, paramsKey(effect.params), effect.envelope])}|`;
        const hit = cache.stages[slot];
        if (hit && hit.key === chain && hit.paths) {
          current = hit.paths;
          if (ctx.captureStages && hit.thumb) stages.push({ effectId: effect.id, paths: hit.thumb });
          flat = Boolean(def.pointwise) && !def.keepMeta;
          slot += 1;
          continue;
        }
        cache.stages.length = slot;
      }
      const ctx2 = { ...ctx, seed: effect.seed ?? 0, effect };
      delete ctx2.cache;
      delete ctx2.slice;
      const weight = def.pointwise ? envelopeWeight(effect, ctx2) : null;
      let out;
      if (def.pointwise && weight && weight({ x: 0, y: 0 }) === 0 && !(effect.envelope && effect.envelope.falloffs && effect.envelope.falloffs.length)) {
        out = current; // strength 0: the effect is a no-op, skip the work entirely
        flat = false;
      } else {
        let input = current;
        if (!def.keepMeta && (!flat || (def.needsResample && !marked))) input = yield* mapChunks(input, (part) => flattenPaths(part, ctx.resampleMm || cfg.resampleMm || 0.5), slice);
        if (def.needsResample && !marked) {
          input = yield* mapChunks(input, (part) => markCorners(part), slice);
          marked = true;
        }
        if (def.needsResample) {
          const step = adaptiveStep(def, effect, ctx2);
          if (step) {
            const axis = def.resampleAxis ? def.resampleAxis(effect.params || {}) : null;
            const w = weight && effect.envelope && effect.envelope.falloffs && effect.envelope.falloffs.length ? weight : null;
            const sz = slice && !ctx.preview ? resampleSize(input, step, axis) : null;
            const budget = ctx.preview ? ADAPT().previewMaxPoints || 40000 : null;
            // A global step cap (the total budget) is decided over the whole list: never chunk then.
            if (sz && !sz.global) input = yield* mapChunks(input, (part) => resamplePaths(part, step, { axis, budget: null, weight: w }), slice);
            else input = resamplePaths(input, step, { axis, budget, weight: w });
          }
        }
        if (def.pointwise && slice) {
          out = yield* mapChunks(input, (part) => def.apply(part, effect.params || {}, ctx2) || [], slice);
          if (sameShape(input, out)) {
            const parts = [];
            let from = 0;
            let n = 0;
            for (let i = 0; i < input.length; i += 1) {
              n += input[i].length;
              if (n >= slice.points) { parts.push([from, i + 1]); from = i + 1; n = 0; }
            }
            if (from < input.length) parts.push([from, input.length]);
            const res = [];
            for (const [a, b] of parts) {
              const seg = applyEnvelope(input.slice(a, b), out.slice(a, b), effect, ctx2);
              for (let k = 0; k < seg.length; k += 1) res.push(seg[k]);
              yield;
            }
            out = res;
          }
        } else {
          out = def.apply(input, effect.params || {}, ctx2) || [];
          if (def.pointwise) out = applyEnvelope(input, out, effect, ctx2);
        }
        flat = Boolean(def.pointwise) && !def.keepMeta;
      }
      current = out;
      const thumb = ctx.captureStages ? strideThin(out, cfg.thumbPoints || 400) : null;
      if (thumb) stages.push({ effectId: effect.id, paths: thumb });
      if (cache) cache.stages[slot] = { key: chain, paths: out, thumb, total: countPts(out) };
      slot += 1;
      yield;
    }
    if (cache) {
      let sum = 0;
      for (let i = 0; i < cache.stages.length; i += 1) {
        sum += cache.stages[i].total || 0;
        if (sum > (adapt.cacheMaxPoints || 900000)) { cache.stages.length = i; break; }
      }
    }
    // Post-effect simplification and bezier anchors: skipped during drag previews (the release pass runs
    // them). The finished full-quality result is cached on the owner's cache (keyed by the chain), which
    // is what lets a time-sliced pass hand its work to the synchronous commit pass.
    const post = displaced && !ctx.preview && (adapt.simplifyTolMm > 0 || CFG().smoothDisplaced !== false);
    if (post) {
      finalKey = `${chain}#${clampNum(num(ctx.simplify, 0), 0, 1)}#${CFG().smoothDisplaced !== false}#${adapt.simplifyTolMm}#${adapt.fitTolMm}`;
      if (cache && cache.final && cache.final.key === finalKey && cache.final.src === current) return { paths: cache.final.paths, stages };
      const src = current;
      if (adapt.simplifyTolMm > 0) {
        const tol = adapt.simplifyTolMm + clampNum(num(ctx.simplify, 0), 0, 1) * (adapt.simplifySpanMm || 0);
        current = yield* mapChunks(current, (part) => simplifyPaths(part, tol), slice);
      }
      if (CFG().smoothDisplaced !== false) {
        const ftol = (adapt.fitTolMm ?? 0.04) + clampNum(num(ctx.simplify, 0), 0, 1) * (adapt.simplifySpanMm || 0);
        current = yield* mapChunks(current, (part) => anchorPaths(part, ftol), slice);
      }
      if (cache) cache.final = { key: finalKey, src, paths: current };
    }
    // A drag preview never hands the renderer more than ~previewOutputPoints vertices: thin the
    // displaced output coarsely (the release pass redraws it at full quality).
    if (displaced && ctx.preview) current = thinForPreview(current, adapt);
    return { paths: current, stages };
  }

  const drain = (gen) => {
    let r = gen.next();
    while (!r.done) r = gen.next();
    return r.value;
  };
  const applyList = (paths, effects, ctx = {}) => drain(applyListGen(paths, effects, ctx));

  Vectura.Effects = Object.assign(Vectura.Effects || {}, {
    register, get, types, newId, create, normalize, normalizeList, splitMirrorEffect, splitMirrorEffects, clone, isDefault, summary,
    scaleEffect, applyList, applyListGen, flattenPaths, resamplePaths, simplifyPaths, anchorPaths, markCorners, adaptiveStep, fmt, paramsKey,
  });
})();
