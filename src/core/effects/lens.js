/*
 * Vectura Studio - Lens effect (registers into Vectura.Effects).
 * Expands or contracts the art inside a circle around a draggable center, with an optional twist. With t = r / radius,
 * the point at distance r moves to
 *   expand:   R (t + a t (1-t)^2)    magnifies the middle (a up to 2.5, so the middle grows up to 3.5x)
 *   contract: R (t - c t (1-t)^2)    pulls the art toward the center (c under 1)
 * and turns by Twist * (1-t)^2 degrees (most at the center, none at the rim). The map is smooth at the rim (no kink
 * where a line enters the lens) and never folds back on itself. Long segments are resampled first.
 */
(() => {
  const Vectura = (window.Vectura = window.Vectura || {});
  const E = Vectura.Effects;
  const CFG = Vectura.EFFECTS_CONFIG || {};
  if (!E || !E.register) return;
  const D = (CFG.defaults || {}).lens || {};
  const R = (CFG.ranges || {}).lens || {};
  const L = CFG.labels || {};
  const DEG = Math.PI / 180;

  const num = (v, d = 0) => (Number.isFinite(Number(v)) ? Number(v) : d);
  const baseOf = (p, ctx) => (p.center === 'page' ? ctx.pageAnchor : ctx.anchor) || ctx.anchor || { x: 0, y: 0 };
  const centerOf = (p, ctx) => {
    const base = baseOf(p, ctx);
    return { x: base.x + num(p.cx), y: base.y + num(p.cy) };
  };
  const EXPAND_MAX = 2.5;
  const CONTRACT_MAX = 0.95;

  // New distance and turn for a point at distance r (pure, exported for tests).
  const lensAt = (p, r) => {
    const rad = Math.max(1e-6, num(p.radius, 50));
    const t = r / rad;
    if (t >= 1) return { r, turn: 0 };
    const k = Math.min(1, Math.max(0, num(p.amount, 60) / 100));
    const q = t * (1 - t) * (1 - t);
    const g = p.mode === 'contract' ? t - CONTRACT_MAX * k * q : t + EXPAND_MAX * k * q;
    return { r: rad * g, turn: num(p.twist) * DEG * (1 - t) * (1 - t) };
  };

  const gpolar = (c, r, deg) => ({ x: c.x + r * Math.cos(deg * DEG), y: c.y + r * Math.sin(deg * DEG) });
  const gfmt = (n) => `${Math.round(Number(n) * 10) / 10}`;

  E.register('lens', {
    label: L.lens || 'Lens',
    category: 'distort',
    menuGroup: 'Distort',
    defaults: () => ({ ...D }),
    schema: [
      { key: 'mode', label: 'Mode', type: 'seg', options: [{ value: 'expand', label: 'Expand' }, { value: 'contract', label: 'Contract' }] },
      { key: 'amount', label: 'Amount', type: 'range', ...R.amount },
      { key: 'radius', label: 'Radius', type: 'range', ...R.radius },
      { key: 'twist', label: 'Twist', type: 'angle', ...R.twist },
      { key: 'center', label: 'Center', type: 'seg', options: [{ value: 'layer', label: 'Layer' }, { value: 'page', label: 'Page' }] },
      { key: 'cx', label: 'Center X', type: 'range', ...R.cx },
      { key: 'cy', label: 'Center Y', type: 'range', ...R.cy },
    ],
    envelope: { strength: true, falloff: true, seed: false },
    pointwise: true,
    needsResample: true,
    // About 30 samples across the radius keeps the bent chords within the fit tolerance.
    stepHint: (p) => {
      if (num(p.amount) < 1e-6 && Math.abs(num(p.twist)) < 1e-6) return Infinity;
      return Math.max(1, num(p.radius, 50)) / 30;
    },
    apply(paths, p, ctx) {
      const c = centerOf(p, ctx);
      const rad = Math.max(1e-6, num(p.radius, 50));
      return paths.map((path) => {
        const out = path.map((pt) => {
          const dx = pt.x - c.x;
          const dy = pt.y - c.y;
          const r = Math.hypot(dx, dy);
          let q;
          if (r >= rad || r < 1e-12) q = { x: pt.x, y: pt.y };
          else {
            const m = lensAt(p, r);
            const a = Math.atan2(dy, dx) + m.turn;
            q = { x: c.x + m.r * Math.cos(a), y: c.y + m.r * Math.sin(a) };
          }
          if (pt.c) q.c = 1;
          return q;
        });
        if (path.meta) out.meta = path.meta;
        return out;
      });
    },
    guides(p, ctx) {
      const base = baseOf(p, ctx);
      const c = centerOf(p, ctx);
      const rad = Math.max(1, num(p.radius, 50));
      return [
        { kind: 'ring', c, r: rad, label: `${gfmt(rad)} mm`, labelAngle: -45, handles: [{ id: 'radius', at: gpolar(c, rad, -45), cursor: 'nesw-resize', apply: (pt) => ({ params: { radius: Math.hypot(pt.x - c.x, pt.y - c.y) } }) }] },
        { kind: 'ring', c, r: rad * 0.5, faint: true },
        {
          kind: 'point', p: c, label: 'lens',
          handles: [{ id: 'center', at: c, cursor: 'move', apply: (pt) => ({ params: { cx: pt.x - base.x, cy: pt.y - base.y } }) }],
        },
      ];
    },
    summary: (p) => `${p.mode === 'contract' ? 'Contract' : 'Expand'} ${E.fmt(p.amount)}% · ${E.fmt(p.radius)} mm`,
  });
  E.kernels = Object.assign(E.kernels || {}, { lens: { lensAt } });
})();
