/**
 * Vectura menubar (Phase 2 step 3 second extraction from src/ui/ui.js).
 *
 * Exposes window.Vectura.UI.MenuBar — currently setTopMenuOpen(),
 * initTopMenuBar(), and triggerTopMenuAction(), lifted verbatim from the
 * legacy `class UI` IIFE. The legacy UI prototype keeps thin delegators that
 * `.call(this)` into this module so `this` remains the UI instance and state
 * (`this.openTopMenuTrigger`, `this.topMenuTriggers`) lives on the instance
 * exactly as it did before extraction.
 *
 * `handleTopMenuShortcut()` and `bindShortcuts()` are NOT moved here: per §2.4
 * they route to `src/ui/shortcuts.js` (Phase 2 step 5). The shortcut handler
 * also calls back into menubar via `this.triggerTopMenuAction(...)`, which now
 * resolves through the prototype delegator into this module.
 *
 * Closure-captured legacy IIFE locals (just `getEl`) are injected once via
 * MenuBar.bind(deps) from the legacy ui.js IIFE, mirroring the
 * algo-config-panel and theme-switcher patterns.
 *
 * Compile gate at tests/unit/menubar-compile.test.js mirrors
 * theme-switcher-compile — JSDOM load + contract surface + clear pre-bind
 * error + smoke test on a constructed top-menubar fixture.
 */
(() => {
  const G = (typeof window !== 'undefined' ? window : globalThis);
  const Vectura = G.Vectura = G.Vectura || {};
  const UI = Vectura.UI = Vectura.UI || {};

  let DEPS = null;

  const requireDeps = (name) => {
    if (!DEPS) {
      throw new Error(`MenuBar.${name} invoked before MenuBar.bind(deps) — load order broken`);
    }
    return DEPS;
  };

  function setTopMenuOpen(trigger = null, open = true) {
    if (open && trigger) {
      // Refresh per-item enabled state (e.g. export greyed when canvas empty)
      // before the panel reveals so the user sees current truth.
      try { this.refreshTopMenuItemStates?.(); } catch { /* defensive — never block menu open */ }
    }
    const triggers = Array.isArray(this.topMenuTriggers) ? this.topMenuTriggers : [];
    const nextTrigger = open ? trigger : null;
    triggers.forEach((btn) => {
      const panel = btn.parentElement?.querySelector('[data-top-menu-panel]');
      const isActive = Boolean(nextTrigger) && btn === nextTrigger;
      btn.classList.toggle('open', isActive);
      btn.setAttribute('aria-expanded', isActive ? 'true' : 'false');
      if (panel) {
        panel.classList.toggle('open', isActive);
        panel.hidden = !isActive;
      }
    });
    // Effect submenus never stay open across menu opens.
    document.querySelectorAll('.top-menu-subpanel[data-effect-cat]').forEach((p) => {
      p.hidden = true;
      p.parentElement?.querySelector(':scope > .top-menu-item')?.setAttribute('aria-expanded', 'false');
    });
    this.openTopMenuTrigger = nextTrigger || null;
    if (nextTrigger) {
      const openPanel = nextTrigger.parentElement?.querySelector('[data-top-menu-panel]');
      if (openPanel) clearResizerOverlap(openPanel);
    }
  }

  // Static-guard round 3: on touch-wide an open top menu must not PART-cover a pane resizer strip. A part-covered strip leaves
  // a sliver under 24 px that a finger drag can hit; it resized the pane (290 -> 250) and closed the menu. A menu that covers
  // the strip's whole width leaves nothing to hit and stays where it is. The panel hangs from its trigger (left: 0), so a
  // part-covering panel moves sideways until its edge clears the strip: right of the left strip, left of the right strip.
  function clearResizerOverlap(panel) {
    panel.style.left = '';
    panel.style.width = '';
    panel.style.minWidth = '';
    if (!document.body.classList.contains('touch-wide-layout')) return;
    const pr = panel.getBoundingClientRect();
    if (pr.width < 1) return;
    const vw = document.documentElement.clientWidth || window.innerWidth;
    let shift = 0;
    for (const id of ['left-resizer', 'right-resizer']) {
      const el = document.getElementById(id);
      const r = el && el.getBoundingClientRect();
      if (!r || r.width < 1 || pr.top >= r.bottom || pr.bottom <= r.top) continue;
      const l = pr.left + shift; const rt = l + pr.width;
      if (l > r.left && l < r.right) shift += r.right - l; // the panel's left edge lies inside the strip
      else if (rt > r.left && rt < r.right) shift -= rt - r.left; // its right edge lies inside the strip
    }
    if (pr.left + shift < 0) shift = -pr.left;
    if (pr.left + shift + pr.width > vw) shift = vw - pr.width - pr.left;
    if (!shift) return;
    panel.style.left = `${Math.round(shift)}px`;
    // Shrinking from the left edge keeps the right edge where it was, so the controls to the right of the panel stay
    // reachable. The panel keeps the shift alone when its items no longer fit the narrower width.
    if (shift > 0) {
      const narrow = Math.round(pr.width - shift);
      panel.style.minWidth = `${narrow}px`;
      panel.style.width = `${narrow}px`;
      const tight = Array.from(panel.querySelectorAll('*')).some((c) => c.scrollWidth > c.clientWidth + 1 && getComputedStyle(c).overflow !== 'visible');
      if (tight || panel.scrollWidth > panel.clientWidth + 1) { panel.style.minWidth = ''; panel.style.width = ''; }
    }
  }

  /**
   * Refresh enabled/disabled state on top-menu items whose availability
   * depends on document state. Currently gates `#btn-export` on whether the
   * canvas has anything to export (≥1 non-group layer).
   *
   * Called from setTopMenuOpen (when opening) and triggerTopMenuAction so
   * both pointer and keyboard-shortcut paths see fresh state.
   */
  function refreshTopMenuItemStates() {
    const { getEl } = requireDeps('refreshTopMenuItemStates');
    const setEnabled = (btnId, on, title) => {
      const el = getEl(btnId, { silent: true });
      if (!el) return;
      if (on) {
        el.removeAttribute('disabled');
        el.removeAttribute('aria-disabled');
        if (title) el.removeAttribute('title');
      } else {
        el.setAttribute('disabled', '');
        el.setAttribute('aria-disabled', 'true');
        if (title) el.setAttribute('title', title);
      }
    };

    const layers = this.app?.engine?.layers || [];
    const hasContent = layers.some((l) => l && !l.isGroup);
    setEnabled('btn-export', hasContent, 'Add a layer to enable export');
    // Insert > 3D entries depend on the scene selection; refresh on every open path (pointer and keyboard).
    try { this.syncInsertMenu3d?.(); } catch { /* defensive */ }
    setEnabled('btn-send-to-plotter', hasContent, 'Add a layer to enable Send to Plotter');
    /* w2-output */ setEnabled('btn-device-output', hasContent, 'Add a layer to enable Device Output'); /* end w2-output */ /* w3-output-a */ setEnabled('btn-plot-prep', hasContent, 'Add a layer to enable Plot Preparation'); /* end w3-output-a */

    // Mirror the canvas context-menu enabled states onto the Object/Edit menu
    // items so the same verbs gate identically (P3 feedback: every right-click
    // control lives in the menu system too).
    const CCM = window.Vectura && window.Vectura.UI && window.Vectura.UI.CanvasContextMenu;
    const st = (CCM && CCM.getCommandStates) ? CCM.getCommandStates() : {};
    setEnabled('btn-menu-duplicate', !!st.duplicate);
    setEnabled('btn-menu-delete', !!st.delete);
    setEnabled('btn-object-flip-h', !!st['flip-h']);
    setEnabled('btn-object-flip-v', !!st['flip-v']);
    setEnabled('btn-object-simplify', !!st.simplify);
    setEnabled('btn-object-smooth', !!st.smooth);
    setEnabled('btn-object-transform', !!st.transform);
    setEnabled('btn-object-edit-path', !!st.simplify); // pathEditable proxy

    const r = this.app?.renderer;
    const sel = (r && r.getSelectedLayers) ? (r.getSelectedLayers() || []) : [];
    // Group/Ungroup: Group when a multi selection; Ungroup when a group is
    // selected OR a group child is selected (ungroupSelection also extracts a
    // selected child from its parent — don't disable that path).
    setEnabled('btn-group-layers', !!st.group);
    setEnabled('btn-ungroup-layers', !!st.ungroup || sel.some((l) => l && l.parentId));
    // Isolate vs Exit Isolation are mutually exclusive by isolation state.
    const isolated = !!(this.app?.renderer?.groupEditMode?.groupId);
    setEnabled('btn-object-isolate', !!st.isolate && !isolated);
    setEnabled('btn-object-exit-isolation', isolated);

    setEnabled('btn-object-outline-text', sel.some((l) => l && l.type === 'text'));
    setEnabled('btn-object-lock', sel.length > 0);
    // TUX-031: Arrange verbs act on the selected non-group layers (moveSelectedLayers ignores groups).
    const canArrange = sel.some((l) => l && !l.isGroup);
    ['bring-forward', 'send-backward', 'bring-to-front', 'send-to-back'].forEach((n) => setEnabled(`btn-object-${n}`, canArrange));
    const locked = this.app?.ui?.layerLockedIds;
    setEnabled('btn-object-unlock', !!(locked && locked.size > 0));

    // Layer Effects: Edit ▸ Cut/Copy/Paste and the Effect menu (2C).
    try { refreshEffectMenuStates.call(this); } catch { /* defensive */ }

    // Contextual Task Bar checkmark reflects the current enabled state.
    const cbCheck = getEl('view-context-bar-checkmark', { silent: true });
    if (cbCheck) {
      const CB = window.Vectura && window.Vectura.UI && window.Vectura.UI.ContextBar;
      const on = (CB && CB.isEnabled) ? CB.isEnabled() : true;
      cbCheck.style.visibility = on ? 'visible' : 'hidden';
    }
  }

  // Wire the Object/Edit/View menu commands added for P3. Each reuses an
  // existing verb: context-menu commands via CanvasContextMenu.runCommand, plus
  // a few task-bar-only verbs (edit path, lock/unlock, outline text, task-bar
  // toggle). Idempotent per element.
  function wireTopMenuCommands() {
    const { getEl } = requireDeps('wireTopMenuCommands');
    const ccm = () => (window.Vectura && window.Vectura.UI && window.Vectura.UI.CanvasContextMenu) || null;
    const run = (id) => { const m = ccm(); if (m && m.runCommand) m.runCommand(id); };
    const self = this;
    const wire = (btnId, fn) => {
      const el = getEl(btnId, { silent: true });
      if (!el || el._vecturaMenuWired) return;
      el._vecturaMenuWired = true;
      el.addEventListener('click', (e) => {
        e.preventDefault();
        try { fn(); } finally { self.setTopMenuOpen(null, false); }
      });
    };

    wire('btn-menu-duplicate', () => run('duplicate'));
    wire('btn-menu-delete', () => run('delete'));
    wire('btn-object-flip-h', () => run('flip-h'));
    wire('btn-object-flip-v', () => run('flip-v'));
    wire('btn-object-bring-forward', () => self.arrangeSelection('forward'));
    wire('btn-object-send-backward', () => self.arrangeSelection('backward'));
    wire('btn-object-bring-to-front', () => self.arrangeSelection('top'));
    wire('btn-object-send-to-back', () => self.arrangeSelection('bottom'));
    wire('btn-object-isolate', () => run('isolate'));
    // Exit Isolation must work even with no selection (an isolated empty blend);
    // buildItems()/runCommand only expose it when something is selected, so call
    // the renderer verb directly to match the isolation-based enabled gate.
    wire('btn-object-exit-isolation', () => { self.app?.renderer?.exitGroupEditMode?.(); });
    wire('btn-object-simplify', () => run('simplify'));
    wire('btn-object-smooth', () => run('smooth'));
    wire('btn-object-transform', () => run('transform'));
    wire('btn-object-edit-path', () => {
      const a = self.app;
      if (a && a.ui && typeof a.ui.setActiveTool === 'function') a.ui.setActiveTool('direct');
      else a?.renderer?.setTool?.('direct');
    });
    wire('btn-object-lock', () => self._menuToggleLock(true));
    wire('btn-object-unlock', () => self._menuToggleLock(false));
    wire('btn-object-outline-text', () => self._menuOutlineText());
    try { wireEffectMenu.call(this, wire); } catch (err) { if (typeof console !== 'undefined') console.error(err); }
    wire('btn-view-lights-off', () => { self.app?.renderer?.toggleLightsOff?.(); });
    /* w4-heatmap */
    wire('btn-view-ink-heatmap', () => { window.Vectura?.UI?.InkHeatmapView?.toggle?.(self.app?.renderer); });
    const hmChip = getEl('ink-heatmap-chip', { silent: true });
    if (hmChip && !hmChip._vecturaWired) {
      hmChip._vecturaWired = true;
      hmChip.addEventListener('click', (e) => { e.preventDefault(); window.Vectura?.UI?.InkHeatmapView?.set?.(self.app?.renderer, false); });
    }
    /* end w4-heatmap */
    const chip = getEl('lights-off-chip', { silent: true });
    if (chip && !chip._vecturaWired) {
      chip._vecturaWired = true;
      chip.addEventListener('click', (e) => { e.preventDefault(); self.app?.renderer?.setLightsOff?.(false); });
    }
    wire('btn-view-context-bar-toggle', () => {
      const CB = window.Vectura && window.Vectura.UI && window.Vectura.UI.ContextBar;
      if (CB && CB.setEnabled && CB.isEnabled) CB.setEnabled(!CB.isEnabled());
      self.refreshTopMenuItemStates();
    });
  }


  // ── Layer Effects (2C): Effect menu, Edit ▸ Cut/Copy/Paste, Insert ▸ Morph Modifier ──────────────
  const EFFECT_SUBMENUS = { 'btn-effect-distort': 'distort', 'btn-effect-shape': 'shape', 'btn-effect-clip': 'clip', 'btn-effect-mirror': 'mirror' };
  const EFFECT_COMMANDS = {
    'btn-effect-apply-last': 'fx-apply-last',
    'btn-effect-copy': 'fx-copy-list',
    'btn-effect-paste': 'fx-paste',
    'btn-effect-clear': 'fx-clear',
    'btn-effect-expand': 'fx-expand',
    'btn-effect-scale': 'fx-scale',
    'btn-effect-hide-all': 'fx-hide-all',
  };

  const setItemState = (el, enabled, reason) => {
    if (!el) return;
    if (enabled) {
      el.removeAttribute('disabled');
      el.removeAttribute('aria-disabled');
      el.removeAttribute('title');
    } else {
      el.setAttribute('disabled', '');
      el.setAttribute('aria-disabled', 'true');
      if (reason) el.setAttribute('title', reason); else el.removeAttribute('title');
    }
  };

  const setItemLabel = (el, text) => {
    const span = el && el.querySelector('span');
    if (span && text && span.firstChild && span.firstChild.nodeType === 3) span.firstChild.nodeValue = text;
    else if (span && text) span.textContent = text;
  };

  // Fill a submenu panel with the category's current rows (caption row, enabled states).
  function fillEffectSubpanel(panel, catId) {
    const EM = window.Vectura?.UI?.EffectMenus;
    const ui = this;
    if (!EM || !ui.effects) return;
    const cat = EM.addItems(ui).find((row) => row.key === `fx-cat:${catId}`);
    panel.textContent = '';
    ((cat && cat.submenu) || []).forEach((row) => {
      if (row.caption) {
        const cap = document.createElement('div');
        cap.className = 'top-menu-sub-title top-menu-sub-caption';
        cap.setAttribute('role', 'presentation');
        cap.textContent = row.caption;
        panel.appendChild(cap);
        return;
      }
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'top-menu-item';
      b.setAttribute('role', 'menuitem');
      b.dataset.cmd = row.key;
      const span = document.createElement('span');
      span.textContent = row.label;
      b.appendChild(span);
      if (row.disabled) { b.setAttribute('disabled', ''); b.setAttribute('aria-disabled', 'true'); if (row.reason) b.title = row.reason; }
      panel.appendChild(b);
    });
  }

  function refreshEffectMenuStates() {
    const { getEl } = requireDeps('refreshEffectMenuStates');
    const V = window.Vectura || {};
    const EM = V.UI && V.UI.EffectMenus;
    const CB = V.UI && V.UI.LayerClipboard;
    const R = (V.EFFECTS_UI && V.EFFECTS_UI.menus && V.EFFECTS_UI.menus.reasons) || {};
    if (CB && typeof CB.canCopy === 'function' && this.app && this.app.engine) {
      setItemState(getEl('btn-menu-cut', { silent: true }), CB.canCut(this), CB.canCopy(this) ? R.locked : 'Select a layer');
      setItemState(getEl('btn-menu-copy', { silent: true }), CB.canCopy(this), 'Select a layer');
      setItemState(getEl('btn-menu-paste', { silent: true }), CB.hasClipboard(), R.nothingToPaste);
    }
    if (!EM || !this.effects) return;
    const states = EM.menubarStates(this);
    Object.keys(states).forEach((id) => {
      const st = states[id];
      const el = getEl(id, { silent: true });
      if (!el) return;
      setItemState(el, st.enabled, st.reason);
      if (id === 'btn-effect-apply-last' || id === 'btn-effect-paste') setItemLabel(el, st.label);
      if (id === 'btn-effect-hide-all') {
        el.setAttribute('role', 'menuitemcheckbox');
        el.setAttribute('aria-checked', st.checked ? 'true' : 'false');
        const span = el.querySelector('span');
        if (span && !span.querySelector('.view-menu-checkmark')) {
          const chk = document.createElement('span');
          chk.className = 'view-menu-checkmark text-vectura-accent ml-1';
          chk.setAttribute('aria-hidden', 'true');
          chk.textContent = '✓';
          span.appendChild(document.createTextNode(' '));
          span.appendChild(chk);
        }
        const mark = el.querySelector('.view-menu-checkmark');
        if (mark) mark.style.visibility = st.checked ? 'visible' : 'hidden';
      }
    });
    // An open submenu panel reflects the current selection (the Mirror caption row, disabled states).
    document.querySelectorAll('.top-menu-subpanel[data-effect-cat]:not([hidden])').forEach((panel) => fillEffectSubpanel.call(this, panel, panel.dataset.effectCat));
  }

  function wireEffectMenu(wire) {
    const { getEl } = requireDeps('wireEffectMenu');
    const self = this;
    const V = window.Vectura || {};
    const EM = () => V.UI && V.UI.EffectMenus;
    // Unhide the W0 markup (the menu bar order is File, Edit, Object, Effect, View, Insert, Help).
    const trigger = getEl('btn-menu-effect', { silent: true });
    if (trigger && trigger.parentElement) trigger.parentElement.hidden = false;
    ['btn-menu-cut', 'btn-menu-copy', 'btn-menu-paste', 'btn-insert-morph-modifier'].forEach((id) => {
      const el = getEl(id, { silent: true });
      if (el) el.hidden = false;
    });

    const CB = () => V.UI && V.UI.LayerClipboard;
    wire('btn-menu-cut', () => CB()?.cut(self));
    wire('btn-menu-copy', () => CB()?.copy(self));
    wire('btn-menu-paste', () => CB()?.paste(self));
    wire('btn-insert-morph-modifier', () => {
      self.insertMorphModifier?.();
      self.renderLayers?.();
      self.app?.render?.();
    });

    Object.keys(EFFECT_COMMANDS).forEach((id) => {
      wire(id, () => EM()?.run(self, EFFECT_COMMANDS[id], { surface: 'menubar' }));
    });

    // Submenus: wrap each category button with a panel, built on open.
    Object.keys(EFFECT_SUBMENUS).forEach((id) => {
      const btn = getEl(id, { silent: true });
      if (!btn || btn._vecturaFxSub) return;
      btn._vecturaFxSub = true;
      const catId = EFFECT_SUBMENUS[id];
      const wrap = document.createElement('div');
      wrap.className = 'top-menu-sub';
      btn.parentElement.insertBefore(wrap, btn);
      wrap.appendChild(btn);
      const panel = document.createElement('div');
      panel.id = `effect-sub-${catId}`;
      panel.className = 'top-menu-subpanel';
      panel.setAttribute('role', 'menu');
      panel.setAttribute('aria-label', btn.textContent.trim().replace(/›/g, '').trim());
      panel.dataset.effectCat = catId;
      panel.hidden = true;
      wrap.appendChild(panel);
      btn.setAttribute('aria-controls', panel.id);
      btn.setAttribute('aria-expanded', 'false');

      const place = () => {
        // Touch layouts show the submenu inline (position: static): nothing to place.
        if (window.getComputedStyle(panel).position === 'static') return;
        panel.style.left = '';
        panel.style.right = '';
        panel.style.top = '';
        const r = panel.getBoundingClientRect();
        const vw = document.documentElement.clientWidth || window.innerWidth;
        const vh = window.innerHeight;
        if (r.right > vw - 4) { panel.style.left = 'auto'; panel.style.right = 'calc(100% + 4px)'; }
        const r2 = panel.getBoundingClientRect();
        if (r2.bottom > vh - 4) panel.style.top = `${-6 - (r2.bottom - (vh - 4))}px`;
      };
      const hideAll = (except) => {
        document.querySelectorAll('.top-menu-subpanel[data-effect-cat]').forEach((p) => {
          if (p === except) return;
          p.hidden = true;
          const b = p.parentElement && p.parentElement.querySelector(':scope > .top-menu-item');
          if (b) b.setAttribute('aria-expanded', 'false');
        });
      };
      const show = (focusFirst) => {
        hideAll(panel);
        fillEffectSubpanel.call(self, panel, catId);
        panel.hidden = false;
        btn.setAttribute('aria-expanded', 'true');
        place();
        if (focusFirst) panel.querySelector('.top-menu-item:not([disabled])')?.focus();
      };
      const hide = () => { panel.hidden = true; btn.setAttribute('aria-expanded', 'false'); };
      btn.addEventListener('click', (e) => { e.preventDefault(); if (btn.hasAttribute('disabled')) return; panel.hidden ? show(false) : hide(); });
      let hoverTimer = 0;
      // Touch has no hover: the emulated mouseenter/mouseleave around a tap must not open or close the
      // submenu (the mouseleave used to hide it right after the tap opened it). Touch uses tap-to-toggle
      // and a tap outside the submenu row closes it.
      let touchMode = false;
      // The outside tap closes the open submenu on its CLICK, not on pointerdown: touch layouts show the submenu
      // inline, so collapsing it on pointerdown moved the tapped row out from under the finger and the tap on a
      // later row (Shape after Distort) never became a click.
      document.addEventListener('pointerdown', (e) => { touchMode = e.pointerType === 'touch'; }, true);
      document.addEventListener('click', (e) => {
        if (touchMode && !panel.hidden && !wrap.contains(e.target)) hide();
      }, true);
      // A press on the row decides touch vs mouse before any emulated mouseenter/mouseleave arrives.
      wrap.addEventListener('pointerdown', (e) => { touchMode = e.pointerType === 'touch'; });
      wrap.addEventListener('mouseenter', () => { clearTimeout(hoverTimer); if (touchMode) return; if (!btn.hasAttribute('disabled')) hoverTimer = setTimeout(() => show(false), 150); });
      wrap.addEventListener('mouseleave', () => { clearTimeout(hoverTimer); if (touchMode) return; hoverTimer = setTimeout(hide, 200); });
      btn.addEventListener('keydown', (e) => {
        if (e.key === 'ArrowRight' || e.key === 'Enter' || e.key === ' ') {
          if (btn.hasAttribute('disabled')) return;
          e.preventDefault(); e.stopPropagation();
          show(true);
        }
      });
      panel.addEventListener('keydown', (e) => {
        const items = Array.from(panel.querySelectorAll('.top-menu-item:not([disabled])'));
        const idx = items.indexOf(document.activeElement);
        let handled = true;
        if (e.key === 'ArrowDown') items[(idx + 1) % items.length]?.focus();
        else if (e.key === 'ArrowUp') items[(idx - 1 + items.length) % items.length]?.focus();
        else if (e.key === 'ArrowLeft' || e.key === 'Escape') { hide(); btn.focus(); }
        else handled = false;
        if (handled) { e.preventDefault(); e.stopPropagation(); }
      });
      panel.addEventListener('click', (e) => {
        const item = e.target.closest('.top-menu-item[data-cmd]');
        if (!item || item.hasAttribute('disabled')) return;
        e.preventDefault();
        try { EM()?.run(self, item.dataset.cmd, { surface: 'menubar' }); } finally { hide(); self.setTopMenuOpen(null, false); }
      });
    });
  }

  function _menuToggleLock(lock) {
    const a = this.app;
    const ui = a && a.ui;
    const r = a && a.renderer;
    if (!ui || !ui.layerLockedIds) return;
    if (lock) {
      const ids = (r && r.selectedLayerIds) ? Array.from(r.selectedLayerIds) : [];
      ids.forEach((id) => ui.layerLockedIds.add(id));
    } else {
      ui.layerLockedIds.clear(); // "Unlock All"
    }
    ui.renderLayers?.();
    a.render?.();
  }

  function _menuOutlineText() {
    const a = this.app;
    const r = a && a.renderer;
    const ops = window.Vectura && window.Vectura.TextOutlineOps;
    if (!ops || typeof ops.outlineText !== 'function' || !r) return;
    const sel = (r.getSelectedLayers ? r.getSelectedLayers() : []) || [];
    const text = sel.find((l) => l && l.type === 'text');
    if (text) ops.outlineText(text.id, { app: a });
  }

  function initTopMenuBar() {
    const { getEl } = requireDeps('initTopMenuBar');
    const menubar = getEl('top-menubar');
    if (!menubar) return;
    const triggers = Array.from(menubar.querySelectorAll('[data-top-menu-trigger]'));
    if (!triggers.length) return;
    const platform = `${navigator.platform || ''} ${navigator.userAgent || ''}`.toLowerCase();
    const useMacNotation = /mac|iphone|ipad|ipod/.test(platform);
    menubar.querySelectorAll('.top-menu-shortcut[data-shortcut-mac]').forEach((el) => {
      const macLabel = el.dataset.shortcutMac || '';
      // An explicitly empty Windows label means "no shortcut there" (Group is Cmd+G only: Ctrl+G is the
      // grid toggle), so it must not fall back to the Mac text.
      const winLabel = el.hasAttribute('data-shortcut-win') ? el.dataset.shortcutWin : macLabel;
      el.textContent = useMacNotation ? macLabel : winLabel;
    });
    this.topMenuTriggers = triggers;
    const getPanel = (trigger) => trigger?.parentElement?.querySelector('[data-top-menu-panel]') || null;
    // A submenu's rows (File > Open Recent) belong to its own keyboard scope (recents.js), not the parent panel's.
    const getItems = (panel, includeHidden = false) =>
      Array.from(panel?.querySelectorAll('.top-menu-item:not([disabled])') || []).filter((el) => !el.closest('.top-menu-subpanel') && (includeHidden || el.getClientRects().length > 0));
    const focusTriggerByDelta = (current, delta) => {
      const index = triggers.indexOf(current);
      if (index < 0) return current;
      const nextIndex = (index + delta + triggers.length) % triggers.length;
      const next = triggers[nextIndex];
      next?.focus();
      return next;
    };

    triggers.forEach((trigger) => {
      const panel = getPanel(trigger);
      trigger.setAttribute('aria-expanded', 'false');
      if (panel) panel.hidden = true;
      trigger.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        const shouldOpen = this.openTopMenuTrigger !== trigger;
        this.setTopMenuOpen(trigger, shouldOpen);
      });
      trigger.addEventListener('keydown', (e) => {
        if (e.key === 'ArrowRight') {
          e.preventDefault();
          const next = focusTriggerByDelta(trigger, 1);
          if (this.openTopMenuTrigger) this.setTopMenuOpen(next, true);
          return;
        }
        if (e.key === 'ArrowLeft') {
          e.preventDefault();
          const prev = focusTriggerByDelta(trigger, -1);
          if (this.openTopMenuTrigger) this.setTopMenuOpen(prev, true);
          return;
        }
        if (e.key === 'ArrowDown') {
          e.preventDefault();
          this.setTopMenuOpen(trigger, true);
          const first = getItems(panel)[0];
          if (first) first.focus();
          return;
        }
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          const shouldOpen = this.openTopMenuTrigger !== trigger;
          this.setTopMenuOpen(trigger, shouldOpen);
          return;
        }
        if (e.key === 'Escape') {
          e.preventDefault();
          this.setTopMenuOpen(null, false);
        }
      });
      if (!panel) return;
      panel.addEventListener('click', (e) => e.stopPropagation());
      panel.addEventListener('keydown', (e) => {
        const items = getItems(panel);
        if (!items.length) return;
        const focused = document.activeElement;
        const idx = items.indexOf(focused);
        if (e.key === 'ArrowDown') {
          e.preventDefault();
          const next = idx < 0 ? items[0] : items[(idx + 1) % items.length];
          next?.focus();
          return;
        }
        if (e.key === 'ArrowUp') {
          e.preventDefault();
          const prev = idx < 0 ? items[items.length - 1] : items[(idx - 1 + items.length) % items.length];
          prev?.focus();
          return;
        }
        if ((e.key === 'ArrowRight' || e.key === 'ArrowLeft')
          && !e.target.closest?.('.top-menu-subpanel') && !focused?.hasAttribute?.('aria-haspopup')) {
          e.preventDefault();
          const next = focusTriggerByDelta(trigger, e.key === 'ArrowRight' ? 1 : -1);
          this.setTopMenuOpen(next, true);
          const first = getItems(getPanel(next))[0];
          if (first) first.focus();
          return;
        }
        if (e.key === 'Home') {
          e.preventDefault();
          items[0]?.focus();
          return;
        }
        if (e.key === 'End') {
          e.preventDefault();
          items[items.length - 1]?.focus();
          return;
        }
        if (e.key === 'Escape') {
          e.preventDefault();
          this.setTopMenuOpen(null, false);
          trigger.focus();
        }
      });
      getItems(panel, true).forEach((item) => {
        // A submenu trigger opens its panel; it must not close the menu it lives in.
        if (item.hasAttribute('aria-haspopup')) return;
        item.addEventListener('click', () => {
          this.setTopMenuOpen(null, false);
          // The activated row just hid with its panel, so focus would fall to
          // BODY. Hand it to the canvas unless the action opened a dialog or
          // moved focus itself (checked after the action ran).
          setTimeout(() => {
            const ae = document.activeElement;
            if (ae && ae !== document.body && !panel.contains(ae)) return;
            const ov = window.Vectura && window.Vectura.UI && window.Vectura.UI.overlays;
            const legacy = document.getElementById('modal-overlay');
            if ((ov && ov.Modal && ov.Modal.anyOpen && ov.Modal.anyOpen()) || (legacy && legacy.classList.contains('open'))) return;
            const canvas = document.getElementById('main-canvas');
            if (canvas) {
              if (!canvas.hasAttribute('tabindex')) canvas.setAttribute('tabindex', '-1');
              canvas.focus({ preventScroll: true });
            } else trigger.focus();
          }, 0);
        });
      });
    });

    // TUX-040/014: a press on any control outside the open top menu closes it. Tool buttons and
    // other pointer-driven controls do not always synthesize a click that reaches the document handler.
    document.addEventListener('pointerdown', (e) => {
      const open = this.openTopMenuTrigger;
      if (!open) return;
      const t = e.target;
      if (t && t.closest && (open.contains(t) || t.closest('[data-top-menu-panel]'))) return;
      this.setTopMenuOpen(null, false);
    }, true);

    window.addEventListener('keydown', (e) => {
      if (e.key !== 'Escape' || !this.openTopMenuTrigger) return;
      this.setTopMenuOpen(null, false);
    });

    // Wire the P3 Object/Edit/View command items (reuse context-menu verbs).
    try { this.wireTopMenuCommands(); } catch { /* defensive */ }
  }

  function triggerTopMenuAction(buttonId) {
    const { getEl } = requireDeps('triggerTopMenuAction');
    const button = getEl(buttonId);
    if (!button) return false;
    try { this.refreshTopMenuItemStates?.(); } catch { /* defensive */ }
    if (button.disabled) {
      this.setTopMenuOpen(null, false);
      return false;
    }
    button.click();
    this.setTopMenuOpen(null, false);
    return true;
  }

  UI.MenuBar = {
    /**
     * Inject closure-captured legacy ui.js IIFE locals.
     * Idempotent. Called once from the legacy ui.js IIFE.
     * @param {object} deps
     */
    bind(deps) {
      DEPS = deps;
    },
    setTopMenuOpen,
    initTopMenuBar,
    triggerTopMenuAction,
    refreshTopMenuItemStates,
    wireTopMenuCommands,
    installOn(proto) {
      proto.setTopMenuOpen = function(trigger = null, open = true) { return setTopMenuOpen.call(this, trigger, open); };
      proto.initTopMenuBar = function() { return initTopMenuBar.call(this); };
      proto.triggerTopMenuAction = function(buttonId) { return triggerTopMenuAction.call(this, buttonId); };
      proto.refreshTopMenuItemStates = function() { return refreshTopMenuItemStates.call(this); };
      proto.wireTopMenuCommands = function() { return wireTopMenuCommands.call(this); };
      proto._menuToggleLock = function(lock) { return _menuToggleLock.call(this, lock); };
      proto._menuOutlineText = function() { return _menuOutlineText.call(this); };
    },
  };
})();
