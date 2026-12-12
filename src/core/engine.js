/**
 * Core vector generation engine.
 */
(() => {
  const {
    MACHINES,
    SETTINGS,
    ALGO_DEFAULTS,
    MODIFIER_DEFAULTS = {},
    Algorithms,
    SeededRNG,
    SimpleNoise,
    Layer,
    GeometryUtils = {},
    OptimizationUtils = {},
    Masking = {},
    Modifiers = {},
  } = window.Vectura || {};

  const applyCurveFit = GeometryUtils.applyCurveFit || ((path) => path);
  const applyCornerRounding = GeometryUtils.applyCornerRounding || ((path) => path);
  const simplifyPath = GeometryUtils.simplifyPath || ((path) => path);
  const simplifyPathVisvalingam = GeometryUtils.simplifyPathVisvalingam || ((path) => path);
  const countPathPoints = GeometryUtils.countPathPoints || (() => ({ lines: 0, points: 0 }));
  const clonePaths = GeometryUtils.clonePaths || ((paths) => (paths || []).map((path) => (Array.isArray(path) ? path.map((pt) => ({ ...pt })) : path)));
  const cloneMetaFast = GeometryUtils.cloneMetaFast || ((meta) => JSON.parse(JSON.stringify(meta)));
  const cloneAnchors = GeometryUtils.cloneAnchors || ((a) => (a || []).map((p) => ({ ...p })));
  const pointsToAnchors =
    GeometryUtils.pointsToAnchors ||
    ((pts) => (pts || []).map((p) => ({ x: p.x, y: p.y, in: null, out: null })));
  const buildPolylineFromAnchors =
    GeometryUtils.buildPolylineFromAnchors ||
    ((anchors) => (anchors || []).map((a) => ({ x: a.x, y: a.y })));
  const rebuildShapeAnchors =
    GeometryUtils.rebuildShapeAnchors || ((anchors) => ({ anchors: anchors || [], changed: false }));

  // AUD-02: `.vectura` engine-state schema version. Bump when exportState's
  // shape changes incompatibly, and add a migration step below. Payloads
  // without the field are version 0 (legacy, pre-1.3.x) — identical to
  // version 1 except for the field itself.
  //
  // v2 (Scene-tree Increment F): a saved MONOLITH scene3d layer (inline
  // params.objects/groups/lights/ground, not yet a scene group) expands into
  // the canonical scene TREE on load. The payload SHAPE is unchanged (the
  // expansion is a layer-graph rewrite done post-construction — see
  // _migrateMonolithScenesToTree, gated on the source version so a v2 doc is
  // left alone). Increment B's inline-union compositor keeps any un-expanded
  // monolith rendering byte-identically, so this changes the layer TREE, not
  // the emitted geometry.
  //
  // v3 (Layer Effects): every layer and group carries `effects[]`,
  // `effectsEnabled` and `effectsCollapsed`. The payload change is purely
  // additive, so the 2 → 3 step is the identity (a v2 file loads with
  // effects = []). The monolith → tree expansion above stays gated on the
  // SOURCE version being below 2, NOT below the current version.
  //
  // v4 (Fractal): the `fbm` noise type became a real fractal. Before it, `fbm` drew exactly like
  // Simplex, so the 3 → 4 step rewrites every saved noise layer of type 'fbm' (layer params, effect
  // stacks, nested modifier stacks) to 'simplex' with its params untouched: the document renders
  // bit-identically. New documents are stamped 4 and keep Fractal as Fractal.
  //
  // v5 (SVG Distort Fill Density): the slider used to be inverted twice, so a stored value `d` drew
  // like a modern value of 64 / d. The 4 → 5 step rewrites `fillDensity` on every svgDistort layer
  // to 64 / d so saved documents render bit-identically. New documents are stamped 5.
  //
  // v6 (Squiggle Spiral merged into Spiral): the squiggleSpiral generator was removed. The 5 → 6 step
  // rewrites every squiggleSpiral layer to a spiral layer with Line Spacing, arc sampling and the
  // Squiggle carrier (SpiralMigrations.migrateSquiggleLayers). The drawing looks the same except the
  // old Wobble (private noise), which has no Spiral equivalent. New documents are stamped 6.
  //
  // v7 (Harmonograph merge): Pendula and Lissajous became Harmonograph. The 6 → 7 step rewrites every
  // saved 'pendula' layer to 'harmonograph' (params unchanged, preset id remapped) and every saved
  // 'lissajous' layer to a two-pendulum 'harmonograph' with mapped params (HarmonographMigrations).
  //
  // v8 (Wave Interference merged into Topo): the generator was removed. The 7 → 8 step rewrites every
  // waveInterference layer (groups included) to a topo layer holding one Noise Rack "pointWave" layer
  // per sources list (one per source for Combine: Multiply) so it draws nearly the same contours.
  //
  // v9 (Noise Torus -> Topoform): the Noise Torus generator was removed. The 8 -> 9 step rewrites every
  // `noiseTorus` layer to a `topoform` layer (Ring Lines + mesh modifiers) through LegacyMigrations.
  // New documents are stamped 9.
  const VECTURA_FORMAT_VERSION = 9;
  const SCENE_TREE_FORMAT_VERSION = 2;

  // Keyed by SOURCE version: STATE_MIGRATIONS[n] upgrades a version-n payload
  // to version n+1. importState walks the chain up to VECTURA_FORMAT_VERSION.
  const STATE_MIGRATIONS = {
    0: (state) => state, // 0 → 1: the field was added; the payload shape is unchanged.
    1: (state) => state, // 1 → 2: payload shape unchanged; the monolith → tree
    //                            expansion is a layer-graph rewrite applied on
    //                            live layers (_migrateMonolithScenesToTree).
    2: (state) => state, // 2 → 3: effects[] added to each layer; absent means none.
    3: (state) => { // 3 → 4: legacy 'fbm' noise layers drew as Simplex; pin that look (see above).
      const rack = window.Vectura?.NoiseRack;
      if (rack && typeof rack.migrateLegacyFbm === 'function') {
        // The caller's payload may be live data (undo history, app state): rewrite a copy.
        const copy = JSON.parse(JSON.stringify(state));
        rack.migrateLegacyFbm(copy.layers);
        return copy;
      }
      return state;
    },
    4: (state) => { // 4 → 5: svgDistort Fill Density was inverted twice; store 64 / d (see above).
      const mig = window.Vectura?.SvgDistortMigrations;
      if (mig && typeof mig.migrateLegacyFillDensity === 'function') {
        const copy = JSON.parse(JSON.stringify(state));
        mig.migrateLegacyFillDensity(copy.layers);
        return copy;
      }
      return state;
    },
    5: (state) => { // 5 → 6: squiggleSpiral layers become spiral layers with the Squiggle carrier (see above).
      const mig = window.Vectura?.SpiralMigrations;
      const layers = state?.layers;
      if (mig && Array.isArray(layers) && layers.some((l) => l && l.type === 'squiggleSpiral')) {
        const copy = JSON.parse(JSON.stringify(state));
        mig.migrateSquiggleLayers(copy.layers, window.Vectura?.ALGO_DEFAULTS?.spiral);
        return copy;
      }
      return state;
    },
    6: (state, paper) => { // 6 → 7: Pendula and Lissajous layers became Harmonograph (see above).
      const mig = window.Vectura?.HarmonographMigrations;
      if (mig && typeof mig.migrateLegacyHarmonographTypes === 'function') {
        const copy = JSON.parse(JSON.stringify(state));
        mig.migrateLegacyHarmonographTypes(copy.layers, paper);
        return copy;
      }
      return state;
    },
    7: (state) => { // 7 → 8: waveInterference layers become topo layers with a pointWave rack (see above).
      const mig = window.Vectura?.WaveInterferenceMigrations;
      const layers = state?.layers;
      const hasWave = (list) => Array.isArray(list) && list.some((l) => l && (l.type === 'waveInterference' || hasWave(l.children)));
      if (mig && typeof mig.migrateLegacyLayers === 'function' && hasWave(layers)) {
        const copy = JSON.parse(JSON.stringify(state));
        mig.migrateLegacyLayers(copy.layers);
        return copy;
      }
      return state;
    },
    8: (state) => { // 8 → 9: Noise Torus layers become Topoform Ring Lines layers (see above).
      const mig = window.Vectura?.LegacyMigrations;
      if (mig && typeof mig.migrateNoiseTorusLayers === 'function' && (state?.layers || []).some((l) => l && l.type === 'noiseTorus')) {
        const copy = JSON.parse(JSON.stringify(state));
        mig.migrateNoiseTorusLayers(copy.layers, window.Vectura?.SETTINGS ? { m: window.Vectura.SETTINGS.margin } : {});
        return copy;
      }
      return state;
    },
  };

  // Payloads NEWER than this build load as-is (best-effort forward compat);
  // the file-open UI surfaces a non-blocking warning for that case.
  // `paper` ({width, height}) is the document's paper when the caller knows it (importState passes the
  // engine profile, which applyState set from the document settings before importing).
  const migrateEngineState = (state, paper) => {
    let version = Number.isFinite(Number(state?.formatVersion)) ? Number(state.formatVersion) : 0;
    let out = state;
    while (version < VECTURA_FORMAT_VERSION) {
      const step = STATE_MIGRATIONS[version];
      if (typeof step === 'function') out = step(out, paper) || out;
      version += 1;
    }
    return out;
  };

  // COMPOSED GROUP INK — the single definition every consumer shares.
  //
  // A container GROUP owns no `paths` of its own: its ink is composed from its
  // (consumed) children and published on the group. A morph group's blend lives
  // on `morphedPaths`; a 3D scene group's one composed HLR pass lives on
  // `scenePaths`. Any consumer that walks `engine.layers` and reads
  // `layer.paths` therefore sees NOTHING for such a group — which is how a
  // document containing only a 3D scene exported a blank SVG, and how line sort
  // never reached a scene's 966 composed paths.
  //
  // Returns the composed array, or null for a layer whose geometry is its own
  // (every leaf, and a compound group — a compound bakes its silhouette into
  // `layer.paths`, so it needs no special case here).
  const groupInkPaths = (layer) => {
    if (!layer || !layer.isGroup) return null;
    if (Array.isArray(layer.morphedPaths)) return layer.morphedPaths;
    if (Array.isArray(layer.scenePaths)) return layer.scenePaths;
    return null;
  };

  // A layer that contributes ink of its own: every non-group layer, plus a
  // group whose composed ink is published (above). This is the membership rule
  // for optimization targets, the SVG export walk and the draw-order preview —
  // one predicate, so the three consumers cannot drift into describing
  // different documents.
  const layerOwnsInk = (layer) => Boolean(layer) && (!layer.isGroup || groupInkPaths(layer) !== null);

  // Safety net for every algorithm: a NaN or Infinity coordinate must never reach the canvas or
  // the SVG export (it printed literal "NaN" tokens and a NaN length readout). Non-finite points
  // are dropped in place; the common all-finite case costs one scan and changes nothing.
  const dropNonFinitePoints = (paths) => {
    if (!Array.isArray(paths)) return paths;
    for (let i = paths.length - 1; i >= 0; i--) {
      const path = paths[i];
      if (!Array.isArray(path)) continue;
      let bad = false;
      for (let j = 0; j < path.length; j++) {
        const pt = path[j];
        if (pt && (!Number.isFinite(pt.x) || !Number.isFinite(pt.y))) { bad = true; break; }
      }
      if (!bad) continue;
      const kept = path.filter((pt) => !pt || (Number.isFinite(pt.x) && Number.isFinite(pt.y)));
      if (path.meta) kept.meta = path.meta;
      if (kept.length < 2) paths.splice(i, 1);
      else paths[i] = kept;
    }
    return paths;
  };

  const PRIMITIVE_SHAPE_KINDS = new Set(['circle', 'rect', 'oval', 'polygon', 'star']);
  const isFreeformShapePath = (path) => {
    if (!Array.isArray(path)) return false;
    if (path.meta?.shape) return false;
    if (path.meta?.kind && PRIMITIVE_SHAPE_KINDS.has(path.meta.kind)) return false;
    return true;
  };

  const applyShapeAnchorRebuild = (layer, bounds) => {
    if (!layer || layer.type !== 'shape' || !Array.isArray(layer.sourcePaths)) return;
    const p = layer.params || {};
    const simplify = Math.max(0, Math.min(1, p.simplify ?? 0));
    const smoothing = Math.max(0, Math.min(2, p.smoothing ?? 0));
    const curves = p.curves === true;
    const active = simplify > 0 || smoothing > 0;

    layer.sourcePaths.forEach((path) => {
      if (!isFreeformShapePath(path)) return;
      if (!path.meta) path.meta = {};

      if (active) {
        if (!path.meta.originalAnchors) {
          const baseline = Array.isArray(path.meta.anchors) && path.meta.anchors.length >= 2
            ? cloneAnchors(path.meta.anchors)
            : pointsToAnchors(path);
          path.meta.originalAnchors = baseline;
          path.meta.originalClosed = Boolean(path.meta.closed);
        }
        const result = rebuildShapeAnchors(path.meta.originalAnchors, {
          curves,
          simplify,
          smoothing,
          closed: path.meta.originalClosed,
          bounds,
        });
        path.meta.anchors = result.anchors;
        path.meta.closed = Boolean(path.meta.originalClosed);
        const resampled = buildPolylineFromAnchors(result.anchors, path.meta.originalClosed);
        path.length = 0;
        for (const pt of resampled) path.push(pt);
      } else if (path.meta.originalAnchors) {
        const original = path.meta.originalAnchors;
        const restoredClosed = Boolean(path.meta.originalClosed);
        path.meta.anchors = cloneAnchors(original);
        path.meta.closed = restoredClosed;
        const restored = buildPolylineFromAnchors(original, restoredClosed);
        path.length = 0;
        for (const pt of restored) path.push(pt);
        delete path.meta.originalAnchors;
        delete path.meta.originalClosed;
      }
    });
  };

  const isPreviewRequest = (options) => Boolean(options && (options.preview === true || options.fastPreview === true));

  const nowMs = () => (typeof performance !== 'undefined' && performance && typeof performance.now === 'function'
    ? performance.now() : Date.now());

  // Deep copy of composed scene ink for the compose memo (NEW-3): every point,
  // every own non-index property a path carries (meta, fam, weightScale...),
  // with meta cloned structurally so NaN / undefined survive (JSON would not).
  const deepCopy = (value) => {
    if (value == null || typeof value !== 'object') return value;
    if (typeof structuredClone === 'function') {
      try { return structuredClone(value); } catch (_) { /* fall through */ }
    }
    return JSON.parse(JSON.stringify(value));
  };
  const cloneScenePaths = (paths) => (paths || []).map((path) => {
    if (!Array.isArray(path)) return deepCopy(path);
    const next = path.map((pt) => (pt && typeof pt === 'object' ? { ...pt } : pt));
    Object.keys(path).forEach((k) => {
      if (/^\d+$/.test(k)) return;
      next[k] = k === 'meta' ? deepCopy(path[k]) : path[k];
    });
    return next;
  });

  // NEW-3 — canonical text of a compose input. Distinguishes what JSON would
  // conflate (NaN / Infinity / undefined / -0 all differ from null and 0), so a
  // memo hit can only happen for a genuinely identical input.
  const stableSceneKey = (value) => JSON.stringify(value, (k, v) => {
    if (typeof v === 'number') {
      if (Number.isNaN(v)) return '\u0000NaN';
      if (!Number.isFinite(v)) return v > 0 ? '\u0000+Inf' : '\u0000-Inf';
      if (v === 0 && 1 / v < 0) return '\u0000-0';
      return v;
    }
    if (v === undefined) return '\u0000undef';
    // A function cannot be compared by value: refuse to key this input at all.
    if (typeof v === 'function') throw new Error('scene compose key: function input');
    if (typeof v === 'bigint') return `\u0000big:${v}`;
    if (v instanceof Map) return { '\u0000map': [...v.entries()] };
    if (v instanceof Set) return { '\u0000set': [...v.values()] };
    return v;
  });

  // NEW-3 — identity of every function the compositor can reach through the
  // namespace (the scene3d algorithm, every Scene3D module, PenFill,
  // RibbonGeometry, Geometry3D, GeometryUtils). A swapped-in function (a
  // plug-in patch, a test spy) changes the compose without changing its
  // params, so it must miss the memo. Identity compare only: cheap.
  const sceneModuleFingerprint = (algo) => {
    const V = window.Vectura || {};
    const out = [algo && algo.generate];
    const take = (ns) => {
      if (!ns || typeof ns !== 'object') return;
      Object.keys(ns).forEach((k) => { if (typeof ns[k] === 'function') out.push(ns[k]); });
    };
    const S3 = V.Scene3D || {};
    Object.keys(S3).forEach((k) => {
      const m = S3[k];
      if (typeof m === 'function') out.push(m);
      else take(m);
    });
    take(V.PenFill);
    take(V.RibbonGeometry);
    take(V.Geometry3D);
    take(V.GeometryUtils);
    return out;
  };
  const sameFingerprint = (a, b) => {
    if (!a || !b || a.length !== b.length) return false;
    for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
    return true;
  };

  const usesManualSourceGeometry = (layer) => Boolean(layer && !layer.isGroup && layer.type === 'shape');

  // On a fitted path the ANCHORS are the geometry — the point array is only a
  // flattened cache, which the simplify pass deliberately leaves alone. Counting
  // that cache made the readout under the Simplify slider stand still while the
  // user dragged it, even though the exported SVG really was thinning (a curved
  // flowfield went 455 -> 160 anchors while the readout sat at 891 -> 891). Both
  // sides of the "a -> b" arrow must be measured with THIS, or they are not
  // comparable quantities.
  const countLayerGeometry = (paths) => {
    let lines = 0;
    let points = 0;
    (paths || []).forEach((path) => {
      if (!Array.isArray(path)) return;
      const anchors = path.meta && path.meta.anchors;
      const fitted = Array.isArray(anchors) && anchors.some((a) => a && (a.in || a.out));
      if (!fitted && !path.length) return;
      lines += 1;
      points += fitted ? anchors.length : path.length;
    });
    return { lines, points };
  };

  const pathLength = OptimizationUtils.pathLength || (() => 0);
  const pathEndpoints = OptimizationUtils.pathEndpoints || (() => ({ start: { x: 0, y: 0 }, end: { x: 0, y: 0 } }));
  const pathCentroid = OptimizationUtils.pathCentroid || (() => ({ x: 0, y: 0 }));
  const { isClosedPath } = OptimizationUtils;
  const closePathIfNeeded = OptimizationUtils.closePathIfNeeded || ((path) => path);
  const reversePath = OptimizationUtils.reversePath || ((path) => path);
  const offsetPath = OptimizationUtils.offsetPath || ((path) => path);
  const getLayerMaskCapabilities = Masking.getLayerMaskCapabilities || (() => ({ canSource: false, reason: '', sourceType: null }));
  const getLayerSilhouette = Masking.getLayerSilhouette || (() => []);
  const buildMaskUnion = Masking.buildMaskUnion || (() => []);
  const getMaskingAncestors = Masking.getMaskingAncestors || (() => []);
  const buildLayerMaskedPaths = Masking.buildLayerMaskedPaths || ((layer) => clonePaths(layer?.effectivePaths || layer?.paths || []));
  const applyMaskToPaths = Masking.applyMaskToPaths || ((paths) => clonePaths(paths || []));
  const createModifierState = Modifiers.createModifierState || ((type) => ({ type, enabled: true, mirrors: [] }));
  const createMirrorLine = Modifiers.createMirrorLine || ((index) => ({ id: `mirror-${index + 1}`, enabled: true }));
  const isModifierLayer = Modifiers.isModifierLayer || (() => false);
  const applyModifierToPaths = Modifiers.applyModifierToPaths || ((paths) => clonePaths(paths || []));
  const joinLayersAtMirrorAxes = Modifiers.joinLayersAtMirrorAxes || ((layers) => layers);
  const isValidDrawableLayerType = (type) =>
    Boolean(
      type &&
        type !== 'group' &&
        !Object.prototype.hasOwnProperty.call(MODIFIER_DEFAULTS, type) &&
        ((Algorithms && Algorithms[type]) || (ALGO_DEFAULTS && ALGO_DEFAULTS[type]))
    );
  const resolveDrawableLayerType = (type, fallback = 'flowfield') => {
    // A generator merged into another one (LEGACY_TYPE_MAP) resolves to its replacement.
    const mapped = (window.Vectura?.LEGACY_TYPE_MAP || {})[type];
    if (mapped && isValidDrawableLayerType(mapped)) return mapped;
    if (isValidDrawableLayerType(type)) return type;
    if (isValidDrawableLayerType(fallback)) return fallback;
    return 'flowfield';
  };
  const clone = window.Vectura.Utils.clone;

  // Geometry origin (bbox center) of freshly generated raw paths — the pivot
  // for the layer post-transform. Circle primitives contribute their meta
  // extents (their point arrays may be empty). Falls back to the document
  // center when there is no finite geometry.
  const computeGeometryOrigin = (rawPaths, width, height) => {
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    // Plain compare loops (no Math.min/max calls, no per-point closure): this runs over every point of a layer on each generate.
    // Same result as the Math.min/max form (a NaN coordinate poisoned the box there; `poisoned` keeps that, so it still
    // falls to the document centre). The only difference is -0 vs 0 when a bound is exactly zero, which no caller can see.
    let poisoned = false;
    for (let i = 0; i < rawPaths.length; i++) {
      const path = rawPaths[i];
      if (!Array.isArray(path)) continue;
      if (path.meta && path.meta.kind === 'circle') {
        const cx = path.meta.cx ?? path.meta.x;
        const cy = path.meta.cy ?? path.meta.y;
        const rx = path.meta.rx ?? path.meta.r;
        const ry = path.meta.ry ?? path.meta.r;
        if (Number.isFinite(cx) && Number.isFinite(cy) && Number.isFinite(rx) && Number.isFinite(ry)) {
          if (cx - rx < minX) minX = cx - rx;
          if (cx + rx > maxX) maxX = cx + rx;
          if (cy - ry < minY) minY = cy - ry;
          if (cy + ry > maxY) maxY = cy + ry;
        }
        continue;
      }
      for (let k = 0; k < path.length; k++) {
        const pt = path[k];
        const x = pt.x; const y = pt.y;
        if (x !== x || y !== y) poisoned = true;
        if (x < minX) minX = x;
        if (y < minY) minY = y;
        if (x > maxX) maxX = x;
        if (y > maxY) maxY = y;
      }
    }
    if (poisoned || !Number.isFinite(minX)) {
      minX = 0;
      minY = 0;
      maxX = width;
      maxY = height;
    }
    return { x: (minX + maxX) / 2, y: (minY + maxY) / 2 };
  };

  // Post-generation layer transform (scale → rotate about the geometry origin,
  // then translate by posX/posY). Factored out of generate() so the morph
  // modifier's parameter-space regeneration (generateParamMorphPaths) applies
  // EXACTLY the same transform semantics as a real layer — any drift here
  // would make morph intermediates jump at the pair endpoints.
  const buildParamPostTransform = (p, origin) => {
    const rot = ((p.rotation ?? 0) * Math.PI) / 180;
    const cosR = Math.cos(rot);
    const sinR = Math.sin(rot);
    const scaleX = p.scaleX ?? 1;
    const scaleY = p.scaleY ?? 1;
    const posX = p.posX ?? 0;
    const posY = p.posY ?? 0;

    const transform = (pt) => {
      let x = pt.x - origin.x;
      let y = pt.y - origin.y;
      x *= scaleX;
      y *= scaleY;
      const rx = x * cosR - y * sinR;
      const ry = x * sinR + y * cosR;
      x = rx + origin.x + posX;
      y = ry + origin.y + posY;
      return { x, y };
    };

    const transformMetaPoint = (pt) => {
      if (!pt || typeof pt !== 'object') return pt;
      const t = transform({ x: pt.x, y: pt.y });
      return { ...pt, x: t.x, y: t.y };
    };
    const transformAnchor = (a) => {
      if (!a || typeof a !== 'object') return a;
      const out = transformMetaPoint(a);
      if (a.in) out.in = transformMetaPoint(a.in);
      if (a.out) out.out = transformMetaPoint(a.out);
      if (a.corner === true) out.corner = true; // preserve the minimal-trace corner flag
      return out;
    };
    const transformMeta = (meta) => {
      if (!meta) return meta;
      if (meta.kind === 'circle') {
        const center = transform({ x: meta.cx, y: meta.cy });
        const baseR = Number.isFinite(meta.r) ? meta.r : Math.max(meta.rx ?? 0, meta.ry ?? 0);
        return {
          ...meta,
          cx: center.x,
          cy: center.y,
          rx: Math.abs(baseR * scaleX),
          ry: Math.abs(baseR * scaleY),
          rotation: rot,
        };
      }
      // Other meta (kind:'shape' ovals/polys, pen paths) carries bezier
      // `anchors` and an embedded `shape` that the renderer's native-cubic
      // tracePath draws from. These live in source space on rawPaths, so they
      // must be carried through the same posX/posY/scale/rotation transform as
      // the sampled points — otherwise the drawn outline stays at the origin
      // while the points (and fill) translate.
      const rest = { ...meta };
      if (Array.isArray(meta.anchors)) delete rest.anchors;
      const copy = cloneMetaFast(rest);
      if (Array.isArray(meta.anchors)) copy.anchors = meta.anchors.map(transformAnchor);
      if (meta.shape && typeof meta.shape === 'object') {
        const s = meta.shape;
        const sc = transform({ x: s.cx, y: s.cy });
        copy.shape = { ...s, cx: sc.x, cy: sc.y };
        if (Number.isFinite(s.rx)) copy.shape.rx = Math.abs(s.rx * scaleX);
        if (Number.isFinite(s.ry)) copy.shape.ry = Math.abs(s.ry * scaleY);
        if (Number.isFinite(s.r)) copy.shape.r = Math.abs(s.r * ((Math.abs(scaleX) + Math.abs(scaleY)) / 2));
        copy.shape.rotation = (s.rotation ?? 0) + rot;
      }
      return copy;
    };

    return { transform, transformMeta };
  };

  // Bugs-8: sanitize imported numeric params so corrupted/legacy `.vectura`
  // files cannot inject NaN / Infinity / non-numeric strings into algorithm
  // hot paths (e.g. p.scaleX, p.density, p.amplitude — all of which feed
  // multiplications or divisions without their own Number.isFinite guards).
  //
  // Strategy: walk `data.params` recursively. For every value that *was*
  // a number in the matching default param tree, coerce + clamp to a finite
  // number, falling back to the default when the imported value is junk.
  // Non-numeric keys (strings, booleans, ids, image data) pass through.
  // Always-numeric global keys (posX, posY, scaleX, scaleY, rotation) are
  // enforced regardless of what the defaults declare.
  const ALWAYS_NUMERIC_GLOBALS = {
    posX: 0,
    posY: 0,
    scaleX: 1,
    scaleY: 1,
    rotation: 0,
    seed: 0,
  };
  const sanitizeFiniteNumber = (value, fallback) => {
    if (typeof value === 'number' && Number.isFinite(value)) return value;
    if (typeof value === 'string' && value.trim() !== '') {
      const coerced = Number(value);
      if (Number.isFinite(coerced)) return coerced;
    }
    return Number.isFinite(fallback) ? fallback : 0;
  };
  const sanitizeParamTree = (value, defaults, ctx) => {
    if (Array.isArray(value)) {
      const defaultArray = Array.isArray(defaults) ? defaults : [];
      const template = defaultArray[0] ?? null;
      return value.map((item, idx) =>
        sanitizeParamTree(item, defaultArray[idx] !== undefined ? defaultArray[idx] : template, ctx)
      );
    }
    if (value && typeof value === 'object') {
      const out = {};
      const defaultsObj = defaults && typeof defaults === 'object' && !Array.isArray(defaults) ? defaults : {};
      for (const key of Object.keys(value)) {
        out[key] = sanitizeParamTree(value[key], defaultsObj[key], { ...ctx, key });
      }
      return out;
    }
    // Scalar leaf. Decide based on the default's type (if any), the
    // always-numeric globals table, and the value's own shape — a value
    // that is itself a non-finite number is ALWAYS unsafe to keep, even
    // if the algorithm's defaults don't declare this key.
    const key = ctx?.key;
    const defaultIsNumber = typeof defaults === 'number';
    const isAlwaysNumeric = key && Object.prototype.hasOwnProperty.call(ALWAYS_NUMERIC_GLOBALS, key);
    const valueIsBadNumber = typeof value === 'number' && !Number.isFinite(value);
    if (defaultIsNumber || isAlwaysNumeric || valueIsBadNumber) {
      const fallback = defaultIsNumber
        ? defaults
        : (isAlwaysNumeric ? ALWAYS_NUMERIC_GLOBALS[key] : 0);
      const sanitized = sanitizeFiniteNumber(value, fallback);
      if (sanitized !== value && (typeof value !== 'number' || !Number.isFinite(value))) {
        if (typeof console !== 'undefined' && typeof console.warn === 'function') {
          console.warn(
            `[Engine] Sanitized non-finite param '${key}' on import (received ${JSON.stringify(value)}, clamped to ${sanitized}).`
          );
        }
      }
      return sanitized;
    }
    return value;
  };
  // Scene Seed migration: a saved 3D layer with no `seedMode` predates the wired
  // Seed field and keeps the legacy hash constants (`seedMode:'legacy'`). Only
  // an explicit 'seeded' (new layers, a Seed edit, RANDOMIZE) draws from Seed.
  const SEED_MODE_TYPES = new Set(['scene3d', 'object3d', 'booleanGroup3d']);
  const sanitizeImportedParams = (params, layerType) => {
    // Only a layer that arrives with NO seedMode at all is a first legacy load. Undo/redo and
    // save/reopen re-import layers that already carry seedMode:'legacy'; those must not pin again.
    const hadSeedMode = Boolean(params && typeof params === 'object' && params.seedMode !== undefined);
    const out = sanitizeImportedParamsCore(params, layerType);
    if (SEED_MODE_TYPES.has(layerType) && out && typeof out === 'object'
      && out.seedMode !== 'seeded') {
      out.seedMode = 'legacy';
      // U5 item 0: a legacy document was drawn with Density inert on the monoline
      // laws (U4b wired it). Pin those style bags so the saved look is unchanged.
      const SP = window.Vectura?.Scene3D?.Params;
      if (!hadSeedMode && SP && typeof SP.pinLegacyMonoDensity === 'function') SP.pinLegacyMonoDensity(out);
    }
    return out;
  };
  const sanitizeImportedParamsCore = (params, layerType) => {
    if (!params || typeof params !== 'object') return {};
    const defaults = (ALGO_DEFAULTS && ALGO_DEFAULTS[layerType]) || {};
    const sanitized = sanitizeParamTree(params, defaults, { key: null });
    // Flowfield base flow (v1.5.45+): a document saved before it has no baseFlow, which means
    // 'none' (the algorithm default). One older quirk is pinned here: an EMPTY/missing noise stack
    // used to fall back to a built-in simplex layer, so materialise that layer to keep the look.
    if (layerType === 'flowfield' && sanitized.baseFlow === undefined
      && !(Array.isArray(sanitized.noises) && sanitized.noises.length)) {
      sanitized.noises = [{
        id: 'noise-1',
        enabled: true,
        type: sanitized.noiseType === 'curl' ? 'simplex' : sanitized.noiseType || 'simplex',
        blend: 'add',
        amplitude: 1,
        zoom: sanitized.noiseScale ?? 0.01,
        octaves: Math.max(1, Math.floor(sanitized.octaves ?? 2)),
        lacunarity: Math.max(1.1, sanitized.lacunarity ?? 2),
        gain: Math.min(1, Math.max(0.1, sanitized.gain ?? 0.5)),
        fieldMode: sanitized.flowMode || (sanitized.noiseType === 'curl' ? 'curl' : 'angle'),
      }];
    }
    // CONTRACT E (3D Scene Studio): scene3d params carry a whole scene graph.
    // After the generic numeric pass, run the scene-aware sanitizer — clamps
    // scene numerics, restores objects/lights/camera/styleTable shapes, and
    // applies the sceneVersion migration chain (Scene3D.Params owns both).
    if (layerType === 'scene3d') {
      const sceneParams = window.Vectura?.Scene3D?.Params;
      if (sceneParams && typeof sceneParams.sanitizeSceneParams === 'function') {
        return sceneParams.sanitizeSceneParams(sanitized);
      }
    }
    // X-ray fold — scene-TREE layers carry x-ray objects too (an object3d leaf,
    // or a group still holding legacy inline objects[]). Run the scene migration
    // CHAIN (the seed only — these are not whole scenes, so no scene-level
    // normalization) so a v1 x-ray object keeps its dashed hidden edges after
    // the fold. booleanGroup3d has no x-ray object ⇒ the migration is a no-op.
    if (layerType === 'object3d' || layerType === 'sceneGroup3d' || layerType === 'booleanGroup3d') {
      const sceneParams = window.Vectura?.Scene3D?.Params;
      if (sceneParams && typeof sceneParams.migrateScene === 'function') {
        const migrated = sceneParams.migrateScene(sanitized);
        // W-10d-2 (Contract A) — the leaf load channel. Only object3d /
        // booleanGroup3d carry a leaf `.style` this write-back can key on
        // (a sceneGroup3d monolith's styleTable is migrated separately by
        // sanitizeSceneParams -> normalizeParams's own correlation pass);
        // `writeBackObjectLayerStyle` is a same-reference no-op for
        // everything outside the curated set, so this is safe on all three.
        if (typeof sceneParams.writeBackObjectLayerStyle === 'function') {
          return sceneParams.writeBackObjectLayerStyle(migrated);
        }
        return migrated;
      }
    }
    return sanitized;
  };

  // Deep-clone params for history/serialization, but SHARE the (immutable,
  // potentially large — up to ~12k faces) imported STL mesh by reference rather
  // than JSON-deep-copying it into every undo snapshot. `importedMesh` is only
  // ever replaced wholesale on re-import, never mutated in place, so sharing the
  // reference is safe and avoids hundreds of KB of JSON churn per interaction.
  // JSON.stringify on save still follows the reference, so .vectura round-trips.
  //
  // CONTRACT E (3D Scene Studio): `params.assets` — the scene3d content-hashed
  // asset table — gets the same ref-skip treatment: history snapshots and
  // duplicates clone references, never mesh blobs (spec A-11/A-16).
  //
  // The mesh lives at TWO depths and both must be skipped. A topoform/polyhedron
  // layer keeps it at `params.importedMesh`, but a scene object3d child — what
  // 3D model import and Convert-to-Scene produce — nests its primitive bag one
  // level down, at `params.params.importedMesh`. Skipping only the top level let
  // a 40k-face import deep-clone 4.84 MB into EVERY undo snapshot (×20 history
  // slots, re-cloned on every interaction).
  const cloneLayerParams = (params) => {
    if (!params || typeof params !== 'object') return {};
    const mesh = params.importedMesh;
    const assets = params.assets;
    const nested = params.params;
    const nestedMesh = (nested && typeof nested === 'object') ? nested.importedMesh : null;
    const skipMesh = Boolean(mesh) && typeof mesh === 'object';
    const skipAssets = Boolean(assets) && typeof assets === 'object';
    const skipNested = Boolean(nestedMesh) && typeof nestedMesh === 'object';
    if (!skipMesh && !skipAssets && !skipNested) return JSON.parse(JSON.stringify(params));
    const shallow = { ...params };
    if (skipMesh) shallow.importedMesh = null;
    if (skipAssets) shallow.assets = null;
    if (skipNested) shallow.params = { ...nested, importedMesh: null };
    const rest = JSON.parse(JSON.stringify(shallow));
    if (skipMesh) rest.importedMesh = mesh;
    if (skipAssets) rest.assets = assets;
    if (skipNested && rest.params) rest.params.importedMesh = nestedMesh;
    return rest;
  };
  const cloneParamStates = (states) => {
    if (!states || typeof states !== 'object') return {};
    const out = {};
    for (const key of Object.keys(states)) out[key] = cloneLayerParams(states[key]);
    return out;
  };

  const generateId = () => {
    if (typeof crypto !== 'undefined' && crypto.randomUUID) {
      return crypto.randomUUID();
    }
    return generateId() + generateId();
  };

  // Scene-tree Increment C — the params bag a fresh object3d child is born
  // with. There used to be a copy of this table here, a second in the panel
  // (PRIMITIVES.defaults()) and a THIRD in Scene3D.Params (the swap reset), and
  // the three disagreed for 8 of 10 primitives. There is now exactly one:
  // Scene3D.Params.PRIMITIVE_CREATE_DEFAULTS. Resolved lazily so engine.js
  // survives any script-order shuffle around src/core/scene3d/params.js.
  const sceneParams = () => (window.Vectura && window.Vectura.Scene3D && window.Vectura.Scene3D.Params) || null;
  const objectPrimitiveDefaults = (primitive) => {
    const P = sceneParams();
    const table = P && P.PRIMITIVE_CREATE_DEFAULTS;
    return (table && table[primitive]) ? { ...table[primitive] } : null;
  };

  // Scene-tree naming. Objects are named by SHAPE ("Sphere 1", "Box 2"), lights
  // by type ("Sun 1", "Point 2"), boolean groups by operation ("Union 1"), each
  // with its own per-scene counter. A name is "automatic" while it still has the
  // generated "<Label> <n>" form, which is how a later shape / operation change
  // knows it may rename; a name the user typed (or any legacy "Object 02") never
  // matches the label being replaced, so it is left alone.
  const kindLabel = (key) => String(key || 'Object')
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .replace(/^./, (c) => c.toUpperCase());
  const BOOLEAN_OP_LABEL = { union: 'Union', subtract: 'Subtract', intersect: 'Intersect' };
  const escapeRegExp = (t) => String(t).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const isAutoName = (name, label) => typeof name === 'string'
    && new RegExp(`^${escapeRegExp(label)} \\d+$`).test(name);

  // Local-space extents of an object3d leaf AFTER its own scale (rotation is
  // ignored; a rotated object is treated by its bounding sphere where it
  // matters). Used for spawn placement and the default boolean roles. Null when
  // the shape cannot be meshed, so every caller has a plain fallback.
  const objectExtents = (layer) => {
    const P = layer && layer.params;
    if (!P) return null;
    const Scene = window.Vectura && window.Vectura.Scene3D && window.Vectura.Scene3D.Scene;
    if (!Scene || typeof Scene.buildPrimitiveMesh !== 'function') return null;
    let mesh = null;
    try { mesh = Scene.buildPrimitiveMesh({ primitive: P.primitive || 'box', params: P.params || {} }, 1); } catch (_) { mesh = null; }
    const verts = mesh && mesh.vertices;
    if (!Array.isArray(verts) || !verts.length) return null;
    const t = P.transform || {};
    const uni = Number.isFinite(t.scale) ? t.scale : 1;
    const sc = { x: Number.isFinite(t.sx) ? t.sx : uni, y: Number.isFinite(t.sy) ? t.sy : uni, z: Number.isFinite(t.sz) ? t.sz : uni };
    const min = { x: Infinity, y: Infinity, z: Infinity };
    const max = { x: -Infinity, y: -Infinity, z: -Infinity };
    verts.forEach((v) => {
      ['x', 'y', 'z'].forEach((k) => {
        const c = (Number(v[k]) || 0) * sc[k];
        if (c < min[k]) min[k] = c;
        if (c > max[k]) max[k] = c;
      });
    });
    return { min, max };
  };
  // Shared default-role rule: the largest operand (bounding volume; ties keep
  // list order) is the Solid, every other operand a Hole.
  const assignRolesBySize = (operands) => {
    let solidIdx = 0;
    let bestVol = -1;
    operands.forEach((op, i) => {
      const vol = extentsVolume(objectExtents(op));
      if (vol > bestVol * (1 + 1e-6)) { bestVol = vol; solidIdx = i; }
    });
    operands.forEach((op, i) => { op.params.role = i === solidIdx ? 'solid' : 'hole'; });
  };
  const extentsVolume = (e) => (e ? Math.max(0, e.max.x - e.min.x) * Math.max(0, e.max.y - e.min.y) * Math.max(0, e.max.z - e.min.z) : 0);

  // Line-finish creation seed — a NEW object with a rounded contour is born with
  // Border Curves (`params.curves`) and Fill Curves (`style.params.fillCurves`)
  // ON. Both are otherwise opt-in, and both resolve "absent ⇒ off" in
  // _applySceneCurveFinish; those fallbacks stay put, because they are how every
  // already-saved document is read. Materializing the default at CREATION is
  // what makes "only newly created objects are affected" true by construction —
  // no sceneVersion migration, and a `.vectura` that never wrote these keys
  // still renders byte-identically.
  //
  // `Scene3D.Params.hasRoundedContour` is the one gate (CURVED_FILL_PRIMITIVES
  // minus the flat-faced charts), read live so the engine and the panel can
  // never disagree about what a rounded shape is.
  //
  // INVARIANT: the two keys exist exactly while the primitive is rounded.
  //   faceted → rounded   seed both ON   (a fresh add, or a swap that gains a
  //                                       rounded contour)
  //   rounded → faceted   REMOVE both    (a cube must never be fitted; on a
  //                                       STANDALONE object3d leaf a stale
  //                                       `curves:true` would also drive the
  //                                       generic layer curve stage)
  //   rounded → rounded   LEAVE ALONE    (an explicit user Off survives the
  //                                       swap — the seed is a default, not a
  //                                       re-imposition)
  // `prevPrimitive` is undefined on a fresh create, which reads as "was not
  // rounded" and therefore seeds.
  const seedLineFinishDefaults = (layerParams, primitive, prevPrimitive) => {
    const P = sceneParams();
    if (!P || typeof P.hasRoundedContour !== 'function' || !layerParams) return;
    const now = P.hasRoundedContour(primitive);
    const before = P.hasRoundedContour(prevPrimitive);
    if (now === before) return;
    const style = layerParams.style && typeof layerParams.style === 'object' ? layerParams.style : null;
    const styleParams = style && style.params && typeof style.params === 'object' ? style.params : null;
    if (now) {
      const seed = P.LINE_FINISH_CREATE_DEFAULTS || { curves: true, fillCurves: true };
      layerParams.curves = seed.curves;
      if (styleParams) styleParams.fillCurves = seed.fillCurves;
      return;
    }
    delete layerParams.curves;
    if (styleParams) delete styleParams.fillCurves;
  };

  // 3D model import — the on-ground size a freshly imported OBJ/STL mesh gets.
  // The mesh is unit-normalised (longest half-extent = 1) and `radius` scales it
  // back up; 40 puts it in the same size class as the default `box` primitive
  // (sx 40) so it lands clearly visible on the ground.
  const IMPORT_MESH_RADIUS = 40;

  // 3D model import — SHARED face budget. Both import paths funnel through
  // buildImportedMeshParams, so capping HERE covers OBJ and STL alike (a mesh
  // from StlParser.parse is already ≤ MAX_FACES, so the cap is a no-op for it and
  // the STL/convert geometry is bit-for-bit unchanged). Without a cap an OBJ was
  // stored whole: real downloads run 50k–500k tris, and a 40k-face unwelded mesh
  // took 3.6 MINUTES of synchronous compose before the tab responded again.
  // Reuses StlParser.downsample — one impl. Falls back to the mesh untouched if
  // the STL module has not loaded (legacy load orders / headless harnesses).
  const capMeshFaces = (mesh) => {
    const helper = window.Vectura?.StlParser;
    if (!helper || typeof helper.downsample !== 'function') return mesh;
    return helper.downsample(mesh);
  };

  // 3D model import — SHARED wrap/normalize helper. Mirrors Convert-to-Scene's
  // unit-normalisation (engine.convertAlgoToScene): centre the mesh on its
  // bounding-box midpoint, divide by the max hypot-from-centre so the unit verts
  // sit in a unit sphere, and let `radius` carry the real on-screen size — the
  // scene's createSolidMesh importedMesh branch multiplies the unit verts back by
  // `radius`. Convert assumes an already-centred baked mesh; an imported mesh may
  // be anywhere, so this variant centres first. Returns the object3d `solid`
  // params bag ({ solidType:'importedMesh', importedMesh:{vertices,faces}, radius })
  // or null for an empty/invalid mesh.
  const buildImportedMeshParams = (mesh, targetRadius) => {
    if (!mesh || !Array.isArray(mesh.vertices) || !mesh.vertices.length
      || !Array.isArray(mesh.faces) || !mesh.faces.length) return null;
    // Cap first, so the bbox/normalisation below describe exactly the geometry
    // that will be stored and drawn (downsample also prunes orphan vertices).
    const capped = capMeshFaces(mesh);
    const fin = (val) => (Number.isFinite(Number(val)) ? Number(val) : 0);
    let minX = Infinity, minY = Infinity, minZ = Infinity;
    let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
    capped.vertices.forEach((vt) => {
      const x = fin(vt.x), y = fin(vt.y), z = fin(vt.z);
      if (x < minX) minX = x; if (x > maxX) maxX = x;
      if (y < minY) minY = y; if (y > maxY) maxY = y;
      if (z < minZ) minZ = z; if (z > maxZ) maxZ = z;
    });
    const cx = (minX + maxX) / 2, cy = (minY + maxY) / 2, cz = (minZ + maxZ) / 2;
    let maxExtent = 0;
    capped.vertices.forEach((vt) => {
      const d = Math.hypot(fin(vt.x) - cx, fin(vt.y) - cy, fin(vt.z) - cz);
      if (d > maxExtent) maxExtent = d;
    });
    const k = maxExtent > 1e-6 ? 1 / maxExtent : 1;
    const unit = capped.vertices.map((vt) => ({
      x: Math.round((fin(vt.x) - cx) * k * 10000) / 10000,
      y: Math.round((fin(vt.y) - cy) * k * 10000) / 10000,
      z: Math.round((fin(vt.z) - cz) * k * 10000) / 10000,
    }));
    return {
      solidType: 'importedMesh',
      importedMesh: { vertices: unit, faces: capped.faces.map((f) => f.slice()) },
      radius: Number.isFinite(targetRadius) && targetRadius > 0 ? targetRadius : IMPORT_MESH_RADIUS,
    };
  };

  // 3D model import — keep an imported mesh RESTING on the ground across size
  // changes. importMeshAsScene lifts a fresh mesh by its post-scale drop below
  // the mesh centre (base at y=0, the convention defaults.js:2076-2080 states for
  // the scene box), but that lift used to be baked ONCE at import time — so the
  // first Radius or Scale drag left the object half-buried or floating.
  //
  // `transform.groundLift` records the lift currently folded into `transform.y`.
  // This recomputes it from the CURRENT radius + vertical scale and applies only
  // the DELTA, so a user's own vertical offset (shift-drag, drop-to-ground)
  // rides along instead of being overwritten. Object ROTATION is deliberately
  // outside the lift — the import-time value did not include it either, so a
  // freshly imported mesh's transform is bit-for-bit what it was before.
  // A no-op for every object without the marker (all pre-existing scenes).
  const syncGroundRest = (layer) => {
    const t = layer && layer.params && layer.params.transform;
    if (!t || !Number.isFinite(t.groundLift)) return;
    const solid = layer.params.params;
    const mesh = (solid && solid.solidType === 'importedMesh') ? solid.importedMesh : null;
    const verts = (mesh && Array.isArray(mesh.vertices)) ? mesh.vertices : null;
    if (!verts || !verts.length) return;
    let minY = 0;
    for (let i = 0; i < verts.length; i += 1) {
      const y = Number(verts[i].y);
      if (Number.isFinite(y) && y < minY) minY = y;
    }
    const radius = (Number.isFinite(solid.radius) && solid.radius > 0) ? solid.radius : IMPORT_MESH_RADIUS;
    // I23 non-uniform scale: `sy` when present, else the uniform `scale`.
    const scaleY = Number.isFinite(t.sy) ? t.sy : (Number.isFinite(t.scale) ? t.scale : 1);
    const lift = Math.round(-minY * radius * scaleY * 1000) / 1000;
    if (lift === t.groundLift) return;
    t.y = Math.round(((Number(t.y) || 0) + lift - t.groundLift) * 1000) / 1000;
    t.groundLift = lift;
  };

  // Scene-tree Increment E — per-type light seeds for addLightToScene. Mirrors
  // the scene3d panel's seedLight + Scene3D.Params.normalizeLight defaults so a
  // freshly added light child is valid before the next compose. The `id` is set
  // to the child LAYER id at compose time (identity contract) — omitted here.
  const SCENE_LIGHT_SEED = {
    // v7: the front illustration key (lockstep with ALGO_DEFAULTS.sceneLight3d).
    directional: { type: 'directional', azimuth: 330, elevation: 40, intensity: 1, castShadows: true },
    point: { type: 'point', position: { x: 120, y: 200, z: 120 }, range: 400, intensity: 1, castShadows: true },
    spot: {
      type: 'spot', position: { x: 120, y: 200, z: 120 }, target: { x: 0, y: 0, z: 0 },
      range: 400, coneAngle: 30, penumbra: 8, intensity: 1, castShadows: true,
    },
    area: { type: 'area', position: { x: 120, y: 200, z: 120 }, size: 120, samples: 6, intensity: 1, castShadows: true },
    ambient: { type: 'ambient', intensity: 0.3, castShadows: false },
  };

  // ── Stroke style model (STR-1) ─────────────────────────────────────────────
  // Import-side sanitizers for the per-layer stroke fields. Prefer the shared
  // config vocabulary (src/config/stroke-options.js); fall back to equivalent
  // local rules so legacy load orders and headless tests stay safe.
  const strokeStyleConfig = () => window.Vectura?.STROKE_STYLE || null;
  const sanitizeLineJoin = (value, fallback) =>
    (['miter', 'round', 'bevel'].includes(value) ? value : (fallback || 'round'));
  const sanitizeMiterLimit = (value, fallback) => {
    const num = Number(value);
    if (!Number.isFinite(num)) return Number.isFinite(fallback) ? fallback : 10;
    return Math.max(1, Math.min(100, num));
  };
  const sanitizeStrokeAlign = (value, fallback) =>
    (['center', 'inside', 'outside'].includes(value) ? value : (fallback || 'center'));
  const sanitizeDashBag = (value) => {
    const cfg = strokeStyleConfig();
    if (cfg?.sanitizeDash) return cfg.sanitizeDash(value);
    if (!value || typeof value !== 'object') return { enabled: false, pattern: [] };
    const pattern = (Array.isArray(value.pattern) ? value.pattern : [])
      .map((entry) => Number(entry))
      .filter((entry) => Number.isFinite(entry) && entry >= 0)
      .slice(0, 6);
    return { enabled: Boolean(value.enabled), pattern };
  };

  // ── Align Stroke (STR-4) ───────────────────────────────────────────────────
  // Display-geometry transform for layer.strokeAlign 'inside' / 'outside':
  // offset every CLOSED path's centerline by ±strokeWidth/2 along the path
  // normal, so the drawn ink sits fully inside / outside the source boundary.
  // Runs inside computeLayerEffectiveGeometry (recomputed on commit, never
  // per-frame) and always re-derives from the source paths — lossless.
  //
  // Machinery: GeometryUtils.miterOffsetClosedRing — the robust closed-outline
  // concentric-band engine (winding-agnostic true miter offset with round
  // needle-corner resolution). Deliberately NOT the parallel-pass thickenPaths,
  // whose inward offsets are collapse-prone (repo memory).
  //
  // Gating (in-lane decision, spec STR-4): open paths stay centered; a
  // degenerate or winding-inverted offset (stroke consumed the shape) falls
  // back to the centered geometry for that path.
  const ringSignedArea2 = (points) => {
    let area2 = 0;
    for (let i = 0, n = points.length; i < n; i += 1) {
      const a = points[i];
      const b = points[(i + 1) % n];
      area2 += a.x * b.y - b.x * a.y;
    }
    return area2;
  };

  const applyStrokeAlignToPaths = (layer, paths) => {
    const align = layer?.strokeAlign;
    if (align !== 'inside' && align !== 'outside') return paths;
    const width = Number(layer.strokeWidth);
    if (!Number.isFinite(width) || width <= 0 || !Array.isArray(paths)) return paths;
    const GU = window.Vectura?.GeometryUtils || {};
    const OU = window.Vectura?.OptimizationUtils || {};
    if (typeof GU.miterOffsetClosedRing !== 'function') return paths;
    const delta = (align === 'outside' ? 1 : -1) * (width / 2);
    const miterLimit = Number.isFinite(layer.miterLimit) && layer.miterLimit > 1 ? layer.miterLimit : 10;
    const smoothedLayer = Boolean(layer.params?.curves);
    const isClosed = (path) => {
      if (path?.meta?.closed === true) return true;
      if (typeof OU.isClosedPath === 'function') return OU.isClosedPath(path);
      if (!Array.isArray(path) || path.length < 3) return false;
      const dx = path[0].x - path[path.length - 1].x;
      const dy = path[0].y - path[path.length - 1].y;
      return dx * dx + dy * dy < 1e-6;
    };

    return paths.map((path) => {
      if (!Array.isArray(path)) return path;
      const meta = path.meta || {};
      // Parametric circles/ellipses (empty point list + kind meta) offset
      // exactly: adjust the radius by ±weight/2.
      if (meta.kind === 'circle') {
        const nextMeta = { ...meta };
        const rx = (nextMeta.rx ?? nextMeta.r ?? 0) + delta;
        const ry = (nextMeta.ry ?? nextMeta.r ?? nextMeta.rx ?? 0) + delta;
        if (rx <= 0 || ry <= 0) return path; // consumed → keep centered
        if (nextMeta.r !== undefined && nextMeta.rx === undefined && nextMeta.ry === undefined) {
          nextMeta.r = nextMeta.r + delta;
        } else {
          if (nextMeta.rx !== undefined) nextMeta.rx = rx;
          if (nextMeta.ry !== undefined) nextMeta.ry = ry;
          if (nextMeta.r !== undefined) nextMeta.r = nextMeta.r + delta;
        }
        const next = path.slice();
        next.meta = nextMeta;
        return next;
      }
      if (path.length < 3 || !isClosed(path)) return path;
      // Curve-smoothed geometry is a sparse control polyline smoothed at
      // render time — offset the FLATTENED curve, not the raw polyline
      // (repo rule: mutations must flatten first).
      const hasHandles = Array.isArray(meta.anchors) && meta.anchors.length >= 2
        && meta.anchors.some((a) => a && (a.in || a.out));
      const shouldFlatten = (smoothedLayer || hasHandles) && typeof GU.flattenSmoothedPath === 'function';
      const source = shouldFlatten ? GU.flattenSmoothedPath(path) : path;
      if (!Array.isArray(source) || source.length < 3) return path;
      const offset = GU.miterOffsetClosedRing(source, delta, { miterLimit, round: true });
      if (!offset || offset.length < 4) return path; // degenerate → keep centered
      // Collapse guard: an inside offset deeper than the shape's inradius
      // inverts the ring. Polygonal swallowtails flip the winding sign; a
      // smooth ring inverted through its own interior keeps the sign but
      // GROWS while shrinking was requested — catch both, render the
      // centered source instead of a phantom.
      const srcArea = ringSignedArea2(source);
      const offArea = ringSignedArea2(offset);
      if (!(Math.abs(offArea) > 0) || Math.sign(offArea) !== Math.sign(srcArea)) return path;
      const shrunk = Math.abs(offArea) < Math.abs(srcArea);
      if (delta < 0 && !shrunk) return path;
      if (delta > 0 && shrunk) return path;
      const nextMeta = { ...((source.meta || path.meta) || {}) };
      // The offset ring is final display geometry — parametric/editing
      // descriptors from the source no longer apply. `baked`, not `straight`:
      // the ring is not made of line segments, it is a flattened CURVE (the
      // source was flattened before offsetting, per the repo rule that mutations
      // flatten first). Both flags mean "render these points verbatim", but only
      // `baked` says why, and conflating the two is what let "this algorithm
      // doesn't do curves" hide inside `straight`.
      delete nextMeta.anchors;
      delete nextMeta.shape;
      nextMeta.baked = true;
      nextMeta.straight = true; // until every consumer reads PathDraw.isVerbatim
      nextMeta.closed = true;
      offset.meta = nextMeta;
      return offset;
    });
  };

  // ── Layer Effects helpers ────────────────────────────────────────────────
  // Bounding box of a path list (circle primitives measured from their meta).
  const fxPathsBBox = (paths) => {
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    (paths || []).forEach((path) => {
      if (!Array.isArray(path)) return;
      const meta = path.meta;
      if (meta && meta.kind === 'circle') {
        const cx = meta.cx ?? meta.x;
        const cy = meta.cy ?? meta.y;
        const rx = meta.rx ?? meta.r;
        const ry = meta.ry ?? meta.r;
        if ([cx, cy, rx, ry].every(Number.isFinite)) {
          minX = Math.min(minX, cx - rx);
          maxX = Math.max(maxX, cx + rx);
          minY = Math.min(minY, cy - ry);
          maxY = Math.max(maxY, cy + ry);
        }
        if (path.length < 3) return;
      }
      for (let i = 0; i < path.length; i += 1) {
        const pt = path[i];
        if (pt.x < minX) minX = pt.x;
        if (pt.x > maxX) maxX = pt.x;
        if (pt.y < minY) minY = pt.y;
        if (pt.y > maxY) maxY = pt.y;
      }
    });
    if (!Number.isFinite(minX)) return null;
    return { minX, minY, maxX, maxY };
  };
  const fxBBoxObj = (b) => {
    const w = b.maxX - b.minX;
    const h = b.maxY - b.minY;
    return { minX: b.minX, minY: b.minY, maxX: b.maxX, maxY: b.maxY, cx: b.minX + w / 2, cy: b.minY + h / 2, w, h };
  };
  // D6: every owner's context comes from BASE (pre-effect) geometry.
  const fxContextFromBBox = (b, pageAnchor, docBounds, extra = {}) => {
    const bbox = fxBBoxObj(b);
    return {
      anchor: { x: bbox.cx, y: bbox.cy },
      bbox,
      R: Math.hypot(bbox.w, bbox.h) / 2,
      pageAnchor,
      docBounds,
      ...extra,
    };
  };
  // Inverse of buildParamPostTransform (scale → rotate about origin, then translate).
  const fxInverseTransform = (p, origin) => {
    const rot = ((p.rotation ?? 0) * Math.PI) / 180;
    const cosR = Math.cos(rot);
    const sinR = Math.sin(rot);
    const sx = p.scaleX || 1;
    const sy = p.scaleY || 1;
    const posX = p.posX ?? 0;
    const posY = p.posY ?? 0;
    return (pt) => {
      const x = pt.x - origin.x - posX;
      const y = pt.y - origin.y - posY;
      const ux = x * cosR + y * sinR;
      const uy = -x * sinR + y * cosR;
      return { x: ux / sx + origin.x, y: uy / sy + origin.y };
    };
  };
  const transformCircleBounds = (meta, transform) => {
    const c = transform({ x: meta.cx ?? meta.x, y: meta.cy ?? meta.y });
    const r = Math.max(meta.rx ?? meta.r ?? 0, meta.ry ?? meta.r ?? 0);
    return { cx: c.x, cy: c.y, rx: r, ry: r };
  };
  const FX_PRIMED = { primed: true };
  const fxHasActive = (owner) =>
    Boolean(owner && owner.effectsEnabled !== false && Array.isArray(owner.effects)
      && owner.effects.some((e) => e && e.enabled !== false));
  const cloneEffectList = (list) => {
    const E = window.Vectura && window.Vectura.Effects;
    if (E && E.clone) return E.clone(list, { newIds: false });
    return JSON.parse(JSON.stringify(list || []));
  };

  class VectorEngine {
    constructor() {
      this.layers = [];
      this.activeLayerId = null;
      this._layerCounter = 0;
      this.profileKey = SETTINGS.paperSize || 'a4';
      this.currentProfile = this.resolveProfile();
      this.onLayerRemoved = null;
      // Layer Effects: runtime-only switch (not serialized, not in undo).
      this.effectsHidden = false;
      this.onSceneInkReady = null; // (group) => void: a worker bake settle installed ink (the app redraws)
      this.sceneBakeClient = null; // the worker client of the preview bake settles (lazy ComposeClient.create(); tests inject)
      // NEW-3 — per scene group: { key, fn, paths } of the last FULL compose.
      // A WeakMap so a removed group (or an undo-restored copy) drops its entry.
      this._sceneComposeMemo = new WeakMap();
      // Diagnostics for tests / perf harnesses: real composes vs memo hits.
      this.sceneComposeStats = { composes: 0, hits: 0, warps: 0, lastTier: null, spinInstalls: 0, bakeHolds: 0, bakeSettles: 0 };
    }

    // Announce every removed layer id to the host (e.g. the on-canvas text
    // editor tears down its session if the edited layer is gone). Fired for the
    // full removal set — target AND cascade descendants — never just the top id.
    _announceRemoval(ids) {
      if (typeof this.onLayerRemoved !== 'function') return;
      for (const rid of ids) {
        try { this.onLayerRemoved(rid); } catch (_) { /* host hook must not block removal */ }
      }
    }

    addLayer(type = 'wavetable') {
      // A retired type (Pendula, Lissajous) resolves to its replacement; Lissajous keeps its old look
      // by mapping the retired defaults through the migration.
      const legacyType = type;
      const legacyMap = window.Vectura?.LEGACY_TYPE_MAP || {};
      if (Object.prototype.hasOwnProperty.call(legacyMap, type)) type = legacyMap[type];
      type = resolveDrawableLayerType(type, 'wavetable');
      // Scene-tree Increment D — the "3D Scene" Add-Layer entry now creates a
      // scene TREE (a scene group seeded with one default object3d child), not a
      // monolith. The monolith shape survives ONLY as a load-time form for saved
      // docs (B's inline-union renders it byte-identically); new scenes are trees.
      if (type === 'scene3d') return this.addSceneTree();
      const id = generateId();
      SETTINGS.globalLayerCount = ++this._layerCounter;
      const num = String(this._layerCounter).padStart(2, '0');
      const defaults = ALGO_DEFAULTS && ALGO_DEFAULTS[type];
      const prettyType = defaults && defaults.label ? defaults.label : type.charAt(0).toUpperCase() + type.slice(1);
      const name = `${prettyType} ${num}`;
      const layer = new Layer(id, type, name);
      if (legacyType === 'lissajous' && window.Vectura?.HarmonographMigrations) {
        const mapped = window.Vectura.HarmonographMigrations.lissajousToHarmonograph({}, this.currentProfile);
        ['seed', 'posX', 'posY', 'scaleX', 'scaleY', 'rotation'].forEach((k) => { mapped[k] = layer.params[k]; });
        layer.params = mapped;
      }
      this.layers.push(layer);
      this.activeLayerId = id;
      this.generate(id);
      return id;
    }

    addShapeLayer(name, paths) {
      const id = generateId();
      SETTINGS.globalLayerCount = ++this._layerCounter;
      const layer = new Layer(id, 'shape', name || `Shape ${String(this._layerCounter).padStart(2, '0')}`);
      layer.sourcePaths = clonePaths(paths || []);
      layer.params.seed = 0;
      layer.params.posX = 0;
      layer.params.posY = 0;
      layer.params.scaleX = 1;
      layer.params.scaleY = 1;
      layer.params.rotation = 0;
      layer.params.curves = false;
      layer.params.smoothing = 0;
      layer.params.simplify = 0;
      this.layers.push(layer);
      this.activeLayerId = id;
      this.generate(id);
      return id;
    }

    addModifierLayer(type = 'mirror') {
      const id = generateId();
      SETTINGS.globalLayerCount = ++this._layerCounter;
      const num = String(this._layerCounter).padStart(2, '0');
      const prettyType = type.charAt(0).toUpperCase() + type.slice(1);
      const layer = new Layer(id, 'group', `${prettyType} Modifier ${num}`);
      layer.isGroup = true;
      layer.containerRole = 'modifier';
      layer.groupType = 'modifier';
      layer.groupCollapsed = false;
      layer.visible = true;
      layer.modifier = type === 'mirror'
        ? createModifierState(type, { mirrors: [createMirrorLine(0)] })
        : createModifierState(type);
      this.layers.push(layer);
      this.activeLayerId = id;
      this.computeAllDisplayGeometry();
      return id;
    }

    // ── Scene-tree Increment C — scene-group tree construction ───────────────
    // A scene GROUP is a scene3d layer flagged with the three container
    // invariants Increment B's compositor gates on (type 'scene3d', isGroup,
    // containerRole 'scene'). Mirrors addModifierLayer. Its inline (monolith)
    // objects/groups arrays start EMPTY so the descendant object3d /
    // booleanGroup3d child layers are the single source of truth; the scene
    // envelope (camera / lights / tone / shadow / ground / backdrop /
    // styleTable.scene) is kept from the scene3d factory defaults.
    addSceneGroup() {
      const id = generateId();
      SETTINGS.globalLayerCount = ++this._layerCounter;
      const num = String(this._layerCounter).padStart(2, '0');
      const layer = new Layer(id, 'scene3d', `3D Scene ${num}`);
      this._initSceneGroupLayer(layer);
      this.layers.push(layer);
      this.activeLayerId = id;
      this.computeAllDisplayGeometry();
      return id;
    }

    // Stamp the three scene-container invariants onto a scene3d layer and empty
    // its inline scene graph. Shared by addSceneGroup (a brand-new layer) and
    // convertLayerToSceneTree (an existing layer swapped to Scene 3D) so both
    // paths produce the identical group.
    _initSceneGroupLayer(layer) {
      layer.isGroup = true;
      layer.containerRole = 'scene';
      layer.groupType = 'scene';
      layer.groupCollapsed = false;
      layer.visible = true;
      // Empty the inline scene graph — child layers provide objects/groups.
      layer.params.objects = [];
      layer.params.groups = [];
      const st = (layer.params.styleTable && typeof layer.params.styleTable === 'object')
        ? layer.params.styleTable : {};
      layer.params.styleTable = {
        scene: st.scene || { penId: null, mapper: 'wireframe', params: {} },
        byObject: {},
        byFace: {},
      };
      return layer;
    }

    // Scene-tree Increment D — the user-facing CREATION entry. Build a whole
    // scene TREE in one gesture: a scene group + ONE default object3d child (a
    // sphere). Returns the SCENE GROUP id (the group is what "Add Layer → 3D
    // Scene" adds), and leaves the group active so the panel shows scene controls.
    addSceneTree() {
      const groupId = this.addSceneGroup();
      this._seedSceneTreeChildren(groupId);
      return groupId;
    }

    // Seed an (empty) scene group with the default tree children. Returns the id
    // of the seeded object3d child (null if it could not be built). Shared by
    // addSceneTree and convertLayerToSceneTree.
    _seedSceneTreeChildren(groupId) {
      // Scene-tree Increment E — the whole scene reads as ONE tree: a default
      // object, the sun (a directional light child) and the ground child. Empty
      // the group's inline lights + pre-set inline ground OFF so the CHILDREN are
      // the single source of truth (deleting the ground child turns it off; the
      // sun child owns the light).
      const grp = this.getLayerById(groupId);
      if (grp && grp.params) {
        grp.params.lights = [];
        grp.params.ground = { enabled: false };
      }
      // The seed object is a SPHERE, matching ALGO_DEFAULTS.object3d. A box under
      // the (former) wireframe default emitted nine straight edges and no surface
      // ink at all, so a freshly dropped scene read as an empty cube outline; a
      // hatched sphere shows the light/tone pipeline the instant it appears.
      const seedPrimitive = (ALGO_DEFAULTS && ALGO_DEFAULTS.object3d && ALGO_DEFAULTS.object3d.primitive) || 'box';
      const objectId = this.addObjectToScene(groupId, seedPrimitive);
      // Rest the seed sphere ON the ground (centre at y = radius). The shared
      // object3d transform seed is a fixed y = 20, which only lands on the ground
      // for a 40 mm box / a radius-20 sphere — the add-shelf create defaults give
      // a fresh sphere radius 25, so pin the height off the bag that was actually
      // built rather than trusting the literal.
      const seeded = objectId ? this.getLayerById(objectId) : null;
      if (seeded && seeded.params && seeded.params.transform) {
        const radius = Number(seeded.params.params && seeded.params.params.radius);
        if (Number.isFinite(radius) && radius > 0) seeded.params.transform.y = radius;
      }
      this.addLightToScene(groupId, 'directional');
      this.addGroundToScene(groupId);
      this.activeLayerId = groupId;
      this.computeAllDisplayGeometry();
      return objectId;
    }

    // Algorithm swap -> Scene 3D. Turn an EXISTING drawable layer into a scene
    // TREE in place, producing exactly what Add Layer -> 3D Scene produces: the
    // layer keeps its id / parent / z-order but becomes the scene GROUP (factory
    // params, random seed + seedMode via a throwaway Layer, "3D Scene NN" name),
    // seeded with object3d + sceneLight3d + sceneGround3d children via the shared
    // _seedSceneTreeChildren. The source layer's pen migrates onto the object
    // child (convertAlgoToScene's adoption pattern). Returns { ok, groupId,
    // childId } or { ok:false, reason }. Undo is the caller's responsibility
    // (push history before calling).
    convertLayerToSceneTree(layerId) {
      const layer = this.getLayerById(layerId);
      if (!layer) return { ok: false, reason: 'not-found' };
      if (layer.isGroup || layer.type === 'object3d' || layer.type === 'sceneLight3d' || layer.type === 'sceneGround3d') {
        return { ok: false, reason: 'unsupported' };
      }
      const src = { penId: layer.penId, color: layer.color, strokeWidth: layer.strokeWidth };
      SETTINGS.globalLayerCount = ++this._layerCounter;
      const num = String(this._layerCounter).padStart(2, '0');
      // A throwaway Layer supplies exactly what a fresh scene layer is born with
      // (factory params, random seed, seedMode, transform reset, default pen).
      const fresh = new Layer(layer.id, 'scene3d', `3D Scene ${num}`);
      layer.type = 'scene3d';
      layer.name = fresh.name;
      layer.params = fresh.params;
      layer.penId = fresh.penId;
      layer.color = fresh.color;
      layer.strokeWidth = fresh.strokeWidth;
      layer.origin = fresh.origin;
      layer.divisions = fresh.divisions;
      layer.sourcePaths = null;
      if (layer.paramStates && typeof layer.paramStates === 'object') delete layer.paramStates.scene3d;
      this._initSceneGroupLayer(layer);
      const childId = this._seedSceneTreeChildren(layer.id);
      const child = childId ? this.getLayerById(childId) : null;
      if (child) {
        if (src.penId) child.penId = src.penId;
        if (typeof src.color === 'string') child.color = src.color;
        if (Number.isFinite(src.strokeWidth)) child.strokeWidth = src.strokeWidth;
        if (src.penId && child.params && child.params.style && child.penId !== fresh.penId) {
          child.params.style.penId = src.penId;
        }
      }
      this.activeLayerId = layer.id;
      this.computeAllDisplayGeometry();
      return { ok: true, groupId: layer.id, childId };
    }

    // Convert-to-Scene (I1) — turn a STANDALONE polyhedron/topoform layer into a
    // scene TREE so the shared compositor lights/occludes/shadows it. The family
    // generator bakes a FULLY-BUILT (deformed) index mesh; it rides the existing
    // solid/importedMesh object3d path (no new mesh plumbing). A new scene group
    // holds ONE object3d child carrying the mesh, plus a seeded light + ground so
    // it lights immediately; the source layer's pen/style migrates onto the child
    // (expandMonolithToTree's adoption pattern); the standalone view angles map
    // onto the scene camera so the object faces the same way. Returns
    // { ok:true, groupId, childId } on success, or { ok:false, reason[, message] }
    // — 'unsupported' (wrong layer type), 'empty' (no mesh), or 'contours' (the
    // topoform depth-slice mode has no scene analog yet, so it BLOCKS with a
    // user-facing message rather than bake a look-destroying surface). Undo is
    // the caller's responsibility (push history before calling).
    convertAlgoToScene(layerId) {
      const src = this.getLayerById(layerId);
      if (!src) return { ok: false, reason: 'not-found' };
      const type = src.type;
      if (type !== 'polyhedron' && type !== 'topoform') return { ok: false, reason: 'unsupported' };
      const p = (src.params && typeof src.params === 'object') ? src.params : {};
      const fin = (val, dflt) => (Number.isFinite(Number(val)) ? Number(val) : dflt);

      // Topoform contours (the default render mode) converts to a LIVE chart
      // object styled with the depth-slice `contourSlice` mapper (CtS I5): the
      // compositor slices the mesh with parallel planes and lights/occludes the
      // cross-sections. The surface mesh bakes exactly as wireframe/triangleMesh
      // do (I4 live chart, or the importedMesh fallback for cube/stlMesh); only
      // the child style differs. See the style override below.
      const topoContours = type === 'topoform' && (p.renderMode || 'contours') === 'contours';

      const algo = Algorithms && Algorithms[type];
      if (!algo || typeof algo.bakeMesh !== 'function') return { ok: false, reason: 'no-baker' };
      const baked = algo.bakeMesh(p) || { vertices: [], faces: [] };
      if (!Array.isArray(baked.vertices) || !baked.vertices.length
        || !Array.isArray(baked.faces) || !baked.faces.length) {
        return { ok: false, reason: 'empty' };
      }

      // Convert-to-Scene (I2) — a parametric polyhedron becomes a LIVE `solid`
      // object carrying its solidType + deformer params, so the compositor
      // re-evaluates the deformers (createSolidMesh + applyDeformers) and the
      // object stays fully editable. A parametric topoform rides its own LIVE chart
      // path (I4, below). Only a polyhedron whose source is already an
      // STL/importedMesh, and a topoform whose source has no chart analog
      // (`cube` / `stlMesh`), keep the I1 importedMesh bake (frozen index mesh).
      const liveSolid = type === 'polyhedron' && (p.solidType || 'buckyball') !== 'importedMesh';

      // Convert-to-Scene (I4) — a parametric topoform (renderMode wireframe /
      // triangleMesh) becomes a LIVE object3d of the matching chart primitive, so
      // the compositor re-evaluates Scene3D.Mesh.createTopoformMesh from its
      // sizes/detail instead of freezing an importedMesh. Each topoform sourceMode
      // maps to the object3d primitive whose chart mode matches AND whose sizes
      // read sx/sy/sz independently (so a non-uniform-scaled topoform reproduces
      // exactly): sphere/ellipsoid → `ellipsoid` (chart 'sphere' with true
      // semi-axes), the rest map name-for-name. `cube` has no chart analog
      // (object3d `box` is an 8-vert box, not the welded grid cube) and `stlMesh`
      // is an imported mesh — both keep the I1 importedMesh bake fallback below.
      const TOPOFORM_LIVE_PRIMITIVE = {
        sphere: 'ellipsoid', ellipsoid: 'ellipsoid', cylinder: 'cylinder',
        cone: 'cone', torus: 'torus', torusKnot: 'torusKnot', capsule: 'capsule',
        superellipsoid: 'superellipsoid', pyramid: 'pyramid',
      };
      const topoLivePrim = type === 'topoform'
        ? (TOPOFORM_LIVE_PRIMITIVE[p.sourceMode || 'sphere'] || null) : null;
      const liveTopo = Boolean(topoLivePrim);

      // Resolve topoform's sizes + post-simplify detail EXACTLY as bakeMesh /
      // createPrimitiveMesh do (Math.max(1, scale); detail = round(rawDetail *
      // (1 - simplify*0.65))), so the live chart mesh is byte-identical to the I1
      // bake it replaces. Inert for a polyhedron convert (never read).
      //
      // The `ellipsoid` sourceMode is the one chart with COSMETIC, mode-dependent
      // axis factors (topoSphereEllipsoid: rx=sx*1.18, ry=sy*0.72) that the
      // object3d `ellipsoid` primitive — which runs the plain `sphere` chart with
      // true semi-axes — does NOT apply. Baking those factors into the mapped
      // sizes reproduces topoform's ellipsoid exactly; every other sourceMode maps
      // its sizes through unchanged (the shared Charts builders are mode-agnostic).
      const topoSimplify = Math.min(1, Math.max(0, fin(p.simplifyMesh, 0)));
      const topoRawDetail = Math.min(100, Math.max(4, fin(p.primitiveDetail, 18)));
      const ellipFx = (p.sourceMode === 'ellipsoid') ? 1.18 : 1;
      const ellipFy = (p.sourceMode === 'ellipsoid') ? 0.72 : 1;
      const liveTopoParams = {
        sx: Math.max(1, fin(p.scaleX3d ?? p.primitiveScaleX, 63)) * ellipFx,
        sy: Math.max(1, fin(p.scaleY3d ?? p.primitiveScaleY, 63)) * ellipFy,
        sz: Math.max(1, fin(p.scaleZ3d ?? p.primitiveScaleZ, 63)),
        detail: Math.max(4, Math.round(topoRawDetail * (1 - topoSimplify * 0.65))),
      };

      // Bake path only — normalize to unit max-extent; `radius` carries the real
      // size. The scene's createSolidMesh importedMesh branch multiplies the unit
      // verts back by `radius`, reproducing the baked coordinates exactly.
      //
      // The SAME face budget the import paths enforce (buildImportedMeshParams)
      // applies here: a frozen bake is stored in layer.params exactly like an
      // imported mesh, and a topoform `cube` at full detail bakes ~120k triangles
      // — enough to stall the compositor for minutes. `downsample` returns the
      // mesh object UNTOUCHED when it is already within budget, so every convert
      // that was under the cap (all the parametric ones, and any already-capped
      // STL source) is byte-identical.
      const bakedCapped = capMeshFaces(baked);
      let maxExtent = 0;
      bakedCapped.vertices.forEach((vt) => {
        const d = Math.hypot(fin(vt.x, 0), fin(vt.y, 0), fin(vt.z, 0));
        if (d > maxExtent) maxExtent = d;
      });
      const radius = maxExtent > 1e-6 ? maxExtent : 1;
      const unit = bakedCapped.vertices.map((vt) => ({
        x: fin(vt.x, 0) / radius, y: fin(vt.y, 0) / radius, z: fin(vt.z, 0) / radius,
      }));

      // The LIVE solid params bag: the polyhedron's solidType + parametric size
      // knobs + deformer params, copied straight off the source layer (defaults
      // mirror Scene3D.Mesh.buildSolidBaseMesh / applyVertexEffects). Building the
      // scene mesh from these reproduces bakeMesh(p) exactly, so a converted
      // undeformed solid is geometrically identical to the I1 bake.
      const liveSolidParams = {
        solidType: p.solidType || 'buckyball',
        radius: fin(p.radius, 76),
        sideCount: fin(p.sideCount, 5),
        depth: fin(p.depth, 94),
        frequency: fin(p.frequency, 2),
        taper: fin(p.taper, 55),
        starRatio: fin(p.starRatio, 45),
        expand: fin(p.expand, 100),
        twist: fin(p.twist, 0),
        explode: fin(p.explode, 0),
        extrude: fin(p.extrude, 0),
        shard: fin(p.shard, 0),
      };

      // Standalone view Euler angles → the scene camera, so the converted object
      // faces the same way (the compositor rotates world→camera by these; an
      // identity object transform leaves the mesh matching the standalone view).
      const view = type === 'polyhedron'
        ? { yaw: fin(p.rotate, -18), pitch: fin(p.tilt, 28), roll: fin(p.roll, 0) }
        : { yaw: fin(p.yaw, -28), pitch: fin(p.pitch, 34), roll: fin(p.roll, 0) };

      // New scene group (mirrors addSceneTree's tree seeding) carrying our child.
      const groupId = this.addSceneGroup();
      const group = this.getLayerById(groupId);
      if (group && group.params) {
        group.params.lights = [];
        group.params.ground = { enabled: false };
        const cam = (group.params.camera && typeof group.params.camera === 'object') ? group.params.camera : {};
        group.params.camera = { ...cam, yaw: view.yaw, pitch: view.pitch, roll: view.roll };
      }

      // One object3d child holding the baked mesh. addObjectToScene can't name the
      // 'solid' primitive, so build the child like expandMonolithToTree does.
      const childId = generateId();
      SETTINGS.globalLayerCount = ++this._layerCounter;
      const num = String(this._layerCounter).padStart(2, '0');
      const child = new Layer(childId, 'object3d', src.name ? `${src.name} Mesh` : `Object ${num}`);
      child.parentId = groupId;
      if (liveSolid) {
        child.params.primitive = 'solid';
        child.params.params = liveSolidParams;
      } else if (liveTopo) {
        child.params.primitive = topoLivePrim;
        child.params.params = liveTopoParams;
      } else {
        child.params.primitive = 'solid';
        child.params.params = {
          solidType: 'importedMesh',
          importedMesh: { vertices: unit, faces: bakedCapped.faces.map((f) => f.slice()) },
          radius,
        };
      }
      child.params.transform = { x: 0, y: 0, z: 0, yaw: 0, pitch: 0, roll: 0, scale: 1 };
      child.params.visibility = 'solid';
      child.params.role = 'solid';
      // Migrate the source pen/style onto the child (adoption pattern). A 'hatch'
      // mapper shows the Lambert shading the seeded light casts, matching the
      // pre-I4 (I1) topoform bake — which also used 'hatch' — so the LIVE object
      // reads identically to the frozen bake it replaces.
      //
      // Why NOT the scene 'wireframe' mapper (which would read closer to the
      // standalone topoform's wireframe render): it draws + hidden-line-clips
      // EVERY mesh face edge, which is intractable at the topoform's native
      // density — the default is primitiveDetail 100 (~40k faces): 'wireframe'
      // takes minutes (and hangs the app on convert), while 'hatch' composes the
      // same mesh in ~1.5s. A faithful live wireframe treatment therefore waits on
      // a compositor-perf pass (edge dedup / face-budget); it is NOT an I4 blocker
      // because I1 already shipped topoform-convert as a shaded (hatch) object.
      child.params.style = { penId: src.penId || null, mapper: 'hatch', params: {} };
      // CtS I5 — a converted contours topoform renders as depth-slice
      // cross-sections: the child uses the `contourSlice` mapper, mapping the
      // standalone slicer's controls onto the scene treatment (lineCount →
      // sliceCount, planeRotate/planeTilt → sliceRotate/sliceTilt,
      // contourVisibility → sliceVisibility). The mesh is the same live/baked
      // surface every other mode converts to.
      if (topoContours) {
        child.params.style = {
          penId: src.penId || null,
          mapper: 'contourSlice',
          params: {
            sliceCount: Math.max(2, Math.min(120, Math.round(fin(p.lineCount, 26)))),
            sliceRotate: fin(p.planeRotate, 0),
            sliceTilt: fin(p.planeTilt, 0),
            sliceVisibility: p.contourVisibility === 'fullContour' ? 'fullContour' : 'visibleOnly',
          },
        };
      }
      // A LIVE topoform conversion can land on a rounded chart primitive
      // (ellipsoid / torus / capsule / …), and that object is brand new, so it
      // gets the same line-finish seed the add shelf gives. Runs AFTER the style
      // is assigned above — the seed writes into `style.params`. A baked mesh
      // converts to `solid`, which is faceted and gets nothing.
      seedLineFinishDefaults(child.params, child.params.primitive);
      if (src.penId) child.penId = src.penId;
      if (typeof src.color === 'string') child.color = src.color;
      if (Number.isFinite(src.strokeWidth)) child.strokeWidth = src.strokeWidth;
      this._insertUnderParent(child, groupId);

      // Seed a default light + ground so the converted object lights immediately.
      this.addLightToScene(groupId, 'directional');
      this.addGroundToScene(groupId);

      // Replace the standalone layer with the scene group.
      this.removeLayer(layerId);
      this.activeLayerId = groupId;
      this.computeAllDisplayGeometry();
      return { ok: true, groupId, childId };
    }

    // Walk the parent chain of `layerId` (inclusive) and return the enclosing
    // scene group (scene3d container) id, or null. Used by the 3D-model import to
    // decide whether to drop the mesh into the active scene or start a new one.
    _enclosingSceneGroupId(layerId) {
      let cur = this.getLayerById(layerId);
      let guard = 0;
      while (cur && guard < 512) {
        if (cur.type === 'scene3d' && cur.containerRole === 'scene' && cur.isGroup) return cur.id;
        cur = cur.parentId ? this.getLayerById(cur.parentId) : null;
        guard += 1;
      }
      return null;
    }

    // 3D model import — turn a parsed OBJ/STL mesh ({ vertices:[{x,y,z}],
    // faces:[[i,…]], name? }) into a scene object3d `solid` whose solidType is
    // `importedMesh`, so the shared compositor lights / occludes / shadows it with
    // NO new mesh plumbing (this is the exact object the Convert-to-Scene
    // importedMesh branch produces). Landing rule: if a scene group is active (or
    // the active layer lives inside one), the mesh is ADDED as a child object3d of
    // that scene (addObjectToScene idiom); otherwise a fresh scene TREE is created
    // (group + seeded sun light + ground, convert idiom) so the object lights
    // immediately. Undo is the caller's responsibility (push history first).
    // Returns { ok:true, groupId, childId, addedToExisting } or { ok:false, reason }.
    importMeshAsScene(mesh, name) {
      const solidParams = buildImportedMeshParams(mesh, IMPORT_MESH_RADIUS);
      if (!solidParams) return { ok: false, reason: 'empty' };

      // Land in the active scene when there is one, else build a new tree.
      const existingGroupId = this._enclosingSceneGroupId(this.activeLayerId);
      let groupId = existingGroupId;
      if (!groupId) {
        groupId = this.addSceneGroup();
        const group = this.getLayerById(groupId);
        if (group && group.params) {
          group.params.lights = [];
          group.params.ground = { enabled: false };
        }
      }

      // One object3d child holding the imported mesh (mirrors the convert child).
      const childId = generateId();
      SETTINGS.globalLayerCount = ++this._layerCounter;
      const num = String(this._layerCounter).padStart(2, '0');
      const label = (typeof name === 'string' && name.trim()) ? name.trim() : `Object ${num}`;
      const child = new Layer(childId, 'object3d', label);
      child.parentId = groupId;
      child.params.primitive = 'solid';
      child.params.params = solidParams;
      // Rest the mesh ON the ground, base at y=0. The verts are normalised about
      // the mesh CENTRE and scaled by `radius`, so at transform.y=0 half the
      // object sits below the ground quad (which is at y=0) — an imported cube
      // spanned world Y [-23.1, +23.1]. Lifting by the post-scale drop below the
      // centre matches the convention defaults.js states for the scene box: the
      // cast shadow then pools from the base instead of a small wedge from a
      // half-buried, origin-centred solid.
      let minUnitY = 0;
      solidParams.importedMesh.vertices.forEach((vt) => {
        const y = Number(vt.y);
        if (Number.isFinite(y) && y < minUnitY) minUnitY = y;
      });
      const groundLift = Math.round(-minUnitY * solidParams.radius * 1000) / 1000;
      // `groundLift` records how much of `y` is the ground rest, so syncGroundRest
      // can re-derive it when Radius/Scale changes instead of leaving the object
      // half-buried at the first drag.
      child.params.transform = { x: 0, y: groundLift, z: 0, yaw: 0, pitch: 0, roll: 0, scale: 1, groundLift };
      child.params.visibility = 'solid';
      child.params.role = 'solid';
      child.params.style = { penId: child.penId || null, mapper: 'hatch', params: {} };
      this._insertUnderParent(child, groupId);

      // A fresh scene tree needs its sun + ground; an existing scene already has
      // them (addGroundToScene is a no-op when a ground child is present).
      if (!existingGroupId) {
        this.addLightToScene(groupId, 'directional');
        this.addGroundToScene(groupId);
      }
      const grp = this.getLayerById(groupId);
      if (grp && grp.isGroup) grp.groupCollapsed = false;

      this.activeLayerId = childId;
      this.computeAllDisplayGeometry();
      // `faces` is what was actually STORED (post face-budget); `sourceFaces` is
      // what the file offered, so the caller can tell the user it was reduced.
      return {
        ok: true,
        groupId,
        childId,
        addedToExisting: Boolean(existingGroupId),
        faces: solidParams.importedMesh.faces.length,
        sourceFaces: mesh.faces.length,
        groundLift,
      };
    }

    // Scene-tree Increment D/F — expand a MONOLITH scene3d layer (inline
    // params.objects[] / params.groups[]) IN PLACE into a scene TREE: the layer
    // becomes the scene group; each inline object becomes an object3d child and
    // each inline group a booleanGroup3d child. This is the same decomposition
    // Increment F runs on load, factored here so F can reuse it. Idempotent — a
    // layer that is already a scene group (isGroup) is left untouched.
    //
    // IDENTITY CONTRACT (plan §4): each child LAYER adopts the inline entry's id
    // (objects[i].id / groups[i].id) as its layer id, so meta.sceneTarget.objectId
    // + styleTable keys stay valid. Inline arrays are CLEARED afterward so the
    // compositor collects the children only (no double-union). Returns the scene
    // group id, or null when the layer is not an expandable monolith.
    expandMonolithToTree(monolithId) {
      const group = this.getLayerById(monolithId);
      if (!group || group.type !== 'scene3d' || group.isGroup) return null;
      const Params = window.Vectura?.Scene3D?.Params;
      // Normalize first so ids/styleTable are canonical before we split them out.
      const src = (Params && typeof Params.normalizeParams === 'function')
        ? Params.normalizeParams(group.params) : group.params;
      const objects = Array.isArray(src.objects) ? src.objects : [];
      const groups = Array.isArray(src.groups) ? src.groups : [];
      // Scene-tree Increment E — lights + ground promote to children too.
      const lights = Array.isArray(src.lights) ? src.lights : [];
      const groundEnabled = !src.ground || src.ground.enabled !== false;
      const styleTable = (src.styleTable && typeof src.styleTable === 'object') ? src.styleTable : {};
      const byObject = (styleTable.byObject && typeof styleTable.byObject === 'object') ? styleTable.byObject : {};
      const byFace = (styleTable.byFace && typeof styleTable.byFace === 'object') ? styleTable.byFace : {};
      // Per-object EdgeStyle overrides (incl. the X-ray fold's migrated hidden=dash
      // seed) live in edgeStylesByObject on the monolith; they must ride onto each
      // object3d child or an expanded x-ray scene would lose its dashed hidden edges.
      const edgeStylesByObject = (src.edgeStylesByObject && typeof src.edgeStylesByObject === 'object')
        ? src.edgeStylesByObject : {};

      // Promote the layer to a scene group (the three compositor invariants).
      group.isGroup = true;
      group.containerRole = 'scene';
      group.groupType = 'scene';
      group.groupCollapsed = false;

      // STYLE RESOLUTION AT EXPANSION TIME (whole-style-wins).
      //
      // The cascade is byFace > byObject > scene with NO per-field merge (see
      // Scene3D.StyleCascade.resolve), and `collectSceneParams` ALWAYS republishes
      // `styleTable.byObject[layerId]` from each child's own `params.style`. So a
      // child left without a style does not "inherit the scene" — it publishes the
      // object3d DEFAULT (wireframe) into byObject, and that entry then WINS over
      // the group's scene style. A monolith styled only at SCENE scope therefore
      // expanded into a tree with its surface fill gone (sceneFill 0, edges only).
      //
      // Fix: resolve the EFFECTIVE object-scope style here and materialize it on
      // the child. It must be a WHOLE clone — a partial/per-field copy would drop
      // penId / mapper / params, which the cascade has no way to fill back in.
      // Resolving at expansion time (rather than falling back to the group's scene
      // table at render time) also keeps stale group-table entries out of the tree.
      const sceneStyle = (styleTable.scene && typeof styleTable.scene === 'object')
        ? styleTable.scene : null;
      const resolveObjectStyle = (id) => {
        const own = byObject[id];
        if (own && typeof own === 'object') return clone(own);
        return sceneStyle ? clone(sceneStyle) : null;
      };

      const groupIndex = this.layers.findIndex((l) => l.id === group.id);
      let insertAt = groupIndex + 1;
      const childIdFor = (entry, fallbackPrefix, i) => {
        const raw = entry && typeof entry.id === 'string' && entry.id ? entry.id : `${fallbackPrefix}-${i + 1}`;
        // Guard against a global id collision with an UNRELATED layer.
        if (this.layers.some((l) => l.id === raw && l.id !== group.id)) return `${group.id}-${raw}`;
        return raw;
      };

      // One object3d child per inline object. Face styles for this object move
      // onto the child (byFace keys are `${objectId}/${faceId}`).
      const objectLayerIds = {};
      objects.forEach((obj, i) => {
        if (!obj || typeof obj !== 'object') return;
        const cid = childIdFor(obj, 'obj', i);
        objectLayerIds[obj.id] = cid;
        const child = new Layer(cid, 'object3d', obj.name || `Object ${i + 1}`);
        child.parentId = group.id;
        // Expansion must not change the look: the child draws from the GROUP's seed
        // exactly as the monolith did, never its own fresh random one.
        child.params.seedMode = 'legacy';
        child.params.primitive = obj.primitive || 'box';
        child.params.params = (obj.params && typeof obj.params === 'object') ? { ...obj.params } : {};
        if (obj.transform && typeof obj.transform === 'object') child.params.transform = { ...obj.transform };
        child.params.visibility = obj.visibility || 'solid';
        child.params.role = obj.role || 'solid';
        if (obj.shadow && typeof obj.shadow === 'object') child.params.shadow = { ...obj.shadow };
        if (obj.border && typeof obj.border === 'object') child.params.border = { ...obj.border };
        if (obj.emissive && typeof obj.emissive === 'object') child.params.emissive = { ...obj.emissive };
        const objStyle = resolveObjectStyle(obj.id);
        if (objStyle) child.params.style = objStyle;
        if (edgeStylesByObject[obj.id]) child.params.edgeStyles = clone(edgeStylesByObject[obj.id]);
        const fs = {};
        Object.keys(byFace).forEach((key) => {
          const slash = key.indexOf('/');
          if (slash > 0 && key.slice(0, slash) === obj.id) fs[key.slice(slash + 1)] = clone(byFace[key]);
        });
        if (Object.keys(fs).length) child.params.faceStyles = fs;
        this.layers.splice(insertAt, 0, child);
        insertAt += 1;
      });

      // One booleanGroup3d child per inline group; its operand object3d children
      // are reparented under it (order preserved for positional subtract).
      groups.forEach((grp, i) => {
        if (!grp || typeof grp !== 'object') return;
        const gid = childIdFor(grp, 'grp', i);
        const bl = new Layer(gid, 'booleanGroup3d', grp.name || `Boolean ${i + 1}`);
        bl.params.seedMode = 'legacy';
        bl.isGroup = true;
        bl.containerRole = 'boolean';
        bl.groupType = 'boolean';
        bl.groupCollapsed = false;
        bl.parentId = group.id;
        bl.params.op = grp.op || 'subtract';
        // Same materialization as the object3d children — collectSceneParams
        // republishes byObject[boolean layer id] from bl.params.style too.
        const grpStyle = resolveObjectStyle(grp.id);
        if (grpStyle) bl.params.style = grpStyle;
        // B4 — the group transform rides along (normalizeGroups keeps it only when non-identity).
        if (grp.transform && typeof grp.transform === 'object') bl.params.transform = { ...grp.transform };
        this.layers.splice(insertAt, 0, bl);
        insertAt += 1;
        // Reparent this group's operand object3d children (they were inserted as
        // scene-group children above). First operand solid, the rest holes.
        const childIds = Array.isArray(grp.children) ? grp.children : [];
        childIds.forEach((rawChildId, ci) => {
          const layerChildId = objectLayerIds[rawChildId] || rawChildId;
          const operand = this.getLayerById(layerChildId);
          if (operand && operand.type === 'object3d') {
            operand.parentId = gid;
            operand.params.role = ci === 0 ? 'solid' : 'hole';
          }
        });
      });

      // Scene-tree Increment E — one sceneLight3d child per inline light (the
      // child LAYER id adopts the light's id so the identity contract holds), and
      // a single sceneGround3d child when the inline ground was enabled. Names
      // mirror the panel's light display names.
      const lightNameFor = (light, i) => {
        if (!light) return `Light ${i + 1}`;
        if (light.type === 'ambient') return 'Ambient';
        if (light.type === 'point') return `Point ${i + 1}`;
        if (light.type === 'spot') return `Spot ${i + 1}`;
        if (light.type === 'area') return `Area ${i + 1}`;
        return (light.id === 'sun' || i === 0) ? 'Sun' : `Light ${i + 1}`;
      };
      lights.forEach((light, i) => {
        if (!light || typeof light !== 'object') return;
        const cid = childIdFor(light, 'light', i);
        const ll = new Layer(cid, 'sceneLight3d', lightNameFor(light, i));
        ll.parentId = group.id;
        // The child params ARE the lights[] entry (minus id — the layer id is it).
        const lp = clone(light);
        delete lp.id;
        Object.assign(ll.params, lp);
        this.layers.splice(insertAt, 0, ll);
        insertAt += 1;
      });
      if (groundEnabled) {
        const gcid = childIdFor({ id: 'ground' }, 'ground', 0);
        const gl = new Layer(gcid, 'sceneGround3d', 'Ground');
        gl.parentId = group.id;
        gl.params.enabled = true;
        // Receive toggle rides along (absent = receives; written only when switched off).
        if (group.params.ground && group.params.ground.receiveShadows === false) gl.params.receiveShadows = false;
        // The floor's size and height ride along too (the normalized ground carries scaleX / scaleZ / y).
        const mg = (src.ground && typeof src.ground === 'object') ? src.ground : {};
        if (Number.isFinite(mg.scaleX)) gl.params.scaleX = mg.scaleX;
        if (Number.isFinite(mg.scaleZ)) gl.params.scaleZ = mg.scaleZ;
        if (Number.isFinite(mg.y) && mg.y !== 0) gl.params.y = mg.y;
        this.layers.splice(insertAt, 0, gl);
        insertAt += 1;
      }

      // Clear the inline arrays — the child layers are now the source of truth
      // (compositor unions inline + children; keeping both would double-render).
      group.params.objects = [];
      group.params.groups = [];
      // Scene-tree Increment E — lights move to children; inline ground pre-set
      // OFF so deleting the ground child turns the ground off (the child owns ON).
      group.params.lights = [];
      group.params.ground = { enabled: false };
      // Keep the scene-scope style; drop the per-object/per-face entries that
      // now live on the children.
      if (group.params.styleTable && typeof group.params.styleTable === 'object') {
        group.params.styleTable = {
          scene: group.params.styleTable.scene || { penId: null, mapper: 'wireframe', params: {} },
          byObject: {},
          byFace: {},
        };
      }
      this.activeLayerId = group.id;
      this.computeAllDisplayGeometry();
      return group.id;
    }

    // Scene-tree Increment F — the format v1 → v2 migration step. Walk every
    // layer and expand each MONOLITH scene3d (type 'scene3d' && !isGroup) into a
    // scene TREE via expandMonolithToTree. Snapshot the ids up front (that call
    // mutates this.layers) and preserve the imported active layer.
    //
    // Idempotent: an already-expanded scene group is skipped (expandMonolithToTree
    // guards on isGroup), and object3d / booleanGroup3d / light / ground children
    // are never scene3d monoliths — so a second run (or a v2 doc) is a no-op.
    // The gate lives at the call site (importState runs this only when the source
    // payload predates v2); the pass itself is safe to run any number of times.
    _migrateMonolithScenesToTree() {
      const savedActive = this.activeLayerId;
      const monolithIds = this.layers
        .filter((l) => l && l.type === 'scene3d' && !l.isGroup)
        .map((l) => l.id);
      if (!monolithIds.length) return;
      monolithIds.forEach((id) => this.expandMonolithToTree(id));
      if (savedActive && this.getLayerById(savedActive)) this.activeLayerId = savedActive;
    }

    // Insert `layer` directly after `parentId` and any of its existing
    // descendants, so array order matches the tree order the panel renders and
    // the compositor walks. Returns the layer's new id.
    _insertUnderParent(layer, parentId) {
      const descIds = new Set(this.getLayerDescendants(parentId).map((l) => l.id));
      let insertIdx = this.layers.findIndex((l) => l.id === parentId);
      for (let i = 0; i < this.layers.length; i += 1) {
        const l = this.layers[i];
        if (l && (l.id === parentId || descIds.has(l.id))) insertIdx = i;
      }
      if (insertIdx < 0) this.layers.push(layer);
      else this.layers.splice(insertIdx + 1, 0, layer);
      return layer.id;
    }

    // Next "<Label> <n>" for a scene: one past the highest n already used with
    // that label among the scene's descendants (per-kind counter, never reused
    // while a higher one exists). `type` restricts the scan to one layer type.
    _nextKindName(sceneOrParentId, label, type) {
      const scene = this._sceneGroupOf(sceneOrParentId);
      const rootId = scene ? scene.id : sceneOrParentId;
      const re = new RegExp(`^${escapeRegExp(label)} (\\d+)$`);
      let max = 0;
      this.getLayerDescendants(rootId).forEach((l) => {
        if (!l || (type && l.type !== type)) return;
        const m = typeof l.name === 'string' ? re.exec(l.name) : null;
        if (m) max = Math.max(max, Number(m[1]));
      });
      return `${label} ${max + 1}`;
    }

    // Where a NEW object spawns: beside everything already in the scene (past the
    // widest right-hand edge plus a gap) and resting on the ground (base at y=0).
    // Inside a boolean group it keeps the legacy spot so a new operand overlaps
    // the shapes it combines with.
    _placeNewObject(layer, sceneGroupId) {
      const P = layer.params;
      const t = P.transform || (P.transform = { x: 0, y: 0, z: 0, yaw: 0, pitch: 0, roll: 0, scale: 1 });
      const own = objectExtents(layer);
      if (!own) return;
      t.y = Math.round(-own.min.y * 1000) / 1000;
      const parent = this.getLayerById(sceneGroupId);
      if (parent && parent.type === 'booleanGroup3d') return;
      let edge = -Infinity;
      this.getLayerDescendants(sceneGroupId).forEach((o) => {
        if (!o || o.type !== 'object3d' || o.id === layer.id) return;
        const e = objectExtents(o);
        const ot = (o.params && o.params.transform) || {};
        if (e) edge = Math.max(edge, (Number(ot.x) || 0) + e.max.x);
      });
      if (!Number.isFinite(edge)) { t.x = 0; return; }
      const gap = 10;
      t.x = Math.round((edge + gap - own.min.x) * 1000) / 1000;
    }

    // Add a new object3d LEAF under a scene group (or a booleanGroup3d nested in
    // one). `primitive` defaults to 'box'. The new Layer is born with a real
    // penId (pen-1) via the Layer constructor, so the scene-group compositor
    // derives correct hatch/fill spacing (risk #1 — a null pen breaks spacing).
    addObjectToScene(sceneGroupId, primitive) {
      const parent = this.getLayerById(sceneGroupId);
      if (!parent) return null;
      const id = generateId();
      SETTINGS.globalLayerCount = ++this._layerCounter;
      const named = typeof primitive === 'string' ? objectPrimitiveDefaults(primitive) : null;
      const prim = named ? primitive : 'box';
      const layer = new Layer(id, 'object3d', this._nextKindName(sceneGroupId, kindLabel(prim), 'object3d'));
      layer.params.primitive = prim;
      layer.params.params = named || objectPrimitiveDefaults('box') || {};
      // A rounded contour is born with Border + Fill Curves on (see
      // seedLineFinishDefaults). A box / plane / polyhedron gets neither key.
      seedLineFinishDefaults(layer.params, prim);
      layer.parentId = sceneGroupId;
      this._placeNewObject(layer, sceneGroupId);
      // A boolean-group parent already implies an operand — seed the role.
      if (parent.type === 'booleanGroup3d') this.applyObject3dBooleanRole(layer, null, parent);
      this._insertUnderParent(layer, sceneGroupId);
      if (parent.isGroup) parent.groupCollapsed = false;
      this.activeLayerId = id;
      this.computeAllDisplayGeometry();
      return id;
    }

    // Change the GEOMETRY of an object3d LEAF layer in place — the engine-side
    // half of the object inspector's Geometry select (and the natural target for
    // any other swap surface). Everything that is not geometry survives: the
    // transform, style, pen, visibility, role, shadow, border and the layer name.
    // The geometry-specific bag is rebuilt from the shared creation defaults
    // (Scene3D.Params.buildPrimitiveParams) and uniformly rescaled so the object
    // keeps roughly its previous overall size — swapping an 80 mm torus for a box
    // gives an ~80 mm box, not a default 40 mm one. An imported-mesh payload is
    // carried across the swap, so solid → box → solid is reversible.
    //
    // Returns false for a non-object3d layer, an unknown primitive name, or a
    // no-op (same primitive) so a caller never records an empty undo step.
    // `opts.recompute === false` skips the display-geometry pass for callers that
    // regen themselves (the panel's commit path) — one compose per gesture.
    setObjectPrimitive(layerId, primitive, opts = {}) {
      const layer = this.getLayerById(layerId);
      if (!layer || layer.type !== 'object3d') return false;
      const P = sceneParams();
      if (!P || !Array.isArray(P.PRIMITIVES) || P.PRIMITIVES.indexOf(primitive) === -1) return false;
      const params = layer.params || (layer.params = {});
      const prevPrim = params.primitive || 'box';
      if (prevPrim === primitive) return false;
      const next = P.buildPrimitiveParams(primitive, prevPrim, params.params);
      if (!next) return false;
      params.primitive = primitive;
      params.params = next;
      // The name follows the shape while it is still the generated one.
      if (isAutoName(layer.name, kindLabel(prevPrim))) {
        layer.name = this._nextKindName(layer.parentId || layer.id, kindLabel(primitive), 'object3d');
      }
      // Swapping IS how a user changes shape, so the line-finish default has to
      // land here too — a default that applies on add but not on swap is a half
      // fix. Only a change in ROUNDEDNESS moves the keys, so a rounded → rounded
      // swap preserves whatever the user chose (matching how this method
      // preserves the transform, style, pen, visibility and role).
      seedLineFinishDefaults(params, primitive, prevPrim);
      if (opts.recompute !== false) this.computeAllDisplayGeometry();
      return true;
    }

    // Scene-tree Increment E — add a LIGHT child (sceneLight3d) under a scene
    // group. `type` is 'directional' (default) | 'point' | 'spot' | 'area' |
    // 'ambient'; the child's params carry ONE lights[] entry, seeded to match
    // Scene3D.Params.normalizeLight so a fresh light looks right before the next
    // compose. The child LAYER id is the light's stable id. Returns the id.
    addLightToScene(sceneGroupId, type = 'directional') {
      const parent = this.getLayerById(sceneGroupId);
      if (!parent) return null;
      const id = generateId();
      SETTINGS.globalLayerCount = ++this._layerCounter;
      const nameFor = { directional: 'Sun', point: 'Point', spot: 'Spot', area: 'Area', ambient: 'Ambient' };
      const layer = new Layer(id, 'sceneLight3d', this._nextKindName(sceneGroupId, nameFor[type] || 'Light', 'sceneLight3d'));
      const seed = SCENE_LIGHT_SEED[type] || SCENE_LIGHT_SEED.directional;
      Object.assign(layer.params, JSON.parse(JSON.stringify(seed)));
      layer.parentId = sceneGroupId;
      this._insertUnderParent(layer, sceneGroupId);
      if (parent.isGroup) parent.groupCollapsed = false;
      this.activeLayerId = id;
      this.computeAllDisplayGeometry();
      return id;
    }

    // Scene-tree Increment E — add the GROUND child (sceneGround3d) under a scene
    // group. Only ONE ground child is allowed: a second call is a no-op (returns
    // null). Its presence turns the ground on; deleting it turns the ground off
    // (the group's inline ground stays OFF once the tree owns it). Returns the id.
    addGroundToScene(sceneGroupId) {
      const parent = this.getLayerById(sceneGroupId);
      if (!parent) return null;
      const existing = this.getLayerDescendants(sceneGroupId)
        .some((l) => l && l.type === 'sceneGround3d');
      if (existing) return null;
      const id = generateId();
      SETTINGS.globalLayerCount = ++this._layerCounter;
      const layer = new Layer(id, 'sceneGround3d', 'Ground');
      layer.params.enabled = true;
      layer.parentId = sceneGroupId;
      // The group's inline ground defers to the child now (deleting it ⇒ off).
      if (parent.params && typeof parent.params === 'object') parent.params.ground = { enabled: false };
      this._insertUnderParent(layer, sceneGroupId);
      if (parent.isGroup) parent.groupCollapsed = false;
      this.activeLayerId = id;
      this.computeAllDisplayGeometry();
      return id;
    }

    // Seed / clear an object3d's boolean role from its parentage. Entering a
    // booleanGroup3d makes it an operand (first operand solid, later ones hole —
    // a meaningful subtract); leaving one restores the plain 'solid' role.
    applyObject3dBooleanRole(obj, oldParent, newParent) {
      if (!obj || obj.type !== 'object3d' || !obj.params) return;
      if (newParent && newParent.type === 'booleanGroup3d') {
        const others = this.getLayerChildren(newParent.id)
          .filter((c) => c && c.type === 'object3d' && c.id !== obj.id);
        // Same larger-operand-is-Solid rule as createBooleanGroupFromSelection.
        assignRolesBySize([...others, obj]);
      } else if (oldParent && oldParent.type === 'booleanGroup3d') {
        obj.params.role = 'solid';
      }
    }

    // Reassign one object3d layer's parent, seeding / clearing its boolean role.
    // This is the drag-drop reparent path — the layers-panel routes object3d
    // moves through here so drag and tests share one code path. Reorders the
    // layer to sit under its new parent (tree order === array order).
    setObjectLayerParent(objectId, newParentId) {
      const obj = this.getLayerById(objectId);
      if (!obj || obj.type !== 'object3d') return false;
      const oldParent = obj.parentId ? this.getLayerById(obj.parentId) : null;
      const newParent = newParentId ? this.getLayerById(newParentId) : null;
      // Pull the layer out of the array, retarget, then reinsert in tree order.
      this.layers = this.layers.filter((l) => l.id !== objectId);
      obj.parentId = newParentId ?? null;
      this.applyObject3dBooleanRole(obj, oldParent, newParent);
      if (newParentId && this.getLayerById(newParentId)) this._insertUnderParent(obj, newParentId);
      else this.layers.push(obj);
      if (newParent && newParent.isGroup) newParent.groupCollapsed = false;
      // The object, its old scene and its new scene all change what they draw:
      // regenerate them so nothing vanishes or lingers until the next edit.
      const sceneIds = new Set([this._sceneGroupOf(oldParent)?.id, this._sceneGroupOf(newParent)?.id].filter(Boolean));
      try { this.generate(objectId); } catch (_) { /* keep engine alive */ }
      sceneIds.forEach((sid) => { try { this.generate(sid); } catch (_) { /* keep engine alive */ } });
      this.computeAllDisplayGeometry();
      return true;
    }

    // Fuse the selected object3d layers into a NEW booleanGroup3d under their
    // shared scene group. Operands are reparented under the boolean group and
    // seeded with roles (first solid, rest hole — a subtract out of the box).
    // Requires at least two object3d operands; returns the new group id, or null.
    createBooleanGroupFromSelection(objectLayerIds) {
      const ids = Array.isArray(objectLayerIds) ? objectLayerIds : [];
      const operands = ids
        .map((id) => this.getLayerById(id))
        .filter((l) => l && l.type === 'object3d');
      if (operands.length < 2) return null;
      // The boolean group inherits the first operand's parent (its scene group).
      // Increment B collects only DIRECT object3d children of a booleanGroup3d,
      // so operands must be plain object3d leaves (no boolean-in-boolean yet).
      const parentId = operands[0].parentId ?? null;
      const gid = generateId();
      SETTINGS.globalLayerCount = ++this._layerCounter;
      const bl = new Layer(gid, 'booleanGroup3d', this._nextKindName(parentId || operands[0].id, BOOLEAN_OP_LABEL.subtract, 'booleanGroup3d'));
      bl.isGroup = true;
      bl.containerRole = 'boolean';
      bl.groupType = 'boolean';
      bl.groupCollapsed = false;
      bl.visible = true;
      bl.parentId = parentId;
      bl.params.op = bl.params.op || 'subtract';
      // Insert the boolean group after the last operand (keeps it in the scene
      // subtree), then reparent operands under it and seed roles.
      const lastOperandIdx = operands.reduce((acc, op) => {
        const i = this.layers.findIndex((l) => l.id === op.id);
        return i > acc ? i : acc;
      }, this.layers.findIndex((l) => l.id === parentId));
      if (lastOperandIdx < 0) this.layers.push(bl);
      else this.layers.splice(lastOperandIdx + 1, 0, bl);
      // The LARGER operand (by bounding volume) is the Solid and the rest are
      // Holes, so the natural "cut the small shape out of the big one" is the
      // default whatever order the layers sit in. A tie keeps Layers order.
      operands.forEach((op) => { op.parentId = gid; });
      assignRolesBySize(operands);
      this.activeLayerId = gid;
      this.computeAllDisplayGeometry();
      return gid;
    }

    // Set a boolean group's operation. The name follows the operation
    // ("Subtract 1" -> "Union 1") while it is still the generated one.
    setBooleanGroupOp(groupId, op) {
      const layer = this.getLayerById(groupId);
      if (!layer || layer.type !== 'booleanGroup3d' || !BOOLEAN_OP_LABEL[op]) return false;
      const prev = layer.params.op;
      if (prev === op) return false;
      layer.params.op = op;
      const prevLabel = BOOLEAN_OP_LABEL[prev];
      if (prevLabel && isAutoName(layer.name, prevLabel)) {
        layer.name = this._nextKindName(layer.parentId || layer.id, BOOLEAN_OP_LABEL[op], 'booleanGroup3d');
      }
      return true;
    }

    // Swap which operands are cut and which are cut from: every operand's role
    // flips Solid <-> Hole (for two operands that is "A - B" becoming "B - A").
    swapBooleanRoles(groupId) {
      const layer = this.getLayerById(groupId);
      if (!layer || layer.type !== 'booleanGroup3d') return false;
      const operands = this.getLayerChildren(groupId).filter((c) => c && c.type === 'object3d');
      if (operands.length < 2) return false;
      operands.forEach((o) => { o.params.role = o.params.role === 'hole' ? 'solid' : 'hole'; });
      return true;
    }

    expandModifierLayer(modifierId) {
      const modIdx = this.layers.findIndex((l) => l.id === modifierId);
      const modLayer = modIdx >= 0 ? this.layers[modIdx] : null;
      if (!modLayer || !isModifierLayer(modLayer)) return null;

      const bounds = this.getBounds();
      const modifier = modLayer.modifier;

      if (modifier.type === 'morph') {
        // Recompute morph output fresh (group.morphedPaths may be stale or absent).
        const multiFn = Modifiers.applyModifierToMultiChildPaths;
        const morphLeaves = this.getLayerDescendants(modifierId)
          .filter((l) => !l.isGroup && l.visible !== false);
        // Mirror the live preview's source selection + pen stamping (see
        // _computeMorphGroups) so Expand produces byte-identical geometry to
        // what is on the canvas — including baked fills / nested modifiers.
        const pathsPerChild = morphLeaves.map((child) => {
          const src = (Array.isArray(child.effectivePaths) && child.effectivePaths.length)
            ? child.effectivePaths
            : (child.paths && child.paths.length ? child.paths : (child.sourcePaths || []));
          const outline = [];
          const fillPaths = [];
          clonePaths(src).forEach((p) => {
            if (!Array.isArray(p)) return;
            const meta = p.meta ? { ...p.meta } : {};
            if (child.penId) meta.penId = child.penId;
            p.meta = meta;
            (meta.paintBucketFillId ? fillPaths : outline).push(p);
          });
          const fills = Array.isArray(child.fills) ? child.fills.map((rec) => clone(rec)) : [];
          // Same parameter-space morph inputs as _refoldMorphGroup, so Expand
          // bakes the SAME rings the canvas shows (param morph, not a
          // geometry-blend re-derivation).
          const canParamMorph = !usesManualSourceGeometry(child)
            && child.type !== 'compound'
            && Boolean(Algorithms && Algorithms[child.type]
              && typeof Algorithms[child.type].generate === 'function');
          const morphSource = canParamMorph
            ? { type: child.type, params: clone(child.params) }
            : null;
          const regen = canParamMorph
            ? (ip) => this.generateParamMorphPaths(child.type, ip, { penId: child.penId, effects: child })
            : null;
          return { outline, fillPaths, fills, penId: child.penId || null, morphSource, regen };
        });
        const morphed = (typeof multiFn === 'function'
          ? multiFn(pathsPerChild, modifier, bounds)
          : (modLayer.morphedPaths || [])) || [];
        const firstChild = morphLeaves[0] || {};

        const folderId = generateId();
        SETTINGS.globalLayerCount = ++this._layerCounter;
        const folder = new Layer(folderId, 'group', modLayer.name);
        folder.isGroup = true;
        folder.groupType = 'group';
        folder.groupCollapsed = false;
        folder.parentId = modLayer.parentId ?? null;
        folder.visible = modLayer.visible;

        const pad = String(morphed.length).length;
        const shapeLayers = morphed.map((path, i) => {
          const shapeId = generateId();
          SETTINGS.globalLayerCount = ++this._layerCounter;
          const shape = new Layer(shapeId, 'shape', `${modLayer.name} - Line ${String(i + 1).padStart(pad, '0')}`);
          shape.parentId = folderId;
          shape.sourcePaths = clonePaths([path]);
          shape.params.seed = 0;
          shape.params.posX = 0;
          shape.params.posY = 0;
          shape.params.scaleX = 1;
          shape.params.scaleY = 1;
          shape.params.rotation = 0;
          shape.params.curves = false;
          shape.params.smoothing = 0;
          shape.params.simplify = 0;
          // Prefer the morphed path's stamped penId, else fall back to first child's pen/style.
          const stampedPen = (Array.isArray(path) && path.meta && path.meta.penId) || firstChild.penId;
          shape.penId = stampedPen;
          shape.color = firstChild.color;
          shape.strokeWidth = firstChild.strokeWidth;
          shape.lineCap = firstChild.lineCap;
          shape.lineJoin = firstChild.lineJoin;
          shape.miterLimit = firstChild.miterLimit;
          shape.dash = firstChild.dash ? JSON.parse(JSON.stringify(firstChild.dash)) : { enabled: false, pattern: [] };
          shape.visible = true;
          return shape;
        });

        const descendantIds = new Set(this.getLayerDescendants(modifierId).map((l) => l.id));
        this.layers = this.layers.filter((l) => l.id !== modifierId && !descendantIds.has(l.id));
        this.layers.splice(modIdx, 0, folder, ...shapeLayers);

        shapeLayers.forEach((shape) => this.generate(shape.id));
        this.activeLayerId = folderId;
        this.computeAllDisplayGeometry();
        return folderId;
      }

      const leaves = this.getLayerDescendants(modifierId)
        .filter((l) => !l.isGroup && l.visible !== false);

      const expandedItems = [];
      leaves.forEach((child) => {
        const rawPaths = child.paths?.length ? child.paths : (child.sourcePaths || []);
        const mirrored = applyModifierToPaths(rawPaths, modifier, bounds);
        mirrored.forEach((path) => expandedItems.push({ path, child }));
      });

      const folderId = generateId();
      SETTINGS.globalLayerCount = ++this._layerCounter;
      const folder = new Layer(folderId, 'group', modLayer.name);
      folder.isGroup = true;
      folder.groupType = 'group';
      folder.groupCollapsed = false;
      folder.parentId = modLayer.parentId ?? null;
      folder.visible = modLayer.visible;

      const pad = String(expandedItems.length).length;
      const shapeLayers = expandedItems.map(({ path, child }, i) => {
        const shapeId = generateId();
        SETTINGS.globalLayerCount = ++this._layerCounter;
        const shape = new Layer(shapeId, 'shape', `${modLayer.name} - Line ${String(i + 1).padStart(pad, '0')}`);
        shape.parentId = folderId;
        shape.sourcePaths = clonePaths([path]);
        shape.params.seed = 0;
        shape.params.posX = 0;
        shape.params.posY = 0;
        shape.params.scaleX = 1;
        shape.params.scaleY = 1;
        shape.params.rotation = 0;
        shape.params.curves = false;
        shape.params.smoothing = 0;
        shape.params.simplify = 0;
        shape.penId = child.penId;
        shape.color = child.color;
        shape.strokeWidth = child.strokeWidth;
        shape.lineCap = child.lineCap;
        shape.lineJoin = child.lineJoin;
        shape.miterLimit = child.miterLimit;
        shape.dash = child.dash ? JSON.parse(JSON.stringify(child.dash)) : { enabled: false, pattern: [] };
        shape.visible = true;
        return shape;
      });

      // Join pairs that share a mirror-axis endpoint to reduce plotter pen lifts.
      const joinedLayers = joinLayersAtMirrorAxes(shapeLayers, modifier, bounds);

      // Renumber sequentially after joins may have reduced the count.
      const joinedPad = String(joinedLayers.length).length;
      joinedLayers.forEach((layer, i) => {
        layer.name = `${modLayer.name} - Line ${String(i + 1).padStart(joinedPad, '0')}`;
      });

      const descendantIds = new Set(this.getLayerDescendants(modifierId).map((l) => l.id));
      this.layers = this.layers.filter((l) => l.id !== modifierId && !descendantIds.has(l.id));
      this.layers.splice(modIdx, 0, folder, ...joinedLayers);

      joinedLayers.forEach((shape) => this.generate(shape.id));
      this.activeLayerId = folderId;
      this.computeAllDisplayGeometry();
      return folderId;
    }

    addGroupLayer() {
      const id = generateId();
      SETTINGS.globalLayerCount = ++this._layerCounter;
      const num = String(this._layerCounter).padStart(2, '0');
      const layer = new Layer(id, 'group', `Group ${num}`);
      layer.isGroup = true;
      layer.groupType = 'group';
      layer.groupCollapsed = false;
      this.layers.push(layer);
      this.activeLayerId = id;
      return id;
    }

    addEmptyLayer() {
      const id = generateId();
      SETTINGS.globalLayerCount = ++this._layerCounter;
      const num = String(this._layerCounter).padStart(2, '0');
      const layer = new Layer(id, 'group', `Layer ${num}`);
      layer.isGroup = true;
      layer.groupType = 'layer';
      layer.groupCollapsed = false;
      this.layers.push(layer);
      this.activeLayerId = id;
      return id;
    }

    exportState() {
      return {
        formatVersion: VECTURA_FORMAT_VERSION,
        activeLayerId: this.activeLayerId,
        layers: this.layers.map((layer) => ({
          id: layer.id,
          type: layer.type,
          name: layer.name,
          params: cloneLayerParams(layer.params),
          paramStates: cloneParamStates(layer.paramStates || {}),
          parentId: layer.parentId,
          isGroup: layer.isGroup,
          containerRole: layer.containerRole,
          groupType: layer.groupType,
          groupParams: layer.groupParams ? JSON.parse(JSON.stringify(layer.groupParams)) : null,
          groupCollapsed: layer.groupCollapsed,
          modifier: layer.modifier ? JSON.parse(JSON.stringify(layer.modifier)) : null,
          legacyMirror: layer.legacyMirror ? true : undefined,
          effects: cloneEffectList(layer.effects),
          effectsEnabled: layer.effectsEnabled !== false,
          effectsCollapsed: Boolean(layer.effectsCollapsed),
          fxFrame: layer.fxFrame ? JSON.parse(JSON.stringify(layer.fxFrame)) : undefined,
          sourcePaths:
            usesManualSourceGeometry(layer) && layer.sourcePaths
              ? layer.sourcePaths.map((path) =>
                  Array.isArray(path)
                    ? { points: path.map((pt) => ({ x: pt.x, y: pt.y })),
                        meta: path.meta ? JSON.parse(JSON.stringify(path.meta)) : null }
                    : path
                )
              : null,
          compound: layer.type === 'compound' && layer.compound
            ? {
                childIds: Array.isArray(layer.compound.childIds) ? layer.compound.childIds.slice() : [],
                opType: layer.compound.opType || 'unite',
                sourceMode: layer.compound.sourceMode || 'silhouette',
              }
            : null,
          mask: layer.mask ? JSON.parse(JSON.stringify(layer.mask)) : null,
          penId: layer.penId,
          color: layer.color,
          strokeWidth: layer.strokeWidth,
          lineCap: layer.lineCap,
          lineJoin: layer.lineJoin,
          miterLimit: layer.miterLimit,
          dash: layer.dash ? JSON.parse(JSON.stringify(layer.dash)) : null,
          strokeAlign: layer.strokeAlign,
          opacityProfile: layer.opacityProfile ? JSON.parse(JSON.stringify(layer.opacityProfile)) : null, // w3-ink-a
          divisions: layer.divisions ? JSON.parse(JSON.stringify(layer.divisions)) : null,
          visible: layer.visible,
          origin: layer.origin
            ? { x: Number(layer.origin.x) || 0, y: Number(layer.origin.y) || 0 }
            : { x: 0, y: 0 },
          fills: Array.isArray(layer.fills) ? JSON.parse(JSON.stringify(layer.fills)) : [],
          sourceFillRecord: layer.sourceFillRecord ? JSON.parse(JSON.stringify(layer.sourceFillRecord)) : null,
        })),
      };
    }

    importState(state) {
      if (!state) return;
      // Capture the SOURCE format version before the shape-migration walk so the
      // Increment F monolith → tree expansion (a layer-graph rewrite, run after
      // Layer construction below) can be gated on it: only a payload that
      // predates v2 is expanded; a v2 doc is already canonical and left alone.
      const sourceFormatVersion = Number.isFinite(Number(state?.formatVersion))
        ? Number(state.formatVersion) : 0;
      state = migrateEngineState(state, this.currentProfile);
      // A layer whose generator was removed from the app cannot be rebuilt (saved
      // documents keep params, not geometry). Skip it and report it by name.
      const removedTypes = window.Vectura?.REMOVED_LAYER_TYPES || {};
      const removedLayers = [];
      const keptLayerData = (state.layers || []).filter((data) => {
        if (!data || !Object.prototype.hasOwnProperty.call(removedTypes, data.type)) return true;
        removedLayers.push({ id: data.id, type: data.type, label: removedTypes[data.type], name: data.name || removedTypes[data.type] });
        return false;
      });
      this.removedLayersReport = removedLayers.length ? removedLayers : null;
      this.layers = keptLayerData.map((data) => {
        // 'compound' is a synthetic type — Layer constructor doesn't know it.
        // Build it as a 'shape' then patch the type + compound bag below.
        const ctorType = data.type === 'compound' ? 'shape' : data.type;
        const layer = new Layer(data.id, ctorType, data.name);
        if (data.type === 'compound') {
          layer.type = 'compound';
          layer.compound = data.compound
            ? {
                childIds: Array.isArray(data.compound.childIds) ? data.compound.childIds.slice() : [],
                opType: data.compound.opType || 'unite',
                sourceMode: data.compound.sourceMode || 'silhouette',
                cache: { signature: null, multiPolygon: null },
              }
            : { childIds: [], opType: 'unite', sourceMode: 'silhouette', cache: { signature: null, multiPolygon: null } };
        }
        // Bugs-8: clamp imported numerics to finite values BEFORE the engine
        // hands them to algorithm generate() functions. Without this, a
        // corrupted/legacy file can poison p.scaleX, p.density, p.amplitude,
        // etc. and propagate NaN through the entire render pipeline.
        layer.params = sanitizeImportedParams(data.params || {}, data.type);
        // Per-type load-time param upgrade (no format-version bump), e.g. isoVoxel legacy light azimuth.
        const upgradeParams = window.Vectura?.AlgorithmRegistry?.[data.type]?.upgradeParams;
        if (typeof upgradeParams === 'function') layer.params = upgradeParams(layer.params) || layer.params;
        layer.paramStates = JSON.parse(JSON.stringify(data.paramStates || {}));
        layer.parentId = data.parentId ?? null;
        layer.isGroup = Boolean(data.isGroup);
        layer.containerRole = data.containerRole ?? null;
        layer.groupType = data.groupType ?? null;
        layer.groupParams = data.groupParams ? JSON.parse(JSON.stringify(data.groupParams)) : null;
        layer.groupCollapsed = Boolean(data.groupCollapsed);
        layer.modifier = data.modifier ? JSON.parse(JSON.stringify(data.modifier)) : null;
        // Mirror container the v2 -> v3 migration kept as a legacy group (its output would change).
        layer.legacyMirror = Boolean(data.legacyMirror && data.modifier && data.modifier.type === 'mirror');
        // Layer Effects (v3). Absent in older payloads → none. normalizeList clamps
        // to schema ranges and keeps unknown types as inert pass-through entries.
        layer.effects = window.Vectura?.Effects?.normalizeList
          ? window.Vectura.Effects.normalizeList(data.effects)
          : (Array.isArray(data.effects) ? JSON.parse(JSON.stringify(data.effects)) : []);
        layer.effectsEnabled = data.effectsEnabled !== false;
        layer.effectsCollapsed = Boolean(data.effectsCollapsed);
        if (data.fxFrame && typeof data.fxFrame === 'object') layer.fxFrame = JSON.parse(JSON.stringify(data.fxFrame));
        layer.sourcePaths =
          usesManualSourceGeometry(layer) && Array.isArray(data.sourcePaths)
            ? data.sourcePaths.map((item) => {
                if (!item) return null;
                if (Array.isArray(item)) {
                  return item.map((pt) => ({ x: pt.x, y: pt.y }));
                }
                const p = (item.points || []).map((pt) => ({ x: pt.x, y: pt.y }));
                if (item.meta) p.meta = item.meta;
                return p;
              })
            : null;
        const importedMask = data.mask ? JSON.parse(JSON.stringify(data.mask)) : null;
        const isLegacySourceMask = Array.isArray(importedMask?.sourceIds) && importedMask.sourceIds.length > 0;
        layer.mask = {
          enabled: false,
          sourceIds: [],
          mode: 'parent',
          hideLayer: false,
          invert: false,
          materialized: false,
          ...(importedMask || {}),
        };
        if (isLegacySourceMask) {
          layer.mask.enabled = false;
          layer.mask.sourceIds = [];
          layer.mask.mode = 'parent';
          layer.mask.invert = false;
        } else if (layer.mask.mode !== 'parent') {
          layer.mask.mode = 'parent';
          layer.mask.sourceIds = [];
          layer.mask.invert = false;
        }
        layer.penId = data.penId ?? layer.penId;
        layer.color = data.color || layer.color;
        layer.strokeWidth = Number.isFinite(data.strokeWidth) ? data.strokeWidth : layer.strokeWidth;
        layer.lineCap = data.lineCap || layer.lineCap;
        // Stroke style model (STR-1) — backward-compatible: legacy payloads
        // without these fields keep the Layer constructor defaults.
        layer.lineJoin = sanitizeLineJoin(data.lineJoin, layer.lineJoin);
        layer.miterLimit = data.miterLimit !== undefined
          ? sanitizeMiterLimit(data.miterLimit, layer.miterLimit)
          : (layer.miterLimit ?? 10);
        layer.dash = data.dash !== undefined && data.dash !== null
          ? sanitizeDashBag(data.dash)
          : (layer.dash || { enabled: false, pattern: [] });
        layer.strokeAlign = sanitizeStrokeAlign(data.strokeAlign, layer.strokeAlign);
        layer.opacityProfile = window.Vectura?.StrokeOpacity ? window.Vectura.StrokeOpacity.normalize(data.opacityProfile) : (data.opacityProfile || null); // w3-ink-a
        // Stroke division (P0-B) — backward-compatible: legacy payloads
        // without the field keep the constructor defaults; ensureLayerDivisions
        // back-fills and sanitizes either way.
        if (data.divisions !== undefined && data.divisions !== null) {
          layer.divisions = JSON.parse(JSON.stringify(data.divisions));
        }
        this.ensureLayerDivisions(layer);
        layer.visible = data.visible !== false;
        if (data.origin && Number.isFinite(data.origin.x) && Number.isFinite(data.origin.y)) {
          layer.origin = { x: data.origin.x, y: data.origin.y };
        } else {
          layer.origin = { x: 0, y: 0 };
        }
        layer.paths = [];
        layer.fills = Array.isArray(data.fills) ? JSON.parse(JSON.stringify(data.fills)) : [];
        layer.sourceFillRecord = data.sourceFillRecord ? JSON.parse(JSON.stringify(data.sourceFillRecord)) : null;
        layer.displayPaths = [];
        layer.displayMaskActive = false;
        layer.helperPaths = null;
        layer.displayHelperPaths = null;
        layer.maskPolygons = null;
        layer.effectivePaths = [];
        layer.effectiveStats = null;
        return layer;
      });
      this.activeLayerId = (state.activeLayerId && this.layers.some((l) => l.id === state.activeLayerId))
        ? state.activeLayerId
        : (this.layers[0] ? this.layers[0].id : null);
      // Scene-tree Increment F — format v1 → v2: eagerly expand any saved
      // MONOLITH scene3d layer into its canonical child tree so the tree is the
      // single UI state. Runs BEFORE the generate loop below so the new object /
      // boolean / light / ground children are generated + composed this pass.
      // Gated on the source version — a doc already at v2 is left untouched — and
      // idempotent besides. Increment B's inline-union render path stays as the
      // permanent safety net for any monolith that is NOT expanded (v2 presets,
      // forward-compat), so the render is unchanged either way.
      if (sourceFormatVersion < SCENE_TREE_FORMAT_VERSION) {
        this._migrateMonolithScenesToTree();
      }
      // Sync _layerCounter from SETTINGS after applyState has already restored globalLayerCount.
      this._layerCounter = SETTINGS.globalLayerCount ?? this._layerCounter;
      // Snapshot imported origins so generate() (which derives a fresh origin from path
      // bounds) does not clobber the values restored from the saved payload.
      const importedOrigins = new Map(
        this.layers.map((layer) => [layer.id, { x: layer.origin?.x ?? 0, y: layer.origin?.y ?? 0 }])
      );
      this.layers.forEach((l) => this.generate(l.id));
      this.layers.forEach((l) => {
        const snapshot = importedOrigins.get(l.id);
        if (snapshot) l.origin = { x: snapshot.x, y: snapshot.y };
      });
      this.migrationReport = null;
      // The Mirror conversion is the v2 -> v3 step; later bumps (v4 Fractal) must not re-run it.
      if (sourceFormatVersion < 3) {
        this.migrationReport = this._migrateLegacyMirrorContainers();
      }
      this.computeAllDisplayGeometry();
    }

    // ── Layer Effects: Mirror container migration (spec 3.6, 3B) ───────────────
    // A pre-v3 document stores Mirror as a modifier CONTAINER (root-first). v3
    // stores it as a Mirror GROUP EFFECT (innermost-first, center:'page' to keep
    // the legacy document-bounds anchor). Every conversion is verified against
    // the legacy geometry, which stays in the engine as the oracle; a container
    // whose output would change stays a legacy group (layer.legacyMirror).
    static isLegacyMirrorContainer(layer) {
      return Boolean(layer && layer.isGroup && layer.containerRole === 'modifier'
        && layer.modifier && layer.modifier.type === 'mirror');
    }

    _mirrorGeometrySnapshot() {
      const snap = new Map();
      this.layers.forEach((layer) => {
        if (!layer) return;
        const paths = this.getRenderablePaths(layer) || [];
        snap.set(layer.id, paths.map((path) => {
          if (!Array.isArray(path)) return { n: 0, xy: new Float64Array(0), c: null };
          const xy = new Float64Array(path.length * 2);
          for (let i = 0; i < path.length; i += 1) { xy[2 * i] = path[i].x; xy[2 * i + 1] = path[i].y; }
          const m = path.meta;
          const c = m && m.kind === 'circle'
            ? [m.cx ?? m.x ?? 0, m.cy ?? m.y ?? 0, m.rx ?? m.r ?? 0, m.ry ?? m.r ?? 0]
            : null;
          return { n: path.length, xy, c };
        }));
      });
      return snap;
    }

    // Do two snapshot path lists draw the same ink within tol (mm)? First in order; failing that,
    // as a set (each path oriented so its first point sorts first). Nested mirrors that commute
    // emit the same pieces in another order or direction, which draws identically.
    static _mirrorSamePaths(a, b, tol) {
      if (a.length !== b.length) return false;
      const dist = (pa, pb, rev) => {
        if (pa.n !== pb.n || Boolean(pa.c) !== Boolean(pb.c)) return Infinity;
        let worst = 0;
        const n = pa.n;
        for (let k = 0; k < n; k += 1) {
          const j = rev ? n - 1 - k : k;
          const d = Math.hypot(pa.xy[2 * k] - pb.xy[2 * j], pa.xy[2 * k + 1] - pb.xy[2 * j + 1]);
          if (!(d <= worst)) worst = d;
        }
        if (pa.c) for (let k = 0; k < 4; k += 1) worst = Math.max(worst, Math.abs(pa.c[k] - pb.c[k]));
        return worst;
      };
      let ordered = true;
      for (let i = 0; i < a.length && ordered; i += 1) ordered = dist(a[i], b[i], false) <= tol;
      if (ordered) return true;
      const key = (p) => {
        const n = p.n;
        if (!n) return { p, n, kx: p.c ? p.c[0] : 0, ky: p.c ? p.c[1] : 0, flip: false };
        const first = [p.xy[0], p.xy[1]];
        const last = [p.xy[2 * n - 2], p.xy[2 * n - 1]];
        const flip = last[0] < first[0] - 1e-9 || (Math.abs(last[0] - first[0]) <= 1e-9 && last[1] < first[1]);
        return { p, n, kx: flip ? last[0] : first[0], ky: flip ? last[1] : first[1], flip };
      };
      const order = (x, y) => (x.n - y.n) || (x.kx - y.kx) || (x.ky - y.ky);
      const ka = a.map(key).sort(order);
      const kb = b.map(key).sort(order);
      for (let i = 0; i < ka.length; i += 1) {
        if (dist(ka[i].p, kb[i].p, ka[i].flip !== kb[i].flip) > tol) return false;
      }
      return true;
    }

    // Ids whose geometry differs from the snapshot by more than tol (mm).
    _mirrorSnapshotMismatches(before, tol = 0.01) {
      const after = this._mirrorGeometrySnapshot();
      const bad = [];
      before.forEach((a, id) => {
        const b = after.get(id);
        if (!b || !VectorEngine._mirrorSamePaths(a, b, tol)) bad.push(id);
      });
      return bad;
    }

    _mirrorEffectFor(mods) {
      const E = window.Vectura && window.Vectura.Effects;
      const mirrors = [];
      mods.forEach((m) => (m.mirrors || []).forEach((x) => mirrors.push(JSON.parse(JSON.stringify(x)))));
      const first = mods[0];
      const params = {
        center: 'page',
        guidesVisible: first.guidesVisible !== false,
        guidesLocked: Boolean(first.guidesLocked),
        mirrors,
      };
      const effect = E && E.create ? E.create('mirror', { params }) : { type: 'mirror', enabled: true, params };
      effect.enabled = first.enabled !== false;
      // One mirror per effect: a merged chain becomes one Mirror effect per axis, in axis order.
      return E && E.splitMirrorEffects ? E.splitMirrorEffects([effect]) : [effect];
    }

    _mirrorMergeable(layer) {
      return VectorEngine.isLegacyMirrorContainer(layer) && layer.modifier.enabled !== false
        && !(layer.mask && layer.mask.enabled);
    }

    // Make `layer` a plain group (effects optionally), from a pristine backup.
    _restoreMirrorBackup(layer, backup) {
      layer.containerRole = backup.containerRole;
      layer.groupType = backup.groupType;
      layer.modifier = JSON.parse(JSON.stringify(backup.modifier));
      layer.effects = JSON.parse(JSON.stringify(backup.effects));
      layer.effectsEnabled = backup.effectsEnabled;
      layer.legacyMirror = false;
    }

    _plainGroupFromMirror(layer, effect) {
      layer.containerRole = null;
      layer.groupType = 'group';
      layer.modifier = null;
      layer.legacyMirror = false;
      if (effect) {
        layer.effects = (layer.effects || []).concat(Array.isArray(effect) ? effect : [effect]);
        layer.effectsEnabled = true;
      }
    }

    // Convert every legacy Mirror container; returns {converted, kept, units}.
    _migrateLegacyMirrorContainers() {
      const containers = this.layers.filter((l) => VectorEngine.isLegacyMirrorContainer(l));
      if (!containers.length) return null;
      this.computeAllDisplayGeometry();
      const before = this._mirrorGeometrySnapshot();
      const backups = new Map(containers.map((l) => [l.id, {
        containerRole: l.containerRole, groupType: l.groupType,
        modifier: JSON.parse(JSON.stringify(l.modifier)),
        effects: JSON.parse(JSON.stringify(l.effects || [])),
        effectsEnabled: l.effectsEnabled !== false,
      }]));
      // Units: a linear chain head with the single-child mirror containers it absorbs.
      const absorbed = new Set();
      const units = [];
      containers.forEach((head) => {
        if (absorbed.has(head.id)) return;
        const members = [head];
        let cur = head;
        while (this._mirrorMergeable(cur)) {
          const kids = this.getLayerChildren(cur.id);
          if (kids.length !== 1 || !this._mirrorMergeable(kids[0])) break;
          members.push(kids[0]);
          absorbed.add(kids[0].id);
          cur = kids[0];
        }
        units.push({ members, level: 0 });
      });
      // Heads of a chain that cannot merge anything start at the unmerged level.
      units.forEach((u) => { if (u.members.length === 1) u.level = 1; });
      const unitOf = new Map();
      units.forEach((u) => u.members.forEach((m) => unitOf.set(m.id, u)));

      const apply = () => {
        units.forEach((u) => {
          u.members.forEach((m) => this._restoreMirrorBackup(m, backups.get(m.id)));
          if (u.level >= 2) { u.members.forEach((m) => { m.legacyMirror = true; }); return; }
          if (u.level === 0) {
            this._plainGroupFromMirror(u.members[0], this._mirrorEffectFor(u.members.map((m) => m.modifier)));
            u.members.slice(1).forEach((m) => this._plainGroupFromMirror(m, null));
            return;
          }
          u.members.forEach((m) => this._plainGroupFromMirror(m, this._mirrorEffectFor([m.modifier])));
        });
      };

      for (let guard = 0; guard < 3 * units.length + 3; guard += 1) {
        apply();
        this.computeAllDisplayGeometry();
        const bad = this._mirrorSnapshotMismatches(before);
        if (!bad.length) break;
        const hit = new Set();
        bad.forEach((id) => {
          const leaf = this.layers.find((l) => l.id === id);
          if (!leaf) return;
          // Blame the OUTERMOST converted container: legacy modifiers run before group
          // effects (D10), so outer-legacy + inner-effect keeps today's root-first order.
          let outer = null;
          [leaf].concat(this.getLayerAncestors(leaf)).forEach((a) => {
            const u = unitOf.get(a.id);
            if (u && u.level < 2) outer = u;
          });
          if (outer) hit.add(outer);
        });
        // A mismatch with no converted ancestor cannot be attributed: fall back for all.
        const bump = hit.size ? hit : new Set(units.filter((u) => u.level < 2));
        if (!bump.size) break;
        bump.forEach((u) => { u.level += 1; });
      }
      const legacy = units.filter((u) => u.level >= 2);
      return {
        converted: units.length - legacy.length,
        kept: legacy.length,
        keptIds: legacy.flatMap((u) => u.members.map((m) => m.id)),
        convertedIds: units.filter((u) => u.level < 2).flatMap((u) => u.members.map((m) => m.id)),
      };
    }

    // Convert one kept (or any) legacy Mirror container to a group effect. The
    // caller owns history. Returns {ok, changed} where changed is true when the
    // geometry moved by more than 0.01 mm (nested mirrors now run inside out).
    convertLegacyMirror(groupId) {
      const layer = this.layers.find((l) => l.id === groupId);
      if (!VectorEngine.isLegacyMirrorContainer(layer)) return { ok: false, changed: false };
      this.computeAllDisplayGeometry();
      const before = this._mirrorGeometrySnapshot();
      this._plainGroupFromMirror(layer, this._mirrorEffectFor([layer.modifier]));
      this.computeAllDisplayGeometry();
      const changed = this._mirrorSnapshotMismatches(before).length > 0;
      return { ok: true, changed };
    }

    // Duplicates a layer together with its entire parentId subtree (group
    // children, mask children, nested masks/groups). Copies mirror the
    // original's array order, are re-parented to the new copies, have internal
    // id references (compound.childIds, mask.sourceIds) remapped, and are
    // inserted after the source's whole subtree. Returns the root copy.
    duplicateLayer(id) {
      const source = this.layers.find((l) => l.id === id);
      if (!source) return null;
      // One ground per scene: a copy would be a second, competing ground.
      if (source.type === 'sceneGround3d' && this._sceneGroupOf(source)) return null;
      const subtreeIds = new Set([source.id]);
      let grew = true;
      while (grew) {
        grew = false;
        this.layers.forEach((l) => {
          if (l.parentId && subtreeIds.has(l.parentId) && !subtreeIds.has(l.id)) {
            subtreeIds.add(l.id);
            grew = true;
          }
        });
      }
      const members = this.layers.filter((l) => subtreeIds.has(l.id));
      let maxIdx = -1;
      this.layers.forEach((l, i) => {
        if (subtreeIds.has(l.id)) maxIdx = i;
      });
      const existing = new Set(this.layers.map((l) => l.name));
      const idMap = new Map();
      const copies = members.map((src) => {
        const newId = generateId();
        idMap.set(src.id, newId);
        SETTINGS.globalLayerCount = ++this._layerCounter;
        const baseName = `${src.name} Copy`;
        let dupName = baseName;
        let count = 2;
        while (existing.has(dupName)) {
          dupName = `${baseName} ${count}`;
          count += 1;
        }
        existing.add(dupName);
        return this._cloneLayerShallow(src, newId, dupName);
      });
      copies.forEach((copy, i) => {
        const src = members[i];
        copy.parentId = src.id === source.id ? (source.parentId ?? null) : (idMap.get(src.parentId) ?? src.parentId ?? null);
        if (copy.compound && Array.isArray(copy.compound.childIds)) {
          copy.compound.childIds = copy.compound.childIds.map((cid) => idMap.get(cid) ?? cid);
        }
        if (copy.mask && Array.isArray(copy.mask.sourceIds)) {
          copy.mask.sourceIds = copy.mask.sourceIds.map((sid) => idMap.get(sid) ?? sid);
        }
      });
      this.layers.splice(maxIdx + 1, 0, ...copies);
      const root = copies[members.indexOf(source)];
      // Scene-tree copies land slightly off the original so they do not hide
      // exactly behind it; each member is nudged exactly once.
      let touchedScene = false;
      copies.forEach((c) => { if (this._offsetSceneDuplicate(c)) touchedScene = true; });
      this.activeLayerId = root.id;
      if (touchedScene) {
        const scene = this._sceneGroupOf(root) || (root.type === 'scene3d' && root.isGroup ? root : null);
        if (scene) { try { this.generate(scene.id); } catch (_) { /* keep engine alive */ } }
      }
      this.computeAllDisplayGeometry();
      return root;
    }

    // Why a layer can't be ungrouped / pulled out of its group, or null. A scene
    // group's objects, lights and ground only draw inside the scene, so
    // dissolving it (or pulling a member out) leaves loose layers drawing nothing.
    ungroupRefusal(layerOrId) {
      const l = typeof layerOrId === 'string' ? this.getLayerById(layerOrId) : layerOrId;
      if (!l) return null;
      if (l.type === 'scene3d' && l.isGroup) {
        return "A 3D Scene can't be ungrouped — its objects, lights and ground only draw inside a scene.";
      }
      const parent = l.parentId ? this.getLayerById(l.parentId) : null;
      if (parent && parent.type === 'scene3d' && parent.isGroup
        && ['object3d', 'booleanGroup3d', 'sceneLight3d', 'sceneGround3d'].includes(l.type)) {
        return 'Objects, lights and the ground only draw inside a 3D Scene.';
      }
      return null;
    }

    // Engine-level ungroup entry: refuses scene groups (nothing changes, undo
    // untouched), otherwise dissolves a plain group into its parent.
    ungroupLayer(id) {
      const layer = this.getLayerById(id);
      if (!layer) return { ok: false, message: '' };
      const message = this.ungroupRefusal(layer);
      if (message) return { ok: false, message };
      if (!(layer.isGroup && layer.groupType === 'group')) return { ok: false, message: '' };
      const dest = layer.parentId ?? null;
      this.layers.forEach((l) => { if (l.parentId === id) l.parentId = dest; });
      this.layers = this.layers.filter((l) => l.id !== id);
      this.computeAllDisplayGeometry();
      return { ok: true, message: '' };
    }

    // The scene3d group that owns a layer (walking up parentId), or null.
    _sceneGroupOf(layerOrId) {
      let node = typeof layerOrId === 'string' ? this.getLayerById(layerOrId) : layerOrId;
      const seen = new Set();
      while (node && !seen.has(node.id)) {
        seen.add(node.id);
        if (node.type === 'scene3d' && node.isGroup) return node;
        node = node.parentId ? this.getLayerById(node.parentId) : null;
      }
      return null;
    }

    // Native duplicate offsets: object x +30, sun azimuth +40, point/spot/area
    // x +30, ambient unchanged. Returns true when the layer is a scene member.
    _offsetSceneDuplicate(l) {
      const p = l && l.params;
      if (!p) return false;
      if (l.type === 'object3d') {
        if (!p.transform || typeof p.transform !== 'object') p.transform = {};
        p.transform.x = (Number(p.transform.x) || 0) + 30;
        return true;
      }
      if (l.type === 'sceneLight3d') {
        if (p.type === 'ambient') return true;
        if (p.position && typeof p.position === 'object') p.position.x = (Number(p.position.x) || 0) + 30;
        else if (Number.isFinite(Number(p.azimuth))) p.azimuth = (Number(p.azimuth) + 40) % 360;
        return true;
      }
      return l.type === 'sceneGround3d' || l.type === 'booleanGroup3d';
    }

    _cloneLayerShallow(source, newId, dupName) {
      const layer = new Layer(newId, source.type, dupName);
      // CONTRACT E: route through cloneLayerParams/cloneParamStates so large
      // shared blobs (importedMesh, scene3d params.assets) are cloned by
      // reference instead of deep-copied into every duplicate.
      layer.params = cloneLayerParams(source.params);
      layer.paramStates = cloneParamStates(source.paramStates || {});
      layer.parentId = source.parentId ?? null;
      layer.isGroup = source.isGroup;
      layer.containerRole = source.containerRole ?? null;
      layer.groupType = source.groupType ?? null;
      layer.groupParams = source.groupParams ? JSON.parse(JSON.stringify(source.groupParams)) : null;
      layer.groupCollapsed = source.groupCollapsed;
      layer.sourcePaths =
        usesManualSourceGeometry(source) && source.sourcePaths ? clonePaths(source.sourcePaths) : null;
      layer.modifier = source.modifier ? JSON.parse(JSON.stringify(source.modifier)) : null;
      layer.effects = window.Vectura?.Effects?.clone
        ? window.Vectura.Effects.clone(source.effects, { newIds: true })
        : cloneEffectList(source.effects);
      layer.effectsEnabled = source.effectsEnabled !== false;
      layer.effectsCollapsed = Boolean(source.effectsCollapsed);
      if (source.fxFrame) layer.fxFrame = JSON.parse(JSON.stringify(source.fxFrame));
      layer.penId = source.penId;
      layer.color = source.color;
      layer.strokeWidth = source.strokeWidth;
      layer.lineCap = source.lineCap;
      layer.lineJoin = source.lineJoin;
      layer.miterLimit = source.miterLimit;
      layer.dash = source.dash ? JSON.parse(JSON.stringify(source.dash)) : { enabled: false, pattern: [] };
      layer.strokeAlign = source.strokeAlign;
      layer.opacityProfile = source.opacityProfile ? JSON.parse(JSON.stringify(source.opacityProfile)) : null; // w3-ink-a
      layer.divisions = source.divisions ? JSON.parse(JSON.stringify(source.divisions)) : layer.divisions;
      layer.visible = source.visible;
      layer.paths = clonePaths(source.paths);
      layer.displayPaths = clonePaths(source.displayPaths || source.paths || []);
      layer.maskPolygons = clonePaths(source.maskPolygons || []);
      layer.effectivePaths = clonePaths(source.effectivePaths || source.paths || []);
      layer.mask = source.mask ? JSON.parse(JSON.stringify(source.mask)) : layer.mask;

      if (source.compound) {
        layer.compound = {
          childIds: Array.isArray(source.compound.childIds) ? source.compound.childIds.slice() : [],
          opType: source.compound.opType || 'unite',
          sourceMode: source.compound.sourceMode || 'silhouette',
          cache: { signature: null, multiPolygon: null },
        };
      }
      return layer;
    }

    removeLayer(id) {
      const targetIndex = this.layers.findIndex((l) => l.id === id);
      const target = targetIndex >= 0 ? this.layers[targetIndex] : null;
      if (!target) return;
      const drawableCount = this.layers.filter((l) => !l.isGroup).length;
      const pickNextActiveId = (remainingLayers, removedIndex, preferredIds = []) => {
        for (const preferredId of preferredIds) {
          if (remainingLayers.some((layer) => layer.id === preferredId)) return preferredId;
        }
        if (!remainingLayers.length) return null;
        const boundedIndex = Math.max(0, Math.min(removedIndex, remainingLayers.length - 1));
        return remainingLayers[boundedIndex]?.id || remainingLayers[remainingLayers.length - 1]?.id || null;
      };
      if (target.isGroup && isModifierLayer(target)) {
        const preservedChildren = this.layers.filter((layer) => layer.parentId === id);
        preservedChildren.forEach((child) => {
          child.parentId = null;
        });
        const remainingLayers = this.layers.filter((layer) => layer.id !== id);
        this.layers = remainingLayers;
        this._announceRemoval([id]);
        if (this.activeLayerId === id) {
          this.activeLayerId = pickNextActiveId(remainingLayers, targetIndex, preservedChildren.map((child) => child.id));
        } else if (!remainingLayers.some((layer) => layer.id === this.activeLayerId)) {
          this.activeLayerId = pickNextActiveId(remainingLayers, targetIndex);
        }
        this.computeAllDisplayGeometry();
        return;
      }
      if (target.mask && target.mask.enabled) {
        const preservedChildren = this.layers.filter((layer) => layer.parentId === id);
        preservedChildren.forEach((child) => {
          child.parentId = target.parentId || null;
        });
        const remainingLayers = this.layers.filter((layer) => layer.id !== id);
        this.layers = remainingLayers;
        this._announceRemoval([id]);
        if (this.activeLayerId === id) {
          this.activeLayerId = pickNextActiveId(remainingLayers, targetIndex, preservedChildren.map((c) => c.id));
        } else if (!remainingLayers.some((layer) => layer.id === this.activeLayerId)) {
          this.activeLayerId = pickNextActiveId(remainingLayers, targetIndex);
        }
        this.computeAllDisplayGeometry();
        return;
      }
      const removeIds = new Set([id]);
      const collect = (parentId) => {
        this.layers.forEach((l) => {
          if (l.parentId === parentId) {
            removeIds.add(l.id);
            collect(l.id);
          }
        });
      };
      collect(id);
      if (!target.isGroup && target.parentId) {
        const parentId = target.parentId;
        const remaining = this.layers.filter((l) => l.parentId === parentId && l.id !== id).length;
        const parent = this.layers.find((l) => l.id === parentId);
        if (remaining === 0 && parent && parent.isGroup && !isModifierLayer(parent)) removeIds.add(parentId);
      }
      const remainingLayers = this.layers.filter((l) => !removeIds.has(l.id));
      this.layers = remainingLayers;
      this._announceRemoval(removeIds);
      if (removeIds.has(this.activeLayerId)) {
        this.activeLayerId = pickNextActiveId(remainingLayers, targetIndex);
      }
      this.computeAllDisplayGeometry();
    }

    reorderLayers(layersOrIds) {
      if (!Array.isArray(layersOrIds)) {
        console.warn('[Engine] reorderLayers requires an array');
        return false;
      }
      if (layersOrIds.length !== this.layers.length) {
        console.warn('[Engine] reorderLayers length mismatch with current layer set');
        return false;
      }
      const first = layersOrIds[0];
      const isIdList = typeof first === 'string';
      const ids = isIdList
        ? layersOrIds.map((entry) => (typeof entry === 'string' ? entry : null))
        : layersOrIds.map((entry) => (entry && typeof entry.id === 'string' ? entry.id : null));
      if (ids.some((id) => !id || typeof id !== 'string')) {
        console.warn('[Engine] reorderLayers received invalid entries');
        return false;
      }
      const idSet = new Set(ids);
      if (idSet.size !== this.layers.length) {
        console.warn('[Engine] reorderLayers ids must be unique and match current layer count');
        return false;
      }
      const map = new Map(this.layers.map((layer) => [layer.id, layer]));
      for (const id of ids) {
        if (!map.has(id)) {
          console.warn('[Engine] reorderLayers received unknown id');
          return false;
        }
      }
      this.layers = ids.map((id) => map.get(id));
      return true;
    }

    deleteLayersById(idArray) {
      if (!Array.isArray(idArray)) {
        console.warn('[Engine] deleteLayersById requires an array');
        return false;
      }
      const removeSet = new Set();
      for (const id of idArray) {
        if (typeof id !== 'string' || !id) continue;
        if (this.layers.some((layer) => layer.id === id)) removeSet.add(id);
      }
      if (!removeSet.size) return false;
      this.layers = this.layers.filter((layer) => !removeSet.has(layer.id));
      this._announceRemoval(removeSet);
      if (this.activeLayerId && removeSet.has(this.activeLayerId)) {
        this.activeLayerId = null;
      }
      return true;
    }

    setActiveLayerId(idOrNull) {
      if (idOrNull === null || idOrNull === undefined) {
        this.activeLayerId = null;
        return true;
      }
      if (typeof idOrNull !== 'string') {
        console.warn('[Engine] setActiveLayerId requires a string id or null');
        return false;
      }
      if (!this.layers.some((layer) => layer.id === idOrNull)) {
        console.warn('[Engine] setActiveLayerId received unknown id');
        return false;
      }
      this.activeLayerId = idOrNull;
      return true;
    }

    moveLayer(id, direction) {
      const idx = this.layers.findIndex((l) => l.id === id);
      if (idx === -1) return false;
      const newIdx = idx + direction;
      if (newIdx >= 0 && newIdx < this.layers.length) {
        [this.layers[idx], this.layers[newIdx]] = [this.layers[newIdx], this.layers[idx]];
        this.computeAllDisplayGeometry();
        return true;
      }
      return false;
    }

    getLayerById(id) {
      if (!id) return null;
      return this.layers.find((l) => l.id === id) || null;
    }

    getActiveLayer() {
      return this.layers.find((l) => l.id === this.activeLayerId);
    }

    // Translate a batch of layers by {dx, dy} in world (mm) coordinates.
    // Used by the Align/Distribute panel; one call per button click so the
    // surrounding pushHistory() captures a single undo step.
    //
    // Each touched layer is regenerated so its baked paths pick up the new
    // transform — the same pattern the multi-selection transform inputs use
    // (see the TRANSLATION_KEYS branch in src/ui/panels/algo-config-panel.js).
    applyAlignDeltas(deltaMap) {
      if (!deltaMap) return;
      const touchedIds = [];
      Object.entries(deltaMap).forEach(([layerId, delta]) => {
        if (!delta || (!delta.dx && !delta.dy)) return;
        const layer = this.getLayerById(layerId);
        if (!layer || !layer.params) return;
        layer.params.posX = (layer.params.posX || 0) + (delta.dx || 0);
        layer.params.posY = (layer.params.posY || 0) + (delta.dy || 0);
        window.Vectura?.PaintBucketOps?.translateLayerFills?.(layer, delta.dx || 0, delta.dy || 0);
        touchedIds.push(layerId);
      });
      if (!touchedIds.length) return;
      touchedIds.forEach((id) => this.generate(id));
      this.computeAllDisplayGeometry();
    }

    getBounds() {
      const { width, height } = this.currentProfile;
      const m = SETTINGS.margin;
      return {
        width,
        height,
        m,
        dW: width - m * 2,
        dH: height - m * 2,
        truncate: SETTINGS.truncate,
      };
    }

    refreshMaskCapabilities() {
      const bounds = this.getBounds();
      this.layers.forEach((layer) => {
        layer.maskCapabilities = getLayerMaskCapabilities(layer, this, bounds);
      });
    }

    getMaskEligibleLayers(targetLayerId) {
      return this.layers.filter((layer) => {
        if (!layer || layer.id === targetLayerId) return false;
        return Boolean(layer.maskCapabilities?.canSource);
      });
    }

    getLayerAncestors(layer) {
      const out = [];
      let current = layer;
      while (current?.parentId) {
        const parent = this.layers.find((entry) => entry.id === current.parentId);
        if (!parent) break;
        out.push(parent);
        current = parent;
      }
      return out;
    }

    // True when `layer` lives inside a compound (Pathfinder) container — used by
    // the renderer to suppress drawing the originals whose geometry has been
    // consumed by their compound parent's baked silhouette.
    hasCompoundAncestor(layer) {
      let current = layer;
      while (current?.parentId) {
        const parent = this.layers.find((entry) => entry.id === current.parentId);
        if (!parent) return false;
        if (parent.containerRole === 'compound') return true;
        current = parent;
      }
      return false;
    }

    getAncestorModifiers(layer) {
      return this.getLayerAncestors(layer)
        .filter((entry) => isModifierLayer(entry) && entry.modifier)
        .reverse();
    }

    getAncestorMaskLayers(layer) {
      return this.getLayerAncestors(layer)
        .filter((entry) => entry?.mask?.enabled && entry.maskCapabilities?.canSource)
        .reverse();
    }

    _splitModifiersByMaskBoundary(layer) {
      const allModifiers = this.getAncestorModifiers(layer);
      const maskAncestors = this.getAncestorMaskLayers(layer);
      if (!maskAncestors.length) return { inside: allModifiers, outside: [] };
      const inside = [];
      const outside = [];
      allModifiers.forEach((mod) => {
        const isOutside = maskAncestors.some((maskLayer) =>
          this.getLayerAncestors(maskLayer).some((a) => a.id === mod.id)
        );
        (isOutside ? outside : inside).push(mod);
      });
      return { inside, outside };
    }

    getLayerDepth(layer) {
      return this.getLayerAncestors(layer).length;
    }

    getLayerChildren(layerId) {
      return this.layers.filter((layer) => layer?.parentId === layerId);
    }

    getLayerDescendants(layerId) {
      const out = [];
      const visit = (parentId) => {
        this.getLayerChildren(parentId).forEach((child) => {
          out.push(child);
          visit(child.id);
        });
      };
      visit(layerId);
      return out;
    }

    computeLayerEffectiveGeometry(layerId) {
      const layer = this.layers.find((entry) => entry.id === layerId);
      if (!layer || layer.isGroup) return;
      const basePaths = clonePaths(layer.paths || []);
      const { inside } = this._splitModifiersByMaskBoundary(layer);
      const insideModifiers = inside.filter((modifierLayer) => modifierLayer.modifier?.type !== 'morph');
      const effective = insideModifiers.reduce(
        (current, modifierLayer) => applyModifierToPaths(current, modifierLayer.modifier, this.getBounds()),
        basePaths
      );
      // Group effects (inside the mask boundary), innermost-first, after any legacy
      // modifier containers (D10). Fills are appended below and stay unmoved (D3).
      // They displace the DRAWN curve, like layer effects (_drawnGroupInput).
      const withGroupFx = layer.parentId
        ? this._applyGroupEffectsForLeaf(layer, effective, 'inside', { pristine: !insideModifiers.length })
        : effective;
      const baseEffective = applyStrokeAlignToPaths(layer, clonePaths(withGroupFx || []));
      const fillPaths = window.Vectura?.PaintBucketOps?.generateGeometryForLayer?.(layer) || [];
      layer.effectivePaths = fillPaths.length ? baseEffective.concat(fillPaths) : baseEffective;
      layer.effectiveStats = countPathPoints(layer.effectivePaths);
    }

    computeLayerDisplayGeometry(layerId) {
      const layer = this.layers.find((entry) => entry.id === layerId);
      if (!layer || layer.isGroup) return;
      const sourcePaths = clonePaths(layer.effectivePaths || layer.paths || []);
      layer.displayHelperPaths = clonePaths(layer.helperPaths || []);
      layer.displayMaskActive = false;
      if (!layer.visible) {
        layer.displayPaths = sourcePaths;
        layer.displayStats = countPathPoints(sourcePaths);
        return;
      }
      const ancestorMasks = getMaskingAncestors(layer, this, {});
      const { outside } = this._splitModifiersByMaskBoundary(layer);
      const bounds = this.getBounds();

      let currentPaths = sourcePaths;

      if (ancestorMasks.length) {
        currentPaths = buildLayerMaskedPaths(layer, this, bounds, { sourcePaths });
        layer.displayMaskActive = true;
      }

      const outsideNonMorph = outside.filter((modifierLayer) => modifierLayer.modifier?.type !== 'morph');
      if (outsideNonMorph.length) {
        currentPaths = outsideNonMorph.reduce(
          (current, modifierLayer) => applyModifierToPaths(current, modifierLayer.modifier, bounds),
          currentPaths
        );
      }

      // Group effects outside the mask boundary: they run on the masked result.
      if (layer.parentId) currentPaths = this._applyGroupEffectsForLeaf(layer, currentPaths, 'outside');

      /* w2-lettering */
      currentPaths = this._applySignatureKnockouts(layer, currentPaths);
      /* end w2-lettering */

      layer.displayPaths = currentPaths;
      layer.displayStats = countPathPoints(currentPaths);
    }

    /* w2-lettering */
    // Signature knockout: a text layer in signature mode clears every OTHER layer's lines
    // behind it. The cleared area is one padded box per text line (ink bounds + padding),
    // cut with the shared mask clipper (Masking.applyMaskToPaths, keep-outside mode).
    // Signature layers never knock each other out; a layer the boxes miss is untouched.
    getSignatureKnockoutBoxes() {
      const boxes = [];
      this.layers.forEach((sig) => {
        if (!sig || sig.isGroup || !sig.visible || sig.type !== 'text') return;
        const sp = sig.params || {};
        if (sp.signature !== true || sp.signatureKnockout === false) return;
        const pad = Math.max(0, Number(sp.signaturePadding));
        const padding = Number.isFinite(pad) ? pad : 2;
        const ink = Array.isArray(sig.effectivePaths) && sig.effectivePaths.length ? sig.effectivePaths : sig.paths || [];
        const lines = new Map();
        ink.forEach((path) => {
          if (!Array.isArray(path) || !path.length) return;
          const li = path.meta && Number.isFinite(path.meta.lineIndex) ? path.meta.lineIndex : 0;
          let b = lines.get(li);
          if (!b) { b = { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity }; lines.set(li, b); }
          path.forEach((pt) => {
            if (pt.x < b.x0) b.x0 = pt.x; if (pt.x > b.x1) b.x1 = pt.x;
            if (pt.y < b.y0) b.y0 = pt.y; if (pt.y > b.y1) b.y1 = pt.y;
          });
        });
        lines.forEach((b) => {
          if (!Number.isFinite(b.x0)) return;
          boxes.push({ sigId: sig.id, x0: b.x0 - padding, y0: b.y0 - padding, x1: b.x1 + padding, y1: b.y1 + padding });
        });
      });
      return boxes;
    }

    _applySignatureKnockouts(layer, paths) {
      if (!layer || (layer.type === 'text' && layer.params && layer.params.signature === true)) return paths;
      const boxes = this.getSignatureKnockoutBoxes();
      if (!boxes.length || !Array.isArray(paths) || !paths.length) return paths;
      let x0 = Infinity; let y0 = Infinity; let x1 = -Infinity; let y1 = -Infinity;
      paths.forEach((path) => {
        if (!Array.isArray(path)) return;
        if (path.meta && path.meta.kind === 'circle' && path.meta.r != null && path.length < 2) {
          // unexpanded circle: bound by its centre +/- radius
          const cx = path.meta.cx; const cy = path.meta.cy; const r = path.meta.r;
          if ([cx, cy, r].every(Number.isFinite)) { x0 = Math.min(x0, cx - r); x1 = Math.max(x1, cx + r); y0 = Math.min(y0, cy - r); y1 = Math.max(y1, cy + r); return; }
        }
        path.forEach((pt) => { if (pt.x < x0) x0 = pt.x; if (pt.x > x1) x1 = pt.x; if (pt.y < y0) y0 = pt.y; if (pt.y > y1) y1 = pt.y; });
      });
      const hits = boxes.filter((b) => !(b.x1 < x0 || b.x0 > x1 || b.y1 < y0 || b.y0 > y1));
      if (!hits.length) return paths;
      const polys = hits.map((b) => [{ x: b.x0, y: b.y0 }, { x: b.x1, y: b.y0 }, { x: b.x1, y: b.y1 }, { x: b.x0, y: b.y1 }]);
      const cut = applyMaskToPaths(paths, polys, { invert: false, useCurves: Boolean(layer.params && layer.params.curves) });
      layer.displayMaskActive = true;
      return cut;
    }
    /* end w2-lettering */

    // ── Layer Effects ──────────────────────────────────────────────────────
    // Layer effects run in the layer's LOCAL frame inside _generateImpl (after the
    // algorithm and its sidecars, before the origin/transform/fit). Group effects
    // run in DOCUMENT space inside the display pipeline, innermost-first.

    // 3D scene trees (scene3d groups, their object3d/boolean children) take no
    // effects in v1 (D7): their ink is composed asynchronously by the scene pass.
    _inSceneTree(layer) {
      if (!layer) return false;
      if (layer.type === 'scene3d' || layer.type === 'object3d' || layer.type === 'booleanGroup3d') return true;
      return this.getLayerAncestors(layer).some((a) => a.type === 'scene3d' && a.containerRole === 'scene');
    }

    _effectsApi() {
      const E = window.Vectura && window.Vectura.Effects;
      return E && typeof E.applyList === 'function' ? E : null;
    }

    _fxCfg() {
      return (window.Vectura && window.Vectura.EFFECTS_CONFIG) || {};
    }

    // Effects must displace what the layer actually DRAWS, not the raw sample
    // polyline. A path the renderer curves (a fitted bezier, or the draw-time
    // midpoint quadratic on a coarse sample such as the stock Lissajous) is
    // flattened to a dense polyline of that exact curve first; resampling the
    // raw chords instead displaced straight chords that span the whole figure,
    // which is where the serrated, overshooting "teeth" came from. Straight,
    // baked and circle paths pass through untouched. Cached by input identity so
    // the effect prefix cache keeps working.
    _drawnEffectInput(layer, rawPaths, { fitCurve, useCurves, cacheProp = '_fxPrep' }) {
      const PD = window.Vectura && window.Vectura.PathDraw;
      if (!PD || typeof PD.toPolyline !== 'function') return rawPaths;
      const key = `${useCurves ? 1 : 0}|${layer.params && layer.params.smoothing}|${layer.params && layer.params.simplify}`;
      const hit = cacheProp ? layer[cacheProp] : null;
      if (hit && hit.src === rawPaths && hit.key === key) return hit.out;
      const out = rawPaths.map((path) => {
        if (!Array.isArray(path) || path.length < 3) return path;
        if (path.meta && path.meta.kind === 'circle') return path;
        const fitted = typeof fitCurve === 'function' ? fitCurve(path) : path;
        if (!PD.isCurved(fitted, { useCurves })) return path;
        const dense = PD.toPolyline(fitted, { useCurves }, 0.04);
        if (dense.length < 2) return path;
        if (path.meta) {
          const m = { ...path.meta };
          delete m.anchors; delete m.forceCurves; delete m.originalAnchors;
          if (Object.keys(m).length) dense.meta = m;
        }
        return dense;
      });
      Object.keys(rawPaths).forEach((k) => { if (Number.isNaN(Number(k))) out[k] = rawPaths[k]; });
      if (cacheProp) layer[cacheProp] = { src: rawPaths, key, out };
      return out;
    }

    // True when an ancestor group carries an active effect list. Such a leaf's final ink is
    // layer.effectivePaths (the group effects run there, in document space), never layer.paths,
    // so the optimizer and the SVG export must read it from there.
    _hasActiveGroupEffect(layer) {
      if (!layer || !layer.parentId || this._inSceneTree(layer)) return false;
      return this.getLayerAncestors(layer).some((a) => a.isGroup && fxHasActive(a));
    }

    // Leaf pass: record the base context, then run the layer's own list.
    _applyLayerEffects(layer, rawPaths, { p, origin, transform, bounds, fastPreview, fitCurve, useCurves }) {
      // The effect frame (anchor, bounds, R, guides) is sized from what the layer DRAWS, the same
      // geometry the kernels receive, not from the raw sample polyline (whose bbox can be 2x larger).
      const hasList = (Array.isArray(layer.effects) && layer.effects.length > 0) || this._hasActiveGroupEffect(layer);
      const frameIn = hasList ? this._drawnEffectInput(layer, rawPaths, { fitCurve, useCurves }) : rawPaths;
      const base = fxPathsBBox(frameIn);
      if (!base) {
        layer._fxBase = null;
        layer._fxCtx = null;
        layer._fxStages = [];
        return rawPaths;
      }
      const page = { x: bounds.width / 2, y: bounds.height / 2 };
      const pageLocal = fxInverseTransform(p, origin)(page);
      // Document-space bbox of the transformed pre-effect geometry (group contexts).
      let docBox;
      if (Math.abs(p.rotation ?? 0) < 1e-9) {
        const a = transform({ x: base.minX, y: base.minY });
        const b = transform({ x: base.maxX, y: base.maxY });
        docBox = { minX: Math.min(a.x, b.x), minY: Math.min(a.y, b.y), maxX: Math.max(a.x, b.x), maxY: Math.max(a.y, b.y) };
      } else {
        const moved = [];
        frameIn.forEach((path) => {
          if (!Array.isArray(path)) return;
          const t = path.map((pt) => transform(pt));
          if (path.meta && path.meta.kind === 'circle') t.meta = { kind: 'circle', ...transformCircleBounds(path.meta, transform) };
          moved.push(t);
        });
        docBox = fxPathsBBox(moved) || base;
      }
      layer._fxBase = { bbox: fxBBoxObj(base), docBBox: docBox, drawn: hasList };
      const ctx = fxContextFromBBox(base, pageLocal, bounds, {
        space: 'local',
        resampleMm: this._fxCfg().resampleMm,
        ownerId: layer.id,
      });
      layer._fxCtx = ctx;
      layer._fxStages = [];
      const E = this._effectsApi();
      if (!E || this.effectsHidden || !fxHasActive(layer) || this._inSceneTree(layer)) return rawPaths;
      const listCtx = {
        ...ctx,
        hidden: false,
        effectsEnabled: layer.effectsEnabled !== false,
        captureStages: !fastPreview,
        preview: Boolean(fastPreview),
        simplify: p.simplify,
        cache: layer._fxCache || (layer._fxCache = {}),
        /* w2-effects-b */
        penWidthMm: (() => {
          const pens = Array.isArray(SETTINGS.pens) ? SETTINGS.pens : [];
          const pn = pens.find((x) => x && x.id === layer.penId) || pens[0];
          return Number(pn && pn.width) > 0 ? Number(pn.width) : 0;
        })(),
        /* end w2-effects-b */
        /* w3-effects-b */
        ...this._followPathContext(layer, p, origin),
        /* end w3-effects-b */
      };
      const listInput = this._drawnEffectInput(layer, rawPaths, { fitCurve, useCurves });
      // Time-sliced release (regenerateEffectsAsync): hand the stepwise generator to the scheduler instead of
      // running it. It fills this layer's stage cache with the exact context the synchronous pass will use.
      if (this._fxPrime && this._fxPrime.ownerId === layer.id && typeof E.applyListGen === 'function') {
        this._fxPrime.gen = E.applyListGen(listInput, layer.effects, { ...listCtx, slice: { points: this._fxCfg().adaptive?.sliceChunkPoints || 4000 } });
        throw FX_PRIMED;
      }
      const result = E.applyList(listInput, layer.effects, listCtx);
      layer._fxStages = result.stages;
      return result.paths;
    }

    /* w3-effects-b */
    // Context for Follow path and Duplicator: the layer's pen, and (when a Follow path effect uses another layer as
    // its guide) that layer's drawn paths in THIS layer's local space plus a short signature of them for the cache.
    _followPathContext(layer, p, origin) {
      const extra = { penId: layer.penId };
      const list = Array.isArray(layer.effects) ? layer.effects : [];
      const ids = [];
      list.forEach((e) => {
        if (e && e.type === 'followpath' && e.enabled !== false && e.params && e.params.guide === 'layer' && e.params.guideLayerId && !ids.includes(e.params.guideLayerId)) ids.push(e.params.guideLayerId);
      });
      if (!ids.length) return extra;
      const toLocal = fxInverseTransform(p, origin);
      const GU = window.Vectura?.GeometryUtils;
      const memo = new Map();
      const get = (id) => {
        if (id === layer.id) return [];
        if (memo.has(id)) return memo.get(id);
        const src = this.layers.find((l) => l.id === id);
        const paths = src && !src.isGroup ? (src.paths || []) : [];
        const out = [];
        paths.forEach((path) => {
          if (!Array.isArray(path) || path.length < 2) return;
          const flat = GU && GU.flattenSmoothedPath ? GU.flattenSmoothedPath(path) : path;
          out.push(flat.map((pt) => toLocal(pt)));
        });
        memo.set(id, out);
        return out;
      };
      const sigOf = (paths) => {
        let h = 2166136261 >>> 0;
        let n = 0;
        paths.forEach((path) => { n += path.length; });
        const stride = Math.max(1, Math.floor(n / 2000));
        let i = 0;
        paths.forEach((path) => path.forEach((pt) => {
          if (i % stride === 0) {
            h ^= Math.round(pt.x * 100); h = Math.imul(h, 16777619);
            h ^= Math.round(pt.y * 100); h = Math.imul(h, 16777619);
          }
          i += 1;
        }));
        return `${n}:${(h >>> 0).toString(36)}`;
      };
      extra.guideLayerPaths = get;
      extra.guideSig = ids.map((id) => `${id}=${sigOf(get(id))}`).join('|');
      return extra;
    }

    // Layers whose Follow path effect follows `layerId` regenerate after it does (one level, no loops).
    _regenFollowers(layerId, options) {
      if (this._w3bBusy || !layerId) return;
      const followers = this.layers.filter((l) => l && !l.isGroup && l.id !== layerId && Array.isArray(l.effects)
        && l.effects.some((e) => e && e.type === 'followpath' && e.enabled !== false && e.params && e.params.guide === 'layer' && e.params.guideLayerId === layerId));
      if (!followers.length) return;
      this._w3bBusy = true;
      try { followers.forEach((l) => this._generateImpl(l.id, options)); } finally { this._w3bBusy = false; }
    }
    /* end w3-effects-b */

    // Run the generator for one leaf's effect list (without touching the layer's geometry) so the
    // scheduler can step it. Returns null when the layer has nothing to run.
    _primeLayerEffects(id) {
      const layer = this.layers.find((l) => l.id === id);
      if (!layer || layer.isGroup || !fxHasActive(layer) || this.effectsHidden || this._inSceneTree(layer)) return null;
      const prev = this._fxPrime;
      this._fxPrime = { ownerId: id, gen: null };
      const prime = this._fxPrime;
      try {
        this._generateImpl(id, { effectsOnly: true, skipDisplay: true, preview: false });
      } catch (err) {
        if (err !== FX_PRIMED) throw err;
      } finally {
        this._fxPrime = prev;
      }
      return prime.gen;
    }

    // Source points a leaf's effect chain runs over (the cached pre-effect geometry): the signal that a release is
    // worth slicing.
    _fxWeight(id) {
      const layer = this.layers.find((l) => l.id === id);
      const raw = layer && layer._fxRaw && layer._fxRaw.rawPaths;
      if (!Array.isArray(raw)) return 0;
      let n = 0;
      for (let i = 0; i < raw.length; i += 1) n += Array.isArray(raw[i]) ? raw[i].length : 0;
      return n;
    }

    // Full-quality regeneration in time slices. The leaves' effect chains run a step at a time (about 10 ms of work
    // per turn, then control returns to the browser); nothing on the layers changes until the last step, when the
    // ordinary synchronous pass runs against the filled stage caches and swaps the result in at once. Whatever the
    // layers show meanwhile (the drag preview) stays, undo and serialization read params, and any generate /
    // regenerateEffects / flushPendingEffects call supersedes the job. Returns false when the work is small (or
    // the environment cannot slice): the caller then runs the synchronous pass.
    regenerateEffectsAsync(ownerIds, opts = {}) {
      const ids = Array.isArray(ownerIds) ? ownerIds : [ownerIds];
      const adapt = this._fxCfg().adaptive || {};
      const leaves = new Set();
      ids.forEach((id) => {
        const o = this.layers.find((l) => l.id === id);
        if (o && !o.isGroup) leaves.add(o.id);
      });
      const only = ids.every((id) => { const o = this.layers.find((l) => l.id === id); return o && !o.isGroup; });
      let weight = 0;
      leaves.forEach((id) => { weight += this._fxWeight(id); });
      if (!only || !leaves.size || weight < (adapt.sliceMinPoints || 12000) || opts.sync === true) return false;
      if (typeof setTimeout !== 'function') return false;
      this.cancelPendingEffects();
      const job = { ids: ids.slice(), cancelled: false, done: false, onDone: opts.onDone || null };
      this._fxJob = job;
      const gens = [];
      leaves.forEach((id) => { const g = this._primeLayerEffects(id); if (g) gens.push(g); });
      const finish = () => {
        if (job.cancelled || job.done) return;
        job.done = true;
        if (this._fxJob === job) this._fxJob = null;
        this.regenerateEffects(job.ids, { preview: false });
        if (job.onDone) job.onDone();
      };
      const slice = Math.max(2, adapt.sliceBudgetMs || 10);
      const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());
      const step = () => {
        if (job.cancelled || job.done) return;
        const t0 = now();
        try {
          while (gens.length && now() - t0 < slice) {
            const r = gens[0].next();
            if (r.done) gens.shift();
          }
        } catch (err) {
          gens.length = 0; // fall through to the synchronous pass, which reports the real error
        }
        if (gens.length) job.timer = setTimeout(step, 0);
        else finish();
      };
      job.timer = setTimeout(step, 0);
      return true;
    }

    // A queued time-sliced pass is dropped; the caller runs whatever it needs synchronously.
    cancelPendingEffects() {
      const job = this._fxJob;
      if (!job) return false;
      job.cancelled = true;
      if (job.timer && typeof clearTimeout === 'function') clearTimeout(job.timer);
      this._fxJob = null;
      return true;
    }

    // Finish a queued time-sliced pass now (export and anything else that must read final geometry).
    flushPendingEffects() {
      const job = this._fxJob;
      if (!job) return false;
      this.cancelPendingEffects();
      this.regenerateEffects(job.ids, { preview: false });
      if (job.onDone) job.onDone();
      return true;
    }

    hasPendingEffects() { return Boolean(this._fxJob); }

    // Group chain for a leaf, innermost-first. Stops BELOW the nearest morph
    // ancestor (a morph group applies its own effects to the blend). Each entry
    // says whether the group's effects run outside the mask boundary: a group
    // G is outside for leaf L when G is, or contains, a masking ancestor of L.
    getGroupEffectChain(leaf) {
      if (!leaf || this._inSceneTree(leaf)) return [];
      const maskLayers = this.getAncestorMaskLayers(leaf);
      const chain = [];
      for (const anc of this.getLayerAncestors(leaf)) {
        if (!anc.isGroup) continue;
        if (anc.modifier && anc.modifier.type === 'morph') break;
        const outside = maskLayers.some((m) => m.id === anc.id
          || this.getLayerAncestors(m).some((a) => a.id === anc.id));
        chain.push({ group: anc, outside });
      }
      return chain;
    }

    // Context for an owner. Layers: the local context captured by the last
    // generate. Groups: the union of the descendants' base (pre-effect)
    // document bboxes, cached per display pass.
    getEffectContext(ownerId) {
      const owner = typeof ownerId === 'object' ? ownerId : this.layers.find((l) => l.id === ownerId);
      if (!owner || this._inSceneTree(owner)) return null;
      if (!owner.isGroup) return owner._fxCtx || null;
      const fxf = this._groupFxFrame(owner);
      if (fxf) return fxf.ctx;
      if (owner._fxCtxPass === this._fxPass && owner._fxCtx) return owner._fxCtx;
      let u = null;
      this.getLayerDescendants(owner.id).forEach((d) => {
        if (d.isGroup || !d._fxBase || !d._fxBase.docBBox) return;
        const b = d._fxBase.docBBox;
        u = u
          ? { minX: Math.min(u.minX, b.minX), minY: Math.min(u.minY, b.minY), maxX: Math.max(u.maxX, b.maxX), maxY: Math.max(u.maxY, b.maxY) }
          : { ...b };
      });
      const bounds = this.getBounds();
      owner._fxCtx = u
        ? fxContextFromBBox(u, { x: bounds.width / 2, y: bounds.height / 2 }, bounds, {
          space: 'document',
          resampleMm: this._fxCfg().resampleMm,
          ownerId: owner.id,
        })
        : null;
      owner._fxCtxPass = this._fxPass;
      return owner._fxCtx;
    }

    // A group made by Expand layer from a layer that had effects carries `fxFrame`: the source layer's
    // transform params, origin and pre-effect bbox. Its effects then run in that LOCAL frame (document
    // paths -> local -> effects -> document), so mirror axes, rotations and offsets resolve exactly as they
    // did on the layer. `refCenter` is where the children's pre-effect bbox centre was when the frame was
    // recorded; the frame follows the children when the group is moved (translation only).
    // Move local-frame paths (anchors and circle meta included) into document space with a layer's own
    // transform. Expand layer uses it so the children are exactly the layer's pre-effect, curve-fitted
    // local geometry, rigidly moved: the group's effects then see the same input the layer's did.
    transformLocalPathsToDoc(paths, params, origin) {
      const { transform, transformMeta } = buildParamPostTransform(params, origin);
      return (paths || []).map((path) => {
        if (!Array.isArray(path)) return path;
        const q = path.map((pt) => ({ ...pt, ...transform(pt) }));
        if (path.meta) q.meta = transformMeta(path.meta);
        return q;
      });
    }

    _groupFxFrame(group) {
      const fr = group && group.fxFrame;
      if (!fr || !fr.base || !fr.params || !fr.origin) return null;
      if (!Array.isArray(group.effects) || !group.effects.length) { delete group.fxFrame; return null; }
      let dx = 0;
      let dy = 0;
      if (fr.refCenter) {
        let u = null;
        this.getLayerDescendants(group.id).forEach((d) => {
          if (d.isGroup || !d._fxBase || !d._fxBase.docBBox) return;
          const b = d._fxBase.docBBox;
          u = u
            ? { minX: Math.min(u.minX, b.minX), minY: Math.min(u.minY, b.minY), maxX: Math.max(u.maxX, b.maxX), maxY: Math.max(u.maxY, b.maxY) }
            : { ...b };
        });
        if (u) {
          dx = (u.minX + u.maxX) / 2 - fr.refCenter.x;
          dy = (u.minY + u.maxY) / 2 - fr.refCenter.y;
        }
      }
      const key = `${this._fxPass}|${dx.toFixed(4)}|${dy.toFixed(4)}`;
      if (group._fxFrameCache && group._fxFrameCache.key === key) return group._fxFrameCache.val;
      const p = { ...fr.params, posX: (fr.params.posX || 0) + dx, posY: (fr.params.posY || 0) + dy };
      const bounds = this.getBounds();
      const pageLocal = fxInverseTransform(p, fr.origin)({ x: bounds.width / 2, y: bounds.height / 2 });
      const ctx = fxContextFromBBox(fr.base, pageLocal, bounds, { space: 'local', resampleMm: this._fxCfg().resampleMm, ownerId: group.id });
      const val = { ctx, fit: fr.fit || null, toDoc: buildParamPostTransform(p, fr.origin).transform, toLocal: fxInverseTransform(p, fr.origin) };
      group._fxFrameCache = { key, val };
      return val;
    }

    // Frame mapping for overlays, handles and mirror guides.
    getEffectFrame(ownerId) {
      const owner = typeof ownerId === 'object' ? ownerId : this.layers.find((l) => l.id === ownerId);
      const ctx = owner ? this.getEffectContext(owner) : null;
      if (!owner || !ctx) return null;
      if (owner.isGroup) {
        const fxf = this._groupFxFrame(owner);
        if (fxf) return { space: 'local', toDoc: fxf.toDoc, toLocal: fxf.toLocal, ctx: fxf.ctx };
        return { space: 'document', toDoc: (pt) => ({ x: pt.x, y: pt.y }), toLocal: (pt) => ({ x: pt.x, y: pt.y }), ctx };
      }
      const origin = owner.origin || { x: 0, y: 0 };
      return {
        space: 'local',
        toDoc: buildParamPostTransform(owner.params, origin).transform,
        toLocal: fxInverseTransform(owner.params, origin),
        ctx,
      };
    }

    // Run one group's list over document-space paths. `preview` (a drag in flight) takes the
    // same coarse tier the layer pass uses; the release pass runs at full quality.
    _applyGroupEffectList(paths, group) {
      const E = this._effectsApi();
      if (!E || this.effectsHidden || !fxHasActive(group)) return paths;
      const ctx = this.getEffectContext(group);
      if (!ctx) return paths;
      const fxf = this._groupFxFrame(group);
      const run = (input) => E.applyList(input, group.effects, {
        ...ctx,
        hidden: false,
        effectsEnabled: group.effectsEnabled !== false,
        preview: this._fxPreview === true,
      }).paths;
      if (!fxf) return run(paths);
      // Same pipeline as a layer: effects run on pre-transform (local) geometry, then the transform is applied.
      // Path metadata that holds geometry (bezier anchors and handles, circle centres) moves with the points.
      const mapPt = (pt, fn) => (pt && typeof pt === 'object' ? { ...pt, ...fn(pt) } : pt);
      const mapMeta = (meta, fn) => {
        if (!meta) return meta;
        const out = { ...meta };
        if (Array.isArray(meta.anchors)) {
          out.anchors = meta.anchors.map((a) => {
            if (!a || typeof a !== 'object') return a;
            const m = mapPt(a, fn);
            if (a.in) m.in = mapPt(a.in, fn);
            if (a.out) m.out = mapPt(a.out, fn);
            return m;
          });
        }
        if (meta.kind === 'circle' && Number.isFinite(meta.cx) && Number.isFinite(meta.cy)) {
          const c = fn({ x: meta.cx, y: meta.cy });
          out.cx = c.x; out.cy = c.y;
        }
        return out;
      };
      const moveTo = (fn) => (path) => {
        if (!Array.isArray(path)) return path;
        const q = path.map((pt) => mapPt(pt, fn));
        if (path.meta) q.meta = mapMeta(path.meta, fn);
        return q;
      };
      const toLocal = moveTo(fxf.toLocal);
      const toDoc = moveTo(fxf.toDoc);
      // The layer pipeline fits curves AFTER its effects (fitCurve(transform(effected))): do the same, or the
      // effect output is drawn as a bare polyline instead of the layer's anchored curves.
      const fit = fxf.fit;
      const fitOne = (path) => {
        if (!Array.isArray(path)) return path;
        if (fit && fit.round) return applyCornerRounding(path, fit.round);
        if (fit && fit.curve) return applyCurveFit(path, { curves: true, smoothing: 0, simplify: fit.curve.simplify });
        return path;
      };
      return run(paths.map(toLocal)).map((q) => fitOne(toDoc(q)));
    }

    // Group effects must displace what the leaf DRAWS, exactly like layer effects: a curved
    // leaf (fitted bezier, or the draw-time midpoint quadratic on a coarse sample) is flattened
    // to the dense polyline of that curve before the group list runs. layer.paths already went
    // through the leaf's curve fit, so no fit function is needed. `fromLayerPaths` says `paths`
    // is still the untouched clone of layer.paths, which lets the flatten cache by identity.
    _drawnGroupInput(layer, paths, { fromLayerPaths = false } = {}) {
      const useCurves = Boolean(layer.params && layer.params.curves === true);
      const src = fromLayerPaths && Array.isArray(layer.paths) ? layer.paths : paths;
      return this._drawnEffectInput(layer, src, { fitCurve: null, useCurves, cacheProp: fromLayerPaths ? '_fxGPrep' : null });
    }

    // Group effects for one leaf at one stage ('inside' | 'outside' the mask).
    _applyGroupEffectsForLeaf(layer, paths, stage, { pristine = false } = {}) {
      if (!layer.parentId) return paths;
      // A mask SOURCE keeps its raw geometry until its masked children are built (the
      // mask boundary must be the unmoved shape, or the children would be moved
      // twice). Its group effects run afterwards in _applyMaskSourceGroupEffects.
      if (layer.mask && layer.mask.enabled) { layer._fxSplit = { inside: [], outside: [] }; return paths; }
      // Hide all effects: the leaf keeps its own drawn geometry untouched (no flatten to the drawn polyline either).
      if (this.effectsHidden) { layer._fxSplit = { inside: [], outside: [] }; return paths; }
      let split = layer._fxSplit;
      if ((stage === 'inside' || !split) && !this.getLayerAncestors(layer).some((a) => a.isGroup && fxHasActive(a))) {
        layer._fxSplit = { inside: [], outside: [] };
        return paths;
      }
      if (stage === 'inside' || !split) {
        const chain = this.getGroupEffectChain(layer).filter((e) => fxHasActive(e.group));
        split = {
          inside: chain.filter((e) => !e.outside).map((e) => e.group.id),
          outside: chain.filter((e) => e.outside).map((e) => e.group.id),
        };
        layer._fxSplit = split;
      }
      const ids = stage === 'inside' ? split.inside : split.outside;
      if (!ids.length) return paths;
      // Group effects displace the drawn curve, not the raw sample polyline (see _drawnGroupInput).
      let out = this._drawnGroupInput(layer, paths, { fromLayerPaths: pristine && stage === 'inside' });
      ids.forEach((gid) => {
        const g = this.layers.find((l) => l.id === gid);
        if (g) out = this._applyGroupEffectList(out, g);
      });
      return out;
    }

    // Post-pass for mask sources: after every masked child has been built from the
    // raw silhouette, move the source itself by its whole group chain, innermost-first.
    _applyMaskSourceGroupEffects() {
      this.layers.forEach((layer) => {
        if (!layer || layer.isGroup || !layer.parentId || !(layer.mask && layer.mask.enabled)) return;
        if (this.effectsHidden) return;
        const chain = this.getGroupEffectChain(layer).filter((e) => fxHasActive(e.group));
        if (!chain.length) return;
        const run = (paths) => chain.reduce((acc, e) => this._applyGroupEffectList(acc, e.group), this._drawnGroupInput(layer, paths));
        if (Array.isArray(layer.effectivePaths) && layer.effectivePaths.length) {
          layer.effectivePaths = run(layer.effectivePaths);
          layer.effectiveStats = countPathPoints(layer.effectivePaths);
        }
        if (layer.visible && Array.isArray(layer.displayPaths) && layer.displayPaths.length) {
          layer.displayPaths = run(layer.displayPaths);
          layer.displayStats = countPathPoints(layer.displayPaths);
        }
      });
    }

    // Effects an owner's chain adds on top of a morph group's blend: the morph
    // group's own list, then its ancestors' up to the next morph.
    _applyMorphGroupEffects(group, paths) {
      if (this.effectsHidden) return paths;
      let out = this._applyGroupEffectList(paths, group);
      for (const anc of this.getLayerAncestors(group)) {
        if (!anc.isGroup) continue;
        if (anc.modifier && anc.modifier.type === 'morph') break;
        out = this._applyGroupEffectList(out, anc);
      }
      return out;
    }

    applyEffectsToPaths(ownerId, paths) {
      const owner = typeof ownerId === 'object' ? ownerId : this.layers.find((l) => l.id === ownerId);
      const E = this._effectsApi();
      const ctx = owner ? this.getEffectContext(owner) : null;
      if (!owner || !E || !ctx) return paths;
      return E.applyList(paths, owner.effects, { ...ctx, hidden: this.effectsHidden, effectsEnabled: owner.effectsEnabled !== false }).paths;
    }

    // Re-run effects without regenerating algorithms. Leaves reuse their raw
    // cache (a leaf without one falls back to a full generate); a group id needs
    // no leaf pass at all, because group effects live in the display pipeline.
    regenerateEffects(ownerIds, opts = {}) {
      const ids = Array.isArray(ownerIds) ? ownerIds : [ownerIds];
      // A queued time-sliced pass for the same owners is superseded by this one; one for other owners finishes first.
      if (this._fxJob) {
        if (this._fxJob.ids.every((id) => ids.includes(id))) this.cancelPendingEffects();
        else this.flushPendingEffects();
      }
      const leaves = new Set();
      ids.forEach((id) => {
        const owner = this.layers.find((l) => l.id === id);
        if (owner && !owner.isGroup) leaves.add(owner.id);
        // A group's frame is built from its leaves' base boxes; a leaf last generated before the group had
        // effects measured its raw polyline, so refresh it (its raw cache makes this cheap).
        if (owner && owner.isGroup && fxHasActive(owner)) {
          this.getLayerDescendants(owner.id).forEach((d) => {
            if (!d || d.isGroup) return;
            // A leaf last generated by a drag-preview frame holds DRAFT geometry (coarse curve fit,
            // thinned raw); the release pass must regenerate it, or a group effect release is not full quality.
            const draftLeaf = opts.preview !== true && d._pathsFromDraft === true;
            if ((d._fxBase && d._fxBase.drawn === false) || draftLeaf) leaves.add(d.id);
          });
        }
      });
      leaves.forEach((id) => {
        this.generate(id, { effectsOnly: true, skipDisplay: true, preview: opts.preview === true });
      });
      // A drag in flight (preview) runs group effects on the same coarse tier as layer effects;
      // the release pass (preview false) is the full-quality one.
      this._fxPreview = opts.preview === true;
      try {
        this.computeAllDisplayGeometry();
      } finally {
        this._fxPreview = false;
      }
    }

    setEffectsHidden(on) {
      const next = Boolean(on);
      if (next === this.effectsHidden) return;
      this.effectsHidden = next;
      const owners = this.layers.filter((l) => l && !l.isGroup && Array.isArray(l.effects) && l.effects.length).map((l) => l.id);
      this.regenerateEffects(owners);
    }

    getRenderablePaths(layer, options = {}) {
      if (!layer) return [];
      if (layer._morphConsumed) return [];
      // Scene-tree Increment B: a consumed object3d/booleanGroup3d child emits
      // nothing (the owning scene group emits its paths); a scene group serves
      // the single composed pass. Mirrors the morph check.
      if (layer._sceneConsumed) return [];
      // COMPOSED GROUP INK (morph blend / 3D scene pass). It is a real plot
      // subject like any leaf's geometry, so it runs through optimization too:
      // serve optimizedPaths when the caller asked for the optimized geometry,
      // exactly as the leaf branch below does. Before this, a group had no
      // optimizedPaths at all, so no scene path ever carried meta.lineSortOrder
      // and a scene had no draw order.
      const groupInk = groupInkPaths(layer);
      if (groupInk) {
        if (options.useOptimized && Array.isArray(layer.optimizedPaths)) return layer.optimizedPaths;
        return groupInk;
      }
      if (layer.mask?.enabled && layer.mask?.hideLayer) return [];
      // Stroke division (P0-B): divided fragments are the FINAL renderable
      // geometry — canvas, export, and stats all consume them. Null whenever
      // divisions are disabled (applyStrokeDivision clears it). preDivision
      // callers (before/after optimization stats, pre-optimization previews)
      // opt out of fragments to see the undivided source chain.
      if (!options.preDivision && Array.isArray(layer.dividedPaths)) return layer.dividedPaths;
      const { useOptimized = false } = options;
      if (layer.displayMaskActive && Array.isArray(layer.displayPaths)) return layer.displayPaths;
      if (useOptimized && Array.isArray(layer.optimizedPaths)) return layer.optimizedPaths;
      if (Array.isArray(layer.effectivePaths) && layer.effectivePaths.length) return layer.effectivePaths;
      // Mask source layers whose effective geometry was computed as empty (e.g. a mirror clipped
      // the shape off the source side) must not fall back to layer.paths — that would render the
      // raw outline and produce an empty mask circle with no content inside.
      if (layer.mask?.enabled && layer.effectiveStats !== null) return layer.effectivePaths || [];
      return layer.paths || [];
    }

    computeAllDisplayGeometry() {
      this._fxPass = (this._fxPass || 0) + 1;
      this.layers.forEach((layer) => {
        if (!layer) return;
        if (layer.morphedPaths) delete layer.morphedPaths;
        if (layer._morphConsumed) delete layer._morphConsumed;
        // Scene-tree Increment B: clear last pass's scene compose flags so the
        // consumed markers + composed paths are re-derived deterministically.
        // FX-J2: a held commit (app.regen) keeps this pass's ink so a bake the worker has not delivered yet shows the previous ink.
        if (layer._sceneInkPrev) layer._sceneInkPrev = null;
        if (layer.scenePaths) { if (this._holdBakesActive && layer.scenePaths.length) layer._sceneInkPrev = layer.scenePaths; delete layer.scenePaths; }
        if (layer._sceneConsumed) delete layer._sceneConsumed;
        if (layer._sceneAssembled) delete layer._sceneAssembled;
        // Morph groups borrow the first child's pen/style as a render/export
        // fallback. Reset it each pass so a group with no visible children
        // doesn't serialize a stale child's style, and re-derivation is
        // deterministic. (_computeMorphGroups repopulates below.)
        if (layer.isGroup && layer.modifier?.type === 'morph') {
          layer.penId = null;
          layer.color = null;
          layer.strokeWidth = null;
          layer.lineCap = null;
          layer.lineJoin = null;
          layer.miterLimit = null;
          layer.dash = null;
        }
      });
      this.layers.forEach((layer) => {
        if (!layer || layer.isGroup) return;
        this.computeLayerEffectiveGeometry(layer.id);
      });
      this.refreshMaskCapabilities();
      // Compound layers depend on their children's effective geometry, so
      // rebuild their cached multipolygons now — before display geometry.
      if (window.Vectura?.PathfinderOps?.refreshAllCompounds) {
        window.Vectura.PathfinderOps.refreshAllCompounds(this);
      }
      this.layers
        .filter((layer) => layer && !layer.isGroup)
        .slice()
        .sort((a, b) => this.getLayerDepth(a) - this.getLayerDepth(b))
        .forEach((layer) => {
        if (!layer || layer.isGroup) return;
        this.computeLayerDisplayGeometry(layer.id);
      });
      this._applyMaskSourceGroupEffects();
      // Compound silhouettes read their children's DISPLAY geometry, which the
      // loop above has only just refreshed; the pre-display pass saw the
      // previous pass's. Re-derive once more (the cache signature carries a
      // geometry fingerprint, so this is a no-op unless something changed).
      if (window.Vectura?.PathfinderOps?.refreshAllCompounds) {
        window.Vectura.PathfinderOps.refreshAllCompounds(this);
      }
      this._computeMorphGroups();
      this._computeSceneGroups();
      // optimizeLayers ends by recutting stroke divisions (the division stage
      // is structurally downstream of optimization; see optimizeLayers tail).
      this.optimizeLayers(this.layers);
    }

    // Stroke division stage (P0-B): after optimization, divide each enabled
    // leaf layer's post-optimization geometry into layer.dividedPaths.
    // getRenderablePaths serves those fragments at top precedence, so the
    // canvas renderer, export, and stats consume them automatically. v1:
    // chain continuation applies WITHIN one parent path (each parent is its
    // own chain) — no cross-path chain detection — but everything routes
    // through divideChain so the continuation semantics exist.
    applyStrokeDivision(layers) {
      const StrokeDivide = window.Vectura?.StrokeDivide;
      (layers || this.layers).forEach((layer) => {
        if (!layer || layer.isGroup) return;
        // Reset first so the source read below sees pre-division geometry.
        layer.dividedPaths = null;
        if (!StrokeDivide) return; // script tag missing — degrade to a no-op
        const divisions = this.ensureLayerDivisions(layer);
        if (!divisions || !divisions.enabled) return;
        const source = this.getRenderablePaths(layer, { useOptimized: true });
        // Whole-list division (Inc-3): the layer's sub-paths divide as ONE
        // continuous arc-length domain, so a stroke stored as several sub-paths
        // dashes as one ruler (fixed phaseMode) instead of restarting each
        // sub-path. The whole-list call also gives weighted-pen + jitter modes a
        // stable per-path index for their deterministic seeded hashes, and the
        // fragment cap is shared natively across the list (a per-LAYER budget).
        const divideOpts = {
          // Layer curve context: curves-on layers smooth plain polylines at
          // render time, so the divider must flatten them before measuring.
          useCurves: Boolean(layer.params && layer.params.curves),
          // Deterministic seed for weighted-pen + jitter: fold the layer's own
          // stable, serialized seed into the division seed so two layers with
          // identical divisions still vary, yet every run is reproducible. No
          // live RNG — both operands are captured in the document.
          seed: this._divisionSeed(layer, divisions),
          maxFragments: StrokeDivide.MAX_FRAGMENTS,
        };
        layer.dividedPaths = StrokeDivide.divideChain(source || [], divisions, divideOpts);
      });
    }

    // Deterministic division seed (Inc-3). Combines the layer's own serialized
    // seed with the division-level seed via an integer mix, so weighted-pen +
    // jitter vary per layer yet reproduce identically on every reload / export.
    // Both operands live in the document — there is NO Math.random / Date.now.
    _divisionSeed(layer, divisions) {
      const layerSeed = Number.isFinite(layer?.params?.seed) ? (layer.params.seed | 0) : 0;
      const divSeed = Number.isFinite(divisions?.seed) ? (divisions.seed | 0) : 0;
      // Map the division seed to a mixing operand. The historical `divSeed || 1`
      // aliased seed 1 onto seed 0 (both -> operand 1), so changing the default
      // seed 0 -> 1 produced no visible change. Keep seed 0 on operand 1 (the
      // default — saved docs stay byte-identical) but route seed 1 to the
      // otherwise-unused 0 operand so it yields a distinct weighted/jitter
      // sequence. Every other seed already maps to its own operand, untouched.
      const mixSeed = divSeed === 1 ? 0 : (divSeed || 1);
      return (layerSeed ^ Math.imul(mixSeed, 0x9e3779b1)) | 0;
    }

    _computeMorphGroups() {
      const multiFn = Modifiers.applyModifierToMultiChildPaths;
      if (typeof multiFn !== 'function') return;
      const bounds = this.getBounds();
      this.layers.forEach((group) => {
        if (!isModifierLayer(group) || group.modifier?.type !== 'morph') return;
        this._refoldMorphGroup(group, bounds);
      });
    }

    // Drop the optimization cache derived from a group's PREVIOUS composed ink.
    // Called by every recompose site, so `layer.optimizedPaths` on a group is
    // either current or absent — never a stale copy the canvas could draw.
    _invalidateGroupOptimization(group) {
      if (!group) return;
      group.optimizedPaths = null;
      group.optimizedStats = null;
    }

    // Scene-tree Increment B — compose every scene GROUP once. A scene group is
    // a scene3d layer flagged isGroup + containerRole 'scene'; it COLLECTS its
    // descendant object3d/booleanGroup3d layers back into one assembled scene
    // input and runs the shared compositor over the whole set (occlusion /
    // lighting / shadow are cross-object, so one HLR pass owns every path).
    // Mirrors _computeMorphGroups.
    // ── Scene compose: draft tiers, memo, consumed-child routing ─────────────
    //
    // Thresholds (ms) for `_sceneDraftTier`. A scene whose last settled compose
    // took <= FULL_MS keeps full quality during a drag (no draft/settle pop for
    // the cheap default laws). Otherwise the law tier runs; if a law-tier frame
    // itself exceeded FLAT_MS, the rest of the gesture falls back to the flat
    // silhouette hatch. Overridable through SETTINGS for perf harnesses.
    _sceneDraftTier(group) {
      const fullMs = Number.isFinite(SETTINGS.sceneDraftFullMs) ? SETTINGS.sceneDraftFullMs : 40;
      const flatMs = Number.isFinite(SETTINGS.sceneDraftFlatMs) ? SETTINGS.sceneDraftFlatMs : 400;
      const forced = SETTINGS.sceneDraftTier;
      if (forced === 'full' || forced === 'law' || forced === 'flat') return forced;
      const lastFull = group ? group._sceneLastFullMs : null;
      if (Number.isFinite(lastFull) && lastFull <= fullMs) return 'full';
      const lastLaw = group ? group._sceneLastLawDraftMs : null;
      if (Number.isFinite(lastLaw) && lastLaw > flatMs) return 'flat';
      return 'law';
    }

    // NEW-3 — the complete input signature of one FULL scene compose: the
    // assembled scene (objects, lights, ground, styles, camera, every param),
    // the group seed (rng + noise), every bounds field, and the module-level
    // switches the compositor reads outside its params. null ⇒ do not memo.
    _sceneComposeKey(algo, assembled, bounds, group) {
      if (SETTINGS.sceneComposeMemo === false) return null;
      const V = window.Vectura || {};
      try {
        return stableSceneKey({
          assembled,
          seed: group && group.params ? group.params.seed : undefined,
          bounds,
          strokeFillDefault: V.SCENE3D_STROKE_FILL_DEFAULT,
          silProtoOff: window.__SIL_PROTO_OFF,
          silProtoTorusOn: window.__SIL_PROTO_TORUS_ON,
        });
      } catch (_) {
        return null;
      }
    }

    // Drop every memoized scene compose (e.g. after a module-level switch a
    // signature cannot see changes). The next compose of each group is real.
    invalidateSceneCompose(group) {
      if (group) this._sceneComposeMemo.delete(group);
      else this._sceneComposeMemo = new WeakMap();
    }

    // The scene GROUP that consumes this scene-tree child, or null. Requires
    // BOTH the engine's `_sceneConsumed` marker AND a live scene-group
    // ancestor, so a child just moved out of its scene (marker not yet cleared)
    // is never treated as consumed.
    _sceneOwnerGroup(layer) {
      if (!layer || layer._sceneConsumed !== true) return null;
      let g = layer.parentId ? this.layers.find((l) => l && l.id === layer.parentId) : null;
      while (g && !(g.isGroup && g.type === 'scene3d' && g.containerRole === 'scene')) {
        g = g.parentId ? this.layers.find((l) => l && l.id === g.parentId) : null;
      }
      return g || null;
    }

    _computeSceneGroups() {
      this.layers.forEach((group) => {
        if (!group || !group.isGroup) return;
        if (group.type !== 'scene3d' || group.containerRole !== 'scene') return;
        // FX-J2: an interactive commit (app.regen) holds the previous ink while the worker bakes; every other caller composes exactly.
        this._composeSceneGroup(group, this._holdBakesActive ? { holdBakes: true } : {});
      });
    }

    // Compose ONE scene group: walk its descendants in tree order, mark each
    // object3d/booleanGroup3d child _sceneConsumed (so it emits nothing on its
    // own — mirrors morph's _morphConsumed), collect them + any INLINE arrays
    // still on the group into the normalized scene input, and run scene3d's
    // generate ONCE. The composed paths live on group.scenePaths, which
    // getRenderablePaths serves for the group (mirrors group.morphedPaths). The
    // compositor math is untouched — collection only reconstructs its input.
    _composeSceneGroup(group, options = {}) {
      this._composeSceneGroupInk(group, options);
      this._applySceneGroupTransform(group);
    }

    // The scene group's own Transform (Pos X/Y, Scale X/Y, Rotation) as a point mapper, or null when it is the identity.
    // Like every other layer it acts on the FINISHED ink (scale, rotate, then translate), but it pivots on the centre of
    // the document, not the ink's bbox: a scene's bbox moves as the camera orbits, which would make a rotated or scaled
    // scene swim under a drag. The compose, its memo, the surface-lock caches and the pose snapshot never see it.
    sceneGroupPointMap(group) {
      const p = group && group.params;
      if (!p) return null;
      const num = (v, d) => (Number.isFinite(Number(v)) ? Number(v) : d);
      const posX = num(p.posX, 0); const posY = num(p.posY, 0);
      const sx = num(p.scaleX, 1); const sy = num(p.scaleY, 1); const rot = num(p.rotation, 0);
      if (posX === 0 && posY === 0 && sx === 1 && sy === 1 && rot === 0) return null;
      const { width, height } = this.currentProfile;
      const origin = { x: width / 2, y: height / 2 };
      return buildParamPostTransform({ posX, posY, scaleX: sx, scaleY: sy, rotation: rot }, origin);
    }

    // Publishes the transformed ink on `group.scenePaths` and keeps the untransformed compose on `_sceneInkRaw` (the source
    // of truth every compose path hands back). When the compose left our own transformed array in place (a job-only or
    // captured compose, or a held ink), the raw ink is re-read, so a changed transform is never applied twice or skipped.
    _applySceneGroupTransform(group) {
      if (!group || !Array.isArray(group.scenePaths)) return;
      const cur = group.scenePaths;
      const raw = (cur === group._sceneXfOut && Array.isArray(group._sceneInkRaw)) ? group._sceneInkRaw : cur;
      const map = this.sceneGroupPointMap(group);
      group._sceneXfActive = !!map;
      group._sceneInkRaw = raw;
      if (!map) { group._sceneXfOut = null; group.scenePaths = raw; return; }
      const { transform, transformMeta } = map;
      const tpt = (pt) => { const t = transform(pt); return Object.assign({}, pt, { x: t.x, y: t.y }); };
      const out = raw.map((path) => {
        if (!Array.isArray(path)) return path;
        const next = path.map(tpt);
        const meta = path.meta;
        if (meta) {
          const deep = meta.kind === 'circle' || meta.anchors || meta.shape;
          const m = deep ? transformMeta(meta) : Object.assign({}, meta);
          const tgt = meta.sceneTarget;
          if (tgt && Array.isArray(tgt.pickPolygon)) m.sceneTarget = Object.assign({}, m.sceneTarget || tgt, { pickPolygon: tgt.pickPolygon.map(tpt) });
          next.meta = m;
        }
        return next;
      });
      group._sceneXfOut = out;
      group.scenePaths = out;
      this._invalidateGroupOptimization(group);
    }

    _composeSceneGroupInk(group, options = {}) {
      const Params = window.Vectura?.Scene3D?.Params;
      const algo = Algorithms && Algorithms.scene3d;
      if (!group || !Params || typeof Params.collectSceneParams !== 'function'
        || !algo || typeof algo.generate !== 'function') return;

      const collected = [];
      // Polish P-B — object3d children by layer id, so the post-emit pass can
      // read each one's own layer.divisions bag (an object3d IS a real layer).
      const objectLayers = new Map();
      this.getLayerDescendants(group.id).forEach((layer) => {
        if (!layer) return;
        if (layer.type === 'object3d') {
          layer._sceneConsumed = true;
          if (layer.visible === false) return; // hidden ⇒ contributes nothing
          // Re-seat a ground-resting imported mesh before it is collected, so a
          // Radius/Scale change keeps its base on the ground quad.
          syncGroundRest(layer);
          objectLayers.set(layer.id, layer);
          collected.push({ kind: 'object', id: layer.id, params: layer.params });
        } else if (layer.type === 'booleanGroup3d') {
          layer._sceneConsumed = true;
          if (layer.visible === false) return;
          const children = this.getLayerChildren(layer.id)
            .filter((c) => c && c.type === 'object3d')
            .map((c) => c.id);
          collected.push({ kind: 'boolean', id: layer.id, params: layer.params, children });
        } else if (layer.type === 'sceneLight3d') {
          // Scene-tree Increment E — a light child carries one lights[] entry.
          layer._sceneConsumed = true;
          if (layer.visible === false) return; // hidden ⇒ contributes no light
          collected.push({ kind: 'light', id: layer.id, params: layer.params });
        } else if (layer.type === 'sceneGround3d') {
          // Scene-tree Increment E — a ground child enables the ground fixture.
          layer._sceneConsumed = true;
          if (layer.visible === false) return; // hidden ⇒ ground off (inline fallback)
          collected.push({ kind: 'ground', id: layer.id, params: layer.params });
        }
      });

      const prevAssembled = group._sceneAssembled;
      let assembled = Params.collectSceneParams(group.params, collected);
      // Pass stack (Scene3D.Passes): the stack is not a compose input. It is stripped here so the compose key and the memo
      // never see a pen / order / mask / eye change, and applied to the composed ink below.
      const Passes = window.Vectura?.Scene3D?.Passes;
      let passList = null;
      if (Passes && Array.isArray(group.params && group.params.passes)) {
        const prepared = Passes.prepare(assembled, group.params);
        assembled = prepared.assembled;
        passList = prepared.passes;
      }
      /* w3-scene3d: sheet / legend / reading map are post-compose features: stripped so the compose key ignores them */
      const w3 = this._w3Spec(group);
      if (w3) assembled = this._w3Strip(assembled);
      /* end w3-scene3d */
      // Scene-tree — publish the COLLECTED input so consumers that need to
      // re-derive the scene (the renderer's per-pixel pick-face pass) use the
      // same objects/lights/ground the compositor drew, not the group's raw
      // params (empty objects[] + disabled ground on a tree). Cleared and
      // re-derived every computeAllDisplayGeometry pass; never serialized.
      group._sceneAssembled = assembled;

      // Bounds built EXACTLY like generate() (penWidth from the group pen), so a
      // scene group renders byte-identically to the equivalent monolith leaf.
      const { width, height } = this.currentProfile;
      const m = SETTINGS.margin;
      const pens = Array.isArray(SETTINGS.pens) ? SETTINGS.pens : [];
      const layerPen = pens.find((pn) => pn && pn.id === group.penId) || pens[0];
      const penWidth = Number(layerPen && layerPen.width) > 0 ? Number(layerPen.width) : 0.35;
      // B1/F5 — a live drag (gizmo, camera orbit, touch, panel slider) asks for
      // a preview; `_sceneDraftTier` picks how much of the compose it may skip.
      // 'full' = the settled compose, 'law' = full compose with ribbons drawn
      // as weighted centrelines and mono laws at a coarser lattice (the Fill
      // Style stays visible), 'flat' = the legacy fastPreview silhouette hatch.
      const isPreview = options && options.preview === true;
      // FX-J2: an interactive commit holds like a preview frame (never for a captured/precomputed/job compose: those are exact).
      const holdCommit = !isPreview && options && options.holdBakes === true;
      const baseBounds = {
        width, height, m, dW: width - m * 2, dH: height - m * 2, penWidth,
        truncate: SETTINGS.truncate, fastPreview: false, preview3dQuality: SETTINGS.preview3dQuality,
      };
      // LEVEL S (surface-lock contract §13): a scene whose every fill is a surface-locked MarkSet composes from cached data
      // and ignores the draft tier, so a drag frame IS the export. Such a frame runs the full tier with no pose warp (it
      // would only approximate ink that is already exact) and keeps no pose snapshot. The gate is pose-invariant. A scene
      // whose Level S compose fell back (below) is not Level S until its next settled compose. Partly frameable scenes
      // (levelS false) keep today's warp / draft tiers.
      let levelS = false;
      if (typeof algo.levelS === 'function') {
        if (!isPreview) group._sceneLevelSFell = false;
        if (!isPreview && !(options && (options.captureJob || options.jobOnly))) group._sceneBakeOffFailed = false;
        try { levelS = !group._sceneLevelSFell && algo.levelS(assembled, baseBounds) === true; } catch (err) { levelS = false; }
        // dragPreviewOnly laws (contract A28 / A29): a scene frameable only through them is Level S WHILE DRAGGING (the light-following
        // bake); the settled compose / export (not a preview) stays the pose compose. `bounds.dragPreview` is set only then, so every
        // other scene keeps its compose key (and its release memo hit).
        if (!levelS && isPreview && !group._sceneLevelSFell) {
          try {
            const dragBounds = Object.assign({}, baseBounds, { dragPreview: true });
            if (algo.levelS(assembled, dragBounds) === true) { levelS = true; baseBounds.dragPreview = true; }
          } catch (err) { /* stays pose */ }
        }
      }
      group._sceneLevelS = levelS;
      // A Level S drag frame composes at the SETTLED quality: the renderer's draft drag quality would change the ink and give
      // the frame a different memo key than the release settle (which could then not be a memo hit).
      if (!isPreview) group._sceneExportQuality = baseBounds.preview3dQuality;
      else if (levelS && baseBounds.preview3dQuality === 'draft' && group._sceneExportQuality) baseBounds.preview3dQuality = group._sceneExportQuality;
      const tier = isPreview && !levelS ? this._sceneDraftTier(group) : 'full';
      const bounds = tier === 'full' ? baseBounds : Object.assign(baseBounds, { fastPreview: tier === 'flat' });
      if (tier === 'law') bounds.lawDraft = true;

      // POSE WARP — a preview frame whose scene differs from the last settled
      // compose only by pose (object transform, camera angles / zoom) is served
      // by carrying the settled ink through the new pose (Scene3D.PosePreview):
      // O(vertices), no generator run. The settled compose is never touched, so
      // the release / idle render stays byte-identical.
      /* w3-scene3d: a multiview / turntable sheet composes each view itself (no pose warp, no spin ring) */
      if (w3 && w3.sheet && this._w3ComposeSheet(group, algo, assembled, bounds, w3, { options, objectLayers, passList, isPreview, tier, prevAssembled })) return;
      /* end w3-scene3d */
      const PosePreview = window.Vectura && window.Vectura.Scene3D && window.Vectura.Scene3D.PosePreview;
      if (isPreview && !levelS && !(w3 && w3.sheet) && PosePreview && group._scenePose && SETTINGS.scenePoseWarp !== false) {
        let warped = null;
        try {
          const now = PosePreview.compatible(group._scenePose, assembled, bounds);
          if (now) warped = PosePreview.warp(group._scenePose, now);
        } catch (err) {
          warped = null;
        }
        if (warped) {
          this.sceneComposeStats.warps += 1;
          this.sceneComposeStats.lastTier = 'warp';
          group._pathsFromDraft = true;
          group.scenePaths = passList ? this._assembleScenePasses(group, passList, warped, assembled, bounds, null) : warped;
          if (w3) group.scenePaths = this._w3Finish(group, group.scenePaths, assembled, bounds, { draft: true }); // w3-scene3d
          group._scenePassesActive = (passList || w3) ? group.scenePaths !== warped : false;
          this._invalidateGroupOptimization(group);
          return;
        }
      }

      // NEW-3 — compose memo. Twenty-odd callers recompose every scene group
      // through computeAllDisplayGeometry (export, layer reorder, pens panel,
      // mirror-guide drags...) without touching the scene. A FULL compose whose
      // complete input signature matches the last one reuses its output; draft
      // tiers are never cached, so a draft frame can never be served as final.
      // `knownKey`: the caller already holds this exact state's compose key (a trusted spin-frame install), so the scene is not hashed again.
      const memoKey = tier === 'full' ? ((options && options.knownKey) || this._sceneComposeKey(algo, assembled, bounds, group)) : null;
      // SPIN BAKE — hand the compose input of THIS state to the caller without touching the group at all
      // (no memo read, no installed ink, `_sceneAssembled` put back): the baker aims it at poses the scene is not in.
      if (options && options.jobOnly === true) {
        group._sceneAssembled = prevAssembled;
        group._sceneJob = memoKey ? { assembled, bounds, seed: group.params.seed, memoKey, tier, objects: Array.from(objectLayers).map(([id, l]) => [id, l.params]) } : null;
        return;
      }
      const memo = memoKey ? this._sceneComposeMemo.get(group) : null;
      const modules = memoKey ? sceneModuleFingerprint(algo) : null;
      const memoHit = !!(memo && memo.key === memoKey && sameFingerprint(memo.modules, modules));
      // OFF-THREAD BAKE (W2-B2). A Level S preview frame whose MarkSets are not cached would bake on the main thread (0.1-0.65 s
      // for a mezzo sphere): it composes nothing, keeps the previous ink on screen (owner Q4: no look flip) and has the worker
      // bake and compose this state; the bakes are adopted and the ink installed when it lands. A slider scrub therefore never
      // holds the main thread for a bake, and every tick after the first coalesces into one follow-up job.
      // LOD (surface-lock contract A33): a Level S DRAG frame whose full bake is missing, for a law with a coarse form (voronoiWeb), is composed
      // from the COARSE bake (built in a fraction of the time, so the drag stays live and follows the pose) while the full bake is built in the
      // background (worker settle, else idle slices) and replaces it. The coarse ink is never memoised and never the settled / export frame.
      let lodFrame = false;
      if (isPreview && levelS && !memoHit && memoKey && !(options && (options.precomputed || options.captureJob || options.jobOnly)) && SETTINGS.sceneBakeLod !== false) {
        const SLk = window.Vectura?.Scene3D?.SurfaceLock;
        const missing = SLk && typeof SLk.canCoarse === 'function' ? this._sceneBakeMissing(group, assembled, baseBounds) : [];
        if (missing.length && missing.some((sp) => SLk.canCoarse(sp))) {
          lodFrame = true; bounds.lodDrag = true;
          this._sceneLodFullBake(group, missing);
        }
      }
      const heldInk = group.scenePaths && group.scenePaths.length ? group.scenePaths : (holdCommit ? group._sceneInkPrev : null);
      if ((isPreview || holdCommit) && levelS && !memoHit && memoKey && !(options && (options.precomputed || options.captureJob || options.jobOnly))
        && !lodFrame && heldInk && heldInk.length && !group._sceneBakeOffFailed && !baseBounds.dragPreview && this._sceneBakeHold(group, algo, assembled, baseBounds)) {
        group.scenePaths = heldInk;
        this.sceneComposeStats.bakeHolds += 1;
        this.sceneComposeStats.lastTier = 'hold';
        return;
      }
      // A worker settle still in flight was posted for a DIFFERENT state than the one composing now (an edit landed after it
      // was posted): its ink would be a stale pose, so it is cancelled here, at the moment the newer state is composed or
      // served from the memo. `finishSceneAsync` re-checks the key as well (the belt for a result that is already on its way).
      if (memoKey && !(options && (options.precomputed || options.captureJob)) && group._sceneAsyncHandle && group._sceneAsyncKey !== memoKey) {
        this._cancelStaleSettle(group);
      }

      let paths = [];
      let statusSource = null;
      this.sceneComposeStats.lastTier = tier;
      if (memoHit) {
        // A worker-composed memo keeps its ink packed until a hit actually needs it.
        if (memo.lazy && !memo.paths) {
          memo.paths = window.Vectura.Scene3D.ComposeJob.unpack(memo.lazy);
          memo.lazy = null;
        }
        paths = cloneScenePaths(memo.paths);
        statusSource = { booleanStatus: memo.booleanStatus };
        this.sceneComposeStats.hits += 1;
      } else {
        // Async settle (generateAsync): hand the compose input to the caller instead of running it.
        if (options && options.captureJob === true) {
          group._sceneJob = { assembled, bounds, seed: group.params.seed, memoKey, tier, objects: Array.from(objectLayers).map(([id, l]) => [id, l.params]) };
          return;
        }
        const rng = new SeededRNG(group.params.seed);
        const noise = new SimpleNoise(group.params.seed);
        const t0 = nowMs();
        let failed = false;
        const pre = options && options.precomputed;
        const SLStats = levelS && !pre ? (window.Vectura?.Scene3D?.SurfaceLock?.stats || null) : null;
        const fallbacks0 = SLStats ? SLStats.sceneFallbacks : 0;
        try {
          paths = pre ? pre.paths : (algo.generate(assembled, rng, noise, bounds) || []);
          // booleanStatus rides on the generate result (non-enumerable) or, for a worker compose, beside the packed ink.
          // A baked spin frame is a pose of the same scene: it keeps the status the settled compose reported.
          statusSource = pre ? { booleanStatus: pre.spin ? group.booleanStatus : pre.booleanStatus } : paths;
          // Level S generate fell back to the pose compose (a missing bake): the next frames use the pose machinery.
          if (SLStats && SLStats.sceneFallbacks !== fallbacks0) { group._sceneLevelS = false; group._sceneLevelSFell = true; }
        } catch (err) {
          console.error('[Engine] Scene group compose failed:', err);
          paths = [];
          failed = true;
        }
        const ms = pre ? pre.ms : nowMs() - t0;
        // a baked spin frame is a compose that already happened (in the worker): counted apart
        if (pre && pre.spin) this.sceneComposeStats.spinInstalls += 1; else this.sceneComposeStats.composes += 1;
        if (tier === 'full') {
          group._sceneLastFullMs = ms;
          // A scene this slow will settle through the worker after its next drag: start it now, off
          // the interaction path, so the modules are loaded by the time they are needed.
          if (ms > 100 && !pre) {
            const Client = window.Vectura && window.Vectura.Scene3D && window.Vectura.Scene3D.ComposeClient;
            if (Client && Client.available()) Client.warm().catch(() => {});
          }
          // A fresh settled measurement re-arms the law tier for the next drag.
          group._sceneLastLawDraftMs = null;
          if (memoKey && !failed && !lodFrame) {
            const bStatus = statusSource && statusSource.booleanStatus;
            this._sceneComposeMemo.set(group, pre && pre.packed
              ? { key: memoKey, modules, paths: null, lazy: pre.packed, booleanStatus: bStatus }
              : { key: memoKey, modules, paths: cloneScenePaths(paths), booleanStatus: bStatus });
          }
        } else if (tier === 'law') {
          group._sceneLastLawDraftMs = ms;
        }
      }
      // Boolean status (ok|empty|budget|draft per group id) rides on the
      // generate result when the scene module reports it; mirror it onto the
      // scene layer and each boolean group so panels can show a notice. Plain
      // runtime fields — exportState never serializes them.
      {
        const status = statusSource && statusSource.booleanStatus;
        const has = status && typeof status === 'object';
        group.booleanStatus = has ? status : undefined;
        this.getLayerDescendants(group.id).forEach((l) => {
          if (l.type === 'booleanGroup3d') l.booleanStatus = has ? status[l.id] : undefined;
        });
      }
      // Provenance (mirrors the leaf `layer._pathsFromDraft`): consumers that
      // bake the group's ink (expand / flatten) must force a full recompose.
      group._pathsFromDraft = tier !== 'full';
      // Universal output controls for 3D (Curves / Smoothing / Simplify). Runs
      // BEFORE divisions, so a dashed object dashes along the true curve rather
      // than along the chords it was fitted from (divideChain flattens via the
      // layer's own `curves` flag, which _applyObjectDivisions already reads).
      const finished = options && options.precomputed && options.precomputed.finished
        ? options.precomputed.finished
        : this._applySceneCurveFinish(paths, assembled, objectLayers, group);
      const divided = this._applyObjectDivisions(finished, objectLayers);
      group.scenePaths = passList ? this._assembleScenePasses(group, passList, divided, assembled, bounds, memoKey) : divided;
      if (w3) group.scenePaths = this._w3Finish(group, group.scenePaths, assembled, bounds, { draft: tier !== 'full', key: memoKey }); // w3-scene3d
      // A stack that changes the ink makes the pre-rastered spin ring (raw ink) wrong: the renderer leaves the ring off.
      group._scenePassesActive = (passList || w3) ? group.scenePaths !== divided : false;
      group._sceneInkPrev = null;
      group._sceneLodFrame = lodFrame;
      if (tier === 'full') group._sceneSettledKey = lodFrame ? null : memoKey;
      // Lift the settled ink for the drag preview (null when the scene is not
      // warpable; never throws into the compose).
      if (tier === 'full') {
        group._scenePose = null;
        if (group._scenePoseLift) { group._scenePoseLift.cancel(); group._scenePoseLift = null; }
        if (PosePreview && SETTINGS.scenePoseWarp !== false && !group._sceneLevelS) {
          try {
            if (options && options.precomputed) {
              // after a worker settle the lift is time-sliced so it never holds the main thread
              const settledPaths = divided;
              const seq = (group._sceneSeq = (group._sceneSeq || 0) + 1);
              group._scenePoseLift = PosePreview.snapshotSliced(assembled, bounds, settledPaths, (snap) => {
                group._scenePoseLift = null;
                if (group._sceneSeq === seq) group._scenePose = snap;
              });
            } else { group._sceneSeq = (group._sceneSeq || 0) + 1; group._scenePose = PosePreview.snapshot(assembled, bounds, divided); }
          } catch (err) { group._scenePose = null; }
        }
      }
      // The composed ink is the source of truth; anything derived from the
      // PREVIOUS compose is now stale. generate() recomposes a scene group
      // outside the optimize pass (Increment D — scene-object drags), so
      // without this the canvas would keep drawing the previous pass's
      // optimizedPaths: a ghost scene frozen at the drag's start position.
      // computeAllDisplayGeometry re-runs optimizeLayers immediately after its
      // own compose pass, so nothing is lost there.
      this._invalidateGroupOptimization(group);
    }

    /* w3-scene3d: multiview / turntable sheets, vector legend, reading maps (Scene3D.Sheet, Scene3D.ReadingMap) */
    // The normalized w3 features of a scene group, or null when it has none (every existing scene).
    _w3Spec(group) {
      const p = group && group.params;
      if (!p || (p.sheet === undefined && p.legend === undefined && p.readMap === undefined && p.sharedHatch === undefined)) return null; // w4-scene3d: sharedHatch
      const S3 = window.Vectura?.Scene3D;
      if (!S3) return null;
      const sheet = S3.Sheet ? S3.Sheet.normalizeSheet(p.sheet) : null;
      const legend = S3.Sheet ? S3.Sheet.normalizeLegend(p.legend) : null;
      const read = S3.ReadingMap ? S3.ReadingMap.normalize(p.readMap) : null;
      const shared = S3.SharedHatch ? S3.SharedHatch.normalize(p.sharedHatch) : null; // w4-scene3d
      return sheet || legend || read || shared ? { sheet, legend, read, shared } : null;
    }

    _w3Strip(assembled) {
      if (!assembled || typeof assembled !== 'object') return assembled;
      const out = { ...assembled };
      delete out.sheet; delete out.legend; delete out.readMap; delete out.sharedHatch; // w4-scene3d
      return out;
    }

    // Document mm per scene unit at the scene centre (the legend's scale bar).
    _w3MmPerUnit(camera) {
      const c = camera || {};
      const zoom = Number.isFinite(Number(c.zoom)) ? Number(c.zoom) : 1;
      if (c.projection === 'perspective') {
        const f = Number.isFinite(Number(c.focalLength)) ? Number(c.focalLength) : 520;
        const d = Number.isFinite(Number(c.cameraDistance)) ? Number(c.cameraDistance) : 620;
        return (f * zoom) / Math.max(1, f + d);
      }
      return zoom;
    }

    // Reading map on one view's ink. The field is cached on the group by compose key (a pen / band edit never rasters again).
    _w3ReadMap(group, paths, assembled, bounds, spec, opts = {}) {
      const S3 = window.Vectura?.Scene3D;
      if (!spec || !S3?.ReadingMap || !S3.Passes) return paths;
      const draft = Boolean(opts.draft);
      const ck = opts.key ? `${opts.key}|${spec.channel}|${draft ? 'd' : 'f'}` : null;
      let field = ck && group._w3Field && group._w3Field.key === ck ? group._w3Field.field : null;
      if (!field) {
        try { field = S3.ReadingMap.buildField(assembled, bounds, spec.channel, { draft }); } catch (err) { field = null; }
        if (ck) group._w3Field = { key: ck, field };
      }
      if (!field) return paths;
      try { return S3.ReadingMap.apply(paths, field, spec, S3.Passes.familyOf, S3.Passes.isOccluded); } catch (err) { console.error('[Engine] Reading map failed:', err); return paths; }
    }

    /* w4-scene3d: the shared-screen hatch fill law (Scene3D.SharedHatch). Face tone comes from the reading map's Light field. */
    _w4SharedHatch(group, paths, assembled, bounds, spec, opts = {}) {
      const S3 = window.Vectura?.Scene3D;
      if (!spec || !S3?.SharedHatch || !S3.ReadingMap || !S3.Passes) return paths;
      const draft = Boolean(opts.draft);
      const ck = opts.key ? `${opts.key}|light|${draft ? 'd' : 'f'}` : null;
      let field = ck && group._w3Field && group._w3Field.key === ck ? group._w3Field.field : null;
      if (!field) {
        try { field = S3.ReadingMap.buildField(assembled, bounds, 'light', { draft }); } catch (err) { field = null; }
        if (ck) group._w3Field = { key: ck, field };
      }
      try {
        const res = S3.SharedHatch.apply(paths, field, spec, { familyOf: S3.Passes.familyOf, isOccluded: S3.Passes.isOccluded }, bounds);
        group._w4SharedNotice = res.notice || null;
        return res.paths;
      } catch (err) { console.error('[Engine] Shared hatch failed:', err); return paths; }
    }
    /* end w4-scene3d */

    // The finished single-view ink: reading map, then the legend. The same array when neither is on.
    _w3Finish(group, paths, assembled, bounds, opts = {}) {
      const w3 = this._w3Spec(group);
      if (!w3) return paths;
      let out = paths;
      if (w3.shared) out = this._w4SharedHatch(group, out, assembled, bounds, w3.shared, opts); // w4-scene3d
      if (w3.read) out = this._w3ReadMap(group, out, assembled, bounds, w3.read, opts);
      if (w3.legend && !w3.sheet) {
        const S3 = window.Vectura.Scene3D;
        const extra = S3.Sheet.legendPaths(w3.legend, {
          width: bounds.width, height: bounds.height, margin: bounds.m, camera: assembled.camera,
          lights: assembled.lights, mmPerUnit: this._w3MmPerUnit(assembled.camera),
        });
        if (extra.length) out = out.concat(extra);
      }
      return out;
    }

    // Moves paths by (dx, dy) document mm: points, curve anchors and picking geometry.
    _w3Move(paths, dx, dy) {
      if (!dx && !dy) return paths;
      const map = buildParamPostTransform({ posX: dx, posY: dy, scaleX: 1, scaleY: 1, rotation: 0 }, { x: 0, y: 0 });
      const { transform, transformMeta } = map;
      const tpt = (pt) => { const t = transform(pt); return Object.assign({}, pt, { x: t.x, y: t.y }); };
      return paths.map((path) => {
        if (!Array.isArray(path)) return path;
        const next = path.map(tpt);
        const meta = path.meta;
        if (meta) {
          const deep = meta.kind === 'circle' || meta.anchors || meta.shape;
          const m = deep ? transformMeta(meta) : Object.assign({}, meta);
          const tgt = meta.sceneTarget;
          if (tgt && Array.isArray(tgt.pickPolygon)) m.sceneTarget = Object.assign({}, m.sceneTarget || tgt, { pickPolygon: tgt.pickPolygon.map(tpt) });
          next.meta = m;
        }
        return next;
      });
    }

    // The sheet: one compose per view at its camera, one common scale, one grid cell each. True when it installed the ink.
    _w3ComposeSheet(group, algo, assembled, bounds, w3, ctx) {
      const S3 = window.Vectura?.Scene3D;
      const { options, objectLayers, passList, tier, prevAssembled } = ctx;
      if (!S3?.Sheet || !S3.Passes) return false;
      if (options && options.precomputed) return false;
      if (options && (options.jobOnly === true || options.captureJob === true)) {
        group._sceneJob = null;
        if (options.jobOnly === true) group._sceneAssembled = prevAssembled;
        return true;
      }
      const Sheet = S3.Sheet;
      const W = bounds.width; const H = bounds.height; const m = bounds.m;
      const sheet = w3.sheet;
      const camera = assembled.camera || {};
      const views = Sheet.viewList(sheet, camera);
      const labelH = sheet.labels ? Sheet.LABEL_SIZE + 3 : 0;
      const area = { x: m, y: m, w: W - 2 * m, h: H - 2 * m };
      if (w3.legend) {
        const strip = Sheet.legendSize(w3.legend).h + sheet.gap;
        area.h -= strip;
        if (w3.legend.corner.startsWith('t')) area.y += strip;
      }
      const cells = Sheet.layoutCells(views.length, area, sheet.gap, labelH);
      if (!cells.length) return false;
      const memoKey = tier === 'full' ? `${this._sceneComposeKey(algo, assembled, bounds, group)}|w3|${JSON.stringify([w3.sheet, w3.read])}` : null;
      const memo = group._w3SheetMemo;
      let placed;
      let scale = 1;
      if (memoKey && memo && memo.key === memoKey && sameFingerprint(memo.modules, sceneModuleFingerprint(algo))) {
        placed = cloneScenePaths(memo.paths);
        scale = memo.scale;
      } else {
        const seed = group.params.seed;
        const run = (va, b) => algo.generate(va, new SeededRNG(seed), new SimpleNoise(seed), b) || [];
        const flat = Object.assign({}, bounds, { fastPreview: true });
        const baseZoom = Number.isFinite(Number(camera.zoom)) ? Number(camera.zoom) : 1;
        const isBackdrop = (p) => { const f = S3.Passes.familyOf(p); return f === 'ground' || f === 'shadow'; };
        try {
          const boxes = views.map((v) => Sheet.bboxOf(run(Object.assign({}, assembled, { camera: Object.assign({}, camera, v.camera) }), flat), isBackdrop));
          const common = Sheet.commonScale(boxes, cells, 1.5);
          scale = common > 0 ? Math.min(40 / baseZoom, Math.max(0.05 / baseZoom, common)) : 1;
          placed = [];
          views.forEach((v, i) => {
            const cell = cells[i];
            const va = Object.assign({}, assembled, { camera: Object.assign({}, camera, v.camera, { zoom: baseZoom * scale }) });
            const raw = run(va, bounds);
            const finished = this._applySceneCurveFinish(raw, va, objectLayers, group);
            const divided = this._applyObjectDivisions(finished, objectLayers);
            let ink = passList ? this._assembleScenePasses(group, passList, divided, va, bounds, null) : divided;
            if (w3.shared) ink = this._w4SharedHatch(group, ink, va, bounds, w3.shared, { draft: tier !== 'full' }); // w4-scene3d
            if (w3.read) ink = this._w3ReadMap(group, ink, va, bounds, w3.read, { draft: tier !== 'full' });
            const pic = cell.picture;
            const box = Sheet.bboxOf(ink, isBackdrop);
            const dx = box ? pic.x + pic.w / 2 - (box.x0 + box.x1) / 2 : 0;
            const dy = box ? pic.y + pic.h / 2 - (box.y0 + box.y1) / 2 : 0;
            // ground and cast shadow stay inside the picture box (clipped in the view's own frame, then moved with it)
            const rect = { x0: pic.x - dx, y0: pic.y - dy, x1: pic.x + pic.w - dx, y1: pic.y + pic.h - dy };
            const solid = []; const backdrop = [];
            ink.forEach((p) => { (Array.isArray(p) && isBackdrop(p) ? backdrop : solid).push(p); });
            this._w3Move(solid.concat(Sheet.clipPathsToRect(backdrop, rect)), dx, dy).forEach((p) => placed.push(p));
            if (sheet.labels) {
              const lab = Sheet.lettering(v.label, 0, 0, Sheet.LABEL_SIZE, { algorithm: 'scene3d', kind: 'sceneLegend', legend: 'view-label' });
              const ox = cell.x + (cell.w - lab.width) / 2; const oy = cell.labelY + 1.5;
              lab.paths.forEach((p) => { p.forEach((pt) => { pt.x += ox; pt.y += oy; }); placed.push(p); });
            }
          });
        } catch (err) {
          console.error('[Engine] Scene sheet compose failed:', err);
          return false;
        }
        if (memoKey) group._w3SheetMemo = { key: memoKey, modules: sceneModuleFingerprint(algo), paths: cloneScenePaths(placed), scale };
      }
      let out = placed;
      if (w3.legend) {
        out = out.concat(Sheet.legendPaths(w3.legend, {
          width: W, height: H, margin: m, camera, lights: assembled.lights, mmPerUnit: this._w3MmPerUnit(camera) * scale,
        }));
      }
      group.scenePaths = out;
      group._scenePassesActive = true;
      group._pathsFromDraft = tier !== 'full';
      group._sceneInkPrev = null;
      group._sceneLodFrame = false;
      group._sceneSettledKey = null;
      group._scenePose = null;
      this.sceneComposeStats.lastTier = tier;
      this._invalidateGroupOptimization(group);
      return true;
    }
    /* end w3-scene3d */

    // The drawn ink of a composed scene under its pass stack. The tone sampler (only built when a pass has a tone mask) is
    // cached on the group by compose key, so a pen / order / eye / visibility edit never rebuilds it.
    _assembleScenePasses(group, passList, paths, assembled, bounds, key) {
      const Passes = window.Vectura?.Scene3D?.Passes;
      if (!Passes || !passList) return paths;
      /* w2-scene3d */
      // One sampler per (compose key, mode): plain or with light occlusion. A frame with no compose key (the drag warp tier)
      // builds the occluded one on a coarse grid and caches it by the pose-less state, so orbiting stays lag-free.
      // The no-key frame is keyed by its own pose-less-hash state (the assembled params), so repeated frames at one state hit; every
      // draft sampler is also ray-budgeted (Passes.DRAFT_RAY_BUDGET), so a fresh pose per drag frame stays bounded.
      let draftKey = null;
      const stateKey = () => {
        if (key) return key;
        if (draftKey === null) {
          try { const j = JSON.stringify(assembled); draftKey = j && j.length < 400000 ? `draft:${j}` : ''; } catch (err) { draftKey = ''; }
        }
        return draftKey || null;
      };
      const sampler = (occlusion) => {
        const draft = Boolean(occlusion) && (!key || group._pathsFromDraft === true);
        const mode = occlusion ? (draft ? 'occDraft' : 'occ') : 'plain';
        const ck = stateKey();
        const cache = group._scenePassTone;
        if (ck && cache && cache.key === ck && cache[mode] !== undefined) return cache[mode];
        let made = null;
        try { made = Passes.buildToneSampler(assembled, bounds, { occlusion: Boolean(occlusion), draft }); } catch (err) { made = null; }
        if (ck) {
          const keep = cache && cache.key === ck ? cache : { key: ck };
          keep[mode] = made;
          group._scenePassTone = keep;
        }
        return made;
      };
      /* end w2-scene3d */
      try { return Passes.assemble(paths, passList, { sampler }); } catch (err) { console.error('[Engine] Scene pass stack failed:', err); return paths; }
    }

    // The Level S MarkSets of this scene state that are not in the SurfaceLock cache (the BakeSpecs). Read-only.
    _sceneBakeMissing(group, assembled, bounds) {
      const algo = Algorithms && Algorithms.scene3d;
      const SLock = window.Vectura?.Scene3D?.SurfaceLock;
      if (!algo || typeof algo.levelSBakeSpecs !== 'function' || !SLock || typeof SLock.missingBakes !== 'function') return [];
      try { return SLock.missingBakes(algo.levelSBakeSpecs(assembled, bounds)); } catch (err) { return []; }
    }

    // The full bake behind a coarse LOD drag frame. Off-thread when a worker is available (the existing bake settle: its bakes are adopted into
    // this cache), else one bake per idle slice (SurfaceLock.prewarm). When it lands the group is recomposed at the current pose, which now hits.
    _sceneLodFullBake(group, missing) {
      if (group._sceneLodBaking) return;
      const SLk = window.Vectura?.Scene3D?.SurfaceLock;
      const client = SETTINGS.sceneBakeOffThread === false ? null : this._sceneBakeClient();
      const noiseImages = window.Vectura?.NOISE_IMAGES;
      if (client && client.available() && !(noiseImages && Object.keys(noiseImages).length)) { this._scheduleBakeSettle(group); return; }
      if (!SLk || typeof SLk.prewarm !== 'function') return;
      group._sceneLodBaking = SLk.prewarm(missing, { done: () => {
        group._sceneLodBaking = null;
        if (!group._sceneLodFrame) return;
        try { this._composeSceneGroup(group, { preview: true }); } catch (err) { /* the next frame recomposes */ }
        this._notifySceneInk(group);
      } });
    }

    // The worker client the preview bake settles run on: its own worker (never the release settle's, whose single in-flight job a
    // second `run` would orphan). Tests may set `engine.sceneBakeClient`.
    _sceneBakeClient() {
      if (this.sceneBakeClient) return this.sceneBakeClient;
      const Client = window.Vectura?.Scene3D?.ComposeClient;
      if (!Client || typeof Client.create !== 'function' || !Client.available()) return null;
      this.sceneBakeClient = Client.create();
      return this.sceneBakeClient;
    }

    // True when this Level S preview frame must wait for a worker bake (the caller then keeps the previous ink). Also schedules it.
    _sceneBakeHold(group, algo, assembled, bounds) {
      if (SETTINGS.sceneBakeOffThread === false) return false;
      const noiseImages = window.Vectura?.NOISE_IMAGES;
      if (noiseImages && Object.keys(noiseImages).length) return false;
      const client = this._sceneBakeClient();
      if (!client || !client.available()) return false;
      if (!this._sceneBakeMissing(group, assembled, bounds).length) return false;
      this._scheduleBakeSettle(group);
      return true;
    }

    // One worker bake+compose at a time per group; every preview state that lands while it runs only flags a follow-up for the
    // LATEST state (a worker is never cancelled mid-scrub: terminating it would reload every module).
    _scheduleBakeSettle(group) {
      const st = group._sceneBakeSettle || (group._sceneBakeSettle = { running: false, again: false });
      if (st.running) { st.again = true; return; }
      st.running = true; st.again = false;
      this._previewStatus('refine', group);
      const finish = (installed, failed) => {
        st.running = false;
        if (!(st.again && !failed)) this._previewStatus('ready', group);
        if (failed) group._sceneBakeOffFailed = true;
        if (installed) this._notifySceneInk(group);
        if (st.again && !failed) this._scheduleBakeSettle(group);
      };
      let ctx = null;
      try { ctx = this.beginSceneAsync(group.id, { client: this._sceneBakeClient(), lazy: true }); } catch (err) { ctx = null; }
      if (!ctx) { finish(false, true); return; }
      this.sceneComposeStats.bakeSettles += 1;
      if (ctx.done) { finish(true, false); return; }
      ctx.promise.then((res) => this._unpackFinishedSliced(res)).then((res) => this.finishSceneAsync(ctx, res))
        .then((ok) => finish(!!ok, false), () => finish(false, true));
    }

    // Draft-then-refine chip (src/ui/preview-status.js). Observation only; never throws into the engine.
    _previewStatus(kind, group) {
      try {
        const S = window.Vectura && window.Vectura.UI && window.Vectura.UI.PreviewStatus;
        if (S && typeof S[kind] === 'function') S[kind]('scene:' + group.id);
      } catch (err) { /* the chip is optional */ }
    }

    _notifySceneInk(group) {
      try {
        if (typeof this.onSceneInkReady === 'function') this.onSceneInkReady(group);
        else if (window.app && typeof window.app.render === 'function') window.app.render();
      } catch (err) { /* a redraw failure must not break the engine */ }
    }

    // Non-blocking settle. Composes the scene group that owns `layerId` in a Web Worker
    // (Scene3D.ComposeClient) and installs the result exactly as a synchronous full compose would:
    // the same prefix runs here, the generator runs there, so the ink is byte-identical.
    // Resolves true when the group now holds the settled ink, false when the caller must fall back
    // to the synchronous `generate` (no worker, not a scene, result stale or cancelled).
    // Split in two so a caller that must hold document settings (the Start Page scene session) can
    // do each half under them: beginSceneAsync posts the job, finishSceneAsync installs the result.
    beginSceneAsync(layerId, opts) {
      const layer = this.layers.find((l) => l.id === layerId);
      const group = layer && (layer.isGroup ? layer : this._sceneOwnerGroup(layer));
      const Client = (opts && opts.client) || (window.Vectura && window.Vectura.Scene3D && window.Vectura.Scene3D.ComposeClient);
      if (!group || group.type !== 'scene3d' || group.containerRole !== 'scene' || !Client || !Client.available()) return null;
      const noiseImages = window.Vectura.NOISE_IMAGES;
      if (noiseImages && Object.keys(noiseImages).length) return null;
      { const w3s = this._w3Spec(group); if (w3s && w3s.sheet) return null; } // w3-scene3d: a sheet composes on the main thread
      group._sceneJob = null;
      this._composeSceneGroup(group, { captureJob: true });
      const job = group._sceneJob;
      group._sceneJob = null;
      if (!job) return { done: true, group };  // a memo hit: already composed
      // A Level S compose whose MarkSets are all cached (a worker bake was adopted) is one cheap frame (~10-25 ms): the worker
      // would only bake them again in its own cold cache, so it is composed here.
      if (job.tier === 'full' && job.memoKey && group._sceneLevelS && !this._sceneBakeMissing(group, job.assembled, job.bounds)) {
        this._composeSceneGroup(group, {});
        return { done: true, group };
      }
      if (!job.memoKey || job.tier !== 'full') return null;
      const V = window.Vectura || {};
      const token = (group._sceneAsyncToken = (group._sceneAsyncToken || 0) + 1);
      let handle;
      try {
        handle = Client.run({
          assembled: job.assembled, bounds: job.bounds, seed: job.seed,
          finish: {
            objectParams: job.objects,
            groupParams: group.params,
          },
          globals: { silProtoOff: window.__SIL_PROTO_OFF, silProtoTorusOn: window.__SIL_PROTO_TORUS_ON, strokeFillDefault: V.SCENE3D_STROKE_FILL_DEFAULT },
        }, opts && opts.lazy ? { lazy: true } : undefined);
      } catch (err) {
        return null;
      }
      group._sceneAsyncHandle = handle;
      group._sceneAsyncKey = job.memoKey;
      return { group, job, token, promise: handle.promise };
    }

    finishSceneAsync(ctx, res) {
      const { group, job, token } = ctx;
      // The worker's bakes are content-addressed, so they are valid whatever became of the state they were baked for.
      const SLock = window.Vectura?.Scene3D?.SurfaceLock;
      if (res && res.bakes && res.bakes.length && SLock && typeof SLock.adopt === 'function') SLock.adopt(res.bakes);
      if (group._sceneAsyncToken !== token) return false;
      group._sceneAsyncHandle = null;
      // The scene must still be the one that was posted. The current state's key is derived WITHOUT consulting the compose memo:
      // when the newer state is already memoized (an edit followed by a generate while this settle was in flight) a captured
      // job comes back empty and cannot tell the two apart, so the old pose's ink was installed under the new key.
      const now = this.sceneJobOnly(group);
      if (!now || now.memoKey !== job.memoKey) return false;
      this._composeSceneGroup(group, { precomputed: res, knownKey: job.memoKey });
      return true;
    }

    // Drop the worker settle in flight for `group` (an edit made it stale). Its promise rejects; callers fall back to a generate.
    _cancelStaleSettle(group) {
      group._sceneAsyncToken = (group._sceneAsyncToken || 0) + 1;
      const h = group._sceneAsyncHandle;
      group._sceneAsyncHandle = null;
      group._sceneAsyncKey = null;
      if (h && typeof h.cancel === 'function') { try { h.cancel(); } catch (err) { /* already gone */ } }
    }

    // The worker's finished ink arrives packed (one Float64Array per path). Turning it into point objects is 50-110 ms for a dense Scene,
    // so it is done a few milliseconds of paths at a time, one slice per task; a result that is not packed (a client without `lazy`)
    // is used as it stands. Resolves the result `finishSceneAsync` takes.
    _unpackFinishedSliced(res) {
      const Job = window.Vectura && window.Vectura.Scene3D && window.Vectura.Scene3D.ComposeJob;
      if (!res || !res.finishedPacked || !Job) return Promise.resolve(res);
      const entries = res.finishedPacked.paths || [];
      const out = [];
      let i = 0;
      const now = () => (window.performance || Date).now();
      return new Promise((resolve) => {
        const step = () => {
          const t0 = now();
          while (i < entries.length && now() - t0 < 4) out.push(Job.unpackEntry(entries[i++]));
          if (i < entries.length) setTimeout(step, 0);
          else resolve({ paths: [], finished: out, packed: res.packed, bakes: res.bakes || [], ms: res.ms, booleanStatus: res.booleanStatus });
        };
        setTimeout(step, 0);
      });
    }

    generateAsync(layerId) {
      const ctx = this.beginSceneAsync(layerId, { lazy: true });
      if (!ctx) return Promise.resolve(false);
      if (ctx.done) return Promise.resolve(true);
      return ctx.promise.then((res) => this._unpackFinishedSliced(res)).then((res) => this.finishSceneAsync(ctx, res), () => false);
    }

    // ── Spin ring support (Scene3D.SpinRing) ─────────────────────────────────────
    // The compose input of the scene in its CURRENT state, touching nothing (null when memo is off).
    sceneJobOnly(group) {
      group._sceneJob = null;
      this._composeSceneGroup(group, { jobOnly: true });
      const job = group._sceneJob;
      group._sceneJob = null;
      return job;
    }

    // The ink a baked frame draws: its packed worker output through the same tail the settle runs
    // (output finish, then per-object divisions), WITHOUT installing it. Null when the frame has no finished ink.
    spinFramePaths(group, frame) {
      const Job = window.Vectura.Scene3D.ComposeJob;
      if (!frame || !frame.finishedPacked) return null;
      const objectLayers = new Map();
      this.getLayerDescendants(group.id).forEach((l) => { if (l && l.type === 'object3d' && l.visible !== false) objectLayers.set(l.id, l); });
      return this._applyObjectDivisions(Job.unpack(frame.finishedPacked), objectLayers);
    }

    // True when some object of the scene has an enabled, non-degenerate stroke division (then a frame's ink must go through
    // _applyObjectDivisions as a whole run; otherwise it passes through unchanged and may be materialized in slices).
    spinHasDivisions(group) {
      const StrokeDivide = window.Vectura?.StrokeDivide;
      if (!StrokeDivide) return false;
      let any = false;
      this.getLayerDescendants(group.id).forEach((l) => {
        if (!l || l.type !== 'object3d' || l.visible === false) return;
        const d = this.ensureLayerDivisions(l);
        if (!d || !d.enabled) return;
        const len = typeof StrokeDivide.cycleLengthMm === 'function' ? StrokeDivide.cycleLengthMm(d) : 0;
        if (len > 1e-6) any = true;
      });
      return any;
    }

    // Install a baked frame as the group's settled ink. The scene must be exactly the one the frame was
    // composed for (same compose key, camera/object yaw already at the frame's); then the result is the
    // ink a normal full compose would have produced, byte for byte. False = not installed, caller composes.
    // `opts.trusted`: the caller has already proved the scene unchanged since the ring was baked (the renderer checks the settled key at
    // gesture start and nothing edits during a drag), so the compose key is not re-derived: hashing a dense scene costs 50-130 ms.
    installSpinFrame(group, frame, opts) {
      if (!group || !frame || !frame.finishedPacked || !frame.key || frame.exact === false) return false; // a playback frame is not the exact ink
      const trusted = !!(opts && opts.trusted);
      if (!trusted) {
        const job = this.sceneJobOnly(group);
        if (!job || job.memoKey !== frame.key) return false;
      }
      const Job = window.Vectura.Scene3D.ComposeJob;
      this._composeSceneGroup(group, { knownKey: trusted ? frame.key : undefined, precomputed: { paths: [], finished: Job.unpack(frame.finishedPacked), packed: frame.packed, ms: frame.ms, spin: true } });
      return group._sceneSettledKey === frame.key;
    }

    cancelSceneAsync(layerId) {
      const layer = this.layers.find((l) => l.id === layerId);
      const group = layer && (layer.isGroup ? layer : this._sceneOwnerGroup(layer));
      if (!group) return false;
      group._sceneAsyncToken = (group._sceneAsyncToken || 0) + 1;
      const h = group._sceneAsyncHandle;
      group._sceneAsyncHandle = null;
      if (h && typeof h.cancel === 'function') { h.cancel(); return true; }
      return false;
    }

    // "Expand into group" fidelity for a scene-tree CHILD (object3d /
    // sceneGround3d / sceneLight3d / booleanGroup3d). These children are
    // `_sceneConsumed` — they own no `.paths` of their own, and there is no
    // `Algorithms[type]` entry for any of them, so a naive `generate(child.id)`
    // silently falls back to `Algorithms.flowfield` (the engine-wide default
    // fallback in `generate()`), producing an unrelated hatch disconnected from
    // the actual rendered scene. That was the root cause of an expanded ground
    // gaining phantom hatching that didn't align with the real ground quad.
    //
    // The child's true rendered ink already exists: it is the slice of the
    // owning scene GROUP's composed `scenePaths` tagged with
    // `meta.sceneTarget.objectId === childId`. EXCEPT the ground: unlike
    // lights/objects, Scene3D.Params.collectSceneParams does NOT carry the
    // sceneGround3d child's own layer id into the assembled scene input — the
    // ground is always the single fixed sentinel id `'ground'` inside
    // scene3d.js (`record.id === 'ground'`), and cast shadows are stamped
    // with that same caster-independent sentinel. So a ground child is keyed
    // by the literal string `'ground'`, not by its own layer id (a ground
    // expand still picks up its own shadow — exactly what was on canvas).
    // Returns `null` when `layerId` is not a scene-tree child type or has no
    // owning scene group (caller falls back to ordinary `layer.paths`
    // handling); returns an array (possibly empty, e.g. a light — lights
    // stamp no geometry of their own) when it is.
    getSceneChildRenderPaths(layerId) {
      const layer = this.getLayerById(layerId);
      if (!layer) return null;
      const SCENE_CHILD_TYPES = new Set(['object3d', 'sceneGround3d', 'sceneLight3d', 'booleanGroup3d']);
      if (!SCENE_CHILD_TYPES.has(layer.type)) return null;
      const targetId = layer.type === 'sceneGround3d' ? 'ground' : layerId;
      let group = layer.parentId ? this.getLayerById(layer.parentId) : null;
      while (group && !(group.isGroup && group.type === 'scene3d' && group.containerRole === 'scene')) {
        group = group.parentId ? this.getLayerById(group.parentId) : null;
      }
      if (!group) return null;
      if (!Array.isArray(group.scenePaths) || !group.scenePaths.length) {
        this.generate(group.id);
      }
      const scenePaths = Array.isArray(group.scenePaths) ? group.scenePaths : [];
      return scenePaths.filter((p) => p && p.meta && p.meta.sceneTarget && p.meta.sceneTarget.objectId === targetId);
    }

    /**
     * Curves / Smoothing / Simplify for a composed 3D scene — the same three
     * universal controls every other algorithm has, finally reaching scene3d.
     *
     * WHY THIS STAGE HAD TO BE BUILT RATHER THAN TURNED ON
     * ----------------------------------------------------
     * `computeLayerDisplayGeometry` (where `applyCurveFit` lives) runs only on
     * non-group LEAVES, and a scene group's children are `_sceneConsumed`. So a
     * scene's ink went from `Algorithms.scene3d.generate` to the canvas with the
     * entire curve/simplify stage bypassed. There was no dead toggle to revive —
     * the stage did not exist.
     *
     * THE TWO DEFECTS THIS FIXES (measured on a detail-16 capsule)
     * -----------------------------------------------------------
     *   silhouette — `sceneEdge` paths are emitted ONE PROJECTED MESH EDGE PER
     *     PATH: 56 separate 2-point paths, each stamped `meta.straight`. A
     *     2-point path is a straight line by definition, so no fitter could ever
     *     have smoothed it. They must be CHAINED back into runs first. That is
     *     the lumpy outline.
     *   fill rings — `sceneFill` paths are honest multi-point polylines with no
     *     `straight` flag (median turn 5.5 deg). They only ever needed the fit.
     *
     * SPLIT BY ROLE — two sets of controls, one kind of line each
     * -----------------------------------------------------------
     * Those two defects have two different cures, so they get two different
     * controls. There is no cascade between them and no override checkbox:
     *
     *   BORDER  (`curves`/`smoothing`/`simplify` on the OBJECT bag, Object tab)
     *     governs every path that is NOT a fill — the chained silhouette,
     *     creases, and face outlines. It keeps its own scene → object
     *     inheritance, because those keys live on the object bag.
     *   FILL    (`fillCurves`/`fillSmoothing`/`fillSimplify` in STYLE PARAMS,
     *     Style tab) governs `meta.kind === 'sceneFill'` only. Living in
     *     style.params buys the scene → object → face cascade every other
     *     Style-tab field already has (StyleCascade.resolve, whole-style-wins) —
     *     NOT a third scoping model.
     *
     * `meta.kind === 'sceneFill'` is the whole dividing line. Chaining is a
     * BORDER operation (it re-welds the per-edge sticks), so it is gated on the
     * border side alone: a fill-only edit must never re-group the silhouette.
     *
     * The Style tab's fourth control, Fidelity, is NOT here — it is sampling
     * density along a fill line, which only the generator can supply
     * (Scene3D.SurfaceFill's `fillFidelity`). This stage cannot invent surface
     * detail after the fact and does not pretend to.
     *
     * WHICH GEOMETRY GETS CURVES
     * --------------------------
     * Exactly `Scene3D.Params.CURVED_FILL_PRIMITIVES` — the chart-wrapped set
     * that routes through SurfaceFill. Not a new parallel list: it is the same
     * set scene3d.js already uses to decide what is a curved surface, so "is
     * this surface curved?" has one answer in the repo. box / plane / solid
     * (polyhedron) / imported meshes are faceted, their straight edges are
     * EXACT, and rounding a cube's edges would be a serious regression. A CSG
     * assembly borrows its primary object's id, so a carve whose primary is
     * curved is treated as curved — matching the surface-fill rule it already
     * follows.
     *
     * The fitter's own corner detection is the second net: within a curved
     * primitive, turns past ~50 deg stay hard corners, so a cylinder's cap rims
     * and a pyramid's apex survive even though those primitives are in the set.
     *
     * SMOOTHING vs HIDDEN-LINE CLIPPING — the order, and why
     * ------------------------------------------------------
     * Hidden-line removal happens INSIDE `scene3d.generate`; this pass runs
     * strictly AFTER, on the already-clipped visible runs. That is the correct
     * order, not merely the convenient one:
     *
     *   • A fit INTERPOLATES its endpoints, so every visible run keeps the exact
     *     start/end the clipper gave it — an occlusion boundary cannot move.
     *   • Chaining is EXACT-endpoint only. Two adjacent visible edges share a
     *     mesh vertex and chain; a clipper-truncated run ends at an interpolated
     *     interior point that coincides with nothing, so a hidden stretch can
     *     never be bridged shut.
     *   • The reverse order is not even expressible here: clipping a smoothed
     *     path would have to flatten it first (the branch invariant), and the
     *     clipper would then re-emit `baked` polylines — losing the curves again
     *     at export. Fitting last is the only order that survives to the plot.
     *
     * The one accepted cost: a fitted span may bow off its chords by up to the
     * fit tolerance (0.002 of the path's OWN bbox diagonal at Simplify 0 — sub
     * pen-width at normal object sizes), so a curve can sit a hair proud of the
     * occluder it was clipped against. That is a rendering nicety, not a
     * correctness break, and it is why this is opt-in.
     *
     * DEFAULT IS OFF. No scene3d/object3d type declares `curves` in
     * ALGO_DEFAULTS, so an untouched scene reaches the early return below and
     * `paths` passes through BY REFERENCE — byte-identical, every golden intact.
     */
    _applySceneCurveFinish(paths, assembled, objectLayers, group) {
      const GU = window.Vectura?.GeometryUtils;
      const OU = window.Vectura?.OptimizationUtils;
      const Params = window.Vectura?.Scene3D?.Params;
      if (!GU || !OU || !Params || !Array.isArray(paths) || !paths.length) return paths;
      const CURVED = Params.CURVED_FILL_PRIMITIVES;
      if (!CURVED || typeof CURVED.has !== 'function') return paths;

      // Scene-level settings act as the default for objects that have not set
      // their own — one Curves switch for the whole scene, overridable per
      // object, mirroring how every other per-object 3D control resolves.
      const scenePar = (group && group.params) || {};
      const inlineById = new Map();
      (Array.isArray(scenePar.objects) ? scenePar.objects : []).forEach((o) => {
        if (o && typeof o.id === 'string') inlineById.set(o.id, o);
      });
      const primitiveById = new Map();
      (Array.isArray(assembled && assembled.objects) ? assembled.objects : []).forEach((o) => {
        if (o && typeof o.id === 'string') primitiveById.set(o.id, o.primitive);
      });

      const unit = (val) => Math.max(0, Math.min(1, Number(val) || 0));
      const wants = (s) => s.curves || s.smoothing > 0 || s.simplify > 0;

      // BORDER settings — the object's own bag, falling back to the scene bag.
      const resolveBorder = (oid) => {
        const layer = objectLayers && objectLayers.get ? objectLayers.get(oid) : null;
        const own = (layer && layer.params) || inlineById.get(oid) || {};
        const pick = (key, dflt) => (own[key] !== undefined && own[key] !== null
          ? own[key]
          : (scenePar[key] !== undefined && scenePar[key] !== null ? scenePar[key] : dflt));
        return {
          curves: pick('curves', false) === true,
          smoothing: unit(pick('smoothing', 0)),
          simplify: unit(pick('simplify', 0)),
        };
      };

      // FILL settings — the RESOLVED style's params, so face > object > scene
      // falls out of the cascade the Style tab already uses. A curved fill is
      // emitted per object (sceneTarget.faceId is null on a chart-wrapped fill),
      // so the object target is the right question to ask.
      const SC = window.Vectura?.Scene3D?.StyleCascade;
      const styleTable = (assembled && assembled.styleTable) || null;
      const resolveFill = (oid) => {
        const sp = (SC && styleTable && typeof SC.resolve === 'function')
          ? (SC.resolve(styleTable, { objectId: oid }).params || {}) : {};
        return {
          curves: sp.fillCurves === true,
          smoothing: unit(sp.fillSmoothing),
          simplify: unit(sp.fillSimplify),
        };
      };

      // Which objects actually want work AND are allowed to have it.
      const active = new Map();
      const objectIds = new Set([...primitiveById.keys(), ...inlineById.keys()]);
      objectIds.forEach((oid) => {
        const primitive = primitiveById.get(oid)
          || (inlineById.get(oid) && inlineById.get(oid).primitive);
        if (!CURVED.has(primitive)) return; // faceted ⇒ its straight edges are exact
        const border = resolveBorder(oid);
        const fill = resolveFill(oid);
        if (!wants(border) && !wants(fill)) return;
        active.set(oid, { border, fill, borderActive: wants(border) });
      });
      if (!active.size) return paths; // untouched default ⇒ byte-identical passthrough

      const ownerOf = (p) => {
        const t = p && p.meta && p.meta.sceneTarget;
        return t && typeof t.objectId === 'string' ? t.objectId : null;
      };
      const isFill = (p) => !!(p && p.meta && p.meta.kind === 'sceneFill');
      // Chaining is BORDER work: an object whose only edit is on the fill side
      // must leave its per-edge silhouette sticks exactly as emitted.
      const chainableOwner = (p) => {
        const oid = ownerOf(p);
        const s = oid ? active.get(oid) : null;
        return s && s.borderActive ? oid : null;
      };

      // ── 1. Chain the per-edge sticks back into runs ─────────────────────────
      // Only the per-edge emitters (`sceneEdge` / `sceneFace`) are fragmented;
      // fills already arrive as polylines and are left alone so a hatch can
      // never weld to its neighbour. The key merges only paths that agree on
      // owner, edge class, occlusion and EVERY styling field (pen, dash, edge
      // style overlay) — so a chain is always one continuous, identically
      // stroked run. Per-edge fields that legitimately vary along a run
      // (faceId, depth, normal) are excluded from the key; the chain carries its
      // first segment's values as the representative.
      const CHAINABLE = new Set(['sceneEdge', 'sceneFace']);
      const chainKey = (p, i) => {
        const oid = chainableOwner(p);
        const meta = (p && p.meta) || {};
        if (!oid || !CHAINABLE.has(meta.kind)) return `x${i}`; // unique ⇒ never chained
        const t = meta.sceneTarget || {};
        const rest = {};
        Object.keys(meta).sort().forEach((k) => {
          if (k === 'sceneTarget' || k === 'anchors' || k === 'closed') return;
          rest[k] = meta[k];
        });
        return `${oid}|${t.edgeClass}|${t.occluded}|${JSON.stringify(rest)}`;
      };
      const chained = OU.chainSegmentsByEndpoint(paths, { tolerance: 1e-6, keyOf: chainKey });

      // ── 2. Fit / round, mirroring VectorEngine.generate's curve stage ───────
      const { width, height } = this.currentProfile;
      const m = SETTINGS.margin;
      const dW = width - m * 2;
      const dH = height - m * 2;

      const fitOne = (path, s) => {
        if (!Array.isArray(path) || path.length < 3) return path;
        const meta = path.meta || {};
        if (meta.kind === 'circle' || meta.baked === true) return path;
        // Smoothing wins over the plain fit, exactly as generate() orders them.
        const round = s.smoothing > 0 ? { t: s.smoothing, simplify: s.simplify } : null;
        if (!round && !s.curves) return path;
        const opts = round || { curves: true, smoothing: 0, simplify: s.simplify };
        const apply = (p) => (round ? GU.applyCornerRounding(p, opts) : GU.applyCurveFit(p, opts));
        if (meta.straight !== true) return apply(path);
        // A CHAINED edge run is no longer a single straight segment, so the
        // `straight` refusal no longer describes it. Offer it to the fitter
        // without the flag, and put the flag back untouched if the fitter
        // declines (all-corners geometry) — an un-fitted run must keep drawing
        // verbatim.
        const probe = path.map((pt) => ({ ...pt }));
        probe.meta = { ...meta };
        delete probe.meta.straight;
        const fitted = apply(probe);
        return fitted === probe ? path : fitted;
      };

      // Polyline Simplify for anything the fit did not claim — the same
      // Visvalingam-when-curved / RDP-when-not split generate() uses.
      const simplifyOne = (path, s) => {
        if (!(s.simplify > 0) || !Array.isArray(path) || path.length < 3) return path;
        const meta = path.meta || {};
        if (meta.kind === 'circle') return path;
        if (Array.isArray(meta.anchors) && meta.anchors.some((a) => a && (a.in || a.out))) return path;
        const tol = s.simplify * Math.max(dW, dH) * 0.01;
        return s.curves ? simplifyPathVisvalingam(path, tol) : simplifyPath(path, tol);
      };

      // Each path is finished by the set that OWNS its role — fill lines by the
      // Style tab's fill settings, everything else by the Object tab's border
      // settings. A path whose owning set is idle passes through by reference.
      return chained.map((path) => {
        const oid = ownerOf(path);
        const s = oid ? active.get(oid) : null;
        if (!s) return path;
        // Surface-locked marks (Level S / Level F) are the surface's own: a refit would move ink the lock already placed
        // exactly, and costs 6-19 ms a frame on the default sphere. Border and edge curves are unchanged.
        if (isFill(path) && path.meta.surfaceLocked === true) return path;
        const set = isFill(path) ? s.fill : s.border;
        if (!wants(set)) return path;
        return simplifyOne(fitOne(path, set), set);
      });
    }

    // Polish P-B — per-object stroke divisions inside a scene group. A composed
    // scene emits ALL paths on the group (its object3d children are
    // _sceneConsumed, so their own division pass never runs); this reunites each
    // object with its divisions by partitioning the group's paths on
    // meta.sceneTarget.objectId and running the SHARED StrokeDivide.divideChain
    // over that object's subset — NOT a forked divider, so Inc-0 gap-aware dedup
    // + Inc-3 grammar (weighted pen, phase modes, seeded jitter) apply verbatim
    // and a gapped object never suppresses a coincident undivided one. DEFAULT
    // (no object3d child carries divisions.enabled) returns `paths` UNCHANGED by
    // reference — byte-identical to pre-P-B.
    _applyObjectDivisions(paths, objectLayers) {
      const StrokeDivide = window.Vectura?.StrokeDivide;
      if (!StrokeDivide || !Array.isArray(paths) || !paths.length || !objectLayers || !objectLayers.size) {
        return paths;
      }
      const EPS = 1e-6;
      // Objects that carry a NON-DEGENERATE enabled division. An enabled bag whose
      // classes sum to < EPS total length makes divideChain a no-op — it returns
      // its input array UNCHANGED (see divideChain's own `cycleLen < EPS` guard).
      // Such an object must NOT be treated as active: otherwise the partition +
      // regroup below would run for zero ink change, and the "byte-identical
      // default" would only hold when every object is fully off. Mirroring the
      // divider's emptiness check keeps enabled-but-degenerate identical to off.
      const active = new Map();
      objectLayers.forEach((layer, id) => {
        const divisions = this.ensureLayerDivisions(layer);
        if (!divisions || !divisions.enabled) return;
        const cycleLen = typeof StrokeDivide.cycleLengthMm === 'function'
          ? StrokeDivide.cycleLengthMm(divisions) : 0;
        if (!(cycleLen > EPS)) return; // enabled but degenerate ⇒ a divideChain no-op
        active.set(id, { layer, divisions });
      });
      if (!active.size) return paths; // no usable override ⇒ byte-identical passthrough

      // CONTIGUITY CONTRACT: scene3d emits each object3d's paths CONTIGUOUSLY in
      // group.scenePaths — one records.forEach emits that object's faces + edges
      // together, and cast shadows stamp objectId 'ground' (not the caster). We
      // therefore reserve a slot per CONTIGUOUS RUN of an active object and divide
      // that run as ONE chain. In the normal (contiguous) case an object is a
      // SINGLE run, so this is exactly a whole-object divideChain — seam-continuous
      // phase + deterministic per-path fragment hashes, byte-identical to pre-P-B.
      // A per-POSITION splice is NOT an option: divideChain needs the whole run in
      // order for that seam-continuous phase, so fragments must pool at one slot.
      // GUARD (latent-reorder defense): if a future emit change ever interleaves
      // one object's paths with another's, that object appears in MORE THAN ONE
      // run. Pooling all its fragments at the FIRST position would silently pull
      // later blocks forward and corrupt painter's order for opaque fills — so we
      // instead divide EACH contiguous run in place (a safe local fallback that
      // preserves order) and warn. Cross-run phase continuity is the only thing
      // sacrificed, which is meaningless once the runs are interleaved anyway.
      const slots = [];           // [{ oid, paths } | path]  (result skeleton)
      const runCount = new Map(); // oid -> number of contiguous runs seen
      let openRun = null;         // the run slot currently being appended to
      let openOid = null;
      paths.forEach((path) => {
        const oid = path && path.meta && path.meta.sceneTarget && path.meta.sceneTarget.objectId;
        if (oid != null && active.has(oid)) {
          if (openOid !== oid) {
            openRun = { oid, paths: [] };
            slots.push(openRun);
            openOid = oid;
            runCount.set(oid, (runCount.get(oid) || 0) + 1);
          }
          openRun.paths.push(path);
        } else {
          slots.push(path);
          openRun = null;
          openOid = null;
        }
      });
      runCount.forEach((n, oid) => {
        if (n > 1) {
          console.warn(`[Engine] scene object ${oid} emitted non-contiguous paths (${n} runs); dividing each run separately to preserve paint order.`);
        }
      });

      const out = [];
      slots.forEach((item) => {
        if (item && item.oid != null && Array.isArray(item.paths)) {
          const { layer, divisions } = active.get(item.oid);
          const divideOpts = {
            useCurves: Boolean(layer.params && layer.params.curves),
            seed: this._divisionSeed(layer, divisions),
            maxFragments: StrokeDivide.MAX_FRAGMENTS,
          };
          StrokeDivide.divideChain(item.paths, divisions, divideOpts).forEach((f) => out.push(f));
        } else {
          out.push(item);
        }
      });
      return out;
    }

    // Pure parameter-space regeneration for morph intermediates: run an
    // algorithm at arbitrary params and apply the standard layer post-transform
    // (posX/posY/scaleX/scaleY/rotation about the geometry origin) WITHOUT
    // touching any layer. The morph modifier calls this once per blend step
    // with interpolated params, which is what turns a rotated/resized copy
    // into true in-between rotations/sizes instead of a geometry-blend tangle.
    //
    // Raw (untransformed) algorithm output is cached per core-param signature —
    // transform-only changes (child drags/resizes/rotates) reuse the cached
    // geometry and only re-apply the cheap post-transform, keeping the
    // hot-path refold at frame rate even for simulation-heavy algorithms.
    generateParamMorphPaths(type, params, opts = {}) {
      const algo = Algorithms && Algorithms[type];
      if (!algo || typeof algo.generate !== 'function') return [];
      if (!params || typeof params !== 'object') return [];
      const p = type === 'petalisDesigner'
        ? { ...params, lightSource: SETTINGS.lightSource }
        : params;

      const { width, height } = this.currentProfile;
      const m = SETTINGS.margin;
      const pens = Array.isArray(SETTINGS.pens) ? SETTINGS.pens : [];
      const pen = pens.find((pn) => pn && pn.id === opts.penId) || pens[0];
      const penWidth = Number(pen && pen.width) > 0 ? Number(pen.width) : 0.35;
      const bounds = {
        width, height, m, dW: width - m * 2, dH: height - m * 2, penWidth,
        truncate: SETTINGS.truncate, preview3dQuality: SETTINGS.preview3dQuality,
      };

      // Cache key: everything that shapes the RAW output. The post-transform
      // params are excluded — algorithms don't read them (the engine applies
      // them after generation), so a drag must not invalidate the cache.
      const core = { ...p };
      delete core.posX;
      delete core.posY;
      delete core.scaleX;
      delete core.scaleY;
      delete core.rotation;
      let key;
      try {
        key = `${type}|${width}x${height}|${m}|${penWidth}|${SETTINGS.truncate ? 1 : 0}|${JSON.stringify(core)}`;
      } catch (err) {
        key = null; // unserializable params (shouldn't happen) → skip caching
      }
      if (!this._paramMorphCache) this._paramMorphCache = new Map();
      let raw = key ? this._paramMorphCache.get(key) : null;
      if (raw && key) {
        // refresh LRU recency
        this._paramMorphCache.delete(key);
        this._paramMorphCache.set(key, raw);
      }
      if (!raw) {
        const rng = new SeededRNG(p.seed);
        const noise = new SimpleNoise(p.seed);
        try {
          raw = algo.generate(p, rng, noise, bounds) || [];
        } catch (err) {
          raw = [];
        }
        if (key) {
          this._paramMorphCache.set(key, raw);
          while (this._paramMorphCache.size > 64) {
            this._paramMorphCache.delete(this._paramMorphCache.keys().next().value);
          }
        }
      }

      const origin = computeGeometryOrigin(raw, width, height);
      const { transform, transformMeta } = buildParamPostTransform(p, origin);
      // Layer Effects: a morph child's own effects run on each regenerated
      // intermediate (local frame, pre-transform), exactly as in _generateImpl.
      if (opts.effects && !this.effectsHidden && fxHasActive(opts.effects) && this._effectsApi()) {
        const base = fxPathsBBox(raw);
        if (base) {
          const bnds = this.getBounds();
          const pageLocal = fxInverseTransform(p, origin)({ x: bnds.width / 2, y: bnds.height / 2 });
          const ctx = fxContextFromBBox(base, pageLocal, bnds, { space: 'local', resampleMm: this._fxCfg().resampleMm });
          raw = this._effectsApi().applyList(raw, opts.effects.effects, {
            ...ctx, hidden: false, effectsEnabled: opts.effects.effectsEnabled !== false,
          }).paths;
        }
      }
      const out = [];
      raw.forEach((path) => {
        if (!Array.isArray(path)) return;
        // Circle primitives (e.g. phylla dots) carry their geometry in meta
        // with an EMPTY point array — keep them; only drop true degenerates.
        if (path.length < 2 && !(path.meta && path.meta.kind === 'circle')) return;
        const t = path.map((pt) => transform(pt));
        if (path.meta) t.meta = transformMeta(path.meta);
        out.push(t);
      });
      return out;
    }

    // Refold ONE morph group's blend from its leaves' current effective
    // geometry. Self-contained (sets the consumed flags + pen/style fallback it
    // needs), so it doubles as the hot-path refold during a child drag without
    // re-running the whole document's effective/display/optimize passes.
    //
    // `liveDragIds` (Set, optional): children currently in a live drag preview.
    // The renderer rewrites their layer.paths directly and only commits
    // params.posX/rotation/scale on release, so parameter-space morphing would
    // read STALE params mid-drag and freeze the rings. Those children blend
    // geometry (which tracks the preview) until the release recompute restores
    // the parameter-space rings.
    _refoldMorphGroup(group, bounds, liveDragIds) {
      const multiFn = Modifiers.applyModifierToMultiChildPaths;
      if (typeof multiFn !== 'function' || !group) return;
      const b = bounds || this.getBounds();
      // Direct-and-nested LEAF descendants in tree order (depth-first).
      const leaves = this.getLayerDescendants(group.id).filter((l) => l && !l.isGroup);
      // Mark every leaf consumed so it does not render/export on its own.
      leaves.forEach((l) => { l._morphConsumed = true; });
      // Only VISIBLE leaves participate in the morph chain.
      const visibleLeaves = leaves.filter((l) => l.visible !== false);
      const pathsPerChild = visibleLeaves.map((child) => {
        const src = (Array.isArray(child.effectivePaths) && child.effectivePaths.length)
          ? child.effectivePaths
          : (child.paths || []);
        // effectivePaths mixes outline polylines with paint-bucket fill
        // geometry (fill paths carry meta.paintBucketFillId — see
        // paint-bucket-ops.js). The morph blends OUTLINES only; fill is
        // regenerated per intermediate ring from the child's fill records.
        const outline = [];
        const fillPaths = [];
        clonePaths(src).forEach((p) => {
          if (!Array.isArray(p)) return;
          const meta = p.meta ? { ...p.meta } : {};
          if (child.penId) meta.penId = child.penId;
          p.meta = meta;
          (meta.paintBucketFillId ? fillPaths : outline).push(p);
        });
        const fills = Array.isArray(child.fills)
          ? child.fills.map((rec) => clone(rec))
          : [];
        // Parameter-space morph inputs: algorithm children expose their
        // type+params and a pure regen callback so same-algorithm pairs can
        // interpolate params and regenerate true intermediates. Shape/compound
        // layers (manual geometry) stay geometry-blended.
        const canParamMorph = !usesManualSourceGeometry(child)
          && child.type !== 'compound'
          && !(liveDragIds && liveDragIds.has(child.id))
          && Boolean(Algorithms && Algorithms[child.type]
            && typeof Algorithms[child.type].generate === 'function');
        const morphSource = canParamMorph
          ? { type: child.type, params: clone(child.params) }
          : null;
        const regen = canParamMorph
          ? (ip) => this.generateParamMorphPaths(child.type, ip, { penId: child.penId, effects: child })
          : null;
        return { outline, fillPaths, fills, penId: child.penId || null, morphSource, regen };
      });
      let morphed = multiFn(pathsPerChild, group.modifier, b) || [];
      // Effects on the morph group itself (and its non-morph ancestors up to the
      // next morph) run on the blended ink.
      morphed = this._applyMorphGroupEffects(group, morphed);
      group.morphedPaths = morphed;
      // Same staleness rule as the scene compose: refoldMorphGroupsForLayers
      // runs on the live-drag hot path, outside the optimize sweep.
      this._invalidateGroupOptimization(group);
      // transient pen/style fallback for renderer/export/stats
      const first = visibleLeaves[0];
      if (first) {
        group.penId = first.penId;
        group.color = first.color;
        group.strokeWidth = first.strokeWidth;
        group.lineCap = first.lineCap;
        group.lineJoin = first.lineJoin;
        group.miterLimit = first.miterLimit;
        group.dash = first.dash ? JSON.parse(JSON.stringify(first.dash)) : { enabled: false, pattern: [] };
      }
    }

    // Hot-path refold for a live child drag: refold ONLY the morph groups that
    // own the dragged layers (innermost group first, so a morph nested inside a
    // morph settles before its parent reads it), reusing the leaves' already-
    // updated effective geometry. Skips the full-document effective/display/
    // optimize sweep so the in-between rings track the drag at frame rate; the
    // drag's release path still runs a full computeAllDisplayGeometry().
    refoldMorphGroupsForLayers(layerIds) {
      if (typeof Modifiers.applyModifierToMultiChildPaths !== 'function') return;
      const ids = Array.isArray(layerIds) ? layerIds : [layerIds];
      const groups = new Map();
      ids.forEach((id) => {
        const layer = this.layers.find((l) => l.id === id);
        if (!layer) return;
        this.getAncestorModifiers(layer).forEach((mod) => {
          if (mod?.modifier?.type === 'morph') groups.set(mod.id, mod);
        });
      });
      if (!groups.size) return;
      const bounds = this.getBounds();
      const liveDragIds = new Set(ids);
      [...groups.values()]
        .sort((a, b) => this.getLayerDepth(b) - this.getLayerDepth(a))
        .forEach((group) => this._refoldMorphGroup(group, bounds, liveDragIds));
    }

    resolveProfile() {
      const key = this.profileKey || SETTINGS.paperSize || 'a4';
      const base = MACHINES[key] || MACHINES.a4;
      let width = base.width;
      let height = base.height;
      if (key === 'custom') {
        const customW = SETTINGS.paperWidth;
        const customH = SETTINGS.paperHeight;
        if (Number.isFinite(customW) && customW > 0) width = customW;
        if (Number.isFinite(customH) && customH > 0) height = customH;
      }
      const orientation = SETTINGS.paperOrientation || 'landscape';
      const isLandscape = orientation === 'landscape';
      if (isLandscape && width < height) {
        [width, height] = [height, width];
      }
      if (!isLandscape && width > height) {
        [width, height] = [height, width];
      }
      return { name: base.name, width, height };
    }

    setProfile(key) {
      this.profileKey = key;
      this.currentProfile = this.resolveProfile();
    }

    // FX-J2: `holdBakes: true` (app.regen on every UI commit) keeps the previous Level S ink while a worker bakes the new one, so a
    // commit never bakes on the main thread. Export, save and import never pass it and stay synchronous and exact.
    generate(layerId, options = {}) {
      if (this._fxJob) this.flushPendingEffects(); // a queued full pass finishes before anything else generates
      const prevHold = this._holdBakesActive;
      this._holdBakesActive = !!(options && options.holdBakes === true && !isPreviewRequest(options));
      try {
        const res = this._generateImpl(layerId, options);
        /* w3-effects-b */ this._regenFollowers(layerId, options); /* end w3-effects-b */
        return res;
      } finally { this._holdBakesActive = prevHold; }
    }

    _generateImpl(layerId, options = {}) {
      const layer = this.layers.find((l) => l.id === layerId);
      if (!layer) return;
      if (layer.isGroup) {
        // Scene-tree Increment D — a scene GROUP recomposes its scenePaths on
        // generate() so scene-object drags (which call generate on the owning
        // group) refresh the canvas. Idempotent with computeAllDisplayGeometry's
        // own compose pass; the compositor math is untouched.
        // B1 — the preview/draft flag is forwarded, so gizmo drags, camera
        // orbits, touch drags and panel slider drags get a draft tier instead
        // of a full-quality compose per pointer move.
        if (layer.type === 'scene3d' && layer.containerRole === 'scene') {
          this._composeSceneGroup(layer, { preview: isPreviewRequest(options), holdBakes: options && options.holdBakes === true });
          return;
        }
        // A scene-tree container child (booleanGroup3d) owns no ink of its own,
        // but its params (op, shadow, style) drive the owning scene. app.regen()
        // generates the ACTIVE layer, so without this the Operation buttons wrote
        // the new op and nothing recomposed: the canvas never changed.
        const owner = this._sceneOwnerGroup(layer);
        if (owner) {
          if (isPreviewRequest(options)) this._composeSceneGroup(owner, { preview: true });
          else this.computeAllDisplayGeometry();
        }
        return;
      }
      // B2 — a scene-tree child consumed by a scene group emits nothing of its
      // own (getRenderablePaths returns [] for it); the owning group draws it.
      // A PREVIEW (panel slider drag) recomposes just that group at its draft
      // tier. A commit keeps the full pass below (computeAllDisplayGeometry +
      // optimize), but object3d is told it is consumed so the standalone
      // one-object render it used to run, then discard, never happens.
      const sceneOwner = this._sceneOwnerGroup(layer);
      if (sceneOwner && isPreviewRequest(options)) {
        this._composeSceneGroup(sceneOwner, { preview: true });
        return;
      }
      if (layer.type === 'compound') {
        // Compound layers derive geometry from their children via PathfinderOps.
        // computeAllDisplayGeometry() re-runs the refresh once all primitives
        // have generated, so a no-op here keeps the per-layer pass cheap.
        return;
      }

      const rng = new SeededRNG(layer.params.seed);
      const noise = new SimpleNoise(layer.params.seed);

      const { width, height } = this.currentProfile;
      const m = SETTINGS.margin;
      const dW = width - m * 2;
      const dH = height - m * 2;
      const fastPreview = Boolean(options && (options.preview === true || options.fastPreview === true));
      const baseParams =
        layer.type === 'petalisDesigner'
          ? { ...layer.params, lightSource: SETTINGS.lightSource }
          : layer.params;
      const p = fastPreview ? { ...baseParams, fastPreview: true } : baseParams;

      // The physical pen width (mm) of the layer's assigned pen — algorithms
      // that space geometry by the pen (the text banded bold's concentric fill,
      // spacing = penWidth·(1 − inkOverlap)) read it from bounds. Falls back to
      // the first pen, then a fine default, so headless callers stay stable.
      const pens = Array.isArray(SETTINGS.pens) ? SETTINGS.pens : [];
      const layerPen = pens.find((pn) => pn && pn.id === layer.penId) || pens[0];
      const penWidth = Number(layerPen && layerPen.width) > 0 ? Number(layerPen.width) : 0.35;
      const bounds = { width, height, m, dW, dH, penWidth, truncate: SETTINGS.truncate, fastPreview, preview3dQuality: SETTINGS.preview3dQuality };
      if (sceneOwner && layer.type === 'object3d') bounds._sceneConsumed = true;

      // The layer's geometry BEFORE any of this pass touches it. Captured here
      // because applyShapeAnchorRebuild rewrites a shape layer's sourcePaths in
      // place: measuring afterwards counted the already-simplified result on both
      // sides of the readout's arrow, so an expanded spiral simplified down to six
      // chords reported "Points 6 → 6" — a reduction of nothing, from nothing.
      // Count the UNSIMPLIFIED baseline. A shape layer's sourcePaths are rewritten
      // in place by every rebuild, so counting them here would report the previous
      // Simplify setting's output as this one's "before" — the arrow would creep
      // (4000 → 2085, then 2085 → 2084) instead of standing still. `originalAnchors`
      // is the untouched baseline the rebuild keeps precisely for this.
      const preCounts = usesManualSourceGeometry(layer) && Array.isArray(layer.sourcePaths)
        ? countLayerGeometry(layer.sourcePaths.map((path) => {
          const baseline = path && path.meta && path.meta.originalAnchors;
          if (!Array.isArray(baseline)) return path;
          const proxy = baseline.map((a) => ({ x: a.x, y: a.y }));
          proxy.meta = { anchors: baseline };
          return proxy;
        }))
        : null;

      // Layer Effects: `effectsOnly` reuses the cached pre-effect raw output (and its
      // sidecars, which ride on the array object) and skips the algorithm entirely.
      // The cache is replaced by every normal generate, so it can never outlive a
      // param change that went through generate(). A full-quality cache serves a
      // draft request too (slider drags); a draft cache never serves a full one.
      const fxCache = options && options.effectsOnly === true
        && layer._fxRaw && (!layer._fxRaw.fast || fastPreview) ? layer._fxRaw : null;

      // Shape layers: bake simplify/smoothing destructively into sourcePath anchors
      // (reversible — originalAnchors snapshot lives on path.meta).
      if (!fxCache && usesManualSourceGeometry(layer)) applyShapeAnchorRebuild(layer, bounds);

      const algo = Algorithms[layer.type] || Algorithms.flowfield;
      let rawPaths;
      if (fxCache) {
        rawPaths = fxCache.rawPaths;
      } else {
        try {
          rawPaths =
            usesManualSourceGeometry(layer) && layer.sourcePaths
              ? clonePaths(layer.sourcePaths)
              : algo.generate(p, rng, noise, bounds) || [];
        } catch (err) {
          console.error('[Engine] Algorithm generation failed for layer type:', layer.type, err);
          rawPaths = [];
        }
        dropNonFinitePoints(rawPaths);
        layer._fxRaw = { rawPaths, fast: fastPreview };
      }
      const helperPaths = rawPaths.helpers ? clonePaths(rawPaths.helpers) : null;
      const maskPolygons = rawPaths.maskPolygons ? clonePaths(rawPaths.maskPolygons) : null;
      // Editor glyph cells (M1 seam): text algorithm sidecar of layout cells as
      // display-space quads. Carried through the SAME transform() as the paths so
      // they land in WORLD space; recomputed every generate(), never serialized.
      const glyphsSidecar = Array.isArray(rawPaths.glyphs) ? rawPaths.glyphs : null;
      // Area-type frame (text algorithm sidecar): four corner points in display
      // space, carried through the SAME transform() as the paths so the rectangle
      // lands in WORLD space. Recomputed every generate(), never serialized.
      const frameSidecar = Array.isArray(rawPaths.textFrame) ? rawPaths.textFrame : null;
      // Area-type overset flag (transient, never serialized): true when the laid
      // text is taller than the frame, so the renderer draws the red "+" out port.
      const oversetSidecar = rawPaths.textOverset === true;
      // For shape layers the rebuild already baked smoothing/simplify into anchors;
      // zero the render-time pass so we don't double-apply on the resampled polyline.
      const isShape = usesManualSourceGeometry(layer);
      // rasterPlane's height-field blur moved to its own `mapBlur` param, so the
      // universal `smoothing` is free to apply to its projected wire output like
      // every other algorithm.
      const smooth = isShape ? 0 : Math.max(0, Math.min(1, p.smoothing ?? 0));
      const simplify = isShape ? 0 : Math.max(0, Math.min(1, p.simplify ?? 0));

      // The universal curve fit. Replaces GeometryUtils.smoothPath, which was a
      // destructive Laplacian pass: it MOVED the algorithm's sample points toward
      // their neighbours' midpoint — degrading the geometry, irreversibly, every
      // regenerate — and produced no beziers at all. What actually curved a 2D
      // layer was the renderer's draw-time midpoint-quadratic, which is not a fit
      // either: it re-anchors the path onto edge MIDPOINTS and uses the samples as
      // control points, so the drawn curve never passed through the algorithm's own
      // geometry, and the canvas and the exporter each re-derived it independently.
      //
      // Now the fit happens ONCE, here, and is carried as real bezier anchors on
      // meta. Every downstream consumer — canvas, SVG export, export preview,
      // masking, the edit verbs — reads those same anchors, so they can no longer
      // disagree about what the curve is. Sample points are never moved.
      //
      // Shape layers are excluded: applyShapeAnchorRebuild (above) already bakes
      // smoothing/simplify into their editable anchors, and double-fitting would
      // fight it. Paths that have declared their point array final (meta.straight
      // for true line segments, meta.baked for already-flattened display geometry)
      // are refused by applyCurveFit itself, which also keeps the cost off the
      // thousands of 2-point spans the 3D algorithms emit.
      // Smoothing is corner ROUNDING: the same fillet
      // mechanism as the toolbar's progressive Smooth slider and the one-shot
      // Object ▸ Smooth… verb — GeometryUtils.roundCornerAnchors: a tight,
      // faithful re-trace plus corner fillets that grow with the slider. It
      // replaces the old smoothing-ramped loose fit, which "smoothed" by
      // RESHAPING — it widened the fit tolerance and raised the corner
      // threshold with the slider, so geometry drifted and thinned instead of
      // its sharp edges rounding. Reduction stays Simplify's verb (it widens
      // the rounding fit's tolerance, never the fillet radius).
      const roundOpts = isShape || !(smooth > 0)
        ? null
        : {
          t: smooth,
          simplify,
          ...(fastPreview ? { fastPreview: true } : {}),
        };
      const curveOpts = isShape || roundOpts || p.curves !== true
        ? null
        : {
          curves: true,
          smoothing: 0,
          // Simplify is absorbed into the fit tolerance rather than run as a
          // separate decimation pass: on a fitted path the anchors ARE the
          // compact representation, and the later polyline simplify step skips
          // anchored paths precisely so it cannot strip them.
          simplify,
          // During a drag the preview may fit LOOSELY — fewer anchors, cheaper
          // fit. This must never pin an absolute tolerance: the committed fit
          // already reaches ~0.024 of the diagonal at high Smoothing/Simplify, so
          // a fixed 0.006 made the drag preview four times TIGHTER than the
          // geometry it was previewing — slower, and visibly different on
          // mouse-up. Scale the real tolerance up instead.
          ...(fastPreview ? { fastPreview: true } : {}),
        };
      const fitCurve = (path) => {
        if (roundOpts) return applyCornerRounding(path, roundOpts);
        return curveOpts ? applyCurveFit(path, curveOpts) : path;
      };
      // What Expand layer needs to reproduce this fit on a group that inherits the layer's effects.
      layer._fxFitSpec = fastPreview ? layer._fxFitSpec : {
        round: roundOpts ? { t: roundOpts.t, simplify: roundOpts.simplify } : null,
        curve: curveOpts ? { simplify: curveOpts.simplify } : null,
      };

      // The origin and the effect context come from the PRE-effect raw paths, so an
      // effect never moves the layer's transform pivot (D6).
      const origin = computeGeometryOrigin(rawPaths, width, height);
      layer.origin = origin;

      const { transform, transformMeta } = buildParamPostTransform(p, origin);

      rawPaths = this._applyLayerEffects(layer, rawPaths, { p, origin, transform, bounds: this.getBounds(), fastPreview, fitCurve, useCurves: p.curves === true });

      const transformed = rawPaths.map((path) => {
        if (!Array.isArray(path)) return path;
        const transformed = path.map((pt) => transform(pt));
        if (path.meta) transformed.meta = transformMeta(path.meta);
        return fitCurve(transformed);
      });
      if (layer.type === 'spiral' && p.close && Array.isArray(transformed[0]) && transformed[0].length > 6) {
        const path = transformed[0];
        const resolveFeather = (val) => {
          const featherVal = Math.max(0, val ?? 0);
          if (featherVal <= 1) return featherVal * 20;
          return featherVal;
        };
        const featherMm = resolveFeather(p.closeFeather);
        const buildConnection = (fromIndex, excludeCount) => {
          const from = path[fromIndex];
          if (!from) return null;
          const fromDir = (() => {
            const nextIdx = fromIndex === 0 ? 1 : fromIndex - 1;
            const next = path[nextIdx] || from;
            const dx = fromIndex === 0 ? next.x - from.x : from.x - next.x;
            const dy = fromIndex === 0 ? next.y - from.y : from.y - next.y;
            const len = Math.hypot(dx, dy) || 1;
            return { x: dx / len, y: dy / len };
          })();
          let best = null;
          for (let i = 0; i < path.length - 1; i++) {
            if (fromIndex === 0 && i < excludeCount) continue;
            if (fromIndex === path.length - 1 && i > path.length - 2 - excludeCount) continue;
            const a = path[i];
            const b = path[i + 1];
            const dx = b.x - a.x;
            const dy = b.y - a.y;
            const denom = dx * dx + dy * dy || 1;
            const t = Math.max(0, Math.min(1, ((from.x - a.x) * dx + (from.y - a.y) * dy) / denom));
            const cx = a.x + dx * t;
            const cy = a.y + dy * t;
            const dist = Math.hypot(from.x - cx, from.y - cy);
            if (!best || dist < best.dist) {
              const segLen = Math.hypot(dx, dy) || 1;
              best = {
                x: cx,
                y: cy,
                dist,
                dir: { x: dx / segLen, y: dy / segLen },
              };
            }
          }
          if (!best) return null;
          const dist = best.dist || 1;
          const feather = Math.min(dist * 0.45, featherMm || dist * 0.2);
          const c1 = {
            x: from.x + fromDir.x * feather,
            y: from.y + fromDir.y * feather,
          };
          const c2 = {
            x: best.x - best.dir.x * feather,
            y: best.y - best.dir.y * feather,
          };
          const steps = Math.max(8, Math.floor(dist / 3));
          const curve = [];
          for (let i = 0; i <= steps; i++) {
            const t = i / steps;
            const u = 1 - t;
            const x =
              u * u * u * from.x +
              3 * u * u * t * c1.x +
              3 * u * t * t * c2.x +
              t * t * t * best.x;
            const y =
              u * u * u * from.y +
              3 * u * u * t * c1.y +
              3 * u * t * t * c2.y +
              t * t * t * best.y;
            curve.push({ x, y });
          }
          // Already a densely-sampled cubic — this point array IS the curve.
          // Re-fitting it would be fitting a curve to a curve.
          curve.meta = { baked: true };
          return curve;
        };
        const skip = Math.max(4, Math.floor(path.length * 0.02));
        const endConnect = buildConnection(path.length - 1, skip);
        const startConnect = buildConnection(0, skip);
        if (endConnect) transformed.push(endConnect);
        if (startConnect) transformed.push(startConnect);
      }
      const helperTransformed = helperPaths
        ? helperPaths.map((path) => {
            if (!Array.isArray(path)) return path;
            const transformed = path.map((pt) => transform(pt));
            if (path.meta) transformed.meta = transformMeta(path.meta);
            return fitCurve(transformed);
          })
        : [];
      const transformedMaskPolygons = maskPolygons
        ? maskPolygons.map((polygon) => {
            if (!Array.isArray(polygon)) return polygon;
            const transformedPolygon = polygon.map((pt) => transform(pt));
            if (polygon.meta) transformedPolygon.meta = JSON.parse(JSON.stringify(polygon.meta));
            return transformedPolygon;
          })
        : [];
      const transformedGlyphs = glyphsSidecar
        ? glyphsSidecar.map((g) => ({
            sourceIndex: g.sourceIndex,
            lineIndex: g.lineIndex,
            isSpace: g.isSpace === true,
            quad: Array.isArray(g.quad) ? g.quad.map((pt) => transform(pt)) : [],
          }))
        : [];
      // `preCounts` is set for shape layers, whose sourcePaths applyShapeAnchorRebuild
      // has already rewritten in place — measuring them here would count the
      // simplified result on BOTH sides of the arrow, which is why an expanded
      // spiral reduced to six chords reported "Points 6 -> 6".
      const rawCounts = preCounts || countLayerGeometry(transformed);
      let finalPaths = transformed;
      if (simplify > 0) {
        const tol = simplify * Math.max(dW, dH) * 0.01;
        const useCurves = Boolean(p.curves);
        finalPaths = transformed.map((path) => {
          if (!Array.isArray(path)) return path;
          if (path.meta && path.meta.kind === 'circle') return path;
          // Native-cubic outlines (text glyphs, morph rings, curve shapes) carry
          // the TRUE curve in meta.anchors; the point array is only a flattened
          // cache. Both simplifiers call stripCurveMeta, which drops those
          // handles — degrading a mathematically-smooth curve into the faceted
          // polyline it was cached as. The handle list is already the compact
          // representation, so there is nothing to win here. The export-side
          // `linesimplify` step (simplifyPaths, below) has always guarded this;
          // the display pass did not, so any curved layer lost its curves the
          // moment the Simplify slider left zero.
          if (path.meta && Array.isArray(path.meta.anchors)
            && path.meta.anchors.some((a) => a && (a.in || a.out))) return path;
          return useCurves ? simplifyPathVisvalingam(path, tol) : simplifyPath(path, tol);
        });
      }
      const simplifiedCounts = countLayerGeometry(finalPaths);
      layer.stats = {
        rawLines: rawCounts.lines,
        rawPoints: rawCounts.points,
        simplifiedLines: simplifiedCounts.lines,
        simplifiedPoints: simplifiedCounts.points,
      };
      layer.paths = finalPaths;
      // Provenance: a fastPreview/DRAFT frame emits cheaper geometry — region
      // mappers (spiral/contour/stipple) fall back to a screen-space hatch and
      // scene3d shadows skip their booleans — for live-drag responsiveness.
      // Record it so consumers that bake `layer.paths` into new geometry (the
      // layers panel's expand/flatten) can force a full-quality regenerate
      // rather than freezing the draft cache into their output.
      layer._pathsFromDraft = fastPreview;
      layer.helperPaths = helperTransformed;
      layer.maskPolygons = transformedMaskPolygons;
      layer.glyphs = transformedGlyphs;
      layer.textFrame = frameSidecar ? frameSidecar.map((pt) => transform(pt)) : null;
      layer.textOverset = oversetSidecar;
      if (options && options.skipDisplay === true) return;
      this.computeAllDisplayGeometry();
    }

    // Stroke division config normalizer — mirrors ensureLayerOptimization.
    // Back-fills SETTINGS.divisionDefaults on layers that predate the field
    // (legacy .vectura payloads) and sanitizes via StrokeDivide. Tolerates the
    // StrokeDivide script being absent (returns the bag un-sanitized).
    ensureLayerDivisions(layer) {
      if (!layer) return null;
      if (!layer.divisions || typeof layer.divisions !== 'object') {
        layer.divisions = SETTINGS.divisionDefaults
          ? clone(SETTINGS.divisionDefaults)
          : { enabled: false, phaseMm: 0, classes: [] };
      }
      const StrokeDivide = window.Vectura?.StrokeDivide;
      if (StrokeDivide?.sanitizeDivisions) {
        const sanitized = StrokeDivide.sanitizeDivisions(layer.divisions);
        layer.divisions.enabled = sanitized.enabled;
        layer.divisions.phaseMm = sanitized.phaseMm;
        // Deferred grammar (Phase 4A Inc-3) — accepted + defaulted in LOCKSTEP
        // with StrokeDivide.sanitizeDivisions. Defaults are a no-op ('cycle',
        // 'fixed', seed 0, per-class weight 1) so a legacy bag is unchanged.
        layer.divisions.penMode = sanitized.penMode;
        layer.divisions.phaseMode = sanitized.phaseMode;
        layer.divisions.seed = sanitized.seed;
        layer.divisions.classes = sanitized.classes;
      }
      return layer.divisions;
    }

    ensureLayerOptimization(layer) {
      if (!layer) return null;
      if (!layer.optimization) {
        const base = SETTINGS.optimizationDefaults ? clone(SETTINGS.optimizationDefaults) : { bypassAll: false, steps: [] };
        layer.optimization = base;
      }
      if (!Array.isArray(layer.optimization.steps)) layer.optimization.steps = [];
      const defaults = SETTINGS.optimizationDefaults ? clone(SETTINGS.optimizationDefaults) : { bypassAll: false, steps: [] };
      const defaultSteps = Array.isArray(defaults.steps) ? defaults.steps : [];
      const defaultMap = new Map(defaultSteps.map((step) => [step.id, step]));
      const normalized = layer.optimization.steps.map((step) => ({
        ...(defaultMap.get(step.id) || {}),
        ...step,
      }));
      defaultSteps.forEach((step) => {
        if (!normalized.some((s) => s.id === step.id)) {
          normalized.push(clone(step));
        }
      });
      layer.optimization.steps = normalized;
      if (layer.optimization.bypassAll === undefined) layer.optimization.bypassAll = defaults.bypassAll ?? false;
      return layer.optimization;
    }

    optimizeLayers(layers, options = {}) {
      // Ink-owning GROUPS optimize too (layerOwnsInk): a morph blend and a 3D
      // scene's composed pass are plotted geometry, so line sort / simplify /
      // filter must reach them. Filtering `!layer.isGroup` here is why a scene
      // had no draw order at all — the composed paths never carried
      // meta.lineSortOrder, so preview, playback and export all fell back to
      // composition order.
      const targetLayers = (layers || this.layers).filter((layer) => layerOwnsInk(layer));
      if (!targetLayers.length) return new Map();
      const includePlotterOptimize = Boolean(options.includePlotterOptimize);
      const runPipeline = (layersToProcess, config) => {
        if (!config) return new Map();
        const steps = Array.isArray(config.steps) ? config.steps : [];
        const shouldRun = !config.bypassAll && steps.some((step) => step && step.enabled && !step.bypass);
        if (!shouldRun) {
          layersToProcess.forEach((layer) => {
            layer.optimizedPaths = null;
            layer.optimizedStats = null;
          });
          return new Map();
        }

        const working = new Map();
        layersToProcess.forEach((layer) => {
          // A group's source is its COMPOSED ink — `layer.paths` is empty on a
          // morph/scene group, so reading it would optimize nothing.
          const groupInk = groupInkPaths(layer);
          const sourcePaths = groupInk
            ? groupInk
            : (this.getAncestorModifiers(layer).length || this._hasActiveGroupEffect(layer))
            ? Array.isArray(layer.effectivePaths) && layer.effectivePaths.length
              ? layer.effectivePaths
              : layer.paths || []
            : layer.paths || [];
          working.set(
            layer.id,
            clonePaths(sourcePaths)
          );
        });

      const simplifyPaths = (paths, step) => {
        const tol = Math.max(0, step.tolerance ?? 0);
        if (!tol) return paths;
        const useCurves = step.mode === 'curve';
        return paths.map((path) => {
          if (!Array.isArray(path)) return path;
          if (path.meta && path.meta.kind === 'circle') return path;
          // Native-cubic outlines (text glyphs, morph rings, curve shapes) carry
          // the TRUE curve in meta.anchors; the point array is only a flattened
          // cache. Visvalingam / Douglas–Peucker both call stripCurveMeta, which
          // drops those handles — degrading a mathematically-smooth curve to a
          // faceted polyline that the draw-order overlay (and the base reveal)
          // then trace as lineTo segments. Keep such paths intact so their
          // anchors survive into optimizedPaths; the handle list is already the
          // compact representation.
          if (path.meta && Array.isArray(path.meta.anchors)
            && path.meta.anchors.some((a) => a && (a.in || a.out))) return path;
          const closed = isClosedPath(path);
          const next = useCurves ? simplifyPathVisvalingam(path, tol) : simplifyPath(path, tol);
          return closePathIfNeeded(next, closed);
        });
      };

      const filterPaths = (paths, step) => {
        const minLen = Math.max(0, step.minLength ?? 0);
        const maxLen = step.maxLength > 0 ? step.maxLength : Infinity;
        const tinyThreshold = step.removeTiny ? Math.max(minLen, 0.5) : minLen;
        return paths.filter((path) => {
          const len = pathLength(path);
          if (len < tinyThreshold) return false;
          if (len > maxLen) return false;
          return true;
        });
      };

      const multipassPaths = (paths, step) => {
        const passes = Math.max(1, Math.round(step.passes ?? 1));
        if (passes <= 1) return paths;
        const offset = Math.max(0, step.offset ?? 0);
        const jitter = Math.max(0, step.jitter ?? 0);
        const seed = step.seed ?? 0;
        const passRng = new SeededRNG(seed);
        const out = [];
        paths.forEach((path) => {
          out.push(path);
          for (let i = 1; i < passes; i++) {
            const angle = (i / passes) * Math.PI * 2;
            let dx = Math.cos(angle) * offset;
            let dy = Math.sin(angle) * offset;
            if (jitter > 0) {
              dx += (passRng.nextFloat() * 2 - 1) * jitter;
              dy += (passRng.nextFloat() * 2 - 1) * jitter;
            }
            out.push(offsetPath(path, dx, dy));
          }
        });
        return out;
      };

      const sortItems = (items, step, origin) => {
        if (!items.length) return items;
        const method = step.method || 'nearest';
        const direction = step.direction || 'none';
        const grouping = step.grouping || 'layer';
        const finalizeSorted = (sortedItems) => {
          sortedItems.forEach((item, index) => {
            if (!Array.isArray(item.path)) return;
            item.path.meta = {
              ...(item.path.meta || {}),
              lineSortOrder: index,
              lineSortGrouping: grouping,
            };
          });
          return sortedItems;
        };
        // "As drawn" preserves the algorithm's natural generation order — no
        // travel-minimizing reorder, no path reversal. It still stamps a
        // sequential lineSortOrder so the print-order overlay and the draw-order
        // reveal track the same order the art was authored in.
        if (method === 'asdrawn') return finalizeSorted(items.slice());
        const getKey = (item) => {
          const center = pathCentroid(item.path);
          if (direction === 'horizontal') return center.x;
          if (direction === 'vertical') return center.y;
          if (direction === 'radial') {
            return Math.atan2(center.y - origin.y, center.x - origin.x);
          }
          return 0;
        };
        const getNearestCandidate = (candidates, current, allowReverse) => {
          let bestIdx = 0;
          let bestDist = Infinity;
          let bestReverse = false;
          for (let i = 0; i < candidates.length; i++) {
            const item = candidates[i];
            if (!current) {
              bestIdx = i;
              bestDist = 0;
              bestReverse = false;
              break;
            }
            const { start, end } = pathEndpoints(item.path);
            const dx = start.x - current.x;
            const dy = start.y - current.y;
            let dist = dx * dx + dy * dy;
            let reverse = false;
            if (allowReverse) {
              const dx2 = end.x - current.x;
              const dy2 = end.y - current.y;
              const dist2 = dx2 * dx2 + dy2 * dy2;
              if (dist2 < dist) {
                dist = dist2;
                reverse = true;
              }
            }
            if (dist < bestDist) {
              bestDist = dist;
              bestIdx = i;
              bestReverse = reverse;
            }
          }
          return { index: bestIdx, reverse: bestReverse };
        };
        const buildDirectionalBuckets = (directionalItems) => {
          if (!directionalItems.length) return [];
          const sortedByAxis = directionalItems
            .map((item, index) => ({ item, index, axisKey: getKey(item) }))
            .sort((a, b) => {
              if (a.axisKey !== b.axisKey) return a.axisKey - b.axisKey;
              return a.index - b.index;
            });
          const positiveGaps = [];
          for (let i = 1; i < sortedByAxis.length; i++) {
            const gap = sortedByAxis[i].axisKey - sortedByAxis[i - 1].axisKey;
            if (gap > 1e-6) positiveGaps.push(gap);
          }
          const bandSize = positiveGaps.length
            ? positiveGaps[Math.floor(positiveGaps.length / 2)] * 0.5
            : 1e-6;
          const buckets = [];
          let currentBucket = [];
          let bucketStart = sortedByAxis[0].axisKey;
          sortedByAxis.forEach((entry) => {
            if (!currentBucket.length) {
              currentBucket.push(entry.item);
              bucketStart = entry.axisKey;
              return;
            }
            if (entry.axisKey - bucketStart <= bandSize) {
              currentBucket.push(entry.item);
              return;
            }
            buckets.push(currentBucket);
            currentBucket = [entry.item];
            bucketStart = entry.axisKey;
          });
          if (currentBucket.length) buckets.push(currentBucket);
          return buckets;
        };
        if (method === 'angle' || direction === 'radial') {
          return finalizeSorted(items.slice().sort((a, b) => getKey(a) - getKey(b)));
        }
        if (method === 'greedy' && direction !== 'none') {
          return finalizeSorted(items.slice().sort((a, b) => getKey(a) - getKey(b)));
        }
        const allowReverse = method === 'nearest';
        if (method === 'nearest' && (direction === 'horizontal' || direction === 'vertical')) {
          const sorted = [];
          let current = null;
          buildDirectionalBuckets(items).forEach((bucket) => {
            const remainingBucket = bucket.slice();
            while (remainingBucket.length) {
              const nextCandidate = getNearestCandidate(remainingBucket, current, allowReverse);
              const nextItem = remainingBucket.splice(nextCandidate.index, 1)[0];
              if (nextCandidate.reverse) nextItem.path = reversePath(nextItem.path);
              sorted.push(nextItem);
              current = pathEndpoints(nextItem.path).end;
            }
          });
          return finalizeSorted(sorted);
        }
        const remaining = items.slice();
        const sorted = [];
        let startIndex = 0;
        if (direction !== 'none') {
          let bestVal = Infinity;
          remaining.forEach((item, idx) => {
            const val = getKey(item);
            if (val < bestVal) {
              bestVal = val;
              startIndex = idx;
            }
          });
        }
        let currentItem = remaining.splice(startIndex, 1)[0];
        sorted.push(currentItem);
        let current = pathEndpoints(currentItem.path).end;
        while (remaining.length) {
          const nextCandidate = getNearestCandidate(remaining, current, allowReverse);
          const nextItem = remaining.splice(nextCandidate.index, 1)[0];
          if (nextCandidate.reverse) nextItem.path = reversePath(nextItem.path);
          sorted.push(nextItem);
          current = pathEndpoints(nextItem.path).end;
        }
        return finalizeSorted(sorted);
      };

      const applyLineSort = (map, step) => {
        const grouping = step.grouping || 'layer';
        const center = layersToProcess.reduce(
          (acc, layer) => {
            acc.x += layer.origin?.x ?? 0;
            acc.y += layer.origin?.y ?? 0;
            return acc;
          },
          { x: 0, y: 0 }
        );
        if (layersToProcess.length) {
          center.x /= layersToProcess.length;
          center.y /= layersToProcess.length;
        }
        if (grouping === 'combined') {
          const items = [];
          layersToProcess.forEach((layer) => {
            (map.get(layer.id) || []).forEach((path) => items.push({ layerId: layer.id, path }));
          });
          const sorted = sortItems(items, step, center);
          const nextMap = new Map(layersToProcess.map((layer) => [layer.id, []]));
          sorted.forEach((item) => {
            if (!nextMap.has(item.layerId)) nextMap.set(item.layerId, []);
            nextMap.get(item.layerId).push(item.path);
          });
          return nextMap;
        }
        if (grouping === 'pen') {
          // Effective-pen re-key (P0-B): division fragments (and auto-colorized
          // paths) carry their own meta.penId, so each PATH is bucketed by the
          // pen it will actually plot with — not its layer's pen.
          const penGroups = new Map();
          // Resolve each path's penId against the document pen SET the SAME way
          // the SVG export does (PenValidate.resolveEffectivePenId), so a
          // stale/unknown meta.penId buckets under the pen it will actually
          // plot with instead of a phantom group.
          const penSet = new Set((SETTINGS.pens || []).map((pn) => pn && pn.id));
          const resolvePen = window.Vectura.PenValidate.resolveEffectivePenId;
          layersToProcess.forEach((layer) => {
            (map.get(layer.id) || []).forEach((path) => {
              const penId = resolvePen(path && path.meta, layer.penId, penSet);
              if (!penGroups.has(penId)) penGroups.set(penId, []);
              penGroups.get(penId).push({ layerId: layer.id, path });
            });
          });
          const nextMap = new Map(layersToProcess.map((layer) => [layer.id, []]));
          penGroups.forEach((items) => {
            const sorted = sortItems(items, step, center);
            sorted.forEach((item) => {
              if (!nextMap.has(item.layerId)) nextMap.set(item.layerId, []);
              nextMap.get(item.layerId).push(item.path);
            });
          });
          return nextMap;
        }
        const nextMap = new Map();
        layersToProcess.forEach((layer) => {
          const items = (map.get(layer.id) || []).map((path) => ({ layerId: layer.id, path }));
          const sorted = sortItems(items, step, center);
          nextMap.set(
            layer.id,
            sorted.map((item) => item.path)
          );
        });
        return nextMap;
      };

      let current = working;
      steps.forEach((step) => {
        if (!step || !step.enabled || step.bypass) return;
        switch (step.id) {
          case 'linesimplify': {
            const next = new Map();
            current.forEach((paths, id) => {
              next.set(id, simplifyPaths(paths, step));
            });
            current = next;
            break;
          }
          case 'filter': {
            const next = new Map();
            current.forEach((paths, id) => {
              next.set(id, filterPaths(paths, step));
            });
            current = next;
            break;
          }
          case 'multipass': {
            const next = new Map();
            current.forEach((paths, id) => {
              next.set(id, multipassPaths(paths, step));
            });
            current = next;
            break;
          }
          case 'linesort': {
            current = applyLineSort(current, step);
            break;
          }
          default:
            break;
        }
      });

      if (includePlotterOptimize) {
        const optimize = Math.max(0, SETTINGS.plotterOptimize ?? 0);
        const tol = optimize > 0 ? Math.max(0.001, optimize) : 0;
        if (tol > 0) {
          const quant = (v) => Math.round(v / tol) * tol;
          // Direction-agnostic hash: linesort reverses paths to minimize pen
          // travel, so the same physical line can come out of optimization
          // forward in one layer and reversed in another. Hashing both
          // directions and picking the lexicographically smaller string
          // collapses those into a single key.
          const pathKey = (path) => {
            if (path && path.meta && path.meta.kind === 'circle') {
              const cx = path.meta.cx ?? path.meta.x ?? 0;
              const cy = path.meta.cy ?? path.meta.y ?? 0;
              const r = path.meta.r ?? path.meta.rx ?? 0;
              return `c:${quant(cx)},${quant(cy)},${quant(r)}`;
            }
            if (!Array.isArray(path)) return '';
            const tokens = path.map((pt) => `${quant(pt.x)},${quant(pt.y)}`);
            const fwd = tokens.join('|');
            const rev = tokens.slice().reverse().join('|');
            return fwd <= rev ? fwd : rev;
          };
          // Effective-pen re-key (P0-B) + gap-aware division dedup (Fix-A): each
          // path dedupes in the bucket of the pen it actually plots with. The
          // shared two-pass StrokeDivide deduper keys division fragments at THIS
          // pass's own tolerance (same namespace as pathKey) so a coincident
          // undivided duplicate of a gapless single-pen retrace inks once
          // (order-independent), while a gapped/multi-pen division never
          // suppresses a coincident solid (the solid inks the gaps). All three
          // consumers (here, computeStats, SVG export) drive the same deduper so
          // their surviving sets agree.
          const SD = window.Vectura?.StrokeDivide;
          const deduper = SD ? SD.createPlotDeduper(quant, pathKey) : null;
          // Resolve penId against the pen SET the same way export/computeStats
          // do, so a stale meta.penId dedupes in the bucket it actually plots in.
          const penSet = new Set((SETTINGS.pens || []).map((pn) => pn && pn.id));
          const penOf = (layer, path) => window.Vectura.PenValidate.resolveEffectivePenId(path && path.meta, layer.penId, penSet);
          if (deduper) {
            layersToProcess.forEach((layer) => {
              (current.get(layer.id) || []).forEach((path) => {
                deduper.claim(penOf(layer, path), path && path.meta);
              });
            });
          }
          layersToProcess.forEach((layer) => {
            const deduped = [];
            (current.get(layer.id) || []).forEach((path) => {
              if (deduper && !deduper.keep(penOf(layer, path), layer.id, path && path.meta, path)) return;
              deduped.push(path);
            });
            current.set(layer.id, deduped);
          });
        }
      }

      layersToProcess.forEach((layer) => {
        const next = current.get(layer.id) || [];
        layer.optimizedPaths = next;
        layer.optimizedStats = countPathPoints(next);
      });
      return current;
      };

      if (options.config) {
        const result = runPipeline(targetLayers, options.config);
        // Division is structurally downstream of optimization: recut here so
        // direct optimizeLayers callers (optimization panel, export preview)
        // never serve fragments cut from stale optimizedPaths.
        this.applyStrokeDivision(targetLayers);
        return result;
      }

      // No explicit config: every layer runs under its OWN optimization config.
      // Layers that share a config must still go through ONE pipeline pass
      // together, or the line sort's "Combined" / "Per Pen" grouping silently
      // degrades to per-layer — which is how the canvas ended up previewing a
      // different draw order than the SVG export, whose caller always passes a
      // single shared config for the whole scope.
      const combined = new Map();
      const configOrder = [];
      const configGroups = new Map();
      targetLayers.forEach((layer) => {
        const config = this.ensureLayerOptimization(layer);
        const key = JSON.stringify(config);
        if (!configGroups.has(key)) {
          configGroups.set(key, { config, layers: [] });
          configOrder.push(key);
        }
        configGroups.get(key).layers.push(layer);
      });
      configOrder.forEach((key) => {
        const group = configGroups.get(key);
        const map = runPipeline(group.layers, group.config);
        map.forEach((paths, id) => {
          combined.set(id, paths);
        });
      });
      this.applyStrokeDivision(targetLayers);
      return combined;
    }

    getFormula(layerId) {
      const l = this.layers.find((x) => x.id === layerId);
      if (!l) return 'Select a layer...';
      if (isModifierLayer(l)) {
        if (l.modifier?.type === 'morph') {
          const childCount = this.getLayerDescendants(l.id).filter((c) => !c.isGroup && c.visible !== false).length;
          const steps = l.modifier?.steps ?? 6;
          return `Morph Modifier · ${childCount} child${childCount === 1 ? '' : 'ren'} · ${steps} steps per pair · graduated blend in layer order`;
        }
        const mirrorCount = Array.isArray(l.modifier?.mirrors) ? l.modifier.mirrors.length : 0;
        return `Mirror Modifier · ${mirrorCount} axis${mirrorCount === 1 ? '' : 'es'} · child geometry is mirrored top-to-bottom by stack order`;
      }
      const algo = Algorithms[l.type];
      return algo && algo.formula ? algo.formula(l.params) : 'Procedural Vector Generation';
    }

    computeStats(layers, options = {}) {
      const target = (layers || []).filter((l) => l && l.visible);
      const useOptimized = Boolean(options.useOptimized);
      const includePlotterOptimize = options.includePlotterOptimize !== false;
      let dist = 0;
      let lines = 0;
      let points = 0;
      const optimize = includePlotterOptimize ? Math.max(0, SETTINGS.plotterOptimize ?? 0) : 0;
      const tol = optimize > 0 ? Math.max(0.001, optimize) : 0;
      const quant = (v) => (tol ? Math.round(v / tol) * tol : v);
      // Direction-agnostic hash — see runPipeline.pathKey for rationale.
      const pathKey = (path) => {
        if (path && path.meta && path.meta.kind === 'circle') {
          const cx = path.meta.cx ?? path.meta.x ?? 0;
          const cy = path.meta.cy ?? path.meta.y ?? 0;
          const r = path.meta.r ?? path.meta.rx ?? 0;
          return `c:${quant(cx)},${quant(cy)},${quant(r)}`;
        }
        if (!Array.isArray(path)) return '';
        const tokens = path.map((pt) => `${quant(pt.x)},${quant(pt.y)}`);
        const fwd = tokens.join('|');
        const rev = tokens.slice().reverse().join('|');
        return fwd <= rev ? fwd : rev;
      };
      // Gap-aware division dedup (Fix-A): the SAME shared two-pass deduper the
      // engine plotter-optimize pass and SVG export use, so reported stats match
      // the emitted SVG (order-independent). Only active when plotter-optimize
      // is on (optimize > 0).
      const SD = window.Vectura?.StrokeDivide;
      const deduper = (optimize > 0 && SD) ? SD.createPlotDeduper(quant, pathKey) : null;
      // Resolve penId against the pen SET the same way the SVG export does, so
      // reported stats never count a path under a phantom pen export coerces away.
      const penSet = new Set((SETTINGS.pens || []).map((pn) => pn && pn.id));
      const penOf = (l, p) => window.Vectura.PenValidate.resolveEffectivePenId(p && p.meta, l.penId, penSet);
      const sources = target.map((l) => this.getRenderablePaths(l, {
        useOptimized, preDivision: Boolean(options.preDivision),
      }) || []);
      if (deduper) {
        target.forEach((l, li) => sources[li].forEach((p) => deduper.claim(penOf(l, p), p && p.meta)));
      }
      // Plot-physics readout (Phase 4A Inc-2, READ-ONLY): when requested, retain
      // the SURVIVING paths — grouped by the same resolved effective pen the
      // export/dedup path uses — so we can measure lifts/travel/time on the real
      // plot order without a second, divergent stats pass.
      const wantPhysics = Boolean(options.physics);
      const survivors = wantPhysics ? [] : null;
      target.forEach((l, li) => {
        const visiblePaths = [];
        sources[li].forEach((p) => {
          if (deduper && !deduper.keep(penOf(l, p), l.id, p && p.meta, p)) return;
          visiblePaths.push(p);
          dist += pathLength(p);
          if (survivors) survivors.push({ penId: penOf(l, p), path: p });
        });
        const count = countPathPoints(visiblePaths);
        lines += count.lines;
        points += count.points;
      });
      const timeSec = dist / 1000 / (SETTINGS.speedDown / 1000);
      const m = Math.floor(timeSec / 60);
      const s = Math.floor(timeSec % 60);
      const result = { distance: Math.round(dist / 1000) + 'm', time: `${m}:${s.toString().padStart(2, '0')}`, lines, points };
      if (survivors) {
        const phys = this.computePlotPhysicsFromSurvivors(survivors);
        result.perPen = phys.perPen;
        result.physics = phys.totals;
      }
      return result;
    }

    // Plot-physics reducer (Phase 4A Inc-2, K-05). Takes the surviving
    // { penId, path } records computeStats already resolved + deduped and
    // measures, per effective pen: pen lifts (pen-down stroke count), pen-down
    // draw length, pen-up travel (end→start gap between consecutive strokes in
    // plot order) and an estimated time = draw/speedDown + travel/speedUp +
    // lifts·penLiftTime from the machine feed rates. The K-05 guard counts
    // sub-resolution moves: drawn strokes shorter than minSegmentMm and pen-up
    // gaps shorter than minGapMm. Order within a pen mirrors the SVG export:
    // when line sort grouped by pen/combined, paths are re-ordered by
    // meta.lineSortOrder so the travel number matches the emitted plot.
    // READ-ONLY — it never mutates geometry.
    computePlotPhysicsFromSurvivors(survivors) {
      const drawSpeed = Math.max(1e-6, Number(SETTINGS.speedDown) || 250);
      const travelSpeed = Math.max(1e-6, Number(SETTINGS.speedUp) || 300);
      const liftTime = Math.max(0, Number.isFinite(SETTINGS.penLiftTime) ? SETTINGS.penLiftTime : 0.1);
      const minSeg = Math.max(0, Number.isFinite(SETTINGS.minSegmentMm) ? SETTINGS.minSegmentMm : 0.1);
      const minGap = Math.max(0, Number.isFinite(SETTINGS.minGapMm) ? SETTINGS.minGapMm : 0.1);

      const penOrder = [];
      const groups = new Map();
      (survivors || []).forEach((rec) => {
        if (!groups.has(rec.penId)) {
          groups.set(rec.penId, []);
          penOrder.push(rec.penId);
        }
        groups.get(rec.penId).push(rec.path);
      });

      const penMeta = new Map((SETTINGS.pens || []).map((pn) => [pn && pn.id, pn]));
      const perPen = [];
      const totals = { lifts: 0, draw: 0, travel: 0, total: 0, timeSec: 0, shortSegments: 0, shortGaps: 0 };

      penOrder.forEach((penId) => {
        let paths = groups.get(penId) || [];
        // Match the export's per-pen interleave: only when line sort grouped by
        // pen/combined does the plot order come from meta.lineSortOrder.
        const interleave = paths.some((p) => p && p.meta && (p.meta.lineSortGrouping === 'pen' || p.meta.lineSortGrouping === 'combined'));
        if (interleave) {
          paths = paths.slice().sort((a, b) => {
            const ao = Number.isFinite(a && a.meta && a.meta.lineSortOrder) ? a.meta.lineSortOrder : Number.MAX_SAFE_INTEGER;
            const bo = Number.isFinite(b && b.meta && b.meta.lineSortOrder) ? b.meta.lineSortOrder : Number.MAX_SAFE_INTEGER;
            return ao - bo;
          });
        }
        /* w2-lettering */
        // Signature ink (meta.plotLast) plots after the rest of its pen's lines (mirrors the export).
        if (paths.some((p) => p && p.meta && p.meta.plotLast)) {
          paths = paths.filter((p) => !(p && p.meta && p.meta.plotLast)).concat(paths.filter((p) => p && p.meta && p.meta.plotLast));
        }
        /* end w2-lettering */
        let draw = 0;
        let travel = 0;
        let shortSegments = 0;
        let shortGaps = 0;
        let prevEnd = null;
        paths.forEach((p) => {
          const len = pathLength(p);
          draw += len;
          if (len > 0 && len < minSeg) shortSegments += 1;
          const ep = pathEndpoints(p);
          if (prevEnd) {
            const gap = Math.hypot(ep.start.x - prevEnd.x, ep.start.y - prevEnd.y);
            travel += gap;
            if (gap > 0 && gap < minGap) shortGaps += 1;
          }
          prevEnd = ep.end;
        });
        const lifts = paths.length;
        const timeSec = draw / drawSpeed + travel / travelSpeed + lifts * liftTime;
        const pen = penMeta.get(penId);
        perPen.push({
          penId,
          name: (pen && pen.name) || (penId === 'default' ? 'Default' : penId),
          color: (pen && pen.color) || '#888888',
          lifts,
          draw,
          travel,
          total: draw + travel,
          timeSec,
          shortSegments,
          shortGaps,
        });
        totals.lifts += lifts;
        totals.draw += draw;
        totals.travel += travel;
        totals.total += draw + travel;
        totals.timeSec += timeSec;
        totals.shortSegments += shortSegments;
        totals.shortGaps += shortGaps;
      });

      return { perPen, totals };
    }

    getStats(options = {}) {
      const layers = options.layers || this.layers;
      return this.computeStats(layers, options);
    }
  }

  const Vectura = (window.Vectura = window.Vectura || {});
  window.Vectura.VectorEngine = VectorEngine;
  // Composed-group-ink rules, shared with the renderer (draw-order preview) and
  // the UI (SVG export walk) so all three consumers agree on which layers plot.
  window.Vectura.LayerInk = { groupInkPaths, layerOwnsInk };
  // AUD-02: the current `.vectura` engine-state schema version, exposed so the
  // file-open UI can warn when a file comes from a newer build than this one.
  window.Vectura.VECTURA_FORMAT_VERSION = VECTURA_FORMAT_VERSION;
})();
