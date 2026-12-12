/*
 * Vectura Studio — Layer right-click context menu (Phase 3 closure).
 *
 * Composes `window.Vectura.UI.overlays.Menu` to add a per-row context menu
 * to the layer list (`#layer-list`). Items map to existing engine/UI
 * actions; no new engine surface is introduced.
 *
 * Public API:
 *   window.Vectura.UI.Menus.LayerContext.bind(deps)
 *     deps: { getEl }
 *   window.Vectura.UI.Menus.LayerContext.attach(uiInstance)
 *     Hooks the contextmenu event on #layer-list. Idempotent — safe to call
 *     after every renderLayers().
 *
 * The menu is owned by the module (singleton) and reused across opens.
 *
 * Items (only those applicable to the clicked layer are enabled):
 *   - Rename       → focus the existing inline name field
 *   - Duplicate    → engine.duplicateLayer(id)
 *   - Delete       → engine.removeLayer(id)
 *   - Toggle visibility → cascades visible flag (matches the eye-icon click)
 *   - Toggle lock  → adds/removes id from ui.layerLockedIds
 *   - Expand into group → ui.expandLayer(layer)  [for non-shape, non-group]
 *
 * Compile gate at tests/unit/menus/layer-context-compile.test.js.
 * Integration coverage at tests/integration/menus/layer-context.test.js.
 */
(() => {
  'use strict';
  const G = (typeof window !== 'undefined' ? window : globalThis);
  const Vectura = (G.Vectura = G.Vectura || {});
  const UI = (Vectura.UI = Vectura.UI || {});
  UI.Menus = UI.Menus || {};

  let DEPS = null;
  let _menu = null;
  let _attached = false;
  let _attachedListEl = null;

  const requireDeps = (name) => {
    if (!DEPS) {
      throw new Error(`LayerContextMenu.${name} invoked before bind(deps) — load order broken`);
    }
    return DEPS;
  };

  const _findLayer = (ui, id) => {
    if (!ui || !ui.app || !ui.app.engine) return null;
    const layers = ui.app.engine.layers || [];
    return layers.find((l) => l && l.id === id) || null;
  };

  // Scene-tree Increment C — is this layer a scene GROUP (the three container
  // invariants Increment B gates on)?
  const _isSceneGroup = (layer) =>
    !!(layer && layer.type === 'scene3d' && layer.isGroup && layer.containerRole === 'scene');

  // The shapes a scene group can add. Order + labels MIRROR the scene panel's
  // PRIMITIVES shelf (src/ui/panels/scene3d-panel.js: SHELF_PRIMS + MORE_PRIMS);
  // every value is a key of the engine's OBJECT3D_PRIMITIVE_DEFAULTS, which is
  // what addObjectToScene seeds the new object3d child's param bag from. `box`
  // and `solid` keep their original menu keys so existing callers/tests hold.
  const SCENE_ADD_SHAPES = [
    { prim: 'box', key: 'scene-add-object', label: 'Box' },
    { prim: 'sphere', label: 'Sphere' },
    { prim: 'cylinder', label: 'Cylinder' },
    { prim: 'torus', label: 'Torus' },
    { prim: 'cone', label: 'Cone' },
    { prim: 'plane', label: 'Plane' },
    // ellipsoid + pyramid have full creation defaults and inspector controls but
    // were absent here, so the layer menu could not add them — the ctxbar Shape
    // flyout and the panel shelf now list the same 12.
    { prim: 'ellipsoid', label: 'Ellipsoid' },
    { prim: 'superellipsoid', label: 'Superellipsoid' },
    { prim: 'torusKnot', label: 'Torus Knot' },
    { prim: 'capsule', label: 'Capsule' },
    { prim: 'pyramid', label: 'Pyramid' },
    { prim: 'solid', key: 'scene-add-solid', label: 'Polyhedron' },
  ];
  const _shapeKey = (entry) => entry.key || `scene-add-prim:${entry.prim}`;
  // Resolve a menu key back to the primitive addObjectToScene should build.
  const _primitiveForKey = (key) => {
    const hit = SCENE_ADD_SHAPES.find((s) => _shapeKey(s) === key);
    return hit ? hit.prim : null;
  };

  // The object3d leaves eligible to be fused into a boolean group: the current
  // multi-selection (or the clicked row) restricted to plain object3d layers
  // that share ONE scene-group parent (not already inside a boolean group —
  // Increment B collects direct object3d children only, no boolean nesting yet).
  const _booleanOperands = (ui, layer) => {
    const engine = ui && ui.app && ui.app.engine;
    if (!engine) return [];
    const sel = (ui.app.renderer && ui.app.renderer.selectedLayerIds) || new Set();
    let ids = Array.from(sel);
    if (layer && layer.id && !ids.includes(layer.id)) ids = [layer.id];
    const objs = ids
      .map((id) => engine.getLayerById && engine.getLayerById(id))
      .filter((l) => l && l.type === 'object3d');
    if (objs.length < 2) return [];
    const parentId = objs[0].parentId;
    if (!objs.every((o) => o.parentId === parentId)) return [];
    const parent = engine.getLayerById && engine.getLayerById(parentId);
    if (!_isSceneGroup(parent)) return []; // operands must sit loose under a scene
    return objs.map((o) => o.id);
  };

  // TUX-037 — the one delete path for the row strip, group strip and ⋯ / right-click
  // menu. Name is captured BEFORE removal; the token is the history snapshot this delete
  // pushed, so the Undo toast can refuse to run once a later edit sits above it.
  const _deleteLayerWithUndo = (ui, layer) => {
    const app = ui.app;
    const name = layer.name || 'layer';
    if (app.pushHistory) app.pushHistory();
    const token = app.history ? app.history[app.history.length - 1] : null;
    ui.unlockMirrorChildrenOnDelete?.(layer.id);
    app.engine.removeLayer(layer.id);
    ui.renderLayers && ui.renderLayers();
    app.render && app.render();
    ui.notifyUndoable?.(`Deleted "${name}"`, token);
  };

  // Convert one legacy Mirror container to a group effect (spec 3.6.3). One history step; the toast
  // says when nested mirrors now run inside out and the result moved. Undo restores the container.
  const _CONVERT_COPY = {
    done: 'Converted to a group effect.',
    changed: 'Converted. The result changed because nested mirrors now run inside out.',
    undo: 'Undo convert to group effect',
  };
  const _convertLegacyMirror = (ui, layer) => {
    const app = ui.app;
    const engine = app && app.engine;
    if (!engine || typeof engine.convertLegacyMirror !== 'function') return;
    const copy = { ..._CONVERT_COPY, ...((Vectura.EFFECTS_UI && Vectura.EFFECTS_UI.legacyMirror && Vectura.EFFECTS_UI.legacyMirror.convert) || {}) };
    if (app.pushHistory) app.pushHistory();
    const token = app.history ? app.history[app.history.length - 1] : null;
    ui.unlockMirrorChildrenOnDelete?.(layer.id);
    const res = engine.convertLegacyMirror(layer.id);
    if (!res || !res.ok) return;
    ui.renderLayers && ui.renderLayers();
    ui.buildControls && ui.buildControls();
    app.render && app.render();
    app.updateStats && app.updateStats();
    const label = res.changed ? copy.changed : copy.done;
    const Toast = Vectura.UI && Vectura.UI.overlays && Vectura.UI.overlays.Toast;
    if (Toast && Toast.undoable) Toast.undoable({ app, label, token, ariaLabel: copy.undo });
  };

  // ── TUX-012 — shared row-action list ──────────────────────────────────────
  // ONE list feeds both the inline `.lvl-acts` / `.lvl-grp-acts` strips in
  // layers-panel.js (desktop) and the ⋯ menu (touch + right-click). Every run
  // body here is the body the inline strip used before the list existed.
  // `masked` rows (masked-v2 cards) show the mask toggle when they are an enabled mask source (so a
  // middle level can be released) or can be one (closed silhouette, so a released level can be re-masked).
  const rowActions = (ui, layer, opts = {}) => {
    const out = [];
    if (!ui || !layer || !ui.app || !ui.app.engine) return out;
    const engine = ui.app.engine;
    const renderer = ui.app.renderer;
    const I = () => ui._LVL_I || {};
    const icon = (name, fallback) => () => {
      const set = I();
      const fn = set[name] || (fallback && set[fallback]);
      return typeof fn === 'function' ? fn.call(set) : '';
    };
    const add = (key, label, title, cls, iconFn, run) => out.push({ key, label, title, cls, icon: iconFn, run });
    const rerender = () => { ui.renderLayers(); ui.app.render(); };
    const select = (id) => { if (id) { renderer?.setSelection?.([id], id); engine.setActiveLayerId?.(id); } };
    const parent = layer.parentId ? engine.getLayerById?.(layer.parentId) : null;
    const masked = opts.masked != null
      ? !!opts.masked
      : !!(parent && parent.mask && parent.mask.enabled && parent.maskCapabilities && parent.maskCapabilities.canSource);

    if (layer.isGroup) {
      if (layer.groupType === 'scene' && typeof engine.addObjectToScene === 'function') {
        add('scene-add-object', 'Add box', 'Add box (right-click for more shapes)', 'lvl-add-object', icon('grpPlus'), () => {
          if (ui.app.pushHistory) ui.app.pushHistory();
          const oid = engine.addObjectToScene(layer.id);
          select(oid);
          rerender();
        });
        if (typeof engine.addLightToScene === 'function') {
          add('scene-add-light', 'Add light', 'Add light', 'lvl-add-light', icon('sceneLight3d', 'grpPlus'), () => {
            if (ui.app.pushHistory) ui.app.pushHistory();
            const lid = engine.addLightToScene(layer.id, 'directional');
            select(lid);
            rerender();
          });
        }
        if (typeof engine.addGroundToScene === 'function') {
          const hasGround = engine.getLayerDescendants?.(layer.id)?.some((l) => l && l.type === 'sceneGround3d');
          if (!hasGround) {
            add('scene-add-ground', 'Add ground', 'Add ground', 'lvl-add-ground', icon('sceneGround3d', 'grpPlus'), () => {
              if (ui.app.pushHistory) ui.app.pushHistory();
              const gid = engine.addGroundToScene(layer.id);
              select(gid);
              rerender();
            });
          }
        }
      }
      if (layer.groupType === 'modifier') {
        add('expand-modifier', 'Expand to folder', 'Expand to folder', '', icon('expand'), () => {
          if (ui.app.pushHistory) ui.app.pushHistory();
          engine.expandModifierLayer(layer.id);
          rerender();
        });
      }
      add('ungroup', 'Ungroup', 'Ungroup (⌘⇧G)', '', icon('ungroup'), () => {
        if (ui.app.pushHistory) ui.app.pushHistory();
        ui.unlockMirrorChildrenOnDelete?.(layer.id);
        const kids = (engine.layers || []).filter((l) => l.parentId === layer.id);
        kids.forEach((l) => { l.parentId = layer.parentId ?? null; });
        engine.removeLayer(layer.id);
        renderer.setSelection(kids.map((l) => l.id), kids[0]?.id);
        rerender();
      });
      add('duplicate', 'Duplicate', 'Duplicate group', '', icon('dup'), () => {
        if (ui.app.pushHistory) ui.app.pushHistory();
        engine.duplicateLayer(layer.id);
        rerender();
      });
      add('delete', 'Delete', 'Delete group', 'del', icon('trash'), () => _deleteLayerWithUndo(ui, layer));
      return out;
    }

    const isSrcNow = !!(layer.mask && layer.mask.enabled);
    // Masked rows show the toggle too when they can be a mask source (a released middle level
    // of a nested mask must be re-maskable); non-silhouette rows still hide it.
    if (isSrcNow || (layer.maskCapabilities && layer.maskCapabilities.canSource)) {
      const isSrc = isSrcNow;
      add('mask-toggle', isSrc ? 'Remove clipping mask' : 'Make clipping mask',
        isSrc ? 'Remove clipping mask (click to deactivate)' : 'Make clipping mask — clips layer below',
        'mask-btn' + (isSrc ? ' is-src' : ''),
        icon(isSrc ? 'maskSrcActive' : 'maskSrc'),
        () => {
          const allLayers = engine.layers || [];
          if (ui.app.pushHistory) ui.app.pushHistory();
          if (isSrc) {
            // Release: the masked children move to the mask's own parent (also for a middle level
            // of a nested mask, which then becomes a plain masked child of its own source). The
            // former mask is re-seated directly above its released children so a later
            // "Make clipping mask" has the same layer below it and the round trip works.
            const kids = allLayers.filter((c) => c.parentId === layer.id);
            const blockIds = new Set();
            kids.forEach((c) => {
              blockIds.add(c.id);
              (engine.getLayerDescendants?.(c.id) || []).forEach((d) => blockIds.add(d.id));
            });
            kids.forEach((c) => { c.parentId = layer.parentId ?? null; });
            layer.mask.enabled = false;
            if (kids.length) {
              const rest = allLayers.filter((c) => c !== layer);
              const at = rest.findIndex((c) => blockIds.has(c.id));
              if (at >= 0) {
                rest.splice(at, 0, layer);
                engine.reorderLayers?.(rest);
                ui.normalizeGroupOrder?.();
              }
            }
          } else {
            const sibs = allLayers.filter((s) => (s.parentId ?? null) === (layer.parentId ?? null));
            const idx = sibs.indexOf(layer);
            if (idx < sibs.length - 1) {
              ui.assignLayersToParent(layer.id, [sibs[idx + 1]], { captureHistory: false });
            }
            layer.mask.enabled = true;
          }
          engine.computeAllDisplayGeometry?.();
          ui.renderLayers();
          ui.app.render?.();
        });
      if (isSrc) {
        const isHidden = Boolean(layer.mask && layer.mask.hideLayer);
        add('mask-outline', isHidden ? 'Show mask layer outline' : 'Hide mask layer outline',
          isHidden ? 'Show mask layer outline' : 'Hide mask layer outline',
          'mask-outline-btn' + (isHidden ? ' is-hidden' : ''),
          icon(isHidden ? 'maskOutlineHide' : 'maskOutlineShow'),
          () => {
            ui.setLayerMaskHidden(layer, !isHidden, { captureHistory: true });
            ui.renderLayers();
            ui.app.render?.();
          });
      }
    }
    // The thin light/ground scene leaves have no sub-geometry to expand into a group.
    const isSceneChildLeaf = layer.type === 'sceneLight3d' || layer.type === 'sceneGround3d';
    if (layer.type !== 'shape' && !isSceneChildLeaf) {
      add('expand-into-group', 'Expand into group', 'Expand into group', '', icon('expand'), () => ui.expandLayer?.(layer));
      add('expand-to-lines', 'Expand to lines (single layer)', 'Expand to lines (single layer)', '', icon('expand'), () => ui.expandLayerToLines?.(layer));
    }
    if (layer.type === 'shape' && Array.isArray(layer.fills) && layer.fills.length > 0) {
      const n = layer.fills.length;
      add('expand-fill', 'Expand Fill', `Expand ${n} fill${n === 1 ? '' : 's'} into a group`, '', icon('expand'),
        () => ui._lvlExpandFill(layer));
    }
    if (layer.type === 'shape' && layer.sourceFillRecord && Array.isArray(layer.paths) && layer.paths.length > 0) {
      const n = layer.paths.length;
      add('explode-fill', 'Explode Fill into paths', `Explode fill into ${n} path${n === 1 ? '' : 's'}`, '', icon('expand'),
        () => ui._lvlExplodeFill(layer));
    }
    add('duplicate', 'Duplicate', 'Duplicate (⌘D)', '', icon('dup'), () => {
      if (ui.app.pushHistory) ui.app.pushHistory();
      engine.duplicateLayer(layer.id);
      rerender();
    });
    add('delete', 'Delete', 'Delete', 'del', icon('trash'), () => _deleteLayerWithUndo(ui, layer));
    return out;
  };

  // ── Layer Effects (2C): selection, lock and copy helpers ──────────────────
  const _menuCopy = () => {
    const m = (Vectura.EFFECTS_UI && Vectura.EFFECTS_UI.menus) || {};
    return { labels: m.labels || {}, reasons: m.reasons || {}, shortcuts: m.shortcuts || {} };
  };
  const _sc = (name, fallback) => {
    const EM = UI.EffectMenus;
    const pair = _menuCopy().shortcuts[name];
    return pair && EM && EM.shortcutText ? EM.shortcutText(pair) : fallback;
  };
  // The ids a row command acts on: the whole selection when the row is part of a
  // multi-selection, else the row alone (right-click selects an unselected row first).
  const _targetIds = (ui, layer) => {
    const sel = ui && ui.app && ui.app.renderer && ui.app.renderer.selectedLayerIds;
    if (sel && typeof sel.has === 'function' && sel.has(layer.id) && sel.size > 1) return Array.from(sel);
    return [layer.id];
  };
  const _isLocked = (ui, id) => {
    const O = Vectura.EffectsOps;
    const set = (ui && ui.layerLockedIds) || new Set();
    if (O && typeof O.makeIsLocked === 'function' && ui.app && ui.app.engine) return !!O.makeIsLocked(ui.app.engine, set)(id);
    return !!(set.has && set.has(id));
  };
  // Right-click on an unselected row selects it alone (Finder, Photoshop). A selected row keeps the selection.
  // The selection state and the layer list update at once (the menu's items read the selection), so the menu opens
  // without waiting. The canvas redraw, the Algorithm/Effects controls and the formula (a full redraw plus about 1 s
  // of controls for a Petalis row) run after the menu's first frame, coalesced into one pass that is skipped when
  // the selection moved on. A menu action flushes it first (_flushControls).
  let _pendingControls = null;
  const _flushControls = () => {
    const p = _pendingControls;
    if (!p) return;
    _pendingControls = null;
    if (p.raf && typeof cancelAnimationFrame === 'function') cancelAnimationFrame(p.raf);
    if (p.timer) clearTimeout(p.timer);
    const { ui, id } = p;
    const renderer = ui.app && ui.app.renderer;
    if (renderer && renderer.selectedLayerId !== id) return;
    ui.buildControls?.();
    ui.updateFormula?.();
    if (renderer && typeof renderer.draw === 'function') renderer.draw();
  };
  const _scheduleControls = (ui, id) => {
    if (_pendingControls) {
      if (_pendingControls.raf && typeof cancelAnimationFrame === 'function') cancelAnimationFrame(_pendingControls.raf);
      if (_pendingControls.timer) clearTimeout(_pendingControls.timer);
    }
    const p = { ui, id, raf: 0, timer: 0 };
    _pendingControls = p;
    const later = () => { p.raf = 0; p.timer = setTimeout(_flushControls, 0); };
    if (typeof requestAnimationFrame === 'function') p.raf = requestAnimationFrame(later); else later();
  };
  const _selectAloneIfNeeded = (ui, id) => {
    const app = ui && ui.app;
    const renderer = app && app.renderer;
    if (!renderer || typeof renderer.setSelection !== 'function' || !id) return;
    const sel = renderer.selectedLayerIds;
    if (sel && typeof sel.has === 'function' && sel.has(id)) return;
    // setSelection fires renderer.onSelectLayer (list + controls + formula) and redraws the canvas, all
    // synchronously. Hold both back: take the selection now, the heavy part later.
    const handler = renderer.onSelectLayer;
    const hadOwnDraw = Object.prototype.hasOwnProperty.call(renderer, 'draw');
    const ownDraw = renderer.draw;
    renderer.onSelectLayer = null;
    renderer.draw = () => {};
    try { renderer.setSelection([id], id); } finally {
      renderer.onSelectLayer = handler;
      if (hadOwnDraw) renderer.draw = ownDraw; else delete renderer.draw;
    }
    if (app.engine) app.engine.activeLayerId = id;
    ui.lastLayerClickId = id;
    ui.renderLayers?.();
    _scheduleControls(ui, id);
  };

  const _itemsFor = (ui, layer) => {
    const items = [];
    // Scene-tree Increment C — scene / object actions lead the menu when the
    // clicked row is part of a 3D scene tree.
    if (_isSceneGroup(layer) && ui.app && ui.app.engine
      && typeof ui.app.engine.addObjectToScene === 'function') {
      // Every primitive the engine can seed, named. Previously this menu only
      // offered a generic "Add object" (always a BOX) plus "Add solid
      // (polyhedron)", so sphere / torus / cylinder / cone / plane and the three
      // exotics could not be added to a scene tree from anywhere in the UI.
      items.push({ category: 'Add shape' });
      SCENE_ADD_SHAPES.forEach((s) => items.push({ key: _shapeKey(s), label: s.label }));
      // Scene-tree Increment E — add lights (by type) + the ground (only when no
      // ground child exists yet) straight from the scene group's context menu.
      const engine = ui.app.engine;
      if (typeof engine.addLightToScene === 'function') {
        items.push({ category: 'Add light' });
        items.push({ key: 'scene-add-light', label: 'Sun (directional)' });
        items.push({ key: 'scene-add-light-point', label: 'Point' });
        items.push({ key: 'scene-add-light-spot', label: 'Spot' });
        items.push({ key: 'scene-add-light-area', label: 'Area' });
        items.push({ key: 'scene-add-light-ambient', label: 'Ambient' });
      }
      if (typeof engine.addGroundToScene === 'function') {
        const hasGround = typeof engine.getLayerDescendants === 'function'
          && engine.getLayerDescendants(layer.id).some((l) => l && l.type === 'sceneGround3d');
        if (!hasGround) {
          items.push({ separator: true });
          items.push({ key: 'scene-add-ground', label: 'Add ground' });
        }
      }
      items.push({ separator: true });
    }
    const operands = layer && layer.type === 'object3d' ? _booleanOperands(ui, layer) : [];
    if (operands.length >= 2 && ui.app && ui.app.engine
      && typeof ui.app.engine.createBooleanGroupFromSelection === 'function') {
      items.push({ key: 'scene-create-boolean', label: 'Create boolean group' });
      items.push({ separator: true });
    }
    const hasApp = !!(ui.app && ui.app.engine);
    const M = _menuCopy();
    const L = M.labels;
    const R = M.reasons;
    const ids = hasApp ? _targetIds(ui, layer) : [layer.id];
    const n = ids.length;
    // "2 layers", "2 groups", and "2 items" when a selection mixes layers and groups.
    const _kinds = hasApp && n > 1 ? new Set(ids.map((id) => {
      const l = ui.app.engine.getLayerById ? ui.app.engine.getLayerById(id) : null;
      return l && l.isGroup ? 'group' : 'layer';
    })) : null;
    const noun = _kinds && _kinds.size > 1 ? 'item' : (_kinds && _kinds.has('group') ? 'group' : 'layer');
    const plural = (c) => (Vectura.EFFECTS_UI && Vectura.EFFECTS_UI.plural ? Vectura.EFFECTS_UI.plural(c, noun) : `${c} ${noun}s`);
    const fmt = (t, v) => (Vectura.EFFECTS_UI && Vectura.EFFECTS_UI.format ? Vectura.EFFECTS_UI.format(t, v) : t);
    const lockedOf = (id) => _isLocked(ui, id);
    const allLocked = hasApp && ids.every(lockedOf);
    const isGrp = !!(layer && layer.isGroup);
    const CB = UI.LayerClipboard;
    const hasClip = hasApp && CB && typeof CB.copy === 'function';
    const EM = UI.EffectMenus;

    const rename = { key: 'rename', label: L.rename || 'Rename' };
    if (hasApp && (n > 1 || lockedOf(layer.id))) { rename.disabled = true; rename.reason = n > 1 ? R.selectOne : R.locked; }
    items.push(rename);
    const dup = { key: 'duplicate', label: n > 1 ? `${L.duplicate || 'Duplicate'} ${plural(n)}` : (L.duplicate || 'Duplicate'), shortcut: _sc('duplicate', '⌘D') };
    if (allLocked) { dup.disabled = true; dup.reason = R.locked; }
    items.push(dup);
    items.push({
      key: 'delete',
      label: n > 1 ? fmt(L.deleteN || 'Delete {count}', { count: plural(n) }) : (L.delete || 'Delete'),
      shortcut: _sc('delete', 'Del'),
    });
    if (hasClip) {
      items.push({ separator: true });
      const cut = { key: 'cut', label: L.cut || 'Cut', shortcut: _sc('cut', '⌘X') };
      if (allLocked) { cut.disabled = true; cut.reason = R.locked; }
      items.push(cut);
      items.push({ key: 'copy', label: L.copy || 'Copy', shortcut: _sc('copy', '⌘C') });
      const paste = { key: 'paste', label: L.paste || 'Paste', shortcut: _sc('paste', '⌘V') };
      if (!CB.hasClipboard()) { paste.disabled = true; paste.reason = R.nothingToPaste; }
      else if (lockedOf(layer.id)) { paste.disabled = true; paste.reason = R.locked; }
      items.push(paste);
    }
    items.push({ separator: true });
    const hidden = layer && layer.visible === false;
    items.push({
      key: 'toggle-visibility',
      label: n > 1
        ? fmt(hidden ? (L.showN || 'Show {count}') : (L.hideN || 'Hide {count}'), { count: plural(n) })
        : (isGrp && hasApp ? (hidden ? L.showGroup : L.hideGroup) : (hidden ? 'Show layer' : 'Hide layer')) || (hidden ? 'Show layer' : 'Hide layer'),
    });
    const locked = ui.layerLockedIds && ui.layerLockedIds.has && ui.layerLockedIds.has(layer.id);
    items.push({
      key: 'toggle-lock',
      label: `${locked ? 'Unlock' : 'Lock'}${n > 1 ? ` ${plural(n)}` : ''}`,
    });
    if (hasApp) {
      items.push({ separator: true });
      const grp = { key: 'group', label: L.group || 'Group', shortcut: _sc('group', '⌘G') };
      if (n < 2) { grp.disabled = true; grp.reason = R.group; }
      // Spec 1.5(d): the group-row menu has no Group item of its own.
      if (!(isGrp && n < 2)) items.push(grp);
      if (n === 1 && UI.LayersEffectRows && UI.LayersEffectRows.isLegacyMirror && UI.LayersEffectRows.isLegacyMirror(layer)) {
        const cv = { key: 'convert-legacy-mirror', label: (L.convertLegacyMirror || 'Convert to group effect') };
        if (lockedOf(layer.id)) { cv.disabled = true; cv.reason = R.locked; }
        items.push(cv);
      }
      if (isGrp && layer.groupType === 'group') {
        items.push({ key: 'ungroup', label: L.ungroup || 'Ungroup', shortcut: _sc('ungroup', '⌘⇧G') });
        const iso = { key: 'isolate', label: L.isolateGroup || 'Isolate group' };
        if (n > 1) { iso.disabled = true; iso.reason = R.isolate; }
        items.push(iso);
      }
    }
    // Mask toggles sit with Group/Ungroup (spec 1.2 #10); omitted on non-silhouette layers.
    if (hasApp) {
      rowActions(ui, layer).filter((a) => a.key === 'mask-toggle' || a.key === 'mask-outline')
        .forEach((a) => items.push({ key: a.key, label: a.label }));
    }
    if (layer && layer.type && layer.type !== 'shape' && !layer.isGroup
      && layer.type !== 'sceneLight3d' && layer.type !== 'sceneGround3d') {
      if (!hasApp) items.push({ separator: true });
      items.push({ key: 'expand-into-group', label: L.expandIntoGroup || 'Expand into group', shortcut: hasApp ? _sc('expand', '⌘E') : undefined });
      items.push({ key: 'expand-to-lines', label: 'Expand to lines (single layer)' });
    }
    // Convert-to-Scene (I1) — a standalone polyhedron/topoform layer can bake
    // into a 3D scene tree so the shared compositor lights/occludes/shadows it.
    if (layer && !layer.isGroup && (layer.type === 'polyhedron' || layer.type === 'topoform')
      && ui.app && ui.app.engine && typeof ui.app.engine.convertAlgoToScene === 'function') {
      items.push({ separator: true });
      items.push({ key: 'convert-to-scene', label: 'Convert to Scene' });
    }
    const hasFills = layer && !layer.isGroup && Array.isArray(layer.fills) && layer.fills.length > 0;
    if (hasFills) {
      items.push({ separator: true });
      items.push({ key: 'expand-fill', label: 'Expand Fill' });
    }
    const isBakedFill = layer && !layer.isGroup && layer.sourceFillRecord
      && Array.isArray(layer.paths) && layer.paths.length > 0;
    if (isBakedFill) {
      if (!hasFills) items.push({ separator: true });
      items.push({ key: 'explode-fill', label: 'Explode Fill into paths' });
    }
    // TUX-012 — every inline row action must be reachable from the menu. Append the
    // shared-list keys this menu does not already carry (mask-toggle, mask-outline,
    // ungroup, expand-modifier).
    const present = new Set(items.map((i) => i.key).filter(Boolean));
    const extra = rowActions(ui, layer).filter((a) => !present.has(a.key));
    if (extra.length) {
      items.push({ separator: true });
      extra.forEach((a) => items.push({ key: a.key, label: a.label }));
    }
    // Layer Effects block (spec 1.2 #12-18, 1.5d): one source with the Effect menubar.
    if (hasApp && EM && ui.effects) {
      const efx = EM.items({ ui, surface: isGrp ? 'group' : 'layer', ownerId: layer.id });
      if (efx.length) { items.push({ separator: true }); items.push(...efx); }
    }
    return items;
  };

  const _runAction = (ui, layer, key, target = null) => {
    if (!ui) return;
    const engine = ui.app && ui.app.engine;
    if (!engine) return;
    // Layer Effects commands and the layer clipboard / selection verbs (2C).
    if (typeof key === 'string' && key.startsWith('fx-') && UI.EffectMenus && UI.EffectMenus.run) {
      const t = target || {};
      UI.EffectMenus.run(ui, key, {
        surface: t.surface || (layer && layer.isGroup ? 'group' : 'layer'),
        ownerId: t.ownerId || (layer && layer.id),
        effectId: t.effectId,
      });
      return;
    }
    if (key === 'select-all') {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'a', code: 'KeyA', ctrlKey: true, bubbles: true }));
      return;
    }
    if (key === 'paste' && !layer) { if (UI.LayerClipboard) UI.LayerClipboard.paste(ui); return; }
    if (typeof key === 'string' && key.startsWith('add-layer:')) {
      const spec = key.slice('add-layer:'.length);
      const node = spec.startsWith('algo:')
        ? document.querySelector(`#lvl-algo-submenu .lvl-algo-sub-item[data-algo-type="${spec.slice(5)}"]`)
        : document.querySelector(`#layer-add-menu [data-add="${spec}"]`);
      if (node && typeof node.click === 'function') node.click();
      return;
    }
    if (!layer) return;
    if (key === 'cut' || key === 'copy' || key === 'paste') {
      const CB = UI.LayerClipboard;
      if (CB) CB[key](ui);
      return;
    }
    if (key === 'group') { ui.groupSelection?.(); return; }
    if (key === 'convert-legacy-mirror') { _convertLegacyMirror(ui, layer); return; }
    if (key === 'isolate') {
      const CCM = UI.CanvasContextMenu;
      if (CCM && CCM.runCommand) CCM.runCommand('isolate');
      return;
    }
    if (key === 'ungroup' && layer.isGroup && layer.groupType === 'group' && typeof ui.ungroupSelection === 'function') {
      ui.ungroupSelection();
      return;
    }
    const addPrim = _primitiveForKey(key);
    if (addPrim) {
      if (typeof engine.addObjectToScene !== 'function') return;
      if (ui.app.pushHistory) ui.app.pushHistory();
      const oid = engine.addObjectToScene(layer.id, addPrim);
      if (oid) {
        ui.app.setSelection && ui.app.setSelection([oid], oid);
        engine.setActiveLayerId && engine.setActiveLayerId(oid);
      }
      ui.renderLayers && ui.renderLayers();
      ui.app.render && ui.app.render();
      return;
    }
    // Scene-tree Increment E — add a light / ground child to a scene group.
    if (key === 'scene-add-light' || key.indexOf('scene-add-light-') === 0) {
      if (typeof engine.addLightToScene !== 'function') return;
      const type = key === 'scene-add-light' ? 'directional' : key.slice('scene-add-light-'.length);
      if (ui.app.pushHistory) ui.app.pushHistory();
      const lid = engine.addLightToScene(layer.id, type);
      if (lid) {
        ui.app.setSelection && ui.app.setSelection([lid], lid);
        engine.setActiveLayerId && engine.setActiveLayerId(lid);
      }
      ui.renderLayers && ui.renderLayers();
      ui.app.render && ui.app.render();
      return;
    }
    if (key === 'scene-add-ground') {
      if (typeof engine.addGroundToScene !== 'function') return;
      if (ui.app.pushHistory) ui.app.pushHistory();
      const gid = engine.addGroundToScene(layer.id);
      if (gid) {
        ui.app.setSelection && ui.app.setSelection([gid], gid);
        engine.setActiveLayerId && engine.setActiveLayerId(gid);
      }
      ui.renderLayers && ui.renderLayers();
      ui.app.render && ui.app.render();
      return;
    }
    if (key === 'scene-create-boolean') {
      if (typeof engine.createBooleanGroupFromSelection !== 'function') return;
      const operands = _booleanOperands(ui, layer);
      if (operands.length < 2) return;
      if (ui.app.pushHistory) ui.app.pushHistory();
      const gid = engine.createBooleanGroupFromSelection(operands);
      if (gid) {
        ui.app.setSelection && ui.app.setSelection([gid], gid);
        engine.setActiveLayerId && engine.setActiveLayerId(gid);
      }
      ui.renderLayers && ui.renderLayers();
      ui.app.render && ui.app.render();
      return;
    }
    if (key === 'rename') {
      if (typeof ui.startLayerRename === 'function' && ui.startLayerRename(layer.id)) return;
      const card = document.querySelector(`[data-layer-id="${layer.id}"] .lvl-name, [data-lvl-id="${layer.id}"] .lvl-name`);
      if (card && typeof card.focus === 'function') {
        card.focus();
        if (typeof card.setSelectionRange === 'function') {
          try { card.setSelectionRange(0, (card.value || '').length); } catch (_) { /* noop */ }
        }
      }
      return;
    }
    if (key === 'duplicate') {
      const ids = _targetIds(ui, layer);
      if (ids.length > 1 && typeof ui.duplicateLayers === 'function') {
        ui.duplicateLayers(ids.map((id) => engine.getLayerById(id)).filter(Boolean));
        return;
      }
      if (ui.app.pushHistory) ui.app.pushHistory();
      engine.duplicateLayer(layer.id);
      ui.renderLayers && ui.renderLayers();
      ui.app.render && ui.app.render();
      return;
    }
    if (key === 'delete') {
      const ids = _targetIds(ui, layer);
      if (ids.length > 1) {
        const app = ui.app;
        if (app.pushHistory) app.pushHistory();
        const token = app.history ? app.history[app.history.length - 1] : null;
        ids.forEach((id) => { ui.unlockMirrorChildrenOnDelete?.(id); engine.removeLayer(id); });
        if (app.renderer) {
          const nextId = engine.activeLayerId;
          app.renderer.setSelection(nextId ? [nextId] : [], nextId);
        }
        ui.renderLayers && ui.renderLayers();
        app.render && app.render();
        ui.notifyUndoable?.(`Deleted ${ids.length} layers`, token);
        return;
      }
      _deleteLayerWithUndo(ui, layer);
      return;
    }
    if (key === 'toggle-visibility') {
      if (ui.app.pushHistory) ui.app.pushHistory();
      const newVis = !layer.visible;
      const allLayers = engine.layers || [];
      const cascade = (l) => {
        l.visible = newVis;
        allLayers.filter((c) => c.parentId === l.id).forEach(cascade);
      };
      _targetIds(ui, layer).map((id) => engine.getLayerById(id)).filter(Boolean).forEach(cascade);
      engine.computeAllDisplayGeometry && engine.computeAllDisplayGeometry();
      ui.app.render && ui.app.render();
      ui.renderLayers && ui.renderLayers();
      return;
    }
    if (key === 'toggle-lock') {
      if (!ui.layerLockedIds) return;
      const lock = !ui.layerLockedIds.has(layer.id);
      _targetIds(ui, layer).forEach((id) => { if (lock) ui.layerLockedIds.add(id); else ui.layerLockedIds.delete(id); });
      ui.renderLayers && ui.renderLayers();
      return;
    }
    if (key === 'convert-to-scene') {
      if (typeof engine.convertAlgoToScene !== 'function') return;
      if (ui.app.pushHistory) ui.app.pushHistory();
      const result = engine.convertAlgoToScene(layer.id);
      if (!result || !result.ok) {
        // Surface the block (contours) / failure reason; leave the layer intact.
        const Toast = (typeof window !== 'undefined' ? window : globalThis)?.Vectura?.UI?.overlays?.Toast;
        const msg = (result && result.message)
          || (result && result.reason === 'unsupported' ? 'This layer type cannot be converted to a scene.' : null);
        if (Toast && msg) Toast.show({ message: msg, variant: 'warning' });
        return;
      }
      ui.app.setSelection && ui.app.setSelection([result.groupId], result.groupId);
      engine.setActiveLayerId && engine.setActiveLayerId(result.groupId);
      ui.renderLayers && ui.renderLayers();
      ui.app.render && ui.app.render();
      return;
    }
    if (key === 'expand-into-group') {
      if (typeof ui.expandLayer === 'function') ui.expandLayer(layer);
      ui.renderLayers && ui.renderLayers();
      ui.app.render && ui.app.render();
      return;
    }
    if (key === 'expand-to-lines') {
      if (typeof ui.expandLayerToLines === 'function') ui.expandLayerToLines(layer);
      return;
    }
    if (key === 'expand-fill') {
      const PBO = (typeof window !== 'undefined' ? window : globalThis)?.Vectura?.PaintBucketOps;
      if (!PBO?.expandFill) return;
      if (!Array.isArray(layer.fills) || !layer.fills.length) return;
      if (ui.app.pushHistory) ui.app.pushHistory();
      const result = PBO.expandFill(engine, layer);
      if (!result) return;
      ui.app.renderer?.commitActiveBatch?.();
      ui.app.setSelection?.([result.groupId], result.groupId);
      engine.setActiveLayerId?.(result.groupId);
      ui.app.paintBucketPanel?.updateExpandButton?.();
      ui.renderLayers && ui.renderLayers();
      ui.app.render && ui.app.render();
      return;
    }
    if (key === 'explode-fill') {
      const PBO = (typeof window !== 'undefined' ? window : globalThis)?.Vectura?.PaintBucketOps;
      if (!PBO?.explodeFillLayer) return;
      if (!Array.isArray(layer.paths) || !layer.paths.length) return;
      ui.app.renderer?.commitActiveBatch?.();
      if (ui.app.pushHistory) ui.app.pushHistory();
      const result = PBO.explodeFillLayer(engine, layer);
      if (!result) return;
      ui.app.setSelection?.([result.groupId], result.groupId);
      engine.setActiveLayerId?.(result.groupId);
      ui.renderLayers && ui.renderLayers();
      ui.app.render && ui.app.render();
      return;
    }
    // TUX-012 — keys that only exist in the shared row-action list.
    const act = rowActions(ui, layer).find((a) => a.key === key);
    if (act) act.run();
  };

  const _ensureMenu = () => {
    if (_menu) return _menu;
    if (!UI.overlays || !UI.overlays.Menu) {
      throw new Error('LayerContextMenu requires UI.overlays.Menu to be loaded first');
    }
    _menu = UI.overlays.Menu(document.body, { items: [], onSelect: () => {} });
    if (_menu && _menu.el && _menu.el.classList) _menu.el.classList.add('lvl-ctx-menu');
    return _menu;
  };

  const TH = () => Vectura.TOUCH_HOLD || {};
  const edgeGap = () => {
    const g = Vectura.CONTEXT_MENU && Vectura.CONTEXT_MENU.edgeGapPx;
    return Number.isFinite(g) ? g : 8;
  };

  // Safe-area insets in px (env() cannot be read directly: measure through a probe).
  let _safeProbe = null;
  const _safeInsets = () => {
    if (!_safeProbe) {
      _safeProbe = document.createElement('div');
      _safeProbe.style.cssText = 'position:fixed;left:0;top:0;width:0;height:0;visibility:hidden;pointer-events:none;'
        + 'padding:env(safe-area-inset-top) env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left)';
      document.body.appendChild(_safeProbe);
    }
    const cs = getComputedStyle(_safeProbe);
    const n = (v) => parseFloat(v) || 0;
    return { t: n(cs.paddingTop), r: n(cs.paddingRight), b: n(cs.paddingBottom), l: n(cs.paddingLeft) };
  };

  // Touch placement: keep the whole menu clear of the finger (no row under it) and inside the
  // visual viewport. Prefer beside the contact point, then above or below; cap the height so
  // the menu scrolls inside instead of leaving the screen.
  const _placeForTouch = (menu, x, y) => {
    const el = menu.el;
    // Visual viewport via the single reader (TUX-032 KeyboardInset).
    const KI = window.Vectura && window.Vectura.KeyboardInset;
    const vv = KI && KI.viewportSize ? KI.viewportSize() : null;
    const sa = _safeInsets();
    const gap = edgeGap();
    const clear = TH().fingerClearPx || 0;
    const minX = sa.l + gap;
    const minY = sa.t + gap;
    const maxX = (vv ? vv.width : window.innerWidth) - sa.r - gap;
    const maxY = (vv ? vv.height : window.innerHeight) - sa.b - gap;
    el.style.maxHeight = `${Math.max(0, maxY - minY)}px`;
    el.style.left = '0px';
    el.style.top = '0px';
    const w = el.offsetWidth;
    const h = el.offsetHeight;
    let left;
    let top;
    if (x + clear + w <= maxX) left = x + clear;
    else if (x - clear - w >= minX) left = x - clear - w;
    if (left !== undefined) {
      top = Math.min(Math.max(y - h / 2, minY), Math.max(minY, maxY - h));
    } else {
      // No room beside the finger: stack above or below it, whichever has more room.
      const roomAbove = y - clear - minY;
      const roomBelow = maxY - (y + clear);
      const below = roomBelow >= Math.min(h, roomAbove);
      const room = below ? roomBelow : roomAbove;
      if (h > room) el.style.maxHeight = `${Math.max(0, room)}px`;
      const hh = Math.min(h, Math.max(0, room));
      top = below ? y + clear : y - clear - hh;
      left = Math.min(Math.max(x - w / 2, minX), Math.max(minX, maxX - w));
    }
    el.style.left = `${Math.round(left)}px`;
    el.style.top = `${Math.round(top)}px`;
  };

  let _expandedAnchor = null;
  let _expandObserver = null;
  const _setExpanded = (btn, menu) => {
    if (_expandObserver) { _expandObserver.disconnect(); _expandObserver = null; }
    if (_expandedAnchor && _expandedAnchor !== btn) _expandedAnchor.setAttribute('aria-expanded', 'false');
    _expandedAnchor = btn || null;
    if (!btn) return;
    btn.setAttribute('aria-expanded', 'true');
    if (typeof MutationObserver !== 'function') return;
    _expandObserver = new MutationObserver(() => {
      if (menu.isOpen && menu.isOpen()) return;
      btn.setAttribute('aria-expanded', 'false');
      _expandObserver.disconnect();
      _expandObserver = null;
    });
    _expandObserver.observe(menu.el, { attributes: true, attributeFilter: ['class', 'style'] });
  };

  // ── Layer Effects (2C): target model ───────────────────────────────────────
  // target = { kind: 'layer'|'group'|'fxBadge'|'fxSubrow'|'effect'|'effectCard'|'empty', ownerId, effectId }
  const _algoItems = () => {
    const shared = UI.utils && UI.utils.getDrawableAlgorithmOptions && UI.utils.getDrawableAlgorithmOptions();
    let list = Array.isArray(shared) && shared.length ? shared : null;
    if (!list) {
      const defaults = Vectura.ALGO_DEFAULTS || {};
      list = Object.keys(defaults)
        .filter((type) => defaults[type] && !defaults[type].hidden)
        .map((type) => ({ type, label: defaults[type] && defaults[type].label || type }))
        .sort((a, b) => a.label.localeCompare(b.label));
    }
    return list.map((a) => ({ key: `add-layer:algo:${a.type}`, label: a.label }));
  };

  const _emptyItems = (ui) => {
    const M = _menuCopy();
    const L = M.labels;
    const items = [{
      key: 'add-layer-sub',
      label: L.addLayer || 'Add Layer',
      submenu: [
        { key: 'add-layer-algo-sub', label: L.algorithmLayer || 'Algorithm Layer', submenu: _algoItems() },
        { key: 'add-layer:morph', label: L.morphGroup || 'Morph Modifier Group' },
        { key: 'add-layer:layer', label: L.emptyLayer || 'Empty Layer' },
        { key: 'add-layer:group', label: L.emptyGroup || 'Empty Group' },
      ],
    }];
    const CB = UI.LayerClipboard;
    if (CB && typeof CB.paste === 'function') {
      const paste = { key: 'paste', label: L.paste || 'Paste', shortcut: _sc('paste', '⌘V') };
      if (!CB.hasClipboard()) { paste.disabled = true; paste.reason = M.reasons.nothingToPaste; }
      items.push(paste);
    }
    items.push({ key: 'select-all', label: L.selectAll || 'Select all', shortcut: _sc('selectAll', '⌘A') });
    const EM = UI.EffectMenus;
    if (EM && ui.effects) {
      items.push({ separator: true });
      items.push(...EM.items({ ui, surface: 'empty' }));
    }
    return items;
  };

  const _itemsForTarget = (ui, target) => {
    const EM = UI.EffectMenus;
    const layer = target.ownerId ? _findLayer(ui, target.ownerId) : null;
    switch (target.kind) {
      case 'empty': return _emptyItems(ui);
      case 'fxBadge': case 'fxSubrow':
        return EM ? EM.items({ ui, surface: 'fx', ownerId: target.ownerId }) : [];
      case 'effect':
        return EM ? EM.items({ ui, surface: 'effect', ownerId: target.ownerId, effectId: target.effectId }) : [];
      case 'effectCard':
        return EM ? EM.items({ ui, surface: 'card', ownerId: target.ownerId, effectId: target.effectId }) : [];
      default:
        return layer ? _itemsFor(ui, layer) : [];
    }
  };

  const _surfaceOf = (kind) => ({ fxBadge: 'fx', fxSubrow: 'fx', effect: 'effect', effectCard: 'card' }[kind] || 'layer');

  const _runTarget = (ui, target, key) => {
    _flushControls();
    const layer = target.ownerId ? _findLayer(ui, target.ownerId) : null;
    _runAction(ui, layer, key, { ...target, surface: target.kind === 'group' ? 'group' : _surfaceOf(target.kind) });
  };

  // Position the singleton menu at an arbitrary {x, y} (ignoring anchor logic
  // that the primitive uses for buttons). We synthesize a 1×1 anchor.
  // source 'touch' places the menu clear of the finger and adds `.is-touch`.
  // `anchorEl` (keyboard opens): the menu hangs off that element's bottom-left and Esc refocuses it.
  const _openTargetAt = (ui, target, x, y, { source = 'mouse', expandedBtn = null, anchorEl = null } = {}) => {
    if (target.ownerId && target.kind !== 'effectCard') _selectAloneIfNeeded(ui, target.ownerId);
    // Selecting an unselected row re-renders the list, so the ⋯ button that was tapped is gone from the page:
    // aria-expanded would land on a detached node. Take the live button of the same row instead.
    if (expandedBtn && !expandedBtn.isConnected && expandedBtn.classList && expandedBtn.classList.contains('lvl-more') && target.ownerId) {
      const live = document.querySelector(`#layer-list [data-layer-id="${target.ownerId}"] .lvl-more`);
      if (live) expandedBtn = live;
    }
    const menu = _ensureMenu();
    const layer = target.ownerId ? _findLayer(ui, target.ownerId) : null;
    const baseItems = _itemsForTarget(ui, target);
    if (!baseItems.length) return;
    // TUX-012 (Jay, 2026-10-12): a row long-press reveals the full layer name, which the docked 200 px pane can truncate.
    let header = null;
    if (source === 'touch' && layer && layer.name) {
      if (target.kind === 'layer' || target.kind === 'group') header = layer.name;
      else if (target.kind === 'fxBadge' || target.kind === 'fxSubrow') header = `${layer.name} · effects`;
      else if ((target.kind === 'effect' || target.kind === 'effectCard') && target.effectId) {
        const fx = (layer.effects || []).find((e) => e.id === target.effectId);
        const T = Vectura.EFFECTS_UI || {};
        header = fx ? (T.typeName ? T.typeName(fx) : String(fx.type)) : layer.name;
      }
    }
    const items = header ? [{ category: header }, ...baseItems] : baseItems;
    menu.update({
      items,
      onSelect: (key) => _runTarget(ui, target, key),
    });
    menu.el.classList.add('is-context-menu');
    menu.el.classList.toggle('is-touch', source === 'touch');
    if (source !== 'touch') menu.el.style.maxHeight = '';
    let anchor = anchorEl;
    if (!anchor) {
      // Synthesize a tiny zero-size element at (x, y) so the primitive's
      // viewport-aware clamping + clickOutside guard work cleanly.
      anchor = document.getElementById('vectura-layer-ctx-anchor');
      if (!anchor) {
        anchor = document.createElement('div');
        anchor.id = 'vectura-layer-ctx-anchor';
        anchor.style.cssText = 'position:fixed;width:1px;height:1px;pointer-events:none;opacity:0;';
        document.body.appendChild(anchor);
      }
      anchor.style.top = `${y}px`;
      anchor.style.left = `${x}px`;
    }
    if (menu.isOpen && menu.isOpen()) menu.close();
    menu.open(anchor);
    if (source === 'touch') _placeForTouch(menu, x, y);
    _setExpanded(expandedBtn, menu);
  };
  const _openAt = (ui, layer, x, y, opts = {}) => _openTargetAt(
    ui, { kind: layer.isGroup ? 'group' : 'layer', ownerId: layer.id }, x, y, opts,
  );

  // Open the menu for any target. `where` is an element (anchored at its bottom-left, or centered for
  // touch) or a point { x, y }. opts.source 'mouse' | 'touch' | 'keyboard'.
  const openForTarget = (ui, target, where, opts = {}) => {
    if (!ui || !target) return;
    const source = opts.source || 'mouse';
    if (where && typeof where.getBoundingClientRect === 'function') {
      const r = where.getBoundingClientRect();
      if (source === 'touch') {
        _openTargetAt(ui, target, r.left + r.width / 2, r.top + r.height / 2, { source: 'touch', expandedBtn: where });
        return;
      }
      _openTargetAt(ui, target, r.left, r.bottom - 1, {
        source, expandedBtn: where, anchorEl: source === 'keyboard' ? where : null,
      });
      return;
    }
    const pt = where || { x: 0, y: 0 };
    _openTargetAt(ui, target, pt.x, pt.y, { source });
  };

  // Open the row menu. Arguments after `layer`:
  //   an element (the ⋯ button): anchored to it; or numbers x, y (viewport px);
  //   opts.source 'touch' | 'mouse' (default: 'mouse' for numbers, 'touch' for a button on touch rows).
  const openForLayer = (ui, layer, xOrEl, yOrOpts, maybeOpts) => {
    if (!ui || !layer) return;
    if (typeof xOrEl === 'number') {
      const opts = maybeOpts || {};
      _openAt(ui, layer, xOrEl, yOrOpts, { source: opts.source || 'mouse' });
      return;
    }
    const opts = (yOrOpts && typeof yOrOpts === 'object') ? yOrOpts : {};
    const r = xOrEl && xOrEl.getBoundingClientRect
      ? xOrEl.getBoundingClientRect()
      : { left: 0, right: 0, top: 0, bottom: 0, width: 0, height: 0 };
    if (opts.source === 'touch') {
      _openAt(ui, layer, r.left + r.width / 2, r.top + r.height / 2, { source: 'touch', expandedBtn: xOrEl });
      return;
    }
    _openAt(ui, layer, r.left, r.bottom - 1, { source: 'mouse', expandedBtn: xOrEl });
  };

  const _ownerOf = (el) => {
    const drop = el.closest('[data-drop-layer]');
    if (drop) return drop.getAttribute('data-drop-layer');
    const card = el.closest('[data-layer-id]');
    return card ? card.getAttribute('data-layer-id') : null;
  };

  // DOM node -> target (effect row, fx badge / sub-row, layer or group row, else null).
  const _targetFromNode = (ui, node) => {
    if (!node || !node.closest) return null;
    const eff = node.closest('[data-effect-id]');
    if (eff) {
      const ownerId = _ownerOf(eff);
      if (ownerId) return { kind: 'effect', ownerId, effectId: eff.getAttribute('data-effect-id') };
    }
    const badge = node.closest('[data-fx-badge]');
    if (badge) { const ownerId = _ownerOf(badge); if (ownerId) return { kind: 'fxBadge', ownerId }; }
    const sub = node.closest('[data-fx-subrow]');
    if (sub) { const ownerId = _ownerOf(sub); if (ownerId) return { kind: 'fxSubrow', ownerId }; }
    const card = node.closest('[data-layer-id]');
    if (card) {
      const layer = _findLayer(ui, card.getAttribute('data-layer-id'));
      if (layer) return { kind: layer.isGroup ? 'group' : 'layer', ownerId: layer.id };
    }
    return null;
  };

  const _onContextMenu = (ui) => (event) => {
    // A native long-press contextmenu right after a TouchHold fire would open a second menu.
    const TouchHold = UI.TouchHold;
    const target = _targetFromNode(ui, event.target) || { kind: 'empty' };
    if (target.kind !== 'empty' && !_findLayer(ui, target.ownerId)) return;
    event.preventDefault();
    if (TouchHold && TouchHold.isSuppressingContextMenu && TouchHold.isSuppressingContextMenu()) return;
    _openTargetAt(ui, target, event.clientX, event.clientY);
  };

  // Shift+F10 / the ContextMenu key on a focused row, badge or effect row.
  const _onKeyDown = (ui) => (event) => {
    const isKey = event.key === 'ContextMenu' || (event.key === 'F10' && event.shiftKey);
    if (!isKey) return;
    const from = event.target && event.target.closest ? event.target : document.activeElement;
    const target = _targetFromNode(ui, from);
    if (!target) return;
    const el = from.closest('[data-effect-id],[data-fx-badge],[data-fx-subrow],[data-layer-id]') || from;
    event.preventDefault();
    event.stopPropagation();
    openForTarget(ui, target, el, { source: 'keyboard' });
  };

  const attach = (ui) => {
    requireDeps('attach');
    const list = document.getElementById('layer-list');
    if (!list) return;
    if (_attached && _attachedListEl === list) return;
    if (_attached && _attachedListEl && _attachedListEl !== list && _attachedListEl._vecturaCtxHandler) {
      _attachedListEl.removeEventListener('contextmenu', _attachedListEl._vecturaCtxHandler);
      _attachedListEl._vecturaCtxHandler = null;
      if (_attachedListEl._vecturaCtxKeyHandler) _attachedListEl.removeEventListener('keydown', _attachedListEl._vecturaCtxKeyHandler);
    }
    const handler = _onContextMenu(ui);
    list.addEventListener('contextmenu', handler);
    list._vecturaCtxHandler = handler;
    const keyHandler = _onKeyDown(ui);
    list.addEventListener('keydown', keyHandler);
    list._vecturaCtxKeyHandler = keyHandler;
    _attached = true;
    _attachedListEl = list;
  };

  UI.Menus.LayerContext = {
    bind(deps) { DEPS = deps || {}; },
    attach,
    openForLayer,
    openForTarget,
    placeForTouch: _placeForTouch, // TUX-038: shared by the reset-hold menu
    rowActions,
    // Test helpers (not for production code paths).
    _itemsFor,
    _itemsForTarget,
    _targetFromNode,
    _runTarget,
    _runAction,
    convertLegacyMirror: _convertLegacyMirror,
    _reset() {
      if (_menu && typeof _menu.destroy === 'function') _menu.destroy();
      _menu = null;
      _attached = false;
      _attachedListEl = null;
      if (_pendingControls) {
        if (_pendingControls.raf && typeof cancelAnimationFrame === 'function') cancelAnimationFrame(_pendingControls.raf);
        if (_pendingControls.timer) clearTimeout(_pendingControls.timer);
      }
      _pendingControls = null;
      DEPS = null;
    },
  };
})();
