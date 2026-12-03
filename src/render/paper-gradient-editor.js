/**
 * Gradient paper: sheet fill + on-sheet editor (w3-ink-b) - Vectura.PaperGradientEditor.
 *
 *   canvasGradient(ctx, gradient, w, h)   a CanvasGradient over a w x h mm sheet
 *   paintSheet(ctx, paper, w, h)          fill the sheet with the paper gradient (no-op for flat paper)
 *   draw(renderer, ctx)                   handles and stops, in the renderer's world transform
 *   setEditing(app, on) / isEditing()     the "Edit on sheet" mode (view state, not saved)
 *   handles(gradient, w, h)               handle geometry in mm (pure)
 *   hit(handles, x, y, tolMm)             handle under a point (pure)
 *   addStopAt / removeStop / moveStop / reverse / fromPreset   gradient edits (pure, return new gradients)
 *
 * The gradient is a preview of the sheet. Exports never read it.
 * Pointer input is captured on the canvas only while "Edit on sheet" is on, so other tools are untouched.
 */
(() => {
  const G = (typeof window !== 'undefined' ? window : globalThis);
  const Vectura = G.Vectura = G.Vectura || {};

  const cfg = () => Vectura.PAPER_GRADIENTS || { LIMITS: { minStops: 2, maxStops: 6, coordMin: -0.5, coordMax: 1.5, minSpan: 0.02 }, PRESETS: [], UI: {} };
  const clone = (o) => Vectura.Utils.clone(o); // canonical deep clone (Redundancy-1)
  const norm = (g) => (Vectura.Paper && Vectura.Paper.normalizeGradient ? Vectura.Paper.normalizeGradient(g) : g);

  // ---- paint ---------------------------------------------------------------
  const canvasGradient = (ctx, g, w, h) => {
    if (!g || !ctx) return null;
    const x0 = g.x0 * w; const y0 = g.y0 * h; const x1 = g.x1 * w; const y1 = g.y1 * h;
    const grad = g.kind === 'radial'
      ? ctx.createRadialGradient(x0, y0, 0, x0, y0, Math.max(0.0001, Math.hypot(x1 - x0, y1 - y0)))
      : ctx.createLinearGradient(x0, y0, x1, y1);
    g.stops.forEach((st) => grad.addColorStop(st.pos, st.color));
    return grad;
  };

  const paintSheet = (ctx, paper, w, h) => {
    const g = paper && paper.gradient ? norm(paper.gradient) : null;
    if (!g || !ctx) return false;
    const fill = canvasGradient(ctx, g, w, h);
    if (!fill) return false;
    ctx.save();
    ctx.shadowBlur = 0;
    ctx.fillStyle = fill;
    ctx.fillRect(0, 0, w, h);
    ctx.restore();
    return true;
  };

  // ---- pure edits ----------------------------------------------------------
  const lerpHex = (a, b, t) => {
    const p = (h, i) => parseInt(h.slice(i, i + 2), 16);
    const mix = (i) => Math.round(p(a, i) + (p(b, i) - p(a, i)) * t).toString(16).padStart(2, '0');
    return `#${mix(1)}${mix(3)}${mix(5)}`;
  };
  const colorAt = (g, pos) => {
    const s = g.stops;
    if (pos <= s[0].pos) return s[0].color;
    if (pos >= s[s.length - 1].pos) return s[s.length - 1].color;
    for (let i = 1; i < s.length; i += 1) {
      if (pos <= s[i].pos) {
        const span = s[i].pos - s[i - 1].pos || 1;
        return lerpHex(s[i - 1].color, s[i].color, (pos - s[i - 1].pos) / span);
      }
    }
    return s[s.length - 1].color;
  };
  const addStopAt = (g, pos, color = null) => {
    const L = cfg().LIMITS;
    if (!g || g.stops.length >= L.maxStops) return null;
    const p = Math.min(1, Math.max(0, pos));
    const next = clone(g);
    next.stops.push({ pos: p, color: color || colorAt(g, p) });
    next.stops.sort((a, b) => a.pos - b.pos);
    return next;
  };
  const removeStop = (g, index) => {
    const L = cfg().LIMITS;
    if (!g || g.stops.length <= L.minStops || index < 0 || index >= g.stops.length) return null;
    const next = clone(g);
    next.stops.splice(index, 1);
    return next;
  };
  const moveStop = (g, index, pos) => {
    if (!g || !g.stops[index]) return g;
    const next = clone(g);
    const moved = { pos: Math.min(1, Math.max(0, pos)), color: next.stops[index].color };
    next.stops.splice(index, 1, moved);
    next.stops.sort((a, b) => a.pos - b.pos);
    return next;
  };
  const setStopColor = (g, index, color) => {
    if (!g || !g.stops[index]) return g;
    const next = clone(g);
    next.stops[index].color = color;
    return next;
  };
  const reverse = (g) => {
    if (!g) return g;
    const next = clone(g);
    next.stops = next.stops.map((st) => ({ pos: 1 - st.pos, color: st.color })).sort((a, b) => a.pos - b.pos);
    return next;
  };
  const fromPreset = (id) => {
    const p = cfg().PRESETS.find((it) => it.id === id);
    return p ? norm({ kind: p.kind, x0: p.x0, y0: p.y0, x1: p.x1, y1: p.y1, stops: p.stops }) : null;
  };
  const withKind = (g, kind) => {
    if (!g) return g;
    const next = clone(g);
    next.kind = kind === 'radial' ? 'radial' : 'linear';
    return next;
  };

  // ---- geometry ------------------------------------------------------------
  // mm positions of the two end handles and of every stop marker.
  const handles = (g, w, h) => {
    if (!g) return null;
    const a = { x: g.x0 * w, y: g.y0 * h };
    const b = { x: g.x1 * w, y: g.y1 * h };
    return {
      start: a,
      end: b,
      stops: g.stops.map((st, i) => ({ i, pos: st.pos, color: st.color, x: a.x + (b.x - a.x) * st.pos, y: a.y + (b.y - a.y) * st.pos })),
    };
  };
  const dist = (p, x, y) => Math.hypot(p.x - x, p.y - y);
  const projectT = (hs, x, y) => {
    const dx = hs.end.x - hs.start.x; const dy = hs.end.y - hs.start.y;
    const len2 = dx * dx + dy * dy || 1;
    return ((x - hs.start.x) * dx + (y - hs.start.y) * dy) / len2;
  };
  // What is under (x, y): an end handle, then a stop, then the axis line (to add a stop), else null.
  const hit = (hs, x, y, tol) => {
    if (!hs) return null;
    if (dist(hs.start, x, y) <= tol) return { kind: 'start' };
    if (dist(hs.end, x, y) <= tol) return { kind: 'end' };
    let best = null;
    hs.stops.forEach((s) => {
      const d = dist(s, x, y);
      if (d <= tol && (!best || d < best.d)) best = { kind: 'stop', index: s.i, d };
    });
    if (best) return { kind: 'stop', index: best.index };
    const t = projectT(hs, x, y);
    if (t > 0 && t < 1) {
      const px = hs.start.x + (hs.end.x - hs.start.x) * t;
      const py = hs.start.y + (hs.end.y - hs.start.y) * t;
      if (Math.hypot(px - x, py - y) <= tol) return { kind: 'line', t };
    }
    return null;
  };

  // ---- editor state + drawing ---------------------------------------------
  const state = { editing: false, app: null, drag: null, canvas: null, listeners: null, unbindHold: null };
  const isEditing = () => state.editing;

  const sheetOf = (renderer) => {
    const p = renderer && renderer.engine && renderer.engine.currentProfile;
    return p ? { w: p.width, h: p.height } : null;
  };

  const draw = (renderer, ctx) => {
    if (!state.editing || !renderer || !ctx) return;
    const P = Vectura.Paper;
    const sheet = sheetOf(renderer);
    const paper = P && P.effective ? P.effective() : null;
    if (!sheet || !paper || !paper.gradient) return;
    const hs = handles(paper.gradient, sheet.w, sheet.h);
    const px = 1 / (renderer.scale || 1); // one screen pixel in mm
    ctx.save();
    ctx.lineWidth = 1.5 * px;
    ctx.strokeStyle = 'rgba(255,255,255,0.95)';
    ctx.shadowColor = 'rgba(0,0,0,0.6)';
    ctx.shadowBlur = 3 * px;
    if (paper.gradient.kind === 'radial') {
      ctx.beginPath();
      ctx.arc(hs.start.x, hs.start.y, Math.max(px, Math.hypot(hs.end.x - hs.start.x, hs.end.y - hs.start.y)), 0, Math.PI * 2);
      ctx.setLineDash([6 * px, 4 * px]);
      ctx.stroke();
      ctx.setLineDash([]);
    }
    ctx.beginPath();
    ctx.moveTo(hs.start.x, hs.start.y);
    ctx.lineTo(hs.end.x, hs.end.y);
    ctx.stroke();
    ctx.shadowBlur = 0;
    hs.stops.forEach((s) => {
      ctx.beginPath();
      ctx.arc(s.x, s.y, 6 * px, 0, Math.PI * 2);
      ctx.fillStyle = s.color;
      ctx.fill();
      ctx.lineWidth = 2 * px;
      ctx.strokeStyle = '#ffffff';
      ctx.stroke();
      ctx.lineWidth = 1 * px;
      ctx.strokeStyle = 'rgba(0,0,0,0.55)';
      ctx.beginPath();
      ctx.arc(s.x, s.y, 7.5 * px, 0, Math.PI * 2);
      ctx.stroke();
    });
    [hs.start, hs.end].forEach((pt, i) => {
      const r = (i === 0 ? 5 : 4) * px;
      ctx.fillStyle = '#ffffff';
      ctx.strokeStyle = 'rgba(0,0,0,0.7)';
      ctx.lineWidth = 1.5 * px;
      ctx.beginPath();
      ctx.rect(pt.x - r, pt.y - r, r * 2, r * 2);
      ctx.fill();
      ctx.stroke();
    });
    ctx.restore();
  };

  // ---- writes --------------------------------------------------------------
  const currentPaper = () => (Vectura.Paper ? Vectura.Paper.effective() : null);
  // One undo checkpoint per edit session (a drag, a click): opts.history true on the first write.
  const write = (gradient, opts = {}) => {
    const P = Vectura.Paper;
    const cur = currentPaper();
    if (!P || !cur) return null;
    const next = { ...cur };
    if (gradient) next.gradient = gradient; else delete next.gradient;
    const history = opts.history !== false;
    const app = state.app;
    if (app && typeof app.setProjectPaper === 'function') return app.setProjectPaper(next, { history });
    return P.setActive(next, { app, history, render: true });
  };

  // ---- pointer input (only while editing) -----------------------------------
  const worldOf = (renderer, e) => {
    const rect = renderer.canvas.getBoundingClientRect();
    return renderer.screenToWorld(e.clientX - rect.left, e.clientY - rect.top);
  };
  const tolMm = (renderer) => 9 / (renderer.scale || 1);

  const onDown = (e) => {
    const renderer = state.app && state.app.renderer;
    const sheet = sheetOf(renderer);
    const paper = currentPaper();
    if (!renderer || !sheet || !paper || !paper.gradient || (e.button != null && e.button !== 0)) return;
    const world = worldOf(renderer, e);
    const hs = handles(paper.gradient, sheet.w, sheet.h);
    const found = hit(hs, world.x, world.y, tolMm(renderer));
    if (!found) return;
    e.stopImmediatePropagation();
    if (e.cancelable) e.preventDefault();
    if (found.kind === 'line') {
      const next = addStopAt(paper.gradient, found.t);
      if (next) { write(next, { history: true }); renderer.draw(); }
      return;
    }
    state.drag = { kind: found.kind, index: found.index, started: false, id: e.pointerId };
  };
  const onDbl = (e) => {
    const renderer = state.app && state.app.renderer;
    const sheet = sheetOf(renderer);
    const paper = currentPaper();
    if (!renderer || !sheet || !paper || !paper.gradient) return;
    const world = worldOf(renderer, e);
    const found = hit(handles(paper.gradient, sheet.w, sheet.h), world.x, world.y, tolMm(renderer));
    if (found && found.kind === 'stop') {
      e.stopImmediatePropagation();
      const next = removeStop(paper.gradient, found.index);
      if (next) { write(next, { history: true }); renderer.draw(); }
    }
  };
  const onMove = (e) => {
    const d = state.drag;
    const renderer = state.app && state.app.renderer;
    const sheet = sheetOf(renderer);
    const paper = currentPaper();
    if (!d || !renderer || !sheet || !paper || !paper.gradient) return;
    const world = worldOf(renderer, e);
    const g = clone(paper.gradient);
    const L = cfg().LIMITS;
    const clampC = (v) => Math.min(L.coordMax, Math.max(L.coordMin, v));
    let next = null;
    if (d.kind === 'start') {
      // Moving the start keeps the end where it is (linear) or the radius fixed (radial: move the whole gradient).
      const nx = clampC(world.x / sheet.w); const ny = clampC(world.y / sheet.h);
      if (g.kind === 'radial') { g.x1 += nx - g.x0; g.y1 += ny - g.y0; }
      g.x0 = nx; g.y0 = ny;
      next = g;
    } else if (d.kind === 'end') {
      g.x1 = clampC(world.x / sheet.w); g.y1 = clampC(world.y / sheet.h);
      next = g;
    } else if (d.kind === 'stop') {
      const hs = handles(g, sheet.w, sheet.h);
      const t = projectT(hs, world.x, world.y);
      next = moveStop(g, d.index, t);
      d.index = Math.min(next.stops.length - 1, Math.max(0, next.stops.findIndex((st) => Math.abs(st.pos - Math.min(1, Math.max(0, t))) < 1e-9)));
    }
    const clean = norm(next);
    if (!clean) return;
    write(clean, { history: !d.started });
    d.started = true;
    renderer.draw();
  };
  // pointerup and pointercancel both end the drag: a cancelled touch (palm, OS gesture) must not leave a drag
  // armed that the next pointermove would continue.
  const onUp = () => { state.drag = null; };

  // Touch / pen: a long press on a stop removes it (the double-click path is mouse-only). The stop under the
  // finger resolves the hold; any drag the press started cancels it.
  const stopAt = (e) => {
    const renderer = state.app && state.app.renderer;
    const sheet = sheetOf(renderer);
    const paper = currentPaper();
    if (!renderer || !sheet || !paper || !paper.gradient) return null;
    const world = worldOf(renderer, e);
    const found = hit(handles(paper.gradient, sheet.w, sheet.h), world.x, world.y, tolMm(renderer));
    return found && found.kind === 'stop' ? found : null;
  };
  const holdResolve = (el, e) => {
    const found = stopAt(e);
    return found ? { key: `paper-stop:${found.index}`, anchorEl: el, popRing: true } : null;
  };
  const holdShouldYield = () => Boolean(state.drag && state.drag.started);
  const onHold = ({ key }) => {
    state.drag = null;
    const renderer = state.app && state.app.renderer;
    const paper = currentPaper();
    const index = Number(String(key).split(':')[1]);
    if (!renderer || !paper || !paper.gradient || !Number.isFinite(index)) return;
    const next = removeStop(paper.gradient, index);
    if (next) { write(next, { history: true }); renderer.draw(); }
  };

  const setEditing = (app, on) => {
    state.app = app || state.app;
    const canvas = state.app && state.app.renderer && state.app.renderer.canvas;
    const next = Boolean(on) && Boolean(canvas);
    if (next === state.editing) return state.editing;
    if (state.listeners && state.canvas) {
      if (typeof state.unbindHold === 'function') state.unbindHold();
      state.unbindHold = null;
      state.canvas.removeEventListener('pointerdown', onDown, true);
      state.canvas.removeEventListener('dblclick', onDbl, true);
      G.removeEventListener('pointermove', onMove);
      G.removeEventListener('pointerup', onUp);
      G.removeEventListener('pointercancel', onUp);
      state.listeners = null;
    }
    state.editing = next;
    state.drag = null;
    if (next) {
      state.canvas = canvas;
      // The hold binds first (capture): onDown stops immediate propagation on a handle, which would hide the press from it.
      const TH = Vectura.UI && Vectura.UI.TouchHold;
      if (TH && typeof TH.bind === 'function') {
        state.unbindHold = TH.bind(canvas, {
          selector: 'canvas', capture: true, pointerTypes: ['touch', 'pen'],
          resolve: holdResolve, shouldYield: holdShouldYield, onFire: onHold,
        });
      }
      canvas.addEventListener('pointerdown', onDown, true);
      canvas.addEventListener('dblclick', onDbl, true);
      G.addEventListener('pointermove', onMove);
      G.addEventListener('pointerup', onUp);
      G.addEventListener('pointercancel', onUp);
      state.listeners = true;
    }
    if (state.app && state.app.renderer && typeof state.app.renderer.draw === 'function') state.app.renderer.draw();
    return state.editing;
  };

  Vectura.PaperGradientEditor = {
    canvasGradient, paintSheet, draw, setEditing, isEditing,
    handles, hit, projectT, colorAt,
    addStopAt, removeStop, moveStop, setStopColor, reverse, fromPreset, withKind,
    write,
    // test hooks: drive the pointer path without a real PointerEvent
    _onDown: onDown, _onMove: onMove, _onUp: onUp, _onDbl: onDbl, _holdResolve: holdResolve, _onHold: onHold,
  };
})();
