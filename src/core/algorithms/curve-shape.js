/**
 * Curve Shape algorithm: parametric star, heart and rose outlines (wave 2, workflow lane).
 *
 * Placed from the Shape tool flyout (it rides the algorithm-draw gesture, so the drag rectangle
 * sets the layer's size), and fully editable afterwards from the layer's controls.
 *
 *   star   exact straight edges (one closed path, meta.straight); Points and Inner Radius
 *   heart  the classic heart curve, sampled densely and fitted to beziers by the Curves option
 *   rose   r = cos(k * theta), k = Petals / Denominator, sampled and fitted the same way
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

  const outline = (p) => {
    switch (p.kind) {
      case 'heart': return { pts: heartPoints(p), straight: false };
      case 'rose': return { pts: rosePoints(p), straight: false };
      case 'star':
      default: return { pts: starPoints(p), straight: true };
    }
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
    return `Star with ${Math.round(num(p.points, 5))} points, inner radius ${num(p.innerRatio, 0.4)} of outer.`;
  };

  Vectura.CurveShapeMath = { starPoints, heartPoints, rosePoints, outline };
  Vectura.AlgorithmRegistry.curveShape = { generate, formula };
})();
