/*
 * Point-cloud comparison for contour parity tests.
 * resamplePaths: polylines ({x,y}[]) -> points about `spacing` apart (path ends kept).
 * cloudDistance: symmetric nearest-point mean and p95 (mm) via a grid hash, plus total-length ratio.
 */
const pathLength = (pts) => {
  let len = 0;
  for (let i = 1; i < pts.length; i++) len += Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y);
  return len;
};

const resamplePath = (pts, spacing) => {
  const out = [];
  if (!pts.length) return out;
  out.push({ x: pts[0].x, y: pts[0].y });
  let carry = 0;
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1];
    const b = pts[i];
    const seg = Math.hypot(b.x - a.x, b.y - a.y);
    if (seg < 1e-12) continue;
    let d = spacing - carry;
    while (d <= seg) {
      const t = d / seg;
      out.push({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
      d += spacing;
    }
    carry = seg - (d - spacing);
  }
  const last = pts[pts.length - 1];
  const tail = out[out.length - 1];
  if (Math.hypot(last.x - tail.x, last.y - tail.y) > 1e-9) out.push({ x: last.x, y: last.y });
  return out;
};

const resamplePaths = (paths, spacing = 1) => paths.map((p) => resamplePath(p, spacing)).filter((p) => p.length);

const totalLength = (paths) => paths.reduce((s, p) => s + pathLength(p), 0);

const flatten = (paths) => {
  const pts = [];
  paths.forEach((p) => p.forEach((pt) => pts.push(pt)));
  return pts;
};

// Grid hash of polyline segments (each segment is registered in every cell its bbox touches).
const buildSegmentGrid = (paths, cell) => {
  const map = new Map();
  paths.forEach((pts) => {
    for (let i = 1; i < pts.length; i++) {
      const a = pts[i - 1];
      const b = pts[i];
      const seg = [a.x, a.y, b.x, b.y];
      const x0 = Math.floor(Math.min(a.x, b.x) / cell);
      const x1 = Math.floor(Math.max(a.x, b.x) / cell);
      const y0 = Math.floor(Math.min(a.y, b.y) / cell);
      const y1 = Math.floor(Math.max(a.y, b.y) / cell);
      for (let gy = y0; gy <= y1; gy++) {
        for (let gx = x0; gx <= x1; gx++) {
          const key = `${gx},${gy}`;
          if (!map.has(key)) map.set(key, []);
          map.get(key).push(seg);
        }
      }
    }
    if (pts.length === 1) {
      const key = `${Math.floor(pts[0].x / cell)},${Math.floor(pts[0].y / cell)}`;
      if (!map.has(key)) map.set(key, []);
      map.get(key).push([pts[0].x, pts[0].y, pts[0].x, pts[0].y]);
    }
  });
  return map;
};

const segDist = (px, py, s) => {
  const dx = s[2] - s[0];
  const dy = s[3] - s[1];
  const l2 = dx * dx + dy * dy;
  let t = l2 > 0 ? ((px - s[0]) * dx + (py - s[1]) * dy) / l2 : 0;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(px - (s[0] + dx * t), py - (s[1] + dy * t));
};

// Distance from pt to the nearest segment; rings expand until the best distance is provably final.
const nearest = (grid, cell, pt, maxRings = 400) => {
  const cx = Math.floor(pt.x / cell);
  const cy = Math.floor(pt.y / cell);
  let best = Infinity;
  for (let r = 0; r <= maxRings; r++) {
    for (let gy = cy - r; gy <= cy + r; gy++) {
      for (let gx = cx - r; gx <= cx + r; gx++) {
        if (Math.max(Math.abs(gx - cx), Math.abs(gy - cy)) !== r) continue;
        const list = grid.get(`${gx},${gy}`);
        if (!list) continue;
        for (let i = 0; i < list.length; i++) {
          const d = segDist(pt.x, pt.y, list[i]);
          if (d < best) best = d;
        }
      }
    }
    if (best <= r * cell) break;
  }
  return best;
};

const percentile = (sorted, q) => {
  if (!sorted.length) return 0;
  return sorted[Math.min(sorted.length - 1, Math.floor(q * sorted.length))];
};

/**
 * a, b: arrays of paths ({x,y}[]). Symmetric: samples of each (every `spacing` mm) are measured to
 * the polyline of the other, so a coarse fixture polyline carries no sampling-phase error.
 * Returns { mean, p95, max, lengthRatio } where lengthRatio = length(b) / length(a).
 */
const cloudDistance = (a, b, { spacing = 1, cell = 4 } = {}) => {
  const sa = flatten(resamplePaths(a, spacing));
  const sb = flatten(resamplePaths(b, spacing));
  const la = totalLength(a);
  const lb = totalLength(b);
  if (!sa.length || !sb.length) {
    const same = sa.length === sb.length;
    return { mean: same ? 0 : Infinity, p95: same ? 0 : Infinity, max: same ? 0 : Infinity, lengthRatio: same ? 1 : 0 };
  }
  const ga = buildSegmentGrid(a, cell);
  const gb = buildSegmentGrid(b, cell);
  const dists = sa.map((pt) => nearest(gb, cell, pt)).concat(sb.map((pt) => nearest(ga, cell, pt)));
  dists.sort((x, y) => x - y);
  const mean = dists.reduce((s, d) => s + d, 0) / dists.length;
  return { mean, p95: percentile(dists, 0.95), max: dists[dists.length - 1], lengthRatio: la > 0 ? lb / la : 0 };
};

// Fixture encoding: each path is [x0, y0, dx1, dy1, ...] in integer units of 1/scale mm (deltas from the previous point).
const encodePaths = (paths, scale = 10) =>
  paths.map((pts) => {
    const arr = [];
    let px = 0;
    let py = 0;
    pts.forEach((pt, i) => {
      const x = Math.round(pt.x * scale);
      const y = Math.round(pt.y * scale);
      arr.push(i === 0 ? x : x - px, i === 0 ? y : y - py);
      px = x;
      py = y;
    });
    return arr;
  });

const pathsFromFlat = (flat, scale = 10) =>
  flat.map((arr) => {
    const pts = [];
    let x = 0;
    let y = 0;
    for (let i = 0; i < arr.length; i += 2) {
      x = i === 0 ? arr[0] : x + arr[i];
      y = i === 0 ? arr[1] : y + arr[i + 1];
      pts.push({ x: x / scale, y: y / scale });
    }
    return pts;
  });

module.exports = { resamplePath, resamplePaths, pathLength, totalLength, cloudDistance, encodePaths, pathsFromFlat };
