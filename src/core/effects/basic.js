/*
 * Vectura Studio - Basic effect kernels: Ripple, Jitter, Twist, Taper, Clip.
 * Registers into Vectura.Effects. Kernels are pure and deterministic.
 */
(() => {
  const Vectura = (window.Vectura = window.Vectura || {});
  const E = Vectura.Effects;
  const CFG = Vectura.EFFECTS_CONFIG || {};
  if (!E || !E.register) return;

  const D = CFG.defaults || {};
  const R = CFG.ranges || {};
  const L = CFG.labels || {};
  const TAU = Math.PI * 2;
  const DEG = Math.PI / 180;
  const fmt = (n) => E.fmt(n);

  const mapPaths = (paths, fn) =>
    paths.map((path) => {
      const out = path.map((pt) => { const q = fn(pt); if (pt.c) q.c = 1; return q; });
      if (path.meta) out.meta = path.meta;
      return out;
    });

  // Soft clamp of a displacement magnitude at `limit` (Limit extremes).
  const soft = (d, limit) => (limit > 0 ? limit * Math.tanh(d / limit) : d);


  // ---- canvas guides (def.guides) ----------------------------------------------
  // Descriptors in ctx.space coordinates, drawn and dragged by src/render/effect-overlays.js:
  //   { kind:'ring', c, r, label?, labelAngle?, solid?, handles? }   { kind:'point', p, label? }
  //   { kind:'line', a, b, label?, labelAt?, faint? }   { kind:'poly', pts, closed, faint?, solid?, label? }
  //   { kind:'none', handles }   handle: { id, at, cursor, apply(ptLocal, ctx, effect) -> { params } }
  const gnum = (v, d = 0) => (Number.isFinite(Number(v)) ? Number(v) : d);
  const gclamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
  const gdist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
  const gpolar = (c, r, deg) => ({ x: c.x + r * Math.cos(deg * DEG), y: c.y + r * Math.sin(deg * DEG) });
  const gfmt = (n) => `${Math.round(Number(n) * 10) / 10}`;
  const gbox = (ctx) => {
    const b = ctx.bbox || {};
    const w = gnum(b.w, gnum(b.maxX, 1) - gnum(b.minX, 0)) || 1;
    const h = gnum(b.h, gnum(b.maxY, 1) - gnum(b.minY, 0)) || 1;
    const minX = gnum(b.minX, 0);
    const minY = gnum(b.minY, 0);
    return { minX, minY, maxX: minX + w, maxY: minY + h, w, h, cx: minX + w / 2, cy: minY + h / 2 };
  };
  const ganchor = (ctx) => ctx.anchor || { x: gbox(ctx).cx, y: gbox(ctx).cy };
  const gR = (ctx) => (gnum(ctx.R) > 1e-6 ? gnum(ctx.R) : 1);

  const range = (key, label, r, extra = {}) => ({ key, label, type: 'range', ...r, ...extra });

  // ------------------------------------------------------------------ ripple
  E.register('ripple', {
    label: L.ripple || 'Ripple',
    category: 'distort',
    menuGroup: 'Distort',
    defaults: () => ({ ...D.ripple }),
    schema: [
      range('amplitude', 'Amplitude', R.ripple.amplitude, { infoKey: 'fxRippleAmplitude' }),
      range('wavelength', 'Wavelength', R.ripple.wavelength, { infoKey: 'fxRippleWavelength' }),
      { key: 'phase', label: 'Phase', type: 'angle', ...R.ripple.phase },
      {
        key: 'direction', label: 'Direction', type: 'seg',
        options: [
          { value: 'radial', label: 'Radial' },
          { value: 'x', label: 'Horizontal' },
          { value: 'y', label: 'Vertical' },
        ],
      },
      { key: 'limitExtremes', label: 'Limit extremes', type: 'checkbox' },
    ],
    envelope: { strength: true, falloff: true, seed: false },
    pointwise: true,
    needsResample: true,
    // Sample the sine at wavelength / N; an axis-aligned ripple only bends along its axis.
    stepHint: (p, ctx) => {
      if ((Number(p.amplitude) || 0) < 1e-6) return Infinity;
      const a = CFG.adaptive || {};
      // Displaced paths leave as bezier anchors, which follow a sine from fewer samples than a polyline needs.
      const spw = CFG.smoothDisplaced === false ? a.rippleSamplesPerWavelength || 8 : a.rippleFitSamplesPerWavelength || 6;
      return Math.max(0.01, Number(p.wavelength) || 1) / spw;
    },
    resampleAxis: (p) => (p.direction === 'x' ? 'x' : p.direction === 'y' ? 'y' : null),
    apply(paths, p, ctx) {
      const a = ctx.anchor || { x: 0, y: 0 };
      const A = Number(p.amplitude) || 0;
      const wl = Math.max(0.01, Number(p.wavelength) || 1);
      const ph = (Number(p.phase) || 0) * DEG;
      // Limit extremes: cap the amplitude below the fold limit (2*pi*A/wl < 1) so the sine can never
      // reverse the line's order along the displaced axis, then round off the peaks.
      const foldMax = (CFG.rippleFoldSafe || 0.9) * wl / TAU;
      const Ae = p.limitExtremes ? Math.min(A, foldMax) : A;
      const limit = p.limitExtremes ? Ae : 0;
      return mapPaths(paths, (pt) => {
        const dx = pt.x - a.x;
        const dy = pt.y - a.y;
        if (p.direction === 'x') return { x: pt.x + soft(Ae * Math.sin((TAU * dx) / wl + ph), limit), y: pt.y };
        if (p.direction === 'y') return { x: pt.x, y: pt.y + soft(Ae * Math.sin((TAU * dy) / wl + ph), limit) };
        const r = Math.hypot(dx, dy);
        if (r < 1e-6) return { x: pt.x, y: pt.y };
        const k = soft(Ae * Math.sin((TAU * r) / wl + ph), limit);
        return { x: pt.x + (k * dx) / r, y: pt.y + (k * dy) / r };
      });
    },
    guides(p, ctx) {
      const a = ganchor(ctx);
      const b = gbox(ctx);
      const wl = Math.max(0.5, gnum(p.wavelength, 9));
      const label = `λ ${gfmt(wl)} mm`;
      if (p.direction === 'x') {
        const x = a.x + wl;
        return [{
          kind: 'line', a: { x, y: b.minY - b.h * 0.04 }, b: { x, y: b.maxY + b.h * 0.04 }, label,
          handles: [{ id: 'wavelength', at: { x, y: b.cy }, cursor: 'ew-resize', apply: (pt) => ({ params: { wavelength: pt.x - a.x } }) }],
        }, { kind: 'point', p: a }];
      }
      if (p.direction === 'y') {
        const y = a.y + wl;
        return [{
          kind: 'line', a: { x: b.minX - b.w * 0.04, y }, b: { x: b.maxX + b.w * 0.04, y }, label,
          handles: [{ id: 'wavelength', at: { x: b.cx, y }, cursor: 'ns-resize', apply: (pt) => ({ params: { wavelength: pt.y - a.y } }) }],
        }, { kind: 'point', p: a }];
      }
      return [{
        kind: 'ring', c: a, r: wl, label, labelAngle: -45,
        handles: [{ id: 'wavelength', at: gpolar(a, wl, -45), cursor: 'nesw-resize', apply: (pt) => ({ params: { wavelength: gdist(pt, a) } }) }],
      }, { kind: 'point', p: a }];
    },
    summary: (p) => `${fmt(p.amplitude)} mm · λ ${fmt(p.wavelength)}`,
  });

  // ------------------------------------------------------------------ jitter
  // Hash of the quantized position + seed, so coincident points (a closed
  // path's first and last vertex) move identically and closure survives.
  const hash01 = (x, y, seed, salt) => {
    const qx = Math.round(x * 1000);
    const qy = Math.round(y * 1000);
    let h = (Math.imul(qx, 374761393) ^ Math.imul(qy, 668265263) ^ Math.imul((seed | 0) + 1, 2246822519) ^ Math.imul(salt + 1, 3266489917)) | 0;
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    h ^= h >>> 16;
    return (h >>> 0) / 4294967296;
  };

  E.register('jitter', {
    label: L.jitter || 'Jitter',
    category: 'distort',
    menuGroup: 'Distort',
    defaults: () => ({ ...D.jitter }),
    schema: [
      range('amount', 'Amount', R.jitter.amount),
      { key: 'limitExtremes', label: 'Limit extremes', type: 'checkbox' },
    ],
    envelope: { strength: true, falloff: true, seed: true },
    pointwise: true,
    needsResample: true,
    rough: true, // random by design: no simplify, no bezier smoothing
    stepHint: (p) => ((Number(p.amount) || 0) < 1e-6 ? Infinity : CFG.resampleMm || 0.5),
    apply(paths, p, ctx) {
      const amt = Number(p.amount) || 0;
      const seed = ctx.seed || 0;
      return mapPaths(paths, (pt) => {
        const ang = hash01(pt.x, pt.y, seed, 0) * TAU;
        let rad = hash01(pt.x, pt.y, seed, 1) * amt;
        if (p.limitExtremes) rad = soft(rad, amt);
        return { x: pt.x + Math.cos(ang) * rad, y: pt.y + Math.sin(ang) * rad };
      });
    },
    summary: (p) => `${fmt(p.amount)} mm`,
  });

  // ------------------------------------------------------------------- twist
  E.register('twist', {
    label: L.twist || 'Twist',
    category: 'distort',
    menuGroup: 'Distort',
    defaults: () => ({ ...D.twist }),
    schema: [{ key: 'angle', label: 'Angle', type: 'angle', ...R.twist.angle }],
    envelope: { strength: true, falloff: true, seed: false },
    pointwise: true,
    needsResample: true,
    // A straight chord under a twist sags by ~ angle^2 * L^2 / (8 R); split before it shows.
    stepHint: (p, ctx) => {
      const ang = Math.abs(Number(p.angle) || 0) * DEG;
      if (ang < 1e-6) return Infinity;
      const Rmax = ctx && ctx.R > 1e-6 ? ctx.R : 1;
      return Math.sqrt(8 * Rmax * ((CFG.adaptive || {}).twistSagMm || 0.05)) / ang;
    },
    apply(paths, p, ctx) {
      const a = ctx.anchor || { x: 0, y: 0 };
      const Rmax = ctx.R > 1e-6 ? ctx.R : 1;
      const ang = (Number(p.angle) || 0) * DEG;
      return mapPaths(paths, (pt) => {
        const dx = pt.x - a.x;
        const dy = pt.y - a.y;
        const r = Math.hypot(dx, dy);
        const t = ang * (r / Rmax);
        const c = Math.cos(t);
        const s = Math.sin(t);
        return { x: a.x + dx * c - dy * s, y: a.y + dx * s + dy * c };
      });
    },
    // Twist has no center parameter: it always turns about the layer's own center (a group's
    // content center), so the center mark is a label, not a handle. Only the angle is draggable.
    guides(p, ctx) {
      const a = ganchor(ctx);
      const R = gR(ctx);
      const angle = gnum(p.angle, 0);
      const top = -90;
      const at = gpolar(a, R, top + angle);
      return [
        { kind: 'ring', c: a, r: R },
        { kind: 'line', a, b: gpolar(a, R, top), faint: true },
        { kind: 'line', a, b: at, label: `${gfmt(angle)}°`, labelAt: 0.62 },
        { kind: 'point', p: a, label: 'center' },
        {
          kind: 'none',
          handles: [{
            id: 'angle', at, cursor: 'grab',
            apply: (pt) => {
              let d = (Math.atan2(pt.y - a.y, pt.x - a.x) / DEG) - top;
              d = ((d + 540) % 360) - 180;
              return { params: { angle: d } };
            },
          }],
        },
      ];
    },
    summary: (p) => `${fmt(p.angle)}°`,
  });

  // ------------------------------------------------------------------- taper
  E.register('taper', {
    label: L.taper || 'Taper',
    category: 'shape',
    menuGroup: 'Shape',
    defaults: () => ({ ...D.taper }),
    schema: [
      range('amount', 'Amount', R.taper.amount),
      {
        key: 'axis', label: 'Axis', type: 'seg',
        options: [{ value: 'vertical', label: 'Vertical' }, { value: 'horizontal', label: 'Horizontal' }],
      },
    ],
    envelope: { strength: true, falloff: true, seed: false },
    pointwise: true,
    needsResample: false,
    apply(paths, p, ctx) {
      const b = ctx.bbox || { minX: 0, minY: 0, cx: 0, cy: 0, w: 1, h: 1 };
      const amt = (Number(p.amount) || 0) / 100;
      const h = b.h > 1e-6 ? b.h : 1;
      const w = b.w > 1e-6 ? b.w : 1;
      return mapPaths(paths, (pt) => {
        if (p.axis === 'horizontal') {
          const k = 1 - amt * ((pt.x - b.minX) / w);
          return { x: pt.x, y: b.cy + (pt.y - b.cy) * k };
        }
        const k = 1 - amt * ((pt.y - b.minY) / h);
        return { x: b.cx + (pt.x - b.cx) * k, y: pt.y };
      });
    },
    guides(p, ctx) {
      const b = gbox(ctx);
      const amt = gclamp(gnum(p.amount, 40) / 100, 0, 1);
      const label = `${gfmt(amt * 100)}%`;
      const frame = { kind: 'poly', pts: [{ x: b.minX, y: b.minY }, { x: b.maxX, y: b.minY }, { x: b.maxX, y: b.maxY }, { x: b.minX, y: b.maxY }], closed: true, faint: true };
      if (p.axis === 'horizontal') {
        const hy = (b.h / 2) * (1 - amt);
        const pts = [
          { x: b.minX, y: b.cy - b.h / 2 }, { x: b.maxX, y: b.cy - hy },
          { x: b.maxX, y: b.cy + hy }, { x: b.minX, y: b.cy + b.h / 2 },
        ];
        return [frame, { kind: 'poly', pts, closed: true, label }, {
          kind: 'none',
          handles: [{
            id: 'amount', at: { x: b.maxX, y: b.cy + hy }, cursor: 'ns-resize',
            apply: (pt) => ({ params: { amount: (1 - (pt.y - b.cy) / (b.h / 2)) * 100 } }),
          }],
        }];
      }
      const hx = (b.w / 2) * (1 - amt);
      const pts = [
        { x: b.minX, y: b.minY }, { x: b.maxX, y: b.minY },
        { x: b.cx + hx, y: b.maxY }, { x: b.cx - hx, y: b.maxY },
      ];
      return [frame, { kind: 'poly', pts, closed: true, label }, {
        kind: 'none',
        handles: [{
          id: 'amount', at: { x: b.cx + hx, y: b.maxY }, cursor: 'ew-resize',
          apply: (pt) => ({ params: { amount: (1 - (pt.x - b.cx) / (b.w / 2)) * 100 } }),
        }],
      }];
    },
    summary: (p) => `${fmt(p.amount)}% · ${p.axis === 'horizontal' ? 'horizontal' : 'vertical'}`,
  });

  // -------------------------------------------------------------------- clip
  // Split each polyline at the circle and keep the pieces inside it.
  const clipPathToCircle = (path, cx, cy, r) => {
    const r2 = r * r;
    const inside = (pt) => (pt.x - cx) ** 2 + (pt.y - cy) ** 2 <= r2;
    const pieces = [];
    let cur = null;
    const crossings = (a, b) => {
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const fx = a.x - cx;
      const fy = a.y - cy;
      const A = dx * dx + dy * dy;
      if (A < 1e-18) return [];
      const B = 2 * (fx * dx + fy * dy);
      const C = fx * fx + fy * fy - r2;
      const disc = B * B - 4 * A * C;
      if (disc < 0) return [];
      const sq = Math.sqrt(disc);
      return [(-B - sq) / (2 * A), (-B + sq) / (2 * A)].filter((t) => t > 0 && t < 1).sort((x, y) => x - y);
    };
    const at = (a, b, t) => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
    if (inside(path[0])) cur = [{ x: path[0].x, y: path[0].y }];
    for (let i = 1; i < path.length; i += 1) {
      const a = path[i - 1];
      const b = path[i];
      const ts = crossings(a, b);
      let state = inside(a);
      ts.forEach((t) => {
        const pt = at(a, b, t);
        if (state) {
          if (cur) { cur.push(pt); if (cur.length >= 2) pieces.push(cur); }
          cur = null;
        } else {
          cur = [pt];
        }
        state = !state;
      });
      if (inside(b)) {
        if (!cur) cur = [];
        cur.push({ x: b.x, y: b.y });
      } else if (cur) {
        if (cur.length >= 2) pieces.push(cur);
        cur = null;
      }
    }
    if (cur && cur.length >= 2) pieces.push(cur);
    // A closed path cut by the circle yields a piece ending at the seam and one
    // starting there: join them so the seam is not a pen lift.
    const f = path[0];
    const l = path[path.length - 1];
    const closed = Math.hypot(f.x - l.x, f.y - l.y) < 1e-9;
    if (closed && pieces.length > 1) {
      const first = pieces[0];
      const last = pieces[pieces.length - 1];
      const pf = first[0];
      const pl = last[last.length - 1];
      if (Math.hypot(pf.x - pl.x, pf.y - pl.y) < 1e-9) {
        pieces.splice(0, 1);
        last.push(...first.slice(1));
      }
    }
    return pieces;
  };

  E.register('clip', {
    label: L.clip || 'Clip · Circle',
    category: 'clip',
    menuGroup: 'Clip',
    defaults: () => ({ ...D.clip }),
    schema: [
      range('radius', 'Radius', R.clip.radius),
      {
        key: 'center', label: 'Center', type: 'seg',
        options: [{ value: 'anchor', label: 'Layer' }, { value: 'page', label: 'Page' }],
      },
    ],
    envelope: { strength: false, falloff: false, seed: false },
    pointwise: false,
    needsResample: false,
    apply(paths, p, ctx) {
      const c = p.center === 'page' ? ctx.pageAnchor || ctx.anchor : ctx.anchor;
      const cx = (c && c.x) || 0;
      const cy = (c && c.y) || 0;
      const radius = Math.max(0, ((ctx.R > 1e-6 ? ctx.R : 1) * (Number(p.radius) || 0)) / 100);
      const out = [];
      paths.forEach((path) => {
        if (!Array.isArray(path) || path.length < 2) return;
        clipPathToCircle(path, cx, cy, radius).forEach((piece) => {
          if (path.meta) piece.meta = path.meta;
          out.push(piece);
        });
      });
      return out;
    },
    guides(p, ctx) {
      const c = p.center === 'page' ? (ctx.pageAnchor || ganchor(ctx)) : ganchor(ctx);
      const R = gR(ctx);
      const pct = gnum(p.radius, 73);
      const r = (R * pct) / 100;
      return [{
        kind: 'ring', c, r, label: `${gfmt(pct)}%`, labelAngle: -45, solid: true,
        handles: [{ id: 'radius', at: gpolar(c, r, 0), cursor: 'ew-resize', apply: (pt) => ({ params: { radius: (gdist(pt, c) / R) * 100 } }) }],
      }, { kind: 'point', p: c }];
    },
    summary: (p) => `${fmt(p.radius)}% of R`,
  });
})();
