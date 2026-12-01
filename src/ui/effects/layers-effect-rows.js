/*
 * Vectura Studio - Layer Effects rows in the Layers panel (Vectura.UI.LayersEffectRows).
 *
 * Under each layer or group row that owns effects:
 *   - an fx badge on the row itself (count + caret; click collapses, drag moves/copies all effects);
 *   - an "Effects" sub-row with the master eye (drags like the badge);
 *   - one row per effect: eye, category dot, name, lock, right-end grip (reorder / move / copy);
 *   - a hint row under a layer that has none (⌥-drag fx onto this layer to copy effects).
 * Collapse is stored in layer.effectsCollapsed (a UI flag, not an undo step).
 *
 * renderLayers() builds the cards as before, then makes ONE call after the tree is
 * built: LayersEffectRows.decorateList(ui, listEl). That adds the badge to each card or
 * group header, stamps data-drop-layer on every row that can take a drop, and inserts
 * the effect block directly after its card (inside the same tree wrapper, so the tree
 * connector lines are unchanged). All pointer dragging lives in Vectura.UI.FxDrag.
 *
 * Mutations go through ui.effects (Vectura.UI.EffectsCommands): one undo step each,
 * toasts and events included. Right-click, Shift+F10 and the ContextMenu key call
 * Vectura.UI.Menus.LayerContext.openForTarget when it exists (unit 2C).
 *
 * DOM contract (plan section 3.9): rows carry data-drop-layer="<ownerId>"; effect rows
 * also carry data-effect-id, data-drop-index and data-fx-keyscope; the badge carries
 * data-fx-badge, the sub-row data-fx-subrow and the hint row data-fx-hint.
 */
(() => {
  const Vectura = (window.Vectura = window.Vectura || {});
  Vectura.UI = Vectura.UI || {};
  const UI = Vectura.UI;

  const T = () => Vectura.EFFECTS_UI || {};
  const fmt = (tpl, vars) => (T().format ? T().format(tpl, vars) : tpl);
  const plural = (n, noun) => (T().plural ? T().plural(n, noun) : `${n} ${noun}`);
  const typeName = (e) => (T().typeName ? T().typeName(e) : String(e && e.type));

  const HINT_KEY = 'vectura.fx.hintDone';
  const DBL_MS = 350;

  // ---- icons (12 px layer family; the eye/caret/grip sizes match the mockup) ------
  const svg = (inner, w = 14, h = 14, vb = '0 0 16 16', extra = '') => (
    `<svg width="${w}" height="${h}" viewBox="${vb}" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" ${extra}>${inner}</svg>`
  );
  const ICON = {
    eye: svg('<path d="M1.5 8S4 3.5 8 3.5 14.5 8 14.5 8 12 12.5 8 12.5 1.5 8 1.5 8z"/><circle cx="8" cy="8" r="2"/>'),
    spark: svg('<path d="M6.5 2.5l1.2 3.3 3.3 1.2-3.3 1.2-1.2 3.3-1.2-3.3L2 7l3.3-1.2z"/><path d="M12 9.5l.6 1.6 1.6.6-1.6.6-.6 1.6-.6-1.6-1.6-.6 1.6-.6z"/>', 14, 14, '0 0 16 16', 'stroke-width="1.2"'),
    caret: svg('<path d="M1.5 3l2.5 2.5L6.5 3"/>', 7, 7, '0 0 8 8', 'stroke-width="1.4"'),
    lock: svg('<rect x="3.5" y="7" width="9" height="6.5" rx="1.2"/><path d="M5.5 7V5.2a2.5 2.5 0 0 1 5 0V7"/>', 10, 10),
    grip: '<svg width="12" height="16" viewBox="0 0 12 16" fill="currentColor" aria-hidden="true"><circle cx="3.5" cy="3.5" r="1.25"/><circle cx="8.5" cy="3.5" r="1.25"/><circle cx="3.5" cy="8" r="1.25"/><circle cx="8.5" cy="8" r="1.25"/><circle cx="3.5" cy="12.5" r="1.25"/><circle cx="8.5" cy="12.5" r="1.25"/></svg>',
  };

  const el = (tag, cls, attrs) => {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (attrs) for (const k of Object.keys(attrs)) if (attrs[k] !== undefined && attrs[k] !== null) n.setAttribute(k, attrs[k]);
    return n;
  };

  const engineOf = (ui) => ui && ui.app && ui.app.engine;
  const ownerOf = (ui, id) => { const e = engineOf(ui); return e && e.getLayerById ? e.getLayerById(id) : null; };
  const categoryOf = (type) => {
    const def = Vectura.Effects && Vectura.Effects.get ? Vectura.Effects.get(type) : null;
    return (def && def.category) || 'extra';
  };

  // ---- hint row visibility (hidden after the first successful drop or paste) -------
  const hintDone = () => { try { return window.localStorage.getItem(HINT_KEY) === '1'; } catch (_e) { return false; } };
  const markHintDone = () => { try { window.localStorage.setItem(HINT_KEY, '1'); } catch (_e) { /* no storage */ } };

  // ---- selection ------------------------------------------------------------------
  // Select one owner the way a plain row click does, and re-render. Returns true when it re-rendered.
  const selectOwner = (ui, id) => {
    const engine = engineOf(ui);
    const renderer = ui.app && ui.app.renderer;
    if (!engine || !renderer || !ownerOf(ui, id)) return false;
    const ids = renderer.selectedLayerIds;
    if (ids && ids.size === 1 && ids.has(id) && engine.activeLayerId === id) return false;
    renderer.setSelection([id], id);
    engine.activeLayerId = id;
    ui.lastLayerClickId = id;
    if (ui.buildControls) ui.buildControls();
    if (ui.updateFormula) ui.updateFormula();
    if (ui.app.render) ui.app.render();
    ui.renderLayers();
    return true;
  };

  const focusRow = (ui, selector) => {
    const list = document.getElementById('layer-list');
    const n = list && list.querySelector(selector);
    if (n && n.focus) n.focus({ preventScroll: false });
  };

  const openMenu = (ui, target, anchor, source) => {
    const LC = UI.Menus && UI.Menus.LayerContext;
    if (!LC || typeof LC.openForTarget !== 'function') return false;
    LC.openForTarget(ui, target, anchor, { source });
    return true;
  };

  // ---- one-time wiring per ui ---------------------------------------------------------
  const install = (ui, list) => {
    if (!list) return;
    if (!list._fxRowsWired) {
      list._fxRowsWired = true;
      if (list.tabIndex < 0 || list.getAttribute('tabindex') === null) list.setAttribute('tabindex', '-1');
      // Right-click on the badge or an fx row opens the fx menus (2C). Capture phase so the
      // layer-row menu on the same list never also opens.
      list.addEventListener('contextmenu', (ev) => {
        const t = ev.target && ev.target.closest ? ev.target : null;
        if (!t) return;
        const badge = t.closest('.l6-fx');
        const row = t.closest('.l6-fxr');
        const sub = t.closest('[data-fx-subrow]');
        const hint = t.closest('[data-fx-hint]');
        let target = null;
        if (badge) target = { kind: 'fxBadge', ownerId: badge.closest('[data-lvl-id]').dataset.lvlId };
        else if (row) target = { kind: 'effect', ownerId: row.dataset.dropLayer, effectId: row.dataset.effectId };
        else if (sub) target = { kind: 'fxSubrow', ownerId: sub.dataset.dropLayer };
        else if (hint) { ev.preventDefault(); ev.stopPropagation(); return; }
        if (!target) return;
        ev.preventDefault();
        if (UI.TouchHold && UI.TouchHold.isSuppressingContextMenu && UI.TouchHold.isSuppressingContextMenu()) { ev.stopPropagation(); return; }
        if (openMenu(ui, target, { x: ev.clientX, y: ev.clientY }, 'mouse')) ev.stopPropagation();
      }, true);
    }
    if (!ui._fxRowsEvents) {
      ui._fxRowsEvents = true;
      // Selection highlight follows ui.effects without a re-render.
      window.addEventListener('vectura:effect-select', (ev) => syncSelected(ev && ev.detail));
      window.addEventListener('vectura:effects-hidden', () => syncHidden(ui));
      // First successful drop or paste retires the hint row.
      window.addEventListener('vectura:effects-changed', (ev) => {
        const r = ev && ev.detail && ev.detail.reason;
        if (r === 'paste' || r === 'move' || r === 'copy' || r === 'move-all' || r === 'copy-all') {
          if (!hintDone()) { markHintDone(); const l = document.getElementById('layer-list'); if (l) l.querySelectorAll('[data-fx-hint]').forEach((h) => h.remove()); }
        }
      });
    }
    const FxDrag = UI.FxDrag;
    if (FxDrag && typeof FxDrag.install === 'function') FxDrag.install(ui, list);
    bindTouchHold(ui, list);
  };

  // Touch / pen long-press (500 ms, 10 px slop) opens the fx menus on the badge, the Effects
  // sub-row and effect rows (spec 1.1, behavior 30). The layer rows keep their own hold in
  // layers-panel.js. Drags start only from the grip / badge, and a started drag cancels the hold.
  const bindTouchHold = (ui, list) => {
    const TH = UI.TouchHold;
    if (!TH || typeof TH.bind !== 'function' || list._fxTouchHold) return;
    list._fxTouchHold = TH.bind(list, {
      selector: '[data-fx-badge], [data-fx-subrow], .l6-fxr',
      pointerTypes: ['touch', 'pen'],
      resolve: (t, e) => {
        if (e && e.target && e.target.closest && e.target.closest('.l6-grip, .l6-eye')) return null;
        let target = null;
        let key = null;
        if (t.matches('[data-fx-badge]')) {
          const host = t.closest('[data-lvl-id]');
          if (host) { target = { kind: 'fxBadge', ownerId: host.dataset.lvlId }; key = `badge:${host.dataset.lvlId}`; }
        } else if (t.matches('.l6-fxr')) {
          target = { kind: 'effect', ownerId: t.dataset.dropLayer, effectId: t.dataset.effectId };
          key = `fx:${t.dataset.effectId}`;
        } else if (t.matches('[data-fx-subrow]')) {
          target = { kind: 'fxSubrow', ownerId: t.dataset.dropLayer };
          key = `sub:${t.dataset.dropLayer}`;
        }
        if (!target) return null;
        t._fxHoldTarget = target;
        return { key, anchorEl: t };
      },
      shouldYield: () => !!(UI.FxDrag && UI.FxDrag.isDragging && UI.FxDrag.isDragging()),
      onFire: ({ x, y, target }) => {
        const tg = target && target._fxHoldTarget;
        if (tg) openMenu(ui, tg, { x, y }, 'touch');
      },
    });
  };

  const isTouchUi = () => !!(document.body && document.body.classList.contains('touch-ui'));
  const syncHidden = (ui) => {
    const hidden = !!(ui && ui.effects && ui.effects.state && ui.effects.state.hidden);
    if (document.body) document.body.classList.toggle('fx-all-hidden', hidden);
  };

  const syncSelected = () => {
    const list = document.getElementById('layer-list');
    const ui = window.app && window.app.ui;
    if (!list || !ui || !ui.effects) return;
    const sel = ui.effects.state.selected;
    list.querySelectorAll('.l6-fxr').forEach((r) => {
      r.classList.toggle('is-selected', sel.get(r.dataset.dropLayer) === r.dataset.effectId);
    });
  };

  // ---- builders --------------------------------------------------------------------------
  const unsupportedOwner = (ui, id) => {
    try { return ui.effects.targets([id]).unsupported.length > 0; } catch (_e) { return false; }
  };

  const buildBadge = (ui, layer, n) => {
    const collapsed = !!layer.effectsCollapsed;
    const b = el('button', `l6-fx${collapsed ? ' col' : ''}${layer.effectsEnabled === false ? ' moff' : ''}`, {
      type: 'button',
      'data-fx-badge': '1',
      'aria-expanded': String(!collapsed),
      'aria-label': isTouchUi()
        ? `${plural(n, 'effect')} on ${layer.name}: drag to move, tap to ${collapsed ? 'expand' : 'collapse'}, hold for menu`
        : `${plural(n, 'effect')} on ${layer.name}: drag to move, Option-drag to copy, click to ${collapsed ? 'expand' : 'collapse'}`,
      title: isTouchUi()
        ? `${plural(n, 'effect')}. Drag to move, tap to ${collapsed ? 'expand' : 'collapse'}.`
        : `${plural(n, 'effect')}. Drag to move, ⌥-drag to copy. Click to ${collapsed ? 'expand' : 'collapse'}.`,
    });
    b.innerHTML = `<span class="l6-fxt">fx</span><span class="l6-fxn">${n}</span>${ICON.caret}`;
    b.addEventListener('click', (ev) => {
      ev.stopPropagation();
      layer.effectsCollapsed = !layer.effectsCollapsed;
      ui.renderLayers();
      const list = document.getElementById('layer-list');
      const again = list && list.querySelector(`[data-lvl-id="${layer.id}"] .l6-fx`);
      if (again) again.focus({ preventScroll: true });
    });
    return b;
  };

  const eyeButton = (on, label, attrs) => {
    const b = el('button', `l6-eye${on ? '' : ' off'}`, { type: 'button', 'aria-pressed': String(!!on), 'aria-label': label, tabindex: '-1', ...(attrs || {}) });
    b.innerHTML = ICON.eye;
    return b;
  };

  const buildSubRow = (ui, layer, n) => {
    const row = el('div', `l6-row l6-sub efx${layer.effectsEnabled === false ? ' moff-row' : ''}`, {
      'data-fx-subrow': '1', 'data-drop-layer': layer.id, tabindex: '0', role: 'group',
      'aria-label': `Effects on ${layer.name}`,
    });
    const on = layer.effectsEnabled !== false;
    const L = T().labels || {};
    const eye = eyeButton(on, fmt(on ? L.hideEffectsOn : L.showEffectsOn, { count: layer.name }), { 'data-master': '1', title: 'Show or hide all effects on this layer' });
    eye.addEventListener('click', (ev) => {
      ev.stopPropagation();
      ui.effects.run('toggle-master', { ownerId: layer.id });
      focusRow(ui, `[data-fx-subrow][data-drop-layer="${layer.id}"] .l6-eye`);
    });
    const spk = el('span', 'spk'); spk.innerHTML = ICON.spark;
    const nm = el('span', 'nm'); nm.textContent = (T().labels || {}).effectsTab || 'Effects';
    row.append(eye, spk, nm);
    // Action icons: same buttons (.lvl-ab) and glyphs (Icons.layer) as the layer rows' action strip.
    const I = (ui && ui._LVL_I) || (Vectura.Icons && Vectura.Icons.layer) || {};
    const acts = el('span', 'l6-fxacts');
    const mkAct = (cls, cmd, icon, title) => {
      const b = el('button', `lvl-ab l6-fxact ${cls}`, { type: 'button', title, 'aria-label': title, 'data-fx-act': cmd, tabindex: '-1' });
      if (typeof icon === 'function') b.innerHTML = icon();
      b.addEventListener('click', (ev) => {
        ev.stopPropagation();
        ui.effects.run(cmd, { ownerId: layer.id });
      });
      b.addEventListener('pointerdown', (ev) => ev.stopPropagation());
      return b;
    };
    acts.append(
      mkAct('exp', 'expand', I.expand, L.expandEffects || 'Expand effects'),
      mkAct('dup', 'duplicate-all', I.dup, L.duplicateEffects || 'Duplicate effects'),
      mkAct('del', 'clear', I.trash, L.clearEffects || 'Clear effects'),
    );
    row.appendChild(acts);
    row.addEventListener('click', (ev) => {
      if (ev.target.closest('.l6-eye, .l6-fxacts')) return;
      selectOwner(ui, layer.id);
      const first = (layer.effects || [])[0];
      if (first) ui.effects.focusEffect(layer.id, first.id, { flash: false });
    });
    row.addEventListener('keydown', (ev) => {
      if (ev.code === 'F10' && ev.shiftKey || ev.code === 'ContextMenu') {
        ev.preventDefault(); ev.stopPropagation();
        openMenu(ui, { kind: 'fxSubrow', ownerId: layer.id }, row, 'keyboard');
      } else if (ev.key === 'Enter') {
        ev.preventDefault(); ev.stopPropagation();
        selectOwner(ui, layer.id);
        const first = (layer.effects || [])[0];
        if (first) ui.effects.focusEffect(layer.id, first.id, { flash: true });
      }
    });
    return row;
  };

  const buildEffectRow = (ui, layer, effect, i, n) => {
    const name = typeName(effect);
    const dis = effect.enabled === false;
    const cat = categoryOf(effect.type);
    const sel = ui.effects.state.selected.get(layer.id) === effect.id;
    const row = el('div', `l6-row l6-sub l6-fxr${dis ? ' dis' : ''}${layer.effectsEnabled === false ? ' moff' : ''}${sel ? ' is-selected' : ''}${effect.locked ? ' is-locked' : ''}`, {
      'data-drop-layer': layer.id,
      'data-effect-id': effect.id,
      'data-drop-index': String(i),
      'data-fx-keyscope': '1',
      'data-type': effect.type,
      'data-cat': cat,
      tabindex: '0',
      role: 'group',
      'aria-label': `${name}${dis ? ', off' : ''}, effect ${i + 1} of ${n} on ${layer.name}`,
    });
    row.style.setProperty('--fx-row-color', `var(--fx-cat-${cat}, var(--ui-accent))`);
    const eye = eyeButton(!dis, dis ? `Show ${name}` : `Hide ${name}`, { 'data-eye': '1', title: dis ? 'Show effect' : 'Hide effect' });
    eye.addEventListener('click', (ev) => {
      ev.stopPropagation();
      ui.effects.run('toggle', { ownerId: layer.id, effectId: effect.id });
      focusRow(ui, `[data-effect-id="${effect.id}"] .l6-eye`);
    });
    const dot = el('i', 'l6-fxdot'); dot.setAttribute('aria-hidden', 'true');
    const catDef = (UI.FxCategories && UI.FxCategories[cat]) || null;
    const glyph = el('span', 'l6-fxcat'); glyph.setAttribute('aria-hidden', 'true');
    if (catDef && typeof catDef.icon === 'function') glyph.innerHTML = catDef.icon();
    const nm = el('span', 'nm', { title: name }); nm.textContent = name;
    row.append(eye, dot, glyph, nm);
    if (effect.locked) {
      const lk = el('span', 'l6-fxlock', { title: 'Effect is locked', 'aria-label': 'Locked' });
      lk.innerHTML = ICON.lock;
      row.appendChild(lk);
    }
    const grip = el('span', 'l6-grip', { title: 'Drag to reorder or move', 'aria-hidden': 'true' });
    grip.innerHTML = ICON.grip;
    row.appendChild(grip);

    const pick = (flash) => {
      selectOwner(ui, layer.id);
      ui.effects.focusEffect(layer.id, effect.id, { flash });
    };
    row.addEventListener('click', (ev) => {
      if (ev.target.closest('.l6-eye')) return;
      const now = ev.timeStamp;
      const last = ui._fxLastClick;
      const dbl = !!(last && last.id === effect.id && now >= last.t && now - last.t < DBL_MS);
      ui._fxLastClick = dbl ? null : { id: effect.id, t: now };
      pick(dbl);
    });
    row.addEventListener('keydown', (ev) => onRowKey(ui, ev, layer.id, effect.id, row, pick));
    return row;
  };

  // Keyboard on a focused effect row (spec 4.3 and 1.4): they never reach the app's nudge or
  // Delete-layer handlers (shortcuts.js also returns early on [data-fx-keyscope]).
  const onRowKey = (ui, ev, ownerId, effectId, row, pick) => {
    const stop = () => { ev.preventDefault(); ev.stopPropagation(); };
    if (ev.altKey && !ev.metaKey && !ev.ctrlKey && (ev.code === 'ArrowUp' || ev.code === 'ArrowDown')) {
      stop();
      ui.effects.run('reorder', { ownerId, effectId, delta: ev.code === 'ArrowUp' ? -1 : 1 });
      focusRow(ui, `[data-effect-id="${effectId}"]`);
    } else if (ev.key === 'Backspace' || ev.key === 'Delete') {
      stop();
      const rows = [...row.parentElement.querySelectorAll('.l6-fxr')];
      const next = rows[rows.indexOf(row) + 1] || rows[rows.indexOf(row) - 1];
      ui.effects.run('remove', { ownerId, effectId });
      if (next) focusRow(ui, `[data-effect-id="${next.dataset.effectId}"]`);
    } else if ((ev.code === 'F10' && ev.shiftKey) || ev.code === 'ContextMenu') {
      stop();
      openMenu(ui, { kind: 'effect', ownerId, effectId }, row, 'keyboard');
    } else if (ev.key === 'Enter') {
      stop();
      pick(true);
    } else if (!ev.altKey && !ev.shiftKey && (ev.code === 'ArrowUp' || ev.code === 'ArrowDown')) {
      const rows = [...row.closest('[data-fx-block]').querySelectorAll('[data-fx-subrow],.l6-fxr')];
      const at = rows.indexOf(row) + (ev.code === 'ArrowUp' ? -1 : 1);
      if (rows[at]) { stop(); rows[at].focus(); }
    }
  };

  const buildHint = (layer) => {
    const h = el('div', 'l6-hint', { 'data-fx-hint': '1', 'data-drop-layer': layer.id });
    const s = el('span');
    const D = T().drag || {};
    s.textContent = isTouchUi()
      ? D.hintTouch
      : D.hint;
    h.appendChild(s);
    return h;
  };

  const buildBlock = (ui, layer, { rows, hint }) => {
    const effects = layer.effects || [];
    const block = el('div', 'l6-fxblock', { 'data-fx-block': layer.id });
    if (rows) {
      block.appendChild(buildSubRow(ui, layer, effects.length));
      effects.forEach((e, i) => block.appendChild(buildEffectRow(ui, layer, e, i, effects.length)));
    }
    if (hint) block.appendChild(buildHint(layer));
    return block;
  };

  // Mirror containers only exist in pre-v3 documents (the migration keeps the ones it cannot
  // convert exactly). They get a tag here and "Convert to group effect" in their menu.
  const isLegacyMirror = (layer) => !!(layer && layer.isGroup && layer.containerRole === 'modifier'
    && layer.modifier && layer.modifier.type === 'mirror');
  const LEGACY_COPY = {
    tag: 'Legacy mirror',
    title: 'An older Mirror group. Convert it to a group effect to edit it in the Effects tab.',
    convert: 'Convert',
    convertTitle: 'Convert to group effect',
  };
  // A row under the group header (a header has no room for a tag): the tag plus a Convert button.
  const buildLegacyRow = (ui, layer) => {
    const copy = { ...LEGACY_COPY, ...(T().legacyMirror || {}) };
    const row = el('div', 'l6-row l6-sub l6-legacyrow', { 'data-drop-layer': layer.id, role: 'group', 'aria-label': `${copy.tag}: ${layer.name}` });
    const tag = el('span', 'l6-legacy', { 'data-legacy-mirror': layer.id, title: copy.title });
    tag.textContent = copy.tag;
    const gap = el('span', 'nm');
    const btn = el('button', 'l6-legacy-cv', { type: 'button', 'data-legacy-convert': layer.id, title: copy.convertTitle, 'aria-label': `${copy.convertTitle}: ${layer.name}` });
    btn.textContent = copy.convert;
    btn.addEventListener('click', (ev) => {
      ev.stopPropagation();
      const LC = UI.Menus && UI.Menus.LayerContext;
      if (LC && LC.convertLegacyMirror) LC.convertLegacyMirror(ui, layer);
    });
    row.append(tag, gap, btn);
    return row;
  };

  // Place the badge in the card's first row, before the hover actions or the touch ⋯ button.
  const placeBadge = (cardEl, badge) => {
    // Touch: row 1 only has room for the name, so the badge sits in row 2 with the eye and lock.
    const r2 = isTouchUi() ? cardEl.querySelector('.lvl-r2') : null;
    if (r2) {
      const before = r2.querySelector(':scope > .lvl-aico, :scope > .lvl-pen-dot');
      r2.insertBefore(badge, before || null);
      return true;
    }
    const host = cardEl.querySelector('.lvl-r1') || cardEl.querySelector('.lvl-grp-content');
    if (!host) return false;
    const before = host.querySelector(':scope > .lvl-grp-acts, :scope > .lvl-more');
    host.insertBefore(badge, before || null);
    return true;
  };

  // The one call from renderLayers(): decorate every card and group header in `list`.
  const decorateList = (ui, list) => {
    if (!list || !ui || !ui.effects) return;
    install(ui, list);
    syncHidden(ui);
    const showHint = !hintDone();
    const primary = ui.app && ui.app.engine && ui.app.engine.activeLayerId;
    let anyEffects = false;
    const cards = [...list.querySelectorAll('.lvl-card[data-lvl-id], .lvl-grp-hdr[data-lvl-id]')];
    const owners = cards.map((c) => ownerOf(ui, c.dataset.lvlId));
    owners.forEach((o) => { if (o && (o.effects || []).length) anyEffects = true; });
    cards.forEach((card, idx) => {
      const layer = owners[idx];
      if (layer && isLegacyMirror(layer)) card.after(buildLegacyRow(ui, layer));
      if (!layer || unsupportedOwner(ui, layer.id)) return;
      card.setAttribute('data-drop-layer', layer.id);
      const n = (layer.effects || []).length;
      if (n) {
        const badge = buildBadge(ui, layer, n);
        if (placeBadge(card, badge)) card.classList.add('has-fx');
        if (!layer.effectsCollapsed) card.after(buildBlock(ui, layer, { rows: true, hint: false }));
      } else if (showHint && anyEffects && layer.id === primary && !layer.isGroup) {
        card.after(buildBlock(ui, layer, { rows: false, hint: true }));
      }
    });
  };

  UI.LayersEffectRows = Object.assign(UI.LayersEffectRows || {}, {
    decorateList, selectOwner, markHintDone, hintDone, install, isLegacyMirror,
  });
})();
