/**
 * FreehandCleanup - turns raw pointer samples into a clean bezier path.
 *
 *   samples --simplify (Douglas-Peucker)--> key points --fit (Schneider)--> bezier anchors
 *
 * Output anchors use the pen tool's anchor shape `{ x, y, in, out }` (absolute handle positions),
 * so the result goes straight into `renderer.onPenComplete` and stays editable with the pen and
 * direct-selection tools. Strokes are always straight lines or cubic beziers, never a raw polyline.
 *
 * API (window.Vectura.FreehandCleanup, also module.exports):
 *   dedupe(points, minGap)               -> points with near-duplicates removed
 *   simplify(points, tolerance)          -> Douglas-Peucker
 *   fitBeziers(points, error)            -> anchors (open)
 *   cleanupStroke(samples, opts)         -> { anchors, closed } | null
 *   errorForSmoothing(strength, scale)   -> world-unit fit error
 */
(() => {
  const cfgOf = () => (typeof window !== 'undefined' && window.Vectura && window.Vectura.FREEHAND) || {
    minErrorPx: 0.75, maxErrorPx: 9, minSampleGapPx: 1.5, closeRadiusPx: 16, minStrokePx: 4, minCurveSamples: 4,
  };

  const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
  const sub = (a, b) => ({ x: a.x - b.x, y: a.y - b.y });
  const add = (a, b) => ({ x: a.x + b.x, y: a.y + b.y });
  const mul = (a, s) => ({ x: a.x * s, y: a.y * s });
  const dot = (a, b) => a.x * b.x + a.y * b.y;
  const norm = (a) => {
    const l = Math.hypot(a.x, a.y);
    return l < 1e-12 ? { x: 0, y: 0 } : { x: a.x / l, y: a.y / l };
  };

  const dedupe = (points, minGap = 0) => {
    const out = [];
    (points || []).forEach((p) => {
      if (!p || !Number.isFinite(p.x) || !Number.isFinite(p.y)) return;
      const prev = out[out.length - 1];
      if (!prev || dist(prev, p) > Math.max(minGap, 1e-9)) out.push({ x: p.x, y: p.y });
    });
    return out;
  };

  const segDist = (p, a, b) => {
    const ab = sub(b, a);
    const len2 = dot(ab, ab);
    if (len2 < 1e-18) return dist(p, a);
    const t = Math.max(0, Math.min(1, dot(sub(p, a), ab) / len2));
    return dist(p, add(a, mul(ab, t)));
  };

  const simplify = (points, tolerance) => {
    if (!Array.isArray(points) || points.length < 3) return (points || []).slice();
    const keep = new Uint8Array(points.length);
    keep[0] = 1;
    keep[points.length - 1] = 1;
    const stack = [[0, points.length - 1]];
    while (stack.length) {
      const [lo, hi] = stack.pop();
      let worst = -1;
      let at = -1;
      for (let i = lo + 1; i < hi; i++) {
        const d = segDist(points[i], points[lo], points[hi]);
        if (d > worst) { worst = d; at = i; }
      }
      if (worst > tolerance && at > 0) {
        keep[at] = 1;
        stack.push([lo, at], [at, hi]);
      }
    }
    return points.filter((_, i) => keep[i]);
  };

  // ---- Schneider "An Algorithm for Automatically Fitting Digitized Curves" ----
  const bez = (c, t) => {
    const u = 1 - t;
    const b0 = u * u * u; const b1 = 3 * u * u * t; const b2 = 3 * u * t * t; const b3 = t * t * t;
    return {
      x: b0 * c[0].x + b1 * c[1].x + b2 * c[2].x + b3 * c[3].x,
      y: b0 * c[0].y + b1 * c[1].y + b2 * c[2].y + b3 * c[3].y,
    };
  };
  const bezD1 = (c, t) => {
    const u = 1 - t;
    return {
      x: 3 * u * u * (c[1].x - c[0].x) + 6 * u * t * (c[2].x - c[1].x) + 3 * t * t * (c[3].x - c[2].x),
      y: 3 * u * u * (c[1].y - c[0].y) + 6 * u * t * (c[2].y - c[1].y) + 3 * t * t * (c[3].y - c[2].y),
    };
  };
  const bezD2 = (c, t) => {
    const u = 1 - t;
    return {
      x: 6 * u * (c[2].x - 2 * c[1].x + c[0].x) + 6 * t * (c[3].x - 2 * c[2].x + c[1].x),
      y: 6 * u * (c[2].y - 2 * c[1].y + c[0].y) + 6 * t * (c[3].y - 2 * c[2].y + c[1].y),
    };
  };

  const chordParams = (pts) => {
    const u = [0];
    for (let i = 1; i < pts.length; i++) u.push(u[i - 1] + dist(pts[i], pts[i - 1]));
    const total = u[u.length - 1] || 1;
    return u.map((v) => v / total);
  };

  const generateBezier = (pts, u, t1, t2) => {
    const first = pts[0];
    const last = pts[pts.length - 1];
    let c00 = 0; let c01 = 0; let c11 = 0; let x0 = 0; let x1 = 0;
    for (let i = 0; i < pts.length; i++) {
      const t = u[i];
      const m = 1 - t;
      const b0 = m * m * m; const b1 = 3 * m * m * t; const b2 = 3 * m * t * t; const b3 = t * t * t;
      const a1 = mul(t1, b1);
      const a2 = mul(t2, b2);
      c00 += dot(a1, a1);
      c01 += dot(a1, a2);
      c11 += dot(a2, a2);
      const tmp = sub(pts[i], add(mul(first, b0 + b1), mul(last, b2 + b3)));
      x0 += dot(a1, tmp);
      x1 += dot(a2, tmp);
    }
    const det = c00 * c11 - c01 * c01;
    const segLen = dist(first, last);
    const eps = 1e-6 * segLen;
    let alpha1 = 0; let alpha2 = 0;
    if (Math.abs(det) > 1e-12) {
      alpha1 = (x0 * c11 - x1 * c01) / det;
      alpha2 = (c00 * x1 - c01 * x0) / det;
    }
    if (alpha1 < eps || alpha2 < eps || !Number.isFinite(alpha1) || !Number.isFinite(alpha2)) {
      alpha1 = alpha2 = segLen / 3;
    }
    return [first, add(first, mul(t1, alpha1)), add(last, mul(t2, alpha2)), last];
  };

  const reparameterize = (curve, pts, u) => pts.map((p, i) => {
    const t = u[i];
    const q = sub(bez(curve, t), p);
    const d1 = bezD1(curve, t);
    const d2 = bezD2(curve, t);
    const den = dot(d1, d1) + dot(q, d2);
    return Math.abs(den) < 1e-12 ? t : Math.max(0, Math.min(1, t - dot(q, d1) / den));
  });

  const maxError = (curve, pts, u) => {
    let worst = 0; let at = Math.floor(pts.length / 2);
    for (let i = 1; i < pts.length - 1; i++) {
      const d = dist(bez(curve, u[i]), pts[i]);
      if (d > worst) { worst = d; at = i; }
    }
    return { worst, at };
  };

  const fitCubic = (pts, t1, t2, error, out, depth = 0) => {
    if (pts.length === 2) {
      const d = dist(pts[0], pts[1]) / 3;
      out.push([pts[0], add(pts[0], mul(t1, d)), add(pts[1], mul(t2, d)), pts[1]]);
      return;
    }
    let u = chordParams(pts);
    let curve = generateBezier(pts, u, t1, t2);
    let { worst, at } = maxError(curve, pts, u);
    if (worst < error) { out.push(curve); return; }
    if (worst < error * 4) {
      for (let k = 0; k < 4; k++) {
        u = reparameterize(curve, pts, u);
        curve = generateBezier(pts, u, t1, t2);
        ({ worst, at } = maxError(curve, pts, u));
        if (worst < error) { out.push(curve); return; }
      }
    }
    if (depth > 24) { out.push(curve); return; }
    at = Math.max(1, Math.min(pts.length - 2, at));
    let center = norm(sub(pts[at - 1], pts[at + 1]));
    if (center.x === 0 && center.y === 0) center = norm({ x: -(pts[at + 1].y - pts[at - 1].y), y: pts[at + 1].x - pts[at - 1].x });
    fitCubic(pts.slice(0, at + 1), t1, center, error, out, depth + 1);
    fitCubic(pts.slice(at), mul(center, -1), t2, error, out, depth + 1);
  };

  const isFlat = (pts, tol) => {
    for (let i = 1; i < pts.length - 1; i++) if (segDist(pts[i], pts[0], pts[pts.length - 1]) > tol) return false;
    return true;
  };

  /** Fit an open run of points with cubic beziers. Returns anchors `{x,y,in,out}`. */
  const fitBeziers = (points, error) => {
    const pts = dedupe(points, 0);
    if (pts.length < 2) return [];
    if (pts.length === 2 || isFlat(pts, error * 0.5)) {
      return [
        { x: pts[0].x, y: pts[0].y, in: null, out: null },
        { x: pts[pts.length - 1].x, y: pts[pts.length - 1].y, in: null, out: null },
      ];
    }
    const t1 = norm(sub(pts[Math.min(2, pts.length - 1)], pts[0]));
    const t2 = norm(sub(pts[Math.max(0, pts.length - 3)], pts[pts.length - 1]));
    const curves = [];
    fitCubic(pts, t1, t2, error, curves);
    const anchors = [{ x: curves[0][0].x, y: curves[0][0].y, in: null, out: { x: curves[0][1].x, y: curves[0][1].y } }];
    curves.forEach((c, i) => {
      const a = { x: c[3].x, y: c[3].y, in: { x: c[2].x, y: c[2].y }, out: null };
      const next = curves[i + 1];
      if (next) a.out = { x: next[1].x, y: next[1].y };
      anchors.push(a);
    });
    return anchors;
  };

  const errorForSmoothing = (strength, scale = 1) => {
    const c = cfgOf();
    const s = Math.max(0, Math.min(1, Number.isFinite(strength) ? strength : 0.5));
    return (c.minErrorPx + (c.maxErrorPx - c.minErrorPx) * s * s) / Math.max(scale, 1e-6);
  };

  /**
   * opts: { smoothing 0..1, autoClose bool, scale (screen px -> world) }
   * `scale` is the view scale (screen px per world unit), so thresholds stay constant on screen.
   */
  const cleanupStroke = (samples, opts = {}) => {
    const c = cfgOf();
    const scale = opts.scale > 0 ? opts.scale : 1;
    const raw = dedupe(samples, c.minSampleGapPx / scale);
    if (raw.length < 2) return null;
    let length = 0;
    for (let i = 1; i < raw.length; i++) length += dist(raw[i], raw[i - 1]);
    if (length * scale < c.minStrokePx) return null;

    const err = errorForSmoothing(opts.smoothing, scale);
    let pts = raw;
    let closed = false;
    const closeR = c.closeRadiusPx / scale;
    const gap = dist(raw[0], raw[raw.length - 1]);
    // Closing needs a stroke that actually travelled away and came back, not a short scribble.
    if (opts.autoClose !== false && raw.length >= 4 && gap <= closeR && length > gap * 3 && length * scale > c.closeRadiusPx * 2.5) {
      closed = true;
      pts = raw.slice();
      pts[pts.length - 1] = { x: raw[0].x, y: raw[0].y };
    }
    const reduced = simplify(pts, err * 0.35);
    if (!closed && reduced.length >= 2 && pts.length < c.minCurveSamples) {
      return { anchors: fitBeziers([reduced[0], reduced[reduced.length - 1]], err), closed: false };
    }
    if (!closed) return { anchors: fitBeziers(reduced, err), closed: false };

    // Closed loop: a single cubic cannot return to its own start, so split at the point farthest
    // from the start, fit each half, then make every joint (including the seam) tangent-continuous.
    let far = 1; let farD = -1;
    for (let i = 1; i < reduced.length - 1; i++) {
      const d = dist(reduced[i], reduced[0]);
      if (d > farD) { farD = d; far = i; }
    }
    const h1 = fitBeziers(reduced.slice(0, far + 1), err);
    const h2 = fitBeziers(reduced.slice(far), err);
    if (h1.length < 2 || h2.length < 2) return { anchors: [], closed: false };
    const joint = h1[h1.length - 1];
    joint.out = h2[0].out;
    const anchors = h1.concat(h2.slice(1));
    anchors.pop(); // last equals the start; its `in` becomes the start anchor's `in`
    const endIn = h2[h2.length - 1].in;
    anchors[0].in = endIn;
    smoothJoint(joint);
    smoothJoint(anchors[0]);
    return { anchors, closed: true };
  };

  // Make an anchor's two handles collinear (keeping each handle's own length).
  const smoothJoint = (a) => {
    if (!a.in || !a.out) return;
    const tin = norm(sub(a, a.in));
    const tout = norm(sub(a.out, a));
    let dir = norm(add(tin, tout));
    if (dir.x === 0 && dir.y === 0) dir = tout;
    const lenIn = dist(a, a.in);
    const lenOut = dist(a, a.out);
    a.in = { x: a.x - dir.x * lenIn, y: a.y - dir.y * lenIn };
    a.out = { x: a.x + dir.x * lenOut, y: a.y + dir.y * lenOut };
  };

  const api = { dedupe, simplify, fitBeziers, errorForSmoothing, cleanupStroke };
  if (typeof window !== 'undefined') {
    const Vectura = (window.Vectura = window.Vectura || {});
    Vectura.FreehandCleanup = { ...(Vectura.FreehandCleanup || {}), ...api };
  }
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})();
