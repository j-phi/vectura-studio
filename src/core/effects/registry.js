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
  const normalizeList = (list) => (Array.isArray(list) ? list.map(normalize).filter(Boolean) : []);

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
      const next = pts.map((p) => ({ x: p.x, y: p.y }));
      if (meta) {
        const m = {};
        Object.keys(meta).forEach((k) => { if (!flattenKeys.includes(k)) m[k] = meta[k]; });
        if (Object.keys(m).length) next.meta = m;
      }
      out.push(next);
    });
    return out;
  };

  const resamplePaths = (paths, stepMm) => {
    const cfg = CFG();
    let step = Math.max(0.05, stepMm || cfg.resampleMm || 0.5);
    let total = 0;
    paths.forEach((p) => {
      for (let i = 1; i < p.length; i += 1) total += Math.hypot(p[i].x - p[i - 1].x, p[i].y - p[i - 1].y);
    });
    const budget = cfg.maxTotalPoints || 1500000;
    if (total / step > budget) step = total / budget;
    const perPath = cfg.maxPointsPerPath || 20000;
    return paths.map((p) => {
      let len = 0;
      for (let i = 1; i < p.length; i += 1) len += Math.hypot(p[i].x - p[i - 1].x, p[i].y - p[i - 1].y);
      const s = len / step > perPath ? len / perPath : step;
      const out = [{ x: p[0].x, y: p[0].y }];
      for (let i = 1; i < p.length; i += 1) {
        const a = p[i - 1];
        const b = p[i];
        const d = Math.hypot(b.x - a.x, b.y - a.y);
        const n = Math.ceil(d / s);
        for (let k = 1; k < n; k += 1) {
          const t = k / n;
          out.push({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
        }
        out.push({ x: b.x, y: b.y });
      }
      if (p.meta) out.meta = p.meta;
      return out;
    });
  };

  const decimate = (paths, maxPts) => {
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
        return { x: src[i].x + w * (pt.x - src[i].x), y: src[i].y + w * (pt.y - src[i].y) };
      });
      if (path.meta) out.meta = path.meta;
      return out;
    });
  };

  const applyList = (paths, effects, ctx = {}) => {
    const stages = [];
    let current = paths || [];
    const list = Array.isArray(effects) ? effects : [];
    if (ctx.hidden || ctx.effectsEnabled === false || !list.length) return { paths: current, stages };
    const cfg = CFG();
    const step = ctx.resampleMm || cfg.resampleMm || 0.5;
    list.forEach((effect) => {
      if (!effect || effect.enabled === false) return;
      const def = get(effect.type);
      if (!def || typeof def.apply !== 'function') return;
      const ctx2 = { ...ctx, seed: effect.seed ?? 0, effect };
      let input = current;
      if (!def.keepMeta) input = flattenPaths(input, step);
      if (def.needsResample) input = resamplePaths(input, step);
      let out = def.apply(input, effect.params || {}, ctx2) || [];
      if (def.pointwise) out = applyEnvelope(input, out, effect, ctx2);
      current = out;
      if (ctx.captureStages) stages.push({ effectId: effect.id, paths: decimate(out, cfg.thumbPoints || 400) });
    });
    return { paths: current, stages };
  };

  Vectura.Effects = Object.assign(Vectura.Effects || {}, {
    register, get, types, newId, create, normalize, normalizeList, clone, isDefault, summary,
    scaleEffect, applyList, flattenPaths, resamplePaths, fmt,
  });
})();
