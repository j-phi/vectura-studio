/**
 * Vectura Studio - stroke-level selection mode (wave 3, workflow lane).
 *
 * Edit > Select Strokes turns the sheet into a stroke picker: click a stroke, Shift-click to add or remove
 * one, drag a box to take every stroke it touches (Shift keeps the old selection). A strip over the
 * canvas shows the count and "Separate to new layer", which lifts the picked strokes into a new plain
 * path layer with the same pen (src/core/stroke-select.js). One undo step undoes the whole separate.
 *
 * It does not edit src/render/renderer.js: pointer events are taken in the capture phase of the viewport
 * (like the Freehand tool) and the picked strokes are drawn on an overlay canvas that repaints after
 * every renderer draw. Existing selection behavior is untouched while the mode is off.
 *
 * Public API (window.Vectura.UI.StrokeSelectTool): isActive(), enter(), exit(), selection(), setSelection(map),
 * pickAt(world, additive), pickRect(rect, additive), separate().
 */
/* w3-workflow */
(() => {
  const G = (typeof window !== 'undefined' ? window : globalThis);
  const Vectura = G.Vectura = G.Vectura || {};
  const UI = Vectura.UI = Vectura.UI || {};

  const cfg = () => Vectura.STROKE_SELECT || { pickPx: 6, dragSlopPx: 4, strings: {} };
  const S = () => cfg().strings || {};
  const core = () => Vectura.StrokeSelect;
  const app = () => G.app || null;
  const renderer = () => (app() && app().renderer) || null;

  const st = { active: false, sel: new Map(), drag: null, overlay: null, strip: null, countEl: null, sepBtn: null, wrapped: false, started: false };

  const toast = (message, variant = 'info', duration = 4500) => {
    const T = UI.overlays && UI.overlays.Toast;
    if (T && typeof T.show === 'function') {
      try { T.show({ message, variant, duration }); } catch (_) { /* noop */ }
    }
  };

  const strokes = () => {
    const r = renderer();
    const a = app();
    if (!r || !a) return [];
    return core().collectStrokes(a.engine.layers, (layer, pt) => r.sourceToWorldPoint(layer, pt), r.isLayerLocked ? (id) => r.isLayerLocked(id) : null);
  };

  const eventWorld = (e) => {
    const r = renderer();
    const rect = r.canvas.getBoundingClientRect();
    return r.screenToWorld(e.clientX - rect.left, e.clientY - rect.top);
  };

  // ---- overlay (highlight + marquee) ----
  const ensureOverlay = () => {
    const host = G.document.getElementById('viewport-container');
    if (!host) return null;
    if (st.overlay && st.overlay.isConnected) return st.overlay;
    const c = G.document.createElement('canvas');
    c.className = 'stroke-select-overlay';
    c.setAttribute('aria-hidden', 'true');
    host.appendChild(c);
    st.overlay = c;
    return c;
  };

  const drawOverlay = () => {
    const r = renderer();
    const c = ensureOverlay();
    if (!c || !r) return;
    const rect = r.canvas.getBoundingClientRect();
    const hostRect = c.parentElement.getBoundingClientRect();
    const dpr = G.devicePixelRatio || 1;
    c.style.left = `${rect.left - hostRect.left}px`;
    c.style.top = `${rect.top - hostRect.top}px`;
    c.style.width = `${rect.width}px`;
    c.style.height = `${rect.height}px`;
    if (c.width !== Math.round(rect.width * dpr) || c.height !== Math.round(rect.height * dpr)) {
      c.width = Math.round(rect.width * dpr);
      c.height = Math.round(rect.height * dpr);
    }
    const ctx = c.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, rect.width, rect.height);
    if (!st.active) return;
    const css = G.getComputedStyle(G.document.documentElement);
    const accent = (css.getPropertyValue('--ui-accent') || '').trim() || '#6aa9ff';
    const sp = (p) => r.worldToScreen(p.x, p.y);
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    core().collectStrokes(app().engine.layers, (layer, pt) => r.sourceToWorldPoint(layer, pt), null)
      .filter((s) => core().has(st.sel, s))
      .forEach((s) => {
        ctx.beginPath();
        s.points.forEach((p, i) => { const q = sp(p); if (i) ctx.lineTo(q.x, q.y); else ctx.moveTo(q.x, q.y); });
        ctx.strokeStyle = 'rgba(255,255,255,0.85)';
        ctx.lineWidth = 5;
        ctx.stroke();
        ctx.strokeStyle = accent;
        ctx.lineWidth = 2.5;
        ctx.stroke();
      });
    if (st.drag && st.drag.rect) {
      const a = sp({ x: st.drag.rect.x, y: st.drag.rect.y });
      const b = sp({ x: st.drag.rect.x + st.drag.rect.w, y: st.drag.rect.y + st.drag.rect.h });
      ctx.setLineDash([4, 3]);
      ctx.strokeStyle = accent;
      ctx.lineWidth = 1;
      ctx.fillStyle = 'rgba(106,169,255,0.10)';
      ctx.fillRect(a.x, a.y, b.x - a.x, b.y - a.y);
      ctx.strokeRect(a.x, a.y, b.x - a.x, b.y - a.y);
      ctx.setLineDash([]);
    }
  };

  // ---- selection ----
  const syncStrip = () => {
    if (!st.strip) return;
    const n = core().count(st.sel);
    st.countEl.textContent = n ? S().count(n) : S().empty;
    st.sepBtn.disabled = n === 0;
  };

  const setSelection = (map) => {
    st.sel = map && typeof map.get === 'function' ? map : new Map(); // duck-typed: a Map can come from another realm
    syncStrip();
    drawOverlay();
  };

  // Picking on a generated layer explains why nothing happens instead of silently ignoring the click.
  const explainGenerated = (world) => {
    const r = renderer();
    const hit = r && r.findPathHitAtPoint ? r.findPathHitAtPoint(world) : null;
    if (hit && hit.layer && !core().isSeparable(hit.layer)) toast(S().generatedLayer(hit.layer.name || 'This layer'), 'info');
  };

  const pickAt = (world, additive) => {
    const r = renderer();
    const tol = cfg().pickPx / (r.scale || 1);
    const hit = core().hitTest(strokes(), world, tol);
    if (!hit) {
      if (!additive) setSelection(new Map());
      explainGenerated(world);
      return null;
    }
    setSelection(additive ? core().toggle(st.sel, hit) : core().select(st.sel, [hit]));
    return hit;
  };

  const pickRect = (rect, additive) => {
    const hits = core().strokesInRect(strokes(), rect);
    setSelection(core().select(st.sel, hits, additive));
    return hits;
  };

  // ---- separate ----
  const separate = () => {
    const a = app();
    if (!a || !core().count(st.sel)) return null;
    const names = new Map(a.engine.layers.map((l) => [l.id, l.name]));
    if (a.pushHistory) a.pushHistory();
    const res = core().separate(a.engine, st.sel, {
      newLayerName: S().newLayerName,
      uniqueName: (name, id) => (a.ui && a.ui.getUniqueLayerName ? a.ui.getUniqueLayerName(name, id) : name),
    });
    res.skipped.forEach((s) => {
      const name = (s.layer && s.layer.name) || names.get(s.layer && s.layer.id) || 'Layer';
      toast(s.reason === 'all' ? S().keepOne(name) : S().generatedLayer(name), 'warning');
    });
    if (!res.created.length) {
      if (a.history && a.history.length) a.cancelLastHistory && a.cancelLastHistory();
      return res;
    }
    const last = res.created[res.created.length - 1];
    a.engine.activeLayerId = last.id;
    if (a.renderer) a.renderer.setSelection(res.created.map((l) => l.id), last.id);
    // Keep the lifted strokes picked (now in their own layer); strokes that stayed behind are cleared.
    const keep = new Map();
    res.created.forEach((l) => keep.set(l.id, new Set(l.sourcePaths.map((_, i) => i))));
    // A layer that was skipped keeps its picks so the user can adjust them.
    res.skipped.forEach((s) => { if (s.layer && st.sel.get(s.layer.id)) keep.set(s.layer.id, st.sel.get(s.layer.id)); });
    if (a.ui) {
      a.ui.renderLayers();
      if (a.ui.buildControls) a.ui.buildControls();
      if (a.ui.updateFormula) a.ui.updateFormula();
    }
    setSelection(keep);
    if (a.render) a.render();
    toast(S().separated(res.moved, res.created.length), 'success', 3000);
    return res;
  };

  // ---- pointer handling (capture phase, canvas only) ----
  const onDown = (e) => {
    if (!st.active || e.button > 0) return;
    const r = renderer();
    if (!e.target || e.target !== r.canvas) return;
    const mods = r.getModifierState ? r.getModifierState(e) : {};
    if (mods.pan || r.activeTool === 'hand') return; // let panning through
    if (st.drag) return; // second finger: leave it to pinch zoom
    e.stopImmediatePropagation();
    e.preventDefault();
    st.drag = { id: e.pointerId, start: eventWorld(e), sx: e.clientX, sy: e.clientY, additive: Boolean(mods.rawShift || mods.multiSelect), rect: null };
    try { r.canvas.setPointerCapture(e.pointerId); } catch (_) { /* noop */ }
  };

  const onMove = (e) => {
    const d = st.drag;
    if (!d || e.pointerId !== d.id) return;
    e.stopImmediatePropagation();
    if (!d.rect && Math.hypot(e.clientX - d.sx, e.clientY - d.sy) < cfg().dragSlopPx) return;
    const w = eventWorld(e);
    d.rect = { x: Math.min(d.start.x, w.x), y: Math.min(d.start.y, w.y), w: Math.abs(w.x - d.start.x), h: Math.abs(w.y - d.start.y) };
    drawOverlay();
  };

  const onUp = (e) => {
    const d = st.drag;
    if (!d || e.pointerId !== d.id) return;
    e.stopImmediatePropagation();
    const r = renderer();
    st.drag = null;
    try { r.canvas.releasePointerCapture(e.pointerId); } catch (_) { /* noop */ }
    if (d.rect) {
      pickRect(d.rect, d.additive);
    } else {
      pickAt(d.start, d.additive);
    }
    drawOverlay();
  };

  const cancelDrag = () => {
    st.drag = null;
    drawOverlay();
  };

  // ---- strip ----
  const buildStrip = () => {
    const d = G.document;
    const host = d.getElementById('viewport-container');
    if (!host) return null;
    if (st.strip && st.strip.isConnected) return st.strip;
    const strip = d.createElement('div');
    strip.id = 'stroke-select-options';
    strip.className = 'stroke-select-options';
    strip.setAttribute('role', 'group');
    strip.setAttribute('aria-label', S().groupLabel);
    strip.hidden = true;
    strip.innerHTML = '<span class="stroke-select-count" aria-live="polite"></span>'
      + '<button type="button" class="stroke-select-btn stroke-select-separate" data-stroke-select="separate"></button>'
      + '<button type="button" class="stroke-select-btn" data-stroke-select="done"></button>';
    st.countEl = strip.querySelector('.stroke-select-count');
    st.sepBtn = strip.querySelector('[data-stroke-select="separate"]');
    st.sepBtn.textContent = S().separate;
    const done = strip.querySelector('[data-stroke-select="done"]');
    done.textContent = S().done;
    st.sepBtn.addEventListener('click', () => separate());
    done.addEventListener('click', () => exit());
    host.appendChild(strip);
    st.strip = strip;
    syncStrip();
    return strip;
  };

  const wrapDraw = () => {
    const r = renderer();
    if (!r || st.wrapped || typeof r.draw !== 'function') return;
    const orig = r.draw;
    r.draw = function strokeSelectDraw(...args) {
      const out = orig.apply(this, args);
      if (st.active) drawOverlay();
      return out;
    };
    st.wrapped = true;
  };

  const enter = () => {
    if (st.active) return;
    const strip = buildStrip();
    if (!strip) return;
    wrapDraw();
    st.active = true;
    st.sel = new Map();
    strip.hidden = false;
    G.document.body.classList.add('stroke-select-active');
    syncStrip();
    drawOverlay();
  };

  const exit = () => {
    if (!st.active) return;
    st.active = false;
    st.drag = null;
    st.sel = new Map();
    if (st.strip) st.strip.hidden = true;
    G.document.body.classList.remove('stroke-select-active');
    drawOverlay();
  };

  const start = () => {
    const host = G.document.getElementById('viewport-container');
    if (!host || st.started) return;
    st.started = true;
    host.addEventListener('pointerdown', onDown, true);
    G.addEventListener('pointermove', onMove, true);
    G.addEventListener('pointerup', onUp, true);
    G.addEventListener('pointercancel', cancelDrag, true);
    G.document.addEventListener('keydown', (e) => {
      if (!st.active) return;
      if (e.key === 'Escape') {
        if (st.drag) cancelDrag();
        else if (core().count(st.sel)) setSelection(new Map());
        else exit();
      }
    });
    const item = G.document.getElementById('btn-stroke-select');
    if (item) {
      item.addEventListener('click', (e) => {
        e.preventDefault();
        try { if (st.active) exit(); else enter(); } finally {
          const a = app();
          if (a && a.ui && a.ui.setTopMenuOpen) a.ui.setTopMenuOpen(null, false);
        }
      });
    }
    // The pan/zoom view changes without a draw call in some paths; keep the overlay aligned.
    G.addEventListener('resize', () => { if (st.active) drawOverlay(); });
  };

  UI.StrokeSelectTool = {
    isActive: () => st.active,
    enter,
    exit,
    selection: () => st.sel,
    setSelection,
    pickAt,
    pickRect,
    separate,
    start,
    _state: st,
  };

  if (G.document && typeof G.addEventListener === 'function') {
    if (G.document.readyState === 'complete') start();
    else G.addEventListener('load', start, { once: true });
  }
})();
