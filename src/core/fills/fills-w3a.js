/**
 * FillsW3A (w3-fills-a): glue between fill records and the fade, 2D-style and lattice modules.
 *
 *   FillsW3A.handles(fill)                          -> boolean (the caller then runs `run`)
 *   FillsW3A.run(fill, runBase, helpers)            -> paths
 *   FillsW3A.resolveCenter(fill, regions)           -> { x, y, explicit }
 *   FillsW3A.resolveAxis(fill, regions)             -> { ax, ay, bx, by, explicit }
 *   FillsW3A.usesCenter(fill) / usesFade(fill)      -> boolean (UI handles use these)
 *
 * `runBase(fill)` runs the ordinary generator for a fill (it must skip this module: the caller marks the fill
 * with `_w3skip`). `helpers` are pattern.js internals: { getFillRegions, insetPolygon, polyArea,
 * clipPolylineToComposite }. Notes (budget and cap messages) are stored with `FillsExt.setNotes(fillId, ...)`
 * so the Paint Bucket hint shows them. Every fill that sets none of the new options is untouched.
 */
(function registerFillsW3A(root) {
  'use strict';
  const Vectura = (root.Vectura = root.Vectura || {});
  const cfg = () => Vectura.FILLS_W3A_CONFIG || { TYPE_OPTIONS: [], CENTRE_TYPES: [], LATTICE_TYPES: [], MAX_PATHS: 6000, MAX_POINTS: 300000, MAX_STIPPLE: 20000, HILBERT_MAX_ORDER: 8, WAVE_CAP_MARGIN: 0.96, FADE_MAX_SAMPLES: 600000 };
  const on = (v) => v === true || v === 'on' || v === 'true' || v === 1;
  const num = (v, d) => (v !== null && v !== '' && v !== undefined && Number.isFinite(Number(v)) ? Number(v) : d);
  const fin = (v) => v !== null && v !== '' && v !== undefined && Number.isFinite(Number(v));

  const NEW_TYPES = () => new Set(cfg().TYPE_OPTIONS.map((o) => o.value));
  const isNewType = (fill) => !!fill && NEW_TYPES().has(fill.fillType);
  const HATCH_OFFSETS = {
    hatch: (n) => { const k = Math.max(1, Math.min(3, Math.round(n) || 1)); return k === 1 ? [0] : k === 2 ? [0, 90] : [0, 60, 120]; },
    vhatch: () => [90], dhatch45: () => [45], dhatch135: () => [135], crosshatch: () => [0, 90], xcrosshatch: () => [45, 135],
  };
  const usesFade = (fill) => !!fill && on(fill.fadeOn);
  const usesCenter = (fill) => !!fill && (cfg().CENTRE_TYPES.includes(fill.fillType) || (on(fill.sameCentre) && cfg().LATTICE_TYPES.includes(fill.fillType)));
  const wantsLattice = (fill) => !!fill && on(fill.sameCentre) && Object.prototype.hasOwnProperty.call(HATCH_OFFSETS, fill.fillType);

  const handles = (fill) => !!fill && !fill._w3skip && (isNewType(fill) || usesFade(fill) || wantsLattice(fill));

  const bboxCentre = (regions) => {
    let minX = Infinity; let minY = Infinity; let maxX = -Infinity; let maxY = -Infinity;
    for (const poly of regions || []) for (const p of poly) {
      if (p.x < minX) minX = p.x; if (p.x > maxX) maxX = p.x;
      if (p.y < minY) minY = p.y; if (p.y > maxY) maxY = p.y;
    }
    if (!Number.isFinite(minX)) return { x: 0, y: 0, minX: 0, maxX: 0, minY: 0, maxY: 0 };
    return { x: (minX + maxX) / 2, y: (minY + maxY) / 2, minX, maxX, minY, maxY };
  };

  const docCentre = () => {
    const engine = Vectura.app?.engine || (typeof window !== 'undefined' ? window.app?.engine : null);
    const prof = engine && engine.currentProfile;
    if (prof && Number.isFinite(prof.width) && Number.isFinite(prof.height)) return { x: prof.width / 2, y: prof.height / 2 };
    return null;
  };

  const resolveCenter = (fill, regions) => {
    if (fin(fill.centerX) && fin(fill.centerY)) return { x: Number(fill.centerX), y: Number(fill.centerY), explicit: true };
    if (on(fill.sameCentre)) {
      const d = docCentre();
      if (d) return { x: d.x, y: d.y, explicit: false };
    }
    const b = bboxCentre(regions);
    return { x: b.x, y: b.y, explicit: false };
  };

  const resolveAxis = (fill, regions) => {
    if (fin(fill.fadeAx) && fin(fill.fadeAy) && fin(fill.fadeBx) && fin(fill.fadeBy)) {
      return { ax: Number(fill.fadeAx), ay: Number(fill.fadeAy), bx: Number(fill.fadeBx), by: Number(fill.fadeBy), explicit: true };
    }
    const b = bboxCentre(regions);
    return { ax: b.minX, ay: b.y, bx: b.maxX, by: b.y, explicit: false };
  };

  const effectiveRegions = (fill, helpers) => {
    const regions = helpers.getFillRegions(fill);
    const pad = num(fill.padding, 0);
    if (!(pad > 0)) return regions;
    return regions.map((r) => helpers.insetPolygon(r, helpers.polyArea(r) > 0 ? pad : -pad)).filter(Boolean);
  };

  const spacingOf = (fill) => {
    const raw = Number.isFinite(fill.density) ? fill.density : 5;
    return raw > 0 ? 16 / raw : 16;
  };

  const saveNotes = (fill, list) => {
    const ext = Vectura.FillsExt;
    if (ext && ext.setNotes && fill.id != null) ext.setNotes(fill.id, list);
  };

  const run2D = (fill, helpers, notesOut) => {
    const F2 = Vectura.Fills2D;
    if (!F2) return [];
    const regions = effectiveRegions(fill, helpers);
    if (!regions.length) return [];
    const centre = resolveCenter(fill, regions);
    const spacing = spacingOf(fill);
    const angleDeg = num(fill.angle, 0);
    let anchorY = 0;
    if (on(fill.sameCentre)) {
      const a = angleDeg * Math.PI / 180;
      anchorY = -centre.x * Math.sin(a) + centre.y * Math.cos(a);
    }
    const out = F2.generate(fill.fillType, {
      regions, spacing, cx: centre.x, cy: centre.y, angleDeg, seed: num(fill.shapeSeed, 1),
      params: fill, fill, anchorY, penWidthMm: num(fill.penWidth, 0.3), cfg: cfg(),
      clip: (pts, regs) => helpers.clipPolylineToComposite(pts, regs),
    });
    (out.notes || []).forEach((n) => notesOut.push(n));
    return out;
  };

  const runLattice = (fill, runBase, helpers) => {
    const regions = helpers.getFillRegions(fill);
    const centre = resolveCenter(fill, regions);
    const offsets = HATCH_OFFSETS[fill.fillType](fill.lineCount);
    const baseAngle = num(fill.angle, 0);
    const out = [];
    for (const o of offsets) {
      const th = (baseAngle + o) * Math.PI / 180;
      const ry = -centre.x * Math.sin(th) + centre.y * Math.cos(th);
      const sx = -ry * Math.sin(th); const sy = ry * Math.cos(th);
      const part = runBase({ ...fill, fillType: 'hatch', lineCount: 1, angle: baseAngle + o, shiftX: num(fill.shiftX, 0) + sx, shiftY: num(fill.shiftY, 0) + sy });
      for (const p of part) out.push(p);
    }
    return out;
  };

  const run = (fill, runBase, helpers) => {
    const notes = [];
    let paths;
    const base = (f) => runBase({ ...f, _w3skip: true });
    if (isNewType(fill)) paths = run2D(fill, helpers, notes);
    else if (wantsLattice(fill)) paths = runLattice(fill, base, helpers);
    else paths = base(fill);
    if (usesFade(fill) && Vectura.FadeFill && paths && paths.length) {
      const regions = helpers.getFillRegions(fill);
      const ax = resolveAxis(fill, regions);
      const sp = spacingOf(fill);
      const faded = Vectura.FadeFill.apply(paths, {
        ax: ax.ax, ay: ax.ay, bx: ax.bx, by: ax.by,
        start: num(fill.fadeStart, 100), end: num(fill.fadeEnd, 0), bias: num(fill.fadeBias, 0),
        stepMm: Math.max(0.25, sp / 4), maxSamples: cfg().FADE_MAX_SAMPLES,
      });
      if (faded.stats && faded.stats.capped) notes.push({ control: 'Density', message: 'Fade stopped early to keep the shape fast: too many line pieces. Lower Density to fade every line.' });
      paths = faded;
    }
    if (notes.length || isNewType(fill)) saveNotes(fill, notes);
    return paths;
  };

  Vectura.FillsW3A = { handles, run, resolveCenter, resolveAxis, usesCenter, usesFade, isNewType, wantsLattice, bboxCentre, spacingOf };
  if (typeof module !== 'undefined' && module.exports) module.exports = Vectura.FillsW3A;
}(typeof window !== 'undefined' ? window : globalThis));
