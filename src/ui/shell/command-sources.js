/**
 * Vectura command palette sources (wave 1, palette lane).
 *
 * Exposes window.Vectura.UI.CommandSources — the app-aware command providers behind the palette.
 * Each source is `(ctx) => command[]` with ctx = { app, ui, doc } and is evaluated on every open,
 * so labels and enabled states reflect the current layer and selection:
 *   - menuSource       every visible menu bar item (via CommandRegistry.harvestMenus)
 *   - algorithmSource  "New layer: <Algorithm>" and, for a switchable active layer, "Switch layer to: <Algorithm>"
 *   - presetSource     the active layer's preset library
 *   - panelSource      pane toggles, left-panel tabs and visible left-panel sections
 *   - layerSource      Hide/Show/Lock/Unlock "<layer name>", straight from the layer context menu
 * Nothing here owns behavior: each command calls the same code path the matching button or menu uses.
 */
(() => {
  const G = (typeof window !== 'undefined' ? window : globalThis);
  const Vectura = G.Vectura = G.Vectura || {};
  const UI = Vectura.UI = Vectura.UI || {};

  const activeLayerOf = (ctx) => {
    const engine = ctx && ctx.app && ctx.app.engine;
    return (engine && typeof engine.getActiveLayer === 'function' && engine.getActiveLayer()) || null;
  };

  // ── menus ───────────────────────────────────────────────────────────────
  function menuSource(ctx) {
    const ui = ctx.ui;
    try { ui && ui.refreshTopMenuItemStates && ui.refreshTopMenuItemStates(); } catch { /* defensive: a stale state must not hide the menus */ }
    const Registry = UI.CommandRegistry;
    return Registry.harvestMenus(ctx.doc, {
      run: (el) => {
        if (ui && typeof ui.triggerTopMenuAction === 'function' && el.id) return ui.triggerTopMenuAction(el.id);
        return el.click();
      },
    });
  }

  // ── algorithms ──────────────────────────────────────────────────────────
  const algorithmOptions = () => {
    const shared = UI.utils && UI.utils.getDrawableAlgorithmOptions && UI.utils.getDrawableAlgorithmOptions();
    if (Array.isArray(shared) && shared.length) return shared;
    const defaults = Vectura.ALGO_DEFAULTS || {};
    return Object.keys(defaults)
      .filter((type) => defaults[type] && typeof defaults[type] === 'object' && !defaults[type].hidden)
      .map((type) => ({ type, label: defaults[type].label || type }))
      .sort((a, b) => a.label.localeCompare(b.label));
  };

  // Same sequence as Add Layer / the Contextual Task Bar: history, add, select (or adopt into a selected modifier), redraw.
  const addAlgorithmLayer = (ctx, type) => {
    const { app, ui } = ctx;
    if (!app || !app.engine || typeof app.engine.addLayer !== 'function') return false;
    if (app.pushHistory) app.pushHistory();
    const active = activeLayerOf(ctx);
    const id = app.engine.addLayer(type);
    const created = ui && ui.getLayerById ? ui.getLayerById(id) : null;
    if (created && ui && ui.rememberDrawableLayerType) ui.rememberDrawableLayerType(created);
    const modifier = active && ui && ui.isModifierLayer && ui.isModifierLayer(active) ? active : null;
    if (modifier && created && ui.assignLayersToParent) {
      ui.assignLayersToParent(modifier.id, [created], { selectAssigned: true, primaryId: id });
    } else if (app.renderer && app.renderer.setSelection) {
      app.renderer.setSelection([id], id);
    }
    if (ui && ui.renderLayers) ui.renderLayers();
    if (ui && ui.buildControls) ui.buildControls();
    if (app.render) app.render();
    return true;
  };

  // The docked Algorithm select owns history + regen + rebuild; changing it is the one switching path.
  const switchAlgorithm = (ctx, type) => {
    const sel = ctx.doc.getElementById('generator-module');
    if (!sel || sel.disabled) return false;
    sel.value = type;
    sel.dispatchEvent(new G.Event('change', { bubbles: true }));
    return true;
  };

  function algorithmSource(ctx) {
    const options = algorithmOptions();
    const out = options.map((a) => ({
      id: `algo:new:${a.type}`,
      label: `New layer: ${a.label}`,
      group: 'Algorithms',
      keywords: ['add', 'layer', 'algorithm', a.type],
      enabled: true,
      run: () => addAlgorithmLayer(ctx, a.type),
    }));
    const layer = activeLayerOf(ctx);
    const sel = ctx.doc && ctx.doc.getElementById ? ctx.doc.getElementById('generator-module') : null;
    const switchable = layer && !layer.isGroup && !(ctx.ui && ctx.ui.isModifierLayer && ctx.ui.isModifierLayer(layer)) && sel && !sel.disabled;
    if (switchable) {
      const has = (type) => Array.from(sel.options || []).some((o) => o.value === type);
      options.forEach((a) => {
        if (a.type === layer.type || !has(a.type)) return;
        out.push({
          id: `algo:switch:${a.type}`,
          label: `Switch layer to: ${a.label}`,
          group: 'Algorithms',
          keywords: ['change', 'algorithm', a.type],
          enabled: true,
          run: () => switchAlgorithm(ctx, a.type),
        });
      });
    }
    return out;
  }

  // ── presets ─────────────────────────────────────────────────────────────
  function presetSource(ctx) {
    const layer = activeLayerOf(ctx);
    if (!layer || layer.isGroup) return [];
    const libs = Vectura.PresetLibraries;
    const lib = libs && libs[layer.type];
    if (!Array.isArray(lib) || !lib.length) return [];
    const { app, ui } = ctx;
    const current = layer.params && layer.params.preset;
    const canApply = !!(ui && typeof ui._applyActivePreset === 'function');
    return lib.filter((p) => p && p.id).map((p) => ({
      id: `preset:${layer.type}:${p.id}`,
      label: `Preset: ${p.name || p.label || p.id}`,
      group: 'Presets',
      keywords: ['preset', layer.type],
      checked: p.id === current,
      enabled: canApply,
      reason: canApply ? undefined : 'Select a layer with an algorithm panel first',
      run: () => {
        if (app && app.pushHistory) app.pushHistory();
        ui._applyActivePreset(p.id);
      },
    }));
  }

  // ── panels and tabs ─────────────────────────────────────────────────────
  const PANES = [
    { id: 'panel:pane-left', btn: 'btn-pane-toggle-left', name: 'Generator panel' },
    { id: 'panel:pane-right', btn: 'btn-pane-toggle-right', name: 'Layers panel' },
    { id: 'panel:pane-bottom', btn: 'btn-pane-toggle-bottom', name: 'Formula panel' },
  ];

  const textWithout = (el, selector) => {
    const clone = el.cloneNode(true);
    clone.querySelectorAll(selector).forEach((n) => n.remove());
    return clone.textContent.replace(/\s+/g, ' ').trim();
  };

  function panelSource(ctx) {
    const doc = ctx.doc;
    const out = [];
    PANES.forEach((pane) => {
      const btn = doc.getElementById(pane.btn);
      if (!btn) return;
      const expanded = btn.getAttribute('aria-expanded');
      const verb = expanded === 'true' ? 'Hide' : (expanded === 'false' ? 'Show' : 'Toggle');
      out.push({ id: pane.id, label: `${verb} ${pane.name}`, group: 'Panels', keywords: ['pane', 'sidebar', 'toggle'], enabled: true, run: () => btn.click() });
    });
    doc.querySelectorAll('#left-tabs [data-fx-tab]').forEach((tab) => {
      const name = textWithout(tab, '[data-fx-count]');
      if (!name) return;
      const enabled = tab.getAttribute('aria-disabled') !== 'true';
      const cmd = { id: `panel:tab:${tab.getAttribute('data-fx-tab')}`, label: `Go to tab: ${name}`, group: 'Panels', keywords: ['tab'], enabled, run: () => tab.click() };
      if (!enabled && tab.getAttribute('title')) cmd.reason = tab.getAttribute('title');
      out.push(cmd);
    });
    doc.querySelectorAll('.left-panel-section').forEach((section) => {
      if (!section.id || section.classList.contains('is-hidden') || (section.style && section.style.display === 'none')) return;
      const header = section.querySelector('.left-panel-section-header');
      const title = section.querySelector('.left-panel-section-title');
      const name = title && title.textContent.trim();
      if (!header || !name) return;
      out.push({
        id: `panel:section:${section.id}`,
        label: `Go to panel: ${name}`,
        group: 'Panels',
        keywords: ['section', 'panel'],
        enabled: true,
        run: () => {
          if (header.getAttribute('aria-expanded') === 'false') header.click();
          if (typeof section.scrollIntoView === 'function') section.scrollIntoView({ block: 'nearest' });
          header.focus();
        },
      });
    });
    return out;
  }

  // ── context-aware layer verbs ───────────────────────────────────────────
  const LAYER_VERBS = { 'toggle-visibility': /^(Hide|Show)(?: (?:layer|group))?$/, 'toggle-lock': /^(Lock|Unlock)$/ };

  function layerSource(ctx) {
    const layer = activeLayerOf(ctx);
    const menu = UI.Menus && UI.Menus.LayerContext;
    if (!layer || !menu || typeof menu._itemsFor !== 'function' || typeof menu._runAction !== 'function') return [];
    let items = [];
    try { items = menu._itemsFor(ctx.ui, layer) || []; } catch { return []; }
    const noun = layer.isGroup ? 'group' : 'layer';
    const name = layer.name || layer.id;
    const out = [];
    items.forEach((item) => {
      const re = item && LAYER_VERBS[item.key];
      if (!re) return;
      const m = re.exec(item.label || '');
      const label = m ? `${m[1]} ${noun} '${name}'` : item.label;
      const cmd = { id: `layer:${item.key}`, label, group: 'Commands', category: 'Layer', keywords: ['layer'], boost: 4, enabled: item.disabled !== true, run: () => menu._runAction(ctx.ui, layer, item.key) };
      if (item.disabled && item.reason) cmd.reason = item.reason;
      out.push(cmd);
    });
    return out;
  }

  /** Wire the standard sources into a registry (menus first, so their order leads each group). */
  function registerDefaults(registry) {
    [menuSource, layerSource, algorithmSource, presetSource, panelSource].forEach((src) => registry.addSource(src));
    return registry;
  }

  UI.CommandSources = { menuSource, algorithmSource, presetSource, panelSource, layerSource, registerDefaults, addAlgorithmLayer };
})();
