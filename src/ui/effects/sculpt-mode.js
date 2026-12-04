/*
 * Vectura Studio - Sculpt gesture mode on the canvas (wave 4, lane effects). Vectura.SculptMode.
 *
 * While the mode is on, a drag on the canvas paints one brush stroke into the selected Sculpt effect
 * (params.strokes). The stroke previews live and commits as one undo step on release. Esc leaves the mode
 * (and drops a stroke in progress). The renderer only asks this module two questions (down and hover);
 * move and release arrive through Vectura.EffectOverlays.drag, which this module wraps once, and the brush ring
 * is drawn by wrapping EffectOverlays.draw. Nothing else in the renderer knows about it.
 */
(() => {
  const Vectura = (window.Vectura = window.Vectura || {});
  const T = () => (Vectura.EFFECTS_CONFIG && Vectura.EFFECTS_CONFIG.sculpt) || {};
  const num = (v, d = 0) => (Number.isFinite(Number(v)) ? Number(v) : d);

  const st = { active: false, ownerId: null, effectId: null, renderer: null, stroke: null, hover: null, patched: false };
  const EO = () => Vectura.EffectOverlays || null;
  const notify = () => { try { window.dispatchEvent(new CustomEvent('vectura:sculpt-mode', { detail: { active: st.active, ownerId: st.ownerId, effectId: st.effectId } })); } catch (_e) { /* no DOM */ } };
  const redraw = () => { const r = st.renderer; if (r && typeof r.draw === 'function') r.draw(); };

  const target = (renderer) => {
    const eo = EO();
    const t = eo && eo.resolveTarget ? eo.resolveTarget(renderer) : null;
    if (!t || t.effect.type !== 'sculpt' || t.owner.id !== st.ownerId || t.effect.id !== st.effectId) return null;
    if (t.effect.locked || t.owner.locked) return null;
    return t;
  };

  const setStrokes = (t, strokes, opts) => t.cmds.editParams(st.ownerId, st.effectId, (params) => { params.strokes = strokes; return undefined; }, opts);

  const patch = () => {
    const eo = EO();
    if (st.patched || !eo) return;
    st.patched = true;
    const baseDrag = eo.drag;
    eo.drag = (renderer, handle, docPt, phase) => (st.stroke ? moveOrEnd(renderer, docPt, phase) : baseDrag(renderer, handle, docPt, phase));
    const baseCancel = eo.cancel;
    eo.cancel = (renderer) => (st.stroke ? (cancelStroke(renderer), true) : baseCancel(renderer));
    const baseDraw = eo.draw;
    eo.draw = (renderer, c) => {
      baseDraw(renderer, c);
      if (!st.active || !st.hover || renderer !== st.renderer) return;
      const t = target(renderer);
      if (!t) return;
      const ctx2d = c || renderer.ctx;
      const px = 1 / (renderer.scale || 1);
      const p = st.stroke ? st.stroke.params : t.effect.params;
      const r = Math.max(1, num(p.radius, 25));
      ctx2d.save();
      ctx2d.lineWidth = 1.25 * px;
      ctx2d.strokeStyle = 'rgba(120,120,255,0.9)';
      ctx2d.beginPath(); ctx2d.arc(st.hover.x, st.hover.y, r, 0, Math.PI * 2); ctx2d.stroke();
      ctx2d.globalAlpha = 0.5;
      ctx2d.beginPath(); ctx2d.arc(st.hover.x, st.hover.y, r * 0.5, 0, Math.PI * 2); ctx2d.stroke();
      ctx2d.restore();
    };
  };

  const start = (ownerId, effectId, renderer) => {
    const app = window.app || Vectura.app;
    st.renderer = renderer || (app && app.renderer) || st.renderer;
    patch();
    st.active = true; st.ownerId = ownerId; st.effectId = effectId; st.stroke = null; st.hover = null;
    notify();
    redraw();
    return true;
  };
  const stop = () => {
    if (!st.active) return false;
    if (st.stroke) cancelStroke(st.renderer);
    st.active = false; st.stroke = null; st.hover = null;
    notify();
    redraw();
    return true;
  };

  // Called by the renderer on pointer down. True when this module took the gesture.
  const down = (renderer, world, e) => {
    if (!st.active) return false;
    st.renderer = renderer;
    const t = target(renderer);
    if (!t) { stop(); return false; }
    const local = t.frame.toLocal(world);
    const anchor = t.ctx.anchor || { x: 0, y: 0 };
    const p = t.effect.params;
    st.stroke = {
      params: { ...p },
      base: (Array.isArray(p.strokes) ? p.strokes : []).slice(),
      pts: [[local.x - anchor.x, local.y - anchor.y]],
      last: local,
      dir: Vectura.InputModifiers.readModifiers(e).shift ? -1 : 1,
      key: `sculpt:${st.ownerId}:${st.effectId}:${Date.now()}`,
      moved: false,
    };
    st.hover = { x: world.x, y: world.y };
    return true;
  };

  const current = (s = st.stroke) => {
    const S = Vectura.Sculpt;
    const stroke = { tool: s.params.tool, radius: s.params.radius, strength: s.params.strength, dir: s.dir, pts: s.pts };
    return S ? S.addStroke(s.base, stroke) : s.base;
  };

  function moveOrEnd(renderer, docPt, phase) {
    const t = target(renderer);
    const s = st.stroke;
    if (!t) { st.stroke = null; return false; }
    st.hover = { x: docPt.x, y: docPt.y };
    if (phase === 'move') {
      const local = t.frame.toLocal(docPt);
      const anchor = t.ctx.anchor || { x: 0, y: 0 };
      const minGap = num(T().minSpacingMm, 0.8);
      if (Math.hypot(local.x - s.last.x, local.y - s.last.y) >= minGap) {
        s.pts.push([local.x - anchor.x, local.y - anchor.y]);
        s.last = local;
        s.moved = true;
        setStrokes(t, current(), { preview: true, gestureKey: s.key });
        try { window.dispatchEvent(new CustomEvent('vectura:effect-live', { detail: { ownerId: st.ownerId, effectId: st.effectId } })); } catch (_e) { /* ignore */ }
      } else redraw();
      return true;
    }
    if (phase === 'end') {
      st.stroke = null;
      setStrokes(t, current(s), { preview: false, gestureKey: s.key });
      redraw();
      return true;
    }
    return false;
  }

  function cancelStroke(renderer) {
    const s = st.stroke;
    st.stroke = null;
    if (!s) return;
    const t = renderer ? target(renderer) : null;
    if (t && s.moved) setStrokes(t, s.base, { preview: false, gestureKey: s.key });
    redraw();
  }

  const hover = (renderer, world) => {
    if (!st.active) return false;
    st.renderer = renderer;
    st.hover = { x: world.x, y: world.y };
    redraw();
    return true;
  };

  try {
    window.addEventListener('keydown', (e) => {
      if (e.key !== 'Escape' || !st.active) return;
      e.stopPropagation();
      stop();
    }, true);
  } catch (_e) { /* no DOM */ }

  Vectura.SculptMode = {
    start, stop, down, hover,
    get active() { return st.active; },
    get ownerId() { return st.ownerId; },
    get effectId() { return st.effectId; },
    get drawing() { return !!st.stroke; },
    // test hooks
    _moveOrEnd: (renderer, pt, phase) => moveOrEnd(renderer, pt, phase),
  };
})();
