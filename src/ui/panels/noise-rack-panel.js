/**
 * Vectura noise-rack panel — Phase 3 closure: mixin dissolved.
 *
 * Was previously split between:
 *   - src/ui/ui-noise-rack.js        (mixin attached to UI.prototype)
 *   - src/ui/panels/noise-rack-panel.js (forwarding namespace anchor)
 *
 * Phase 3 step 6 dissolved the mixin into this panel module. The mixin
 * file is removed; the panel installs all methods on UI.prototype via
 * installOn(proto) — called from the legacy ui.js IIFE bind block,
 * replacing the old Object.assign(UI.prototype, _UINoiseRackMixin).
 *
 * Owns:
 *   - ensure*Noises / create*Noise factories per algorithm type
 *   - mountPetalisModifierNoiseRack
 *   - _buildNoiseRack (generic noise UI builder)
 *   - randomizeLayerParams (noise-aware random params helper)
 *
 * Constants (WAVE/RINGS/TOPO/.../IMAGE_EFFECT/COMMON_CONTROLS) live in
 * legacy ui.js and are exposed via window.Vectura._UINoiseDefs.
 *
 * Compile gate at tests/unit/noise-rack-panel-compile.test.js.
 */
(() => {
  const G = (typeof window !== 'undefined' ? window : globalThis);
  const Vectura = G.Vectura = G.Vectura || {};
  const UI = Vectura.UI = Vectura.UI || {};

  let DEPS = null;
  // Info button for a noise-rack def: explicit def.infoKey, else derived 'noise.<key>' if that entry exists.
  const infoBtnHtml = (type, def) => {
    const fn = window.Vectura?.UI?.infoButtonHtml;
    if (fn) return fn(type, def);
    return def && def.infoKey ? `<button type="button" class="info-btn" data-info="${def.infoKey}">i</button>` : '';
  };

  // Collapse state of Source-rack noises: layer -> Map(noise id -> open). UI-only; never saved with the layer.
  const SOURCE_COLLAPSE = new WeakMap();
  const sourceCollapseMap = (layer) => {
    if (!layer || (typeof layer !== 'object')) return new Map();
    let m = SOURCE_COLLAPSE.get(layer);
    if (!m) { m = new Map(); SOURCE_COLLAPSE.set(layer, m); }
    return m;
  };
  const requireDeps = (name) => {
    if (!DEPS) {
      throw new Error(`NoiseRackPanel.${name} invoked before NoiseRackPanel.bind(deps) — load order broken`);
    }
    return DEPS;
  };

  const {
    ALGO_DEFAULTS = {},
    RandomizationUtils,
  } = window.Vectura || {};

  const { clamp } = window.Vectura.AlgorithmUtils;
  const PETALIS_LAYER_TYPES = new Set(['petalisDesigner']);
  const isPetalisLayerType = (type) => PETALIS_LAYER_TYPES.has(type);
  const clone = window.Vectura.Utils.clone;
  // control-defs-data.js loads before this panel; it owns the constant.
  const { IMAGE_NOISE_DEFAULT_AMPLITUDE } = UI.ControlDefsData || {};

  // Image control defaults seeded onto the raster-plane `imageSource` base entry
  // so its full Image control set (rendered on the card) binds cleanly. All
  // defaults are no-ops — the raster-plane base keeps the raw-raster sampling
  // path until the user changes one (see createBaseImageLuma in raster-plane.js).
  const imageSourceControlDefaults = () => ({
    amplitude: 1, // Field Weight: relief intensity (1 = as-sampled, 0 = flat)
    zoom: 1, // Noise Scale: 1 = 1:1 mapping
    freq: 1, // Frequency: tiling repeats
    angle: 0, // Noise Angle
    shiftX: 0, // Offset X
    shiftY: 0, // Offset Y
    imageWidth: 1,
    imageHeight: 1,
    noiseStyle: 'linear',
    microFreq: 0,
    noiseThreshold: 0,
    imageInvertColor: false,
    imageInvertOpacity: false,
    imageAlgo: 'luma',
    imageEffects: [],
  });

  const roundToStep = (value, step) => (step ? Math.round(value / step) * step : value);
  const mapRange = (value, inMin, inMax, outMin, outMax) => {
    if (inMax === inMin) return outMin;
    const t = (value - inMin) / (inMax - inMin);
    return outMin + (outMax - outMin) * t;
  };
  const stepPrecision = (step) => {
    const s = step?.toString?.() || '';
    if (!s.includes('.')) return 0;
    return s.split('.')[1].length;
  };
  const isDocumentLengthDef = (def) => def?.displayUnit === 'mm' || /\(mm\)/.test(def?.label || '');
  const UnitUtils = (window.Vectura && window.Vectura.UnitUtils) || {};
  const SETTINGS = (window.Vectura && window.Vectura.SETTINGS) || {};
  const normalizeDocumentUnits = UnitUtils.normalizeDocumentUnits || ((v) => (`${v || ''}`.trim().toLowerCase() === 'imperial' ? 'imperial' : 'metric'));
  const mmToDocumentUnits = UnitUtils.mmToDocumentUnits || ((v, u) => (normalizeDocumentUnits(u) === 'imperial' ? Number(v || 0) / 25.4 : Number(v || 0)));
  const documentUnitsToMm = UnitUtils.documentUnitsToMm || ((v, u) => (normalizeDocumentUnits(u) === 'imperial' ? Number(v || 0) * 25.4 : Number(v || 0)));
  const getDocumentUnitLabel = UnitUtils.getDocumentUnitLabel || ((u) => (normalizeDocumentUnits(u) === 'imperial' ? 'in' : 'mm'));
  const getDocumentUnitPrecision = UnitUtils.getDocumentUnitPrecision || ((u, f = null) => (Number.isFinite(f) ? f : (normalizeDocumentUnits(u) === 'imperial' ? 2 : 1)));
  const currentDocumentUnits = () => normalizeDocumentUnits(SETTINGS.documentUnits);

  const getDisplayConfig = (def) => {
    const hasExplicitDisplay = def.displayMin !== undefined || def.displayMax !== undefined || def.displayStep !== undefined;
    if (!hasExplicitDisplay && isDocumentLengthDef(def)) {
      const units = currentDocumentUnits();
      const min = mmToDocumentUnits(def.min ?? 0, units);
      const max = mmToDocumentUnits(def.max ?? 0, units);
      const rawStep = def.step ?? 1;
      const convertedStep = mmToDocumentUnits(rawStep, units);
      const step = convertedStep || rawStep;
      const unit = getDocumentUnitLabel(units);
      const precisionCap = units === 'imperial' ? 4 : 3;
      const precision = Math.min(
        precisionCap,
        Math.max(
          Number.isFinite(def.displayPrecision) ? def.displayPrecision : 0,
          getDocumentUnitPrecision(units),
          Math.min(stepPrecision(step), precisionCap),
        ),
      );
      return { min, max, step, unit, precision };
    }
    const min = def.displayMin ?? def.min;
    const max = def.displayMax ?? def.max;
    const step = def.displayStep ?? def.step ?? 1;
    const unit = def.displayUnit ?? '';
    const precision = Number.isFinite(def.displayPrecision) ? def.displayPrecision : stepPrecision(step);
    return { min, max, step, unit, precision };
  };
  const toDisplayValue = (def, value) => {
    const hasExplicitDisplay = def.displayMin !== undefined || def.displayMax !== undefined;
    if (!hasExplicitDisplay && isDocumentLengthDef(def)) {
      return mmToDocumentUnits(value, currentDocumentUnits());
    }
    if (hasExplicitDisplay) {
      const dMin = def.displayMin ?? def.min;
      const dMax = def.displayMax ?? def.max;
      return mapRange(value, def.min, def.max, dMin, dMax);
    }
    return value;
  };
  const fromDisplayValue = (def, value) => {
    const hasExplicitDisplay = def.displayMin !== undefined || def.displayMax !== undefined;
    if (!hasExplicitDisplay && isDocumentLengthDef(def)) {
      return documentUnitsToMm(value, currentDocumentUnits());
    }
    if (hasExplicitDisplay) {
      const dMin = def.displayMin ?? def.min;
      const dMax = def.displayMax ?? def.max;
      return mapRange(value, dMin, dMax, def.min, def.max);
    }
    return value;
  };
  const formatDisplayValue = (def, value) => {
    const displayVal = toDisplayValue(def, value);
    const { precision, unit } = getDisplayConfig(def);
    const factor = Math.pow(10, precision);
    const rounded = Math.round(displayVal * factor) / factor;
    return `${rounded}${unit}`;
  };
  const getDisplayLabel = (def) => {
    if (!def?.label) return def?.label || '';
    if (!isDocumentLengthDef(def)) return def.label;
    const unit = getDocumentUnitLabel(currentDocumentUnits());
    return def.label.replace(/\(mm\)/g, `(${unit})`);
  };
  const attachKeyboardRangeNudge = (input, applyValue) => {
    if (!input || !applyValue) return;
    const isArrowKey = (key) => ['ArrowUp', 'ArrowRight', 'ArrowDown', 'ArrowLeft'].includes(key);
    const clearFlag = () => { delete input.dataset.keyboardAdjust; };
    input.addEventListener('keydown', (e) => { if (!isArrowKey(e.key)) return; input.dataset.keyboardAdjust = '1'; });
    input.addEventListener('keyup', (e) => { if (!isArrowKey(e.key)) return; clearFlag(); });
    input.addEventListener('blur', () => { clearFlag(); });
    input.addEventListener('input', () => {
      if (!input.dataset.keyboardAdjust) return;
      const nextDisplay = parseFloat(input.value);
      if (!Number.isFinite(nextDisplay)) return;
      applyValue(nextDisplay);
    });
  };

  // ---------------------------------------------------------------------------
  // Noise type thumbnails (layer-effects 4A). Each noise type is drawn once, on first use, into one cached
  // SVG sprite (<symbol id="vx-nz-<type>">): nine plotter lines whose height follows NoiseRack's own
  // evaluator sampled on a 48 x 9 grid, so a thumbnail is the real character of the noise and never a
  // hand-drawn guess. The same symbols feed the picker cards, the type trigger and the layer rows.
  // ---------------------------------------------------------------------------
  const THUMB = { w: 64, h: 40, cols: 48, rows: 9, pad: 6, world: 64, seed: 11 };
  const THUMB_SPRITE_ID = 'vx-noise-type-sprite';
  const thumbSymbolId = (type) => `vx-nz-${String(type).replace(/[^a-z0-9_-]/gi, '_')}`;
  const IMAGE_THUMB_PATH = 'M10 7h44a2 2 0 0 1 2 2v22a2 2 0 0 1-2 2H10a2 2 0 0 1-2-2V9a2 2 0 0 1 2-2z M8 28l13-11 9 8 8-6 18 12 M44 15.5a2.5 2.5 0 1 0 .01 0';
  let thumbPathCache = null;
  const buildThumbPaths = () => {
    const out = {};
    const NR = Vectura.NoiseRack;
    const SN = Vectura.SimpleNoise;
    const data = UI.ControlDefsData || {};
    const types = new Set();
    (data.WAVE_NOISE_OPTIONS || []).forEach((o) => types.add(o.value));
    (data.NOISE_TYPE_GROUPS || []).forEach((g) => g.types.forEach((t) => types.add(t)));
    let ev = null;
    // `bounds` is the thumbnail window in mm: Point Waves reads page millimetres, not noise space.
    const thumbH = THUMB.world * (THUMB.h / THUMB.w);
    try {
      if (NR && NR.createEvaluator && SN) {
        ev = NR.createEvaluator({
          noise: new SN(THUMB.seed),
          seed: THUMB.seed,
          bounds: { width: THUMB.world, height: thumbH, m: 0, dW: THUMB.world, dH: thumbH },
        });
      }
    } catch (_) { ev = null; }
    const spacing = (THUMB.h - THUMB.pad * 2) / (THUMB.rows - 1);
    types.forEach((type) => {
      if (type === 'image' || type === 'imageSource') { out[type] = IMAGE_THUMB_PATH; return; }
      const meta = (data.NOISE_TYPE_THUMB || {})[type] || {};
      const span = meta.span || 3;
      const def = Object.assign(
        { type, zoom: span / THUMB.world, freq: 1, amplitude: 1, angle: 0, shiftX: 0, shiftY: 0, tileMode: 'off' },
        meta,
      );
      def.zoom = span / THUMB.world;
      if (meta.center) { def.shiftX = -span / 2; def.shiftY = -(span * (THUMB.h / THUMB.w)) / 2; }
      const grid = [];
      let peak = 0;
      for (let r = 0; r < THUMB.rows; r += 1) {
        const row = [];
        for (let c = 0; c < THUMB.cols; c += 1) {
          const x = (c / (THUMB.cols - 1)) * THUMB.world;
          const y = (r / (THUMB.rows - 1)) * THUMB.world * (THUMB.h / THUMB.w);
          let v = 0;
          try { v = ev ? Number(ev.sampleScalar(x, y, def, { worldX: x, worldY: y })) : 0; } catch (_) { v = 0; }
          if (!Number.isFinite(v)) v = 0;
          row.push(v);
          peak = Math.max(peak, Math.abs(v));
        }
        grid.push(row);
      }
      const k = (spacing * 0.95) / Math.max(peak, 0.2);
      let d = '';
      for (let r = 0; r < THUMB.rows; r += 1) {
        const base = THUMB.pad + r * spacing;
        for (let c = 0; c < THUMB.cols; c += 1) {
          const px = THUMB.pad + (c / (THUMB.cols - 1)) * (THUMB.w - THUMB.pad * 2);
          d += `${c ? 'L' : 'M'}${px.toFixed(1)} ${(base - grid[r][c] * k).toFixed(1)}`;
        }
      }
      out[type] = d;
    });
    return out;
  };
  const NoiseTypeThumbs = {
    id: thumbSymbolId,
    paths() { if (!thumbPathCache) thumbPathCache = buildThumbPaths(); return thumbPathCache; },
    href(type) { return `#${thumbSymbolId(type)}`; },
    ensureSprite() {
      if (typeof document === 'undefined' || !document.body) return null;
      const have = document.getElementById(THUMB_SPRITE_ID);
      if (have) return have;
      const paths = this.paths();
      const symbols = Object.keys(paths).map((type) => {
        const isImg = type === 'image' || type === 'imageSource';
        return `<symbol id="${thumbSymbolId(type)}" viewBox="0 0 ${THUMB.w} ${THUMB.h}"><path d="${paths[type]}" fill="none" stroke="currentColor" stroke-width="${isImg ? 1.8 : 1.3}" stroke-linecap="round" stroke-linejoin="round"/></symbol>`;
      }).join('');
      const wrap = document.createElement('div');
      wrap.id = THUMB_SPRITE_ID;
      wrap.setAttribute('aria-hidden', 'true');
      wrap.style.cssText = 'position:absolute;width:0;height:0;overflow:hidden;pointer-events:none;';
      wrap.innerHTML = `<svg xmlns="http://www.w3.org/2000/svg"><defs>${symbols}</defs></svg>`;
      document.body.appendChild(wrap);
      return wrap;
    },
    thumbSvg(type) {
      this.ensureSprite();
      return `<svg aria-hidden="true" focusable="false"><use href="${this.href(type)}"/></svg>`;
    },
  };
  UI.NoiseTypeThumbs = NoiseTypeThumbs;

  // Method bag — installed on UI.prototype by installOn(proto). Each method
  // is invoked with `this` bound to a UI instance via the prototype delegator.
  const NOISE_RACK_METHODS = {
    getWavetableNoiseTemplates(source = 'wavetable') {
      const baseZoom =
        source === 'rings'
          ? 0.001
          : source === 'topo'
            ? 0.003
            : source === 'flowfield' || source === 'svgDistort'
              ? 0.01
              : source === 'petalisDrift'
                ? 0.2
                : source === 'grid' || source === 'phylla'
                  ? 0.05
                  : 0.02;
      const base = {
        enabled: true,
        type: 'simplex',
        blend: 'add',
        amplitude: source === 'rings' ? 8 : source === 'wavetable' ? 9 : 1,
        zoom: baseZoom,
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
        applyMode: source === 'spiral' ? 'topdown' : source === 'rings' ? 'orbit' : undefined,
        ringDrift: source === 'rings' ? 0.5 : undefined,
        ringRadius: source === 'rings' ? 100 : undefined,
        octaves:
          source === 'topo' || source === 'rasterPlane'
            ? 3
            : source === 'flowfield' || source === 'petalisDrift' || source === 'svgDistort'
              ? 2
              : source === 'grid' || source === 'phylla'
                ? 1
                : undefined,
        lacunarity:
          source === 'topo' || source === 'rasterPlane' || source === 'flowfield' || source === 'grid' || source === 'phylla' || source === 'petalisDrift' || source === 'svgDistort'
            ? 2.0
            : undefined,
        gain:
          source === 'topo' || source === 'rasterPlane' || source === 'flowfield' || source === 'grid' || source === 'phylla' || source === 'petalisDrift' || source === 'svgDistort'
            ? 0.5
            : undefined,
        fieldMode: source === 'flowfield' ? 'angle' : undefined,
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
        imageEffects: [
          {
            id: 'effect-1',
            enabled: true,
            mode: 'luma',
            imageBrightness: 0,
            imageLevelsLow: 0,
            imageLevelsHigh: 1,
            imageEmbossStrength: 1,
            imageSharpenAmount: 1,
            imageSharpenRadius: 1,
            imageMedianRadius: 1,
            imageGamma: 1,
            imageContrast: 1,
            imageSolarize: 0.5,
            imagePixelate: 12,
            imageDither: 0.5,
            imageThreshold: 0.5,
            imagePosterize: 5,
            imageBlur: 0,
            imageBlurRadius: 0,
            imageBlurStrength: 1,
            imageEdgeBlur: 0,
            imageHighpassRadius: 1,
            imageHighpassStrength: 1,
            imageLowpassRadius: 2,
            imageLowpassStrength: 0.6,
            imageVignetteStrength: 0.4,
            imageVignetteRadius: 0.85,
            imageCurveStrength: 0.4,
            imageBandCenter: 0.5,
            imageBandWidth: 0.3,
          },
        ],
        imageThreshold: 0.5,
        imagePosterize: 5,
        imageBlur: 0,
        imageBlurRadius: 0,
        imageBlurStrength: 1,
        imageBrightness: 0,
        imageLevelsLow: 0,
        imageLevelsHigh: 1,
        imageEmbossStrength: 1,
        imageSharpenAmount: 1,
        imageSharpenRadius: 1,
        imageMedianRadius: 1,
        imageGamma: 1,
        imageContrast: 1,
        imageSolarize: 0.5,
        imagePixelate: 12,
        imageDither: 0.5,
        polygonZoomReference: baseZoom,
        polygonRadius: 2,
        polygonSides: 6,
        polygonRotation: 0,
        polygonOutline: 0,
        polygonEdgeRadius: 0,
      };
      const templates = (ALGO_DEFAULTS?.[source]?.noises || []).map((noise, idx) => ({
        ...base,
        ...clone(noise),
        id: noise?.id || `noise-${idx + 1}`,
        enabled: noise?.enabled !== false,
      }));
      return { base, templates };
    },


    normalizeImageEffects(noise, baseEffect) {
      if (!noise) return;
      const effectBase = baseEffect ? clone(baseEffect) : { id: 'effect-1', enabled: true, mode: 'luma' };
      const mergeEffect = (effect, idx) => ({
        ...clone(effectBase),
        ...(effect || {}),
        id: effect?.id || `effect-${idx + 1}`,
        enabled: effect?.enabled !== false,
        mode: effect?.mode || effectBase.mode,
      });

      if (!Array.isArray(noise.imageEffects) || !noise.imageEffects.length) {
        const legacy = mergeEffect(
          {
            mode: noise.imageAlgo || effectBase.mode || 'luma',
            imageBrightness: noise.imageBrightness ?? effectBase.imageBrightness,
            imageLevelsLow: noise.imageLevelsLow ?? effectBase.imageLevelsLow,
            imageLevelsHigh: noise.imageLevelsHigh ?? effectBase.imageLevelsHigh,
            imageEmbossStrength: noise.imageEmbossStrength ?? effectBase.imageEmbossStrength,
            imageSharpenAmount: noise.imageSharpenAmount ?? effectBase.imageSharpenAmount,
            imageSharpenRadius: noise.imageSharpenRadius ?? effectBase.imageSharpenRadius,
            imageMedianRadius: noise.imageMedianRadius ?? effectBase.imageMedianRadius,
            imageGamma: noise.imageGamma ?? effectBase.imageGamma,
            imageContrast: noise.imageContrast ?? effectBase.imageContrast,
            imageSolarize: noise.imageSolarize ?? effectBase.imageSolarize,
            imagePixelate: noise.imagePixelate ?? effectBase.imagePixelate,
            imageDither: noise.imageDither ?? effectBase.imageDither,
            imageThreshold: noise.imageThreshold ?? effectBase.imageThreshold,
            imagePosterize: noise.imagePosterize ?? effectBase.imagePosterize,
            imageBlur: noise.imageBlur ?? effectBase.imageBlur,
            imageBlurRadius: noise.imageBlurRadius ?? effectBase.imageBlurRadius,
            imageBlurStrength: noise.imageBlurStrength ?? effectBase.imageBlurStrength,
          },
          0
        );
        noise.imageEffects = [legacy];
        return;
      }
      noise.imageEffects = noise.imageEffects.map((effect, idx) => mergeEffect(effect, idx));
    },

    // The rack source a layer's panel declares: its `noiseList` control's `source`, else the same
    // type-based default the algorithm panel uses (algo-config-panel `noiseList` branch). Null when the
    // layer has no Source noise stack.
    declaredNoiseRackSource(layer) {
      if (!layer) return null;
      const defs = ((this.controls || UI.CONTROL_DEFS || {})[layer.type]) || [];
      const def = Array.isArray(defs) ? defs.find((d) => d && d.type === 'noiseList' && d.source !== 'petalisDrift') : null;
      if (!def) return null;
      if (def.source) return def.source;
      const OWN = ['spiral', 'rings', 'topo', 'flowfield', 'svgDistort', 'grid', 'phylla'];
      return OWN.includes(layer.type) ? layer.type : 'wavetable';
    },

    // Every ensure<Source>Noises guard falls through here for a layer that is not that source's native
    // type. An algorithm that declares the source on its `noiseList` (cellMosaic, diffGrowth, noiseTorus
    // -> flowfield; truchet, scaleTess, isoVoxel -> wavetable) gets its LIVE params.noises array, as is:
    // no legacy-row synthesis (the legacy keys belong to the native algorithm). Anything else gets [].
    // Returning a fresh [] for a declared layer broke "Add noise": the click wrote to a throwaway array.
    declaredRackNoises(layer, source) {
      if (this.declaredNoiseRackSource(layer) !== source) return [];
      if (!Array.isArray(layer.params.noises)) layer.params.noises = [];
      return layer.params.noises;
    },

    ensureWavetableNoises(layer) {
      if (!layer) return [];
      if (layer.type !== 'wavetable' && layer.type !== 'rainfall' && layer.type !== 'terrain' && layer.type !== 'moire' && layer.type !== 'radialRays' /* w2-gen-c */ && /* w2-image-e */ layer.type !== 'halftone' /* end w2-image-e */) return this.declaredRackNoises(layer, 'wavetable');
      const { base, templates } = this.getWavetableNoiseTemplates('wavetable');
      let noises = layer.params.noises;
      if (!Array.isArray(noises) || !noises.length) {
        // The row shown for an empty list must be what the engine renders for an empty list.
        // Rainfall's legacy fallback samples noise only when a legacy `amplitude` > 0 exists, and
        // terrain's default stack is empty (no rack noise), so for those the synthesized row is
        // real but OFF (closed eye, template values ready to enable). Wavetable's empty list
        // already renders the legacy noise, so it stays on.
        const engineAppliesEmptyList = layer.type === 'wavetable' || /* w2-image-e: Glyph Field channels read this row, so it starts on */ layer.type === 'halftone' || (layer.type === 'rainfall' && Number(layer.params.amplitude) > 0);
        const legacy = {
          id: 'noise-1',
          enabled: engineAppliesEmptyList,
          type: layer.params.noiseType || base.type,
          blend: base.blend,
          amplitude:
            (layer.params.noiseType || base.type) === 'image' && layer.params.amplitude === undefined
              ? IMAGE_NOISE_DEFAULT_AMPLITUDE
              : layer.params.amplitude ?? base.amplitude,
          zoom: layer.params.zoom ?? base.zoom,
          freq: layer.params.freq ?? base.freq,
          angle: layer.params.noiseAngle ?? base.angle,
          shiftX: base.shiftX,
          shiftY: base.shiftY,
          tileMode: base.tileMode,
          tilePadding: base.tilePadding,
          patternScale: base.patternScale,
          warpStrength: base.warpStrength,
          cellularScale: base.cellularScale,
          cellularJitter: base.cellularJitter,
          stepsCount: base.stepsCount,
          seed: base.seed,
          imageId: layer.params.noiseImageId || base.imageId,
          imageName: layer.params.noiseImageName || base.imageName,
          imagePreview: base.imagePreview,
          imageAlgo: layer.params.imageAlgo || base.imageAlgo,
          imageThreshold: layer.params.imageThreshold ?? base.imageThreshold,
          imagePosterize: layer.params.imagePosterize ?? base.imagePosterize,
          imageBlur: layer.params.imageBlur ?? base.imageBlur,
          imageBlurRadius: base.imageBlurRadius,
          imageBlurStrength: base.imageBlurStrength,
          imageBrightness: base.imageBrightness,
          imageLevelsLow: base.imageLevelsLow,
          imageLevelsHigh: base.imageLevelsHigh,
          imageEmbossStrength: base.imageEmbossStrength,
          imageSharpenAmount: base.imageSharpenAmount,
          imageSharpenRadius: base.imageSharpenRadius,
          imageMedianRadius: base.imageMedianRadius,
          imageGamma: base.imageGamma,
          imageContrast: base.imageContrast,
          imageSolarize: base.imageSolarize,
          imagePixelate: base.imagePixelate,
          imageDither: base.imageDither,
          noiseStyle: base.noiseStyle,
          noiseThreshold: base.noiseThreshold,
          imageWidth: base.imageWidth,
          imageHeight: base.imageHeight,
          microFreq: base.microFreq,
        };
        this.normalizeImageEffects(legacy, base.imageEffects?.[0]);
        noises = [legacy];
        layer.params.noises = noises;
      }
      noises = noises.map((noise, idx) => {
        const template = templates[idx] || templates[templates.length - 1] || base;
        const next = {
          ...base,
          ...clone(template),
          ...(noise || {}),
          id: noise?.id || template.id || `noise-${idx + 1}`,
          enabled: noise?.enabled !== false,
        };
        if (!next.tileMode) next.tileMode = next.type === 'image' ? 'off' : base.tileMode;
        if (next.tileMode === 'off') next.tilePadding = 0;
        if (next.type === 'image' && next.imageWidth === undefined && next.freq !== undefined) {
          next.imageWidth = next.freq;
        }
        if (next.type === 'image' && (noise?.amplitude === undefined || noise?.amplitude === null)) {
          next.amplitude = IMAGE_NOISE_DEFAULT_AMPLITUDE;
        }
        if (!next.noiseStyle) next.noiseStyle = base.noiseStyle || 'linear';
        if (next.noiseThreshold === undefined) next.noiseThreshold = base.noiseThreshold ?? 0;
        if (next.imageWidth === undefined) next.imageWidth = base.imageWidth ?? 1;
        if (next.imageHeight === undefined) next.imageHeight = base.imageHeight ?? 1;
        if (next.microFreq === undefined) next.microFreq = base.microFreq ?? 0;
        if (next.imageInvertColor === undefined) next.imageInvertColor = base.imageInvertColor || false;
        if (next.imageInvertOpacity === undefined) next.imageInvertOpacity = base.imageInvertOpacity || false;
        this.normalizeImageEffects(next, base.imageEffects?.[0]);
        return next;
      });
      layer.params.noises = noises;
      return noises;
    },

    ensureSpiralNoises(layer) {
      if (!layer) return [];
      if (layer.type !== 'spiral') return this.declaredRackNoises(layer, 'spiral');
      const { base, templates } = this.getWavetableNoiseTemplates('spiral');
      let noises = layer.params.noises;
      if (!Array.isArray(noises) || !noises.length) {
        // Spiral's empty-list fallback renders a turbulence layer at the legacy noiseAmp / noiseFreq
        // (see spiral.js), and nothing when noiseAmp is 0. The row mirrors that exactly.
        const spiralLegacyOn = Number(layer.params.noiseAmp) > 0;
        const legacy = {
          id: 'noise-1',
          enabled: spiralLegacyOn,
          type: 'turbulence',
          applyMode: 'topdown',
          blend: base.blend,
          amplitude: spiralLegacyOn ? layer.params.noiseAmp : base.amplitude,
          zoom: layer.params.noiseFreq ?? base.zoom,
          freq: base.freq,
          angle: base.angle,
          shiftX: base.shiftX,
          shiftY: base.shiftY,
          tileMode: base.tileMode,
          tilePadding: base.tilePadding,
          patternScale: base.patternScale,
          warpStrength: base.warpStrength,
          cellularScale: base.cellularScale,
          cellularJitter: base.cellularJitter,
          stepsCount: base.stepsCount,
          seed: base.seed,
          imageId: base.imageId,
          imageName: base.imageName,
          imagePreview: base.imagePreview,
          imageAlgo: base.imageAlgo,
          imageThreshold: base.imageThreshold,
          imagePosterize: base.imagePosterize,
          imageBlur: base.imageBlur,
          imageBlurRadius: base.imageBlurRadius,
          imageBlurStrength: base.imageBlurStrength,
          imageBrightness: base.imageBrightness,
          imageLevelsLow: base.imageLevelsLow,
          imageLevelsHigh: base.imageLevelsHigh,
          imageEmbossStrength: base.imageEmbossStrength,
          imageSharpenAmount: base.imageSharpenAmount,
          imageSharpenRadius: base.imageSharpenRadius,
          imageMedianRadius: base.imageMedianRadius,
          imageGamma: base.imageGamma,
          imageContrast: base.imageContrast,
          imageSolarize: base.imageSolarize,
          imagePixelate: base.imagePixelate,
          imageDither: base.imageDither,
          noiseStyle: base.noiseStyle,
          noiseThreshold: base.noiseThreshold,
          imageWidth: base.imageWidth,
          imageHeight: base.imageHeight,
          microFreq: base.microFreq,
        };
        this.normalizeImageEffects(legacy, base.imageEffects?.[0]);
        noises = [legacy];
        layer.params.noises = noises;
      }
      noises = noises.map((noise, idx) => {
        const template = templates[idx] || templates[templates.length - 1] || base;
        const next = {
          ...base,
          ...clone(template),
          ...(noise || {}),
          id: noise?.id || template.id || `noise-${idx + 1}`,
          enabled: noise?.enabled !== false,
        };
        if (!next.tileMode) next.tileMode = next.type === 'image' ? 'off' : base.tileMode;
        if (next.tileMode === 'off') next.tilePadding = 0;
        if (!next.applyMode) next.applyMode = base.applyMode || 'topdown';
        if (next.type === 'image' && next.imageWidth === undefined && next.freq !== undefined) {
          next.imageWidth = next.freq;
        }
        if (next.type === 'image' && (noise?.amplitude === undefined || noise?.amplitude === null)) {
          next.amplitude = IMAGE_NOISE_DEFAULT_AMPLITUDE;
        }
        if (!next.noiseStyle) next.noiseStyle = base.noiseStyle || 'linear';
        if (next.noiseThreshold === undefined) next.noiseThreshold = base.noiseThreshold ?? 0;
        if (next.imageWidth === undefined) next.imageWidth = base.imageWidth ?? 1;
        if (next.imageHeight === undefined) next.imageHeight = base.imageHeight ?? 1;
        if (next.microFreq === undefined) next.microFreq = base.microFreq ?? 0;
        if (next.imageInvertColor === undefined) next.imageInvertColor = base.imageInvertColor || false;
        if (next.imageInvertOpacity === undefined) next.imageInvertOpacity = base.imageInvertOpacity || false;
        this.normalizeImageEffects(next, base.imageEffects?.[0]);
        return next;
      });
      layer.params.noises = noises;
      return noises;
    },

    ensureRingsNoises(layer) {
      if (!layer) return [];
      if (layer.type !== 'rings') return this.declaredRackNoises(layer, 'rings');
      const { base, templates } = this.getWavetableNoiseTemplates('rings');
      let noises = layer.params.noises;
      if (!Array.isArray(noises) || !noises.length) {
        const legacy = {
          id: 'noise-1',
          enabled: true,
          type: layer.params.noiseType || base.type,
          blend: base.blend,
          amplitude: layer.params.amplitude ?? base.amplitude,
          zoom: layer.params.noiseScale ?? base.zoom,
          freq: base.freq,
          angle: base.angle,
          shiftX: layer.params.noiseOffsetX ?? base.shiftX,
          shiftY: layer.params.noiseOffsetY ?? base.shiftY,
          tileMode: base.tileMode,
          tilePadding: base.tilePadding,
          patternScale: base.patternScale,
          warpStrength: base.warpStrength,
          cellularScale: base.cellularScale,
          cellularJitter: base.cellularJitter,
          stepsCount: base.stepsCount,
          seed: base.seed,
          applyMode: base.applyMode,
          ringDrift: layer.params.noiseLayer ?? base.ringDrift,
          ringRadius: layer.params.noiseRadius ?? base.ringRadius,
          imageId: layer.params.noiseImageId || base.imageId,
          imageName: layer.params.noiseImageName || base.imageName,
          imagePreview: base.imagePreview,
          imageAlgo: layer.params.imageAlgo || base.imageAlgo,
          imageThreshold: layer.params.imageThreshold ?? base.imageThreshold,
          imagePosterize: layer.params.imagePosterize ?? base.imagePosterize,
          imageBlur: layer.params.imageBlur ?? base.imageBlur,
          imageBlurRadius: base.imageBlurRadius,
          imageBlurStrength: base.imageBlurStrength,
          imageBrightness: base.imageBrightness,
          imageLevelsLow: base.imageLevelsLow,
          imageLevelsHigh: base.imageLevelsHigh,
          imageEmbossStrength: base.imageEmbossStrength,
          imageSharpenAmount: base.imageSharpenAmount,
          imageSharpenRadius: base.imageSharpenRadius,
          imageMedianRadius: base.imageMedianRadius,
          imageGamma: base.imageGamma,
          imageContrast: base.imageContrast,
          imageSolarize: base.imageSolarize,
          imagePixelate: base.imagePixelate,
          imageDither: base.imageDither,
          noiseStyle: base.noiseStyle,
          noiseThreshold: base.noiseThreshold,
          imageWidth: base.imageWidth,
          imageHeight: base.imageHeight,
          microFreq: base.microFreq,
        };
        this.normalizeImageEffects(legacy, base.imageEffects?.[0]);
        noises = [legacy];
        layer.params.noises = noises;
      }
      noises = noises.map((noise, idx) => {
        const template = templates[idx] || templates[templates.length - 1] || base;
        const next = {
          ...base,
          ...clone(template),
          ...(noise || {}),
          id: noise?.id || template.id || `noise-${idx + 1}`,
          enabled: noise?.enabled !== false,
        };
        if (!next.tileMode) next.tileMode = next.type === 'image' ? 'off' : base.tileMode;
        if (next.tileMode === 'off') next.tilePadding = 0;
        if (!next.applyMode) next.applyMode = base.applyMode || 'orbit';
        if (next.ringDrift === undefined) next.ringDrift = base.ringDrift ?? 0.5;
        if (next.ringRadius === undefined) next.ringRadius = base.ringRadius ?? 100;
        if (next.type === 'image' && next.imageWidth === undefined && next.freq !== undefined) {
          next.imageWidth = next.freq;
        }
        if (next.type === 'image' && (noise?.amplitude === undefined || noise?.amplitude === null)) {
          next.amplitude = IMAGE_NOISE_DEFAULT_AMPLITUDE;
        }
        if (!next.noiseStyle) next.noiseStyle = base.noiseStyle || 'linear';
        if (next.noiseThreshold === undefined) next.noiseThreshold = base.noiseThreshold ?? 0;
        if (next.imageWidth === undefined) next.imageWidth = base.imageWidth ?? 1;
        if (next.imageHeight === undefined) next.imageHeight = base.imageHeight ?? 1;
        if (next.microFreq === undefined) next.microFreq = base.microFreq ?? 0;
        if (next.imageInvertColor === undefined) next.imageInvertColor = base.imageInvertColor || false;
        if (next.imageInvertOpacity === undefined) next.imageInvertOpacity = base.imageInvertOpacity || false;
        this.normalizeImageEffects(next, base.imageEffects?.[0]);
        return next;
      });
      layer.params.noises = noises;
      return noises;
    },

    ensureTopoNoises(layer) {
      if (!layer) return [];
      if (layer.type !== 'topo') return this.declaredRackNoises(layer, 'topo');
      const { base, templates } = this.getWavetableNoiseTemplates('topo');
      let noises = layer.params.noises;
      if (!Array.isArray(noises) || !noises.length) {
        const legacy = {
          id: 'noise-1',
          enabled: true,
          type: layer.params.noiseType || base.type,
          blend: base.blend,
          amplitude: 1,
          zoom: layer.params.noiseScale ?? base.zoom,
          freq: base.freq,
          angle: base.angle,
          shiftX: layer.params.noiseOffsetX ?? base.shiftX,
          shiftY: layer.params.noiseOffsetY ?? base.shiftY,
          tileMode: base.tileMode,
          tilePadding: base.tilePadding,
          patternScale: base.patternScale,
          warpStrength: base.warpStrength,
          cellularScale: base.cellularScale,
          cellularJitter: base.cellularJitter,
          stepsCount: base.stepsCount,
          seed: base.seed,
          octaves: layer.params.octaves ?? base.octaves,
          lacunarity: layer.params.lacunarity ?? base.lacunarity,
          gain: layer.params.gain ?? base.gain,
          imageId: layer.params.noiseImageId || base.imageId,
          imageName: layer.params.noiseImageName || base.imageName,
          imagePreview: base.imagePreview,
          imageAlgo: layer.params.imageAlgo || base.imageAlgo,
          imageThreshold: layer.params.imageThreshold ?? base.imageThreshold,
          imagePosterize: layer.params.imagePosterize ?? base.imagePosterize,
          imageBlur: layer.params.imageBlur ?? base.imageBlur,
          imageBlurRadius: base.imageBlurRadius,
          imageBlurStrength: base.imageBlurStrength,
          imageBrightness: base.imageBrightness,
          imageLevelsLow: base.imageLevelsLow,
          imageLevelsHigh: base.imageLevelsHigh,
          imageEmbossStrength: base.imageEmbossStrength,
          imageSharpenAmount: base.imageSharpenAmount,
          imageSharpenRadius: base.imageSharpenRadius,
          imageMedianRadius: base.imageMedianRadius,
          imageGamma: base.imageGamma,
          imageContrast: base.imageContrast,
          imageSolarize: base.imageSolarize,
          imagePixelate: base.imagePixelate,
          imageDither: base.imageDither,
          noiseStyle: base.noiseStyle,
          noiseThreshold: base.noiseThreshold,
          imageWidth: base.imageWidth,
          imageHeight: base.imageHeight,
          microFreq: base.microFreq,
        };
        this.normalizeImageEffects(legacy, base.imageEffects?.[0]);
        noises = [legacy];
        layer.params.noises = noises;
      }
      noises = noises.map((noise, idx) => {
        const template = templates[idx] || templates[templates.length - 1] || base;
        const next = {
          ...base,
          ...clone(template),
          ...(noise || {}),
          id: noise?.id || template.id || `noise-${idx + 1}`,
          enabled: noise?.enabled !== false,
        };
        if (!next.tileMode) next.tileMode = next.type === 'image' ? 'off' : base.tileMode;
        if (next.tileMode === 'off') next.tilePadding = 0;
        if (next.octaves === undefined) next.octaves = base.octaves ?? 3;
        if (next.lacunarity === undefined) next.lacunarity = base.lacunarity ?? 2.0;
        if (next.gain === undefined) next.gain = base.gain ?? 0.5;
        if (next.type === 'image' && next.imageWidth === undefined && next.freq !== undefined) {
          next.imageWidth = next.freq;
        }
        if (next.type === 'image' && (noise?.amplitude === undefined || noise?.amplitude === null)) {
          next.amplitude = IMAGE_NOISE_DEFAULT_AMPLITUDE;
        }
        if (!next.noiseStyle) next.noiseStyle = base.noiseStyle || 'linear';
        if (next.noiseThreshold === undefined) next.noiseThreshold = base.noiseThreshold ?? 0;
        if (next.imageWidth === undefined) next.imageWidth = base.imageWidth ?? 1;
        if (next.imageHeight === undefined) next.imageHeight = base.imageHeight ?? 1;
        if (next.microFreq === undefined) next.microFreq = base.microFreq ?? 0;
        if (next.imageInvertColor === undefined) next.imageInvertColor = base.imageInvertColor || false;
        if (next.imageInvertOpacity === undefined) next.imageInvertOpacity = base.imageInvertOpacity || false;
        this.normalizeImageEffects(next, base.imageEffects?.[0]);
        return next;
      });
      layer.params.noises = noises;
      return noises;
    },

    ensureRasterPlaneNoises(layer) {
      if (!layer) return [];
      if (layer.type !== 'rasterPlane') return this.declaredRackNoises(layer, 'rasterPlane');
      const { base, templates } = this.getWavetableNoiseTemplates('rasterPlane');
      let noises = layer.params.noises;
      if (!Array.isArray(noises) || !noises.length) {
        // New layer default: start with just the Image base layer so the source
        // selection is the first thing the user sees in the noise stack. Seed the
        // Image control defaults so the card's sliders bind cleanly.
        noises = [
          {
            type: 'imageSource',
            id: `img-src-${Date.now().toString(36)}`,
            // An empty rasterPlane list renders without the Image base layer (raster-plane.js only
            // reads an enabled imageSource), so the synthesized base row starts OFF.
            enabled: false,
            ...imageSourceControlDefaults(),
          },
        ];
        layer.params.noises = noises;
        return noises;
      }
      noises = noises.map((noise, idx) => {
        // imageSource layers are the Image base marker — seed the Image control
        // defaults for any missing field, but otherwise pass through (the source
        // selection + image identity live on layer.params, not the entry).
        if (noise && noise.type === 'imageSource') {
          const defaults = imageSourceControlDefaults();
          Object.keys(defaults).forEach((key) => {
            if (noise[key] === undefined) noise[key] = defaults[key];
          });
          if (!Array.isArray(noise.imageEffects)) noise.imageEffects = [];
          return noise;
        }
        const template = templates[idx] || templates[templates.length - 1] || base;
        const next = {
          ...base,
          ...clone(template),
          ...(noise || {}),
          id: noise?.id || template.id || `noise-${idx + 1}`,
          enabled: noise?.enabled !== false,
        };
        if (!next.tileMode) next.tileMode = next.type === 'image' ? 'off' : base.tileMode;
        if (next.tileMode === 'off') next.tilePadding = 0;
        if (next.octaves === undefined) next.octaves = base.octaves ?? 3;
        if (next.lacunarity === undefined) next.lacunarity = base.lacunarity ?? 2.0;
        if (next.gain === undefined) next.gain = base.gain ?? 0.5;
        if (next.type === 'image' && next.imageWidth === undefined && next.freq !== undefined) {
          next.imageWidth = next.freq;
        }
        if (next.type === 'image' && (noise?.amplitude === undefined || noise?.amplitude === null)) {
          next.amplitude = IMAGE_NOISE_DEFAULT_AMPLITUDE;
        }
        if (!next.noiseStyle) next.noiseStyle = base.noiseStyle || 'linear';
        if (next.noiseThreshold === undefined) next.noiseThreshold = base.noiseThreshold ?? 0;
        if (next.imageWidth === undefined) next.imageWidth = base.imageWidth ?? 1;
        if (next.imageHeight === undefined) next.imageHeight = base.imageHeight ?? 1;
        if (next.microFreq === undefined) next.microFreq = base.microFreq ?? 0;
        if (next.imageInvertColor === undefined) next.imageInvertColor = base.imageInvertColor || false;
        if (next.imageInvertOpacity === undefined) next.imageInvertOpacity = base.imageInvertOpacity || false;
        this.normalizeImageEffects(next, base.imageEffects?.[0]);
        return next;
      });
      layer.params.noises = noises;
      return noises;
    },

    ensureFlowfieldNoises(layer) {
      if (!layer) return [];
      if (layer.type !== 'flowfield') return this.declaredRackNoises(layer, 'flowfield');
      const { base, templates } = this.getWavetableNoiseTemplates('flowfield');
      let noises = layer.params.noises;
      if (!Array.isArray(noises) || !noises.length) {
        const flowMode = layer.params.flowMode || (layer.params.noiseType === 'curl' ? 'curl' : base.fieldMode || 'angle');
        if (!layer.params.flowMode) layer.params.flowMode = flowMode;
        // An empty flowfield stack renders just the base flow (flowfield.js), so the synthesized row
        // is real but OFF: enabling it is the user's explicit choice to add noise.
        const legacy = {
          id: 'noise-1',
          enabled: false,
          type: layer.params.noiseType === 'curl' ? base.type : layer.params.noiseType || base.type,
          blend: base.blend,
          amplitude: 1,
          zoom: layer.params.noiseScale ?? base.zoom,
          freq: base.freq,
          angle: base.angle,
          shiftX: layer.params.noiseOffsetX ?? base.shiftX,
          shiftY: layer.params.noiseOffsetY ?? base.shiftY,
          tileMode: base.tileMode,
          tilePadding: base.tilePadding,
          patternScale: base.patternScale,
          warpStrength: base.warpStrength,
          cellularScale: base.cellularScale,
          cellularJitter: base.cellularJitter,
          stepsCount: base.stepsCount,
          seed: base.seed,
          octaves: layer.params.octaves ?? base.octaves,
          lacunarity: layer.params.lacunarity ?? base.lacunarity,
          gain: layer.params.gain ?? base.gain,
          fieldMode: flowMode,
          imageId: layer.params.noiseImageId || base.imageId,
          imageName: layer.params.noiseImageName || base.imageName,
          imagePreview: base.imagePreview,
          imageAlgo: layer.params.imageAlgo || base.imageAlgo,
          imageThreshold: layer.params.imageThreshold ?? base.imageThreshold,
          imagePosterize: layer.params.imagePosterize ?? base.imagePosterize,
          imageBlur: layer.params.imageBlur ?? base.imageBlur,
          imageBlurRadius: base.imageBlurRadius,
          imageBlurStrength: base.imageBlurStrength,
          imageBrightness: base.imageBrightness,
          imageLevelsLow: base.imageLevelsLow,
          imageLevelsHigh: base.imageLevelsHigh,
          imageEmbossStrength: base.imageEmbossStrength,
          imageSharpenAmount: base.imageSharpenAmount,
          imageSharpenRadius: base.imageSharpenRadius,
          imageMedianRadius: base.imageMedianRadius,
          imageGamma: base.imageGamma,
          imageContrast: base.imageContrast,
          imageSolarize: base.imageSolarize,
          imagePixelate: base.imagePixelate,
          imageDither: base.imageDither,
          noiseStyle: base.noiseStyle,
          noiseThreshold: base.noiseThreshold,
          imageWidth: base.imageWidth,
          imageHeight: base.imageHeight,
          microFreq: base.microFreq,
        };
        this.normalizeImageEffects(legacy, base.imageEffects?.[0]);
        noises = [legacy];
        layer.params.noises = noises;
      }
      noises = noises.map((noise, idx) => {
        const template = templates[idx] || templates[templates.length - 1] || base;
        const next = {
          ...base,
          ...clone(template),
          ...(noise || {}),
          id: noise?.id || template.id || `noise-${idx + 1}`,
          enabled: noise?.enabled !== false,
        };
        if (!next.tileMode) next.tileMode = next.type === 'image' ? 'off' : base.tileMode;
        if (next.tileMode === 'off') next.tilePadding = 0;
        if (next.fieldMode === undefined) next.fieldMode = base.fieldMode || 'angle';
        if (next.octaves === undefined) next.octaves = base.octaves ?? 2;
        if (next.lacunarity === undefined) next.lacunarity = base.lacunarity ?? 2.0;
        if (next.gain === undefined) next.gain = base.gain ?? 0.5;
        if (next.type === 'image' && next.imageWidth === undefined && next.freq !== undefined) {
          next.imageWidth = next.freq;
        }
        if (next.type === 'image' && (noise?.amplitude === undefined || noise?.amplitude === null)) {
          next.amplitude = IMAGE_NOISE_DEFAULT_AMPLITUDE;
        }
        if (!next.noiseStyle) next.noiseStyle = base.noiseStyle || 'linear';
        if (next.noiseThreshold === undefined) next.noiseThreshold = base.noiseThreshold ?? 0;
        if (next.imageWidth === undefined) next.imageWidth = base.imageWidth ?? 1;
        if (next.imageHeight === undefined) next.imageHeight = base.imageHeight ?? 1;
        if (next.microFreq === undefined) next.microFreq = base.microFreq ?? 0;
        if (next.imageInvertColor === undefined) next.imageInvertColor = base.imageInvertColor || false;
        if (next.imageInvertOpacity === undefined) next.imageInvertOpacity = base.imageInvertOpacity || false;
        this.normalizeImageEffects(next, base.imageEffects?.[0]);
        return next;
      });
      layer.params.noises = noises;
      return noises;
    },

    ensureSvgDistortNoises(layer) {
      if (!layer) return [];
      if (layer.type !== 'svgDistort') return this.declaredRackNoises(layer, 'svgDistort');
      const { base, templates } = this.getWavetableNoiseTemplates('svgDistort');
      let noises = layer.params.noises;
      if (!Array.isArray(noises) || !noises.length) {
        layer.params.noises = [];
        return [];
      }
      noises = noises.map((noise, idx) => {
        const template = templates[idx] || templates[templates.length - 1] || base;
        const next = {
          ...base,
          ...clone(template),
          ...(noise || {}),
          id: noise?.id || template.id || `noise-${idx + 1}`,
          enabled: noise?.enabled !== false,
        };
        if (!next.tileMode) next.tileMode = next.type === 'image' ? 'off' : base.tileMode;
        if (next.tileMode === 'off') next.tilePadding = 0;
        if (next.octaves === undefined) next.octaves = base.octaves ?? 2;
        if (next.lacunarity === undefined) next.lacunarity = base.lacunarity ?? 2.0;
        if (next.gain === undefined) next.gain = base.gain ?? 0.5;
        if (next.type === 'image' && next.imageWidth === undefined && next.freq !== undefined) {
          next.imageWidth = next.freq;
        }
        if (next.type === 'image' && (noise?.amplitude === undefined || noise?.amplitude === null)) {
          next.amplitude = IMAGE_NOISE_DEFAULT_AMPLITUDE;
        }
        if (!next.noiseStyle) next.noiseStyle = base.noiseStyle || 'linear';
        if (next.noiseThreshold === undefined) next.noiseThreshold = base.noiseThreshold ?? 0;
        if (next.imageWidth === undefined) next.imageWidth = base.imageWidth ?? 1;
        if (next.imageHeight === undefined) next.imageHeight = base.imageHeight ?? 1;
        if (next.microFreq === undefined) next.microFreq = base.microFreq ?? 0;
        if (next.imageInvertColor === undefined) next.imageInvertColor = base.imageInvertColor || false;
        if (next.imageInvertOpacity === undefined) next.imageInvertOpacity = base.imageInvertOpacity || false;
        this.normalizeImageEffects(next, base.imageEffects?.[0]);
        return next;
      });
      layer.params.noises = noises;
      return noises;
    },

    ensureGridNoises(layer) {
      if (!layer) return [];
      if (layer.type !== 'grid') return this.declaredRackNoises(layer, 'grid');
      const { base, templates } = this.getWavetableNoiseTemplates('grid');
      let noises = layer.params.noises;
      if (!Array.isArray(noises) || !noises.length) {
        const legacy = {
          id: 'noise-1',
          enabled: true,
          type: layer.params.noiseType || base.type,
          blend: base.blend,
          amplitude: 1,
          zoom: layer.params.noiseScale ?? base.zoom,
          freq: base.freq,
          angle: base.angle,
          shiftX: layer.params.noiseOffsetX ?? base.shiftX,
          shiftY: layer.params.noiseOffsetY ?? base.shiftY,
          tileMode: base.tileMode,
          tilePadding: base.tilePadding,
          patternScale: base.patternScale,
          warpStrength: base.warpStrength,
          cellularScale: base.cellularScale,
          cellularJitter: base.cellularJitter,
          stepsCount: base.stepsCount,
          seed: base.seed,
          octaves: layer.params.octaves ?? base.octaves,
          lacunarity: layer.params.lacunarity ?? base.lacunarity,
          gain: layer.params.gain ?? base.gain,
          imageId: layer.params.noiseImageId || base.imageId,
          imageName: layer.params.noiseImageName || base.imageName,
          imagePreview: base.imagePreview,
          imageAlgo: layer.params.imageAlgo || base.imageAlgo,
          imageThreshold: layer.params.imageThreshold ?? base.imageThreshold,
          imagePosterize: layer.params.imagePosterize ?? base.imagePosterize,
          imageBlur: layer.params.imageBlur ?? base.imageBlur,
          imageBlurRadius: base.imageBlurRadius,
          imageBlurStrength: base.imageBlurStrength,
          imageBrightness: base.imageBrightness,
          imageLevelsLow: base.imageLevelsLow,
          imageLevelsHigh: base.imageLevelsHigh,
          imageEmbossStrength: base.imageEmbossStrength,
          imageSharpenAmount: base.imageSharpenAmount,
          imageSharpenRadius: base.imageSharpenRadius,
          imageMedianRadius: base.imageMedianRadius,
          imageGamma: base.imageGamma,
          imageContrast: base.imageContrast,
          imageSolarize: base.imageSolarize,
          imagePixelate: base.imagePixelate,
          imageDither: base.imageDither,
          noiseStyle: base.noiseStyle,
          noiseThreshold: base.noiseThreshold,
          imageWidth: base.imageWidth,
          imageHeight: base.imageHeight,
          microFreq: base.microFreq,
        };
        this.normalizeImageEffects(legacy, base.imageEffects?.[0]);
        noises = [legacy];
        layer.params.noises = noises;
      }
      noises = noises.map((noise, idx) => {
        const template = templates[idx] || templates[templates.length - 1] || base;
        const next = {
          ...base,
          ...clone(template),
          ...(noise || {}),
          id: noise?.id || template.id || `noise-${idx + 1}`,
          enabled: noise?.enabled !== false,
        };
        if (!next.tileMode) next.tileMode = next.type === 'image' ? 'off' : base.tileMode;
        if (next.tileMode === 'off') next.tilePadding = 0;
        if (next.octaves === undefined) next.octaves = base.octaves ?? 1;
        if (next.lacunarity === undefined) next.lacunarity = base.lacunarity ?? 2.0;
        if (next.gain === undefined) next.gain = base.gain ?? 0.5;
        if (next.type === 'image' && next.imageWidth === undefined && next.freq !== undefined) {
          next.imageWidth = next.freq;
        }
        if (next.type === 'image' && (noise?.amplitude === undefined || noise?.amplitude === null)) {
          next.amplitude = IMAGE_NOISE_DEFAULT_AMPLITUDE;
        }
        if (!next.noiseStyle) next.noiseStyle = base.noiseStyle || 'linear';
        if (next.noiseThreshold === undefined) next.noiseThreshold = base.noiseThreshold ?? 0;
        if (next.imageWidth === undefined) next.imageWidth = base.imageWidth ?? 1;
        if (next.imageHeight === undefined) next.imageHeight = base.imageHeight ?? 1;
        if (next.microFreq === undefined) next.microFreq = base.microFreq ?? 0;
        if (next.imageInvertColor === undefined) next.imageInvertColor = base.imageInvertColor || false;
        if (next.imageInvertOpacity === undefined) next.imageInvertOpacity = base.imageInvertOpacity || false;
        this.normalizeImageEffects(next, base.imageEffects?.[0]);
        return next;
      });
      layer.params.noises = noises;
      return noises;
    },

    ensurePhyllaNoises(layer) {
      if (!layer) return [];
      if (layer.type !== 'phylla') return this.declaredRackNoises(layer, 'phylla');
      const { base, templates } = this.getWavetableNoiseTemplates('phylla');
      let noises = layer.params.noises;
      if (!Array.isArray(noises) || !noises.length) {
        const legacy = {
          id: 'noise-1',
          enabled: true,
          type: layer.params.noiseType || base.type,
          blend: base.blend,
          amplitude: 1,
          zoom: layer.params.noiseScale ?? base.zoom,
          freq: base.freq,
          angle: base.angle,
          shiftX: layer.params.noiseOffsetX ?? base.shiftX,
          shiftY: layer.params.noiseOffsetY ?? base.shiftY,
          tileMode: base.tileMode,
          tilePadding: base.tilePadding,
          patternScale: base.patternScale,
          warpStrength: base.warpStrength,
          cellularScale: base.cellularScale,
          cellularJitter: base.cellularJitter,
          stepsCount: base.stepsCount,
          seed: base.seed,
          octaves: layer.params.octaves ?? base.octaves,
          lacunarity: layer.params.lacunarity ?? base.lacunarity,
          gain: layer.params.gain ?? base.gain,
          imageId: layer.params.noiseImageId || base.imageId,
          imageName: layer.params.noiseImageName || base.imageName,
          imagePreview: base.imagePreview,
          imageAlgo: layer.params.imageAlgo || base.imageAlgo,
          imageThreshold: layer.params.imageThreshold ?? base.imageThreshold,
          imagePosterize: layer.params.imagePosterize ?? base.imagePosterize,
          imageBlur: layer.params.imageBlur ?? base.imageBlur,
          imageBlurRadius: base.imageBlurRadius,
          imageBlurStrength: base.imageBlurStrength,
          imageBrightness: base.imageBrightness,
          imageLevelsLow: base.imageLevelsLow,
          imageLevelsHigh: base.imageLevelsHigh,
          imageEmbossStrength: base.imageEmbossStrength,
          imageSharpenAmount: base.imageSharpenAmount,
          imageSharpenRadius: base.imageSharpenRadius,
          imageMedianRadius: base.imageMedianRadius,
          imageGamma: base.imageGamma,
          imageContrast: base.imageContrast,
          imageSolarize: base.imageSolarize,
          imagePixelate: base.imagePixelate,
          imageDither: base.imageDither,
          noiseStyle: base.noiseStyle,
          noiseThreshold: base.noiseThreshold,
          imageWidth: base.imageWidth,
          imageHeight: base.imageHeight,
          microFreq: base.microFreq,
        };
        this.normalizeImageEffects(legacy, base.imageEffects?.[0]);
        noises = [legacy];
        layer.params.noises = noises;
      }
      noises = noises.map((noise, idx) => {
        const template = templates[idx] || templates[templates.length - 1] || base;
        const next = {
          ...base,
          ...clone(template),
          ...(noise || {}),
          id: noise?.id || template.id || `noise-${idx + 1}`,
          enabled: noise?.enabled !== false,
        };
        if (!next.tileMode) next.tileMode = next.type === 'image' ? 'off' : base.tileMode;
        if (next.tileMode === 'off') next.tilePadding = 0;
        if (next.octaves === undefined) next.octaves = base.octaves ?? 1;
        if (next.lacunarity === undefined) next.lacunarity = base.lacunarity ?? 2.0;
        if (next.gain === undefined) next.gain = base.gain ?? 0.5;
        if (next.type === 'image' && next.imageWidth === undefined && next.freq !== undefined) {
          next.imageWidth = next.freq;
        }
        if (next.type === 'image' && (noise?.amplitude === undefined || noise?.amplitude === null)) {
          next.amplitude = IMAGE_NOISE_DEFAULT_AMPLITUDE;
        }
        if (!next.noiseStyle) next.noiseStyle = base.noiseStyle || 'linear';
        if (next.noiseThreshold === undefined) next.noiseThreshold = base.noiseThreshold ?? 0;
        if (next.imageWidth === undefined) next.imageWidth = base.imageWidth ?? 1;
        if (next.imageHeight === undefined) next.imageHeight = base.imageHeight ?? 1;
        if (next.microFreq === undefined) next.microFreq = base.microFreq ?? 0;
        if (next.imageInvertColor === undefined) next.imageInvertColor = base.imageInvertColor || false;
        if (next.imageInvertOpacity === undefined) next.imageInvertOpacity = base.imageInvertOpacity || false;
        this.normalizeImageEffects(next, base.imageEffects?.[0]);
        return next;
      });
      layer.params.noises = noises;
      return noises;
    },

    ensurePetalisDriftNoises(layer) {
      if (!layer || !isPetalisLayerType(layer.type)) return [];
      const { base, templates } = this.getWavetableNoiseTemplates('petalisDrift');
      let noises = layer.params.driftNoises;
      if (!Array.isArray(noises) || !noises.length) {
        const legacy = {
          id: 'noise-1',
          enabled: true,
          type: base.type,
          blend: base.blend,
          amplitude: 1,
          zoom: layer.params.driftNoise ?? base.zoom,
          freq: base.freq,
          angle: base.angle,
          shiftX: base.shiftX,
          shiftY: base.shiftY,
          tileMode: base.tileMode,
          tilePadding: base.tilePadding,
          patternScale: base.patternScale,
          warpStrength: base.warpStrength,
          cellularScale: base.cellularScale,
          cellularJitter: base.cellularJitter,
          stepsCount: base.stepsCount,
          seed: base.seed,
          octaves: base.octaves,
          lacunarity: base.lacunarity,
          gain: base.gain,
          imageId: base.imageId,
          imageName: base.imageName,
          imagePreview: base.imagePreview,
          imageAlgo: base.imageAlgo,
          imageThreshold: base.imageThreshold,
          imagePosterize: base.imagePosterize,
          imageBlur: base.imageBlur,
          imageBlurRadius: base.imageBlurRadius,
          imageBlurStrength: base.imageBlurStrength,
          imageBrightness: base.imageBrightness,
          imageLevelsLow: base.imageLevelsLow,
          imageLevelsHigh: base.imageLevelsHigh,
          imageEmbossStrength: base.imageEmbossStrength,
          imageSharpenAmount: base.imageSharpenAmount,
          imageSharpenRadius: base.imageSharpenRadius,
          imageMedianRadius: base.imageMedianRadius,
          imageGamma: base.imageGamma,
          imageContrast: base.imageContrast,
          imageSolarize: base.imageSolarize,
          imagePixelate: base.imagePixelate,
          imageDither: base.imageDither,
          noiseStyle: base.noiseStyle,
          noiseThreshold: base.noiseThreshold,
          imageWidth: base.imageWidth,
          imageHeight: base.imageHeight,
          microFreq: base.microFreq,
        };
        this.normalizeImageEffects(legacy, base.imageEffects?.[0]);
        noises = [legacy];
        layer.params.driftNoises = noises;
      }
      noises = noises.map((noise, idx) => {
        const template = templates[idx] || templates[templates.length - 1] || base;
        const next = {
          ...base,
          ...clone(template),
          ...(noise || {}),
          id: noise?.id || template.id || `noise-${idx + 1}`,
          enabled: noise?.enabled !== false,
        };
        if (!next.tileMode) next.tileMode = next.type === 'image' ? 'off' : base.tileMode;
        if (next.tileMode === 'off') next.tilePadding = 0;
        if (next.octaves === undefined) next.octaves = base.octaves ?? 2;
        if (next.lacunarity === undefined) next.lacunarity = base.lacunarity ?? 2.0;
        if (next.gain === undefined) next.gain = base.gain ?? 0.5;
        if (next.type === 'image' && next.imageWidth === undefined && next.freq !== undefined) {
          next.imageWidth = next.freq;
        }
        if (next.type === 'image' && (noise?.amplitude === undefined || noise?.amplitude === null)) {
          next.amplitude = IMAGE_NOISE_DEFAULT_AMPLITUDE;
        }
        if (!next.noiseStyle) next.noiseStyle = base.noiseStyle || 'linear';
        if (next.noiseThreshold === undefined) next.noiseThreshold = base.noiseThreshold ?? 0;
        if (next.imageWidth === undefined) next.imageWidth = base.imageWidth ?? 1;
        if (next.imageHeight === undefined) next.imageHeight = base.imageHeight ?? 1;
        if (next.microFreq === undefined) next.microFreq = base.microFreq ?? 0;
        if (next.imageInvertColor === undefined) next.imageInvertColor = base.imageInvertColor || false;
        if (next.imageInvertOpacity === undefined) next.imageInvertOpacity = base.imageInvertOpacity || false;
        this.normalizeImageEffects(next, base.imageEffects?.[0]);
        return next;
      });
      layer.params.driftNoises = noises;
      return noises;
    },

    getPetalisModifierLegacyZoom(modifier = {}) {
      if (modifier?.type === 'circularOffset') return 1;
      return clamp(modifier?.scale ?? 0.2, 0.001, 1);
    },

    isPetalisNoiseModifier(modifier = {}) {
      return ['radialNoise', 'circularOffset', 'noise'].includes(modifier?.type);
    },

    ensurePetalisModifierNoises(modifier) {
      if (!modifier || !this.isPetalisNoiseModifier(modifier)) return [];
      const { base, templates } = this.getWavetableNoiseTemplates('petalisDrift');
      let noises = modifier.noises;
      if (!Array.isArray(noises) || !noises.length) {
        const legacy = {
          id: 'noise-1',
          enabled: true,
          type: base.type,
          blend: base.blend,
          amplitude: 1,
          zoom: this.getPetalisModifierLegacyZoom(modifier),
          freq: base.freq,
          angle: base.angle,
          shiftX: base.shiftX,
          shiftY: base.shiftY,
          tileMode: base.tileMode,
          tilePadding: base.tilePadding,
          patternScale: base.patternScale,
          warpStrength: base.warpStrength,
          cellularScale: base.cellularScale,
          cellularJitter: base.cellularJitter,
          stepsCount: base.stepsCount,
          seed: modifier.seed ?? base.seed,
          octaves: base.octaves,
          lacunarity: base.lacunarity,
          gain: base.gain,
          imageId: base.imageId,
          imageName: base.imageName,
          imagePreview: base.imagePreview,
          imageAlgo: base.imageAlgo,
          imageThreshold: base.imageThreshold,
          imagePosterize: base.imagePosterize,
          imageBlur: base.imageBlur,
          imageBlurRadius: base.imageBlurRadius,
          imageBlurStrength: base.imageBlurStrength,
          imageBrightness: base.imageBrightness,
          imageLevelsLow: base.imageLevelsLow,
          imageLevelsHigh: base.imageLevelsHigh,
          imageEmbossStrength: base.imageEmbossStrength,
          imageSharpenAmount: base.imageSharpenAmount,
          imageSharpenRadius: base.imageSharpenRadius,
          imageMedianRadius: base.imageMedianRadius,
          imageGamma: base.imageGamma,
          imageContrast: base.imageContrast,
          imageSolarize: base.imageSolarize,
          imagePixelate: base.imagePixelate,
          imageDither: base.imageDither,
          noiseStyle: base.noiseStyle,
          noiseThreshold: base.noiseThreshold,
          imageWidth: base.imageWidth,
          imageHeight: base.imageHeight,
          microFreq: base.microFreq,
        };
        this.normalizeImageEffects(legacy, base.imageEffects?.[0]);
        noises = [legacy];
        modifier.noises = noises;
      }
      noises = noises.map((noise, idx) => {
        const template = templates[idx] || templates[templates.length - 1] || base;
        const next = {
          ...base,
          ...clone(template),
          ...(noise || {}),
          id: noise?.id || template.id || `noise-${idx + 1}`,
          enabled: noise?.enabled !== false,
        };
        if (!next.tileMode) next.tileMode = next.type === 'image' ? 'off' : base.tileMode;
        if (next.tileMode === 'off') next.tilePadding = 0;
        if (next.octaves === undefined) next.octaves = base.octaves ?? 2;
        if (next.lacunarity === undefined) next.lacunarity = base.lacunarity ?? 2.0;
        if (next.gain === undefined) next.gain = base.gain ?? 0.5;
        if (next.type === 'image' && next.imageWidth === undefined && next.freq !== undefined) {
          next.imageWidth = next.freq;
        }
        if (next.type === 'image' && (noise?.amplitude === undefined || noise?.amplitude === null)) {
          next.amplitude = IMAGE_NOISE_DEFAULT_AMPLITUDE;
        }
        if (!next.noiseStyle) next.noiseStyle = base.noiseStyle || 'linear';
        if (next.noiseThreshold === undefined) next.noiseThreshold = base.noiseThreshold ?? 0;
        if (next.imageWidth === undefined) next.imageWidth = base.imageWidth ?? 1;
        if (next.imageHeight === undefined) next.imageHeight = base.imageHeight ?? 1;
        if (next.microFreq === undefined) next.microFreq = base.microFreq ?? 0;
        if (next.imageInvertColor === undefined) next.imageInvertColor = base.imageInvertColor || false;
        if (next.imageInvertOpacity === undefined) next.imageInvertOpacity = base.imageInvertOpacity || false;
        this.normalizeImageEffects(next, base.imageEffects?.[0]);
        return next;
      });
      modifier.noises = noises;
      return noises;
    },

    createWavetableNoise(index = 0) {
      const { base, templates } = this.getWavetableNoiseTemplates('wavetable');
      const template = templates[index] || templates[templates.length - 1] || base;
      return {
        ...clone(template),
        id: `noise-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
        enabled: true,
      };
    },

    createSpiralNoise(index = 0) {
      const { base, templates } = this.getWavetableNoiseTemplates('spiral');
      const template = templates[index] || templates[templates.length - 1] || base;
      return {
        ...clone(template),
        id: `noise-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
        enabled: true,
        applyMode: template.applyMode ?? 'topdown',
      };
    },

    createRingsNoise(index = 0) {
      const { base, templates } = this.getWavetableNoiseTemplates('rings');
      const template = templates[index] || templates[templates.length - 1] || base;
      return {
        ...clone(template),
        id: `noise-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
        enabled: true,
        applyMode: template.applyMode ?? 'orbit',
      };
    },

    createTopoNoise(index = 0) {
      const { base, templates } = this.getWavetableNoiseTemplates('topo');
      const template = templates[index] || templates[templates.length - 1] || base;
      return {
        ...clone(template),
        id: `noise-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
        enabled: true,
      };
    },

    createRasterPlaneNoise(index = 0) {
      const { base, templates } = this.getWavetableNoiseTemplates('rasterPlane');
      const template = templates[index] || templates[templates.length - 1] || base;
      return {
        ...clone(template),
        id: `noise-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
        enabled: true,
      };
    },

    createFlowfieldNoise(index = 0) {
      const { base, templates } = this.getWavetableNoiseTemplates('flowfield');
      const template = templates[index] || templates[templates.length - 1] || base;
      return {
        ...clone(template),
        id: `noise-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
        enabled: true,
        fieldMode: template.fieldMode ?? 'angle',
      };
    },

    createGridNoise(index = 0) {
      const { base, templates } = this.getWavetableNoiseTemplates('grid');
      const template = templates[index] || templates[templates.length - 1] || base;
      return {
        ...clone(template),
        id: `noise-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
        enabled: true,
      };
    },

    createPhyllaNoise(index = 0) {
      const { base, templates } = this.getWavetableNoiseTemplates('phylla');
      const template = templates[index] || templates[templates.length - 1] || base;
      return {
        ...clone(template),
        id: `noise-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
        enabled: true,
      };
    },

    createPetalisDriftNoise(index = 0) {
      const { base, templates } = this.getWavetableNoiseTemplates('petalisDrift');
      const template = templates[index] || templates[templates.length - 1] || base;
      return {
        ...clone(template),
        id: `noise-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
        enabled: true,
      };
    },

    createPetalisModifierNoise(index = 0, modifier = null) {
      const { base, templates } = this.getWavetableNoiseTemplates('petalisDrift');
      const template = templates[index] || templates[templates.length - 1] || base;
      return {
        ...clone(template),
        id: `noise-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
        enabled: true,
        zoom: index === 0 ? this.getPetalisModifierLegacyZoom(modifier || {}) : template.zoom ?? base.zoom,
        seed: modifier?.seed ?? template.seed ?? base.seed,
      };
    },

    mountPetalisModifierNoiseRack(layer, target, modifier, options = {}) {
      if (!layer || !target || !modifier || !this.isPetalisNoiseModifier(modifier)) return;
      const noiseDefs = window.Vectura._UINoiseDefs.PETALIS_DRIFT_NOISE_DEFS;
      const { base: noiseBase, templates: noiseTemplates } = this.getWavetableNoiseTemplates('petalisDrift');
      const noises = this.ensurePetalisModifierNoises(modifier);
      const assignNoiseStack = (nextNoises) => { modifier.noises = nextNoises; };
      const getNoiseDefault = (index, key) => {
        if (key === 'amplitude' && modifier.noises?.[index]?.type === 'image') return IMAGE_NOISE_DEFAULT_AMPLITUDE;
        if (key === 'zoom' && index === 0 && (!modifier.noises || modifier.noises.length <= 1)) {
          return this.getPetalisModifierLegacyZoom(modifier);
        }
        const template = noiseTemplates[index] || noiseTemplates[noiseTemplates.length - 1] || noiseBase;
        if (template && Object.prototype.hasOwnProperty.call(template, key)) return template[key];
        return noiseBase[key];
      };
      const resetNoise = (noise, index) => {
        const template = noiseTemplates[index] || noiseTemplates[noiseTemplates.length - 1] || noiseBase;
        const keepType = noise.type;
        const keepBlend = noise.blend;
        Object.keys(noiseBase).forEach((key) => {
          if (key === 'id') return;
          const legacyZoom = key === 'zoom' && index === 0 && (!modifier.noises || modifier.noises.length <= 1);
          const nextVal = legacyZoom
            ? this.getPetalisModifierLegacyZoom(modifier)
            : template[key] !== undefined ? template[key] : noiseBase[key];
          noise[key] = Array.isArray(nextVal) ? clone(nextVal) : nextVal;
        });
        if (keepType) noise.type = keepType;
        if (keepBlend) noise.blend = keepBlend;
        if (noise.type === 'image') {
          noise.tileMode = 'off';
          noise.tilePadding = 0;
          noise.amplitude = IMAGE_NOISE_DEFAULT_AMPLITUDE;
        } else if (!noise.tileMode) {
          noise.tileMode = noiseBase.tileMode || 'off';
        }
        if (!noise.noiseStyle) noise.noiseStyle = noiseBase.noiseStyle || 'linear';
        if (noise.noiseThreshold === undefined) noise.noiseThreshold = noiseBase.noiseThreshold ?? 0;
        if (noise.imageWidth === undefined) noise.imageWidth = noiseBase.imageWidth ?? 1;
        if (noise.imageHeight === undefined) noise.imageHeight = noiseBase.imageHeight ?? 1;
        if (noise.microFreq === undefined) noise.microFreq = noiseBase.microFreq ?? 0;
        if (noise.imageInvertColor === undefined) noise.imageInvertColor = noiseBase.imageInvertColor || false;
        if (noise.imageInvertOpacity === undefined) noise.imageInvertOpacity = noiseBase.imageInvertOpacity || false;
        this.normalizeImageEffects(noise, noiseBase.imageEffects?.[0]);
      };
      this._buildNoiseRack(target, {
        layer,
        noiseDefs,
        noiseBase,
        noiseTemplates,
        noises,
        assignNoiseStack,
        getNoiseDefault,
        resetNoise,
        createNoise: (idx) => this.createPetalisModifierNoise(idx, modifier),
        relevanceAlgo: 'petalisDesigner',
        relevanceParams: () => ({}),
        label: options.label || 'Noise Rack',
        containerClass: 'noise-list mt-3',
      });
    },

    // ---- Noise displace effect (layer-effects 3C) -------------------------------------
    // Noise defs for the effect: the flowfield/svgDistort set (every type, blend, tile mode, image,
    // polygon and cellular control) with Amplitude and Zoom in the effect's own mm and 1/mm ranges.
    effectNoiseDefs() {
      const base = window.Vectura._UINoiseDefs.FLOWFIELD_NOISE_DEFS || [];
      const CFG = window.Vectura.EFFECTS_CONFIG || {};
      const R = (CFG.ranges || {}).noise || {};
      const ampMax = R.amplitude?.max ?? 20;
      return base.map((def) => {
        if (def.key === 'amplitude') {
          return { ...def, label: 'Amplitude', min: -ampMax, max: ampMax, step: 0.1, randomMin: 0.2, randomMax: 4, infoKey: 'wavetable.amplitude' };
        }
        if (def.key === 'zoom') {
          return { ...def, label: 'Zoom', min: R.zoom?.min ?? 0.001, max: R.zoom?.max ?? 0.5, step: 0.001, randomMin: 0.01, randomMax: 0.15, infoKey: 'wavetable.zoom' };
        }
        return def;
      });
    },

    effectNoiseBase() {
      const CFG = window.Vectura.EFFECTS_CONFIG || {};
      const D = (CFG.defaults || {}).noise || {};
      const { base } = this.getWavetableNoiseTemplates('svgDistort');
      const zoom = D.zoom ?? 0.05;
      return { ...clone(base), octaves: 1, amplitude: D.amplitude ?? 1.5, zoom, polygonZoomReference: window.Vectura.NoiseRack?.baseLayerShape?.().polygonZoomReference ?? 0.02 };
    },

    // Fill in missing noise fields on an effect's stack (never touches values that are set).
    ensureEffectNoises(effect) {
      const params = effect.params || (effect.params = {});
      if (!Array.isArray(params.noises)) params.noises = [];
      const shape = window.Vectura.NoiseRack?.baseLayerShape?.() || {};
      const { base } = this.getWavetableNoiseTemplates('svgDistort');
      params.noises = params.noises.map((noise, idx) => {
        const next = { ...shape, ...(noise || {}) };
        if (!next.id) next.id = `noise-${idx + 1}`;
        next.enabled = noise?.enabled !== false;
        this.normalizeImageEffects(next, base.imageEffects?.[0]);
        return next;
      });
      return params.noises;
    },

    /**
     * Mount the full Noise Rack for an effect's `params.noises` stack.
     *   owner  - layer or group that holds the effect
     *   target - DOM node the rack is appended to
     *   effect - the effect (effect.params.noises is edited in place)
     *   opts   - { cmds = this.effects, label }
     * Reuses _buildNoiseRack through a thin host (same builders, same controls) whose history and
     * regeneration are routed through ui.effects: one undo entry per edit or slider drag, the
     * canvas repaints while a slider drags, and the Effects tab rows follow every change.
     */
    mountEffectNoiseRack(owner, target, effect, opts = {}) {
      if (!owner || !target || !effect) return null;
      const ui = this;
      const cmds = opts.cmds || ui.effects;
      const ownerId = owner.id;
      const effectId = effect.id;
      const app = ui.app;
      const noiseDefs = ui.effectNoiseDefs();
      const noiseBase = ui.effectNoiseBase();
      const noiseTemplates = [noiseBase];
      let gesture = false;
      let raf = 0;
      let destroyed = false;

      const emit = (preview) => {
        if (!cmds) return;
        cmds._busy = (cmds._busy || 0) + 1;
        try { cmds._regen([ownerId], { preview }); } finally { cmds._busy -= 1; }
        if (!preview && typeof cmds._snapshotSigs === 'function') cmds._ownerSigs = cmds._snapshotSigs();
        if (typeof cmds._changed === 'function') cmds._changed([ownerId], [effectId], 'params', { preview });
      };

      const wrap = document.createElement('div');
      wrap.className = 'fx-noise-rack';
      target.appendChild(wrap);

      const hostApp = Object.create(app);
      hostApp.pushHistory = () => {
        if (gesture) return;
        // _busy keeps the Effects tab from re-rendering (and unmounting this rack) on the history notice.
        if (cmds) cmds._busy = (cmds._busy || 0) + 1;
        try { if (app && typeof app.pushHistory === 'function') app.pushHistory(); } finally { if (cmds) cmds._busy -= 1; }
      };
      hostApp.regen = () => {
        gesture = false;
        if (raf) { cancelAnimationFrame(raf); raf = 0; }
        emit(false);
      };
      const host = Object.create(ui);
      host.app = hostApp;
      host.storeLayerParams = () => {};
      host.updateFormula = () => {};
      host.buildControls = () => build();
      host.liveNoiseEdit = (noise, key, value) => {
        if (destroyed) return;
        if (!gesture) { hostApp.pushHistory(); gesture = true; }
        noise[key] = value;
        if (!raf) {
          raf = requestAnimationFrame(() => { raf = 0; if (!destroyed) emit(true); });
        }
      };

      const getNoiseDefault = (index, key) => {
        if (key === 'amplitude' && noises()[index]?.type === 'image') return IMAGE_NOISE_DEFAULT_AMPLITUDE;
        return noiseBase[key];
      };
      const noises = () => effect.params.noises;
      const resetNoise = (noise) => {
        const keepType = noise.type;
        const keepBlend = noise.blend;
        Object.keys(noiseBase).forEach((key) => {
          if (key === 'id') return;
          const v = noiseBase[key];
          noise[key] = Array.isArray(v) ? clone(v) : v;
        });
        if (keepType) noise.type = keepType;
        if (keepBlend) noise.blend = keepBlend;
        if (noise.type === 'image') {
          noise.tileMode = 'off';
          noise.tilePadding = 0;
          noise.amplitude = IMAGE_NOISE_DEFAULT_AMPLITUDE;
        }
        host.normalizeImageEffects(noise, noiseBase.imageEffects?.[0]);
      };
      const createNoise = (index) => {
        // Each added layer is a finer, quieter pass over the first (still a plain Noise Rack layer).
        const f = Math.min(index, 3);
        return {
          ...clone(noiseBase),
          id: `noise-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
          enabled: true,
          amplitude: Math.round(noiseBase.amplitude * Math.pow(0.5, f) * 100) / 100,
          zoom: Math.min(0.5, Math.round(noiseBase.zoom * Math.pow(2, f) * 1000) / 1000),
        };
      };

      // Compact layer cards (4A): one layer open at a time, the first by default; the choice survives rebuilds.
      let openNoiseId;
      const compact = {
        isOpen: (id, list) => {
          const ids = (list || []).map((n) => n.id);
          const cur = openNoiseId === null ? null : (ids.includes(openNoiseId) ? openNoiseId : ids[0]);
          return cur === id;
        },
        set: (id) => { openNoiseId = id; },
        open: (id) => { openNoiseId = id; },
        gripState: new Map(), // noise id -> open (true/false) set by a drag-bar click; UI-only, never saved
      };

      function build() {
        wrap.innerHTML = '';
        const list = host.ensureEffectNoises(effect);
        host._buildNoiseRack(wrap, {
          layer: owner,
          noiseDefs,
          noiseBase,
          noiseTemplates,
          noises: list,
          assignNoiseStack: (next) => { effect.params.noises = next; },
          getNoiseDefault,
          resetNoise,
          createNoise,
          label: opts.label || 'Noise stack', // algorithm racks: one name everywhere; Noise displace passes "Noise field"
          addLabel: opts.addLabel,
          relevanceAlgo: opts.relevanceAlgo || 'noiseDisplace',
          relevanceParams: () => ({}),
          containerClass: 'noise-list fx-noise-list',
          compact,
        });
      }
      build();
      return {
        el: wrap,
        rebuild: build,
        unmount() {
          destroyed = true;
          if (raf) { cancelAnimationFrame(raf); raf = 0; }
          wrap.remove();
        },
      };
    },

        randomizeLayerParams(layer) {
      if (!layer || !RandomizationUtils?.randomizeLayerParams) return;
      if (layer.type === 'pattern') {
        this.applyRandomizationBias(layer);
        const tileMethodDef = (this.controls?.pattern || []).find((d) => d.id === 'tileMethod');
        const options = (tileMethodDef?.options || []).filter((o) => o.value !== 'off');
        if (options.length) {
          layer.params.tileMethod = options[Math.floor(Math.random() * options.length)].value;
        }
        return;
      }
      RandomizationUtils.randomizeLayerParams({
        layer,
        controls: this.controls,
        commonControls: window.Vectura._UINoiseDefs.COMMON_CONTROLS,
        waveNoiseDefs: window.Vectura._UINoiseDefs.WAVE_NOISE_DEFS,
        ringsNoiseDefs: window.Vectura._UINoiseDefs.RINGS_NOISE_DEFS,
        topoNoiseDefs: window.Vectura._UINoiseDefs.TOPO_NOISE_DEFS,
        flowfieldNoiseDefs: window.Vectura._UINoiseDefs.FLOWFIELD_NOISE_DEFS,
        gridNoiseDefs: window.Vectura._UINoiseDefs.GRID_NOISE_DEFS,
        phyllaNoiseDefs: window.Vectura._UINoiseDefs.PHYLLA_NOISE_DEFS,
        petalisDriftNoiseDefs: window.Vectura._UINoiseDefs.PETALIS_DRIFT_NOISE_DEFS,
        ensureWavetableNoises: () => this.ensureWavetableNoises(layer),
        ensureSpiralNoises: () => this.ensureSpiralNoises(layer),
        ensureRingsNoises: () => this.ensureRingsNoises(layer),
        ensureTopoNoises: () => this.ensureTopoNoises(layer),
        ensureRasterPlaneNoises: () => this.ensureRasterPlaneNoises(layer),
        ensureFlowfieldNoises: () => this.ensureFlowfieldNoises(layer),
        ensureSvgDistortNoises: () => this.ensureSvgDistortNoises(layer),
        ensureGridNoises: () => this.ensureGridNoises(layer),
        ensurePhyllaNoises: () => this.ensurePhyllaNoises(layer),
        ensurePetalisDriftNoises: () => this.ensurePetalisDriftNoises(layer),
      });
      this.applyRandomizationBias(layer);
    },
    _buildNoiseRack(target, { layer, noiseDefs, noiseBase, noiseTemplates, noises, assignNoiseStack, getNoiseDefault, resetNoise, createNoise, label, containerClass, compact, addLabel, relevanceAlgo, relevanceParams }) {
      // NOTE: the attachValueEditor option was removed with the UI.AngleDial
      // migration — the dial's inline degree input replaced the last
      // chip/hidden-input editor in this rack.
      const hasNoiseConditional = noiseDefs.some((d) => typeof d.showIf === 'function');
      const maybeRebuildNoiseControls = () => { if (hasNoiseConditional) this.buildControls(); };

      // The stack frame is the shared Mirror stack (spec 11.5): a "NOISE STACK" label with a count badge, the
      // rows, and a dashed full-width "+ Add noise" that closes the stack. The classes the older tests and
      // the touch audits key on (noise-list, noise-list-header, noise-add) stay on it.
      const FX_SPRITE = () => { try { if (UI.MirrorPanel && UI.MirrorPanel.ensureSprite) UI.MirrorPanel.ensureSprite(); } catch (_) {} };
      FX_SPRITE();
      const list = document.createElement('section');
      list.className = `${containerClass || 'noise-list mb-4'} mp-stack vx-stack vx-root noise-stack`;
      const header = document.createElement('div');
      header.className = 'noise-list-header mp-stack-hdr vx-stack-hdr';
      header.innerHTML = `<div class="mp-stack-lbl vx-stack-lbl"><span class="noise-stack-label">${label}</span> <span class="mp-stack-count vx-stack-count">${noises.length}</span></div>`;
      list.appendChild(header);
      const rows = document.createElement('div');
      rows.className = 'mp-stack-list vx-stack-list';
      list.appendChild(rows);
      const addBtn = document.createElement('button');
      addBtn.type = 'button';
      addBtn.className = 'noise-add mp-stack-add vx-stack-add';
      addBtn.innerHTML = '<svg aria-hidden="true"><use href="#mp-ic-plus"/></svg> ' + (addLabel || 'Add noise');
      addBtn.onclick = () => {
        if (this.app.pushHistory) this.app.pushHistory();
        const nextNoise = createNoise(noises.length);
        noises.push(nextNoise);
        if (compact && compact.open) compact.open(nextNoise.id);
        assignNoiseStack(noises);
        this.storeLayerParams(layer);
        this.app.regen();
        this.buildControls();
        this.updateFormula();
      };
      rows.appendChild(addBtn);

      const noiseGripMarkup = `
        <button class="noise-grip" type="button" aria-label="Reorder noise">
          <span class="dot"></span><span class="dot"></span>
          <span class="dot"></span><span class="dot"></span>
          <span class="dot"></span><span class="dot"></span>
        </button>
      `;

      // One vocabulary for every rack (Source racks and the Noise displace rack), sentence case like the
      // Mirror panel: "Amplitude", "Zoom", "X shift". The def labels stay as they are (other panels and the
      // contract tests read them); this is presentation only.
      const RACK_LABELS = {
        'Noise Amplitude': 'Amplitude', 'Noise Zoom': 'Zoom', 'Noise Angle': 'Angle', 'Noise Seed': 'Seed',
        'Noise X-Shift': 'X shift', 'Noise Y-Shift': 'Y shift', 'Noise Offset X': 'X shift', 'Noise Offset Y': 'Y shift',
      };
      const rackLabel = (def, noise) => {
        const raw = (def && typeof def.labelFor === 'function' && def.labelFor(noise)) || getDisplayLabel(def);
        if (RACK_LABELS[raw]) return RACK_LABELS[raw];
        return String(raw || '').replace(/(\s)([A-Z])([a-z]+)\b/g, (m, sp, c, rest) => `${sp}${c.toLowerCase()}${rest}`);
      };
      const infoOf = (d) => { const h = infoBtnHtml('noise', d); return h ? ` ${h}` : ''; };

      // Range rows are the Mirror pairing (UI.PairedSlider markup: label + slider + value box, two to a row)
      // with a UI.Slider in each host (gradient fill, release halo, editable value box, dblclick reset). Related
      // values share a row (Amplitude/Zoom, Frequency/Octaves, Lacunarity/Gain, X/Y shift); a lone slider takes
      // the left half. A drag repaints live where the host supports it (the effect rack); in Source racks the
      // write + regen happen on release.
      const buildPairedRangeControl = (noise, defA, defB, idx) => {
        const control = document.createElement('div');
        control.className = `noise-control noise-control--pair vx-root${defB ? '' : ' noise-control--single'}`;
        const defs = [defA, defB].filter(Boolean);
        const field = (d) => ({
          param: d.key, label: rackLabel(d, noise), labelHtml: `<span class="control-label mb-0">${rackLabel(d, noise)}</span>${infoOf(d)}`,
          min: getDisplayConfig(d).min, max: getDisplayConfig(d).max, step: getDisplayConfig(d).step,
        });
        control.innerHTML = UI.PairedSlider.pairHtml({ left: field(defA), right: defB ? field(defB) : null });
        const instances = {};
        defs.forEach((d) => {
          const host = control.querySelector(`[data-vx-slider="${d.key}"]`);
          const { min, max, step } = getDisplayConfig(d);
          // `defaultValue` on a def is the engine's absent-key default (Point Waves keys are not in the templates).
          const dv = getNoiseDefault(idx, d.key) ?? d.defaultValue;
          const lbl = host.closest('.vx-field').querySelector('.vx-field-lbl');
          const live = typeof this.liveNoiseEdit === 'function';
          const inst = UI.Slider(host, {
            value: toDisplayValue(d, noise[d.key] ?? dv),
            min, max, step,
            ariaLabel: rackLabel(d, noise),
            labelEl: lbl || undefined,
            format: (x) => formatDisplayValue(d, fromDisplayValue(d, x)),
            parse: (t) => parseFloat(t),
            defaultValue: dv !== undefined ? toDisplayValue(d, dv) : undefined,
            onCommit: (nextDisplay) => {
              if (this.app.pushHistory) this.app.pushHistory();
              noise[d.key] = fromDisplayValue(d, nextDisplay);
              this.storeLayerParams(layer);
              this.app.regen();
              this.updateFormula();
              if (d.rebuildOnCommit) this.buildControls();
            },
            onChange: live ? (x) => this.liveNoiseEdit(noise, d.key, fromDisplayValue(d, x)) : undefined,
          });
          instances[d.key] = inst;
          const input = inst.el.querySelector('input[type=range]');
          const chip = inst.el.querySelector('.slider-val');
          if (input) {
            input.dataset.param = d.key;
            input.dataset.noiseKey = d.key;
            input.disabled = !noise.enabled;
            // Held arrow keys keep applying live (no history), then the native change event commits once.
            attachKeyboardRangeNudge(input, (nextDisplay) => {
              noise[d.key] = fromDisplayValue(d, nextDisplay);
              this.storeLayerParams(layer);
              this.app.regen();
              this.updateFormula();
            });
          }
          if (chip) {
            chip.disabled = !noise.enabled;
            chip.classList.toggle('opacity-60', !noise.enabled);
          }
        });
        control._pair = { instances };
        return control;
      };
      const buildRangeControl = (noise, def, idx) => buildPairedRangeControl(noise, def, null, idx);

      // Seed: the Jitter seed row (slider, value box, dice) so the noise Seed reads like the effect Seed.
      const buildSeedControl = (noise, def, idx) => {
        const control = document.createElement('div');
        control.className = 'noise-control noise-control--seed vx-root';
        const { min, max, step } = getDisplayConfig(def);
        const dv = getNoiseDefault(idx, def.key);
        control.innerHTML = `<div class="fx-seed-row" data-fx-seed><div class="mp-ctrl-grp vx-field"><div class="mp-ctrl-lbl vx-field-lbl"><span class="control-label mb-0">${rackLabel(def)}</span>${infoOf(def)}</div><div class="mp-sld-host vx-sld-host" data-seed-host></div></div>`
          + `<button type="button" class="mp-icon-btn vx-icon-btn fx-seed-dice" data-act="seed-random" title="Randomize seed" aria-label="Randomize seed">${DICE_SVG}</button></div>`;
        const host = control.querySelector('[data-seed-host]');
        const write = (v) => {
          if (this.app.pushHistory) this.app.pushHistory();
          noise[def.key] = v;
          this.storeLayerParams(layer);
          this.app.regen();
          this.updateFormula();
        };
        const inst = UI.Slider(host, {
          value: noise[def.key] ?? dv ?? 0, min, max, step,
          ariaLabel: rackLabel(def),
          labelEl: control.querySelector('.vx-field-lbl'),
          format: (x) => formatDisplayValue(def, x),
          parse: (t) => parseFloat(t),
          defaultValue: dv !== undefined ? dv : undefined,
          onCommit: (v) => write(fromDisplayValue(def, v)),
          onChange: typeof this.liveNoiseEdit === 'function' ? (x) => this.liveNoiseEdit(noise, def.key, fromDisplayValue(def, x)) : undefined,
        });
        const input = inst.el.querySelector('input[type=range]');
        const chip = inst.el.querySelector('.slider-val');
        const dice = control.querySelector('.fx-seed-dice');
        if (input) { input.dataset.param = def.key; input.dataset.noiseKey = def.key; input.disabled = !noise.enabled; }
        if (chip) { chip.disabled = !noise.enabled; chip.classList.toggle('opacity-60', !noise.enabled); }
        dice.disabled = !noise.enabled;
        dice.addEventListener('click', () => {
          const v = Math.floor(Math.random() * (max + 1));
          write(v);
          if (inst.setValue) inst.setValue(v, { silent: true });
        });
        return control;
      };

      // Point Waves source list (type 'pointWave'): one collapsible card per source with X / Y (manual layout
      // only), Wavelength / Phase and Amplitude. The rows are the same paired sliders as the rest of the rack.
      // `sourceView` is a Proxy over the noise layer: a key `s<N><field>` reads / writes `waveSources[N-1]`
      // (materialised from the defaults on first write), so each slider's commit goes through the unchanged
      // pushHistory -> write -> storeLayerParams -> regen path and the stored shape stays the plain
      // `waveSources` array the engine reads.
      const POINT_WAVE_SOURCE_KEY = /^s(\d+)(x|y|wavelength|phase|amplitude)$/;
      const pointWaveSourceView = (noise) => new Proxy(noise, {
        get(target, prop) {
          const m = typeof prop === 'string' ? POINT_WAVE_SOURCE_KEY.exec(prop) : null;
          if (!m) return target[prop];
          const i = Number(m[1]) - 1;
          const stored = Array.isArray(target.waveSources) ? target.waveSources[i] : null;
          if (stored && stored[m[2]] !== undefined) return stored[m[2]];
          const defaults = Vectura.NoiseRack && Vectura.NoiseRack.POINT_WAVE_DEFAULT_SOURCES;
          return defaults && defaults[i] ? defaults[i][m[2]] : undefined;
        },
        set(target, prop, value) {
          const m = typeof prop === 'string' ? POINT_WAVE_SOURCE_KEY.exec(prop) : null;
          if (!m) { target[prop] = value; return true; }
          const i = Number(m[1]) - 1;
          const defaults = (Vectura.NoiseRack && Vectura.NoiseRack.POINT_WAVE_DEFAULT_SOURCES) || [];
          if (!Array.isArray(target.waveSources)) target.waveSources = [];
          for (let j = 0; j <= i; j += 1) if (!target.waveSources[j]) target.waveSources[j] = { ...(defaults[j] || {}) };
          target.waveSources[i][m[2]] = value;
          return true;
        },
      });
      const buildPointWaveSources = (noise, def, idx) => {
        const control = document.createElement('div');
        control.className = 'noise-control noise-control--pw-sources vx-root';
        control.innerHTML = `<div class="mp-ctrl-lbl vx-field-lbl"><span class="control-label mb-0">${rackLabel(def)}</span>${infoOf(def)}</div>`;
        const view = pointWaveSourceView(noise);
        const count = Math.max(1, Math.min(12, Math.round(Number(noise.waveSourceCount ?? 3)) || 3));
        const manual = (noise.waveArrangement || 'manual') === 'manual';
        const sDef = (n, field, extra) => ({ key: `s${n}${field}`, type: 'range', ...extra });
        for (let n = 1; n <= count; n += 1) {
          const card = document.createElement('details');
          card.className = 'pw-source';
          card.dataset.pwSource = String(n);
          if (count <= 4 || n === 1) card.open = true;
          const sum = document.createElement('summary');
          sum.className = 'pw-source-title control-label';
          sum.textContent = `Source ${n}`;
          card.appendChild(sum);
          if (manual) {
            card.appendChild(buildPairedRangeControl(view,
              sDef(n, 'x', { label: 'X', min: -50, max: 150, step: 1, displayUnit: '%' }),
              sDef(n, 'y', { label: 'Y', min: -50, max: 150, step: 1, displayUnit: '%' }), idx));
          }
          card.appendChild(buildPairedRangeControl(view,
            sDef(n, 'wavelength', { label: 'Wavelength (mm)', min: 2, max: 400, step: 1 }),
            sDef(n, 'phase', { label: 'Phase', min: 0, max: 360, step: 1, displayUnit: '°' }), idx));
          card.appendChild(buildPairedRangeControl(view,
            sDef(n, 'amplitude', { label: 'Amplitude', min: 0, max: 4, step: 0.05 }), null, idx));
          control.appendChild(card);
        }
        return control;
      };

      // Lucide shelving-unit: the "change type" glyph shared with the effect cards (src/ui/icons.js).
      const CHANGE_TYPE_ICON = () => ((window.Vectura.Icons && window.Vectura.Icons.misc && window.Vectura.Icons.misc.shelvingUnit) ? window.Vectura.Icons.misc.shelvingUnit(16) : 'Change');
      const buildSelectControl = (noise, def, idx) => {
        const control = document.createElement('div');
        control.className = 'noise-control';
        const infoBtn = infoBtnHtml('noise', def);
        let value = noise[def.key];
        if ((value === undefined || value === null) && def.options && def.options.length) {
          value = def.options[0].value;
          noise[def.key] = value;
        }
        const optionsHtml = def.options
          .map(
            (opt) =>
              `<option value="${opt.value}" ${value === opt.value ? 'selected' : ''}>${opt.label}</option>`
          )
          .join('');
        const currentLabel = def.options.find((opt) => opt.value === value)?.label || value;
        // The Noise Type control is a picker (4A): a trigger showing the current type's thumbnail opens the
        // illustrated TypePicker grid. The native <select> stays in the DOM, visually hidden, as the single
        // write path: a pick sets it and fires its change event, so noise.type gets exactly the values (and
        // the image / tile side effects) the old dropdown produced.
        const isTypePicker = def.key === 'type' && !!(UI.TypePicker && UI.TypePicker.mount);
        if (isTypePicker) {
          const descs = (UI.ControlDefsData && UI.ControlDefsData.WAVE_NOISE_DESCRIPTIONS) || {};
          control.classList.add('noise-type-control');
          control.innerHTML = `
            <div class="flex justify-between mb-1">
              <div class="flex items-center gap-2">
                <label class="control-label mb-0">${rackLabel(def)}</label>
                ${infoBtn}
              </div>
            </div>
            <button type="button" class="fx-type-trigger" data-noise-type-trigger aria-haspopup="dialog" aria-expanded="false" aria-label="${rackLabel(def)}: ${currentLabel}. Change noise type" title="Change noise type">
              <span class="fx-type-thumb">${UI.NoiseTypeThumbs.thumbSvg(value)}</span>
              <span class="fx-type-meta"><span class="fx-type-name">${currentLabel}</span><span class="fx-type-desc">${descs[value] || ''}</span></span>
              <span class="fx-type-change" aria-hidden="true">${CHANGE_TYPE_ICON()}</span>
            </button>
            <select class="sr-only fx-type-select" tabindex="-1" aria-hidden="true" data-noise-type-select>
              ${optionsHtml}
            </select>
          `;
        } else {
          // The select carries its own value; no second readout beside the label (Mirror shows none).
          control.innerHTML = `
          <div class="flex items-center gap-2 mb-1">
            <label class="control-label mb-0">${rackLabel(def)}</label>
            ${infoBtn}
          </div>
          <select class="fx-noise-select w-full bg-vectura-bg border border-vectura-border p-2 text-xs focus:outline-none focus:border-vectura-accent" aria-label="${rackLabel(def)}">
            ${optionsHtml}
          </select>
        `;
        }
        const input = control.querySelector('select');
        const span = isTypePicker ? control.querySelector('.fx-type-name') : null;
        const trigger = isTypePicker ? control.querySelector('[data-noise-type-trigger]') : null;
        if (input) {
          input.disabled = !noise.enabled;
          if (trigger) trigger.disabled = !noise.enabled;
          input.onchange = (e) => {
            if (this.app.pushHistory) this.app.pushHistory();
            const next = e.target.value;
            const prev = noise[def.key];
            noise[def.key] = next;
            if (def.key === 'type') {
              const fallbackTileMode = getNoiseDefault(idx, 'tileMode') || 'off';
              if (next === 'image') {
                noise.tileMode = 'off';
                noise.tilePadding = 0;
                const baseAmplitude = noiseBase.amplitude;
                if (
                  prev !== 'image' &&
                  (!Number.isFinite(noise.amplitude) || Math.abs((noise.amplitude ?? 0) - baseAmplitude) < 1e-6)
                ) {
                  noise.amplitude = IMAGE_NOISE_DEFAULT_AMPLITUDE;
                }
              } else if (!noise.tileMode) {
                noise.tileMode = fallbackTileMode;
              }
            }
            if (def.key === 'tileMode' && next !== 'off' && prev === 'off' && noise.type === 'polygon') {
              noise.polygonRadius = 0.75;
              noise.amplitude = -1;
              noise.polygonTileScale = 1;
              noise.polygonTileShiftX = 0;
              noise.polygonTileShiftY = 0;
            }
            this.storeLayerParams(layer);
            if (span) span.innerText = def.options.find((opt) => opt.value === next)?.label || next;
            this.app.regen();
            this.updateFormula();
            if (def.key === 'type') this.buildControls();
            else maybeRebuildNoiseControls();
          };
          const resetSelect = () => {
            const defaultVal = getNoiseDefault(idx, def.key);
            const fallback = def.options?.[0]?.value;
            const next = defaultVal !== undefined ? defaultVal : fallback;
            if (next === undefined) return;
            if (this.app.pushHistory) this.app.pushHistory();
            const prev = noise[def.key];
            noise[def.key] = next;
            if (def.key === 'type') {
              const fallbackTileMode = getNoiseDefault(idx, 'tileMode') || 'off';
              if (next === 'image') {
                noise.tileMode = 'off';
                noise.tilePadding = 0;
                if (prev !== 'image') {
                  noise.amplitude = IMAGE_NOISE_DEFAULT_AMPLITUDE;
                }
              } else if (!noise.tileMode) {
                noise.tileMode = fallbackTileMode;
              }
            }
            this.storeLayerParams(layer);
            input.value = next;
            if (span) span.innerText = def.options.find((opt) => opt.value === next)?.label || next;
            this.app.regen();
            this.updateFormula();
            if (def.key === 'type') this.buildControls();
            else maybeRebuildNoiseControls();
          };
          // touch-alt: TUX-038 label long-press opens "Reset to default" (UI.attachResetHold)
          (trigger || input).addEventListener('dblclick', (e) => { e.preventDefault(); resetSelect(); });
          if (UI.attachResetHold) UI.attachResetHold(control.querySelector('.control-label'), { reset: resetSelect, label: getDisplayLabel(def) });
          if (trigger) {
            trigger.addEventListener('click', () => openNoiseTypePicker({ control, noise, def, input, trigger, idx }));
          }
        }
        return control;
      };

      // Two-step "Pick a type" screen inside the noise card (Mirror's pattern): the card's controls give
      // way to a grouped, searchable grid; picking writes through the hidden select, Cancel / Escape
      // return to the card and hand focus back to the trigger.
      const openNoiseTypePicker = ({ control, noise, def, input, trigger, idx }) => {
        const card = control.closest('.noise-card');
        if (!card || card.querySelector('.fx-noise-picker') || !noise.enabled) return;
        const host = document.createElement('div');
        host.className = 'fx-noise-picker vx-root vx-editor';
        card.appendChild(host);
        card.classList.add('is-picking');
        trigger.setAttribute('aria-expanded', 'true');
        UI.NoiseTypeThumbs.ensureSprite();
        const color = 'var(--fx-cat-noise, var(--ui-accent))';
        const groups = UI.ControlDefsData.noiseTypeGroups(def.options).map((g) => ({
          label: g.label,
          items: g.items.map((it) => ({ ...it, color, ink: 'var(--fx-cat-noise-ink, #141417)', thumbSvg: UI.NoiseTypeThumbs.thumbSvg(it.id) })),
        }));
        let picker = null;
        const close = (refocus) => {
          if (picker) picker.destroy();
          picker = null;
          host.remove();
          card.classList.remove('is-picking');
          trigger.setAttribute('aria-expanded', 'false');
          if (refocus && trigger.isConnected) { try { trigger.focus(); } catch (_) {} }
        };
        picker = UI.TypePicker.mount(host, {
          stepTag: `Noise ${String(idx + 1).padStart(2, '0')} — pick a type`,
          title: 'Change noise type',
          resetNote: 'Pick a new type for this noise layer. Your other settings are kept; Image also resets tiling and amplitude.',
          groups,
          current: noise.type,
          searchable: true,
          onPick: (id) => {
            if (id === noise.type) { close(true); return; }
            // The change handler pushes history, writes noise.type, regenerates and rebuilds the rack.
            close(false);
            input.value = id;
            input.dispatchEvent(new Event('change', { bubbles: true }));
          },
          onCancel: () => close(true),
        });
        host.style.setProperty('--vx-type-color', color);
        const coarse = !!(window.matchMedia && window.matchMedia('(pointer: coarse)').matches);
        picker.focusInitial(!coarse);
        if (host.scrollIntoView) { try { host.scrollIntoView({ block: 'start', behavior: 'auto' }); } catch (_) {} }
      };

      const buildAngleControl = (noise, def, idx) => {
        const control = document.createElement('div');
        control.className = 'noise-control';
        const infoBtn = infoBtnHtml('noise', def);
        const value = noise[def.key] ?? getNoiseDefault(idx, def.key);
        const { min, max, step } = getDisplayConfig(def);
        const displayVal = clamp(toDisplayValue(def, value), min, max);
        // UI.DialSlider (spec 11.5): Mirror's drag-to-rotate dial beside a slider with a value box, the label
        // to the dial's right like "Rotation offset". Same 0-up, clockwise-positive convention as the dial it
        // replaces. The effect rack repaints the canvas live under one undo step (liveNoiseEdit). Source
        // racks do the same through a fast preview regen (P3-8): history is pushed once at the first move of a
        // gesture, the value is written live, and release / arrows / typed value / double-click commit with a
        // full regen.
        const defaultVal = getNoiseDefault(idx, def.key);
        const slot = document.createElement('div');
        slot.className = 'fx-noise-dial vx-root';
        control.appendChild(slot);
        const toStored = (dv) => fromDisplayValue(def, clamp(roundToStep(dv, step), min, max));
        let livePushed = false;
        let liveRaf = 0;
        const hostLive = typeof this.liveNoiseEdit === 'function';
        const dial = UI.DialSlider.mount(slot, {
          param: def.key,
          label: rackLabel(def) || 'Angle',
          ariaLabel: rackLabel(def) || 'Angle',
          value: displayVal,
          min,
          max,
          step,
          defaultValue: (defaultVal === null || defaultVal === undefined)
            ? undefined
            : toDisplayValue(def, defaultVal),
          onChange: (dv) => {
            if (hostLive) { this.liveNoiseEdit(noise, def.key, toStored(dv)); return; }
            if (!livePushed) {
              if (this.app.pushHistory) this.app.pushHistory();
              livePushed = true;
            }
            noise[def.key] = toStored(dv);
            if (liveRaf) return;
            liveRaf = requestAnimationFrame(() => {
              liveRaf = 0;
              this.storeLayerParams(layer);
              this.app.regen({ preview: true });
            });
          },
          onCommit: (deg) => {
            if (liveRaf) { cancelAnimationFrame(liveRaf); liveRaf = 0; }
            if (!livePushed && this.app.pushHistory) this.app.pushHistory();
            livePushed = false;
            noise[def.key] = toStored(deg);
            this.storeLayerParams(layer);
            this.app.regen();
            this.updateFormula();
          },
        });
        // The dial row's own label carries the control label (with its info trigger), as in Mirror.
        const dialLbl = slot.querySelector('.vx-field-lbl');
        if (dialLbl) {
          dialLbl.classList.add('angle-label');
          dialLbl.innerHTML = `<span class="control-label mb-0">${rackLabel(def) || 'Angle'}</span>${infoBtn ? ` ${infoBtn}` : ''}`;
        }
        // Disabled state (noise card switched off): gate the dial, slider and value box, and take the
        // dial out of the pointer / tab order.
        if (!noise.enabled) {
          control.classList.add('angle-disabled', 'opacity-60');
          const face = slot.querySelector('.mp-dial');
          if (face) { face.style.pointerEvents = 'none'; face.tabIndex = -1; face.setAttribute('aria-disabled', 'true'); }
          slot.querySelectorAll('input, button').forEach((el) => { el.disabled = true; });
        } else {
          const face = slot.querySelector('.mp-dial');
          if (face) face.tabIndex = 0;
        }
        // touch-alt: TUX-038 via UI.attachResetHold - the label long-press resets the angle to its default, like the dial's dblclick.
        if (UI.attachResetHold && noise.enabled && defaultVal !== null && defaultVal !== undefined) {
          UI.attachResetHold(control.querySelector('.control-label'), {
            label: getDisplayLabel(def),
            reset: () => {
              const dv = toDisplayValue(def, defaultVal);
              dial.setValue(dv);
              if (this.app.pushHistory) this.app.pushHistory();
              noise[def.key] = defaultVal;
              this.storeLayerParams(layer);
              this.app.regen();
              this.updateFormula();
            },
          });
        }
        control._dial = dial;
        return control;
      };

      const buildCheckboxControl = (noise, def, idx) => {
        const control = document.createElement('div');
        control.className = 'noise-control';
        const infoBtn = infoBtnHtml('noise', def);
        const rawValue = noise[def.key];
        const checked =
          rawValue === undefined
            ? Boolean(getNoiseDefault(idx, def.key))
            : rawValue === true || rawValue === 'true' || rawValue === 1;
        noise[def.key] = checked;
        control.classList.add('noise-control--toggle');
        control.innerHTML = `
          <div class="flex items-center gap-2 mb-1">
            <label class="control-label mb-0">${rackLabel(def)}</label>
            ${infoBtn}
          </div>
        `;
        const applyValue = (next) => {
          if (this.app.pushHistory) this.app.pushHistory();
          noise[def.key] = next;
          this.storeLayerParams(layer);
          this.app.regen();
          this.updateFormula();
        };
        // UI.SwToggle brings keyboard (Space/Enter + focus ring) and
        // aria-checked state the hand-rolled markup lacked — same migration as
        // the algo-config checkbox defs. Disabled follows the noise card's
        // enabled flag, exactly like the legacy raw checkbox.
        const toggle = UI.SwToggle(control, {
          checked,
          disabled: !noise.enabled,
          ariaLabel: rackLabel(def) || def.key,
          onChange: applyValue,
        });
        // dblclick on the pill resets to the noise default — legacy parity.
        // (Disabled inputs dispatch no mouse events, so this stays inert when
        // the noise card is off, matching the old behavior.)
        const cbInput = toggle.el.querySelector('input[type="checkbox"]');
        if (cbInput) {
          // touch-ok: TUX-038 two-state toggle, a tap is the reset
          cbInput.addEventListener('dblclick', (e) => {
            e.preventDefault();
            if (cbInput.disabled) return;
            const next = Boolean(getNoiseDefault(idx, def.key));
            toggle.setChecked(next, { silent: true });
            applyValue(next);
          });
        }
        return control;
      };

      const buildNoiseImageBlock = (noise, idx) => {
        const wrap = document.createElement('div');
        wrap.className = 'noise-image-block mb-3';
        const hasImage = Boolean(noise.imagePreview);
        const truncateFilename = (value) => {
          if (!value) return 'No file selected';
          const parts = value.split('.');
          if (parts.length < 2) return value.length > 10 ? `${value.slice(0, 10)}…` : value;
          const ext = parts.pop();
          const base = parts.join('.');
          const shortBase = base.length > 10 ? `${base.slice(0, 10)}…` : base;
          return `${shortBase}.${ext}`;
        };
        const name = truncateFilename(noise.imageName || '');
        wrap.innerHTML = `
          <div class="noise-image-row">
            <div class="noise-image-left">
              <div class="noise-dropzone compact${hasImage ? ' hidden' : ''}">Drop image</div>
              <button type="button" class="noise-image-btn text-xs border border-vectura-border px-2 py-1 hover:bg-vectura-border text-vectura-accent transition-colors${hasImage ? ' hidden' : ''}">
                Select Image
              </button>
            </div>
            <div class="noise-image-right">
              <div class="noise-image-preview ${hasImage ? 'active' : 'hidden'}">
                <div class="noise-image-preview-content"></div>
                <button type="button" class="noise-image-clear text-[10px] text-vectura-muted hover:text-vectura-accent${hasImage ? '' : ' hidden'}">Clear</button>
              </div>
              <div class="text-[10px] text-vectura-muted mt-2 noise-image-name${hasImage ? '' : ' hidden'}"></div>
            </div>
          </div>
          <input type="file" accept="image/*" class="noise-image-input hidden">
        `;
        const dropzone = wrap.querySelector('.noise-dropzone');
        const selectBtn = wrap.querySelector('.noise-image-btn');
        const clearBtn = wrap.querySelector('.noise-image-clear');
        const nameEl = wrap.querySelector('.noise-image-name');
        if (nameEl) nameEl.textContent = name;
        const previewEl = wrap.querySelector('.noise-image-preview');

        const previewContent = wrap.querySelector('.noise-image-preview-content');
        if (previewContent) {
          if (hasImage) {
            const img = document.createElement('img');
            img.src = noise.imagePreview;
            img.alt = 'Noise preview';
            previewContent.appendChild(img);
          } else {
            const empty = document.createElement('div');
            empty.className = 'noise-image-empty text-[10px] text-vectura-muted';
            empty.textContent = 'Drop image';
            previewContent.appendChild(empty);
          }
        }
        const fileInput = wrap.querySelector('.noise-image-input');

        const applyFile = (file) => {
          if (!file) return;
          this.loadNoiseImageFile(file, layer, nameEl, 'imageId', 'imageName', noise, 'imagePreview');
        };

        if (dropzone) {
          dropzone.addEventListener('dragover', (e) => {
            if (!noise.enabled) return;
            e.preventDefault();
            dropzone.classList.add('active');
          });
          dropzone.addEventListener('dragleave', () => dropzone.classList.remove('active'));
          dropzone.addEventListener('drop', (e) => {
            if (!noise.enabled) return;
            e.preventDefault();
            dropzone.classList.remove('active');
            const file = e.dataTransfer?.files?.[0];
            applyFile(file);
          });
        }
        if (previewEl) {
          previewEl.addEventListener('dragover', (e) => {
            if (!noise.enabled) return;
            e.preventDefault();
            previewEl.classList.add('active');
          });
          previewEl.addEventListener('dragleave', () => previewEl.classList.remove('active'));
          previewEl.addEventListener('drop', (e) => {
            if (!noise.enabled) return;
            e.preventDefault();
            previewEl.classList.remove('active');
            const file = e.dataTransfer?.files?.[0];
            applyFile(file);
          });
        }
        if (selectBtn && fileInput) {
          selectBtn.disabled = !noise.enabled;
          selectBtn.onclick = () => {
            if (!noise.enabled) return;
            fileInput.click();
          };
          fileInput.onchange = () => {
            const file = fileInput.files?.[0];
            applyFile(file);
          };
        }
        if (clearBtn) {
          clearBtn.disabled = !noise.enabled;
          clearBtn.onclick = () => {
            if (this.app.pushHistory) this.app.pushHistory();
            noise.imageId = '';
            noise.imageName = '';
            noise.imagePreview = '';
            if (nameEl) nameEl.textContent = 'No file selected';
            if (previewEl) {
              previewEl.innerHTML = `<div class="noise-image-empty text-[10px] text-vectura-muted">No image</div>`;
            }
            this.storeLayerParams(layer);
            this.app.regen();
            this.buildControls();
            this.updateFormula();
          };
        }

        wrap.classList.toggle('hidden', noise.type !== 'image');
        return wrap;
      };

      const buildImageEffectsList = (noise) => {
        const wrap = document.createElement('div');
        wrap.className = 'image-effects vx-root';
        // Effects apply to the `image` displacement type AND the raster-plane
        // `imageSource` base layer (which reads through the same image pipeline).
        if (noise.type !== 'image' && noise.type !== 'imageSource') {
          wrap.classList.add('hidden');
          return wrap;
        }

        const baseEffect = noiseBase.imageEffects?.[0] || { mode: 'luma', enabled: true };
        this.normalizeImageEffects(noise, baseEffect);

        const effects = Array.isArray(noise.imageEffects) ? noise.imageEffects : [];
        const header = document.createElement('div');
        header.className = 'image-effects-header mp-stack-hdr vx-stack-hdr';
        header.innerHTML = `<div class="mp-stack-lbl vx-stack-lbl">Image effects <span class="mp-stack-count vx-stack-count">${effects.length}</span></div>`;
        const addBtn = document.createElement('button');
        addBtn.type = 'button';
        addBtn.className = 'image-effect-add mp-stack-add vx-stack-add';
        addBtn.innerHTML = '<svg aria-hidden="true"><use href="#mp-ic-plus"/></svg> Add effect';
        {
          addBtn.onclick = () => {
            if (this.app.pushHistory) this.app.pushHistory();
            const next = {
              ...clone(baseEffect),
              id: `effect-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
              enabled: true,
              mode: baseEffect.mode || 'luma',
            };
            effects.push(next);
            noise.imageEffects = effects;
            this.storeLayerParams(layer);
            this.app.regen();
            this.buildControls();
            this.updateFormula();
          };
        }
        wrap.appendChild(header);

        const effectGripMarkup = `
          <button class="noise-grip" type="button" aria-label="Reorder effect">
            <span class="dot"></span><span class="dot"></span>
            <span class="dot"></span><span class="dot"></span>
            <span class="dot"></span><span class="dot"></span>
          </button>
        `;

        // Same shared-slider treatment as buildRangeControl above, keyed on
        // the effect object with baseEffect providing the dblclick default.
        const buildEffectRangeControl = (effect, def) => {
          const control = document.createElement('div');
          control.className = 'noise-control';
          const infoBtn = def.infoKey ? `<button type="button" class="info-btn" data-info="${def.infoKey}">i</button>` : '';
          const value = effect[def.key] ?? baseEffect[def.key] ?? 0;
          if (effect[def.key] === undefined) effect[def.key] = value;
          const { min, max, step } = getDisplayConfig(def);
          control.innerHTML = `
            <div class="flex items-center gap-2 mb-1">
              <label class="control-label mb-0">${rackLabel(def)}</label>
              ${infoBtn}
            </div>
          `;
          const defaultVal = baseEffect[def.key];
          const inst = UI.Slider(control, {
            value: toDisplayValue(def, value),
            min, max, step,
            ariaLabel: getDisplayLabel(def),
            format: (dv) => formatDisplayValue(def, fromDisplayValue(def, dv)),
            parse: (t) => parseFloat(t),
            defaultValue: defaultVal !== undefined ? toDisplayValue(def, defaultVal) : undefined,
            onCommit: (nextDisplay) => {
              if (this.app.pushHistory) this.app.pushHistory();
              effect[def.key] = fromDisplayValue(def, nextDisplay);
              this.storeLayerParams(layer);
              this.app.regen();
              this.updateFormula();
            },
          });
          const input = inst.el.querySelector('input[type=range]');
          const chip = inst.el.querySelector('.slider-val');
          const isDisabled = !noise.enabled || !effect.enabled;
          if (input) {
            input.dataset.effectKey = def.key;
            input.disabled = isDisabled;
            attachKeyboardRangeNudge(input, (nextDisplay) => {
              effect[def.key] = fromDisplayValue(def, nextDisplay);
              this.storeLayerParams(layer);
              this.app.regen();
              this.updateFormula();
            });
          }
          if (chip) {
            chip.disabled = isDisabled;
            chip.classList.toggle('opacity-60', isDisabled);
          }
          return control;
        };

        const buildEffectSelectControl = (effect, def) => {
          const control = document.createElement('div');
          control.className = 'noise-control';
          const infoBtn = def.infoKey ? `<button type="button" class="info-btn" data-info="${def.infoKey}">i</button>` : '';
          let value = effect[def.key];
          if ((value === undefined || value === null) && def.options && def.options.length) {
            value = def.options[0].value;
            effect[def.key] = value;
          }
          const optionsHtml = def.options
            .map(
              (opt) =>
                `<option value="${opt.value}" ${value === opt.value ? 'selected' : ''}>${opt.label}</option>`
            )
            .join('');
          const currentLabel = def.options.find((opt) => opt.value === value)?.label || value;
          control.innerHTML = `
            <div class="flex items-center gap-2 mb-1">
              <label class="control-label mb-0">${rackLabel(def)}</label>
              ${infoBtn}
            </div>
            <select class="fx-noise-select w-full bg-vectura-bg border border-vectura-border p-2 text-xs focus:outline-none focus:border-vectura-accent">
              ${optionsHtml}
            </select>
          `;
          const input = control.querySelector('select');
          if (input) {
            input.disabled = !noise.enabled || !effect.enabled;
            input.onchange = (e) => {
              if (this.app.pushHistory) this.app.pushHistory();
              const next = e.target.value;
              effect[def.key] = next;
              this.storeLayerParams(layer);
              this.app.regen();
              this.buildControls();
              this.updateFormula();
            };
          }
          return control;
        };

        const bindEffectReorderGrip = (grip, card, effect) => {
          if (!grip) return;
          window.Vectura.UI.PointerReorder.bind(grip, {
            container: wrap,
            itemSelector: '.image-effect-card',
            dragEl: card,
            indicatorClass: 'image-effect-drop-indicator',
            onCommit: (newIndex, startIndex) => {
              const currentOrder = effects.map((item) => item.id);
              const nextOrder = currentOrder.filter((id) => id !== effect.id);
              nextOrder.splice(newIndex, 0, effect.id);
              const map = new Map(effects.map((item) => [item.id, item]));
              noise.imageEffects = nextOrder.map((id) => map.get(id)).filter(Boolean);
              this.storeLayerParams(layer);
              this.app.regen();
              this.buildControls();
              this.updateFormula();
            },
          });
        };

        effects.forEach((effect, idx) => {
          if (!effect.id) effect.id = `effect-${idx + 1}`;
          const card = document.createElement('div');
          card.className = `image-effect-card${effect.enabled ? '' : ' noise-disabled'}`;
          card.dataset.effectId = effect.id;
          const headerRow = document.createElement('div');
          headerRow.className = 'image-effect-header';
          headerRow.innerHTML = `
            <div class="flex items-center gap-2">
              ${effectGripMarkup}
              <span class="image-effect-title">Effect ${String(idx + 1).padStart(2, '0')}</span>
            </div>
            <div class="noise-actions">
              <button type="button" class="mp-icon-btn vx-icon-btn ${effect.enabled ? 'active' : ''}" data-act="toggle" title="${effect.enabled ? 'Hide' : 'Show'}" aria-label="${effect.enabled ? 'Disable effect' : 'Enable effect'}" aria-pressed="${effect.enabled ? 'true' : 'false'}"><svg><use href="#${effect.enabled ? 'mp-ic-eye' : 'mp-ic-eye-off'}"/></svg></button>
              <button type="button" class="noise-delete mp-icon-btn mp-icon-danger vx-icon-btn vx-icon-danger" aria-label="Delete effect" title="Delete"><svg><use href="#mp-ic-trash"/></svg></button>
            </div>
          `;
          const toggle = headerRow.querySelector('[data-act="toggle"]');
          const deleteBtn = headerRow.querySelector('.noise-delete');
          const grip = headerRow.querySelector('.noise-grip');
          bindEffectReorderGrip(grip, card, effect);
          if (toggle) {
            toggle.onclick = () => {
              if (this.app.pushHistory) this.app.pushHistory();
              effect.enabled = !effect.enabled;
              this.storeLayerParams(layer);
              this.app.regen();
              this.buildControls();
              this.updateFormula();
            };
          }
          if (deleteBtn) {
            deleteBtn.onclick = () => {
              if (effects.length <= 1) {
                this.openModal({
                  title: 'Keep one effect',
                  body: `<p class="modal-text">At least one image effect is required.</p>`,
                });
                return;
              }
              if (this.app.pushHistory) this.app.pushHistory();
              const index = effects.findIndex((item) => item.id === effect.id);
              if (index >= 0) effects.splice(index, 1);
              noise.imageEffects = effects;
              this.storeLayerParams(layer);
              this.app.regen();
              this.buildControls();
              this.updateFormula();
            };
          }
          card.appendChild(headerRow);

          const controls = document.createElement('div');
          controls.className = 'pendulum-controls';
          window.Vectura._UINoiseDefs.IMAGE_EFFECT_DEFS.forEach((def) => {
            if (def.showIf && !def.showIf(effect)) return;
            if (def.type === 'select') controls.appendChild(buildEffectSelectControl(effect, def));
            else controls.appendChild(buildEffectRangeControl(effect, def));
          });
          card.appendChild(controls);
          wrap.appendChild(card);
        });
        wrap.appendChild(addBtn);

        return wrap;
      };

      const bindNoiseReorderGrip = (grip, card, noise) => {
        if (!grip) return;
        window.Vectura.UI.PointerReorder.bind(grip, {
          onTap: () => toggleNoiseCard(card, noise),
          container: rows,
          itemSelector: '.noise-card',
          dragEl: card,
          indicatorClass: 'noise-drop-indicator',
          onCommit: (newIndex, startIndex) => {
            const currentOrder = noises.map((item) => item.id);
            const nextOrder = currentOrder.filter((id) => id !== noise.id);
            nextOrder.splice(newIndex, 0, noise.id);
            const map = new Map(noises.map((item) => [item.id, item]));
            assignNoiseStack(nextOrder.map((id) => map.get(id)).filter(Boolean));
            this.storeLayerParams(layer);
            this.app.regen();
            this.buildControls();
            this.updateFormula();
          },
        });
      };

      // Drag-bar click collapses / expands one noise (UI-only; nothing is written to the noise objects).
      // Source racks start expanded; a compact rack (Noise displace) starts with its one open layer. The state is
      // kept per noise id, so it survives rebuilds and travels with a noise through a reorder. In a compact rack
      // the bar toggles just the clicked noise and the other rows keep their state; clicking a row's thumbnail
      // still opens that one and closes the rest (and clears the bar overrides).
      const collapseMap = compact ? compact.gripState : sourceCollapseMap(layer);
      const noiseOpen = (noise) => {
        const v = collapseMap.get(noise.id);
        if (v !== undefined) return v;
        return !compact || compact.isOpen(noise.id, noises);
      };
      const applyCardOpen = (card, open) => {
        card.classList.toggle('is-collapsed', !open);
        const g = card.querySelector('.noise-grip');
        if (g) g.setAttribute('aria-expanded', open ? 'true' : 'false');
        const r = card.querySelector('.vx-row');
        if (r && compact) r.classList.toggle('is-selected', open);
        const h = card.querySelector('.noise-card-head');
        if (h) h.setAttribute('aria-expanded', open ? 'true' : 'false');
        card.classList.add('is-animating');
        clearTimeout(card._animT);
        card._animT = setTimeout(() => card.classList.remove('is-animating'), 260);
      };
      const toggleNoiseCard = (card, noise) => {
        const open = card.classList.contains('is-collapsed');
        collapseMap.set(noise.id, open);
        applyCardOpen(card, open);
        if (open && card.scrollIntoView) { try { card.scrollIntoView({ block: 'nearest', behavior: 'auto' }); } catch (_) {} }
      };

      const RESET_SVG = '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3.2 8a4.8 4.8 0 1 0 1.5-3.5"/><path d="M3 2.6v2.6h2.6"/></svg>';
      const DICE_SVG = '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round" aria-hidden="true"><rect x="2" y="2" width="12" height="12" rx="2.5"/><g fill="currentColor" stroke="none"><circle cx="5.5" cy="5.5" r="1"/><circle cx="10.5" cy="10.5" r="1"/><circle cx="8" cy="8" r="1"/></g></svg>';
      const NOISE_COLOR = 'var(--fx-cat-noise, var(--ui-accent))';

      // One stack row per noise layer: the shared StackRow markup (grip, thumbnail, name, one-line summary,
      // eye, trash), same as the Mirror axes and the effect rows. Noise layers have no lock (there is no saved
      // key for it), so that button is dropped. Legacy hooks (noise-header, noise-grip, noise-actions,
      // noise-delete, noise-card-summary, noise-title, noise-card-head) stay as extra classes.
      // Control relevance (src/config/noise-relevance.js `controlRelevant`): a control that cannot change the
      // output for this type / algorithm / position is hidden. Display only; the saved value is never touched.
      // The first enabled noise has no Blend (nothing to combine with), except where the algorithm combines
      // onto a base value (flowfield Base Flow). Every rebuild (reorder, enable, add, type change) re-runs this.
      const NR = () => (window.Vectura && window.Vectura.NoiseRelevance) || null;
      const relevantFor = (noise, idx) => {
        const nr = NR();
        if (!nr || !nr.controlRelevant) return () => true;
        const ctx = { algo: relevanceAlgo, params: relevanceParams ? relevanceParams() : (layer && layer.params), noises, index: idx };
        return (key) => nr.controlRelevant(key, noise, ctx);
      };
      const defVisible = (def, noise, idx) => (!def.showIf || def.showIf(noise)) && relevantFor(noise, idx)(def.key);
      const buildNoiseRow = (noise, idx, compactOpen, bodyId, open) => {
        const typeDef = noiseDefs.find((d) => d.key === 'type');
        const blendDef = noiseDefs.find((d) => d.key === 'blend');
        const optLabel = (d, v) => ((d && d.options && d.options.find((o) => o.value === v)) || {}).label || v || '';
        const fmtNum = (v) => (Number.isFinite(v) ? String(Math.round(v * 1000) / 1000) : '');
        const blendTxt = relevantFor(noise, idx)('blend') && noise.blend && noise.blend !== 'add' ? optLabel(blendDef, noise.blend) : '';
        const summary = [optLabel(typeDef, noise.type), blendTxt, fmtNum(noise.amplitude)].filter(Boolean).join(' · ');
        const name = noise.type === 'imageSource' ? 'Image' : ('Noise ' + String(idx + 1).padStart(2, '0'));
        const tpl = document.createElement('div');
        tpl.innerHTML = UI.StackRow.html({
          id: noise.id,
          name,
          summary,
          color: NOISE_COLOR,
          thumbSvg: UI.NoiseTypeThumbs.thumbSvg(noise.type),
          enabled: noise.enabled,
          selected: !!(compact && open),
          draggable: false,
          noun: 'noise',
          labels: { enable: `Enable noise ${idx + 1}`, disable: `Disable noise ${idx + 1}`, delete: 'Delete noise', reorder: 'Reorder noise', select: `Open noise ${idx + 1}` },
        });
        const row = tpl.firstElementChild;
        row.classList.remove('noise-card');
        row.classList.add('noise-header');
        const gripBtn = row.querySelector('.vx-row-grip');
        gripBtn.classList.add('noise-grip');
        gripBtn.setAttribute('aria-expanded', noiseOpen(noise) ? 'true' : 'false');
        gripBtn.setAttribute('aria-controls', bodyId);
        row.querySelector('.vx-row-actions').classList.add('noise-actions');
        row.querySelector('[data-act="delete"]').classList.add('noise-delete');
        const lock = row.querySelector('[data-act="lock"]');
        if (lock) lock.remove();
        row.querySelector('.vx-row-name-text').classList.add('noise-title');
        row.querySelector('.vx-row-summary').classList.add('noise-card-summary');
        const head = row.querySelector('.vx-row-thumb');
        if (compact) {
          head.classList.add('noise-card-head');
          head.removeAttribute('tabindex');
          head.setAttribute('aria-expanded', open ? 'true' : 'false');
          head.setAttribute('aria-controls', bodyId);
        }
        return row;
      };

      noises.forEach((noise, idx) => {
        if (!noise.id) noise.id = `noise-${idx + 1}`;
        const card = document.createElement('div');
        const open = noiseOpen(noise);
        card.className = `noise-card${noise.enabled ? '' : ' noise-disabled'}${compact ? ' is-compact' : ''}${open ? '' : ' is-collapsed'}`;
        card.dataset.noiseId = noise.id;
        const bodyId = `noise-body-${String(noise.id).replace(/[^a-z0-9_-]/gi, '_')}`;
        card.dataset.noiseBody = bodyId;
        const headerRow = buildNoiseRow(noise, idx, open, bodyId, open);
        const toggle = headerRow.querySelector('[data-act="toggle"]');
        const deleteBtn = headerRow.querySelector('.noise-delete');
        const grip = headerRow.querySelector('.noise-grip');
        bindNoiseReorderGrip(grip, card, noise);
        // Enter / Space on the focused bar toggle (the global Space = hand-tool key must not take it); a pointer
        // press is handled by onTap, so the synthesized click does nothing.
        const isKeyToggle = (e) => e.key === 'Enter' || e.key === ' ' || e.key === 'Spacebar';
        grip.addEventListener('keydown', (e) => {
          if (!isKeyToggle(e) || e.altKey || e.ctrlKey || e.metaKey) return;
          e.preventDefault(); e.stopPropagation();
          if (!e.repeat) toggleNoiseCard(card, noise);
        });
        grip.addEventListener('keyup', (e) => { if (isKeyToggle(e)) { e.preventDefault(); e.stopPropagation(); } });
        grip.addEventListener('click', (e) => { e.stopPropagation(); });
        headerRow.addEventListener('click', (e) => {
          if (e.target.closest('.noise-grip, .noise-reset, .noise-rand')) return;
          const act = e.target.closest('[data-act]');
          if (act && headerRow.contains(act)) {
            e.stopPropagation();
            if (act.dataset.act === 'toggle') {
              if (this.app.pushHistory) this.app.pushHistory();
              noise.enabled = !noise.enabled;
              this.storeLayerParams(layer);
              this.app.regen();
              this.buildControls();
              this.updateFormula();
            } else if (act.dataset.act === 'delete') {
              if (noises.length <= 1) {
                this.openModal({
                  title: 'Keep one noise',
                  body: `<p class="modal-text">At least one noise layer is required for this noise stack.</p>`,
                });
                return;
              }
              if (this.app.pushHistory) this.app.pushHistory();
              const index = noises.findIndex((item) => item.id === noise.id);
              if (index >= 0) noises.splice(index, 1);
              assignNoiseStack(noises);
              this.storeLayerParams(layer);
              this.app.regen();
              this.buildControls();
              this.updateFormula();
            }
            return;
          }
          if (!compact) return;
          // Compact racks (the Noise displace effect): the row opens its layer, one open at a time.
          const willOpen = card.classList.contains('is-collapsed');
          if (compact.set) compact.set(willOpen ? noise.id : null);
          collapseMap.clear();
          rows.querySelectorAll('.noise-card.is-compact').forEach((c) => {
            applyCardOpen(c, willOpen && c === card);
          });
          if (willOpen && card.scrollIntoView) { try { card.scrollIntoView({ block: 'nearest', behavior: 'auto' }); } catch (_) {} }
        });
        card.appendChild(headerRow);

        // Reset and Randomize sit in the row header, left of the eye and the trash (order: reset, random, eye, trash).
        const tools = document.createElement('div');
        tools.innerHTML = `
          <button type="button" class="noise-reset mp-icon-btn vx-icon-btn" title="Reset this noise layer to its defaults" aria-label="Reset noise layer">${RESET_SVG}</button>
          <button type="button" class="noise-rand mp-icon-btn vx-icon-btn" title="Surprise me — roll random values for this noise layer." aria-label="Randomize noise layer">${DICE_SVG}</button>
        `;
        const resetBtn = tools.querySelector('.noise-reset');
        const randBtn = tools.querySelector('.noise-rand');
        if (resetBtn) {
          resetBtn.disabled = !noise.enabled;
          resetBtn.onclick = () => {
            if (this.app.pushHistory) this.app.pushHistory();
            resetNoise(noise, idx);
            this.storeLayerParams(layer);
            this.app.regen();
            this.buildControls();
            this.updateFormula();
          };
        }
        if (randBtn) {
          randBtn.disabled = !noise.enabled;
          randBtn.onclick = () => {
            if (this.app.pushHistory) this.app.pushHistory();
            noiseDefs.forEach((nDef) => {
              if (!defVisible(nDef, noise, idx)) return;
              if (nDef.key === 'type' || nDef.key === 'blend') return;
              if (nDef.type === 'select') {
                const opts = nDef.options || [];
                const available = nDef.randomExclude ? opts.filter((opt) => !nDef.randomExclude.includes(opt.value)) : opts;
                if (!available.length) return;
                const pick = available[Math.floor(Math.random() * available.length)];
                noise[nDef.key] = pick.value;
                return;
              }
              if (nDef.type === 'checkbox') {
                noise[nDef.key] = Math.random() > 0.5;
                return;
              }
              if (nDef.type === 'angle') {
                const step = nDef.step ?? 1;
                const next = Math.random() * (nDef.max - nDef.min) + nDef.min;
                noise[nDef.key] = clamp(roundToStep(next, step), nDef.min, nDef.max);
                return;
              }
              if (nDef.type === 'range') {
                const step = nDef.step ?? 1;
                const lo = nDef.randomMin ?? nDef.min;
                const hi = nDef.randomMax ?? nDef.max;
                const next = Math.random() * (hi - lo) + lo;
                noise[nDef.key] = clamp(roundToStep(next, step), nDef.min, nDef.max);
              }
            });
            this.storeLayerParams(layer);
            this.app.regen();
            this.buildControls();
            this.updateFormula();
          };
        }
        if (noise.type !== 'imageSource') {
          const actions = headerRow.querySelector('.noise-actions');
          const eye = actions && actions.querySelector('[data-act="toggle"]');
          if (actions) [resetBtn, randBtn].filter(Boolean).forEach((btn) => actions.insertBefore(btn, eye || actions.firstChild));
        }

        const controls = document.createElement('div');
        controls.className = 'pendulum-controls';
        controls.id = card.dataset.noiseBody;
        // Lay the visible defs out in the Mirror grouping: related values share a two-column row
        // (Amplitude/Zoom, Frequency/Octaves, then Lacunarity/Gain right under, X/Y shift, image width/height,
        // cell scale/jitter), everything else keeps its def order. `after` hooks add the image blocks.
        const PAIR_GROUPS = [
          ['amplitude', 'zoom'], ['freq', 'octaves'], ['lacunarity', 'gain'], ['shiftX', 'shiftY'],
          ['imageWidth', 'imageHeight'], ['cellularScale', 'cellularJitter'],
        ];
        const layoutDefs = (defs, after = {}) => {
          const byKey = new Map(defs.map((d) => [d.key, d]));
          const placed = new Set();
          const isRange = (d) => !!d && d.type === 'range' && d.key !== 'seed';
          const emitPair = (ka, kb) => {
            const a = byKey.get(ka);
            const b = byKey.get(kb);
            if (!isRange(a) || !isRange(b) || placed.has(ka) || placed.has(kb)) return false;
            placed.add(ka); placed.add(kb);
            controls.appendChild(buildPairedRangeControl(noise, a, b, idx));
            return true;
          };
          defs.forEach((d) => {
            if (placed.has(d.key)) return;
            const group = isRange(d) ? PAIR_GROUPS.find((g) => g.includes(d.key)) : null;
            if (group && emitPair(group[0], group[1])) {
              if (group[0] === 'freq') emitPair('lacunarity', 'gain');
              return;
            }
            placed.add(d.key);
            if (d.type === 'angle') controls.appendChild(buildAngleControl(noise, d, idx));
            else if (d.type === 'pointWaveSources') controls.appendChild(buildPointWaveSources(noise, d, idx));
            else if (d.type === 'select') controls.appendChild(buildSelectControl(noise, d, idx));
            else if (d.type === 'checkbox') controls.appendChild(buildCheckboxControl(noise, d, idx));
            else if (d.key === 'seed') controls.appendChild(buildSeedControl(noise, d, idx));
            else controls.appendChild(buildRangeControl(noise, d, idx));
            if (after[d.key]) after[d.key]();
          });
        };
        if (noise.type === 'imageSource') {
          // The "Image" base layer: a type dropdown (so the user can convert it
          // to a procedural noise), the rich source picker (WHAT image), then the
          // full Image control set (HOW it reads). Blend Mode is the only image
          // control omitted — a base surface has no second operand to blend with.
          const typeDef = noiseDefs.find((d) => d.key === 'type');
          if (typeDef) controls.appendChild(buildSelectControl(noise, typeDef, idx));
          if (typeof this.mountImageSourceInNoiseStack === 'function') {
            this.mountImageSourceInNoiseStack(layer, controls);
          }
          layoutDefs([
            'amplitude', 'zoom', 'freq', 'angle', 'shiftX', 'shiftY',
            'imageWidth', 'imageHeight', 'noiseStyle', 'imageInvertColor',
            'imageInvertOpacity', 'microFreq', 'noiseThreshold',
          ].map((key) => noiseDefs.find((d) => d.key === key)).filter(Boolean));
          controls.appendChild(buildImageEffectsList(noise));
        } else {
          layoutDefs(noiseDefs.filter((d) => defVisible(d, noise, idx)), {
            type: () => controls.appendChild(buildNoiseImageBlock(noise, idx)),
            imageInvertOpacity: () => controls.appendChild(buildImageEffectsList(noise)),
          });
        }
        card.appendChild(controls);
        rows.insertBefore(card, addBtn);
      });

      target.appendChild(list);
    },
  };

  // Public surface — namespace anchor + DI bind + prototype installer.
  UI.NoiseRackPanel = {
    /**
     * Inject closure-captured legacy ui.js IIFE locals. After Phase 3
     * dissolution, the panel reads its data primarily from window.Vectura
     * directly (ALGO_DEFAULTS, RandomizationUtils, AlgorithmUtils.clamp);
     * the bind bag remains as a sentinel so future migrations can plumb
     * additional helpers without touching call sites.
     * @param {object} deps
     */
    bind(deps) {
      DEPS = deps || {};
    },
    /**
     * Install every noise-rack method on the supplied prototype
     * (UI.prototype). Replaces the old
     * `Object.assign(UI.prototype, _UINoiseRackMixin)` call in legacy ui.js.
     * @param {object} proto - UI.prototype
     */
    installOn(proto) {
      Object.assign(proto, NOISE_RACK_METHODS);
    },
    // Direct method exposure for tests + back-compat consumers that probed
    // the per-method API on the panel namespace.
    ...NOISE_RACK_METHODS,
  };
})();
