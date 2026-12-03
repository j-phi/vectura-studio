/*
 * Vectura Studio - Follow path effect (wave 3, lane effects-b). Registers into Vectura.Effects.
 * Two modes over one guide path:
 *   Repeat  - copies of the whole drawing sit along the guide, each turned to face along it (optional), with a size
 *             that eases from Scale start to Scale end.
 *   Bend    - the drawing is wrapped onto the guide: its x axis runs along the guide, its y axis stands off the guide
 *             along the normal.
 * The guide is a built-in shape (line, arc, wave, circle, spiral) placed on the page, or the longest path of another
 * layer (the engine hands it over as ctx.guideLayerPaths, already in this layer's local space).
 * Pure and deterministic; no randomness.
 */
(() => {
  const Vectura = (window.Vectura = window.Vectura || {});
  const E = Vectura.Effects;
  const CFG = Vectura.EFFECTS_CONFIG || {};
  if (!E || !E.register) return;
  const D = (CFG.defaults || {}).followpath || {};
  const R = (CFG.ranges || {}).followpath || {};
  const T = CFG.followPath || {};
  const L = CFG.labels || {};
  const num = (v, d = 0) => (Number.isFinite(Number(v)) ? Number(v) : d);

  const notices = new Map();
  const prevNotice = E.notice;
  E.notice = (id) => notices.get(id) || (typeof prevNotice === 'function' ? prevNotice(id) : '');
  const setNotice = (id, msg) => { if (!id) return; if (msg) notices.set(id, msg); else notices.delete(id); };

  const plen = (pts) => {
    let len = 0;
    for (let i = 1; i < pts.length; i += 1) len += Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y);
    return len;
  };

  // Built-in guide polyline (local space). `span` is its length scale in mm, `c` its center.
  const builtinGuide = (kind, span, c) => {
    const n = Math.max(24, num(T.guideSamples, 240));
    const pts = [];
    let closed = false;
    if (kind === 'line') {
      pts.push({ x: c.x - span / 2, y: c.y }, { x: c.x + span / 2, y: c.y });
    } else if (kind === 'arc') {
      const r = span / Math.PI;
      for (let i = 0; i <= n; i += 1) {
        const a = Math.PI + (i / n) * Math.PI;
        pts.push({ x: c.x + Math.cos(a) * r, y: c.y + r / 2 + Math.sin(a) * r });
      }
    } else if (kind === 'circle') {
      const r = span / (2 * Math.PI);
      for (let i = 0; i <= n; i += 1) {
        const a = -Math.PI / 2 + (i / n) * Math.PI * 2;
        pts.push({ x: c.x + Math.cos(a) * r, y: c.y + Math.sin(a) * r });
      }
      closed = true;
    } else if (kind === 'spiral') {
      const turns = num(T.spiralTurns, 3);
      const rMax = span / 2;
      for (let i = 0; i <= n * 2; i += 1) {
        const t = i / (n * 2);
        const a = t * turns * Math.PI * 2 - Math.PI / 2;
        pts.push({ x: c.x + Math.cos(a) * rMax * t, y: c.y + Math.sin(a) * rMax * t });
      }
    } else { // wave
      const amp = span * num(T.waveAmp, 0.12);
      const per = num(T.wavePeriods, 2);
      for (let i = 0; i <= n; i += 1) {
        const t = i / n;
        pts.push({ x: c.x - span / 2 + t * span, y: c.y + Math.sin(t * per * Math.PI * 2) * amp });
      }
    }
    return { pts, closed };
  };

  // A guide as a walker: at(d) gives the point, unit tangent and (open guides) extends past either end along it.
  const makeGuide = (pts, closed) => {
    const cum = [0];
    for (let i = 1; i < pts.length; i += 1) cum.push(cum[i - 1] + Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y));
    const total = cum[cum.length - 1];
    const segAt = (d) => {
      let lo = 1; let hi = cum.length - 1;
      while (lo < hi) { const mid = (lo + hi) >> 1; if (cum[mid] < d) lo = mid + 1; else hi = mid; }
      return lo;
    };
    const dirOf = (i) => {
      const a = pts[i - 1]; const b = pts[i];
      const l = Math.hypot(b.x - a.x, b.y - a.y) || 1;
      return { x: (b.x - a.x) / l, y: (b.y - a.y) / l };
    };
    const at = (dist) => {
      let d = dist;
      if (closed && total > 0) d = ((d % total) + total) % total;
      if (d <= 0) {
        const t = dirOf(1);
        return { x: pts[0].x + t.x * d, y: pts[0].y + t.y * d, tx: t.x, ty: t.y };
      }
      if (d >= total) {
        const last = pts.length - 1;
        const t = dirOf(last);
        return { x: pts[last].x + t.x * (d - total), y: pts[last].y + t.y * (d - total), tx: t.x, ty: t.y };
      }
      const i = segAt(d);
      const t = dirOf(i);
      const f = (d - cum[i - 1]) / ((cum[i] - cum[i - 1]) || 1);
      return { x: pts[i - 1].x + (pts[i].x - pts[i - 1].x) * f, y: pts[i - 1].y + (pts[i].y - pts[i - 1].y) * f, tx: t.x, ty: t.y };
    };
    return { at, total, closed };
  };

  // Resolve the guide for these params. Returns { guide } or { notice }.
  const resolveGuide = (p, ctx) => {
    if (p.guide === 'layer') {
      const fn = ctx && ctx.guideLayerPaths;
      const id = p.guideLayerId;
      if (!id) return { notice: 'Follow path has no guide yet. Choose a layer to follow, or pick a built-in shape.' };
      const list = typeof fn === 'function' ? fn(id) : null;
      if (!Array.isArray(list) || !list.length) return { notice: 'The guide layer has no path to follow. Choose another layer or a built-in shape.' };
      let best = null; let bestLen = -1;
      list.forEach((path) => { if (Array.isArray(path) && path.length > 1) { const l = plen(path); if (l > bestLen) { bestLen = l; best = path; } } });
      if (!best || bestLen < 1e-6) return { notice: 'The guide layer has no path to follow. Choose another layer or a built-in shape.' };
      const closed = best.length > 3 && Math.hypot(best[0].x - best[best.length - 1].x, best[0].y - best[best.length - 1].y) < 1e-6;
      return { guide: makeGuide(best.map((pt) => ({ x: pt.x, y: pt.y })), closed) };
    }
    const doc = (ctx && ctx.docBounds) || {};
    const pageW = num(doc.width, 297);
    const c = ctx && ctx.pageAnchor ? ctx.pageAnchor : { x: pageW / 2, y: num(doc.height, 210) / 2 };
    const span = (Math.max(10, num(p.guideSize, D.guideSize)) / 100) * pageW;
    const g = builtinGuide(p.guide, span, { x: c.x + num(p.guideX, 0), y: c.y + num(p.guideY, 0) });
    return { guide: makeGuide(g.pts, g.closed) };
  };

  const ptsOf = (paths) => paths.reduce((n, pa) => n + (Array.isArray(pa) ? pa.length : 0), 0);
  const copyMeta = (path) => { const m = {}; Object.keys(path.meta || {}).forEach((k) => { m[k] = path.meta[k]; }); return m; };

  const range01 = (p) => {
    const a = Math.min(100, Math.max(0, num(p.start, 0))) / 100;
    const b = Math.min(100, Math.max(0, num(p.end, 100))) / 100;
    return [a, b];
  };

  // ---- Repeat -------------------------------------------------------------------------------------------------
  const repeat = (paths, p, ctx, guide, id) => {
    const b = ctx.bbox;
    const cx = b ? b.cx : 0; const cy = b ? b.cy : 0;
    let count = Math.max(1, Math.min(num(R.count && R.count.max, 200), Math.round(num(p.count, D.count))));
    const per = Math.max(1, ptsOf(paths));
    const budget = Math.max(1000, num(ctx.preview ? T.previewMaxPointsTotal : T.maxPointsTotal, 800000));
    let notice = '';
    if (count * per > budget) {
      count = Math.max(1, Math.floor(budget / per));
      notice = `Follow path drew ${count} copies to stay within the point budget. Lower Count, or thin the art first.`;
    }
    setNotice(id, notice);
    const [f0, f1] = range01(p);
    const d0 = f0 * guide.total; const d1 = f1 * guide.total;
    const full = guide.closed && f1 - f0 >= 0.9999;
    const sA = num(p.scaleStart, D.scaleStart) / 100;
    const sB = num(p.scaleEnd, D.scaleEnd) / 100;
    const rot = (num(p.rotate, 0) * Math.PI) / 180;
    const off = num(p.offset, 0) * (p.flip ? -1 : 1);
    const out = [];
    for (let i = 0; i < count; i += 1) {
      const u = count === 1 ? 0.5 : (full ? i / count : i / (count - 1));
      const g = guide.at(d0 + (d1 - d0) * u);
      const s = (sA + (sB - sA) * (count === 1 ? 0.5 : i / (count - 1)));
      const ang = (p.align === false ? 0 : Math.atan2(g.ty, g.tx)) + rot;
      const ca = Math.cos(ang) * s; const sa = Math.sin(ang) * s;
      const ox = g.x + -g.ty * off; const oy = g.y + g.tx * off;
      for (let k = 0; k < paths.length; k += 1) {
        const path = paths[k];
        if (!Array.isArray(path) || path.length < 2) continue;
        const q = path.map((pt) => {
          const x = pt.x - cx; const y = pt.y - cy;
          const r = { x: ox + x * ca - y * sa, y: oy + x * sa + y * ca };
          if (pt.c) r.c = 1;
          return r;
        });
        if (path.meta) q.meta = copyMeta(path);
        out.push(q);
      }
    }
    return out;
  };

  // ---- Bend ---------------------------------------------------------------------------------------------------
  const bend = (paths, p, ctx, guide, id) => {
    setNotice(id, '');
    const b = ctx.bbox;
    const minX = b ? b.minX : 0; const w = b ? Math.max(1e-6, b.w) : 1; const cy = b ? b.cy : 0;
    const [f0, f1] = range01(p);
    const d0 = f0 * guide.total; const d1 = f1 * guide.total;
    const fit = p.stretch !== 'keep';
    const sign = p.flip ? -1 : 1;
    const off = num(p.offset, 0);
    return paths.map((path) => {
      if (!Array.isArray(path)) return path;
      const q = path.map((pt) => {
        const d = fit ? d0 + ((pt.x - minX) / w) * (d1 - d0) : d0 + (pt.x - minX);
        const g = guide.at(d);
        const v = sign * (pt.y - cy) + off;
        const r = { x: g.x - g.ty * v, y: g.y + g.tx * v };
        if (pt.c) r.c = 1;
        return r;
      });
      if (path.meta) q.meta = copyMeta(path);
      return q;
    });
  };

  E.register('followpath', {
    label: L.followpath || 'Follow path',
    category: 'distort',
    menuGroup: 'Distort',
    defaults: () => ({ ...D }),
    schema: [
      { key: 'mode', label: 'Mode', type: 'seg', options: [{ value: 'repeat', label: 'Repeat' }, { value: 'bend', label: 'Bend' }] },
      { key: 'guide', label: 'Guide', type: 'seg', options: [
        { value: 'line', label: 'Line' }, { value: 'arc', label: 'Arc' }, { value: 'wave', label: 'Wave' },
        { value: 'circle', label: 'Circle' }, { value: 'spiral', label: 'Spiral' }, { value: 'layer', label: 'Layer' },
      ] },
      { key: 'guideLayerId', label: 'Guide layer', type: 'custom' },
      { key: 'guideSize', label: 'Guide size', type: 'range', ...R.guideSize, showIf: (p) => p.guide !== 'layer' },
      { key: 'guideX', label: 'Guide X', type: 'range', ...R.guideX, showIf: (p) => p.guide !== 'layer' },
      { key: 'guideY', label: 'Guide Y', type: 'range', ...R.guideY, showIf: (p) => p.guide !== 'layer' },
      { key: 'count', label: 'Count', type: 'range', ...R.count, showIf: (p) => p.mode !== 'bend' },
      { key: 'start', label: 'Start', type: 'range', ...R.start },
      { key: 'end', label: 'End', type: 'range', ...R.end },
      { key: 'align', label: 'Face along path', type: 'checkbox', showIf: (p) => p.mode !== 'bend' },
      { key: 'rotate', label: 'Turn', type: 'angle', ...R.rotate, showIf: (p) => p.mode !== 'bend' },
      { key: 'scaleStart', label: 'Scale start', type: 'range', ...R.scaleStart, showIf: (p) => p.mode !== 'bend' },
      { key: 'scaleEnd', label: 'Scale end', type: 'range', ...R.scaleEnd, showIf: (p) => p.mode !== 'bend' },
      { key: 'stretch', label: 'Length', type: 'seg', options: [{ value: 'fit', label: 'Fit guide' }, { value: 'keep', label: 'Keep length' }], showIf: (p) => p.mode === 'bend' },
      { key: 'offset', label: 'Offset', type: 'range', ...R.offset },
      { key: 'flip', label: 'Other side', type: 'checkbox' },
    ],
    envelope: { strength: false, falloff: false, seed: false },
    pointwise: false,
    // The registry's post pass (bezier anchors) fits Bend's curves. Repeat copies straight points: no resample.
    needsResample: true,
    stepHint: (p) => (p.mode === 'bend' ? 1 : Infinity),
    apply(paths, p, ctx) {
      const id = ctx.effect && ctx.effect.id;
      const list = Array.isArray(paths) ? paths : [];
      if (!list.length) { setNotice(id, ''); return []; }
      const res = resolveGuide(p, ctx);
      if (!res.guide || res.guide.total < 1e-6) {
        setNotice(id, res.notice || 'The guide is too short to follow.');
        return list;
      }
      return p.mode === 'bend' ? bend(list, p, ctx, res.guide, id) : repeat(list, p, ctx, res.guide, id);
    },
    scaleParams(p, s) {
      const out = { ...p };
      ['guideX', 'guideY', 'offset'].forEach((k) => { out[k] = num(p[k], 0) * s; });
      return out;
    },
    summary: (p) => `${p.mode === 'bend' ? 'bend' : `${E.fmt(p.count)} copies`} · ${p.guide === 'layer' ? 'layer' : p.guide}`,
    // test hooks
    makeGuide,
    builtinGuide,
  });
})();
