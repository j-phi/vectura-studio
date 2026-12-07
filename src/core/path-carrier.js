/**
 * Path carrier — a periodic wave carried along a path (the "squiggle").
 *
 * The carrier offsets each point of a path by `amp(x, y) * wave(phase)`, where the phase runs
 * with ARC LENGTH (one period per `wavelength` mm) and the offset is along the path normal
 * (or radially away from a centre). The amplitude envelope is a caller function that returns a
 * coverage 0..1 at a page point; the amplitude is `minAmp + (maxAmp - minAmp) * coverage`.
 *
 *   AlgorithmUtils.applyCarrier(path, carrier, envelopeFn) -> new path (points 1:1 when resample=false)
 *   AlgorithmUtils.planCarrier({ length, wavelength, detail }) -> point-budget plan
 *
 * carrier: { wave: 'sine'|'triangle'|'square'|'saw', wavelength (mm), detail (samples per period),
 *            direction: 'normal'|'radial', center: {x, y} (radial only), phase (degrees),
 *            maxAmp, minAmp (mm), resample (default true: resample the path to wavelength / detail),
 *            arc (optional, resample=false only: the arc length at each point, when the caller knows
 *            the true curve length better than the polyline chords) }
 *
 * Any algorithm that emits polylines can use it (Spiral does; Wavetable, Rings and Moire can).
 * The envelope must read shared sources only (image, ramps, the Noise Rack): no private noise.
 */
(() => {
  const Vectura = (window.Vectura = window.Vectura || {});
  const utils = (Vectura.AlgorithmUtils = Vectura.AlgorithmUtils || {});
  const TAU = Math.PI * 2;
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

  const WAVES = ['sine', 'triangle', 'square', 'saw'];
  const MAX_POINTS = 400000;
  const MIN_DETAIL = 6;
  const MAX_DETAIL = 48;

  // Carrier waveform of a running phase (radians), in -1..1.
  const waveFn = (wave) => {
    if (wave === 'triangle') return (ph) => (2 / Math.PI) * Math.asin(Math.sin(ph));
    if (wave === 'square') return (ph) => clamp(Math.sin(ph) * 3, -1, 1);
    if (wave === 'saw') return (ph) => { const u = ph / TAU; return (u - Math.floor(u)) * 2 - 1; };
    return Math.sin;
  };

  // Keep `length / ds` under the point budget: first drop the samples per period toward the
  // smoothness floor, then lengthen the wavelength. `notice` says which knob moved.
  const planCarrier = ({ length, wavelength, detail, maxPoints = MAX_POINTS }) => {
    const wlRequested = Math.max(0.05, Number(wavelength) || 2.5);
    const detailRequested = clamp(Math.round(Number(detail) || 16), MIN_DETAIL, MAX_DETAIL);
    let wl = wlRequested;
    let det = detailRequested;
    let limited = null;
    const len = Math.max(0, Number(length) || 0);
    if (len * (det / wl) > maxPoints) {
      det = Math.max(MIN_DETAIL, Math.floor((maxPoints * wl) / len));
      limited = 'detail';
      if (len * (det / wl) > maxPoints) {
        wl = (len * det) / maxPoints;
        limited = 'wavelength';
      }
    }
    return {
      wavelength: wl, detail: det, ds: wl / det, limited,
      wavelengthRequested: wlRequested, detailRequested, maxPoints,
      estimatedPoints: Math.ceil(len / (wl / det)),
    };
  };

  // Uniform arc-length resample of a polyline (keeps both ends).
  const resampleByArc = (path, ds) => {
    if (!Array.isArray(path) || path.length < 2 || !(ds > 0)) return (path || []).map((pt) => ({ x: pt.x, y: pt.y }));
    const out = [{ x: path[0].x, y: path[0].y }];
    let carry = 0;
    for (let i = 1; i < path.length; i++) {
      const a = path[i - 1];
      const b = path[i];
      const seg = Math.hypot(b.x - a.x, b.y - a.y);
      let d = ds - carry;
      while (d <= seg) {
        const t = d / seg;
        out.push({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
        d += ds;
      }
      carry = seg - (d - ds);
    }
    const last = path[path.length - 1];
    const tail = out[out.length - 1];
    if (Math.hypot(last.x - tail.x, last.y - tail.y) > 1e-9) out.push({ x: last.x, y: last.y });
    return out;
  };

  const applyCarrier = (path, carrier = {}, envelopeFn = null) => {
    const maxAmp = Math.max(0, Number(carrier.maxAmp) || 0);
    const minAmp = clamp(Number(carrier.minAmp) || 0, 0, maxAmp);
    const wavelength = Math.max(0.05, Number(carrier.wavelength) || 2.5);
    const detail = clamp(Math.round(Number(carrier.detail) || 16), MIN_DETAIL, MAX_DETAIL);
    const base = carrier.resample === false ? path : resampleByArc(path, wavelength / detail);
    const n = (base || []).length;
    const out = new Array(n);
    if (!n) return [];
    const wave = WAVES.includes(carrier.wave) ? carrier.wave : 'sine';
    const fn = waveFn(wave);
    const radial = carrier.direction === 'radial' && carrier.center;
    const phase0 = ((Number(carrier.phase) || 0) * Math.PI) / 180;
    const k = TAU / wavelength;
    const arc = carrier.resample === false && Array.isArray(carrier.arc) && carrier.arc.length === n ? carrier.arc : null;
    let s = 0;
    for (let i = 0; i < n; i++) {
      const pt = base[i];
      if (arc) s = arc[i];
      else if (i > 0) s += Math.hypot(pt.x - base[i - 1].x, pt.y - base[i - 1].y);
      let nx;
      let ny;
      if (radial) {
        const dx = pt.x - carrier.center.x;
        const dy = pt.y - carrier.center.y;
        const dl = Math.hypot(dx, dy) || 1;
        nx = dx / dl;
        ny = dy / dl;
      } else {
        // Tangent by central difference; normal = tangent turned a quarter clockwise (x: +ty, y: -tx).
        const a = base[Math.max(0, i - 1)];
        const b = base[Math.min(n - 1, i + 1)];
        const tx = b.x - a.x;
        const ty = b.y - a.y;
        const tl = Math.hypot(tx, ty) || 1;
        nx = ty / tl;
        ny = -tx / tl;
      }
      const cov = envelopeFn ? clamp(Number(envelopeFn(pt.x, pt.y, i, s)) || 0, 0, 1) : 1;
      const off = (minAmp + (maxAmp - minAmp) * cov) * fn(s * k + phase0);
      out[i] = { x: pt.x + nx * off, y: pt.y + ny * off };
    }
    return out;
  };

  utils.applyCarrier = applyCarrier;
  utils.planCarrier = planCarrier;
  utils.resampleByArc = resampleByArc;
  Vectura.PathCarrier = { applyCarrier, planCarrier, resampleByArc, waveFn, WAVES, MAX_POINTS, MIN_DETAIL, MAX_DETAIL };
})();
