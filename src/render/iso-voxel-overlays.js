/*
 * Vectura Studio - Isometric Voxel Field canvas dials (Vectura.IsoVoxelOverlays).
 *
 * Two editor-only dials drawn on the live canvas while exactly one Isometric Voxel Field layer is
 * selected and the Select tool is active:
 *   - Turn dial (lower-left corner of the drawing area): the arrows turn the block field 90 degrees about its vertical
 *     axis (param `fieldTurn`). Dragging the ring snaps to 0, 90, 180 or 270.
 *   - Light dial (lower-right corner): a ring with a sun handle at the light bearing (param `lightAzimuth`, a
 *     screen compass bearing: 0 is up, 90 is right). A drag sets it in 5 degree steps; Shift gives 1 degree.
 * This is the layer's own light. It is not the document light tool (SETTINGS.lightSource).
 *
 * Nothing here is written into layer paths or the SVG export. Hit testing runs in screen pixels with
 * touch-sized targets (44 px). A drag pushes one history entry, previews while moving and regenerates
 * on release. Escape (or a second finger) undoes that one entry.
 *
 * Wiring. The renderer already routes pointer input and drawing through Vectura.EffectOverlays, so this
 * module wraps that API once, the same way the Sculpt mode does: hitTest, drag, cancel, isDragging, draw.
 */
(() => {
  const Vectura = (window.Vectura = window.Vectura || {});

  const DEG = Math.PI / 180;
  const TAU = Math.PI * 2;
  const LIGHT_STEP = 5;
  const FREE_STEP = 1;

  const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
  const norm360 = (d) => ((d % 360) + 360) % 360;

  // ------------------------------------------------------------------ pure maths (unit tested)
  // Compass bearing (0 = up, 90 = right, clockwise) of a point seen from a centre, in screen or document axes (y down).
  const bearingFromPoint = (centre, pt) => norm360(Math.atan2(pt.x - centre.x, -(pt.y - centre.y)) / DEG);
  // Snap a bearing to 5 degrees (1 degree when free). The result is 0 to 359.
  const snapBearing = (deg, free) => {
    const step = free ? FREE_STEP : LIGHT_STEP;
    return norm360(Math.round(deg / step) * step) % 360;
  };
  // Nearest quarter turn (0, 90, 180, 270) of a pointer seen from the dial centre; 0 is the top.
  const turnFromPoint = (centre, pt) => (Math.round(bearingFromPoint(centre, pt) / 90) % 4) * 90;
  // Point on a ring at a compass bearing.
  const pointAtBearing = (centre, r, deg) => ({ x: centre.x + r * Math.sin(deg * DEG), y: centre.y - r * Math.cos(deg * DEG) });
  // Next quarter turn: dir > 0 clockwise (+90), dir < 0 counter-clockwise (-90).
  const stepTurn = (turn, dir) => norm360(Math.round(Number(turn) / 90) * 90 + (dir < 0 ? -90 : 90)) % 360;

  // ------------------------------------------------------------------ geometry (px; the canvas draws in document mm)
  const RING_R = 22; // dial ring radius
  const ARROW_OFF = 54; // arrow button centre, from the turn dial centre
  const HIT_R = 22; // 44 px touch target
  const EDGE = 8; // keep the clusters this far from the visible edge
  const HALF_W_TURN = ARROW_OFF + HIT_R;
  const HALF_W_LIGHT = RING_R + 14;
  const HALF_H = HIT_R + 22; // room for the degree label below the ring

  const cssVar = (name, fallback) => {
    try {
      const v = window.getComputedStyle(document.documentElement).getPropertyValue(name);
      return (v && v.trim()) || fallback;
    } catch (_e) { return fallback; }
  };

  const state = { drag: null, shift: false };

  const target = (renderer) => {
    const engine = renderer && renderer.engine;
    if (!engine || renderer.activeTool !== 'select') return null;
    if (renderer.tempTransform || renderer.isLayerDrag) return null;
    const sel = renderer.selectedLayerIds;
    if (!sel || sel.size !== 1) return null;
    const id = Array.from(sel)[0];
    const layer = (engine.layers || []).find((l) => l && l.id === id);
    if (!layer || layer.type !== 'isoVoxel' || layer.visible === false || !layer.params) return null;
    return layer;
  };

  // Visible area in document units: the margin-inset page area, cut to the canvas viewport.
  const visibleRect = (renderer) => {
    const engine = renderer.engine;
    const bnds = typeof engine.getBounds === 'function' ? engine.getBounds() : null;
    const prof = engine.currentProfile || {};
    const W = (bnds && bnds.width) || prof.width || 297;
    const H = (bnds && bnds.height) || prof.height || 210;
    const m = bnds && Number.isFinite(bnds.m) ? bnds.m : 0;
    let r = { minX: m, minY: m, maxX: W - m, maxY: H - m };
    try {
      const cw = renderer.canvas.clientWidth;
      const ch = renderer.canvas.clientHeight;
      if (cw > 0 && ch > 0 && typeof renderer.screenToWorld === 'function') {
        const a = renderer.screenToWorld(0, 0);
        const z = renderer.screenToWorld(cw, ch);
        const cut = {
          minX: Math.max(r.minX, Math.min(a.x, z.x)),
          minY: Math.max(r.minY, Math.min(a.y, z.y)),
          maxX: Math.min(r.maxX, Math.max(a.x, z.x)),
          maxY: Math.min(r.maxY, Math.max(a.y, z.y)),
        };
        if (cut.maxX - cut.minX > 0 && cut.maxY - cut.minY > 0) r = cut;
      }
    } catch (_e) { /* keep the page rect */ }
    return r;
  };

  // Cluster centres in document units: turn dial in the lower-left corner of the visible drawing area, light dial in the
  // lower-right corner. The corners are fixed (not tied to the layer bounds), so the dials do not jump when a turn or a new
  // light direction changes the drawing's extent. An isometric field is a hexagon, so its lower corners are empty.
  const layout = (renderer, layer) => {
    if (!layer) return null;
    const px = 1 / (renderer.scale || 1);
    const vis = visibleRect(renderer);
    const place = (x, halfW) => {
      const hw = (halfW + EDGE) * px;
      const hh = (HALF_H + EDGE) * px;
      const lo = vis.minX + hw;
      const hi = vis.maxX - hw;
      const loY = vis.minY + hh;
      const hiY = vis.maxY - hh;
      return {
        x: hi < lo ? (vis.minX + vis.maxX) / 2 : clamp(x, lo, hi),
        y: hiY < loY ? (vis.minY + vis.maxY) / 2 : clamp(vis.maxY - hh, loY, hiY),
      };
    };
    const turn = place(vis.minX + HALF_W_TURN * px, HALF_W_TURN);
    const light = place(vis.maxX - HALF_W_LIGHT * px, HALF_W_LIGHT);
    // A narrow viewport must not stack the clusters: push the light dial right of the turn cluster.
    const minGap = (HALF_W_TURN + HALF_W_LIGHT + 6) * px;
    if (light.x - turn.x < minGap) light.x = turn.x + minGap;
    return { turn, light, px, vis };
  };

  const lightOf = (layer) => norm360(Number(layer.params.lightAzimuth ?? 270) || 0);
  const turnOf = (layer) => norm360(Math.round((Number(layer.params.fieldTurn) || 0) / 90) * 90) % 360;

  const handlesOf = (renderer, layer) => {
    const L = layout(renderer, layer);
    if (!L) return null;
    const { px } = L;
    const sun = pointAtBearing(L.light, RING_R * px, lightOf(layer));
    const handles = [
      { id: 'iv:turn-ccw', kind: 'turn-step', dir: -1, at: { x: L.turn.x - ARROW_OFF * px, y: L.turn.y }, r: HIT_R, cursor: 'pointer' },
      { id: 'iv:turn-cw', kind: 'turn-step', dir: 1, at: { x: L.turn.x + ARROW_OFF * px, y: L.turn.y }, r: HIT_R, cursor: 'pointer' },
      { id: 'iv:light', kind: 'light', at: sun, centre: L.light, r: HIT_R, cursor: 'grab' },
      { id: 'iv:turn-ring', kind: 'turn-ring', at: L.turn, centre: L.turn, r: RING_R + 6, cursor: 'grab' },
    ];
    return { L, handles, sun };
  };

  const hitTest = (renderer, docPt, pointerType) => {
    const layer = target(renderer);
    if (!layer) return null;
    const H = handlesOf(renderer, layer);
    if (!H) return null;
    const s = renderer.scale || 1;
    const bonus = pointerType === 'touch' ? 4 : 0;
    const dist = (a) => Math.hypot(a.x - docPt.x, a.y - docPt.y) * s;
    for (let i = 0; i < H.handles.length; i += 1) {
      const h = H.handles[i];
      let hit = dist(h.at) <= h.r + bonus;
      // Any point near the light ring grabs the sun and the first move aims it at the pointer.
      if (!hit && h.id === 'iv:light') hit = Math.abs(dist(h.centre) - RING_R) <= 14 + bonus;
      if (hit) return { ...h, iv: true, ownerId: layer.id, locked: !!layer.locked };
    }
    return null;
  };

  // ------------------------------------------------------------------ editing
  const appOf = (renderer) => {
    const app = (renderer && renderer.app) || window.app || null;
    return app && app.ui && app.engine ? app : null;
  };

  const setParam = (app, layer, key, value, preview) => {
    layer.params[key] = value;
    if (typeof app.ui.storeLayerParams === 'function') app.ui.storeLayerParams(layer);
    if (app.engine.activeLayerId !== layer.id) app.engine.activeLayerId = layer.id;
    app.regen(preview ? { preview: true } : {});
    try { window.dispatchEvent(new CustomEvent('vectura:iso-voxel-live', { detail: { layerId: layer.id, key, value } })); } catch (_e) { /* ignore */ }
  };

  const refreshPanel = (app) => {
    try { if (app && app.ui && typeof app.ui.buildControls === 'function') app.ui.buildControls(); } catch (_e) { /* panel not mounted */ }
  };

  const drag = (renderer, handle, docPt, phase) => {
    const app = appOf(renderer);
    if (!app) return false;
    if (phase === 'start') {
      if (!handle || !handle.iv || handle.locked) return false;
      const layer = target(renderer);
      if (!layer || layer.id !== handle.ownerId) return false;
      state.drag = { app, layerId: layer.id, kind: handle.kind, dir: handle.dir || 0, centre: handle.centre || null, moved: false, pushed: false, last: null };
      return true;
    }
    const d = state.drag;
    if (!d) return false;
    const layer = (app.engine.layers || []).find((l) => l && l.id === d.layerId);
    if (!layer) { state.drag = null; return false; }
    if (phase === 'move') {
      if (d.kind === 'turn-step') return true; // a button acts on release
      const key = d.kind === 'light' ? 'lightAzimuth' : 'fieldTurn';
      const value = d.kind === 'light'
        ? snapBearing(bearingFromPoint(d.centre, docPt), state.shift)
        : turnFromPoint(d.centre, docPt);
      const current = d.kind === 'light' ? lightOf(layer) : turnOf(layer);
      if (value === current) return true;
      if (!d.pushed) { app.pushHistory(); d.pushed = true; }
      d.moved = true;
      d.last = { key, value };
      setParam(app, layer, key, value, true);
      return true;
    }
    if (phase === 'end') {
      state.drag = null;
      if (d.kind === 'turn-step') {
        app.pushHistory();
        setParam(app, layer, 'fieldTurn', stepTurn(turnOf(layer), d.dir), false);
        refreshPanel(app);
        return true;
      }
      if (d.moved && d.last) {
        setParam(app, layer, d.last.key, d.last.value, false); // full regen on release
        refreshPanel(app);
      }
      return d.moved;
    }
    return false;
  };

  // Escape or a second finger: drop the gesture's one history entry, so the start value returns and nothing goes to
  // the redo stack (as if the gesture never began).
  const cancel = (renderer) => {
    const d = state.drag;
    if (!d) return false;
    state.drag = null;
    if (d.pushed) {
      const app = appOf(renderer) || d.app;
      if (app && typeof app.cancelLastHistory === 'function') app.cancelLastHistory();
      refreshPanel(app);
    }
    return true;
  };

  const isDragging = () => !!state.drag;

  // ------------------------------------------------------------------ drawing
  const draw = (renderer, ctx2d) => {
    const c = ctx2d || (renderer && renderer.ctx);
    if (!c) return;
    const layer = target(renderer);
    if (!layer) return;
    const H = handlesOf(renderer, layer);
    if (!H) return;
    const { L, sun } = H;
    const px = L.px;
    const locked = !!layer.locked;
    const accent = cssVar('--ui-accent', '#4e9ee1');
    const halo = cssVar('--render-underlay-fill', 'rgba(15, 23, 42, 0.92)');
    const hoverId = (Vectura.EffectOverlays && Vectura.EffectOverlays.hoverId) || null;
    const dragKind = state.drag ? state.drag.kind : null;
    const hot = (id) => hoverId === id || (id === 'iv:light' && dragKind === 'light') || (id === 'iv:turn-ring' && dragKind === 'turn-ring');
    const R = RING_R * px;
    const alpha = locked ? 0.5 : 1;

    c.save();
    c.lineJoin = 'round';
    c.lineCap = 'round';
    c.globalAlpha = alpha;
    const disc = (p, r, fill, stroke, lw) => {
      c.beginPath(); c.arc(p.x, p.y, r, 0, TAU);
      c.fillStyle = fill; c.fill();
      if (lw) { c.lineWidth = lw * px; c.strokeStyle = stroke; c.stroke(); }
    };
    const label = (str, x, y) => {
      c.font = `${10.5 * px}px ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace`;
      c.textAlign = 'center'; c.textBaseline = 'top';
      c.lineWidth = 3 * px; c.strokeStyle = halo; c.strokeText(str, x, y);
      c.fillStyle = accent; c.fillText(str, x, y);
    };
    const line = (a, b2, lw, color) => {
      c.lineWidth = lw * px; c.strokeStyle = color;
      c.beginPath(); c.moveTo(a.x, a.y); c.lineTo(b2.x, b2.y); c.stroke();
    };

    // Turn dial: ring with four stops and a dot at the current one, an arrow button either side.
    const T = L.turn;
    disc(T, R + 2.5 * px, halo, null, 0);
    disc(T, R, '#ffffff', accent, hot('iv:turn-ring') ? 2.2 : 1.6);
    for (let k = 0; k < 4; k += 1) line(pointAtBearing(T, R * 0.72, k * 90), pointAtBearing(T, R * 0.95, k * 90), 1.4, accent);
    const turnNow = turnOf(layer);
    disc(pointAtBearing(T, R * 0.6, turnNow), (hot('iv:turn-ring') ? 5.5 : 4.5) * px, accent, halo, 1);
    label(`${turnNow}°`, T.x, T.y + R + 5 * px);
    [['iv:turn-ccw', -1], ['iv:turn-cw', 1]].forEach(([id, dir]) => {
      const p = { x: T.x + dir * ARROW_OFF * px, y: T.y };
      const on = hoverId === id;
      const r = 13 * px;
      disc(p, r + 2.5 * px, halo, null, 0);
      disc(p, r, on ? accent : '#ffffff', accent, 1.6);
      const ink = on ? '#ffffff' : accent;
      // A 250 degree arc with a head: clockwise for dir 1, mirrored for dir -1.
      const ar = r * 0.5;
      const a0 = -150 * DEG;
      const a1 = 100 * DEG;
      const at = (a) => ({ x: p.x + dir * ar * Math.cos(a), y: p.y + ar * Math.sin(a) });
      c.strokeStyle = ink; c.fillStyle = ink; c.lineWidth = 1.6 * px;
      c.beginPath();
      for (let i = 0; i <= 20; i += 1) {
        const q = at(a0 + ((a1 - a0) * i) / 20);
        if (i) c.lineTo(q.x, q.y); else c.moveTo(q.x, q.y);
      }
      c.stroke();
      const e = at(a1);
      const tg = { x: -dir * Math.sin(a1), y: Math.cos(a1) }; // travel direction at the end of the arc
      const hw = 3 * px;
      c.beginPath();
      c.moveTo(e.x + tg.x * hw * 1.4, e.y + tg.y * hw * 1.4);
      c.lineTo(e.x - tg.y * hw, e.y + tg.x * hw);
      c.lineTo(e.x + tg.y * hw, e.y - tg.x * hw);
      c.closePath(); c.fill();
    });

    // Light dial: ring, a tick at the top (bearing 0), the sun handle at the bearing.
    const Lc = L.light;
    disc(Lc, R + 2.5 * px, halo, null, 0);
    disc(Lc, R, 'rgba(255,255,255,0.9)', accent, hot('iv:light') ? 2.2 : 1.4);
    line(pointAtBearing(Lc, R, 0), pointAtBearing(Lc, R + 5 * px, 0), 1.6, accent);
    c.globalAlpha = alpha * 0.5;
    line(Lc, sun, 1.2, accent);
    c.globalAlpha = alpha;
    const sr = (hot('iv:light') ? 8.5 : 7.5) * px;
    disc(sun, sr + 2.5 * px, halo, null, 0);
    for (let i = 0; i < 8; i += 1) line(pointAtBearing(sun, sr + 1.5 * px, i * 45), pointAtBearing(sun, sr + 4.5 * px, i * 45), 1.3, accent);
    disc(sun, sr, hot('iv:light') ? accent : '#fff3b0', accent, 1.6);
    label(`${Math.round(lightOf(layer))}°`, Lc.x, Lc.y + R + 5 * px);
    c.restore();
  };

  // ------------------------------------------------------------------ install: wrap EffectOverlays once
  const install = () => {
    const eo = Vectura.EffectOverlays;
    if (!eo || eo._ivWrapped) return;
    eo._ivWrapped = true;
    const baseHit = eo.hitTest;
    eo.hitTest = (renderer, docPt, pointerType) => hitTest(renderer, docPt, pointerType) || baseHit(renderer, docPt, pointerType);
    const baseDrag = eo.drag;
    eo.drag = (renderer, handle, docPt, phase) => (((handle && handle.iv) || (state.drag && phase !== 'start'))
      ? drag(renderer, handle, docPt, phase)
      : baseDrag(renderer, handle, docPt, phase));
    const baseCancel = eo.cancel;
    eo.cancel = (renderer) => (state.drag ? cancel(renderer) : baseCancel(renderer));
    const baseIsDragging = eo.isDragging;
    eo.isDragging = () => !!state.drag || (typeof baseIsDragging === 'function' && baseIsDragging());
    const baseDraw = eo.draw;
    eo.draw = (renderer, c) => { baseDraw(renderer, c); draw(renderer, c); };
  };

  try {
    const track = (e) => { state.shift = !!e.shiftKey; };
    window.addEventListener('keydown', track, true);
    window.addEventListener('keyup', track, true);
    window.addEventListener('pointermove', track, true);
  } catch (_e) { /* no DOM */ }

  Vectura.IsoVoxelOverlays = {
    bearingFromPoint, snapBearing, turnFromPoint, pointAtBearing, stepTurn,
    hitTest, drag, cancel, isDragging, draw, install, layout, target, handlesOf,
    RING_R, ARROW_OFF, HIT_R,
  };
  install();
})();
