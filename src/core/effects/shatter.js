/*
 * Vectura Studio - Shatter effect (registers into Vectura.Effects).
 * Cracks the art into pieces that shift, turn and scale apart. Two crack patterns:
 *   glass   - radial cracks and ring cracks around a draggable impact point
 *   voronoi - seeded irregular cells
 * Every path is cut exactly at the cell boundaries (Vectura.Effects.CellCut), then each cell's pieces move together:
 * they slide away from the impact point (less far from the impact when Falloff is up), turn up to Rotation degrees and
 * scale by up to Scale variance, each by its own seeded draw.
 *
 * Budget: past EFFECTS_CONFIG.cutBudget.maxPieces the effect stops cutting, leaves the remaining paths whole and
 * records a notice (Vectura.Effects.CellCut.notice(effectId)) that names the control to lower.
 */
(() => {
  const Vectura = (window.Vectura = window.Vectura || {});
  const E = Vectura.Effects;
  const CFG = Vectura.EFFECTS_CONFIG || {};
  if (!E || !E.register || !E.CellCut) return;
  const D = (CFG.defaults || {}).shatter || {};
  const R = (CFG.ranges || {}).shatter || {};
  const L = CFG.labels || {};
  const DEG = Math.PI / 180;
  const CC = E.CellCut;

  const num = (v, d = 0) => (Number.isFinite(Number(v)) ? Number(v) : d);
  const baseOf = (p, ctx) => (p.center === 'page' ? ctx.pageAnchor : ctx.anchor) || ctx.anchor || { x: 0, y: 0 };
  const impactOf = (p, ctx) => {
    const base = baseOf(p, ctx);
    return { x: base.x + num(p.cx), y: base.y + num(p.cy) };
  };
  const boxOf = (ctx) => {
    const b = ctx.bbox || {};
    const minX = num(b.minX, 0);
    const minY = num(b.minY, 0);
    const w = num(b.w, num(b.maxX, 1) - minX);
    const h = num(b.h, num(b.maxY, 1) - minY);
    return { minX, minY, w, h, maxX: minX + w, maxY: minY + h };
  };

  // The cell model and the per-cell transforms for a parameter set (also used by tests).
  const build = (p, ctx, seed) => {
    const box = boxOf(ctx);
    const impact = impactOf(p, ctx);
    const pieces = Math.max(2, Math.floor(num(p.pieces, 40)));
    const model = p.mode === 'voronoi' ? CC.voronoiModel(box, pieces, seed) : CC.glassModel(box, impact, pieces, seed);
    const reach = Math.max(1e-6, ...[[box.minX, box.minY], [box.maxX, box.minY], [box.minX, box.maxY], [box.maxX, box.maxY]]
      .map(([x, y]) => Math.hypot(x - impact.x, y - impact.y)));
    const rng = CC.rngOf(seed, 3);
    const draws = [];
    for (let i = 0; i < model.count; i += 1) draws.push([rng.nextFloat(), rng.nextFloat(), rng.nextFloat(), rng.nextFloat()]);
    const spread = num(p.spread, 6);
    const fall = Math.min(1, Math.max(0, num(p.falloff, 40) / 100));
    const rot = num(p.rotation, 12) * DEG;
    const sv = num(p.scaleVar, 10) / 100;
    const transformFor = (id) => {
      const c = model.center(id);
      const d = draws[id] || [0.5, 0.5, 0.5, 0.5];
      let vx = c.x - impact.x;
      let vy = c.y - impact.y;
      const dist = Math.hypot(vx, vy);
      if (dist > 1e-6) { vx /= dist; vy /= dist; } else { const a = d[3] * Math.PI * 2; vx = Math.cos(a); vy = Math.sin(a); }
      const w = 1 - fall * Math.min(1, dist / reach);
      const move = spread * (0.6 + 0.4 * d[0]) * w;
      const a = (d[1] * 2 - 1) * rot * w;
      return { cx: c.x, cy: c.y, cos: Math.cos(a), sin: Math.sin(a), s: Math.max(0.05, 1 + (d[2] * 2 - 1) * sv), dx: vx * move, dy: vy * move };
    };
    return { box, impact, model, transformFor };
  };

  E.register('shatter', {
    label: L.shatter || 'Shatter',
    category: 'shape',
    menuGroup: 'Shape',
    defaults: () => ({ ...D }),
    schema: [
      { key: 'mode', label: 'Pattern', type: 'seg', options: [{ value: 'glass', label: 'Impact glass' }, { value: 'voronoi', label: 'Voronoi' }] },
      { key: 'pieces', label: 'Pieces', type: 'range', ...R.pieces },
      { key: 'spread', label: 'Spread', type: 'range', ...R.spread },
      { key: 'falloff', label: 'Falloff', type: 'range', ...R.falloff },
      { key: 'rotation', label: 'Rotation', type: 'range', ...R.rotation },
      { key: 'scaleVar', label: 'Scale variance', type: 'range', ...R.scaleVar },
      { key: 'center', label: 'Impact from', type: 'seg', options: [{ value: 'layer', label: 'Layer' }, { value: 'page', label: 'Page' }] },
      { key: 'cx', label: 'Impact X', type: 'range', ...R.cx },
      { key: 'cy', label: 'Impact Y', type: 'range', ...R.cy },
    ],
    envelope: { strength: false, falloff: false, seed: true },
    pointwise: false,
    // Resample nothing (cuts are exact) but take the registry's post pass: corner flags in, bezier anchors out,
    // so curved sources leave as smooth curves.
    needsResample: true,
    stepHint: () => Infinity,
    apply(paths, p, ctx) {
      const cfg = CFG.cutBudget || {};
      const id = ctx.effect && ctx.effect.id;
      const box = boxOf(ctx);
      if (!(box.w > 1e-6) && !(box.h > 1e-6)) return paths;
      const b = build(p, ctx, ctx.seed || 0);
      const res = CC.cut(paths, b.model, b.transformFor, cfg);
      CC.setNotice(id, res.tripped
        ? `Shatter stopped at ${num(cfg.maxPieces, 60000).toLocaleString('en-US')} pieces. Lower Pieces, or reduce the number of paths, to continue.`
        : '');
      return res.paths;
    },
    guides(p, ctx) {
      const base = baseOf(p, ctx);
      const c = impactOf(p, ctx);
      return [
        {
          kind: 'point', p: c, label: 'impact',
          handles: [{ id: 'center', at: c, cursor: 'move', apply: (pt) => ({ params: { cx: pt.x - base.x, cy: pt.y - base.y } }) }],
        },
      ];
    },
    summary: (p) => `${p.mode === 'voronoi' ? 'Voronoi' : 'Glass'} · ${E.fmt(p.pieces)} pieces`,
  });
  E.kernels = Object.assign(E.kernels || {}, { shatter: { build } });
})();
