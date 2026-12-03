/**
 * Vectura Studio - stroke-level selection and separate (wave 3, workflow lane).
 *
 * Pure helpers (no DOM): hit-testing and marquee tests over world-space stroke polylines, selection
 * updates, and `separate`, which lifts picked strokes out of a shape layer into a new plain path layer.
 *
 * Scope decision: only SHAPE layers (layers whose `sourcePaths` are the source of truth) can be
 * separated. A generated (algorithm) layer rebuilds its strokes from parameters on every regenerate,
 * so a stroke lifted from it would come back. The action is offered only where it is safe.
 *
 * A selection is a Map<layerId, Set<strokeIndex>> where the index points into `layer.sourcePaths`.
 *
 * Public API (window.Vectura.StrokeSelect): isSeparable, collectStrokes, hitTest, strokesInRect,
 * select, toggle, count, has, separate.
 */
(() => {
  const G = (typeof window !== 'undefined' ? window : globalThis);
  const Vectura = G.Vectura = G.Vectura || {};

  const isSeparable = (layer) => Boolean(layer && !layer.isGroup && layer.type === 'shape' && Array.isArray(layer.sourcePaths));

  /**
   * Flatten every visible, unlocked shape layer into world-space polylines.
   * `toWorld(layer, pt)` maps a source point to world (renderer.sourceToWorldPoint).
   */
  const collectStrokes = (layers, toWorld, isLocked) => {
    const out = [];
    (layers || []).forEach((layer) => {
      if (!isSeparable(layer) || !layer.visible) return;
      if (isLocked && isLocked(layer.id)) return;
      layer.sourcePaths.forEach((path, index) => {
        if (!Array.isArray(path) || path.length < 2) return;
        const points = path.map((pt) => toWorld(layer, pt));
        if (path.meta && path.meta.closed) points.push(points[0]);
        out.push({ layerId: layer.id, index, points });
      });
    });
    return out;
  };

  const distSqToSegment = (p, a, b) => {
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const lenSq = dx * dx + dy * dy;
    const t = lenSq < 1e-12 ? 0 : Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / lenSq));
    const ox = p.x - (a.x + t * dx);
    const oy = p.y - (a.y + t * dy);
    return ox * ox + oy * oy;
  };

  /** Nearest stroke within `tol` of `point`, or null. */
  const hitTest = (strokes, point, tol) => {
    let best = null;
    let bestSq = tol * tol;
    (strokes || []).forEach((s) => {
      for (let i = 0; i < s.points.length - 1; i++) {
        const d = distSqToSegment(point, s.points[i], s.points[i + 1]);
        if (d <= bestSq) { bestSq = d; best = s; }
      }
    });
    return best;
  };

  // Liang-Barsky: does segment a-b touch the rect?
  const segmentTouchesRect = (a, b, r) => {
    let t0 = 0;
    let t1 = 1;
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const clip = (p, q) => {
      if (p === 0) return q >= 0;
      const t = q / p;
      if (p < 0) { if (t > t1) return false; if (t > t0) t0 = t; } else { if (t < t0) return false; if (t < t1) t1 = t; }
      return true;
    };
    return clip(-dx, a.x - r.x) && clip(dx, r.x + r.w - a.x) && clip(-dy, a.y - r.y) && clip(dy, r.y + r.h - a.y);
  };

  /** Strokes that touch the marquee rect `{x, y, w, h}`. */
  const strokesInRect = (strokes, rect) => (strokes || []).filter((s) => {
    for (let i = 0; i < s.points.length - 1; i++) {
      if (segmentTouchesRect(s.points[i], s.points[i + 1], rect)) return true;
    }
    return false;
  });

  const cloneSel = (sel) => new Map(Array.from(sel || []).map(([k, v]) => [k, new Set(v)]));
  const has = (sel, s) => Boolean(sel && sel.get(s.layerId) && sel.get(s.layerId).has(s.index));
  const add = (sel, s) => { if (!sel.has(s.layerId)) sel.set(s.layerId, new Set()); sel.get(s.layerId).add(s.index); };
  const remove = (sel, s) => {
    const set = sel.get(s.layerId);
    if (!set) return;
    set.delete(s.index);
    if (!set.size) sel.delete(s.layerId);
  };

  /** Replace the selection with `list` (additive keeps the old selection and unions). */
  const select = (sel, list, additive = false) => {
    const next = additive ? cloneSel(sel) : new Map();
    (list || []).forEach((s) => add(next, s));
    return next;
  };

  /** Shift-click: flip one stroke. */
  const toggle = (sel, stroke) => {
    const next = cloneSel(sel);
    if (has(next, stroke)) remove(next, stroke); else add(next, stroke);
    return next;
  };

  const count = (sel) => Array.from(sel || []).reduce((n, [, set]) => n + set.size, 0);

  const clonePath = (path) => {
    const copy = path.map((pt) => ({ x: pt.x, y: pt.y }));
    if (path.meta) copy.meta = JSON.parse(JSON.stringify(path.meta));
    return copy;
  };

  const COPY_PARAMS = ['posX', 'posY', 'scaleX', 'scaleY', 'rotation', 'curves', 'smoothing', 'simplify', 'seed'];

  /**
   * Lift the selected strokes into one new plain shape layer per source layer, placed just above its
   * source, with the same pen, color, stroke style and transform (so nothing moves on the sheet).
   * Strokes leave the source layer's `sourcePaths`. A layer would be emptied when every stroke is
   * selected; that layer is skipped and reported in `skipped` (reason 'all').
   * Returns { created: Layer[], moved: number, skipped: [{layer, reason}] }.
   */
  const separate = (engine, selection, strings = {}) => {
    const Layer = Vectura.Layer;
    const created = [];
    const skipped = [];
    let moved = 0;
    Array.from(selection || []).forEach(([layerId, indices]) => {
      const source = engine.layers.find((l) => l.id === layerId);
      if (!isSeparable(source)) { skipped.push({ layer: source, reason: 'generated' }); return; }
      const picked = Array.from(indices).filter((i) => source.sourcePaths[i]).sort((a, b) => a - b);
      if (!picked.length) return;
      if (picked.length >= source.sourcePaths.length) { skipped.push({ layer: source, reason: 'all' }); return; }
      const id = Vectura.generateId();
      const baseName = strings.newLayerName ? strings.newLayerName(source.name) : `${source.name} strokes`;
      const name = typeof strings.uniqueName === 'function' ? strings.uniqueName(baseName, id) : baseName;
      const layer = new Layer(id, 'shape', name);
      COPY_PARAMS.forEach((k) => { if (source.params[k] !== undefined) layer.params[k] = source.params[k]; });
      layer.origin = { x: source.origin?.x ?? 0, y: source.origin?.y ?? 0 };
      layer.penId = source.penId;
      layer.color = source.color;
      layer.strokeWidth = source.strokeWidth;
      layer.lineCap = source.lineCap;
      layer.lineJoin = source.lineJoin;
      layer.miterLimit = source.miterLimit;
      layer.dash = source.dash ? JSON.parse(JSON.stringify(source.dash)) : layer.dash;
      layer.strokeAlign = source.strokeAlign ?? layer.strokeAlign;
      layer.parentId = source.parentId ?? null;
      layer.sourcePaths = picked.map((i) => clonePath(source.sourcePaths[i]));
      const drop = new Set(picked);
      source.sourcePaths = source.sourcePaths.filter((_, i) => !drop.has(i));
      const at = engine.layers.indexOf(source);
      engine.layers.splice(at + 1, 0, layer);
      engine.generate(source.id);
      engine.generate(layer.id);
      created.push(layer);
      moved += picked.length;
    });
    return { created, moved, skipped };
  };

  Vectura.StrokeSelect = { isSeparable, collectStrokes, hitTest, strokesInRect, select, toggle, count, has, separate };
})();
