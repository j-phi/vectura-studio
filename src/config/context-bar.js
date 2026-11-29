/**
 * Vectura Studio — Contextual Task Bar copy, icons & timings (Tools
 * Tools Parity, Phase 2 Lane G: TB-1…8).
 *
 * Single source of truth for every user-visible Task Bar string, every inline
 * SVG icon, and every timing/threshold constant. Consumed by
 * `src/ui/shell/context-bar.js` (framework + selection states) and by
 * `src/ui/shell/context-bar-modes.js` (Lane H sub-modes, which read the shared
 * ICONS/LABELS it needs). Never inline Task Bar copy or icons in the shell
 * modules — add or edit entries here.
 *
 * The bar morphs per selection context (TB-3..7); each state's button set is
 * assembled in code from these labels/tooltips/icons so the wording stays
 * centralized. Sub-mode-entering buttons (stroke icon, Simplify, shape props)
 * call Lane H's `Vectura.UI.ContextBarModes.enter*` entry points, feature-
 * detected — this config only owns their labels/icons.
 */
(() => {
  const G = (typeof window !== 'undefined' ? window : globalThis);
  const Vectura = G.Vectura = G.Vectura || {};

  // Minimal stroke-icon SVG factory (20×20 viewBox, currentColor, 1.6 stroke
  // by default) matching the floating tool rail's icon family. `opts.viewBox`
  // / `opts.strokeWidth` let a caller paste in verbatim icon sets authored on
  // a different grid (Lucide ships 24×24 @ stroke-width 2) without having to
  // hand-rescale their path coordinates onto this app's 20×20 grid — every
  // existing call site is unchanged (no opts) and stays byte-identical.
  const svg = (inner, opts) => {
    const o = opts || {};
    const viewBox = o.viewBox || '0 0 20 20';
    const strokeWidth = o.strokeWidth != null ? o.strokeWidth : 1.6;
    return `<svg viewBox="${viewBox}" width="16" height="16" fill="none" stroke="currentColor" ` +
      `stroke-width="${strokeWidth}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${inner}</svg>`;
  };
  // Lucide icons (fs-s1 3D contextual-bar icon conversion) are authored on a
  // 24×24 viewBox at stroke-width 2; pasted verbatim via this helper rather
  // than hand-converted onto the 20×20 grid. 1.75 (not Lucide's native 2)
  // reads closer to the 20-grid family's optical weight at 16px.
  const lucide = (inner) => svg(inner, { viewBox: '0 0 24 24', strokeWidth: 1.75 });

  // ── Scene 3D highlight treatments (shared by BOTH surfaces) ──────────────
  // Deliberately hung off Vectura directly rather than nested under
  // CONTEXT_BAR, because two independent surfaces render the highlight control
  // and must not drift: the ctxbar Highlight flyout
  // (`src/ui/shell/context-bar.js` buildHighlightBody) and the 3D panel's
  // Highlight block (`src/ui/panels/scene3d-panel.js`). They previously each
  // carried their own option list and their own "which rows are relevant" rule,
  // and had already diverged. One list, one predicate, read by both.
  //
  // NONE_VALUE is the *persisted* value for "no highlight at all". The engine
  // (`src/core/scene3d/params.js` HIGHLIGHT_TREATMENTS) still spells that value
  // 'keep'; only the user-visible label became "None". NONE_ALIASES lets the UI
  // also recognise a future canonical 'none' so saved documents keep reading as
  // None whichever spelling they hold.
  const SCENE_HIGHLIGHT = {
    NONE_VALUE: 'keep',
    NONE_ALIASES: ['none', 'keep'],
    // Treatments that put no configurable ink on the surface. Every detail row
    // (Strength / Pen / Bands / Alt fill / Burst) is inert for these, so those
    // rows are REMOVED — never shown disabled.
    INERT: ['blank', 'none', 'keep'],
    // U5 (NEW-2 / NEW-3): Dashed + Dotted are one `Restyle` treatment with a Line
    // type; Sparse + Stipple are one `Thin` treatment with a Thin-by granularity.
    TREATMENTS: [
      { value: 'blank', label: 'Blank' },
      { value: 'keep', label: 'None' },
      { value: 'restyle', label: 'Restyle line' },
      { value: 'thin', label: 'Thin' },
      { value: 'altFill', label: 'Alt fill' },
      { value: 'burst', label: 'Burst' },
    ],
    // Stored values from before the fold read as the treatment that replaced them.
    ALIASES: { dashed: 'restyle', dotted: 'restyle', sparse: 'thin', stippleOut: 'thin' },
    LINE_TYPES: [
      { value: 'solid', label: 'Solid' }, { value: 'dashed', label: 'Dashed' },
      { value: 'dotted', label: 'Dotted' }, { value: 'dashdot', label: 'Dash-dot' },
    ],
    THIN_BY: [{ value: 'ruling', label: 'Ruling' }, { value: 'sample', label: 'Sample' }],
  };
  // The line type / granularity a stored bag means (an unmigrated 'dashed' / 'dotted' /
  // 'sparse' / 'stippleOut' value included).
  SCENE_HIGHLIGHT.lineTypeOf = (bag) => {
    const b = bag || {};
    if (['solid', 'dashed', 'dotted', 'dashdot'].indexOf(b.highlightLineType) !== -1) return b.highlightLineType;
    return b.highlightTreatment === 'dotted' ? 'dotted' : 'dashed';
  };
  SCENE_HIGHLIGHT.thinByOf = (bag) => {
    const b = bag || {};
    if (b.highlightThinBy === 'sample' || b.highlightThinBy === 'ruling') return b.highlightThinBy;
    return b.highlightTreatment === 'stippleOut' ? 'sample' : 'ruling';
  };
  // Map a stored value onto the option this UI actually offers: any None
  // spelling collapses onto NONE_VALUE, anything unknown falls back to 'blank'
  // (matching the engine's own clamp).
  SCENE_HIGHLIGHT.resolve = (value) => {
    if (SCENE_HIGHLIGHT.NONE_ALIASES.indexOf(value) !== -1) return SCENE_HIGHLIGHT.NONE_VALUE;
    const v = SCENE_HIGHLIGHT.ALIASES[value] || value;
    return SCENE_HIGHLIGHT.TREATMENTS.some((o) => o.value === v) ? v : 'blank';
  };
  SCENE_HIGHLIGHT.hasDetailControls = (value) =>
    SCENE_HIGHLIGHT.INERT.indexOf(SCENE_HIGHLIGHT.resolve(value)) === -1;
  Vectura.SCENE_HIGHLIGHT = SCENE_HIGHLIGHT;

  // ── SCENE_FILL_STYLES — the Fill Style picker's presentation layer ────────
  // Declared here, beside SCENE_HIGHLIGHT and for the same reason: two
  // independent surfaces render the control (the ctxbar Style flyout in
  // `src/ui/shell/context-bar.js` and the docked Style tab in
  // `src/ui/panels/scene3d-panel.js`) and must not drift. One taxonomy, one
  // option builder, one blurb table, read by both.
  //
  // The ROSTER — 47 laws, their labels, their measured mechanism/strengths/
  // weaknesses/caveats, and the production/library tier split — is owned by
  // `src/config/scene3d-tone-laws.js` and is NOT duplicated here. That file
  // loads AFTER this one, so every read below is lazy (at render time).
  //
  // What this module adds on top of the roster is MARK CLASS. The roster's
  // own `FAMILIES` group by tone MECHANISM (width-based / ladders / bundles /
  // continuous fields …), which answers "how is the grey produced?" — a
  // question a user picking a fill does not ask. Mark class answers "what will
  // this look like?": parallel rulings, crossed rulings, dots, dashes, a
  // scribble, a network. The two are genuinely different cuts: `penCross` and
  // `penReserve` sit in the roster's `threePen` mechanism family but are
  // CROSSHATCH marks, and crosshatched vs single-direction textures occupy
  // separate perceptual clusters (Sterzik, Vollmer & Vollmer, IEEE TVCG 2024)
  // — so they must not sit in one undifferentiated list.
  const FILL_STYLE_DEFAULT = 'ladder';
  // Ordered; this is the optgroup order the picker renders.
  const FILL_STYLE_MARK_CLASSES = [
    { id: 'ref', label: 'No tone', blurb: 'The tone apparatus off. Every ruling drawn at one pitch and one weight — a wire cage, not a shaded solid.' },
    { id: 'hatch', label: 'Parallel hatching', blurb: 'One family of ruled lines, all running the same way.' },
    { id: 'cross', label: 'Crosshatch & multi-angle', blurb: 'Marks that cross, or rulings whose direction changes across the form. A separate perceptual cluster from single-direction hatching — not interchangeable with it.' },
    { id: 'flow', label: 'Flow lines', blurb: 'Lines that follow a direction field over the body rather than a fixed screen angle.' },
    { id: 'wave', label: 'Wavy lines & scribble', blurb: 'Rulings carrying a lateral wave, or drawn as a continuous scribble.' },
    { id: 'dash', label: 'Dashes & ticks', blurb: 'Broken rulings — short marks whose length, count or duty cycle carries the tone.' },
    { id: 'dot', label: 'Dots & stipple', blurb: 'Discrete dots or flicks instead of continuous line.' },
    { id: 'web', label: 'Networks & space-filling', blurb: 'One continuous path, or a network with no ruling direction anywhere.' },
  ];
  // lawId → mark-class id. Derived from each law's own measured `mechanism`
  // string in the roster; every one of the 47 ids is present, and
  // `assertComplete()` below is the test hook that keeps it that way when the
  // roster grows.
  const FILL_STYLE_MARK_OF = {
    none: 'ref',
    // Width-based, ladder, bundle, continuous-field and the even-grid pen laws
    // all draw ONE family of parallel rulings; only what modulates them differs.
    nibAngle: 'hatch', taperedEnds: 'hatch', weightModulated: 'hatch',
    isophoteWidth: 'hatch', whiteBand: 'hatch', weightSmoothstep: 'hatch',
    fineLadder: 'hatch', phaseFineLadder: 'hatch', perceptualRamp: 'hatch',
    bundleCount: 'hatch', bundleSubNib: 'hatch', bundleEased: 'hatch',
    bundleDither: 'hatch', bundleLozenge: 'hatch', bundleHandoff: 'hatch',
    contFieldSigmoid: 'hatch', contFieldTouch: 'hatch', contFieldFore: 'hatch',
    contFieldSurface: 'hatch', contFieldQuant: 'hatch',
    penInterleave: 'hatch', penPitchMatch: 'hatch', penFacing: 'hatch',
    // penStipple (C-06/U6, JAY'S DECISION 2026-09-10, §4 decision 2 -> A):
    // moved here from 'dot' — its own measured mechanism ("Broad ruled
    // darks, medium hatch through the mids, and the fine nib stippling the
    // highlight fade by shortening its marks") is a hatch, not the drawn
    // dots the old grouping implied, and it is now folded into penInterleave
    // as penMode:'stipple' (§2.4 invariant: mark class must be constant
    // across a collapse cluster, and its three siblings above are already
    // 'hatch'). The move is real on the SHADOW path too, not just the
    // picker: shadows.js `shadowMarkLines` now resolves it through
    // HATCH_LAW_RECIPES.penStipple instead of DOT_LAW_RECIPES.penStipple.
    penStipple: 'hatch',
    endShorten: 'hatch',
    // penCross draws medium x broad CROSSHATCH in the darks; penReserve cuts
    // white reserves TRANSVERSE to the ruling and hatches inside them. Both
    // put crossed marks on the surface. mezzoRegion gives every blue-noise
    // region its own ruling angle (30-degree minimum separation), so the form
    // carries many directions at once rather than one.
    penCross: 'cross', penReserve: 'cross', mezzoRegion: 'cross',
    // Direction/stripe fields: the ruling direction is solved over the body.
    // `turingStripe` is NOT here (U12 audit D3) — its own gallery mechanism
    // text says the opposite of the flow blurb ("Lines that follow a
    // direction field"): "The stripes are not placed, they emerge … no
    // periodic lattice". It is a labyrinth, the same KIND of mark as
    // `mazeFill`/`voronoiWeb` below, and belongs with them under Networks &
    // space-filling ("a network with no ruling direction anywhere").
    etfKang: 'flow', defectSplit: 'flow',
    mkScribble: 'wave', ampSpacing: 'wave', weaveDepth: 'wave',
    interlockWeave: 'wave', trochoidLoop: 'wave', amplitudeOnly: 'wave',
    // onePenDown — bridges rulings in chart space into one continuous stroke
    // (9 pen-downs vs ladder's 36). Not yet in this branch's roster; inert
    // here until the sibling roster-adding branch merges, at which point
    // markClass() stops defaulting it to 'hatch' (which made shadowMarkLines
    // fall back to plain hatch, byte-identical to ladder on shadows).
    onePenDown: 'wave',
    mkTick: 'dash', mkDashRamp: 'dash', dutyConst: 'dash',
    mkDotScreen: 'dot', lozengeStipple: 'dot',
    voronoiWeb: 'web', mazeFill: 'web', originSpiral: 'web', deepFillTSP: 'web',
    turingStripe: 'web',
  };
  // The shipped default law. It is deliberately NOT in the roster's 47 (those
  // are the laws the tone study MEASURED against it), but it IS the value
  // `params.js clampStyleParam('toneLaw')` resolves an absent/unknown key to,
  // and the value `surface-fill.js TONE_ALGO_DEFAULT` draws. Without an option
  // carrying it the picker would show a value the drawing is not using.
  const FILL_STYLE_DEFAULT_ENTRY = {
    id: FILL_STYLE_DEFAULT,
    label: 'Ladder (default)',
    markClass: 'hatch',
    mechanism: 'The shipped default: rulings are selected from a small set of discrete coverage rungs at one constant pen weight, so tone is carried by which rulings are drawn.',
    strengths: 'The measured baseline every other fill style is judged against.',
    weaknesses: 'One draw/skip verdict per ruling, so its coverage steps are visible and it cannot reach a deep shadow.',
    chooseWhen: 'The default. Rung detail (Fine) pushes the step below the visible threshold. Spacing switches to a continuous field with smooth easing (Sigmoid or L*-linear curve, Screen / Foreshortened / Surface / Quantized metric, Plot-floor or Touching closest approach). Extra marks adds flicks where rungs drop, or a deep-shadow traverse.',
    caveat: null,
    simulated: false,
    tier: 'production',
  };
  const SCENE_FILL_STYLES = {
    // User-visible copy, owned here so the ctxbar flyout and the docked panel
    // cannot drift. `sceneFlyouts.style.fillStyle` below re-exports these under
    // the ctxbar's own row-copy shape rather than restating the strings.
    LABEL: 'Fill Style',
    ARIA: 'Fill style',
    DEFAULT: FILL_STYLE_DEFAULT,
    MARK_CLASSES: FILL_STYLE_MARK_CLASSES,
    MARK_OF: FILL_STYLE_MARK_OF,
    DEFAULT_ENTRY: FILL_STYLE_DEFAULT_ENTRY,
    // Prefaces every caveat the six simulated pen laws show. They emit three
    // stroke widths onto ONE pen layer because pen identity is carried per
    // style group, not per run — three real nibs cannot be named in one fill.
    SIMULATED_NOTE: 'Simulated — 3 nib widths on one pen layer.',
    // fs-e3 — the shadow Fill Style row (ctxbar Shadow flyout + docked panel)
    // reuses LABEL/aria/note from here rather than restating them. The offered
    // list is additionally filtered through Vectura.Scene3D.Shadows.
    // toneLawApplies: only 6 of the 8 mark classes draw distinct geometry on a
    // flat, ground-projected shadow footprint — flow needs a surface direction
    // field, web needs a full 2D domain-fill solve, and neither exists for a
    // flat coverage-only projection (see shadows.js's own "Fill Style (tone-law
    // mark class) on shadow hatch" comment for the full reasoning).
    SHADOW_ARIA: 'Shadow fill style',
    SHADOW_NOTE: 'Flow and web styles aren’t offered here: a flat cast shadow has no surface direction field for them to follow.',
    // fs-q1 — shown INSTEAD of the whole Fill Style row (ctxbar flyout + docked
    // panel) whenever Shadows.shadowFillStyleApplies says it would do nothing:
    // Shadow Layers on, or any area light in the scene (area lights force the
    // same layered build even with the toggle off). See the predicate's own
    // comment in shadows.js for the empirical basis.
    SHADOW_LAYERS_NOTE: 'Fill Style only shapes an unlayered shadow — turn Layers off to pick one.',
  };
  const fillStyleRoster = () => Vectura.SCENE3D_TONE_LAWS || null;
  SCENE_FILL_STYLES.roster = fillStyleRoster;
  SCENE_FILL_STYLES.markClass = (id) => {
    if (id === FILL_STYLE_DEFAULT) return FILL_STYLE_DEFAULT_ENTRY.markClass;
    return FILL_STYLE_MARK_OF[id] || 'hatch';
  };
  SCENE_FILL_STYLES.markClassLabel = (classId) => {
    const c = FILL_STYLE_MARK_CLASSES.find((m) => m.id === classId);
    return c ? c.label : '';
  };
  // The full descriptor a surface renders: roster entry + mark class, or the
  // synthesized default entry. Null for an id neither knows.
  SCENE_FILL_STYLES.entry = (id) => {
    if (id === FILL_STYLE_DEFAULT) return { ...FILL_STYLE_DEFAULT_ENTRY, markClassLabel: SCENE_FILL_STYLES.markClassLabel('hatch') };
    const R = fillStyleRoster();
    const law = R && R.BY_ID[id];
    if (!law) return null;
    const markClass = SCENE_FILL_STYLES.markClass(id);
    return {
      ...law,
      markClass,
      markClassLabel: SCENE_FILL_STYLES.markClassLabel(markClass),
    };
  };
  // Map a stored value onto an option this picker actually offers. Anything
  // unknown collapses onto the default, matching the engine's own clamp.
  // Fill-collapse U0 — a FOLDED id (an old document/preset carrying e.g.
  // `fineLadder`) maps to its SURVIVOR first, so the select highlights the
  // row that is actually still offered instead of falling back to Ladder.
  // `ALIASES` is `{}` until U1-U8 land, so this is a no-op today.
  SCENE_FILL_STYLES.resolve = (value) => {
    if (typeof value !== 'string' || !value) return FILL_STYLE_DEFAULT;
    const R = fillStyleRoster();
    const alias = R && R.ALIASES && R.ALIASES[value];
    const aliased = alias ? alias.into : value;
    return SCENE_FILL_STYLES.entry(aliased) ? aliased : FILL_STYLE_DEFAULT;
  };
  // The collapse sub-control descriptor(s) the given (already-resolved,
  // survivor) law id declares — `[]` for a law with no collapse (every law
  // until U1-U8 land). One entry per descriptor:
  // `{ key, label, default, options: [{ value, label, law }] }`. Read by both
  // UI surfaces (scene3d-panel.js `fillStyleControls`, the ctxbar Style
  // flyout) so the generic sub-control row cannot drift between them — they
  // render off the SAME data, not a restated copy.
  SCENE_FILL_STYLES.styleParams = (id) => {
    const R = fillStyleRoster();
    const sp = R && R.STYLE_PARAMS && R.STYLE_PARAMS[id];
    return Array.isArray(sp) ? sp : [];
  };
  // U5b (BLOCKING BEFORE MERGE, ruled 2026-09-06 — "Folding a law must NOT
  // hide its measured caveat") — the (survivor id, current collapse
  // sub-control values) -> SPECIFIC internal law id the values select. Both
  // caveat-rendering call sites (scene3d-panel.js `fillStyleControls`, the
  // ctxbar Style flyout) must read the CAVEAT off this id, not off the
  // survivor `entry()`/`note()` reads directly — folding e.g. `bundleDither`
  // into `bundleCount` must not make its own measured caveat ("waving the
  // pass-count boundary made long-wave moire worse") vanish just because the
  // picker now stores the survivor id plus a `bundleMode` sub-param. The
  // (i) popover's blurb (mechanism/strengths/weaknesses) stays on the plain
  // survivor `entry` — the two lookups are deliberately NOT the same one,
  // per the standing ruling.
  //
  // Mirrors `Scene3D.Params.resolveToneLaw`'s survivor+params rule (its rules
  // 3/4) rather than calling it, so this config file never needs the core
  // engine module loaded — it already owns STYLE_PARAMS via `styleParams()`
  // above. A survivor with no collapse descriptors (no fold at all) passes
  // straight through; several descriptors non-default AT ONCE is the same
  // UNREPRESENTABLE case `resolveToneLaw` falls back on — deterministically
  // the bare survivor id, never a throw.
  SCENE_FILL_STYLES.effectiveLaw = (survivorId, paramsBag) => {
    const bag = paramsBag && typeof paramsBag === 'object' ? paramsBag : {};
    const descriptors = SCENE_FILL_STYLES.styleParams(survivorId);
    if (!descriptors.length) return survivorId;
    // U5 — the roster's ENTRIES resolver (pattern -> internal law id; a tie
    // between two laws falls back to the survivor).
    const R = fillStyleRoster();
    if (R && typeof R.resolveLaw === 'function') return R.resolveLaw(survivorId, bag);
    let activeLaw = null;
    let activeCount = 0;
    descriptors.forEach((d) => {
      const opts = Array.isArray(d.options) ? d.options : [];
      const asked = bag[d.key];
      const matched = opts.find((o) => o.value === asked) || opts.find((o) => o.value === d.default) || null;
      if (!matched || matched.value === d.default) return;
      activeCount += 1;
      activeLaw = matched.law;
    });
    return activeCount === 1 ? activeLaw : survivorId;
  };
  // W-10d-3 — the bag the picker should DISPLAY for a style whose `toneLaw`
  // is still a RAW folded id (a .vectura saved before the U1-U5 collapse; an
  // object3d leaf is never normalized at load — engine.js:422 runs only
  // migrateScene for that type). The compositor sees the shim's reconstruction
  // (params.js normalizeStyle, :833) and renders the folded law correctly; the
  // panel reads the LAYER bag, where the sibling collapse key does not exist,
  // and so falls back to the descriptor default. This seeds that key for
  // DISPLAY only - nothing is written back (a write-back at panel-open time
  // would dirty the document and push an undo entry; the once-only write-back
  // contract belongs to W-10d-2, params.js, fill-collapse-2's file).
  //
  // Precedence mirrors normalizeStyle's shim EXACTLY - `=== undefined` only,
  // so an explicitly stored key (including `null`) always wins, and the panel
  // shows the same law resolveToneLaw dispatches. Returns the SAME object when
  // `toneLaw` is not an ALIASES key, so every reachable picker state is a
  // provable no-op (and stays one once W-10d-2 migrates the bag).
  SCENE_FILL_STYLES.displayParams = (rawValue, paramsBag) => {
    const bag = (paramsBag && typeof paramsBag === 'object') ? paramsBag : {};
    const raw = (typeof rawValue === 'string' && rawValue)
      ? rawValue : (typeof bag.toneLaw === 'string' ? bag.toneLaw : '');
    const R = fillStyleRoster();
    // U5 — a bag still carrying a RETIRED sub-control key (bandProfile, nesting,
    // the old interlockWeave penDown, fieldFloor, ...) is shown as the id the old
    // resolver drew. Display only; the compositor does the same at normalize time.
    const up = (raw && R && typeof R.upgradeLegacy === 'function') ? R.upgradeLegacy(raw, bag) : null;
    let base = bag;
    let seedKey = raw;
    if (up) {
      base = { ...bag };
      up.dropKeys.forEach((k) => { delete base[k]; });
      seedKey = up.internal;
    }
    const alias = seedKey && R && R.ALIASES && R.ALIASES[seedKey];
    const seed = alias && alias.params;
    const lstar = !up && raw && ['contFieldFore', 'contFieldSurface', 'contFieldQuant', 'contFieldTouch'].indexOf(raw) !== -1;
    if (!seed && base === bag && !lstar) return bag;
    const out = { ...base };
    if (seed) Object.keys(seed).forEach((k) => { if (out[k] === undefined) out[k] = seed[k]; });
    if (lstar && out.fieldCurve === undefined) out.fieldCurve = 'lstar';
    return out;
  };
  // U5 — the sub-controls a survivor shows for a (display) bag. Returns
  // `[{ descriptor, value, options: [{ value, label, law, patch, disabled, title }] }]`
  // for the descriptors whose `showWhen` holds. `law` is the internal law the option
  // selects (its patch may snap other sub-controls to a real combination).
  // `ctx.reach` ({ primitiveMode, solidType, mapper, totalFaces }) disables an option
  // whose law is no-effect on that shape (NEW-5b: the fold sub-selects were not
  // reachability-gated). `ctx.shadow` (Shadows module) offers only the options whose
  // law draws a distinct, materially different shadow, always keeping the current one.
  SCENE_FILL_STYLES.subControls = (survivorId, bag, ctx) => {
    const R = fillStyleRoster();
    const c = ctx || {};
    const FS = SCENE_FILL_STYLES;
    if (!R || typeof R.visibleDescriptors !== 'function' || !FS.styleParams(survivorId).length) return [];
    const current = R.resolveLaw(survivorId, bag);
    const out = [];
    R.visibleDescriptors(survivorId, bag).forEach(({ descriptor, value }) => {
      const options = [];
      descriptor.options.forEach((opt) => {
        const patch = R.pickPatch(survivorId, bag, descriptor.key, opt.value);
        const law = R.resolveLaw(survivorId, { ...bag, ...patch });
        const isCurrent = opt.value === value;
        let disabled = false;
        let title = '';
        if (!descriptor.passthrough && c.shadow) {
          const Sh = c.shadow;
          const live = typeof Sh.toneLawApplies === 'function' ? Sh.toneLawApplies(law) : true;
          const material = typeof Sh.toneLawMaterial === 'function' ? Sh.toneLawMaterial(law) : true;
          if (!isCurrent && (!live || !material)) return; // not offered on a shadow
        }
        if (!descriptor.passthrough && c.reach && !isCurrent
          && !FS.isReachableOn(law, c.reach.primitiveMode, c.reach.solidType, c.reach.mapper, c.reach.totalFaces)) {
          disabled = true;
          title = 'No effect on this shape.';
        }
        options.push({ value: opt.value, label: opt.label + (disabled ? FS.NO_EFFECT_SUFFIX : ''), law, patch, disabled, title });
      });
      if (options.length > 1 || (options.length === 1 && !c.shadow)) out.push({ descriptor, value, options });
    });
    return out;
  };
  // U5 (decision 1) — the shadow Fill Style row's sub-controls. A shadow stores ONE
  // internal law id in `shadowToneLaw` (every recipe in shadows.js is keyed by it),
  // so the row shows the survivor of the stored id, plus the survivor's
  // sub-controls filtered to the options that draw a distinct, materially different
  // shadow. Returns `[{ descriptor, value, options: [{ value, label, law }] }]`;
  // `law` is the id to store when that option is picked.
  // Plain-language names for what each shadow texture looks like (the shadow row is ONE "Look"
  // select; the object-surface sub-controls describe mechanisms a flat footprint does not show).
  SCENE_FILL_STYLES.SHADOW_LOOK_LABELS = {
    ladder: 'Plain hatch', lozengeStipple: 'Dots (flicks)',
    taperedEnds: 'Hatch, tapered ends',
    bundleCount: 'Triple lines', bundleSubNib: 'Quad lines, overlapping', bundleLozenge: 'Triple lines, trimmed ends',
    bundleEased: 'Triple lines, tight', bundleDither: 'Triple lines, uneven',
    ampSpacing: 'Gentle wave', interlockWeave: 'Alternating wave', weaveDepth: 'Braided double wave', trochoidLoop: 'Looping wave',
    penInterleave: 'Paired lines', penStipple: 'Hatch, short marks',
  };
  SCENE_FILL_STYLES.shadowSubControls = (rawShadowLaw, Shadows) => {
    const R = fillStyleRoster();
    if (R && R.ENTRIES) {
      const stored0 = (R.SHADOW_FORWARD && R.SHADOW_FORWARD[rawShadowLaw]) || rawShadowLaw;
      const survivor0 = SCENE_FILL_STYLES.resolve(stored0);
      const entries = R.ENTRIES[survivor0];
      const current = (typeof stored0 === 'string' && Shadows && Shadows.toneLawApplies(stored0)) ? stored0 : survivor0;
      if (entries) {
        const laws = [];
        entries.forEach((e) => { if (laws.indexOf(e.law) === -1) laws.push(e.law); });
        const offered = laws.filter((l) => (l === current || (Shadows.toneLawApplies(l)
          && (typeof Shadows.toneLawMaterial !== 'function' || Shadows.toneLawMaterial(l)))));
        if (offered.length > 1) {
          const labels = SCENE_FILL_STYLES.SHADOW_LOOK_LABELS;
          return [{
            descriptor: { key: 'shadowLook', label: 'Look' },
            value: current,
            options: offered.map((l) => ({ value: l, label: labels[l] || (R.BY_ID[l] && R.BY_ID[l].label) || l, law: l })),
          }];
        }
        return [];
      }
    }
    // An id with no shadow recipe draws as its SHADOW_FORWARD law (onePenDown).
    const stored = (R && R.SHADOW_FORWARD && R.SHADOW_FORWARD[rawShadowLaw]) || rawShadowLaw;
    const survivor = SCENE_FILL_STYLES.resolve(stored);
    const bag = SCENE_FILL_STYLES.displayParams(stored, {});
    return SCENE_FILL_STYLES.subControls(survivor, bag, { shadow: Shadows });
  };
  // The internal law (and so the style bag keys) a picker selection stands for.
  SCENE_FILL_STYLES.lawFor = (survivorId, bag) => {
    const R = fillStyleRoster();
    return R && typeof R.resolveLaw === 'function' ? R.resolveLaw(survivorId, bag || {}) : survivorId;
  };
  // U9b / W-10d-3b — the shadow row's ONE-KEY-bag analog of `displayParams`
  // above. `shadow.shadowToneLaw` has no sub-control field at all (U9's own
  // ruling: "two mechanisms, not one path" — giving it `displayParams`'s
  // two-key shape is exactly what that reviewer forbids), so there is no
  // sibling param to seed. What WAS still wrong: the row's (i) info popover
  // and caveat always read `FS.entry(FS.resolve(rawValue))` — the RESOLVED
  // SURVIVOR's own entry — even when `rawValue` is a raw folded id
  // (`fineLadder`, `bundleDither`, …) whose shadows.js recipe is genuinely
  // its own, distinct from the survivor's (see params.js
  // `clampShadowToneLaw`, which keeps these raw for exactly that reason). A
  // stored `fineLadder` therefore showed "Ladder"'s mechanism/caveat text,
  // never Fine Ladder's own — a one-key display lie, the shadow-side twin of
  // W-10d-3's style-row sub-control lie.
  //
  // Resolves the id whose `entry()`/`note()` the row's (i)/caveat should
  // actually read: the raw id itself when it is a real roster member AND
  // `Shadows.toneLawApplies` says it draws its OWN distinguishable geometry
  // there; otherwise the already-resolved survivor. This naturally covers
  // `onePenDown` too, with no special case needed: post-U9b,
  // `clampShadowToneLaw` resolves a raw `onePenDown` FORWARD to
  // `interlockWeave` because shadows.js judges it NOT DISTINGUISHABLE there
  // (no recipe of its own) — `toneLawApplies('onePenDown')` is false, so
  // this helper falls to the survivor too, and showing `interlockWeave`'s
  // own entry/caveat for a legacy `onePenDown` document is correct, not a
  // lie: the shadow render is now byte-identical to `interlockWeave`'s.
  // Never writes anything — display only, exactly like `displayParams`.
  SCENE_FILL_STYLES.shadowDisplayLaw = (rawValueIn, survivorLaw) => {
    const Shadows = Vectura.Scene3D && Vectura.Scene3D.Shadows;
    const RF = fillStyleRoster();
    const rawValue = (RF && RF.SHADOW_FORWARD && RF.SHADOW_FORWARD[rawValueIn]) || rawValueIn;
    if (typeof rawValue === 'string' && rawValue && Shadows
        && typeof Shadows.toneLawApplies === 'function'
        && SCENE_FILL_STYLES.entry(rawValue) && Shadows.toneLawApplies(rawValue)) {
      return rawValue;
    }
    // An alias with no shadow recipe of its own draws the plain hatch, i.e. Ladder.
    if (typeof rawValue === 'string' && RF && RF.ALIASES && RF.ALIASES[rawValue] && Shadows
        && typeof Shadows.toneLawApplies === 'function' && !Shadows.toneLawApplies(rawValue)) {
      return FILL_STYLE_DEFAULT;
    }
    return survivorLaw;
  };
  // [{ group, options: [{ value, label, disabled? }] }] for UI.Select, grouped
  // by MARK CLASS. Every law the roster knows is always offered — all 47 plus
  // the shipped default — with no tier gate and no per-option suffix; the
  // owner's ruling retired the Off/On "Experimental" disclosure that used to
  // hide 11 of them. Empty classes are dropped so a mark class with no member
  // never renders a headed, empty group.
  //
  // `primitiveMode` (optional — the selected object's `primitive`, e.g.
  // 'box'/'sphere') and `solidType` (optional — only meaningful when
  // `primitiveMode === 'solid'`) gate each option through `isReachableOn`: on
  // a faceted primitive an option that would draw no differently from Ladder
  // is disabled AND its label is suffixed, so the "before choosing" legibility
  // bar (U12 D2) is met without a hover or a pick-and-see-nothing. Omitted
  // primitiveMode ⇒ every option reachable, unchanged from before this
  // parameter existed. `mapper` (optional — the selected object's fill Type,
  // e.g. 'hatch'/'contour') is fs-e1's addition: `isReachableOn` was mapper-
  // blind, so a faceted primitive under Type=Contour/Spiral/Stipple showed
  // eleven "live" options that are all silent no-ops there. See
  // `isReachableOn` below.
  SCENE_FILL_STYLES.groups = (primitiveMode, solidType, mapper, totalFaces) => {
    const R = fillStyleRoster();
    // Fill-collapse U0 — the flat list this picker offers is `PICKER_IDS`
    // (roster minus every folded id), NOT the full 48-id `IDS` (the engine
    // vocabulary, unaffected by the collapse). Falls back to `IDS` when
    // `PICKER_IDS` is absent (a stale/pre-collapse config) so the picker
    // never renders empty. `PICKER_IDS === IDS` until U1-U8 land, so this is
    // a no-op today.
    const ids = R ? (R.PICKER_IDS || R.IDS) : [];
    const out = [];
    FILL_STYLE_MARK_CLASSES.forEach((cls) => {
      const options = [];
      // The default heads its own class so it is never buried mid-list. It is
      // routed through `isReachableOn` too (fs-e1 item 1): on a faceted
      // primitive under Type=Contour/Spiral/Stipple, Ladder draws no
      // differently from every other option either — there is no dispatch
      // through the tone-law machinery at all — so it must grey out and
      // suffix along with the rest, not stay silently exempt.
      if (cls.id === FILL_STYLE_DEFAULT_ENTRY.markClass) {
        const defaultReachable = SCENE_FILL_STYLES.isReachableOn(FILL_STYLE_DEFAULT, primitiveMode, solidType, mapper, totalFaces);
        options.push({
          value: FILL_STYLE_DEFAULT,
          label: FILL_STYLE_DEFAULT_ENTRY.label + (defaultReachable ? '' : SCENE_FILL_STYLES.NO_EFFECT_SUFFIX),
          disabled: !defaultReachable,
        });
      }
      ids.forEach((id) => {
        if (SCENE_FILL_STYLES.markClass(id) !== cls.id) return;
        const reachable = SCENE_FILL_STYLES.isReachableOn(id, primitiveMode, solidType, mapper, totalFaces);
        const label = R.BY_ID[id].label + (reachable ? '' : SCENE_FILL_STYLES.NO_EFFECT_SUFFIX);
        options.push({ value: id, label, disabled: !reachable });
      });
      if (options.length) out.push({ group: cls.label, options });
    });
    return out;
  };
  // The one-or-two lines a surface prints under the select. `text` always
  // leads with the MARK CLASS, so the kind of mark stays visible once the
  // select is closed; `caveat` is the measured warning, prefixed for the six
  // simulated pen laws. Either may be ''.
  SCENE_FILL_STYLES.note = (id) => {
    const e = SCENE_FILL_STYLES.entry(id);
    if (!e) return { text: '', caveat: '' };
    const text = e.markClassLabel ? `${e.markClassLabel} — ${e.chooseWhen || ''}` : (e.chooseWhen || '');
    let caveat = e.caveat || '';
    if (e.simulated) caveat = caveat ? `${SCENE_FILL_STYLES.SIMULATED_NOTE} ${caveat}` : SCENE_FILL_STYLES.SIMULATED_NOTE;
    return { text, caveat };
  };
  // One-line summary for a flyout: the mark class plus the first sentence of the
  // mechanism ("Parallel hatching — The shipped default: ..."). The longer
  // note() text sits behind the (i) disclosure.
  SCENE_FILL_STYLES.summary = (id) => {
    const e = SCENE_FILL_STYLES.entry(id);
    if (!e) return '';
    const m = String(e.mechanism || e.chooseWhen || '').trim().match(/^.+?[.!?](?=\s|$)/);
    const sentence = m ? m[0] : String(e.mechanism || e.chooseWhen || '').trim();
    return e.markClassLabel ? `${e.markClassLabel} — ${sentence}` : sentence;
  };
  // Test hook: every roster id must have a mark class, and every mark class id
  // used must exist. Returns the offending ids so a failure names them.
  SCENE_FILL_STYLES.assertComplete = () => {
    const R = fillStyleRoster();
    const known = FILL_STYLE_MARK_CLASSES.map((c) => c.id);
    const missing = R ? R.IDS.filter((id) => !FILL_STYLE_MARK_OF[id]) : [];
    const unknown = Object.keys(FILL_STYLE_MARK_OF).filter((id) => known.indexOf(FILL_STYLE_MARK_OF[id]) === -1);
    const stray = R ? Object.keys(FILL_STYLE_MARK_OF).filter((id) => R.IDS.indexOf(id) === -1) : [];
    return { missing, unknown, stray };
  };

  // ── FACETED-PRIMITIVE REACHABILITY (U12 audit D1/D2) ──────────────────────
  // `box`, `plane` and `solid` have no parametric chart (`SurfaceFill.chartFor`
  // returns null for them — see `scene3d.js`'s own "THE TONE LAW ON FACETED
  // GEOMETRY" comment) and fall through to the faceted planar fill, which only
  // reaches the laws `Scene3D.SurfaceFillMono.isMono` recognises, plus the
  // Stage-0 bypass `none` and the base `ladder` drawing (the no-law state
  // itself, never a law that could fail to apply). Every other law offered
  // here is a silent no-op on box/plane — measured 37 of 48 in the audit.
  //
  // `solid` carries a SECOND, independent restriction. `faceMonoLines`
  // (`scene3d.js`) additionally caps itself at a per-object FRONT-FACE budget
  // — a mono law owns one chart and budgets itself for the whole object, so a
  // high-poly body pays that cost per face and would read as N independent
  // mazes rather than one shaded form; over the cap every mono law falls back
  // to the ordinary faceted hatch, unchanged. The shipped default solid (a
  // 32-face buckyball) sits OVER that cap; a low-poly named solid (a
  // dodecahedron and smaller — `tests/unit/scene3d-faceted-tone-law.test.js`
  // already measures this) sits under it and behaves exactly like box/plane.
  // `none` is NOT part of this second restriction: Stage 0 is an unconditional
  // early return in `spacingBand`, never routed through `faceMonoLines`'s cap
  // at all, so it stays live on a capped solid — verified against the running
  // engine, not asserted (`tests/unit/scene3d-solid-cap-reachability.test.js`).
  //
  // This reads the SAME sources the engine's own faceted dispatch reads —
  // `scene3d.js`'s `faceMonoLines`, gated by `SurfaceFillMono.isMono`,
  // `Scene3D.Params.CURVED_FILL_PRIMITIVES` (chart-wrapped or not), and
  // `Scene3D.Params.PRIMITIVE_PARAM_DEFAULTS.solid.solidType` (which named
  // solid actually ships as the default) — rather than restating the
  // reachable ids as a hardcoded literal array, so this can never rot out of
  // sync with the engine. The one fact this file cannot read live is WHETHER
  // the default solid sits over the front-face cap (that requires a live
  // camera-facing mesh record `faceMonoLines` computes mid-render, which this
  // config has no channel to) — that one boolean is pinned here and guarded by
  // `tests/unit/scene3d-solid-cap-reachability.test.js`, which fails the
  // moment the engine's own measured behavior disagrees with it.
  SCENE_FILL_STYLES.isFaceted = (primitiveMode) => {
    const P = Vectura.Scene3D && Vectura.Scene3D.Params;
    const curved = P && P.CURVED_FILL_PRIMITIVES;
    if (!primitiveMode || !curved || typeof curved.has !== 'function') return false;
    // A string that is not one of the twelve real primitives (a typo, a future
    // 13th primitive this file has not been told about) is UNKNOWN, not
    // faceted — fails open exactly like an absent primitiveMode, rather than
    // guessing it belongs on the more-restrictive side.
    if (!Array.isArray(P.PRIMITIVES) || P.PRIMITIVES.indexOf(primitiveMode) === -1) return false;
    return !curved.has(primitiveMode);
  };
  // True only for `solid` AND a solidType that is (or defaults to) the
  // shipped default — the one body confirmed over the mono path's front-face
  // budget. `solidType` omitted ⇒ treated as the default (an absent key IS
  // the default primitive param, same convention `PRIMITIVE_PARAM_DEFAULTS`
  // itself uses). Any OTHER named solid is assumed under the cap — matching
  // the one low-poly solid this repo has actually measured (a dodecahedron) —
  // rather than guessed at without evidence.
  //
  // `importedMesh` was, until W-28b, an UNCONDITIONAL exception to that
  // "assumed under the cap" default (W-28). `faceMonoLines`'s
  // `MONO_MAX_FRONT_FACES` check (scene3d.js:2634, ==12) reads a live
  // camera-facing mesh record's real front-face count mid-render — this
  // config has no channel to THAT number at picker time, for any imported
  // mesh. But `engine.js`'s `importMeshAsScene` (via `buildImportedMeshParams`)
  // DOES store the mesh's real TOTAL face count at import time, in
  // `params.importedMesh.faces.length` (engine.js ~1244, ~593) — and a
  // fourth argument, `totalFaces`, is how a caller who can reach that number
  // hands it in. front-facing ⊆ total, so an import whose TOTAL face count is
  // at or under the 12-face budget can NEVER present more than 12 camera-
  // facing faces either, from any angle — a hard geometric guarantee, not a
  // guess, unlike trying to predict `front` itself. When `totalFaces` is
  // absent/non-finite (a caller with no channel to it) or above 12, this
  // still fails toward the unconditional W-28 answer: the picker
  // under-promises (hides mono laws a sub-13-face import could actually
  // reach) rather than over-promises (offering laws that silently render as
  // Ladder) — the same fail-toward-fewer-live-options bias `isReachableOn`'s
  // mapper gate already uses.
  SCENE_FILL_STYLES.isCapLimited = (primitiveMode, solidType, totalFaces) => {
    if (primitiveMode !== 'solid') return false;
    if (solidType === 'importedMesh') return !(Number.isFinite(totalFaces) && totalFaces <= 12);
    const P = Vectura.Scene3D && Vectura.Scene3D.Params;
    const dflt = (P && P.PRIMITIVE_PARAM_DEFAULTS && P.PRIMITIVE_PARAM_DEFAULTS.solid
      && P.PRIMITIVE_PARAM_DEFAULTS.solid.solidType) || 'buckyball';
    return (solidType || dflt) === dflt;
  };
  // U3 (fill-style review, r3 headline 4 / r2 NEW-5) — the curved
  // Spiral/Stipple gate is now MEASURED, not inferred. The W-03 list this
  // replaces greyed 45 of 48 ids as "drawing like Ladder", but the running
  // engine gives 14-17 distinct pictures across the 48 ids on every curved
  // primitive (sphere, ellipsoid, cylinder, cone, torus, torusKnot, capsule,
  // superellipsoid, pyramid), and every greyed id except the ones below
  // draws differently from Ladder. Many of those pictures are degraded (the
  // spiral/stipple sinks publish no width profile, so a ribbon law draws its
  // bare centerlines — `CURVED_SPIRAL_STIPPLE_DEGRADED_NOTE`), but a
  // different picture is not "no effect", so they are offered again with that
  // note in the (i) popover instead of being greyed.
  //
  // What stays here is exactly the ids whose object fill hash equals Ladder's
  // (sceneFill paths of the object, every point to 3 dp plus path meta),
  // measured on all nine curved primitives under both mappers:
  //   deepFillTSP — identical to Ladder everywhere.
  // Per-primitive extras are pinned below beside their own rule (pyramid +
  // stipple: fineLadder; torus: originSpiral, gated for every mapper).
  // `tests/integration/scene3d-fill-style-reach-measured.test.js` re-measures
  // this against the engine and fails if the list and the engine disagree.
  const CURVED_SPIRAL_STIPPLE_INERT = ['deepFillTSP'];
  // Ribbon (variable-width) and three-pen laws: live but degraded on the
  // curved Spiral/Stipple sinks. Read by `curvedSinkNote` for the (i) popover.
  SCENE_FILL_STYLES.CURVED_SPIRAL_STIPPLE_DEGRADED_NOTE = 'On a curved shape, Spiral and Stipple carry no stroke width, so this style draws its centerlines only (or skips rungs). It still differs from Ladder.';
  SCENE_FILL_STYLES.CURVED_SPIRAL_STIPPLE_INERT = CURVED_SPIRAL_STIPPLE_INERT;
  // Never lies in either direction: with no shape context (mixed/scene-scope
  // selection, or a build missing either source above) it FAILS OPEN and
  // treats every law as reachable, rather than guessing one is dead when it
  // might not be. Same rule for `mapper`: an absent/unknown mapper never
  // gates anything by itself — only a KNOWN, verified mapper value can
  // disable an option.
  //
  // `mapper` (fs-e1 item 1) — `scene3d.js`'s `faceMonoLines` only ever
  // dispatches for `hatch`/`crosshatch` (scene3d.js:1533); box/plane/solid
  // under Contour/Spiral/Stipple never reach the tone-law machinery through
  // ANY path, so on a faceted primitive with a non-hatch/crosshatch mapper
  // EVERY option — including `none` and the shipped default `ladder` — draws
  // no differently. This check runs before the default/none early-out so
  // those two are not silently exempted.
  SCENE_FILL_STYLES.isReachableOn = (id, primitiveMode, solidType, mapper, totalFaces) => {
    // fs-e2 (W-02, F-02) — `none`/`wireframe`/`contourSlice` never reach the
    // tone-law machinery AT ALL, on ANY primitive, faceted or chart-wrapped:
    // scene3d.js's SURFACE_FILL only dispatches for hatch/crosshatch/contour/
    // spiral/stipple (`none` draws bare outlines, `wireframe` draws edges,
    // `contourSlice` cuts the mesh with parallel planes — none of the three
    // is a surface fill). Measured: all 48 laws were byte-identical to each
    // other on sphere/torus/cone/box under these three Types — 1,152 of
    // 7,440 audit shots spent on one picture. So every id, INCLUDING `none`
    // and the shipped default, is unreachable here — this runs FIRST so
    // neither is silently exempted, mirroring the faceted off-axis rule
    // below but generalized to every primitive shape and keyed off the
    // mapper alone. Reads `Vectura.Scene3D.Params.SURFACE_FILL_MAPPERS`
    // (mirrors scene3d.js's own SURFACE_FILL Set — see that constant's own
    // comment in params.js for why this is a second copy, not a live read of
    // the engine's private const) rather than a restated literal, so a real
    // membership swap flips the verdict — see "the reachable set is DERIVED"
    // test. An ABSENT mapper is not gated by this clause, matching the
    // fail-open convention documented above `isReachableOn`.
    const P0 = Vectura.Scene3D && Vectura.Scene3D.Params;
    const surfaceFillMappers = P0 && P0.SURFACE_FILL_MAPPERS;
    if (mapper && surfaceFillMappers && typeof surfaceFillMappers.has === 'function'
      && !surfaceFillMappers.has(mapper)) {
      return false;
    }
    const faceted = SCENE_FILL_STYLES.isFaceted(primitiveMode);
    if (faceted) {
      if (mapper && mapper !== 'hatch' && mapper !== 'crosshatch') return false;
      if (id === FILL_STYLE_DEFAULT || id === 'none') return true;
      const M = Vectura.Scene3D && Vectura.Scene3D.SurfaceFillMono;
      if (!M || typeof M.isMono !== 'function') return true;
      if (!M.isMono(id)) return false;
      // A mono law has a real planar implementation — reachable on box/plane,
      // and on a solid UNLESS that solid's own front-face budget is exceeded.
      return !SCENE_FILL_STYLES.isCapLimited(primitiveMode, solidType, totalFaces);
    }
    // Curved (chart-wrapped) primitive.
    if (mapper === 'spiral' || mapper === 'stipple') {
      if (CURVED_SPIRAL_STIPPLE_INERT.indexOf(id) !== -1) return false;
      // U3 — measured: on `pyramid` + Stipple, `fineLadder` is ALSO
      // byte-identical to Ladder (live on pyramid + Spiral). The earlier
      // pyramid `none` pin is gone: `none` differs from Ladder on pyramid
      // under both mappers (it matched a cluster of other laws, not Ladder).
      if (primitiveMode === 'pyramid' && mapper === 'stipple' && id === 'fineLadder') return false;
    }
    // Measured: `fineLadder` is inert on pyramid+hatch only — it is live on
    // pyramid crosshatch AND contour (over-gating guard: do not gate those).
    if (primitiveMode === 'pyramid' && mapper === 'hatch' && id === 'fineLadder') return false;
    // W-10d (STILL-OPEN.md W-10/W-10b/W-10c) — `originSpiral` cannot be made
    // plottable on the torus: after W-10c's plot-floor raise the mono law's
    // lower-left radial fan renders as solid ink wedges (measured 87.8% of
    // interior pixels in a blank-paper run longer than two pen widths, worse
    // than W-10b's 73.9%), and no primitive id reaches `surface-fill-mono.js`
    // to gate it there (FU-1 — a different lane's file, not attempted here).
    // Hidden in the picker instead, unconditionally of mapper (the defect is
    // in the mono law itself, not in which Type dispatches it) — the same
    // "hide it here" mechanism W-03 used for the spiral/stipple gate above.
    // This does NOT reach saved documents: a torus layer already carrying
    // toneLaw 'originSpiral' still normalizes and renders unchanged (see
    // `clampStyleParam`'s 'toneLaw' case, params.js — it only rejects ids the
    // roster does not recognize at all, with no primitiveMode of its own to
    // know this one is unreachable on THIS shape); the torus wedge is hidden
    // from new picks, not repaired.
    if (primitiveMode === 'torus' && id === 'originSpiral') return false;
    return true;
  };
  // W-10d-2 — the ONLY (primitive, law) pairs a saved document is migrated
  // away from. Deliberately NOT `isReachableOn`: measured, 2014 of 2800
  // (primitive x mapper x law) combinations are unreachable, 1365 of those in
  // a context where `ladder` is unreachable too, and the curved+spiral/stipple
  // arm of the gate hides DEGRADED pictures, not no-ops (sphere/spiral/
  // taperedEnds renders 136 paths vs ladder's 106). Rewriting on that gate
  // would destroy user picks and change most renders. This table is the
  // narrow case where the render is genuinely unplottable and the product
  // ruling is to substitute: W-10c measured torus+originSpiral at 87.8% of
  // interior pixels in a blank-paper run longer than two pen widths.
  SCENE_FILL_STYLES.UNREACHABLE_WRITEBACK = [
    { primitive: 'torus', id: 'originSpiral' },
  ];
  // -> the picker's own fallback (FILL_STYLE_DEFAULT), or null for no change.
  SCENE_FILL_STYLES.writeBackFor = (id, primitiveMode, mapper) => {
    if (typeof id !== 'string' || !id) return null;
    // Never rewrite where no fallback is live: `none`/`wireframe`/
    // `contourSlice` (and a faceted primitive off hatch/crosshatch) make
    // EVERY option inert, `ladder` included - there is nothing to move to.
    if (!SCENE_FILL_STYLES.isReachableOn(FILL_STYLE_DEFAULT, primitiveMode, undefined, mapper)) return null;
    const hit = SCENE_FILL_STYLES.UNREACHABLE_WRITEBACK
      .some((e) => e.primitive === primitiveMode && e.id === id);
    return hit ? FILL_STYLE_DEFAULT : null;
  };
  SCENE_FILL_STYLES.NO_EFFECT_SUFFIX = ' — no effect here';
  // U4b — the monoline laws (Voronoi web, maze, Turing stripes, ...) draw in
  // SCREEN space. Measured on all nine reachable laws: Contour draws byte-for-
  // byte what Hatch draws (they never read the mapper), and a law that has no
  // direction (it follows the light or grows its own pattern) also ignores
  // Angle, Cross angle and, in Crosshatch, draws the same picture as Hatch. The
  // Type list and the Angle row grey these out instead of offering a control
  // that moves nothing.
  SCENE_FILL_STYLES.monoGate = (law) => {
    const M = Vectura.Scene3D && Vectura.Scene3D.SurfaceFillMono;
    const mono = Boolean(law && M && typeof M.isMono === 'function' && M.isMono(law));
    const readsAngle = mono && typeof M.readsAngle === 'function' ? M.readsAngle(law) : true;
    return { mono, contourDead: mono, angleDead: mono && !readsAngle };
  };
  SCENE_FILL_STYLES.MONO_CONTOUR_SUFFIX = ' — same as Hatch';
  SCENE_FILL_STYLES.MONO_CONTOUR_NOTE = 'This Fill Style draws in screen space, so Contour draws the same picture as Hatch. Contour is grayed in the Type list.';
  SCENE_FILL_STYLES.MONO_ANGLE_NOTE = 'This Fill Style has no direction to turn. It follows the light or grows its own pattern, so Angle changes nothing.';
  SCENE_FILL_STYLES.MONO_CROSS_NOTE = 'This Fill Style has no direction to cross. Crosshatch draws the same picture as Hatch, so Cross angle and Cross density change nothing.';
  // The Type list for a style bag: Contour is disabled (kept, never removed)
  // while a monoline law is the Fill Style.
  SCENE_FILL_STYLES.typeOptions = (options, law) => {
    const g = SCENE_FILL_STYLES.monoGate(law);
    if (!g.contourDead || !Array.isArray(options)) return options;
    return options.map((opt) => (opt && opt.value === 'contour'
      ? { ...opt, label: opt.label + SCENE_FILL_STYLES.MONO_CONTOUR_SUFFIX, disabled: true } : opt));
  };
  SCENE_FILL_STYLES.FACETED_NOTE = 'This shape is faceted: fill styles grayed out above draw exactly like Ladder here, whichever one is picked.';
  SCENE_FILL_STYLES.FACETED_CAP_NOTE = 'This solid has no planar fill support, and its body exceeds the fill engine’s per-object face budget — so even the styles that work on a box/plane fall back to Ladder here. Only NO TONE still differs. A simpler solid (fewer faces) can restore the rest.';
  // fs-e1 item 3 — the cap note's "Only NO TONE still differs" is FALSE for a
  // faceted primitive under Type=Contour/Spiral/Stipple: those mappers never
  // reach the tone-law machinery at all (see `isReachableOn` above), so
  // NOTHING differs there, not even No Tone. Judge measured 1 distinct
  // picture out of 48 on a default buckyball + Contour.
  SCENE_FILL_STYLES.FACETED_OFF_AXIS_NOTE = 'This shape is faceted, and its Type (Contour, Spiral or Stipple) has no planar fill support here: no fill style — not even No Tone — draws any differently. Switch Type to Hatch or Crosshatch to use Fill Style.';
  SCENE_FILL_STYLES.facetedNote = (primitiveMode, solidType, mapper, totalFaces) => {
    if (!SCENE_FILL_STYLES.isFaceted(primitiveMode)) return '';
    if (mapper && mapper !== 'hatch' && mapper !== 'crosshatch') return SCENE_FILL_STYLES.FACETED_OFF_AXIS_NOTE;
    if (SCENE_FILL_STYLES.isCapLimited(primitiveMode, solidType, totalFaces)) return SCENE_FILL_STYLES.FACETED_CAP_NOTE;
    return SCENE_FILL_STYLES.FACETED_NOTE;
  };
  // U3 — the (i) line for a degraded-but-live pick on a curved Spiral/Stipple
  // fill (see CURVED_SPIRAL_STIPPLE_INERT). '' when it does not apply.
  SCENE_FILL_STYLES.curvedSinkNote = (primitiveMode, mapper, lawId) => {
    if (mapper !== 'spiral' && mapper !== 'stipple') return '';
    const P = Vectura.Scene3D && Vectura.Scene3D.Params;
    const curved = P && P.CURVED_FILL_PRIMITIVES;
    if (!primitiveMode || !curved || typeof curved.has !== 'function' || !curved.has(primitiveMode)) return '';
    const SFS = Vectura.STROKE_FILL_STYLES;
    const widthLaw = SFS && ((SFS.RIBBON_LAWS || []).indexOf(lawId) !== -1 || (SFS.PEN_LAWS || []).indexOf(lawId) !== -1);
    return widthLaw ? SCENE_FILL_STYLES.CURVED_SPIRAL_STIPPLE_DEGRADED_NOTE : '';
  };
  Vectura.SCENE_FILL_STYLES = SCENE_FILL_STYLES;

  // ══════════════════════════════════════════════════════════════════════════
  // STROKE FILL STYLE (sf-w4)
  // ══════════════════════════════════════════════════════════════════════════
  // A VARIABLE-WIDTH fill style no longer draws a fat pen. It builds the true
  // ribbon OUTLINE from the continuous width profile, strokes that outline with
  // the real pen, and FILLS the interior with a pen-width-pitched continuous
  // stroke. This picks the path pattern that fill uses. Pitch is derived from
  // the pen width, never chosen here — there is no density knob.
  //
  // The control is only MEANINGFUL for the 12 variable-width (ribbon) fill
  // styles. Monowidth styles never set a width profile, and the six three-pen
  // styles are deliberately exempt (they must keep genuinely different nib
  // widths). On those it renders DISABLED with an explanatory tooltip rather
  // than disappearing — hiding it moves every row beneath it the moment the
  // Fill Style changes.
  const STROKE_FILL_STYLE_DEFAULT = 'spiral';
  // The 12 bucket-B ids. `weightModulated` is NOT in the engine's WEIGHT_LAWS
  // dict yet still sets a weight scale, so this list is explicit rather than
  // derived from that predicate.
  const STROKE_FILL_RIBBON_LAWS = [
    'nibAngle', 'taperedEnds', 'weightModulated', 'isophoteWidth', 'whiteBand',
    'weightSmoothstep', 'ampSpacing', 'weaveDepth', 'interlockWeave',
    'trochoidLoop', 'amplitudeOnly', 'onePenDown',
  ];
  // The 6 bucket-C ids (three-pen). Exempt by design, not by omission — they
  // get their own tooltip so a user is told WHY, not just that it is off.
  const STROKE_FILL_PEN_LAWS = [
    'penInterleave', 'penStipple', 'penReserve', 'penCross', 'penPitchMatch', 'penFacing',
  ];
  const STROKE_FILL_STYLES = {
    LABEL: 'Stroke Fill',
    ARIA: 'Stroke fill style',
    PARAM: 'strokeFillStyle',
    DEFAULT: STROKE_FILL_STYLE_DEFAULT,
    RIBBON_LAWS: STROKE_FILL_RIBBON_LAWS,
    PEN_LAWS: STROKE_FILL_PEN_LAWS,
    OPTIONS: [
      { value: 'spiral', label: 'Spiral' },
      { value: 'concentric', label: 'Concentric' },
      { value: 'serpentine', label: 'Serpentine' },
      { value: 'contourParallel', label: 'Contour-Parallel' },
    ],
    TOOLTIPS: {
      spiral: 'Spiral — one continuous inward spiral. The pen never lifts.',
      concentric: 'Concentric — nested rings following the ribbon outline, bridged into one stroke.',
      serpentine: 'Serpentine — back-and-forth passes across the ribbon, turning at each edge.',
      contourParallel: 'Contour-Parallel — passes parallel to the ribbon outline, offset inward.',
    },
    // The layer types that can carry a ribbon fill at all.
    LAYER_TYPES: ['scene3d', 'object3d', 'booleanGroup3d'],
    DISABLED_NOTE: 'Stroke Fill only shapes a variable-width fill style — this Fill Style draws at one constant pen width.',
    PEN_DISABLED_NOTE: 'Three-pen fill styles draw with genuinely different nib widths, so there is no single ribbon to fill.',
  };
  // Map a stored value onto an option this picker actually offers; anything
  // unknown collapses onto the shipped default, matching the engine's clamp.
  STROKE_FILL_STYLES.resolve = (value) => (
    STROKE_FILL_STYLES.OPTIONS.some((o) => o.value === value) ? value : STROKE_FILL_STYLE_DEFAULT
  );
  // Does this Fill Style (tone law) build a ribbon at all?
  STROKE_FILL_STYLES.applies = (toneLawId) => STROKE_FILL_RIBBON_LAWS.indexOf(toneLawId) !== -1;
  STROKE_FILL_STYLES.isPenLaw = (toneLawId) => STROKE_FILL_PEN_LAWS.indexOf(toneLawId) !== -1;
  // '' when enabled; otherwise the reason it is greyed out.
  STROKE_FILL_STYLES.disabledNote = (toneLawId) => {
    if (STROKE_FILL_STYLES.applies(toneLawId)) return '';
    return STROKE_FILL_STYLES.isPenLaw(toneLawId)
      ? STROKE_FILL_STYLES.PEN_DISABLED_NOTE
      : STROKE_FILL_STYLES.DISABLED_NOTE;
  };
  STROKE_FILL_STYLES.appliesToLayer = (layer) => (
    !!layer && STROKE_FILL_STYLES.LAYER_TYPES.indexOf(layer.type) !== -1
  );
  // The tone law a LAYER is currently drawing with. An object3d / boolean leaf
  // carries its own `style`; a scene group falls back to its scene-scope style
  // (per-object overrides are edited on the object's own panel, which is where
  // the docked Stroke Fill row lives). Unknown/absent ⇒ the shipped default.
  STROKE_FILL_STYLES.toneLawOf = (layer) => {
    const p = (layer && layer.params) || {};
    const own = p.style && p.style.params && p.style.params.toneLaw;
    if (typeof own === 'string' && own) return own;
    const table = p.styleTable;
    const scene = table && table.scene && table.scene.params && table.scene.params.toneLaw;
    if (typeof scene === 'string' && scene) return scene;
    return SCENE_FILL_STYLES.DEFAULT;
  };
  Vectura.STROKE_FILL_STYLES = STROKE_FILL_STYLES;

  // ── Shared Scene 3D wording (context bar AND the docked 3D panel) ─────────
  // One label for "this ink follows the layer's pen". Every pen picker that
  // offers an inherit option reads it from here.
  const SCENE_PEN_INHERIT = 'Same as layer';
  Vectura.SCENE_PEN_INHERIT = SCENE_PEN_INHERIT;

  // Per-object "Cast shadow". The engine (shadows.js) treats everything except
  // an explicit `shadow.enabled === false` as casting, so Auto and On were the
  // same thing; the control is a plain On | Off. Storage is unchanged: null /
  // undefined / true all read as On and a stored false reads as Off. Writing On
  // stores `true`, Off stores `false`.
  const SCENE_CAST_SHADOW = {
    label: 'Cast shadow',
    aria: 'Object casts shadow',
    options: [{ value: 'on', label: 'On' }, { value: 'off', label: 'Off' }],
    fromStored: (enabled) => (enabled === false ? 'off' : 'on'),
    toStored: (value) => value !== 'off',
  };
  Vectura.SCENE_CAST_SHADOW = SCENE_CAST_SHADOW;

  // Per-object "Receive shadow": whether shadows from OTHER objects land on this
  // object. Stored `shadow.receive`: null = Auto (follow the scene's "Objects
  // receive shadows" default), true = On, false = Off. One option list for the
  // context bar, the Object 3D panel and the Boolean group panel.
  // `options(sceneDefaultOn)` words the Auto segment with the state it resolves
  // to, e.g. "Auto (Off)".
  const SCENE_RECEIVE_ON_OBJECTS_NOTE = 'Default for objects set to Auto. Shadowed areas get denser in each object’s own fill style. Adds render time with many objects. Shadows on flat faces appear with Hatch and Crosshatch fills. Other fill styles on flat faces don’t show them yet.';
  Vectura.SCENE_RECEIVE_ON_OBJECTS = { label: 'Objects receive shadows', aria: 'Objects receive shadows from other objects', note: SCENE_RECEIVE_ON_OBJECTS_NOTE };
  const SCENE_RECEIVE_SHADOW = {
    label: 'Receive shadow',
    aria: 'Object receives shadows from other objects',
    note: 'Whether shadows from other objects land on this one. Auto follows the scene setting. Shadows on flat faces appear with Hatch and Crosshatch fills. Other fill styles on flat faces don’t show them yet.',
    castNote: 'Whether this object’s shadow is drawn. To see it land on another object, turn Receive On for that object. Shadows on flat faces appear with Hatch and Crosshatch fills. Other fill styles on flat faces don’t show them yet.',
    options: (sceneDefaultOn) => [
      { value: 'auto', label: sceneDefaultOn ? 'Auto (On)' : 'Auto (Off)' },
      { value: 'on', label: 'On' },
      { value: 'off', label: 'Off' },
    ],
    fromStored: (receive) => (receive === true ? 'on' : (receive === false ? 'off' : 'auto')),
    toStored: (value) => (value === 'on' ? true : (value === 'off' ? false : null)),
  };
  Vectura.SCENE_RECEIVE_SHADOW = SCENE_RECEIVE_SHADOW;

  // Friendly names for the scene tree's layer types (bar titles). Raw type
  // names ("Scene Light3d") never reach the user.
  const SCENE_LEAF_TITLES = {
    scene3d: '3D Scene',
    object3d: 'Object',
    sceneLight3d: 'Light',
    sceneGround3d: 'Ground',
    booleanGroup3d: 'Boolean group',
  };
  Vectura.SCENE_LEAF_TITLES = SCENE_LEAF_TITLES;

  Vectura.CONTEXT_BAR = {
    // ── TB-1/8: timings & geometry (constant screen px; zoom-independent) ──
    timing: {
      // TB-8: fade/slide show-hide (≤120ms; motion.css owns the transition,
      // this value is echoed there and used for JS-side cleanup timers).
      showHideMs: 120,
      // TB-2: Show-panel attention pulse — 2 pulses over ~1s.
      pulseCount: 2,
      pulseDurationMs: 1000,
      // TB-1: gap in screen px between the selection bbox and the bar.
      anchorOffsetPx: 12,
      // TB-1: keep the bar this many px clear of viewport edges when clamping.
      viewportPadPx: 8,
      // Manual-drag threshold (px) beyond which a handle drag implies Pin.
      dragPinThresholdPx: 3,
    },

    // ── TB-8: ARIA ────────────────────────────────────────────────────────
    aria: {
      toolbarLabel: 'Contextual task bar',
      overflowLabel: 'More options',
      dragHandleLabel: 'Move task bar (drag to pin)',
    },

    // ── TB-2: overflow (…) menu — EXACT contents & order ────────────────────
    overflow: {
      buttonTooltip: 'More options',
      items: {
        selectionMenu: 'Selection menu…',
        showPanel: 'Show Properties panel',
        hideBar: 'Hide bar',
        resetPosition: 'Reset bar position',
        pinPosition: 'Pin bar position',
        quickHelp: 'Quick help',
      },
    },

    // ── Per-context button labels & tooltips ───────────────────────────────
    buttons: {
      // TB-3 idle
      addLayer: { label: 'Add Layer', tooltip: 'Add a new layer' },
      draw: { label: 'Draw', tooltip: 'Draw with the pencil tool' },
      documentSetup: { label: 'Document Setup', tooltip: 'Open Document Setup' },
      // TB-4 single path/shape
      editPath: { label: 'Edit Path', tooltip: 'Edit path anchors (Direct Selection)' },
      // TB-4b single algorithm layer (drawable generator) — algorithm-aware
      // affordances shown instead of Edit Path, since generator output is many
      // paths, not one editable contour.
      changeAlgo: { tooltip: 'Switch algorithm' },
      presets: { label: 'Presets', tooltip: 'Apply a preset' },
      randomize: { tooltip: 'Randomize (new variation)' },
      expand: { label: 'Expand', tooltip: 'Expand into an editable group' },
      stroke: { tooltip: 'Stroke weight' },
      shapeProps: { tooltip: 'Shape properties' },
      lock: { tooltip: 'Lock layer', tooltipUnlock: 'Unlock layer' },
      makeMask: { tooltip: 'Make mask' },
      // TB-5 multi / group
      group: { label: 'Group', tooltip: 'Group objects' },
      ungroup: { label: 'Ungroup', tooltip: 'Ungroup' },
      isolate: { tooltip: 'Isolate group' },
      align: { tooltip: 'Align & distribute' },
      // TB-6 direct / anchor
      simplify: { label: 'Simplify', tooltip: 'Simplify path' },
      smooth: { label: 'Smooth', tooltip: 'Smooth path' },
      anchorAdd: { tooltip: 'Add anchor point', tooltipOff: 'Select a path segment first' },
      anchorDelete: { tooltip: 'Delete anchor point', tooltipOff: 'Select an anchor point first' },
      anchorConnect: { tooltip: 'Connect endpoints', tooltipOff: 'Select two path endpoints first' },
      anchorCut: { tooltip: 'Cut path at anchor', tooltipOff: 'Select an anchor point first' },
      anchorCorner: { tooltip: 'Convert to corner', tooltipOff: 'Select an anchor point first' },
      anchorSmooth: { tooltip: 'Convert to smooth', tooltipOff: 'Select an anchor point first' },
      // TB-7 text
      pointArea: {
        tooltipToArea: 'Convert to Area Type',
        tooltipToPoint: 'Convert to Point Type',
      },
      outlineText: { label: 'Outline the text', tooltip: 'Convert text to outlines' },
      // 3D Scene Studio (Phase 1C) — scene-object / scene-face / scene-edge
      // contexts (kinds 'scene-object' | 'scene-face' | 'scene-edge').
      // Disabled-control tooltip for a selected combined shape (boolean group).
      sceneGroupNote: 'Set this on the shapes inside the combined shape',
      sceneDuplicate: { tooltip: 'Duplicate object' },
      sceneDelete: { tooltip: 'Delete object' },
      sceneDrop: { tooltip: 'Drop to ground (D)' },
      sceneVisibility: { tooltipSolid: 'Show solid', tooltipXray: 'Show X-ray' },
      sceneSelectFaces: { label: 'All Faces', tooltip: 'Select all faces of this object' },
      sceneClearStyle: {
        label: 'Clear Style',
        tooltip: 'Clear face style',
        tooltipOff: 'Style tools not loaded',
      },
      // Persistent scene-object dropdown pills (ask #8). Each opens a flyout that
      // stays open until you click elsewhere; copy for the rows lives in
      // CONTEXT_BAR.sceneFlyouts below.
      sceneStyle: { label: 'Style', tooltip: 'Fill style, pen, density & border' },
      sceneShadow: { label: 'Shadow', tooltip: 'Shadows — this object’s casting and the scene’s shadow style' },
      sceneHighlight: { label: 'Highlight', tooltip: 'Highlight treatment' },
      sceneXray: { label: 'X-ray', tooltip: 'See-through / hidden-line style' },
      // I22: swap the selected object(s) primitive. Option list in
      // CONTEXT_BAR.sceneFlyouts.shape below.
      sceneShape: { label: 'Shape', tooltip: 'Change primitive shape' },
      // Scene-wide VIEW toggle (not a per-object param) for non-print helper
      // decoration — transform gizmo, selection outline, bbox handles, light
      // helpers, hover hints, orbit pad. Ground geometry/fill is real print
      // output and is unaffected. Backs SETTINGS.sceneHelpersVisible.
      sceneHelpers: { tooltipOn: 'Hide viewport helpers', tooltipOff: 'Show viewport helpers' },
      // Two or more objects selected in a scene: fuse them into one boolean group
      // (same engine call as the Layers panel right-click).
      sceneCreateBoolean: { label: 'Boolean group', tooltip: 'Create boolean group' },
      // Scene group bar. "Add" leads (a scene is for building); Ungroup dissolves
      // the whole scene into loose layers, so it is last and says so.
      sceneAdd: {
        label: 'Add', tooltip: 'Add a shape, light or ground to this scene',
        shapeHead: 'Shape', lightHead: 'Light', groundHead: 'Ground',
        lights: [
          { type: 'directional', label: 'Sun' },
          { type: 'point', label: 'Point' },
          { type: 'spot', label: 'Spot' },
          { type: 'area', label: 'Area' },
          { type: 'ambient', label: 'Ambient' },
        ],
        ground: 'Add ground',
      },
      sceneUngroup: { label: 'Ungroup', tooltip: 'Ungroup scene — dissolves it into loose layers' },
    },

    // ── Scene-object flyout copy + option lists (ask #8) ───────────────────
    // Persistent dropdowns opened from the four pills above. Option lists mirror
    // the docked Scene panel so both surfaces read identically; labels are here,
    // never inlined in context-bar.js.
    sceneFlyouts: {
      // Multi-select mixed-value vocabulary (display only). `label` names the
      // sentinel option shown in a select/segmented control when the selected
      // objects disagree; `dash` is the blank placeholder for sliders/dials.
      mixed: { label: 'Mixed', dash: '—', sentinel: '__scene-mixed__' },
      // I22 — primitive swap menu (object ctxbar). Values must match
      // Scene3D.Params.PRIMITIVES; the renderer bridge rejects any other name.
      // FULL parity with the docked panel's shelf (SHELF_PRIMS + MORE_PRIMS) and
      // the layer menu's "Add shape": all 12 primitives, in the panel's order.
      // Plane / Ellipsoid / Polyhedron were missing, so three shapes could be
      // added but never swapped TO from the canvas. (`solid` reads "Polyhedron"
      // everywhere in the UI.)
      shape: {
        label: 'Shape', aria: 'Primitive shape',
        primitives: [
          { value: 'box', label: 'Box' },
          { value: 'sphere', label: 'Sphere' },
          { value: 'cylinder', label: 'Cylinder' },
          { value: 'torus', label: 'Torus' },
          { value: 'cone', label: 'Cone' },
          { value: 'plane', label: 'Plane' },
          { value: 'ellipsoid', label: 'Ellipsoid' },
          { value: 'superellipsoid', label: 'Superellipsoid' },
          { value: 'torusKnot', label: 'Torus Knot' },
          { value: 'capsule', label: 'Capsule' },
          { value: 'pyramid', label: 'Pyramid' },
          { value: 'solid', label: 'Polyhedron' },
        ],
      },
      style: {
        // U9 — the first dropdown picks the KIND of fill (hatch / crosshatch /
        // contour / spiral / stipple / wireframe / none); the Fill Style row
        // beneath it picks the tone law that KIND is drawn with. Calling the
        // first one "Fill" made the second unnameable, so it is "Type".
        mapper: { label: 'Type', aria: 'Fill type' },
        fillStyle: {
          label: SCENE_FILL_STYLES.LABEL,
          aria: SCENE_FILL_STYLES.ARIA,
        },
        // sf-w4 — Stroke Fill sits directly beneath Fill Style, on BOTH the
        // contextual bar and the docked Style tab. Re-exported from
        // STROKE_FILL_STYLES above so the two surfaces cannot drift apart,
        // exactly as `fillStyle` re-exports SCENE_FILL_STYLES.
        strokeFill: {
          label: STROKE_FILL_STYLES.LABEL,
          aria: STROKE_FILL_STYLES.ARIA,
        },
        pen: { label: 'Pen', aria: 'Style pen', inherit: SCENE_PEN_INHERIT },
        angle: { label: 'Angle', aria: 'Hatch angle' },
        density: { label: 'Density', aria: 'Fill density' },
        reset: { label: 'Reset override', tooltip: 'Clear this object’s style override' },
        // I6 — Border (silhouette outline) relocated here from the Highlight
        // flyout. Writes obj.border.* (a per-object field, not style.params).
        borderHead: 'Border',
        border: { label: 'Border', aria: 'Silhouette border' },
        borderStrength: { label: 'Weight', aria: 'Border strength' },
        // Offset shifts the border ring in/out of the silhouette: negative
        // pulls it inward, positive pushes it outward. mm; obj.border.offset.
        borderOffset: { label: 'Offset', aria: 'Border offset in millimeters — negative inward, positive outward' },
        borderPen: { label: 'Pen', aria: 'Border pen', inherit: SCENE_PEN_INHERIT },
        onOff: [{ value: 'off', label: 'Off' }, { value: 'on', label: 'On' }],
        mappers: [
          { value: 'none', label: 'Outline only' },
          { value: 'wireframe', label: 'Wireframe' },
          { value: 'hatch', label: 'Hatch' },
          { value: 'crosshatch', label: 'Crosshatch' },
          { value: 'contour', label: 'Contour' },
          { value: 'spiral', label: 'Spiral' },
          { value: 'stipple', label: 'Stipple' },
        ],
        // Mappers that expose Angle (hatch families) and Density (all fills).
        angleMappers: ['hatch', 'crosshatch'],
        fillMappers: ['hatch', 'crosshatch', 'contour', 'spiral', 'stipple'],
      },
      shadow: {
        // The flyout has two parts: what THIS object does, and the settings the
        // whole scene's shadows share. The headings keep them from reading as one
        // list of per-object knobs.
        objectHead: 'This object',
        sceneHead: 'Scene shadows',
        cast: { label: SCENE_CAST_SHADOW.label, aria: SCENE_CAST_SHADOW.aria, note: SCENE_RECEIVE_SHADOW.castNote },
        receive: { label: SCENE_RECEIVE_SHADOW.label, aria: SCENE_RECEIVE_SHADOW.aria },
        castOptions: SCENE_CAST_SHADOW.options,
        mode: { label: 'Mode', aria: 'Shadow mode (additive hatch or inverse ground-fill thinning)' },
        modeOptions: [{ value: 'additive', label: 'Additive' }, { value: 'inverse', label: 'Inverse' }],
        // RC1 — Angle is the bearing of the FILL LINES drawn inside the shadow
        // region. It restyles the shadow; it does NOT move it. (Aiming the sun
        // is a LIGHTING concern — the Sun child layer, the on-canvas light
        // gizmo, or dragging the shadow itself.) The pre-RC1 strings here said
        // "sun bearing" / "Scene-wide (sun)" and both ctxbar and panel had to
        // override them locally; this config is now the single source of truth.
        angle: { label: 'Angle', aria: 'Shadow fill angle (scene-wide)', note: 'Direction of the shadow fill lines.' },
        // When on, shadows.js derives the fill bearing from the light travel
        // direction, which makes the manual Angle dial inert — the flyout then
        // shows derivedNote instead of the dial.
        follow: {
          label: 'Follow light',
          aria: 'Shadow fill angle follows the light bearing',
          derivedNote: 'Angle is derived from the light bearing.',
        },
        style: { label: 'Line type', aria: 'Shadow line type' },
        styleOptions: [
          { value: 'solid', label: 'Solid' }, { value: 'dashed', label: 'Dashed' },
          { value: 'dotted', label: 'Dotted' }, { value: 'dashdot', label: 'Dash-dot' },
        ],
        pen: { label: 'Pen', aria: 'Shadow pen', inherit: SCENE_PEN_INHERIT },
        density: { label: 'Density', aria: 'Shadow density' },
        layers: { label: 'Layers', aria: 'Shadow penumbra layers' },
        layerOptions: [{ value: 'off', label: 'Off' }, { value: '2', label: '2' }, { value: '3', label: '3' }, { value: '4', label: '4' }],
        // fs-e3 — Fill Style (tone-law) on the shadow's flat hatch. Shares the
        // SCENE_FILL_STYLES roster/copy so the ctxbar flyout and the docked
        // panel cannot drift; the offered list is filtered through
        // Shadows.toneLawApplies (see SHADOW_NOTE above for why).
        toneLaw: { label: SCENE_FILL_STYLES.LABEL, aria: SCENE_FILL_STYLES.SHADOW_ARIA },
        toneLawNote: SCENE_FILL_STYLES.SHADOW_NOTE,
        // fs-q1 — replaces the toneLaw row entirely (see buildShadowBody) when
        // Shadows.shadowFillStyleApplies says the row would do nothing.
        toneLawInertNote: SCENE_FILL_STYLES.SHADOW_LAYERS_NOTE,
        // Unit D (stroke-fill handoff item D) — shadows falling on OTHER
        // objects' own surfaces (per-sample Regions.combinedIntensity shadow
        // term, Scene3D.ShadowReceive). Off by default: it is O(objects^2)
        // per frame (every object tests every other as a candidate
        // occluder), so the (i) note below warns about render cost before a
        // user opts in — same copy pattern as the Fill Style (i) above.
        receiveOnObjects: { label: 'Objects receive shadows', aria: 'Objects receive shadows from other objects' },
        receiveOnObjectsNote: SCENE_RECEIVE_ON_OBJECTS_NOTE,
      },
      highlight: {
        treatment: { label: 'Treatment', aria: 'Highlight treatment' },
        // Shared with the 3D panel — see SCENE_HIGHLIGHT above. Do not fork.
        treatments: SCENE_HIGHLIGHT.TREATMENTS,
        strength: { label: 'Highlight density', aria: 'Highlight density' },
        pen: { label: 'Pen', aria: 'Highlight pen', inherit: SCENE_PEN_INHERIT },
        // I7 — when the treatment is "Alt fill" the flyout reveals this picker so
        // the alternate fill drawn in the highlight region is configurable (not a
        // fixed default). Mirrors params.js ALT_FILL_MAPPERS.
        altFill: { label: 'Alt fill', aria: 'Alternate fill mapper' },
        // U5 (R3-6): Hatch + Crosshatch are one `Lines` option with Layers 1 | 2.
        altFillMappers: [
          { value: 'lines', label: 'Lines' },
          { value: 'contour', label: 'Contour' },
          { value: 'spiral', label: 'Spiral' },
          { value: 'stipple', label: 'Stipple' },
        ],
        altFillLayers: { label: 'Layers', aria: 'Alternate fill line layers', options: [{ value: 1, label: '1' }, { value: 2, label: '2' }] },
        line: { label: 'Line', aria: 'Highlight line type' },
        thinBy: { label: 'Thin by', aria: 'Highlight thinning granularity' },
      },
      xray: {
        mode: { label: 'X-ray', aria: 'Object visibility' },
        modeOptions: [{ value: 'solid', label: 'Solid' }, { value: 'xray', label: 'X-ray' }],
        backFaces: { label: 'Back faces', aria: 'Show far surface' },
        backDensity: { label: 'Back density', aria: 'Far-surface density' },
        backLine: { label: 'Back line', aria: 'Far-surface line style' },
        pen: { label: 'Back pen', aria: 'Far-surface pen', inherit: SCENE_PEN_INHERIT },
        // U5 (R3-3): no 'Solid' — an occluded line always drew dashed.
        lineOptions: [
          { value: 'dashed', label: 'Dashed' }, { value: 'dotted', label: 'Dotted' }, { value: 'dashdot', label: 'Dash-dot' },
        ],
        onOff: [{ value: 'off', label: 'Off' }, { value: 'on', label: 'On' }],
        disabledHint: 'Set X-ray on to edit',
        // X-ray shows the FAR SURFACE through the near one, so it needs a
        // surface fill to show. scene3d.js emits the back-face family only for a
        // fill mapper (style.fillMappers above); under None / Wireframe the
        // x-ray output is identical to solid, so the back-face rows are removed
        // and this says why instead of leaving four dead controls on screen.
        needsFillHint: 'Back faces need a surface fill — set Style ▸ Fill.',
      },
    },

    // ── Align flyout (TB-5) — reuses the docked multi-selection panel's
    // `.align-btn[data-align-op]` buttons (identical geometry path). `op` maps
    // to the panel's data-align-op value; the flyout dispatches a click on the
    // matching docked button, so behavior stays byte-identical.
    align: {
      title: 'Align',
      groups: [
        {
          label: 'Align objects',
          actions: [
            { op: 'alignLeft', tooltip: 'Align left edges', icon: 'alignLeft' },
            { op: 'alignCenterH', tooltip: 'Align horizontal centers', icon: 'alignCenterH' },
            { op: 'alignRight', tooltip: 'Align right edges', icon: 'alignRight' },
            { op: 'alignTop', tooltip: 'Align top edges', icon: 'alignTop' },
            { op: 'alignCenterV', tooltip: 'Align vertical centers', icon: 'alignCenterV' },
            { op: 'alignBottom', tooltip: 'Align bottom edges', icon: 'alignBottom' },
            { op: 'alignCenterBoth', tooltip: 'Align centers (both axes)', icon: 'alignCenterBoth' },
          ],
        },
        {
          label: 'Distribute',
          actions: [
            { op: 'distributeCenterH', tooltip: 'Distribute centers horizontally', icon: 'distributeH' },
            { op: 'distributeCenterV', tooltip: 'Distribute centers vertically', icon: 'distributeV' },
          ],
        },
      ],
    },

    // ── TB-2: "Show panel" pulse targets per context kind ──────────────────
    // selector = the docked panel element pulsed; tab = optional right-pane tab
    // to switch to (null = leave current tab). Wayfinding, not navigation.
    showPanel: {
      idle: { selector: '#right-pane', tab: null },
      'single-algo': { selector: '#right-pane', tab: 'layers' },
      'single-path': { selector: '#right-pane', tab: 'layers' },
      'single-shape': { selector: '#right-pane', tab: 'layers' },
      'single-text': { selector: '#right-pane', tab: 'layers' },
      multi: { selector: '#right-pane', tab: 'layers' },
      group: { selector: '#right-pane', tab: 'layers' },
      direct: { selector: '#right-pane', tab: 'layers' },
      'scene-object': { selector: '#right-pane', tab: 'layers' },
      'scene-face': { selector: '#right-pane', tab: 'layers' },
      'scene-edge': { selector: '#right-pane', tab: 'layers' },
    },

    // TB-7: the docked panel that hosts the full text controls (family/style
    // pickers + size). The bar's family/style chips are wayfinding into this
    // panel — the full inline pickers are deferred to Lane J (TXT-3…5). Text
    // params render into the left pane (#left-pane / #left-panel-content).
    textPanel: { selector: '#left-pane' },

    // TB-3: real DOM trigger that opens Document Setup (File ▸ Document Setup).
    documentSetupTrigger: '#btn-settings',

    // In-app help anchor (Quick help). The help modal is opened by name; the
    // Task Bar section id lives here so the string is centralized.
    help: { sectionId: 'context-bar', fallbackTitle: 'Contextual Task Bar' },

    // ── TB-8: persistence key (self-contained cookie/localStorage; also kept
    // on Vectura.SETTINGS.contextBar so it lives in the canonical settings
    // object per spec). See context-bar.js for the interface request to fold
    // this into the App preference snapshot for .vectura round-trip.
    storageKey: 'vectura-context-bar',

    // ── Inline SVG icons (currentColor; sized in svg()) ────────────────────
    icons: {
      grip: svg('<circle cx="7" cy="5" r="0.9"/><circle cx="7" cy="10" r="0.9"/><circle cx="7" cy="15" r="0.9"/><circle cx="12" cy="5" r="0.9"/><circle cx="12" cy="10" r="0.9"/><circle cx="12" cy="15" r="0.9"/>'),
      overflow: svg('<circle cx="4.5" cy="10" r="1"/><circle cx="10" cy="10" r="1"/><circle cx="15.5" cy="10" r="1"/>'),
      // Pen-tool nib: the Draw button activates the pen tool, so it gets the
      // nib glyph (diamond nib + ink hole) rather than a pencil.
      draw: svg('<path d="M10 1.8L16.8 8.5L12.3 18.2H7.7L3.2 8.5Z"/><circle cx="10" cy="9.7" r="1.4" fill="currentColor" stroke="none"/>'),
      // Add Layer: a module grid with a plus in the fourth cell, distinct
      // from `changeAlgo`'s plain 2×2 grid.
      addLayer: svg('<rect x="3" y="3" width="6" height="6" rx="1"/><rect x="11" y="3" width="6" height="6" rx="1"/><rect x="3" y="11" width="6" height="6" rx="1"/><path d="M14 11v6M11 14h6"/>'),
      documentSetup: svg('<rect x="4" y="3" width="12" height="14" rx="1.5"/><path d="M7 7h6M7 10h6M7 13h4"/>'),
      editPath: svg('<path d="M4 15l7-7"/><rect x="3" y="14" width="2.4" height="2.4" rx="0.3"/><rect x="10.6" y="6.4" width="2.4" height="2.4" rx="0.3"/><circle cx="15" cy="4.5" r="1.2"/>'),
      // Algorithm-layer affordances. changeAlgo: a 2×2 module grid (pick another
      // generator). presets: stacked cards. randomize: a five-pip die face.
      // expand: four corner arrows fanning outward (explode into a group).
      changeAlgo: svg('<rect x="3" y="3" width="5.6" height="5.6" rx="1"/><rect x="11.4" y="3" width="5.6" height="5.6" rx="1"/><rect x="3" y="11.4" width="5.6" height="5.6" rx="1"/><rect x="11.4" y="11.4" width="5.6" height="5.6" rx="1"/>'),
      presets: svg('<rect x="4" y="7" width="9" height="8" rx="1"/><path d="M7 7V5.4A1.4 1.4 0 0 1 8.4 4h6.2A1.4 1.4 0 0 1 16 5.4v6.2A1.4 1.4 0 0 1 14.6 13H13"/>'),
      randomize: svg('<rect x="4" y="4" width="12" height="12" rx="2.6"/><circle cx="7.6" cy="7.6" r="0.95" fill="currentColor" stroke="none"/><circle cx="12.4" cy="7.6" r="0.95" fill="currentColor" stroke="none"/><circle cx="10" cy="10" r="0.95" fill="currentColor" stroke="none"/><circle cx="7.6" cy="12.4" r="0.95" fill="currentColor" stroke="none"/><circle cx="12.4" cy="12.4" r="0.95" fill="currentColor" stroke="none"/>'),
      expand: svg('<path d="M8 4H4v4"/><path d="M12 4h4v4"/><path d="M8 16H4v-4"/><path d="M12 16h4v-4"/><path d="M8.5 8.5l-3-3M11.5 8.5l3-3M8.5 11.5l-3 3M11.5 11.5l3 3"/>'),
      stroke: svg('<path d="M4 6h12M4 10h12M4 14h12"/>'),
      shapeRect: svg('<rect x="4" y="6" width="12" height="8" rx="2"/>'),
      shapePolygon: svg('<path d="M10 3l6 4.4-2.3 7H6.3L4 7.4z"/>'),
      lock: svg('<rect x="4.5" y="9" width="11" height="7" rx="1.2"/><path d="M6.8 9V6.8a3.2 3.2 0 0 1 6.4 0V9"/>'),
      unlock: svg('<rect x="4.5" y="9" width="11" height="7" rx="1.2"/><path d="M6.8 9V6.8a3.2 3.2 0 0 1 6.2-0.8"/>'),
      makeMask: svg('<circle cx="10" cy="10" r="6"/><path d="M10 4v12"/>'),
      group: svg('<rect x="4" y="4" width="7" height="7" rx="1"/><rect x="9" y="9" width="7" height="7" rx="1"/>'),
      ungroup: svg('<rect x="3.5" y="3.5" width="6" height="6" rx="1"/><rect x="10.5" y="10.5" width="6" height="6" rx="1" stroke-dasharray="2 1.6"/>'),
      isolate: svg('<rect x="3.5" y="5" width="13" height="10" rx="1.5"/><path d="M8 10h4M10 8v4"/>'),
      align: svg('<path d="M4 4v12"/><rect x="6" y="6" width="6" height="3" rx="0.6"/><rect x="6" y="11" width="9" height="3" rx="0.6"/>'),
      simplify: svg('<path d="M3 13c3 0 3-6 6-6s3 6 8 0"/>'),
      smooth: svg('<path d="M3 14c4-1 4-8 8-8"/><path d="M11 6c3 0 3 6 6 6" opacity="0.55"/>'),
      anchorAdd: svg('<path d="M10 5v10M5 10h10"/><rect x="8.4" y="8.4" width="3.2" height="3.2" fill="currentColor" stroke="none"/>'),
      anchorDelete: svg('<path d="M5 10h10"/><rect x="8.4" y="8.4" width="3.2" height="3.2" fill="currentColor" stroke="none"/>'),
      anchorConnect: svg('<circle cx="5" cy="10" r="1.6"/><circle cx="15" cy="10" r="1.6"/><path d="M6.6 10h6.8"/>'),
      anchorCut: svg('<path d="M4 7l12 6M4 13l12-6"/><circle cx="5" cy="6" r="1.4"/><circle cx="5" cy="14" r="1.4"/>'),
      anchorCorner: svg('<path d="M4 16V6h10"/><rect x="2.6" y="14.6" width="2.8" height="2.8" fill="currentColor" stroke="none"/>'),
      anchorSmooth: svg('<path d="M4 16C4 9 9 5 16 5"/><circle cx="4" cy="16" r="1.4" fill="currentColor" stroke="none"/>'),
      // Point Type: a "T" sitting on a baseline (no frame).
      pointType: svg('<path d="M5 6h10M10 6v9"/><path d="M4 16h12" opacity="0.55"/>'),
      // Area Type: a "T" inside a text frame (box).
      areaType: svg('<rect x="3.5" y="4" width="13" height="12" rx="1"/><path d="M7 8h6M10 8v5" />'),
      // Hollow-outline "T" glyph — a block T drawn as a closed outline (fill:none
      // + stroke), reading as "convert type to outlines".
      outlineText: svg('<path d="M3.5 4H16.5V7H11.7V16.5H8.3V7H3.5Z"/>'),
      // Align/distribute flyout glyphs.
      alignLeft: svg('<path d="M4 3v14"/><rect x="6" y="5" width="8" height="3" rx="0.6"/><rect x="6" y="12" width="5" height="3" rx="0.6"/>'),
      alignCenterH: svg('<path d="M10 3v14"/><rect x="5" y="5" width="10" height="3" rx="0.6"/><rect x="7" y="12" width="6" height="3" rx="0.6"/>'),
      alignRight: svg('<path d="M16 3v14"/><rect x="6" y="5" width="8" height="3" rx="0.6"/><rect x="9" y="12" width="5" height="3" rx="0.6"/>'),
      alignTop: svg('<path d="M3 4h14"/><rect x="5" y="6" width="3" height="8" rx="0.6"/><rect x="12" y="6" width="3" height="5" rx="0.6"/>'),
      alignCenterV: svg('<path d="M3 10h14"/><rect x="5" y="5" width="3" height="10" rx="0.6"/><rect x="12" y="7" width="3" height="6" rx="0.6"/>'),
      alignBottom: svg('<path d="M3 16h14"/><rect x="5" y="6" width="3" height="8" rx="0.6"/><rect x="12" y="9" width="3" height="5" rx="0.6"/>'),
      alignCenterBoth: svg('<path d="M10 3v14"/><path d="M3 10h14"/><rect x="7" y="7" width="6" height="6" rx="0.6"/>'),
      distributeH: svg('<rect x="3" y="6" width="3" height="8" rx="0.6"/><rect x="8.5" y="6" width="3" height="8" rx="0.6"/><rect x="14" y="6" width="3" height="8" rx="0.6"/>'),
      distributeV: svg('<rect x="6" y="3" width="8" height="3" rx="0.6"/><rect x="6" y="8.5" width="8" height="3" rx="0.6"/><rect x="6" y="14" width="8" height="3" rx="0.6"/>'),
      // 3D Scene Studio scene-context glyphs.
      // fs-s1 — lucide 'copy' (paste verbatim via lucide(), 24-grid).
      sceneDuplicate: lucide('<rect width="14" height="14" x="8" y="8" rx="2" ry="2" /><path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2" />'),
      // fs-s1 — lucide 'trash'.
      sceneDelete: lucide('<path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6" /><path d="M3 6h18" /><path d="M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" />'),
      sceneDrop: svg('<path d="M10 3v8M6.8 8l3.2 3 3.2-3"/><path d="M3.5 15.5h13"/>'),
      sceneVisibility: svg('<rect x="4" y="6" width="12" height="9" rx="1" stroke-dasharray="2.4 1.8"/><path d="M4 6l3-2.5h12l-3 2.5"/>'),
      sceneSelectFaces: svg('<path d="M10 2.8l6.2 3.6v7.2L10 17.2 3.8 13.6V6.4Z"/><path d="M3.8 6.4L10 10l6.2-3.6M10 10v7.2"/>'),
      sceneClearStyle: svg('<rect x="4" y="4" width="9" height="9" rx="1"/><path d="M12 12l4.5 4.5M16.5 12L12 16.5"/>'),
      // fs-s1 — lucide 'rotate-3d'. Transform-gizmo stand-in for the non-print
      // helper decoration the toggle hides/shows (gizmo, selection outline,
      // bbox handles, light helpers, orbit pad).
      sceneHelpers: lucide('<path d="m15.194 13.707 3.814 1.86-1.86 3.814" /><path d="M16.47214 7.52786 A 5 10 0 1 0 13 21.79796" /><path d="M21.79796 11 A 10 5 0 1 0 19 15.57071" />'),
      // fs-s1 — icon-only Shape/Style/Shadow/Highlight pills (persistent
      // scene-object dropdowns, ask #8). Lucide 'scan-box', 'line-style',
      // 'parasol', 'eclipse' respectively, pasted verbatim.
      sceneShape: lucide('<path d="M12 12v5.5" /><path d="M17 3h2a2 2 0 012 2v2" /><path d="M21 17v2a2 2 0 01-2 2h-2" /><path d="M3 7V5a2 2 0 012-2h2" /><path d="M7 21H5a2 2 0 01-2-2v-2" /><path d="M7.264 9.252 12 12l4.737-2.748" /><path d="M7.995 8.514A2 2 0 007 10.244v3.516a2 2 0 00.996 1.73l3 1.74a2 2 0 002.008 0l3-1.74A2 2 0 0017 13.76v-3.517a2 2 0 00-.995-1.73l-3-1.742a2 2 0 00-1.892-.064z" />'),
      sceneStyle: lucide('<path d="M11 5h2" /><path d="M15 12h6" /><path d="M19 5h2" /><path d="M3 12h6" /><path d="M3 19h18" /><path d="M3 5h2" />'),
      sceneShadow: lucide('<path d="M12.5 11.134 18.196 21" /><path d="M20.425 5.299a10 10 0 0 0-16.941 9.78c.183.563.843.774 1.355.478L20.16 6.711c.512-.296.66-.973.264-1.413" /><path d="M21 21H3" />'),
      sceneHighlight: lucide('<circle cx="12" cy="12" r="10" /><path d="M12 2a7 7 0 1 0 10 10" />'),
      // fs-u1 — lucide 'mirror-rectangular'. Completes the icon-only conversion
      // of the persistent Shape/Style/Shadow/Highlight/X-ray pill row.
      sceneXray: lucide('<path d="M11 6 8 9" /><path d="m16 7-8 8" /><rect x="4" y="2" width="16" height="20" rx="2" />'),
    },
  };
})();
