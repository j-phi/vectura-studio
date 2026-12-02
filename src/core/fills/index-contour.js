/**
 * IndexContour — shared helper that tags contour paths with a pen and a role so every Nth contour (the
 * "index" contour of a topographic map) plots with a second pen, plus an optional coastline.
 *
 *   IndexContour.apply(paths, { every, penSlot, coastPenSlot, pens })  -> paths (same array, tagged in place)
 *   IndexContour.penIdForSlot(slot, pens) -> pen id | null  (0 = same pen, N = the Nth pen in the Pens list)
 *
 * Contour producers tag each path with `meta.level` (0 = first contour). Level k is an index contour when
 * (k + 1) % every === 0 (every = 5 -> the 5th, 10th, ...). Paths with `meta.role === 'coast'` are the
 * sea-level line. Tagged paths get `meta.role` ('index' | 'coast') and, when a pen is chosen, `meta.penId`
 * (the same per-path pen override Pen Fill and the export bucket by). Pure and DOM-free.
 */
(function registerIndexContour(root) {
  'use strict';
  const Vectura = (root.Vectura = root.Vectura || {});

  const penIdForSlot = (slot, pens) => {
    const n = Math.floor(Number(slot));
    const list = Array.isArray(pens) ? pens : (Vectura.SETTINGS && Vectura.SETTINGS.pens) || [];
    if (!Number.isFinite(n) || n < 1 || n > list.length) return null;
    const pen = list[n - 1];
    return pen && pen.id != null ? pen.id : null;
  };

  const tag = (path, role, penId) => {
    if (!path.meta || typeof path.meta !== 'object') path.meta = {};
    path.meta.role = role;
    if (penId) path.meta.penId = penId;
  };

  const apply = (paths, options = {}) => {
    if (!Array.isArray(paths)) return paths;
    const every = Math.floor(Number(options.every));
    const indexPen = penIdForSlot(options.penSlot, options.pens);
    const coastSlot = options.coastPenSlot != null ? options.coastPenSlot : options.penSlot;
    const coastPen = penIdForSlot(coastSlot, options.pens);
    let indexCount = 0; let coastCount = 0;
    paths.forEach((path) => {
      if (!Array.isArray(path)) return;
      const meta = path.meta || {};
      if (meta.role === 'coast') { tag(path, 'coast', coastPen); coastCount += 1; return; }
      if (!(every >= 1) || !Number.isFinite(meta.level)) return;
      if ((meta.level + 1) % every === 0) { tag(path, 'index', indexPen); indexCount += 1; }
    });
    Object.defineProperty(paths, 'indexStats', { value: { index: indexCount, coast: coastCount }, enumerable: false, configurable: true, writable: true });
    return paths;
  };

  Vectura.IndexContour = { apply, penIdForSlot };
  if (typeof module !== 'undefined' && module.exports) module.exports = Vectura.IndexContour;
}(typeof window !== 'undefined' ? window : globalThis));
