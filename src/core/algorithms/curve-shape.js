/**
 * Curve Shape algorithm: parametric star, heart and rose outlines (wave 2, workflow lane).
 *
 * Placed from the Shape tool flyout (it rides the algorithm-draw gesture, so the drag rectangle
 * sets the layer's size), and fully editable afterwards from the layer's controls.
 *
 *   star   exact straight edges (one closed path, meta.straight); Points and Inner Radius
 *   heart  the classic heart curve, sampled densely and fitted to beziers by the Curves option
 *   rose   r = cos(k * theta), k = Petals / Denominator, sampled and fitted the same way
 *   polygon / gear   exact straight edges (Points = sides / teeth, Tooth Depth)
 *   superformula     Gielis r(t) with m, n1, n2, n3 (flowers, starfish, squircles)
 *
 * w4-creative: one motif, then systematically repeated and modulated: Corner Roundness, Echo
 * (count, end size, twist, drift, morph, one continuous spiral line), Ring array (count, radius,
 * orient), Ripple and seeded Wobble along the outline, per-copy Jitter, Aspect and Skew.
 * With every new control at its default the original single-outline code path runs unchanged.
 *
 * Spiral, Spirograph and Lissajous shapes are the existing generators of the same names; the Shape
 * flyout places those through the same gesture (see src/ui/shell/shape-flyout.js).
 */
(() => {
  const Vectura = (window.Vectura = window.Vectura || {});
  Vectura.AlgorithmRegistry = Vectura.AlgorithmRegistry || {};

  const TAU = Math.PI * 2;
  const num = (value, fallback) => (Number.isFinite(Number(value)) ? Number(value) : fallback);
  const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
  const gcd = (a, b) => (b ? gcd(b, a % b) : Math.abs(a));

  // Unit-radius outlines centered on (0,0), y down, pointing up.
  const starPoints = (p) => {
    const n = Math.round(clamp(num(p.points, 5), 3, 24));
    const inner = clamp(num(p.innerRatio, 0.4), 0.05, 0.98);
    const pts = [];
    for (let i = 0; i < n * 2; i++) {
      const a = -Math.PI / 2 + (i * Math.PI) / n;
      const r = i % 2 === 0 ? 1 : inner;
      pts.push({ x: Math.cos(a) * r, y: Math.sin(a) * r });
    }
    pts.push({ ...pts[0] });
    return pts;
  };

  const heartPoints = (p) => {
    const width = clamp(num(p.heartWidth, 100), 40, 160) / 100;
    const count = 360;
    const pts = [];
    for (let i = 0; i < count; i++) {
      const t = (i / count) * TAU;
      const x = 16 * Math.pow(Math.sin(t), 3);
      const y = -(13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t));
      // The raw curve spans x in [-16,16], y in [-12,17] (y down after the flip); normalize to a unit box and center it on y = 2.5.
      pts.push({ x: (x / 17) * width, y: (y - 2.5) / 17 });
    }
    pts.push({ ...pts[0] });
    return pts;
  };

  const rosePoints = (p) => {
    const n = Math.round(clamp(num(p.petals, 5), 1, 12));
    const d = Math.round(clamp(num(p.petalDenominator, 1), 1, 8));
    const g = gcd(n, d) || 1;
    const nn = n / g;
    const dd = d / g;
    // r = cos((n/d) theta) closes after d*pi when n*d is odd, else d*2*pi.
    const period = (nn * dd) % 2 === 1 ? Math.PI * dd : TAU * dd;
    const count = clamp(Math.round(120 * Math.max(nn, 2) * dd), 360, 1800);
    const pts = [];
    for (let i = 0; i < count; i++) {
      const th = (i / count) * period;
      const r = Math.cos((nn / dd) * th);
      pts.push({ x: Math.sin(th) * r, y: -Math.cos(th) * r });
    }
    pts.push({ ...pts[0] });
    return pts;
  };

  // ---- w4-creative: more parametric kinds ----------------------------------------------------

  const polygonPoints = (p) => {
    const n = Math.round(clamp(num(p.points, 5), 3, 24));
    const pts = [];
    for (let i = 0; i < n; i++) {
      const a = -Math.PI / 2 + (i * TAU) / n;
      pts.push({ x: Math.cos(a), y: Math.sin(a) });
    }
    pts.push({ ...pts[0] });
    return pts;
  };

  // Gielis superformula r(t) = (|cos(m t / 4)|^n2 + |sin(m t / 4)|^n3)^(-1 / n1), peak scaled to 1.
  const superformulaPoints = (p) => {
    const m = clamp(num(p.sfM, 6), 0, 32);
    const n1 = clamp(num(p.sfN1, 1), 0.1, 40);
    const n2 = clamp(num(p.sfN2, 7), 0.1, 40);
    const n3 = clamp(num(p.sfN3, 8), 0.1, 40);
    const count = 720;
    const raw = [];
    let peak = 0;
    for (let i = 0; i < count; i++) {
      const t = (i / count) * TAU;
      const base = Math.max(1e-12, Math.pow(Math.abs(Math.cos((m * t) / 4)), n2) + Math.pow(Math.abs(Math.sin((m * t) / 4)), n3));
      let r = Math.pow(base, -1 / n1);
      if (!Number.isFinite(r)) r = 1e12;
      raw.push({ t, r });
      peak = Math.max(peak, r);
    }
    const pts = raw.map(({ t, r }) => ({ x: Math.sin(t) * (r / peak), y: -Math.cos(t) * (r / peak) }));
    pts.push({ ...pts[0] });
    return pts;
  };

  // Gear / cog: `points` trapezoid teeth, tips on radius 1, roots on 1 - toothDepth.
  const gearPoints = (p) => {
    const n = Math.round(clamp(num(p.points, 5), 3, 24));
    const root = 1 - clamp(num(p.toothDepth, 0.2), 0.02, 0.9);
    const pitch = TAU / n;
    const pts = [];
    const at = (a, r) => ({ x: Math.sin(a) * r, y: -Math.cos(a) * r });
    for (let k = 0; k < n; k++) {
      const a = k * pitch;
      pts.push(at(a - pitch * 0.3, root), at(a - pitch * 0.15, 1), at(a + pitch * 0.15, 1), at(a + pitch * 0.3, root));
    }
    pts.push({ ...pts[0] });
    return pts;
  };

  const outline = (p) => {
    switch (p.kind) {
      case 'heart': return { pts: heartPoints(p), straight: false };
      case 'rose': return { pts: rosePoints(p), straight: false };
      case 'polygon': return { pts: polygonPoints(p), straight: true };
      case 'superformula': return { pts: superformulaPoints(p), straight: false };
      case 'gear': return { pts: gearPoints(p), straight: true };
      case 'star':
      default: return { pts: starPoints(p), straight: true };
    }
  };

  // ---- w4-creative: repeat and modulation pipeline ---------------------------------------------

  // Round every corner of a closed polyline with a quadratic fillet (0 = sharp, 1 = edges meet mid-way).
  const roundCorners = (pts, amount) => {
    const v = pts.slice(0, -1);
    const n = v.length;
    const out = [];
    const SEG = 8;
    for (let i = 0; i < n; i++) {
      const a = v[(i - 1 + n) % n];
      const b = v[i];
      const c = v[(i + 1) % n];
      const la = Math.hypot(a.x - b.x, a.y - b.y) || 1e-9;
      const lc = Math.hypot(c.x - b.x, c.y - b.y) || 1e-9;
      const d = amount * 0.5 * Math.min(la, lc);
      const p0 = { x: b.x + ((a.x - b.x) / la) * d, y: b.y + ((a.y - b.y) / la) * d };
      const p2 = { x: b.x + ((c.x - b.x) / lc) * d, y: b.y + ((c.y - b.y) / lc) * d };
      for (let s = 0; s <= SEG; s++) {
        const t = s / SEG;
        const u = 1 - t;
        out.push({ x: u * u * p0.x + 2 * u * t * b.x + t * t * p2.x, y: u * u * p0.y + 2 * u * t * b.y + t * t * p2.y });
      }
    }
    out.push({ ...out[0] });
    return out;
  };

  // Resample a closed polyline (last point = first) to `count` points evenly spaced by arc length.
  // Returns an open list (no closing duplicate).
  const resampleClosed = (pts, count) => {
    const cum = [0];
    for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y));
    const total = cum[cum.length - 1] || 1;
    const out = [];
    let j = 1;
    for (let i = 0; i < count; i++) {
      const target = (i / count) * total;
      while (j < pts.length - 1 && cum[j] < target) j++;
      const seg = cum[j] - cum[j - 1] || 1e-12;
      const u = clamp((target - cum[j - 1]) / seg, 0, 1);
      out.push({ x: pts[j - 1].x + (pts[j].x - pts[j - 1].x) * u, y: pts[j - 1].y + (pts[j].y - pts[j - 1].y) * u });
    }
    return out;
  };

  // Small deterministic PRNG (mulberry32) keyed by the Variation seed, independent of the layer RNG.
  const prng = (seed) => {
    let a = (Math.floor(seed) >>> 0) || 1;
    return () => {
      a = (a + 0x6d2b79f5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  };
  const copySeed = (seed, k, j, salt) => Math.imul(Math.floor(seed) | 0, 73856093) ^ Math.imul(k + 1, 19349663) ^ Math.imul(j + 1, 83492791) ^ salt;

  // Creative settings, read once per generate. Every fallback equals its ALGO_DEFAULTS value.
  const readCreative = (p) => ({
    cornerRound: clamp(num(p.cornerRound, 0), 0, 1),
    echoCount: Math.round(clamp(num(p.echoCount, 1), 1, 40)),
    echoEndSize: clamp(num(p.echoEndSize, 10), 0, 300) / 100,
    echoTwist: num(p.echoTwist, 0) * (Math.PI / 180),
    echoDriftX: num(p.echoDriftX, 0),
    echoDriftY: num(p.echoDriftY, 0),
    echoMorph: clamp(num(p.echoMorph, 0), -100, 100) / 100,
    spiralPath: !!p.spiralPath,
    ringCount: Math.round(clamp(num(p.ringCount, 1), 1, 24)),
    ringRadius: clamp(num(p.ringRadius, 100), 0, 400) / 100,
    ringOrient: p.ringOrient !== false,
    rippleAmp: clamp(num(p.rippleAmp, 0), 0, 60) / 100,
    rippleFreq: Math.round(clamp(num(p.rippleFreq, 12), 1, 96)),
    wobble: clamp(num(p.wobble, 0), 0, 60) / 100,
    wobbleScale: Math.round(clamp(num(p.wobbleScale, 4), 1, 24)),
    variationSeed: num(p.variationSeed, 1),
    copyJitter: clamp(num(p.copyJitter, 0), 0, 100) / 100,
    aspect: clamp(num(p.aspect, 100), 10, 400) / 100,
    skew: clamp(num(p.skew, 0), -75, 75) * (Math.PI / 180),
  });

  // The original single-outline path (byte-identical for every pre-w4 layer and preset).
  const isPlain = (p, c) => (!p.kind || p.kind === 'star' || p.kind === 'heart' || p.kind === 'rose')
    && c.cornerRound === 0 && c.echoCount === 1 && c.ringCount === 1 && c.rippleAmp === 0 && c.wobble === 0
    && c.copyJitter === 0 && c.aspect === 1 && c.skew === 0;

  // Unit outline for echo position `t` (0 = first copy, 1 = last): Echo Morph pushes the kind's key value.
  const morphedOutline = (p, c, t) => {
    const m = c.echoMorph * t;
    let q = p;
    let cornerRound = c.cornerRound;
    let inflate = 0;
    if (m !== 0) {
      switch (p.kind) {
        case 'polygon': cornerRound = clamp(cornerRound + m, 0, 1); break;
        case 'superformula': q = { ...p, sfN1: clamp(num(p.sfN1, 1), 0.1, 40) * Math.pow(4, m) }; break;
        case 'gear': q = { ...p, toothDepth: clamp(num(p.toothDepth, 0.2) * (1 + m), 0.02, 0.9) }; break;
        case 'heart':
        case 'rose': inflate = m; break;
        case 'star':
        default: q = { ...p, innerRatio: clamp(num(p.innerRatio, 0.4) * (1 + m), 0.05, 0.98) };
      }
    }
    let { pts, straight } = outline(q);
    if (cornerRound > 0 && straight) {
      pts = roundCorners(pts, cornerRound);
      straight = false;
    }
    if (inflate !== 0) {
      // Radial power: > 1 pinches toward the centre, < 1 inflates the lobes.
      const e = Math.pow(2, -inflate);
      pts = pts.map((pt) => {
        const d = Math.hypot(pt.x, pt.y);
        if (d < 1e-12) return { ...pt };
        const s = Math.pow(d, e) / d;
        return { x: pt.x * s, y: pt.y * s };
      });
    }
    return { pts, straight };
  };

  // Ripple (sine) and seeded wobble along the outline, as a radial factor about the shape centre.
  const modulate = (pts, c, k, j) => {
    const n = pts.length;
    const f = new Array(n).fill(1);
    if (c.rippleAmp > 0) {
      for (let i = 0; i < n; i++) f[i] += c.rippleAmp * Math.sin((i / n) * TAU * c.rippleFreq);
    }
    if (c.wobble > 0) {
      const rand = prng(copySeed(c.variationSeed, k, j, 0x5bd1e995));
      const H = c.wobbleScale;
      const amps = [];
      const phases = [];
      for (let h = 1; h <= H; h++) { amps.push((0.35 + rand() * 0.65) / Math.sqrt(h)); phases.push(rand() * TAU); }
      const raw = [];
      let peak = 1e-12;
      for (let i = 0; i < n; i++) {
        let s = 0;
        for (let h = 1; h <= H; h++) s += amps[h - 1] * Math.sin((i / n) * TAU * h + phases[h - 1]);
        raw.push(s);
        peak = Math.max(peak, Math.abs(s));
      }
      for (let i = 0; i < n; i++) f[i] += c.wobble * (raw[i] / peak);
    }
    return pts.map((pt, i) => ({ x: pt.x * f[i], y: pt.y * f[i] }));
  };

  const generateCreative = (p, c, frame) => {
    const { cx, cy, r, rot } = frame;
    const K = c.echoCount;
    const J = c.ringCount;
    const copies = K * J;
    const modulated = c.rippleAmp > 0 || c.wobble > 0;
    const spiral = c.spiralPath && K > 1;
    const resample = modulated || spiral;
    // Point budget: many copies of a dense outline get fewer samples each.
    const maxPts = Math.max(48, Math.floor(300000 / copies));
    const baseCount = clamp(Math.max(360, c.rippleAmp > 0 ? c.rippleFreq * 24 : 0, c.wobble > 0 ? c.wobbleScale * 24 : 0), 48, 2400);
    const sampleCount = Math.min(baseCount, maxPts);
    const tanSkew = Math.tan(c.skew);
    const kindTag = p.kind || 'star';

    // Unit outline of echo k in ring copy j (ring copies share the shape but wobble differently).
    const unitFor = (k, j) => {
      const t = K > 1 ? k / (K - 1) : 0;
      let { pts, straight } = morphedOutline(p, c, t);
      if (resample || (!straight && pts.length > maxPts)) {
        pts = resampleClosed(pts, resample ? sampleCount : maxPts);
        if (modulated) pts = modulate(pts, c, k, j);
        pts.push({ ...pts[0] });
        straight = false;
      }
      return { pts, straight };
    };

    // Placement of echo k in ring copy j.
    const placeFor = (k, j) => {
      const t = K > 1 ? k / (K - 1) : 0;
      const ringAng = J > 1 ? rot + (j * TAU) / J : rot;
      const rr = J > 1 ? r * c.ringRadius : 0;
      let ang = rot + c.echoTwist * k + (J > 1 && c.ringOrient ? (j * TAU) / J : 0);
      let scale = 1 + (c.echoEndSize - 1) * t;
      let ox = cx + c.echoDriftX * t + Math.sin(ringAng) * rr;
      let oy = cy + c.echoDriftY * t - Math.cos(ringAng) * rr;
      if (c.copyJitter > 0) {
        const rand = prng(copySeed(c.variationSeed, k, j, 0x27d4eb2d));
        ang += (rand() - 0.5) * 2 * c.copyJitter * (Math.PI / 4);
        scale *= 1 + (rand() - 0.5) * 2 * c.copyJitter * 0.35;
        ox += (rand() - 0.5) * 2 * c.copyJitter * 0.25 * r;
        oy += (rand() - 0.5) * 2 * c.copyJitter * 0.25 * r;
      }
      return { ang, scale, ox, oy };
    };

    const apply = (q, pl) => {
      const x0 = (q.x + q.y * tanSkew) * c.aspect;
      const y0 = q.y;
      const cos = Math.cos(pl.ang);
      const sin = Math.sin(pl.ang);
      return { x: pl.ox + (x0 * cos - y0 * sin) * r * pl.scale, y: pl.oy + (x0 * sin + y0 * cos) * r * pl.scale };
    };

    const paths = [];
    for (let j = 0; j < J; j++) {
      if (spiral) {
        // One open line through every echo: outline and placement blend continuously copy to copy.
        const units = [];
        const places = [];
        for (let k = 0; k < K; k++) { units.push(unitFor(k, j).pts); places.push(placeFor(k, j)); }
        const N = units[0].length - 1;
        const line = [];
        for (let k = 0; k < K - 1; k++) {
          const A = places[k];
          const B = places[k + 1];
          for (let i = 0; i < N; i++) {
            const f = i / N;
            const qa = units[k][i];
            const qb = units[k + 1][i];
            line.push(apply({ x: qa.x + (qb.x - qa.x) * f, y: qa.y + (qb.y - qa.y) * f }, {
              ang: A.ang + (B.ang - A.ang) * f,
              scale: A.scale + (B.scale - A.scale) * f,
              ox: A.ox + (B.ox - A.ox) * f,
              oy: A.oy + (B.oy - A.oy) * f,
            }));
          }
        }
        line.push(apply(units[K - 1][0], places[K - 1]));
        line.meta = { algorithm: 'curveShape', kind: kindTag, closed: false };
        paths.push(line);
        continue;
      }
      for (let k = 0; k < K; k++) {
        const { pts, straight } = unitFor(k, j);
        const pl = placeFor(k, j);
        const path = pts.map((q) => apply(q, pl));
        path.meta = straight
          ? { algorithm: 'curveShape', kind: kindTag, straight: true, closed: true }
          : { algorithm: 'curveShape', kind: kindTag, closed: true };
        paths.push(path);
      }
    }
    return paths;
  };

  const generate = (params = {}, rng, noise, bounds = {}) => {
    const p = params || {};
    const width = num(bounds.width, 297);
    const height = num(bounds.height, 210);
    const inset = bounds.truncate ? num(bounds.m, 0) : 0;
    const cx = width / 2;
    const cy = height / 2;
    const r = ((Math.min(width, height) - inset * 2) * 0.5) * (clamp(num(p.size, 70), 5, 150) / 100);
    const rot = num(p.shapeRotation, 0) * (Math.PI / 180);
    const creative = readCreative(p);
    if (!isPlain(p, creative)) return generateCreative(p, creative, { cx, cy, r, rot });
    const cos = Math.cos(rot);
    const sin = Math.sin(rot);
    const { pts, straight } = outline(p);
    const path = pts.map((q) => ({
      x: cx + (q.x * cos - q.y * sin) * r,
      y: cy + (q.x * sin + q.y * cos) * r,
    }));
    path.meta = straight
      ? { algorithm: 'curveShape', kind: p.kind || 'star', straight: true, closed: true }
      : { algorithm: 'curveShape', kind: p.kind || 'heart', closed: true };
    return [path];
  };

  const formula = (p = {}) => {
    if (p.kind === 'heart') return 'x = 16 sin^3 t, y = 13 cos t - 5 cos 2t - 2 cos 3t - cos 4t';
    if (p.kind === 'rose') return `r = cos((${Math.round(num(p.petals, 5))} / ${Math.round(num(p.petalDenominator, 1))}) theta)`;
    if (p.kind === 'polygon') return `Regular polygon with ${Math.round(num(p.points, 5))} sides.`;
    if (p.kind === 'gear') return `Gear with ${Math.round(num(p.points, 5))} teeth, tooth depth ${num(p.toothDepth, 0.2)} of radius.`;
    if (p.kind === 'superformula') {
      const m = num(p.sfM, 6);
      return `r = (|cos(${m} t / 4)|^${num(p.sfN2, 7)} + |sin(${m} t / 4)|^${num(p.sfN3, 8)})^(-1 / ${num(p.sfN1, 1)})`;
    }
    return `Star with ${Math.round(num(p.points, 5))} points, inner radius ${num(p.innerRatio, 0.4)} of outer.`;
  };

  Vectura.CurveShapeMath = { starPoints, heartPoints, rosePoints, polygonPoints, superformulaPoints, gearPoints, outline };
  Vectura.AlgorithmRegistry.curveShape = { generate, formula };
})();
