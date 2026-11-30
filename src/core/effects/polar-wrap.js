/*
 * Vectura Studio - Polar wrap effect (registers into Vectura.Effects).
 * Bends the art's rectangle into a ring or fan: x becomes the angle (start angle + sweep, 0 = straight up,
 * clockwise) and y becomes the radius (top of the art at the outer radius, unless flipped). Horizontal lines
 * become arcs, vertical lines become straight spokes. The art's own bounding box (layer or group) is the
 * rectangle that is wrapped. Long segments are resampled along x first so arcs stay smooth.
 */
(() => {
  const Vectura = (window.Vectura = window.Vectura || {});
  const E = Vectura.Effects;
  const CFG = Vectura.EFFECTS_CONFIG || {};
  if (!E || !E.register) return;
  const D = (CFG.defaults || {}).polarwrap || {};
  const R = (CFG.ranges || {}).polarwrap || {};
  const L = CFG.labels || {};
  const DEG = Math.PI / 180;

  const num = (v, d = 0) => (Number.isFinite(Number(v)) ? Number(v) : d);
  const centerOf = (p, ctx) => {
    const base = (p.center === 'page' ? ctx.pageAnchor : ctx.anchor) || ctx.anchor || { x: 0, y: 0 };
    return { x: base.x + num(p.cx), y: base.y + num(p.cy) };
  };
  const boxOf = (ctx) => {
    const b = ctx.bbox || {};
    const minX = num(b.minX, 0);
    const minY = num(b.minY, 0);
    const w = num(b.w, num(b.maxX, 1) - minX);
    const h = num(b.h, num(b.maxY, 1) - minY);
    return { minX, minY, w, h, maxY: minY + h };
  };
  const gpolar = (c, r, deg) => ({ x: c.x + r * Math.cos(deg * DEG), y: c.y + r * Math.sin(deg * DEG) });

  E.register('polarwrap', {
    label: L.polarwrap || 'Polar wrap',
    category: 'distort',
    menuGroup: 'Distort',
    defaults: () => ({ ...D }),
    schema: [
      { key: 'innerRadius', label: 'Inner radius', type: 'range', ...R.innerRadius },
      { key: 'outerRadius', label: 'Outer radius', type: 'range', ...R.outerRadius },
      { key: 'startAngle', label: 'Start angle', type: 'angle', ...R.startAngle },
      { key: 'sweep', label: 'Sweep', type: 'angle', ...R.sweep },
      { key: 'flip', label: 'Flip', type: 'seg', options: [{ value: false, label: 'Top out' }, { value: true, label: 'Top in' }] },
      { key: 'center', label: 'Center', type: 'seg', options: [{ value: 'layer', label: 'Layer' }, { value: 'page', label: 'Page' }] },
      { key: 'cx', label: 'Center X', type: 'range', ...R.cx },
      { key: 'cy', label: 'Center Y', type: 'range', ...R.cy },
    ],
    envelope: { strength: true, falloff: true, seed: false },
    pointwise: true,
    needsResample: true,
    // Only the x extent of a segment bends (a vertical segment becomes a straight spoke).
    resampleAxis: () => 'x',
    // Sample so an arc chord sags no more than twistSagMm at the outer radius.
    stepHint: (p, ctx) => {
      const sweep = Math.abs(num(p.sweep, 360)) * DEG;
      const rOut = Math.max(num(p.innerRadius), num(p.outerRadius), 1);
      const dTheta = Math.sqrt((8 * ((CFG.adaptive || {}).twistSagMm || 0.05)) / rOut);
      const w = Math.max(1e-6, boxOf(ctx || {}).w);
      return (dTheta * w) / Math.max(1e-3, sweep);
    },
    apply(paths, p, ctx) {
      const c = centerOf(p, ctx);
      const b = boxOf(ctx);
      const inner = num(p.innerRadius);
      const outer = num(p.outerRadius, 60);
      const a0 = (num(p.startAngle) - 90) * DEG;
      const sweep = num(p.sweep, 360) * DEG;
      return paths.map((path) => {
        const out = path.map((pt) => {
          const u = b.w > 1e-9 ? (pt.x - b.minX) / b.w : 0.5;
          let v = b.h > 1e-9 ? (b.maxY - pt.y) / b.h : 0.5; // 0 at the bottom, 1 at the top
          if (p.flip) v = 1 - v;
          const r = inner + (outer - inner) * v;
          const a = a0 + sweep * u;
          const q = { x: c.x + r * Math.cos(a), y: c.y + r * Math.sin(a) };
          if (pt.c) q.c = 1;
          return q;
        });
        if (path.meta) out.meta = path.meta;
        return out;
      });
    },
    guides(p, ctx) {
      const base = (p.center === 'page' ? ctx.pageAnchor : ctx.anchor) || ctx.anchor || { x: 0, y: 0 };
      const c = centerOf(p, ctx);
      const rIn = Math.max(0, num(p.innerRadius));
      const rOut = Math.max(1, num(p.outerRadius, 60));
      const top = num(p.startAngle) - 90;
      const sweep = num(p.sweep, 360);
      const arc = (r) => {
        const pts = [];
        const n = Math.max(8, Math.ceil(Math.abs(sweep) / 6));
        for (let i = 0; i <= n; i += 1) pts.push(gpolar(c, r, top + (sweep * i) / n));
        return { kind: 'poly', pts, closed: false, faint: r === rIn };
      };
      return [
        arc(rOut), arc(rIn),
        { kind: 'line', a: gpolar(c, rIn, top), b: gpolar(c, rOut, top), faint: true },
        { kind: 'line', a: gpolar(c, rIn, top + sweep), b: gpolar(c, rOut, top + sweep), faint: true },
        {
          kind: 'point', p: c, label: 'center',
          handles: [{ id: 'center', at: c, cursor: 'move', apply: (pt) => ({ params: { cx: pt.x - base.x, cy: pt.y - base.y } }) }],
        },
        {
          kind: 'none',
          handles: [
            { id: 'outer', at: gpolar(c, rOut, top), cursor: 'nesw-resize', apply: (pt) => ({ params: { outerRadius: Math.hypot(pt.x - c.x, pt.y - c.y) } }) },
            { id: 'inner', at: gpolar(c, rIn, top), cursor: 'nesw-resize', apply: (pt) => ({ params: { innerRadius: Math.hypot(pt.x - c.x, pt.y - c.y) } }) },
          ],
        },
      ];
    },
    summary: (p) => `${E.fmt(p.innerRadius)}-${E.fmt(p.outerRadius)} mm · ${E.fmt(p.sweep)}°`,
  });
})();
