/* ============================================================================
 * Vectura Studio - broad-nib (parallel pen) lettering helpers  [w3-lettering]
 * ----------------------------------------------------------------------------
 * A flat nib is a short straight edge held at a fixed angle to the paper. It draws
 * a line as wide as the edge when it moves across the edge and as a hairline when
 * it moves along it. The plotted output stays the single centreline; this module
 * is the pure geometry used to PREVIEW what the nib lays down, plus the param
 * helpers the text layer and panel share. No DOM, no canvas, no engine state.
 *
 *   Vectura.TextNib.read(params)               -> { on, width, angle, preview, follow, capNibs }
 *   Vectura.TextNib.thickness(dx, dy, w, deg)  -> stroke width (mm) for a move (dx, dy), y-down
 *   Vectura.TextNib.sweepPolygons(path, w, deg)-> quads (one per segment) + one hairline bar
 *   Vectura.TextNib.capHeightFor(width, nibs)  -> cap height (mm) that is `nibs` nib widths
 *   Vectura.TextNib.specimenPaths(w, deg)      -> fan of test strokes (every 15 degrees)
 *   Vectura.TextNib.drawPolygons(ctx, polys)   -> fill the sweep polygons on a 2D context
 * ========================================================================== */
(function () {
  'use strict';
  const Vectura = (window.Vectura = window.Vectura || {});

  const D2R = Math.PI / 180;
  const fin = (v, d) => (typeof v === 'number' && Number.isFinite(v) ? v : d);
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

  const read = (p) => {
    const q = p || {};
    return {
      on: q.broadNib === true,
      width: clamp(fin(q.nibWidth, 2), 0.1, 40),
      angle: fin(q.nibAngle, 40),
      preview: q.nibPreview !== false,
      follow: q.nibSizeFollow === true,
      capNibs: clamp(fin(q.nibCapNibs, 7), 2, 20),
    };
  };

  // Nib edge as a unit vector in y-down screen space: the angle is measured counter-clockwise
  // from the horizontal, as calligraphers state it (a 40 degree nib rises to the right).
  const edge = (deg) => ({ x: Math.cos(deg * D2R), y: -Math.sin(deg * D2R) });

  const thickness = (dx, dy, width, deg) => {
    const len = Math.hypot(dx, dy);
    if (!(len > 1e-12)) return 0;
    const u = edge(deg);
    return width * Math.abs(dx * u.y - dy * u.x) / len;
  };

  const capHeightFor = (width, nibs) => clamp(fin(width, 2), 0.1, 40) * clamp(fin(nibs, 7), 2, 20);

  // One parallelogram per segment: both ends carry the nib edge (+/- half width).
  // The bar at the first vertex is the nib touching down (also covers a one-point dot).
  const sweepPolygons = (path, width, deg) => {
    if (!Array.isArray(path) || !path.length) return [];
    const h = clamp(fin(width, 2), 0.1, 40) / 2;
    const u = edge(deg);
    const ox = u.x * h; const oy = u.y * h;
    const out = [[{ x: path[0].x - ox, y: path[0].y - oy }, { x: path[0].x + ox, y: path[0].y + oy }]];
    for (let i = 1; i < path.length; i += 1) {
      const a = path[i - 1]; const b = path[i];
      out.push([
        { x: a.x - ox, y: a.y - oy }, { x: a.x + ox, y: a.y + oy },
        { x: b.x + ox, y: b.y + oy }, { x: b.x - ox, y: b.y - oy },
      ]);
    }
    return out;
  };

  const specimenPaths = (width, deg) => {
    const len = clamp(fin(width, 2), 0.1, 40) * 6;
    const strokes = [];
    for (let a = 0; a < 180; a += 15) {
      const d = edge(a);
      strokes.push({
        angle: a,
        thickness: thickness(d.x, d.y, width, deg),
        path: [{ x: -d.x * len / 2, y: -d.y * len / 2 }, { x: d.x * len / 2, y: d.y * len / 2 }],
      });
    }
    return strokes;
  };

  const drawPolygons = (ctx, polys, hairline) => {
    if (!ctx || !Array.isArray(polys)) return;
    ctx.beginPath();
    polys.forEach((poly) => {
      if (poly.length < 2) return;
      ctx.moveTo(poly[0].x, poly[0].y);
      for (let i = 1; i < poly.length; i += 1) ctx.lineTo(poly[i].x, poly[i].y);
      ctx.closePath();
    });
    ctx.fill();
    if (hairline > 0) { ctx.lineWidth = hairline; ctx.stroke(); }
  };

  Vectura.TextNib = { read, edge, thickness, capHeightFor, sweepPolygons, specimenPaths, drawPolygons };
})();
