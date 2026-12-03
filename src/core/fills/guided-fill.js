/**
 * GuidedFill — hatch fill whose lines follow a direction field.
 *
 *   Vectura.GuidedFill.generate(regions, {
 *     spacingMm, angleDeg, style: 'engraving' | 'crosshatch' | 'woodgrain',
 *     guides: [[{x,y}...]], guideReachMm, guideStrength,
 *     densityAt: (x, y) => 0..1 | null, densityTighten, waviness, seed, penWidthMm,
 *     maxLines, maxPoints,
 *   }) -> paths  (array of {x,y} polylines; carries non-enumerable `.notes` and `.stats`)
 *
 * Direction field: the base angle blended toward the tangent of the nearest guide curve. The blend weight is
 * `guideStrength * smoothstep(1 - distance / guideReachMm)`, so lines follow a guide next to it and relax to the
 * base angle at the edge of its reach. Directions are axial (a line has no heading), so the blend runs on
 * doubled-angle vectors and never wraps. Woodgrain adds a slow, grain-elongated wobble to the angle and to the
 * line spacing.
 *
 * Streamlines (Jobard-Lefer): seeds sit one local spacing beside existing lines; a line is traced with RK2 in both
 * directions and stops when it gets closer than `STOP_FACTOR x local spacing` to another line, leaves the shape, or
 * reaches the length cap. Local spacing tightens where the painted density map is high:
 * `sp = max(minGap, spacing * (1 - tighten * density))`. Curved crosshatch runs a second, independent pass on the
 * same field rotated by +90 degrees (the doubled-angle vector flips sign).
 *
 * Budgets: line and point caps. When the estimate exceeds the point budget the spacing is raised to fit and a note
 * names the Density control; a cap hit while tracing stops with the same kind of note. Never a silent result.
 * Regions are polygons tested even-odd (outer loops plus holes). Pure and deterministic. Lengths are mm.
 */
(function registerGuidedFill(root) {
  'use strict';

  const Vectura = (root.Vectura = root.Vectura || {});

  const STYLES = ['engraving', 'crosshatch', 'woodgrain'];
  const STOP_FACTOR = 0.62; // a line stops when closer than this x local spacing to another line
  const SEED_FACTOR = 0.98; // seeds sit at about this x local spacing from their parent line
  const GUIDE_CELL_CAP = 64; // max guide samples kept per lookup cell
  const fieldCache = { key: null, fa: null, fb: null }; // one-entry cache of the direction field raster
  const DEFAULTS = {
    spacingMm: 2,
    angleDeg: 45,
    style: 'engraving',
    guideReachMm: 30,
    guideStrength: 1,
    densityTighten: 0.6,
    waviness: 0.5,
    crossSpacingFactor: 1,
    penWidthMm: 0.3,
    seed: 1,
    maxLines: 6000,
    maxPoints: 400000,
  };

  const num = (v, d) => (v !== null && v !== '' && v !== undefined && Number.isFinite(Number(v)) ? Number(v) : d);
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

  const addNote = (paths, control, message) => {
    if (!paths.notes) Object.defineProperty(paths, 'notes', { value: [], enumerable: false, writable: true });
    paths.notes.push({ control, message });
  };

  // Deterministic value noise.
  const hash2 = (ix, iy, seed) => {
    let h = (Math.imul(ix, 374761393) + Math.imul(iy, 668265263) + Math.imul(seed | 0, 1442695041)) | 0;
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    h ^= h >>> 16;
    return (h >>> 0) / 4294967296;
  };
  const valueNoise = (x, y, seed) => {
    const x0 = Math.floor(x); const y0 = Math.floor(y);
    const fx = x - x0; const fy = y - y0;
    const sx = fx * fx * (3 - 2 * fx); const sy = fy * fy * (3 - 2 * fy);
    const a = hash2(x0, y0, seed); const b = hash2(x0 + 1, y0, seed);
    const c = hash2(x0, y0 + 1, seed); const d = hash2(x0 + 1, y0 + 1, seed);
    return (a + (b - a) * sx) + ((c + (d - c) * sx) - (a + (b - a) * sx)) * sy;
  };

  const normalizeRegions = (regions) => (regions || [])
    .map((r) => (Array.isArray(r) ? r.filter((p) => p && Number.isFinite(p.x) && Number.isFinite(p.y)) : []))
    .filter((r) => r.length >= 3);

  const generate = (regionsIn, options = {}) => {
    const o = { ...DEFAULTS, ...(options || {}) };
    const out = [];
    Object.defineProperty(out, 'stats', { value: { lines: 0, points: 0, spacingMm: 0, passes: 0 }, enumerable: false, writable: true });
    const regions = normalizeRegions(regionsIn);
    if (!regions.length) return out;

    const penW = Math.max(0.01, num(o.penWidthMm, DEFAULTS.penWidthMm));
    const minSp = Math.max(1.2 * penW, 0.15);
    let baseSp = Math.max(minSp, num(o.spacingMm, DEFAULTS.spacingMm));
    const style = STYLES.includes(o.style) ? o.style : 'engraving';
    const baseAng = (num(o.angleDeg, DEFAULTS.angleDeg) * Math.PI) / 180;
    const tighten = clamp(num(o.densityTighten, DEFAULTS.densityTighten), 0, 0.9);
    const waviness = clamp(num(o.waviness, DEFAULTS.waviness), 0, 1);
    const seed = Math.floor(num(o.seed, 1));
    const maxLines = Math.max(1, Math.floor(num(o.maxLines, DEFAULTS.maxLines)));
    const maxPoints = Math.max(100, Math.floor(num(o.maxPoints, DEFAULTS.maxPoints)));
    const densityAt = typeof o.densityAt === 'function' ? o.densityAt : null;
    const reach = Math.max(0.5, num(o.guideReachMm, DEFAULTS.guideReachMm));
    const gStrength = clamp(num(o.guideStrength, DEFAULTS.guideStrength), 0, 1);

    // ---- edges, bounds, exact even-odd test ----
    const edges = [];
    let minX = Infinity; let minY = Infinity; let maxX = -Infinity; let maxY = -Infinity;
    regions.forEach((poly) => {
      for (let i = 0; i < poly.length; i++) {
        const a = poly[i]; const b = poly[(i + 1) % poly.length];
        minX = Math.min(minX, a.x); maxX = Math.max(maxX, a.x); minY = Math.min(minY, a.y); maxY = Math.max(maxY, a.y);
        if (a.y !== b.y) edges.push(a.y < b.y ? [a.x, a.y, b.x, b.y] : [b.x, b.y, a.x, a.y]);
      }
    });
    const W = maxX - minX; const H = maxY - minY;
    if (!(W > 0) || !(H > 0)) return out;
    const exact = (x, y) => {
      let inside = false;
      for (let i = 0; i < edges.length; i++) {
        const e = edges[i];
        if (y >= e[1] !== y >= e[3]) {
          if (x < e[0] + ((y - e[1]) / (e[3] - e[1])) * (e[2] - e[0])) inside = !inside;
        }
      }
      return inside;
    };

    // ---- inside mask (scanline even-odd) ----
    const mc = Math.max(0.12, Math.sqrt((W * H) / 700000));
    const mCols = Math.ceil(W / mc) + 2; const mRows = Math.ceil(H / mc) + 2;
    const mask = new Uint8Array(mCols * mRows);
    let insideCells = 0;
    for (let j = 0; j < mRows; j++) {
      const y = minY + (j + 0.5) * mc - mc;
      const xs = [];
      for (let i = 0; i < edges.length; i++) {
        const e = edges[i];
        if (y >= e[1] && y < e[3]) xs.push(e[0] + ((y - e[1]) / (e[3] - e[1])) * (e[2] - e[0]));
      }
      xs.sort((a, b) => a - b);
      for (let k = 0; k + 1 < xs.length; k += 2) {
        const i0 = Math.max(0, Math.ceil((xs[k] - minX + mc) / mc - 0.5));
        const i1 = Math.min(mCols - 1, Math.floor((xs[k + 1] - minX + mc) / mc - 0.5));
        for (let i = i0; i <= i1; i++) { mask[j * mCols + i] = 1; insideCells += 1; }
      }
    }
    if (!insideCells) return out;
    const inMask = (x, y) => {
      const i = Math.floor((x - minX + mc) / mc); const j = Math.floor((y - minY + mc) / mc);
      return i >= 0 && j >= 0 && i < mCols && j < mRows && mask[j * mCols + i] === 1;
    };
    const area = insideCells * mc * mc;

    // ---- guide samples (nearest-tangent lookup) ----
    // Only guide geometry that can influence the shape matters: segments are culled to the region box grown by
    // the reach, and each lookup cell keeps at most GUIDE_CELL_CAP samples, so a lookup costs at most
    // 25 x GUIDE_CELL_CAP checks however dense or long the guide layer is.
    const guideLines = (Array.isArray(o.guides) ? o.guides : []).filter((g) => Array.isArray(g) && g.length >= 2);
    const bx0 = minX - reach; const bx1 = maxX + reach; const by0 = minY - reach; const by1 = maxY + reach;
    const segNear = (a, b) => !(Math.max(a.x, b.x) < bx0 || Math.min(a.x, b.x) > bx1 || Math.max(a.y, b.y) < by0 || Math.min(a.y, b.y) > by1);
    let gpts = [];
    let guideSig = 'none';
    if (guideLines.length && gStrength > 0) {
      let totalLen = 0;
      guideLines.forEach((g) => { for (let i = 1; i < g.length; i++) if (segNear(g[i - 1], g[i])) totalLen += Math.hypot(g[i].x - g[i - 1].x, g[i].y - g[i - 1].y); });
      const gStep = Math.max(0.2, Math.min(baseSp * 0.5, reach / 6), totalLen / 40000);
      guideLines.forEach((g) => {
        for (let i = 1; i < g.length; i++) {
          const a = g[i - 1]; const b = g[i];
          if (!segNear(a, b)) continue;
          const len = Math.hypot(b.x - a.x, b.y - a.y);
          if (len < 1e-9) continue;
          const tx = (b.x - a.x) / len; const ty = (b.y - a.y) / len;
          const n = Math.max(1, Math.ceil(len / gStep));
          for (let s = 0; s <= n; s++) gpts.push([a.x + (b.x - a.x) * (s / n), a.y + (b.y - a.y) * (s / n), tx, ty]);
        }
      });
      let h = 2166136261;
      for (let i = 0; i < gpts.length; i++) {
        h = Math.imul(h ^ Math.round(gpts[i][0] * 100), 16777619);
        h = Math.imul(h ^ Math.round(gpts[i][1] * 100), 16777619);
      }
      guideSig = `${gpts.length}:${h >>> 0}`;
    }
    const gCell = Math.max(0.5, reach / 2);
    const gKey = (cx, cy) => cx * 1048576 + cy;
    const gGrid = new Map();
    gpts.forEach((p, idx) => {
      const k = gKey(Math.floor(p[0] / gCell), Math.floor(p[1] / gCell));
      const arr = gGrid.get(k);
      if (arr) arr.push(idx); else gGrid.set(k, [idx]);
    });
    gGrid.forEach((arr, k) => {
      if (arr.length <= GUIDE_CELL_CAP) return;
      const stride = arr.length / GUIDE_CELL_CAP;
      const kept = [];
      for (let i = 0; i < GUIDE_CELL_CAP; i++) kept.push(arr[Math.floor(i * stride)]);
      gGrid.set(k, kept);
    });
    const nearestGuide = (x, y) => {
      if (!gpts.length) return null;
      const cx = Math.floor(x / gCell); const cy = Math.floor(y / gCell);
      let best = null; let bd = reach * reach;
      for (let dx = -2; dx <= 2; dx++) {
        for (let dy = -2; dy <= 2; dy++) {
          const arr = gGrid.get(gKey(cx + dx, cy + dy));
          if (!arr) continue;
          for (let n = 0; n < arr.length; n++) {
            const p = gpts[arr[n]];
            const d2 = (p[0] - x) * (p[0] - x) + (p[1] - y) * (p[1] - y);
            if (d2 < bd) { bd = d2; best = p; }
          }
        }
      }
      return best ? { tx: best[2], ty: best[3], d: Math.sqrt(bd) } : null;
    };

    // ---- direction field raster (doubled-angle vectors) ----
    const fcell = Math.max(baseSp * 0.5, Math.sqrt((W * H) / 90000), 0.25);
    const fCols = Math.ceil(W / fcell) + 2; const fRows = Math.ceil(H / fcell) + 2;
    const grainLen = Math.max(baseSp * 14, 25); const grainWid = Math.max(baseSp * 5, 9);
    const cb = Math.cos(baseAng); const sb = Math.sin(baseAng);
    const woodAngle = (x, y) => {
      const u = x * cb + y * sb; const v = -x * sb + y * cb;
      return waviness * 0.9 * (valueNoise(u / grainLen, v / grainWid, seed) - 0.5) * 2;
    };
    const woodSpacing = (x, y) => {
      const u = x * cb + y * sb; const v = -x * sb + y * cb;
      return 1 + waviness * 0.8 * (valueNoise(u / (grainLen * 1.7) + 31.5, v / (grainWid * 0.6) + 7.1, seed + 11) - 0.5);
    };
    // The raster depends only on the box, angle, style, grain, guides and reach, so a rebuild that changes
    // none of those (a pen or padding tweak, another host edit) reuses it.
    const fieldKey = [minX, minY, fcell, fCols, fRows, baseAng, style, waviness, seed, baseSp, reach, gStrength, guideSig].join('|');
    let fa; let fb;
    if (fieldCache.key === fieldKey) {
      fa = fieldCache.fa; fb = fieldCache.fb;
    } else {
      fa = new Float32Array(fCols * fRows); fb = new Float32Array(fCols * fRows);
      for (let j = 0; j < fRows; j++) {
        for (let i = 0; i < fCols; i++) {
          const x = minX + (i - 1) * fcell; const y = minY + (j - 1) * fcell;
          let theta = baseAng + (style === 'woodgrain' ? woodAngle(x, y) : 0);
          let va = Math.cos(2 * theta); let vb = Math.sin(2 * theta);
          const g = nearestGuide(x, y);
          if (g) {
            const t = clamp(1 - g.d / reach, 0, 1);
            const w = gStrength * t * t * (3 - 2 * t);
            const ga = (g.tx * g.tx - g.ty * g.ty); const gb = 2 * g.tx * g.ty; // cos/sin of doubled tangent angle
            va = va * (1 - w) + ga * w; vb = vb * (1 - w) + gb * w;
            if (Math.hypot(va, vb) < 1e-3) { va = ga; vb = gb; }
          }
          fa[j * fCols + i] = va; fb[j * fCols + i] = vb;
        }
      }
      fieldCache.key = fieldKey; fieldCache.fa = fa; fieldCache.fb = fb;
    }
    const dirAt = (x, y, flip) => {
      const gx = clamp((x - minX) / fcell + 1, 0, fCols - 1.001); const gy = clamp((y - minY) / fcell + 1, 0, fRows - 1.001);
      const i = Math.floor(gx); const j = Math.floor(gy); const tx = gx - i; const ty = gy - j;
      const k = j * fCols + i;
      const a = (fa[k] * (1 - tx) + fa[k + 1] * tx) * (1 - ty) + (fa[k + fCols] * (1 - tx) + fa[k + fCols + 1] * tx) * ty;
      const b = (fb[k] * (1 - tx) + fb[k + 1] * tx) * (1 - ty) + (fb[k + fCols] * (1 - tx) + fb[k + fCols + 1] * tx) * ty;
      const ang = Math.atan2(flip ? -b : b, flip ? -a : a) / 2;
      return [Math.cos(ang), Math.sin(ang)];
    };

    // ---- local spacing ----
    const localSp = (x, y, base) => {
      let sp = base;
      if (densityAt && tighten > 0) {
        const d = clamp(num(densityAt(x, y), 0), 0, 1);
        sp *= 1 - tighten * d;
      }
      if (style === 'woodgrain') sp *= woodSpacing(x, y);
      return Math.max(minSp, sp);
    };
    // Smallest spacing anywhere (for step size and hash cell), found by sampling the field raster coarsely.
    const spacingBounds = (base) => {
      let lo = Infinity; let hi = 0;
      const stepX = Math.max(1, Math.floor(mCols / 24)); const stepY = Math.max(1, Math.floor(mRows / 24));
      for (let j = 0; j < mRows; j += stepY) {
        for (let i = 0; i < mCols; i += stepX) {
          if (mask[j * mCols + i] !== 1) continue;
          const s = localSp(minX + i * mc - mc, minY + j * mc - mc, base);
          if (s < lo) lo = s; if (s > hi) hi = s;
        }
      }
      if (!Number.isFinite(lo)) { lo = base; hi = base; }
      return { lo: Math.min(lo, minSp * 2 > base ? lo : lo), hi };
    };

    const passes = style === 'crosshatch' ? 2 : 1;
    // ---- budget estimate: raise spacing when the result would be too detailed ----
    const estimatePoints = (base) => {
      const { lo } = spacingBounds(base);
      const step = Math.max(0.08, 0.3 * lo);
      // average spacing across the shape ~ mean of the bounds; length ~ area / spacing
      const sb2 = spacingBounds(base);
      const avg = (sb2.lo + sb2.hi) / 2;
      return passes * (area / avg) / step;
    };
    const requested = baseSp;
    let est = estimatePoints(baseSp);
    let guard = 0;
    while (est > maxPoints && guard < 12) {
      baseSp *= Math.max(1.05, Math.sqrt(est / maxPoints) * 1.02);
      est = estimatePoints(baseSp);
      guard += 1;
    }
    if (baseSp > requested * 1.0001) {
      addNote(out, 'Density', `Too detailed for the point budget: spacing was raised from ${requested.toFixed(2)} to ${baseSp.toFixed(2)} mm. Lower Density, or fill a smaller area, to see every line.`);
    }
    out.stats.spacingMm = baseSp;

    // ---- streamline tracing ----
    let totalPoints = 0; let totalLines = 0; let capped = false; // totalLines only numbers line ids

    const runPass = (passIndex) => {
      const flip = passIndex === 1;
      const base = baseSp * (passIndex === 1 ? Math.max(0.5, num(o.crossSpacingFactor, 1)) : 1);
      const { lo, hi } = spacingBounds(base);
      const step = Math.max(0.08, 0.3 * lo);
      const cell = Math.max(hi * STOP_FACTOR, 0.2);
      const K = Math.ceil((2.2 * hi) / step) + 3; // own-line points this close along the line are not "other lines"
      const maxSteps = Math.ceil(((W + H) * 4) / step);
      const hashMap = new Map();
      const hk = (cx, cy) => cx * 73856093 ^ cy * 19349663;
      const addPt = (x, y, id, seq) => {
        const k = hk(Math.floor(x / cell), Math.floor(y / cell));
        const arr = hashMap.get(k);
        const rec = [x, y, id, seq];
        if (arr) arr.push(rec); else hashMap.set(k, [rec]);
        pending.push([k, rec]);
      };
      // Points of the line being traced must block itself while it is traced, but a rejected (too short) line
      // must not keep blocking its neighbours, so they are withdrawn on rejection.
      const pending = [];
      const withdrawPending = () => {
        for (let n = 0; n < pending.length; n++) {
          const arr = hashMap.get(pending[n][0]);
          if (!arr) continue;
          const at = arr.indexOf(pending[n][1]);
          if (at >= 0) arr.splice(at, 1);
        }
        pending.length = 0;
      };
      const tooClose = (x, y, dist, id, seq) => {
        const cx = Math.floor(x / cell); const cy = Math.floor(y / cell);
        const r = Math.ceil(dist / cell);
        const d2 = dist * dist;
        for (let dx = -r; dx <= r; dx++) {
          for (let dy = -r; dy <= r; dy++) {
            const arr = hashMap.get(hk(cx + dx, cy + dy));
            if (!arr) continue;
            for (let n = 0; n < arr.length; n++) {
              const q = arr[n];
              if (q[2] === id && Math.abs(q[3] - seq) <= K) continue;
              if ((q[0] - x) * (q[0] - x) + (q[1] - y) * (q[1] - y) < d2) return true;
            }
          }
        }
        return false;
      };

      const queue = [];
      let qHead = 0;

      const traceDir = (sx, sy, sign, id) => {
        const pts = [];
        let x = sx; let y = sy;
        let [dx, dy] = dirAt(x, y, flip); dx *= sign; dy *= sign;
        let reason = 'length';
        for (let n = 1; n <= maxSteps; n++) {
          // RK2 midpoint, keeping heading continuous (axial field).
          let [ax, ay] = dirAt(x, y, flip);
          if (ax * dx + ay * dy < 0) { ax = -ax; ay = -ay; }
          let [mx, my] = dirAt(x + ax * step * 0.5, y + ay * step * 0.5, flip);
          if (mx * ax + my * ay < 0) { mx = -mx; my = -my; }
          const nx = x + mx * step; const ny = y + my * step;
          if (!inMask(nx, ny)) { reason = 'outside'; dx = mx; dy = my; break; }
          const lim = Math.max(minSp * STOP_FACTOR, localSp(nx, ny, base) * STOP_FACTOR);
          if (tooClose(nx, ny, lim, id, sign * n)) { reason = 'close'; break; }
          if (totalPoints + pts.length >= maxPoints) { reason = 'budget'; capped = true; break; }
          pts.push({ x: nx, y: ny });
          addPt(nx, ny, id, sign * n);
          x = nx; y = ny; dx = mx; dy = my;
        }
        return { pts, reason, dx, dy };
      };

      // Extend a stopped end to the exact boundary (bisection on the exact even-odd test).
      const toBoundary = (last, dx, dy) => {
        const far = { x: last.x + dx * step * 1.5, y: last.y + dy * step * 1.5 };
        if (exact(far.x, far.y)) return null;
        let lo2 = { x: last.x, y: last.y }; let hi2 = far;
        if (!exact(lo2.x, lo2.y)) return null;
        for (let it = 0; it < 12; it++) {
          const mid = { x: (lo2.x + hi2.x) / 2, y: (lo2.y + hi2.y) / 2 };
          if (exact(mid.x, mid.y)) lo2 = mid; else hi2 = mid;
        }
        return lo2;
      };

      const tryLine = (sx, sy) => {
        if (out.length >= maxLines) { capped = true; return false; }
        const id = ++totalLines;
        pending.length = 0;
        addPt(sx, sy, id, 0);
        const fwd = traceDir(sx, sy, 1, id);
        const bwd = traceDir(sx, sy, -1, id);
        const line = [];
        for (let i = bwd.pts.length - 1; i >= 0; i--) line.push(bwd.pts[i]);
        line.push({ x: sx, y: sy });
        for (let i = 0; i < fwd.pts.length; i++) line.push(fwd.pts[i]);
        if (fwd.reason === 'outside') {
          const e = toBoundary(line[line.length - 1], fwd.dx, fwd.dy);
          if (e) line.push(e);
        }
        if (bwd.reason === 'outside') {
          const e = toBoundary(line[0], -bwd.dx, -bwd.dy);
          if (e) line.unshift(e);
        }
        let length = 0;
        for (let i = 1; i < line.length; i++) length += Math.hypot(line[i].x - line[i - 1].x, line[i].y - line[i - 1].y);
        if (line.length < 3 || length < Math.max(0.6 * base, 4 * step)) { withdrawPending(); return true; }
        pending.length = 0;
        line.meta = { algorithm: 'guided-fill', pass: passIndex };
        out.push(line);
        totalPoints += line.length;
        // seeds beside the new line
        const every = Math.max(1, Math.round(base / step));
        for (let i = 0; i < line.length; i += every) {
          const p = line[i]; const q = line[Math.min(line.length - 1, i + 1)]; const r = line[Math.max(0, i - 1)];
          let tx = q.x - r.x; let ty = q.y - r.y;
          const tl = Math.hypot(tx, ty); if (tl < 1e-9) continue;
          tx /= tl; ty /= tl;
          const sp = localSp(p.x, p.y, base) * SEED_FACTOR;
          queue.push([p.x - ty * sp, p.y + tx * sp, sp]);
          queue.push([p.x + ty * sp, p.y - tx * sp, sp]);
        }
        return true;
      };

      const drain = () => {
        while (qHead < queue.length && !capped) {
          const [x, y, sp] = queue[qHead++];
          if (!inMask(x, y)) continue;
          if (tooClose(x, y, Math.max(minSp * STOP_FACTOR, sp * 0.9), -1, 0)) continue;
          if (!tryLine(x, y)) return;
        }
        queue.length = 0; qHead = 0;
      };

      // Initial seeds: a lattice sweep covers disjoint shells and any corner the queue could not reach.
      const pitch = Math.max(base, Math.sqrt((W * H) / 30000));
      for (let y = minY + pitch * 0.5; y < maxY && !capped; y += pitch) {
        for (let x = minX + pitch * 0.5; x < maxX && !capped; x += pitch) {
          if (!inMask(x, y)) continue;
          if (tooClose(x, y, Math.max(minSp, localSp(x, y, base) * 0.9), -1, 0)) continue;
          if (!tryLine(x, y)) break;
          drain();
        }
      }
      out.stats.passes += 1;
    };

    for (let p = 0; p < passes && !capped; p++) runPass(p);

    out.stats.lines = out.length;
    out.stats.points = totalPoints;
    if (capped) {
      addNote(out, 'Density', `Guided fill stopped at ${out.length} lines (${totalPoints} points) to protect the app. Lower Density, or fill a smaller area, to finish the whole shape.`);
    }
    return out;
  };

  Vectura.GuidedFill = { generate, STYLES, DEFAULTS, STOP_FACTOR };
  if (typeof module !== 'undefined' && module.exports) module.exports = Vectura.GuidedFill;
}(typeof window !== 'undefined' ? window : globalThis));
