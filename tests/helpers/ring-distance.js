/**
 * Drawing similarity metric for the Noise Torus -> Topoform conversion.
 *
 * Both drawings are resampled at `step` mm (default 0.5). The score is the symmetric mean nearest-point
 * distance (chamfer): half the sum of mean(old -> new) and mean(new -> old). The 95th percentile pools the
 * nearest distances of both directions. Both are also given as a percentage of the OLD drawing's bbox diagonal.
 * `iou` is the bbox intersection over union. `lengthRatio` is new total length / old total length.
 * Nearest neighbours use a uniform grid hash. Pure; no DOM.
 */
(() => {
  // Accepts [{x,y}...], [[x,y]...] or { points: [[x,y]...] }.
  const toPoints = (path) => {
    const src = Array.isArray(path) ? path : (path && path.points) || [];
    return src.map((pt) => (Array.isArray(pt) ? { x: pt[0], y: pt[1] } : { x: pt.x, y: pt.y }))
      .filter((pt) => Number.isFinite(pt.x) && Number.isFinite(pt.y));
  };

  const pathLength = (pts) => {
    let len = 0;
    for (let i = 1; i < pts.length; i++) len += Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y);
    return len;
  };

  const resamplePath = (pts, step, out) => {
    if (pts.length === 1) { out.push(pts[0]); return; }
    for (let i = 1; i < pts.length; i++) {
      const a = pts[i - 1]; const b = pts[i];
      const len = Math.hypot(b.x - a.x, b.y - a.y);
      const n = Math.max(1, Math.ceil(len / step));
      for (let k = 0; k < n; k++) out.push({ x: a.x + ((b.x - a.x) * k) / n, y: a.y + ((b.y - a.y) * k) / n });
    }
    out.push(pts[pts.length - 1]);
  };

  const prepare = (paths, step) => {
    const list = (paths || []).map(toPoints).filter((pts) => pts.length > 0);
    const samples = [];
    let length = 0;
    let minX = Infinity; let minY = Infinity; let maxX = -Infinity; let maxY = -Infinity;
    list.forEach((pts) => {
      length += pathLength(pts);
      resamplePath(pts, step, samples);
      pts.forEach((pt) => {
        if (pt.x < minX) minX = pt.x;
        if (pt.x > maxX) maxX = pt.x;
        if (pt.y < minY) minY = pt.y;
        if (pt.y > maxY) maxY = pt.y;
      });
    });
    return { samples, length, bbox: { minX, minY, maxX, maxY } };
  };

  const buildGrid = (pts, cell) => {
    const map = new Map();
    pts.forEach((pt, i) => {
      const key = `${Math.floor(pt.x / cell)},${Math.floor(pt.y / cell)}`;
      const list = map.get(key);
      if (list) list.push(i); else map.set(key, [i]);
    });
    return { map, cell, pts };
  };

  const nearest = (grid, x, y, maxRing = 400) => {
    const { map, cell, pts } = grid;
    const cx = Math.floor(x / cell); const cy = Math.floor(y / cell);
    let best = Infinity;
    for (let ring = 0; ring <= maxRing; ring++) {
      if (best <= (ring - 1) * cell) break;
      for (let gx = cx - ring; gx <= cx + ring; gx++) {
        for (let gy = cy - ring; gy <= cy + ring; gy++) {
          if (ring > 0 && Math.abs(gx - cx) !== ring && Math.abs(gy - cy) !== ring) continue;
          const list = map.get(`${gx},${gy}`);
          if (!list) continue;
          for (let k = 0; k < list.length; k++) {
            const p = pts[list[k]];
            const d = Math.hypot(p.x - x, p.y - y);
            if (d < best) best = d;
          }
        }
      }
    }
    return best;
  };

  const percentile = (sorted, q) => (sorted.length ? sorted[Math.min(sorted.length - 1, Math.floor(q * sorted.length))] : 0);

  const compareDrawings = (oldPaths, newPaths, opts = {}) => {
    const step = opts.step || 0.5;
    const a = prepare(oldPaths, step);
    const b = prepare(newPaths, step);
    if (!a.samples.length || !b.samples.length) {
      return { meanMm: Infinity, p95Mm: Infinity, meanPct: Infinity, p95Pct: Infinity, iou: 0, lengthRatio: 0, diag: 0 };
    }
    const diag = Math.hypot(a.bbox.maxX - a.bbox.minX, a.bbox.maxY - a.bbox.minY) || 1;
    const cell = opts.cell || 2;
    const ga = buildGrid(a.samples, cell); const gb = buildGrid(b.samples, cell);
    const dAB = a.samples.map((pt) => nearest(gb, pt.x, pt.y));
    const dBA = b.samples.map((pt) => nearest(ga, pt.x, pt.y));
    const mean = (arr) => arr.reduce((s, d) => s + d, 0) / arr.length;
    const meanMm = (mean(dAB) + mean(dBA)) / 2;
    const pooled = dAB.concat(dBA).sort((x, y) => x - y);
    const p95Mm = percentile(pooled, 0.95);
    const ix = Math.max(0, Math.min(a.bbox.maxX, b.bbox.maxX) - Math.max(a.bbox.minX, b.bbox.minX));
    const iy = Math.max(0, Math.min(a.bbox.maxY, b.bbox.maxY) - Math.max(a.bbox.minY, b.bbox.minY));
    const area = (bb) => (bb.maxX - bb.minX) * (bb.maxY - bb.minY);
    const inter = ix * iy;
    const union = area(a.bbox) + area(b.bbox) - inter;
    return {
      meanMm, p95Mm, diag,
      meanPct: (meanMm / diag) * 100,
      p95Pct: (p95Mm / diag) * 100,
      iou: union > 0 ? inter / union : 0,
      lengthRatio: a.length > 0 ? b.length / a.length : 0,
    };
  };

  const api = { compareDrawings, prepare };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})();
