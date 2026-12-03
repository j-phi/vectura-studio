/*
 * Vectura Studio - Ribbon effect (registers into Vectura.Effects). Wave 3, effects lane A.
 * Turns every centreline into a variable-width ribbon. The width at distance u (0..1) along the line is
 * Width * profile(u): pointed, brush (thin start, swell, long taper), swollen (blunt ends, fat middle) or a custom
 * five-stop profile. A pen has one fixed width, so the ribbon is drawn with pen lines, not a thick stroke:
 *   outline  the two edges as one closed shape
 *   lines    N parallel passes between the edges (spacing shrinks where the ribbon narrows)
 *   zigzag   one stroke zigzagging between the edges, one turn per Spacing mm
 *   hatch    short cross strokes between the edges every Spacing mm
 * Zigzag and hatch can also draw the outline. A closed source path is treated as open at its first point.
 * Budget: past EFFECTS_CONFIG.ribbon.maxPoints the effect stops, passes the remaining paths through unchanged
 * and records a notice (Vectura.Effects.notice(id)) that names the control to change.
 */
(() => {
  const Vectura = (window.Vectura = window.Vectura || {});
  const E = Vectura.Effects;
  const CFG = Vectura.EFFECTS_CONFIG || {};
  if (!E || !E.register || !E.LineWalk) return;
  const D = (CFG.defaults || {}).ribbon || {};
  const R = (CFG.ranges || {}).ribbon || {};
  const L = CFG.labels || {};
  const budgetCfg = () => CFG.ribbon || {};

  const num = (v, d = 0) => (Number.isFinite(Number(v)) ? Number(v) : d);
  const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
  const smooth = (t) => t * t * (3 - 2 * t);

  const notices = new Map();
  const prevNotice = E.notice;
  E.notice = (id) => notices.get(id) || (typeof prevNotice === 'function' ? prevNotice(id) : '');

  const CUSTOM_KEYS = ['c1', 'c2', 'c3', 'c4', 'c5'];

  // Relative width (0..1) at u in [0, 1] for these params (pure, exported for tests).
  const profileAt = (p, u0) => {
    const u = clamp01(p.reverse ? 1 - u0 : u0);
    switch (p.profile) {
      case 'brush':
        return u < 0.3
          ? 0.2 + 0.8 * Math.sin((Math.PI / 2) * (u / 0.3))
          : Math.pow(Math.cos((Math.PI / 2) * ((u - 0.3) / 0.7)), 1.2);
      case 'swollen':
        return 0.3 + 0.7 * Math.sin(Math.PI * u);
      case 'custom': {
        const v = CUSTOM_KEYS.map((k) => clamp01(num(p[k], D[k] != null ? D[k] : 50) / 100));
        const f = u * (v.length - 1);
        const i = Math.min(v.length - 2, Math.floor(f));
        return v[i] + (v[i + 1] - v[i]) * smooth(f - i);
      }
      default:
        return Math.pow(Math.sin(Math.PI * u), 0.75);
    }
  };

  const pt = (f, off) => ({ x: f.x + f.nx * off, y: f.y + f.ny * off });

  E.register('ribbon', {
    label: L.ribbon || 'Ribbon',
    category: 'shape',
    menuGroup: 'Shape',
    defaults: () => ({ ...D }),
    schema: [
      { key: 'profile', label: 'Profile', type: 'seg', options: ['pointed', 'brush', 'swollen', 'custom'].map((v) => ({ value: v, label: v.charAt(0).toUpperCase() + v.slice(1) })) },
      { key: 'width', label: 'Width', type: 'range', ...R.width },
      { key: 'reverse', label: 'Reverse direction', type: 'checkbox', showIf: (p) => p.profile !== 'pointed' },
      ...CUSTOM_KEYS.map((k, i) => ({ key: k, label: `Stop ${i + 1}`, type: 'range', ...R.stop, showIf: (p) => p.profile === 'custom' })),
      { key: 'fill', label: 'Fill', type: 'seg', options: [{ value: 'outline', label: 'Outline' }, { value: 'lines', label: 'Lines' }, { value: 'zigzag', label: 'Zigzag' }, { value: 'hatch', label: 'Hatch' }] },
      { key: 'passes', label: 'Passes', type: 'range', ...R.passes, showIf: (p) => p.fill === 'lines' },
      { key: 'spacing', label: 'Spacing', type: 'range', ...R.spacing, showIf: (p) => p.fill === 'zigzag' || p.fill === 'hatch' },
      { key: 'outline', label: 'Draw outline', type: 'checkbox', showIf: (p) => p.fill === 'zigzag' || p.fill === 'hatch' },
    ],
    envelope: { strength: false, falloff: false, seed: false },
    pointwise: false,
    needsResample: true,
    stepHint: () => Infinity,
    apply(paths, p, ctx) {
      const id = ctx.effect && ctx.effect.id;
      const maxPts = Math.max(1000, Math.floor(num(budgetCfg().maxPoints, 600000)));
      const width = Math.max(0, num(p.width, 4));
      const passes = Math.max(2, Math.floor(num(p.passes, 5)));
      const spacing = Math.max(0.1, num(p.spacing, 1));
      const out = [];
      let used = 0;
      let tripped = false;
      for (let i = 0; i < paths.length; i += 1) {
        const path = paths[i];
        if (!Array.isArray(path) || path.length < 2) continue;
        if (tripped) { out.push(path); continue; }
        const w = E.LineWalk.make(path);
        const total = w.total;
        if (total < 1e-6 || width < 1e-6) { out.push(path); continue; }
        // Stations: uniform, plus the source corners so a sharp turn is not cut.
        const count = Math.min(1200, Math.max(24, Math.ceil(total / 0.5)));
        const sList = [];
        for (let k = 0; k <= count; k += 1) sList.push((total * k) / count);
        w.corners().forEach((s) => sList.push(s));
        sList.sort((a, b) => a - b);
        const win = Math.max(0.4, total / count);
        const frames = sList.map((s) => ({ ...w.frame(s, win), s }));
        const half = frames.map((f) => (width * profileAt(p, f.s / total)) / 2);
        const wAt = (s) => (width * profileAt(p, s / total)) / 2;

        const meta = E.LineWalk.stripMeta(path.meta);
        const made = [];
        const edges = () => {
          const left = frames.map((f, k) => pt(f, half[k]));
          const right = frames.map((f, k) => pt(f, -half[k]));
          const ring = left.concat(right.reverse());
          ring.push({ x: ring[0].x, y: ring[0].y });
          return ring;
        };
        if (p.fill === 'outline') made.push(edges());
        else if (p.fill === 'lines') {
          for (let j = 0; j < passes; j += 1) {
            const t = -1 + (2 * j) / (passes - 1);
            made.push(frames.map((f, k) => pt(f, t * half[k])));
          }
        } else {
          const steps = Math.max(1, Math.round(total / spacing));
          if (p.fill === 'zigzag') {
            const zig = [];
            for (let k = 0; k <= steps; k += 1) {
              const s = (total * k) / steps;
              const f = w.frame(s, win);
              const q = pt(f, (k % 2 ? -1 : 1) * wAt(s));
              q.c = 1;
              zig.push(q);
            }
            made.push(zig);
          } else {
            for (let k = 0; k <= steps; k += 1) {
              const s = (total * k) / steps;
              const h = wAt(s);
              if (h < 0.03) continue;
              const f = w.frame(s, win);
              made.push([{ ...pt(f, h), c: 1 }, { ...pt(f, -h), c: 1 }]);
            }
          }
          if (p.outline) made.push(edges());
        }
        const add = made.reduce((n, q) => n + q.length, 0);
        if (used + add > maxPts) { tripped = true; out.push(path); continue; }
        used += add;
        made.forEach((pts) => {
          pts.meta = { ...meta };
          out.push(pts);
        });
      }
      if (id) {
        if (tripped) {
          const what = p.fill === 'lines' ? 'Lower Passes' : (p.fill === 'zigzag' || p.fill === 'hatch') ? 'Raise Spacing' : 'Lower Width or shorten the art';
          notices.set(id, `Ribbon stopped at ${maxPts.toLocaleString('en-US')} points. ${what} to make fewer.`);
        } else notices.delete(id);
      }
      return out;
    },
    summary: (p) => `${String(p.profile || 'pointed').replace(/^./, (c) => c.toUpperCase())} · ${E.fmt(p.width)} mm · ${p.fill || 'lines'}`,
  });
  E.kernels = Object.assign(E.kernels || {}, { ribbon: { profileAt } });
})();
