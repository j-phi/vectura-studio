/**
 * Moire curtain algorithm definition.
 *
 * Two to four line fields (parallel lines or concentric circles), each warped by a smooth wave
 * (plus the shared Noise Rack) and offset by a per-field phase, so they interfere. Every field is
 * densely sampled; the layer's Curves option fits the samples to beziers. Each field is stamped
 * with its own pen (successive pens from the pen list).
 */
(() => {
  const Vectura = (window.Vectura = window.Vectura || {});
  window.Vectura.AlgorithmRegistry = window.Vectura.AlgorithmRegistry || {};

  const TAU = Math.PI * 2;
  const DEG = Math.PI / 180;
  // Path budget: total lines over all fields. Past it the spacing is widened (never an empty result).
  const MAX_LINES = 1200;
  const num = (value, fallback) => (Number.isFinite(Number(value)) ? Number(value) : fallback);
  const clamp = (value, min, max) => Math.max(min, Math.min(max, value));

  // Lines one parameter set would draw per field, before budget thinning (also read by the control hint).
  const estimateLines = (p = {}, width = 297, height = 210) => {
    const fields = Math.round(clamp(num(p.fieldCount, 2), 1, 4));
    const spacing = Math.max(0.2, num(p.spacing, 3));
    const reach = Math.hypot(width, height) / 2;
    const perField = (p.lineType === 'circles' ? reach + num(p.circleShift, 0) * 2 : reach * 2) / spacing;
    return Math.ceil(perField) * fields;
  };

  // Liang-Barsky: portion of segment a->b inside the rectangle, as [t0, t1] or null.
  const clipSegment = (a, b, rect) => {
    let t0 = 0;
    let t1 = 1;
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const edges = [
      [-dx, a.x - rect.x0],
      [dx, rect.x1 - a.x],
      [-dy, a.y - rect.y0],
      [dy, rect.y1 - a.y],
    ];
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

  // Split a sampled polyline into runs inside the rectangle (crossings interpolated onto the edge).
  const clipPolyline = (pts, rect, closed) => {
    const runs = [];
    let run = null;
    let allInside = true;
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i];
      const b = pts[i + 1];
      const hit = clipSegment(a, b, rect);
      if (!hit) { run = null; allInside = false; continue; }
      const p0 = { x: a.x + (b.x - a.x) * hit[0], y: a.y + (b.y - a.y) * hit[0] };
      const p1 = { x: a.x + (b.x - a.x) * hit[1], y: a.y + (b.y - a.y) * hit[1] };
      if (hit[0] > 0 || hit[1] < 1) allInside = false;
      if (!run || hit[0] > 0) { run = [p0]; runs.push(run); }
      run.push(p1);
    }
    if (closed && allInside && runs.length === 1) return { runs, closed: true };
    return { runs, closed: false };
  };

  const resolvePens = () => {
    const pens = (Vectura.SETTINGS && Array.isArray(Vectura.SETTINGS.pens)) ? Vectura.SETTINGS.pens : [];
    return pens.filter((pen) => pen && pen.id);
  };


  // ---- w4-creative (batch d): waveforms, seeded per-line hash, disc clip, dashes ----------------
  // Periodic wave shapes, all 2*pi periodic with peak 1. 'sine' is exactly Math.sin (the old warp).
  const WAVES = {
    sine: Math.sin,
    triangle: (x) => (2 / Math.PI) * Math.asin(Math.max(-1, Math.min(1, Math.sin(x)))),
    square: (x) => { const v = Math.sin(x); return v > 1e-12 ? 1 : v < -1e-12 ? -1 : 0; },
    saw: (x) => { const u = x / TAU; return 2 * (u - Math.floor(u + 0.5)); },
  };
  // Stable seeded value in [0, 1) for (seed, a, b): independent of draw order.
  const hash01 = (seed, a, b) => {
    let h = (Math.imul((seed | 0) ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul(a | 0, 0xc2b2ae35) ^ Math.imul((b | 0) + 0x27d4eb2f, 0x165667b1)) >>> 0;
    h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d) >>> 0;
    h = Math.imul(h ^ (h >>> 12), 0x297a2d39) >>> 0;
    return ((h ^ (h >>> 15)) >>> 0) / 4294967296;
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
      const Bq = 2 * (fx * dx + fy * dy);
      const disc = Bq * Bq - 4 * A * C;
      if (disc < 0) { run = null; whole = false; continue; }
      const sq = Math.sqrt(disc);
      const t0 = Math.max(0, (-Bq - sq) / (2 * A));
      const t1 = Math.min(1, (-Bq + sq) / (2 * A));
      if (t0 > t1) { run = null; whole = false; continue; }
      if (t0 > 0 || t1 < 1) whole = false;
      const p0 = { x: a.x + dx * t0, y: a.y + dy * t0 };
      const p1 = { x: a.x + dx * t1, y: a.y + dy * t1 };
      if (!run || t0 > 0) { run = [p0]; runs.push(run); }
      run.push(p1);
    }
    return { runs, whole };
  };
  // Cut a polyline into dashes of `dash` mm separated by `gap` mm (arc length).
  const dashPolyline = (pts, dash, gap) => {
    const out = [];
    let on = true;
    let left = dash; // arc length left in the current dash or gap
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
  // ---- end w4-creative (batch d) ----------------------------------------------------------------

  // ---- w3-gen-e: Perspective tunnel mode -------------------------------------------------------
  // Frustum slices (rectangles shrinking toward a vanishing point, optionally bent by a warp). Each of the four walls
  // is hatched in its own angle and pen, then nudged by a small per-wall misregistration. No hidden-line removal.
  const MAX_TUNNEL_LINES = 5000;

  // Portion of the infinite-ish segment a->b inside a convex polygon (counter-clockwise or clockwise), or null.
  const clipToConvex = (a, b, poly) => {
    let t0 = 0;
    let t1 = 1;
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    let area = 0;
    for (let i = 0; i < poly.length; i++) {
      const q = poly[(i + 1) % poly.length];
      area += poly[i].x * q.y - q.x * poly[i].y;
    }
    const sign = area >= 0 ? 1 : -1;
    for (let i = 0; i < poly.length; i++) {
      const p0 = poly[i];
      const p1 = poly[(i + 1) % poly.length];
      const ex = p1.x - p0.x;
      const ey = p1.y - p0.y;
      // Inside when sign * cross(edge, point - p0) >= 0.
      const num = sign * (ex * (a.y - p0.y) - ey * (a.x - p0.x));
      const den = sign * (ex * dy - ey * dx);
      if (Math.abs(den) < 1e-12) {
        if (num < 0) return null;
      } else {
        const t = -num / den;
        if (den > 0) { if (t > t0) t0 = t; } else if (t < t1) t1 = t;
        if (t0 > t1) return null;
      }
    }
    return t0 < t1 ? [t0, t1] : null;
  };

  const tunnelParams = (p) => ({
    slices: Math.round(clamp(num(p.tunnelSlices, 14), 2, 40)),
    depth: clamp(num(p.tunnelDepth, 12), 1, 90) / 100,
    perspective: clamp(num(p.tunnelPerspective, 1), 0.3, 3),
    spacing: clamp(num(p.tunnelSpacing, 2.2), 0.4, 20),
    angle: num(p.tunnelAngle, 35),
    angleStep: num(p.tunnelAngleStep, 40),
    style: p.tunnelHatch === 'depth' ? 'depth' : 'angled',
    misreg: clamp(num(p.tunnelMisregister, 0.8), 0, 10),
    vpX: num(p.tunnelVpX, 0),
    vpY: num(p.tunnelVpY, 0),
    warp: clamp(num(p.tunnelWarp, 0), 0, 120),
    warpWaves: clamp(num(p.tunnelWarpWaves, 1), 0, 6),
    warpAngle: num(p.tunnelWarpAngle, 90),
    frame: clamp(num(p.tunnelFrame, 100), 20, 160) / 100,
    sliceLines: p.tunnelSliceLines !== false,
  });

  const generateTunnel = (p, rng, noise, rect, pens, spacingScale) => {
    const t = tunnelParams(p);
    const spacing = t.spacing * spacingScale;
    const cx = (rect.x0 + rect.x1) / 2 + t.vpX;
    const cy = (rect.y0 + rect.y1) / 2 + t.vpY;
    const halfW = ((rect.x1 - rect.x0) / 2) * t.frame;
    const halfH = ((rect.y1 - rect.y0) / 2) * t.frame;
    const pageCx = (rect.x0 + rect.x1) / 2;
    const pageCy = (rect.y0 + rect.y1) / 2;
    const warpDir = t.warpAngle * DEG;
    // Slice k in [0..N]: scale falls from 1 (page) to depth (far end), spaced in true perspective depth.
    const slices = [];
    for (let k = 0; k <= t.slices; k++) {
      const u = Math.pow(k / t.slices, t.perspective);
      const scale = 1 / (1 + u * (1 / t.depth - 1));
      // g runs 0 at the page to 1 at the far end: how far the slice centre has travelled to the vanishing point.
      const g = (1 - scale) / Math.max(1e-6, 1 - t.depth);
      const bend = t.warp * Math.pow(u, 1.6) * (t.warpWaves > 0 ? Math.cos(TAU * t.warpWaves * u * 0.5) : 1);
      const vx = cx + Math.cos(warpDir) * bend;
      const vy = cy + Math.sin(warpDir) * bend;
      slices.push({ scale, cx: pageCx + (vx - pageCx) * g, cy: pageCy + (vy - pageCy) * g });
    }
    const corner = (s, i) => ({
      x: s.cx + (i === 0 || i === 3 ? -halfW : halfW) * s.scale,
      y: s.cy + (i < 2 ? -halfH : halfH) * s.scale,
    });
    // Walls: 0 top (corners 0-1), 1 right (1-2), 2 bottom (2-3), 3 left (3-0).
    const wallEdge = (s, w) => [corner(s, w), corner(s, (w + 1) % 4)];
    const paths = [];
    const jitter = [];
    for (let w = 0; w < 4; w++) {
      const a = rng ? rng.nextFloat() * TAU : w * 1.7;
      jitter.push({ x: Math.cos(a) * t.misreg, y: Math.sin(a) * t.misreg });
    }
    const reach = Math.hypot(halfW, halfH) * 2 + 400;
    for (let w = 0; w < 4; w++) {
      const penId = pens.length > 1 ? pens[w % pens.length].id : null;
      const ang = (t.angle + w * t.angleStep) * DEG;
      const dx = Math.cos(ang);
      const dy = Math.sin(ang);
      const nx = -dy;
      const ny = dx;
      for (let j = 0; j < t.slices; j++) {
        const [a0, a1] = wallEdge(slices[j], w);
        const [b0, b1] = wallEdge(slices[j + 1], w);
        const quad = [a0, a1, b1, b0];
        const lines = [];
        if (t.style === 'depth') {
          // Rays that converge on the vanishing point: connect matching points along the near and far edges.
          const len = Math.hypot(a1.x - a0.x, a1.y - a0.y);
          const n = Math.max(1, Math.round(len / (spacing * Math.max(0.3, slices[j].scale))));
          for (let i = 0; i <= n; i++) {
            const f = i / n;
            lines.push([
              { x: a0.x + (a1.x - a0.x) * f, y: a0.y + (a1.y - a0.y) * f },
              { x: b0.x + (b1.x - b0.x) * f, y: b0.y + (b1.y - b0.y) * f },
            ]);
          }
        } else {
          let dMin = Infinity;
          let dMax = -Infinity;
          quad.forEach((q) => { const d = q.x * nx + q.y * ny; if (d < dMin) dMin = d; if (d > dMax) dMax = d; });
          const kMin = Math.ceil(dMin / spacing);
          const kMax = Math.floor(dMax / spacing);
          for (let k = kMin; k <= kMax; k++) {
            const d = k * spacing;
            const o = { x: nx * d, y: ny * d };
            lines.push([{ x: o.x - dx * reach, y: o.y - dy * reach }, { x: o.x + dx * reach, y: o.y + dy * reach }]);
          }
        }
        lines.forEach(([la, lb], li) => {
          const hit = clipToConvex(la, lb, quad);
          if (!hit) return;
          const q0 = { x: la.x + (lb.x - la.x) * hit[0] + jitter[w].x, y: la.y + (lb.y - la.y) * hit[0] + jitter[w].y };
          const q1 = { x: la.x + (lb.x - la.x) * hit[1] + jitter[w].x, y: la.y + (lb.y - la.y) * hit[1] + jitter[w].y };
          const { runs } = clipPolyline([q0, q1], rect, false);
          runs.forEach((run) => {
            if (run.length < 2) return;
            run.meta = { algorithm: 'moire', kind: 'wall', wall: w, slice: j, line: li, ...(penId ? { penId } : {}) };
            paths.push(run);
          });
        });
      }
    }
    if (t.sliceLines) {
      const penId = pens.length > 0 ? pens[0].id : null;
      for (let k = 0; k <= t.slices; k++) {
        const pts = [0, 1, 2, 3, 0].map((i) => corner(slices[k], i));
        const { runs, closed } = clipPolyline(pts, rect, true);
        runs.forEach((run) => {
          if (run.length < 2) return;
          run.meta = { algorithm: 'moire', kind: 'slice', slice: k, ...(closed ? { closed: true } : {}), ...(pens.length > 1 && penId ? { penId } : {}) };
          paths.push(run);
        });
      }
    }
    return paths;
  };
  // ---- end w3-gen-e ----------------------------------------------------------------------------

  const generate = (params = {}, rng, noise, bounds = {}) => {
    const p = params || {};
    const width = num(bounds.width, 297);
    const height = num(bounds.height, 210);
    const inset = bounds.truncate ? num(bounds.m, 0) : 0;
    const rect = { x0: inset, y0: inset, x1: width - inset, y1: height - inset };
    const pageCx = width / 2;
    const pageCy = height / 2;
    /* w3-gen-e */
    if (p.moireMode === 'tunnel') {
      const tunnelPens = p.fieldPens === false ? [] : resolvePens();
      const seedRng = () => (Vectura.SeededRNG ? new Vectura.SeededRNG(num(p.seed, 0) + 77) : null);
      let result = generateTunnel(p, seedRng(), noise, rect, tunnelPens, 1);
      let tunnelNotice = null;
      if (result.length > MAX_TUNNEL_LINES) {
        const factor = (result.length / MAX_TUNNEL_LINES) * 1.1;
        const spacing = clamp(num(p.tunnelSpacing, 2.2), 0.4, 20) * factor;
        result = generateTunnel(p, seedRng(), noise, rect, tunnelPens, factor);
        tunnelNotice = {
          control: 'tunnelSpacing',
          message: `The tunnel would draw too many hatch lines; spacing widened to ${spacing.toFixed(1)} mm. Raise Hatch Spacing or lower Slices.`,
        };
      }
      if (tunnelNotice) Object.defineProperty(result, 'notice', { value: tunnelNotice, enumerable: false, configurable: true, writable: true });
      return result;
    }
    /* end w3-gen-e */
    const fields = Math.round(clamp(num(p.fieldCount, 2), 1, 4));
    const circles = p.lineType === 'circles';
    let spacing = clamp(num(p.spacing, 3), 0.2, 40);
    const spacingStep = num(p.spacingStep, 0) / 100;
    const baseAngle = num(p.angle, 0);
    const angleStep = num(p.angleStep, 4);
    const warpAmp = clamp(num(p.warpAmp, 5), 0, 100);
    const warpFreq = clamp(num(p.warpFreq, 3), 0, 60);
    const phaseStep = num(p.phaseStep, 90);
    const shift = num(p.circleShift, 14);
    /* w4-creative (batch d) */
    const wave = WAVES[p.warpWave] || WAVES.sine;
    const falloff = clamp(num(p.warpFalloff, 0), -100, 100) / 100;
    const lineJitter = clamp(num(p.lineJitter, 0), 0, 100) / 100;
    const dashLen = clamp(num(p.dashLength, 0), 0, 60);
    const dashGap = clamp(num(p.dashGap, 1.5), 0.1, 60);
    const discClip = p.clipShape === 'circle';
    const clipR = clamp(num(p.clipRadius, 90), 5, 400);
    const jitterSeed = Math.round(num(p.seed, 0)) + 4049;
    const offX = num(p.centerX, 0);
    const offY = num(p.centerY, 0);
    /* end w4-creative (batch d) */

    // Budget: widen the spacing so the total line count fits, and say which control to change.
    let notice = null;
    const want = estimateLines({ ...p, spacing }, width, height);
    if (want > MAX_LINES) {
      const factor = want / MAX_LINES;
      spacing *= factor;
      notice = {
        control: 'spacing',
        message: `Moire would draw ${want} lines; spacing widened to ${spacing.toFixed(1)} mm. Raise Line Spacing or lower Fields.`,
      };
    }

    const NoiseRack = Vectura.NoiseRack;
    const noiseLayers = (Array.isArray(p.noises) ? p.noises : []).filter((layer) => layer && layer.enabled !== false);
    const rack = noiseLayers.length && NoiseRack && noise ? NoiseRack.createEvaluator({ noise, seed: p.seed ?? 0 }) : null;
    const maxAmp = noiseLayers.reduce((sum, layer) => sum + Math.abs(layer.amplitude ?? 0), 0) || 1;
    const noiseAt = (x, y, phaseShiftMm) => {
      if (!rack) return 0;
      let combined;
      const meta = { worldX: x, worldY: y };
      for (let i = 0; i < noiseLayers.length; i++) {
        const layer = noiseLayers[i];
        const v = rack.sampleScalar(x + phaseShiftMm, y, layer, meta) * (layer.amplitude ?? 1);
        combined = combined === undefined ? v : NoiseRack.combineBlend({ combined, value: v, blend: layer.blend || 'add', maxAmplitude: maxAmp });
      }
      return combined ?? 0;
    };

    const pens = p.fieldPens === false ? [] : resolvePens();
    const reach = Math.hypot(width, height) / 2;
    const paths = [];
    const cx = pageCx + offX;
    const cy = pageCy + offY;
    // Warp strength at (x, y): 1 everywhere at falloff 0; >0 fades outward, <0 fades inward.
    const fall = (x, y) => {
      if (falloff === 0) return 1;
      const r = Math.min(1, Math.hypot(x - cx, y - cy) / reach);
      return falloff > 0 ? 1 - falloff * r : 1 + falloff * (1 - r);
    };
    const jit = (f, k, fieldSpacing) => (lineJitter > 0 ? (hash01(jitterSeed, f, k) - 0.5) * lineJitter * fieldSpacing : 0);

    for (let f = 0; f < fields; f++) {
      const angle = (baseAngle + f * angleStep) * DEG;
      const fieldSpacing = Math.max(0.2, spacing * (1 + f * spacingStep));
      const phase = (f * phaseStep) * DEG; // radians
      const phaseFrac = ((f * phaseStep) / 360);
      const noiseShift = phaseFrac * 100;
      const penId = pens.length > 1 ? pens[f % pens.length].id : null;
      const dirX = Math.cos(angle);
      const dirY = Math.sin(angle);
      const nx = -dirY;
      const ny = dirX;
      const push = (pts, closed, lineIndex) => {
        let { runs, closed: stillClosed } = clipPolyline(pts, rect, closed);
        if (discClip) {
          const out = [];
          let whole = true;
          runs.forEach((r) => { const c = clipToDisc(r, pageCx, pageCy, clipR); if (!c.whole) whole = false; c.runs.forEach((q) => out.push(q)); });
          runs = out;
          stillClosed = stillClosed && whole && runs.length === 1;
        }
        if (dashLen > 0) {
          runs = runs.flatMap((r) => dashPolyline(r, dashLen, dashGap));
          stillClosed = false;
        }
        runs.forEach((run) => {
          if (run.length < 2) return;
          const meta = { algorithm: 'moire', field: f, line: lineIndex };
          if (penId) meta.penId = penId;
          if (stillClosed) meta.closed = true;
          run.meta = meta;
          paths.push(run);
        });
      };

      if (!circles) {
        const wavelength = warpFreq > 0 ? 100 / warpFreq : 100;
        const step = clamp(wavelength / 24, 0.6, 4);
        const count = Math.ceil(reach / fieldSpacing) + 1;
        const lineShift = phaseFrac * fieldSpacing;
        for (let k = -count; k <= count; k++) {
          const off = k * fieldSpacing + lineShift + jit(f, k, fieldSpacing);
          const pts = [];
          const n = Math.ceil((reach * 2) / step);
          for (let i = 0; i <= n; i++) {
            const t = -reach + i * step;
            const x = cx + dirX * t + nx * off;
            const y = cy + dirY * t + ny * off;
            const w = warpAmp * fall(x, y) * wave(TAU * warpFreq * t / 100 + phase) + noiseAt(x, y, noiseShift);
            pts.push({ x: x + nx * w, y: y + ny * w });
          }
          push(pts, false, k);
        }
      } else {
        const ccx = cx + dirX * shift * f;
        const ccy = cy + dirY * shift * f;
        const maxR = Math.hypot(Math.max(ccx, width - ccx), Math.max(ccy, height - ccy)) + warpAmp;
        const lobes = Math.round(warpFreq);
        const lineShift = phaseFrac * fieldSpacing;
        for (let k = 0; ; k++) {
          const radius = k * fieldSpacing + lineShift + jit(f, k, fieldSpacing);
          if (radius > maxR) break;
          if (radius <= 0.01) continue;
          const stepLen = clamp(Math.sqrt(8 * radius * 0.04), 1, 4);
          const n = Math.max(48, Math.ceil((TAU * radius) / stepLen));
          const pts = [];
          for (let i = 0; i <= n; i++) {
            const th = (i / n) * TAU;
            const bx = ccx + Math.cos(th) * radius;
            const by = ccy + Math.sin(th) * radius;
            const w = warpAmp * fall(bx, by) * wave(lobes * th + phase) + noiseAt(bx, by, noiseShift);
            pts.push({ x: ccx + Math.cos(th) * (radius + w), y: ccy + Math.sin(th) * (radius + w) });
          }
          // Close the ring exactly so the seam has no gap or kink.
          pts[pts.length - 1] = { x: pts[0].x, y: pts[0].y };
          push(pts, true, k);
        }
      }
    }
    if (notice) Object.defineProperty(paths, 'notice', { value: notice, enumerable: false, configurable: true, writable: true });
    return paths;
  };

  window.Vectura.MoireMath = { estimateLines, MAX_LINES, MAX_TUNNEL_LINES /* w3-gen-e */ };
  window.Vectura.AlgorithmRegistry.moire = {
    generate,
    /* w3-gen-e */
    tunnelWouldTrim: (p = {}) => p.moireMode === 'tunnel'
      && generateTunnel(p, null, null, { x0: 0, y0: 0, x1: 297, y1: 210 }, [], 1).length > MAX_TUNNEL_LINES,
    /* end w3-gen-e */
    formula: (p = {}) => `${Math.round(clamp(num(p.fieldCount, 2), 1, 4))} warped line fields offset by phase; the overlap interferes.`,
  };
})();
