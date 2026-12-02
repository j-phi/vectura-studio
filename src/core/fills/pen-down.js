/**
 * PenDown — join hatch rows (or concentric rings) into one continuous pen-down stroke.
 *
 *   Vectura.PenDown.join(paths, regions, { spacing, maxLinkMm, round, outline })
 *     -> paths (same array type, longer chains) with `.stats = { before, after, links, linkMidpoints }`
 *
 * Method: greedy nearest-endpoint chaining. A chain starts at the first unused path and keeps asking for the
 * closest unused path endpoint (or, for a closed ring, the closest ring vertex) within `maxLinkMm` of the chain
 * end. The connecting link is accepted only when it stays inside the shape: the link midpoint and a few sampled
 * points are inside (or on) the region and the link does not properly cross any region edge. Otherwise the
 * chain ends and a new one starts, so concave shapes simply produce several chains and a pen lift only where
 * a link would leave the shape.
 *
 * Rounded turns: when a link joins two antiparallel rows (a classic serpentine U-turn) it is replaced by a
 * semicircular arc (radius = half the link) sampled densely, if the whole arc stays inside the shape.
 *
 * `regions` is a list of polygons (outer loops and holes), tested with the even-odd rule. Lengths are mm.
 * Pure and DOM-free.
 */
(function registerPenDown(root) {
  'use strict';

  const Vectura = (root.Vectura = root.Vectura || {});

  const EPS = 1e-6;
  const num = (v, d) => (v !== null && v !== '' && v !== undefined && Number.isFinite(Number(v)) ? Number(v) : d);

  const closedLoop = (path) => {
    if (!Array.isArray(path) || path.length < 4) return false;
    const a = path[0]; const b = path[path.length - 1];
    return Math.hypot(a.x - b.x, a.y - b.y) < 1e-6;
  };

  /** Geometry helper bound to a set of polygons (even-odd). */
  const makeRegionTester = (regions) => {
    const polys = (regions || []).filter((r) => Array.isArray(r) && r.length >= 3);
    const edges = [];
    polys.forEach((poly) => {
      for (let i = 0; i < poly.length; i++) {
        const a = poly[i]; const b = poly[(i + 1) % poly.length];
        if (Math.abs(a.x - b.x) < 1e-12 && Math.abs(a.y - b.y) < 1e-12) continue;
        edges.push({
          ax: a.x, ay: a.y, bx: b.x, by: b.y,
          minX: Math.min(a.x, b.x), maxX: Math.max(a.x, b.x), minY: Math.min(a.y, b.y), maxY: Math.max(a.y, b.y),
        });
      }
    });
    // ---- edge index: a uniform grid over the edge boxes (distance / crossing queries) plus per-row lists of the
    // edges that span each row (even-odd ray test), so a query touches a few edges, not all of them. ----
    let gx0 = Infinity; let gy0 = Infinity; let gx1 = -Infinity; let gy1 = -Infinity;
    for (const e of edges) { gx0 = Math.min(gx0, e.minX); gy0 = Math.min(gy0, e.minY); gx1 = Math.max(gx1, e.maxX); gy1 = Math.max(gy1, e.maxY); }
    const gDim = Math.max(1, Math.min(256, Math.ceil(Math.sqrt(edges.length) / 2)));
    const gw = Math.max(1e-9, (gx1 - gx0) / gDim); const gh = Math.max(1e-9, (gy1 - gy0) / gDim);
    const cellOf = (v, v0, size) => Math.max(0, Math.min(gDim - 1, Math.floor((v - v0) / size)));
    const cells = new Array(gDim * gDim);
    const rowsIdx = new Array(gDim);
    edges.forEach((e, idx) => {
      const c0 = cellOf(e.minX, gx0, gw); const c1 = cellOf(e.maxX, gx0, gw);
      const r0 = cellOf(e.minY, gy0, gh); const r1 = cellOf(e.maxY, gy0, gh);
      for (let r = r0; r <= r1; r++) {
        for (let c = c0; c <= c1; c++) { const k = r * gDim + c; (cells[k] || (cells[k] = [])).push(idx); }
        if (e.ay !== e.by) (rowsIdx[r] || (rowsIdx[r] = [])).push(idx);
      }
    });
    const stamp = new Int32Array(edges.length); let stampId = 0;
    let work = 0; // edge examinations so far (the join budget reads this)
    const candidates = (minX, maxX, minY, maxY) => {
      const out = [];
      if (maxX < gx0 || minX > gx1 || maxY < gy0 || minY > gy1) return out;
      stampId += 1;
      const c0 = cellOf(minX, gx0, gw); const c1 = cellOf(maxX, gx0, gw);
      const r0 = cellOf(minY, gy0, gh); const r1 = cellOf(maxY, gy0, gh);
      for (let r = r0; r <= r1; r++) {
        for (let c = c0; c <= c1; c++) {
          const list = cells[r * gDim + c];
          if (!list) continue;
          for (let n = 0; n < list.length; n++) { const i = list[n]; if (stamp[i] !== stampId) { stamp[i] = stampId; out.push(i); } }
        }
      }
      return out;
    };
    const distToEdges = (x, y, limit) => {
      let best = Infinity;
      const cand = candidates(x - limit, x + limit, y - limit, y + limit);
      work += cand.length;
      for (const idx of cand) {
        const e = edges[idx];
        if (x < e.minX - limit || x > e.maxX + limit || y < e.minY - limit || y > e.maxY + limit) continue;
        const dx = e.bx - e.ax; const dy = e.by - e.ay;
        const l2 = dx * dx + dy * dy;
        let t = l2 > 0 ? ((x - e.ax) * dx + (y - e.ay) * dy) / l2 : 0;
        t = t < 0 ? 0 : t > 1 ? 1 : t;
        const d = Math.hypot(x - (e.ax + dx * t), y - (e.ay + dy * t));
        if (d < best) best = d;
      }
      return best;
    };
    const evenOdd = (x, y) => {
      if (y < gy0 || y > gy1) return false;
      const list = rowsIdx[cellOf(y, gy0, gh)];
      if (!list) return false;
      work += list.length;
      let inside = false;
      for (let n = 0; n < list.length; n++) {
        const e = edges[list[n]];
        if ((e.ay > y) !== (e.by > y)) {
          const xi = e.ax + ((y - e.ay) / (e.by - e.ay)) * (e.bx - e.ax);
          if (x < xi) inside = !inside;
        }
      }
      return inside;
    };
    /** Inside, or on the boundary within tolerance. */
    const containsOrOn = (x, y, tol = 1e-4) => evenOdd(x, y) || distToEdges(x, y, tol) <= tol;
    /** True when segment (a,b) properly crosses a region edge (touching/collinear does not count). */
    const crossesBoundary = (a, b) => {
      const minX = Math.min(a.x, b.x); const maxX = Math.max(a.x, b.x);
      const minY = Math.min(a.y, b.y); const maxY = Math.max(a.y, b.y);
      const rx = b.x - a.x; const ry = b.y - a.y;
      const cand = candidates(minX - EPS, maxX + EPS, minY - EPS, maxY + EPS);
      work += cand.length;
      for (const idx of cand) {
        const e = edges[idx];
        if (e.maxX < minX - EPS || e.minX > maxX + EPS || e.maxY < minY - EPS || e.minY > maxY + EPS) continue;
        const sx = e.bx - e.ax; const sy = e.by - e.ay;
        const den = rx * sy - ry * sx;
        if (Math.abs(den) < 1e-12) continue;
        const qx = e.ax - a.x; const qy = e.ay - a.y;
        const t = (qx * sy - qy * sx) / den;
        const u = (qx * ry - qy * rx) / den;
        const m = 1e-4;
        if (t > m && t < 1 - m && u > m && u < 1 - m) return true;
      }
      return false;
    };
    const segmentInside = (a, b, stepMm) => {
      const len = Math.hypot(b.x - a.x, b.y - a.y);
      const n = Math.max(2, Math.min(40, Math.ceil(len / Math.max(0.05, stepMm))));
      for (let k = 1; k < n; k++) {
        const t = k / n;
        if (!containsOrOn(a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t)) return false;
      }
      return !crossesBoundary(a, b);
    };
    const bounds = () => {
      let minX = Infinity; let minY = Infinity; let maxX = -Infinity; let maxY = -Infinity;
      for (const e of edges) { minX = Math.min(minX, e.minX); minY = Math.min(minY, e.minY); maxX = Math.max(maxX, e.maxX); maxY = Math.max(maxY, e.maxY); }
      return { minX, minY, maxX, maxY };
    };
    return { containsOrOn, crossesBoundary, segmentInside, edgeCount: edges.length, bounds, work: () => work };
  };

  // Semicircular fillet for a U-turn link a->b between antiparallel rows. Returns interior points or null.
  const uTurnArc = (a, b, dirIn, dirOut, tester) => {
    const lx = b.x - a.x; const ly = b.y - a.y;
    const len = Math.hypot(lx, ly);
    if (len < 1e-6 || !dirIn || !dirOut) return null;
    const ux = lx / len; const uy = ly / len;
    // Link must be roughly perpendicular to the row direction, and the rows antiparallel.
    if (Math.abs(ux * dirIn.x + uy * dirIn.y) > 0.35) return null;
    if (dirIn.x * dirOut.x + dirIn.y * dirOut.y > -0.8) return null;
    const cx = (a.x + b.x) / 2; const cy = (a.y + b.y) / 2;
    const r = len / 2;
    // Bulge along the incoming row direction (past the row ends).
    const n = Math.max(8, Math.min(24, Math.ceil(r * 6)));
    const pts = [];
    for (let k = 1; k < n; k++) {
      const ang = (k / n) * Math.PI; // 0 at a, PI at b
      const px = cx - ux * r * Math.cos(ang) + dirIn.x * r * Math.sin(ang);
      const py = cy - uy * r * Math.cos(ang) + dirIn.y * r * Math.sin(ang);
      if (!tester.containsOrOn(px, py)) return null;
      pts.push({ x: px, y: py });
    }
    return pts;
  };

  const unit = (a, b) => {
    const l = Math.hypot(b.x - a.x, b.y - a.y);
    return l > 1e-9 ? { x: (b.x - a.x) / l, y: (b.y - a.y) / l } : null;
  };

  // Rotate a closed ring (first === last) so it starts at vertex index v; result is closed again.
  const rotateRing = (ring, v) => {
    const body = ring.slice(0, -1);
    const out = body.slice(v).concat(body.slice(0, v));
    out.push({ x: out[0].x, y: out[0].y });
    return out;
  };

  const join = (inputPaths, regions, options = {}) => {
    const paths = (inputPaths || []).filter((p) => Array.isArray(p) && p.length >= 2);
    const tester = makeRegionTester(regions);
    const spacing = Math.max(0.05, num(options.spacing, 1));
    const maxLink = Math.max(spacing, num(options.maxLinkMm, spacing * 3));
    const round = !!options.round;
    const maxWork = Math.max(1000, num(options.maxWork, 6000000));
    const stats = { before: paths.length, after: 0, links: 0, linkMidpoints: [], rounded: 0, edgeChecks: 0, budgetHit: false };
    const out = [];
    out.stats = stats;
    if (!paths.length || !tester.edgeCount) {
      paths.forEach((p) => out.push(p));
      stats.after = out.length;
      return out;
    }

    // Candidate index: endpoints of open paths, vertices of closed rings (capped per ring).
    const cell = maxLink;
    const grid = new Map();
    const gk = (cx, cy) => `${cx}:${cy}`;
    const put = (x, y, item) => {
      const k = gk(Math.floor(x / cell), Math.floor(y / cell));
      let arr = grid.get(k);
      if (!arr) { arr = []; grid.set(k, arr); }
      arr.push(item);
    };
    const info = paths.map((p, i) => {
      const closed = closedLoop(p);
      const rec = { i, p, closed, used: false };
      if (closed) {
        const body = p.length - 1;
        const stride = Math.max(1, Math.ceil(body / 96));
        for (let v = 0; v < body; v += stride) put(p[v].x, p[v].y, { rec, v, end: -1 });
      } else {
        put(p[0].x, p[0].y, { rec, v: 0, end: 0 });
        put(p[p.length - 1].x, p[p.length - 1].y, { rec, v: p.length - 1, end: 1 });
      }
      return rec;
    });

    const nearby = (x, y) => {
      const cx = Math.floor(x / cell); const cy = Math.floor(y / cell);
      const found = [];
      for (let dx = -1; dx <= 1; dx++) {
        for (let dy = -1; dy <= 1; dy++) {
          const arr = grid.get(gk(cx + dx, cy + dy));
          if (!arr) continue;
          for (const item of arr) {
            if (item.rec.used) continue;
            const q = item.rec.p[item.v];
            const d = Math.hypot(q.x - x, q.y - y);
            if (d <= maxLink && d > 1e-9) found.push({ item, d });
          }
        }
      }
      found.sort((a, b) => a.d - b.d);
      return found;
    };

    const dirAtEnd = (pts) => (pts.length >= 2 ? unit(pts[pts.length - 2], pts[pts.length - 1]) : null);

    for (const start of info) {
      if (start.used) continue;
      start.used = true;
      let chain = start.p.slice();
      let chainMeta = start.p.meta ? { ...start.p.meta } : null;
      for (;;) {
        if (tester.work() > maxWork) { stats.budgetHit = true; break; }
        const e = chain[chain.length - 1];
        const cands = nearby(e.x, e.y);
        let took = false;
        for (const { item } of cands) {
          const { rec } = item;
          let seg;
          if (rec.closed) seg = rotateRing(rec.p, item.v);
          else seg = item.end === 0 ? rec.p.slice() : rec.p.slice().reverse();
          const s = seg[0];
          if (!tester.segmentInside(e, s, spacing / 3)) continue;
          rec.used = true;
          let linkPts = [];
          if (round) {
            const arc = uTurnArc(e, s, dirAtEnd(chain), unit(seg[0], seg[1]), tester);
            if (arc) { linkPts = arc; stats.rounded += 1; }
          }
          stats.links += 1;
          stats.linkMidpoints.push({ x: (e.x + s.x) / 2, y: (e.y + s.y) / 2 });
          for (const lp of linkPts) chain.push(lp);
          chain = chain.concat(seg);
          took = true;
          break;
        }
        if (!took) break;
      }
      if (chainMeta) chain.meta = chainMeta;
      out.push(chain);
    }

    stats.edgeChecks = tester.work();
    if (options.outline) {
      (regions || []).forEach((poly) => {
        if (!Array.isArray(poly) || poly.length < 3) return;
        const ring = poly.map((q) => ({ x: q.x, y: q.y }));
        const f = ring[0]; const l = ring[ring.length - 1];
        if (Math.hypot(f.x - l.x, f.y - l.y) > 1e-9) ring.push({ x: f.x, y: f.y });
        ring.meta = { role: 'outline' };
        out.push(ring);
      });
    }
    stats.after = out.length;
    return out;
  };

  Vectura.PenDown = { join, makeRegionTester, closedLoop };
  if (typeof module !== 'undefined' && module.exports) module.exports = Vectura.PenDown;
}(typeof window !== 'undefined' ? window : globalThis));
