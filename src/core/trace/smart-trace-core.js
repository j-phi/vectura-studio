/**
 * Smart Trace core: bitmap -> vector, pure and DOM-free (runs on the main thread, in tests and in
 * smart-trace-worker.js). Coordinates in and out are traced-raster pixels; the algorithm maps them to mm.
 *
 *   Shapes:      downsample -> k-means palette -> per-colour mask -> marching squares (blurred mask, 0.5
 *                iso) -> speckle/sliver filter -> RDP simplify -> Potrace-style corner detection ->
 *                smooth cubic beziers (sharp corners keep null handles). Holes are separate rings
 *                flagged `hole` (even-odd).
 *   Centre-line: threshold -> speckle removal -> Zhang-Suen thinning -> skeleton graph -> prune short
 *                spurs -> smooth open beziers.
 *
 * Result: { mode, width, height, layers:[{ index, color, luminance, shapes:[ring...] }] | strokes:[...],
 *           notes:[{ control, message }], stats }
 * A ring/stroke is { anchors:[{x,y,in:{x,y}|null,out:{x,y}|null,corner}], closed, hole?, shapeId?, area? }.
 */
(function registerSmartTraceCore(root) {
  'use strict';
  const Vectura = (root.Vectura = root.Vectura || {});
  const CFG = () => Vectura.SMART_TRACE_CONFIG || {
    maxSide: 480, draftSide: 128, minColors: 2, maxColors: 16, kmeansSamples: 6000, kmeansIterations: 14,
    minShapeWidthPx: 2, maxRings: 3000, maxNodes: 40000, maxStrokes: 3000, fitTolerancePx: 0.45,
    fitToleranceSmoothPx: 2.2, cornerWindowPx: 3, cornerWindowSmoothPx: 5,
  };
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  const finite = (v, d) => (v !== null && v !== '' && Number.isFinite(Number(v)) ? Number(v) : d);

  /* ---------------------------------------------------------------- raster */

  // Box-average an RGBA raster down so its long side is <= maxSide, compositing alpha over white.
  const downsample = (img, maxSide) => {
    const sw = img.width; const sh = img.height; const src = img.data;
    const scale = Math.min(1, maxSide / Math.max(sw, sh));
    const w = Math.max(1, Math.round(sw * scale)); const h = Math.max(1, Math.round(sh * scale));
    const rgb = new Uint8ClampedArray(w * h * 3);
    for (let y = 0; y < h; y++) {
      const y0 = Math.floor((y * sh) / h); const y1 = Math.max(y0 + 1, Math.floor(((y + 1) * sh) / h));
      for (let x = 0; x < w; x++) {
        const x0 = Math.floor((x * sw) / w); const x1 = Math.max(x0 + 1, Math.floor(((x + 1) * sw) / w));
        let r = 0; let g = 0; let b = 0; let n = 0;
        for (let yy = y0; yy < y1; yy++) {
          for (let xx = x0; xx < x1; xx++) {
            const i = (yy * sw + xx) * 4; const a = src[i + 3] / 255;
            r += src[i] * a + 255 * (1 - a); g += src[i + 1] * a + 255 * (1 - a); b += src[i + 2] * a + 255 * (1 - a); n++;
          }
        }
        const o = (y * w + x) * 3;
        rgb[o] = r / n; rgb[o + 1] = g / n; rgb[o + 2] = b / n;
      }
    }
    return { width: w, height: h, rgb };
  };

  const lum = (r, g, b) => (r * 0.2126 + g * 0.7152 + b * 0.0722) / 255;
  const hex = (r, g, b) => `#${[r, g, b].map((v) => Math.round(clamp(v, 0, 255)).toString(16).padStart(2, '0')).join('')}`;

  /* --------------------------------------------------------------- k-means */

  // Deterministic: k-means++ seeding from a fixed LCG, then Lloyd iterations on a strided pixel sample.
  const kmeans = (rgb, w, h, k, opts = {}) => {
    const cfg = CFG();
    const n = w * h;
    const stride = Math.max(1, Math.floor(n / (opts.samples || cfg.kmeansSamples)));
    const sample = [];
    for (let i = 0; i < n; i += stride) sample.push(i);
    let seed = 1234567;
    const rnd = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; };
    const px = (i) => [rgb[i * 3], rgb[i * 3 + 1], rgb[i * 3 + 2]];
    const d2 = (a, b) => (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2;
    const cents = [px(sample[Math.floor(rnd() * sample.length)])];
    const best = new Float64Array(sample.length).fill(Infinity);
    while (cents.length < k) {
      const last = cents[cents.length - 1];
      let total = 0;
      for (let s = 0; s < sample.length; s++) { const d = d2(px(sample[s]), last); if (d < best[s]) best[s] = d; total += best[s]; }
      if (total <= 1e-9) break; // fewer distinct colours than k
      let r = rnd() * total; let pick = sample.length - 1;
      for (let s = 0; s < sample.length; s++) { r -= best[s]; if (r <= 0) { pick = s; break; } }
      cents.push(px(sample[pick]));
    }
    const kk = cents.length;
    const assign = new Int32Array(sample.length);
    for (let it = 0; it < (opts.iterations || cfg.kmeansIterations); it++) {
      const sum = Array.from({ length: kk }, () => [0, 0, 0, 0]);
      let moved = 0;
      for (let s = 0; s < sample.length; s++) {
        const p = px(sample[s]); let bi = 0; let bd = Infinity;
        for (let c = 0; c < kk; c++) { const d = d2(p, cents[c]); if (d < bd) { bd = d; bi = c; } }
        if (assign[s] !== bi) { assign[s] = bi; moved++; }
        sum[bi][0] += p[0]; sum[bi][1] += p[1]; sum[bi][2] += p[2]; sum[bi][3]++;
      }
      for (let c = 0; c < kk; c++) if (sum[c][3]) cents[c] = [sum[c][0] / sum[c][3], sum[c][1] / sum[c][3], sum[c][2] / sum[c][3]];
      if (!moved && it > 0) break;
    }
    // Label every pixel, then drop empty clusters and order by luminance (darkest first).
    const raw = new Uint8Array(n); const counts = new Int32Array(kk);
    for (let i = 0; i < n; i++) {
      const r = rgb[i * 3]; const g = rgb[i * 3 + 1]; const b = rgb[i * 3 + 2];
      let bi = 0; let bd = Infinity;
      for (let c = 0; c < kk; c++) {
        const q = cents[c]; const d = (r - q[0]) ** 2 + (g - q[1]) ** 2 + (b - q[2]) ** 2;
        if (d < bd) { bd = d; bi = c; }
      }
      raw[i] = bi; counts[bi]++;
    }
    const order = [];
    for (let c = 0; c < kk; c++) if (counts[c] > 0) order.push(c);
    order.sort((a, b) => lum(...cents[a]) - lum(...cents[b]));
    const remap = new Int32Array(kk).fill(-1);
    order.forEach((c, i) => { remap[c] = i; });
    const labels = new Uint8Array(n);
    for (let i = 0; i < n; i++) labels[i] = remap[raw[i]];
    const centroids = order.map((c) => cents[c].map((v) => Math.round(v)));
    return { labels, centroids, counts: order.map((c) => counts[c]) };
  };

  /* ------------------------------------------------------- marching squares */

  // Separable [1,2,3,2,1]/9 blur of a mask into a zero-padded float field (1 node of padding all round).
  const maskField = (mask, w, h) => {
    const W = w + 2; const H = h + 2;
    const a = new Float32Array(W * H); const b = new Float32Array(W * H);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) a[(y + 1) * W + x + 1] = mask[y * w + x];
    const k = [1, 2, 3, 2, 1];
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        let s = 0;
        for (let t = -2; t <= 2; t++) { const xx = x + t; if (xx >= 0 && xx < W) s += a[y * W + xx] * k[t + 2]; }
        b[y * W + x] = s / 9;
      }
    }
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        let s = 0;
        for (let t = -2; t <= 2; t++) { const yy = y + t; if (yy >= 0 && yy < H) s += b[yy * W + x] * k[t + 2]; }
        a[y * W + x] = s / 9;
      }
    }
    return { f: a, W, H };
  };

  // Marching squares at iso 0.5. Segments are directed with the inside on the walker's visual left, so
  // outer rings and holes come out with opposite signed area. Returns closed loops of {x,y} in pixel
  // coordinates (pixel (px,py) has its centre at (px+0.5, py+0.5)).
  const contours = (field) => {
    const { f, W, H } = field;
    const T = 0; const R = 1; const B = 2; const L = 3;
    const key = (kind, i, j) => (j * W + i) * 2 + kind; // kind 0 horizontal edge (i,j)-(i+1,j), 1 vertical (i,j)-(i,j+1)
    const edgeKey = (side, i, j) => (side === T ? key(0, i, j) : side === B ? key(0, i, j + 1) : side === L ? key(1, i, j) : key(1, i + 1, j));
    const next = new Map();
    const link = (a, b, i, j) => next.set(edgeKey(a, i, j), edgeKey(b, i, j));
    for (let j = 0; j < H - 1; j++) {
      for (let i = 0; i < W - 1; i++) {
        const tl = f[j * W + i]; const tr = f[j * W + i + 1]; const br = f[(j + 1) * W + i + 1]; const bl = f[(j + 1) * W + i];
        const c = (tl >= 0.5 ? 1 : 0) | (tr >= 0.5 ? 2 : 0) | (br >= 0.5 ? 4 : 0) | (bl >= 0.5 ? 8 : 0);
        if (c === 0 || c === 15) continue;
        switch (c) {
          case 1: link(L, T, i, j); break;
          case 2: link(T, R, i, j); break;
          case 4: link(R, B, i, j); break;
          case 8: link(B, L, i, j); break;
          case 3: link(L, R, i, j); break;
          case 6: link(T, B, i, j); break;
          case 12: link(R, L, i, j); break;
          case 9: link(B, T, i, j); break;
          case 14: link(T, L, i, j); break;
          case 13: link(R, T, i, j); break;
          case 11: link(B, R, i, j); break;
          case 7: link(L, B, i, j); break;
          case 5: if ((tl + tr + br + bl) / 4 >= 0.5) { link(R, T, i, j); link(L, B, i, j); } else { link(L, T, i, j); link(R, B, i, j); } break;
          case 10: if ((tl + tr + br + bl) / 4 >= 0.5) { link(T, L, i, j); link(B, R, i, j); } else { link(T, R, i, j); link(B, L, i, j); } break;
          default: break;
        }
      }
    }
    const pos = (k) => {
      const kind = k & 1; const cell = (k - kind) / 2; const j = Math.floor(cell / W); const i = cell - j * W;
      if (kind === 0) {
        const a = f[j * W + i]; const b = f[j * W + i + 1];
        return { x: i + (0.5 - a) / (b - a) - 0.5, y: j - 0.5 };
      }
      const a = f[j * W + i]; const b = f[(j + 1) * W + i];
      return { x: i - 0.5, y: j + (0.5 - a) / (b - a) - 0.5 };
    };
    // pos() above is in padded-node coordinates minus 1 (so node 1 -> pixel 0), then +0.5 to the pixel centre.
    const rings = [];
    const seen = new Set();
    for (const start of next.keys()) {
      if (seen.has(start)) continue;
      const ring = []; let k = start;
      while (k !== undefined && !seen.has(k)) { seen.add(k); const p = pos(k); ring.push({ x: p.x, y: p.y }); k = next.get(k); }
      if (k === start && ring.length >= 3) rings.push(ring);
    }
    return rings;
  };

  const signedArea = (pts) => {
    let a = 0;
    for (let i = 0, n = pts.length; i < n; i++) { const p = pts[i]; const q = pts[(i + 1) % n]; a += p.x * q.y - q.x * p.y; }
    return a / 2;
  };
  const perimeter = (pts, closed) => {
    let s = 0; const n = pts.length;
    for (let i = 0; i < (closed ? n : n - 1); i++) { const p = pts[i]; const q = pts[(i + 1) % n]; s += Math.hypot(q.x - p.x, q.y - p.y); }
    return s;
  };
  const inside = (pt, ring) => {
    let c = false;
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const a = ring[i]; const b = ring[j];
      if ((a.y > pt.y) !== (b.y > pt.y) && pt.x < ((b.x - a.x) * (pt.y - a.y)) / (b.y - a.y) + a.x) c = !c;
    }
    return c;
  };

  /* ------------------------------------------------------------ curve fitting */

  const distSeg = (p, a, b) => {
    const dx = b.x - a.x; const dy = b.y - a.y; const dd = dx * dx + dy * dy;
    if (dd < 1e-12) return Math.hypot(p.x - a.x, p.y - a.y);
    const t = clamp(((p.x - a.x) * dx + (p.y - a.y) * dy) / dd, 0, 1);
    return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy));
  };
  // Ramer-Douglas-Peucker over pts[lo..hi]; marks keep[]. Delegates to the shared Vectura.GeometryUtils.simplifyPath
  // (kept points come back in order, so one forward scan maps them to indices).
  const rdp = (pts, lo, hi, tol, keep) => {
    const run = pts.slice(lo, hi + 1);
    const kept = Vectura.GeometryUtils.simplifyPath(run, tol);
    let k = 0;
    for (let i = 0; i < run.length && k < kept.length; i++) {
      if (run[i] === kept[k]) { keep[lo + i] = 1; k++; }
    }
  };

  // Index `steps` px of arc length from i (direction +1/-1), cyclic when closed, clamped when open.
  const walkArc = (pts, i, dist, dir, closed) => {
    const n = pts.length; let acc = 0; let k = i;
    for (let c = 0; c < n; c++) {
      const nk = closed ? (k + dir + n) % n : k + dir;
      if (nk < 0 || nk >= n) return k;
      acc += Math.hypot(pts[nk].x - pts[k].x, pts[nk].y - pts[k].y); k = nk;
      if (acc >= dist) return k;
    }
    return k;
  };

  /**
   * Fit a dense polyline with few cubic bezier anchors. opts: closed, tol (px), cornerDeg, window (px).
   * Corners (turning angle >= cornerDeg measured over +/-window px of the dense contour) get null handles,
   * so runs between corners are straight unless the polyline bends, exactly like Potrace's alpha-max idea.
   */
  const fitCurve = (dense, opts) => {
    const closed = !!opts.closed;
    let pts = dense;
    if (closed && pts.length > 1 && Math.hypot(pts[0].x - pts[pts.length - 1].x, pts[0].y - pts[pts.length - 1].y) < 1e-6) pts = pts.slice(0, -1);
    const n = pts.length;
    if (n < 2) return null;
    const keep = new Uint8Array(n);
    keep[0] = 1;
    // Dense corner pass: turning angle over +/-window px at every contour point; local maxima over the
    // threshold are forced to be vertices (blur rounds corners, so RDP alone can straddle them).
    const denseTurn = new Float64Array(n); const denseCorner = new Uint8Array(n);
    for (let i = 0; i < n; i++) {
      if (!closed && (i === 0 || i === n - 1)) continue;
      const pb = pts[walkArc(pts, i, opts.window, -1, closed)]; const pa = pts[walkArc(pts, i, opts.window, 1, closed)];
      const v1x = pb.x - pts[i].x; const v1y = pb.y - pts[i].y; const v2x = pa.x - pts[i].x; const v2y = pa.y - pts[i].y;
      const l1 = Math.hypot(v1x, v1y); const l2 = Math.hypot(v2x, v2y);
      if (l1 < 1e-9 || l2 < 1e-9) continue;
      denseTurn[i] = 180 - (Math.acos(clamp((v1x * v2x + v1y * v2y) / (l1 * l2), -1, 1)) * 180) / Math.PI;
    }
    for (let i = 0; i < n; i++) {
      if (denseTurn[i] < opts.cornerDeg) continue;
      let top = true;
      for (const dir of [-1, 1]) {
        let k = i; let acc = 0;
        for (let c = 0; c < n && top; c++) {
          const nk = closed ? (k + dir + n) % n : k + dir;
          if (nk < 0 || nk >= n) break;
          acc += Math.hypot(pts[nk].x - pts[k].x, pts[nk].y - pts[k].y); k = nk;
          if (acc > opts.window) break;
          if (denseTurn[k] > denseTurn[i] || (denseTurn[k] === denseTurn[i] && dir < 0)) top = false;
        }
      }
      if (top) { denseCorner[i] = 1; keep[i] = 1; }
    }
    if (closed) {
      let far = 0; let fd = -1;
      for (let i = 1; i < n; i++) { const d = Math.hypot(pts[i].x - pts[0].x, pts[i].y - pts[0].y); if (d > fd) { fd = d; far = i; } }
      keep[far] = 1;
      rdp(pts, 0, far, opts.tol, keep);
      const wrap = pts.slice(far).concat([pts[0]]);
      const k2 = new Uint8Array(wrap.length); k2[0] = 1; k2[wrap.length - 1] = 1;
      rdp(wrap, 0, wrap.length - 1, opts.tol, k2);
      for (let i = 1; i < wrap.length - 1; i++) if (k2[i]) keep[far + i] = 1;
    } else {
      keep[n - 1] = 1;
      rdp(pts, 0, n - 1, opts.tol, keep);
    }
    let idx = [];
    for (let i = 0; i < n; i++) if (keep[i]) idx.push(i);
    const m0 = idx.length;
    if (m0 < 2 || (closed && m0 < 3)) return null;

    // Corner detection on the dense contour around each kept vertex.
    const turn = new Float64Array(m0);
    const isCorner = new Uint8Array(m0);
    for (let a = 0; a < m0; a++) {
      const i = idx[a];
      if (!closed && (a === 0 || a === m0 - 1)) { isCorner[a] = 1; continue; }
      const pb = pts[walkArc(pts, i, opts.window, -1, closed)]; const pa = pts[walkArc(pts, i, opts.window, 1, closed)];
      const v1x = pb.x - pts[i].x; const v1y = pb.y - pts[i].y; const v2x = pa.x - pts[i].x; const v2y = pa.y - pts[i].y;
      const l1 = Math.hypot(v1x, v1y); const l2 = Math.hypot(v2x, v2y);
      if (l1 < 1e-9 || l2 < 1e-9) continue;
      const cos = clamp((v1x * v2x + v1y * v2y) / (l1 * l2), -1, 1);
      turn[a] = 180 - (Math.acos(cos) * 180) / Math.PI;
      if (turn[a] >= opts.cornerDeg || denseCorner[i]) isCorner[a] = 1;
    }
    // A chamfered corner can flag two neighbouring vertices: keep the sharpest, drop the other node.
    const drop = new Uint8Array(m0);
    for (let a = 0; a < m0; a++) {
      if (!isCorner[a] || (!closed && (a === 0 || a === m0 - 1))) continue;
      for (const dlt of [-1, 1]) {
        const b = closed ? (a + dlt + m0) % m0 : a + dlt;
        if (b < 0 || b >= m0 || b === a || !isCorner[b]) continue;
        const pa2 = pts[idx[a]]; const pb2 = pts[idx[b]];
        if (Math.hypot(pa2.x - pb2.x, pa2.y - pb2.y) < 2 * opts.window) {
          if (turn[b] > turn[a] || (turn[b] === turn[a] && b < a)) { isCorner[a] = 0; drop[a] = 1; break; }
        }
      }
    }
    idx = idx.filter((_, a) => !drop[a]);
    const cornerFlags = []; { let q = 0; for (let a = 0; a < m0; a++) if (!drop[a]) cornerFlags[q++] = isCorner[a] === 1; }
    const m = idx.length;
    if (m < 2 || (closed && m < 3)) return null;

    const P = idx.map((i) => pts[i]);
    const anchors = P.map((p, a) => ({ x: p.x, y: p.y, in: null, out: null, corner: cornerFlags[a] }));
    // Unit tangent at dense index i looking `dir` (+1 forward, -1 backward) along the contour. Smooth nodes use
    // the central direction (so in/out handles are collinear); corners use the one-sided direction.
    const unit = (dx, dy) => { const l = Math.hypot(dx, dy); return l < 1e-9 ? null : { x: dx / l, y: dy / l }; };
    const tangentAt = (a, dir) => {
      const i = idx[a]; const cur = pts[i];
      const f = pts[walkArc(pts, i, opts.window, 1, closed)]; const bk = pts[walkArc(pts, i, opts.window, -1, closed)];
      if (cornerFlags[a]) { const q = dir > 0 ? f : bk; const u = unit(q.x - cur.x, q.y - cur.y); return u && (dir > 0 ? u : u); }
      const u = unit(f.x - bk.x, f.y - bk.y);
      return u && (dir > 0 ? u : { x: -u.x, y: -u.y });
    };
    const segCount = closed ? m : m - 1;
    for (let a = 0; a < segCount; a++) {
      const b = (a + 1) % m;
      const i0 = idx[a]; let i1 = idx[b]; if (closed && i1 <= i0) i1 += n;
      const P0 = P[a]; const P3 = P[b];
      const chord = Math.hypot(P3.x - P0.x, P3.y - P0.y);
      if (chord < 1e-9) continue;
      const t1 = tangentAt(a, 1); const t2 = tangentAt(b, -1); // t2 points from P3 back along the curve
      if (!t1 || !t2) continue;
      // A straight run between two corners stays a straight line.
      if (cornerFlags[a] && cornerFlags[b]) {
        let maxd = 0;
        for (let k = i0 + 1; k < i1; k++) maxd = Math.max(maxd, distSeg(pts[k % n], P0, P3));
        if (maxd < opts.tol) continue;
      }
      // Least-squares handle lengths over chord-length parametrised dense points (Schneider).
      const D = []; for (let k = i0; k <= i1; k++) D.push(pts[k % n]);
      const u = [0]; for (let k = 1; k < D.length; k++) u.push(u[k - 1] + Math.hypot(D[k].x - D[k - 1].x, D[k].y - D[k - 1].y));
      const tot = u[u.length - 1] || 1; for (let k = 0; k < u.length; k++) u[k] /= tot;
      let c00 = 0; let c01 = 0; let c11 = 0; let x0 = 0; let x1 = 0;
      for (let k = 0; k < D.length; k++) {
        const t = u[k]; const mt = 1 - t;
        const B0 = mt * mt * mt; const B1 = 3 * mt * mt * t; const B2 = 3 * mt * t * t; const B3 = t * t * t;
        const a1x = t1.x * B1; const a1y = t1.y * B1; const a2x = t2.x * B2; const a2y = t2.y * B2;
        c00 += a1x * a1x + a1y * a1y; c01 += a1x * a2x + a1y * a2y; c11 += a2x * a2x + a2y * a2y;
        const rx = D[k].x - (P0.x * (B0 + B1) + P3.x * (B2 + B3)); const ry = D[k].y - (P0.y * (B0 + B1) + P3.y * (B2 + B3));
        x0 += rx * a1x + ry * a1y; x1 += rx * a2x + ry * a2y;
      }
      let al1 = chord / 3; let al2 = chord / 3;
      const det = c00 * c11 - c01 * c01;
      if (Math.abs(det) > 1e-12) {
        const s1 = (x0 * c11 - x1 * c01) / det; const s2 = (c00 * x1 - c01 * x0) / det;
        if (s1 > chord * 0.02 && s2 > chord * 0.02 && s1 < chord * 1.5 && s2 < chord * 1.5) { al1 = s1; al2 = s2; }
      }
      anchors[a].out = { x: P0.x + t1.x * al1, y: P0.y + t1.y * al1 };
      anchors[b].in = { x: P3.x + t2.x * al2, y: P3.y + t2.y * al2 };
    }
    return anchors;
  };

  const fitParams = (p, closed) => {
    const cfg = CFG(); const s = clamp(finite(p.smoothing, 0.4), 0, 1);
    return {
      closed,
      tol: cfg.fitTolerancePx + s * cfg.fitToleranceSmoothPx,
      cornerDeg: clamp(finite(p.cornerDeg, 55), 5, 175),
      window: cfg.cornerWindowPx + s * (cfg.cornerWindowSmoothPx - cfg.cornerWindowPx),
    };
  };

  /* ----------------------------------------------------------------- shapes */

  const traceShapes = (img, p) => {
    const cfg = CFG();
    const notes = [];
    const { width: w, height: h, rgb } = img;
    const k = clamp(Math.round(finite(p.colors, 4)), cfg.minColors, cfg.maxColors);
    const km = kmeans(rgb, w, h, k);
    const kk = km.centroids.length;
    // Background = the cluster that owns most of the raster border.
    const borderCount = new Int32Array(kk);
    for (let x = 0; x < w; x++) { borderCount[km.labels[x]]++; borderCount[km.labels[(h - 1) * w + x]]++; }
    for (let y = 0; y < h; y++) { borderCount[km.labels[y * w]]++; borderCount[km.labels[y * w + w - 1]]++; }
    let bg = 0; for (let c = 1; c < kk; c++) if (borderCount[c] > borderCount[bg]) bg = c;
    const dropBg = p.dropBackground !== false && kk > 1;
    const speckle = Math.max(0, finite(p.speckleArea, 4));
    const layers = []; let ringTotal = 0; let nodeTotal = 0; let capped = false;
    for (let c = 0; c < kk; c++) {
      if (dropBg && c === bg) continue;
      const mask = new Uint8Array(w * h); let any = false;
      for (let i = 0; i < w * h; i++) if (km.labels[i] === c) { mask[i] = 1; any = true; }
      const cent = km.centroids[c];
      const layer = { index: c, color: hex(cent[0], cent[1], cent[2]), luminance: lum(cent[0], cent[1], cent[2]), pixels: km.counts[c], shapes: [], background: c === bg };
      layers.push(layer);
      if (!any) continue;
      const rings = contours(maskField(mask, w, h)).map((pts) => ({ pts, area: signedArea(pts) }));
      // Orientation: inside on the left means outer rings have one sign and holes the other.
      const outerSign = rings.length ? Math.sign(rings.reduce((best, r) => (Math.abs(r.area) > Math.abs(best.area) ? r : best)).area) : 1;
      const outers = []; const holes = [];
      rings.forEach((r) => { (Math.sign(r.area) === outerSign ? outers : holes).push(r); });
      outers.sort((a, b) => Math.abs(b.area) - Math.abs(a.area));
      outers.forEach((o, i) => { o.id = `${c}.${i}`; o.holes = []; o.bbox = bounds(o.pts); });
      holes.forEach((hole) => {
        const probe = hole.pts[0]; let owner = null;
        for (let i = outers.length - 1; i >= 0; i--) { // smallest container first
          const o = outers[i];
          if (Math.abs(o.area) > Math.abs(hole.area) && inBox(probe, o.bbox) && inside(probe, o.pts)) { owner = o; break; }
        }
        if (owner) owner.holes.push(hole);
      });
      for (const o of outers) {
        const holesKept = o.holes.filter((hh) => Math.abs(hh.area) >= speckle);
        const net = Math.abs(o.area) - holesKept.reduce((s, hh) => s + Math.abs(hh.area), 0);
        if (Math.abs(o.area) < speckle || net < speckle) continue;
        const perim = perimeter(o.pts, true) + holesKept.reduce((s, hh) => s + perimeter(hh.pts, true), 0);
        if ((2 * net) / Math.max(perim, 1e-9) < cfg.minShapeWidthPx && !p.keepThin) continue; // anti-aliasing sliver
        if (ringTotal + 1 + holesKept.length > cfg.maxRings) { capped = true; break; }
        const fp = fitParams(p, true);
        const ringsOut = [o, ...holesKept].map((r, i) => {
          const anchors = fitCurve(r.pts, fp);
          return anchors ? { anchors, closed: true, hole: i > 0, shapeId: o.id, area: Math.abs(r.area) } : null;
        }).filter(Boolean);
        if (!ringsOut.length || ringsOut[0].hole) continue;
        for (const r of ringsOut) { layer.shapes.push(r); ringTotal++; nodeTotal += r.anchors.length; }
        if (nodeTotal > cfg.maxNodes) { capped = true; break; }
      }
      if (capped) break;
    }
    if (capped) notes.push({ control: 'Speckle', message: `Too many shapes (limit ${cfg.maxRings.toLocaleString('en-US')} outlines): raise Speckle or lower Colors.` });
    return { mode: 'shapes', width: w, height: h, layers, notes, stats: { colors: kk, rings: ringTotal, nodes: nodeTotal, background: bg } };
  };

  const bounds = (pts) => {
    let x0 = Infinity; let y0 = Infinity; let x1 = -Infinity; let y1 = -Infinity;
    for (const q of pts) { if (q.x < x0) x0 = q.x; if (q.x > x1) x1 = q.x; if (q.y < y0) y0 = q.y; if (q.y > y1) y1 = q.y; }
    return { x0, y0, x1, y1 };
  };
  const inBox = (q, b) => q.x >= b.x0 && q.x <= b.x1 && q.y >= b.y0 && q.y <= b.y1;

  /* ------------------------------------------------------------ centre-line */

  // Zhang-Suen thinning on a binary raster (1 = ink). Works on a shrinking candidate list.
  const zhangSuen = (bin, w, h) => {
    const W = w + 2; const H = h + 2;
    const g = new Uint8Array(W * H);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) g[(y + 1) * W + x + 1] = bin[y * w + x] ? 1 : 0;
    let cand = [];
    for (let i = 0; i < W * H; i++) if (g[i]) cand.push(i);
    const offs = [-W, -W + 1, 1, W + 1, W, W - 1, -1, -W - 1]; // P2..P9
    let changed = true;
    while (changed) {
      changed = false;
      for (let step = 0; step < 2; step++) {
        const del = [];
        for (let c = 0; c < cand.length; c++) {
          const i = cand[c];
          const p2 = g[i + offs[0]]; const p3 = g[i + offs[1]]; const p4 = g[i + offs[2]]; const p5 = g[i + offs[3]];
          const p6 = g[i + offs[4]]; const p7 = g[i + offs[5]]; const p8 = g[i + offs[6]]; const p9 = g[i + offs[7]];
          const B = p2 + p3 + p4 + p5 + p6 + p7 + p8 + p9;
          if (B < 2 || B > 6) continue;
          const A = (!p2 && p3 ? 1 : 0) + (!p3 && p4 ? 1 : 0) + (!p4 && p5 ? 1 : 0) + (!p5 && p6 ? 1 : 0)
            + (!p6 && p7 ? 1 : 0) + (!p7 && p8 ? 1 : 0) + (!p8 && p9 ? 1 : 0) + (!p9 && p2 ? 1 : 0);
          if (A !== 1) continue;
          if (step === 0 ? (p2 * p4 * p6 !== 0 || p4 * p6 * p8 !== 0) : (p2 * p4 * p8 !== 0 || p2 * p6 * p8 !== 0)) continue;
          del.push(i);
        }
        if (del.length) { changed = true; for (let d = 0; d < del.length; d++) g[del[d]] = 0; cand = cand.filter((i) => g[i]); }
      }
    }
    const out = new Uint8Array(w * h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) out[y * w + x] = g[(y + 1) * W + x + 1];
    return out;
  };

  // Drop 8-connected ink components smaller than minArea pixels.
  const removeSpeckles = (bin, w, h, minArea) => {
    if (minArea <= 1) return bin;
    const seen = new Uint8Array(w * h); const out = new Uint8Array(bin);
    const stack = [];
    for (let s = 0; s < w * h; s++) {
      if (!bin[s] || seen[s]) continue;
      const comp = []; stack.push(s); seen[s] = 1;
      while (stack.length) {
        const i = stack.pop(); comp.push(i);
        const x = i % w; const y = (i - x) / w;
        for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
          const xx = x + dx; const yy = y + dy;
          if (xx < 0 || yy < 0 || xx >= w || yy >= h) continue;
          const j = yy * w + xx; if (bin[j] && !seen[j]) { seen[j] = 1; stack.push(j); }
        }
      }
      if (comp.length < minArea) for (const i of comp) out[i] = 0;
    }
    return out;
  };

  const polyLen = (pts) => { let s = 0; for (let i = 1; i < pts.length; i++) s += Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y); return s; };

  // Skeleton -> graph: nodes are clusters of pixels whose 8-neighbour count is not 2 (ends and junctions).
  const skeletonGraph = (skel, w, h) => {
    const nb = (i) => { const x = i % w; const y = (i - x) / w; const r = []; for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { if (!dx && !dy) continue; const xx = x + dx; const yy = y + dy; if (xx >= 0 && yy >= 0 && xx < w && yy < h && skel[yy * w + xx]) r.push(yy * w + xx); } return r; };
    const deg = new Uint8Array(w * h); const nodeOf = new Int32Array(w * h).fill(-1);
    for (let i = 0; i < w * h; i++) if (skel[i]) deg[i] = nb(i).length;
    const nodes = [];
    for (let i = 0; i < w * h; i++) {
      if (!skel[i] || deg[i] === 2 || nodeOf[i] >= 0) continue;
      const id = nodes.length; const members = []; const st = [i]; nodeOf[i] = id;
      while (st.length) { const q = st.pop(); members.push(q); for (const r of nb(q)) if (deg[r] !== 2 && nodeOf[r] < 0) { nodeOf[r] = id; st.push(r); } }
      let sx = 0; let sy = 0; for (const q of members) { sx += (q % w) + 0.5; sy += Math.floor(q / w) + 0.5; }
      nodes.push({ id, members, x: sx / members.length, y: sy / members.length });
    }
    const visited = new Uint8Array(w * h); const edges = [];
    const centre = (q) => ({ x: (q % w) + 0.5, y: Math.floor(q / w) + 0.5 });
    for (const node of nodes) {
      for (const p of node.members) {
        for (const q of nb(p)) {
          if (nodeOf[q] >= 0 || visited[q]) continue;
          const pts = [{ x: node.x, y: node.y }]; let prev = p; let cur = q; let end = -1;
          for (let guard = 0; guard < w * h; guard++) {
            visited[cur] = 1; pts.push(centre(cur));
            const nx = nb(cur).find((r) => r !== prev);
            if (nx === undefined) break;
            if (nodeOf[nx] >= 0) { end = nodeOf[nx]; pts.push({ x: nodes[end].x, y: nodes[end].y }); break; }
            if (visited[nx]) break;
            prev = cur; cur = nx;
          }
          edges.push({ a: node.id, b: end, pts });
        }
      }
    }
    // Pure loops (rings with no end or junction pixel).
    for (let s = 0; s < w * h; s++) {
      if (!skel[s] || visited[s] || nodeOf[s] >= 0) continue;
      const pts = []; let prev = -1; let cur = s;
      for (let guard = 0; guard < w * h; guard++) {
        visited[cur] = 1; pts.push(centre(cur));
        const nx = nb(cur).find((r) => r !== prev && !visited[r]);
        if (nx === undefined) break;
        prev = cur; cur = nx;
      }
      if (pts.length > 2) edges.push({ a: -1, b: -1, pts, loop: true });
    }
    return { nodes, edges };
  };

  // Merge through degree-2 nodes and prune short spurs until stable. Operates on the edge list in place.
  const tidyGraph = (graph, pruneLen) => {
    let { edges } = graph;
    const nodeCount = graph.nodes.length;
    const incident = () => { const d = new Int32Array(nodeCount); for (const e of edges) { if (e.a >= 0) d[e.a]++; if (e.b >= 0) d[e.b]++; } return d; };
    for (let pass = 0; pass < 12; pass++) {
      let changed = false;
      let d = incident();
      // prune spurs (one free end, one junction) and tiny isolated strokes
      const keepEdges = [];
      for (const e of edges) {
        if (e.loop) { keepEdges.push(e); continue; }
        const len = polyLen(e.pts);
        const freeA = e.a < 0 || d[e.a] === 1; const freeB = e.b < 0 || d[e.b] === 1;
        const junctionA = e.a >= 0 && d[e.a] >= 3; const junctionB = e.b >= 0 && d[e.b] >= 3;
        if (pruneLen > 0 && len < pruneLen && ((freeA && junctionB) || (freeB && junctionA) || (freeA && freeB))) { changed = true; continue; }
        keepEdges.push(e);
      }
      edges = keepEdges;
      d = incident();
      // merge across degree-2 nodes
      for (let n = 0; n < nodeCount; n++) {
        if (d[n] !== 2) continue;
        const ends = []; edges.forEach((e, i) => { if (e.a === n) ends.push([i, 'a']); if (e.b === n) ends.push([i, 'b']); });
        if (ends.length !== 2) continue;
        const [i1, s1] = ends[0]; const [i2, s2] = ends[1];
        if (i1 === i2) { // a lone loop through this node
          const e = edges[i1]; edges[i1] = { a: -1, b: -1, pts: e.pts.slice(0, -1), loop: true }; changed = true; continue;
        }
        const e1 = edges[i1]; const e2 = edges[i2];
        const first = s1 === 'b' ? e1 : { a: e1.b, b: e1.a, pts: e1.pts.slice().reverse() }; // ends at n
        const second = s2 === 'a' ? e2 : { a: e2.b, b: e2.a, pts: e2.pts.slice().reverse() }; // starts at n
        const merged = { a: first.a, b: second.b, pts: first.pts.concat(second.pts.slice(1)) };
        edges = edges.filter((_, i) => i !== i1 && i !== i2); edges.push(merged); changed = true; d = incident();
      }
      if (!changed) break;
    }
    return edges;
  };

  const smoothOpen = (pts, passes, closed) => {
    let cur = pts;
    for (let p = 0; p < passes; p++) {
      const n = cur.length; const out = cur.map((q) => ({ x: q.x, y: q.y }));
      for (let i = 0; i < n; i++) {
        if (!closed && (i === 0 || i === n - 1)) continue;
        const a = cur[(i - 1 + n) % n]; const b = cur[i]; const c = cur[(i + 1) % n];
        out[i] = { x: (a.x + 2 * b.x + c.x) / 4, y: (a.y + 2 * b.y + c.y) / 4 };
      }
      cur = out;
    }
    return cur;
  };

  const traceCenterline = (img, p) => {
    const cfg = CFG(); const notes = [];
    const { width: w, height: h, rgb } = img;
    const thr = clamp(finite(p.threshold, 50), 0, 100) / 100;
    const bin = new Uint8Array(w * h);
    for (let i = 0; i < w * h; i++) {
      const l = lum(rgb[i * 3], rgb[i * 3 + 1], rgb[i * 3 + 2]);
      bin[i] = (p.invert ? l > 1 - thr : l < thr) ? 1 : 0;
    }
    const clean = removeSpeckles(bin, w, h, Math.max(0, finite(p.speckleArea, 4)));
    const skel = zhangSuen(clean, w, h);
    const graph = skeletonGraph(skel, w, h);
    const edges = tidyGraph(graph, Math.max(0, finite(p.pruneLen, 6)));
    const s = clamp(finite(p.smoothing, 0.4), 0, 1);
    const strokes = []; let nodeTotal = 0; let capped = false;
    for (const e of edges) {
      if (e.pts.length < 2) continue;
      const closed = !!e.loop;
      const sm = smoothOpen(e.pts, 1 + Math.round(s * 3), closed);
      const anchors = fitCurve(closed ? sm.concat([sm[0]]) : sm, fitParams(p, closed));
      if (!anchors) continue;
      if (strokes.length >= cfg.maxStrokes) { capped = true; break; }
      strokes.push({ anchors, closed, length: polyLen(e.pts) });
      nodeTotal += anchors.length;
      if (nodeTotal > cfg.maxNodes) { capped = true; break; }
    }
    if (capped) notes.push({ control: 'Speckle', message: `Too many strokes (limit ${cfg.maxStrokes.toLocaleString('en-US')}): raise Speckle or Prune Length.` });
    const junctions = graph.nodes.filter((n) => edges.filter((e) => e.a === n.id || e.b === n.id).length >= 3).length;
    return { mode: 'centerline', width: w, height: h, strokes, notes, stats: { strokes: strokes.length, nodes: nodeTotal, junctions, skeletonPixels: skel.reduce((a, v) => a + v, 0) } };
  };

  /* -------------------------------------------------------------------- API */

  // params (pixel/mm free, already normalised): mode, colors, dropBackground, threshold, invert,
  // speckleMm2 + pruneMm with `mmPerPx` OR speckleArea/pruneLen in px; cornerDeg, smoothing (0..1), maxSide.
  const trace = (img, params = {}) => {
    const cfg = CFG();
    const maxSide = Math.max(32, finite(params.maxSide, cfg.maxSide));
    const d = downsample(img, maxSide);
    const scale = d.width / img.width; // traced px per source px; the caller knows the mm size of the source
    const p = { ...params };
    if (Number.isFinite(Number(params.pxPerMm))) {
      const ppm = Number(params.pxPerMm) * scale; // params.pxPerMm is source px per mm
      if (params.speckleMm2 != null) p.speckleArea = Math.max(0, Number(params.speckleMm2)) * ppm * ppm;
      if (params.pruneMm != null) p.pruneLen = Math.max(0, Number(params.pruneMm)) * ppm;
    }
    const t0 = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const out = params.mode === 'centerline' ? traceCenterline(d, p) : traceShapes(d, p);
    out.ms = (typeof performance !== 'undefined' ? performance.now() : Date.now()) - t0;
    return out;
  };

  // Flatten bezier anchors into points (step ~ maxStepPx along the control polygon, 2 pts for straight runs).
  const flatten = (anchors, closed, stepPx) => {
    const out = []; const n = anchors.length;
    const segs = closed ? n : n - 1;
    out.push({ x: anchors[0].x, y: anchors[0].y });
    for (let i = 0; i < segs; i++) {
      const a = anchors[i]; const b = anchors[(i + 1) % n];
      if (!a.out && !b.in) { out.push({ x: b.x, y: b.y }); continue; }
      const c1 = a.out || a; const c2 = b.in || b;
      const len = Math.hypot(c1.x - a.x, c1.y - a.y) + Math.hypot(c2.x - c1.x, c2.y - c1.y) + Math.hypot(b.x - c2.x, b.y - c2.y);
      const steps = clamp(Math.ceil(len / Math.max(1e-6, stepPx)), 4, 40);
      for (let s = 1; s <= steps; s++) {
        const t = s / steps; const u = 1 - t;
        out.push({
          x: u * u * u * a.x + 3 * u * u * t * c1.x + 3 * u * t * t * c2.x + t * t * t * b.x,
          y: u * u * u * a.y + 3 * u * u * t * c1.y + 3 * u * t * t * c2.y + t * t * t * b.y,
        });
      }
    }
    return out;
  };

  Vectura.SmartTraceCore = {
    downsample, kmeans, maskField, contours, signedArea, fitCurve, zhangSuen, removeSpeckles,
    skeletonGraph, tidyGraph, traceShapes, traceCenterline, trace, flatten, hex,
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = Vectura.SmartTraceCore;
}(typeof window !== 'undefined' ? window : globalThis));
