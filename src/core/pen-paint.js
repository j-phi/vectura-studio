/**
 * Pen Paint core: brush region + path splitting by pen.
 *
 * Pure geometry, no DOM. Paths are arrays of {x, y} with an optional `.meta`.
 * The brush region is a set of closed rings (even-odd) with a uniform grid
 * that buckets every edge, so segment queries and point tests stay local.
 */
(() => {
  const root = typeof window !== 'undefined' ? window : globalThis;
  const Vectura = (root.Vectura = root.Vectura || {});

  // Module-local aliases: hot loops avoid global-scope lookups, which are slow
  // inside sandboxed contexts (jsdom/vm test runtimes) and cost nothing here.
  const M = Math;
  const isFiniteNum = Number.isFinite;
  const INF = Infinity;
  const BASE_EPS = 1e-6;
  const TOL = 1e-9;
  let paintOriginCounter = 0;
  // Random per-load prefix: a counter alone restarts at 1 after reload and would collide with saved origins.
  const originSalt = M.random().toString(36).slice(2, 8) + Date.now().toString(36).slice(-4);

  const getFillBoolean = () => {
    if (Vectura.FillBoolean) return Vectura.FillBoolean;
    if (typeof require === 'function') {
      try { return require('./fill-boolean.js'); } catch (err) { return null; }
    }
    return null;
  };
  const getGeometryUtils = () => {
    if (Vectura.GeometryUtils) return Vectura.GeometryUtils;
    if (typeof require === 'function') {
      try { return require('./geometry-utils.js'); } catch (err) { return null; }
    }
    return null;
  };

  // ── Region (rings + grid index) ──────────────────────────────────────────

  const ringBounds = (rings) => {
    let minX = INF; let minY = INF; let maxX = -INF; let maxY = -INF;
    for (let r = 0; r < rings.length; r++) {
      const ring = rings[r];
      for (let i = 0; i < ring.length; i++) {
        const p = ring[i];
        if (p.x < minX) minX = p.x;
        if (p.x > maxX) maxX = p.x;
        if (p.y < minY) minY = p.y;
        if (p.y > maxY) maxY = p.y;
      }
    }
    return { minX, minY, maxX, maxY };
  };

  const buildIndex = (rings, bbox) => {
    let n = 0;
    for (let r = 0; r < rings.length; r++) n += M.max(0, rings[r].length - 1);
    const edges = new Float64Array(n * 4);
    let e = 0;
    for (let r = 0; r < rings.length; r++) {
      const ring = rings[r];
      for (let i = 0; i + 1 < ring.length; i++) {
        edges[e++] = ring[i].x; edges[e++] = ring[i].y;
        edges[e++] = ring[i + 1].x; edges[e++] = ring[i + 1].y;
      }
    }
    const w = bbox.maxX - bbox.minX;
    const h = bbox.maxY - bbox.minY;
    // Cell size tracks the edge length, not the region span: a long thin brush
    // stroke otherwise packs both ribbon sides into a few coarse cells and every
    // segment query scans them all. Cap the cell count to bound memory.
    let edgeLen = 0;
    for (let i = 0; i < n; i++) {
      edgeLen += M.hypot(edges[i * 4 + 2] - edges[i * 4], edges[i * 4 + 3] - edges[i * 4 + 1]);
    }
    const span = M.max(w, h);
    const MAX_CELLS = 1 << 18;
    let cell = n > 0 ? (edgeLen / n) * 2 : span;
    if (!(cell > 0)) cell = span > 0 ? span : 1;
    if ((w / cell) * (h / cell) > MAX_CELLS) cell = M.sqrt((w * h) / MAX_CELLS);
    if (span > 0 && cell > span) cell = span;
    const nx = M.max(1, M.ceil(w / cell) || 1);
    const ny = M.max(1, M.ceil(h / cell) || 1);
    const cellOf = (v, min, count) => {
      const c = M.floor((v - min) / cell);
      return c < 0 ? 0 : (c >= count ? count - 1 : c);
    };
    const counts = new Int32Array(nx * ny + 1);
    const span4 = (i) => {
      const x1 = edges[i * 4]; const y1 = edges[i * 4 + 1];
      const x2 = edges[i * 4 + 2]; const y2 = edges[i * 4 + 3];
      return [
        cellOf(M.min(x1, x2), bbox.minX, nx), cellOf(M.max(x1, x2), bbox.minX, nx),
        cellOf(M.min(y1, y2), bbox.minY, ny), cellOf(M.max(y1, y2), bbox.minY, ny),
      ];
    };
    for (let i = 0; i < n; i++) {
      const [cx0, cx1, cy0, cy1] = span4(i);
      for (let cy = cy0; cy <= cy1; cy++) for (let cx = cx0; cx <= cx1; cx++) counts[cy * nx + cx + 1]++;
    }
    for (let i = 0; i < nx * ny; i++) counts[i + 1] += counts[i];
    const fill = counts.slice(0, nx * ny);
    const items = new Int32Array(counts[nx * ny]);
    for (let i = 0; i < n; i++) {
      const [cx0, cx1, cy0, cy1] = span4(i);
      for (let cy = cy0; cy <= cy1; cy++) for (let cx = cx0; cx <= cx1; cx++) items[fill[cy * nx + cx]++] = i;
    }
    return {
      edges, count: n, cell, nx, ny, minX: bbox.minX, minY: bbox.minY,
      starts: counts, items, stamp: new Uint32Array(n), stampId: 0,
    };
  };

  const makeRegion = (rings) => {
    const clean = rings.filter((ring) => ring && ring.length >= 4);
    if (!clean.length) {
      return { polygons: [], rings: [], bbox: { minX: 0, minY: 0, maxX: 0, maxY: 0 }, index: null, empty: true };
    }
    const bbox = ringBounds(clean);
    return { polygons: clean, rings: clean, bbox, index: buildIndex(clean, bbox), empty: false };
  };

  const nextStamp = (index) => {
    index.stampId += 1;
    if (index.stampId >= 0xfffffff0) { index.stamp.fill(0); index.stampId = 1; }
    return index.stampId;
  };

  /** Even-odd point test over all rings, using only edges in the point's row. */
  const pointInRegion = (region, x, y) => {
    if (!region || region.empty) return false;
    const b = region.bbox;
    if (x < b.minX || x > b.maxX || y < b.minY || y > b.maxY) return false;
    const idx = region.index;
    const { edges, nx, ny, cell, starts, items, stamp } = idx;
    let cy = M.floor((y - idx.minY) / cell);
    if (cy < 0) cy = 0; else if (cy >= ny) cy = ny - 1;
    let cx = M.floor((x - idx.minX) / cell);
    if (cx < 0) cx = 0; else if (cx >= nx) cx = nx - 1;
    const id = nextStamp(idx);
    let inside = false;
    for (let c = cx; c < nx; c++) {
      const ci = cy * nx + c;
      for (let k = starts[ci]; k < starts[ci + 1]; k++) {
        const ei = items[k];
        if (stamp[ei] === id) continue;
        stamp[ei] = id;
        const o = ei * 4;
        const y1 = edges[o + 1]; const y2 = edges[o + 3];
        if ((y1 > y) === (y2 > y)) continue;
        const x1 = edges[o]; const x2 = edges[o + 2];
        if (x < x1 + ((y - y1) * (x2 - x1)) / (y2 - y1)) inside = !inside;
      }
    }
    return inside;
  };

  const segTs = [];
  /** Fill `segTs` with parameters t in [0,1] where segment a→b meets a region edge. */
  const collectSegmentHits = (region, ax, ay, bx, by) => {
    segTs.length = 0;
    const rb = region.bbox;
    // Cheap reject: a segment wholly outside the region bounds cannot hit an edge.
    if ((ax < rb.minX - TOL && bx < rb.minX - TOL) || (ax > rb.maxX + TOL && bx > rb.maxX + TOL)
      || (ay < rb.minY - TOL && by < rb.minY - TOL) || (ay > rb.maxY + TOL && by > rb.maxY + TOL)) return 0;
    const idx = region.index;
    const { edges, nx, ny, cell, starts, items, stamp } = idx;
    const dx = bx - ax; const dy = by - ay;
    let cx0 = M.floor((M.min(ax, bx) - idx.minX) / cell);
    let cx1 = M.floor((M.max(ax, bx) - idx.minX) / cell);
    let cy0 = M.floor((M.min(ay, by) - idx.minY) / cell);
    let cy1 = M.floor((M.max(ay, by) - idx.minY) / cell);
    if (cx0 < 0) cx0 = 0; if (cy0 < 0) cy0 = 0;
    if (cx1 >= nx) cx1 = nx - 1; if (cy1 >= ny) cy1 = ny - 1;
    const id = nextStamp(idx);
    for (let cy = cy0; cy <= cy1; cy++) {
      for (let cx = cx0; cx <= cx1; cx++) {
        const ci = cy * nx + cx;
        for (let k = starts[ci]; k < starts[ci + 1]; k++) {
          const ei = items[k];
          if (stamp[ei] === id) continue;
          stamp[ei] = id;
          const o = ei * 4;
          const x1 = edges[o]; const y1 = edges[o + 1];
          const ex = edges[o + 2] - x1; const ey = edges[o + 3] - y1;
          const den = dx * ey - dy * ex;
          if (den === 0) continue;
          const wx = x1 - ax; const wy = y1 - ay;
          const t = (wx * ey - wy * ex) / den;
          if (t < -TOL || t > 1 + TOL) continue;
          const u = (wx * dy - wy * dx) / den;
          if (u < -TOL || u > 1 + TOL) continue;
          segTs.push(t < 0 ? 0 : (t > 1 ? 1 : t));
        }
      }
    }
    return segTs.length;
  };

  const circleRing = (cx, cy, r, segments) => {
    const ring = [];
    for (let i = 0; i < segments; i++) {
      const a = (i / segments) * M.PI * 2;
      ring.push([cx + M.cos(a) * r, cy + M.sin(a) * r]);
    }
    ring.push([...ring[0]]);
    return ring;
  };

  const thinSamples = (samples, minStep) => {
    const out = [];
    const min2 = minStep * minStep;
    let last = null;
    for (let i = 0; i < (samples || []).length; i++) {
      const s = samples[i];
      if (!s || !isFiniteNum(s.x) || !isFiniteNum(s.y)) continue;
      if (!last || (s.x - last.x) ** 2 + (s.y - last.y) ** 2 >= min2) {
        last = { x: s.x, y: s.y };
        out.push(last);
      }
    }
    const tail = samples && samples[samples.length - 1];
    if (tail && isFiniteNum(tail.x) && out.length && (out[out.length - 1].x !== tail.x || out[out.length - 1].y !== tail.y)) {
      out.push({ x: tail.x, y: tail.y });
    }
    return out;
  };

  const buildBrushRegion = (samples, radius, opts = {}) => {
    const r = Number(radius);
    if (!(r > 0)) return makeRegion([]);
    const FB = getFillBoolean();
    const segments = M.max(8, M.floor(opts.segments || 20));
    let step = isFiniteNum(opts.minStep) && opts.minStep > 0 ? opts.minStep : r / 4;
    for (let attempt = 0; attempt < 4; attempt++) {
      const pts = thinSamples(samples, step);
      if (!pts.length) return makeRegion([]);
      const geoms = [];
      for (let i = 0; i < pts.length; i++) {
        geoms.push([[circleRing(pts[i].x, pts[i].y, r, segments)]]);
        if (i > 0) {
          const a = pts[i - 1]; const b = pts[i];
          const dx = b.x - a.x; const dy = b.y - a.y;
          const len = M.hypot(dx, dy);
          if (len > 0) {
            const nx = (-dy / len) * r; const ny = (dx / len) * r;
            geoms.push([[[
              [a.x + nx, a.y + ny], [b.x + nx, b.y + ny],
              [b.x - nx, b.y - ny], [a.x - nx, a.y - ny], [a.x + nx, a.y + ny],
            ]]]);
          }
        }
      }
      const merged = geoms.length === 1 ? geoms[0] : (FB ? FB.union(...geoms) : []);
      if (merged && merged.length) {
        const rings = [];
        merged.forEach((poly) => poly.forEach((ring) => {
          rings.push(ring.map((p) => ({ x: p[0], y: p[1] })));
        }));
        return makeRegion(rings);
      }
      step *= 2;
    }
    return makeRegion([]);
  };

  const transformRegion = (region, fn) => {
    if (!region || region.empty) return region;
    const rings = region.rings.map((ring) => ring.map((p) => {
      const q = fn({ x: p.x, y: p.y });
      return { x: q.x, y: q.y };
    }));
    return makeRegion(rings);
  };

  // ── Path helpers ─────────────────────────────────────────────────────────

  const bboxCache = new WeakMap();
  const pathBBox = (path) => {
    if (!Array.isArray(path)) return null;
    const cached = bboxCache.get(path);
    if (cached) return cached;
    let box = null;
    const n = path.length;
    if (n > 0) {
      let minX = INF; let minY = INF; let maxX = -INF; let maxY = -INF;
      for (let i = 0; i < n; i++) {
        const p = path[i];
        if (p.x < minX) minX = p.x;
        if (p.x > maxX) maxX = p.x;
        if (p.y < minY) minY = p.y;
        if (p.y > maxY) maxY = p.y;
      }
      box = { minX, minY, maxX, maxY };
    } else if (path.meta && path.meta.kind === 'circle') {
      const m = path.meta;
      const cx = m.cx ?? m.x ?? 0; const cy = m.cy ?? m.y ?? 0;
      const rx = m.rx ?? m.r ?? 0; const ry = m.ry ?? m.r ?? rx;
      if ([cx, cy, rx, ry].every(isFiniteNum) && rx > 0 && ry > 0) {
        box = { minX: cx - rx, minY: cy - ry, maxX: cx + rx, maxY: cy + ry };
      }
    }
    if (box) bboxCache.set(path, box);
    return box;
  };

  const expandCircle = (meta, segments = 72) => {
    const cx = meta.cx ?? meta.x ?? 0; const cy = meta.cy ?? meta.y ?? 0;
    const rx = meta.rx ?? meta.r ?? 0; const ry = meta.ry ?? meta.r ?? rx;
    if (![cx, cy, rx, ry].every(isFiniteNum) || rx <= 0 || ry <= 0) return [];
    const out = [];
    for (let i = 0; i <= segments; i++) {
      const t = (i / segments) * M.PI * 2;
      out.push({ x: cx + M.cos(t) * rx, y: cy + M.sin(t) * ry });
    }
    out[out.length - 1] = { x: out[0].x, y: out[0].y };
    return out;
  };

  const effectivePen = (path, opts) => (
    opts && opts.resolvePen ? opts.resolvePen(path) : (path.meta && path.meta.penId)
  );

  const isGeomClosed = (pts, eps) => {
    const a = pts[0]; const b = pts[pts.length - 1];
    return pts.length > 2 && M.hypot(a.x - b.x, a.y - b.y) <= eps;
  };

  const sortUnique = (arr, minGap) => {
    for (let i = 1; i < arr.length; i++) {
      const v = arr[i]; let j = i - 1;
      while (j >= 0 && arr[j] > v) { arr[j + 1] = arr[j]; j--; }
      arr[j + 1] = v;
    }
    let w = 0;
    for (let i = 0; i < arr.length; i++) {
      if (w === 0 || arr[i] - arr[w - 1] > minGap) arr[w++] = arr[i];
    }
    arr.length = w;
  };

  /**
   * Phase 1 (no allocation): 'inside' | 'outside' when no segment touches a
   * region edge, else 'cross'.
   */
  const quickClassify = (pts, region) => {
    const b = region.bbox;
    for (let i = 0; i + 1 < pts.length; i++) {
      const a = pts[i]; const c = pts[i + 1];
      if (M.max(a.x, c.x) < b.minX || M.min(a.x, c.x) > b.maxX
        || M.max(a.y, c.y) < b.minY || M.min(a.y, c.y) > b.maxY) continue;
      if (collectSegmentHits(region, a.x, a.y, c.x, c.y) > 0) return 'cross';
    }
    for (let i = 0; i < pts.length; i++) {
      if (pointInRegion(region, pts[i].x, pts[i].y)) return 'inside';
    }
    return 'outside';
  };

  /** Phase 2: ordered runs, each an array of {x,y} with `.inside`. */
  const splitRuns = (pts, region, eps, closed) => {
    const b = region.bbox;
    const runs = [];
    let cur = null;
    let st = false;
    const emit = (px, py, qx, qy, s) => {
      if ((qx - px) ** 2 + (qy - py) ** 2 < eps * eps) return;
      if (cur && cur.inside === s) {
        cur.push({ x: qx, y: qy });
      } else {
        if (cur) runs.push(cur);
        cur = [{ x: px, y: py }, { x: qx, y: qy }];
        cur.inside = s;
      }
    };
    for (let i = 0; i + 1 < pts.length; i++) {
      const a = pts[i]; const c = pts[i + 1];
      const dx = c.x - a.x; const dy = c.y - a.y;
      const miss = M.max(a.x, c.x) < b.minX || M.min(a.x, c.x) > b.maxX
        || M.max(a.y, c.y) < b.minY || M.min(a.y, c.y) > b.maxY;
      const hits = miss ? 0 : collectSegmentHits(region, a.x, a.y, c.x, c.y);
      if (!hits) {
        if (miss) st = false;
        else if (i === 0 || cur === null) st = pointInRegion(region, (a.x + c.x) / 2, (a.y + c.y) / 2);
        emit(a.x, a.y, c.x, c.y, st);
        continue;
      }
      const ts = segTs.slice();
      ts.push(0, 1);
      const len = M.hypot(dx, dy) || 1;
      sortUnique(ts, eps / len * 0.5);
      for (let k = 0; k + 1 < ts.length; k++) {
        const t0 = ts[k]; const t1 = ts[k + 1];
        const tm = (t0 + t1) / 2;
        st = pointInRegion(region, a.x + dx * tm, a.y + dy * tm);
        const px = k === 0 ? a.x : a.x + dx * t0;
        const py = k === 0 ? a.y : a.y + dy * t0;
        const qx = k + 2 === ts.length ? c.x : a.x + dx * t1;
        const qy = k + 2 === ts.length ? c.y : a.y + dy * t1;
        emit(px, py, qx, qy, st);
      }
    }
    if (cur) runs.push(cur);
    if (closed && runs.length > 1 && runs[0].inside === runs[runs.length - 1].inside) {
      const last = runs.pop();
      const first = runs[0];
      const merged = last.concat(first.slice(1));
      merged.inside = first.inside;
      runs[0] = merged;
    }
    return runs;
  };

  const makePiece = (run, baseMeta, penId, inside, origin, GU) => {
    const piece = run.map((p) => ({ x: p.x, y: p.y }));
    let meta = baseMeta ? { ...baseMeta } : {};
    if (GU && GU.stripCurveMeta && baseMeta) {
      const stripped = GU.stripCurveMeta(baseMeta, piece);
      meta = { ...stripped };
    }
    if (meta.kind === 'circle') delete meta.kind;
    if (meta.kind === 'polygon') { meta.paintKind = 'polygon'; meta.kind = 'polyline'; }
    if ('closed' in meta) meta.closed = false;
    if (inside) meta.penId = penId;
    meta.paintOrigin = origin;
    piece.meta = meta;
    return piece;
  };

  const newOrigin = (meta) => {
    if (meta && meta.paintOrigin) return meta.paintOrigin;
    if (meta && meta.id !== undefined && meta.id !== null) return meta.id;
    paintOriginCounter += 1;
    return `po_${originSalt}_${paintOriginCounter}`;
  };

  const retag = (path, penId) => {
    const clone = path.slice();
    clone.meta = { ...(path.meta || {}), penId };
    return clone;
  };

  /**
   * Working polyline for a path: expands circles, flattens displayed curves
   * (only when the layer draws curves), closes implicit loops.
   * Returns null when the path cannot be painted.
   */
  const prepareWork = (path, eps, GU, PD, useCurves) => {
    let work = path;
    let flattened = false;
    if (path.meta && path.meta.kind === 'circle' && path.length < 2) {
      const expanded = expandCircle(path.meta);
      if (expanded.length < 2) return null;
      expanded.meta = { ...path.meta };
      work = expanded;
    } else if (path.length < 2) {
      return null;
    } else if (useCurves && GU && GU.flattenSmoothedPath && PD
      && PD.isCurved(path, { useCurves: true })) {
      const f = GU.flattenSmoothedPath(path);
      if (f !== path) { work = f; flattened = true; }
    }
    let pts = work;
    let closed = isGeomClosed(pts, eps);
    if (!closed && work.meta && work.meta.closed === true && pts.length > 2) {
      pts = pts.slice();
      pts.push({ x: pts[0].x, y: pts[0].y });
      closed = true;
    }
    return { work, flattened, pts, closed };
  };

  /** True when paintPaths would change something. No piece allocation; exits on the first hit. */
  const wouldPaint = (paths, region, penId, opts = {}) => {
    if (!Array.isArray(paths) || !region || region.empty) return false;
    const rb = region.bbox;
    const diag = M.hypot(rb.maxX - rb.minX, rb.maxY - rb.minY);
    const eps = isFiniteNum(opts.eps) ? opts.eps : BASE_EPS * M.max(1, diag);
    const GU = getGeometryUtils();
    const PD = Vectura.PathDraw || null;
    for (let i = 0; i < paths.length; i++) {
      const path = paths[i];
      const box = pathBBox(path);
      if (!box || box.maxX < rb.minX || box.minX > rb.maxX || box.maxY < rb.minY || box.minY > rb.maxY) continue;
      if (effectivePen(path, opts) === penId) continue;
      const prep = prepareWork(path, eps, GU, PD, opts.useCurves === true);
      if (!prep) continue;
      const kind = quickClassify(prep.pts, region);
      if (kind === 'inside') return true;
      if (kind === 'cross') {
        const runs = splitRuns(prep.pts, region, eps, prep.closed);
        if (runs.length > 1 || (runs.length === 1 && runs[0].inside)) return true;
      }
    }
    return false;
  };

  // ── paintPaths ───────────────────────────────────────────────────────────

  const paintPaths = (paths, region, penId, opts = {}) => {
    const stats = { tested: 0, skipped: 0, retagged: 0, split: 0, pieces: 0 };
    if (!Array.isArray(paths) || !region || region.empty) {
      return { paths, changed: false, stats };
    }
    const rb = region.bbox;
    const diag = M.hypot(rb.maxX - rb.minX, rb.maxY - rb.minY);
    const eps = isFiniteNum(opts.eps) ? opts.eps : BASE_EPS * M.max(1, diag);
    const GU = getGeometryUtils();
    const PD = Vectura.PathDraw || null;
    let out = null;

    for (let i = 0; i < paths.length; i++) {
      const path = paths[i];
      const box = pathBBox(path);
      if (!box || box.maxX < rb.minX || box.minX > rb.maxX || box.maxY < rb.minY || box.minY > rb.maxY) {
        stats.skipped++;
        if (out) out.push(path);
        continue;
      }
      if (effectivePen(path, opts) === penId) {
        stats.skipped++;
        if (out) out.push(path);
        continue;
      }
      stats.tested++;

      const prep = prepareWork(path, eps, GU, PD, opts.useCurves === true);
      if (!prep) {
        if (out) out.push(path);
        continue;
      }
      const { work, flattened, pts, closed } = prep;

      const kind = quickClassify(pts, region);
      if (kind === 'outside') {
        stats.skipped++;
        if (out) out.push(path);
        continue;
      }
      let runs = null;
      if (kind === 'cross') {
        runs = splitRuns(pts, region, eps, closed);
        if (runs.length === 1) {
          if (!runs[0].inside) {
            stats.skipped++;
            if (out) out.push(path);
            continue;
          }
          runs = null;
        } else if (!runs.length) {
          if (out) out.push(path);
          continue;
        }
      }
      if (!out) out = paths.slice(0, i);
      if (!runs) {
        out.push(retag(path, penId));
        stats.retagged++;
        continue;
      }
      const baseMeta = (flattened || work !== path) ? work.meta : path.meta;
      const origin = newOrigin(path.meta);
      for (let r = 0; r < runs.length; r++) {
        out.push(makePiece(runs[r], baseMeta, penId, runs[r].inside, origin, GU));
      }
      stats.split++;
      stats.pieces += runs.length;
    }
    if (!out) return { paths, changed: false, stats };
    return { paths: out, changed: true, stats };
  };

  // ── coalesce ─────────────────────────────────────────────────────────────

  const coalesce = (paths, opts = {}) => {
    if (!Array.isArray(paths)) return paths;
    const groups = new Map();
    let any = false;
    let diag = 1;
    for (let i = 0; i < paths.length; i++) {
      const p = paths[i];
      if (!p || !p.meta || !p.meta.paintOrigin || p.length < 2) continue;
      const key = `${p.meta.paintOrigin}\u0000${effectivePen(p, opts)}`;
      let g = groups.get(key);
      if (!g) { g = []; groups.set(key, g); }
      g.push(i);
      if (g.length > 1) any = true;
    }
    if (!any) return paths;
    if (!isFiniteNum(opts.eps)) {
      const b = paths.reduce((acc, p) => {
        const bx = p && p.length ? pathBBox(p) : null;
        if (!bx) return acc;
        return M.max(acc, bx.maxX - bx.minX, bx.maxY - bx.minY);
      }, 1);
      diag = b;
    }
    const eps = isFiniteNum(opts.eps) ? opts.eps : BASE_EPS * M.max(1, diag);
    const near = (a, b) => M.hypot(a.x - b.x, a.y - b.y) <= eps;
    const replace = new Map();
    const drop = new Set();
    let changed = false;
    const copy = (q) => q.map((p) => ({ x: p.x, y: p.y }));
    const finish = (chain, metaSrc) => {
      if (chain.length > 2 && near(chain[0], chain[chain.length - 1])) {
        chain[chain.length - 1] = { x: chain[0].x, y: chain[0].y };
      }
      const meta = { ...metaSrc };
      if (chain.length > 3 && near(chain[0], chain[chain.length - 1])) {
        if ('closed' in meta) meta.closed = true;
        if (meta.paintKind) { meta.kind = meta.paintKind; delete meta.paintKind; }
      }
      chain.meta = meta;
      return chain;
    };

    // Pieces of one origin sit in source order (a split replaces its path in
    // place and never reverses it). Join by sequence adjacency: piece k and
    // k+1 merge when they share a pen and k ends where k+1 starts. A geometric
    // endpoint search alone mis-joins paths that revisit a vertex (A,B,C,B,D).
    const byOrigin = new Map();
    groups.forEach((idxs) => {
      idxs.forEach((i) => {
        const o = paths[i].meta.paintOrigin;
        let l = byOrigin.get(o);
        if (!l) { l = []; byOrigin.set(o, l); }
        l.push(i);
      });
    });
    byOrigin.forEach((idxs) => {
      if (idxs.length < 2) return;
      const chains = []; // { members:[idx], pts, pen }
      let cur = null;
      idxs.forEach((i) => {
        const q = paths[i];
        const pen = effectivePen(q, opts);
        if (cur && cur.pen === pen
          && near(cur.pts[cur.pts.length - 1], q[0])) {
          for (let m = 1; m < q.length; m++) cur.pts.push({ x: q[m].x, y: q[m].y });
          cur.members.push(i);
        } else {
          cur = { members: [i], pts: copy(q), pen };
          chains.push(cur);
        }
      });
      // Cyclic seam: a ring cut open at its start/end vertex.
      if (chains.length > 1) {
        const first = chains[0]; const last = chains[chains.length - 1];
        if (first.pen === last.pen
          && near(last.pts[last.pts.length - 1], first.pts[0])) {
          for (let m = 1; m < first.pts.length; m++) last.pts.push(first.pts[m]);
          last.members = last.members.concat(first.members);
          last.seam = true;
          chains.shift();
        }
      }
      chains.forEach((c) => {
        if (c.members.length < 2) return;
        const order = c.seam ? c.members.slice().sort((x, y) => x - y) : c.members;
        const home = order[0];
        order.forEach((i) => { if (i !== home) drop.add(i); });
        replace.set(home, finish(c.pts, paths[home].meta));
        changed = true;
      });
    });
    if (!changed) return paths;
    const out = [];
    for (let i = 0; i < paths.length; i++) {
      if (drop.has(i)) continue;
      out.push(replace.has(i) ? replace.get(i) : paths[i]);
    }
    return out;
  };

  const api = {
    buildBrushRegion,
    transformRegion,
    pathBBox,
    paintPaths,
    wouldPaint,
    coalesce,
    pointInRegion,
    makeRegion,
  };

  Vectura.PenPaint = { ...(Vectura.PenPaint || {}), ...api };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})();
