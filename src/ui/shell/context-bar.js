/**
 * Vectura Studio — Contextual Task Bar framework (Tools Parity,
 * Phase 2 Lane G: TB-1…8).
 *
 * A floating horizontal pill anchored below the selection that morphs its
 * contents per selection context (idle / single path / single shape / single
 * text / multi / group / direct-anchor), with drag/pin/reset/hide management
 * and an overflow (…) menu. In-place sub-modes (stroke weight, Simplify) are
 * owned by Lane H (`src/ui/shell/context-bar-modes.js`) and compose through the
 * contract exposed here as `window.Vectura.UI.ContextBar`.
 *
 * Self-contained IIFE: no edits to renderer.js / ui.js / app.js. Anchoring and
 * context detection run on a requestAnimationFrame ticker (matching hint-bar.js)
 * that no-ops until `window.app.renderer` exists, so load order is irrelevant.
 * All copy / icons / timings live in `src/config/context-bar.js`
 * (`Vectura.CONTEXT_BAR`) — never inline here.
 *
 * ── Contract surface (window.Vectura.UI.ContextBar) ───────────────────────
 *   getContentHost()   → the inner content element sub-modes fill.
 *   restoreState()     → re-render the current selection-context state.
 *   getContext()       → { kind, layerIds, primaryLayer, app, renderer }.
 *   anchorRectForBar() → screen rect the bar is anchored to (or null).
 *   setBusy(bool)      → suspend/resume G's content re-render (H owns content
 *                        while a sub-mode is active).
 *   Emits `vectura:contextbar-state` on document when its state changes.
 *   setOverflowExtraItem({label, onClick}|null) → optional; a sub-mode may
 *     prepend one contextual overflow item (e.g. "Open Stroke Options").
 */
(() => {
  const G = (typeof window !== 'undefined' ? window : globalThis);
  const Vectura = G.Vectura = G.Vectura || {};
  const UI = Vectura.UI = Vectura.UI || {};
  if (UI.ContextBar) return; // double-load guard (script tag + test eval)

  const cfg = () => Vectura.CONTEXT_BAR || {};
  const settings = () => Vectura.SETTINGS || {};
  const getApp = () => G.app || null;
  const getRenderer = () => { const a = getApp(); return (a && a.renderer) || null; };

  // ── module state ──────────────────────────────────────────────────────
  const state = {
    started: false,
    raf: 0,
    mounted: false,
    busy: false,               // a Lane H sub-mode owns the content host
    kind: null,                // last-rendered context kind
    penAnchor: null,           // TUX-030: stable { left, top, key } while kind === 'pen-draft'
    penSync: null,             // TUX-030: refreshes the Done chip's disabled state
    lastAnchor: null,          // last selection screen rect used for anchoring
    drag: { engaged: false, active: false, x: 0, y: 0 },
    canvasDragBound: false,
    handleDrag: null,          // { startX, startY, baseX, baseY, moved }
    menuOpen: false,
    closeFlyout: null,         // active align-flyout close fn (single handler)
    menuUp: false,             // true when every dropdown in the bar opens upward
    openFlyoutEl: null,        // the currently open flyout box (measured for fit)
    overflowExtra: null,       // optional sub-mode overflow item
    pulseTimer: 0,
    visible: false,
  };

  const els = {};

  // ── persistence (self-contained cookie + localStorage; also mirrored onto
  // Vectura.SETTINGS.contextBar / .contextBarEnabled so it lives in the
  // canonical settings object per spec). Interface request: the phase
  // integrator should fold these two keys into app.js getPreferenceSnapshot /
  // applyPreferenceSnapshot for canonical .vectura round-trip (mirroring how
  // contextualHints was folded in for Lane F). ───────────────────────────
  const storageKey = () => cfg().storageKey || 'vectura-context-bar';

  const readStore = () => {
    try {
      if (G.localStorage) {
        const raw = G.localStorage.getItem(storageKey());
        if (raw) return JSON.parse(raw);
      }
    } catch (_) { /* private mode / disabled */ }
    try {
      const doc = G.document;
      if (doc && typeof doc.cookie === 'string') {
        const m = doc.cookie.match(new RegExp(`(?:^|; )${storageKey()}=([^;]*)`));
        if (m) return JSON.parse(decodeURIComponent(m[1]));
      }
    } catch (_) { /* malformed */ }
    return null;
  };

  const writeStore = (obj) => {
    let json = '';
    try { json = JSON.stringify(obj); } catch (_) { return; }
    try { if (G.localStorage) G.localStorage.setItem(storageKey(), json); } catch (_) { /* noop */ }
    try {
      const doc = G.document;
      if (doc) doc.cookie = `${storageKey()}=${encodeURIComponent(json)};path=/;max-age=${60 * 60 * 24 * 365}`;
    } catch (_) { /* noop */ }
  };

  // Bar preference bag lives on SETTINGS.contextBar; the ON/OFF pref on
  // SETTINGS.contextBarEnabled (default ON via `!== false`).
  const prefs = () => {
    const s = settings();
    if (!s.contextBar || typeof s.contextBar !== 'object') s.contextBar = { pinned: false, x: null, y: null };
    return s.contextBar;
  };
  const isEnabled = () => settings().contextBarEnabled !== false;
  // Scene-wide VIEW preference (not a layer/object param) for non-print 3D
  // helper decoration — gizmo, selection outline, bbox handles, light
  // helpers, hover hints, orbit pad. Default ON. The renderer side (another
  // agent) reads Vectura.SETTINGS.sceneHelpersVisible directly; this module
  // only owns the control + its persistence, same bag/mechanism as the bar's
  // own enabled/pinned prefs above.
  const isHelpersVisible = () => settings().sceneHelpersVisible !== false;

  const loadPersisted = () => {
    const saved = readStore();
    if (!saved) return;
    const s = settings();
    if (typeof saved.enabled === 'boolean') s.contextBarEnabled = saved.enabled;
    if (typeof saved.sceneHelpersVisible === 'boolean') s.sceneHelpersVisible = saved.sceneHelpersVisible;
    s.contextBar = {
      pinned: saved.pinned === true,
      x: Number.isFinite(saved.x) ? saved.x : null,
      y: Number.isFinite(saved.y) ? saved.y : null,
    };
  };

  const persist = () => {
    const p = prefs();
    writeStore({
      enabled: isEnabled(), pinned: p.pinned === true, x: p.x, y: p.y,
      sceneHelpersVisible: isHelpersVisible(),
    });
    const a = getApp();
    a?.persistPreferencesDebounced?.(); // canonical path once integrator folds keys in
  };
  const setHelpersVisible = (v) => { settings().sceneHelpersVisible = v !== false; persist(); };

  // ── DOM construction ──────────────────────────────────────────────────
  const el = (tag, cls, attrs) => {
    const d = G.document;
    const node = d.createElement(tag);
    if (cls) node.className = cls;
    if (attrs) Object.keys(attrs).forEach((k) => node.setAttribute(k, attrs[k]));
    return node;
  };

  const mount = () => {
    if (state.mounted) return true;
    const d = G.document;
    if (!d) return false;
    const host = d.getElementById('viewport-container');
    if (!host) return false;
    const c = cfg();
    const aria = c.aria || {};

    const bar = el('div', 'ctxbar', {
      role: 'toolbar',
      'aria-label': aria.toolbarLabel || 'Contextual task bar',
      'aria-hidden': 'true',
      'data-ctxbar': '',
    });

    const handle = el('button', 'ctxbar-handle', {
      type: 'button',
      'aria-label': aria.dragHandleLabel || 'Move task bar',
      title: aria.dragHandleLabel || 'Move task bar',
      tabindex: '-1',
      'data-ctxbar-roving': '',
    });
    handle.innerHTML = (c.icons && c.icons.grip) || '';

    const content = el('div', 'ctxbar-content', { role: 'group' });

    const overflowWrap = el('div', 'ctxbar-overflow-wrap');
    const overflow = el('button', 'ctxbar-btn ctxbar-overflow', {
      type: 'button',
      title: (c.overflow && c.overflow.buttonTooltip) || 'More options',
      'aria-label': aria.overflowLabel || 'More options',
      'aria-haspopup': 'menu',
      'aria-expanded': 'false',
      tabindex: '-1',
      'data-ctxbar-roving': '',
    });
    overflow.innerHTML = (c.icons && c.icons.overflow) || '';
    const menu = el('div', 'ctxbar-menu', { role: 'menu', 'aria-hidden': 'true' });
    overflowWrap.appendChild(overflow);
    overflowWrap.appendChild(menu);

    bar.appendChild(handle);
    bar.appendChild(content);
    bar.appendChild(overflowWrap);
    host.appendChild(bar);

    els.host = host;
    els.bar = bar;
    els.handle = handle;
    els.content = content;
    els.overflow = overflow;
    els.menu = menu;

    bindHandleDrag();
    bindOverflow();
    bindRovingKeys();
    state.mounted = true;
    return true;
  };

  // ── TB-2: overflow menu ───────────────────────────────────────────────
  const selectionMenuAvailable = () => {
    const ccm = G.Vectura && G.Vectura.UI && G.Vectura.UI.CanvasContextMenu;
    const renderer = getRenderer();
    return !!(ccm && ccm.openForSelection && renderer && renderer.selectedLayerIds && renderer.selectedLayerIds.size > 0);
  };
  const buildMenu = () => {
    const d = G.document;
    const c = cfg();
    const items = (c.overflow && c.overflow.items) || {};
    els.menu.textContent = '';
    const add = (label, handler, extra) => {
      const item = el('button', 'ctxbar-menu-item' + (extra ? ' ctxbar-menu-item--extra' : ''), {
        type: 'button', role: 'menuitem', tabindex: '-1',
      });
      item.textContent = label;
      item.addEventListener('click', (e) => { e.preventDefault(); closeMenu(); handler(); });
      els.menu.appendChild(item);
    };
    // A sub-mode may prepend exactly one contextual item (e.g. Open Stroke Options).
    if (state.overflowExtra && state.overflowExtra.label) {
      add(state.overflowExtra.label, () => { try { state.overflowExtra.onClick?.(); } catch (_) { /* noop */ } }, true);
    }
    // TUX-034a: touch has no right-click. With a selection, the canvas context menu is one tap away.
    if (selectionMenuAvailable()) {
      add(items.selectionMenu || 'Selection menu…', () => {
        const r = els.overflow.getBoundingClientRect();
        G.Vectura.UI.CanvasContextMenu.openForSelection(r.left, r.bottom);
      });
    }
    // "Show Properties panel" is a RESTORE affordance: it only appears while
    // the docked panel this context targets is collapsed or narrower than its
    // default width. At full size the item is omitted (menu rebuilds on open).
    if (showPanelNeedsRestore()) add(items.showPanel || 'Show panel', doShowPanel);
    add(items.hideBar || 'Hide bar', doHideBar);
    add(items.resetPosition || 'Reset bar position', doResetPosition);
    add(items.pinPosition || 'Pin bar position', doPinPosition);
    add(items.quickHelp || 'Quick help', doQuickHelp);
  };

  const openMenu = () => {
    if (!els.menu) return;
    buildMenu();
    state.menuOpen = true;
    els.menu.classList.add('is-open');
    els.menu.setAttribute('aria-hidden', 'false');
    els.overflow.setAttribute('aria-expanded', 'true');
    const cue = G.Vectura && G.Vectura.UI && G.Vectura.UI.utils && G.Vectura.UI.utils.scrollCue;
    if (cue) cue.bind(els.menu);
  };
  const closeMenu = () => {
    if (!els.menu) return;
    state.menuOpen = false;
    els.menu.classList.remove('is-open');
    els.menu.setAttribute('aria-hidden', 'true');
    els.overflow.setAttribute('aria-expanded', 'false');
  };
  const bindOverflow = () => {
    els.overflow.addEventListener('click', (e) => {
      e.preventDefault(); e.stopPropagation();
      state.menuOpen ? closeMenu() : openMenu();
    });
    G.document.addEventListener('pointerdown', (e) => {
      // Single global outside-click handler (bound once) closes both the
      // overflow menu and any open align flyout — avoids a per-render listener.
      // The drag handle is excluded from the flyout's outside-click check: grabbing
      // it to reposition the bar shouldn't dismiss an open dropdown, since the
      // dropdown's own up/down direction re-flips live as the bar moves (TB-3).
      if (state.menuOpen && !els.overflow.contains(e.target) && !els.menu.contains(e.target)) closeMenu();
      const onHandle = els.handle && els.handle.contains(e.target);
      if (state.closeFlyout && els.content && !els.content.contains(e.target) && !onHandle) state.closeFlyout();
    }, true);
    G.document.addEventListener('keydown', (e) => {
      if (e.key !== 'Escape') return;
      if (state.menuOpen) closeMenu();
      // Escape also dismisses any open persistent flyout (scene Style/Shadow/
      // Highlight/X-ray, align, algo, add-layer) — mirrors outside-click.
      if (state.closeFlyout) state.closeFlyout();
    });
  };

  // ── Show-panel restore gating ─────────────────────────────────────────
  // The docked panel a context's Show-panel action targets: the left pane for
  // a single text layer (mirrors doShowPanel's text branch), else the
  // config-owned showPanel map (right pane).
  const showPanelSelector = () => {
    const c = cfg();
    const ctx = getContext();
    if (ctx.kind === 'single-text' && ctx.primaryLayer && ctx.primaryLayer.type === 'text') {
      return (c.textPanel && c.textPanel.selector) || '#left-pane';
    }
    const map = c.showPanel || {};
    const spec = map[ctx.kind] || map.idle || {};
    return spec.selector || '#right-pane';
  };
  const paneSideFor = (node) => {
    const id = (node && node.id) || '';
    if (id.indexOf('left') >= 0) return 'left';
    if (id.indexOf('right') >= 0) return 'right';
    return null;
  };
  // "Original size" = the active skin's manifest pane width (SkinManager pushes
  // it as the --pane-*-width baseline), falling back to the pristine SETTINGS
  // default snapshot.
  const paneDefaultWidth = (side) => {
    const key = side === 'left' ? 'paneLeftWidth' : 'paneRightWidth';
    const theme = (Vectura.THEMES && Vectura.THEMES[settings().uiTheme]) || null;
    const manifest = (theme && theme.manifest) || theme;
    const skinW = manifest && Number(manifest[key]);
    if (Number.isFinite(skinW) && skinW > 0) return skinW;
    const a = getApp();
    const defW = a && a.defaultSettingsSnapshot && Number(a.defaultSettingsSnapshot[key]);
    if (Number.isFinite(defW) && defW > 0) return defW;
    return 335;
  };
  // Effective configured width: the inline --pane-*-width var on :root (the
  // resizer, skin manager, and preference-restore all write there), else the
  // live rect (0 in jsdom → treated as not-shrunk; collapse has its own check).
  const paneCurrentWidth = (node, side) => {
    const d = G.document;
    const varName = side === 'left' ? '--pane-left-width' : '--pane-right-width';
    const inline = d && d.documentElement && parseFloat(d.documentElement.style.getPropertyValue(varName));
    if (Number.isFinite(inline) && inline > 0) return inline;
    const r = node && node.getBoundingClientRect ? node.getBoundingClientRect() : null;
    return (r && r.width) || 0;
  };
  const paneIsCollapsed = (node) => {
    if (!node) return false;
    const body = G.document && G.document.body;
    const auto = body && body.classList.contains('auto-collapsed') && !node.classList.contains('pane-force-open');
    return Boolean(auto || node.classList.contains('pane-collapsed'));
  };
  const paneIsShrunk = (node, side) => {
    if (!side) return false;
    const w = paneCurrentWidth(node, side);
    return w > 0 && w < paneDefaultWidth(side) - 1;
  };
  const showPanelNeedsRestore = () => {
    const d = G.document;
    const node = d ? d.querySelector(showPanelSelector()) : null;
    if (!node) return false;
    return paneIsCollapsed(node) || paneIsShrunk(node, paneSideFor(node));
  };
  // Bring a collapsed/shrunk pane back: un-collapse (phone drawers force-open),
  // and if it sits below the default width, widen back to it. A user-widened
  // pane that was merely collapsed keeps its custom width.
  const restorePane = (node) => {
    if (!node) return;
    const side = paneSideFor(node);
    const s = settings();
    if (paneIsCollapsed(node)) {
      // TUX-008: the pane-state controller is the single writer (classes, backdrop, per-layout
      // persistence). The fallback keeps jsdom, where the shell never bound the controller.
      const ws = G.Vectura && G.Vectura.UI && G.Vectura.UI.Workspace;
      const ps = ws && ws.paneState;
      if (ps && side && ps.layout()) {
        ps.open(side);
      } else {
        node.classList.remove('pane-collapsed');
        const body = G.document && G.document.body;
        if (body && body.classList.contains('auto-collapsed')) node.classList.add('pane-force-open');
        if (side === 'left') s.leftPaneCollapsed = false;
        else if (side === 'right') s.rightPaneCollapsed = false;
      }
    }
    if (side && paneIsShrunk(node, side)) {
      const w = paneDefaultWidth(side);
      G.document.documentElement.style.setProperty(side === 'left' ? '--pane-left-width' : '--pane-right-width', `${w}px`);
      if (side === 'left') s.paneLeftWidth = w;
      else s.paneRightWidth = w;
    }
    getApp()?.persistPreferencesDebounced?.();
  };

  // Overflow menu actions --------------------------------------------------
  const doShowPanel = () => {
    const c = cfg();
    const map = c.showPanel || {};
    const ctx = getContext();
    const primary = ctx.primaryLayer;
    // For a single text layer, "Show Properties panel" brings up the docked
    // Text (Algorithm) panel for the active layer AND auto-hides the ABOUT info
    // block so more controls are visible, then pulses the left pane (P3
    // feedback) — instead of only wayfinding to the right-pane Layers tab.
    // Gated on the single-text kind so a mixed multi-select whose first layer
    // happens to be text doesn't hijack the panel.
    if (ctx.kind === 'single-text' && primary && primary.type === 'text') {
      const a = getApp();
      if (a && a.engine) {
        a.engine.activeLayerId = primary.id;
        a.ui?.renderLayers?.();
        a.ui?.buildControls?.();
      }
      if (a && a.ui && typeof a.ui.setAboutVisible === 'function') {
        try { a.ui.setAboutVisible(false); } catch (_e) { /* optional */ }
      }
      const textSel = (c.textPanel && c.textPanel.selector) || '#left-pane';
      restorePane(G.document.querySelector(textSel));
      doShowPanelTarget(textSel);
      return;
    }
    const spec = map[state.kind] || map.idle || { selector: '#right-pane', tab: null };
    const d = G.document;
    // Switch the right-pane tab where applicable (wayfinding + navigation).
    if (spec.tab) {
      const tab = d.querySelector(`#right-pane-tabs .right-pane-tab[data-tab="${spec.tab}"]`);
      if (tab && !tab.classList.contains('active')) tab.click();
    }
    const target = spec.selector ? d.querySelector(spec.selector) : null;
    if (!target) return;
    // Restore the panel to its original size first (the menu item is only
    // offered while it is collapsed or shrunk), then draw attention to it.
    restorePane(target);
    // Blue attention pulse: 2 pulses over ~1s via CSS animation.
    const t = c.timing || {};
    if (state.pulseTimer) { clearTimeout(state.pulseTimer); state.pulseTimer = 0; }
    target.classList.remove('ctxbar-pulse');
    // force reflow so re-adding restarts the animation
    void target.offsetWidth;
    target.style.setProperty('--ctxbar-pulse-count', String(t.pulseCount || 2));
    target.classList.add('ctxbar-pulse');
    state.pulseTimer = setTimeout(() => {
      target.classList.remove('ctxbar-pulse');
      state.pulseTimer = 0;
    }, t.pulseDurationMs || 1000);
  };

  const doHideBar = () => {
    // "Hide bar" turns off the visibility preference; re-enable via the
    // Document Setup → Guides & Display "Contextual task bar" checkbox (TB-8).
    settings().contextBarEnabled = false;
    persist();
    refresh();
  };

  const doResetPosition = () => {
    const p = prefs();
    p.pinned = false; p.x = null; p.y = null;
    persist();
    refresh();
  };

  const doPinPosition = () => {
    const p = prefs();
    // Freeze at the bar's current screen position.
    if (els.bar) {
      const left = parseFloat(els.bar.style.left);
      const top = parseFloat(els.bar.style.top);
      if (Number.isFinite(left)) p.x = left;
      if (Number.isFinite(top)) p.y = top;
    }
    p.pinned = true;
    persist();
    refresh();
  };

  const doQuickHelp = () => {
    const a = getApp();
    if (a && a.ui && typeof a.ui.openHelp === 'function') { a.ui.openHelp(false); return; }
    // Fallback: surface via toast so the action is never silent.
    UI.toast?.((cfg().help && cfg().help.fallbackTitle) || 'Contextual Task Bar');
  };

  // ── TB-2: handle drag → move + implies Pin ────────────────────────────
  // TODO(TUX-018): replace with Vectura.UI.bindPointerDrag once the shared helper lands.
  const bindHandleDrag = () => {
    // Events from another finger are ignored (pointerId is absent in some test doubles).
    const mine = (e) => !state.handleDrag || state.handleDrag.pointerId === undefined
      || e.pointerId === undefined || e.pointerId === state.handleDrag.pointerId;
    const begin = (e) => {
      if (state.handleDrag) return; // a drag is already running (second finger)
      if (e.button !== undefined && e.button !== 0) return;
      e.preventDefault();
      const left = parseFloat(els.bar.style.left) || 0;
      const top = parseFloat(els.bar.style.top) || 0;
      state.handleDrag = { startX: e.clientX, startY: e.clientY, baseX: left, baseY: top, moved: false, pointerId: e.pointerId };
      // Capture keeps a touch drag attached to the handle even when the finger leaves it.
      try { if (e.pointerId !== undefined) els.handle.setPointerCapture?.(e.pointerId); } catch (_) { /* synthetic ids */ }
      G.addEventListener('pointermove', onMove, true);
      G.addEventListener('pointerup', end, true);
      G.addEventListener('pointercancel', end, true);
      els.handle.addEventListener('lostpointercapture', end);
    };
    const onMove = (e) => {
      if (!state.handleDrag || !mine(e)) return;
      const dx = e.clientX - state.handleDrag.startX;
      const dy = e.clientY - state.handleDrag.startY;
      const thr = (cfg().timing && cfg().timing.dragPinThresholdPx) || 3;
      if (!state.handleDrag.moved && (dx * dx + dy * dy) < thr * thr) return;
      state.handleDrag.moved = true;
      const nx = clampBarLeft(state.handleDrag.baseX + dx);
      const ny = clampBarTop(state.handleDrag.baseY + dy);
      els.bar.style.left = `${nx}px`;
      els.bar.style.top = `${ny}px`;
      // Deliberately NOT re-evaluating menu direction here: flipping the arrows
      // every frame the bar crosses the midline reads as thrash. The pivot
      // settles once, on release (see end).
    };
    // Single teardown for pointerup, pointercancel and lostpointercapture. A cancel keeps the
    // position reached so far, so a cancelled drag can never leave listeners that move the bar later.
    const end = (e) => {
      if (!state.handleDrag) return;
      if (e && !mine(e)) return;
      G.removeEventListener('pointermove', onMove, true);
      G.removeEventListener('pointerup', end, true);
      G.removeEventListener('pointercancel', end, true);
      els.handle.removeEventListener('lostpointercapture', end);
      if (state.handleDrag.moved) {
        // A manual drag implies Pin (bar stays where the user left it).
        const p = prefs();
        p.pinned = true;
        p.x = parseFloat(els.bar.style.left) || 0;
        p.y = parseFloat(els.bar.style.top) || 0;
        persist();
      }
      state.handleDrag = null;
      // Settle the arrows now the bar has come to rest — they pivot down→up
      // when dropped low, and up→down when dropped back near the top.
      refreshMenuDirection();
    };
    els.handle.addEventListener('pointerdown', begin);
  };

  const viewportSize = () => {
    const h = els.host;
    const w = (h && h.clientWidth) || 0;
    const ht = (h && h.clientHeight) || 0;
    return { w: w || 800, h: ht || 600 };
  };
  const barSize = () => {
    const r = els.bar ? els.bar.getBoundingClientRect() : null;
    const w = r && r.width ? r.width : 240;   // jsdom fallback
    const h = r && r.height ? r.height : 34;
    return { w, h };
  };
  const clampBarLeft = (x) => {
    const pad = (cfg().timing && cfg().timing.viewportPadPx) || 8;
    const v = viewportSize(); const b = barSize();
    return Math.max(pad, Math.min(x, v.w - b.w - pad));
  };
  const clampBarTop = (y) => {
    const pad = (cfg().timing && cfg().timing.viewportPadPx) || 8;
    const v = viewportSize(); const b = barSize();
    return Math.max(pad, Math.min(y, v.h - b.h - pad));
  };

  // Pure anchor math (exposed for unit tests — no layout needed).
  // Given the selection screen rect (or null for idle), the bar size and the
  // viewport size, returns { left, top, flipped }.
  const computeAnchor = ({ bounds, barW, barH, viewW, viewH, offset, pad, railRect }) => {
    offset = Number.isFinite(offset) ? offset : 12;
    pad = Number.isFinite(pad) ? pad : 8;
    let left; let top; let flipped = false;
    if (!bounds) {
      // Idle: docked at the bottom edge so it never covers the centered start card.
      left = (viewW - barW) / 2;
      top = viewH - barH - pad;
    } else {
      left = bounds.centerX - barW / 2;
      top = bounds.maxY + offset;
      if (top + barH > viewH - pad) {
        // Insufficient room below → flip above.
        top = bounds.minY - offset - barH;
        flipped = true;
      }
    }
    // Clamp fully inside the viewport.
    left = Math.max(pad, Math.min(left, viewW - barW - pad));
    top = Math.max(pad, Math.min(top, viewH - barH - pad));
    // Yield to the floating tool rail by shifting horizontally.
    if (railRect && left < railRect.right && left + barW > railRect.left
        && top < railRect.bottom && top + barH > railRect.top) {
      const shifted = railRect.right + pad;
      if (shifted + barW <= viewW - pad) left = shifted;
    }
    return { left, top, flipped };
  };

  const railRectInViewport = () => {
    const d = G.document;
    const host = els.host;
    if (!d || !host) return null;
    const rail = d.querySelector('.tool-bar, #tool-bar, .tool-rail');
    if (!rail) return null;
    const rr = rail.getBoundingClientRect();
    const hr = host.getBoundingClientRect();
    if (!rr.width || !hr.width) return null;
    return { left: rr.left - hr.left, right: rr.right - hr.left, top: rr.top - hr.top, bottom: rr.bottom - hr.top };
  };

  // The touch grip is a real 44 px box inside the 52 px bar (components.css, TUX-041 B2, Q19). It has no ::before
  // extender any more, so nothing reaches past the bar edge. Kept as a named constant for the clearance sum below.
  const GRIP_EXTENDER_PX = 0;
  // Bottom safe-area inset in px (env() is not readable from script; measure a probe).
  const safeBottomPx = () => {
    const d = G.document;
    if (!d || !d.body) return 0;
    let probe = state.safeProbe;
    if (!probe || !probe.isConnected) {
      probe = d.createElement('div');
      probe.setAttribute('aria-hidden', 'true');
      probe.style.cssText = 'position:fixed;left:0;bottom:0;width:1px;height:var(--tux-safe-bottom, env(safe-area-inset-bottom, 0px));visibility:hidden;pointer-events:none';
      d.body.appendChild(probe);
      state.safeProbe = probe;
    }
    return probe.getBoundingClientRect().height || 0;
  };

  const reanchor = () => {
    if (!els.bar) return;
    // While the user is dragging the bar by its grip, the pointermove handler
    // owns els.bar.style.left/top. The RAF tick must NOT recompute the anchor
    // here or it overwrites the live drag every frame (pinned only flips true
    // on release) — the bar would appear frozen and jump to the drop point.
    if (state.handleDrag) return;
    const p = prefs();
    if (p.pinned && Number.isFinite(p.x) && Number.isFinite(p.y)) {
      els.bar.style.left = `${clampBarLeft(p.x)}px`;
      els.bar.style.top = `${clampBarTop(p.y)}px`;
      refreshMenuDirection();
      return;
    }
    if (state.kind === 'pen-draft') {
      // TUX-030: stable bottom-center spot, computed once per draft (and again only if the
      // viewport changes). The bar never chases the selection while a draft is in progress.
      const pv = viewportSize();
      // Side panes overlay the canvas viewport on narrow layouts (iPad portrait, phone landscape).
      // Inset the bar by their overlap, as the isolation breadcrumb does, so no chip is buried.
      const hostRect = els.host ? els.host.getBoundingClientRect() : null;
      const overlap = (sel, side) => {
        const n = G.document.querySelector(sel);
        if (!n || !hostRect) return 0;
        const r = n.getBoundingClientRect();
        if (!r.width || !r.height || r.bottom <= hostRect.top || r.top >= hostRect.bottom) return 0;
        return side === 'left'
          ? Math.max(0, Math.min(r.right, hostRect.right) - hostRect.left)
          : Math.max(0, hostRect.right - Math.max(r.left, hostRect.left));
      };
      const insetL = Math.round(overlap('.pane-left', 'left'));
      const insetR = Math.round(overlap('.pane-right', 'right'));
      const key = `${pv.w}x${pv.h}:${insetL}:${insetR}`;
      if (!state.penAnchor || state.penAnchor.key !== key) {
        const pad = 4; // tight to the edge: a short canvas (phone landscape) keeps its central band free
        const span = Math.max(120, pv.w - insetL - insetR - 2 * pad);
        els.bar.style.maxWidth = `${span}px`; // chips wrap inside the uncovered span
        els.bar.style.left = `${insetL + pad}px`; // measure from the span's edge, not the previous spot
        const pb = barSize();
        let bottom = pv.h - pad - safeBottomPx();
        const mod = G.document.querySelector('#touch-modifier-bar:not(.hidden)');
        const mr = mod && hostRect ? mod.getBoundingClientRect() : null;
        // Only a modifier bar docked in the lower half pushes the bar up (it floats at the top on iPad).
        if (mr && mr.width && mr.height && (mr.top - hostRect.top) > pv.h / 2) bottom = Math.min(bottom, mr.top - hostRect.top - pad);
        state.penAnchor = {
          key,
          left: insetL + pad + Math.max(0, (span - pb.w) / 2),
          top: Math.max(pad, bottom - pb.h),
        };
      }
      els.bar.style.left = `${state.penAnchor.left}px`;
      els.bar.style.top = `${state.penAnchor.top}px`;
      refreshMenuDirection();
      return;
    }
    if (state.penAnchor) { state.penAnchor = null; els.bar.style.maxWidth = ''; }
    const renderer = getRenderer();
    const bounds = renderer && renderer.getSelectionScreenBounds ? renderer.getSelectionScreenBounds() : null;
    state.lastAnchor = bounds;
    const v = viewportSize();
    const b = barSize();
    const t = cfg().timing || {};
    const anchored = computeAnchor({
      bounds: state.kind === 'fill' ? null : bounds, barW: b.w, barH: b.h, viewW: v.w, viewH: v.h,
      // TUX-023: on touch, dock clear of the (nudged) resize zones so the bar never covers a corner.
      offset: Math.max(Number.isFinite(t.anchorOffsetPx) ? t.anchorOffsetPx : 12,
        renderer && renderer.getHandleClearancePx ? (renderer.getHandleClearancePx() ? renderer.getHandleClearancePx() + GRIP_EXTENDER_PX : 0) : 0),
      pad: t.viewportPadPx, railRect: railRectInViewport(),
    });
    let { left } = anchored;
    let { top } = anchored;
    // TUX-022: the fill bar rides the bottom edge so it never covers the region being previewed.
    if (state.kind === 'fill') top = Math.max(0, v.h - b.h - (Number.isFinite(t.viewportPadPx) ? t.viewportPadPx : 8));
    // TUX-041 B2 (touch only): the 52 px bar grew wider with its 44 px controls and can slide under the canvas HUD
    // (zoom controls, z 40), which then steals part of the last button. Shift the bar left of the HUD when it fits.
    if (G.document.body && G.document.body.classList.contains('touch-ui') && els.host) {
      const hud = els.host.querySelector('.canvas-hud');
      const hr = els.host.getBoundingClientRect();
      const r = hud ? hud.getBoundingClientRect() : null;
      if (r && r.width && r.height) {
        const hl = r.left - hr.left; const ht = r.top - hr.top; const hb = r.bottom - hr.top;
        const padPx = Number.isFinite(t.viewportPadPx) ? t.viewportPadPx : 8;
        if (top < hb && top + b.h > ht && left + b.w > hl && left < r.right - hr.left) {
          const shifted = hl - padPx - b.w;
          if (shifted >= padPx) left = shifted;
        }
      }
    }
    els.bar.style.left = `${left}px`;
    els.bar.style.top = `${top}px`;
    refreshMenuDirection();
  };

  // ── TB-1: hide during canvas drag/draw (own listeners; renderer.js is
  // read-only for this lane). ───────────────────────────────────────────
  const bindCanvasDrag = () => {
    if (state.canvasDragBound || !G.document) return;
    const canvas = G.document.getElementById('main-canvas');
    if (!canvas) return;
    state.canvasDragBound = true;
    canvas.addEventListener('pointerdown', (e) => {
      if (e.button !== undefined && e.button !== 0) return;
      state.drag.engaged = true;
      state.drag.active = false;
      state.drag.x = e.clientX || 0;
      state.drag.y = e.clientY || 0;
    });
    canvas.addEventListener('pointermove', (e) => {
      if (!state.drag.engaged || state.drag.active) return;
      const dx = (e.clientX || 0) - state.drag.x;
      const dy = (e.clientY || 0) - state.drag.y;
      if ((dx * dx + dy * dy) >= 9) { state.drag.active = true; refresh(); }
    });
    const end = () => {
      if (!state.drag.engaged && !state.drag.active) return;
      state.drag.engaged = false;
      state.drag.active = false;
      refresh(); // reappear + re-anchor at the new position
    };
    G.addEventListener('pointerup', end, true);
    G.addEventListener('pointercancel', end, true);
  };

  // ── TUX-022: touch fill context ───────────────────────────────────────
  // With a fill tool on a coarse pointer, the bar shows the Scope up/down chips
  // (Vectura.UI.PaintBucketScopeChips). Desktop (fine pointer) never changes.
  const FILL_TOOLS = ['fill', 'fill-erase', 'fill-pattern', 'fill-pattern-erase'];
  const isCoarsePointer = () => {
    try { return !!(G.matchMedia && G.matchMedia('(pointer: coarse)').matches); } catch (_) { return false; }
  };
  const fillChipsActive = (renderer) => !!renderer && FILL_TOOLS.indexOf(renderer.activeTool) >= 0 && isCoarsePointer();
  const fillSigOf = (renderer) => {
    const layer = renderer && renderer.engine && renderer.engine.getActiveLayer ? renderer.engine.getActiveLayer() : null;
    return `${renderer && renderer.activeTool}|${(layer && layer.type) || ''}`;
  };

  // ── context detection ─────────────────────────────────────────────────
  // TUX-030: true only while a DRAW-purpose Pen draft exists (not the pen-as-lasso purpose, not
  // the add/delete/convert pen modes).
  const penDraftActive = (app, renderer) => Boolean(
    renderer && renderer.activeTool === 'pen' && renderer.penDraft
    && renderer.penPurpose === 'draw'
    && (app && app.ui && app.ui.penMode) === 'draw',
  );
  const getContext = () => {
    const app = getApp();
    const renderer = getRenderer();
    if (!renderer) return { kind: 'idle', layerIds: [], primaryLayer: null, app, renderer };
    const ids = renderer.selectedLayerIds ? Array.from(renderer.selectedLayerIds) : [];
    const layers = renderer.getSelectedLayers ? renderer.getSelectedLayers() : [];
    const tool = renderer.activeTool || 'select';
    let kind;
    let primary = layers[0] || null;
    if (fillChipsActive(renderer)) {
      return { kind: 'fill', layerIds: ids, primaryLayer: primary, app, renderer, fillSig: fillSigOf(renderer) };
    }
    // TUX-030: an in-progress Pen draft owns the bar (Done / Remove Last / Cancel).
    if (penDraftActive(app, renderer)) {
      return { kind: 'pen-draft', layerIds: ids, primaryLayer: primary, app, renderer };
    }
    // 3D Scene Studio (Phase 1C): a live scene selection (CONTRACT D) on a
    // selected scene3d layer morphs the bar into a scene context. Gated on
    // BOTH the selection API and the layer type so plain layer selection is
    // untouched when the scene stack is absent.
    const sceneSel = renderer.getSceneSelection ? renderer.getSceneSelection() : null;
    const sceneLayer = sceneSel ? sceneSelectionOwner(app, layers, sceneSel) : null;
    if (sceneSel && sceneLayer) {
      const sceneKind = sceneSel.mode === 'face'
        ? 'scene-face'
        : sceneSel.mode === 'edge' ? 'scene-edge' : 'scene-object';
      return { kind: sceneKind, layerIds: ids, primaryLayer: sceneLayer, app, renderer, sceneSelection: sceneSel };
    }
    // A group container may be selected together with its descendants (the
    // grouping op selects [group, ...children]); treat that as the group state.
    const groupContainer = selectedGroupContainer(app, layers);
    if (tool === 'direct') {
      kind = 'direct';
    } else if (groupContainer) {
      kind = 'group';
      primary = groupContainer;
    } else if (ids.length === 0) {
      kind = 'idle';
    } else if (ids.length === 1) {
      const layer = layers[0] || null;
      if (layer && layer.type === 'text') kind = 'single-text';
      else if (isPrimitiveShape(layer)) kind = 'single-shape';
      else if (isDrawableAlgoLayer(layer)) kind = 'single-algo';
      else kind = 'single-path';
    } else {
      kind = 'multi';
    }
    return { kind, layerIds: ids, primaryLayer: primary, app, renderer };
  };

  // The scene3d layer a live scene selection belongs to, or null when the
  // current layer selection does not actually sit inside that scene.
  //
  // Two shapes reach here:
  //   • MONOLITH — the scene3d leaf carries its objects inline and is itself the
  //     selected layer. `layers` contains it; this is the original behavior.
  //   • SCENE TREE — the scene is a GROUP (type 'scene3d', isGroup,
  //     containerRole 'scene') whose objects live on child object3d /
  //     booleanGroup3d layers. BOTH real entry points select the CHILD, never
  //     the group: a canvas pick (renderer `_sceneDownSelect`, which resolves
  //     `_sceneChildLayerFor` and calls selectLayer on it) and a layer-row click
  //     (scene3d-panel `mirrorChildToCanvas`). Both then point
  //     sceneSelection.layerId at the GROUP. Requiring the group to be IN the
  //     selection therefore left every tree scene — i.e. every scene a user can
  //     build today — without a scene context, and with it no Style / Shadow /
  //     Highlight / X-ray pills.
  //
  // Conservatism matters: getContext() is the hub for EVERY task-bar state, and
  // sceneSelection outlives the layer selection that produced it. So the tree
  // branch demands a non-empty selection in which EVERY selected layer is the
  // scene group or one of its descendants. A stale scene selection alongside an
  // unrelated (or mixed) layer selection still falls through to the plain layer
  // contexts, exactly as before.
  const sceneSelectionOwner = (app, layers, sceneSel) => {
    const direct = layers.find((l) => l && l.id === sceneSel.layerId && l.type === 'scene3d') || null;
    if (direct) return direct;
    const engine = app && app.engine;
    if (!engine || typeof engine.getLayerById !== 'function'
      || typeof engine.getLayerAncestors !== 'function') return null;
    const group = engine.getLayerById(sceneSel.layerId);
    if (!group || group.type !== 'scene3d' || !group.isGroup || group.containerRole !== 'scene') return null;
    if (!layers.length) return null;
    const insideScene = (l) => Boolean(l) && (l.id === group.id
      || (engine.getLayerAncestors(l) || []).some((a) => a && a.id === group.id));
    return layers.every(insideScene) ? group : null;
  };

  // Returns the sole selected group container when the selection is exactly one
  // group (optionally alongside its own descendants), else null. Applies
  // "a group counts as one object" semantics on top of Vectura's
  // grouping op, which selects [group, ...children].
  const selectedGroupContainer = (app, layers) => {
    const groups = layers.filter((l) => l && l.isGroup && l.type !== 'compound');
    if (groups.length !== 1) return null;
    const g = groups[0];
    const others = layers.filter((l) => l && l.id !== g.id);
    if (others.length === 0) return g;
    const engine = app && app.engine;
    if (!engine || typeof engine.getLayerAncestors !== 'function') return null;
    const allDesc = others.every((o) => (engine.getLayerAncestors(o) || []).some((a) => a.id === g.id));
    return allDesc ? g : null;
  };

  const isPrimitiveShape = (layer) => {
    const renderer = getRenderer();
    if (!renderer || !layer) return false;
    if (typeof renderer.getSelectedPrimitiveShapeLayer === 'function') {
      const p = renderer.getSelectedPrimitiveShapeLayer();
      return Boolean(p && p.id === layer.id);
    }
    return false;
  };
  // A single-selected drawable GENERATOR layer (flowfield, boids, spiral, …) as
  // opposed to a manual vector path (`shape`), a live primitive, text, a group,
  // or a modifier. These get algorithm-aware task-bar affordances (switch algo,
  // presets, randomize, expand) instead of Edit Path — their output is many
  // paths, not one editable contour.
  const isDrawableAlgoLayer = (layer) => {
    if (!layer || layer.isGroup) return false;
    const t = layer.type;
    if (!t || t === 'text' || t === 'shape' || t === 'group' || t === 'compound') return false;
    if (isPrimitiveShape(layer)) return false;
    const ui = getApp() && getApp().ui;
    // isDrawableLayerType already excludes modifiers/groups; text/shape are
    // filtered above (they are technically in the registry too).
    if (ui && typeof ui.isDrawableLayerType === 'function') return Boolean(ui.isDrawableLayerType(t));
    const V = Vectura || {};
    const algos = V.Algorithms || V.AlgorithmRegistry;
    const defs = V.ALGO_DEFAULTS;
    return Boolean((algos && algos[t]) || (defs && defs[t]));
  };
  const primitiveShapeKind = () => {
    const renderer = getRenderer();
    if (!renderer || typeof renderer.getSelectedPrimitiveShapeLayer !== 'function') return null;
    const p = renderer.getSelectedPrimitiveShapeLayer();
    if (!p) return null;
    const meta = renderer.getShapeMetaForLayer ? renderer.getShapeMetaForLayer(p, 0) : null;
    return (meta && meta.shape && meta.shape.type) || null;
  };

  // ── button factory ────────────────────────────────────────────────────
  const makeBtn = ({ icon, label, tooltip, disabled, onClick, extraClass }) => {
    const btn = el('button', 'ctxbar-btn' + (label ? ' ctxbar-btn--labeled' : '') + (extraClass ? ` ${extraClass}` : ''), {
      type: 'button',
      tabindex: '-1',
      'data-ctxbar-roving': '',
    });
    if (icon) { const ic = el('span', 'ctxbar-ico'); ic.innerHTML = icon; btn.appendChild(ic); }
    if (label) { const lb = el('span', 'ctxbar-label'); lb.textContent = label; btn.appendChild(lb); }
    if (tooltip) { btn.title = tooltip; btn.setAttribute('aria-label', tooltip); }
    if (disabled) { btn.disabled = true; btn.classList.add('is-disabled'); }
    if (onClick && !disabled) btn.addEventListener('click', (e) => { e.preventDefault(); onClick(e); });
    return btn;
  };

  const appendPenChip = (ctx) => {
    const PenPicker = UI.PenPicker;
    if (!PenPicker || typeof PenPicker.createChip !== 'function') return;
    const chip = PenPicker.createChip({
      app: ctx.app,
      getTargetLayerIds: () => (getContext().layerIds),
    });
    if (chip) { chip.setAttribute('tabindex', '-1'); chip.setAttribute('data-ctxbar-roving', ''); els.content.appendChild(chip); }
  };

  // ── sub-mode entry (feature-detected Lane H) ──────────────────────────
  const modes = () => UI.ContextBarModes || null;
  const enterStroke = () => { const m = modes(); m && m.enterStrokeWeight && m.enterStrokeWeight(getContext()); };
  const enterSimplify = () => { const m = modes(); m && m.enterSimplify && m.enterSimplify(getContext()); };
  const enterSmooth = () => { const m = modes(); if (m && m.enterSmooth) { m.enterSmooth(getContext()); return true; } return false; };
  const enterShapeProps = () => { const m = modes(); m && m.enterShapeProps && m.enterShapeProps(getContext()); };

  // ── TB-3..7: per-context content renderers ─────────────────────────────
  const B = () => (cfg().buttons || {});
  const IC = () => (cfg().icons || {});

  const renderIdle = () => {
    const b = B(); const ic = IC();
    // Add Layer dropdown sits left of Draw — full parity with the sidebar's
    // Add Layer menu (Algorithm Layer submenu, Mirror/Morph Modifier Group,
    // Empty Layer, Empty Group), just reachable without leaving the canvas.
    const addWrap = makeAddLayerDropdown();
    if (addWrap) els.content.appendChild(addWrap);
    els.content.appendChild(makeBtn({
      icon: ic.draw, label: (b.draw && b.draw.label), tooltip: (b.draw && b.draw.tooltip),
      onClick: activateDraw,
    }));
    // Document Setup is pre-approved as a second idle item (SPEC TB-3).
    els.content.appendChild(makeBtn({
      icon: ic.documentSetup, label: (b.documentSetup && b.documentSetup.label),
      tooltip: (b.documentSetup && b.documentSetup.tooltip), onClick: openDocumentSetup,
    }));
  };

  const renderSingle = (ctx) => {
    const b = B(); const ic = IC();
    const layer = ctx.primaryLayer;
    const locked = layerLocked(layer);
    // Edit Path → Direct Selection tool (flips to TB-6 state).
    els.content.appendChild(makeBtn({
      icon: ic.editPath, label: (b.editPath && b.editPath.label), tooltip: (b.editPath && b.editPath.tooltip),
      onClick: () => setTool('direct'),
    }));
    appendPenChip(ctx);
    // Stroke weight is now a per-pen property (slider + textbox in each pen
    // row) — the standalone per-layer stroke-weight sub-mode was removed here.
    // Shape-properties icon (live rect/polygon only) → SHP-1/2 popover.
    const shapeKind = primitiveShapeKind();
    if (shapeKind === 'rect' || shapeKind === 'polygon') {
      els.content.appendChild(makeBtn({
        icon: shapeKind === 'polygon' ? ic.shapePolygon : ic.shapeRect,
        tooltip: (b.shapeProps && b.shapeProps.tooltip), onClick: enterShapeProps,
      }));
    }
    // Make Mask slot — reserved when mask-capable; absent while masking unbuilt.
    if (maskCapable(layer)) {
      els.content.appendChild(makeBtn({
        icon: ic.makeMask, tooltip: (b.makeMask && b.makeMask.tooltip), onClick: doMakeMask,
      }));
    }
    // Lock toggle.
    els.content.appendChild(makeBtn({
      icon: locked ? ic.unlock : ic.lock,
      tooltip: locked ? (b.lock && b.lock.tooltipUnlock) : (b.lock && b.lock.tooltip),
      onClick: () => toggleLock(ctx.layerIds), extraClass: locked ? 'is-active' : '',
    }));
  };

  // ── TB-4b: single drawable-algorithm layer ────────────────────────────
  // Algorithm-aware affordances: switch the generator, apply a preset, reroll a
  // variation, and expand to an editable group. Edit Path is intentionally
  // omitted — a generator emits many paths, so "Expand into group" is the route
  // to anchor-level editing.
  // Scene-tree leaf layers (an object, a light, the ground). They are not
  // generators: swapping the algorithm, applying a preset, rerolling the seed or
  // baking to static paths ("Expand", which destroys the live scene) are all
  // meaningless or destructive for them, so they get a plain titled bar.
  const SCENE_LEAF_TYPES = Object.keys(Vectura.SCENE_LEAF_TITLES || {}).filter((t) => t !== 'scene3d' && t !== 'booleanGroup3d');
  const sceneLeafTitle = (type) => (Vectura.SCENE_LEAF_TITLES || {})[type] || prettifyType(type);
  // Static (non-interactive) name chip: says WHAT is selected.
  const makeTitleChip = (text, layer) => {
    const chip = el('span', 'ctxbar-text-field ctxbar-title-chip');
    const name = layer && layer.name && !String(layer.name).startsWith(text) ? ` · ${layer.name}` : '';
    const lbl = el('span', 'ctxbar-text-fieldlabel'); lbl.textContent = text + name;
    chip.appendChild(lbl);
    return chip;
  };
  const makeLockBtn = (ctx, locked) => {
    const b = B(); const ic = IC();
    return makeBtn({
      icon: locked ? ic.unlock : ic.lock,
      tooltip: locked ? (b.lock && b.lock.tooltipUnlock) : (b.lock && b.lock.tooltip),
      onClick: () => toggleLock(ctx.layerIds), extraClass: locked ? 'is-active' : '',
    });
  };
  const renderSceneLeaf = (ctx) => {
    const layer = ctx.primaryLayer;
    els.content.appendChild(makeTitleChip(sceneLeafTitle(layer.type), layer));
    // A light is not ink, so a pen means nothing for it.
    if (layer.type !== 'sceneLight3d') appendPenChip(ctx);
    els.content.appendChild(makeLockBtn(ctx, layerLocked(layer)));
  };

  const renderAlgo = (ctx) => {
    if (ctx.primaryLayer && SCENE_LEAF_TYPES.indexOf(ctx.primaryLayer.type) !== -1) { renderSceneLeaf(ctx); return; }
    const b = B(); const ic = IC();
    const layer = ctx.primaryLayer;
    const locked = layerLocked(layer);
    // Switch algorithm — labeled pill mirroring the docked module dropdown.
    const algoWrap = makeAlgoSwitcher(layer);
    if (algoWrap) els.content.appendChild(algoWrap);
    // Presets — flyout of the layer system's named presets (absent when none).
    const presetWrap = makePresetFlyout(layer);
    if (presetWrap) els.content.appendChild(presetWrap);
    // Randomize (single die) — reroll the full param set, same as the
    // Algorithm Configuration panel's Randomize button.
    els.content.appendChild(makeBtn({
      icon: ic.randomize, tooltip: (b.randomize && b.randomize.tooltip),
      onClick: () => doRandomizeAlgo(layer), disabled: locked,
    }));
    // Expand into group — bakes the generator to child shape layers (editable).
    // Never for a legacy monolith scene: baking destroys the live scene.
    if (layer.type !== 'scene3d') {
      els.content.appendChild(makeBtn({
        icon: ic.expand, label: (b.expand && b.expand.label), tooltip: (b.expand && b.expand.tooltip),
        onClick: () => doExpandLayer(layer), disabled: locked,
      }));
    }
    appendPenChip(ctx);
    els.content.appendChild(makeBtn({
      icon: locked ? ic.unlock : ic.lock,
      tooltip: locked ? (b.lock && b.lock.tooltipUnlock) : (b.lock && b.lock.tooltip),
      onClick: () => toggleLock(ctx.layerIds), extraClass: locked ? 'is-active' : '',
    }));
  };

  const renderMulti = (ctx) => {
    const b = B(); const ic = IC();
    els.content.appendChild(makeBtn({
      icon: ic.group, label: (b.group && b.group.label), tooltip: (b.group && b.group.tooltip),
      onClick: doGroup,
    }));
    // Align flyout.
    els.content.appendChild(makeAlignButton());
    appendPenChip(ctx);
  };

  // Scene group: a scene is for building, so Add leads and Ungroup (which
  // dissolves the whole scene into loose layers) is the last, plainly-worded
  // action rather than the primary one.
  const sceneAddItems = (group) => {
    const a = getApp(); const engine = a && a.engine; const ui = a && a.ui;
    const M = B().sceneAdd || {};
    const after = (id) => {
      if (id) { a.setSelection && a.setSelection([id], id); engine.setActiveLayerId && engine.setActiveLayerId(id); }
      ui && ui.renderLayers && ui.renderLayers();
      a.render && a.render();
      restoreState();
    };
    const run = (fn) => { a.pushHistory && a.pushHistory(); after(fn()); };
    const items = [];
    // Light and Ground lead: they are the rows a scene is missing most often, and
    // the shape list below is long enough to scroll.
    if (typeof engine.addLightToScene === 'function') {
      items.push({ header: M.lightHead });
      (M.lights || []).forEach((l) => items.push({ label: l.label, onSelect: () => run(() => engine.addLightToScene(group.id, l.type)) }));
    }
    const hasGround = typeof engine.getLayerDescendants === 'function'
      && engine.getLayerDescendants(group.id).some((l) => l && l.type === 'sceneGround3d');
    if (typeof engine.addGroundToScene === 'function' && !hasGround) {
      items.push({ header: M.groundHead });
      items.push({ label: M.ground, onSelect: () => run(() => engine.addGroundToScene(group.id)) });
    }
    if (typeof engine.addObjectToScene === 'function') {
      items.push({ header: M.shapeHead });
      ((cfg().sceneFlyouts && cfg().sceneFlyouts.shape && cfg().sceneFlyouts.shape.primitives) || []).forEach((p) => {
        items.push({ label: p.label, onSelect: () => run(() => engine.addObjectToScene(group.id, p.value)) });
      });
    }
    return items;
  };
  const renderSceneGroup = (ctx) => {
    const b = B(); const ic = IC();
    const group = ctx.primaryLayer;
    els.content.appendChild(makeTitleChip(sceneLeafTitle(group.type), group));
    const M = b.sceneAdd || {};
    const field = makeDropField('ctxbar-scene-add-field', M.label, M.tooltip, ic.addLayer);
    els.content.appendChild(makeMenuFlyout(field, () => sceneAddItems(group), 'ctxbar-algo-flyout'));
    els.content.appendChild(makeBtn({
      icon: ic.isolate, tooltip: (b.isolate && b.isolate.tooltip), onClick: () => doIsolate(group),
    }));
    appendPenChip(ctx);
    els.content.appendChild(makeBtn({
      icon: ic.ungroup, label: (b.sceneUngroup && b.sceneUngroup.label), tooltip: (b.sceneUngroup && b.sceneUngroup.tooltip),
      onClick: doUngroup,
    }));
  };

  const renderGroup = (ctx) => {
    if (ctx.primaryLayer && ctx.primaryLayer.type === 'scene3d') { renderSceneGroup(ctx); return; }
    const b = B(); const ic = IC();
    if (ctx.primaryLayer && ctx.primaryLayer.type === 'booleanGroup3d') {
      els.content.appendChild(makeTitleChip(sceneLeafTitle(ctx.primaryLayer.type), ctx.primaryLayer));
    }
    els.content.appendChild(makeBtn({
      icon: ic.ungroup, label: (b.ungroup && b.ungroup.label), tooltip: (b.ungroup && b.ungroup.tooltip),
      onClick: doUngroup,
    }));
    els.content.appendChild(makeBtn({
      icon: ic.isolate, tooltip: (b.isolate && b.isolate.tooltip), onClick: () => doIsolate(ctx.primaryLayer),
    }));
    appendPenChip(ctx);
  };

  const renderText = (ctx) => {
    const b = B(); const ic = IC();
    const layer = ctx.primaryLayer;
    // Font family / style / size bind to the existing Text panel params (same
    // state, two surfaces). Rendered as compact controls that mirror the panel.
    appendTextControls(ctx);
    // Outline the text — icon-only (hollow-T glyph); the tooltip carries the
    // wording so the bar stays compact.
    els.content.appendChild(makeBtn({
      icon: ic.outlineText,
      tooltip: (b.outlineText && b.outlineText.tooltip), onClick: () => doOutlineText(ctx.primaryLayer),
    }));
    // Point Type ↔ Area Type toggle — sits to the RIGHT of Outline.
    // Reflects the current mode and flips it on click.
    const isArea = !!(layer && layer.params && layer.params.textMode === 'area');
    const pa = b.pointArea || {};
    els.content.appendChild(makeBtn({
      icon: isArea ? ic.areaType : ic.pointType,
      tooltip: isArea ? pa.tooltipToPoint : pa.tooltipToArea,
      onClick: () => doToggleTextMode(layer),
      extraClass: isArea ? 'is-active' : '',
    }));
    appendPenChip(ctx);
  };

  const doToggleTextMode = (layer) => {
    const a = getApp();
    const te = a && a.textEdit;
    if (!te || typeof te.convertTextMode !== 'function' || !layer) return;
    // Seed a sensible frame when converting Point → Area from the layer's
    // current on-canvas bounds (unscaled), mirroring the canvas widget.
    let dims;
    const r = getRenderer();
    try {
      const bnds = r && r.getSelectionBounds ? r.getSelectionBounds([layer]) : null;
      if (bnds) {
        const sX = Math.abs(layer.params.scaleX) || 1;
        const sY = Math.abs(layer.params.scaleY) || 1;
        dims = { width: (bnds.maxX - bnds.minX) / sX, height: (bnds.maxY - bnds.minY) / sY };
      }
    } catch (_e) { /* bounds optional */ }
    te.convertTextMode(layer, 'toggle', dims);
    getApp()?.render?.();
    restoreState();
  };

  const renderDirect = (ctx) => {
    const b = B(); const ic = IC();
    els.content.appendChild(makeBtn({
      icon: ic.simplify, label: (b.simplify && b.simplify.label), tooltip: (b.simplify && b.simplify.tooltip),
      onClick: enterSimplify,
    }));
    els.content.appendChild(makeBtn({
      icon: ic.smooth, label: (b.smooth && b.smooth.label), tooltip: (b.smooth && b.smooth.tooltip),
      // Open the progressive Smooth slider (Done + Auto); fall back to the
      // one-shot verb if the sub-mode isn't available.
      onClick: () => { if (!enterSmooth()) doSmooth(); },
    }));
    // Anchor verb group — visible but disabled until eligible.
    const elig = anchorEligibility();
    const verb = (key, iconKey, fn) => {
      const meta = b[key] || {};
      const ok = elig[key];
      els.content.appendChild(makeBtn({
        icon: ic[iconKey], tooltip: ok ? meta.tooltip : (meta.tooltipOff || meta.tooltip),
        disabled: !ok, onClick: fn, extraClass: 'ctxbar-anchor-verb',
      }));
    };
    verb('anchorAdd', 'anchorAdd', () => anchorOp('add'));
    verb('anchorDelete', 'anchorDelete', () => anchorOp('delete'));
    verb('anchorConnect', 'anchorConnect', () => anchorOp('connect'));
    verb('anchorCut', 'anchorCut', () => anchorOp('cut'));
    verb('anchorCorner', 'anchorCorner', () => anchorOp('corner'));
    verb('anchorSmooth', 'anchorSmooth', () => anchorOp('smooth'));
  };

  // ── 3D Scene Studio scene contexts (Phase 1C) ─────────────────────────
  const sceneSel = (ctx) => ctx.sceneSelection
    || (ctx.renderer && ctx.renderer.getSceneSelection && ctx.renderer.getSceneSelection()) || null;

  // ── The GROUND QUAD is a pseudo-object, not an object record ───────────────
  // A canvas pick on the ground plane sets sceneSelection.objectIds = ['ground']
  // — a fixed sentinel id, NOT a layer id (renderer `_sceneDownSelect`;
  // `_sceneChildLayerFor` and five other renderer sites refuse it by name). No
  // object3d child layer stands behind it, so every bridge that mutates an
  // object DEF refuses it: setSceneObjectField, setSceneObjectPrimitive,
  // duplicateSceneObjects, dropSceneObjectsToGround, setSceneObjectVisibility
  // and deleteSceneObjects all return false/[] and write nothing.
  //
  // The X-ray flyout was the visible casualty (Jay, 2026-08-16): with the ground
  // picked it offered a live-looking Solid | X-ray segment, and clicking X-ray
  // did nothing at all — setSceneObjectField found no target and the rebuild
  // re-read 'Solid'. The controls below are therefore ABSENT on a ground-only
  // selection rather than present-and-inert, matching the `none` highlight
  // treatment and Dash-length-under-solid-line-type.
  //
  // Its STYLE is real and stays: styleTable.byObject.ground resolves and the
  // quad repaints, so the pen chip and the Style / Highlight flyouts keep
  // working untouched. Only object-DEF controls are gated.
  const SCENE_GROUND_ID = 'ground';
  // True when the selection holds at least one REAL object record. A mixed
  // ground+object selection keeps the controls: the bridges already skip the
  // ground id and write the rest.
  const sceneSelHasObjectDef = (sel) => Boolean(sel) && sel.mode === 'object'
    && Array.isArray(sel.objectIds)
    && sel.objectIds.some((id) => id !== SCENE_GROUND_ID);

  // A COMBINED SHAPE (booleanGroup3d) is selected. Its style / shadow / x-ray /
  // primitive writes land on the GROUP id, which nothing reads (the carved
  // mesh takes its look from the operands), so those controls are disabled
  // rather than live-and-inert. True when every real (non-ground) selected id
  // is a booleanGroup3d layer.
  const sceneSelIsGroupOnly = (ctx) => {
    const sel = sceneSel(ctx);
    if (!sel || sel.mode !== 'object' || !Array.isArray(sel.objectIds)) return false;
    const engine = ctx && ctx.renderer && ctx.renderer.engine;
    if (!engine || typeof engine.getLayerById !== 'function') return false;
    const ids = sel.objectIds.filter((id) => id !== SCENE_GROUND_ID);
    return ids.length > 0 && ids.every((id) => {
      const l = engine.getLayerById(id);
      return Boolean(l) && l.type === 'booleanGroup3d';
    });
  };
  const appendDisabledSceneField = (iconHtml, ariaLabel) => {
    const note = (B().sceneGroupNote) || 'Set this on the shapes inside the combined shape';
    const field = makeDropField('ctxbar-scene-field ctxbar-scene-disabled', '', `${ariaLabel} — ${note}`, iconHtml, null, ariaLabel);
    field.setAttribute('aria-disabled', 'true');
    field.classList.add('is-disabled');
    field.style.opacity = '0.45';
    field.style.cursor = 'not-allowed';
    field.setAttribute('aria-haspopup', 'false');
    field.removeAttribute('aria-expanded');
    els.content.appendChild(field);
  };

  const sceneObjectName = (ctx, layer, id) => {
    const objects = (layer && layer.params && layer.params.objects) || [];
    const o = objects.find((x) => x && x.id === id);
    if (o && o.name) return o.name;
    // Scene tree — the object lives on a CHILD layer (id === object id); its
    // display name is the child layer's name, not an inline object.
    const engine = ctx && ctx.renderer && ctx.renderer.engine;
    const child = engine && engine.getLayerById ? engine.getLayerById(id) : null;
    if (child && child.name) return child.name;
    // The ground quad's id is the 'ground' sentinel, not a layer id, so the
    // lookup above misses and the bar used to read a bare lowercase `ground`
    // — indistinguishable from an object the user had named that. Resolve the
    // scene's sceneGround3d child so the summary names what is really selected.
    if (id === SCENE_GROUND_ID) {
      const kids = (engine && engine.getLayerChildren && layer)
        ? (engine.getLayerChildren(layer.id) || []) : [];
      const g = kids.find((l) => l && l.type === 'sceneGround3d');
      return (g && g.name) || 'Ground';
    }
    return id;
  };

  // Selection summary copy: 'Box 1', '2 objects', '3 faces · Box 1', …
  const sceneSummaryText = (ctx) => {
    const sel = sceneSel(ctx);
    const layer = ctx.primaryLayer;
    if (!sel || !layer) return '';
    if (sel.mode === 'object') {
      if (sel.objectIds.length === 1) return sceneObjectName(ctx, layer, sel.objectIds[0]);
      return `${sel.objectIds.length} objects`;
    }
    const keys = sel.mode === 'edge' ? sel.edgeKeys : sel.faceKeys;
    const noun = sel.mode === 'edge' ? 'edge' : 'face';
    const owners = Array.from(new Set(keys.map((k) => String(k).split('/')[0])));
    const owner = owners.length === 1 ? sceneObjectName(ctx, layer, owners[0]) : `${owners.length} objects`;
    return `${keys.length} ${noun}${keys.length === 1 ? '' : 's'} · ${owner}`;
  };

  // Summary chip + the Alt-click candidate-cycle readout ('2 of 3').
  const appendSceneReadouts = (ctx) => {
    const summary = sceneSummaryText(ctx);
    if (summary) {
      const s = el('span', 'ctxbar-label ctxbar-scene-summary');
      s.textContent = summary;
      els.content.appendChild(s);
    }
    const r = ctx.renderer && ctx.renderer.getSceneCandidateReadout
      ? ctx.renderer.getSceneCandidateReadout() : null;
    if (r && r.total > 1) {
      const c = el('span', 'ctxbar-label ctxbar-scene-cycle');
      c.textContent = `${r.index} of ${r.total}`;
      c.title = 'Alt-click cycles overlapping targets';
      els.content.appendChild(c);
    }
  };

  // I20 — a scene selection resolves to a STYLE-TABLE scope: byObject for an
  // object selection, byFace for a face selection. Pen/style writes from the
  // ctxbar must target exactly this scope — NEVER the layer pen (which is
  // scene-wide and would repaint every object). Returns null for edge mode (no
  // per-edge style) or an empty selection.
  const sceneStyleWriteCtx = (ctx) => {
    const r = ctx.renderer;
    const layer = ctx.primaryLayer;
    const sel = sceneSel(ctx);
    if (!r || !layer || !sel) return null;
    if (sel.mode === 'object' && sel.objectIds.length) {
      return { r, layerId: layer.id, layer, scope: 'object', ids: sel.objectIds };
    }
    if (sel.mode === 'face' && sel.faceKeys.length) {
      return { r, layerId: layer.id, layer, scope: 'face', keys: sel.faceKeys };
    }
    return null;
  };
  // Resolved pen id of the PRIMARY target in the selection (byFace/byObject).
  const scenePenIdOf = (wc) => {
    if (!wc) return null;
    if (wc.scope === 'object') {
      const rs = wc.r.getSceneObjectResolvedStyle(wc.layerId, wc.ids[0]);
      return (rs && rs.penId) || null;
    }
    const rs = wc.r.getSceneFaceResolvedStyle && wc.r.getSceneFaceResolvedStyle(wc.layerId, wc.keys[0]);
    return (rs && rs.penId) || null;
  };
  const writeScenePenScoped = (wc, penId) => {
    if (!wc) return false;
    if (wc.scope === 'object') return wc.r.setSceneObjectStyle(wc.layerId, wc.ids, { penId: penId || null });
    return Boolean(wc.r.setSceneFaceStyle && wc.r.setSceneFaceStyle(wc.layerId, wc.keys, { penId: penId || null }));
  };

  // Scoped pen chip for scene contexts — replaces the generic, layer-writing pen
  // chip (which repainted EVERY object, I20). Shows the primary target's resolved
  // pen swatch; clicking opens a pen list whose picks write to the styleTable at
  // the selection's own scope (byObject / byFace) via the renderer bridges. It
  // NEVER touches layer.penId. Like the flyout pills it does not call
  // restoreState() (that would tear the list down mid-open); it repaints in place.
  const penInheritLabel = () => Vectura.SCENE_PEN_INHERIT || 'Same as layer';
  const appendScenePenChip = (ctx) => {
    const wc = sceneStyleWriteCtx(ctx);
    if (!wc || typeof wc.r.getSceneObjectResolvedStyle !== 'function') return;
    const pens = (Vectura.SETTINGS && Array.isArray(Vectura.SETTINGS.pens)) ? Vectura.SETTINGS.pens : [];
    const chip = el('button', 'pen-chip ctxbar-scene-pen-chip', { type: 'button', tabindex: '-1', 'data-ctxbar-roving': '', 'aria-haspopup': 'menu', 'aria-expanded': 'false' });
    chip.innerHTML = '<span class="pen-chip-swatch"><span class="pen-icon"></span></span>';
    const icon = chip.querySelector('.pen-icon');
    const paint = () => {
      const penId = scenePenIdOf(wc);
      const pen = pens.find((p) => p && p.id === penId) || null;
      if (pen) { icon.style.background = pen.color || 'transparent'; chip.title = `Pen — ${pen.name || pen.id}`; chip.setAttribute('aria-label', chip.title); }
      else { icon.style.background = 'transparent'; chip.title = `Pen — ${penInheritLabel().toLowerCase()}`; chip.setAttribute('aria-label', chip.title); }
    };
    paint();
    const wrap = el('span', 'ctxbar-align-wrap ctxbar-scene-menu-wrap ctxbar-scene-pen-wrap');
    const fly = el('div', 'ctxbar-align-flyout ctxbar-scene-flyout ctxbar-scene-pen-flyout', { role: 'menu', 'aria-hidden': 'true' });
    let open = false;
    const reposition = () => noteFlyoutOpened(fly);
    const close = () => {
      open = false; fly.classList.remove('is-open'); fly.setAttribute('aria-hidden', 'true');
      chip.setAttribute('aria-expanded', 'false'); if (state.closeFlyout === close) state.closeFlyout = null;
      noteFlyoutClosed(fly);
    };
    const buildBody = () => {
      fly.textContent = '';
      const curPen = scenePenIdOf(wc) || '';
      const row = (penId, label, color) => {
        const b = el('button', 'ctxbar-menu-item ctxbar-scene-pen-row', { type: 'button', tabindex: '-1' });
        const sw = el('span', 'ctxbar-scene-pen-sw'); sw.style.background = color || 'transparent'; b.appendChild(sw);
        const nm = el('span', 'ctxbar-scene-pen-name'); nm.textContent = label; b.appendChild(nm);
        if ((penId || '') === curPen) b.classList.add('is-active');
        b.addEventListener('click', (e) => {
          e.preventDefault(); e.stopPropagation();
          writeScenePenScoped(wc, penId || null);
          paint(); buildBody(); if (open) reposition();
        });
        fly.appendChild(b);
      };
      row('', penInheritLabel(), null);
      pens.forEach((p) => { if (p) row(p.id, p.name || p.id, p.color); });
    };
    const openFn = () => {
      if (state.closeFlyout && state.closeFlyout !== close) state.closeFlyout();
      open = true; buildBody();
      fly.classList.add('is-open'); fly.setAttribute('aria-hidden', 'false');
      chip.setAttribute('aria-expanded', 'true'); state.closeFlyout = close;
      reposition();
    };
    chip.addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); open ? close() : openFn(); });
    fly.addEventListener('click', (e) => { e.stopPropagation(); });
    wrap.appendChild(chip); wrap.appendChild(fly);
    els.content.appendChild(wrap);
  };

  // I22 — swap the selected object(s) primitive from the ctxbar. A vertical
  // menu of primitives; picking one mutates obj.primitive + regenerates in ONE
  // undo via the renderer bridge, then rebuilds the bar.
  const appendSceneShapePicker = (ctx) => {
    const r = ctx.renderer;
    const layer = ctx.primaryLayer;
    const sel = sceneSel(ctx);
    if (!r || typeof r.setSceneObjectPrimitive !== 'function' || !layer || !sel || sel.mode !== 'object' || !sel.objectIds.length) return;
    // The ground quad has no primitive to swap (setSceneObjectPrimitive refuses
    // the sentinel id) — the picker is absent, not inert.
    if (!sceneSelHasObjectDef(sel)) return;
    const b = B(); const ic = IC();
    const C = (cfg().sceneFlyouts && cfg().sceneFlyouts.shape) || {};
    const prims = C.primitives || [];
    if (!prims.length) return;
    // Scene-tree Increment D — read the CURRENT primitive through the renderer
    // bridge (child-layer aware), not the legacy inline params.objects array
    // (empty on a scene tree ⇒ the active checkmark never lit).
    const first = (typeof r.getSceneObjectRecord === 'function'
      && r.getSceneObjectRecord(layer.id, sel.objectIds[0])) || {};
    const cur = first.primitive;
    const meta = b.sceneShape || {};
    // fs-s1 — icon-only: no visible label text, but an explicit aria-label so
    // the accessible name survives losing it (makeDropField's 6th param).
    const field = makeDropField('ctxbar-scene-field ctxbar-scene-shape', '', meta.tooltip || '', ic.sceneShape, null, meta.label || 'Shape');
    const items = prims.map((opt) => ({
      label: opt.label,
      active: cur === opt.value,
      onSelect: () => { r.setSceneObjectPrimitive(layer.id, sel.objectIds, opt.value); restoreState(); },
    }));
    els.content.appendChild(makeMenuFlyout(field, items, 'ctxbar-scene-shape-flyout'));
  };

  // Two or more loose objects of ONE scene → "Boolean group". Same engine call
  // and same operand rule as the Layers panel right-click (layer-context-menu
  // `_booleanOperands`): object3d layers sharing one scene-group parent.
  const booleanOperandIds = (ctx) => {
    const engine = ctx.app && ctx.app.engine;
    if (!engine || typeof engine.createBooleanGroupFromSelection !== 'function') return [];
    const objs = (ctx.layerIds || []).map((id) => engine.getLayerById(id)).filter((l) => l && l.type === 'object3d');
    if (objs.length < 2 || objs.length !== (ctx.layerIds || []).length) return [];
    if (!objs.every((o) => o.parentId === objs[0].parentId)) return [];
    const parent = engine.getLayerById(objs[0].parentId);
    if (!parent || parent.type !== 'scene3d' || !parent.isGroup || parent.containerRole !== 'scene') return [];
    return objs.map((o) => o.id);
  };
  const appendCreateBooleanGroup = (ctx) => {
    const operands = booleanOperandIds(ctx);
    if (!operands.length) return;
    const meta = B().sceneCreateBoolean || {};
    els.content.appendChild(makeBtn({
      icon: IC().group, label: meta.label, tooltip: meta.tooltip,
      onClick: () => {
        const a = getApp(); const engine = a.engine;
        a.pushHistory && a.pushHistory();
        const gid = engine.createBooleanGroupFromSelection(operands);
        if (gid) { a.setSelection && a.setSelection([gid], gid); engine.setActiveLayerId && engine.setActiveLayerId(gid); }
        a.ui && a.ui.renderLayers && a.ui.renderLayers();
        a.render && a.render();
        restoreState();
      },
    }));
  };

  const renderSceneObject = (ctx) => {
    const b = B(); const ic = IC();
    const r = ctx.renderer;
    const layer = ctx.primaryLayer;
    const sel = sceneSel(ctx);
    if (!r || !layer || !sel) return;
    const ids = sel.objectIds;
    appendSceneReadouts(ctx);
    if (sceneSelIsGroupOnly(ctx)) {
      ['sceneShape', 'sceneStyle', 'sceneShadow', 'sceneHighlight', 'sceneXray'].forEach((k) => {
        appendDisabledSceneField(ic[k], (b[k] && b[k].label) || k);
      });
    } else {
      appendScenePenChip(ctx);
      appendSceneShapePicker(ctx);
      // Persistent Style / Shadow / Highlight / X-ray dropdown pills (ask #8) —
      // between the pen chip and the one-shot verbs.
      appendSceneFlyouts(ctx);
    }
    appendCreateBooleanGroup(ctx);
    // Helpers visibility — a scene-wide VIEW toggle (SETTINGS.sceneHelpersVisible),
    // not a per-object param, so it renders for a ground-only selection too
    // (unlike the object-def verbs below). Simple icon toggle, not a flyout —
    // there is exactly one boolean here. The renderer side (another agent)
    // reads the setting; this button only flips it, persists it, and re-renders.
    {
      const helpersVisible = isHelpersVisible();
      const meta = b.sceneHelpers || {};
      els.content.appendChild(makeBtn({
        icon: ic.sceneHelpers,
        tooltip: helpersVisible ? meta.tooltipOn : meta.tooltipOff,
        extraClass: helpersVisible ? 'is-active' : '',
        onClick: () => {
          setHelpersVisible(!isHelpersVisible());
          const a = getApp();
          a?.render && a.render();
          restoreState();
        },
      }));
    }
    // Duplicate / Drop / Solid-X-ray / Delete all mutate an object DEF, so a
    // ground-only selection has nothing for them to act on (see
    // sceneSelHasObjectDef) — they are omitted rather than left to no-op.
    if (!sceneSelHasObjectDef(sel)) return;
    els.content.appendChild(makeBtn({
      icon: ic.sceneDuplicate,
      tooltip: (b.sceneDuplicate && b.sceneDuplicate.tooltip),
      onClick: () => { r.duplicateSceneObjects?.(layer.id, ids); restoreState(); },
    }));
    // fs-u1 — Drop only makes sense (and only appears) when the scene actually
    // HAS a ground to drop onto. `getSceneSelectionSignature` folds ground
    // presence into its signature, so the RAF ticker re-renders this row the
    // moment a ground layer is added/removed — no reselect needed.
    if (r.sceneHasGround?.(layer.id)) {
      els.content.appendChild(makeBtn({
        icon: ic.sceneDrop,
        tooltip: (b.sceneDrop && b.sceneDrop.tooltip),
        onClick: () => { r.dropSceneObjectsToGround?.(layer.id, ids); restoreState(); },
      }));
    }
    // fs-s1 — the standalone Solid|X-ray toggle button (ic.sceneVisibility) was
    // removed here: the X-ray flyout pill (appendSceneFlyouts → buildXrayBody)
    // renders the identical Solid|X-ray segmented control writing the same
    // `visibility` field, plus back-face density/line-type/pen controls a
    // one-shot toggle button never exposed. Strict superset — nothing lost.
    els.content.appendChild(makeBtn({
      icon: ic.sceneDelete, tooltip: (b.sceneDelete && b.sceneDelete.tooltip),
      onClick: () => { r.deleteSceneObjects?.(layer.id, ids); restoreState(); },
    }));
  };

  const renderSceneComponent = (ctx) => {
    const b = B(); const ic = IC();
    const r = ctx.renderer;
    const layer = ctx.primaryLayer;
    const sel = sceneSel(ctx);
    if (!r || !layer || !sel) return;
    appendSceneReadouts(ctx);
    appendScenePenChip(ctx);
    const keys = sel.mode === 'edge' ? sel.edgeKeys : sel.faceKeys;
    const owners = Array.from(new Set(keys.map((k) => String(k).split('/')[0])));
    els.content.appendChild(makeBtn({
      icon: ic.sceneSelectFaces, label: (b.sceneSelectFaces && b.sceneSelectFaces.label),
      tooltip: (b.sceneSelectFaces && b.sceneSelectFaces.tooltip),
      disabled: owners.length !== 1,
      onClick: () => { r.selectAllSceneFacesOfObject?.(layer.id, owners[0]); restoreState(); },
    }));
    // Clear Face Style — stub-disabled unless the 1B StyleCascade module (and
    // a styleTable to write) is present.
    const SC = Vectura.Scene3D && Vectura.Scene3D.StyleCascade;
    const canClear = Boolean(SC && typeof SC.clearStyle === 'function'
      && sel.mode === 'face' && sel.faceKeys.length && layer.params && layer.params.styleTable);
    els.content.appendChild(makeBtn({
      icon: ic.sceneClearStyle, label: (b.sceneClearStyle && b.sceneClearStyle.label),
      tooltip: canClear
        ? (b.sceneClearStyle && b.sceneClearStyle.tooltip)
        : (b.sceneClearStyle && b.sceneClearStyle.tooltipOff),
      disabled: !canClear,
      onClick: () => {
        const a = getApp();
        a?.pushHistory?.();
        sel.faceKeys.forEach((key) => { try { SC.clearStyle(layer.params.styleTable, 'face', key); } catch (_e) { /* guarded */ } });
        a?.engine?.generate?.(layer.id);
        a?.render?.();
        restoreState();
      },
    }));
  };

  // ── Scene-object persistent flyouts (ask #8) ──────────────────────────
  // Four dropdown pills — Style / Shadow / Highlight / X-ray — that stay open
  // until you click elsewhere (or press Escape). They reuse the existing flyout
  // plumbing: mutual exclusion via state.closeFlyout, the single global
  // outside-click handler in bindOverflow, and the shared menu-direction pass's up/down
  // flip. Edits write straight through the renderer bridges + regen; they NEVER
  // call restoreState() (that rebuilds the bar and would close the flyout). The
  // scene selection signature is style-independent, so the rAF refresh leaves an
  // open flyout untouched mid-edit. `buildBody(fly, rebuild)` fills the flyout;
  // `rebuild()` re-renders the body in place after a discrete change (mapper /
  // treatment / on-off) that reveals or hides sub-controls — the flyout stays
  // open. Slider drags must NOT call rebuild (that would destroy the live thumb).
  const FLY = () => (cfg().sceneFlyouts || {});
  const scenePens = (inheritLabel) => {
    const pens = (Vectura.SETTINGS && Array.isArray(Vectura.SETTINGS.pens)) ? Vectura.SETTINGS.pens : [];
    return [{ value: '', label: inheritLabel }].concat(pens.map((p) => ({ value: p.id, label: p.name || p.id })));
  };
  const clampNum = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
  const norm360 = (v) => ((Number(v) % 360) + 360) % 360;
  // Current scene-object context for a flyout body (fresh each rebuild).
  const sceneFlyCtx = () => {
    const ctx = getContext();
    const r = ctx.renderer;
    const sel = sceneSel(ctx);
    if (!r || !ctx.primaryLayer || !sel || sel.mode !== 'object' || !sel.objectIds.length) return null;
    return { r, layerId: ctx.primaryLayer.id, layer: ctx.primaryLayer, ids: sel.objectIds };
  };
  // ── Multi-select mixed-value helpers (MSC-scene) ─────────────────────────
  // When 2+ objects are selected the flyouts show the PRIMARY object's value but
  // must not lie when the selection DISAGREES on a control. `sceneAgree` folds a
  // per-id value extractor over sc.ids and reports whether they match; the
  // flyMixed* wrappers then render an explicit "Mixed" state (a sentinel option
  // for selects/segctrls, a blanked chip for sliders/dials). Applying any value
  // writes through to ALL ids (unchanged) and unifies the display on rebuild.
  const mixedCfg = () => (FLY().mixed) || {};
  const mixedSentinel = () => mixedCfg().sentinel || '__scene-mixed__';
  const mixedLabel = () => mixedCfg().label || 'Mixed';
  const mixedDash = () => mixedCfg().dash || '—';
  // { mixed, value } — value is the primary object's value (sc.ids[0]).
  const sceneAgree = (sc, fn) => {
    const ids = (sc && sc.ids) || [];
    const prim = ids.length ? fn(ids[0]) : undefined;
    if (ids.length < 2) return { mixed: false, value: prim };
    const key = (v) => { try { return JSON.stringify(v === undefined ? null : v); } catch (_e) { return String(v); } };
    const k0 = key(prim);
    for (let i = 1; i < ids.length; i++) {
      if (key(fn(ids[i])) !== k0) return { mixed: true, value: prim };
    }
    return { mixed: false, value: prim };
  };
  // Mixed-aware Select: prepends a "Mixed" sentinel option and swallows re-picks.
  const flyMixedSelect = (host, o) => {
    const options = o.mixed ? [{ value: mixedSentinel(), label: mixedLabel() }].concat(o.options || []) : (o.options || []);
    if (o.mixed) host.classList.add('ctxbar-fly-mixed');
    return UI.Select(host, {
      options, value: o.mixed ? mixedSentinel() : o.value, ariaLabel: o.ariaLabel,
      onChange: (v) => { if (v === mixedSentinel()) return; o.onChange(v); },
    });
  };
  // Mixed-aware SegCtrl: appends a "Mixed" sentinel that reads active when mixed.
  const flyMixedSeg = (host, o) => {
    const options = o.mixed ? (o.options || []).concat([{ value: mixedSentinel(), label: mixedLabel() }]) : (o.options || []);
    if (o.mixed) host.classList.add('ctxbar-fly-mixed');
    return UI.SegCtrl(host, {
      options, value: o.mixed ? mixedSentinel() : o.value, ariaLabel: o.ariaLabel,
      onChange: (v) => { if (v === mixedSentinel()) return; o.onChange(v); },
    });
  };
  // Mixed-aware Slider: thumb sits at the primary value (as MSC-1 stroke weight),
  // but the numeric chip is blanked to an indeterminate dash.
  const flyMixedSlider = (host, o) => {
    const h = UI.Slider(host, o.props || {});
    if (o.mixed) {
      host.classList.add('ctxbar-fly-mixed');
      const chip = host.querySelector('.slider-val, .pen-w');
      if (chip) { chip.value = ''; chip.placeholder = mixedDash(); }
    }
    return h;
  };
  // The shared DialSlider (dial + slider + value box) in a flyout row: props = { value, ariaLabel, defaultValue,
  // onChange(v) live, onCommit(v) release }. The row's own label is the only label (the dial row's is hidden).
  const flyDial = (host, props) => {
    const slot = el('div', 'fx-dial-slot vx-root');
    host.appendChild(slot);
    return UI.DialSlider.mount(slot, {
      param: 'angle', label: props.ariaLabel || 'Angle', ariaLabel: props.ariaLabel,
      value: norm360(props.value), min: 0, max: 360, step: 1, fmt: 'deg', mode: 'compass',
      defaultValue: props.defaultValue, onChange: props.onChange, onCommit: props.onCommit,
    });
  };
  // Mixed-aware dial: dial at the primary value, numeric readout blanked.
  const flyMixedDial = (host, o) => {
    const h = flyDial(host, o.props || {});
    if (o.mixed) {
      host.classList.add('ctxbar-fly-mixed');
      const inp = host.querySelector('.slider-val');
      if (inp) { inp.value = ''; inp.placeholder = mixedDash(); }
    }
    return h;
  };

  // A label + control host row inside a flyout body.
  const flyRow = (fly, labelText, note) => {
    const row = el('div', 'ctxbar-fly-row');
    const lbl = el('span', 'ctxbar-fly-label'); lbl.textContent = labelText;
    row.appendChild(lbl);
    const host = el('span', 'ctxbar-fly-ctl');
    row.appendChild(host);
    fly.appendChild(row);
    if (note) { const n = el('div', 'ctxbar-fly-note'); n.textContent = note; fly.appendChild(n); }
    return host;
  };
  const flySubhead = (fly, text) => { const h = el('div', 'ctxbar-fly-subhead'); h.textContent = text; fly.appendChild(h); };
  // Returns the node so a caller can qualify it (the Fill Style caveat adds
  // `.is-caveat`, which paints it in the warning color).
  const flyNote = (fly, text) => { const n = el('div', 'ctxbar-fly-note'); n.textContent = text; fly.appendChild(n); return n; };

  // fs-y1 Job 1 — the Fill Style (i) info panel, mirrored into the ctxbar
  // Style/Shadow flyouts (the docked Style/Shadow tabs already have one —
  // see scene3d-panel.js's buildLawInfoAffordance). The docked panel's
  // affordance floats a positioned popover; that does NOT work here:
  // `.ctxbar-scene-flyout` is only 232px wide and sets `overflow-y: auto`,
  // which per spec also computes `overflow-x` to `auto` (not `visible`), so
  // a floating popover would get clipped/scrolled instead of shown. This
  // renders INLINE in the flyout's own vertical flow instead — click toggles
  // it into view directly under the row, so it always fits the column and
  // never needs its own positioning. Degrade, not omission.
  //
  // `rowHost` is the `.ctxbar-fly-ctl` a flyRow(...) call returned — the (i)
  // button is appended as a third flex child of `rowHost.parentNode` (the
  // `.ctxbar-fly-row`), mirroring the docked panel's "beside the picker, not
  // nested inside it" placement. `lines` is `[{ text, kind? }]`; a falsy
  // `text` is dropped, and nothing renders if every line is empty.
  let flyLawInfoSeq = 0;
  const flyLawInfo = (fly, rowHost, lines, ariaLabel) => {
    const filled = (lines || []).filter((l) => l && l.text);
    if (!filled.length) return;
    flyLawInfoSeq += 1;
    const infoId = `ctxbar-lawinfo-${flyLawInfoSeq}`;
    const box = el('div', 'ctxbar-fly-lawinfo', { id: infoId, role: 'note' });
    filled.forEach(({ text, kind }) => {
      const p = el('p', kind ? `vs3-lawnote is-${kind}` : 'vs3-lawnote');
      p.textContent = text;
      box.appendChild(p);
    });
    const btn = el('button', 'vs3-lawinfo-btn', {
      type: 'button', 'aria-label': ariaLabel, 'aria-describedby': infoId, 'aria-expanded': 'false',
    });
    btn.textContent = 'i';
    let open = false;
    const setOpen = (v) => { open = v; box.classList.toggle('is-open', v); btn.setAttribute('aria-expanded', String(v)); };
    btn.addEventListener('click', (e) => { e.stopPropagation(); setOpen(!open); });
    btn.addEventListener('keydown', (e) => { if (e.key === 'Escape' && open) { setOpen(false); btn.blur(); } });
    const anchor = rowHost.parentNode || rowHost;
    anchor.appendChild(btn);
    fly.appendChild(box);
  };

  // fs-m2 Job 1 — a discrete change inside a scene flyout (Type / Fill
  // Style / border-enable / …) commits through `rebuild()` below, which
  // clears the flyout body and rebuilds it — a discrete pick can reveal or
  // hide sibling rows, so the whole body has to be re-run. That destroys and
  // replaces every control, including the <select> the user just drove, so
  // focus silently falls to <body> and the next arrow key does nothing — the
  // friction reported when auditioning the 48 Fill Style laws by arrowing
  // through them. Captures which <select> (if any) inside `host` currently
  // has focus before the teardown, then refocuses the FRESH element carrying
  // the same aria-label afterward. A no-op whenever focus wasn't on a select.
  // fs-m2 Job 1 (judge correction) — on macOS, a focused CLOSED <select>
  // OPENS its native listbox on ArrowDown/ArrowUp instead of stepping the
  // value (Windows/Linux Chrome steps immediately and fires 'change'; macOS
  // does not). Intercepting just ArrowUp/ArrowDown and stepping
  // `selectedIndex` ourselves makes every platform behave the same: the
  // control never opens a popup, it moves to the adjacent option and
  // applies live — the 48-law auditioning workflow this job exists for.
  // Every other key stays native, so UI.Select's whole reason to exist
  // (platform keyboard nav / type-ahead / the mobile picker — see
  // src/ui/components/select.js:4-6) is preserved, not replaced.
  const attachSelectArrowStep = (selectEl) => {
    if (!selectEl || selectEl.__vs3ArrowStep) return;
    selectEl.__vs3ArrowStep = true;
    selectEl.addEventListener('keydown', (e) => {
      if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
      const opts = Array.from(selectEl.options).filter((o) => !o.disabled);
      if (opts.length < 2) return;
      const curIdx = opts.indexOf(selectEl.selectedOptions[0]);
      const nextIdx = curIdx + (e.key === 'ArrowDown' ? 1 : -1);
      if (nextIdx < 0 || nextIdx >= opts.length) return;
      e.preventDefault();
      selectEl.value = opts[nextIdx].value;
      selectEl.dispatchEvent(new Event('change', { bubbles: true }));
    });
  };
  const selectElOf = (comp) => comp && comp.el && comp.el.querySelector && comp.el.querySelector('select');

  const withSelectFocusKept = (host, rerender) => {
    const doc = (host && host.ownerDocument) || document;
    const active = doc.activeElement;
    const wasSelect = !!(active && active.tagName === 'SELECT' && host && host.contains(active));
    const aria = wasSelect ? active.getAttribute('aria-label') : null;
    rerender();
    if (!aria || !host) return;
    const next = Array.from(host.querySelectorAll('select')).find((s) => s.getAttribute('aria-label') === aria);
    if (next) { attachSelectArrowStep(next); next.focus({ preventScroll: true }); }
  };

  // Shared persistent-flyout wrapper for the scene pills. `iconHtml`/`ariaLabel`
  // (fs-s1) let a caller go icon-only: pass `label: ''` with an iconHtml and an
  // explicit ariaLabel so the accessible name survives losing the visible text.
  const makeSceneFlyout = (label, tooltip, extraClass, buildBody, iconHtml, ariaLabel) => {
    const field = makeDropField(`ctxbar-scene-field ${extraClass || ''}`.trim(), label, tooltip, iconHtml, null, ariaLabel);
    const wrap = el('span', 'ctxbar-align-wrap ctxbar-scene-menu-wrap');
    const fly = el('div', 'ctxbar-align-flyout ctxbar-scene-flyout', { role: 'menu', 'aria-hidden': 'true' });
    let open = false;
    const reposition = () => noteFlyoutOpened(fly);
    const close = () => {
      open = false; fly.classList.remove('is-open'); fly.setAttribute('aria-hidden', 'true');
      field.setAttribute('aria-expanded', 'false'); if (state.closeFlyout === close) state.closeFlyout = null;
      noteFlyoutClosed(fly);
    };
    // Re-render the body without closing (a discrete change revealed/hid a
    // row) — keeping select focus across the rebuild (fs-m2 Job 1).
    const rebuild = () => withSelectFocusKept(fly, () => {
      fly.textContent = '';
      try { buildBody(fly, rebuild); } catch (_e) { /* body guarded */ }
      if (open) reposition();
    });
    const openFn = () => {
      if (state.closeFlyout && state.closeFlyout !== close) state.closeFlyout(); // mutual exclusion
      open = true; rebuild();
      fly.classList.add('is-open'); fly.setAttribute('aria-hidden', 'false');
      field.setAttribute('aria-expanded', 'true'); state.closeFlyout = close;
      reposition();
    };
    field.addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); open ? close() : openFn(); });
    // Clicks inside the flyout (control interaction) must not bubble to the
    // field's toggle or the roving-key handler.
    fly.addEventListener('click', (e) => { e.stopPropagation(); });
    wrap.appendChild(field); wrap.appendChild(fly);
    return wrap;
  };

  // ── Style ▾ — fill mapper, pen, angle (hatch families), density, reset. ──
  const buildStyleBody = (fly, rebuild) => {
    const sc = sceneFlyCtx(); if (!sc) return;
    const C = (FLY().style) || {};
    const rs = (id) => sc.r.getSceneObjectResolvedStyle(sc.layerId, id)
      || { penId: null, mapper: 'none', params: {}, provenance: { scope: 'scene' } };
    const resolved = rs(sc.ids[0]);
    const params = resolved.params || {};
    const mapper = resolved.mapper || 'none';
    const write = (patch, opts) => sc.r.setSceneObjectStyle(sc.layerId, sc.ids, patch, opts);
    // U4b — the Fill Style law decides which Type entries and which Angle row
    // are live (a monoline law draws Contour as Hatch; a direction-free one
    // has no Angle). Read off the first selected object, like the rest of this row.
    const FSG = Vectura.SCENE_FILL_STYLES;
    const monoLaw = (() => {
      if (!FSG || !FSG.effectiveLaw) return '';
      const survivor = FSG.resolve(params.toneLaw);
      return FSG.effectiveLaw(survivor, FSG.displayParams ? FSG.displayParams(params.toneLaw, params) : params);
    })();
    const monoGate = (FSG && FSG.monoGate) ? FSG.monoGate(monoLaw) : { contourDead: false, angleDead: false };
    attachSelectArrowStep(selectElOf(flyMixedSelect(flyRow(fly, C.mapper.label), {
      options: (FSG && FSG.typeOptions) ? FSG.typeOptions(C.mappers, monoLaw) : C.mappers, value: mapper, ariaLabel: C.mapper.aria,
      mixed: sceneAgree(sc, (id) => (rs(id).mapper || 'none')).mixed,
      onChange: (v) => { write({ mapper: v, params: { ...params } }); rebuild(); },
    })));
    // ── Fill Style (U9) — the TONE LAW, directly beneath Type ───────────────
    // Type picks the KIND of fill; this picks HOW that kind is drawn. Grouped
    // by MARK CLASS (Vectura.SCENE_FILL_STYLES), not by the roster's tone-
    // mechanism families: crosshatched and single-direction textures are
    // separate perceptual clusters and must not share one flat list.
    //
    // Absent on wireframe/none — a tone law has no meaning with no fill to
    // modulate (the same ABSENT-not-inert rule the Density row follows).
    //
    // The write carries the FULL params bag: the cascade is whole-style-wins
    // (src/core/scene3d/style-cascade.js), so any key left out of the patch is
    // silently destroyed. `write` is setSceneObjectStyle → OBJECT scope, which
    // is the scope that actually reaches an object declaring its own style.
    const FS = Vectura.SCENE_FILL_STYLES;
    const FSC = C.fillStyle;
    if (FS && FSC && (C.fillMappers || []).indexOf(mapper) !== -1) {
      const law = FS.resolve(params.toneLaw);
      // U12 D1/D2 — the primary object's `primitive` (box/plane/solid have no
      // chart, so most laws are silent no-ops there; see
      // SCENE_FILL_STYLES.isReachableOn). Read through the child-aware bridge
      // so a scene-TREE object (a child object3d/booleanGroup3d layer) resolves
      // too, not only a monolith's inline `params.objects` entry.
      //
      // fs-e1 item 4 — this used to read ONLY sc.ids[0], with no agreement
      // check, unlike every sibling control in this row (which all use
      // sceneAgree). A box-first mixed selection then greyed out laws that
      // were live on a sphere elsewhere in the same selection. Guarded with
      // sceneAgree now: on disagreement this passes `null`, and
      // isReachableOn fails OPEN on an absent primitiveMode (the documented
      // mixed-selection convention above).
      const recordOf = (id) => ((typeof sc.r.getSceneObjectRecord === 'function')
        ? sc.r.getSceneObjectRecord(sc.layerId, id) : null);
      const primitiveAgree = sceneAgree(sc, (id) => { const rec = recordOf(id); return rec ? rec.primitive : null; });
      const primitiveMode = primitiveAgree.mixed ? null : primitiveAgree.value;
      // Only meaningful when primitiveMode === 'solid': the default (32-face)
      // solid ADDITIONALLY exceeds the faceted mono path's front-face budget,
      // so even the box/plane-reachable laws fall back there — see
      // SCENE_FILL_STYLES.isCapLimited.
      const solidTypeAgree = sceneAgree(sc, (id) => { const rec = recordOf(id); return (rec && rec.params) ? rec.params.solidType : null; });
      const solidType = solidTypeAgree.mixed ? null : solidTypeAgree.value;
      const fsHost = flyRow(fly, FSC.label);
      attachSelectArrowStep(selectElOf(flyMixedSelect(fsHost, {
        options: FS.groups(primitiveMode, solidType, mapper), value: law, ariaLabel: FSC.aria,
        mixed: sceneAgree(sc, (id) => FS.resolve((rs(id).params || {}).toneLaw)).mixed,
        onChange: (v) => { write({ params: { ...params, toneLaw: v } }); rebuild(); },
      })));
      const facetedNote = FS.facetedNote ? FS.facetedNote(primitiveMode, solidType, mapper) : '';
      if (facetedNote) flyNote(fly, facetedNote).classList.add('is-faceted');
      // One-line summary inline; the full description sits behind the (i)
      // below so the flyout is not a wall of text.
      const note = FS.note(law);
      const noteSummary = FS.summary ? FS.summary(law) : '';
      if (noteSummary) flyNote(fly, noteSummary);
      // fs-y1 Job 1 — the (i): mechanism/strengths/weaknesses, the SAME
      // per-law paragraphs the docked panel's popover holds (kept out of
      // this always-on note above, unlike the docked panel, only because
      // `note.text`/`facetedNote`/caveat here are an established contract
      // other tests already read as always-visible — see the shared
      // SCENE_FILL_STYLES.entry() this reads from).
      const entry = FS.entry(law) || {};
      flyLawInfo(fly, fsHost, [
        { text: noteSummary && note.text !== noteSummary ? note.text : '' },
        { text: monoGate.contourDead ? FSG.MONO_CONTOUR_NOTE : '', kind: 'faceted' },
        { text: entry.mechanism ? `How: ${entry.mechanism}` : '' },
        { text: entry.strengths ? `Strengths: ${entry.strengths}` : '' },
        { text: entry.weaknesses ? `Weaknesses: ${entry.weaknesses}` : '' },
      ], `About ${entry.label || FSC.label}`);
      // U5b (BLOCKING BEFORE MERGE, ruled 2026-09-06) — the caveat must
      // reflect the law the collapse sub-control(s) ACTUALLY select
      // (`effectiveLaw`, off the live `params` bag), not the resolved
      // survivor `law` `note`/`entry` above are keyed to — see the identical
      // fix + rationale on the docked panel's `fillStyleControls`
      // (scene3d-panel.js). The (i) popover above stays on the survivor.
      //
      // MERGE r2 item 7 — `effectiveLaw` MUST read the SEEDED bag, not the raw
      // one. A `.vectura` saved before the collapse carries a raw folded
      // `toneLaw` (e.g. `bundleDither`) and NO sibling collapse key, so the raw
      // bag makes every descriptor look default and `effectiveLaw` returns the
      // bare survivor — the folded law's measured caveat disappears, which the
      // standing ruling forbids. The docked panel already seeds first
      // (scene3d-panel.js `styleParamBag`); this surface computed its seeded
      // bag only afterwards, for the sub-control selects. Hoisted so the two
      // surfaces read the same bag, which is their stated contract.
      // W-10d-3 — seed the DISPLAY bag from ALIASES when `params.toneLaw` is
      // still a raw folded id (see src/config/context-bar.js's
      // `displayParams` comment). `params` itself stays the write source
      // below (`write({ params: { ...params, … } })`) — only the READ side
      // is seeded.
      const dispParams = FS.displayParams ? FS.displayParams(params.toneLaw, params) : params;
      const effectiveLaw = FS.effectiveLaw ? FS.effectiveLaw(law, dispParams) : law;
      const caveatNote = FS.note(effectiveLaw);
      if (caveatNote.caveat) {
        // U5 — an explanation of intended behaviour is `.is-info` (calm, muted);
        // only a genuine limitation keeps the red `.is-caveat` warning.
        const cEntry = FS.entry(effectiveLaw);
        flyNote(fly, caveatNote.caveat).classList.add(cEntry && cEntry.caveatKind === 'warning' ? 'is-caveat' : 'is-info');
      }

      // Fill-collapse U0 — one Select per collapse sub-control the CURRENT
      // (resolved) law declares (FS.styleParams(law), the SAME data the
      // docked panel's fillStyleControls reads — the two surfaces must not
      // drift, the stated contract of SCENE_FILL_STYLES). Empty in U0
      // (COLLAPSE === {}), so this loop runs zero times today — a provable
      // no-op. The write carries the FULL params bag, matching the Fill
      // Style row's own write above.
      // `dispParams` (W-10d-3's display seed) is computed above, with the
      // caveat that now shares it.
      // U5 — visible sub-controls (showWhen), reachability-gated options, and
      // snapping to a real combination (see SCENE_FILL_STYLES.subControls).
      const subControls = FS.subControls
        ? FS.subControls(law, dispParams, { reach: { primitiveMode, solidType, mapper } })
        : FS.styleParams(law).map((d) => ({
          descriptor: d, value: dispParams[d.key] != null ? dispParams[d.key] : d.default,
          options: d.options.map((opt) => ({ value: opt.value, label: opt.label, patch: { [d.key]: opt.value } })),
        }));
      subControls.forEach((sub) => {
        const d = sub.descriptor;
        const subHost = flyRow(fly, d.label);
        attachSelectArrowStep(selectElOf(flyMixedSelect(subHost, {
          options: sub.options.map((opt) => ({ value: opt.value, label: opt.label, disabled: !!opt.disabled })),
          value: sub.value,
          ariaLabel: d.label,
          mixed: sceneAgree(sc, (id) => {
            const q = rs(id).params || {};
            const p = FS.displayParams ? FS.displayParams(q.toneLaw, q) : q;
            return (p[d.key] !== undefined && p[d.key] !== null) ? p[d.key] : d.default;
          }).mixed,
          onChange: (v) => {
            const picked = sub.options.find((opt) => opt.value === v);
            write({ params: { ...params, ...(picked && picked.patch ? picked.patch : { [d.key]: v }) } });
            rebuild();
          },
        })));
      });
    }
    // ── Stroke Fill (sf-w4) — directly beneath Fill Style ───────────────────
    // A VARIABLE-WIDTH Fill Style no longer draws a fat pen: it builds the true
    // ribbon OUTLINE from its continuous width profile, strokes that outline
    // with the REAL pen, and fills the interior with a pen-width-pitched
    // continuous stroke. This row picks the pattern that fill uses. Pitch is
    // derived from the pen width, never chosen here — there is no density knob.
    //
    // `strokeFillStyle` is a LAYER param (CONTRACT C4 —
    // ALGO_DEFAULTS.scene3d.strokeFillStyle), NOT a style-cascade param, so it
    // is written straight onto the layer that OWNS it rather than through
    // setSceneObjectStyle: a scene-TREE object is its own object3d /
    // booleanGroup3d child layer and carries its own copy (identity contract:
    // child layer id === scene object id), while a monolith's inline object
    // reads the scene layer's. That is the same target the docked Style tab
    // writes, so the two surfaces edit one value rather than two.
    //
    // Only the 12 variable-width Fill Styles build a ribbon. On the 31
    // monowidth and the 6 three-pen styles the row renders DISABLED with the
    // reason in its tooltip — hiding it would shift every row beneath it the
    // instant the Fill Style changed.
    const SFS = Vectura.STROKE_FILL_STYLES;
    const SFC = C.strokeFill;
    if (SFS && SFC && FS && (C.fillMappers || []).indexOf(mapper) !== -1) {
      const disabledNote = SFS.disabledNote(FS.resolve(params.toneLaw));
      // The layer carrying the param for a selected object id. Falls back to
      // the scene layer for an inline monolith object and for the `ground`
      // pseudo-object (no child layer stands behind either).
      const ownerOf = (id) => {
        const a = getApp();
        const child = (a && a.engine && a.engine.getLayerById) ? a.engine.getLayerById(id) : null;
        return (child && SFS.appliesToLayer(child)) ? child : sc.layer;
      };
      const owners = () => {
        const seen = new Map();
        sc.ids.forEach((id) => { const L = ownerOf(id); if (L) seen.set(L.id, L); });
        return Array.from(seen.values());
      };
      const agree = sceneAgree(sc, (id) => {
        const L = ownerOf(id);
        return SFS.resolve(L && L.params ? L.params[SFS.PARAM] : undefined);
      });
      const sfHost = flyRow(fly, SFC.label);
      if (agree.mixed) sfHost.classList.add('ctxbar-fly-mixed');
      const sfComp = UI.Select(sfHost, {
        options: agree.mixed
          ? [{ value: mixedSentinel(), label: mixedLabel() }].concat(SFS.OPTIONS)
          : SFS.OPTIONS,
        value: agree.mixed ? mixedSentinel() : agree.value,
        ariaLabel: SFC.aria,
        disabled: Boolean(disabledNote),
        onChange: (v) => {
          if (v === mixedSentinel()) return;
          // A greyed row must not write even if something drives the <select>
          // directly: `disabled` stops a USER, it does not stop a programmatic
          // change event, and this is the last word before the layer mutates.
          if (disabledNote) return;
          const a = getApp();
          a?.pushHistory?.();
          owners().forEach((L) => {
            if (!L.params || typeof L.params !== 'object') L.params = {};
            L.params[SFS.PARAM] = v;
          });
          // The ribbon interior fill is display geometry — a new pattern has to
          // be BUILT before the repaint can show it. Regenerating the scene
          // layer recomposes every child, so one generate covers the selection.
          try { a?.engine?.generate?.(sc.layerId); } catch (_e) { /* guarded */ }
          a?.render?.();
        },
      });
      const sfRow = sfHost.parentNode;
      if (sfRow && sfRow.classList) {
        sfRow.classList.toggle('is-disabled', Boolean(disabledNote));
        if (disabledNote) sfRow.setAttribute('title', disabledNote);
        else sfRow.removeAttribute('title');
      }
      if (!disabledNote) attachSelectArrowStep(selectElOf(sfComp));
    }
    flyMixedSelect(flyRow(fly, C.pen.label), {
      options: scenePens(C.pen.inherit), value: resolved.penId || '', ariaLabel: C.pen.aria,
      mixed: sceneAgree(sc, (id) => (rs(id).penId || '')).mixed,
      onChange: (v) => write({ penId: v || null }),
    });
    if ((C.angleMappers || []).indexOf(mapper) !== -1 && UI.DialSlider) {
      const dv = Number.isFinite(params.fillAngle) ? params.fillAngle : 45;
      const angleDead = Boolean(monoGate.angleDead);
      const angleHost = flyRow(fly, C.angle.label);
      flyMixedDial(angleHost, {
        mixed: sceneAgree(sc, (id) => { const p = rs(id).params || {}; return Number.isFinite(p.fillAngle) ? p.fillAngle : 45; }).mixed,
        props: {
          value: dv, ariaLabel: C.angle.aria, defaultValue: 45, handOffset: 90,
          onChange: (v) => { if (!angleDead) write({ params: { ...params, fillAngle: norm360(v) } }, { gesture: true, preview: true }); },
          onCommit: (v) => { if (!angleDead) write({ params: { ...params, fillAngle: norm360(v) } }); },
        },
      });
      // U4b — a direction-free monoline law ignores Angle: grey the row, say why.
      if (angleDead) {
        const angleRow = angleHost.parentNode;
        if (angleRow && angleRow.classList) {
          angleRow.classList.add('is-disabled');
          angleRow.setAttribute('title', FSG.MONO_ANGLE_NOTE);
          angleHost.inert = true;
          flyLawInfo(fly, angleHost, [{ text: FSG.MONO_ANGLE_NOTE }], 'Why Angle has no effect');
        }
      }
    }
    if ((C.fillMappers || []).indexOf(mapper) !== -1) {
      const dv = Number.isFinite(params.fillDensity) ? params.fillDensity : 50;
      flyMixedSlider(flyRow(fly, C.density.label), {
        mixed: sceneAgree(sc, (id) => { const p = rs(id).params || {}; return Number.isFinite(p.fillDensity) ? p.fillDensity : 50; }).mixed,
        props: {
          // Max raised 200 → 220 (fs-m2 Job 3) → 500 (U3: the engine's own
          // clamp, matching the 3D panel's DENSITY_MAX).
          value: dv, min: 1, max: 500, step: 1, defaultValue: 50, ariaLabel: C.density.aria,
          onChange: (v) => write({ params: { ...params, fillDensity: v } }, { gesture: true, preview: true }),
          onCommit: (v) => write({ params: { ...params, fillDensity: v } }),
        },
      });
    }
    // ── Border sub-section (I6 — moved here from the Highlight flyout) →
    // obj.border.* (a per-object field, not style.params).
    flySubhead(fly, C.borderHead);
    const orec = (id) => sc.r.getSceneObjectRecord(sc.layerId, id) || {};
    const obj = orec(sc.ids[0]);
    const border = obj.border || {};
    const setObj = (path, value, opts) => sc.r.setSceneObjectField(sc.layerId, sc.ids, path, value, opts);
    flyMixedSeg(flyRow(fly, C.border.label), {
      options: C.onOff, value: border.enabled ? 'on' : 'off', ariaLabel: C.border.aria,
      mixed: sceneAgree(sc, (id) => ((orec(id).border || {}).enabled ? 'on' : 'off')).mixed,
      onChange: (v) => { setObj('border.enabled', v === 'on'); rebuild(); },
    });
    if (border.enabled) {
      flyMixedSlider(flyRow(fly, C.borderStrength.label), {
        mixed: sceneAgree(sc, (id) => { const b = orec(id).border || {}; return Number.isFinite(b.strength) ? b.strength : 1; }).mixed,
        props: {
          value: Number.isFinite(border.strength) ? border.strength : 1, min: 0.25, max: 4, step: 0.05,
          defaultValue: 1, ariaLabel: C.borderStrength.aria,
          onChange: (v) => setObj('border.strength', v, { gesture: true, preview: true }),
          onCommit: (v) => setObj('border.strength', v),
        },
      });
      // Offset shifts the border ring in/out of the silhouette (mm); negative
      // inward, positive outward. Sibling to Weight above — same write shape.
      flyMixedSlider(flyRow(fly, C.borderOffset.label), {
        mixed: sceneAgree(sc, (id) => { const b = orec(id).border || {}; return Number.isFinite(b.offset) ? b.offset : 0; }).mixed,
        props: {
          value: Number.isFinite(border.offset) ? border.offset : 0, min: -2, max: 2, step: 0.05,
          defaultValue: 0, ariaLabel: C.borderOffset.aria,
          onChange: (v) => setObj('border.offset', v, { gesture: true, preview: true }),
          onCommit: (v) => setObj('border.offset', v),
        },
      });
      flyMixedSelect(flyRow(fly, C.borderPen.label), {
        options: scenePens(C.borderPen.inherit), value: border.penId || '', ariaLabel: C.borderPen.aria,
        mixed: sceneAgree(sc, (id) => (orec(id).border || {}).penId || '').mixed,
        onChange: (v) => setObj('border.penId', v || null),
      });
    }

    if (resolved.provenance && resolved.provenance.scope === 'object') {
      const row = el('div', 'ctxbar-fly-row');
      const btn = makeBtn({ label: C.reset.label, tooltip: C.reset.tooltip, onClick: () => { write(null, { clear: true }); rebuild(); } });
      btn.classList.add('ctxbar-fly-reset');
      row.appendChild(btn); fly.appendChild(row);
    }
  };

  // ── Shadow ▾ — per-object cast + scene-wide shadow STYLING (fill angle /
  // line style / pen / density / layers).
  //
  // RC1 — the Angle dial here used to drive `lights.0.azimuth` (the SUN bearing),
  // so "shadow angle" MOVED the shadow instead of restyling it. Two problems:
  //   1. Semantics. Aiming the sun is a LIGHTING concern; this surface styles the
  //      ink drawn inside the shadow region. Angle now binds to the scene-wide
  //      `shadow.shadowAngle` bag — the hatch bearing shadows.js reads — so it
  //      rotates the fill lines and leaves the footprint exactly where it was.
  //   2. It was dead on a scene TREE. A tree empties `params.lights` (the lights
  //      live on sceneLight3d CHILD layers; collectSceneParams re-unions them at
  //      compose time), so `lights[0]` was `{}` — the dial showed the 135°
  //      fallback and every write landed on a phantom `params.lights[0]`.
  // `shadow.*` lives on the scene layer's own params for a monolith AND a tree
  // (collectSceneParams passes the bag straight through), so setSceneParam
  // reaches it on both. Sun steering lives on the light itself: the Sun child
  // layer's panel (azimuth/elevation), the on-canvas light gizmo, and the
  // shadow-drag re-aim.
  //
  // fs-q1 — same tree-vs-monolith split as the comment above: a scene TREE
  // empties `params.lights` (lights live on sceneLight3d CHILD layers), so the
  // live light list is `layer._sceneAssembled.lights` once the engine has
  // composed the scene (mirrors scene3d-panel.js's sceneObjects() pattern for
  // the same tree/monolith union). Falls back to `params.lights` pre-compose
  // or on a monolith, where the union is a pass-through.
  const sceneLightsForShadow = (layer) => {
    const assembled = layer && layer._sceneAssembled;
    if (assembled && Array.isArray(assembled.lights) && assembled.lights.length) return assembled.lights;
    return (layer && layer.params && Array.isArray(layer.params.lights)) ? layer.params.lights : [];
  };

  const buildShadowBody = (fly, rebuild) => {
    const sc = sceneFlyCtx(); if (!sc) return;
    const C = (FLY().shadow) || {};
    const obj = sc.r.getSceneObjectRecord(sc.layerId, sc.ids[0]) || {};
    const sp = (sc.layer.params) || {};
    const bag = sp.shadow || {};
    const setObj = (path, value, opts) => sc.r.setSceneObjectField(sc.layerId, sc.ids, path, value, opts);
    const setScene = (path, value, opts) => sc.r.setSceneParam(sc.layerId, path, value, opts);
    // On | Off only: the engine casts unless `enabled === false`, so stored
    // null / true both read On (config SCENE_CAST_SHADOW owns the mapping).
    const CAST = Vectura.SCENE_CAST_SHADOW || { fromStored: (v) => (v === false ? 'off' : 'on'), toStored: (v) => v !== 'off' };
    const castOf = (o) => CAST.fromStored(o.shadow ? o.shadow.enabled : undefined);
    const castVal = castOf(obj);
    // Cast is the only per-object control here; the sun/style/pen/density/layers
    // rows below are scene-wide (per-layer) so they never differ across a
    // same-layer multi-selection. It writes the object DEF (`shadow.enabled`),
    // so a ground-only selection — which has no object def, and which RECEIVES
    // shadows rather than casting them — omits the row rather than showing an
    // "Auto" segment that writes nothing. See sceneSelHasObjectDef.
    if (sceneSelHasObjectDef({ mode: 'object', objectIds: sc.ids })) {
      flySubhead(fly, C.objectHead);
      flyMixedSeg(flyRow(fly, C.cast.label), {
        options: C.castOptions, value: castVal, ariaLabel: C.cast.aria,
        mixed: sceneAgree(sc, (id) => castOf(sc.r.getSceneObjectRecord(sc.layerId, id) || {})).mixed,
        onChange: (v) => setObj('shadow.enabled', CAST.toStored(v)),
      });
      // Receive sits directly under Cast so the pair reads together. Auto shows
      // the state it resolves to from the scene default.
      const RECV = Vectura.SCENE_RECEIVE_SHADOW;
      if (RECV && C.receive) {
        const recvOf = (o) => RECV.fromStored(o.shadow ? o.shadow.receive : undefined);
        const recvHost = flyRow(fly, C.receive.label);
        flyMixedSeg(recvHost, {
          options: RECV.options(bag.shadowReceiveOnObjects === true), value: recvOf(obj), ariaLabel: C.receive.aria,
          mixed: sceneAgree(sc, (id) => recvOf(sc.r.getSceneObjectRecord(sc.layerId, id) || {})).mixed,
          onChange: (v) => setObj('shadow.receive', RECV.toStored(v)),
        });
        if (C.cast.note) flyLawInfo(fly, recvHost, [{ text: C.cast.note }], 'About Cast and Receive shadow');
      }
    }
    // Everything below is shared by every object in the scene.
    flySubhead(fly, C.sceneHead);
    // I26 — additive hatch vs inverse (thin the ground's own fill inside the
    // footprint). Scene-wide, like the style/pen/density rows below.
    if (C.mode) {
      UI.SegCtrl(flyRow(fly, C.mode.label), {
        options: C.modeOptions, value: bag.shadowMode === 'inverse' ? 'inverse' : 'additive',
        ariaLabel: C.mode.aria,
        onChange: (v) => setScene('shadow.shadowMode', v === 'inverse' ? 'inverse' : 'additive'),
      });
    }
    // fs-e3 — Fill Style (tone-law) on the shadow's flat hatch, directly
    // beneath Mode (mirrors Type → Fill Style in the Style flyout). Scene-wide
    // like every other row here (shadow.* lives on the LAYER, not the object),
    // so — unlike the Style flyout's per-object Fill Style row — there is no
    // per-object disagreement this can ever show: a plain UI.Select bound to
    // the layer's shadow bag, exactly like Mode/Style/Pen/Density/Layers below,
    // is the honest rendering, not a "Mixed" state that could never actually
    // fire (the same defect class this whole batch exists to remove).
    //
    // Only 6 of the 8 mark classes draw distinct geometry on a flat,
    // ground-projected footprint (Shadows.toneLawApplies) — flow and web are
    // filtered OUT of the offered list, never merely disabled, and SHADOW_NOTE
    // explains why. `FS.groups(null, null, null)` asks for the full roster
    // with no primitive/mapper reachability context (shadows have neither),
    // so nothing there gates anything; the only filter active is
    // toneLawApplies.
    // fs-q1 — the row above is completely inert once Shadows.shadowFillStyle
    // Applies says every shadow-casting light is on the zone-anatomy path
    // (Layers on, or any area light forcing it): toneLaw is read there but the
    // zone build never receives the mark class (diagnosed, deliberately out of
    // scope for this batch — see the comment above shadowFillStyleApplies in
    // shadows.js). HIDE the row then — not merely narrow it, which is all
    // toneLawApplies above already does — so this control never offers a
    // choice with no effect. The stored `shadow.shadowToneLaw` is untouched:
    // the row just stops rendering (and writing), so switching Layers back off
    // restores whatever law was last picked.
    if (C.toneLaw) {
      const FS = Vectura.SCENE_FILL_STYLES;
      const Shadows = Vectura.Scene3D && Vectura.Scene3D.Shadows;
      const isLive = !Shadows || typeof Shadows.shadowFillStyleApplies !== 'function'
        || Shadows.shadowFillStyleApplies(bag, sceneLightsForShadow(sc.layer));
      if (FS && Shadows && typeof Shadows.toneLawApplies === 'function' && isLive) {
        const law = FS.resolve(bag.shadowToneLaw);
        const groups = FS.groups(null, null, null)
          .map((g) => ({ group: g.group, options: g.options.filter((opt) => Shadows.toneLawApplies(opt.value)) }))
          .filter((g) => g.options.length);
        const toneLawHost = flyRow(fly, C.toneLaw.label);
        UI.Select(toneLawHost, {
          options: groups, value: law, ariaLabel: C.toneLaw.aria,
          onChange: (v) => setScene('shadow.shadowToneLaw', v),
        });
        // U5 (decision 1) — see the docked panel: sub-controls reach the shadow
        // textures the folds had hidden; the stored value is one internal law id.
        (FS.shadowSubControls ? FS.shadowSubControls(bag.shadowToneLaw, Shadows) : []).forEach((sub) => {
          UI.Select(flyRow(fly, sub.descriptor.label), {
            options: sub.options.map((opt) => ({ value: opt.value, label: opt.label })),
            value: sub.value,
            ariaLabel: `Shadow ${sub.descriptor.label}`,
            onChange: (v) => {
              const picked = sub.options.find((opt) => opt.value === v);
              if (picked) setScene('shadow.shadowToneLaw', picked.law);
            },
          });
        });
        // fs-y1 Job 1 — "for all fill styles": the shadow tone-law picker is
        // a Fill Style control too.
        //
        // U9b / W-10d-3b — the ctxbar flyout twin of the docked panel's fix
        // (scene3d-panel.js `renderShadowControls`): the (i) popover reads
        // the id `FS.shadowDisplayLaw` resolves off the RAW stored value, not
        // the bare survivor `law` the select itself is bound to, so a raw
        // folded id with its own distinguishable shadows.js recipe shows its
        // OWN entry here too, not the survivor's.
        const shadowInfoLaw = FS.shadowDisplayLaw ? FS.shadowDisplayLaw(bag.shadowToneLaw, law) : law;
        const shadowEntry = FS.entry(shadowInfoLaw) || {};
        flyLawInfo(fly, toneLawHost, [
          { text: shadowEntry.mechanism ? `How: ${shadowEntry.mechanism}` : '' },
          { text: shadowEntry.strengths ? `Strengths: ${shadowEntry.strengths}` : '' },
          { text: shadowEntry.weaknesses ? `Weaknesses: ${shadowEntry.weaknesses}` : '' },
        ], `About ${shadowEntry.label || C.toneLaw.label}`);
        // U5b-4 — the ctxbar flyout twin of the docked panel's caveat
        // paragraph fix (scene3d-panel.js `renderShadowControls`), mirroring
        // the Style flyout's own `effectiveLaw`/`caveatNote`/`flyNote(...)
        // .classList.add('is-caveat')` pattern above exactly. Before this, a
        // caveat-bearing shadow law's warning was reachable only inside the
        // (i) popover's "Weaknesses:" text (U7-2's live-verification finding,
        // LEDGER row 11a) — no standalone paragraph existed on this surface
        // either. The shadow bag has NO sub-control (U9's reviewer forbids
        // giving it one), so `FS.effectiveLaw(shadowInfoLaw, {})` is a
        // provable no-op today — this reads `shadowInfoLaw` (already
        // resolved above for the (i) popover) through the SAME mechanism the
        // Style flyout uses. A caveat paragraph, not a param seed: nothing is
        // written to `bag`/`shadow`.
        const shadowEffectiveLaw = FS.effectiveLaw ? FS.effectiveLaw(shadowInfoLaw, {}) : shadowInfoLaw;
        const shadowCaveatNote = FS.note(shadowEffectiveLaw);
        if (shadowCaveatNote.caveat) {
          const sEntry = FS.entry(shadowEffectiveLaw);
          flyNote(fly, shadowCaveatNote.caveat).classList.add(sEntry && sEntry.caveatKind === 'warning' ? 'is-caveat' : 'is-info');
        }
        if (C.toneLawNote) flyNote(fly, C.toneLawNote);
      } else if (FS && Shadows && !isLive && C.toneLawInertNote) {
        flyNote(fly, C.toneLawInertNote);
      }
    }
    // Unit D — shadows falling on OTHER objects' own surfaces. Scene-wide,
    // like every other row here (shadow.* lives on the LAYER). Off by
    // default; the (i) note carries the render-cost warning, same click-
    // driven copy pattern as the Fill Style (i) above.
    if (C.receiveOnObjects) {
      const recvHost = flyRow(fly, C.receiveOnObjects.label);
      UI.SegCtrl(recvHost, {
        options: C.onOff || [{ value: 'off', label: 'Off' }, { value: 'on', label: 'On' }],
        value: bag.shadowReceiveOnObjects === true ? 'on' : 'off',
        ariaLabel: C.receiveOnObjects.aria,
        onChange: (v) => setScene('shadow.shadowReceiveOnObjects', v === 'on'),
      });
      if (C.receiveOnObjectsNote) {
        flyLawInfo(fly, recvHost, [{ text: C.receiveOnObjectsNote }], `About ${C.receiveOnObjects.label}`);
      }
    }
    // Follow light — shadows.js derives the hatch bearing from the light travel
    // direction when this is on, so the manual Angle below is INERT then and is
    // replaced by a note rather than shown as a dial that does nothing.
    const follows = bag.shadowAngleFollowsLight === true;
    // The shadow config block carries no on/off pair of its own (style/xray do),
    // so fall back to the local literal rather than reach across namespaces.
    const FOL = C.follow || {};
    UI.SegCtrl(flyRow(fly, FOL.label || 'Follow light'), {
      options: C.onOff || [{ value: 'off', label: 'Off' }, { value: 'on', label: 'On' }],
      value: follows ? 'on' : 'off',
      ariaLabel: FOL.aria,
      onChange: (v) => { setScene('shadow.shadowAngleFollowsLight', v === 'on'); rebuild(); },
    });
    if (follows) {
      flyNote(fly, FOL.derivedNote);
    } else if (UI.DialSlider) {
      // Label, aria AND note all come from config — its strings were corrected
      // to describe the fill bearing, so there is nothing left to override here.
      const ang = Number.isFinite(bag.shadowAngle) ? bag.shadowAngle : 45;
      flyDial(flyRow(fly, C.angle.label, C.angle.note), {
        value: ang, ariaLabel: C.angle.aria, defaultValue: 45,
        onChange: (v) => setScene('shadow.shadowAngle', norm360(v), { gesture: true, preview: true }),
        onCommit: (v) => setScene('shadow.shadowAngle', norm360(v)),
      });
    }
    UI.Select(flyRow(fly, C.style.label), {
      options: C.styleOptions, value: (typeof bag.shadowLineType === 'string' ? bag.shadowLineType : 'solid'),
      ariaLabel: C.style.aria, onChange: (v) => setScene('shadow.shadowLineType', v),
    });
    UI.Select(flyRow(fly, C.pen.label), {
      options: scenePens(C.pen.inherit), value: bag.shadowPenId || '', ariaLabel: C.pen.aria,
      onChange: (v) => setScene('shadow.shadowPenId', v || null),
    });
    UI.Slider(flyRow(fly, C.density.label), {
      value: Number.isFinite(bag.shadowDensity) ? bag.shadowDensity : 50, min: 1, max: 100, step: 1,
      defaultValue: 50, ariaLabel: C.density.aria,
      onChange: (v) => setScene('shadow.shadowDensity', v, { gesture: true, preview: true }),
      onCommit: (v) => setScene('shadow.shadowDensity', v),
    });
    const layVal = bag.shadowLayers ? String(clampNum(Math.round(bag.shadowLayerCount || 3), 2, 4)) : 'off';
    UI.SegCtrl(flyRow(fly, C.layers.label), {
      options: C.layerOptions, value: layVal, ariaLabel: C.layers.aria,
      onChange: (v) => {
        // fs-q1 — this toggle now ALSO decides whether the Fill Style row
        // above is live or hidden (shadowFillStyleApplies), so it needs the
        // same live rebuild() the Follow-light toggle already uses to swap
        // its Angle dial for a note — without it the row would only catch up
        // the next time the flyout is closed and reopened.
        if (v === 'off') { setScene('shadow.shadowLayers', false); rebuild(); return; }
        // Two writes bundled into ONE undo via the gesture flag (begin, commit).
        setScene('shadow.shadowLayers', true, { gesture: true });
        setScene('shadow.shadowLayerCount', parseInt(v, 10));
        rebuild();
      },
    });
  };

  // ── Highlight ▾ — treatment + strength/pen. (Border moved to Style, I6.) ──
  const buildHighlightBody = (fly, rebuild) => {
    const sc = sceneFlyCtx(); if (!sc) return;
    const C = (FLY().highlight) || {};
    const rs = (id) => sc.r.getSceneObjectResolvedStyle(sc.layerId, id) || { params: {} };
    const resolved = rs(sc.ids[0]);
    const params = resolved.params || {};
    const write = (patch, opts) => sc.r.setSceneObjectStyle(sc.layerId, sc.ids, patch, opts);
    // Shared with the 3D panel (src/config/context-bar.js SCENE_HIGHLIGHT):
    // one option list, one "is this treatment inert?" rule. resolve() also folds
    // any None spelling onto the single option the select actually offers.
    const SH = Vectura.SCENE_HIGHLIGHT;
    const treatOf = (id) => SH.resolve((rs(id).params || {}).highlightTreatment);
    const treatment = treatOf(sc.ids[0]);
    flyMixedSelect(flyRow(fly, C.treatment.label), {
      options: C.treatments, value: treatment, ariaLabel: C.treatment.aria,
      mixed: sceneAgree(sc, treatOf).mixed,
      onChange: (v) => { write({ params: { ...params, highlightTreatment: v } }); rebuild(); },
    });
    // U5 (NEW-2): Restyle line carries a line type; (NEW-3): Thin carries a granularity.
    if (treatment === 'restyle') {
      flyMixedSelect(flyRow(fly, C.line.label), {
        options: SH.LINE_TYPES, value: SH.lineTypeOf(params), ariaLabel: C.line.aria,
        mixed: sceneAgree(sc, (id) => SH.lineTypeOf(rs(id).params || {})).mixed,
        onChange: (v) => write({ params: { ...params, highlightTreatment: 'restyle', highlightLineType: v } }),
      });
    }
    if (treatment === 'thin') {
      flyMixedSelect(flyRow(fly, C.thinBy.label), {
        options: SH.THIN_BY, value: SH.thinByOf(params), ariaLabel: C.thinBy.aria,
        mixed: sceneAgree(sc, (id) => SH.thinByOf(rs(id).params || {})).mixed,
        onChange: (v) => write({ params: { ...params, highlightTreatment: 'thin', highlightThinBy: v } }),
      });
    }
    if (treatment === 'altFill') {
      // I7 — pick which mapper renders the alternate fill in the highlight
      // region (consumed by scene3d.js highlight altFill path). Shown only for
      // the altFill treatment, like burst's controls are burst-only.
      // U5 (R3-6): the stored hatch / crosshatch read as Lines with Layers 1 / 2.
      const altOf = (p) => ((p.altFillMapper === 'hatch' || p.altFillMapper === 'crosshatch') ? 'lines'
        : (C.altFillMappers.some((o) => o.value === p.altFillMapper) ? p.altFillMapper : 'stipple'));
      const layersOf = (p) => (p.altFillLayers === 2 || p.altFillMapper === 'crosshatch' ? 2 : 1);
      const altMapper = altOf(params);
      flyMixedSelect(flyRow(fly, C.altFill.label), {
        options: C.altFillMappers, value: altMapper, ariaLabel: C.altFill.aria,
        mixed: sceneAgree(sc, (id) => altOf(rs(id).params || {})).mixed,
        onChange: (v) => write({ params: { ...params, altFillMapper: v, ...(v === 'lines' ? { altFillLayers: layersOf(params) } : {}) } }),
      });
      if (altMapper === 'lines') {
        flyMixedSeg(flyRow(fly, C.altFillLayers.label), {
          options: C.altFillLayers.options, value: layersOf(params), ariaLabel: C.altFillLayers.aria,
          mixed: sceneAgree(sc, (id) => layersOf(rs(id).params || {})).mixed,
          onChange: (v) => write({ params: { ...params, altFillMapper: 'lines', altFillLayers: v === 2 ? 2 : 1 } }),
        });
      }
    }
    // Strength + Pen configure highlight ink. Under "None" (and "Blank") there
    // is no highlight ink to configure, so the rows are REMOVED, not disabled.
    if (SH.hasDetailControls(treatment)) {
      flyMixedSlider(flyRow(fly, C.strength.label), {
        mixed: sceneAgree(sc, (id) => { const p = rs(id).params || {}; return Number.isFinite(p.highlightDensity) ? p.highlightDensity : 25; }).mixed,
        props: {
          value: Number.isFinite(params.highlightDensity) ? params.highlightDensity : 25, min: 1, max: 100, step: 1,
          defaultValue: 25, ariaLabel: C.strength.aria,
          onChange: (v) => write({ params: { ...params, highlightDensity: v } }, { gesture: true, preview: true }),
          onCommit: (v) => write({ params: { ...params, highlightDensity: v } }),
        },
      });
      flyMixedSelect(flyRow(fly, C.pen.label), {
        options: scenePens(C.pen.inherit), value: params.highlightPenId || '', ariaLabel: C.pen.aria,
        mixed: sceneAgree(sc, (id) => (rs(id).params || {}).highlightPenId || '').mixed,
        onChange: (v) => write({ params: { ...params, highlightPenId: v || null } }),
      });
    }
  };

  // ── X-ray ▾ — visibility on/off + back-face fill controls. ───────────────
  const buildXrayBody = (fly, rebuild) => {
    const sc = sceneFlyCtx(); if (!sc) return;
    const C = (FLY().xray) || {};
    const orec = (id) => sc.r.getSceneObjectRecord(sc.layerId, id) || {};
    const rs = (id) => sc.r.getSceneObjectResolvedStyle(sc.layerId, id) || { params: {} };
    const obj = orec(sc.ids[0]);
    const xrayOn = obj.visibility === 'xray';
    const resolved = rs(sc.ids[0]);
    const params = resolved.params || {};
    const write = (patch) => sc.r.setSceneObjectStyle(sc.layerId, sc.ids, patch);
    const setObj = (path, value) => sc.r.setSceneObjectField(sc.layerId, sc.ids, path, value);
    flyMixedSeg(flyRow(fly, C.mode.label), {
      options: C.modeOptions, value: xrayOn ? 'xray' : 'solid', ariaLabel: C.mode.aria,
      mixed: sceneAgree(sc, (id) => (orec(id).visibility === 'xray' ? 'xray' : 'solid')).mixed,
      onChange: (v) => { setObj('visibility', v); rebuild(); },
    });
    if (!xrayOn) { flyNote(fly, C.disabledHint); return; }
    // Back-face ink is FILL ink. scene3d.js emits the far-surface family only
    // for a SURFACE-FILL mapper (SURFACE_FILL = hatch / crosshatch / contour /
    // spiral / stipple) on BOTH the faceted and the curved path — the faceted
    // block bails on `!SURFACE_FILL.has(style.mapper)` and the curved block only
    // tags `line.back` inside SurfaceFill. Under None / Wireframe / Contour
    // slice there is no surface to see through, and x-ray output is byte-
    // identical to solid (measured on box + capsule).
    //
    // That is what Jay hit (2026-08-16): a WIREFRAME capsule with X-ray on,
    // Back faces On, density 0.40, Dashed, Object pen — five controls set, no
    // back-face ink possible. The four rows are removed and the reason is
    // stated, exactly as Shadow ▸ Angle is replaced by a note under Follow
    // light. The Solid | X-ray segment above stays: `visibility` is a real
    // persisted object field that takes effect the moment a fill is chosen.
    const fillMappers = (FLY().style && FLY().style.fillMappers) || [];
    const isFill = (m) => fillMappers.indexOf(m) !== -1;
    // Multi-select: keep the rows if ANY selected object can render back faces —
    // the write reaches all of them and unifies on rebuild.
    if (!sc.ids.some((id) => isFill(rs(id).mapper))) { flyNote(fly, C.needsFillHint); return; }
    flyMixedSeg(flyRow(fly, C.backFaces.label), {
      options: C.onOff, value: params.xrayBackFaces !== false ? 'on' : 'off', ariaLabel: C.backFaces.aria,
      mixed: sceneAgree(sc, (id) => ((rs(id).params || {}).xrayBackFaces !== false ? 'on' : 'off')).mixed,
      onChange: (v) => write({ params: { ...params, xrayBackFaces: v === 'on' } }),
    });
    flyMixedSlider(flyRow(fly, C.backDensity.label), {
      mixed: sceneAgree(sc, (id) => { const p = rs(id).params || {}; return Number.isFinite(p.xrayBackDensity) ? p.xrayBackDensity : 0.4; }).mixed,
      props: {
        value: Number.isFinite(params.xrayBackDensity) ? params.xrayBackDensity : 0.4, min: 0.2, max: 1, step: 0.05,
        defaultValue: 0.4, ariaLabel: C.backDensity.aria,
        onChange: (v) => sc.r.setSceneObjectStyle(sc.layerId, sc.ids, { params: { ...params, xrayBackDensity: v } }, { gesture: true, preview: true }),
        onCommit: (v) => sc.r.setSceneObjectStyle(sc.layerId, sc.ids, { params: { ...params, xrayBackDensity: v } }),
      },
    });
    // A stored 'solid' always drew dashed (an occluded line is stamped [3,2]); show it so.
    const backLineOf = (p) => ((p.xrayBackLineType === 'dotted' || p.xrayBackLineType === 'dashdot') ? p.xrayBackLineType : 'dashed');
    flyMixedSelect(flyRow(fly, C.backLine.label), {
      options: C.lineOptions, value: backLineOf(params),
      ariaLabel: C.backLine.aria,
      mixed: sceneAgree(sc, (id) => backLineOf(rs(id).params || {})).mixed,
      onChange: (v) => write({ params: { ...params, xrayBackLineType: v } }),
    });
    flyMixedSelect(flyRow(fly, C.pen.label), {
      options: scenePens(C.pen.inherit), value: params.xrayBackPenId || '', ariaLabel: C.pen.aria,
      mixed: sceneAgree(sc, (id) => (rs(id).params || {}).xrayBackPenId || '').mixed,
      onChange: (v) => write({ params: { ...params, xrayBackPenId: v || null } }),
    });
  };

  const appendSceneFlyouts = (ctx) => {
    // Feature-detect the renderer bridges + StyleCascade; omit the pills (rather
    // than render dead knobs) if the scene style stack isn't present.
    const r = ctx.renderer;
    const SC = Vectura.Scene3D && Vectura.Scene3D.StyleCascade;
    if (!r || !SC || typeof r.setSceneObjectStyle !== 'function') return;
    const b = B(); const ic = IC();
    // fs-s1/fs-u1 — Style/Shadow/Highlight/X-ray go icon-only (an `iconHtml`
    // collapses the visible label but keeps the name as an explicit
    // aria-label).
    const pill = (key, builder, extraClass, iconHtml) => {
      const meta = b[key] || {};
      const visibleLabel = iconHtml ? '' : (meta.label || '');
      els.content.appendChild(makeSceneFlyout(visibleLabel, meta.tooltip || '', extraClass, builder, iconHtml, meta.label || ''));
    };
    pill('sceneStyle', buildStyleBody, 'ctxbar-scene-style', ic.sceneStyle);
    pill('sceneShadow', buildShadowBody, 'ctxbar-scene-shadow', ic.sceneShadow);
    pill('sceneHighlight', buildHighlightBody, 'ctxbar-scene-highlight', ic.sceneHighlight);
    // X-ray writes the object DEF (`visibility`), which the ground quad does not
    // have — the pill is absent on a ground-only selection instead of opening a
    // flyout whose Solid | X-ray segment writes nothing. Style / Shadow /
    // Highlight above write the STYLE TABLE, which the ground does have, so they
    // stay. See sceneSelHasObjectDef.
    if (sceneSelHasObjectDef(sceneSel(ctx))) pill('sceneXray', buildXrayBody, 'ctxbar-scene-xray', ic.sceneXray);
  };

  const renderFill = (ctx) => {
    const Chips = UI.PaintBucketScopeChips;
    if (Chips && typeof Chips.render === 'function') Chips.render(els.content, ctx);
  };

  // TUX-030: pen draft chips. They call the same renderer methods as Enter / Backspace / Escape.
  const renderPenDraft = (ctx) => {
    const r = ctx.renderer;
    const n = () => ((r && r.penDraft && r.penDraft.anchors) || []).length;
    const chip = (action, label, tooltip, fn) => {
      const btn = makeBtn({ label, tooltip, extraClass: 'ctxbar-pen-chip', onClick: fn });
      btn.setAttribute('data-action', action);
      return btn;
    };
    const done = chip('pen-done', 'Done', 'Finish the path', () => {
      if (n() < 2) return; // commitPenPath would silently discard a one-anchor draft
      r.commitPenPath();
      refresh();
    });
    const sync = () => {
      const off = n() < 2;
      if (off) done.setAttribute('aria-disabled', 'true'); else done.removeAttribute('aria-disabled');
      done.classList.toggle('is-disabled', off);
    };
    sync();
    state.penSync = sync;
    els.content.appendChild(done);
    els.content.appendChild(chip('pen-remove-last', 'Remove Last Anchor', 'Remove the last anchor', () => {
      r.undoPenPoint();
      refresh();
    }));
    els.content.appendChild(chip('pen-cancel', 'Cancel', 'Discard the path', () => {
      r.cancelPenPath();
      refresh();
    }));
  };

  const renderContext = (ctx) => {
    if (!els.content) return;
    els.content.textContent = '';
    // TUX-022: the fill chips stay visible on phones (the generic phone rule hides the bar).
    if (els.bar) els.bar.classList.toggle('ctxbar--fill', ctx.kind === 'fill');
    state.penSync = null;
    if (els.bar) els.bar.classList.toggle('ctxbar--pen-draft', ctx.kind === 'pen-draft');
    // TUX-031: a drawn shape keeps its Shape Properties button on phones (the generic phone rule hides the bar).
    if (els.bar) els.bar.classList.toggle('ctxbar--shape', ctx.kind === 'single-shape');
    switch (ctx.kind) {
      case 'pen-draft': renderPenDraft(ctx); break;
      case 'idle': renderIdle(); break;
      case 'single-text': renderText(ctx); break;
      case 'group': renderGroup(ctx); break;
      case 'single-algo': renderAlgo(ctx); break;
      case 'single-shape':
      case 'single-path': renderSingle(ctx); break;
      case 'multi': renderMulti(ctx); break;
      case 'direct': renderDirect(ctx); break;
      case 'fill': renderFill(ctx); break;
      case 'scene-object': renderSceneObject(ctx); break;
      case 'scene-face':
      case 'scene-edge': renderSceneComponent(ctx); break;
      default: renderIdle();
    }
    updateRoving();
  };

  // ── verb wiring (all existing Vectura verbs — the bar is a surface) ────
  const setTool = (tool) => {
    const a = getApp();
    if (a && a.ui && typeof a.ui.setActiveTool === 'function') a.ui.setActiveTool(tool);
    else getRenderer()?.setTool?.(tool);
  };
  const activateDraw = () => {
    const a = getApp();
    if (a && a.ui && typeof a.ui.setActiveTool === 'function') {
      a.ui.setActiveTool('pen');
      a.ui.setPenMode?.('draw');
    } else { getRenderer()?.setTool?.('pen'); }
  };
  const openDocumentSetup = () => {
    // The real File ▸ Document Setup trigger is #btn-settings (its onclick →
    // toggleSettingsPanel()). Selector is config-owned.
    const sel = cfg().documentSetupTrigger || '#btn-settings';
    G.document.querySelector(sel)?.click?.();
  };
  const doGroup = () => { getApp()?.ui?.groupSelection?.(); };
  const doUngroup = () => { getApp()?.ui?.ungroupSelection?.(); };
  const doIsolate = (group) => {
    const a = getApp();
    const renderer = getRenderer();
    if (!renderer || !group) return;
    // enterGroupEditMode expects a child whose parent is the group; drill into
    // the group's first selectable child (mirrors the double-click path).
    const kids = a && a.engine && a.engine.getLayerChildren ? a.engine.getLayerChildren(group.id) : [];
    const child = (kids || []).find((l) => l && l.visible !== false && !renderer.isLayerLocked?.(l.id));
    if (child) renderer.enterGroupEditMode?.(child);
  };
  const layerLocked = (layer) => {
    if (!layer) return false;
    const renderer = getRenderer();
    return Boolean(renderer && renderer.isLayerLocked && renderer.isLayerLocked(layer.id));
  };
  const toggleLock = (ids) => {
    const a = getApp();
    const ui = a && a.ui;
    if (!ui || !ui.layerLockedIds) return;
    const anyUnlocked = ids.some((id) => !ui.layerLockedIds.has(id));
    ids.forEach((id) => { anyUnlocked ? ui.layerLockedIds.add(id) : ui.layerLockedIds.delete(id); });
    ui.renderLayers?.();
    getApp()?.render?.();
    restoreState();
  };
  const maskCapable = () => false; // masking lanes unbuilt → slot absent (TB-4).
  const doMakeMask = () => { /* reserved for masking-doc CTB-2 */ };

  const doSmooth = () => {
    const ops = Vectura.PathEditOps;
    const ctx = getContext();
    if (!ops || typeof ops.smoothSelection !== 'function') return;
    // PTH-3 smoothSelection no-ops at strength 0 and owns its own push-before-
    // change history, so pass a config-driven default strength (mirrors the
    // CTX-1 context menu) and let the op push history exactly once.
    const cm = Vectura.CONTEXT_MENU;
    const strength = (cm && Number.isFinite(cm.smoothStrength)) ? cm.smoothStrength : 0.5;
    ops.smoothSelection(ctx.layerIds, strength, { app: getApp() });
    getApp()?.render?.();
  };
  const doOutlineText = (layer) => {
    const ops = Vectura.TextOutlineOps;
    if (!ops || typeof ops.outlineText !== 'function' || !layer) return;
    const res = ops.outlineText(layer.id, { app: getApp() });
    // On success the selection becomes the produced group → the ticker flips
    // the bar to the group state automatically.
    if (res) restoreState();
  };

  // Anchor eligibility + ops — gated on the ACTUAL anchor selection (the
  // renderer exposes selection refs {layerId, pathIndex, anchorIndex}) and
  // narrowed by the PathEditOps predicates. The buttons stay visible but
  // disabled until the selection satisfies each verb's rule.
  const selectedAnchorRefs = () => {
    const renderer = getRenderer();
    return (renderer && typeof renderer.getSelectedAnchorRefs === 'function')
      ? renderer.getSelectedAnchorRefs() : [];
  };
  const anchorEligibility = () => {
    const ops = Vectura.PathEditOps;
    const renderer = getRenderer();
    const refs = selectedAnchorRefs();
    const app = getApp();
    const hasPath = !!(renderer && renderer.directSelection);
    const hasSel = refs.length > 0;
    const okJoin = hasSel && ops && ops.canJoin ? safe(() => ops.canJoin(refs, { app }))?.ok === true : false;
    const okCut = hasSel && ops && ops.canCut ? safe(() => ops.canCut(refs, { app }))?.ok === true : false;
    const okConvert = hasSel && ops && ops.canConvert ? safe(() => ops.canConvert(refs, { app }))?.ok === true : false;
    // Convert-to-Corner / Convert-to-Smooth act as a TOGGLE: for a uniform
    // selection only the opposite of the current anchor type is actionable
    // (converting a corner to a corner is a no-op). A MIXED selection (both
    // corner and smooth anchors) enables BOTH so you can unify them.
    const types = (renderer && typeof renderer.getSelectedAnchorTypes === 'function')
      ? renderer.getSelectedAnchorTypes() : { hasCorner: false, hasSmooth: false };
    return {
      anchorAdd: hasPath,       // a path is open for editing → can enter add mode
      anchorDelete: hasSel,     // remove the selected anchor(s)
      anchorConnect: okJoin,    // exactly two open endpoints
      anchorCut: okCut,         // a cuttable (interior/closed) anchor
      anchorCorner: okConvert && types.hasSmooth, // something non-corner to cornerize
      anchorSmooth: okConvert && types.hasCorner, // something non-smooth to smoothen
    };
  };
  const safe = (fn) => { try { return fn(); } catch (_) { return false; } };
  const enterAddAnchorMode = () => {
    // "Add anchor point" is a click tool: switch to the
    // pen in add-anchor mode so the next canvas click inserts an anchor.
    const r = getRenderer();
    setTool('pen');
    r?.setPenMode?.('add');
  };
  const anchorOp = (which) => {
    const ops = Vectura.PathEditOps;
    if (!ops) return;
    if (which === 'add') { enterAddAnchorMode(); return; }
    const refs = selectedAnchorRefs();
    if (!refs.length) return;
    const app = getApp();
    // delete / cut / connect change the anchor COUNT/ORDER, so the renderer's
    // selectedIndices would point at shifted anchors afterward. Clear the stale
    // anchor selection for those (convert-corner/smooth keep the count).
    const structural = which === 'delete' || which === 'cut' || which === 'connect';
    try {
      if (which === 'connect' && ops.joinEndpoints) ops.joinEndpoints(refs, { app });
      else if (which === 'delete' && ops.deleteAnchors) ops.deleteAnchors(refs, { app });
      else if (which === 'cut' && ops.cutAtAnchors) ops.cutAtAnchors(refs, { app });
      else if (which === 'corner' && ops.convertAnchorsToCorner) ops.convertAnchorsToCorner(refs, { app });
      else if (which === 'smooth' && ops.convertAnchorsToSmooth) ops.convertAnchorsToSmooth(refs, { app });
      // Each PathEditOps verb owns its own single push-before-change history
      // (see path-edit-ops.js header) — the bar must NOT pre-push here.
    } catch (_) { /* op guarded */ }
    if (structural) {
      const renderer = getRenderer();
      const clear = (sel) => { if (sel && sel.selectedIndices && sel.selectedIndices.clear) sel.selectedIndices.clear(); };
      if (renderer) {
        clear(renderer.directSelection);
        (renderer.directAuxSelections || []).forEach(clear);
      }
    }
    getApp()?.render?.();
    restoreState();
  };

  // ── TB-5: Align flyout (reuses the docked panel's align buttons) ───────
  const makeAlignButton = () => {
    const b = B(); const ic = IC();
    const wrap = el('div', 'ctxbar-align-wrap');
    const btn = makeBtn({ icon: ic.align, tooltip: (b.align && b.align.tooltip), onClick: null });
    // manual toggle (makeBtn skips onClick when null)
    let open = false;
    const fly = el('div', 'ctxbar-align-flyout', { role: 'menu', 'aria-hidden': 'true' });
    const ac = cfg().align || {};
    (ac.groups || []).forEach((grp) => {
      const gEl = el('div', 'ctxbar-align-group');
      const lbl = el('div', 'ctxbar-align-group-label'); lbl.textContent = grp.label; gEl.appendChild(lbl);
      const row = el('div', 'ctxbar-align-row');
      (grp.actions || []).forEach((a) => {
        const ab = makeBtn({
          icon: ic[a.icon], tooltip: a.tooltip,
          onClick: () => { closeFly(); runAlign(a.op); },
        });
        ab.classList.add('ctxbar-align-btn');
        row.appendChild(ab);
      });
      gEl.appendChild(row);
      fly.appendChild(gEl);
    });
    const openFly = () => { open = true; fly.classList.add('is-open'); fly.setAttribute('aria-hidden', 'false'); btn.setAttribute('aria-expanded', 'true'); state.closeFlyout = closeFly; noteFlyoutOpened(fly); };
    const closeFly = () => { open = false; fly.classList.remove('is-open'); fly.setAttribute('aria-hidden', 'true'); btn.setAttribute('aria-expanded', 'false'); if (state.closeFlyout === closeFly) state.closeFlyout = null; noteFlyoutClosed(fly); };
    btn.setAttribute('aria-haspopup', 'menu');
    btn.setAttribute('aria-expanded', 'false');
    btn.addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); open ? closeFly() : openFly(); });
    wrap.appendChild(btn);
    wrap.appendChild(fly);
    return wrap;
  };
  const runAlign = (op) => {
    // Dispatch a click on the docked multi-selection panel's matching button so
    // the geometry path is byte-identical (TB-5 acceptance).
    const btn = G.document.querySelector(`.align-btn[data-align-op="${op}"]`);
    if (btn) { btn.click(); return; }
    // Fallback: drive AlignOps directly if the docked panel isn't mounted.
    const AO = Vectura.AlignOps;
    const a = getApp();
    if (!AO || !a) return;
    // (Best-effort — the docked button is the primary path.)
  };

  // ── TB-4b: algorithm-layer affordances ────────────────────────────────
  // A labeled dropdown pill (reuses the text-field chip styling). Caret + label
  // (+ optional leading icon, used by the algorithm switcher), no bound picker
  // — the caller wires the toggle via makeMenuFlyout/makeAlgoFlyout.
  // `ariaLabel` (fs-s1) — explicit accessible name, independent of the visible
  // `text`. Every existing caller omits it and keeps working unchanged: the
  // accessible name falls back to `text` (then `title`), same as before this
  // param existed. It exists for icon-only pills (Shape/Style/Shadow/Highlight)
  // that pass `text: ''` — without it their accessible name would silently
  // fall through to `title` alone, which callers should not have to rely on.
  const makeDropField = (extraClass, text, title, iconHtml, iconColor, ariaLabel) => {
    const field = el('span', `ctxbar-text-field ${extraClass}`);
    field.setAttribute('tabindex', '-1'); field.setAttribute('data-ctxbar-roving', '');
    field.setAttribute('role', 'button'); field.setAttribute('aria-haspopup', 'menu');
    field.setAttribute('aria-expanded', 'false');
    if (title) field.title = title;
    const accessibleName = ariaLabel || text || title;
    if (accessibleName) field.setAttribute('aria-label', accessibleName);
    if (iconHtml) {
      const ico = el('span', 'lvl-algo-sub-ico');
      ico.style.color = iconColor || '';
      ico.innerHTML = iconHtml;
      field.appendChild(ico);
    }
    if (text) {
      const lbl = el('span', 'ctxbar-text-fieldlabel'); lbl.textContent = text; field.appendChild(lbl);
    }
    const caret = el('span', 'ctxbar-text-caret'); caret.textContent = '▾'; caret.setAttribute('aria-hidden', 'true');
    field.appendChild(caret);
    bindDropFieldKeys(field);
    return field;
  };
  // Keyboard for every menu built on a drop field: Enter / Space / ArrowDown opens
  // it and focuses the first item; Up / Down / Home / End move; Escape closes and
  // returns focus to the field. Items are the flyout's `.ctxbar-menu-item` rows
  // (or its first form control for the scene flyouts).
  const MENU_ITEM_SEL = '.ctxbar-menu-item, [data-algo-type]';
  const bindDropFieldKeys = (field) => {
    const flyOf = () => (field.parentNode && field.parentNode.querySelector('.ctxbar-align-flyout')) || null;
    const itemsOf = (fly) => Array.from(fly.querySelectorAll(MENU_ITEM_SEL));
    const focusables = (fly) => {
      const rows = itemsOf(fly);
      return rows.length ? rows : Array.from(fly.querySelectorAll('select, input, button'));
    };
    const bindFly = (fly) => {
      if (!fly || fly.__ctxbarKeys) return;
      fly.__ctxbarKeys = true;
      fly.addEventListener('keydown', (e) => {
        const k = e.key;
        if (k === 'Escape') { e.preventDefault(); e.stopPropagation(); if (state.closeFlyout) state.closeFlyout(); field.focus(); return; }
        const rows = itemsOf(fly);
        if (!rows.length || (k !== 'ArrowDown' && k !== 'ArrowUp' && k !== 'Home' && k !== 'End')) return;
        e.preventDefault(); e.stopPropagation();
        const cur = rows.indexOf(G.document.activeElement);
        let next = cur;
        if (k === 'ArrowDown') next = cur < 0 ? 0 : Math.min(rows.length - 1, cur + 1);
        else if (k === 'ArrowUp') next = cur <= 0 ? 0 : cur - 1;
        else if (k === 'Home') next = 0;
        else next = rows.length - 1;
        rows[next].focus();
      });
    };
    field.addEventListener('keydown', (e) => {
      const k = e.key;
      if (k === 'Escape' && field.getAttribute('aria-expanded') === 'true') {
        e.preventDefault(); e.stopPropagation(); if (state.closeFlyout) state.closeFlyout(); return;
      }
      if (k !== 'Enter' && k !== ' ' && k !== 'ArrowDown') return;
      e.preventDefault(); e.stopPropagation();
      if (field.getAttribute('aria-expanded') !== 'true') field.click();
      const fly = flyOf();
      bindFly(fly);
      const first = fly && focusables(fly)[0];
      if (first) first.focus();
    });
  };
  // Wraps `field` with a vertical menu flyout (reuses the align-flyout box +
  // menu-item styling, like the text-weight dropdown). `items` entries are
  // either `{ header }` group labels or `{ label, active, onSelect }` rows.
  const makeMenuFlyout = (field, items, extraFlyClass) => {
    const wrap = el('span', 'ctxbar-align-wrap ctxbar-algo-menu-wrap');
    const fly = el('div', `ctxbar-align-flyout ${extraFlyClass || ''}`.trim(), { role: 'menu', 'aria-hidden': 'true' });
    let open = false;
    const close = () => {
      open = false; fly.classList.remove('is-open'); fly.setAttribute('aria-hidden', 'true');
      field.setAttribute('aria-expanded', 'false'); if (state.closeFlyout === close) state.closeFlyout = null;
      noteFlyoutClosed(fly);
    };
    // `items` may be a function: it is re-run every time the menu opens, so an
    // entry that depends on the current scene (e.g. "Add ground") is never stale.
    const build = () => {
      fly.textContent = '';
      ((typeof items === 'function' ? items() : items) || []).forEach((it) => {
        if (it.header) { const h = el('div', 'ctxbar-align-group-label'); h.textContent = it.header; fly.appendChild(h); return; }
        const item = el('button', 'ctxbar-menu-item', { type: 'button', tabindex: '-1' });
        item.textContent = it.label;
        if (it.active) { item.classList.add('is-active'); item.style.color = 'var(--ui-accent, #4e9ee1)'; }
        item.addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); close(); it.onSelect && it.onSelect(); });
        fly.appendChild(item);
      });
    };
    const openFn = () => {
      if (state.closeFlyout && state.closeFlyout !== close) state.closeFlyout(); // close any other open flyout
      if (typeof items === 'function') build();
      open = true; fly.classList.add('is-open'); fly.setAttribute('aria-hidden', 'false');
      field.setAttribute('aria-expanded', 'true'); state.closeFlyout = close;
      noteFlyoutOpened(fly);
    };
    build();
    field.addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); open ? close() : openFn(); });
    wrap.appendChild(field); wrap.appendChild(fly);
    return wrap;
  };

  // Algorithm switcher — sourced from the same list/icon/color helpers as the
  // Add Layer algorithm submenu and the left-pane module dropdown
  // (Vectura.UI.utils.getDrawableAlgorithmOptions/renderAlgoMenuHTML), so all
  // three surfaces render an identical grouped, icon-labeled list from one
  // place. On pick, drives the real docked <select> so the switch path stays
  // byte-identical to the other two.
  const makeAlgoSwitcher = (layer) => {
    const b = B();
    const utils = window.Vectura.UI && window.Vectura.UI.utils;
    const items = (utils && utils.getDrawableAlgorithmOptions && utils.getDrawableAlgorithmOptions()) || [];
    if (!items.length) return null;
    const curType = layer && layer.type;
    const hit = items.find((it) => it.type === curType);
    const curLabel = (hit && hit.label) || prettifyType(curType);
    const curIcon = utils && utils.getAlgoMenuIcon ? utils.getAlgoMenuIcon(curType) : '';
    const curColor = utils && utils.getAlgoMenuColor ? utils.getAlgoMenuColor(curType) : '';
    const field = makeDropField('ctxbar-algo-field', curLabel, (b.changeAlgo && b.changeAlgo.tooltip), curIcon, curColor);
    return makeAlgoFlyout(field, items, curType);
  };
  // Wraps `field` with the shared grouped/iconed algorithm list markup (same
  // `algo-group-div`/`lvl-algo-sub-item` rows as the other two pickers) and
  // routes row clicks through `switchAlgorithm` via event delegation.
  const makeAlgoFlyout = (field, items, curType) => {
    const wrap = el('span', 'ctxbar-align-wrap ctxbar-algo-menu-wrap');
    const fly = el('div', 'ctxbar-align-flyout ctxbar-algo-flyout', { role: 'menu', 'aria-hidden': 'true' });
    const utils = window.Vectura.UI && window.Vectura.UI.utils;
    fly.innerHTML = (utils && utils.renderAlgoMenuHTML) ? utils.renderAlgoMenuHTML(items, curType) : '';
    let open = false;
    const close = () => {
      open = false; fly.classList.remove('is-open'); fly.setAttribute('aria-hidden', 'true');
      field.setAttribute('aria-expanded', 'false'); if (state.closeFlyout === close) state.closeFlyout = null;
      noteFlyoutClosed(fly);
    };
    const openFn = () => {
      if (state.closeFlyout && state.closeFlyout !== close) state.closeFlyout(); // close any other open flyout
      open = true; fly.classList.add('is-open'); fly.setAttribute('aria-hidden', 'false');
      field.setAttribute('aria-expanded', 'true'); state.closeFlyout = close;
      noteFlyoutOpened(fly);
    };
    fly.addEventListener('click', (e) => {
      const row = e.target.closest('[data-algo-type]');
      if (!row) return;
      e.preventDefault(); e.stopPropagation();
      close();
      switchAlgorithm(row.getAttribute('data-algo-type'));
    });
    field.addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); open ? close() : openFn(); });
    wrap.appendChild(field); wrap.appendChild(fly);
    return wrap;
  };

  // ── Direction-aware dropdowns ─────────────────────────────────────────
  // Governing rule (Jay): a menu opens AWAY from whichever viewport edge the
  // bar is nearest, so it has the best chance of being seen in its entirety.
  // Near the top → down; near the bottom → up. That single rule subsumes the
  // "bottom third opens upward" heuristic (the bottom third is inside the
  // bottom half) and it also subsumes an explicit overflow test: a menu can
  // only fit above when there is more room above than below, which is exactly
  // when this rule already flips. What overflow protection actually needs is
  // not a second branch but a height cap — see `--ctxbar-menu-space` below.
  //
  // The decision is applied to the WHOLE BAR, never per menu. Every dropdown
  // the bar can render — through any of its construction paths, in any context,
  // for any algorithm — is stamped from this one pass, so a dropdown added
  // later inherits the behavior with no extra wiring.
  const MENU_GAP_PX = 6;      // matches the flyout's `calc(100% + 6px)` offset
  const MENU_EDGE_PAD_PX = 8; // keep a menu clear of the very viewport edge

  const viewportH = () => G.innerHeight
    || (G.document && G.document.documentElement && G.document.documentElement.clientHeight)
    || 0;

  // jsdom hands back an all-zero rect for anything it hasn't laid out.
  const isDegenerateRect = (r) => !r || (!r.width && !r.height && !r.top && !r.bottom);

  // The one rect the decision reads: the bar itself, since the bar is the thing
  // that moves. Unit harnesses leave the bar unlaid-out and mock a dropdown
  // wrapper instead, so fall back to the first wrapper with a real rect.
  const menuRefRect = () => {
    const barRect = (els.bar && els.bar.getBoundingClientRect) ? els.bar.getBoundingClientRect() : null;
    if (!isDegenerateRect(barRect)) return barRect;
    const wraps = els.content ? els.content.querySelectorAll('.ctxbar-align-wrap') : [];
    for (let i = 0; i < wraps.length; i += 1) {
      const r = wraps[i].getBoundingClientRect();
      if (!isDegenerateRect(r)) return r;
    }
    return barRect;
  };

  // Stamps the up/down state on the bar and on EVERY dropdown it hosts, so a
  // closed menu's caret agrees with the open one (the bar reads as one object).
  // `--ctxbar-menu-space` publishes the room available on the chosen side; CSS
  // clamps each flyout's max-height to it so a tall menu scrolls instead of
  // running off-screen. CSS owns the caret pivot animation.
  const applyMenuDirection = (up, space) => {
    if (!els.bar) return;
    state.menuUp = up;
    els.bar.classList.toggle('ctxbar-menus-up', up);
    if (Number.isFinite(space) && space > 0) {
      els.bar.style.setProperty('--ctxbar-menu-space', `${Math.round(space)}px`);
    }
    const root = els.content || els.bar;
    root.querySelectorAll('.ctxbar-align-flyout').forEach((f) => f.classList.toggle('ctxbar-flyout-up', up));
    // The overflow (...) menu lives outside `content` (it's a sibling of it on
    // the bar), so the querySelectorAll above never reaches it — stamp it here
    // with the SAME class the pill flyouts use, so it opens the same direction
    // as everything else on the bar, live, without a second direction system.
    if (els.menu) els.menu.classList.toggle('ctxbar-flyout-up', up);
    // Both caret flavours: the pill carets built by makeDropField/dropField,
    // and the standalone size-presets chevron. Selecting on class rather than
    // per-dropdown registration is the point — a menu added later is covered
    // the moment it renders a caret.
    root.querySelectorAll('.ctxbar-text-caret, .ctxbar-text-size-caret')
      .forEach((c) => c.classList.toggle('ctxbar-caret-up', up));
  };

  // Recompute + apply. Cheap enough to run on the RAF tick: two rect reads.
  const refreshMenuDirection = () => {
    if (!els.bar) return;
    const r = menuRefRect();
    const viewH = viewportH();
    if (isDegenerateRect(r) || !viewH) return;
    const roomAbove = r.top - MENU_GAP_PX - MENU_EDGE_PAD_PX;
    const roomBelow = viewH - r.bottom - MENU_GAP_PX - MENU_EDGE_PAD_PX;
    const up = roomAbove > roomBelow; // open away from the nearest edge
    applyMenuDirection(up, up ? roomAbove : roomBelow);
  };

  // Every flyout's open/close path funnels through these two so the shared pass
  // knows which box to measure. They deliberately do NOT rebuild the bar —
  // restoreState()/buildControls() from inside a flyout would tear it down
  // mid-interaction.
  const noteFlyoutOpened = (fly) => { state.openFlyoutEl = fly || null; refreshMenuDirection(); };
  const noteFlyoutClosed = (fly) => { if (state.openFlyoutEl === fly) state.openFlyoutEl = null; };

  // ── TB-3: idle "Add Layer" dropdown ────────────────────────────────────
  // Full parity with the sidebar's Add Layer menu (`#btn-add-layer`/
  // `#layer-add-menu` in shortcuts.js): Algorithm Layer (drill-down to the
  // same shared grouped algo list as the switcher/module dropdown/sidebar
  // submenu), Mirror/Morph Modifier Group, Empty Layer, Empty Group — wired
  // to the same underlying UI/engine actions so behavior stays identical,
  // just reachable from the floating bar. A click-to-drill-down list (rather
  // than the sidebar's hover-revealed side submenu) avoids clipping inside
  // the scrollable flyout box and works the same on touch.
  const makeAddLayerDropdown = () => {
    const b = B(); const ic = IC();
    const utils = window.Vectura.UI && window.Vectura.UI.utils;
    const algoItems = (utils && utils.getDrawableAlgorithmOptions && utils.getDrawableAlgorithmOptions()) || [];
    const field = makeDropField(
      'ctxbar-add-layer-field', (b.addLayer && b.addLayer.label) || 'Add Layer',
      (b.addLayer && b.addLayer.tooltip), ic.addLayer,
    );
    const wrap = el('span', 'ctxbar-align-wrap ctxbar-algo-menu-wrap');
    const fly = el('div', 'ctxbar-align-flyout ctxbar-algo-flyout ctxbar-add-layer-flyout', { role: 'menu', 'aria-hidden': 'true' });
    let open = false;
    // `ctxbar-add-layer-item`, not `ctxbar-menu-item` — the overflow ⋯ menu
    // queries `.ctxbar-menu-item` globally (unscoped) to manage its own rows,
    // and this flyout renders alongside it in the idle state.
    const mkRow = (label) => {
      const row = el('div', 'ctxbar-add-layer-item', { role: 'menuitem', tabindex: '-1' });
      row.textContent = label;
      return row;
    };
    const renderRoot = () => {
      fly.textContent = '';
      const algoRow = mkRow('Algorithm Layer ›');
      algoRow.addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); showAlgoList(); });
      fly.appendChild(algoRow);
      const morphRow = mkRow('Morph Modifier Group');
      morphRow.addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); close(); doInsertModifier('morph'); });
      fly.appendChild(morphRow);
      const emptyLayerRow = mkRow('Empty Layer');
      emptyLayerRow.addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); close(); doAddEmptyLayer(); });
      fly.appendChild(emptyLayerRow);
      const emptyGroupRow = mkRow('Empty Group');
      emptyGroupRow.addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); close(); doAddGroupLayer(); });
      fly.appendChild(emptyGroupRow);
    };
    const showAlgoList = () => {
      fly.textContent = '';
      const back = mkRow('‹ Algorithm Layer');
      back.addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); renderRoot(); });
      fly.appendChild(back);
      const list = el('div', '');
      list.innerHTML = (utils && utils.renderAlgoMenuHTML) ? utils.renderAlgoMenuHTML(algoItems, null) : '';
      fly.appendChild(list);
    };
    const close = () => {
      open = false; fly.classList.remove('is-open'); fly.setAttribute('aria-hidden', 'true');
      field.setAttribute('aria-expanded', 'false'); if (state.closeFlyout === close) state.closeFlyout = null;
      renderRoot(); // reset to the top-level list for the next time it opens
      noteFlyoutClosed(fly);
    };
    const openFn = () => {
      if (state.closeFlyout && state.closeFlyout !== close) state.closeFlyout();
      open = true; fly.classList.add('is-open'); fly.setAttribute('aria-hidden', 'false');
      field.setAttribute('aria-expanded', 'true'); state.closeFlyout = close;
      noteFlyoutOpened(fly);
    };
    // Delegated: rows in the algo drill-down list carry `data-algo-type`.
    fly.addEventListener('click', (e) => {
      const row = e.target.closest('[data-algo-type]');
      if (!row) return;
      e.preventDefault(); e.stopPropagation();
      close();
      doAddAlgoLayer(row.getAttribute('data-algo-type'));
    });
    renderRoot();
    field.addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); open ? close() : openFn(); });
    wrap.appendChild(field); wrap.appendChild(fly);
    // No per-dropdown registration is needed any more: `reanchor()` runs the
    // shared `refreshMenuDirection()` every tick and stamps every caret in the
    // bar, open or closed. That is what makes a hard refresh with the bar
    // pinned near the bottom come up with the arrows already pointing up —
    // measuring here would be premature anyway, since `wrap` is not attached
    // to the document until the caller appends it just after this returns.
    return wrap;
  };
  const doAddAlgoLayer = (layerType) => {
    const a = getApp();
    const ui = a && a.ui;
    if (!a || !a.engine || typeof a.engine.addLayer !== 'function') return;
    a.pushHistory && a.pushHistory();
    const activeLayer = a.engine.getActiveLayer?.();
    const id = a.engine.addLayer(layerType);
    const created = ui && ui.getLayerById ? ui.getLayerById(id) : null;
    if (created && ui) ui.rememberDrawableLayerType?.(created);
    const selectedModifier = (activeLayer && ui && ui.isModifierLayer?.(activeLayer)) ? activeLayer : null;
    if (selectedModifier && created) {
      ui.assignLayersToParent?.(selectedModifier.id, [created], { selectAssigned: true, primaryId: id });
    } else if (a.renderer) {
      a.renderer.setSelection([id], id);
    }
    ui && ui.renderLayers && ui.renderLayers();
    ui && ui.buildControls && ui.buildControls();
    a.render && a.render();
    restoreState();
  };
  // insertMorphModifier owns history + selection + render
  // + renderLayers already — no need to repeat any of that here.
  const doInsertModifier = (kind) => {
    const ui = getApp()?.ui;
    const fn = ui && (kind === 'morph' ? ui.insertMorphModifier : null);
    if (typeof fn !== 'function') return;
    fn.call(ui);
    restoreState();
  };
  const doAddEmptyLayer = () => {
    const a = getApp();
    if (!a || !a.engine || typeof a.engine.addEmptyLayer !== 'function') return;
    a.pushHistory && a.pushHistory();
    const id = a.engine.addEmptyLayer();
    if (id && a.renderer) a.renderer.setSelection([id], id);
    a.ui && a.ui.renderLayers && a.ui.renderLayers();
    a.render && a.render();
    restoreState();
  };
  const doAddGroupLayer = () => {
    const a = getApp();
    if (!a || !a.engine || typeof a.engine.addGroupLayer !== 'function') return;
    a.pushHistory && a.pushHistory();
    const id = a.engine.addGroupLayer();
    if (id && a.renderer) a.renderer.setSelection([id], id);
    a.ui && a.ui.renderLayers && a.ui.renderLayers();
    a.render && a.render();
    restoreState();
  };
  const prettifyType = (t) => String(t || '').replace(/([a-z])([A-Z])/g, '$1 $2')
    .replace(/^\w/, (c) => c.toUpperCase());
  const switchAlgorithm = (nextType) => {
    const sel = G.document.getElementById('generator-module');
    if (!sel || sel.disabled) return;
    const layer = getContext().primaryLayer;
    if (!layer || layer.type === nextType) return;
    sel.value = nextType;
    // The docked handler (algo-config-panel) owns history + regen + rebuild.
    sel.dispatchEvent(new G.Event('change', { bubbles: true }));
    restoreState();
  };

  // Preset flyout — lists the named presets for the layer's system. Returns null
  // when the system has no preset library (so the chip is simply absent).
  const makePresetFlyout = (layer) => {
    const b = B();
    const lib = (Vectura && Vectura.PresetLibraries && layer) ? Vectura.PresetLibraries[layer.type] : null;
    if (!Array.isArray(lib) || !lib.length) return null;
    const cur = (layer.params && layer.params.preset) || null;
    // User presets grouped under a header when present; built-ins render flat.
    const builtins = lib.filter((p) => p && p.group !== 'User');
    const users = lib.filter((p) => p && p.group === 'User');
    const rowFor = (p) => ({
      label: p.name || p.label || p.id,
      active: p.id === cur,
      onSelect: () => applyAlgoPreset(p.id),
    });
    const items = [];
    builtins.forEach((p) => items.push(rowFor(p)));
    if (users.length) { items.push({ header: 'User' }); users.forEach((p) => items.push(rowFor(p))); }
    const field = makeDropField('ctxbar-preset-field', (b.presets && b.presets.label) || 'Presets', (b.presets && b.presets.tooltip));
    return makeMenuFlyout(field, items, 'ctxbar-algo-flyout');
  };
  const applyAlgoPreset = (presetId) => {
    const a = getApp();
    const ui = a && a.ui;
    if (!ui || typeof ui._applyActivePreset !== 'function') return;
    a.pushHistory && a.pushHistory();
    ui._applyActivePreset(presetId); // owns storeLayerParams + regen + rebuild
    restoreState();
  };

  // Randomize (single die): mirrors the Algorithm Configuration panel's
  // "Randomize" button — always rerolls the full param set, not just the seed.
  const doRandomizeAlgo = (layer) => {
    const doc = G.document;
    const rnd = doc.getElementById('btn-randomize-params');
    if (rnd) { rnd.click(); restoreState(); return; }
    // Fallback: call the randomizer directly if the docked button isn't mounted.
    const a = getApp();
    const ui = a && a.ui;
    if (ui && typeof ui.randomizeLayerParams === 'function' && layer) {
      a.pushHistory && a.pushHistory();
      ui.randomizeLayerParams(layer);
      ui.storeLayerParams && ui.storeLayerParams(layer);
      (a.regen ? a.regen() : a.render && a.render());
      ui.buildControls && ui.buildControls();
      restoreState();
    }
  };
  const doExpandLayer = (layer) => {
    const a = getApp();
    const ui = a && a.ui;
    if (!ui || typeof ui.expandLayer !== 'function' || !layer) return;
    ui.expandLayer(layer); // owns history + generate + child selection
    a.render && a.render();
    restoreState(); // selection is now the produced group → ticker flips state
  };

  // ── TB-7: text controls bound to the Text panel params ─────────────────
  const appendTextControls = (ctx) => {
    const layer = ctx.primaryLayer;
    const params = (layer && layer.params) || {};
    const d = G.document;
    // Resolve a raw font value (Google web key or built-in style id) to the
    // human-readable face NAME — mirrors the Text panel's faceName() so the
    // family chip reads "Open Sans" / "Vectura", never the category id ("sans").
    const prettify = (s) => String(s || '').split(/[-_\s]+/).filter(Boolean)
      .map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join(' ');
    const faceName = (v) => {
      const GF = Vectura.GoogleFonts || {};
      if (GF.isWebFontKey && GF.isWebFontKey(v)) {
        const id = GF.keyToId(v);
        const fam = (GF.getFamilies ? GF.getFamilies() : []).find((f) => f && f.id === id);
        return (fam && fam.family) || prettify(id);
      }
      const SF = Vectura.StrokeFont || {};
      const famId = (SF.family && SF.family.id) || 'vectura';
      const styleIds = (SF.styles || []).map((s) => s.id);
      if (SF.faceLabel && SF.faceLabel(v)) return SF.faceLabel(v);
      if (v === famId || styleIds.indexOf(v) >= 0) return (SF.family && SF.family.label) || 'Vectura';
      return prettify(v) || 'Font';
    };
    // A labeled pill with a dropdown caret so it clearly reads as a menu.
    const dropField = (extraClass, text, title, onOpen) => {
      const field = el('span', `ctxbar-text-field ${extraClass}`);
      field.setAttribute('tabindex', '-1'); field.setAttribute('data-ctxbar-roving', '');
      field.setAttribute('role', 'button'); field.setAttribute('aria-haspopup', 'listbox');
      field.title = title;
      const lbl = el('span', 'ctxbar-text-fieldlabel'); lbl.textContent = text;
      const caret = el('span', 'ctxbar-text-caret'); caret.textContent = '▾'; caret.setAttribute('aria-hidden', 'true');
      field.appendChild(lbl); field.appendChild(caret);
      field.addEventListener('click', () => onOpen(field));
      return field;
    };
    // Font family — shows the resolved face NAME (not the category id); opens
    // the picker anchored beneath THIS chip.
    els.content.appendChild(dropField(
      'ctxbar-text-family', faceName(params.font || params.fontFamily),
      'Font family', (field) => openTextPicker(layer, 'font', field)
    ));
    // Font weight — inline dropdown of the canonical weights (universal across
    // built-in + web faces). Web faces lazy-load the weighted outline before
    // regen; built-in thickens via extra pen passes. Self-contained flyout
    // (reuses the align-flyout box + menu-item styling), not the font picker.
    const SF2 = Vectura.StrokeFont || {};
    const weights = (SF2.weights && SF2.weights.length) ? SF2.weights
      : [{ id: 'Regular', label: 'Regular' }, { id: 'Medium', label: 'Medium' },
         { id: 'Semibold', label: 'Semibold' }, { id: 'Bold', label: 'Bold' }];
    const curWeight = params.fontWeight || 'Regular';
    const wWrap = el('span', 'ctxbar-align-wrap ctxbar-text-style-wrap');
    const wFly = el('div', 'ctxbar-align-flyout ctxbar-weight-flyout', { role: 'menu', 'aria-hidden': 'true' });
    let wOpen = false;
    const closeWeight = () => {
      wOpen = false; wFly.classList.remove('is-open'); wFly.setAttribute('aria-hidden', 'true');
      wField.setAttribute('aria-expanded', 'false'); if (state.closeFlyout === closeWeight) state.closeFlyout = null;
      noteFlyoutClosed(wFly);
    };
    const openWeight = () => {
      wOpen = true; wFly.classList.add('is-open'); wFly.setAttribute('aria-hidden', 'false');
      wField.setAttribute('aria-expanded', 'true'); state.closeFlyout = closeWeight;
      noteFlyoutOpened(wFly);
    };
    const commitWeight = (label) => {
      const a = getApp();
      if (!a || !layer || !layer.params) return;
      const GF = Vectura.GoogleFonts || {};
      const font = layer.params.font;
      const isWeb = !!(GF.isWebFontKey && GF.isWebFontKey(font));
      a.pushHistory?.();
      layer.params.fontWeight = label;
      a.ui?.storeLayerParams?.(layer);
      const regen = () => {
        if (typeof a.regen === 'function') a.regen(); else a.render?.();
        a.ui?.renderLayers?.();
        restoreState(); // rebuild the bar so the chip reflects the new weight
      };
      if (isWeb && GF.loadWeight) GF.loadWeight(GF.keyToId(font), label).then(regen).catch(regen);
      else regen();
    };
    weights.forEach((w) => {
      const item = el('button', 'ctxbar-menu-item', { type: 'button', tabindex: '-1' });
      item.textContent = w.label;
      if (w.id === curWeight) { item.classList.add('is-active'); item.style.color = 'var(--ui-accent, #4e9ee1)'; }
      item.addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); closeWeight(); commitWeight(w.id); });
      wFly.appendChild(item);
    });
    const wField = dropField('ctxbar-text-style', curWeight, 'Font weight', () => { wOpen ? closeWeight() : openWeight(); });
    wField.setAttribute('aria-haspopup', 'menu');
    wField.setAttribute('aria-expanded', 'false');
    wWrap.appendChild(wField); wWrap.appendChild(wFly);
    els.content.appendChild(wWrap);
    // Font size — numeric field bound live to the param.
    const size = el('input', 'ctxbar-text-size', { type: 'number', min: '1', step: '1', 'aria-label': 'Font size', tabindex: '-1' });
    size.setAttribute('data-ctxbar-roving', '');
    const sz = Number(params.fontSize);
    size.value = Number.isFinite(sz) ? String(sz) : '';
    size.addEventListener('change', () => {
      const v = Number(size.value);
      if (!Number.isFinite(v) || v <= 0) return;
      applyTextParam(layer, 'fontSize', v);
    });
    els.content.appendChild(size);
    // Size preset dropdown affordance — opens the Text panel's inline size menu.
    const sizeCaret = el('button', 'ctxbar-text-size-caret', { type: 'button', 'aria-label': 'Size presets', tabindex: '-1' });
    sizeCaret.setAttribute('data-ctxbar-roving', '');
    sizeCaret.title = 'Size presets';
    sizeCaret.textContent = '▾';
    sizeCaret.addEventListener('click', () => openTextPicker(layer, 'size', sizeCaret));
    els.content.appendChild(sizeCaret);
  };
  // Bring the docked Text panel up for `layer`, then drive its real inline
  // picker (TXT-3…5, Lane J) when present. Feature-detected: if the Text panel
  // module is absent it degrades to the wayfinding pulse (no phantom methods).
  const openTextPicker = (layer, which, anchorEl) => {
    focusTextPanel(layer);
    const TP = G.Vectura && G.Vectura.UI && G.Vectura.UI.TextPanel;
    if (!TP) return;
    // Anchor the popup BENEATH the clicked task-bar chip (P3 feedback) rather
    // than the docked left-pane trigger; snapshot the rect at click time.
    const anchorRect = anchorEl && anchorEl.getBoundingClientRect ? anchorEl.getBoundingClientRect() : null;
    try {
      if (which === 'size' && typeof TP.openSizePresets === 'function') TP.openSizePresets(anchorRect);
      else if (typeof TP.openFontPicker === 'function') TP.openFontPicker(anchorRect);
    } catch (_e) { /* panel not mounted yet — wayfinding pulse already fired */ }
  };
  const focusTextPanel = (layer) => {
    // Wayfinding only: the full family/style pickers live in the docked Text
    // panel (left pane) and are deferred to Lane J (TXT-3…5). Make the text
    // layer active so its controls render there, then pulse that panel so the
    // user knows where to edit. No phantom methods — uses real engine/UI hooks.
    const a = getApp();
    if (a && a.engine && layer) {
      a.engine.activeLayerId = layer.id;
      a.ui?.renderLayers?.();
      a.ui?.buildControls?.();
    }
    doShowPanelTarget((cfg().textPanel && cfg().textPanel.selector) || '#left-pane');
  };
  const applyTextParam = (layer, key, value) => {
    // Live-commit mirroring the Text panel's own commit path
    // (layer.params[key] = value → storeLayerParams → regen), so the specimen
    // and canvas re-render and the value persists. No phantom methods.
    const a = getApp();
    if (!a || !layer || !layer.params) return;
    a.pushHistory?.();
    layer.params[key] = value;
    a.ui?.storeLayerParams?.(layer);
    if (typeof a.regen === 'function') a.regen();
    else a.render?.();
    a.ui?.renderLayers?.();
  };
  const doShowPanelTarget = (selector) => {
    const target = G.document.querySelector(selector);
    if (!target) return;
    const t = cfg().timing || {};
    target.classList.remove('ctxbar-pulse');
    void target.offsetWidth;
    target.classList.add('ctxbar-pulse');
    setTimeout(() => target.classList.remove('ctxbar-pulse'), t.pulseDurationMs || 1000);
  };

  // ── TB-8: roving tabindex (never steals focus) ─────────────────────────
  const rovingEls = () => Array.from(els.bar.querySelectorAll('[data-ctxbar-roving]'))
    .filter((n) => !n.disabled);
  const updateRoving = () => {
    const items = rovingEls();
    items.forEach((n, i) => n.setAttribute('tabindex', i === 0 ? '0' : '-1'));
  };
  const bindRovingKeys = () => {
    els.bar.addEventListener('keydown', (e) => {
      if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight' && e.key !== 'Home' && e.key !== 'End') return;
      const items = rovingEls();
      if (!items.length) return;
      const cur = items.indexOf(G.document.activeElement);
      let next = cur;
      if (e.key === 'ArrowRight') next = cur < 0 ? 0 : (cur + 1) % items.length;
      else if (e.key === 'ArrowLeft') next = cur <= 0 ? items.length - 1 : cur - 1;
      else if (e.key === 'Home') next = 0;
      else if (e.key === 'End') next = items.length - 1;
      if (next === cur) return;
      e.preventDefault();
      items.forEach((n, i) => n.setAttribute('tabindex', i === next ? '0' : '-1'));
      items[next].focus();
    });
  };

  // ── visibility + show/hide ────────────────────────────────────────────
  const shouldShow = () => {
    if (state.drag.active) return false;
    // TUX-030: the pen-draft controls are the only way to finish a draft by finger, so on a coarse
    // pointer they show even when the Contextual Task Bar preference is off. A fine pointer
    // respects the preference.
    if (!isEnabled()) {
      return isCoarsePointer() && penDraftActive(getApp(), getRenderer());
    }
    const a = getApp();
    if (a && a.textEdit && typeof a.textEdit.isActive === 'function' && a.textEdit.isActive()) return false;
    const renderer = getRenderer();
    if (!renderer) return false;
    if (fillChipsActive(renderer)) return true;
    if (penDraftActive(a, renderer)) return true;
    const size = renderer.selectedLayerIds ? renderer.selectedLayerIds.size : 0;
    if (size > 0) return true;
    // Nothing selected → idle only for the select tool.
    return (renderer.activeTool || 'select') === 'select';
  };

  const setVisible = (vis) => {
    if (vis === state.visible) return;
    state.visible = vis;
    if (!els.bar) return;
    els.bar.classList.toggle('is-visible', vis);
    els.bar.setAttribute('aria-hidden', vis ? 'false' : 'true');
    if (!vis) closeMenu();
  };

  const dispatchStateEvent = (kind) => {
    const d = G.document;
    if (!d || typeof d.dispatchEvent !== 'function') return;
    try {
      d.dispatchEvent(new G.CustomEvent('vectura:contextbar-state', { detail: { kind, visible: state.visible } }));
    } catch (_) { /* CustomEvent unavailable */ }
  };

  // ── main tick ─────────────────────────────────────────────────────────
  // Change-detection signature for the bar's current context. A refresh
  // re-renders only when the kind, the primary layer or this signature moves.
  // Scene contexts fold in the selected LAYER ids as well as the renderer's scene
  // selection: shift/ctrl-adding a second object in the Layers panel leaves the
  // scene selection unchanged, but the bar must still re-render so multi-object
  // actions (Create boolean group) appear.
  const paramSigOf = (ctx) => {
    const p = (ctx.primaryLayer && ctx.primaryLayer.params) || {};
    if (ctx.kind === 'single-text') return `${p.font || ''}|${p.fontWeight || ''}|${p.fontSize || ''}`;
    if (ctx.kind === 'fill') return ctx.fillSig;
    if (ctx.kind === 'single-algo') return (ctx.primaryLayer && ctx.primaryLayer.type) || '';
    const rr = getRenderer();
    if (`${ctx.kind}`.startsWith('scene-') && rr && typeof rr.getSceneSelectionSignature === 'function') {
      return `${rr.getSceneSelectionSignature()}|${(ctx.layerIds || []).join(',')}`;
    }
    return '';
  };

  const refresh = () => {
    // Bail if the document was torn down (e.g. a test runtime closed its JSDOM
    // window while the ticker is still scheduled) — mirrors hint-bar.js.
    if (!G.document || !G.document.body) return;
    // If our pill was detached (document replaced), re-mount into the live one.
    if (state.mounted && els.bar && !els.bar.isConnected) state.mounted = false;
    if (!mount()) return;
    bindCanvasDrag();
    const vis = shouldShow();
    setVisible(vis);
    if (!vis) {
      // TUX-030: a finished/cancelled draft must not leave its chips or anchor behind.
      if (state.kind === 'pen-draft') { state.kind = null; state.penAnchor = null; if (els.bar) els.bar.style.maxWidth = ''; }
      return;
    }
    const ctx = getContext();
    // Re-render on kind change OR when the PRIMARY layer changes within the same
    // kind (e.g. selecting a different text layer) — otherwise the controls stay
    // bound to the previously-selected layer (stale family/size/point-area).
    const primaryId = (ctx.primaryLayer && ctx.primaryLayer.id) || null;
    // Also re-render when text-layer params that the bar displays change (e.g.
    // font family changed in the Text panel while the same layer stays selected),
    // or when a single-algo layer's algorithm is switched from elsewhere (e.g.
    // the left Algorithm Configuration panel's own dropdown) — the layer id
    // stays the same, so only tracking `type` here catches the switch.
    const primaryParams = (ctx.primaryLayer && ctx.primaryLayer.params) || {};
    const paramSig = paramSigOf(ctx);
    const changed = ctx.kind !== state.kind || primaryId !== state.primaryId || paramSig !== state.paramSig;
    // In edit-path (direct) mode the anchor verbs' enabled state depends on the
    // live anchor selection, which changes without the bar's `kind` changing.
    // Track the renderer's anchor signature and re-render when it moves so the
    // buttons enable/disable to match what's selected.
    const renderer = getRenderer();
    const anchorSig = (ctx.kind === 'direct' && renderer && typeof renderer.getSelectedAnchorSignature === 'function')
      ? renderer.getSelectedAnchorSignature() : '';
    if (changed && !state.busy) {
      state.kind = ctx.kind;
      state.primaryId = primaryId;
      state.paramSig = paramSig;
      state.anchorSig = anchorSig;
      renderContext(ctx);
      dispatchStateEvent(ctx.kind);
    } else if (changed) {
      // busy (sub-mode active): record the kind but let H own the host.
      state.kind = ctx.kind;
      state.primaryId = primaryId;
      state.paramSig = paramSig;
      state.anchorSig = anchorSig;
      dispatchStateEvent(ctx.kind);
    } else if (!state.busy && ctx.kind === 'direct' && anchorSig !== state.anchorSig) {
      state.anchorSig = anchorSig;
      renderContext(ctx);
    }
    if (ctx.kind === 'pen-draft' && state.penSync) state.penSync();
    reanchor();
  };

  // TUX-023: the touch rotate affordance avoids chrome, so it must be recomputed when the bar
  // shows, hides or re-anchors (the renderer only redraws on its own events).
  const syncRotateAffordance = () => {
    const r = getRenderer();
    if (!r || typeof r.refreshRotateAffordance !== 'function' || !els.bar) return;
    // Desktop (mouse/pen) has no touch affordance: skip the layout reads and timers entirely.
    if (typeof r.isCoarseHandles === 'function' && !r.isCoarseHandles()) { state.rotAffSig = null; return; }
    const bar = els.bar;
    const sig = `${state.visible ? 1 : 0}|${Math.round(parseFloat(bar.style.left) || 0)}|${Math.round(parseFloat(bar.style.top) || 0)}|${bar.offsetWidth}|${bar.offsetHeight}`;
    if (sig === state.rotAffSig) return;
    state.rotAffSig = sig;
    // Coalesced by the renderer: invalidates the cache and repaints on the next frame only if
    // no draw (pan/zoom/drag) already happened.
    r.refreshRotateAffordance();
    // The show/hide transition may still be running; re-check once it has settled. One timer.
    if (typeof setTimeout === 'function') {
      if (state.rotAffTimer) clearTimeout(state.rotAffTimer);
      state.rotAffTimer = setTimeout(() => {
        state.rotAffTimer = null;
        const rr = getRenderer();
        if (rr && rr.refreshRotateAffordance) rr.refreshRotateAffordance();
      }, 350);
    }
  };

  const tick = () => {
    if (Vectura.UI?.utils?.parkTicker?.(tick)) return; // Start Page open: park until it closes
    refresh();
    syncRotateAffordance();
    state.raf = typeof G.requestAnimationFrame === 'function'
      ? G.requestAnimationFrame(tick)
      : setTimeout(tick, 100);
  };
  const start = () => {
    if (state.started) return;
    state.started = true;
    loadPersisted();
    tick();
  };

  // ── contract surface ──────────────────────────────────────────────────
  const restoreState = () => {
    if (!els.content) return;
    state.busy = false;
    const ctx = getContext();
    state.kind = ctx.kind;
    // Sync the change-detection signatures so the next RAF refresh() doesn't
    // treat this render as stale and re-render a second time.
    state.primaryId = (ctx.primaryLayer && ctx.primaryLayer.id) || null;
    state.paramSig = paramSigOf(ctx);
    const renderer = getRenderer();
    state.anchorSig = (ctx.kind === 'direct' && renderer && typeof renderer.getSelectedAnchorSignature === 'function')
      ? renderer.getSelectedAnchorSignature() : '';
    renderContext(ctx);
    reanchor();
  };

  UI.ContextBar = {
    getContentHost: () => els.content || null,
    restoreState,
    getContext,
    anchorRectForBar: () => state.lastAnchor,
    setBusy: (b) => { state.busy = b === true; if (!state.busy) restoreState(); },
    // Optional (contract note): a sub-mode may prepend one overflow item.
    setOverflowExtraItem: (item) => { state.overflowExtra = (item && item.label) ? item : null; },
    // TB-8 preference setter (Document Setup checkbox delegates here).
    setEnabled: (on) => { settings().contextBarEnabled = on === true; persist(); refresh(); },
    isEnabled,
    // Test/diagnostic hooks (pure anchor math + forced refresh).
    _computeAnchor: computeAnchor,
    _refresh: refresh,
    _persist: persist,
  };

  start();
})();
