/*
 * Vectura Studio - Roughen effect (registers into Vectura.Effects).
 * Gives existing lines a rough, hand-drawn edge. Every path is re-spaced to `detail` points per millimeter
 * (source corners are kept), then each point is pushed sideways, along the line's own normal, by a smooth
 * Noise Rack sample scaled by `size` (millimeters, or a percent of the art's longest side).
 *
 * Unlike Noise displace (a full user-built noise stack that moves points in x and y) this is the one-knob
 * version: size, detail, Smooth or Corner, seed. Smooth leaves the registry's bezier pass to fit curves through
 * the roughened points (neighbors move together, so the result reads as a wobble). Corner flags every point as a
 * corner, so the line becomes straight, sharp edges between roughened points, and nearly independent neighbors.
 * Pure and deterministic: the noise is sampled by position, so coincident points (a closed path's seam) move
 * identically and a closed path stays closed.
 */
(() => {
  const Vectura = (window.Vectura = window.Vectura || {});
  const E = Vectura.Effects;
  const CFG = Vectura.EFFECTS_CONFIG || {};
  if (!E || !E.register) return;
  const D = (CFG.defaults || {}).roughen || {};
  const R = (CFG.ranges || {}).roughen || {};
  const L = CFG.labels || {};
  const T = CFG.roughen || {};

  const num = (v, d = 0) => (Number.isFinite(Number(v)) ? Number(v) : d);

  // ---- notices (shared wrapper: composes with other effect files that publish their own) -----------------
  const notices = new Map();
  const prevNotice = E.notice;
  E.notice = (id) => notices.get(id) || (typeof prevNotice === 'function' ? prevNotice(id) : '');

  // Size in millimeters for these params and this layer.
  const sizeMm = (p, ctx) => {
    const size = Math.max(0, num(p.size, D.size));
    if (p.sizeUnit !== 'pct') return size;
    const b = ctx && ctx.bbox;
    const span = b ? Math.max(num(b.w), num(b.h)) : 0;
    return (size / 100) * span;
  };

  // Re-space one path to ~`spacing` mm, keeping flagged corners and both ends. Between kept points the run is
  // cut into equal pieces so the spacing never drifts. Returns plain {x, y, c?} points.
  const respace = (path, spacing) => {
    const n = path.length;
    const keep = [0];
    for (let i = 1; i < n - 1; i += 1) if (path[i].c) keep.push(i);
    keep.push(n - 1);
    const out = [{ x: path[0].x, y: path[0].y }];
    if (path[0].c) out[0].c = 1;
    for (let k = 1; k < keep.length; k += 1) {
      const a = keep[k - 1];
      const b = keep[k];
      let len = 0;
      const cum = [0];
      for (let i = a + 1; i <= b; i += 1) {
        len += Math.hypot(path[i].x - path[i - 1].x, path[i].y - path[i - 1].y);
        cum.push(len);
      }
      const pieces = Math.max(1, Math.round(len / spacing));
      let seg = 1;
      for (let q = 1; q <= pieces; q += 1) {
        const target = (len * q) / pieces;
        while (seg < cum.length - 1 && cum[seg] < target) seg += 1;
        const c0 = cum[seg - 1];
        const c1 = cum[seg];
        const t = c1 - c0 > 1e-12 ? (target - c0) / (c1 - c0) : 0;
        const pa = path[a + seg - 1];
        const pb = path[a + seg];
        const pt = { x: pa.x + (pb.x - pa.x) * t, y: pa.y + (pb.y - pa.y) * t };
        if (q === pieces && path[b].c) pt.c = 1;
        out.push(pt);
      }
    }
    return out;
  };

  const pathLength = (path) => {
    let len = 0;
    for (let i = 1; i < path.length; i += 1) len += Math.hypot(path[i].x - path[i - 1].x, path[i].y - path[i - 1].y);
    return len;
  };

  // Displace re-spaced points along their normals by the noise field. `amount(x, y)` is in [-1, 1].
  const displace = (pts, size, amount, closed) => {
    const n = pts.length;
    return pts.map((pt, i) => {
      const a = pts[i > 0 ? i - 1 : (closed && n > 2 ? n - 2 : 0)];
      const b = pts[i < n - 1 ? i + 1 : (closed && n > 2 ? 1 : n - 1)];
      let tx = b.x - a.x;
      let ty = b.y - a.y;
      const tl = Math.hypot(tx, ty) || 1;
      tx /= tl;
      ty /= tl;
      const d = size * amount(pt.x, pt.y);
      const q = { x: pt.x - ty * d, y: pt.y + tx * d };
      if (pt.c) q.c = 1;
      return q;
    });
  };

  // Smooth bezier anchors through the points (Catmull-Rom directions, handles a third of the neighboring chord),
  // so the result is a guaranteed-smooth curve without depending on the post-pass fitter. Points flagged `c`
  // become sharp anchors with no handles. Shared with Image overlay through E.curveAnchors.
  const curveAnchors = (pts, closed) => {
    const n = closed && pts.length > 2 ? pts.length - 1 : pts.length;
    const at = (i) => (closed ? pts[((i % n) + n) % n] : pts[Math.max(0, Math.min(n - 1, i))]);
    const anchors = [];
    for (let i = 0; i < n; i += 1) {
      const p = pts[i];
      if (p.c) { anchors.push({ x: p.x, y: p.y, in: null, out: null, corner: true }); continue; }
      const a = at(i - 1);
      const b = at(i + 1);
      let dx = b.x - a.x;
      let dy = b.y - a.y;
      const dl = Math.hypot(dx, dy) || 1;
      dx /= dl;
      dy /= dl;
      const lp = Math.hypot(p.x - a.x, p.y - a.y);
      const ln = Math.hypot(b.x - p.x, b.y - p.y);
      const first = !closed && i === 0;
      const last = !closed && i === n - 1;
      anchors.push({
        x: p.x, y: p.y,
        in: first ? null : { x: p.x - (dx * lp) / 3, y: p.y - (dy * lp) / 3 },
        out: last ? null : { x: p.x + (dx * ln) / 3, y: p.y + (dy * ln) / 3 },
        corner: false,
      });
    }
    return anchors;
  };
  E.curveAnchors = curveAnchors;

  E.register('roughen', {
    label: L.roughen || 'Roughen',
    category: 'distort',
    menuGroup: 'Distort',
    defaults: () => ({ ...D }),
    schema: [
      { key: 'size', label: 'Size', type: 'range', ...R.size },
      { key: 'sizeUnit', label: 'Size unit', type: 'seg', options: [{ value: 'mm', label: 'mm' }, { value: 'pct', label: '% of art' }] },
      { key: 'detail', label: 'Detail', type: 'range', ...R.detail },
      { key: 'mode', label: 'Points', type: 'seg', options: [{ value: 'smooth', label: 'Smooth' }, { value: 'corner', label: 'Corner' }] },
    ],
    envelope: { strength: false, falloff: false, seed: true },
    pointwise: false,
    // Takes the registry's post pass (corner flags in, simplified bezier anchors out) without its own resample:
    // this kernel re-spaces the points itself, at its own Detail.
    needsResample: true,
    stepHint: () => Infinity,
    apply(paths, p, ctx) {
      const size = sizeMm(p, ctx);
      const id = ctx.effect && ctx.effect.id;
      const corner = p.mode === 'corner';
      const detail = Math.min(num(R.detail && R.detail.max, 5), Math.max(num(R.detail && R.detail.min, 0.1), num(p.detail, D.detail)));
      let spacing = Math.max(num(T.minSpacingMm, 0.05), 1 / detail);
      const clone = (path) => {
        const out = path.map((pt) => (pt.c ? { x: pt.x, y: pt.y, c: 1 } : { x: pt.x, y: pt.y }));
        if (path.meta) out.meta = path.meta;
        return out;
      };
      if (size < 1e-9) { if (id) notices.delete(id); return paths.map(clone); }
      // Point budget: never a silent drop, never an unbounded array.
      let total = 0;
      paths.forEach((path) => { if (Array.isArray(path) && path.length > 1) total += pathLength(path); });
      const budget = Math.max(1000, num(T.maxPointsTotal, 600000));
      let notice = '';
      if (total / spacing > budget) {
        spacing = total / budget;
        notice = `Roughen reduced its detail to ${E.fmt(1 / spacing)} per mm to stay within the point budget. Lower Detail, or split the art across layers.`;
      }
      if (id) { if (notice) notices.set(id, notice); else notices.delete(id); }
      // The noise feature size follows the full-detail spacing, so a drag preview samples the same field, only
      // coarser (the release pass draws every point). The preview has its own, much smaller, point budget.
      const noiseSpacing = spacing;
      if (ctx.preview) {
        const previewBudget = Math.max(1000, num(T.previewMaxPointsTotal, 60000));
        if (total / spacing > previewBudget) spacing = total / previewBudget;
      }

      const Noise = Vectura.SimpleNoise;
      const NR = Vectura.NoiseRack;
      const seed = ctx.seed || 0;
      const zoom = (corner ? num(T.cornerZoomPerPoint, 0.9) : num(T.smoothZoomPerPoint, 0.45)) / noiseSpacing;
      let amount;
      if (NR && NR.createEvaluator && NR.baseLayerShape && Noise) {
        const rack = NR.createEvaluator({ noise: new Noise(seed), seed });
        const layer = { ...NR.baseLayerShape(), type: 'simplex', amplitude: 1, zoom, freq: 1, octaves: 1 };
        const meta = { worldX: 0, worldY: 0 };
        amount = (x, y) => {
          meta.worldX = x;
          meta.worldY = y;
          const v = rack.sampleScalar(x, y, layer, meta) * 1.35; // simplex rarely reaches +-1: restore the headroom
          return v > 1 ? 1 : v < -1 ? -1 : v;
        };
      } else {
        amount = () => 0;
      }

      return paths.map((path) => {
        if (!Array.isArray(path) || path.length < 2) return clone(path || []);
        const closed = path.length > 3 && Math.hypot(path[0].x - path[path.length - 1].x, path[0].y - path[path.length - 1].y) < 1e-6;
        const pts = respace(path, spacing);
        let out = displace(pts, size, amount, closed);
        if (closed) { out[out.length - 1] = { ...out[0] }; }
        if (corner) out = out.map((pt) => ({ x: pt.x, y: pt.y, c: 1 }));
        out.meta = { ...(path.meta || {}), anchors: curveAnchors(out, closed), closed, forceCurves: true };
        return out;
      });
    },
    scaleParams(p, s) {
      const out = { ...p };
      if (p.sizeUnit !== 'pct') out.size = num(p.size, D.size) * s;
      out.detail = Math.min(num(R.detail && R.detail.max, 5), Math.max(num(R.detail && R.detail.min, 0.1), num(p.detail, D.detail) / s));
      return out;
    },
    summary: (p) => `${E.fmt(p.size)}${p.sizeUnit === 'pct' ? '%' : ' mm'} · ${E.fmt(p.detail)}/mm · ${p.mode === 'corner' ? 'corner' : 'smooth'}`,
    // test hook
    respace,
  });
})();
