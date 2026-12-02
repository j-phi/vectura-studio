/*
 * Vectura Studio - Warp effect (registers into Vectura.Effects).
 * Bends the art's box like a flexible sheet. A style preset (arc, bulge, flag, wave) sets the bend profile along the
 * four edges; Bend scales it (negative bends the other way); Horizontal and Vertical distortion add a perspective
 * squeeze on top. Everything is computed from the art's own bounding box (layer or group), so it scales with the art.
 * Long segments are resampled first so the nonlinear map stays smooth.
 *
 *   u, v = position across the box, 0..1 (v grows downward)
 *   arc:   y moves by -bend * h/2 * sin(pi u)
 *   bulge: x moves by bend * w/4 * sin(pi v) * (2u-1), y by bend * h/4 * sin(pi u) * (2v-1)
 *   flag:  y moves by bend * h/2 * sin(2 pi u) * u   (left edge pinned)
 *   wave:  y moves by bend * h/2 * sin(2 pi u), x by bend * w/10 * sin(2 pi v)
 */
(() => {
  const Vectura = (window.Vectura = window.Vectura || {});
  const E = Vectura.Effects;
  const CFG = Vectura.EFFECTS_CONFIG || {};
  if (!E || !E.register) return;
  const D = (CFG.defaults || {}).warp || {};
  const R = (CFG.ranges || {}).warp || {};
  const L = CFG.labels || {};

  const num = (v, d = 0) => (Number.isFinite(Number(v)) ? Number(v) : d);
  // Position across the box, 0..1 inside. Outside it the value continues past the edge with the same slope but
  // saturates (t/(1+|t|)), so art beyond the box bends smoothly instead of kinking where a hard clamp starts.
  const soft01 = (v) => (v < 0 ? v / (1 - v) : v > 1 ? 1 + (v - 1) / v : v);
  const boxOf = (ctx) => {
    const b = (ctx && ctx.bbox) || {};
    const minX = num(b.minX, 0);
    const minY = num(b.minY, 0);
    const w = Math.max(1e-6, num(b.w, num(b.maxX, 1) - minX));
    const h = Math.max(1e-6, num(b.h, num(b.maxY, 1) - minY));
    return { minX, minY, w, h };
  };

  // Map one point. Pure; `box` from boxOf.
  const warpPoint = (p, box, x, y) => {
    const s = num(p.bend) / 100;
    const hd = num(p.hDistort) / 100;
    const vd = num(p.vDistort) / 100;
    const u = (x - box.minX) / box.w;
    const v = (y - box.minY) / box.h;
    const uc = soft01(u);
    const vc = soft01(v);
    let dx = 0;
    let dy = 0;
    switch (p.style) {
      case 'bulge':
        dx = s * box.w * 0.25 * Math.sin(Math.PI * vc) * (2 * uc - 1);
        dy = s * box.h * 0.25 * Math.sin(Math.PI * uc) * (2 * vc - 1);
        break;
      case 'flag':
        dy = s * box.h * 0.5 * Math.sin(2 * Math.PI * uc) * uc;
        break;
      case 'wave':
        dy = s * box.h * 0.5 * Math.sin(2 * Math.PI * uc);
        dx = s * box.w * 0.1 * Math.sin(2 * Math.PI * vc);
        break;
      case 'arc':
      default:
        dy = -s * box.h * 0.5 * Math.sin(Math.PI * uc);
    }
    let X = x + dx;
    let Y = y + dy;
    if (hd) X = box.minX + box.w / 2 + (X - (box.minX + box.w / 2)) * (1 + 0.5 * hd * (2 * vc - 1));
    if (vd) Y = box.minY + box.h / 2 + (Y - (box.minY + box.h / 2)) * (1 + 0.5 * vd * (2 * uc - 1));
    return { x: X, y: Y };
  };

  E.register('warp', {
    label: L.warp || 'Warp',
    category: 'distort',
    menuGroup: 'Distort',
    defaults: () => ({ ...D }),
    schema: [
      { key: 'style', label: 'Style', type: 'seg', options: [{ value: 'arc', label: 'Arc' }, { value: 'bulge', label: 'Bulge' }, { value: 'flag', label: 'Flag' }, { value: 'wave', label: 'Wave' }] },
      { key: 'bend', label: 'Bend', type: 'range', ...R.bend },
      { key: 'hDistort', label: 'Horizontal', type: 'range', ...R.hDistort },
      { key: 'vDistort', label: 'Vertical', type: 'range', ...R.vDistort },
    ],
    envelope: { strength: true, falloff: true, seed: false },
    pointwise: true,
    needsResample: true,
    // A chord under a bend of amplitude A and wavenumber k sags A k^2 step^2 / 8: split before it shows. Both axes
    // bend: y moves along the width (arc, flag, wave, bulge) and x moves along the height (wave, bulge), so the step
    // is the finer of the two, each from its own amplitude and wavenumber (a wide, short box still needs fine steps
    // to follow a vertical line).
    stepHint: (p, ctx) => {
      const box = boxOf(ctx);
      const s = Math.abs(num(p.bend)) / 100;
      const dist = Math.max(Math.abs(num(p.hDistort)), Math.abs(num(p.vDistort))) / 100;
      if (s < 1e-6 && dist < 1e-6) return Infinity;
      const sag = ((CFG.adaptive || {}).twistSagMm || 0.05);
      const turns = (p.style === 'wave' || p.style === 'flag') ? 2 : 1;
      const style = p.style || 'arc';
      const ampY = s * box.h * (style === 'bulge' ? 0.25 : 0.5); // y displacement, varies along x
      const ampX = style === 'bulge' ? s * box.w * 0.25 : style === 'wave' ? s * box.w * 0.1 : 0; // x displacement, varies along y
      const stepFor = (amp, len) => {
        if (amp < 1e-9) return Infinity;
        const k = (turns * Math.PI) / Math.max(1, len);
        return Math.sqrt((8 * sag) / (amp * k * k));
      };
      const bend = Math.min(stepFor(ampY, box.w), stepFor(ampX, box.h));
      // Perspective bends a straight diagonal only slightly: about 40 samples across the art's shorter side is plenty.
      return Math.min(bend, Math.min(box.w, box.h) / 40);
    },
    apply(paths, p, ctx) {
      const box = boxOf(ctx);
      return paths.map((path) => {
        const out = path.map((pt) => {
          const q = warpPoint(p, box, pt.x, pt.y);
          if (pt.c) q.c = 1;
          return q;
        });
        if (path.meta) out.meta = path.meta;
        return out;
      });
    },
    // The warped outline of the art's box.
    guides(p, ctx) {
      const box = boxOf(ctx);
      const n = 24;
      const edge = (fn) => {
        const pts = [];
        for (let i = 0; i <= n; i += 1) { const [x, y] = fn(i / n); pts.push(warpPoint(p, box, x, y)); }
        return pts;
      };
      const top = edge((t) => [box.minX + box.w * t, box.minY]);
      const right = edge((t) => [box.minX + box.w, box.minY + box.h * t]);
      const bottom = edge((t) => [box.minX + box.w * (1 - t), box.minY + box.h]);
      const left = edge((t) => [box.minX, box.minY + box.h * (1 - t)]);
      return [{ kind: 'poly', pts: top.concat(right, bottom, left), closed: true, faint: true }];
    },
    summary: (p) => `${String(p.style || 'arc').replace(/^./, (c) => c.toUpperCase())} · ${E.fmt(p.bend)}%`,
  });
  E.kernels = Object.assign(E.kernels || {}, { warp: { warpPoint, boxOf } });
})();
