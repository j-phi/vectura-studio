/**
 * FillsExt — glue between fill records and the guided-fill / pen-down modules.
 *
 *   FillsExt.run(fill, runBase, helpers) -> paths | null   (null = not ours; caller runs the normal path)
 *   FillsExt.notesFor(fillId)  -> [{control, message}]      (warnings from the last generation of that fill)
 *
 * `fill` is the generator argument built by PaintBucketOps.buildFillArg. Extra fields it may carry:
 *   guidePaths   resolved guide polylines (document space), from the chosen guide layer
 *   densityAt    (x, y) -> 0..1, the painted density influence map of the host layer
 * `helpers` are pattern.js internals: { getFillRegions, insetPolygon, polyArea }.
 * Pure otherwise; DOM-free.
 */
(function registerFillsExt(root) {
  'use strict';
  const Vectura = (root.Vectura = root.Vectura || {});
  const cfg = () => Vectura.FILLS_GUIDED_CONFIG || { PEN_DOWN_TYPES: ['hatch', 'guided'], DENSITY_SPACING_REF: 16, MAX_LINES: 6000, MAX_POINTS: 400000, PEN_DOWN_MAX_CHECKS: 6000000 };

  const notes = new Map();
  const NOTE_CAP = 200;
  const setNotes = (id, list) => {
    if (id == null) return;
    if (!list || !list.length) { notes.delete(id); return; }
    if (notes.size >= NOTE_CAP) notes.delete(notes.keys().next().value);
    notes.set(id, list.map((n) => ({ control: n.control, message: n.message })));
  };
  const notesFor = (id) => (notes.get(id) || []).slice();

  const on = (v) => v === true || v === 'on' || v === 'true' || v === 1;
  const num = (v, d) => (v !== null && v !== '' && v !== undefined && Number.isFinite(Number(v)) ? Number(v) : d);

  const wantsPenDown = (fill) => !!fill && on(fill.penDown) && cfg().PEN_DOWN_TYPES.includes(fill.fillType);
  const handles = (fill) => !!fill && (fill.fillType === 'guided' || wantsPenDown(fill));

  const spacingOf = (fill) => {
    // default 5 matches pattern.js (densityRaw fallback)
    const raw = Number.isFinite(fill.density) ? fill.density : 5;
    const ref = cfg().DENSITY_SPACING_REF;
    return raw > 0 ? ref / raw : ref;
  };

  const effectiveRegions = (fill, helpers, extraInset) => {
    const regions = helpers.getFillRegions(fill);
    const pad = num(fill.padding, 0) + (extraInset || 0);
    if (!(pad > 0)) return regions;
    return regions.map((r) => helpers.insetPolygon(r, helpers.polyArea(r) > 0 ? pad : -pad)).filter(Boolean);
  };

  const runGuided = (fill, helpers) => {
    const GF = Vectura.GuidedFill;
    if (!GF) return [];
    const inset = on(fill.penDown) ? Math.max(0, num(fill.penDownInset, 0)) : 0;
    const regions = effectiveRegions(fill, helpers, inset);
    if (!regions.length) return [];
    const spacingMm = spacingOf(fill);
    const style = fill.guidedStyle || 'engraving';
    const guides = Array.isArray(fill.guidePaths) ? fill.guidePaths : [];
    const out = GF.generate(regions, {
      spacingMm,
      angleDeg: num(fill.angle, 45),
      style,
      guides,
      guideReachMm: num(fill.guideReach, 30),
      guideStrength: num(fill.guideStrength, 1),
      densityAt: typeof fill.densityAt === 'function' ? fill.densityAt : null,
      densityTighten: num(fill.guideTighten, 0.6),
      waviness: num(fill.guideWaviness, 0.5),
      seed: num(fill.guideSeed, 1),
      penWidthMm: num(fill.penWidth, 0.3),
      maxLines: cfg().MAX_LINES,
      maxPoints: cfg().MAX_POINTS,
    });
    const list = (out.notes || []).slice();
    if (!guides.length) list.push({ control: 'Guide layer', message: 'No guide curves yet: choose a Guide layer to bend the lines toward it. Until then the lines follow the base Angle.' });
    setNotes(fill.id, list);
    return out;
  };

  const run = (fill, runBase, helpers) => {
    if (!handles(fill)) return null;
    let paths;
    if (fill.fillType === 'guided') {
      paths = runGuided(fill, helpers);
    } else {
      const inset = Math.max(0, num(fill.penDownInset, 0));
      paths = runBase(inset > 0 ? { ...fill, padding: num(fill.padding, 0) + inset } : fill);
      setNotes(fill.id, []);
    }
    if (!wantsPenDown(fill) || !Vectura.PenDown) return paths;
    const regions = effectiveRegions(fill, helpers, 0);
    // The spacing the generator really used (guided fill raises it to meet its point budget).
    const usedSpacing = paths && paths.stats && Number.isFinite(paths.stats.spacingMm) && paths.stats.spacingMm > 0 ? paths.stats.spacingMm : 0;
    const spacing = usedSpacing || spacingOf(fill);
    const joined = Vectura.PenDown.join(paths, regions, {
      spacing,
      maxLinkMm: spacing * 3 + num(fill.penDownInset, 0) * 2,
      round: on(fill.penDownRound),
      outline: on(fill.penDownOutline),
      maxWork: cfg().PEN_DOWN_MAX_CHECKS,
    });
    if (joined.stats && joined.stats.budgetHit) {
      setNotes(fill.id, notesFor(fill.id).concat([{ control: 'Pen down', message: 'Pen down stopped joining rows early to keep the app responsive: the shape has too many edges for the number of rows. Lower Density, or simplify the shape, to join every row.' }]));
    }
    return joined;
  };

  Vectura.FillsExt = { run, handles, wantsPenDown, notesFor, setNotes, spacingOf };
  if (typeof module !== 'undefined' && module.exports) module.exports = Vectura.FillsExt;
}(typeof window !== 'undefined' ? window : globalThis));
