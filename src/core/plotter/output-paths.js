/* w2-output */
/**
 * OutputPaths: pure path operations for file export (no DOM, no serial port, no device).
 *
 *   clipToRect(polylines, rect)                  crop to the page
 *   smoothPolylines(polylines, opts)             round gentle corners, keep sharp ones
 *   rotateClosedToNearest(paths, start)          closed shapes start at the vertex nearest the pen
 *   bridgeGaps(paths, maxGap)                    join pen-up gaps under a distance with a pen-down segment
 *   compareBridging(paths, maxGap, feeds, opts)  before / after table: travel, lifts, time
 *   splitByMask(polylines, maskPolygons)         cut at mask edges -> { inside, outside }
 *   layersFromSnapshot(snapshot, tolerance)      pen groups with per-layer polylines
 *   findLayerPolygons(groups, name)              closed outlines of a named layer
 *
 * Polylines are arrays of {x, y} in millimeters.
 */
(() => {
  const isNum = (v) => typeof v === 'number' && Number.isFinite(v);
  const EPS = 1e-9;
  const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
  const pathLength = (p) => { let l = 0; for (let i = 1; i < p.length; i++) l += dist(p[i - 1], p[i]); return l; };
  const isClosed = (p, tol) => p.length >= 4 && dist(p[0], p[p.length - 1]) <= (tol === undefined ? 1e-6 : tol);

  // ---- crop to rectangle (Liang-Barsky per segment) ----
  const clipSegment = (a, b, r) => {
    let t0 = 0; let t1 = 1;
    const dx = b.x - a.x; const dy = b.y - a.y;
    const edges = [[-dx, a.x - r.x], [dx, r.x + r.w - a.x], [-dy, a.y - r.y], [dy, r.y + r.h - a.y]];
    for (let i = 0; i < 4; i++) {
      const p = edges[i][0]; const q = edges[i][1];
      if (Math.abs(p) < EPS) { if (q < 0) return null; continue; }
      const t = q / p;
      if (p < 0) { if (t > t1) return null; if (t > t0) t0 = t; } else { if (t < t0) return null; if (t < t1) t1 = t; }
    }
    return { t0, t1 };
  };

  const clipToRect = (polylines, rect) => {
    const r = { x: rect.x || 0, y: rect.y || 0, w: rect.w, h: rect.h };
    const out = [];
    (polylines || []).forEach((poly) => {
      let cur = null;
      const flush = () => { if (cur && cur.length >= 2) out.push(cur); cur = null; };
      for (let i = 1; i < poly.length; i++) {
        const a = poly[i - 1]; const b = poly[i];
        const c = clipSegment(a, b, r);
        if (!c) { flush(); continue; }
        const pa = { x: a.x + (b.x - a.x) * c.t0, y: a.y + (b.y - a.y) * c.t0 };
        const pb = { x: a.x + (b.x - a.x) * c.t1, y: a.y + (b.y - a.y) * c.t1 };
        if (!cur) cur = [pa]; else if (dist(cur[cur.length - 1], pa) > 1e-7) { flush(); cur = [pa]; }
        cur.push(pb);
        if (c.t1 < 1) flush();
      }
      flush();
    });
    return out;
  };

  // ---- smooth: Chaikin corner cutting on gentle corners; corners sharper than cornerAngle stay sharp ----
  const smoothPolylines = (polylines, opts) => {
    const o = opts || {};
    const passes = Math.max(0, Math.min(4, Math.round(isNum(o.passes) ? o.passes : 1)));
    const cornerCos = Math.cos(((isNum(o.cornerAngle) ? o.cornerAngle : 45) * Math.PI) / 180); // turn angle above this stays sharp
    if (!passes) return polylines;
    const once = (p) => {
      const closed = isClosed(p);
      const n = p.length;
      if (n < 3) return p;
      const sharp = new Array(n).fill(false);
      for (let i = 1; i < n - 1; i++) {
        const ax = p[i].x - p[i - 1].x; const ay = p[i].y - p[i - 1].y;
        const bx = p[i + 1].x - p[i].x; const by = p[i + 1].y - p[i].y;
        const la = Math.hypot(ax, ay); const lb = Math.hypot(bx, by);
        if (la < EPS || lb < EPS) continue;
        if ((ax * bx + ay * by) / (la * lb) < cornerCos) sharp[i] = true;
      }
      if (closed) {
        const ax = p[n - 1].x - p[n - 2].x; const ay = p[n - 1].y - p[n - 2].y;
        const bx = p[1].x - p[0].x; const by = p[1].y - p[0].y;
        const la = Math.hypot(ax, ay); const lb = Math.hypot(bx, by);
        const s = la > EPS && lb > EPS && (ax * bx + ay * by) / (la * lb) < cornerCos;
        sharp[0] = s; sharp[n - 1] = s;
      } else { sharp[0] = true; sharp[n - 1] = true; }
      const out = [];
      const q = (a, b, t) => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
      if (!(closed && !sharp[0])) out.push({ x: p[0].x, y: p[0].y });
      for (let i = 0; i < n - 1; i++) {
        const a = p[i]; const b = p[i + 1];
        // cut near each smooth end; a sharp end keeps its vertex
        if (!sharp[i]) out.push(q(a, b, 0.25));
        if (!sharp[i + 1]) out.push(q(a, b, 0.75));
        else out.push({ x: b.x, y: b.y });
      }
      if (closed && !sharp[0]) out.push({ x: out[0].x, y: out[0].y });
      return out;
    };
    return polylines.map((p) => { let r = p; for (let k = 0; k < passes; k++) r = once(r); return r; });
  };

  // ---- closed shapes start at the vertex nearest the pen ----
  const rotateClosed = (p, pen) => {
    if (!isClosed(p)) return p;
    const n = p.length - 1; // unique vertices
    let best = 0; let bd = Infinity;
    for (let i = 0; i < n; i++) { const d = dist(p[i], pen); if (d < bd) { bd = d; best = i; } }
    if (best === 0) return p;
    const out = [];
    for (let k = 0; k < n; k++) out.push(p[(best + k) % n]);
    out.push({ x: p[best].x, y: p[best].y });
    return out;
  };

  // Walks the paths in order; the pen is wherever the previous path ended (start: machine origin).
  const rotateClosedToNearest = (paths, start) => {
    let pen = start || { x: 0, y: 0 };
    return paths.map((p) => {
      const r = rotateClosed(p, pen);
      pen = r[r.length - 1];
      return r;
    });
  };

  // ---- pen-down gap bridging ----
  const bridgeGaps = (paths, maxGap) => {
    const gap = isNum(maxGap) ? maxGap : 0;
    if (!(gap > 0) || paths.length < 2) return { paths: paths.slice(), bridged: 0 };
    const out = [];
    let bridged = 0;
    let cur = paths[0].slice();
    for (let i = 1; i < paths.length; i++) {
      const next = paths[i];
      const d = dist(cur[cur.length - 1], next[0]);
      if (d <= gap) {
        // the straight pen-down segment is the join itself; skip a duplicate point
        const from = d < 1e-7 ? 1 : 0;
        for (let k = from; k < next.length; k++) cur.push(next[k]);
        bridged += 1;
      } else { out.push(cur); cur = next.slice(); }
    }
    out.push(cur);
    return { paths: out, bridged };
  };

  // Travel length, lift count and time for one pen's paths, through the same estimator Send to Plotter uses.
  const statsFor = (paths, feeds, ctx) => {
    const c = ctx || {};
    const settings = Object.assign({ drawFeed: 4000, travelFeed: 10000, zFeed: 5000, down: 3.5, up: 0, downDelay: 0, upDelay: 0 }, feeds || {});
    const job = { units: 'mm', returnToOrigin: c.returnToOrigin !== false, pens: [{ penId: 'x', pen: { id: 'x' }, settings, paths }] };
    const E = c.estimator || (typeof window !== 'undefined' && window.Vectura && window.Vectura.PlotEstimate) || null;
    if (E && typeof E.estimateJob === 'function') {
      const r = E.estimateJob(job, c.profile || { id: 'output', motion: { travelFeed: settings.travelFeed }, pen: { zFeed: settings.zFeed }, specs: null }, { accel: c.accel });
      return { travel: r.travelLength, draw: r.drawLength, lifts: r.penLifts, seconds: r.seconds };
    }
    let travel = 0; let draw = 0; let pos = { x: 0, y: 0 };
    paths.forEach((p) => { travel += dist(pos, p[0]); draw += pathLength(p); pos = p[p.length - 1]; });
    return { travel, draw, lifts: paths.length, seconds: ((travel / settings.travelFeed) + (draw / settings.drawFeed)) * 60 };
  };

  const compareBridging = (paths, maxGap, feeds, ctx) => {
    const before = statsFor(paths, feeds, ctx);
    const r = bridgeGaps(paths, maxGap);
    const after = statsFor(r.paths, feeds, ctx);
    return { before, after, bridged: r.bridged, paths: r.paths };
  };

  // ---- split by mask ----
  const pointInPolys = (pt, polys) => {
    let inside = false;
    for (let k = 0; k < polys.length; k++) {
      const poly = polys[k].pts;
      const b = polys[k].box;
      if (pt.x < b.minX || pt.x > b.maxX || pt.y < b.minY || pt.y > b.maxY) continue;
      for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
        const a = poly[i]; const c = poly[j];
        if ((a.y > pt.y) !== (c.y > pt.y) && pt.x < ((c.x - a.x) * (pt.y - a.y)) / (c.y - a.y) + a.x) inside = !inside;
      }
    }
    return inside;
  };

  const prepPolys = (maskPolygons) => (maskPolygons || []).filter((p) => p && p.length >= 3).map((pts) => {
    let minX = Infinity; let minY = Infinity; let maxX = -Infinity; let maxY = -Infinity;
    pts.forEach((q) => { if (q.x < minX) minX = q.x; if (q.x > maxX) maxX = q.x; if (q.y < minY) minY = q.y; if (q.y > maxY) maxY = q.y; });
    return { pts, box: { minX, minY, maxX, maxY } };
  });

  const MASK_WORK_LIMIT = 80e6; // segment x mask-edge tests before the split refuses

  /**
   * Cut every polyline wherever it crosses a mask outline; keep both sides.
   * Returns { inside, outside, cuts } or { error } when the job is too big (the message names what to change).
   */
  const splitByMask = (polylines, maskPolygons) => {
    const polys = prepPolys(maskPolygons);
    if (!polys.length) return { error: 'The mask layer has no closed outline. Choose a layer that draws closed shapes.' };
    let segs = 0; (polylines || []).forEach((p) => { segs += Math.max(0, p.length - 1); });
    let edges = 0; polys.forEach((p) => { edges += p.pts.length; });
    if (segs * edges > MASK_WORK_LIMIT) {
      return { error: `The split needs about ${Math.round((segs * edges) / 1e6)} million edge tests, over the ${MASK_WORK_LIMIT / 1e6} million limit. Lower the subject layers' Resolution or simplify the mask layer, then try again.` };
    }
    const inside = []; const outside = []; let cuts = 0;
    const emit = (cls, pts) => { if (pts.length >= 2) (cls ? inside : outside).push(pts); };
    (polylines || []).forEach((poly) => {
      let cls = null; let cur = [];
      for (let i = 1; i < poly.length; i++) {
        const a = poly[i - 1]; const b = poly[i];
        const ts = [0, 1];
        const sMinX = Math.min(a.x, b.x); const sMaxX = Math.max(a.x, b.x); const sMinY = Math.min(a.y, b.y); const sMaxY = Math.max(a.y, b.y);
        const dx = b.x - a.x; const dy = b.y - a.y;
        for (let k = 0; k < polys.length; k++) {
          const bx = polys[k].box;
          if (sMaxX < bx.minX || sMinX > bx.maxX || sMaxY < bx.minY || sMinY > bx.maxY) continue;
          const pp = polys[k].pts;
          for (let m = 0, n = pp.length - 1; m < pp.length; n = m++) {
            const c = pp[n]; const d = pp[m];
            const ex = d.x - c.x; const ey = d.y - c.y;
            const den = dx * ey - dy * ex;
            if (Math.abs(den) < EPS) continue;
            const t = ((c.x - a.x) * ey - (c.y - a.y) * ex) / den;
            const u = ((c.x - a.x) * dy - (c.y - a.y) * dx) / den;
            if (t > 1e-9 && t < 1 - 1e-9 && u >= 0 && u <= 1) ts.push(t);
          }
        }
        ts.sort((p, q) => p - q);
        for (let s = 1; s < ts.length; s++) {
          if (ts[s] - ts[s - 1] < 1e-9) continue;
          const pa = { x: a.x + dx * ts[s - 1], y: a.y + dy * ts[s - 1] };
          const pb = { x: a.x + dx * ts[s], y: a.y + dy * ts[s] };
          const mid = { x: (pa.x + pb.x) / 2, y: (pa.y + pb.y) / 2 };
          const c2 = pointInPolys(mid, polys);
          if (cls === null) { cls = c2; cur = [pa]; }
          else if (c2 !== cls) { emit(cls, cur); cuts += 1; cls = c2; cur = [cur[cur.length - 1]]; }
          cur.push(pb);
        }
      }
      if (cls !== null) emit(cls, cur);
    });
    return { inside, outside, cuts };
  };

  // ---- geometry grouped by pen AND layer (for canvas-order export and masks) ----
  const layersFromSnapshot = (snapshot, tolerance, builder) => {
    const B = builder || (typeof window !== 'undefined' && window.Vectura && window.Vectura.ExportSvgBuilder);
    if (!B || typeof B.buildPlotPolylines !== 'function') return [];
    const out = [];
    ((snapshot && snapshot.groups) || []).forEach((group) => {
      const byLayer = new Map();
      (group.items || []).forEach((item) => {
        const l = item.layer || {};
        const id = l.id !== undefined ? l.id : `idx${item.layerIndex}`;
        if (!byLayer.has(id)) byLayer.set(id, { layerId: id, name: l.name || String(id), layerIndex: isNum(item.layerIndex) ? item.layerIndex : byLayer.size, items: [] });
        byLayer.get(id).items.push(item);
      });
      const layers = [];
      byLayer.forEach((lay) => {
        const part = B.buildPlotPolylines({ groups: [{ key: group.key, pen: group.pen, items: lay.items }] }, { tolerance });
        const polylines = part.length ? part[0].polylines : [];
        if (polylines.length) layers.push({ layerId: lay.layerId, name: lay.name, layerIndex: lay.layerIndex, polylines });
      });
      if (!layers.length) return;
      out.push({ penId: group.key, pen: group.pen, polylines: layers.reduce((a, l) => a.concat(l.polylines), []), layers });
    });
    return out;
  };

  const findLayerPolygons = (groups, name) => {
    const want = String(name || '').trim().toLowerCase();
    const polys = [];
    (groups || []).forEach((g) => (g.layers || []).forEach((l) => {
      if (String(l.name).trim().toLowerCase() !== want) return;
      l.polylines.forEach((p) => { if (p.length >= 4 && dist(p[0], p[p.length - 1]) < 1e-3) polys.push(p.slice(0, -1)); });
    }));
    return polys;
  };

  const api = {
    clipToRect, smoothPolylines, rotateClosed, rotateClosedToNearest, bridgeGaps, compareBridging, statsFor,
    splitByMask, layersFromSnapshot, findLayerPolygons, pathLength, isClosed, MASK_WORK_LIMIT,
  };
  if (typeof window !== 'undefined') {
    const Vectura = (window.Vectura = window.Vectura || {});
    Vectura.OutputPaths = api;
  }
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})();
/* end w2-output */
