/*
 * Vectura Studio - Sculpt brushes effect (wave 4, lane effects). Registers into Vectura.Effects.
 *
 * Strokes live in params.strokes as an ordered list and are REPLAYED on every pass, like Marbling gestures, so the
 * effect is non-destructive: undo last stroke is the list minus its last entry. A stroke is
 *   { tool: 'push'|'pull'|'pinch'|'swirl', radius, strength, dir?, pts: [[x, y], ...] }
 * with points in mm relative to the effect anchor (so the strokes follow the art when it moves).
 * Each stroke is walked as dabs spaced a fraction of the radius apart. A dab moves the points inside its radius:
 *   push  - along the drag direction (smears forward);
 *   pull  - toward the brush centre;
 *   pinch - toward the stroke line, across the drag direction;
 *   swirl - turns them around the brush centre, with the Marbling swirl falloff (1 - smoothstep(r / radius)).
 * The whole replay is one point map, so the effect is pointwise (the registry resamples and applies the envelope).
 */
(() => {
  const Vectura = (window.Vectura = window.Vectura || {});
  const E = Vectura.Effects;
  const CFG = Vectura.EFFECTS_CONFIG || {};
  if (!E || !E.register) return;
  const D = (CFG.defaults || {}).sculpt || {};
  const R = (CFG.ranges || {}).sculpt || {};
  const T = CFG.sculpt || {};
  const L = CFG.labels || {};
  const TOOLS = ['push', 'pull', 'pinch', 'swirl'];
  const num = (v, d = 0) => (Number.isFinite(Number(v)) ? Number(v) : d);
  const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
  const limits = {
    radiusMin: num(T.radiusMin, 2), radiusMax: num(T.radiusMax, 200),
    maxStrokes: num(T.maxStrokes, 200), maxPointsPerStroke: num(T.maxPointsPerStroke, 400),
  };

  const notices = new Map();
  const prevNotice = E.notice;
  E.notice = (id) => notices.get(id) || (typeof prevNotice === 'function' ? prevNotice(id) : '');
  const setNotice = (id, msg) => { if (!id) return; if (msg) notices.set(id, msg); else notices.delete(id); };

  // Stroke with every field present and clamped, or null when it cannot be replayed.
  const normalizeStroke = (raw) => {
    if (!raw || !TOOLS.includes(raw.tool) || !Array.isArray(raw.pts)) return null;
    const pts = [];
    raw.pts.forEach((q) => {
      const x = Array.isArray(q) ? Number(q[0]) : Number(q && q.x);
      const y = Array.isArray(q) ? Number(q[1]) : Number(q && q.y);
      if (Number.isFinite(x) && Number.isFinite(y) && pts.length < limits.maxPointsPerStroke) pts.push([Math.round(x * 100) / 100, Math.round(y * 100) / 100]);
    });
    if (!pts.length) return null;
    return {
      tool: raw.tool,
      radius: clamp(num(raw.radius, D.radius), limits.radiusMin, limits.radiusMax),
      strength: clamp(num(raw.strength, D.strength), 1, 100),
      dir: raw.dir === -1 ? -1 : 1,
      pts,
    };
  };
  const addStroke = (list, stroke) => {
    const s = normalizeStroke(stroke);
    return s ? (Array.isArray(list) ? list : []).concat([s]) : (Array.isArray(list) ? list.slice() : []);
  };
  const undoStroke = (list) => (Array.isArray(list) ? list.slice(0, -1) : []);

  // Dab list of one stroke: centre, unit direction and the step length that led to it.
  const dabsOf = (s, anchor) => {
    const spacing = Math.max(0.2, s.radius * num(T.dabSpacing, 0.25));
    const cap = num(T.maxDabsPerStroke, 120);
    const pts = s.pts.map((q) => ({ x: anchor.x + q[0], y: anchor.y + q[1] }));
    if (pts.length === 1) return [{ x: pts[0].x, y: pts[0].y, dx: 0, dy: 0, len: 0 }];
    let total = 0;
    for (let i = 1; i < pts.length; i += 1) total += Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y);
    const step = Math.max(spacing, total / cap);
    const dabs = [];
    let carry = 0;
    for (let i = 1; i < pts.length; i += 1) {
      const a = pts[i - 1]; const b = pts[i];
      const seg = Math.hypot(b.x - a.x, b.y - a.y);
      if (seg < 1e-9) continue;
      const ux = (b.x - a.x) / seg; const uy = (b.y - a.y) / seg;
      let d = step - carry;
      while (d <= seg + 1e-9) {
        dabs.push({ x: a.x + ux * d, y: a.y + uy * d, dx: ux, dy: uy, len: step });
        d += step;
      }
      carry = seg - (d - step);
    }
    if (!dabs.length) dabs.push({ x: pts[pts.length - 1].x, y: pts[pts.length - 1].y, dx: 0, dy: 0, len: 0 });
    return dabs;
  };

  const weightAt = (r, rad) => { const t = 1 - (r * r) / (rad * rad); return t <= 0 ? 0 : t * t; };

  const apply = (paths, p, ctx) => {
    const id = ctx.effect && ctx.effect.id;
    setNotice(id, '');
    const raw = Array.isArray(p.strokes) ? p.strokes : [];
    let strokes = raw.map(normalizeStroke).filter(Boolean);
    let notice = '';
    if (strokes.length > limits.maxStrokes) {
      strokes = strokes.slice(0, limits.maxStrokes);
      notice = `Sculpt replays the first ${limits.maxStrokes} strokes. Use Undo stroke or Clear strokes to go below the limit.`;
    }
    if (!strokes.length) return paths;
    const anchor = ctx.anchor || { x: 0, y: 0 };
    const plan = strokes.map((s) => {
      const dabs = dabsOf(s, anchor);
      let minX = Infinity; let minY = Infinity; let maxX = -Infinity; let maxY = -Infinity;
      dabs.forEach((d) => { minX = Math.min(minX, d.x); maxX = Math.max(maxX, d.x); minY = Math.min(minY, d.y); maxY = Math.max(maxY, d.y); });
      const pad = s.radius;
      return { s, dabs, k: clamp(s.strength / 100, 0.01, 1), box: [minX - pad, minY - pad, maxX + pad, maxY + pad] };
    });
    // Work budget: dabs times points. Past it, the later strokes are left out and the status says so.
    let pointCount = 0;
    paths.forEach((pa) => { pointCount += pa.length; });
    const maxOps = num(T.maxPointOps, 120000000);
    let ops = 0; let keep = plan.length;
    for (let i = 0; i < plan.length; i += 1) {
      ops += plan[i].dabs.length * pointCount;
      if (ops > maxOps) { keep = i; break; }
    }
    if (keep < plan.length) {
      plan.length = keep;
      notice = `Sculpt stopped after ${keep} strokes to stay within the work budget. Use Undo stroke, or thin the art first.`;
    }
    setNotice(id, notice);
    const gain = { push: num(T.push, 1), pull: num(T.pull, 0.25), pinch: num(T.pinch, 0.3), swirl: 1 };
    return paths.map((path) => {
      const out = path.map((pt) => {
        let x = pt.x; let y = pt.y;
        for (let si = 0; si < plan.length; si += 1) {
          const pl = plan[si];
          if (x < pl.box[0] || x > pl.box[2] || y < pl.box[1] || y > pl.box[3]) continue;
          const rad = pl.s.radius;
          const g = gain[pl.s.tool] * pl.k;
          for (let di = 0; di < pl.dabs.length; di += 1) {
            const d = pl.dabs[di];
            const rx = x - d.x; const ry = y - d.y;
            if (rx > rad || rx < -rad || ry > rad || ry < -rad) continue;
            const r = Math.hypot(rx, ry);
            const w = weightAt(r, rad);
            if (w <= 0) continue;
            switch (pl.s.tool) {
              case 'push': x += d.dx * d.len * g * w; y += d.dy * d.len * g * w; break;
              case 'pull': x -= rx * g * w; y -= ry * g * w; break;
              case 'pinch': {
                const t = rx * -d.dy + ry * d.dx; // signed distance across the drag
                x -= -d.dy * t * g * w; y -= d.dx * t * g * w;
                break;
              }
              default: { // swirl: the Marbling swirl falloff, one small turn per dab
                const s = clamp(r / rad, 0, 1);
                const turn = d.len > 0 ? (1.2 * d.len) / rad : 0.6; // a tap turns a fixed amount; a drag turns with the distance dragged
                const th = pl.s.dir * pl.k * turn * (1 - s * s * (3 - 2 * s));
                const cs = Math.cos(th); const sn = Math.sin(th);
                x = d.x + rx * cs - ry * sn; y = d.y + rx * sn + ry * cs;
              }
            }
          }
        }
        const q = { x, y };
        if (pt.c) q.c = 1;
        return q;
      });
      if (path.meta) out.meta = path.meta;
      return out;
    });
  };

  E.register('sculpt', {
    label: L.sculpt || 'Sculpt',
    category: 'distort',
    menuGroup: 'Distort',
    defaults: () => ({ ...D, strokes: [] }),
    schema: [
      { key: 'tool', label: 'Brush', type: 'seg', options: TOOLS.map((t) => ({ value: t, label: t.charAt(0).toUpperCase() + t.slice(1) })) },
      { key: 'radius', label: 'Radius', type: 'range', ...R.radius },
      { key: 'strength', label: 'Strength', type: 'range', ...R.strength },
    ],
    envelope: { strength: true, falloff: true, seed: false },
    pointwise: true,
    needsResample: true,
    stepHint: (p) => {
      const list = Array.isArray(p.strokes) ? p.strokes : [];
      if (!list.length) return Infinity;
      let rad = Infinity;
      list.forEach((s) => { rad = Math.min(rad, clamp(num(s && s.radius, D.radius), limits.radiusMin, limits.radiusMax)); });
      return rad / 6;
    },
    apply,
    scaleParams(p, s) {
      const out = { ...p, radius: num(p.radius, D.radius) * s };
      out.strokes = (Array.isArray(p.strokes) ? p.strokes : []).map((st) => ({
        ...st, radius: num(st.radius, D.radius) * s, pts: (st.pts || []).map((q) => [q[0] * s, q[1] * s]),
      }));
      return out;
    },
    summary: (p) => {
      const n = Array.isArray(p.strokes) ? p.strokes.length : 0;
      return `${n} stroke${n === 1 ? '' : 's'}`;
    },
  });
  Vectura.Sculpt = Object.assign(Vectura.Sculpt || {}, { TOOLS, limits, normalizeStroke, addStroke, undoStroke, dabsOf });
})();
