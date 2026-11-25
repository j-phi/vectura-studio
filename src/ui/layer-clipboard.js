/*
 * Vectura Studio - Layer cut, copy and paste (Vectura.UI.LayerClipboard).
 *
 * An in-memory layer clipboard (the system clipboard is never used). Copy and
 * cut snapshot the selected layers with their whole subtrees (effects included);
 * paste clones the snapshot with fresh layer ids and fresh effect ids and puts
 * the copies directly above the primary selection, in place (0 mm offset), as
 * ONE undo step. Cut is copy plus delete, also one undo step.
 *
 * Nested selection: when a layer and one of its ancestors are both selected,
 * only the ancestor is copied (its subtree already contains the descendant).
 * Locked layers (own lock or an ancestor's) cannot be cut.
 *
 * Keyboard: shortcuts.js calls handleKey(); it never acts while focus is in a
 * text field or while the canvas text editor is active, so copying text never
 * copies layers.
 */
(() => {
  const G = (typeof window !== 'undefined' ? window : globalThis);
  const Vectura = (G.Vectura = G.Vectura || {});
  Vectura.UI = Vectura.UI || {};

  const clipboard = { layers: [], rootIds: [], at: 0 };

  const Ops = () => Vectura.EffectsOps || null;
  const MT = () => (Vectura.EFFECTS_UI && Vectura.EFFECTS_UI.menus) || {};
  const fmt = (tpl, vars) => (Vectura.EFFECTS_UI && Vectura.EFFECTS_UI.format ? Vectura.EFFECTS_UI.format(tpl, vars) : tpl);

  const isEditableTarget = (target) => !!(target && (
    target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT' || target.isContentEditable
  ));

  const textEditing = (ui) => {
    const te = ui && ui.app && ui.app.textEdit;
    return !!(te && typeof te.isActive === 'function' && te.isActive());
  };

  // Selected ids with descendants of other selected ids removed (document order).
  const topLevelSelection = (ui) => {
    const engine = ui && ui.app && ui.app.engine;
    if (!engine) return [];
    const sel = new Set(Array.from((ui.app.renderer && ui.app.renderer.selectedLayerIds) || []));
    if (!sel.size && engine.activeLayerId) sel.add(engine.activeLayerId);
    const byId = new Map((engine.layers || []).map((l) => [l.id, l]));
    const hasSelectedAncestor = (l) => {
      let cur = l && l.parentId ? byId.get(l.parentId) : null;
      let guard = 0;
      while (cur && guard++ < 64) {
        if (sel.has(cur.id)) return true;
        cur = cur.parentId ? byId.get(cur.parentId) : null;
      }
      return false;
    };
    return (engine.layers || []).filter((l) => sel.has(l.id) && !hasSelectedAncestor(l)).map((l) => l.id);
  };

  const subtreeOf = (engine, rootId) => {
    const ids = new Set([rootId]);
    let grew = true;
    while (grew) {
      grew = false;
      (engine.layers || []).forEach((l) => {
        if (l.parentId && ids.has(l.parentId) && !ids.has(l.id)) { ids.add(l.id); grew = true; }
      });
    }
    return (engine.layers || []).filter((l) => ids.has(l.id));
  };

  const isLocked = (ui, id) => {
    const O = Ops();
    if (!O || !O.makeIsLocked) return !!(ui.layerLockedIds && ui.layerLockedIds.has(id));
    return !!O.makeIsLocked(ui.app.engine, ui.layerLockedIds || new Set())(id);
  };

  const canCopy = (ui) => topLevelSelection(ui).length > 0;
  const canCut = (ui) => {
    const ids = topLevelSelection(ui);
    return ids.length > 0 && ids.every((id) => !isLocked(ui, id));
  };
  const hasClipboard = () => clipboard.layers.length > 0;

  const snapshot = (ui) => {
    const engine = ui.app.engine;
    const roots = topLevelSelection(ui);
    const layers = [];
    roots.forEach((rootId) => {
      subtreeOf(engine, rootId).forEach((src) => {
        const copy = engine._cloneLayerShallow(src, src.id, src.name);
        copy.parentId = src.id === rootId ? null : src.parentId;
        copy._clipRoot = src.id === rootId;
        layers.push(copy);
      });
    });
    return { layers, roots };
  };

  const describe = (n) => (Vectura.EFFECTS_UI && Vectura.EFFECTS_UI.plural ? Vectura.EFFECTS_UI.plural(n, 'layer') : `${n} layers`);

  const toast = (message) => {
    const Toast = Vectura.UI.overlays && Vectura.UI.overlays.Toast;
    if (Toast && typeof Toast.show === 'function') Toast.show({ message, duration: 3000 });
  };

  const copy = (ui, { quiet = false } = {}) => {
    if (!ui || !ui.app || !ui.app.engine || !canCopy(ui)) return { ok: false };
    const snap = snapshot(ui);
    clipboard.layers = snap.layers;
    clipboard.rootIds = snap.roots.slice();
    clipboard.at = Date.now();
    if (!quiet) toast(fmt((MT().toasts || {}).copied || 'Copied {what}', { what: describe(snap.roots.length) }));
    return { ok: true, count: snap.roots.length };
  };

  const cut = (ui) => {
    if (!ui || !ui.app || !ui.app.engine || !canCut(ui)) return { ok: false };
    const app = ui.app;
    const engine = app.engine;
    const snap = snapshot(ui);
    if (app.pushHistory) app.pushHistory();
    const token = app.history ? app.history[app.history.length - 1] : null;
    clipboard.layers = snap.layers;
    clipboard.rootIds = snap.roots.slice();
    clipboard.at = Date.now();
    snap.roots.forEach((id) => {
      ui.unlockMirrorChildrenOnDelete?.(id);
      engine.removeLayer(id);
    });
    if (app.renderer) {
      const next = engine.activeLayerId;
      app.renderer.setSelection(next ? [next] : [], next);
    }
    ui.renderLayers?.();
    app.render?.();
    const label = fmt((MT().toasts || {}).cut || 'Cut {what}', { what: describe(snap.roots.length) });
    if (typeof ui.notifyUndoable === 'function') ui.notifyUndoable(label, token);
    else toast(label);
    return { ok: true, count: snap.roots.length };
  };

  const uniqueName = (taken, base) => {
    let name = base;
    let n = 1;
    while (taken.has(name)) { n += 1; name = n === 2 ? `${base} Copy` : `${base} Copy ${n - 1}`; }
    taken.add(name);
    return name;
  };

  const paste = (ui) => {
    if (!ui || !ui.app || !ui.app.engine || !hasClipboard()) return { ok: false };
    const app = ui.app;
    const engine = app.engine;
    const renderer = app.renderer;
    const generateId = (Vectura.Utils && Vectura.Utils.generateId) || Vectura.generateId;
    if (typeof generateId !== 'function' || typeof engine._cloneLayerShallow !== 'function') return { ok: false };
    // Anchor: the primary selection (else the active layer); pasted directly above its subtree.
    const primaryId = (renderer && renderer.selectedLayerId) || engine.activeLayerId || null;
    const primary = primaryId ? engine.getLayerById(primaryId) : null;
    if (primary && isLocked(ui, primary.id)) return { ok: false, reason: 'locked' };
    if (app.pushHistory) app.pushHistory();
    const idMap = new Map();
    const taken = new Set((engine.layers || []).map((l) => l.name));
    const copies = clipboard.layers.map((src) => {
      const id = generateId();
      idMap.set(src.id, id);
      return { src, copy: engine._cloneLayerShallow(src, id, uniqueName(taken, src.name)) };
    });
    const parentOfRoots = primary ? (primary.parentId ?? null) : null;
    copies.forEach(({ src, copy }) => {
      copy.parentId = src._clipRoot ? parentOfRoots : (idMap.get(src.parentId) ?? null);
      if (copy.compound && Array.isArray(copy.compound.childIds)) copy.compound.childIds = copy.compound.childIds.map((c) => idMap.get(c) ?? c);
      if (copy.mask && Array.isArray(copy.mask.sourceIds)) copy.mask.sourceIds = copy.mask.sourceIds.map((c) => idMap.get(c) ?? c);
    });
    let at = engine.layers.length;
    if (primary) {
      const sub = new Set(subtreeOf(engine, primary.id).map((l) => l.id));
      let maxIdx = -1;
      engine.layers.forEach((l, i) => { if (sub.has(l.id)) maxIdx = i; });
      at = maxIdx + 1;
    }
    engine.layers.splice(at, 0, ...copies.map((c) => c.copy));
    const rootIds = copies.filter((c) => c.src._clipRoot).map((c) => idMap.get(c.src.id));
    engine.activeLayerId = rootIds[rootIds.length - 1] || null;
    engine.computeAllDisplayGeometry?.();
    if (renderer && typeof renderer.setSelection === 'function') renderer.setSelection(rootIds, engine.activeLayerId);
    ui.renderLayers?.();
    app.render?.();
    toast(fmt((MT().toasts || {}).pasted || 'Pasted {what}', { what: describe(rootIds.length) }));
    return { ok: true, ids: rootIds, count: rootIds.length };
  };

  // Keydown entry. Returns true when the key was handled (caller preventDefaults).
  const handleKey = (ui, e) => {
    const primary = e.metaKey || e.ctrlKey;
    if (!primary || e.altKey || e.shiftKey) return false;
    const key = String(e.key || '').toLowerCase();
    if (key !== 'c' && key !== 'x' && key !== 'v') return false;
    if (isEditableTarget(e.target) || textEditing(ui)) return false;
    // A text selection on the page (Help, labels) is the user's to copy.
    if (key === 'c' && typeof G.getSelection === 'function') {
      const s = G.getSelection();
      if (s && !s.isCollapsed && String(s).length) return false;
    }
    if (key === 'c') return copy(ui).ok;
    if (key === 'x') return cut(ui).ok;
    return paste(ui).ok;
  };

  Vectura.UI.LayerClipboard = Object.assign(Vectura.UI.LayerClipboard || {}, {
    copy, cut, paste, canCopy, canCut, hasClipboard, handleKey, isEditableTarget, topLevelSelection,
    _state: clipboard,
    _reset() { clipboard.layers = []; clipboard.rootIds = []; },
  });
})();
