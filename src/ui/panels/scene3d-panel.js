/* ============================================================================
 * Vectura Studio — 3D Scene panel (Phase 1)
 * ----------------------------------------------------------------------------
 * Bespoke tabbed Scene / Style / Output panel for `scene3d` layers. Replaces
 * the generic control list via the early-return hook in
 * src/ui/panels/algo-config-panel.js (same escape hatch as the Text panel).
 *
 * ── INTEGRATION CONTRACT ───────────────────────────────────────────────────
 *   window.Vectura.UI.Scene3DPanel = { build(ui, layer, container) }
 *   Param-write commit pattern (one undo step per gesture):
 *     ui.app.pushHistory(); mutate layer.params; ui.storeLayerParams(layer);
 *     ui.app.regen(); — fired ONCE per gesture (slider onCommit / click).
 *
 * Selection (CONTRACT D): tree clicks call renderer.setSceneSelection() when
 * the API exists and listen for the window 'vectura:scene-selection' event;
 * absent the API the panel keeps a panel-local selection.
 *
 * Style editing (CONTRACT C): the Style tab resolves the effective style for
 * the current scope via Vectura.Scene3D.StyleCascade and commits via
 * setStyle/clearStyle on layer.params.styleTable.
 *
 * The More… shelf flyout follows the toolbar sub-tool pattern (session-only
 * last-pick memory + icon swap; Decision 3) — the memory lives at module
 * scope so it survives panel rebuilds but never a reload.
 *
 * Every bespoke class is prefixed `vs3-` and styled by the components.css
 * "VECTURA SCENE PANEL" block.
 * ========================================================================== */
(function () {
  'use strict';
  const Vectura = (window.Vectura = window.Vectura || {});
  Vectura.UI = Vectura.UI || {};

  // ── Primitive catalog ─────────────────────────────────────────────────────
  // Curated shelf + More… flyout entries. Defaults are the CONTRACT A
  // per-primitive params bags (box/sphere fixed by contract; the rest are the
  // panel's Phase 1 curation — 1A's builders read the same keys).
  const svg = (inner) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${inner}</svg>`;

  // Creation defaults come from the ONE shared table
  // (Scene3D.Params.PRIMITIVE_CREATE_DEFAULTS). The panel used to keep its own
  // copy, which drifted from the engine's and from the swap reset; `defaults()`
  // is now a thin read so the shelf, the engine and the Geometry select can
  // never disagree again. Resolved lazily — params.js loads first, but a stubbed
  // runtime may not have it at module-eval time.
  const P3 = () => (Vectura.Scene3D && Vectura.Scene3D.Params) || null;
  const createBag = (prim) => {
    const table = P3() && P3().PRIMITIVE_CREATE_DEFAULTS;
    return (table && table[prim]) ? { ...table[prim] } : {};
  };
  const sizeRange = (prim, key, fallback) => {
    const table = P3() && P3().PRIMITIVE_SIZE_RANGE;
    const r = table && table[prim] && table[prim][key];
    return r || fallback;
  };
  // ── Honest Geometry rows ──────────────────────────────────────────────────
  // Several rows named a quantity the STORED param is not (a torus "Diameter"
  // showed sx, but the chart rings it at 0.75·sx plus the tube, so an sx-80
  // torus is 125 mm across). Scene3D.Params.SIZE_DISPLAY converts the stored
  // param to the quantity the label names and back on edit; nothing about the
  // stored bag or the mesh changes, so every saved document still renders
  // exactly as it did. `sizeLabel` additionally renames the rows that were
  // merely AMBIGUOUS (ellipsoid "X" → "Radius X").
  const sizeDisplay = (prim, key) => {
    const P = P3();
    return (P && typeof P.sizeDisplay === 'function') ? P.sizeDisplay(prim, key) : null;
  };
  const sizeLabel = (prim, key, fallback) => {
    const P = P3();
    return (P && typeof P.sizeLabel === 'function') ? P.sizeLabel(prim, key, fallback) : fallback;
  };
  // A torus's outer Diameter includes its tube, and a capsule's Length floor is
  // its Radius — so on those shapes one dimension edit changes what ANOTHER row
  // displays. The Geometry block re-renders after such a commit so no row is
  // left showing a number the object no longer has.
  const dimsAreCoupled = (prim) => {
    const P = P3();
    return !!(P && typeof P.sizeDisplayCoupled === 'function' && P.sizeDisplayCoupled(prim));
  };
  // The slider props for ONE dimension row, in the units its label promises.
  // `bag` is the live params bag (a converted quantity may depend on a sibling
  // key — a torus's outer diameter includes its tube).
  const dimProps = (prim, d, bag, stored, dflt) => {
    const conv = sizeDisplay(prim, d.key);
    const label = sizeLabel(prim, d.key, d.label);
    if (!conv) {
      return {
        label, value: stored, min: d.min, max: d.max, step: d.step, defaultValue: dflt,
        toStored: (v) => v,
      };
    }
    // `to` is monotone increasing in the key, so the editing range maps across.
    // The mapped bounds are then snapped INWARD onto the step grid: the range
    // input lays its stops out from `min`, so an off-grid bound would make every
    // reachable value off-grid too (…124.04, 125.04…) and a round number like
    // "125 mm across" unreachable by dragging.
    const step = Number.isFinite(conv.step) ? conv.step : d.step;
    const grid = (v, dir) => {
      const n = v / step;
      return Number(((dir > 0 ? Math.ceil(n - 1e-9) : Math.floor(n + 1e-9)) * step).toFixed(6));
    };
    return {
      label,
      value: conv.to(stored, bag),
      min: grid(conv.to(d.min, bag), 1),
      max: grid(conv.to(d.max, bag), -1),
      step,
      defaultValue: conv.to(dflt, bag),
      toStored: (v) => conv.from(v, bag),
    };
  };

  const PRIMITIVES = {
    box: {
      label: 'Box',
      icon: svg('<path d="M12 3 4 7v10l8 4 8-4V7z"/><path d="M4 7l8 4 8-4M12 11v10"/>'),
      defaults: () => createBag('box'),
    },
    // Curved primitives author the keys 1A's buildPrimitiveMesh actually reads
    // (sphere: radius + detail; the rest: sx/sy/sz + detail). `detail` is the
    // tessellation resolution — high enough that a fresh shape reads as itself,
    // and adjustable per-object via the inspector Fidelity slider.
    sphere: {
      label: 'Sphere',
      icon: svg('<circle cx="12" cy="12" r="9"/><ellipse cx="12" cy="12" rx="9" ry="3.5"/>'),
      defaults: () => createBag('sphere'),
    },
    // ellipsoid + pyramid were reachable through a primitive swap but had no
    // catalog entry, no dimension controls and no add path, so picking one left
    // a blank inspector. Fully adopted here (labels, icons, controls, shelf).
    ellipsoid: {
      label: 'Ellipsoid',
      icon: svg('<ellipse cx="12" cy="12" rx="9" ry="6"/><ellipse cx="12" cy="12" rx="9" ry="2.5"/>'),
      defaults: () => createBag('ellipsoid'),
    },
    cylinder: {
      label: 'Cylinder',
      icon: svg('<ellipse cx="12" cy="5" rx="7" ry="2.6"/><path d="M5 5v14M19 5v14"/><ellipse cx="12" cy="19" rx="7" ry="2.6"/>'),
      defaults: () => createBag('cylinder'),
    },
    torus: {
      label: 'Torus',
      icon: svg('<ellipse cx="12" cy="12" rx="9" ry="5.5"/><ellipse cx="12" cy="12" rx="3.6" ry="1.8"/>'),
      defaults: () => createBag('torus'),
    },
    cone: {
      label: 'Cone',
      icon: svg('<path d="M12 3 5 19M12 3l7 16"/><ellipse cx="12" cy="19" rx="7" ry="2.6"/>'),
      defaults: () => createBag('cone'),
    },
    plane: {
      label: 'Plane',
      icon: svg('<path d="M7 6h14l-4 12H3z"/>'),
      defaults: () => createBag('plane'),
    },
    superellipsoid: {
      label: 'Superellipsoid',
      icon: svg('<rect x="4" y="4" width="16" height="16" rx="6"/>'),
      defaults: () => createBag('superellipsoid'),
    },
    torusKnot: {
      label: 'Torus Knot',
      icon: svg('<path d="M8.5 5.5c5-2.5 10 1.5 10 6 0 5.5-6.5 8.5-11 6.5-4-1.8-4.5-7.5-1-9.5 3.7-2.1 8 .5 8 4 0 3-3 5-6 4"/>'),
      defaults: () => createBag('torusKnot'),
    },
    capsule: {
      label: 'Capsule',
      icon: svg('<path d="M8 4h8a0 0 0 0 1 0 0v16a0 0 0 0 1 0 0H8a0 0 0 0 1 0 0V4a0 0 0 0 1 0 0z" opacity="0"/><path d="M16 4a4 4 0 0 1 4 4v8a4 4 0 0 1-4 4H8a4 4 0 0 1-4-4V8a4 4 0 0 1 4-4z" transform="rotate(90 12 12)"/>'),
      defaults: () => createBag('capsule'),
    },
    pyramid: {
      label: 'Pyramid',
      icon: svg('<path d="M12 3 3 19h18z"/><path d="M12 3v16M3 19l9-6 9 6"/>'),
      defaults: () => createBag('pyramid'),
    },
    // Convert-to-Scene (I3) — a parametric polyhedron object addable straight
    // from the shelf. Defaults MIRROR engine OBJECT3D_PRIMITIVE_DEFAULTS.solid
    // (scene-consistent radius 20 + INERT deformers), so a freshly added solid
    // renders byte-identically until a deformer / solidType is dialed in. Its
    // solidType + LIVE deformers surface in the object inspector below.
    solid: {
      label: 'Polyhedron',
      icon: svg('<path d="M12 3 4 8v8l8 5 8-5V8z"/><path d="M12 3v18M4 8l8 5 8-5"/>'),
      defaults: () => createBag('solid'),
    },
  };
  // The order the Geometry select offers, and the shelf / More… split. Twelve
  // geometries: eleven primitives + Polyhedron (whose 16 parametric families
  // live one level down, behind the Family select — their params are disjoint
  // from sx/sy/sz/radius/detail, and 'cone' means a different shape in each
  // vocabulary, so a flat list of 26 would be a trap).
  const GEOMETRY_ORDER = [
    'box', 'plane', 'sphere', 'ellipsoid', 'cylinder', 'cone',
    'torus', 'torusKnot', 'capsule', 'superellipsoid', 'pyramid', 'solid',
  ];
  const GEOMETRY_OPTIONS = GEOMETRY_ORDER.map((v) => ({ value: v, label: PRIMITIVES[v].label }));
  const SHELF_PRIMS = ['box', 'sphere', 'cylinder', 'torus', 'cone', 'plane'];
  const MORE_PRIMS = ['ellipsoid', 'superellipsoid', 'torusKnot', 'capsule', 'pyramid', 'solid'];

  // Convert-to-Scene (I3) — solidType families + LIVE deformers surfaced in the
  // object inspector for a `solid`. Option values mirror Scene3D.Params solid
  // types and the standalone polyhedron control ranges/labels (controls-registry
  // .js) so the scene inspector matches the standalone UX. `importedMesh` is
  // intentionally omitted (the scene panel has no STL import affordance yet; a
  // converted importedMesh solid keeps its baked mesh regardless). bulge /
  // faceBands are line-art-only (I2) and are NOT exposed — they do nothing to
  // the solid mesh.
  const SOLID_TYPE_OPTIONS = [
    { value: 'flatPolygon', label: 'Flat Polygon' },
    { value: 'prism', label: 'Prism' },
    { value: 'antiprism', label: 'Antiprism' },
    { value: 'bipyramid', label: 'Bipyramid' },
    { value: 'cone', label: 'Cone' },
    { value: 'frustum', label: 'Frustum' },
    { value: 'cupola', label: 'Cupola' },
    { value: 'starPrism', label: 'Star Prism' },
    { value: 'tetrahedron', label: 'Tetrahedron' },
    { value: 'cube', label: 'Cube' },
    { value: 'octahedron', label: 'Octahedron' },
    { value: 'dodecahedron', label: 'Dodecahedron' },
    { value: 'icosahedron', label: 'Icosahedron' },
    { value: 'geodesic', label: 'Geodesic' },
    { value: 'goldberg', label: 'Goldberg' },
    { value: 'buckyball', label: 'Buckyball' },
  ];
  const SOLID_TYPE_VALUES = new Set(SOLID_TYPE_OPTIONS.map((o) => o.value));
  // 3D model import — an imported OBJ/STL mesh is a solid family of its own. It
  // is NOT in SOLID_TYPE_OPTIONS (nothing creates it parametrically); the object
  // inspector prepends it only when the object actually carries a mesh payload,
  // so the readout is truthful and switching back to the import stays possible.
  const IMPORTED_MESH_OPTION = { value: 'importedMesh', label: 'Imported mesh' };
  const SOLID_DEFORMERS = [
    { key: 'expand', label: 'Expand', min: 50, max: 180, step: 1, default: 100 },
    { key: 'twist', label: 'Twist', min: -180, max: 180, step: 1, default: 0 },
    { key: 'explode', label: 'Explode', min: 0, max: 46, step: 0.5, default: 0 },
    { key: 'extrude', label: 'Extrude', min: 0, max: 40, step: 0.5, default: 0 },
    { key: 'shard', label: 'Shard', min: 0, max: 100, step: 1, default: 0 },
  ];

  // ── GEOMETRY_CONTROLS ──────────────────────────────────────────────────────
  // The single source of truth for the controls each GEOMETRY owns — the
  // geometry-side twin of MAPPER_CONTROLS below. It replaces the three tables
  // that used to describe a primitive's controls (DIMENSIONS, FIDELITY_PRIMS and
  // the inline `if (prim === 'solid')` block).
  //
  // A descriptor is { key, kind, label, ariaLabel?, min, max, step, extraKeys?,
  //   round?, fallback?, showIf? }. `kind` ∈ slider | select.
  //   extraKeys — one control drives linked keys (a torus's tube radius is sy
  //               AND sz; a cylinder's radius is sx AND sz).
  //   fallback  — what the slider READS when the key is absent from the bag.
  //               It MUST equal the mesh builder's own fallback for that key,
  //               or the panel would report a size the object does not have.
  //   showIf    — polyhedron family gating, reusing the predicates the
  //               standalone polyhedron algorithm already codifies.
  //
  // SCOPE: every key here is one the mesh builders ALREADY read. The knobs that
  // look missing (torus-knot p/q, superellipsoid e1/e2, cone apex offset,
  // cylinder caps) are hardcoded literals inside the builders — a control for
  // them would do nothing, so none is offered.
  const SOLID_FAMILY = {
    sideCount: ['flatPolygon', 'prism', 'antiprism', 'bipyramid', 'cone', 'frustum', 'cupola', 'starPrism'],
    depth: ['prism', 'antiprism', 'bipyramid', 'cone', 'frustum', 'cupola', 'starPrism'],
    frequency: ['geodesic', 'goldberg'],
    taper: ['frustum', 'cupola'],
    starRatio: ['starPrism'],
  };
  const solidUses = (key) => (p) => SOLID_FAMILY[key].indexOf((p || {}).solidType) !== -1;

  // Fidelity — surface tessellation; identical for every curved primitive.
  const FIDELITY = {
    key: 'detail', kind: 'slider', label: 'Mesh detail', min: 6, max: 48, step: 1,
    round: true, fallback: 24, ariaLabel: 'Mesh detail (surface tessellation)',
  };
  let GEOMETRY_CONTROLS = null;
  const buildGeometryControls = () => {
    // Dimension descriptor: range comes from Scene3D.Params.PRIMITIVE_SIZE_RANGE
    // so the swap rescale and the slider that edits the result share one bound.
    const D = (prim, label, key, step, extraKeys, fallback) => {
      const r = sizeRange(prim, key, { min: 2, max: 200 });
      return {
        key, kind: 'slider', dim: true, label, min: r.min, max: r.max, step, extraKeys,
        fallback, ariaLabel: `${prim} ${label.toLowerCase()}`,
      };
    };
    const table = {
      box: [D('box', 'Width', 'sx', 1, null, 40), D('box', 'Height', 'sy', 1, null, 40), D('box', 'Depth', 'sz', 1, null, 40)],
      // Depth writes `sz` — the key buildPlaneMesh actually reads. It used to
      // write `sy`, which nothing reads, so the slider was inert and a fresh
      // plane was 60 × 120. Saved planes carry no `sz`, so they keep reading the
      // mesh's own 120 fallback (shown here) and their render is untouched.
      plane: [D('plane', 'Width', 'sx', 1, null, 120), D('plane', 'Depth', 'sz', 1, null, 120)],
      sphere: [D('sphere', 'Radius', 'radius', 1, null, 20), FIDELITY],
      ellipsoid: [D('ellipsoid', 'X', 'sx', 1, null, 20), D('ellipsoid', 'Y', 'sy', 1, null, 20), D('ellipsoid', 'Z', 'sz', 1, null, 20), FIDELITY],
      cylinder: [D('cylinder', 'Radius', 'sx', 1, ['sz'], 20), D('cylinder', 'Height', 'sy', 1, null, 20), FIDELITY],
      cone: [D('cone', 'Base radius', 'sx', 1, ['sz'], 20), D('cone', 'Height', 'sy', 1, null, 20), FIDELITY],
      torus: [D('torus', 'Diameter', 'sx', 1, null, 20), D('torus', 'Thickness', 'sy', 0.5, ['sz'], 20), FIDELITY],
      torusKnot: [D('torusKnot', 'Radius', 'sx', 1, null, 20), D('torusKnot', 'Thickness', 'sy', 0.5, ['sz'], 20), FIDELITY],
      capsule: [D('capsule', 'Radius', 'sx', 1, ['sz'], 20), D('capsule', 'Length', 'sy', 1, null, 20), FIDELITY],
      superellipsoid: [D('superellipsoid', 'X', 'sx', 1, null, 20), D('superellipsoid', 'Y', 'sy', 1, null, 20), D('superellipsoid', 'Z', 'sz', 1, null, 20), FIDELITY],
      pyramid: [D('pyramid', 'Base', 'sx', 1, ['sz'], 20), D('pyramid', 'Height', 'sy', 1, null, 20), FIDELITY],
      // Polyhedron — the Family select, then the family's OWN structure params.
      // sideCount / depth / frequency / taper / starRatio are read by
      // buildSolidBaseMesh but had no scene control at all, so a Polyhedron set
      // to Prism had no Sides and no Depth handle.
      solid: [
        { key: 'solidType', kind: 'select', label: 'Family', ariaLabel: 'Solid type' },
        D('solid', 'Radius', 'radius', 1, null, 20),
        { key: 'sideCount', kind: 'slider', label: 'Sides', min: 3, max: 180, step: 1, round: true, fallback: 5, showIf: solidUses('sideCount'), ariaLabel: 'solid sides' },
        { key: 'frequency', kind: 'slider', label: 'Frequency', min: 1, max: 6, step: 1, round: true, fallback: 2, showIf: solidUses('frequency'), ariaLabel: 'solid frequency' },
        { ...D('solid', 'Depth', 'depth', 1, null, 94), showIf: solidUses('depth') },
        { key: 'taper', kind: 'slider', label: 'Taper', min: 1, max: 100, step: 1, fallback: 55, showIf: solidUses('taper'), ariaLabel: 'solid taper' },
        { key: 'starRatio', kind: 'slider', label: 'Star inset', min: 5, max: 95, step: 1, fallback: 45, showIf: solidUses('starRatio'), ariaLabel: 'solid star inset' },
        ...SOLID_DEFORMERS.map((d) => ({ ...d, kind: 'slider', fallback: d.default, ariaLabel: `solid ${d.key}` })),
      ],
    };
    return table;
  };
  const geomControls = (prim) => {
    if (!GEOMETRY_CONTROLS) GEOMETRY_CONTROLS = buildGeometryControls();
    return GEOMETRY_CONTROLS[prim] || [];
  };
  // Back-compat views for the legacy monolith inspector (inline params.objects).
  const dimensionsFor = (prim) => geomControls(prim).filter((d) => d.dim && !d.showIf);
  const hasFidelity = (prim) => geomControls(prim).some((d) => d.key === 'detail');

  const ICON_IMPORT =svg('<path d="M12 3v10M8.5 9.5 12 13l3.5-3.5"/><path d="M4 15v4a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-4"/>');
  const ICON_LIGHT = svg('<path d="M9 18h6M10 21h4"/><path d="M12 3a6 6 0 0 1 3.6 10.8c-.7.6-1.1 1.3-1.1 2.2h-5c0-.9-.4-1.6-1.1-2.2A6 6 0 0 1 12 3z"/>');
  const ICON_MORE = svg('<circle cx="5" cy="12" r="1.6"/><circle cx="12" cy="12" r="1.6"/><circle cx="19" cy="12" r="1.6"/>');
  // fs-y1 Job 2 — a flat floor plane, distinct from the Plane primitive's
  // upright rectangle: a horizon line + a receding perspective grid.
  const ICON_GROUND = svg('<path d="M3 15h18"/><path d="M3 15 9 6h6l6 9"/><path d="M8.2 15 11 9M15.8 15 13 9"/>');

  const MAPPERS = [
    { value: 'none', label: 'Outline only' },
    { value: 'wireframe', label: 'Wireframe' },
    { value: 'hatch', label: 'Hatch' },
    { value: 'crosshatch', label: 'Crosshatch' },
    { value: 'contour', label: 'Contour' },
    { value: 'spiral', label: 'Spiral' },
    { value: 'stipple', label: 'Stipple' },
    { value: 'contourSlice', label: 'Slices' },
  ];
  const HATCH_DEFAULTS = { fillAngle: 45, fillDensity: 50 };
  const SLICE_VIS_OPTS = [
    { value: 'visibleOnly', label: 'Visible' },
    { value: 'fullContour', label: 'Full' },
  ];
  // Mappers that expose a Density; the rest (wireframe) publish only their own
  // controls. FILL_MAPPERS additionally get the shared Line block + stroke tuning.
  const FILL_MAPPERS = new Set(['hatch', 'crosshatch', 'contour', 'spiral', 'stipple']);
  const LINE_TYPE_OPTIONS = [
    { value: 'solid', label: 'Solid' },
    { value: 'dashed', label: 'Dashed' },
    { value: 'dotted', label: 'Dotted' },
    { value: 'dashdot', label: 'Dash-dot' },
  ];
  // U5 (R3-3): the Hidden edge class had two rows for three real states — Occluded
  // Drop|Dash and Dash Solid|Dashed|Dotted — and Solid drew the same as Dashed (an
  // occluded line is stamped [3,2] when its own dash is empty). One select now:
  // Drop / Dashed / Dotted / Dash-dot. It writes the same two stored fields
  // (hiddenTreatment + dash), so a saved document is untouched.
  const HIDDEN_EDGE_OPTS = [
    { value: 'drop', label: 'Drop' }, { value: 'dashed', label: 'Dashed' },
    { value: 'dotted', label: 'Dotted' }, { value: 'dashdot', label: 'Dash-dot' },
  ];
  const HIDDEN_EDGE_DASH = { dashed: [3, 2], dotted: [0.6, 1.6], dashdot: [3, 2, 0.4, 2] };
  const hiddenEdgeState = (cur) => {
    if (!cur || cur.hiddenTreatment !== 'dash') return 'drop';
    const a = cur.dash;
    if (Array.isArray(a) && a.length >= 4) return 'dashdot';
    if (Array.isArray(a) && a.length && a[0] <= 1) return 'dotted';
    return 'dashed';
  };
  const hiddenEdgePatch = (v) => (v === 'drop' ? { hiddenTreatment: 'drop' } : { hiddenTreatment: 'dash', dash: (HIDDEN_EDGE_DASH[v] || HIDDEN_EDGE_DASH.dashed).slice() });
  const STROKE_DEFAULTS = { lineType: 'solid', dashScale: 1, wobble: 0, wobbleScale: 6, overstroke: false };
  // Phase 4 — highlight (specular band) treatment options. Shared with the
  // ctxbar Highlight flyout via Vectura.SCENE_HIGHLIGHT (declared in
  // src/config/context-bar.js, which loads first): one option list and one
  // "is this treatment inert?" rule, so the two surfaces cannot drift.
  const SCENE_HIGHLIGHT = () => Vectura.SCENE_HIGHLIGHT;
  // U5 (R3-6): Hatch + Crosshatch are one `Lines` option with Layers 1 | 2.
  const ALT_FILL_MAPPER_OPTIONS = [
    { value: 'stipple', label: 'Stipple' }, { value: 'lines', label: 'Lines' },
    { value: 'contour', label: 'Contour' }, { value: 'spiral', label: 'Spiral' },
  ];
  const altFillOf = (sp) => {
    const m = (sp || {}).altFillMapper;
    if (m === 'hatch' || m === 'crosshatch') return 'lines';
    return ALT_FILL_MAPPER_OPTIONS.some((opt) => opt.value === m) ? m : 'stipple';
  };
  const altFillLayersOf = (sp) => (((sp || {}).altFillLayers === 2 || (sp || {}).altFillMapper === 'crosshatch') ? 2 : 1);
  // U5 (R3-1): Flat vs Surface is one setting, `wrap`. A bag that has not been
  // through normalizeStyle yet (an object3d leaf) may still carry the old keys.
  const isFlatWrap = (sp, mapper) => {
    const s0 = sp || {};
    if (s0.wrap === 'flat') return true;
    if (s0.wrap === 'surface') return false;
    if (mapper === 'contour') return s0.contourStyle === 'region';
    if (mapper === 'spiral') return s0.spiralMode === 'flatClip';
    return s0.angleRef === 'screen';
  };

  // ── MAPPER_CONTROLS (Phase 2) ───────────────────────────────────────────────
  // The single source of truth for each mapper's OWN parameter controls. A
  // descriptor is { key, kind, label, ariaLabel?, min, max, step, default,
  // options?, seed? }. `kind` ∈ slider | dial | seg | select | toggle | multi.
  // renderStyle iterates the current mapper's descriptors and renders the right
  // control (wired to the one-undo-per-gesture commit path); mapperDefaults seeds
  // every descriptor default (except `seed:false` keys, whose ABSENCE is
  // meaningful — auto-fit eccentricity, derived dot size, density-derived contour
  // step). This replaces the old per-mapper if-tree. The shared Line block +
  // x-ray block stay separate (they apply across mappers / object visibility).
  const ANGLE_REF_OPTS = [
    { value: 'face', label: 'Face' },
    { value: 'worldUp', label: 'Up' },
    { value: 'light', label: 'Light' },
  ];
  const DOT_SHAPE_OPTS = [
    { value: 'dot', label: 'Dot' }, { value: 'ring', label: 'Ring' },
    { value: 'plus', label: 'Plus' }, { value: 'tick', label: 'Tick' },
  ];
  // U5 (R3-5): a Cross is a Plus turned 45 degrees at 1.41x the size (measured: the
  // same marks). It is no longer offered; a stored 'cross' still draws and shows here.
  const DOT_SHAPE_LEGACY = { value: 'cross', label: 'Cross (= Plus at 45°)' };
  // Edge-class line weight in mm. 0 means "use the scene / layer weight", and
  // the chip says so; the max matches what the normalizer accepts (5 mm), so a
  // loaded 3 mm weight is editable. Shared by the scene-wide and per-object rows.
  const EDGE_WEIGHT_SLIDER = {
    min: 0, max: 5, step: 0.05, defaultValue: 0,
    format: (v) => (v > 0 ? `${v.toFixed(2)} mm` : 'Inherit'),
    parse: (txt) => (/^\s*inh/i.test(String(txt)) ? 0 : parseFloat(String(txt).replace(/mm/i, ''))),
  };
  const EDGE_CLASS_OPTS = [
    { value: 'silhouette', label: 'Silhouette' }, { value: 'boundary', label: 'Boundary' },
    { value: 'crease', label: 'Crease' }, { value: 'interior', label: 'Interior' },
  ];
  // fillAngle is stored screen-atan2 style (0 = east, clockwise), the shared DialSlider
  // draws 0 = up, so the HAND is offset by 90 (handOffset) while the number the
  // user reads and types is always the stored value.
  const FILL_ANGLE_HAND_OFFSET = 90;
  const D_ANGLE = { key: 'fillAngle', kind: 'dial', label: 'Angle', ariaLabel: 'Hatch angle', min: 0, max: 360, step: 1, default: 45, handOffset: FILL_ANGLE_HAND_OFFSET };
  // U3 — the Density ceiling is the engine's own clamp (scene3d.js
  // hatchSpacing / spiral / stipple: clamp(density, 0, 500)). Above ~220 it is
  // a path-count / plot-time knob more than a visible-tone knob (scene3d.js
  // :1168), but the owner asked for the full engine range on every surface.
  const DENSITY_MAX = 500;
  // The normalizer clamps light intensity to 0..4 for every light type.
  const LIGHT_INTENSITY_MAX = 4;
  // Light range: 0 means unlimited, shown as the infinity sign.
  const RANGE_PROPS = {
    format: (v) => (Number(v) === 0 ? '∞' : String(Math.round(Number(v)))),
    parse: (t) => (/^\s*(∞|inf|infinity)\s*$/i.test(String(t)) ? 0 : parseFloat(t)),
  };
  const D_DENSITY = { key: 'fillDensity', kind: 'slider', scale: 'density', label: 'Density', ariaLabel: 'Fill density', min: 1, max: DENSITY_MAX, step: 1, default: 50 };
  const D_ANGLEREF = { key: 'angleRef', kind: 'seg', label: 'Angle ref', ariaLabel: 'Hatch angle reference', default: 'face', options: ANGLE_REF_OPTS };
  const D_WRAP = {
    key: 'wrap', kind: 'seg', label: 'Wrap', ariaLabel: 'Wrap: follow the surface or draw flat in screen space', default: 'surface',
    options: [{ value: 'surface', label: 'Surface' }, { value: 'flat', label: 'Flat' }],
    readValue: (sp, ctx) => (isFlatWrap(sp, ctx && ctx.mapper) ? 'flat' : 'surface'),
  };
  // W3-D — surface-locked marks (docs/surface-lock-contract.md). A toggle over the style key `markSpace`
  // ('surface' | 'pose'). seed:false: the key's ABSENCE is a pose style (saved documents are stamped 'pose' by
  // the v6 migration), and a Type swap must not write it. The row is gated by CONTROL_GATES.markSpace, which
  // asks SurfaceLock.explainMarkSpace why the style cannot lock.
  const D_MARKSPACE = {
    key: 'markSpace', kind: 'toggle', label: 'Lock marks to surface', seed: false, default: false,
    ariaLabel: 'Lock marks to surface: the marks stay on the object when the camera turns',
    readValue: (sp) => (sp && sp.markSpace === 'surface'),
    toStored: (on) => (on ? 'surface' : 'pose'),
    help: 'On: the hatch lines are drawn on the object itself, so they stay put when you turn the camera and the scene drags faster. Off: the lines are re-drawn for each camera angle.',
  };
  const D_LINKFILL = { key: 'linkFill', kind: 'toggle', label: 'Link fill', ariaLabel: 'Connect scanlines (boustrophedon)', default: false };
  // U9 — the FILL STYLE (tone law). `kind: 'lawpick'` is a Select grouped by
  // MARK CLASS plus a description block; the roster and the taxonomy both come
  // from Vectura.SCENE_FILL_STYLES so this surface and the ctxbar flyout
  // cannot drift. Carried on EVERY fill mapper, which is also what puts it in
  // `mapperDefaults`' carry set below — without that, switching hatch →
  // crosshatch would silently reset the user's law (whole-style-wins makes
  // that a real, easy-to-ship bug).
  const D_TONELAW = { key: 'toneLaw', kind: 'lawpick', label: 'Fill Style', ariaLabel: 'Fill style', default: 'ladder' };
  // W-38 — "minimum facet rulings" (docs/3d-audit/lane-reports/W-38-plan.md).
  // hatch/crosshatch only; inert on smooth primitives, contour/spiral/
  // stipple, and the ground (solo-orientation gate in scene3d.js). Default 3
  // is byte-identical to today.
  const D_FACETFLOOR = {
    key: 'facetMinRulings', kind: 'slider', label: 'Min rulings', ariaLabel: 'Minimum facet rulings',
    min: 1, max: 8, step: 1, default: 3,
    help: 'The fewest rulings a facet may be given when Density asks for less. Lower (1-2) keeps the tone ladder\'s contrast but leaves facets nearly bare; higher (4-8) fills the lit facets at the cost of that contrast. No effect on smooth shapes, on contour/spiral/stipple fills, or on the ground.',
  };
  const MAPPER_CONTROLS = {
    hatch: [D_ANGLE, D_DENSITY, D_TONELAW, D_WRAP, D_MARKSPACE, D_ANGLEREF, D_LINKFILL, D_FACETFLOOR],
    crosshatch: [
      D_ANGLE, D_DENSITY, D_TONELAW, D_WRAP, D_MARKSPACE, D_ANGLEREF, D_LINKFILL,
      { key: 'crossAngleDelta', kind: 'dial', label: 'Cross angle', ariaLabel: 'Crosshatch angle delta', min: 10, max: 170, step: 1, default: 90 },
      { key: 'crossDensityRatio', kind: 'slider', label: 'Cross density', ariaLabel: 'Second family density ratio', min: 0.25, max: 2, step: 0.05, default: 1 },
      { key: 'tripleHatch', kind: 'toggle', label: 'Triple hatch', ariaLabel: 'Triple hatch in darkest band', default: false },
      D_FACETFLOOR,
    ],
    contour: [
      D_DENSITY, D_TONELAW,
      D_WRAP, D_MARKSPACE,
    ],
    spiral: [
      D_DENSITY, D_TONELAW,
      { key: 'spiralAngleOffset', kind: 'dial', label: 'Angle offset', ariaLabel: 'Spiral start angle', min: 0, max: 360, step: 1, default: 0 },
      { key: 'spiralEccentricity', kind: 'slider', label: 'Eccentricity', ariaLabel: 'Spiral eccentricity', min: 0.3, max: 3, step: 0.05, default: 1, seed: false },
      { key: 'spiralCenter', kind: 'seg', label: 'Center', ariaLabel: 'Spiral center', default: 'centroid', options: [{ value: 'centroid', label: 'Centroid' }, { value: 'bboxCenter', label: 'Bounds' }, { value: 'highlight', label: 'Highlight' }] },
      { key: 'axisSnap', kind: 'toggle', label: 'Axis snap', ariaLabel: 'Squared spiral', default: false },
      D_WRAP, D_MARKSPACE,
    ],
    stipple: [
      D_DENSITY, D_TONELAW,
      { key: 'dotShape', kind: 'select', label: 'Dot', ariaLabel: 'Dot shape', default: 'dot', options: DOT_SHAPE_OPTS },
      { key: 'dotSize', kind: 'slider', label: 'Dot size', ariaLabel: 'Dot size', min: 0.1, max: 3, step: 0.05, default: 0.7, seed: false },
      { key: 'stippleJitter', kind: 'slider', label: 'Jitter', ariaLabel: 'Stipple jitter', min: 0, max: 100, step: 1, default: 40 },
      D_MARKSPACE,
      { key: 'dotAngle', kind: 'dial', label: 'Dot angle', ariaLabel: 'Dot mark angle', min: 0, max: 360, step: 1, default: 0 },
      // U5 (M9b): Stipple varies the dot COUNT with tone. The Dot Screen fill style (Type
      // Hatch) varies the dot SIZE on a hex lattice: a different engine, so it stays
      // its own Fill Style and this row is the way to it from here.
      {
        key: 'dotScreenLink', kind: 'action', seed: false, label: 'Dot size by tone', actionLabel: 'Dot Screen fill',
        ariaLabel: 'Switch to Hatch with the Dot Screen fill style (dots that grow with shade)',
        help: 'Stipple changes how many dots there are. The Dot Screen fill style keeps the dots on a hex lattice and changes their size instead. Switches Type to Hatch.',
        run: (o) => o.setMapper && o.setMapper('hatch', { toneLaw: 'mkDotScreen' }),
      },
    ],
    wireframe: [
      { key: 'edgeClasses', kind: 'multi', label: 'Edges', ariaLabel: 'Wireframe edge classes', options: EDGE_CLASS_OPTS, default: { silhouette: true, boundary: true, crease: true, interior: true } },
    ],
    // CtS I5 — depth-slice ('contourSlice') controls: how many cross-section
    // planes, their orientation, and whether back-facing rings are dropped.
    contourSlice: [
      { key: 'sliceCount', kind: 'slider', label: 'Slices', ariaLabel: 'Slice plane count', min: 2, max: 120, step: 1, default: 26 },
      { key: 'sliceVisibility', kind: 'seg', label: 'Show', ariaLabel: 'Slice visibility', default: 'visibleOnly', options: SLICE_VIS_OPTS },
      { key: 'sliceRotate', kind: 'dial', label: 'Rotate', ariaLabel: 'Slice plane rotate', min: -360, max: 360, step: 1, default: 0 },
      { key: 'sliceTilt', kind: 'dial', label: 'Tilt', ariaLabel: 'Slice plane tilt', min: -180, max: 180, step: 1, default: 0 },
      // W-35 — USER product request: how far each ring end is carried past
      // (positive) or pulled back from (negative) the silhouette, in pen
      // widths. default MUST be 0 — mapperDefaults (below) seeds this on
      // EVERY mapper switch, so a non-zero default here would silently write
      // a non-zero value into a fresh hatch->Slices detour (see
      // docs/3d-audit/lane-reports/W-35-plan.md §2.2).
      // MERGE CHECKLIST item 13 / MERGE-plan-r2 §3.3 option (a): the in-app
      // Help Guide (`src/ui/modals/help-shortcuts.js`) has NO 3D Scene section
      // to add a line to, so W-35's help sentence lands on the control — the
      // generic `help` field below, rendered by `renderControl` as the row's
      // own tooltip. Opening a "3D Scene" Help Guide tab is a separate unit,
      // filed as a follow-up rather than done at merge.
      {
        key: 'sliceEndOverlap', kind: 'slider', label: 'End overlap', ariaLabel: 'Slice end overlap', min: -2, max: 8, step: 0.25, default: 0,
        help: 'How far each slice ring is carried past (or pulled back from) the silhouette, in pen widths. '
          + 'Increase for a continuous outer edge; decrease to keep wet ink off the outline. '
          + 'Default 0 draws exactly as before. No effect on box, plane or pyramid.',
      },
    ],
  };
  const carry = (cur, key, dflt) => (cur[key] !== undefined && cur[key] !== null ? cur[key] : dflt);
  const cloneDefault = (d) => (d && typeof d === 'object' ? JSON.parse(JSON.stringify(d)) : d);
  // fs-m2 Job 4 — keys whose value must survive ANY mapper detour, even a hop
  // through a mapper that declares no matching descriptor (wireframe /
  // contourSlice / none have no Density / Angle / Fill Style row at all).
  // Without this, mapperDefaults' descs.forEach below only ever seeds a key
  // the TARGET mapper's own descriptor list names, so `out` for wireframe has
  // no fillDensity/fillAngle/toneLaw — the value isn't overwritten, it is
  // simply never copied forward, and is gone once wireframe is committed.
  // Switching back to a fill mapper then has nothing in `cur` to carry FROM,
  // so `carry()` falls through to the shipped default — a live-verification
  // catch: density silently reset to 50 after "hatch → wireframe → hatch".
  // Carried unconditionally (present in `cur` or not) so any number of
  // detours round-trips the user's value; harmless on a mapper that doesn't
  // read the key (wireframe never consumes fillDensity).
  // Fill-collapse U0 — every survivor's collapse sub-control key (rungMode,
  // bandProfile, weightEase, …) is ALSO a value that must survive a mapper
  // detour, for the exact reason `toneLaw` itself is above: without it, a
  // hatch → wireframe → hatch round trip would silently reset a picked
  // sub-control option back to its default. DERIVED from
  // Vectura.SCENE3D_TONE_LAWS.STYLE_PARAMS (not restated as a hand-list) so
  // U1-U8 — each of which adds exactly one COLLAPSE row — extend this set
  // with ZERO edits to this file. A function, not a frozen array, because
  // config loads before this module but the roster can still be absent in a
  // bare test process; an absent/empty STYLE_PARAMS ({} in U0) yields exactly
  // the static 3-key list this replaces — a provable no-op today.
  const persistentStyleKeys = () => {
    const base = ['fillDensity', 'fillAngle', 'toneLaw', 'facetMinRulings', 'markSpace'];
    const R = Vectura.SCENE3D_TONE_LAWS;
    const SP = R && R.STYLE_PARAMS;
    if (!SP) return base;
    const extra = [];
    Object.keys(SP).forEach((survivor) => {
      (SP[survivor] || []).forEach((d) => { if (extra.indexOf(d.key) === -1) extra.push(d.key); });
    });
    return base.concat(extra);
  };
  // Params a mapper is seeded with when selected. Every descriptor default is
  // seeded (carrying the user's current value where present) so switching
  // hatch→contour→stipple keeps the shared Density/Angle/line tuning; `seed:false`
  // keys are intentionally left ABSENT (auto/derived). FILL_MAPPERS also carry the
  // shared stroke treatment. This is driven entirely by MAPPER_CONTROLS.
  const mapperDefaults = (mapper, current) => {
    const cur = current || {};
    const descs = MAPPER_CONTROLS[mapper];
    if (!descs) return {};
    const out = {};
    descs.forEach((d) => { if (d.seed !== false) out[d.key] = carry(cur, d.key, cloneDefault(d.default)); });
    persistentStyleKeys().forEach((k) => {
      if (out[k] === undefined && cur[k] !== undefined && cur[k] !== null) out[k] = cur[k];
    });
    // Fill-collapse U0 — seed the CURRENT tone law's own collapse sub-control
    // default(s), the same way D_TONELAW seeds `toneLaw` above, so a fresh
    // style carries a real value instead of an absent key a downstream reader
    // would have to default-fill itself. Only reachable on a fill mapper
    // (the `lawpick` row only exists there); STYLE_PARAMS is `{}` until
    // U1-U8 land, so `descriptors` is always undefined today — a no-op.
    if (FILL_MAPPERS.has(mapper)) {
      const R = Vectura.SCENE3D_TONE_LAWS;
      const SP = R && R.STYLE_PARAMS;
      const descriptors = SP && SP[out.toneLaw];
      if (descriptors) {
        // U5: only the sub-controls the survivor SHOWS (showWhen) and that pick an engine
        // law are seeded; a hidden or pass-through key (Easing curve, Field metric...) stays
        // absent until the user reaches it.
        const shown = (R && typeof R.visibleDescriptors === 'function')
          ? R.visibleDescriptors(out.toneLaw, cur).map((v) => v.descriptor) : descriptors;
        shown.forEach((d) => { if (!d.passthrough) out[d.key] = carry(cur, d.key, d.default); });
      }
    }
    if (FILL_MAPPERS.has(mapper)) {
      Object.keys(STROKE_DEFAULTS).forEach((k) => { out[k] = carry(cur, k, STROKE_DEFAULTS[k]); });
    }
    if (FILL_LINE_MAPPERS.has(mapper)) {
      // Fill-line output (Curves / Smoothing / Simplify / Fidelity) survives a
      // hatch→contour→spiral swap, like the shared Density/Angle tuning above.
      // Carried ONLY when already set: an absent key is exactly what keeps an
      // untouched style byte-identical, so this must never seed a default.
      Object.keys(FILL_LINE_DEFAULTS).forEach((k) => {
        if (cur[k] !== undefined && cur[k] !== null) out[k] = cur[k];
      });
    }
    return out;
  };

  // Session-only last-pick memory for the More… flyout (Decision 3). Module
  // scope: survives panel rebuilds/layer switches, resets on reload.
  let moreLastPick = null;

  // fs-m2 Job 2 — unique id counter for the Fill Style (i) popover
  // (aria-describedby needs a real, non-colliding id per rendered row; three
  // surfaces + a scene/object/face rerender can all mount one at once).
  let lawInfoSeq = 0;

  // fs-y1 Job 1 — the shared click-driven (i) info popover for a Fill Style
  // row. Used by `fillStyleControls` (scene/object/face Style tab + the leaf
  // + booleanGroup3d panels — one function, three call sites) AND the Shadow
  // tab's own tone-law row below, so both docked surfaces share one
  // interaction. `lines` is an ordered `[{ text, kind? }]` array; falsy
  // `text` entries are dropped, and an empty result renders nothing.
  //
  // The product owner asked for CLICK to open it (an earlier pass only wired
  // hover/focus). Click now PINS the popover open — it survives the pointer
  // leaving the button/blur — until a second click, Escape, or an outside
  // click un-pins it. Hover/focus keep working as an unpinned "peek" (CLAUDE.md:
  // "Keep hover/focus working if you like, but click must open it"). The
  // popover's content is always in the DOM (only opacity/visibility gate it —
  // see `.vs3-lawinfo-pop` in components.css), so `aria-describedby` keeps it
  // screen-reader reachable independent of open/closed state.
  const buildLawInfoAffordance = (anchorEl, lines, ariaLabel) => {
    const pop = document.createElement('div');
    pop.className = 'vs3-lawinfo-pop';
    pop.setAttribute('role', 'tooltip');
    (lines || []).forEach(({ text, kind } = {}) => {
      if (!text) return;
      const n = document.createElement('p');
      n.className = kind ? `vs3-lawnote is-${kind}` : 'vs3-lawnote';
      n.textContent = text;
      pop.appendChild(n);
    });
    if (!pop.childNodes.length) return null;

    lawInfoSeq += 1;
    const infoId = `vs3-lawinfo-${lawInfoSeq}`;
    pop.id = infoId;
    const wrap = document.createElement('span');
    wrap.className = 'vs3-lawinfo-wrap';
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'vs3-lawinfo-btn';
    btn.textContent = 'i';
    btn.setAttribute('aria-label', ariaLabel);
    btn.setAttribute('aria-describedby', infoId);
    btn.setAttribute('aria-expanded', 'false');
    let pinned = false;
    const openPop = () => { pop.classList.add('is-open'); btn.setAttribute('aria-expanded', 'true'); };
    const closePop = () => { pop.classList.remove('is-open'); btn.setAttribute('aria-expanded', 'false'); };
    btn.addEventListener('mouseenter', () => { if (!pinned) openPop(); });
    btn.addEventListener('mouseleave', () => { if (!pinned) closePop(); });
    btn.addEventListener('focus', () => { if (!pinned) openPop(); });
    btn.addEventListener('blur', () => { if (!pinned) closePop(); });
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      pinned = !pinned;
      if (pinned) openPop(); else closePop();
    });
    btn.addEventListener('keydown', (e) => { if (e.key === 'Escape') { pinned = false; closePop(); btn.blur(); } });
    // Click-outside un-pins. Self-cleans the first time it fires after the
    // row has been unmounted (a fresh popover is built on every rebuild, so
    // this must not accumulate one live listener per rebuild forever).
    const onDocPointerDown = (e) => {
      if (!wrap.isConnected) { document.removeEventListener('pointerdown', onDocPointerDown); return; }
      if (!pinned) return;
      if (wrap.contains(e.target)) return;
      pinned = false; closePop();
    };
    document.addEventListener('pointerdown', onDocPointerDown);
    wrap.appendChild(btn);
    wrap.appendChild(pop);
    anchorEl.appendChild(wrap);
    return wrap;
  };

  // U9 — the Fill Style (tone law) control. THREE style surfaces live in this
  // file and every one of them has a mapper dropdown, so this is written once
  // and called from all three:
  //   1. the scene / object / face style editor (renderControl's 'lawpick'),
  //   2. the focused object3d LEAF panel — the one a user actually reaches by
  //      selecting a scene-tree object, and
  //   3. the fused booleanGroup3d panel.
  // Surface 2 was the live-verification catch: adding the row to the descriptor
  // table alone left the leaf panel showing "Mapper" and no Fill Style at all.
  //
  // `o.row(label)` returns a control host; notes append to `host`. `o.write(v)`
  // performs the surface's own commit; `o.rerender()` rebuilds it (the note
  // block and the option list both depend on the current value).
  // `o.primitiveMode` (optional) — the edited object's `primitive`. U12 D1/D2:
  // box/plane/solid have no chart, so most laws are silent no-ops there (see
  // SCENE_FILL_STYLES.isReachableOn); each caller below resolves its own best
  // guess at the object currently being edited and passes it through.
  // `o.solidType` (optional) — only meaningful when primitiveMode === 'solid';
  // see SCENE_FILL_STYLES.isCapLimited for why the SOLID primitive needs this
  // second signal that box/plane do not.
  // `o.totalFaces` (optional, W-28b) — only meaningful when solidType ===
  // 'importedMesh'; the real TOTAL face count `engine.importMeshAsScene`
  // stored at import (`params.importedMesh.faces.length`). Lets
  // isCapLimited's fast path recognise a small (<=12 total faces) import as
  // NOT cap-limited instead of the W-28 unconditional fallback — see the
  // helper below and isCapLimited's own comment (context-bar.js).
  // `o.mapper` (fs-e1 item 1) — the edited object's fill Type (hatch/contour/
  // spiral/…). SCENE_FILL_STYLES.isReachableOn is mapper-aware: a faceted
  // primitive under Contour/Spiral/Stipple never dispatches through the
  // tone-law machinery at all, so every option (including None/Ladder) is
  // inert there — see isReachableOn for the full rule.
  //
  // W-28b — the real stored face count for an `importedMesh` primitive param
  // bag, or undefined for anything else (including a bag with no mesh, or a
  // mesh with a malformed `faces` array — isCapLimited treats a non-finite
  // totalFaces the same as "unknown", its pre-W-28b fallback).
  const importedMeshTotalFaces = (primitiveParamsBag) => {
    const mesh = primitiveParamsBag && primitiveParamsBag.solidType === 'importedMesh'
      ? primitiveParamsBag.importedMesh : null;
    return (mesh && Array.isArray(mesh.faces)) ? mesh.faces.length : undefined;
  };
  const fillStyleControls = (host, comps, o) => {
    const UI = Vectura.UI;
    const FS = Vectura.SCENE_FILL_STYLES;
    if (!UI || !FS) return;
    const law = FS.resolve(o.value);
    const ctl = o.row(FS.LABEL);
    const lawSelect = UI.Select(ctl, {
      options: FS.groups(o.primitiveMode, o.solidType, o.mapper, o.totalFaces),
      value: law,
      ariaLabel: FS.ARIA,
      onChange: (v) => o.write(v),
    });
    comps.push(lawSelect);
    attachSelectArrowStep(selectElOf(lawSelect));
    const entry = FS.entry(law) || {};
    const note = FS.note(law);
    const facetedText = FS.facetedNote ? FS.facetedNote(o.primitiveMode, o.solidType, o.mapper, o.totalFaces) : '';

    // fs-m2 Job 2 — mechanism/strengths/weaknesses/mark-class blurb used to
    // print as an always-on paragraph block that dominated the panel (a user
    // comparing 48 laws had to scroll past it for every pick). It now lives
    // in a compact (i) popover — fs-y1 Job 1 made it CLICK-driven (pinned
    // open), not just hover/focus. Always announced to screen readers via
    // aria-describedby regardless of visual state, so it is never
    // mouse-hover-only.
    // The faceted-shape orientation line leads everything else — a user must
    // know THIS before reading what the currently-picked law does. Leads with
    // the MARK CLASS next, so what kind of mark this is stays legible once
    // the select is closed.
    // A THIRD flex child of the row (label + select + info), not nested
    // inside `ctl` — `.vs3-row` is already `display:flex`, so this sits
    // compactly beside the picker instead of stacking under a block-level
    // select.
    // U3 — a degraded-but-live pick on a curved Spiral/Stipple fill (the
    // picker no longer greys these; see CURVED_SPIRAL_STIPPLE_INERT).
    const sinkText = FS.curvedSinkNote
      ? FS.curvedSinkNote(o.primitiveMode, o.mapper,
        FS.effectiveLaw ? FS.effectiveLaw(law, FS.displayParams ? FS.displayParams(o.value, o.paramsBag || {}) : (o.paramsBag || {})) : law)
      : '';
    const monoText = (FS.monoGate && FS.monoGate(FS.effectiveLaw
      ? FS.effectiveLaw(law, FS.displayParams ? FS.displayParams(o.value, o.paramsBag || {}) : (o.paramsBag || {})) : law).contourDead)
      ? FS.MONO_CONTOUR_NOTE : '';
    buildLawInfoAffordance(ctl.parentNode || ctl, [
      { text: facetedText, kind: 'faceted' },
      { text: sinkText, kind: 'faceted' },
      { text: monoText, kind: 'faceted' },
      { text: note.text },
      { text: entry.mechanism ? `How: ${entry.mechanism}` : '' },
      { text: entry.strengths ? `Strengths: ${entry.strengths}` : '' },
      { text: entry.weaknesses ? `Weaknesses: ${entry.weaknesses}` : '' },
    ], `About ${entry.label || FS.LABEL}`);

    // Fill-collapse U0 — one Select per collapse sub-control the CURRENT
    // (resolved) law declares (Vectura.SCENE3D_TONE_LAWS.STYLE_PARAMS[law],
    // read through FS.styleParams so this file never restates the table),
    // directly under the Fill Style row and above the caveat/Stroke Fill
    // rows. Data-driven so U1-U8 (each adding one COLLAPSE row) need ZERO new
    // UI code — that is the point of this foundation unit. Empty in U0
    // (COLLAPSE === {}), so this loop runs zero times today — a provable
    // no-op. `o.paramsBag` is the SAME live params object `o.write` commits
    // into; `o.writeStyleParams` is that call site's whole-bag-aware sibling
    // of `o.write` (patches one or more keys at once instead of just toneLaw).
    // W-10d-3 — seed the DISPLAY bag from ALIASES when `o.value` is still a
    // raw folded toneLaw (see src/config/context-bar.js's `displayParams`
    // comment for why). Read-only here: every write below still goes through
    // `o.write`/`o.writeStyleParams` against the untouched live bag.
    const styleParamBag = FS.displayParams
      ? FS.displayParams(o.value, o.paramsBag || {}) : (o.paramsBag || {});
    // U5 — the visible sub-controls of the survivor (`showWhen` gating, one engine
    // law per combination). An option that is no-effect on this shape is disabled
    // (NEW-5b); picking one that is not a real combination with the other
    // sub-controls snaps those to the nearest one that is (`pickPatch`).
    const subControls = FS.subControls
      ? FS.subControls(law, styleParamBag, { reach: { primitiveMode: o.primitiveMode, solidType: o.solidType, mapper: o.mapper, totalFaces: o.totalFaces } })
      : FS.styleParams(law).map((d) => ({
        descriptor: d, value: styleParamBag[d.key] != null ? styleParamBag[d.key] : d.default,
        options: d.options.map((opt) => ({ value: opt.value, label: opt.label, patch: { [d.key]: opt.value } })),
      }));
    subControls.forEach((sc) => {
      const d = sc.descriptor;
      const subSelect = UI.Select(o.row(d.label), {
        options: sc.options.map((opt) => ({ value: opt.value, label: opt.label, disabled: !!opt.disabled })),
        value: sc.value,
        ariaLabel: d.label,
        onChange: (v) => {
          const picked = sc.options.find((opt) => opt.value === v);
          if (typeof o.writeStyleParams === 'function') o.writeStyleParams(picked && picked.patch ? picked.patch : { [d.key]: v });
        },
      });
      comps.push(subSelect);
      attachSelectArrowStep(selectElOf(subSelect));
    });

    // U4b — law-specific dials. Each key is ABSENT (or 0) by default, which is
    // today's output; the row writes the key only when the user moves it.
    //   turingStripe -> Stripe alignment (0-1.2; r2 measured 0.9 as the good value)
    //   mkDotScreen  -> Dot size / Dot angle (the stipple keys, read by the disc)
    const lawDialLaw = FS.effectiveLaw ? FS.effectiveLaw(law, styleParamBag) : law;
    const writeLawKey = (key, v) => {
      if (typeof o.writeStyleParams === 'function') o.writeStyleParams({ [key]: v });
    };
    // Several keys in ONE write (one undo step), for a two-axis control such as the Wrap origin pad.
    writeLawKey.many = (patch) => {
      if (typeof o.writeStyleParams === 'function') o.writeStyleParams(patch);
    };
    // U6 — the artistic rows of this Fill Style (nib, taper, wave, Turing, maze, tier pens).
    renderLawArtRows(host, comps, o, styleParamBag, law, lawDialLaw, writeLawKey);
    if (lawDialLaw === 'mkDotScreen' && (o.mapper === 'hatch' || o.mapper === 'crosshatch' || o.mapper === 'contour')) {
      moduleSliderRow(host, comps, 'Dot size', {
        value: Number.isFinite(styleParamBag.dotSize) ? styleParamBag.dotSize : 0.7,
        min: 0.1, max: 3, step: 0.05, defaultValue: 0.7, ariaLabel: 'Dot size',
        onCommit: (v) => writeLawKey('dotSize', Math.round(v * 100) / 100),
      });
      const dotDial = mountDialRow(o.row('Dot angle'), {
        param: 'dotAngle',
        value: Number.isFinite(styleParamBag.dotAngle) ? styleParamBag.dotAngle : 0,
        min: 0, max: 360, step: 1, ariaLabel: 'Dot angle', defaultValue: 0,
        onCommit: (v) => writeLawKey('dotAngle', ((Math.round(v) % 360) + 360) % 360),
      });
      if (dotDial) comps.push(dotDial);
    }

    // The measured caveat of a demoted law stays OUTSIDE the hover popover,
    // in the warning colour, directly under the row — relocated out of the
    // long paragraph, not lost: a caveat is a warning a user comparing laws
    // must not have to hover to discover. Every law is offered now (no
    // Off/On disclosure), but the caveat still prints only for the SELECTED
    // one.
    //
    // U5b (BLOCKING BEFORE MERGE, ruled 2026-09-06) — read the caveat off
    // the law the collapse sub-control(s) ACTUALLY select (`effectiveLaw`),
    // not off the resolved survivor `law`/`note` above. Folding e.g.
    // `bundleDither` into `bundleCount` must not hide bundleDither's own
    // measured caveat just because the picker now stores the survivor id
    // plus a `bundleMode` sub-param — `note`/`entry` above (the (i)
    // popover's blurb) deliberately stay on the plain survivor per the
    // ruling; only the caveat line switches.
    const effectiveLaw = FS.effectiveLaw ? FS.effectiveLaw(law, styleParamBag) : law;
    const caveatNote = FS.note(effectiveLaw);
    if (caveatNote.caveat) {
      const caveatLine = document.createElement('p');
      caveatLine.className = 'vs3-lawnote is-caveat';
      caveatLine.textContent = caveatNote.caveat;
      host.appendChild(caveatLine);
    }

    // sf-w4 — STROKE FILL, directly beneath Fill Style. A variable-width fill
    // style draws its ruling as a real ribbon OUTLINE stroked with the real
    // pen and then FILLS that outline with a pen-width-pitched continuous
    // stroke; this picks the pattern that fill uses. It is a LAYER param
    // (CONTRACT C4: ALGO_DEFAULTS.scene3d.strokeFillStyle), not a style param,
    // so it is written through `o.layerParams` rather than the whole-style
    // commit the law above uses.
    //
    // Only the 12 variable-width fill styles build a ribbon. On the 31
    // monowidth and the 6 three-pen styles the row renders DISABLED with the
    // reason in its tooltip — hiding it would shift every row beneath it the
    // instant the Fill Style changed.
    const SFS = Vectura.STROKE_FILL_STYLES;
    if (SFS && o.layerParams && typeof o.commit === 'function') {
      const disabledNote = SFS.disabledNote(law);
      const sfCtl = o.row(SFS.LABEL);
      // A greyed row has no value to show: the stored default ("Spiral") would
      // read as an active choice, so it shows a dash until the row applies.
      const sfSelect = UI.Select(sfCtl, {
        options: disabledNote ? [{ value: '', label: '—' }] : SFS.OPTIONS,
        value: disabledNote ? '' : SFS.resolve(o.layerParams[SFS.PARAM]),
        ariaLabel: SFS.ARIA,
        disabled: Boolean(disabledNote),
        // A greyed row must not write even if something drives the <select>
        // directly: `disabled` stops a USER, it does not stop a programmatic
        // change event, and this is the last word before the layer mutates.
        onChange: (v) => { if (disabledNote) return; o.commit(() => { o.layerParams[SFS.PARAM] = v; }); },
      });
      comps.push(sfSelect);
      const sfRow = sfCtl.parentNode;
      if (sfRow && sfRow.setAttribute) {
        if (disabledNote) {
          sfRow.setAttribute('title', disabledNote);
          sfRow.classList.add('is-disabled');
        } else {
          sfRow.removeAttribute('title');
          sfRow.classList.remove('is-disabled');
        }
      }
      if (!disabledNote) attachSelectArrowStep(selectElOf(sfSelect));
    }
  };

  let CURRENT = null;
  // Set per build; tears the active panel down if its root has been detached
  // (host rebuilt the pane for a non-scene layer without calling destroy).
  let teardownIfDetached = null;

  // Canonical deep clone (Redundancy-1 PR 4). Resolved lazily so the panel
  // survives any script-order shuffle around src/core/utils.js.
  const clone = (obj) => Vectura.Utils.clone(obj);
  const cap = (s) => (s ? s.charAt(0).toUpperCase() + s.slice(1) : s);

  // ════════════════════════════════════════════════════════════════════════
  // Scene-tree Increment D — focused per-LAYER panels.
  // The layers-panel owns the scene TREE now, so a selected object3d /
  // booleanGroup3d CHILD routes here to a compact editor keyed to THAT layer's
  // OWN params (not params.objects[i]). The shared module catalogs (PRIMITIVES /
  // GEOMETRY_CONTROLS / MAPPER_CONTROLS / MAPPERS) drive the controls, and the
  // same one-undo-per-gesture commit pattern the main panel uses.
  // ════════════════════════════════════════════════════════════════════════

  // The one-undo-per-gesture commit + live-slider pattern, bound to a layer.
  const mkCommitKit = (ui, layer) => {
    const pushHist = () => { try { ui.app && ui.app.pushHistory && ui.app.pushHistory(); } catch (_) { /* */ } };
    const store = () => { try { ui.storeLayerParams && ui.storeLayerParams(layer); } catch (_) { /* */ } };
    const regen = () => {
      try { ui.app && ui.app.regen && ui.app.regen(); } catch (_) { /* */ }
      // U4b — Seed is greyed when no fill draws from it; a style edit can flip that.
      try { ui.updateSeedReach && ui.updateSeedReach(layer); } catch (_) { /* */ }
    };
    const regenDraft = () => { try { ui.app && ui.app.regen && ui.app.regen({ preview: true }); } catch (_) { /* */ } };
    const commit = (mutate) => { pushHist(); mutate(); store(); regen(); };
    const liveSlider = (apply) => {
      const g = { active: false, raf: 0 };
      const hasRaf = typeof requestAnimationFrame === 'function';
      const flushDraft = () => {
        if (g.raf) return;
        g.raf = hasRaf
          ? requestAnimationFrame(() => { g.raf = 0; store(); regenDraft(); })
          : setTimeout(() => { g.raf = 0; store(); regenDraft(); }, 16);
      };
      return {
        onChange: (v) => { if (!g.active) { pushHist(); g.active = true; } apply(v); flushDraft(); },
        onCommit: (v) => {
          if (g.raf) { if (hasRaf) cancelAnimationFrame(g.raf); else clearTimeout(g.raf); g.raf = 0; }
          if (!g.active) pushHist();
          apply(v); store(); regen(); g.active = false;
        },
      };
    };
    return { commit, liveSlider };
  };

  // Whole-scene fast-path flag from the engine (undefined when the group has not composed yet).
  const levelSOf = (group) => (group && typeof group._sceneLevelS === 'boolean' ? group._sceneLevelS : undefined);

  // Walk up to the owning scene GROUP (type 'scene3d' + isGroup) of a child.
  // FX-J5: the scene/object flags that keep a fill in pose (the engine's exclusionCtx), read from the owning group
  // and the leaf, so the Lock row never says On where the engine draws per camera angle.
  const sceneExclusionsOf = (group, objParams) => {
    const gp = (group && group.params) || {};
    const op = objParams || {};
    const byFace = gp.styleTable && gp.styleTable.byFace;
    // A16 / PRH-130: the engine lifts the receive-shadow exclusion for a v2 scene (light-space receive map), so ask it.
    const SLx = Vectura.Scene3D && Vectura.Scene3D.SurfaceLock;
    const receiveShadowLegacy = (op.shadow && op.shadow.receive === true) || (!(op.shadow && op.shadow.receive === false) && !!(gp.shadow && gp.shadow.shadowReceiveOnObjects));
    const receiveShadow = SLx && typeof SLx.exclusionCtx === 'function' && typeof SLx.toneModelOf === 'function' && SLx.toneModelOf(gp) === 'v2' && receiveShadowLegacy
      ? SLx.exclusionCtx(gp, { ...op, visibility: op.visibility }).receiveShadow === true
      : receiveShadowLegacy;
    return {
      receiveShadow,
      areaLight: (gp.lights || []).some((l) => l && l.type === 'area'),
      emissiveCoreBlank: !!(op.emissive && op.emissive.enabled && op.emissive.coreBlank),
      csgCarve: false,
      faceStyles: !!(byFace && Object.keys(byFace).length),
    };
  };
  const sceneGroupOf = (ui, layer) => {
    const engine = ui.app && ui.app.engine;
    if (!engine || !engine.getLayerById) return null;
    const seen = new Set();
    let p = layer;
    while (p && p.parentId && !seen.has(p.id)) {
      seen.add(p.id);
      p = engine.getLayerById(p.parentId);
      if (p && p.type === 'scene3d' && p.isGroup) return p;
    }
    return null;
  };

  // Mirror the selected child object to the renderer's scene selection so the
  // on-canvas transform gizmo + selection overlay follow the panel (panel→canvas
  // sync). Object3d picks target the object; a booleanGroup3d selects nothing on
  // canvas (its fused result has no single object id).
  const mirrorChildToCanvas = (ui, layer, objectId) => {
    const r = ui.app && ui.app.renderer;
    const group = sceneGroupOf(ui, layer);
    if (!r || !group || typeof r.setSceneSelection !== 'function') return;
    try {
      // Focusing one object of an existing multi-object selection must not collapse that selection.
      const cur = objectId && typeof r.getSceneSelection === 'function' ? r.getSceneSelection() : null;
      if (cur && cur.layerId === group.id && cur.mode === 'object' && Array.isArray(cur.objectIds)
        && cur.objectIds.length >= 2 && cur.objectIds.includes(objectId)) return;
      if (objectId) r.setSceneSelection({ layerId: group.id, mode: 'object', objectIds: [objectId], faceKeys: [], edgeKeys: [] }, { silent: true });
      else r.setSceneSelection(null, { silent: true });
    } catch (_) { /* non-DOM */ }
  };

  const labeledRow = (host, label) => {
    const row = document.createElement('div');
    row.className = 'vs3-row';
    const lbl = document.createElement('label');
    lbl.className = 'vs3-lbl';
    lbl.textContent = label;
    lbl.title = label; // full text on hover when a long label is clipped
    row.appendChild(lbl);
    const ctl = document.createElement('div');
    ctl.className = 'vs3-ctl';
    row.appendChild(ctl);
    host.appendChild(row);
    return ctl;
  };

  // layer-effects W5 (POL): one dial for every angle. Mounts the shared DialSlider (dial + slider + value box)
  // into a labeledRow control host; the row's own label is the only label (the dial row's is hidden by CSS,
  // .fx-dial-slot). A full-circle span is a compass dial, a half turn or less is the range gauge, anything
  // wider cannot be shown on a dial and falls back to a plain slider (same rule as the algorithm panels).
  // Returns the component instance, or null when DialSlider is not loaded.
  const mountDialRow = (ctl, o) => {
    const UI = Vectura.UI;
    const min = o.min != null ? o.min : 0;
    const max = o.max != null ? o.max : 360;
    const span = max - min;
    const label = o.ariaLabel || o.label || 'Angle';
    if (span > 180 && span !== 360) {
      return UI.Slider(ctl, { value: o.value, min, max, step: o.step || 1, defaultValue: o.defaultValue, ariaLabel: label, onChange: o.onChange, onCommit: o.onCommit });
    }
    if (!UI.DialSlider || !UI.DialSlider.mount) return null;
    const slot = document.createElement('div');
    slot.className = 'fx-dial-slot vx-root';
    ctl.appendChild(slot);
    return UI.DialSlider.mount(slot, {
      param: o.param || 'angle', label, ariaLabel: label,
      value: o.value, min, max, step: o.step || 1, fmt: 'deg',
      mode: span <= 180 && min < 0 ? 'range' : 'compass', // a 0..N span is a compass bearing, as AngleDial was
      defaultValue: o.defaultValue, offset: o.offset, onChange: o.onChange, onCommit: o.onCommit,
    });
  };

  // Per-object / ground RECEIVE-shadow rows (objects plan C4). Help is one sentence, on the row's hover title.
  const RECEIVE_OBJECT_HELP = 'Whether shadows from other objects land on this one. Follow scene uses the scene\'s "Shadows land on objects" setting; On or Off overrides it for this object.';
  const RECEIVE_GROUND_HELP = 'Whether the ground takes the cast shadows of the objects above it; Off leaves the floor bare.';
  const setRowHelp = (ctl, text) => { if (ctl && ctl.parentNode) ctl.parentNode.title = text; };
  const receiveSegOptions = () => [{ value: 'inherit', label: 'Follow scene' }, { value: 'on', label: 'On' }, { value: 'off', label: 'Off' }];
  const receiveValueOf = (obj) => (obj && obj.shadow && obj.shadow.receive === false ? 'off'
    : (obj && obj.shadow && obj.shadow.receive === true ? 'on' : 'inherit'));
  // key written only when non-null, so an untouched object stays byte-identical on disk
  const writeObjectReceive = (obj, v) => {
    if (!obj.shadow || typeof obj.shadow !== 'object') obj.shadow = { enabled: null };
    if (v === 'on') obj.shadow.receive = true;
    else if (v === 'off') obj.shadow.receive = false;
    else delete obj.shadow.receive;
  };
  const writeGroundReceive = (g, v) => { if (v === 'off') g.receiveShadows = false; else delete g.receiveShadows; };

  // fs-m2 Job 1 — every Style-tab control commits through a full re-render
  // (CONTRACT C: a whole-style write always rebuilds the row list, since a
  // picked value can change which sibling rows apply). That destroys and
  // replaces every control including the <select> the user just drove, so
  // focus silently falls back to <body> and the next arrow key does nothing
  // — the friction reported when auditioning the 48 Fill Style laws by
  // arrowing through them one at a time. A native <select> already supports
  // "arrow to the next option, applies live" once it HAS focus, so the fix is
  // just to keep it focused across the rebuild.
  //
  // Captures which <select> (if any) inside `host` currently has focus
  // before `rerender()` tears the DOM down, then refocuses the FRESH element
  // carrying the same aria-label afterward. A no-op whenever focus wasn't on
  // a select (sliders/dials/toggles are untouched — out of this job's scope).
  // fs-m2 Job 1 (judge correction) — on macOS, a focused CLOSED <select>
  // OPENS its native listbox on ArrowDown/ArrowUp instead of stepping the
  // value (Windows/Linux Chrome steps immediately and fires 'change'; macOS
  // does not). Keeping focus alone isn't enough there. Intercepting just
  // ArrowUp/ArrowDown and stepping `selectedIndex` ourselves makes every
  // platform behave the same: the control never opens a popup, it moves to
  // the adjacent option and applies live — exactly the 48-law auditioning
  // workflow this job exists for. Every other key (Space to open, type-
  // ahead, Home/End) stays untouched, so UI.Select's whole reason to exist
  // (native platform keyboard nav / type-ahead / the mobile picker — see
  // src/ui/components/select.js:4-6) is preserved, not replaced.
  const attachSelectArrowStep = (selectEl) => {
    if (!selectEl || selectEl.__vs3ArrowStep) return;
    selectEl.__vs3ArrowStep = true;
    selectEl.addEventListener('keydown', (e) => {
      if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
      const opts = Array.from(selectEl.options).filter((o) => !o.disabled);
      if (opts.length < 2) return;
      const curIdx = opts.indexOf(selectEl.selectedOptions[0]);
      const nextIdx = curIdx + (e.key === 'ArrowDown' ? 1 : -1);
      if (nextIdx < 0 || nextIdx >= opts.length) return; // at the boundary — let native handle it (no-op/beep)
      e.preventDefault();
      selectEl.value = opts[nextIdx].value;
      selectEl.dispatchEvent(new Event('change', { bubbles: true }));
    });
  };
  // Pulls the native <select> out of a UI.Select component's root (a
  // `.ctrl-sel-wrap` housing `select.ctrl-sel`).
  const selectElOf = (comp) => comp && comp.el && comp.el.querySelector && comp.el.querySelector('select');

  const withSelectFocusKept = (host, rerender) => {
    const doc = (host && host.ownerDocument) || document;
    const active = doc.activeElement;
    const wasSelect = !!(active && active.tagName === 'SELECT' && host && host.contains(active));
    const aria = wasSelect ? active.getAttribute('aria-label') : null;
    rerender();
    if (!aria || !host) return;
    const next = Array.from(host.querySelectorAll('select')).find((s) => s.getAttribute('aria-label') === aria);
    if (next) { attachSelectArrowStep(next); next.focus({ preventScroll: true }); }
  };

  /**
   * Line output, SPLIT BY ROLE. Two groups, each owning exactly one kind of
   * line, with no cascade and no override toggle between them:
   *
   *   Object tab ▸ "Border lines"  Curves / Smoothing / Simplify on the OBJECT
   *                                bag — the silhouette, creases and face
   *                                outlines. Scene → object inheritance.
   *   Style  tab ▸ "Fill lines"    Curves / Smoothing / Simplify / Fidelity in
   *                                STYLE PARAMS — the internal fill lines. The
   *                                Style tab's own scene → object → face
   *                                cascade carries them (StyleCascade), so this
   *                                is not a third scoping model.
   *
   * OFFERED ONLY FOR CURVED GEOMETRY. The set is
   * `Scene3D.Params.CURVED_FILL_PRIMITIVES` — read live, never copied, so this
   * panel and `Engine._applySceneCurveFinish` can never disagree about what a
   * curved surface is. A box / plane / polyhedron / imported mesh is faceted:
   * its straight edges are exact, so the rows are simply absent rather than
   * present-and-inert.
   */
  const curvesApplyTo = (prim) => {
    const P = P3();
    const set = P && P.CURVED_FILL_PRIMITIVES;
    return Boolean(set && typeof set.has === 'function' && set.has(prim));
  };

  const subhead = (host, text) => {
    const el = document.createElement('div');
    el.className = 'vs3-subhead';
    el.textContent = text;
    host.appendChild(el);
    return el;
  };

  // Ground size — Width (X) + Depth (Z) factors on a LOG slider (each notch
  // doubles), so fine control stays near 1x and the floor reaches 256x in one drag. A
  // lock links the pair: dragging one scales the other by the same factor, so
  // the floor keeps its proportions. "Fill frame" asks Scene.groundCoverScale
  // for the smallest proportional size whose edges leave the artboard.
  //   g        the ground bag edited in place (sceneGround3d params or a
  //            monolith's params.ground)
  //   kit      { commit, liveSlider } bound to the owning layer
  //   coverCtx () => { params, bounds } — camera + artboard for "Fill frame"
  const groundSizeControls = (host, comps, g, kit, coverCtx) => {
    const UI = Vectura.UI;
    const Pm = P3() || {};
    const MIN = Number.isFinite(Pm.GROUND_SCALE_MIN) ? Pm.GROUND_SCALE_MIN : 0.25;
    const MAX = Number.isFinite(Pm.GROUND_SCALE_MAX) ? Pm.GROUND_SCALE_MAX : 256;
    const clampS = (n) => Math.min(MAX, Math.max(MIN, n));
    const cur = (key) => (Number.isFinite(g[key]) && g[key] > 0 ? clampS(g[key]) : 1);
    const toPos = (n) => Math.log2(clampS(n));
    const fmt = (n) => `${n >= 10 ? n.toFixed(1) : n.toFixed(2)}×`;
    const locked = () => g.scaleLock !== false;
    const AXES = [['scaleX', 'Width (X)', 'width'], ['scaleZ', 'Depth (Z)', 'depth']];
    const sliders = {};
    const syncSliders = () => {
      AXES.forEach(([key]) => { if (sliders[key]) sliders[key].setValue(toPos(cur(key)), { silent: true }); });
    };
    // Write one axis; with the lock on, scale the partner by the SAME factor.
    // The factor is clamped so neither axis leaves [MIN, MAX] — otherwise the
    // pinned axis would silently break the locked ratio.
    const setAxis = (key, target) => {
      const other = key === 'scaleX' ? 'scaleZ' : 'scaleX';
      const a = cur(key);
      if (!locked()) { g[key] = clampS(target); return; }
      const b = cur(other);
      const lo = Math.max(MIN / a, MIN / b);
      const hi = Math.min(MAX / a, MAX / b);
      const f = Math.min(hi, Math.max(lo, target / a));
      g[key] = a * f;
      g[other] = b * f;
    };

    subhead(host, 'Size');
    const wrap = document.createElement('div');
    wrap.className = 'vs3-linked';
    host.appendChild(wrap);
    const rows = document.createElement('div');
    rows.className = 'vs3-linked-rows';
    wrap.appendChild(rows);
    AXES.forEach(([key, label, word]) => {
      const kitFor = kit.liveSlider((pos) => { setAxis(key, Math.pow(2, pos)); syncSliders(); });
      const sl = UI.Slider(labeledRow(rows, label), {
        value: toPos(cur(key)),
        min: Math.log2(MIN), max: Math.log2(MAX), step: 0.01,
        // Keep 4 decimals in log space so a typed "3" lands on 3.00x, not 2.99x.
        precision: 4,
        defaultValue: 0,
        ariaLabel: `Ground ${word} scale`,
        format: (pos) => fmt(Math.pow(2, pos)),
        // The chip reads/writes the real factor ("4", "4x", "4×"); the slider
        // runs in log2 space underneath.
        parse: (txt) => {
          const n = parseFloat(String(txt).replace(/[x×\s]/gi, ''));
          return n > 0 ? Math.log2(n) : NaN;
        },
        onChange: kitFor.onChange,
        onCommit: kitFor.onCommit,
      });
      sliders[key] = sl;
      comps.push(sl);
    });

    const link = document.createElement('div');
    link.className = 'vs3-link';
    wrap.appendChild(link);
    const lockBtn = document.createElement('button');
    lockBtn.type = 'button';
    lockBtn.className = 'vs3-link-btn';
    link.appendChild(lockBtn);
    const icons = (Vectura.Icons && Vectura.Icons.layer) || {};
    const paintLock = () => {
      const on = locked();
      lockBtn.classList.toggle('is-on', on);
      lockBtn.setAttribute('aria-pressed', on ? 'true' : 'false');
      lockBtn.setAttribute('aria-label', 'Lock ground proportions');
      lockBtn.title = on
        ? 'Proportions locked — width and depth scale together. Click to unlock.'
        : 'Proportions unlocked — width and depth scale separately. Click to lock.';
      const icon = on ? icons.lock : icons.lockOpen;
      lockBtn.innerHTML = typeof icon === 'function' ? icon() : (on ? '\u{1F512}' : '\u{1F513}');
    };
    paintLock();
    lockBtn.addEventListener('click', () => {
      kit.commit(() => { g.scaleLock = !locked(); });
      paintLock();
    });

    // Floor height (world mm). Outside the linked size block: it is not part of
    // the width/depth proportion. Absent key = 0, so 0 deletes it (byte-identical files).
    const yMin = Number.isFinite(Pm.GROUND_Y_MIN) ? Pm.GROUND_Y_MIN : -200;
    const yMax = Number.isFinite(Pm.GROUND_Y_MAX) ? Pm.GROUND_Y_MAX : 200;
    const yStep = Number.isFinite(Pm.GROUND_Y_STEP) ? Pm.GROUND_Y_STEP : 0.5;
    const curY = Number.isFinite(Number(g.y)) ? Math.min(yMax, Math.max(yMin, Number(g.y))) : 0;
    const yKit = kit.liveSlider((v) => { if (v) g.y = v; else delete g.y; });
    const ySlider = UI.Slider(labeledRow(host, 'Height (Y)'), {
      value: curY, min: yMin, max: yMax, step: yStep, defaultValue: 0,
      ariaLabel: 'Ground height',
      format: (v) => `${Math.round(v * 10) / 10} mm`,
      onChange: yKit.onChange,
      onCommit: yKit.onCommit,
    });
    comps.push(ySlider);
    const yHelp = document.createElement('p');
    yHelp.className = 'vs3-empty';
    yHelp.textContent = 'Raise or lower the floor. Objects stay put \u2014 press D (Drop to ground) to rest them on it.';
    host.appendChild(yHelp);

    const actions = document.createElement('div');
    actions.className = 'vs3-row vs3-size-actions';
    host.appendChild(actions);
    const mkAction = (text, title, onClick) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'vs3-size-action';
      b.textContent = text;
      b.title = title;
      b.addEventListener('click', onClick);
      actions.appendChild(b);
      return b;
    };
    mkAction('Reset', 'Reset the ground to its default size (1×)', () => {
      kit.commit(() => { g.scaleX = 1; g.scaleZ = 1; });
      syncSliders();
    });
    const fill = mkAction('Fill frame', 'Size the ground (keeping its proportions) so its edges sit just outside the artboard', () => {
      const S = Vectura.Scene3D && Vectura.Scene3D.Scene;
      const ctx = typeof coverCtx === 'function' ? coverCtx() : null;
      if (!S || typeof S.groundCoverScale !== 'function' || !ctx) return;
      const r = S.groundCoverScale(ctx.params, ctx.bounds, { max: MAX });
      if (!r || !Number.isFinite(r.scaleX) || !Number.isFinite(r.scaleZ)) return;
      // Set the exact fit (grow OR shrink), so the button always answers with
      // the smallest floor that still hides its edges.
      kit.commit(() => { g.scaleX = clampS(r.scaleX); g.scaleZ = clampS(r.scaleZ); });
      syncSliders();
    });
    fill.classList.add('is-primary');
  };

  // `inherit` is the scene-level bag: an object that has never been given its
  // own value follows the scene's, so one switch can curve a whole scene.
  const curveControls = (host, comps, bag, kit, inherit) => {
    const UI = Vectura.UI;
    const val = (k, d) => {
      if (bag && bag[k] !== undefined && bag[k] !== null) return bag[k];
      if (inherit && inherit[k] !== undefined && inherit[k] !== null) return inherit[k];
      return d;
    };
    const curvesOn = val('curves', false) === true;
    const curvesOffNote = 'Smoothing and Simplify shape the fitted curves. Turn Curves on to use them.';
    comps.push(UI.SwToggle(labeledRow(host, 'Curves'), {
      checked: curvesOn,
      ariaLabel: 'Fit bezier curves to the border lines',
      onChange: (v) => { kit.commit(() => { bag.curves = v; }); if (kit.rerender) kit.rerender(); },
    }));
    const smoothCtl = labeledRow(host, 'Smoothing');
    comps.push(UI.Slider(smoothCtl, {
      value: Number(val('smoothing', 0)) || 0,
      min: 0, max: 1, step: 0.05, defaultValue: 0,
      ariaLabel: 'Border line smoothing (corner rounding)',
      ...kit.liveSlider((v) => { bag.smoothing = v; }),
    }));
    const simplifyCtl = labeledRow(host, 'Simplify');
    comps.push(UI.Slider(simplifyCtl, {
      value: Number(val('simplify', 0)) || 0,
      min: 0, max: 1, step: 0.05, defaultValue: 0,
      ariaLabel: 'Simplify the border lines (reduce points)',
      ...kit.liveSlider((v) => { bag.simplify = v; }),
    }));
    if (!curvesOn) {
      [smoothCtl, simplifyCtl].forEach((c) => { if (c.parentNode) markRowDisabled(c.parentNode, curvesOffNote); });
    }
  };

  // ── Fill-line output (Style tab) ────────────────────────────────────────────
  //
  // Mappers whose fill is made of LINES. Stipple is deliberately out: it draws
  // dots, so a "fill lines" group there would be a control bound to nothing.
  const FILL_LINE_MAPPERS = new Set(['hatch', 'crosshatch', 'contour', 'spiral']);
  // Fidelity scales SurfaceFill's per-line chart sampling, so it is offered only
  // where the fill is actually chart-sampled. A REGION contour and a FLAT-CLIP
  // spiral are 2D silhouette passes that never reach SurfaceFill (scene3d.js
  // nulls `chartParams` for both), so the row is removed rather than left inert.
  const fillLinesApplyTo = (prim, mapper) => curvesApplyTo(prim) && FILL_LINE_MAPPERS.has(mapper);
  const fillFidelityApplies = (prim, mapper, sp) => fillLinesApplyTo(prim, mapper)
    && !((mapper === 'contour' || mapper === 'spiral') && isFlatWrap(sp, mapper));

  const FILL_LINE_DEFAULTS = { fillCurves: false, fillSmoothing: 0, fillSimplify: 0, fillFidelity: 1 };

  /**
   * Mount the "Fill lines" group. `params` is the RESOLVED style params (read);
   * `write(key, value)` performs the scope-correct commit (whole-style write on
   * the main panel, direct bag write on the object3d leaf).
   *
   * Nothing is seeded: an untouched style carries none of these keys, and the
   * engine/generator defaults are the same values shown here, so a document that
   * never opened this group renders byte-identically.
   */
  const fillLineControls = (host, comps, opts) => {
    const UI = Vectura.UI;
    const { primitive, mapper, params, write, mkRow } = opts;
    // U7: a Stipple Dot is a small closed polyline, and the engine already simplifies it on
    // curved shapes (measured on a sphere: Simplify 1 cuts 18460 points to 5705). Smoothing
    // changes nothing on any mark (a dot has no sharp corner) and Curves / Fidelity are
    // dead on Stipple, so only Simplify is offered. Ring, Plus and Tick draw the same
    // at every Simplify, so the row greys with a reason.
    if (mapper === 'stipple' && curvesApplyTo(primitive)) {
      const spS = params || {};
      const rowS = mkRow || ((label) => labeledRow(host, label));
      const hdrS = document.createElement('div');
      hdrS.className = 'vs3-hl-hdr';
      hdrS.textContent = 'Fill lines';
      host.appendChild(hdrS);
      const shape = spS.dotShape || 'dot';
      const dead = shape !== 'dot';
      const note = 'Simplify thins the points of a Dot. A ' + shape + ' mark has too few points to thin. Set Dot to Dot.';
      const ctl = rowS('Simplify');
      comps.push(UI.Slider(ctl, {
        value: Number.isFinite(spS.fillSimplify) ? spS.fillSimplify : 0, min: 0, max: 1, step: 0.05, defaultValue: 0,
        ariaLabel: 'Simplify the stipple dots (reduce points)', onCommit: (v) => { if (!dead) write('fillSimplify', v); },
      }));
      if (dead && ctl.parentNode) markRowDisabled(ctl.parentNode, note);
      return;
    }
    if (!fillLinesApplyTo(primitive, mapper)) return;
    const sp = params || {};
    const num = (k) => (Number.isFinite(sp[k]) ? sp[k] : FILL_LINE_DEFAULTS[k]);
    const row = mkRow || ((label) => labeledRow(host, label));

    const hdr = document.createElement('div');
    hdr.className = 'vs3-hl-hdr';
    hdr.textContent = 'Fill lines';
    host.appendChild(hdr);

    comps.push(UI.SegCtrl(row('Curves'), {
      options: [{ value: 'off', label: 'Off' }, { value: 'on', label: 'On' }],
      value: sp.fillCurves === true ? 'on' : 'off',
      ariaLabel: 'Fit bezier curves to the fill lines',
      onChange: (v) => write('fillCurves', v === 'on'),
    }));
    const fillCurvesOn = sp.fillCurves === true;
    const smoothFill = row('Smoothing');
    comps.push(UI.Slider(smoothFill, {
      value: num('fillSmoothing'), min: 0, max: 1, step: 0.05, defaultValue: 0,
      ariaLabel: 'Fill line smoothing (corner rounding)',
      onCommit: (v) => write('fillSmoothing', v),
    }));
    const simplifyFill = row('Simplify');
    comps.push(UI.Slider(simplifyFill, {
      value: num('fillSimplify'), min: 0, max: 1, step: 0.05, defaultValue: 0,
      ariaLabel: 'Simplify the fill lines (reduce points)',
      onCommit: (v) => write('fillSimplify', v),
    }));
    if (!fillCurvesOn) {
      [smoothFill, simplifyFill].forEach((c) => {
        if (c.parentNode) markRowDisabled(c.parentNode, 'Smoothing and Simplify shape the fitted curves. Turn Curves on to use them.');
      });
    }
    if (fillFidelityApplies(primitive, mapper, sp)) {
      const fidVerdict = gateVerdict('fillFidelity', styleGateCtx(primitive, mapper, sp, opts.gateExtra));
      const fidCtl = row('Line sampling');
      comps.push(UI.Slider(fidCtl, {
        value: num('fillFidelity'), min: 0.25, max: 3, step: 0.05, defaultValue: 1,
        ariaLabel: 'Line sampling (samples along each fill line)',
        onCommit: (v) => { if (typeof fidVerdict === 'string') return; write('fillFidelity', v); },
      }));
      if (typeof fidVerdict === 'string' && fidCtl.parentNode) markRowDisabled(fidCtl.parentNode, fidVerdict);
    }
  };

  // ════════════════════════════════════════════════════════════════════════
  // U3 (fill-style review r3) — SHARED style rows + MEASURED reachability.
  //
  // Two surfaces edit a fill style: the scene group's Style editor (scene /
  // object / face scope) and the focused Object 3D LEAF panel. In a scene
  // TREE only the leaf reaches an object (r3 headline 1: every object3d child
  // declares its own style, and whole-style-wins makes a scene/object-scope
  // edit restyle only the ground). So every row the scene editor offers is
  // rendered here ONCE and mounted by BOTH surfaces; each surface supplies
  // only its own write path (`o.write` / `o.remove`).
  //
  // `gateVerdict` is the honesty rule, one place for both surfaces. It
  // returns true (show), false (remove the row — the control cannot apply to
  // this shape/Type at all) or a string (show the row DISABLED, with the
  // string as its (i) note — the control is structurally valid but the
  // current Fill Style ignores it; disabling rather than hiding keeps rows
  // from jumping while a user arrows through Fill Styles). Every rule below
  // is a measured dead cell from docs/3d-audit/fill-style-review/r3-artistic.md
  // §2 (live hash compare across sphere / cylinder / box and 25 sample laws).
  // An unknown primitive (scene scope, mixed selection) fails OPEN on the
  // primitive half of a rule.
  // ════════════════════════════════════════════════════════════════════════
  const isMonoLaw = (law) => {
    const M = Vectura.Scene3D && Vectura.Scene3D.SurfaceFillMono;
    return Boolean(law && M && typeof M.isMono === 'function' && M.isMono(law));
  };
  const primClassOf = (prim) => {
    if (!prim) return null;
    const FS = Vectura.SCENE_FILL_STYLES;
    if (FS && typeof FS.isFaceted === 'function' && FS.isFaceted(prim)) return 'faceted';
    return curvesApplyTo(prim) ? 'curved' : null;
  };
  // Survivor id (what the picker shows) + effective engine id (after the
  // collapse sub-control) for a style params bag.
  const lawsOf = (sp) => {
    const FS = Vectura.SCENE_FILL_STYLES;
    const bag = sp || {};
    if (!FS) return { survivor: bag.toneLaw || 'ladder', law: bag.toneLaw || 'ladder' };
    const survivor = FS.resolve(bag.toneLaw);
    const shown = FS.displayParams ? FS.displayParams(bag.toneLaw, bag) : bag;
    const law = FS.effectiveLaw ? FS.effectiveLaw(survivor, shown) : survivor;
    return { survivor, law };
  };
  // `extra` (optional): { visibility, levelS } for the Lock marks row (W3-D).
  const styleGateCtx = (primitive, mapper, sp, extra) => {
    const { survivor, law } = lawsOf(sp);
    return { cls: primClassOf(primitive), primitive, mapper, sp: sp || {}, survivor, law, mono: isMonoLaw(law), ...(extra || {}) };
  };
  const monoAngleDead = (c) => {
    const FS = Vectura.SCENE_FILL_STYLES;
    return Boolean(c && c.mono && FS && FS.monoGate && FS.monoGate(c.law).angleDead);
  };
  // The Type list for a style bag (Contour greyed under a monoline law).
  const typeOptionsFor = (sp) => {
    const FS = Vectura.SCENE_FILL_STYLES;
    if (!FS || typeof FS.typeOptions !== 'function') return MAPPERS;
    return FS.typeOptions(MAPPERS, lawsOf(sp).law);
  };
  const GATE_NOTES = {
    monoAngle: (Vectura.SCENE_FILL_STYLES && Vectura.SCENE_FILL_STYLES.MONO_ANGLE_NOTE) || 'This Fill Style has no direction to turn, so Angle changes nothing.',
    monoCross: (Vectura.SCENE_FILL_STYLES && Vectura.SCENE_FILL_STYLES.MONO_CROSS_NOTE) || 'This Fill Style has no direction to cross, so Crosshatch draws the same picture as Hatch.',
    mono: 'This Fill Style draws its own marks and ignores this control.',
    triple: 'Triple hatch adds a third family only to Fill Styles that draw rung families. Ladder, Continuous Field, Deep Fill and the field-driven styles ignore it.',
    eccentricity: 'Eccentricity has no effect on a curved shape under Ladder or Deep Fill.',
    curvedHL: '— no effect on curved shapes',
    surfaceLocked: 'Not used while marks are locked to the surface.',
    glintSpiral: 'Center: Highlight draws the Origin Spiral law (a spiral wound from the specular point, spacing from tone). The Fill Style and the other spiral controls do not apply.',
  };
  const CONTROL_GATES = {
    facetMinRulings: (c) => (c.cls === 'curved' ? false : (c.cls === 'faceted' && c.mono ? GATE_NOTES.mono : (surfaceEffective(c) ? GATE_NOTES.surfaceLocked : true))),
    // Fill Fidelity scales the pose path's per-line sampling; a surface-locked fill is baked in object space.
    fillFidelity: (c) => (surfaceEffective(c) ? GATE_NOTES.surfaceLocked : true),
    angleRef: (c) => (c.cls === 'curved' ? false : (c.mono ? GATE_NOTES.mono : true)),
    linkFill: (c) => (c.cls === 'curved' ? false : (c.mono ? GATE_NOTES.mono : true)),
    // U4b: Cross angle is wired into the monoline laws that have a direction;
    // a law with no direction draws Crosshatch as Hatch, and no law reads
    // Cross density.
    crossAngleDelta: (c) => (monoAngleDead(c) ? GATE_NOTES.monoCross : true),
    crossDensityRatio: (c) => (c.mono ? GATE_NOTES.monoCross : true),
    // U4b: a direction-free monoline law ignores Angle.
    fillAngle: (c) => (monoAngleDead(c) ? GATE_NOTES.monoAngle : true),
    tripleHatch: (c) => {
      if (c.cls === 'faceted') return false;
      if (c.mono) return GATE_NOTES.triple;
      if (c.survivor === 'ladder') return GATE_NOTES.triple;
      return true;
    },
    // U5 (R3-1): Wrap is live on a curved Contour / Spiral and on a faceted Hatch,
    // and dead on the other two combinations (measured: each old key was dead on
    // half the shapes).
    wrap: (c) => ((c.mapper === 'hatch' || c.mapper === 'crosshatch') ? c.cls !== 'curved'
      : ((c.mapper === 'spiral' && c.sp.spiralCenter === 'highlight') ? GATE_NOTES.glintSpiral : c.cls !== 'faceted')),
    // U5 (M9a): Center: Highlight is the Origin Spiral law (it was a Fill Style). It is
    // live on faceted shapes too, so the Centre row always shows; while it is on, the
    // controls that shape the other two spirals have nothing to act on.
    spiralAngleOffset: (c) => (c.sp.spiralCenter === 'highlight' ? GATE_NOTES.glintSpiral : true),
    axisSnap: (c) => (c.sp.spiralCenter === 'highlight' ? GATE_NOTES.glintSpiral : true),
    toneLaw: (c) => ((c.mapper === 'spiral' && c.sp.spiralCenter === 'highlight') ? GATE_NOTES.glintSpiral : true),
    spiralEccentricity: (c) => (c.sp.spiralCenter === 'highlight' ? GATE_NOTES.glintSpiral : (c.cls === 'curved' && c.survivor === 'ladder' ? GATE_NOTES.eccentricity : true)),
    // W3-D: Lock marks to surface. Ask the engine's own rule (SurfaceLock.explainMarkSpace) as if the style asked for
    // 'surface'; a structural reason (an exclusion id, or no baker for this shape + Fill Style) disables the row.
    markSpace: (c) => markSpaceVerdict(c),
    dotAngle: (c) => { const s = c.sp.dotShape || 'dot'; return s !== 'dot' && s !== 'ring'; },
    // Hidden-but-live keys exposed by U3 (r3 §5). Each is shown only where it
    // measurably changes output.
    spiralPitch: (c) => (c.sp.spiralCenter === 'highlight' ? GATE_NOTES.glintSpiral : (c.cls !== 'curved' || isFlatWrap(c.sp, 'spiral'))),
    contourStep: (c) => c.cls !== 'curved' || isFlatWrap(c.sp, 'contour'),
    toneQuantLevels: (c) => c.law === 'contFieldQuant' && c.cls !== 'faceted',
    wobbleScale: (c) => (Number(c.sp.wobble) > 0) && c.mapper !== 'spiral' && c.mapper !== 'stipple' && c.cls !== 'curved',
  };
  // W3-D — plain-words reasons for SurfaceLock.explainMarkSpace().reason (an EXCLUSIONS id, or 'no baker').
  const MARKSPACE_REASONS = {
    xray: 'Lock marks to surface is off: an x-ray object shows its hidden side, which locked marks cannot draw.',
    highlightTreatment: 'Lock marks to surface is off: this highlight treatment re-draws marks per camera angle. Set the highlight treatment to Blank or Keep to lock.',
    highlightLightDriven: 'Lock marks to surface is off: a light-driven highlight moves with the camera.',
    toneBands: 'Lock marks to surface is off: Tone bands split the fill per pen. Set Tone bands to Off to lock.',
    tierPens: 'Lock marks to surface is off: Tier pens split the fill per pen.',
    wrapFlat: 'Lock marks to surface is off: Wrap is Flat, which draws in screen space. Set Wrap to Surface to lock.',
    contourRegion: 'Lock marks to surface is off: Region contours are drawn in screen space.',
    spiralFlatClip: 'Lock marks to surface is off: a flat-clip spiral is drawn in screen space.',
    emissiveCoreBlank: 'Lock marks to surface is off: this glowing object blanks its core per camera angle.',
    csgCarve: 'Lock marks to surface is off: a carved (boolean) solid has no single surface to lock to.',
    receiveShadow: 'Lock marks to surface is off: this object receives cast shadows, which are drawn per camera angle.',
    areaLight: 'Lock marks to surface is off: an area light shades per camera angle.',
    faceStyles: 'Lock marks to surface is off: this object has per-face styles, so one set of marks cannot cover it.',
    depthFade: 'Lock marks to surface is off: Fade by depth depends on the camera. Turn it off to lock.',
    'no baker': 'Lock marks to surface is not available for this shape and Fill Style yet.',
  };
  // True when this style's marks are effectively surface-locked (asked for AND the engine can honour it).
  const surfaceEffective = (c) => Boolean(c && c.sp && c.sp.markSpace === 'surface' && markSpaceVerdict(c) === true);
  const markSpaceReasonText = (reason) => MARKSPACE_REASONS[reason] || 'Lock marks to surface is not available for this style.';
  // Returns true (row live) or the note string (row disabled). Fails open when the surface-lock module is absent
  // or the primitive is unknown (scene scope), where only the engine can decide per object.
  const markSpaceVerdict = (c) => {
    const SL = Vectura.Scene3D && Vectura.Scene3D.SurfaceLock;
    if (!c || !SL || typeof SL.explainMarkSpace !== 'function') return true;
    const sp = c.sp || {};
    const style = { ...sp, markSpace: 'surface' };
    if (isFlatWrap(sp, c.mapper)) style.wrap = 'flat';
    const spec = { mapper: c.mapper, toneLaw: c.law, primitive: c.primitive, style };
    const ex = SL.explainMarkSpace(style, {
      spec, mapper: c.mapper, visibility: c.visibility,
      receiveShadow: c.receiveShadow === true, areaLight: c.areaLight === true,
      emissiveCoreBlank: c.emissiveCoreBlank === true, csgCarve: c.csgCarve === true, faceStyles: c.faceStyles === true,
    });
    if (ex.mode === 'surface') return true;
    if (ex.reason === 'no baker' && !c.primitive) return true;
    return markSpaceReasonText(ex.reason);
  };
  // The Level S read-out under the row: whether the WHOLE scene takes the fast path (group._sceneLevelS).
  const levelSHint = (levelS) => (levelS === true
    ? 'Fast drag: every fill in this scene is surface-locked, so turning the camera is a cheap re-frame.'
    : 'Not fast drag: at least one fill in this scene is not surface-locked, so turning the camera redraws it in full.');
  const gateVerdict = (key, ctx) => {
    const g = CONTROL_GATES[key];
    if (!g || !ctx) return true;
    try { return g(ctx); } catch (_) { return true; }
  };
  // Disable a rendered row with its reason: greyed, not focusable, the
  // reason in its tooltip AND in a click-driven (i) (the Fill Style row's
  // affordance), so it is not hover-only.
  const penInheritLabel = () => Vectura.SCENE_PEN_INHERIT || 'Same as layer';
  const castShadowSpec = () => Vectura.SCENE_CAST_SHADOW || {
    label: 'Cast shadow', aria: 'Object casts shadow',
    options: [{ value: 'on', label: 'On' }, { value: 'off', label: 'Off' }],
    fromStored: (e) => (e === false ? 'off' : 'on'), toStored: (v) => v !== 'off',
  };
  const receiveShadowSpec = () => Vectura.SCENE_RECEIVE_SHADOW || {
    label: 'Receive shadow', aria: 'Object receives shadows from other objects',
    castNote: 'Whether this object’s shadow is drawn. To see it land on another object, turn Receive On for that object.',
    options: (on) => [{ value: 'auto', label: on ? 'Auto (On)' : 'Auto (Off)' }, { value: 'on', label: 'On' }, { value: 'off', label: 'Off' }],
    fromStored: (r) => (r === true ? 'on' : (r === false ? 'off' : 'auto')),
    toStored: (v) => (v === 'on' ? true : (v === 'off' ? false : null)),
  };
  // Cast + Receive rows for any shadow bag owner (an object def, or a boolean
  // group layer's params). `sceneOn` is the scene default Auto resolves to.
  const mountCastReceiveRows = (host, comps, owner, commit, sceneOn) => {
    const UI = Vectura.UI;
    const CAST = castShadowSpec();
    const RECV = receiveShadowSpec();
    const bag = () => {
      if (!owner.shadow || typeof owner.shadow !== 'object') owner.shadow = { enabled: null };
      return owner.shadow;
    };
    // Under a "Shadow" subhead the rows read "Cast" / "Receive" (the 74 px label
    // column clips "Receive shadow"); the full wording stays in the tooltip and aria.
    subhead(host, 'Shadow');
    const shortRow = (full, short) => {
      const ctl = labeledRow(host, short);
      const lbl = ctl.parentNode.querySelector('.vs3-lbl');
      if (lbl) lbl.title = full;
      return ctl;
    };
    comps.push(UI.SegCtrl(shortRow(CAST.label, 'Cast'), {
      options: CAST.options,
      value: CAST.fromStored(owner.shadow && owner.shadow.enabled),
      ariaLabel: CAST.aria,
      onChange: (v) => { commit(() => { bag().enabled = CAST.toStored(v); }); },
    }));
    const recvRow = shortRow(RECV.label, 'Receive');
    comps.push(UI.SegCtrl(recvRow, {
      options: RECV.options(!!sceneOn),
      value: RECV.fromStored(owner.shadow ? owner.shadow.receive : undefined),
      ariaLabel: RECV.aria,
      onChange: (v) => { commit(() => { bag().receive = RECV.toStored(v); }); },
    }));
    if (RECV.castNote) buildLawInfoAffordance(recvRow.parentNode || recvRow, [{ text: RECV.castNote }], 'About Cast and Receive shadow');
  };
  const leafTitle = (type, fallback) => (Vectura.SCENE_LEAF_TITLES || {})[type] || fallback;
  const markRowDisabled = (rowEl, note) => {
    if (!rowEl || !rowEl.classList) return;
    rowEl.classList.add('is-disabled');
    rowEl.setAttribute('aria-disabled', 'true');
    rowEl.setAttribute('title', note);
    const ctl = rowEl.querySelector('.vs3-ctl');
    if (ctl) { ctl.inert = true; ctl.setAttribute('inert', ''); }
    const lbl = rowEl.querySelector('.vs3-lbl');
    buildLawInfoAffordance(rowEl, [{ text: note }], `Why ${(lbl && lbl.textContent) || 'this control'} has no effect`);
  };

  // U3 — keys exposed for the first time (engine-read, no UI before; r3 §5).
  // Not part of MAPPER_CONTROLS: none of them is seeded by `mapperDefaults`
  // (an absent key is today's output), so they never ride along a Type swap.
  // Auto -> Set must start from the spacing the engine is ACTUALLY using, so the
  // drawing does not jump. The engine owns that law (scene3d.js: hatchSpacing /
  // spiralPitchFor via regionSpacingFor); it is read through
  // Vectura.Scene3D.Spacing.regionSpacingFor when the engine exports it.
  // HANDOFF (scene3d.js): export { hatchSpacing, regionSpacingFor } on
  // Vectura.Scene3D.Spacing, then delete AUTO_SPACING_FALLBACK below.
  const AUTO_SPACING_FALLBACK = (mapper, density) => {
    const d = Math.min(500, Math.max(0, density));
    if (mapper === 'spiral') return Math.max(0.35, Math.min(14, 14 - 0.136 * Math.min(100, d)));
    if (d <= 100) return Math.max(1, 14 - 0.13 * d);
    if (d <= 200) return 1 - ((d - 100) / 100) * 0.7;
    return 0.3 - ((d - 200) / 300) * 0.12; // the engine's 200-500 taper down to 0.18
  };
  const autoRegionSpacing = (mapper, sp) => {
    const bag = Object.assign({}, sp, { contourStep: undefined, spiralPitch: undefined });
    const S = Vectura.Scene3D && Vectura.Scene3D.Spacing;
    if (S && typeof S.regionSpacingFor === 'function') return S.regionSpacingFor(mapper, bag);
    return AUTO_SPACING_FALLBACK(mapper, Number.isFinite(bag.fillDensity) ? bag.fillDensity : 50);
  };
  const D_SPIRAL_PITCH = { key: 'spiralPitch', kind: 'auto-slider', label: 'Pitch', ariaLabel: 'Spiral pitch (mm)', min: 0.35, max: 20, step: 0.01, autoFrom: (sp) => autoRegionSpacing('spiral', sp), help: 'Spacing between spiral turns, in mm. Auto follows Density. Applies to faceted shapes and to Flat mode.' };
  const D_CONTOUR_STEP = { key: 'contourStep', kind: 'auto-slider', label: 'Step', ariaLabel: 'Contour step (mm)', min: 0.18, max: 40, step: 0.01, autoFrom: (sp) => autoRegionSpacing('contour', sp), help: 'Spacing between contour rings, in mm. Auto follows Density. Applies to faceted shapes and to Region contours.' };
  const D_TONE_QUANT = { key: 'toneQuantLevels', kind: 'slider', label: 'Levels', ariaLabel: 'Quantized field levels', min: 4, max: 256, step: 1, default: 128, help: 'How many tone levels the quantized field snaps to. Fewer levels give stronger banding.' };
  const EXTRA_MAPPER_ROWS = {
    contour: [D_CONTOUR_STEP],
    spiral: [D_SPIRAL_PITCH],
  };
  // Keys the leaf panel renders with its own hand-built rows (live-drag
  // sliders, the +90 angle-dial conversion), so the shared renderer skips them
  // there. The scene editor renders every descriptor through the shared path.
  const LEAF_NATIVE_KEYS = new Set(['fillDensity', 'fillAngle', 'toneLaw', 'facetMinRulings',
    'sliceCount', 'sliceVisibility', 'sliceRotate', 'sliceTilt', 'sliceEndOverlap']);

  // ── U6 — artistic controls ─────────────────────────────────────────────────
  // Ranges and defaults come from Vectura.SCENE_FILL_CONTROLS (src/config/
  // scene3d-fill-controls.js). A row writes its key only when the user moves it,
  // so an untouched style stays byte-identical. A row that cannot change the
  // drawing here is greyed with the (i) reason; a row of a Fill Style that is not
  // selected is not drawn at all.
  const FILL_CTL = () => Vectura.SCENE_FILL_CONTROLS;
  const ART_NOTES = {
    needsCurved: 'This control shapes the ribbon of a curved shape. A box, plane or solid uses a different engine and ignores it.',
    needsNib: 'Nib angle and contrast shape the Calligraphic nib width. Set Width from to Calligraphic nib angle and Ends to Hard.',
    needsTaper: 'Taper controls shape tapered ends. Set Ends to Tapered.',
    rankGraded: 'A box, plane or solid in Ladder grades each face by its rank among the faces. A curve that keeps the order cannot change that. Use a curved shape or another Fill Style.',
    toneNone: 'This Fill Style has no tone to shape. It draws every ruling the same.',
    toneOff: 'Tone is off for this scene, so there is no shading to shape. Turn Tone on in the Scene tab.',
    needsTiers: 'Tier pens apply to the three-pen Fill Styles only.',
    bandsThreePen: 'The three-pen Fill Styles draw their own tiers. Use Tier pens to choose their pens.',
  };
  const artRound = (key, v) => {
    const st = FILL_CTL().CONTROLS[key].step;
    const inv = st >= 1 ? 1 : Math.round(1 / st);
    return Math.round(v * inv) / inv;
  };
  // One slider row bound to a fill-control key. `bag` is the live style params.
  const artSliderRow = (host, comps, bag, key, write, note, label) => {
    const d = FILL_CTL().CONTROLS[key];
    const row = moduleSliderRow(host, comps, label || d.label, {
      value: Number.isFinite(bag[key]) ? bag[key] : d.default,
      min: d.min, max: d.max, step: d.step, defaultValue: d.default, ariaLabel: d.aria || d.label,
      onCommit: (v) => { if (!note) write(key, artRound(key, v)); },
    });
    row.dataset.art = '1';
    if (d.help && !note) row.setAttribute('title', d.help);
    if (note) markRowDisabled(row, note);
    return row;
  };
  const artSelectRow = (host, comps, bag, key, write, note) => {
    const UI = Vectura.UI;
    const d = FILL_CTL().CONTROLS[key];
    const ctl = labeledRow(host, d.label);
    comps.push(UI.Select(ctl, {
      options: d.options, value: typeof bag[key] === 'string' ? bag[key] : d.default, ariaLabel: d.label,
      onChange: (v) => { if (!note) write(key, v); },
    }));
    ctl.parentNode.dataset.art = '1';
    if (note) markRowDisabled(ctl.parentNode, note);
    return ctl.parentNode;
  };
  const artToggleRow = (host, comps, bag, key, write, label, aria) => {
    const UI = Vectura.UI;
    const ctl = labeledRow(host, label);
    comps.push(UI.SegCtrl(ctl, {
      options: [{ value: 'off', label: 'Off' }, { value: 'on', label: 'On' }],
      value: bag[key] === true ? 'on' : 'off', ariaLabel: aria || label,
      onChange: (v) => write(key, v === 'on'),
    }));
    ctl.parentNode.dataset.art = '1';
    return ctl.parentNode;
  };

  // Rows that belong to one Fill Style. `law` is the survivor id, `eff` the engine
  // id after the sub-controls. `write(key, value)` commits one key.
  const renderLawArtRows = (host, comps, o, bag, law, eff, write) => {
    const FC = FILL_CTL();
    if (!FC) return;
    const prim = o.primitiveMode;
    const cls = primClassOf(prim);
    const faceted = cls === 'faceted';
    // etfKang: the Wrap origin pad. A top-down view of the object's upper hemisphere: the centre is the top pole,
    // the rim the equator. The rings follow the object, not the light or the camera.
    if (eff === 'etfKang' && Vectura.UI && Vectura.UI.XYPad) {
      const ctl = labeledRow(host, 'Wrap origin');
      const dx = FC.CONTROLS.wrapOriginX.default; const dy = FC.CONTROLS.wrapOriginY.default;
      const pad = Vectura.UI.XYPad(ctl, {
        value: { x: Number.isFinite(bag.wrapOriginX) ? bag.wrapOriginX : dx, y: Number.isFinite(bag.wrapOriginY) ? bag.wrapOriginY : dy },
        ariaLabel: 'Wrap origin',
        readout: (v) => (v.x || v.y ? `${Math.round(Math.asin(Math.min(1, Math.hypot(v.x, v.y))) * 180 / Math.PI)} deg off the top` : 'top pole'),
        onCommit: (v) => { if (typeof write.many === 'function') write.many({ wrapOriginX: v.x, wrapOriginY: v.y }); else { write('wrapOriginX', v.x); write('wrapOriginY', v.y); } },
      });
      comps.push(pad);
      // Touch path for the pad's double-click recentre: long-press the row label, then "Reset to default".
      if (Vectura.UI.attachResetHold) {
        Vectura.UI.attachResetHold(ctl.parentNode.querySelector('.vs3-lbl'), {
          label: 'Wrap origin',
          getDefault: () => ({ x: dx, y: dy }),
          reset: () => { pad.set({ x: dx, y: dy }); if (typeof write.many === 'function') write.many({ wrapOriginX: dx, wrapOriginY: dy }); else { write('wrapOriginX', dx); write('wrapOriginY', dy); } },
        });
      }
      ctl.parentNode.dataset.art = '1';
      ctl.parentNode.dataset.wrapOrigin = '1';
      ctl.parentNode.setAttribute('title', 'Where the rings are centred, seen from above: the middle is the top of the object, the rim its equator. Drag the knob or use the arrow keys. Double-click recentres.');
    }
    // Turing stripes: alignment, maturity, scale (mono, any shape).
    if (eff === 'turingStripe') {
      artSliderRow(host, comps, bag, 'stripeAlign', write, '');
      artSliderRow(host, comps, bag, 'patternMaturity', write, '');
      artSliderRow(host, comps, bag, 'stripeScale', write, '');
    }
    // Maze: join touching walls into polylines.
    if (eff === 'mazeFill') {
      const row = artToggleRow(host, comps, bag, 'chainMarks', write, 'Chain walls', 'Chain maze walls into polylines');
      row.setAttribute('title', 'Joins maze walls that touch into longer polylines. The ink is the same. The pen lifts far less.');
    }
    // Voronoi Web: join edges that meet within one pen width (U7).
    if (eff === 'voronoiWeb') {
      const row = artToggleRow(host, comps, bag, 'chainMarks', write, 'Chain edges', 'Chain Voronoi edges into polylines');
      row.setAttribute('title', 'Joins web edges that meet within one pen width into longer polylines, and orders them to cut pen travel. The picture is the same.');
    }
    // Width Ribbon family: nib + taper.
    if (law === 'taperedEnds') {
      const nibLive = eff === 'nibAngle';
      const taperLive = eff === 'taperedEnds';
      const gate = faceted ? ART_NOTES.needsCurved : '';
      artSliderRow(host, comps, bag, 'nibAngleDeg', write, gate || (nibLive ? '' : ART_NOTES.needsNib));
      artSliderRow(host, comps, bag, 'nibContrast', write, gate || (nibLive ? '' : ART_NOTES.needsNib));
      artSliderRow(host, comps, bag, 'taperLength', write, gate || (taperLive ? '' : ART_NOTES.needsTaper));
      artSliderRow(host, comps, bag, 'taperTipWidth', write, gate || (taperLive ? '' : ART_NOTES.needsTaper));
      artSliderRow(host, comps, bag, 'taperSoftness', write, gate || (taperLive ? '' : ART_NOTES.needsTaper));
    }
    // Wave family.
    if (law === 'ampSpacing') {
      const gate = faceted ? ART_NOTES.needsCurved : '';
      artSliderRow(host, comps, bag, 'waveLength', write, gate);
      artSelectRow(host, comps, bag, 'waveCrest', write, gate);
    }
    // Three-pen laws: send tier k to pen k of this document's palette.
    if (FS_PEN_LAWS().indexOf(eff) !== -1) {
      const pens = (Vectura.SETTINGS && Array.isArray(Vectura.SETTINGS.pens)) ? Vectura.SETTINGS.pens : [];
      const on = Array.isArray(bag.tierPens) && bag.tierPens.some((v) => v);
      const ctl = labeledRow(host, 'Tier pens');
      comps.push(Vectura.UI.SegCtrl(ctl, {
        options: [{ value: 'off', label: 'One pen' }, { value: 'on', label: 'Pens 1-3' }],
        value: on ? 'on' : 'off', ariaLabel: 'Draw tone tiers with pens 1 to 3 of the palette',
        onChange: (v) => {
          if (faceted) return;
          if (v === 'on') write('tierPens', pens.slice(0, 3).map((pn) => pn.id));
          else write('tierPens', null);
        },
      }));
      ctl.parentNode.dataset.art = '1';
      if (faceted) markRowDisabled(ctl.parentNode, ART_NOTES.needsCurved);
      else {
        ctl.parentNode.setAttribute('title', pens.length < 2
          ? 'Add pens to the palette first. Tier k draws with pen k of the palette.'
          : 'Tier 1 (fine), 2 (medium) and 3 (broad) draw with pens 1, 2 and 3 of the palette. Each pen carries its own width.');
        // U7: choose which pen each tier uses.
        if (on) penPickerRows(host, comps, bag, write, 3, 'Tier');
      }
    }
  };
  // U7 — one pen Select per tier / tone band. Writes `tierPens[k]`; a row left on
  // "Object pen" keeps that band on the object's own pen.
  const penPickerRows = (host, comps, bag, write, count, noun) => {
    const pens = (Vectura.SETTINGS && Array.isArray(Vectura.SETTINGS.pens)) ? Vectura.SETTINGS.pens : [];
    const cur = Array.isArray(bag.tierPens) ? bag.tierPens : [];
    for (let k = 0; k < count; k += 1) {
      const ctl = labeledRow(host, `${noun} ${k + 1} pen`);
      comps.push(Vectura.UI.Select(ctl, {
        options: [{ value: '', label: 'Object pen' }].concat(pens.map((pn) => ({ value: pn.id, label: pn.name || pn.id }))),
        value: cur[k] || '',
        ariaLabel: `${noun} ${k + 1} pen`,
        onChange: (v) => {
          const next = [];
          for (let i = 0; i < count; i += 1) next.push(i === k ? (v || null) : (cur[i] || null));
          write('tierPens', next.some(Boolean) ? next : null);
        },
      }));
      ctl.parentNode.dataset.art = '1';
      ctl.parentNode.setAttribute('title', `${noun} ${k + 1} draws with this pen. ${k === 0 ? 'Lightest' : (k === count - 1 ? 'Darkest' : 'Next darker')} ${noun.toLowerCase()}.`);
    }
  };
  const FS_PEN_LAWS = () => ((Vectura.STROKE_FILL_STYLES && Vectura.STROKE_FILL_STYLES.PEN_LAWS)
    || ['penInterleave', 'penStipple', 'penReserve', 'penCross', 'penPitchMatch', 'penFacing']);

  // Tone shaping + depth fade for every Fill Style (Style tab, below the mapper rows).
  const renderArtisticRows = (o) => {
    const FC = FILL_CTL();
    if (!FC || !FILL_MAPPERS.has(o.ctx.mapper)) return;
    const bag = o.sp || {};
    const noTone = o.ctx.law === 'none' ? ART_NOTES.toneNone : '';
    if (o.header) sectionHeader(o.host, 'Tone shaping');
    // A faceted Ladder hatch grades each face by RANK, so a monotone curve cannot change it.
    const rankOnly = (o.ctx.cls === 'faceted' && !o.ctx.mono && o.ctx.survivor === 'ladder')
      ? ART_NOTES.rankGraded : '';
    artSliderRow(o.host, o.comps, bag, 'toneGamma', o.write, noTone || rankOnly);
    artSliderRow(o.host, o.comps, bag, 'toneContrast', o.write, noTone || rankOnly);
    const fade = artToggleRow(o.host, o.comps, bag, 'depthFade', o.write, 'Fade by depth', 'Fade by depth: far surfaces draw lighter');
    if (noTone) markRowDisabled(fade, noTone);
    if (bag.depthFade === true) {
      artSliderRow(o.host, o.comps, bag, 'depthFadeStrength', o.write, noTone);
      artSliderRow(o.host, o.comps, bag, 'depthFadeNear', o.write, noTone);
      artSliderRow(o.host, o.comps, bag, 'depthFadeFar', o.write, noTone);
    }
    // U7: split any Fill Style into 2-4 tone bands, one pen each.
    const threePen = FS_PEN_LAWS().indexOf(o.ctx.law) !== -1;
    const bandsNote = threePen ? ART_NOTES.bandsThreePen : (o.toneOff ? ART_NOTES.toneOff : (noTone || ''));
    const nBands = Math.round(Number(bag.toneBands)) >= 2 ? Math.min(4, Math.round(Number(bag.toneBands))) : 0;
    const bctl = labeledRow(o.host, 'Pen bands');
    o.comps.push(Vectura.UI.SegCtrl(bctl, {
      options: [{ value: '0', label: 'Off' }, { value: '2', label: '2' }, { value: '3', label: '3' }, { value: '4', label: '4' }],
      value: String(nBands), ariaLabel: 'Pen bands: split the drawing into 2 to 4 tone bands, one pen each',
      onChange: (v) => {
        if (bandsNote) return;
        const n = Number(v);
        const pens = (Vectura.SETTINGS && Array.isArray(Vectura.SETTINGS.pens)) ? Vectura.SETTINGS.pens : [];
        // Start each band on pen k of the palette; the rows below change that.
        const patch = { toneBands: n, tierPens: n >= 2 ? pens.slice(0, n).map((pn) => pn.id) : null };
        if (typeof o.writeMany === 'function') o.writeMany(patch);
        else { o.write('toneBands', n); o.write('tierPens', patch.tierPens); }
      },
    }));
    bctl.parentNode.dataset.art = '1';
    if (bandsNote) markRowDisabled(bctl.parentNode, bandsNote);
    else bctl.parentNode.setAttribute('title', FC.CONTROLS.toneBands.help);
    if (nBands && !bandsNote) penPickerRows(o.host, o.comps, bag, o.write, nBands, 'Band');
  };

  // The ONE Angle row. Every surface that offers a dial (descriptor rows, the
  // Object 3D leaf, the Boolean group panel) mounts it here, so the number always
  // shows the STORED value, the descriptor's min/max reach the dial (Slice Tilt
  // -180..180, Cross angle 10..170) and the hand offset (fillAngle only) is
  // applied in one place. Mounts the shared DialSlider (mountDialRow, compass
  // orientation) with the hand offset as its pin offset, so the slider and the
  // value box stay in the stored unit. Falls back to a slider when the dial
  // component is absent.
  const angleDialRow = (host, comps, o) => {
    const UI = Vectura.UI;
    const min = Number.isFinite(o.min) ? o.min : 0;
    const max = Number.isFinite(o.max) ? o.max : 360;
    const clampV = (v) => Math.min(max, Math.max(min, v));
    const value = Number.isFinite(o.value) ? o.value : (Number.isFinite(o.defaultValue) ? o.defaultValue : 0);
    const inst = mountDialRow(host, {
      param: o.param || 'angle', value, min, max, step: o.step || 1,
      ariaLabel: o.ariaLabel, defaultValue: o.defaultValue, offset: o.handOffset || 0,
      onChange: o.onChange ? (v) => o.onChange(clampV(v)) : undefined,
      onCommit: (v) => o.onCommit(clampV(v)),
    });
    comps.push(inst || UI.Slider(host, {
      value, min, max, step: o.step || 1, defaultValue: o.defaultValue, ariaLabel: o.ariaLabel,
      onCommit: (v) => o.onCommit(v),
    }));
  };

  const moduleSliderRow = (host, comps, label, props) => {
    const ctl = labeledRow(host, label);
    comps.push(Vectura.UI.Slider(ctl, props));
    return ctl.parentNode;
  };

  // Render ONE descriptor row. `o` = { host, comps, row(label)->ctl host,
  // sp (resolved params, read-only), write(key, value), remove(key),
  // ctx (styleGateCtx), lawpick(d, raw)? }. Returns the row element (or null).
  const renderDescriptorRow = (d, o) => {
    const UI = Vectura.UI;
    const verdict = gateVerdict(d.key, o.ctx);
    if (verdict === false) return null;
    const disabledNote = typeof verdict === 'string' ? verdict : '';
    const sp = o.sp || {};
    const has = sp[d.key] !== undefined && sp[d.key] !== null;
    const raw = typeof d.readValue === 'function' ? d.readValue(sp, o.ctx) : (has ? sp[d.key] : d.default);
    const write = (val) => { if (!disabledNote) o.write(d.key, val); };
    const aria = d.ariaLabel || d.label;
    const before = o.host.childElementCount;
    if (d.kind === 'slider') {
      moduleSliderRow(o.host, o.comps, d.label, d.scale === 'density'
        ? densityProps({ value: Number.isFinite(raw) ? raw : d.default, ariaLabel: aria, onCommit: (v) => write(Math.round(v)) })
        : {
          value: Number.isFinite(raw) ? raw : d.default,
          min: d.min, max: d.max, step: d.step, defaultValue: d.default, ariaLabel: aria,
          onCommit: (v) => write(v),
        });
    } else if (d.kind === 'auto-slider') {
      // Absent key = AUTO (derived from Density). "Set" writes the current
      // derived value, so switching it on never jumps the drawing.
      const auto = !Number.isFinite(sp[d.key]);
      o.comps.push(UI.SegCtrl(o.row(d.label), {
        options: [{ value: 'auto', label: 'Auto' }, { value: 'set', label: 'Set' }],
        value: auto ? 'auto' : 'set',
        ariaLabel: `${aria} mode`,
        onChange: (v) => {
          if (disabledNote) return;
          if (v === 'auto') o.remove(d.key);
          else o.write(d.key, Math.min(d.max, Math.max(d.min, Math.round(d.autoFrom(sp) * 100) / 100)));
        },
      }));
      if (!auto) {
        moduleSliderRow(o.host, o.comps, '', {
          value: sp[d.key], min: d.min, max: d.max, step: d.step,
          defaultValue: Math.min(d.max, Math.max(d.min, Math.round(d.autoFrom(sp) * 100) / 100)), ariaLabel: aria,
          onCommit: (v) => write(v),
        });
      }
    } else if (d.kind === 'dial') {
      angleDialRow(o.row(d.label), o.comps, {
        param: d.key, value: Number.isFinite(raw) ? raw : d.default, min: d.min, max: d.max, step: d.step,
        defaultValue: d.default, ariaLabel: aria, handOffset: d.handOffset,
        onCommit: (v) => write(v),
      });
    } else if (d.kind === 'select') {
      const selOptions = (d.key === 'dotShape' && raw === DOT_SHAPE_LEGACY.value) ? d.options.concat([DOT_SHAPE_LEGACY]) : d.options;
      o.comps.push(UI.Select(o.row(d.label), { options: selOptions, value: typeof raw === 'string' ? raw : d.default, ariaLabel: aria, onChange: (v) => write(v) }));
    } else if (d.kind === 'lawpick') {
      if (typeof o.lawpick === 'function') o.lawpick(d, raw);
    } else if (d.kind === 'seg') {
      o.comps.push(UI.SegCtrl(o.row(d.label), { options: d.options, value: typeof raw === 'string' ? raw : d.default, ariaLabel: aria, onChange: (v) => write(v) }));
    } else if (d.kind === 'toggle') {
      o.comps.push(UI.SegCtrl(o.row(d.label), {
        options: [{ value: 'off', label: 'Off' }, { value: 'on', label: 'On' }],
        value: raw === true ? 'on' : 'off', ariaLabel: aria,
        onChange: (v) => write(typeof d.toStored === 'function' ? d.toStored(v === 'on') : v === 'on'),
      }));
    } else if (d.kind === 'action') {
      const host = o.row(d.label);
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'vs3-tree-addbtn';
      btn.textContent = d.actionLabel || d.label;
      btn.setAttribute('aria-label', aria);
      if (d.help) btn.title = d.help;
      btn.addEventListener('click', () => { if (!disabledNote) d.run(o); });
      host.appendChild(btn);
    } else if (d.kind === 'multi') {
      const cur = raw && typeof raw === 'object' ? raw : d.default;
      const selected = d.options.filter((opt) => cur[opt.value] !== false).map((opt) => opt.value);
      o.comps.push(UI.TogGrp(o.row(d.label), {
        options: d.options, multiple: true, value: selected, ariaLabel: aria,
        onChange: (arr) => {
          const next = {};
          d.options.forEach((opt) => { next[opt.value] = arr.indexOf(opt.value) !== -1; });
          write(next);
        },
      }));
    }
    let firstRow = null;
    for (let i = before; i < o.host.childElementCount; i += 1) {
      const el = o.host.children[i];
      if (!el || !el.classList || !el.classList.contains('vs3-row')) continue;
      if (!firstRow) firstRow = el;
      if (d.key === 'markSpace') el.classList.add('vs3-row-long-lbl');
      if (d.help && !disabledNote) el.setAttribute('title', d.help);
      if (disabledNote) markRowDisabled(el, disabledNote);
    }
    if (d.key === 'markSpace' && o.ctx && typeof o.ctx.levelS === 'boolean') {
      const hint = document.createElement('div');
      hint.className = 'vs3-markspace-hint';
      hint.dataset.levelS = o.ctx.levelS ? '1' : '0';
      hint.setAttribute('role', 'note');
      hint.textContent = o.ctx.levelS ? 'Fast drag' : 'Full redraw while dragging';
      hint.title = levelSHint(o.ctx.levelS);
      o.host.appendChild(hint);
    }
    return firstRow;
  };

  // The mapper's own rows (MAPPER_CONTROLS + the U3 extras). `skip` is a Set
  // of keys the calling surface already rendered itself.
  const renderMapperRows = (o, skip) => {
    const descs = (MAPPER_CONTROLS[o.ctx.mapper] || []).concat(EXTRA_MAPPER_ROWS[o.ctx.mapper] || []);
    descs.forEach((d) => { if (!skip || !skip.has(d.key)) renderDescriptorRow(d, o); });
    if (FILL_MAPPERS.has(o.ctx.mapper)) renderDescriptorRow(D_TONE_QUANT, o);
    renderArtisticRows(o);
  };

  // U3 — which fills READ the scene Tone section (measured, r3 §2c, object-
  // only hash). Bands / Thresholds / Coverage shape Ladder on curved hatch /
  // contour, every curved Spiral/Stipple, and faceted Hatch/Crosshatch under
  // a non-field style; everything else sets its own tone. Specular is drawn
  // only on faceted Hatch/Crosshatch (PRH-027 keeps the curved specular stage
  // off in the engine — this gates the UI only).
  const toneLiveFor = (c) => {
    if (!c || !FILL_MAPPERS.has(c.mapper) || c.law === 'none') return false;
    if (c.cls === 'faceted') return (c.mapper === 'hatch' || c.mapper === 'crosshatch') && !c.mono;
    if (c.cls === 'curved') return c.mapper === 'spiral' || c.mapper === 'stipple' || c.survivor === 'ladder';
    return true;
  };
  const specularLiveFor = (c) => Boolean(c && c.cls === 'faceted'
    && (c.mapper === 'hatch' || c.mapper === 'crosshatch') && c.law !== 'none' && !c.mono);
  // A23 — the Shading slider (p.tone.darkness): which Fill Styles follow it. The v2 tone curve is shared by Ladder (Hatch,
  // Crosshatch, Contour, Spiral, Stipple), Duty Cycle, End Shorten, Mezzotint Region and the mark laws (Tick, Dot Screen, Dash
  // Ramp, Scribble, Bundle Count: mid-tones only past the default). Every other Fill Style draws its own tone and ignores it.
  const SHADING_LAWS = new Set(['ladder', 'dutyConst', 'endShorten', 'mezzoRegion', 'mkTick', 'mkDotScreen', 'mkDashRamp', 'mkScribble', 'bundleCount']);
  const shadingLiveFor = (c) => Boolean(c && FILL_MAPPERS.has(c.mapper) && c.law !== 'none'
    && (c.survivor === 'ladder' || SHADING_LAWS.has(c.law)));
  // Mezzotint Region and the mark laws follow Shading only in the mid-tones (past 50); the Ladder, Duty Cycle and End Shorten follow it fully.
  const MIDTONE_SHADING_LAWS = new Set(['mezzoRegion', 'mkTick', 'mkDotScreen', 'mkDashRamp', 'mkScribble', 'bundleCount']);
  const TONE_NOTES = {
    shadingMidtones: 'Past 50, this fill style follows Shading only in the mid-tones: the darkest tone and the highlights stay put.',
    shading: 'How dark the shading gets: the darkest tone and the mid-tones, never the paper or the highlight. Density sets how many lines are drawn (plot time); Shading sets how much ink the shadows get. 50 is the standard look; 0 is light, 100 is as dark as lines can go without overlapping. Followed by Ladder (Hatch, Crosshatch, Contour, Spiral, Stipple), and, with marks locked to the surface, by Duty Cycle, End Shorten, Mezzotint Region and the mark Fill Styles (Tick, Dot Screen, Dash Ramp, Scribble, Bundle Count; past 50 Mezzotint and the marks darken only their mid-tones). Other Fill Styles set their own tone and ignore it.',
    shadingLegacy: 'Shading needs the realistic light model. This scene uses the legacy model (an older document), so its shading is fixed.',
    shadingFlat: 'Flat shading has no tone, so Shading changes nothing. Pick 2-4 bands.',
    shadingNone: 'No object in this scene uses a Fill Style that follows Shading (Ladder, Duty Cycle, End Shorten, Mezzotint Region or a mark Fill Style).',
    bands: 'Bands, Thresholds and Coverage shape Ladder fills, Spiral and Stipple on curved shapes, and Hatch on faceted shapes. Other Fill Styles set their own tone. These rows also shape the ground and the cast shadows.',
    bandsNone: 'No object in this scene uses a Fill Style that reads these bands. They still shape the ground and the cast shadows.',
    specular: 'Specular is drawn only on faceted shapes (box, plane, solid) with Hatch or Crosshatch. Curved shapes do not draw it.',
  };

  // H3 — is a directional key light in FRONT of or BEHIND the subject, as the camera sees it? Same convention as the
  // specular hotspot (regions.js): rotate the toward-light vector into camera space, where +z points at the viewer.
  const lightFacing = (light, camera) => {
    const Lt = Vectura.Scene3D && Vectura.Scene3D.Lighting;
    const G3 = Vectura.Geometry3D;
    if (!Lt || !G3 || typeof G3.rotatePoint !== 'function' || !light) return null;
    const cam = camera || {};
    const num = (x, d) => (Number.isFinite(x) ? x : d);
    const Lc = G3.rotatePoint(Lt.towardLight(light), { yaw: num(cam.yaw, -30), pitch: num(cam.pitch, 20), roll: num(cam.roll, 0) });
    return Lc && Lc.z >= 0 ? 'front' : 'behind';
  };
  const LIGHT_FACING_TEXT = { front: 'Key light: in front of the subject', behind: 'Key light: behind the subject' };

  const sectionHeader = (host, text) => {
    const hdr = document.createElement('div');
    hdr.className = 'vs3-hl-hdr';
    hdr.textContent = text;
    host.appendChild(hdr);
    return hdr;
  };

  // ── Line treatment (Phase 1.1) — line type / dash length / hand wobble,
  // plus the U3 additions Wobble scale and Overstroke (both engine-read,
  // geometry3d.js strokeTreatment, never offered before). Every fill mapper.
  const renderLineRows = (o) => {
    const UI = Vectura.UI;
    if (!FILL_MAPPERS.has(o.ctx.mapper)) return;
    const rp = o.sp || {};
    if (o.header) sectionHeader(o.host, 'Stroke');
    o.comps.push(UI.Select(o.row('Line'), {
      options: LINE_TYPE_OPTIONS,
      value: typeof rp.lineType === 'string' ? rp.lineType : 'solid',
      ariaLabel: 'Line type',
      onChange: (v) => o.write('lineType', v),
    }));
    // Dash length (I15) — only meaningful when the line dashes.
    const lt = typeof rp.lineType === 'string' ? rp.lineType : 'solid';
    if (lt === 'dashed' || lt === 'dashdot' || lt === 'dotted') {
      moduleSliderRow(o.host, o.comps, 'Dash length', {
        value: Number.isFinite(rp.dashScale) ? rp.dashScale : STROKE_DEFAULTS.dashScale,
        min: 0.25, max: 4, step: 0.05, defaultValue: STROKE_DEFAULTS.dashScale,
        ariaLabel: 'Dash length',
        onCommit: (v) => o.write('dashScale', v),
      });
    }
    moduleSliderRow(o.host, o.comps, 'Wobble', {
      value: Number.isFinite(rp.wobble) ? rp.wobble : STROKE_DEFAULTS.wobble,
      min: 0, max: 100, step: 1, defaultValue: STROKE_DEFAULTS.wobble,
      ariaLabel: 'Hand wobble',
      onCommit: (v) => o.write('wobble', v),
    });
    // Wobble scale — the waver's wavelength (mm). It resamples only segments
    // LONGER than the scale, so it is measured dead on curved fills (their
    // lines are already finely sampled) and on Spiral/Stipple everywhere.
    if (gateVerdict('wobbleScale', o.ctx) === true) {
      const row = moduleSliderRow(o.host, o.comps, 'Wobble scale', {
        value: Number.isFinite(rp.wobbleScale) ? rp.wobbleScale : STROKE_DEFAULTS.wobbleScale,
        min: 1, max: 30, step: 0.5, defaultValue: STROKE_DEFAULTS.wobbleScale,
        ariaLabel: 'Wobble scale (mm)',
        onCommit: (v) => o.write('wobbleScale', v),
      });
      if (row) row.setAttribute('title', 'Wavelength of the hand wobble, in mm. Larger values give a slower waver.');
    }
    const osCtl = o.row('Overstroke');
    o.comps.push(UI.SegCtrl(osCtl, {
      options: [{ value: 'off', label: 'Off' }, { value: 'on', label: 'On' }],
      value: rp.overstroke === true ? 'on' : 'off',
      ariaLabel: 'Overstroke (draw each fill line twice)',
      onChange: (v) => o.write('overstroke', v === 'on'),
    }));
    if (osCtl.parentNode) osCtl.parentNode.setAttribute('title', 'Draws every fill line a second time, for a denser, wetter line.');
  };

  // ── Highlight treatment (Phase 4). PRH-027 keeps the curved highlight
  // stages OFF in the engine (HL_STAGE.treatment/specular), so on a curved
  // shape only Blank / Alt fill / Burst change anything: the other treatments
  // are disabled in the list, and Mode / Sensitivity / Shadow grade / HL
  // density / HL pen are removed. Highlight band count is dead in every
  // context measured (r3 §2b) and is not offered.
  const renderHighlightRows = (o) => {
    const UI = Vectura.UI;
    if (!FILL_MAPPERS.has(o.ctx.mapper)) return;
    const SH = SCENE_HIGHLIGHT();
    if (!SH) return;
    const rp = o.sp || {};
    const curved = o.ctx.cls === 'curved';
    const facetedNonHatch = o.ctx.cls === 'faceted' && o.ctx.mapper !== 'hatch' && o.ctx.mapper !== 'crosshatch';
    const treatment = SH.resolve(rp.highlightTreatment);
    sectionHeader(o.host, 'Highlight');
    const CURVED_LIVE = ['blank', 'altFill', 'burst'];
    const options = SH.TREATMENTS.map((opt) => {
      const dead = curved && CURVED_LIVE.indexOf(opt.value) === -1 && opt.value !== treatment;
      return dead ? { value: opt.value, label: opt.label + GATE_NOTES.curvedHL, disabled: true } : opt;
    });
    o.comps.push(UI.Select(o.row('Treatment'), {
      options, value: treatment, ariaLabel: 'Highlight treatment',
      onChange: (v) => o.write('highlightTreatment', v),
    }));
    if (!curved && !facetedNonHatch) {
      const hlMode = rp.highlightMode === 'lightDriven' ? 'lightDriven' : 'perFace';
      o.comps.push(UI.SegCtrl(o.row('Highlight mode'), {
        options: [{ value: 'perFace', label: 'Per-face' }, { value: 'lightDriven', label: 'Light' }],
        value: hlMode, ariaLabel: 'Highlight mode',
        onChange: (v) => o.write('highlightMode', v),
      }));
      const stageOf = (val) => Math.min(6, Math.max(1, Math.round(Number.isFinite(val) ? val : 1)));
      if (hlMode === 'lightDriven') {
        moduleSliderRow(o.host, o.comps, 'Sensitivity', {
          value: stageOf(rp.highlightSensitivity), min: 1, max: 6, step: 1, defaultValue: 1, ariaLabel: 'Highlight sensitivity',
          onCommit: (v) => o.write('highlightSensitivity', Math.round(v)),
        });
      }
      moduleSliderRow(o.host, o.comps, 'Shadow grade', {
        value: stageOf(rp.shadowSensitivity), min: 1, max: 6, step: 1, defaultValue: 1, ariaLabel: 'Shadow sensitivity',
        onCommit: (v) => o.write('shadowSensitivity', Math.round(v)),
      });
    }
    if (!SH.hasDetailControls(treatment)) return;
    // U5 (NEW-2): Restyle line carries a line type. (NEW-3): Thin carries a granularity.
    if (treatment === 'restyle') {
      o.comps.push(UI.Select(o.row('Line'), {
        options: SH.LINE_TYPES, value: SH.lineTypeOf(rp), ariaLabel: 'Highlight line type',
        onChange: (v) => o.writeMany ? o.writeMany({ highlightTreatment: 'restyle', highlightLineType: v }) : o.write('highlightLineType', v),
      }));
    }
    if (treatment === 'thin') {
      o.comps.push(UI.SegCtrl(o.row('Thin by'), {
        options: SH.THIN_BY, value: SH.thinByOf(rp), ariaLabel: 'Highlight thinning granularity',
        onChange: (v) => o.writeMany ? o.writeMany({ highlightTreatment: 'thin', highlightThinBy: v }) : o.write('highlightThinBy', v),
      }));
    }
    if (!curved && (treatment === 'thin' || treatment === 'altFill')) {
      moduleSliderRow(o.host, o.comps, 'Highlight density', {
        value: Number.isFinite(rp.highlightDensity) ? rp.highlightDensity : 25,
        min: 1, max: 100, step: 1, defaultValue: 25, ariaLabel: 'Highlight density',
        onCommit: (v) => o.write('highlightDensity', v),
      });
    }
    if (treatment === 'altFill') {
      o.comps.push(UI.Select(o.row('Alt fill'), {
        options: ALT_FILL_MAPPER_OPTIONS,
        value: altFillOf(rp),
        ariaLabel: 'Alternate fill mapper',
        onChange: (v) => {
          if (v === 'lines' && o.writeMany) o.writeMany({ altFillMapper: 'lines', altFillLayers: altFillLayersOf(rp) });
          else o.write('altFillMapper', v);
        },
      }));
      if (altFillOf(rp) === 'lines') {
        // U7: the lines turn with Alt angle; a second layer crosses at the Cross angle.
        artSliderRow(o.host, o.comps, rp, 'altFillAngle', o.write, '');
        o.comps.push(UI.SegCtrl(o.row('Layers'), {
          options: [{ value: '1', label: '1' }, { value: '2', label: '2' }],
          value: String(altFillLayersOf(rp)),
          ariaLabel: 'Alternate fill line layers',
          onChange: (v) => (o.writeMany
            ? o.writeMany({ altFillMapper: 'lines', altFillLayers: v === '2' ? 2 : 1 })
            : o.write('altFillLayers', v === '2' ? 2 : 1)),
        }));
      }
    }
    if (treatment === 'burst') {
      moduleSliderRow(o.host, o.comps, 'Burst count', {
        value: Number.isFinite(rp.burstCount) ? rp.burstCount : 16,
        min: 6, max: 48, step: 1, defaultValue: 16, ariaLabel: 'Burst ray count',
        onCommit: (v) => o.write('burstCount', v),
      });
      o.comps.push(UI.SegCtrl(o.row('Burst center'), {
        options: [{ value: 'specular', label: 'Highlight' }, { value: 'centroid', label: 'Center' }],
        value: rp.burstCenter === 'centroid' ? 'centroid' : 'specular',
        ariaLabel: 'Burst center',
        onChange: (v) => o.write('burstCenter', v),
      }));
    }
    if (!curved) {
      o.comps.push(UI.Select(o.row('Highlight pen'), {
        options: [{ value: '', label: penInheritLabel() }].concat((o.pens || []).map((pn) => ({ value: pn.id, label: pn.name || pn.id }))),
        value: rp.highlightPenId || '',
        ariaLabel: 'Highlight pen',
        onChange: (v) => o.write('highlightPenId', v || null),
      }));
    }
  };

  // ── X-ray (Phase 6) — only for an object whose visibility is 'xray'.
  // Front=Faded is dead on faceted shapes (r3 §2b), so that row is removed
  // there. (r3 also listed Back line as dead; scene-xray-needs-fill.test.js
  // measures it live on a capsule in a scene tree, so it stays.)
  const renderXrayRows = (o) => {
    const UI = Vectura.UI;
    const hdr = document.createElement('div');
    hdr.className = 'vs3-xray-hdr';
    hdr.textContent = 'X-ray';
    o.host.appendChild(hdr);
    if (!FILL_MAPPERS.has(o.ctx.mapper)) {
      const note = document.createElement('div');
      note.className = 'vs3-xray-note';
      note.textContent = 'Back faces need a surface fill — set Fill above.';
      o.host.appendChild(note);
      return;
    }
    const rp = o.sp || {};
    o.comps.push(UI.SegCtrl(o.row('Back faces'), {
      options: [{ value: 'off', label: 'Off' }, { value: 'on', label: 'On' }],
      value: rp.xrayBackFaces !== false ? 'on' : 'off',
      ariaLabel: 'X-ray back-face fills',
      onChange: (v) => o.write('xrayBackFaces', v === 'on'),
    }));
    moduleSliderRow(o.host, o.comps, 'Back density', {
      value: Number.isFinite(rp.xrayBackDensity) ? rp.xrayBackDensity : 0.4,
      min: 0.2, max: 1, step: 0.05, defaultValue: 0.4,
      ariaLabel: 'X-ray back-face density',
      onCommit: (v) => o.write('xrayBackDensity', v),
    });
    // U5 (R3-3): an occluded line is stamped [3,2] when its own dash is empty, so
    // 'Solid' always drew Dashed. The option is gone; a stored 'solid' shows as Dashed.
    o.comps.push(UI.Select(o.row('Back line'), {
      options: LINE_TYPE_OPTIONS.filter((opt) => opt.value !== 'solid'),
      value: (rp.xrayBackLineType === 'dotted' || rp.xrayBackLineType === 'dashdot') ? rp.xrayBackLineType : 'dashed',
      ariaLabel: 'X-ray back-face line type',
      onChange: (v) => o.write('xrayBackLineType', v),
    }));
    // U5 (R3-8): Depth cue is two flags (the old Off / Density / Weight / Both enum).
    const legacyCue = rp.xrayDepthCue;
    const cueDensityOn = (rp.xrayCueDensity !== undefined || rp.xrayCueWeight !== undefined)
      ? rp.xrayCueDensity === true : (legacyCue === 'density' || legacyCue === 'both');
    const cueWeightOn = (rp.xrayCueDensity !== undefined || rp.xrayCueWeight !== undefined)
      ? rp.xrayCueWeight === true : (legacyCue === 'weight' || legacyCue === 'both');
    o.comps.push(UI.SegCtrl(o.row('Depth → density'), {
      options: [{ value: 'off', label: 'Off' }, { value: 'on', label: 'On' }],
      value: cueDensityOn ? 'on' : 'off', ariaLabel: 'X-ray depth cue drives density',
      onChange: (v) => (o.writeMany ? o.writeMany({ xrayCueDensity: v === 'on', xrayCueWeight: cueWeightOn, xrayDepthCue: undefined }) : o.write('xrayCueDensity', v === 'on')),
    }));
    o.comps.push(UI.SegCtrl(o.row('Depth → weight'), {
      options: [{ value: 'off', label: 'Off' }, { value: 'on', label: 'On' }],
      value: cueWeightOn ? 'on' : 'off', ariaLabel: 'X-ray depth cue drives stroke weight',
      onChange: (v) => (o.writeMany ? o.writeMany({ xrayCueWeight: v === 'on', xrayCueDensity: cueDensityOn, xrayDepthCue: undefined }) : o.write('xrayCueWeight', v === 'on')),
    }));
    o.comps.push(UI.Select(o.row('Back pen'), {
      options: [{ value: '', label: penInheritLabel() }].concat((o.pens || []).map((pn) => ({ value: pn.id, label: pn.name || pn.id }))),
      value: rp.xrayBackPenId || '',
      ariaLabel: 'X-ray back-face pen',
      onChange: (v) => o.write('xrayBackPenId', v || null),
    }));
    {
      // U5 (R3-2): "Front: Faded" was a dotted front line. Same Line types as Back line.
      // U7: a box, plane or solid draws its near fill through the face path, which never
      // reads this, so the row stays visible and says why (it used to vanish).
      const frontNote = o.ctx.cls === 'faceted'
        ? 'A box, plane or solid draws its near surface through the face path, which has one line type. Use Line type in the Line section. This control shapes the near surface of a curved shape.'
        : '';
      const frontCtl = o.row('Front line');
      o.comps.push(UI.Select(frontCtl, {
        options: LINE_TYPE_OPTIONS,
        value: LINE_TYPE_OPTIONS.some((opt) => opt.value === rp.xrayFrontLineType) ? rp.xrayFrontLineType
          : (rp.xrayFront === 'faded' ? 'dotted' : 'solid'),
        ariaLabel: 'X-ray near surface line type',
        onChange: (v) => {
          if (frontNote) return;
          return (o.writeMany ? o.writeMany({ xrayFrontLineType: v, xrayFront: undefined }) : o.write('xrayFrontLineType', v));
        },
      }));
      if (frontNote && frontCtl && frontCtl.parentNode) markRowDisabled(frontCtl.parentNode, frontNote);
    }
  };

  // Compact panel for one object3d LEAF layer — Inspector (dims / transform /
  // fidelity / visibility / role) + Style, re-keyed to layer.params.
  // A LOG slider: equal distances on the track are equal RATIOS. The slider runs
  // in log2 space underneath; the chip reads and writes the real number, and the
  // callbacks receive the real number too, so stored values never change.
  //   o = { min, max, value, defaultValue, ariaLabel, fmt(n)->text, step?,
  //         onChange?(n), onCommit?(n) }
  const logScaleProps = (o) => {
    const clampN = (n) => Math.min(o.max, Math.max(o.min, n));
    // The step grid starts at min, so the last grid point can sit just short of
    // max. Anything within one step of an end snaps to that end exactly.
    const stepSz = o.step || 0.01;
    const lo = Math.log2(o.min); const hi = Math.log2(o.max);
    const toReal = (pos) => (pos >= hi - stepSz ? o.max : (pos <= lo + stepSz * 0.0001 ? o.min : clampN(Math.pow(2, pos))));
    return {
      value: Math.log2(clampN(Number.isFinite(o.value) && o.value > 0 ? o.value : o.defaultValue)),
      min: Math.log2(o.min), max: Math.log2(o.max), step: o.step || 0.01, precision: 4,
      defaultValue: Math.log2(o.defaultValue),
      ariaLabel: o.ariaLabel,
      format: (pos) => o.fmt(toReal(pos)),
      parse: (txt) => { const n = parseFloat(String(txt).replace(/[x×\s]/gi, '')); return n > 0 ? Math.log2(n) : NaN; },
      onChange: o.onChange ? (pos) => o.onChange(toReal(pos)) : undefined,
      onCommit: o.onCommit ? (pos) => o.onCommit(toReal(pos)) : undefined,
    };
  };
  // A multiplicative factor (the Ground size idiom): the default 1x sits near
  // the middle instead of at 18% of a linear 0.1..5 travel.
  const fmtFactor = (n) => `${n >= 10 ? n.toFixed(1) : n.toFixed(2)}×`;
  const logFactorProps = (o) => logScaleProps({ ...o, fmt: fmtFactor });
  // Fill density runs 1..500 but the drawing stops changing near 250, so a
  // linear track wastes its right half. On a log track 1..250 spans ~90% of the
  // travel and the default 50 sits near the middle. Stored values are the same
  // whole numbers as before.
  const fmtDensity = (n) => String(Math.round(n));
  const densityProps = (o) => logScaleProps({ ...o, min: 1, max: DENSITY_MAX, defaultValue: 50, fmt: fmtDensity, step: 0.005 });
  const OBJECT_SCALE = { min: 0.1, max: 5, def: 1 };

  // The Object rows shared by the Object 3D leaf and the scene Inspector, so the
  // two surfaces cannot drift: Geometry (Shape when `o.onShape` is given, plus
  // the shape's own sliders), Border lines, Transform (position, rotation,
  // uniform + per-axis Scale) and Appearance (Visibility, Cast shadow, Emissive).
  // `o.obj` is the object bag (the leaf's layer.params, or an inline object):
  // { primitive, params, transform, visibility, shadow, emissive }.
  // o = { host, comps, obj, commit, liveSlider, rerender, sceneParams,
  //       onShape?(next), onVisibility? }
  const renderObjectRows = (o) => {
    const UI = Vectura.UI;
    const { host, comps, obj, commit, liveSlider, rerender } = o;
    const slider = (h, label, props) => { comps.push(UI.Slider(labeledRow(h, label), props)); };
    if (!obj.params || typeof obj.params !== 'object') obj.params = {};
    if (!obj.transform || typeof obj.transform !== 'object') obj.transform = { x: 0, y: 0, z: 0, yaw: 0, pitch: 0, roll: 0, scale: 1 };
    const t = obj.transform;
    const prim = GEOMETRY_ORDER.indexOf(obj.primitive) !== -1 ? obj.primitive : 'box';
    const primDefaults = (PRIMITIVES[prim] && PRIMITIVES[prim].defaults()) || {};

    // ── Geometry ─────────────────────────────────────────────────────────
    // The object's SHAPE, plus that shape's own controls. Picking Polyhedron
    // reveals the Family select (16 parametric solid families, plus Imported
    // mesh when a payload is present) with the structure params and deformers
    // that only a polyhedron has. Geometry sits above Transform because it
    // decides which of those rows exist at all.
    subhead(host, 'Geometry');
    if (typeof o.onShape === 'function') {
      comps.push(UI.Select(labeledRow(host, 'Shape'), {
        options: GEOMETRY_OPTIONS,
        value: prim,
        ariaLabel: 'Object geometry',
        onChange: (v) => { if (v !== prim) o.onShape(v); },
      }));
    }
    geomControls(prim).forEach((d) => {
      if (typeof d.showIf === 'function' && !d.showIf(obj.params)) return;
      if (d.kind === 'select' && d.key === 'solidType') {
        // An imported OBJ/STL arrives as a `solid` whose solidType is
        // 'importedMesh', which is not one of the parametric families. Surface
        // it as a first-class option whenever the payload is present so the
        // readout is truthful and the family switch stays reversible.
        const meshPayload = obj.params.importedMesh;
        const hasImportedMesh = !!(meshPayload && Array.isArray(meshPayload.vertices)
          && meshPayload.vertices.length && Array.isArray(meshPayload.faces) && meshPayload.faces.length);
        const isImportedMesh = obj.params.solidType === 'importedMesh';
        comps.push(UI.Select(labeledRow(host, d.label), {
          options: (hasImportedMesh || isImportedMesh)
            ? [IMPORTED_MESH_OPTION].concat(SOLID_TYPE_OPTIONS)
            : SOLID_TYPE_OPTIONS,
          value: isImportedMesh
            ? 'importedMesh'
            : (SOLID_TYPE_VALUES.has(obj.params.solidType) ? obj.params.solidType : 'buckyball'),
          ariaLabel: d.ariaLabel || d.label,
          // The family decides which structure params apply, so re-render.
          onChange: (v) => { commit(() => { obj.params.solidType = v; }); rerender(); },
        }));
        return;
      }
      const fallback = Number.isFinite(d.fallback) ? d.fallback : (d.key === 'radius' ? 25 : 20);
      const stored = Number.isFinite(obj.params[d.key]) ? obj.params[d.key] : fallback;
      const dflt = Number.isFinite(primDefaults[d.key]) ? primDefaults[d.key] : fallback;
      // A dimension row reads/writes in the units its LABEL promises; every
      // other control (Mesh detail, Sides, the deformers) is unconverted.
      const dp = d.dim ? dimProps(prim, d, obj.params, stored, dflt)
        : { label: d.label, value: stored, min: d.min, max: d.max, step: d.step, defaultValue: dflt, toStored: (v) => v };
      const kit = liveSlider((v) => {
        const sv = dp.toStored(v);
        obj.params[d.key] = d.round ? Math.round(sv) : sv;
        if (Array.isArray(d.extraKeys)) d.extraKeys.forEach((k) => { obj.params[k] = obj.params[d.key]; });
      });
      const refresh = d.dim && dimsAreCoupled(prim);
      slider(host, dp.label, {
        value: dp.value,
        min: dp.min, max: dp.max, step: dp.step,
        defaultValue: dp.defaultValue,
        // A dimension's aria name follows its HONEST label, so a screen reader
        // and the visible row agree.
        ariaLabel: d.dim ? `${prim} ${dp.label.toLowerCase()}` : (d.ariaLabel || `${prim} ${dp.label.toLowerCase()}`),
        onChange: kit.onChange,
        onCommit: (v) => { kit.onCommit(v); if (refresh) rerender(); },
      });
    });

    // BORDER lines — Curves / Smoothing / Simplify for the silhouette, creases
    // and face outlines; inherits the scene group's values until this object
    // sets its own. The object's internal FILL lines are on the Style tab.
    if (curvesApplyTo(prim)) {
      subhead(host, 'Border lines');
      curveControls(host, comps, obj, { commit, liveSlider, rerender }, o.sceneParams || null);
    }

    // The Transform heading TERMINATES the Border lines group above: a scoped
    // heading that runs on into unrelated rows claims ownership of controls it
    // does not govern.
    subhead(host, 'Transform');
    ['x', 'y', 'z'].forEach((ax) => {
      slider(host, `${ax.toUpperCase()} (mm)`, {
        value: Number.isFinite(t[ax]) ? t[ax] : 0, min: -200, max: 200, step: 0.5, defaultValue: 0,
        ariaLabel: `Position ${ax.toUpperCase()} (mm)`,
        ...liveSlider((v) => { obj.transform[ax] = v; }),
      });
    });
    [['yaw', 'Yaw'], ['pitch', 'Pitch'], ['roll', 'Roll']].forEach(([ax, lbl]) => {
      slider(host, lbl, {
        value: Number.isFinite(t[ax]) ? t[ax] : 0, min: -180, max: 180, step: 1, defaultValue: 0,
        ariaLabel: `${lbl} (degrees)`,
        ...liveSlider((v) => { obj.transform[ax] = v; }),
      });
    });
    // Uniform scale — writes the base `scale` and multiplies any per-axis factors by the same ratio, so a non-uniform
    // shape (a canvas-gizmo or Scale X/Y/Z stretch) survives; a uniform object stays uniform. Log slider (see above).
    const scaleKit = withRefresh(liveSlider((v) => { applyUniformScale(obj.transform, Math.round(v * 1000) / 1000); }), rerender);
    comps.push(UI.Slider(labeledRow(host, 'Scale'), logFactorProps({
      min: OBJECT_SCALE.min, max: OBJECT_SCALE.max, defaultValue: OBJECT_SCALE.def,
      value: t.scale, ariaLabel: 'Uniform scale',
      onChange: scaleKit.onChange, onCommit: scaleKit.onCommit,
    })));
    // Per-axis (non-uniform) scale. Each row shows the effective factor for its
    // local axis (falls back to the uniform `scale`). Editing one axis seeds the
    // others from the uniform base so the object becomes non-uniform without
    // silently resetting the untouched axes.
    ['x', 'y', 'z'].forEach((axis) => {
      const key = `s${axis}`;
      const base = Number.isFinite(t.scale) ? t.scale : 1;
      // After a commit the sibling Scale rows must show the new effective factors.
      const axisKit = withRefresh(liveSlider((v) => {
        const b = Number.isFinite(obj.transform.scale) ? obj.transform.scale : 1;
        if (!Number.isFinite(obj.transform.sx)) obj.transform.sx = b;
        if (!Number.isFinite(obj.transform.sy)) obj.transform.sy = b;
        if (!Number.isFinite(obj.transform.sz)) obj.transform.sz = b;
        obj.transform[key] = Math.round(v * 1000) / 1000;
      }), rerender);
      comps.push(UI.Slider(labeledRow(host, `Scale ${axis.toUpperCase()}`), logFactorProps({
        min: OBJECT_SCALE.min, max: OBJECT_SCALE.max, defaultValue: OBJECT_SCALE.def,
        value: Number.isFinite(t[key]) ? t[key] : base, ariaLabel: `Scale ${axis.toUpperCase()}`,
        onChange: axisKit.onChange, onCommit: axisKit.onCommit,
      })));
    });

    // ── Appearance ───────────────────────────────────────────────────────
    subhead(host, 'Appearance');
    comps.push(UI.SegCtrl(labeledRow(host, 'Visibility'), {
      options: [{ value: 'solid', label: 'Solid' }, { value: 'xray', label: 'X-ray' }],
      value: obj.visibility === 'xray' ? 'xray' : 'solid',
      ariaLabel: 'Object visibility',
      onChange: (v) => { commit(() => { obj.visibility = v; }); if (o.onVisibility) o.onVisibility(); },
    }));
    // Cast + Receive shadow, shared with the context bar (see
    // mountCastReceiveRows). Stored cast null / true read On; receive null is Auto.
    mountCastReceiveRows(host, comps, obj, commit, !!(o.sceneParams && o.sceneParams.shadow && o.sceneParams.shadow.shadowReceiveOnObjects === true));

    subhead(host, 'Light');
    // ── Emissive — an emissive object glows (radial burst / concentric halo
    // rings, with a blank/bright core) AND acts as a co-located point light on
    // every OTHER object. Default OFF => no ink, no contribution.
    const ensureEmissive = () => {
      if (!obj.emissive || typeof obj.emissive !== 'object') {
        obj.emissive = { enabled: false, intensity: 1, penId: null, halo: 'burst', haloCount: 16, haloRings: 3, coreBlank: true };
      }
      return obj.emissive;
    };
    const em = ensureEmissive();
    comps.push(UI.SegCtrl(labeledRow(host, 'Emissive'), {
      options: [{ value: 'off', label: 'Off' }, { value: 'on', label: 'On' }],
      value: em.enabled ? 'on' : 'off',
      ariaLabel: 'Emissive (object emits light)',
      onChange: (v) => { commit(() => { ensureEmissive().enabled = v === 'on'; }); rerender(); },
    }));
    if (em.enabled) {
      const emSub = document.createElement('div');
      emSub.className = 'vs3-emissive-controls';
      host.appendChild(emSub);
      slider(emSub, 'Glow strength', {
        value: Number.isFinite(em.intensity) ? em.intensity : 1,
        min: 0, max: 4, step: 0.05, defaultValue: 1,
        ariaLabel: 'Emissive intensity',
        ...liveSlider((v) => { ensureEmissive().intensity = Math.round(v * 100) / 100; }),
      });
      comps.push(UI.SegCtrl(labeledRow(emSub, 'Halo'), {
        options: [{ value: 'burst', label: 'Burst' }, { value: 'ring', label: 'Rings' }, { value: 'none', label: 'None' }],
        value: ['burst', 'ring', 'none'].includes(em.halo) ? em.halo : 'burst',
        ariaLabel: 'Emissive halo style',
        onChange: (v) => { commit(() => { ensureEmissive().halo = v; }); rerender(); },
      }));
      if (em.halo === 'burst') {
        slider(emSub, 'Rays', {
          value: Number.isFinite(em.haloCount) ? em.haloCount : 16,
          min: 4, max: 48, step: 1, defaultValue: 16,
          ariaLabel: 'Emissive burst ray count',
          ...liveSlider((v) => { ensureEmissive().haloCount = Math.round(v); }),
        });
      } else if (em.halo === 'ring') {
        slider(emSub, 'Rings', {
          value: Number.isFinite(em.haloRings) ? em.haloRings : 3,
          min: 1, max: 6, step: 1, defaultValue: 3,
          ariaLabel: 'Emissive halo ring count',
          ...liveSlider((v) => { ensureEmissive().haloRings = Math.round(v); }),
        });
      }
      comps.push(UI.SegCtrl(labeledRow(emSub, 'Blank core'), {
        options: [{ value: 'on', label: 'On' }, { value: 'off', label: 'Off' }],
        value: em.coreBlank === false ? 'off' : 'on',
        ariaLabel: 'Leave the emissive core blank (bright)',
        onChange: (v) => { commit(() => { ensureEmissive().coreBlank = v === 'on'; }); },
      }));
      const emPens = (Vectura.SETTINGS && Array.isArray(Vectura.SETTINGS.pens)) ? Vectura.SETTINGS.pens : [];
      comps.push(UI.Select(labeledRow(emSub, 'Glow pen'), {
        options: [{ value: '', label: penInheritLabel() }].concat(emPens.map((pn) => ({ value: pn.id, label: pn.name || pn.id }))),
        value: em.penId || '',
        ariaLabel: 'Emissive glow pen (Inherit = object pen)',
        onChange: (v) => { commit(() => { ensureEmissive().penId = v || null; }); },
      }));
    }
  };

  // The object-style rows shared by the Object 3D leaf and the Boolean Group
  // panel: Pen, Type, Fill Style, Density, Angle, Min rulings, slice controls,
  // the shared mapper rows, Fill lines, Stroke, Highlight and (leaf only) X-ray.
  // `c` = { host, comps, params (the layer's params bag), style, commit,
  // liveSlider, rerender, shape: { primitive, params }, pens, onPenChange,
  // penAria, typeAria, withXray }. `shape` is the geometry that gates which
  // rows apply (the leaf's own primitive, or a boolean group's primary operand).
  const renderObjectStyleRows = (c) => {
    const UI = Vectura.UI;
    const { host, comps, params, style, commit, liveSlider, rerender, shape, pens } = c;
    const slider = (h, label, props) => { comps.push(UI.Slider(labeledRow(h, label), props)); };
    comps.push(UI.Select(labeledRow(host, 'Pen'), {
      options: [{ value: '', label: penInheritLabel() }].concat(pens.map((p) => ({ value: p.id, label: p.name || p.id }))),
      value: style.penId || '',
      ariaLabel: c.penAria || 'Style pen',
      onChange: c.onPenChange,
    }));
      const typeSelect = UI.Select(labeledRow(host, 'Type'), {
        options: typeOptionsFor(style.params),
        value: style.mapper || 'wireframe',
        ariaLabel: c.typeAria || 'Fill type',
        onChange: (v) => { commit(() => { style.mapper = v; if (!style.params || typeof style.params !== 'object') style.params = {}; if (c.markUserSet) style.params.userSet = true; }); rerender(); },
      });
      comps.push(typeSelect);
      attachSelectArrowStep(selectElOf(typeSelect));
      // U9 — Fill Style, directly beneath Type. A LEAF publishes
      // byObject[layerId], so this bag IS its resolved style: writing here is
      // the object-scope write, which is the only scope that reaches an object
      // declaring its own style under the whole-style-wins cascade.
      if (FILL_MAPPERS.has(style.mapper)) {
        if (!style.params || typeof style.params !== 'object') style.params = {};
        fillStyleControls(host, comps, {
          row: (lbl) => labeledRow(host, lbl),
          value: style.params.toneLaw,
          write: (v) => { commit(() => { style.params.toneLaw = v; }); rerender(); },
          writeStyleParams: (patch) => { commit(() => { Object.assign(style.params, patch); }); rerender(); },
          paramsBag: style.params,
          rerender: rerender,
          layerParams: params,
          commit,
          primitiveMode: shape.primitive,
          solidType: shape.params && shape.params.solidType,
          totalFaces: importedMeshTotalFaces(shape.params),
          mapper: style.mapper,
        });
      }
      if (FILL_MAPPERS.has(style.mapper)) {
        if (!style.params || typeof style.params !== 'object') style.params = {};
        const densityKit = liveSlider((v) => { style.params.fillDensity = Math.round(v); });
        slider(host, 'Density', densityProps({
          value: Number.isFinite(style.params.fillDensity) ? style.params.fillDensity : 50,
          ariaLabel: 'Fill density',
          onChange: densityKit.onChange, onCommit: densityKit.onCommit,
        }));
        // fs-c3-panel Job 1 — circular dial, matching D_ANGLE. One shared row
        // (angleDialRow): the number is the stored fillAngle (default 45), the
        // hand carries the +90 draw offset.
        const angleHost = labeledRow(host, D_ANGLE.label);
        const storedAngle = Number.isFinite(style.params.fillAngle) ? style.params.fillAngle : D_ANGLE.default;
        const leafAngleVerdict = gateVerdict('fillAngle', styleGateCtx(shape.primitive, style.mapper, style.params));
        const angleKit = liveSlider((v) => { if (typeof leafAngleVerdict === 'string') return; style.params.fillAngle = Math.round(v); });
        angleDialRow(angleHost, comps, {
          param: 'fillAngle', value: storedAngle, min: D_ANGLE.min, max: D_ANGLE.max, step: D_ANGLE.step,
          defaultValue: D_ANGLE.default, handOffset: D_ANGLE.handOffset, ariaLabel: 'Fill angle',
          onChange: angleKit.onChange, onCommit: angleKit.onCommit,
        });
        if (typeof leafAngleVerdict === 'string') markRowDisabled(angleHost.parentNode, leafAngleVerdict);
        // W-38 — "minimum facet rulings" (docs/3d-audit/lane-reports/W-38-plan.md).
        // hatch/crosshatch only, matching D_FACETFLOOR's MAPPER_CONTROLS entry.
        const minRulingsVerdict = gateVerdict('facetMinRulings', styleGateCtx(shape.primitive, style.mapper, style.params, c.gateExtra));
        if ((style.mapper === 'hatch' || style.mapper === 'crosshatch') && minRulingsVerdict !== false) {
          slider(host, 'Min rulings', {
            value: Number.isFinite(style.params.facetMinRulings) ? style.params.facetMinRulings : 3,
            min: 1, max: 8, step: 1, defaultValue: 3,
            ariaLabel: 'Minimum facet rulings',
            ...liveSlider((v) => { if (typeof minRulingsVerdict === 'string') return; style.params.facetMinRulings = Math.round(v); }),
          });
          if (typeof minRulingsVerdict === 'string') markRowDisabled(host.lastElementChild, minRulingsVerdict);
        }
      }
      // CtS I5 — depth-slice ('contourSlice') controls on a converted/native
      // topoform-contours object: slice count, visibility, and plane orientation.
      if (style.mapper === 'contourSlice') {
        if (!style.params || typeof style.params !== 'object') style.params = {};
        slider(host, 'Slices', {
          value: Number.isFinite(style.params.sliceCount) ? style.params.sliceCount : 26,
          min: 2, max: 120, step: 1, defaultValue: 26, ariaLabel: 'Slice plane count',
          ...liveSlider((v) => { style.params.sliceCount = Math.round(v); }),
        });
        comps.push(UI.SegCtrl(labeledRow(host, 'Show'), {
          options: SLICE_VIS_OPTS,
          value: style.params.sliceVisibility === 'fullContour' ? 'fullContour' : 'visibleOnly',
          ariaLabel: 'Slice visibility',
          onChange: (v) => { commit(() => { style.params.sliceVisibility = v; }); },
        }));
        slider(host, 'Rotate', {
          value: Number.isFinite(style.params.sliceRotate) ? style.params.sliceRotate : 0,
          min: -360, max: 360, step: 1, defaultValue: 0, ariaLabel: 'Slice plane rotate',
          ...liveSlider((v) => { style.params.sliceRotate = Math.round(v); }),
        });
        slider(host, 'Tilt', {
          value: Number.isFinite(style.params.sliceTilt) ? style.params.sliceTilt : 0,
          min: -180, max: 180, step: 1, defaultValue: 0, ariaLabel: 'Slice plane tilt',
          ...liveSlider((v) => { style.params.sliceTilt = Math.round(v); }),
        });
        // W-35 — end overlap (pen widths, -2..8, default 0 no-op).
        slider(host, 'End overlap', {
          value: Number.isFinite(style.params.sliceEndOverlap) ? style.params.sliceEndOverlap : 0,
          min: -2, max: 8, step: 0.25, defaultValue: 0, ariaLabel: 'Slice end overlap',
          ...liveSlider((v) => { style.params.sliceEndOverlap = v; }),
        });
      }

      // ── U3 — Object 3D parity with the scene Style editor (r3 headline 1).
      // In a scene TREE this leaf is the ONLY surface that reaches the object
      // (its own style wins the whole-style cascade), so every row the scene
      // editor offers is mounted here through the SAME shared renderers, minus
      // the rows this panel already builds by hand above (LEAF_NATIVE_KEYS).
      const leafShared = {
        host,
        comps,
        row: (lbl) => labeledRow(host, lbl),
        sp: style.params,
        ctx: styleGateCtx(shape.primitive, style.mapper, style.params, { ...(c.gateExtra || {}), ...(c.levelS !== undefined ? { levelS: c.levelS } : {}) }),
        pens,
        header: true,
        write: (key, value) => { commit(() => { style.params[key] = value; }); rerender(); },
        // U5 — several keys at once; an `undefined` value removes the (retired) key.
        writeMany: (patch) => {
          commit(() => { Object.keys(patch).forEach((k) => { if (patch[k] === undefined) delete style.params[k]; else style.params[k] = patch[k]; }); });
          rerender();
        },
        setMapper: (mapper, patch) => { commit(() => { style.mapper = mapper; Object.assign(style.params, patch || {}); }); rerender(); },
        remove: (key) => { commit(() => { delete style.params[key]; }); rerender(); },
      };
      renderMapperRows(leafShared, LEAF_NATIVE_KEYS);

      // ── Fill lines — this object's INTERNAL fill output. The Object tab's
      // Border lines group is the other half of the split; neither reaches the
      // other's ink. Writes straight to this leaf's own style.params (a leaf
      // publishes byObject[layerId], so its bag IS its resolved style).
      if (!style.params || typeof style.params !== 'object') style.params = {};
      fillLineControls(host, comps, {
        primitive: shape.primitive,
        mapper: style.mapper,
        params: style.params,
        gateExtra: c.gateExtra,
        write: (key, value) => { commit(() => { style.params[key] = value; }); },
      });

      // ── Line / Highlight / X-ray — shared with the scene Style editor.
      renderLineRows(leafShared);
      renderHighlightRows(leafShared);
      if (c.withXray && params.visibility === 'xray') renderXrayRows(leafShared);
  };
  // Uniform Scale slider semantics (B2). `sx/sy/sz` are ABSOLUTE per-axis
  // factors and `scale` is the uniform base they default to. Dragging the
  // uniform slider multiplies any per-axis factors by v/oldScale so a canvas-
  // gizmo or Scale X/Y/Z shape (e.g. 1:2:1) survives; a uniform object stays
  // uniform (no per-axis keys written).
  const applyUniformScale = (tr, v) => {
    const old = Number.isFinite(tr.scale) && tr.scale > 0 ? tr.scale : 1;
    const f = v / old;
    ['sx', 'sy', 'sz'].forEach((k) => { if (Number.isFinite(tr[k])) tr[k] = Math.max(0.01, tr[k] * f); });
    tr.scale = v;
  };

  // Per-axis (non-uniform) scale row props. Each row shows the effective factor
  // for its local axis (falls back to the uniform `scale`). Editing one axis
  // seeds the others from the uniform base so the object becomes non-uniform
  // without resetting the untouched axes.
  // After a commit the sibling Scale rows must show the new effective factors.
  const withRefresh = (kit, rerender) => ({
    onChange: kit.onChange,
    onCommit: (v) => { kit.onCommit(v); rerender(); },
  });

  const axisScaleRowProps = (tr, axis, liveSlider) => {
    const key = `s${axis}`; // sx / sy / sz
    const base = Number.isFinite(tr.scale) ? tr.scale : 1;
    return {
      value: Number.isFinite(tr[key]) ? tr[key] : base,
      min: 0.1, max: 5, step: 0.05,
      defaultValue: 1,
      ariaLabel: `Scale ${axis.toUpperCase()}`,
      ...liveSlider((v) => {
        const b = Number.isFinite(tr.scale) ? tr.scale : 1;
        ['sx', 'sy', 'sz'].forEach((k) => { if (!Number.isFinite(tr[k])) tr[k] = b; });
        tr[key] = v;
      }),
    };
  };

  const buildObjectPanel = (ui, layer, container) => {
    const UI = Vectura.UI;
    const params = layer.params || (layer.params = {});
    if (!params.transform || typeof params.transform !== 'object') {
      params.transform = { x: 0, y: 0, z: 0, yaw: 0, pitch: 0, roll: 0, scale: 1 };
    }
    if (!params.params || typeof params.params !== 'object') params.params = {};
    if (!params.style || typeof params.style !== 'object') params.style = { penId: null, mapper: 'wireframe', params: {} };
    const { commit, liveSlider } = mkCommitKit(ui, layer);
    const engine = ui.app && ui.app.engine;
    const parent = layer.parentId && engine && engine.getLayerById ? engine.getLayerById(layer.parentId) : null;
    const inBoolean = !!(parent && parent.type === 'booleanGroup3d');

    const comps = [];
    const destroyComps = () => { comps.forEach((c) => { try { c.destroy && c.destroy(); } catch (_) { /* */ } }); comps.length = 0; };

    const root = document.createElement('div');
    root.className = 'vs3-panel';
    container.appendChild(root);
    const pages = {};
    const makePage = (name) => { const el = document.createElement('div'); el.className = 'vs3-page'; el.dataset.page = name; pages[name] = el; return el; };
    const tabs = UI.Tabs(root, {
      tabs: [{ value: 'object', label: 'Object' }, { value: 'style', label: 'Style' }],
      active: 'object',
      ariaLabel: '3D Object panel tabs',
      onChange: (v) => {
        Object.keys(pages).forEach((k) => pages[k].classList.toggle('active', k === v));
        if (v === 'style') renderStyle(); else renderObject();
      },
    });
    root.appendChild(makePage('object'));
    root.appendChild(makePage('style'));
    pages.object.classList.add('active');

    const t = params.transform;

    const slider = (host, label, props) => { comps.push(UI.Slider(labeledRow(host, label), props)); };

    // Rebuild the context bar so its "Shape" pill agrees with a swap made here.
    const refreshContextBar = () => {
      try { if (UI.ContextBar && UI.ContextBar.restoreState) UI.ContextBar.restoreState(); } catch (_) { /* */ }
    };

    // Apply a geometry swap. The LOGIC lives in the engine
    // (engine.setObjectPrimitive → Scene3D.Params.buildPrimitiveParams) so every
    // swap surface shares one behaviour; the direct Params call is the fallback
    // for a panel mounted against a ui stub with no engine.
    const applyPrimitive = (next) => {
      if (engine && typeof engine.setObjectPrimitive === 'function') {
        return engine.setObjectPrimitive(layer.id, next, { recompute: false });
      }
      const P = P3();
      if (!P || !P.buildPrimitiveParams || P.PRIMITIVES.indexOf(next) === -1) return false;
      const bag = P.buildPrimitiveParams(next, params.primitive || 'box', params.params);
      if (!bag) return false;
      params.primitive = next;
      params.params = bag;
      return true;
    };

    // The primitive the object page was last drawn for — see the drift guard on
    // `root` below.
    let renderedPrim = null;
    let objectRenderCount = 0;
    // The style snapshot the Style page was last drawn for — same drift
    // guard, widened to cover everything the ctxbar Style flyout can write
    // (see syncLive below).
    let renderedStyleSig = null;
    let styleRenderCount = 0;

    let renderObject = () => {};
    renderObject = () => {
      destroyComps();
      pages.object.textContent = '';
      const host = pages.object;
      // Re-read the primitive on EVERY render. These two used to be captured
      // once outside renderObject, so a control that changed params.primitive
      // and re-rendered redrew the OLD geometry's sliders.
      const prim = GEOMETRY_ORDER.indexOf(params.primitive) !== -1 ? params.primitive : 'box';
      renderedPrim = prim;
      objectRenderCount += 1;
      pages.object.dataset.renderCount = String(objectRenderCount);

      // Name → layer.name (the tree label).
      const nameCtl = labeledRow(host, 'Name');
      const nameInput = document.createElement('input');
      nameInput.type = 'text';
      nameInput.className = 'vs3-name-input';
      nameInput.value = layer.name || '';
      nameInput.setAttribute('aria-label', 'Object name');
      nameInput.addEventListener('change', () => {
        const next = nameInput.value.trim();
        if (next && next !== layer.name) { commit(() => { layer.name = next; }); try { ui.renderLayers && ui.renderLayers(); } catch (_) { /* */ } }
        else nameInput.value = layer.name || '';
      });
      nameCtl.appendChild(nameInput);

      // Role — only meaningful inside a boolean group (solid / hole).
      if (inBoolean && parent.params && parent.params.op && parent.params.op !== 'subtract') {
        const roleRow = labeledRow(host, 'Role');
        const note = document.createElement('span');
        note.className = 'vs3-empty';
        note.textContent = 'Roles apply to Subtract';
        roleRow.appendChild(note);
        if (roleRow.parentNode) markRowDisabled(roleRow.parentNode, 'Roles apply to Subtract');
      } else if (inBoolean) {
        comps.push(UI.SegCtrl(labeledRow(host, 'Role'), {
          options: [{ value: 'solid', label: 'Solid' }, { value: 'hole', label: 'Hole' }],
          value: params.role === 'hole' ? 'hole' : 'solid',
          ariaLabel: 'CSG role (solid or hole)',
          onChange: (v) => { commit(() => { params.role = v; }); },
        }));
      }

      // Geometry, Border lines, Transform and Appearance (Visibility, Cast
      // shadow, Emissive) are the SAME rows the scene Inspector renders — one
      // shared builder.
      const sceneGroup = sceneGroupOf(ui, layer);
      renderObjectRows({
        host, comps, obj: params, commit, liveSlider, rerender: renderObject,
        sceneParams: sceneGroup && sceneGroup.params,
        onShape: (v) => {
          let changed = false;
          commit(() => { changed = applyPrimitive(v); });
          if (changed) { renderObject(); refreshContextBar(); }
        },
      });
    };

    let renderStyle = () => {};
    // fs-m2 Job 1 — renderStyle rebuilds the whole Style page on every commit
    // (Type / Fill Style / any select-kind row), which would otherwise drop
    // focus off the <select> the user just drove. The real body is
    // renderStyleImpl; `renderStyle` itself (called everywhere below,
    // including recursively) is the focus-preserving wrapper.
    const renderStyleImpl = () => {
      destroyComps();
      pages.style.textContent = '';
      const host = pages.style;
      const style = params.style;
      renderedStyleSig = JSON.stringify(style);
      styleRenderCount += 1;
      pages.style.dataset.renderCount = String(styleRenderCount);
      const pens = (Vectura.SETTINGS && Array.isArray(Vectura.SETTINGS.pens)) ? Vectura.SETTINGS.pens : [];
      renderObjectStyleRows({
        host, comps, params, style, commit, liveSlider, rerender: renderStyle, pens,
        shape: { primitive: params.primitive, params: params.params },
        withXray: true,
        // FX-J5 / W3-D — the scene/object flags that keep a fill in pose, so the Lock marks row never says On where the engine draws per angle.
        gateExtra: { visibility: params.visibility, ...sceneExclusionsOf(sceneGroupOf(ui, layer), params) },
        levelS: levelSOf(sceneGroupOf(ui, layer)),
        // U3 — keep the Layers-panel pen pill in step with the pen that
        // actually routes this object's ink (style.penId). "Layer pen" falls
        // back to the owning scene group's pen, which is what the engine draws
        // an unpenned style with.
        onPenChange: (v) => {
          commit(() => {
            style.penId = v || null;
            const grp = sceneGroupOf(ui, layer);
            const penId = v || (grp && grp.penId) || null;
            const pen = penId ? pens.find((pn) => pn.id === penId) : null;
            if (pen) { layer.penId = pen.id; layer.color = pen.color; layer.strokeWidth = pen.width; }
          });
          try { ui.renderLayers && ui.renderLayers(); } catch (_) { /* non-DOM */ }
        },
      });

      // ── Border (fs-c3-panel Job 3a) — per-object silhouette outline. Mirrors
      // the scene/object/face style editor's Border group (same obj.border.*
      // bag: for a scene-tree LEAF, `getObject()` resolves to this very
      // `layer.params`, so `params.border` here IS `o.border` there — see the
      // U9 catch above buildObjectPanel: this surface does NOT read
      // MAPPER_CONTROLS, so a focused leaf previously had no route to it at
      // all. Offset ships beside Weight — mm, negative = inward, positive =
      // outward; the geometry consumer for obj.border.offset lands in a later
      // wave (contract fixed: [-2, 2], step 0.05, default 0).
      if (!params.border || typeof params.border !== 'object') params.border = {};
      {
        const border = params.border;
        const writeBorder = (key, value) => {
          commit(() => {
            if (!params.border || typeof params.border !== 'object') params.border = {};
            params.border[key] = value;
          });
        };
        subhead(host, 'Border');
        comps.push(UI.SegCtrl(labeledRow(host, 'Border'), {
          options: [{ value: 'off', label: 'Off' }, { value: 'on', label: 'On' }],
          value: border.enabled ? 'on' : 'off',
          ariaLabel: 'Silhouette border',
          onChange: (v) => { writeBorder('enabled', v === 'on'); renderStyle(); },
        }));
        if (border.enabled) {
          slider(host, 'Weight', {
            value: Number.isFinite(border.strength) ? border.strength : 1,
            min: 0.25, max: 4, step: 0.05, defaultValue: 1,
            ariaLabel: 'Border strength',
            ...liveSlider((v) => { params.border.strength = v; }),
          });
          slider(host, 'Offset', {
            value: Number.isFinite(border.offset) ? border.offset : 0,
            min: -2, max: 2, step: 0.05, defaultValue: 0,
            ariaLabel: 'Border offset (mm)',
            ...liveSlider((v) => { params.border.offset = v; }),
          });
          comps.push(UI.Select(labeledRow(host, 'Pen'), {
            options: [{ value: '', label: 'Edge pen' }].concat(
              pens.map((pn) => ({ value: pn.id, label: pn.name || pn.id })),
            ),
            value: border.penId || '',
            ariaLabel: 'Border pen',
            onChange: (v) => writeBorder('penId', v || null),
          }));
        }
      }

      // ── Edge Styles override (Polish P-B) — this object's OWN edge classes.
      // Each row defaults to "Inherit (scene)"; switching a class to Override
      // writes params.edgeStyles[cls] (a per-object map, same shape as the scene
      // table) so the compositor resolves objectOverride[cls] ?? scene[cls]. An
      // object with no overrides keeps NO edgeStyles key ⇒ byte-identical render.
      renderObjectEdgeStyles(host);
    };
    renderStyle = () => withSelectFocusKept(pages.style, renderStyleImpl);

    // Per-object EdgeStyle override editor. Kept as its own function so renderStyle
    // stays legible; mounts onto the Style tab host beneath the mapper controls.
    const OBJ_EDGE_CLASSES = [
      { key: 'silhouette', label: 'Silhouette' },
      { key: 'crease', label: 'Crease' },
      { key: 'boundary', label: 'Boundary' },
      { key: 'interior', label: 'Interior' },
      { key: 'hidden', label: 'Hidden' },
    ];
    const OBJ_DASH_OPTS = [
      { value: 'none', label: 'Solid' },
      { value: 'dashed', label: 'Dashed' },
      { value: 'dotted', label: 'Dotted' },
    ];
    const OBJ_DASH_PATTERNS = { dashed: [3, 2], dotted: [0.6, 1.6] };
    const objDashName = (arr) => {
      if (!Array.isArray(arr) || !arr.length) return 'none';
      return (arr.length === 2 && arr[0] <= 1) ? 'dotted' : 'dashed';
    };
    const renderObjectEdgeStyles = (host) => {
      const pens = (Vectura.SETTINGS && Array.isArray(Vectura.SETTINGS.pens)) ? Vectura.SETTINGS.pens : [];
      // A present class = an override; ABSENT = inherit the scene default.
      const table = () => (params.edgeStyles && typeof params.edgeStyles === 'object') ? params.edgeStyles : null;
      const has = (cls) => { const t = table(); return !!(t && t[cls] && typeof t[cls] === 'object'); };
      const readEdge = (cls) => {
        const t = table();
        const es = (t && t[cls] && typeof t[cls] === 'object') ? t[cls] : {};
        return {
          pen: typeof es.pen === 'string' ? es.pen : null,
          weightMm: es.weightMm == null ? null : es.weightMm,
          dash: Array.isArray(es.dash) ? es.dash : null,
          hiddenTreatment: es.hiddenTreatment === 'dash' ? 'dash' : 'drop',
        };
      };
      const setOverride = (cls, on) => {
        commit(() => {
          if (on) {
            if (!params.edgeStyles || typeof params.edgeStyles !== 'object') params.edgeStyles = {};
            const seed = { pen: null, weightMm: null, dash: null };
            if (cls === 'hidden') seed.hiddenTreatment = 'drop';
            params.edgeStyles[cls] = seed;
          } else if (params.edgeStyles && typeof params.edgeStyles === 'object') {
            delete params.edgeStyles[cls];
            if (!Object.keys(params.edgeStyles).length) delete params.edgeStyles;
          }
        });
        renderStyle();
      };
      const writeEdge = (cls, patch) => {
        commit(() => {
          if (!params.edgeStyles || typeof params.edgeStyles !== 'object') params.edgeStyles = {};
          const cur = (params.edgeStyles[cls] && typeof params.edgeStyles[cls] === 'object') ? params.edgeStyles[cls] : {};
          params.edgeStyles[cls] = { ...cur, ...patch };
        });
        renderStyle();
      };

      const esHdr = document.createElement('div');
      esHdr.className = 'vs3-hl-hdr';
      esHdr.textContent = 'Edge Styles';
      host.appendChild(esHdr);

      OBJ_EDGE_CLASSES.forEach(({ key, label }) => {
        const overridden = has(key);
        comps.push(UI.SegCtrl(labeledRow(host, label), {
          options: [{ value: 'inherit', label: 'Inherit (scene)' }, { value: 'override', label: 'Override' }],
          value: overridden ? 'override' : 'inherit',
          ariaLabel: `${label} edge style source`,
          onChange: (v) => setOverride(key, v === 'override'),
        }));
        if (!overridden) return;
        const cur = readEdge(key);
        comps.push(UI.Select(labeledRow(host, 'Pen'), {
          options: [{ value: '', label: penInheritLabel() }].concat(pens.map((pn) => ({ value: pn.id, label: pn.name || pn.id }))),
          value: cur.pen || '',
          ariaLabel: `${label} edge pen`,
          onChange: (val) => writeEdge(key, { pen: val || null }),
        }));
        slider(host, 'Weight', {
          value: cur.weightMm == null ? 0 : cur.weightMm,
          ...EDGE_WEIGHT_SLIDER,
          ariaLabel: `${label} edge weight (0 = inherit)`,
          ...liveSlider((val) => {
            if (!params.edgeStyles || typeof params.edgeStyles !== 'object') params.edgeStyles = {};
            const c = (params.edgeStyles[key] && typeof params.edgeStyles[key] === 'object') ? params.edgeStyles[key] : {};
            params.edgeStyles[key] = { ...c, weightMm: val > 0 ? val : null };
          }),
        });
        if (key === 'hidden') {
          comps.push(UI.Select(labeledRow(host, 'Occluded'), {
            options: HIDDEN_EDGE_OPTS,
            value: hiddenEdgeState(cur),
            ariaLabel: 'Hidden edge treatment and line type',
            onChange: (val) => writeEdge('hidden', hiddenEdgePatch(val)),
          }));
        } else {
          comps.push(UI.Select(labeledRow(host, 'Dash'), {
            options: OBJ_DASH_OPTS,
            value: objDashName(cur.dash),
            ariaLabel: `${label} edge dash`,
            onChange: (val) => writeEdge(key, { dash: OBJ_DASH_PATTERNS[val] ? OBJ_DASH_PATTERNS[val].slice() : null }),
          }));
        }
      });
    };

    // Render the initial (Object) tab; tab switches render the entered tab.
    renderObject();

    // Panel ↔ context-bar sync. A swap made HERE rebuilds the bar (see
    // refreshContextBar). The other direction has no signal to listen for — the
    // ctxbar "Shape" pill writes through renderer.setSceneObjectPrimitive, and
    // the ctxbar Style flyout writes through renderer.setSceneObjectStyle;
    // both emit no event and rebuild only themselves, so the panel used to
    // keep showing STALE values (geometry sliders, or mapper/pen/toneLaw/
    // density/angle on the Style page) until the layer was reselected.
    // Re-check on the next interaction the panel can actually observe: the
    // pointer entering it, or focus arriving in it. Cheap (a couple of
    // comparisons, no timers) and gated on an actual value change, so it never
    // fires a gratuitous rebuild.
    //
    // A rebuild must not clobber a control that is mid-edit. `focusin` firing
    // is normally "focus just arrived", which is safe to rebuild through, but
    // `pointerenter` can re-fire on `root` mid-gesture (the pointer dipping
    // outside the panel's bounds during a drag and re-entering) while a
    // control still holds focus from BEFORE this event — so skip the rebuild
    // whenever the page in question currently holds focus at all. The drift
    // resolves on the next check after focus leaves.
    const isEditingWithin = (pageEl) => {
      const ae = document.activeElement;
      return !!(ae && pageEl && ae !== document.body && pageEl.contains(ae));
    };
    const styleSignature = () => JSON.stringify(params.style);
    const syncLive = () => {
      const now = GEOMETRY_ORDER.indexOf(params.primitive) !== -1 ? params.primitive : 'box';
      if (now !== renderedPrim && pages.object.classList.contains('active') && !isEditingWithin(pages.object)) {
        renderObject();
      }
      const styleNow = styleSignature();
      if (styleNow !== renderedStyleSig && pages.style.classList.contains('active') && !isEditingWithin(pages.style)) {
        renderStyle();
      }
    };
    root.addEventListener('pointerenter', syncLive);
    root.addEventListener('focusin', syncLive);

    mirrorChildToCanvas(ui, layer, layer.id);

    let destroyed = false;
    const teardown = () => {
      if (destroyed) return; destroyed = true;
      destroyComps();
      try { tabs.destroy(); } catch (_) { /* */ }
      if (root.parentNode) root.parentNode.removeChild(root);
      if (CURRENT === self) CURRENT = null;
    };
    teardownIfDetached = () => { if (!destroyed && root && !root.isConnected) { teardown(); return true; } return destroyed; };
    const self = { layerId: layer.id, destroy: teardown };
    CURRENT = self;
  };

  // Compact panel for one booleanGroup3d GROUP — op selector + fused Style +
  // child-role summary, re-keyed to layer.params.
  const buildBooleanPanel = (ui, layer, container) => {
    const UI = Vectura.UI;
    const params = layer.params || (layer.params = {});
    if (!params.style || typeof params.style !== 'object') params.style = { penId: null, mapper: 'wireframe', params: {} };
    const { commit, liveSlider } = mkCommitKit(ui, layer);
    const engine = ui.app && ui.app.engine;
    const comps = [];
    const destroyComps = () => { comps.forEach((c) => { try { c.destroy && c.destroy(); } catch (_) { /* */ } }); comps.length = 0; };
    const slider = (host, label, props) => { comps.push(UI.Slider(labeledRow(host, label), props)); };

    const root = document.createElement('div');
    root.className = 'vs3-panel';
    container.appendChild(root);
    const pages = {};
    const makePage = (name) => { const el = document.createElement('div'); el.className = 'vs3-page'; el.dataset.page = name; pages[name] = el; return el; };
    const tabs = UI.Tabs(root, {
      tabs: [{ value: 'boolean', label: 'Boolean' }, { value: 'style', label: 'Style' }],
      active: 'boolean',
      ariaLabel: '3D Boolean group panel tabs',
      onChange: (v) => { Object.keys(pages).forEach((k) => pages[k].classList.toggle('active', k === v)); },
    });
    root.appendChild(makePage('boolean'));
    root.appendChild(makePage('style'));
    pages.boolean.classList.add('active');

    // Boolean tab: op + child roles.
    const bHost = pages.boolean;
    // Plain-word tooltips: the three buttons are the whole point of this tab.
    const OP_TITLES = {
      union: 'Union: fuse the shapes into one',
      subtract: 'Subtract: cut the later shapes out of the first',
      intersect: 'Intersect: keep only where the shapes overlap',
    };
    const opSeg = UI.SegCtrl(labeledRow(bHost, 'Operation'), {
      options: [{ value: 'union', label: 'Union' }, { value: 'subtract', label: 'Subtract' }, { value: 'intersect', label: 'Intersect' }],
      value: ['union', 'subtract', 'intersect'].includes(params.op) ? params.op : 'subtract',
      ariaLabel: 'Boolean operation',
      onChange: (v) => {
        commit(() => { if (!(engine && engine.setBooleanGroupOp && engine.setBooleanGroupOp(layer.id, v))) params.op = v; });
        renderBoolStatus(); renderBoolFormula();
        try { ui.renderLayers && ui.renderLayers(); } catch (_) { /* */ }
      },
    });
    comps.push(opSeg);
    opSeg.el.querySelectorAll('.seg-opt').forEach((btn) => { btn.title = OP_TITLES[btn.dataset.value] || ''; });
    // Which shape is cut from which, with a one-click Swap (Subtract only: Union
    // and Intersect ignore roles, so they read out without it).
    const formulaRow = document.createElement('div');
    formulaRow.className = 'vs3-bool-formulaRow';
    const formula = document.createElement('span');
    formula.className = 'vs3-bool-formula';
    formula.setAttribute('role', 'status');
    const swapBtn = document.createElement('button');
    swapBtn.type = 'button';
    swapBtn.className = 'vs3-bool-swap';
    swapBtn.textContent = 'Swap';
    swapBtn.title = 'Swap which shape is cut from which';
    formulaRow.appendChild(formula);
    formulaRow.appendChild(swapBtn);
    bHost.appendChild(formulaRow);
    const operandsNow = () => ((engine && engine.getLayerChildren) ? engine.getLayerChildren(layer.id).filter((c) => c && c.type === 'object3d') : []);
    const renderBoolFormula = () => {
      const ops = operandsNow();
      const nm = (o) => o.name || 'Object';
      const isHole = (o) => o.params && o.params.role === 'hole';
      let text = '';
      if (params.op === 'union') text = ops.map(nm).join(' + ');
      else if (params.op === 'intersect') text = ops.map(nm).join(' \u2229 ');
      else {
        const solids = ops.filter((o) => !isHole(o)).map(nm);
        const holes = ops.filter(isHole).map(nm);
        text = holes.length ? `${solids.join(' + ')} \u2212 ${holes.join(' \u2212 ')}` : solids.join(' + ');
      }
      formula.textContent = text;
      formula.hidden = ops.length < 2;
      swapBtn.hidden = !(params.op !== 'union' && params.op !== 'intersect') || ops.length < 2;
    };
    swapBtn.addEventListener('click', () => {
      commit(() => { if (engine && engine.swapBooleanRoles) engine.swapBooleanRoles(layer.id); });
      renderBoolFormula();
    });
    renderBoolFormula();
    // Shadow: a fused group casts / receives as ONE body, so its toggles live on
    // the group layer's own params (the engine reads bp.shadow there). The
    // "Shadow" heading comes from mountCastReceiveRows itself.
    const sceneAnc = engine && engine.getLayerById && layer.parentId ? engine.getLayerById(layer.parentId) : null;
    let rootAnc = sceneAnc;
    for (let hop = 0; rootAnc && rootAnc.type !== 'scene3d' && rootAnc.parentId && hop < 8; hop += 1) {
      rootAnc = engine.getLayerById(rootAnc.parentId);
    }
    const sceneRecvOn = !!(rootAnc && rootAnc.params && rootAnc.params.shadow && rootAnc.params.shadow.shadowReceiveOnObjects === true);
    mountCastReceiveRows(bHost, comps, params, commit, sceneRecvOn);
    const children = (engine && engine.getLayerChildren) ? engine.getLayerChildren(layer.id).filter((c) => c && c.type === 'object3d') : [];
    const note = document.createElement('p');
    note.className = 'vs3-empty';
    note.textContent = children.length
      ? `${children.length} operand${children.length === 1 ? '' : 's'}. Select an operand in the Layers panel to edit it or change its role.`
      : 'Drag object layers into this group in the Layers panel to add operands.';
    bHost.appendChild(note);
    // The engine reports when a combine could not be carved. Read defensively:
    // older engines never set it.
    const OP_WORD = { union: 'union', subtract: 'subtraction', intersect: 'intersection' };
    const statusNote = document.createElement('p');
    statusNote.className = 'vs3-empty vs3-bool-status';
    statusNote.setAttribute('role', 'status');
    bHost.appendChild(statusNote);
    const renderBoolStatus = () => {
      // The engine copies each group's status onto the group layer itself
      // (engine.js composeScene); that is the single source.
      let st = layer.booleanStatus || '';
      if (typeof st !== 'string') st = '';
      const op = OP_WORD[params.op] || 'subtraction';
      const cutOp = params.op === 'subtract' || params.op === 'intersect' || !params.op;
      statusNote.textContent = st === 'disjoint'
        ? (cutOp ? `These shapes don't overlap yet \u2014 move one into the other to see ${params.op === 'intersect' ? 'where they meet' : 'the cut'}.` : '')
        : st === 'empty' ? `The ${op} removes everything — showing the shapes uncarved.`
        : (st === 'budget' ? 'This shape is too detailed to combine — showing the shapes uncarved.' : '');
      statusNote.hidden = !statusNote.textContent;
    };
    renderBoolStatus();
    const syncBoolStatus = () => { renderBoolStatus(); renderBoolFormula(); };
    root.addEventListener('pointerenter', syncBoolStatus);
    root.addEventListener('focusin', syncBoolStatus);

    // B4 — Transform: the combined shape moves / turns / stretches as ONE unit (about its operand centroid), after each operand's
    // own transform. Same rows as an object. The bag is created on first edit and dropped again at identity (absent = identity).
    const xfHost = document.createElement('div');
    bHost.appendChild(xfHost);
    const xfComps = [];
    const ensureXf = () => {
      if (!params.transform || typeof params.transform !== 'object') params.transform = { x: 0, y: 0, z: 0, yaw: 0, pitch: 0, roll: 0, scale: 1 };
      return params.transform;
    };
    const trimXf = () => {
      const P = Vectura.Scene3D && Vectura.Scene3D.Params;
      if (params.transform && P && typeof P.normalizeGroupTransform === 'function' && !P.normalizeGroupTransform(params.transform)) delete params.transform;
    };
    const renderXf = () => {
      xfComps.forEach((c) => { try { c.destroy && c.destroy(); } catch (_) { /* */ } }); xfComps.length = 0;
      xfHost.textContent = '';
      const t = params.transform || {};
      const xs = (label, props) => { xfComps.push(UI.Slider(labeledRow(xfHost, label), props)); };
      // each edit writes the (lazily created) bag; release trims it back to absent when it is identity again
      const kitFor = (fn, refresh) => {
        const kit = liveSlider((v) => { fn(ensureXf(), v); });
        return { onChange: kit.onChange, onCommit: (v) => { kit.onCommit(v); trimXf(); if (refresh) renderXf(); } };
      };
      subhead(xfHost, 'Transform');
      ['x', 'y', 'z'].forEach((ax) => {
        xs(`${ax.toUpperCase()} (mm)`, {
          value: Number.isFinite(t[ax]) ? t[ax] : 0, min: -200, max: 200, step: 0.5, defaultValue: 0,
          ariaLabel: `Position ${ax.toUpperCase()} (mm)`,
          ...kitFor((tr, v) => { tr[ax] = v; }),
        });
      });
      [['yaw', 'Yaw'], ['pitch', 'Pitch'], ['roll', 'Roll']].forEach(([ax, lbl]) => {
        xs(lbl, {
          value: Number.isFinite(t[ax]) ? t[ax] : 0, min: -180, max: 180, step: 1, defaultValue: 0,
          ariaLabel: `${lbl} (degrees)`,
          ...kitFor((tr, v) => { tr[ax] = v; }),
        });
      });
      xs('Scale', {
        value: Number.isFinite(t.scale) ? t.scale : 1, min: 0.1, max: 5, step: 0.05, defaultValue: 1,
        ariaLabel: 'Uniform scale',
        ...kitFor((tr, v) => { applyUniformScale(tr, v); }, true),
      });
      ['x', 'y', 'z'].forEach((ax) => {
        const key = `s${ax}`;
        const base = Number.isFinite(t.scale) ? t.scale : 1;
        xs(`Scale ${ax.toUpperCase()}`, {
          value: Number.isFinite(t[key]) ? t[key] : base, min: 0.1, max: 5, step: 0.05, defaultValue: 1,
          ariaLabel: `Scale ${ax.toUpperCase()}`,
          ...kitFor((tr, v) => {
            const b = Number.isFinite(tr.scale) ? tr.scale : 1;
            ['sx', 'sy', 'sz'].forEach((k) => { if (!Number.isFinite(tr[k])) tr[k] = b; });
            tr[key] = v;
          }, true),
        });
      });
    };
    renderXf();
    comps.push({ destroy: () => { xfComps.forEach((c) => { try { c.destroy && c.destroy(); } catch (_) { /* */ } }); xfComps.length = 0; } });

    // Style tab. Rebuildable in place (U9): the Fill Style row appears/hides
    // with the fill type, and its note block + option list both depend on the
    // current law, so a discrete change has to re-render the tab.
    const sHost = pages.style;
    const style = params.style;
    const styleComps = [];
    const renderBoolStyleImpl = () => {
      styleComps.forEach((c) => { try { c.destroy && c.destroy(); } catch (_) { /* */ } });
      styleComps.length = 0;
      sHost.textContent = '';
      const pens = (Vectura.SETTINGS && Array.isArray(Vectura.SETTINGS.pens)) ? Vectura.SETTINGS.pens : [];
      if (!style.params || typeof style.params !== 'object') style.params = {};
      // The fused fill draws over the primary (first, "Solid" role) operand's
      // geometry, so ITS primitive is what gates which rows apply. The same
      // shared rows as the Object 3D leaf mount here, so a fused Hatch group is
      // fully editable (Density, Angle, Stroke, Highlight, ...). X-ray and
      // Border are per-operand settings the fused result takes from its primary
      // operand, so they are edited on that object, not here.
      const primary = children.find((c) => c.params && c.params.role !== 'hole') || children[0];
      renderObjectStyleRows({
        host: sHost, comps: styleComps, params, style, commit, liveSlider, rerender: renderBoolStyle, pens,
        shape: {
          primitive: primary && primary.params && primary.params.primitive,
          params: primary && primary.params && primary.params.params,
        },
        withXray: false,
        penAria: 'Fused style pen',
        typeAria: 'Fused fill type',
        onPenChange: (v) => { commit(() => { style.penId = v || null; if (!style.params || typeof style.params !== 'object') style.params = {}; style.params.userSet = true; }); },
        markUserSet: true,
      });
    };
    const renderBoolStyle = () => withSelectFocusKept(sHost, renderBoolStyleImpl);
    renderBoolStyle();

    // B4 — a combined shape now has a canvas gizmo, so selecting it selects it on the canvas too.
    mirrorChildToCanvas(ui, layer, layer.id);

    let destroyed = false;
    const teardown = () => {
      if (destroyed) return; destroyed = true;
      destroyComps();
      styleComps.forEach((c) => { try { c.destroy && c.destroy(); } catch (_) { /* */ } });
      styleComps.length = 0;
      try { tabs.destroy(); } catch (_) { /* */ }
      if (root.parentNode) root.parentNode.removeChild(root);
      if (CURRENT === self) CURRENT = null;
    };
    teardownIfDetached = () => { if (!destroyed && root && !root.isConnected) { teardown(); return true; } return destroyed; };
    const self = { layerId: layer.id, destroy: teardown };
    CURRENT = self;
  };

  // Scene-tree Increment E — compact panel for one sceneLight3d LEAF layer. The
  // child's params ARE one lights[] entry, so this re-keys the EXISTING light
  // controls (azimuth/elevation OR position, range, cone, intensity, cast) to
  // layer.params. The on-canvas 3-axis gizmo arms automatically (the renderer's
  // _sceneLightLayer resolves the selected light child → its scene group).
  const buildLightPanel = (ui, layer, container) => {
    const UI = Vectura.UI;
    const p = layer.params || (layer.params = {});
    const type = typeof p.type === 'string' && p.type ? p.type : 'directional';
    const isAmbient = type === 'ambient';
    const isPoint = type === 'point';
    const isSpot = type === 'spot';
    const isArea = type === 'area';
    const isDir = !isAmbient && !isPoint && !isSpot && !isArea;
    const { commit, liveSlider } = mkCommitKit(ui, layer);
    const comps = [];
    const destroyComps = () => { comps.forEach((c) => { try { c.destroy && c.destroy(); } catch (_) { /* */ } }); comps.length = 0; };
    const root = document.createElement('div');
    root.className = 'vs3-panel';
    container.appendChild(root);
    const host = document.createElement('div');
    host.className = 'vs3-page active';
    root.appendChild(host);

    const slider = (label, props) => { comps.push(UI.Slider(labeledRow(host, label), props)); };
    const vec3 = (field, label, def) => {
      ['x', 'y', 'z'].forEach((axis) => {
        const cur = (p[field] && Number.isFinite(p[field][axis])) ? p[field][axis] : def[axis];
        slider(`${label} ${axis.toUpperCase()}`, {
          value: cur, min: -600, max: 600, step: 1, defaultValue: def[axis],
          ariaLabel: `${label} ${axis.toUpperCase()}`,
          ...liveSlider((v) => {
            if (!p[field] || typeof p[field] !== 'object') p[field] = { ...def };
            p[field][axis] = Math.round(v);
          }),
        });
      });
    };

    const note = document.createElement('p');
    note.className = 'vs3-empty';
    note.textContent = isAmbient
      ? 'Ambient — a constant fill that lifts the shadowed side. Does not cast shadows.'
      : (isDir
        ? 'Sun — drag the on-canvas gizmo to aim it, or use the controls below.'
        : (isArea
          ? 'Area — a soft light: bigger size + more samples = softer shading and shadows. Drag the on-canvas gizmo to move it.'
          : 'Positional light — drag the on-canvas 3-axis gizmo to move it, or use the controls below.'));
    host.appendChild(note);

    if (isDir) {
      // H3 — compact read-only front/behind readout (camera read live off the owning scene group).
      const engine = ui.app && ui.app.engine;
      const sceneCamera = () => {
        let q = layer; const seen = new Set();
        while (q && q.parentId && engine && engine.getLayerById && !seen.has(q.id)) {
          seen.add(q.id); q = engine.getLayerById(q.parentId);
          if (q && q.type === 'scene3d' && q.params) return q.params.camera;
        }
        return null;
      };
      const facingEl = document.createElement('p');
      facingEl.className = 'vs3-lawnote is-info vs3-light-facing';
      facingEl.dataset.control = 'lightFacing';
      const refreshLightFacing = () => {
        const f = lightFacing(p, sceneCamera());
        if (!f) { facingEl.hidden = true; return; }
        facingEl.hidden = false;
        facingEl.dataset.facing = f;
        facingEl.textContent = LIGHT_FACING_TEXT[f];
        facingEl.setAttribute('aria-label', `${LIGHT_FACING_TEXT[f]} (relative to the camera)`);
      };
      refreshLightFacing();
      host.appendChild(facingEl);
      const onAnyEdit = () => {
        if (!facingEl.isConnected) { document.removeEventListener('input', onAnyEdit, true); document.removeEventListener('pointerup', onAnyEdit, true); document.removeEventListener('pointercancel', onAnyEdit, true); return; }
        refreshLightFacing();
      };
      document.addEventListener('input', onAnyEdit, true);
      document.addEventListener('pointerup', onAnyEdit, true);
      document.addEventListener('pointercancel', onAnyEdit, true); // a cancelled touch drag can still have moved the light gizmo
      slider('Azimuth', { value: Number.isFinite(p.azimuth) ? p.azimuth : 330, min: 0, max: 360, step: 1, defaultValue: 330,
        ariaLabel: 'Light azimuth (degrees)', ...liveSlider((v) => { p.azimuth = Math.round(v); refreshLightFacing(); }) });
      slider('Elevation', { value: Number.isFinite(p.elevation) ? p.elevation : 40, min: 0, max: 90, step: 1, defaultValue: 40,
        ariaLabel: 'Light elevation (degrees)', ...liveSlider((v) => { p.elevation = Math.round(v); refreshLightFacing(); }) });
    }
    if (isPoint || isSpot || isArea) vec3('position', 'Position', { x: 120, y: 200, z: 120 });
    if (isPoint || isSpot) {
      slider('Range', { value: Number.isFinite(p.range) ? p.range : 400, min: 0, max: 1000, step: 5, defaultValue: 400,
        ariaLabel: 'Light range (0 = infinite)', ...RANGE_PROPS, ...liveSlider((v) => { p.range = Math.round(v); }) });
    }
    if (isArea) {
      slider('Size', { value: Number.isFinite(p.size) ? p.size : 120, min: 10, max: 600, step: 5, defaultValue: 120,
        ariaLabel: 'Area light size', ...liveSlider((v) => { p.size = Math.round(v); }) });
      slider('Samples', { value: Number.isFinite(p.samples) ? p.samples : 6, min: 2, max: 16, step: 1, defaultValue: 6,
        ariaLabel: 'Area light samples', ...liveSlider((v) => { p.samples = Math.round(v); }) });
    }
    if (isSpot) {
      slider('Cone angle', { value: Number.isFinite(p.coneAngle) ? p.coneAngle : 30, min: 1, max: 89, step: 1, defaultValue: 30,
        ariaLabel: 'Spot cone angle (degrees)', ...liveSlider((v) => { p.coneAngle = Math.round(v); }) });
      slider('Penumbra', { value: Number.isFinite(p.penumbra) ? p.penumbra : 8, min: 0, max: 45, step: 1, defaultValue: 8,
        ariaLabel: 'Spot penumbra (degrees)', ...liveSlider((v) => { p.penumbra = Math.round(v); }) });
      vec3('target', 'Target', { x: 0, y: 0, z: 0 });
    }
    slider('Intensity', { value: Number.isFinite(p.intensity) ? p.intensity : (isAmbient ? 0.3 : 1),
      min: 0, max: LIGHT_INTENSITY_MAX, step: 0.05, defaultValue: isAmbient ? 0.3 : 1,
      ariaLabel: 'Light intensity', ...liveSlider((v) => { p.intensity = Math.round(v * 100) / 100; }) });
    if (!isAmbient) {
      comps.push(UI.SegCtrl(labeledRow(host, 'Cast shadows'), {
        options: [{ value: 'on', label: 'On' }, { value: 'off', label: 'Off' }],
        value: p.castShadows === false ? 'off' : 'on',
        ariaLabel: 'Cast shadows',
        onChange: (v) => { commit(() => { p.castShadows = v === 'on'; }); },
      }));
    }

    // Arm the on-canvas light gizmo for this child; clear any stale object
    // scene-selection so the object gizmo/overlay don't linger.
    mirrorChildToCanvas(ui, layer, null);

    let destroyed = false;
    const teardown = () => {
      if (destroyed) return; destroyed = true;
      destroyComps();
      if (root.parentNode) root.parentNode.removeChild(root);
      if (CURRENT === self) CURRENT = null;
    };
    teardownIfDetached = () => { if (!destroyed && root && !root.isConnected) { teardown(); return true; } return destroyed; };
    const self = { layerId: layer.id, destroy: teardown };
    CURRENT = self;
  };

  // Scene-tree Increment E — compact panel for one sceneGround3d LEAF layer: a
  // short explainer, an enable toggle (parity with the legacy in-panel ground
  // row) and the Size group (width / depth + proportion lock + Fill frame).
  const buildGroundPanel = (ui, layer, container) => {
    const UI = Vectura.UI;
    const p = layer.params || (layer.params = {});
    const { commit, liveSlider } = mkCommitKit(ui, layer);
    const comps = [];
    const root = document.createElement('div');
    root.className = 'vs3-panel';
    container.appendChild(root);
    const host = document.createElement('div');
    host.className = 'vs3-page active';
    root.appendChild(host);
    const note = document.createElement('p');
    note.className = 'vs3-empty';
    note.textContent = 'Ground — the floor plane the scene casts shadows onto. Delete this layer (or hide it) to render the scene without a ground.';
    host.appendChild(note);
    comps.push(UI.SegCtrl(labeledRow(host, 'Ground'), {
      options: [{ value: 'on', label: 'On' }, { value: 'off', label: 'Off' }],
      value: p.enabled === false ? 'off' : 'on',
      ariaLabel: 'Ground enabled',
      onChange: (v) => { commit(() => { p.enabled = v === 'on'; }); },
    }));
    const gRecvCtl = labeledRow(host, 'Takes shadow');
    setRowHelp(gRecvCtl, RECEIVE_GROUND_HELP);
    comps.push(UI.SegCtrl(gRecvCtl, {
      options: [{ value: 'on', label: 'On' }, { value: 'off', label: 'Off' }],
      value: p.receiveShadows === false ? 'off' : 'on',
      ariaLabel: 'Ground receives shadows',
      onChange: (v) => { commit(() => { writeGroundReceive(p, v); }); },
    }));
    groundSizeControls(host, comps, p, { commit, liveSlider }, () => {
      const group = sceneGroupOf(ui, layer);
      const engine = ui.app && ui.app.engine;
      const Pm = P3();
      if (!group || !engine || !Pm) return null;
      return {
        params: Pm.normalizeParams({ camera: group.params && group.params.camera, ground: p }),
        bounds: engine.getBounds ? engine.getBounds() : engine.currentProfile,
      };
    });

    mirrorChildToCanvas(ui, layer, 'ground');

    let destroyed = false;
    const teardown = () => {
      if (destroyed) return; destroyed = true;
      comps.forEach((c) => { try { c.destroy && c.destroy(); } catch (_) { /* */ } });
      if (root.parentNode) root.parentNode.removeChild(root);
      if (CURRENT === self) CURRENT = null;
    };
    teardownIfDetached = () => { if (!destroyed && root && !root.isConnected) { teardown(); return true; } return destroyed; };
    const self = { layerId: layer.id, destroy: teardown };
    CURRENT = self;
  };

  // ── build ─────────────────────────────────────────────────────────────────
  const build = (ui, layer, container) => {
    if (CURRENT) { try { CURRENT.destroy(); } catch (_) { /* */ } CURRENT = null; }
    // Scene-tree Increment D — route child layers to their focused editors; the
    // scene3d group / monolith continues through the full builder below.
    if (layer.type === 'object3d') { buildObjectPanel(ui, layer, container); return; }
    if (layer.type === 'booleanGroup3d') { buildBooleanPanel(ui, layer, container); return; }
    // Scene-tree Increment E — light / ground child leaves route to their editors.
    if (layer.type === 'sceneLight3d') { buildLightPanel(ui, layer, container); return; }
    if (layer.type === 'sceneGround3d') { buildGroundPanel(ui, layer, container); return; }
    const isSceneGroup = Boolean(layer.isGroup && layer.containerRole === 'scene');

    const UI = Vectura.UI;
    const SC = Vectura.Scene3D && Vectura.Scene3D.StyleCascade;
    const params = layer.params || (layer.params = {});
    // Structural normalization only (idempotent, no history): the panel reads
    // the LAYER's params, never ALGO_DEFAULTS — 1A's defaults may be absent.
    if (!Array.isArray(params.objects)) params.objects = [];

    const ensureStyleTable = () => {
      if (!params.styleTable || typeof params.styleTable !== 'object') {
        params.styleTable = { scene: { penId: null, mapper: 'none', params: {} }, byObject: {}, byFace: {} };
      }
      return params.styleTable;
    };

    // CONTRACT L1 — the single directional sun. Structural normalization only;
    // 2A's normalizeParams also guarantees lights[0], so this is a no-op once
    // the engine has run.
    const ensureLight = () => {
      // Legacy-tone documents keep the pre-v7 sun (az 135, behind the subject);
      // a new/v2 scene gets the front key (az 330 / el 40).
      const legacyTone = params.tone && params.tone.model === 'legacy';
      const sunAz = legacyTone ? 135 : 330;
      const sunEl = legacyTone ? 45 : 40;
      if (!Array.isArray(params.lights) || !params.lights.length) {
        params.lights = [{ id: 'sun', type: 'directional', azimuth: sunAz, elevation: sunEl, castShadows: true }];
      }
      const l = params.lights[0];
      if (!Number.isFinite(l.azimuth)) l.azimuth = sunAz;
      if (!Number.isFinite(l.elevation)) l.elevation = sunEl;
      if (typeof l.castShadows !== 'boolean') l.castShadows = true;
      return l;
    };

    // ── Multi-light helpers (G): the scene shades from EVERY light — directional
    // suns (aim + cast shadows) plus ambient fills (a flat lift on the shadowed
    // side, no shadow). Add / select / delete from the scene tree. ─────────────
    const getLights = () => (Array.isArray(params.lights) ? params.lights : (params.lights = []));
    const lightById = (id) => getLights().find((l) => l && l.id === id) || null;
    const lightDisplayName = (light, index) => {
      if (!light) return 'Light';
      if (light.type === 'ambient') return 'Ambient';
      if (light.type === 'point') return `Point ${index + 1}`;
      if (light.type === 'spot') return `Spot ${index + 1}`;
      if (light.type === 'area') return `Area ${index + 1}`;
      if (light.id === 'sun' || index === 0) return 'Sun';
      return `Light ${index + 1}`;
    };
    const nextLightId = () => {
      const used = new Set(getLights().map((l) => l && l.id));
      let n = getLights().length + 1;
      let id = `light-${n}`;
      while (used.has(id)) { n += 1; id = `light-${n}`; }
      return id;
    };
    // Engine (params.js) positional-light defaults, mirrored here so a freshly
    // added light matches normalizeLight before the engine re-runs.
    const seedLight = (type, id) => {
      if (type === 'ambient') return { id, type: 'ambient', intensity: 0.3, castShadows: false };
      if (type === 'point') {
        return { id, type: 'point', position: { x: 120, y: 200, z: 120 }, range: 400, intensity: 1, castShadows: true };
      }
      if (type === 'spot') {
        return {
          id, type: 'spot', position: { x: 120, y: 200, z: 120 }, target: { x: 0, y: 0, z: 0 },
          range: 400, coneAngle: 30, penumbra: 8, intensity: 1, castShadows: true,
        };
      }
      if (type === 'area') {
        return { id, type: 'area', position: { x: 120, y: 200, z: 120 }, size: 120, samples: 6, intensity: 1, castShadows: true };
      }
      return { id, type: 'directional', azimuth: 330, elevation: 40, intensity: 1, castShadows: true };
    };
    // A scene TREE owns its lights as sceneLight3d LAYER children (the Layers
    // panel rows), so the strip below routes through the same engine call the
    // layer menus use. Only a legacy monolith keeps inline params.lights.
    const addLightLayer = (type) => {
      const engine = ui && ui.app && ui.app.engine;
      if (!engine || typeof engine.addLightToScene !== 'function') return null;
      if (ui.app.pushHistory) ui.app.pushHistory();
      const lid = engine.addLightToScene(layer.id, type);
      if (lid) {
        if (ui.app.setSelection) ui.app.setSelection([lid], lid);
        if (engine.setActiveLayerId) engine.setActiveLayerId(lid);
      }
      if (ui.renderLayers) ui.renderLayers();
      if (ui.app.render) ui.app.render();
      return lid;
    };
    const treeHasAmbient = () => {
      const engine = ui && ui.app && ui.app.engine;
      return !!(engine && typeof engine.getLayerDescendants === 'function'
        && engine.getLayerDescendants(layer.id).some((l) => l && l.type === 'sceneLight3d' && l.params && l.params.type === 'ambient'));
    };
    const addLight = (type) => {
      if (isSceneGroup) { addLightLayer(type); return; }
      let newId = null;
      commit(() => {
        const arr = getLights();
        newId = (type === 'ambient' && !arr.some((l) => l && l.type === 'ambient')) ? 'ambient' : nextLightId();
        arr.push(seedLight(type, newId));
      });
      renderTree();
      if (newId) selectLight(newId);
    };
    const deleteLight = (id) => {
      // I4: a scene may have ZERO lights (remove the sun) — it then shades flat
      // and casts no shadows. Deleting the last light is allowed; the Add-light
      // strip below re-introduces one.
      commit(() => {
        const arr = getLights();
        const idx = arr.findIndex((l) => l && l.id === id);
        if (idx >= 0) arr.splice(idx, 1);
      });
      if (sel.objectId === `light:${id}`) {
        const next = getLights()[0];
        if (next) selectLight(next.id);
        else clearSelection();
      }
      renderTree();
      renderInspector();
    };

    // CONTRACT L3 — light-driven tone bands. 2A owns the schema/normalize in
    // params.js; 2B's editor writes it. Only synthesized when absent so a
    // normalized tone from the engine is never clobbered.
    // Default is internally consistent with the L3 prose (thresholds length =
    // bands-1, ladder length = bands). When 2A's normalizeParams has already
    // populated params.tone, ensureTone leaves it untouched.
    const toneDefault = () => ({
      enabled: true,
      bands: 3,
      thresholds: [0.33, 0.66],
      ladder: [0.2, 0.5, 0.85],
      specular: { enabled: true, size: 1 },
    });
    const toneThresholdsFor = (n) => {
      const out = [];
      for (let i = 1; i < n; i++) out.push(Math.round((i / n) * 100) / 100);
      return out;
    };
    const toneLadderFor = (n) => {
      const out = [];
      for (let i = 0; i < n; i++) out.push(Math.round(((i + 0.5) / n) * 100) / 100);
      return out;
    };
    const ensureTone = () => {
      if (!params.tone || typeof params.tone !== 'object') params.tone = toneDefault();
      const t = params.tone;
      if (typeof t.enabled !== 'boolean') t.enabled = true;
      if (![1, 2, 3, 4].includes(t.bands)) t.bands = 3;
      if (!Array.isArray(t.thresholds)) t.thresholds = toneThresholdsFor(t.bands);
      if (!Array.isArray(t.ladder)) t.ladder = toneLadderFor(t.bands);
      if (!t.specular || typeof t.specular !== 'object') t.specular = { enabled: true, size: 1 };
      if (typeof t.specular.enabled !== 'boolean') t.specular.enabled = true;
      if (!Number.isFinite(t.specular.size)) t.specular.size = 1;
      return t;
    };

    // Phase 5 — scene-level cast-shadow controls. ensureShadow back-fills the bag
    // on the LAYER params (never ALGO_DEFAULTS) so a 1A scene without a shadow
    // block still edits cleanly. Values mirror params.js DEFAULT_SHADOW.
    const shadowDefault = () => ({
      shadowMode: 'additive',
      shadowAngle: 45, shadowDensity: 50, shadowPenId: null, shadowLineType: 'solid',
      shadowLayers: false, shadowLayerCount: 3, shadowFalloff: 0.5, shadowAngleFollowsLight: false,
      shadowToneLaw: 'ladder',
      // fs-z2 Cycle 2 — mirrors params.js normalizeShadow's SHADOW_TONE_DEPTH_
      // DEFAULT / shadows.js SHADOW_TONE_DEPTH_DEFAULT so a scene backfilled
      // through the panel agrees with a scene normalized through params.js.
      shadowToneDepth: 0.75,
      // Unit D — mirrors params.js normalizeShadow's shadowReceiveOnObjects
      // default (OFF) so a scene backfilled through the panel agrees with one
      // normalized through params.js.
      shadowReceiveOnObjects: false,
    });
    const ensureShadow = () => {
      if (!params.shadow || typeof params.shadow !== 'object') params.shadow = shadowDefault();
      const s = params.shadow;
      const d = shadowDefault();
      if (s.shadowMode !== 'inverse') s.shadowMode = 'additive';
      if (!Number.isFinite(s.shadowAngle)) s.shadowAngle = d.shadowAngle;
      if (!Number.isFinite(s.shadowDensity)) s.shadowDensity = d.shadowDensity;
      if (typeof s.shadowPenId !== 'string' || !s.shadowPenId) s.shadowPenId = null;
      if (!['solid', 'dashed', 'dotted', 'dashdot'].includes(s.shadowLineType)) s.shadowLineType = 'solid';
      if (typeof s.shadowLayers !== 'boolean') s.shadowLayers = false;
      if (![2, 3, 4].includes(s.shadowLayerCount)) s.shadowLayerCount = 3;
      if (!Number.isFinite(s.shadowFalloff)) s.shadowFalloff = d.shadowFalloff;
      if (typeof s.shadowAngleFollowsLight !== 'boolean') s.shadowAngleFollowsLight = false;
      // fs-e3 — Fill Style (tone-law), same roster/id space as style.params.
      // toneLaw. Unknown ids are left as-is here (the row below resolves them
      // through SCENE_FILL_STYLES.resolve for display, matching how the row
      // reads style.params.toneLaw elsewhere in this file) rather than
      // silently rewritten, so a round-tripped unknown id is still visible to
      // debugging rather than quietly laundered into 'ladder'.
      if (typeof s.shadowToneLaw !== 'string' || !s.shadowToneLaw) s.shadowToneLaw = d.shadowToneLaw;
      if (typeof s.shadowReceiveOnObjects !== 'boolean') s.shadowReceiveOnObjects = d.shadowReceiveOnObjects;
      return s;
    };

    // fs-q1 — same tree-vs-monolith union as sceneObjects() below: a scene
    // TREE empties `params.lights` (lights live on sceneLight3d CHILD layers;
    // collectSceneParams re-unions them into `layer._sceneAssembled.lights` at
    // compose time), so that assembled list is the live light set once the
    // engine has composed the scene; `params.lights` is the pass-through
    // fallback pre-compose or on a monolith.
    const sceneLightsForShadow = () => {
      const assembled = layer._sceneAssembled;
      if (assembled && Array.isArray(assembled.lights) && assembled.lights.length) return assembled.lights;
      return Array.isArray(params.lights) ? params.lights : [];
    };

    // Host commit pattern — ONE undo step per gesture.
    const pushHist = () => { try { ui.app && ui.app.pushHistory && ui.app.pushHistory(); } catch (_) { /* */ } };
    const store = () => { try { ui.storeLayerParams && ui.storeLayerParams(layer); } catch (_) { /* */ } };
    const regen = () => {
      try { ui.app && ui.app.regen && ui.app.regen(); } catch (_) { /* */ }
      // U4b — Seed is greyed when no fill draws from it; a style edit can flip that.
      try { ui.updateSeedReach && ui.updateSeedReach(layer); } catch (_) { /* */ }
    };
    // Draft-quality regen for live drags: sets bounds.fastPreview so scene3d
    // skips cast shadows + tone banding + the plane-projected surface hatch,
    // matching the on-canvas handle-drag path (renderer._scheduleSceneDragRegen).
    // Full quality returns on release (the onCommit regen()).
    const regenDraft = () => { try { ui.app && ui.app.regen && ui.app.regen({ preview: true }); } catch (_) { /* */ } };
    const commit = (mutate) => { pushHist(); mutate(); store(); regen(); };

    // Live-drag slider gesture (Jay feedback #3): preview on every input event,
    // coalesced onto rAF, with exactly ONE undo entry per gesture and a full
    // regen on release. `apply(v)` performs the mutation only — history/store/
    // regen are owned here. Double-click reset (Jay feedback #4) rides the same
    // path: UI.Slider fires onChange+onCommit with the slider's defaultValue.
    const liveSlider = (apply, opts) => {
      const g = { active: false, raf: 0 };
      const hasRaf = typeof requestAnimationFrame === 'function';
      // Tone/shading/highlight edits do NOT move geometry, so their live-drag
      // flush routes through a FULL regen (the real toned surface wrap) instead
      // of the draft/fastPreview regen — the draft path forces scene3d draft=true,
      // which disables tone + nulls chartParams and falls back to flat diagonal
      // hatchSegments (the "static diagonal lines" bug). Geometry sliders keep
      // regenDraft() so a transform drag stays cheap/responsive.
      const flushRegen = (opts && opts.full) ? regen : regenDraft;
      const flushDraft = () => {
        if (g.raf) return;
        g.raf = hasRaf
          ? requestAnimationFrame(() => { g.raf = 0; store(); flushRegen(); })
          : setTimeout(() => { g.raf = 0; store(); flushRegen(); }, 16);
      };
      return {
        onChange: (v) => {
          if (!g.active) { pushHist(); g.active = true; }
          apply(v);
          flushDraft();
        },
        onCommit: (v) => {
          if (g.raf) { if (hasRaf) cancelAnimationFrame(g.raf); else clearTimeout(g.raf); g.raf = 0; }
          if (!g.active) pushHist(); // keyboard/click without a drag still gets one entry
          apply(v);
          store();
          regen();
          g.active = false;
        },
      };
    };

    // Live-drag variant for TONE / shading edits: full-regen each rAF so the
    // toned surface wrap updates live under the pointer (item 3 fix-map).
    const liveSliderFull = (apply) => liveSlider(apply, { full: true });

    // Panel-local selection (mirrors renderer.sceneSelection when CONTRACT D
    // exists; standalone otherwise).
    let sel = { mode: 'none', objectId: null, faceKey: null };
    const renderer = ui.app && ui.app.renderer;
    const rendererSel = renderer && typeof renderer.getSceneSelection === 'function'
      ? renderer.getSceneSelection() : null;
    if (rendererSel && rendererSel.layerId === layer.id) {
      if (rendererSel.mode === 'face' && rendererSel.faceKeys && rendererSel.faceKeys.length) {
        const fk = rendererSel.faceKeys[0];
        sel = { mode: 'face', objectId: fk.split('/')[0], faceKey: fk };
      } else if (rendererSel.objectIds && rendererSel.objectIds.length) {
        sel = { mode: 'object', objectId: rendererSel.objectIds[0], faceKey: null };
      }
    }

    // U12 D5 — child-aware: on a scene TREE an object's def lives on its own
    // child layer (`params.objects` is empty there), so a lookup restricted to
    // the inline array missed every scene-tree object and fell through to the
    // raw uuid at the call site (`scopeDisplayName`). `renderer
    // .getSceneObjectRecord` already resolves both shapes (see its own
    // "child-layer aware" doc comment) — read through it first, falling back
    // to the inline monolith array for a renderer-less test harness.
    //
    // The record it returns for a scene-tree child is `child.params` (see
    // `_sceneObjectById`) — the object DEF, which carries `primitive`/
    // `transform`/etc but never `.name`: a child's display name lives on the
    // LAYER itself (`child.name`, the same field the focused leaf panel's own
    // rename field writes — see `buildObjectPanel`'s "Name → layer.name"). An
    // inline monolith object already carries `.name` on the record itself, so
    // this only ever ADDS the field when the record is missing it.
    const getObject = (id) => {
      if (renderer && typeof renderer.getSceneObjectRecord === 'function') {
        const rec = renderer.getSceneObjectRecord(layer.id, id);
        if (rec) {
          if (rec.name === undefined) {
            const engine = ui && ui.app && ui.app.engine;
            const childLayer = engine && typeof engine.getLayerById === 'function' ? engine.getLayerById(id) : null;
            if (childLayer && childLayer.name) return { ...rec, name: childLayer.name };
          }
          return rec;
        }
      }
      return params.objects.find((o) => o && o.id === id) || null;
    };

    // ── CSG groups (Increment 1 minimal): role (solid/hole) + subtract pairing.
    // The full grouping tree (union/intersect, group rows, nested groups,
    // multi-hole management) is deferred to Increment 3; here a hole is pointed
    // at a solid and a subtract group carves it. Engine-side normalizeGroups owns
    // canonicalization; the panel only writes intent.
    const getGroups = () => (Array.isArray(params.groups) ? params.groups : (params.groups = []));
    const nextGroupId = () => {
      const used = new Set(getGroups().map((g) => g && g.id));
      let n = getGroups().length + 1;
      let id = `grp-${n}`;
      while (used.has(id)) { n += 1; id = `grp-${n}`; }
      return id;
    };
    // The solid a hole currently subtracts into (children[0] of its subtract
    // group), or '' when the hole is ungrouped (inert → renders solid).
    const holeTargetOf = (holeId) => {
      const g = getGroups().find((gr) => gr && gr.op === 'subtract'
        && Array.isArray(gr.children) && gr.children.includes(holeId));
      return (g && g.children[0]) || '';
    };
    const removeObjFromGroups = (id) => {
      getGroups().forEach((g) => {
        if (g && Array.isArray(g.children)) g.children = g.children.filter((c) => c !== id);
      });
      params.groups = getGroups().filter((g) => g && Array.isArray(g.children) && g.children.length >= 2);
    };
    // Point a hole at a solid (or detach it when solidId is falsy). Reuses the
    // solid's existing subtract group (appending the hole) or creates a new one.
    const subtractInto = (holeId, solidId) => {
      commit(() => {
        removeObjFromGroups(holeId);
        if (!solidId || solidId === holeId) return;
        let g = getGroups().find((gr) => gr && gr.op === 'subtract'
          && Array.isArray(gr.children) && gr.children[0] === solidId);
        if (!g) { g = { id: nextGroupId(), name: 'Subtract', op: 'subtract', children: [solidId] }; getGroups().push(g); }
        if (!g.children.includes(holeId)) g.children.push(holeId);
      });
      renderTree();
      renderInspector();
    };

    // ── CSG grouping (Increment 3): full boolean-group management. A group holds
    // an ORDERED child list of object ids and/or nested group ids, an op, and
    // per-object roles (solid/hole). These helpers are the panel-side authoring
    // surface; params.js normalizeGroups owns canonicalization + cycle safety.
    const GROUP_OP_GLYPH = { none: '·', union: '⋃', subtract: '−', intersect: '⋂' };
    const GROUP_OP_LABEL = { none: 'None', union: 'Union', subtract: 'Subtract', intersect: 'Intersect' };
    const groupById = (id) => getGroups().find((g) => g && g.id === id) || null;
    const objInGroup = (objId) => getGroups().find((g) => g && Array.isArray(g.children)
      && g.op && g.op !== 'none' && g.children.includes(objId)) || null;
    // Does group `g` (transitively) contain `targetId`? Guards against cycles when
    // offering a group as another group's child.
    const groupContains = (g, targetId, seen = new Set()) => {
      if (!g || seen.has(g.id)) return false;
      seen.add(g.id);
      return (g.children || []).some((cid) => cid === targetId
        || groupContains(groupById(cid), targetId, seen));
    };
    const childDisplayName = (cid) => {
      const o = getObject(cid);
      if (o) return o.name || cid;
      const g = groupById(cid);
      return g ? `⊞ ${g.name || cid}` : cid;
    };
    // A scene TREE fuses real object LAYERS into a booleanGroup3d layer (the same
    // engine call as the Layers-panel "Create boolean group"); the operands are
    // whatever object layers of THIS scene are selected. With fewer than two
    // selected there is nothing to fuse, so say how instead of creating an
    // inert, child-less group.
    let groupHint = '';
    let groupPickOpen = false;
    const groupPicked = new Set();
    // This panel is only on screen while the SCENE is selected (selecting objects
    // in Layers swaps in their own panel), so the candidates are the scene's own
    // object layers that are not already inside a boolean group.
    const treeGroupCandidates = () => {
      const engine = ui && ui.app && ui.app.engine;
      if (!engine || typeof engine.getLayerById !== 'function' || typeof engine.getLayerChildren !== 'function') return [];
      return (engine.getLayerChildren(layer.id) || []).filter((l) => l && l.type === 'object3d');
    };
    const fuseTreeObjects = (ids) => {
      const engine = ui && ui.app && ui.app.engine;
      if (!engine || typeof engine.createBooleanGroupFromSelection !== 'function' || ids.length < 2) return false;
      if (ui.app.pushHistory) ui.app.pushHistory();
      const gid = engine.createBooleanGroupFromSelection(ids);
      if (gid) {
        if (ui.app.setSelection) ui.app.setSelection([gid], gid);
        if (engine.setActiveLayerId) engine.setActiveLayerId(gid);
      }
      if (ui.renderLayers) ui.renderLayers();
      if (ui.app.render) ui.app.render();
      return !!gid;
    };
    const addTreeGroup = () => {
      const candidates = treeGroupCandidates();
      groupPickOpen = false;
      groupPicked.clear();
      if (candidates.length < 2) {
        groupHint = 'A boolean group needs two or more objects. Add a second object, then press New Group. You can also select objects in the Layers panel and choose Create boolean group.';
        renderGroups();
        return;
      }
      groupHint = '';
      if (candidates.length === 2) { fuseTreeObjects(candidates.map((l) => l.id)); renderGroups(); return; }
      groupPickOpen = true;
      renderGroups();
    };
    const addGroup = () => {
      if (isSceneGroup) { addTreeGroup(); return; }
      let id = null;
      commit(() => {
        id = nextGroupId();
        getGroups().push({ id, name: `Group ${getGroups().length + 1}`, op: 'union', children: [] });
      });
      renderGroups();
    };

    // Component instances per re-renderable area, destroyed on re-render.
    let inspectorComps = [];
    let outputComps = [];
    let styleComps = [];
    let toneComps = [];
    let groupComps = [];
    let shadowComps = [];
    const destroyComps = (list) => { list.forEach((c) => { try { c.destroy && c.destroy(); } catch (_) { /* */ } }); list.length = 0; };

    // ── DOM skeleton ────────────────────────────────────────────────────────
    const root = document.createElement('div');
    root.className = 'vs3-panel';
    container.appendChild(root);

    const pages = {};
    const makePage = (name) => {
      const el = document.createElement('div');
      el.className = 'vs3-page';
      el.dataset.page = name;
      pages[name] = el;
      return el;
    };

    const tabs = UI.Tabs(root, {
      tabs: [
        { value: 'scene', label: 'Scene' },
        { value: 'style', label: 'Style' },
      ],
      active: 'scene',
      ariaLabel: '3D Scene panel tabs',
      onChange: (value) => {
        Object.keys(pages).forEach((k) => pages[k].classList.toggle('active', k === value));
        if (value === 'style') renderStyle();
      },
    });

    root.appendChild(makePage('scene'));
    root.appendChild(makePage('style'));
    pages.scene.classList.add('active');

    // ── Scene tab · Shelf ───────────────────────────────────────────────────
    let treeHost = null;
    let groupsHost = null;
    let inspectorHost = null;
    let styleHost = null;
    let toneHost = null;
    let passesHost = null;
    let passesCtl = null;
    let sheetHost = null; let sheetCtl = null; // w3-scene3d
    let shadowHost = null;
    let cameraHost = null;
    let cameraComps = [];
    let borderHost = null;
    let moreMenuOpen = false;
    let moreBtn = null;
    let moreMenu = null;
    let moreWrapEl = null;

    const nextOrdinal = () => {
      let max = 0;
      params.objects.forEach((o) => {
        const m = /^obj-(\d+)$/.exec(o && o.id ? o.id : '');
        if (m) max = Math.max(max, parseInt(m[1], 10));
      });
      return max + 1;
    };

    const addPrimitive = (prim) => {
      const def = PRIMITIVES[prim];
      if (!def) return;
      // Scene-tree — a scene GROUP owns its objects as object3d LAYER children,
      // so the shelf routes through the engine's tree API (the SAME call the
      // layers-panel "+ object" button and the layer context menu make). The
      // child is born with a real penId + the primitive's param bag, so it
      // composes and renders on the next pass. A legacy monolith (no layer
      // tree) keeps pushing an inline params.objects entry.
      if (isSceneGroup) {
        const engine = ui && ui.app && ui.app.engine;
        if (!engine || typeof engine.addObjectToScene !== 'function') return;
        if (ui.app.pushHistory) ui.app.pushHistory();
        const oid = engine.addObjectToScene(layer.id, prim);
        if (oid) {
          if (ui.app.setSelection) ui.app.setSelection([oid], oid);
          if (engine.setActiveLayerId) engine.setActiveLayerId(oid);
        }
        if (ui.renderLayers) ui.renderLayers();
        if (ui.app.render) ui.app.render();
        return;
      }
      const n = nextOrdinal();
      const obj = {
        id: `obj-${n}`,
        name: `${def.label} ${n}`,
        primitive: prim,
        params: def.defaults(),
        transform: { x: 0, y: 0, z: 0, yaw: 0, pitch: 0, roll: 0, scale: 1 },
        visibility: 'solid',
      };
      commit(() => { params.objects.push(obj); });
      selectObject(obj.id);
      renderTree();
      renderInspector();
    };

    // fs-y1 Job 2 — Ground on the shelf. It is NOT a primitive: it is a
    // scene-level plane with its own leaf type (sceneGround3d) and its own
    // panel (buildGroundPanel above), so it does not go through addPrimitive
    // at all. Only meaningful for a real scene-tree GROUP (a legacy monolith
    // already carries its ground inline as `params.ground`, shown as its own
    // always-present tree row above — nothing to "add" there). Routes through
    // `engine.addGroundToScene`, the SAME call the layer context menu
    // (layer-context-menu.js) and the canvas context menu
    // (canvas-context-menu.js) already use — and mirrors their duplicate
    // guard: `engine.getLayerDescendants(layer.id)` for an existing
    // `sceneGround3d` child. `addGroundToScene` itself also no-ops on a
    // duplicate (belt + suspenders), so a stale shelf button can never
    // actually create a second ground.
    const hasGroundChild = () => {
      const engine = ui && ui.app && ui.app.engine;
      return !!(engine && typeof engine.getLayerDescendants === 'function'
        && engine.getLayerDescendants(layer.id).some((l) => l && l.type === 'sceneGround3d'));
    };
    const addGround = () => {
      const engine = ui && ui.app && ui.app.engine;
      if (!engine || typeof engine.addGroundToScene !== 'function') return null;
      if (ui.app.pushHistory) ui.app.pushHistory();
      const gid = engine.addGroundToScene(layer.id);
      if (gid) {
        if (ui.app.setSelection) ui.app.setSelection([gid], gid);
        if (engine.setActiveLayerId) engine.setActiveLayerId(gid);
      }
      if (ui.renderLayers) ui.renderLayers();
      if (ui.app.render) ui.app.render();
      return gid;
    };

    // The flyout is portaled to <body> and positioned with position:fixed, so
    // it escapes the Add Objects Section body's overflow:hidden clip (which
    // otherwise hides it behind the Scene Tree section). It flips above the
    // button when there is no room below.
    const positionMoreMenu = () => {
      if (!moreMenu || !moreBtn || !moreMenuOpen) return;
      const rect = moreBtn.getBoundingClientRect();
      moreMenu.style.visibility = 'hidden';
      moreMenu.style.display = 'block';
      const mh = moreMenu.offsetHeight || 0;
      const mw = moreMenu.offsetWidth || 0;
      const belowRoom = window.innerHeight - rect.bottom;
      const up = belowRoom < mh + 8 && rect.top > belowRoom;
      // Clamp into the viewport: an anchor scrolled out of sight (or finger-tall rows) must not leave rows off screen.
      const top = Math.max(4, Math.min(up ? rect.top - mh - 4 : rect.bottom + 4, window.innerHeight - mh - 4));
      let left = rect.left;
      if (left + mw > window.innerWidth - 4) left = Math.max(4, window.innerWidth - mw - 4);
      moreMenu.style.top = `${Math.round(top)}px`;
      moreMenu.style.left = `${Math.round(left)}px`;
      moreMenu.style.visibility = 'visible';
    };

    const setMoreMenuOpen = (open) => {
      moreMenuOpen = !!open;
      if (moreMenu) {
        if (moreMenuOpen) {
          if (moreMenu.parentNode !== document.body) document.body.appendChild(moreMenu);
          moreMenu.classList.add('open');
          positionMoreMenu();
        } else {
          moreMenu.classList.remove('open');
          moreMenu.style.display = '';
        }
      }
      if (moreBtn) moreBtn.setAttribute('aria-expanded', String(moreMenuOpen));
    };

    const syncMoreButton = () => {
      if (!moreBtn) return;
      const iconEl = moreBtn.querySelector('.vs3-shelf-icon');
      const labelEl = moreBtn.querySelector('.vs3-shelf-label');
      const def = moreLastPick ? PRIMITIVES[moreLastPick] : null;
      if (iconEl) iconEl.innerHTML = def ? def.icon : ICON_MORE;
      if (labelEl) labelEl.textContent = def ? def.label : 'More…';
      moreBtn.dataset.lastPick = moreLastPick || '';
      moreBtn.title = def ? `Add ${def.label} (long list: use the arrow)` : 'More primitives';
    };

    const onDocPointerDown = (e) => {
      if (teardownIfDetached && teardownIfDetached()) return;
      if (!moreMenuOpen) return;
      // The menu is portaled to <body>; the button/caret live in moreWrap.
      if (moreMenu && moreMenu.contains(e.target)) return;
      if (moreWrapEl && moreWrapEl.contains(e.target)) return;
      setMoreMenuOpen(false);
    };
    document.addEventListener('pointerdown', onDocPointerDown);
    const onWindowChange = () => {
      if (teardownIfDetached && teardownIfDetached()) return;
      if (moreMenuOpen) positionMoreMenu();
    };
    window.addEventListener('resize', onWindowChange);
    window.addEventListener('scroll', onWindowChange, true);

    const buildShelfButton = (host, { icon, label, className, title, disabled, onClick, dataset }) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `vs3-shelf-btn${className ? ` ${className}` : ''}`;
      if (title) btn.title = title;
      if (disabled) { btn.disabled = true; btn.setAttribute('aria-disabled', 'true'); }
      const iconEl = document.createElement('span');
      iconEl.className = 'vs3-shelf-icon';
      iconEl.innerHTML = icon;
      const labelEl = document.createElement('span');
      labelEl.className = 'vs3-shelf-label';
      labelEl.textContent = label;
      btn.appendChild(iconEl);
      btn.appendChild(labelEl);
      if (dataset) Object.keys(dataset).forEach((k) => { btn.dataset[k] = dataset[k]; });
      if (onClick) btn.addEventListener('click', onClick);
      host.appendChild(btn);
      return btn;
    };

    const buildShelf = (body) => {
      const shelf = document.createElement('div');
      shelf.className = 'vs3-shelf';
      body.appendChild(shelf);

      SHELF_PRIMS.forEach((prim) => {
        buildShelfButton(shelf, {
          icon: PRIMITIVES[prim].icon,
          label: PRIMITIVES[prim].label,
          title: `Add ${PRIMITIVES[prim].label.toLowerCase()}`,
          dataset: { prim },
          onClick: () => addPrimitive(prim),
        });
      });

      // fs-y1 Job 2 — Ground on the shelf, scene-GROUP only (a legacy
      // monolith's ground is the inline `params.ground` tree row above,
      // always present, nothing to "add"). Hidden once a `sceneGround3d`
      // child already exists — the same guard the layer/canvas context
      // menus use — and the click handler additionally hides ITSELF on a
      // successful add, since (unlike a primitive) Ground is a singleton and
      // this shelf is not otherwise rebuilt after one is placed.
      if (isSceneGroup && !hasGroundChild()) {
        buildShelfButton(shelf, {
          icon: ICON_GROUND, label: 'Ground',
          title: 'Add ground plane', dataset: { ground: 'add' },
          onClick: (e) => {
            const gid = addGround();
            const btn = e.currentTarget;
            if (gid && btn) { btn.disabled = true; btn.style.display = 'none'; }
          },
        });
      }

      // Import 3D Model… — the same handler as File ▸ Import 3D Model…, so a
      // scene gets its mesh from the shelf as well as from the menu. Hidden when
      // the menu item is not mounted (nothing to call).
      if (document.getElementById('btn-import-3d')) {
        buildShelfButton(shelf, {
          icon: ICON_IMPORT, label: 'Import…', title: 'Import 3D Model…', dataset: { import: 'model' },
          onClick: () => { const b = document.getElementById('btn-import-3d'); if (b) b.click(); },
        }).setAttribute('aria-label', 'Import 3D Model…');
      }
      // Monolith-only: an inline sun. A scene GROUP adds lights as LAYER children
      // from the "+ Sun / + Point / …" strip below the tree.
      if (!isSceneGroup) {
        buildShelfButton(shelf, {
          icon: ICON_LIGHT, label: 'Light',
          title: 'Add a directional (sun) light', dataset: { light: 'add' },
          onClick: () => addLight('directional'),
        });
      }

      // More… flyout (toolbar sub-tool pattern: session last-pick + icon swap).
      const moreWrap = document.createElement('div');
      moreWrap.className = 'vs3-more';
      moreWrapEl = moreWrap;
      shelf.appendChild(moreWrap);

      moreBtn = buildShelfButton(moreWrap, {
        icon: ICON_MORE, label: 'More…', className: 'vs3-more-btn',
        onClick: () => {
          if (moreLastPick) addPrimitive(moreLastPick);
          else setMoreMenuOpen(!moreMenuOpen);
        },
      });
      moreBtn.setAttribute('aria-haspopup', 'menu');
      moreBtn.setAttribute('aria-expanded', 'false');

      const caret = document.createElement('button');
      caret.type = 'button';
      caret.className = 'vs3-more-caret';
      caret.setAttribute('aria-label', 'More primitives');
      caret.textContent = '▾';
      caret.addEventListener('click', () => setMoreMenuOpen(!moreMenuOpen));
      moreWrap.appendChild(caret);

      moreMenu = document.createElement('div');
      moreMenu.className = 'vs3-more-menu';
      moreMenu.setAttribute('role', 'menu');
      MORE_PRIMS.forEach((prim) => {
        const item = document.createElement('button');
        item.type = 'button';
        item.className = 'vs3-more-item';
        item.setAttribute('role', 'menuitem');
        item.dataset.prim = prim;
        item.innerHTML = `<span class="vs3-shelf-icon">${PRIMITIVES[prim].icon}</span><span>${PRIMITIVES[prim].label}</span>`;
        item.addEventListener('click', () => {
          moreLastPick = prim;
          syncMoreButton();
          setMoreMenuOpen(false);
          addPrimitive(prim);
        });
        moreMenu.appendChild(item);
      });
      moreWrap.appendChild(moreMenu);
      syncMoreButton();
    };

    // ── Scene tab · Tree ────────────────────────────────────────────────────
    const cycleVisibility = (obj) => {
      const next = obj.visibility === 'xray' ? 'solid' : 'xray';
      commit(() => { obj.visibility = next; });
      renderTree();
      renderInspector();
    };

    const deleteObject = (obj) => {
      commit(() => {
        const idx = params.objects.indexOf(obj);
        if (idx >= 0) params.objects.splice(idx, 1);
        removeObjFromGroups(obj.id); // drop from any boolean group (may empty it)
        const table = params.styleTable;
        if (table) {
          if (table.byObject) delete table.byObject[obj.id];
          if (table.byFace) {
            Object.keys(table.byFace).forEach((k) => {
              if (k.indexOf(`${obj.id}/`) === 0) delete table.byFace[k];
            });
          }
        }
      });
      if (sel.objectId === obj.id) clearSelection();
      renderTree();
      renderInspector();
    };

    const startRename = (nameEl, obj) => {
      const input = document.createElement('input');
      input.type = 'text';
      input.className = 'vs3-rename';
      input.value = obj.name || '';
      input.setAttribute('aria-label', 'Object name');
      nameEl.textContent = '';
      nameEl.appendChild(input);
      input.focus();
      if (input.select) input.select();
      let done = false;
      const finish = (apply) => {
        if (done) return;
        done = true;
        const next = input.value.trim();
        if (apply && next && next !== obj.name) {
          commit(() => { obj.name = next; });
        }
        renderTree();
        renderInspector();
      };
      input.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') { e.preventDefault(); finish(true); }
        else if (e.key === 'Escape') { e.preventDefault(); finish(false); }
        e.stopPropagation();
      });
      input.addEventListener('blur', () => finish(true));
      input.addEventListener('click', (e) => e.stopPropagation());
    };

    const renderTree = () => {
      if (!treeHost) return;
      treeHost.textContent = '';
      if (!params.objects.length) {
        const empty = document.createElement('p');
        empty.className = 'vs3-empty';
        // A scene GROUP keeps its objects as LAYER children, so this in-panel
        // tree (which lists inline monolith objects) stays empty by design —
        // don't tell the user "no objects yet" when the Layers panel shows them.
        empty.textContent = isSceneGroup
          ? 'Objects, lights and the ground live in the Layers panel, as children of this scene. Add a shape from the shelf above.'
          : 'No objects yet — add one from the shelf above.';
        treeHost.appendChild(empty);
      }
      params.objects.forEach((obj) => {
        const row = document.createElement('div');
        row.className = 'vs3-tree-row';
        row.dataset.objectId = obj.id;
        if (sel.objectId === obj.id) row.classList.add('selected');

        const name = document.createElement('span');
        name.className = 'vs3-tree-name';
        name.textContent = obj.name || obj.id;
        // TUX-038: the hint promises a double-click, so a touch screen does not get it. Touch renames through
        // the selected object's Name field (.vs3-name-input), which every object row selects on tap.
        if (!(window.matchMedia && window.matchMedia('(pointer: coarse)').matches)) name.title = 'Double-click to rename';
        // touch-alt: TUX-038 the selected object's Name field (.vs3-name-input) renames on touch
        name.addEventListener('dblclick', (e) => { e.stopPropagation(); startRename(name, obj); });
        row.appendChild(name);

        // Hole badge: 'Hole' when subtracting into a solid, 'Hole?' when the
        // hole is ungrouped (inert — renders solid until pointed at a solid).
        const holeGroup = objInGroup(obj.id);
        if (obj.role === 'hole' && (!holeGroup || holeGroup.op === 'subtract')) {
          const badge = document.createElement('span');
          badge.className = 'vs3-tree-role';
          const wired = !!objInGroup(obj.id);
          badge.textContent = wired ? 'hole' : 'hole?';
          badge.title = wired ? 'Subtracts inside a boolean group' : 'Inert hole — add it to a boolean group';
          badge.classList.toggle('vs3-tree-role-inert', !wired);
          row.appendChild(badge);
        }
        // Group-membership badge: the op glyph of the boolean group this object
        // belongs to (⋃ union · − subtract · ⋂ intersect).
        const memberGroup = objInGroup(obj.id);
        if (memberGroup) {
          const gb = document.createElement('span');
          gb.className = 'vs3-tree-grp';
          gb.textContent = GROUP_OP_GLYPH[memberGroup.op] || '·';
          gb.title = `In ${memberGroup.name || memberGroup.id} (${GROUP_OP_LABEL[memberGroup.op] || memberGroup.op})`;
          row.appendChild(gb);
        }

        const vis = document.createElement('button');
        vis.type = 'button';
        vis.className = 'vs3-tree-vis';
        vis.dataset.visibility = obj.visibility || 'solid';
        vis.title = obj.visibility === 'xray' ? 'X-ray (click for solid)' : 'Solid (click for x-ray)';
        vis.setAttribute('aria-label', `Visibility: ${obj.visibility || 'solid'}`);
        vis.textContent = obj.visibility === 'xray' ? '◌' : '●';
        vis.addEventListener('click', (e) => { e.stopPropagation(); cycleVisibility(obj); });
        row.appendChild(vis);

        const del = document.createElement('button');
        del.type = 'button';
        del.className = 'vs3-tree-del';
        del.title = 'Delete object';
        del.setAttribute('aria-label', `Delete ${obj.name || obj.id}`);
        del.textContent = '✕';
        del.addEventListener('click', (e) => { e.stopPropagation(); deleteObject(obj); });
        row.appendChild(del);

        row.addEventListener('click', () => selectObject(obj.id));
        treeHost.appendChild(row);
      });

      // Ground — a legacy monolith's inline fixture (not in params.objects),
      // listed so it can be shown/hidden and styled like any object. A scene
      // TREE has a real Ground layer (with its own eye icon in the Layers
      // panel) as the single control, so this row would only be a dead,
      // mislabeled duplicate there.
      if (!isSceneGroup) {
        if (!params.ground || typeof params.ground !== 'object') params.ground = { enabled: true };
        const gRow = document.createElement('div');
        gRow.className = 'vs3-tree-row vs3-tree-ground';
        gRow.dataset.objectId = 'ground';
        if (sel.objectId === 'ground') gRow.classList.add('selected');
        const gName = document.createElement('span');
        gName.className = 'vs3-tree-name';
        gName.textContent = 'Ground';
        gRow.appendChild(gName);
        const gVis = document.createElement('button');
        gVis.type = 'button';
        gVis.className = 'vs3-tree-vis';
        const gOn = params.ground.enabled !== false;
        gVis.title = gOn ? 'Visible (click to hide)' : 'Hidden (click to show)';
        gVis.setAttribute('aria-label', `Ground ${gOn ? 'visible' : 'hidden'}`);
        gVis.textContent = gOn ? '●' : '◌';
        gVis.addEventListener('click', (e) => {
          e.stopPropagation();
          commit(() => { params.ground.enabled = !gOn; });
          renderTree();
        });
        gRow.appendChild(gVis);
        gRow.addEventListener('click', () => selectObject('ground'));
        treeHost.appendChild(gRow);
      }

      // Lights — every light in the scene (directional suns + ambient fills).
      // Each row selects the light (the Inspector edits it); the dot toggles cast
      // shadows (directional only); ✕ deletes it — including the last one (I4:
      // a lightless scene is allowed; it shades flat and casts no shadows).
      const lights = getLights();
      lights.forEach((light, index) => {
        const rowId = `light:${light.id}`;
        const isAmbient = light.type === 'ambient';
        const castOn = light.castShadows !== false;
        const lRow = document.createElement('div');
        lRow.className = 'vs3-tree-row vs3-tree-light';
        lRow.dataset.objectId = rowId;
        if (sel.objectId === rowId) lRow.classList.add('selected');
        const lName = document.createElement('span');
        lName.className = 'vs3-tree-name';
        lName.textContent = lightDisplayName(light, index);
        lRow.appendChild(lName);
        if (!isAmbient) {
          const lVis = document.createElement('button');
          lVis.type = 'button';
          lVis.className = 'vs3-tree-vis';
          lVis.title = castOn ? 'Casts shadows (click to disable)' : 'No shadows (click to enable)';
          lVis.setAttribute('aria-label', `Cast shadows ${castOn ? 'on' : 'off'}`);
          lVis.textContent = castOn ? '●' : '◌';
          lVis.addEventListener('click', (e) => {
            e.stopPropagation();
            commit(() => { const lt = lightById(light.id); if (lt) lt.castShadows = !castOn; });
            renderTree();
            if (sel.objectId === rowId) renderInspector();
          });
          lRow.appendChild(lVis);
        }
        {
          // I4: every light is deletable, including the last one (a lightless
          // scene shades flat / casts no shadows). Re-add via the Add strip below.
          const del = document.createElement('button');
          del.type = 'button';
          del.className = 'vs3-tree-del';
          del.title = 'Delete light';
          del.setAttribute('aria-label', `Delete ${lightDisplayName(light, index)}`);
          del.textContent = '✕';
          del.addEventListener('click', (e) => { e.stopPropagation(); deleteLight(light.id); });
          lRow.appendChild(del);
        }
        lRow.addEventListener('click', () => selectLight(light.id));
        treeHost.appendChild(lRow);
      });
      // Add-light affordances (a directional sun; one ambient fill). NOT a
      // vs3-tree-row — it's an action strip, not a selectable fixture.
      const addRow = document.createElement('div');
      addRow.className = 'vs3-tree-addlight';
      const addDir = document.createElement('button');
      addDir.type = 'button';
      addDir.className = 'vs3-tree-addbtn';
      addDir.textContent = '+ Sun';
      addDir.title = 'Add a directional (sun) light';
      addDir.dataset.light = 'directional';
      addDir.addEventListener('click', (e) => { e.stopPropagation(); addLight('directional'); });
      addRow.appendChild(addDir);
      const addPoint = document.createElement('button');
      addPoint.type = 'button';
      addPoint.className = 'vs3-tree-addbtn';
      addPoint.textContent = '+ Point';
      addPoint.title = 'Add a positional point light';
      addPoint.dataset.light = 'point';
      addPoint.addEventListener('click', (e) => { e.stopPropagation(); addLight('point'); });
      addRow.appendChild(addPoint);
      const addSpot = document.createElement('button');
      addSpot.type = 'button';
      addSpot.className = 'vs3-tree-addbtn';
      addSpot.textContent = '+ Spot';
      addSpot.title = 'Add a spotlight (position + cone)';
      addSpot.dataset.light = 'spot';
      addSpot.addEventListener('click', (e) => { e.stopPropagation(); addLight('spot'); });
      addRow.appendChild(addSpot);
      const addArea = document.createElement('button');
      addArea.type = 'button';
      addArea.className = 'vs3-tree-addbtn';
      addArea.textContent = '+ Area';
      addArea.title = 'Add a soft area light (softer shading + shadows)';
      addArea.dataset.light = 'area';
      addArea.addEventListener('click', (e) => { e.stopPropagation(); addLight('area'); });
      addRow.appendChild(addArea);
      if (isSceneGroup ? !treeHasAmbient() : !lights.some((l) => l && l.type === 'ambient')) {
        const addAmb = document.createElement('button');
        addAmb.type = 'button';
        addAmb.className = 'vs3-tree-addbtn';
        addAmb.textContent = '+ Ambient';
        addAmb.title = 'Add an ambient fill light';
        addAmb.dataset.light = 'ambient';
        addAmb.addEventListener('click', (e) => { e.stopPropagation(); addLight('ambient'); });
        addRow.appendChild(addAmb);
      }
      treeHost.appendChild(addRow);
      if (groupsHost) renderGroups();
    };

    // ── Scene tab · Boolean Groups ───────────────────────────────────────────
    // The full grouping surface (Increment 3): create a group, pick its op, add /
    // remove / reorder children (objects OR nested groups), and toggle each
    // object child's role. Complements the per-object Role / Cut-into shortcut in
    // the Inspector — both write params.groups; normalize canonicalizes.
    const removeChildFromGroup = (group, cid) => {
      commit(() => { group.children = (group.children || []).filter((c) => c !== cid); });
      renderTree();
      renderInspector();
    };
    const moveChild = (group, cid, dir) => {
      const arr = group.children || [];
      const i = arr.indexOf(cid);
      const j = i + dir;
      if (i < 0 || j < 0 || j >= arr.length) return;
      commit(() => { const t = arr[i]; arr[i] = arr[j]; arr[j] = t; });
      renderGroups();
    };
    const addChildToGroup = (group, cid) => {
      if (!cid) return;
      commit(() => {
        // Each id lives in ≤1 group — detach from any current parent first.
        getGroups().forEach((g) => { if (g !== group && Array.isArray(g.children)) g.children = g.children.filter((c) => c !== cid); });
        if (!group.children.includes(cid)) group.children.push(cid);
      });
      renderTree();
      renderInspector();
    };
    const deleteGroup = (group) => {
      commit(() => { params.groups = getGroups().filter((g) => g !== group); });
      renderTree();
      renderInspector();
    };

    const renderGroupCard = (group) => {
      const card = document.createElement('div');
      card.className = 'vs3-grp-card';
      card.dataset.groupId = group.id;

      // Header: name · op · delete.
      const head = document.createElement('div');
      head.className = 'vs3-grp-head';
      const nameIn = document.createElement('input');
      nameIn.type = 'text';
      nameIn.className = 'vs3-grp-name';
      nameIn.value = group.name || group.id;
      nameIn.setAttribute('aria-label', 'Group name');
      nameIn.addEventListener('change', () => {
        const next = nameIn.value.trim();
        if (next && next !== group.name) { commit(() => { group.name = next; }); renderTree(); }
        else nameIn.value = group.name || group.id;
      });
      head.appendChild(nameIn);
      const del = document.createElement('button');
      del.type = 'button';
      del.className = 'vs3-grp-del';
      del.title = 'Delete group (children become independent)';
      del.setAttribute('aria-label', `Delete ${group.name || group.id}`);
      del.textContent = '✕';
      del.addEventListener('click', () => deleteGroup(group));
      head.appendChild(del);
      card.appendChild(head);

      // Op selector.
      const opRow = document.createElement('div');
      opRow.className = 'vs3-grp-op';
      const opLbl = document.createElement('span');
      opLbl.className = 'vs3-grp-op-lbl';
      opLbl.textContent = 'Op';
      opRow.appendChild(opLbl);
      const opHost = document.createElement('div');
      opHost.className = 'vs3-ctl';
      opRow.appendChild(opHost);
      card.appendChild(opRow);
      groupComps.push(UI.SegCtrl(opHost, {
        options: [
          { value: 'none', label: 'None' },
          { value: 'union', label: '⋃' },
          { value: 'subtract', label: '−' },
          { value: 'intersect', label: '⋂' },
        ],
        value: GROUP_OP_LABEL[group.op] ? group.op : 'none',
        ariaLabel: 'Boolean operation',
        onChange: (v) => { commit(() => { group.op = v; }); renderTree(); renderInspector(); },
      }));

      // Children (ordered).
      const kids = document.createElement('div');
      kids.className = 'vs3-grp-kids';
      (group.children || []).forEach((cid, idx) => {
        const krow = document.createElement('div');
        krow.className = 'vs3-grp-kid';
        krow.dataset.childId = cid;
        const kname = document.createElement('span');
        kname.className = 'vs3-grp-kid-name';
        kname.textContent = childDisplayName(cid);
        krow.appendChild(kname);

        // Role toggle for OBJECT children (nested groups have no role).
        const kobj = getObject(cid);
        if (kobj) {
          const roleHost = document.createElement('div');
          roleHost.className = 'vs3-grp-kid-role';
          krow.appendChild(roleHost);
          groupComps.push(UI.SegCtrl(roleHost, {
            options: [{ value: 'solid', label: 'Solid' }, { value: 'hole', label: 'Hole' }],
            value: kobj.role === 'hole' ? 'hole' : 'solid',
            ariaLabel: `Role of ${kobj.name || cid}`,
            onChange: (v) => { commit(() => { kobj.role = v; }); renderTree(); renderInspector(); },
          }));
        }

        const up = document.createElement('button');
        up.type = 'button';
        up.className = 'vs3-grp-kid-btn';
        up.title = 'Move up';
        up.textContent = '↑';
        up.disabled = idx === 0;
        up.addEventListener('click', () => moveChild(group, cid, -1));
        krow.appendChild(up);
        const down = document.createElement('button');
        down.type = 'button';
        down.className = 'vs3-grp-kid-btn';
        down.title = 'Move down';
        down.textContent = '↓';
        down.disabled = idx === (group.children.length - 1);
        down.addEventListener('click', () => moveChild(group, cid, 1));
        krow.appendChild(down);
        const rm = document.createElement('button');
        rm.type = 'button';
        rm.className = 'vs3-grp-kid-btn vs3-grp-kid-rm';
        rm.title = 'Remove from group';
        rm.textContent = '−';
        rm.addEventListener('click', () => removeChildFromGroup(group, cid));
        krow.appendChild(rm);

        kids.appendChild(krow);
      });
      if (!(group.children || []).length) {
        const empty = document.createElement('p');
        empty.className = 'vs3-grp-empty';
        empty.textContent = 'No children — add objects below.';
        kids.appendChild(empty);
      }
      card.appendChild(kids);

      // Add-child picker: objects + other groups not already claimed and not
      // creating a cycle (a group that already contains this one is excluded).
      const claimed = new Set();
      getGroups().forEach((g) => (g.children || []).forEach((c) => claimed.add(c)));
      const objectOpts = params.objects
        .filter((o) => o && !claimed.has(o.id)) // unclaimed objects only (each in ≤1 group)
        .map((o) => ({ value: o.id, label: o.name || o.id }));
      const groupOpts = getGroups()
        .filter((g) => g !== group && !claimed.has(g.id) && !groupContains(g, group.id))
        .map((g) => ({ value: g.id, label: `⊞ ${g.name || g.id}` }));
      const addOpts = [{ value: '', label: '+ Add child…' }].concat(objectOpts).concat(groupOpts);
      if (addOpts.length > 1) {
        const addHost = document.createElement('div');
        addHost.className = 'vs3-grp-add';
        card.appendChild(addHost);
        groupComps.push(UI.Select(addHost, {
          options: addOpts,
          value: '',
          ariaLabel: 'Add a child to this group',
          onChange: (v) => addChildToGroup(group, v),
        }));
      }
      return card;
    };

    const renderGroups = () => {
      if (!groupsHost) return;
      destroyComps(groupComps);
      groupsHost.textContent = '';
      const groups = getGroups();
      // Nested groups render inside their parent card's child list, so the
      // top-level list shows only groups that are nobody's child.
      const nested = new Set();
      groups.forEach((g) => (g.children || []).forEach((cid) => { if (groupById(cid)) nested.add(cid); }));
      const tops = groups.filter((g) => g && !nested.has(g.id));
      if (!tops.length) {
        const empty = document.createElement('p');
        empty.className = 'vs3-empty';
        empty.textContent = isSceneGroup
          ? 'Boolean groups live in the Layers panel, as children of this scene.'
          : 'No boolean groups. Create one to union / subtract / intersect objects.';
        groupsHost.appendChild(empty);
      }
      tops.forEach((g) => groupsHost.appendChild(renderGroupCard(g)));
      // Nested-group cards are shown beneath, indented, so their children/op stay
      // editable (they resolve depth-first inside the parent).
      groups.filter((g) => g && nested.has(g.id)).forEach((g) => {
        const wrap = renderGroupCard(g);
        wrap.classList.add('vs3-grp-nested');
        groupsHost.appendChild(wrap);
      });
      const addBtn = document.createElement('button');
      addBtn.type = 'button';
      addBtn.className = 'vs3-grp-new';
      addBtn.textContent = '+ New Group';
      addBtn.title = isSceneGroup ? 'Fuse this scene\'s objects into a boolean group' : 'Create a boolean group';
      addBtn.addEventListener('click', addGroup);
      groupsHost.appendChild(addBtn);
      if (isSceneGroup && groupPickOpen) {
        const pick = document.createElement('div');
        pick.className = 'vs3-grp-pick';
        const cap = document.createElement('p');
        cap.className = 'vs3-empty';
        cap.textContent = 'Tick the objects to fuse (two or more):';
        pick.appendChild(cap);
        treeGroupCandidates().forEach((o) => {
          const lab = document.createElement('label');
          lab.className = 'vs3-grp-pick-row';
          const cb = document.createElement('input');
          cb.type = 'checkbox';
          cb.checked = groupPicked.has(o.id);
          cb.addEventListener('change', () => { if (cb.checked) groupPicked.add(o.id); else groupPicked.delete(o.id); });
          lab.appendChild(cb);
          lab.appendChild(document.createTextNode(' ' + (o.name || o.id)));
          pick.appendChild(lab);
        });
        const go = document.createElement('button');
        go.type = 'button';
        go.className = 'vs3-grp-pick-create';
        go.textContent = 'Create group';
        go.addEventListener('click', () => {
          if (groupPicked.size < 2) { groupHint = 'Tick at least two objects.'; renderGroups(); return; }
          const ids = Array.from(groupPicked);
          groupPickOpen = false; groupPicked.clear(); groupHint = '';
          fuseTreeObjects(ids);
          renderGroups();
        });
        pick.appendChild(go);
        groupsHost.appendChild(pick);
      }
      if (groupHint) {
        const hint = document.createElement('p');
        hint.className = 'vs3-empty vs3-grp-hint';
        hint.textContent = groupHint;
        groupsHost.appendChild(hint);
      }
    };

    // ── Selection (CONTRACT D consumer; guarded) ────────────────────────────
    const syncSelectionUI = () => {
      if (treeHost) {
        Array.from(treeHost.querySelectorAll('.vs3-tree-row')).forEach((row) => {
          row.classList.toggle('selected', row.dataset.objectId === sel.objectId);
        });
      }
      renderInspector();
      if (tabs.getActive() === 'style') renderStyle();
    };

    const pushSelectionToRenderer = (selection, opts) => {
      const r = ui.app && ui.app.renderer;
      if (r && typeof r.setSceneSelection === 'function') {
        try { r.setSceneSelection(selection, opts || {}); return true; } catch (_) { /* */ }
      }
      return false;
    };

    // Mirror the selected light to the renderer so its 3-axis translate gizmo
    // arms (null clears it → the legacy sun disc returns).
    const mirrorSelectedLight = (lightId) => {
      const r = ui.app && ui.app.renderer;
      if (r && typeof r.setSelectedSceneLight === 'function') {
        try { r.setSelectedSceneLight(layer.id, lightId || null); } catch (_) { /* */ }
      }
    };

    const selectObject = (id) => {
      sel = { mode: 'object', objectId: id, faceKey: null };
      mirrorSelectedLight(null);
      pushSelectionToRenderer({ layerId: layer.id, mode: 'object', objectIds: [id], faceKeys: [], edgeKeys: [] });
      syncSelectionUI();
    };

    const selectLight = (id) => {
      const lightId = id || (getLights()[0] || {}).id || 'sun';
      sel = { mode: 'light', objectId: `light:${lightId}`, faceKey: null };
      // Lights are not renderer objects; clear any object/face selection so the
      // on-canvas light gizmo is the sole light affordance. Do it SILENTLY — a
      // null scene-selection echo would re-enter onSceneSelection and reset our
      // just-set 'light' mode back to 'none', so the light Inspector never opens.
      pushSelectionToRenderer(null, { silent: true });
      mirrorSelectedLight(lightId);
      syncSelectionUI();
    };

    const clearSelection = () => {
      sel = { mode: 'none', objectId: null, faceKey: null };
      mirrorSelectedLight(null);
      pushSelectionToRenderer(null);
      syncSelectionUI();
    };

    const onSceneSelection = (e) => {
      if (teardownIfDetached && teardownIfDetached()) return;
      const d = e && e.detail;
      if (!d || d.layerId !== layer.id) {
        if (sel.mode !== 'none') { sel = { mode: 'none', objectId: null, faceKey: null }; mirrorSelectedLight(null); syncSelectionUI(); }
        return;
      }
      // A real object/face echo means a light is no longer in focus.
      if ((d.objectIds && d.objectIds.length) || (d.faceKeys && d.faceKeys.length)) mirrorSelectedLight(null);
      if (d.mode === 'face' && d.faceKeys && d.faceKeys.length) {
        const fk = d.faceKeys[0];
        sel = { mode: 'face', objectId: fk.split('/')[0], faceKey: fk };
      } else if (d.objectIds && d.objectIds.length) {
        sel = { mode: 'object', objectId: d.objectIds[0], faceKey: null };
      } else {
        sel = { mode: 'none', objectId: null, faceKey: null };
      }
      syncSelectionUI();
    };
    window.addEventListener('vectura:scene-selection', onSceneSelection);

    // ── Scene tab · Inspector ───────────────────────────────────────────────
    const sliderRow = (host, comps, label, props) => {
      const row = document.createElement('div');
      row.className = 'vs3-row';
      const lbl = document.createElement('label');
      lbl.className = 'vs3-lbl';
      lbl.textContent = label;
      row.appendChild(lbl);
      const ctlHost = document.createElement('div');
      ctlHost.className = 'vs3-ctl';
      row.appendChild(ctlHost);
      host.appendChild(row);
      comps.push(UI.Slider(ctlHost, props));
      return row;
    };

    // Reset a light to its factory default (mirrors renderer.restoreSceneLight so
    // the panel button and the on-canvas restore handle agree). Panel-local so it
    // works with or without a renderer bridge.
    const resetLight = (lid) => {
      commit(() => {
        const lt = lightById(lid);
        if (!lt) return;
        if (lt.type === 'directional') { lt.azimuth = 330; lt.elevation = 40; }
        else if (lt.type === 'area') {
          lt.position = { x: 120, y: 200, z: 120 };
          lt.size = 120;
          lt.samples = 6;
        } else if (lt.type === 'point' || lt.type === 'spot') {
          lt.position = { x: 120, y: 200, z: 120 };
          lt.range = 400;
          if (lt.type === 'spot') { lt.target = { x: 0, y: 0, z: 0 }; lt.coneAngle = 30; lt.penumbra = 8; }
        }
      });
      renderInspector();
    };

    // A world-vector (position/target) X/Y/Z row triplet. `field` names the light
    // sub-object; live callbacks re-fetch the light + guarantee the sub-object.
    const vec3Rows = (lid, field, label, def) => {
      ['x', 'y', 'z'].forEach((axis) => {
        const light = lightById(lid);
        const cur = (light && light[field] && Number.isFinite(light[field][axis])) ? light[field][axis] : def[axis];
        sliderRow(inspectorHost, inspectorComps, `${label} ${axis.toUpperCase()}`, {
          value: cur, min: -600, max: 600, step: 1, defaultValue: def[axis],
          ariaLabel: `${label} ${axis.toUpperCase()}`,
          ...liveSlider((v) => {
            const lt = lightById(lid);
            if (!lt) return;
            if (!lt[field] || typeof lt[field] !== 'object') lt[field] = { ...def };
            lt[field][axis] = Math.round(v);
          }),
        });
      });
    };

    // Phase 5 — scene-level cast-shadow controls (the params.shadow bag shared by
    // every caster/light). Sliders ride liveSlider (one undo/gesture); selects and
    // seg toggles route through commit (a whole-value write + regen).
    //
    // RC1 — these used to render ONLY inside the light inspector, beneath the
    // Cast-shadows toggle, so they were reachable only after selecting a light
    // ROW in the panel's in-panel tree. That tree lists `params.lights`, and a
    // scene TREE empties that array (the lights are sceneLight3d CHILD layers;
    // collectSceneParams re-unions them at compose time) — so on every tree scene
    // there were zero light rows, renderShadowControls was never called, and the
    // whole shadow section was dead code. It now has its own always-mounted
    // "Shadow" section on the Scene page, which works for a tree AND a monolith
    // and is the honest home anyway: shadow STYLING is scene-wide, not a property
    // of one light (cast-on/off stays on the light, where it belongs).
    const renderShadowControls = (host, comps) => {
      const s = ensureShadow();
      const pens = (Vectura.SETTINGS && Array.isArray(Vectura.SETTINGS.pens)) ? Vectura.SETTINGS.pens : [];

      // Mode — Additive (add hatch in the footprint) vs Inverse (thin the
      // ground's OWN fill inside the footprint so more dark paper shows → the
      // physically-correct look for white ink on black paper). Inverse is a no-op
      // unless the ground carries its own fill/pattern.
      const modeRow = document.createElement('div');
      modeRow.className = 'vs3-row';
      const modeLbl = document.createElement('label');
      modeLbl.className = 'vs3-lbl';
      modeLbl.textContent = 'Mode';
      modeRow.appendChild(modeLbl);
      const modeHost = document.createElement('div');
      modeHost.className = 'vs3-ctl';
      modeRow.appendChild(modeHost);
      host.appendChild(modeRow);
      comps.push(UI.SegCtrl(modeHost, {
        options: [{ value: 'additive', label: 'Additive' }, { value: 'inverse', label: 'Inverse' }],
        value: s.shadowMode === 'inverse' ? 'inverse' : 'additive',
        ariaLabel: 'Shadow mode (additive hatch or inverse ground-fill thinning)',
        onChange: (v) => { commit(() => { ensureShadow().shadowMode = v === 'inverse' ? 'inverse' : 'additive'; }); },
      }));

      // fs-e3 — Fill Style (tone-law) on the shadow's flat hatch, directly
      // beneath Mode (mirrors Type → Fill Style on the object Style tab).
      // Shares the SCENE_FILL_STYLES roster/copy with that row so the two
      // surfaces cannot drift. Only 6 of the 8 mark classes draw distinct
      // geometry on a flat, ground-projected footprint — flow and web are
      // filtered OUT of the offered list (never merely disabled) via
      // Shadows.toneLawApplies; SCENE_FILL_STYLES.SHADOW_NOTE explains why.
      // `FS.groups(null, null, null)` asks for the full roster with no
      // primitive/mapper reachability context (shadows have neither), so
      // nothing there gates anything — toneLawApplies is the only filter.
      //
      // fs-q1 — that filter alone is not enough: with Shadow Layers on (or any
      // area light, which forces the same build even with the toggle off) the
      // WHOLE row is inert — toneLaw is read but the zone-anatomy build never
      // receives the mark class (diagnosed, deliberately out of scope for this
      // batch; see shadows.js's shadowFillStyleApplies comment for the
      // empirical basis). So the row is hidden entirely then, replaced by
      // SHADOW_LAYERS_NOTE, rather than offered as a picker with no effect.
      // The stored shadowToneLaw is untouched — the row just stops rendering
      // (and writing), so Layers off restores whatever law was last picked.
      const FS = Vectura.SCENE_FILL_STYLES;
      const ShadowsMod = Vectura.Scene3D && Vectura.Scene3D.Shadows;
      const toneLawIsLive = !ShadowsMod || typeof ShadowsMod.shadowFillStyleApplies !== 'function'
        || ShadowsMod.shadowFillStyleApplies(s, sceneLightsForShadow());
      if (FS && ShadowsMod && typeof ShadowsMod.toneLawApplies === 'function' && toneLawIsLive) {
        const lawRow = document.createElement('div');
        lawRow.className = 'vs3-row';
        const lawLbl = document.createElement('label');
        lawLbl.className = 'vs3-lbl';
        lawLbl.textContent = FS.LABEL;
        lawRow.appendChild(lawLbl);
        const lawHost = document.createElement('div');
        lawHost.className = 'vs3-ctl';
        lawRow.appendChild(lawHost);
        host.appendChild(lawRow);
        const law = FS.resolve(s.shadowToneLaw);
        const groups = FS.groups(null, null, null)
          .map((g) => ({ group: g.group, options: g.options.filter((opt) => ShadowsMod.toneLawApplies(opt.value)) }))
          .filter((g) => g.options.length);
        comps.push(UI.Select(lawHost, {
          options: groups,
          value: law,
          ariaLabel: FS.SHADOW_ARIA,
          onChange: (v) => { commit(() => { ensureShadow().shadowToneLaw = v; }); renderShadow(); },
        }));
        // U5 (decision 1) — the survivor's sub-controls reach every materially
        // different shadow texture the earlier folds had made unreachable. The
        // stored value stays ONE internal law id (every shadows.js recipe is keyed
        // by it), so saved documents and byte-identity are untouched.
        (FS.shadowSubControls ? FS.shadowSubControls(s.shadowToneLaw, ShadowsMod) : []).forEach((sub) => {
          const subSelect = UI.Select(labeledRow(host, sub.descriptor.label), {
            options: sub.options.map((opt) => ({ value: opt.value, label: opt.label })),
            value: sub.value,
            ariaLabel: `Shadow ${sub.descriptor.label}`,
            onChange: (v) => {
              const picked = sub.options.find((opt) => opt.value === v);
              if (!picked) return;
              commit(() => { ensureShadow().shadowToneLaw = picked.law; });
              renderShadow();
            },
          });
          comps.push(subSelect);
        });
        // fs-y1 Job 1 — "for all fill styles": the shadow tone-law picker is
        // a Fill Style control too, so it gets the same click-driven (i) as
        // the Style tab's row, holding this law's mechanism/strengths/
        // weaknesses. SHADOW_NOTE (flow/web unavailable here) stays its own
        // always-visible line below, unchanged.
        //
        // U9b / W-10d-3b — the (i)/caveat read the id `FS.shadowDisplayLaw`
        // resolves, NOT the bare survivor `law` used for the select's own
        // value: a raw stored folded id (`fineLadder`, …) with its own
        // distinguishable shadows.js recipe must show ITS OWN entry/caveat,
        // not the survivor's. The <select> itself stays on `law` — the
        // survivor is the only option the dropdown actually offers.
        const shadowInfoLaw = FS.shadowDisplayLaw ? FS.shadowDisplayLaw(s.shadowToneLaw, law) : law;
        const shadowLawEntry = FS.entry(shadowInfoLaw) || {};
        const shadowLawNote = FS.note(shadowInfoLaw);
        buildLawInfoAffordance(lawRow, [
          { text: shadowLawNote.text },
          { text: shadowLawEntry.mechanism ? `How: ${shadowLawEntry.mechanism}` : '' },
          { text: shadowLawEntry.strengths ? `Strengths: ${shadowLawEntry.strengths}` : '' },
          { text: shadowLawEntry.weaknesses ? `Weaknesses: ${shadowLawEntry.weaknesses}` : '' },
        ], `About ${shadowLawEntry.label || FS.LABEL}`);
        // U5b-4 — the standalone caveat paragraph, mirroring the Style row's
        // own pattern (`fillStyleControls` above, `effectiveLaw`/`caveatNote`)
        // exactly. Before this, `shadowLawNote.caveat` was computed above (as
        // part of `shadowLawNote.text`'s prefix) but only ever reached the (i)
        // popover — a user had to open it and read past mechanism/strengths
        // to "Weaknesses:" to see a caveat-bearing shadow law's warning at
        // all (U7-2's live-verification finding, LEDGER row 11a). The shadow
        // bag has NO sub-control (U9's reviewer forbids giving it one — "two
        // mechanisms, not one path"), so `FS.effectiveLaw(shadowInfoLaw, {})`
        // is a provable no-op today (no descriptor's key can ever be found in
        // an empty bag) — this reads `shadowInfoLaw`, already resolved above
        // for the (i) popover, through the SAME mechanism the Style row uses,
        // so a future shadow-side sub-control (should one ever exist) is
        // handled correctly with zero further change here. This is a caveat
        // PARAGRAPH, not a param seed: nothing is written to `s`/the shadow
        // bag.
        const shadowEffectiveLaw = FS.effectiveLaw ? FS.effectiveLaw(shadowInfoLaw, {}) : shadowInfoLaw;
        const shadowCaveatNote = FS.note(shadowEffectiveLaw);
        if (shadowCaveatNote.caveat) {
          const shadowCaveatLine = document.createElement('p');
          shadowCaveatLine.className = 'vs3-lawnote is-caveat';
          shadowCaveatLine.textContent = shadowCaveatNote.caveat;
          host.appendChild(shadowCaveatLine);
        }
        if (FS.SHADOW_NOTE) {
          const note = document.createElement('p');
          note.className = 'vs3-empty';
          note.textContent = FS.SHADOW_NOTE;
          host.appendChild(note);
        }
      } else if (FS && ShadowsMod && !toneLawIsLive && FS.SHADOW_LAYERS_NOTE) {
        const note = document.createElement('p');
        note.className = 'vs3-empty';
        note.textContent = FS.SHADOW_LAYERS_NOTE;
        host.appendChild(note);
      }

      // Unit D (stroke-fill handoff item D) — shadows falling on OTHER
      // objects' own surfaces (per-sample Regions.combinedIntensity shadow
      // term, Scene3D.ShadowReceive). Off by default (params.js DEFAULT_
      // SHADOW.shadowReceiveOnObjects) — it is O(objects^2) per frame (every
      // object tests every other as a candidate occluder), so the (i) note
      // below warns about render cost before a user opts in. Same click-
      // driven (i) affordance as the Fill Style row above.
      const recvRow = document.createElement('div');
      recvRow.className = 'vs3-row';
      const recvLbl = document.createElement('label');
      recvLbl.className = 'vs3-lbl';
      recvLbl.textContent = (Vectura.SCENE_RECEIVE_ON_OBJECTS || {}).label || 'Objects receive shadows';
      recvRow.appendChild(recvLbl);
      const recvHost = document.createElement('div');
      recvHost.className = 'vs3-ctl';
      recvRow.appendChild(recvHost);
      host.appendChild(recvRow);
      comps.push(UI.SegCtrl(recvHost, {
        options: [{ value: 'off', label: 'Off' }, { value: 'on', label: 'On' }],
        value: s.shadowReceiveOnObjects ? 'on' : 'off',
        ariaLabel: (Vectura.SCENE_RECEIVE_ON_OBJECTS || {}).aria || 'Objects receive shadows from other objects',
        onChange: (v) => { commit(() => { ensureShadow().shadowReceiveOnObjects = v === 'on'; }); },
      }));
      buildLawInfoAffordance(recvRow, [
        { text: (Vectura.SCENE_RECEIVE_ON_OBJECTS || {}).note || 'Default for objects set to Auto. Shadowed areas get denser in each object’s own fill style. Adds render time with many objects.' },
      ], 'About Objects receive shadows');

      // Follow light — shadows.js derives the hatch bearing from the light travel
      // direction when this is on, which makes the manual Angle below INERT. Show
      // the toggle FIRST and replace Angle with a note while it is on, so the
      // panel never presents a control that cannot bite.
      const followRow = document.createElement('div');
      followRow.className = 'vs3-row';
      const followLbl = document.createElement('label');
      followLbl.className = 'vs3-lbl';
      followLbl.textContent = 'Follow light';
      followRow.appendChild(followLbl);
      const followHost = document.createElement('div');
      followHost.className = 'vs3-ctl';
      followRow.appendChild(followHost);
      host.appendChild(followRow);
      comps.push(UI.SegCtrl(followHost, {
        options: [{ value: 'off', label: 'Off' }, { value: 'on', label: 'On' }],
        value: s.shadowAngleFollowsLight ? 'on' : 'off',
        ariaLabel: 'Shadow fill angle follows the light bearing',
        onChange: (v) => { commit(() => { ensureShadow().shadowAngleFollowsLight = v === 'on'; }); renderShadow(); },
      }));

      // Angle — the bearing of the FILL LINES drawn inside the shadow region.
      // It restyles the shadow; it does NOT move it (aiming the sun is the
      // light's job — see the Sun child layer, the on-canvas light gizmo, or
      // dragging the shadow itself).
      if (s.shadowAngleFollowsLight) {
        const note = document.createElement('p');
        note.className = 'vs3-empty';
        note.textContent = 'Angle is derived from the light bearing.';
        host.appendChild(note);
      } else {
        sliderRow(host, comps, 'Angle', {
          value: Number.isFinite(s.shadowAngle) ? s.shadowAngle : 45,
          min: 0, max: 360, step: 1, defaultValue: 45,
          ariaLabel: 'Shadow fill angle (degrees)',
          ...liveSlider((v) => { ensureShadow().shadowAngle = Math.round(v); }),
        });
      }

      // Density (1..100 → hatch spacing; 50 == the legacy coverage 0.5).
      sliderRow(host, comps, 'Density', {
        value: Number.isFinite(s.shadowDensity) ? s.shadowDensity : 50,
        min: 1, max: 100, step: 1, defaultValue: 50,
        ariaLabel: 'Shadow density',
        ...liveSlider((v) => { ensureShadow().shadowDensity = Math.round(v); }),
      });

      // U3 — Tone depth (shadowToneDepth, engine-read since fs-z2 but never
      // offered): how strongly the flat shadow darkens toward the contact
      // point, borrowing the object's tone ladder (0 = even shadow). Only the
      // flat build reads it — removed under Layers / an area light (the same
      // gate as the Fill Style row above) and under No Tone (forced to 0).
      if (toneLawIsLive && s.shadowToneLaw !== 'none') {
        const tdRow = sliderRow(host, comps, 'Tone depth', {
          value: Number.isFinite(s.shadowToneDepth) ? s.shadowToneDepth : 0.75,
          min: 0, max: 1, step: 0.05, defaultValue: 0.75,
          ariaLabel: 'Shadow tone depth',
          ...liveSlider((v) => { ensureShadow().shadowToneDepth = Math.round(v * 100) / 100; }),
        });
        if (tdRow) tdRow.setAttribute('title', 'How much darker the shadow gets near the object. 0 draws an even shadow.');
      }

      // Pen (Inherit = the caster's pen).
      const penRow = document.createElement('div');
      penRow.className = 'vs3-row';
      const penLbl = document.createElement('label');
      penLbl.className = 'vs3-lbl';
      penLbl.textContent = 'Pen';
      penRow.appendChild(penLbl);
      const penHost = document.createElement('div');
      penHost.className = 'vs3-ctl';
      penRow.appendChild(penHost);
      host.appendChild(penRow);
      comps.push(UI.Select(penHost, {
        options: [{ value: '', label: penInheritLabel() }].concat(pens.map((pn) => ({ value: pn.id, label: pn.name || pn.id }))),
        value: s.shadowPenId || '',
        ariaLabel: 'Shadow pen (Inherit = caster pen)',
        onChange: (v) => { commit(() => { ensureShadow().shadowPenId = v || null; }); },
      }));

      // Line type (solid / dashed / dotted / dash-dot).
      const ltRow = document.createElement('div');
      ltRow.className = 'vs3-row';
      const ltLbl = document.createElement('label');
      ltLbl.className = 'vs3-lbl';
      ltLbl.textContent = 'Line';
      ltRow.appendChild(ltLbl);
      const ltHost = document.createElement('div');
      ltHost.className = 'vs3-ctl';
      ltRow.appendChild(ltHost);
      host.appendChild(ltRow);
      comps.push(UI.Select(ltHost, {
        options: LINE_TYPE_OPTIONS,
        value: s.shadowLineType || 'solid',
        ariaLabel: 'Shadow line type',
        onChange: (v) => { commit(() => { ensureShadow().shadowLineType = v; }); },
      }));

      // Layers — penumbra build-up (nested inset rings, densest core).
      const layRow = document.createElement('div');
      layRow.className = 'vs3-row';
      const layLbl = document.createElement('label');
      layLbl.className = 'vs3-lbl';
      layLbl.textContent = 'Layers';
      layRow.appendChild(layLbl);
      const layHost = document.createElement('div');
      layHost.className = 'vs3-ctl';
      layRow.appendChild(layHost);
      host.appendChild(layRow);
      // U5 (R3-9): ONE Off / 2 / 3 / 4 row — the same encoding the context bar and the
      // Tone Bands row already use — over the two stored keys (shadowLayers on/off +
      // shadowLayerCount), which are unchanged.
      comps.push(UI.SegCtrl(layHost, {
        options: [{ value: 'off', label: 'Off' }, { value: '2', label: '2' }, { value: '3', label: '3' }, { value: '4', label: '4' }],
        value: s.shadowLayers ? String([2, 3, 4].includes(s.shadowLayerCount) ? s.shadowLayerCount : 3) : 'off',
        ariaLabel: 'Layered penumbra shadow (Off or layer count)',
        onChange: (v) => {
          commit(() => {
            const sh = ensureShadow();
            if (v === 'off') sh.shadowLayers = false;
            else { sh.shadowLayers = true; sh.shadowLayerCount = parseInt(v, 10) || 3; }
          });
          renderShadow();
        },
      }));

      // Softness only bites when layered — shown then to keep the inspector focused.
      if (s.shadowLayers) {
        // "Softness", not "Falloff". The `shadowFalloff` key began life as a
        // per-layer DENSITY DROP and was repurposed to drive PENUMBRA SOFTNESS
        // (how far the dark umbra core extends down the throw), so the old
        // label described behaviour the slider no longer has. Label-only rename
        // — the stored key, range and default are deliberately unchanged.
        sliderRow(host, comps, 'Softness', {
          value: Number.isFinite(s.shadowFalloff) ? s.shadowFalloff : 0.5,
          min: 0.2, max: 1, step: 0.05, defaultValue: 0.5,
          ariaLabel: 'Shadow penumbra softness',
          ...liveSlider((v) => { ensureShadow().shadowFalloff = Math.round(v * 100) / 100; }),
        });
      }
    };

    // RC1 — the always-mounted Shadow section. Independent of the light rows (a
    // scene tree has none in this panel), so the shadow line style / pen / fill
    // angle / density are reachable on a tree AND a monolith.
    const renderShadow = () => {
      if (!shadowHost) return;
      destroyComps(shadowComps);
      shadowHost.textContent = '';
      renderShadowControls(shadowHost, shadowComps);
    };

    // Light inspector — type-aware. Directional: azimuth / elevation. Point/spot:
    // world position (+ range, + spot cone/target). Ambient: intensity only.
    // Every type also gets intensity, cast-shadows (non-ambient), and Reset. Live
    // callbacks re-fetch the light by id so they stay bound across regens.
    const renderLightInspector = (light) => {
      if (!light) {
        const empty = document.createElement('p');
        empty.className = 'vs3-empty';
        empty.textContent = 'Select a light in the scene tree.';
        inspectorHost.appendChild(empty);
        return;
      }
      const lid = light.id;
      const isAmbient = light.type === 'ambient';
      const isPoint = light.type === 'point';
      const isSpot = light.type === 'spot';
      const isArea = light.type === 'area';
      const isDir = !isAmbient && !isPoint && !isSpot && !isArea;
      const note = document.createElement('p');
      note.className = 'vs3-empty';
      note.textContent = isAmbient
        ? 'Ambient — a constant fill that lifts the shadowed side. Does not cast shadows.'
        : (isDir
          ? 'Sun — drag the on-canvas gizmo (or a shadow) to aim it, or use the controls below.'
          : (isArea
            ? 'Area — a soft light: bigger size + more samples = softer shading and shadows. Drag the on-canvas gizmo to move it.'
            : 'Positional light — drag the on-canvas 3-axis gizmo to move it, or use the controls below.'));
      inspectorHost.appendChild(note);
      if (isDir) {
        // H3 — compact read-only front/behind readout, kept live by refreshLightFacing (slider apply + any panel input).
        const facingEl = document.createElement('p');
        facingEl.className = 'vs3-lawnote is-info vs3-light-facing';
        facingEl.dataset.control = 'lightFacing';
        const refreshLightFacing = () => {
          const lt = lightById(lid) || light;
          const f = lightFacing(lt, params.camera);
          if (!f) { facingEl.hidden = true; return; }
          facingEl.hidden = false;
          facingEl.dataset.facing = f;
          facingEl.textContent = LIGHT_FACING_TEXT[f];
          facingEl.setAttribute('aria-label', `${LIGHT_FACING_TEXT[f]} (relative to the camera)`);
        };
        refreshLightFacing();
        inspectorHost.appendChild(facingEl);
        const onAnyEdit = () => {
          if (!facingEl.isConnected) { document.removeEventListener('input', onAnyEdit, true); document.removeEventListener('pointerup', onAnyEdit, true); document.removeEventListener('pointercancel', onAnyEdit, true); return; }
          refreshLightFacing();
        };
        document.addEventListener('input', onAnyEdit, true);
        document.addEventListener('pointerup', onAnyEdit, true);
        document.addEventListener('pointercancel', onAnyEdit, true); // a cancelled touch drag can still have moved the light gizmo
        sliderRow(inspectorHost, inspectorComps, 'Azimuth', {
          value: Number.isFinite(light.azimuth) ? light.azimuth : 330,
          min: 0, max: 360, step: 1, defaultValue: 330,
          ariaLabel: 'Light azimuth (degrees)',
          ...liveSlider((v) => { const lt = lightById(lid); if (lt) lt.azimuth = Math.round(v); refreshLightFacing(); }),
        });
        sliderRow(inspectorHost, inspectorComps, 'Elevation', {
          value: Number.isFinite(light.elevation) ? light.elevation : 40,
          min: 0, max: 90, step: 1, defaultValue: 40,
          ariaLabel: 'Light elevation (degrees)',
          ...liveSlider((v) => { const lt = lightById(lid); if (lt) lt.elevation = Math.round(v); refreshLightFacing(); }),
        });
      }
      if (isPoint || isSpot || isArea) {
        vec3Rows(lid, 'position', 'Position', { x: 120, y: 200, z: 120 });
      }
      if (isPoint || isSpot) {
        sliderRow(inspectorHost, inspectorComps, 'Range', {
          value: Number.isFinite(light.range) ? light.range : 400,
          min: 0, max: 1000, step: 5, defaultValue: 400,
          ariaLabel: 'Light range (0 = infinite)',
          ...RANGE_PROPS,
          ...liveSlider((v) => { const lt = lightById(lid); if (lt) lt.range = Math.round(v); }),
        });
      }
      if (isArea) {
        sliderRow(inspectorHost, inspectorComps, 'Size', {
          value: Number.isFinite(light.size) ? light.size : 120,
          min: 10, max: 600, step: 5, defaultValue: 120,
          ariaLabel: 'Area light size',
          ...liveSlider((v) => { const lt = lightById(lid); if (lt) lt.size = Math.round(v); }),
        });
        sliderRow(inspectorHost, inspectorComps, 'Samples', {
          value: Number.isFinite(light.samples) ? light.samples : 6,
          min: 2, max: 16, step: 1, defaultValue: 6,
          ariaLabel: 'Area light samples',
          ...liveSlider((v) => { const lt = lightById(lid); if (lt) lt.samples = Math.round(v); }),
        });
      }
      if (isSpot) {
        sliderRow(inspectorHost, inspectorComps, 'Cone angle', {
          value: Number.isFinite(light.coneAngle) ? light.coneAngle : 30,
          min: 1, max: 89, step: 1, defaultValue: 30,
          ariaLabel: 'Spot cone angle (degrees)',
          ...liveSlider((v) => { const lt = lightById(lid); if (lt) lt.coneAngle = Math.round(v); }),
        });
        sliderRow(inspectorHost, inspectorComps, 'Penumbra', {
          value: Number.isFinite(light.penumbra) ? light.penumbra : 8,
          min: 0, max: 45, step: 1, defaultValue: 8,
          ariaLabel: 'Spot penumbra (degrees)',
          ...liveSlider((v) => { const lt = lightById(lid); if (lt) lt.penumbra = Math.round(v); }),
        });
        vec3Rows(lid, 'target', 'Target', { x: 0, y: 0, z: 0 });
      }
      sliderRow(inspectorHost, inspectorComps, 'Intensity', {
        value: Number.isFinite(light.intensity) ? light.intensity : (isAmbient ? 0.3 : 1),
        min: 0, max: LIGHT_INTENSITY_MAX, step: 0.05,
        defaultValue: isAmbient ? 0.3 : 1,
        ariaLabel: 'Light intensity',
        ...liveSlider((v) => { const lt = lightById(lid); if (lt) lt.intensity = Math.round(v * 100) / 100; }),
      });
      if (!isAmbient) {
        const row = document.createElement('div');
        row.className = 'vs3-row';
        const lbl = document.createElement('label');
        lbl.className = 'vs3-lbl';
        lbl.textContent = 'Cast shadows';
        row.appendChild(lbl);
        const ctlHost = document.createElement('div');
        ctlHost.className = 'vs3-ctl';
        row.appendChild(ctlHost);
        inspectorHost.appendChild(row);
        inspectorComps.push(UI.SegCtrl(ctlHost, {
          options: [{ value: 'on', label: 'On' }, { value: 'off', label: 'Off' }],
          value: light.castShadows === false ? 'off' : 'on',
          ariaLabel: 'Cast shadows',
          onChange: (v) => {
            commit(() => { const lt = lightById(lid); if (lt) lt.castShadows = v === 'on'; });
            renderTree();
            renderInspector();
          },
        }));
        // Scene-level shadow tuning used to render here, reachable only after a
        // light row was selected. It now lives in its own always-mounted Shadow
        // section on the Scene page (RC1) — the light keeps only cast on/off,
        // which really is a light property.
      }
      // Reset to factory default (not for ambient — it has no positional/aim
      // default worth a button).
      if (!isAmbient) {
        const resetRow = document.createElement('div');
        resetRow.className = 'vs3-row vs3-light-reset-row';
        const resetBtn = document.createElement('button');
        resetBtn.type = 'button';
        resetBtn.className = 'vs3-light-reset';
        resetBtn.textContent = 'Reset light';
        resetBtn.title = isDir ? 'Restore azimuth 330° / elevation 40°' : 'Restore default position';
        resetBtn.addEventListener('click', () => resetLight(lid));
        resetRow.appendChild(resetBtn);
        inspectorHost.appendChild(resetRow);
      }
    };

    const renderInspector = () => {
      if (!inspectorHost) return;
      destroyComps(inspectorComps);
      inspectorHost.textContent = '';
      if (sel.objectId && sel.objectId.indexOf('light:') === 0) {
        renderLightInspector(lightById(sel.objectId.slice('light:'.length)));
        return;
      }
      if (sel.objectId === 'light') { // legacy selection → first light
        renderLightInspector(getLights()[0] || null);
        return;
      }
      if (sel.objectId === 'ground') {
        const note = document.createElement('p');
        note.className = 'vs3-empty';
        note.textContent = 'Ground plane — style it from the Style tab (pen, hatch, wireframe).';
        inspectorHost.appendChild(note);
        if (!params.ground || typeof params.ground !== 'object') params.ground = { enabled: true };
        const gRecvHost = document.createElement('div');
        inspectorHost.appendChild(gRecvHost);
        const gRecvCtl = labeledRow(gRecvHost, 'Takes shadow');
        setRowHelp(gRecvCtl, RECEIVE_GROUND_HELP);
        inspectorComps.push(UI.SegCtrl(gRecvCtl, {
          options: [{ value: 'on', label: 'On' }, { value: 'off', label: 'Off' }],
          value: params.ground.receiveShadows === false ? 'off' : 'on',
          ariaLabel: 'Ground receives shadows',
          onChange: (v) => { commit(() => { writeGroundReceive(params.ground, v); }); },
        }));
        groundSizeControls(inspectorHost, inspectorComps, params.ground, { commit, liveSlider }, () => {
          const engine = ui.app && ui.app.engine;
          const Pm = P3();
          if (!engine || !Pm) return null;
          return {
            params: Pm.normalizeParams({ camera: params.camera, ground: params.ground }),
            bounds: engine.getBounds ? engine.getBounds() : engine.currentProfile,
          };
        });
        return;
      }
      const obj = sel.objectId ? getObject(sel.objectId) : null;
      if (!obj) {
        const empty = document.createElement('p');
        empty.className = 'vs3-empty';
        empty.textContent = 'Select an object in the scene tree to edit it.';
        inspectorHost.appendChild(empty);
        return;
      }
      if (!obj.transform || typeof obj.transform !== 'object') {
        obj.transform = { x: 0, y: 0, z: 0, yaw: 0, pitch: 0, roll: 0, scale: 1 };
      }
      const t = obj.transform;

      // Name
      const nameRow = document.createElement('div');
      nameRow.className = 'vs3-row';
      const nameLbl = document.createElement('label');
      nameLbl.className = 'vs3-lbl';
      nameLbl.textContent = 'Name';
      nameRow.appendChild(nameLbl);
      const nameInput = document.createElement('input');
      nameInput.type = 'text';
      nameInput.className = 'vs3-name-input';
      nameInput.value = obj.name || '';
      nameInput.setAttribute('aria-label', 'Object name');
      nameInput.addEventListener('change', () => {
        const next = nameInput.value.trim();
        if (next && next !== obj.name) {
          commit(() => { obj.name = next; });
          renderTree();
        } else {
          nameInput.value = obj.name || '';
        }
      });
      nameRow.appendChild(nameInput);
      inspectorHost.appendChild(nameRow);

      // Role (CSG): Solid or Hole. A hole subtracts inside a boolean group; an
      // ungrouped hole is inert (renders solid). When set to Hole a "Cut into"
      // picker points it at a solid, creating/reusing a subtract group.
      const roleRow = document.createElement('div');
      roleRow.className = 'vs3-row';
      const roleLbl = document.createElement('label');
      roleLbl.className = 'vs3-lbl';
      roleLbl.textContent = 'Role';
      roleRow.appendChild(roleLbl);
      const roleHost = document.createElement('div');
      roleHost.className = 'vs3-ctl';
      roleRow.appendChild(roleHost);
      inspectorHost.appendChild(roleRow);
      inspectorComps.push(UI.SegCtrl(roleHost, {
        options: [{ value: 'solid', label: 'Solid' }, { value: 'hole', label: 'Hole' }],
        value: obj.role === 'hole' ? 'hole' : 'solid',
        ariaLabel: 'CSG role (solid or hole)',
        onChange: (v) => {
          commit(() => {
            obj.role = v;
            if (v !== 'hole') removeObjFromGroups(obj.id); // solids never subtract
          });
          renderTree();
          renderInspector();
        },
      }));

      if (obj.role === 'hole') {
        const solids = params.objects.filter((o) => o && o.id !== obj.id && (o.role || 'solid') !== 'hole');
        const cutRow = document.createElement('div');
        cutRow.className = 'vs3-row';
        const cutLbl = document.createElement('label');
        cutLbl.className = 'vs3-lbl';
        cutLbl.textContent = 'Cut into';
        cutRow.appendChild(cutLbl);
        const cutHost = document.createElement('div');
        cutHost.className = 'vs3-ctl';
        cutRow.appendChild(cutHost);
        inspectorHost.appendChild(cutRow);
        inspectorComps.push(UI.Select(cutHost, {
          options: [{ value: '', label: '— None (inert) —' }]
            .concat(solids.map((o) => ({ value: o.id, label: o.name || o.id }))),
          value: holeTargetOf(obj.id),
          ariaLabel: 'Subtract this hole into a solid',
          onChange: (v) => subtractInto(obj.id, v),
        }));
      }

      // Everything below the identity rows (Geometry, Border lines, Transform,
      // Appearance incl. Emissive) is the SAME shared builder the Object 3D leaf
      // uses, so the two surfaces always render identical rows.
      renderObjectRows({
        host: inspectorHost, comps: inspectorComps, obj, commit, liveSlider,
        rerender: renderInspector, sceneParams: params,
        onVisibility: () => renderTree(),
      });
    };

    // ── Style tab (CONTRACT C editor) ───────────────────────────────────────
    const currentStyleScope = () => {
      if (sel.mode === 'face' && sel.faceKey) {
        const slash = sel.faceKey.indexOf('/');
        return {
          scope: 'face',
          key: sel.faceKey,
          target: { objectId: sel.faceKey.slice(0, slash), faceId: sel.faceKey.slice(slash + 1) },
        };
      }
      if (sel.objectId) {
        return { scope: 'object', key: sel.objectId, target: { objectId: sel.objectId } };
      }
      return { scope: 'scene', key: null, target: {} };
    };

    // U12 D1/D2 — the object (or face's owning object) the CURRENT scope
    // edits, so the Fill Style picker can gate reachability by ITS primitive.
    // Scene scope has no single object (may cover many shapes) — returns
    // undefined there, and `SCENE_FILL_STYLES.isReachableOn` fails OPEN
    // (treats everything as reachable) on an undefined primitiveMode.
    const scopePrimitiveMode = (scope) => {
      if (scope.scope === 'scene') return undefined;
      const obj = getObject(scope.target.objectId);
      return obj ? obj.primitive : undefined;
    };
    // Only meaningful when scopePrimitiveMode(scope) === 'solid' — see
    // SCENE_FILL_STYLES.isCapLimited for why solid needs a second signal.
    const scopeSolidType = (scope) => {
      if (scope.scope === 'scene') return undefined;
      const obj = getObject(scope.target.objectId);
      return obj && obj.params ? obj.params.solidType : undefined;
    };
    // Only meaningful when scopeSolidType(scope) === 'importedMesh' (W-28b) —
    // see importedMeshTotalFaces above.
    const scopeTotalFaces = (scope) => {
      if (scope.scope === 'scene') return undefined;
      const obj = getObject(scope.target.objectId);
      return importedMeshTotalFaces(obj && obj.params);
    };

    const scopeDisplayName = (scope) => {
      if (scope.scope === 'scene') return 'Scene';
      const obj = getObject(scope.target.objectId);
      const objName = obj ? (obj.name || obj.id) : scope.target.objectId;
      if (scope.scope === 'face') return `${objName} · ${scope.target.faceId}`;
      return objName;
    };

    const renderStyleImpl = () => {
      if (!styleHost) return;
      destroyComps(styleComps);
      styleHost.textContent = '';

      if (!SC) {
        const warn = document.createElement('p');
        warn.className = 'vs3-empty';
        warn.textContent = 'Style cascade module not loaded.';
        styleHost.appendChild(warn);
        return;
      }

      const scope = currentStyleScope();
      const table = ensureStyleTable();
      const resolved = SC.resolve(table, scope.target);
      const setHere = resolved.provenance.scope === scope.scope;

      // Scope line
      const scopeLine = document.createElement('div');
      scopeLine.className = 'vs3-style-scope';
      scopeLine.textContent = `Editing: ${scopeDisplayName(scope)}`;
      styleHost.appendChild(scopeLine);

      // Provenance chip
      const chip = document.createElement('div');
      chip.className = 'vs3-prov-chip';
      chip.classList.toggle('is-inherited', !setHere);
      const chipText = document.createElement('span');
      chipText.className = 'vs3-prov-text';
      chipText.textContent = `Styled by: ${cap(resolved.provenance.scope)}`;
      chip.appendChild(chipText);
      if (setHere && scope.scope !== 'scene') {
        const clearBtn = document.createElement('button');
        clearBtn.type = 'button';
        clearBtn.className = 'vs3-prov-clear';
        clearBtn.title = 'Clear this override (inherit from broader scope)';
        clearBtn.setAttribute('aria-label', 'Clear style override');
        clearBtn.textContent = '✕';
        clearBtn.addEventListener('click', () => {
          commit(() => { SC.clearStyle(ensureStyleTable(), scope.scope, scope.key); });
          renderStyle();
        });
        chip.appendChild(clearBtn);
      }
      styleHost.appendChild(chip);

      // Whole-style commit at the CURRENT scope (CONTRACT C: no field merge —
      // every edit writes the full resolved style with the edited field).
      const commitStyle = (patch) => {
        const style = {
          penId: resolved.penId,
          mapper: resolved.mapper,
          params: clone(resolved.params || {}),
        };
        Object.keys(patch).forEach((k) => { style[k] = patch[k]; });
        commit(() => { SC.setStyle(ensureStyleTable(), scope.scope, scope.key, style); });
        renderStyle();
      };

      // Pen
      const penRow = document.createElement('div');
      penRow.className = 'vs3-row';
      const penLbl = document.createElement('label');
      penLbl.className = 'vs3-lbl';
      penLbl.textContent = 'Pen';
      penRow.appendChild(penLbl);
      const penHost = document.createElement('div');
      penHost.className = 'vs3-ctl';
      penRow.appendChild(penHost);
      styleHost.appendChild(penRow);
      const pens = (Vectura.SETTINGS && Array.isArray(Vectura.SETTINGS.pens)) ? Vectura.SETTINGS.pens : [];
      styleComps.push(UI.Select(penHost, {
        options: [{ value: '', label: penInheritLabel() }].concat(
          pens.map((p) => ({ value: p.id, label: p.name || p.id })),
        ),
        value: resolved.penId || '',
        ariaLabel: 'Style pen',
        onChange: (v) => commitStyle({ penId: v || null }),
      }));

      // Mapper
      const mapRow = document.createElement('div');
      mapRow.className = 'vs3-row';
      const mapLbl = document.createElement('label');
      mapLbl.className = 'vs3-lbl';
      // U9 — this dropdown picks the KIND of fill; the Fill Style row it seeds
      // picks the tone law that kind is drawn with. Named to match the ctxbar.
      mapLbl.textContent = 'Type';
      mapRow.appendChild(mapLbl);
      const mapHost = document.createElement('div');
      mapHost.className = 'vs3-ctl';
      mapRow.appendChild(mapHost);
      styleHost.appendChild(mapRow);
      const mainTypeSelect = UI.Select(mapHost, {
        options: typeOptionsFor(resolved.params),
        value: resolved.mapper || 'none',
        ariaLabel: 'Style mapper',
        onChange: (v) => commitStyle({ mapper: v, params: mapperDefaults(v, resolved.params) }),
      });
      styleComps.push(mainTypeSelect);
      attachSelectArrowStep(selectElOf(mainTypeSelect));

      // ── Mapper-specific controls (Phase 2) — driven by the MAPPER_CONTROLS
      // descriptor table, one control per descriptor, wired to the whole-style
      // commit path (CONTRACT C, one undo per gesture). This is the single home
      // for every mapper's OWN params (density/angle/family/spiral/stipple/edge
      // classes); the shared Line block + x-ray block follow.
      const labeledHost = (label) => {
        const row = document.createElement('div');
        row.className = 'vs3-row';
        const lbl = document.createElement('label');
        lbl.className = 'vs3-lbl';
        lbl.textContent = label;
        row.appendChild(lbl);
        const host = document.createElement('div');
        host.className = 'vs3-ctl';
        row.appendChild(host);
        styleHost.appendChild(row);
        return host;
      };
      // U3 — every mapper row, the Line block and the Highlight / X-ray
      // blocks render through the SHARED module-level renderers (also mounted
      // by the Object 3D leaf panel), wired here to the whole-style commit at
      // the CURRENT scope (CONTRACT C, one undo per gesture). `gate` carries
      // the measured reachability rules (CONTROL_GATES).
      const gate = styleGateCtx(scopePrimitiveMode(scope), resolved.mapper, resolved.params || {}, { levelS: levelSOf(layer) });
      const shared = {
        host: styleHost,
        comps: styleComps,
        row: labeledHost,
        sp: resolved.params || {},
        ctx: gate,
        pens,
        header: false,
        write: (key, val) => commitStyle({ params: { ...clone(resolved.params || {}), [key]: val } }),
        // U5 — several keys at once; an `undefined` value removes the (retired) key.
        writeMany: (patch) => {
          const next = { ...clone(resolved.params || {}), ...patch };
          Object.keys(patch).forEach((k) => { if (patch[k] === undefined) delete next[k]; });
          commitStyle({ params: next });
        },
        setMapper: (mapper, patch) => commitStyle({ mapper, params: { ...clone(resolved.params || {}), ...(patch || {}) } }),
        remove: (key) => {
          const next = clone(resolved.params || {});
          delete next[key];
          commitStyle({ params: next });
        },
        // U9 — the Fill Style (tone law) picker. `write` routes through
        // commitStyle, a whole-style write AT THE CURRENT SCOPE.
        lawpick: (d, raw) => {
          fillStyleControls(styleHost, styleComps, {
            row: labeledHost,
            value: typeof raw === 'string' ? raw : d.default,
            write: (v) => commitStyle({ params: { ...clone(resolved.params || {}), toneLaw: v } }),
            writeStyleParams: (patch) => commitStyle({ params: { ...clone(resolved.params || {}), ...patch } }),
            paramsBag: resolved.params || {},
            rerender: renderStyle,
            layerParams: params,
            commit,
            primitiveMode: scopePrimitiveMode(scope),
            solidType: scopeSolidType(scope),
            totalFaces: scopeTotalFaces(scope),
            mapper: resolved.mapper,
          });
        },
      };
      renderMapperRows(shared, null);

      // ── Shared line treatment (Phase 1.1) — every fill mapper.
      renderLineRows(shared);

      // ── Fill lines — the INTERNAL fill output of curved geometry (Curves /
      // Smoothing / Simplify / Fidelity). The other half of the split: the
      // Object tab's "Border lines" group owns the silhouette, this owns the
      // hatching, and neither touches the other's ink. Writes style.params
      // through the same whole-style commit as every other field here, so the
      // scene → object → face cascade carries it — no new scoping model.
      //
      // At SCENE scope the group is offered when the scene actually holds
      // curved geometry (inline objects, or the assembled tree the engine
      // published); a wholly faceted scene has nothing for it to bind to, so
      // the rows are absent rather than present-and-inert.
      const sceneObjects = () => {
        const assembled = layer._sceneAssembled;
        const fromTree = assembled && Array.isArray(assembled.objects) ? assembled.objects : null;
        if (fromTree && fromTree.length) return fromTree;
        return Array.isArray(params.objects) ? params.objects : [];
      };
      const fillScopePrimitive = () => {
        if (scope.scope === 'scene') {
          const hit = sceneObjects().find((o) => o && curvesApplyTo(o.primitive));
          return hit ? hit.primitive : null;
        }
        const o = getObject(scope.target.objectId)
          || sceneObjects().find((x) => x && x.id === scope.target.objectId);
        return o ? o.primitive : null;
      };
      fillLineControls(styleHost, styleComps, {
        primitive: fillScopePrimitive(),
        mapper: resolved.mapper,
        params: resolved.params || {},
        write: (key, value) => commitStyle({ params: { ...clone(resolved.params || {}), [key]: value } }),
        mkRow: labeledHost,
      });

      // ── Border (I6) — per-object silhouette outline. Object scope only.
      // Writes obj.border.* directly (a per-object field, not style.params),
      // mirroring the ctxbar Style flyout. Enable reveals Weight + Pen. Lives in
      // the main Style controls (moved here from the Highlight surface).
      if (scope.scope === 'object' && getObject(scope.target.objectId)) {
        const border = (getObject(scope.target.objectId) || {}).border || {};
        const writeBorder = (key, value) => {
          commit(() => {
            const o = getObject(scope.target.objectId);
            if (!o.border || typeof o.border !== 'object') o.border = {};
            o.border[key] = value;
          });
        };

        const bHdr = document.createElement('div');
        bHdr.className = 'vs3-hl-hdr';
        bHdr.textContent = 'Border';
        styleHost.appendChild(bHdr);

        styleComps.push(UI.SegCtrl(labeledHost('Border'), {
          options: [{ value: 'off', label: 'Off' }, { value: 'on', label: 'On' }],
          value: border.enabled ? 'on' : 'off',
          ariaLabel: 'Silhouette border',
          onChange: (v) => { writeBorder('enabled', v === 'on'); renderStyle(); },
        }));

        if (border.enabled) {
          sliderRow(styleHost, styleComps, 'Weight', {
            value: Number.isFinite(border.strength) ? border.strength : 1,
            min: 0.25, max: 4, step: 0.05,
            defaultValue: 1,
            ariaLabel: 'Border strength',
            onCommit: (v) => writeBorder('strength', v),
          });
          // fs-c3-panel Job 3(b) — Offset beside Weight. mm, negative = inward,
          // positive = outward; the geometry consumer for obj.border.offset
          // lands in a later wave (contract fixed: [-2, 2], step 0.05, default 0).
          sliderRow(styleHost, styleComps, 'Offset', {
            value: Number.isFinite(border.offset) ? border.offset : 0,
            min: -2, max: 2, step: 0.05,
            defaultValue: 0,
            ariaLabel: 'Border offset (mm)',
            onCommit: (v) => writeBorder('offset', v),
          });
          styleComps.push(UI.Select(labeledHost('Pen'), {
            options: [{ value: '', label: 'Edge pen' }].concat(
              pens.map((pn) => ({ value: pn.id, label: pn.name || pn.id })),
            ),
            value: border.penId || '',
            ariaLabel: 'Border pen',
            onChange: (v) => writeBorder('penId', v || null),
          }));
        }
      }

      // ── Highlight treatment (Phase 4) — every fill mapper (shared renderer;
      // PRH-027 gating for curved shapes lives in renderHighlightRows).
      renderHighlightRows(shared);

      // ── X-ray controls (Phase 6) — shown only when the selected OBJECT is set
      // to visibility:'xray' (the tree eye toggle is the on/off). Rendered by
      // the shared renderXrayRows (also mounted by the leaf panel). Under a
      // non-fill Type the header shows with a "needs a surface fill" note,
      // rows removed (mirrors the ctxbar X-ray flyout's needsFillHint).
      const xrayObj = getObject(scope.target.objectId);
      if (xrayObj && xrayObj.visibility === 'xray') renderXrayRows(shared);

      // ── Edge Styles (C-06) — SCENE-WIDE per-edge-class styling. Mounts on the
      // scene group (scope 'scene'). Each class carries its own pen / weight /
      // dash; `hidden` adds an occluded-edge Drop|Dash selector (Drop = today's
      // solid look, Dash = the x-ray see-through look, now available scene-wide
      // WITHOUT per-object x-ray). Writes params.edgeStyles directly (a scene
      // field, not a cascade style). Every default is a no-op ⇒ byte-identical.
      if (scope.scope === 'scene') {
        const EDGE_CLASSES = [
          { key: 'silhouette', label: 'Silhouette' },
          { key: 'crease', label: 'Crease' },
          { key: 'boundary', label: 'Boundary' },
          { key: 'interior', label: 'Interior' },
          { key: 'hidden', label: 'Hidden' },
        ];
        const DASH_OPTS = [
          { value: 'none', label: 'Solid' },
          { value: 'dashed', label: 'Dashed' },
          { value: 'dotted', label: 'Dotted' },
        ];
        const DASH_PATTERNS = { dashed: [3, 2], dotted: [0.6, 1.6] };
        const dashName = (arr) => {
          if (!Array.isArray(arr) || !arr.length) return 'none';
          return (arr.length === 2 && arr[0] <= 1) ? 'dotted' : 'dashed';
        };
        const readEdge = (cls) => {
          const table = (params.edgeStyles && typeof params.edgeStyles === 'object') ? params.edgeStyles : {};
          const es = (table[cls] && typeof table[cls] === 'object') ? table[cls] : {};
          return {
            pen: typeof es.pen === 'string' ? es.pen : null,
            weightMm: es.weightMm == null ? null : es.weightMm,
            dash: Array.isArray(es.dash) ? es.dash : null,
            hiddenTreatment: es.hiddenTreatment === 'dash' ? 'dash' : 'drop',
          };
        };
        const writeEdge = (cls, patch) => {
          commit(() => {
            if (!params.edgeStyles || typeof params.edgeStyles !== 'object') params.edgeStyles = {};
            const cur = (params.edgeStyles[cls] && typeof params.edgeStyles[cls] === 'object') ? params.edgeStyles[cls] : {};
            params.edgeStyles[cls] = { ...cur, ...patch };
          });
          renderStyle();
        };

        const esHdr = document.createElement('div');
        esHdr.className = 'vs3-hl-hdr';
        esHdr.textContent = 'Edge Styles';
        styleHost.appendChild(esHdr);

        EDGE_CLASSES.forEach(({ key, label }) => {
          const cur = readEdge(key);
          const clsHdr = document.createElement('div');
          clsHdr.className = 'vs3-edge-cls';
          clsHdr.textContent = label;
          styleHost.appendChild(clsHdr);

          styleComps.push(UI.Select(labeledHost('Pen'), {
            options: [{ value: '', label: penInheritLabel() }].concat(pens.map((pn) => ({ value: pn.id, label: pn.name || pn.id }))),
            value: cur.pen || '',
            ariaLabel: `${label} edge pen`,
            onChange: (v) => writeEdge(key, { pen: v || null }),
          }));

          sliderRow(styleHost, styleComps, 'Weight', {
            value: cur.weightMm == null ? 0 : cur.weightMm,
            ...EDGE_WEIGHT_SLIDER,
            ariaLabel: `${label} edge weight (0 = inherit)`,
            onCommit: (v) => writeEdge(key, { weightMm: v > 0 ? v : null }),
          });

          if (key === 'hidden') {
            styleComps.push(UI.Select(labeledHost('Occluded'), {
              options: HIDDEN_EDGE_OPTS,
              value: hiddenEdgeState(cur),
              ariaLabel: 'Hidden edge treatment and line type',
              onChange: (v) => writeEdge('hidden', hiddenEdgePatch(v)),
            }));
          } else {
            styleComps.push(UI.Select(labeledHost('Dash'), {
              options: DASH_OPTS,
              value: dashName(cur.dash),
              ariaLabel: `${label} edge dash`,
              onChange: (v) => writeEdge(key, { dash: DASH_PATTERNS[v] ? DASH_PATTERNS[v].slice() : null }),
            }));
          }
        });
      }
    };
    const renderStyle = () => withSelectFocusKept(styleHost, renderStyleImpl);

    // ── Tone-band editor (CONTRACT L3) ──────────────────────────────────────
    // Light-driven tone quantization: band count → thresholds → coverage
    // ladder, plus the specular hotspot. Writes params.tone; regions.js (2A)
    // reads it. Flat disables tone entirely (Phase-1 look).
    const BAND_OPTIONS = [
      { value: 'flat', label: 'Flat' },
      { value: '2', label: '2' },
      { value: '3', label: '3' },
      { value: '4', label: '4' },
    ];
    // U3 — every object fill in this scene, as a gate context (primitive /
    // Type / effective Fill Style). Reads the assembled tree when the engine
    // has composed it (a scene TREE keeps its objects on child layers), else
    // the monolith's own objects.
    const toneConsumers = () => {
      const assembled = layer._sceneAssembled;
      const objs = (assembled && Array.isArray(assembled.objects) && assembled.objects.length)
        ? assembled.objects : (Array.isArray(params.objects) ? params.objects : []);
      const table = (assembled && assembled.styleTable) || params.styleTable;
      if (!SC) return [];
      return objs.filter((o) => o && o.id).map((o) => {
        const r = SC.resolve(table, { objectId: o.id });
        return styleGateCtx(o.primitive, r.mapper, r.params || {});
      });
    };
    const renderTone = () => {
      if (!toneHost) return;
      destroyComps(toneComps);
      toneHost.textContent = '';
      const tone = ensureTone();
      const consumers = toneConsumers();

      const bandRow = document.createElement('div');
      bandRow.className = 'vs3-row';
      const bandLbl = document.createElement('label');
      bandLbl.className = 'vs3-lbl';
      bandLbl.textContent = 'Bands';
      bandRow.appendChild(bandLbl);
      const bandCtl = document.createElement('div');
      bandCtl.className = 'vs3-ctl';
      bandRow.appendChild(bandCtl);
      toneHost.appendChild(bandRow);
      buildLawInfoAffordance(bandRow, [
        { text: consumers.length && !consumers.some(toneLiveFor) ? TONE_NOTES.bandsNone : '', kind: 'faceted' },
        { text: TONE_NOTES.bands },
      ], 'Which fills read the tone bands');
      toneComps.push(UI.SegCtrl(bandCtl, {
        options: BAND_OPTIONS,
        value: tone.enabled === false ? 'flat' : String(tone.bands),
        ariaLabel: 'Tone bands',
        onChange: (v) => {
          commit(() => {
            const t = ensureTone();
            if (v === 'flat') {
              t.enabled = false;
              t.bands = 1;
            } else {
              const n = parseInt(v, 10);
              t.enabled = true;
              t.bands = n;
              t.thresholds = toneThresholdsFor(n);
              t.ladder = toneLadderFor(n);
            }
          });
          renderTone();
        },
      }));

      // A23 — Shading (how dark), the scene-wide darkness of the v2 tone curve. Disabled with its reason under the legacy model
      // (output stays byte-identical), under Flat, or when no object's Fill Style follows it.
      {
        const SH = (Vectura.SCENE3D_SURFACE_LOCK && Vectura.SCENE3D_SURFACE_LOCK.SHADE) || {};
        const shDef = Number.isFinite(SH.DEFAULT) ? SH.DEFAULT : 50;
        const shNote = tone.model !== 'v2' ? TONE_NOTES.shadingLegacy
          : ((tone.enabled === false || tone.bands < 2) ? TONE_NOTES.shadingFlat
            : (consumers.length && !consumers.some(shadingLiveFor) ? TONE_NOTES.shadingNone : ''));
        const shRow = sliderRow(toneHost, toneComps, 'Shading', {
          value: Number.isFinite(tone.darkness) ? tone.darkness : shDef,
          min: Number.isFinite(SH.MIN) ? SH.MIN : 0, max: Number.isFinite(SH.MAX) ? SH.MAX : 100, step: 1,
          defaultValue: shDef,
          ariaLabel: 'Shading darkness',
          ...liveSliderFull((v) => { if (!shNote) ensureTone().darkness = Math.round(v); }),
        });
        shRow.dataset.control = 'toneDarkness';
        if (shNote) markRowDisabled(shRow, shNote);
        else {
          shRow.setAttribute('title', TONE_NOTES.shading);
          buildLawInfoAffordance(shRow, [{ text: TONE_NOTES.shading }], 'What Shading does');
          // H3 — purely informational (not a warning): some live Fill Styles follow Shading only in the mid-tones.
          if (consumers.some((c) => shadingLiveFor(c) && MIDTONE_SHADING_LAWS.has(c.law))) {
            const infoNote = document.createElement('p');
            infoNote.className = 'vs3-lawnote is-info';
            infoNote.dataset.control = 'toneDarknessMidtones';
            infoNote.textContent = TONE_NOTES.shadingMidtones;
            shRow.insertAdjacentElement('afterend', infoNote);
          }
        }
      }

      if (tone.enabled === false || tone.bands < 2) {
        const note = document.createElement('p');
        note.className = 'vs3-empty';
        note.textContent = 'Flat shading — the sun tints nothing. Pick 2–4 bands for light-driven tone.';
        toneHost.appendChild(note);
        return;
      }

      // Threshold ladder — ascending intensity cut points (length bands-1).
      const thr = tone.thresholds;
      const defThresholds = toneThresholdsFor(tone.bands);
      thr.forEach((_, i) => {
        // Live preview clamps to neighbors every frame; the neighbor re-render
        // (renderTone) only runs on release so it can't tear down an active drag.
        const live = liveSliderFull((v) => {
          const t = ensureTone();
          const lo = i > 0 ? t.thresholds[i - 1] + 0.01 : 0.01;
          const hi = i < t.thresholds.length - 1 ? t.thresholds[i + 1] - 0.01 : 0.99;
          t.thresholds[i] = Math.min(Math.max(v, lo), hi);
        });
        sliderRow(toneHost, toneComps, `Threshold ${i + 1}`, {
          value: Number.isFinite(thr[i]) ? thr[i] : (i + 1) / tone.bands,
          min: 0.01, max: 0.99, step: 0.01,
          defaultValue: Number.isFinite(defThresholds[i]) ? defThresholds[i] : (i + 1) / tone.bands,
          ariaLabel: `Tone threshold ${i + 1}`,
          onChange: live.onChange,
          onCommit: (v) => { live.onCommit(v); renderTone(); },
        });
      });

      // Coverage ladder — plotted ink coverage per band, dark→light (length bands).
      const defLadder = toneLadderFor(tone.bands);
      tone.ladder.forEach((_, i) => {
        sliderRow(toneHost, toneComps, `Coverage ${i + 1}`, {
          value: Number.isFinite(tone.ladder[i]) ? tone.ladder[i] : (i + 0.5) / tone.bands,
          min: 0, max: 1, step: 0.01,
          defaultValue: Number.isFinite(defLadder[i]) ? defLadder[i] : (i + 0.5) / tone.bands,
          ariaLabel: `Tone coverage ${i + 1}`,
          ...liveSliderFull((v) => { ensureTone().ladder[i] = Math.min(Math.max(v, 0), 1); }),
        });
      });

      // Specular hotspot.
      const specRow = document.createElement('div');
      specRow.className = 'vs3-row';
      const specLbl = document.createElement('label');
      specLbl.className = 'vs3-lbl';
      specLbl.textContent = 'Specular';
      specRow.appendChild(specLbl);
      const specCtl = document.createElement('div');
      specCtl.className = 'vs3-ctl';
      specRow.appendChild(specCtl);
      toneHost.appendChild(specRow);
      // U3 — disabled (with its reason) when no object in the scene draws a
      // specular: PRH-027 keeps the curved specular stage off in the engine.
      // An empty / unknown object list fails open.
      const specularDead = consumers.length > 0 && !consumers.some(specularLiveFor);
      toneComps.push(UI.SegCtrl(specCtl, {
        options: [{ value: 'on', label: 'On' }, { value: 'off', label: 'Off' }],
        value: tone.specular.enabled === false ? 'off' : 'on',
        ariaLabel: 'Specular highlight',
        onChange: (v) => {
          if (specularDead) return;
          commit(() => { ensureTone().specular.enabled = v === 'on'; });
          renderTone();
        },
      }));
      if (specularDead) markRowDisabled(specRow, TONE_NOTES.specular);
      if (tone.specular.enabled !== false && !specularDead) {
        sliderRow(toneHost, toneComps, 'Highlight size', {
          value: Number.isFinite(tone.specular.size) ? tone.specular.size : 1,
          min: 0.2, max: 3, step: 0.1,
          defaultValue: 1,
          ariaLabel: 'Specular size',
          ...liveSliderFull((v) => { ensureTone().specular.size = v; }),
        });
      }
    };

    const renderBorder = () => {
      if (!borderHost) return;
      destroyComps(outputComps);
      borderHost.textContent = '';
      curveControls(borderHost, outputComps, params, { commit, liveSlider, rerender: renderBorder }, null);
    };

    // ── Scene tab · Camera ──────────────────────────────────────────────────
    const CAMERA_DEFAULTS = { projection: 'orthographic', yaw: -30, pitch: 20, roll: 0, zoom: 1, cameraDistance: 620, focalLength: 520 };
    const cameraNow = () => {
      const src = (params.camera && typeof params.camera === 'object') ? params.camera : {};
      const out = {};
      Object.keys(CAMERA_DEFAULTS).forEach((k) => {
        out[k] = (k === 'projection')
          ? (src.projection === 'perspective' ? 'perspective' : 'orthographic')
          : (Number.isFinite(src[k]) ? src[k] : CAMERA_DEFAULTS[k]);
      });
      return out;
    };
    const ensureCamera = () => {
      if (!params.camera || typeof params.camera !== 'object') params.camera = {};
      return params.camera;
    };
    let renderedCameraSig = '';
    const renderCamera = () => {
      if (!cameraHost) return;
      destroyComps(cameraComps);
      cameraHost.textContent = '';
      const cam = cameraNow();
      renderedCameraSig = JSON.stringify(cam);
      cameraComps.push(UI.SegCtrl(labeledRow(cameraHost, 'Projection'), {
        options: [{ value: 'orthographic', label: 'Orthographic' }, { value: 'perspective', label: 'Perspective' }],
        value: cam.projection,
        ariaLabel: 'Camera projection',
        onChange: (v) => { commit(() => { ensureCamera().projection = v; }); renderCamera(); },
      }));
      if (cam.projection === 'perspective') {
        const focalKit = liveSliderFull((n) => { ensureCamera().focalLength = Math.round(n); });
        sliderRow(cameraHost, cameraComps, 'Focal length', logScaleProps({
          min: 20, max: 4000, value: cam.focalLength, defaultValue: CAMERA_DEFAULTS.focalLength,
          ariaLabel: 'Camera focal length (larger is flatter)', fmt: (n) => String(Math.round(n)),
          onChange: focalKit.onChange, onCommit: focalKit.onCommit,
        }));
        sliderRow(cameraHost, cameraComps, 'Distance', {
          value: cam.cameraDistance, min: 0, max: 3000, step: 10, defaultValue: CAMERA_DEFAULTS.cameraDistance,
          ariaLabel: 'Camera distance',
          ...liveSliderFull((v) => { ensureCamera().cameraDistance = Math.round(v); }),
        });
      }
      const zoomKit = liveSliderFull((n) => { ensureCamera().zoom = Math.round(n * 1000) / 1000; });
      sliderRow(cameraHost, cameraComps, 'Zoom', logFactorProps({
        min: 0.05, max: 40, value: cam.zoom, defaultValue: CAMERA_DEFAULTS.zoom,
        ariaLabel: 'Camera zoom', onChange: zoomKit.onChange, onCommit: zoomKit.onCommit,
      }));
      [['yaw', 'Yaw', -180, 180], ['pitch', 'Pitch', -90, 90], ['roll', 'Roll', -180, 180]].forEach(([key, label, lo, hi]) => {
        sliderRow(cameraHost, cameraComps, label, {
          value: Math.round(cam[key]), min: lo, max: hi, step: 1, defaultValue: CAMERA_DEFAULTS[key],
          ariaLabel: `Camera ${key} (degrees)`,
          ...liveSliderFull((v) => { ensureCamera()[key] = Math.round(v); }),
        });
      });
      const resetRow = document.createElement('div');
      resetRow.className = 'vs3-row';
      const resetBtn = document.createElement('button');
      resetBtn.type = 'button';
      resetBtn.className = 'vs3-btn';
      resetBtn.dataset.cameraReset = 'true';
      resetBtn.textContent = 'Reset view';
      resetBtn.setAttribute('aria-label', 'Reset camera view');
      resetBtn.addEventListener('click', () => {
        commit(() => { Object.assign(ensureCamera(), CAMERA_DEFAULTS); });
        renderCamera();
      });
      resetRow.appendChild(resetBtn);
      cameraHost.appendChild(resetRow);
    };
    const syncCamera = () => {
      if (!cameraHost || JSON.stringify(cameraNow()) === renderedCameraSig) return;
      const ae = document.activeElement;
      if (ae && ae !== document.body && cameraHost.contains(ae)) return;
      renderCamera();
    };

    // ── Sections ────────────────────────────────────────────────────────────
    const sections = [];
    // The "Add Objects" shelf is the DISCOVERABLE place to add a shape, for a
    // scene GROUP as much as for a legacy monolith. Retiring it for groups left
    // the layer right-click menu as the only add path — and that path only ever
    // made a box or a polyhedron, so sphere / torus / cylinder / cone / plane /
    // superellipsoid / torus knot / capsule were unreachable from the UI. The
    // group's shelf routes each button through engine.addObjectToScene (see
    // addPrimitive), which creates a real object3d LAYER child.
    sections.push(UI.Section(pages.scene, {
      title: 'Add Objects',
      children: (body) => buildShelf(body),
    }));
    sections.push(UI.Section(pages.scene, {
      title: 'Scene Tree',
      children: (body) => {
        treeHost = document.createElement('div');
        treeHost.className = 'vs3-tree';
        body.appendChild(treeHost);
      },
    }));
    sections.push(UI.Section(pages.scene, {
      title: 'Boolean Groups',
      children: (body) => {
        groupsHost = document.createElement('div');
        groupsHost.className = 'vs3-groups';
        body.appendChild(groupsHost);
      },
    }));
    // The Inspector edits INLINE (monolith) objects, lights and ground. A scene
    // TREE keeps those as layers, each edited in its own panel, so the section
    // would only ever say "Select an object in the scene tree" about an empty tree.
    if (!isSceneGroup) {
      sections.push(UI.Section(pages.scene, {
        title: 'Inspector',
        children: (body) => {
          inspectorHost = document.createElement('div');
          inspectorHost.className = 'vs3-inspector';
          body.appendChild(inspectorHost);
        },
      }));
    }
    sections.push(UI.Section(pages.scene, {
      title: 'Tone',
      children: (body) => {
        toneHost = document.createElement('div');
        toneHost.className = 'vs3-tone';
        body.appendChild(toneHost);
      },
    }));
    // RC1 — Shadow is its own section, not a tail of the light inspector, so it
    // mounts for a scene TREE (whose lights are child layers, leaving this
    // panel's light rows empty) exactly as it does for a legacy monolith.
    sections.push(UI.Section(pages.scene, {
      title: 'Shadow',
      children: (body) => {
        shadowHost = document.createElement('div');
        // Reuse the inspector's column layout (gap + min-width:0) rather than
        // add a near-duplicate rule to the skin; vs3-shadow is the hook.
        shadowHost.className = 'vs3-inspector vs3-shadow';
        body.appendChild(shadowHost);
      },
    }));

    // Scene-wide BORDER lines. These are the DEFAULT every curved object
    // follows until it sets its own (see curveControls' `inherit` and
    // Engine._applySceneCurveFinish's `resolveBorder`), so one switch here
    // curves every sphere, capsule and torus in the scene at once. Faceted
    // geometry in the scene is unaffected whatever this says — the gate is
    // per-object. Internal FILL lines are not here: they are style params, so
    // their scene-wide default is the Style tab at scene scope.
    sections.push(UI.Section(pages.scene, {
      title: 'Border Lines',
      children: (body) => {
        borderHost = document.createElement('div');
        borderHost.className = 'vs3-inspector vs3-output';
        body.appendChild(borderHost);
        renderBorder();
      },
    }));

    // Passes — the ordered pass stack (Scene3D.Passes): which line families draw, in which pen, over which tones, in which
    // order. Group scenes only (a scene group is where the compose runs). Writes params.passes, additive; untouched = as saved.
    if (isSceneGroup && Vectura.UI.Scene3DPasses) {
      sections.push(UI.Section(pages.scene, {
        title: 'Passes',
        children: (body) => {
          passesHost = document.createElement('div');
          passesHost.className = 'vs3-inspector s3p-passes';
          body.appendChild(passesHost);
          passesCtl = Vectura.UI.Scene3DPasses.mount(passesHost, { layer, ui, pushHist, store, regen });
        },
      }));
    }

    /* w3-scene3d: sheet, legend, reading map */
    if (isSceneGroup && Vectura.UI.Scene3DSheet) {
      sections.push(UI.Section(pages.scene, {
        title: 'Sheet and legend',
        children: (body) => {
          sheetHost = document.createElement('div');
          sheetHost.className = 'vs3-inspector s3p-passes s3w3';
          body.appendChild(sheetHost);
          sheetCtl = Vectura.UI.Scene3DSheet.mount(sheetHost, { layer, ui, pushHist, store, regen });
        },
      }));
    }
    /* end w3-scene3d */

    // Camera. Everything here reads and writes params.camera, the same object
    // the on-canvas gizmo drags, so the numbers follow the gizmo (refreshed when
    // the pointer returns to the panel) and typing a value moves the view.
    // Nothing is written until a control is used, so saved files are unchanged.
    sections.push(UI.Section(pages.scene, {
      title: 'Camera',
      children: (body) => {
        cameraHost = document.createElement('div');
        cameraHost.className = 'vs3-inspector vs3-camera';
        body.appendChild(cameraHost);
        renderCamera();
      },
    }));

    styleHost = document.createElement('div');
    styleHost.className = 'vs3-style';
    pages.style.appendChild(styleHost);

    const foot = document.createElement('div');
    foot.className = 'vs3-foot';
    foot.textContent = 'VECTURA STUDIO · SCENE';
    root.appendChild(foot);

    renderTree();
    renderInspector();
    renderStyle();
    renderTone();
    renderShadow();
    root.addEventListener('pointerenter', syncCamera);
    root.addEventListener('focusin', syncCamera);

    let destroyed = false;
    const teardown = () => {
      if (destroyed) return;
      destroyed = true;
      window.removeEventListener('vectura:scene-selection', onSceneSelection);
      document.removeEventListener('pointerdown', onDocPointerDown);
      window.removeEventListener('resize', onWindowChange);
      window.removeEventListener('scroll', onWindowChange, true);
      // The flyout is portaled to <body> — remove it explicitly.
      if (moreMenu && moreMenu.parentNode) moreMenu.parentNode.removeChild(moreMenu);
      destroyComps(inspectorComps);
      destroyComps(outputComps);
      destroyComps(styleComps);
      destroyComps(toneComps);
      destroyComps(groupComps);
      destroyComps(shadowComps);
      destroyComps(cameraComps);
      if (passesCtl) { try { passesCtl.destroy(); } catch (_) { /* */ } passesCtl = null; }
      if (sheetCtl) { try { sheetCtl.destroy(); } catch (_) { /* */ } sheetCtl = null; } // w3-scene3d
      sections.forEach((s) => { try { s.destroy(); } catch (_) { /* */ } });
      try { tabs.destroy(); } catch (_) { /* */ }
      if (root.parentNode) root.parentNode.removeChild(root);
      if (CURRENT === CURRENT_SELF) CURRENT = null;
    };
    // Self-heal: when the left pane is rebuilt for a NON-scene layer, the host
    // empties the container without calling our destroy — so the global
    // listeners (and the portaled flyout) would leak. Any subsequent global
    // event tears us down once the panel root is detached from the document.
    teardownIfDetached = () => {
      if (!destroyed && root && !root.isConnected) { teardown(); return true; }
      return destroyed;
    };
    const CURRENT_SELF = { layerId: layer.id, destroy: teardown };
    CURRENT = CURRENT_SELF;
  };

  Vectura.UI.Scene3DPanel = { build };
  // U4b — the click-driven (i) popover, shared with the Transform & Seed row.
  Vectura.UI.buildInfoAffordance = buildLawInfoAffordance;
})();
