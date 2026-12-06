/**
 * Isometric Voxel Field (isoVoxel): an occupancy grid drawn as isometric blocks (w3-gen-d).
 *
 * Standalone 2D generator with its own isometric projection. Occupancy comes from a rule (noise heightfield,
 * radial tower, nested rooms), then erosion holes and band shift. Face visibility uses painter order on the
 * convex voxel silhouettes: a face (or a hatch line on it) is cut by every nearer voxel (larger x+y+z) whose
 * hexagon covers it, so no hidden-line removal pass over the whole path set is needed.
 *
 * Hatching: per face class a pen and hatch angle, or one shared screen-space line set (one angle, one global
 * line lattice) where every face class draws the lines of its tone level. A cast shadow on the ground uses the
 * same family and is cut by the blocks. Faces in shadow (turned away from the light or blocked) get full tone.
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
    const maxH = Math.round(clamp(num(p.maxHeight, 8), 1, 24));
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
    const crossHatch = ['off', 'shaded', 'all'].includes(p.crossHatch) ? p.crossHatch : 'off';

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
    const noiseAt = (x, y) => {
      if (!rack) return valueNoise(x * 0.35, y * 0.35);
      let combined;
      const meta = { worldX: x * CELL_MM, worldY: y * CELL_MM };
      for (let i = 0; i < noiseLayers.length; i++) {
        const layer = noiseLayers[i];
        const v = rack.sampleScalar(x * CELL_MM, y * CELL_MM, layer, meta) * (layer.amplitude ?? 1);
        combined = combined === undefined ? v : NoiseRack.combineBlend({ combined, value: v, blend: layer.blend || 'add', maxAmplitude: maxAmp });
      }
      return clamp((combined ?? 0) / maxAmp, -1, 1);
    };

    // ---- occupancy ----------------------------------------------------------------------------------
    let n = Math.round(clamp(num(p.gridSize, 14), 4, 28));
    let notice = null;
    const build = (size) => {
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
    const occ = grid.occ;
    const isOcc = (x, y, z) => x >= 0 && y >= 0 && z >= 0 && x < n && y < n && z < maxH && occ[(z * n + y) * n + x] === 1;

    // ---- exposed faces and voxels ---------------------------------------------------------------------
    const voxels = []; // exposed voxels
    const faces = [];
    for (let z = 0; z < maxH; z++) {
      for (let y = 0; y < n; y++) {
        for (let x = 0; x < n; x++) {
          if (!isOcc(x, y, z)) continue;
          const top = !isOcc(x, y, z + 1);
          const right = !isOcc(x + 1, y, z);
          const left = !isOcc(x, y + 1, z);
          if (!top && !right && !left) continue;
          const vi = voxels.length;
          voxels.push({ x, y, z, sum: x + y + z, idx: vi });
          if (top) faces.push({ cls: 'top', vi, x, y, z });
          if (left) faces.push({ cls: 'left', vi, x, y, z });
          if (right) faces.push({ cls: 'right', vi, x, y, z });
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

    // Voxel silhouettes + spatial hash on screen.
    const cellPx = Math.max(2, S * 1.6);
    const hashMap = new Map();
    const hk = (gx, gy) => gx * 73856093 + gy * 19349663;
    voxels.forEach((v, i) => {
      v.hex = makePoly([[0, 0, 1], [1, 0, 1], [1, 0, 0], [1, 1, 0], [0, 1, 0], [0, 1, 1]].map(([a, b, c]) => proj(v.x + a, v.y + b, v.z + c)));
      const gx0 = Math.floor(v.hex.minX / cellPx);
      const gx1 = Math.floor(v.hex.maxX / cellPx);
      const gy0 = Math.floor(v.hex.minY / cellPx);
      const gy1 = Math.floor(v.hex.maxY / cellPx);
      for (let gx = gx0; gx <= gx1; gx++) {
        for (let gy = gy0; gy <= gy1; gy++) {
          const key = hk(gx, gy);
          let list = hashMap.get(key);
          if (!list) hashMap.set(key, (list = []));
          list.push(i);
        }
      }
    });
    const seen = new Int32Array(voxels.length).fill(-1);
    let stamp = 0;
    const gather = (minX, minY, maxX, maxY, accept) => {
      stamp++;
      const out = [];
      const gx0 = Math.floor(minX / cellPx);
      const gx1 = Math.floor(maxX / cellPx);
      const gy0 = Math.floor(minY / cellPx);
      const gy1 = Math.floor(maxY / cellPx);
      for (let gx = gx0; gx <= gx1; gx++) {
        for (let gy = gy0; gy <= gy1; gy++) {
          const list = hashMap.get(hk(gx, gy));
          if (!list) continue;
          for (let i = 0; i < list.length; i++) {
            const idx = list[i];
            if (seen[idx] === stamp) continue;
            seen[idx] = stamp;
            const v = voxels[idx];
            if (v.hex.maxX < minX || v.hex.minX > maxX || v.hex.maxY < minY || v.hex.minY > maxY) continue;
            if (accept(v)) out.push(v.hex);
          }
        }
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
    const NORMAL = { top: [0, 0, 1], left: [0, 1, 0], right: [1, 0, 0] };
    const blocked = (f) => {
      const nrm = NORMAL[f.cls];
      let px = f.x + 0.5 + nrm[0] * 0.5 + nrm[0] * 0.02;
      let py = f.y + 0.5 + nrm[1] * 0.5 + nrm[1] * 0.02;
      let pz = f.z + 0.5 + nrm[2] * 0.5 + nrm[2] * 0.02;
      const step = 0.3;
      for (let i = 0; i < 260; i++) {
        px += L[0] * step;
        py += L[1] * step;
        pz += L[2] * step;
        if (pz >= maxH || px < -1 || py < -1 || px > n + 1 || py > n + 1) return false;
        if (isOcc(Math.floor(px), Math.floor(py), Math.floor(pz))) return true;
      }
      return false;
    };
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
    faces.forEach((f) => {
      const nrm = NORMAL[f.cls];
      const facing = nrm[0] * L[0] + nrm[1] * L[1] + nrm[2] * L[2];
      f.shaded = shadeFaces && (facing <= 0.02 || blocked(f));
      f.fill = f.shaded ? 3 : classFill[f.cls];
    });

    // Path budget: raise spacing (never an empty result) and name the slider.
    const cellMm = S;
    const crossOf = (f) => f.fill > 0 && (crossHatch === 'all' || (crossHatch === 'shaded' && f.fill === 3));
    const estLines = (sp) => faces.reduce((s, f) => s + (f.fill ? ((cellMm * 1.2) / (sp * TONE_EVERY[f.fill])) * (crossOf(f) ? 2 : 1) : 0), 0) + faces.length * 0.9;
    let spacing = spacing0;
    const est0 = estLines(spacing);
    if (est0 > MAX_PATHS) {
      spacing = spacing0 * Math.min(6, est0 / MAX_PATHS);
      notice = { control: 'hatchSpacing', message: `Isometric Voxel Field would draw about ${Math.round(est0)} lines; Hatch Spacing was raised to ${spacing.toFixed(1)} mm. Raise Hatch Spacing or lower Grid Size.` };
    }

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

    const facePoly = (f) => {
      const x = f.x;
      const y = f.y;
      const z = f.z;
      if (f.cls === 'top') return [proj(x, y, z + 1), proj(x + 1, y, z + 1), proj(x + 1, y + 1, z + 1), proj(x, y + 1, z + 1)];
      if (f.cls === 'right') return [proj(x + 1, y, z), proj(x + 1, y + 1, z), proj(x + 1, y + 1, z + 1), proj(x + 1, y, z + 1)];
      return [proj(x, y + 1, z), proj(x + 1, y + 1, z), proj(x + 1, y + 1, z + 1), proj(x, y + 1, z + 1)];
    };
    const faceCorners3 = (f) => {
      const x = f.x;
      const y = f.y;
      const z = f.z;
      if (f.cls === 'top') return [[x, y, z + 1], [x + 1, y, z + 1], [x + 1, y + 1, z + 1], [x, y + 1, z + 1]];
      if (f.cls === 'right') return [[x + 1, y, z], [x + 1, y + 1, z], [x + 1, y + 1, z + 1], [x + 1, y, z + 1]];
      return [[x, y + 1, z], [x + 1, y + 1, z], [x + 1, y + 1, z + 1], [x, y + 1, z + 1]];
    };

    // Hatch the exposed faces on one global line lattice per angle.
    const edgeMap = new Map();
    faces.forEach((f) => {
      const poly = makePoly(facePoly(f));
      const own = voxels[f.vi];
      const occluders = gather(poly.minX, poly.minY, poly.maxX, poly.maxY, (v) => v.sum > own.sum);
      const hatchAt = (angDeg, extraMeta) => {
        const ang = angDeg * DEG;
        const dx = Math.cos(ang);
        const dy = Math.sin(ang);
        const nx = -dy;
        const ny = dx;
        const every = TONE_EVERY[f.fill];
        let kMin = Infinity;
        let kMax = -Infinity;
        poly.pts.forEach((q) => {
          const k = (q.x * nx + q.y * ny) / spacing;
          kMin = Math.min(kMin, k);
          kMax = Math.max(kMax, k);
        });
        for (let k = Math.ceil(kMin); k <= Math.floor(kMax); k++) {
          if (((k % every) + every) % every !== 0) continue;
          const lx = nx * k * spacing;
          const ly = ny * k * spacing;
          let range = clipS(lx, ly, dx, dy, poly, -BIG, BIG, 0);
          if (range) range = clipS(lx, ly, dx, dy, rectPoly, range[0], range[1], 0);
          if (!range) continue;
          let pieces = [range];
          for (let o = 0; o < occluders.length && pieces.length; o++) {
            const cut = clipS(lx, ly, dx, dy, occluders[o], -BIG, BIG, 0.02);
            if (cut) pieces = subtractInterval(pieces, cut[0], cut[1]);
          }
          pieces.forEach(([a, b]) => emit(lx, ly, dx, dy, a, b, { kind: 'hatch', face: f.cls, shaded: f.shaded, ...extraMeta }, penIds[f.cls]));
        }
      };
      if (f.fill) {
        const clsIdx = f.cls === 'top' ? 0 : f.cls === 'left' ? 1 : 2;
        const jit = hatchJitter > 0 ? hatchJitter * (hash3(f.x, f.y, f.z * 3 + clsIdx, seed + 31) * 2 - 1) : 0;
        hatchAt(angleOf[f.cls] + jit, null);
        if (crossOf(f)) hatchAt(angleOf[f.cls] + jit + 90, { cross: true });
      }
      // Edges (outline): collect once, drop edges flush between two same-class faces.
      if (p.outline !== false) {
        const c3 = faceCorners3(f);
        for (let i = 0; i < 4; i++) {
          const a = c3[i];
          const b = c3[(i + 1) % 4];
          const ka = a.join(',');
          const kb = b.join(',');
          const key = ka < kb ? `${ka}|${kb}` : `${kb}|${ka}`;
          const entry = edgeMap.get(key);
          if (entry) {
            entry.count++;
            entry.flush = entry.flush || entry.cls === f.cls;
            entry.minSum = Math.min(entry.minSum, own.sum);
            entry.owners.push(f.vi);
          } else {
            edgeMap.set(key, { a, b, cls: f.cls, count: 1, flush: false, minSum: own.sum, owners: [f.vi] });
          }
        }
      }
    });
    if (p.outline !== false) {
      edgeMap.forEach((e) => {
        if (e.flush) return;
        const A = proj(e.a[0], e.a[1], e.a[2]);
        const B = proj(e.b[0], e.b[1], e.b[2]);
        const len = Math.hypot(B.x - A.x, B.y - A.y);
        if (len < 1e-6) return;
        const dx = (B.x - A.x) / len;
        const dy = (B.y - A.y) / len;
        const ownerSet = new Set(e.owners);
        const occluders = gather(Math.min(A.x, B.x), Math.min(A.y, B.y), Math.max(A.x, B.x), Math.max(A.y, B.y), (v) => v.sum > e.minSum && !ownerSet.has(v.idx));
        let range = clipS(A.x, A.y, dx, dy, rectPoly, 0, len, 0);
        if (!range) return;
        let pieces = [range];
        for (let o = 0; o < occluders.length && pieces.length; o++) {
          const cut = clipS(A.x, A.y, dx, dy, occluders[o], 0, len, 0.02);
          if (cut) pieces = subtractInterval(pieces, cut[0], cut[1]);
        }
        pieces.forEach(([a, b]) => emit(A.x, A.y, dx, dy, a, b, { kind: 'outline' }, penIds.outline));
      });
    }

    // ---- ground cast shadow ---------------------------------------------------------------------------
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
            hulls.push(makePoly(hull(pts)));
          }
        }
      }
      const spAng = angleOf.shadow * DEG;
      const dx = Math.cos(spAng);
      const dy = Math.sin(spAng);
      const nx = -dy;
      const ny = dx;
      const lines = new Map();
      hulls.forEach((poly) => {
        if (poly.pts.length < 3) return;
        let kMin = Infinity;
        let kMax = -Infinity;
        poly.pts.forEach((q) => {
          const k = (q.x * nx + q.y * ny) / spacing;
          kMin = Math.min(kMin, k);
          kMax = Math.max(kMax, k);
        });
        for (let k = Math.ceil(kMin); k <= Math.floor(kMax); k++) {
          const lx = nx * k * spacing;
          const ly = ny * k * spacing;
          let range = clipS(lx, ly, dx, dy, poly, -BIG, BIG, 0);
          if (range) range = clipS(lx, ly, dx, dy, rectPoly, range[0], range[1], 0);
          if (!range) continue;
          let list = lines.get(k);
          if (!list) lines.set(k, (list = []));
          list.push(range);
        }
      });
      lines.forEach((list, k) => {
        list.sort((a, b) => a[0] - b[0]);
        const merged = [];
        list.forEach((r) => {
          const last = merged[merged.length - 1];
          if (last && r[0] <= last[1] + 1e-6) last[1] = Math.max(last[1], r[1]);
          else merged.push([r[0], r[1]]);
        });
        const lx = nx * k * spacing;
        const ly = ny * k * spacing;
        merged.forEach(([a, b]) => {
          const ax = lx + dx * a;
          const ay = ly + dy * a;
          const bx = lx + dx * b;
          const by = ly + dy * b;
          // Candidates along the segment (ground is behind every block that covers it on screen).
          const total = Math.hypot(bx - ax, by - ay);
          const steps = Math.max(1, Math.ceil(total / (cellPx * 0.5)));
          const cand = new Set();
          for (let i = 0; i <= steps; i++) {
            const t = i / steps;
            const cx = ax + (bx - ax) * t;
            const cy = ay + (by - ay) * t;
            gather(cx - cellPx * 0.3, cy - cellPx * 0.3, cx + cellPx * 0.3, cy + cellPx * 0.3, () => true).forEach((h) => cand.add(h));
          }
          let pieces = [[a, b]];
          cand.forEach((hex) => {
            if (!pieces.length) return;
            const cut = clipS(lx, ly, dx, dy, hex, a, b, 0.02);
            if (cut) pieces = subtractInterval(pieces, cut[0], cut[1]);
          });
          pieces.forEach(([s0, s1]) => emit(lx, ly, dx, dy, s0, s1, { kind: 'shadow' }, penIds.shadow));
        });
      });
    }

    Object.defineProperty(paths, 'occupancy', { value: { occ, n, maxH, count: grid.count }, enumerable: false, configurable: true, writable: true });
    if (notice) Object.defineProperty(paths, 'notice', { value: notice, enumerable: false, configurable: true, writable: true });
    return paths;
  };

  window.Vectura.AlgorithmRegistry.isoVoxel = {
    generate,
    noticeForParams,
    formula: (p = {}) =>
      `Isometric ${Math.round(num(p.gridSize, 14))} x ${Math.round(num(p.gridSize, 14))} block field, up to ${Math.round(num(p.maxHeight, 8))} high; faces hidden by painter order, ${p.hatchMode === 'shared' ? 'one shared screen hatch' : 'per-face hatch angles'}, ground cast shadow.`,
  };
})();
