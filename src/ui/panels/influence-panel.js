/**
 * Vectura — Influence maps: "Paint influence" mode, brush controls and heat overlay.
 *
 * Self-contained (no edits to renderer.js / toolbar.js): a small floating panel inside #viewport-container
 * and a separate overlay canvas above the main canvas. While Paint influence is on, the overlay captures the
 * pointer (so no other tool sees the drag), paints into the active layer's FieldMap via
 * Vectura.InfluenceMaps and shows a semi-transparent heat view of the active channel (angle as short
 * direction ticks). The overlay is a plain DOM canvas: it is never part of any export.
 *
 * One undo step per brush stroke: app.pushHistory() runs on stroke start (push-before-change, like every
 * other canvas edit); the map lives in layer.params.influenceMaps so the app-wide undo restores it. A
 * stroke cancelled by pointercancel restores the FieldMap snapshot and drops that history entry.
 * Esc leaves the mode.
 *
 * Public API (window.Vectura.UI.InfluencePanel): mount(app), enter(), leave(), isActive(), setShowMap(bool),
 * setChannel(name), getBrush(), setBrush(patch), strokeBegin/Move/End(world) for tests, refresh().
 */
(() => {
  const G = (typeof window !== 'undefined' ? window : globalThis);
  const Vectura = G.Vectura = G.Vectura || {};
  const UI = Vectura.UI = Vectura.UI || {};

  const state = {
    app: null, root: null, overlay: null, ctx: null,
    active: false, showMap: false, expanded: false,
    channel: 'density',
    brush: { radiusMm: 12, strength: 0.5, softness: 0.5, mode: 'add', value: 1 },
    stroke: null, // { layer, field, snap, points, regenQueued }
    rafId: 0, lastKey: '',
  };

  const IM = () => Vectura.InfluenceMaps;
  const doc = () => G.document;

  const activeLayer = () => {
    const eng = state.app && state.app.engine;
    const layer = eng && eng.getActiveLayer ? eng.getActiveLayer() : null;
    return layer && !layer.isGroup && layer.params ? layer : null;
  };

  const docDims = () => {
    const eng = state.app && state.app.engine;
    const b = eng && eng.getBounds ? eng.getBounds() : null;
    return { widthMm: (b && b.width) || 210, heightMm: (b && b.height) || 297, cellSizeMm: 2 };
  };

  // ── Brush / stroke (also the test seam) ────────────────────────────────────

  const strokeBegin = (world) => {
    const layer = activeLayer();
    if (!layer || !IM()) return false;
    const field = IM().ensure(layer, docDims());
    if (state.app.pushHistory) state.app.pushHistory();
    state.stroke = { layer, field, snap: IM().beginStroke(field), points: [world], last: world };
    paintSegment([world]);
    return true;
  };

  const paintSegment = (pts) => {
    const s = state.stroke;
    if (!s) return;
    IM().paint(s.field, state.channel, pts, state.brush);
    IM().commit(s.layer, s.field);
    update();
    scheduleRegen();
  };

  const strokeMove = (world) => {
    const s = state.stroke;
    if (!s) return;
    const dx = world.x - s.last.x; const dy = world.y - s.last.y;
    if (Math.hypot(dx, dy) < 0.25) return;
    paintSegment([s.last, world]);
    s.last = world;
  };

  const strokeEnd = () => {
    const s = state.stroke;
    if (!s) return;
    state.stroke = null;
    regenNow(s.layer);
  };

  const strokeCancel = () => {
    const s = state.stroke;
    if (!s) return;
    state.stroke = null;
    IM().cancelStroke(s.field, s.snap);
    IM().commit(s.layer, s.field);
    if (state.app.cancelLastHistory) state.app.cancelLastHistory();
    regenNow(s.layer);
  };

  let regenTimer = 0;
  const scheduleRegen = () => {
    if (regenTimer) return;
    regenTimer = G.setTimeout(() => { regenTimer = 0; regenNow(); }, 60);
  };
  const regenNow = () => {
    if (regenTimer) { G.clearTimeout(regenTimer); regenTimer = 0; }
    const app = state.app;
    if (!app) return;
    try { app.regen ? app.regen() : app.render && app.render(); } catch (_err) { /* never break painting */ }
    state.lastKey = '';
    update();
  };

  // ── Heat overlay ───────────────────────────────────────────────────────────

  const overlayWanted = () => state.active || state.showMap;

  const drawOverlay = () => {
    const { overlay, ctx, app } = state;
    if (!overlay || !ctx || !app || !app.renderer) return;
    const host = overlay.parentElement;
    const w = host ? host.clientWidth : 0; const h = host ? host.clientHeight : 0;
    if (overlay.width !== w || overlay.height !== h) { overlay.width = w; overlay.height = h; }
    ctx.clearRect(0, 0, w, h);
    const layer = activeLayer();
    const field = layer && IM() ? IM().getField(layer) : null;
    if (!field || !field.hasChannel(state.channel)) return;
    const r = app.renderer;
    const ch = field.channels[state.channel];
    const stepPx = Math.max(6, field.cellSizeMm * r.scale);
    const stepMm = stepPx / r.scale;
    const a0 = r.screenToWorld(0, 0); const a1 = r.screenToWorld(w, h);
    const xs = Math.max(field.x0, a0.x); const xe = Math.min(field.x0 + field.widthMm, a1.x);
    const ys = Math.max(field.y0, a0.y); const ye = Math.min(field.y0 + field.heightMm, a1.y);
    if (state.channel === 'angle') {
      ctx.strokeStyle = 'rgba(103, 232, 249, 0.95)'; ctx.lineWidth = 1.5; ctx.lineCap = 'round';
      const tick = Math.min(stepPx * 0.42, 14);
      for (let y = ys; y <= ye; y += stepMm) {
        for (let x = xs; x <= xe; x += stepMm) {
          const t = field.sampleStrength('angle', x, y);
          if (t < 0.05) continue;
          const ang = field.sample('angle', x, y);
          const p = r.worldToScreen(x, y);
          const len = tick * (0.4 + 0.6 * t);
          ctx.globalAlpha = 0.35 + 0.6 * t;
          ctx.beginPath();
          ctx.moveTo(p.x - Math.cos(ang) * len, p.y - Math.sin(ang) * len);
          ctx.lineTo(p.x + Math.cos(ang) * len, p.y + Math.sin(ang) * len);
          ctx.stroke();
        }
      }
      ctx.globalAlpha = 1;
    } else {
      // One pixel per sample on a small offscreen canvas, scaled up with smoothing: no visible grid lines.
      const span = ch.max - ch.min || 1;
      const cols = Math.max(1, Math.floor((xe - xs) / stepMm) + 1);
      const rows = Math.max(1, Math.floor((ye - ys) / stepMm) + 1);
      if (cols > 0 && rows > 0 && xe > xs && ye > ys) {
        const off = state.heat || (state.heat = doc().createElement('canvas'));
        off.width = cols; off.height = rows;
        const octx = off.getContext('2d');
        const img = octx.createImageData(cols, rows);
        const base = (ch.def - ch.min) / span;
        for (let j = 0; j < rows; j++) {
          for (let i = 0; i < cols; i++) {
            const v = (field.sample(state.channel, xs + i * stepMm, ys + j * stepMm) - ch.min) / span;
            const dv = Math.abs(v - base);
            const o = (j * cols + i) * 4;
            if (dv < 0.02) { img.data[o + 3] = 0; continue; }
            // Cool blue -> warm orange ramp; alpha follows the value so unpainted areas stay clear.
            const t = Math.min(1, Math.max(0, v));
            img.data[o] = Math.round(60 + 195 * t);
            img.data[o + 1] = Math.round(150 + 20 * t - 60 * t * t);
            img.data[o + 2] = Math.round(255 - 215 * t);
            img.data[o + 3] = Math.round(255 * (0.18 + 0.5 * Math.min(1, Math.max(v, dv))));
          }
        }
        octx.putImageData(img, 0, 0);
        const p0 = r.worldToScreen(xs, ys);
        ctx.imageSmoothingEnabled = true;
        ctx.drawImage(off, p0.x, p0.y, (cols - 1) * stepPx + 1, (rows - 1) * stepPx + 1);
      }
    }
  };

  const viewKey = () => {
    const r = state.app && state.app.renderer;
    if (!r) return '';
    const layer = activeLayer();
    const entry = layer && layer.params && layer.params[IM().KEY];
    const host = state.overlay && state.overlay.parentElement;
    return [r.scale, r.offsetX, r.offsetY, host ? host.clientWidth : 0, host ? host.clientHeight : 0,
      state.channel, state.active, state.showMap, layer && layer.id, entry && entry.field ? entry.field.channels && Object.keys(entry.field.channels).length : 0,
      entry && entry.field && entry.field.channels && entry.field.channels[state.channel] && entry.field.channels[state.channel].data].join('|');
  };

  // Event-driven, never polled: no requestAnimationFrame is scheduled here, so an idle editor (and the Start Page
  // parking rule) costs nothing. update() runs from the app's own render/layer-panel passes (hooked below), the
  // history event and window resizes; the overlay only redraws while it is wanted and its view key changed.
  const update = () => {
    if (!state.root) return;
    syncVisibility();
    if (overlayWanted()) {
      const key = viewKey();
      if (key !== state.lastKey) { state.lastKey = key; drawOverlay(); }
    } else if (state.lastKey !== 'off') {
      state.lastKey = 'off';
      if (state.ctx && state.overlay) state.ctx.clearRect(0, 0, state.overlay.width, state.overlay.height);
    }
  };

  const hooks = [];
  const hookAfter = (obj, name) => {
    if (!obj || typeof obj[name] !== 'function') return;
    const orig = obj[name];
    const wrapped = function influenceAfter(...args) {
      const out = orig.apply(this, args);
      try { update(); } catch (_err) { /* never break the host pass */ }
      return out;
    };
    obj[name] = wrapped;
    hooks.push(() => { if (obj[name] === wrapped) obj[name] = orig; });
  };
  const onWindowEvent = () => update();

  // ── DOM ────────────────────────────────────────────────────────────────────

  const el = (tag, cls, text) => {
    const n = doc().createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  };

  const slider = (id, label, min, max, step, key, fmt) => {
    const row = el('label', 'infl-row');
    row.appendChild(el('span', 'infl-label', label));
    const input = el('input');
    input.type = 'range'; input.min = min; input.max = max; input.step = step; input.id = id;
    input.value = state.brush[key];
    const out = el('span', 'infl-val', fmt(state.brush[key]));
    input.addEventListener('input', () => { state.brush[key] = Number(input.value); out.textContent = fmt(state.brush[key]); });
    row.appendChild(input); row.appendChild(out);
    return row;
  };

  const select = (id, label, options, get, set) => {
    const row = el('label', 'infl-row');
    row.appendChild(el('span', 'infl-label', label));
    const sel = el('select'); sel.id = id;
    options.forEach(([v, text]) => { const o = el('option', '', text); o.value = v; sel.appendChild(o); });
    sel.value = get();
    sel.addEventListener('change', () => { set(sel.value); });
    row.appendChild(sel);
    return row;
  };

  const build = (host) => {
    const root = el('div', 'infl-panel');
    root.id = 'influence-panel';
    root.hidden = true;
    const head = el('button', 'infl-head');
    head.type = 'button'; head.id = 'influence-toggle';
    head.setAttribute('aria-expanded', 'false');
    head.appendChild(el('span', 'infl-title', 'Influence maps'));
    head.addEventListener('click', () => { state.expanded = !state.expanded; syncVisibility(); });
    root.appendChild(head);

    const body = el('div', 'infl-body'); body.id = 'influence-body';
    const paintBtn = el('button', 'infl-paint', 'Paint influence');
    paintBtn.type = 'button'; paintBtn.id = 'influence-paint';
    paintBtn.setAttribute('aria-pressed', 'false');
    paintBtn.addEventListener('click', () => { state.active ? leave() : enter(); });
    body.appendChild(paintBtn);

    const chans = Object.keys(IM().CHANNELS).map((k) => [k, IM().CHANNELS[k].label]);
    body.appendChild(select('influence-channel', 'Channel', chans, () => state.channel, (v) => setChannel(v)));
    body.appendChild(select('influence-mode', 'Mode',
      [['add', 'Add'], ['subtract', 'Subtract'], ['set', 'Set'], ['smooth', 'Smooth']],
      () => state.brush.mode, (v) => { state.brush.mode = v; syncVisibility(); }));
    body.appendChild(slider('influence-size', 'Size', 2, 80, 1, 'radiusMm', (v) => `${v} mm`));
    body.appendChild(slider('influence-strength', 'Strength', 0.05, 1, 0.05, 'strength', (v) => `${Math.round(v * 100)}%`));
    body.appendChild(slider('influence-softness', 'Softness', 0, 1, 0.05, 'softness', (v) => `${Math.round(v * 100)}%`));
    body.appendChild(slider('influence-value', 'Set value', 0, 1, 0.05, 'value', (v) => v.toFixed(2)));

    const showRow = el('label', 'infl-check');
    const show = el('input'); show.type = 'checkbox'; show.id = 'influence-show';
    show.addEventListener('change', () => setShowMap(show.checked));
    showRow.appendChild(show); showRow.appendChild(el('span', '', 'Show map'));
    body.appendChild(showRow);

    const clear = el('button', 'infl-clear', 'Clear channel');
    clear.type = 'button'; clear.id = 'influence-clear';
    clear.addEventListener('click', () => clearActiveChannel());
    body.appendChild(clear);
    body.appendChild(el('p', 'infl-hint', 'Drag on the canvas to paint. Esc leaves the mode.'));
    root.appendChild(body);
    host.appendChild(root);
    return root;
  };

  const syncVisibility = () => {
    const { root } = state;
    if (!root) return;
    const raw = activeLayer();
    // Only layers whose generator reads painted maps (or that already carry one) get the panel.
    const IM = Vectura.InfluenceMaps;
    const layer = raw && (!IM || !IM.consumes || IM.consumes(raw)) ? raw : null;
    root.hidden = !layer;
    if (!layer && state.active) leave();
    const open = state.expanded || state.active;
    const head = root.querySelector('#influence-toggle');
    const body = root.querySelector('#influence-body');
    if (head) head.setAttribute('aria-expanded', open ? 'true' : 'false');
    if (body) body.hidden = !open;
    const pb = root.querySelector('#influence-paint');
    if (pb) { pb.setAttribute('aria-pressed', state.active ? 'true' : 'false'); pb.classList.toggle('is-active', state.active); }
    const show = root.querySelector('#influence-show');
    if (show) show.checked = state.showMap;
    const valueRow = root.querySelector('#influence-value');
    if (valueRow && valueRow.parentElement) valueRow.parentElement.hidden = state.channel === 'angle' || state.brush.mode !== 'set';
    if (state.overlay) {
      state.overlay.hidden = !overlayWanted();
      state.overlay.classList.toggle('is-painting', state.active);
    }
  };

  // ── Mode ───────────────────────────────────────────────────────────────────

  const onKeyDown = (e) => {
    if (e.key !== 'Escape' || !state.active) return;
    e.preventDefault(); e.stopPropagation();
    if (state.stroke) strokeCancel();
    leave();
  };

  const enter = () => {
    if (!state.root || !activeLayer()) return false;
    state.active = true; state.expanded = true;
    doc().addEventListener('keydown', onKeyDown, true);
    state.lastKey = ''; update();
    return true;
  };

  const leave = () => {
    if (state.stroke) strokeEnd();
    state.active = false;
    doc().removeEventListener('keydown', onKeyDown, true);
    state.lastKey = ''; update();
  };

  const setShowMap = (v) => { state.showMap = !!v; state.lastKey = ''; update(); };
  const setChannel = (name) => {
    if (!IM().CHANNELS[name]) return;
    state.channel = name; state.lastKey = '';
    const sel = state.root && state.root.querySelector('#influence-channel');
    if (sel) sel.value = name;
    update();
  };
  const setBrush = (patch) => { Object.assign(state.brush, patch || {}); };

  const clearActiveChannel = () => {
    const layer = activeLayer();
    const field = layer && IM().getField(layer);
    if (!field || !field.hasChannel(state.channel)) return;
    if (state.app.pushHistory) state.app.pushHistory();
    const f = IM().ensure(layer, docDims());
    IM().clearChannel(f, state.channel);
    IM().commit(layer, f);
    regenNow();
  };

  const mountOverlay = (host) => {
    const canvas = el('canvas', 'infl-overlay');
    canvas.id = 'influence-overlay';
    canvas.hidden = true;
    canvas.setAttribute('aria-hidden', 'true');
    state.ctx = canvas.getContext('2d');
    const toWorld = (e) => {
      const rect = canvas.getBoundingClientRect();
      return state.app.renderer.screenToWorld(e.clientX - rect.left, e.clientY - rect.top);
    };
    canvas.addEventListener('pointerdown', (e) => {
      if (!state.active || e.button !== 0) return;
      e.preventDefault(); e.stopPropagation();
      try { canvas.setPointerCapture(e.pointerId); } catch (_err) { /* synthetic events */ }
      strokeBegin(toWorld(e));
    });
    canvas.addEventListener('pointermove', (e) => { if (state.stroke) strokeMove(toWorld(e)); });
    canvas.addEventListener('pointerup', () => strokeEnd());
    canvas.addEventListener('pointercancel', () => strokeCancel());
    canvas.addEventListener('wheel', (e) => {
      const r = state.app && state.app.renderer;
      if (r && r.wheel) r.wheel(e);
    }, { passive: false });
    host.appendChild(canvas);
    state.overlay = canvas;
  };

  const mount = (app) => {
    if (state.root) return state.root;
    const host = doc() && doc().getElementById('viewport-container');
    if (!host || !app || !IM()) return null;
    state.app = app;
    mountOverlay(host);
    state.root = build(host);
    syncVisibility();
    hookAfter(app.renderer, 'draw');
    hookAfter(app.ui, 'renderLayers');
    G.addEventListener('vectura:history', onWindowEvent);
    G.addEventListener('resize', onWindowEvent);
    return state.root;
  };

  const unmount = () => {
    if (state.active) leave();
    hooks.splice(0).forEach((undo) => undo());
    G.removeEventListener('vectura:history', onWindowEvent);
    G.removeEventListener('resize', onWindowEvent);
    if (state.root) state.root.remove();
    if (state.overlay) state.overlay.remove();
    Object.assign(state, { app: null, root: null, overlay: null, ctx: null, rafId: 0, stroke: null, showMap: false, expanded: false });
  };

  UI.InfluencePanel = {
    mount, unmount, enter, leave, setShowMap, setChannel, setBrush,
    isActive: () => state.active,
    getBrush: () => ({ ...state.brush }),
    getChannel: () => state.channel,
    strokeBegin, strokeMove, strokeEnd, strokeCancel,
    refresh: () => { state.lastKey = ''; update(); drawOverlay(); },
    update,
  };

  // Auto-mount once the App exists (main.js builds it on window load); tests call mount(app) directly.
  let mountTries = 0;
  const autoMount = () => {
    if (state.root) return;
    if (G.app && G.app.renderer && doc() && doc().getElementById('viewport-container')) { mount(G.app); return; }
    // Short setTimeout poll until main.js builds the App (no rAF); gives up after ~30 s (pages without an editor).
    if (++mountTries < 300) G.setTimeout(autoMount, 100);
  };
  if (G.document && G.window === G) autoMount();
})();
