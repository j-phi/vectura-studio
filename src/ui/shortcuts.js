/**
 * Vectura shortcuts module (Phase 2 step 5b extraction).
 *
 * Exposes window.Vectura.UI.Shortcuts — keyboard shortcut wiring lifted
 * verbatim from class UI. Includes both the keydown / keyup handlers and
 * the layers-add / filter / search menu wiring that historically lived in
 * the same `bindShortcuts()` body.
 *
 * Methods lifted verbatim from class UI:
 *   - bindShortcuts          (installs keydown/keyup + layer-add menu wiring)
 *   - handleTopMenuShortcut  (returns true when an event matches a top-menu
 *                             accelerator and was dispatched)
 *
 * The legacy UI prototype delegates to this module via 1-line pass-throughs.
 *
 * DI bag: { getEl, SETTINGS, isPrimitiveShapeLayer }.
 *
 * Compile gate at tests/unit/shortcuts-compile.test.js.
 */
(() => {
  const G = (typeof window !== 'undefined' ? window : globalThis);
  const Vectura = G.Vectura = G.Vectura || {};
  const UI = Vectura.UI = Vectura.UI || {};

  let DEPS = null;

  const requireDeps = (name) => {
    if (!DEPS) {
      throw new Error(`Shortcuts.${name} invoked before Shortcuts.bind(deps) — load order broken`);
    }
    return DEPS;
  };

  /**
   * True while any modal overlay holds the screen:
   *   - a Phase-1 UI.overlays.Modal (Dialog/Prompt compose it — e.g. the
   *     confirmAbove "Heavy computation" dialog), via Modal.anyOpen(); or
   *   - the legacy #modal-overlay card (document setup / export / help),
   *     which toggles the 'open' class.
   * Global shortcuts must be suppressed then: the backdrop blocks pointers
   * but Delete/Backspace/Cmd+Z on window would still delete/undo the layer a
   * pending dialog closure references, corrupting the undo stack when the
   * user later clicks Continue.
   */
  const isModalOverlayOpen = () => {
    const overlays = G.Vectura && G.Vectura.UI && G.Vectura.UI.overlays;
    if (overlays?.Modal?.anyOpen?.()) return true;
    if (typeof document === 'undefined') return false;
    const legacy = document.getElementById('modal-overlay');
    return Boolean(legacy && legacy.classList.contains('open'));
  };

  const isStartPageShortcut = (e) => {
    if (!(e.metaKey || e.ctrlKey)) return false;
    const k = (e.key || '').toLowerCase();
    if (e.altKey) return !e.shiftKey && /^Digit[1-8]$/.test(e.code || '');
    if (e.shiftKey) return k === 'h' || e.code === 'KeyH';
    return k === 'n' || k === 'o';
  };

  function handleTopMenuShortcut(e) {
    requireDeps('handleTopMenuShortcut');
    const primary = e.metaKey || e.ctrlKey;
    const key = (e.key || '').toLowerCase();
    // Start Page: Alt+Cmd+1..8 reopen a recent (matched on e.code: Option changes e.key on macOS),
    // Shift+Cmd+H opens the page (or leaves it again when a canvas is live), Cmd+N starts a new canvas.
    if (primary && e.altKey && !e.shiftKey && /^Digit[1-8]$/.test(e.code || '')) {
      this.app?.recents?.openNth?.(Number(e.code.slice(5)) - 1);
      this.setTopMenuOpen(null, false);
      return true;
    }
    if (primary && e.shiftKey && !e.altKey && (key === 'h' || e.code === 'KeyH')) {
      const sp = this.app?.startPage;
      if (!sp) return false;
      if (sp.isOpen() && (this.app.engine?.layers || []).length) sp.hide(); else sp.show();
      this.setTopMenuOpen(null, false);
      return true;
    }
    if (primary && !e.shiftKey && !e.altKey && key === 'n') {
      this.setTopMenuOpen(null, false);
      this.app?.newCanvas?.({ paper: this.app.getNewCanvasPaper?.() }).then((ok) => { if (ok) this.app.startPage?.hide?.({ restoreFocus: false }); });
      return true;
    }
    // Layer Effects: Shift+Option+E applies the last effect. Matched on e.code because on a Mac Option+E
    // makes e.key an accent (the same pattern as Shift+Alt+L). Text fields never reach here.
    if (!e.metaKey && !e.ctrlKey && e.altKey && e.shiftKey && e.code === 'KeyE') {
      this.triggerTopMenuAction('btn-effect-apply-last');
      return true;
    }
    if (primary && !e.shiftKey && !e.altKey && key === 'z') {
      return this.triggerTopMenuAction('btn-undo');
    }
    if (primary && e.shiftKey && !e.altKey && key === 'z') {
      return this.triggerTopMenuAction('btn-redo');
    }
    if (primary && !e.shiftKey && !e.altKey && key === 'y') {
      return this.triggerTopMenuAction('btn-redo');
    }
    if (primary && !e.shiftKey && !e.altKey && key === 'o') {
      return this.triggerTopMenuAction('btn-open-vectura');
    }
    if (primary && !e.shiftKey && !e.altKey && key === 's') {
      return this.triggerTopMenuAction('btn-save-vectura');
    }
    if (primary && e.shiftKey && !e.altKey && key === 's') {
      // Without the File System Access API there is no Save As: the chord does Save.
      return this.triggerTopMenuAction(this._saveAsAvailable ? 'btn-save-vectura-as' : 'btn-save-vectura');
    }
    // Shift+Cmd/Ctrl+P is the command palette (src/ui/shell/command-palette.js), as in VS Code.
    if (primary && !e.shiftKey && !e.altKey && key === 'i') {
      return this.triggerTopMenuAction('btn-import-svg');
    }
    if (primary && e.shiftKey && !e.altKey && key === 'e') {
      return this.triggerTopMenuAction('btn-export');
    }
    if (primary && !e.shiftKey && !e.altKey && key === 'k') {
      this.toggleSettingsPanel();
      this.setTopMenuOpen(null, false);
      return true;
    }
    if (primary && !e.shiftKey && !e.altKey && key === '0') {
      return this.triggerTopMenuAction('btn-reset-view');
    }
    if (!primary && !e.shiftKey && !e.altKey && e.key === 'F1') {
      this.openHelp(false);
      this.setTopMenuOpen(null, false);
      return true;
    }
    if (e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey && key === 'g') {
      return this.triggerTopMenuAction('btn-group-layers');
    }
    if ((e.metaKey || e.ctrlKey) && e.shiftKey && !e.altKey && key === 'g') {
      return this.triggerTopMenuAction('btn-ungroup-layers');
    }
    if (e.ctrlKey && !e.metaKey && !e.shiftKey && !e.altKey && key === 'g') {
      return this.triggerTopMenuAction('btn-view-grid-toggle');
    }
    return false;
  }

  function bindShortcuts() {
    const { getEl, SETTINGS, isPrimitiveShapeLayer, getContrastTextColor, openColorPickerAnchoredTo } = requireDeps('bindShortcuts');
    window.addEventListener('keydown', (e) => {
      const target = e.target;
      const isInput =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable);
      // A range / checkbox / radio / button keeps focus after a drag or click but takes no text, so Undo
      // and Redo must still reach the app there (text fields keep their native undo).
      const nonTextControl = !!(target && target.tagName === 'INPUT'
        && /^(range|checkbox|radio|button|color)$/i.test(target.type || ''));
      const isUndoRedoKey = (e.metaKey || e.ctrlKey) && !e.altKey && /^(z|y)$/i.test(e.key || '');
      if (isInput && !(nonTextControl && isUndoRedoKey)) return;
      // Effect rows and Effects-tab card heads own their keys (Alt+Up/Down reorder, Delete removes the
      // effect, arrows move focus): they must never nudge the canvas or delete layers. Undo, copy and
      // the other modifier shortcuts still pass.
      if (target && target.closest && target.closest('[data-fx-keyscope]')
        && /^(Delete|Backspace|Arrow(Up|Down|Left|Right))$/.test(e.key)) return;
      // Modal overlays swallow ALL global shortcuts (incl. the top-menu
      // accelerators — Cmd+Z inside a confirm dialog must not undo the layer
      // its pending onConfirm closure points at). Escape/Enter/Tab are handled
      // by the modal's own scoped listeners, which run independently of this.
      if (isModalOverlayOpen()) return;
      // The Start Page overlay sits above a live editor: Delete / Cmd+Z / Cmd+D must not reach the hidden
      // canvas. Only the page's own shortcuts pass (Shift+Cmd+H, Cmd+N, Cmd+O, Alt+Cmd+1..8); Esc is the
      // page's own listener.
      if (this.app?.startPage?.isOpen?.() && !isStartPageShortcut(e)) return;
      if (this.handleTopMenuShortcut(e)) {
        e.preventDefault();
        e.stopPropagation();
        return;
      }

      // Layer clipboard: Cmd/Ctrl+C, X and V (skips text fields and canvas text editing).
      if (UI.LayerClipboard?.handleKey?.(this, e)) {
        e.preventDefault();
        e.stopPropagation();
        return;
      }

      if (this.petalDesigner) {
        if (e.key === 'Escape') {
          e.preventDefault();
          this.closePetalDesigner();
        }
        return;
      }
      // Let the inline Petal Designer capture plain keys only when the user is
      // actually working inside it (its DOM holds focus / the event came from
      // it). Previously a sticky `focused` flag — set on mount, never cleared —
      // swallowed every non-modifier app shortcut whenever a petalis layer was
      // merely active.
      const inlineRoot = this.inlinePetalDesigner?.root;
      const inInlineDesigner =
        inlineRoot &&
        (inlineRoot.contains(e.target) ||
          (typeof document !== 'undefined' && inlineRoot.contains(document.activeElement)));
      if (inInlineDesigner && !e.metaKey && !e.ctrlKey) {
        return;
      }

      // Live Corners: while a corner widget drag is in progress,
      // Up/Down arrows cycle the corner style (Round → Inverted Round →
      // Chamfer) instead of nudging anchors.
      if (
        (e.key === 'ArrowUp' || e.key === 'ArrowDown') &&
        !e.metaKey && !e.ctrlKey && !e.altKey &&
        this.app.renderer?.isCornerDragActive?.()
      ) {
        e.preventDefault();
        this.app.renderer.cycleActiveCornerDragType(e.key === 'ArrowUp' ? 1 : -1);
        return;
      }

      if (e.code === 'Space') {
        if (!this.spacePanActive) {
          e.preventDefault();
          this.spacePanActive = true;
          this.spacePanTool = this.activeTool;
          this.setActiveTool?.('hand', { temporary: true });
        }
        return;
      }

      if (e.key === 'Alt' && (this.activeTool === 'fill' || this.activeTool === 'fill-pattern') && !this.fillEraseModifierActive) {
        e.preventDefault();
        this.fillEraseModifierActive = true;
        this.fillEraseRestoreTool = this.activeTool;
        this.setActiveTool?.(this.activeTool === 'fill-pattern' ? 'fill-pattern-erase' : 'fill-erase', { temporary: true });
        return;
      }

      if (e.key === '?' || (e.key === '/' && e.shiftKey)) {
        e.preventDefault();
        this.openHelp(true);
        return;
      }

      // Shift+F7 → focus the Align panel when 2+ layers are selected
      // (the conventional Align-panel shortcut). No-op otherwise.
      if (e.key === 'F7' && e.shiftKey && !e.metaKey && !e.ctrlKey && !e.altKey) {
        e.preventDefault();
        const selected = this.app.renderer?.getSelectedLayers?.() || [];
        if (selected.length < 2) return;
        const section = document.getElementById('left-section-multi-selection');
        if (!section) return;
        section.scrollIntoView({ behavior: 'smooth', block: 'center' });
        section.classList.add('align-panel-flash');
        setTimeout(() => section.classList.remove('align-panel-flash'), 600);
        return;
      }

      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'd') {
        e.preventDefault();
        e.stopPropagation();
        const selectedLayers = this.app.renderer?.getSelectedLayers?.() || [];
        if (selectedLayers.length) {
          this.duplicateLayers(selectedLayers);
        } else {
          const active = this.app.engine.getActiveLayer?.();
          if (active) this.duplicateLayers([active]);
        }
        return;
      }

      // Shift+Alt+L (Shift+Option+L) → View ▸ Lights Off (special inks: glow
      // inks emit on a darkened sheet). Matched by the typed key ('L'), by the
      // character a Mac types for Option+Shift+L ('Ò'), or by the physical
      // key as a fallback. View-only state, never saved or undoable.
      if (!e.metaKey && !e.ctrlKey && e.altKey && e.shiftKey
        && (String(e.key || '').toLowerCase() === 'l' || e.key === 'Ò' || e.code === 'KeyL')) {
        e.preventDefault();
        this.app.renderer?.toggleLightsOff?.();
        return;
      }

      if (!e.metaKey && !e.ctrlKey && e.altKey && e.key.toLowerCase() === 'd') {
        e.preventDefault();
        const selectedLayers = this.app.renderer?.getSelectedLayers?.() || [];
        if (selectedLayers.length) {
          this.duplicateLayers(selectedLayers);
        } else {
          const active = this.app.engine.getActiveLayer?.();
          if (active) this.duplicateLayers([active]);
        }
        return;
      }

      if (!e.metaKey && !e.ctrlKey) {
        const key = e.key.toLowerCase();
        // G = Generate for a heavy algorithm with Live switched off (src/ui/live-gate.js). Text fields never get here.
        if (key === 'g' && UI.LiveGate?.handleKey?.(this, e)) {
          e.preventDefault();
          return;
        }
        // 3D Scene Studio (§5.4) — scene-scoped keys, gated on an active
        // scene3d layer (getSceneShortcutLayer). NO new global bindings: with
        // no scene layer active these branches fall through untouched.
        //   Tab  = toggle V <-> A (select <-> direct)
        //   D    = drop selection to ground (plain 'd'; Cmd+D / Alt+D above
        //          keep their duplicate meaning)
        //   A-again (cycle face <-> edge submode) lives in renderer.setTool —
        //   the plain 'a' branch below re-invokes setActiveTool('direct') and
        //   the renderer detects the repeat on a scene layer.
        const sceneShortcutLayer = !e.altKey && this.app.renderer?.getSceneShortcutLayer?.();
        if (sceneShortcutLayer) {
          // Tab belongs to keyboard focus navigation whenever a control (menu
          // trigger, button, panel row) holds focus; only a bare canvas/body
          // focus toggles V <-> A.
          const tabOwnedByFocus = target && target !== document.body && target.tagName !== 'CANVAS'
            && typeof target.closest === 'function';
          if (e.key === 'Tab' && !e.shiftKey && !tabOwnedByFocus) {
            e.preventDefault();
            this.setActiveTool?.(this.activeTool === 'direct' ? 'select' : 'direct');
            return;
          }
          if (key === 'd' && !e.shiftKey) {
            e.preventDefault();
            this.app.renderer?.dropSceneSelectionToGround?.();
            return;
          }
        }
        if (key === 'v') {
          e.preventDefault();
          this.setActiveTool?.('select');
          return;
        }
        if (key === 'q') {
          e.preventDefault();
          this.setActiveTool?.('lasso');
          return;
        }
        if (key === 'a') {
          e.preventDefault();
          this.setActiveTool?.('direct');
          return;
        }
        if (key === 't') {
          e.preventDefault();
          this.setActiveTool?.('type');
          return;
        }
        if (key === 'm') {
          e.preventDefault();
          this.setActiveTool?.('shape-rect');
          return;
        }
        if (key === 'l') {
          e.preventDefault();
          this.setActiveTool?.('shape-oval');
          return;
        }
        if (key === 'y') {
          e.preventDefault();
          this.setActiveTool?.('shape-polygon');
          return;
        }
        if (key === 'u') {
          e.preventDefault();
          this.setActiveTool?.('shape-line');
          return;
        }
        if (key === 'f') {
          e.preventDefault();
          if (e.shiftKey) this.setActiveTool?.('fill-erase');
          else this.setActiveTool?.('fill');
          return;
        }
        if (key === 'b' && !e.shiftKey) {
          e.preventDefault();
          this.setActiveTool?.('pen-paint');
          return;
        }
        if (key === 'p') {
          e.preventDefault();
          if (this.activeTool === 'pen') {
            this.cycleToolSubmode?.('pen');
          } else {
            this.setActiveTool?.('pen');
          }
          return;
        }
        if (key === '+' || (key === '=' && e.shiftKey)) {
          e.preventDefault();
          this.setActiveTool?.('pen');
          this.setPenMode?.('add');
          return;
        }
        if (key === '-') {
          e.preventDefault();
          this.setActiveTool?.('pen');
          this.setPenMode?.('delete');
          return;
        }
        if (key === 'c' && e.shiftKey) {
          e.preventDefault();
          this.setActiveTool?.('pen');
          this.setPenMode?.('anchor');
          return;
        }
        if (key === 'c') {
          e.preventDefault();
          if (this.activeTool === 'scissor') {
            this.cycleToolSubmode?.('scissor');
          } else {
            this.setActiveTool?.('scissor');
          }
          return;
        }
        if (key === 'x') {
          e.preventDefault();
          this.setActiveTool?.('algo-draw');
          return;
        }
      }

      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'a') {
        e.preventDefault();
        const engine = this.app.engine;
        const all = engine.layers.filter((layer) => {
          // Compound containers ARE user-facing units (they render their baked
          // silhouette) — include them. Other groups (modifier containers, plain
          // groups) and any layer nested inside a compound are skipped.
          if (layer.isGroup && layer.type !== 'compound') return false;
          if (engine.hasCompoundAncestor?.(layer)) return false;
          return true;
        }).map((layer) => layer.id);
        const primary = all[all.length - 1] || null;
        if (this.app.renderer) this.app.renderer.setSelection(all, primary);
        this.app.engine.activeLayerId = primary;
        this.renderLayers();
        this.buildControls();
        this.updateFormula();
        this.app.render();
        return;
      }

      if (this.activeTool === 'pen') {
        if (this.penMode !== 'draw') {
          if (e.key === 'Escape') {
            e.preventDefault();
            this.setPenMode?.('draw');
            return;
          }
        }
        if (this.penMode === 'draw' && e.key === 'Enter') {
          e.preventDefault();
          this.app.renderer?.commitPenPath?.();
          return;
        }
        if (this.penMode === 'draw' && e.key === 'Escape') {
          e.preventDefault();
          this.app.renderer?.cancelPenPath?.();
          return;
        }
        if (this.penMode === 'draw' && e.key === 'Backspace') {
          e.preventDefault();
          this.app.renderer?.undoPenPoint?.();
          return;
        }
      }

      if (this.activeTool === 'algo-draw' && e.key === 'Escape') {
        e.preventDefault();
        this.app.renderer?.cancelAlgoDraft?.();
        return;
      }

      if (`${this.activeTool}`.startsWith('shape-')) {
        if (e.key === 'Escape') {
          e.preventDefault();
          this.app.renderer?.cancelShapeDraft?.();
          return;
        }
        if (
          this.activeTool === 'shape-polygon' &&
          this.app.renderer?.shapeDraft &&
          (e.key === 'ArrowUp' || e.key === 'ArrowDown')
        ) {
          e.preventDefault();
          this.app.renderer.adjustShapeDraftSides?.(e.key === 'ArrowUp' ? 1 : -1);
          return;
        }
      }

      if (this.activeTool === 'scissor' && e.key === 'Escape') {
        e.preventDefault();
        this.app.renderer?.cancelScissor?.();
        return;
      }

      // Esc in fill mode commits the active batch (clears the chip + outline).
      // No-op if the batch is empty so other Esc handlers downstream still run.
      if ((this.activeTool === 'fill' || this.activeTool === 'fill-erase') && e.key === 'Escape') {
        const refs = this.app.renderer?.lastPaintedFillRefs;
        if (Array.isArray(refs) && refs.length) {
          e.preventDefault();
          this.app.renderer?.commitActiveBatch?.();
          return;
        }
      }

      if (this.activeTool === 'select' && e.key === 'Escape' && this.app.renderer?.groupEditMode) {
        e.preventDefault();
        this.app.renderer.exitGroupEditMode();
        return;
      }



      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'e') {
        e.preventDefault();
        const selectedLayers = this.app.renderer?.getSelectedLayers?.() || [];
        const targets = selectedLayers.filter((layer) => layer && !layer.isGroup && !isPrimitiveShapeLayer(layer));
        if (!targets.length) return;
        if (this.app.pushHistory) this.app.pushHistory();
        targets.forEach((layer) => this.expandLayer(layer, { skipHistory: true }));
        return;
      }

      if ((e.metaKey || e.ctrlKey) && (e.key === '[' || e.key === ']' || e.key === '{' || e.key === '}')) {
        e.preventDefault();
        const isRight = e.key === ']' || e.key === '}';
        if (e.shiftKey || e.key === '{' || e.key === '}') this.arrangeSelection(isRight ? 'top' : 'bottom');
        else this.arrangeSelection(isRight ? 'forward' : 'backward');
        return;
      }

      if (e.key === 'Delete' || e.key === 'Backspace') {
        if (this.app.renderer?.lightSourceSelected) {
          e.preventDefault();
          this.app.renderer.clearLightSource?.();
          return;
        }
      }

      const selected = this.app.renderer?.getSelectedLayer?.();
      if (!selected) return;
      if (e.key === 'Delete' || e.key === 'Backspace') {
        e.preventDefault();
        if (this.app.pushHistory) this.app.pushHistory();
        const token = this.app.history?.[this.app.history.length - 1];
        const ids = Array.from(this.app.renderer?.selectedLayerIds || []);
        const label = ids.length === 1
          ? `Deleted "${this.app.engine.getLayerById?.(ids[0])?.name ?? 'layer'}"`
          : `Deleted ${ids.length} layers`;
        ids.forEach((id) => {
          this.unlockMirrorChildrenOnDelete?.(id);
          this.app.engine.removeLayer(id);
        });
        if (this.app.renderer) {
          const nextId = this.app.engine.activeLayerId;
          this.app.renderer.setSelection(nextId ? [nextId] : [], nextId);
        }
        this.renderLayers();
        this.app.render();
        this.notifyUndoable?.(label, token);
        return;
      }
      const step = (e.metaKey || e.ctrlKey) ? 10 : 1;
      let dx = 0;
      let dy = 0;
      if (e.key === 'ArrowLeft') dx = -step;
      if (e.key === 'ArrowRight') dx = step;
      if (e.key === 'ArrowUp') dy = -step;
      if (e.key === 'ArrowDown') dy = step;
      if (dx || dy) {
        e.preventDefault();
        // If direct-select tool is active with a path selected, nudge anchors
        const renderer = this.app.renderer;
        if (renderer?.activeTool === 'direct' && renderer.directSelection?.anchors?.length) {
          if (this.app.pushHistory) this.app.pushHistory();
          const ds = renderer.directSelection;
          const indicesToMove = ds.selectedIndices?.size
            ? [...ds.selectedIndices]
            : ds.anchors.map((_, i) => i);
          indicesToMove.forEach(i => {
            const a = ds.anchors[i];
            if (!a) return;
            a.x += dx; a.y += dy;
            if (a.in) { a.in.x += dx; a.in.y += dy; }
            if (a.out) { a.out.x += dx; a.out.y += dy; }
          });
          renderer.applyDirectPath();
          renderer.draw();
          return;
        }
        // Locked layers are skipped and compound/plain groups move their
        // leaves (renderer.nudgeSelection shares the drag-commit expansion);
        // history is pushed only when something actually moved.
        const renderer2 = this.app.renderer;
        if (renderer2?.nudgeSelection?.(dx, dy)) {
          this.app.render();
          const primary = renderer2.getSelectedLayer?.();
          if (primary) {
            const posX = getEl('inp-pos-x');
            const posY = getEl('inp-pos-y');
            if (posX && primary.params) posX.value = primary.params.posX;
            if (posY && primary.params) posY.value = primary.params.posY;
          }
        }
      }
    });

    window.addEventListener('keyup', (e) => {
      const target = e.target;
      const isInput =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable);
      if (isInput) return;
      if (e.code === 'Space' && this.spacePanActive) {
        e.preventDefault();
        this.spacePanActive = false;
        const restore = this.spacePanTool || this.previousTool || 'select';
        this.setActiveTool?.(restore);
        return;
      }
      if (e.key === 'Alt' && this.fillEraseModifierActive) {
        e.preventDefault();
        this.fillEraseModifierActive = false;
        const restore = this.fillEraseRestoreTool || 'fill';
        this.fillEraseRestoreTool = null;
        if (this.activeTool === 'fill-erase' || this.activeTool === 'fill-pattern-erase') this.setActiveTool?.(restore, { temporary: true });
      }
    });

    this._LVL_I = window.Vectura.Icons.layer;

    // ── Layers V8: add dropdown ──────────────────────────────────
    const _ALGO_LIST = (() => {
      const shared = window.Vectura.UI?.utils?.getDrawableAlgorithmOptions?.();
      if (Array.isArray(shared) && shared.length) return shared;
      const defaults = window.Vectura.ALGO_DEFAULTS || {};
      return Object.keys(defaults)
        .filter((type) => defaults[type] && !defaults[type].hidden)
        .map((type) => ({ type, label: defaults[type]?.label || type, is3d: !!defaults[type]?.is3d }))
        .sort((a, b) => a.label.localeCompare(b.label));
    })();
    // Build the algo submenu as a body-fixed element to escape pane stacking context
    let algoSubmenuEl = document.getElementById('lvl-algo-submenu');
    if (algoSubmenuEl) algoSubmenuEl.remove();
    algoSubmenuEl = document.createElement('div');
    algoSubmenuEl.id = 'lvl-algo-submenu';
    algoSubmenuEl.className = 'lvl-algo-submenu';
    this._algoMenuColor = (type) => window.Vectura.UI.utils.getAlgoMenuColor(type);
    algoSubmenuEl.innerHTML = window.Vectura.UI.utils.renderAlgoMenuHTML(_ALGO_LIST, null);
    this._refreshAlgoSubmenuColors = () => {
      if (!algoSubmenuEl) return;
      algoSubmenuEl.querySelectorAll('.lvl-algo-sub-item').forEach((item) => {
        const type = item.getAttribute('data-algo-type');
        const ico = item.querySelector('.lvl-algo-sub-ico');
        if (type && ico) ico.style.color = this._algoMenuColor(type);
      });
    };
    document.body.appendChild(algoSubmenuEl);

    // Position and show/hide the submenu on hover of the parent item
    const algoParentItem = document.querySelector('.lvl-add-has-sub[data-add="algo-parent"]');
    let _algoSubHideTimer = null;
    const _ALGO_SUB_W = 180;
    const _showAlgoSub = () => {
      clearTimeout(_algoSubHideTimer);
      const r = algoParentItem.getBoundingClientRect();
      // Reveal first so we can measure the (possibly scroll-capped) height.
      algoSubmenuEl.style.display = 'block';
      const PAD = 8;
      const mh = algoSubmenuEl.offsetHeight;
      const top = Math.max(PAD, Math.min(window.innerHeight - mh - PAD, r.top));
      algoSubmenuEl.style.top = `${top}px`;
      algoSubmenuEl.style.left = `${r.left - _ALGO_SUB_W}px`;
    };
    const _hideAlgoSub = () => {
      if (algoSubmenuEl.dataset.startAlgo) return; // w3-start-algo: opened from the empty-sheet card; it closes itself
      _algoSubHideTimer = setTimeout(() => { algoSubmenuEl.style.display = 'none'; }, 80);
    };
    // TUX-035: the fly-out is hover-driven for a mouse only. Touch drills down inside the
    // add menu instead (compat mouseenter would otherwise open it and swallow the tap).
    const _onlyMouse = (fn) => (e) => { if (e.pointerType === 'mouse') fn(e); };
    algoParentItem?.addEventListener('pointerenter', _onlyMouse(_showAlgoSub));
    algoParentItem?.addEventListener('pointerleave', _onlyMouse(_hideAlgoSub));
    algoSubmenuEl.addEventListener('pointerenter', _onlyMouse(() => clearTimeout(_algoSubHideTimer)));
    algoSubmenuEl.addEventListener('pointerleave', _onlyMouse(_hideAlgoSub));

    // Clicking a submenu item closes the submenu and the add menu
    algoSubmenuEl.addEventListener('click', (e) => {
      const item = e.target.closest('.lvl-algo-sub-item');
      if (!item) return;
      closeAddMenu();
      this.addAlgorithmLayer(item.dataset.algoType || this.getPreferredNewLayerType?.() || 'wavetable');
    });

    const addMenuEl = document.getElementById('layer-add-menu');
    const addBtn = document.getElementById('btn-add-layer');
    // TUX-035: touch drill-down inside the add menu (enterDrill / leaveDrill / closeAddMenu).
    // Branch on the real input type of the last press, never on a media query: a mouse click
    // keeps the legacy "add default layer" behaviour even on a touch-capable device.
    let lastAddMenuPointerType = 'mouse';
    let drillBack = null;
    let drillList = null;
    // A finger menu lifts to <body> (position: fixed) so the pane body cannot clip or cover it.
    const addWrap = addMenuEl ? addMenuEl.parentElement : null;
    const _dockAddMenu = () => { if (addWrap && addMenuEl.parentElement !== addWrap) addWrap.appendChild(addMenuEl); };
    const _isFingerInput = () => lastAddMenuPointerType === 'touch' || lastAddMenuPointerType === 'pen';
    const _recordPointer = (e) => {
      lastAddMenuPointerType = e.pointerType || 'mouse';
      addMenuEl?.classList.toggle('is-touch', _isFingerInput());
    };
    addBtn?.addEventListener('pointerdown', _recordPointer, true);
    addMenuEl?.addEventListener('pointerdown', _recordPointer, true);

    // Fit the add menu (parent rows or drill list) inside the visual viewport, the tightest
    // clipping ancestor and any visible fixed bottom overlay (the touch modifier bar).
    const _fitDrill = () => {
      if (!addMenuEl || addMenuEl.classList.contains('hidden')) return;
      const drilling = addMenuEl.classList.contains('is-drill') && !!drillList;
      const KI = window.Vectura && window.Vectura.KeyboardInset;
      const vr = KI && KI.viewportRect
        ? KI.viewportRect()
        : { width: window.innerWidth, height: window.innerHeight, offsetTop: 0, offsetLeft: 0 };
      const vw = vr.width;
      const top = vr.offsetTop;
      const left = vr.offsetLeft;
      const PAD = 8;
      let bottom = top + vr.height - PAD;
      let clipTop = top + PAD;
      // The pane body clips absolutely positioned overflow. A finger menu escapes it (position: fixed,
      // set below); a mouse menu keeps the pane as its limit.
      const clipLimits = !_isFingerInput();
      if (clipLimits) {
        for (let el = addMenuEl.parentElement; el && el !== document.body; el = el.parentElement) {
          const cs = getComputedStyle(el);
          if (cs.overflowY === 'visible' && cs.overflowX === 'visible') continue;
          const r = el.getBoundingClientRect();
          bottom = Math.min(bottom, r.bottom - PAD);
          clipTop = Math.max(clipTop, r.top + PAD);
        }
      }
      const FLOOR = 132;
      addMenuEl.style.transform = '';
      addMenuEl.style.maxHeight = '';
      addMenuEl.style.overflowY = '';
      ['position', 'top', 'left', 'right'].forEach((k) => { addMenuEl.style[k] = ''; });
      _dockAddMenu();
      addMenuEl.style.width = vw <= 480 ? `${Math.min(vw - 2 * PAD, 280)}px` : '';
      if (drilling) drillList.style.maxHeight = '';
      let m0 = addMenuEl.getBoundingClientRect();
      if (!clipLimits) {
        // Anchor where the menu sat, but detach from the clipping pane.
        document.body.appendChild(addMenuEl);
        Object.assign(addMenuEl.style, { position: 'fixed', top: `${m0.top}px`, left: `${m0.left}px`, right: 'auto' });
        m0 = addMenuEl.getBoundingClientRect();
      }
      // Fixed bottom overlays (modifier bar) sit above the menu in z-order: treat them as the bottom limit.
      document.querySelectorAll('.touch-modifier-bar, #touch-modifier-bar').forEach((bar) => {
        if (bar.classList.contains('hidden')) return;
        const cs = getComputedStyle(bar);
        if (cs.display === 'none' || cs.visibility === 'hidden') return;
        const r = bar.getBoundingClientRect();
        if (r.height > 0 && r.bottom > m0.top && r.top > m0.top) bottom = Math.min(bottom, r.top - PAD);
      });
      let shiftY = 0;
      if (drilling) {
        const backH = drillBack ? drillBack.offsetHeight : 44;
        const chrome = addMenuEl.offsetHeight - drillList.offsetHeight;
        const wanted = Math.max(FLOOR, bottom - m0.top - chrome);
        let listH = Math.min(drillList.scrollHeight, wanted);
        if (m0.top + chrome + listH > bottom) {
          // Not enough room below the button: slide the menu up (never above the viewport top).
          shiftY = Math.min(m0.top + chrome + listH - bottom, Math.max(0, m0.top - clipTop));
          listH = Math.min(listH, bottom - (m0.top - shiftY) - chrome);
        }
        listH = Math.max(listH, Math.min(FLOOR, backH * 2));
        drillList.style.maxHeight = `${Math.floor(listH)}px`;
      } else {
        const h = addMenuEl.offsetHeight;
        if (m0.top + h > bottom) {
          shiftY = Math.min(m0.top + h - bottom, Math.max(0, m0.top - clipTop));
          const avail = bottom - (m0.top - shiftY);
          if (h > avail) {
            addMenuEl.style.maxHeight = `${Math.max(Math.floor(avail), 88)}px`;
            addMenuEl.style.overflowY = 'auto';
          }
        }
      }
      let shiftX = 0;
      if (m0.left < left + PAD) shiftX = left + PAD - m0.left;
      else if (m0.right > left + vw - PAD) shiftX = left + vw - PAD - m0.right;
      if (shiftX || shiftY) addMenuEl.style.transform = `translate(${shiftX}px, ${-shiftY}px)`;
    };
    const enterDrill = () => {
      if (!addMenuEl) return;
      if (!drillBack) {
        drillBack = document.createElement('div');
        drillBack.className = 'lvl-add-item lvl-add-back';
        drillBack.dataset.add = 'algo-back';
        drillBack.textContent = '\u2039 Algorithm Layer';
        drillList = document.createElement('div');
        drillList.className = 'lvl-add-drill-list';
        drillList.innerHTML = window.Vectura.UI.utils.renderAlgoMenuHTML(_ALGO_LIST, null);
        drillList.querySelectorAll('.lvl-algo-sub-item').forEach((item) => {
          const ico = item.querySelector('.lvl-algo-sub-ico');
          if (ico) ico.style.color = this._algoMenuColor(item.getAttribute('data-algo-type'));
        });
        addMenuEl.append(drillBack, drillList);
      }
      addMenuEl.classList.add('is-drill');
      _fitDrill();
    };
    const leaveDrill = () => {
      drillBack?.remove();
      drillList?.remove();
      drillBack = null;
      drillList = null;
      if (!addMenuEl) return;
      addMenuEl.classList.remove('is-drill');
      addMenuEl.style.transform = '';
      addMenuEl.style.width = '';
      addMenuEl.style.maxHeight = '';
      addMenuEl.style.overflowY = '';
      ['position', 'top', 'left', 'right'].forEach((k) => { addMenuEl.style[k] = ''; });
      _fitDrill();
    };
    // Single close path: add menu, drill-down and the mouse fly-out together.
    const closeAddMenu = () => {
      this.layerAddOpen = false;
      addMenuEl?.classList.add('hidden');
      leaveDrill();
      if (addMenuEl) _dockAddMenu();
      if (algoSubmenuEl.style.display === 'block') algoSubmenuEl.style.display = 'none';
    };
    window.Vectura?.KeyboardInset?.onViewportChange?.(_fitDrill);

    if (addBtn) {
      addBtn.onclick = (e) => {
        e.stopPropagation();
        if (this.layerAddOpen) closeAddMenu();
        else {
          this.layerAddOpen = true;
          addMenuEl?.classList.remove('hidden');
          _fitDrill();
        }
      };
    }

    const _toast = (message, variant = 'success') => {
      const T = window.Vectura?.UI?.overlays?.Toast;
      if (T && typeof T.show === 'function') {
        try { T.show({ message, variant, duration: 2200 }); } catch (_) { /* noop */ }
      }
    };

    const _doAddAlgoLayer = (layerType) => {
      if (this.app.pushHistory) this.app.pushHistory();
      const activeLayer = this.app.engine.getActiveLayer?.();
      const id = this.app.engine.addLayer(layerType);
      const created = this.getLayerById?.(id);
      if (created) this.rememberDrawableLayerType?.(created);
      const selectedModifier = activeLayer && this.isModifierLayer?.(activeLayer) ? activeLayer : null;
      if (selectedModifier && created) {
        this.assignLayersToParent?.(selectedModifier.id, [created], { selectAssigned: true, primaryId: id });
      } else if (this.app.renderer) {
        this.app.renderer.setSelection([id], id);
      }
      _toast(`Added ${layerType} layer`);
    };
    // The one "add an algorithm layer" path: the Add Layer > Algorithm Layer menu and the algorithm picker pane
    // (src/ui/shell/algorithm-picker-pane.js) both land here. `presetId` starts the layer from that saved preset through
    // the same applier the Presets menus use, inside the same history step (one undo removes the layer).
    this.addAlgorithmLayer = (layerType, { presetId = null, seed = null } = {}) => {
      _doAddAlgoLayer(layerType);
      if (presetId && typeof this._applyActivePreset === 'function') this._applyActivePreset(presetId);
      // `seed`: the picker's thumbnails are drawn with a fixed seed; the new layer takes the same one (when it has a seed).
      const made = seed !== null && Number.isFinite(Number(seed)) ? this.app.engine.getActiveLayer?.() : null;
      if (made && made.params && Object.prototype.hasOwnProperty.call(made.params, 'seed') && made.params.seed !== Number(seed)) {
        made.params.seed = Number(seed);
        this.storeLayerParams?.(made);
        this.app.regen?.();
        this.buildControls?.();
      }
      this.renderLayers();
      this.app.render();
    };

    addMenuEl?.addEventListener('click', (e) => {
      if (e.target.closest('[data-add="algo-back"]')) {
        e.stopPropagation();
        leaveDrill();
        return;
      }
      const item = e.target.closest('.lvl-add-item, .lvl-algo-sub-item');
      if (!item) {
        // Group headers / padding inside the drill list must not fall through to the outside-click close.
        if (e.target.closest('.lvl-add-drill-list')) e.stopPropagation();
        return;
      }
      const t = item.dataset.add;
      if (t === 'algo-parent' && _isFingerInput()) {
        e.stopPropagation();
        enterDrill();
        return;
      }
      // The Algorithm Layer row opens the 2D / 3D / Image chooser; it never inserts a layer by itself.
      if (t === 'algo-parent') {
        e.stopPropagation();
        _showAlgoSub();
        return;
      }
      closeAddMenu();
      if (t === 'layer') {
        if (this.app.pushHistory) this.app.pushHistory();
        const id = this.app.engine.addEmptyLayer?.();
        if (id && this.app.renderer) this.app.renderer.setSelection([id], id);
        _toast('Added empty layer');
      } else if (t === 'algo') {
        _doAddAlgoLayer(item.dataset.algoType || this.getPreferredNewLayerType?.() || 'wavetable');
      } else if (!t && item.dataset.algoType) {
        _doAddAlgoLayer(item.dataset.algoType);
      } else if (t === 'group') {
        if (this.app.pushHistory) this.app.pushHistory();
        const id = this.app.engine.addGroupLayer?.();
        if (id && this.app.renderer) this.app.renderer.setSelection([id], id);
        _toast('Added group');
      } else if (t === 'morph') {
        this.insertMorphModifier();
        _toast('Added morph modifier');
      }
      this.setActiveTool?.('select');
      this.renderLayers();
      this.app.render();
    });

    // ── Layers V8: search ────────────────────────────────────────
    document.getElementById('layer-search-input')?.addEventListener('input', (e) => {
      this.layerSearchQ = e.target.value;
      document.getElementById('layer-filter-btn')?.classList.toggle(
        'active', !!this.layerSearchQ || this.layerFilterType !== 'all'
      );
      this.renderLayers();
    });

    // ── Drawing-order (plot progress) slider ─────────────────────
    // Reveals the first N% of the whole document's pen path in plot order, like
    // watching the plotter draw partway. Drives Renderer.drawProgress; the gradient
    // fill tracks the value via a CSS var. Stays a pure render preview — no geometry
    // is mutated, so export is unaffected unless the user leaves it below 100%.
    const drawOrderInput = document.getElementById('draw-order-input');
    if (drawOrderInput) {
      const applyDrawOrder = (raw) => {
        const pct = Math.max(0, Math.min(100, Number(raw)));
        const frac = pct / 100;
        if (this.app.renderer) this.app.renderer.drawProgress = frac;
        const valEl = document.getElementById('draw-order-value');
        if (valEl) valEl.textContent = Number.isInteger(pct) ? `${pct}%` : `${pct.toFixed(1)}%`;
        drawOrderInput.style.setProperty('--draw-order-fill', `${pct}%`);
        // Recolour the thumb halo to the gradient colour under the handle as it drags.
        this.app.renderer?.refreshDrawOrderHalo?.();
        this.app.render();
      };
      drawOrderInput.addEventListener('input', (e) => applyDrawOrder(e.target.value));
      applyDrawOrder(drawOrderInput.value);
      // The bar's own title covers the general gesture; the slider gets a more
      // specific one for the two things a hover here can't otherwise tell you.
      drawOrderInput.title =
        'Drag to scrub (hold Shift for tenths) — click to play from here ' +
        '(Shift-click to play at 1/10 speed)';

      // Holding Shift while dragging switches the granularity from whole percent to
      // tenths of a percent, for scrubbing to a precise plot position. The `step`
      // attribute is what the browser consults on every pointermove to snap the
      // dragged value, so toggling it live (from the modifier key on the same
      // pointermove) is enough — no need to recompute position ourselves.
      let drawOrderDragActive = false;
      let drawOrderDragMoved = false;
      let drawOrderDragStartX = 0;
      let drawOrderDragStartY = 0;
      let drawOrderClickShift = false;
      let drawOrderPlayRaf = null;
      const DRAW_ORDER_DRAG_THRESHOLD = 3;
      const DRAW_ORDER_PLAY_RATE = 35; // percent per second

      const drawOrderPlayBtn = document.getElementById('draw-order-play');
      const syncDrawOrderPlayBtn = () => {
        if (!drawOrderPlayBtn) return;
        const playing = drawOrderPlayRaf != null;
        drawOrderPlayBtn.classList.toggle('is-playing', playing);
        drawOrderPlayBtn.setAttribute('aria-pressed', playing ? 'true' : 'false');
        drawOrderPlayBtn.setAttribute('aria-label', playing ? 'Pause draw order' : 'Play draw order');
      };
      const stopDrawOrderPlayback = () => {
        if (drawOrderPlayRaf != null) {
          cancelAnimationFrame(drawOrderPlayRaf);
          drawOrderPlayRaf = null;
        }
        syncDrawOrderPlayBtn();
      };
      // Shift-click plays back at 1/10 speed with tenths visible, so a precise
      // stretch of the plot order can be watched unfold; a plain click plays at
      // full speed with whole-percent steps only (no stray decimals). The running
      // total is tracked in `current` — a plain JS float — rather than read back
      // from drawOrderInput.value each frame: with `step` at '1' (whole-percent
      // mode), the browser's native value-sanitization silently rounds any
      // fractional assignment to the nearest whole percent, so re-reading it would
      // reset the accumulator to ~0 (or a stray ".6") every single frame instead of
      // advancing smoothly.
      const startDrawOrderPlayback = (slow) => {
        stopDrawOrderPlayback();
        const rate = slow ? DRAW_ORDER_PLAY_RATE / 10 : DRAW_ORDER_PLAY_RATE;
        drawOrderInput.step = slow ? '0.1' : '1';
        let last = null;
        let current = Number(drawOrderInput.value) || 0;
        const tick = (ts) => {
          if (last == null) last = ts;
          const dt = (ts - last) / 1000;
          last = ts;
          current = Math.min(100, current + dt * rate);
          const shown = slow ? current : Math.round(current);
          drawOrderInput.value = String(shown);
          applyDrawOrder(shown);
          drawOrderPlayRaf = shown < 100 ? requestAnimationFrame(tick) : null;
          if (drawOrderPlayRaf == null) {
            drawOrderInput.step = '1';
            syncDrawOrderPlayBtn();
          }
        };
        drawOrderPlayRaf = requestAnimationFrame(tick);
        syncDrawOrderPlayBtn();
      };

      // Play button (right of the % readout): pause while playing; otherwise play
      // on from the handle — or from the very start when the reveal is complete.
      drawOrderPlayBtn?.addEventListener('click', (e) => {
        e.stopPropagation();
        if (drawOrderPlayRaf != null) {
          stopDrawOrderPlayback();
          return;
        }
        if ((Number(drawOrderInput.value) || 0) >= 100) {
          drawOrderInput.value = '0';
          applyDrawOrder(0);
        }
        this.app.renderer?.clearSelection?.();
        startDrawOrderPlayback(window.Vectura.InputModifiers.readModifiers(e).shift);
      });

      drawOrderInput.addEventListener('pointerdown', (e) => {
        stopDrawOrderPlayback();
        drawOrderDragActive = true;
        drawOrderDragMoved = false;
        drawOrderDragStartX = e.clientX;
        drawOrderDragStartY = e.clientY;
        drawOrderClickShift = window.Vectura.InputModifiers.readModifiers(e).shift;
        drawOrderInput.step = window.Vectura.InputModifiers.readModifiers(e).shift ? '0.1' : '1';
      });
      window.addEventListener('pointermove', (e) => {
        if (!drawOrderDragActive) return;
        if (!drawOrderDragMoved) {
          const dx = e.clientX - drawOrderDragStartX;
          const dy = e.clientY - drawOrderDragStartY;
          if (Math.hypot(dx, dy) > DRAW_ORDER_DRAG_THRESHOLD) {
            drawOrderDragMoved = true;
            // Scrubbing the plot order previews the WHOLE document mid-draw; a
            // lingering canvas selection (handles, bbox) fights that preview visually.
            this.app.renderer?.clearSelection?.();
          }
        }
        drawOrderInput.step = window.Vectura.InputModifiers.readModifiers(e).shift ? '0.1' : '1';
      });
      const endDrawOrderDrag = (e) => {
        if (!drawOrderDragActive) return;
        drawOrderDragActive = false;
        drawOrderInput.step = '1';
        // A click that never dragged the playhead starts the plot-order playback,
        // scrubbing forward from wherever the handle currently sits. A Shift-click
        // plays back at 1/10 speed instead of the normal rate.
        // A cancelled press (system interruption) never starts playback.
        if (!drawOrderDragMoved && !(e && e.type === 'pointercancel')) {
          startDrawOrderPlayback(drawOrderClickShift);
        }
      };
      window.addEventListener('pointerup', endDrawOrderDrag);
      window.addEventListener('pointercancel', endDrawOrderDrag);
    }
    // Eye → toggle the line-sort overlay (the order colouring + its legend) on the
    // primary canvas via its own non-persisted flag, so it is closed by default and
    // only opens on click. The renderer syncs the eye's open/closed state and gradient.
    document.getElementById('draw-order-overlay-toggle')?.addEventListener('click', (e) => {
      e.stopPropagation();
      SETTINGS.lineSortOverlayVisible = !(SETTINGS.lineSortOverlayVisible === true);
      this.app.renderer?.updateDrawOrderOverlayToggle?.();
      this.app.render();
    });

    // Gear → export settings: the draw-order readout (distance | lines | time)
    // is driven by the same optimization/pen settings the export modal owns, so
    // the gear opens that modal — deep-linked to the Line Sort tab, since that is
    // what governs draw order — for the user to tune them.
    document.getElementById('draw-order-settings')?.addEventListener('click', (e) => {
      e.stopPropagation();
      this.openExportModal?.({ section: 'linesort' });
    });

    // Draw-Order palette button → inline Start Color / End Color / Line Thickness dialogue,
    // mirroring the export menu's legend gear, but editing the live canvas overlay settings.
    // (Relocated from the retired on-canvas legend gear to the Draw-Order panel.)
    const overlayGear = document.getElementById('draw-order-color-settings');
    const overlayPanel = document.getElementById('optimization-overlay-legend-settings-panel');
    const overlayStartBtn = document.getElementById('overlay-legend-start-color');
    const overlayStartInput = document.getElementById('overlay-legend-start-color-input');
    const overlayEndBtn = document.getElementById('overlay-legend-end-color');
    const overlayEndInput = document.getElementById('overlay-legend-end-color-input');
    const overlayThickness = document.getElementById('overlay-legend-thickness');
    if (overlayGear && overlayPanel) {
      const hexToCss = (c) => `#${[c.r, c.g, c.b].map((v) => Math.round(v).toString(16).padStart(2, '0')).join('')}`;
      // Effective end colour: explicit override → per-layer line-sort secondary → the
      // start colour's complement (matches the renderer's gradient).
      const effectiveEndColor = () => {
        const override = (SETTINGS.optimizationOverlaySecondaryColor || '').trim();
        if (override) return override;
        const r = this.app.renderer;
        const secondary = r?.getLineSortOverlaySecondaryColor?.(this.app.engine?.layers || []);
        if (secondary) return secondary;
        const base = r?.hexToRgb?.(SETTINGS.optimizationOverlayColor || '#38bdf8');
        return base && r?.getComplementRgb ? hexToCss(r.getComplementRgb(base)) : '#f59e0b';
      };
      const syncPill = (btn, color) => {
        if (!btn) return;
        btn.textContent = (color || '').toUpperCase();
        btn.style.background = color;
        btn.style.color = getContrastTextColor(color);
      };
      const syncOverlayLegendControls = () => {
        const start = SETTINGS.optimizationOverlayColor || '#38bdf8';
        const end = effectiveEndColor();
        syncPill(overlayStartBtn, start);
        if (overlayStartInput) overlayStartInput.value = start;
        syncPill(overlayEndBtn, end);
        if (overlayEndInput) overlayEndInput.value = end;
        if (overlayThickness) overlayThickness.value = `${SETTINGS.optimizationOverlayWidth ?? 0.2}`;
      };
      overlayGear.addEventListener('click', (e) => {
        e.stopPropagation();
        const willShow = overlayPanel.classList.contains('hidden');
        overlayPanel.classList.toggle('hidden', !willShow);
        if (willShow) syncOverlayLegendControls();
      });
      if (overlayStartBtn && overlayStartInput) {
        overlayStartBtn.onclick = () => openColorPickerAnchoredTo(overlayStartInput, overlayStartBtn, { title: 'Overlay Start Color', uiInstance: this });
        // Update ONLY the start pill — the end colour is edited independently and
        // must not be rewritten (it would otherwise jump to the start complement
        // on every start pick). The effective end is re-synced when the panel reopens.
        const apply = (e) => { SETTINGS.optimizationOverlayColor = e.target.value; syncPill(overlayStartBtn, e.target.value); this.app.render(); };
        overlayStartInput.oninput = apply;
        overlayStartInput.onchange = apply;
      }
      if (overlayEndBtn && overlayEndInput) {
        overlayEndBtn.onclick = () => openColorPickerAnchoredTo(overlayEndInput, overlayEndBtn, { title: 'Overlay End Color', uiInstance: this });
        const apply = (e) => { SETTINGS.optimizationOverlaySecondaryColor = e.target.value; syncPill(overlayEndBtn, e.target.value); this.app.render(); };
        overlayEndInput.oninput = apply;
        overlayEndInput.onchange = apply;
      }
      if (overlayThickness) {
        const apply = (e) => { SETTINGS.optimizationOverlayWidth = Math.max(0.05, Math.min(1, parseFloat(e.target.value) || 0.2)); this.app.render(); };
        overlayThickness.oninput = apply;
        overlayThickness.onchange = apply;
      }
    }

    // ── Layers V8: filter ────────────────────────────────────────
    // Phase 3 closure: layer filter dropdown migrated to UI.Menus.LayerFilter
    // (composes UI.overlays.Menu). The bespoke #layer-filter-menu DOM element
    // remains in index.html as a stub; the new menu is owned by the floating
    // Menu primitive and attaches its own click handler on #layer-filter-btn.
    if (window.Vectura?.UI?.Menus?.LayerFilter?.attach) {
      window.Vectura.UI.Menus.LayerFilter.attach(this);
    }

    // ── Layers V8: close menus on outside click ──────────────────
    // The new LayerFilter menu primitive handles its own outside-click guard;
    // we still need to close the legacy add-menu + algo-submenu below.
    document.addEventListener('click', () => {
      if (this.layerAddOpen) closeAddMenu();
    });
    // TUX-040b: a drag, pan or scroll outside never makes a click, so it must dismiss on pointerdown too.
    // The trigger and the menu parts stay excluded so the toggle and the item taps still work.
    window.Vectura.UI.utils.onOutsidePointer(document, (t) => !!(t && t.closest && t.closest('#layer-add-menu, #btn-add-layer, #lvl-algo-submenu')), () => {
      if (this.layerAddOpen) closeAddMenu();
    });
  }

  UI.Shortcuts = {
    /**
     * Inject closure-captured legacy ui.js IIFE locals.
     * @param {object} deps - { getEl, SETTINGS, isPrimitiveShapeLayer }
     */
    bind(deps) {
      DEPS = deps;
    },
    bindShortcuts,
    handleTopMenuShortcut,
    isModalOverlayOpen,
    installOn(proto) {
      proto.bindShortcuts = function() { return bindShortcuts.call(this); };
      proto.handleTopMenuShortcut = function(e) { return handleTopMenuShortcut.call(this, e); };
      proto.isModalOverlayOpen = function() { return isModalOverlayOpen(); };
    },
  };
})();
