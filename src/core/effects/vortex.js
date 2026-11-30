/*
 * Vectura Studio - Vortex effect (registers into Vectura.Effects).
 * Twists the art around a center: the rotation is `strength` at the center and fades to nothing at `radius`.
 * Falloff blends a straight ramp (0%) into a smootherstep ease (100%). Direction is clockwise on screen.
 * Pure and deterministic; long segments are resampled by the registry before the nonlinear turn.
 */
(() => {
  const Vectura = (window.Vectura = window.Vectura || {});
  const E = Vectura.Effects;
  const CFG = Vectura.EFFECTS_CONFIG || {};
  if (!E || !E.register) return;
  const D = (CFG.defaults || {}).vortex || {};
  const R = (CFG.ranges || {}).vortex || {};
  const L = CFG.labels || {};
  const DEG = Math.PI / 180;

  const num = (v, d = 0) => (Number.isFinite(Number(v)) ? Number(v) : d);
  const centerOf = (p, ctx) => {
    const base = (p.center === 'page' ? ctx.pageAnchor : ctx.anchor) || ctx.anchor || { x: 0, y: 0 };
    return { x: base.x + num(p.cx), y: base.y + num(p.cy) };
  };

  // Share of the full turn kept at radius r (1 at the center, 0 at and beyond the radius).
  const weightAt = (p, r) => {
    const rad = Math.max(1e-6, num(p.radius, 60));
    const t = r / rad;
    if (t >= 1) return 0;
    if (t <= 0) return 1;
    const f = Math.min(1, Math.max(0, num(p.falloff, 60) / 100));
    const linear = 1 - t;
    const smooth = 1 - t * t * t * (t * (t * 6 - 15) + 10);
    return linear + (smooth - linear) * f;
  };
  const mapPaths = (paths, fn) =>
    paths.map((path) => {
      const out = path.map((pt) => { const q = fn(pt); if (pt.c) q.c = 1; return q; });
      if (path.meta) out.meta = path.meta;
      return out;
    });

  const gpolar = (c, r, deg) => ({ x: c.x + r * Math.cos(deg * DEG), y: c.y + r * Math.sin(deg * DEG) });
  const gfmt = (n) => `${Math.round(Number(n) * 10) / 10}`;

  E.register('vortex', {
    label: L.vortex || 'Vortex',
    category: 'distort',
    menuGroup: 'Distort',
    defaults: () => ({ ...D }),
    schema: [
      { key: 'direction', label: 'Direction', type: 'seg', options: [{ value: 'cw', label: 'Clockwise' }, { value: 'ccw', label: 'Counter' }] },
      { key: 'strength', label: 'Strength', type: 'angle', ...R.strength },
      { key: 'radius', label: 'Radius', type: 'range', ...R.radius },
      { key: 'falloff', label: 'Falloff', type: 'range', ...R.falloff },
      { key: 'center', label: 'Center', type: 'seg', options: [{ value: 'layer', label: 'Layer' }, { value: 'page', label: 'Page' }] },
      { key: 'cx', label: 'Center X', type: 'range', ...R.cx },
      { key: 'cy', label: 'Center Y', type: 'range', ...R.cy },
    ],
    envelope: { strength: true, falloff: true, seed: false },
    pointwise: true,
    needsResample: true,
    // A chord under a turn that changes by `strength` over `radius` sags ~ angle^2 L^2 / (8 R): split before it shows.
    stepHint: (p) => {
      const ang = Math.abs(num(p.strength)) * DEG;
      if (ang < 1e-6) return Infinity;
      const rad = Math.max(1, num(p.radius, 60));
      return Math.sqrt(8 * rad * ((CFG.adaptive || {}).twistSagMm || 0.05)) / ang;
    },
    apply(paths, p, ctx) {
      const c = centerOf(p, ctx);
      if (Math.abs(num(p.strength)) < 1e-9) return mapPaths(paths, (pt) => ({ x: pt.x, y: pt.y }));
      return paths.map((path) => {
        const n = path.length;
        const w = path.map((pt) => weightAt(p, Math.hypot(pt.x - c.x, pt.y - c.y)));
        const out = path.map((pt, i) => {
          let q;
          if (w[i] === 0) q = { x: pt.x, y: pt.y };
          else {
            const dx = pt.x - c.x;
            const dy = pt.y - c.y;
            const a = (p.direction === 'ccw' ? -1 : 1) * num(p.strength) * DEG * w[i];
            const cs = Math.cos(a);
            const sn = Math.sin(a);
            q = { x: c.x + dx * cs - dy * sn, y: c.y + dx * sn + dy * cs };
          }
          // The first untouched sample after the swirl is a hard stop: flag it so the bezier pass keeps the
          // untouched stretch beyond the radius dead straight instead of bulging it from the swirl's tangent.
          if (pt.c || (w[i] === 0 && ((i > 0 && w[i - 1] > 0) || (i < n - 1 && w[i + 1] > 0)))) q.c = 1;
          return q;
        });
        if (path.meta) out.meta = path.meta;
        return out;
      });
    },
    guides(p, ctx) {
      const base = (p.center === 'page' ? ctx.pageAnchor : ctx.anchor) || ctx.anchor || { x: 0, y: 0 };
      const c = centerOf(p, ctx);
      const rad = Math.max(1, num(p.radius, 60));
      return [
        { kind: 'ring', c, r: rad, label: `${gfmt(rad)} mm`, labelAngle: -45, handles: [{ id: 'radius', at: gpolar(c, rad, -45), cursor: 'nesw-resize', apply: (pt) => ({ params: { radius: Math.hypot(pt.x - c.x, pt.y - c.y) } }) }] },
        { kind: 'ring', c, r: rad * 0.5, faint: true },
        {
          kind: 'point', p: c, label: 'center',
          handles: [{ id: 'center', at: c, cursor: 'move', apply: (pt) => ({ params: { cx: pt.x - base.x, cy: pt.y - base.y } }) }],
        },
      ];
    },
    summary: (p) => `${E.fmt(p.strength)}° ${p.direction === 'ccw' ? 'CCW' : 'CW'} · ${E.fmt(p.radius)} mm`,
    // test hook
    weightAt,
  });
})();
