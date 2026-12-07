/**
 * spiral algorithm definition.
 *
 * Two drawing paths share one Noise Rack:
 * - Classic (default): an Archimedean circle of `loops` turns out to the page fit, sampled by angle.
 *   Its output is unchanged by the options below while they sit at their defaults.
 * - Shaped: any of Line Spacing (pitch), a shape (square, rose, aspect, rotation, extent, centre),
 *   arc-length sampling, or the Squiggle carrier. It samples r = startR + pitch·θ/2π, fits the
 *   shape to the page edge (less the squiggle), and carries the squiggle with the shared path
 *   carrier (AlgorithmUtils.applyCarrier). Squiggle Spiral was merged into this path (v1.5.81).
 *
 * The squiggle amplitude envelope reads a picture, a radial ramp or the Noise Rack (no private
 * noise). With the Noise Rack envelope the rack shapes the squiggle and no longer bends the radius.
 */
(() => {
  const Vectura = (window.Vectura = window.Vectura || {});
  window.Vectura.AlgorithmRegistry = window.Vectura.AlgorithmRegistry || {};
  const { frac, applyPad } = window.Vectura.AlgorithmUtils;
  const TAU = Math.PI * 2;
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  const finite = (v, d) => (Number.isFinite(Number(v)) ? Number(v) : d);
  const SHAPES = ['circle', 'square', 'rose'];
  const ENVELOPES = ['none', 'image', 'radial', 'noise'];
  const MAX_DTHETA = TAU / 48; // keeps the tight centre round when the arc step is small

  // True when any non-classic option is active: those draw through the shaped path.
  const isShaped = (p) => p.carrierEnabled === true
    || p.spacingMode === 'pitch'
    || p.sampleBy === 'arc'
    || (SHAPES.includes(p.spiralShape) && p.spiralShape !== 'circle')
    || finite(p.spiralAspect, 1) !== 1
    || finite(p.spiralRotation, 0) % 360 !== 0
    || finite(p.spiralExtent, 100) < 100
    || finite(p.centerX, 50) !== 50
    || finite(p.centerY, 50) !== 50;

  // Resolve the shaped spiral's geometry from params + page bounds. Pure: the generator and the
  // panel's point-budget hint both use it, so the hint can never disagree with the drawing.
  const plan = (p, bounds) => {
    const m = finite(bounds.m, 0);
    const width = finite(bounds.width, 210);
    const height = finite(bounds.height, 297);
    const dW = finite(bounds.dW, width - m * 2);
    const dH = finite(bounds.dH, height - m * 2);
    const startR = clamp(finite(p.startR, 5), 0, 200);
    const carrier = p.carrierEnabled === true && finite(p.carrierAmp, 0) > 0;
    const maxAmp = carrier ? Math.max(0, finite(p.carrierAmp, 1.4)) : 0;
    const cx = m + (dW * clamp(finite(p.centerX, 50), 0, 100)) / 100;
    const cy = m + (dH * clamp(finite(p.centerY, 50), 0, 100)) / 100;
    const shape = SHAPES.includes(p.spiralShape) ? p.spiralShape : 'circle';
    const aspect = clamp(finite(p.spiralAspect, 1), 0.2, 1);
    const rotation = (finite(p.spiralRotation, 0) * Math.PI) / 180;
    const offset = (finite(p.angleOffset, 0) * Math.PI) / 180;
    const lobes = clamp(Math.round(finite(p.roseLobes, 5)), 2, 16);
    const roseDepth = clamp(finite(p.roseDepth, 0.25), 0, 0.6);
    const extent = clamp(finite(p.spiralExtent, 100), 5, 100) / 100;
    const shapeFactor = (t) => {
      if (shape === 'square') return 1 / Math.max(Math.abs(Math.cos(t)), Math.abs(Math.sin(t)));
      if (shape === 'rose') return 1 + roseDepth * Math.cos(lobes * t);
      return 1;
    };
    const cr = Math.cos(rotation);
    const sr = Math.sin(rotation);
    // Unit-radius outline at polar angle t -> page offset (shape, aspect squash, rotation).
    const outline = (t, rr) => {
      const f = rr * shapeFactor(t);
      const ux = Math.cos(t) * f;
      const uy = Math.sin(t) * f * aspect;
      return [ux * cr - uy * sr, ux * sr + uy * cr];
    };
    // Page-edge fit: the spiral stops where its outline (plus the squiggle) would cross the margin.
    let edge = Math.min(cx - m, m + dW - cx, cy - m, m + dH - cy);
    if (shape !== 'circle' || aspect !== 1 || rotation !== 0) {
      let ex0 = 0; let ex1 = 0; let ey0 = 0; let ey1 = 0;
      for (let i = 0; i < 720; i++) {
        const [ox, oy] = outline((i / 720) * TAU, 1);
        ex0 = Math.max(ex0, -ox); ex1 = Math.max(ex1, ox); ey0 = Math.max(ey0, -oy); ey1 = Math.max(ey1, oy);
      }
      edge = Math.min((cx - m) / Math.max(1e-6, ex0), (m + dW - cx) / Math.max(1e-6, ex1), (cy - m) / Math.max(1e-6, ey0), (m + dH - cy) / Math.max(1e-6, ey1));
    }
    const pitchMode = p.spacingMode === 'pitch';
    const loops = Math.max(1, finite(p.loops, 10));
    const fitR = Math.max(startR + 0.3, edge - maxAmp);
    let maxR = fitR;
    if (extent < 1) maxR = Math.max(startR + 0.3, startR + (maxR - startR) * extent);
    const pitch = pitchMode ? clamp(finite(p.pitch, 3), 0.3, 40) : Math.max(0.01, (maxR - startR) / loops);
    if (pitchMode) maxR = Math.max(startR + pitch, maxR);
    const k = pitch / TAU; // dr / dtheta
    const thetaMax = ((maxR - startR) / pitch) * TAU;
    // Base length (no rack, no squiggle) for the point budget: closed form for the plain circle.
    let length = 0;
    if (shape === 'circle' && aspect === 1) {
      const f = (rr) => 0.5 * (rr * Math.sqrt(rr * rr + k * k) + k * k * Math.asinh(rr / k)) / k;
      length = f(maxR) - f(startR);
    } else {
      const n = Math.max(64, Math.ceil(thetaMax / (TAU / 180)));
      let prev = outline(offset, startR);
      for (let i = 1; i <= n; i++) {
        const t = (thetaMax * i) / n;
        const cur = outline(t + offset, startR + k * t);
        length += Math.hypot(cur[0] - prev[0], cur[1] - prev[1]);
        prev = cur;
      }
    }
    const PC = Vectura.PathCarrier;
    const budget = carrier && PC
      ? PC.planCarrier({ length, wavelength: finite(p.carrierWavelength, 2.5), detail: finite(p.carrierDetail, 16) })
      : null;
    let notice = null;
    if (budget && budget.limited) {
      const cap = budget.maxPoints.toLocaleString('en-US');
      notice = {
        severity: 'warn',
        controls: ['pitch', 'carrierWavelength', 'carrierDetail'],
        message: budget.limited === 'wavelength'
          ? `Too many points: Squiggle Wavelength was raised from ${budget.wavelengthRequested.toFixed(2)} to ${budget.wavelength.toFixed(2)} mm to stay under ${cap} points. Raise Line Spacing or Squiggle Wavelength to remove this limit.`
          : `Too many points: Squiggle Detail was lowered from ${budget.detailRequested} to ${budget.detail} samples per squiggle to stay under ${cap} points. Raise Line Spacing or Squiggle Wavelength to remove this limit.`,
      };
    }
    const arcStep = clamp(finite(p.arcStep, 0.5), 0.05, 20);
    const ds = budget ? budget.ds : p.sampleBy === 'arc' ? Math.max(arcStep, length / (PC ? PC.MAX_POINTS : 400000)) : 0;
    return {
      m, dW, dH, cx, cy, startR, maxR, fitR, pitch, k, thetaMax, offset, outline, length,
      carrier, maxAmp, minAmp: clamp(finite(p.carrierMinAmp, 0), 0, maxAmp), budget, notice, ds,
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

  // Squiggle amplitude envelope: coverage 0..1 (1 = biggest squiggle) at a page point.
  const buildEnvelope = (p, pl, sampleStack) => {
    const IS = Vectura.ImageSource;
    const source = ENVELOPES.includes(p.carrierEnvelope) ? p.carrierEnvelope : 'none';
    if (source === 'none') return null;
    const tone = (cov) => (IS && IS.adjust ? 1 - IS.adjust(1 - cov, p) : cov);
    if (source === 'image' && IS) {
      IS.ensure(p, () => { try { Vectura.appInstance && Vectura.appInstance.regen && Vectura.appInstance.regen(); } catch (e) { /* headless */ } });
      const luma = IS.resolveLuma(p);
      const aspect = IS.aspect(p);
      let rectW = pl.dW;
      let rectH = pl.dW / aspect;
      if (rectH > pl.dH) { rectH = pl.dH; rectW = pl.dH * aspect; }
      const x0 = pl.m + pl.dW / 2 - rectW / 2;
      const y0 = pl.m + pl.dH / 2 - rectH / 2;
      return (x, y) => {
        const u = (x - x0) / rectW;
        const v = (y - y0) / rectH;
        if (u < 0 || u > 1 || v < 0 || v > 1) return 0; // outside the picture = paper white
        return 1 - luma(u, v);
      };
    }
    if (source === 'noise') {
      const norm = sampleStack.maxAmplitude || 1;
      return (x, y) => {
        if (!sampleStack.count) return tone(0.5);
        const v = (sampleStack(x, y, { t: 0, r: Math.hypot(x - pl.cx, y - pl.cy) }) ?? 0) / norm;
        return tone(clamp(0.5 + 0.5 * v, 0, 1));
      };
    }
    const span = Math.max(1e-6, pl.maxR - pl.startR);
    return (x, y) => tone(clamp((Math.hypot(x - pl.cx, y - pl.cy) - pl.startR) / span, 0, 1));
  };

  const generateShaped = (p, bounds, sampleStack) => {
    const pl = plan(p, bounds);
    const { cx, cy, startR, k, thetaMax, offset, outline, ds } = pl;
    const noiseEnvelope = pl.carrier && p.carrierEnvelope === 'noise';
    const pulseAmp = finite(p.pulseAmp, 0);
    const pulseFreq = finite(p.pulseFreq, 0);
    const basePos = (t) => {
      const r = startR + k * t;
      const a = t + offset;
      let rr = r;
      if (!noiseEnvelope || pulseAmp) {
        const [ox, oy] = outline(a, r);
        const pulse = 1 + Math.sin(a * pulseFreq) * pulseAmp;
        const combined = noiseEnvelope ? 0 : (sampleStack(cx + ox, cy + oy, { t: thetaMax > 0 ? t / thetaMax : 0, r }) ?? 0);
        rr = r * pulse + combined;
      }
      const [ox, oy] = outline(a, rr);
      return { x: cx + ox, y: cy + oy };
    };
    const base = [];
    const arc = [];
    if (ds > 0) {
      // Arc-length sampling: step = ds along the base outline, capped in angle at the centre.
      const maxSteps = 600000;
      let t = 0;
      let prev = basePos(0);
      base.push(prev);
      const speedAt = (tt) => {
        const h = 1e-4;
        const a = outline(tt + offset, startR + k * tt);
        const b = outline(tt + offset + h, startR + k * (tt + h));
        return Math.hypot(b[0] - a[0], b[1] - a[1]) / h || 1;
      };
      let s = 0;
      arc.push(0);
      for (let i = 0; i < maxSteps && t < thetaMax; i++) {
        const speed = speedAt(t);
        const dt = Math.min(thetaMax - t, Math.min(ds / speed, MAX_DTHETA));
        t += dt;
        s += dt * speed; // true curve length (the carrier phase follows it, not the chords)
        prev = basePos(t);
        base.push(prev);
        arc.push(s);
      }
    } else {
      const stepsPerQuad = Math.max(1, Math.floor(finite(p.res, 40)));
      const dTheta = p.axisSnap ? (Math.PI / 2) / stepsPerQuad : TAU / stepsPerQuad;
      const steps = Math.max(1, Math.ceil(thetaMax / dTheta));
      for (let i = 0; i <= steps; i++) base.push(basePos((thetaMax * i) / steps));
    }
    let path = base;
    if (pl.carrier) {
      const envelope = buildEnvelope(p, pl, sampleStack);
      path = Vectura.AlgorithmUtils.applyCarrier(base, {
        wave: p.carrierWave,
        wavelength: pl.budget.wavelength,
        detail: pl.budget.detail,
        direction: p.carrierDirection === 'radial' ? 'radial' : 'normal',
        center: { x: cx, y: cy },
        phase: finite(p.carrierPhase, 0),
        maxAmp: pl.maxAmp,
        minAmp: pl.minAmp,
        resample: false,
        arc: arc.length === base.length ? arc : null,
      }, envelope);
    }
    return [path];
  };
  window.Vectura.AlgorithmRegistry.spiral = {
      generate: (p, rng, noise, bounds) => {
        const { m, dW, dH, width, height } = bounds;
        const scx = width / 2;
        const scy = height / 2;
        const spath = [];
        let r = p.startR;
        const offset = ((p.angleOffset ?? 0) * Math.PI) / 180;
        let theta = offset;
        const maxR = Math.min(dW, dH) / 2;
        const loops = Math.max(1, p.loops ?? 1);
        const stepsPerQuad = Math.max(1, Math.floor(p.res ?? 40));
        const axisSnap = Boolean(p.axisSnap);
        const dTheta = axisSnap ? (Math.PI / 2) / stepsPerQuad : (Math.PI * 2) / stepsPerQuad;
        const stepsPerLoop = Math.max(4, Math.round((Math.PI * 2) / dTheta));
        const totalSteps = Math.max(1, Math.floor((Math.PI * 2 * loops) / dTheta));
        const dr = (maxR - p.startR) / totalSteps;
        const rack = window.Vectura.NoiseRack.createEvaluator({ noise, seed: p.seed ?? 0 });
        const applyTile = (nx, ny, mode, padding = 0) => {
          const pad = Math.max(0, Math.min(0.45, padding));
          switch (mode) {
            case 'brick': {
              const row = Math.floor(ny);
              const fx = applyPad(frac(nx + (row % 2) * 0.5), pad);
              const fy = applyPad(frac(ny), pad);
              return { x: fx, y: fy };
            }
            case 'hex': {
              const hy = ny / 0.866;
              const row = Math.floor(hy);
              const fx = applyPad(frac(nx + (row % 2) * 0.5), pad);
              const fy = applyPad(frac(hy), pad);
              return { x: fx, y: fy };
            }
            case 'diamond': {
              const ax = nx + ny;
              const ay = -nx + ny;
              const fx = applyPad(frac(ax), pad);
              const fy = applyPad(frac(ay), pad);
              return { x: fx, y: fy };
            }
            case 'triangle': {
              let fx = frac(nx);
              let fy = frac(ny);
              if (fx + fy > 1) {
                fx = 1 - fx;
                fy = 1 - fy;
              }
              return { x: applyPad(fx, pad), y: applyPad(fy, pad) };
            }
            case 'offset': {
              const col = Math.floor(nx);
              const fx = applyPad(frac(nx), pad);
              const fy = applyPad(frac(ny + (col % 2) * 0.5), pad);
              return { x: fx, y: fy };
            }
            case 'radial': {
              const r = Math.hypot(nx, ny);
              const a = Math.atan2(ny, nx) / (Math.PI * 2) + 0.5;
              const rr = applyPad(frac(r), pad);
              const aa = applyPad(frac(a), pad) * Math.PI * 2;
              return { x: rr * Math.cos(aa), y: rr * Math.sin(aa) };
            }
            case 'spiral': {
              const r = Math.hypot(nx, ny);
              const a = Math.atan2(ny, nx);
              const spiral = r + a * 0.5;
              const rr = applyPad(frac(spiral), pad);
              const aa = applyPad(frac(a / (Math.PI * 2) + 0.5), pad) * Math.PI * 2;
              return { x: rr * Math.cos(aa), y: rr * Math.sin(aa) };
            }
            case 'checker': {
              const fx = frac(nx);
              const fy = frac(ny);
              return { x: applyPad(fx, pad), y: applyPad(fy, pad) };
            }
            case 'wave': {
              const fx = frac(nx + Math.sin(ny * Math.PI) * 0.3);
              const fy = frac(ny + Math.sin(nx * Math.PI) * 0.3);
              return { x: applyPad(fx, pad), y: applyPad(fy, pad) };
            }
            case 'grid':
            default: {
              const fx = applyPad(frac(nx), pad);
              const fy = applyPad(frac(ny), pad);
              return { x: fx, y: fy };
            }
          }
        };

        const noiseLayers = Array.isArray(p.noises) && p.noises.length
          ? p.noises
          : [
              {
                type: 'turbulence',
                blend: 'add',
                amplitude: p.noiseAmp ?? 0,
                zoom: p.noiseFreq ?? 0.1,
                freq: 1.0,
                angle: 0,
                shiftX: 0,
                shiftY: 0,
                tileMode: 'off',
                tilePadding: 0,
                patternScale: 1,
                warpStrength: 1,
                cellularScale: 1,
                cellularJitter: 1,
                stepsCount: 5,
                seed: 0,
                applyMode: 'topdown',
                noiseStyle: 'linear',
                noiseThreshold: 0,
                imageWidth: 1,
                imageHeight: 1,
                microFreq: 0,
                imageInvertColor: false,
                imageInvertOpacity: false,
                polygonZoomReference: p.noiseFreq ?? 0.1,
                imageEffects: [],
              },
            ];
        const inset = bounds.truncate ? m : 0;
        const innerW = width - inset * 2;
        const innerH = height - inset * 2;
        // Each layer's projection into noise space (top-down or along the spiral, image framing,
        // tiling); the shared stack sampler runs the per-layer loop and the blend. ctx = { t, r }.
        const projectLayer = (noiseLayer) => {
          const zoom = window.Vectura.NoiseRack.resolveEffectiveZoom(noiseLayer, noiseLayer.zoom ?? 0.02);
          const freq = Math.max(0.1, noiseLayer.freq ?? 1);
          const angle = ((noiseLayer.angle ?? 0) * Math.PI) / 180;
          const shiftX = noiseLayer.shiftX ?? 0;
          const shiftY = noiseLayer.shiftY ?? 0;
          const tileMode = noiseLayer.tileMode || 'off';
          const tilePadding = noiseLayer.tilePadding ?? 0;
          const cosA = Math.cos(angle);
          const sinA = Math.sin(angle);
          const applyMode = noiseLayer.applyMode || 'topdown';
          return (x, y, { t, r }) => {
            if (noiseLayer.type === 'image' && tileMode === 'off') {
              let u = (x - inset) / innerW - 0.5 + shiftX;
              let v = (y - inset) / innerH - 0.5 + shiftY;
              if (applyMode === 'linear') {
                u = t - 0.5 + shiftX;
                v = r / maxR - 0.5 + shiftY;
              }
              const imageZoom = Math.max(0.1, zoom * 50);
              const widthScale = 1 / Math.max(0.05, noiseLayer.imageWidth ?? freq ?? 1);
              const heightScale = 1 / Math.max(0.05, noiseLayer.imageHeight ?? 1);
              const ix = u * imageZoom * widthScale;
              const iy = v * imageZoom * heightScale;
              const rx = ix * cosA - iy * sinA;
              const ry = ix * sinA + iy * cosA;
              return rack.evaluate(rx, ry, noiseLayer, { worldX: x, worldY: y });
            }
            const widthScale =
              noiseLayer.type === 'image' ? 1 / Math.max(0.05, noiseLayer.imageWidth ?? freq ?? 1) : freq;
            const heightScale =
              noiseLayer.type === 'image' ? 1 / Math.max(0.05, noiseLayer.imageHeight ?? 1) : 1;
            const centeredX = noiseLayer.type === 'polygon' && applyMode !== 'linear' ? x - (inset + innerW * 0.5) : x;
            const centeredY = noiseLayer.type === 'polygon' && applyMode !== 'linear' ? y - (inset + innerH * 0.5) : y;
            let nx = (centeredX + shiftX) * zoom * widthScale;
            let ny = (centeredY + shiftY) * zoom * heightScale;
            if (applyMode === 'linear') {
              const u = t - 0.5 + shiftX;
              const v = r / maxR - 0.5 + shiftY;
              nx = u * innerW * zoom * widthScale;
              ny = v * innerH * zoom * heightScale;
            }
            const rx = nx * cosA - ny * sinA;
            const ry = nx * sinA + ny * cosA;
            let tx = rx;
            let ty = ry;
            if (tileMode && tileMode !== 'off') {
              const tiled = applyTile(rx, ry, tileMode, tilePadding);
              tx = tiled.x;
              ty = tiled.y;
              if (noiseLayer.type === 'polygon') { tx = (tiled.x - 0.5) * 2; ty = (tiled.y - 0.5) * 2; }
            }
            return rack.evaluate(tx, ty, noiseLayer, { worldX: x, worldY: y });
          };
        };
        const liveLayers = noiseLayers.filter((layer) => layer && layer.enabled !== false);
        const sampleStack = window.Vectura.NoiseRack.createStackSampler({
          layers: liveLayers,
          rack,
          project: projectLayer,
          amplitude: (layer) => layer.amplitude ?? 0,
          maxAmplitude: liveLayers.reduce((sum, layer) => sum + Math.abs((layer.amplitude ?? 0) || 0), 0) || 1,
        });

        if (isShaped(p)) return generateShaped(p, bounds, sampleStack);

        for (let i = 0; i <= totalSteps; i++) {
          const t = totalSteps > 0 ? i / totalSteps : 0;
          const pulse = 1 + Math.sin(theta * (p.pulseFreq ?? 0)) * (p.pulseAmp ?? 0);
          const px = scx + Math.cos(theta) * r;
          const py = scy + Math.sin(theta) * r;
          const combined = sampleStack(px, py, { t, r });
          const rMod = r * pulse + (combined ?? 0);
          spath.push({ x: scx + Math.cos(theta) * rMod, y: scy + Math.sin(theta) * rMod });
          theta += dTheta;
          r += dr;
        }
        return [spath];
      },
      getNotice: (p, bounds) => (isShaped(p || {}) ? plan(p || {}, bounds || boundsFromApp()).notice : null),
      noticeForParams: (p) => (isShaped(p || {}) ? plan(p || {}, boundsFromApp()).notice : null),
      plan,
      isShaped,
      formula: (p = {}) => (p.carrierEnabled
        ? `r = ${p.startR ?? 5} + θ · pitch / 2π\noffset = amp(envelope) · wave(2π · s / λ) along the ${p.carrierDirection === 'radial' ? 'radius' : 'normal'}`
        : 'r = r + (noise(θ) * amp)\nx = cos(θ)*r, y = sin(θ)*r'),
    };
  // ── Squiggle Spiral → Spiral (format migration + preset conversion) ──────────────────────
  // The removed squiggleSpiral generator's defaults, frozen here so old sparse params still
  // resolve to what they drew.
  const SQUIGGLE_SPIRAL_DEFAULTS = Object.freeze({
    imageSourceKind: 'builtin', imageSrc: '', imageId: '', imageName: '',
    amplitudeSource: 'image', spacing: 3, startRadius: 2, centerX: 50, centerY: 50,
    frequency: 4, detail: 16, maxAmplitude: 1.4, minAmplitude: 0, noiseScale: 0.03, noiseSeed: 0,
    brightness: 0, contrast: 30, gamma: 1, blackPoint: 0, whitePoint: 100, invert: false,
    spiralShape: 'circle', roseLobes: 5, roseDepth: 0.25, spiralAspect: 1, spiralRotation: 0,
    spiralExtent: 100, squiggleWave: 'sine', wobble: 0, smoothing: 0, simplify: 0, curves: true,
  });
  const SQUIGGLE_ONLY_KEYS = ['amplitudeSource', 'spacing', 'startRadius', 'frequency', 'detail', 'maxAmplitude',
    'minAmplitude', 'noiseScale', 'noiseSeed', 'squiggleWave', 'wobble', 'label', 'is3d'];
  // Old preset ids -> converted Spiral preset ids.
  const SQUIGGLE_PRESET_IDS = Object.freeze({
    'squigglespiral-default': 'spiral-squiggle-sphere',
    'squigglespiral-noise-ripple': 'spiral-squiggle-noise-ripple',
    'squigglespiral-radial-bloom': 'spiral-squiggle-radial-bloom',
    'squigglespiral-rose-zigzag': 'spiral-squiggle-rose-zigzag',
    'squigglespiral-square-pulse': 'spiral-squiggle-square-pulse',
    'squigglespiral-squashed-orbit': 'spiral-squiggle-squashed-orbit',
    'squigglespiral-vortex-portrait': 'spiral-squiggle-vortex-portrait',
  });
  const clone = (v) => Vectura.Utils.clone(v);

  // squiggleSpiral params -> spiral params. `spiralDefaults` (ALGO_DEFAULTS.spiral) fills every
  // Spiral key the old layer did not have. Wobble (private noise) has no Spiral equivalent and is dropped.
  const squiggleParamsToSpiral = (oldParams, spiralDefaults) => {
    const o = { ...SQUIGGLE_SPIRAL_DEFAULTS, ...(oldParams || {}) };
    const base = clone(spiralDefaults || (Vectura.ALGO_DEFAULTS && Vectura.ALGO_DEFAULTS.spiral) || {});
    const out = { ...base };
    Object.keys(o).forEach((key) => { if (!SQUIGGLE_ONLY_KEYS.includes(key)) out[key] = clone(o[key]); });
    const source = ['image', 'radial', 'noise'].includes(o.amplitudeSource) ? o.amplitudeSource : 'image';
    const template = (Array.isArray(base.noises) && base.noises[0]) || { id: 'noise-1', enabled: true, blend: 'add' };
    const scale = clamp(finite(o.noiseScale, 0.03), 0.002, 0.5);
    const phase = finite(o.noiseSeed, 0) * 37.7;
    Object.assign(out, {
      preset: SQUIGGLE_PRESET_IDS[o.preset] || o.preset || base.preset,
      spacingMode: 'pitch',
      pitch: clamp(finite(o.spacing, 3), 0.3, 40),
      loops: base.loops ?? 10,
      startR: clamp(finite(o.startRadius, 2), 0, 200),
      angleOffset: 0,
      pulseAmp: 0,
      close: false,
      sampleBy: 'arc',
      carrierEnabled: finite(o.maxAmplitude, 1.4) > 0,
      carrierWave: ['sine', 'triangle', 'square', 'saw'].includes(o.squiggleWave) ? o.squiggleWave : 'sine',
      carrierWavelength: 10 / clamp(finite(o.frequency, 4), 0.2, 40),
      carrierDetail: clamp(Math.round(finite(o.detail, 16)), 6, 48),
      carrierDirection: 'normal',
      carrierPhase: 0,
      carrierAmp: Math.max(0, finite(o.maxAmplitude, 1.4)),
      carrierMinAmp: Math.max(0, finite(o.minAmplitude, 0)),
      carrierEnvelope: source,
      noiseAmp: 0,
      // The old private noise envelope is one plain Simplex rack layer at the same scale and offset.
      noises: source === 'noise'
        ? [{ ...clone(template), id: 'noise-1', enabled: true, type: 'simplex', blend: 'add', amplitude: 1,
          zoom: scale, freq: 1, angle: 0, shiftX: phase / scale, shiftY: -phase / scale, tileMode: 'off', applyMode: 'topdown', seed: 0 }]
        : [],
    });
    return out;
  };

  // Rewrite every squiggleSpiral layer in a saved document's layer list (in place). Returns the count.
  const migrateSquiggleLayers = (layers, spiralDefaults) => {
    let count = 0;
    (Array.isArray(layers) ? layers : []).forEach((layer) => {
      if (!layer || layer.type !== 'squiggleSpiral') return;
      layer.type = 'spiral';
      layer.params = squiggleParamsToSpiral(layer.params, spiralDefaults);
      if (layer.paramStates && typeof layer.paramStates === 'object') {
        SQUIGGLE_ONLY_KEYS.forEach((key) => { delete layer.paramStates[key]; });
      }
      count += 1;
    });
    return count;
  };

  // Saved user presets: move every entry stored under the old `squiggleSpiral` system into the
  // `spiral` system (params converted, ids mapped). Runs at load and after a folder pull or a
  // bundle import, the only ways old entries can arrive. Returns the number moved.
  const LEGACY_KEY = 'vectura.user_presets.squiggleSpiral';
  const moveLegacyUserPresets = (storage) => {
    let moved = 0;
    try {
      const store = storage || (typeof localStorage !== 'undefined' ? localStorage : null);
      const raw = store && store.getItem(LEGACY_KEY);
      if (!raw) return 0;
      const legacy = JSON.parse(raw);
      const spiralDefaults = Vectura.ALGO_DEFAULTS && Vectura.ALGO_DEFAULTS.spiral;
      if (Array.isArray(legacy) && spiralDefaults) {
        const key = 'vectura.user_presets.spiral';
        let list = [];
        try { list = JSON.parse(store.getItem(key) || '[]'); } catch (_) { list = []; }
        if (!Array.isArray(list)) list = [];
        legacy.forEach((entry) => {
          if (!entry || typeof entry !== 'object') return;
          const id = SQUIGGLE_PRESET_IDS[entry.id] || entry.id;
          if (id && list.some((item) => item && item.id === id)) return;
          const params = squiggleParamsToSpiral({ ...(entry.params || {}), preset: entry.id }, spiralDefaults);
          list.push({ ...entry, id, params, preset_system: 'spiral' });
          moved += 1;
        });
        store.setItem(key, JSON.stringify(list));
        store.removeItem(LEGACY_KEY);
      }
    } catch (_) { /* no storage or bad JSON: leave it */ }
    return moved;
  };
  moveLegacyUserPresets();

  Vectura.SpiralMigrations = { squiggleParamsToSpiral, migrateSquiggleLayers, moveLegacyUserPresets, SQUIGGLE_PRESET_IDS, SQUIGGLE_SPIRAL_DEFAULTS };
})();
