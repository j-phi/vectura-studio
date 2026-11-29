/**
 * ParamSchema — declarative per-algorithm parameter schema. Pure, UI-free, opt-in for new algorithms.
 *
 *   const schema = Vectura.ParamSchema.create([
 *     { id: 'spacing', type: 'range', default: 2, min: 0.5, max: 10, step: 0.1, randomRange: [1, 5] },
 *     { id: 'jitter',  type: 'range', default: 0, min: 0, max: 1, step: 0.01, seedRelevant: (p) => p.jitter > 0 },
 *     { id: 'style',   type: 'select', default: 'a', options: [{ value: 'a' }, { value: 'b' }] },
 *     { id: 'seed',    type: 'range', role: 'seed', default: 1, min: 0, max: 9999, step: 1 },
 *   ]);
 *   schema.defaults()                      -> { spacing: 2, ... }
 *   schema.clamp(params)                   -> new params, every known id coerced into range
 *   schema.validate(params)                -> { ok, errors: [{id, message}], params }
 *   schema.randomize(params, { locks, random|rng, scope }) -> new params; locked and hidden ids untouched
 *   schema.seedAffectsOutput(params)       -> { affects, ids }
 *
 * Def fields: id, type (range|angle|checkbox|select|rangeDual|other), default, min, max, step, options,
 * showIf(params), randomRange [lo, hi] (or randomMin/randomMax, as the existing control defs use),
 * randomExclude (select values), randomize:false, role:'seed', seedRelevant (bool | fn(params)),
 * rangeDual also takes minKey/maxKey (the pair of params it controls; default values via defaultMin/defaultMax).
 *
 * Locks interoperate with the existing padlock state: a lock map is `{ [id]: true }`; with `scope` the map is
 * looked up one level down, exactly like params.pendulumParamLocks[pendulumId][key]. `locks` may also be a
 * function (id) => boolean. This module never mutates its inputs and does not touch randomization-utils.
 */
(function registerParamSchema(root) {
  'use strict';

  const Vectura = (root.Vectura = root.Vectura || {});
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const isNum = (v) => typeof v === 'number' && Number.isFinite(v);
  const snap = (v, step) => (step ? Math.round(v / step) * step : v);
  // Same 10% inset as RandomizationUtils when a def gives no explicit random range.
  const safeRange = (min, max) => {
    const span = max - min;
    if (span <= 0) return [min, max];
    const pad = span * 0.1;
    return max - pad <= min + pad ? [min, max] : [min + pad, max - pad];
  };
  const clean = (v, step) => (step && step < 1 ? Number(v.toFixed(Math.min(10, Math.ceil(-Math.log10(step)) + 1))) : v);

  const optionValues = (def) => (def.options || []).map((o) => (o && typeof o === 'object' ? o.value : o));

  const coerce = (def, value) => {
    switch (def.type) {
      case 'checkbox': return Boolean(value);
      case 'select': {
        const vals = optionValues(def);
        return vals.length && !vals.includes(value) ? def.default : value;
      }
      case 'range': case 'angle': {
        // null, '' and whitespace are "missing", not 0.
        if (value === null || value === undefined || (typeof value === 'string' && value.trim() === '')) return def.default;
        const n = Number(value);
        if (!isNum(n)) return def.default;
        return clamp(n, isNum(def.min) ? def.min : -Infinity, isNum(def.max) ? def.max : Infinity);
      }
      default: return value;
    }
  };

  const randomRangeOf = (def) => {
    if (Array.isArray(def.randomRange)) return def.randomRange;
    if (isNum(def.randomMin) || isNum(def.randomMax)) return [isNum(def.randomMin) ? def.randomMin : def.min, isNum(def.randomMax) ? def.randomMax : def.max];
    // Without a finite min and max there is no range to roam: hold the default instead of producing NaN.
    if (!isNum(def.min) || !isNum(def.max)) { const d = isNum(def.default) ? def.default : 0; return [d, d]; }
    return safeRange(def.min, def.max);
  };

  const create = (defs) => {
    const list = (defs || []).map((d) => Object.freeze({ ...d }));
    const ids = new Set();
    list.forEach((d) => {
      if (!d.id) throw new Error('ParamSchema: every def needs an id');
      if (ids.has(d.id)) throw new Error(`ParamSchema: duplicate id "${d.id}"`);
      ids.add(d.id);
    });
    const byId = new Map(list.map((d) => [d.id, d]));

    const makeLockCheck = (locks, scope) => {
      if (typeof locks === 'function') return (id) => !!locks(id);
      const map = locks && scope != null ? locks[scope] : locks;
      return (id) => !!(map && map[id] === true);
    };

    const schema = {
      defs: list,
      get: (id) => byId.get(id) || null,

      defaults() {
        const out = {};
        list.forEach((d) => {
          if (d.type === 'rangeDual') {
            if (d.minKey) out[d.minKey] = d.defaultMin != null ? d.defaultMin : d.min;
            if (d.maxKey) out[d.maxKey] = d.defaultMax != null ? d.defaultMax : d.max;
          } else if (d.default !== undefined) out[d.id] = d.default;
        });
        return out;
      },

      clamp(params) {
        const out = { ...schema.defaults(), ...(params || {}) };
        list.forEach((d) => {
          if (d.type === 'rangeDual') {
            const lo = Number(out[d.minKey]); const hi = Number(out[d.maxKey]);
            let a = isNum(lo) ? clamp(lo, d.min, d.max) : d.min; let b = isNum(hi) ? clamp(hi, d.min, d.max) : d.max;
            if (a > b) [a, b] = [b, a];
            out[d.minKey] = a; out[d.maxKey] = b;
          } else if (d.id in out) out[d.id] = coerce(d, out[d.id]);
        });
        return out;
      },

      validate(params) {
        const errors = [];
        const p = params || {};
        list.forEach((d) => {
          if (d.type === 'rangeDual') return;
          if (!(d.id in p)) return;
          const v = p[d.id];
          const fixed = coerce(d, v);
          if (d.type === 'range' || d.type === 'angle') {
            if (!isNum(Number(v)) || v === '' || v === null) errors.push({ id: d.id, message: 'not a number' });
            else if (fixed !== Number(v)) errors.push({ id: d.id, message: `out of range [${d.min}, ${d.max}]` });
          } else if (d.type === 'select' && fixed !== v) errors.push({ id: d.id, message: 'not an allowed option' });
        });
        return { ok: errors.length === 0, errors, params: schema.clamp(p) };
      },

      /** Defs that are currently visible for these params (showIf honoured). */
      visible(params) { return list.filter((d) => !d.showIf || d.showIf(params || {})); },

      randomize(params, { locks, scope, random, rng } = {}) {
        const rand = typeof random === 'function' ? random : rng && typeof rng.nextFloat === 'function' ? () => rng.nextFloat() : Math.random;
        const isLocked = makeLockCheck(locks, scope);
        const out = schema.clamp(params);
        list.forEach((d) => {
          if (d.randomize === false || d.role === 'seed') return;
          if (d.showIf && !d.showIf(out)) return;
          const step = d.step == null ? 1 : d.step;
          if (d.type === 'rangeDual') {
            if (isLocked(d.id) || isLocked(d.minKey) || isLocked(d.maxKey)) return;
            const [lo, hi] = randomRangeOf(d);
            let a = lo + rand() * (hi - lo); let b = lo + rand() * (hi - lo);
            if (a > b) [a, b] = [b, a];
            if (b - a < step) b = Math.min(d.max, a + step);
            out[d.minKey] = clean(clamp(snap(a, step), d.min, d.max), step);
            out[d.maxKey] = clean(clamp(snap(b, step), d.min, d.max), step);
            return;
          }
          if (isLocked(d.id)) return;
          if (d.type === 'range' || d.type === 'angle') {
            const [lo, hi] = randomRangeOf(d);
            out[d.id] = clean(clamp(snap(lo + rand() * (hi - lo), step), d.min, d.max), step);
          } else if (d.type === 'checkbox') {
            out[d.id] = rand() > 0.5;
          } else if (d.type === 'select') {
            const ex = d.randomExclude || [];
            const opts = optionValues(d).filter((v) => !ex.includes(v));
            if (opts.length) out[d.id] = opts[Math.floor(rand() * opts.length)];
          }
        });
        return out;
      },

      /** New seed value within the seed def's range (or 0..9999). Locked seeds are returned unchanged. */
      rerollSeed(params, { locks, scope, random, rng } = {}) {
        const rand = typeof random === 'function' ? random : rng && typeof rng.nextFloat === 'function' ? () => rng.nextFloat() : Math.random;
        const d = list.find((x) => x.role === 'seed');
        const p = { ...(params || {}) };
        if (!d || makeLockCheck(locks, scope)(d.id)) return p;
        const lo = isNum(d.min) ? d.min : 0; const hi = isNum(d.max) ? d.max : 9999;
        p[d.id] = Math.floor(lo + rand() * (hi - lo + 1));
        return p;
      },

      /**
       * Does the seed change this output? True when a visible def with `seedRelevant` (true or a predicate
       * returning true for these params) exists. `ids` lists the defs responsible, for a notice like
       * "Seed affects: jitter, scatter".
       */
      seedAffectsOutput(params) {
        const p = schema.clamp(params);
        const hits = schema.visible(p).filter((d) => (typeof d.seedRelevant === 'function' ? !!d.seedRelevant(p) : d.seedRelevant === true));
        return { affects: hits.length > 0, ids: hits.map((d) => d.id) };
      },
    };
    return Object.freeze(schema);
  };

  Vectura.ParamSchema = { create };
  if (typeof module !== 'undefined' && module.exports) module.exports = Vectura.ParamSchema;
}(typeof window !== 'undefined' ? window : globalThis));
