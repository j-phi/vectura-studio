/**
 * Conformal grid (conformal): a rectangular or polar parameter grid mapped through a complex map, so the grid
 * lines turn into circle families, spirals, confocal ellipses or parabolas. Output is the mapped lines or short
 * dashes that follow the field direction. Optional clip to a disc, a density law that crowds lines toward the
 * foci, and one pen per line family.
 *
 * Maps:
 *   bipolar  - Apollonian circles and the arcs through two foci (a dipole field).
 *   elliptic - confocal ellipses and hyperbolas (an ellipse-family dipole), z = a cosh(w).
 *   logPolar - rays and rings, or log spirals when Twist is not zero, z = exp((1 + i k) w).
 *   power    - a square grid mapped by z = w^n (n = 2 gives confocal parabolas).
 *   inverse  - a square grid mapped by z = 1 / w (two families of tangent circles).
 *   joukowski - a polar grid about an offset circle mapped by z = w + 1 / w (airfoil streamlines; w4-creative).
 *   sine     - a square grid mapped by z = sin(w) (confocal ellipses and hyperbolas in a strip; w4-creative).
 */
(() => {
  const Vectura = (window.Vectura = window.Vectura || {});
  window.Vectura.AlgorithmRegistry = window.Vectura.AlgorithmRegistry || {};

  const TAU = Math.PI * 2;
  const DEG = Math.PI / 180;
  // Path budget. Line counts are capped by the slider clamps (80 + 80); past MAX_DASHES the dash lattice is thinned and a notice names the slider.
  const MAX_DASHES = 6000;
  const SAMPLES = 360;
  const num = (value, fallback) => (Number.isFinite(Number(value)) ? Number(value) : fallback);
  const clamp = (value, min, max) => Math.max(min, Math.min(max, value));

  // Complex helpers on [re, im] pairs are written out inline for speed; maps return {x, y} in map units.
  const MAPS = {
    bipolar: {
      // u = tau (circle family), v = sigma (arc family through the foci). x = sinh t / (cosh t - cos s).
      uRange: (e) => [-e, e],
      vRange: () => [0, TAU],
      vClosed: true,
      f: (u, v) => {
        const d = Math.cosh(u) - Math.cos(v);
        return d < 1e-9 ? null : { x: Math.sinh(u) / d, y: Math.sin(v) / d };
      },
    },
    elliptic: {
      // u = radial (ellipses), v = angular (hyperbolas). z = cosh(u + i v).
      uRange: (e) => [0.05, Math.max(0.2, e * 0.55)],
      vRange: () => [0, TAU],
      vClosed: true,
      f: (u, v) => ({ x: Math.cosh(u) * Math.cos(v), y: Math.sinh(u) * Math.sin(v) }),
    },
    logPolar: {
      // u = ln r, v = angle. z = exp((1 + i k)(u + i v)); k is applied through the Twist parameter.
      uRange: (e) => [-e, e * 0.6],
      vRange: () => [0, TAU],
      vClosed: true,
      f: (u, v, q) => {
        const k = q.twist;
        const re = u - k * v;
        const im = k * u + v;
        const r = Math.exp(re);
        return { x: r * Math.cos(im), y: r * Math.sin(im) };
      },
    },
    power: {
      uRange: (e) => [-e, e],
      vRange: (e) => [-e, e],
      vClosed: false,
      f: (u, v, q) => {
        const r = Math.hypot(u, v);
        if (r < 1e-9) return { x: 0, y: 0 };
        const th = Math.atan2(v, u);
        const rn = Math.pow(r, q.exponent);
        return { x: rn * Math.cos(th * q.exponent), y: rn * Math.sin(th * q.exponent) };
      },
    },
    inverse: {
      uRange: (e) => [-e, e],
      vRange: (e) => [-e, e],
      vClosed: false,
      f: (u, v) => {
        const d = u * u + v * v;
        return d < 1e-6 ? null : { x: u / d, y: -v / d };
      },
    },
    /* w4-creative (batch d) */
    joukowski: {
      // w = c0 + R0 e^(u + i v), with R0 = |1 - c0| so the u = 0 circle passes through w = 1 (the trailing-edge cusp).
      uRange: (e) => [0, Math.max(0.2, e * 0.45)],
      vRange: () => [0, TAU],
      vClosed: true,
      f: (u, v, q) => {
        const c0x = -q.airfoilThickness;
        const c0y = q.airfoilCamber;
        const R0 = Math.hypot(1 - c0x, c0y);
        const r = R0 * Math.exp(u);
        const wx = c0x + r * Math.cos(v);
        const wy = c0y + r * Math.sin(v);
        const d = wx * wx + wy * wy;
        if (d < 1e-9) return null;
        return { x: wx + wx / d, y: -(wy - wy / d) };
      },
    },
    sine: {
      uRange: (e) => [-e, e],
      vRange: (e) => [-e, e],
      vClosed: false,
      f: (u, v) => ({ x: Math.sin(u) * Math.cosh(v), y: Math.cos(u) * Math.sinh(v) }),
    },
    /* end w4-creative (batch d) */
  };

  const mapFor = (p) => MAPS[p.mapType] || MAPS.bipolar;

  // w4-creative (batch d): stable seeded value in [0, 1) for (seed, a).
  const hash01 = (seed, a) => {
    let h = (Math.imul((seed | 0) ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul((a | 0) + 0x27d4eb2f, 0xc2b2ae35)) >>> 0;
    h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d) >>> 0;
    h = Math.imul(h ^ (h >>> 12), 0x297a2d39) >>> 0;
    return ((h ^ (h >>> 15)) >>> 0) / 4294967296;
  };
  // w4-creative (batch d): cut a polyline into pieces of `dash` mm separated by `gap` mm (arc length).
  const dashPolyline = (pts, dash, gap) => {
    const out = [];
    let on = true;
    let left = dash;
    let cur = null;
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i];
      const b = pts[i + 1];
      const segLen = Math.hypot(b.x - a.x, b.y - a.y);
      if (segLen < 1e-12) continue;
      let t = 0;
      while (segLen - t > 1e-9) {
        const step = Math.min(left, segLen - t);
        if (on) {
          const q0 = { x: a.x + ((b.x - a.x) * t) / segLen, y: a.y + ((b.y - a.y) * t) / segLen };
          const q1 = { x: a.x + ((b.x - a.x) * (t + step)) / segLen, y: a.y + ((b.y - a.y) * (t + step)) / segLen };
          if (!cur) { cur = [q0]; out.push(cur); }
          cur.push(q1);
        }
        t += step;
        left -= step;
        if (left <= 1e-9) {
          on = !on;
          left = on ? dash : gap;
          cur = null;
        }
      }
    }
    return out.filter((d) => d.length >= 2);
  };

  // Parameter values for one family. Law > 0 crowds the values toward the ends of the range (the foci for bipolar).
  const familyValues = (count, lo, hi, closed, law) => {
    const out = [];
    if (count < 1) return out;
    const n = closed ? count : count - 1;
    for (let i = 0; i < count; i++) {
      let t = closed ? i / count : (n === 0 ? 0.5 : i / n);
      if (!closed && law > 0) {
        // Symmetric power law about the middle: more lines near both ends.
        const s = t * 2 - 1;
        t = 0.5 + 0.5 * Math.sign(s) * Math.pow(Math.abs(s), 1 / (1 + law * 2));
      }
      out.push(lo + (hi - lo) * t);
    }
    return out;
  };

  // Clip a polyline to a rectangle then optionally a disc; returns the surviving runs.
  const clipToRect = (pts, rect) => {
    const runs = [];
    let run = null;
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i];
      const b = pts[i + 1];
      const hit = clipSeg(a, b, rect);
      if (!hit) { run = null; continue; }
      const p0 = { x: a.x + (b.x - a.x) * hit[0], y: a.y + (b.y - a.y) * hit[0] };
      const p1 = { x: a.x + (b.x - a.x) * hit[1], y: a.y + (b.y - a.y) * hit[1] };
      if (!run || hit[0] > 0) { run = [p0]; runs.push(run); }
      run.push(p1);
    }
    return runs;
  };

  const clipSeg = (a, b, rect) => {
    let t0 = 0;
    let t1 = 1;
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const edges = [[-dx, a.x - rect.x0], [dx, rect.x1 - a.x], [-dy, a.y - rect.y0], [dy, rect.y1 - a.y]];
    for (let i = 0; i < 4; i++) {
      const [pk, qk] = edges[i];
      if (Math.abs(pk) < 1e-12) {
        if (qk < 0) return null;
      } else {
        const t = qk / pk;
        if (pk < 0) { if (t > t1) return null; if (t > t0) t0 = t; } else { if (t < t0) return null; if (t < t1) t1 = t; }
      }
    }
    return t0 <= t1 ? [t0, t1] : null;
  };

  const clipToDisc = (pts, cx, cy, r) => {
    const runs = [];
    let run = null;
    const inside = (q) => (q.x - cx) * (q.x - cx) + (q.y - cy) * (q.y - cy) <= r * r;
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i];
      const b = pts[i + 1];
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const fx = a.x - cx;
      const fy = a.y - cy;
      const A = dx * dx + dy * dy;
      const B = 2 * (fx * dx + fy * dy);
      const C = fx * fx + fy * fy - r * r;
      if (A < 1e-18) continue;
      const disc = B * B - 4 * A * C;
      let t0 = 0;
      let t1 = 1;
      if (disc < 0) { run = null; continue; }
      const sq = Math.sqrt(disc);
      const ta = (-B - sq) / (2 * A);
      const tb = (-B + sq) / (2 * A);
      t0 = Math.max(0, ta);
      t1 = Math.min(1, tb);
      if (t0 > t1) { run = null; continue; }
      const p0 = { x: a.x + dx * t0, y: a.y + dy * t0 };
      const p1 = { x: a.x + dx * t1, y: a.y + dy * t1 };
      if (!run || t0 > 0 || !inside(a)) { run = [p0]; runs.push(run); }
      run.push(p1);
    }
    return runs;
  };

  const resolvePens = () => {
    const pens = (Vectura.SETTINGS && Array.isArray(Vectura.SETTINGS.pens)) ? Vectura.SETTINGS.pens : [];
    return pens.filter((pen) => pen && pen.id);
  };

  const readParams = (p = {}) => ({
    mapType: MAPS[p.mapType] ? p.mapType : 'bipolar',
    output: p.output === 'dashes' ? 'dashes' : 'lines',
    scale: clamp(num(p.scale, 38), 2, 400),
    extent: clamp(num(p.extent, 2.4), 0.3, 8),
    uLines: Math.round(clamp(num(p.uLines, 14), 1, 80)),
    vLines: Math.round(clamp(num(p.vLines, 16), 0, 80)),
    focusDensity: clamp(num(p.focusDensity, 0.4), 0, 1),
    twist: clamp(num(p.twist, 0.35), -2, 2),
    exponent: clamp(num(p.exponent, 2), 0.25, 6),
    rotation: num(p.rotation, 0),
    offsetX: num(p.offsetX, 0),
    offsetY: num(p.offsetY, 0),
    clip: p.clip === 'page' ? 'page' : 'disc',
    clipRadius: clamp(num(p.clipRadius, 90), 5, 400),
    dashLength: clamp(num(p.dashLength, 4), 0.4, 40),
    dashFamily: p.dashFamily === 'v' ? 'v' : 'u',
    dashRows: Math.round(clamp(num(p.dashRows, 16), 1, 120)),
    dashCols: Math.round(clamp(num(p.dashCols, 24), 1, 160)),
    familyPens: p.familyPens !== false,
    /* w4-creative (batch d) */
    lineStyle: p.lineStyle === 'dashed' || p.lineStyle === 'dotted' ? p.lineStyle : 'solid',
    lineDashLength: clamp(num(p.lineDashLength, 3), 0.5, 40),
    dashJitter: clamp(num(p.dashJitter, 0), 0, 100) / 100,
    dashScale: p.dashScale === 'stretch' ? 'stretch' : 'fixed',
    airfoilCamber: clamp(num(p.airfoilCamber, 0.1), -0.5, 0.5),
    airfoilThickness: clamp(num(p.airfoilThickness, 0.12), 0, 0.45),
    seed: Math.round(num(p.seed, 0)),
  });

  // Number of lines or dashes a parameter set asks for (also read by the panel hint).
  const estimate = (p = {}) => {
    const q = readParams(p);
    return q.output === 'dashes' ? q.dashRows * q.dashCols * (q.vLines > 0 ? 2 : 1) : q.uLines + q.vLines;
  };

  const generate = (params = {}, rng, noise, bounds = {}) => {
    const q = readParams(params);
    const width = num(bounds.width, 297);
    const height = num(bounds.height, 210);
    const inset = bounds.truncate ? num(bounds.m, 0) : 0;
    const rect = { x0: inset, y0: inset, x1: width - inset, y1: height - inset };
    const cx = width / 2 + q.offsetX;
    const cy = height / 2 + q.offsetY;
    const map = mapFor(q);
    const rot = q.rotation * DEG;
    const cosR = Math.cos(rot);
    const sinR = Math.sin(rot);
    const place = (m) => {
      if (!m || !Number.isFinite(m.x) || !Number.isFinite(m.y)) return null;
      const x = m.x * q.scale;
      const y = m.y * q.scale;
      return { x: cx + x * cosR - y * sinR, y: cy + x * sinR + y * cosR };
    };
    const reach = Math.hypot(width, height);
    const [uLo, uHi] = map.uRange(q.extent);
    const [vLo, vHi] = map.vRange(q.extent);
    const pens = q.familyPens ? resolvePens() : [];
    const paths = [];
    let notice = null;

    const uCount = q.uLines;
    const vCount = q.vLines;
    let dashRows = q.dashRows;
    let dashCols = q.dashCols;
    if (q.output === 'dashes' && dashRows * dashCols * (vCount > 0 ? 2 : 1) > MAX_DASHES) {
      const f = Math.sqrt(MAX_DASHES / (dashRows * dashCols * (vCount > 0 ? 2 : 1)));
      dashRows = Math.max(1, Math.floor(dashRows * f));
      dashCols = Math.max(1, Math.floor(dashCols * f));
      notice = { control: 'dashRows', message: `The field would draw too many dashes; thinned to ${dashRows} x ${dashCols}. Lower Dash Rows or Dash Columns.` };
    }

    const push = (pts, family, index, closedHint) => {
      let runs = clipToRect(pts, rect);
      if (q.clip === 'disc') {
        const rr = q.clipRadius;
        const out = [];
        runs.forEach((r) => clipToDisc(r, width / 2, height / 2, rr).forEach((s) => out.push(s)));
        runs = out;
      }
      if (q.output === 'lines' && q.lineStyle !== 'solid') {
        // w4-creative (batch d): dashed (dash, half-dash gap) or dotted (0.3 mm dots every Dash Length).
        const dash = q.lineStyle === 'dotted' ? 0.3 : q.lineDashLength;
        const gap = q.lineStyle === 'dotted' ? q.lineDashLength : q.lineDashLength * 0.5;
        runs = runs.flatMap((r) => dashPolyline(r, dash, gap));
      }
      const penId = pens.length > 1 ? pens[family % pens.length].id : null;
      runs.forEach((run) => {
        if (run.length < 2) return;
        const meta = { algorithm: 'conformal', family: family === 0 ? 'u' : 'v', line: index };
        if (penId) meta.penId = penId;
        run.meta = meta;
        paths.push(run);
      });
      return closedHint;
    };

    // Sample one parameter line; points that fail to map or fly off the sheet break the line.
    const sampleLine = (fixed, family) => {
      const pts = [];
      const closed = family === 0 ? map.vClosed : false;
      const [lo, hi] = family === 0 ? [vLo, vHi] : [uLo, uHi];
      const n = SAMPLES;
      let broken = [];
      for (let i = 0; i <= n; i++) {
        const t = lo + ((hi - lo) * i) / n;
        const m = family === 0 ? map.f(fixed, t, q) : map.f(t, fixed, q);
        const pt = place(m);
        if (pt && Math.abs(pt.x - width / 2) < reach * 4 && Math.abs(pt.y - height / 2) < reach * 4) broken.push(pt);
        else { if (broken.length > 1) pts.push(broken); broken = []; }
      }
      if (broken.length > 1) pts.push(broken);
      return { pieces: pts, closed };
    };

    if (q.output === 'lines') {
      // Family 0: lines of constant u (rings, circles). Family 1: lines of constant v (arcs, rays).
      familyValues(uCount, uLo, uHi, false, q.focusDensity).forEach((u, i) => {
        sampleLine(u, 0).pieces.forEach((piece) => push(piece, 0, i));
      });
      const vVals = familyValues(vCount, vLo, vHi, map.vClosed, 0);
      // For ranges where v is open (power, inverse) the second family is also density-law spaced.
      const vFinal = map.vClosed ? vVals : familyValues(vCount, vLo, vHi, false, q.focusDensity);
      vFinal.forEach((v, i) => {
        sampleLine(v, 1).pieces.forEach((piece) => push(piece, 1, i));
      });
    } else {
      // Dashes along the field: short tangent segments at points of a regular (u, v) lattice.
      const uVals = familyValues(dashRows, uLo, uHi, false, q.focusDensity);
      const vVals = map.vClosed ? familyValues(dashCols, vLo, vHi, true, 0) : familyValues(dashCols, vLo, vHi, false, 0);
      const half = q.dashLength / 2;
      // w4-creative (batch d): seeded lattice jitter and stretch-scaled dash length.
      const cellU = (uHi - uLo) / Math.max(1, dashRows);
      const cellV = (vHi - vLo) / Math.max(1, dashCols);
      const stretchAt = (u, v, family) => {
        const h = 1e-4;
        const a = family === 0 ? place(map.f(u, v - h, q)) : place(map.f(u - h, v, q));
        const b = family === 0 ? place(map.f(u, v + h, q)) : place(map.f(u + h, v, q));
        return a && b ? Math.hypot(b.x - a.x, b.y - a.y) / (2 * h) : 0;
      };
      const refStretch = q.dashScale === 'stretch'
        ? Math.max(1e-9, stretchAt((uLo + uHi) / 2, (vLo + vHi) / 2, q.dashFamily === 'v' ? 1 : 0) || 1)
        : 1;
      let serial = 0;
      const emitDash = (u0, v0, family, index) => {
        const h = 1e-4;
        let u = u0;
        let v = v0;
        let spin = 0;
        if (q.dashJitter > 0) {
          serial += 1;
          u += (hash01(q.seed + 101, serial) - 0.5) * q.dashJitter * cellU;
          v += (hash01(q.seed + 211, serial) - 0.5) * q.dashJitter * cellV;
          spin = (hash01(q.seed + 307, serial) - 0.5) * q.dashJitter * (Math.PI / 3);
        }
        const c = place(map.f(u, v, q));
        if (!c) return;
        const a = family === 0 ? place(map.f(u, v - h, q)) : place(map.f(u - h, v, q));
        const b = family === 0 ? place(map.f(u, v + h, q)) : place(map.f(u + h, v, q));
        if (!a || !b) return;
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const len = Math.hypot(dx, dy);
        if (len < 1e-12) return;
        let ux = dx / len;
        let uy = dy / len;
        if (spin !== 0) {
          const cs = Math.cos(spin);
          const sn = Math.sin(spin);
          [ux, uy] = [ux * cs - uy * sn, ux * sn + uy * cs];
        }
        const hl = q.dashScale === 'stretch' ? half * clamp(len / (2 * h) / refStretch, 0.15, 6) : half;
        push([{ x: c.x - ux * hl, y: c.y - uy * hl }, { x: c.x + ux * hl, y: c.y + uy * hl }], family, index);
      };
      // dashFamily picks which family the dashes follow: u = along rings (tangent to v-sweep), v = along arcs.
      const follow = q.dashFamily === 'v' ? 1 : 0;
      uVals.forEach((u, i) => vVals.forEach((v) => emitDash(u, v, follow, i)));
      if (vCount > 0) {
        // Second pass at an offset lattice for the other family keeps the crossing look of a field plot.
        const other = follow === 0 ? 1 : 0;
        uVals.forEach((u, i) => vVals.forEach((v, j) => {
          const du = (uHi - uLo) / Math.max(1, dashRows) * 0.5;
          const dv = ((vHi - vLo) / Math.max(1, dashCols)) * 0.5;
          emitDash(u + du, v + dv, other, i * 1000 + j);
        }));
      }
    }
    if (notice) Object.defineProperty(paths, 'notice', { value: notice, enumerable: false, configurable: true, writable: true });
    return paths;
  };

  window.Vectura.ConformalMath = { estimate, MAX_DASHES };
  window.Vectura.AlgorithmRegistry.conformal = {
    generate,
    noticeForParams: (p = {}) => {
      const q = readParams(p);
      if (q.output === 'dashes' && estimate(p) > MAX_DASHES) {
        return { control: 'dashRows', message: 'Too many dashes: lower Dash Rows or Dash Columns.' };
      }
      return null;
    },
    formula: (p = {}) => `${mapFor(readParams(p)) ? readParams(p).mapType : 'bipolar'} complex map of a line grid.`,
  };
})();
