/**
 * squiggleSpiral algorithm — "Squiggle Spiral".
 *
 * One continuous Archimedean spiral whose line carries a sine squiggle perpendicular to the
 * path. The squiggle amplitude follows a tone field: darker = bigger squiggle. The tone comes
 * from a picture (Vectura.ImageSource, the same picture pipeline as Weave and Dotscreen; the
 * built-in shaded sphere when none is chosen), from a radial ramp, or from smooth noise.
 *
 * The line is sampled by arc length at a fixed number of samples per squiggle (so the sine is
 * always smooth), the output is one path, and the engine's universal Curves fit turns the
 * dense samples into bezier anchors. A point budget keeps extreme settings bounded; when it
 * trips, `getNotice()` names the controls to change (the panel shows it as a hint).
 */
(() => {
  const Vectura = (window.Vectura = window.Vectura || {});
  window.Vectura.AlgorithmRegistry = window.Vectura.AlgorithmRegistry || {};

  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  const finite = (v, d) => (Number.isFinite(Number(v)) ? Number(v) : d);
  const TAU = Math.PI * 2;

  // Hard cap on emitted points for one layer (a few MB of path data). Kept well under the
  // sizes where regeneration or the SVG export becomes sluggish.
  const MAX_POINTS = 400000;
  const MIN_SAMPLES_PER_SQUIGGLE = 6;

  // Resolve every derived quantity from params + page bounds. Pure: the generator and the
  // panel hint both use it, so the message can never disagree with what was drawn.
  const plan = (p, bounds) => {
    const m = finite(bounds.m, 0);
    const dW = finite(bounds.dW, finite(bounds.width, 210) - m * 2);
    const dH = finite(bounds.dH, finite(bounds.height, 297) - m * 2);
    const spacing = clamp(finite(p.spacing, 3), 0.3, 40);
    const startRadius = clamp(finite(p.startRadius, 2), 0, 200);
    const maxAmp = Math.max(0, finite(p.maxAmplitude, 1.4));
    const minAmp = clamp(finite(p.minAmplitude, 0), 0, maxAmp);
    const cx = m + (dW * clamp(finite(p.centerX, 50), 0, 100)) / 100;
    const cy = m + (dH * clamp(finite(p.centerY, 50), 0, 100)) / 100;
    // w4-creative: shape family, aspect and rotation of the base spiral.
    const shape = ['circle', 'square', 'rose'].includes(p.spiralShape) ? p.spiralShape : 'circle';
    const aspect = clamp(finite(p.spiralAspect, 1), 0.2, 1);
    const rotation = (finite(p.spiralRotation, 0) * Math.PI) / 180;
    const lobes = clamp(Math.round(finite(p.roseLobes, 5)), 2, 16);
    const roseDepth = clamp(finite(p.roseDepth, 0.25), 0, 0.6);
    const extent = clamp(finite(p.spiralExtent, 100), 5, 100) / 100;
    const wobble = clamp(finite(p.wobble, 0), 0, 10);
    const plain = shape === 'circle' && aspect === 1;
    // Radius factor of the base outline at polar angle t (1 = circle).
    const shapeFactor = (t) => {
      if (shape === 'square') return 1 / Math.max(Math.abs(Math.cos(t)), Math.abs(Math.sin(t)));
      if (shape === 'rose') return 1 + roseDepth * Math.cos(lobes * t);
      return 1;
    };
    // Unit-radius outline -> page offset (shape, aspect squash, rotation).
    const cr = Math.cos(rotation);
    const sr = Math.sin(rotation);
    const outline = (t, rr) => {
      const f = rr * shapeFactor(t);
      const ux = Math.cos(t) * f;
      const uy = Math.sin(t) * f * aspect;
      return [ux * cr - uy * sr, ux * sr + uy * cr];
    };
    // The spiral stops where the nearest page edge (less the squiggle) would be crossed.
    let edge = Math.min(cx - m, m + dW - cx, cy - m, m + dH - cy);
    if (!plain || rotation !== 0) {
      // Largest unit outline reach toward each page side.
      let ex0 = 0; let ex1 = 0; let ey0 = 0; let ey1 = 0;
      for (let i = 0; i < 720; i++) {
        const [ox, oy] = outline((i / 720) * TAU, 1);
        ex0 = Math.max(ex0, -ox); ex1 = Math.max(ex1, ox); ey0 = Math.max(ey0, -oy); ey1 = Math.max(ey1, oy);
      }
      edge = Math.min((cx - m) / Math.max(1e-6, ex0), (m + dW - cx) / Math.max(1e-6, ex1), (cy - m) / Math.max(1e-6, ey0), (m + dH - cy) / Math.max(1e-6, ey1));
    }
    let maxR = Math.max(startRadius + spacing, edge - maxAmp - wobble);
    if (extent < 1) maxR = Math.max(startRadius + spacing, startRadius + (maxR - startRadius) * extent);
    const turns = (maxR - startRadius) / spacing;
    const k = spacing / TAU; // dr/dtheta
    const thetaMax = turns * TAU;
    // Arc length of r = r0 + k*theta (closed form).
    const arc = (theta) => {
      const r = startRadius + k * theta;
      const f = (rr) => 0.5 * (rr * Math.sqrt(rr * rr + k * k) + k * k * Math.asinh(rr / k)) / k;
      return f(r) - f(startRadius);
    };
    const length = arc(thetaMax);
    const squiggles = maxAmp > 0;
    const freqRequested = clamp(finite(p.frequency, 4), 0.2, 40); // squiggles per cm
    const detailRequested = clamp(Math.round(finite(p.detail, 16)), MIN_SAMPLES_PER_SQUIGGLE, 48);
    let freq = freqRequested;
    let detail = detailRequested;
    let samplesPerMm = squiggles ? (freq / 10) * detail : 1;
    let notice = null;
    if (squiggles && length * samplesPerMm > MAX_POINTS) {
      // 1) drop the samples per squiggle toward the smoothness floor, 2) lower the frequency.
      detail = Math.max(MIN_SAMPLES_PER_SQUIGGLE, Math.floor(MAX_POINTS / (length * (freq / 10))));
      samplesPerMm = (freq / 10) * detail;
      if (length * samplesPerMm > MAX_POINTS) {
        freq = (MAX_POINTS / (length * detail)) * 10;
        samplesPerMm = (freq / 10) * detail;
      }
      notice = {
        severity: 'warn',
        controls: ['spacing', 'frequency', 'detail'],
        message: freq < freqRequested - 1e-9
          ? `Too many points: Squiggle Frequency was lowered from ${freqRequested.toFixed(1)} to ${freq.toFixed(1)} per cm to stay under ${MAX_POINTS.toLocaleString('en-US')} points. Raise Spacing or lower Squiggle Frequency to remove this limit.`
          : `Too many points: Squiggle Detail was lowered from ${detailRequested} to ${detail} samples per squiggle to stay under ${MAX_POINTS.toLocaleString('en-US')} points. Raise Spacing or lower Squiggle Frequency to remove this limit.`,
      };
    }
    const wavelength = squiggles ? 10 / freq : 0;
    const ds = squiggles ? wavelength / detail : Math.max(1, (length / MAX_POINTS) * 1.02);
    return {
      cx, cy, spacing, startRadius, maxAmp, minAmp, maxR, turns, k, thetaMax, length, plain, outline, wobble, rotation,
      freq, detail, wavelength, ds, notice, m, dW, dH, estimatedPoints: Math.ceil(length / ds),
    };
  };

  const boundsFromApp = () => {
    const V = window.Vectura || {};
    const profile = V.appInstance && V.appInstance.engine && V.appInstance.engine.currentProfile;
    const width = (profile && profile.width) || 210;
    const height = (profile && profile.height) || 297;
    const m = finite(V.SETTINGS && V.SETTINGS.margin, 20);
    return { width, height, m, dW: width - m * 2, dH: height - m * 2 };
  };

  window.Vectura.AlgorithmRegistry.squiggleSpiral = {
    generate: (p, rng, noise, bounds) => {
      const IS = Vectura.ImageSource;
      const source = ['image', 'radial', 'noise'].includes(p.amplitudeSource) ? p.amplitudeSource : 'image';
      const pl = plan(p, bounds);
      const { cx, cy, k, startRadius, thetaMax, maxAmp, minAmp, ds, wavelength, plain, outline, wobble, rotation } = pl;
      const wave = ['sine', 'triangle', 'square', 'saw'].includes(p.squiggleWave) ? p.squiggleWave : 'sine';
      // Squiggle waveform of the running phase, in -1..1.
      const waveAt = (ph) => {
        if (wave === 'triangle') return (2 / Math.PI) * Math.asin(Math.sin(ph));
        if (wave === 'square') return clamp(Math.sin(ph) * 3, -1, 1);
        if (wave === 'saw') { const u = ph / TAU; return (u - Math.floor(u)) * 2 - 1; }
        return Math.sin(ph);
      };
      const wobbleSeed = finite(p.noiseSeed, 0) * 11.3 + 5.1;
      const general = !plain || rotation !== 0 || wobble > 0;
      // Base spiral point at angle t (general shapes; the plain circle keeps the closed form below).
      const basePos = (t) => {
        let rr = startRadius + k * t;
        if (wobble > 0 && noise && noise.noise2D) rr += wobble * noise.noise2D(Math.cos(t) * 0.9 + wobbleSeed, Math.sin(t) * 0.9 + rr * 0.04);
        const [ox, oy] = outline(t, rr);
        return [cx + ox, cy + oy];
      };

      // Tone sampler: returns coverage 0..1 (1 = darkest = biggest squiggle) at a page point.
      let coverageAt;
      if (source === 'image' && IS) {
        IS.ensure(p, () => { try { Vectura.appInstance && Vectura.appInstance.regen && Vectura.appInstance.regen(); } catch (e) { /* headless */ } });
        const luma = IS.resolveLuma(p);
        const aspect = IS.aspect(p);
        let rectW = pl.dW;
        let rectH = pl.dW / aspect;
        if (rectH > pl.dH) { rectH = pl.dH; rectW = pl.dH * aspect; }
        const x0 = pl.m + pl.dW / 2 - rectW / 2;
        const y0 = pl.m + pl.dH / 2 - rectH / 2;
        coverageAt = (x, y) => {
          const u = (x - x0) / rectW;
          const v = (y - y0) / rectH;
          if (u < 0 || u > 1 || v < 0 || v > 1) return 0; // outside the picture = paper white
          return 1 - luma(u, v);
        };
      } else if (source === 'noise') {
        const scale = clamp(finite(p.noiseScale, 0.03), 0.002, 0.5);
        const phase = finite(p.noiseSeed, 0) * 37.7;
        coverageAt = (x, y) => {
          const n = noise && noise.noise2D ? noise.noise2D(x * scale + phase, y * scale - phase) : 0;
          return 1 - IS.adjust(1 - clamp(0.5 + 0.5 * n, 0, 1), p);
        };
      } else {
        const span = Math.max(1e-6, pl.maxR - startRadius);
        coverageAt = (x, y) => {
          const t = clamp((Math.hypot(x - cx, y - cy) - startRadius) / span, 0, 1);
          return 1 - IS.adjust(1 - t, p);
        };
      }

      const path = [];
      const maxSteps = Math.ceil(MAX_POINTS * 1.25) + 1000;
      const maxDTheta = TAU / 48; // keeps the tight centre round even with a tiny sample step
      let theta = 0;
      let phase = 0;
      for (let i = 0; i < maxSteps; i++) {
        const last = theta >= thetaMax;
        const t = last ? thetaMax : theta;
        const r = startRadius + k * t;
        const c = Math.cos(t);
        const s = Math.sin(t);
        let bx = cx + c * r;
        let by = cy + s * r;
        let tx = k * c - r * s;
        let ty = k * s + r * c;
        let speed = Math.hypot(k, r) || 1; // |d(position)/d(theta)| of the base spiral
        if (general) {
          const h = 1e-4;
          const b0 = basePos(t);
          const b1 = basePos(t + h);
          bx = b0[0];
          by = b0[1];
          tx = (b1[0] - b0[0]) / h;
          ty = (b1[1] - b0[1]) / h;
          speed = Math.hypot(tx, ty) || 1;
        }
        let x = bx;
        let y = by;
        if (maxAmp > 0) {
          const tl = Math.hypot(tx, ty) || 1;
          const cov = clamp(coverageAt(bx, by), 0, 1);
          const amp = minAmp + (maxAmp - minAmp) * cov;
          const off = amp * (wave === 'sine' ? Math.sin(phase) : waveAt(phase));
          x = bx + (ty / tl) * off;
          y = by - (tx / tl) * off;
        }
        path.push({ x, y });
        if (last) break;
        const dTheta = Math.min(ds / speed, maxDTheta);
        theta += dTheta;
        if (wavelength > 0) phase += (TAU * dTheta * speed) / wavelength;
      }
      path.meta = {
        algorithm: 'squiggleSpiral',
        ...(p.curves === true ? {} : { straight: true }),
      };
      return [path];
    },
    getNotice: (p, bounds) => plan(p || {}, bounds || boundsFromApp()).notice,
    noticeForParams: (p) => plan(p || {}, boundsFromApp()).notice,
    plan,
    MAX_POINTS,
    formula: (p) => `r = ${p.startRadius ?? 2} + θ · ${p.spacing ?? 3} / 2π\noffset = amp(tone) · sin(2π · s / λ) along the normal`,
  };
})();
