/*
 * Vectura Studio - Layer Effects pure operations (Vectura.EffectsOps).
 *
 * Plain-data functions over the layer-effects model (layer.effects[],
 * layer.effectsEnabled, layer.effectsCollapsed; groups carry the same fields).
 * Every op takes `engine` first (only getLayerById / layers are read), mutates
 * data, and returns a result object. Ops never push history, regenerate or
 * render: Vectura.UI.EffectsCommands wraps them with undo, toasts and events.
 *
 * They run with or without the registry (Vectura.Effects, unit 1A): when the
 * registry is present it supplies defaults, clones, scaling and clamps;
 * otherwise a small built-in fallback table is used.
 *
 * Conventions:
 *  - moveEffect `toIndex` is an INSERTION SLOT in the target list as it was
 *    before the move (what a drag between rows reports). reorderEffect
 *    `toIndex` is the FINAL index.
 *  - A locked EFFECT (effect.locked) refuses remove, edit, reset, changeType
 *    and being moved away, and reports blocked:'effect-locked'. It can still be
 *    enabled/disabled, duplicated and copied (copies are unlocked).
 *  - LAYER locks are not known here: callers filter with resolveTargets.
 */
(() => {
  const Vectura = (window.Vectura = window.Vectura || {});

  const registry = () => Vectura.Effects || null;
  const clone = (v) => (v === undefined ? v : Vectura.Utils.clone(v));

  // ---- ids -----------------------------------------------------------------
  let idCounter = 0;
  const newId = (prefix = 'fx') => {
    const reg = registry();
    if (reg && typeof reg.newId === 'function') return reg.newId(prefix);
    idCounter += 1;
    return `${prefix}_${Date.now().toString(36)}${idCounter.toString(36)}${Math.floor(Math.random() * 1296).toString(36)}`;
  };

  // ---- fallback registry data (used only when Vectura.Effects is absent) ----
  const FALLBACK = {
    ripple: { category: 'distort', defaults: () => ({ amplitude: 1.1, wavelength: 9, phase: 0, direction: 'radial', limitExtremes: false }),
      scale: [{ key: 'amplitude', mode: 'mul', min: 0, max: 6 }, { key: 'wavelength', mode: 'mul', min: 2, max: 30 }] },
    jitter: { category: 'distort', defaults: () => ({ amount: 0.6, limitExtremes: false }), seed: true,
      scale: [{ key: 'amount', mode: 'mul', min: 0, max: 3 }] },
    twist: { category: 'distort', defaults: () => ({ angle: 25 }), scale: [] },
    taper: { category: 'shape', defaults: () => ({ amount: 40, axis: 'vertical' }), scale: [] },
    clip: { category: 'clip', defaults: () => ({ shape: 'circle', radius: 73, center: 'anchor' }), scale: [] },
    noise: { category: 'noise', defaults: () => ({ noises: [{ amplitude: 1.5, zoom: 0.05 }], limitExtremes: false }), seed: true,
      scale: [{ key: 'amplitude', mode: 'mul', min: 0, max: 6, each: 'noises' }, { key: 'zoom', mode: 'div', min: 0.01, max: 0.2, each: 'noises' }] },
    mirror: { category: 'mirror', defaults: (sub) => ({ center: 'layer', guidesVisible: true, guidesLocked: false, mirrors: [fallbackAxis(sub || 'line')] }), scale: [] },
  };
  function fallbackAxis(type) {
    const b = { id: newId('mirror'), enabled: true, guideVisible: true, locked: false, type };
    if (type === 'line') Object.assign(b, { angle: 90, xShift: 0, yShift: 0, replacedSide: 'positive' });
    if (type === 'radial') Object.assign(b, { mode: 'dihedral', count: 6, angle: 0, centerX: 0, centerY: 0 });
    if (type === 'arc') Object.assign(b, { angle: 90, centerX: 0, centerY: 0, radius: 80, arcStart: -180, arcEnd: 180, replacedSide: 'outer' });
    if (type === 'wallpaper') Object.assign(b, { angle: 90, group: 'p4m', tileWidth: 60, tileHeight: 60, tileAngle: 90, rotation: 0, centerX: 0, centerY: 0 });
    return b;
  }

  const parseType = (type, subtype) => {
    if (typeof type === 'string' && type.includes(':')) {
      const [t, s] = type.split(':');
      return { type: t, subtype: subtype || s };
    }
    return { type, subtype };
  };

  const defaultParams = (type, subtype) => {
    const reg = registry();
    const def = reg && reg.get ? reg.get(type) : null;
    if (def && typeof def.defaults === 'function') return clone(def.defaults(subtype));
    const fb = FALLBACK[type];
    return fb ? fb.defaults(subtype) : {};
  };
  const categoryOf = (type) => {
    const reg = registry();
    const def = reg && reg.get ? reg.get(type) : null;
    return (def && def.category) || (FALLBACK[type] && FALLBACK[type].category) || null;
  };
  const usesSeed = (type) => {
    const reg = registry();
    const def = reg && reg.get ? reg.get(type) : null;
    if (def && def.envelope) return !!def.envelope.seed;
    return !!(FALLBACK[type] && FALLBACK[type].seed);
  };

  // Mirror subtype of a stored effect (for isDefault / reset): always Line.
  const makeEffect = (typeArg, { subtype, params, seed } = {}) => {
    const { type, subtype: sub } = parseType(typeArg, subtype);
    const reg = registry();
    let effect;
    if (reg && typeof reg.create === 'function') {
      effect = reg.create(type, { subtype: sub, params: params ? clone(params) : undefined });
      if (effect && params && reg.create.length === 0) effect.params = Object.assign({}, effect.params, clone(params));
    } else {
      effect = {
        id: newId(), type, enabled: true, locked: false,
        envelope: { strength: 100, falloffs: [] },
        params: Object.assign(defaultParams(type, sub), params ? clone(params) : {}),
      };
      if (usesSeed(type)) effect.seed = 0;
    }
    if (seed !== undefined) effect.seed = seed;
    return effect;
  };

  const reId = (effect) => {
    const e = clone(effect);
    e.id = newId();
    e.locked = false;
    if (e.envelope && Array.isArray(e.envelope.falloffs)) e.envelope.falloffs.forEach((f) => { f.id = newId('fo'); });
    if (e.params && Array.isArray(e.params.mirrors)) e.params.mirrors.forEach((m) => { m.id = newId('mirror'); });
    return e;
  };
  // Deep copies with new ids (registry-aware when present).
  const cloneEffects = (list) => {
    const reg = registry();
    if (reg && typeof reg.clone === 'function') {
      return reg.clone(list, { newIds: true }).map((e) => { e.locked = false; return e; });
    }
    return list.map(reId);
  };
  const snapshot = (list) => clone(list);
  // A Mirror effect holds one mirror; a multi-axis one (old clipboard, old file) splits into one per axis.
  const splitMirrors = (list) => {
    const reg = registry();
    return reg && typeof reg.splitMirrorEffects === 'function' ? reg.splitMirrorEffects(list) : list;
  };

  // ---- owners ----------------------------------------------------------------
  const getOwner = (engine, id) => {
    if (!engine || id === null || id === undefined) return null;
    if (typeof engine.getLayerById === 'function') return engine.getLayerById(id) || null;
    return (engine.layers || []).find((l) => l.id === id) || null;
  };
  const listOf = (owner) => {
    if (!Array.isArray(owner.effects)) owner.effects = [];
    return owner.effects;
  };
  const revealOwner = (owner) => { owner.effectsEnabled = true; owner.effectsCollapsed = false; };
  const findIndex = (owner, effectId) => listOf(owner).findIndex((e) => e.id === effectId);
  const clampIndex = (i, len) => Math.max(0, Math.min(len, i));
  const parentOf = (engine, owner) => (owner && owner.parentId ? getOwner(engine, owner.parentId) : null);
  const uniqueOwners = (engine, ids) => {
    const seen = new Set();
    const out = [];
    for (const id of ids || []) {
      if (seen.has(id)) continue;
      seen.add(id);
      const o = getOwner(engine, id);
      if (o) out.push(o);
    }
    return out;
  };

  // ---- ops -------------------------------------------------------------------
  const addEffect = (engine, ownerIds, type, opts = {}) => {
    const added = [];
    for (const owner of uniqueOwners(engine, ownerIds)) {
      const effect = makeEffect(type, opts);
      const list = listOf(owner);
      const at = opts.index === undefined || opts.index === null ? list.length : clampIndex(opts.index, list.length);
      list.splice(at, 0, effect);
      revealOwner(owner);
      added.push({ ownerId: owner.id, effectId: effect.id, index: at });
    }
    return { added };
  };

  const removeEffect = (engine, ownerId, effectId) => {
    const owner = getOwner(engine, ownerId);
    if (!owner) return { removed: null, index: -1 };
    const i = findIndex(owner, effectId);
    if (i < 0) return { removed: null, index: -1 };
    if (owner.effects[i].locked) return { removed: null, index: i, blocked: 'effect-locked' };
    const [removed] = owner.effects.splice(i, 1);
    return { removed, index: i };
  };

  const duplicateEffect = (engine, ownerId, effectId) => {
    const owner = getOwner(engine, ownerId);
    const i = owner ? findIndex(owner, effectId) : -1;
    if (i < 0) return { effectId: null };
    const [copy] = cloneEffects([owner.effects[i]]);
    owner.effects.splice(i + 1, 0, copy);
    return { effectId: copy.id, index: i + 1 };
  };

  const reorderEffect = (engine, ownerId, effectId, toIndex) => {
    const owner = getOwner(engine, ownerId);
    const from = owner ? findIndex(owner, effectId) : -1;
    if (from < 0) return { moved: false, from, to: from };
    if (owner.effects[from].locked) return { moved: false, from, to: from, blocked: 'effect-locked' };
    const to = clampIndex(toIndex, owner.effects.length - 1);
    if (to === from) return { moved: false, from, to };
    const [e] = owner.effects.splice(from, 1);
    owner.effects.splice(to, 0, e);
    return { moved: true, from, to };
  };

  const moveEffect = (engine, { fromOwner, effectId, toOwner, toIndex = null, copy = false } = {}) => {
    const src = getOwner(engine, fromOwner);
    const dst = getOwner(engine, toOwner);
    const none = { moved: false, copied: false, effectId: null };
    if (!src || !dst) return none;
    const i = findIndex(src, effectId);
    if (i < 0) return none;
    const effect = src.effects[i];
    if (!copy && effect.locked) return { ...none, blocked: 'effect-locked' };
    const dstList = listOf(dst);
    let slot = toIndex === null || toIndex === undefined ? dstList.length : clampIndex(toIndex, dstList.length);
    if (src === dst && !copy) {
      if (slot === i || slot === i + 1) return { ...none, cancelled: true };
      src.effects.splice(i, 1);
      if (slot > i) slot -= 1;
      src.effects.splice(slot, 0, effect);
      return { moved: true, copied: false, effectId, from: { ownerId: fromOwner, index: i }, to: { ownerId: toOwner, index: slot } };
    }
    let placed = effect;
    if (copy) [placed] = cloneEffects([effect]);
    else src.effects.splice(i, 1);
    dstList.splice(slot, 0, ...splitMirrors([placed]));
    revealOwner(dst);
    return { moved: true, copied: !!copy, effectId: placed.id, from: { ownerId: fromOwner, index: i }, to: { ownerId: toOwner, index: slot } };
  };

  const moveAllEffects = (engine, fromOwner, toOwner, { copy = false, replace = true } = {}) => {
    const src = getOwner(engine, fromOwner);
    const dst = getOwner(engine, toOwner);
    if (!src || !dst) return { count: 0, replaced: 0 };
    if (src === dst) return { count: 0, replaced: 0, cancelled: true };
    const moving = listOf(src);
    if (!moving.length) return { count: 0, replaced: 0 };
    const count = moving.length;
    const incoming = splitMirrors(copy ? cloneEffects(moving) : moving.slice());
    const dstList = listOf(dst);
    let replaced = 0;
    if (replace) { replaced = dstList.length; dst.effects = incoming; } else dstList.push(...incoming);
    if (!copy) src.effects = [];
    revealOwner(dst);
    return { count, replaced };
  };

  const moveEffectsToParent = (engine, ownerId, effectId = null) => {
    const owner = getOwner(engine, ownerId);
    const parent = parentOf(engine, owner);
    if (!owner || !parent) return { parentId: null, count: 0 };
    let moving;
    if (effectId) {
      const i = findIndex(owner, effectId);
      if (i < 0 || owner.effects[i].locked) return { parentId: parent.id, count: 0 };
      moving = owner.effects.splice(i, 1);
    } else {
      moving = listOf(owner).slice();
      owner.effects = [];
    }
    if (!moving.length) return { parentId: parent.id, count: 0 };
    listOf(parent).push(...moving);
    revealOwner(parent);
    return { parentId: parent.id, count: moving.length };
  };

  const setFlag = (engine, ownerId, effectId, key, value) => {
    const owner = getOwner(engine, ownerId);
    const i = owner ? findIndex(owner, effectId) : -1;
    if (i < 0) return { changed: false };
    const next = !!value;
    if (owner.effects[i][key] === next) return { changed: false };
    owner.effects[i][key] = next;
    return { changed: true };
  };
  const setEffectEnabled = (engine, ownerId, effectId, enabled) => setFlag(engine, ownerId, effectId, 'enabled', enabled);
  const setEffectLocked = (engine, ownerId, effectId, locked) => setFlag(engine, ownerId, effectId, 'locked', locked);

  const setMasterEnabled = (engine, ownerIds, on) => {
    let count = 0;
    for (const owner of uniqueOwners(engine, ownerIds)) {
      if ((owner.effectsEnabled !== false) === !!on && owner.effectsEnabled !== undefined) continue;
      owner.effectsEnabled = !!on;
      count += 1;
    }
    return { count };
  };

  const strip = (v) => JSON.stringify(v, (k, x) => (k === 'id' ? undefined : x));
  const isDefault = (effect) => {
    const reg = registry();
    if (reg && typeof reg.isDefault === 'function') return !!reg.isDefault(effect);
    return strip(effect.params) === strip(defaultParams(effect.type, 'line'));
  };

  const resetEffect = (engine, ownerId, effectId) => {
    const owner = getOwner(engine, ownerId);
    const i = owner ? findIndex(owner, effectId) : -1;
    if (i < 0) return { changed: false };
    const e = owner.effects[i];
    if (e.locked) return { changed: false, blocked: 'effect-locked' };
    if (isDefault(e)) return { changed: false };
    e.params = defaultParams(e.type, 'line');
    return { changed: true };
  };

  const clearEffects = (engine, ownerIds) => {
    let count = 0;
    const owners = [];
    for (const owner of uniqueOwners(engine, ownerIds)) {
      const n = listOf(owner).length;
      if (!n) continue;
      count += n;
      owner.effects = [];
      owners.push(owner.id);
    }
    return { count, owners };
  };

  const copyList = (engine, ownerId) => {
    const owner = getOwner(engine, ownerId);
    if (!owner || !listOf(owner).length) return null;
    return { kind: 'list', effects: snapshot(owner.effects) };
  };
  const copyOne = (engine, ownerId, effectId) => {
    const owner = getOwner(engine, ownerId);
    const i = owner ? findIndex(owner, effectId) : -1;
    if (i < 0) return null;
    return { kind: 'single', effects: snapshot([owner.effects[i]]) };
  };

  const paste = (engine, ownerIds, clip, { afterEffectId = null, anchorOwner = null } = {}) => {
    const result = { replaced: 0, pasted: 0, owners: [], pastedIds: [] };
    if (!clip || !Array.isArray(clip.effects) || !clip.effects.length) return result;
    for (const owner of uniqueOwners(engine, ownerIds)) {
      const incoming = splitMirrors(cloneEffects(clip.effects));
      if (clip.kind === 'list') {
        result.replaced += listOf(owner).length;
        owner.effects = incoming;
      } else {
        const list = listOf(owner);
        let at = list.length;
        if (afterEffectId && anchorOwner === owner.id) {
          const i = findIndex(owner, afterEffectId);
          if (i >= 0) at = i + 1;
        }
        list.splice(at, 0, ...incoming);
      }
      revealOwner(owner);
      result.pasted += incoming.length;
      result.owners.push(owner.id);
      incoming.forEach((e) => result.pastedIds.push(e.id));
    }
    return result;
  };

  const round3 = (v) => Math.round(v * 1000) / 1000;
  // Scale one effect in place with the fallback table; returns capped count.
  const scaleFallback = (effect, s) => {
    const rules = (FALLBACK[effect.type] && FALLBACK[effect.type].scale) || [];
    let capped = 0;
    let touched = 0;
    for (const r of rules) {
      const targets = r.each ? (Array.isArray(effect.params[r.each]) ? effect.params[r.each] : []) : [effect.params];
      for (const o of targets) {
        if (typeof o[r.key] !== 'number') continue;
        const before = o[r.key];
        let v = r.mode === 'mul' ? before * s : before / s;
        if (v > r.max && before <= r.max) capped += 1;
        v = Math.min(r.max, Math.max(r.min, v));
        o[r.key] = round3(v);
        touched += 1;
      }
    }
    return { capped, touched };
  };

  const scaleEffects = (engine, ownerIds, s) => {
    const out = { count: 0, capped: 0 };
    if (!(s > 0) || s === 1) return out;
    const reg = registry();
    for (const owner of uniqueOwners(engine, ownerIds)) {
      for (let i = 0; i < listOf(owner).length; i += 1) {
        const e = owner.effects[i];
        if (reg && typeof reg.scaleEffect === 'function') {
          const def = reg.get ? reg.get(e.type) : null;
          const next = reg.scaleEffect(e, s);
          if (next) {
            if (def && Array.isArray(def.schema)) {
              for (const c of def.schema) {
                if (c.scale && typeof e.params[c.key] === 'number' && typeof c.max === 'number' && next.params[c.key] >= c.max && e.params[c.key] * (c.scale === 'inv-mm' ? 1 / s : s) > c.max && e.params[c.key] <= c.max) out.capped += 1;
              }
            }
            owner.effects[i] = next;
            out.count += 1;
          }
        } else {
          const r = scaleFallback(e, s);
          out.capped += r.capped;
          if (r.touched) out.count += 1;
        }
      }
    }
    return out;
  };

  const editParams = (engine, ownerId, effectId, mutator) => {
    const owner = getOwner(engine, ownerId);
    const i = owner ? findIndex(owner, effectId) : -1;
    if (i < 0 || typeof mutator !== 'function') return { changed: false };
    const e = owner.effects[i];
    if (e.locked) return { changed: false, blocked: 'effect-locked' };
    const before = JSON.stringify(e.params);
    const returned = mutator(e.params, e);
    if (returned && typeof returned === 'object') e.params = returned;
    const reg = registry();
    if (reg && typeof reg.normalize === 'function') {
      const n = reg.normalize(e);
      if (n && n !== e) { e.params = n.params; if (n.seed !== undefined) e.seed = n.seed; }
    }
    return { changed: JSON.stringify(e.params) !== before };
  };

  const changeType = (engine, ownerId, effectId, typeArg, subtypeArg) => {
    const owner = getOwner(engine, ownerId);
    const i = owner ? findIndex(owner, effectId) : -1;
    if (i < 0) return { carried: false, changed: false };
    const e = owner.effects[i];
    if (e.locked) return { carried: false, changed: false, blocked: 'effect-locked' };
    const { type, subtype } = parseType(typeArg, subtypeArg);
    const fresh = defaultParams(type, subtype);
    if (type === e.type && type === 'mirror') {
      e.params = Object.assign({}, e.params, { mirrors: fresh.mirrors });
      return { carried: true, changed: true };
    }
    if (type === e.type) return { carried: true, changed: false };
    const same = categoryOf(type) && categoryOf(type) === categoryOf(e.type);
    const next = fresh;
    if (same) {
      for (const k of Object.keys(next)) {
        if (k in e.params && typeof e.params[k] === typeof next[k]) next[k] = clone(e.params[k]);
      }
    }
    e.type = type;
    e.params = next;
    if (usesSeed(type) && e.seed === undefined) e.seed = 0;
    return { carried: !!same, changed: true };
  };


  // Apply Mirror to several owners at once (spec 3.3): wrap them in a new group named
  // "Mirror group N" and give that group one Mirror effect, so they share one axis.
  // Center is 'layer' (the group's base-geometry center). The new group sits after the
  // last selected owner in the layer order, under their common parent (else at the root).
  const wrapInMirrorGroup = (engine, ids, subtype = 'line') => {
    const owners = uniqueOwners(engine, ids);
    if (owners.length < 2) return { groupId: null };
    const Layer = Vectura.Layer;
    const layers = engine.layers;
    if (!Layer || !Array.isArray(layers)) return { groupId: null };
    const gen = typeof Vectura.generateId === 'function' ? Vectura.generateId : () => `g${Date.now().toString(36)}${Math.floor(Math.random() * 1e6).toString(36)}`;
    const used = new Set(layers.map((l) => l.name));
    let n = 1;
    while (used.has(`Mirror group ${n}`)) n += 1;
    const groupId = gen();
    const group = new Layer(groupId, 'group', `Mirror group ${n}`);
    group.isGroup = true;
    group.groupType = 'group';
    group.groupCollapsed = false;
    group.visible = true;
    const parents = new Set(owners.map((o) => o.parentId || null));
    group.parentId = parents.size === 1 ? [...parents][0] : null;
    const maxIndex = Math.max(...owners.map((o) => layers.indexOf(o)));
    owners.forEach((o) => { o.parentId = groupId; });
    layers.splice(maxIndex + 1, 0, group);
    const effect = makeEffect('mirror', { subtype });
    effect.params.center = 'layer';
    group.effects = [effect];
    group.effectsEnabled = true;
    group.effectsCollapsed = false;
    engine.activeLayerId = groupId;
    return { groupId, effectId: effect.id, added: [{ ownerId: groupId, effectId: effect.id, index: 0 }], wrapped: owners.map((o) => o.id) };
  };

  // ---- targets and locks ---------------------------------------------------------
  const isSceneNode = (l) => l && (l.type === 'scene3d' || l.type === 'sceneGroup3d' || l.type === 'object3d' || l.type === 'booleanGroup3d');
  const ancestorsOf = (engine, owner) => {
    const out = [];
    let cur = parentOf(engine, owner);
    let guard = 0;
    while (cur && guard < 256) { out.push(cur); cur = parentOf(engine, cur); guard += 1; }
    return out;
  };
  const isUnsupported = (engine, owner) => isSceneNode(owner) || ancestorsOf(engine, owner).some(isSceneNode);

  const resolveTargets = (engine, ids, { isLocked } = {}) => {
    const out = { ok: [], locked: [], skippedNested: [], unsupported: [] };
    const owners = uniqueOwners(engine, ids);
    const selected = new Set(owners.map((o) => o.id));
    for (const owner of owners) {
      if (ancestorsOf(engine, owner).some((a) => selected.has(a.id))) { out.skippedNested.push(owner.id); continue; }
      if (isUnsupported(engine, owner)) { out.unsupported.push(owner.id); continue; }
      if (typeof isLocked === 'function' && isLocked(owner.id)) { out.locked.push(owner.id); continue; }
      out.ok.push(owner.id);
    }
    return out;
  };

  // Layer or group lock for effect commands: self, or a locked ancestor unless
  // that ancestor is a mask (same rule as the Layers panel _lvlEffLocked).
  const makeIsLocked = (engine, lockedIds) => (id) => {
    const set = lockedIds || new Set();
    if (set.has(id)) return true;
    let l = getOwner(engine, id);
    let guard = 0;
    while (l && l.parentId && guard < 256) {
      const parent = getOwner(engine, l.parentId);
      if (set.has(l.parentId) && !(parent && parent.mask && parent.mask.enabled)) return true;
      l = parent;
      guard += 1;
    }
    return false;
  };

  const subtreeOf = (engine, id) => {
    const root = getOwner(engine, id);
    if (!root) return [];
    const out = [root];
    for (const l of engine.layers || []) {
      if (l !== root && ancestorsOf(engine, l).includes(root)) out.push(l);
    }
    return out;
  };
  // Some effect in the subtree is enabled and its owner's master is on.
  const hasEnabledEffects = (engine, id) => subtreeOf(engine, id)
    .some((o) => o.effectsEnabled !== false && listOf(o).some((e) => e.enabled !== false));
  const effectCount = (engine, id) => {
    const o = getOwner(engine, id);
    return o ? listOf(o).length : 0;
  };

  Vectura.EffectsOps = Object.assign(Vectura.EffectsOps || {}, {
    newId,
    makeEffect,
    isDefault,
    defaultParams,
    getOwner,
    addEffect,
    removeEffect,
    duplicateEffect,
    reorderEffect,
    moveEffect,
    moveAllEffects,
    moveEffectsToParent,
    setEffectEnabled,
    setEffectLocked,
    setMasterEnabled,
    resetEffect,
    clearEffects,
    copyList,
    copyOne,
    paste,
    scaleEffects,
    editParams,
    changeType,
    resolveTargets,
    makeIsLocked,
    hasEnabledEffects,
    effectCount,
    subtreeOf,
    wrapInMirrorGroup,
  });
})();
