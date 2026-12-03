/**
 * FillsB (w3-fills-b) - tone from fill colour, plus the Flow lines, Triangles, Honeycomb, Dashes and
 * Layered flow hatch shape fills.
 *
 *   FillsB.handles(fill)                         -> true when this module owns the record
 *   FillsB.run(fill, generateAgain, helpers)     -> paths | null (null = not ours)
 *   FillsB.toneFactor(grey)                      -> spacing multiplier, or null when the shape stays empty
 *   FillsB.greyOf(fill)                          -> 0 (black) .. 1 (white)
 *
 * Tone from fill colour: when `fill.toneFromColor` is on, the spacing of the chosen fill follows the grey of the
 * shape. Black keeps the Density spacing. Grey widens it linearly up to MAX_SPACING_FACTOR (10x). A grey at or
 * above EMPTY_GREY draws nothing. The module re-runs the normal generator with a smaller density, so every
 * existing fill type works unchanged. With the switch off nothing here runs and output is identical.
 *
 * `helpers` = { getFillRegions, insetPolygon, polyArea } (pattern.js internals). Pure otherwise; DOM-free.
 * All lengths are mm. Output polylines carry optional `meta` (pen id and role for layered hatching).
 */
(function registerFillsB(root) {
  'use strict';
  const Vectura = (root.Vectura = root.Vectura || {});
  const cfg = () => Vectura.FILLS_B_CONFIG || {};
  const C = (key, fallback) => (cfg()[key] !== undefined ? cfg()[key] : fallback);

  const NEW_TYPES = ['flowlines', 'triangles', 'honeycomb', 'dashes', 'flowlayers'];
  const DENSITY_SPACING_REF = 16;

  const on = (v) => v === true || v === 'on' || v === 'true' || v === 1;
  const num = (v, d) => (v !== null && v !== '' && v !== undefined && Number.isFinite(Number(v)) ? Number(v) : d);
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

  const addNote = (paths, control, message) => {
    if (!paths.notes) Object.defineProperty(paths, 'notes', { value: [], enumerable: false, writable: true, configurable: true });
    paths.notes.push({ control, message });
    return paths;
  };
  const publishNotes = (fill, paths) => {
    const ext = Vectura.FillsExt;
    if (!ext || !ext.setNotes || fill.id == null) return;
    ext.setNotes(fill.id, (paths && paths.notes) || []);
  };

  // ---------------------------------------------------------------- tone

  const parseHexGrey = (hex) => {
    const m = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(String(hex || '').trim());
    if (!m) return null;
    let h = m[1];
    if (h.length === 3) h = h.split('').map((c) => c + c).join('');
    const r = parseInt(h.slice(0, 2), 16) / 255;
    const g = parseInt(h.slice(2, 4), 16) / 255;
    const b = parseInt(h.slice(4, 6), 16) / 255;
    return 0.299 * r + 0.587 * g + 0.114 * b;
  };
  // A colour string on the record (toneColor) wins over the numeric grey.
  const greyOf = (fill) => {
    const fromHex = fill && fill.toneColor ? parseHexGrey(fill.toneColor) : null;
    if (fromHex !== null) return clamp(fromHex, 0, 1);
    return clamp(num(fill && fill.toneGrey, 0.5), 0, 1);
  };
  const toneFactor = (grey) => {
    const empty = C('EMPTY_GREY', 0.95);
    const max = C('MAX_SPACING_FACTOR', 10);
    if (grey >= empty) return null;
    return 1 + (max - 1) * (grey / empty);
  };

  // ---------------------------------------------------------------- geometry helpers

  const normalizeRegions = (regions) => (regions || [])
    .map((r) => (Array.isArray(r) ? r.filter((p) => p && Number.isFinite(p.x) && Number.isFinite(p.y)) : []))
    .filter((r) => r.length >= 3);

  const boundsOf = (regions) => {
    let x0 = Infinity; let y0 = Infinity; let x1 = -Infinity; let y1 = -Infinity;
    regions.forEach((r) => r.forEach((p) => {
      if (p.x < x0) x0 = p.x; if (p.x > x1) x1 = p.x;
      if (p.y < y0) y0 = p.y; if (p.y > y1) y1 = p.y;
    }));
    return { x0, y0, x1, y1 };
  };

  // Even-odd containment across every loop (outer loops and holes).
  const insideRegions = (regions, x, y) => {
    let inside = false;
    for (let r = 0; r < regions.length; r += 1) {
      const loop = regions[r];
      for (let i = 0, j = loop.length - 1; i < loop.length; j = i, i += 1) {
        const a = loop[i]; const b = loop[j];
        if ((a.y > y) !== (b.y > y) && x < ((b.x - a.x) * (y - a.y)) / (b.y - a.y) + a.x) inside = !inside;
      }
    }
    return inside;
  };

  // Parameters t in (0,1) where segment p->q crosses a region edge, sorted.
  const segmentCrossings = (regions, p, q) => {
    const out = [];
    const dx = q.x - p.x; const dy = q.y - p.y;
    for (let r = 0; r < regions.length; r += 1) {
      const loop = regions[r];
      for (let i = 0, j = loop.length - 1; i < loop.length; j = i, i += 1) {
        const a = loop[j]; const b = loop[i];
        const ex = b.x - a.x; const ey = b.y - a.y;
        const den = dx * ey - dy * ex;
        if (Math.abs(den) < 1e-12) continue;
        const t = ((a.x - p.x) * ey - (a.y - p.y) * ex) / den;
        const u = ((a.x - p.x) * dy - (a.y - p.y) * dx) / den;
        if (t > 0 && t < 1 && u >= 0 && u < 1) out.push(t);
      }
    }
    return out.sort((m, n) => m - n);
  };

  // Inside intervals [t0, t1] (fractions of p->q) of a segment, even-odd over all loops.
  const insideIntervals = (regions, p, q) => {
    const ts = segmentCrossings(regions, p, q);
    let state = insideRegions(regions, p.x, p.y);
    const out = [];
    let start = state ? 0 : null;
    ts.forEach((t) => {
      if (state) { if (t > start) out.push([start, t]); start = null; } else { start = t; }
      state = !state;
    });
    if (state && start !== null && start < 1) out.push([start, 1]);
    return out;
  };

  // Clip a polyline (closed = repeat first point at the end) to the regions; returns the inside pieces.
  const clipPolyline = (pts, regions) => {
    const pieces = [];
    let cur = null;
    const lerp = (p, q, t) => ({ x: p.x + (q.x - p.x) * t, y: p.y + (q.y - p.y) * t });
    for (let i = 0; i + 1 < pts.length; i += 1) {
      const p = pts[i]; const q = pts[i + 1];
      const ivs = insideIntervals(regions, p, q);
      ivs.forEach(([t0, t1]) => {
        const a = t0 <= 0 ? p : lerp(p, q, t0);
        const b = t1 >= 1 ? q : lerp(p, q, t1);
        const continues = cur && t0 <= 0 && Math.hypot(cur[cur.length - 1].x - a.x, cur[cur.length - 1].y - a.y) < 1e-6;
        if (continues) cur.push(b);
        else { if (cur && cur.length >= 2) pieces.push(cur); cur = [a, b]; }
        if (t1 < 1) { pieces.push(cur); cur = null; }
      });
      if (!ivs.length && cur) { if (cur.length >= 2) pieces.push(cur); cur = null; }
    }
    if (cur && cur.length >= 2) pieces.push(cur);
    return pieces.filter((pc) => pc.length >= 2);
  };

  // Parallel lines at `angleDeg`, `spacing` apart, each clipped to the regions -> [{ row, a, b, s0, s1 }]
  // (row index, end points, and the along-line coordinate of the ends from the rotated origin).
  const hatchRows = (regions, spacing, angleDeg, bounds) => {
    const a = (angleDeg * Math.PI) / 180;
    const ux = Math.cos(a); const uy = Math.sin(a);
    const nx = -uy; const ny = ux;
    const corners = [[bounds.x0, bounds.y0], [bounds.x1, bounds.y0], [bounds.x1, bounds.y1], [bounds.x0, bounds.y1]];
    let nMin = Infinity; let nMax = -Infinity; let sMin = Infinity; let sMax = -Infinity;
    corners.forEach(([x, y]) => {
      const n = x * nx + y * ny; const s = x * ux + y * uy;
      if (n < nMin) nMin = n; if (n > nMax) nMax = n;
      if (s < sMin) sMin = s; if (s > sMax) sMax = s;
    });
    const rows = [];
    // Rows sit half a spacing off the axes so a row never lies exactly on a box edge (a degenerate crossing).
    const first = Math.ceil(nMin / spacing - 0.5);
    for (let k = first; (k + 0.5) * spacing <= nMax + 1e-9; k += 1) {
      const n = (k + 0.5) * spacing;
      const p = { x: nx * n + ux * (sMin - 1), y: ny * n + uy * (sMin - 1) };
      const q = { x: nx * n + ux * (sMax + 1), y: ny * n + uy * (sMax + 1) };
      const len = sMax - sMin + 2;
      insideIntervals(regions, p, q).forEach(([t0, t1]) => {
        const s0 = sMin - 1 + t0 * len; const s1 = sMin - 1 + t1 * len;
        if (s1 - s0 < 1e-4) return;
        rows.push({
          row: k,
          a: { x: nx * n + ux * s0, y: ny * n + uy * s0 },
          b: { x: nx * n + ux * s1, y: ny * n + uy * s1 },
          s0,
          s1,
        });
      });
    }
    return rows;
  };

  const spacingOf = (fill) => {
    const raw = Number.isFinite(fill.density) ? fill.density : 5;
    return raw > 0 ? DENSITY_SPACING_REF / raw : DENSITY_SPACING_REF;
  };

  const effectiveRegions = (fill, helpers) => {
    const regions = normalizeRegions(helpers.getFillRegions(fill));
    const pad = num(fill.padding, 0);
    if (!(pad > 0)) return regions;
    return normalizeRegions(regions.map((r) => helpers.insetPolygon(r, helpers.polyArea(r) > 0 ? pad : -pad)).filter(Boolean));
  };

  // Raise `spacing` so the estimated point count stays under `budget`; adds a note naming Density.
  const fitSpacing = (paths, spacing, areaMm2, pointsPerArea, budget, label) => {
    const est = areaMm2 * pointsPerArea / (spacing * spacing);
    if (est <= budget) return spacing;
    const next = Math.sqrt(areaMm2 * pointsPerArea / budget);
    addNote(paths, 'Density', `${label} would need about ${Math.round(est).toLocaleString('en-US')} points, so the spacing was raised to keep the app responsive. Lower Density to choose the spacing yourself.`);
    return next;
  };

  // ---------------------------------------------------------------- dashes

  const dashFill = (fill, regions) => {
    const out = [];
    const bounds = boundsOf(regions);
    const area = Math.max(1, (bounds.x1 - bounds.x0) * (bounds.y1 - bounds.y0));
    let spacing = Math.max(0.2, spacingOf(fill));
    const dash = Math.max(0.1, num(fill.dashLength, 3));
    const gap = Math.max(0, num(fill.dashGap, 1.5));
    const stagger = clamp(num(fill.dashStagger, 0.5), 0, 1);
    const period = dash + gap;
    const dashEst = area / (spacing * period);
    if (dashEst > C('MAX_DASHES', 60000)) {
      spacing = area / (period * C('MAX_DASHES', 60000));
      addNote(out, 'Density', `This dash fill would need about ${Math.round(dashEst).toLocaleString('en-US')} dashes, so the row spacing was raised. Lower Density, or raise Dash gap, to choose it yourself.`);
    }
    const rows = hatchRows(regions, spacing, num(fill.angle, 0), bounds);
    const ang = (num(fill.angle, 0) * Math.PI) / 180;
    const ux = Math.cos(ang); const uy = Math.sin(ang);
    const maxDashes = C('MAX_DASHES', 60000);
    let count = 0;
    let capped = false;
    for (let r = 0; r < rows.length && !capped; r += 1) {
      const row = rows[r];
      const phase = ((row.row * stagger * period) % period + period) % period;
      // dashes start at s = phase + m * period (absolute along-line coordinate)
      let m = Math.floor((row.s0 - phase) / period);
      for (; ; m += 1) {
        const ds0 = phase + m * period;
        if (ds0 >= row.s1) break;
        const ds1 = ds0 + dash;
        const s0 = Math.max(ds0, row.s0); const s1 = Math.min(ds1, row.s1);
        if (s1 - s0 < 0.05) continue;
        const o = (s0 - row.s0);
        const len = s1 - s0;
        out.push([
          { x: row.a.x + ux * o, y: row.a.y + uy * o },
          { x: row.a.x + ux * (o + len), y: row.a.y + uy * (o + len) },
        ]);
        count += 1;
        if (count >= maxDashes) { capped = true; break; }
      }
    }
    if (capped) addNote(out, 'Density', 'Dash fill stopped at its dash limit. Lower Density or raise Dash gap to cover the whole shape.');
    return out;
  };

  // ---------------------------------------------------------------- honeycomb

  const rotatePts = (pts, cx, cy, ang) => {
    const c = Math.cos(ang); const s = Math.sin(ang);
    return pts.map((p) => ({ x: cx + (p.x - cx) * c - (p.y - cy) * s, y: cy + (p.x - cx) * s + (p.y - cy) * c }));
  };

  const honeycombFill = (fill, regions) => {
    const out = [];
    const bounds = boundsOf(regions);
    const cx = (bounds.x0 + bounds.x1) / 2; const cy = (bounds.y0 + bounds.y1) / 2;
    const spacing = Math.max(0.3, spacingOf(fill));
    const w0 = bounds.x1 - bounds.x0; const h0 = bounds.y1 - bounds.y0;
    const diag = Math.hypot(w0, h0) / 2 + 2;
    let R = Math.max(0.3, spacing * C('HONEY_RADIUS_FACTOR', 1.2));
    R = fitSpacing(out, R, (diag * 2) * (diag * 2), 5, C('MAX_POINTS', 400000) / 4, 'This honeycomb') ;
    const w = Math.sqrt(3) * R;
    const ang = (num(fill.angle, 0) * Math.PI) / 180;
    const rows = Math.ceil((diag * 2) / (1.5 * R)) + 2;
    const cols = Math.ceil((diag * 2) / (w / 2)) + 4;
    const x00 = cx - diag - w; const y00 = cy - diag - R;
    const pieces = [];
    for (let j = 0; j <= rows + 1; j += 1) {
      const cyRow = y00 + j * 1.5 * R + R; // centre line of this hex row
      const xOff = (j % 2) * (w / 2);
      const zig = [];
      for (let i = 0; i <= cols; i += 1) {
        const x = x00 + xOff + i * (w / 2);
        zig.push({ x, y: cyRow - R + (i % 2 ? R / 2 : 0) });
      }
      pieces.push(zig);
      if (j > rows) continue;
      for (let i = 1; i <= cols; i += 2) {
        const x = x00 + xOff + i * (w / 2);
        pieces.push([{ x, y: cyRow - R / 2 }, { x, y: cyRow + R / 2 }]);
      }
    }
    pieces.forEach((pc) => {
      clipPolyline(rotatePts(pc, cx, cy, ang), regions).forEach((seg) => out.push(seg));
    });
    return out;
  };

  // ---------------------------------------------------------------- triangles

  const triangleFill = (fill, regions) => {
    const out = [];
    const bounds = boundsOf(regions);
    const cx = (bounds.x0 + bounds.x1) / 2; const cy = (bounds.y0 + bounds.y1) / 2;
    const area = Math.max(1, (bounds.x1 - bounds.x0) * (bounds.y1 - bounds.y0));
    const inset = clamp(num(fill.triInset, 0), 0, 0.9);
    let H = Math.max(0.3, spacingOf(fill) * C('TRIANGLE_HEIGHT_FACTOR', 1.5));
    H = fitSpacing(out, H, area, 6, C('MAX_POINTS', 400000) / 3, 'These triangles');
    const angle = num(fill.angle, 0);
    if (inset <= 0) {
      // Shared edges: three line families 60 degrees apart (a triangular lattice).
      [0, 60, 120].forEach((off) => {
        hatchRows(regions, H, angle + off, bounds).forEach((row) => out.push([row.a, row.b]));
      });
      return out;
    }
    // Separate triangles, each shrunk about its centroid so a gap shows between neighbours.
    const side = (2 * H) / Math.sqrt(3);
    const diag = Math.hypot(bounds.x1 - bounds.x0, bounds.y1 - bounds.y0) / 2 + side;
    const rows = Math.ceil((diag * 2) / H) + 2;
    const cols = Math.ceil((diag * 2) / side) + 3;
    const ang = (angle * Math.PI) / 180;
    const keep = 1 - inset;
    for (let j = 0; j < rows; j += 1) {
      const y0 = cy - diag + j * H; const y1 = y0 + H;
      for (let i = 0; i < cols; i += 1) {
        const x = cx - diag + i * side + (j % 2 ? side / 2 : 0) - side;
        const tris = [
          [{ x, y: y1 }, { x: x + side, y: y1 }, { x: x + side / 2, y: y0 }],                       // apex up
          [{ x: x + side / 2, y: y0 }, { x: x + side * 1.5, y: y0 }, { x: x + side, y: y1 }],       // apex down
        ];
        tris.forEach((pts) => {
          const mx = (pts[0].x + pts[1].x + pts[2].x) / 3; const my = (pts[0].y + pts[1].y + pts[2].y) / 3;
          const shrunk = pts.map((p) => ({ x: mx + (p.x - mx) * keep, y: my + (p.y - my) * keep }));
          clipPolyline(rotatePts(shrunk.concat([shrunk[0]]), cx, cy, ang), regions).forEach((seg) => out.push(seg));
        });
      }
    }
    return out;
  };

  // ---------------------------------------------------------------- flow streamlines

  const hash2 = (ix, iy, seed) => {
    let h = (ix * 374761393 + iy * 668265263 + seed * 2147483647) | 0;
    h = (h ^ (h >>> 13)) * 1274126177 | 0;
    h ^= h >>> 16;
    return (h >>> 0) / 4294967295;
  };
  const smooth = (t) => t * t * (3 - 2 * t);
  const valueNoise = (x, y, seed) => {
    const ix = Math.floor(x); const iy = Math.floor(y);
    const fx = smooth(x - ix); const fy = smooth(y - iy);
    const a = hash2(ix, iy, seed); const b = hash2(ix + 1, iy, seed);
    const c = hash2(ix, iy + 1, seed); const d = hash2(ix + 1, iy + 1, seed);
    return (a + (b - a) * fx) + ((c + (d - c) * fx) - (a + (b - a) * fx)) * fy;
  };
  const fieldNoise = (x, y, seed) => (valueNoise(x, y, seed) * 0.7 + valueNoise(x * 2.1 + 7.3, y * 2.1 + 3.1, seed + 17) * 0.3) * 2 - 1; // -1..1

  /**
   * Evenly spaced streamlines of the flow field angle(x, y) = angleDeg + offset + swing * noise.
   * `accept(x, y)` returns false where lines must not run (outside the shape, below a tone threshold).
   */
  const traceFlow = (regions, opts) => {
    const spacing = opts.spacing;
    const h = Math.max(0.15, spacing * C('FLOW_STEP_FACTOR', 0.5));
    const stopDist = spacing * C('FLOW_STOP_FACTOR', 0.55);
    const seedDist = spacing * C('FLOW_SEED_FACTOR', 0.98);
    const maxLines = opts.maxLines || C('FLOW_MAX_LINES', 6000);
    const maxPoints = opts.maxPoints || C('FLOW_MAX_POINTS', 300000);
    const bounds = opts.bounds;
    const scale = Math.max(1, opts.scale);
    const swing = (opts.swingDeg * Math.PI) / 180;
    const base = ((opts.angleDeg + opts.offsetDeg) * Math.PI) / 180;
    const angleAt = (x, y) => base + swing * fieldNoise(x / scale, y / scale, opts.seed) * 0.5;
    const accept = opts.accept;
    const cell = stopDist;
    const grid = new Map();
    const key = (cx, cy) => cx * 73856093 ^ cy * 19349663;
    let totalPoints = 0;
    const paths = [];
    let capped = false;

    const near = (x, y, lineId, idx, ownSkip) => {
      const cx = Math.floor(x / cell); const cy = Math.floor(y / cell);
      for (let gx = cx - 1; gx <= cx + 1; gx += 1) {
        for (let gy = cy - 1; gy <= cy + 1; gy += 1) {
          const list = grid.get(key(gx, gy));
          if (!list) continue;
          for (let k = 0; k < list.length; k += 1) {
            const s = list[k];
            if (s.line === lineId && Math.abs(s.idx - idx) <= ownSkip) continue;
            const dx = s.x - x; const dy = s.y - y;
            if (dx * dx + dy * dy < stopDist * stopDist) return true;
          }
        }
      }
      return false;
    };
    const farFrom = (x, y, dist) => {
      const cx = Math.floor(x / cell); const cy = Math.floor(y / cell);
      const reach = Math.ceil(dist / cell);
      for (let gx = cx - reach; gx <= cx + reach; gx += 1) {
        for (let gy = cy - reach; gy <= cy + reach; gy += 1) {
          const list = grid.get(key(gx, gy));
          if (!list) continue;
          for (let k = 0; k < list.length; k += 1) {
            const dx = list[k].x - x; const dy = list[k].y - y;
            if (dx * dx + dy * dy < dist * dist) return false;
          }
        }
      }
      return true;
    };
    const addSample = (x, y, line, idx) => {
      const k = key(Math.floor(x / cell), Math.floor(y / cell));
      let list = grid.get(k);
      if (!list) { list = []; grid.set(k, list); }
      list.push({ x, y, line, idx });
    };

    const ownSkip = Math.ceil((2 * stopDist) / h) + 2;
    const stepDir = (x, y, dirx, diry, sign) => {
      // RK2 midpoint; keep the heading continuous (axial field).
      const a1 = angleAt(x, y);
      let d1x = Math.cos(a1); let d1y = Math.sin(a1);
      if (d1x * dirx + d1y * diry < 0) { d1x = -d1x; d1y = -d1y; }
      const mx = x + d1x * h * 0.5 * sign; const my = y + d1y * h * 0.5 * sign;
      const a2 = angleAt(mx, my);
      let d2x = Math.cos(a2); let d2y = Math.sin(a2);
      if (d2x * dirx + d2y * diry < 0) { d2x = -d2x; d2y = -d2y; }
      return { x: x + d2x * h * sign, y: y + d2y * h * sign, dx: d2x, dy: d2y };
    };

    const trace = (sx, sy, lineId) => {
      const a0 = angleAt(sx, sy);
      const fwd = [{ x: sx, y: sy }];
      const bwd = [];
      let idx = 0;
      addSample(sx, sy, lineId, 0);
      const run = (list, sign, startIdx) => {
        let x = sx; let y = sy;
        let dx = Math.cos(a0) * sign; let dy = Math.sin(a0) * sign;
        let i = startIdx;
        const maxSteps = 4000;
        for (let step = 0; step < maxSteps; step += 1) {
          const nx = stepDir(x, y, dx, dy, 1);
          if (!accept(nx.x, nx.y)) break;
          i += sign;
          if (near(nx.x, nx.y, lineId, i, ownSkip)) break;
          if (totalPoints >= maxPoints) { capped = true; break; }
          list.push({ x: nx.x, y: nx.y });
          totalPoints += 1;
          addSample(nx.x, nx.y, lineId, i);
          x = nx.x; y = nx.y; dx = nx.dx; dy = nx.dy;
        }
      };
      run(fwd, 1, idx);
      run(bwd, -1, idx);
      const pts = bwd.reverse().concat(fwd);
      return pts;
    };

    // Seed queue: start inside the shape, then sit one spacing beside every accepted line.
    const queue = [];
    const findStart = () => {
      const stepX = Math.max(spacing, (bounds.x1 - bounds.x0) / 60);
      const stepY = Math.max(spacing, (bounds.y1 - bounds.y0) / 60);
      for (let y = bounds.y0 + stepY / 2; y < bounds.y1; y += stepY) {
        for (let x = bounds.x0 + stepX / 2; x < bounds.x1; x += stepX) {
          if (accept(x, y) && farFrom(x, y, seedDist)) return { x, y };
        }
      }
      return null;
    };
    const startSeeds = [];
    const addSeedsFor = (pts) => {
      for (let i = 0; i < pts.length; i += Math.max(1, Math.round(seedDist / h))) {
        const p = pts[i];
        const a = angleAt(p.x, p.y);
        const nx = -Math.sin(a); const ny = Math.cos(a);
        queue.push({ x: p.x + nx * seedDist, y: p.y + ny * seedDist });
        queue.push({ x: p.x - nx * seedDist, y: p.y - ny * seedDist });
      }
    };
    let lineId = 0;
    const tryLine = (seed) => {
      if (!accept(seed.x, seed.y) || !farFrom(seed.x, seed.y, seedDist * 0.9)) return false;
      lineId += 1;
      const pts = trace(seed.x, seed.y, lineId);
      if (pts.length < 3) return false;
      paths.push(pts);
      addSeedsFor(pts);
      return true;
    };
    let seed = findStart();
    while (seed) {
      tryLine(seed);
      while (queue.length && paths.length < maxLines && !capped) {
        tryLine(queue.pop());
      }
      if (paths.length >= maxLines || capped) break;
      // islands the seeds never reached (separate regions): look for another start
      const next = findStart();
      if (!next || (seed.x === next.x && seed.y === next.y)) break;
      seed = next;
    }
    if (paths.length >= maxLines || capped) {
      addNote(paths, 'Density', 'Flow lines stopped at their line limit. Lower Density to cover the whole shape.');
    }
    return paths;
  };

  const flowAccept = (regions, darkAt, thr) => (x, y) => {
    if (!insideRegions(regions, x, y)) return false;
    if (!darkAt || !(thr > 0)) return true;
    return darkAt(x, y) >= thr;
  };

  const flowLinesFill = (fill, regions) => {
    const bounds = boundsOf(regions);
    const area = Math.max(1, (bounds.x1 - bounds.x0) * (bounds.y1 - bounds.y0));
    const probe = [];
    let spacing = Math.max(0.3, spacingOf(fill));
    spacing = fitSpacing(probe, spacing, area, 2, C('FLOW_MAX_POINTS', 300000), 'Flow lines');
    const out = traceFlow(regions, {
      spacing,
      angleDeg: num(fill.angle, 0),
      offsetDeg: 0,
      swingDeg: num(fill.lineFlowSwing, 70),
      scale: num(fill.lineFlowScale, 40),
      seed: Math.floor(num(fill.lineFlowSeed, 1)),
      bounds,
      accept: flowAccept(regions, null, 0),
    });
    (probe.notes || []).forEach((n) => addNote(out, n.control, n.message));
    return out;
  };

  // ---------------------------------------------------------------- layered flow hatch

  const penIdForSlot = (slot) => {
    const ic = Vectura.IndexContour;
    return ic && ic.penIdForSlot ? ic.penIdForSlot(slot, Vectura.SETTINGS && Vectura.SETTINGS.pens) : null;
  };

  const layeredFlowFill = (fill, regions) => {
    const bounds = boundsOf(regions);
    const area = Math.max(1, (bounds.x1 - bounds.x0) * (bounds.y1 - bounds.y0));
    const maxLayers = C('MAX_LAYERS', 4);
    const count = clamp(Math.round(num(fill.flowLayerCount, 3)), 1, maxLayers);
    const toneDark = on(fill.toneFromColor) ? 1 - greyOf(fill) : 1;
    const painted = typeof fill.densityAt === 'function' ? fill.densityAt : null;
    const darkAt = (x, y) => toneDark * (painted ? clamp(Number(painted(x, y)) || 0, 0, 1) : 1);
    const probe = [];
    let spacing = Math.max(0.3, spacingOf(fill));
    spacing = fitSpacing(probe, spacing, area * count, 2, C('FLOW_MAX_POINTS', 300000), 'Layered flow hatch');
    const out = [];
    (probe.notes || []).forEach((n) => addNote(out, n.control, n.message));
    for (let k = 1; k <= count; k += 1) {
      const thr = clamp(num(fill[`flowLayer${k}Thr`], k === 1 ? 0 : 0.3 * (k - 1)), 0, 0.99);
      if (thr > toneDark + 1e-9 && !painted) continue; // too light for this layer: it stays empty
      const offset = num(fill[`flowLayer${k}Angle`], 0);
      const penId = penIdForSlot(num(fill[`flowLayer${k}Pen`], 0));
      const layerPaths = traceFlow(regions, {
        spacing,
        angleDeg: num(fill.angle, 0),
        offsetDeg: offset,
        swingDeg: num(fill.lineFlowSwing, 70),
        scale: num(fill.lineFlowScale, 40),
        seed: Math.floor(num(fill.lineFlowSeed, 1)), // same seed: every layer follows the same local flow
        bounds,
        accept: flowAccept(regions, darkAt, thr),
        maxLines: Math.max(200, Math.floor(C('FLOW_MAX_LINES', 6000) / count)),
        maxPoints: Math.floor(C('FLOW_MAX_POINTS', 300000) / count),
      });
      layerPaths.forEach((p) => {
        p.meta = { role: `flowLayer${k}`, ...(penId ? { penId } : {}) };
        out.push(p);
      });
      (layerPaths.notes || []).forEach((n) => addNote(out, n.control, n.message));
    }
    return out;
  };

  // ---------------------------------------------------------------- entry points

  const handles = (fill) => !!fill && (NEW_TYPES.includes(fill.fillType) || (on(fill.toneFromColor) && (cfg().TONE_TYPES || []).includes(fill.fillType)));

  const run = (fill, generateAgain, helpers) => {
    if (!handles(fill)) return null;
    if (!NEW_TYPES.includes(fill.fillType)) {
      // Tone only: re-run the normal generator with a spacing that follows the shape grey.
      const f = toneFactor(greyOf(fill));
      if (f === null) {
        const empty = [];
        addNote(empty, 'Shape grey', 'This shape is very light, so Tone from fill colour leaves it empty. Lower Shape grey to draw lines.');
        publishNotes(fill, empty);
        return empty;
      }
      const raw = Number.isFinite(fill.density) ? fill.density : 5;
      const paths = generateAgain({ ...fill, toneFromColor: 'off', density: raw / f });
      publishNotes(fill, paths);
      return paths;
    }
    let regions = effectiveRegions(fill, helpers);
    if (!regions.length) return [];
    let working = fill;
    let out;
    if (fill.fillType !== 'flowlayers' && on(fill.toneFromColor)) {
      const f = toneFactor(greyOf(fill));
      if (f === null) {
        out = [];
        addNote(out, 'Shape grey', 'This shape is very light, so Tone from fill colour leaves it empty. Lower Shape grey to draw lines.');
        publishNotes(fill, out);
        return out;
      }
      const raw = Number.isFinite(fill.density) ? fill.density : 5;
      working = { ...fill, density: raw / f };
    }
    switch (fill.fillType) {
      case 'dashes': out = dashFill(working, regions); break;
      case 'honeycomb': out = honeycombFill(working, regions); break;
      case 'triangles': out = triangleFill(working, regions); break;
      case 'flowlines': out = flowLinesFill(working, regions); break;
      case 'flowlayers': out = layeredFlowFill(working, regions); break;
      default: return null;
    }
    publishNotes(fill, out);
    return out;
  };

  Vectura.FillsB = {
    NEW_TYPES, handles, run, toneFactor, greyOf,
    // exposed for tests
    _clipPolyline: clipPolyline, _insideRegions: insideRegions, _traceFlow: traceFlow,
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = Vectura.FillsB;
}(typeof window !== 'undefined' ? window : globalThis));
