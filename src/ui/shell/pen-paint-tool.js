/**
 * Vectura Studio - Pen Paint brush tool.
 *
 * Drag a round brush over the art. Every line under the brush, in visible and unlocked layers, splits at the
 * brush edge, and the painted pieces take the brush pen (per-path `meta.penId`, which the renderer and the SVG
 * export already honour). The split itself lives in src/core/pen-paint.js; this file is the gesture layer.
 *
 *   B                 activate the tool
 *   drag              paint (preview on a private overlay canvas; one commit on release; one undo step)
 *   [ / ]             brush size x0.8 / x1.25 (screen pixels, so it feels the same at any zoom)
 *   Alt-click         eyedropper: take the brush pen from the line under the pointer
 *   Esc               cancel the stroke in progress
 *   1-9               pick pen N while the tool is active
 *   hold W            radial pen menu in ANY tool (release over a slice to pick it)
 *   right-press       radial pen menu with the tool active (release to pick)
 *   touch long-press  radial pen menu (500 ms, no movement)
 *
 * Painting over a generated (algorithm, text, ...) layer asks once whether to expand it into plain lines.
 *
 * Public API (window.Vectura.UI.PenPaintTool): isActive(), apply({samples, radius, penId}) -> Promise,
 * getPenId(), setPenId(id), getBrushSize(), setBrushSize(px), getAutoExpand(), setAutoExpand(bool),
 * openRadial(x, y, source), closeRadial(), start().
 */
(() => {
  const G = (typeof window !== 'undefined' ? window : globalThis);
  const Vectura = G.Vectura = G.Vectura || {};
  const UI = Vectura.UI = Vectura.UI || {};

  const FALLBACK = {
    toolId: 'pen-paint', brush: { size: 24, min: 2, max: 400, step: 1.25 }, overlayAlpha: 0.35,
    longPressMs: 500, longPressSlopPx: 6, autoExpand: false, strings: {},
  };
  const cfg = () => Vectura.PEN_PAINT || FALLBACK;
  const S = () => cfg().strings || {};
  const TOOL = () => cfg().toolId || 'pen-paint';
  const app = () => G.app || null;
  const renderer = () => (app() && app().renderer) || null;
  const pens = () => (Vectura.SETTINGS && Array.isArray(Vectura.SETTINGS.pens)) ? Vectura.SETTINGS.pens : [];

  const st = {
    started: false,
    brushSize: null,
    penId: null,
    autoExpand: null,
    drag: null,
    preview: null,
    hover: null,
    lastClient: null,
    overlay: null,
    strip: null,
    raf: 0,
    radial: null,
    longPress: null,
    busy: false,
    touchIds: new Set(), // touch pointers this tool registered with the renderer's touch arbiter
  };

  const toast = (message, variant = 'info', duration = 2200) => {
    const T = UI.overlays && UI.overlays.Toast;
    if (T && typeof T.show === 'function') {
      try { T.show({ message, variant, duration }); } catch (_) { /* noop */ }
    }
  };

  const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
  const isInputTarget = (t) => !!(t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable));
  const modalOpen = () => {
    const a = app();
    try {
      if (a && a.ui && typeof a.ui.isModalOverlayOpen === 'function') return Boolean(a.ui.isModalOverlayOpen());
    } catch (_) { /* noop */ }
    return Boolean(UI.overlays && UI.overlays.Modal && UI.overlays.Modal.anyOpen && UI.overlays.Modal.anyOpen());
  };
  const textEditing = () => {
    const te = app() && app().textEdit;
    return !!(te && typeof te.isActive === 'function' && te.isActive());
  };
  const isActive = () => { const r = renderer(); return Boolean(r && r.activeTool === TOOL()); };

  // ---- state: size, pen, auto-expand ----
  const getBrushSize = () => {
    if (st.brushSize == null) st.brushSize = cfg().brush.size;
    return st.brushSize;
  };
  const setBrushSize = (px) => {
    const b = cfg().brush;
    st.brushSize = clamp(Number(px) || b.size, b.min, b.max);
    syncStrip();
    schedule();
    return st.brushSize;
  };
  const getAutoExpand = () => (st.autoExpand == null ? Boolean(cfg().autoExpand) : st.autoExpand);
  const setAutoExpand = (v) => { st.autoExpand = Boolean(v); syncStrip(); return st.autoExpand; };

  const penById = (id) => pens().find((p) => p && p.id === id) || null;
  const getPenId = () => {
    if (st.penId && penById(st.penId)) return st.penId;
    const a = app();
    const layer = a && a.engine && a.engine.getActiveLayer ? a.engine.getActiveLayer() : null;
    const fromLayer = layer && !layer.isGroup && layer.penId && penById(layer.penId) ? layer.penId : null;
    const first = pens()[0];
    st.penId = fromLayer || (first ? first.id : null);
    return st.penId;
  };
  const setPenId = (id) => {
    if (!penById(id)) return false;
    st.penId = id;
    syncStrip();
    schedule();
    return true;
  };
  const penSet = () => new Set(pens().map((p) => p && p.id));
  const resolvePenFor = (layer, set) => {
    const resolve = Vectura.PenValidate.resolveEffectivePenId;
    return (path) => resolve(path && path.meta, layer.penId, set);
  };

  // ---- geometry helpers ----
  const eventWorld = (e) => {
    const r = renderer();
    const rect = r.canvas.getBoundingClientRect();
    return r.screenToWorld(e.clientX - rect.left, e.clientY - rect.top);
  };

  const effectivelyVisible = (layer, engine) => {
    let l = layer;
    let guard = 0;
    while (l && guard++ < 64) {
      if (l.visible === false) return false;
      l = l.parentId && engine.getLayerById ? engine.getLayerById(l.parentId) : null;
    }
    return true;
  };

  // ---- overlay (stroke preview + brush cursor) ----
  const ensureOverlay = () => {
    const host = G.document.getElementById('viewport-container');
    if (!host) return null;
    if (st.overlay && st.overlay.isConnected) return st.overlay;
    const c = G.document.createElement('canvas');
    c.className = 'pen-paint-overlay';
    c.setAttribute('aria-hidden', 'true');
    host.appendChild(c);
    st.overlay = c;
    return c;
  };

  const schedule = () => {
    if (st.raf) return;
    const raf = G.requestAnimationFrame ? G.requestAnimationFrame.bind(G) : (fn) => G.setTimeout(fn, 16);
    st.raf = raf(() => { st.raf = 0; paintOverlay(); });
  };

  function paintOverlay() {
    const r = renderer();
    const c = (isActive() || st.preview || st.drag) ? ensureOverlay() : st.overlay;
    if (!c || !r) return;
    const rect = r.canvas.getBoundingClientRect();
    const hostRect = c.parentElement.getBoundingClientRect();
    const dpr = G.devicePixelRatio || 1;
    c.style.left = `${rect.left - hostRect.left}px`;
    c.style.top = `${rect.top - hostRect.top}px`;
    c.style.width = `${rect.width}px`;
    c.style.height = `${rect.height}px`;
    const w = Math.round(rect.width * dpr);
    const h = Math.round(rect.height * dpr);
    if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
    let ctx = null;
    try { ctx = c.getContext('2d'); } catch (_) { ctx = null; }
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, rect.width, rect.height);
    if (!isActive() && !st.preview) return;
    const size = getBrushSize();
    const pen = penById(getPenId());
    const color = (pen && pen.color) || '#6aa9ff';
    const stroke = st.drag || st.preview;
    if (stroke && stroke.samples.length) {
      const pts = stroke.samples.map((p) => r.worldToScreen(p.x, p.y));
      ctx.save();
      ctx.globalAlpha = cfg().overlayAlpha;
      ctx.strokeStyle = color;
      ctx.fillStyle = color;
      ctx.lineWidth = size;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      if (pts.length === 1) {
        ctx.beginPath();
        ctx.arc(pts[0].x, pts[0].y, size / 2, 0, Math.PI * 2);
        ctx.fill();
      } else {
        ctx.beginPath();
        pts.forEach((q, i) => { if (i) ctx.lineTo(q.x, q.y); else ctx.moveTo(q.x, q.y); });
        ctx.stroke();
      }
      ctx.restore();
    }
    if (st.hover && !st.radial && !st.drag && isActive()) {
      const x = st.hover.x - rect.left;
      const y = st.hover.y - rect.top;
      ctx.lineWidth = 3;
      ctx.strokeStyle = 'rgba(0,0,0,0.45)';
      ctx.beginPath(); ctx.arc(x, y, size / 2, 0, Math.PI * 2); ctx.stroke();
      ctx.lineWidth = 1.25;
      ctx.strokeStyle = 'rgba(255,255,255,0.95)';
      ctx.beginPath(); ctx.arc(x, y, size / 2, 0, Math.PI * 2); ctx.stroke();
      ctx.fillStyle = color;
      ctx.beginPath(); ctx.arc(x, y, 2, 0, Math.PI * 2); ctx.fill();
    }
  }

  // ---- commit: the paint pipeline ----
  const confirmExpand = (layers) => new Promise((resolve) => {
    const D = UI.overlays && UI.overlays.Dialog;
    if (typeof D !== 'function') { resolve(false); return; }
    const names = layers.slice(0, 5).map((l) => l.name || l.id);
    const extra = Math.max(0, layers.length - names.length);
    let settled = false;
    const settle = (v) => { if (!settled) { settled = true; resolve(v); } };
    const dlg = D(G.document.body, {
      title: S().expandTitle,
      message: S().expandMessage(names, extra),
      confirmLabel: S().expandConfirm,
      cancelLabel: S().expandCancel,
      onConfirm: () => settle(true),
      onCancel: () => settle(false),
    });
    dlg.open();
  });

  const apply = async ({ samples, radius, penId } = {}) => {
    const t0 = (G.performance || Date).now();
    const result = { changedLayerIds: [], expandedLayerIds: [], skippedLayerIds: [], stats: { tested: 0, skipped: 0, retagged: 0, split: 0, pieces: 0, ms: 0 } };
    const a = app();
    const r = renderer();
    const PP = Vectura.PenPaint;
    if (!a || !r || !PP || !Array.isArray(samples) || !samples.length || !(radius > 0)) return result;
    const pid = penId || getPenId();
    if (!pid) return result;
    const engine = a.engine;
    const region = PP.buildBrushRegion(samples, radius);
    if (!region || region.empty) return result;
    const set = penSet();

    // Candidates.
    // A layer whose display geometry is more than the affine transform of its source (live effects) cannot be
    // painted through worldToSourcePoint: it joins the expand prompt. Children of a mirror/modifier parent (or of a
    // group with live effects) are skipped. Masked layers keep painting: the mask clips the display only, so the
    // brush still maps through the layer transform onto the right source lines.
    const liveFx = (l) => l.effectsEnabled !== false && Array.isArray(l.effects) && l.effects.some((e) => e && e.enabled !== false);
    const underModifier = (l) => (engine.getAncestorModifiers ? engine.getAncestorModifiers(l).length > 0 : false)
      || (engine._hasActiveGroupEffect ? engine._hasActiveGroupEffect(l) : false);
    const curvesOf = (l) => Boolean(l.params && l.params.curves);
    const shapeLayers = [];
    const algoHits = [];
    let mirroredSkipped = 0;
    (engine.layers || []).forEach((layer) => {
      if (!layer || layer.isGroup) return;
      if (!effectivelyVisible(layer, engine)) return;
      if (r.isLayerLocked && r.isLayerLocked(layer.id)) return;
      const world = layer.paths;
      if (underModifier(layer)) {
        if (Array.isArray(world) && world.length
          && PP.wouldPaint(world, region, pid, { resolvePen: resolvePenFor(layer, set), useCurves: curvesOf(layer) })) mirroredSkipped++;
        return;
      }
      if (layer.type === 'shape' && !liveFx(layer)) { shapeLayers.push(layer); return; }
      if (!Array.isArray(world) || !world.length) return;
      if (PP.wouldPaint(world, region, pid, { resolvePen: resolvePenFor(layer, set), useCurves: curvesOf(layer) })) algoHits.push(layer);
    });

    let expandList = [];
    if (algoHits.length) {
      const yes = getAutoExpand() ? true : await confirmExpand(algoHits);
      if (yes) expandList = algoHits;
      else algoHits.forEach((l) => result.skippedLayerIds.push(l.id));
    }

    let pushed = false;
    const ensureHistory = () => { if (!pushed) { pushed = true; if (a.pushHistory) a.pushHistory(); } };

    expandList.forEach((layer) => {
      ensureHistory();
      const out = a.ui && a.ui.expandLayerToLines
        ? a.ui.expandLayerToLines(layer, { skipHistory: true, suppressRender: true, skipDisplay: true })
        : null;
      if (out) { result.expandedLayerIds.push(layer.id); shapeLayers.push(layer); } else result.skippedLayerIds.push(layer.id);
    });

    shapeLayers.forEach((layer) => {
      const src = layer.sourcePaths;
      if (!Array.isArray(src) || !src.length) return;
      const local = PP.transformRegion(region, (p) => r.worldToSourcePoint(layer, p));
      const resolvePen = resolvePenFor(layer, set);
      const res = PP.paintPaths(src, local, pid, { resolvePen, useCurves: curvesOf(layer) });
      ['tested', 'skipped', 'retagged', 'split', 'pieces'].forEach((k) => { result.stats[k] += (res.stats && res.stats[k]) || 0; });
      if (!res.changed) return;
      ensureHistory();
      layer.sourcePaths = PP.coalesce(res.paths, { resolvePen });
      engine.generate(layer.id, { skipDisplay: true });
      result.changedLayerIds.push(layer.id);
    });

    let nothingPainted = false;
    if (pushed && !result.changedLayerIds.length && a.cancelLastHistory) {
      a.cancelLastHistory();
      // The cancel also reverts any expansion, so do not report one.
      if (result.expandedLayerIds.length) { result.skippedLayerIds.push(...result.expandedLayerIds); result.expandedLayerIds = []; nothingPainted = true; }
    } else if (pushed) {
      // ONE display pass for every changed/expanded layer.
      engine.computeAllDisplayGeometry();
    }
    if (pushed) {
      if (a.ui && a.ui.renderLayers) a.ui.renderLayers();
      if (a.render) a.render();
    }
    if (result.expandedLayerIds.length) toast(S().expanded(result.expandedLayerIds.length), 'info');
    else if (nothingPainted) toast(S().nothing, 'info', 1600);
    if (mirroredSkipped) toast(S().skippedMirrored(mirroredSkipped), 'info');
    result.stats.ms = (G.performance || Date).now() - t0;
    return result;
  };

  // ---- radial pen menu ----
  const closeRadial = () => {
    const cur = st.radial;
    st.radial = null;
    if (cur && cur.handle && cur.handle.isOpen()) cur.handle.close();
  };

  const openMore = (x, y) => {
    if (typeof UI.openPenPicker !== 'function') return;
    // The picker applies the pen to "target layers". A throwaway probe layer keeps real layers untouched;
    // onApply reports which pen was chosen.
    const probe = { id: '__pen-paint-probe__', penId: null, color: '#000000', strokeWidth: 0.3 };
    const stub = {
      engine: { layers: [probe], getActiveLayer: () => probe, activeLayerId: probe.id },
      renderer: null, ui: null, history: [], pushHistory() {}, render() {},
    };
    try {
      UI.openPenPicker({
        anchorRect: { left: x, top: y, width: 1, height: 1 },
        targetLayerIds: [probe.id],
        app: stub,
        onApply: (pen) => { if (pen && pen.id) setPenId(pen.id); },
      });
    } catch (_) { /* noop */ }
  };

  const openRadial = (clientX, clientY, source, pointerId = null) => {
    const RM = UI.overlays && UI.overlays.RadialMenu;
    if (!RM || typeof RM.open !== 'function') return null;
    closeRadial();
    const items = pens().map((p) => ({ id: p.id, label: p.name || p.id, color: p.color, width: p.width }));
    if (!items.length) return null;
    const entry = { handle: null, source, pointerId };
    const handle = RM.open({
      x: clientX,
      y: clientY,
      items,
      activeId: getPenId(),
      centerLabel: (items.find((it) => it.id === getPenId()) || {}).label || S().centerLabel,
      onSelect: (id) => {
        if (st.radial === entry) st.radial = null;
        if (id === RM.MORE_ID) openMore(clientX, clientY); else setPenId(id);
      },
      onCancel: () => { if (st.radial === entry) st.radial = null; },
    });
    entry.handle = handle;
    st.radial = entry;
    schedule();
    return handle;
  };

  // ---- pointer flow ----
  const releaseCapture = (id) => {
    const r = renderer();
    if (!r || id === undefined || id === null) return;
    try { r.canvas.releasePointerCapture(id); } catch (_) { /* noop */ }
  };

  // The tool owns touch pointers it registered with the arbiter and swallowed. It must release them itself
  // when it swallows the lift; when the event goes on to the renderer, the renderer releases them.
  const releaseTouch = (e) => {
    const r = renderer();
    if (!r || !r.touchArbiter || !st.touchIds.delete(e.pointerId)) return;
    r.removeTouchPointer(e);
  };

  const cancelStroke = () => {
    if (st.drag) releaseCapture(st.drag.id);
    st.drag = null;
    st.preview = null;
    if (st.longPress) { G.clearTimeout(st.longPress.timer); st.longPress = null; }
    schedule();
  };

  const addSamples = (e, d) => {
    const r = renderer();
    const list = typeof e.getCoalescedEvents === 'function' ? e.getCoalescedEvents() : null;
    const evs = list && list.length ? list : [e];
    const minStep = 0.35 / (r.scale || 1);
    evs.forEach((ev) => {
      if (ev.clientX === undefined) return;
      const w = eventWorld(ev);
      const last = d.samples[d.samples.length - 1];
      if (last && Math.hypot(w.x - last.x, w.y - last.y) < minStep) return;
      d.samples.push(w);
    });
  };

  const eyedrop = (world) => {
    const r = renderer();
    const hit = r && r.findPathHitAtPoint ? r.findPathHitAtPoint(world) : null;
    if (!hit || !hit.layer) return false;
    const id = Vectura.PenValidate.resolveEffectivePenId(hit.path && hit.path.meta, hit.layer.penId, penSet());
    return setPenId(id);
  };

  const onDown = (e) => {
    if (!isActive() || st.busy) return;
    const r = renderer();
    if (!e.target || e.target !== r.canvas) return;
    const isTouch = e.pointerType === 'touch' && r.touchArbiter;
    if (isTouch) {
      if (r.touchArbiter.touchPolicy(e).ignore) return; // palm during a pencil stroke: the renderer ignores it too
      if (st.drag && e.pointerId !== st.drag.id) {
        // Second finger: end the stroke and hand ownership of the first finger to the renderer, which has
        // been told about it, so this pointerdown starts a pinch/pan and the stroke is dropped unpainted.
        st.touchIds.delete(st.drag.id);
        cancelStroke();
        return;
      }
      if (r.touchArbiter.pointers.size > 0) return; // another finger or a held gesture latch: renderer decides
    } else if (st.drag && e.pointerId !== st.drag.id) { cancelStroke(); return; }
    const mods = r.getModifierState ? r.getModifierState(e) : {};
    if (mods.pan || r.activeTool === 'hand') return;
    const pointerId = e.pointerId === undefined ? 1 : e.pointerId;
    if (e.button === 2) {
      e.stopImmediatePropagation();
      e.preventDefault();
      openRadial(e.clientX, e.clientY, 'button', pointerId);
      return;
    }
    if (e.button > 0) return;
    e.stopImmediatePropagation();
    e.preventDefault();
    if (mods.alt) { eyedrop(eventWorld(e)); return; }
    if (isTouch) { r.touchArbiter.down(e); st.touchIds.add(e.pointerId); }
    st.drag = { id: pointerId, samples: [], sx: e.clientX, sy: e.clientY, pointerType: e.pointerType || 'mouse' };
    addSamples(e, st.drag);
    try { r.canvas.setPointerCapture(pointerId); } catch (_) { /* noop */ }
    if (st.drag.pointerType === 'touch') {
      const cx = e.clientX; const cy = e.clientY;
      st.longPress = {
        id: pointerId, x: cx, y: cy,
        timer: G.setTimeout(() => {
          st.longPress = null;
          if (!st.drag || st.drag.id !== pointerId) return;
          cancelStroke();
          openRadial(cx, cy, 'touch', pointerId);
        }, cfg().longPressMs),
      };
    }
    schedule();
  };

  const onMove = (e) => {
    if (e.clientX !== undefined) st.lastClient = { x: e.clientX, y: e.clientY };
    const r = renderer();
    if (!r) return;
    const pointerId = e.pointerId === undefined ? 1 : e.pointerId;
    const lp = st.longPress;
    if (lp && lp.id === pointerId && Math.hypot(e.clientX - lp.x, e.clientY - lp.y) > cfg().longPressSlopPx) {
      G.clearTimeout(lp.timer);
      st.longPress = null;
    }
    const d = st.drag;
    if (d && pointerId === d.id) {
      e.stopImmediatePropagation();
      if (st.touchIds.has(pointerId) && r.touchArbiter) r.touchArbiter.update(e);
      addSamples(e, d);
      schedule();
      return;
    }
    if (isActive()) {
      st.hover = e.target === r.canvas ? { x: e.clientX, y: e.clientY } : null;
      schedule();
    }
  };

  const onUp = (e) => {
    const pointerId = e.pointerId === undefined ? 1 : e.pointerId;
    const rad = st.radial;
    if (rad && rad.pointerId === pointerId && (rad.source === 'button' || rad.source === 'touch')) {
      e.stopImmediatePropagation();
      releaseTouch(e);
      if (rad.handle && rad.handle.isOpen()) rad.handle.commit();
      return;
    }
    if (st.longPress && st.longPress.id === pointerId) { G.clearTimeout(st.longPress.timer); st.longPress = null; }
    const d = st.drag;
    if (!d || pointerId !== d.id) { st.touchIds.delete(pointerId); return; }
    e.stopImmediatePropagation();
    releaseTouch(e);
    const r = renderer();
    st.drag = null;
    try { r.canvas.releasePointerCapture(pointerId); } catch (_) { /* noop */ }
    const penId = getPenId();
    const radius = getBrushSize() / 2 / (r.scale || 1);
    st.preview = { samples: d.samples };
    st.busy = true;
    apply({ samples: d.samples, radius, penId })
      .then((res) => {
        if (!res.changedLayerIds.length && d.samples.length > 1 && !res.skippedLayerIds.length) toast(S().nothing, 'info', 1600);
      })
      .catch((err) => { if (G.console) G.console.error('[pen-paint]', err); })
      .finally(() => { st.busy = false; st.preview = null; paintOverlay(); });
    paintOverlay();
  };

  const onCancelPointer = (e) => {
    // The renderer's own pointercancel handler releases the arbiter entry; the tool only forgets it.
    if (e && e.pointerId !== undefined) st.touchIds.delete(e.pointerId);
    if (st.drag) cancelStroke();
  };

  // ---- keyboard ----
  const keyBlocked = (e) => isInputTarget(e.target) || modalOpen() || textEditing()
    || Boolean(app() && app().startPage && app().startPage.isOpen && app().startPage.isOpen());

  const overCanvas = () => {
    const r = renderer();
    if (!r) return null;
    const rect = r.canvas.getBoundingClientRect();
    const p = st.lastClient;
    if (!p) return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
    if (p.x < rect.left || p.x > rect.right || p.y < rect.top || p.y > rect.bottom) return null;
    return p;
  };

  const onKeyDown = (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const key = (e.key || '').toLowerCase();
    if (key === (cfg().radialKey || 'w')) {
      if (e.repeat || e.shiftKey || keyBlocked(e) || st.radial) return;
      const p = overCanvas();
      if (!p) return;
      e.preventDefault();
      openRadial(p.x, p.y, 'key');
      return;
    }
    if (!isActive()) return;
    if (e.key === 'Escape' && st.drag) { e.preventDefault(); cancelStroke(); return; }
    if (keyBlocked(e) || st.radial) return;
    if (/^[1-9]$/.test(e.key)) {
      const p = pens()[Number(e.key) - 1];
      if (p) { e.preventDefault(); setPenId(p.id); }
      return;
    }
    if (e.key === '[' || e.key === ']') {
      e.preventDefault();
      const f = cfg().brush.step;
      setBrushSize(getBrushSize() * (e.key === ']' ? f : 1 / f));
    }
  };

  const onKeyUp = (e) => {
    if ((e.key || '').toLowerCase() !== (cfg().radialKey || 'w')) return;
    const rad = st.radial;
    if (rad && rad.source === 'key' && rad.handle && rad.handle.isOpen()) rad.handle.commit();
  };

  // ---- options strip ----
  const buildStrip = () => {
    const d = G.document;
    const host = d.getElementById('viewport-container');
    if (!host) return null;
    if (st.strip && st.strip.isConnected) return st.strip;
    const b = cfg().brush;
    const strip = d.createElement('div');
    strip.id = 'pen-paint-options';
    strip.className = 'pen-paint-options';
    strip.setAttribute('role', 'group');
    strip.setAttribute('aria-label', S().groupLabel || 'Pen Paint options');
    strip.hidden = true;
    strip.innerHTML = '<button type="button" class="pen-paint-pen" data-pen-paint="pen"><span class="pen-paint-swatch"></span><span class="pen-paint-pen-name"></span></button>'
      + '<label class="pen-paint-field"><span class="pen-paint-label"></span>'
      + `<input type="range" class="pen-paint-size" min="${b.min}" max="${b.max}" step="1">`
      + '<span class="pen-paint-size-val"></span></label>'
      + '<label class="pen-paint-field pen-paint-auto"><input type="checkbox" class="pen-paint-auto-input"><span class="pen-paint-auto-label"></span></label>';
    strip.querySelector('.pen-paint-pen').setAttribute('aria-label', S().penButton || 'Choose brush pen');
    strip.querySelector('.pen-paint-label').textContent = S().size || 'Size';
    strip.querySelector('.pen-paint-auto-label').textContent = S().autoExpand || 'Auto-expand algorithms';
    strip.querySelector('.pen-paint-pen').addEventListener('click', (ev) => {
      const rect = ev.currentTarget.getBoundingClientRect();
      openRadial(rect.left + rect.width / 2, rect.bottom + 120, 'click');
    });
    strip.querySelector('.pen-paint-size').addEventListener('input', (ev) => setBrushSize(Number(ev.target.value)));
    strip.querySelector('.pen-paint-auto-input').addEventListener('change', (ev) => setAutoExpand(ev.target.checked));
    host.appendChild(strip);
    st.strip = strip;
    syncStrip();
    return strip;
  };

  function syncStrip() {
    const s = st.strip;
    if (!s) return;
    const pen = penById(getPenId());
    s.querySelector('.pen-paint-swatch').style.background = (pen && pen.color) || 'transparent';
    s.querySelector('.pen-paint-pen-name').textContent = pen ? (pen.name || pen.id) : '';
    const size = s.querySelector('.pen-paint-size');
    if (Number(size.value) !== Math.round(getBrushSize())) size.value = String(Math.round(getBrushSize()));
    s.querySelector('.pen-paint-size-val').textContent = `${Math.round(getBrushSize())} px`;
    s.querySelector('.pen-paint-auto-input').checked = getAutoExpand();
  }

  // Right-press opens the radial menu, so the browser menu is suppressed only while the tool is active.
  // Touch reaches the same menu by long-press (see onDown).
  const suppressContextMenu = (e) => e.preventDefault();
  const sync = () => {
    const active = isActive();
    const body = G.document.body;
    const host = G.document.getElementById('viewport-container');
    if (host) {
      if (active) host.addEventListener('contextmenu', suppressContextMenu, true);
      else host.removeEventListener('contextmenu', suppressContextMenu, true);
    }
    if (active) {
      getPenId();
      const strip = buildStrip();
      if (strip) { strip.hidden = false; syncStrip(); }
      body.classList.add('pen-paint-active');
      paintOverlay();
    } else {
      if (st.strip) st.strip.hidden = true;
      body.classList.remove('pen-paint-active');
      if (st.drag || st.longPress) cancelStroke();
      if (st.radial && st.radial.source !== 'key') closeRadial();
      st.hover = null;
      paintOverlay();
    }
  };

  const start = () => {
    const host = G.document.getElementById('viewport-container');
    if (!host || st.started) return;
    st.started = true;
    host.addEventListener('pointerdown', onDown, true);
    G.addEventListener('pointermove', onMove, true);
    G.addEventListener('pointerup', onUp, true);
    G.addEventListener('pointercancel', onCancelPointer, true);
    G.addEventListener('keydown', onKeyDown);
    G.addEventListener('keyup', onKeyUp);
    G.addEventListener('blur', () => { if (st.radial && st.radial.source === 'key') closeRadial(); });
    G.addEventListener('resize', () => { if (isActive()) paintOverlay(); });
    G.document.addEventListener('vectura:tool-changed', (ev) => {
      if (ev && ev.detail && ev.detail.temporary) return;
      sync();
    });
    G.document.addEventListener('pointerleave', () => { st.hover = null; schedule(); });
    sync();
  };

  UI.PenPaintTool = {
    isActive,
    apply,
    getPenId,
    setPenId,
    getBrushSize,
    setBrushSize,
    getAutoExpand,
    setAutoExpand,
    openRadial,
    closeRadial,
    sync,
    start,
    _state: st,
  };

  if (G.document && typeof G.addEventListener === 'function') {
    if (G.document.readyState === 'complete') start();
    else G.addEventListener('load', start, { once: true });
  }
})();
