/*
 * Vectura Studio - Dash chop effect (registers into Vectura.Effects).
 * Every path becomes a run of dashes. Run and gap lengths come from two smooth noise fields (min/max run, min/max
 * gap, field scale). The pen of each dash comes from a third, low-frequency field stretched along `bandAngle`,
 * mapped over a weighted list of the document's pens. Dashes are separate paths with rounded ends
 * (meta.strokeCap = 'round'); none is shorter than EFFECTS_CONFIG.dashChop.minDashMm.
 *
 * Budget: past EFFECTS_CONFIG.dashChop.maxDashes the effect stops chopping, passes the remaining paths through
 * unchanged and records a notice (Vectura.Effects.notice(effectId)) that names the control to change.
 */
(() => {
  const Vectura = (window.Vectura = window.Vectura || {});
  const E = Vectura.Effects;
  const CFG = Vectura.EFFECTS_CONFIG || {};
  if (!E || !E.register) return;
  const D = (CFG.defaults || {}).dashchop || {};
  const R = (CFG.ranges || {}).dashchop || {};
  const L = CFG.labels || {};
  const DEG = Math.PI / 180;
  const budgetCfg = () => CFG.dashChop || {};

  const num = (v, d = 0) => (Number.isFinite(Number(v)) ? Number(v) : d);
  const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
  const lerp = (a, b, t) => a + (b - a) * t;

  // ---- notices: a message per effect id, set by the last run that actually computed -------------------------
  const notices = new Map();
  E.notice = (id) => (notices.get(id) || '');

  const docPens = () => {
    const pens = Vectura.SETTINGS && Vectura.SETTINGS.pens;
    return Array.isArray(pens) ? pens.filter((pn) => pn && pn.id) : [];
  };
  // Pen weights that apply: listed pens that still exist with weight > 0; else every document pen equally.
  const activePens = (p) => {
    const doc = docPens();
    const known = new Set(doc.map((pn) => pn.id));
    let list = (Array.isArray(p.pens) ? p.pens : [])
      .filter((x) => x && x.id && num(x.weight, 1) > 0 && (!doc.length || known.has(x.id)))
      .map((x) => ({ id: x.id, weight: num(x.weight, 1) }));
    if (!list.length) list = doc.map((pn) => ({ id: pn.id, weight: 1 }));
    return list;
  };
  const pickPen = (list, u) => {
    if (!list.length) return null;
    const total = list.reduce((s, x) => s + x.weight, 0);
    let t = clamp01(u) * total;
    for (let i = 0; i < list.length; i += 1) {
      t -= list[i].weight;
      if (t < 0) return list[i].id;
    }
    return list[list.length - 1].id;
  };

  const stripMeta = (meta) => {
    const m = {};
    Object.keys(meta || {}).forEach((k) => {
      if (['anchors', 'forceCurves', 'originalAnchors', 'kind', 'straight', 'baked', 'closed'].includes(k)) return;
      m[k] = meta[k];
    });
    return m;
  };

  // Point at arclength s along a polyline with cumulative lengths `cum`.
  const makeWalker = (path, cum) => {
    let seg = 1;
    return {
      at(s) {
        if (s < (cum[seg - 1] || 0)) seg = 1;
        while (seg < cum.length - 1 && cum[seg] < s) seg += 1;
        const a = path[seg - 1];
        const b = path[seg];
        const len = cum[seg] - cum[seg - 1];
        const t = len > 1e-12 ? (s - cum[seg - 1]) / len : 0;
        return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, seg };
      },
    };
  };

  // Polyline piece from arclength s0 to s1 (original corner vertices inside are kept, flagged c).
  const slice = (path, cum, s0, s1, walker) => {
    const a = walker.at(s0);
    const out = [{ x: a.x, y: a.y }];
    for (let i = a.seg; i < path.length; i += 1) {
      if (cum[i] <= s0 + 1e-9) continue;
      if (cum[i] >= s1 - 1e-9) break;
      const q = { x: path[i].x, y: path[i].y };
      if (path[i].c) q.c = 1;
      out.push(q);
    }
    const b = walker.at(s1);
    out.push({ x: b.x, y: b.y });
    return out;
  };

  const defaults = () => {
    const pens = docPens().map((pn) => ({ id: pn.id, weight: 1 }));
    return { ...D, pens };
  };

  E.register('dashchop', {
    label: L.dashchop || 'Dash chop',
    category: 'shape',
    menuGroup: 'Shape',
    defaults,
    schema: [
      { key: 'minRun', label: 'Min run', type: 'range', ...R.minRun },
      { key: 'maxRun', label: 'Max run', type: 'range', ...R.maxRun },
      { key: 'minGap', label: 'Min gap', type: 'range', ...R.minGap },
      { key: 'maxGap', label: 'Max gap', type: 'range', ...R.maxGap },
      { key: 'fieldScale', label: 'Field scale', type: 'range', ...R.fieldScale },
      { key: 'penScale', label: 'Pen band', type: 'range', ...R.penScale },
      { key: 'bandAngle', label: 'Band angle', type: 'angle', ...R.bandAngle },
      { key: 'pens', label: 'Pens', type: 'custom' },
    ],
    envelope: { strength: false, falloff: false, seed: true },
    pointwise: false,
    // Resample nothing (stepHint is Infinity) but take the registry's post pass: corner flags in, simplified
    // bezier anchors out, so curved sources leave as smooth curves.
    needsResample: true,
    stepHint: () => Infinity,
    apply(paths, p, ctx) {
      const cfg = budgetCfg();
      const maxDashes = Math.max(1, Math.floor(num(cfg.maxDashes, 60000)));
      const minDash = Math.max(0.01, num(cfg.minDashMm, 0.3));
      let minRun = Math.max(minDash, num(p.minRun, 2));
      let maxRun = Math.max(minDash, num(p.maxRun, 6));
      if (minRun > maxRun) [minRun, maxRun] = [maxRun, minRun];
      let minGap = Math.max(0.01, num(p.minGap, 1));
      let maxGap = Math.max(0.01, num(p.maxGap, 3));
      if (minGap > maxGap) [minGap, maxGap] = [maxGap, minGap];
      const scale = Math.max(0.5, num(p.fieldScale, 40));
      const penScale = Math.max(1, num(p.penScale, 80));
      const ang = num(p.bandAngle) * DEG;
      const ca = Math.cos(ang);
      const sa = Math.sin(ang);
      const seed = ctx.seed || 0;
      const Noise = Vectura.SimpleNoise;
      const nRun = new Noise(seed + 11);
      const nGap = new Noise(seed + 7919);
      const nPen = new Noise(seed + 104729);
      const field = (n, x, y) => clamp01(0.5 + 0.5 * 1.3 * n.noise2D(x, y));
      const pens = activePens(p);
      const id = ctx.effect && ctx.effect.id;

      const out = [];
      let tripped = false;
      for (let pi = 0; pi < paths.length; pi += 1) {
        const path = paths[pi];
        if (!Array.isArray(path) || path.length < 2) continue;
        if (tripped) { out.push(path); continue; }
        const cum = [0];
        for (let i = 1; i < path.length; i += 1) cum.push(cum[i - 1] + Math.hypot(path[i].x - path[i - 1].x, path[i].y - path[i - 1].y));
        const total = cum[cum.length - 1];
        const base = stripMeta(path.meta);
        const emit = (pts, mid) => {
          const meta = { ...base, strokeCap: 'round' };
          if (pens.length) {
            const along = mid.x * ca + mid.y * sa;
            const across = -mid.x * sa + mid.y * ca;
            const penId = pickPen(pens, field(nPen, along / (penScale * 2), across / penScale));
            if (penId) meta.penId = penId;
          }
          pts.meta = meta;
          out.push(pts);
        };
        if (total < minDash) { out.push(path); continue; }
        const walker = makeWalker(path, cum);
        let s = 0;
        while (s < total - 1e-9) {
          if (out.length >= maxDashes) {
            // Over budget: keep what is left of this path as one stroke, pass the rest through.
            tripped = true;
            if (total - s >= minDash) {
              const rest = slice(path, cum, s, total, walker);
              rest.meta = { ...base };
              out.push(rest);
            }
            break;
          }
          const a = walker.at(s);
          const run = Math.max(minRun, lerp(minRun, maxRun, field(nRun, a.x / scale, a.y / scale)));
          const e = Math.min(total, s + run);
          if (e - s < minDash) break; // a stub shorter than the minimum is dropped
          const piece = slice(path, cum, s, e, walker);
          emit(piece, walker.at((s + e) / 2));
          const b = walker.at(e);
          s = e + lerp(minGap, maxGap, field(nGap, b.x / scale, b.y / scale));
        }
      }
      if (id) {
        if (tripped) {
          notices.set(id, `Dash chop stopped at ${maxDashes.toLocaleString('en-US')} paths. Raise Min run or Min gap, or raise Field scale, to make fewer dashes.`);
        } else notices.delete(id);
      }
      return out;
    },
    summary(p) {
      const n = (Array.isArray(p.pens) ? p.pens.filter((x) => x && num(x.weight, 1) > 0).length : 0);
      return `${E.fmt(p.minRun)}-${E.fmt(p.maxRun)} mm${n > 1 ? ` · ${n} pens` : ''}`;
    },
  });
})();
