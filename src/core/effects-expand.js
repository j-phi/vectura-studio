/*
 * Vectura Studio - Expand effects into real geometry (Vectura.EffectsExpand).
 *
 * expandOwner(engine, ownerId) bakes the effected output of a layer or group
 * into plain shape layers (spec 1.6, D13):
 *   - Layer: its own list is baked. The layer becomes a shape layer whose
 *     sourcePaths are the current effected output in document space, with the
 *     transform reset (it is already applied). Name, pen, fills and mask stay.
 *     Parent group effects still apply afterwards (they are not baked).
 *   - Group: every descendant leaf that has an active effect of its own or an
 *     active group effect above it bakes its FINAL output, group effects
 *     included. Every effects list inside the group (the group's own too) is
 *     emptied. A morph group keeps its own list (it runs on the blend, not on a
 *     leaf), but its descendants still bake.
 *   - Mirror: after baking, each enabled mirror effect re-joins the path pairs
 *     that meet on its axes (Modifiers.joinLayersAtMirrorAxes), so expanding
 *     adds no pen lifts.
 * Pure data mutation: it never pushes history and never renders. The caller
 * (UI.EffectsCommands) wraps it in one undo step and regenerates; the baked
 * layers are generated here so the engine's raw cache is replaced.
 */
(() => {
  const Vectura = (window.Vectura = window.Vectura || {});

  const clonePath = (path) => {
    if (!Array.isArray(path)) return path;
    const out = path.map((pt) => ({ ...pt }));
    if (path.meta) out.meta = JSON.parse(JSON.stringify(path.meta));
    return out;
  };
  const clonePaths = (paths) => (paths || []).map(clonePath);

  const active = (owner) => !!owner && owner.effectsEnabled !== false
    && (owner.effects || []).some((e) => e && e.enabled !== false);

  const inScene = (engine, layer) => (typeof engine._inSceneTree === 'function' ? engine._inSceneTree(layer) : false);

  // Group chain above a leaf, innermost first (stops below a morph ancestor).
  const chainOf = (engine, leaf) => (typeof engine.getGroupEffectChain === 'function' ? engine.getGroupEffectChain(leaf) : []);

  // The leaf's final geometry: its own effected output (layer.paths) run through the
  // group effects above it. A masked leaf's group effects run after the mask is built,
  // so the unmasked source is moved by the whole chain here.
  const finalPaths = (engine, leaf) => {
    let out = clonePaths(leaf.paths);
    const chain = chainOf(engine, leaf).filter((e) => active(e.group));
    if (!chain.length) return out;
    if (leaf.mask && leaf.mask.enabled) {
      if (typeof engine._drawnGroupInput === 'function') out = engine._drawnGroupInput(leaf, out);
      chain.forEach((e) => { out = engine._applyGroupEffectList(out, e.group); });
      return out;
    }
    out = engine._applyGroupEffectsForLeaf(leaf, out, 'inside');
    out = engine._applyGroupEffectsForLeaf(leaf, out, 'outside');
    return out;
  };

  // Re-join path pairs that meet on a mirror effect's axes, in that effect's frame.
  const joinMirrorAxes = (engine, owner, paths) => {
    const M = Vectura.Modifiers;
    if (!M || typeof M.joinLayersAtMirrorAxes !== 'function' || !active(owner)) return { paths, joined: 0 };
    const mirrors = owner.effects.filter((e) => e && e.type === 'mirror' && e.enabled !== false);
    if (!mirrors.length) return { paths, joined: 0 };
    const frame = typeof engine.getEffectFrame === 'function' ? engine.getEffectFrame(owner) : null;
    if (!frame || !frame.ctx) return { paths, joined: 0 };
    let current = paths;
    let joined = 0;
    mirrors.forEach((fx) => {
      const p = fx.params || {};
      const a = (p.center === 'page' ? frame.ctx.pageAnchor : frame.ctx.anchor) || frame.ctx.anchor || { x: 0, y: 0 };
      const bounds = { width: 2 * a.x, height: 2 * a.y };
      const local = current.map((path) => {
        if (!Array.isArray(path)) return path;
        const q = path.map((pt) => frame.toLocal(pt));
        if (path.meta) q.meta = path.meta;
        return q;
      });
      const layers = local.map((path, i) => ({ id: i, sourcePaths: [path] }));
      const out = M.joinLayersAtMirrorAxes(layers, { type: 'mirror', enabled: true, mirrors: p.mirrors || [] }, bounds);
      if (!out || out.length >= current.length) return;
      const next = [];
      out.forEach((layer) => {
        const src = layer.sourcePaths[0];
        const i = local.indexOf(src);
        if (i >= 0) { next.push(current[i]); return; }
        const doc = src.map((pt) => frame.toDoc(pt));
        if (src.meta) doc.meta = src.meta;
        next.push(doc);
      });
      joined += current.length - next.length;
      current = next;
    });
    return { paths: current, joined };
  };

  const factoryShapeParams = (old) => {
    const f = Vectura.factoryParams;
    const base = typeof f === 'function' ? f('shape') : {};
    return {
      ...base,
      seed: 0,
      posX: 0,
      posY: 0,
      scaleX: 1,
      scaleY: 1,
      rotation: 0,
      curves: old && old.curves === true,
      smoothing: 0,
      simplify: 0,
    };
  };

  const clearList = (layer) => {
    const had = (layer.effects || []).length;
    layer.effects = [];
    layer.effectsEnabled = true;
    layer.effectsCollapsed = false;
    delete layer._fxCache;
    delete layer._fxPrep;
    delete layer._fxGPrep;
    delete layer.fxFrame;
    delete layer._fxFrameCache;
    return had;
  };

  const expandOwner = (engine, ownerId) => {
    const empty = { ownerId, expanded: [], cleared: 0, joined: 0 };
    const owner = engine && (engine.layers || []).find((l) => l && l.id === ownerId);
    if (!owner || inScene(engine, owner)) return empty;

    const groups = owner.isGroup ? [owner, ...engine.getLayerDescendants(owner.id).filter((l) => l.isGroup)] : [];
    const leaves = owner.isGroup
      ? engine.getLayerDescendants(owner.id).filter((l) => !l.isGroup && !inScene(engine, l))
      : [owner];
    const wasHidden = engine.effectsHidden === true;
    if (wasHidden) engine.effectsHidden = false;
    try {
      // 1. Decide which leaves have effects to bake, and make sure their paths are current.
      const targets = leaves.filter((leaf) => leaf.type !== 'compound'
        && (active(leaf) || chainOf(engine, leaf).some((e) => active(e.group))));
      targets.forEach((leaf) => {
        if (wasHidden || !leaf.paths || !leaf.paths.length || leaf._pathsFromDraft) engine.generate(leaf.id, { fastPreview: false, skipDisplay: true });
      });
      if (wasHidden && typeof engine.computeAllDisplayGeometry === 'function') engine.computeAllDisplayGeometry();

      // 2. Compute every final geometry before mutating anything (group contexts read the base).
      const baked = targets.map((leaf) => {
        let paths = finalPaths(engine, leaf);
        let joined = 0;
        const owners = [leaf, ...chainOf(engine, leaf).map((e) => e.group)];
        owners.forEach((o) => {
          const r = joinMirrorAxes(engine, o, paths);
          paths = r.paths;
          joined += r.joined;
        });
        return { leaf, paths, joined };
      });

      // 3. Mutate: leaves become shape layers; lists empty.
      let cleared = 0;
      let joinedTotal = 0;
      baked.forEach(({ leaf, paths, joined }) => {
        const oldType = leaf.type;
        const oldParams = leaf.params || {};
        leaf.sourcePaths = paths;
        leaf.type = 'shape';
        leaf.params = factoryShapeParams(oldParams);
        if (oldType !== 'shape') leaf.params.expandedFrom = oldType;
        else if (oldParams.expandedFrom) leaf.params.expandedFrom = oldParams.expandedFrom;
        leaf.helperPaths = null;
        cleared += clearList(leaf);
        joinedTotal += joined;
        delete leaf._fxRaw;
      });
      groups.forEach((g) => {
        if (g.modifier && g.modifier.type === 'morph') return;
        cleared += clearList(g);
      });
      // Leaves without bakeable output but with a list (e.g. disabled only) are cleared too.
      leaves.forEach((leaf) => { if (!baked.some((b) => b.leaf === leaf) && (leaf.effects || []).length && leaf.type !== 'compound') cleared += clearList(leaf); });

      baked.forEach(({ leaf }) => engine.generate(leaf.id, { skipDisplay: true }));
      return { ownerId, expanded: baked.map((b) => b.leaf.id), cleared, joined: joinedTotal };
    } finally {
      if (wasHidden) engine.effectsHidden = true;
    }
  };

  Vectura.EffectsExpand = Object.assign(Vectura.EffectsExpand || {}, { expandOwner });
})();
