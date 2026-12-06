/**
 * Vectura UI orchestrator + bootstrap.
 *
 * This file owns the entire UI entry point: the IIFE helper-locals, the
 * `class UI` definition, every satellite `bind()` + `installOn(UI.prototype)`
 * call, the legacy-mixin `Object.assign` chain, and the orchestrator init
 * body that mounts modals and runs the global-sweep on construction.
 *
 * Load order
 * ----------
 * `index.html` loads this file AFTER every satellite registers itself on
 * `window.Vectura.UI.*` and AFTER `controls-registry.js`. Inside the IIFE:
 *
 *   1. Declare IIFE-local helpers (`getEl`, `escapeHtml`, etc.).
 *   2. Declare the SVG-export utility namespace on `window.Vectura._UIExportUtil`.
 *   3. Declare the `class UI` stub + install `_init` on UI.prototype.
 *   4. `Object.assign` legacy mixin tables onto UI.prototype.
 *   5. Run the full satellite bootstrap block — each panel/modal/shell
 *      module's `bind()` (closure-captures IIFE-local DI bag) +
 *      `installOn(UI.prototype)`.
 *   6. Forward `window.Vectura.UI` to the class with static-property
 *      preservation so panel-registered namespaces remain reachable.
 *
 * `main.js` waits for `load`, then constructs `new App()` → `new UI(app)`.
 * The constructor invokes `this._init(app)` → the orchestrator init body
 * mounts modals, runs the global-sweep, and renders the initial UI.
 *
 * Backwards-compatible exports:
 *   - `window.Vectura.UI` — the class (after static-property forward).
 *   - `window.Vectura.UI.Orchestrator` — alias for the same class. Kept so
 *     the compile-gate test (tests/unit/ui-orchestrator-compile.test.js)
 *     can probe the entry-point shape.
 *   - `window.Vectura.UI.Orchestrator.init` — the init function (callable
 *     as `init.call(this, app)` for fixtures that need to construct a
 *     UI-like instance without going through the class constructor).
 *   - `window.Vectura.UI.Orchestrator.installOn(proto)` — installs `_init`
 *     on an arbitrary prototype (mirrors the satellite pattern).
 */
(() => {
  const {
    ALGO_DEFAULTS,
    SETTINGS,
    DESCRIPTIONS,
    MACHINES,
    Algorithms,
    SeededRNG,
    SimpleNoise,
    Layer,
    PALETTES,
    MODIFIER_DEFAULTS,
    MODIFIER_DESCRIPTIONS,
    Modifiers = {},
    Masking = {},
    RandomizationUtils,
    GeometryUtils,
    OptimizationUtils,
    UnitUtils = {},
    UI_CONSTANTS = {},
  } = window.Vectura || {};

  const {
    petalis: PETALIS_PRESET_LIBRARY = [],
    terrain: TERRAIN_PRESET_LIBRARY = [],
    rings: RINGS_PRESET_LIBRARY = [],
    harmonograph: HARMONOGRAPH_PRESET_LIBRARY = [],
    pendula: PENDULA_PRESET_LIBRARY = [],
    PETALIS_LAYER_TYPES = new Set(['petalisDesigner']),
    isPetalisLayerType = (type) => PETALIS_LAYER_TYPES.has(type),
  } = (window.Vectura && window.Vectura.PresetLibraries) || {};

  const getEl = (id, options = {}) => {
    const { silent = false } = options;
    const el = document.getElementById(id);
    if (!el && !silent) console.warn(`[UI] Missing element #${id}`);
    return el;
  };

  const getAnchoredColorProxyInput = () => {
    const existing = document.getElementById('anchored-color-proxy-input');
    if (existing) return existing;
    const proxy = document.createElement('input');
    proxy.id = 'anchored-color-proxy-input';
    proxy.type = 'color';
    proxy.setAttribute('aria-hidden', 'true');
    proxy.tabIndex = -1;
    proxy.style.position = 'fixed';
    proxy.style.left = '-9999px';
    proxy.style.top = '-9999px';
    proxy.style.width = '24px';
    proxy.style.height = '24px';
    proxy.style.opacity = '0.01';
    proxy.style.pointerEvents = 'none';
    proxy.style.border = '0';
    proxy.style.padding = '0';
    proxy.style.background = 'transparent';
    proxy.style.zIndex = '2147483647';
    document.body.appendChild(proxy);
    return proxy;
  };

  const openColorPickerAnchoredTo = (colorInput, triggerEl, { title = 'Color', uiInstance = null } = {}) => {
    if (!colorInput || !triggerEl) return;

    // On touch devices, programmatic showPicker() on a hidden proxy input is unreliable
    // (iOS requires the element to be on-screen and the call inside a synchronous user
    // gesture, and older iOS has no showPicker() at all). Always show the color modal
    // instead — it provides a visible input[type=color] + hex field that works everywhere.
    const isTouchPrimary = 'ontouchstart' in window || navigator.maxTouchPoints > 1;
    if (isTouchPrimary && uiInstance) {
      uiInstance.openColorModal({
        title,
        value: colorInput.value || '#000000',
        onApply: (next) => {
          colorInput.value = next;
          colorInput.dispatchEvent(new Event('input', { bubbles: true }));
          colorInput.dispatchEvent(new Event('change', { bubbles: true }));
        },
      });
      return;
    }

    // Replace the proxy node entirely on every open. The native colour picker
    // (macOS NSColorPanel especially) is a persistent shared surface that does
    // not emit focus/blur to the page, so there is no reliable signal to tear a
    // prior session down. Recreating the node drops every stale listener with
    // the old node and forces the picker to re-bind, so each open is independent
    // and reliable, and sequential picks never cross-apply onto a prior target.
    const stale = document.getElementById('anchored-color-proxy-input');
    if (stale) stale.remove();

    const rect = triggerEl.getBoundingClientRect();
    const proxyInput = getAnchoredColorProxyInput();
    const sourceColor = colorInput.value || '#000000';
    proxyInput.value = sourceColor;

    const desiredLeft = Math.round(rect.left + rect.width / 2);
    const spaceAbove = rect.top;
    const spaceBelow = window.innerHeight - rect.bottom;
    const placeAbove = spaceAbove >= (UI_CONSTANTS.COLOR_PICKER_POPOVER_THRESHOLD_PX ?? 220) || spaceAbove >= spaceBelow;
    const top = placeAbove ? Math.round(rect.top - 2) : Math.round(rect.bottom + 2);
    const left = Math.max(12, Math.min(window.innerWidth - 12, desiredLeft));
    proxyInput.style.left = `${left}px`;
    proxyInput.style.top = `${top}px`;
    proxyInput.style.transform = `translate(-50%, ${placeAbove ? '-100%' : '0'})`;

    const syncToSource = (evtName) => {
      colorInput.value = proxyInput.value;
      colorInput.dispatchEvent(new Event(evtName, { bubbles: true }));
    };

    // Keep applying EVERY selection. The macOS system colour panel (and other
    // persistent native pickers) stays open across multiple picks and fires one
    // `input`/`change` per selection — so we just forward each one. There is no
    // teardown to schedule: the next open replaces this node (see above).
    proxyInput.addEventListener('input', () => syncToSource('input'));
    proxyInput.addEventListener('change', () => syncToSource('change'));

    // Call showPicker() synchronously — wrapping in rAF breaks the user-gesture
    // chain that mobile browsers require to open the native color picker.
    try {
      if (typeof proxyInput.showPicker === 'function') proxyInput.showPicker();
      else proxyInput.click();
    } catch (_err) {
      proxyInput.click();
    }
  };

  // IIFE-local alias for the canonical Vectura.UI.utils.escapeHtml. Kept as a
  // const binding so the existing call sites (`escapeHtml(...)`) and the DI
  // bags that pass `escapeHtml` through to panel modules continue to work
  // without per-callsite changes. See docs/audit-2026-05-20.md (Redundancy-1
  // PR1) and tests/unit/escape-html-single-source.test.js for the rationale.
  const escapeHtml = window.Vectura.UI.utils.escapeHtml;

  const escapeXmlAttr = (value) =>
    `${value ?? ''}`
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&apos;');

  const normalizeSvgId = (value, prefix = 'id') => {
    const fallback = `${prefix || 'id'}`;
    const base = `${value ?? ''}`.trim() || fallback;
    const sanitized = base.replace(/[^A-Za-z0-9_.-]/g, '_') || fallback;
    return /^[A-Za-z_]/.test(sanitized) ? sanitized : `${fallback}_${sanitized}`;
  };

  const { clamp, lerp } = window.Vectura.AlgorithmUtils;
  const roundToStep = (value, step) => (step ? Math.round(value / step) * step : value);
  const DISPLAY_PRECISION = 2;
  const normalizeDocumentUnits = UnitUtils.normalizeDocumentUnits || ((value) => (`${value || ''}`.trim().toLowerCase() === 'imperial' ? 'imperial' : 'metric'));
  const getDocumentUnitLabel = UnitUtils.getDocumentUnitLabel || ((units) => (normalizeDocumentUnits(units) === 'imperial' ? 'in' : 'mm'));
  const mmToDocumentUnits = UnitUtils.mmToDocumentUnits || ((value, units) => (normalizeDocumentUnits(units) === 'imperial' ? Number(value || 0) / 25.4 : Number(value || 0)));
  const documentUnitsToMm = UnitUtils.documentUnitsToMm || ((value, units) => (normalizeDocumentUnits(units) === 'imperial' ? Number(value || 0) * 25.4 : Number(value || 0)));
  const getDocumentUnitPrecision = UnitUtils.getDocumentUnitPrecision || ((units, fallback = null) => (Number.isFinite(fallback) ? fallback : (normalizeDocumentUnits(units) === 'imperial' ? 2 : 1)));
  const getDocumentUnitStep = UnitUtils.getDocumentUnitStep || ((units, fallback = null) => (Number.isFinite(fallback) ? fallback : (normalizeDocumentUnits(units) === 'imperial' ? 0.01 : 0.1)));
  const formatDocumentLength = UnitUtils.formatDocumentLength || ((valueMm, units, options = {}) => {
    const precision = getDocumentUnitPrecision(units, options.precision);
    const unit = getDocumentUnitLabel(units);
    const value = mmToDocumentUnits(valueMm, units);
    let text = Number.isFinite(value) ? value.toFixed(precision) : '0';
    if (options.trimTrailingZeros && text.includes('.')) {
      text = text.replace(/\.?0+$/, '');
    }
    if (options.includeUnit === false) return text;
    return `${text}${options.spaceBeforeUnit ? ' ' : ''}${unit}`;
  });
  const TRANSFORM_KEYS = ['seed', 'posX', 'posY', 'scaleX', 'scaleY', 'rotation'];
  const clone = window.Vectura.Utils.clone;
  const getThemeToken = (name, fallback = '') => {
    if (typeof document === 'undefined' || !document.documentElement) return fallback;
    const value = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
    return value || fallback;
  };
  const normalizeHexColor = (value) => {
    if (typeof value !== 'string') return null;
    let next = value.trim();
    if (!next) return null;
    if (!next.startsWith('#')) next = `#${next}`;
    if (/^#[0-9a-fA-F]{3}$/.test(next)) {
      next = `#${next[1]}${next[1]}${next[2]}${next[2]}${next[3]}${next[3]}`;
    }
    return /^#[0-9a-fA-F]{6}$/.test(next) ? next.toLowerCase() : null;
  };
  const getContrastTextColor = (background, options = {}) => {
    const { dark = '#000000', light = '#ffffff' } = options;
    const normalized = normalizeHexColor(background);
    if (!normalized) return dark;
    const r = parseInt(normalized.slice(1, 3), 16) / 255;
    const g = parseInt(normalized.slice(3, 5), 16) / 255;
    const b = parseInt(normalized.slice(5, 7), 16) / 255;
    const luminance = 0.2126 * r + 0.7152 * g + 0.0722 * b;
    return luminance > 0.62 ? dark : light;
  };
  const SEEDLESS_ALGOS = new Set(['lissajous', 'harmonograph', 'pendula', 'shape', 'group']);
  const usesSeed = (type) => !SEEDLESS_ALGOS.has(type);
  const mapRange = (value, inMin, inMax, outMin, outMax) => {
    if (inMax === inMin) return outMin;
    const t = (value - inMin) / (inMax - inMin);
    return outMin + (outMax - outMin) * t;
  };
  const simplifyPath = GeometryUtils?.simplifyPath || ((path) => path);
  const joinNearbyPaths = OptimizationUtils?.joinNearbyPaths || ((paths) => paths);
  const createModifierState = Modifiers.createModifierState || ((type) => ({ type, enabled: true, guidesVisible: true, guidesLocked: false, mirrors: [] }));
  const createMirrorLine = Modifiers.createMirrorLine || ((index) => ({ id: `mirror-${index + 1}`, enabled: true }));
  const createRadialMirror = Modifiers.createRadialMirror || ((index) => ({ id: `mirror-${index + 1}`, enabled: true, type: 'radial', count: 6, mode: 'dihedral', centerX: 0, centerY: 0, angle: 0 }));
  const createArcMirror = Modifiers.createArcMirror || ((index) => ({ id: `mirror-${index + 1}`, enabled: true, type: 'arc', centerX: 0, centerY: 0, radius: 80, arcStart: -180, arcEnd: 180, replacedSide: 'outer' }));
  const createWallpaperMirror = Modifiers.createWallpaperMirror || ((index) => ({ id: `mirror-${index + 1}`, enabled: true, type: 'wallpaper', group: 'p4m', tileWidth: 60, tileHeight: 60, tileAngle: 90, rotation: 0, centerX: 0, centerY: 0 }));
  const isModifierLayer = Modifiers.isModifierLayer || (() => false);
  const getLayerSilhouette = Masking.getLayerSilhouette || (() => []);

  const splitPathByShape = GeometryUtils?.splitPathByShape;

  const pointsEqual = (a, b, epsilon = 1e-6) => {
    if (!a || !b) return false;
    return Math.abs(a.x - b.x) <= epsilon && Math.abs(a.y - b.y) <= epsilon;
  };

  const clampPointToRect = (pt, rect) => ({
    x: clamp(pt.x, rect.x, rect.x + rect.w),
    y: clamp(pt.y, rect.y, rect.y + rect.h),
  });

  const clipSegmentToRect = (a, b, rect) => {
    const epsilon = 1e-9;
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    let t0 = 0;
    let t1 = 1;
    const p = [-dx, dx, -dy, dy];
    const q = [a.x - rect.x, rect.x + rect.w - a.x, a.y - rect.y, rect.y + rect.h - a.y];

    for (let i = 0; i < 4; i++) {
      if (Math.abs(p[i]) < epsilon) {
        if (q[i] < 0) return null;
        continue;
      }
      const r = q[i] / p[i];
      if (p[i] < 0) {
        if (r > t1) return null;
        if (r > t0) t0 = r;
      } else {
        if (r < t0) return null;
        if (r < t1) t1 = r;
      }
    }

    if (t0 > t1) return null;
    const start = clampPointToRect({ x: lerp(a.x, b.x, t0), y: lerp(a.y, b.y, t0) }, rect);
    const end = clampPointToRect({ x: lerp(a.x, b.x, t1), y: lerp(a.y, b.y, t1) }, rect);
    if (pointsEqual(start, end)) return null;
    return [start, end];
  };

  const expandCirclePath = (meta, segments = 80) => {
    const cx = meta.cx ?? meta.x ?? 0;
    const cy = meta.cy ?? meta.y ?? 0;
    const rx = meta.rx ?? meta.r ?? 0;
    const ry = meta.ry ?? meta.r ?? rx;
    const rotation = meta.rotation ?? 0;
    const cosR = Math.cos(rotation);
    const sinR = Math.sin(rotation);
    const pts = [];
    for (let i = 0; i <= segments; i++) {
      const t = (i / segments) * Math.PI * 2;
      const localX = Math.cos(t) * rx;
      const localY = Math.sin(t) * ry;
      pts.push({
        x: cx + localX * cosR - localY * sinR,
        y: cy + localX * sinR + localY * cosR,
      });
    }
    return pts;
  };

  const clipPathToRect = (path, rect) => {
    if (!Array.isArray(path) || path.length < 2) return [];
    if (!rect || !Number.isFinite(rect.w) || !Number.isFinite(rect.h) || rect.w <= 0 || rect.h <= 0) return [];
    const output = [];
    let current = null;
    for (let i = 0; i < path.length - 1; i++) {
      const clipped = clipSegmentToRect(path[i], path[i + 1], rect);
      if (!clipped) {
        if (current && current.length > 1) output.push(current);
        current = null;
        continue;
      }

      const [start, end] = clipped;
      if (!current || !pointsEqual(current[current.length - 1], start, 1e-4)) {
        if (current && current.length > 1) output.push(current);
        current = [start, end];
        continue;
      }
      if (!pointsEqual(current[current.length - 1], end, 1e-4)) current.push(end);
    }
    if (current && current.length > 1) output.push(current);
    return output;
  };

  const clonePathsWithMeta = (paths = []) =>
    (paths || []).map((path) => {
      if (!Array.isArray(path)) return path;
      const next = path.map((pt) => ({ x: pt.x, y: pt.y }));
      if (path.meta) next.meta = clone(path.meta);
      return next;
    });

  const polygonToSvgPathData = (polygon, precision = 3) => {
    if (!Array.isArray(polygon) || polygon.length < 3) return '';
    const fmt = (n) => Number(n).toFixed(precision);
    let d = `M ${fmt(polygon[0].x)} ${fmt(polygon[0].y)}`;
    for (let i = 1; i < polygon.length; i++) {
      d += ` L ${fmt(polygon[i].x)} ${fmt(polygon[i].y)}`;
    }
    if (!pointsEqual(polygon[0], polygon[polygon.length - 1], 1e-4)) d += ' Z';
    return d;
  };

  const rectToSvgPathData = (rect, precision = 3) => {
    if (!rect) return '';
    const fmt = (n) => Number(n).toFixed(precision);
    return `M ${fmt(rect.x)} ${fmt(rect.y)} H ${fmt(rect.x + rect.w)} V ${fmt(rect.y + rect.h)} H ${fmt(rect.x)} Z`;
  };

  const buildClipPathMarkup = (id, polygons, precision, options = {}) => {
    const { invert = false, profile = null } = options;
    const valid = (polygons || []).filter((polygon) => Array.isArray(polygon) && polygon.length >= 3);
    if (!valid.length) return '';
    let d = '';
    if (invert && profile) {
      d += rectToSvgPathData({ x: 0, y: 0, w: profile.width || 0, h: profile.height || 0 }, precision);
    }
    valid.forEach((polygon) => {
      d += polygonToSvgPathData(polygon, precision);
    });
    if (!d) return '';
    return `<clipPath id="${escapeXmlAttr(id)}"><path d="${d}" clip-rule="evenodd" /></clipPath>`;
  };

  const cloneExportPath = (path) => {
    if (!Array.isArray(path)) return path;
    const next = path.map((pt) => ({ x: pt.x, y: pt.y }));
    if (path.meta) next.meta = clone(path.meta);
    return next;
  };

  const isMaskLayerGeometryHidden = (layer) => Boolean(layer?.mask?.enabled && layer?.mask?.hideLayer);

  const getRawExportPaths = (layer, options = {}) => {
    if (!layer) return [];
    if (isMaskLayerGeometryHidden(layer)) return [];
    // A consumed child emits nothing — the owning group exports its composed
    // ink for it. `_sceneConsumed` mirrors `_morphConsumed`, matching
    // engine.getRenderablePaths; without it an object3d child that still held
    // stale `layer.paths` would export a second, unwanted copy of itself.
    if (layer._morphConsumed || layer._sceneConsumed) return [];
    // Stroke-division fragments are the final geometry stage (post-optimization,
    // post-mask) and take top precedence, matching engine.getRenderablePaths.
    // An empty-but-present array (all-gap cycle) exports as zero paths — never
    // fall through to the undivided geometry the canvas is not drawing.
    // `sourceOnly`: the source list itself, uncloned (the sliced SVG build clones it chunk by chunk)
    const copyOf = options.sourceOnly ? (list) => list : clonePathsWithMeta;
    if (Array.isArray(layer.dividedPaths)) return copyOf(layer.dividedPaths);
    const { useOptimized = false } = options;
    // COMPOSED GROUP INK (morph blend / 3D scene pass). A group has no
    // `layer.paths`, so reading the leaf chain below would export NOTHING —
    // that is how a document containing only a 3D scene exported a blank file.
    // Mirrors engine.getRenderablePaths, including the optimized preference:
    // the group is a real optimization target, so its sorted geometry is what
    // the plotter lays down.
    const groupInk = window.Vectura.LayerInk.groupInkPaths(layer);
    if (groupInk) {
      return copyOf(
        useOptimized && Array.isArray(layer.optimizedPaths) ? layer.optimizedPaths : groupInk
      );
    }
    const source =
      useOptimized && Array.isArray(layer.optimizedPaths)
        ? layer.optimizedPaths
        : Array.isArray(layer.effectivePaths) && layer.effectivePaths.length
        ? layer.effectivePaths
        : layer.paths || [];
    return copyOf(source);
  };

  const getVisibleExportPaths = (layer, options = {}) => {
    if (!layer) return [];
    if (isMaskLayerGeometryHidden(layer)) return [];
    if (layer._morphConsumed || layer._sceneConsumed) return [];
    const copyOf = options.sourceOnly ? (list) => list : clonePathsWithMeta;
    if (Array.isArray(layer.dividedPaths)) return copyOf(layer.dividedPaths);
    if (layer.displayMaskActive && Array.isArray(layer.displayPaths) && layer.displayPaths.length) return copyOf(layer.displayPaths);
    return getRawExportPaths(layer, options);
  };

  // Margin crop. A path that lies wholly inside the margin keeps its meta, so
  // bezier-by-construction geometry still exports as its own native cubics.
  // A path the margin actually cuts is clipped in CURVE space: the drawn curve
  // (native anchors, or the Curves-toggle quadratic) is flattened with the same
  // PathDraw the canvas uses, clipped, and each surviving piece is refitted to
  // native cubics. A piece must never inherit the parent's anchors /
  // forceCurves / circle fields: PathDraw.classify would then re-emit the WHOLE
  // original curve for every piece (duplicates, geometry outside the margin,
  // multi-MB SVGs).
  const CLIP_FLATTEN_TOL = 0.05; // mm, matches the plot-polyline tolerance
  const CLIP_REFIT_TOL = 0.03; // mm
  const CLIP_EDGE_EPS = 0.02; // mm a refitted curve may bulge past the margin
  const PIECE_STRIP_META = ['anchors', 'forceCurves', 'kind', 'cx', 'cy', 'x', 'y', 'r', 'rx', 'ry', 'rotation'];

  const pointsInsideRect = (pts, rect, eps = 0) =>
    pts.every((p) => p.x >= rect.x - eps && p.x <= rect.x + rect.w + eps && p.y >= rect.y - eps && p.y <= rect.y + rect.h + eps);

  const flattenDrawnCurve = (path, sharpEdges) => {
    const PD = window.Vectura.PathDraw;
    const drawOpts = { useCurves: true, sharpEdges: Boolean(sharpEdges) };
    const poly = PD.toPolyline(path, drawOpts, CLIP_FLATTEN_TOL);
    if (!Array.isArray(poly) || poly.length < 2) return null;
    const cmds = PD.commands(path, drawOpts);
    if (cmds.length && cmds[cmds.length - 1][0] === 'Z') {
      const a = poly[0];
      const b = poly[poly.length - 1];
      if (a.x !== b.x || a.y !== b.y) poly.push({ x: a.x, y: a.y });
    }
    return poly;
  };

  // Refit a clipped polyline piece to native cubics (the same fitter the effect
  // stack uses). Falls back to the plain polyline if the fit would bulge past
  // the margin, so a piece never leaves the crop rect.
  const refitClippedPieces = (pieces, rect) => {
    const fit = window.Vectura.Effects?.anchorPaths;
    if (typeof fit !== 'function' || !pieces.length) return pieces;
    const fitted = fit(pieces, CLIP_REFIT_TOL);
    return fitted.map((piece, i) => {
      if (!piece.meta || !Array.isArray(piece.meta.anchors)) return piece;
      const drawn = window.Vectura.PathDraw.toPolyline(piece, { useCurves: false }, CLIP_FLATTEN_TOL);
      if (Array.isArray(drawn) && drawn.length >= 2 && pointsInsideRect(drawn, rect, CLIP_EDGE_EPS)) return piece;
      const plain = pieces[i];
      return plain;
    });
  };

  const hardClipExportPaths = (paths, rect, options = {}) => {
    const { useCurves = false, sharpEdges = false } = options;
    if (!rect) return clonePathsWithMeta(paths);
    const PD = window.Vectura.PathDraw;
    const clipped = [];
    (paths || []).forEach((path) => {
      if (!Array.isArray(path) || path.length < 2) return;
      const meta = path.meta || null;
      const baseMeta = meta ? clone(meta) : {};
      const isCircle = meta?.kind === 'circle';
      const verbatim = !isCircle && PD.isVerbatim(path);
      const anchors = meta && Array.isArray(meta.anchors) ? meta.anchors : null;
      const nativeCurve = !isCircle && !verbatim && (meta?.forceCurves === true || useCurves)
        && anchors && anchors.length >= 2 && anchors.some((a) => a && (a.in || a.out));
      const quadCurve = !isCircle && !verbatim && !nativeCurve && useCurves && path.length >= 3;

      const raw = isCircle
        ? expandCirclePath(meta, UI_CONSTANTS.CIRCLE_EXPORT_STEPS ?? 72)
        : cloneExportPath(path);
      const curveGeometry = nativeCurve || quadCurve ? flattenDrawnCurve(path, sharpEdges) : null;

      // Wholly inside the margin and already exporting right: unchanged.
      if (!quadCurve && pointsInsideRect(curveGeometry || raw, rect)) {
        // A native curve inside the margin keeps its whole control polyline: its control points can poke past the
        // edge while the drawn curve does not, and clipping them would cut the polyline short of the anchors it keeps.
        const whole = curveGeometry ? [raw] : clipPathToRect(raw, rect);
        whole.filter((segment) => Array.isArray(segment) && segment.length >= 2).forEach((segment) => {
          segment.meta = { ...baseMeta, exportClipped: true, closed: false };
          clipped.push(segment);
        });
        return;
      }

      const geometry = curveGeometry || raw;
      const pieceMeta = { ...baseMeta };
      PIECE_STRIP_META.forEach((key) => { delete pieceMeta[key]; });
      pieceMeta.exportClipped = true;
      pieceMeta.closed = false;
      let pieces = clipPathToRect(geometry, rect).filter((seg) => Array.isArray(seg) && seg.length >= 2);
      pieces.forEach((seg) => { seg.meta = { ...pieceMeta }; });
      if ((nativeCurve || quadCurve) && !sharpEdges) pieces = refitClippedPieces(pieces, rect);
      pieces.forEach((seg) => clipped.push(seg));
    });
    return clipped;
  };

  const getMaskExportBounds = (engine, profile) => {
    if (engine?.getBounds) return engine.getBounds();
    const margin = Math.max(0, SETTINGS.margin || 0);
    return {
      width: profile.width,
      height: profile.height,
      m: margin,
      dW: Math.max(0, profile.width - margin * 2),
      dH: Math.max(0, profile.height - margin * 2),
      truncate: SETTINGS.truncate !== false,
    };
  };

  const svgAttrsToMarkup = (attrs = {}) =>
    Object.entries(attrs)
      .filter(([, value]) => value !== undefined && value !== null && value !== false && value !== '')
      .map(([key, value]) => ` ${key}="${escapeXmlAttr(value)}"`)
      .join('');

  const getPathStrokeDash = (path) => {
    const shared = window.Vectura?.Geometry3D?.getPathStrokeDash;
    if (typeof shared === 'function') return shared(path);
    const meta = path?.meta || {};
    if (Array.isArray(meta.strokeDash) && meta.strokeDash.length) {
      const dash = meta.strokeDash.map((n) => Number(n)).filter((n) => Number.isFinite(n) && n > 0);
      if (dash.length) return dash;
    }
    return meta.hiddenLine ? [3, 2] : null;
  };

  const stepPrecision = (step) => {
    const s = step?.toString?.() || '';
    if (!s.includes('.')) return 0;
    return s.split('.')[1].length;
  };

  // A control is a "document-length" control when its values are stored in
  // millimetres but should be displayed/edited in whatever unit the document
  // is currently configured for. Either `displayUnit: 'mm'` on the def or an
  // explicit "(mm)" suffix on the label opts in.
  const isDocumentLengthDef = (def) => def?.displayUnit === 'mm' || /\(mm\)/.test(def?.label || '');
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

  // Rewrite "(mm)" in a def's label when the document is in imperial mode so
  // every panel that interpolates `${def.label}` automatically shows "(in)".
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

  const formatValue = (value) => {
    if (typeof value === 'number') {
      const rounded = Math.round(value * Math.pow(10, DISPLAY_PRECISION)) / Math.pow(10, DISPLAY_PRECISION);
      return rounded.toString();
    }
    return value;
  };

  const PREVIEW = {
    width: 160,
    height: 90,
    margin: 8,
    maxPaths: 160,
    maxPoints: 2400,
    maxPointsPerPath: 240,
  };

  const COMMON_CONTROLS = [
    {
      id: 'smoothing',
      label: 'Smoothing',
      type: 'range',
      min: 0,
      max: 1,
      step: 0.05,
      infoKey: 'common.smoothing',
      // Applies during the drag (fast-preview regen) AND on release.
      livePreview: true,
    },
    {
      id: 'curves',
      label: 'Curves',
      type: 'checkbox',
      infoKey: 'common.curves',
    },
    {
      id: 'simplify',
      label: 'Simplify',
      type: 'range',
      min: 0,
      max: 1,
      step: 0.05,
      infoKey: 'common.simplify',
    },
  ];

  // Wave/noise option tables, algorithm NOISE_DEFS, and the Petalis registry
  // data tables/factories live in src/ui/panels/control-defs-data.js (loaded
  // ahead of this file via index.html). The identifiers are re-bound here as
  // IIFE-locals so the in-IIFE code paths and the AlgoConfigPanel.bind() DI
  // bag at the bottom of this file can consume the single source of truth
  // without re-declaring them.
  const _ControlDefsData = (window.Vectura && window.Vectura.UI && window.Vectura.UI.ControlDefsData) || {};
  const {
    WAVE_NOISE_OPTIONS,
    WAVE_NOISE_DESCRIPTIONS,
    IMAGE_NOISE_STYLE_OPTIONS,
    WAVE_PATTERN_TYPES,
    WAVE_CELL_TYPES,
    WAVE_STEP_TYPES,
    WAVE_WARP_TYPES,
    WAVE_SEEDED_TYPES,
    WAVE_NOISE_BLEND_OPTIONS,
    IMAGE_EFFECT_OPTIONS,
    IMAGE_EFFECT_DEFS,
    WAVE_TILE_OPTIONS,
    IMAGE_NOISE_DEFAULT_AMPLITUDE,
    WAVE_NOISE_DEFS,
    cloneNoiseDef,
    RINGS_NOISE_DEFS,
    TOPO_NOISE_DEFS,
    RASTER_PLANE_NOISE_DEFS,
    FLOWFIELD_NOISE_DEFS,
    GRID_NOISE_DEFS,
    PHYLLA_NOISE_DEFS,
    PETALIS_DRIFT_NOISE_DEFS,
    PETALIS_MODIFIER_TYPES,
    PETALIS_PETAL_MODIFIER_TYPES,
    PETALIS_SHADING_TYPES,
    PETALIS_LINE_TYPES,
    createPetalisModifier,
    createPetalModifier,
    createPetalisShading,
    PETAL_DESIGNER_TARGET_OPTIONS,
    PETAL_DESIGNER_PROFILE_DIRECTORY,
    PETAL_DESIGNER_PROFILE_IMPORT_ACCEPT,
    PETAL_DESIGNER_PROFILE_TYPE,
    PETAL_DESIGNER_PROFILE_VERSION,
    PETAL_DESIGNER_PROFILE_BUNDLE_KEY,
    PETAL_DESIGNER_WIDTH_MATCH_BASELINE,
    PETALIS_DESIGNER_DEFAULT_INNER_COUNT,
    PETALIS_DESIGNER_DEFAULT_OUTER_COUNT,
    PETALIS_DESIGNER_DEFAULT_COUNT,
    PETALIS_DESIGNER_VIEW_STYLE_OPTIONS,
    PETALIS_DESIGNER_RANDOMNESS_DEFS,
  } = _ControlDefsData;
  if (!WAVE_NOISE_OPTIONS) {
    console.warn('[UI] window.Vectura.UI.ControlDefsData missing — load src/ui/panels/control-defs-data.js before src/ui/ui.js');
  }

  // PETALIS_PRESET_OPTIONS / TERRAIN_PRESET_OPTIONS / PETAL_PROFILE_OPTIONS
  // are derived per-IIFE from the preset libraries; they live in
  // src/ui/controls-registry.js (the only consumer). Kept out of
  // ControlDefsData on purpose to avoid duplicating preset-library wiring.
  const PETALIS_PRESET_OPTIONS = [
    { value: 'custom', label: 'Custom' },
    ...(Array.isArray(PETALIS_PRESET_LIBRARY)
      ? PETALIS_PRESET_LIBRARY.map((preset) => ({ value: preset.id, label: preset.name }))
      : []),
  ];

  const TERRAIN_PRESET_OPTIONS = [
    { value: 'custom', label: 'Custom' },
    ...(Array.isArray(TERRAIN_PRESET_LIBRARY)
      ? TERRAIN_PRESET_LIBRARY.map((preset) => ({ value: preset.id, label: preset.name }))
      : []),
  ];

  const PETAL_PROFILE_OPTIONS = [
    { value: 'oval', label: 'Oval' },
    { value: 'teardrop', label: 'Teardrop' },
    { value: 'lanceolate', label: 'Lanceolate' },
    { value: 'heart', label: 'Heart' },
    { value: 'spoon', label: 'Spoon' },
    { value: 'rounded', label: 'Rounded' },
    { value: 'notched', label: 'Notched' },
    { value: 'spatulate', label: 'Spatulate' },
    { value: 'marquise', label: 'Marquise' },
    { value: 'dagger', label: 'Dagger' },
  ];

  // Merge COMMON_CONTROLS into the _UINoiseDefs namespace populated by
  // src/ui/panels/control-defs-data.js. The noise-rack-panel reads
  // window.Vectura._UINoiseDefs.COMMON_CONTROLS at runtime; keeping the
  // bridge here means COMMON_CONTROLS (still legacy-local) stays a single
  // source of truth without round-tripping through ControlDefsData.
  const Vectura = (window.Vectura = window.Vectura || {});
  window.Vectura._UINoiseDefs = Object.assign(window.Vectura._UINoiseDefs || {}, {
    COMMON_CONTROLS,
  });

  const CONTROL_DEFS = window.Vectura?.UI?.CONTROL_DEFS;
  if (!CONTROL_DEFS) {
    console.warn('[UI] window.Vectura.UI.CONTROL_DEFS missing — load src/ui/controls-registry.js before src/ui/ui.js');
  }

  const createBounds = (width, height, margin) => {
    const m = margin;
    return { width, height, m, dW: width - m * 2, dH: height - m * 2 };
  };

  const transformPoint = (pt, params, bounds) => {
    const cx = params.origin?.x ?? bounds.width / 2;
    const cy = params.origin?.y ?? bounds.height / 2;
    let x = pt.x - cx;
    let y = pt.y - cy;
    const scaleX = params.scaleX ?? 1;
    const scaleY = params.scaleY ?? 1;
    x *= scaleX;
    y *= scaleY;
    const rot = ((params.rotation ?? 0) * Math.PI) / 180;
    if (rot) {
      const cosR = Math.cos(rot);
      const sinR = Math.sin(rot);
      const rx = x * cosR - y * sinR;
      const ry = x * sinR + y * cosR;
      x = rx;
      y = ry;
    }
    x += cx + (params.posX ?? 0);
    y += cy + (params.posY ?? 0);
    return { x, y };
  };

  const transformMeta = (meta, params, bounds) => {
    if (!meta || meta.kind !== 'circle') return meta;
    const center = transformPoint({ x: meta.cx, y: meta.cy }, params, bounds);
    const scaleX = params.scaleX ?? 1;
    const scaleY = params.scaleY ?? 1;
    const baseR = Number.isFinite(meta.r) ? meta.r : Math.max(meta.rx ?? 0, meta.ry ?? 0);
    const rot = ((params.rotation ?? 0) * Math.PI) / 180;
    return {
      ...meta,
      cx: center.x,
      cy: center.y,
      rx: Math.abs(baseR * scaleX),
      ry: Math.abs(baseR * scaleY),
      rotation: (meta.rotation ?? 0) + rot,
    };
  };

  const transformPath = (path, params, bounds) => {
    if (!Array.isArray(path)) return path;
    const next = path.map((pt) => transformPoint(pt, params, bounds));
    if (path.meta) next.meta = transformMeta(path.meta, params, bounds);
    return next;
  };

  const limitPaths = (paths, maxPaths = PREVIEW.maxPaths) => {
    const limited = [];
    let total = 0;
    for (const path of paths) {
      if (limited.length >= maxPaths) break;
      let next = path;
      if (next.length > PREVIEW.maxPointsPerPath) {
        const step = Math.ceil(next.length / PREVIEW.maxPointsPerPath);
        next = next.filter((_, i) => i % step === 0);
        if (path.meta) next.meta = path.meta;
      }
      total += next.length;
      if (total > PREVIEW.maxPoints) break;
      limited.push(next);
    }
    return limited;
  };

  const clonePath = (path) => {
    if (!Array.isArray(path)) return path;
    const next = path.map((pt) => ({ ...pt }));
    if (path.meta) next.meta = JSON.parse(JSON.stringify(path.meta));
    return next;
  };

  const clonePaths = (paths) => (paths || []).map((path) => clonePath(path));

  // Which branch a path draws as (native cubic / verbatim polyline / draw-time
  // quadratic, incl. the `sharpEdges` per-point `_tileEdge` exception) is decided
  // once, in PathDraw — shared with Renderer.tracePath and the export preview so
  // the plotted SVG cannot disagree with the on-screen curve. Parametric circles
  // never reach here; shapeToSvg emits them as <circle>/<ellipse> first.
  const pathToSvg = (path, precision, useCurves, sharpEdges = false) => {
    if (!path || path.length < 2) return '';
    return window.Vectura.PathDraw.toSvgD(path, { useCurves, sharpEdges }, precision);
  };

  const shapeToSvg = (path, precision, useCurves, attrs = null, sharpEdges = false) => {
    const attrMarkup = svgAttrsToMarkup(attrs || {});
    if (path && path.meta && path.meta.kind === 'circle') {
      const fmt = (n) => Number(n).toFixed(precision);
      const cx = path.meta.cx;
      const cy = path.meta.cy;
      const rx = path.meta.rx ?? path.meta.r;
      const ry = path.meta.ry ?? path.meta.r;
      const rotation = path.meta.rotation ?? 0;
      if (!Number.isFinite(cx) || !Number.isFinite(cy) || !Number.isFinite(rx) || !Number.isFinite(ry)) return '';
      if (Math.abs(rx - ry) < 0.001) {
        return `<circle cx="${fmt(cx)}" cy="${fmt(cy)}" r="${fmt(rx)}"${attrMarkup} />`;
      }
      if (Math.abs(rotation) > 0.0001) {
        const deg = ((rotation * 180) / Math.PI).toFixed(3);
        return `<ellipse cx="${fmt(cx)}" cy="${fmt(cy)}" rx="${fmt(rx)}" ry="${fmt(ry)}" transform="rotate(${deg} ${fmt(
          cx
        )} ${fmt(cy)})"${attrMarkup} />`;
      }
      return `<ellipse cx="${fmt(cx)}" cy="${fmt(cy)}" rx="${fmt(rx)}" ry="${fmt(ry)}"${attrMarkup} />`;
    }
    const d = pathToSvg(path, precision, useCurves, sharpEdges);
    return d ? `<path d="${d}"${attrMarkup} />` : '';
  };

  // Expose SVG export utilities to ui-file-io.js (Vectura aliased above)
  Vectura._UIExportUtil = {
    escapeXmlAttr,
    shapeToSvg,
    buildClipPathMarkup,
    getLayerSilhouette,
    getMaskExportBounds,
    getRawExportPaths,
    getVisibleExportPaths,
    cloneExportPaths: clonePathsWithMeta,
    hardClipExportPaths,
    getPathStrokeDash,
  };

  const renderPreviewSvg = (type, params, options = {}) => {
    if (!Algorithms || !Algorithms[type] || !SeededRNG || !SimpleNoise) return '';
    const width = options.width ?? PREVIEW.width;
    const height = options.height ?? PREVIEW.height;
    const margin = options.margin ?? PREVIEW.margin;
    const bounds = createBounds(width, height, margin);
    const base = {
      ...(ALGO_DEFAULTS && ALGO_DEFAULTS[type] ? ALGO_DEFAULTS[type] : {}),
      ...params,
    };
    const seed = Number.isFinite(base.seed) ? base.seed : 1;
    base.seed = seed;
    base.posX = base.posX ?? 0;
    base.posY = base.posY ?? 0;
    base.scaleX = base.scaleX ?? 1;
    base.scaleY = base.scaleY ?? 1;
    base.rotation = base.rotation ?? 0;
    const rng = new SeededRNG(seed);
    const noise = new SimpleNoise(seed);
    const rawPaths = Algorithms[type].generate(base, rng, noise, bounds) || [];
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    rawPaths.forEach((path) => {
      if (!Array.isArray(path)) return;
      if (path.meta && path.meta.kind === 'circle') {
        const cx = path.meta.cx ?? path.meta.x;
        const cy = path.meta.cy ?? path.meta.y;
        const rx = path.meta.rx ?? path.meta.r;
        const ry = path.meta.ry ?? path.meta.r;
        if (Number.isFinite(cx) && Number.isFinite(cy) && Number.isFinite(rx) && Number.isFinite(ry)) {
          minX = Math.min(minX, cx - rx);
          maxX = Math.max(maxX, cx + rx);
          minY = Math.min(minY, cy - ry);
          maxY = Math.max(maxY, cy + ry);
        }
        return;
      }
      path.forEach((pt) => {
        minX = Math.min(minX, pt.x);
        minY = Math.min(minY, pt.y);
        maxX = Math.max(maxX, pt.x);
        maxY = Math.max(maxY, pt.y);
      });
    });
    if (!Number.isFinite(minX)) {
      minX = 0;
      minY = 0;
      maxX = width;
      maxY = height;
    }
    base.origin = { x: (minX + maxX) / 2, y: (minY + maxY) / 2 };
    // Mirror the engine's display pipeline exactly, or a preset thumbnail stops
    // matching the layer it is previewing. This used to run the Laplacian
    // smoothPath; the engine now fits real curves, so this has to as well.
    const smooth = clamp(base.smoothing ?? 0, 0, 1);
    const curveOpts = (base.curves === true || smooth > 0)
      ? { curves: base.curves === true, smoothing: smooth, simplify: clamp(base.simplify ?? 0, 0, 1) }
      : null;
    const applyCurveFit = GeometryUtils?.applyCurveFit || ((path) => path);
    const transformed = rawPaths.map((path) => {
      if (!Array.isArray(path)) return path;
      const next = transformPath(path, base, bounds);
      return curveOpts ? applyCurveFit(next, curveOpts) : next;
    });
    const limited = limitPaths(transformed, options.maxPaths ?? PREVIEW.maxPaths);
    const useCurves = Boolean(base.curves);
    const precision = 2;
    const strokeWidth = options.strokeWidth ?? 1.2;
    const pathsSvg = limited
      .map((path) => shapeToSvg(path, precision, useCurves))
      .filter(Boolean)
      .join('');
    const strokeColor = getThemeToken('--ui-accent', '#fafafa');
    return `
      <svg viewBox="0 0 ${width} ${height}" xmlns="http://www.w3.org/2000/svg" fill="none" stroke="${strokeColor}" stroke-width="${strokeWidth}" stroke-linecap="round" stroke-linejoin="round">
        ${pathsSvg}
      </svg>
    `;
  };

  const buildRangeValue = (def, t) => {
    const min = Number(def.min);
    const max = Number(def.max);
    const val = min + (max - min) * t;
    const stepped = roundToStep(val, def.step);
    return clamp(stepped, min, max);
  };

  const buildVariantsFromDef = (def) => {
    if (!def) return null;
    if (def.type === 'checkbox') {
      return [
        { label: 'OFF', overrides: { [def.id]: false } },
        { label: 'ON', overrides: { [def.id]: true } },
      ];
    }
    if (def.type === 'select') {
      const first = def.options[0];
      const second = def.options[1] || def.options[def.options.length - 1];
      return [
        { label: first.label.toUpperCase(), overrides: { [def.id]: first.value } },
        { label: second.label.toUpperCase(), overrides: { [def.id]: second.value } },
      ];
    }
    if (def.type === 'rangeDual') {
      const min = Number(def.min);
      const max = Number(def.max);
      const lowMin = roundToStep(min + (max - min) * 0.1, def.step);
      const lowMax = roundToStep(min + (max - min) * 0.35, def.step);
      const highMin = roundToStep(min + (max - min) * 0.6, def.step);
      const highMax = roundToStep(min + (max - min) * 0.9, def.step);
      return [
        { label: 'SMALL', overrides: { [def.minKey]: lowMin, [def.maxKey]: lowMax } },
        { label: 'LARGE', overrides: { [def.minKey]: highMin, [def.maxKey]: highMax } },
      ];
    }
    if (def.type === 'range') {
      const low = buildRangeValue(def, 0.2);
      const high = buildRangeValue(def, 0.8);
      return [
        { label: 'LOW', overrides: { [def.id]: low } },
        { label: 'HIGH', overrides: { [def.id]: high } },
      ];
    }
    return null;
  };

  const resolveLegacyPreviewConfig = (key, ui) => {
    const [group, param] = key.split('.');
    const activeLayer = ui?.app?.engine?.getActiveLayer?.();
    const activeType = activeLayer?.type || 'flowfield';
    const baseParams = {
      ...(ALGO_DEFAULTS && ALGO_DEFAULTS[activeType] ? ALGO_DEFAULTS[activeType] : {}),
      seed: 1234,
      posX: 0,
      posY: 0,
      scaleX: 1,
      scaleY: 1,
    };

    if (group === 'global') {
      if (param === 'algorithm') {
        const algoKeys = Object.keys(ALGO_DEFAULTS || {});
        const currentIndex = Math.max(0, algoKeys.indexOf(activeType));
        const altIndex = algoKeys.length > 1 ? (currentIndex + 1) % algoKeys.length : currentIndex;
        const altType = algoKeys[altIndex] || activeType;
        return {
          customVariants: [
            { label: 'CURRENT', type: activeType, params: baseParams },
            {
              label: 'ALT',
              type: altType,
              params: {
                ...(ALGO_DEFAULTS && ALGO_DEFAULTS[altType] ? ALGO_DEFAULTS[altType] : baseParams),
                seed: 1234,
                posX: 0,
                posY: 0,
                scaleX: 1,
                scaleY: 1,
              },
            },
          ],
        };
      }
      if (param === 'seed') {
        return {
          type: activeType,
          baseParams,
          variants: [
            { label: 'LOW', overrides: { seed: 1111 } },
            { label: 'HIGH', overrides: { seed: 9876 } },
          ],
        };
      }
      if (param === 'posX') {
        return {
          type: activeType,
          baseParams,
          def: { id: 'posX', type: 'range', min: -40, max: 40, step: 1 },
        };
      }
      if (param === 'posY') {
        return {
          type: activeType,
          baseParams,
          def: { id: 'posY', type: 'range', min: -30, max: 30, step: 1 },
        };
      }
      if (param === 'scaleX') {
        return {
          type: activeType,
          baseParams,
          def: { id: 'scaleX', type: 'range', min: 0.6, max: 1.4, step: 0.05 },
        };
      }
      if (param === 'scaleY') {
        return {
          type: activeType,
          baseParams,
          def: { id: 'scaleY', type: 'range', min: 0.6, max: 1.4, step: 0.05 },
        };
      }
      if (param === 'margin') {
        return {
          type: activeType,
          baseParams,
          variants: [
            { label: 'TIGHT', overrides: {}, bounds: { margin: 4 } },
            { label: 'WIDE', overrides: {}, bounds: { margin: 14 } },
          ],
        };
      }
      if (param === 'stroke') {
        return {
          type: activeType,
          baseParams,
          variants: [
            { label: 'THIN', overrides: {}, strokeWidth: 0.6 },
            { label: 'THICK', overrides: {}, strokeWidth: 1.8 },
          ],
        };
      }
      return null;
    }

    if (group === 'common') {
      const def = COMMON_CONTROLS.find((item) => item.id === param);
      if (!def) return null;
      return { type: activeType, baseParams, def };
    }

    if (group === 'wavetable') {
      const waveBase = {
        ...(ALGO_DEFAULTS && ALGO_DEFAULTS.wavetable ? ALGO_DEFAULTS.wavetable : baseParams),
        seed: 1234,
        posX: 0,
        posY: 0,
        scaleX: 1,
        scaleY: 1,
      };
      const def = (CONTROL_DEFS.wavetable || []).find((item) => item.id === param);
      if (def) {
        if (param === 'edgeFade') {
          return {
            type: 'wavetable',
            baseParams: { ...waveBase, edgeFadeThreshold: 50, edgeFadeMode: 'both' },
            def,
          };
        }
        if (param === 'edgeFadeThreshold') {
          return {
            type: 'wavetable',
            baseParams: { ...waveBase, edgeFade: 100, edgeFadeMode: 'both' },
            def,
          };
        }
        if (param === 'edgeFadeFeather') {
          return {
            type: 'wavetable',
            baseParams: { ...waveBase, edgeFade: 100, edgeFadeThreshold: 50, edgeFadeMode: 'both' },
            def,
          };
        }
        if (param === 'edgeFadeMode') {
          return {
            type: 'wavetable',
            baseParams: { ...waveBase, edgeFade: 100, edgeFadeThreshold: 40 },
            def,
          };
        }
        if (param === 'verticalFade') {
          return {
            type: 'wavetable',
            baseParams: { ...waveBase, verticalFadeThreshold: 50, verticalFadeMode: 'both' },
            def,
          };
        }
        if (param === 'verticalFadeThreshold') {
          return {
            type: 'wavetable',
            baseParams: { ...waveBase, verticalFade: 100, verticalFadeMode: 'both' },
            def,
          };
        }
        if (param === 'verticalFadeFeather') {
          return {
            type: 'wavetable',
            baseParams: { ...waveBase, verticalFade: 100, verticalFadeThreshold: 50, verticalFadeMode: 'both' },
            def,
          };
        }
        if (param === 'verticalFadeMode') {
          return {
            type: 'wavetable',
            baseParams: { ...waveBase, verticalFade: 100, verticalFadeThreshold: 40 },
            def,
          };
        }
      }
    }

    if (group === 'phylla') {
      const phyBase = {
        ...(ALGO_DEFAULTS && ALGO_DEFAULTS.phylla ? ALGO_DEFAULTS.phylla : baseParams),
        seed: 1234,
        posX: 0,
        posY: 0,
        scaleX: 1,
        scaleY: 1,
      };
      const def = (CONTROL_DEFS.phylla || []).find((item) => item.id === param);
      if (def && (param === 'sides' || param === 'sideJitter')) {
        return {
          type: 'phylla',
          baseParams: { ...phyBase, shapeType: 'polygon' },
          def,
        };
      }
    }

    if (group === 'shapePack') {
      const shapeBase = {
        ...(ALGO_DEFAULTS && ALGO_DEFAULTS.shapePack ? ALGO_DEFAULTS.shapePack : baseParams),
        seed: 1234,
        posX: 0,
        posY: 0,
        scaleX: 1,
        scaleY: 1,
      };
      const def = (CONTROL_DEFS.shapePack || []).find((item) => item.id === param);
      if (def) {
        if (param === 'segments' || param === 'rotationStep') {
          return {
            type: 'shapePack',
            baseParams: { ...shapeBase, shape: 'polygon' },
            def,
          };
        }
        if (param === 'perspectiveType') {
          return {
            type: 'shapePack',
            baseParams: { ...shapeBase, shape: 'polygon', perspective: 0.6 },
            def,
          };
        }
        if (param === 'perspective' || param === 'perspectiveX' || param === 'perspectiveY') {
          return {
            type: 'shapePack',
            baseParams: { ...shapeBase, shape: 'polygon', perspectiveType: 'radial', perspective: 0.6 },
            def,
          };
        }
      }
    }

    // Point Waves noise controls: preview two values on a Topo layer fed by a single pointWave noise layer.
    if (group === 'noise') {
      const topoBase = (ALGO_DEFAULTS && ALGO_DEFAULTS.topo) || {};
      const baseNoise = (Array.isArray(topoBase.noises) && topoBase.noises[0]) || {};
      const pw = (extra) => ({
        ...topoBase,
        seed: 1234,
        resolution: 70,
        levels: 12,
        noises: [{ ...baseNoise, type: 'pointWave', amplitude: 1, blend: 'add', waveSourceCount: 3, ...extra }],
      });
      const pair = (a, b, shared = {}) => ({
        customVariants: [
          { label: a.label, type: 'topo', params: pw({ ...shared, ...a.set }) },
          { label: b.label, type: 'topo', params: pw({ ...shared, ...b.set }) },
        ],
      });
      const ring = { waveArrangement: 'ring', waveSourceCount: 6 };
      switch (param) {
        case 'waveform': return pair({ label: 'SINE', set: { waveform: 'sine' } }, { label: 'SQUARE', set: { waveform: 'square' } });
        case 'waveAttenuation': return pair({ label: 'NONE', set: { waveAttenuation: 0 } }, { label: 'STRONG', set: { waveAttenuation: 80 } });
        case 'waveArrangement': return pair({ label: 'MANUAL', set: { waveArrangement: 'manual' } }, { label: 'RING', set: ring });
        case 'waveArrangeRadius': return pair({ label: 'SMALL', set: { waveArrangeRadius: 25 } }, { label: 'LARGE', set: { waveArrangeRadius: 90 } }, ring);
        case 'waveArrangeRotation': return pair({ label: '0°', set: { waveArrangeRotation: 0 } }, { label: '45°', set: { waveArrangeRotation: 45 } }, { waveArrangement: 'line', waveSourceCount: 4 });
        case 'waveJitter': return pair({ label: 'NONE', set: { waveJitter: 0 } }, { label: 'LOOSE', set: { waveJitter: 30 } }, ring);
        default: return null;
      }
    }

    const defs = CONTROL_DEFS[group];
    if (!defs) return null;
    const def = defs.find((item) => item.id === param);
    if (!def) return null;
    const algoParams = {
      ...(ALGO_DEFAULTS && ALGO_DEFAULTS[group] ? ALGO_DEFAULTS[group] : baseParams),
      seed: 1234,
      posX: 0,
      posY: 0,
      scaleX: 1,
      scaleY: 1,
    };
    return {
      type: group,
      baseParams: algoParams,
      def,
    };
  };

  // Copy-table lookup for the info system: the merged table lives on the
  // InfoModals satellite; PARAM_INFO is the source it merges from.
  const getParamInfo = (key) => (
    Vectura.PARAM_INFO?.[key] || Vectura.UI?.Modals?.InfoModals?.INFO?.[key] || null
  );

  // Fold a Noise Rack override object into noises[0] of a params bag.
  const applyNoiseOverrides = (params, noiseOverrides) => {
    if (!noiseOverrides || typeof noiseOverrides !== 'object') return params;
    const noises = Array.isArray(params.noises) && params.noises.length ? params.noises : [{}];
    return {
      ...params,
      noises: noises.map((n, i) => (i === 0 ? { ...n, ...noiseOverrides } : n)),
    };
  };

  const applyPreviewOverrides = (params, overrides) => {
    if (!overrides) return params;
    const { noiseOverrides, ...rest } = overrides;
    return applyNoiseOverrides({ ...params, ...rest }, noiseOverrides);
  };

  // Resolve how to render a key's illustration. A copy-table `preview` block
  // (src/config/param-info/*) overrides the legacy per-group heuristics:
  //   preview.type / base / noiseOverrides / variants (see param-info/common.js).
  const resolvePreviewConfig = (key, ui) => {
    const legacy = resolveLegacyPreviewConfig(key, ui);
    const info = getParamInfo(key);
    const pv = info && info.preview;
    if (!pv || typeof pv !== 'object') return legacy;
    const group = key.split('.')[0];
    const type = pv.type || legacy?.type || group;
    const typeDefaults = ALGO_DEFAULTS && ALGO_DEFAULTS[type] ? ALGO_DEFAULTS[type] : {};
    const sameType = legacy && legacy.type === type && legacy.baseParams;
    let baseParams = {
      ...(sameType ? legacy.baseParams : typeDefaults),
      seed: 1234,
      posX: 0,
      posY: 0,
      scaleX: 1,
      scaleY: 1,
      ...(pv.base || {}),
    };
    baseParams = applyNoiseOverrides(baseParams, pv.noiseOverrides);
    const config = { type, baseParams, def: legacy?.def };
    if (Array.isArray(pv.variants) && pv.variants.length >= 2) {
      config.variants = pv.variants.map((v) => ({ ...v, params: applyPreviewOverrides(baseParams, v.overrides) }));
    }
    return config;
  };

  // Render the variants of a key's illustration: [{ label, svg }] or null.
  const buildPreviewData = (key, ui, options = {}) => {
    const config = resolvePreviewConfig(key, ui);
    if (!config) return null;
    let variants = config.variants;
    if (!variants && config.def) variants = buildVariantsFromDef(config.def);
    if (config.customVariants) variants = config.customVariants;
    if (!variants || variants.length < 2) return null;
    const items = variants.map((variant) => {
      const type = variant.type || config.type;
      const params = variant.params || applyPreviewOverrides(config.baseParams, variant.overrides);
      const svg = renderPreviewSvg(type, params, {
        margin: variant.bounds?.margin,
        strokeWidth: variant.strokeWidth ?? options.strokeWidth,
        maxPaths: options.maxPaths,
      });
      return { label: variant.label, svg };
    });
    return items;
  };

  const buildPreviewPair = (key, ui) => {
    const items = buildPreviewData(key, ui);
    if (!items) return '';
    return `
      <div class="modal-illustrations">
        ${items.map((item) => `
        <div class="modal-illustration">
          <div class="modal-ill-label">${escapeHtml(item.label)}</div>
          ${item.svg}
        </div>
      `).join('')}
      </div>
    `;
  };

  // Compact before/after pair for the hover tooltip. Cached by key (+ theme
  // accent + active type, which the legacy heuristics read). Returns '' when the
  // entry is not illustrated or generation fails, so the tooltip stays text-only.
  const tooltipPairCache = new Map();
  const buildTooltipPair = (key, ui) => {
    const info = getParamInfo(key);
    if (!info || info.illustrate !== true) return '';
    const activeType = ui?.app?.engine?.getActiveLayer?.()?.type || '';
    const cacheKey = `${key}|${getThemeToken('--ui-accent', '')}|${activeType}`;
    if (tooltipPairCache.has(cacheKey)) return tooltipPairCache.get(cacheKey);
    let html = '';
    try {
      const items = buildPreviewData(key, ui, { strokeWidth: 1.7, maxPaths: 90 });
      if (items) {
        html = `<div class="info-tip-pair">${items.map((item) => `
          <figure class="info-tip-fig">
            ${item.svg}
            <figcaption>${escapeHtml(item.label)}</figcaption>
          </figure>`).join('')}</div>`;
      }
    } catch (err) {
      html = '';
    }
    tooltipPairCache.set(cacheKey, html);
    return html;
  };

  const isPrimitiveShapeLayer = (layer) => {
    if (!layer || layer.isGroup || layer.type !== 'shape') return false;
    const sources = layer.sourcePaths;
    if (!Array.isArray(sources) || sources.length !== 1) return false;
    const meta = sources[0]?.meta;
    if (!meta) return false;
    if (meta.kind === 'circle') return true;
    if (meta.kind === 'shape') {
      const t = meta.shape?.type;
      return t === 'rect' || t === 'oval' || t === 'polygon';
    }
    return false;
  };

  // ── Meridian Unit 1.10 (2026-05-20) ────────────────────────────────
  // `class UI` is the runtime UI controller. Its body is intentionally
  // a one-line constructor that delegates into `this._init(app)`, the
  // orchestrator init method installed onto UI.prototype just below.
  //
  // Where the original `class UI` methods live now (Units 1.1–1.9c):
  //   - Constructor body  → `init()` (this file, installed as `_init`
  //                          via `UI.prototype._init = orchestratorInit`).
  //   - bindGlobal body   → `bindGlobalSweep()` (this file, called from
  //                          `init`).
  //   - getOptimizationTargets / getOptimizationTargetIds /
  //     optimizeTargetsForCurrentScope → `src/ui/modals/export-svg.js`.
  //   - Layer panel methods (recenter/duplicate/move/etc.)
  //                       → `src/ui/panels/layers-panel.js`.
  //   - toggleSeedControls → `src/ui/panels/algo-config-panel.js`.
  //   - splitShapeLayer    → `src/ui/panels/algorithm-panel.js`.
  //   - startLightSourcePlacement → `src/ui/shell/toolbar.js`.
  //   - _showWelcomePanel  → `src/ui/shell/pane-left.js`.
  class UI {
    constructor(app) {
      this._init(app);
    }

    updateStats(s, physics) {
      const dist = document.getElementById('stat-dist');
      const time = document.getElementById('stat-time');
      const lines = document.getElementById('stat-lines');
      const lineCount = s.lines?.toString?.() || '0';
      if (dist) dist.innerText = s.distance;
      if (time) time.innerText = s.time;
      if (lines) lines.innerText = lineCount;
      // Mirror the same estimate into the draw-order readout row (distance |
      // lines | time) beneath the plot-progress slider.
      const doDist = document.getElementById('draw-order-stat-dist');
      const doLines = document.getElementById('draw-order-stat-lines');
      const doTime = document.getElementById('draw-order-stat-time');
      if (doDist) doDist.innerText = s.distance;
      if (doLines) doLines.innerText = `${lineCount} ${s.lines === 1 ? 'line' : 'lines'}`;
      if (doTime) doTime.innerText = `~${s.time}`;
      this.renderPlotPhysics(physics);
      this.scheduleAccelEstimate();
    }

    // Acceleration-aware plotter estimate (PlotEstimate through the Send to Plotter job pipeline), shown beside the
    // simple "Est. Time". Debounced so dragging a slider never waits on it. The simple numbers above stay as they are.
    scheduleAccelEstimate() {
      const out = document.getElementById('stat-time-plotter');
      if (!out) return;
      clearTimeout(this._accelEstimateTimer);
      this._accelEstimateTimer = setTimeout(() => {
        const STP = window.Vectura?.UI?.Modals?.SendToPlotter;
        const PE = window.Vectura?.PlotEstimate;
        const est = STP && PE && typeof STP.estimateDocument === 'function' ? STP.estimateDocument(this) : null;
        const el = document.getElementById('stat-time-plotter');
        if (!el) return;
        el.textContent = est ? PE.formatDuration(est.seconds) : '\u2013';
        el.title = est ? `Acceleration-aware estimate for ${est.profileName || 'the plotter'}. ${est.excludedNote || ''}` : 'Open Send to Plotter to set up a plotter estimate.';
      }, 600);
    }

    // Plot-physics readout (Phase 4A Inc-2, K-05, READ-ONLY): render the per-pen
    // lifts / pen-up travel / estimated time breakdown computed by
    // engine.computeStats({ physics: true }) into #plot-physics-readout, with a
    // document total and a sub-resolution (min-segment / min-gap) warning.
    renderPlotPhysics(physics) {
      const root = document.getElementById('plot-physics-readout');
      if (!root) return;
      const perPen = physics && Array.isArray(physics.perPen) ? physics.perPen : [];
      const totals = physics && physics.physics ? physics.physics : null;
      if (!perPen.length || !totals) {
        root.innerHTML = '';
        return;
      }

      const fmtLen = (mm) => {
        const v = Number(mm) || 0;
        if (v >= 1000) return `${(v / 1000).toFixed(2)}m`;
        if (v >= 10) return `${Math.round(v)}mm`;
        return `${v.toFixed(1)}mm`;
      };
      const fmtTime = (sec) => {
        const t = Math.max(0, Number(sec) || 0);
        const m = Math.floor(t / 60);
        const ss = Math.round(t % 60);
        if (!m) return `${ss}s`;
        return `${m}:${ss.toString().padStart(2, '0')}`;
      };
      const esc = (str) => escapeHtml(`${str == null ? '' : str}`);

      const rowHtml = (label, swatch, r) => `
        <div class="plot-physics-row">
          <span class="plot-physics-pen">${swatch}<span class="plot-physics-pen-name">${esc(label)}</span></span>
          <span class="plot-physics-cell" title="Pen-down strokes (lifts)">${r.lifts}<small>lifts</small></span>
          <span class="plot-physics-cell" title="Pen-up travel between strokes">${fmtLen(r.travel)}<small>travel</small></span>
          <span class="plot-physics-cell" title="Estimated plot time">${fmtTime(r.timeSec)}</span>
        </div>`;

      const rows = perPen.map((r) => {
        const swatch = `<span class="plot-physics-swatch" style="background:${esc(r.color || '#888')}"></span>`;
        return rowHtml(r.name || r.penId, swatch, r);
      }).join('');

      const totalRow = rowHtml('All pens', '<span class="plot-physics-swatch plot-physics-swatch-total"></span>', totals);

      const flagged = (totals.shortSegments || 0) + (totals.shortGaps || 0);
      const warn = flagged > 0
        ? `<div class="plot-physics-warn" title="Sub-resolution moves can make a plotter stutter or over-ink">
             <span class="plot-physics-warn-icon" aria-hidden="true">!</span>
             ${totals.shortSegments || 0} short segment${totals.shortSegments === 1 ? '' : 's'}, ${totals.shortGaps || 0} short gap${totals.shortGaps === 1 ? '' : 's'}
           </div>`
        : '';

      root.innerHTML = `
        <div class="plot-physics-head">Plot Physics</div>
        <div class="plot-physics-rows">${rows}</div>
        <div class="plot-physics-rows plot-physics-total">${totalRow}</div>
        ${warn}`;
    }

    resetPanes() {
      const leftPane = document.getElementById('left-pane');
      const rightPane = document.getElementById('right-pane');
      const bottomPane = document.getElementById('bottom-pane');
      // TUX-008: the pane-state controller resets per layout (drawers closed, docked panes open).
      const ps = window.Vectura?.UI?.Workspace?.paneState;
      if (ps && ps.layout()) ps.resetForLayout();
      else {
        if (leftPane) leftPane.classList.remove('pane-collapsed', 'pane-force-open');
        if (rightPane) rightPane.classList.remove('pane-collapsed', 'pane-force-open');
      }
      if (bottomPane) bottomPane.classList.remove('bottom-pane-collapsed');
    }
  }

  // ── Orchestrator init (Meridian Unit 1.9c → 1.10) ──────────────────
  //
  // The orchestrator init body — the entire pre-1.9c `class UI`
  // constructor, ported verbatim. Reads dependencies from
  // `window.Vectura.SETTINGS` + `window.Vectura.UI.CONTROL_DEFS` at call
  // time so it does not need a separate DI handshake. Bound as
  // `UI.prototype._init` so `new UI(app)` dispatches here.
  //
  // The `bindGlobalSweep` helper below is the residual `bindGlobal()`
  // body: every input handler that used to live inline has moved into a
  // per-satellite installer. What remains is a guarded delegation list —
  // each `this.bindFooListeners` is invoked only if its corresponding
  // satellite registered it via `installOn(UI.prototype)`. The guards
  // (`typeof ... === 'function'`) preserve compatibility with unit tests
  // that invoke this against a stub `this` (no full prototype, no DOM
  // hooks).
  function bindGlobalSweep() {
    this.layerLockedIds  = new Set();
    this.layerSearchQ    = '';
    this.layerFilterType = 'all';
    this.layerFilterOpen = false;
    this.layerAddOpen    = false;
    this._lvlDblId       = null;
    this._lvlDblTime     = null;
    if (typeof this._bindDocumentSetupHandlers === 'function') {
      this._bindDocumentSetupHandlers();
    }
    if (typeof this.bindDocumentSetupListeners === 'function') {
      this.bindDocumentSetupListeners();
    }
    if (typeof this._bindGridSettingsHandlers === 'function') {
      this._bindGridSettingsHandlers();
    }
    if (typeof this.bindLayerListListeners === 'function') {
      this.bindLayerListListeners();
    }
    if (typeof this.bindBgColorListeners === 'function') {
      this.bindBgColorListeners();
    }
    if (typeof this.bindAlgoConfigListeners === 'function') {
      this.bindAlgoConfigListeners();
    }
    if (typeof this.bindThemeToggle === 'function') {
      this.bindThemeToggle();
    }
    if (typeof this.bindHeaderChromeListeners === 'function') {
      this.bindHeaderChromeListeners();
    }
    if (typeof this.bindExportButton === 'function') {
      this.bindExportButton();
    }
    if (typeof this.bindSendToPlotterButton === 'function') {
      this.bindSendToPlotterButton();
    }
    /* w2-output */
    if (typeof this.bindDeviceOutputButton === 'function') {
      this.bindDeviceOutputButton();
    }
    /* end w2-output */
    /* w3-output-a */
    if (typeof this.bindPlotPrepButton === 'function') {
      this.bindPlotPrepButton();
    }
    /* end w3-output-a */
    /* w4-output-b */
    if (typeof this.bindAlignmentSheetButton === 'function') {
      this.bindAlignmentSheetButton();
    }
    /* end w4-output-b */
    if (typeof this.bindFileIoListeners === 'function') {
      this.bindFileIoListeners();
    }
  }

  function orchestratorInit(app) {
    const _SETTINGS = (window.Vectura && window.Vectura.SETTINGS) || {};
    const _CONTROL_DEFS = (window.Vectura && window.Vectura.UI && window.Vectura.UI.CONTROL_DEFS) || {};

    this.app = app;
    this.controls = _CONTROL_DEFS;
    this.openColorPickerAnchoredTo = openColorPickerAnchoredTo;
    this.modal = this.createModal();
    this._modalCleanup = null;
    this.openPenMenu = null;
    this.openPaletteMenu = null;
    this.inlinePetalDesigner = null;
    this.layerListOrder = [];
    this.lastLayerClickId = null;
    this.globalSectionCollapsed = false;
    this.armedPenId = null;
    this.activeTool = _SETTINGS.activeTool || 'select';
    this.scissorMode = _SETTINGS.scissorMode || 'line';
    this.penMode = _SETTINGS.penMode || 'draw';
    this.shapeMode = _SETTINGS.shapeMode || 'oval';
    this.spacePanActive = false;
    this.previousTool = this.activeTool;
    this.harmonographPlotterState = null;
    this.isApplyingAutoColorization = false;
    this.pendingAutoColorizationOptions = null;
    this.autoColorizationStatusEl = null;
    this.topMenuTriggers = [];
    this.openTopMenuTrigger = null;
    this.petalDesignerProfiles = [];
    this.petalDesignerProfilesLoaded = false;
    this.petalDesignerProfilesLoading = null;
    this.lastDrawableLayerType = null;
    this.exportModalState = null;

    this.initModuleDropdown();
    this.rememberDrawableLayerType(this.app.engine?.getActiveLayer?.());
    this._mountDocumentSetupPanel();
    this.initMachineDropdown();
    this._mountGridSettingsPanel();
    bindGlobalSweep.call(this);
    this.bindShortcuts();
    this.bindInfoButtons();
    try {
      window.Vectura?.UI?.Menus?.DragDropRouter?.attach?.(this);
    } catch (_) { /* missing module is non-fatal */ }
    try {
      window.Vectura?.UI?.Menus?.EngineProgressTap?.attach?.(this);
    } catch (_) { /* missing module is non-fatal */ }
    this.initLeftPanelSections();
    this.initAboutSection();
    this.initAlgorithmTransformSection();
    this.initTouchModifierBar();
    this.initTouchMouseBridge();
    this.installGestureZoomGuard();
    this.initTopMenuBar();
    document.addEventListener('click', () => {
      if (this.openPenMenu) {
        this.openPenMenu.classList.add('hidden');
        this.openPenMenu = null;
      }
      if (this.openPaletteMenu) {
        this.openPaletteMenu.classList.add('hidden');
        this.openPaletteMenu = null;
      }
      this.setTopMenuOpen(null, false);
    });
    // TUX-040b: pen and palette menus also close on a pointerdown outside (drags and scrolls make no click).
    // The pen pill and the palette toggle stay excluded: their own click toggles the menu.
    window.Vectura.UI.utils.onOutsidePointer(document, (t) => !!(t && t.closest && (
      t.closest('.pen-pill, #palette-toggle')
      || (this.openPenMenu && this.openPenMenu.contains(t))
      || (this.openPaletteMenu && this.openPaletteMenu.contains(t))
    )), () => {
      if (this.openPenMenu) { this.openPenMenu.classList.add('hidden'); this.openPenMenu = null; }
      if (this.openPaletteMenu) { this.openPaletteMenu.classList.add('hidden'); this.openPaletteMenu = null; }
    });
    this.initPaneToggles();
    this.initBottomPaneToggle();
    this.initBottomPaneResizer();
    this.initPaneResizers();
    this.initToolBar();
    this.initRightPaneTabs();
    this.initPensSection();
    // Paper selector: the Paper section above Pens in the Pen / Paper tab.
    if (typeof this.initPaperSection === 'function') this.initPaperSection();
    /* w2-ink-a */ if (typeof this.initInkSetSection === 'function') this.initInkSetSection(); /* end w2-ink-a */
    this.renderLayers();
    this.renderPens();
    this.initPaletteControls();
    this.initAutoColorizationPanel();
    this.buildControls();
    this.updateFormula();
    this.initSettingsValues();
    this.attachStaticInfoButtons();
  }

  // Install `_init` on the prototype BEFORE any satellite `installOn`
  // calls run (those happen later in the bootstrap block below). This
  // ordering is not strictly required — `new UI(app)` does not run until
  // `main.js`'s `load`-event handler fires — but installing here keeps
  // the prototype shape predictable for unit tests that probe it
  // immediately after the IIFE.
  UI.prototype._init = orchestratorInit;

  Object.assign(UI.prototype, window.Vectura._UITouchMixin || {});
  Object.assign(UI.prototype, window.Vectura._UIDocumentUnitsMixin || {});
  Object.assign(UI.prototype, window.Vectura._UIRandomizationMixin || {});
  Object.assign(UI.prototype, window.Vectura._UIPatternDesignerMixin || {});
  Object.assign(UI.prototype, window.Vectura._UIPetalDesignerMixin || {});
  // Phase 3 closure: noise-rack mixin dissolved into NoiseRackPanel.
  // The panel installs all noise-rack methods on UI.prototype below
  // (after bind()), replacing the old Object.assign(UI.prototype,
  // _UINoiseRackMixin) call. The mixin file (src/ui/ui-noise-rack.js)
  // was moved into panels/noise-rack-panel.js.
  Object.assign(UI.prototype, window.Vectura._UIFileIOMixin || {});
  // Meridian Unit 1.9b: register the file-I/O button installer that
  // ui-file-io.js exposes alongside the legacy mixin. Wires save/open/import
  // buttons previously inlined in bindGlobal().
  if (window.Vectura?.UI?.FileIO?.bind) {
    window.Vectura.UI.FileIO.bind({ getEl });
  }
  if (window.Vectura?.UI?.FileIO?.installOn) {
    window.Vectura.UI.FileIO.installOn(UI.prototype);
  }
  // Phase 3 closure: auto-colorize mixin dissolved into AutoColorizePanel.
  // The panel installs its 4 methods directly on UI.prototype below (after
  // bind()), replacing the old Object.assign(UI.prototype, _UIAutoColorizeMixin)
  // call. The mixin file (src/ui/ui-auto-colorize.js) was deleted.

  // Phase 2 step 2: hand legacy IIFE-locals to algo-config-panel.js so its
  // extracted buildControls() body sees the same closure-captured constants
  // it always has. Order matters: algo-config-panel.js loads BEFORE ui.js
  // (see index.html script tags), so window.Vectura.UI.AlgoConfigPanel is
  // already in place by the time this IIFE runs.
  if (window.Vectura?.UI?.AlgoConfigPanel?.bind) {
    window.Vectura.UI.AlgoConfigPanel.bind({
      // constants & data
      COMMON_CONTROLS,
      // OPTIMIZATION_STEPS now lives in modals/export-svg.js (Meridian Unit 1.3);
      // read it back through the public satellite namespace so algo-config-panel
      // keeps its DI shape unchanged.
      OPTIMIZATION_STEPS: window.Vectura?.UI?.Modals?.ExportSvg?.OPTIMIZATION_STEPS,
      IMAGE_NOISE_DEFAULT_AMPLITUDE,
      WAVE_NOISE_DEFS,
      RINGS_NOISE_DEFS,
      TOPO_NOISE_DEFS,
      RASTER_PLANE_NOISE_DEFS,
      FLOWFIELD_NOISE_DEFS,
      GRID_NOISE_DEFS,
      PHYLLA_NOISE_DEFS,
      PETALIS_DRIFT_NOISE_DEFS,
      PETALIS_MODIFIER_TYPES,
      PETALIS_PETAL_MODIFIER_TYPES,
      PETALIS_SHADING_TYPES,
      PETALIS_LINE_TYPES,
      PETALIS_PRESET_LIBRARY,
      TERRAIN_PRESET_LIBRARY,
      RINGS_PRESET_LIBRARY,
      HARMONOGRAPH_PRESET_LIBRARY,
      PENDULA_PRESET_LIBRARY,
      TRANSFORM_KEYS,
      // DOM / value helpers
      getEl,
      escapeHtml,
      roundToStep,
      clone,
      clamp,
      attachKeyboardRangeNudge,
      formatValue,
      formatDisplayValue,
      getDisplayConfig,
      toDisplayValue,
      fromDisplayValue,
      getDisplayLabel,
      getContrastTextColor,
      openColorPickerAnchoredTo,
      // unit helpers
      getDocumentUnitLabel,
      mmToDocumentUnits,
      documentUnitsToMm,
      // modifier / petalis factories & predicates
      isModifierLayer,
      isPetalisLayerType,
      createPetalisModifier,
      createPetalModifier,
      createPetalisShading,
    });
  }
  if (window.Vectura?.UI?.AlgoConfigPanel?.installOn) {
    window.Vectura.UI.AlgoConfigPanel.installOn(UI.prototype);
  }

  // Phase 2 step 3: hand legacy IIFE-locals to shell/theme-switcher.js so its
  // extracted refreshThemeUi() body sees the same `getEl` helper it always has.
  // Same load-order constraint as AlgoConfigPanel: theme-switcher.js loads
  // BEFORE ui.js (see index.html script tags).
  if (window.Vectura?.UI?.ThemeSwitcher?.bind) {
    window.Vectura.UI.ThemeSwitcher.bind({ getEl });
  }
  if (window.Vectura?.UI?.ThemeSwitcher?.installOn) {
    window.Vectura.UI.ThemeSwitcher.installOn(UI.prototype);
  }

  // Phase 2 step 3: hand legacy IIFE-locals to shell/menubar.js so its
  // extracted setTopMenuOpen/initTopMenuBar/triggerTopMenuAction bodies see the
  // same `getEl` helper. Same load-order constraint as ThemeSwitcher: menubar.js
  // loads BEFORE ui.js (see index.html script tags).
  if (window.Vectura?.UI?.MenuBar?.bind) {
    window.Vectura.UI.MenuBar.bind({ getEl });
  }
  if (window.Vectura?.UI?.MenuBar?.installOn) {
    window.Vectura.UI.MenuBar.installOn(UI.prototype);
  }

  // Phase 2 step 3: hand legacy IIFE-locals to shell/pane-left.js so its
  // extracted left-panel section methods see the same `getEl` helper.
  if (window.Vectura?.UI?.PaneLeft?.bind) {
    window.Vectura.UI.PaneLeft.bind({ getEl });
  }
  if (window.Vectura?.UI?.PaneLeft?.installOn) {
    window.Vectura.UI.PaneLeft.installOn(UI.prototype);
  }

  // Phase 2 step 3: hand legacy IIFE-locals to shell/pane-right.js so its
  // extracted right-pane tab/section methods see the same `getEl` helper.
  if (window.Vectura?.UI?.PaneRight?.bind) {
    window.Vectura.UI.PaneRight.bind({ getEl });
  }
  if (window.Vectura?.UI?.PaneRight?.installOn) {
    window.Vectura.UI.PaneRight.installOn(UI.prototype);
  }

  // Paper selector: panels/paper-panel.js (Paper section of the Pen / Paper tab).
  if (window.Vectura?.UI?.PaperPanel?.bind) {
    window.Vectura.UI.PaperPanel.bind({ getEl, getContrastTextColor, openColorPickerAnchoredTo });
  }
  if (window.Vectura?.UI?.PaperPanel?.installOn) {
    window.Vectura.UI.PaperPanel.installOn(UI.prototype);
  }

  /* w2-ink-a */
  if (window.Vectura?.UI?.InkSetPanel?.installOn) {
    window.Vectura.UI.InkSetPanel.installOn(UI.prototype);
  }
  /* end w2-ink-a */

  // Phase 2 step 3: hand legacy IIFE-locals to shell/workspace.js.
  if (window.Vectura?.UI?.Workspace?.bind) {
    window.Vectura.UI.Workspace.bind({ getEl });
  }
  if (window.Vectura?.UI?.Workspace?.installOn) {
    window.Vectura.UI.Workspace.installOn(UI.prototype);
  }

  // Phase 2 step 3: hand legacy IIFE-locals to shell/bottom-pane.js.
  if (window.Vectura?.UI?.BottomPane?.bind) {
    window.Vectura.UI.BottomPane.bind({ getEl });
  }
  if (window.Vectura?.UI?.BottomPane?.installOn) {
    window.Vectura.UI.BottomPane.installOn(UI.prototype);
  }

  // Phase 2 step 3: hand legacy IIFE-locals to shell/toolbar.js.
  if (window.Vectura?.UI?.Toolbar?.bind) {
    window.Vectura.UI.Toolbar.bind({ getEl, isPetalisLayerType });
  }
  if (window.Vectura?.UI?.Toolbar?.installOn) {
    window.Vectura.UI.Toolbar.installOn(UI.prototype);
  }

  // Phase 2 step 3: hand legacy IIFE-locals to shell/header.js.
  if (window.Vectura?.UI?.Header?.bind) {
    window.Vectura.UI.Header.bind({ getEl, ALGO_DEFAULTS, MACHINES, SETTINGS });
  }
  if (window.Vectura?.UI?.Header?.installOn) {
    window.Vectura.UI.Header.installOn(UI.prototype);
  }

  // Phase 2 step 4: hand legacy IIFE-locals to panels/formula-panel.js.
  if (window.Vectura?.UI?.FormulaPanel?.bind) {
    window.Vectura.UI.FormulaPanel.bind({ getEl, escapeHtml, usesSeed });
  }
  if (window.Vectura?.UI?.FormulaPanel?.installOn) {
    window.Vectura.UI.FormulaPanel.installOn(UI.prototype);
  }

  // Phase 3 closure: AutoColorizePanel — mixin dissolved. Bind the legacy
  // IIFE locals (SETTINGS, clamp, getEl) so the panel can read them, then
  // install the 4 methods directly on UI.prototype.
  if (window.Vectura?.UI?.AutoColorizePanel?.bind) {
    window.Vectura.UI.AutoColorizePanel.bind({
      SETTINGS,
      clamp,
      getEl,
    });
    if (window.Vectura.UI.AutoColorizePanel.installOn) {
      window.Vectura.UI.AutoColorizePanel.installOn(UI.prototype);
    }
  }

  // Phase 3 closure: NoiseRackPanel — mixin dissolved into the panel itself.
  // Bind sentinel deps then install all noise-rack methods on UI.prototype.
  if (window.Vectura?.UI?.NoiseRackPanel?.bind) {
    window.Vectura.UI.NoiseRackPanel.bind({});
    if (window.Vectura.UI.NoiseRackPanel.installOn) {
      window.Vectura.UI.NoiseRackPanel.installOn(UI.prototype);
    }
  }

  // Phase 2 step 4: hand legacy IIFE-locals to panels/transform-panel.js.
  if (window.Vectura?.UI?.TransformPanel?.bind) {
    window.Vectura.UI.TransformPanel.bind({ ALGO_DEFAULTS, TRANSFORM_KEYS, clone });
  }
  if (window.Vectura?.UI?.TransformPanel?.installOn) {
    window.Vectura.UI.TransformPanel.installOn(UI.prototype);
  }

  // Phase 2 step 4: hand legacy IIFE-locals to panels/layers-panel.js.
  // Meridian Unit 1.8: added `clone` for createManualLayerFromPath.
  // Meridian Unit 1.9b: added `getEl` for bindLayerListListeners (layer-list
  // buttons + layer-bar palette picker wiring).
  if (window.Vectura?.UI?.LayersPanel?.bind) {
    window.Vectura.UI.LayersPanel.bind({ SETTINGS, escapeHtml, Layer, clone, getEl });
  }
  if (window.Vectura?.UI?.LayersPanel?.installOn) {
    window.Vectura.UI.LayersPanel.installOn(UI.prototype);
  }

  // Layer Effects (W0 scaffold): guarded so stubs without installOn are no-ops.
  if (typeof window.Vectura?.UI?.EffectsCommands?.installOn === 'function') {
    window.Vectura.UI.EffectsCommands.installOn(UI.prototype);
  }
  if (typeof window.Vectura?.UI?.EffectsTab?.installOn === 'function') {
    window.Vectura.UI.EffectsTab.installOn(UI.prototype);
  }
  if (typeof window.Vectura?.UI?.LayersEffectRows?.installOn === 'function') {
    window.Vectura.UI.LayersEffectRows.installOn(UI.prototype);
  }
  if (typeof window.Vectura?.UI?.LayerClipboard?.installOn === 'function') {
    window.Vectura.UI.LayerClipboard.installOn(UI.prototype);
  }
  if (typeof window.Vectura?.UI?.EffectMenus?.installOn === 'function') {
    window.Vectura.UI.EffectMenus.installOn(UI.prototype);
  }

  // Phase 2 step 4: hand legacy IIFE-locals to panels/pens-panel.js.
  if (window.Vectura?.UI?.PensPanel?.bind) {
    window.Vectura.UI.PensPanel.bind({ getEl, escapeHtml, SETTINGS, PALETTES, getThemeToken });
  }
  if (window.Vectura?.UI?.PensPanel?.installOn) {
    window.Vectura.UI.PensPanel.installOn(UI.prototype);
  }

  // Phase 2 step 4: hand legacy IIFE-locals to panels/modifiers-panel.js.
  if (window.Vectura?.UI?.ModifiersPanel?.bind) {
    window.Vectura.UI.ModifiersPanel.bind({ getEl });
  }
  if (window.Vectura?.UI?.ModifiersPanel?.installOn) {
    window.Vectura.UI.ModifiersPanel.installOn(UI.prototype);
  }

  // Phase 2 step 4: hand legacy IIFE-locals to panels/algorithm-panel.js.
  // Meridian Unit 1.8: added `getThemeToken` for mountHarmonographPlotter.
  // `Layer` is required by splitShapeLayer (scissor multi-segment branch) —
  // without it the constructor lookup returns undefined and splitShapeLayer
  // silently returns [], causing the scissor to no-op on every multi-piece cut.
  if (window.Vectura?.UI?.AlgorithmPanel?.bind) {
    window.Vectura.UI.AlgorithmPanel.bind({ getEl, ALGO_DEFAULTS, MODIFIER_DEFAULTS, Algorithms, getThemeToken, Layer });
  }
  if (window.Vectura?.UI?.AlgorithmPanel?.installOn) {
    window.Vectura.UI.AlgorithmPanel.installOn(UI.prototype);
  }

  // Meridian Unit 1.8: register ui-fill-panel.js's pattern-fill installer.
  // The methods only touch this.* and window.Vectura.* — empty DI bag.
  if (window.Vectura?.FillPanel?.bind) {
    window.Vectura.FillPanel.bind({});
  }
  if (window.Vectura?.FillPanel?.installOn) {
    window.Vectura.FillPanel.installOn(UI.prototype);
  }

  // Phase 2 step 5a: hand legacy IIFE-locals to persistence.js.
  if (window.Vectura?.UI?.Persistence?.bind) {
    window.Vectura.UI.Persistence.bind({ getEl, SETTINGS, getContrastTextColor });
  }
  if (window.Vectura?.UI?.Persistence?.installOn) {
    window.Vectura.UI.Persistence.installOn(UI.prototype);
  }

  // Phase 2 step 5b: hand legacy IIFE-locals to shortcuts.js.
  if (window.Vectura?.UI?.Shortcuts?.bind) {
    window.Vectura.UI.Shortcuts.bind({ getEl, SETTINGS, isPrimitiveShapeLayer, getContrastTextColor, openColorPickerAnchoredTo });
  }
  if (window.Vectura?.UI?.Shortcuts?.installOn) {
    window.Vectura.UI.Shortcuts.installOn(UI.prototype);
  }

  // Phase 3 closure: bind layer right-click context menu (NEW surface).
  // Composes UI.overlays.Menu; no IIFE-local deps.
  if (window.Vectura?.UI?.Menus?.LayerContext?.bind) {
    window.Vectura.UI.Menus.LayerContext.bind({ getEl });
  }

  // Phase 3 closure: bind layer filter dropdown (composes UI.overlays.Menu).
  if (window.Vectura?.UI?.Menus?.LayerFilter?.bind) {
    window.Vectura.UI.Menus.LayerFilter.bind({ getEl });
  }

  // Phase 3 closure: bind window-level drag-drop router (composes
  // UI.overlays.DragDropOverlay). Activated when the UI is constructed.
  if (window.Vectura?.UI?.Menus?.DragDropRouter?.bind) {
    window.Vectura.UI.Menus.DragDropRouter.bind({});
  }

  // Phase 3: register modals/help-shortcuts.js. No IIFE-local deps; the
  // module body is fully static markup and composes the legacy this.openModal
  // primitive (which still lives on UI.prototype below).
  if (window.Vectura?.UI?.Modals?.HelpShortcuts?.bind) {
    window.Vectura.UI.Modals.HelpShortcuts.bind({});
  }
  if (window.Vectura?.UI?.Modals?.HelpShortcuts?.installOn) {
    window.Vectura.UI.Modals.HelpShortcuts.installOn(UI.prototype);
  }

  // Meridian Unit 1.7: promote src/ui/overlays/modal.js into the modal
  // primitive that owns the centered #modal-overlay scaffold. Installs
  // createModal, openModal, closeModal, _mountGridSettingsPanel, and
  // _mountDocumentSetupPanel onto UI.prototype. Bound BEFORE the UI ctor
  // runs (which calls `this.createModal()` synchronously). Only IIFE-local
  // dep is `getEl` — passed for symmetry with sibling modules even though
  // the wrappers themselves currently reach for `document.*` directly.
  if (window.Vectura?.UI?.overlays?.Modal?.bind) {
    window.Vectura.UI.overlays.Modal.bind({ getEl });
  }
  if (window.Vectura?.UI?.overlays?.Modal?.installOn) {
    window.Vectura.UI.overlays.Modal.installOn(UI.prototype);
  }

  // Phase 3 step 2: register modals/grid-settings.js. Slide-out side panel
  // (CSS class .open) — owns its own markup (mount()) and the six grid
  // control handlers previously inlined in bindGlobal().
  if (window.Vectura?.UI?.Modals?.GridSettings?.bind) {
    window.Vectura.UI.Modals.GridSettings.bind({
      getEl,
      SETTINGS,
      openColorPickerAnchoredTo,
    });
  }
  if (window.Vectura?.UI?.Modals?.GridSettings?.installOn) {
    window.Vectura.UI.Modals.GridSettings.installOn(UI.prototype);
  }

  // Phase 3 step 3: register modals/document-setup.js. Slide-out side panel
  // (CSS class .open) — owns its own markup (mount()) and the open/close
  // lifecycle. The ~30 input handlers stay in legacy bindGlobal() because
  // they're interleaved with shared selection-outline / margin-line / cookie
  // / paper handlers.
  if (window.Vectura?.UI?.Modals?.DocumentSetup?.bind) {
    window.Vectura.UI.Modals.DocumentSetup.bind({
      getEl,
      SETTINGS,
      MACHINES,
      normalizeDocumentUnits,
      getContrastTextColor,
      openColorPickerAnchoredTo,
    });
  }
  if (window.Vectura?.UI?.Modals?.DocumentSetup?.installOn) {
    window.Vectura.UI.Modals.DocumentSetup.installOn(UI.prototype);
  }

  // Phase 3 step 3 (second modal): register modals/info-modals.js. The
  // info-button micro-system — showInfo, showDuplicateNameError,
  // showValueError, attachInfoButton, attachStaticInfoButtons, bindInfoButtons.
  // INFO has been relocated INTO the satellite (Meridian Unit 1.3); only the
  // remaining IIFE-locals (buildPreviewPair, escapeHtml, getEl, SETTINGS) flow
  // through the DI bag.
  // Preview pipeline for the info system (tooltip pair, modal pair, coverage test).
  window.Vectura.UI.previewApi = { buildPreviewData, buildTooltipPair, resolvePreviewConfig, buildPreviewPair };
  if (window.Vectura?.UI?.Modals?.InfoModals?.bind) {
    window.Vectura.UI.Modals.InfoModals.bind({
      buildPreviewPair,
      buildPreviewData,
      buildTooltipPair,
      escapeHtml,
      getEl,
      SETTINGS,
    });
  }
  if (window.Vectura?.UI?.Modals?.InfoModals?.installOn) {
    window.Vectura.UI.Modals.InfoModals.installOn(UI.prototype);
  }

  // Phase 3 step 4: register modals/color-picker.js. Self-contained HSV
  // picker — no IIFE-local deps. The legacy `openColorPickerAnchoredTo`
  // (still in this file) routes to `uiInstance.openColorModal(...)` on
  // touch-primary devices, which now delegates to this module.
  if (window.Vectura?.UI?.Modals?.ColorPicker?.bind) {
    window.Vectura.UI.Modals.ColorPicker.bind({});
  }
  if (window.Vectura?.UI?.Modals?.ColorPicker?.installOn) {
    window.Vectura.UI.Modals.ColorPicker.installOn(UI.prototype);
  }

  // Phase 3 step 4 (second modal): register modals/image-asset.js. Generic
  // image-picker modal that powers the rainfall silhouette control AND the
  // noise rack image source. Both legacy methods (openNoiseImageModal,
  // loadNoiseImageFile) delegate here. Composes this.openModal /
  // this.closeModal / this.app.pushHistory — no IIFE-local deps.
  if (window.Vectura?.UI?.Modals?.ImageAsset?.bind) {
    window.Vectura.UI.Modals.ImageAsset.bind({});
  }
  if (window.Vectura?.UI?.Modals?.ImageAsset?.installOn) {
    window.Vectura.UI.Modals.ImageAsset.installOn(UI.prototype);
  }

  // rasterPlane source widget + paint modal (mountImageSourceWidget /
  // openImagePaintModal). Composes this.openModal / this.loadNoiseImageFile /
  // this.app.regen — no IIFE-local deps.
  if (window.Vectura?.UI?.Modals?.ImageSource?.bind) {
    window.Vectura.UI.Modals.ImageSource.bind({});
  }
  if (window.Vectura?.UI?.Modals?.ImageSource?.installOn) {
    window.Vectura.UI.Modals.ImageSource.installOn(UI.prototype);
  }

  // Phase 3 step 5 (final modal): register modals/export-svg.js. The largest
  // single extraction — owns openExportModal + 8 supporting prototype-callable
  // methods (preview pipeline, optimization-controls decoration, legend
  // wiring, info-button attach pipeline). Composes this.openModal /
  // this.closeModal / this.app.engine / this.app.renderer; the actual
  // SVG-blob construction stays in src/ui/ui-file-io.js (`exportSVG`).
  // EXPORT_INFO + OPTIMIZATION_STEPS have been relocated INTO the export-svg
  // satellite (Meridian Unit 1.3); they no longer flow through the DI bag.
  if (window.Vectura?.UI?.Modals?.ExportSvg?.bind) {
    window.Vectura.UI.Modals.ExportSvg.bind({
      getEl,
      SETTINGS,
      clamp,
      getThemeToken,
      getContrastTextColor,
      openColorPickerAnchoredTo,
    });
  }
  if (window.Vectura?.UI?.Modals?.ExportSvg?.installOn) {
    window.Vectura.UI.Modals.ExportSvg.installOn(UI.prototype);
  }

  // Send to Plotter panel (File > Send to Plotter...): connect, setup preview, plot. The Machine and
  // Console tabs are mounted from window.Vectura.PlotterMachineTools when it is present.
  if (window.Vectura?.UI?.Modals?.SendToPlotter?.bind) {
    window.Vectura.UI.Modals.SendToPlotter.bind({ getEl, SETTINGS });
  }
  if (window.Vectura?.UI?.Modals?.SendToPlotter?.installOn) {
    window.Vectura.UI.Modals.SendToPlotter.installOn(UI.prototype);
  }

  /* w2-output */
  // Device output wizard (File > Device Output...): file export for GRBL, UUNATEK, AxiDraw and NextDraw machines.
  if (window.Vectura?.UI?.Modals?.DeviceOutput?.installOn) {
    window.Vectura.UI.Modals.DeviceOutput.installOn(UI.prototype);
  }
  /* end w2-output */

  /* w3-output-a */
  if (window.Vectura?.UI?.Modals?.PlotPrep?.installOn) {
    window.Vectura.UI.Modals.PlotPrep.installOn(UI.prototype);
  }
  /* end w3-output-a */

  /* w4-output-b */
  if (window.Vectura?.UI?.Modals?.AlignmentSheet?.installOn) {
    window.Vectura.UI.Modals.AlignmentSheet.installOn(UI.prototype);
  }
  /* end w4-output-b */

  // (Vectura aliased above)
  // Preserve namespace members other modules attach to window.Vectura.UI BEFORE
  // ui.js loads (controls-registry.js, panels/algo-config-panel.js, components/*,
  // overlays/*). Reassigning `window.Vectura.UI = UI` directly would clobber them
  // because UI is a class (constructor). Copying static properties forward keeps
  // window.Vectura.UI.{CONTROL_DEFS,AlgoConfigPanel,Slider,...} resolvable.
  const _existingUI = window.Vectura.UI;
  window.Vectura.UI = UI;
  if (_existingUI && typeof _existingUI === 'object') {
    for (const _k of Object.keys(_existingUI)) {
      if (UI[_k] === undefined) UI[_k] = _existingUI[_k];
    }
  }

  // ── Orchestrator alias (Meridian Unit 1.9c → 1.10) ─────────────────
  // Backwards-compatible exports for the compile-gate test
  // (tests/unit/ui-orchestrator-compile.test.js) and any fixture that
  // prefers the explicit `Orchestrator` name. Mirrors the satellite
  // pattern (`bind()` + `installOn(proto)`) for consistency.
  UI.Orchestrator = UI;
  UI.Orchestrator.init = orchestratorInit;
  UI.Orchestrator.installOn = function installOn(proto) {
    proto._init = function _init(app) { return orchestratorInit.call(this, app); };
  };
})();
