/*
 * Vectura Studio - Split effect (registers into Vectura.Effects). Same cutting engine as Shatter.
 * Cuts the art into columns, rows or a checkerboard of tiles and slides them apart: each tile moves along the
 * direction by Offset (neighbors alternate sides when Alternate is on), turns by Rotation (also alternating), and
 * Gap opens extra room between neighboring tiles. Scatter randomizes each tile's slide and turn from the seed.
 * Direction 0 slides along the strip: up for columns and the checkerboard, sideways for rows.
 */
(() => {
  const Vectura = (window.Vectura = window.Vectura || {});
  const E = Vectura.Effects;
  const CFG = Vectura.EFFECTS_CONFIG || {};
  if (!E || !E.register || !E.CellCut) return;
  const D = (CFG.defaults || {}).split || {};
  const R = (CFG.ranges || {}).split || {};
  const L = CFG.labels || {};
  const DEG = Math.PI / 180;
  const CC = E.CellCut;

  const num = (v, d = 0) => (Number.isFinite(Number(v)) ? Number(v) : d);
  const boxOf = (ctx) => {
    const b = ctx.bbox || {};
    const minX = num(b.minX, 0);
    const minY = num(b.minY, 0);
    const w = num(b.w, num(b.maxX, 1) - minX);
    const h = num(b.h, num(b.maxY, 1) - minY);
    return { minX, minY, w, h, maxX: minX + w, maxY: minY + h };
  };
  const gridOf = (p) => ({
    cols: p.mode === 'rows' ? 1 : Math.max(1, Math.floor(num(p.cols, 4))),
    rows: p.mode === 'columns' ? 1 : Math.max(1, Math.floor(num(p.rows, 4))),
  });

  const build = (p, ctx, seed) => {
    const box = boxOf(ctx);
    const { cols, rows } = gridOf(p);
    const model = CC.gridModel(box, cols, rows);
    const rng = CC.rngOf(seed, 4);
    const draws = [];
    for (let i = 0; i < model.count; i += 1) draws.push([rng.nextFloat(), rng.nextFloat()]);
    const scatter = Math.min(1, Math.max(0, num(p.scatter) / 100));
    const offset = num(p.offset, 4);
    const gap = num(p.gap, 2);
    const rot = num(p.rotation, 4) * DEG;
    // Compass angle (0 = up, clockwise). Rows slide along the strip, which runs sideways.
    const ang = (num(p.angle) + (p.mode === 'rows' ? 90 : 0)) * DEG;
    const ux = Math.sin(ang);
    const uy = -Math.cos(ang);
    const transformFor = (id) => {
      const i = id % cols;
      const j = Math.floor(id / cols);
      const parity = p.mode === 'columns' ? i % 2 : p.mode === 'rows' ? j % 2 : (i + j) % 2;
      const sign = p.alternate === false ? 1 : (parity ? -1 : 1);
      const d = draws[id] || [0.5, 0.5];
      const m1 = 1 + (d[0] * 2 - 1) * scatter;
      const m2 = 1 + (d[1] * 2 - 1) * scatter;
      const c = model.center(id);
      const a = sign * rot * m2;
      return {
        cx: c.x, cy: c.y, cos: Math.cos(a), sin: Math.sin(a), s: 1,
        dx: ux * offset * sign * m1 + (i - (cols - 1) / 2) * gap,
        dy: uy * offset * sign * m1 + (j - (rows - 1) / 2) * gap,
      };
    };
    return { box, model, transformFor };
  };

  E.register('split', {
    label: L.split || 'Split',
    category: 'shape',
    menuGroup: 'Shape',
    defaults: () => ({ ...D }),
    schema: [
      { key: 'mode', label: 'Pattern', type: 'seg', options: [{ value: 'checker', label: 'Checkerboard' }, { value: 'columns', label: 'Columns' }, { value: 'rows', label: 'Rows' }] },
      { key: 'cols', label: 'Columns', type: 'range', showIf: (p) => p.mode !== 'rows', ...R.cols },
      { key: 'rows', label: 'Rows', type: 'range', showIf: (p) => p.mode !== 'columns', ...R.rows },
      { key: 'offset', label: 'Offset', type: 'range', ...R.offset },
      { key: 'gap', label: 'Gap', type: 'range', ...R.gap },
      { key: 'angle', label: 'Direction', type: 'angle', ...R.angle },
      { key: 'rotation', label: 'Rotation', type: 'range', ...R.rotation },
      { key: 'alternate', label: 'Alternate', type: 'checkbox' },
      { key: 'scatter', label: 'Scatter', type: 'range', ...R.scatter },
    ],
    envelope: { strength: false, falloff: false, seed: true },
    pointwise: false,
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
        ? `Split stopped at ${num(cfg.maxPieces, 60000).toLocaleString('en-US')} pieces. Lower Columns or Rows, or reduce the number of paths, to continue.`
        : '');
      return res.paths;
    },
    guides(p, ctx) {
      const box = boxOf(ctx);
      const { cols, rows } = gridOf(p);
      const out = [];
      for (let k = 1; k < cols; k += 1) {
        const x = box.minX + (box.w * k) / cols;
        out.push({ kind: 'line', a: { x, y: box.minY }, b: { x, y: box.maxY }, faint: true });
      }
      for (let k = 1; k < rows; k += 1) {
        const y = box.minY + (box.h * k) / rows;
        out.push({ kind: 'line', a: { x: box.minX, y }, b: { x: box.maxX, y }, faint: true });
      }
      return out;
    },
    summary: (p) => {
      const g = gridOf(p);
      return `${p.mode === 'columns' ? `${g.cols} columns` : p.mode === 'rows' ? `${g.rows} rows` : `${g.cols} x ${g.rows}`} · ${E.fmt(p.offset)} mm`;
    },
  });
  E.kernels = Object.assign(E.kernels || {}, { split: { build } });
})();
