/* w3-output-a */
/**
 * Drying-aware scheduling (pure, no DOM, no serial port).
 *
 * Wet ink spreads if the pen draws over it too soon. The sheet is cut into square cells. Every stroke that
 * crosses a cell leaves one wet mark there, and the mark dries after `drySeconds`. A cell may hold at most
 * `maxWet` wet marks (the wet-pass cap). schedule() reorders the strokes inside a small look-ahead window,
 * and inserts a wait only when no stroke in that window can draw yet.
 *
 *   schedule(paths, opts)  -> { order, waits, totalWait, peakBefore, peakAfter, reordered } or { error }
 *   apply(paths, opts)     -> the same, plus { paths } in the new order
 *   replay(paths, waits, opts) -> peak wet marks in any one cell for a given order (the checker)
 *
 * paths: array of polylines [{x, y}] in mm, in the order they would be drawn without drying.
 * `waits[k]` is the pause (seconds, pen up) before the k-th path of `order`.
 */
(() => {
  const isNum = (v) => typeof v === 'number' && Number.isFinite(v);
  const cfg = () => {
    if (typeof module !== 'undefined' && module.exports && typeof require === 'function') {
      try { return require('../../config/plot-prep.js').DRYING_DEFAULTS; } catch (e) { /* fall through */ }
    }
    return (typeof window !== 'undefined' && window.Vectura && window.Vectura.PLOT_PREP && window.Vectura.PLOT_PREP.DRYING_DEFAULTS) || {};
  };

  const resolve = (opts) => {
    const d = cfg(); const o = opts || {};
    const pick = (k, fb, lo) => (isNum(o[k]) ? Math.max(lo, o[k]) : (isNum(d[k]) ? Math.max(lo, d[k]) : fb));
    return {
      cellMm: pick('cellMm', 8, 0.5),
      maxWet: Math.max(1, Math.round(pick('maxWet', 3, 1))),
      drySeconds: pick('drySeconds', 20, 0),
      window: Math.max(1, Math.round(pick('window', 64, 1))),
      maxPaths: Math.round(pick('maxPaths', 60000, 1)),
      liftSeconds: pick('liftSeconds', 0.4, 0),
      drawFeed: pick('drawFeed', 3000, 1), // mm/min
      travelFeed: pick('travelFeed', 6000, 1), // mm/min
      start: o.start && isNum(o.start.x) && isNum(o.start.y) ? o.start : { x: 0, y: 0 },
    };
  };

  // Distinct cells (as integer keys) that a polyline touches. Samples every half cell along each segment.
  const cellsOf = (path, cell) => {
    const seen = new Set(); const list = [];
    const add = (x, y) => {
      const cx = Math.floor(x / cell); const cy = Math.floor(y / cell);
      const k = (cx + 100000) * 200003 + (cy + 100000);
      if (!seen.has(k)) { seen.add(k); list.push(k); }
    };
    if (!path || !path.length) return list;
    add(path[0].x, path[0].y);
    for (let i = 1; i < path.length; i += 1) {
      const a = path[i - 1]; const b = path[i];
      const L = Math.hypot(b.x - a.x, b.y - a.y);
      const n = Math.max(1, Math.ceil(L / (cell / 2)));
      for (let s = 1; s <= n; s += 1) add(a.x + ((b.x - a.x) * s) / n, a.y + ((b.y - a.y) * s) / n);
    }
    return list;
  };
  const lengthOf = (p) => { let l = 0; for (let i = 1; i < p.length; i += 1) l += Math.hypot(p[i].x - p[i - 1].x, p[i].y - p[i - 1].y); return l; };

  // Wet marks in a cell at time t: deposits made after t - dry. Deposits are stored oldest first.
  const wetAt = (deps, t, dry) => {
    if (!deps) return 0;
    let n = 0;
    for (let i = deps.length - 1; i >= 0; i -= 1) { if (deps[i] > t - dry) n += 1; else break; }
    return n;
  };

  // Seconds from t until every cell has room for one more mark.
  const waitFor = (cells, dep, t, o) => {
    let w = 0;
    for (let c = 0; c < cells.length; c += 1) {
      const deps = dep.get(cells[c]);
      if (!deps || wetAt(deps, t, o.drySeconds) < o.maxWet) continue;
      // the mark that is maxWet from the newest must dry first
      w = Math.max(w, deps[deps.length - o.maxWet] + o.drySeconds - t);
    }
    return w;
  };

  const timeOf = (path, from, o) => ({
    trav: (Math.hypot(path[0].x - from.x, path[0].y - from.y) / o.travelFeed) * 60,
    draw: (lengthOf(path) / o.drawFeed) * 60 + o.liftSeconds,
  });

  const replay = (paths, waits, opts) => {
    const o = resolve(opts);
    const dep = new Map(); let t = 0; let pos = o.start; let peak = 0;
    paths.forEach((p, k) => {
      if (!p || p.length < 2) return;
      t += (waits && waits[k]) || 0;
      const tm = timeOf(p, pos, o);
      t += tm.trav;
      const cells = cellsOf(p, o.cellMm);
      cells.forEach((c) => { const n = wetAt(dep.get(c), t, o.drySeconds) + 1; if (n > peak) peak = n; });
      t += tm.draw;
      cells.forEach((c) => { if (!dep.has(c)) dep.set(c, []); dep.get(c).push(t); });
      pos = p[p.length - 1];
    });
    return peak;
  };

  const schedule = (paths, opts) => {
    const o = resolve(opts);
    const list = (paths || []).map((p, i) => ({ p, i })).filter((e) => e.p && e.p.length >= 2);
    const identity = list.map((e) => e.i);
    if (!list.length) return { order: [], waits: [], totalWait: 0, peakBefore: 0, peakAfter: 0, reordered: 0 };
    if (list.length > o.maxPaths) {
      return { error: `Drying schedule skipped: ${list.length} paths is over the limit of ${o.maxPaths}. Lower the Resolution (or Density) slider on the biggest layers, or turn drying off.` };
    }
    const cells = list.map((e) => cellsOf(e.p, o.cellMm));
    const peakBefore = replay(list.map((e) => e.p), null, o);
    const dep = new Map(); const done = new Array(list.length).fill(false);
    const order = []; const waits = [];
    let t = 0; let pos = o.start; let next = 0; let remaining = list.length;
    const dist = (k) => Math.hypot(list[k].p[0].x - pos.x, list[k].p[0].y - pos.y);
    while (remaining > 0) {
      while (done[next]) next += 1;
      const cand = []; // the next `window` undone paths in input order
      for (let k = next; k < list.length && cand.length < o.window; k += 1) if (!done[k]) cand.push(k);
      let best = -1; let bestD = Infinity;
      cand.forEach((k) => {
        if (waitFor(cells[k], dep, t, o) > 0) return;
        const d = dist(k);
        // the first path in input order wins ties, so a quiet drawing keeps its order
        if (k === cand[0]) { if (best < 0 || d - 1e-9 <= bestD) { best = k; bestD = d; } return; }
        if (d < bestD - 1e-9) { best = k; bestD = d; }
      });
      let w = 0;
      if (best < 0) {
        let bw = Infinity;
        cand.forEach((k) => {
          const kw = waitFor(cells[k], dep, t, o); const d = dist(k);
          if (kw < bw - 1e-9 || (Math.abs(kw - bw) <= 1e-9 && d < bestD)) { bw = kw; best = k; bestD = d; }
        });
        w = bw;
      }
      const tm = timeOf(list[best].p, pos, o);
      t += w + tm.trav + tm.draw;
      cells[best].forEach((c) => { if (!dep.has(c)) dep.set(c, []); dep.get(c).push(t); });
      pos = list[best].p[list[best].p.length - 1];
      done[best] = true; remaining -= 1;
      order.push(list[best].i); waits.push(w);
    }
    const peakAfter = replay(order.map((i) => paths[i]), waits, o);
    let reordered = 0; order.forEach((idx, k) => { if (idx !== identity[k]) reordered += 1; });
    return { order, waits, totalWait: waits.reduce((a, b) => a + b, 0), peakBefore, peakAfter, reordered };
  };

  const apply = (paths, opts) => {
    const r = schedule(paths, opts);
    if (r.error) return r;
    return Object.assign({}, r, { paths: r.order.map((i) => paths[i]) });
  };

  const api = { schedule, apply, replay, cellsOf, resolve };
  if (typeof window !== 'undefined') {
    const Vectura = (window.Vectura = window.Vectura || {});
    Vectura.DryingSchedule = api;
  }
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})();
/* end w3-output-a */
