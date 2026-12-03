/*
 * Vectura Studio - Effect canvas overlays (Vectura.EffectOverlays), layer-effects 2D.
 *
 * Editor-only guides and draggable handles for the focused effect (the active
 * owner's selected effect): Ripple wavelength ring, Twist center + angle ring,
 * Taper outline, Clip circle, and the envelope falloffs (radial rings, edge /
 * vertical lines, center band). Nothing here is ever written into layer paths or
 * the SVG export: it only paints on the live canvas context.
 *
 * Coordinates. Every guide is described in the owner's effect space
 * (engine.getEffectFrame(ownerId).ctx.space: layer-local for a layer, document
 * for a group) and mapped to the document with frame.toDoc. Pointer input maps
 * back with frame.toLocal, so rotated / scaled layers, pan, zoom and DPR all work:
 * hit testing runs in screen pixels (docPt * renderer.scale), never in mm.
 *
 * Edits. A drag calls ui.effects.editParams (params, mirror axes) or ui.effects.editEnvelope
 * (falloffs): one undo entry per gesture, preview regen while moving, a full regen on release.
 *
 * The same module owns the document-wide "Effects hidden · Show" canvas chip.
 */
(() => {
  const Vectura = (window.Vectura = window.Vectura || {});

  const DEG = Math.PI / 180;
  const TAU = Math.PI * 2;
  const RING_SEGMENTS = 96;

  const state = { hoverId: null, drag: null };

  // ------------------------------------------------------------------ helpers
  const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
  const num = (v, d = 0) => (Number.isFinite(Number(v)) ? Number(v) : d);
  const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
  const polar = (c, r, deg) => ({ x: c.x + r * Math.cos(deg * DEG), y: c.y + r * Math.sin(deg * DEG) });
  const fmt = (n) => `${Math.round(Number(n) * 10) / 10}`;

  const appOf = (renderer) => (renderer && renderer.app) || window.app || null;
  const cmdsOf = (renderer) => {
    const ui = appOf(renderer) && appOf(renderer).ui;
    return ui && ui.effects ? ui.effects : null;
  };
  const registry = () => Vectura.Effects || null;

  const stepFor = (type, key) => {
    const def = registry() && registry().get(type);
    const c = def && Array.isArray(def.schema) ? def.schema.find((s) => s && s.key === key) : null;
    return c && Number(c.step) > 0 ? Number(c.step) : 0;
  };
  const snap = (v, step) => (step > 0 ? Math.round(v / step) * step : v);

  const tolerancePx = (pointerType) => {
    const px = typeof Vectura.hitTolerance === 'function' ? Vectura.hitTolerance('anchor', pointerType) : 0;
    return Math.max(px || 0, pointerType === 'touch' ? 22 : 9);
  };
  const drawSizePx = (pointerType) => (pointerType === 'touch' ? 16 : 11);

  const fxActive = (owner) => !!owner && owner.effectsEnabled !== false
    && Array.isArray(owner.effects) && owner.effects.some((e) => e && e.enabled !== false);

  // ------------------------------------------------------------------ target
  // The owner / effect the canvas edits: the active layer's selected effect.
  const resolveTarget = (renderer) => {
    const engine = renderer && renderer.engine;
    const cmds = cmdsOf(renderer);
    if (!engine || !cmds || !cmds.state || !cmds.state.selected) return null;
    if (engine.effectsHidden) return null;
    const ownerId = engine.activeLayerId;
    if (!ownerId) return null;
    const sel = renderer.selectedLayerIds;
    if (sel && sel.size && !sel.has(ownerId)) return null;
    const owner = engine.layers.find((l) => l.id === ownerId);
    if (!owner || owner.visible === false || owner.effectsEnabled === false) return null;
    if (typeof engine.getEffectFrame !== 'function') return null;
    const effectId = cmds.state.selected.get(ownerId);
    const effect = effectId && Array.isArray(owner.effects) ? owner.effects.find((e) => e.id === effectId) : null;
    if (!effect || effect.enabled === false) return null;
    // A group effect that moves geometry makes a layer-local guide lie about where
    // the points end up (spec rule: the mockup hides the ripple ring then too).
    const ancestors = typeof engine.getLayerAncestors === 'function' ? engine.getLayerAncestors(owner) : [];
    if (ancestors.some((a) => a.isGroup && fxActive(a))) return null;
    const frame = engine.getEffectFrame(owner);
    if (!frame || !frame.ctx || !frame.toDoc || !frame.toLocal) return null;
    // The canvas clips every overlay to the margin-inset drawing area, so handles must stay inside it.
    const bnds = typeof engine.getBounds === 'function' ? engine.getBounds() : null;
    const ctx = Object.assign({}, frame.ctx, { px: 1 / (renderer.scale || 1), margin: bnds && Number.isFinite(bnds.m) ? bnds.m : 0 });
    return { owner, effect, frame, ctx, cmds };
  };

  // ------------------------------------------------------------------ guide builders
  // Descriptor shapes (effect space):
  //   { kind:'ring', c, r, label? }            circle (an ellipse once mapped through a scaled layer)
  //   { kind:'point', p }                      center mark
  //   { kind:'line', a, b, label? }
  //   { kind:'poly', pts, closed, fill? }
  //   handles: [{ id, at, cursor, apply(ptLocal, ctx, effect) -> { params } | { falloff:{ id, set } } }]
  const bboxOf = (ctx) => {
    const b = ctx.bbox || {};
    const w = num(b.w, num(b.maxX, 1) - num(b.minX, 0)) || 1;
    const h = num(b.h, num(b.maxY, 1) - num(b.minY, 0)) || 1;
    const minX = num(b.minX, 0);
    const minY = num(b.minY, 0);
    return { minX, minY, maxX: minX + w, maxY: minY + h, w, h, cx: minX + w / 2, cy: minY + h / 2 };
  };
  const anchorOf = (ctx) => ctx.anchor || { x: bboxOf(ctx).cx, y: bboxOf(ctx).cy };
  const radiusOf = (ctx) => (num(ctx.R) > 1e-6 ? num(ctx.R) : 1);

  // ---- Mirror (layer-effects 3A) ------------------------------------------------
  // Axes are centered on the effect anchor (center 'layer') or the page anchor (center 'page');
  // xShift / yShift / centerX / centerY are offsets from it. The geometry matches the kernels in
  // modifiers.js (they centre every axis on bounds/2, which the effect feeds as 2 * anchor).
  // Handles: center puck (move), line angle, radial angle, arc radius, wallpaper lattice vectors and
  // rotation, and a flip triangle (click) for the replaced side. Locked axes draw without handles.
  let shiftHeld = false;
  try {
    const track = (e) => { shiftHeld = !!e.shiftKey; };
    window.addEventListener('keydown', track, true);
    window.addEventListener('keyup', track, true);
    window.addEventListener('pointermove', track, true);
  } catch (_e) { /* no DOM */ }
  const snap15 = (deg) => (shiftHeld ? Math.round(deg / 15) * 15 : deg);

  // Largest distance (<= max) from c along unit dir d that stays inside the page, inset so a handle drawn there is
  // fully visible and grabbable. The axis itself runs past the page (1.2 R); a handle at its true end is off-canvas.
  const pageReach = (ctx, c, d, max, inset) => {
    const b = ctx.docBounds;
    if (!b || !(b.width > 0) || !(b.height > 0)) return max;
    const mg = num(ctx.margin, 0) + inset;
    const lo = { x: mg, y: mg };
    const hi = { x: b.width - mg, y: b.height - mg };
    if (c.x < lo.x || c.x > hi.x || c.y < lo.y || c.y > hi.y) return max;
    let t = max;
    if (d.x > 1e-9) t = Math.min(t, (hi.x - c.x) / d.x); else if (d.x < -1e-9) t = Math.min(t, (lo.x - c.x) / d.x);
    if (d.y > 1e-9) t = Math.min(t, (hi.y - c.y) / d.y); else if (d.y < -1e-9) t = Math.min(t, (lo.y - c.y) / d.y);
    return Math.max(0, t);
  };

  const mirrorGuides = (p, ctx) => {
    if (p.guidesVisible === false) return [];
    const base = (p.center === 'page' ? ctx.pageAnchor : ctx.anchor) || anchorOf(ctx);
    const px = num(ctx.px, 1);
    const R = radiusOf(ctx);
    const out = [];
    (p.mirrors || []).forEach((m) => {
      if (!m || m.enabled === false || m.guideVisible === false) return;
      const locked = !!(p.guidesLocked || m.locked);
      const color = m.color || undefined;
      const id = m.id;
      const hh = (hid, at, cursor, set, extra) => (locked ? null : { id: `${id}:${hid}`, at, cursor, apply: (pt) => ({ mirror: { id, set: set(pt) } }), ...(extra || {}) });
      const own = (g) => Object.assign(g, { color, locked });
      const pack = (...hs) => hs.filter(Boolean);
      const puck = (c, set) => hh('move', c, 'move', set);
      const flipH = (at) => hh('flip', at, 'pointer', () => ({}), { hidden: true, click: () => ({ mirror: { id, flip: true } }) });

      if (m.type === 'radial') {
        const count = Math.max(2, Math.round(num(m.count, 6)));
        const dihedral = (m.mode || 'dihedral') === 'dihedral' || (m.mode === 'nfold' && m.reflect === true);
        const c = { x: base.x + num(m.centerX), y: base.y + num(m.centerY) };
        const a0 = num(m.angle);
        const n = dihedral ? count * 2 : count;
        const len = R * 1.15;
        for (let k = 0; k < n; k += 1) out.push(own({ kind: 'line', a: c, b: polar(c, len, a0 + (k * 360) / n), faint: k > 0 }));
        const wedge = dihedral ? 180 / count : 360 / count;
        out.push(own({ kind: 'poly', pts: [c, polar(c, len * 0.6, a0), polar(c, len * 0.6, a0 + wedge / 2), polar(c, len * 0.6, a0 + wedge)], closed: true, faint: true }));
        out.push(own({
          kind: 'point', p: c,
          handles: pack(
            puck(c, (pt) => ({ centerX: pt.x - base.x, centerY: pt.y - base.y })),
            hh('angle', polar(c, pageReach(ctx, c, { x: Math.cos(a0 * DEG), y: Math.sin(a0 * DEG) }, len, 10 * px), a0), 'grab', (pt) => ({ angle: snap15(Math.atan2(pt.y - c.y, pt.x - c.x) / DEG) }), { icon: 'rotate' }),
          ),
        }));
        return;
      }

      if (m.type === 'arc') {
        const c = { x: base.x + num(m.centerX), y: base.y + num(m.centerY) };
        const r = Math.max(1, num(m.radius, 80));
        const s0 = num(m.arcStart, -180);
        const s1 = num(m.arcEnd, 180);
        const pts = [];
        for (let i = 0; i <= 72; i += 1) pts.push(polar(c, r, s0 + ((s1 - s0) * i) / 72));
        const mid = (s0 + s1) / 2;
        const sign = (m.replacedSide || 'outer') === 'outer' ? 1 : -1;
        const nrm = { x: Math.cos(mid * DEG), y: Math.sin(mid * DEG) };
        const tng = { x: -nrm.y, y: nrm.x };
        const at = { x: c.x + nrm.x * r, y: c.y + nrm.y * r };
        const b = { x: at.x + nrm.x * 14 * px * sign, y: at.y + nrm.y * 14 * px * sign };
        const tip = { x: at.x + nrm.x * 25 * px * sign, y: at.y + nrm.y * 25 * px * sign };
        const w = 7 * px;
        out.push(own({ kind: 'poly', pts, closed: false }));
        out.push(own({ kind: 'poly', pts: [tip, { x: b.x - tng.x * w, y: b.y - tng.y * w }, { x: b.x + tng.x * w, y: b.y + tng.y * w }], closed: true, solid: true }));
        out.push(own({
          kind: 'point', p: c,
          handles: pack(
            puck(c, (pt) => ({ centerX: pt.x - base.x, centerY: pt.y - base.y })),
            hh('radius', polar(c, r, s0), 'nesw-resize', (pt) => ({ radius: Math.max(1, dist(pt, c)) })),
            flipH({ x: (tip.x + b.x) / 2, y: (tip.y + b.y) / 2 }),
          ),
        }));
        return;
      }

      if (m.type === 'wallpaper') {
        const WG = Vectura.WallpaperGroups;
        const def = WG && WG.GROUPS && WG.GROUPS[m.group || 'p4m'];
        if (!def || typeof def.getOps !== 'function') return;
        const c = { x: base.x + num(m.centerX), y: base.y + num(m.centerY) };
        const rot = num(m.rotation, 0);
        const ops = def.getOps(Math.max(1, num(m.tileWidth, 60)), Math.max(1, num(m.tileHeight, 60)), num(m.tileAngle, 90), c.x, c.y, rot);
        const A = ops.latticeA;
        const B = ops.latticeB;
        const pA = { x: c.x + A.x, y: c.y + A.y };
        const pB = { x: c.x + B.x, y: c.y + B.y };
        if (ops.fundamentalDomain && ops.fundamentalDomain.length >= 3) {
          out.push(own({ kind: 'poly', pts: ops.fundamentalDomain.map((q) => ({ x: q.x, y: q.y })), closed: true }));
        }
        out.push(own({ kind: 'poly', pts: [c, pA, { x: pA.x + B.x, y: pA.y + B.y }, pB], closed: true, faint: true }));
        const ringR = Math.max(Math.hypot(A.x, A.y), Math.hypot(B.x, B.y)) + 14 * px;
        out.push(own({ kind: 'ring', c, r: ringR, faint: true }));
        out.push(own({
          kind: 'point', p: c,
          handles: pack(
            puck(c, (pt) => ({ centerX: pt.x - base.x, centerY: pt.y - base.y })),
            hh('latA', pA, 'crosshair', (pt) => {
              const v = { x: pt.x - c.x, y: pt.y - c.y };
              return Math.hypot(v.x, v.y) > 0.5 ? { tileWidth: Math.hypot(v.x, v.y), rotation: snap15(Math.atan2(v.y, v.x) / DEG) } : {};
            }),
            hh('latB', pB, 'crosshair', (pt) => {
              const v = { x: pt.x - c.x, y: pt.y - c.y };
              return Math.hypot(v.x, v.y) > 0.5 ? { tileHeight: Math.hypot(v.x, v.y), tileAngle: snap15(Math.atan2(v.y, v.x) / DEG - rot) } : {};
            }),
            hh('rot', polar(c, ringR, rot), 'crosshair', (pt) => ({ rotation: snap15(Math.atan2(pt.y - c.y, pt.x - c.x) / DEG) })),
          ),
        }));
        return;
      }

      const ang = num(m.angle, 90);
      const c = { x: base.x + num(m.xShift), y: base.y + num(m.yShift) };
      const half = R * 1.2;
      const t = { x: Math.cos(ang * DEG), y: Math.sin(ang * DEG) };
      const nrm = { x: -t.y, y: t.x };
      const sign = m.replacedSide === 'negative' ? -1 : 1;
      const end = { x: c.x + t.x * half, y: c.y + t.y * half };
      // Rotate handles sit where the axis leaves the page (not at its far, off-canvas end), one per end.
      const rEnd = pageReach(ctx, c, t, half, 10 * px);
      const rStart = pageReach(ctx, c, { x: -t.x, y: -t.y }, half, 10 * px);
      const handleEnd = { x: c.x + t.x * rEnd, y: c.y + t.y * rEnd };
      const handleStart = { x: c.x - t.x * rStart, y: c.y - t.y * rStart };
      const b = { x: c.x + nrm.x * 14 * px * sign, y: c.y + nrm.y * 14 * px * sign };
      const tip = { x: c.x + nrm.x * 25 * px * sign, y: c.y + nrm.y * 25 * px * sign };
      const w = 7 * px;
      out.push(own({ kind: 'line', a: { x: c.x - t.x * half, y: c.y - t.y * half }, b: end, label: `${fmt(((ang % 360) + 360) % 360)}°`, labelAt: 0.97 }));
      out.push(own({ kind: 'poly', pts: [tip, { x: b.x - t.x * w, y: b.y - t.y * w }, { x: b.x + t.x * w, y: b.y + t.y * w }], closed: true, solid: true }));
      out.push(own({
        kind: 'point', p: c,
        handles: pack(
          puck(c, (pt) => ({ xShift: pt.x - base.x, yShift: pt.y - base.y })),
          hh('angle', handleEnd, 'crosshair', (pt) => ({ angle: snap15(Math.atan2(pt.y - c.y, pt.x - c.x) / DEG) }), { icon: 'rotate' }),
          hh('angle2', handleStart, 'crosshair', (pt) => ({ angle: snap15(Math.atan2(c.y - pt.y, c.x - pt.x) / DEG) }), { icon: 'rotate' }),
          flipH({ x: (tip.x + b.x) / 2, y: (tip.y + b.y) / 2 }),
        ),
      }));
    });
    return out;
  };

  // Envelope falloff guides. `handles.apply` returns { falloff: { id, set } }.
  // bOverride: the box to lay the guides out in (a rotated falloff passes its frame box; see falloffGuides).
  const falloffGuidesIn = (f, ctx, bOverride) => {
    const b = bOverride || bboxOf(ctx);
    const a = anchorOf(ctx);
    const R = radiusOf(ctx);
    const out = [];
    const id = f.id;
    const mk = (hid, at, cursor, set) => ({ id: `${id}:${hid}`, at, cursor, apply: (pt) => ({ falloff: { id, set: set(pt) } }) });
    const feather = clamp(num(f.feather, 0), 0, 100);
    const th = clamp(num(f.threshold, 50), 0, 100);
    const padX = b.w * 0.04;
    const padY = b.h * 0.04;

    if (f.mode === 'radial') {
      const from = clamp(num(f.from, 0), 0, 100);
      const to = clamp(num(f.to, 100), 0, 100);
      out.push({
        kind: 'ring', c: a, r: (R * from) / 100, falloff: true, label: `from ${fmt(from)}%`, labelAngle: 200,
        handles: [mk('from', polar(a, (R * from) / 100, 180), 'ew-resize', (pt) => ({ from: Math.min(clamp((dist(pt, a) / R) * 100, 0, 100), to) }))],
      });
      out.push({
        kind: 'ring', c: a, r: (R * to) / 100, falloff: true, label: `to ${fmt(to)}%`, labelAngle: -20,
        handles: [mk('to', polar(a, (R * to) / 100, 0), 'ew-resize', (pt) => ({ to: Math.max(clamp((dist(pt, a) / R) * 100, 0, 100), from) }))],
      });
      return out;
    }

    const axisLine = (vertical, pos, extra) => (vertical
      ? { kind: 'line', a: { x: pos, y: b.minY - padY }, b: { x: pos, y: b.maxY + padY }, falloff: true, ...extra }
      : { kind: 'line', a: { x: b.minX - padX, y: pos }, b: { x: b.maxX + padX, y: pos }, falloff: true, ...extra });

    if (f.mode === 'edges' || f.mode === 'vertical') {
      const vertical = f.mode === 'edges'; // edges: left/right (vertical lines); vertical: top/bottom
      const lo = vertical ? b.minX : b.minY;
      const hi = vertical ? b.maxX : b.maxY;
      const len = vertical ? b.w : b.h;
      const side = f.side || 'both';
      const startSide = vertical ? 'left' : 'top';
      const endSide = vertical ? 'right' : 'bottom';
      const both = side === 'both';
      const share = both ? 0.5 : 1;
      const wantStart = side === startSide || both;
      const wantEnd = side === endSide || both;
      const midOther = vertical ? b.cy : b.cx;
      const cursor = vertical ? 'ew-resize' : 'ns-resize';
      const key = (pt) => (vertical ? pt.x : pt.y);
      const pt2 = (pos) => (vertical ? { x: pos, y: midOther } : { x: midOther, y: pos });
      const label = `${fmt(th)}%`;
      if (wantStart) {
        const pos = lo + len * th * share / 100;
        const fpos = lo + len * Math.min(100, th + feather) * share / 100;
        if (feather > 0) {
          out.push(axisLine(vertical, fpos, {
            faint: true,
            handles: [mk('fstart', pt2(fpos), cursor, (pt) => ({ feather: clamp((((key(pt) - lo) / len) * 100) / share - th, 0, 100 - th) }))],
          }));
        }
        out.push(axisLine(vertical, pos, {
          label,
          shade: f.invert ? null : [lo, pos],
          vertical,
          handles: [mk('start', pt2(pos), cursor, (pt) => ({ threshold: clamp(((key(pt) - lo) / len) * 100 / share, 0, 100) }))],
        }));
      }
      if (wantEnd) {
        const pos = hi - len * th * share / 100;
        const fpos = hi - len * Math.min(100, th + feather) * share / 100;
        if (feather > 0) {
          out.push(axisLine(vertical, fpos, {
            faint: true,
            handles: [mk('fend', pt2(fpos), cursor, (pt) => ({ feather: clamp((((hi - key(pt)) / len) * 100) / share - th, 0, 100 - th) }))],
          }));
        }
        out.push(axisLine(vertical, pos, {
          label: wantStart ? '' : label,
          shade: f.invert ? null : [pos, hi],
          vertical,
          handles: [mk('end', pt2(pos), cursor, (pt) => ({ threshold: clamp(((hi - key(pt)) / len) * 100 / share, 0, 100) }))],
        }));
      }
      return out;
    }

    if (f.mode === 'band') {
      const vertical = f.axis !== 'y'; // axis x: normalized along x, so the band edges are vertical lines
      const c = vertical ? b.cx : b.cy;
      const half = (vertical ? b.w : b.h) / 2;
      const cursor = vertical ? 'ew-resize' : 'ns-resize';
      const other = vertical ? b.cy : b.cx;
      const key = (pt) => (vertical ? pt.x : pt.y);
      const pt2 = (pos) => (vertical ? { x: pos, y: other } : { x: other, y: pos });
      [-1, 1].forEach((s) => {
        const pos = c + s * half * th / 100;
        if (feather > 0) {
          const fp = c + s * half * Math.min(100, th + feather) / 100;
          out.push(axisLine(vertical, fp, {
            faint: true,
            handles: [mk(s < 0 ? 'flo' : 'fhi', pt2(fp), cursor, (pt) => ({ feather: clamp((Math.abs(key(pt) - c) / half) * 100 - th, 0, 100 - th) }))],
          }));
        }
        out.push(axisLine(vertical, pos, {
          label: s > 0 ? `${fmt(th)}%` : '',
          vertical,
          handles: [mk(s < 0 ? 'lo' : 'hi', pt2(pos), cursor, (pt) => ({ threshold: clamp((Math.abs(key(pt) - c) / half) * 100, 0, 100) }))],
        }));
      });
      if (!f.invert) {
        const lo = c - half * th / 100;
        const hi = c + half * th / 100;
        out[out.length - 1].shade = [lo, hi];
        out[out.length - 1].vertical = vertical;
      }
      return out;
    }

    if (f.mode === 'noise') {
      // The noise field has no position to drag; its one spatial quantity is the cell size
      // (1 / scale mm). Show one cell at the layer's top-left corner, resized by its corner handle.
      const scale = Math.max(0.0001, num(f.scale, 0.02));
      const size = 1 / scale;
      const x0 = b.minX;
      const y0 = b.minY;
      const sq = [{ x: x0, y: y0 }, { x: x0 + size, y: y0 }, { x: x0 + size, y: y0 + size }, { x: x0, y: y0 + size }];
      out.push({
        kind: 'poly', pts: sq, closed: true, falloff: true, label: `cell ${fmt(size)} mm`,
        handles: [mk('scale', { x: x0 + size, y: y0 + size }, 'nwse-resize', (pt) => ({ scale: 1 / Math.max(0.5, ((pt.x - x0) + (pt.y - y0)) / 2) }))],
      });
      return out;
    }
    return out;
  };

  // Falloff rotation. The guides are laid out unrotated in the falloff's own frame (the bbox's projection for
  // edges / vertical / band, the bbox itself for noise), then turned about the bbox centre. Handle drags map the
  // pointer back into the frame first. Plus the rotate handles (the Mirror line rotate handle: the shared
  // `icon: 'rotate'`, one at each end of the gradient axis where it meets the page, Shift snaps 15 degrees).
  const rotPt = (c, co, si, p) => ({ x: c.x + (p.x - c.x) * co - (p.y - c.y) * si, y: c.y + (p.x - c.x) * si + (p.y - c.y) * co });
  const normDeg = (d) => ((d % 360) + 360) % 360;
  const BASE_DEG = { edges: 0, vertical: 90, noise: 0 };
  const falloffGuides = (f, ctx) => {
    const F = Vectura.Falloff;
    if (!F || typeof F.isRotatable !== 'function' || !F.isRotatable(f.mode)) return falloffGuidesIn(f, ctx);
    const rot = F.rotationOf(f);
    const real = bboxOf(ctx);
    const c = { x: real.cx, y: real.cy };
    let guides;
    if (!rot) {
      guides = falloffGuidesIn(f, ctx);
    } else {
      const a = rot * DEG;
      const co = Math.cos(a);
      const si = Math.sin(a);
      const fwd = (p) => rotPt(c, co, si, p);
      const inv = (p) => rotPt(c, co, -si, p);
      let vb = real;
      if (f.mode !== 'noise') {
        const fr = F.rotatedFrame({ minX: real.minX, minY: real.minY, w: real.w, h: real.h }, rot);
        vb = { minX: fr.minX, minY: fr.minY, w: fr.w, h: fr.h, maxX: fr.minX + fr.w, maxY: fr.minY + fr.h, cx: fr.cx, cy: fr.cy };
      }
      guides = falloffGuidesIn(f, ctx, vb).map((g) => {
        const o = { ...g };
        if (g.kind === 'line') { o.a = fwd(g.a); o.b = fwd(g.b); }
        if (g.kind === 'poly') o.pts = g.pts.map(fwd);
        if (g.kind === 'ring') o.c = fwd(g.c);
        if (g.shade) {
          const [lo, hi] = g.shade;
          const px0 = vb.w * 0.04;
          const py0 = vb.h * 0.04;
          const quad = g.vertical
            ? [{ x: lo, y: vb.minY - py0 }, { x: hi, y: vb.minY - py0 }, { x: hi, y: vb.maxY + py0 }, { x: lo, y: vb.maxY + py0 }]
            : [{ x: vb.minX - px0, y: lo }, { x: vb.maxX + px0, y: lo }, { x: vb.maxX + px0, y: hi }, { x: vb.minX - px0, y: hi }];
          o.shadeQuad = quad.map(fwd);
        }
        if (g.handles) o.handles = g.handles.map((h) => ({ ...h, at: fwd(h.at), apply: (pt, cx2, eff) => h.apply(inv(pt), cx2, eff) }));
        return o;
      });
    }
    // Rotate handles on the gradient axis (angle of the axis at rotation 0, plus the rotation).
    const base = f.mode === 'band' ? (f.axis === 'y' ? 90 : 0) : (BASE_DEG[f.mode] || 0);
    const px = num(ctx.px, 1);
    const half = Math.hypot(real.w, real.h) * 0.6 + 10 * px;
    const dirDeg = base + rot;
    const t = { x: Math.cos(dirDeg * DEG), y: Math.sin(dirDeg * DEG) };
    const id = f.id;
    const rEnd = pageReach(ctx, c, t, half, 10 * px);
    const rStart = pageReach(ctx, c, { x: -t.x, y: -t.y }, half, 10 * px);
    const mkRot = (hid, at, set) => ({
      id: `${id}:${hid}`, at, cursor: 'crosshair', icon: 'rotate',
      apply: (pt) => ({ falloff: { id, set: { rotation: normDeg(snap15(set(pt))) } } }),
    });
    guides.push({
      kind: 'line', a: { x: c.x - t.x * half, y: c.y - t.y * half }, b: { x: c.x + t.x * half, y: c.y + t.y * half },
      falloff: true, faint: true, label: `${fmt(normDeg(rot))}°`, labelAt: 0.97,
      handles: [
        mkRot('rot', { x: c.x + t.x * rEnd, y: c.y + t.y * rEnd }, (pt) => Math.atan2(pt.y - c.y, pt.x - c.x) / DEG - base),
        mkRot('rot2', { x: c.x - t.x * rStart, y: c.y - t.y * rStart }, (pt) => Math.atan2(c.y - pt.y, c.x - pt.x) / DEG - base),
      ],
    });
    return guides;
  };

  // The effect's own guides plus its enabled falloff guides, in effect space.
  const guidesOf = (effect, ctx) => {
    const reg = registry();
    const def = reg && reg.get(effect.type);
    const params = effect.params || {};
    let own = [];
    if (def && typeof def.guides === 'function') {
      try { own = def.guides(params, ctx) || []; } catch (_e) { own = []; }
    }
    if (!own.length && effect.type === 'mirror') own = mirrorGuides(params, ctx);
    const env = (effect.envelope && Array.isArray(effect.envelope.falloffs)) ? effect.envelope.falloffs : [];
    const fall = (def && def.envelope && def.envelope.falloff === false) ? [] : env;
    const out = own.slice();
    fall.forEach((f) => { if (f && f.enabled !== false && f.id) out.push(...falloffGuides(f, ctx)); });
    return out;
  };

  const collect = (renderer) => {
    const t = resolveTarget(renderer);
    if (!t) return [];
    return guidesOf(t.effect, t.ctx).map((g) => ({ ...g, ownerId: t.owner.id, effectId: t.effect.id }));
  };

  // Guides show while the Effects tab is up or an effect row has focus; on the Algorithm tab they would be noise on
  // the drawing. Without the tab controller (no tab strip) they always show. A drag in progress keeps them.
  const guidesWanted = (renderer) => {
    if (state.drag) return true;
    try {
      const ui = appOf(renderer) && appOf(renderer).ui;
      const tab = ui && ui._fxTab;
      if (!tab || !tab.active || tab.tab !== 'algorithm') return true;
      const ae = document.activeElement;
      return !!(ae && ae.closest && ae.closest('.l6-fxr, .vx-row[data-vx-id]'));
    } catch (_e) { return true; }
  };

  const handlesOf = (renderer) => {
    const t = guidesWanted(renderer) ? resolveTarget(renderer) : null;
    if (!t) return { target: null, handles: [] };
    const handles = [];
    guidesOf(t.effect, t.ctx).forEach((g) => (g.handles || []).forEach((h) => handles.push({ ...h, guide: g })));
    return { target: t, handles };
  };

  // ------------------------------------------------------------------ painting
  const cssVar = (name, fallback) => {
    try {
      const v = window.getComputedStyle(document.documentElement).getPropertyValue(name);
      return (v && v.trim()) || fallback;
    } catch (_e) { return fallback; }
  };

  const palette = (effect) => {
    const def = registry() && registry().get(effect.type);
    const cat = (def && def.category) || 'distort';
    return {
      own: cssVar(`--fx-cat-${cat}`, '#4e9ee1'),
      // Falloff guides belong to the effect they shape: same category color (the dash pattern tells them apart).
      falloff: cssVar(`--fx-cat-${cat}`, '#4e9ee1'),
      halo: cssVar('--render-underlay-fill', 'rgba(15, 23, 42, 0.92)'),
    };
  };

  const toDocPts = (frame, g) => {
    if (g.kind === 'ring') {
      const pts = [];
      for (let i = 0; i <= RING_SEGMENTS; i += 1) pts.push(frame.toDoc(polar(g.c, g.r, (i / RING_SEGMENTS) * 360)));
      return pts;
    }
    if (g.kind === 'line') return [frame.toDoc(g.a), frame.toDoc(g.b)];
    if (g.kind === 'poly') {
      const pts = g.pts.map((p) => frame.toDoc(p));
      if (g.closed) pts.push(pts[0]);
      return pts;
    }
    return [];
  };

  const draw = (renderer, ctx2d) => {
    const c = ctx2d || (renderer && renderer.ctx);
    if (!c) return;
    // The overlay would lag the layer while it is being moved / transformed.
    if (renderer.tempTransform || renderer.isLayerDrag) return;
    const { target: t, handles } = handlesOf(renderer);
    if (!t) return;
    const pointerType = renderer.activePointerType || undefined;
    const s = renderer.scale || 1;
    const px = 1 / s;
    const col = palette(t.effect);
    const locked = !!(t.effect.locked || t.owner.locked);
    const guides = guidesOf(t.effect, t.ctx);
    const frame = t.frame;

    // Label collision avoidance: handles and already-placed labels are obstacles; a label that would overlap one is
    // stacked upward (then downward) in 1-line steps. Rects are in document units.
    const placed = [];
    const handleR = (drawSizePx(pointerType) / 2 + 3) * px;
    handles.forEach((h) => {
      if (h.hidden) return;
      const hp = frame.toDoc(h.at);
      placed.push({ x: hp.x - handleR, y: hp.y - handleR, w: handleR * 2, h: handleR * 2 });
    });
    state.lastLabels = [];
    const placeLabel = (text, ax, ay, baseline) => {
      const w = c.measureText ? c.measureText(text).width : text.length * 6 * px;
      const h = 12 * px;
      const spot = (dy) => {
        const y0 = baseline === 'top' ? ay + dy : ay + dy - h;
        return { x: ax, y: y0, w, h };
      };
      const hit = (r) => placed.some((q) => r.x < q.x + q.w && r.x + r.w > q.x && r.y < q.y + q.h && r.y + r.h > q.y);
      let rect = spot(0);
      let dy = 0;
      for (let i = 1; hit(rect) && i <= 8; i += 1) {
        dy = (i % 2 ? -1 : 1) * Math.ceil(i / 2) * (h + 2 * px);
        rect = spot(dy);
      }
      placed.push(rect);
      state.lastLabels.push({ text, ...rect });
      return dy;
    };

    c.save();
    c.lineJoin = 'round';
    c.lineCap = 'round';
    guides.forEach((g) => {
      const color = g.color || (g.falloff ? col.falloff : col.own);
      if (g.kind === 'point') {
        const p = frame.toDoc(g.p);
        const r = 4 * px;
        c.lineWidth = 3 * px; c.strokeStyle = col.halo; c.globalAlpha = 0.5;
        c.beginPath(); c.moveTo(p.x - r, p.y); c.lineTo(p.x + r, p.y); c.moveTo(p.x, p.y - r); c.lineTo(p.x, p.y + r); c.stroke();
        c.lineWidth = 1.3 * px; c.strokeStyle = color; c.globalAlpha = 1;
        c.beginPath(); c.moveTo(p.x - r, p.y); c.lineTo(p.x + r, p.y); c.moveTo(p.x, p.y - r); c.lineTo(p.x, p.y + r); c.stroke();
        if (g.label) {
          c.font = `${10.5 * px}px ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace`;
          c.textBaseline = 'top'; c.textAlign = 'left'; c.globalAlpha = 0.9;
          const dy = placeLabel(g.label, p.x + 6 * px, p.y + 4 * px, 'top');
          c.lineWidth = 3 * px; c.strokeStyle = col.halo; c.strokeText(g.label, p.x + 6 * px, p.y + 4 * px + dy);
          c.fillStyle = color; c.fillText(g.label, p.x + 6 * px, p.y + 4 * px + dy);
        }
        return;
      }
      const pts = toDocPts(frame, g);
      if (pts.length < 2) return;
      const trace = () => { c.beginPath(); pts.forEach((p, i) => (i ? c.lineTo(p.x, p.y) : c.moveTo(p.x, p.y))); };
      if (g.shade) {
        // A shaded dampened zone between two positions on the guide's axis.
        const b = bboxOf(t.ctx);
        const [lo, hi] = g.shade;
        const quad = g.shadeQuad || (g.vertical
          ? [{ x: lo, y: b.minY - b.h * 0.04 }, { x: hi, y: b.minY - b.h * 0.04 }, { x: hi, y: b.maxY + b.h * 0.04 }, { x: lo, y: b.maxY + b.h * 0.04 }]
          : [{ x: b.minX - b.w * 0.04, y: lo }, { x: b.maxX + b.w * 0.04, y: lo }, { x: b.maxX + b.w * 0.04, y: hi }, { x: b.minX - b.w * 0.04, y: hi }]);
        const q = quad.map((p) => frame.toDoc(p));
        c.globalAlpha = 0.055; c.fillStyle = color;
        c.beginPath(); q.forEach((p, i) => (i ? c.lineTo(p.x, p.y) : c.moveTo(p.x, p.y))); c.closePath(); c.fill();
      }
      const dash = g.solid ? [] : (g.faint ? [1 * px, 3 * px] : [4 * px, 3 * px]);
      c.setLineDash(dash);
      c.lineWidth = 3.2 * px; c.strokeStyle = col.halo; c.globalAlpha = g.faint ? 0.18 : 0.4;
      trace(); c.stroke();
      c.lineWidth = (g.faint ? 1 : 1.4) * px; c.strokeStyle = color; c.globalAlpha = (locked || g.locked) ? 0.45 : (g.faint ? 0.7 : 0.95);
      trace(); c.stroke();
      c.setLineDash([]);
      if (g.kind === 'poly' && g.closed && g.solid) { c.globalAlpha = 0.9; c.fillStyle = color; trace(); c.fill(); }
      if (g.label) {
        let at;
        if (g.kind === 'ring') at = frame.toDoc(polar(g.c, g.r, g.labelAngle == null ? -45 : g.labelAngle));
        else if (g.kind === 'line') {
          const f = g.labelAt == null ? 1 : g.labelAt;
          at = frame.toDoc({ x: g.a.x + (g.b.x - g.a.x) * f, y: g.a.y + (g.b.y - g.a.y) * f });
        } else at = pts[1];
        c.font = `${10.5 * px}px ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace`;
        c.textBaseline = 'bottom'; c.textAlign = 'left'; c.globalAlpha = 1;
        const dy = placeLabel(g.label, at.x + 5 * px, at.y - 3 * px, 'bottom');
        c.lineWidth = 3 * px; c.strokeStyle = col.halo; c.lineJoin = 'round';
        c.strokeText(g.label, at.x + 5 * px, at.y - 3 * px + dy);
        c.fillStyle = color;
        c.fillText(g.label, at.x + 5 * px, at.y - 3 * px + dy);
      }
    });

    // Handles last, on top.
    const size = drawSizePx(pointerType) * px;
    handles.forEach((h) => {
      if (h.hidden) return;
      const p = frame.toDoc(h.at);
      const hot = state.hoverId === h.id || (state.drag && state.drag.handleId === h.id);
      const color = (h.guide && h.guide.color) || (h.guide && h.guide.falloff ? col.falloff : col.own);
      c.globalAlpha = locked ? 0.5 : 1;
      if (h.icon === 'rotate') {
        // Rotate affordance: a larger disc carrying a circular arrow, so it reads as "spin", not "move".
        const rr = (size / 2) * 1.6 + (hot ? px : 0);
        c.beginPath(); c.arc(p.x, p.y, rr + 2 * px, 0, TAU); c.fillStyle = col.halo; c.fill();
        c.beginPath(); c.arc(p.x, p.y, rr, 0, TAU); c.fillStyle = hot ? color : '#ffffff'; c.fill();
        c.lineWidth = 1.6 * px; c.strokeStyle = color; c.stroke();
        const ar = rr * 0.52;
        const a0 = -Math.PI * 0.15; const a1 = Math.PI * 1.35;
        c.strokeStyle = hot ? '#ffffff' : color; c.fillStyle = hot ? '#ffffff' : color; c.lineWidth = 1.5 * px;
        c.beginPath(); c.arc(p.x, p.y, ar, a0, a1); c.stroke();
        const ex = p.x + ar * Math.cos(a1); const ey = p.y + ar * Math.sin(a1);
        const tx = -Math.sin(a1); const ty = Math.cos(a1); const hw = 2.6 * px;
        c.beginPath(); c.moveTo(ex + tx * hw * 1.2, ey + ty * hw * 1.2);
        c.lineTo(ex - ty * hw, ey + tx * hw); c.lineTo(ex + ty * hw, ey - tx * hw); c.closePath(); c.fill();
        return;
      }
      c.beginPath(); c.arc(p.x, p.y, (size / 2) + 2 * px + (hot ? px : 0), 0, TAU);
      c.fillStyle = col.halo; c.fill();
      c.beginPath(); c.arc(p.x, p.y, (size / 2) + (hot ? px : 0), 0, TAU);
      c.fillStyle = hot ? color : '#ffffff'; c.fill();
      c.lineWidth = 1.6 * px; c.strokeStyle = color; c.stroke();
    });
    c.restore();
  };

  // ------------------------------------------------------------------ hit testing
  const hitTest = (renderer, docPt, pointerType) => {
    const { target: t, handles } = handlesOf(renderer);
    if (!t || !handles.length) return null;
    if (renderer.tempTransform || renderer.isLayerDrag) return null;
    const s = renderer.scale || 1;
    const tol = tolerancePx(pointerType);
    let best = null;
    let bestD = Infinity;
    handles.forEach((h) => {
      const d = dist(t.frame.toDoc(h.at), docPt) * s;
      if (d <= tol && d < bestD) { best = h; bestD = d; }
    });
    if (!best) return null;
    return {
      ...best,
      ownerId: t.owner.id,
      effectId: t.effect.id,
      locked: !!(t.effect.locked || t.owner.locked),
    };
  };

  const setHover = (renderer, handle) => {
    const id = handle ? handle.id : null;
    if (state.hoverId === id) return false;
    state.hoverId = id;
    return true;
  };

  // ------------------------------------------------------------------ dragging
  const applyChange = (type, effect, change) => {
    if (change.params) {
      Object.keys(change.params).forEach((k) => {
        const v = num(change.params[k], effect.params[k]);
        effect.params[k] = snap(v, stepFor(type, k));
      });
    }
    if (change.mirror) {
      const ax = (effect.params.mirrors || []).find((x) => x.id === change.mirror.id);
      if (ax) {
        if (change.mirror.flip) {
          ax.replacedSide = ax.type === 'arc' ? (ax.replacedSide === 'inner' ? 'outer' : 'inner') : (ax.replacedSide === 'negative' ? 'positive' : 'negative');
        }
        const set = change.mirror.set || {};
        Object.keys(set).forEach((k) => { if (Number.isFinite(set[k])) ax[k] = Math.round(set[k] * 100) / 100; });
      }
    }
    if (change.falloff) {
      const fo = (effect.envelope && effect.envelope.falloffs || []).find((f) => f.id === change.falloff.id);
      if (fo) {
        Object.keys(change.falloff.set).forEach((k) => {
          const v = change.falloff.set[k];
          fo[k] = k === 'scale' ? Math.round(v * 10000) / 10000 : (k === 'rotation' ? Math.round(v * 100) / 100 : Math.round(v));
        });
        if (fo.mode === 'radial' && fo.to < fo.from) fo.to = fo.from;
      }
    }
  };

  // Run one drag change through the command layer: envelope edits (falloffs) via editEnvelope,
  // everything else via editParams. One history entry per gesture key.
  const runChange = (cmds, ownerId, effectId, change, opts) => {
    if (change.falloff) {
      return cmds.editEnvelope(ownerId, effectId, (_env, eff) => { applyChange(eff.type, eff, change); }, opts);
    }
    return cmds.editParams(ownerId, effectId, (params, eff) => {
      applyChange(eff.type, { params, envelope: eff.envelope }, change);
      return undefined;
    }, opts);
  };

  const computeChange = (drag, docPt) => {
    const t = resolveTarget(drag.renderer);
    if (!t || t.owner.id !== drag.ownerId || t.effect.id !== drag.effectId) return null;
    const local = t.frame.toLocal(docPt);
    const pt = { x: local.x - drag.grab.x, y: local.y - drag.grab.y };
    const all = [];
    guidesOf(t.effect, t.ctx).forEach((g) => (g.handles || []).forEach((h) => all.push(h)));
    const h = all.find((x) => x.id === drag.handleId);
    return h ? h.apply(pt, t.ctx, t.effect) : null;
  };

  const drag = (renderer, handle, docPt, phase) => {
    const cmds = cmdsOf(renderer);
    if (!cmds || typeof cmds.editParams !== 'function' || typeof cmds.editEnvelope !== 'function') return false;
    if (phase === 'start') {
      if (!handle || handle.locked) return false;
      const t = resolveTarget(renderer);
      if (!t) return false;
      const local = t.frame.toLocal(docPt);
      state.drag = {
        renderer,
        ownerId: handle.ownerId,
        effectId: handle.effectId,
        handleId: handle.id,
        grab: { x: local.x - handle.at.x, y: local.y - handle.at.y },
        click: typeof handle.click === 'function' ? handle.click : null,
        key: `fx-overlay:${handle.ownerId}:${handle.effectId}:${handle.id}:${Date.now()}`,
        moved: false,
        last: null,
      };
      return true;
    }
    const d = state.drag;
    if (!d) return false;
    if (phase === 'move') {
      const change = computeChange(d, docPt);
      if (!change) return false;
      d.moved = true;
      d.last = change;
      runChange(cmds, d.ownerId, d.effectId, change, { preview: true, gestureKey: d.key });
      // Preview ticks emit no effects-changed: tell the open editor panel to follow the drag live.
      try { window.dispatchEvent(new CustomEvent('vectura:effect-live', { detail: { ownerId: d.ownerId, effectId: d.effectId } })); } catch (_e) { /* ignore */ }
      return true;
    }
    if (phase === 'end') {
      state.drag = null;
      if (d.moved && d.last) {
        runChange(cmds, d.ownerId, d.effectId, d.last, { preview: false, gestureKey: d.key });
      } else if (!d.moved && d.click) {
        runChange(cmds, d.ownerId, d.effectId, d.click(), { preview: false });
        return true;
      }
      return d.moved;
    }
    return false;
  };

  // Escape / a second finger: put the gesture's start values back. The history
  // entry the gesture created stays as the undo point, so this is one step too.
  const cancel = (renderer) => {
    const d = state.drag;
    if (!d) return false;
    state.drag = null;
    if (!d.moved) return true;
    const undo = renderer && renderer.app && typeof renderer.app.undo === 'function';
    if (undo) renderer.app.undo();
    return true;
  };

  const isDragging = () => !!state.drag;

  // ------------------------------------------------------------------ chip
  const chipText = () => {
    const h = (Vectura.EFFECTS_UI && Vectura.EFFECTS_UI.hidden) || {};
    return { chip: h.chip || 'Effects hidden', action: h.chipAction || 'Show' };
  };

  const ensureChip = () => {
    if (typeof document === 'undefined') return null;
    let el = document.getElementById('fx-hidden-chip');
    if (el) return el;
    const host = document.getElementById('viewport-container');
    if (!host) return null;
    const txt = chipText();
    el = document.createElement('button');
    el.type = 'button';
    el.id = 'fx-hidden-chip';
    el.className = 'fx-hidden-chip';
    el.hidden = true;
    el.setAttribute('aria-label', `${txt.chip}. ${txt.action}`);
    el.innerHTML = `<span class="fx-hidden-chip__dot" aria-hidden="true"></span><span class="fx-hidden-chip__label">${txt.chip}</span><span class="fx-hidden-chip__sep" aria-hidden="true">·</span><span class="fx-hidden-chip__action">${txt.action}</span>`;
    el.addEventListener('click', () => {
      const a = window.app;
      const cmds = a && a.ui && a.ui.effects;
      if (cmds && typeof cmds.run === 'function') cmds.run('hide-all', { on: false });
    });
    host.appendChild(el);
    return el;
  };

  const syncChip = (hiddenArg) => {
    const a = window.app;
    const hidden = hiddenArg !== undefined
      ? !!hiddenArg
      : !!(a && a.engine && a.engine.effectsHidden);
    const el = ensureChip();
    if (el) el.hidden = !hidden;
    return hidden;
  };

  const redraw = () => {
    const a = window.app;
    if (a && a.renderer && typeof a.renderer.draw === 'function') a.renderer.draw();
  };

  try {
    window.addEventListener('vectura:effects-hidden', (e) => { syncChip(e && e.detail ? e.detail.hidden : undefined); });
    window.addEventListener('vectura:effect-select', redraw);
    window.addEventListener('vectura:effects-changed', redraw);
    window.addEventListener('vectura:effect-tab', redraw);
    // A focused effect row (Layers panel) brings the guides back on the Algorithm tab.
    // Only a focus change that enters or leaves such a row can change the guides. Redrawing the whole canvas on
    // every focus change (menu entries, buttons, inputs) cost a full frame each time on touch.
    const FX_ROW = '.l6-fxr, .vx-row[data-vx-id]';
    const touchesFxRow = (e) => {
      const hit = (n) => !!(n && n.closest && n.closest(FX_ROW));
      return hit(e.target) || hit(e.relatedTarget);
    };
    const onFocusChange = (e) => { if (touchesFxRow(e)) redraw(); };
    document.addEventListener('focusin', onFocusChange);
    document.addEventListener('focusout', onFocusChange);
    document.addEventListener('DOMContentLoaded', () => syncChip());
  } catch (_e) { /* no DOM */ }

  Vectura.EffectOverlays = Object.assign(Vectura.EffectOverlays || {}, {
    collect, draw, hitTest, drag, cancel, isDragging, setHover, syncChip,
    resolveTarget, guidesOf, falloffGuides, runChange, guidesWanted,
    get hoverId() { return state.hoverId; },
  });
  // Label boxes placed by the last draw (document units); tests read them to prove nothing overlaps.
  Object.defineProperty(Vectura.EffectOverlays, 'lastLabels', { configurable: true, get: () => state.lastLabels || [] });
})();
