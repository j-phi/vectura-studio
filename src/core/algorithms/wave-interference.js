/**
 * waveInterference algorithm — "Wave Interference".
 *
 * 2-12 circular wave sources (position, wavelength, phase, amplitude each) are summed (or
 * multiplied) into one scalar field, and evenly spaced iso-contours of that field are drawn.
 * Contours come from marching squares on a regular grid; segments are linked by shared grid
 * edge (exact joins, no float-key matching), then smoothed with Chaikin corner cutting so the
 * curves are smooth (the engine's Curves fit turns them into beziers).
 *
 * A point budget bounds the work; when it trips the result is trimmed (never silently empty)
 * and `getNotice()` names the control to change (the panel shows it as a hint).
 */
(() => {
  const Vectura = (window.Vectura = window.Vectura || {});
  window.Vectura.AlgorithmRegistry = window.Vectura.AlgorithmRegistry || {};

  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  const finite = (v, d) => (Number.isFinite(Number(v)) ? Number(v) : d);
  const TAU = Math.PI * 2;
  const MAX_SOURCES = 12;
  const MAX_POINTS = 150000; // emitted points across all contours (after smoothing)
  const MAX_CELLS = 45000;

  const fmt = (n) => n.toLocaleString('en-US');

  // ---- w4-creative (batch d) ---------------------------------------------------------------------
  // Wave shapes, 2*pi periodic, peak 1 at x = 0. 'sine' is exactly Math.cos (the old field).
  const wrap = (x) => ((x % TAU) + TAU) % TAU;
  const WAVEFORMS = {
    sine: Math.cos,
    triangle: (x) => (2 / Math.PI) * Math.abs(wrap(x) - Math.PI) - 1,
    square: (x) => Math.tanh(4 * Math.cos(x)),
    saw: (x) => 1 - wrap(x) / Math.PI,
  };
  const ARRANGEMENTS = ['manual', 'ring', 'line', 'grid', 'random'];

  // Place the sources in page millimetres: manual (per-source X/Y) or an arrangement, then rotate
  // about the drawable centre and add seeded jitter. With the defaults this is the old placement.
  const placeSources = (p, raw, m, dW, dH) => {
    const ccx = m + dW / 2;
    const ccy = m + dH / 2;
    const n = raw.length;
    const minDim = Math.min(dW, dH);
    const arrangement = ARRANGEMENTS.includes(p.arrangement) ? p.arrangement : 'manual';
    const R = (clamp(finite(p.arrangeRadius, 60), 0, 150) / 100) * (minDim / 2);
    const seed = Math.round(finite(p.seed, 0));
    const SeededRNG = Vectura.SeededRNG;
    const placeRng = SeededRNG ? new SeededRNG(seed + 313) : { nextFloat: Math.random };
    let out = raw.map((s, i) => {
      let px = m + (dW * s.x) / 100;
      let py = m + (dH * s.y) / 100;
      if (arrangement === 'ring') {
        const a = -Math.PI / 2 + (i / n) * TAU;
        px = ccx + Math.cos(a) * R;
        py = ccy + Math.sin(a) * R;
      } else if (arrangement === 'line') {
        px = ccx + (n > 1 ? -R + (2 * R * i) / (n - 1) : 0);
        py = ccy;
      } else if (arrangement === 'grid') {
        const cols = Math.ceil(Math.sqrt(n));
        const rows = Math.ceil(n / cols);
        const c = i % cols;
        const r = Math.floor(i / cols);
        px = ccx + (cols > 1 ? -R + (2 * R * c) / (cols - 1) : 0);
        py = ccy + (rows > 1 ? -R + (2 * R * r) / (rows - 1) : 0);
      } else if (arrangement === 'random') {
        px = m + dW * placeRng.nextFloat();
        py = m + dH * placeRng.nextFloat();
      }
      return { ...s, px, py };
    });
    const rot = (finite(p.arrangeRotation, 0) * Math.PI) / 180;
    if (rot !== 0) {
      const c = Math.cos(rot);
      const sn = Math.sin(rot);
      out = out.map((s) => {
        const dx = s.px - ccx;
        const dy = s.py - ccy;
        return { ...s, px: ccx + dx * c - dy * sn, py: ccy + dx * sn + dy * c };
      });
    }
    const jitter = (clamp(finite(p.placementJitter, 0), 0, 50) / 100) * minDim;
    if (jitter > 0) {
      const jr = SeededRNG ? new SeededRNG(seed + 517) : { nextFloat: Math.random };
      out = out.map((s) => {
        const a = jr.nextFloat() * TAU;
        const d = jitter * Math.sqrt(jr.nextFloat());
        return { ...s, px: s.px + Math.cos(a) * d, py: s.py + Math.sin(a) * d };
      });
    }
    return out;
  };

  // Scalar field evaluator for a parameter set (shared by compute and sampleField).
  const makeField = (p, sources, dW, dH) => {
    const multiply = p.combine === 'multiply';
    const wave = WAVEFORMS[p.waveform] || WAVEFORMS.sine;
    const att = clamp(finite(p.attenuation, 0), 0, 100) / 100;
    const k = att > 0 ? (att * 4) / Math.max(1, Math.hypot(dW, dH)) : 0;
    return (x, y) => {
      let v = multiply ? 1 : 0;
      for (let s = 0; s < sources.length; s++) {
        const src = sources[s];
        const d = Math.hypot(x - src.px, y - src.py);
        let term = src.amplitude * wave((TAU * d) / src.wavelength + src.phase);
        if (k > 0) term *= Math.exp(-k * d);
        if (multiply) v *= term; else v += term;
      }
      return v;
    };
  };

  // Split a polyline into runs inside a disc; `whole` is true when no point left the disc.
  const clipToDisc = (pts, cx, cy, r) => {
    const runs = [];
    let run = null;
    let whole = true;
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i];
      const b = pts[i + 1];
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const fx = a.x - cx;
      const fy = a.y - cy;
      const A = dx * dx + dy * dy;
      const C = fx * fx + fy * fy - r * r;
      if (A < 1e-18) { if (C > 0) { whole = false; run = null; } continue; }
      const B = 2 * (fx * dx + fy * dy);
      const disc = B * B - 4 * A * C;
      if (disc < 0) { run = null; whole = false; continue; }
      const sq = Math.sqrt(disc);
      const t0 = Math.max(0, (-B - sq) / (2 * A));
      const t1 = Math.min(1, (-B + sq) / (2 * A));
      if (t0 > t1) { run = null; whole = false; continue; }
      if (t0 > 0 || t1 < 1) whole = false;
      const p0 = { x: a.x + dx * t0, y: a.y + dy * t0 };
      const p1 = { x: a.x + dx * t1, y: a.y + dy * t1 };
      if (!run || t0 > 0) { run = [p0]; runs.push(run); }
      run.push(p1);
    }
    return { runs, whole };
  };
  // ---- end w4-creative (batch d) -----------------------------------------------------------------

  const readSources = (p) => {
    const count = clamp(Math.round(finite(p.sourceCount, 3)), 2, MAX_SOURCES);
    const sources = [];
    for (let i = 1; i <= count; i++) {
      sources.push({
        x: clamp(finite(p[`s${i}x`], 50), -50, 150),
        y: clamp(finite(p[`s${i}y`], 50), -50, 150),
        wavelength: clamp(finite(p[`s${i}wavelength`], 40), 2, 400),
        phase: (finite(p[`s${i}phase`], 0) * Math.PI) / 180,
        amplitude: clamp(finite(p[`s${i}amplitude`], 1), 0, 4),
      });
    }
    return sources;
  };

  // Chaikin corner cutting. Open paths keep their end points; closed paths (first === last
  // coordinates, flagged by `closed`) stay closed.
  const chaikin = (pts, iterations, closed) => {
    let cur = pts;
    if (closed && cur.length > 1) cur = cur.slice(0, -1);
    for (let it = 0; it < iterations; it++) {
      const n = cur.length;
      if (n < 3 && !closed) break;
      const next = [];
      if (closed) {
        for (let i = 0; i < n; i++) {
          const a = cur[i];
          const b = cur[(i + 1) % n];
          next.push({ x: a.x * 0.75 + b.x * 0.25, y: a.y * 0.75 + b.y * 0.25 });
          next.push({ x: a.x * 0.25 + b.x * 0.75, y: a.y * 0.25 + b.y * 0.75 });
        }
      } else {
        next.push(cur[0]);
        for (let i = 0; i < n - 1; i++) {
          const a = cur[i];
          const b = cur[i + 1];
          next.push({ x: a.x * 0.75 + b.x * 0.25, y: a.y * 0.75 + b.y * 0.25 });
          next.push({ x: a.x * 0.25 + b.x * 0.75, y: a.y * 0.25 + b.y * 0.75 });
        }
        next.push(cur[n - 1]);
      }
      cur = next;
    }
    if (closed && cur.length > 2) cur = cur.concat([{ x: cur[0].x, y: cur[0].y }]);
    return cur;
  };

  const compute = (p, bounds) => {
    const m = finite(bounds.m, 0);
    const width = finite(bounds.width, 210);
    const height = finite(bounds.height, 297);
    const inset = bounds.truncate ? m : 0;
    const left = inset;
    const top = inset;
    const w = Math.max(1, width - inset * 2);
    const h = Math.max(1, height - inset * 2);
    const dW = finite(bounds.dW, width - m * 2);
    const dH = finite(bounds.dH, height - m * 2);
    const sources = placeSources(p, readSources(p), m, dW, dH); /* w4-creative (batch d) */
    const fieldAt = makeField(p, sources, dW, dH);
    const count = clamp(Math.round(finite(p.contourCount, 14)), 1, 80);
    const spread = clamp(finite(p.levelSpread, 90), 10, 100) / 100;
    const offset = clamp(finite(p.levelOffset, 0), -50, 50) / 100;
    const smoothIter = clamp(Math.round(finite(p.contourSmoothing, 2)), 0, 3);
    const discClip = p.clipShape === 'circle';
    const clipR = clamp(finite(p.clipRadius, 80), 5, 400);

    // Grid: `resolution` cells along the long side, square cells, capped by MAX_CELLS.
    const resolution = clamp(Math.round(finite(p.resolution, 160)), 30, 400);
    let cell = Math.max(w, h) / resolution;
    let cols = Math.max(2, Math.ceil(w / cell));
    let rows = Math.max(2, Math.ceil(h / cell));
    while (cols * rows > MAX_CELLS) {
      cell *= 1.1;
      cols = Math.max(2, Math.ceil(w / cell));
      rows = Math.max(2, Math.ceil(h / cell));
    }
    const nx = cols + 1;
    const ny = rows + 1;
    const field = new Float32Array(nx * ny);
    let minV = Infinity;
    let maxV = -Infinity;
    for (let j = 0; j < ny; j++) {
      const y = top + j * cell;
      for (let i = 0; i < nx; i++) {
        const x = left + i * cell;
        const v = fieldAt(x, y);
        field[j * nx + i] = v;
        if (v < minV) minV = v;
        if (v > maxV) maxV = v;
      }
    }
    const span = maxV - minV > 1e-9 ? maxV - minV : 1;
    const mid = (minV + maxV) / 2;
    const levels = [];
    for (let i = 1; i <= count; i++) {
      levels.push(mid + ((i / (count + 1)) - 0.5) * span * spread + offset * span);
    }

    // Edge ids: horizontal edge (i,j)-(i+1,j) = j*nx+i ; vertical edge (i,j)-(i,j+1) = H + j*nx+i.
    const H = nx * ny;
    const edgeCases = [
      [], [[3, 0]], [[0, 1]], [[3, 1]], [[1, 2]], null, [[0, 2]], [[3, 2]],
      [[2, 3]], [[0, 2]], null, [[1, 2]], [[1, 3]], [[0, 1]], [[3, 0]], [],
    ];
    const paths = [];
    let totalPoints = 0;
    let trimmed = null; // { level, of }
    let smoothingReduced = false;
    const allLevels = [];

    for (let li = 0; li < levels.length; li++) {
      const t = levels[li];
      const pointOf = new Map();
      const segs = [];
      const crossing = (id, i0, j0, i1, j1) => {
        let pt = pointOf.get(id);
        if (pt) return pt;
        const v0 = field[j0 * nx + i0];
        const v1 = field[j1 * nx + i1];
        const r = (t - v0) / (v1 - v0 || 1e-9);
        pt = { x: left + (i0 + (i1 - i0) * r) * cell, y: top + (j0 + (j1 - j0) * r) * cell };
        pointOf.set(id, pt);
        return pt;
      };
      for (let j = 0; j < rows; j++) {
        for (let i = 0; i < cols; i++) {
          const v0 = field[j * nx + i];
          const v1 = field[j * nx + i + 1];
          const v2 = field[(j + 1) * nx + i + 1];
          const v3 = field[(j + 1) * nx + i];
          const idx = (v0 > t ? 1 : 0) | (v1 > t ? 2 : 0) | (v2 > t ? 4 : 0) | (v3 > t ? 8 : 0);
          if (idx === 0 || idx === 15) continue;
          let edges = edgeCases[idx];
          if (idx === 5 || idx === 10) {
            const center = (v0 + v1 + v2 + v3) / 4;
            if (idx === 5) edges = center > t ? [[3, 0], [1, 2]] : [[3, 2], [0, 1]];
            else edges = center > t ? [[0, 1], [2, 3]] : [[0, 3], [1, 2]];
          }
          // edge 0 top, 1 right, 2 bottom, 3 left.
          const edgeId = (e) => {
            if (e === 0) return j * nx + i;
            if (e === 1) return H + j * nx + i + 1;
            if (e === 2) return (j + 1) * nx + i;
            return H + j * nx + i;
          };
          const edgePt = (e) => {
            if (e === 0) return crossing(edgeId(0), i, j, i + 1, j);
            if (e === 1) return crossing(edgeId(1), i + 1, j, i + 1, j + 1);
            if (e === 2) return crossing(edgeId(2), i, j + 1, i + 1, j + 1);
            return crossing(edgeId(3), i, j, i, j + 1);
          };
          edges.forEach(([a, b]) => segs.push([edgeId(a), edgeId(b), edgePt(a), edgePt(b)]));
        }
      }
      // Link segments through shared edge ids.
      const at = new Map();
      segs.forEach((sg, si) => {
        [sg[0], sg[1]].forEach((id) => {
          if (!at.has(id)) at.set(id, []);
          at.get(id).push(si);
        });
      });
      const used = new Uint8Array(segs.length);
      const levelPaths = [];
      const nextFrom = (id, exclude) => {
        const list = at.get(id) || [];
        for (let q = 0; q < list.length; q++) if (!used[list[q]] && list[q] !== exclude) return list[q];
        return -1;
      };
      for (let si = 0; si < segs.length; si++) {
        if (used[si]) continue;
        used[si] = 1;
        const pts = [segs[si][2], segs[si][3]];
        const headId = { start: segs[si][0], end: segs[si][1] };
        let extended = true;
        while (extended) {
          extended = false;
          const e = nextFrom(headId.end, -1);
          if (e >= 0) {
            used[e] = 1;
            const sg = segs[e];
            if (sg[0] === headId.end) { pts.push(sg[3]); headId.end = sg[1]; } else { pts.push(sg[2]); headId.end = sg[0]; }
            extended = true;
          }
          const s2 = nextFrom(headId.start, -1);
          if (s2 >= 0) {
            used[s2] = 1;
            const sg = segs[s2];
            if (sg[0] === headId.start) { pts.unshift(sg[3]); headId.start = sg[1]; } else { pts.unshift(sg[2]); headId.start = sg[0]; }
            extended = true;
          }
        }
        const closed = headId.start === headId.end && pts.length > 2;
        if (closed) pts[pts.length - 1] = { x: pts[0].x, y: pts[0].y };
        levelPaths.push({ pts, closed });
      }

      allLevels.push(levelPaths);
    }

    // One smoothing depth for every contour (so the look is uniform): the deepest that fits the budget.
    const rawTotal = allLevels.reduce((sum, lps) => sum + lps.reduce((q, lp) => q + lp.pts.length, 0), 0);
    let iter = smoothIter;
    while (iter > 0 && rawTotal * 2 ** iter > MAX_POINTS) iter -= 1;
    if (iter < smoothIter) smoothingReduced = true;
    for (let li = 0; li < allLevels.length; li++) {
      const levelRaw = allLevels[li].reduce((q, lp) => q + lp.pts.length, 0);
      if (totalPoints + levelRaw * 2 ** iter > MAX_POINTS) {
        trimmed = { done: li, of: levels.length };
        break;
      }
      allLevels[li].forEach((lp) => {
        const out = iter > 0 ? chaikin(lp.pts, iter, lp.closed) : lp.pts.slice();
        if (out.length < 2) return;
        out.meta = {
          algorithm: 'waveInterference',
          level: li,
          closed: lp.closed,
          ...(p.curves === true ? {} : { straight: true }),
        };
        totalPoints += out.length;
        if (discClip) {
          /* w4-creative (batch d): circular clip about the page centre. */
          const { runs, whole } = clipToDisc(out, width / 2, height / 2, clipR);
          if (whole && runs.length === 1) { paths.push(out); return; }
          runs.forEach((run) => {
            if (run.length < 2) return;
            run.meta = { ...out.meta, closed: false };
            paths.push(run);
          });
          return;
        }
        paths.push(out);
      });
    }

    let notice = null;
    if (trimmed) {
      notice = {
        severity: 'warn',
        controls: ['contourCount', 'resolution'],
        message: `Too many points: only ${trimmed.done} of ${trimmed.of} contours fit under ${fmt(MAX_POINTS)} points. Lower Contour Count or Resolution, or raise the sources' Wavelength to draw them all.`,
      };
    } else if (smoothingReduced) {
      notice = {
        severity: 'warn',
        controls: ['contourSmoothing', 'resolution', 'contourCount'],
        message: `Too many points: Contour Smoothing was reduced on some contours to stay under ${fmt(MAX_POINTS)} points. Lower Resolution or Contour Count to restore it.`,
      };
    }
    return { paths, notice, levels, cols, rows, cell, sources };
  };

  const boundsFromApp = () => {
    const V = window.Vectura || {};
    const profile = V.appInstance && V.appInstance.engine && V.appInstance.engine.currentProfile;
    const width = (profile && profile.width) || 210;
    const height = (profile && profile.height) || 297;
    const m = finite(V.SETTINGS && V.SETTINGS.margin, 20);
    return { width, height, m, dW: width - m * 2, dH: height - m * 2, truncate: Boolean(V.SETTINGS && V.SETTINGS.truncate) };
  };

  // The panel hint asks for the notice of the CURRENT params on every render; a tiny memo
  // (keyed by the params that matter) keeps that from re-running marching squares each time.
  const noticeMemo = new Map();
  const signature = (p, bounds) => JSON.stringify([
    bounds.width, bounds.height, bounds.m, bounds.truncate === true,
    p.sourceCount, p.combine, p.contourCount, p.levelSpread, p.levelOffset, p.contourSmoothing, p.resolution,
    p.waveform, p.attenuation, p.arrangement, p.arrangeRadius, p.arrangeRotation, p.placementJitter, p.seed, p.clipShape, p.clipRadius,
    Array.from({ length: MAX_SOURCES * 5 }, (_, q) => p[`s${Math.floor(q / 5) + 1}${['x', 'y', 'wavelength', 'phase', 'amplitude'][q % 5]}`]),
  ]);
  const remember = (key, notice) => {
    noticeMemo.set(key, notice);
    if (noticeMemo.size > 12) noticeMemo.delete(noticeMemo.keys().next().value);
  };

  window.Vectura.AlgorithmRegistry.waveInterference = {
    generate: (p, rng, noise, bounds) => {
      const result = compute(p, bounds);
      remember(signature(p, bounds), result.notice);
      return result.paths;
    },
    getNotice: (p, bounds) => {
      const b = bounds || boundsFromApp();
      const key = signature(p || {}, b);
      if (noticeMemo.has(key)) return noticeMemo.get(key);
      const result = compute(p || {}, b);
      remember(key, result.notice);
      return result.notice;
    },
    noticeForParams: (p) => window.Vectura.AlgorithmRegistry.waveInterference.getNotice(p),
    compute,
    WAVEFORMS,
    sampleField: (p, bounds, x, y) => {
      const b = bounds || {};
      const m = finite(b.m, 0);
      const width = finite(b.width, 210);
      const height = finite(b.height, 297);
      const dW = finite(b.dW, width - m * 2);
      const dH = finite(b.dH, height - m * 2);
      return makeField(p || {}, placeSources(p || {}, readSources(p || {}), m, dW, dH), dW, dH)(x, y);
    },
    MAX_POINTS,
    MAX_SOURCES,
    formula: (p) => `field = ${p.combine === 'multiply' ? 'Π' : 'Σ'} A·cos(2π·d / λ + φ) over ${p.sourceCount ?? 3} sources\ncontours = marchingSquares(field, ${p.contourCount ?? 14} levels)`,
  };
})();
