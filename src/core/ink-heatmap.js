/**
 * Ink build-up heat map - window.Vectura.InkHeatmap (w4 heatmap).
 *
 * Counts how many passes touch each region of the sheet. A pass is one path. A path counts once per cell,
 * even when it doubles back; a second path over the same cell counts again. A path's footprint is a band as wide
 * as its pen. Cells are square; a cell counts as touched when the path centre line comes within
 * max(half pen width, half a cell) of the cell centre.
 *
 *   compute({ paths: [{ points, width }], bounds?: { minX, minY, maxX, maxY }, cellMm?, maxCells?, maxSegments? })
 *     -> { ok, cols, rows, cell, originX, originY, counts: Uint16Array, max, passes, segments }
 *     -> { ok:false, error:'too-many-segments' | 'empty', segments }
 *   computeAsync(input) - same, in a Web Worker when one exists, else on the main thread.
 *   fromJob(job)        - input paths from a PlotJob (pen widths; repeated passes are already in the path list).
 *   fromLayers(layers, getPaths, penWidthOf) - input paths from engine layers.
 *   colorFor(count, saturateAt) -> [r,g,b,a] (a = 0 for none).
 *   toRGBA(heat, opts) -> Uint8ClampedArray, cols*rows*4.
 *
 * Overlay data only. Nothing here writes to any export.
 */
(() => {
  const G = (typeof window !== 'undefined' ? window : globalThis);
  const Vectura = G.Vectura = G.Vectura || {};
  const FALLBACK = { cellMm: 1, maxCells: 250000, maxSegments: 600000, saturateAt: 6, alpha: 0.75, ramp: { low: [200, 200, 206], high: [112, 36, 190] } };
  const CFG = () => Vectura.INK_HEATMAP || FALLBACK;

  // Self-contained (uses nothing from the closure) so its source can run inside a Worker.
  function computeCore(input) {
    const paths = (input && input.paths) || [];
    const b = input && input.bounds;
    const maxCells = Math.max(100, (input && input.maxCells) || 250000);
    const maxSegments = (input && input.maxSegments) || 600000;
    let segments = 0;
    for (let i = 0; i < paths.length; i += 1) {
      const p = paths[i].points;
      if (p && p.length > 1) segments += p.length - 1;
    }
    if (!b || !segments) return { ok: false, error: 'empty', segments };
    if (segments > maxSegments) return { ok: false, error: 'too-many-segments', segments };
    const w = Math.max(1e-6, b.maxX - b.minX);
    const hgt = Math.max(1e-6, b.maxY - b.minY);
    const wanted = input && input.cellMm > 0 ? input.cellMm : 1;
    const cell = Math.max(wanted, Math.sqrt((w * hgt) / maxCells));
    const cols = Math.max(1, Math.ceil(w / cell));
    const rows = Math.max(1, Math.ceil(hgt / cell));
    const counts = new Uint16Array(cols * rows);
    const stamp = new Int32Array(cols * rows);
    let max = 0;
    for (let pi = 0; pi < paths.length; pi += 1) {
      const pts = paths[pi].points;
      if (!pts || pts.length < 2) continue;
      const half = Math.max((paths[pi].width || 0) / 2, cell / 2);
      const reach = Math.ceil(half / cell);
      const mark = pi + 1;
      const stampAt = (sx, sy) => {
        const cx = Math.floor((sx - b.minX) / cell);
        const cy = Math.floor((sy - b.minY) / cell);
        for (let j = -reach; j <= reach; j += 1) {
          const yy = cy + j;
          if (yy < 0 || yy >= rows) continue;
          const ccy = b.minY + (yy + 0.5) * cell;
          for (let i = -reach; i <= reach; i += 1) {
            const xx = cx + i;
            if (xx < 0 || xx >= cols) continue;
            const dx = b.minX + (xx + 0.5) * cell - sx;
            const dy = ccy - sy;
            if (dx * dx + dy * dy > half * half + 1e-9 && !(i === 0 && j === 0)) continue;
            const idx = yy * cols + xx;
            if (stamp[idx] === mark) continue;
            stamp[idx] = mark;
            const v = counts[idx] + 1;
            counts[idx] = v;
            if (v > max) max = v;
          }
        }
      };
      for (let k = 0; k < pts.length - 1; k += 1) {
        const ax = pts[k].x; const ay = pts[k].y; const bx = pts[k + 1].x; const by = pts[k + 1].y;
        const len = Math.hypot(bx - ax, by - ay);
        const n = Math.max(1, Math.ceil(len / (cell * 0.5)));
        for (let s = 0; s <= n; s += 1) stampAt(ax + (bx - ax) * (s / n), ay + (by - ay) * (s / n));
      }
    }
    return { ok: true, cols, rows, cell, originX: b.minX, originY: b.minY, counts, max, passes: paths.length, segments };
  }

  const boundsOf = (paths, pad) => {
    let minX = Infinity; let minY = Infinity; let maxX = -Infinity; let maxY = -Infinity;
    paths.forEach((p) => p.points.forEach((pt) => {
      if (pt.x < minX) minX = pt.x;
      if (pt.x > maxX) maxX = pt.x;
      if (pt.y < minY) minY = pt.y;
      if (pt.y > maxY) maxY = pt.y;
    }));
    if (minX === Infinity) return null;
    const m = pad || 0;
    return { minX: minX - m, minY: minY - m, maxX: maxX + m, maxY: maxY + m };
  };

  const prep = (input) => {
    const cfg = CFG();
    const o = Object.assign({}, input);
    const list = o.paths || [];
    if (!o.bounds) o.bounds = boundsOf(list, list.reduce((m, p) => Math.max(m, p.width || 0), 0) / 2);
    if (!(o.cellMm > 0)) o.cellMm = cfg.cellMm;
    if (!(o.maxCells > 0)) o.maxCells = cfg.maxCells;
    if (!(o.maxSegments > 0)) o.maxSegments = cfg.maxSegments;
    return o;
  };

  const compute = (input) => computeCore(prep(input));

  const computeAsync = (input) => {
    const o = prep(input);
    const canWorker = typeof Worker === 'function' && typeof Blob === 'function' && G.URL && typeof G.URL.createObjectURL === 'function';
    if (!canWorker) return Promise.resolve(computeCore(o));
    return new Promise((resolve) => {
      let worker = null;
      let url = '';
      let settled = false;
      const done = (r) => {
        if (settled) return;
        settled = true;
        try { if (worker) worker.terminate(); if (url) G.URL.revokeObjectURL(url); } catch (e) { /* ignore */ }
        resolve(r);
      };
      try {
        const src = `${computeCore.toString()}\nself.onmessage=function(e){self.postMessage(computeCore(e.data));};`;
        url = G.URL.createObjectURL(new Blob([src], { type: 'text/javascript' }));
        worker = new Worker(url);
        worker.onmessage = (e) => done(e.data);
        worker.onerror = () => done(computeCore(o));
        worker.postMessage(o);
      } catch (e) { done(computeCore(o)); }
    });
  };

  const fromJob = (job) => {
    const paths = [];
    ((job && job.pens) || []).forEach((pen) => {
      const width = Number(pen && pen.pen && pen.pen.width) > 0 ? Number(pen.pen.width) : 0.35;
      (pen.paths || []).forEach((pts) => { if (Array.isArray(pts) && pts.length > 1) paths.push({ points: pts, width }); });
    });
    return paths;
  };

  const fromLayers = (layers, getPaths, penWidthOf) => {
    const paths = [];
    (layers || []).forEach((layer) => {
      if (!layer || layer.visible === false || layer.isGroup) return;
      const width = Number(penWidthOf && penWidthOf(layer)) > 0 ? Number(penWidthOf(layer)) : 0.35;
      (getPaths(layer) || []).forEach((pts) => { if (Array.isArray(pts) && pts.length > 1) paths.push({ points: pts, width }); });
    });
    return paths;
  };

  const lerp = (a, b, t) => Math.round(a + (b - a) * t);
  const colorFor = (count, saturateAt) => {
    const cfg = CFG();
    if (!(count > 0)) return [0, 0, 0, 0];
    const sat = Math.max(2, saturateAt || cfg.saturateAt);
    const t = Math.min(1, (count - 1) / (sat - 1));
    const lo = cfg.ramp.low; const hi = cfg.ramp.high;
    return [lerp(lo[0], hi[0], t), lerp(lo[1], hi[1], t), lerp(lo[2], hi[2], t), Math.round(255 * cfg.alpha)];
  };

  const toRGBA = (heat, opts) => {
    const out = new Uint8ClampedArray(heat.cols * heat.rows * 4);
    const sat = (opts && opts.saturateAt) || CFG().saturateAt;
    const lut = [];
    for (let i = 0; i <= Math.min(heat.max, 65535); i += 1) lut.push(colorFor(i, sat));
    for (let i = 0; i < heat.counts.length; i += 1) {
      const c = lut[heat.counts[i]]; const o = i * 4;
      out[o] = c[0]; out[o + 1] = c[1]; out[o + 2] = c[2]; out[o + 3] = c[3];
    }
    return out;
  };

  const countAt = (heat, x, y) => {
    if (!heat || !heat.ok) return 0;
    const cx = Math.floor((x - heat.originX) / heat.cell);
    const cy = Math.floor((y - heat.originY) / heat.cell);
    if (cx < 0 || cy < 0 || cx >= heat.cols || cy >= heat.rows) return 0;
    return heat.counts[cy * heat.cols + cx];
  };

  Vectura.InkHeatmap = { compute, computeAsync, computeCore, fromJob, fromLayers, colorFor, toRGBA, countAt, boundsOf };
  if (typeof module !== 'undefined' && module.exports) module.exports = Vectura.InkHeatmap;
})();
