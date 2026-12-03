/*
 * Vectura Studio - line walker shared by the Line style and Ribbon effects (wave 3, effects lane A).
 * Vectura.Effects.LineWalk.make(path) measures a polyline once and answers "where is the point, the tangent
 * and the normal at arclength s". The tangent is a central difference over a short window, so a corner turns
 * the normal smoothly instead of jumping. Pure, no state outside the returned walker.
 */
(() => {
  const Vectura = (window.Vectura = window.Vectura || {});
  const E = Vectura.Effects;
  if (!E) return;

  const make = (path) => {
    const n = path.length;
    const cum = [0];
    for (let i = 1; i < n; i += 1) cum.push(cum[i - 1] + Math.hypot(path[i].x - path[i - 1].x, path[i].y - path[i - 1].y));
    const total = cum[n - 1];
    const closed = n > 3 && Math.hypot(path[0].x - path[n - 1].x, path[0].y - path[n - 1].y) < 1e-6;
    let seg = 1;
    const pos = (s) => {
      const t = closed && total > 0 ? ((s % total) + total) % total : Math.min(total, Math.max(0, s));
      if (t < cum[seg - 1]) seg = 1;
      while (seg < n - 1 && cum[seg] < t) seg += 1;
      const a = path[seg - 1];
      const b = path[seg];
      const len = cum[seg] - cum[seg - 1];
      const f = len > 1e-12 ? (t - cum[seg - 1]) / len : 0;
      return { x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f };
    };
    // Point, unit tangent and left normal (-ty, tx) at s, from a window of +-h around it.
    const frame = (s, h) => {
      const hh = Math.max(1e-4, Math.min(h, total / 2));
      const a = pos(s - hh);
      const b = pos(s + hh);
      let tx = b.x - a.x;
      let ty = b.y - a.y;
      let m = Math.hypot(tx, ty);
      if (m < 1e-9) {
        const q = pos(Math.min(total, s + 1e-3));
        const r = pos(Math.max(0, s - 1e-3));
        tx = q.x - r.x; ty = q.y - r.y; m = Math.hypot(tx, ty) || 1;
      }
      tx /= m; ty /= m;
      const p = pos(s);
      return { x: p.x, y: p.y, tx, ty, nx: -ty, ny: tx };
    };
    // Polyline from s0 to s1 keeping the source vertices in between (flagged c when they were corners).
    const slice = (s0, s1) => {
      const a = pos(s0);
      const out = [{ x: a.x, y: a.y }];
      for (let i = 1; i < n - 1; i += 1) {
        if (cum[i] <= s0 + 1e-9) continue;
        if (cum[i] >= s1 - 1e-9) break;
        const q = { x: path[i].x, y: path[i].y };
        if (path[i].c) q.c = 1;
        out.push(q);
      }
      const b = pos(s1);
      out.push({ x: b.x, y: b.y });
      return out;
    };
    // Arclengths of the flagged corner vertices strictly inside the path.
    const corners = () => {
      const out = [];
      for (let i = 1; i < n - 1; i += 1) if (path[i].c) out.push(cum[i]);
      return out;
    };
    return { cum, total, closed, pos, frame, slice, corners };
  };

  const META_DROP = ['anchors', 'forceCurves', 'originalAnchors', 'kind', 'straight', 'baked', 'closed'];
  const stripMeta = (meta) => {
    const m = {};
    Object.keys(meta || {}).forEach((k) => { if (!META_DROP.includes(k)) m[k] = meta[k]; });
    return m;
  };

  E.LineWalk = { make, stripMeta };
})();
