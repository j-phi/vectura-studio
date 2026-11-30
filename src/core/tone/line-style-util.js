/**
 * ToneLineUtil — small shared helpers for the line-based ToneStyles (hatch wrapper, cross-hatch,
 * waves, contour). Pure; no DOM. Registers `Vectura.ToneLineUtil`.
 */
(function registerToneLineUtil(root) {
  'use strict';

  const Vectura = (root.Vectura = root.Vectura || {});
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const num = (v, d) => (v !== null && v !== undefined && v !== '' && Number.isFinite(Number(v)) ? Number(v) : d);

  /** Rectangle {x0,y0,x1,y1} of a ToneMap-like object. */
  const rectOf = (tone) => ({
    x0: tone.x0, y0: tone.y0, x1: tone.x0 + tone.widthMm, y1: tone.y0 + tone.heightMm,
  });

  /** A view of `tone` whose coverage is remapped (same geometry; sample() replaced). */
  const mapTone = (tone, fn) => {
    const view = Object.create(tone);
    view.sample = (x, y) => fn(tone.sample(x, y), x, y);
    return view;
  };

  /** Attach named-control notes to a path list (non-enumerable so arrays stay plain). */
  const addNote = (paths, control, message) => {
    if (!paths.notes) Object.defineProperty(paths, 'notes', { value: [], enumerable: false, writable: true });
    paths.notes.push({ control, message });
  };

  const polyLength = (path) => {
    let s = 0;
    for (let i = 1; i < path.length; i++) s += Math.hypot(path[i].x - path[i - 1].x, path[i].y - path[i - 1].y);
    return s;
  };

  Vectura.ToneLineUtil = { clamp, num, rectOf, mapTone, addNote, polyLength };
  if (typeof module !== 'undefined' && module.exports) module.exports = Vectura.ToneLineUtil;
}(typeof window !== 'undefined' ? window : globalThis));
