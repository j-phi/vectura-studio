/*
 * Path similarity for "looks very similar, not pixel-identical" checks (algorithm consolidation).
 *
 * summarize(paths)   -> a compact, committable fingerprint of a drawing:
 *                       total length, points sampled every `stepMm` along the ink, and an ink-length grid.
 * compare(fp, paths) -> how far a new drawing is from a fingerprint:
 *                       lengthRatio  new length / old length
 *                       meanDist     mean distance (mm) from each old sample to the nearest new segment
 *                       p95Dist      95th percentile of the same distances
 *                       gridDiff     sum |old - new| ink per cell / sum old ink (0 = same ink everywhere)
 */
const round = (v, d) => Math.round(v * d) / d;

const segmentsOf = (paths) => {
  const segs = [];
  (paths || []).forEach((path) => {
    for (let i = 1; i < (path || []).length; i++) segs.push([path[i - 1].x, path[i - 1].y, path[i].x, path[i].y]);
  });
  return segs;
};

const inkGrid = (segs, bounds, cell) => {
  const cols = Math.ceil(bounds.width / cell);
  const rows = Math.ceil(bounds.height / cell);
  const ink = new Array(cols * rows).fill(0);
  segs.forEach(([x0, y0, x1, y1]) => {
    const len = Math.hypot(x1 - x0, y1 - y0);
    const n = Math.max(1, Math.ceil(len / (cell / 2)));
    for (let k = 0; k < n; k++) {
      const t = (k + 0.5) / n;
      const cx = Math.floor((x0 + (x1 - x0) * t) / cell);
      const cy = Math.floor((y0 + (y1 - y0) * t) / cell);
      if (cx >= 0 && cy >= 0 && cx < cols && cy < rows) ink[cy * cols + cx] += len / n;
    }
  });
  return { cell, cols, rows, ink };
};

const summarize = (paths, bounds, { stepMm = 5, cellMm = 4 } = {}) => {
  const segs = segmentsOf(paths);
  let length = 0;
  const samples = [];
  let next = 0;
  segs.forEach(([x0, y0, x1, y1]) => {
    const len = Math.hypot(x1 - x0, y1 - y0);
    while (next <= length + len) {
      const t = len > 0 ? (next - length) / len : 0;
      samples.push([round(x0 + (x1 - x0) * t, 100), round(y0 + (y1 - y0) * t, 100)]);
      next += stepMm;
    }
    length += len;
  });
  const grid = inkGrid(segs, bounds, cellMm);
  grid.ink = grid.ink.map((v) => round(v, 10));
  return { length: round(length, 10), pointCount: (paths || []).reduce((s, p) => s + p.length, 0), samples, grid };
};

const distToSeg = (px, py, [x0, y0, x1, y1]) => {
  const dx = x1 - x0;
  const dy = y1 - y0;
  const l2 = dx * dx + dy * dy;
  const t = l2 > 0 ? Math.max(0, Math.min(1, ((px - x0) * dx + (py - y0) * dy) / l2)) : 0;
  return Math.hypot(px - (x0 + dx * t), py - (y0 + dy * t));
};

const compare = (fp, paths, bounds) => {
  const segs = segmentsOf(paths);
  const cell = 2;
  const buckets = new Map();
  const key = (cx, cy) => cx * 100003 + cy;
  segs.forEach((s, i) => {
    const xa = Math.floor(Math.min(s[0], s[2]) / cell);
    const xb = Math.floor(Math.max(s[0], s[2]) / cell);
    const ya = Math.floor(Math.min(s[1], s[3]) / cell);
    const yb = Math.floor(Math.max(s[1], s[3]) / cell);
    for (let cx = xa; cx <= xb; cx++) {
      for (let cy = ya; cy <= yb; cy++) {
        const k = key(cx, cy);
        if (!buckets.has(k)) buckets.set(k, []);
        buckets.get(k).push(i);
      }
    }
  });
  const nearest = (px, py) => {
    const cx = Math.floor(px / cell);
    const cy = Math.floor(py / cell);
    let best = Infinity;
    for (let ring = 0; ring < 60; ring++) {
      for (let ix = cx - ring; ix <= cx + ring; ix++) {
        for (let iy = cy - ring; iy <= cy + ring; iy++) {
          if (Math.max(Math.abs(ix - cx), Math.abs(iy - cy)) !== ring) continue;
          (buckets.get(key(ix, iy)) || []).forEach((i) => { best = Math.min(best, distToSeg(px, py, segs[i])); });
        }
      }
      if (best <= ring * cell) break;
    }
    return best;
  };
  const dists = fp.samples.map(([x, y]) => nearest(x, y)).sort((a, b) => a - b);
  const meanDist = dists.reduce((s, d) => s + d, 0) / Math.max(1, dists.length);
  const p95Dist = dists[Math.min(dists.length - 1, Math.floor(dists.length * 0.95))] || 0;
  const now = summarize(paths, bounds, { cellMm: fp.grid.cell });
  let diff = 0;
  let total = 0;
  fp.grid.ink.forEach((v, i) => { diff += Math.abs(v - (now.grid.ink[i] || 0)); total += v; });
  return { lengthRatio: now.length / fp.length, meanDist, p95Dist, gridDiff: total > 0 ? diff / total : 0 };
};

module.exports = { summarize, compare };
