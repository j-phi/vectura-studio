/**
 * Algorithm utilities — shared math helpers used across algorithms, UI, and renderer.
 *
 * Consolidates redefinitions of clamp / clamp01 / lerp / frac / applyPad that
 * previously lived inline in 15+ files. Behavior must be byte-identical to the
 * pre-consolidation locals; do not optimize or change signatures here.
 *
 * `applyTile` is intentionally NOT exposed: its existing inline copies vary in
 * small but observable ways per algorithm (padding cap, spiral factor, checker
 * flip, wave amplitude). Each algorithm continues to define its own.
 */
(() => {
  const Vectura = (window.Vectura = window.Vectura || {});

  const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
  const clamp01 = (value) => Math.max(0, Math.min(1, value));
  const lerp = (a, b, t) => a + (b - a) * t;
  const frac = (v) => v - Math.floor(v);
  const applyPad = (t, pad) => {
    if (pad <= 0) return t;
    const span = 1 - pad * 2;
    if (span <= 0) return 0.5;
    return Math.max(0, Math.min(1, (t - pad) / span));
  };

  // Split a polyline into runs inside a disc; `whole` is true when no point left the disc.
  const clipToDisc = (pts, cx, cy, r) => {
    const runs = [];
    let run = null;
    let whole = true;
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i];
      const b = pts[i + 1];
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const fx = a.x - cx;
      const fy = a.y - cy;
      const A = dx * dx + dy * dy;
      const C = fx * fx + fy * fy - r * r;
      if (A < 1e-18) { if (C > 0) { whole = false; run = null; } continue; }
      const B = 2 * (fx * dx + fy * dy);
      const disc = B * B - 4 * A * C;
      if (disc < 0) { run = null; whole = false; continue; }
      const sq = Math.sqrt(disc);
      const t0 = Math.max(0, (-B - sq) / (2 * A));
      const t1 = Math.min(1, (-B + sq) / (2 * A));
      if (t0 > t1) { run = null; whole = false; continue; }
      if (t0 > 0 || t1 < 1) whole = false;
      const p0 = { x: a.x + dx * t0, y: a.y + dy * t0 };
      const p1 = { x: a.x + dx * t1, y: a.y + dy * t1 };
      if (!run || t0 > 0) { run = [p0]; runs.push(run); }
      run.push(p1);
    }
    return { runs, whole };
  };

  // Iso-contours of a scalar grid by marching squares. `field` is rows of columns (field[y][x]),
  // `levels` the thresholds; the result is one array of polylines per level (same order as `levels`).
  // opts: { left, top, cellW, cellH } place the grid in page space; `refine(pt, level)` (optional)
  // moves each segment end point before the segments are linked (Topo's gradient trace). A corner
  // counts as inside when it is strictly above the level; the saddle cases (5, 10) pick their
  // joining by the cell-centre mean. Segments link by their end points rounded to 0.001, so two
  // segments meet only where their points coincide. Moved verbatim from Topo (byte-identical).
  const ISO_CASES = {
    1: [[3, 0]],
    2: [[0, 1]],
    3: [[3, 1]],
    4: [[1, 2]],
    5: [[3, 2], [0, 1]],
    6: [[0, 2]],
    7: [[3, 2]],
    8: [[2, 3]],
    9: [[0, 2]],
    10: [[0, 3], [1, 2]],
    11: [[1, 2]],
    12: [[1, 3]],
    13: [[0, 1]],
    14: [[3, 0]],
  };

  const isoInterp = (p1, p2, v1, v2, t) => {
    const denom = v2 - v1 || 1e-6;
    const ratio = (t - v1) / denom;
    return { x: p1.x + (p2.x - p1.x) * ratio, y: p1.y + (p2.y - p1.y) * ratio };
  };

  const linkIsoSegments = (segments) => {
    const key = (pt) => `${pt.x.toFixed(3)},${pt.y.toFixed(3)}`;
    const map = new Map();
    segments.forEach((seg, idx) => {
      const k0 = key(seg[0]);
      const k1 = key(seg[1]);
      if (!map.has(k0)) map.set(k0, []);
      if (!map.has(k1)) map.set(k1, []);
      map.get(k0).push({ idx, end: 0 });
      map.get(k1).push({ idx, end: 1 });
    });
    const used = new Set();
    const paths = [];
    segments.forEach((seg, idx) => {
      if (used.has(idx)) return;
      used.add(idx);
      const path = [seg[0], seg[1]];
      let extended = true;
      while (extended) {
        extended = false;
        const endKey = key(path[path.length - 1]);
        const matches = map.get(endKey) || [];
        const nextMatch = matches.find((m) => !used.has(m.idx));
        if (nextMatch) {
          used.add(nextMatch.idx);
          const nextSeg = segments[nextMatch.idx];
          const nextPt = nextMatch.end === 0 ? nextSeg[1] : nextSeg[0];
          path.push(nextPt);
          extended = true;
        }
        const startKey = key(path[0]);
        const matchesStart = map.get(startKey) || [];
        const prevMatch = matchesStart.find((m) => !used.has(m.idx));
        if (prevMatch) {
          used.add(prevMatch.idx);
          const prevSeg = segments[prevMatch.idx];
          const prevPt = prevMatch.end === 0 ? prevSeg[1] : prevSeg[0];
          path.unshift(prevPt);
          extended = true;
        }
      }
      paths.push(path);
    });
    return paths;
  };

  const isoContours = (field, levels, opts = {}) => {
    const rows = field.length - 1;
    const cols = rows >= 0 ? field[0].length - 1 : 0;
    const { left = 0, top = 0, cellW = 1, cellH = 1, refine } = opts;
    return (levels || []).map((threshold) => {
      const segments = [];
      for (let y = 0; y < rows; y++) {
        for (let x = 0; x < cols; x++) {
          const v0 = field[y][x];
          const v1 = field[y][x + 1];
          const v2 = field[y + 1][x + 1];
          const v3 = field[y + 1][x];
          const p0 = { x: left + x * cellW, y: top + y * cellH };
          const p1 = { x: left + (x + 1) * cellW, y: top + y * cellH };
          const p2 = { x: left + (x + 1) * cellW, y: top + (y + 1) * cellH };
          const p3 = { x: left + x * cellW, y: top + (y + 1) * cellH };
          const c0 = v0 > threshold ? 1 : 0;
          const c1 = v1 > threshold ? 1 : 0;
          const c2 = v2 > threshold ? 1 : 0;
          const c3 = v3 > threshold ? 1 : 0;
          const idx = c0 | (c1 << 1) | (c2 << 2) | (c3 << 3);
          if (idx === 0 || idx === 15) continue;
          let edges = ISO_CASES[idx];
          if (idx === 5 || idx === 10) {
            const center = (v0 + v1 + v2 + v3) / 4;
            if (idx === 5) edges = center > threshold ? [[3, 0], [1, 2]] : [[3, 2], [0, 1]];
            if (idx === 10) edges = center > threshold ? [[0, 1], [2, 3]] : [[0, 3], [1, 2]];
          }
          edges.forEach(([e0, e1]) => {
            const edgePoint = (edge) => {
              switch (edge) {
                case 0:
                  return isoInterp(p0, p1, v0, v1, threshold);
                case 1:
                  return isoInterp(p1, p2, v1, v2, threshold);
                case 2:
                  return isoInterp(p2, p3, v2, v3, threshold);
                case 3:
                  return isoInterp(p3, p0, v3, v0, threshold);
                default:
                  return p0;
              }
            };
            let a = edgePoint(e0);
            let b = edgePoint(e1);
            if (refine) {
              a = refine(a, threshold);
              b = refine(b, threshold);
            }
            segments.push([a, b]);
          });
        }
      }
      return linkIsoSegments(segments);
    });
  };

  window.Vectura.AlgorithmUtils = {
    clamp,
    clamp01,
    lerp,
    frac,
    applyPad,
    clipToDisc,
    isoContours,
  };

  // Asset epoch — a counter that anything memoizing algorithm output can fold into its
  // cache key, bumped whenever an asynchronously-loaded asset lands.
  //
  // Several algorithms render a FALLBACK when an asset the params only NAME hasn't
  // arrived yet: `text` draws built-in stroke letterforms until a Google face is fetched
  // and parsed; the picture algorithms draw a procedural sphere until `imageSrc` decodes
  // into IMAGE_SOURCES. The params — and so any key derived from them — are identical
  // before and after. A params-only cache therefore pins the fallback render forever.
  // Bumping this on arrival retires those entries. Callers must be defensive about load
  // order and go through Vectura.bumpAssetEpoch().
  window.Vectura.ASSET_EPOCH = window.Vectura.ASSET_EPOCH || 0;
  window.Vectura.bumpAssetEpoch = () => {
    window.Vectura.ASSET_EPOCH = (window.Vectura.ASSET_EPOCH || 0) + 1;
    return window.Vectura.ASSET_EPOCH;
  };
})();
