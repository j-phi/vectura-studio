/**
 * FillHandles (w3-fills-a): on-canvas handles for the active Paint Bucket batch.
 *
 *   - the fill centre (concentric, rays, Hilbert, chords, octagram, scribble line; and the shared lattice anchor)
 *   - the fade axis (start and end point) when Fade is on
 *
 * The renderer calls three small hooks (all marked w3-fills-a): draw(renderer), begin(renderer, world, e),
 * move(renderer, e) and end(renderer, e). A drag writes the new point to every fill of the batch, then loads the
 * first record into the bucket panel so later slider changes keep the point (the panel retargets the batch from
 * its own params). The centre may sit outside the shape. Pure geometry helpers (`handlesFor`) are DOM-free.
 */
(function registerFillHandles(root) {
  'use strict';
  const Vectura = (root.Vectura = root.Vectura || {});
  const HIT_PX = 11;

  const batchRecords = (renderer) => {
    const engine = renderer && renderer.engine;
    const refs = renderer && renderer.lastPaintedFillRefs;
    if (!engine || !Array.isArray(refs) || !refs.length) return [];
    const out = [];
    refs.forEach((ref) => {
      const layer = (engine.layers || []).find((l) => l && l.id === ref.layerId);
      const rec = layer && Array.isArray(layer.fills) ? layer.fills.find((f) => f && f.id === ref.fillId) : null;
      if (rec && rec.region) out.push({ layer, rec });
    });
    return out;
  };

  const regionsOf = (rec) => (rec.innerRegion ? [rec.region, rec.innerRegion] : [rec.region]);

  /** Handle list for the first record of a batch: [{ kind, x, y }]. */
  const handlesFor = (rec) => {
    const W = Vectura.FillsW3A;
    if (!W || !rec) return [];
    const regions = regionsOf(rec);
    const out = [];
    if (W.usesCenter(rec)) {
      const c = W.resolveCenter(rec, regions);
      out.push({ kind: 'center', x: c.x, y: c.y });
    }
    if (W.usesFade(rec)) {
      const a = W.resolveAxis(rec, regions);
      out.push({ kind: 'fadeA', x: a.ax, y: a.ay }, { kind: 'fadeB', x: a.bx, y: a.by });
    }
    return out;
  };

  const state = { dragging: null };

  const activeHandles = (renderer) => {
    if (!renderer || renderer.activeTool !== 'fill') return { recs: [], handles: [] };
    const recs = batchRecords(renderer);
    return { recs, handles: recs.length ? handlesFor(recs[0].rec) : [] };
  };

  const draw = (renderer) => {
    const { handles } = activeHandles(renderer);
    if (!handles.length) return;
    const ctx = renderer.ctx;
    const k = 1 / (renderer.scale || 1);
    ctx.save();
    ctx.lineWidth = 1.5 * k;
    ctx.setLineDash([]);
    const a = handles.find((h) => h.kind === 'fadeA');
    const b = handles.find((h) => h.kind === 'fadeB');
    if (a && b) {
      ctx.strokeStyle = 'rgba(14,116,144,0.9)';
      ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
      const ang = Math.atan2(b.y - a.y, b.x - a.x);
      const hs = 9 * k;
      ctx.beginPath();
      ctx.moveTo(b.x, b.y);
      ctx.lineTo(b.x - Math.cos(ang - 0.45) * hs, b.y - Math.sin(ang - 0.45) * hs);
      ctx.moveTo(b.x, b.y);
      ctx.lineTo(b.x - Math.cos(ang + 0.45) * hs, b.y - Math.sin(ang + 0.45) * hs);
      ctx.stroke();
    }
    handles.forEach((h) => {
      ctx.beginPath();
      if (h.kind === 'center') {
        const r = 7 * k;
        ctx.fillStyle = 'rgba(255,255,255,0.95)';
        ctx.strokeStyle = 'rgba(34,197,94,1)';
        ctx.arc(h.x, h.y, r, 0, Math.PI * 2);
        ctx.fill(); ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(h.x - r * 1.5, h.y); ctx.lineTo(h.x + r * 1.5, h.y);
        ctx.moveTo(h.x, h.y - r * 1.5); ctx.lineTo(h.x, h.y + r * 1.5);
        ctx.stroke();
      } else {
        ctx.fillStyle = h.kind === 'fadeA' ? 'rgba(14,116,144,1)' : 'rgba(255,255,255,0.95)';
        ctx.strokeStyle = 'rgba(14,116,144,1)';
        ctx.arc(h.x, h.y, 5.5 * k, 0, Math.PI * 2);
        ctx.fill(); ctx.stroke();
      }
    });
    ctx.restore();
  };

  const hit = (renderer, world) => {
    const { recs, handles } = activeHandles(renderer);
    if (!handles.length) return null;
    const tol = HIT_PX / (renderer.scale || 1);
    let best = null; let bestD = tol;
    handles.forEach((h) => {
      const d = Math.hypot(h.x - world.x, h.y - world.y);
      if (d <= bestD) { best = h; bestD = d; }
    });
    return best ? { handle: best, recs } : null;
  };

  const begin = (renderer, world, e) => {
    if (!e || (e.button !== undefined && e.button !== 0)) return false;
    const found = hit(renderer, world);
    if (!found) return false;
    renderer.app?.pushHistory?.();
    state.dragging = { kind: found.handle.kind, recs: found.recs, pointerId: e.pointerId, moved: false };
    renderer.hideFillLoupe?.();
    return true;
  };

  const writeTo = (recs, kind, world) => {
    recs.forEach(({ rec }) => {
      if (kind === 'center') { rec.centerX = world.x; rec.centerY = world.y; return; }
      // The first drag of one end pins the other end at its resolved default so the axis stays valid.
      const W = Vectura.FillsW3A;
      const ax = W.resolveAxis(rec, regionsOf(rec));
      rec.fadeAx = ax.ax; rec.fadeAy = ax.ay; rec.fadeBx = ax.bx; rec.fadeBy = ax.by;
      if (kind === 'fadeA') { rec.fadeAx = world.x; rec.fadeAy = world.y; } else { rec.fadeBx = world.x; rec.fadeBy = world.y; }
    });
  };

  const move = (renderer, e) => {
    const d = state.dragging;
    if (!d) return false;
    const rect = renderer.canvas.getBoundingClientRect();
    const world = renderer.screenToWorld(e.clientX - rect.left, e.clientY - rect.top);
    writeTo(d.recs, d.kind, world);
    d.moved = true;
    renderer.engine?.computeAllDisplayGeometry?.();
    renderer.draw();
    if (e.cancelable) e.preventDefault();
    return true;
  };

  const end = (renderer) => {
    const d = state.dragging;
    if (!d) return false;
    state.dragging = null;
    if (d.moved && d.recs.length) {
      renderer.app?.paintBucketPanel?.loadParamsFromFill?.(d.recs[0].rec);
      renderer.app?.persistPreferencesDebounced?.();
    }
    renderer.draw();
    return true;
  };

  Vectura.FillHandles = {
    get dragging() { return state.dragging; },
    handlesFor, draw, begin, move, end, hit,
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = Vectura.FillHandles;
}(typeof window !== 'undefined' ? window : globalThis));
