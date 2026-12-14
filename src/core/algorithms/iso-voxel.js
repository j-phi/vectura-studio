/**
 * Isometric Voxel Field (isoVoxel): an occupancy grid drawn as isometric blocks (w3-gen-d, shading model w5 U2).
 *
 * Standalone 2D generator with its own isometric projection. Occupancy comes from a rule (noise heightfield,
 * radial tower, nested rooms), then erosion holes and band shift. Everything after the projection runs on the
 * isometric triangle lattice: every lattice point lands on a triangular lattice of side 1, a unit face is a rhombus
 * of 2 lattice triangles, a voxel hexagon is 6. Visibility is exact per triangle (the exposed face of the voxel with
 * the largest x+y+z), keyed by integers, so there is no painter clipping and no float tolerance.
 *
 * One light model. Hatch: every visible face of a class draws that class tone and angle, clipped to its visible
 * triangles (per face class a pen and angle, or one shared screen-space line set). Edges: a lattice edge is drawn
 * where its two triangles differ in plane (flush coplanar faces draw no edge), chained into single segments.
 * Shadow: one overlay of the shadow hatch family (lattice shifted half a spacing) over the base hatch. It covers
 * faces turned away from the light (form shadow), the exact cast shadow of every occluding block on lit faces
 * (convex hulls of the block corners projected along the light onto the face plane), and the ground shadow (cut by
 * the triangles that show a face). Test-only hook: params._occupancyOverride = { n, maxH, cells: [[x, y, z]] }.
 */
(() => {
  const Vectura = (window.Vectura = window.Vectura || {});
  window.Vectura.AlgorithmRegistry = window.Vectura.AlgorithmRegistry || {};

  const DEG = Math.PI / 180;
  const C30 = Math.cos(Math.PI / 6);
  const BIG = 4000;
  const MAX_VOXELS = 9000;
  const MAX_PATHS = 14000;
  const MIN_PIECE_MM = 0.12;
  const TONE_EVERY = [0, 3, 2, 1];
  const num = (v, f) => (Number.isFinite(Number(v)) && v !== null && v !== '' ? Number(v) : f);
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

  const hash3 = (x, y, z, seed) => {
    let h = Math.imul(x | 0, 374761393) ^ Math.imul(y | 0, 668265263) ^ Math.imul(z | 0, 1274126177) ^ Math.imul((seed | 0) + 101, 2147483629);
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    h ^= h >>> 16;
    return ((h >>> 0) % 100003) / 100003;
  };

  // Static budget hint for the control panel (the noise rule cannot be sampled here).
  const noticeForParams = (p = {}) => {
    const n = Math.round(clamp(num(p.gridSize, 14), 4, 28));
    const h = Math.round(clamp(num(p.maxHeight, 8), 1, 24));
    const frac = p.mode === 'noise' || !p.mode ? clamp(num(p.fill, 0.55), 0.05, 1) : 0.6;
    const est = n * n * h * frac;
    if (est > MAX_VOXELS * 1.3) {
      return { control: 'gridSize', message: `Isometric Voxel Field would place about ${Math.round(est)} blocks; the grid is trimmed to stay under ${MAX_VOXELS}. Lower Grid Size or Max Height.` };
    }
    return null;
  };

  // ---- convex polygon helpers (flat arrays of x,y; sgn = orientation) --------------------------------
  const makePoly = (pts) => {
    let area = 0;
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i];
      const b = pts[(i + 1) % pts.length];
      area += a.x * b.y - b.x * a.y;
    }
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    pts.forEach((q) => {
      minX = Math.min(minX, q.x);
      maxX = Math.max(maxX, q.x);
      minY = Math.min(minY, q.y);
      maxY = Math.max(maxY, q.y);
    });
    return { pts, sgn: area >= 0 ? 1 : -1, minX, minY, maxX, maxY };
  };

  // Sutherland-Hodgman: the part of convex polygon `subject` (point list) inside convex poly `clip` (makePoly result).
  // Exact for convex inputs, never throws and costs O(n*m), unlike a general boolean (a lone degenerate cast-shadow
  // piece made polygon-clipping spin for ~0.7 s and then throw).
  const convexIntersect = (subject, clip) => {
    let out = subject;
    const c = clip.pts;
    for (let i = 0; i < c.length && out.length; i++) {
      const a = c[i];
      const b = c[(i + 1) % c.length];
      const side = (q) => clip.sgn * ((b.x - a.x) * (q.y - a.y) - (b.y - a.y) * (q.x - a.x));
      const next = [];
      for (let j = 0; j < out.length; j++) {
        const p0 = out[j];
        const p1 = out[(j + 1) % out.length];
        const d0 = side(p0);
        const d1 = side(p1);
        if (d0 >= 0) next.push(p0);
        if ((d0 >= 0) !== (d1 >= 0)) {
          const t = d0 / (d0 - d1);
          next.push({ x: p0.x + (p1.x - p0.x) * t, y: p0.y + (p1.y - p0.y) * t });
        }
      }
      out = next;
    }
    return out.length >= 3 ? out : [];
  };

  const snapRing = (pts) => {
    const out = [];
    pts.forEach((q) => {
      const x = Math.round(q.x * 1e4) / 1e4;
      const y = Math.round(q.y * 1e4) / 1e4;
      const last = out[out.length - 1];
      if (!last || last.x !== x || last.y !== y) out.push({ x, y });
    });
    while (out.length > 1 && out[0].x === out[out.length - 1].x && out[0].y === out[out.length - 1].y) out.pop();
    return out;
  };

  // Cyrus-Beck on the line o + s*d (unit d). Returns [s0, s1] or null. tol > 0 shrinks the polygon inward.
  const clipS = (ox, oy, dx, dy, poly, s0, s1, tol) => {
    const pts = poly.pts;
    for (let i = 0; i < pts.length; i++) {
      const p = pts[i];
      const q = pts[(i + 1) % pts.length];
      const ex = q.x - p.x;
      const ey = q.y - p.y;
      const len = Math.hypot(ex, ey) || 1;
      const nOff = (ex * (oy - p.y) - ey * (ox - p.x)) * poly.sgn - tol * len;
      const dn = (ex * dy - ey * dx) * poly.sgn;
      if (Math.abs(dn) < 1e-12) {
        if (nOff < 0) return null;
      } else if (dn > 0) {
        const s = -nOff / dn;
        if (s > s0) s0 = s;
      } else {
        const s = -nOff / dn;
        if (s < s1) s1 = s;
      }
      if (s0 >= s1) return null;
    }
    return [s0, s1];
  };

  const subtractInterval = (list, a, b) => {
    const out = [];
    for (let i = 0; i < list.length; i++) {
      const [s0, s1] = list[i];
      if (b <= s0 || a >= s1) {
        out.push(list[i]);
        continue;
      }
      if (a > s0) out.push([s0, a]);
      if (b < s1) out.push([b, s1]);
    }
    return out;
  };

  const hull = (points) => {
    const pts = points.slice().sort((a, b) => a.x - b.x || a.y - b.y);
    const cross = (o, a, b) => (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);
    const lower = [];
    pts.forEach((pt) => {
      while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], pt) <= 0) lower.pop();
      lower.push(pt);
    });
    const upper = [];
    for (let i = pts.length - 1; i >= 0; i--) {
      const pt = pts[i];
      while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], pt) <= 0) upper.pop();
      upper.push(pt);
    }
    upper.pop();
    lower.pop();
    return lower.concat(upper);
  };

  const resolvePens = () => {
    const pens = Vectura.SETTINGS && Array.isArray(Vectura.SETTINGS.pens) ? Vectura.SETTINGS.pens : [];
    return pens.filter((pen) => pen && pen.id);
  };

  // Rotate an occupancy grid (z * n * n + y * n + x) about the vertical axis by steps * 90 degrees: (x, y) -> (n - 1 - y, x).
  const turnOccupancy = (occ, n, maxH, steps) => {
    let cur = occ;
    for (let s = 0; s < steps; s++) {
      const next = new Uint8Array(cur.length);
      for (let z = 0; z < maxH; z++) {
        for (let y = 0; y < n; y++) {
          for (let x = 0; x < n; x++) {
            if (cur[(z * n + y) * n + x]) next[(z * n + x) * n + (n - 1 - y)] = 1;
          }
        }
      }
      cur = next;
    }
    return cur;
  };

  const generate = (params = {}, rng, noise, bounds = {}) => {
    const p = params || {};
    const width = num(bounds.width, 297);
    const height = num(bounds.height, 210);
    const inset = bounds.truncate ? num(bounds.m, 0) : 0;
    const pageW = width - inset * 2;
    const pageH = height - inset * 2;
    const rectPoly = makePoly([
      { x: inset, y: inset },
      { x: width - inset, y: inset },
      { x: width - inset, y: height - inset },
      { x: inset, y: height - inset },
    ]);
    const seed = Math.round(num(p.seed, 0));
    const modeKey = ['noise', 'radial', 'nested'].includes(p.mode) ? p.mode : 'noise';
    const occOverride = p._occupancyOverride && Array.isArray(p._occupancyOverride.cells) ? p._occupancyOverride : null; // test-only
    const maxH = occOverride ? Math.round(clamp(num(occOverride.maxH, 8), 1, 24)) : Math.round(clamp(num(p.maxHeight, 8), 1, 24));
    const fill = clamp(num(p.fill, 0.55), 0.05, 1);
    const falloff = clamp(num(p.radialFalloff, 1.2), 0.2, 4);
    const radialNoise = clamp(num(p.radialNoise, 0.3), 0, 1);
    const ringWidth = Math.round(clamp(num(p.ringWidth, 1), 1, 6));
    const ringGap = Math.round(clamp(num(p.ringGap, 1), 0, 6));
    const ringDrop = Math.round(clamp(num(p.ringDrop, 1), -4, 6));
    const doorway = p.doorway !== false;
    const doorWidth = Math.round(clamp(num(p.doorWidth, 1), 1, 5));
    const erosion = clamp(num(p.erosion, 0), 0, 0.9);
    const erosionNoise = clamp(num(p.erosionNoise, 0.5), 0, 1);
    const bandHeight = Math.round(clamp(num(p.bandHeight, 3), 1, 12));
    const bandShift = Math.round(clamp(num(p.bandShift, 0), -4, 4));
    // w4-creative: footprint clip shape, terraces, seeded per-column height jitter, hatch jitter, cross-hatch.
    const clipShape = ['square', 'circle', 'diamond', 'cross', 'ring'].includes(p.clipShape) ? p.clipShape : 'square';
    const terraceStep = Math.round(clamp(num(p.terraceStep, 1), 1, 8));
    const heightJitter = clamp(num(p.heightJitter, 0), 0, 1);
    const hatchJitter = clamp(num(p.hatchJitter, 0), 0, 45);
    const floatingBlocks = p.floatingBlocks === true;
    // Depth-break halo (mm): the far surface keeps this gap from an edge where a nearer surface lands edge to edge with it.
    const haloGap = clamp(num(p.haloGap, 0.8), 0, 3);
    // Legacy Cross-Hatch select: 'all' crosses every group, 'shaded' crosses the shadow overlay. Per-group checkboxes add to it.
    const crossHatch = ['off', 'shaded', 'all'].includes(p.crossHatch) ? p.crossHatch : 'off';
    const crossOf = {
      top: p.topCross === true || crossHatch === 'all',
      left: p.leftCross === true || crossHatch === 'all',
      right: p.rightCross === true || crossHatch === 'all',
      shadow: p.shadowCross === true || crossHatch !== 'off',
    };
    // Fill style per group: 'hatch' is the native lattice hatch; any other value runs the shared pattern-fill library.
    const styleOf = {};
    ['top', 'left', 'right', 'shadow'].forEach((g) => {
      const v = p[`${g}FillStyle`];
      styleOf[g] = typeof v === 'string' && v && v !== 'hatch' && v !== 'none' ? v : 'hatch';
    });
    const patternGen = Vectura.AlgorithmRegistry._generatePatternFillPaths;
    const PC = (typeof window !== 'undefined' && (window.polygonClipping || window.PolygonClipping)) || null;
    if (typeof patternGen !== 'function') Object.keys(styleOf).forEach((g) => { styleOf[g] = 'hatch'; });
    if (!PC) styleOf.shadow = 'hatch'; // the shadow region needs polygon booleans

    // Noise: the shared Noise Rack stack, or a plain hashed value noise when the rack is unavailable.
    const NoiseRack = Vectura.NoiseRack;
    const noiseLayers = (Array.isArray(p.noises) ? p.noises : []).filter((layer) => layer && layer.enabled !== false);
    const rack = noiseLayers.length && NoiseRack && noise ? NoiseRack.createEvaluator({ noise, seed }) : null;
    const maxAmp = noiseLayers.reduce((sum, layer) => sum + Math.abs(layer.amplitude ?? 1), 0) || 1;
    const valueNoise = (x, y) => {
      const x0 = Math.floor(x);
      const y0 = Math.floor(y);
      const fx = x - x0;
      const fy = y - y0;
      const sx = fx * fx * (3 - 2 * fx);
      const sy = fy * fy * (3 - 2 * fy);
      const a = hash3(x0, y0, 7, seed);
      const b = hash3(x0 + 1, y0, 7, seed);
      const c = hash3(x0, y0 + 1, 7, seed);
      const d = hash3(x0 + 1, y0 + 1, 7, seed);
      return (a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy) * 2 - 1;
    };
    const CELL_MM = 10;
    // Layers sample at the cell position scaled to mm; maxAmp counts a missing amplitude as 1.
    const sampleStack = rack
      ? NoiseRack.createStackSampler({
        layers: noiseLayers,
        rack,
        project: (layer) => (x, y) => rack.sampleScalar(x * CELL_MM, y * CELL_MM, layer, { worldX: x * CELL_MM, worldY: y * CELL_MM }),
        maxAmplitude: maxAmp,
      })
      : null;
    const noiseAt = (x, y) => {
      if (!rack) return valueNoise(x * 0.35, y * 0.35);
      return clamp((sampleStack(x, y) ?? 0) / maxAmp, -1, 1);
    };

    // ---- occupancy ----------------------------------------------------------------------------------
    let n = occOverride ? Math.round(clamp(num(occOverride.n, 8), 1, 28)) : Math.round(clamp(num(p.gridSize, 14), 4, 28));
    let notice = null;
    const build = (size) => {
      if (occOverride) {
        const occ = new Uint8Array(size * size * maxH);
        let count = 0;
        occOverride.cells.forEach(([x, y, z]) => {
          if (x >= 0 && y >= 0 && z >= 0 && x < size && y < size && z < maxH && !occ[(z * size + y) * size + x]) { occ[(z * size + y) * size + x] = 1; count++; }
        });
        return { occ, count, size };
      }
      const c = (size - 1) / 2;
      const hmap = new Int16Array(size * size);
      for (let y = 0; y < size; y++) {
        for (let x = 0; x < size; x++) {
          let h = 0;
          if (modeKey === 'noise') {
            const u = (noiseAt(x, y) + 1) / 2;
            const base = 1 - fill;
            h = u < base ? 0 : Math.max(1, Math.ceil(((u - base) / Math.max(1e-6, fill)) * maxH));
          } else if (modeKey === 'radial') {
            const d = Math.hypot(x - c, y - c) / (size / 2) + noiseAt(x, y) * radialNoise * 0.35;
            h = Math.round(maxH * Math.pow(clamp(1 - d, 0, 1), falloff));
          } else {
            const d = Math.round(Math.max(Math.abs(x - c), Math.abs(y - c)));
            const period = ringWidth + ringGap;
            const k = Math.floor(d / period);
            if (d % period < ringWidth) {
              h = clamp(maxH - k * ringDrop, 1, maxH);
              if (doorway) {
                const side = k % 2 === 0 ? 1 : -1;
                const along = side > 0 ? x - c : c - x;
                const across = Math.abs(y - c);
                if (Math.abs(x - c) >= Math.abs(y - c) && along > 0 && across <= doorWidth / 2) h = 0;
              }
            }
          }
          if (h > 0 && terraceStep > 1) h = Math.min(maxH, Math.ceil(h / terraceStep) * terraceStep);
          if (h > 0 && heightJitter > 0) h = Math.max(1, Math.round(h * (1 - heightJitter * hash3(x, y, 97, seed))));
          if (clipShape !== 'square') {
            const ax = Math.abs(x - c);
            const ay = Math.abs(y - c);
            const half = size / 2;
            const rr = Math.hypot(x - c, y - c);
            const inside = clipShape === 'circle' ? rr <= half
              : clipShape === 'diamond' ? ax + ay <= half
                : clipShape === 'cross' ? Math.min(ax, ay) <= size / 6
                  : rr <= half && rr >= half * 0.5;
            if (!inside) h = 0;
          }
          hmap[y * size + x] = clamp(h, 0, maxH);
        }
      }
      const occ = new Uint8Array(size * size * maxH);
      let count = 0;
      for (let z = 0; z < maxH; z++) {
        const shift = bandShift * Math.floor(z / bandHeight);
        for (let y = 0; y < size; y++) {
          for (let x = 0; x < size; x++) {
            const sx = x - shift;
            if (sx < 0 || sx >= size) continue;
            if (z >= hmap[y * size + sx]) continue;
            if (erosion > 0) {
              const field = (1 - erosionNoise) * hash3(x, y, z, seed) + erosionNoise * ((noiseAt(x + z * 2.3, y - z * 1.7) + 1) / 2);
              if (field < erosion) continue;
            }
            occ[(z * size + y) * size + x] = 1;
            count++;
          }
        }
      }
      if (!floatingBlocks && count) {
        // Keep only voxels face-connected (through occupied neighbours) to an occupied voxel on the ground layer.
        const keep = new Uint8Array(occ.length);
        const stack = [];
        for (let i = 0; i < size * size; i++) {
          if (occ[i]) { keep[i] = 1; stack.push(i); }
        }
        const layer = size * size;
        while (stack.length) {
          const i = stack.pop();
          const z = Math.floor(i / layer);
          const rem = i - z * layer;
          const y = Math.floor(rem / size);
          const x = rem - y * size;
          const visit = (xx, yy, zz) => {
            if (xx < 0 || yy < 0 || zz < 0 || xx >= size || yy >= size || zz >= maxH) return;
            const k = (zz * size + yy) * size + xx;
            if (occ[k] && !keep[k]) { keep[k] = 1; stack.push(k); }
          };
          visit(x + 1, y, z); visit(x - 1, y, z); visit(x, y + 1, z); visit(x, y - 1, z); visit(x, y, z + 1); visit(x, y, z - 1);
        }
        count = 0;
        for (let i = 0; i < occ.length; i++) {
          if (occ[i] && !keep[i]) occ[i] = 0;
          else if (occ[i]) count++;
        }
      }
      return { occ, count, size };
    };
    let grid = build(n);
    while (grid.count > MAX_VOXELS && n > 4) {
      n = Math.max(4, n - 2);
      grid = build(n);
      notice = { control: 'gridSize', message: `Isometric Voxel Field had too many blocks; Grid Size was trimmed to ${n}. Lower Grid Size or Max Height.` };
    }
    const makeEmpty = (note) => {
      const out = [];
      Object.defineProperty(out, 'notice', { value: note, enumerable: false, configurable: true, writable: true });
      return out;
    };
    if (!grid.count) {
      return makeEmpty({ control: 'fill', message: 'Isometric Voxel Field has no blocks. Raise Fill (Noise rule) or Max Height, or lower Erosion.' });
    }
    // Field turn: rotate the whole field about its vertical axis in 90 degree steps (clockwise seen from above).
    // The light stays a screen bearing, so shadows keep their on-screen direction while the blocks turn under them.
    const turnSteps = ((Math.round(num(p.fieldTurn, 0) / 90) % 4) + 4) % 4;
    if (turnSteps) grid = { ...grid, occ: turnOccupancy(grid.occ, n, maxH, turnSteps) };
    const occ = grid.occ;
    const isOcc = (x, y, z) => x >= 0 && y >= 0 && z >= 0 && x < n && y < n && z < maxH && occ[(z * n + y) * n + x] === 1;
    // ---- exposed faces ----------------------------------------------------------------------------------
    const voxels = []; // exposed voxels (for the fit)
    const faces = [];
    for (let z = 0; z < maxH; z++) {
      for (let y = 0; y < n; y++) {
        for (let x = 0; x < n; x++) {
          if (!isOcc(x, y, z)) continue;
          const top = !isOcc(x, y, z + 1);
          const right = !isOcc(x + 1, y, z);
          const left = !isOcc(x, y + 1, z);
          if (!top && !right && !left) continue;
          voxels.push({ x, y, z });
          const sum = x + y + z;
          if (top) faces.push({ cls: 'top', x, y, z, sum, plane: (z + 1) * 3, vis: [] });
          if (left) faces.push({ cls: 'left', x, y, z, sum, plane: (y + 1) * 3 + 1, vis: [] });
          if (right) faces.push({ cls: 'right', x, y, z, sum, plane: (x + 1) * 3 + 2, vis: [] });
        }
      }
    }

    // ---- projection and fit ---------------------------------------------------------------------------
    const proj1 = (x, y, z) => ({ x: (x - y) * C30, y: (x + y) * 0.5 - z });
    let bMinX = Infinity;
    let bMinY = Infinity;
    let bMaxX = -Infinity;
    let bMaxY = -Infinity;
    voxels.forEach((v) => {
      [[0, 0, 1], [1, 0, 1], [1, 0, 0], [1, 1, 0], [0, 1, 0], [0, 1, 1]].forEach(([a, b, c]) => {
        const q = proj1(v.x + a, v.y + b, v.z + c);
        bMinX = Math.min(bMinX, q.x);
        bMaxX = Math.max(bMaxX, q.x);
        bMinY = Math.min(bMinY, q.y);
        bMaxY = Math.max(bMaxY, q.y);
      });
    });
    const sizePct = clamp(num(p.sizePct, 90), 10, 200) / 100;
    const S = Math.min(pageW / Math.max(1e-6, bMaxX - bMinX), pageH / Math.max(1e-6, bMaxY - bMinY)) * sizePct;
    const ox = width / 2 - ((bMinX + bMaxX) / 2) * S + num(p.offsetX, 0);
    const oy = height / 2 - ((bMinY + bMaxY) / 2) * S + num(p.offsetY, 0);
    const proj = (x, y, z) => ({ x: ox + (x - y) * C30 * S, y: oy + ((x + y) * 0.5 - z) * S });
    // Lattice point (u, w) = (x - y, x + y - 2z) -> screen.
    const latPt = (u, w) => ({ x: ox + u * C30 * S, y: oy + w * 0.5 * S });

    // ---- visibility map on the isometric triangle lattice -------------------------------------------------
    // Every lattice point lands on a triangular lattice of side 1. A unit face is a rhombus of 2 lattice triangles;
    // a voxel hexagon is 6. Triangle R(u, w) = (u,w) (u,w+2) (u+1,w+1); L(u, w) = (u,w) (u,w+2) (u-1,w+1).
    // The visible surface of a triangle is the exposed face of the voxel with the largest x+y+z (sums along one
    // view ray are strictly increasing, so there are no ties). Integer keys: 3x the centroid.
    const triKey = (t, u, w) => ((t === 0 ? 3 * u + 1 : 3 * u - 1) + 256) * 1024 + (3 * w + 3 + 512);
    const faceTris = (f) => {
      const u0 = f.x - f.y;
      const s = f.x + f.y - 2 * f.z;
      if (f.cls === 'top') return [[0, u0, s - 2], [1, u0, s - 2]];
      if (f.cls === 'right') return [[0, u0, s], [1, u0 + 1, s - 1]];
      return [[1, u0, s], [0, u0 - 1, s - 1]];
    };
    const visMap = new Map();
    faces.forEach((f, fi) => {
      faceTris(f).forEach(([t, u, w]) => {
        const key = triKey(t, u, w);
        const cur = visMap.get(key);
        if (!cur || cur.sum < f.sum) visMap.set(key, { t, u, w, fi, sum: f.sum, plane: f.plane, poly: null });
      });
    });
    const triPoly = (e) => {
      if (!e.poly) {
        const du = e.t === 0 ? 1 : -1;
        e.poly = makePoly([latPt(e.u, e.w), latPt(e.u, e.w + 2), latPt(e.u + du, e.w + 1)]);
      }
      return e.poly;
    };
    visMap.forEach((e) => faces[e.fi].vis.push(e));

    // ---- depth breaks and halo strips ---------------------------------------------------------------------
    // Neighbours across the 3 edges of a triangle: [neighbour type, nu, nw, edge a (u, w), edge b (u, w)].
    const triNbrs = (t, u, w) => (t === 0
      ? [[1, u, w, u, w, u, w + 2], [1, u + 1, w - 1, u, w, u + 1, w + 1], [1, u + 1, w + 1, u, w + 2, u + 1, w + 1]]
      : [[0, u, w, u, w, u, w + 2], [0, u - 1, w - 1, u, w, u - 1, w + 1], [0, u - 1, w + 1, u, w + 2, u - 1, w + 1]]);
    // Depth (x + y + z) of the point a plane holds at lattice point (u, w); larger = nearer the viewer along (1, 1, 1).
    const depthAt = (plane, u, w) => {
      const cls = plane % 3;
      const lvl = Math.floor(plane / 3);
      if (cls === 0) return w + 3 * lvl; // top z = lvl
      if (cls === 1) return 3 * lvl + 1.5 * u - 0.5 * w; // left y = lvl
      return 3 * lvl - 1.5 * u - 0.5 * w; // right x = lvl
    };
    // Convex polygons (makePoly) of the far surface within haloGap of each depth-break edge. A depth break is an
    // edge between two visible triangles whose faces do not meet along it in 3D (they sit at different depths on
    // the same view rays); a fold meets in 3D and gets no halo.
    const haloStrips = [];
    // Keep the part of a convex polygon where fn(q) <= 0 (fn linear).
    const clipHalf = (pts, fn) => {
      const kept = [];
      for (let i = 0; i < pts.length; i++) {
        const q0 = pts[i];
        const q1 = pts[(i + 1) % pts.length];
        const d0 = fn(q0);
        const d1 = fn(q1);
        if (d0 <= 0) kept.push(q0);
        if ((d0 <= 0) !== (d1 <= 0)) {
          const f = d0 / (d0 - d1);
          kept.push({ x: q0.x + (q1.x - q0.x) * f, y: q0.y + (q1.y - q0.y) * f });
        }
      }
      return kept;
    };
    const polyArea = (pts) => pts.reduce((acc, a, i) => {
      const b = pts[(i + 1) % pts.length];
      return acc + a.x * b.y - b.x * a.y;
    }, 0) / 2;
    if (haloGap > 0) {
      visMap.forEach((e, key) => {
        triNbrs(e.t, e.u, e.w).forEach(([nt, nu, nw, a0, a1, b0, b1]) => {
          const nkey = triKey(nt, nu, nw);
          const other = visMap.get(nkey);
          if (!other || other.plane === e.plane || nkey < key) return;
          const dA = depthAt(e.plane, a0, a1) - depthAt(other.plane, a0, a1);
          const dB = depthAt(e.plane, b0, b1) - depthAt(other.plane, b0, b1);
          if (Math.abs(dA) < 1e-9 && Math.abs(dB) < 1e-9) return; // fold
          const mid = dA + dB;
          if (Math.abs(mid) < 1e-9) return; // planes cross along the edge: not a clean break
          const far = mid < 0 ? e : other;
          const du = far.t === 0 ? 1 : -1;
          const tri = [latPt(far.u, far.w), latPt(far.u, far.w + 2), latPt(far.u + du, far.w + 1)];
          const A = latPt(a0, a1);
          const B = latPt(b0, b1);
          const len = Math.hypot(B.x - A.x, B.y - A.y);
          const ex = (B.x - A.x) / len;
          const ey = (B.y - A.y) / len;
          // Signed distance from the edge line, positive toward the far triangle's third vertex.
          const sideOf = (q) => ex * (q.y - A.y) - ey * (q.x - A.x);
          const sgn = tri.reduce((acc, q) => (Math.abs(sideOf(q)) > Math.abs(acc) ? sideOf(q) : acc), 0) >= 0 ? 1 : -1;
          const dist = (q) => sgn * sideOf(q);
          const kept = clipHalf(tri, (q) => dist(q) - haloGap);
          if (kept.length >= 3) haloStrips.push(makePoly(kept));
          // Ends of the break: the far surface goes on past the far triangle (its rhombus mate, the next face of the
          // same plane). Clear it inside the box [-gap, len + gap] along the edge x [-gap, gap] across it, so no mark
          // runs up to the end points. Walk visible same-plane neighbours outward while they still touch the box.
          const along = (q) => ex * (q.x - A.x) + ey * (q.y - A.y);
          const box = [
            (q) => -along(q) - haloGap,
            (q) => along(q) - len - haloGap,
            (q) => dist(q) - haloGap,
            (q) => -dist(q) - haloGap,
          ];
          const bx0 = Math.min(A.x, B.x) - haloGap * 1.5;
          const bx1 = Math.max(A.x, B.x) + haloGap * 1.5;
          const by0 = Math.min(A.y, B.y) - haloGap * 1.5;
          const by1 = Math.max(A.y, B.y) + haloGap * 1.5;
          const farKey = triKey(far.t, far.u, far.w);
          const seen = new Set([farKey]);
          let ring = [far];
          for (let r = 0; r < 4 && ring.length; r++) {
            const next = [];
            ring.forEach((c) => {
              triNbrs(c.t, c.u, c.w).forEach(([mt, mu, mw]) => {
                const mkey = triKey(mt, mu, mw);
                if (seen.has(mkey)) return;
                seen.add(mkey);
                const m = visMap.get(mkey);
                if (!m || m.plane !== far.plane) return;
                const poly = triPoly(m);
                if (poly.maxX < bx0 || poly.minX > bx1 || poly.maxY < by0 || poly.minY > by1) return;
                next.push(m);
                let cut = poly.pts;
                for (let k = 0; k < box.length && cut.length >= 3; k++) cut = clipHalf(cut, box[k]);
                if (cut.length >= 3 && Math.abs(polyArea(cut)) > 1e-9) haloStrips.push(makePoly(cut));
              });
            });
            ring = next;
          }
        });
      });
    }
    const haloMinus = haloStrips.length ? haloStrips : null;
    // Combine a caller's cut list with the halo strips.
    const withHalo = (minus) => (haloMinus ? (minus && minus.length ? minus.concat(haloMinus) : haloMinus) : minus);
    // Uniform grid over the strips so a mark only tests the strips near it (a field has thousands of strips and
    // tens of thousands of marks; a linear scan per mark was the hot spot). Returns the strips whose bounds touch
    // the box, in strip order, so the result equals a filter over the whole list.
    const HALO_CELL = 6;
    const haloGrid = new Map();
    if (haloMinus) {
      haloMinus.forEach((h, idx) => {
        const cx1 = Math.floor((h.maxX + 1e-6) / HALO_CELL);
        const cy1 = Math.floor((h.maxY + 1e-6) / HALO_CELL);
        for (let cx = Math.floor((h.minX - 1e-6) / HALO_CELL); cx <= cx1; cx++) {
          for (let cy = Math.floor((h.minY - 1e-6) / HALO_CELL); cy <= cy1; cy++) {
            const key = cx * 1048576 + cy;
            const bucket = haloGrid.get(key);
            if (bucket) bucket.push(idx); else haloGrid.set(key, [idx]);
          }
        }
      });
    }
    const haloNear = (mnX, mnY, mxX, mxY) => {
      const hit = new Set();
      const cx1 = Math.floor((mxX + 1e-6) / HALO_CELL);
      const cy1 = Math.floor((mxY + 1e-6) / HALO_CELL);
      for (let cx = Math.floor((mnX - 1e-6) / HALO_CELL); cx <= cx1; cx++) {
        for (let cy = Math.floor((mnY - 1e-6) / HALO_CELL); cy <= cy1; cy++) {
          const bucket = haloGrid.get(cx * 1048576 + cy);
          if (bucket) bucket.forEach((idx) => hit.add(idx));
        }
      }
      return Array.from(hit).sort((a, b) => a - b).map((idx) => haloMinus[idx])
        .filter((h) => !(h.maxX < mnX - 1e-6 || h.minX > mxX + 1e-6 || h.maxY < mnY - 1e-6 || h.minY > mxY + 1e-6));
    };
    // Cut a polyline (or a dot) against the strips; returns the pieces that remain.
    const cutHalo = (pts) => {
      if (!haloMinus) return [pts];
      let mnX = Infinity;
      let mnY = Infinity;
      let mxX = -Infinity;
      let mxY = -Infinity;
      pts.forEach((q) => {
        mnX = Math.min(mnX, q.x); mxX = Math.max(mxX, q.x); mnY = Math.min(mnY, q.y); mxY = Math.max(mxY, q.y);
      });
      const near = haloNear(mnX, mnY, mxX, mxY);
      if (!near.length) return [pts];
      if (pts.every((q) => q.x === pts[0].x && q.y === pts[0].y)) {
        const q = pts[0];
        const inside = near.some((h) => h.pts.every((a, i) => {
          const b = h.pts[(i + 1) % h.pts.length];
          return h.sgn * ((b.x - a.x) * (q.y - a.y) - (b.y - a.y) * (q.x - a.x)) >= -1e-9;
        }));
        return inside ? [] : [pts];
      }
      const out = [];
      let cur = null;
      for (let i = 0; i + 1 < pts.length; i++) {
        const a = pts[i];
        const b = pts[i + 1];
        const l = Math.hypot(b.x - a.x, b.y - a.y);
        if (l < 1e-9) continue;
        const dx = (b.x - a.x) / l;
        const dy = (b.y - a.y) / l;
        const cuts = [];
        near.forEach((h) => { const r = clipS(a.x, a.y, dx, dy, h, 0, l, -1e-7); if (r) cuts.push(r); });
        const keep = subtractIv([[0, l]], mergeIv(cuts));
        if (!keep.length) { cur = null; continue; }
        keep.forEach(([s0, s1]) => {
          const p0 = { x: a.x + dx * s0, y: a.y + dy * s0 };
          const p1 = { x: a.x + dx * s1, y: a.y + dy * s1 };
          if (cur && s0 <= 1e-9) cur.push(p1);
          else { cur = [p0, p1]; out.push(cur); }
          if (s1 < l - 1e-9) cur = null;
        });
      }
      return out;
    };

    // ---- light, tone, hatch families --------------------------------------------------------------------
    // lightAzimuth is a compass bearing on screen (0 = top, clockwise) of the side the light comes from.
    // The screen direction (sin, -cos) is inverted through proj() to a world horizontal vector (a, b).
    const bearing = num(p.lightAzimuth, 270) * DEG;
    const elevation = clamp(num(p.lightElevation, 28), 8, 80) * DEG;
    const lsx = Math.sin(bearing);
    const lsy = -Math.cos(bearing);
    let la = (lsx / C30 + 2 * lsy) / 2;
    let lb = (2 * lsy - lsx / C30) / 2;
    const lh = Math.hypot(la, lb) || 1;
    la /= lh;
    lb /= lh;
    const azimuth = Math.atan2(lb, la);
    const L = [Math.cos(elevation) * la, Math.cos(elevation) * lb, Math.sin(elevation)];
    const shared = p.hatchMode === 'shared';
    const spacing0 = clamp(num(p.hatchSpacing, 1.4), 0.3, 8);
    const classFill = { top: Math.round(clamp(num(p.topFill, 1), 0, 3)), left: Math.round(clamp(num(p.leftFill, 2), 0, 3)), right: Math.round(clamp(num(p.rightFill, 2), 0, 3)) };
    const shadeFaces = p.shadeFaces !== false;
    const angleOf = {
      top: shared ? num(p.sharedAngle, 60) : num(p.topAngle, 0),
      left: shared ? num(p.sharedAngle, 60) : num(p.leftAngle, 90),
      right: shared ? num(p.sharedAngle, 60) : num(p.rightAngle, 30),
      shadow: shared ? num(p.sharedAngle, 60) : num(p.shadowAngle, 30),
    };
    // Form shadow: a face class turned away from the light is wholly in shadow.
    const AXIS = { top: 2, left: 1, right: 0 };
    const formShadow = {};
    ['top', 'left', 'right'].forEach((cls) => { formShadow[cls] = shadeFaces && L[AXIS[cls]] <= 0.02; });
    // Base spacing per group: the group slider when Per-Face Spacing is on, else the shared Hatch Spacing.
    const perFaceSpacing = p.perFaceSpacing === true;
    const SP_LABEL = { top: 'Top Spacing', left: 'Left Spacing', right: 'Right Spacing', shadow: 'Shadow Spacing' };
    const baseSp = {};
    ['top', 'left', 'right', 'shadow'].forEach((g) => { baseSp[g] = perFaceSpacing ? clamp(num(p[`${g}Spacing`], spacing0), 0.3, 8) : spacing0; });

    // Path budget: raise spacing (never an empty result) and name the slider. One factor scales every group.
    const cellMm = S;
    // Lines merge across coplanar faces now: measured paths / raw per-face estimate is 0.12 to 0.8 (0.2 to 0.35 near the budget).
    const MERGE_FACTOR = 0.45;
    const estGroups = (mult) => {
      const est = { top: 0, left: 0, right: 0, shadow: 0 };
      faces.forEach((f) => {
        const g = f.cls;
        if (styleOf[g] === 'hatch' && classFill[g]) est[g] += MERGE_FACTOR * ((cellMm * 1.2) / (baseSp[g] * mult) / TONE_EVERY[classFill[g]]) * (crossOf[g] ? 2 : 1);
        if (shadeFaces && styleOf.shadow === 'hatch') est.shadow += MERGE_FACTOR * ((cellMm * 1.2) / (baseSp.shadow * mult)) * (formShadow[g] ? 1 : 0.25) * (crossOf.shadow ? 2 : 1);
      });
      return est;
    };
    const estLines = (mult) => {
      const e = estGroups(mult);
      return e.top + e.left + e.right + e.shadow + faces.length * 0.9 * MERGE_FACTOR;
    };
    let budgetMult = 1;
    const est0 = estLines(1);
    if (est0 > MAX_PATHS) {
      budgetMult = Math.min(6, est0 / MAX_PATHS);
      const parts = estGroups(1);
      const top = ['top', 'left', 'right', 'shadow'].reduce((a, g) => (parts[g] > parts[a] ? g : a), 'top');
      const control = perFaceSpacing ? `${top}Spacing` : 'hatchSpacing';
      const label = perFaceSpacing ? SP_LABEL[top] : 'Hatch Spacing';
      const shown = (baseSp[perFaceSpacing ? top : 'top'] * budgetMult).toFixed(1);
      notice = { control, message: `Isometric Voxel Field would draw about ${Math.round(est0)} lines; ${perFaceSpacing ? 'every group spacing was raised, ' + label + ' is now ' : 'Hatch Spacing was raised to '}${shown} mm. Raise ${label} or lower Grid Size.` };
    }
    const spacingOf = {};
    ['top', 'left', 'right', 'shadow'].forEach((g) => { spacingOf[g] = baseSp[g] * budgetMult; });
    // Library fill styles may carry their own spacing (`<group>LibSpacing`); absent or null follows the group spacing above.
    const libSpacingOf = {};
    ['top', 'left', 'right', 'shadow'].forEach((g) => {
      const own = p[`${g}LibSpacing`];
      libSpacingOf[g] = (own !== null && own !== undefined && Number.isFinite(Number(own)) ? clamp(Number(own), 0.3, 8) : baseSp[g]) * budgetMult;
    });

    const pens = resolvePens();
    const penOf = (key) => {
      const idx = Math.round(clamp(num(p[key], 1), 1, 4));
      return pens.length > 1 ? pens[(idx - 1) % pens.length].id : null;
    };
    const penIds = { top: penOf('topPen'), left: penOf('leftPen'), right: penOf('rightPen'), shadow: penOf('shadowPen'), outline: penOf('outlinePen') };

    const paths = [];
    const emit = (ax, ay, dx, dy, s0, s1, meta, penId) => {
      if (s1 - s0 < MIN_PIECE_MM) return;
      const path = [
        { x: ax + dx * s0, y: ay + dy * s0 },
        { x: ax + dx * s1, y: ay + dy * s1 },
      ];
      path.meta = { algorithm: 'isoVoxel', straight: true, ...meta };
      if (penId) path.meta.penId = penId;
      paths.push(path);
    };

    // ---- interval helpers (sorted [s0, s1] lists along one line) ---------------------------------------------
    const mergeIv = (list) => {
      const sorted = list.slice().sort((a, b) => a[0] - b[0]);
      const out = [];
      sorted.forEach((r) => {
        const last = out[out.length - 1];
        if (last && r[0] <= last[1] + 1e-6) last[1] = Math.max(last[1], r[1]);
        else out.push([r[0], r[1]]);
      });
      return out;
    };
    const intersectIv = (A, B) => {
      const out = [];
      let i = 0;
      let j = 0;
      while (i < A.length && j < B.length) {
        const s0 = Math.max(A[i][0], B[j][0]);
        const s1 = Math.min(A[i][1], B[j][1]);
        if (s1 > s0) out.push([s0, s1]);
        if (A[i][1] < B[j][1]) i++;
        else j++;
      }
      return out;
    };
    const subtractIv = (A, B) => {
      let out = A;
      B.forEach(([a, b]) => { out = subtractInterval(out, a, b); });
      return out;
    };

    // Hatch one region on the global line lattice of an angle: lines at (k + phase) * spacing, only every
    // `every`-th k. region = convex polys (lattice triangles or hulls), optionally cut to the union of
    // `pieces` (convex polys) and minus the union of `minus` (convex polys). Each line is one merged interval list.
    const hatchRegion = (region, angDeg, phase, every, meta, penId, pieces, minus, spacing) => {
      if (!region.length) return;
      const ang = angDeg * DEG;
      const dx = Math.cos(ang);
      const dy = Math.sin(ang);
      const nx = -dy;
      const ny = dx;
      const kRange = (poly) => {
        let kMin = Infinity;
        let kMax = -Infinity;
        poly.pts.forEach((q) => {
          const k = (q.x * nx + q.y * ny) / spacing - phase;
          if (k < kMin) kMin = k;
          if (k > kMax) kMax = k;
        });
        return [Math.ceil(kMin), Math.floor(kMax)];
      };
      const buckets = new Map();
      region.forEach((poly) => {
        const [k0, k1] = kRange(poly);
        for (let k = k0; k <= k1; k++) {
          if (every > 1 && ((k % every) + every) % every !== 0) continue;
          let list = buckets.get(k);
          if (!list) buckets.set(k, (list = []));
          list.push(poly);
        }
      });
      let cutBuckets = null;
      if (minus && minus.length) {
        cutBuckets = new Map();
        minus.forEach((poly) => {
          const [k0, k1] = kRange(poly);
          for (let k = k0; k <= k1; k++) {
            if (!buckets.has(k)) continue;
            let list = cutBuckets.get(k);
            if (!list) cutBuckets.set(k, (list = []));
            list.push(poly);
          }
        });
      }
      const ks = Array.from(buckets.keys()).sort((a, b) => a - b);
      ks.forEach((k) => {
        const lx = nx * (k + phase) * spacing;
        const ly = ny * (k + phase) * spacing;
        const rect = clipS(lx, ly, dx, dy, rectPoly, -BIG, BIG, 0);
        if (!rect) return;
        const iv = [];
        buckets.get(k).forEach((poly) => {
          const r = clipS(lx, ly, dx, dy, poly, -BIG, BIG, 0);
          if (r) iv.push(r);
        });
        let merged = intersectIv(mergeIv(iv), [rect]);
        if (merged.length && pieces) {
          const pv = [];
          pieces.forEach((poly) => {
            const r = clipS(lx, ly, dx, dy, poly, -BIG, BIG, 0);
            if (r) pv.push(r);
          });
          merged = intersectIv(merged, mergeIv(pv));
        }
        if (merged.length && cutBuckets && cutBuckets.has(k)) {
          const cv = [];
          cutBuckets.get(k).forEach((poly) => {
            const r = clipS(lx, ly, dx, dy, poly, -BIG, BIG, 0);
            if (r) cv.push(r);
          });
          merged = subtractIv(merged, mergeIv(cv));
        }
        merged.forEach(([a, b]) => emit(lx, ly, dx, dy, a, b, meta, penId));
      });
    };

    // ---- base face hatch: every visible face of a class draws the class tone ------------------------------------
    const baseGroups = new Map();
    faces.forEach((f) => {
      if (!f.vis.length || !classFill[f.cls] || styleOf[f.cls] !== 'hatch') return;
      const clsIdx = f.cls === 'top' ? 0 : f.cls === 'left' ? 1 : 2;
      const jit = hatchJitter > 0 ? hatchJitter * (hash3(f.x, f.y, f.z * 3 + clsIdx, seed + 31) * 2 - 1) : 0;
      const ang = angleOf[f.cls] + jit;
      const key = `${f.cls}|${f.plane}|${ang.toFixed(5)}`;
      let g = baseGroups.get(key);
      if (!g) baseGroups.set(key, (g = { cls: f.cls, ang, tris: [] }));
      f.vis.forEach((e) => g.tris.push(triPoly(e)));
    });
    baseGroups.forEach((g) => {
      const every = TONE_EVERY[classFill[g.cls]];
      const meta = { kind: 'hatch', face: g.cls, shaded: formShadow[g.cls] };
      hatchRegion(g.tris, g.ang, 0, every, meta, penIds[g.cls], null, haloMinus, spacingOf[g.cls]);
      if (crossOf[g.cls]) hatchRegion(g.tris, g.ang + 90, 0, every, { ...meta, cross: true }, penIds[g.cls], null, haloMinus, spacingOf[g.cls]);
    });

    // ---- edges: a lattice edge is drawn where its two triangles differ in plane (or face meets ground) ---------
    if (p.outline !== false) {
      const lines = new Map(); // `${dir}:${line}` -> unit pieces [p0, p1] along the line
      // With a halo, silhouette edges (a visible triangle against nothing) are the far surface's own border: they are
      // collected apart and trimmed where they run into a halo strip. Fold and depth-break edges stay whole.
      const trimLines = haloMinus ? new Map() : null;
      const addEdge = (ua, wa, ub, wb, trim) => {
        let dir;
        let line;
        let p0;
        let p1;
        if (ua === ub) {
          dir = 0;
          line = ua;
          p0 = Math.min(wa, wb);
          p1 = Math.max(wa, wb);
        } else {
          const [lu, lw, ru, rw] = ua < ub ? [ua, wa, ub, wb] : [ub, wb, ua, wa];
          if (rw > lw) { dir = 1; line = lu - lw; } else { dir = 2; line = lu + lw; }
          p0 = lu;
          p1 = ru;
        }
        const key = `${dir}:${line}`;
        const target = trim && trimLines ? trimLines : lines;
        let list = target.get(key);
        if (!list) target.set(key, (list = { dir, line, iv: [] }));
        list.iv.push([p0, p1]);
      };
      visMap.forEach((e, key) => {
        const { t, u, w } = e;
        // [neighbour type, nu, nw, edge a (u, w), edge b (u, w)]
        const nb = triNbrs(t, u, w);
        nb.forEach(([nt, nu, nw, a0, a1, b0, b1]) => {
          const nkey = triKey(nt, nu, nw);
          const other = visMap.get(nkey);
          if (other) {
            if (other.plane === e.plane) return;
            if (nkey < key) return; // drawn once, from the lower key
          }
          addEdge(a0, a1, b0, b1, !other);
        });
      });
      const flushLines = (map, trim) => map.forEach(({ dir, line, iv }) => {
        mergeIv(iv).forEach(([p0, p1]) => {
          let A;
          let B;
          if (dir === 0) {
            A = latPt(line, p0);
            B = latPt(line, p1);
          } else if (dir === 1) {
            A = latPt(p0, p0 - line);
            B = latPt(p1, p1 - line);
          } else {
            A = latPt(p0, line - p0);
            B = latPt(p1, line - p1);
          }
          const l = Math.hypot(B.x - A.x, B.y - A.y);
          if (l < 1e-6) return;
          const dx = (B.x - A.x) / l;
          const dy = (B.y - A.y) / l;
          const r = clipS(A.x, A.y, dx, dy, rectPoly, 0, l, 0);
          if (!r) return;
          if (!trim) {
            emit(A.x, A.y, dx, dy, r[0], r[1], { kind: 'outline' }, penIds.outline);
            return;
          }
          const cuts = [];
          haloMinus.forEach((h) => { const c = clipS(A.x, A.y, dx, dy, h, r[0], r[1], -1e-7); if (c) cuts.push(c); });
          subtractIv([[r[0], r[1]]], mergeIv(cuts)).forEach(([s0, s1]) => emit(A.x, A.y, dx, dy, s0, s1, { kind: 'outline' }, penIds.outline));
        });
      });
      flushLines(lines, false);
      if (trimLines) flushLines(trimLines, true);
    }

    // ---- one shadow treatment: an overlay of the shadow family on top of the base hatch -----------------------------
    // Lines at the shadow angle, spacing = hatch spacing, lattice shifted half a spacing so a shadow at a face's own
    // angle doubles the density instead of repeating its lines.
    const shadowJobs = [];
    const shadowPass = (region, meta, pieces, minus, ents) => {
      if (styleOf.shadow !== 'hatch') {
        shadowJobs.push({ region, meta, pieces, minus, ents });
        return;
      }
      const cut = withHalo(minus);
      hatchRegion(region, angleOf.shadow, 0.5, 1, meta, penIds.shadow, pieces, cut, spacingOf.shadow);
      if (crossOf.shadow) hatchRegion(region, angleOf.shadow + 90, 0.5, 1, { ...meta, cross: true }, penIds.shadow, pieces, cut, spacingOf.shadow);
    };

    // Ground cast shadow: per-column hulls on z = 0, cut by every triangle that shows a face.
    if (p.castShadow !== false) {
      const horiz = 1 / Math.tan(elevation);
      const dxh = Math.cos(azimuth) * horiz;
      const dyh = Math.sin(azimuth) * horiz;
      const lim = 60;
      const hulls = [];
      for (let y = 0; y < n; y++) {
        for (let x = 0; x < n; x++) {
          let z = 0;
          while (z < maxH) {
            if (!isOcc(x, y, z)) {
              z++;
              continue;
            }
            const z0 = z;
            while (z < maxH && isOcc(x, y, z)) z++;
            const pts = [];
            [z0, z].forEach((zz) => {
              [[0, 0], [1, 0], [1, 1], [0, 1]].forEach(([a, b]) => {
                const gx = x + a - clamp(zz * dxh, -lim, lim);
                const gy = y + b - clamp(zz * dyh, -lim, lim);
                pts.push(proj(gx, gy, 0));
              });
            });
            const hp = hull(pts);
            if (hp.length >= 3) hulls.push(makePoly(hp));
          }
        }
      }
      const covered = [];
      visMap.forEach((e) => covered.push(triPoly(e)));
      shadowPass(hulls, { kind: 'shadow', on: 'ground' }, null, covered, null);
    }

    // Form shadow: whole classes turned away from the light (merged per coplanar plane).
    if (shadeFaces) {
      const formGroups = new Map();
      faces.forEach((f) => {
        if (!formShadow[f.cls] || !f.vis.length) return;
        const key = `${f.cls}|${f.plane}`;
        let g = formGroups.get(key);
        if (!g) formGroups.set(key, (g = { cls: f.cls, tris: [], ents: [] }));
        f.vis.forEach((e) => { g.tris.push(triPoly(e)); g.ents.push(e); });
      });
      formGroups.forEach((g) => shadowPass(g.tris, { kind: 'shadow', on: g.cls }, null, null, g.ents));
    }

    // Cast shadow on lit faces (exact): for each occluding voxel, its corners are projected along -L onto the face
    // plane (convex hull) and clipped to the face square, all in plane coordinates; mapped to screen afterwards.
    if (shadeFaces) {
      const mark = new Uint32Array(n * n * maxH);
      let markStamp = 0;
      const AX = { top: [2, 0, 1], right: [0, 1, 2], left: [1, 0, 2] };
      const clipHalf = (poly, axis, val, keepGreater) => {
        const out = [];
        for (let i = 0; i < poly.length; i++) {
          const a = poly[i];
          const b = poly[(i + 1) % poly.length];
          const da = keepGreater ? a[axis] - val : val - a[axis];
          const db = keepGreater ? b[axis] - val : val - b[axis];
          if (da >= 0) out.push(a);
          if ((da >= 0) !== (db >= 0)) {
            const t = da / (da - db);
            out.push({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
          }
        }
        return out;
      };
      faces.forEach((f) => {
        if (!f.vis.length || formShadow[f.cls]) return;
        const [ax, ia, ib] = AX[f.cls];
        const Ln = L[ax];
        if (Ln <= 0.02) return;
        const Pp = ax === 2 ? f.z + 1 : ax === 0 ? f.x + 1 : f.y + 1;
        const org = [f.x, f.y, f.z];
        const oa = org[ia];
        const ob = org[ib];
        const to3 = (a, b) => {
          const q = [0, 0, 0];
          q[ax] = Pp;
          q[ia] = oa + a;
          q[ib] = ob + b;
          return q;
        };
        const sq = [to3(0, 0), to3(1, 0), to3(1, 1), to3(0, 1)];
        // Occupied cells touched by the prism swept from the face square along +L (unit steps, 1-cell padding).
        markStamp++;
        const cand = [];
        for (let t = 0; t < 400; t += 1) {
          const mn = [Infinity, Infinity, Infinity];
          const mx = [-Infinity, -Infinity, -Infinity];
          sq.forEach((q) => {
            for (let d = 0; d < 3; d++) {
              const v = q[d] + L[d] * t;
              if (v < mn[d]) mn[d] = v;
              if (v > mx[d]) mx[d] = v;
            }
          });
          if (mn[2] >= maxH || mx[0] < -1 || mn[0] > n + 1 || mx[1] < -1 || mn[1] > n + 1) break;
          const x0 = Math.max(0, Math.floor(mn[0]) - 1);
          const x1 = Math.min(n - 1, Math.floor(mx[0]) + 1);
          const y0 = Math.max(0, Math.floor(mn[1]) - 1);
          const y1 = Math.min(n - 1, Math.floor(mx[1]) + 1);
          const z0 = Math.max(0, Math.floor(mn[2]) - 1);
          const z1 = Math.min(maxH - 1, Math.floor(mx[2]) + 1);
          for (let zz = z0; zz <= z1; zz++) {
            for (let yy = y0; yy <= y1; yy++) {
              for (let xx = x0; xx <= x1; xx++) {
                const idx = (zz * n + yy) * n + xx;
                if (!occ[idx] || mark[idx] === markStamp) continue;
                mark[idx] = markStamp;
                const c = [xx, yy, zz];
                if (c[ax] + 1 <= Pp) continue; // entirely on the side away from the light
                cand.push(c);
              }
            }
          }
        }
        const pieces = [];
        cand.forEach((c) => {
          const pts = [];
          let mnA = Infinity;
          let mxA = -Infinity;
          let mnB = Infinity;
          let mxB = -Infinity;
          for (let k = 0; k < 8; k++) {
            const cx = [c[0] + (k & 1), c[1] + ((k >> 1) & 1), c[2] + ((k >> 2) & 1)];
            const tt = (cx[ax] - Pp) / Ln;
            const a = cx[ia] - tt * L[ia] - oa;
            const b = cx[ib] - tt * L[ib] - ob;
            pts.push({ x: a, y: b });
            if (a < mnA) mnA = a;
            if (a > mxA) mxA = a;
            if (b < mnB) mnB = b;
            if (b > mxB) mxB = b;
          }
          if (mxA <= 0 || mnA >= 1 || mxB <= 0 || mnB >= 1) return;
          let poly = clipHalf(hull(pts), 'x', 0, true);
          if (poly.length) poly = clipHalf(poly, 'x', 1, false);
          if (poly.length) poly = clipHalf(poly, 'y', 0, true);
          if (poly.length) poly = clipHalf(poly, 'y', 1, false);
          if (poly.length < 3) return;
          let area = 0;
          for (let i = 0; i < poly.length; i++) {
            const a = poly[i];
            const b = poly[(i + 1) % poly.length];
            area += a.x * b.y - b.x * a.y;
          }
          if (Math.abs(area) < 2e-6) return;
          pieces.push(makePoly(poly.map((q) => {
            const w3 = to3(q.x, q.y);
            return proj(w3[0], w3[1], w3[2]);
          })));
        });
        if (!pieces.length) return;
        shadowPass(f.vis.map(triPoly), { kind: 'shadow', on: f.cls }, pieces, null, f.vis);
      });
    }


    // ---- shared pattern-fill library: per group Fill Style other than the native hatch ------------------------------
    // Regions are exact screen-space rings (even-odd). A face class: the union of its visible lattice triangles, found
    // by cancelling shared directed edges (integer lattice, no polygon library). The shadow group: the union of the
    // form-shadow triangles, the cast pieces on lit faces and the ground shadow, with the vendored polygon-clipping.
    const LINE_LIKE = new Set(['wave', 'wavelines', 'zigzag', 'meander']);
    const SPACING_STYLES = new Set(['hatch', 'vhatch', 'dhatch45', 'dhatch135', 'crosshatch', 'xcrosshatch', 'wave', 'wavelines', 'zigzag', 'stipple', 'dots', 'grid', 'meander', 'polygonal', 'triaxial', 'scribble']);
    const libDensity = (style, mm) => {
      // Mirrors the pattern engine's slider semantics: spacing fills read 16 / density mm, spiral reads 1 / density mm.
      if (SPACING_STYLES.has(style)) return 16 / mm;
      if (style === 'spiral') return 1 / mm;
      if (style === 'contour') return clamp(Math.round(5.6 / mm), 3, 16);
      if (style === 'radial') return clamp(2 / mm, 0.5, 8);
      return 16 / mm;
    };
    const closeRingXY = (ring) => ring.map((q) => [q.x, q.y]).concat([[ring[0].x, ring[0].y]]);
    const latticeRings = (ents) => {
      const edges = new Map();
      ents.forEach(({ t, u, w }) => {
        const A = [u, w];
        const B = [u, w + 2];
        const C = [t === 0 ? u + 1 : u - 1, w + 1];
        const ring = t === 0 ? [A, C, B] : [A, B, C];
        for (let i = 0; i < 3; i++) {
          const a = ring[i];
          const b = ring[(i + 1) % 3];
          const rk = `${b[0]},${b[1]}>${a[0]},${a[1]}`;
          if (edges.has(rk)) edges.delete(rk);
          else edges.set(`${a[0]},${a[1]}>${b[0]},${b[1]}`, { a, b, used: false });
        }
      });
      const out = new Map();
      edges.forEach((e) => {
        const k = `${e.a[0]},${e.a[1]}`;
        const list = out.get(k);
        if (list) list.push(e);
        else out.set(k, [e]);
      });
      const rings = [];
      edges.forEach((start) => {
        if (start.used) return;
        const pts = [];
        let e = start;
        while (e) {
          e.used = true;
          pts.push(e.a);
          const next = out.get(`${e.b[0]},${e.b[1]}`);
          e = next ? next.find((x) => !x.used) : null;
        }
        const keep = pts.filter((q, i) => {
          const a = pts[(i + pts.length - 1) % pts.length];
          const b = pts[(i + 1) % pts.length];
          return (q[0] - a[0]) * (b[1] - q[1]) - (q[1] - a[1]) * (b[0] - q[0]) !== 0;
        });
        if (keep.length >= 3) rings.push(keep.map(([u, w]) => latPt(u, w)));
      });
      return rings;
    };
    // A degenerate union does not fail until polygon-clipping's queue guard (1e6 events, ~1 s CPU, ~5 s on a CI runner)
    // trips, and the caller then falls back to loose rings anyway. Cap the guard at 150x the input events instead (the worst healthy call used 0.43 of a 60x cap, so 150x leaves 5x headroom): a
    // healthy sweep creates a few events per crossing, a runaway one grows without bound, so only the doomed calls change.
    const pcBounded = (op, args) => {
      if (!PC.setMaxQueueSize) return PC[op](...args);
      let events = 0;
      args.forEach((mp) => mp.forEach((poly) => poly.forEach((ring) => { events += ring.length * 2; })));
      const prev = PC.setMaxQueueSize(Math.max(20000, events * 150));
      try {
        return PC[op](...args);
      } finally {
        PC.setMaxQueueSize(prev);
      }
    };
    const ringsToMP = (rings) => (rings.length ? pcBounded('xor', rings.map((r) => [[closeRingXY(r)]])) : []);
    const mpToRings = (mp) => {
      const out = [];
      (mp || []).forEach((poly) => poly.forEach((ring) => {
        const r = ring.slice(0, -1).map(([x, y]) => ({ x, y }));
        if (r.length >= 3) out.push(r);
      }));
      return out;
    };
    const polyMP = (poly) => [[closeRingXY(poly.pts)]];
    const clipPathToPage = (pts) => {
      const out = [];
      // A dot is a zero-length path: keep it whole when it sits inside the page.
      if (pts.every((q) => q.x === pts[0].x && q.y === pts[0].y)) {
        const q = pts[0];
        return q.x >= rectPoly.minX && q.x <= rectPoly.maxX && q.y >= rectPoly.minY && q.y <= rectPoly.maxY ? [pts] : [];
      }
      let cur = null;
      for (let i = 0; i + 1 < pts.length; i++) {
        const a = pts[i];
        const b = pts[i + 1];
        const l = Math.hypot(b.x - a.x, b.y - a.y);
        if (l < 1e-9) continue;
        const dx = (b.x - a.x) / l;
        const dy = (b.y - a.y) / l;
        const r = clipS(a.x, a.y, dx, dy, rectPoly, 0, l, 0);
        if (!r) { cur = null; continue; }
        const p0 = { x: a.x + dx * r[0], y: a.y + dy * r[0] };
        const p1 = { x: a.x + dx * r[1], y: a.y + dy * r[1] };
        if (cur && r[0] <= 1e-9) cur.push(p1);
        else {
          cur = [p0, p1];
          out.push(cur);
        }
        if (r[1] < l - 1e-9) cur = null;
      }
      return out;
    };
    // One library call (plus a +90 degree pass for line styles when cross is on) over a set of even-odd rings.
    const libEmit = (out, style, rings, angle, mm, shift, meta, penId, cross, grp) => {
      // The group's own fill controls (dot size, wave amplitude ...), unprefixed as the pattern engine reads them.
      const own = (Vectura.ISO_VOXEL_FILL && grp) ? Vectura.ISO_VOXEL_FILL.recordFields(p, grp) : {};
      if (!rings.length) return;
      const passes = cross && LINE_LIKE.has(style) ? [[angle, meta], [angle + 90, { ...meta, cross: true }]] : [[angle, meta]];
      passes.forEach(([ang, mt]) => {
        const a = ang * DEG;
        const fill = {
          ...own,
          fillType: style,
          regions: rings,
          density: libDensity(style, mm),
          angle: ang,
          shiftX: shift ? -Math.sin(a) * mm * 0.5 : 0,
          shiftY: shift ? Math.cos(a) * mm * 0.5 : 0,
          penWidth: 0.3,
        };
        let res = [];
        try {
          res = patternGen(fill) || [];
        } catch (err) {
          res = [];
        }
        res.forEach((pts) => {
          if (!Array.isArray(pts) || pts.length < 2) return;
          clipPathToPage(pts).forEach((clipped) => cutHalo(clipped).forEach((piece) => {
            piece.meta = { algorithm: 'isoVoxel', ...mt, fillStyle: style };
            if (penId) piece.meta.penId = penId;
            out.push(piece);
          }));
        });
      });
    };
    // Shadow regions per target (ground, top, left, right): union of the recorded jobs, exact where polygon-clipping holds.
    const shadowBuckets = () => {
      const buckets = new Map();
      const add = (on, mp) => {
        if (!mp || !mp.length) return;
        if (!buckets.has(on)) buckets.set(on, []);
        buckets.get(on).push(mp);
      };
      const loose = new Map(); // on -> rings to hatch one by one when a boolean fails
      const addLoose = (on, rings) => {
        if (!loose.has(on)) loose.set(on, []);
        loose.get(on).push(...rings);
      };
      let silhouette = null;
      shadowJobs.forEach((job) => {
        const on = job.meta.on;
        try {
          if (on === 'ground') {
            if (!silhouette) {
              const all = [];
              visMap.forEach((e) => all.push(e));
              silhouette = ringsToMP(latticeRings(all));
            }
            const hullsMP = pcBounded('union', job.region.map(polyMP));
            add(on, silhouette.length ? pcBounded('difference', [hullsMP, silhouette]) : hullsMP);
          } else if (!job.pieces) {
            add(on, ringsToMP(latticeRings(job.ents)));
          } else {
            // Pieces are convex and a face region is one or two convex triangles: clip piece by piece (robust, cheap),
            // then union the clipped parts of this face only.
            const parts = [];
            job.pieces.forEach((piece) => job.region.forEach((tri) => {
              // Snap to 1e-4 mm so shared and near-shared edges coincide exactly (float slivers make the sweep line spin).
              const part = snapRing(convexIntersect(piece.pts, tri));
              if (part.length >= 3 && makePoly(part).sgn !== 0) parts.push(polyMP({ pts: part }));
            }));
            if (parts.length) add(on, pcBounded('union', parts));
          }
        } catch (err) {
          addLoose(on, on === 'ground' ? job.region.map((q) => q.pts) : job.pieces ? job.pieces.map((q) => q.pts) : latticeRings(job.ents));
        }
      });
      const result = [];
      const ons = new Set([...buckets.keys(), ...loose.keys()]);
      ons.forEach((on) => {
        let rings = null;
        let separate = loose.get(on) || [];
        const mps = buckets.get(on) || [];
        if (mps.length) {
          try {
            rings = mpToRings(pcBounded('union', mps));
          } catch (err) {
            separate = separate.concat(mpToRings(mps.reduce((acc, mp) => acc.concat(mp), [])));
          }
        }
        result.push({ on, rings: rings || [], separate });
      });
      return result;
    };
    const buildLib = (mult) => {
      const out = [];
      ['top', 'left', 'right'].forEach((cls) => {
        if (styleOf[cls] === 'hatch' || !classFill[cls]) return;
        const ents = [];
        faces.forEach((f) => { if (f.cls === cls) f.vis.forEach((e) => ents.push(e)); });
        if (!ents.length) return;
        const mm = libSpacingOf[cls] * mult * TONE_EVERY[classFill[cls]];
        libEmit(out, styleOf[cls], latticeRings(ents), angleOf[cls], mm, false, { kind: 'hatch', face: cls, shaded: formShadow[cls] }, penIds[cls], crossOf[cls], cls);
      });
      if (styleOf.shadow !== 'hatch' && shadowJobs.length) {
        shadowBuckets().forEach(({ on, rings, separate }) => {
          const meta = { kind: 'shadow', on };
          const mm = libSpacingOf.shadow * mult;
          libEmit(out, styleOf.shadow, rings, angleOf.shadow, mm, true, meta, penIds.shadow, crossOf.shadow, 'shadow');
          separate.forEach((ring) => libEmit(out, styleOf.shadow, [ring], angleOf.shadow, mm, true, meta, penIds.shadow, crossOf.shadow, 'shadow'));
        });
      }
      return out;
    };
    if (['top', 'left', 'right', 'shadow'].some((g) => styleOf[g] !== 'hatch')) {
      let lib = buildLib(1);
      const room = Math.max(200, MAX_PATHS - paths.length);
      if (lib.length > room) {
        const before = lib.length;
        const factor = Math.min(6, before / room);
        lib = buildLib(factor);
        const lead = ['top', 'left', 'right', 'shadow'].find((g) => styleOf[g] !== 'hatch') || 'top';
        notice = {
          control: perFaceSpacing ? `${lead}Spacing` : 'hatchSpacing',
          message: `Isometric Voxel Field fill styles would draw about ${before} paths; spacing was raised by ${factor.toFixed(1)}x. Raise ${perFaceSpacing ? SP_LABEL[lead] : 'Hatch Spacing'} or lower Grid Size.`,
        };
      }
      lib.forEach((q) => paths.push(q));
    }

    Object.defineProperty(paths, 'projection', { value: { S, ox, oy }, enumerable: false, configurable: true, writable: true });
    Object.defineProperty(paths, 'occupancy', { value: { occ, n, maxH, count: grid.count }, enumerable: false, configurable: true, writable: true });
    if (notice) Object.defineProperty(paths, 'notice', { value: notice, enumerable: false, configurable: true, writable: true });
    return paths;
  };

  // Load-time upgrade: older documents stored lightAzimuth as a WORLD azimuth (L = (cos, sin) on world x/y).
  // The light is now an on-screen compass bearing (0 = up, clockwise). Runs once, marked by lightDirectionSpace.
  const upgradeParams = (params) => {
    if (!params || typeof params !== 'object' || params.lightDirectionSpace === 'screen') return params;
    const az = (Number.isFinite(Number(params.lightAzimuth)) ? Number(params.lightAzimuth) : 135) * DEG;
    const a = Math.cos(az);
    const b = Math.sin(az);
    const sx = (a - b) * C30;
    const sy = (a + b) / 2;
    let bearing = Math.atan2(sx, -sy) / DEG;
    bearing = ((bearing % 360) + 360) % 360;
    bearing = Math.round(bearing * 10) / 10;
    if (bearing >= 360) bearing = 0;
    params.lightAzimuth = bearing;
    params.lightDirectionSpace = 'screen';
    return params;
  };

  window.Vectura.AlgorithmRegistry.isoVoxel = {
    generate,
    upgradeParams,
    noticeForParams,
    formula: (p = {}) =>
      `Isometric ${Math.round(num(p.gridSize, 14))} x ${Math.round(num(p.gridSize, 14))} block field, up to ${Math.round(num(p.maxHeight, 8))} high; faces hidden by painter order, ${p.hatchMode === 'shared' ? 'one shared screen hatch' : 'per-face hatch angles'}, ground cast shadow.`,
  };
})();
