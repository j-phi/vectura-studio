/*
 * Vectura Studio - Layer Effects menus (Vectura.UI.EffectMenus).
 *
 * ONE source for every effect-related menu item list: the Effect menubar menu,
 * the Layers right-click menus (layer, group, fx badge, effect row, empty list
 * space), the Effects-tab card menu and the footer / "+ Add effect" lists
 * (flattened, no Hide all). Items use the UI.overlays.Menu item shape, with
 * `key` doubling as the data-cmd:
 *
 *   fx-add:<type>[:<subtype>]  fx-apply-last  fx-options  fx-toggle  fx-duplicate
 *   fx-copy-one  fx-copy-list  fx-paste  fx-move-up  fx-move-down  fx-move-to-parent
 *   fx-move-all-to-parent  fx-reset  fx-delete  fx-clear  fx-toggle-master
 *   fx-expand  fx-scale  fx-hide-all  fx-expand-rows  fx-collapse-rows
 *
 * Enabled states, reasons and (pluralized) labels come from UI.EffectsCommands
 * `can()`; this module never re-derives them. Run with EffectMenus.run().
 *
 * Context: { ui, surface, ownerId?, effectId? }
 *   surface: 'menubar' | 'add' | 'layer' | 'group' | 'fx' | 'effect' | 'card' | 'empty'
 */
(() => {
  const Vectura = (window.Vectura = window.Vectura || {});
  Vectura.UI = Vectura.UI || {};

  const T = () => Vectura.EFFECTS_UI || {};
  const cmdsOf = (ui) => (ui && ui.effects) || null;
  const isMac = () => /mac|iphone|ipad|ipod/.test(`${(typeof navigator !== 'undefined' && navigator.platform) || ''} ${(typeof navigator !== 'undefined' && navigator.userAgent) || ''}`.toLowerCase());

  // { mac:'Cmd+Shift+G', win:'Ctrl+Shift+G' } -> '⇧⌘G' on a Mac, 'Ctrl+Shift+G' elsewhere.
  const shortcutText = (pair) => {
    if (!pair) return '';
    // The app writes the Delete key as "Del" everywhere (spec 6.4).
    if (!isMac()) return String(pair.win || pair.mac || '').replace(/\bDelete\b/, 'Del');
    const parts = String(pair.mac || '').split('+');
    const glyph = { Cmd: '⌘', Shift: '⇧', Opt: '⌥', Ctrl: '⌃', Up: '↑', Down: '↓', Backspace: '⌫', Del: 'Del' };
    const mods = [];
    let key = '';
    parts.forEach((p) => { if (glyph[p] && ['Cmd', 'Shift', 'Opt', 'Ctrl'].includes(p)) mods.push(p); else key = glyph[p] || p; });
    const order = ['Ctrl', 'Opt', 'Shift', 'Cmd'];
    return order.filter((m) => mods.includes(m)).map((m) => glyph[m]).join('') + key;
  };

  const fromCan = (key, can, extra = {}) => {
    const item = { key, label: can.label, disabled: !can.enabled, ...extra };
    if (!can.enabled && can.reason) item.reason = can.reason;
    return item;
  };

  // Scale effects… needs 1D's dialog; until it lands the item is disabled with a tooltip.
  const scaleCan = (cmds) => {
    const c = cmds.can('scale', {});
    const dlg = Vectura.UI && Vectura.UI.ScaleEffectsDialog;
    if (c.enabled && !(dlg && typeof dlg.open === 'function')) return { ...c, enabled: false, reason: T().reasons.scaleUnavailable };
    return c;
  };

  const selectionSize = (cmds) => cmds._selectionIds().length;

  // ---- Add effect content -------------------------------------------------------
  // flat: category headers + items (footer, + Add effect). nested: one submenu per category.
  const addItems = (ui, { flat = false, can = null } = {}) => {
    const cmds = cmdsOf(ui);
    const U = T();
    const cats = U.categories || [];
    const names = U.itemNames || {};
    const canAdd = can || (cmds ? cmds.can('add') : { enabled: true });
    const multi = cmds ? cmds.targets().ok.length : 0;
    const canGroup = !!(Vectura.EffectsOps && typeof Vectura.EffectsOps.wrapInMirrorGroup === 'function');
    const build = (cat) => {
      const rows = [];
      if (cat.id === 'mirror' && multi > 1 && canGroup) {
        rows.push({ caption: U.format(U.labels.mirrorCaption, { count: multi }) });
      }
      cat.items.forEach((id) => {
        const row = { key: `fx-add:${id}`, label: names[id] || id, disabled: !canAdd.enabled };
        if (!canAdd.enabled && canAdd.reason) row.reason = canAdd.reason;
        rows.push(row);
      });
      return rows;
    };
    if (flat) {
      const out = [];
      cats.forEach((cat) => { out.push({ category: cat.label }); out.push(...build(cat)); });
      return out;
    }
    return cats.map((cat) => {
      const row = { key: `fx-cat:${cat.id}`, label: cat.label, submenu: build(cat), disabled: !canAdd.enabled };
      if (!canAdd.enabled && canAdd.reason) row.reason = canAdd.reason;
      return row;
    });
  };

  // ---- shared pieces ------------------------------------------------------------
  const applyLastItem = (cmds) => fromCan('fx-apply-last', cmds.can('apply-last'), { shortcut: shortcutText(T().shortcuts.applyLast) });

  const hideAllItem = (cmds) => {
    const c = cmds.can('hide-all');
    return { key: 'fx-hide-all', label: c.label, checked: !!c.checked };
  };

  const ownerArg = (ctx) => (ctx.ownerId ? { ownerId: ctx.ownerId } : {});

  // Hide / Show effects: "Hide effects on 2 layers" when several layers are selected.
  const masterItem = (cmds) => {
    const c = cmds.can('toggle-master', {});
    const item = fromCan('fx-toggle-master', c);
    const n = selectionSize(cmds);
    if (n > 1) {
      const hide = /^Hide/i.test(c.label || '');
      const L = T().labels || {};
      item.label = T().format(hide ? L.hideEffectsOn : L.showEffectsOn, { count: T().plural(n, 'layer') });
    }
    return item;
  };

  // The effects block appended to the layer / group menus (spec 1.2 #12-18, 1.5d).
  const layerEffectsBlock = (ctx) => {
    const cmds = cmdsOf(ctx.ui);
    const owner = ctx.ownerId ? cmds._owner(ctx.ownerId) : null;
    const isGroup = !!(owner && owner.isGroup);
    const L = T().labels;
    const args = ownerArg(ctx);
    const sub = cmds.can('add', {});
    const addLabel = isGroup ? L.addGroupEffect : L.addEffect;
    const out = [];
    // ONE submenu with category headers, like the footer and + Add effect lists (spec 1.2 #12).
    const addRow = { key: 'fx-add-sub', label: addLabel, submenu: addItems(ctx.ui, { flat: true, can: sub }), disabled: !sub.enabled };
    if (!sub.enabled && sub.reason) addRow.reason = sub.reason;
    out.push(addRow);
    out.push(fromCan('fx-copy-list', cmds.can('copy-list', args)));
    out.push(fromCan('fx-paste', cmds.can('paste', {})));
    out.push(fromCan('fx-clear', cmds.can('clear', {})));
    out.push(masterItem(cmds));
    out.push(fromCan('fx-expand', cmds.can('expand', {})));
    if (ctx.ownerId && owner && owner.parentId && (owner.effects || []).length) {
      out.push(fromCan('fx-move-all-to-parent', cmds.can('move-to-parent', args)));
    }
    return out;
  };

  const fxBadgeItems = (ctx) => {
    const cmds = cmdsOf(ctx.ui);
    const R = T().reasons;
    const args = ownerArg(ctx);
    const one = selectionSize(cmds) <= 1;
    const o = ctx.ownerId ? cmds._owner(ctx.ownerId) : null;
    const hasParent = !!(o && o.parentId);
    const opts = { key: 'fx-options', label: T().labels.effectOptions, disabled: !one };
    if (!one) opts.reason = R.selectOne;
    return [
      opts,
      { separator: true },
      fromCan('fx-copy-list', cmds.can('copy-list', args)),
      fromCan('fx-paste', cmds.can('paste', {})),
      fromCan('fx-clear', cmds.can('clear', {})),
      { separator: true },
      ...(hasParent ? [fromCan('fx-move-all-to-parent', cmds.can('move-to-parent', args))] : []),
      fromCan('fx-expand', cmds.can('expand', {})),
      { separator: true },
      hideAllItem(cmds),
      fromCan('fx-scale', scaleCan(cmds)),
    ];
  };

  const effectRowItems = (ctx) => {
    const cmds = cmdsOf(ctx.ui);
    const { ownerId, effectId } = ctx;
    const a = { ownerId, effectId };
    const S = T().shortcuts;
    const rows = [];
    if (ctx.surface !== 'card') rows.push({ key: 'fx-options', label: T().labels.effectOptions });
    rows.push(fromCan('fx-toggle', cmds.can('toggle', a)));
    // Touch rows fold the lock button into this menu.
    if (ctx.surface === 'card' && typeof document !== 'undefined' && document.body.classList.contains('touch-ui')) {
      const e = cmds._effect(ownerId, effectId);
      rows.push({ key: 'fx-toggle-lock', label: e && e.locked ? T().labels.unlockEffect : T().labels.lockEffect });
    }
    rows.push({ separator: true });
    rows.push(fromCan('fx-duplicate', cmds.can('duplicate', a)));
    rows.push(fromCan('fx-copy-one', cmds.can('copy-one', a)));
    rows.push(fromCan('fx-paste', cmds.can('paste', { ownerId })));
    rows.push({ separator: true });
    rows.push(fromCan('fx-move-up', cmds.can('reorder', { ...a, direction: 'up' }), { shortcut: shortcutText(S.moveUp) }));
    rows.push(fromCan('fx-move-down', cmds.can('reorder', { ...a, direction: 'down' }), { shortcut: shortcutText(S.moveDown) }));
    const owner = cmds._owner(ownerId);
    if (owner && !owner.isGroup && owner.parentId) rows.push(fromCan('fx-move-to-parent', cmds.can('move-to-parent', a)));
    rows.push({ separator: true });
    rows.push(fromCan('fx-reset', cmds.can('reset', a)));
    rows.push(fromCan('fx-delete', cmds.can('remove', a), { shortcut: shortcutText(S.deleteEffect) }));
    return rows;
  };

  const emptyItems = (ctx) => {
    const cmds = cmdsOf(ctx.ui);
    return [
      { key: 'fx-expand-rows', label: T().labels.expandAllRows },
      { key: 'fx-collapse-rows', label: T().labels.collapseAllRows },
      hideAllItem(cmds),
    ];
  };

  // The Effect menubar menu as a Menu item list (used by tests and any touch fallback;
  // the desktop bar paints state onto its markup with menubarStates()).
  const menubarItems = (ctx) => {
    const cmds = cmdsOf(ctx.ui);
    const out = [applyLastItem(cmds), { separator: true }];
    out.push(...addItems(ctx.ui));
    out.push({ separator: true });
    out.push(fromCan('fx-copy-list', cmds.can('copy-list', {})));
    out.push(fromCan('fx-paste', cmds.can('paste', {})));
    out.push(fromCan('fx-clear', cmds.can('clear', {})));
    out.push({ separator: true });
    out.push(fromCan('fx-expand', cmds.can('expand', {})));
    out.push(fromCan('fx-scale', scaleCan(cmds)));
    out.push({ separator: true });
    out.push(hideAllItem(cmds));
    return out;
  };

  // Menubar button state: buttonId -> { enabled, reason, label, checked? }.
  const menubarStates = (ui) => {
    const cmds = cmdsOf(ui);
    if (!cmds) return {};
    const add = cmds.can('add');
    const map = {
      'btn-effect-apply-last': cmds.can('apply-last'),
      'btn-effect-distort': add,
      'btn-effect-shape': add,
      'btn-effect-clip': add,
      'btn-effect-mirror': add,
      'btn-effect-copy': cmds.can('copy-list', {}),
      'btn-effect-paste': cmds.can('paste', {}),
      'btn-effect-clear': cmds.can('clear', {}),
      'btn-effect-expand': cmds.can('expand', {}),
      'btn-effect-scale': scaleCan(cmds),
      'btn-effect-hide-all': cmds.can('hide-all'),
    };
    return map;
  };

  // Single entry point for the item sets.
  const items = (ctx = {}) => {
    const { surface } = ctx;
    if (!ctx.ui || !cmdsOf(ctx.ui)) return [];
    switch (surface) {
      case 'add': return addItems(ctx.ui, { flat: true });
      case 'menubar': return menubarItems(ctx);
      case 'fx': return fxBadgeItems(ctx);
      case 'effect': case 'card': return effectRowItems(ctx);
      case 'layer': case 'group': return layerEffectsBlock(ctx);
      case 'empty': return emptyItems(ctx);
      default: return [];
    }
  };

  // ---- dispatch -----------------------------------------------------------------
  const focusOptions = (ui, ctx) => {
    const cmds = cmdsOf(ui);
    const ownerId = ctx.ownerId;
    if (!ownerId) return { ok: false };
    const renderer = ui.app && ui.app.renderer;
    const selected = renderer && renderer.selectedLayerIds;
    if (!(selected && selected.size === 1 && selected.has(ownerId))) {
      if (renderer && typeof renderer.setSelection === 'function') renderer.setSelection([ownerId], ownerId);
      if (ui.app.engine) ui.app.engine.activeLayerId = ownerId;
      ui.buildControls?.();
      ui.renderLayers?.();
    }
    const owner = cmds._owner(ownerId);
    const effectId = ctx.effectId || (owner && owner.effects && owner.effects[0] && owner.effects[0].id) || null;
    cmds.focusEffect(ownerId, effectId, { flash: true });
    return { ok: true };
  };

  const setAllRows = (ui, collapsed) => {
    const engine = ui.app && ui.app.engine;
    (engine && engine.layers || []).forEach((l) => { if ((l.effects || []).length) l.effectsCollapsed = collapsed; });
    ui.renderLayers?.();
    return { ok: true };
  };

  // Returns the command result, or null when `cmd` is not an effect command.
  const run = (ui, cmd, ctx = {}) => {
    const cmds = cmdsOf(ui);
    if (!cmds || typeof cmd !== 'string' || !cmd.startsWith('fx-')) return null;
    const { ownerId, effectId } = ctx;
    if (cmd.startsWith('fx-add:')) {
      const spec = cmd.slice('fx-add:'.length);
      return cmds.run('add', { type: spec });
    }
    switch (cmd) {
      case 'fx-apply-last': return cmds.run('apply-last', {});
      case 'fx-options': return focusOptions(ui, ctx);
      case 'fx-toggle': return cmds.run('toggle', { ownerId, effectId });
      case 'fx-toggle-lock': return cmds.run('toggle-lock', { ownerId, effectId });
      case 'fx-duplicate': return cmds.run('duplicate', { ownerId, effectId });
      case 'fx-copy-one': return cmds.run('copy-one', { ownerId, effectId });
      case 'fx-copy-list': return cmds.run('copy-list', ownerId ? { ownerId } : {});
      case 'fx-paste':
        return ctx.surface === 'effect' || ctx.surface === 'card'
          ? cmds.run('paste', { ownerIds: [ownerId], afterEffectId: effectId, anchorOwner: ownerId })
          : cmds.run('paste', {});
      case 'fx-move-up': return cmds.run('reorder', { ownerId, effectId, delta: -1 });
      case 'fx-move-down': return cmds.run('reorder', { ownerId, effectId, delta: 1 });
      case 'fx-move-to-parent': return cmds.run('move-to-parent', { ownerId, effectId });
      case 'fx-move-all-to-parent': return cmds.run('move-to-parent', { ownerId });
      case 'fx-reset': return cmds.run('reset', { ownerId, effectId });
      case 'fx-delete': return cmds.run('remove', { ownerId, effectId });
      case 'fx-clear': return cmds.run('clear', {});
      case 'fx-toggle-master': return cmds.run('toggle-master', {});
      case 'fx-expand': return cmds.run('expand', {});
      case 'fx-scale': return cmds.run('scale', {});
      case 'fx-hide-all': return cmds.run('hide-all', {});
      case 'fx-expand-rows': return setAllRows(ui, false);
      case 'fx-collapse-rows': return setAllRows(ui, true);
      default: return null;
    }
  };

  Vectura.UI.EffectMenus = Object.assign(Vectura.UI.EffectMenus || {}, {
    items, addItems, run, menubarItems, menubarStates, shortcutText,
  });
})();
