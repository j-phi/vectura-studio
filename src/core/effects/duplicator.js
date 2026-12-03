/*
 * Vectura Studio - Duplicator effect (wave 3, lane effects-b). Registers into Vectura.Effects.
 * Makes N copies of the layer's drawing. Each copy is the previous copy moved by one step, so the steps add up:
 * translate, then turn and scale about a pivot, repeated k times for copy k (a straight row, a ring, a spiral).
 * Optional per-copy pen steps through the document's pens, and seeded random variation (move, turn, size).
 * Pure and deterministic: variation is drawn from effect.seed.
 */
(() => {
  const Vectura = (window.Vectura = window.Vectura || {});
  const E = Vectura.Effects;
  const CFG = Vectura.EFFECTS_CONFIG || {};
  if (!E || !E.register) return;
  const D = (CFG.defaults || {}).duplicator || {};
  const R = (CFG.ranges || {}).duplicator || {};
  const T = CFG.duplicator || {};
  const L = CFG.labels || {};
  const num = (v, d = 0) => (Number.isFinite(Number(v)) ? Number(v) : d);

  const notices = new Map();
  const prevNotice = E.notice;
  E.notice = (id) => notices.get(id) || (typeof prevNotice === 'function' ? prevNotice(id) : '');
  const setNotice = (id, msg) => { if (!id) return; if (msg) notices.set(id, msg); else notices.delete(id); };

  // Affine matrix as [a, b, c, d, e, f]: x' = a x + c y + e, y' = b x + d y + f.
  const IDENT = [1, 0, 0, 1, 0, 0];
  const mul = (m, n) => [ // m applied after n
    m[0] * n[0] + m[2] * n[1], m[1] * n[0] + m[3] * n[1],
    m[0] * n[2] + m[2] * n[3], m[1] * n[2] + m[3] * n[3],
    m[0] * n[4] + m[2] * n[5] + m[4], m[1] * n[4] + m[3] * n[5] + m[5],
  ];
  // Rotate by `ang`, scale by `s` about (px, py), then translate by (dx, dy).
  const about = (ang, s, px, py, dx = 0, dy = 0) => {
    const a = Math.cos(ang) * s; const b = Math.sin(ang) * s;
    return [a, b, -b, a, px - (a * px - b * py) + dx, py - (b * px + a * py) + dy];
  };

  // Small seeded generator (mulberry32), one per copy so a copy never depends on how many came before.
  const rng = (seed) => {
    let t = (seed >>> 0) + 0x6d2b79f5;
    return () => {
      t = (t + 0x6d2b79f5) >>> 0;
      let x = t;
      x = Math.imul(x ^ (x >>> 15), x | 1);
      x ^= x + Math.imul(x ^ (x >>> 7), x | 61);
      return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
    };
  };

  const docPens = () => {
    const pens = Vectura.SETTINGS && Vectura.SETTINGS.pens;
    return Array.isArray(pens) ? pens.filter((pn) => pn && pn.id) : [];
  };

  // The matrix of copy k (1-based): the step applied k times, then the seeded variation.
  const copyMatrix = (p, k, pivot, seed) => {
    const s = Math.max(0.01, num(p.scale, 100) / 100);
    const step = about((num(p.rotate, 0) * Math.PI) / 180, s, pivot.x, pivot.y, num(p.dx, 0), num(p.dy, 0));
    let m = IDENT;
    for (let i = 0; i < k; i += 1) m = mul(step, m);
    const vm = num(p.varMove, 0); const vr = num(p.varRotate, 0); const vs = num(p.varScale, 0);
    if (vm > 0 || vr > 0 || vs > 0) {
      const r = rng(Math.imul(seed + 1, 2654435761) ^ Math.imul(k, 40503));
      const jx = (r() * 2 - 1) * vm; const jy = (r() * 2 - 1) * vm;
      const ja = ((r() * 2 - 1) * vr * Math.PI) / 180;
      const js = 1 + (r() * 2 - 1) * (vs / 100);
      m = mul(about(ja, Math.max(0.01, js), pivot.x, pivot.y, jx, jy), m);
    }
    return m;
  };

  E.register('duplicator', {
    label: L.duplicator || 'Duplicator',
    category: 'shape',
    menuGroup: 'Shape',
    defaults: () => ({ ...D }),
    schema: [
      { key: 'count', label: 'Copies', type: 'range', ...R.count },
      { key: 'dx', label: 'Move X', type: 'range', ...R.dx },
      { key: 'dy', label: 'Move Y', type: 'range', ...R.dy },
      { key: 'rotate', label: 'Turn', type: 'range', ...R.rotate },
      { key: 'scale', label: 'Scale', type: 'range', ...R.scale },
      { key: 'pivot', label: 'Pivot', type: 'seg', options: [{ value: 'layer', label: 'Layer' }, { value: 'page', label: 'Page' }] },
      { key: 'penStep', label: 'Pen step', type: 'range', ...R.penStep },
      { key: 'varMove', label: 'Random move', type: 'range', ...R.varMove },
      { key: 'varRotate', label: 'Random turn', type: 'range', ...R.varRotate },
      { key: 'varScale', label: 'Random size', type: 'range', ...R.varScale },
      { key: 'keepOriginal', label: 'Keep original', type: 'checkbox' },
    ],
    envelope: { strength: false, falloff: false, seed: true },
    pointwise: false,
    needsResample: false,
    apply(paths, p, ctx) {
      const id = ctx.effect && ctx.effect.id;
      const list = (Array.isArray(paths) ? paths : []).filter((pa) => Array.isArray(pa) && pa.length > 1);
      if (!list.length) { setNotice(id, ''); return Array.isArray(paths) ? paths : []; }
      let count = Math.max(1, Math.min(num(R.count && R.count.max, 100), Math.round(num(p.count, D.count))));
      let per = 0;
      list.forEach((pa) => { per += pa.length; });
      const budget = Math.max(1000, num(ctx.preview ? T.previewMaxPointsTotal : T.maxPointsTotal, 800000));
      let notice = '';
      if (count * per > budget) {
        count = Math.max(1, Math.floor(budget / per));
        notice = `Duplicator made ${count} copies to stay within the point budget. Lower Copies, or thin the art first.`;
      }
      setNotice(id, notice);
      const b = ctx.bbox;
      const pivot = p.pivot === 'page' && ctx.pageAnchor ? ctx.pageAnchor : { x: b ? b.cx : 0, y: b ? b.cy : 0 };
      const seed = num(ctx.seed, 0);
      const step = Math.max(0, Math.round(num(p.penStep, 0)));
      const pens = step > 0 ? docPens() : [];
      const penIndex = (penId) => {
        const at = pens.findIndex((pn) => pn.id === penId);
        return at >= 0 ? at : 0;
      };
      const out = [];
      if (p.keepOriginal !== false) list.forEach((pa) => out.push(pa));
      for (let k = 1; k <= count; k += 1) {
        const m = copyMatrix(p, k, pivot, seed);
        for (let i = 0; i < list.length; i += 1) {
          const path = list[i];
          const q = path.map((pt) => {
            const r = { x: m[0] * pt.x + m[2] * pt.y + m[4], y: m[1] * pt.x + m[3] * pt.y + m[5] };
            if (pt.c) r.c = 1;
            return r;
          });
          const meta = path.meta ? { ...path.meta } : null;
          if (pens.length > 1) {
            const cur = (meta && meta.penId) || ctx.penId;
            const next = pens[(penIndex(cur) + k * step) % pens.length];
            if (next) { const mm = meta || {}; mm.penId = next.id; q.meta = mm; } else if (meta) q.meta = meta;
          } else if (meta) q.meta = meta;
          out.push(q);
        }
      }
      return out;
    },
    scaleParams(p, s) {
      const out = { ...p };
      ['dx', 'dy', 'varMove'].forEach((k) => { out[k] = num(p[k], 0) * s; });
      return out;
    },
    summary: (p) => `${E.fmt(p.count)} copies · ${E.fmt(p.dx)}, ${E.fmt(p.dy)} mm${num(p.rotate) ? ` · ${E.fmt(p.rotate)}°` : ''}`,
    // test hooks
    copyMatrix,
  });
})();
