/**
 * Vectura layers panel (Phase 2 step 4 fifth panel extraction).
 *
 * Exposes window.Vectura.UI.LayersPanel — renderLayers() lifted verbatim
 * from the legacy `class UI` IIFE. Renders the layer list, drag-drop
 * reorder, selection, pen-assignment popups, mask toggles, and modifier
 * tree management.
 *
 * The legacy UI prototype's renderLayers() is now a thin delegator.
 * The function body still references many `this.*` methods (storeLayerParams,
 * renderPens, refreshArmedPenUI, app.engine, app.renderer, etc.) and the
 * IIFE-local SETTINGS / escapeHtml — those are injected via DI bag
 * once at startup from the legacy ui.js bind() call.
 *
 * DI bag: { SETTINGS, escapeHtml, Layer, clone, getEl }.
 *
 * `bindLayerListListeners()` is a grouped installer for the layer-list
 * buttons (`btn-add-layer`, `btn-group-layers`,
 * `btn-ungroup-layers`, `btn-undo`, `btn-redo`) and the layer-bar palette
 * picker (`layer-bar-palette-trigger`/menu/name/preview).
 *
 * Compile gate at tests/unit/layers-panel-compile.test.js.
 */
(() => {
  const G = (typeof window !== 'undefined' ? window : globalThis);
  const Vectura = G.Vectura = G.Vectura || {};
  const UI = Vectura.UI = Vectura.UI || {};

  let DEPS = null;

  // U3 (fill-style review r3 headline 3) — an Object 3D row's pen. The scene
  // compositor routes an object's ink by its STYLE pen (style.penId, or the
  // scene group's pen when that is null); the layer's own penId only colours
  // the row. So assigning a pen to an object3d row also writes its style pen,
  // then recomposes the owning scene group so the canvas and export follow.
  // Returns true when any target was an object3d (the caller then skips its
  // render-only refresh in favour of this regen). Shared with pens-panel.js
  // (armed-pen click) through UI.syncObject3dPen.
  const syncObject3dPen = (app, targets, pen) => {
    if (!pen || !Array.isArray(targets)) return false;
    const engine = app && app.engine;
    const groups = new Set();
    targets.forEach((t) => {
      if (!t || t.type !== 'object3d') return;
      if (!t.params || typeof t.params !== 'object') return;
      if (!t.params.style || typeof t.params.style !== 'object') t.params.style = { penId: null, mapper: 'wireframe', params: {} };
      t.params.style.penId = pen.id;
      // Walk to the owning scene group (object3d may sit inside a boolean).
      let p = t;
      const seen = new Set();
      while (p && p.parentId && engine && engine.getLayerById && !seen.has(p.id)) {
        seen.add(p.id);
        p = engine.getLayerById(p.parentId);
        if (p && p.type === 'scene3d' && p.isGroup) { groups.add(p.id); break; }
      }
    });
    if (!groups.size && !targets.some((t) => t && t.type === 'object3d')) return false;
    groups.forEach((gid) => { try { engine.generate(gid); } catch (_) { /* keep UI alive */ } });
    return true;
  };
  UI.syncObject3dPen = syncObject3dPen;

  const requireDeps = (name) => {
    if (!DEPS) {
      throw new Error(`LayersPanel.${name} invoked before LayersPanel.bind(deps) — load order broken`);
    }
    return DEPS;
  };

  // ── TUX-012 — touch row template switch ───────────────────────────────────
  // One predicate decides which row template renderLayers builds. Coarse pointers
  // (or an explicit `touch-ui` body class) get the two-row template with a
  // reorder grip and a ⋯ button; everything else keeps the desktop template.
  // Viewport width is never part of the test (Decision Q1).
  const _lvlTouchRows = () => {
    try {
      if (typeof G.matchMedia === 'function' && G.matchMedia('(pointer: coarse)').matches) return true;
    } catch (_) { /* matchMedia unavailable */ }
    return !!(G.document && G.document.body && G.document.body.classList.contains('touch-ui'));
  };

  // Re-render when the template choice flips (pointer type change, touch-ui toggled).
  const _lvlInstallTouchWatch = (ui) => {
    if (!ui || ui._lvlTouchWatch) return;
    ui._lvlTouchWatch = true;
    let last = _lvlTouchRows();
    const check = () => {
      const now = _lvlTouchRows();
      if (now === last) return;
      last = now;
      if (typeof ui.renderLayers === 'function') ui.renderLayers();
    };
    try {
      const mq = typeof G.matchMedia === 'function' ? G.matchMedia('(pointer: coarse)') : null;
      if (mq && typeof mq.addEventListener === 'function') mq.addEventListener('change', check);
      else if (mq && typeof mq.addListener === 'function') mq.addListener(check);
    } catch (_) { /* noop */ }
    try {
      if (G.document && G.document.body && typeof G.MutationObserver === 'function') {
        new G.MutationObserver(check).observe(G.document.body, { attributes: true, attributeFilter: ['class'] });
      }
    } catch (_) { /* noop */ }
  };

  function renderLayers() {
    const { SETTINGS, escapeHtml } = requireDeps('renderLayers');
    _lvlInstallTouchWatch(this);
      const list = document.getElementById('layer-list');
      if (!list) return;
      list.innerHTML = '';
      // TUX-038: the double-tap interval is the gap between two pointerdown event timeStamps
      // (the browser stamps them when it queues them). Date.now() at handler run time drifts when the
      // main thread is busy, so a real double-tap read as two slow taps. One delegated listener, once.
      if (!list._vecturaPdStamp) {
        list._vecturaPdStamp = true;
        list.addEventListener('pointerdown', (ev) => {
          const row = ev.target?.closest?.('[data-lvl-id]');
          this._lvlPdId = row ? row.dataset.lvlId : null;
          this._lvlPdStamp = ev.timeStamp;
        }, true);
      }

      const engine = this.app.engine;
      const allLayers = engine.layers || [];
      const renderer = this.app.renderer;
      if (!engine) return;

      // ── Pen assignment (reused) ─────────────────────────────────
      const buildPenAssignment = () =>
        `<div class="pen-assign"><button class="pen-pill" type="button" aria-label="Assign pen" title="Assign pen"><div class="pen-icon"></div></button><div class="pen-menu hidden"></div></div>`;

      const wirePenAssignment = (el, owner, getTargets) => {
        const penMenu = el.querySelector('.pen-menu');
        const penPill = el.querySelector('.pen-pill');
        const penIcon = el.querySelector('.pen-icon');
        if (!penMenu || !penPill || !penIcon) return;
        const pens = SETTINGS.pens || [];
        const applyPen = (pen, options = {}) => {
          if (!pen) return;
          const { render = true, syncTargets = true } = options;
          if (syncTargets) {
            const targets = getTargets();
            targets.forEach((target) => {
              target.penId = pen.id;
              target.color = pen.color;
              target.strokeWidth = pen.width;
              target.lineCap = target.lineCap || owner.lineCap || 'round';
            });
            // U3 — an Object 3D row routes ink through its style pen.
            if (syncObject3dPen(this.app, targets, pen)) {
              try { this.storeLayerParams && targets.forEach((t) => this.storeLayerParams(t)); } catch (_) { /* */ }
              try { if (this.buildControls) this.buildControls(); } catch (_) { /* */ }
            }
          }
          penIcon.style.background = pen.color;
          penIcon.style.color = pen.color;
          penIcon.style.setProperty('--pen-width', pen.width);
          penIcon.title = pen.name;
          penMenu.querySelectorAll('.pen-option').forEach((opt) => {
            opt.classList.toggle('active', opt.dataset.penId === pen.id);
            opt.setAttribute('aria-pressed', opt.dataset.penId === pen.id ? 'true' : 'false');
          });
          if (render) { this.renderLayers(); this.app.render(); }
        };
        const current = pens.find((pen) => pen.id === owner.penId) || pens[0];
        if (current) applyPen(current, { render: false, syncTargets: false });
        // SECURITY: pen records can originate from untrusted .vectura files.
        // Build the menu via DOM APIs so pen.id / pen.color / pen.width are
        // never interpolated into HTML. Validators on the import path (see
        // src/core/pen-validate.js) keep these to safe shapes, but defense
        // in depth: setAttribute / style.background keep the attribute/value
        // contexts safely separated.
        penMenu.textContent = '';
        pens.forEach((pen) => {
          const btn = penMenu.ownerDocument.createElement('button');
          btn.type = 'button';
          btn.className = 'pen-option';
          btn.setAttribute('data-pen-id', `${pen.id ?? ''}`);
          btn.setAttribute('aria-pressed', pen.id === owner.penId ? 'true' : 'false');
          const icon = penMenu.ownerDocument.createElement('span');
          icon.className = 'pen-icon';
          icon.style.background = `${pen.color ?? ''}`;
          icon.style.color = `${pen.color ?? ''}`;
          icon.style.setProperty('--pen-width', `${pen.width ?? ''}`);
          const nameEl = penMenu.ownerDocument.createElement('span');
          nameEl.className = 'pen-option-name';
          nameEl.textContent = `${pen.name ?? ''}`;
          btn.appendChild(icon);
          btn.appendChild(nameEl);
          penMenu.appendChild(btn);
        });
        penMenu.onclick = (e) => {
          const opt = e.target.closest('.pen-option');
          if (!opt) return;
          e.stopPropagation();
          if (this.app.pushHistory) this.app.pushHistory();
          applyPen(pens.find((pen) => pen.id === opt.dataset.penId));
          penMenu.classList.add('hidden');
        };
        penPill.onclick = (e) => {
          e.stopPropagation();
          if (this.openPenMenu && this.openPenMenu !== penMenu) this.openPenMenu.classList.add('hidden');
          penMenu.classList.toggle('hidden');
          this.openPenMenu = penMenu.classList.contains('hidden') ? null : penMenu;
        };
        el.ondragover = (ev) => {
          const types = Array.from(ev.dataTransfer?.types || []);
          if (!types.length || types.includes('text/pen-id') || types.includes('text/plain')) {
            ev.preventDefault(); el.classList.add('dragging');
          }
        };
        el.ondragleave = () => el.classList.remove('dragging');
        el.ondrop = (ev) => {
          ev.preventDefault(); el.classList.remove('dragging');
          const penId = ev.dataTransfer.getData('text/pen-id') || ev.dataTransfer.getData('text/plain');
          const next = pens.find((pen) => pen.id === penId);
          if (!next) return;
          if (this.app.pushHistory) this.app.pushHistory();
          applyPen(next); penMenu.classList.add('hidden');
        };
      };

      // ── V8 drag (HTML5) ─────────────────────────────────────────
      // canArm: the dragged layer is eligible to become a mask source.
      // maskDrop: Shift was held at dragover (used to arm mask-create on drop).
      // Shift is used instead of CMD/Ctrl because macOS Chrome interprets CMD+drag
      // as an OS-level alias gesture and silently cancels the drop event; Shift has
      // no OS-level drag interpretation. Modifier state is read live from each
      // DragEvent because keydown/keyup are suppressed during an HTML5 drag.
      const _lvlDRAG = { id: null, maskDrop: false, canArm: false, maskTargetId: null };
      const _lvlClrDrop = (el) =>
        el.classList.remove('lvl-drop-before', 'lvl-drop-after', 'lvl-drop-into', 'lvl-drop-mask', 'lvl-drop-exit', 'lvl-drop-refuse');
      const _lvlClrAllDrop = () =>
        list.querySelectorAll('.lvl-drop-before,.lvl-drop-after,.lvl-drop-into,.lvl-drop-mask,.lvl-drop-exit,.lvl-drop-refuse')
          .forEach(_lvlClrDrop);

      const setHint = (msg) => {
        const bar = document.getElementById('layer-status-bar');
        if (!bar) return;
        bar.innerHTML = '';
        if (msg) {
          const h = document.createElement('span'); h.className = 'lvl-s-hint';
          h.textContent = '⟶ ' + msg; bar.appendChild(h);
        } else { _lvlBuildStatusBar(); }
      };

      // Inline cue for a refused scene drop: the status bar line, then back to normal.
      let _lvlRefuseTimers = [];
      const _lvlRefuse = (msg) => {
        _lvlRefuseTimers.forEach(clearTimeout);
        _lvlClrAllDrop();
        // After dragend has rebuilt the status bar.
        _lvlRefuseTimers = [setTimeout(() => setHint(msg), 30), setTimeout(() => setHint(null), 2400)];
      };
      // Same verdict while hovering, so the cue shows before the drop.
      const _lvlHoverRefusal = (tgtLayer) => {
        const src = engine.getLayerById?.(_lvlDRAG.id);
        if (!src || !tgtLayer) return null;
        const dest = this.sceneNestContainerFor?.(tgtLayer)?.id ?? tgtLayer.parentId ?? null;
        return this.sceneDropRefusal?.(src, dest) || null;
      };

      const _lvlDoMove = (srcId, tgtId, pos) => {
        if (!srcId || !tgtId || srcId === tgtId) return;
        const src = engine.getLayerById?.(srcId);
        const tgt = engine.getLayerById?.(tgtId);
        if (!src || !tgt) return;
        // 3D review: lights, ground and objects stay in a scene (objects may hop to another scene).
        {
          const dest = pos === 'into' ? tgt.id : (this.sceneNestContainerFor?.(tgt)?.id ?? tgt.parentId ?? null);
          const why = this.sceneDropRefusal?.(src, dest);
          if (why) { _lvlRefuse(why); return; }
        }
        if (pos === 'into') {
          if (!this.canLayerAcceptChildren?.(tgt)) return;
          if (this.isDescendant?.(srcId, tgtId)) return;
          this.assignLayersToParent(tgtId, [src], {
            captureHistory: true, selectAssigned: true, primaryId: srcId,
          });
          this.renderLayers(); this.app.render(); return;
        }
        // Scene-tree — an object3d dropped BEFORE/AFTER a scene member (the scene
        // group header OR any of its child cards) NESTS into that scene container
        // instead of popping out to root. Only the narrow header "into" band used
        // to nest; every other drop left parentId untouched and the object never
        // rendered in the scene. Reordering WITHIN the same container (parentId
        // already matches) falls through to the normal reorder path below.
        // assignLayersToParent reverts a booleanGroup3d operand's role to 'solid'.
        if (src.type === 'object3d') {
          const container = this.sceneNestContainerFor?.(tgt);
          if (container && container.id !== src.parentId
              && !this.isDescendant?.(container.id, srcId)) {
            this.assignLayersToParent(container.id, [src], {
              captureHistory: true, selectAssigned: true, primaryId: srcId,
            });
            this.renderLayers(); this.app.render(); return;
          }
        }
        const selectedSet = new Set([srcId]);
        const currentOrder = engine.layers.map((l) => l.id).reverse();
        const nextOrder = currentOrder.filter((id) => id !== srcId);
        const newTgtIdx = nextOrder.indexOf(tgtId);
        if (newTgtIdx === -1) return;
        let insertAt = pos === 'before' ? newTgtIdx + 1 : newTgtIdx;
        // When inserting 'before' a group/modifier, jump past all its descendants in
        // the reversed order. Without this, normalizeGroupOrder moves the group back
        // to just after its last child, which silently undoes the reorder.
        if (pos === 'before' && (tgt.isGroup || _lvlIsMaskSrc(tgtId))) {
          const descIds = [];
          const q = [tgtId];
          while (q.length) {
            const pid = q.shift();
            engine.layers.filter((l) => l.parentId === pid).forEach((l) => { descIds.push(l.id); q.push(l.id); });
          }
          if (descIds.length) {
            const maxDescIdx = Math.max(...descIds.map((id) => nextOrder.indexOf(id)).filter((i) => i >= 0));
            if (maxDescIdx >= insertAt) insertAt = maxDescIdx + 1;
          }
        }
        nextOrder.splice(insertAt, 0, srcId);
        const nextEngineOrder = nextOrder.slice().reverse();
        const map = new Map(engine.layers.map((l) => [l.id, l]));
        const prevId = nextOrder[insertAt - 1] || null;
        const nextId2 = nextOrder[insertAt + 1] || null;
        if (this.shouldLeaveParentScope?.(src, prevId, nextId2, selectedSet)) {
          // Unparent to the drop-target's own scope, not unconditionally to root.
          // This preserves intermediate levels (e.g. mask → group → child).
          const newParentId = tgt?.parentId ?? null;
          if (this.app.pushHistory) this.app.pushHistory();
          // Scene-tree Increment C — an object3d leaving a boolean group reverts
          // to a plain 'solid' role.
          const oldParent = src.parentId ? engine.getLayerById?.(src.parentId) : null;
          src.parentId = newParentId;
          if (src.type === 'object3d' && src.params && oldParent?.type === 'booleanGroup3d') {
            src.params.role = 'solid';
          }
          engine.layers = nextEngineOrder.map((id) => map.get(id)).filter(Boolean);
          this.normalizeGroupOrder?.();
          this.app.computeDisplayGeometry?.();
          this.app.setSelection?.([srcId], srcId);
          this.app.engine.setActiveLayerId?.(srcId);
          this.renderLayers(); this.app.render(); return;
        }
        const hasChanged = nextEngineOrder.some((id, i) => id !== engine.layers[i]?.id);
        if (!hasChanged) return;
        if (this.app.pushHistory) this.app.pushHistory();
        engine.layers = nextEngineOrder.map((id) => map.get(id)).filter(Boolean);
        this.normalizeGroupOrder?.();
        this.renderLayers(); this.app.render();
      };

      const _lvlDoMaskCreate = (draggedId, targetId) => {
        if (!draggedId || !targetId || draggedId === targetId) return;
        const src = engine.getLayerById?.(draggedId);
        const tgt = engine.getLayerById?.(targetId);
        if (!src || !tgt) return;
        if (!src.maskCapabilities?.canSource) return;
        if (this.app.pushHistory) this.app.pushHistory();
        src.mask = src.mask || {};
        src.mask.enabled = true;
        this.assignLayersToParent(src.id, [tgt], { captureHistory: false });
        engine.computeAllDisplayGeometry?.();
        renderer?.setSelection?.([src.id], src.id);
        this.renderLayers(); this.app.render?.();
      };

      // HTML5 drag events carry no pointerType, so the shared modifier reader returns the plain Shift
      // key (a mouse drag). The touch route to "make clipping mask" is the layer menu, not a drag.
      const _dndShift = (e) => Boolean(window.Vectura?.InputModifiers?.readModifiers?.(e)?.shift);

      // _bindCardTouchDrag: touch reorder. TUX-044's PointerReorder builds on this function.
      // TUX-034a removed the 350 ms card hold: a hold on the card body now opens the layer
      // menu (TouchHold). Reorder starts only from the `.lvl-grip` handle (`immediate`), after
      // about `gripDragPx` of movement. A plain card touch never reorders.
      // `handle` (default: the card) is the element the touch listeners live on.
      const _bindCardTouchDrag = (el, layer, { immediate = false, handle = el } = {}) => {
        if (!immediate) return; // card body: TouchHold owns the hold; nothing to bind here.
        let isDragging = false;
        let startTouchId = null;
        let startX = 0;
        let startY = 0;
        let lastTargetId = null;
        let lastPos = null;
        let restoreDraggable = null; // the native-drag state the touch disabled (see touchstart)

        const finishDrag = (commit) => {
          stopEdgeScroll();
          if (restoreDraggable !== null) { el.draggable = restoreDraggable; restoreDraggable = null; }
          if (isDragging) {
            if (commit && lastTargetId && lastPos) {
              if (lastPos?.startsWith('exit-')) {
                _lvlDoExitGroup(layer.id, lastTargetId, lastPos.slice(5));
              } else if (lastPos === 'mask') {
                const draggedLayer = engine.getLayerById?.(layer.id);
                if (draggedLayer) {
                  if (this.app.pushHistory) this.app.pushHistory();
                  this.assignLayersToParent(lastTargetId, [draggedLayer], { captureHistory: false });
                  this.renderLayers(); this.app.render?.();
                }
              } else {
                const tgtLayer = engine.getLayerById?.(lastTargetId);
                const maskSrcId = tgtLayer?.parentId && _lvlIsMaskSrc(tgtLayer.parentId)
                  ? tgtLayer.parentId : null;
                const draggedLayer = maskSrcId ? engine.getLayerById?.(layer.id) : null;
                if (maskSrcId && draggedLayer && draggedLayer.parentId !== maskSrcId) {
                  if (this.app.pushHistory) this.app.pushHistory();
                  this.assignLayersToParent(maskSrcId, [draggedLayer], { captureHistory: false });
                  this.renderLayers(); this.app.render?.();
                } else {
                  const touchSrc = engine.getLayerById?.(layer.id);
                  const touchTgt = engine.getLayerById?.(lastTargetId);
                  if (lastPos === 'before' && touchSrc?.parentId === lastTargetId && (touchTgt?.isGroup || _lvlIsMaskSrc(lastTargetId))) {
                    _lvlDoExitGroup(layer.id, lastTargetId, 'above');
                  } else {
                    _lvlDoMove(layer.id, lastTargetId, lastPos);
                  }
                }
              }
            }
            el.classList.remove('dragging');
            el.style.pointerEvents = '';
            _lvlDRAG.id = null;
            _lvlClrAllDrop();
            setHint(null);
          }
          isDragging = false;
          startTouchId = null;
          lastTargetId = null;
          lastPos = null;
        };

        const beginDrag = () => {
          isDragging = true;
          _lvlDRAG.id = layer.id;
          el.classList.add('dragging');
        };

        handle.addEventListener('touchstart', (e) => {
          if (e.touches.length !== 1) { finishDrag(false); return; }
          // Disable native drag immediately so the browser does not intercept the touch
          // as an element drag gesture.
          if (restoreDraggable === null) restoreDraggable = el.draggable;
          el.draggable = false;
          const t = e.touches[0];
          startTouchId = t.identifier;
          startX = t.clientX;
          startY = t.clientY;
        }, { passive: true });

        // TUX-044 req 5: a finger that rests near the list's top or bottom edge fires no touchmove, so a
        // frame loop scrolls the list and re-targets the drop row under the resting finger.
        let dragPoint = null;
        let edgeRaf = 0;
        const stopEdgeScroll = () => { if (edgeRaf) cancelAnimationFrame(edgeRaf); edgeRaf = 0; dragPoint = null; };
        const startEdgeScroll = () => {
          if (edgeRaf) return;
          const tick = () => {
            edgeRaf = 0;
            if (!isDragging || !dragPoint) return;
            const r = list.getBoundingClientRect();
            const zone = Math.min(48, r.height / 3);
            const maxStep = 14;
            let dy = 0;
            if (dragPoint.clientY < r.top + zone) dy = -Math.ceil(maxStep * Math.min(1, (r.top + zone - dragPoint.clientY) / zone));
            else if (dragPoint.clientY > r.bottom - zone) dy = Math.ceil(maxStep * Math.min(1, (dragPoint.clientY - (r.bottom - zone)) / zone));
            if (dy) {
              const before = list.scrollTop;
              list.scrollTop = before + dy;
              if (list.scrollTop !== before) track(dragPoint);
            }
            edgeRaf = requestAnimationFrame(tick);
          };
          edgeRaf = requestAnimationFrame(tick);
        };
        const track = (t) => {
          el.style.pointerEvents = 'none';
          let below = document.elementFromPoint(t.clientX, t.clientY);
          // A group-exit strip only counts for a row inside that group. Elsewhere, the row just above it takes the
          // drop, so a finger resting at the list's bottom edge still reaches the last row (TUX-044 req 5).
          const rawExit = below?.closest('[data-lvl-exit-group]');
          if (rawExit && engine.getLayerById?.(_lvlDRAG.id)?.parentId !== rawExit.dataset.lvlExitGroup) {
            below = document.elementFromPoint(t.clientX, rawExit.getBoundingClientRect().top - 2);
          }
          el.style.pointerEvents = '';
          _lvlClrAllDrop();
          lastTargetId = null;
          lastPos = null;

          // Check for group-exit zone first
          const exitZone = below?.closest('[data-lvl-exit-group]');
          if (exitZone) {
            const src = engine.getLayerById?.(_lvlDRAG.id);
            const gid = exitZone.dataset.lvlExitGroup;
            if (src?.parentId === gid) {
              exitZone.classList.add('lvl-drop-exit');
              setHint('Drop outside group');
              lastTargetId = gid;
              lastPos = 'exit-' + exitZone.dataset.lvlExitDir;
            }
          } else {
            const targetCard = below?.closest('[data-lvl-id]');
            const targetId = targetCard?.dataset?.lvlId;
            if (targetId && targetId !== layer.id && targetCard) {
              const r = targetCard.getBoundingClientRect();
              const pct = (t.clientY - r.top) / r.height;
              const isGrp = targetCard.classList.contains('lvl-grp-hdr');
              const isMaskSrc = _lvlIsMaskSrc(targetId);
              const tgtLayer = engine.getLayerById?.(targetId);
              const isMaskedChild = !!(tgtLayer?.parentId && _lvlIsMaskSrc(tgtLayer.parentId));
              let pos, cssClass, hint;
              if (isGrp) {
                pos = pct < 0.35 ? 'before' : pct > 0.65 ? 'after' : 'into';
                cssClass = pos === 'into' ? 'lvl-drop-into' : pos === 'before' ? 'lvl-drop-before' : 'lvl-drop-after';
                const touchDragSrc = engine.getLayerById?.(_lvlDRAG.id);
                hint = pos === 'into' ? 'Drop into group'
                  : (pos === 'before' && touchDragSrc?.parentId === targetId) ? 'Drop outside group'
                  : null;
              } else if (isMaskSrc) {
                pos = pct < 0.2 ? 'before' : pct > 0.8 ? 'after' : 'mask';
                cssClass = pos === 'mask' ? 'lvl-drop-mask' : pos === 'before' ? 'lvl-drop-before' : 'lvl-drop-after';
                const touchDragSrc2 = engine.getLayerById?.(_lvlDRAG.id);
                hint = pos === 'mask' ? 'Add to clipping mask'
                  : (pos === 'before' && touchDragSrc2?.parentId === targetId) ? 'Drop outside group'
                  : null;
              } else {
                pos = pct < 0.5 ? 'before' : 'after';
                cssClass = pos === 'before' ? 'lvl-drop-before' : 'lvl-drop-after';
                hint = isMaskedChild ? 'Drop inside clipping mask' : null;
              }
              targetCard.classList.add(cssClass);
              setHint(hint);
              lastTargetId = targetId;
              lastPos = pos;
            }
            // No exit zone or card found — check for over-drag beyond panel bounds
            if (!lastTargetId) {
              const items = list.querySelectorAll('[data-layer-id]');
              if (items.length) {
                const firstR = items[0].getBoundingClientRect();
                const lastR = items[items.length - 1].getBoundingClientRect();
                const src = engine.getLayerById?.(_lvlDRAG.id);
                if (t.clientY < firstR.top) {
                  if (src?.parentId) {
                    lastTargetId = src.parentId;
                    lastPos = 'exit-above';
                    items[0].classList.add('lvl-drop-before');
                    setHint('Drop outside group');
                  } else {
                    lastTargetId = items[0].dataset.layerId;
                    lastPos = 'before';
                    items[0].classList.add('lvl-drop-before');
                  }
                } else if (t.clientY > lastR.bottom) {
                  if (src?.parentId) {
                    lastTargetId = src.parentId;
                    lastPos = 'exit-below';
                    items[items.length - 1].classList.add('lvl-drop-after');
                    setHint('Drop outside group');
                  } else {
                    lastTargetId = items[items.length - 1].dataset.layerId;
                    lastPos = 'after';
                    items[items.length - 1].classList.add('lvl-drop-after');
                  }
                }
              }
            }
          }
        };

        handle.addEventListener('touchmove', (e) => {
          const t = Array.from(e.touches).find((tt) => tt.identifier === startTouchId);
          if (!t) return;
          if (!isDragging) {
            // The grip owns its touch (touch-action: none): never let the list scroll from it.
            if (e.cancelable) e.preventDefault();
            const slop = (G.Vectura?.TOUCH_HOLD?.gripDragPx);
            if (Math.hypot(t.clientX - startX, t.clientY - startY) < slop) return;
            beginDrag();
          }
          e.preventDefault();
          dragPoint = { clientX: t.clientX, clientY: t.clientY };
          track(dragPoint);
          startEdgeScroll();
        }, { passive: false });

        handle.addEventListener('touchend', () => finishDrag(true));
        handle.addEventListener('touchcancel', () => finishDrag(false));
      };

      const bindCardDrag = (el, layer) => {
        // touch-alt: TUX-044 via _bindCardTouchDrag - the .lvl-grip reorders by finger; HTML5 DnD is the mouse path
        el.draggable = true;

        el.addEventListener('dragstart', (e) => {
          const isSingleSel = renderer?.selectedLayerIds?.size === 1 && renderer.selectedLayerIds.has(layer.id);
          const canArm = isSingleSel && Boolean(layer.maskCapabilities?.canSource);
          const armMask = canArm && _dndShift(e);
          _lvlDRAG.id = layer.id;
          _lvlDRAG.canArm = canArm;
          _lvlDRAG.maskDrop = armMask;
          e.dataTransfer.effectAllowed = 'all';
          requestAnimationFrame(() => {
            el.classList.add('dragging');
            if (_lvlDRAG.maskDrop) {
              const maskBtn = el.querySelector('.mask-btn');
              if (maskBtn) {
                maskBtn.classList.remove('mask-drop-armed');
                void maskBtn.offsetWidth;
                maskBtn.classList.add('mask-drop-armed');
              }
            }
          });
        });

        el.addEventListener('dragend', () => {
          _lvlDRAG.id = null;
          _lvlDRAG.maskDrop = false;
          _lvlDRAG.canArm = false;
          _lvlDRAG.maskTargetId = null;
          el.classList.remove('dragging');
          const maskBtn = el.querySelector('.mask-btn');
          if (maskBtn) maskBtn.classList.remove('mask-drop-armed');
          _lvlClrAllDrop();
          setHint(null);
        });
      };

      const addCardDropZone = (el, layer) => {
        el.addEventListener('dragover', (e) => {
          if (!_lvlDRAG.id || _lvlDRAG.id === layer.id) return;
          e.preventDefault(); e.stopPropagation();
          _lvlClrDrop(el);
          _lvlDRAG.maskDrop = _lvlDRAG.canArm && _dndShift(e);
          if (_lvlDRAG.maskDrop) {
            _lvlDRAG.maskTargetId = layer.id;
            el.classList.add('lvl-drop-mask');
            e.dataTransfer.dropEffect = 'move';
            setHint('Make clipping mask');
            return;
          }
          _lvlDRAG.maskTargetId = null;
          const refusal = _lvlHoverRefusal(layer);
          if (refusal) { e.dataTransfer.dropEffect = 'none'; el.classList.add('lvl-drop-refuse'); setHint(refusal); return; }
          const r = el.getBoundingClientRect(), pct = (e.clientY - r.top) / r.height;
          el.classList.add(pct < 0.5 ? 'lvl-drop-before' : 'lvl-drop-after');
          e.dataTransfer.dropEffect = 'move';
        });
        el.addEventListener('dragleave', (e) => { if (!el.contains(e.relatedTarget)) { _lvlClrDrop(el); setHint(null); } });
        el.addEventListener('drop', (e) => {
          e.preventDefault();
          if (_lvlDRAG.canArm && _lvlDRAG.maskDrop && _lvlDRAG.id && _lvlDRAG.id !== layer.id) {
            _lvlClrDrop(el); setHint(null);
            _lvlDoMaskCreate(_lvlDRAG.id, layer.id);
            return;
          }
          const pos = el.classList.contains('lvl-drop-before') ? 'before' : 'after';
          _lvlClrDrop(el); setHint(null);
          if (_lvlDRAG.id && _lvlDRAG.id !== layer.id) _lvlDoMove(_lvlDRAG.id, layer.id, pos);
        });
      };

      const addGrpDropZone = (el, layer) => {
        el.addEventListener('dragover', (e) => {
          if (!_lvlDRAG.id || _lvlDRAG.id === layer.id) return;
          e.preventDefault(); e.stopPropagation();
          _lvlClrDrop(el);
          _lvlDRAG.maskDrop = _lvlDRAG.canArm && _dndShift(e);
          if (_lvlDRAG.maskDrop) {
            _lvlDRAG.maskTargetId = layer.id;
            el.classList.add('lvl-drop-mask');
            e.dataTransfer.dropEffect = 'move';
            setHint('Make clipping mask');
            return;
          }
          _lvlDRAG.maskTargetId = null;
          const r = el.getBoundingClientRect(), pct = (e.clientY - r.top) / r.height;
          const zone = pct < 0.35 ? 'lvl-drop-before' : pct > 0.65 ? 'lvl-drop-after' : 'lvl-drop-into';
          const gSrc = engine.getLayerById?.(_lvlDRAG.id);
          const gDest = zone === 'lvl-drop-into' ? layer.id
            : (zone === 'lvl-drop-before' && gSrc?.parentId === layer.id) ? (layer.parentId ?? null)
            : (this.sceneNestContainerFor?.(layer)?.id ?? layer.parentId ?? null);
          const gWhy = this.sceneDropRefusal?.(gSrc, gDest);
          if (gWhy) { e.dataTransfer.dropEffect = 'none'; el.classList.add('lvl-drop-refuse'); setHint(gWhy); return; }
          el.classList.add(zone);
          e.dataTransfer.dropEffect = 'move';
          const draggedSrc = engine.getLayerById?.(_lvlDRAG.id);
          const isOwnChild = draggedSrc?.parentId === layer.id;
          setHint(zone === 'lvl-drop-into' ? 'Drop into group'
            : (zone === 'lvl-drop-before' && isOwnChild) ? 'Drop outside group'
            : null);
        });
        el.addEventListener('dragleave', (e) => {
          if (!el.contains(e.relatedTarget)) { _lvlClrDrop(el); setHint(null); }
        });
        el.addEventListener('drop', (e) => {
          e.preventDefault();
          if (_lvlDRAG.canArm && _lvlDRAG.maskDrop && _lvlDRAG.id && _lvlDRAG.id !== layer.id) {
            _lvlClrDrop(el); setHint(null);
            _lvlDoMaskCreate(_lvlDRAG.id, layer.id);
            return;
          }
          const zone = el.classList.contains('lvl-drop-before') ? 'before'
                     : el.classList.contains('lvl-drop-into') ? 'into' : 'after';
          _lvlClrDrop(el); setHint(null);
          if (_lvlDRAG.id && _lvlDRAG.id !== layer.id
              && !this.isDescendant?.(layer.id, _lvlDRAG.id)) {
            const draggedSrc2 = engine.getLayerById?.(_lvlDRAG.id);
            // exit-above: own child dropped on group header's top zone → exit group, land above
            if (zone === 'before' && draggedSrc2?.parentId === layer.id) {
              _lvlDoExitGroup(_lvlDRAG.id, layer.id, 'above');
            } else {
              _lvlDoMove(_lvlDRAG.id, layer.id, zone);
            }
          }
        });
      };

      const addMaskSrcDropZone = (el, srcLayer) => {
        el.addEventListener('dragover', (e) => {
          if (!_lvlDRAG.id || _lvlDRAG.id === srcLayer.id) return;
          e.preventDefault(); e.stopPropagation();
          _lvlClrDrop(el);
          _lvlDRAG.maskDrop = _lvlDRAG.canArm && _dndShift(e);
          if (_lvlDRAG.maskDrop) {
            _lvlDRAG.maskTargetId = srcLayer.id;
            el.classList.add('lvl-drop-mask');
            e.dataTransfer.dropEffect = 'move';
            setHint('Make clipping mask');
            return;
          }
          _lvlDRAG.maskTargetId = null;
          const r = el.getBoundingClientRect(), pct = (e.clientY - r.top) / r.height;
          const zone = pct < 0.2 ? 'lvl-drop-before' : pct > 0.8 ? 'lvl-drop-after' : 'lvl-drop-mask';
          el.classList.add(zone);
          e.dataTransfer.dropEffect = 'move';
          const isDraggingDescendant = _lvlDRAG.id ? this.isDescendant?.(_lvlDRAG.id, srcLayer.id) : false;
          setHint(zone === 'lvl-drop-mask' ? 'Add to clipping mask'
            : (zone === 'lvl-drop-before' && isDraggingDescendant) ? 'Drop outside group'
            : null);
        });
        el.addEventListener('dragleave', (e) => {
          if (!el.contains(e.relatedTarget)) { _lvlClrDrop(el); setHint(null); }
        });
        el.addEventListener('drop', (e) => {
          e.preventDefault();
          if (_lvlDRAG.canArm && _lvlDRAG.maskDrop && _lvlDRAG.id && _lvlDRAG.id !== srcLayer.id) {
            _lvlClrDrop(el); setHint(null);
            _lvlDoMaskCreate(_lvlDRAG.id, srcLayer.id);
            return;
          }
          const isMask = el.classList.contains('lvl-drop-mask');
          const pos = el.classList.contains('lvl-drop-before') ? 'before' : isMask ? null : 'after';
          _lvlClrDrop(el); setHint(null);
          if (_lvlDRAG.id && _lvlDRAG.id !== srcLayer.id) {
            if (isMask) {
              const draggedLayer = engine.getLayerById?.(_lvlDRAG.id);
              if (draggedLayer) {
                if (this.app.pushHistory) this.app.pushHistory();
                this.assignLayersToParent(srcLayer.id, [draggedLayer], { captureHistory: false });
                this.renderLayers(); this.app.render?.();
              }
            } else if (pos) {
              const draggedSrc = engine.getLayerById?.(_lvlDRAG.id);
              if (pos === 'before' && draggedSrc?.parentId === srcLayer.id) {
                _lvlDoExitGroup(_lvlDRAG.id, srcLayer.id, 'above');
              } else {
                _lvlDoMove(_lvlDRAG.id, srcLayer.id, pos);
              }
            }
          }
        });
      };

      const addMaskedCardDropZone = (el, layer, maskSrcId) => {
        el.addEventListener('dragover', (e) => {
          if (!_lvlDRAG.id || _lvlDRAG.id === layer.id) return;
          e.preventDefault(); e.stopPropagation();
          _lvlClrDrop(el);
          _lvlDRAG.maskDrop = _lvlDRAG.canArm && _dndShift(e);
          if (_lvlDRAG.maskDrop) {
            _lvlDRAG.maskTargetId = layer.id;
            el.classList.add('lvl-drop-mask');
            e.dataTransfer.dropEffect = 'move';
            setHint('Make clipping mask');
            return;
          }
          _lvlDRAG.maskTargetId = null;
          const r = el.getBoundingClientRect(), pct = (e.clientY - r.top) / r.height;
          el.classList.add(pct < 0.5 ? 'lvl-drop-before' : 'lvl-drop-after');
          e.dataTransfer.dropEffect = 'move';
          setHint('Drop inside clipping mask');
        });
        el.addEventListener('dragleave', (e) => { if (!el.contains(e.relatedTarget)) { _lvlClrDrop(el); setHint(null); } });
        el.addEventListener('drop', (e) => {
          e.preventDefault();
          if (_lvlDRAG.canArm && _lvlDRAG.maskDrop && _lvlDRAG.id && _lvlDRAG.id !== layer.id) {
            _lvlClrDrop(el); setHint(null);
            _lvlDoMaskCreate(_lvlDRAG.id, layer.id);
            return;
          }
          const pos = el.classList.contains('lvl-drop-before') ? 'before' : 'after';
          _lvlClrDrop(el); setHint(null);
          if (!_lvlDRAG.id || _lvlDRAG.id === layer.id) return;
          const draggedLayer = engine.getLayerById?.(_lvlDRAG.id);
          if (!draggedLayer) return;
          if (draggedLayer.parentId === maskSrcId) {
            _lvlDoMove(_lvlDRAG.id, layer.id, pos);
          } else {
            if (this.app.pushHistory) this.app.pushHistory();
            this.assignLayersToParent(maskSrcId, [draggedLayer], { captureHistory: false });
            this.renderLayers(); this.app.render?.();
          }
        });
      };

      // ── Group-exit drop logic ────────────────────────────────────
      const _lvlDoExitGroup = (srcId, groupId, dir) => {
        const src = engine.getLayerById?.(srcId);
        if (!src || src.parentId !== groupId) return;
        const selIds = [...(renderer?.selectedLayerIds || [])];
        const moverIds = [srcId,
          ...selIds.filter((id) => id !== srcId && engine.getLayerById?.(id)?.parentId === groupId)];
        const moverSet = new Set(moverIds);
        const engineIds = engine.layers.map((l) => l.id).filter((id) => !moverSet.has(id));

        // Pre-normalize: ensure the group sits just after its remaining descendants
        // so insertion logic works regardless of initial engine.layers order
        // (e.g. right after expandLayer the group precedes its children).
        const grpI0 = engineIds.indexOf(groupId);
        if (grpI0 !== -1) {
          const c0 = engineIds.reduce((acc, id, i) => {
            if (engine.getLayerById(id)?.parentId === groupId) acc.push(i);
            return acc;
          }, []);
          if (c0.length) {
            const maxC = Math.max(...c0);
            if (grpI0 !== maxC + 1) {
              engineIds.splice(grpI0, 1);
              const adj = maxC > grpI0 ? maxC - 1 : maxC;
              engineIds.splice(adj + 1, 0, groupId);
            }
          }
        }

        const grpIdx = engineIds.indexOf(groupId);
        let insertIdx;
        if (dir === 'below') {
          insertIdx = grpIdx + 1;
        } else {
          const childIdxs = engineIds.reduce((acc, id, i) => {
            if (engine.getLayerById(id)?.parentId === groupId) acc.push(i);
            return acc;
          }, []);
          insertIdx = childIdxs.length ? Math.min(...childIdxs) : grpIdx;
        }
        engineIds.splice(insertIdx, 0, ...moverIds);
        const movers = moverIds.map((id) => engine.getLayerById?.(id)).filter(Boolean);
        const grpLayer = engine.getLayerById?.(groupId);
        const newParentId = grpLayer?.parentId ?? null;
        for (const m of movers) {
          const why = this.sceneDropRefusal?.(m, newParentId);
          if (why) { _lvlRefuse(why); return; }
        }
        if (this.app.pushHistory) this.app.pushHistory();
        movers.forEach((m) => { m.parentId = newParentId; });
        // Scene-tree Increment C — an object3d dragged OUT of a boolean group
        // is no longer an operand; restore its plain 'solid' role.
        if (grpLayer?.type === 'booleanGroup3d') {
          movers.forEach((m) => { if (m.type === 'object3d' && m.params) m.params.role = 'solid'; });
        }
        const layerMap = new Map(engine.layers.map((l) => [l.id, l]));
        engine.layers = engineIds.map((id) => layerMap.get(id)).filter(Boolean);
        this.normalizeGroupOrder?.();
        this.app.computeDisplayGeometry?.();
        this.app.setSelection?.(moverIds, srcId);
        this.app.engine.setActiveLayerId?.(srcId);
        this.renderLayers();
        this.app.render();
      };

      const addExitGroupDropZone = (el, groupLayer, dir) => {
        el.addEventListener('dragover', (e) => {
          if (!_lvlDRAG.id) return;
          const src = engine.getLayerById?.(_lvlDRAG.id);
          if (!src || src.parentId !== groupLayer.id) return;
          e.preventDefault(); e.stopPropagation();
          _lvlClrAllDrop();
          el.classList.add('lvl-drop-exit');
          e.dataTransfer.dropEffect = 'move';
          setHint('Drop outside group');
        });
        el.addEventListener('dragleave', (e) => {
          if (!el.contains(e.relatedTarget)) { el.classList.remove('lvl-drop-exit'); setHint(null); }
        });
        el.addEventListener('drop', (e) => {
          e.preventDefault();
          el.classList.remove('lvl-drop-exit');
          setHint(null);
          if (!_lvlDRAG.id) return;
          _lvlDoExitGroup(_lvlDRAG.id, groupLayer.id, dir);
        });
      };

      // ── Boundary drop zones (top/bottom of stack) ───────────────
      // Update per-render references on list so one-time listeners stay current.
      // _lvlDRAG/etc are recreated each render; listeners close over the first
      // render's copies and go stale — reading via list._lvl* avoids that.
      list._lvlDrag = _lvlDRAG;
      list._lvlDoMoveRef = _lvlDoMove;
      list._lvlDoExitGroupRef = _lvlDoExitGroup;
      list._lvlDoMaskCreateRef = _lvlDoMaskCreate;
      list._lvlGetLayerRef = (id) => engine.getLayerById?.(id);
      list._lvlClrRef = _lvlClrAllDrop;
      list._lvlHintRef = setHint;

      if (!list._lvlBndryDrop) {
        list._lvlBndryDrop = true;

        list.addEventListener('dragover', (e) => {
          if (!list._lvlDrag?.id) return;
          e.preventDefault();
          // Cursor is on list background (not a card) — clear mask target so
          // an intentional move-off doesn't unexpectedly create a mask on drop.
          if (list._lvlDrag.maskTargetId) list._lvlDrag.maskTargetId = null;
          const items = list.querySelectorAll('[data-layer-id]');
          if (!items.length) return;
          const first = items[0], last = items[items.length - 1];
          list._lvlClrRef();
          if (e.clientY < first.getBoundingClientRect().bottom) {
            first.classList.add('lvl-drop-before');
          } else {
            last.classList.add('lvl-drop-after');
          }
          e.dataTransfer.dropEffect = 'move';
        });

        list.addEventListener('drop', (e) => {
          if (!list._lvlDrag?.id) return;
          e.preventDefault();
          // Fallback: if the drop missed the card but mask was armed, still create the mask.
          // This covers browsers that fire dragleave+drop on the list instead of the card.
          if (list._lvlDrag.maskDrop && list._lvlDrag.maskTargetId && list._lvlDrag.id !== list._lvlDrag.maskTargetId) {
            const tid = list._lvlDrag.maskTargetId;
            list._lvlClrRef(); list._lvlHintRef(null);
            list._lvlDoMaskCreateRef?.(list._lvlDrag.id, tid);
            return;
          }
          const before = list.querySelector('.lvl-drop-before');
          const after  = list.querySelector('.lvl-drop-after');
          list._lvlClrRef(); list._lvlHintRef(null);
          const dragId = list._lvlDrag.id;
          const dragSrc = list._lvlGetLayerRef?.(dragId);
          if (before && before.dataset.layerId !== dragId) {
            if (dragSrc?.parentId) {
              list._lvlDoExitGroupRef?.(dragId, dragSrc.parentId, 'above');
            } else {
              list._lvlDoMoveRef(dragId, before.dataset.layerId, 'before');
            }
          } else if (after && after.dataset.layerId !== dragId) {
            if (dragSrc?.parentId) {
              list._lvlDoExitGroupRef?.(dragId, dragSrc.parentId, 'below');
            } else {
              list._lvlDoMoveRef(dragId, after.dataset.layerId, 'after');
            }
          }
        });
      }

      const searchBar = document.getElementById('layer-search-bar');
      if (searchBar && !searchBar._lvlBndryDrop) {
        searchBar._lvlBndryDrop = true;

        searchBar.addEventListener('dragover', (e) => {
          if (!list._lvlDrag?.id) return;
          e.preventDefault();
          const first = list.querySelector('[data-layer-id]');
          if (!first) return;
          list._lvlClrRef();
          first.classList.add('lvl-drop-before');
          e.dataTransfer.dropEffect = 'move';
        });
        searchBar.addEventListener('dragleave', (e) => {
          if (!searchBar.contains(e.relatedTarget)) list._lvlClrRef?.();
        });
        searchBar.addEventListener('drop', (e) => {
          if (!list._lvlDrag?.id) return;
          e.preventDefault();
          const first = list.querySelector('[data-layer-id]');
          list._lvlClrRef(); list._lvlHintRef(null);
          const dragId = list._lvlDrag.id;
          if (first && first.dataset.layerId !== dragId) {
            const dragSrc = list._lvlGetLayerRef?.(dragId);
            if (dragSrc?.parentId) {
              list._lvlDoExitGroupRef?.(dragId, dragSrc.parentId, 'above');
            } else {
              list._lvlDoMoveRef(dragId, first.dataset.layerId, 'before');
            }
          }
        });
      }

      const statusBar = document.getElementById('layer-status-bar');
      if (statusBar && !statusBar._lvlBndryDrop) {
        statusBar._lvlBndryDrop = true;

        statusBar.addEventListener('dragover', (e) => {
          if (!list._lvlDrag?.id) return;
          e.preventDefault();
          const items = list.querySelectorAll('[data-layer-id]');
          if (!items.length) return;
          const last = items[items.length - 1];
          list._lvlClrRef();
          last.classList.add('lvl-drop-after');
          e.dataTransfer.dropEffect = 'move';
        });
        statusBar.addEventListener('dragleave', (e) => {
          if (!statusBar.contains(e.relatedTarget)) list._lvlClrRef?.();
        });
        statusBar.addEventListener('drop', (e) => {
          if (!list._lvlDrag?.id) return;
          e.preventDefault();
          const items = list.querySelectorAll('[data-layer-id]');
          list._lvlClrRef(); list._lvlHintRef(null);
          if (!items.length) return;
          const last = items[items.length - 1];
          const dragId = list._lvlDrag.id;
          if (last.dataset.layerId !== dragId) {
            const dragSrc = list._lvlGetLayerRef?.(dragId);
            if (dragSrc?.parentId) {
              list._lvlDoExitGroupRef?.(dragId, dragSrc.parentId, 'below');
            } else {
              list._lvlDoMoveRef(dragId, last.dataset.layerId, 'after');
            }
          }
        });
      }

      // ── Filter / search helpers ─────────────────────────────────
      const _lvlPenColor = (layer) => {
        if (layer.penId) {
          const pen = engine.getPenById?.(layer.penId)
                   ?? (SETTINGS.pens || []).find((p) => p.id === layer.penId);
          if (pen?.color) return pen.color;
        }
        return layer.color || '#71717a';
      };

      const _lvlBarColor = (layer) => {
        const pid = SETTINGS.layerBarPaletteId || 'prism';
        if (pid === 'pen-color') return _lvlPenColor(layer);
        const palette = (window.Vectura.LAYER_PALETTES || []).find(p => p.id === pid);
        if (!palette?.colors) return _lvlPenColor(layer);
        const c = palette.colors;
        const t = layer.type;
        if (t === 'group') return c._group || '#6B7280';
        if (t === 'pen' || t === 'shape' || t === 'svg' || t === 'polygon') return c._pen || '#9CA3AF';
        return c[t] || c._default || '#A1A1AA';
      };

      const _lvlEffLocked = (id) => {
        if (this.layerLockedIds.has(id)) return true;
        let l = engine.getLayerById?.(id);
        while (l?.parentId) {
          const parent = engine.getLayerById?.(l.parentId);
          if (this.layerLockedIds.has(l.parentId) && !parent?.mask?.enabled) return true;
          l = parent;
        }
        return false;
      };

      const _lvlPasses = (layer) => {
        const q = (this.layerSearchQ || '').toLowerCase();
        const ft = this.layerFilterType || 'all';
        const selfOk = () => {
          if (q && !layer.name.toLowerCase().includes(q)) return false;
          if (ft === 'all') return true;
          if (ft === 'groups') return !!layer.isGroup;
          return layer.type === ft;
        };
        if (selfOk()) return true;
        if (layer.isGroup || _lvlIsMaskSrc(layer.id))
          return allLayers.filter((c) => c.parentId === layer.id).some((c) => _lvlPasses(c));
        return false;
      };

      const _lvlIsMaskSrc = (layerId) => {
        const l = engine.getLayerById?.(layerId);
        if (!l?.mask?.enabled) return false;
        // A layer that still owns masked children stays a mask source in the tree even when its own
        // silhouette capability is momentarily false (e.g. it is itself clipped by an outer mask),
        // otherwise its children would vanish from the panel.
        return !!(l.maskCapabilities?.canSource || allLayers.some((c) => c.parentId === layerId));
      };

      const _lvlEsc = (s) =>
        String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

      const _lvlNameEl = (layer, cls) => {
        const sp = document.createElement('span'); sp.className = cls;
        // TUX-012 (Jay, 2026-10-12): the docked 200 px pane may truncate a name. The name tooltip shows it in full
        // (a touch long-press opens the row menu, which carries the full name as its header).
        sp.title = layer.name;
        const q = this.layerSearchQ || '';
        if (!q) { sp.textContent = layer.name; return sp; }
        const lo = layer.name.toLowerCase(), idx = lo.indexOf(q.toLowerCase());
        if (idx === -1) { sp.textContent = layer.name; return sp; }
        sp.innerHTML = _lvlEsc(layer.name.slice(0, idx))
          + `<mark style="background:rgba(251,191,36,.25);color:inherit;border-radius:2px">`
          + _lvlEsc(layer.name.slice(idx, idx + q.length)) + `</mark>`
          + _lvlEsc(layer.name.slice(idx + q.length));
        return sp;
      };

      const _lvlFlatOrder = () => {
        const r = [];
        const walk = (pId) =>
          allLayers.filter((l) => (l.parentId ?? null) === (pId ?? null)).forEach((l) => {
            if (_lvlPasses(l)) { r.push(l.id); if ((l.isGroup && !l.groupCollapsed) || _lvlIsMaskSrc(l.id)) walk(l.id); }
          });
        walk(null); return r;
      };

      const _lvlTriggerRename = (el, layer) => {
        if (!layer) return;
        const inp = document.createElement('input');
        inp.className = 'lvl-ren-inp'; inp.type = 'text'; inp.value = layer.name;
        el.replaceWith(inp); inp.focus(); inp.select();
        let done = false;
        const save = () => {
          if (done) return; done = true;
          const v = inp.value.trim();
          if (v && v !== layer.name) { if (this.app.pushHistory) this.app.pushHistory(); layer.name = v; }
          this.renderLayers();
        };
        inp.addEventListener('blur', save);
        inp.addEventListener('keydown', (e2) => {
          e2.stopPropagation();
          if (e2.key === 'Enter') inp.blur();
          if (e2.key === 'Escape') { done = true; this.renderLayers(); }
        });
        inp.addEventListener('click', (e3) => e3.stopPropagation());
        inp.addEventListener('mousedown', (e4) => e4.stopPropagation());
      };

      // TUX-038: the ⋯ / long-press menu "Rename" opens the same inline editor a double-tap opens.
      // (It used to focus the .lvl-name span, which is not focusable, so nothing happened.)
      this.startLayerRename = (id) => {
        const el = document.querySelector(
          `[data-lvl-id="${id}"] .lvl-name,[data-lvl-id="${id}"] .lvl-grp-name`);
        const live = engine.getLayerById?.(id);
        if (!el || !live) return false;
        _lvlTriggerRename(el, live);
        return true;
      };

      const _lvlDoSel = (e, id) => {
        // Event time only. Never mix it with Date.now() or performance.now() (different clocks).
        const now = (this._lvlPdId === String(id) && Number.isFinite(this._lvlPdStamp)) ? this._lvlPdStamp : e.timeStamp;
        // TUX-033: read modifiers through the shared reader so a Multi-select latch works by touch.
        const mods = window.Vectura?.InputModifiers?.readModifiers(e) || {};
        const toggleSel = mods.meta || mods.multiSelect;
        const onName = e.target?.closest?.('.lvl-name,.lvl-grp-name');
        if (onName && !toggleSel && !mods.shift
            && Number.isFinite(this._lvlDblTime) && now - this._lvlDblTime < 350 && now >= this._lvlDblTime
            && this._lvlDblId === id) {
          this._lvlDblTime = null; this._lvlDblId = null;
          // Double-click selects the target first so the panel/controls reflect
          // it — this matters for a child nested inside a group/modifier whose
          // single-click may not have left it active. Then enter rename. Use a
          // live lookup so we never act on a stale captured layer object.
          const live = engine.getLayerById?.(id);
          const selIds = renderer?.selectedLayerIds;
          const isSoleActive = engine.activeLayerId === id
            && renderer?.selectedLayerId === id
            && (selIds?.size ?? 0) === 1 && !!selIds?.has(id);
          if (live && !isSoleActive) {
            renderer.setSelection([id], id);
            engine.activeLayerId = id;
            this.lastLayerClickId = id;
            this.buildControls?.();
            this.updateFormula?.();
            this.app.render?.();
            this.renderLayers();
          }
          const el = document.querySelector(
            `[data-lvl-id="${id}"] .lvl-name,[data-lvl-id="${id}"] .lvl-grp-name`);
          if (el) _lvlTriggerRename(el, engine.getLayerById?.(id));
          return;
        }
        this._lvlDblTime = now; this._lvlDblId = id;
        if (toggleSel) {
          const ids = new Set(renderer?.selectedLayerIds || []);
          ids.has(id) ? ids.delete(id) : ids.add(id);
          renderer.setSelection([...ids], id);
        } else if (mods.shift && this.lastLayerClickId) {
          // TUX-033: mods.shift = real Shift OR the touch Constrain task, so a finger gets range select.
          const ord = _lvlFlatOrder();
          const a = ord.indexOf(this.lastLayerClickId), b = ord.indexOf(id);
          const lo = Math.min(a, b), hi = Math.max(a, b);
          let span = ord.slice(lo, hi + 1);
          // 3D review: a range that starts on a scene child (object, light, ground) keeps to that kind,
          // so selecting objects never sweeps in the Sun or Ground.
          const anchorLayer = engine.getLayerById?.(this.lastLayerClickId);
          if (anchorLayer && SCENE_CHILD_TYPES.includes(anchorLayer.type)) {
            span = span.filter((rid) => rid === id || engine.getLayerById?.(rid)?.type === anchorLayer.type);
          }
          renderer.setSelection(span, id);
        } else {
          renderer.setSelection([id], id);
          engine.activeLayerId = id;
        }
        this.lastLayerClickId = id;
        this.buildControls?.();
        this.updateFormula?.();
        this.app.render?.();
        this.renderLayers();
      };

      // ── Eye & lock buttons ──────────────────────────────────────
      const _lvlMkEye = (layer) => {
        const b = document.createElement('button');
        const isMod = layer.isGroup && layer.groupType === 'modifier';
        if (isMod) {
          const on = layer.modifier?.enabled !== false;
          b.className = 'lvl-ib' + (on ? '' : ' vis-off');
          b.innerHTML = on ? this._LVL_I.eye() : this._LVL_I.eyeOff();
          const modLabel = layer.modifier?.type === 'morph' ? 'morph modifier' : 'legacy mirror';
          b.title = (on ? 'Disable ' : 'Enable ') + modLabel;
          b.setAttribute('aria-label', b.title);
          b.addEventListener('click', (e) => {
            e.stopPropagation();
            if (this.app.pushHistory) this.app.pushHistory();
            if (layer.modifier) layer.modifier.enabled = !on;
            engine.computeAllDisplayGeometry?.();
            this.app.render(); this.renderLayers();
          });
        } else {
          b.className = 'lvl-ib' + (layer.visible ? '' : ' vis-off');
          b.innerHTML = layer.visible ? this._LVL_I.eye() : this._LVL_I.eyeOff();
          b.title = layer.visible ? 'Hide' : 'Show';
          b.setAttribute('aria-label', b.title);
          b.addEventListener('click', (e) => {
            e.stopPropagation();
            if (this.app.pushHistory) this.app.pushHistory();
            const newVis = !layer.visible;
            const cascade = (l) => {
              l.visible = newVis;
              allLayers.filter((c) => c.parentId === l.id).forEach(cascade);
            };
            cascade(layer);
            engine.computeAllDisplayGeometry?.();
            this.app.render(); this.renderLayers();
          });
        }
        return b;
      };

      const _lvlMkLock = (layer) => {
        const selfLk = this.layerLockedIds.has(layer.id);
        const ancLk = !selfLk && _lvlEffLocked(layer.id);
        const b = document.createElement('button');
        if (ancLk) {
          b.className = 'lvl-ib lk-anc'; b.innerHTML = this._LVL_I.lock();
          b.title = 'Locked by parent';
          b.setAttribute('aria-label', b.title);
          b.addEventListener('click', (e) => e.stopPropagation());
        } else {
          b.className = 'lvl-ib ' + (selfLk ? 'lk-on' : 'lk-off');
          b.innerHTML = selfLk ? this._LVL_I.lock() : this._LVL_I.lockOpen();
          b.title = selfLk ? 'Unlock' : 'Lock';
          b.setAttribute('aria-label', b.title);
          b.addEventListener('click', (e) => {
            e.stopPropagation();
            selfLk ? this.layerLockedIds.delete(layer.id) : this.layerLockedIds.add(layer.id);
            this.renderLayers();
          });
        }
        return b;
      };

      // ── TUX-012 shared row pieces ───────────────────────────────
      const touchRows = _lvlTouchRows();
      const LayerContextMenu = () => G.Vectura?.UI?.Menus?.LayerContext;

      // Inline action button built from one `rowActions` entry (desktop strips).
      const _lvlMkActBtn = (a) => {
        const b = document.createElement('button');
        b.className = 'lvl-ab' + (a.cls ? ' ' + a.cls : '');
        b.title = a.title; b.type = 'button'; b.innerHTML = a.icon();
        b.addEventListener('click', (e) => { e.stopPropagation(); a.run(); });
        return b;
      };
      // Partial runtimes (unit harnesses that load only this file) have no menu module: no strip.
      // 3D review: one ground per scene, so a Ground row offers no Duplicate; the other Duplicate buttons
      // go through duplicateLayers so a copy lands offset instead of stacked on the original.
      const _lvlRowActions = (layer, opts) => (LayerContextMenu()?.rowActions?.(this, layer, opts) ?? [])
        .filter((a) => !(a.key === 'duplicate' && layer.type === 'sceneGround3d'))
        .map((a) => (a.key === 'duplicate' ? { ...a, run: () => this.duplicateLayers([layer]) } : a));

      // Touch: reorder grip. Drag starts at once from the grip (no hold). A locked row
      // still shows the grip but does not bind the drag.
      const _lvlMkGrip = (layer, rowEl, locked) => {
        const g = document.createElement('span');
        g.className = 'lvl-grip'; g.setAttribute('role', 'button');
        g.setAttribute('aria-label', `Reorder ${layer.name}`);
        if (locked) g.setAttribute('aria-disabled', 'true');
        g.innerHTML = this._LVL_I.grip?.() ?? '';
        if (!locked) _bindCardTouchDrag(rowEl, layer, { immediate: true, handle: g });
        return g;
      };
      // Touch: ⋯ opens the row menu (every secondary action lives there).
      const _lvlMkMore = (layer) => {
        const b = document.createElement('button');
        b.className = 'lvl-ab lvl-more'; b.type = 'button';
        b.setAttribute('aria-label', `More actions for ${layer.name}`);
        b.setAttribute('aria-haspopup', 'menu');
        b.setAttribute('aria-expanded', 'false');
        b.innerHTML = this._LVL_I.more?.() ?? '';
        b.addEventListener('click', (e) => {
          e.stopPropagation();
          LayerContextMenu()?.openForLayer?.(this, layer, b, { source: 'touch' });
        });
        return b;
      };
      const _lvlMkPenDot = (layer, card) => {
        const pd = document.createElement('span');
        pd.className = 'lvl-pen-dot'; pd.style.background = _lvlPenColor(layer);
        pd.title = 'Assign pen';
        pd.addEventListener('click', (e) => { e.stopPropagation(); card.querySelector('.pen-pill')?.click(); });
        return pd;
      };
      // Scene-tree Increment E — friendlier labels for the thin 3D child kinds.
      const LVL_TYPE_LABEL = { sceneLight3d: 'Light', sceneGround3d: 'Ground', object3d: 'Object 3D', booleanGroup3d: 'Boolean 3D' };
      const LVL_GROUP_LABEL = { layer: 'Layer', modifier: 'Modifier', scene: 'Scene', boolean: 'Boolean', group: 'Group' };

      // ── Card builder ────────────────────────────────────────────
      const _lvlBuildCard = (layer, masked = false) => {
        const selIds = renderer?.selectedLayerIds || new Set();
        const card = document.createElement('div');
        card.className = 'lvl-card' + (masked ? ' masked-v2' : '');
        card.dataset.lvlId = layer.id;
        card.dataset.layerId = layer.id;
        const isActive = engine.activeLayerId === layer.id;
        if (isActive) card.classList.add('is-active');
        else if (selIds.has(layer.id)) card.classList.add('is-selected');
        if (!layer.visible) card.classList.add('is-hidden');
        const locked = _lvlEffLocked(layer.id);
        if (locked) card.classList.add('is-locked');

        if (masked) {
          // V8-style: no inner wrapper, no caret-zone, no clr-bar. Desktop has no drag grip;
          // the touch template gives it one (TUX-012).
          const r1m = document.createElement('div'); r1m.className = 'lvl-r1';
          const r2m = document.createElement('div'); r2m.className = 'lvl-r2';
          const pdm = _lvlMkPenDot(layer, card);
          const aim = document.createElement('span'); aim.className = 'lvl-aico';
          aim.innerHTML = (this._LVL_I[layer.type] ?? this._LVL_I.grid)?.() ?? '';
          const alm = document.createElement('span'); alm.className = 'lvl-algo-label';
          alm.textContent = layer.type || '';
          if (touchRows) {
            card.classList.add('lvl-touch-row');
            r1m.appendChild(_lvlMkGrip(layer, card, locked));
            r1m.appendChild(_lvlNameEl(layer, 'lvl-name'));
            r1m.appendChild(_lvlMkMore(layer));
            r2m.appendChild(_lvlMkEye(layer));
            r2m.appendChild(_lvlMkLock(layer));
            r2m.appendChild(pdm);
            r2m.appendChild(aim);
            r2m.appendChild(alm);
          } else {
            r1m.appendChild(_lvlMkEye(layer));
            r1m.appendChild(_lvlMkLock(layer));
            r1m.appendChild(_lvlNameEl(layer, 'lvl-name'));
            r1m.appendChild(pdm);
            r2m.appendChild(aim);
            r2m.appendChild(alm);
            const actsm = document.createElement('div'); actsm.className = 'lvl-acts';
            _lvlRowActions(layer, { masked: true }).forEach((a) => actsm.appendChild(_lvlMkActBtn(a)));
            r2m.appendChild(actsm);
          }
          card.appendChild(r1m); card.appendChild(r2m);

          card.insertAdjacentHTML('beforeend', buildPenAssignment());
          wirePenAssignment(card, layer, () =>
            renderer?.selectedLayerIds?.has(layer.id) ? renderer.getSelectedLayers?.() ?? [layer] : [layer]);
          const _penDragOverM = card.ondragover;
          if (_penDragOverM) card.ondragover = (ev) => { if (_lvlDRAG.id) return; _penDragOverM.call(card, ev); };
          card.addEventListener('click', (e) => {
            if (e.target.closest('.lvl-ib,.lvl-ab,.pen-assign,.lvl-grip,.lvl-more')) return;
            if (this.armedPenId && this.applyArmedPenToLayers?.([layer])) return;
            _lvlDoSel(e, layer.id);
          });
          return card;
        }

        const inner = document.createElement('div'); inner.className = 'lvl-card-inner';
        const bar = document.createElement('div');
        bar.className = 'lvl-clr-bar'; bar.style.background = _lvlBarColor(layer);
        const body = document.createElement('div'); body.className = 'lvl-card-body';
        const r1 = document.createElement('div'); r1.className = 'lvl-r1';
        const r2 = document.createElement('div'); r2.className = 'lvl-r2';
        const pd = _lvlMkPenDot(layer, card);
        const ai = document.createElement('span'); ai.className = 'lvl-aico';
        ai.innerHTML = (this._LVL_I[layer.type] ?? this._LVL_I.grid)?.() ?? '';
        const al = document.createElement('span'); al.className = 'lvl-algo-label';
        al.textContent = LVL_TYPE_LABEL[layer.type] || layer.type || '';
        if (touchRows) {
          // Row 1 = [grip][name][⋯]; row 2 = [eye][lock][pen dot][icon + type label].
          // The colour bar sits in the grip column; no caret zone on a leaf card.
          card.classList.add('lvl-touch-row');
          inner.appendChild(bar);
          r1.appendChild(_lvlMkGrip(layer, card, locked));
          r1.appendChild(_lvlNameEl(layer, 'lvl-name'));
          r1.appendChild(_lvlMkMore(layer));
          r2.appendChild(_lvlMkEye(layer));
          r2.appendChild(_lvlMkLock(layer));
          r2.appendChild(pd);
          r2.appendChild(ai);
          r2.appendChild(al);
        } else {
          const cz = document.createElement('div'); cz.className = 'lvl-caret-zone';
          inner.appendChild(cz);
          inner.appendChild(bar);
          r1.appendChild(_lvlMkEye(layer));
          r1.appendChild(_lvlMkLock(layer));
          r1.appendChild(_lvlNameEl(layer, 'lvl-name'));
          r1.appendChild(pd);
          r2.appendChild(ai);
          r2.appendChild(al);
          const acts = document.createElement('div'); acts.className = 'lvl-acts';
          _lvlRowActions(layer).forEach((a) => acts.appendChild(_lvlMkActBtn(a)));
          r2.appendChild(acts);
        }
        body.appendChild(r1);
        body.appendChild(r2);
        inner.appendChild(body);
        card.appendChild(inner);

        card.insertAdjacentHTML('beforeend', buildPenAssignment());
        wirePenAssignment(card, layer, () =>
          renderer?.selectedLayerIds?.has(layer.id) ? renderer.getSelectedLayers?.() ?? [layer] : [layer]
        );
        const _penDragOver = card.ondragover;
        if (_penDragOver) card.ondragover = (ev) => { if (_lvlDRAG.id) return; _penDragOver.call(card, ev); };

        card.addEventListener('click', (e) => {
          if (e.target.closest('.lvl-ib,.lvl-ab,.pen-assign,.lvl-grip,.lvl-more')) return;
          if (this.armedPenId && this.applyArmedPenToLayers?.([layer])) return;
          _lvlDoSel(e, layer.id);
        });
        if (!locked) bindCardDrag(card, layer);
        return card;
      };

      // ── Group header builder ────────────────────────────────────
      const _lvlBuildGrpHdr = (layer, masked = false) => {
        const selIds = renderer?.selectedLayerIds || new Set();
        const hdr = document.createElement('div');
        hdr.className = 'lvl-grp-hdr'
          + (layer.groupType === 'modifier' ? ' modifier' : '')
          + (layer.groupType === 'layer' ? ' layer-grp' : '')
          + (layer.groupType === 'scene' ? ' scene-grp' : '')
          + (masked ? ' masked-v2' : '');
        hdr.dataset.lvlId = layer.id;
        hdr.dataset.layerId = layer.id;
        const isActive = engine.activeLayerId === layer.id;
        if (isActive) hdr.classList.add('is-active');
        else if (selIds.has(layer.id)) hdr.classList.add('is-selected');
        if (!layer.visible) hdr.classList.add('is-hidden');
        if (layer.groupType === 'modifier' && layer.modifier?.enabled === false) hdr.classList.add('mod-off');

        const cz = document.createElement('div'); cz.className = 'lvl-caret-zone';
        const car = document.createElement('span');
        car.className = 'lvl-caret' + (layer.groupCollapsed ? '' : ' open');
        car.innerHTML = this._LVL_I.caret();
        car.addEventListener('click', (e) => { e.stopPropagation(); layer.groupCollapsed = !layer.groupCollapsed; this.renderLayers(); });
        cz.appendChild(car);

        const bar = document.createElement('div'); bar.className = 'lvl-clr-bar';
        bar.style.background = _lvlBarColor(layer) || 'var(--ui-border-hi)';

        const gc = document.createElement('div'); gc.className = 'lvl-grp-content';
        const fi = document.createElement('span'); fi.className = 'lvl-aico';
        // Scene-tree Increment C — scene / boolean groups get their own glyphs;
        // everything else keeps the folder (layer-groups keep the layer icon).
        fi.innerHTML = layer.groupType === 'scene'
          ? (this._LVL_I.scene3d?.() ?? this._LVL_I.folder())
          : layer.groupType === 'boolean'
            ? (this._LVL_I.booleanGroup3d?.() ?? this._LVL_I.folder())
            : layer.groupType === 'layer'
              ? (this._LVL_I.layer?.() ?? this._LVL_I.folder())
              : this._LVL_I.folder();

        if (touchRows) {
          // Row 1 = [grip][name][⋯]; row 2 = [caret][eye][lock][icon + label].
          hdr.classList.add('lvl-touch-row');
          hdr.appendChild(bar);
          const gr1 = document.createElement('div'); gr1.className = 'lvl-r1';
          gr1.appendChild(_lvlMkGrip(layer, hdr, _lvlEffLocked(layer.id)));
          gr1.appendChild(_lvlNameEl(layer, 'lvl-grp-name'));
          gr1.appendChild(_lvlMkMore(layer));
          const gr2 = document.createElement('div'); gr2.className = 'lvl-r2';
          gr2.appendChild(cz);
          gr2.appendChild(_lvlMkEye(layer));
          gr2.appendChild(_lvlMkLock(layer));
          gr2.appendChild(fi);
          const gl = document.createElement('span'); gl.className = 'lvl-algo-label';
          gl.textContent = LVL_GROUP_LABEL[layer.groupType] || layer.groupType || 'Group';
          gr2.appendChild(gl);
          gc.appendChild(gr1); gc.appendChild(gr2);
          hdr.appendChild(gc);
        } else {
          hdr.appendChild(cz);
          hdr.appendChild(bar);
          // Order: eye, lock, icon, name, actions.
          gc.appendChild(_lvlMkEye(layer));
          gc.appendChild(_lvlMkLock(layer));
          gc.appendChild(fi);
          gc.appendChild(_lvlNameEl(layer, 'lvl-grp-name'));
          const ga = document.createElement('div'); ga.className = 'lvl-grp-acts';
          _lvlRowActions(layer).forEach((a) => ga.appendChild(_lvlMkActBtn(a)));
          gc.appendChild(ga); hdr.appendChild(gc);
        }

        hdr.addEventListener('click', (e) => {
          if (e.target.closest('.lvl-caret,.lvl-ib,.lvl-ab,.lvl-grip,.lvl-more')) return;
          if (this.armedPenId && this.applyArmedPenToLayers?.([layer])) return;
          _lvlDoSel(e, layer.id);
        });
        // Scene-tree Increment E — right-click a scene group offers Add light /
        // Add ground via the shared LayerContext menu (see layer-context-menu.js).
        if (!_lvlEffLocked(layer.id)) { bindCardDrag(hdr, layer); addGrpDropZone(hdr, layer); }
        return hdr;
      };

      // Render the masked children of mask source `src`. `put` appends an element at the
      // source's own level; a nested mask source (masked child that is also a source)
      // renders its own masked children inside an indented .lvl-mask-nest wrapper.
      const _lvlBuildMaskedChildren = (src, put) => {
        allLayers.filter((c) => c.parentId === src.id).forEach((m) => {
          if (!_lvlPasses(m)) return;
          if (m.isGroup) {
            const mHdr = _lvlBuildGrpHdr(m, true);
            put(mHdr);
            if (!m.groupCollapsed) {
              const cw = document.createElement('div'); cw.className = 'lvl-tree-children';
              cw.style.marginLeft = '20px';
              _lvlBuildChildren(m.id, cw); put(cw);
            }
          } else if (_lvlIsMaskSrc(m.id)) {
            const mc = _lvlBuildCard(m, true);
            addMaskSrcDropZone(mc, m);
            if (!_lvlEffLocked(m.id)) bindCardDrag(mc, m);
            put(mc);
            const nest = document.createElement('div'); nest.className = 'lvl-mask-nest';
            _lvlBuildMaskedChildren(m, (el) => nest.appendChild(el));
            if (nest.childNodes.length) {
              const exitBelow = document.createElement('div');
              exitBelow.className = 'lvl-grp-exit-zone lvl-grp-exit-zone--below';
              exitBelow.dataset.lvlExitGroup = m.id;
              exitBelow.dataset.lvlExitDir = 'below';
              addExitGroupDropZone(exitBelow, m, 'below');
              nest.appendChild(exitBelow);
              put(nest);
            }
          } else {
            const mc = _lvlBuildCard(m, true);
            addMaskedCardDropZone(mc, m, src.id);
            if (!_lvlEffLocked(m.id)) bindCardDrag(mc, m);
            put(mc);
          }
        });
      };

      // ── Tree builder ────────────────────────────────────────────
      const _lvlBuildChildren = (parentId, container) => {
        const isRoot = parentId === null;
        const children = allLayers.filter((l) => (l.parentId ?? null) === (parentId ?? null));

        // Mask sources: layers with mask.enabled + canSource. Their masked children are
        // actual parentId-children in the engine. Build the map here.
        const maskedBySrc = new Map();
        children.forEach((l) => {
          if (_lvlIsMaskSrc(l.id)) {
            maskedBySrc.set(l.id, allLayers.filter((c) => c.parentId === l.id));
          }
        });
        const done = new Set();

        const appendEl = (el) => {
          if (isRoot) {
            container.appendChild(el);
          } else {
            const w = document.createElement('div'); w.className = 'lvl-tree-cwrap';
            w.appendChild(el); container.appendChild(w);
          }
        };

        children.forEach((l) => {
          if (done.has(l.id)) return;
          if (!_lvlPasses(l)) { done.add(l.id); return; }

          if (_lvlIsMaskSrc(l.id)) {
            done.add(l.id);
            const srcCard = _lvlBuildCard(l, false);
            addMaskSrcDropZone(srcCard, l);
            appendEl(srcCard);
            // Masked children (actual children via parentId). A masked child that is itself a
            // mask source (nested masking) recurses so every depth stays listed.
            const maskedList = maskedBySrc.get(l.id) || [];
            maskedList.forEach((m) => done.add(m.id));
            _lvlBuildMaskedChildren(l, appendEl);
            // Exit zone below masked children (mirrors group exit zone at L1118)
            if (maskedList.some((m) => _lvlPasses(m))) {
              const exitBelow = document.createElement('div');
              exitBelow.className = 'lvl-grp-exit-zone lvl-grp-exit-zone--below';
              exitBelow.dataset.lvlExitGroup = l.id;
              exitBelow.dataset.lvlExitDir = 'below';
              addExitGroupDropZone(exitBelow, l, 'below');
              appendEl(exitBelow);
            }

          } else if (l.isGroup) {
            done.add(l.id);
            appendEl(_lvlBuildGrpHdr(l));
            if (!l.groupCollapsed) {
              const cw = document.createElement('div'); cw.className = 'lvl-tree-children';
              _lvlBuildChildren(l.id, cw);
              const exitBelow = document.createElement('div');
              exitBelow.className = 'lvl-grp-exit-zone lvl-grp-exit-zone--below';
              exitBelow.dataset.lvlExitGroup = l.id;
              exitBelow.dataset.lvlExitDir = 'below';
              addExitGroupDropZone(exitBelow, l, 'below');
              cw.appendChild(exitBelow);
              container.appendChild(cw);
            }

          } else {
            done.add(l.id);
            const card = _lvlBuildCard(l, false);
            addCardDropZone(card, l);
            appendEl(card);
          }
        });

        children.filter((l) => !done.has(l.id)).forEach((l) => {
          if (_lvlPasses(l)) {
            const card = _lvlBuildCard(l, false);
            addCardDropZone(card, l);
            appendEl(card);
          }
        });
      };

      // ── Status bar ──────────────────────────────────────────────
      const _lvlBuildStatusBar = () => {
        const bar = document.getElementById('layer-status-bar'); if (!bar) return;
        bar.innerHTML = '';
        const sel = renderer?.selectedLayerIds?.size ?? 0;
        const mkCb = (cls, iconFn, title, fn) => {
          const b = document.createElement('button');
          b.className = 'lvl-cb' + (cls ? ' ' + cls : ''); b.title = title; b.type = 'button';
          b.innerHTML = iconFn();
          b.addEventListener('click', (e) => { e.stopPropagation(); fn(); }); return b;
        };
        if (sel > 1) {
          const lbl = document.createElement('span'); lbl.className = 'lvl-sb-sel-label';
          lbl.textContent = sel + ' layers selected'; bar.appendChild(lbl);
          const sep = document.createElement('div'); sep.className = 'lvl-sb-sep'; bar.appendChild(sep);
          const cmds = document.createElement('div'); cmds.className = 'lvl-sb-cmds';
          const selIds = [...(renderer?.selectedLayerIds || [])];
          const hasGrp = selIds.some((id) => engine.getLayerById?.(id)?.isGroup);
          const hasGroupedChildren = selIds.some((id) => {
            const l = engine.getLayerById?.(id);
            return l && !l.isGroup && l.parentId;
          });
          const sorted = selIds.map((id) => engine.getLayerById?.(id)).filter(Boolean)
            .sort((a, b) => engine.layers.indexOf(a) - engine.layers.indexOf(b));
          const topL = sorted[0];
          const maskOk = topL && (topL.maskCapabilities?.canSource || topL.isGroup);
          const selectedLayers = selIds.map((id) => engine.getLayerById?.(id)).filter(Boolean);
          const anyVisible = selectedLayers.some((l) => l.visible);
          const anyLocked = selIds.some((id) => this.layerLockedIds.has(id));
          const hasCollapsedGroup = selectedLayers.some((l) => l.isGroup && l.groupCollapsed);
          const explain = (msg) => () => {
            const T = window.Vectura?.UI?.overlays?.Toast;
            if (T && typeof T.show === 'function') T.show({ message: msg, variant: 'info' });
          };
          const hideLabel = anyVisible ? 'Hide selected' : 'Show selected';
          const lockLabel = anyLocked ? 'Unlock selected' : 'Lock selected';
          const hideFn = () => this._lvlToggleVisibilitySel(anyVisible);
          const lockFn = () => this._lvlToggleLockSel(!anyLocked);
          const ungroupLabel = hasGrp ? 'Ungroup selected (⌘⇧G)' : 'Move out of group (⌘⇧G)';
          // An unavailable action stays tappable and answers with a toast (TUX-036): `title` and `disabled`
          // are silent for a finger, so the reason would never show.
          const maskBtn = () => mkCb('mask-btn' + (maskOk ? '' : ' ineligible'), () => this._LVL_I.maskSrc(),
            maskOk ? 'Create clipping mask group' : 'Top layer must be a clip-eligible layer',
            maskOk ? () => this._lvlMaskSelGroup() : explain('The top layer must be a clip-eligible layer to make a clipping mask.'));
          if (document.body.classList.contains('touch-ui')) {
            // TUX-036 / TUX-041: eight 44 px buttons do not fit the 200 px pane. Mask, Duplicate and Delete stay
            // one tap away; the rest sit in a ⋯ menu (a disabled row names its reason).
            const more = mkCb('lvl-sb-more', () => this._LVL_I.more?.() ?? '', 'More actions for the selection', () => {});
            more.setAttribute('aria-haspopup', 'menu');
            more.setAttribute('aria-label', 'More actions for the selection');
            const items = [
              { key: 'hide', label: hideLabel },
              { key: 'lock', label: lockLabel },
              { key: 'group', label: 'Group selected' },
            ];
            if (hasGrp || hasGroupedChildren) items.push({ key: 'ungroup', label: ungroupLabel.replace(/ \(.*\)$/, '') });
            items.push({ key: 'expand', label: hasCollapsedGroup ? 'Expand selected groups' : 'Expand groups (none collapsed)', disabled: !hasCollapsedGroup });
            const run = { hide: hideFn, lock: lockFn, group: () => this._lvlGroupSel(), ungroup: () => this._lvlUngroupSel(), expand: () => this._lvlExpandSel() };
            more.addEventListener('click', (e) => {
              e.stopPropagation();
              const Menu = window.Vectura?.UI?.overlays?.Menu;
              if (!Menu) return;
              if (!this._lvlStripMenu) this._lvlStripMenu = Menu(document.body, { items: [], onSelect: () => {} });
              // TUX-036 review: the coarse 44 px row rule is keyed on .is-context-menu (rows were 30 px without it).
              this._lvlStripMenu.el.classList.add('is-context-menu');
              const m = this._lvlStripMenu;
              if (m.isOpen && m.isOpen()) { m.close(); return; }
              m.update({ items, onSelect: (key) => { m.close(); run[key]?.(); } });
              m.open(more);
            });
            cmds.appendChild(more);
            cmds.appendChild(maskBtn());
            cmds.appendChild(mkCb('', () => this._LVL_I.dup(), 'Duplicate selected', () => this._lvlDupSel()));
            cmds.appendChild(mkCb('del', () => this._LVL_I.trash(), 'Delete selected', () => this._lvlDelSel()));
          } else {
            cmds.appendChild(mkCb('', () => anyVisible ? this._LVL_I.eyeOff() : this._LVL_I.eye(), hideLabel, hideFn));
            cmds.appendChild(mkCb('', () => anyLocked ? this._LVL_I.lockOpen() : this._LVL_I.lock(), lockLabel, lockFn));
            cmds.appendChild(mkCb('', () => this._LVL_I.grpPlus(), 'Group selected (⌘G)', () => this._lvlGroupSel()));
            if (hasGrp || hasGroupedChildren) cmds.appendChild(mkCb('', () => this._LVL_I.ungroup(), ungroupLabel, () => this._lvlUngroupSel()));
            cmds.appendChild(maskBtn());
            const expBtn = mkCb('', () => this._LVL_I.expand(),
              hasCollapsedGroup ? 'Expand selected groups' : 'No collapsed groups in selection',
              hasCollapsedGroup ? () => this._lvlExpandSel() : explain('No collapsed groups in the selection.'));
            if (!hasCollapsedGroup) { expBtn.classList.add('unavailable'); expBtn.setAttribute('aria-disabled', 'true'); }
            cmds.appendChild(expBtn);
            cmds.appendChild(mkCb('', () => this._LVL_I.dup(), 'Duplicate selected (⌘D)', () => this._lvlDupSel()));
            cmds.appendChild(mkCb('del', () => this._LVL_I.trash(), 'Delete selected (⌫)', () => this._lvlDelSel()));
          }
          bar.appendChild(cmds);
          const sp = document.createElement('div'); sp.className = 'lvl-sb-spacer'; bar.appendChild(sp);
          const tot = document.createElement('span'); tot.className = 'lvl-sb-total';
          tot.textContent = allLayers.length + ' total'; bar.appendChild(tot);
        } else {
          const idle = document.createElement('span'); idle.className = 'lvl-sb-idle';
          idle.textContent = allLayers.length + ' layers'; bar.appendChild(idle);
        }
      };

      // ── Render ──────────────────────────────────────────────────
      _lvlBuildChildren(null, list);
      // Layer Effects: fx badge, Effects sub-row, effect rows and hint (one call; see layers-effect-rows.js).
      try { G.Vectura?.UI?.LayersEffectRows?.decorateList?.(this, list); } catch (err) { console.error(err); }
      list.classList.toggle('lvl-list-multi', (renderer.selectedLayerIds?.size ?? 0) > 1);
      _lvlBuildStatusBar();

      // Draw-Order bar is useless on a blank canvas — there is no plot order
      // to reveal until at least one path is actually drawn. Gate on rendered
      // geometry (not mere layer count) so an empty layer/group keeps it hidden.
      const drawOrderBar = document.getElementById('draw-order-bar');
      if (drawOrderBar) {
        const hasGeometry = allLayers.some((layer) => {
          if (!layer || layer.visible === false) return false;
          const paths = engine.getRenderablePaths
            ? engine.getRenderablePaths(layer)
            : (layer.displayPaths || layer.paths || []);
          return Array.isArray(paths) && paths.length > 0;
        });
        drawOrderBar.classList.toggle('hidden', !hasGeometry);
      }

      // Phase 4: empty-state illustration when there are no layers.
      // Uses the LegacyLite EmptyState primitive composed via UI.EmptyStates.
      if (allLayers.length === 0) {
        const ES = UI.EmptyStates;
        if (ES && typeof ES.attach === 'function') {
          try {
            const wrapper = document.createElement('div');
            wrapper.className = 'lvl-empty-state-wrap';
            wrapper.style.cssText = 'padding: 8px 4px;';
            list.appendChild(wrapper);
            ES.attach(wrapper, {
              kind: 'layers',
              title: 'No layers yet',
              message: 'Add an algorithm to begin sketching.',
            });
          } catch (_) { /* noop */ }
        }
      }

      this.layerListOrder = _lvlFlatOrder();
      this.updateLightSourceTool();
      if (SETTINGS.autoColorization?.enabled && !this.isApplyingAutoColorization) {
        this.applyAutoColorization({ commit: false, skipLayerRender: true });
      }
  }

  function assignLayersToRoot(targetLayers, options = {}) {
    const layers = (targetLayers || []).filter((layer) => layer);
    if (!layers.length) return [];
    const { nextEngineOrder = null, selectAssigned = false, primaryId = null, captureHistory = false } = options;
    const moveIds = layers.map((layer) => layer.id);
    if (captureHistory && this.app.pushHistory) this.app.pushHistory();
    const map = new Map(this.app.engine.layers.map((layer) => [layer.id, layer]));
    moveIds.forEach((id) => {
      const layer = map.get(id);
      if (layer) layer.parentId = null;
    });
    if (Array.isArray(nextEngineOrder) && nextEngineOrder.length) {
      const reordered = nextEngineOrder.map((id) => map.get(id)).filter(Boolean);
      this.app.engine.reorderLayers(reordered);
    }
    this.normalizeGroupOrder();
    this.app.computeDisplayGeometry();

    if (selectAssigned) {
      const ids = moveIds.slice();
      const nextPrimary = ids.includes(primaryId) ? primaryId : ids[ids.length - 1] || null;
      this.app.setSelection(ids, nextPrimary);
      this.app.engine.setActiveLayerId(nextPrimary || null);
    }

    return moveIds.map((id) => map.get(id)).filter(Boolean);
  }

  function groupSelection() {
    const { SETTINGS, Layer } = requireDeps('groupSelection');
    const selectedIds = Array.from(this.app.renderer?.selectedLayerIds || []).filter((id) => {
      const layer = this.getLayerById(id);
      return layer && !layer.isGroup;
    });
    if (selectedIds.length < 2) return;
    if (!Layer) return;
    if (this.app.pushHistory) this.app.pushHistory();
    const layers = this.app.engine.layers;
    const selectedSet = new Set(selectedIds);
    const selectedLayers = layers.filter((layer) => selectedSet.has(layer.id));
    const maxIndex = Math.max(...selectedLayers.map((layer) => layers.indexOf(layer)));
    SETTINGS.globalLayerCount++;
    const groupId = window.Vectura.generateId();
    const group = new Layer(groupId, 'group', this.getUniqueLayerName('Group', groupId));
    group.isGroup = true;
    group.groupType = 'group';
    group.groupCollapsed = false;
    group.visible = true;
    const primary = selectedLayers[0];
    if (primary) {
      group.penId = primary.penId;
      group.color = primary.color;
      group.strokeWidth = primary.strokeWidth;
      group.lineCap = primary.lineCap;
    }

    const oldParents = new Set();
    selectedLayers.forEach((layer) => {
      if (layer.parentId) oldParents.add(layer.parentId);
      layer.parentId = groupId;
      if (group.penId) {
        layer.penId = group.penId;
        layer.color = group.color;
        layer.strokeWidth = group.strokeWidth;
        layer.lineCap = group.lineCap;
      }
    });

    layers.splice(maxIndex + 1, 0, group);

    oldParents.forEach((parentId) => {
      // Only auto-remove orphaned group containers, never regular layers that were
      // parents via the mask relationship (those get moved into the group themselves).
      const parentLayer = layers.find((layer) => layer.id === parentId);
      if (!parentLayer?.isGroup) return;
      const stillHas = layers.some((layer) => layer.parentId === parentId);
      if (!stillHas) {
        const idx = layers.findIndex((layer) => layer.id === parentId);
        if (idx >= 0) layers.splice(idx, 1);
      }
    });

    this.normalizeGroupOrder();
    if (this.app.renderer) this.app.renderer.setSelection([groupId, ...selectedIds], groupId);
    this.app.engine.activeLayerId = groupId;
    this.renderLayers();
    this.app.render();
  }

  function ungroupSelection() {
    const selectedIds = Array.from(this.app.renderer?.selectedLayerIds || []);
    if (!selectedIds.length) return;
    // A 3D Scene (or a member pulled out of one) draws nothing once loose.
    const refusal = selectedIds.map((id) => this.app.engine.ungroupRefusal?.(id)).find(Boolean);
    if (refusal) {
      const T = window.Vectura?.UI?.overlays?.Toast;
      if (T && typeof T.show === 'function') T.show({ message: refusal, variant: 'info' });
      return;
    }
    const layers = this.app.engine.layers;
    const groupsToDissolve = new Set();
    const childrenToExtract = [];
    selectedIds.forEach((id) => {
      const layer = this.getLayerById(id);
      if (!layer) return;
      if (layer.isGroup && layer.groupType === 'group') {
        groupsToDissolve.add(layer.id);
      } else if (layer.parentId) {
        childrenToExtract.push(layer);
      }
    });
    if (!groupsToDissolve.size && !childrenToExtract.length) return;
    if (this.app.pushHistory) this.app.pushHistory();
    // Group effects live on the group, so dissolving it removes them (spec 1.5d).
    let removedGroupEffects = 0;
    groupsToDissolve.forEach((gid) => { removedGroupEffects += (this.getLayerById(gid)?.effects || []).length; });
    const ungroupToken = this.app.history ? this.app.history[this.app.history.length - 1] : null;
    groupsToDissolve.forEach((groupId) => {
      const group = this.getLayerById(groupId);
      const dest = group?.parentId ?? null;
      layers.forEach((l) => { if (l.parentId === groupId) l.parentId = dest; });
      const idx = layers.findIndex((l) => l.id === groupId);
      if (idx >= 0) layers.splice(idx, 1);
    });
    const byGroup = new Map();
    childrenToExtract.forEach((l) => {
      if (groupsToDissolve.has(l.parentId)) return;
      if (!byGroup.has(l.parentId)) byGroup.set(l.parentId, []);
      byGroup.get(l.parentId).push(l);
    });
    byGroup.forEach((movers, groupId) => {
      const group = this.getLayerById(groupId);
      const dest = group?.parentId ?? null;
      movers.forEach((l) => { l.parentId = dest; });
      const remaining = layers.filter((l) => l.parentId === groupId);
      if (!remaining.length) {
        const idx = layers.findIndex((l) => l.id === groupId);
        if (idx >= 0) layers.splice(idx, 1);
      }
    });
    this.normalizeGroupOrder();
    this.renderLayers();
    this.app.render();
    if (removedGroupEffects > 0 && this.effects && typeof this.effects._toast === 'function') {
      const TT = Vectura.EFFECTS_UI || {};
      const what = TT.plural ? TT.plural(removedGroupEffects, 'groupEffect') : `${removedGroupEffects} group effects`;
      const msg = TT.format ? TT.format(TT.toasts.ungrouped, { effects: what }) : `Ungrouped. ${what} removed`;
      this.effects._toast(msg, { token: ungroupToken });
    }
  }

  // Bake paint-bucket fills on `layer` into a sibling group via
  // PaintBucketOps.expandFill. Wired to the layer-card "Expand into group"
  // button when `layer.fills[]` is non-empty.
  function _lvlExpandFill(layer) {
    if (!layer || !Array.isArray(layer.fills) || !layer.fills.length) return;
    const engine = this.app?.engine;
    if (!engine) return;
    const PBO = Vectura.PaintBucketOps;
    if (!PBO?.expandFill) return;
    this.app.renderer?.commitActiveBatch?.();
    if (this.app.pushHistory) this.app.pushHistory();
    const result = PBO.expandFill(engine, layer);
    if (!result) return;
    this.app.setSelection?.([result.groupId], result.groupId);
    engine.setActiveLayerId?.(result.groupId);
    this.app.paintBucketPanel?.updateExpandButton?.();
    this.renderLayers();
    this.app.render?.();
  }

  // Explode a baked fill layer (output of expandFill) into a group of
  // one-path-per-layer children. Wired to the layer-card button shown on
  // baked fill layers (those carrying `sourceFillRecord`).
  function _lvlExplodeFill(layer) {
    if (!layer || !Array.isArray(layer.paths) || !layer.paths.length) return;
    const engine = this.app?.engine;
    if (!engine) return;
    const PBO = Vectura.PaintBucketOps;
    if (!PBO?.explodeFillLayer) return;
    this.app.renderer?.commitActiveBatch?.();
    if (this.app.pushHistory) this.app.pushHistory();
    const result = PBO.explodeFillLayer(engine, layer);
    if (!result) return;
    this.app.setSelection?.([result.groupId], result.groupId);
    engine.setActiveLayerId?.(result.groupId);
    this.renderLayers();
    this.app.render?.();
  }

  function _lvlGroupSel() {
      const renderer = this.app.renderer;
      const ids = [...(renderer?.selectedLayerIds || [])];
      if (ids.length < 2) return;
      const allLayers = this.app.engine.layers;
      const parents = new Set(ids.map((id) => allLayers.find((l) => l.id === id)?.parentId ?? null));
      if (parents.size > 1) return;
      if (this.app.pushHistory) this.app.pushHistory();
      const parentId = [...parents][0];
      const minIdx = Math.min(...allLayers
        .filter((l) => (l.parentId ?? null) === parentId && ids.includes(l.id))
        .map((l) => allLayers.indexOf(l)));
      const gid = 'g' + Date.now();
      allLayers.splice(minIdx, 0, {
        id: gid, name: this.getUniqueLayerName('Group', gid), isGroup: true, groupType: 'group',
        visible: true, groupCollapsed: false, parentId: parentId ?? null,
      });
      ids.forEach((id) => {
        const l = allLayers.find((x) => x.id === id);
        if (l) l.parentId = gid;
      });
      renderer.setSelection([gid], gid);
      this.renderLayers();
      this.app.render();
    }

    function _lvlUngroupSel() {
      this.ungroupSelection();
    }

    function _lvlDelSel() {
      if (this.app.pushHistory) this.app.pushHistory();
      const token = this.app.history?.[this.app.history.length - 1];
      const ids = [...(this.app.renderer?.selectedLayerIds || [])];
      const label = ids.length === 1
        ? `Deleted "${this.app.engine.getLayerById?.(ids[0])?.name ?? 'layer'}"`
        : `Deleted ${ids.length} layers`;
      [...ids].reverse().forEach((id) => {
        this.unlockMirrorChildrenOnDelete(id);
        this.app.engine.removeLayer(id);
      });
      this.renderLayers();
      this.app.render();
      this.notifyUndoable(label, token);
    }

    function _lvlDupSel() {
      const ids = new Set(this.app.renderer?.selectedLayerIds || []);
      const targets = this.app.engine.layers.filter((l) => ids.has(l.id));
      // duplicateLayers drops targets whose ancestor is also selected (the
      // ancestor's copy already carries its subtree) and pushes history.
      this.duplicateLayers(targets, { select: false });
    }

    function _lvlExpandSel() {
      let any = false;
      [...(this.app.renderer?.selectedLayerIds || [])].forEach((id) => {
        const l = this.app.engine.getLayerById?.(id);
        if (l?.isGroup && l.groupCollapsed) { l.groupCollapsed = false; any = true; }
      });
      if (any) this.renderLayers();
    }

    function _lvlToggleVisibilitySel(hide) {
      const engine = this.app.engine;
      if (this.app.pushHistory) this.app.pushHistory();
      const newVis = !hide;
      [...(this.app.renderer?.selectedLayerIds || [])].forEach((id) => {
        const l = engine.getLayerById?.(id);
        if (l) l.visible = newVis;
      });
      engine.computeAllDisplayGeometry?.();
      this.app.render();
      this.renderLayers();
    }

    function _lvlToggleLockSel(lock) {
      const selIds = [...(this.app.renderer?.selectedLayerIds || [])];
      selIds.forEach((id) => lock ? this.layerLockedIds.add(id) : this.layerLockedIds.delete(id));
      this.renderLayers();
    }

    function _lvlMaskSelGroup() {
      const engine = this.app.engine;
      const renderer = this.app.renderer;
      const sel = [...(renderer?.selectedLayerIds || [])];
      const sorted = sel.map((id) => engine.getLayerById?.(id)).filter(Boolean)
        .sort((a, b) => engine.layers.indexOf(a) - engine.layers.indexOf(b));
      if (sorted.length < 2) return;
      const topL = sorted[0];
      if (!topL.maskCapabilities?.canSource && !topL.isGroup) return;
      if (this.app.pushHistory) this.app.pushHistory();
      // Enable mask on topL and move remaining layers to be its children
      topL.mask = topL.mask || {};
      topL.mask.enabled = true;
      sorted.slice(1).forEach((l) => { l.parentId = topL.id; });
      engine.computeAllDisplayGeometry?.();
      renderer.setSelection([topL.id], topL.id);
      this.renderLayers(); this.app.render?.();
    }

  // Unit 1.8: createManualLayerFromPath — creates a shape layer from a
  // pen-tool path or primitive-shape commit. Receives either a raw point
  // array or a payload {path, anchors, closed, shape}.
  function createManualLayerFromPath(payload) {
    const { SETTINGS, Layer, clone } = requireDeps('createManualLayerFromPath');
    const path = Array.isArray(payload) ? payload : payload?.path;
    const anchors = Array.isArray(payload?.anchors) ? payload.anchors : null;
    const closed = Boolean(payload?.closed);
    if (!Layer || !Array.isArray(path) || path.length < 2) return;
    if (this.app.pushHistory) this.app.pushHistory();
    const engine = this.app.engine;
    SETTINGS.globalLayerCount++;
    const id = window.Vectura.generateId();
    const shapeType = payload?.shape?.type || null;
    const shapeTypeMap = { oval: 'shape', rect: 'shape', polygon: 'shape' };
    const layerType = shapeTypeMap[shapeType] || 'shape';
    const layer = new Layer(id, layerType, '');
    const active = engine.getActiveLayer ? engine.getActiveLayer() : null;
    const inheritsCurves = !shapeType;
    const shapeUsesCurves = shapeType === 'oval';
    layer.params.seed = 0;
    layer.params.posX = 0;
    layer.params.posY = 0;
    layer.params.scaleX = 1;
    layer.params.scaleY = 1;
    layer.params.rotation = 0;
    layer.params.curves = inheritsCurves ? false : shapeUsesCurves;
    layer.params.smoothing = 0;
    layer.params.simplify = 0;
    const activeParent = active?.parentId ? engine.getLayerById(active.parentId) : null;
    layer.parentId = (active?.isGroup && active?.groupType === 'layer')
      ? active.id
      : (activeParent?.groupType === 'group' ? active.parentId : null);
    if (active) {
      layer.penId = active.penId;
      layer.color = active.color;
      layer.strokeWidth = active.strokeWidth;
      layer.lineCap = active.lineCap;
    }
    const cloned = path.map((pt) => ({ x: pt.x, y: pt.y }));
    if (path.meta) {
      cloned.meta = clone(path.meta);
    }
    if (anchors && anchors.length >= 2) {
      cloned.meta = {
        ...(cloned.meta || {}),
        anchors: anchors.map((anchor) => ({
          x: anchor.x,
          y: anchor.y,
          in: anchor.in ? { x: anchor.in.x, y: anchor.in.y } : null,
          out: anchor.out ? { x: anchor.out.x, y: anchor.out.y } : null,
        })),
        closed,
      };
    }
    if (shapeType) {
      const shapeLabelMap = { rect: 'Rectangle', oval: 'Oval', polygon: 'Polygon' };
      layer.name = this.getUniqueLayerName(shapeLabelMap[shapeType] || 'Shape', id);
    } else {
      layer.name = this.getUniqueLayerName('Pen Path', id);
    }
    layer.sourcePaths = [cloned];
    const idx = engine.layers.findIndex((l) => l.id === engine.activeLayerId);
    const insertIndex = idx >= 0 ? idx + 1 : engine.layers.length;
    engine.layers.splice(insertIndex, 0, layer);
    engine.activeLayerId = id;
    engine.generate(id);
    if (this.app.renderer) this.app.renderer.setSelection([id], id);
    this.renderLayers();
    this.buildControls();
    this.updateFormula();
    this.app.render();
  }

  /**
   * Grouped installer for the layer-list buttons and the layer-bar palette
   * picker.
   *
   * Element scope: `btn-add-layer`,
   * `btn-group-layers`, `btn-ungroup-layers`, `btn-undo`, `btn-redo`,
   * `layer-bar-palette-trigger`/`-menu`/`-name`/`-preview`. `this` is the
   * UI instance — handlers reach for `this.app`, `this.renderLayers`,
   * `this.getPreferredNewLayerType`, `this.rememberDrawableLayerType`,
   * `this.getLayerById`, `this.isModifierLayer`, `this.assignLayersToParent`,
   * `this.groupSelection`, `this.ungroupSelection`,
   * `this._refreshAlgoSubmenuColors`, `this._refreshAlgoPickerColors`,
   * `this._syncModuleDisplay` via the prototype.
   */
  function bindLayerListListeners() {
    const { SETTINGS, getEl } = requireDeps('bindLayerListListeners');
    const addLayer = getEl('btn-add-layer');
    const moduleSelect = getEl('generator-module');
    const btnUndo = getEl('btn-undo', { silent: true });
    const btnRedo = getEl('btn-redo', { silent: true });
    const btnGroupLayers = getEl('btn-group-layers');
    const btnUngroupLayers = getEl('btn-ungroup-layers');

    if (addLayer && moduleSelect) {
      addLayer.onclick = () => {
        const activeLayer = this.app.engine.getActiveLayer?.();
        const selectedModifier = this.isModifierLayer(activeLayer) ? activeLayer : null;
        const t = selectedModifier ? this.getPreferredNewLayerType() : this.getPreferredNewLayerType();
        if (this.app.pushHistory) this.app.pushHistory();
        const id = this.app.engine.addLayer(t);
        const createdLayer = this.getLayerById(id);
        this.rememberDrawableLayerType(createdLayer || t);
        if (selectedModifier && createdLayer) {
          this.assignLayersToParent(selectedModifier.id, [createdLayer], {
            selectAssigned: true,
            primaryId: id,
          });
        } else if (this.app.renderer) {
          this.app.renderer.setSelection([id], id);
        }
        this.renderLayers();
        this.app.render();
      };
    }
    if (btnUndo) {
      btnUndo.onclick = () => { if (this.app.undo) this.app.undo(); };
    }
    if (btnRedo) {
      btnRedo.onclick = () => { if (this.app.redo) this.app.redo(); };
    }
    if (btnGroupLayers) btnGroupLayers.onclick = () => this.groupSelection();
    if (btnUngroupLayers) btnUngroupLayers.onclick = () => this.ungroupSelection();

    // 3D review: Insert menu entries for Scene 3D. Object / Light need a scene selected; Boolean group
    // needs two objects. The enabled state is refreshed whenever the Insert menu opens.
    const engine3d = () => this.app.engine;
    const select3d = (id) => {
      if (id && this.app.renderer) this.app.renderer.setSelection([id], id);
      if (id) engine3d().setActiveLayerId?.(id);
      this.renderLayers(); this.buildControls?.(); this.app.render();
    };
    const wire3d = (id, fn) => {
      const b = getEl(id, { silent: true });
      if (!b) return;
      b.addEventListener('click', () => { if (!b.disabled) fn(); });
    };
    wire3d('btn-insert-scene3d', () => {
      if (this.app.pushHistory) this.app.pushHistory();
      select3d(engine3d().addSceneTree());
    });
    wire3d('btn-insert-3d-object', () => {
      const scene = this.currentScene3d();
      if (!scene) return;
      if (this.app.pushHistory) this.app.pushHistory();
      select3d(engine3d().addObjectToScene(scene.id));
    });
    wire3d('btn-insert-3d-light', () => {
      const scene = this.currentScene3d();
      if (!scene) return;
      if (this.app.pushHistory) this.app.pushHistory();
      const existing = this.getLayerDescendants(scene.id)
        .filter((l) => l.type === 'sceneLight3d' && l.params?.type === 'directional')
        .map((l) => Number(l.params.azimuth) || 0);
      const id = engine3d().addLightToScene(scene.id, 'directional');
      // A new sun aims at the widest gap between the existing suns so it never hides behind one.
      const lamp = engine3d().getLayerById(id);
      if (lamp?.params && existing.length) {
        const sorted = existing.map((a) => ((a % 360) + 360) % 360).sort((a, b) => a - b);
        let best = { gap: -1, mid: 0 };
        sorted.forEach((a, i) => {
          const next = i + 1 < sorted.length ? sorted[i + 1] : sorted[0] + 360;
          if (next - a > best.gap) best = { gap: next - a, mid: (a + (next - a) / 2) % 360 };
        });
        lamp.params.azimuth = Math.round(best.mid);
      }
      try { engine3d().generate(scene.id); } catch (_) { /* keep UI alive */ }
      select3d(id);
    });
    wire3d('btn-insert-3d-boolean', () => {
      const ids = this.selected3dObjectIds();
      if (ids.length < 2) return;
      if (this.app.pushHistory) this.app.pushHistory();
      const gid = engine3d().createBooleanGroupFromSelection(ids);
      const scene = this.sceneGroupOf(gid || '');
      if (scene) { try { engine3d().generate(scene.id); } catch (_) { /* keep UI alive */ } }
      select3d(gid);
    });
    wire3d('btn-insert-import-3d', () => getEl('btn-import-3d', { silent: true })?.click());
    this.syncInsertMenu3d();

    // ── Layer bar color palette picker ──────────────────────────────
    const _updateSectBars = (p) => {
      const panel = document.getElementById('settings-panel');
      if (!panel) return;
      const preview = p?.preview || [];
      if (!preview.length) return;
      panel.querySelectorAll('[class*="sect--color-"]').forEach((sect, i) => {
        sect.style.setProperty('--sect-bar', preview[i % preview.length]);
      });
    };

    const _updateLBPTrigger = () => {
      const pid = SETTINGS.layerBarPaletteId || 'prism';
      const palettes = window.Vectura.LAYER_PALETTES || [];
      const p = palettes.find(x => x.id === pid);
      const nameEl = getEl('layer-bar-palette-name', { silent: true });
      const previewEl = getEl('layer-bar-palette-preview', { silent: true });
      if (nameEl) nameEl.textContent = p?.name || pid;
      if (previewEl) {
        previewEl.innerHTML = '';
        (p?.preview || []).forEach(hex => {
          const s = document.createElement('span');
          s.className = 'palette-swatch'; s.style.background = hex;
          previewEl.appendChild(s);
        });
      }
      _updateSectBars(p);
    };

    const _buildLBPMenu = () => {
      const menu = getEl('layer-bar-palette-menu', { silent: true });
      if (!menu) return;
      const palettes = window.Vectura.LAYER_PALETTES || [];
      const activePid = SETTINGS.layerBarPaletteId || 'prism';
      menu.innerHTML = '';
      palettes.forEach(p => {
        const row = document.createElement('div');
        row.className = 'palette-picker-row' + (p.id === activePid ? ' is-active' : '');
        const lbl = document.createElement('span');
        lbl.className = 'palette-picker-label'; lbl.textContent = p.name;
        row.appendChild(lbl);
        if (p.preview) {
          const sw = document.createElement('div'); sw.className = 'palette-picker-swatches';
          p.preview.forEach(hex => {
            const s = document.createElement('span');
            s.className = 'palette-swatch'; s.style.background = hex;
            sw.appendChild(s);
          });
          row.appendChild(sw);
        } else {
          const note = document.createElement('span');
          note.className = 'palette-picker-note'; note.textContent = 'uses pen color';
          row.appendChild(note);
        }
        row.addEventListener('click', () => {
          SETTINGS.layerBarPaletteId = p.id;
          this.app.persistPreferencesDebounced?.();
          _updateLBPTrigger();
          _buildLBPMenu();
          menu.classList.add('hidden');
          this.renderLayers?.();
          this._refreshAlgoSubmenuColors?.();
          this._refreshAlgoPickerColors?.();
          this._syncModuleDisplay?.();
        });
        menu.appendChild(row);
      });
    };

    const lbpTrigger = getEl('layer-bar-palette-trigger', { silent: true });
    if (lbpTrigger) {
      lbpTrigger.addEventListener('click', (e) => {
        e.stopPropagation();
        const menu = getEl('layer-bar-palette-menu', { silent: true });
        if (!menu) return;
        const opening = menu.classList.contains('hidden');
        menu.classList.toggle('hidden', !opening);
        if (opening) _buildLBPMenu();
      });
    }
    document.addEventListener('click', () => {
      getEl('layer-bar-palette-menu', { silent: true })?.classList.add('hidden');
    });
    // TUX-040b: close on a pointerdown outside too (a drag or scroll makes no click). Trigger and menu stay excluded.
    window.Vectura.UI.utils.onOutsidePointer(document, (t) => !!(t && t.closest && t.closest('#layer-bar-palette-trigger, #layer-bar-palette-menu')), () => {
      getEl('layer-bar-palette-menu', { silent: true })?.classList.add('hidden');
    });
    _updateLBPTrigger();
  }

  // Layer-state methods. All use a `this`-based signature so callers invoke
  // them as `this.<name>(...)` on the UI instance. They reach into
  // LAYER_PALETTES / Modifiers via window.Vectura at call time (no DI bag
  // entries needed beyond what `bind()` already injects).

  function isDuplicateLayerName(name, excludeId) {
    const normalized = name.trim().toLowerCase();
    return this.app.engine.layers.some(
      (layer) => layer.id !== excludeId && layer.name.trim().toLowerCase() === normalized
    );
  }

  function getLayerById(id) {
    return this.app.engine.layers.find((layer) => layer.id === id) || null;
  }

  function isModifierLayerMethod(layer) {
    const fn = (G.Vectura && G.Vectura.Modifiers && G.Vectura.Modifiers.isModifierLayer) || (() => false);
    return fn(layer);
  }

  function getModifierState(layer) {
    if (!this.isModifierLayer(layer)) return null;
    const Modifiers = (G.Vectura && G.Vectura.Modifiers) || {};
    const createModifierState = Modifiers.createModifierState
      || ((type) => ({ type, enabled: true, guidesVisible: true, guidesLocked: false, mirrors: [] }));
    const createMirrorLine = Modifiers.createMirrorLine
      || ((index) => ({ id: `mirror-${index + 1}`, enabled: true }));
    if (!layer.modifier) {
      layer.modifier = createModifierState('mirror', {
        mirrors: [createMirrorLine(0)],
      });
    }
    // Mirror-only field backfill — don't graft `mirrors`/`guides*` onto other
    // modifier types (e.g. morph), which would pollute their serialized state.
    if (layer.modifier.type === 'mirror') {
      if (!Array.isArray(layer.modifier.mirrors)) layer.modifier.mirrors = [];
      if (layer.modifier.guidesVisible === undefined) layer.modifier.guidesVisible = true;
      if (layer.modifier.guidesLocked === undefined) layer.modifier.guidesLocked = false;
    }
    if (layer.modifier.enabled === undefined) layer.modifier.enabled = true;
    return layer.modifier;
  }

  // 3D review — scene membership helpers shared by drag guards, regen and Insert menu.
  const SCENE_CHILD_TYPES = ['object3d', 'booleanGroup3d', 'sceneLight3d', 'sceneGround3d'];
  function sceneGroupOf(layerOrId) {
    const engine = this.app && this.app.engine;
    let node = typeof layerOrId === 'string' ? engine.getLayerById(layerOrId) : layerOrId;
    const seen = new Set();
    while (node && !seen.has(node.id)) {
      seen.add(node.id);
      if (node.type === 'scene3d' && node.isGroup) return node;
      node = node.parentId ? engine.getLayerById(node.parentId) : null;
    }
    return null;
  }
  // Why a drop would be refused (string, used as the inline cue) or null when allowed.
  // `newParentId` is where the layer would end up.
  function sceneDropRefusal(src, newParentId) {
    if (!src || !SCENE_CHILD_TYPES.includes(src.type)) return null;
    const ownScene = this.sceneGroupOf(src);
    if (!ownScene) return null;
    const parent = newParentId ? this.app.engine.getLayerById(newParentId) : null;
    const targetScene = parent ? this.sceneGroupOf(parent) : null;
    if (targetScene && (src.type === 'object3d' || targetScene.id === ownScene.id)) return null;
    if (src.type === 'sceneLight3d') return 'A light only works inside a 3D Scene';
    if (src.type === 'sceneGround3d') return 'The ground only works inside a 3D Scene';
    if (src.type === 'object3d') return 'Drop on a 3D Scene to move this object';
    return 'This belongs inside its 3D Scene';
  }
  // Re-render every scene a set of layers belongs to (after a reparent).
  function regenScenesFor(layers, extraSceneIds = []) {
    const ids = new Set(extraSceneIds.filter(Boolean));
    (layers || []).forEach((l) => { const g = l && this.sceneGroupOf(l); if (g) ids.add(g.id); });
    ids.forEach((id) => { try { this.app.engine.generate(id); } catch (_) { /* keep UI alive */ } });
  }

  function assignLayersToParent(parentId, targetLayers, options = {}) {
    const layers = (targetLayers || []).filter((layer) => layer && layer.id !== parentId);
    if (!layers.length) return [];
    const { selectAssigned = false, primaryId = null, captureHistory = false } = options;
    const parent = this.getLayerById(parentId);
    if (!parent || !this.canLayerAcceptChildren(parent)) return [];
    const moveIds = layers
      .filter((layer) => !(layer.isGroup && this.isDescendant(parentId, layer.id)))
      .map((layer) => layer.id);
    if (!moveIds.length) return [];

    if (captureHistory && this.app.pushHistory) this.app.pushHistory();
    if (parent.isGroup) parent.groupCollapsed = false;
    const moveSet = new Set(moveIds);
    const map = new Map(this.app.engine.layers.map((layer) => [layer.id, layer]));
    const remaining = this.app.engine.layers.filter((layer) => !moveSet.has(layer.id));
    // Scene-tree Increment C — capture each mover's OLD parent so an object3d
    // leaving a boolean group can be reset to a plain 'solid' role below.
    const oldParentIds = new Map(moveIds.map((id) => [id, map.get(id)?.parentId ?? null]));
    const oldSceneIds = moveIds.map((id) => this.sceneGroupOf(oldParentIds.get(id) || '')?.id);
    moveIds.forEach((id) => {
      const layer = map.get(id);
      if (layer) layer.parentId = parentId;
    });
    // Scene-tree Increment C — seed / clear object3d boolean roles on reparent.
    if (parent.type === 'booleanGroup3d') {
      // First operand of an EMPTY boolean is solid, the rest holes; if the
      // boolean already held an operand, every new drop is a hole.
      const preExisting = this.app.engine.getLayerChildren(parentId)
        .filter((c) => c && c.type === 'object3d' && !moveSet.has(c.id)).length;
      let haveSolid = preExisting > 0;
      moveIds.forEach((id) => {
        const l = map.get(id);
        if (!l || l.type !== 'object3d' || !l.params) return;
        l.params.role = haveSolid ? 'hole' : 'solid';
        haveSolid = true;
      });
    } else {
      moveIds.forEach((id) => {
        const l = map.get(id);
        if (!l || l.type !== 'object3d' || !l.params) return;
        const op = oldParentIds.get(id);
        const oldParent = op ? this.getLayerById(op) : null;
        if (oldParent && oldParent.type === 'booleanGroup3d') l.params.role = 'solid';
      });
    }
    const insertIndex = remaining.findIndex((layer) => layer.id === parentId);
    const engineInsert = insertIndex === -1 ? remaining.length : insertIndex;
    const moveEngineOrder = moveIds.slice().reverse().map((id) => map.get(id)).filter(Boolean);
    remaining.splice(engineInsert, 0, ...moveEngineOrder);
    this.app.engine.reorderLayers(remaining);
    this.normalizeGroupOrder();
    this.app.computeDisplayGeometry();
    // 3D review — a scene object that changed scenes must re-render in the new
    // scene and disappear from the old one; the engine only reparents.
    if (moveIds.some((id) => SCENE_CHILD_TYPES.includes(map.get(id)?.type))) {
      this.regenScenesFor(moveIds.map((id) => map.get(id)), oldSceneIds);
      this.app.computeDisplayGeometry();
    }

    // Morph consumes its children as live, editable shapes (you reshape an end
    // and the blend re-folds) — so its children stay UNLOCKED. Mirror and other
    // modifiers lock their children (they're consumed geometry, not editable).
    if (this.isModifierLayer(parent) && parent?.modifier?.type !== 'morph') {
      moveIds.forEach((id) => this.layerLockedIds.add(id));
    }

    if (selectAssigned) {
      const ids = moveIds.slice();
      const nextPrimary = ids.includes(primaryId) ? primaryId : ids[ids.length - 1] || parentId;
      this.app.setSelection(ids.length ? ids : [parentId], nextPrimary);
      this.app.engine.setActiveLayerId(nextPrimary || parentId || null);
    }

    return moveIds.map((id) => map.get(id)).filter(Boolean);
  }

  function unlockMirrorChildrenOnDelete(layerId) {
    const engine = this.app?.engine;
    if (!engine || !this.layerLockedIds) return;
    const layer = engine.layers.find((l) => l.id === layerId);
    if (!layer || !this.isModifierLayer(layer)) return;
    const cascade = (pid) => {
      engine.layers.filter((l) => l.parentId === pid).forEach((c) => {
        this.layerLockedIds.delete(c.id);
        cascade(c.id);
      });
    };
    cascade(layerId);
  }

  // TUX-037: one entry point for the "Deleted X — Undo" toast. `token` is the history
  // snapshot the delete pushed (`this.app.history[last]` read right after pushHistory).
  function notifyUndoable(label, token) {
    const Toast = G.Vectura?.UI?.overlays?.Toast;
    if (!Toast || typeof Toast.undoable !== 'function') return null;
    return Toast.undoable({ app: this.app, label, token });
  }

  function shouldLeaveParentScope(layer, prevId, nextId, selectedIds = new Set()) {
    if (!layer?.parentId || selectedIds.has(layer.parentId)) return false;
    const prevLayer = prevId ? this.getLayerById(prevId) : null;
    const nextLayer = nextId ? this.getLayerById(nextId) : null;
    const previousMatchesParent = prevId === layer.parentId || prevLayer?.parentId === layer.parentId;
    const nextMatchesParent = nextLayer?.parentId === layer.parentId;
    return !(previousMatchesParent || nextMatchesParent);
  }

  function isDescendant(targetId, ancestorId) {
    let current = this.getLayerById(targetId);
    while (current && current.parentId) {
      if (current.parentId === ancestorId) return true;
      current = this.getLayerById(current.parentId);
    }
    return false;
  }

  // Scene-tree — the scene container (a scene3d GROUP or a booleanGroup3d) that a
  // drop target belongs to, walking UP from the target. Returns the container
  // LAYER, or null when the target is not part of a scene tree. An object3d
  // dropped before/after any scene member nests INTO this container (see
  // _lvlDoMove) instead of popping out to root.
  function sceneNestContainerFor(tgt) {
    const engine = this.app && this.app.engine;
    if (!engine || !engine.getLayerById) return null;
    const isSceneContainer = (l) =>
      l && (l.type === 'booleanGroup3d' || (l.type === 'scene3d' && l.isGroup));
    let node = tgt;
    const seen = new Set();
    while (node && !seen.has(node.id)) {
      seen.add(node.id);
      if (isSceneContainer(node)) return node;
      node = node.parentId ? engine.getLayerById(node.parentId) : null;
    }
    return null;
  }

  function normalizeGroupOrder() {
    const layers = this.app.engine.layers;
    const parents = layers.filter((layer) => this.canLayerAcceptChildren(layer));
    const parentIds = new Set(parents.map((parent) => parent.id));
    const childrenMap = new Map();
    layers.forEach((layer) => {
      if (layer.parentId && parentIds.has(layer.parentId)) {
        if (!childrenMap.has(layer.parentId)) childrenMap.set(layer.parentId, []);
        childrenMap.get(layer.parentId).push(layer);
      }
    });
    const getDescendants = (parentId) => {
      const children = childrenMap.get(parentId) || [];
      const ids = [];
      children.forEach((child) => {
        ids.push(child.id);
        if (parentIds.has(child.id)) ids.push(...getDescendants(child.id));
      });
      return ids;
    };
    parents.forEach((parent) => {
      const descendantIds = getDescendants(parent.id);
      if (!descendantIds.length) return;
      const childIndexes = descendantIds
        .map((id) => layers.findIndex((layer) => layer.id === id))
        .filter((idx) => idx >= 0);
      if (!childIndexes.length) return;
      const maxIndex = Math.max(...childIndexes);
      const currentIndex = layers.findIndex((layer) => layer.id === parent.id);
      if (currentIndex === -1) return;
      if (currentIndex === maxIndex + 1) return;
      const [movedParent] = layers.splice(currentIndex, 1);
      const insertIndex = Math.min(maxIndex + 1, layers.length);
      layers.splice(insertIndex, 0, movedParent || parent);
    });
  }

  function moveSelectedLayers(direction) {
    const selectedIds = Array.from(this.app.renderer?.selectedLayerIds || []).filter((id) => {
      const layer = this.getLayerById(id);
      return layer && !layer.isGroup;
    });
    if (!selectedIds.length) return false;
    const order = this.app.engine.layers.map((layer) => layer.id);
    const selected = new Set(selectedIds);
    const beforeOrder = order.slice();
    if (direction === 'top' || direction === 'bottom') {
      const keep = order.filter((id) => !selected.has(id));
      const moving = order.filter((id) => selected.has(id));
      const next = direction === 'top' ? [...keep, ...moving] : [...moving, ...keep];
      const map = new Map(this.app.engine.layers.map((layer) => [layer.id, layer]));
      this.app.engine.layers = next.map((id) => map.get(id)).filter(Boolean);
    } else if (direction === 'up') {
      for (let i = order.length - 2; i >= 0; i--) {
        if (selected.has(order[i]) && !selected.has(order[i + 1])) {
          [order[i], order[i + 1]] = [order[i + 1], order[i]];
        }
      }
      const map = new Map(this.app.engine.layers.map((layer) => [layer.id, layer]));
      this.app.engine.layers = order.map((id) => map.get(id)).filter(Boolean);
    } else if (direction === 'down') {
      for (let i = 1; i < order.length; i++) {
        if (selected.has(order[i]) && !selected.has(order[i - 1])) {
          [order[i - 1], order[i]] = [order[i], order[i - 1]];
        }
      }
      const map = new Map(this.app.engine.layers.map((layer) => [layer.id, layer]));
      this.app.engine.layers = order.map((id) => map.get(id)).filter(Boolean);
    }
    const changed = beforeOrder.some((id, index) => id !== this.app.engine.layers[index]?.id);
    if (!changed) return false;
    this.normalizeGroupOrder();
    this.renderLayers();
    this.app.render();
    const scrollTargetId = this.app.renderer?.selectedLayerId || selectedIds[selectedIds.length - 1] || null;
    if (scrollTargetId) {
      window.requestAnimationFrame(() => this.scrollLayerToTop(scrollTargetId));
    }
    return true;
  }

  // TUX-031: the one Arrange verb. The Cmd/Ctrl+[ ] shortcuts and the Object menu both call it.
  // where: 'forward' | 'backward' | 'top' | 'bottom'. Returns true when the order changed.
  function arrangeSelection(where) {
    const direction = { forward: 'up', backward: 'down', top: 'top', bottom: 'bottom' }[where];
    if (!direction) return false;
    const changed = this.moveSelectedLayers(direction);
    if (changed && this.app.pushHistory) this.app.pushHistory();
    return changed;
  }

  function duplicateLayers(targetLayers, options = {}) {
    const { select = true } = options;
    const targets = targetLayers || [];
    if (!targets.length) return [];
    if (this.app.pushHistory) this.app.pushHistory();

    const targetIds = new Set(targets.map(l => l.id));
    const filteredTargets = targets.filter((layer) => {
      let pId = layer.parentId;
      while (pId) {
        if (targetIds.has(pId)) return false;
        const pLayer = this.app.engine.layers.find(l => l.id === pId);
        pId = pLayer ? pLayer.parentId : null;
      }
      return true;
    });

    const order = this.app.engine.layers.map((layer) => layer.id);
    const sorted = filteredTargets
      .slice()
      .sort((a, b) => order.indexOf(a.id) - order.indexOf(b.id));

    const duplicates = [];
    const duplicateDescendants = [];
    sorted.forEach((layer) => {
      // the engine refuses a second ground (returns null)
      const dup = this.app.engine.duplicateLayer(layer.id);
      if (dup) {
        duplicates.push(dup);
        const getDesc = (pid) => {
          const out = [];
          this.app.engine.layers.forEach(l => {
            if (l.parentId === pid) {
              out.push(l);
              out.push(...getDesc(l.id));
            }
          });
          return out;
        };
        duplicateDescendants.push(...getDesc(dup.id));
      }
    });

    const allDups = [...duplicates, ...duplicateDescendants];
    if (allDups.length && select && this.app.renderer) {
      const ids = allDups.map((layer) => layer.id);
      const nonGroupIds = allDups.filter(l => !l.isGroup).map(l => l.id);
      const primary = nonGroupIds[nonGroupIds.length - 1] || ids[ids.length - 1] || null;
      this.app.renderer.setSelection(ids, primary);
    }
    this.renderLayers();
    this.buildControls();
    this.app.render();
    return duplicates;
  }

  // Selected object3d layers that share one parent (the operands a Boolean group can take).
  function selected3dObjectIds() {
    const ids = [...(this.app.renderer?.selectedLayerIds || [])]
      .map((id) => this.app.engine.getLayerById(id))
      .filter((l) => l && l.type === 'object3d');
    if (!ids.length) return [];
    return ids.every((l) => l.parentId === ids[0].parentId) ? ids.map((l) => l.id) : [];
  }

  // The scene Insert > 3D entries act on: the active layer's scene, else the scene the whole
  // selection shares.
  function currentScene3d() {
    const engine = this.app.engine;
    const active = this.sceneGroupOf(engine.getActiveLayer?.());
    if (active) return active;
    const scenes = new Map();
    [...(this.app.renderer?.selectedLayerIds || [])].forEach((id) => {
      const g = this.sceneGroupOf(id);
      if (g) scenes.set(g.id, g); else scenes.set('none', null);
    });
    return scenes.size === 1 && !scenes.has('none') ? [...scenes.values()][0] : null;
  }

  function syncInsertMenu3d() {
    const doc = G.document;
    const scene = this.currentScene3d();
    const set = (id, on) => { const b = doc.getElementById(id); if (b) b.disabled = !on; };
    set('btn-insert-3d-object', !!scene);
    set('btn-insert-3d-light', !!scene);
    set('btn-insert-3d-boolean', this.selected3dObjectIds().length >= 2);
  }

  function getLayerChildren(layerId) {
    return (this.app.engine.layers || []).filter((layer) => layer?.parentId === layerId);
  }

  function getLayerDescendants(layerId) {
    const out = [];
    const visit = (parentId) => {
      this.getLayerChildren(parentId).forEach((child) => {
        out.push(child);
        visit(child.id);
      });
    };
    visit(layerId);
    return out;
  }

  function canLayerAcceptChildren(layer) {
    if (!layer) return false;
    if (layer.isGroup) return true;
    return Boolean(layer.maskCapabilities?.canSource);
  }

  function getUniqueLayerName(base, excludeId) {
    const clean = base.trim() || 'Layer';
    if (!this.isDuplicateLayerName(clean, excludeId)) return clean;
    let count = 2;
    let next = `${clean} ${count}`;
    while (this.isDuplicateLayerName(next, excludeId)) {
      count += 1;
      next = `${clean} ${count}`;
    }
    return next;
  }

  function recenterLayerIfNeeded(layer) {
    const SETTINGS = (G.Vectura && G.Vectura.SETTINGS) || {};
    if (!layer || !this.app.renderer) return;
    const bounds = this.app.renderer.getLayerBounds(layer);
    if (!bounds) return;
    const prof = this.app.engine.currentProfile;
    const inset = SETTINGS.truncate ? SETTINGS.margin : 0;
    const limitLeft = inset;
    const limitRight = prof.width - inset;
    const limitTop = inset;
    const limitBottom = prof.height - inset;
    const corners = Object.values(bounds.corners || {});
    if (!corners.length) return;
    const minX = Math.min(...corners.map((pt) => pt.x));
    const maxX = Math.max(...corners.map((pt) => pt.x));
    const minY = Math.min(...corners.map((pt) => pt.y));
    const maxY = Math.max(...corners.map((pt) => pt.y));
    const boundsW = maxX - minX;
    const boundsH = maxY - minY;
    const availableW = limitRight - limitLeft;
    const availableH = limitBottom - limitTop;
    let shiftX = 0;
    let shiftY = 0;

    if (boundsW > availableW) {
      shiftX = (limitLeft + limitRight) / 2 - (minX + maxX) / 2;
    } else {
      if (minX < limitLeft) shiftX = limitLeft - minX;
      if (maxX + shiftX > limitRight) shiftX = limitRight - maxX;
    }

    if (boundsH > availableH) {
      shiftY = (limitTop + limitBottom) / 2 - (minY + maxY) / 2;
    } else {
      if (minY < limitTop) shiftY = limitTop - minY;
      if (maxY + shiftY > limitBottom) shiftY = limitBottom - maxY;
    }

    if (Math.abs(shiftX) > 0.001 || Math.abs(shiftY) > 0.001) {
      layer.params.posX += shiftX;
      layer.params.posY += shiftY;
      G.Vectura?.PaintBucketOps?.translateLayerFills?.(layer, shiftX, shiftY);
      this.app.engine.generate(layer.id);
    }
  }

  // Shared by expandLayer and expandLayerToLines: realizes meta.weightScale claims as parallel passes
  // (see the long rationale comment inside). Returns path -> path[].
  function makeWeightExpander(layer, SETTINGS) {
    const pens = Array.isArray(SETTINGS?.pens) ? SETTINGS.pens : [];
    const INK_OVERLAP = 0.15;
    const MAX_WEIGHT_SCALE = 6; // matches the renderer/export clamp
    const resolvePenWidth = (path) => {
      const pathPenId = (path && path.meta && path.meta.penId) || layer.penId;
      const pen = pens.find((pn) => pn && pn.id === pathPenId)
        || pens.find((pn) => pn && pn.id === layer.penId)
        || pens[0];
      if (pen && Number(pen.width) > 0) return Number(pen.width);
      if (Number(layer.strokeWidth) > 0) return Number(layer.strokeWidth);
      return 0.35;
    };
    const stripWeightScale = (path) => {
      if (!path || !path.meta || !('weightScale' in path.meta)) return path;
      const next = Array.isArray(path) ? path.map((pt) => ({ ...pt })) : path;
      next.meta = { ...path.meta };
      delete next.meta.weightScale;
      return next;
    };
    // THE definition of the width a path is actually drawn at — shared with the
    // canvas render, the export preview and the emitted SVG. The inline
    // fallback exists for the lean test runtime (renderer.js not loaded) and
    // must stay byte-identical to Renderer.resolvePathWeightScale.
    const resolveWeightScale = (path) => {
      if (G.Vectura?.Renderer?.resolvePathWeightScale) {
        return G.Vectura.Renderer.resolvePathWeightScale(path);
      }
      const raw = Number(path && path.meta && path.meta.weightScale);
      if (!Number.isFinite(raw) || raw === 1) return 1;
      return Math.max(0.1, Math.min(MAX_WEIGHT_SCALE, raw));
    };
    // Rule 2 above: is this path's width a REAL pen rather than a claim?
    // `meta.penTier` is the engine's explicit tag; `kind: 'sceneFill'` covers
    // every scene3d surface-fill law (the three-pen ones snap to real nibs, and
    // the variable-width ones become weightScale-1 ribbon geometry, so neither
    // may be re-expressed as parallel offset copies).
    const isRealPenWidthPath = (path) => {
      const meta = path && path.meta;
      if (!meta) return false;
      if (meta.penTier !== undefined && meta.penTier !== null) return true;
      return meta.kind === 'sceneFill';
    };
    // Per-vertex miter offset (not a single global chord normal — see
    // thickenPathsUniform's own header comment for why the miter vector is
    // required at bends). A rigid translate offsets every point by the SAME
    // vector, which is only truly perpendicular to a STRAIGHT run; on a
    // curved silhouette/crease line the local tangent rotates away from that
    // fixed direction, so the passes visibly converge and diverge instead of
    // holding a constant band width. thickenPathsUniform already solves
    // exactly this for text.js's built-in-bold fill (uniform-width parallel
    // passes around bends, with a miterLimit clamp so a needle-acute apex
    // bevels flat instead of spiking to infinity on tight/self-intersecting
    // curves) — reused here rather than re-deriving the same maths.
    const thickenUniformFn = G.Vectura?.GeometryUtils?.thickenPathsUniform;
    const expandWeightToPasses = (path) => {
      const raw = Number(path && path.meta && path.meta.weightScale);
      // Rule 2: a real pen width survives expand untouched — one child, same
      // geometry, same weightScale, so the expanded group renders and exports
      // identically to what was on canvas a moment earlier.
      if (Number.isFinite(raw) && raw !== 1 && isRealPenWidthPath(path)) return [path];
      if (!Array.isArray(path) || path.length < 2 || !Number.isFinite(raw) || raw <= 1 || !thickenUniformFn) {
        return [stripWeightScale(path)];
      }
      const penWidth = resolvePenWidth(path);
      const spacing = penWidth * (1 - INK_OVERLAP);
      if (!(spacing > 0)) return [stripWeightScale(path)];
      const desiredWidth = penWidth * resolveWeightScale(path);
      const passes = Math.max(1, 1 + Math.ceil((desiredWidth - penWidth) / spacing));
      if (passes <= 1) return [stripWeightScale(path)];
      const offsetPasses = thickenUniformFn([path], { width: passes, spacing });
      if (!Array.isArray(offsetPasses) || offsetPasses.length !== passes) return [stripWeightScale(path)];
      return offsetPasses.map((pass) => stripWeightScale(pass));
    };
    return expandWeightToPasses;
  }

  function expandLayer(layer, options = {}) {
    const { Layer, clone, SETTINGS } = requireDeps('expandLayer');
    if (!layer || layer.isGroup) return;
    // Local isPrimitiveShapeLayer (matches legacy IIFE-local predicate).
    const isPrimitive = (l) => {
      if (!l || l.isGroup) return false;
      if (l.type !== 'shape') return false;
      const meta = l.sourcePaths?.[0]?.meta;
      const t = meta?.shape?.type;
      return t === 'rect' || t === 'oval' || t === 'polygon';
    };
    if (isPrimitive(layer)) return;
    const isEffLocked = (id) => {
      if (this.layerLockedIds?.has(id)) return true;
      let l = this.app.engine.getLayerById?.(id);
      while (l?.parentId) {
        if (this.layerLockedIds?.has(l.parentId)) return true;
        l = this.app.engine.getLayerById?.(l.parentId);
      }
      return false;
    };
    if (isEffLocked(layer.id)) return;
    if (!Layer) return;
    const { skipHistory = false, returnChildren = false, suppressRender = false, selectChildren = true } = options;
    if (!skipHistory && this.app.pushHistory) this.app.pushHistory();

    // A scene-tree CHILD (object3d / sceneGround3d / sceneLight3d /
    // booleanGroup3d) owns no `.paths` of its own — its real rendered ink is a
    // tagged slice of the owning scene group's composed `scenePaths` (see
    // engine.getSceneChildRenderPaths). Regenerating such a child directly
    // would hit generate()'s `Algorithms[layer.type] || Algorithms.flowfield`
    // fallback (there is no `Algorithms.object3d`/etc.) and bake an unrelated
    // flowfield hatch — the "expanded ground gained hatching that wasn't
    // there, and doesn't align with the real ground" fidelity bug. Non-null
    // here means `layer` IS such a child; use that slice (possibly empty —
    // e.g. a light stamps no geometry) instead of `layer.paths`.
    const sceneChildPaths = this.app.engine.getSceneChildRenderPaths?.(layer.id);
    const isSceneChild = Array.isArray(sceneChildPaths);
    if (!isSceneChild) {
      // Expand bakes the parent's cached `layer.paths` into standalone children.
      // Regenerate first when the cache is empty OR came from a fastPreview/DRAFT
      // frame (engine sets layer._pathsFromDraft): a draft renders scene3d region
      // fills as a cheap screen-space hatch and skips shadow booleans, so freezing
      // it would give children that diverge from the settled full-quality viewport.
      if (!layer.paths || !layer.paths.length) {
        this.app.engine.generate(layer.id);
      } else if (layer._pathsFromDraft) {
        this.app.engine.generate(layer.id, { fastPreview: false });
      }
    }
    let rawSourcePaths = isSceneChild ? sceneChildPaths : layer.paths;
    if (!rawSourcePaths || !rawSourcePaths.length) return;

    // A layer with live effects: the children get the PRE-effect geometry and the new group keeps the
    // effect stack, evaluated in the source layer's frame (engine._groupFxFrame), so the canvas is
    // unchanged and the effects stay editable. layer.paths above already carries the effects.
    let fxFrame = null;
    const engine0 = this.app.engine;
    const hasLiveFx = !isSceneChild && !engine0.effectsHidden && layer.effectsEnabled !== false
      && Array.isArray(layer.effects) && layer.effects.some((e) => e && e.enabled !== false);
    if (hasLiveFx && layer._fxBase && layer._fxBase.bbox && layer.origin) {
      const bb = layer._fxBase.bbox;
      const pr = layer.params || {};
      fxFrame = {
        origin: { x: layer.origin.x, y: layer.origin.y },
        params: { posX: pr.posX ?? 0, posY: pr.posY ?? 0, scaleX: pr.scaleX ?? 1, scaleY: pr.scaleY ?? 1, rotation: pr.rotation ?? 0 },
        base: { minX: bb.minX, minY: bb.minY, maxX: bb.maxX, maxY: bb.maxY },
        refCenter: null,
        fit: layer._fxFitSpec ? JSON.parse(JSON.stringify(layer._fxFitSpec)) : null,
      };
      // Regenerate with no effects and an identity transform: layer.paths is then the curve-fitted LOCAL
      // geometry the effects originally received. Moving it with the layer's transform gives the children.
      const saved = layer.effects;
      const savedP = { posX: pr.posX, posY: pr.posY, scaleX: pr.scaleX, scaleY: pr.scaleY, rotation: pr.rotation };
      layer.effects = [];
      Object.assign(pr, { posX: 0, posY: 0, scaleX: 1, scaleY: 1, rotation: 0 });
      try {
        engine0.generate(layer.id, { fastPreview: false, skipDisplay: true });
        rawSourcePaths = engine0.transformLocalPathsToDoc(layer.paths, savedP, layer.origin);
      } finally {
        layer.effects = saved;
        Object.assign(pr, savedP);
        delete layer._fxCache;
      }
      if (!rawSourcePaths || !rawSourcePaths.length) return;
    }

    // Local clonePath (matches legacy IIFE-local helper).
    const clonePath = (path) => {
      if (!Array.isArray(path)) return path;
      const next = path.map((pt) => ({ ...pt }));
      if (path.meta) next.meta = JSON.parse(JSON.stringify(path.meta));
      return next;
    };

    // ── WHAT EXPAND DOES WITH `meta.weightScale` ────────────────────────────
    // `meta.weightScale` is a per-path width multiplier the canvas render, the
    // export preview and the emitted SVG all apply as `strokeWidth * scale`
    // (clamped to [0.1, 6] — Renderer.resolvePathWeightScale). Expand has to
    // decide what a CHILD LAYER made from that path should be, and the answer
    // is not the same for the two things the channel is used for:
    //
    //  1. A WIDTH CLAIM ON ONE PEN — silhouette / crease emphasis
    //     (geometry3d.extractSilhouette / extractCreases, scene3d's
    //     `kind: 'sceneEdge'` EdgeStyle weightMm, spiralizer's outlineWeight).
    //     There is ONE pen and it cannot grow on command, so the claim is
    //     un-plottable as written. Expand realizes it as N real parallel
    //     overlapping passes and DROPS the attribute, so nothing downstream
    //     falls back to a width the machine does not have. Pass spacing reuses
    //     the codebase's banded-fill convention (text.js built-in-bold
    //     concentric fill: spacing = penWidth * (1 - inkOverlap), 15%).
    //
    //  2. A REAL PEN WIDTH — scene3d surface fills (`kind: 'sceneFill'`), and
    //     any path the engine tags with `meta.penTier`. The six three-pen tone
    //     laws (penInterleave, penStipple, penReserve, penCross, penPitchMatch,
    //     penFacing) snap every run's weight to an actual nib in the tray
    //     (surface-fill.js `penFinish`/`penSnap`), so the width is a statement
    //     about WHICH PEN draws this line, not a claim. Faking it with parallel
    //     passes of the fine pen is wrong twice over: it misrepresents the plot,
    //     and — this is the bug the user screenshotted — parallel offset copies
    //     of a curve near a sphere's limb land OUTSIDE the silhouette, so the
    //     expanded group grows thick blobby bands with stepped ends that were
    //     never on canvas. So expand PRESERVES `meta.weightScale` on these and
    //     emits exactly one child per path: the expanded group is then the same
    //     geometry the canvas drew, by construction.
    //
    // The variable-width fill laws are moving to real ribbon outline + pen-width
    // fill geometry, after which every `sceneFill` path they emit carries
    // weightScale 1 and rule 2 is a plain pass-through. Rule 2 is written so it
    // is already correct today (preserve, don't fake) and stays correct then.
    const expandWeightToPasses = makeWeightExpander(layer, SETTINGS);
    const sourcePaths = [];
    rawSourcePaths.forEach((path) => {
      expandWeightToPasses(path).forEach((p) => sourcePaths.push(p));
    });
    if (!sourcePaths.length) return;

    const groupId = layer.id;
    const baseName = layer.name;
    const pad = String(sourcePaths.length).length;
    const pathMeta = sourcePaths.map((path, index) => {
      let minX = Infinity;
      let minY = Infinity;
      const metaGroup = path?.meta?.group;
      const metaLabel = path?.meta?.label;
      if (path && path.meta && path.meta.kind === 'circle') {
        const cx = path.meta.cx ?? path.meta.x ?? 0;
        const cy = path.meta.cy ?? path.meta.y ?? 0;
        const rx = path.meta.rx ?? path.meta.r ?? 0;
        const ry = path.meta.ry ?? path.meta.r ?? 0;
        minX = cx - rx;
        minY = cy - ry;
      } else if (Array.isArray(path)) {
        path.forEach((pt) => {
          if (!pt) return;
          minX = Math.min(minX, pt.x);
          minY = Math.min(minY, pt.y);
        });
      }
      if (!Number.isFinite(minX)) minX = 0;
      if (!Number.isFinite(minY)) minY = 0;
      return { path, index, minX, minY, group: metaGroup, label: metaLabel };
    });

    pathMeta.sort((a, b) => {
      if (a.minY !== b.minY) return a.minY - b.minY;
      if (a.minX !== b.minX) return a.minX - b.minX;
      return a.index - b.index;
    });

    const groupNodes = new Map();
    const children = pathMeta.map((entry, index) => {
      const newId = window.Vectura.generateId();
      const child = new Layer(newId, 'shape', `${baseName} - Line ${String(index + 1).padStart(pad, '0')}`);
      child.parentId = groupId;
      child.params.seed = 0;
      child.params.posX = 0;
      child.params.posY = 0;
      child.params.scaleX = 1;
      child.params.scaleY = 1;
      child.params.rotation = 0;
      child.params.curves = Boolean(layer.params.curves);
      child.params.smoothing = 0;
      child.params.simplify = 0;
      child.sourcePaths = [clonePath(entry.path)];
      child.penId = layer.penId;
      child.color = layer.color;
      child.strokeWidth = layer.strokeWidth;
      // A per-path cap override (`meta.strokeCap` — butt-ended ribbon outline
      // and fill passes) has to become the CHILD's own cap, or the expanded
      // layer advertises a round cap it is not drawn with. Renderer/export keep
      // honoring the meta either way; this just makes the child self-describing.
      child.lineCap = G.Vectura?.Renderer?.resolvePathLineCap
        ? G.Vectura.Renderer.resolvePathLineCap(entry.path, layer.lineCap)
        : layer.lineCap;
      child.visible = layer.visible;
      if (entry.group) {
        let groupNode = groupNodes.get(entry.group);
        if (!groupNode) {
          const gId = window.Vectura.generateId();
          groupNode = new Layer(gId, 'group', entry.group);
          groupNode.isGroup = true;
          groupNode.groupType = 'group';
          groupNode.groupCollapsed = false;
          groupNode.visible = layer.visible;
          groupNode.parentId = layer.id;
          groupNode.penId = layer.penId;
          groupNode.color = layer.color;
          groupNode.strokeWidth = layer.strokeWidth;
          groupNode.lineCap = layer.lineCap;
          groupNodes.set(entry.group, groupNode);
        }
        child.parentId = groupNode.id;
        if (entry.label) child.name = entry.label;
      } else if (entry.label) {
        child.name = entry.label;
      }
      return child;
    });

    layer.isGroup = true;
    layer.groupType = layer.type;
    layer.groupParams = clone(layer.params);
    layer.groupCollapsed = false;
    layer.type = 'group';
    // Was a scene-tree child (isSceneChild branch above) — it no longer matches
    // any type _composeSceneGroup collects, so drop the stale flag rather than
    // leave a dead marker behind.
    if (layer._sceneConsumed) delete layer._sceneConsumed;
    layer.paths = [];
    layer.sourcePaths = null;
    layer.paramStates = {};
    // Groups are skipped by computeAllDisplayGeometry(), so cached geometry from
    // the pre-expansion type would otherwise be returned forever by getRenderablePaths().
    layer.effectivePaths = [];
    layer.displayPaths = [];
    layer.optimizedPaths = null;
    layer.effectiveStats = null;
    layer.displayStats = null;

    const idx = this.app.engine.layers.findIndex((l) => l.id === groupId);
    const orderedItems = [];
    const seenGroups = new Set();
    pathMeta.forEach((entry, idxInner) => {
      const child = children[idxInner];
      if (entry.group) {
        const groupNode = groupNodes.get(entry.group);
        if (groupNode && !seenGroups.has(groupNode.id)) {
          orderedItems.push(groupNode);
          seenGroups.add(groupNode.id);
        }
      }
      orderedItems.push(child);
    });
    const insertChildren = orderedItems.reverse();
    if (idx >= 0) {
      this.app.engine.layers.splice(idx + 1, 0, ...insertChildren);
    } else {
      this.app.engine.layers.push(...insertChildren);
    }

    if (fxFrame) layer.fxFrame = fxFrame;
    // Generate every child without the per-call display pass, then run that pass once. Each
    // generate() otherwise ends in computeAllDisplayGeometry() over ALL layers, so expanding an
    // N-path layer cost O(N^2) (a default 1143-path flowfield took ~40 s).
    children.forEach((child) => this.app.engine.generate(child.id, { skipDisplay: true }));
    if (children.length) this.app.engine.computeAllDisplayGeometry();
    if (fxFrame) {
      let u = null;
      children.forEach((c) => {
        const b = c._fxBase && c._fxBase.docBBox;
        if (!b) return;
        u = u ? { minX: Math.min(u.minX, b.minX), minY: Math.min(u.minY, b.minY), maxX: Math.max(u.maxX, b.maxX), maxY: Math.max(u.maxY, b.maxY) } : { ...b };
      });
      if (u) fxFrame.refCenter = { x: (u.minX + u.maxX) / 2, y: (u.minY + u.maxY) / 2 };
      else delete layer.fxFrame;
    }
    if (selectChildren) {
      this.app.engine.activeLayerId = layer.id;
      if (this.app.renderer) this.app.renderer.setSelection([layer.id], layer.id);
    }
    if (!suppressRender) {
      this.renderLayers();
      this.buildControls();
      this.updateFormula();
      this.app.render();
    }
    if (returnChildren) return children;
  }

  // Converts an algorithm/text/etc. layer IN PLACE into ONE `shape` layer holding every baked path in
  // `sourcePaths` (no per-path child layers, unlike expandLayer). Identity transform, so the world
  // geometry is the pre-expand display geometry. Live effects are baked into the geometry (the result
  // carries no effect stack). Returns the layer, or null when nothing was done.
  function expandLayerToLines(layer, options = {}) {
    const { Layer, SETTINGS } = requireDeps('expandLayerToLines');
    const { skipHistory = false, suppressRender = false, skipDisplay = false } = options || {};
    // A plain shape layer is already lines. A shape layer with LIVE effects is not: its display
    // geometry is the effect stack's output, so it bakes like an algorithm layer (effects folded in, stack cleared).
    const shapeHasLiveEffects = layer && layer.type === 'shape' && layer.effectsEnabled !== false
      && Array.isArray(layer.effects) && layer.effects.some((fx) => fx && fx.enabled !== false);
    if (!layer || layer.isGroup || (layer.type === 'shape' && !shapeHasLiveEffects) || !Layer) return null;
    const engine = this.app.engine;
    const locked = this.app.renderer?.isLayerLocked
      ? this.app.renderer.isLayerLocked(layer.id)
      : Boolean(this.layerLockedIds?.has(layer.id));
    if (locked) return null;
    const sceneChildPaths = engine.getSceneChildRenderPaths?.(layer.id);
    const isSceneChild = Array.isArray(sceneChildPaths);
    // Same freshness rule as expandLayer: never bake an empty or draft-quality cache.
    if (!isSceneChild) {
      if (!layer.paths || !layer.paths.length) engine.generate(layer.id);
      else if (layer._pathsFromDraft) engine.generate(layer.id, { fastPreview: false });
    }
    const raw = isSceneChild ? sceneChildPaths : layer.paths;
    if (!raw || !raw.length) return null;
    const expandWeightToPasses = makeWeightExpander(layer, SETTINGS);
    const baked = [];
    for (let i = 0; i < raw.length; i++) {
      const passes = expandWeightToPasses(raw[i]);
      for (let j = 0; j < passes.length; j++) {
        const path = passes[j];
        if (!Array.isArray(path)) { baked.push(path); continue; }
        const next = new Array(path.length);
        for (let k = 0; k < path.length; k++) next[k] = path[k] ? { ...path[k] } : path[k];
        if (path.meta) next.meta = JSON.parse(JSON.stringify(path.meta));
        baked.push(next);
      }
    }
    if (!baked.length) return null;
    if (!skipHistory && this.app.pushHistory) this.app.pushHistory();

    const curves = Boolean(layer.params && layer.params.curves);
    const shapeDefaults = new Layer(layer.id, 'shape', layer.name);
    layer.type = 'shape';
    layer.params = shapeDefaults.params;
    Object.assign(layer.params, { seed: 0, posX: 0, posY: 0, scaleX: 1, scaleY: 1, rotation: 0, curves, smoothing: 0, simplify: 0 });
    layer.paramStates = {};
    layer.effects = [];
    delete layer.fxFrame;
    delete layer._fxCache;
    if (layer._sceneConsumed) delete layer._sceneConsumed;
    layer.sourcePaths = baked;
    layer.paths = [];
    layer.effectivePaths = [];
    layer.displayPaths = [];
    layer.optimizedPaths = null;
    layer.effectiveStats = null;
    layer.displayStats = null;
    engine.generate(layer.id, skipDisplay ? { skipDisplay: true } : {});
    if (!suppressRender) {
      this.renderLayers?.();
      this.buildControls?.();
      this.updateFormula?.();
      this.app.render?.();
    }
    return layer;
  }


  function getGroupDescendants(groupId) {
    const out = [];
    const walk = (id) => {
      this.app.engine.layers.forEach((layer) => {
        if (layer.parentId !== id) return;
        if (layer.isGroup) {
          walk(layer.id);
        } else {
          out.push(layer);
        }
      });
    };
    walk(groupId);
    return out;
  }

  // Wrapper around renderLayers that also re-attaches the layer right-click
  // context menu after each render. Was previously inlined as the legacy
  // `class UI` `renderLayers` method (which wrapped LayersPanel.renderLayers).
  // Now installed on UI.prototype as `renderLayers` so legacy is methodless.
  // TUX-034a: one delegated TouchHold on #layer-list. A hold on a card body opens the
  // layer menu beside the finger. Idempotent per list element; survives every renderLayers().
  const _lvlBindTouchHold = (ui) => {
    const TH = G.Vectura?.UI?.TouchHold;
    const list = document.getElementById('layer-list');
    if (!TH || !list || list._vecturaTouchHold) return;
    list._vecturaTouchHold = TH.bind(list, {
      selector: '[data-layer-id]',
      pointerTypes: ['touch', 'pen'],
      // Grip drags, row buttons and the rename field keep their own touch behaviour.
      resolve: (t, e) => {
        if (e && e.target && e.target.closest && e.target.closest('.lvl-grip, .lvl-more, .lvl-ib, button, input, textarea, [contenteditable]')) return null;
        const id = t.getAttribute('data-layer-id');
        return id ? { key: id, anchorEl: t } : null;
      },
      onFire: ({ x, y, key }) => {
        const layer = ui.app?.engine?.getLayerById?.(key);
        if (layer) G.Vectura?.UI?.Menus?.LayerContext?.openForLayer?.(ui, layer, x, y, { source: 'touch' });
      },
    });
  };

  // Roving tabindex (P2-2): layer rows are focusable so Shift+F10 / the Menu key open the row's own menu.
  // One row (the active one, else the first) is tabindex 0, the rest -1. A row click re-renders the list,
  // so focus that was on the list or on a row is put back on the (new) active row.
  const _lvlRovingFocus = (ui, wasRow) => {
    const list = document.getElementById('layer-list');
    if (!list) return;
    const rows = [...list.querySelectorAll('.lvl-card[data-lvl-id], .lvl-grp-hdr[data-lvl-id]')];
    if (!rows.length) return;
    const activeId = ui.app?.engine?.activeLayerId;
    const rove = (wasRow && rows.find((r) => r.dataset.lvlId === wasRow)) || rows.find((r) => r.dataset.lvlId === activeId) || rows[0];
    rows.forEach((r) => r.setAttribute('tabindex', r === rove ? '0' : '-1'));
    return rove;
  };

  function renderLayersWithContextMenu() {
    const list0 = document.getElementById('layer-list');
    const ae = document.activeElement;
    const rowEl = list0 && ae && ae.closest ? ae.closest('.lvl-card[data-lvl-id], .lvl-grp-hdr[data-lvl-id]') : null;
    const refocus = !!(list0 && ae && (ae === list0 || (rowEl && ae === rowEl)));
    const result = renderLayers.call(this);
    try {
      const rove = _lvlRovingFocus(this, null);
      if (refocus && rove && document.activeElement !== rove) {
        const sel = this.app?.renderer?.selectedLayerIds;
        const target = (rowEl && sel && sel.has(rowEl.dataset.lvlId)
          && [...document.querySelectorAll('#layer-list [data-lvl-id]')].find((r) => r.dataset.lvlId === rowEl.dataset.lvlId)) || rove;
        target.focus({ preventScroll: true });
      }
    } catch (_) { /* non-fatal */ }
    try { _lvlBindTouchHold(this); } catch (_) { /* non-fatal */ }
    try {
      if (G.Vectura?.UI?.Menus?.LayerContext?.attach) {
        G.Vectura.UI.Menus.LayerContext.attach(this);
      }
    } catch (_) { /* missing menu module is non-fatal */ }
    return result;
  }

  UI.LayersPanel = {
    /**
     * Inject closure-captured legacy ui.js IIFE locals.
     * Idempotent. Called once from the legacy ui.js IIFE.
     * @param {object} deps - { SETTINGS, escapeHtml, Layer, clone, getEl }
     */
    bind(deps) {
      DEPS = deps;
    },
    renderLayers,
    assignLayersToRoot,
    groupSelection,
    ungroupSelection,
    createManualLayerFromPath,
    bindLayerListListeners,
    // ── Unit 1.9c: layer-state methods ────────────────────────────────
    recenterLayerIfNeeded,
    isDuplicateLayerName,
    getLayerById,
    isModifierLayer: isModifierLayerMethod,
    getModifierState,
    assignLayersToParent,
    unlockMirrorChildrenOnDelete,
    notifyUndoable,
    shouldLeaveParentScope,
    isDescendant,
    sceneNestContainerFor,
    normalizeGroupOrder,
    moveSelectedLayers,
    arrangeSelection,
    duplicateLayers,
    getLayerChildren,
    getLayerDescendants,
    canLayerAcceptChildren,
    getUniqueLayerName,
    expandLayer,
    expandLayerToLines,
    getGroupDescendants,
    installOn(proto) {
      proto.assignLayersToRoot = function(...args) { return assignLayersToRoot.apply(this, args); };
      proto.groupSelection = function(...args) { return groupSelection.apply(this, args); };
      proto.ungroupSelection = function(...args) { return ungroupSelection.apply(this, args); };
      proto._lvlExpandFill = function(...args) { return _lvlExpandFill.apply(this, args); };
      proto._lvlExplodeFill = function(...args) { return _lvlExplodeFill.apply(this, args); };
      proto._lvlGroupSel = function(...args) { return _lvlGroupSel.apply(this, args); };
      proto._lvlUngroupSel = function(...args) { return _lvlUngroupSel.apply(this, args); };
      proto._lvlDelSel = function(...args) { return _lvlDelSel.apply(this, args); };
      proto._lvlDupSel = function(...args) { return _lvlDupSel.apply(this, args); };
      proto._lvlExpandSel = function(...args) { return _lvlExpandSel.apply(this, args); };
      proto._lvlToggleVisibilitySel = function(...args) { return _lvlToggleVisibilitySel.apply(this, args); };
      proto._lvlToggleLockSel = function(...args) { return _lvlToggleLockSel.apply(this, args); };
      proto._lvlMaskSelGroup = function(...args) { return _lvlMaskSelGroup.apply(this, args); };
      proto.createManualLayerFromPath = function(payload) { return createManualLayerFromPath.call(this, payload); };
      proto.bindLayerListListeners = function() { return bindLayerListListeners.call(this); };
      // ── Unit 1.9c installers ────────────────────────────────────────
      // `renderLayers` wraps the panel's own renderLayers with the
      // layer-context-menu reattach — replaces the legacy class wrapper.
      proto.renderLayers = function() { return renderLayersWithContextMenu.call(this); };
      proto.recenterLayerIfNeeded = function(layer) { return recenterLayerIfNeeded.call(this, layer); };
      proto.isDuplicateLayerName = function(name, excludeId) { return isDuplicateLayerName.call(this, name, excludeId); };
      proto.getLayerById = function(id) { return getLayerById.call(this, id); };
      proto.isModifierLayer = function(layer) { return isModifierLayerMethod.call(this, layer); };
      proto.getModifierState = function(layer) { return getModifierState.call(this, layer); };
      proto.assignLayersToParent = function(...args) { return assignLayersToParent.apply(this, args); };
      proto.unlockMirrorChildrenOnDelete = function(layerId) { return unlockMirrorChildrenOnDelete.call(this, layerId); };
      proto.notifyUndoable = function(label, token) { return notifyUndoable.call(this, label, token); };
      proto.shouldLeaveParentScope = function(...args) { return shouldLeaveParentScope.apply(this, args); };
      proto.isDescendant = function(targetId, ancestorId) { return isDescendant.call(this, targetId, ancestorId); };
      proto.sceneNestContainerFor = function(tgt) { return sceneNestContainerFor.call(this, tgt); };
      proto.sceneGroupOf = function(l) { return sceneGroupOf.call(this, l); };
      proto.sceneDropRefusal = function(src, pid) { return sceneDropRefusal.call(this, src, pid); };
      proto.regenScenesFor = function(l, x) { return regenScenesFor.call(this, l, x); };
      proto.selected3dObjectIds = function() { return selected3dObjectIds.call(this); };
      proto.currentScene3d = function() { return currentScene3d.call(this); };
      proto.syncInsertMenu3d = function() { return syncInsertMenu3d.call(this); };
      proto.normalizeGroupOrder = function() { return normalizeGroupOrder.call(this); };
      proto.moveSelectedLayers = function(direction) { return moveSelectedLayers.call(this, direction); };
      proto.arrangeSelection = function(where) { return arrangeSelection.call(this, where); };
      proto.duplicateLayers = function(targetLayers, options) { return duplicateLayers.call(this, targetLayers, options); };
      proto.getLayerChildren = function(layerId) { return getLayerChildren.call(this, layerId); };
      proto.getLayerDescendants = function(layerId) { return getLayerDescendants.call(this, layerId); };
      proto.canLayerAcceptChildren = function(layer) { return canLayerAcceptChildren.call(this, layer); };
      proto.getUniqueLayerName = function(base, excludeId) { return getUniqueLayerName.call(this, base, excludeId); };
      proto.expandLayer = function(layer, options) { return expandLayer.call(this, layer, options); };
      proto.expandLayerToLines = function(layer, options) { return expandLayerToLines.call(this, layer, options); };
      proto.getGroupDescendants = function(groupId) { return getGroupDescendants.call(this, groupId); };
    },
  };
})();
