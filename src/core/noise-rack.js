(() => {
  const Vectura = (window.Vectura = window.Vectura || {});

  const { clamp01, lerp } = window.Vectura.AlgorithmUtils;
  const DEFAULT_POLYGON_ZOOM_REFERENCE = 0.02;
  const resolveEffectiveZoom = (noiseDef, fallbackZoom = 1) => {
    const rawZoom = Math.max(0.0001, noiseDef?.zoom ?? fallbackZoom);
    if ((noiseDef?.type || 'simplex') !== 'polygon') return rawZoom;
    const referenceZoom = Math.max(
      0.0001,
      noiseDef?.polygonZoomReference ?? fallbackZoom ?? DEFAULT_POLYGON_ZOOM_REFERENCE
    );
    return (referenceZoom * referenceZoom) / rawZoom;
  };

  // Per-octave decorrelation offsets for the Fractal (fbm) type (noise space, non-lattice values).
  const FRACTAL_OFFSET_X = 17.31;
  const FRACTAL_OFFSET_Y = 41.73;

  // Format v4: Fractal (`fbm`) became a real type. Before it, `fbm` rendered exactly as Simplex
  // (octaves applied by sampleScalar). Anything saved before v4 with type 'fbm' must keep that look,
  // so it is rewritten to 'simplex' with every other param untouched. Walks plain data (layer params,
  // effects, nested modifier stacks) in place and returns the number of layers rewritten. A noise layer
  // is recognised by `type: 'fbm'` next to at least one noise-layer key.
  const NOISE_LAYER_KEYS = ['zoom', 'amplitude', 'octaves', 'blend', 'freq', 'lacunarity', 'gain'];
  const migrateLegacyFbm = (node, seen = new Set()) => {
    if (!node || typeof node !== 'object' || seen.has(node)) return 0;
    seen.add(node);
    let count = 0;
    if (Array.isArray(node)) {
      node.forEach((item) => { count += migrateLegacyFbm(item, seen); });
      return count;
    }
    if (node.type === 'fbm' && NOISE_LAYER_KEYS.some((k) => k in node)) {
      node.type = 'simplex';
      count += 1;
    }
    Object.keys(node).forEach((key) => {
      if (key === 'paths' || key === 'sourcePaths') return;
      const child = node[key];
      if (child && typeof child === 'object') count += migrateLegacyFbm(child, seen);
    });
    return count;
  };

  // A stored preset entry ({ params, formatVersion? }) older than the current format carries values the
  // engine now reads differently. Rewrites them in place and stamps the entry so it is never migrated twice.
  //   v4: pre-Fractal 'fbm' layers (they drew as Simplex).
  //   v8: waveInterference entries are rewritten as Topo entries (v6 is Squiggle Spiral, v7 is reserved).
  //   v5: svgDistort Fill Density `d` becomes 64 / d (needs the preset's system: `system` argument,
  //       else entry.preset_system / entry.system; without one the entry is stamped 4 only, so a later
  //       call that knows the system still applies the v5 step).
  // Entries already at v5 (saved after both changes) are untouched.
  const FRACTAL_FORMAT_VERSION = 4;
  const FILL_DENSITY_FORMAT_VERSION = 5;
  const WAVE_INTERFERENCE_FORMAT_VERSION = 8;
  const migrateLegacyPresetEntry = (entry, system) => {
    if (!entry || typeof entry !== 'object') return entry;
    const sys = system || entry.preset_system || entry.system || null;
    let version = Number(entry.formatVersion);
    if (!(version >= FRACTAL_FORMAT_VERSION)) {
      migrateLegacyFbm(entry.params);
      version = FRACTAL_FORMAT_VERSION;
      entry.formatVersion = version;
    }
    if (sys && !(version >= FILL_DENSITY_FORMAT_VERSION)) {
      const mig = window.Vectura && window.Vectura.SvgDistortMigrations;
      if (sys === 'svgDistort' && entry.params && mig) mig.migrateLegacyFillDensity([{ type: 'svgDistort', params: entry.params }]);
      entry.formatVersion = FILL_DENSITY_FORMAT_VERSION;
    }
    // v6: Wave Interference became Topo. An entry of the old system turns into a Topo entry (stamped 8).
    if (sys === 'waveInterference' && !(Number(entry.formatVersion) >= WAVE_INTERFERENCE_FORMAT_VERSION)) {
      const mig = window.Vectura && window.Vectura.WaveInterferenceMigrations;
      if (mig) mig.migratePresetEntry(entry);
      entry.formatVersion = WAVE_INTERFERENCE_FORMAT_VERSION;
    }
    return entry;
  };

  const combineBlend = ({ combined, value, blend = 'add', maxAmplitude = 1 }) => {
    if (combined === undefined) return value;

    switch (blend) {
      case 'subtract':
        return combined - value;
      case 'multiply':
        return combined * value;
      case 'max':
        return Math.max(combined, value);
      case 'min':
        return Math.min(combined, value);
      case 'hatch-dark':
      case 'hatch-light': {
        const baseTone = clamp01((combined / Math.max(1e-6, maxAmplitude) + 1) / 2);
        const weight = blend === 'hatch-dark' ? 1 - baseTone : baseTone;
        const dirBias =
          value >= 0
            ? blend === 'hatch-dark'
              ? 0.6
              : 1.2
            : blend === 'hatch-dark'
              ? 1.2
              : 0.6;
        return combined + value * weight * dirBias;
      }
      case 'add':
      default:
        return combined + value;
    }
  };

  // Shared image luminance pipeline (raster sampling + the full image-effects
  // chain), extracted from the `image` noise case so the raster-plane base
  // heightfield can reuse the EXACT post-effects [0,1] luminance the
  // displacement evaluator produces. Returns null when the layer has no
  // resolvable NOISE_IMAGES raster, otherwise a `(u, v) => [0,1]` sampler.
  // Callers own the coordinate convention (wrap-recenter etc.); this only
  // reads/wraps/effects the raster — the displacement math (impact / noiseStyle
  // / threshold / microFreq) stays in `evaluate`.
  // `explicitImg` lets callers pass a raster directly (e.g. the raster-plane base
  // layer materializing its built-in procedural relief, which has no
  // NOISE_IMAGES entry) instead of resolving one by `noiseDef.imageId`.
  const createImageLumaSampler = (noiseDef, explicitImg = null) => {
    const store = window.Vectura?.NOISE_IMAGES || {};
    const img = explicitImg || (noiseDef?.imageId ? store[noiseDef.imageId] : null);
    if (!img || !img.data) return null;
    const wrap = noiseDef?.tileMode !== 'off';
    const invertColor = Boolean(noiseDef?.imageInvertColor);
    const invertOpacity = Boolean(noiseDef?.imageInvertOpacity);
    const sampleLum = (u, v) => {
      const uu = wrap ? ((u % 1) + 1) % 1 : Math.max(0, Math.min(1, u));
      const vv = wrap ? ((v % 1) + 1) % 1 : Math.max(0, Math.min(1, v));
      const ix = Math.min(img.width - 1, Math.max(0, Math.floor(uu * img.width)));
      const iy = Math.min(img.height - 1, Math.max(0, Math.floor(vv * img.height)));
      const idx = (iy * img.width + ix) * 4;
      const data = img.data;
      const r = data[idx] ?? 0;
      const g = data[idx + 1] ?? 0;
      const b = data[idx + 2] ?? 0;
      let lum = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
      if (invertColor) lum = 1 - lum;
      const alpha = (data[idx + 3] ?? 0) / 255;
      const a = invertOpacity ? 1 - alpha : alpha;
      return clamp01(lum) * a;
    };
    const sampleBlur = (u, v, radius = 0) => {
      const radiusInt = Math.max(0, Math.round(radius));
      if (!radiusInt) return sampleLum(u, v);
      let total = 0;
      let count = 0;
      for (let dy = -radiusInt; dy <= radiusInt; dy++) {
        for (let dx = -radiusInt; dx <= radiusInt; dx++) {
          total += sampleLum(u + dx / img.width, v + dy / img.height);
          count += 1;
        }
      }
      return count ? total / count : 0;
    };
    const resolveEffects = () => {
      if (Array.isArray(noiseDef?.imageEffects) && noiseDef.imageEffects.length) return noiseDef.imageEffects;
      return [{ ...noiseDef, enabled: true, mode: noiseDef?.imageAlgo || 'luma' }];
    };
    const getParam = (effect, key, fallback) => {
      if (effect && effect[key] !== undefined) return effect[key];
      if (noiseDef && noiseDef[key] !== undefined) return noiseDef[key];
      return fallback;
    };
    const applyEffect = (effect, state) => {
      const mode = effect?.mode || noiseDef?.imageAlgo || 'luma';
      let nextU = state.u;
      let nextV = state.v;
      let lum = state.lum;
      switch (mode) {
        case 'luma':
          lum = sampleLum(nextU, nextV);
          break;
        case 'pixelate': {
          const blocks = Math.max(2, Math.round(getParam(effect, 'imagePixelate', 12)));
          const stepU = 1 / blocks;
          nextU = Math.floor(nextU / stepU) * stepU + stepU / 2;
          nextV = Math.floor(nextV / stepU) * stepU + stepU / 2;
          lum = sampleLum(nextU, nextV);
          break;
        }
        case 'edge': {
          const edgeBlur = Math.max(0, Math.min(4, getParam(effect, 'imageEdgeBlur', getParam(effect, 'imageBlur', 0))));
          const c = sampleBlur(nextU, nextV, edgeBlur);
          const sx =
            -sampleBlur(nextU - 1 / img.width, nextV - 1 / img.height, edgeBlur) +
            sampleBlur(nextU + 1 / img.width, nextV - 1 / img.height, edgeBlur) -
            2 * sampleBlur(nextU - 1 / img.width, nextV, edgeBlur) +
            2 * sampleBlur(nextU + 1 / img.width, nextV, edgeBlur) -
            sampleBlur(nextU - 1 / img.width, nextV + 1 / img.height, edgeBlur) +
            sampleBlur(nextU + 1 / img.width, nextV + 1 / img.height, edgeBlur);
          const sy =
            -sampleBlur(nextU - 1 / img.width, nextV - 1 / img.height, edgeBlur) -
            2 * sampleBlur(nextU, nextV - 1 / img.height, edgeBlur) -
            sampleBlur(nextU + 1 / img.width, nextV - 1 / img.height, edgeBlur) +
            sampleBlur(nextU - 1 / img.width, nextV + 1 / img.height, edgeBlur) +
            2 * sampleBlur(nextU, nextV + 1 / img.height, edgeBlur) +
            sampleBlur(nextU + 1 / img.width, nextV + 1 / img.height, edgeBlur);
          const mag = Math.min(1, Math.hypot(sx, sy) * 1.5);
          lum = mag + c * 0.2;
          break;
        }
        case 'blur': {
          const radius = Math.max(0, Math.min(6, getParam(effect, 'imageBlurRadius', 0)));
          const strength = Math.max(0, Math.min(1, getParam(effect, 'imageBlurStrength', 1)));
          const blurLum = sampleBlur(nextU, nextV, radius);
          lum = lum + (blurLum - lum) * strength;
          break;
        }
        case 'lowpass': {
          const radius = Math.max(0, Math.min(6, getParam(effect, 'imageLowpassRadius', 2)));
          const strength = Math.max(0, Math.min(1, getParam(effect, 'imageLowpassStrength', 0.6)));
          const blurLum = sampleBlur(nextU, nextV, radius);
          lum = lum + (blurLum - lum) * strength;
          break;
        }
        case 'highpass': {
          const radius = Math.max(0, Math.min(6, getParam(effect, 'imageHighpassRadius', 1)));
          const strength = Math.max(0, Math.min(2, getParam(effect, 'imageHighpassStrength', 1)));
          const blurLum = sampleBlur(nextU, nextV, radius);
          lum = clamp01((lum - blurLum) * strength + 0.5);
          break;
        }
        case 'brightness':
          lum = lum + Math.max(-1, Math.min(1, getParam(effect, 'imageBrightness', 0)));
          break;
        case 'levels': {
          const low = Math.max(0, Math.min(1, getParam(effect, 'imageLevelsLow', 0)));
          const high = Math.max(low + 0.001, Math.min(1, getParam(effect, 'imageLevelsHigh', 1)));
          lum = (lum - low) / (high - low);
          break;
        }
        case 'gamma':
          lum = Math.pow(lum, Math.max(0.2, Math.min(3, getParam(effect, 'imageGamma', 1))));
          break;
        case 'contrast': {
          const contrast = Math.max(0, Math.min(2, getParam(effect, 'imageContrast', 1)));
          lum = (lum - 0.5) * contrast + 0.5;
          break;
        }
        case 'emboss': {
          const strength = Math.max(0, Math.min(2, getParam(effect, 'imageEmbossStrength', 1)));
          const dx = sampleBlur(nextU + 1 / img.width, nextV, 1) - sampleBlur(nextU - 1 / img.width, nextV, 1);
          const dy = sampleBlur(nextU, nextV + 1 / img.height, 1) - sampleBlur(nextU, nextV - 1 / img.height, 1);
          lum = 0.5 + (dx + dy) * 0.5 * strength;
          break;
        }
        case 'sharpen': {
          const amount = Math.max(0, Math.min(2, getParam(effect, 'imageSharpenAmount', 1)));
          const radius = Math.max(0, Math.min(4, Math.round(getParam(effect, 'imageSharpenRadius', 1))));
          const blurred = sampleBlur(nextU, nextV, radius);
          lum = lum + (lum - blurred) * amount;
          break;
        }
        case 'invert':
          lum = 1 - lum;
          break;
        case 'threshold':
          lum = lum >= Math.max(0, Math.min(1, getParam(effect, 'imageThreshold', 0.5))) ? 1 : 0;
          break;
        case 'posterize': {
          const levels = Math.max(2, Math.min(10, Math.round(getParam(effect, 'imagePosterize', 5))));
          lum = Math.round(lum * (levels - 1)) / (levels - 1);
          break;
        }
        case 'solarize': {
          const threshold = Math.max(0, Math.min(1, getParam(effect, 'imageSolarize', 0.5)));
          if (lum > threshold) lum = 1 - lum;
          break;
        }
        case 'dither': {
          const amount = Math.max(0, Math.min(1, getParam(effect, 'imageDither', 0.5)));
          const bayer4 = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
          const ix = Math.floor(nextU * img.width) % 4;
          const iy = Math.floor(nextV * img.height) % 4;
          const threshold = bayer4[iy * 4 + ix] / 16;
          lum = lum + (threshold - 0.5) * amount;
          lum = lum >= 0.5 ? 1 : 0;
          break;
        }
        case 'median': {
          const radius = Math.max(1, Math.min(4, Math.round(getParam(effect, 'imageMedianRadius', 1))));
          const samples = [];
          for (let dy = -radius; dy <= radius; dy++) {
            for (let dx = -radius; dx <= radius; dx++) {
              samples.push(sampleLum(nextU + dx / img.width, nextV + dy / img.height));
            }
          }
          samples.sort((a, b) => a - b);
          lum = samples[Math.floor(samples.length / 2)] ?? lum;
          break;
        }
        case 'vignette': {
          const strength = Math.max(0, Math.min(1, getParam(effect, 'imageVignetteStrength', 0.4)));
          const radius = Math.max(0.2, Math.min(1, getParam(effect, 'imageVignetteRadius', 0.85)));
          const dist = Math.hypot(nextU - 0.5, nextV - 0.5);
          const t = Math.max(0, Math.min(1, (dist - radius) / Math.max(0.001, 1 - radius)));
          lum = lum * (1 - t * strength);
          break;
        }
        case 'curve': {
          const strength = Math.max(0, Math.min(1, getParam(effect, 'imageCurveStrength', 0.4)));
          if (lum < 0.5) {
            lum = Math.pow(lum * 2, 1 + strength * 2) / 2;
          } else {
            lum = 1 - Math.pow((1 - lum) * 2, 1 + strength * 2) / 2;
          }
          break;
        }
        case 'bandpass': {
          const center = Math.max(0, Math.min(1, getParam(effect, 'imageBandCenter', 0.5)));
          const width = Math.max(0.05, Math.min(1, getParam(effect, 'imageBandWidth', 0.3)));
          const half = width / 2;
          const dist = Math.abs(lum - center);
          lum = Math.max(0, Math.min(1, 1 - dist / half));
          break;
        }
        default:
          break;
      }
      return { u: nextU, v: nextV, lum: clamp01(lum) };
    };
    return (u, v) => {
      let state = { u, v, lum: sampleLum(u, v) };
      resolveEffects().forEach((effect) => {
        if (effect && effect.enabled === false) return;
        state = applyEffect(effect, state);
      });
      return clamp01(state.lum);
    };
  };


  // ---------------------------------------------------------------------------
  // pointWave: Σ A·wave(2π·d/λ + φ)·exp(-k·d) over point sources, in page millimetres.
  // This is the old Wave Interference field (add combine). It reads meta.worldX/worldY and ignores
  // the noise-space coordinates, zoom, frequency, angle, shift, tiling, pattern scale and warp.
  const PW_TAU = Math.PI * 2;
  const PW_MAX_SOURCES = 12;
  const pwWrap = (x) => ((x % PW_TAU) + PW_TAU) % PW_TAU;
  const POINT_WAVE_FORMS = {
    sine: Math.cos,
    triangle: (x) => (2 / Math.PI) * Math.abs(pwWrap(x) - Math.PI) - 1,
    square: (x) => Math.tanh(4 * Math.cos(x)),
    saw: (x) => 1 - pwWrap(x) / Math.PI,
  };
  const POINT_WAVE_ARRANGEMENTS = ['manual', 'ring', 'line', 'grid', 'random'];
  // Slot defaults for sources 1..12 (x, y in % of the drawable area; wavelength mm; phase degrees).
  const POINT_WAVE_DEFAULT_SOURCES = [
    { x: 28, y: 32, wavelength: 38, phase: 0, amplitude: 1 },
    { x: 72, y: 38, wavelength: 44, phase: 60, amplitude: 1 },
    { x: 50, y: 72, wavelength: 52, phase: 120, amplitude: 1 },
    { x: 17, y: 44, wavelength: 33, phase: 188, amplitude: 1 },
    { x: 79, y: 32, wavelength: 40, phase: 235, amplitude: 1 },
    { x: 41, y: 83, wavelength: 47, phase: 282, amplitude: 1 },
    { x: 34, y: 20, wavelength: 54, phase: 329, amplitude: 1 },
    { x: 82, y: 62, wavelength: 36, phase: 16, amplitude: 1 },
    { x: 19, y: 63, wavelength: 43, phase: 63, amplitude: 1 },
    { x: 64, y: 19, wavelength: 50, phase: 110, amplitude: 1 },
    { x: 60, y: 82, wavelength: 32, phase: 157, amplitude: 1 },
    { x: 21, y: 33, wavelength: 39, phase: 204, amplitude: 1 },
  ];
  const pwClamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  const pwFinite = (v, d) => (Number.isFinite(Number(v)) && v !== null && v !== '' ? Number(v) : d);

  const pointWaveBoundsFromApp = () => {
    const V = window.Vectura || {};
    const profile = V.appInstance && V.appInstance.engine && V.appInstance.engine.currentProfile;
    const width = (profile && profile.width) || 210;
    const height = (profile && profile.height) || 297;
    const m = pwFinite(V.SETTINGS && V.SETTINGS.margin, 20);
    return { width, height, m, dW: width - m * 2, dH: height - m * 2 };
  };
  const resolvePointWaveBounds = (meta, evaluatorBounds) => {
    const b = (meta && meta.bounds) || evaluatorBounds || pointWaveBoundsFromApp();
    const m = pwFinite(b.m, 0);
    const width = pwFinite(b.width, 210);
    const height = pwFinite(b.height, 297);
    return { m, dW: pwFinite(b.dW, width - m * 2), dH: pwFinite(b.dH, height - m * 2) };
  };

  // Slot i of the layer: the stored entry (per key) over the default table.
  const pointWaveSlot = (noiseDef, i) => {
    const def = POINT_WAVE_DEFAULT_SOURCES[i];
    const stored = Array.isArray(noiseDef?.waveSources) ? noiseDef.waveSources[i] : null;
    const pick = (k) => (stored && stored[k] !== undefined ? stored[k] : def[k]);
    return {
      x: pwClamp(pwFinite(pick('x'), def.x), -50, 150),
      y: pwClamp(pwFinite(pick('y'), def.y), -50, 150),
      wavelength: pwClamp(pwFinite(pick('wavelength'), def.wavelength), 2, 400),
      phase: (pwFinite(pick('phase'), def.phase) * Math.PI) / 180,
      amplitude: pwClamp(pwFinite(pick('amplitude'), def.amplitude), 0, 4),
    };
  };

  // Placement in page mm: manual per-source X/Y, or an arrangement; then rotation about the drawable
  // centre and seeded jitter (seed + 313 random, seed + 517 jitter).
  const placePointWaveSources = (noiseDef, seed, bounds) => {
    const { m, dW, dH } = bounds;
    const count = pwClamp(Math.round(pwFinite(noiseDef?.waveSourceCount, 3)), 1, PW_MAX_SOURCES);
    const raw = [];
    for (let i = 0; i < count; i++) raw.push(pointWaveSlot(noiseDef, i));
    const ccx = m + dW / 2;
    const ccy = m + dH / 2;
    const n = raw.length;
    const minDim = Math.min(dW, dH);
    const arrangement = POINT_WAVE_ARRANGEMENTS.includes(noiseDef?.waveArrangement) ? noiseDef.waveArrangement : 'manual';
    const R = (pwClamp(pwFinite(noiseDef?.waveArrangeRadius, 60), 0, 150) / 100) * (minDim / 2);
    const SeededRNG = window.Vectura && window.Vectura.SeededRNG;
    const seedInt = Math.round(pwFinite(seed, 0));
    const placeRng = SeededRNG ? new SeededRNG(seedInt + 313) : { nextFloat: Math.random };
    let out = raw.map((s, i) => {
      let px = m + (dW * s.x) / 100;
      let py = m + (dH * s.y) / 100;
      if (arrangement === 'ring') {
        const a = -Math.PI / 2 + (i / n) * PW_TAU;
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
    const rot = (pwFinite(noiseDef?.waveArrangeRotation, 0) * Math.PI) / 180;
    if (rot !== 0) {
      const c = Math.cos(rot);
      const sn = Math.sin(rot);
      out = out.map((s) => {
        const dx = s.px - ccx;
        const dy = s.py - ccy;
        return { ...s, px: ccx + dx * c - dy * sn, py: ccy + dx * sn + dy * c };
      });
    }
    const jitter = (pwClamp(pwFinite(noiseDef?.waveJitter, 0), 0, 50) / 100) * minDim;
    if (jitter > 0) {
      const jr = SeededRNG ? new SeededRNG(seedInt + 517) : { nextFloat: Math.random };
      out = out.map((s) => {
        const a = jr.nextFloat() * PW_TAU;
        const d = jitter * Math.sqrt(jr.nextFloat());
        return { ...s, px: s.px + Math.cos(a) * d, py: s.py + Math.sin(a) * d };
      });
    }
    const wave = POINT_WAVE_FORMS[noiseDef?.waveform] || POINT_WAVE_FORMS.sine;
    const att = pwClamp(pwFinite(noiseDef?.waveAttenuation, 0), 0, 100) / 100;
    const k = att > 0 ? (att * 4) / Math.max(1, Math.hypot(dW, dH)) : 0;
    return { sources: out, wave, k };
  };

  const createEvaluator = ({ noise, seed = 0, bounds = null } = {}) => {
    // Placed point-wave sources, per noise layer object (an evaluator lives for one generate).
    const pointWaveCache = new WeakMap();
    const baseNoise = (x, y) => noise.noise2D(x, y);
    // Hash constants from Inigo Quilez value-noise technique (iquilezles.org/articles/morenoise)
    const hash2D = (x, y) => {
      const n = Math.sin(x * 127.1 + y * 311.7 + seed * 0.1) * 43758.5453;
      return n - Math.floor(n);
    };
    const smoothstep = (t) => t * t * (3 - 2 * t);
    const valueNoise = (x, y, localSeed = 0, smooth = true) => {
      const xi = Math.floor(x);
      const yi = Math.floor(y);
      const xf = x - xi;
      const yf = y - yi;
      const u = smooth ? smoothstep(xf) : xf;
      const v = smooth ? smoothstep(yf) : yf;
      const sx = localSeed * 0.17;
      const sy = localSeed * 0.11;
      const n00 = hash2D(xi + sx, yi + sy);
      const n10 = hash2D(xi + 1 + sx, yi + sy);
      const n01 = hash2D(xi + sx, yi + 1 + sy);
      const n11 = hash2D(xi + 1 + sx, yi + 1 + sy);
      const x1 = lerp(n00, n10, u);
      const x2 = lerp(n01, n11, u);
      const val = lerp(x1, x2, v);
      return val * 2 - 1;
    };
    const cellularData = (x, y, jitter = 1) => {
      const xi = Math.floor(x);
      const yi = Math.floor(y);
      let f1 = Infinity;
      let f2 = Infinity;
      for (let dx = -1; dx <= 1; dx++) {
        for (let dy = -1; dy <= 1; dy++) {
          const cx = xi + dx + hash2D(xi + dx, yi + dy) * jitter;
          const cy = yi + dy + hash2D(xi + dx + 7.21, yi + dy + 3.17) * jitter;
          const dist = Math.hypot(x - cx, y - cy);
          if (dist < f1) {
            f2 = f1;
            f1 = dist;
          } else if (dist < f2) {
            f2 = dist;
          }
        }
      }
      return { f1, f2 };
    };
    const cellularNoise = (x, y, jitter = 1) => {
      const { f1 } = cellularData(x, y, jitter);
      const v = Math.max(0, Math.min(1, 1 - f1));
      return v * 2 - 1;
    };
    const perlinNoise = (x, y, localSeed = 0) => {
      const xi = Math.floor(x);
      const yi = Math.floor(y);
      const xf = x - xi;
      const yf = y - yi;
      const u = smoothstep(xf);
      const v = smoothstep(yf);
      const sx = localSeed * 0.17;
      const sy = localSeed * 0.11;
      const grad = (hx, hy, dx, dy) => {
        const h = hash2D(hx, hy) * Math.PI * 2;
        return Math.cos(h) * dx + Math.sin(h) * dy;
      };
      const g00 = grad(xi + sx, yi + sy, xf, yf);
      const g10 = grad(xi + 1 + sx, yi + sy, xf - 1, yf);
      const g01 = grad(xi + sx, yi + 1 + sy, xf, yf - 1);
      const g11 = grad(xi + 1 + sx, yi + 1 + sy, xf - 1, yf - 1);
      const x1 = lerp(g00, g10, u);
      const x2 = lerp(g01, g11, u);
      const val = lerp(x1, x2, v);
      return Math.max(-1, Math.min(1, val * 1.414));
    };

    // Fractal (fbm): a genuine fractal sum, owned by `evaluate` so EVERY consumer gets its
    // Octaves / Lacunarity / Gain (including the algorithms that call `evaluate` directly).
    // Each octave samples the base noise at lacunarity^i times the frequency, through a fixed
    // per-octave offset so the octaves are decorrelated (they are not rescaled copies of one
    // field, which is what Simplex + octaves is). `sampleScalar` does not loop octaves for this
    // type: the loop lives here, once. Output stays in [-1, 1] (weights are normalised).
    const fractalNoise = (x, y, noiseDef) => {
      const octaves = Math.max(1, Math.floor(noiseDef?.octaves ?? 1));
      const gain = Math.max(0.05, Math.min(1, noiseDef?.gain ?? 0.5));
      const lacunarity = Math.max(1.05, noiseDef?.lacunarity ?? 2);
      let total = 0;
      let amp = 1;
      let freq = 1;
      let norm = 0;
      for (let i = 0; i < octaves; i++) {
        total += baseNoise(x * freq + FRACTAL_OFFSET_X * (i + 1), y * freq + FRACTAL_OFFSET_Y * (i + 1)) * amp;
        norm += amp;
        amp *= gain;
        freq *= lacunarity;
      }
      return norm ? total / norm : total;
    };

    const pointWaveValue = (noiseDef, meta) => {
      const b = resolvePointWaveBounds(meta, bounds);
      let cached = pointWaveCache.get(noiseDef);
      if (!cached || cached.m !== b.m || cached.dW !== b.dW || cached.dH !== b.dH) {
        cached = { m: b.m, dW: b.dW, dH: b.dH, ...placePointWaveSources(noiseDef, noiseDef.seed ?? seed, b) };
        pointWaveCache.set(noiseDef, cached);
      }
      const wx = meta.worldX ?? 0;
      const wy = meta.worldY ?? 0;
      const { sources, wave, k } = cached;
      let v = 0;
      for (let s = 0; s < sources.length; s++) {
        const src = sources[s];
        const d = Math.hypot(wx - src.px, wy - src.py);
        let term = src.amplitude * wave((PW_TAU * d) / src.wavelength + src.phase);
        if (k > 0) term *= Math.exp(-k * d);
        v += term;
      }
      return v;
    };

    const evaluate = (x, y, noiseDef, meta = {}) => {
      const noiseType = noiseDef?.type || 'simplex';
      if (noiseType === 'fbm') return fractalNoise(x, y, noiseDef);
      if (noiseType === 'pointWave') return pointWaveValue(noiseDef, meta);
      const n = baseNoise(x, y);
      // Plain simplex falls through the switch to `default: return n`; skip the
      // derived-parameter setup below (hot path of every displacement).
      if (noiseType === 'simplex') return n;
      const patternScale = Math.max(0.1, noiseDef?.patternScale ?? 1);
      const warpStrength = Math.max(0, noiseDef?.warpStrength ?? 1);
      const cellScale = Math.max(0.1, noiseDef?.cellularScale ?? 1);
      const cellJitter = Math.max(0, Math.min(1, noiseDef?.cellularJitter ?? 1));
      const stepsCount = Math.max(2, Math.round(noiseDef?.stepsCount ?? 5));
      const localSeed = noiseDef?.seed ?? 0;
      const px = x * patternScale;
      const py = y * patternScale;
      const wp = n * warpStrength * 0.5;

      switch (noiseType) {
        case 'ridged':
          return (1 - Math.abs(n)) * 2 - 1;
        case 'billow':
          return Math.abs(n) * 2 - 1;
        case 'value':
          return valueNoise(x, y, localSeed, false);
        case 'value-smooth':
          return valueNoise(x, y, localSeed, true);
        case 'perlin':
          return perlinNoise(x, y, localSeed);
        case 'turbulence': {
          const n2 = baseNoise(x * 2, y * 2);
          const n3 = baseNoise(x * 4, y * 4);
          const t = (Math.abs(n) + Math.abs(n2) * 0.5 + Math.abs(n3) * 0.25) / 1.75;
          return t * 2 - 1;
        }
        case 'stripes':
          return Math.sin(px * 2 + wp * 3);
        case 'marble':
          return Math.sin((px + py) * 1.5 + wp * 4);
        case 'steps': {
          const shift = ((localSeed * 0.13) % 1 + 1) % 1;
          const t = ((n + 1) / 2 + shift) % 1;
          const stepped = Math.round(t * (stepsCount - 1)) / (stepsCount - 1);
          return stepped * 2 - 1;
        }
        case 'facet': {
          const t = (n + 1) / 2;
          const stepped = Math.floor(t * stepsCount) / stepsCount;
          return stepped * 2 - 1;
        }
        case 'sawtooth': {
          const t = ((px + py * 0.25 + wp) % 1 + 1) % 1;
          return t * 2 - 1;
        }
        case 'triangle': {
          const posmod = (a, b) => ((a % b) + b) % b;
          const wx = Math.abs(posmod(px * 1.5 + wp, 2) - 1);
          const wy = Math.abs(posmod(py * 1.5 + wp, 2) - 1);
          return (wx + wy) - 1;
        }
        case 'polygon': {
          const sides = Math.max(3, Math.round(noiseDef?.polygonSides ?? 6));
          const radius = Math.max(0.1, noiseDef?.polygonRadius ?? 2);
          const rotation = ((noiseDef?.polygonRotation ?? 0) * Math.PI) / 180;
          const outline = Math.max(0, noiseDef?.polygonOutline ?? 0);
          const edge = Math.max(0, noiseDef?.polygonEdgeRadius ?? 0);
          const tileScale = Math.max(0.001, noiseDef?.polygonTileScale ?? 1);
          const tileShiftX = noiseDef?.polygonTileShiftX ?? 0;
          const tileShiftY = noiseDef?.polygonTileShiftY ?? 0;
          const rx = px * tileScale + tileShiftX;
          const ry = py * tileScale + tileShiftY;
          const ang = Math.atan2(ry, rx) - rotation;
          const sector = (Math.PI * 2) / sides;
          const rel = ((ang % sector) + sector) % sector;
          const dist = Math.cos(Math.PI / sides) / Math.cos(rel - Math.PI / sides);
          const maxR = radius * dist;
          const r = Math.hypot(rx, ry);
          const sd = r - maxR;
          const blendShape = (d) => {
            if (edge <= 0) return d <= 0 ? 1 : -1;
            const t = Math.max(0, Math.min(1, (d + edge) / (edge * 2)));
            return 1 - t * 2;
          };
          if (outline > 0) {
            const half = outline / 2;
            return blendShape(Math.abs(sd) - half);
          }
          return blendShape(sd);
        }
        case 'warp':
          return baseNoise(x + n * 1.5 * warpStrength, y + n * 1.5 * warpStrength);
        case 'cellular':
          return cellularNoise(x * cellScale, y * cellScale, cellJitter);
        case 'voronoi': {
          const { f1 } = cellularData(x * cellScale, y * cellScale, cellJitter);
          const v = Math.max(0, Math.min(1, f1));
          return v * 2 - 1;
        }
        case 'crackle': {
          const { f1, f2 } = cellularData(x * cellScale, y * cellScale, cellJitter);
          const edge = Math.max(0, Math.min(1, (f2 - f1) * 3));
          return (1 - edge) * 2 - 1;
        }
        case 'swirl': {
          const rx = px + Math.sin(py * 2 + wp) * 0.5;
          const ry = py + Math.cos(px * 2 + wp) * 0.5;
          return Math.sin((rx + ry) * 3);
        }
        case 'radial': {
          const r = Math.hypot(px, py);
          const bands = Math.sin(r * Math.PI * 6 + wp * 4);
          const wobble = baseNoise(px * 0.7 + localSeed * 0.13, py * 0.7 - localSeed * 0.17) * 0.2;
          return Math.max(-1, Math.min(1, bands + wobble));
        }
        case 'checker': {
          const cx = Math.floor((px + wp * 0.5) * 4);
          const cy = Math.floor((py + wp * 0.5) * 4);
          return (cx + cy) % 2 === 0 ? 1 : -1;
        }
        case 'zigzag': {
          const posmod = (a, b) => ((a % b) + b) % b;
          const zig = Math.abs(posmod(py * 2, 2) - 1) * 2 - 1;
          const t = Math.abs(posmod(px * 2 + zig + wp * 2, 2) - 1);
          return (1 - t) * 2 - 1;
        }
        case 'ripple': {
          const rx = px + wp * 0.5;
          const ry = py + wp * 0.5;
          const r = Math.hypot(rx, ry);
          const ang = Math.atan2(ry, rx);
          return Math.sin(r * Math.PI * 8 + Math.sin(ang * 6 + wp * 2) * 0.5 + wp * 0.7);
        }
        case 'spiral': {
          const rx = px + wp * 0.5;
          const ry = py + wp * 0.5;
          const ang = Math.atan2(ry, rx);
          const rad = Math.hypot(rx, ry);
          return Math.sin(ang * 4 + rad * 2 + wp * 2);
        }
        case 'grain':
          return hash2D(x * 10, y * 10) * 2 - 1;
        case 'crosshatch': {
          const lx = Math.pow(Math.abs(Math.sin(px * 3 + wp * 2)), 8);
          const ly = Math.pow(Math.abs(Math.sin(py * 3 + wp * 2)), 8);
          return Math.max(lx, ly) * 2 - 1;
        }
        case 'pulse': {
          const t = Math.abs(Math.sin((px + wp) * 2) * Math.cos((py + wp) * 2));
          return t * 2 - 1;
        }
        case 'domain': {
          const wx = baseNoise(x * 1.7, y * 1.7) * warpStrength;
          const wy = baseNoise(x * 1.7 + 5.2, y * 1.7 + 1.3) * warpStrength;
          return baseNoise(x + wx, y + wy);
        }
        case 'weave': {
          const wx = Math.sin((px + wp) * 2);
          const wy = Math.sin((py + wp) * 2);
          return wx * wy;
        }
        case 'moire': {
          const a = Math.sin(px * 2 + wp * 0.5);
          const b = Math.sin(py * 2.2 + wp * 0.5);
          return (a + b) * 0.5;
        }
        case 'dunes':
          return (1 - Math.pow(Math.abs(Math.sin(px * 2 + wp * 3)), 0.5)) * 2 - 1;
        case 'image': {
          const lumAt = createImageLumaSampler(noiseDef);
          if (!lumAt) return n;
          const wrap = noiseDef?.tileMode !== 'off';
          const noiseStyle = noiseDef?.noiseStyle || 'linear';
          const noiseThreshold = Math.max(0, Math.min(1, noiseDef?.noiseThreshold ?? 0));
          const microFreq = Math.max(0, noiseDef?.microFreq ?? 0);
          let u = x;
          let v = y;
          if (!wrap) {
            u += 0.5;
            v += 0.5;
          }
          // Post-effects [0,1] luminance — identical to the inlined pipeline that
          // used to live here, now shared with the raster-plane base heightfield.
          let lum = lumAt(u, v);
          let impact = 1 - lum;
          switch (noiseStyle) {
            case 'curve':
              impact = impact * impact;
              break;
            case 'angled':
              impact = Math.max(0, (impact - 0.5) * 2);
              break;
            case 'noisy':
              impact = clamp01(impact + n * 0.25);
              break;
            default:
              break;
          }
          if (noiseThreshold > 0) {
            impact = impact >= noiseThreshold ? 1 : impact / noiseThreshold;
          }
          let value = (lum * 2 - 1) * impact;
          if (microFreq > 0) {
            const wx = meta.worldX ?? x;
            const wy = meta.worldY ?? y;
            const wave = Math.sin((wx + wy) * (microFreq / 2) * Math.PI * 2);
            value += wave * impact * 0.5;
          }
          return Math.max(-1, Math.min(1, value));
        }
        default:
          return n;
      }
    };

    const sampleScalar = (x, y, noiseDef, meta = {}) => {
      if (noiseDef?.type === 'pointWave') {
        const m = meta.worldX !== undefined && meta.worldY !== undefined
          ? meta
          : { ...meta, worldX: meta.worldX ?? x, worldY: meta.worldY ?? y };
        return pointWaveValue(noiseDef, m);
      }
      const zoom = resolveEffectiveZoom(noiseDef, noiseDef?.zoom ?? 1);
      const baseFreq = Math.max(0.05, noiseDef?.freq ?? 1);
      const angle = ((noiseDef?.angle ?? 0) * Math.PI) / 180;
      const cosA = Math.cos(angle);
      const sinA = Math.sin(angle);
      const shiftX = noiseDef?.shiftX ?? 0;
      const shiftY = noiseDef?.shiftY ?? 0;
      const gain = Math.max(0.05, Math.min(1, noiseDef?.gain ?? 0.5));
      const lacunarity = Math.max(1.05, noiseDef?.lacunarity ?? 2);
      // Fractal runs its own octave loop inside `evaluate`; looping here too would apply them twice.
      const layeredOctaves = noiseDef?.type === 'fbm' ? 1 : Math.max(1, Math.floor(noiseDef?.octaves ?? 1));
      let total = 0;
      let amp = 1;
      let freq = 1;
      let norm = 0;
      for (let i = 0; i < layeredOctaves; i++) {
        const tx = x * zoom * baseFreq * freq + shiftX;
        const ty = y * zoom * baseFreq * freq + shiftY;
        const rx = tx * cosA - ty * sinA;
        const ry = tx * sinA + ty * cosA;
        // Callers that already carry worldX/worldY (displacePaths) pass their meta
        // straight through: evaluate only reads it, so no per-octave copy is needed.
        const m = meta.worldX !== undefined && meta.worldY !== undefined
          ? meta
          : { ...meta, worldX: meta.worldX ?? x, worldY: meta.worldY ?? y };
        total += evaluate(rx, ry, noiseDef, m) * amp;
        norm += amp;
        amp *= gain;
        freq *= lacunarity;
      }
      return norm ? total / norm : total;
    };

    return {
      evaluate,
      sampleScalar,
    };
  };

  // ---------------------------------------------------------------------------
  // defaultConfigFor(algorithmId, params)
  //
  // Returns a Noise Rack–shaped default config for an algorithm whose `p.noises`
  // is empty / missing / invalid, expressed in the same schema the UI authors
  // (so it can be passed through the rack pipeline as if a user had built it).
  //
  // Return shape: `{ stack: NoiseLayer[], layer: NoiseLayer }`
  //   - `stack` is the default noise stack (may be empty for algorithms whose
  //     out-of-the-box behavior is "no displacement").
  //   - `layer` is the canonical default layer "shape" used as a merge base when
  //     user-supplied layers omit fields. It's also what populates `stack` for
  //     algorithms whose default is a single legacy layer.
  //
  // Each branch mirrors today's legacyNoise/defaultLayer object byte-for-byte
  // so the refactor is behavior-preserving.
  // ---------------------------------------------------------------------------
  const baseLayerShape = () => ({
    enabled: true,
    type: 'simplex',
    blend: 'add',
    amplitude: 1,
    zoom: 0.02,
    freq: 1,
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
    octaves: 1,
    lacunarity: 2,
    gain: 0.5,
    noiseStyle: 'linear',
    noiseThreshold: 0,
    imageWidth: 1,
    imageHeight: 1,
    microFreq: 0,
    imageInvertColor: false,
    imageInvertOpacity: false,
    imageId: '',
    imageName: '',
    imagePreview: '',
    imageAlgo: 'luma',
    imageEffects: [],
    polygonZoomReference: 0.02,
    polygonRadius: 2,
    polygonSides: 6,
    polygonRotation: 0,
    polygonOutline: 0,
    polygonEdgeRadius: 0,
  });

  const defaultConfigFor = (algorithmId, params = {}) => {
    const p = params || {};
    switch (algorithmId) {
      case 'topo': {
        const layer = {
          ...baseLayerShape(),
          type: p.noiseType || 'simplex',
          zoom: p.noiseScale ?? 0.003,
          shiftX: p.noiseOffsetX ?? 0,
          shiftY: p.noiseOffsetY ?? 0,
          octaves: p.octaves ?? 3,
          lacunarity: p.lacunarity ?? 2.0,
          gain: p.gain ?? 0.5,
          imageId: p.noiseImageId || '',
          imageName: p.noiseImageName || '',
          imageAlgo: p.imageAlgo || 'luma',
          polygonZoomReference: p.noiseScale ?? 0.003,
        };
        return { stack: [layer], layer };
      }
      case 'phylla': {
        const layer = {
          ...baseLayerShape(),
          type: p.noiseType || 'simplex',
          zoom: p.noiseScale ?? 0.05,
          polygonZoomReference: p.noiseScale ?? 0.05,
        };
        return { stack: [layer], layer };
      }
      case 'terrain': {
        // Terrain's pre-refactor default was an EMPTY rack stack — the
        // mountain/valley pipeline drives the heightfield; rack noise is purely
        // additive when the user explicitly authors a layer. Preserve that.
        const layer = {
          ...baseLayerShape(),
          id: 'noise-1',
          amplitude: 0,
          zoom: 0.01,
          polygonZoomReference: 0.01,
        };
        return { stack: [], layer };
      }
      default: {
        const layer = baseLayerShape();
        return { stack: [layer], layer };
      }
    }
  };

  // ---------------------------------------------------------------------------
  // createStackSampler(opts) / sampleStack(layers, x, y, meta)
  //
  // The one shared per-layer stack loop: drop disabled layers, sample each layer
  // (rotate / shift / zoom / evaluate), scale by its amplitude, and blend it into
  // the running value with its own blend mode. The first layer's blend is a
  // no-op (combineBlend returns the value when nothing is combined yet), unless
  // the caller seeds a base value (Flow Field's base flow), in which case the
  // first layer blends against that base.
  //
  // Algorithms differ only in how a layer maps a point to noise space, so that
  // step is the `project` hook; the default is the rack's own sampleScalar.
  //   opts.layers        rack layers (already merged with the algorithm's defaults)
  //   opts.rack          an evaluator from createEvaluator, or opts.noise + opts.seed
  //   opts.project       (layer, rack, index) => (x, y, ctx) => raw layer value.
  //                      Default: rack.sampleScalar(x, y, layer, ctx || { worldX: x, worldY: y }).
  //   opts.amplitude     (layer) => weight. Default: layer.amplitude ?? 1.
  //   opts.maxAmplitude  hatch-blend normaliser. Default: sum |amplitude ?? 0| over
  //                      the enabled layers, or 1 when that is 0.
  // Returns sample(x, y, ctx, base): the blended value, or `base` (undefined by
  // default) when no layer is enabled. `ctx` is handed to every projection
  // unchanged. sample.layers / sample.maxAmplitude / sample.count expose the
  // resolved stack.
  // ---------------------------------------------------------------------------
  const stackMaxAmplitude = (layers) =>
    layers.reduce((sum, layer) => sum + Math.abs(layer.amplitude ?? 0), 0) || 1;

  const createStackSampler = (opts = {}) => {
    const layers = (Array.isArray(opts.layers) ? opts.layers : []).filter((layer) => layer && layer.enabled !== false);
    const rack = opts.rack || createEvaluator({ noise: opts.noise, seed: opts.seed ?? 0 });
    const maxAmplitude = opts.maxAmplitude !== undefined ? opts.maxAmplitude : stackMaxAmplitude(layers);
    const amplitudeOf = typeof opts.amplitude === 'function' ? opts.amplitude : (layer) => layer.amplitude ?? 1;
    const project = typeof opts.project === 'function'
      ? opts.project
      : (layer) => (x, y, ctx) => rack.sampleScalar(x, y, layer, ctx || { worldX: x, worldY: y });
    const samplers = layers.map((layer, index) => project(layer, rack, index));
    const amps = layers.map((layer) => amplitudeOf(layer));
    const blends = layers.map((layer) => layer.blend || 'add');
    const count = layers.length;
    const sample = (x, y, ctx, base) => {
      let combined = base;
      for (let i = 0; i < count; i += 1) {
        const value = samplers[i](x, y, ctx) * amps[i];
        combined = combineBlend({ combined, value, blend: blends[i], maxAmplitude });
      }
      return combined;
    };
    sample.layers = layers;
    sample.maxAmplitude = maxAmplitude;
    sample.count = count;
    sample.rack = rack;
    return sample;
  };

  // One-shot form for a single point. `meta` carries the evaluator (meta.rack, or
  // meta.noise + meta.seed) and any createStackSampler option; the rest of meta is
  // passed to the default projection as the evaluate meta. Hot loops should build
  // a sampler once with createStackSampler instead.
  const sampleStack = (layers, x, y, meta = {}) => {
    const { rack, noise, seed, project, amplitude, maxAmplitude, base, ...evalMeta } = meta || {};
    const sample = createStackSampler({ layers, rack, noise, seed, project, amplitude, maxAmplitude });
    const ctx = evalMeta.worldX !== undefined || evalMeta.worldY !== undefined
      ? { ...evalMeta, worldX: evalMeta.worldX ?? x, worldY: evalMeta.worldY ?? y }
      : undefined;
    return sample(x, y, ctx, base);
  };

  // Path displacement: the Noise Rack kernel extracted from svgdistort.js
  // (which stays the parity oracle). Every point moves by the stack's x/y
  // samples; the y sample reads at (x + offset, y + offset). Returns new
  // paths (meta carried by reference), never mutating the input. Used by the
  // Noise displace effect.
  //   opts: { noise (SimpleNoise), seed, offset = 4000, limitExtremes }
  const displacePaths = (paths, noises, opts = {}) => {
    const layers = (Array.isArray(noises) ? noises : []).filter((nl) => nl && nl.enabled !== false);
    if (!layers.length) return (paths || []).map((p) => {
      const out = p.map((pt) => ({ x: pt.x, y: pt.y }));
      if (p.meta) out.meta = p.meta;
      return out;
    });
    const offset = Number.isFinite(opts.offset) ? opts.offset : 4000;
    const rack = createEvaluator({ noise: opts.noise, seed: opts.seed ?? 0 });
    const maxAmp = layers.reduce((sum, nl) => sum + Math.abs(nl.amplitude ?? 0), 0) || 1;
    // Per-layer setup hoisted out of the per-point loop; one shared meta object
    // (sampleScalar/evaluate only read it) instead of two allocations per sample.
    const amps = layers.map((nl) => nl.amplitude ?? 1);
    const blends = layers.map((nl) => nl.blend || 'add');
    const meta = { worldX: 0, worldY: 0 };
    return (paths || []).map((path) => {
      const out = path.map((pt) => {
        const { x, y } = pt;
        let cx;
        let cy;
        meta.worldX = x;
        meta.worldY = y;
        for (let li = 0; li < layers.length; li += 1) {
          const nl = layers[li];
          const amp = amps[li];
          const dx = rack.sampleScalar(x, y, nl, meta) * amp;
          const dy = rack.sampleScalar(x + offset, y + offset, nl, meta) * amp;
          cx = cx === undefined ? dx : combineBlend({ combined: cx, value: dx, blend: blends[li], maxAmplitude: maxAmp });
          cy = cy === undefined ? dy : combineBlend({ combined: cy, value: dy, blend: blends[li], maxAmplitude: maxAmp });
        }
        let mx = cx ?? 0;
        let my = cy ?? 0;
        if (opts.limitExtremes) {
          const mag = Math.hypot(mx, my);
          if (mag > 1e-9) {
            const k = (maxAmp * Math.tanh(mag / maxAmp)) / mag;
            mx *= k;
            my *= k;
          }
        }
        return pt.c ? { x: x + mx, y: y + my, c: 1 } : { x: x + mx, y: y + my };
      });
      if (path.meta) out.meta = path.meta;
      return out;
    });
  };

  window.Vectura.NoiseRack = {
    name: 'Noise Rack',
    version: 1,
    combineBlend,
    migrateLegacyFbm,
    migrateLegacyPresetEntry,
    createEvaluator,
    createImageLumaSampler,
    resolveEffectiveZoom,
    defaultConfigFor,
    baseLayerShape,
    displacePaths,
    createStackSampler,
    sampleStack,
    stackMaxAmplitude,
    POINT_WAVE_DEFAULT_SOURCES,
    POINT_WAVE_FORMS,
    placePointWaveSources,
  };
})();
