/**
 * Fills2D (w3-fills-a): 2D fill styles for any closed shape (outer loops and holes, even-odd).
 *
 *   Vectura.Fills2D.generate(type, ctx) -> paths   (`.notes` = [{ control, message }] on the returned array)
 *
 * ctx: { regions, spacing (mm), cx, cy (fill centre, may be outside the shape), angleDeg, seed,
 *        params, clip(pts, regions) -> polylines, cfg }
 * Types: concentric, wave2d, organic, rays, scribble2d, hilbert, chords, octagram.
 * Budgets (cfg.MAX_PATHS / MAX_POINTS / MAX_STIPPLE / HILBERT_MAX_ORDER) raise spacing or lower detail and add a
 * note that names the Density control. Pure and DOM-free.
 */
(function registerFills2D(root) {
  'use strict';
  const Vectura = (root.Vectura = root.Vectura || {});
  const num = (v, d) => (v !== null && v !== '' && v !== undefined && Number.isFinite(Number(v)) ? Number(v) : d);
  const DEG = Math.PI / 180;

  const rng = (seed) => {
    let a = (Math.floor(num(seed, 1)) * 2654435761 + 1013904223) >>> 0;
    return () => {
      a = (a + 0x6D2B79F5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  };

  const insideEO = (regions, x, y) => {
    let inside = false;
    for (const poly of regions) {
      for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
        const a = poly[i]; const b = poly[j];
        if ((a.y > y) !== (b.y > y) && x < ((b.x - a.x) * (y - a.y)) / (b.y - a.y) + a.x) inside = !inside;
      }
    }
    return inside;
  };

  const boundsOf = (regions) => {
    let minX = Infinity; let minY = Infinity; let maxX = -Infinity; let maxY = -Infinity;
    for (const poly of regions) for (const p of poly) {
      if (p.x < minX) minX = p.x; if (p.x > maxX) maxX = p.x;
      if (p.y < minY) minY = p.y; if (p.y > maxY) maxY = p.y;
    }
    return { minX, minY, maxX, maxY };
  };

  const reachFrom = (regions, cx, cy) => {
    let r = 0;
    for (const poly of regions) for (const p of poly) r = Math.max(r, Math.hypot(p.x - cx, p.y - cy));
    return r;
  };

  const note = (list, control, message) => list.push({ control, message });

  const pushClipped = (out, clip, pts, regions) => {
    const pieces = clip(pts, regions);
    for (const piece of pieces) if (piece.length >= 2) out.push(piece);
  };

  // ---------- concentric ----------
  const concentric = (c, notes) => {
    const { regions, spacing, cx, cy, cfg, clip } = c;
    const R = reachFrom(regions, cx, cy);
    if (!(R > 0)) return [];
    let step = Math.max(spacing, 0.05) / R;
    const maxRings = cfg.MAX_PATHS;
    if (1 / step > maxRings) { step = 1 / maxRings; note(notes, 'Density', 'Too many rings: spacing was raised to fit. Lower Density to remove this limit.'); }
    const out = [];
    for (let k = 1; 1 - k * step > step * 0.25; k++) {
      const s = 1 - k * step;
      for (const poly of regions) {
        const ring = poly.map((p) => ({ x: cx + (p.x - cx) * s, y: cy + (p.y - cy) * s }));
        ring.push({ x: ring[0].x, y: ring[0].y });
        pushClipped(out, clip, ring, regions);
      }
    }
    return out;
  };

  // ---------- rays ----------
  const rays = (c, notes) => {
    const { regions, spacing, cx, cy, angleDeg, cfg, clip } = c;
    const R = reachFrom(regions, cx, cy);
    if (!(R > 0)) return [];
    let count = Math.max(12, Math.round((2 * Math.PI * R * 0.5) / Math.max(spacing, 0.05)));
    if (count > cfg.MAX_PATHS) { count = cfg.MAX_PATHS; note(notes, 'Density', 'Too many rays: the count was capped. Lower Density to remove this limit.'); }
    count += count % 2; // alternate long and short rays
    const out = [];
    for (let i = 0; i < count; i++) {
      const a = (i / count) * Math.PI * 2 + angleDeg * DEG;
      const r0 = i % 2 === 0 ? 0 : R * 0.45;
      pushClipped(out, clip, [
        { x: cx + Math.cos(a) * r0, y: cy + Math.sin(a) * r0 },
        { x: cx + Math.cos(a) * (R + 1), y: cy + Math.sin(a) * (R + 1) },
      ], regions);
    }
    return out;
  };

  // ---------- Archimedean chords ----------
  const chords = (c, notes) => {
    const { regions, spacing, cx, cy, cfg, clip, params } = c;
    const R = reachFrom(regions, cx, cy);
    if (!(R > 0)) return [];
    const skip = Math.max(2, Math.min(40, Math.round(num(params.chordStep, 5))));
    const perTurn = 36;
    let turns = R / Math.max(spacing, 0.05);
    let n = Math.ceil(turns * perTurn);
    if (n > cfg.MAX_PATHS) { n = cfg.MAX_PATHS; turns = n / perTurn; note(notes, 'Density', 'Too many chords: the spiral was cut short. Lower Density to remove this limit.'); }
    const pts = [];
    for (let i = 0; i <= n + skip; i++) {
      const th = (i / perTurn) * Math.PI * 2 + c.angleDeg * DEG;
      const r = (i / perTurn) * Math.max(spacing, 0.05);
      pts.push({ x: cx + Math.cos(th) * r, y: cy + Math.sin(th) * r });
    }
    const out = [];
    for (let i = 0; i + skip < pts.length; i++) {
      if (Math.hypot(pts[i].x - cx, pts[i].y - cy) > R + spacing * skip) break;
      pushClipped(out, clip, [pts[i], pts[i + skip]], regions);
    }
    return out;
  };

  // ---------- octagram spiral ----------
  const octagram = (c, notes) => {
    const { regions, spacing, cx, cy, cfg, clip, params } = c;
    const R = reachFrom(regions, cx, cy);
    if (!(R > 0)) return [];
    const pts = Math.max(5, Math.min(24, Math.round(num(params.starPoints, 8))));
    let stp = Math.max(2, Math.round(num(params.starStep, 3)));
    // a star {n/k} needs gcd(n, k) = 1 to be a single closed loop; walk to the nearest valid step
    const gcd = (a, b) => (b ? gcd(b, a % b) : a);
    while (gcd(pts, stp) !== 1 && stp < pts - 1) stp++;
    if (stp >= pts) stp = Math.max(2, pts - 1);
    const twist = num(params.starTwist, 4) * DEG;
    let count = Math.ceil(R / Math.max(spacing, 0.05));
    if (count > cfg.MAX_PATHS / 4) { count = Math.floor(cfg.MAX_PATHS / 4); note(notes, 'Density', 'Too many stars: the count was capped. Lower Density to remove this limit.'); }
    const out = [];
    for (let k = 0; k < count; k++) {
      const rad = R * (1 - k / count) + 0.5;
      if (rad < spacing * 0.5) break;
      const rot = c.angleDeg * DEG + k * twist;
      const ring = [];
      for (let i = 0; i <= pts; i++) {
        const idx = (i * stp) % pts;
        const a = (idx / pts) * Math.PI * 2 + rot;
        ring.push({ x: cx + Math.cos(a) * rad, y: cy + Math.sin(a) * rad });
      }
      pushClipped(out, clip, ring, regions);
    }
    return out;
  };

  // ---------- Hilbert curve ----------
  const hilbertD2xy = (order, d) => {
    let x = 0; let y = 0; let t = d;
    for (let s = 1; s < (1 << order); s <<= 1) {
      const rx = 1 & (t >> 1);
      const ry = 1 & (t ^ rx);
      if (ry === 0) {
        if (rx === 1) { x = s - 1 - x; y = s - 1 - y; }
        const tmp = x; x = y; y = tmp;
      }
      x += s * rx; y += s * ry;
      t >>= 2;
    }
    return { x, y };
  };

  const hilbert = (c, notes) => {
    const { regions, spacing, cx, cy, cfg, clip } = c;
    const b = boundsOf(regions);
    // A square centred on the fill centre that covers the whole shape.
    const half = Math.max(Math.abs(b.minX - cx), Math.abs(b.maxX - cx), Math.abs(b.minY - cy), Math.abs(b.maxY - cy), 1e-3);
    const side = half * 2;
    let order = Math.max(1, Math.ceil(Math.log2(side / Math.max(spacing, 0.05))));
    if (order > cfg.HILBERT_MAX_ORDER) { order = cfg.HILBERT_MAX_ORDER; note(notes, 'Density', 'The Hilbert curve is capped at order ' + cfg.HILBERT_MAX_ORDER + ' to stay fast. Lower Density or fill a smaller shape for finer cells.'); }
    const cells = 1 << order;
    const cell = side / cells;
    const a = c.angleDeg * DEG; const ca = Math.cos(a); const sa = Math.sin(a);
    const total = cells * cells;
    const poly = [];
    for (let d = 0; d < total; d++) {
      const p = hilbertD2xy(order, d);
      const lx = -half + (p.x + 0.5) * cell;
      const ly = -half + (p.y + 0.5) * cell;
      poly.push({ x: cx + lx * ca - ly * sa, y: cy + lx * sa + ly * ca });
    }
    // Clip in chunks so a pen-down curve is only split where it leaves the shape.
    const out = [];
    pushClipped(out, clip, poly, regions);
    return out;
  };

  // ---------- organic stipple ----------
  const organic = (c, notes) => {
    const { regions, spacing, cx, cy, cfg, params } = c;
    const rand = rng(c.seed);
    const b = boundsOf(regions);
    const R = Math.max(reachFrom(regions, cx, cy), 1);
    const bias = Math.max(0, Math.min(1, num(params.stippleBias, 0)));
    const area = Math.max(1, (b.maxX - b.minX) * (b.maxY - b.minY));
    let sp = Math.max(spacing, 0.1);
    const estimate = area / (sp * sp);
    if (estimate > cfg.MAX_STIPPLE * 1.2) {
      sp = Math.sqrt(area / (cfg.MAX_STIPPLE * 1.2));
      note(notes, 'Density', 'Too many dots: spacing was raised to keep the shape fast. Lower Density to remove this limit.');
    }
    const radiusAt = (x, y) => sp * (1 + bias * 1.5 * (Math.hypot(x - cx, y - cy) / R));
    const maxR = sp * (1 + bias * 1.5);
    const cs = maxR;
    const grid = new Map();
    const key = (ix, iy) => ix * 73856093 ^ iy * 19349663;
    const pts = [];
    const near = (x, y, r) => {
      const ix = Math.floor(x / cs); const iy = Math.floor(y / cs);
      for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) {
        const cell = grid.get(key(ix + dx, iy + dy));
        if (!cell) continue;
        for (const q of cell) if (Math.hypot(q.x - x, q.y - y) < r) return true;
      }
      return false;
    };
    const dotR = Math.max(0.12, num(c.penWidthMm, 0.3) * 0.55);
    const tries = Math.min(cfg.MAX_STIPPLE * 12, Math.ceil(estimate * 9) + 200);
    for (let t = 0; t < tries && pts.length < cfg.MAX_STIPPLE; t++) {
      const x = b.minX + rand() * (b.maxX - b.minX);
      const y = b.minY + rand() * (b.maxY - b.minY);
      if (!insideEO(regions, x, y)) continue;
      // the whole little ring must sit inside the shape
      if (!insideEO(regions, x + dotR, y) || !insideEO(regions, x - dotR, y) || !insideEO(regions, x, y + dotR) || !insideEO(regions, x, y - dotR)) continue;
      const r = radiusAt(x, y) * 0.9;
      if (near(x, y, r)) continue;
      const p = { x, y };
      pts.push(p);
      const k = key(Math.floor(x / cs), Math.floor(y / cs));
      (grid.get(k) || grid.set(k, []).get(k)).push(p);
    }
    const out = [];
    for (const p of pts) {
      const ring = [];
      for (let i = 0; i <= 8; i++) {
        const a = (i / 8) * Math.PI * 2;
        ring.push({ x: p.x + Math.cos(a) * dotR, y: p.y + Math.sin(a) * dotR });
      }
      out.push(ring);
    }
    return out;
  };

  // ---------- scribble line ----------
  const scribble2d = (c, notes) => {
    const { regions, spacing, cx, cy, cfg } = c;
    const rand = rng(c.seed);
    const b = boundsOf(regions);
    const area = Math.max(1, (b.maxX - b.minX) * (b.maxY - b.minY));
    const sp = Math.max(spacing, 0.1);
    // Total length so lines sit about `spacing` apart on average.
    let length = area / sp;
    const stepLen = sp * 0.35;
    let steps = Math.ceil(length / stepLen);
    if (steps > cfg.MAX_POINTS) { steps = cfg.MAX_POINTS; note(notes, 'Density', 'The scribble was cut short to keep the shape fast. Lower Density to remove this limit.'); }
    // start nearest to the fill centre that is inside the shape
    let x = cx; let y = cy;
    if (!insideEO(regions, x, y)) {
      for (let t = 0; t < 2000; t++) {
        const px = b.minX + rand() * (b.maxX - b.minX); const py = b.minY + rand() * (b.maxY - b.minY);
        if (insideEO(regions, px, py)) { x = px; y = py; break; }
      }
    }
    let ang = rand() * Math.PI * 2;
    let turn = 0;
    const path = [{ x, y }];
    for (let i = 0; i < steps; i++) {
      turn = turn * 0.82 + (rand() - 0.5) * 0.9;
      let na = ang + turn;
      let nx = x + Math.cos(na) * stepLen; let ny = y + Math.sin(na) * stepLen;
      let tries = 0;
      while (!insideEO(regions, nx, ny) && tries < 12) {
        na = ang + Math.PI * (0.5 + rand() * 1.0); // bounce back into the shape
        nx = x + Math.cos(na) * stepLen; ny = y + Math.sin(na) * stepLen; tries++;
      }
      if (tries >= 12) continue;
      ang = na; x = nx; y = ny;
      path.push({ x, y });
    }
    return path.length >= 2 ? [path] : [];
  };

  // ---------- capped wave ----------
  const hash2 = (ix, iy, seed) => {
    let h = (ix * 374761393 + iy * 668265263 + seed * 2147483647) | 0;
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    h ^= h >>> 16;
    return ((h >>> 0) / 4294967295) * 2 - 1;
  };
  const noise2 = (x, y, seed) => {
    const ix = Math.floor(x); const iy = Math.floor(y);
    const fx = x - ix; const fy = y - iy;
    const sx = fx * fx * (3 - 2 * fx); const sy = fy * fy * (3 - 2 * fy);
    const a = hash2(ix, iy, seed); const b = hash2(ix + 1, iy, seed);
    const c2 = hash2(ix, iy + 1, seed); const d = hash2(ix + 1, iy + 1, seed);
    return (a + (b - a) * sx) + ((c2 + (d - c2) * sx) - (a + (b - a) * sx)) * sy;
  };

  // Unit-amplitude displacement of line `i` at along-line position x (rotated frame, mm).
  const waveShape = (form, lambda, phaseRad, seed, spacing) => {
    const TAU = Math.PI * 2;
    if (form === 'zigzag') return (i, x) => { const u = (x / lambda + (i * phaseRad) / TAU) % 1; const w = u < 0 ? u + 1 : u; return w < 0.5 ? 4 * w - 1 : 3 - 4 * w; };
    if (form === 'square') return (i, x) => { const u = (x / lambda + (i * phaseRad) / TAU) % 1; const w = u < 0 ? u + 1 : u; return w < 0.5 ? 1 : -1; };
    if (form === 'noise') return (i, x) => noise2(x / lambda + (i * phaseRad) / TAU, (i * spacing) / lambda, seed);
    return (i, x) => Math.sin((x / lambda) * TAU + i * phaseRad);
  };

  // Largest vertical gap change between two neighbouring lines, for a unit amplitude.
  const maxNeighbourDiff = (shape, lambda) => {
    let m = 0;
    const periods = 24;
    const perPeriod = 20;
    for (let i = 0; i < 24; i++) {
      for (let s = 0; s < periods * perPeriod; s++) {
        const x = (s / perPeriod) * lambda;
        m = Math.max(m, Math.abs(shape(i + 1, x) - shape(i, x)));
      }
    }
    return m;
  };

  const wave2d = (c, notes) => {
    const { regions, spacing, cfg, clip, params, fill } = c;
    const form = params.waveForm || 'smooth';
    const freq = Math.max(0.1, num(fill.waveFrequency, 1));
    const lambda = Math.max(spacing * 1.5 / freq, 0.2);
    const phase = num(params.wavePhase, 0) * DEG;
    const cross = params.waveCross === 'on' || params.waveCross === true;
    const amplitude = Math.max(0, num(fill.amplitude, 1));
    const sp = Math.max(spacing, 0.05);
    let amp = sp * 0.4 * amplitude;
    const shape = waveShape(form, lambda, phase, Math.floor(num(c.seed, 1)), sp);
    if (!cross) {
      const m = maxNeighbourDiff(shape, lambda);
      if (m > 1e-6) {
        const cap = (sp * cfg.WAVE_CAP_MARGIN) / m;
        if (amp > cap) {
          amp = cap;
          note(notes, 'Amplitude', 'Wave amplitude was lowered to ' + (cap / sp * 100 / 40).toFixed(2) + ' so neighbouring lines never touch. Turn on Let lines cross to use the full amplitude.');
        }
      }
    }
    const a = c.angleDeg * DEG; const ca = Math.cos(a); const sa = Math.sin(a);
    const rot = regions.map((poly) => poly.map((p) => ({ x: p.x * ca + p.y * sa, y: -p.x * sa + p.y * ca })));
    const b = boundsOf(rot);
    const unrot = (p) => ({ x: p.x * ca - p.y * sa, y: p.x * sa + p.y * ca });
    const anchor = c.anchorY || 0; // rotated-frame y of a lattice row
    const rowStart = Math.ceil((b.minY - amp - anchor) / sp) * sp + anchor;
    const out = [];
    let points = 0;
    const stepX = form === 'noise' ? lambda / 20 : lambda / 14;
    for (let y = rowStart, row = Math.round((rowStart - anchor) / sp); y <= b.maxY + amp + 1e-6; y += sp, row++) {
      const raw = [];
      if (form === 'square' || form === 'zigzag') {
        const x0 = b.minX - lambda; const x1 = b.maxX + lambda;
        const half = lambda / 2;
        const shift = ((row * phase) / (Math.PI * 2)) * lambda;
        let k0 = Math.floor((x0 + shift) / half);
        for (let x = k0 * half - shift; x <= x1; x += half) {
          if (form === 'square') {
            const hi = shape(row, x + half * 0.5) > 0;
            const vy = y + (hi ? amp : -amp);
            raw.push({ x, y: vy }, { x: x + half, y: vy });
          } else {
            raw.push({ x, y: y + amp * shape(row, x) });
          }
        }
      } else {
        for (let x = b.minX - stepX; x <= b.maxX + stepX; x += stepX) raw.push({ x, y: y + amp * shape(row, x) });
      }
      points += raw.length;
      if (points > cfg.MAX_POINTS) { note(notes, 'Density', 'The wave was cut short to keep the shape fast. Lower Density to remove this limit.'); break; }
      pushClipped(out, clip, raw.map(unrot), regions);
    }
    return out;
  };

  const TYPES = { concentric, rays, chords, octagram, hilbert, organic, scribble2d, wave2d };

  const generate = (type, ctx) => {
    const fn = TYPES[type];
    const notes = [];
    if (!fn) { const none = []; none.notes = notes; return none; }
    const out = fn(ctx, notes) || [];
    out.notes = notes;
    return out;
  };

  Vectura.Fills2D = { generate, types: Object.keys(TYPES), insideEO, boundsOf };
  if (typeof module !== 'undefined' && module.exports) module.exports = Vectura.Fills2D;
}(typeof window !== 'undefined' ? window : globalThis));
