/* w3-output-a */
/**
 * Plot preparation (pure, no DOM, no serial port): clean the geometry before it goes to a plotter.
 *
 *   joinTouching(paths, tol)       chain paths whose ends touch (within tol mm), reversing a path when needed
 *   removeDuplicates(paths, tol, seed)  drop a path when every segment of it is already drawn by an earlier path
 *   run(groups, opts)              both steps over pen groups; protected layers are never changed
 *   toSvg11(groups, doc, opts)     plain SVG 1.1 text: absolute M/L paths, presentation attributes only
 *
 * groups: [{ penId, pen, polylines, layers: [{ layerId, name, polylines }] }], coordinates in mm.
 * A protected layer keeps its paths, their order and their direction. Other layers may still be
 * shortened where they repeat a protected path (the protected one is the copy that stays).
 */
(() => {
  const isNum = (v) => typeof v === 'number' && Number.isFinite(v);
  const cfg = () => {
    if (typeof module !== 'undefined' && module.exports && typeof require === 'function') {
      try { return require('../../config/plot-prep.js').PREP_DEFAULTS; } catch (e) { /* fall through */ }
    }
    return (typeof window !== 'undefined' && window.Vectura && window.Vectura.PLOT_PREP && window.Vectura.PLOT_PREP.PREP_DEFAULTS) || {};
  };
  const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
  const lengthOf = (p) => { let l = 0; for (let i = 1; i < p.length; i += 1) l += dist(p[i - 1], p[i]); return l; };
  const isClosed = (p, tol) => p.length >= 3 && dist(p[0], p[p.length - 1]) <= tol;

  // ---- join touching paths -----------------------------------------------------------------------------------
  const joinTouching = (paths, tol) => {
    const t = Math.max(1e-6, isNum(tol) ? tol : 0.1);
    const list = (paths || []).filter((p) => p && p.length >= 2);
    const key = (x, y) => `${Math.floor(x / t)},${Math.floor(y / t)}`;
    const grid = new Map(); // endpoint cell -> [{ i, end }]  (end 0 = start, 1 = last point)
    const used = new Array(list.length).fill(false);
    const put = (pt, i, end) => { const k = key(pt.x, pt.y); if (!grid.has(k)) grid.set(k, []); grid.get(k).push({ i, end }); };
    list.forEach((p, i) => { if (isClosed(p, t)) return; put(p[0], i, 0); put(p[p.length - 1], i, 1); });
    const find = (pt, self) => {
      const cx = Math.floor(pt.x / t); const cy = Math.floor(pt.y / t);
      let best = null; let bd = Infinity;
      for (let dx = -1; dx <= 1; dx += 1) for (let dy = -1; dy <= 1; dy += 1) {
        const arr = grid.get(`${cx + dx},${cy + dy}`);
        if (!arr) continue;
        arr.forEach((e) => {
          if (used[e.i] || e.i === self) return;
          const q = e.end === 0 ? list[e.i][0] : list[e.i][list[e.i].length - 1];
          const d = dist(pt, q);
          if (d <= t && d < bd) { bd = d; best = e; }
        });
      }
      return best;
    };
    const out = []; let joined = 0;
    for (let i = 0; i < list.length; i += 1) {
      if (used[i]) continue;
      used[i] = true;
      let chain = list[i].slice();
      if (!isClosed(chain, t)) {
        for (;;) { // extend the end
          const e = find(chain[chain.length - 1], i);
          if (!e) break;
          used[e.i] = true; joined += 1;
          const q = e.end === 0 ? list[e.i] : list[e.i].slice().reverse();
          for (let k = 1; k < q.length; k += 1) chain.push(q[k]);
        }
        for (;;) { // extend the start
          const e = find(chain[0], i);
          if (!e) break;
          used[e.i] = true; joined += 1;
          const q = e.end === 1 ? list[e.i] : list[e.i].slice().reverse();
          chain = q.slice(0, q.length - 1).concat(chain);
        }
      }
      out.push(chain);
    }
    return { paths: out, joined };
  };

  // ---- remove duplicates (segment level) ---------------------------------------------------------------------
  const pointSegDist = (p, a, b) => {
    const dx = b.x - a.x; const dy = b.y - a.y;
    const l2 = dx * dx + dy * dy;
    let t = l2 > 0 ? ((p.x - a.x) * dx + (p.y - a.y) * dy) / l2 : 0;
    t = Math.max(0, Math.min(1, t));
    return Math.hypot(p.x - (a.x + dx * t), p.y - (a.y + dy * t));
  };
  // A segment is "already drawn" when both of its ends lie within tol of one earlier segment.
  // Earlier segments are registered in every grid cell they pass through, so a long one covers short ones.
  const makeSegIndex = (tol) => {
    const t = Math.max(1e-6, tol);
    const cell = Math.max(t * 4, 0.5);
    const grid = new Map();
    const ck = (cx, cy) => `${cx},${cy}`;
    return {
      add(a, b) {
        const L = Math.hypot(b.x - a.x, b.y - a.y);
        const n = Math.max(1, Math.ceil(L / (cell / 2)));
        const seen = new Set();
        for (let i = 0; i <= n; i += 1) {
          const x = a.x + ((b.x - a.x) * i) / n; const y = a.y + ((b.y - a.y) * i) / n;
          const k = ck(Math.floor(x / cell), Math.floor(y / cell));
          if (seen.has(k)) continue;
          seen.add(k);
          if (!grid.has(k)) grid.set(k, []);
          grid.get(k).push([a, b]);
        }
      },
      has(a, b) {
        const cx = Math.floor(((a.x + b.x) / 2) / cell); const cy = Math.floor(((a.y + b.y) / 2) / cell);
        for (let dx = -1; dx <= 1; dx += 1) for (let dy = -1; dy <= 1; dy += 1) {
          const arr = grid.get(ck(cx + dx, cy + dy));
          if (!arr) continue;
          for (let i = 0; i < arr.length; i += 1) {
            if (pointSegDist(a, arr[i][0], arr[i][1]) <= t && pointSegDist(b, arr[i][0], arr[i][1]) <= t) return true;
          }
        }
        return false;
      },
    };
  };
  const addPath = (idx, p) => { for (let i = 1; i < p.length; i += 1) idx.add(p[i - 1], p[i]); };
  const covered = (idx, p) => { for (let i = 1; i < p.length; i += 1) if (!idx.has(p[i - 1], p[i])) return false; return true; };

  // seed: paths already drawn (they count as the kept copy). Returns the paths that are not fully covered.
  const removeDuplicates = (paths, tol, seed, index) => {
    const idx = index || makeSegIndex(isNum(tol) ? tol : 0.05);
    (seed || []).forEach((p) => addPath(idx, p));
    const out = []; let removed = 0;
    (paths || []).forEach((p) => {
      if (!p || p.length < 2) return;
      if (covered(idx, p)) { removed += 1; return; }
      addPath(idx, p); out.push(p);
    });
    return { paths: out, removed };
  };

  // ---- statistics ---------------------------------------------------------------------------------------------
  const statsOf = (groups) => {
    let paths = 0; let points = 0; let draw = 0; let travel = 0; let pos = { x: 0, y: 0 };
    (groups || []).forEach((g) => (g.polylines || []).forEach((p) => {
      if (!p || p.length < 2) return;
      paths += 1; points += p.length; draw += lengthOf(p);
      travel += dist(pos, p[0]); pos = p[p.length - 1];
    }));
    return { paths, points, drawLength: draw, travelLength: travel, penLifts: paths };
  };

  const layersOf = (g, gi) => (g.layers && g.layers.length
    ? g.layers
    : [{ layerId: g.penId, name: (g.pen && g.pen.name) || String(g.penId), layerIndex: gi, polylines: g.polylines || [] }]);

  /**
   * opts: { join, joinTolerance, removeDuplicates, duplicateTolerance, protectLayers: [names], protectPens: [ids], maxPaths }
   * Returns { groups, report } or { error }.
   */
  const run = (groups, options) => {
    const d = cfg(); const o = options || {};
    const pick = (k, fb) => (o[k] !== undefined ? o[k] : (d[k] !== undefined ? d[k] : fb));
    const join = pick('join', true) !== false; const dedupe = pick('removeDuplicates', true) !== false;
    const jt = isNum(pick('joinTolerance', 0.1)) ? pick('joinTolerance', 0.1) : 0.1;
    const dt = isNum(pick('duplicateTolerance', 0.05)) ? pick('duplicateTolerance', 0.05) : 0.05;
    const maxPaths = isNum(pick('maxPaths', 200000)) ? pick('maxPaths', 200000) : 200000;
    const protectNames = new Set((pick('protectLayers', []) || []).map((n) => String(n).trim().toLowerCase()));
    const protectPens = new Set(pick('protectPens', []) || []);
    const src = (groups || []).filter((g) => g && g.polylines && g.polylines.length);
    let total = 0; src.forEach((g) => { total += g.polylines.length; });
    if (total > maxPaths) return { error: `Plot preparation skipped: ${total} paths is over the limit of ${maxPaths}. Lower the Resolution (or Density) slider on the biggest layers, then try again.` };
    const before = statsOf(src);
    let joined = 0; let removed = 0; let protectedPaths = 0;
    const out = src.map((g, gi) => {
      const pen = !!protectPens.has(g.penId);
      const idx = dedupe ? makeSegIndex(dt) : null;
      const layers = layersOf(g, gi);
      const isProt = (l) => pen || protectNames.has(String(l.name).trim().toLowerCase());
      // protected geometry is drawn first in the index, so any unprotected copy is the one that goes
      layers.forEach((l) => { if (isProt(l) && idx) l.polylines.forEach((p) => addPath(idx, p)); });
      const newLayers = layers.map((l) => {
        if (isProt(l)) { protectedPaths += l.polylines.length; return Object.assign({}, l, { polylines: l.polylines.slice(), protected: true }); }
        let polys = l.polylines.filter((p) => p && p.length >= 2);
        if (idx) { const r = removeDuplicates(polys, dt, null, idx); polys = r.paths; removed += r.removed; }
        if (join) { const r = joinTouching(polys, jt); polys = r.paths; joined += r.joined; }
        return Object.assign({}, l, { polylines: polys });
      });
      const polylines = newLayers.reduce((a, l) => a.concat(l.polylines), []);
      return Object.assign({}, g, { polylines, layers: newLayers });
    }).filter((g) => g.polylines.length);
    const after = statsOf(out);
    return { groups: out, report: { before, after, joined, duplicatesRemoved: removed, protectedPaths } };
  };

  // ---- SVG 1.1 compatibility export -----------------------------------------------------------------------------
  const num3 = (v) => String(Math.round(v * 1000) / 1000);
  const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const idOf = (s, used) => {
    let base = String(s || 'pen').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'pen';
    if (!/^[a-z]/.test(base)) base = `pen-${base}`;
    let id = base; let n = 2;
    while (used.has(id)) { id = `${base}-${n}`; n += 1; }
    used.add(id); return id;
  };
  const colorOf = (c) => (typeof c === 'string' && /^#[0-9a-fA-F]{6}$/.test(c) ? c.toLowerCase() : '#000000');
  /**
   * Plain SVG 1.1: one <g> per pen, absolute "M x y L x y" paths, presentation attributes only.
   * No CSS, no transforms, no clip paths, no extension namespaces. Units are mm.
   */
  const toSvg11 = (groups, doc, options) => {
    const o = options || {};
    const W = isNum(doc && doc.width) && doc.width > 0 ? doc.width : 210;
    const H = isNum(doc && doc.height) && doc.height > 0 ? doc.height : 297;
    const lines = [];
    lines.push('<?xml version="1.0" encoding="UTF-8" standalone="no"?>');
    lines.push('<!DOCTYPE svg PUBLIC "-//W3C//DTD SVG 1.1//EN" "http://www.w3.org/Graphics/SVG/1.1/DTD/svg11.dtd">');
    lines.push(`<svg xmlns="http://www.w3.org/2000/svg" version="1.1" width="${num3(W)}mm" height="${num3(H)}mm" viewBox="0 0 ${num3(W)} ${num3(H)}">`);
    lines.push(`<title>${esc(o.title || 'Vectura plot')}</title>`);
    const used = new Set();
    (groups || []).forEach((g) => {
      const polys = (g.polylines || []).filter((p) => p && p.length >= 2);
      if (!polys.length) return;
      const name = (g.pen && g.pen.name) || String(g.penId || 'pen');
      const width = g.pen && isNum(g.pen.width) && g.pen.width > 0 ? g.pen.width : 0.3;
      lines.push(`<g id="${idOf(name, used)}" fill="none" stroke="${colorOf(g.pen && g.pen.color)}" stroke-width="${num3(width)}" stroke-linecap="round" stroke-linejoin="round">`);
      polys.forEach((p) => {
        const pts = p.filter((q) => isNum(q.x) && isNum(q.y));
        if (pts.length < 2) return;
        let dstr = `M ${num3(pts[0].x)} ${num3(pts[0].y)}`;
        for (let i = 1; i < pts.length; i += 1) dstr += ` L ${num3(pts[i].x)} ${num3(pts[i].y)}`;
        if (isClosed(pts, 1e-6)) dstr += ' Z';
        lines.push(`<path d="${dstr}"/>`);
      });
      lines.push('</g>');
    });
    lines.push('</svg>');
    return `${lines.join('\n')}\n`;
  };

  const api = { joinTouching, removeDuplicates, run, toSvg11, statsOf, makeSegIndex };
  if (typeof window !== 'undefined') {
    const Vectura = (window.Vectura = window.Vectura || {});
    Vectura.PlotPrep = api;
  }
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})();
/* end w3-output-a */
