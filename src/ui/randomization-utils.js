/**
 * Randomization helpers for layer parameters.
 */
(() => {
  // Browser path uses the consolidated Vectura.AlgorithmUtils. Node test path
  // (require(...) without a window global) falls back to an inline copy that
  // matches AlgorithmUtils.clamp byte-for-byte.
  const algorithmUtils = (typeof window !== 'undefined' && window.Vectura && window.Vectura.AlgorithmUtils) || null;
  const clamp = algorithmUtils
    ? algorithmUtils.clamp
    : (value, min, max) => Math.min(max, Math.max(min, value));
  const roundToStep = (value, step) => (step ? Math.round(value / step) * step : value);

  const randomInRange = (min, max, random = Math.random) => min + random() * (max - min);

  const safeRange = (min, max) => {
    const span = max - min;
    if (span <= 0) return { min, max };
    const pad = span * 0.1;
    const minSafe = min + pad;
    const maxSafe = max - pad;
    if (maxSafe <= minSafe) return { min, max };
    return { min: minSafe, max: maxSafe };
  };

  const roundStep = (value, step, min, max) => {
    const snapped = roundToStep(value, step);
    return clamp(snapped, min, max);
  };

  const pickRandom = (items, random = Math.random) => {
    if (!Array.isArray(items) || !items.length) return null;
    return items[Math.floor(random() * items.length)] || null;
  };

  // Output controls (how the finished line is drawn and plotted) are not part of the figure:
  // presets deliberately preserve them (algo-config-panel OUTPUT_CONTROL_KEYS), so Randomize
  // leaves them alone too. Otherwise a preset picked after Randomize no longer matches its
  // thumbnail (deep-audit F24).
  const OUTPUT_CONTROL_KEYS = new Set(['smoothing', 'simplify', 'curves']);

  // Layers whose noise stack lives in params.noises but has no source-specific rack, so the
  // wavetable rack and defs drive it (deep-audit F24: terrain and rainfall were never randomized).
  const WAVE_RACK_LAYER_TYPES = new Set(['terrain', 'rainfall', 'moire', 'radialRays' /* w2-gen-c */]);

  // Blends that read the field underneath. With nothing under the FIRST layer they cancel the
  // field (hatch/min) or leave it flat, which blanks the layer (deep-audit F16).
  const TOPO_FIRST_LAYER_BLENDS = ['add', 'subtract'];
  const TOPO_FIRST_LAYER_MIN_WEIGHT = 0.4;
  const TOPO_SHAPE_ONLY_TYPES = ['polygon'];
  // How far above the Gray-Scott saddle-node line a custom Kill may sit and still grow (measured).
  const RD_KILL_MARGIN = 0.004;

  const guardTopoBaseNoise = (noises) => {
    if (!Array.isArray(noises)) return;
    const base = noises.find((n) => n && n.enabled !== false);
    if (!base) return;
    if (!TOPO_FIRST_LAYER_BLENDS.includes(base.blend)) base.blend = 'add';
    // Polygon is a two-level shape mask (inside +1, outside -1). As the base field it has one edge at
    // most, and at a small Noise Scale the whole page sits inside it: a flat field, a blank layer.
    if (TOPO_SHAPE_ONLY_TYPES.includes(base.type)) base.type = 'simplex';
    if (!Number.isFinite(base.amplitude) || Math.abs(base.amplitude) < TOPO_FIRST_LAYER_MIN_WEIGHT) {
      base.amplitude = base.amplitude < 0 ? -TOPO_FIRST_LAYER_MIN_WEIGHT : TOPO_FIRST_LAYER_MIN_WEIGHT;
    }
  };

  const randomizeNoise = ({ noise, waveNoiseDefs, random = Math.random }) => {
    if (!noise || typeof noise !== 'object') return;
    (waveNoiseDefs || []).forEach((def) => {
      if (def.showIf && !def.showIf(noise)) return;

      if (def.type === 'select') {
        const options = def.options || [];
        const available = def.randomExclude
          ? options.filter((opt) => !def.randomExclude.includes(opt.value))
          : options;
        const picked = pickRandom(available, random);
        if (picked) noise[def.key] = picked.value;
        return;
      }

      if (def.type === 'checkbox') {
        noise[def.key] = random() > 0.5;
        return;
      }

      if (def.type === 'angle' || def.type === 'range') {
        const randMin = Number.isFinite(def.randomMin) ? def.randomMin : def.min;
        const randMax = Number.isFinite(def.randomMax) ? def.randomMax : def.max;
        const range = safeRange(randMin, randMax);
        const step = def.step ?? 1;
        noise[def.key] = roundStep(randomInRange(range.min, range.max, random), step, def.min, def.max);
      }
    });
  };

  const applyShapePackBias = (params, random = Math.random) => {
    params.count = roundStep(randomInRange(300, 780, random), 20, 20, 800);
    params.minR = roundStep(randomInRange(0.5, 5.5, random), 0.5, 0.5, 200);
    const maxTarget = Math.max(params.minR + 4, randomInRange(18, 70, random));
    params.maxR = roundStep(maxTarget, 0.5, 0.5, 200);
    params.padding = roundStep(randomInRange(0, 2, random), 0.5, 0, 10);
    params.attempts = roundStep(randomInRange(1800, 5000, random), 100, 100, 5000);
    if (params.shape === 'polygon') {
      params.segments = roundStep(randomInRange(4, 24, random), 1, 3, 64);
    }
  };

  const applyPetalisBias = (params, random = Math.random) => {
    const dualMode = random() < 0.35;
    params.ringMode = dualMode ? 'dual' : 'single';

    if (dualMode) {
      params.innerCount = roundStep(randomInRange(40, 170, random), 1, 5, 400);
      params.outerCount = roundStep(randomInRange(80, 260, random), 1, 5, 600);
      params.count = roundStep(params.innerCount + params.outerCount, 1, 5, 800);
      params.ringSplit = roundStep(randomInRange(0.25, 0.62, random), 0.01, 0.15, 0.85);
    } else {
      params.count = roundStep(randomInRange(90, 330, random), 1, 5, 800);
    }

    params.countJitter = roundStep(randomInRange(0.01, 0.16, random), 0.01, 0, 0.5);
    params.sizeJitter = roundStep(randomInRange(0.03, 0.2, random), 0.01, 0, 0.5);
    params.rotationJitter = roundStep(randomInRange(2, 16, random), 1, 0, 45);
    params.spiralTightness = roundStep(randomInRange(0.8, 7.5, random), 0.1, 0.5, 50);
    params.radialGrowth = roundStep(randomInRange(0.25, 3.6, random), 0.05, 0.05, 20);
    params.centerDensity = roundStep(randomInRange(8, 40, random), 1, 4, 120);

    params.centerRing = random() < 0.4;
    params.centerRingDensity = roundStep(randomInRange(10, 42, random), 1, 6, 120);
    params.centerConnectors = random() < 0.3;
    params.connectorCount = roundStep(randomInRange(8, 42, random), 1, 4, 120);

    if (Array.isArray(params.shadings)) {
      params.shadings.forEach((shade) => {
        if (!shade || typeof shade !== 'object') return;
        if (Number.isFinite(shade.lineSpacing)) {
          shade.lineSpacing = clamp(shade.lineSpacing, 0.6, 5.5);
        }
        if (Number.isFinite(shade.density)) {
          shade.density = clamp(shade.density, 0.4, 1.4);
        }
      });
    }
  };

  const applyRainfallBias = (params, random = Math.random) => {
    params.count = roundStep(randomInRange(80, 520, random), 10, 20, 2000);
    params.traceLength = roundStep(randomInRange(45, 180, random), 5, 20, 400);
    params.traceStep = roundStep(randomInRange(3, 11, random), 1, 2, 20);
    params.widthMultiplier = roundStep(randomInRange(1, 2.2, random), 1, 1, 4);
    params.turbulence = roundStep(randomInRange(0.05, 0.8, random), 0.05, 0, 1.5);
    params.windStrength = roundStep(randomInRange(0, 0.8, random), 0.05, 0, 1.5);
    params.gustStrength = roundStep(randomInRange(0, 0.45, random), 0.05, 0, 1);

    const dropRoll = random();
    if (dropRoll < 0.62) {
      params.dropShape = 'none';
    } else if (dropRoll < 0.84) {
      params.dropShape = 'circle';
    } else {
      params.dropShape = 'teardrop';
    }

    if (params.dropShape === 'none') {
      params.dropFill = 'none';
      params.fillDensity = roundStep(randomInRange(0.1, 1.4, random), 0.1, 0.1, 12);
    } else {
      const fill = pickRandom(['none', 'spiral', 'hash', 'sinusoidal'], random);
      params.dropFill = fill || 'none';
      params.fillDensity = roundStep(randomInRange(0.2, 3.5, random), 0.1, 0.1, 12);
    }

    params.trailBreaks = pickRandom(['none', 'sparse', 'regular', 'drop', 'dashes'], random) || 'drop';
  };

  const applyLissajousBias = (params, random = Math.random) => {
    const pickFreq = () => roundStep(randomInRange(1.8, 11.8, random), 0.1, 0.5, 12);
    let freqX = pickFreq();
    let freqY = pickFreq();

    for (let i = 0; i < 12; i++) {
      const diff = Math.abs(freqX - freqY);
      const ratio = freqX > freqY ? freqX / Math.max(0.001, freqY) : freqY / Math.max(0.001, freqX);
      if (diff >= 0.8 && ratio >= 1.12) break;
      freqY = pickFreq();
    }

    if (Math.abs(freqX - freqY) < 0.8) {
      freqY = clamp(freqX + 1.2, 0.5, 12);
    }

    params.freqX = freqX;
    params.freqY = freqY;
    params.resolution = roundStep(randomInRange(260, 780, random), 10, 50, 800);
    params.phase = roundStep(randomInRange(0.4, 5.8, random), 0.1, 0, 6.28);
    params.damping = roundStep(randomInRange(0.0002, 0.0035, random), 0.0001, 0, 0.01);
    params.scale = roundStep(randomInRange(0.55, 1.1, random), 0.05, 0.2, 1.2);
    params.closeLines = random() < 0.85;
  };

  const applyHarmonographFamilyBias = (params, random = Math.random) => {
    if (!params || !Array.isArray(params.pendulums)) return;

    // Tasteful frequency set: small whole-number ratios make legible
    // Lissajous-family figures, with an occasional half-step for variety.
    const pickFreq = () => {
      // Favour small whole numbers; only occasionally land on a .5 value.
      if (random() < 0.18) {
        return random() < 0.5 ? 1.5 : 2.5;
      }
      return roundStep(randomInRange(1, 6.999, random), 1, 1, 6);
    };

    const isPintograph = params.machineType === 'pintograph';

    // Per-parameter padlocks: dice must SKIP any param a user has locked for a
    // given pendulum. Locks serialize with params as
    // pendulumParamLocks[pendulumId][paramKey] === true.
    const locks = params.pendulumParamLocks || {};

    params.pendulums.forEach((pendulum) => {
      if (!pendulum || typeof pendulum !== 'object') return;
      if (pendulum.enabled === false) return;

      const lock = (pendulum.id && locks[pendulum.id]) || {};

      if (!lock.freq) pendulum.freq = pickFreq();

      // Damping low band keeps the figure alive long enough to read;
      // pintograph rigs have no decay so force a clean zero.
      if (!lock.damp) {
        pendulum.damp = isPintograph
          ? 0
          : roundStep(randomInRange(0.0005, 0.004, random), 0.0001, 0.0005, 0.004);
      }

      if (!lock.micro) pendulum.micro = roundStep(randomInRange(-0.02, 0.02, random), 0.001, -0.02, 0.02);

      // Snap phases to clean 15-degree increments within 0..360.
      if (!lock.phaseX) pendulum.phaseX = roundStep(randomInRange(0, 360, random), 15, 0, 360);
      if (!lock.phaseY) pendulum.phaseY = roundStep(randomInRange(0, 360, random), 15, 0, 360);

      // Keep amplitudes balanced and non-degenerate so neither axis collapses.
      if (!lock.ampX) pendulum.ampX = roundStep(randomInRange(40, 120, random), 5, 40, 120);
      if (!lock.ampY) pendulum.ampY = roundStep(randomInRange(40, 120, random), 5, 40, 120);
    });
  };

  // Traces shorter than minSteps / minLength are discarded, so keep both well under what the
  // layer can actually trace (maxSteps x stepLen). Drawn independently they blanked 37% of runs.
  // Aperiodic Tiles lays about (page area / tile area) tiles, then a clip shape, a class filter and Drop Tiles remove
  // most of them. With under ~8 left the layer can draw nothing, so Randomize keeps the expected count up: first by
  // not dropping tiles, then by shrinking Tile Scale. Rough numbers on purpose (a 240 x 176 mm drawing area).
  const applyAperiodicBias = (params) => {
    const AREA = 240 * 176;
    const edge = Number.isFinite(params.tileScale) ? params.tileScale : 14;
    const shape = params.clipShape && params.clipShape !== 'page';
    const r = ((Number.isFinite(params.clipSize) ? params.clipSize : 90) / 100) * 88;
    const frac = shape ? Math.min(1, (Math.PI * r * r) / AREA) : 1;
    const cls = params.showClasses === 'large' || params.showClasses === 'small' ? 0.5 : 1;
    const visible = (e) => (AREA / (e * e * 0.9)) * frac * cls;
    const drop = Number.isFinite(params.dropChance) ? params.dropChance / 100 : 0;
    if (visible(edge) * (1 - drop) < 8 && drop > 0) params.dropChance = 0;
    if (visible(edge) < 8) params.tileScale = Math.max(2, Math.sqrt((AREA * frac * cls) / (8 * 0.9)));
  };

  // Bars draw about Rows x Columns x Sides walls. 31 x 34 heptagons (7378) took 2.3 s here and 4.4 s on a CI runner,
  // over the 3 s budget. Keep the product near 3500 by shrinking the grid (Rows and Columns together).
  const RASTER_BARS_WALL_BUDGET = 3500;
  const applyRasterPlaneBias = (params) => {
    if (params.mode !== 'bars') return;
    const rows = Number.isFinite(params.barRows) ? params.barRows : 0;
    const cols = Number.isFinite(params.barColumns) ? params.barColumns : 0;
    const sides = Math.max(4, Number.isFinite(params.barSides) ? params.barSides : 4);
    const walls = rows * cols * sides;
    if (!rows || !cols || walls <= RASTER_BARS_WALL_BUDGET) return;
    const k = Math.sqrt(RASTER_BARS_WALL_BUDGET / walls);
    params.barRows = Math.max(2, Math.floor(rows * k));
    params.barColumns = Math.max(2, Math.floor(cols * k));
  };

  const FLOWFIELD_SAMPLE_BUDGET = 350000;
  const applyFlowfieldBias = (params) => {
    const maxSteps = Number.isFinite(params.maxSteps) ? params.maxSteps : 200;
    const stepLen = Number.isFinite(params.stepLen) ? params.stepLen : 4;
    if (Number.isFinite(params.minSteps)) {
      params.minSteps = Math.max(2, Math.min(params.minSteps, Math.floor(maxSteps * 0.25)));
    }
    if (Number.isFinite(params.minLength)) {
      params.minLength = Math.max(0, Math.min(params.minLength, maxSteps * stepLen * 0.2));
    }
    // A line stops at the paper edge, so it can only be longer than about the paper's width. A Minimum
    // Steps of 24 at Step Length 21.5 asked for 500 mm lines: every line was dropped and the layer blank.
    // Keep the minimum within ~60 mm of travel, which a line starting inside the paper can always reach.
    if (Number.isFinite(params.minSteps) && stepLen > 0) {
      params.minSteps = Math.max(2, Math.min(params.minSteps, Math.floor(60 / stepLen)));
    }
    if (Number.isFinite(params.minLength)) params.minLength = Math.min(params.minLength, 60);
    // Work is about Density x Max Steps field samples, and Curl takes four per step. A Crackle stack at
    // 1100 x 210 in Curl mode took ~6 s. Lower Density (not Max Steps, which sets the look) to keep it near 2 s.
    const curl = params.flowMode === 'curl' || (params.flowMode === undefined && params.noiseType === 'curl');
    if (Number.isFinite(params.density)) {
      const cap = Math.max(50, Math.floor(FLOWFIELD_SAMPLE_BUDGET / (Math.max(1, maxSteps) * (curl ? 4 : 1))));
      params.density = Math.min(params.density, cap);
    }
  };

  // The faces / edges / vertices toggles are the whole drawing: all three off is a blank layer.
  const applyPolyhedronBias = (params) => {
    if (params.showFaces === false && params.showEdges === false && params.showVertices === false) {
      params.showEdges = true;
    }
    // A Flat Polygon is one face: seen from behind it has no front face to draw, so with edges and
    // vertices off it is blank for half of the view angles.
    if (params.solidType === 'flatPolygon' && params.showEdges === false && params.showVertices === false) {
      params.showEdges = true;
    }
  };

  /* w4-creative: Dividing Cells only survives from scattered seeds. From one centre seed or the new
     Lines layout the spots die out and the layer is blank, so Randomize scatters the seeds instead. */
  const applyReactionDiffusionBias = (params) => {
    const usesCells = params.pattern === 'cells' || ((params.gradient || 'none') !== 'none' && params.gradientTo === 'cells');
    if (usesCells && (params.seedMode === 'center' || params.seedMode === 'line')) params.seedMode = 'random';
    // Custom Feed / Kill: above the Gray-Scott saddle-node line (kill = sqrt(feed) / 2 - feed) the V
    // chemical cannot sustain itself and every seed dies, so the layer is blank. Spots still survive a
    // little above the line, so keep Kill at most RD_KILL_MARGIN over it.
    if (params.pattern === 'custom' && Number.isFinite(params.feed) && Number.isFinite(params.kill)) {
      const limit = Math.sqrt(Math.max(0, params.feed)) / 2 - params.feed + RD_KILL_MARGIN;
      if (params.kill > limit) params.kill = Math.max(0.04, Math.floor(limit / 0.0005) * 0.0005);
    }
    // Line seeds: Seed Count rows of blobs across the container height. When the rows overlap, the whole
    // container starts saturated with V, U is used up everywhere and the pattern dies (blank). Keep the
    // rows apart: row gap (about 0.8 x Resolution / Seed Count cells) over two blob diameters.
    if (params.seedMode === 'line' && Number.isFinite(params.seedCount)) {
      const res = Number.isFinite(params.resolution) ? params.resolution : 120;
      const size = Number.isFinite(params.seedSize) ? params.seedSize : 3;
      const maxRows = Math.max(1, Math.floor((res * 0.8) / (size * 2.6 * 1.25)));
      if (params.seedCount > maxRows) params.seedCount = maxRows;
    }
  };
  /* end w4-creative */

  // Marbling Tray Clip and Conformal Disc clip are circles fixed at the page centre; the art offset
  // moves the figure, not the clip. An offset larger than the clip radius moves the whole figure out
  // of the circle (blank layer), so Randomize keeps the offset within half the radius.
  const keepOffsetInDisc = (params, xKey, yKey, radius) => {
    if (!Number.isFinite(radius) || radius <= 0) return;
    const ox = Number.isFinite(params[xKey]) ? params[xKey] : 0;
    const oy = Number.isFinite(params[yKey]) ? params[yKey] : 0;
    const len = Math.hypot(ox, oy);
    const max = radius * 0.5;
    if (len <= max) return;
    const k = max / len;
    params[xKey] = Math.round(ox * k);
    params[yKey] = Math.round(oy * k);
  };
  const applyMarblingBias = (params) => {
    if (params.trayShape === 'circle') keepOffsetInDisc(params, 'artOffsetX', 'artOffsetY', Number(params.trayRadius));
  };
  // Spiralizer marker fill runs the pattern-fill generator once per glyph. Thousands of glyphs at a
  // high Fill Density made millions of points (Density 38.6, 46 lines: 3.8 M points, 24 s). With a fill
  // on, Randomize keeps the glyph count and the per-glyph density near the defaults.
  const SPIRALIZER_FILLABLE = ['dots', 'squares', 'triangles'];
  const applySpiralizerBias = (params) => {
    if (!SPIRALIZER_FILLABLE.includes(params.renderStyle) || (params.markerFill || 'none') === 'none') return;
    if (Number.isFinite(params.fillDensity)) params.fillDensity = Math.min(params.fillDensity, 2);
    if (Number.isFinite(params.lineCount)) params.lineCount = Math.min(params.lineCount, 40);
    if (Number.isFinite(params.dotSpacing)) params.dotSpacing = Math.max(params.dotSpacing, 14);
  };
  const applyConformalBias = (params) => {
    if (params.clip !== 'page') keepOffsetInDisc(params, 'offsetX', 'offsetY', Number(params.clipRadius));
  };

  /* w4-image-a: Region map picture draws nothing until the user picks a map, so Randomize keeps the
     one-stack mode when no map is chosen (a chosen map stays). */
  const applyImageTraceBias = (params) => {
    if (params.regionMode === 'map' && !params.regionMapSrc && !params.regionMapId) params.regionMode = 'off';
  };

  // Spirograph closes after gear / gcd(main, gear) polar loops. Uniform rolls of the two tooth counts give a
  // period of hundreds of loops (a dense unreadable mesh) and gears bigger than the main shape. Keep the gear
  // inside the main shape and the period inside the configured range: pick a loop count L, a common factor g,
  // then gear = g * L and main = g * m, with m coprime to L and m >= L / gearMaxRatio. Limits live in
  // AlgorithmTuning.spirograph. Pure: returns { mainTeeth, gearTeeth }.
  const gcdInt = (a, b) => { a = Math.abs(a); b = Math.abs(b); while (b) [a, b] = [b, a % b]; return a || 1; };
  const spirographTeeth = (mainIn, gearIn, random = Math.random, tuning = window.Vectura.AlgorithmTuning.spirograph) => {
    const T = tuning;
    const main = Math.max(4, Math.min(T.mainTeethMax, Math.round(Number(mainIn) || 240)));
    const gear = Math.max(3, Math.min(T.gearTeethMax, Math.round(Number(gearIn) || 59)));
    const loops = gear / gcdInt(main, gear);
    if (gear <= main * T.gearMaxRatio && loops >= T.loopsMin && loops <= T.loopsMax) return { mainTeeth: main, gearTeeth: gear };
    const L = T.loopsMin + Math.floor(random() * (T.loopsMax - T.loopsMin + 1));
    const mMin = Math.ceil(L / T.gearMaxRatio);
    // L consecutive integers hold one coprime to L, so m <= mMin + L always exists; g is the largest factor that fits.
    const gMax = Math.max(1, Math.floor(T.mainTeethMax / (mMin + L)));
    const g = 1 + Math.floor(random() * gMax);
    const mCap = Math.floor(T.mainTeethMax / g);
    const want = Math.min(mCap, Math.max(mMin, Math.round(main / g)));
    let m = 0;
    for (let d = 0; d <= mCap && !m; d++) {
      if (want + d <= mCap && gcdInt(want + d, L) === 1 && want + d >= mMin) m = want + d;
      else if (want - d >= mMin && gcdInt(want - d, L) === 1) m = want - d;
    }
    if (!m) { m = mMin; while (gcdInt(m, L) !== 1) m += 1; }
    return { mainTeeth: m * g, gearTeeth: L * g };
  };
  const applySpirographBias = (params, random = Math.random) => {
    Object.assign(params, spirographTeeth(params.mainTeeth, params.gearTeeth, random));
  };

  const applyAlgorithmBias = (layer, random = Math.random) => {
    if (!layer || !layer.params) return;
    switch (layer.type) {
      case 'flowfield':
        applyFlowfieldBias(layer.params);
        break;
      case 'rasterPlane':
        applyRasterPlaneBias(layer.params);
        break;
      case 'aperiodic':
        applyAperiodicBias(layer.params);
        break;
      case 'polyhedron':
        applyPolyhedronBias(layer.params);
        break;
      case 'reactionDiffusion': // w4-creative
        applyReactionDiffusionBias(layer.params);
        break;
      case 'marbling':
        applyMarblingBias(layer.params);
        break;
      case 'conformal':
        applyConformalBias(layer.params);
        break;
      case 'spiralizer':
        applySpiralizerBias(layer.params);
        break;
      case 'imageTrace': // w4-image-a
        applyImageTraceBias(layer.params);
        break;
      case 'shapePack':
        applyShapePackBias(layer.params, random);
        break;
      case 'petalisDesigner':
        applyPetalisBias(layer.params, random);
        break;
      case 'rainfall':
        applyRainfallBias(layer.params, random);
        break;
      case 'spirograph':
        applySpirographBias(layer.params, random);
        break;
      case 'lissajous':
        applyLissajousBias(layer.params, random);
        break;
      case 'harmonograph':
      case 'pendula':
        applyHarmonographFamilyBias(layer.params, random);
        break;
      default:
        break;
    }
  };

  const randomizeLayerParams = ({
    layer,
    controls,
    commonControls,
    waveNoiseDefs,
    ringsNoiseDefs,
    topoNoiseDefs,
    flowfieldNoiseDefs,
    gridNoiseDefs,
    phyllaNoiseDefs,
    petalisDriftNoiseDefs,
    ensureWavetableNoises,
    ensureSpiralNoises,
    ensureRingsNoises,
    ensureTopoNoises,
    ensureRasterPlaneNoises,
    ensureFlowfieldNoises,
    ensureSvgDistortNoises,
    ensureGridNoises,
    ensurePhyllaNoises,
    ensurePetalisDriftNoises,
    random = Math.random,
  } = {}) => {
    if (!layer || !controls) return;

    const defs = [...(controls[layer.type] || []), ...(commonControls || [])];

    defs.forEach((def) => {
      if (def.showIf && !def.showIf(layer.params)) return;
      if (def.randomize === false) return;
      if ((layer.type === 'harmonograph' || layer.type === 'pendula') && def.id === 'showPendulumGuides') return;
      if (def.type === 'section' || def.type === 'file' || def.type === 'image' || def.type === 'svgImportButton') return;
      if (def.id && OUTPUT_CONTROL_KEYS.has(def.id)) return;

      if (def.type === 'noiseList') {
        if (def.source === 'petalisDrift' && typeof ensurePetalisDriftNoises === 'function') {
          const noises = ensurePetalisDriftNoises();
          noises.forEach((noise) => randomizeNoise({ noise, waveNoiseDefs: petalisDriftNoiseDefs || waveNoiseDefs, random }));
        } else if (layer.type === 'wavetable' && typeof ensureWavetableNoises === 'function') {
          const noises = ensureWavetableNoises();
          noises.forEach((noise) => randomizeNoise({ noise, waveNoiseDefs, random }));
        } else if (layer.type === 'spiral' && typeof ensureSpiralNoises === 'function') {
          const noises = ensureSpiralNoises();
          noises.forEach((noise) => randomizeNoise({ noise, waveNoiseDefs, random }));
        } else if (layer.type === 'rings' && typeof ensureRingsNoises === 'function') {
          const noises = ensureRingsNoises();
          noises.forEach((noise) => randomizeNoise({ noise, waveNoiseDefs: ringsNoiseDefs || waveNoiseDefs, random }));
        } else if (layer.type === 'topo' && typeof ensureTopoNoises === 'function') {
          const noises = ensureTopoNoises();
          noises.forEach((noise) => randomizeNoise({ noise, waveNoiseDefs: topoNoiseDefs || waveNoiseDefs, random }));
          guardTopoBaseNoise(noises);
        } else if (layer.type === 'rasterPlane' && typeof ensureRasterPlaneNoises === 'function') {
          const noises = ensureRasterPlaneNoises();
          noises.forEach((noise) => randomizeNoise({ noise, waveNoiseDefs: topoNoiseDefs || waveNoiseDefs, random }));
        } else if (layer.type === 'flowfield' && typeof ensureFlowfieldNoises === 'function') {
          const noises = ensureFlowfieldNoises();
          noises.forEach((noise) => randomizeNoise({ noise, waveNoiseDefs: flowfieldNoiseDefs || waveNoiseDefs, random }));
        } else if (layer.type === 'svgDistort' && typeof ensureSvgDistortNoises === 'function') {
          const noises = ensureSvgDistortNoises();
          noises.forEach((noise) => randomizeNoise({ noise, waveNoiseDefs: flowfieldNoiseDefs || waveNoiseDefs, random }));
        } else if (layer.type === 'grid' && typeof ensureGridNoises === 'function') {
          const noises = ensureGridNoises();
          noises.forEach((noise) => randomizeNoise({ noise, waveNoiseDefs: gridNoiseDefs || waveNoiseDefs, random }));
        } else if (WAVE_RACK_LAYER_TYPES.has(layer.type) && typeof ensureWavetableNoises === 'function') {
          const noises = ensureWavetableNoises();
          noises.forEach((noise) => randomizeNoise({ noise, waveNoiseDefs, random }));
        } else if (layer.type === 'phylla' && typeof ensurePhyllaNoises === 'function') {
          const noises = ensurePhyllaNoises();
          noises.forEach((noise) => randomizeNoise({ noise, waveNoiseDefs: phyllaNoiseDefs || waveNoiseDefs, random }));
        }
        return;
      }

      if (def.type === 'angle') {
        const randMin = Number.isFinite(def.randomMin) ? def.randomMin : def.min;
        const randMax = Number.isFinite(def.randomMax) ? def.randomMax : def.max;
        const range = safeRange(randMin, randMax);
        const step = def.step ?? 1;
        layer.params[def.id] = roundStep(randomInRange(range.min, range.max, random), step, def.min, def.max);
        return;
      }

      if (def.type === 'checkbox') {
        layer.params[def.id] = random() > 0.5;
        return;
      }

      if (def.type === 'select') {
        const options = def.options || [];
        const available = def.randomExclude
          ? options.filter((opt) => !def.randomExclude.includes(opt.value))
          : options;
        const picked = pickRandom(available, random);
        if (picked) layer.params[def.id] = picked.value;
        return;
      }

      if (def.type === 'rangeDual') {
        const randMin = Number.isFinite(def.randomMin) ? def.randomMin : def.min;
        const randMax = Number.isFinite(def.randomMax) ? def.randomMax : def.max;
        const range = safeRange(randMin, randMax);
        const step = def.step ?? 1;
        let a = randomInRange(range.min, range.max, random);
        let b = randomInRange(range.min, range.max, random);
        if (a > b) [a, b] = [b, a];
        if (b - a < step) b = Math.min(range.max, a + step);
        layer.params[def.minKey] = roundStep(a, step, def.min, def.max);
        layer.params[def.maxKey] = roundStep(b, step, def.min, def.max);
        return;
      }

      if (def.type === 'range') {
        const randMin = Number.isFinite(def.randomMin) ? def.randomMin : def.min;
        const randMax = Number.isFinite(def.randomMax) ? def.randomMax : def.max;
        const range = safeRange(randMin, randMax);
        const step = def.step ?? 1;
        layer.params[def.id] = roundStep(randomInRange(range.min, range.max, random), step, def.min, def.max);
      }
    });

    applyAlgorithmBias(layer, random);
  };

  const api = {
    randomizeLayerParams,
    applyAlgorithmBias,
    spirographTeeth,
    applyHarmonographFamilyBias,
    randomInRange,
  };

  if (typeof window !== 'undefined') {
    const Vectura = (window.Vectura = window.Vectura || {});
    window.Vectura.RandomizationUtils = {
      ...(window.Vectura.RandomizationUtils || {}),
      ...api,
    };
  }

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
})();
