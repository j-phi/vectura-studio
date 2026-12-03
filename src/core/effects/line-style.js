/*
 * Vectura Studio - Line style effect (registers into Vectura.Effects). Wave 3, effects lane A.
 * One Style selector replaces every path with a decorated line along the same route:
 *   squiggle  sine wave about the line
 *   sawtooth  ramp up, sharp drop
 *   loop      one cursive loop per period (prolate cycloid, loops on the left of the line)
 *   slashes   short slanted strokes across the line (separate paths)
 *   dashed    dashes that shorten from the middle of each line toward both ends (the "fade")
 *   offset    parallel copies at a set distance (one side or both)
 *   roughen   hand-drawn edge: delegates to the Roughen effect
 * Periodic styles fit a whole number of periods into each path, so a wave starts and ends on the line and a
 * closed path closes. Budget: past EFFECTS_CONFIG.lineStyle.maxPoints the effect stops, passes the remaining
 * paths through unchanged and records a notice (Vectura.Effects.notice(id)) naming the control to change.
 */
(() => {
  const Vectura = (window.Vectura = window.Vectura || {});
  const E = Vectura.Effects;
  const CFG = Vectura.EFFECTS_CONFIG || {};
  if (!E || !E.register || !E.LineWalk) return;
  const D = (CFG.defaults || {}).linestyle || {};
  const R = (CFG.ranges || {}).linestyle || {};
  const L = CFG.labels || {};
  const budgetCfg = () => CFG.lineStyle || {};
  const TAU = Math.PI * 2;
  const DEG = Math.PI / 180;

  const num = (v, d = 0) => (Number.isFinite(Number(v)) ? Number(v) : d);

  const notices = new Map();
  const prevNotice = E.notice;
  E.notice = (id) => notices.get(id) || (typeof prevNotice === 'function' ? prevNotice(id) : '');

  // Whole periods that fit a path of length `len`, and the exact period that results.
  const fitPeriod = (len, period) => {
    const n = Math.max(1, Math.round(len / Math.max(0.05, period)));
    return { n, P: len / n };
  };

  const offsetPt = (f, off, along = 0) => ({ x: f.x + f.nx * off + f.tx * along, y: f.y + f.ny * off + f.ty * along });

  const fadeAt = (u, fade) => 1 + (Math.max(0, Math.min(1, fade / 100)) - 1) * Math.abs(2 * u - 1);

  // ---- one generator per style: (walker, params, ctx) -> array of point arrays (corner vertices flagged c) ----
  const STYLES = {
    squiggle(w, p) {
      const A = num(p.amplitude, 1.5);
      const { n, P } = fitPeriod(w.total, num(p.period, 8));
      const per = 16;
      const pts = [];
      for (let k = 0; k <= n * per; k += 1) {
        const s = (k * P) / per;
        pts.push(offsetPt(w.frame(s, P / per), A * Math.sin((TAU * s) / P)));
      }
      return [pts];
    },
    sawtooth(w, p) {
      const A = num(p.amplitude, 1.5);
      const { n, P } = fitPeriod(w.total, num(p.period, 8));
      const per = 6;
      const pts = [];
      const ramp = (s) => A * (2 * ((s / P + 0.5) % 1) - 1);
      const push = (s, off, corner) => {
        const q = offsetPt(w.frame(s, P / 12), off);
        if (corner) q.c = 1;
        pts.push(q);
      };
      push(0, 0, false);
      for (let k = 0; k < n; k += 1) {
        const peak = k * P + P / 2;
        for (let j = 1; j < per; j += 1) { const s = k * P + (P / 2) * (j / per); push(s, ramp(s), false); }
        push(peak, A, true);
        push(peak, -A, true);
        for (let j = 1; j < per; j += 1) { const s = peak + (P / 2) * (j / per); push(s, ramp(s), false); }
        push((k + 1) * P, 0, false);
      }
      return [pts];
    },
    loop(w, p) {
      const { n, P } = fitPeriod(w.total, num(p.period, 8));
      const r = P / TAU;
      const d = Math.max(num(p.amplitude, 1.5), r * 1.08);
      const per = 28;
      const pts = [];
      for (let k = 0; k <= n * per; k += 1) {
        const phi = (TAU * k) / per;
        const x = r * phi - d * Math.sin(phi);
        const y = d * (1 - Math.cos(phi));
        pts.push(offsetPt(w.frame(Math.max(0, Math.min(w.total, r * phi)), P / per), y, x - r * phi));
      }
      return [pts];
    },
    slashes(w, p) {
      const A = num(p.amplitude, 1.5);
      const { n, P } = fitPeriod(w.total, num(p.period, 8));
      const slant = num(p.slant, 60) * DEG;
      const out = [];
      for (let k = 0; k < n; k += 1) {
        const f = w.frame((k + 0.5) * P, P / 4);
        const dx = Math.cos(slant) * A;
        const dn = Math.sin(slant) * A;
        out.push([
          { x: f.x - f.tx * dx - f.nx * dn, y: f.y - f.ty * dx - f.ny * dn, c: 1 },
          { x: f.x + f.tx * dx + f.nx * dn, y: f.y + f.ty * dx + f.ny * dn, c: 1 },
        ]);
      }
      return out;
    },
    dashed(w, p) {
      const dash = Math.max(0.3, num(p.dash, 6));
      const gap = Math.max(0.2, num(p.gap, 3));
      const fade = num(p.fade, 10);
      const minDash = 0.3;
      const out = [];
      const total = w.total;
      const half = total / 2;
      // One dash centred on the middle, then outward both ways; length follows the distance from the middle.
      const lenAt = (centre) => dash * fadeAt(centre / total, fade);
      const mid = lenAt(half);
      if (mid >= minDash) out.push(w.slice(Math.max(0, half - mid / 2), Math.min(total, half + mid / 2)));
      [1, -1].forEach((dir) => {
        let edge = half + (dir * mid) / 2;
        for (let guard = 0; guard < 200000; guard += 1) {
          let len = lenAt(edge + dir * (gap + dash / 2));
          len = lenAt(edge + dir * (gap + len / 2));
          if (len < minDash) break;
          const a = edge + dir * gap;
          const b = a + dir * len;
          const lo = Math.min(a, b);
          const hi = Math.max(a, b);
          if (lo >= total - 1e-6 || hi <= 1e-6) break;
          const cl = Math.max(0, lo);
          const ch = Math.min(total, hi);
          if (ch - cl >= minDash) out.push(w.slice(cl, ch));
          edge = b;
        }
      });
      return out;
    },
    offset(w, p) {
      const dist = num(p.distance, 2);
      const copies = Math.max(1, Math.floor(num(p.copies, 2)));
      const stations = Math.max(2, Math.ceil(w.total / 0.5));
      const sList = [];
      for (let k = 0; k <= stations; k += 1) sList.push((w.total * k) / stations);
      w.corners().forEach((s) => sList.push(s));
      sList.sort((a, b) => a - b);
      const frames = sList.map((s) => w.frame(s, 0.6));
      const mk = (off) => frames.map((f) => offsetPt(f, off));
      const out = [];
      for (let k = 1; k <= copies; k += 1) {
        if (p.side !== 'left') out.push(mk(-k * dist));
        if (p.side !== 'right') out.push(mk(k * dist));
      }
      if (p.keep !== false) out.unshift(null); // the source path stays first
      return out;
    },
  };

  const countPts = (list) => list.reduce((n, q) => n + (q ? q.length : 0), 0);

  E.register('linestyle', {
    label: L.linestyle || 'Line style',
    category: 'shape',
    menuGroup: 'Shape',
    defaults: () => ({ ...D }),
    schema: [
      { key: 'style', label: 'Style', type: 'seg', options: ['squiggle', 'sawtooth', 'loop', 'slashes', 'dashed', 'offset', 'roughen'].map((v) => ({ value: v, label: v.charAt(0).toUpperCase() + v.slice(1) })) },
      { key: 'amplitude', label: 'Size', type: 'range', ...R.amplitude, showIf: (p) => ['squiggle', 'sawtooth', 'loop', 'slashes', 'roughen'].includes(p.style) },
      { key: 'period', label: 'Period', type: 'range', ...R.period, showIf: (p) => ['squiggle', 'sawtooth', 'loop', 'slashes', 'roughen'].includes(p.style) },
      { key: 'slant', label: 'Slant', type: 'angle', ...R.slant, showIf: (p) => p.style === 'slashes' },
      { key: 'dash', label: 'Dash', type: 'range', ...R.dash, showIf: (p) => p.style === 'dashed' },
      { key: 'gap', label: 'Gap', type: 'range', ...R.gap, showIf: (p) => p.style === 'dashed' },
      { key: 'fade', label: 'Fade to', type: 'range', ...R.fade, showIf: (p) => p.style === 'dashed' },
      { key: 'copies', label: 'Copies', type: 'range', ...R.copies, showIf: (p) => p.style === 'offset' },
      { key: 'distance', label: 'Distance', type: 'range', ...R.distance, showIf: (p) => p.style === 'offset' },
      { key: 'side', label: 'Side', type: 'seg', options: [{ value: 'both', label: 'Both' }, { value: 'left', label: 'Left' }, { value: 'right', label: 'Right' }], showIf: (p) => p.style === 'offset' },
      { key: 'keep', label: 'Keep original', type: 'checkbox', showIf: (p) => p.style === 'offset' },
    ],
    envelope: { strength: false, falloff: false, seed: true },
    pointwise: false,
    needsResample: true,
    stepHint: () => Infinity,
    apply(paths, p, ctx) {
      const id = ctx.effect && ctx.effect.id;
      if (p.style === 'roughen') {
        notices.delete(id);
        const rough = E.get && E.get('roughen');
        if (!rough) return paths;
        const period = Math.max(0.2, num(p.period, 8));
        return rough.apply(paths, { size: num(p.amplitude, 1.5), sizeUnit: 'mm', detail: Math.min(5, Math.max(0.1, 2 / period)), mode: 'smooth' }, ctx);
      }
      const gen = STYLES[p.style] || STYLES.squiggle;
      const maxPts = Math.max(1000, Math.floor(num(budgetCfg().maxPoints, 600000)));
      const out = [];
      let used = 0;
      let tripped = false;
      for (let i = 0; i < paths.length; i += 1) {
        const path = paths[i];
        if (!Array.isArray(path) || path.length < 2) continue;
        if (tripped) { out.push(path); continue; }
        const w = E.LineWalk.make(path);
        if (w.total < 1e-6) { out.push(path); continue; }
        const meta = E.LineWalk.stripMeta(path.meta);
        const made = gen(w, p, ctx);
        const add = countPts(made);
        if (used + add > maxPts) { tripped = true; out.push(path); continue; }
        used += add;
        made.forEach((pts) => {
          if (pts === null) { out.push(path); return; }
          pts.meta = { ...meta };
          if (p.style === 'dashed' || p.style === 'slashes') pts.meta.strokeCap = 'round';
          out.push(pts);
        });
      }
      if (id) {
        if (tripped) {
          const what = p.style === 'offset' ? 'Lower Copies' : p.style === 'dashed' ? 'Raise Dash or Gap' : 'Raise Period';
          notices.set(id, `Line style stopped at ${maxPts.toLocaleString('en-US')} points. ${what} to make fewer.`);
        } else notices.delete(id);
      }
      return out;
    },
    summary: (p) => {
      const name = String(p.style || 'squiggle');
      return `${name.charAt(0).toUpperCase()}${name.slice(1)}`;
    },
  });
  E.kernels = Object.assign(E.kernels || {}, { linestyle: { fitPeriod, STYLES } });
})();
