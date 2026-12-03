/**
 * Dotscreen "Glyph Field" engine (w2-image-e).
 *
 * Used by halftone when `glyphMode` is on. One pen glyph per lattice node (square, hex,
 * golden-angle phyllotaxis or concentric rings): cross, plus, x, dash, ellipse, circle or a single
 * pen tap. Size, angle and aspect each come from the picture's tone, are held fixed, or follow one
 * Noise Rack channel. Arms longer than the pitch overlap their neighbors; collinear overlaps are
 * unioned so the lattice plots as one woven line instead of doubled ink. Tone bands choose pens.
 */
(() => {
  const Vectura = (window.Vectura = window.Vectura || {});
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  const num = (v, d) => (Number.isFinite(Number(v)) ? Number(v) : d);
  const TAU = Math.PI * 2;
  const GOLDEN = Math.PI * (3 - Math.sqrt(5));

  const SHAPES = ['cross', 'plus', 'ellipse', 'dash', 'x', 'circle', 'tap'];
  const LATTICES = ['square', 'hex', 'phyllotaxis', 'concentric'];

  // Lattice nodes in the rect-centered frame (mm), before the grid rotation is applied.
  const latticeNodes = (kind, pitch0, radius, cap) => {
    const out = [];
    // Over the cap: widen the node pitch evenly (never truncate), so the whole picture stays covered.
    const est = kind === 'hex' ? ((2 * radius + 2 * pitch0) ** 2) / (pitch0 * pitch0 * 0.866)
      : kind === 'square' ? ((2 * radius + 2 * pitch0) ** 2) / (pitch0 * pitch0)
        : (Math.PI * radius * radius) / (pitch0 * pitch0);
    const scale = est > cap * 0.95 ? Math.sqrt(est / (cap * 0.95)) : 1;
    const pitch = pitch0 * scale;
    if (scale > 1) out.subsampled = scale;
    if (kind === 'phyllotaxis') {
      const c = pitch / Math.sqrt(Math.PI);
      for (let i = 0; i < cap; i++) {
        const r = c * Math.sqrt(i + 0.5);
        if (r > radius) break;
        out.push({ x: r * Math.cos(i * GOLDEN), y: r * Math.sin(i * GOLDEN), k: i });
      }
    } else if (kind === 'concentric') {
      out.push({ x: 0, y: 0, k: 0 });
      for (let ring = 1; ring * pitch <= radius && out.length < cap; ring++) {
        const r = ring * pitch;
        const n = Math.max(1, Math.round((TAU * r) / pitch));
        for (let i = 0; i < n; i++) {
          const a = (i / n) * TAU + (ring % 2) * (Math.PI / n);
          out.push({ x: r * Math.cos(a), y: r * Math.sin(a), k: out.length });
        }
      }
    } else {
      const rowPitch = kind === 'hex' ? pitch * (Math.sqrt(3) / 2) : pitch;
      let iy = 0;
      for (let gy = -radius - pitch; gy <= radius + pitch && out.length < cap; gy += rowPitch, iy++) {
        const off = kind === 'hex' ? (iy & 1) * pitch * 0.5 : 0;
        for (let gx = -radius - pitch; gx <= radius + pitch; gx += pitch) out.push({ x: gx + off, y: gy, k: out.length });
      }
    }
    return out;
  };

  // Local-frame strokes for one glyph. h = half length (mm).
  const glyphStrokes = (shape, h) => {
    switch (shape) {
      case 'plus': return [[[-h, 0], [h, 0]], [[0, -h], [0, h]]];
      case 'cross': return [[[0, -h], [0, h]], [[-h * 0.6, -h * 0.35], [h * 0.6, -h * 0.35]]];
      case 'x': return [[[-h, -h], [h, h]], [[-h, h], [h, -h]]];
      case 'dash': return [[[-h, 0], [h, 0]]];
      case 'tap': return [[[-0.06, 0], [0.06, 0]]];
      case 'ellipse':
      case 'circle': {
        const rx = shape === 'circle' ? h * 0.6 : h; const ry = shape === 'circle' ? h * 0.6 : h * 0.55;
        const n = clamp(Math.ceil((TAU * Math.max(rx, ry)) / 0.8), 12, 40);
        const pts = [];
        for (let i = 0; i < n; i++) pts.push([rx * Math.cos((i / n) * TAU), ry * Math.sin((i / n) * TAU)]);
        pts.push(pts[0].slice());
        return [pts];
      }
      default: return [];
    }
  };

  // Union overlapping collinear 2-point segments so woven arms print once.
  const mergeCollinear = (segs) => {
    const groups = new Map();
    const rest = [];
    segs.forEach((s) => {
      if (s.length !== 2) { rest.push(s); return; }
      const dx = s[1].x - s[0].x; const dy = s[1].y - s[0].y;
      const len = Math.hypot(dx, dy);
      if (len < 1e-6) { rest.push(s); return; }
      let ang = Math.atan2(dy, dx); if (ang < 0) ang += Math.PI; if (ang >= Math.PI - 1e-9) ang = 0;
      const dirX = Math.cos(ang); const dirY = Math.sin(ang);
      const offset = -s[0].x * dirY + s[0].y * dirX;
      const key = `${Math.round((ang * 180) / Math.PI * 10)}|${Math.round(offset / 0.05)}`;
      const t0 = s[0].x * dirX + s[0].y * dirY; const t1 = s[1].x * dirX + s[1].y * dirY;
      let g = groups.get(key);
      if (!g) { g = { dirX, dirY, offset, spans: [], meta: s.meta }; groups.set(key, g); }
      g.spans.push([Math.min(t0, t1), Math.max(t0, t1)]);
    });
    const out = rest.slice();
    groups.forEach((g) => {
      g.spans.sort((a, b) => a[0] - b[0]);
      let cur = null;
      const emit = (sp) => {
        const seg = [
          { x: sp[0] * g.dirX - g.offset * g.dirY, y: sp[0] * g.dirY + g.offset * g.dirX },
          { x: sp[1] * g.dirX - g.offset * g.dirY, y: sp[1] * g.dirY + g.offset * g.dirX },
        ];
        seg.meta = { ...g.meta, merged: true };
        out.push(seg);
      };
      g.spans.forEach((sp) => {
        if (cur && sp[0] <= cur[1] + 0.02) cur[1] = Math.max(cur[1], sp[1]);
        else { if (cur) emit(cur); cur = sp.slice(); }
      });
      if (cur) emit(cur);
    });
    return out;
  };

  const generate = (p, ctx) => {
    const { luma, rectW, rectH, cx, cy, noiseField } = ctx;
    const halfW = rectW / 2; const halfH = rectH / 2;
    const pitch = Math.max(0.6, num(p.dotSpacing, 4.8));
    const lattice = LATTICES.includes(p.glyphLattice) ? p.glyphLattice : 'square';
    const shape = SHAPES.includes(p.glyphShape) ? p.glyphShape : 'cross';
    const maxSize = clamp(num(p.glyphMaxSize, 1), 0.1, 4);
    const minSize = clamp(num(p.glyphMinSize, 0.15), 0, maxSize);
    const baseAngle = (num(p.glyphAngle, 0) * Math.PI) / 180;
    const angleRange = (num(p.glyphAngleRange, 90) * Math.PI) / 180;
    const aspectRange = clamp(num(p.glyphAspectRange, 2), 1, 6);
    const threshold = clamp(num(p.dotThreshold, 4) / 100, 0, 0.99);
    const gridAngle = (num(p.gridAngle, 0) * Math.PI) / 180;
    const gc = Math.cos(gridAngle); const gs = Math.sin(gridAngle);
    const maxGlyphs = Math.max(50, Math.round(num(p.maxDots, 6000)));
    const jitter = clamp(num(p.dotJitter, 0) / 100, 0, 1) * pitch * 0.5;
    const bands = Math.round(clamp(num(p.glyphBands, 1), 1, 4));
    const merge = p.glyphMerge !== false;

    const srcOf = (key) => {
      const v = String(p[key] || 'tone');
      if (v === 'tone' || v === 'fixed') return v;
      const m = /^noise-(\d+)$/.exec(v);
      return m ? { ch: Number(m[1]) } : 'tone';
    };
    const sizeSrc = srcOf('glyphSizeSource');
    const angleSrc = srcOf('glyphAngleSource');
    const aspectSrc = srcOf('glyphAspectSource');
    const value01 = (src, tone, wx, wy, fixedValue) => {
      if (src === 'tone') return tone;
      if (src === 'fixed') return fixedValue;
      const fn = noiseField && noiseField.channel(src.ch);
      return fn ? clamp(0.5 + 0.5 * fn(wx, wy), 0, 1) : tone;
    };

    const pens = (Vectura.SETTINGS && Array.isArray(Vectura.SETTINGS.pens) ? Vectura.SETTINGS.pens : []).filter((pn) => pn && pn.id);
    const radius = Math.hypot(halfW, halfH);
    const notes = [];
    const nodes = latticeNodes(lattice, pitch, radius, 600000);
    if (nodes.subsampled) notes.push({ control: 'Dot Spacing', message: `Too many lattice nodes for this page; nodes were spread ${nodes.subsampled.toFixed(1)}x wider to cover the whole picture. Raise Dot Spacing to get an exact lattice.` });
    const hash = (k, s) => { let h = (Math.imul(k, 374761393) + Math.imul(s, 668265263)) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); h ^= h >>> 16; return (h >>> 0) / 4294967296; };

    const collected = [];
    let count = 0;
    for (let n = 0; n < nodes.length; n++) {
      const node = nodes[n];
      let lx = node.x * gc - node.y * gs; let ly = node.x * gs + node.y * gc;
      if (jitter > 0) { lx += (hash(node.k, 1) * 2 - 1) * jitter; ly += (hash(node.k, 2) * 2 - 1) * jitter; }
      if (lx < -halfW || lx > halfW || ly < -halfH || ly > halfH) continue;
      const darkness = 1 - luma((lx + halfW) / rectW, (ly + halfH) / rectH);
      if (darkness <= threshold) continue;
      const tone = clamp((darkness - threshold) / Math.max(1e-3, 1 - threshold), 0, 1);
      const wx = cx + lx; const wy = cy + ly;
      const size = minSize + (maxSize - minSize) * value01(sizeSrc, tone, wx, wy, 1);
      const rot = baseAngle + gridAngle + (value01(angleSrc, tone, wx, wy, 0.5) - 0.5) * 2 * angleRange;
      const asp = Math.exp((value01(aspectSrc, tone, wx, wy, 0.5) - 0.5) * 2 * Math.log(aspectRange));
      const sx = Math.sqrt(asp); const sy = 1 / Math.sqrt(asp);
      const rc = Math.cos(rot); const rs = Math.sin(rot);
      const h = (size * pitch) / 2;
      const penId = bands > 1 && pens.length > 1 ? pens[Math.min(bands - 1, Math.floor(tone * bands)) % pens.length].id : null;
      glyphStrokes(shape, h).forEach((stroke) => {
        const pts = stroke.map(([px, py]) => {
          const ax = px * sx; const ay = py * sy;
          return { x: wx + ax * rc - ay * rs, y: wy + ax * rs + ay * rc };
        });
        const closed = shape === 'ellipse' || shape === 'circle';
        pts.meta = { algorithm: 'halftone', glyph: shape };
        if (!closed) pts.meta.straight = true; // ellipse/circle samples stay fit-able so Curves can round them
        if (closed) pts.meta.closed = true;
        if (penId) pts.meta.penId = penId;
        collected.push(pts);
      });
      count++;
      if (count >= maxGlyphs) {
        notes.push({ control: 'Max Dots', message: `Stopped at ${maxGlyphs} glyphs. Raise Max Dots or Spacing to cover the whole picture.` });
        break;
      }
    }
    // Overlapping arms only exist when glyphs are longer than the pitch; merging per pen band.
    let out = collected;
    if (merge && (shape === 'plus' || shape === 'dash' || shape === 'x' || shape === 'cross')) {
      const byPen = new Map();
      collected.forEach((s) => { const k = s.meta.penId || ''; (byPen.get(k) || byPen.set(k, []).get(k)).push(s); });
      out = [];
      byPen.forEach((list, k) => {
        mergeCollinear(list).forEach((s) => { if (k) s.meta.penId = k; out.push(s); });
      });
    }
    Object.defineProperty(out, 'notes', { value: notes, enumerable: false, configurable: true });
    return out;
  };

  Vectura.HalftoneGlyph = { generate, latticeNodes, glyphStrokes, mergeCollinear, SHAPES, LATTICES };
})();
