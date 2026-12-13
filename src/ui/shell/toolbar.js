/**
 * Vectura toolbar (Phase 2 step 3 seventh extraction from src/ui/ui.js).
 *
 * Exposes window.Vectura.UI.Toolbar — initToolBar() (the full 500-line
 * toolbar initialization: tool buttons, subtool menus, algo-draw picker,
 * renderer callbacks) and updateLightSourceTool() (petalis light-source
 * button visibility).
 *
 * initToolBar assigns methods to `this` (the UI instance): setActiveTool,
 * setShapeMode, setScissorMode, setSelectionMode, setPenMode,
 * cycleToolSubmode. These are called from bindShortcuts and elsewhere via
 * the UI instance — the .call(this) delegation preserves the same behavior.
 *
 * DI bag: { getEl, isPetalisLayerType }. SETTINGS from window.Vectura at
 * call time.
 *
 * Compile gate at tests/unit/toolbar-compile.test.js.
 */
(() => {
  const G = (typeof window !== 'undefined' ? window : globalThis);
  const Vectura = G.Vectura = G.Vectura || {};
  const UI = Vectura.UI = Vectura.UI || {};

  let DEPS = null;

  const requireDeps = (name) => {
    if (!DEPS) {
      throw new Error(`Toolbar.${name} invoked before Toolbar.bind(deps) — load order broken`);
    }
    return DEPS;
  };

  function updateLightSourceTool() {
    const { getEl, isPetalisLayerType } = requireDeps('updateLightSourceTool');
    const btn = getEl('btn-light-source');
    if (!btn) return;
    const activeLayer = this.app?.engine?.getActiveLayer?.();
    const show = isPetalisLayerType(activeLayer?.type);
    btn.classList.toggle('hidden', !show);
  }

  // ── TUX-014: touch sub-menu primitives ───────────────────────────────────────
  // ToolPopover (place + bindTouchDismiss) is the frozen interface TUX-015 / TUX-034 may adopt.
  const TSM_DEFAULTS = { HOLD_MS: 280, ALGO_HOLD_MS: 400, TAP_SLOP_PX: 10, GAP_PX: 8, PAD_PX: 8, PRESS_CLEARANCE_PX: 24, CLICK_SWALLOW_MS: 700 };
  const tsm = () => Object.assign({}, TSM_DEFAULTS, (G.Vectura && G.Vectura.UI_CONSTANTS && G.Vectura.UI_CONSTANTS.TOOL_SUBMENU) || {});
  // 'touch' and 'pen' take the finger path. 'mouse', '' and undefined keep today's mouse path.
  const isFinger = (e) => !!e && (e.pointerType === 'touch' || e.pointerType === 'pen');

  // One-shot capture listener that eats the next click (WebKit fires none; Chromium and iOS do).
  // `containers` limits it to clicks inside those elements; null eats the next click anywhere.
  const swallowNextClick = (containers) => {
    let done = false;
    let timer = null;
    const stop = () => {
      if (done) return;
      done = true;
      window.clearTimeout(timer);
      window.removeEventListener('click', onClick, true);
    };
    const onClick = (ev) => {
      if (containers && !containers.some((c) => c && c.contains(ev.target))) return;
      ev.preventDefault();
      ev.stopPropagation();
      stop();
    };
    timer = window.setTimeout(stop, tsm().CLICK_SWALLOW_MS);
    window.addEventListener('click', onClick, true);
    return stop;
  };

  const visibleBounds = () => {
    // TUX-032: the visual viewport is read only through KeyboardInset.
    const KI = G.Vectura && G.Vectura.KeyboardInset;
    const vv = KI && typeof KI.viewportRect === 'function' ? KI.viewportRect() : null;
    if (vv && vv.width > 0 && vv.height > 0) {
      return { l: vv.offsetLeft, t: vv.offsetTop, r: vv.offsetLeft + vv.width, b: vv.offsetTop + vv.height };
    }
    const de = document.documentElement;
    return { l: 0, t: 0, r: de.clientWidth, b: de.clientHeight };
  };

  // Positions `menu` (already laid out, visibility hidden is fine) next to `anchor`.
  // opts: { dir: 'right'|'left'|'below'|'above'|'center', touch, rect }.
  // touch=false keeps the legacy numbers (6 px gap, innerWidth clamp). touch=true clamps to the visual
  // viewport, flips a side that does not fit, and scrolls inside the menu when it is taller than the space.
  const placeToolPopover = (menu, anchor, opts = {}) => {
    const c = tsm();
    const touch = !!opts.touch;
    const dir = opts.dir || 'right';
    const r = opts.rect || (anchor ? anchor.getBoundingClientRect() : { left: 0, right: 0, top: 0, bottom: 0, width: 0, height: 0 });
    const gap = touch ? c.GAP_PX : 6;
    const pad = touch ? c.PAD_PX : 8;
    const b = touch ? visibleBounds() : { l: 0, t: 0, r: window.innerWidth, b: window.innerHeight };
    menu.style.maxHeight = '';
    menu.style.overflowY = '';
    menu.style.touchAction = '';
    menu.style.overscrollBehavior = '';
    const mw = menu.offsetWidth;
    let mh = menu.offsetHeight;
    let side = dir;
    if (touch && dir !== 'center') {
      const space = {
        right: b.r - r.right - gap - pad, left: r.left - gap - pad - b.l,
        below: b.b - r.bottom - gap - pad, above: r.top - gap - pad - b.t,
      };
      const opposite = { right: 'left', left: 'right', below: 'above', above: 'below' }[dir];
      const need = (dir === 'right' || dir === 'left') ? mw : mh;
      if (space[dir] < need) {
        if (space[opposite] >= need || space[opposite] > space[dir]) side = opposite;
      }
      if ((side === 'above' || side === 'below') && mh > space[side]) {
        mh = Math.max(88, space[side]);
        menu.style.maxHeight = `${Math.floor(mh)}px`;
        menu.style.overflowY = 'auto';
        menu.style.touchAction = 'pan-y';
        menu.style.overscrollBehavior = 'contain';
      }
    }
    if (touch) {
      const avail = (b.b - b.t) - 2 * pad;
      if (mh > avail) {
        mh = avail;
        menu.style.maxHeight = `${Math.floor(avail)}px`;
        menu.style.overflowY = 'auto';
        menu.style.touchAction = 'pan-y';
        menu.style.overscrollBehavior = 'contain';
      }
    }
    let left = Math.round((b.l + b.r - mw) / 2);
    let top = Math.round((b.t + b.b - mh) / 2);
    if (side === 'right') { left = r.right + gap; top = r.top; }
    if (side === 'left') { left = r.left - gap - mw; top = r.top; }
    if (side === 'below') { left = r.left; top = r.bottom + gap; }
    if (side === 'above') { left = r.left; top = r.top - gap - mh; }
    menu.style.left = `${Math.max(b.l + pad, Math.min(b.r - mw - pad, left))}px`;
    menu.style.top = `${Math.max(b.t + pad, Math.min(b.b - mh - pad, top))}px`;
  };

  // Touch/pen state machine shared by every rail sub-menu and the algorithm picker.
  // cfg: { button, getMenu, rowSel, holdMs, isGroupActive, isOpen, open, close, onActivate, selectRow, hover }
  // Returns { bindMenu(menuEl) }. The mouse path stays in the callers.
  const bindTouchMenu = (cfg) => {
    const { button, getMenu, rowSel, holdMs, isGroupActive, isOpen, open, close, onActivate, selectRow } = cfg;
    const hover = cfg.hover || (() => {});
    const rowAt = (e) => {
      const hit = document.elementFromPoint(e.clientX, e.clientY);
      const m = getMenu();
      const row = hit && hit.closest ? hit.closest(rowSel) : null;
      return row && m && m.contains(row) ? row : null;
    };
    const dist = (e, s) => Math.hypot(e.clientX - s.x, e.clientY - s.y);
    let st = null;
    const clearTimer = () => { if (st && st.timer) { window.clearTimeout(st.timer); st.timer = null; } };

    button.addEventListener('pointerdown', (e) => {
      if (!isFinger(e) || (e.button || 0) !== 0) return;
      clearTimer();
      st = { id: e.pointerId, x: e.clientX, y: e.clientY, wasActive: isGroupActive(), wasOpen: isOpen(), opened: false, moved: false, timer: null };
      if (!st.wasOpen) {
        const mine = st;
        st.timer = window.setTimeout(() => {
          mine.timer = null;
          if (st !== mine) return;
          mine.opened = true;
          open(mine);
          hover(null);
        }, holdMs);
      }
    });
    window.addEventListener('pointermove', (e) => {
      if (!st || e.pointerId !== st.id) return;
      if (dist(e, st) >= tsm().TAP_SLOP_PX) {
        st.moved = true;
        if (!st.opened) clearTimer();
      }
      if (st.opened) hover(rowAt(e));
    });
    window.addEventListener('pointerup', (e) => {
      if (!st || e.pointerId !== st.id) return;
      const s = st;
      clearTimer();
      st = null;
      if (s.opened) {
        const row = rowAt(e);
        swallowNextClick(row ? null : [button, getMenu()]);
        if (row) { selectRow(row); close(); }
        hover(null);
        return;
      }
      if (s.moved) return;
      swallowNextClick([button, getMenu()]);
      if (s.wasOpen) close();
      else if (s.wasActive) open(s);
      else onActivate();
    });
    const cancel = (e) => {
      if (!st || (e && e.pointerId !== undefined && e.pointerId !== st.id)) return;
      clearTimer();
      st = null;
    };
    window.addEventListener('pointercancel', cancel);
    button.addEventListener('lostpointercapture', cancel);

    // Tap outside while open: close and consume (no canvas drawing, selection or tool change).
    window.addEventListener('pointerdown', (ev) => {
      if (!isFinger(ev) || !isOpen()) return;
      const m = getMenu();
      if ((m && m.contains(ev.target)) || button.contains(ev.target)) return;
      ev.preventDefault();
      ev.stopPropagation();
      swallowNextClick(null);
      close();
    }, true);

    // Row tap decided on pointerup: same row, no slop, no scroll in between.
    const bound = new WeakSet();
    const bindMenu = (menu) => {
      if (!menu || bound.has(menu)) return;
      bound.add(menu);
      let rt = null;
      menu.addEventListener('pointerdown', (e) => {
        if (!isFinger(e)) return;
        const row = e.target.closest ? e.target.closest(rowSel) : null;
        rt = { id: e.pointerId, row, x: e.clientX, y: e.clientY, moved: false, scrolled: false };
      });
      menu.addEventListener('scroll', () => { if (rt) rt.scrolled = true; });
      window.addEventListener('pointermove', (e) => {
        if (rt && e.pointerId === rt.id && dist(e, rt) >= tsm().TAP_SLOP_PX) rt.moved = true;
      });
      window.addEventListener('pointercancel', (e) => { if (rt && e.pointerId === rt.id) rt = null; });
      window.addEventListener('pointerup', (e) => {
        if (!rt || e.pointerId !== rt.id) return;
        const s = rt;
        rt = null;
        if (!s.row || s.moved || s.scrolled) return;
        const row = rowAt(e);
        if (row !== s.row) return;
        // The menu hides on this pointerup, so the follow-up click lands on whatever was beneath it
        // (e.g. an All Tools drawer item under the centred algorithm picker). Eat it anywhere.
        swallowNextClick(null);
        selectRow(row);
        close();
      });
    };
    return { bindMenu };
  };

  UI.ToolPopover = {
    place: placeToolPopover,
    bindTouchDismiss({ menu, anchor, isOpen, close }) {
      const h = (ev) => {
        if (!isFinger(ev) || !isOpen()) return;
        if ((menu && menu.contains(ev.target)) || (anchor && anchor.contains(ev.target))) return;
        ev.preventDefault();
        ev.stopPropagation();
        swallowNextClick(null);
        close();
      };
      window.addEventListener('pointerdown', h, true);
      return () => window.removeEventListener('pointerdown', h, true);
    },
  };

  function initToolBar() {
    const { getEl } = requireDeps('initToolBar');
    const SETTINGS = (G.Vectura && G.Vectura.SETTINGS) || {};
    const toolbar = getEl('tool-bar');
    if (!toolbar) return;
    toolbar.innerHTML = this.createMainToolbarMarkup();
    const toolButtons = Array.from(toolbar.querySelectorAll('.tool-btn[data-tool]'));
    const scissorButtons = Array.from(toolbar.querySelectorAll('.tool-sub-btn[data-scissor]'));
    const penButtons = Array.from(toolbar.querySelectorAll('.tool-sub-btn[data-pen]'));
    const fillButtons = Array.from(toolbar.querySelectorAll('.tool-sub-btn[data-fill]'));
    const shapeButtons = Array.from(toolbar.querySelectorAll('.tool-sub-btn[data-shape]'));
    const scissorButton = toolbar.querySelector('.tool-btn[data-tool="scissor"]');
    const scissorMenu = toolbar.querySelector('.tool-submenu[aria-label="Scissor subtools"]');
    const penButton = toolbar.querySelector('.tool-btn[data-tool="pen"]');
    const penMenu = toolbar.querySelector('.tool-submenu[data-menu="pen"]');
    const fillButton = toolbar.querySelector('.tool-btn[data-tool="fill"]');
    const fillMenu = toolbar.querySelector('.tool-submenu[aria-label="Fill subtools"]');
    const shapeButton = toolbar.querySelector('.tool-btn[data-tool="shape"]');
    const shapeMenu = toolbar.querySelector('.tool-submenu[data-menu="shape"]');
    const lightSourceBtn = getEl('btn-light-source');
    const scissorModes = scissorButtons.map((btn) => btn.dataset.scissor).filter(Boolean);
    const penModes = penButtons.map((btn) => btn.dataset.pen).filter(Boolean);
    const shapeToolFromMode = (mode) => `shape-${mode}`;

    // Fill has no sub-button for its own solid mode (that IS the parent's
    // default icon), so snapshot it here to restore when solid fill is picked.
    const fillIconEl = fillButton?.querySelector('.tool-icon');
    const defaultFillIcon = fillIconEl
      ? { html: fillIconEl.innerHTML, viewBox: fillIconEl.getAttribute('viewBox') || '0 0 24 24' }
      : null;
    // Map each fill tool variant to its sub-button's data-fill value; solid
    // 'fill' has no sub-button and restores the default icon instead.
    const fillModeFromTool = (t) =>
      t === 'fill-erase' ? 'erase' :
      t === 'fill-pattern' ? 'pattern' :
      t === 'fill-pattern-erase' ? 'pattern-erase' : 'fill';
    // Inverse — the paint-bucket parent re-invokes its last-picked variant on a
    // short click (this.fillMode), so map that remembered mode back to a tool.
    // Solid fill stays reachable via the F shortcut even once a child is sticky.
    const fillToolFromMode = (mode) =>
      mode === 'erase' ? 'fill-erase' :
      mode === 'pattern' ? 'fill-pattern' :
      mode === 'pattern-erase' ? 'fill-pattern-erase' : 'fill';

    const updateToolIcon = (tool, mode) => {
      const button = toolbar.querySelector(`.tool-btn[data-tool="${tool}"]`);
      const icon = button?.querySelector('.tool-icon');
      let sourceBtn = null;
      if (tool === 'scissor') {
        sourceBtn = scissorButtons.find((btn) => btn.dataset.scissor === mode);
      } else if (tool === 'pen') {
        sourceBtn = penButtons.find((btn) => btn.dataset.pen === mode);
      } else if (tool === 'shape') {
        sourceBtn = shapeButtons.find((btn) => btn.dataset.shape === mode);
      } else if (tool === 'fill') {
        if (mode === 'erase' || mode === 'pattern' || mode === 'pattern-erase') {
          sourceBtn = fillButtons.find((btn) => btn.dataset.fill === mode);
        } else if (icon && defaultFillIcon) {
          // Solid fill — no sub-button; restore the parent's original icon.
          icon.innerHTML = defaultFillIcon.html;
          icon.setAttribute('viewBox', defaultFillIcon.viewBox);
          return;
        }
      }
      const sourceSvg = sourceBtn?.querySelector('svg');
      if (!icon || !sourceSvg) return;
      icon.innerHTML = sourceSvg.innerHTML;
      icon.setAttribute('viewBox', sourceSvg.getAttribute('viewBox') || '0 0 24 24');
    };

    const syncButtons = () => {
      const fillActive = ['fill', 'fill-erase', 'fill-pattern', 'fill-pattern-erase'].includes(this.activeTool);
      const shapeActive = `${this.activeTool}`.startsWith('shape-');
      toolButtons.forEach((btn) => {
        if (btn.dataset.tool === 'fill') {
          btn.classList.toggle('active', fillActive);
          btn.setAttribute('aria-pressed', fillActive ? 'true' : 'false');
        } else if (btn.dataset.tool === 'shape') {
          btn.classList.toggle('active', shapeActive);
          btn.setAttribute('aria-pressed', shapeActive ? 'true' : 'false');
        } else {
          btn.classList.toggle('active', btn.dataset.tool === this.activeTool);
          btn.setAttribute('aria-pressed', btn.dataset.tool === this.activeTool ? 'true' : 'false');
        }
      });
      scissorButtons.forEach((btn) => {
        btn.classList.toggle('active', btn.dataset.scissor === this.scissorMode);
      });
      penButtons.forEach((btn) => {
        btn.classList.toggle('active', btn.dataset.pen === this.penMode);
      });
      fillButtons.forEach((btn) => {
        const v = btn.dataset.fill;
        btn.classList.toggle('active',
          (v === 'erase'         && this.activeTool === 'fill-erase') ||
          (v === 'pattern'       && this.activeTool === 'fill-pattern') ||
          (v === 'pattern-erase' && this.activeTool === 'fill-pattern-erase')
        );
      });
      shapeButtons.forEach((btn) => {
        btn.classList.toggle('active', btn.dataset.shape === this.shapeMode && shapeActive);
      });
    };

    this.setActiveTool = (tool, options = {}) => {
      if (!tool) return;
      const { temporary = false } = options;
      const prevTool = this.activeTool;
      this.activeTool = tool;
      if (!temporary) {
        SETTINGS.activeTool = tool;
        this.previousTool = tool;
      }
      if (`${tool}`.startsWith('shape-')) {
        const mode = tool.slice('shape-'.length);
        this.shapeMode = mode;
        if (!temporary) SETTINGS.shapeMode = mode;
        updateToolIcon('shape', mode);
      }
      // Remember the active fill variant so the paint-bucket parent both shows
      // its icon and re-invokes it on a short click (session-only — this.fillMode
      // and activeTool are never persisted, so a reload reverts to solid fill).
      if (`${tool}` === 'fill' || `${tool}`.startsWith('fill-')) {
        this.fillMode = fillModeFromTool(tool);
        updateToolIcon('fill', this.fillMode);
      }
      // TUX-030: a real (non-temporary) tool change commits a draw-purpose Pen draft of 2+ anchors
      // instead of discarding it (Illustrator parity). Space-pan / Alt switches are temporary and
      // must not commit.
      if (!temporary && tool !== 'pen') {
        const pr = this.app.renderer;
        if (pr && pr.penDraft && pr.penPurpose === 'draw' && (pr.penDraft.anchors || []).length >= 2) pr.commitPenPath();
      }
      if (this.app.renderer?.setTool) this.app.renderer.setTool(tool);
      syncButtons();
      Vectura.UI.ToolDrawer?.syncRailState?.();
      // Synchronous tool-change signal (hint bar, empty-canvas onboarding): the first canvas gesture
      // after a tool switch must not land on a stale overlay waiting for its next poll.
      try { document.dispatchEvent(new CustomEvent('vectura:tool-changed', { detail: { tool, temporary } })); } catch (_) { /* defensive */ }
      const isPatternFillTool = (t) => t === 'fill-pattern' || t === 'fill-pattern-erase';
      const isPaintBucketTool = (t) => t === 'fill' || t === 'fill-erase';
      if (isPatternFillTool(tool) || isPatternFillTool(prevTool) ||
          isPaintBucketTool(tool) || isPaintBucketTool(prevTool)) {
        this.buildControls?.();
      }
    };

    this.setShapeMode = (mode) => {
      if (!mode) return;
      this.shapeMode = mode;
      SETTINGS.shapeMode = mode;
      updateToolIcon('shape', mode);
      syncButtons();
    };

    this.setScissorMode = (mode) => {
      if (!mode) return;
      this.scissorMode = mode;
      SETTINGS.scissorMode = mode;
      if (this.app.renderer?.setScissorMode) this.app.renderer.setScissorMode(mode);
      updateToolIcon('scissor', this.scissorMode);
      syncButtons();
    };

    this.setPenMode = (mode) => {
      if (!mode) return;
      this.penMode = mode;
      SETTINGS.penMode = mode;
      if (this.app.renderer?.setPenMode) this.app.renderer.setPenMode(mode);
      updateToolIcon('pen', this.penMode);
      syncButtons();
    };

    const cycleMode = (current, modes) => {
      if (!modes.length) return current;
      const idx = modes.indexOf(current);
      const nextIndex = idx === -1 ? 0 : (idx + 1) % modes.length;
      return modes[nextIndex];
    };

    this.cycleToolSubmode = (tool) => {
      if (tool === 'scissor') {
        const next = cycleMode(this.scissorMode, scissorModes);
        this.setScissorMode(next);
        this.setActiveTool('scissor');
        return;
      }
      if (tool === 'pen') {
        const next = cycleMode(this.penMode, penModes);
        this.setPenMode(next);
        this.setActiveTool('pen');
      }
    };

    toolButtons.forEach((btn) => {
      if (btn.dataset.tool === 'scissor') return;
      if (btn.dataset.tool === 'shape') return;
      btn.onclick = () => {
        const tool = btn.dataset.tool;
        this.setActiveTool(tool);
      };
    });
    scissorButtons.forEach((btn) => {
      btn.onclick = () => {
        const mode = btn.dataset.scissor;
        this.setActiveTool('scissor');
        this.setScissorMode(mode);
      };
    });
    penButtons.forEach((btn) => {
      btn.onclick = () => {
        const mode = btn.dataset.pen;
        this.setActiveTool('pen');
        this.setPenMode(mode);
      };
    });
    shapeButtons.forEach((btn) => {
      btn.onclick = () => {
        const mode = btn.dataset.shape;
        this.setActiveTool(shapeToolFromMode(mode));
      };
    });
    fillButtons.forEach((btn) => {
      btn.onclick = () => {
        const mode = btn.dataset.fill;
        if (mode === 'erase')           this.setActiveTool('fill-erase');
        else if (mode === 'pattern')    this.setActiveTool('fill-pattern');
        else if (mode === 'pattern-erase') this.setActiveTool('fill-pattern-erase');
      };
    });

    // Returns which side of the button the submenu should open toward,
    // based on toolbar dock state or floating position.
    const computeMenuDir = (button) => {
      const tb = button.closest('#tool-bar');
      if (!tb) return 'right';
      if (tb.classList.contains('toolbar-docked-bottom')) return 'above';
      if (tb.classList.contains('toolbar-docked-top'))    return 'below';
      if (tb.classList.contains('toolbar-docked-right'))  return 'left';
      if (tb.classList.contains('toolbar-docked-left'))   return 'right';
      // Floating: open toward whichever axis has more space.
      const tr = tb.getBoundingClientRect();
      const isHoriz = tr.width > tr.height;
      if (isHoriz) return tr.top > window.innerHeight / 2 ? 'above' : 'below';
      return tr.left > window.innerWidth / 2 ? 'left' : 'right';
    };

    // Positions a portal menu next to its button, clamped to the viewport (shared ToolPopover.place).
    const positionMenu = (menu, button, dir, opts = {}) => {
      menu.style.visibility = 'hidden';
      menu.classList.add('open');
      placeToolPopover(menu, button, { dir, touch: !!opts.touch });
      if (!opts.touch) menu.classList.remove('open');
      menu.style.visibility = '';
    };

    // Syncs the data-submenu-dir attribute on every submenu button in the
    // toolbar so the directional chevron arrow always points toward the menu.
    const updateAllSubmenuDirs = (tb) => {
      tb.querySelectorAll('.tool-btn[data-has-submenu]').forEach((btn) => {
        btn.dataset.submenuDir = computeMenuDir(btn);
      });
    };

    const initSubtoolMenu = (config) => {
      const { button, menu, buttons, onActivate, onSelect, isGroupActive } = config;
      if (!button || !menu) return;
      let holdTimer = null;
      let menuOpen = false;
      let hoverBtn = null;

      // Portal the submenu into document.body so .tool-bar's overflow:hidden
      // cannot clip it. Inline position:fixed + computed coords on open.
      menu.style.position = 'fixed';
      document.body.appendChild(menu);

      // TUX-014: rows get a visible text label (shown on coarse pointers only, by CSS) built from
      // the row title, plus an aria-label when missing. The markup builder is not ours to edit.
      buttons.forEach((sub) => {
        const name = (sub.getAttribute('title') || sub.getAttribute('aria-label') || '').trim();
        if (!name) return;
        if (!sub.getAttribute('aria-label')) sub.setAttribute('aria-label', name);
        if (!sub.querySelector('.tool-sub-label')) {
          const label = document.createElement('span');
          label.className = 'tool-sub-label';
          label.textContent = name;
          sub.appendChild(label);
        }
      });

      const setHover = (btn) => {
        if (hoverBtn === btn) return;
        hoverBtn = btn || null;
        buttons.forEach((sub) => sub.classList.toggle('hover', sub === hoverBtn));
      };
      const openMenu = (e, opts = {}) => {
        menuOpen = true;
        const dir = computeMenuDir(button);
        button.dataset.submenuDir = dir;
        positionMenu(menu, button, dir, opts);
        menu.classList.add('open');
        setHover(null);
        if (e) {
          const target = document.elementFromPoint(e.clientX, e.clientY);
          const btn = target && target.closest ? target.closest('.tool-sub-btn') : null;
          setHover(btn);
        }
      };
      const closeMenu = () => {
        menuOpen = false;
        menu.classList.remove('open');
        setHover(null);
      };

      button.addEventListener('pointerdown', (e) => {
        if (isFinger(e)) return; // touch / pen: bindTouchMenu below
        if (e.button !== 0) return;
        e.preventDefault();
        if (holdTimer) window.clearTimeout(holdTimer);
        holdTimer = window.setTimeout(() => {
          holdTimer = null;
          openMenu(e);
        }, tsm().HOLD_MS);
      });

      // A cancelled touch (system gesture, palm rejection) must not open the menu later.
      button.addEventListener('pointercancel', () => {
        if (holdTimer) {
          window.clearTimeout(holdTimer);
          holdTimer = null;
        }
      });

      document.addEventListener('pointermove', (e) => {
        if (!menuOpen) return;
        const target = document.elementFromPoint(e.clientX, e.clientY);
        const btn = target && target.closest ? target.closest('.tool-sub-btn') : null;
        setHover(btn);
      });

      document.addEventListener('pointerup', (e) => {
        if (isFinger(e)) return;
        if (holdTimer) {
          window.clearTimeout(holdTimer);
          holdTimer = null;
          if (onActivate) onActivate();
          return;
        }
        if (!menuOpen) return;
        const target = document.elementFromPoint(e.clientX, e.clientY);
        const btn = target && target.closest ? target.closest('.tool-sub-btn') : null;
        if (btn && onSelect) onSelect(btn);
        closeMenu();
      });

      document.addEventListener('pointerdown', (e) => {
        if (!menuOpen) return;
        if (menu.contains(e.target) || button.contains(e.target)) return;
        closeMenu();
      });

      const touchCtl = bindTouchMenu({
        button,
        getMenu: () => menu,
        rowSel: '.tool-sub-btn',
        holdMs: tsm().HOLD_MS,
        isGroupActive: () => (isGroupActive ? !!isGroupActive() : false),
        isOpen: () => menu.classList.contains('open'),
        open: (s) => openMenu(null, { touch: true, press: s }),
        close: closeMenu,
        onActivate: () => { if (onActivate) onActivate(); },
        selectRow: (btn) => { if (onSelect) onSelect(btn); },
        hover: setHover,
      });
      touchCtl.bindMenu(menu);
    };

    initSubtoolMenu({
      button: scissorButton,
      menu: scissorMenu,
      buttons: scissorButtons,
      isGroupActive: () => this.activeTool === 'scissor',
      onActivate: () => this.setActiveTool('scissor'),
      onSelect: (btn) => {
        const mode = btn.dataset.scissor;
        this.setActiveTool('scissor');
        this.setScissorMode(mode);
      },
    });

    initSubtoolMenu({
      button: penButton,
      menu: penMenu,
      buttons: penButtons,
      isGroupActive: () => this.activeTool === 'pen',
      onActivate: () => this.setActiveTool('pen'),
      onSelect: (btn) => {
        const mode = btn.dataset.pen;
        this.setActiveTool('pen');
        this.setPenMode(mode);
      },
    });

    initSubtoolMenu({
      button: fillButton,
      menu: fillMenu,
      buttons: fillButtons,
      // Short click re-invokes the last-picked fill variant (defaults to solid
      // fill before any child is chosen, and after the F shortcut resets it).
      isGroupActive: () => String(this.activeTool).startsWith('fill'),
      onActivate: () => this.setActiveTool(fillToolFromMode(this.fillMode)),
      onSelect: (btn) => {
        if (btn.dataset.fill === 'erase')         this.setActiveTool('fill-erase');
        else if (btn.dataset.fill === 'pattern')       this.setActiveTool('fill-pattern');
        else if (btn.dataset.fill === 'pattern-erase') this.setActiveTool('fill-pattern-erase');
      },
    });

    initSubtoolMenu({
      button: shapeButton,
      menu: shapeMenu,
      buttons: shapeButtons,
      isGroupActive: () => String(this.activeTool).startsWith('shape'),
      onActivate: () => this.setActiveTool(shapeToolFromMode(this.shapeMode)),
      onSelect: (btn) => {
        const mode = btn.dataset.shape;
        this.setActiveTool(shapeToolFromMode(mode));
      },
    });

    if (lightSourceBtn) {
      lightSourceBtn.onclick = () => this.startLightSourcePlacement();
    }

    this.setActiveTool(this.activeTool);
    this.setScissorMode(this.scissorMode);
    this.setPenMode(this.penMode);
    this.setShapeMode(this.shapeMode);
    syncButtons();

    if (this.app.renderer) {
      this.app.renderer.onPenComplete = (payload) => this.createManualLayerFromPath(payload);
      this.app.renderer.onShapeComplete = (payload) => this.createManualLayerFromPath(payload);
      this.app.renderer.onScissor = (payload) => this.applyScissor(payload);
      // TUX-045: a completed or cancelled shape ends one-shot latches only; a locked task stays on.
      this.app.renderer.onClearTransientModifiers = () => {
        window.Vectura.InputModifiers?.consumeOneShot();
      };
      this.app.renderer.onAlgoDrawComplete = ({ algoType, rect }) => {
        if (this.app.pushHistory) this.app.pushHistory();
        const id = this.app.engine.addLayer(algoType);
        const layer = this.getLayerById?.(id);
        if (layer && rect.w > 10 && rect.h > 10) {
          const bounds = this.app.renderer.getLayerBounds(layer);
          const lw = bounds ? bounds.maxX - bounds.minX : 0;
          const lh = bounds ? bounds.maxY - bounds.minY : 0;
          if (bounds && lw > 0 && lh > 0) {
            const oldScaleX = layer.params.scaleX ?? 1;
            const oldScaleY = layer.params.scaleY ?? 1;
            const newScaleX = oldScaleX * rect.w / lw;
            const newScaleY = oldScaleY * rect.h / lh;
            const cLocalX = (bounds.minX + bounds.maxX) / 2;
            const cLocalY = (bounds.minY + bounds.maxY) / 2;
            layer.params.scaleX = newScaleX;
            layer.params.scaleY = newScaleY;
            layer.params.posX = (rect.x + rect.w / 2) - bounds.origin.x - cLocalX * rect.w / lw;
            layer.params.posY = (rect.y + rect.h / 2) - bounds.origin.y - cLocalY * rect.h / lh;
            this.app.engine.generate(id);
          }
        }
        if (layer) this.rememberDrawableLayerType?.(layer);
        if (this.app.renderer) this.app.renderer.setSelection([id], id);
        this.renderLayers();
        this.app.render();
        this.setActiveTool?.('select');
      };
      this.app.renderer.onDirectEditStart = () => {
        if (this.app.pushHistory) this.app.pushHistory();
      };
      this.app.renderer.onDirectEditAbort = () => {
        if (this.app.cancelLastHistory) this.app.cancelLastHistory();
        this.renderLayers();
        this.buildControls();
        this.updateFormula();
        this.app.render();
      };
      this.app.renderer.onDirectEditCommit = () => {
        this.renderLayers();
        this.buildControls();
        this.updateFormula();
        this.app.render();
      };
      // Double-click on a Live Corner widget → anchored Corners dialog
      // (corner style + radius).
      this.app.renderer.onCornerDialogRequest = (payload) => {
        const modes = window.Vectura.UI?.ContextBarModes;
        if (modes?.enterCorners) modes.enterCorners(payload, { app: this.app, renderer: this.app.renderer });
      };
    }

    // ── algo-draw press-and-hold picker ─────────────────────────
    const algoDrawBtn = toolbar.querySelector('.tool-btn[data-tool="algo-draw"]');
    if (algoDrawBtn) {
      algoDrawBtn.setAttribute('data-has-submenu', 'true');
      const _ALGO_PICK_LIST = (() => {
        const shared = window.Vectura.UI?.utils?.getDrawableAlgorithmOptions?.();
        if (Array.isArray(shared) && shared.length) return shared;
        const defaults = window.Vectura.ALGO_DEFAULTS || {};
        return Object.keys(defaults)
          .filter((type) => defaults[type] && !defaults[type].hidden)
          .map((type) => ({ type, label: defaults[type]?.label || type, is3d: !!defaults[type]?.is3d }))
          .sort((a, b) => a.label.localeCompare(b.label));
      })();
      let _algoPickerTimer = null;
      let algoTouch = null;
      const hideAlgoPicker = () => {
        const el = document.getElementById('algo-draw-picker');
        if (el) el.classList.add('hidden');
      };
      const pickAlgo = (t) => {
        if (this.app.renderer) this.app.renderer.algoDraftType = t;
        updateAlgoDrawIcon(t);
        algoDrawBtn.title = `Draw Algorithm: ${t}`;
        hideAlgoPicker();
        this.setActiveTool?.('algo-draw');
      };
      const _buildAlgoPickerPopup = () => {
        let el = document.getElementById('algo-draw-picker');
        if (!el) {
          el = document.createElement('div');
          el.id = 'algo-draw-picker';
          el.className = 'algo-draw-picker hidden';
          {
            const renderItem = ({ type, label }) =>
              `<div class="algo-pick-item" data-algo-type="${type}">` +
              `<span class="lvl-algo-sub-ico" style="color:${this._algoMenuColor?.(type) ?? 'currentColor'}">${(this._LVL_I?.[type] ?? this._LVL_I?.grid)?.() ?? ''}</span>${label}</div>`;
            const groups = window.Vectura.groupAlgorithmsForMenu(_ALGO_PICK_LIST);
            const parts = [];
            groups.forEach((group, gi) => {
              if (!group.items.length) return;
              parts.push(`<div class="algo-group-div${gi ? ' algo-group-sep' : ''}">${group.label}</div>`);
              group.items.forEach((item) => parts.push(renderItem(item)));
            });
            el.innerHTML = parts.join('');
          }
          this._refreshAlgoPickerColors = () => {
            el.querySelectorAll('.algo-pick-item').forEach((item) => {
              const type = item.getAttribute('data-algo-type');
              const ico = item.querySelector('.lvl-algo-sub-ico');
              if (type && ico) ico.style.color = this._algoMenuColor?.(type) ?? 'currentColor';
            });
          };
          el.addEventListener('click', (ev) => {
            const picked = ev.target.closest('.algo-pick-item');
            if (!picked) return;
            pickAlgo(picked.dataset.algoType);
          });
          // TUX-040b: capture-phase pointerdown (utils.onOutsidePointer) so a drag or scroll outside dismisses too.
          window.Vectura.UI.utils.onOutsidePointer(document, (t) => !!(t && (el.contains(t) || algoDrawBtn.contains(t))), () => {
            if (!el.classList.contains('hidden')) el.classList.add('hidden');
          });
          document.body.appendChild(el);
        }
        algoTouch?.bindMenu(el);
        return el;
      };
      const updateAlgoDrawIcon = (type) => {
        const icon = algoDrawBtn.querySelector('.tool-icon');
        if (!icon) return;
        const srcStr = (this._LVL_I?.[type] ?? this._LVL_I?.wavetable)?.();
        if (!srcStr) return;
        const tmp = document.createElement('div');
        tmp.innerHTML = srcStr;
        const srcSvg = tmp.querySelector('svg');
        if (!srcSvg) return;
        icon.innerHTML = srcSvg.innerHTML;
        for (const attr of ['viewBox', 'fill', 'stroke', 'stroke-width', 'stroke-linecap', 'stroke-linejoin']) {
          const v = srcSvg.getAttribute(attr);
          if (v) icon.setAttribute(attr, v);
        }
      };
      // Shared by the long-press on the rail slot and the All Tools drawer (TUX-013: the slot is
      // hidden on phones, so the drawer item opens the picker). `anchor` positions the popup;
      // no anchor (the drawer route) or a box-less one centres it in the viewport, clear of the rail.
      const showAlgoPicker = (anchor, opts = {}) => {
        const popup = _buildAlgoPickerPopup();
        const r = anchor ? anchor.getBoundingClientRect() : { width: 0, height: 0 };
        const hasBox = r.width > 0 && r.height > 0;
        const dir = hasBox ? computeMenuDir(anchor) : 'center';
        if (anchor === algoDrawBtn) algoDrawBtn.dataset.submenuDir = dir;
        const touch = opts.touch ?? !!(G.matchMedia && G.matchMedia('(pointer: coarse)').matches);
        // Measure while hidden, then position, then reveal.
        popup.style.visibility = 'hidden';
        popup.classList.remove('hidden');
        placeToolPopover(popup, hasBox ? anchor : null, { dir, touch });
        popup.style.visibility = '';
      };
      this._openAlgoPicker = showAlgoPicker;
      algoDrawBtn.addEventListener('pointerdown', (e) => {
        if (isFinger(e)) return; // touch / pen: algoTouch below
        algoDrawBtn.setPointerCapture?.(e.pointerId);
        _algoPickerTimer = setTimeout(() => showAlgoPicker(algoDrawBtn, { touch: false }), tsm().ALGO_HOLD_MS);
      });
      algoDrawBtn.addEventListener('pointerup', (e) => {
        if (isFinger(e)) return;
        clearTimeout(_algoPickerTimer);
        const popup = document.getElementById('algo-draw-picker');
        if (popup && !popup.classList.contains('hidden')) {
          const hit = document.elementFromPoint(e.clientX, e.clientY);
          const picked = hit?.closest('.algo-pick-item');
          if (picked) pickAlgo(picked.dataset.algoType);
        }
      });
      algoDrawBtn.addEventListener('pointercancel', () => clearTimeout(_algoPickerTimer));
      algoTouch = bindTouchMenu({
        button: algoDrawBtn,
        getMenu: () => document.getElementById('algo-draw-picker'),
        rowSel: '.algo-pick-item',
        holdMs: tsm().ALGO_HOLD_MS,
        isGroupActive: () => this.activeTool === 'algo-draw',
        isOpen: () => {
          const el = document.getElementById('algo-draw-picker');
          return !!el && !el.classList.contains('hidden');
        },
        open: () => showAlgoPicker(algoDrawBtn, { touch: true }),
        close: hideAlgoPicker,
        onActivate: () => this.setActiveTool?.('algo-draw'),
        selectRow: (row) => pickAlgo(row.dataset.algoType),
      });
      updateAlgoDrawIcon('wavetable');
    }

    this._updateAllSubmenuDirs = () => updateAllSubmenuDirs(toolbar);
    initRailPriority.call(this, toolbar);
    initToolBarDock.call(this, toolbar);
    // All Tools drawer (TLD-1/2): overflow "…" affordance + inventory drawer.
    // Self-contained module; optional-chained so a missing/late load no-ops.
    Vectura.UI.ToolDrawer?.attach?.(this);
    requestAnimationFrame(() => this._updateAllSubmenuDirs?.());
  }

  // TUX-013: priority-plus rail. In the static one-row layouts (phone, and tablet on
  // a coarse pointer) tool slots that are not in Vectura.TOOL_RAIL for the layout class
  // get `.rail-overflowed` (CSS hides them; DOM stays for shortcuts and the drawer
  // cross-highlight). Other layouts clear the class. Never touches inline position.
  function railLayoutKey() {
    const cl = document.body.classList;
    if (cl.contains('phone-layout')) return 'phone';
    if (cl.contains('tablet-layout') && cl.contains('touch-ui')) return 'tablet';
    if (cl.contains('touch-ui')) return 'touchWide';
    return null;
  }

  function applyRailPriority(toolbar) {
    const key = railLayoutKey();
    const rail = (G.Vectura && G.Vectura.TOOL_RAIL) || {};
    const keep = key && Array.isArray(rail[key]) ? new Set(rail[key]) : null;
    Array.from(toolbar.children).forEach((child) => {
      const btn = child.matches('.tool-btn[data-tool]') ? child : child.querySelector(':scope > .tool-btn[data-tool]');
      if (!btn) return;
      const off = !!keep && !keep.has(btn.dataset.tool);
      child.classList.toggle('rail-overflowed', off);
    });
    G.Vectura?.UI?.ToolDrawer?.syncRailState?.();
  }

  function initRailPriority(toolbar) {
    const run = () => applyRailPriority(toolbar);
    this._applyRailPriority = run;
    run();
    // Run before any mobile-layout early return elsewhere: layout changes arrive here.
    window.addEventListener('resize', run);
    window.addEventListener('vectura:layoutchange', run);
    // workspace.expandPanes (Reset View on a fine pointer) strips the layout classes without
    // firing layoutchange; re-evaluate whenever the body class list changes.
    if (typeof MutationObserver === 'function') {
      let last = document.body.className;
      new MutationObserver(() => {
        if (document.body.className === last) return;
        last = document.body.className;
        run();
      }).observe(document.body, { attributes: true, attributeFilter: ['class'] });
    }
  }

  const DOCK_CLASSES = ['toolbar-docked-left', 'toolbar-docked-right', 'toolbar-docked-top', 'toolbar-docked-bottom'];

  function initToolBarDock(toolbar) {
    const SETTINGS = (G.Vectura && G.Vectura.SETTINGS) || {};
    const shell = toolbar.closest('.workspace-shell') || toolbar.parentElement;
    const viewport = document.getElementById('viewport-container');
    if (!shell || !viewport) return;

    // ── Inject drag handle ──────────────────────────────────────
    const handle = document.createElement('div');
    handle.className = 'toolbar-drag-handle';
    handle.setAttribute('aria-label', 'Drag toolbar');
    handle.title = 'Drag to move';
    handle.innerHTML = '<svg class="handle-horiz" width="14" height="8" viewBox="0 0 14 8" fill="currentColor" aria-hidden="true">'
      + '<circle cx="2.5" cy="2" r="1.2"/><circle cx="7" cy="2" r="1.2"/><circle cx="11.5" cy="2" r="1.2"/>'
      + '<circle cx="2.5" cy="6" r="1.2"/><circle cx="7" cy="6" r="1.2"/><circle cx="11.5" cy="6" r="1.2"/>'
      + '</svg>'
      + '<svg class="handle-vert" width="8" height="14" viewBox="0 0 8 14" fill="currentColor" aria-hidden="true">'
      + '<circle cx="2" cy="2.5" r="1.2"/><circle cx="6" cy="2.5" r="1.2"/>'
      + '<circle cx="2" cy="7" r="1.2"/><circle cx="6" cy="7" r="1.2"/>'
      + '<circle cx="2" cy="11.5" r="1.2"/><circle cx="6" cy="11.5" r="1.2"/>'
      + '</svg>';
    toolbar.prepend(handle);

    // ── Inject footer (pin + home + rotate + pop-out) at bottom of toolbar ──
    const footer = document.createElement('div');
    footer.className = 'toolbar-footer';
    footer.innerHTML =
      '<button class="toolbar-pin-btn" type="button" title="Lock toolbar position" aria-label="Lock toolbar position" aria-pressed="false">'
      + '<svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'
      + '<line x1="12" y1="17" x2="12" y2="22"/>'
      + '<path d="M5 17h14v-1.76a2 2 0 0 0-1.11-1.79l-1.78-.9A2 2 0 0 1 15 10.76V6h1a2 2 0 0 0 0-4H8a2 2 0 0 0 0 4h1v4.76a2 2 0 0 1-1.11 1.79l-1.78.9A2 2 0 0 0 5 15.24Z"/>'
      + '</svg></button>'
      + '<button class="toolbar-home-btn" type="button" title="Reset toolbar position" aria-label="Reset toolbar position">'
      + '<svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'
      + '<path d="M3 11l9-8 9 8"/><path d="M5 10v10h14V10"/>'
      + '</svg></button>'
      + '<button class="toolbar-rotate-btn" type="button" title="Rotate toolbar orientation" aria-label="Rotate toolbar orientation" aria-pressed="false">'
      + '<svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'
      + '<path d="M21 12a9 9 0 1 1-3.5-7.1"/><polyline points="21 3 21 9 15 9"/>'
      + '</svg></button>'
      + '<button class="toolbar-popout-btn" type="button" title="Pop out toolbar" aria-label="Restore floating toolbar">'
      + '<svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'
      + '<polyline points="15 3 21 3 21 9"/><polyline points="9 21 3 21 3 15"/>'
      + '<line x1="21" y1="3" x2="14" y2="10"/><line x1="3" y1="21" x2="10" y2="14"/>'
      + '</svg></button>';
    toolbar.appendChild(footer); // appended last so it sits at the bottom

    // ── Inject snap zones into viewport-container ───────────────
    ['left', 'right', 'top', 'bottom'].forEach((side) => {
      const zone = document.createElement('div');
      zone.className = `toolbar-snap-zone toolbar-snap-zone-${side}`;
      zone.dataset.dock = side;
      viewport.appendChild(zone);
    });

    const pinBtn    = footer.querySelector('.toolbar-pin-btn');
    const homeBtn   = footer.querySelector('.toolbar-home-btn');
    const rotateBtn = footer.querySelector('.toolbar-rotate-btn');
    const popoutBtn = footer.querySelector('.toolbar-popout-btn');

    // anchor used to restore toolbar to its original position in shell after bottom-dock
    const toolbarAnchor = toolbar.nextSibling;

    // ── Helpers ─────────────────────────────────────────────────
    const getCurrentDock = () => {
      for (const cls of DOCK_CLASSES) {
        if (toolbar.classList.contains(cls)) return cls.replace('toolbar-docked-', '');
      }
      return null;
    };

    const clearDockPadding = () => {
      ['Left', 'Right', 'Top', 'Bottom'].forEach((s) => { viewport.style['padding' + s] = ''; });
      shell.style.removeProperty('--toolbar-dock-top-h');
    };

    const applyDockPadding = (side) => {
      const r = toolbar.getBoundingClientRect();
      clearDockPadding();
      if (side === 'left')   viewport.style.paddingLeft   = r.width  + 'px';
      if (side === 'right')  viewport.style.paddingRight  = r.width  + 'px';
      if (side === 'top')    viewport.style.paddingTop    = r.height + 'px';
      if (side === 'top')    shell.style.setProperty('--toolbar-dock-top-h', r.height + 'px');
      if (side === 'bottom') viewport.style.paddingBottom = r.height + 'px';
    };

    // TUX-005: the floating rail lives in shell coordinates but must stay inside #viewport-container, so
    // taller touch chrome (header, bottom pane header, safe-area insets) never lets it overlap them.
    const floatBounds = () => {
      const sr = shell.getBoundingClientRect();
      const vr = viewport.getBoundingClientRect();
      if (!(vr.height > 0)) return { minX: 0, minY: 0, maxX: sr.width, maxY: sr.height };
      return {
        minX: 0,
        minY: Math.max(0, vr.top - sr.top),
        maxX: sr.width,
        maxY: Math.min(sr.height, vr.bottom - sr.top),
      };
    };

    const clampFloat = (x, y) => {
      const tw = toolbar.offsetWidth  || 46;
      const th = toolbar.offsetHeight || 100;
      const b = floatBounds();
      return {
        x: Math.max(b.minX, Math.min(b.maxX - tw, x)),
        y: Math.max(b.minY, Math.min(b.maxY - th, y)),
      };
    };

    const restoreToShell = () => {
      if (toolbar.parentElement !== shell) {
        shell.insertBefore(toolbar, toolbarAnchor);
      }
    };

    const setFloat = (rawX, rawY) => {
      restoreToShell();
      // Strip dock classes and reset inline dimensions before measuring offsetHeight
      // so defaultY is computed against the toolbar's natural floating size, not the
      // docked 100%-height value.
      toolbar.classList.remove(...DOCK_CLASSES);
      ['position', 'transform', 'left', 'top', 'right', 'bottom', 'width', 'height']
        .forEach((p) => { toolbar.style[p] = ''; });
      const defaultX = 10;
      const fb = floatBounds();
      const defaultY = Math.round((fb.minY + fb.maxY) / 2 - (toolbar.offsetHeight || 150) / 2);
      const { x, y } = clampFloat(rawX ?? defaultX, rawY ?? defaultY);
      toolbar.style.position  = 'absolute';
      toolbar.style.transform = 'none';
      toolbar.style.left   = x + 'px';
      toolbar.style.top    = y + 'px';
      clearDockPadding();
    };

    const dockToolbar = (side) => {
      // For bottom-dock: move toolbar inside viewport-container so
      // position:absolute bottom:0 sits above the bottom pane, not over it.
      // All other sides stay in the shell.
      if (side !== 'bottom') restoreToShell();
      toolbar.classList.remove(...DOCK_CLASSES);
      ['position', 'transform', 'left', 'top', 'right', 'bottom', 'width', 'height']
        .forEach((p) => { toolbar.style[p] = ''; });
      toolbar.classList.add('toolbar-docked-' + side);
      if (side === 'bottom') viewport.appendChild(toolbar);
      requestAnimationFrame(() => {
        applyDockPadding(side);
        window.dispatchEvent(new Event('resize')); // trigger tutorial highlight reflow
      });
      SETTINGS.toolbarDock = side;
      this.app?.persistPreferencesDebounced?.();
      requestAnimationFrame(() => this._updateAllSubmenuDirs?.());
    };

    // TUX-014: public re-dock entry (used by tests and the placement check); keeps the chevrons in sync.
    this.setToolbarDock = (side) => {
      if (!DOCK_CLASSES.includes('toolbar-docked-' + side)) return;
      dockToolbar(side);
      this._updateAllSubmenuDirs?.();
    };

    const undockToFloat = () => {
      setFloat(null, null); // restoreToShell() called inside setFloat
      SETTINGS.toolbarDock = null;
      this.app?.persistPreferencesDebounced?.();
      window.dispatchEvent(new Event('resize')); // trigger tutorial highlight reflow
      requestAnimationFrame(() => this._updateAllSubmenuDirs?.());
    };

    const updateSnapPreview = (snap) => {
      viewport.querySelectorAll('.toolbar-snap-zone').forEach((z) => {
        z.classList.toggle('snap-active', z.dataset.dock === snap);
      });
    };

    // Phone/tablet mobile-layout anchors the toolbar to the top of the screen
    // via `body.mobile-layout #tool-bar { position: static; order: 1 }` in the
    // flex-column shell. Inline-style float/dock would override that and push
    // the bar off-screen — defer to CSS in mobile-layout. Stay resilient to
    // resizes across the breakpoint by re-clearing in the resize handler.
    const isMobileLayout = () => document.body.classList.contains('mobile-layout');
    // TUX-016: primary coarse pointer (same signal as body.touch-ui). Not isTouchCapable():
    // that is true on any touch-screen laptop. On a coarse pointer the pin footer does not
    // render, so a persisted lock is ignored (the preference itself is kept for desktop).
    const isCoarse = () => !!(window.matchMedia && window.matchMedia('(pointer: coarse)').matches);
    const clearInlineLayout = () => {
      toolbar.classList.remove(...DOCK_CLASSES);
      ['position', 'transform', 'left', 'top', 'right', 'bottom', 'width', 'height']
        .forEach((p) => { toolbar.style[p] = ''; });
      clearDockPadding();
    };

    // ── Restore saved state ──────────────────────────────────────
    if (isMobileLayout()) {
      clearInlineLayout();
    } else {
      if (SETTINGS.toolbarHorizontal) {
        toolbar.classList.add('toolbar-floating-horizontal');
        rotateBtn.classList.add('active');
        rotateBtn.setAttribute('aria-pressed', 'true');
      }
      if (SETTINGS.toolbarDock) {
        dockToolbar(SETTINGS.toolbarDock);
      } else {
        setFloat(SETTINGS.toolbarX, SETTINGS.toolbarY);
      }
      if (SETTINGS.toolbarLocked && !isCoarse()) {
        toolbar.classList.add('toolbar-locked');
        pinBtn.classList.add('active');
        pinBtn.setAttribute('aria-pressed', 'true');
      }
    }

    // ── Drag ─────────────────────────────────────────────────────
    const SNAP_THRESHOLD = 48;
    let isDragging = false;
    let startClientX, startClientY, startLeft, startTop, currentSnap, dragPointerId;

    handle.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return;
      // Anchored rail (mobile-layout) cannot be dragged: an inline float would push it off-screen.
      if (isMobileLayout()) return;
      if (isDragging && e.pointerId !== dragPointerId) return; // a second finger
      if (toolbar.classList.contains('toolbar-locked') && !isCoarse()) return;
      if (getCurrentDock()) {
        // Float-mode dimensions differ from the docked ones (esp. top/bottom
        // dock, where the bar is horizontal and the handle sits on its left
        // edge). Switch to float, then anchor the handle directly under the
        // cursor — un-clamped, so undocking near a viewport edge can't yank
        // the bar away from the user's grip.
        restoreToShell();
        toolbar.classList.remove(...DOCK_CLASSES);
        ['position', 'transform', 'left', 'top', 'right', 'bottom', 'width', 'height']
          .forEach((p) => { toolbar.style[p] = ''; });
        toolbar.style.position = 'absolute';
        toolbar.style.transform = 'none';
        clearDockPadding();
        const sr = shell.getBoundingClientRect();
        const tw = toolbar.offsetWidth || 46;
        const handleH = handle.offsetHeight || 14;
        toolbar.style.left = (e.clientX - sr.left - tw / 2) + 'px';
        toolbar.style.top  = (e.clientY - sr.top  - handleH / 2) + 'px';
        SETTINGS.toolbarDock = null;
        this.app?.persistPreferencesDebounced?.();
        // Note: no `window.resize` dispatch here. The resize handler below
        // re-clamps the floating toolbar, which would yank the freshly
        // cursor-anchored position back inside the viewport (visible esp.
        // when undocking from the bottom edge). Tutorial-highlight reflow
        // happens at pointerup when the drag settles.
        requestAnimationFrame(() => this._updateAllSubmenuDirs?.());
      }
      isDragging    = true;
      dragPointerId = e.pointerId;
      handle.setPointerCapture(e.pointerId);
      startClientX  = e.clientX;
      startClientY  = e.clientY;
      startLeft     = parseFloat(toolbar.style.left) || 0;
      startTop      = parseFloat(toolbar.style.top)  || 0;
      currentSnap   = null;
      e.preventDefault();
    });

    handle.addEventListener('pointermove', (e) => {
      if (!isDragging || e.pointerId !== dragPointerId) return;
      const dx = e.clientX - startClientX;
      const dy = e.clientY - startClientY;
      toolbar.style.left = (startLeft + dx) + 'px';
      toolbar.style.top  = (startTop  + dy) + 'px';

      // Snap detection: closest toolbar edge vs. viewport-container edges
      const vp = viewport.getBoundingClientRect();
      const tb = toolbar.getBoundingClientRect();
      let snap = null;
      if (tb.left   - vp.left   < SNAP_THRESHOLD) snap = 'left';
      else if (vp.right  - tb.right  < SNAP_THRESHOLD) snap = 'right';
      else if (tb.top    - vp.top    < SNAP_THRESHOLD) snap = 'top';
      else if (vp.bottom - tb.bottom < SNAP_THRESHOLD) snap = 'bottom';
      updateSnapPreview(snap);
      currentSnap = snap;
    });

    // One settle path for pointerup, pointercancel and lostpointercapture: a cancelled or
    // orphaned drag keeps the position reached so far (never a stuck isDragging).
    const endDrag = (e) => {
      if (!isDragging) return;
      if (e && e.pointerId !== undefined && e.pointerId !== dragPointerId) return;
      isDragging = false;
      if (currentSnap) {
        dockToolbar(currentSnap);
      } else {
        // The bar cannot get lost off-screen on touch (no Home button): clamp before persisting.
        const { x: fx, y: fy } = clampFloat(parseFloat(toolbar.style.left) || 0, parseFloat(toolbar.style.top) || 0);
        toolbar.style.left = fx + 'px';
        toolbar.style.top  = fy + 'px';
        SETTINGS.toolbarX = fx;
        SETTINGS.toolbarY = fy;
        this.app?.persistPreferencesDebounced?.();
        this._updateAllSubmenuDirs?.();
      }
      updateSnapPreview(null);
      currentSnap = null;
    };
    handle.addEventListener('pointerup', endDrag);
    handle.addEventListener('pointercancel', endDrag);
    handle.addEventListener('lostpointercapture', endDrag);

    // ── Lock / home / rotate / pop-out ───────────────────────────
    pinBtn.addEventListener('click', () => {
      const locked = toolbar.classList.toggle('toolbar-locked');
      SETTINGS.toolbarLocked = locked;
      pinBtn.classList.toggle('active', locked);
      pinBtn.setAttribute('aria-pressed', String(locked));
      this.app?.persistPreferencesDebounced?.();
    });

    homeBtn.addEventListener('click', () => {
      SETTINGS.toolbarX = null;
      SETTINGS.toolbarY = null;
      SETTINGS.toolbarDock = null;
      setFloat(null, null);
      window.dispatchEvent(new Event('resize'));
      this.app?.persistPreferencesDebounced?.();
      requestAnimationFrame(() => this._updateAllSubmenuDirs?.());
    });

    // Exposed for App.clearSavedPreferences(): reset toolbar to factory layout
    // (float position, unlocked, vertical). Skips persist — caller controls that.
    this.resetToolbarPosition = () => {
      SETTINGS.toolbarX = null;
      SETTINGS.toolbarY = null;
      SETTINGS.toolbarDock = null;
      SETTINGS.toolbarLocked = false;
      SETTINGS.toolbarHorizontal = false;
      toolbar.classList.remove('toolbar-locked', 'toolbar-floating-horizontal');
      pinBtn.classList.remove('active');
      pinBtn.setAttribute('aria-pressed', 'false');
      rotateBtn.classList.remove('active');
      rotateBtn.setAttribute('aria-pressed', 'false');
      setFloat(null, null);
      window.dispatchEvent(new Event('resize'));
      requestAnimationFrame(() => this._updateAllSubmenuDirs?.());
    };

    rotateBtn.addEventListener('click', () => {
      const horizontal = toolbar.classList.toggle('toolbar-floating-horizontal');
      SETTINGS.toolbarHorizontal = horizontal;
      rotateBtn.classList.toggle('active', horizontal);
      rotateBtn.setAttribute('aria-pressed', String(horizontal));
      // If currently floating, re-center to the new natural size; if docked,
      // the orientation only takes effect after undock, so leave layout alone.
      if (!getCurrentDock()) setFloat(null, null);
      this.app?.persistPreferencesDebounced?.();
      requestAnimationFrame(() => this._updateAllSubmenuDirs?.());
    });

    popoutBtn.addEventListener('click', () => {
      SETTINGS.toolbarX = null;
      SETTINGS.toolbarY = null;
      SETTINGS.toolbarDock = null;
      setFloat(null, null);
      window.dispatchEvent(new Event('resize'));
      this.app?.persistPreferencesDebounced?.();
      requestAnimationFrame(() => this._updateAllSubmenuDirs?.());
    });

    // ── Resize: re-clamp float or re-apply dock padding ─────────
    window.addEventListener('resize', () => {
      if (isMobileLayout()) {
        // Crossing into mobile-layout (or already there): hand layout back to
        // the CSS rule so the toolbar stays anchored to the top.
        clearInlineLayout();
        return;
      }
      const dock = getCurrentDock();
      if (dock) {
        requestAnimationFrame(() => applyDockPadding(dock));
      } else if (!toolbar.style.left && !toolbar.style.top) {
        // Returning from mobile-layout: clearInlineLayout() stripped both inline
        // coords and dock classes, so re-apply the saved desktop layout instead
        // of letting parseFloat('') || 0 plant the bar at the origin.
        if (SETTINGS.toolbarDock) {
          dockToolbar(SETTINGS.toolbarDock);
        } else {
          setFloat(SETTINGS.toolbarX, SETTINGS.toolbarY);
        }
      } else {
        const x = parseFloat(toolbar.style.left) || 0;
        const y = parseFloat(toolbar.style.top)  || 0;
        const { x: cx, y: cy } = clampFloat(x, y);
        toolbar.style.left = cx + 'px';
        toolbar.style.top  = cy + 'px';
      }
    });

    // TUX-051: the bottom pane collapsing/expanding (or growing to its 44 px coarse height) resizes the viewport
    // without a window resize, so a floating rail would keep a stale position and overhang the pane. Re-clamp it.
    if (typeof ResizeObserver === 'function') {
      new ResizeObserver(() => {
        if (isMobileLayout() || getCurrentDock() || (!toolbar.style.left && !toolbar.style.top)) return;
        const { x: cx, y: cy } = clampFloat(parseFloat(toolbar.style.left) || 0, parseFloat(toolbar.style.top) || 0);
        toolbar.style.left = cx + 'px';
        toolbar.style.top  = cy + 'px';
      }).observe(viewport);
    }
  }

  // `startLightSourcePlacement` — composes `this.app.renderer` and
  // `this.setActiveTool`. No DEPS needed.
  function startLightSourcePlacement() {
    if (!this.app?.renderer) return;
    this.setActiveTool?.('select');
    this.app.renderer.setLightSourceMode?.(true);
  }

  UI.Toolbar = {
    /**
     * Inject closure-captured legacy ui.js IIFE locals.
     * Idempotent. Called once from the legacy ui.js IIFE.
     * @param {object} deps
     */
    bind(deps) {
      DEPS = deps;
    },
    updateLightSourceTool,
    initToolBar,
    startLightSourcePlacement,
    installOn(proto) {
      proto.updateLightSourceTool = function() { return updateLightSourceTool.call(this); };
      proto.initToolBar = function() { return initToolBar.call(this); };
      proto.startLightSourcePlacement = function() { return startLightSourcePlacement.call(this); };
    },
  };
})();
