/**
 * Vectura Studio - freehand stroke cleanup tool (wave 2, workflow lane).
 *
 * Adds a "Freehand" mode to the pen tool group. Dragging records raw pointer samples; on release
 * they are simplified and fitted to smooth cubic beziers (src/core/freehand-cleanup.js), auto-closed
 * when the stroke ends near its start, and handed to the existing pen completion path
 * (`renderer.commitPenPath` -> `onPenComplete`), so the result is an ordinary editable pen path with
 * undo. While drawing, an overlay canvas previews the cleaned curve live.
 *
 * Options (Smoothing, Auto-close) live in module-local tool prefs (not document SETTINGS), defaulted from `Vectura.FREEHAND`.
 * A small options strip shows over the canvas while the mode is active.
 *
 * Public API (window.Vectura.UI.FreehandTool): isActive(), settings(), setSmoothing(v),
 * setAutoClose(b), previewFor(samples) -> { anchors, closed } | null, refresh().
 */
(() => {
  const G = (typeof window !== 'undefined' ? window : globalThis);
  const Vectura = G.Vectura = G.Vectura || {};
  const UI = Vectura.UI = Vectura.UI || {};

  const cfg = () => Vectura.FREEHAND || { defaults: { smoothing: 0.5, autoClose: true }, strings: {} };
  const S = (key) => (cfg().strings || {})[key] || '';
  const app = () => G.app || null;
  const renderer = () => (app() && app().renderer) || null;

  // Tool preferences are UI state, not document state: they live on the tool, never in SETTINGS.
  let prefs = null;
  const settings = () => {
    if (!prefs) prefs = { ...cfg().defaults };
    return prefs;
  };

  const isActive = () => {
    const r = renderer();
    return Boolean(r && r.activeTool === 'pen' && r.penMode === 'freehand');
  };

  const st = { stroke: null, overlay: null, strip: null, timer: 0, slider: null, valueEl: null, check: null };

  const cleanup = (samples) => {
    const r = renderer();
    const F = Vectura.FreehandCleanup;
    if (!r || !F) return null;
    const s = settings();
    return F.cleanupStroke(samples, { smoothing: s.smoothing, autoClose: s.autoClose, scale: r.scale || 1 });
  };

  const eventWorld = (e) => {
    const r = renderer();
    const rect = r.canvas.getBoundingClientRect();
    return r.screenToWorld(e.clientX - rect.left, e.clientY - rect.top);
  };

  // ---- live preview overlay ----
  const ensureOverlay = () => {
    const host = G.document.getElementById('viewport-container');
    if (!host) return null;
    if (st.overlay && st.overlay.isConnected) return st.overlay;
    const c = G.document.createElement('canvas');
    c.className = 'freehand-overlay';
    c.setAttribute('aria-hidden', 'true');
    host.appendChild(c);
    st.overlay = c;
    return c;
  };

  const drawPreview = (result, raw) => {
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
    const sp = (p) => r.worldToScreen(p.x, p.y);
    const css = G.getComputedStyle(G.document.documentElement);
    const accent = (css.getPropertyValue('--ui-accent') || '').trim() || '#6aa9ff';
    if (raw && raw.length > 1) {
      ctx.strokeStyle = 'rgba(128,128,128,0.45)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      raw.forEach((p, i) => { const s = sp(p); if (i) ctx.lineTo(s.x, s.y); else ctx.moveTo(s.x, s.y); });
      ctx.stroke();
    }
    if (result && result.anchors.length > 1) {
      ctx.strokeStyle = accent;
      ctx.lineWidth = 2;
      ctx.lineJoin = 'round';
      ctx.beginPath();
      const A = result.anchors;
      const first = sp(A[0]);
      ctx.moveTo(first.x, first.y);
      const seg = (a, b) => {
        const c1 = sp(a.out || a); const c2 = sp(b.in || b); const e = sp(b);
        ctx.bezierCurveTo(c1.x, c1.y, c2.x, c2.y, e.x, e.y);
      };
      for (let i = 0; i < A.length - 1; i++) seg(A[i], A[i + 1]);
      if (result.closed) seg(A[A.length - 1], A[0]);
      ctx.stroke();
    }
  };
  const clearPreview = () => {
    if (!st.overlay) return;
    const ctx = st.overlay.getContext('2d');
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, st.overlay.width, st.overlay.height);
  };

  // ---- pointer handling (capture phase on the viewport so the renderer never sees these) ----
  const onDown = (e) => {
    if (!isActive() || e.button > 0) return;
    // Cmd/Ctrl+drag keeps the pen tool's select override, so it is left to the renderer.
    const mods = renderer().getModifierState ? renderer().getModifierState(e) : {};
    if (mods.meta) return;
    if (!e.target || e.target !== renderer().canvas) return;
    if (st.stroke) { // a second finger: abandon the stroke so pinch zoom stays possible
      cancel();
      return;
    }
    e.stopImmediatePropagation();
    e.preventDefault();
    const r = renderer();
    st.stroke = { id: e.pointerId, samples: [eventWorld(e)], type: e.pointerType, lastResult: null };
    try { r.canvas.setPointerCapture(e.pointerId); } catch (_) { /* noop */ }
  };

  const onMove = (e) => {
    const s = st.stroke;
    if (!s || e.pointerId !== s.id) return;
    e.stopImmediatePropagation();
    const events = typeof e.getCoalescedEvents === 'function' ? e.getCoalescedEvents() : [];
    (events.length ? events : [e]).forEach((ev) => s.samples.push(eventWorld(ev)));
    s.lastResult = cleanup(s.samples);
    drawPreview(s.lastResult, s.samples);
  };

  const onUp = (e) => {
    const s = st.stroke;
    if (!s || e.pointerId !== s.id) return;
    e.stopImmediatePropagation();
    const r = renderer();
    st.stroke = null;
    try { r.canvas.releasePointerCapture(e.pointerId); } catch (_) { /* noop */ }
    clearPreview();
    const result = cleanup(s.samples);
    if (!result || result.anchors.length < 2) return;
    r.penDraft = { anchors: result.anchors, closed: result.closed };
    r.commitPenPath(e);
  };

  const cancel = () => {
    st.stroke = null;
    clearPreview();
  };

  // ---- options strip ----
  const buildStrip = () => {
    const d = G.document;
    const host = d.getElementById('viewport-container');
    if (!host) return null;
    if (st.strip && st.strip.isConnected) return st.strip;
    const strip = d.createElement('div');
    strip.id = 'freehand-options';
    strip.className = 'freehand-options';
    strip.setAttribute('role', 'group');
    strip.setAttribute('aria-label', S('groupLabel'));
    strip.hidden = true;
    strip.innerHTML = '<label class="freehand-options-field"><span class="freehand-options-label"></span>'
      + '<input type="range" min="0" max="100" step="1" class="freehand-options-slider" data-freehand="smoothing">'
      + '<output class="freehand-options-value"></output></label>'
      + '<label class="freehand-options-field freehand-options-check"><input type="checkbox" data-freehand="autoClose">'
      + '<span class="freehand-options-autoclose-label"></span></label>';
    strip.querySelector('.freehand-options-label').textContent = S('smoothing');
    strip.querySelector('.freehand-options-autoclose-label').textContent = S('autoClose');
    st.slider = strip.querySelector('[data-freehand="smoothing"]');
    st.valueEl = strip.querySelector('.freehand-options-value');
    st.check = strip.querySelector('[data-freehand="autoClose"]');
    st.slider.addEventListener('input', () => setSmoothing(Number(st.slider.value) / 100));
    st.check.addEventListener('change', () => setAutoClose(st.check.checked));
    host.appendChild(strip);
    st.strip = strip;
    syncStrip();
    return strip;
  };

  const syncStrip = () => {
    if (!st.strip) return;
    const s = settings();
    st.slider.value = String(Math.round(s.smoothing * 100));
    st.valueEl.textContent = `${Math.round(s.smoothing * 100)}%`;
    st.check.checked = Boolean(s.autoClose);
  };

  const setSmoothing = (v) => {
    const s = settings();
    s.smoothing = Math.max(0, Math.min(1, Number(v)));
    syncStrip();
  };
  const setAutoClose = (b) => {
    settings().autoClose = Boolean(b);
    syncStrip();
  };

  const refresh = () => {
    const strip = buildStrip();
    if (!strip) return;
    const show = isActive();
    if (strip.hidden === show) strip.hidden = !show;
    if (!show && st.stroke) cancel();
  };

  const start = () => {
    const host = G.document.getElementById('viewport-container');
    if (!host || st.timer) return;
    host.addEventListener('pointerdown', onDown, true);
    G.addEventListener('pointermove', onMove, true);
    G.addEventListener('pointerup', onUp, true);
    G.addEventListener('pointercancel', cancel, true);
    G.document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && st.stroke) cancel(); });
    st.timer = G.setInterval(refresh, 200);
    refresh();
  };

  UI.FreehandTool = { isActive, settings, setSmoothing, setAutoClose, previewFor: cleanup, refresh, start, _state: st };

  if (G.document && typeof G.addEventListener === 'function') {
    if (G.document.readyState === 'complete') start();
    else G.addEventListener('load', start, { once: true });
  }
})();
