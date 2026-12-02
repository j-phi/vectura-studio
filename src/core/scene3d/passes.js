/**
 * Scene3D.Passes — the pass stack: an ordered list of line passes assembled from the line families a compose
 * already produced.
 *
 * A pass = one line FAMILY of the composed ink (fill, outline, creases and interior, cast shadow, ground) plus
 *   - pen        null (keep each line's own pen) or a pen id,
 *   - mask       'all' | 'light' | 'shadow' | 'band': keeps only the marks lying on light / shadow / one tone band,
 *   - visibility 'visible' | 'hidden' (occluded lines only, already dashed by the compose) | 'both',
 *   - enabled    false = bypassed (the eye).
 *
 * The stack is NOT a compose input. `prepare` strips it from the assembled scene, so the compose key (and the memo
 * hit) never sees a pen, order, mask, eye or visibility change: the engine composes the families once, then
 * `assemble` builds the drawn ink from that cached output. The one geometry-side effect is `needsHidden`: a stack
 * that wants occluded lines asks the compose to emit them (`edgeStyles.hidden.hiddenTreatment: 'dash'`), because a
 * line the compose never made cannot be shown.
 *
 * Saved files: `params.passes` is additive. A scene without it is the legacy scene: `resolve` derives the equivalent
 * default stack for display and `assemble` is never called, so the ink is the compose output untouched. A stack that
 * changes nothing (canonical order, no pen, mask all, nothing filtered) returns the compose output by reference.
 *
 * DOM-free. Registers `Vectura.Scene3D.Passes`.
 */
(function registerScene3DPasses() {
  'use strict';

  const globalScope = typeof window !== 'undefined' ? window : globalThis;
  const Vectura = (globalScope.Vectura = globalScope.Vectura || {});
  const Scene3D = (Vectura.Scene3D = Vectura.Scene3D || {});

  const FAMILIES = Object.freeze([
    { id: 'fill', label: 'Fill' },
    { id: 'outline', label: 'Outline' },
    { id: 'detail', label: 'Creases & interior' },
    { id: 'shadow', label: 'Cast shadow' },
    { id: 'ground', label: 'Ground' },
  ]);
  const FAMILY_IDS = FAMILIES.map((f) => f.id);
  const MASKS = Object.freeze([
    { id: 'all', label: 'All tones' },
    { id: 'light', label: 'Light' },
    { id: 'shadow', label: 'Shadow' },
    { id: 'band', label: 'Tone band' },
  ]);
  const VISIBILITIES = Object.freeze([
    { id: 'visible', label: 'Visible' },
    { id: 'hidden', label: 'Hidden only (dashed)' },
    { id: 'both', label: 'Visible and hidden' },
  ]);
  // Which hatch layer of the fill a pass takes: the primary ruling or the crossing / third families (tagged by the
  // generators as `meta.hatchFam` >= 1). 'any' = every fill line (the legacy pass).
  const LAYERS = Object.freeze([
    { id: 'any', label: 'All hatch' },
    { id: 'primary', label: 'Primary hatch' },
    { id: 'cross', label: 'Crossing hatch' },
  ]);
  const LAYER_IDS = LAYERS.map((l) => l.id);
  const MASK_IDS = MASKS.map((m) => m.id);
  const VIS_IDS = VISIBILITIES.map((v) => v.id);
  const MAX_PASSES = 24;
  const ECHO_MAX = 4;
  const JITTER_WAVE_MM = 14; // a drift wavelength well above any stroke detail: jitter never reads as a zigzag
  const DEFAULT_THRESHOLD = 0.5;

  const isObject = (v) => Boolean(v) && typeof v === 'object' && !Array.isArray(v);
  const isIndexKey = (k) => /^\d+$/.test(k);
  const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
  const familyLabel = (id) => (FAMILIES.find((f) => f.id === id) || FAMILIES[0]).label;

  // ── Classification: every composed path belongs to exactly one family ──────────────────────────────────────
  const metaOf = (path) => (path && path.meta) || null;
  const isOccluded = (path) => {
    const m = metaOf(path);
    const t = m && m.sceneTarget;
    return Boolean(t && (t.occluded === true || t.edgeClass === 'hidden'));
  };
  // The hatch layer of a fill path: 'cross' when a generator tagged it a crossing / third family, else 'primary'.
  const hatchLayerOf = (path) => {
    const m = metaOf(path);
    return m && m.hatchFam > 0 ? 'cross' : 'primary';
  };
  const familyOf = (path) => {
    const m = metaOf(path);
    if (!m) return 'fill';
    const t = m.sceneTarget || {};
    if (t.regionClass === 'castShadow') return 'shadow';
    if (t.objectId === 'ground') return 'ground';
    if (m.kind === 'sceneEdge' || m.kind === 'sceneFace') {
      return (t.edgeClass === 'crease' || t.edgeClass === 'interior') ? 'detail' : 'outline';
    }
    return 'fill';
  };

  // ── Pass records ───────────────────────────────────────────────────────────────────────────────────────────
  let idSeq = 0;
  const makeId = () => { idSeq += 1; return `pass-${Date.now().toString(36)}-${idSeq}`; };
  const newPass = (family, over = {}) => ({
    id: typeof over.id === 'string' && over.id ? over.id : makeId(),
    name: typeof over.name === 'string' && over.name ? over.name : familyLabel(family),
    family: FAMILY_IDS.includes(family) ? family : 'fill',
    pen: typeof over.pen === 'string' && over.pen ? over.pen : null,
    mask: MASK_IDS.includes(over.mask) ? over.mask : 'all',
    band: Number.isFinite(over.band) ? clamp(Math.round(over.band), 0, 3) : 0,
    bands: Number.isFinite(over.bands) ? clamp(Math.round(over.bands), 2, 4) : 3,
    threshold: Number.isFinite(over.threshold) ? clamp(over.threshold, 0.05, 0.95) : DEFAULT_THRESHOLD,
    visibility: VIS_IDS.includes(over.visibility) ? over.visibility : 'visible',
    enabled: over.enabled !== false,
    // w2: hatch layer (fill passes) and real light occlusion in the tone test. Both default off, so a saved pass
    // without them is the wave 1 pass.
    layer: LAYER_IDS.includes(over.layer) ? over.layer : 'any',
    occlusion: over.occlusion === true,
    // w2: echo (extra offset copies of the pass's ink) and jitter (a hand-drawn drift). Both are pure post-passes on the
    // composed lines, so they never recompute the scene; 0 = off.
    echo: Number.isFinite(over.echo) ? clamp(Math.round(over.echo), 0, ECHO_MAX) : 0,
    echoOffset: Number.isFinite(over.echoOffset) ? clamp(over.echoOffset, 0.1, 5) : 0.8,
    echoAngle: Number.isFinite(over.echoAngle) ? clamp(over.echoAngle, -180, 180) : 45,
    jitter: Number.isFinite(over.jitter) ? clamp(over.jitter, 0, 2) : 0,
    jitterSeed: Number.isFinite(over.jitterSeed) ? Math.round(clamp(over.jitterSeed, 0, 9999)) : 1,
  });

  const normalizePasses = (list) => {
    const src = Array.isArray(list) ? list.filter(isObject).slice(0, MAX_PASSES) : [];
    const seen = new Set();
    return src.map((p) => {
      const one = newPass(p.family, p);
      if (seen.has(one.id)) one.id = makeId();
      seen.add(one.id);
      return one;
    });
  };

  // Does the scene already emit occluded lines on its own (so the legacy look has them)? Reads the assembled scene
  // when given, else the group's own params.
  const legacyHidden = (params, assembled) => {
    const dashes = (h) => Boolean(h && h.hiddenTreatment && h.hiddenTreatment !== 'drop');
    const sources = [params, assembled].filter(isObject);
    return sources.some((s) => {
      if (s.edgeStyles && dashes(s.edgeStyles.hidden)) return true;
      const by = s.edgeStylesByObject;
      if (isObject(by) && Object.keys(by).some((id) => by[id] && dashes(by[id].hidden))) return true;
      return Array.isArray(s.objects) && s.objects.some((o) => o && o.visibility === 'xray');
    });
  };

  // The stack that reproduces a legacy (pass-less) scene: one pass per family, canonical order, every pen inherited.
  const defaultStack = (params, assembled) => {
    const vis = legacyHidden(params, assembled) ? 'both' : 'visible';
    // stable ids: the panel addresses a pass by id between two renders of an unsaved default stack
    return FAMILIES.map((f) => newPass(f.id, { id: `legacy-${f.id}`, name: f.label, visibility: vis }));
  };

  const hasExplicit = (params) => Boolean(params) && Array.isArray(params.passes);
  // { explicit, passes }: the scene's stack, or the legacy-equivalent default when it has none.
  const resolve = (params, assembled) => (hasExplicit(params)
    ? { explicit: true, passes: normalizePasses(params.passes) }
    : { explicit: false, passes: defaultStack(params, assembled) });

  const needsHidden = (passes) => Array.isArray(passes) && passes.some((p) => p && p.visibility !== 'visible');

  // Compose input of a scene with a stack: no `passes` key (so the compose key ignores the stack), and occluded lines
  // emitted when some pass wants them.
  const prepare = (assembled, groupParams) => {
    if (!hasExplicit(groupParams) || !isObject(assembled)) return { assembled, passes: null };
    const passes = normalizePasses(groupParams.passes);
    const out = { ...assembled };
    delete out.passes;
    // A scene that already emits occluded lines (x-ray objects, a scene-wide Dash) keeps exactly the compose it had.
    if (needsHidden(passes) && !legacyHidden(groupParams, assembled)) {
      const es = isObject(out.edgeStyles) ? out.edgeStyles : {};
      out.edgeStyles = { ...es, hidden: { ...(isObject(es.hidden) ? es.hidden : {}), hiddenTreatment: 'dash' } };
    }
    return { assembled: out, passes };
  };

  // ── Tone sampler: the light on the surface under a screen point ────────────────────────────────────────────
  // Rasterises the front faces' diffuse intensity into a depth-tested grid (one cell = CELL mm). Built once per compose
  // state (cached by the engine on the compose key) and only when some enabled pass has a tone mask.
  const CELL = 0.5;
  const DRAFT_CELL = 1.5; // drag frames: a coarse grid keeps an occluded mask lag-free
  const DRAFT_RAY_BUDGET = 1500; // shadow rays per drag-frame sampler
  const stats = { samplers: 0, occludedSamplers: 0, rays: 0 };
  // opts: { occlusion?: true (objects shade each other: a real light-occlusion ray per sampled point, objects that cast
  // shadows only), draft?: true (coarse grid for drag frames) }.
  const buildToneSampler = (assembled, bounds, opts) => {
    const S3 = Scene3D;
    stats.samplers += 1;
    if (!S3.Params || !S3.Scene || !S3.Regions) return null;
    const occlusion = Boolean(opts && opts.occlusion);
    const cell = opts && opts.draft ? DRAFT_CELL : CELL;
    const p = S3.Params.normalizeParams(assembled);
    const scene = S3.Scene.assembleScene(p, bounds || {});
    const lights = Array.isArray(p.lights) ? p.lights : [];
    const W = Math.max(1, Number(bounds && bounds.width) || 200);
    const H = Math.max(1, Number(bounds && bounds.height) || 200);
    const nx = Math.ceil(W / cell) + 1;
    const ny = Math.ceil(H / cell) + 1;
    const tone = new Float32Array(nx * ny).fill(NaN);
    const depth = new Float32Array(nx * ny).fill(-Infinity);
    // Occlusion: casters = every object whose cast toggle is not Off; a receiver is never blocked by its own faces.
    let occluders = null;
    const SR = S3.ShadowReceive;
    if (occlusion && SR && typeof SR.buildOccluderSet === 'function') {
      stats.occludedSamplers += 1;
      const toggles = typeof SR.resolveToggles === 'function' ? SR.resolveToggles(p) : null;
      occluders = SR.buildOccluderSet(scene.objects, { filter: (rec) => (toggles ? toggles.castOf(rec.id) : true) });
      if (!occluders.triangles || !occluders.triangles.length) occluders = null;
    }
    const faceCentroid = (face) => {
      const wv = face.worldVerts || [];
      let cx = 0; let cy = 0; let cz = 0;
      wv.forEach((q) => { cx += q.x; cy += q.y; cz += q.z; });
      const n = Math.max(1, wv.length);
      return { x: cx / n, y: cy / n, z: cz / n };
    };
    const intensityOf = (face) => {
      if (!lights.length) return 1;
      const I = S3.Regions.combinedIntensity(face.normalWorld, faceCentroid(face), lights);
      return clamp(Number.isFinite(I) ? I : 1, 0, 1);
    };
    // Per-sample intensity with the occlusion test: the world point comes from the face's own vertices (barycentric
    // weights of the screen triangle), so a lit face point under another object's shadow reads dark.
    const sampleIntensity = (rec, face, wp) => {
      const shadowFn = (pt, lt) => {
        if (lt && lt.castShadows === false) return false;
        stats.rays += 1;
        return SR.pointInShadow(pt, lt, occluders, { excludeObjectId: rec.id });
      };
      const I = S3.Regions.combinedIntensity(face.normalWorld, wp, lights, shadowFn);
      return clamp(Number.isFinite(I) ? I : 1, 0, 1);
    };
    // Pass 1 rasterises depth only and remembers which triangle won each cell; pass 2 shades each cell once, so a cell a closer
    // face later overwrites never costs a shadow ray.
    const owner = new Int32Array(nx * ny).fill(-1);
    const bw1 = new Float32Array(nx * ny);
    const bw2 = new Float32Array(nx * ny);
    const tris = [];
    const tri = (a, b, c, val, shade) => {
      const minX = Math.max(0, Math.floor(Math.min(a.x, b.x, c.x) / cell));
      const maxX = Math.min(nx - 1, Math.ceil(Math.max(a.x, b.x, c.x) / cell));
      const minY = Math.max(0, Math.floor(Math.min(a.y, b.y, c.y) / cell));
      const maxY = Math.min(ny - 1, Math.ceil(Math.max(a.y, b.y, c.y) / cell));
      const d = (b.y - c.y) * (a.x - c.x) + (c.x - b.x) * (a.y - c.y);
      if (Math.abs(d) < 1e-12) return;
      const id = tris.length;
      tris.push({ val, shade, face: shade ? shade.face : null });
      for (let j = minY; j <= maxY; j++) {
        const y = j * cell;
        for (let i = minX; i <= maxX; i++) {
          const x = i * cell;
          const w1 = ((b.y - c.y) * (x - c.x) + (c.x - b.x) * (y - c.y)) / d;
          const w2 = ((c.y - a.y) * (x - c.x) + (a.x - c.x) * (y - c.y)) / d;
          const w3 = 1 - w1 - w2;
          if (w1 < -1e-6 || w2 < -1e-6 || w3 < -1e-6) continue;
          const z = w1 * (a.z || 0) + w2 * (b.z || 0) + w3 * (c.z || 0);
          const k = j * nx + i;
          if (z >= depth[k]) {
            depth[k] = z;
            owner[k] = id; bw1[k] = w1; bw2[k] = w2;
          }
        }
      }
    };
    (scene.objects || []).forEach((rec) => {
      (rec.faces || []).forEach((face) => {
        if (!face.front || !face.polygon || face.polygon.length < 3) return;
        const val = intensityOf(face);
        const wv = face.worldVerts;
        // an unlit face (value ~0 before shadows) cannot get lighter: skip the rays
        const canOcclude = occluders && Array.isArray(wv) && wv.length === face.polygon.length && val > 0.001;
        for (let k = 1; k + 1 < face.polygon.length; k++) {
          tri(face.polygon[0], face.polygon[k], face.polygon[k + 1], val, canOcclude ? { rec, face, A: wv[0], B: wv[k], C: wv[k + 1] } : null);
        }
      });
    });
    // Ray budget (draft frames): above it, rays run on a coarse block lattice and the rest of each block copies its anchor when
    // both cells belong to the same face; past the hard cap a cell keeps its unshadowed value.
    const budget = opts && typeof opts.maxRays === 'number' ? opts.maxRays : (opts && opts.draft ? DRAFT_RAY_BUDGET : Infinity);
    let candidates = 0;
    if (Number.isFinite(budget)) for (let k = 0; k < owner.length; k++) if (owner[k] >= 0 && tris[owner[k]].shade) candidates += 1;
    const stride = candidates > budget ? Math.ceil(Math.sqrt(candidates / Math.max(1, budget))) : 1;
    const raysAtStart = stats.rays;
    for (let j = 0; j < ny; j++) {
      for (let i = 0; i < nx; i++) {
        const k = j * nx + i;
        const id = owner[k];
        if (id < 0) continue;
        const t = tris[id];
        if (!t.shade) { tone[k] = t.val; continue; }
        if (stride > 1) {
          const ak = (j - (j % stride)) * nx + (i - (i % stride));
          if (ak !== k && owner[ak] >= 0 && tris[owner[ak]].face === t.face && !Number.isNaN(tone[ak])) { tone[k] = tone[ak]; continue; }
        }
        if (stats.rays - raysAtStart >= budget) { tone[k] = t.val; continue; }
        const w1 = bw1[k]; const w2 = bw2[k]; const w3 = 1 - w1 - w2;
        const { A, B, C } = t.shade;
        tone[k] = sampleIntensity(t.shade.rec, t.shade.face, {
          x: w1 * A.x + w2 * B.x + w3 * C.x, y: w1 * A.y + w2 * B.y + w3 * C.y, z: w1 * A.z + w2 * B.z + w3 * C.z,
        });
      }
    }
    return {
      cell,
      occluded: Boolean(occluders),
      // Intensity 0..1 under (x, y) in document mm; 1 (fully lit) where no object surface lies (ground, paper).
      at: (x, y) => {
        const i = clamp(Math.round(x / cell), 0, nx - 1);
        const j = clamp(Math.round(y / cell), 0, ny - 1);
        const v = tone[j * nx + i];
        return Number.isNaN(v) ? 1 : v;
      },
    };
  };

  const keepsTone = (pass, I) => {
    if (pass.mask === 'light') return I >= pass.threshold;
    if (pass.mask === 'shadow') return I < pass.threshold;
    if (pass.mask === 'band') {
      const n = clamp(pass.bands, 2, 4);
      return clamp(Math.floor(I * n), 0, n - 1) === Math.min(pass.band, n - 1);
    }
    return true;
  };

  // ── Path copying ───────────────────────────────────────────────────────────────────────────────────────────
  const COPY_DROP_ON_SPLIT = ['anchors', 'closed', 'forceCurves', 'straight'];
  const copyPath = (src, deepPoints) => {
    const q = new Array(src.length);
    for (let i = 0; i < src.length; i++) q[i] = deepPoints && src[i] && typeof src[i] === 'object' ? { ...src[i] } : src[i];
    Object.keys(src).forEach((k) => { if (!isIndexKey(k)) q[k] = src[k]; });
    return q;
  };
  const withMeta = (path, patch, drop) => {
    const meta = { ...(path.meta || {}), ...(patch || {}) };
    (drop || []).forEach((k) => { delete meta[k]; });
    path.meta = meta;
    return path;
  };

  // The sub-runs of `path` whose points satisfy the mask. The whole path (by reference) when every point does.
  const splitByMask = (path, pass, sampler) => {
    if (!sampler) return [path];
    const keep = new Array(path.length);
    let all = true; let none = true;
    for (let i = 0; i < path.length; i++) {
      const pt = path[i];
      keep[i] = Boolean(pt) && keepsTone(pass, sampler.at(pt.x, pt.y));
      if (keep[i]) none = false; else all = false;
    }
    if (all) return [path];
    if (none) return [];
    const runs = [];
    let start = -1;
    for (let i = 0; i <= path.length; i++) {
      if (i < path.length && keep[i]) { if (start < 0) start = i; continue; }
      if (start >= 0 && i - start >= 2) runs.push([start, i]);
      start = -1;
    }
    return runs.map(([a, b]) => {
      const piece = path.slice(a, b);
      Object.keys(path).forEach((k) => { if (!isIndexKey(k) && k !== 'meta') piece[k] = path[k]; });
      return withMeta(piece, null, COPY_DROP_ON_SPLIT);
    });
  };

  // ── Echo and jitter (deterministic, per pass) ─────────────────────────────────────────────────────────────
  const hash01 = (a, b) => {
    let h = (Math.imul(a | 0, 0x27d4eb2d) ^ Math.imul((b | 0) + 0x165667b1, 0x85ebca6b)) >>> 0;
    h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d) >>> 0;
    h = Math.imul(h ^ (h >>> 12), 0x297a2d39) >>> 0;
    return ((h ^ (h >>> 15)) >>> 0) / 4294967296;
  };
  const shiftAnchors = (anchors, dx, dy) => anchors.map((a) => {
    const o = { ...a };
    Object.keys(o).forEach((k) => {
      const v = o[k];
      if (k === 'x') o.x = v + dx; else if (k === 'y') o.y = v + dy;
      else if (v && typeof v === 'object' && Number.isFinite(v.x) && Number.isFinite(v.y)) o[k] = { ...v, x: v.x + dx, y: v.y + dy };
    });
    return o;
  });
  // A rigid shift of the whole path (anchors and curve flags follow), plus, for a long unanchored polyline, a slow smooth
  // bend along its length. A straight 2-point line only moves, so it stays straight.
  const JITTER_STEP_MM = 1.5; // the bend is sampled at this fixed arclength step, whatever the source vertex spacing
  const JITTER_MAX_SAMPLES = 4000;
  // Resamples a polyline at a fine arclength step (original end points kept; a closed path ends exactly on its start).
  const resampleByLength = (path, closed) => {
    const cum = [0];
    for (let i = 1; i < path.length; i++) cum.push(cum[i - 1] + Math.hypot(path[i].x - path[i - 1].x, path[i].y - path[i - 1].y));
    const total = cum[cum.length - 1];
    if (!(total > 0)) return { pts: path, total: 0 };
    const n = Math.max(2, Math.min(JITTER_MAX_SAMPLES, Math.ceil(total / JITTER_STEP_MM)));
    const pts = [];
    let seg = 1;
    for (let k = 0; k <= n; k++) {
      const t = (k / n) * total;
      while (seg < path.length - 1 && cum[seg] < t) seg++;
      const a = path[seg - 1]; const b = path[seg];
      const span = cum[seg] - cum[seg - 1];
      const f = span > 0 ? Math.min(1, Math.max(0, (t - cum[seg - 1]) / span)) : 0;
      const o = { ...b, x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f };
      if (Number.isFinite(a.z) && Number.isFinite(b.z)) o.z = a.z + (b.z - a.z) * f;
      pts.push(o);
    }
    if (closed) pts[pts.length - 1] = { ...pts[0] };
    return { pts, total };
  };
  // A rigid shift of the whole path (anchors and curve flags follow), plus, for a long unanchored polyline, a slow smooth
  // bend along its length. The bend is evaluated on an arclength resampling (so sparse vertices never zigzag) and is periodic
  // on a closed path (whole wave cycles per loop, so the seam stays shut). A straight 2-point line only moves.
  const displace = (path, dx, dy, bend, seedA, seedB) => {
    const m0 = path.meta ? { ...path.meta } : null;
    const anchored = Boolean(m0 && Array.isArray(m0.anchors));
    const first = path[0]; const last = path[path.length - 1];
    const closed = Boolean(path.length >= 3 && first && last && Math.hypot(first.x - last.x, first.y - last.y) < 1e-6);
    let q = copyPath(path, true);
    const m = q.meta ? { ...q.meta } : null;
    const doBend = bend > 0 && !anchored && q.length >= 8 && q.every((pt) => pt && Number.isFinite(pt.x) && Number.isFinite(pt.y));
    if (doBend) {
      const rs = resampleByLength(q, closed);
      if (rs.total > 0) {
        const keep = {};
        Object.keys(path).forEach((k) => { if (!isIndexKey(k)) keep[k] = path[k]; });
        q = Object.assign(rs.pts, keep);
        const L = rs.total;
        const ph1 = hash01(seedA, seedB + 11) * Math.PI * 2; const ph2 = hash01(seedA, seedB + 29) * Math.PI * 2;
        const ang = hash01(seedA, seedB + 47) * Math.PI * 2; const nx = Math.cos(ang); const ny = Math.sin(ang);
        let w1 = JITTER_WAVE_MM; let w2 = JITTER_WAVE_MM * 2.3;
        if (closed) { w1 = L / Math.max(1, Math.round(L / w1)); w2 = L / Math.max(1, Math.round(L / w2)); }
        for (let i = 0; i < q.length; i++) {
          const pt = q[i];
          const sa = (i / (q.length - 1)) * L; // the resampling is uniform in arclength
          const w = bend * (Math.sin((sa / w1) * Math.PI * 2 + ph1) * 0.6 + Math.sin((sa / w2) * Math.PI * 2 + ph2) * 0.4);
          pt.x += dx + nx * w; pt.y += dy + ny * w;
        }
      }
    } else {
      for (let i = 0; i < q.length; i++) { const pt = q[i]; if (pt && typeof pt === 'object') { pt.x += dx; pt.y += dy; } }
    }
    if (m) {
      if (anchored) m.anchors = shiftAnchors(m.anchors, dx, dy);
      q.meta = m;
    }
    return q;
  };
  // Apply a pass's echo and jitter to the pieces it produced (the pieces are never mutated).
  const decorate = (pass, pieces, index) => {
    const jit = pass.jitter > 0;
    const echo = pass.echo;
    if (!jit && !echo) return pieces;
    const out = [];
    const ang = pass.echoAngle * Math.PI / 180;
    pieces.forEach((piece, k) => {
      const key = index * 131 + k;
      const base = jit
        ? displace(piece, (hash01(pass.jitterSeed, key) - 0.5) * 2 * pass.jitter, (hash01(pass.jitterSeed, key + 7) - 0.5) * 2 * pass.jitter, pass.jitter * 0.5, pass.jitterSeed, key)
        : piece;
      out.push(base);
      for (let e = 1; e <= echo; e++) {
        const d = pass.echoOffset * e;
        const dx = Math.cos(ang) * d; const dy = Math.sin(ang) * d;
        out.push(displace(base, dx, dy, jit ? pass.jitter * 0.5 : 0, pass.jitterSeed + e, key));
      }
    });
    return out;
  };

  const canonicalShape = (passes) => {
    if (passes.length > FAMILIES.length) return false;
    let at = -1;
    return passes.every((p) => {
      const idx = FAMILY_IDS.indexOf(p.family);
      const ok = idx > at && p.enabled && !p.pen && p.mask === 'all' && p.layer === 'any' && !p.echo && !(p.jitter > 0);
      at = idx;
      return ok;
    });
  };

  const admits = (pass, occluded) => pass.visibility === 'both' || (pass.visibility === 'hidden' ? occluded : !occluded);

  // The drawn ink of a compose: the composed `paths` (never mutated) assembled through `passes`.
  // ctx: { sampler?: () => sampler|null } (built lazily, only when a tone mask needs it).
  const assemble = (paths, passes, ctx) => {
    if (!Array.isArray(paths) || !paths.length || !Array.isArray(passes)) return paths;
    const list = normalizePasses(passes);
    const byFamily = {};
    FAMILY_IDS.forEach((id) => { byFamily[id] = []; });
    paths.forEach((p) => { byFamily[familyOf(p)].push(p); });
    // A stack that changes nothing returns the compose output itself.
    if (canonicalShape(list)) {
      const visFor = {};
      list.forEach((p) => { visFor[p.family] = p; });
      if (paths.every((p) => { const ps = visFor[familyOf(p)]; return ps && admits(ps, isOccluded(p)); })) return paths;
    }
    // One sampler per mode (plain / with light occlusion), built lazily and only when a tone mask needs it.
    const samplers = {};
    const getSampler = (occlusion) => {
      const k = occlusion ? 'occ' : 'plain';
      if (samplers[k] === undefined) samplers[k] = (ctx && typeof ctx.sampler === 'function' ? ctx.sampler(Boolean(occlusion)) : null) || null;
      return samplers[k];
    };
    const claimed = new Set();
    const out = [];
    list.forEach((pass) => {
      if (!pass.enabled) return;
      let srcIndex = 0;
      byFamily[pass.family].forEach((src) => {
        if (!admits(pass, isOccluded(src))) return;
        if (pass.layer !== 'any' && pass.family === 'fill' && hatchLayerOf(src) !== pass.layer) return;
        const pieces = pass.mask === 'all' ? [src] : splitByMask(src, pass, getSampler(pass.occlusion));
        // a path an earlier pass already drew shares no point objects with this pass's copy
        const reuse = claimed.has(src);
        claimed.add(src);
        decorate(pass, pieces, srcIndex++).forEach((piece) => {
          const meta = metaOf(piece);
          const penChange = pass.pen && (!meta || meta.penId !== pass.pen);
          if (!reuse && !penChange) { out.push(piece); return; }
          const copy = copyPath(piece, reuse);
          out.push(penChange ? withMeta(copy, { penId: pass.pen }) : withMeta(copy));
        });
      });
    });
    return out;
  };

  // ── Style presets: saved pass stacks ───────────────────────────────────────────────────────────────────────
  // `penSlot`: null keeps each line's own pen; n picks the n-th document pen (wrapping), or keeps the line's pen when
  // the document has only one.
  const PRESETS = Object.freeze([
    { id: 'default', label: 'As drawn (default)', passes: null },
    {
      id: 'etching',
      label: 'Etching',
      passes: [
        { family: 'fill', name: 'Hatching' },
        { family: 'fill', name: 'Deep shadow', mask: 'band', band: 0, bands: 3, penSlot: 1 },
        { family: 'outline', name: 'Outline', penSlot: 1 },
        { family: 'detail', name: 'Creases & interior' },
        { family: 'shadow', name: 'Cast shadow' },
        { family: 'ground', name: 'Ground' },
      ],
    },
    {
      id: 'blueprint',
      label: 'Blueprint',
      passes: [
        { family: 'outline', name: 'Outline' },
        { family: 'outline', name: 'Hidden lines', visibility: 'hidden', penSlot: 1 },
        { family: 'detail', name: 'Creases & interior' },
        { family: 'fill', name: 'Fill', enabled: false },
        { family: 'shadow', name: 'Cast shadow', enabled: false },
        { family: 'ground', name: 'Ground', enabled: false },
      ],
    },
    {
      id: 'clean-outline',
      label: 'Clean outline',
      passes: [
        { family: 'outline', name: 'Outline' },
        { family: 'detail', name: 'Creases & interior' },
        { family: 'fill', name: 'Fill', enabled: false },
        { family: 'shadow', name: 'Cast shadow', enabled: false },
        { family: 'ground', name: 'Ground', enabled: false },
      ],
    },
    {
      id: 'light-shadow',
      label: 'Light and shadow',
      passes: [
        { family: 'fill', name: 'Light side', mask: 'light' },
        { family: 'fill', name: 'Shadow side', mask: 'shadow', penSlot: 1 },
        { family: 'outline', name: 'Outline' },
        { family: 'detail', name: 'Creases & interior' },
        { family: 'shadow', name: 'Cast shadow', penSlot: 1 },
        { family: 'ground', name: 'Ground' },
      ],
    },
    {
      id: 'level-hatching',
      label: 'Level hatching',
      passes: [
        { family: 'fill', name: 'Level 1: primary hatch', layer: 'primary', mask: 'shadow', threshold: 0.8, occlusion: true },
        { family: 'fill', name: 'Level 2: crossing hatch', layer: 'cross', mask: 'shadow', threshold: 0.5, occlusion: true, penSlot: 1 },
        { family: 'outline', name: 'Outline' },
        { family: 'detail', name: 'Creases & interior' },
        { family: 'shadow', name: 'Cast shadow' },
        { family: 'ground', name: 'Ground' },
      ],
    },
    {
      id: 'shadows-only',
      label: 'Shadows only',
      passes: [
        { family: 'fill', name: 'Shadow side', mask: 'shadow' },
        { family: 'shadow', name: 'Cast shadow' },
        { family: 'outline', name: 'Outline', enabled: false },
        { family: 'detail', name: 'Creases & interior', enabled: false },
        { family: 'ground', name: 'Ground', enabled: false },
      ],
    },
  ]);

  // The stack a preset makes in a document with these pens ([{id}]). null = back to the legacy default (no stack).
  const presetStack = (id, pens) => {
    const preset = PRESETS.find((p) => p.id === id);
    if (!preset || !preset.passes) return null;
    const list = Array.isArray(pens) ? pens.filter((p) => p && p.id) : [];
    return preset.passes.map((spec) => {
      let pen = null;
      if (Number.isInteger(spec.penSlot) && list.length > 1) pen = list[spec.penSlot % list.length].id;
      return newPass(spec.family, { ...spec, pen });
    });
  };

  // Which preset a stack still is (ignoring ids and pen choices), or null for a custom stack.
  const shape = (passes) => JSON.stringify(normalizePasses(passes).map((p) => [
    p.family, p.name, p.mask, p.mask === 'band' ? p.band : 0, p.mask === 'band' ? p.bands : 0, p.visibility, p.enabled, p.pen ? 1 : 0, p.layer, p.occlusion, p.echo, p.jitter > 0 ? 1 : 0, p.mask === 'all' || p.mask === 'band' ? 0 : p.threshold,
  ]));
  const matchPreset = (params, pens) => {
    if (!hasExplicit(params)) return 'default';
    const now = shape(params.passes);
    const hit = PRESETS.find((p) => p.passes && shape(presetStack(p.id, pens)) === now);
    return hit ? hit.id : null;
  };

  // A signature of everything a pass changes about the drawn ink (for caches that hold drawn output).
  const signature = (params) => (hasExplicit(params) ? JSON.stringify(normalizePasses(params.passes)) : '');

  Scene3D.Passes = {
    FAMILIES, MASKS, VISIBILITIES, LAYERS, PRESETS, MAX_PASSES,
    familyOf, hatchLayerOf, isOccluded, familyLabel,
    newPass, normalizePasses, defaultStack, resolve, hasExplicit, needsHidden, prepare,
    buildToneSampler, DRAFT_RAY_BUDGET, assemble, presetStack, matchPreset, signature, stats,
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = Scene3D.Passes;
})();
