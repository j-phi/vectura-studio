/**
 * cellMosaic algorithm: "Cellular Mosaic".
 *
 * Size-graded Voronoi cells. Seed points are drawn by rejection sampling from a size field (radial,
 * linear, or Noise Rack noise), then relaxed with density-weighted Lloyd iterations so the cells
 * come out even-sized locally and follow the field globally. Every Voronoi cell is convex, so each
 * is built by clipping a window polygon against the bisector half-planes of nearby seeds (found
 * through a uniform grid). A cell is then shrunk by half the Gap and drawn as N nested contours,
 * each inset by Contour Spacing; corners are rounded with a true arc (inset by t + f, then offset
 * back out by the Fillet Radius f) and the cells are clipped to the margin or the page.
 *
 * Bounded: Cells and Contours Per Cell are capped by a path budget; when it trips, contours are
 * thinned first and `noticeForParams` names the slider to move. Output is closed paths whose arcs
 * are densely sampled, so the engine's Curves fit makes smooth beziers.
 */
(() => {
  const Vectura = (window.Vectura = window.Vectura || {});
  window.Vectura.AlgorithmRegistry = window.Vectura.AlgorithmRegistry || {};

  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  const finite = (v, d) => (Number.isFinite(Number(v)) ? Number(v) : d);
  const TAU = Math.PI * 2;
  const EPS = 1e-9;
  const MAX_PATHS = 12000;
  const MAX_CELLS = 4000;
  const fmt = (n) => Math.round(n).toLocaleString('en-US');

  const normalize = (p) => ({
    cells: clamp(Math.round(finite(p.cells, 220)), 8, MAX_CELLS),
    relax: clamp(Math.round(finite(p.relax, 6)), 0, 20),
    sizeField: ['radial', 'linear', 'noise', 'uniform'].includes(p.sizeField) ? p.sizeField : 'radial',
    sizeRatio: clamp(finite(p.sizeRatio, 4), 1, 12),
    invertField: p.invertField === true,
    fieldAngle: finite(p.fieldAngle, 0),
    fieldX: clamp(finite(p.fieldX, 50), 0, 100),
    fieldY: clamp(finite(p.fieldY, 50), 0, 100),
    noiseScale: clamp(finite(p.noiseScale, 0.012), 0.002, 0.2),
    gap: clamp(finite(p.gap, 1.2), 0, 20),
    contours: clamp(Math.round(finite(p.contours, 3)), 1, 12),
    contourSpacing: clamp(finite(p.contourSpacing, 1.2), 0.2, 10),
    fillet: clamp(finite(p.fillet, 2), 0, 20),
    clip: p.clip === 'page' ? 'page' : 'margin',
    seed: Math.round(finite(p.seed, 1)),
    // w4-creative: each default reproduces the previous drawing exactly.
    cellStyle: ['contours', 'hatch', 'circles', 'spokes'].includes(p.cellStyle) ? p.cellStyle : 'contours',
    hatchAngle: finite(p.hatchAngle, 45),
    hatchJitter: clamp(finite(p.hatchJitter, 0), 0, 90),
    contourBySize: clamp(finite(p.contourBySize, 0), 0, 1),
    dropout: clamp(finite(p.dropout, 0), 0, 95),
    clipShape: ['rectangle', 'circle', 'hexagon'].includes(p.clipShape) ? p.clipShape : 'rectangle',
    stretch: clamp(finite(p.stretch, 1), 0.25, 4),
    stretchAngle: finite(p.stretchAngle, 0),
  });

  const resolveWindow = (cfg, bounds) => {
    const width = finite(bounds.width, 210);
    const height = finite(bounds.height, 297);
    const m = finite(bounds.m, 0);
    if (cfg.clip === 'page') return { x0: 0, y0: 0, x1: width, y1: height };
    return { x0: m, y0: m, x1: finite(bounds.dW, width - m * 2) + m, y1: finite(bounds.dH, height - m * 2) + m };
  };

  // Field value in 0..1 (0 = smallest cells). Noise Rack stack when present, else a default layer.
  const buildField = (p, cfg, win, noise) => {
    const w = win.x1 - win.x0;
    const h = win.y1 - win.y0;
    const cx = win.x0 + (w * cfg.fieldX) / 100;
    const cy = win.y0 + (h * cfg.fieldY) / 100;
    const sign = cfg.invertField ? -1 : 1;
    let raw;
    if (cfg.sizeField === 'uniform') raw = () => 0;
    else if (cfg.sizeField === 'radial') {
      const R = Math.max(
        Math.hypot(win.x0 - cx, win.y0 - cy), Math.hypot(win.x1 - cx, win.y0 - cy),
        Math.hypot(win.x0 - cx, win.y1 - cy), Math.hypot(win.x1 - cx, win.y1 - cy), 1,
      );
      raw = (x, y) => Math.hypot(x - cx, y - cy) / R;
    } else if (cfg.sizeField === 'linear') {
      const a = (cfg.fieldAngle * Math.PI) / 180;
      const dx = Math.cos(a);
      const dy = Math.sin(a);
      const half = (Math.abs(dx) * w + Math.abs(dy) * h) / 2 || 1;
      raw = (x, y) => ((x - (win.x0 + w / 2)) * dx + (y - (win.y0 + h / 2)) * dy) / (2 * half) + 0.5;
    } else {
      const NR = Vectura.NoiseRack;
      const layers = (Array.isArray(p.noises) ? p.noises : []).filter((nl) => nl && nl.enabled !== false);
      if (!NR) raw = () => 0.5;
      else {
        const rack = NR.createEvaluator({ noise, seed: cfg.seed });
        const base = NR.defaultConfigFor('cellMosaic', p).layer;
        const merged = (layers.length ? layers : [{}]).map((nl) => ({
          ...base, ...(layers.length ? nl : { zoom: cfg.noiseScale, amplitude: 1 }), enabled: true,
        }));
        const maxAmp = merged.reduce((s, nl) => s + Math.abs(nl.amplitude ?? 0), 0) || 1;
        raw = (x, y) => {
          let combined;
          merged.forEach((nl) => {
            const value = rack.sampleScalar(x, y, nl, { worldX: x, worldY: y }) * (nl.amplitude ?? 1);
            combined = NR.combineBlend({ combined, value, blend: nl.blend || 'add', maxAmplitude: maxAmp });
          });
          return clamp(0.5 + (combined ?? 0) / maxAmp / 2, 0, 1);
        };
      }
    }
    return (x, y) => {
      const v = clamp(raw(x, y), 0, 1);
      return sign > 0 ? v : 1 - v;
    };
  };

  // Relative cell edge length 1..ratio; density (cells per area) is 1 / size^2.
  const densityAt = (field, cfg, x, y) => {
    const size = 1 + (cfg.sizeRatio - 1) * field(x, y);
    return 1 / (size * size);
  };

  const clipHalfPlane = (poly, nx, ny, c) => {
    // Keep points with nx*x + ny*y <= c.
    const out = [];
    const n = poly.length;
    for (let i = 0; i < n; i++) {
      const a = poly[i];
      const b = poly[(i + 1) % n];
      const da = nx * a.x + ny * a.y - c;
      const db = nx * b.x + ny * b.y - c;
      if (da <= 0) out.push(a);
      if ((da < 0 && db > 0) || (da > 0 && db < 0)) {
        const t = da / (da - db);
        out.push({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
      }
    }
    return out;
  };

  const polyArea = (poly) => {
    let s = 0;
    for (let i = 0; i < poly.length; i++) {
      const a = poly[i];
      const b = poly[(i + 1) % poly.length];
      s += a.x * b.y - b.x * a.y;
    }
    return s / 2;
  };

  // Voronoi cells of `pts` inside the window rectangle (convex polygons, counter-clockwise in y-down).
  const voronoi = (xs, ys, win) => {
    const n = xs.length;
    const w = win.x1 - win.x0;
    const h = win.y1 - win.y0;
    const g = Math.max(1, Math.round(Math.sqrt(n / 2)));
    const cw = w / g;
    const ch = h / g;
    const buckets = Array.from({ length: g * g }, () => []);
    const bx = (x) => clamp(Math.floor((x - win.x0) / cw), 0, g - 1);
    const by = (y) => clamp(Math.floor((y - win.y0) / ch), 0, g - 1);
    for (let i = 0; i < n; i++) buckets[by(ys[i]) * g + bx(xs[i])].push(i);
    const cells = new Array(n);
    for (let i = 0; i < n; i++) {
      let poly = [
        { x: win.x0, y: win.y0 }, { x: win.x1, y: win.y0 }, { x: win.x1, y: win.y1 }, { x: win.x0, y: win.y1 },
      ];
      const gx = bx(xs[i]);
      const gy = by(ys[i]);
      let maxR2 = Infinity;
      for (let ring = 0; ring < g * 2; ring++) {
        // Every unvisited seed is at least (ring-1) cells away; stop when that exceeds 2x the reach.
        const minDist = Math.max(0, (ring - 1)) * Math.min(cw, ch);
        if (minDist * minDist > 4 * maxR2) break;
        for (let yy = gy - ring; yy <= gy + ring; yy++) {
          if (yy < 0 || yy >= g) continue;
          for (let xx = gx - ring; xx <= gx + ring; xx++) {
            if (xx < 0 || xx >= g) continue;
            if (Math.max(Math.abs(xx - gx), Math.abs(yy - gy)) !== ring) continue;
            const list = buckets[yy * g + xx];
            for (let q = 0; q < list.length; q++) {
              const j = list[q];
              if (j === i) continue;
              const dx = xs[j] - xs[i];
              const dy = ys[j] - ys[i];
              const d2 = dx * dx + dy * dy;
              if (d2 < 1e-14) continue;
              if (d2 > 4 * maxR2) continue;
              // Bisector: keep the side nearer to i.
              poly = clipHalfPlane(poly, dx, dy, (dx * (xs[i] + xs[j]) + dy * (ys[i] + ys[j])) / 2);
              if (poly.length < 3) break;
              maxR2 = 0;
              for (let k = 0; k < poly.length; k++) {
                const ex = poly[k].x - xs[i];
                const ey = poly[k].y - ys[i];
                maxR2 = Math.max(maxR2, ex * ex + ey * ey);
              }
            }
          }
        }
        if (maxR2 === Infinity && ring > g) break;
      }
      cells[i] = poly;
    }
    return cells;
  };

  const seedPoints = (cfg, win, field, rng) => {
    const xs = [];
    const ys = [];
    const w = win.x1 - win.x0;
    const h = win.y1 - win.y0;
    let guard = 0;
    while (xs.length < cfg.cells && guard < cfg.cells * 400) {
      guard++;
      const x = win.x0 + rng.nextFloat() * w;
      const y = win.y0 + rng.nextFloat() * h;
      if (rng.nextFloat() <= densityAt(field, cfg, x, y)) { xs.push(x); ys.push(y); }
    }
    return { xs, ys };
  };

  // Density-weighted centroid of a convex polygon (fan triangles weighted by density at their centroids).
  const weightedCentroid = (poly, dens) => {
    let ax = 0; let ay = 0;
    for (let i = 0; i < poly.length; i++) { ax += poly[i].x; ay += poly[i].y; }
    ax /= poly.length; ay /= poly.length;
    let sw = 0; let sx = 0; let sy = 0;
    for (let i = 0; i < poly.length; i++) {
      const a = poly[i];
      const b = poly[(i + 1) % poly.length];
      const area = Math.abs((a.x - ax) * (b.y - ay) - (b.x - ax) * (a.y - ay)) / 2;
      const tx = (a.x + b.x + ax) / 3;
      const ty = (a.y + b.y + ay) / 3;
      const wgt = area * dens(tx, ty);
      sw += wgt; sx += tx * wgt; sy += ty * wgt;
    }
    return sw > EPS ? { x: sx / sw, y: sy / sw } : { x: ax, y: ay };
  };

  // Stretch: build the Voronoi in a space squashed along Stretch Angle, then map it back. An affine map keeps
  // every cell convex, so the cells come out elongated along that angle by the Stretch factor.
  const stretchedVoronoi = (cfg) => (xs, ys, win) => {
    const a = (cfg.stretchAngle * Math.PI) / 180;
    const ca = Math.cos(a); const sa = Math.sin(a);
    const ox = (win.x0 + win.x1) / 2; const oy = (win.y0 + win.y1) / 2;
    const k = cfg.stretch;
    const fwd = (x, y) => {
      const dx = x - ox; const dy = y - oy;
      return { x: (dx * ca + dy * sa) / k, y: -dx * sa + dy * ca };
    };
    const back = (u, v) => {
      const du = u * k;
      return { x: ox + du * ca - v * sa, y: oy + du * sa + v * ca };
    };
    const corners = [[win.x0, win.y0], [win.x1, win.y0], [win.x1, win.y1], [win.x0, win.y1]].map(([x, y]) => fwd(x, y));
    const tw = {
      x0: Math.min(...corners.map((q) => q.x)) - 1, y0: Math.min(...corners.map((q) => q.y)) - 1,
      x1: Math.max(...corners.map((q) => q.x)) + 1, y1: Math.max(...corners.map((q) => q.y)) + 1,
    };
    const txs = []; const tys = [];
    for (let i = 0; i < xs.length; i++) { const q = fwd(xs[i], ys[i]); txs.push(q.x); tys.push(q.y); }
    return voronoi(txs, tys, tw).map((poly) => {
      let out = poly.map((q) => back(q.x, q.y));
      out = clipHalfPlane(out, -1, 0, -win.x0);
      out = clipHalfPlane(out, 1, 0, win.x1);
      out = clipHalfPlane(out, 0, -1, -win.y0);
      return clipHalfPlane(out, 0, 1, win.y1);
    });
  };

  // Clip Shape: cut every convex cell with a circle (64-gon) or a hexagon inscribed in the window.
  const clipToShape = (cells, cfg, win) => {
    if (cfg.clipShape === 'rectangle') return cells;
    const cx = (win.x0 + win.x1) / 2; const cy = (win.y0 + win.y1) / 2;
    const r = Math.min(win.x1 - win.x0, win.y1 - win.y0) / 2;
    const sides = cfg.clipShape === 'hexagon' ? 6 : 64;
    const apothem = r * Math.cos(Math.PI / sides);
    const planes = [];
    for (let i = 0; i < sides; i++) {
      const a = ((i + 0.5) / sides) * TAU - Math.PI / 2;
      planes.push([Math.cos(a), Math.sin(a), Math.cos(a) * cx + Math.sin(a) * cy + apothem]);
    }
    return cells.map((cell) => {
      let out = cell;
      for (let i = 0; i < planes.length && out.length >= 3; i++) out = clipHalfPlane(out, planes[i][0], planes[i][1], planes[i][2]);
      return out.length >= 3 && Math.abs(polyArea(out)) > 1e-6 ? out : [];
    });
  };

  const buildCells = (p, bounds, noise) => {
    const cfg = normalize(p || {});
    const win = resolveWindow(cfg, bounds);
    const field = buildField(p || {}, cfg, win, noise);
    const rng = new Vectura.SeededRNG(cfg.seed * 9973 + 5);
    const { xs, ys } = seedPoints(cfg, win, field, rng);
    const dens = (x, y) => densityAt(field, cfg, x, y);
    const tess = cfg.stretch === 1 ? voronoi : stretchedVoronoi(cfg);
    let cells = tess(xs, ys, win);
    for (let it = 0; it < cfg.relax; it++) {
      for (let i = 0; i < xs.length; i++) {
        if (cells[i].length < 3) continue;
        const c = weightedCentroid(cells[i], dens);
        xs[i] = clamp(c.x, win.x0, win.x1);
        ys[i] = clamp(c.y, win.y0, win.y1);
      }
      cells = tess(xs, ys, win);
    }
    cells = clipToShape(cells, cfg, win);
    return { cfg, win, cells: cells.filter((c) => c.length >= 3), seeds: { xs, ys } };
  };

  // Shrink a convex polygon by d (clip against each of its own edges moved inward). May return [].
  const insetConvex = (poly, d) => {
    if (d <= 0) return poly.slice();
    const sgn = polyArea(poly) >= 0 ? 1 : -1;
    let out = poly.slice();
    const n = poly.length;
    for (let i = 0; i < n && out.length >= 3; i++) {
      const a = poly[i];
      const b = poly[(i + 1) % n];
      const ex = b.x - a.x;
      const ey = b.y - a.y;
      const len = Math.hypot(ex, ey);
      if (len < EPS) continue;
      // Outward normal for this winding.
      const nx = (sgn * ey) / len;
      const ny = (-sgn * ex) / len;
      out = clipHalfPlane(out, nx, ny, nx * a.x + ny * a.y - d);
    }
    if (out.length < 3 || Math.abs(polyArea(out)) < 1e-6) return [];
    return out;
  };

  // Round the corners of `poly` by offsetting a deeper inset back out by f (true arcs).
  const roundedContour = (cell, t, f) => {
    for (let attempt = 0; attempt < 5; attempt++) {
      const ff = f * (1 - attempt / 5);
      const inner = insetConvex(cell, t + ff);
      if (!inner.length) continue;
      if (ff < 0.05) return inner;
      const sgn = polyArea(inner) >= 0 ? 1 : -1;
      const n = inner.length;
      const out = [];
      for (let i = 0; i < n; i++) {
        const prev = inner[(i + n - 1) % n];
        const v = inner[i];
        const next = inner[(i + 1) % n];
        const e1x = v.x - prev.x; const e1y = v.y - prev.y;
        const e2x = next.x - v.x; const e2y = next.y - v.y;
        const l1 = Math.hypot(e1x, e1y) || 1;
        const l2 = Math.hypot(e2x, e2y) || 1;
        const a1 = Math.atan2((-sgn * e1x) / l1, (sgn * e1y) / l1);
        let a2 = Math.atan2((-sgn * e2x) / l2, (sgn * e2y) / l2);
        let da = a2 - a1;
        while (da > Math.PI) da -= TAU;
        while (da < -Math.PI) da += TAU;
        const steps = Math.max(2, Math.ceil(Math.abs(da) / (Math.PI / 14)));
        for (let s = 0; s <= steps; s++) {
          const a = a1 + (da * s) / steps;
          out.push({ x: v.x + Math.cos(a) * ff, y: v.y + Math.sin(a) * ff });
        }
      }
      return out;
    }
    return insetConvex(cell, t);
  };

  // Largest circle about the cell centroid that stays inside the (convex) cell.
  const inCircle = (poly) => {
    let cx = 0; let cy = 0;
    poly.forEach((q) => { cx += q.x; cy += q.y; });
    cx /= poly.length; cy /= poly.length;
    let r = Infinity;
    for (let i = 0; i < poly.length; i++) {
      const a = poly[i]; const b = poly[(i + 1) % poly.length];
      const len = Math.hypot(b.x - a.x, b.y - a.y);
      if (len < EPS) continue;
      r = Math.min(r, Math.abs((b.x - a.x) * (a.y - cy) - (b.y - a.y) * (a.x - cx)) / len);
    }
    return { x: cx, y: cy, r: Number.isFinite(r) ? r : 0 };
  };

  // Parallel strokes at `angleDeg`, `spacing` apart, clipped to a convex polygon. Alternate strokes run
  // in reverse, so a plotter zig-zags through the cell.
  const hatchCell = (poly, angleDeg, spacing) => {
    const a = (angleDeg * Math.PI) / 180;
    const dx = Math.cos(a); const dy = Math.sin(a);
    const nx = -dy; const ny = dx;
    let lo = Infinity; let hi = -Infinity;
    poly.forEach((q) => { const d = q.x * nx + q.y * ny; lo = Math.min(lo, d); hi = Math.max(hi, d); });
    const out = [];
    const step = Math.max(0.2, spacing);
    const first = lo + ((hi - lo) % step) / 2 + 1e-6;
    for (let d = first; d < hi; d += step) {
      let tMin = Infinity; let tMax = -Infinity;
      for (let i = 0; i < poly.length; i++) {
        const p0 = poly[i]; const p1 = poly[(i + 1) % poly.length];
        const d0 = p0.x * nx + p0.y * ny - d; const d1 = p1.x * nx + p1.y * ny - d;
        if ((d0 <= 0 && d1 > 0) || (d0 > 0 && d1 <= 0)) {
          const t = d0 / (d0 - d1);
          const s = (p0.x + (p1.x - p0.x) * t) * dx + (p0.y + (p1.y - p0.y) * t) * dy;
          tMin = Math.min(tMin, s); tMax = Math.max(tMax, s);
        }
      }
      if (!(tMax - tMin > 0.05)) continue;
      const A = { x: nx * d + dx * tMin, y: ny * d + dy * tMin };
      const B = { x: nx * d + dx * tMax, y: ny * d + dy * tMax };
      out.push(out.length % 2 ? [B, A] : [A, B]);
    }
    return out;
  };

  const planBudget = (cfg) => {
    const cellsPaths = cfg.cells * cfg.contours;
    if (cellsPaths <= MAX_PATHS) return { contours: cfg.contours, notice: null };
    const contours = Math.max(1, Math.floor(MAX_PATHS / cfg.cells));
    return {
      contours,
      notice: {
        severity: 'warn',
        controls: ['contours', 'cells'],
        message: `Path budget reached: ${fmt(cfg.cells)} cells x ${cfg.contours} contours is more than ${fmt(MAX_PATHS)} paths, so each cell draws ${contours} contour${contours === 1 ? '' : 's'}. Lower Contours Per Cell or Cells to draw them all.`,
      },
    };
  };

  const noticeCache = new Map();
  const signature = (p) => JSON.stringify([
    p.cells, p.relax, p.sizeField, p.sizeRatio, p.invertField, p.fieldAngle, p.fieldX, p.fieldY, p.noiseScale,
    p.gap, p.contours, p.contourSpacing, p.fillet, p.clip, p.seed, p.noises,
    p.cellStyle, p.hatchAngle, p.hatchJitter, p.contourBySize, p.dropout, p.clipShape, p.stretch, p.stretchAngle,
  ]);

  const emptyNotice = (cfg) => ({
    severity: 'warn',
    controls: ['gap', 'cells'],
    message: `Gap ${cfg.gap} mm leaves no room to draw cells. Lower Gap or Cells.`,
  });

  window.Vectura.AlgorithmRegistry.cellMosaic = {
    generate: (p, rng, noise, bounds) => {
      const { cfg, cells } = buildCells(p, bounds, noise);
      const plan = planBudget(cfg);
      const paths = [];
      const styleRng = new Vectura.SeededRNG(cfg.seed * 7717 + 3);
      let areaMax = 0;
      if (cfg.contourBySize > 0) cells.forEach((c) => { areaMax = Math.max(areaMax, Math.abs(polyArea(c))); });
      let budgetHit = false;
      cells.forEach((cell, ci) => {
        // Draw the per-cell random numbers first, so a cell keeps its roll when other sliders move.
        const dropRoll = cfg.dropout > 0 ? styleRng.nextFloat() : 1;
        const jitRoll = cfg.hatchJitter > 0 ? styleRng.nextFloat() * 2 - 1 : 0;
        if (dropRoll < cfg.dropout / 100) return;
        const base = insetConvex(cell, cfg.gap / 2);
        if (!base.length) return;
        if (paths.length >= MAX_PATHS) { budgetHit = true; return; }
        let count = plan.contours;
        if (cfg.contourBySize > 0 && areaMax > 0) {
          // Contour count follows the cell's edge length (sqrt of area) relative to the largest cell.
          const rel = Math.sqrt(Math.abs(polyArea(cell)) / areaMax);
          count = Math.max(1, Math.round(plan.contours * (1 - cfg.contourBySize + cfg.contourBySize * rel)));
        }
        const meta = (k, closed) => ({
          algorithm: 'cellMosaic', cell: ci, contour: k, ...(closed ? { closed: true } : {}),
          ...(p.curves === true ? {} : { straight: true }),
        });
        if (cfg.cellStyle === 'hatch') {
          hatchCell(base, cfg.hatchAngle + jitRoll * cfg.hatchJitter, cfg.contourSpacing).forEach((seg, k) => {
            seg.meta = meta(k, false);
            paths.push(seg);
          });
          return;
        }
        if (cfg.cellStyle === 'circles') {
          const c = inCircle(base);
          for (let k = 0; k < count; k++) {
            const r = c.r - k * cfg.contourSpacing;
            if (r < 0.15) break;
            const steps = clamp(Math.ceil((TAU * r) / 0.6), 16, 96);
            const ring = [];
            for (let s = 0; s < steps; s++) {
              const a = (s / steps) * TAU;
              ring.push({ x: c.x + Math.cos(a) * r, y: c.y + Math.sin(a) * r });
            }
            ring.push({ x: ring[0].x, y: ring[0].y });
            ring.meta = meta(k, true);
            paths.push(ring);
          }
          return;
        }
        if (cfg.cellStyle === 'spokes') {
          const outline = roundedContour(base, 0, cfg.fillet);
          if (outline.length >= 3) {
            const ring = outline.map((pt) => ({ x: pt.x, y: pt.y }));
            ring.push({ x: outline[0].x, y: outline[0].y });
            ring.meta = meta(0, true);
            paths.push(ring);
          }
          const c = inCircle(base);
          const tips = insetConvex(base, Math.min(cfg.fillet, c.r * 0.5));
          (tips.length ? tips : base).forEach((v, k) => {
            const seg = [{ x: c.x, y: c.y }, { x: v.x, y: v.y }];
            seg.meta = meta(k + 1, false);
            paths.push(seg);
          });
          return;
        }
        for (let k = 0; k < count; k++) {
          const ring = roundedContour(base, k * cfg.contourSpacing, cfg.fillet);
          if (ring.length < 3) break;
          const path = ring.map((pt) => ({ x: pt.x, y: pt.y }));
          path.push({ x: ring[0].x, y: ring[0].y });
          path.meta = {
            algorithm: 'cellMosaic', cell: ci, contour: k, closed: true,
            ...(p.curves === true ? {} : { straight: true }),
          };
          paths.push(path);
        }
      });
      let notice = plan.notice;
      if (budgetHit) {
        notice = {
          severity: 'warn',
          controls: ['contourSpacing', 'cells'],
          message: `Path budget reached: the drawing stops at ${fmt(MAX_PATHS)} strokes. Raise Contour Spacing or lower Cells to draw every cell.`,
        };
      }
      if (!paths.length) notice = emptyNotice(cfg);
      noticeCache.set(signature(p), notice);
      if (noticeCache.size > 32) noticeCache.delete(noticeCache.keys().next().value);
      return paths;
    },
    getNotice: (p) => planBudget(normalize(p || {})).notice,
    noticeForParams: (p) => (noticeCache.has(signature(p || {})) ? noticeCache.get(signature(p || {})) : planBudget(normalize(p || {})).notice),
    buildCells,
    insetConvex,
    roundedContour,
    voronoi,
    hatchCell,
    inCircle,
    normalize,
    polyArea,
    MAX_PATHS,
    MAX_CELLS,
    formula: () => 'seeds ~ size field density 1/s^2, Lloyd-relaxed\ncell = Voronoi region, inset by gap/2, drawn as nested contours inset by spacing, corners rounded by fillet',
  };
})();
