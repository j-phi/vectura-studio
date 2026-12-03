/**
 * scene3d algorithm — 3D Scene Studio Phase 1 orchestrator.
 *
 * Pipeline (spec §6): S1 assemble (Scene3D.Scene) → S2 project → S3 classify
 * edges (Scene3D.Edges) → S6 visibility (Scene3D.HLR flat-face fast path,
 * Scene3D.Depth fallback) → emit paths stamped with the CONTRACT B meta
 * channel (kind sceneFace/sceneEdge/sceneFill + sceneTarget + penId).
 *
 * Style resolution routes through Vectura.Scene3D.StyleCascade (CONTRACT C,
 * owned by stream 1B) when present; a neutral { penId: null, mapper: 'none' }
 * fallback keeps this stream self-sufficient. Phase 1 mappers: none | hatch |
 * wireframe.
 *
 * Determinism (A-17): no randomness anywhere — the same params + bounds
 * produce byte-identical output.
 */
(() => {
  const Vectura = (window.Vectura = window.Vectura || {});
  const G3 = Vectura.Geometry3D;
  window.Vectura.AlgorithmRegistry = window.Vectura.AlgorithmRegistry || {};

  const { finite, clamp, pathWithMeta, markHidden, hatchPolygon,
    v, add, sub, mul, dot, cross, normalize,
    strokeTreatment, applyStrokeTreatment, overstrokeCopy, NO_STROKE_TREATMENT } = G3;

  // Support-plane depth is exact, so the anti-z-fight bias can sit just above
  // fp/perspective-fit noise. A large bias grows "whisker" stubs where hidden
  // edges leave a silhouette corner (the covering face's plane depth converges
  // to the edge's own depth there). The depth-buffer fallback floors this to
  // 0.5 internally (quantized cells need the headroom).
  const HLR_BIAS = 0.05;
  // F5 law-draft tier: pen scale for the mono (single-pen lattice) laws, whose
  // every pitch, grid cell and seed spacing derives from the pen. 2.5 cuts
  // their marks ~4x during a drag while keeping the same structure (measured
  // in Chrome: turingStripe 458 -> 135 ms, mezzoRegion 386 -> 211 ms).
  const MONO_DRAFT_PEN_SCALE = 2.5;
  // The same tier also coarsens the mono SUBSTRATE (surface-fill-mono.js
  // `makeCtx`), which the pen scale does not touch: the chart lattice that `inv`
  // seeds Newton from (96x96 base, refined to 0.75 mm on paper) and the
  // fallback-seed list were rebuilt every frame at full size. Halving the base
  // grid, doubling the refinement target and striding the seeds by 2x cuts the
  // lattice ~4x; Newton still converges from the wider seeds (inv's 0.30 mm
  // tolerance is unchanged). Draft only: the settled 'full' compose passes no
  // `substrateDraft`, so it and every export stay byte-identical.
  const MONO_DRAFT_LG_SCALE = 0.5;
  const MONO_DRAFT_LAT_MM_SCALE = 2;
  const MONO_DRAFT_SEED_STRIDE_SCALE = 2;
  const MONO_DRAFT_SUBSTRATE = Object.freeze({
    lgScale: MONO_DRAFT_LG_SCALE,
    latMMScale: MONO_DRAFT_LAT_MM_SCALE,
    seedStrideScale: MONO_DRAFT_SEED_STRIDE_SCALE,
  });
  const isMonoToneLaw = (law) => {
    const M = Vectura.Scene3D && Vectura.Scene3D.SurfaceFillMono;
    return Boolean(M && typeof M.isMono === 'function' && M.isMono(law));
  };
  // Emission floor (document mm): visibility crumbs shorter than this draw as
  // dots at best on a plotter and are usually corner-transition artifacts.
  const MIN_RUN_MM = 0.6;
  // F7/A2 — analytic self-occlusion test tuning (document mm), torus only.
  // `Scene3D.TorusOcclusion.buildSelfOcclusionTest` (unit A2 rewrite — see
  // that module's own header) classifies a sample against a dense analytic
  // near/far FIELD instead of casting dilated rays: a screen cell only
  // counts as genuine self-occlusion territory when its own near/far sheets
  // differ by more than `TORUS_SELF_OCCLUDE_GAP_MM` (filtering ordinary
  // local-curvature depth variation), and a sample is occluded only when its
  // z reads below that cell's near/far MIDPOINT by at least
  // `TORUS_SELF_OCCLUDE_MARGIN_MM` (absorbing a ribbon outline/wall/fill
  // vertex's own legitimate drift off its originating centreline — up to
  // roughly the ribbon's own half-width, measured up to 2.3mm; see
  // `docs/stroke-fill-handoff.md` finding 1). Every GENUINE self-occlusion
  // crossing measured on this fixture (the torus's near tube wall hiding its
  // own far wall through the inner hole) has a real depth gap of 20mm or
  // more, so the 8mm gap floor (identical to the F7 oracle's own
  // `OVERLAP_GAP_MM` — `tests/helpers/scene3d-torus-hole-oracle.js`) clears
  // it with margin to spare: any qualifying cell's midpoint sits at least
  // 4mm below its near depth, comfortably above the largest measured
  // ribbon-vertex drift (2.3mm), so real near-sheet ink never crosses it.
  // See `Scene3D.TorusOcclusion`'s own `DEFAULT_GAP_MM`/`DEFAULT_MARGIN_MM`
  // for the full reasoning; both are exposed here only so a future tuning
  // pass has one place to look.
  const TORUS_SELF_OCCLUDE_GAP_MM = 8;
  const TORUS_SELF_OCCLUDE_MARGIN_MM = 1;
  // ── §0 — A FACET IS RULED, NOT MERELY MARKED ───────────────────────────────
  // The fewest rulings that read as a FILL rather than as bare paper with a line
  // on it. Two parallel lines are a stripe; the third is the first that gives
  // the facet an interior. Consumed only by the carrier-family grant in
  // `faceHatchLines`, and always bounded above by the facet's own
  // `Regions.formCeiling(zone)`, so it can lighten no zone past a darker one and
  // can never fire on a facet Density has already ruled. See the grant.
  const FACET_MIN_RULINGS = 3;

  const runLength = (pts) => {
    let len = 0;
    for (let i = 1; i < pts.length; i++) len += Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y);
    return len;
  };

  // ── CtS I5 — depth-slice ('contourSlice') geometry + budgets ────────────────
  // Slice an assembled mesh with parallel planes (topographic cross-sections),
  // mirroring topoform's trianglePlaneSegment cut math (topoform.js:132-147) but
  // generalized to an arbitrary plane orientation and working directly in WORLD
  // space, so every cut point projects to an EXACT camera depth for HLR.
  //
  // Anti-hang backstop ONLY: slicing by N planes costs triCount × planes cheap
  // world-space cuts. This cap is set high enough that it NEVER bites at
  // primitiveDetail ≤ 100 (a detail-100 topoform is ~40k faces ≈ 80k tris; even
  // at the max 120 planes that is ~9.6M cuts, well under the budget) — so the
  // effective plane count stays a pure function of sliceCount. It exists only to
  // stop a truly pathological (programmatic, out-of-slider-range) detail from
  // hanging. The real render cost is the HLR clip work, bounded in the pass.
  const SLICE_TRI_BUDGET = 24000000;

  // buildSliceSegments({ world, faces, front?, sliceCount, sliceRotate, sliceTilt })
  //   world       [{x,y,z}]  world-space vertices (record.world)
  //   faces       [[i,j,k…]] index faces (record.faceIndexArrays); quads+ fan
  //   front       [bool]     per-face front flag (record.faces[i].front), 1:1
  //   sliceCount             plane count (clamped 2..120, then arithmetic-capped)
  //   sliceRotate/Tilt (deg) plane orientation (topoform planeRotate/planeTilt)
  // Returns { segments: [{ a:{x,y,z}, b:{x,y,z}, front, plane }], planes }. Each
  // segment is tagged with its 1-based `plane` index so the caller can link the
  // per-triangle cuts of a single plane into continuous contour polylines (the
  // 2D linkSegments key is only unique WITHIN a plane). Pure + deterministic (no
  // RNG). A plane outside [minD,maxD] never crosses a face, so only in-range
  // planes emit segments.
  const buildSliceSegments = (opts = {}) => {
    const world = Array.isArray(opts.world) ? opts.world : [];
    const faces = Array.isArray(opts.faces) ? opts.faces : [];
    const front = Array.isArray(opts.front) ? opts.front : null;
    if (!world.length || !faces.length) return { segments: [], planes: 0 };
    let count = Math.max(2, Math.round(finite(opts.sliceCount, 26)));
    // Plane normal = world +z after rotate(yaw:sliceRotate, pitch:sliceTilt),
    // matching rotatePoint's yaw→pitch order (geometry3d.js). Cutting on the
    // scalar d = v·N keeps the crossing point in world space (no inverse
    // rotation), so its projected depth is exact.
    const yr = (finite(opts.sliceRotate, 0) * Math.PI) / 180;
    const pr = (finite(opts.sliceTilt, 0) * Math.PI) / 180;
    const cy = Math.cos(yr); const sy = Math.sin(yr);
    const cp = Math.cos(pr); const sp = Math.sin(pr);
    const nx = -sy * cp; const ny = sp; const nz = cy * cp;
    const d = new Array(world.length);
    let minD = Infinity; let maxD = -Infinity;
    for (let i = 0; i < world.length; i++) {
      const w = world[i];
      const dv = w.x * nx + w.y * ny + w.z * nz;
      d[i] = dv;
      if (dv < minD) minD = dv;
      if (dv > maxD) maxD = dv;
    }
    let triCount = 0;
    for (let f = 0; f < faces.length; f++) triCount += Math.max(0, faces[f].length - 2);
    if (triCount > 0) {
      const planeCap = Math.max(2, Math.floor(SLICE_TRI_BUDGET / triCount));
      if (count > planeCap) count = planeCap;
    }
    const span = (maxD - minD) || 1;
    const segments = [];
    const edgeCross = (va, vb, dva, dvb, level, pts) => {
      const ea = dva - level;
      const eb = dvb - level;
      if (Math.abs(ea) < 1e-6) pts.push({ x: va.x, y: va.y, z: va.z });
      if (ea * eb < 0) {
        const t = Math.abs(ea) / (Math.abs(ea) + Math.abs(eb));
        pts.push({ x: va.x + (vb.x - va.x) * t, y: va.y + (vb.y - va.y) * t, z: va.z + (vb.z - va.z) * t });
      }
    };
    // W-29 — a plane level that lands EXACTLY on a mesh vertex (e.g. a
    // z-symmetric faceted solid whose vertex ring sits at exactly
    // ±maxD/3 with sliceCount 26, hitting levels 9 and 18) makes
    // edgeCross's on-plane branch (`Math.abs(ea) < 1e-6`) push that vertex
    // once per incident fan triangle, producing zero-length segments and
    // odd-degree/high-degree nodes at that vertex. `linkSegments`'s greedy
    // walk then abandons the extra incident edges, leaving an OPEN ring
    // that dangles mid-facet — the user-reported open end on the buckyball
    // (docs/3d-audit/lane-reports/W-27c-0-W-29-plan.md §2). Nudging the
    // level a few nanometres off any coincident vertex makes the cut
    // strictly transversal there (every fan triangle now contributes a
    // normal two-point crossing), restoring degree-2 nodes and closed
    // rings, without moving the plane count or any other plane's position.
    // Bounded to 8 tries (matches the plan's measured worst case of 1) so a
    // pathological mesh can't loop; if 8 nudges still land on a vertex the
    // level is used as-is (the on-plane branch stays as a safety net).
    const VEPS = Math.max(1e-9, span * 1e-7);
    for (let level = 1; level <= count; level++) {
      let z = minD + (level / (count + 1)) * span;
      for (let nudgeTries = 0; nudgeTries < 8; nudgeTries++) {
        let onVertex = false;
        for (let i = 0; i < d.length; i++) {
          if (Math.abs(d[i] - z) < VEPS) { onVertex = true; break; }
        }
        if (!onVertex) break;
        z += 2 * VEPS;
      }
      for (let f = 0; f < faces.length; f++) {
        const face = faces[f];
        const isFront = front ? front[f] !== false : true;
        // Fan-triangulate the (quad+) face; cut each triangle at z.
        for (let t = 1; t + 1 < face.length; t++) {
          const ia = face[0]; const ib = face[t]; const ic = face[t + 1];
          const pa = world[ia]; const pb = world[ib]; const pc = world[ic];
          if (!pa || !pb || !pc) continue;
          const pts = [];
          edgeCross(pa, pb, d[ia], d[ib], z, pts);
          if (pts.length < 2) edgeCross(pb, pc, d[ib], d[ic], z, pts);
          if (pts.length < 2) edgeCross(pc, pa, d[ic], d[ia], z, pts);
          if (pts.length < 2) continue;
          segments.push({ a: pts[0], b: pts[1], front: isFront, plane: level });
        }
      }
    }
    return { segments, planes: count };
  };

  // FIXED HLR work budget for the contourSlice pass, expressed in OCCLUDER-TESTS.
  // clipPath resamples each path every ~SLICE_SAMPLE_STEP mm and tests every
  // sample against every occluder face, so the true cost of clipping a path is
  // (pathLength / step) × occluders — NOT "one test per segment": a long linked
  // ring costs its length in samples (up to ~400 per straight span), so a naive
  // clip-CALL count undercounts by that per-clip sample factor. The pass tracks
  // this actual cost and, once the budget is spent, emits the remaining front
  // rings RAW (un-occluded) so every plane still draws — only occlusion fidelity
  // degrades on a pathological (detail > 100) density. The plane count is never
  // touched, so it stays a pure function of sliceCount (camera pose, occluder
  // count, other scene objects, and draft-vs-full never change it).
  const SLICE_SAMPLE_STEP = 2.5; // mirrors HLR SAMPLE_STEP (hlr.js)
  const SLICE_CLIP_WORK = 35000000;

  // ── W-27 — polygonal contourSlice rings on smooth surfaces ──────────────────
  // buildSliceSegments emits the RAW triangle-cut crossing points verbatim: a
  // ring's vertex count is however many mesh edges the plane happens to cross,
  // which near a pole (few, long, oblique edges) can be as few as 4-7 points
  // with 45-60° exterior turns — a visibly polygonal "ring" on what is, in the
  // source surface, a perfect circle. `Engine._applySceneCurveFinish` cannot
  // reliably rescue this after the fact: `reduceAnchors` (geometry-utils.js)
  // marks each genuinely sharp turn `corner: true` and leaves it UNROUNDED —
  // correct behaviour for a real corner, but exactly wrong for a mesh-crossing
  // artefact that should have been a smooth arc. A sparse-enough ring (few
  // points, every span a "corner") can even fail the fitter's whole-path
  // `acceptable()` gate and decline entirely (`{ straight: true }`).
  //
  // The fix works in WORLD SPACE, before projection: refine the LINKED ring
  // with a centripetal Catmull-Rom (Barry-Goldman) interpolatory subdivision,
  // which — unlike Chaikin corner-cutting — INTERPOLATES every original vertex
  // rather than cutting toward their centroid. That distinction matters here:
  // the raw ring vertices are
  // exact edge-crossings on a chord-faceted mesh, so they already sit strictly
  // INSIDE the true analytic surface; a shrinking scheme (Chaikin) would only
  // pull the ring further inside, making the fit LESS accurate while looking
  // smoother. The interpolatory scheme keeps every original point fixed and
  // only adds new, curvature-aware samples between them, so the refined ring
  // is provably at least as accurate (usually more, since the inserted points
  // bulge toward the true surface rather than cutting a straight chord).
  //
  // Refinement is ADAPTIVE, not a fixed round count: each round the max
  // exterior turning angle across the ring is re-measured, and another round
  // of subdivision runs only if it still exceeds R2's 8° ceiling — so a
  // finely-tessellated equator ring (already smooth) does zero extra work and
  // a sparse pole ring gets exactly as many rounds as it needs, capped so a
  // pathological input can't hang.
  //
  // W-27b — Catmull-Rom alone still reads as a rounded N-gon (interpolating
  // MESH-CHORD points, which are themselves strictly inside the true surface,
  // caps how circular the result can look no matter how many samples are
  // inserted). Where the object's primitive has a known closed-form implicit
  // surface (sphere/ellipsoid/cylinder/cone/torus), every point — original AND
  // newly-inserted — is snapped onto that TRUE surface each round, then
  // projected back onto the cutting plane (which is fixed in world space), by
  // `sliceAnalyticProjector`. This turns "smoother polygon" into "the true
  // curve": see its own comment below for the per-primitive correction and
  // `refineSliceRing`'s `opts.analyticProject` for how it is threaded through
  // subdivision. Primitives without an implemented closed form (capsule,
  // superellipsoid, torusKnot) keep the Catmull-Rom-only behaviour.
  const SLICE_REFINE_MAX_ANGLE_DEG = 8;
  const SLICE_REFINE_MAX_ROUNDS = 8;

  // ── W-27c-0a — pen-aware crowding cull at the torus/sphere saddles/poles ───
  // (docs/3d-audit/lane-reports/W-27c-0a-plan.md, user-reports/11.png). O1
  // (the 8° turning-angle bar above) is already met and is the WRONG
  // instrument: the user's "angled points" are not a corner on any ring —
  // they are the tapering apex of a solid wedge of ink where several
  // DIFFERENT contour levels crowd to less than one pen width at a torus's
  // two saddles (a sphere's poles have the same defect). Uniform-in-`d`
  // slicing always crowds near a critical point of the height function,
  // because the surface gradient of `d` restricted to the surface vanishes
  // there — refinement, clipping and density are all innocent (measured).
  //
  // The fix is a per-record occupancy grid at pen resolution, filled
  // progressively (plane-ascending, so it is a pure function of plane
  // order) by the samples of already-KEPT ring geometry for that record. A
  // ring's whole visibility is decided as ONE UNIT, ONCE, BEFORE clipping:
  // kept entirely (and then clipped/occluded exactly as before), or dropped
  // entirely (skipped before it is ever clipped) — never fragmented mid-ring.
  //
  // W-27c-0a iteration 2 (docs/3d-audit/lane-reports/W-27c-0a-review.md §4):
  // K=0.8 (the plan's own suggested ceiling) measured with NO cost on the
  // ITERATION-1/2 per-point mechanism — see iteration 3 below for why that
  // mechanism itself had to be replaced.
  //
  // W-27c-0a iteration 3 (user report on the shipped picture, docs/3d-audit/
  // lane-reports/W-27c-0a-review-3 handoff): the iteration-1/2 design
  // suppressed INDIVIDUAL crowded points and split the run at each
  // suppression boundary. That is exactly the W-27c-0(b) micro-gap defect
  // reintroduced in a new guise — cropping the shipped `after/W-27c-0a`
  // torus cell at full resolution shows short dash-like breaks cut into the
  // MIDDLE of otherwise-continuous rings (confirmed absent in the
  // `before-789ba0fa` capture at the identical crop: this is a regression
  // this fix introduced, not a pre-existing defect). A break INSIDE a ring
  // reads worse than a merged cusp — it looks like a broken pen stroke.
  //
  // Fix: never fragment a ring. `isRunCrowded` tests the WHOLE projected
  // ring, BEFORE HLR clipping, for a CONTIGUOUS stretch of consecutive
  // points each within `CROWD_CULL_K * penWidth` of an already-KEPT ring
  // from an earlier plane, reaching at least `CROWD_MIN_ARC_MULT * penWidth`
  // of arc length. If it does, the ENTIRE ring is dropped before it is ever
  // clipped (draft and full see the identical verdict); otherwise the ring
  // proceeds to clipping exactly as it always did, crowded points and all —
  // clipping can still split it (real occlusion), but nothing this fix adds
  // ever does. A ring that is partially crowded either fully draws or fully
  // doesn't — there is no in-between that could cut a hole in it.
  //
  // Deciding on the WHOLE ring (not the post-clip run) is deliberate, and
  // not merely the simpler option: deciding per post-clip run let occlusion
  // fragmentation "rescue" a crowded ring — a short occlusion fragment often
  // does not, by itself, reach `crowdMinArc` even when the whole unclipped
  // ring plainly does, which (measured) pushed full-frame ink ABOVE
  // draft-frame ink for the same ring and inverted the pre-existing
  // W-27c item 0(b) guard's own invariant (draft, having no HLR at all, is
  // always the more-inked upper bound). Deciding before clipping makes the
  // keep/drop verdict identical in draft and full, so any full-vs-draft
  // difference is once again ONLY real HLR occlusion, exactly as 0(b)
  // established — untouched by this fix's mechanism.
  //
  // No "keep the longest run" fallback: on this rig almost every ring is a
  // single unoccluded run pre-clip anyway, so a fallback that reinstates
  // "the ring" whenever it is the one marked crowded is a no-op by
  // construction (measured directly: with a fallback, this mechanism was
  // inert end-to-end — RED-identical output, 0% effect). Dropping a whole
  // ring for a genuinely crowded plane is exactly the coordinator's ask;
  // the min-arc gate is what keeps it from being reckless (measured: an
  // unqualified "any single near sample" trigger, with no arc-length floor,
  // dropped ~35% of the default torus's total ink from cross-plane
  // crowding alone — whole, otherwise-fine rings lost for one momentary
  // graze far from either saddle).
  //
  // HONEST MISS, reported per the coordinator's ruling 3 rather than
  // fudged: this mechanism cannot also fix the same-ring "waist" (O2(c))
  // without unacceptable cost. A genuine tight self-fold is a single
  // closest-approach POINT, not a sustained region, so it can't use the
  // same min-arc gate; a bare point-pair self-test at any radius loose
  // enough to matter (measured from 0.06mm up to the full 0.24mm crowd
  // radius, at self-windows from 6 to 30 vertices) either catches nothing
  // (the offending pair keeps shifting to a different ring each time the
  // previous worst one is dropped — a whack-a-mole with no fixed point) or
  // cascades into the same reckless whole-ring ink loss as the unqualified
  // cross-plane test above. Every configuration tried left `waist` at or
  // near its RED value while total ink fell well past the ~20% band. Per
  // the coordinator's explicit instruction, this is stopped and reported —
  // not loosened, not forced. See the lane report for the full measured
  // trade-off table.
  const CROWD_CULL_K = 0.8;
  // Uniform grid over device-mm points of already-KEPT ring geometry, at
  // cell size == the query radius (any two points within `radius` are
  // guaranteed to fall in the same or a directly-adjacent cell — 3x3
  // neighbourhood is exhaustive; see the lane report for the
  // borderline-distance proof).
  const makeCrowdGrid = (radius) => {
    const cell = Math.max(radius, 1e-6);
    const key = (cx, cy) => `${cx},${cy}`;
    const buckets = new Map();
    return {
      // W-27c-0a iteration 4 — `level` (the slice PLANE INDEX this ink came
      // from, 1..sliceCount) rides along with each inserted point. See
      // `isNear`'s own comment for why.
      insert(x, y, level) {
        const k = key(Math.floor(x / cell), Math.floor(y / cell));
        let arr = buckets.get(k);
        if (!arr) { arr = []; buckets.set(k, arr); }
        arr.push({ x, y, level });
      },
      // W-27c-0a iteration 4 — re-scoping the crowding cull to genuine
      // saddle/pole convergence (review-3 §6, STILL-OPEN.md line 169).
      //
      // Iteration 3's test ("is there ANY already-kept point within
      // `radius`, from any earlier plane") fires just as readily on a
      // single anomalous adjacent-level coincidence (two consecutive rings
      // that merely happen to sit close in projection somewhere ordinary —
      // exactly what stripped whole rings from the torus's flat, uncrowded
      // lower band) as on a genuine pileup. The two are NOT told apart by
      // "how far apart in level are the two closest rings" (a torus saddle
      // and a sphere pole turn out to differ on that axis — see below) but
      // by MULTIPLICITY: near a genuine critical point of the slicing
      // height function (a saddle or a pole), ds/dh collapses toward zero,
      // so a WHOLE RUN of consecutive levels — not just one pair — all sit
      // within `radius` of each other at once, at the SAME screen location.
      // An ordinary adjacent-level coincidence never gathers more than a
      // couple of levels at one spot.
      //
      // `queryLevel`/`minDistinctLevels`: count the DISTINCT plane levels
      // (excluding `queryLevel` itself — same-plane ink, e.g. a torus's
      // inner+outer ring at one level, is a different phenomenon) already
      // inked within `radius` of (x,y); "near" only when that count reaches
      // `minDistinctLevels`. This is why a raw level-GAP test (matched point
      // must be >= N levels away) does not serve both primitives: a torus
      // saddle's two branches come from levels far apart in index (the
      // classic figure-8 self-crossing), so a gap test catches it, but a
      // sphere's pole crowding is the OPPOSITE signature — many
      // IMMEDIATELY-adjacent levels bunching together as the latitude
      // circle's radius shrinks toward zero (adjacent Δlevel spacing
      // collapsing, not a jump to a distant level) — a gap test structurally
      // excludes it (measured: sphere O2 was untouched at every gap value
      // from 2 to 10). Counting DISTINCT levels within radius catches both:
      // a torus saddle gathers many far-apart levels, a sphere pole gathers
      // many near-together ones, but either way MANY distinct levels pile
      // into one spot only near an actual critical point.
      isNear(x, y, queryLevel, minDistinctLevels) {
        const cx = Math.floor(x / cell); const cy = Math.floor(y / cell);
        const levels = new Set();
        for (let dx = -1; dx <= 1; dx++) {
          for (let dy = -1; dy <= 1; dy++) {
            const arr = buckets.get(key(cx + dx, cy + dy));
            if (!arr) continue;
            for (let i = 0; i < arr.length; i++) {
              const e = arr[i];
              if (e.level === queryLevel) continue;
              if (Math.hypot(e.x - x, e.y - y) < radius) levels.add(e.level);
            }
          }
        }
        return levels.size >= minDistinctLevels;
      },
    };
  };
  // Minimum CONTIGUOUS crowded arc length (mm) before a whole ring is
  // dropped — see the header comment above for the measured reasoning.
  // `3 * penWidth` is the value measured to hold BOTH the torus's O2(d)/(e)
  // floors at once (largest blob 2.15mm < the 2.31mm floor, 14 blobs == the
  // 14-blob floor); the sphere's O2(d) floor is NOT held at this or any
  // other tested multiplier (see the lane report) — an honest, reported
  // miss, not a reason to keep tuning past the point of diminishing, and
  // increasingly costly, returns.
  const CROWD_MIN_ARC_MULT = 3;
  // W-27c-0a iteration 4 — the saddle/pole re-scope, keyed on how many
  // DISTINCT slice levels pile ink into the same spot, rather than a
  // per-point surface-tangency threshold (tried first this iteration — see
  // docs/3d-audit/lane-reports/W-27c-0a-impl-4.md §1 for why it could not be
  // tuned to separate the two on this rig) or a raw level-gap test (tried
  // second — structurally excludes the sphere, whose pole crowding is
  // adjacent-level, not far-level; see `makeCrowdGrid.isNear`'s own
  // comment). Measured on the default torus/sphere rig: this is the value
  // that cleanly separates "many levels piling up" (a saddle or a pole) from
  // "one adjacent pair happens to be close" (the ordinary, everywhere-else
  // case that must be left alone).
  const CROWD_MIN_DISTINCT_LEVELS = 2;
  // Whole-ring decision: crowded if it contains a CONTIGUOUS stretch (index-
  // adjacent points, each within `radius` of already-KEPT ink from at least
  // `CROWD_MIN_DISTINCT_LEVELS` DIFFERENT planes — see
  // `makeCrowdGrid.isNear`) whose arc length reaches `minArc`. A single
  // isolated near-sample contributes ~0 arc length (no adjacent near-sample
  // to sum a segment against), so it never reaches `minArc` — only a
  // SUSTAINED stretch does. No partial result — the caller either keeps
  // every point of the ring (and lets clipping proceed normally) or drops
  // every point (and skips clipping entirely); this function only decides
  // which.
  const isRunCrowded = (pts, grid, minArc, level, minDistinctLevels) => {
    let curLen = 0; let maxLen = 0; let prevNear = false;
    for (let i = 0; i < pts.length; i++) {
      const near = grid.isNear(pts[i].x, pts[i].y, level, minDistinctLevels);
      if (near) {
        if (prevNear) curLen += Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y);
        if (curLen > maxLen) maxLen = curLen;
        if (maxLen >= minArc) return true;
      } else {
        curLen = 0;
      }
      prevNear = near;
    }
    return false;
  };

  // Undo just the rotation leg of Scene.applyObjectTransform's
  // scale → rotate(yaw,pitch,roll) → translate composition: reverse order,
  // negated angles. Shared by the point-space inverse below and by
  // `sliceLocalPlaneNormal` (a normal has no translation/scale component of
  // its own — see that function's comment for why it still needs `sx/sy/sz`
  // applied afterward).
  const sliceInverseRotateOnly = (vec, t) => {
    const yaw = ((finite(t.yaw, 0) * Math.PI) / 180);
    const pitch = ((finite(t.pitch, 0) * Math.PI) / 180);
    const roll = ((finite(t.roll, 0) * Math.PI) / 180);
    let x = vec.x; let y = vec.y; let z = vec.z;
    let c = Math.cos(-roll); let s2 = Math.sin(-roll);
    [x, y] = [x * c - y * s2, x * s2 + y * c];
    c = Math.cos(-pitch); s2 = Math.sin(-pitch);
    [y, z] = [y * c - z * s2, y * s2 + z * c];
    c = Math.cos(-yaw); s2 = Math.sin(-yaw);
    [x, z] = [x * c + z * s2, -x * s2 + z * c];
    return { x, y, z };
  };

  // Undo Scene.applyObjectTransform (scale → rotate(yaw,pitch,roll) → translate)
  // to bring a WORLD point into the object's LOCAL space, where the primitive's
  // implicit surface equation is simple. Non-uniform scale (sx/sy/sz, falling
  // back to the uniform `scale`) mirrors applyObjectTransform exactly.
  const sliceInverseObjectTransform = (worldPt, t) => {
    const s = finite(t.scale, 1);
    const sx = finite(t.sx, s) || 1;
    const sy = finite(t.sy, s) || 1;
    const sz = finite(t.sz, s) || 1;
    const px = worldPt.x - finite(t.x, 0);
    const py = worldPt.y - finite(t.y, 0);
    const pz = worldPt.z - finite(t.z, 0);
    const r = sliceInverseRotateOnly({ x: px, y: py, z: pz }, t);
    return { x: r.x / sx, y: r.y / sy, z: r.z / sz };
  };

  // W-27c — the cutting plane's LOCAL-space normal, for the Newton projector
  // below. `applyObjectTransform` maps a local point to world as
  // world = R·(S·local) + t (S = diag(sx,sy,sz)). A world plane
  // n_w·world = d transforms under that substitution to
  // (S·(R⁻¹ n_w))·local = d − n_w·t — i.e. the LOCAL normal is the world
  // normal rotated by the object's inverse rotation, THEN scaled
  // component-wise by (sx,sy,sz) (not divided — this is a plane-equation
  // coefficient, not a point, so it does not transform like one). Translation
  // drops out of a normal/direction entirely. Returned normalized; the caller
  // supplies its own offset (computed per-point from an already-on-plane
  // local point) rather than this function re-deriving `d`.
  const sliceLocalPlaneNormal = (worldNormal, t) => {
    const s = finite(t.scale, 1);
    const sx = finite(t.sx, s) || 1;
    const sy = finite(t.sy, s) || 1;
    const sz = finite(t.sz, s) || 1;
    const m = sliceInverseRotateOnly(worldNormal, t);
    const nx = m.x * sx; const ny = m.y * sy; const nz = m.z * sz;
    const len = Math.hypot(nx, ny, nz) || 1e-9;
    return { x: nx / len, y: ny / len, z: nz / len };
  };

  // F(p) and its gradient for each primitive's closed-form implicit surface,
  // in LOCAL space. Axis conventions match charts.js exactly (Y is the
  // pole/height axis for every one of these primitives). Returns null for a
  // primitive with no closed form implemented here (capsule/superellipsoid/
  // torusKnot/solid) — the caller then leaves the point as the Catmull-Rom
  // subdivision produced it.
  const sliceSurfaceFG = (mode, sizes, p) => {
    const sx = sizes.sx || 1; const sy = sizes.sy || 1; const sz = sizes.sz || 1;
    if (mode === 'sphere') {
      // topoSphereEllipsoid: (x/sx)²+(y/sy)²+(z/sz)²=1 (sphere: sx=sy=sz=r).
      return {
        F: (p.x / sx) ** 2 + (p.y / sy) ** 2 + (p.z / sz) ** 2 - 1,
        gx: (2 * p.x) / (sx * sx), gy: (2 * p.y) / (sy * sy), gz: (2 * p.z) / (sz * sz),
      };
    }
    if (mode === 'cylinder') {
      // topoCylinder: (x/sx)²+(z/sz)²=1, y free (the axis).
      return {
        F: (p.x / sx) ** 2 + (p.z / sz) ** 2 - 1,
        gx: (2 * p.x) / (sx * sx), gy: 0, gz: (2 * p.z) / (sz * sz),
      };
    }
    if (mode === 'cone') {
      // topoCone: y=(u-0.5)*sy*2, r(u)=sx*(1-u) ⇒ r(y) = sx*(0.5 - y/(2*sy)).
      const r = Math.max(0, sx * (0.5 - p.y / (2 * sy)));
      // dF/dy = -2·r(y)·r'(y), r'(y) = -sx/(2·sy) ⇒ dF/dy = r(y)·sx/sy.
      return {
        F: p.x * p.x + p.z * p.z - r * r,
        gx: 2 * p.x, gy: (r * sx) / sy, gz: 2 * p.z,
      };
    }
    if (mode === 'torus') {
      // topoTorus: main-circle radius `major`, tube radius `minor`, tube
      // cross-section (planarRadius-major)² + y² = minor² around the Y axis.
      const major = Math.max(2, sx * 0.75);
      const minor = Math.max(1, Math.min(sy, sz) * 0.28);
      const pr = Math.hypot(p.x, p.z) || 1e-9;
      const dr = pr - major;
      return {
        F: dr * dr + p.y * p.y - minor * minor,
        gx: (2 * dr * p.x) / pr, gy: 2 * p.y, gz: (2 * dr * p.z) / pr,
      };
    }
    if (mode === 'capsule') {
      // W-34 Fix B — mirrors charts.js topoCapsule exactly (cylindrical
      // barrel of radius r capped by two hemispheres of the same radius;
      // r = min(sx,sz) there, and the default rig's sx===sz makes the
      // circular-cross-section assumption exact). Closing this gap removes
      // the ONLY invented sharpening in the roster (docs/3d-audit/
      // lane-reports/W-34-plan.md §2.3/§4 Fix B) — every other primitive is
      // untouched by this dispatch.
      const r = Math.max(1, Math.min(sx, sz));
      const half = Math.max(r, sy);
      const cylHalf = Math.max(0, half - r);
      const ay = Math.abs(p.y);
      if (ay <= cylHalf) {
        return { F: p.x * p.x + p.z * p.z - r * r, gx: 2 * p.x, gy: 0, gz: 2 * p.z };
      }
      const dy = p.y > 0 ? p.y - cylHalf : p.y + cylHalf;
      return {
        F: p.x * p.x + p.z * p.z + dy * dy - r * r, gx: 2 * p.x, gy: 2 * dy, gz: 2 * p.z,
      };
    }
    return null; // ellipsoid handled by 'sphere' branch via TOPOFORM_MODES; others: no closed form yet
  };

  // W-27c — Newton iteration on F(p)=0, constrained to move only WITHIN the
  // cutting plane. W-27b's "hold local z fixed, solve x/y exactly" is only
  // an exact plane∩surface solution when local z happens to BE the cutting
  // coordinate — true only when the object is unrotated AND the slice plane
  // is the default untitled world-Z plane. Any object yaw/pitch/roll, or any
  // sliceRotate/sliceTilt, breaks that coincidence: the reviewer measured
  // 0.309mm worst-case surface deviation on a rotated ellipsoid / tilted
  // plane (bar 0.15mm) versus 0.015mm at identity.
  //
  // Each round: take the surface gradient at the current point, project OUT
  // its component along the plane normal (leaving only the in-plane
  // direction that can actually change F without leaving the plane), then
  // take a 1-D Newton step along that direction to zero F. A final exact
  // reclamp onto the plane (via its own local offset `d`, taken from the
  // ORIGINAL point — see the "already on-plane" contract at the call site)
  // absorbs any drift the step introduces. 3-4 iterations converge to well
  // under 0.1mm for every primitive here, starting from a point already
  // close to the surface (a raw mesh-chord crossing or a Catmull-Rom
  // midpoint of already-corrected neighbours).
  const SLICE_NEWTON_ITERS = 4;
  // Newton on this class of surface converges quadratically from a
  // near-surface start (every input point already is one), so most points
  // are done in 1-2 rounds; this residual floor lets the loop stop as soon
  // as F is already negligible instead of always spending the full 4 rounds
  // — a real perf win (measured ~1.3x fewer average rounds on a dense
  // sphere sweep) with no accuracy cost, since it only SKIPS rounds that
  // would have moved the point by a sub-micron amount anyway.
  const SLICE_NEWTON_F_EPS = 1e-10;
  const sliceAnalyticProjectLocal = (mode, sizes, p, planeNormalLocal) => {
    const n = planeNormalLocal || null;
    const d = n ? (n.x * p.x + n.y * p.y + n.z * p.z) : 0;
    let cur = { x: p.x, y: p.y, z: p.z };
    // Computed once per iteration, never twice for the same `cur` — the
    // convergence check below tests THIS round's fg before doing any of its
    // (more expensive) gradient-projection work, instead of an earlier draft
    // that redundantly evaluated F at the untouched input point first.
    let fg = sliceSurfaceFG(mode, sizes, cur);
    if (!fg) return null;
    // W-27c review (reviewer-required divergence guard): `k = F / denom`
    // explodes as `denom` (the SQUARED in-plane gradient magnitude) shrinks
    // toward the old bare `1e-12` bail-out floor — a real, non-contrived
    // configuration: it happens whenever the cutting plane is near-TANGENT
    // to the surface at a ring point, i.e. whenever the local surface
    // normal nearly aligns with the plane normal (exactly the neighbourhood
    // where refinement matters most, at a ring's own turning/extremal
    // points). Verified against this exact function pre-guard: denom just
    // above the old floor let a step move the point 100s-10000s of mm away
    // with a WORSE residual than it started with — silently, no NaN, no
    // crash, straight into the rendered ring.
    //
    // Fix: track the best (smallest |F|) point seen, seeded with the
    // UNTOUCHED input `p` itself (always a safe fallback — it is where the
    // ring already sat before this function ran). A candidate step is only
    // ever accepted when it is (1) finite, (2) does not move farther than a
    // sane bound relative to the primitive's own scale (rules out the
    // 100+mm/10000+mm teleports directly), and (3) STRICTLY reduces |F|
    // versus the best point so far. The very first rejection stops the
    // loop and returns the best point found — never worse, never wilder,
    // than the point this function was handed.
    const scaleBound = Math.max(sizes.sx || 0, sizes.sy || 0, sizes.sz || 0, 1) * 4;
    let best = cur; let bestAbsF = Math.abs(fg.F);
    for (let i = 0; i < SLICE_NEWTON_ITERS && Math.abs(fg.F) >= SLICE_NEWTON_F_EPS; i++) {
      let gx = fg.gx; let gy = fg.gy; let gz = fg.gz;
      if (n) {
        const gn = gx * n.x + gy * n.y + gz * n.z;
        gx -= gn * n.x; gy -= gn * n.y; gz -= gn * n.z;
      }
      const denom = gx * gx + gy * gy + gz * gz;
      if (denom < 1e-12) break; // gradient purely normal to the plane: no in-plane move can fix F
      const k = fg.F / denom;
      let next = { x: cur.x - k * gx, y: cur.y - k * gy, z: cur.z - k * gz };
      if (n) {
        const off = n.x * next.x + n.y * next.y + n.z * next.z - d;
        next = { x: next.x - off * n.x, y: next.y - off * n.y, z: next.z - off * n.z };
      }
      const stepLen = Math.hypot(next.x - cur.x, next.y - cur.y, next.z - cur.z);
      const finitePt = Number.isFinite(next.x) && Number.isFinite(next.y) && Number.isFinite(next.z);
      const nextFg = finitePt ? sliceSurfaceFG(mode, sizes, next) : null;
      const nextAbsF = nextFg ? Math.abs(nextFg.F) : Infinity;
      if (!finitePt || !nextFg || !Number.isFinite(nextAbsF)
        || stepLen > scaleBound || nextAbsF >= bestAbsF) {
        break; // divergent or non-improving step: stop, keep the best point found
      }
      cur = next; fg = nextFg; best = cur; bestAbsF = nextAbsF;
    }
    return best;
  };

  // ── W-32 Rank 4 — refine the drawn silhouette/boundary onto the ANALYTIC
  // silhouette curve of the implicit chart (docs/3d-audit/lane-reports/
  // W-32r4-plan.md §3.2). The DRAWN outline is a chord polygon inscribed in
  // the TRUE projected silhouette — every surface-fill ruling reaches the
  // analytic terminator (osTrue <= 0.01 pen on 132/132 measured cells), so
  // the deficit between the two reads as ruling ends sticking out past the
  // grey outline (Jay's "lines breaking out beyond the border"). Solved in
  // LOCAL space as two scalar equations on the point p:
  //   F(p)      = 0                on the surface     (sliceSurfaceFG.F)
  //   G(p) = grad F(p) . v = 0     on the silhouette   (v = local view dir)
  // `grad G` is taken by central differences on sliceSurfaceFG, so this
  // mechanism inherits exactly that function's primitive coverage and no
  // more (sphere/ellipsoid, cylinder, cone, torus, capsule; null for
  // superellipsoid / torusKnot / solid, in which case the caller leaves the
  // mesh chord untouched). The step is the minimum-norm Newton step on the
  // 2-equation system, with the same divergence guard sliceAnalyticProjectLocal
  // already carries above (reject a step longer than the primitive's own
  // scale; keep the best point seen).
  const SIL_NEWTON_ITERS = 10;
  const silhouetteProjectLocal = (mode, sizes, p0, v) => {
    const scale = Math.max(sizes.sx || 0, sizes.sy || 0, sizes.sz || 0, 1);
    const h = 1e-4 * scale;
    let cur = { x: p0.x, y: p0.y, z: p0.z };
    const Gat = (q) => { const fg = sliceSurfaceFG(mode, sizes, q); return fg ? (fg.gx * v.x + fg.gy * v.y + fg.gz * v.z) : null; };
    for (let i = 0; i < SIL_NEWTON_ITERS; i++) {
      const fg = sliceSurfaceFG(mode, sizes, cur);
      if (!fg) return null;
      const F = fg.F; const G = fg.gx * v.x + fg.gy * v.y + fg.gz * v.z;
      if (Math.abs(F) < 1e-12 && Math.abs(G) < 1e-12) break;
      const gpx = Gat({ x: cur.x + h, y: cur.y, z: cur.z }); const gmx = Gat({ x: cur.x - h, y: cur.y, z: cur.z });
      const gpy = Gat({ x: cur.x, y: cur.y + h, z: cur.z }); const gmy = Gat({ x: cur.x, y: cur.y - h, z: cur.z });
      const gpz = Gat({ x: cur.x, y: cur.y, z: cur.z + h }); const gmz = Gat({ x: cur.x, y: cur.y, z: cur.z - h });
      if (gpx === null || gmx === null || gpy === null || gmy === null || gpz === null || gmz === null) break;
      const Gx = (gpx - gmx) / (2 * h); const Gy = (gpy - gmy) / (2 * h); const Gz = (gpz - gmz) / (2 * h);
      const a11 = fg.gx * fg.gx + fg.gy * fg.gy + fg.gz * fg.gz;
      const a12 = fg.gx * Gx + fg.gy * Gy + fg.gz * Gz;
      const a22 = Gx * Gx + Gy * Gy + Gz * Gz;
      const det = a11 * a22 - a12 * a12;
      if (!Number.isFinite(det) || Math.abs(det) < 1e-18) break;
      const l1 = (a22 * -F - a12 * -G) / det;
      const l2 = (-a12 * -F + a11 * -G) / det;
      const dx = l1 * fg.gx + l2 * Gx; const dy = l1 * fg.gy + l2 * Gy; const dz = l1 * fg.gz + l2 * Gz;
      if (!Number.isFinite(dx) || !Number.isFinite(dy) || !Number.isFinite(dz)) break;
      const step = Math.hypot(dx, dy, dz);
      if (step > scale) break;           // divergent: keep the best point so far
      cur = { x: cur.x + dx, y: cur.y + dy, z: cur.z + dz };
      if (step < 1e-9) break;
    }
    return cur;
  };
  // Test-only kill switch (mirrors the app's existing debug-flag pattern, e.g.
  // HL_STAGE): unset/false in production, so SIL_PROTO_ON() is always true for
  // every real user. `tests/unit/scene3d-fill-silhouette-overshoot.test.js`
  // O4/O5 flip it in-process to build the SAME cell with and without the fix
  // and diff the emitted geometry (never a source edit, never a stash).
  const SIL_PROTO_ON = () => !(typeof window !== 'undefined' && window.__SIL_PROTO_OFF);
  // Deliberately NOT Params.CURVED_FILL_PRIMITIVES — see the pass's own comment
  // at its use site. `pyramid` is chart-wrapped but flat-faced (a real polygon
  // cross-section), so it stays excluded here exactly as it is excluded from
  // `hasRoundedContour`, without importing that set and its fill-routing
  // coupling into this independent slicing pass. `solid` is NOT listed here —
  // it covers both hand-picked FACETED polyhedra and solidType:'importedMesh'
  // (an OBJ/STL import, possibly smooth), so that one is decided per-object
  // at the pass's use site, not statically.
  const SLICE_SMOOTH_EXCLUDED = new Set(['box', 'plane', 'pyramid']);

  const sliceRingTurnDeg = (a, b, c) => {
    const v1x = b.x - a.x; const v1y = b.y - a.y; const v1z = b.z - a.z;
    const v2x = c.x - b.x; const v2y = c.y - b.y; const v2z = c.z - b.z;
    const l1 = Math.hypot(v1x, v1y, v1z);
    const l2 = Math.hypot(v2x, v2y, v2z);
    if (l1 < 1e-9 || l2 < 1e-9) return 0;
    let cosA = (v1x * v2x + v1y * v2y + v1z * v2z) / (l1 * l2);
    if (cosA > 1) cosA = 1; else if (cosA < -1) cosA = -1;
    return (Math.acos(cosA) * 180) / Math.PI;
  };

  // Max exterior turning angle across every INTERIOR vertex (closed: every
  // vertex; open: every vertex but the two endpoints, which have no turn).
  const sliceRingMaxTurn = (pts, closed) => {
    const n = pts.length;
    if (n < 3) return 0;
    let max = 0;
    const lo = closed ? 0 : 1;
    const hi = closed ? n - 1 : n - 2;
    for (let i = lo; i <= hi; i++) {
      const a = pts[(i - 1 + n) % n];
      const b = pts[i];
      const c = pts[(i + 1) % n];
      const t = sliceRingTurnDeg(a, b, c);
      if (t > max) max = t;
    }
    return max;
  };

  // One round of interpolatory midpoint insertion between every pair of
  // adjacent points (doubling the count), using a CENTRIPETAL Catmull-Rom
  // (Barry-Goldman) evaluation rather than the textbook uniform-parameter
  // 4-point scheme. A raw contourSlice ring's edge lengths are wildly
  // non-uniform (many short chords fanning off a mesh vertex sit next to one
  // long chord spanning a sparse stretch), and the UNIFORM scheme's fixed
  // (9,9,-1,-1)/16 weights assume roughly-equal spacing — fed unequal spacing
  // they extrapolate the short-edge tangent onto the long edge and overshoot,
  // measured as a 160-180° reversal spike that gets WORSE each round instead
  // of converging. Centripetal parametrisation (knot spacing proportional to
  // sqrt(chord length)) is the
  // standard fix (Yuksel et al.) — it stays well-behaved for exactly this kind
  // of irregular input. Open-ring boundaries clamp to the end points.
  const sliceRingSubdivideOnce = (pts, closed) => {
    const n = pts.length;
    const at = (i) => (closed ? pts[((i % n) + n) % n] : pts[Math.max(0, Math.min(n - 1, i))]);
    const dist = (a, b) => Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z);
    const lerp3 = (a, b, t) => ({
      x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, z: a.z + (b.z - a.z) * t,
    });
    // Barry-Goldman evaluation of the centripetal Catmull-Rom segment between
    // p1,p2 (neighbours p0,p3) at its own midpoint knot. Degenerate (zero-
    // length) spans fall back to the plain lerp for that blend.
    const centripetalMid = (p0, p1, p2, p3) => {
      const d0 = Math.sqrt(dist(p0, p1)); const d1 = Math.sqrt(dist(p1, p2)); const d2 = Math.sqrt(dist(p2, p3));
      const t0 = 0; const t1 = t0 + (d0 || 1e-9); const t2 = t1 + (d1 || 1e-9); const t3 = t2 + (d2 || 1e-9);
      const t = (t1 + t2) / 2;
      const blend = (a, b, ta, tb, at_) => (tb - ta > 1e-12 ? lerp3(a, b, (at_ - ta) / (tb - ta)) : a);
      const A1 = blend(p0, p1, t0, t1, t);
      const A2 = blend(p1, p2, t1, t2, t);
      const A3 = blend(p2, p3, t2, t3, t);
      const B1 = blend(A1, A2, t0, t2, t);
      const B2 = blend(A2, A3, t1, t3, t);
      return blend(B1, B2, t1, t2, t);
    };
    const edgeCount = closed ? n : n - 1;
    const out = [];
    for (let i = 0; i < edgeCount; i++) {
      const p1 = at(i); const p2 = at(i + 1);
      out.push(p1);
      out.push(centripetalMid(at(i - 1), p1, p2, at(i + 2)));
    }
    if (!closed) out.push(at(edgeCount));
    return out;
  };

  // refineSliceRing(worldPts) — public, pure, deterministic. `worldPts` is a
  // linkSegments() ring (closed rings repeat their first point as the last).
  // Returns a NEW array; the input is never mutated. Gated by the caller on
  // surface smoothness — this function itself has no opinion about that.
  const refineSliceRing = (worldPts, opts = {}) => {
    // >=3, not >=4: a raw 3-vertex triangle (a real, if minimal, ring — the
    // sparsest pole-adjacent case) still has a real angle to fix. Only an
    // unusable 0/1/2-point input bails here; a 2-DISTINCT-point closed stub
    // (seam artefact) is caught below, after dedup, where it belongs.
    if (!Array.isArray(worldPts) || worldPts.length < 3) return worldPts;
    const maxAngle = Number.isFinite(opts.maxAngleDeg) ? opts.maxAngleDeg : SLICE_REFINE_MAX_ANGLE_DEG;
    const maxRounds = Number.isFinite(opts.maxRounds) ? opts.maxRounds : SLICE_REFINE_MAX_ROUNDS;
    const analyticProject = typeof opts.analyticProject === 'function' ? opts.analyticProject : null;
    // W-34 Fix A — `opts.project`, if supplied, projects a WORLD point to
    // device space for the purpose of MEASURING the stop condition only
    // (subdivision and the Newton analytic snap below stay in world space,
    // unchanged). An orthographic camera foreshortens a ring obliquely to
    // the view, so the world-space turn can sit comfortably under the
    // ledger's <=8 bar while the projected, DEVICE-space turn the user
    // actually sees exceeds it (measured: cone 8.088 deg, capsule 9.075 deg
    // — docs/3d-audit/lane-reports/W-34-plan.md §2.2). Absent `opts.project`,
    // behaviour is byte-identical to before this fix.
    const proj2 = typeof opts.project === 'function' ? opts.project : null;
    const first = worldPts[0];
    const last = worldPts[worldPts.length - 1];
    const closed = worldPts.length >= 4
      && Math.hypot(first.x - last.x, first.y - last.y, first.z - last.z) < 1e-6;
    const measure = (pts) => sliceRingMaxTurn(proj2 ? pts.map((q) => proj2(q) || q) : pts, closed);
    let base = closed ? worldPts.slice(0, -1) : worldPts.slice();
    // A mesh seam (e.g. a sphere's u=0/u=1 longitude fold) can hand linkSegments
    // two crossing points a fraction of a micron apart. The 4-point scheme is
    // an INDEX-parametrised (not arc-length) subdivision, so a near-zero-length
    // edge sitting next to a long one makes its weights extrapolate wildly —
    // measured as a runaway 180° spike after repeated rounds instead of
    // convergence. Collapsing true duplicates first (not real geometry, just a
    // seam artefact) is the correct fix for any resampling scheme, not a
    // workaround for this one.
    const DUP_EPS = 1e-4;
    const deduped = [];
    for (let i = 0; i < base.length; i++) {
      const p = base[i];
      const prev = deduped[deduped.length - 1];
      if (!prev || Math.hypot(p.x - prev.x, p.y - prev.y, p.z - prev.z) > DUP_EPS) deduped.push(p);
    }
    if (closed && deduped.length > 1) {
      const p0 = deduped[0]; const pl = deduped[deduped.length - 1];
      if (Math.hypot(p0.x - pl.x, p0.y - pl.y, p0.z - pl.z) <= DUP_EPS) deduped.pop();
    }
    base = deduped;
    if (base.length < 3) return worldPts;
    // W-27c-0a-6 — a tiny (<=4-point) ring whose own total raw length sits
    // deep inside "numerical hazard" territory: an adjacent pair can be
    // ABOVE DUP_EPS (so not deduped above) yet close enough that the
    // centripetal Catmull-Rom scheme above never converges on it — measured
    // on the default torus's level-6 ring (two raw points 0.0038mm apart,
    // 0.0041mm total raw length): it burns every one of SLICE_REFINE_MAX_
    // ROUNDS, balloons past 500 points, and its device-space turn never
    // drops below ~180°, instead of the harmless single-round settle every
    // OTHER tiny ring reaches. Widening DUP_EPS itself is not a safe fix —
    // measured across all six primitives, legitimate small (<=4-point)
    // rings start at 0.235mm total length (cone, level 4), and dense
    // (46-84 point) rings on sphere/ellipsoid/cone/capsule legitimately
    // carry adjacent gaps up to 0.0074mm, bigger than this ring's own
    // 0.0038mm gap — an absolute per-edge epsilon cannot separate the two
    // without also touching real geometry. A whole-ring length gate can:
    // 0.05mm sits >10x above the measured pathological case and >4x below
    // the next-smallest genuine tiny ring, with the same scale already used
    // by this file's own harmlessness guard. Below it, refinement cannot
    // help (the entire ring occupies less space than a pen can draw) and
    // is the very thing driving the non-convergence, so skip it — same
    // no-op-on-tiny-input behavior the `< 3` bail just above already uses.
    if (base.length <= 4) {
      let rawLen = 0;
      for (let i = 1; i < base.length; i++) {
        rawLen += Math.hypot(base[i].x - base[i - 1].x, base[i].y - base[i - 1].y, base[i].z - base[i - 1].z);
      }
      if (rawLen < 0.05) return worldPts;
    }
    // Snap the ORIGINAL vertices onto the true surface too — they are exact
    // mesh-chord crossings (inside the surface), not on it, and a 3-point
    // triangle needs this correction even more than a dense ring, since with
    // so few points every one of them dominates the visible shape.
    if (analyticProject) base = base.map((pt) => analyticProject(pt) || pt);
    let round = 0;
    while (round < maxRounds && measure(base) > maxAngle) {
      base = sliceRingSubdivideOnce(base, closed);
      // Every newly-inserted midpoint is a Catmull-Rom interpolation between
      // surface points, so it is only APPROXIMATELY on the true surface —
      // snap it back each round so the ring converges to the true curve
      // instead of to a smoother-but-still-approximate polygon.
      if (analyticProject) base = base.map((pt) => analyticProject(pt) || pt);
      round += 1;
    }
    return closed ? [...base, { ...base[0] }] : base;
  };

  // ── W-35 — end overlap. Pure geometry, no per-pass closure (no
  // smoothSurface/analyticProject — the caller refines the result exactly as
  // it already refines linkPlane's output). docs/3d-audit/lane-reports/
  // W-35-plan.md §4.1 is the mechanism this implements.
  //
  // `frontSegs`/`backSegs` are one PLANE's buildSliceSegments cut list,
  // already split front/back (`[{a,b}, ...]` as `[a,b]` pairs — the shape
  // `byPlane` groups them into). `targetMm` is `sliceEndOverlap` already
  // resolved to world mm (0 ⇒ the literal pre-W-35 `G3.linkSegments(frontSegs)`
  // call, unconditionally — this is what makes the default an EXACT no-op,
  // not an approximately-equal one).
  const slice2DKey = (pt) => `${pt.x.toFixed(3)},${pt.y.toFixed(3)}`;
  const sliceDist3 = (a, b) => Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z);
  // The neighbour of ring[idx] that is NOT the chain's own known interior
  // point (avoidPt) — the direction AWAY from the front chain, along the
  // combined front+back ring. `ring` may be a literal closed loop (first ===
  // last) or an open strand; both are handled, wrapping only when closed.
  const sliceNeighborAway = (ring, idx, avoidPt) => {
    const n = ring.length;
    const closed = n > 2 && slice2DKey(ring[0]) === slice2DKey(ring[n - 1]);
    const upIdx = idx + 1 < n ? idx + 1 : (closed ? 1 : -1);
    const downIdx = idx - 1 >= 0 ? idx - 1 : (closed ? n - 2 : -1);
    const avoidKey = slice2DKey(avoidPt);
    if (upIdx !== -1 && slice2DKey(ring[upIdx]) !== avoidKey) return { idx: upIdx, dir: 1, closed, n };
    if (downIdx !== -1 && slice2DKey(ring[downIdx]) !== avoidKey) return { idx: downIdx, dir: -1, closed, n };
    return null;
  };
  // Walk `ring` from `ring[startIdx]` in `dir` (wrapping iff `closed`),
  // accumulating world-space arc length up to `targetMm`. Returns the walked
  // points (NOT including ring[startIdx]), the last one interpolated so the
  // returned polyline's arc length is exactly targetMm — or, if the ring
  // runs out first (an open full-ring strand, or a topological edge), as far
  // as it goes.
  const sliceWalkArc = (ring, startIdx, dir, closed, n, targetMm) => {
    const out = [];
    let acc = 0;
    let prevIdx = startIdx;
    let cur = dir === 1 ? startIdx + 1 : startIdx - 1;
    let steps = 0;
    while (steps <= n + 1) {
      let curIdx = cur;
      if (closed) curIdx = ((cur % n) + n) % n;
      else if (curIdx < 0 || curIdx >= n) break;
      const a = ring[((prevIdx % n) + n) % n];
      const b = ring[curIdx];
      const segLen = sliceDist3(a, b);
      if (acc + segLen >= targetMm) {
        const t = segLen > 1e-9 ? (targetMm - acc) / segLen : 0;
        out.push({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, z: a.z + (b.z - a.z) * t });
        return out;
      }
      acc += segLen;
      out.push({ ...b });
      prevIdx = curIdx;
      cur = dir === 1 ? cur + 1 : cur - 1;
      steps += 1;
    }
    return out;
  };
  // Trim `pts` from its own start by `target` mm of arc, replacing the
  // consumed points with the single exact interpolated point.
  const sliceTrimFromStart = (pts, target) => {
    if (target <= 0) return pts;
    let acc = 0;
    for (let i = 1; i < pts.length; i++) {
      const segLen = sliceDist3(pts[i - 1], pts[i]);
      if (acc + segLen >= target) {
        const t = segLen > 1e-9 ? (target - acc) / segLen : 0;
        const a = pts[i - 1]; const b = pts[i];
        const p = { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, z: a.z + (b.z - a.z) * t };
        return [p, ...pts.slice(i)];
      }
      acc += segLen;
    }
    return pts.slice(-1);
  };
  const extendFrontChains = (frontSegs, backSegs, targetMm) => {
    const linkSegments = G3.linkSegments;
    if (!linkSegments) return frontSegs.map((e) => [e[0], e[1]]);
    if (!targetMm) return linkSegments(frontSegs);
    const frontChains = linkSegments(frontSegs);
    if (!frontChains.length) return [];
    let fullPlaneRings = null;
    const getFullPlaneRings = () => {
      if (!fullPlaneRings) fullPlaneRings = linkSegments(frontSegs.concat(backSegs));
      return fullPlaneRings;
    };
    const findInRings = (rings, pt) => {
      for (let ri = 0; ri < rings.length; ri++) {
        const idx = rings[ri].findIndex((p) => slice2DKey(p) === slice2DKey(pt));
        if (idx !== -1) return { ring: rings[ri], idx };
      }
      return null;
    };
    return frontChains.map((chain) => {
      if (chain.length < 2) return chain;
      const a0 = chain[0];
      const aN = chain[chain.length - 1];
      const isClosedChain = chain.length >= 4 && sliceDist3(a0, aN) < 1e-6;
      if (isClosedChain) return chain; // no ends to move
      if (targetMm > 0) {
        const rings = getFullPlaneRings();
        const hit0 = findInRings(rings, a0);
        const hitN = findInRings(rings, aN);
        let extraStart = [];
        if (hit0 && chain.length > 1) {
          const nb = sliceNeighborAway(hit0.ring, hit0.idx, chain[1]);
          if (nb) extraStart = sliceWalkArc(hit0.ring, hit0.idx, nb.dir, nb.closed, nb.n, targetMm);
        }
        let extraEnd = [];
        if (hitN && chain.length > 1) {
          const nb = sliceNeighborAway(hitN.ring, hitN.idx, chain[chain.length - 2]);
          if (nb) extraEnd = sliceWalkArc(hitN.ring, hitN.idx, nb.dir, nb.closed, nb.n, targetMm);
        }
        return [...extraStart.slice().reverse(), ...chain, ...extraEnd];
      }
      // Negative — trim inward from each end, capped so the two trims can
      // never cross (a run can shrink but never vanish or invert).
      let chainLen = 0;
      for (let i = 1; i < chain.length; i++) chainLen += sliceDist3(chain[i - 1], chain[i]);
      const cap = Math.min(-targetMm, chainLen * 0.45);
      let trimmed = sliceTrimFromStart(chain, cap);
      trimmed = sliceTrimFromStart(trimmed.slice().reverse(), cap).reverse();
      return trimmed;
    });
  };

  const Scene3DNS = (Vectura.Scene3D = Vectura.Scene3D || {});
  // analyticProjectLocal / localPlaneNormal / inverseObjectTransform are
  // exposed alongside refineRing/buildSliceSegments so tests can drive the
  // REAL W-27c Newton projector (and its rotated-transform plane math)
  // directly, the same way refineRing's own `analyticProject` option was
  // already exercised — rather than re-deriving the fix's own math in test
  // code, which would validate Newton's method in general and not this
  // wiring in particular.
  Scene3DNS.Slices = {
    buildSliceSegments,
    refineRing: refineSliceRing,
    analyticProjectLocal: sliceAnalyticProjectLocal,
    localPlaneNormal: sliceLocalPlaneNormal,
    inverseObjectTransform: sliceInverseObjectTransform,
    // W-35 — exposed for direct, world-space unit coverage of the end-overlap
    // mechanism (arc advance / trim / faceted inertness), the same rationale
    // as the four exports above: validate THIS wiring, not a re-derivation
    // of it in test code.
    extendFrontChains,
  };

  const FALLBACK_STYLE = { penId: null, mapper: 'none', params: {} };

  // Mappers that fill the SURFACE (vs 'none' = outlines, 'wireframe' = edges).
  // A surface fill replaces the face outline + creases with the treatment.
  // hatch/crosshatch are line fills handled in-plane; contour/spiral/stipple are
  // region fills delegated to Scene3D.Mappers on the projected region polygon.
  const SURFACE_FILL = new Set(['hatch', 'crosshatch', 'contour', 'spiral', 'stipple']);
  const REGION_MAPPERS = new Set(['contour', 'spiral', 'stipple']);
  // W-02 follow-up (drift guard) — the SAME five mappers are read by
  // `SCENE_FILL_STYLES.isReachableOn` (src/config/context-bar.js) via
  // `Vectura.Scene3D.Params.SURFACE_FILL_MAPPERS` (params.js), which used to be
  // an independently hand-copied literal with nothing pinning the two lists
  // equal. Exposing THIS Set (the engine's own dispatch gate, and now the
  // file's only literal copy — see the highlightCfg altFillMapper clamp below,
  // which used to declare a second one) gives params.js a live source to
  // mirror instead of a floating duplicate.
  //
  // W-21 reviewer follow-up — this used to hand out the LIVE `SURFACE_FILL`
  // Set itself, "read-only by convention" only: `Object.freeze` on a Set does
  // NOT intercept `.add`/`.delete` (they mutate an internal slot, not an own
  // property), so any external `.add`/`.delete` on the exported value quietly
  // corrupted every one of this file's five dispatch sites that read
  // `SURFACE_FILL.has(...)` directly. A read-only VIEW closes that: it forwards
  // `has`/`size`/iteration to the real Set but carries no `add`/`delete` of its
  // own, so calling either on the export throws `TypeError: ... is not a
  // function` instead of silently mutating engine dispatch.
  const readonlySetView = (set) => {
    const view = { has: (v) => set.has(v), get size() { return set.size; } };
    view[Symbol.iterator] = () => set[Symbol.iterator]();
    return Object.freeze(view);
  };
  Scene3DNS.SURFACE_FILL_MAPPERS = readonlySetView(SURFACE_FILL);

  // ── THE OBJECT PLOT FLOOR (§0 / C15) ───────────────────────────────────────
  //
  // No single OBJECT hatch family may rule closer than this multiple of the pen
  // width ON PAPER. Two different bounds want a say here and the floor has to
  // satisfy both; only one of them binds.
  //
  //   THE CRAFT RULE (§0). "Past roughly 1.2 x pen width you do not get darker
  //   by ruling closer, you get a flooded blob." That is a statement about wet
  //   ink, and it is where the constant's old value of 1.2 came from.
  //
  //   C15, which the old comment CITED but could not enforce. A single family
  //   at `mult x pen` covers `pen / (mult x pen)` = `1 / mult` of the paper, so
  //   at 1.2 its coverage is 0.8333 — and C15's clause is "a run of windows at
  //   D >= 0.80 is a breach". The floor legalised, by construction, a single
  //   family that breaches the criterion named on the line above it. (Round 9
  //   scorecard §4.2. Round 9 fixed WHERE the floor is measured; this fixes that
  //   its VALUE could not bind the thing it names.)
  //
  // THE VALUE. `1 / mult < 0.80` needs `mult > 1.25` STRICTLY — at exactly 1.25
  // the coverage is exactly 0.80, which is the breach threshold and not under
  // it, so the review's ">= 1.25" is off by the relation. And `criteria.md` §0
  // requires a bar to name its instrument: `pen / pitch` is an ideal quantity
  // closest to the boolean grid, and the browser raster reads 8-12 % higher on
  // the same drawing. C15's 0.80 names no instrument, so the floor clears it on
  // the worse one:
  //
  //     1 / 1.25 = 0.8000   breach outright
  //     1 / 1.40 = 0.7143   x 1.12 = 0.800  — lands ON the bar, no margin
  //     1 / 1.50 = 0.6667   x 1.12 = 0.747  — clear on both instruments
  //
  // 1.5 also satisfies the craft rule with room, since it is strictly wider than
  // 1.2. It enters as `Math.max(requestedPitch, mult x pen)`, so it can only
  // WIDEN a pitch: raising it can remove ink, never add it. At the shadow-
  // anatomy pen of 0.3 mm the floor is 0.45 mm against requested pitches of
  // ~2 mm, so it binds on nothing in this workstream and the change measures
  // zero — which is the point. A floor is not there to bind today; it is there
  // so that no scene CAN reach the breach.
  //
  // NOT to be confused with `PLOT_FLOOR_MULT` in `src/core/scene3d/shadows.js`,
  // which is the CAST SHADOW's floor and is explicitly protected.
  const PLOT_FLOOR_MULT_OBJ = 1.5;
  // Coverage of a single family at a given pen-width multiple. Pen-independent.
  const singleFamilyCoverage = (mult) => 1 / mult;

  const makeStyleResolver = (styleTable) => {
    const cascade = Vectura.Scene3D && Vectura.Scene3D.StyleCascade;
    const cache = new Map();
    return (objectId, faceId) => {
      const key = `${objectId}/${faceId}`;
      if (cache.has(key)) return cache.get(key);
      let style = FALLBACK_STYLE;
      if (cascade && typeof cascade.resolve === 'function') {
        try {
          style = cascade.resolve(styleTable, { objectId, faceId }) || FALLBACK_STYLE;
        } catch (err) {
          style = FALLBACK_STYLE;
        }
      }
      // U5 M9a — the Spiral Type wound from the specular point (`spiralCenter:
      // 'highlight'`) IS the Origin Spiral monoline law, which draws under Hatch.
      // Run it as that, so the fill engine sees exactly the style it always saw.
      if (style && style.mapper === 'spiral' && style.params && style.params.spiralCenter === 'highlight') {
        style = { ...style, mapper: 'hatch', params: { ...style.params, toneLaw: 'originSpiral' } };
      }
      cache.set(key, style);
      return style;
    };
  };

  // Fold every CSG record's per-fragment source-attributed styles into a
  // NON-PERSISTENT clone of the style table, so a combined unit's fragments
  // resolve to their originating objects through the ordinary byFace cascade.
  // Keys are `${record.id}/${faceId}` — record.id is the primary the carve
  // borrows, faceId the unique `face:csg:<i>`, so entries never collide. Returns
  // the ORIGINAL table (same reference) when no record carries overrides, so the
  // common single-style case is byte-identical.
  const mergeCsgFaceStyles = (styleTable, records) => {
    const extra = {};
    let any = false;
    (records || []).forEach((r) => {
      const ov = r && r.faceStyleOverrides;
      if (!ov) return;
      Object.keys(ov).forEach((faceId) => { extra[`${r.id}/${faceId}`] = ov[faceId]; any = true; });
    });
    if (!any) return styleTable;
    const src = styleTable && typeof styleTable === 'object' ? styleTable : {};
    return { ...src, byFace: { ...(src.byFace || {}), ...extra } };
  };

  // fillDensity (0–500; UI ceiling raised 100→200→500 across three rounds)
  // → hatch spacing in document mm. Monotonic: denser in, tighter lines out.
  //
  // 0-100 is BYTE-IDENTICAL to the pre-rescale formula
  // (`Math.max(1, 14 - 0.13 * clamp(d, 0, 100))`) — existing saved artwork
  // must render unchanged, so that arm is untouched, just re-clamped at its
  // own boundary. It already floors at exactly 1mm at d=100 (14 - 0.13*100 =
  // 1), so the `Math.max(1, …)` there never actually engages within 0-100.
  //
  // 100-200 is untouched from the prior round: linearly continues the
  // descent from 1mm down to HATCH_SPACING_FLOOR_MM at d=200. That floor is
  // 0.3mm — below a typical plotter nib/fineliner width (≈0.3-0.5mm), so
  // tighter spacing only multiplies path count and draw time without adding
  // visible density; ink just re-covers the same groove. This is the honest
  // "meaningful" ceiling: past d≈200-220 the spacing is already finer than
  // most pens can resolve.
  //
  // 200-500 is new: the raised ceiling asks for more headroom than the
  // meaningful bound above actually has. Rather than silently plateau again
  // (the exact defect the two floors above were built to fix) OR pretend
  // sub-nib spacing is meaningful, this arm continues the SAME taper shape
  // one notch further, from 0.3mm down to HATCH_SPACING_FLOOR_EXT_MM
  // (0.18mm) at d=500. That is honestly a path-count/plot-time knob, not a
  // visible-tone knob — see the report this shipped with for the measured
  // density beyond which the drawing stops changing. `hatchPolygon`
  // (geometry3d.js) already hard-caps at 2000 lines per polygon regardless,
  // so this arm cannot runaway even at the extreme end.
  const HATCH_SPACING_FLOOR_MM = 0.3;
  const HATCH_SPACING_FLOOR_EXT_MM = 0.18;
  // The minSpacing floor to hand `hatchPolygon` for a given density: flat at
  // HATCH_SPACING_FLOOR_MM through the whole 0-200 range (unchanged — this is
  // what protects every existing d<=200 document), then follows the SAME
  // 200-500 taper `hatchSpacing` itself uses, so the floor never re-clamps
  // the value `hatchSpacing` just computed back upward.
  const hatchFloorFor = (density) => {
    const d = clamp(finite(density, 50), 0, 500);
    if (d <= 200) return HATCH_SPACING_FLOOR_MM;
    const t = (d - 200) / 300; // 0..1 across the new 200→500 span
    return HATCH_SPACING_FLOOR_MM - t * (HATCH_SPACING_FLOOR_MM - HATCH_SPACING_FLOOR_EXT_MM);
  };
  // fs-v2-facetedangle — the automatic tone-zone cross family's OWN floor.
  // `crossFamilies`'s dark-side second direction (`spacing / w`, w<=1) kept
  // the historic unconditional 1mm floor while family A above it got
  // `minSpacing` relief, so above Density 100 family A tightened past 1mm
  // while the cross family could not — the ink ratio between the two
  // families shifted with density and the AGGREGATE rendered bearing
  // drifted even though `fillAngle` never changed (11.0deg at d50, 4.1deg at
  // d150 on a box, fillAngle 20).
  //
  // Naively threading `hatchFloorFor` in unconditionally is NOT safe: unlike
  // family B's `crossDensityRatio` (which is the only thing that risks going
  // sub-1mm at d<=100, the reason THAT branch stays floored), this family's
  // `spacing` already comes out of `spacingBand` as `Math.max(penWidth,
  // s0/gain)`, and `gain` can exceed 1 (T-zone `coverageGain(0)`, up to
  // ~1.6) even at density <= 100 — so `spacing / w` can already sit under
  // 1mm in an EXISTING saved document at low density, same trap `minSpacing`
  // dodges elsewhere. So this is gated exactly like `curvedMasterFloorPen`
  // above (the curved path's analogous relief, same density boundary, same
  // reasoning): `undefined` for d<=100, so the option is OMITTED and
  // `hatchPolygon`'s own untouched 1mm default applies — byte-identical to
  // today, by construction. Only above 100 does it relax, and only to the
  // SAME floor family A already uses, so the two families move together and
  // the ratio stops drifting.
  const crossFloorFor = (density) => {
    const d = clamp(finite(density, 50), 0, 500);
    return d <= 100 ? undefined : hatchFloorFor(d);
  };
  const hatchSpacing = (density) => {
    const d = clamp(finite(density, 50), 0, 500);
    if (d <= 100) return Math.max(1, 14 - 0.13 * d);
    if (d <= 200) {
      const t = (d - 100) / 100; // 0..1 across the 100→200 span
      return 1 - t * (1 - HATCH_SPACING_FLOOR_MM);
    }
    return hatchFloorFor(d); // 200-500: the floor function IS the formula here
  };
  // Spiral pitch (mm) from Density (I13): Density 100 collapses the pitch toward
  // the pen width so the loops FULLY overlap; lower Density opens it to ~14mm. An
  // explicit spiralPitch wins over this (spiralOptsFrom); this is only the fallback.
  const spiralPitchFor = (density) => clamp(14 - 0.136 * clamp(finite(density, 50), 0, 100), 0.35, 14);
  // Region-fill spacing (mm): an explicit contourStep wins (contour only, floor 0.18
  // so a user-set value equal to the auto value is never re-clamped); the spiral
  // uses the pitch law above; every other region mapper uses Density.
  const regionSpacingFor = (mapper, styleParams) => {
    const sp = styleParams || {};
    if (mapper === 'contour' && Number.isFinite(sp.contourStep)) return clamp(sp.contourStep, 0.18, 40);
    if (mapper === 'spiral') return spiralPitchFor(finite(sp.fillDensity, 50));
    return hatchSpacing(finite(sp.fillDensity, 50));
  };
  // Pure auto-spacing helpers, shared with the panel so it stops duplicating them.
  Scene3DNS.Spacing = { hatchSpacing, regionSpacingFor, spiralPitchFor };

  // ── CURVED-PATH DENSITY HEADROOM (I5 follow-up) ─────────────────────────────
  // `hatchSpacing` above fixed Density > 100 on FACETED primitives. Curved
  // primitives (sphere/torus/capsule/…) route through SurfaceFill's own
  // parametric master grid instead, and that grid floors its line-count pitch
  // at a SEPARATE constant, `PLOT_FLOOR_PEN` (2.2 × pen, declared in
  // surface-fill.js and duplicated here as CURVED_FLOOR_PEN_MAX for the same
  // "read together, not import" reason `MONO_PLOT_FLOOR_PEN` below is).
  // Measured: a sphere's line count went 27/61/61/61 across d=50/100/150/200
  // — flat above 100, because `tonePitch` (density's own signal) keeps
  // shrinking past d=100 while the floor it's clamped against does not, so
  // every Density above ~100 collapses onto the identical clamped pitch.
  //
  // The fix mirrors `hatchSpacing`'s own two-arm shape rather than just
  // swapping the constant for a lower one:
  //   0-100  → returns `undefined`, so SurfaceFill's `masterFloorPen` option
  //            is OMITTED and its committed 2.2×-pen default applies exactly
  //            as before. That floor ALREADY binds at d=100 today (tonePitch
  //            there is well under it), so lowering it for d<=100 would move
  //            existing saved artwork — the same trap `minSpacing` above
  //            dodges for the faceted crosshatch family.
  //   100-200 → linearly relaxes the multiplier down to CURVED_FLOOR_PEN_MIN
  //            = 1.2× pen, the bound surface-fill.js's own PLOT_FLOOR_PEN
  //            comment names as the point real ink floods (2.2× was always
  //            the STRICTER, conservative bar chosen there; 1.2× is the
  //            honest physical one). TAPERING the floor itself — not just
  //            lowering it once — is what keeps the line count strictly
  //            increasing all the way to d=200: a fixed lower floor, however
  //            low, still goes flat again the moment tonePitch dips under it
  //            a second time.
  // Threaded only into the ONE direct density→line-count SurfaceFill call
  // below. The curved crosshatch family-B count derives from family A's own
  // N by ratio (`count / crossRatio` in surface-fill.js), not by an
  // independent spacing/floor comparison, so there is no equivalent
  // "already-sub-floor in a saved document" risk to dodge for it the way
  // `minSpacing` has to for the faceted path's `spacing × crossDensityRatio`.
  const CURVED_FLOOR_PEN_MAX = (Vectura.Scene3D && Vectura.Scene3D.Regions && Vectura.Scene3D.Regions.PLOT_FLOOR_PEN) || 2.2; // == surface-fill.js's PLOT_FLOOR_PEN
  const CURVED_FLOOR_PEN_MIN = 1.2; // the "ink floods" bound, not the conservative one
  // 200-500 (fs-m1, ceiling raised again): 1.2x pen is ALREADY the point
  // surface-fill.js's own comment names as where real ink floods, so pushing
  // the master-grid floor lower still is past the honest physical limit —
  // it is not a tone knob any more, only a path-count knob, exactly like
  // `HATCH_SPACING_FLOOR_EXT_MM` above. Kept small (1.2 → 0.7x pen) and, same
  // as before, TAPERED rather than swapped to a single lower constant, so N
  // keeps climbing instead of re-flattening at a new plateau. `masterGrid`'s
  // own MASTER_MAX_LINES (420, surface-fill.js) is the hard backstop that
  // keeps this bounded regardless of how far density pushes.
  const CURVED_FLOOR_PEN_EXT_MIN = 0.7;
  const curvedMasterFloorPen = (density) => {
    const d = clamp(finite(density, 50), 0, 500);
    if (d <= 100) return undefined;
    if (d <= 200) {
      const t = (d - 100) / 100;
      return CURVED_FLOOR_PEN_MAX - t * (CURVED_FLOOR_PEN_MAX - CURVED_FLOOR_PEN_MIN);
    }
    const t = (d - 200) / 300; // 0..1 across the new 200→500 span
    return CURVED_FLOOR_PEN_MIN - t * (CURVED_FLOOR_PEN_MIN - CURVED_FLOOR_PEN_EXT_MIN);
  };

  // ── CURVED-PATH DENSITY, SPARSE END (F-01 / W-01) ───────────────────────────
  // `curvedMasterFloorPen` above fixes the DENSE end (Density > 100) going
  // flat on curved primitives. The SPARSE end had the mirror defect, and it
  // was worse: `hatchSpacing` only tapers 14mm -> 7.5mm across Density 1-50
  // (a shallow 1.85x), and surface-fill.js's master grid clamps to a
  // DENSITY-FREE floor (`o6Pitch`, tuned to land in that same narrow
  // neighbourhood — the "the centre light must still carry ink" O6 bound)
  // whenever `tonePitch` is coarser than it. Since `tonePitch` never got
  // finer than that floor before Density ~49.5, the floor — not Density —
  // set the grid for every value from 1 to 49: measured, a default sphere's
  // Ladder fill count was 22 at every one of Density 1 through 49, byte-
  // identical, then jumped to 23 at 50 (findings.json F-01).
  //
  // `Vectura.Scene3D.SurfaceFill`'s own `o6Pitch` is fixed alongside this (it
  // no longer clamps flat once `tonePitch` asks to be sparser than it — see
  // its own comment) so the floor stops overriding Density outright. But
  // `hatchSpacing`'s own 1.85x taper is too shallow on its own: once
  // quantised to an integer ruling count it still only separates Density 1
  // from 49 by a few rulings, and the master grid's LADDER banding rounds
  // each tone band's line count independently, so ruling counts one or two
  // apart can rank a shade out of the density order they came from (measured:
  // N=17->18 as Density crosses ~7 nets fewer drawn segments, not more, from
  // banding rounding alone — not a bug in this fix, a pre-existing property
  // of quantizing a handful of rulings into a several-band ladder).
  //
  // So the sparse end doesn't just unclamp the existing taper, it widens it:
  // below Density 50 (unaffected above -- `d(50) === hatchSpacing(50)`
  // exactly, so every existing d>=50 document, including the O27 "same law"
  // parity direction, is untouched) the taper becomes GEOMETRIC rather than
  // `hatchSpacing`'s own linear shape, spanning `CURVED_SPARSE_PITCH_BOOST`x
  // `hatchSpacing(50)` at Density 1 down to 1x at Density 50.
  //
  // FOLLOW-UP (W-01 adversarial review, M1): 6 was NOT wide enough at the
  // audit's own literal checkpoints (1/10/25/50) on every primitive — the
  // banding-rounding property above is not monotone in ruling count, so
  // WIDENING the pitch curve does not uniformly help; it only moves WHICH
  // checkpoint lands on an unlucky ruling count (measured: boost 6 dipped
  // sphere at d=10 and tied+dipped torus at d=10; boost 8-18 fixed sphere/
  // cone but left torus's d=1 and d=10 both pinned to the absolute plot-
  // safety floor, N=4 -- a legitimate tie, not a defect, but still short of
  // "strictly increasing"). `CURVED_SPARSE_PITCH_BOOST` (4.1) was re-picked
  // by sweeping against sphere/torus/cone x hatch x {ladder, fineLadder}
  // simultaneously: it is the value where all six combos' drawn path count
  // is non-decreasing AND every one of the six has strictly increasing
  // total ink (path length) across Density 1/10/25/50 -- see
  // `tests/unit/scene3d-curved-density-sparse-end.test.js`'s "literal
  // checkpoints" describe block for the exact pinned numbers.
  //
  // Only threaded into the ONE direct density->tonePitch SurfaceFill call
  // (mirrors `curvedMasterFloorPen`'s own scope note) — no other caller reads
  // this, so nothing else moves.
  const CURVED_SPARSE_PITCH_BOOST = 4.1;
  const curvedSparseTonePitch = (density) => {
    const d = clamp(finite(density, 50), 0, 500);
    if (d >= 50) return hatchSpacing(d); // byte-identical: untouched formula
    const t = (clamp(d, 1, 50) - 1) / 49; // 0 at d=1 -> 1 at d=50
    const boost = CURVED_SPARSE_PITCH_BOOST ** (1 - t);
    return hatchSpacing(50) * boost;
  };

  // Density -> the mono laws' clearance scale (fill-style review U4b). Exactly 1
  // at the shipped default Density (50), > 1 denser, < 1 sparser. The mono laws
  // ignored Density entirely before this (their `makeCtx` never read
  // `masterPitch`). Built from the same curve the curved ladder already uses, so
  // the slider means the same thing on every Fill Style.
  // Light model v2 (H2): the legacy curve reaches the laws' clamp (4x) by Density ~80, so 100 and 200 were identical. v2 spends the
  // same 1..4 span over 50..200 (geometric, 1 at the shipped Density 50) so every Density step still changes the fill.
  const V2_DENSITY_SPAN = 150;
  const monoDensityScale = (density, v2) => (v2
    ? clamp(Math.pow(4, (clamp(finite(density, 50), 0, 200) - 50) / V2_DENSITY_SPAN), 0.25, 4)
    : clamp(curvedSparseTonePitch(50) / Math.max(1e-6, curvedSparseTonePitch(density)), 0.25, 4));

  // U5 (R3-1) — "Flat vs Surface" is ONE setting, `wrap`: 'surface' (default) wraps the
  // fill round the form, 'flat' draws it in screen space (a Contour's silhouette inset
  // rings, a Spiral's clipped Archimedean spiral, a faceted Hatch's screen-space
  // angle). It replaces contourStyle:'region', spiralMode:'flatClip' and
  // angleRef:'screen'. The old keys are still honoured for a bag that has not been
  // through normalizeStyle yet, so an un-migrated bag draws identically.
  const styleWrapFlat = (sp, mapper) => {
    const s = sp || {};
    if (s.wrap === 'flat') return true;
    if (s.wrap === 'surface') return false;
    if (mapper === 'contour') return s.contourStyle === 'region';
    if (mapper === 'spiral') return s.spiralMode === 'flatClip';
    return s.angleRef === 'screen';
  };

  // The Density a mono law reads from a style bag. A LEGACY document carries
  // `monoDensityLegacyAt` (see Params.pinLegacyMonoDensity): while Density still
  // equals it, the law reads 50 (what it effectively rendered when Density was
  // inert); an edit releases the pin.
  const isToneV2 = (p) => Boolean(p && p.tone && p.tone.model === 'v2');
  const monoDensityOf = (sp) => {
    const d = finite(sp && sp.fillDensity, 50);
    const pin = sp && sp.monoDensityLegacyAt;
    return (Number.isFinite(pin) && pin === d) ? 50 : d;
  };

  // Strip the geometry-mutating part of a treatment, keeping only the line-type
  // dash. Edges and per-face outlines are DOUBLE-DRAWN (the face outline loop and
  // the silhouette/crease/boundary edge pass both emit the same structural edge);
  // wobbling only one copy would split them. So structural lines take dash only,
  // while sceneFill lines (unique, no double-draw) take the full wobble/overstroke.
  const dashOnly = (tr) => {
    if (!tr || (tr.wobble <= 0 && !tr.overstroke)) return tr;
    return {
      lineType: tr.lineType, dash: tr.dash, wobble: 0, wobbleScale: tr.wobbleScale,
      overstroke: false, amp: 0, active: Boolean(tr.dash),
    };
  };

  // The 2D boundary of a set of front faces = edges shared by exactly one face
  // in the set (interior edges appear twice and cancel). Returns [[p0,p1],…] in
  // projected 2D. This silhouette (outer rim + any holes) is what a continuous
  // surface hatch fills, via the even-odd rule below.
  const frontRegionBoundary = (record, faceIndices) => {
    const counts = new Map();
    const seg = new Map();
    faceIndices.forEach((fi) => {
      const idx = record.faceIndexArrays[fi];
      if (!Array.isArray(idx)) return;
      for (let e = 0, f = idx.length - 1; e < idx.length; f = e++) {
        const a = idx[f]; const b = idx[e];
        const key = a < b ? `${a}_${b}` : `${b}_${a}`;
        counts.set(key, (counts.get(key) || 0) + 1);
        if (!seg.has(key)) seg.set(key, [a, b]);
      }
    });
    const out = [];
    counts.forEach((c, key) => {
      if (c !== 1) return;
      const [a, b] = seg.get(key);
      const pa = record.projected[a]; const pb = record.projected[b];
      if (pa && pb && Number.isFinite(pa.x) && Number.isFinite(pb.x)) {
        out.push([{ x: pa.x, y: pa.y }, { x: pb.x, y: pb.y }]);
      }
    });
    return out;
  };

  // Screen-space depth lookup over a set of a record's faces: z of the face
  // plane at (x, y) where a face's polygon contains the point (the nearest wins
  // when several overlap; larger z is nearer the viewer, as in hlr.js). `resample` splits a polyline into short pieces and
  // stamps each vertex with that depth (falling back to `fallbackZ`).
  const DEPTH_SAMPLE_STEP_MM = 0.75;
  // Pull the stamped depth a hair toward the viewer so a fill that lies ON its
  // own face is never judged hidden by that very face (or its coplanar twins).
  // (Far below the clipper's own 0.05 bias, so real occluders still win.)
  const DEPTH_FILL_BIAS = 1e-3;
  const makeFaceDepthSampler = (record, faceIndices) => {
    const entries = [];
    let minX = Infinity; let minY = Infinity; let maxX = -Infinity; let maxY = -Infinity;
    faceIndices.forEach((fi) => {
      const face = record.faces[fi];
      const poly = face && face.polygon;
      if (!Array.isArray(poly) || poly.length < 3) return;
      const plane = Vectura.Scene3D.HLR.fitSupportPlane(poly);
      if (!plane) return;
      let x0 = Infinity; let y0 = Infinity; let x1 = -Infinity; let y1 = -Infinity;
      poly.forEach((q) => {
        if (q.x < x0) x0 = q.x; if (q.x > x1) x1 = q.x;
        if (q.y < y0) y0 = q.y; if (q.y > y1) y1 = q.y;
      });
      entries.push({ poly, plane, x0, y0, x1, y1 });
      if (x0 < minX) minX = x0; if (y0 < minY) minY = y0;
      if (x1 > maxX) maxX = x1; if (y1 > maxY) maxY = y1;
    });
    const N = 32;
    const w = Math.max(1e-6, (maxX - minX) / N);
    const h = Math.max(1e-6, (maxY - minY) / N);
    const cells = new Map();
    entries.forEach((en) => {
      for (let gx = Math.floor((en.x0 - minX) / w); gx <= Math.floor((en.x1 - minX) / w); gx++) {
        for (let gy = Math.floor((en.y0 - minY) / h); gy <= Math.floor((en.y1 - minY) / h); gy++) {
          const k = gx * 4096 + gy;
          let b = cells.get(k);
          if (!b) { b = []; cells.set(k, b); }
          b.push(en);
        }
      }
    });
    const inside = (poly, x, y) => {
      let c = false;
      for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
        const a = poly[i]; const b = poly[j];
        if ((a.y > y) !== (b.y > y) && x < ((b.x - a.x) * (y - a.y)) / ((b.y - a.y) || 1e-12) + a.x) c = !c;
      }
      return c;
    };
    const depthAt = (x, y) => {
      const b = cells.get(Math.floor((x - minX) / w) * 4096 + Math.floor((y - minY) / h));
      if (!b) return null;
      let best = null;
      for (let i = 0; i < b.length; i++) {
        const en = b[i];
        if (x < en.x0 - 1e-6 || x > en.x1 + 1e-6 || y < en.y0 - 1e-6 || y > en.y1 + 1e-6) continue;
        if (!inside(en.poly, x, y)) continue;
        const z = en.plane.A * x + en.plane.B * y + en.plane.C;
        if (best === null || z > best) best = z;
      }
      return best;
    };
    const resample = (line, fallbackZ) => {
      const out = [];
      const push = (x, y) => {
        // Probe a hair inward of exact edges so boundary points still find a face.
        const z = depthAt(x, y);
        out.push({ x, y, z: (z === null ? fallbackZ : z) + DEPTH_FILL_BIAS });
      };
      for (let i = 0; i < line.length; i++) {
        if (i === 0) { push(line[0].x, line[0].y); continue; }
        const a = line[i - 1]; const b = line[i];
        const len = Math.hypot(b.x - a.x, b.y - a.y);
        const n = Math.max(1, Math.ceil(len / DEPTH_SAMPLE_STEP_MM));
        for (let k = 1; k <= n; k++) push(a.x + ((b.x - a.x) * k) / n, a.y + ((b.y - a.y) * k) / n);
      }
      return out;
    };
    return { depthAt, resample };
  };

  // Even-odd point-in-region test against a set of boundary segments.
  const pointInSegments = (x, y, segments) => {
    let inside = false;
    for (let i = 0; i < segments.length; i++) {
      const a = segments[i][0]; const b = segments[i][1];
      if ((a.y > y) !== (b.y > y) && x < ((b.x - a.x) * (y - a.y)) / ((b.y - a.y) || 1e-12) + a.x) inside = !inside;
    }
    return inside;
  };

  // Cut a polyline (points may carry z and other fields) to the part inside the
  // even-odd region bounded by `segments`. Edge crossings are bisected so a cut
  // line stops on the boundary. Returns an array of polylines (same point shape).
  const REGION_CLIP_STEP_MM = 0.5;
  const clipLineToRegion = (line, segments) => {
    if (!Array.isArray(line) || line.length < 2 || !segments.length) return [];
    const lerpPt = (a, b, t) => {
      const o = { ...a };
      o.x = a.x + (b.x - a.x) * t; o.y = a.y + (b.y - a.y) * t;
      if (Number.isFinite(a.z) && Number.isFinite(b.z)) o.z = a.z + (b.z - a.z) * t;
      return o;
    };
    const out = [];
    let cur = null;
    let prev = null;
    let prevIn = false;
    const feed = (pt) => {
      const inn = pointInSegments(pt.x, pt.y, segments);
      if (prev && inn !== prevIn) {
        let lo = 0; let hi = 1;
        for (let k = 0; k < 8; k++) {
          const m = (lo + hi) / 2;
          const q = lerpPt(prev, pt, m);
          if (pointInSegments(q.x, q.y, segments) === prevIn) lo = m; else hi = m;
        }
        const edge = lerpPt(prev, pt, (lo + hi) / 2);
        if (prevIn) { cur.push(edge); if (cur.length >= 2) out.push(cur); cur = null; } else { cur = [edge]; }
      }
      if (inn) { if (!cur) cur = []; cur.push(pt); }
      prev = pt; prevIn = inn;
    };
    for (let i = 0; i < line.length; i++) {
      if (i > 0) {
        const a = line[i - 1]; const b = line[i];
        const n = Math.min(64, Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / REGION_CLIP_STEP_MM)));
        for (let k = 1; k < n; k++) feed(lerpPt(a, b, k / n));
      }
      feed(line[i]);
    }
    if (cur && cur.length >= 2) out.push(cur);
    out.forEach((l) => { if (line.highlight === true) l.highlight = true; });
    return out;
  };

  // U7 — front-region boundary of a CURVED CSG carve, from a robust polygon union of the front faces' projected
  // polygons (coords snapped to 1e-6 first, so the sweep never sees near-coincident T-junction vertices). The edge-count
  // boundary above treats every BSP T-junction as a boundary edge and the even-odd scanline then shreds the region. Returns
  // [[p0,p1],…] ring edges (outer + holes), or null on ANY failure/empty result so the caller keeps today's boundary.
  const csgFrontUnionBoundary = (record, faceIndices, areaOut, snapUnit, snapOrigin) => {
    const FB = Vectura.FillBoolean;
    if (!FB || typeof FB.union !== 'function' || typeof FB.ringToMultiPolygon !== 'function') return null;
    try {
      if (typeof FB.consumeLastOpError === 'function') FB.consumeLastOpError();
      // U7b: an optional coarser snap (retry of a failed sweep); absent = the historic 1e-6 grid, byte-identical.
      // The coarse grid is anchored at `snapOrigin` (a point of the object itself) so a rigid screen translation of the
      // object leaves the snapped geometry unchanged: the fill must translate with its group.
      const snapAt = (v, o) => Math.round((v - o) / snapUnit) * snapUnit + o;
      const ox = snapOrigin ? snapOrigin.x : 0; const oy = snapOrigin ? snapOrigin.y : 0;
      const snap = Number.isFinite(snapUnit) ? null : (v) => Math.round(v * 1e6) / 1e6;
      const geoms = [];
      faceIndices.forEach((fi) => {
        const idx = record.faceIndexArrays[fi];
        if (!Array.isArray(idx) || idx.length < 3) return;
        const ring = [];
        for (let i = 0; i < idx.length; i += 1) {
          const pt = record.projected[idx[i]];
          if (!pt || !Number.isFinite(pt.x) || !Number.isFinite(pt.y)) return;
          const sx = snap ? snap(pt.x) : snapAt(pt.x, ox); const sy = snap ? snap(pt.y) : snapAt(pt.y, oy);
          if (Number.isFinite(snapUnit) && ring.length && ring[ring.length - 1].x === sx && ring[ring.length - 1].y === sy) continue;
          ring.push({ x: sx, y: sy });
        }
        if (Number.isFinite(snapUnit) && ring.length < 3) return;
        const mp = FB.ringToMultiPolygon(ring);
        if (mp.length) geoms.push(mp);
      });
      if (!geoms.length) return null;
      const merged = FB.union(...geoms);
      if (typeof FB.consumeLastOpError === 'function' && FB.consumeLastOpError()) return null;
      if (!Array.isArray(merged) || !merged.length) return null;
      const out = [];
      merged.forEach((poly) => (poly || []).forEach((ring, ri) => {
        // Drop sub-visible slivers/specks (T-junction residue): they break a hatch line into sub-mm fragments and appear or
        // vanish with float noise, so they would make the fill depend on where the object sits on the page.
        if (Math.abs(FB.ringArea(ring)) < 4) return;
        if (areaOut) areaOut.area = (areaOut.area || 0) + (ri === 0 ? 1 : -1) * Math.abs(FB.ringArea(ring)); // U7b: net region area (outer - holes)
        for (let i = 0; i + 1 < ring.length; i += 1) {
          out.push([{ x: ring[i][0], y: ring[i][1] }, { x: ring[i + 1][0], y: ring[i + 1][1] }]);
        }
      }));
      return out.length ? out : null;
    } catch (err) {
      return null;
    }
  };

  // U7 — a flat-fallback fill line of a non-convex CSG carve carries ONE depth (the group's nearZ, i.e. its farthest
  // centroid), so the carve's own near faces hid it entirely under self-occlusion. This returns the carve's front-surface
  // depth at a screen point (largest plane depth over the front faces covering it — the visible surface, bore walls
  // included) so the line is clipped as if it lay ON that surface. null when no face has a usable plane.
  const csgSurfaceDepthFn = (record, faceIndices) => {
    const cells = new Map();
    const CELL = 8;
    const planes = [];
    faceIndices.forEach((fi) => {
      const face = record.faces[fi];
      if (!face || !Array.isArray(face.polygon)) return;
      const plane = Vectura.Scene3D.HLR.fitSupportPlane(face.polygon);
      if (!plane) return;
      let x0 = Infinity; let y0 = Infinity; let x1 = -Infinity; let y1 = -Infinity;
      face.polygon.forEach((q) => { x0 = Math.min(x0, q.x); x1 = Math.max(x1, q.x); y0 = Math.min(y0, q.y); y1 = Math.max(y1, q.y); });
      if (![x0, y0, x1, y1].every(Number.isFinite)) return;
      const entry = { poly: face.polygon, plane, x0, y0, x1, y1 };
      const k = planes.push(entry) - 1;
      for (let cx = Math.floor(x0 / CELL); cx <= Math.floor(x1 / CELL); cx += 1) {
        for (let cy = Math.floor(y0 / CELL); cy <= Math.floor(y1 / CELL); cy += 1) {
          const key = `${cx}_${cy}`;
          const arr = cells.get(key);
          if (arr) arr.push(k); else cells.set(key, [k]);
        }
      }
    });
    if (!planes.length) return null;
    const inPoly = (x, y, poly) => {
      let inside = false;
      for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
        const a = poly[i]; const b = poly[j];
        if ((a.y > y) !== (b.y > y) && x < ((b.x - a.x) * (y - a.y)) / (b.y - a.y) + a.x) inside = !inside;
      }
      return inside;
    };
    return (x, y) => {
      const arr = cells.get(`${Math.floor(x / CELL)}_${Math.floor(y / CELL)}`);
      let best = -Infinity;
      if (arr) {
        for (let i = 0; i < arr.length; i += 1) {
          const e = planes[arr[i]];
          if (x < e.x0 || x > e.x1 || y < e.y0 || y > e.y1 || !inPoly(x, y, e.poly)) continue;
          const d = e.plane.A * x + e.plane.B * y + e.plane.C;
          if (d > best) best = d;
        }
      }
      return best === -Infinity ? null : best;
    };
  };

  // Bridge hairline cracks in a carve's scanline hatch: consecutive 2-point lines whose end/start are closer than `tol`
  // become one line. A crack between two union output polygons appears or vanishes with float noise (so the fill would
  // depend on where the object sits on the page); anything under a pen width is not a visible gap anyway.
  const mergeHairlineGaps = (lines, tol) => {
    const out = [];
    lines.forEach((ln) => {
      const prev = out[out.length - 1];
      if (prev && prev.length === 2 && ln.length === 2
        && Math.hypot(ln[0].x - prev[1].x, ln[0].y - prev[1].y) < tol) {
        out[out.length - 1] = [prev[0], ln[1]];
      } else out.push(ln);
    });
    return out;
  };

  // Resample a polyline so consecutive samples are at most `step` apart (depth varies along a line over a carve).
  const densifyLine = (line, step) => {
    const out = [];
    for (let i = 0; i < line.length; i += 1) {
      const b = line[i];
      if (i === 0) { out.push(b); continue; }
      const a = line[i - 1];
      const n = Math.min(400, Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / step)));
      for (let k = 1; k <= n; k += 1) out.push({ x: a.x + (b.x - a.x) * (k / n), y: a.y + (b.y - a.y) * (k / n) });
    }
    return out;
  };

  // Scanline hatch across the region bounded by `segments` (an arbitrary set of
  // 2D edges forming one or more closed loops), even-odd rule so holes stay
  // empty. Returns [[p0,p1],…]. Continuous across the whole surface, unlike
  // per-face hatching of a fine tessellation.
  //
  // `minSpacing` (optional, default 1 — the historic hard floor) lets a
  // density-driven caller ask for sub-1mm spacing. Every existing call site
  // omits it, so behavior is byte-identical unless a caller opts in.
  const hatchSegments = (segments, angleDeg, spacing, minSpacing, phase0) => {
    if (!segments.length) return [];
    const ang = finite(angleDeg, 45) * Math.PI / 180;
    const dirX = Math.cos(ang); const dirY = Math.sin(ang);
    const perpX = -dirY; const perpY = dirX;
    let pMin = Infinity; let pMax = -Infinity;
    segments.forEach(([a, b]) => {
      [a, b].forEach((p) => {
        const proj = p.x * perpX + p.y * perpY;
        if (proj < pMin) pMin = proj;
        if (proj > pMax) pMax = proj;
      });
    });
    if (!Number.isFinite(pMin)) return [];
    // U7b: an optional group-wide phase origin so per-tone-cluster hatches share one lattice origin (absent = today).
    if (Number.isFinite(phase0) && phase0 < pMin) pMin = phase0;
    const sp = Math.max(Math.max(0, finite(minSpacing, 1)), spacing);
    const count = Math.min(3000, Math.floor((pMax - pMin) / sp));
    const out = [];
    for (let i = 1; i <= count; i++) {
      const offset = pMin + i * sp;
      const hits = [];
      segments.forEach(([a, b]) => {
        const pa = a.x * perpX + a.y * perpY;
        const pb = b.x * perpX + b.y * perpY;
        if ((pa > offset) === (pb > offset)) return;
        const t = (offset - pa) / ((pb - pa) || 1e-9);
        const x = a.x + (b.x - a.x) * t;
        const y = a.y + (b.y - a.y) * t;
        hits.push({ s: x * dirX + y * dirY, x, y });
      });
      hits.sort((p, q) => p.s - q.s);
      // Even-odd: fill between hit pairs (0-1, 2-3, …).
      for (let k = 0; k + 1 < hits.length; k += 2) {
        out.push([{ x: hits[k].x, y: hits[k].y }, { x: hits[k + 1].x, y: hits[k + 1].y }]);
      }
    }
    return out;
  };

  /* w2-scene3d: hatch layer tagging. A fill line from a crossing / third family carries `hfam` >= 1 (frame lines, the faceted
   * cross pass) or a `fam` id from the pose ladder ('over#n', 'gateN#n'); the emit stamps `meta.hatchFam` so the pass stack can
   * split primary from crossing hatch. Primary lines are never stamped (their meta is untouched), and the stamped variant of a
   * base meta is interned so a crossing family costs one object, not one per line. */
  const hatchFamOfLine = (line) => {
    if (!line) return 0;
    return line.hfam > 0 ? line.hfam : 0;
  };
  // SurfaceFill ids each family it opens ('A#0', 'A#1', 'over#2'...). Per side (front / back) the first family opened is the
  // primary ruling; every later one (the crosshatch's second direction, tone-gated and density crossings) is a crossing family.
  const tagHatchLayers = (lines) => {
    if (!Array.isArray(lines)) return;
    const first = [null, null];
    for (let i = 0; i < lines.length; i++) {
      const l = lines[i];
      if (!l || typeof l.fam !== 'string' || l.hfam > 0) continue;
      const side = l.back === true ? 1 : 0;
      if (first[side] === null) first[side] = l.fam;
      else if (l.fam !== first[side]) l.hfam = 1;
    }
  };
  const hatchMetaCache = new WeakMap();
  const withHatchFam = (baseMeta, fam) => {
    if (!(fam > 0) || !baseMeta) return baseMeta;
    let by = hatchMetaCache.get(baseMeta);
    if (!by) { by = new Map(); hatchMetaCache.set(baseMeta, by); }
    let m = by.get(fam);
    if (!m) { m = { ...baseMeta, hatchFam: fam }; by.set(fam, m); }
    return m;
  };
  /* end w2-scene3d */
  const sceneTargetMeta = (objectId, face, edgeClass, depthZ, occluded) => {
    const normal = (face && face.normalWorld) || { x: 0, y: 0, z: 1 };
    return {
      objectId,
      faceId: face ? face.faceId : null,
      edgeClass: edgeClass || null,
      depth: -finite(depthZ, 0), // CONTRACT B: bigger = farther (camera z is bigger = nearer)
      normal: { x: normal.x, y: normal.y, z: normal.z },
      facingUp: normal.y > 0.7,
      occluded: Boolean(occluded),
    };
  };

  // NOTE (F6c, reverted): a closed-form ray/torus self-occlusion depth
  // source (src/core/scene3d/ray-torus.js, kept — see its own test file) was
  // wired in here and tried at two scopes:
  //   1. Applied broadly (every `seg.selfOcclude` call, matching the mesh
  //      bias's own reach): measurably reduced far-sheet survivors in the
  //      independent oracle test but mass-misfired on ordinary ribbon OUTLINE
  //      vertices (roughly a third of all sampled surface points), visibly
  //      fragmenting the whole hatched surface — a regression.
  //   2. Scoped to ONLY SurfaceFill's pre-split `selfOcclusionTest` callback
  //      (exact chart centreline samples, where a tight epsilon is valid):
  //      safe, zero test/visual regressions, but had NO measurable visual
  //      effect on the reported stray dash — confirmed via matched-camera
  //      before/after renders (pixel diff confined to antialiasing noise).
  // Root cause of (1): a ribbon outline vertex sits OFF the true analytic
  // surface by up to ~2.3mm (the ribbon's own half-width/rounding — not a
  // defect), while a genuine cusp occlusion can be as small as ~0.05mm of
  // depth margin on this fixture. Those ranges OVERLAP, so no single
  // z-margin epsilon can separate "harmless outline offset" from "real
  // self-occlusion" at the post-hoc-clip layer, and (2) alone isn't where
  // the visible bug lives. Reverted per this task's own instruction: a
  // disclosed non-fix beats a partial one left in the tree. See the report
  // for the full diagnosis.

  // The primitive → chart (mode, sizes, detail) mapping — mirrors Scene.buildPrimitiveMesh so the wrap fill lands on
  // the rendered surface.
  const TOPOFORM_MODES = {
    sphere: 'sphere', ellipsoid: 'sphere', cylinder: 'cylinder', cone: 'cone',
    torus: 'torus', torusKnot: 'torusKnot', capsule: 'capsule',
    superellipsoid: 'superellipsoid', pyramid: 'pyramid',
  };
  const curvedChartParams = (obj) => {
    const mode = TOPOFORM_MODES[obj.primitive];
    if (!mode) return null; // box/plane/solid are faceted, not chart-wrapped
    const pr = obj.params || {};
    // Clamp to the mesh bounds when they exist (Scene3D.Scene.bounds); in-range values are unchanged.
    const B = Vectura.Scene3D.Scene && Vectura.Scene3D.Scene.bounds;
    const lim = (val) => (B && typeof B.clampTo === 'function' ? B.clampTo(val, -B.SIZE_MAX, B.SIZE_MAX) : val);
    const detailRaw = finite(pr.detail, 24);
    const detail = Math.max(4, Math.round(B && typeof B.clampTo === 'function' ? B.clampTo(detailRaw, B.DETAIL_MIN, B.DETAIL_MAX) : detailRaw));
    const r = lim(finite(pr.radius, 20));
    const sizes = obj.primitive === 'sphere'
      ? { sx: r, sy: r, sz: r }
      : { sx: lim(finite(pr.sx, 20)), sy: lim(finite(pr.sy, 20)), sz: lim(finite(pr.sz, 20)) };
    return { mode, sizes, detail };
  };
  // Surface-locked fills (docs/surface-lock-contract.md §8-§9): the BakeSpec for one object's style group.
  // Pose-free by construction: nothing here reads the camera yaw/pitch, the light or the draft tier, so the
  // bake key (and the cache hit) survives every drag frame. Shared with Level S (`composeSurfaceLockScene`) through `ctx.specFor`.
  // Faceted solids (box, plane, polyhedron) lock through SurfaceLockFaceted: one planar generator per face. The spec's `sizes`
  // are the parameters that shape the mesh (so an unrelated param never re-bakes); `faceIndex` selects one mesh face (the Level F
  // per-face dispatch), absent bakes the whole object (Level S).
  const FACETED_LOCK_KEYS = {
    box: ['sx', 'sy', 'sz'],
    plane: ['sx', 'sz'],
    solid: ['solidType', 'radius', 'sideCount', 'depth', 'frequency', 'taper', 'starRatio', 'expand', 'twist', 'explode', 'extrude', 'shard'],
  };
  const facetedLockSizes = (obj, faceIndex) => {
    const keys = FACETED_LOCK_KEYS[obj.primitive];
    if (!keys) return null;
    const pr = obj.params || {};
    const sizes = {};
    keys.forEach((k) => { if (pr[k] !== undefined) sizes[k] = pr[k]; });
    if (Number.isInteger(faceIndex)) sizes.face = faceIndex;
    return sizes;
  };
  // A23: the scene's Shading slider (p.tone.darkness) for a v2 scene, undefined at the default (or under the legacy model), so a
  // default scene's specs, bake keys and pose options are exactly the A22 ones. One source: SurfaceLock.toneDarknessOf.
  const shadeDarkOf = (p) => {
    const SL = Vectura.Scene3D && Vectura.Scene3D.SurfaceLock;
    return SL && typeof SL.toneDarknessOf === 'function' ? SL.toneDarknessOf(p) : undefined;
  };
  // B4b — objects as the uncarved boolean fallback draws them (group transform composed in); p.objects itself when no group
  // carries a transform. Surface-lock poses / tone keys read an object's transform by id from this list.
  const lockObjectsOf = (p) => {
    const B = Vectura.Scene3D && Vectura.Scene3D.Boolean;
    return (B && typeof B.composedObjects === 'function') ? B.composedObjects(p) : (p.objects || []);
  };
  const buildSurfaceLockSpec = (p, bounds, record, obj, g, sp, faceIndex) => {
    const cp = obj ? curvedChartParams(obj) : null;
    const facetedSizes = (!cp && obj) ? facetedLockSizes(obj, faceIndex) : null;
    if (!cp && !facetedSizes) return null;
    const t = (obj && obj.transform) || {};
    const s0 = finite(t.scale, 1);
    const style = { ...sp, densityScale: monoDensityScale(monoDensityOf(sp), isToneV2(p)) };
    delete style.markSpace;
    // Same zoom reference the camera applies (Scene.buildProjOpts): snapped to a power of two so a wheel zoom
    // inside one octave keeps the bake.
    const po = Vectura.Scene3D.Scene.buildProjOpts(p.camera, { width: bounds.width, height: bounds.height });
    const persp = Number.isFinite(po.focal) && po.focal > 0;
    const dist = persp ? finite(po.cameraDist, 0) : 0;
    const eff = po.scale * (persp ? po.focal / (po.focal + dist) : 1);
    return {
      objectId: record.id, primitive: obj.primitive,
      mode: cp ? cp.mode : 'faceted', sizes: cp ? cp.sizes : facetedSizes, detail: cp ? cp.detail : undefined,
      scale: { sx: finite(t.sx, s0), sy: finite(t.sy, s0), sz: finite(t.sz, s0) },
      mapper: g.style.mapper, toneLaw: Vectura.Scene3D.Params.resolveToneLaw(sp), style,
      penWidth: finite(bounds.penWidth, 0.3), convex: record.convex,
      scaleRef: eff > 0 ? 2 ** Math.round(Math.log2(eff)) : 1,
      seed: G3.snapshotSeedState(),
      ...(p.tone && p.tone.model === 'v2' ? { toneModel: 'v2' } : {}),
      ...(bounds && bounds.dragPreview === true ? { dragPreview: true } : {}),
      ...(shadeDarkOf(p) !== undefined ? { toneDarkness: shadeDarkOf(p) } : {}),
    };
  };

  // Per-edge-class EdgeStyle resolution (C-06), shared by the pose compositor and Level S.
  const makeEdgeStyleHelpers = (p, bounds) => {
    const EDGE_REF_WIDTH = finite(bounds && bounds.penWidth, 0.3);
    // Polish P-B + X-ray fold — per-object override resolves PER FIELD, not
    // whole-class: each field is objectOverride[field] ?? sceneEdgeStyle[field]
    // ?? null (pen / weightMm / dash, plus hiddenTreatment for the hidden class),
    // resolved INDEPENDENTLY. So an object that overrides only ONE field inherits
    // the scene class's other fields — and, critically, the X-ray fold's migrated
    // hidden seed (which sets ONLY hiddenTreatment='dash', leaving pen/weightMm/
    // dash null) still inherits the scene hidden class's pen/weight/dash OVERLAY,
    // reproducing pre-fold x-ray byte-for-byte. An object that overrides nothing
    // falls straight through to the scene class (or null). p.edgeStylesByObject
    // (assembled by collectSceneParams) keeps ONLY the classes an object touched.
    const edgeStyleFor = (cls, objectId) => {
      const byObj = p.edgeStylesByObject;
      const ov = (objectId && byObj && byObj[objectId]) ? byObj[objectId][cls] : null;
      const t = p.edgeStyles;
      const base = (t && t[cls]) || null;
      if (!ov) return base;
      if (!base) return ov;
      const pick = (k) => (ov[k] != null ? ov[k] : (base[k] != null ? base[k] : null));
      const merged = { pen: pick('pen'), weightMm: pick('weightMm'), dash: pick('dash') };
      if (cls === 'hidden') merged.hiddenTreatment = ov.hiddenTreatment || base.hiddenTreatment || 'drop';
      return merged;
    };
    // Build a meta overlay (penId / weightScale / strokeDash) from an EdgeStyle,
    // or null when the style is a pure no-op. penId overrides the object pen;
    // weightScale/strokeDash are honored by the renderer + SVG export.
    const edgeStyleMeta = (es) => {
      if (!es) return null;
      const m = {};
      if (es.pen) m.penId = es.pen;
      if (es.weightMm != null) {
        const ws = clamp(es.weightMm / (EDGE_REF_WIDTH || 0.3), 0.1, 6);
        if (ws !== 1) m.weightScale = ws;
      }
      if (Array.isArray(es.dash) && es.dash.length) m.strokeDash = es.dash.slice();
      return Object.keys(m).length ? m : null;
    };
    return { edgeStyleFor, edgeStyleMeta };
  };

  // ── Level S: the whole scene from cached surface-lock data (docs/surface-lock-contract.md §6.2, §13) ────────────────
  // `SurfaceLock.frameable(p, bounds)` says every object is a surface-locked fill (or draws none), the lights are
  // directional or ambient, and the cast shadow (if any) is one SurfaceLockShadow can frame. This builds the same
  // paths `generateScene` would, but from MarkSets, the cached mesh outline and the baked ground hatch: no
  // `assembleScene`, no edge classification, no HLR, no shadow rebuild. It never reads the draft tier, so a drag frame
  // is the export. Returns the path list, or null when anything is missing (the caller then composes in pose mode).
  // pathWithMeta without the JSON round trip: every path owns its meta (the curve finish writes anchors into it), the
  // picking polygon is shared by reference (nothing writes into it).
  const levelSPath = (points, meta) => {
    const path = [];
    for (let i = 0; i < points.length; i++) {
      const pt = points[i];
      if (pt && Number.isFinite(pt.x) && Number.isFinite(pt.y)) path.push({ x: pt.x, y: pt.y });
    }
    if (meta) {
      const m = { ...meta };
      const t = meta.sceneTarget;
      if (t) {
        m.sceneTarget = { ...t };
        if (t.normal) m.sceneTarget.normal = { ...t.normal };
      }
      if (Array.isArray(meta.strokeDash)) m.strokeDash = meta.strokeDash.slice();
      path.meta = m;
    }
    return path;
  };
  // The seed and BakeSpec resolvers Level S bakes with. ONE definition: the compose (`composeSurfaceLockScene`) and the bake
  // planner (`levelSBakeSpecs`) must build identical specs, or a planned bake would never be the one the frame looks up.
  const levelSSpecHelpers = (p, sb, groupSeeds, groupSeeded, resolveStyle, objById) => {
    const seedFor = (id) => {
      const src = id === 'ground' ? null : objById.get(id);
      G3.setSeedState(src && src.seedMode === 'seeded' ? [groupSeeded ? p.seed : -1, 7919, src.seed] : groupSeeds);
      return G3.snapshotSeedState();
    };
    const specFor = (o, stub, mesh) => {
      const st = resolveStyle(o.id, null);
      const sp = (st && st.params) || {};
      const spec = buildSurfaceLockSpec(p, sb, { id: o.id, convex: mesh ? mesh.convex : undefined }, o, { style: st }, sp);
      if (!spec) return {};
      spec.seed = seedFor(o.id);
      spec.noHighlight = sp.highlightTreatment === 'none' || sp.highlightTreatment === 'keep';
      return spec;
    };
    return { seedFor, specFor };
  };
  // The BakeSpecs a Level S compose of (params, bounds) would look up in the SurfaceLock cache, in object order. Pose-free (no
  // camera yaw/pitch, no light), so a drag frame's answer is the same as the settled one. [] when the scene is not Level S.
  const levelSBakeSpecs = (params, bounds) => {
    const V3 = Vectura.Scene3D;
    const SL = V3 && V3.SurfaceLock;
    if (!SL || typeof SL.sceneBakeSpecs !== 'function') return [];
    const snap = G3.snapshotSeedState();
    try {
      const p = V3.Params.normalizeParams(params);
      if (typeof SL.frameable !== 'function' || SL.frameable(p, bounds) !== true) return [];
      const groupSeeded = p.seedMode === 'seeded';
      const groupSeeds = groupSeeded ? [p.seed] : null;
      G3.setSeedState(groupSeeds);
      const sb = Object.assign({}, bounds, { penWidth: finite(bounds && bounds.penWidth, 0.3) });
      const resolveStyle = makeStyleResolver(p.styleTable);
      const objById = new Map(lockObjectsOf(p).map((o) => [o.id, o]));
      const { seedFor, specFor } = levelSSpecHelpers(p, sb, groupSeeds, groupSeeded, resolveStyle, objById);
      return SL.sceneBakeSpecs(p, sb, { seedFor, specFor });
    } catch (err) {
      return [];
    } finally {
      G3.restoreSeedState(snap);
    }
  };
  const composeSurfaceLockScene = (p, bounds, groupSeeds, groupSeeded) => {
    const V3 = Vectura.Scene3D;
    const SL = V3.SurfaceLock;
    const Lighting = V3.Lighting; const Regions = V3.Regions; const SceneM = V3.Scene;
    const sb = Object.assign({}, bounds, { penWidth: finite(bounds && bounds.penWidth, 0.3) });
    const out = [];
    const resolveStyle = makeStyleResolver(p.styleTable);
    const { edgeStyleFor, edgeStyleMeta } = makeEdgeStyleHelpers(p, sb);
    const objById = new Map(lockObjectsOf(p).map((o) => [o.id, o]));
    const lights = p.lights || [];
    const light = lights[0] || {};
    const lightDir = Lighting && typeof Lighting.lightWorldDir === 'function' ? Lighting.lightWorldDir(light) : null;
    // The pose path's lockToneFn without the draft gate (no emissive lights and no receive shadow in a frameable scene).
    const lockToneOn = Boolean(p.tone && p.tone.enabled && Regions && lightDir);
    const shapes = new Map();
    const shapeFor = (id) => {
      if (!shapes.has(id)) {
        const sp = (resolveStyle(id, null) || {}).params;
        shapes.set(id, lockToneOn ? Regions.toneShapeOf(sp, null) : null);
      }
      return shapes.get(id);
    };
    const toneFnFor = (id) => {
      if (!lockToneOn) return null;
      const shape = shapeFor(id);
      return (nw, wp) => {
        const I = Regions.combinedIntensity(nw, wp, lights, null);
        return shape ? Regions.shapeTone(I, wp, shape) : I;
      };
    };
    // Identifies everything the tone function reads besides the camera (same key as the Level F dispatch).
    const toneKeyFor = (id, o) => {
      if (!lockToneOn) return null;
      const shape = shapeFor(id);
      if (shape && shape.fade) return null;
      const lt = (o && o.transform) || {};
      return JSON.stringify([lt.yaw, lt.pitch, lt.roll, lt.x, lt.y, lt.z, lights, shape ? [shape.gamma, shape.contrast] : null]);
    };
    const { seedFor, specFor } = levelSSpecHelpers(p, sb, groupSeeds, groupSeeded, resolveStyle, objById);
    const emitInto = (runs, baseMeta, treat, opts) => {
      const floor = !(opts && opts.noFloor);
      for (let ri = 0; ri < runs.length; ri++) {
        const run = runs[ri];
        if (floor && runLength(run.pts) < MIN_RUN_MM) continue;
        // WD-D2: a locked run may carry its own nib (penTier / penId) and width (weightScale), as the pose emit does
        const rp = run.pen || null;
        const meta = (treat.active || rp) ? { ...baseMeta } : baseMeta;
        if (rp) {
          if (Number.isFinite(rp.weightScale) && rp.weightScale !== 1) meta.weightScale = Math.round(Math.min(6, Math.max(0.1, rp.weightScale)) * 1000) / 1000;
          if (Number.isInteger(rp.penTier)) meta.penTier = rp.penTier;
          if (typeof rp.penId === 'string' && rp.penId) meta.penId = rp.penId;
          if (rp.hfam > 0) meta.hatchFam = rp.hfam; // w2-scene3d: the pass stack splits primary / crossing hatch
        }
        const pts = applyStrokeTreatment(run.pts, treat, meta, false);
        const path = levelSPath(pts, meta);
        if (path.length < 2) continue;
        out.push(path);
        if (treat.overstroke) {
          const dbl = levelSPath(overstrokeCopy(pts), meta);
          if (dbl.length >= 2) out.push(dbl);
        }
      }
    };
    const meanZ = (pts) => { let z = 0; pts.forEach((q) => { z += finite(q.z, 0); }); return pts.length ? z / pts.length : 0; };
    const emitFill = (id, runs) => {
      const st = resolveStyle(id, null) || FALLBACK_STYLE;
      let nearZ = -Infinity;
      for (let ri = 0; ri < runs.length; ri++) {
        const rp = runs[ri].pts;
        for (let k = 0; k < rp.length; k++) if (rp[k].z > nearZ) nearZ = rp[k].z;
      }
      if (!Number.isFinite(nearZ)) nearZ = 0;
      emitInto(runs, {
        algorithm: 'scene3d',
        kind: 'sceneFill',
        sceneTarget: sceneTargetMeta(id, null, null, nearZ, false),
        // The marks are the surface's own: the Fill Curves fit leaves them alone (Engine._applySceneCurveFinish).
        surfaceLocked: true,
        ...(st.penId ? { penId: st.penId } : {}),
      }, strokeTreatment(st.params));
    };
    const GROUND_FACE = { faceId: 'face:ground', normalWorld: { x: 0, y: 1, z: 0 } };
    const emitEdgeRuns = (id, cls, runs, face, split) => {
      const st = resolveStyle(id, null) || FALLBACK_STYLE;
      const overlay = edgeStyleMeta(edgeStyleFor(cls, id));
      const treat = dashOnly(strokeTreatment(st.params));
      const one = (pts, closed) => {
        const meta = {
          algorithm: 'scene3d',
          kind: 'sceneEdge',
          ...(pts.length === 2 ? { straight: true } : {}),
          sceneTarget: sceneTargetMeta(id, face, cls, meanZ(pts), false),
          ...(st.penId ? { penId: st.penId } : {}),
          ...(overlay || {}),
        };
        emitInto([{ pts, visible: true, closed }], meta, treat, { noFloor: true });
      };
      runs.forEach((run) => {
        if (split) { for (let i = 0; i + 1 < run.pts.length; i++) one([run.pts[i], run.pts[i + 1]], false); } else one(run.pts, run.closed);
      });
    };
    const emitEdge = (id, cls, runs) => {
      // A crease is part of the wireframe look: pose mode suppresses it under 'none' and under surface fills.
      if (cls === 'crease') return;
      emitEdgeRuns(id, cls, runs, null, false);
    };
    const emitGround = (runs) => emitEdgeRuns('ground', 'boundary', runs, GROUND_FACE, true);
    const emitShadow = (runs, info) => {
      const bag = p.shadow || {};
      const sceneStyleParams = (p.styleTable && p.styleTable.scene && p.styleTable.scene.params) || {};
      const treat = strokeTreatment({ ...sceneStyleParams, lineType: bag.shadowLineType || 'solid' });
      const ids = (info && info.casterIds) || [];
      const penOverride = (typeof bag.shadowPenId === 'string' && bag.shadowPenId) ? bag.shadowPenId : null;
      const casterPen = ids.length ? ((resolveStyle(ids[0], null) || {}).penId || null) : null;
      // Picking polygon: the projected footprint (one caster) or the hull of all footprints.
      const gy = finite((p.ground || {}).y, 0);
      const proj = (ring) => ring.map((q) => SceneM.projectWorldPoint({ x: q.x, y: gy, z: q.z }, p.camera, sb))
        .filter((q) => q && Number.isFinite(q.x)).map((q) => ({ x: q.x, y: q.y }));
      const fps = ((info && info.footprints) || []).map(proj).filter((r) => r.length >= 3);
      let pick = fps.length === 1 ? fps[0] : null;
      if (!pick && fps.length > 1) {
        const Sh = V3.Shadows;
        const all = []; fps.forEach((r) => r.forEach((q) => all.push(q)));
        pick = Sh && typeof Sh.convexHull === 'function' ? Sh.convexHull(all) : all;
      }
      const gz = SceneM.projectWorldPoint({ x: 0, y: gy, z: 0 }, p.camera, sb);
      const meta = {
        algorithm: 'scene3d',
        kind: 'sceneFill',
        sceneTarget: {
          objectId: 'ground', faceId: 'face:ground', regionClass: 'castShadow',
          casterId: ids.length === 1 ? ids[0] : null,
          pickPolygon: pick || [],
          edgeClass: null, depth: gz ? -finite(gz.z, 0) : 0,
          normal: { x: 0, y: 1, z: 0 }, facingUp: true, occluded: false,
        },
        ...((penOverride || casterPen) ? { penId: penOverride || casterPen } : {}),
      };
      emitInto(runs, meta, treat);
    };

    const ok = SL.sceneFrame(p, sb, {
      toneFnFor, toneKeyFor, seedFor, specFor, emitFill, emitEdge, emitShadow, emitGround,
      lightDirWorld: lightDir || undefined,
    });
    G3.setSeedState(groupSeeds);
    return ok === false ? null : out;
  };

  // Scene Seed (U4a). Wraps the compositor so the shared seed state
  // (Geometry3D.SEED) is ALWAYS restored — a seeded compose can never leak its
  // salt into the next (legacy) one, including on a throw.
  const generateWithSeedScope = (params, rng, noise, bounds) => {
    const snap = G3.snapshotSeedState();
    try {
      return window.Vectura.AlgorithmRegistry.scene3d.generateScene(params, rng, noise, bounds);
    } finally {
      G3.restoreSeedState(snap);
    }
  };

  window.Vectura.AlgorithmRegistry.scene3d = {
    generate: (params = {}, rng, noise, bounds = {}) => generateWithSeedScope(params, rng, noise, bounds),
    // Level S gate (contract §13) as a pose-invariant question: would `generate` compose this scene from cached surface-lock
    // data? Reads no camera and no transform, so one answer holds for a whole drag. The engine uses it to run a drag frame
    // through the full tier with no pose warp and no spin ring (the frame is the export).
    levelSBakeSpecs: (params = {}, bounds = {}) => levelSBakeSpecs(params, bounds),
    levelS: (params = {}, bounds = {}) => {
      const SL = Vectura.Scene3D && Vectura.Scene3D.SurfaceLock;
      if (!SL || typeof SL.frameable !== 'function') return false;
      try { return SL.frameable(Vectura.Scene3D.Params.normalizeParams(params), bounds) === true; } catch (err) { return false; }
    },
    generateScene: (params = {}, rng, noise, bounds = {}) => {
      const Params = Vectura.Scene3D.Params;
      const Scene = Vectura.Scene3D.Scene;
      const Edges = Vectura.Scene3D.Edges;
      const HLR = Vectura.Scene3D.HLR;

      // Boolean fill warnings are rate-limited per compose (feature-detected: it
      // lands with the boolean-hardening branch).
      const FB = Vectura.FillBoolean;
      if (FB && typeof FB.resetOpWarnings === 'function') FB.resetOpWarnings();
      const p = Params.normalizeParams(params);
      // Scene Seed — group-level salt (shadows, ground, anything outside the
      // per-object loop). A layer WITHOUT seedMode:'seeded' is legacy: all-zero
      // state, bit-identical to the pre-seed hashes.
      const groupSeeded = p.seedMode === 'seeded';
      const groupSeeds = groupSeeded ? [p.seed] : null;
      G3.setSeedState(groupSeeds);
      // Level S (surface-lock contract §13): a scene whose every fill is a surface-locked MarkSet composes from cached data.
      const SurfaceLockS = Vectura.Scene3D.SurfaceLock;
      if (SurfaceLockS && typeof SurfaceLockS.frameable === 'function' && SurfaceLockS.frameable(p, bounds)) {
        const levelS = composeSurfaceLockScene(p, bounds, groupSeeds, groupSeeded);
        if (levelS) return levelS;
        SurfaceLockS.stats.sceneFallbacks += 1;
        G3.setSeedState(groupSeeds);
      }
      const scene = Scene.assembleScene(p, bounds);
      // Per-fragment CSG styling: a combined carve borrows the primary solid's
      // id, so each fragment's source-attributed style (Scene3D.Boolean) is
      // merged into a NON-PERSISTENT byFace clone keyed `${primaryId}/${faceId}`.
      // resolveStyle then routes every fragment (faces, edges, x-ray, highlight)
      // to its originating object's style through the ordinary cascade. When no
      // record carries overrides the clone is skipped and p.styleTable is used
      // verbatim (byte-identical single-style path).
      const styleTable = mergeCsgFaceStyles(p.styleTable, scene.objects);
      const resolveStyle = makeStyleResolver(styleTable);
      const out = [];

      // ── Per-edge-class EdgeStyle (C-06). p.edgeStyles maps each class
      // (silhouette/crease/boundary/interior/hidden) → { pen, weightMm, dash[,
      // hiddenTreatment] }. Absent / all-default ⇒ every overlay below is null ⇒
      // byte-identical output. weightMm is expressed against the layer's base pen
      // width (bounds.penWidth, 0.3mm fallback) and rides the SAME tested
      // meta.weightScale path the silhouette-emphasis passes use.
      const { edgeStyleFor, edgeStyleMeta } = makeEdgeStyleHelpers(p, bounds);

      // ── Occluder set (S6): solid front faces occlude everyone; x-ray front
      // faces occlude only their own object; ground/backdrop never occlude.
      const occluderFaces = [];
      scene.objects.forEach((record) => {
        record.faces.forEach((face) => {
          if (!face.front) return;
          occluderFaces.push({
            id: face.key,
            objectId: record.id,
            polygon: face.polygon,
            onlyOwnObject: record.visibility === 'xray',
          });
        });
      });
      // U4: a RAISED floor (finite non-zero ground.y) hides scene geometry below it. Only when the camera sees its top
      // side; ground ink/shadows carry objectId 'ground' and are coplanar (inside the depth bias), so they are not clipped.
      // ground.y absent/0: no occluder, byte-identical to before.
      if (scene.ground && Number.isFinite((p.ground || {}).y) && p.ground.y !== 0) {
        scene.ground.faces.forEach((face) => {
          if (!face.front || !(face.normalWorld && face.normalWorld.y > 0)) return;
          occluderFaces.push({ id: face.key, objectId: 'ground', polygon: face.polygon, onlyOwnObject: false });
        });
      }
      // P5 (draft-only coarser HLR sampling): `bounds.fastPreview` is a
      // `generate()` argument, set once by its caller and never reassigned
      // before this point (verified — the only other `bounds` identifier in
      // this file is an unrelated `const` inside a nested per-face closure
      // far below), so it is safe to read here, ahead of the `draft` const
      // used later for tone/specular gating. Threading it into
      // HLR.createClipper is what actually activates hlr.js's SAMPLE_STEP
      // multiplier during a live drag — see scene3d-hlr-draft-flag-wiring
      // .test.js for the RGR proof that this reaches the clipper.
      const draftHLR = Boolean(bounds && bounds.fastPreview);
      const clipper = HLR.createClipper(occluderFaces, { bias: HLR_BIAS, draft: draftHLR });

      // ── Phase 2 lighting: light-made tone + cast shadows (streams 2A). ──────
      const Lighting = Vectura.Scene3D.Lighting;
      const Regions = Vectura.Scene3D.Regions;
      const Shadows = Vectura.Scene3D.Shadows;
      const Mappers = Vectura.Scene3D.Mappers;
      const SurfaceFill = Vectura.Scene3D.SurfaceFill;
      const linkSegments = G3.linkSegments;

      // Correlate a scene record back to its source object (records don't carry
      // params/transform) so SurfaceFill can re-evaluate the object's chart.
      const objById = new Map(lockObjectsOf(p).map((o) => [o.id, o]));
      const surfaceLockSpec = (record, obj, g, sp) => buildSurfaceLockSpec(p, bounds, record, obj, g, sp);
      const light = (p.lights && p.lights[0]) || {};
      const lightDir = Lighting && typeof Lighting.lightWorldDir === 'function'
        ? Lighting.lightWorldDir(light) : null;
      // toneOn drives the intensity → band → coverage → spacing modulation of the
      // existing hatch. When false, hatching is EXACTLY Phase 1 (density-based,
      // light-invariant) — CONTRACT L3 regression safety.
      // Draft previews (live drag) SKIP tone banding and the specular hotspot —
      // the same responsiveness contract that makes shadows skip booleans (L4).
      // The drag shows flat Phase-1 hatch; full tone returns on release.
      // (draftHLR, hoisted above the clipper build, is the single source of
      // truth for "this is a live-drag preview frame" — reused here rather
      // than recomputed so the two draft-gated behaviors can't drift apart.)
      const draft = draftHLR;
      // F5 — the LAW-PRESERVING draft tier (engine `_sceneDraftTier` 'law').
      // Unlike `draft` it keeps the full compose (tone, the law's ruling
      // placement, chart wrap, HLR, shadows) so a drag shows the chosen Fill
      // Style. Only the two costs that do not change the picture at drag
      // speed are cut: ribbon laws emit their rulings as weighted centrelines
      // instead of pen-filled ribbons (SurfaceFill `ribbonDraft`), and the
      // mono (single-pen lattice) laws run at a coarser pitch.
      const lawDraft = !draft && Boolean(bounds && bounds.lawDraft);
      const toneOn = Boolean(!draft && p.tone && p.tone.enabled && Regions && lightDir);
      // Multi-light shading: intensity at a world normal + world POINT is
      // ambient + every directional Lambert term + every positional (point/spot)
      // term (distance falloff, spot cone), clamped to [0,1] (Regions.combined-
      // Intensity). A lone sun reduces to the Phase-2 single-light look. The
      // world point is only consulted by point/spot lights; a call site with no
      // meaningful point passes the region centroid.
      // `activeLights` is REASSIGNED per record (below) so an EMISSIVE object's
      // co-located point light shades every OTHER object but never itself. With
      // no emissive object it stays === p.lights, so intensityFn — and thus every
      // toned scene — is byte-identical to pre-emissive. intensityFn reads the
      // live binding, so the per-record reassignment is picked up by every helper
      // (spacingBand, the curved pass, SurfaceFill) without re-plumbing them.
      let activeLights = p.lights;
      // Unit D (stroke-fill handoff item D) — shadows falling on OTHER
      // objects' own surfaces. `shadowReceiveOnObjects` (default OFF, see
      // params.js DEFAULT_SHADOW) gates a per-frame occluder set built once
      // from every object's own world-space faces (scene.js faceRecord).
      // `currentReceiverObjectId` is REASSIGNED per record exactly like
      // `activeLights` above (see the `records.forEach` below) so the SAME
      // `shadowFn` closure excludes whichever object is CURRENTLY being
      // shaded from its own occluder set (self-shadow exclusion) without
      // rebuilding the function per object. Off by default ⇒ `shadowFn` stays
      // null ⇒ `combinedIntensity`'s 4th arg is never passed ⇒ byte-identical
      // to pre-Unit-D for every scene that doesn't opt in.
      const ShadowReceive = Vectura.Scene3D.ShadowReceive;
      let currentReceiverObjectId = null;
      // Per-object toggles: effective receive = obj.shadow.receive ?? the scene
      // default; effective cast filters the occluder set (cast Off never
      // occludes). Group ids resolve through the group def (see resolveToggles).
      const shadowToggles = (ShadowReceive && typeof ShadowReceive.resolveToggles === 'function')
        ? ShadowReceive.resolveToggles(p) : null;
      const sceneReceiveDefault = Boolean(p.shadow && p.shadow.shadowReceiveOnObjects);
      const receiveFor = (objectId) => {
        const o = shadowToggles ? shadowToggles.receiveOf(objectId) : null;
        if (objectId === 'ground') return false; // the ground has its own cast-shadow hatch
        return o === null || o === undefined ? sceneReceiveDefault : o;
      };
      const castFor = (objectId) => (shadowToggles ? shadowToggles.castOf(objectId) : true);
      // Aliases the surface-lock / receive-map wiring reads (one receive model: per-object / per-group toggles over the scene default).
      const objectReceives = receiveFor;
      const castOffIds = new Set((scene.objects || []).filter((rec) => rec && !castFor(rec.id)).map((rec) => rec.id));
      // Active when the scene default is on OR any object forces it on.
      const shadowReceiveOn = Boolean(ShadowReceive && lightDir
        && (sceneReceiveDefault || (shadowToggles && (scene.objects || []).some((rec) => rec && shadowToggles.receiveOf(rec.id) === true))));
      const shadowOccluders = shadowReceiveOn
        ? ShadowReceive.buildOccluderSet(scene.objects, { filter: (rec) => castFor(rec.id) })
        : null;
      const shadowFn = shadowOccluders
        ? (wp, lt) => {
          if (!receiveFor(currentReceiverObjectId)) return false;       // this receiver opted out
          if (lt && lt.castShadows === false) return false;             // this light casts no shadows
          return ShadowReceive.pointInShadow(wp, lt, shadowOccluders, { excludeObjectId: currentReceiverObjectId });
        }
        : null;
      // U6 — the ONE tone-shaping point (gamma, contrast, depth fade). It is
      // reassigned per record from that object's own style; null is the
      // identity, so an untouched style is byte-identical (Regions.toneShapeOf).
      let activeToneShape = null;
      // G2 — the surface-lock twin of activeToneShape: same shape, gated on lockToneOn (tone enabled), never on the
      // draft tier, so a drag frame shapes the tone exactly as the settled frame and the export do.
      let lockToneShape = null;
      let sceneDepth = null;
      const depthContext = () => {
        if (sceneDepth) return sceneDepth;
        let zMax = -Infinity; let zMin = Infinity;
        scene.objects.forEach((rec) => {
          (rec.camPts || []).forEach((pt) => {
            if (pt && Number.isFinite(pt.z)) { zMax = Math.max(zMax, pt.z); zMin = Math.min(zMin, pt.z); }
          });
        });
        sceneDepth = {
          zNear: Number.isFinite(zMax) ? zMax : 0,
          zFar: Number.isFinite(zMin) ? zMin : 0,
          zOf: (wp) => {
            const P = wp && scene.projectWorld ? scene.projectWorld(wp) : null;
            return P ? P.z : NaN;
          },
        };
        return sceneDepth;
      };
      const shapeIntensity = (I, wp) => (activeToneShape ? Regions.shapeTone(I, wp, activeToneShape) : I);
      // Light model v2 (H2): the pose path's diffuse luminance is Regions.shade's L (ambient + bounce, no lit floor), the same
      // function Level S / F lock fills use (SurfaceLock.toneFnV2). The specular channel S travels beside it (`v2Light`).
      const poseV2 = Boolean(p.tone && p.tone.model === 'v2' && Regions && typeof Regions.shade === 'function');
      const poseTone = p.tone || {};
      const intensityFn = toneOn
        ? (poseV2
          ? (nw, wp) => shapeIntensity(Regions.shade(nw, wp, activeLights, {
            model: 'v2', eye: null, ambient: poseTone.ambient, bounce: poseTone.bounce, shadowFn,
          }).L, wp)
          : (nw, wp) => shapeIntensity(Regions.combinedIntensity(nw, wp, activeLights, shadowFn), wp))
        : null;
      // Surface-locked fills read the tone but never the draft tier: the same formula as intensityFn without the
      // `!draft` gate, so a drag frame and the settled frame (and the export) compose the same fill.
      const lockToneOn = Boolean(p.tone && p.tone.enabled && Regions && lightDir);
      const lockToneFn = lockToneOn
        ? (nw, wp) => {
          const I = Regions.combinedIntensity(nw, wp, activeLights, shadowFn);
          return lockToneShape ? Regions.shapeTone(I, wp, lockToneShape) : I;
        }
        : null;
      // Light model v2 (H2): the Level F lock dispatch uses the SAME diffuse tone function and light context as Level S
      // (SurfaceLock.toneFnV2 / lightCtxOf), so drag, export and Level S agree. Legacy scenes get exactly the old arguments.
      // Emissive point lights ride along through the per-record `activeLights` (a pseudo scene with those lights).
      const lockV2 = Boolean(p.tone && p.tone.model === 'v2' && lockToneOn && Vectura.Scene3D.SurfaceLock
        && typeof Vectura.Scene3D.SurfaceLock.toneFnV2 === 'function');
      const lockToneArgs = (spec, lockObj, hlOff) => {
        const SL = Vectura.Scene3D.SurfaceLock;
        const lt = (lockObj && lockObj.transform) || {};
        const tctx = { tone: p.tone, penWidth, noHighlight: hlOff };
        let toneFn = lockToneFn;
        let toneKey = (lockToneFn && !shadowFn && !(lockToneShape && lockToneShape.fade))
          ? JSON.stringify([lt.yaw, lt.pitch, lt.roll, lt.x, lt.y, lt.z, activeLights,
            lockToneShape ? [lockToneShape.gamma, lockToneShape.contrast] : null])
          : null;
        let toneModel;
        if (lockV2 && spec && spec.toneModel === 'v2') {
          const pv = activeLights === p.lights ? p : { ...p, lights: activeLights };
          tctx.light = SL.lightCtxOf(pv, null);
          toneFn = SL.toneFnV2(pv, spec, null);
          if (toneKey !== null) toneKey += '|v2|' + finite(p.tone.ambient, '') + '|' + finite(p.tone.bounce, '');
          toneModel = 'v2';
        }
        return { toneFn, toneKey, tone: SL.toneTable(spec, tctx), toneModel };
      };

      // ── Unit D judge follow-up v2 — FLAT-face footprint clip ────────────────
      // (faceHatchLines, below, is the consumer.) "Parametrize the plane rather
      // than duplicate" the ground-shadow model: `Shadows.projectAlongDirToPlane`
      // is the ground's own y=0 ray/plane intersection, generalized to this
      // face's own plane; `Shadows.convexHull` is the same 2D hull the ground
      // caster silhouette already reduces to for its footprint.
      const worldToUV = (scafArg, pt) => {
        const dx = pt.x - scafArg.origin.x; const dy = pt.y - scafArg.origin.y; const dz = pt.z - scafArg.origin.z;
        return {
          x: dx * scafArg.U.x + dy * scafArg.U.y + dz * scafArg.U.z,
          y: dx * scafArg.V.x + dy * scafArg.V.y + dz * scafArg.V.z,
        };
      };
      const ringArea2 = (ring) => {
        let a2 = 0;
        for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) a2 += ring[j].x * ring[i].y - ring[i].x * ring[j].y;
        return a2;
      };
      const asCCW = (ring) => (ringArea2(ring) < 0 ? ring.slice().reverse() : ring);
      // Sutherland-Hodgman: clip `subject` (any simple polygon) against the
      // CONVEX polygon `clipCCW` (wound CCW) — every faceted primitive's face
      // (box/plane/pyramid) is convex by construction, so this always applies.
      // Returns the clipped polygon (possibly empty).
      const clipToConvexCCW = (subject, clipCCW) => {
        let output = subject;
        for (let i = 0; i < clipCCW.length && output.length; i++) {
          const a = clipCCW[i]; const b = clipCCW[(i + 1) % clipCCW.length];
          const ex = b.x - a.x; const ey = b.y - a.y;
          const inside = (pt) => (ex * (pt.y - a.y) - ey * (pt.x - a.x)) >= 0;
          const edgeT = (p0, p1) => {
            const dxp = p1.x - p0.x; const dyp = p1.y - p0.y;
            const denom = ex * dyp - ey * dxp;
            // parameter where p0 + t*(p1-p0) meets the clip edge's line (was negated: crossing points landed outside the face)
            const t = denom ? ((p0.x - a.x) * ey - (p0.y - a.y) * ex) / denom : 0;
            return { x: p0.x + t * dxp, y: p0.y + t * dyp };
          };
          const input = output;
          output = [];
          for (let j = 0; j < input.length; j++) {
            const cur = input[j]; const prev = input[(j + input.length - 1) % input.length];
            const curIn = inside(cur); const prevIn = inside(prev);
            if (curIn) {
              if (!prevIn) output.push(edgeT(prev, cur));
              output.push(cur);
            } else if (prevIn) {
              output.push(edgeT(prev, cur));
            }
          }
        }
        return output;
      };
      // One footprint set per face scaffold (faceHatchLines calls this once
      // per face it hatches) — every OTHER object's world vertices projected
      // onto THIS face's own plane along the light travel direction, silhouetted
      // (W-30d — holes preserved; falls back to a hull), then clipped to the
      // face's own visible outline. Returns an array of GROUPS, one group per
      // other object, each group an array of 1+ clipped rings (1 for every
      // convex caster; 2+ for a caster whose silhouette has a hole, e.g. a
      // torus). null when the flag is off, the light is absent/draft, or
      // nothing lands on this face.
      // Footprint re-ruling constants: divide the shadow's extent by 7 so a small shadow
      // still gets about 6 rulings; never divide by ~0; never tighter than 1/20 of the lit pitch.
      const SHADOW_MIN_RULINGS = 7;
      const SPACING_EPS = 1e-6;
      const SHADOW_RATIO_MIN = 0.05;
      const perpExtentOfRing = (ring, deg) => {
        const a = finite(deg, 0) * Math.PI / 180;
        const nx = -Math.sin(a); const ny = Math.cos(a);
        let lo = Infinity; let hi = -Infinity;
        for (let i = 0; i < ring.length; i++) {
          const t = ring[i].x * nx + ring[i].y * ny;
          if (t < lo) lo = t;
          if (t > hi) hi = t;
        }
        return hi > lo ? hi - lo : 0;
      };
      const faceFootprintCache = new Map();
      // W-30c (F3) — the light BEHIND each face footprint. Keyed by `scaf.uv`
      // exactly like `faceFootprintCache`, so the R3 tone-sample fix below can
      // recover which light actually built a given footprint (needed for its
      // own `shadowFn(worldPoint, fpLight)` calls).
      const buildFaceFootprint = (scaf, normalWorldArg, selfId) => {
        if (!(shadowReceiveOn && receiveFor(selfId) && toneOn && scaf && lightDir && Shadows
          && typeof Shadows.projectAlongDirToPlane === 'function'
          && typeof Shadows.convexHull === 'function')) return null;
        if (!objectReceives(selfId)) return null; // this receiver has Receive shadows Off
        if (faceFootprintCache.has(scaf.uv)) return faceFootprintCache.get(scaf.uv);
        const faceCCW = asCCW(scaf.uv);
        const anchor = scaf.origin;
        const polys = [];
        // W-30c — R4: the footprint is a GEOMETRIC construction and needs a
        // light that has a position/direction. `light` (== lights[0]) may be
        // an ambient — the UI appends new lights AFTER the default sun, so any
        // light a user *adds* is never lights[0] — which fell back to
        // `lightWorldDir`'s 135/45 default and put the shadow nowhere (see
        // W-30c-plan.md §1d: `[ambient, point]` measured ratio 1.00 = "the
        // shadow is gone"). Deliberately scoped to buildFaceFootprint only —
        // `light`/`lightDir` themselves are left untouched because they also
        // feed `toneOn`, the specular term and `shadowReceiveOn`.
        // One footprint set PER shadow-casting light (not just the first): a flat
        // face lit by two suns shows both shadows. Each group is tagged with its
        // light so the inside pass can grade it against the right sample.
        const castLights = (p.lights || []).filter((l) => l && l.type !== 'ambient' && l.castShadows !== false && !(l.enabled === false));
        const fpLightList = castLights.length ? castLights : ((light && light.type !== 'ambient' && light.castShadows !== false) ? [light] : []);
        if (!fpLightList.length) { faceFootprintCache.set(scaf.uv, null); return null; } // no light casts shadows
        fpLightList.forEach((fpLight) => {
        const fpDir = (Lighting && fpLight !== light && typeof Lighting.lightWorldDir === 'function')
          ? Lighting.lightWorldDir(fpLight) : lightDir;
        // W-30b — light-type-aware projector. `Shadows.projectLightToPlane`
        // (W-30) dispatches on `light.type`/`light.position`: a point/spot/
        // area light with a real world position gets the true PERSPECTIVE
        // footprint from that position; a directional (or any other) light
        // falls straight through to the SAME parallel `projectAlongDirToPlane`
        // call this used unconditionally before — byte-identical for every
        // directional-light scene. Falls back to the old parallel call
        // directly if `projectLightToPlane` isn't present for any reason
        // (defensive; it always is on this tree).
        const projectFootprintPoint = typeof Shadows.projectLightToPlane === 'function'
          ? (P) => Shadows.projectLightToPlane(P, fpLight, anchor, normalWorldArg, fpDir)
          : (P) => Shadows.projectAlongDirToPlane(P, fpDir, anchor, normalWorldArg);
        // W-30d (F2a) — `Shadows.footprintRings` generalizes `casterSilhouetteLoops`'s
        // ground-only (y=0) bail to THIS face's own plane (`anchor`/`normalWorldArg`),
        // so a non-convex caster's TRUE silhouette (a torus's outer + inner rim, R2
        // from W-30c-plan.md) projects here instead of always collapsing to
        // `Shadows.convexHull`'s hole-filling wrap. Each entry of `polys` is now a
        // GROUP of one-or-more rings for a SINGLE other object — usually one ring
        // (every convex caster: the silhouette loop and the hull are the same ring,
        // so this is byte-identical for box/sphere/etc.), two for an annular caster.
        // Falls back to the old single-hull group when `footprintRings` is absent
        // (defensive; it always exists on this tree) so behavior never regresses.
        const projectVertexUV = (P) => {
          const wp = projectFootprintPoint(P);
          return wp ? worldToUV(scaf, wp) : null;
        };
        scene.objects.forEach((otherRec) => {
          if (!otherRec || otherRec.id === selfId) return;
          if (!castFor(otherRec.id)) return; // cast Off never occludes
          let rawRings;
          if (typeof Shadows.footprintRings === 'function') {
            rawRings = Shadows.footprintRings(otherRec, projectVertexUV, fpLight, anchor, normalWorldArg, fpDir);
          } else {
            const world = otherRec.world || [];
            const uvPts = [];
            for (let i = 0; i < world.length; i++) {
              const uv = projectVertexUV(world[i]);
              if (uv) uvPts.push(uv);
            }
            const hull = Shadows.convexHull(uvPts);
            rawRings = hull.length >= 3 ? [hull] : null;
          }
          if (!rawRings || !rawRings.length) return;
          const group = [];
          rawRings.forEach((ring) => {
            const clipped = clipToConvexCCW(ring, faceCCW);
            if (clipped.length >= 3 && Math.abs(ringArea2(clipped)) > 1e-6) group.push(clipped);
          });
          if (group.length) { group.light = fpLight; polys.push(group); }
        });
        });
        const result = polys.length ? polys : null;
        faceFootprintCache.set(scaf.uv, result);
        return result;
      };
      // I8 — per-sample specular term for light-driven highlight mode. Reads the
      // live `activeLights` binding (like intensityFn) so an emissive object's
      // co-located light is picked up. shininess derives from the tone Specular
      // size (bigger size → broader glint). Only consumed when a style opts into
      // highlightMode:'lightDriven'; a null fn is a strict no-op otherwise.
      const specShininess = (toneOn && Regions && typeof Regions.shininessForSize === 'function')
        ? Regions.shininessForSize(p.tone && p.tone.specular && p.tone.specular.size) : 24;
      const specularFn = (toneOn && Regions && typeof Regions.specularTerm === 'function')
        ? (nw, wp) => Regions.specularTerm(nw, wp,
          // A light blocked at this sample leaves no glint here.
          shadowFn ? activeLights.filter((l) => !l || l.type === 'ambient' || !shadowFn(wp, l)) : activeLights,
          scene.camera, specShininess) : null;
      const penWidth = finite(bounds.penWidth, 0.3);
      // The world-space eye vector (toward the camera): the camera rotation maps world to camera space, so camera +z is the
      // third row of that matrix, i.e. the z of each rotated basis vector.
      const worldEye = (() => {
        if (!poseV2 || !G3 || typeof G3.rotatePoint !== 'function' || !scene || !scene.camera) return null;
        const ex = G3.rotatePoint({ x: 1, y: 0, z: 0 }, scene.camera);
        const ey = G3.rotatePoint({ x: 0, y: 1, z: 0 }, scene.camera);
        const ez = G3.rotatePoint({ x: 0, y: 0, z: 1 }, scene.camera);
        return { x: ex.z, y: ey.z, z: ez.z };
      })();
      // What a pose fill needs to shade a sample under v2 (samples carry s.L / s.S; the mono laws read them). `lights` is the
      // live per-record binding, so an emissive object's co-located lights are picked up exactly like intensityFn.
      const v2LightCtx = () => (poseV2 ? {
        model: 'v2', lights: activeLights, eye: worldEye,
        shininess: specShininess,
        ks: poseTone.specular && poseTone.specular.enabled === false ? 0 : finite(Regions.SHADE_DEFAULTS && Regions.SHADE_DEFAULTS.ks, 1),
        ambient: poseTone.ambient, bounce: poseTone.bounce, shadowFn,
      } : null);

      // Mean world position of a face's verts (the point at which point/spot
      // lights are sampled for that face). null when the face has no world verts.
      const faceWorldCentroid = (face) => {
        const wv = face && face.worldVerts;
        if (!Array.isArray(wv) || !wv.length) return null;
        let x = 0; let y = 0; let z = 0; let c = 0;
        for (let i = 0; i < wv.length; i++) {
          const pw = wv[i];
          if (pw && Number.isFinite(pw.x) && Number.isFinite(pw.y) && Number.isFinite(pw.z)) {
            x += pw.x; y += pw.y; z += pw.z; c += 1;
          }
        }
        return c ? { x: x / c, y: y / c, z: z / c } : null;
      };

      // ── U7 tone bands → pens (every Fill Style) ────────────────────────────────
      // `toneBands` N (2..4) splits an object's output by the tone under each mark
      // and sends band k (0 = lightest) to pen tierPens[k]. Off (absent / 0 / 1) is
      // never read: the emission code below is byte-identical. The tone is the
      // face tone the scene already computes (`intensityFn`), normalised to the
      // object's own tone range so every band holds ink.
      const bandRanges = new Map();
      const outBandCount = (sp) => {
        const n = Math.round(Number(sp && sp.toneBands));
        return (n >= 2 && intensityFn) ? Math.min(4, n) : 0;
      };
      const toneBandRange = (record, faceIdxs) => {
        let lo = Infinity; let hi = -Infinity;
        const vals = new Map();
        faceIdxs.forEach((fi) => {
          const f = record.faces[fi];
          if (!f || !f.front) return;
          const I = clamp(finite(intensityFn(f.normalWorld, faceWorldCentroid(f)), 0), 0, 1);
          vals.set(fi, I);
          if (I < lo) lo = I;
          if (I > hi) hi = I;
        });
        return vals.size ? { vals, lo, hi } : null;
      };
      const toneBandIndex = (I, range, N) => {
        const span = range.hi - range.lo;
        if (!(span > 1e-6)) return 0;
        return Math.min(N - 1, Math.max(0, Math.floor(((range.hi - I) / span) * N)));
      };
      const toneBandPen = (sp, band) => {
        const pen = Array.isArray(sp.tierPens) ? sp.tierPens[band] : null;
        return typeof pen === 'string' && pen ? pen : null;
      };
      // Curved shapes: a screen-space face lookup. Returns band(x, y), or -1.
      const makeToneBandSampler = (record, faceIdxs, N) => {
        const range = toneBandRange(record, faceIdxs);
        if (!range) return null;
        const CELL = 6;
        const cells = new Map();
        range.vals.forEach((I, fi) => {
          const poly = record.faces[fi].polygon;
          if (!Array.isArray(poly) || poly.length < 3) return;
          let x0 = Infinity; let y0 = Infinity; let x1 = -Infinity; let y1 = -Infinity;
          poly.forEach((q) => { x0 = Math.min(x0, q.x); y0 = Math.min(y0, q.y); x1 = Math.max(x1, q.x); y1 = Math.max(y1, q.y); });
          const it = { poly, x0, y0, x1, y1, band: toneBandIndex(I, range, N), cx: (x0 + x1) / 2, cy: (y0 + y1) / 2 };
          for (let cx = Math.floor(x0 / CELL); cx <= Math.floor(x1 / CELL); cx += 1) {
            for (let cy = Math.floor(y0 / CELL); cy <= Math.floor(y1 / CELL); cy += 1) {
              const k = `${cx},${cy}`;
              if (!cells.has(k)) cells.set(k, []);
              cells.get(k).push(it);
            }
          }
        });
        const inside = (poly, x, y) => {
          let c = false;
          for (let i = 0, j = poly.length - 1; i < poly.length; j = i, i += 1) {
            const a = poly[i]; const b = poly[j];
            if ((a.y > y) !== (b.y > y) && x < ((b.x - a.x) * (y - a.y)) / (b.y - a.y) + a.x) c = !c;
          }
          return c;
        };
        return (x, y) => {
          const cx = Math.floor(x / CELL); const cy = Math.floor(y / CELL);
          const here = cells.get(`${cx},${cy}`) || [];
          for (let i = 0; i < here.length; i += 1) {
            const it = here[i];
            if (x >= it.x0 && x <= it.x1 && y >= it.y0 && y <= it.y1 && inside(it.poly, x, y)) return it.band;
          }
          let best = -1; let bd = Infinity;
          for (let dx = -1; dx <= 1; dx += 1) {
            for (let dy = -1; dy <= 1; dy += 1) {
              (cells.get(`${cx + dx},${cy + dy}`) || []).forEach((it) => {
                const d = (it.cx - x) * (it.cx - x) + (it.cy - y) * (it.cy - y);
                if (d < bd) { bd = d; best = it.band; }
              });
            }
          }
          return best;
        };
      };
      // Split each plain front line where its band changes. A piece under three
      // points folds into its neighbour so no stub is lost to the emission floor.
      const splitLinesByBand = (lines, sampler) => {
        const out = [];
        lines.forEach((line) => {
          if (line.back === true || line.highlight === true || Number.isInteger(line.penTier) || line.length < 2) {
            out.push(line);
            return;
          }
          const bands = line.map((pt) => sampler(pt.x, pt.y));
          const fix = bands.findIndex((b) => b >= 0);
          if (fix < 0) { out.push(line); return; }
          for (let i = 0; i < bands.length; i += 1) if (bands[i] < 0) bands[i] = i ? bands[i - 1] : bands[fix];
          const pieces = [];
          let start = 0;
          for (let i = 1; i <= bands.length; i += 1) {
            if (i === bands.length || bands[i] !== bands[start]) { pieces.push({ s: start, e: i, band: bands[start] }); start = i; }
          }
          for (let k = 1; k < pieces.length;) {
            if (pieces[k].e - pieces[k].s < 3) { pieces[k - 1].e = pieces[k].e; pieces.splice(k, 1); } else k += 1;
          }
          pieces.forEach((pc, k) => {
            const sub = line.slice(pc.s, Math.min(line.length, pc.e + (k < pieces.length - 1 ? 1 : 0)));
            if (sub.length < 2) return;
            ['apex', 'apexMin', 'weightScale'].forEach((key) => { if (line[key] !== undefined) sub[key] = line[key]; });
            sub.penBand = pc.band;
            out.push(sub);
          });
        });
        return out;
      };

      // The object's own FOOTING — world-Y floor and height — for the reflected
      // (bounce) term of §5.2. Bounce comes up off the ground and dies over
      // roughly one object height, so a floating object must not collect light
      // it cannot physically receive. Cached per record: every sample of a
      // curved fill asks for it.
      const groundCache = new Map();
      const recordGround = (record) => {
        if (!record) return null;
        if (groundCache.has(record)) return groundCache.get(record);
        let lo = Infinity; let hi = -Infinity;
        ((record && record.faces) || []).forEach((f) => {
          ((f && f.worldVerts) || []).forEach((pw) => {
            if (pw && Number.isFinite(pw.y)) {
              if (pw.y < lo) lo = pw.y;
              if (pw.y > hi) hi = pw.y;
            }
          });
        });
        const g = (Number.isFinite(lo) && hi > lo) ? { y0: lo, height: hi - lo } : null;
        groundCache.set(record, g);
        return g;
      };

      // Hatch a flat face IN ITS OWN PLANE and project the result to screen, so
      // the strokes lie on the surface and foreshorten with it — a cube reads as
      // three distinct 3D planes, not one flat screen field. The hatch angle is
      // measured in the face plane (0 = along the face's first edge). Spacing is
      // Phase-1 density when tone is off, else intensity→coverage; the darkest
      // tone band adds a perpendicular cross-pass. Returns SCREEN-space lines.
      // Tone-aware fill spacing for a face/region normal + its darkest-band flag.
      // Phase-1 density when tone is off, else intensity→band→coverage→spacing.
      // Density is AUTHORITATIVE; tone is a MULTIPLIER (Phase-1 density bug fix).
      // s0 = density-driven base spacing; a band's coverage warps it around a
      // midpoint gain of ~1, floored at the pen width. Coverage 0..1 → gain
      // 0.5..1.6, so changing Density visibly re-spaces the fill with tone ON.
      //
      // I27 (direction unify): faceted fills now shade DARK = DENSE, BRIGHT =
      // SPARSE — the SAME physically-correct direction the curved SurfaceFill
      // path uses (dark surface = every line; the lit cap = near-blank = the
      // highlight). Before this, faceted read the ladder coverage DIRECTLY
      // (dark→light), so a lit band packed tighter → bright=DENSE, the OPPOSITE
      // of a sphere in the same scene. We now read the COMPLEMENT band's coverage
      // (nBands-1-bandIdx), matching SurfaceFill.coverageForSample, so a cube and
      // a sphere lit alike shade alike.
      // ── O20 — the cube's three orientations, three readable values ────────
      //
      // This was a QUANTIZER defect, not a fill defect, and four rounds of fill
      // tuning could not reach it. A cube's lit faces fall high in the
      // thresholds' range but not at the top of it: measured, the best-lit face
      // sat at band 2 of 4 and the next at band 1, so the object used the dark
      // two thirds of the ladder and its two lit faces came out 0.012 apart in
      // density. At bands 3 they shared a band outright and the order inverted.
      //
      // `Regions.rankBands` re-quantizes an object's own facet orientations by
      // RANK when — and only when — the thresholds leave the top of the ladder
      // unused. See regions.js for the two guards that keep it honest (it never
      // darkens, and it never touches an object that already spans the ladder).
      //
      // Sub-band gain gradation was the other candidate and is the wrong route:
      // tilting the gain across a band's own width collapses the faceted
      // band-COUNT contract in tests/visual/scene3d-tone-baseline.test.js (a
      // cube at bands 3 and bands 4 emits identical ink under the tilt). Rank
      // quantization emits a band INDEX, so the value it produces is still read
      // off that band count's own ladder and the contract survives.
      const toneBandCount = () => (p.tone && Array.isArray(p.tone.ladder) && p.tone.ladder.length) ? p.tone.ladder.length : 3;
      const coverageGain = (bandIdx) => {
        const nb = toneBandCount();
        return 0.5 + clamp(Regions.coverageFor(nb - 1 - bandIdx, p.tone), 0, 1) * 1.1;
      };
      // ── Faceted TERMINATOR — a dihedral ELIGIBILITY gate (O21, O22) ─────────
      //
      // A cube has no terminator. It has an EDGE. The terminator is a curvature
      // phenomenon, so a facet can only carry one when it belongs to a
      // SMOOTH-SHADED region — one whose facets meet at a dihedral below
      // TERMINATOR_SMOOTH_DEG, the same intrinsic world-space measure
      // Edges.classifyEdges uses for crease. A low-poly sphere's facets sit
      // inside that angle and produce a discrete ring; a cube's 90-degree edges
      // never do, and a cylinder's flat cap (whose only edge is its sharp rim)
      // never does either while its barrel does.
      //
      // WHAT WAS WRONG (O21 measured 0.91x — the terminator ring came out
      // LIGHTER than the form shadow below it, inverted):
      //
      // The ring itself used to be located topologically, "unlit facet sharing a
      // smooth edge with a lit one", against a hard-coded `I >= 0.5` light test.
      // But `Regions.formZone` hands T out only in band 0 (`if (b > 0) return
      // 'M'`), and under the default thresholds a facet at I just under 0.5 is
      // in band 1. So every facet the topological rule could flag was
      // intercepted before the terminator branch, the T zone was UNREACHABLE on
      // a faceted object, and its crossed family never drew. T and F measured
      // identical because they WERE identical.
      //
      // So the gate stays and the LOCATION goes back to the one classifier both
      // paths share: inside a smooth region, `formZone`'s own signed-Lambert
      // rule places the ring, exactly as it does on a curved surface. That is
      // the §5.5.3 / I27 parity contract stated properly — a cube and a sphere
      // lit alike land in the same zones — instead of two rules that disagreed
      // about where the dark side starts.
      // Where `shadowSensitivity` starts staging the dark side. Half-lit is the
      // curved fill's own split point, and it is deliberately NOT the terminator
      // (which lives at band 0): the stages grade everything below mid-light.
      const SHADOW_STAGE_TH = 0.5;
      // ROUND 9 — the gate itself now lives in `Regions`, beside `formZone`, so
      // the renderer and the shadow-anatomy instrument decide it with the same
      // code and the same threshold instead of two edge maps that happen to
      // agree. Cached per record; every face asks for it.
      const smoothCache = new Map();
      const smoothShadedFaces = (record) => {
        if (smoothCache.has(record)) return smoothCache.get(record);
        const set = (Regions && typeof Regions.smoothShadedFaces === 'function')
          ? Regions.smoothShadedFaces((record && record.faces) || [], (record && record.edges) || [])
          : new Set();
        smoothCache.set(record, set);
        return set;
      };

      // ── The object's own tone grade (O20) ───────────────────────────────────
      //
      // Ranked over EVERY facet of the record, front and back, so the grade is a
      // property of the object and the light and never of where the camera
      // happens to be (O28). Cached per record: every face asks for it.
      const rankBandCache = new Map();
      const recordBands = (record) => {
        if (rankBandCache.has(record)) return rankBandCache.get(record);
        let map = null;
        const faces = (record && record.faces) || [];
        if (faces.length && Regions && typeof Regions.rankBands === 'function') {
          // Shadow-free on purpose: a shadow that happens to cover a face centroid
          // must not re-rank the whole object's grading (lit areas would drift
          // between Receive Off and On). Shadows enter per footprint instead.
          const gradeI = shadowFn
            ? (nw, wp) => shapeIntensity(Regions.combinedIntensity(nw, wp, activeLights), wp)
            : intensityFn;
          const I = faces.map((f) => (f && f.normalWorld
            ? gradeI(f.normalWorld, faceWorldCentroid(f)) : 0));
          const bands = Regions.rankBands(I, p.tone);
          map = new Map();
          faces.forEach((f, i) => map.set(f, bands[i]));
        }
        rankBandCache.set(record, map);
        return map;
      };

      // ── W-15c: does this record present a SINGLE visible orientation? ──────
      //
      // The carrier grant's floor (`FACET_MIN_RULINGS`) cannot be given ANY
      // Density-sensitivity on a graded (multi-orientation) object without
      // inverting an O20/O9 tone-ordering invariant somewhere — proved as an
      // impossibility result in the W-15c plan (§2.4): a tone-blind count times
      // a per-facet extent is not monotone across facets of one object. But
      // that impossibility only bites when there IS a cross-facet ordering to
      // protect. An object with one visible orientation (the app-default
      // `plane`) has no ordering between faces to invert, so Density may set
      // its grant's count directly. Every object with >= 2 visible
      // orientations takes the byte-identical old grant. Memoised per record,
      // mirroring `recordBands`.
      const soloOrientCache = new Map();
      const isSoloOrientation = (record) => {
        if (!record) return false;
        if (soloOrientCache.has(record)) return soloOrientCache.get(record);
        const faces = (record && record.faces) || [];
        let n0 = null; let solo = true;
        for (let i = 0; i < faces.length; i++) {
          const f = faces[i];
          if (!f || !f.front || !f.normalWorld) continue;
          if (!n0) { n0 = f.normalWorld; continue; }
          if (dot(n0, f.normalWorld) < 0.999) { solo = false; break; }
        }
        if (!n0) solo = false;
        soloOrientCache.set(record, solo);
        return solo;
      };

      // I8 parity — per-FACE specular. A facet either catches the glint or it does
      // not, so Regions.specularTerm evaluates once per face. That discreteness IS
      // flat shading (a low-poly sphere pops one or two facets; a cube often none)
      // and must not be smoothed into a fake hotspot. Before this the faceted path
      // ignored tone.specular entirely while the curved fill honoured it — the same
      // class of divergence I27 already had to repair once.
      const specOnFaceted = Boolean(toneOn && p.tone && p.tone.specular && p.tone.specular.enabled !== false);
      const specSizeFaceted = specOnFaceted ? clamp(finite(p.tone.specular.size, 1), 0, 3) : 0;
      const faceSpecular = (normalWorld, worldPoint) => {
        if (!specOnFaceted || !Regions || typeof Regions.specularTerm !== 'function') return 0;
        return clamp(Regions.specularTerm(normalWorld, worldPoint, activeLights, scene.camera, specShininess), 0, 1);
      };

      // ── The H zone on a FACETED object (§5.5.2) ──────────────────────────────
      //
      // "Facets whose specular term clears the threshold." The curved fill can
      // use a fixed ~15-degree cone because a wrapped surface always contains a
      // normal that close to the half-vector. A facet set does not: measured on
      // the design fixture, the cube's BEST facet sits 43.8 degrees off the
      // half-vector, so a fixed cone hands a cube nothing at all — and with no H
      // facet the whole treatment dispatch below was dead code. `blank`,
      // `sparse`, `stippleOut` and `altFill` rendered byte-identically (O14),
      // `highlightPenId` reached no ink (O11), and `highlightSensitivity` was
      // inert outside lightDriven (O9).
      //
      // The faceted reading of the same rule is the DISCRETE one: a facet
      // catches the glint when it is the record's best mirror, or close enough
      // to the best one to belong to the same glint. Two gates:
      //
      //   GLINT_ABS — the cone's outer edge, on the sharpened term. Tighten it
      //     far enough and even the best facet falls outside, which is §5.5.2's
      //     "on a cube, often none — a legitimate result, not a failure".
      //   GLINT_REL — and it must be within this fraction of the record's best
      //     facet, which is what keeps the highlight to the 1-3 facets §5.5.2
      //     describes instead of the whole lit side.
      //
      // `highlightSensitivity` is the cone's ANGULAR TIGHTNESS (O9). The term is
      // S = cos(N,H)^shininess, so raising S to the sensitivity re-exponentiates
      // that cosine and closes the cone: at specular size 1 the acceptance angle
      // runs ~73 deg (1) → ~49 deg (3) → ~36 deg (6). Sensitivity 1 returns the
      // term exactly as specularTerm reports it, so the default is unchanged.
      // Bigger tone.specular.size lowers the shininess and therefore OPENS the
      // cone — the same direction the curved path moves in (§5.5.3 parity).
      const GLINT_ABS = 0.002;
      const GLINT_REL = 0.6;
      // Zone-H coverage for a glint facet, as a MULTIPLIER on the band's own
      // gain. Two properties matter and both come from it being a multiplier:
      //
      //   - Capped, not emptied. A cube shows three faces, and emptying one reads
      //     as a hole rather than as a highlight (§5.4 #1 — a highlight is
      //     defined by the ink AROUND it). The step lands on the facet boundary,
      //     which is the blocky polygon-edged highlight §5.5.1 calls right.
      //   - The tone ladder still shows THROUGH it. An absolute floor made the
      //     glint facet's spacing independent of the band count, which collapses
      //     the faceted band-COUNT contract pinned in
      //     tests/visual/scene3d-tone-baseline.test.js.
      const GLINT_GAIN_MULT = 0.45;
      const glintSensitivity = (styleParams) => clamp(
        Math.round(finite(styleParams && styleParams.highlightSensitivity, 1)), 1, 6,
      );
      const perFaceHighlight = (styleParams) => !styleParams || styleParams.highlightMode !== 'lightDriven';
      const faceGlintTerm = (normalWorld, worldPoint, sens) => {
        const S = faceSpecular(normalWorld, worldPoint);
        if (!(S > 0)) return 0;
        return sens <= 1 ? S : clamp(Math.pow(S, sens), 0, 1);
      };
      // Brightest sharpened term across a record's facets, memoized per
      // (record, sensitivity). Read while that record's `activeLights` binding is
      // in force, exactly like faceSpecular.
      const glintMaxCache = new Map();
      const recordGlintMax = (record, sens) => {
        let bySens = glintMaxCache.get(record);
        if (!bySens) { bySens = new Map(); glintMaxCache.set(record, bySens); }
        if (bySens.has(sens)) return bySens.get(sens);
        let best = 0;
        ((record && record.faces) || []).forEach((f) => {
          const t = faceGlintTerm(f.normalWorld, faceWorldCentroid(f), sens);
          if (t > best) best = t;
        });
        bySens.set(sens, best);
        return best;
      };
      // ── A ONE-FACET RECORD CANNOT HAVE A GLINT (§5.4 #1) ─────────────────────
      //
      // `GLINT_REL` is a RELATIVE gate — "is this facet within 60 % of the
      // record's best mirror?" — and on a record with exactly ONE visible facet
      // that facet IS the best mirror, so `t >= GLINT_REL * t` is a tautology and
      // the whole surface is declared the highlight. `GLINT_ABS` cannot save it:
      // at 0.002 it sits two orders of magnitude below any term a facet produces.
      //
      // The `ground` plate is excluded by id for exactly this reason ("one
      // enormous facet, always its own best mirror"). The `plane` PRIMITIVE is
      // the same one-quad geometry and was never covered by it. MEASURED on the
      // APP DEFAULT plane (60 x 60 mm, the app's own sun, tone on): the single
      // face was 100 % glint, its coverage multiplied by GLINT_GAIN_MULT, and it
      // drew ONE ruling — 77.2 % of the face bare paper, widest gap 35.3 mm on a
      // fill whose Density asked for 7.5 mm.
      //
      // So state §5.4 #1 — "a highlight is defined by the ink AROUND it" — as the
      // precondition it is: with one visible facet there is no around, so there
      // is no highlight. This is the degenerate case only; a record with two or
      // more visible facets is classified exactly as before, which is what keeps
      // O9/O11/O14/O15's cube and low-poly dispatch untouched.
      const GLINT_MIN_FRONT_FACETS = 2;
      const recordFrontFacets = (record) => {
        let n = 0;
        ((record && record.faces) || []).forEach((f) => { if (f && f.front) n += 1; });
        return n;
      };
      const faceIsGlint = (normalWorld, worldPoint, record, styleParams) => {
        // O24 — the glint must EXTINGUISH as tone.specular.size → 0, exactly as
        // the coverage multiplier below does, so size 0 and enabled:false agree.
        if (!specOnFaceted || !(specSizeFaceted > 0)) return false;
        // The H zone is the OBJECT's own shading (§5.5). The ground plate is one
        // enormous facet, so it is always its own best mirror and would take the
        // glint across the whole floor — the highlight region pass already
        // excludes it for the same reason.
        if (!record || record.id === 'ground') return false;
        if (recordFrontFacets(record) < GLINT_MIN_FRONT_FACETS) return false;
        const sens = glintSensitivity(styleParams);
        const t = faceGlintTerm(normalWorld, worldPoint, sens);
        if (!(t >= GLINT_ABS)) return false;
        const best = recordGlintMax(record, sens);
        return best > 0 && t >= GLINT_REL * best;
      };

      // FORM ZONE for a facet — the faceted twin of the curved classifier, and
      // the same function, which is what keeps a cube and a sphere in the same
      // zones under one light (§5.5.3, the I27 contract). The one difference is
      // that ELIGIBILITY is decided HERE and handed in: the dihedral gate (a
      // cube has an edge, not a terminator) is the thing formZone must not be
      // allowed to second-guess.
      const faceZone = (normalWorld, worldPoint, face, record) => {
        if (!Regions || typeof Regions.formZone !== 'function') return null;
        const ctx = {
          tone: p.tone,
          lights: activeLights,
          ground: recordGround(record),
        };
        // Only a facet in a smooth-shaded region is ELIGIBLE for a terminator.
        // Ineligible ⇒ `terminator: false`, which is formZone's explicit "this
        // caller has ruled T out, do not second-guess it" contract; eligible ⇒
        // the key is absent and formZone places the ring itself, on the same
        // signed-Lambert rule the curved fill uses.
        if (!(record && face && smoothShadedFaces(record).has(face))) ctx.terminator = false;
        return Regions.formZone(normalWorld, worldPoint, ctx);
      };

      // ── THE TONE LAW ON FACETED GEOMETRY (box / plane / solid) ──────────────
      //
      // `SurfaceFill.chartFor` resolves a parametric chart for nine primitives
      // and returns null for `box`, `plane` and `solid`, so those three fall
      // through to THIS faceted planar fill — which, until this round, never
      // read `style.params.toneLaw` at all. Measured at the byte level while
      // building `docs/tone-laws/`: for those three primitives the rendered
      // output was MD5-IDENTICAL across all 47 laws, while `sphere` differed for
      // every one. The gallery labelled those columns "no law", correctly.
      //
      // WHAT A FLAT FACE CAN AND CANNOT CARRY. A face has a CONSTANT normal, so
      // under a directional light every sample on it has the same Lambert
      // intensity. Any law whose tone varies with per-sample intensity is
      // therefore uniform ACROSS one face by construction, and all faceted
      // shading comes from face-to-face variation — which is what `coverageGain`
      // below already carries, and what each law's own tone map re-derives from
      // the per-sample `I` it is handed. Point and spot lights DO vary across a
      // face (their direction depends on the world point) and grade within one.
      //
      // WHICH LAWS ARE REACHABLE FROM HERE. `Scene3D.SurfaceFillMono.emit` is a
      // public, caller-parameterised entry point: it takes a chart SUBSTRATE
      // (`sampleAt` / `pushRun` / the pitch bars) rather than a primitive, so a
      // face's own planar (u,v) frame can be handed to it and the nine `mono`
      // laws' REAL implementations run here unmodified — see `faceMonoLines`.
      // The other 37 laws live INSIDE `buildObject`'s closure in
      // `surface-fill.js` and are reachable only through `chartFor`, whose
      // switch has no planar mode. They are reported unsupported here rather
      // than approximated: an arbitrary faceted stand-in for a named law is
      // worse than an honest gap, and nothing in this file re-implements one.
      const MonoFill = () => (Vectura.Scene3D && Vectura.Scene3D.SurfaceFillMono) || null;
      // The style's tone law, VALIDATED exactly as `buildObject` validates it:
      // an id the running build does not carry degrades to "no law asked" rather
      // than throwing or silently drawing nothing.
      const facetedToneLaw = (styleParams) => {
        // Fill-collapse U0 (docs/3d-audit/lane-reports/W-22-24-W-18-plan.md
        // §2.2) — resolve (survivor + collapse params) or a raw alias id to
        // the INTERNAL id BEFORE the IDS membership test below, so a folded
        // id still validates against the roster it actually belongs to.
        // `resolveToneLaw` is a pure pass-through when `styleParams` names no
        // collapse (every id today, until U1-U8 land), so this is byte-
        // identical to the previous `asked` value.
        const resolved = Params.resolveToneLaw(styleParams);
        const asked = typeof resolved === 'string' ? resolved : '';
        if (!asked) return '';
        const IDS = (Vectura.SCENE3D_TONE_LAWS && Vectura.SCENE3D_TONE_LAWS.IDS) || null;
        return (!IDS || IDS.indexOf(asked) !== -1) ? asked : '';
      };
      // `perPointGrade` (Unit D judge follow-up, default false/undefined —
      // every pre-existing call site is byte-identical): `recordBands` caches
      // ONE band per face, sampled ONCE at that face's centroid, for the O20
      // rank-spread mechanism (comparing a facet's intensity against its
      // OBJECT'S OTHER FACETS — a discrete, per-facet concept that has no
      // meaning for a continuous position WITHIN one face). Without this
      // flag, that cache silently overrides whatever `worldPoint` this call
      // passes — which is exactly why grading the shadow term by re-calling
      // `spacingBand` at different points had NO effect until this was found:
      // every call for a given face resolved to the SAME cached band no
      // matter which point it asked about. `perPointGrade: true` skips the
      // rank cache and always resolves the band from THIS point's own `I`
      // via the plain threshold `Regions.band` — correct for a per-sample
      // graded call, never for the ordinary one-sample-per-face path.
      // `noShadowBaseline` (Unit D judge follow-up v2, default false — every
      // pre-existing call site byte-identical): computes `I` via
      // `Regions.combinedIntensity` WITHOUT the shadow term, i.e. the
      // intensity this point would have with NOTHING occluding it. The
      // footprint-split "outside" hatch needs this specifically — the face's
      // own geometric CENTROID (what the ordinary unsplit call samples) can
      // itself sit INSIDE a caster's footprint (found live: a 320x320 plane
      // centred at the origin with a shadow footprint that happens to cover
      // the origin), which would silently feed the "outside" pass an
      // already-shadowed intensity and collapse it back onto the "inside"
      // value — the exact confound this flag exists to rule out.
      const spacingBand = (normalWorld, styleParams, worldPoint, face, record, opts, perPointGrade, noShadowBaseline, bandOverride) => {
        const s0 = hatchSpacing(styleParams.fillDensity);
        if (!toneOn) return { spacing: s0, bandIdx: -1, terminator: false };
        // `toneLaw: 'none'` is STAGE 0 — the tone apparatus switched off — and it
        // is NOT the same thing as `tone.enabled = false`, which the line above
        // handles. The curved path implements Stage 0 by clearing `masterGrid` +
        // `dither`; the faceted path's whole tone apparatus IS this function, so
        // Stage 0 here is this early return: every ruling of the density grid
        // draws, at one pitch, with no band, no zone, no cross family and no
        // glint cap. Returning no `zone` is what withholds the cross family —
        // `crossWeightFor(undefined, …)` is 0, the same as the untoned path.
        if (facetedToneLaw(styleParams) === 'none') return { spacing: s0, bandIdx: -1, terminator: false };
        // `none` — the total highlight/specular bypass (Jay, 2026-08-09). Nothing
        // below may thin, re-space or re-tag this facet's ink on a highlight's
        // account, so the specular gain multiplier is skipped outright.
        const hlOff = styleParams.highlightTreatment === 'none' || styleParams.highlightTreatment === 'keep';
        const I = noShadowBaseline
          ? clamp(finite(Regions && typeof Regions.combinedIntensity === 'function'
            ? shapeIntensity(Regions.combinedIntensity(normalWorld, worldPoint, activeLights), worldPoint) : 0, 0), 0, 1)
          : intensityFn(normalWorld, worldPoint);
        // O20 — the object's own rank grade when the thresholds under-use the
        // ladder, the plain threshold band otherwise (and always, for a caller
        // with no face/record to grade against). Skipped entirely under
        // `perPointGrade` — see the comment on this function's signature.
        const graded = (!perPointGrade && record && face) ? recordBands(record) : null;
        const bandIdx = Number.isInteger(bandOverride) ? bandOverride
          : ((graded && graded.has(face)) ? graded.get(face) : Regions.band(I, p.tone));
        let gain = coverageGain(bandIdx);
        // shadowStage parity: the dark-side coverage boost was curved-path only, so
        // faceted objects got no grading below the terminator and read flat.
        const shadowSens = clamp(Math.round(finite(styleParams.shadowSensitivity, 1)), 1, 8);
        if (shadowSens > 1 && typeof Regions.shadowStage === 'function') {
          const stg = Regions.shadowStage(I, shadowSens, SHADOW_STAGE_TH);
          if (stg && Number.isFinite(stg.boost)) gain *= clamp(stg.boost, 0.5, 2);
        }
        // Specular: the glint facet reads LIGHTER, never denser — the highlight is
        // negative space bounded by the surrounding hatch, never a drawn disc.
        // O24: the response must EXTINGUISH as tone.specular.size → 0, so the
        // size multiplies straight through with no floor under it.
        // O9 — the response reads the SHARPENED term, so highlightSensitivity is
        // live in the default perFace mode. At sensitivity 1 the sharpened term
        // IS the raw term, so the default response is unchanged.
        const S = hlOff ? 0 : faceGlintTerm(normalWorld, worldPoint, glintSensitivity(styleParams));
        if (S > 0 && specSizeFaceted > 0) gain *= clamp(1 - 0.55 * specSizeFaceted * S, 0.25, 1);
        // ── The form-zone ladder on facets (§5.1) ──────────────────────────────
        //
        // Round 2 wrote `if (terminator) gain = max(gain, coverageGain(0))`, which
        // made a terminator facet IDENTICAL to a band-0 facet: T could never
        // exceed F by construction, so O1/O3/O21 were unreachable no matter what
        // the ladder said. The ceiling is real — gain tops out at 1.6 — so the
        // excess has to go into a second DIRECTION (§5.0), which `faceHatchLines`
        // spends through `Regions.formInk(zone).cross` — T's full family against
        // F's 0.40 of one, the same recipe the curved fill spends.
        //
        // R (reflected) is the other half of the dip: the away-facing rim was
        // falling to a hard Lambert 0 with nothing under it, so a low-poly
        // sphere's LOWEST facets came out its darkest. R lightens them back.
        const zone = faceZone(normalWorld, worldPoint, face, record);
        if (zone === 'T') gain = Math.max(gain, coverageGain(0));
        else if (zone === 'R') gain = Math.min(gain, coverageGain(0) * 0.55);
        // ── H (§5.5.2): the glint FACET set. Its coverage is capped to a single
        // discrete step so the highlight reads as a blocky, polygon-edged
        // lightening of whole facets.
        //
        // The cap IS the `blank` treatment, so it fires only for `blank` — every
        // other treatment REPLACES the H drop with its own mark and must be
        // handed the facet's full ladder fill to thin, exactly as SurfaceFill
        // dispatches inside its drop zone. Stacking the two made `sparse`
        // indistinguishable from `blank` on a low-poly sphere, whose facets carry
        // one ruling each once the cap has been applied.
        //
        // perFace only: lightDriven places its glint per SAMPLE and would
        // otherwise double-lighten the facet it sits on. `none` (hlOff) is a
        // total bypass and never reaches here.
        const glint = !hlOff && perFaceHighlight(styleParams)
          && highlightCfg(styleParams).treatment === 'blank'
          && faceIsGlint(normalWorld, worldPoint, record, styleParams);
        if (glint) gain *= GLINT_GAIN_MULT;
        return { spacing: Math.max(penWidth, s0 / gain), bandIdx, terminator: zone === 'T', zone, glint };
      };

      // In-plane basis for a flat face: its world verts expressed in a 2D (u,v)
      // frame on the face (WORLD mm), plus a uv→screen projector. Fills are
      // generated in this frame so their spacing is true surface mm and they
      // foreshorten with the face when projected. null ⇒ caller falls back to
      // the cheap screen-space fill (draft, or a face without world verts).
      const faceUVScaffold = (face, normalWorld) => {
        const wv = face.worldVerts;
        if (draft || !scene.projectWorld || !Array.isArray(wv) || wv.length < 3) return null;
        const origin = wv[0];
        // ── THE FACE FRAME IS ANCHORED TO THE WORLD, NOT TO EDGE 0 ────────────
        //
        // U used to be `normalize(wv[1] - origin)` — the face's FIRST EDGE. On a
        // box that is stable enough to look deliberate, but on a geodesic
        // polyhedron every triangle's first edge points somewhere arbitrary, so
        // every facet's hatch ran at an effectively random angle. Neighbouring
        // facets' rulings met at nonsense angles, no tonal ordering was legible
        // across the form, and the low-poly sphere read as decoration rather than
        // as a lit solid. It was the single largest reason faceted geometry
        // looked wrong, and it was never a tone problem at all.
        //
        // So the in-plane frame is anchored to a WORLD axis projected onto the
        // face: adjacent facets of a curved approximation now carry near-parallel
        // rulings that flow across the form, and the ladder can finally be read.
        // World UP is the reference (it is what an engraver would use); a face
        // whose normal is near-parallel to it falls back to world +X, and only a
        // degenerate face falls back to the old first-edge behaviour.
        // Gated on `toneOn`, for two separate reasons. Untoned faceted output must
        // stay byte-identical (six x-ray goldens pin it). And `angleRef` is a
        // user-facing control whose 'face' setting is DOCUMENTED as "0 = along the
        // face's first edge" — silently making it world-anchored everywhere would
        // collapse 'face' and 'worldUp' into the same thing and quietly remove a
        // dial. Tone is where the defect lives: a ladder can only be read across a
        // form if adjacent facets' rulings are comparable.
        const axisFor = () => {
          if (!toneOn) return normalize(sub(wv[1], origin));
          // World +X first, NOT +Y: `angleRef:'worldUp'` already anchors to world
          // up, and anchoring the toned default to the same axis would make the
          // two settings produce identical line directions — collapsing a dial
          // instead of fixing a defect. Both are stable across facets; they just
          // are not the same stabilization.
          const cand = [{ x: 1, y: 0, z: 0 }, { x: 0, y: 1, z: 0 }];
          for (let i = 0; i < cand.length; i++) {
            const a = cand[i];
            const proj = sub(a, mul(normalWorld, dot(a, normalWorld)));
            if (Math.hypot(proj.x, proj.y, proj.z) > 1e-3) return normalize(proj);
          }
          return normalize(sub(wv[1], origin));
        };
        const U = axisFor();
        const V = normalize(cross(normalWorld, U)); // in-plane, ⟂ U
        const uv = wv.map((pw) => { const d = sub(pw, origin); return { x: dot(d, U), y: dot(d, V) }; });
        // uv → WORLD (for per-sample lighting, I8) and uv → SCREEN.
        const toWorld = (pt) => add(origin, add(mul(U, pt.x), mul(V, pt.y)));
        const toScreen = (pt) => scene.projectWorld(toWorld(pt));
        return { uv, toScreen, toWorld, origin, U, V };
      };

      // WORLD-UP hatch reference (Phase 2 `angleRef:'worldUp'`): the in-plane
      // angle (deg, hatchPolygon convention) whose lines run along world vertical
      // projected onto the face plane, so a tilted face still engraves "upright".
      // Returns 0 when world up is (near) parallel to the face normal (a floor/
      // ceiling face) so the fill degrades to the face-frame angle.
      const worldUpAngleInUV = (scaf) => {
        if (!scaf || !scaf.U || !scaf.V) return 0;
        const up = { x: 0, y: 1, z: 0 };
        const ua = dot(up, scaf.U);
        const va = dot(up, scaf.V);
        if (Math.hypot(ua, va) < 1e-4) return 0;
        return Math.atan2(va, ua) * 180 / Math.PI;
      };

      // LIGHT-relative hatch reference (U6 `angleRef:'light'`): the in-plane angle
      // whose lines run along the sun's direction projected onto the face plane,
      // so Angle 0 hatches parallel to the light and the drawing turns with it.
      // Returns 0 when the light is (near) normal to the face.
      const lightAngleInUV = (scaf) => {
        if (!scaf || !scaf.U || !scaf.V || !lightDir) return 0;
        const la = dot(lightDir, scaf.U);
        const va = dot(lightDir, scaf.V);
        if (Math.hypot(la, va) < 1e-4) return 0;
        return Math.atan2(va, la) * 180 / Math.PI;
      };
      // The same bearing on paper, for a flat (screen-space) hatch.
      const lightScreenAngle = () => {
        if (!lightDir || !scene.projectWorld) return 0;
        const p0 = scene.projectWorld({ x: 0, y: 0, z: 0 });
        const p1 = scene.projectWorld({ x: lightDir.x * 100, y: lightDir.y * 100, z: lightDir.z * 100 });
        if (!p0 || !p1 || !Number.isFinite(p0.x) || !Number.isFinite(p1.x)) return 0;
        if (Math.hypot(p1.x - p0.x, p1.y - p0.y) < 1e-4) return 0;
        return Math.atan2(p1.y - p0.y, p1.x - p0.x) * 180 / Math.PI;
      };
      // Base in-plane angle for a face scaffold under the style's angleRef.
      const refAngleInUV = (ref, scaf) => (ref === 'worldUp' ? worldUpAngleInUV(scaf)
        : (ref === 'light' ? lightAngleInUV(scaf) : 0));

      // Boustrophedon linking (Phase 2 `linkFill`): chain disjoint scanline
      // segments into one continuous pen path, joining each segment to the nearest
      // end of the previous one (so the connectors are short). Fewer, longer
      // polylines = one pen-down per family. Deterministic; input order preserved.
      const linkBoustrophedon = (segments) => {
        const segs = segments.filter((s) => Array.isArray(s) && s.length >= 2);
        if (segs.length < 2) return segs;
        const path = [segs[0][0], segs[0][segs[0].length - 1]];
        for (let i = 1; i < segs.length; i++) {
          const s = segs[i];
          const a = s[0];
          const b = s[s.length - 1];
          const last = path[path.length - 1];
          const d0 = (a.x - last.x) ** 2 + (a.y - last.y) ** 2;
          const d1 = (b.x - last.x) ** 2 + (b.y - last.y) ** 2;
          if (d1 < d0) { path.push(b, a); } else { path.push(a, b); }
        }
        return [path];
      };

      // Independent crosshatch families (Phase 1.3): family-A is the primary
      // hatch at fillAngle; family-B (crosshatch only) is at fillAngle +
      // crossAngleDelta with spacing × crossDensityRatio (ratio > 1 ⇒ sparser
      // B); tripleHatch adds a third pass at +45° in the darkest tone band only.
      // §2.3 — object-side crossed families are +65° / +32°, NEVER +90°.
      const CROSS_OBJ_DEG_B = (Regions && Regions.CROSS_OBJ_DEG) || 65;
      const CROSS_OBJ_DEG_C = (Regions && Regions.CROSS_TRIPLE_DEG) || 32;
      // `crossW` is the zone's own `Regions.formInk(zone).cross` — the coverage
      // of the SECOND family in units of the first, so its pitch is spacing /
      // crossW. T spends a full family (1.00), F four tenths of one (0.40), and
      // everything lighter spends none. Passing a weight rather than a boolean
      // is what puts the faceted path on the curved path's recipe.
      //
      // ── EVERY FAMILY IS SPACED IN ITS OWN FRAME (Round 9, C15/O20) ──────────
      //
      // `planeFor(angleDeg, screenPitch)` converts a family's desired SCREEN
      // pitch into the spacing to ask for in the surface's own plane, using THAT
      // family's own foreshortening. Omitted ⇒ `spacing` is already the spacing
      // to use verbatim, which is what the untoned path, the screen-space
      // fallback and the ground all want, and keeps them byte-identical.
      //
      // Before this, family B was handed family A's compensation and then scaled
      // in the plane. On a face turned nearly edge-on the two families' factors
      // differ by 1.7x or more, so B landed that much tighter on paper than the
      // recipe asked for — and the plot floor, which is also stated per family,
      // never saw it.
      // `minSpacing` (last, optional) lowers hatchPolygon's hard 1mm floor —
      // but ONLY on family A, the direct density→spacing ruling. Family B (the
      // user's crosshatch, spacing × crossDensityRatio) keeps the historic
      // floor of 1 unconditionally: crossDensityRatio can already push spacing
      // below 1 in an existing saved document (ratio as low as 0.25 against a
      // density-100 base of exactly 1mm), and that path must stay
      // byte-identical. Omitted (undefined) ⇒ hatchPolygon's own default (1)
      // applies — every call site that doesn't pass it is untouched.
      //
      // The zone-driven dark-side second direction (spacing / w) gets its OWN
      // relief via `crossFloorFor` (fs-v2-facetedangle, defined above) rather
      // than reusing `minSpacing` verbatim: it is gated to d<=100 ⇒ undefined
      // for the same byte-identity reason, then matches family A's floor
      // above 100 so the two families' ink ratio stops drifting with density.
      const crossFamilies = (target, angleDeg, spacing, styleParams, crossPass, crossW, pushRaw, planeFor, minSpacing) => {
        // w2-scene3d: every family after the first is a crossing family; its lines carry `hfam` for the pass stack
        let famSeq = 0;
        const push = (segs) => {
          const fam = famSeq++;
          if (fam > 0 && Array.isArray(segs)) segs.forEach((l) => { if (l && typeof l === 'object') l.hfam = fam; });
          pushRaw(segs);
        };
        const plane = (deg, screenPitch) => (planeFor ? planeFor(deg, screenPitch) : screenPitch);
        push(hatchPolygon(target, { angleDeg, spacing: plane(angleDeg, spacing), minSpacing }));
        const w = clamp(finite(crossW, 0), 0, 1);
        if (crossPass) {
          const delta = clamp(finite(styleParams.crossAngleDelta, 90), 10, 170);
          const ratio = clamp(finite(styleParams.crossDensityRatio, 1), 0.25, 2);
          push(hatchPolygon(target, { angleDeg: angleDeg + delta, spacing: plane(angleDeg + delta, spacing * ratio) }));
          if (styleParams.tripleHatch === true && w >= 1) {
            // §2.3 — the tone-driven third pass sits at +32°, not +45°. With
            // family B already at the user's delta, +45 lands close enough to A
            // or B to beat against it. Reserved for the core shadow, the only
            // zone whose recipe asks for a whole extra family.
            push(hatchPolygon(target, {
              angleDeg: angleDeg + CROSS_OBJ_DEG_C,
              spacing: plane(angleDeg + CROSS_OBJ_DEG_C, spacing * ratio),
            }));
          }
        } else if (w > 0) {
          // The dark side's second DIRECTION. Two Round-2 defects, both fixed
          // here:
          //
          //   O17 — it ruled at +90°, which is a square grid. On a faceted object
          //         that reads as wire mesh, and it beats against the raster.
          //         §2.3 bans +90 outright; +65 is the engraver's answer.
          //   O1  — it fired on ALL of band 0, so the form shadow got the same
          //         two directions the core shadow did and T could never out-ink
          //         F. The weight now comes from formInk, so T's family and F's
          //         lighter one differ by construction and the dip stays open.
          push(hatchPolygon(target, {
            angleDeg: angleDeg + CROSS_OBJ_DEG_B,
            spacing: plane(angleDeg + CROSS_OBJ_DEG_B, spacing / w),
            minSpacing: crossFloorFor(styleParams.fillDensity),
          }));
        }
      };
      // Zone → second-family weight, with the faceted path's one exemption: the
      // GLINT facet is negative space and must never gain a direction.
      const crossWeightFor = (zone, glint) => {
        if (!toneOn || glint || !zone || !Regions || typeof Regions.formInk !== 'function') return 0;
        return clamp(finite(Regions.formInk(zone).cross, 0), 0, 1);
      };

      // linkFill (Phase 2): boustrophedon-chain each hatch family into one pen
      // path. Default off ⇒ disjoint segments (Phase-1 output). Draft frames skip
      // the linking (cheap live drag). Applied per family so crosshatch keeps two
      // independent connected passes.
      const maybeLink = (segs, styleParams) =>
        (styleParams.linkFill === true && !draft ? linkBoustrophedon(segs) : segs);

      // ── PLANE PITCH → PAPER PITCH, FOR ONE FAMILY (C15, O20) ────────────────
      //
      // How much of one mm of in-plane spacing survives to paper, measured the
      // way the eye reads it: PERPENDICULAR to the ruling, after the projection.
      // 1 = face-on, → 0 as the face turns edge-on.
      //
      // This used to measure the LENGTH of one unit ACROSS the rulings, i.e.
      // |M·a| for the across-direction a. That is not the pitch. Rulings spaced
      // `s` apart in the plane sweep a strip of area `s × 1` per unit of ruling
      // length; the map takes that to `s × |det M|`, and the mapped ruling has
      // length |M·d|, so the perpendicular distance between neighbours on paper
      // is
      //                    s × |det M| / |M · d|.
      //
      // The two agree only when the map has no shear. As a facet turns edge-on
      // the shear grows without bound and they diverge — on `R2-cube`'s `+X`
      // face the old measure read 0.848 where the truth is 0.165, so the fill
      // was compensated 5.1x too little and the face flooded to a projected
      // coverage of 1.046 (harness D 0.891, past every ceiling in the document
      // and past the plot floor it was supposed to be enforcing). Its sibling
      // `+Z` — same zone, same light, same recipe, 9.5x the projected area —
      // measured 0.179. A cap stated on a proxy one transform away from the
      // metric, for the fourth time in this workstream.
      //
      // Sampled numerically from the scaffold's own uv→screen map, so it is
      // exact for orthographic and perspective alike.
      const uvPitchFactor = (scaf, alongAngleDeg) => {
        if (!scaf || typeof scaf.toScreen !== 'function') return 1;
        const o = scaf.uv[0] || { x: 0, y: 0 };
        const p0 = scaf.toScreen({ x: o.x, y: o.y });
        const px = scaf.toScreen({ x: o.x + 1, y: o.y });
        const py = scaf.toScreen({ x: o.x, y: o.y + 1 });
        if (!p0 || !px || !py || !Number.isFinite(p0.x) || !Number.isFinite(px.x) || !Number.isFinite(py.x)) return 1;
        const m00 = px.x - p0.x; const m10 = px.y - p0.y;
        const m01 = py.x - p0.x; const m11 = py.y - p0.y;
        const det = Math.abs(m00 * m11 - m01 * m10);
        const a = finite(alongAngleDeg, 0) * Math.PI / 180;
        const dx = Math.cos(a); const dy = Math.sin(a);
        const along = Math.hypot(m00 * dx + m01 * dy, m10 * dx + m11 * dy);
        if (!(along > 1e-9) || !Number.isFinite(det)) return 1;
        // Floored well below the old 0.12: a facet at 0.02 is asking for a
        // spacing 50x its plane extent, which draws no line at all — the correct
        // outcome for a face with no projected area — and the floor only has to
        // keep the arithmetic finite.
        return clamp(det / along, 0.02, 4);
      };
      // §0 / C15 — the object plot floor. Module scope; see its derivation there.

      const faceHatchLines = (face, styleParams, normalWorld, crossPass, record, hlOpts) => {
        // angleRef (Phase 2): 'face' (default) measures the hatch angle in the
        // face plane; 'screen' engraves flat in screen space regardless of the
        // face; 'worldUp' keeps the lines upright (world vertical projected onto
        // the face). 'screen' reuses the cheap screen-space path below.
        const angleRef = styleWrapFlat(styleParams, 'hatch') ? 'screen'
          : (styleParams.angleRef === 'worldUp' ? 'worldUp' : (styleParams.angleRef === 'light' ? 'light' : 'face'));
        // U6: 'light' measures the angle from the sun; on a flat (screen) hatch the
        // reference is the sun's bearing on paper.
        const userAngle = finite(styleParams.fillAngle, 45)
          + (angleRef === 'screen' && styleParams.angleRef === 'light' ? lightScreenAngle() : 0);
        // Sample point/spot lights at the face's world centroid.
        const worldPoint = faceWorldCentroid(face);
        const scaf = angleRef === 'screen' ? null : faceUVScaffold(face, normalWorld);
        if (!scaf) {
          // Cheap screen-space hatch (draft / no world verts / angleRef:'screen')
          // — snaps back to the surface-oriented hatch on release.
          const sb = spacingBand(normalWorld, styleParams, worldPoint, face, record, hlOpts);
          const lines = [];
          crossFamilies(face.polygon, userAngle, sb.spacing, styleParams, crossPass,
            crossWeightFor(sb.zone, sb.glint),
            (segs) => maybeLink(segs, styleParams).forEach((l) => lines.push(l)),
            undefined, hatchFloorFor(styleParams.fillDensity));
          return lines;
        }
        // With Receive on, the face's own grade is the UNSHADOWED one (identical to
        // Receive Off); the shadow is applied only inside its footprint, below.
        const { spacing, zone, glint } = spacingBand(normalWorld, styleParams, worldPoint, face, record, hlOpts, false, shadowReceiveOn);
        // worldUp rotates the in-plane base angle so the lines follow world
        // vertical; 'face' leaves the user angle measured in the face frame.
        const baseAngle = (angleRef === 'worldUp' || angleRef === 'light') ? refAngleInUV(angleRef, scaf) + userAngle : userAngle;
        const uvLines = [];
        // ── FORESHORTENING COMPENSATION (O20, and half of C15) ─────────────────
        //
        // The fill is generated in the face's OWN plane in world mm and then
        // projected, which is what makes a cube read as three 3D planes. But it
        // also means a grazing face's spacing is COMPRESSED on paper: the tone
        // the ladder asked for is not the tone that lands.
        //
        // The cube proved it. Top face N·L = 0.707, near side N·L = 0.5 — the top
        // is the better-lit face and must be the lighter one. Measured, the top
        // came out D = 0.22 against the side's 0.125: 1.76x DARKER, purely
        // because the top is seen at 22 degrees and its rulings piled up. The cube
        // read side-lit. At a steeper grazing angle the same effect flooded a face
        // to D = 1.000 — solid black, well under the 1.2 x pen floor, and a wet
        // blown-out plot.
        //
        // So measure how much of one mm of in-plane spacing survives to paper —
        // PERPENDICULAR to the ruling, which is the only place a pitch can be
        // read — and divide it back out. The tone ladder then lands in SCREEN
        // space, where the eye reads it, and the plot-safe floor is enforced
        // there too.
        //
        // ROUND 9. Two halves of this were wrong and both flooded the same face.
        // (a) The measure was the LENGTH of one unit across the rulings, not
        //     their perpendicular spacing after the map — see `uvPitchFactor`.
        // (b) Only family A's factor was computed, and family B was then scaled
        //     in the PLANE, so B was compensated with A's foreshortening. The
        //     conversion is now handed to `crossFamilies` as a function of the
        //     family's own angle, and the plot floor is applied per family, in
        //     screen mm, where the floor is stated.
        //
        // Gated on `toneOn`. An UNTONED fill makes no tonal claim — its spacing
        // is the user's Density, read in the face plane, and every existing
        // untoned scene (and every byte-identical golden that pins one) must
        // stay exactly as it was. The defect being fixed is a TONE-ordering
        // defect, so it is corrected where tone is doing the talking.
        //
        // ── A FAMILY WIDER THAN ITS OWN FACET DRAWS NOTHING (ROUND 10) ────────
        //
        // `hatchPolygon` places rulings at `pMin + i·spacing` for
        // `i = 1 … floor(extent / spacing)`. A spacing wider than the facet's own
        // in-plane extent across the rulings therefore yields count = 0: the
        // facet is dropped from the drawing entirely, at whatever tone it was
        // asked for, and no instrument in this workstream could see it because
        // `facets.js` omitted its own sub-window table.
        //
        // Measured on `W-lp-sun45`, nine visible facets carried NO fill, five of
        // them zone L — the CENTRE LIGHT — and the two largest of those are
        // 202.5 mm² at N·L 0.898 and 188.8 mm² at N·L 0.950. This is the same
        // defect §4.4 of the Round 9 scorecard found from the other side (two
        // facets at N·L 0.746 and 0.744 measuring D 0.000 and D 0.163), and it is
        // one half of why the tone ladder does not read as a ladder in the app.
        //
        // Two distinct causes, both landing here:
        //   (a) the TONE asked for a pitch wider than the facet — zone L at a
        //       screen pitch of 15.9 mm on a facet 14 mm across;
        //   (b) `uvPitchFactor` on a near-edge-on facet (k 0.02–0.09) blew a
        //       4.7 mm screen pitch up to a 54–213 mm plane pitch.
        //
        // THE RULE. Draw ONE ruling instead of none — but only when the facet's
        // own width ON PAPER can absorb one ruling inside the zone's composed
        // ceiling. One ruling across a convex facet covers about
        // `pen / widthOnPaper` (its length is ≈ area / width), so the test is
        // exact enough to make without drawing it.
        //
        // The ceiling gate is what keeps this from being a flood, and it is the
        // reason the fix is not simply "lower the k floor". On the 9 mm² sliver
        // `face:21` one ruling lands ≈ 0.20 coverage against zone L's ceiling of
        // 0.0987 — three times over — so that facet stays bare, correctly. On the
        // 202 mm² `face:26` it lands ≈ 0.021 against the same ceiling and is
        // drawn. The ceiling is `Regions.formCeiling`, the same law the curved
        // path has always enforced; until Round 10 the faceted path had no copy
        // of it at all.
        //
        // The budget is composed across families, family A first, so a second
        // direction can only be granted with what family A left — which is §5.3's
        // ruling on the narrow facet stated as arithmetic.
        const perpExtentUV = (deg) => {
          const a = finite(deg, 0) * Math.PI / 180;
          const nx = -Math.sin(a); const ny = Math.cos(a);
          let lo = Infinity; let hi = -Infinity;
          for (let i = 0; i < scaf.uv.length; i++) {
            const p = scaf.uv[i];
            if (!p || !Number.isFinite(p.x) || !Number.isFinite(p.y)) continue;
            const t = p.x * nx + p.y * ny;
            if (t < lo) lo = t;
            if (t > hi) hi = t;
          }
          return (Number.isFinite(lo) && hi > lo) ? hi - lo : 0;
        };
        // Wider than any facet: `hatchPolygon` yields count = 0, i.e. the
        // pre-Round-10 behaviour, for a family the ceiling refuses.
        const DRAW_NOTHING = 1e6;
        const zoneCeil = (Regions && typeof Regions.formCeiling === 'function')
          ? Regions.formCeiling(zone) : 0;
        const crossW = crossWeightFor(zone, glint);
        // ── PASS 1: what is this facet's recipe actually asking for? ──────────
        //
        // `crossFamilies` owns which families exist (the user's crosshatch, the
        // tone-driven cross at +65, the triple pass at +32) and Round 10 must not
        // restate that decision — restating a rule the renderer owns is this
        // workstream's signature bug. So the families are COLLECTED by running
        // `crossFamilies` once with a no-op push and a plane function that asks
        // for a pitch no facet can hold, which makes `hatchPolygon` emit nothing
        // and cost nothing.
        const asks = [];
        if (toneOn) {
          crossFamilies(scaf.uv, baseAngle, spacing, styleParams, crossPass, crossW,
            () => {}, (deg, screenPitch) => { asks.push({ deg, screenPitch }); return DRAW_NOTHING; });
        }
        // ── The plan, in coverage rather than in pitch ────────────────────────
        //
        // §5.3's ruling on the narrow facet is "give it its second direction and
        // the total D must not move", and the second half is the hard half:
        // measured, simply granting `R2-cube`'s `+X` sliver its missing crossed
        // family takes it from 0.155 to 0.206 while its sibling `+Z` sits at
        // 0.183 — which re-breaks the very O20 ordering Round 9 bought. (I
        // predicted 0.201 from `pen / facetWidth` before running it and measured
        // 0.206; the model is good to 2.5 %.)
        //
        // So the direction is paid for out of the CARRIER. Each family's asked-for
        // coverage is `pen / screenPitch`; a family too wide for its own facet is
        // granted exactly one ruling at `pen / widthOnPaper`, and family A's pitch
        // is then widened by whatever that grant overspent, so the composed total
        // is the total the recipe asked for — see the withdrawal note below.

        // W-15c: `zone &&` is load-bearing, not defensive noise — Stage 0
        // (`toneLaw:'none'`) leaves `zone` undefined, and `Regions.formCeiling
        // (undefined)` aliases `formCeiling('M')`, which would let the solo
        // gate fire on Stage 0 too and make it byte-identical to the ladder.
        // Gating on `zone` keeps Stage 0 exactly as it was.
        const soloOrient = toneOn && zone && isSoloOrientation(record);

        const plan = asks.map((q) => {
          const k = uvPitchFactor(scaf, q.deg);
          const screen = Math.max(q.screenPitch, PLOT_FLOOR_MULT_OBJ * penWidth);
          const ext = perpExtentUV(q.deg);
          return {
            k,
            ext,
            plane: screen / k,
            covWant: penWidth / screen,
            covOne: (ext > 0) ? penWidth / Math.max(1e-6, ext * k) : Infinity,
            fits: !(ext > 0) || (screen / k) <= ext,
          };
        });
        plan.forEach((f, i) => {
          // ── A FACET IS RULED, NOT MERELY MARKED (the ceiling's missing twin) ──
          //
          // Round 10 gave this path a copy of `Regions.formCeiling` — the law
          // that says how much ink a zone may carry AT MOST — and nothing that
          // says how little it may carry at all. So a facet could legally come
          // out with one ruling across it, and on the APP DEFAULT it did:
          //
          //   box  face:+Y  40 x 40 mm, zone L   1 ruling   16.3 % bare, gap 12.5 mm
          //   box  face:+X  40 x 40 mm, zone M   2 rulings  19.8 % bare, gap 15.6 mm
          //   plane face:+Y 60 x 60 mm, zone L   1 ruling   77.2 % bare, gap 35.3 mm
          //
          // A stripe or two is not a fill; the facet reads as bare paper with a
          // line on it. The grant below already existed for the count = 0 case
          // ("draw ONE ruling instead of none") — the count is simply wrong. One
          // was never the answer; the answer is whatever the facet's OWN zone
          // ceiling can pay for, up to the point where the facet is ruled.
          //
          // WHY THIS CANNOT FLATTEN THE LADDER. Every grant is bounded above by
          // `zoneCeil / covOne` — the number of rulings the facet's own zone
          // ceiling permits — and the ceilings are ordered F > M > L by
          // construction, so a lighter zone can never be granted its way past a
          // darker one. And the grant only fires on a facet ASKING for fewer
          // than `FACET_MIN_RULINGS`; a facet already ruled is left exactly
          // where Density put it, which is what keeps Density authoritative.
          //
          // Gated on `toneOn` with the rest of the plan machinery, so every
          // untoned golden is byte-identical.
          if (i > 0) return; // carrier only — the §5.3 withdrawal below stands
          if (f.ext > 0 && zoneCeil > 0 && f.covOne > 0 && f.covOne <= zoneCeil) {
            // A GLINT facet gets the SAME floor. §5.5.2 states the cap as
            // "capped, not emptied" — a single ruling across a whole facet is
            // the hole it forbids — and the cap survives the floor because it
            // still sets the PITCH everywhere the facet is wide enough to hold
            // more than the floor. O9 (ink rises as the cone tightens) is read
            // off exactly that and stays green.
            //
            // W-15c: on a SOLO-orientation object (no cross-facet ordering to
            // protect — `soloOrient`, computed above from `isSoloOrientation`)
            // the floor is no longer pinned at the tone-blind constant
            // `FACET_MIN_RULINGS` — it tracks Density directly, still capped
            // by the same zone ceiling `ceilCount`. Every graded object keeps
            // `min(ceilCount, FACET_MIN_RULINGS)` byte-for-byte.
            const ceilCount = Math.floor(zoneCeil / f.covOne);
            const soloDens = soloOrient
              ? Math.round((f.ext / Math.max(1e-6, hatchSpacing(styleParams.fillDensity))) - 0.5)
              : 0;
            // W-38 (F-14b, docs/3d-audit/lane-reports/W-38-plan.md) — the
            // per-style "minimum facet rulings" control. `FACET_MIN_RULINGS`
            // itself is UNCHANGED (still 3, still the solo-path floor): on a
            // SOLO-orientation record (the ground plane, a `plane` primitive)
            // `userFloor` is forced to the constant so the ground stays
            // byte-identical by construction (decision 3's invariant) — do
            // NOT rely on `Math.max(userFloor, soloDens)` alone to make that
            // true, `soloDens` can fall below 3 at the bottom of the Density
            // range. On every graded record the user's `facetMinRulings`
            // (clamped [1,8], default 3 — byte-identical to today at the
            // default) replaces the tone-blind constant, still bounded above
            // by the same zone ceiling `ceilCount`.
            const userFloor = soloOrient
              ? FACET_MIN_RULINGS
              : Math.round(Math.min(8, Math.max(1, finite(styleParams.facetMinRulings, FACET_MIN_RULINGS))));
            const want = Math.min(ceilCount, Math.max(userFloor, soloDens));
            if (want >= 1) {
              // A MAXIMUM PITCH, not a count top-up. `hatchPolygon` rules at
              // `pMin + i*spacing`, so a pitch that merely DIVIDES into the
              // extent puts its last ruling on the facet's own edge, where it
              // has almost no length. Stating the floor as a pitch — ext/(n+0.5),
              // which yields exactly n rulings, inset off both boundaries —
              // makes the granted and ungranted cases agree at equal n. Stating
              // it as "top up the count when it falls short" did not: a facet
              // granted 3 well-placed rulings out-inked the same facet drawing 3
              // of its own with the last one hugging the edge, and the object's
              // total ink then fell as `highlightSensitivity` rose (O9, -0.16 %).
              const target = f.ext / (want + 0.5);
              if (target < f.plane) { f.plane = target; f.fits = true; return; }
            }
          }
          if (f.fits) return;
          // ── §5.3's SECOND DIRECTION IS MEASURED AND NOT LANDED (Round 10) ────
          //
          // (The `i > 0` guard above is this clause.) The grant is restricted to
          // the CARRIER. Granting it to a crossed
          // family as well — with the carrier widened to pay for it, so the
          // composed total is exactly what the recipe asked for — was built,
          // measured, and withdrawn:
          //
          //   R2-cube  face:+X  0.1515 (A) + 0.0303 (B) intended = 0.1818
          //            granted  0.1358 (A) + 0.0460 (B) landed   = 0.1771
          //            sibling  face:+Z, same zone, same recipe  = 0.1699
          //
          // Both faces are aiming at 0.1818 and both fall short by integer ruling
          // counts; `+X` lands CLOSER to the recipe than `+Z` does, and O20's
          // ordering clause then reads that as `+X` out of order by 0.0072 — a
          // quarter of O20's own 0.03 readability bar. The clause cannot
          // adjudicate two facets of one zone whose intended tone is identical.
          // Rather than prescribe a lever that fails its own criterion, the grant
          // stops at the carrier and the finding goes to the reviewer.
          // A family wider than its own facet draws NOTHING — `hatchPolygon`
          // places rulings at `pMin + i*spacing` for `i = 1 … floor(ext/spacing)`.
          // Reaching here means the grant above could NOT pay for even one ruling
          // inside the zone's composed ceiling (`covOne > zoneCeil`, the 9 mm²
          // sliver at three times its ceiling), so the facet stays bare — a
          // decision with arithmetic behind it rather than the residue of a
          // k-floor chosen to keep the arithmetic finite.
          f.plane = DRAW_NOTHING;
        });
        let served = 0;
        const planeFor = toneOn
          ? (deg, screenPitch) => {
            const f = plan[served++];
            return f ? f.plane
              : Math.max(screenPitch, PLOT_FLOOR_MULT_OBJ * penWidth) / uvPitchFactor(scaf, deg);
          }
          : null;
        // The dark side crosses a second family: the ladder tops out at 1.6x
        // gain, so the core shadow is unreachable by spacing alone (§5.0). The
        // weight is the zone's own formInk.cross — a whole family for T, 0.40 of
        // one for F — so the dip between them is a property of the recipe, not
        // of how tightly the carrier happens to run at the limb.
        //
        // ── UNIT D JUDGE FOLLOW-UP v2 — FOOTPRINT-CLIPPED shadow on a FLAT face ──
        //
        // v1 (per-point sampling, re-running spacingBand at each scanline
        // crossing) fixed the uniform-shift defect but only ever produced a
        // diffuse density GRADIENT: hatchRingsEvenOdd's marching scan can only
        // vary spacing ALONG the perpendicular axis, uniformly across a
        // ruling's whole length, so it can never draw a genuinely 2D-bounded
        // patch. Per the coordinator: for a FLAT face, reuse the ground-shadow
        // model instead (a face IS a plane, exactly what the handoff's own
        // "projection is only valid on a plane" caveat allows) — project the
        // OTHER objects' silhouettes onto THIS face's plane along the light,
        // clip to the visible face region, and hatch inside/outside at two
        // different SCALAR pitches, exactly like a ground shadow. The
        // footprint boundary is then a real polygon clip edge, not a fade.
        // Curved receivers are unaffected (still per-point, via SurfaceFill).
        // `plane`/`push` mirror crossFamilies's own locals exactly (that
        // function is bypassed here so family A can be footprint-split).
        // `planeRaw` is the SAME foreshortening conversion (screenPitch /
        // uvPitchFactor) WITHOUT `planeFor`'s memoized Round-10 narrow-facet
        // grant: `planeFor` (built from a single dry-run "ask" per family)
        // ignores whatever screenPitch it is handed once a plan entry exists
        // — it always returns that one memoized `f.plane` regardless of the
        // argument — so calling it with two DIFFERENT screen pitches
        // (outside vs inside) would silently collapse back to ONE identical
        // value (found live: both resolved to the exact same float). The
        // footprint split needs two genuinely different in-plane pitches, so
        // it computes the conversion directly instead.
        const plane = (deg, screenPitch) => (planeFor ? planeFor(deg, screenPitch) : screenPitch);
        const push = (segs) => maybeLink(segs, styleParams).forEach((l) => uvLines.push(l));
        // `record` is omitted at one pre-existing call site (the x-ray
        // back-face fill pass, which never needed it before this fix either)
        // — guard rather than assume every caller supplies it.
        const footprintPolys = record ? buildFaceFootprint(scaf, normalWorld, record.id) : null;
        // Set by the footprint branch: lets the crossed families split the same way.
        let footprintCtx = null;
        if (footprintPolys && footprintPolys.length) {
          // OUTSIDE the footprint: the exact unsplit pass. `plane(...)` is called once
          // (it consumes the narrow-facet plan entry, exactly like the Receive Off
          // path, so the cross passes below keep their grant), the full face is ruled
          // with hatchPolygon at that pitch, and each ruling is clipped to the part
          // outside every footprint ring. Rulings that miss the footprint stay
          // untouched, so outside the shadow ON is identical to OFF.
          const planeA = plane(baseAngle, spacing);
          const outsidePitch = Math.max(hatchFloorFor(styleParams.fillDensity), planeA);
          // hatchRingsEvenOdd over [face, ...footprints] rules the face on the same
          // grid hatchPolygon would (same extent, same pitch) minus the footprints, and
          // remembers that grid so the inside rulings below stay phase-locked to it.
          const outsideRings = [asCCW(scaf.uv)].concat(...footprintPolys);
          maybeLink(Shadows.hatchRingsEvenOdd(outsideRings, baseAngle, outsidePitch), styleParams)
            .forEach((l) => uvLines.push(l));
          footprintCtx = { outsideRings, insideRatios: [] };
          // A directional hard shadow is BINARY — every point inside it shares
          // the same occluded intensity, so ONE sample (the footprint's own
          // centroid, world-mapped via scaf.toWorld) gives the exact shadowed
          // spacing; `perPointGrade` (true) bypasses recordBands' per-FACE rank
          // cache, which would otherwise silently override this single sample
          // with the unshadowed centroid value (see v1's second bug).
          //
          // W-30c (F2b, R3) — for a NON-CONVEX caster (a torus, say) the
          // footprint's own centroid can land in the caster's real geometric
          // hole. `pointInShadow` there correctly reports "not occluded" (it
          // ray-casts the real mesh, not the polygon), so the naive centroid
          // sample would silently read the UNSHADOWED spacing. Fix: if the
          // centroid isn't actually occluded, search for a point that IS.
          //
          // W-30d (F2a) — `fp` is now a GROUP: the caster's outer ring plus
          // any hole rings `Shadows.footprintRings` found (R2's actual fix —
          // the group, not just the outer wrap, is what
          // `Shadows.hatchRingsEvenOdd` below hatches, so the hole now
          // genuinely re-opens in the INSIDE pass too, not only the outside
          // one).
          //
          // W-30d (thin-torus blank-void fix, W-30c-review.md secretary flag
          // 1) — `firstOccludedSample` walks every ring's own vertices
          // (outer AND any hole rings) at a GRADED series of fractions toward
          // the group centroid, not one fixed 0.9. F2b's original single
          // fraction is a fixed FRACTION OF THE RADIUS, not a fixed absolute
          // step, so for a torus whose solid annulus band is thin relative to
          // its own ring radius (a large ring, a thin tube), 0.9 can jump
          // clean over the whole band and land back in the hole on the OTHER
          // side too — reporting "no occluded sample anywhere" and leaving a
          // genuine shadow blank instead of the correct (if imprecise, R2
          // pre-dates this) annular one. Measured on a razor-thin rig (torus
          // sx=180/sy=3/sz=180, tube radius floor-clamped to 1mm against a
          // 135mm ring radius — see scene3d-shadow-footprint-torus-thin-
          // blank.test.js): a single 0.9 fraction gives ratio ~1.05 (blank);
          // the graded series below gives ~2.10 (visible). The already-
          // working sy=12 rig (W-30c's own) is unaffected either way, since
          // its band is wide enough for 0.9 alone to already land inside it.
          // No genuinely shadowed sample found anywhere → emit no inside pass
          // (never regresses to drawing the region as unshadowed; today's
          // behavior for every convex caster is untouched, since its own
          // centroid is already occluded and the `!shadowFn(...)` branch
          // below never triggers).
          const INWARD_FRACTIONS = [0.99, 0.97, 0.94, 0.9, 0.85, 0.78, 0.7, 0.6, 0.5, 0.35, 0.2];
          const firstOccludedSample = (group, icx, icy, fpLight) => {
            for (let g = 0; g < group.length; g++) {
              const ring = group[g];
              for (let i = 0; i < ring.length; i++) {
                const vx = ring[i].x; const vy = ring[i].y;
                for (let f = 0; f < INWARD_FRACTIONS.length; f++) {
                  const t = INWARD_FRACTIONS[f];
                  const mx = vx * t + icx * (1 - t);
                  const my = vy * t + icy * (1 - t);
                  const wp = scaf.toWorld({ x: mx, y: my });
                  if (wp && shadowFn(wp, fpLight)) return wp;
                }
              }
            }
            return null;
          };
          footprintPolys.forEach((group) => {
            const fpLight = group.light || light;
            const outer = group[0];
            let cx = 0; let cy = 0;
            outer.forEach((pt) => { cx += pt.x; cy += pt.y; });
            cx /= outer.length; cy /= outer.length;
            let sampleWorld = scaf.toWorld({ x: cx, y: cy });
            if (typeof shadowFn === 'function' && !shadowFn(sampleWorld, fpLight)) {
              sampleWorld = firstOccludedSample(group, cx, cy, fpLight);
            }
            // No sample here is actually shadowed (or the light never reaches it): the
            // footprint was carved out of the outside pass, so re-rule it at the LIT
            // pitch (phase-locked) rather than leave a blank patch.
            const ruleLit = () => {
              maybeLink(Shadows.hatchRingsEvenOdd(group, baseAngle, outsidePitch), styleParams)
                .forEach((l) => uvLines.push(l));
              footprintCtx.insideRatios.push({ group, factor: 1 });
            };
            if (!sampleWorld) { ruleLit(); return; }
            // A light that does not actually reach this sample (outside a spot cone, out
            // of range) leaves nothing to darken: no inside pass for that group.
            const litAt = clamp(finite(Regions.combinedIntensity(normalWorld, sampleWorld, activeLights), 0), 0, 1);
            const shadAt = clamp(finite(intensityFn(normalWorld, sampleWorld), 0), 0, 1);
            if (!(shadAt < litAt - 1e-6)) { ruleLit(); return; }
            // INSIDE: the same grader, fed the shadowed tone. The face's graded band
            // drops by at least one rung (never below the darkest), and the pitch is
            // the unsplit pitch scaled by the grader's own spacing ratio, so the
            // narrow-facet grant carries over and a shadow on a bright face always reads.
            const baseGraded = recordBands(record);
            const nBands = toneBandCount();
            const baseBand = (baseGraded && baseGraded.has(face)) ? baseGraded.get(face)
              : Regions.band(shapeIntensity(Regions.combinedIntensity(normalWorld, worldPoint, activeLights), worldPoint), p.tone);
            const shadowedBand = Regions.band(clamp(finite(intensityFn(normalWorld, sampleWorld), 0), 0, 1), p.tone);
            const insideBand = clamp(Math.min(baseBand - 1, shadowedBand), 0, nBands - 1);
            const insideSpacing = spacingBand(normalWorld, styleParams, sampleWorld, face, record, hlOpts, true, false, insideBand).spacing;
            const ratio = clamp(insideSpacing / Math.max(SPACING_EPS, spacing), SHADOW_RATIO_MIN, 1);
            // A small shadow on a sparse bright face must still be RULED (the same idea as
            // the narrow-facet grant): pitch at most extent / SHADOW_MIN_RULINGS (about 6
            // rulings across it), never lighter than the unsplit pitch and never finer
            // than the plot floor.
            const groupExt = perpExtentOfRing(group[0], baseAngle);
            const ruled = groupExt > 0 ? groupExt / SHADOW_MIN_RULINGS : planeA;
            const insidePlane = Math.max(hatchFloorFor(styleParams.fillDensity), Math.min(planeA, planeA * ratio, ruled));
            footprintCtx.insideRatios.push({ group, factor: insidePlane / Math.max(SPACING_EPS, planeA) });
            maybeLink(Shadows.hatchRingsEvenOdd(group, baseAngle, insidePlane), styleParams)
              .forEach((l) => uvLines.push(l));
          });
        } else {
          push(hatchPolygon(scaf.uv, { angleDeg: baseAngle, spacing: plane(baseAngle, spacing), minSpacing: hatchFloorFor(styleParams.fillDensity) }));
        }
        // Family B (crosshatch's own cross-pass / the tone-driven second direction) is
        // split by the same footprint via pushFamily below.
        // A crossed family: the plain hatchPolygon pass, or - when a shadow footprint
        // lands on this face - the same lattice with the footprint carved out and each
        // footprint re-ruled at that group's shadowed pitch (same split as family A).
        let crossSeq = 0; /* w2-scene3d: crossing families carry hfam so the pass stack can split them from the primary hatch */
        const pushFamily = (deg, planeVal, floor) => {
          const mark0 = uvLines.length; const famId = ++crossSeq;
          pushFamilyRaw(deg, planeVal, floor);
          for (let q = mark0; q < uvLines.length; q++) if (uvLines[q] && typeof uvLines[q] === 'object') uvLines[q].hfam = famId;
        };
        const pushFamilyRaw = (deg, planeVal, floor) => {
          if (!footprintCtx) {
            push(hatchPolygon(scaf.uv, { angleDeg: deg, spacing: planeVal, minSpacing: floor }));
            return;
          }
          const fl = Number.isFinite(floor) ? Math.max(0, floor) : 1;
          const pitch = Math.max(fl, planeVal);
          maybeLink(Shadows.hatchRingsEvenOdd(footprintCtx.outsideRings, deg, pitch), styleParams)
            .forEach((l) => uvLines.push(l));
          footprintCtx.insideRatios.forEach(({ group, factor }) => {
            maybeLink(Shadows.hatchRingsEvenOdd(group, deg, Math.max(fl, pitch * factor)), styleParams)
              .forEach((l) => uvLines.push(l));
          });
        };
        const wCross = clamp(finite(crossW, 0), 0, 1);
        if (crossPass) {
          const delta = clamp(finite(styleParams.crossAngleDelta, 90), 10, 170);
          const ratio = clamp(finite(styleParams.crossDensityRatio, 1), 0.25, 2);
          pushFamily(baseAngle + delta, plane(baseAngle + delta, spacing * ratio), undefined);
          if (styleParams.tripleHatch === true && wCross >= 1) {
            pushFamily(baseAngle + CROSS_OBJ_DEG_C, plane(baseAngle + CROSS_OBJ_DEG_C, spacing * ratio), undefined);
          }
        } else if (wCross > 0) {
          pushFamily(baseAngle + CROSS_OBJ_DEG_B, plane(baseAngle + CROSS_OBJ_DEG_B, spacing / wCross), crossFloorFor(styleParams.fillDensity));
        }
        return uvLines.map((line) => { const o = line.map(scaf.toScreen); if (line.hfam > 0) o.hfam = line.hfam; return o; }); /* w2-scene3d */
      };

      // Deterministic screen hash (mirrors SurfaceFill.sfHash) for the light-driven
      // per-sample drop dither. Same quantized point → same value, no RNG.
      const ldHash = (a, b) => {
        let h = ((a | 0) * 73856093) ^ ((b | 0) * 19349663);
        h ^= G3.SEED.salt; // Scene Seed — 0 for a legacy layer ⇒ identity
        h ^= h >>> 13; h = Math.imul(h, 1274126177); h ^= h >>> 16;
        return (h >>> 0) / 4294967296;
      };

      // ── sparse / stippleOut on a GLINT FACET (§5.4 #3, O14) ──────────────────
      //
      // The faceted path used to implement both by scaling the facet's Density
      // down, which made them the SAME drawing — a slightly thinner hatch — and
      // is the collapse O14 measured. They are two different marks, and the
      // curved fill already distinguishes them:
      //
      //   sparse     — keep every Nth RULING (a thinner grating; the surviving
      //                lines stay whole).
      //   stippleOut — thin the ruling itself, per sample, with a keep
      //                probability that RISES with shade, so the ink dissolves
      //                toward the glint and re-forms away from it.
      //
      // Both are deterministic (the same quantized screen point always gives the
      // same hash) and both operate on the SCREEN-space lines, which is the same
      // space SurfaceFill's per-sample dither works in.
      const sparseStepFor = (density) => Math.max(1, Math.round(100 / clamp(finite(density, 25), 1, 100)));
      const STIPPLE_STEP_MM = 2.5;
      const stippleOutLines = (lines, density, shade) => {
        const keepProb = clamp((clamp(finite(density, 25), 1, 100) / 100) * (0.3 + shade * 2), 0, 1);
        const out = [];
        lines.forEach((line) => {
          let run = [];
          let lastDir = null;
          let lastStep = STIPPLE_STEP_MM;
          const flush = () => {
            // A LONE surviving sample is still a stipple mark. Requiring two in a
            // row erased the treatment outright on small facets — a low-poly
            // sphere's glint facets carry only a few short rulings, so every mark
            // (and with it the whole highlight channel and its pen) vanished.
            if (run.length === 1 && lastDir) {
              const h = lastStep * 0.4;
              out.push([
                { x: run[0].x - lastDir.x * h, y: run[0].y - lastDir.y * h },
                { x: run[0].x + lastDir.x * h, y: run[0].y + lastDir.y * h },
              ]);
            } else if (run.length >= 2) out.push(run);
            run = [];
          };
          for (let seg = 0; seg + 1 < line.length; seg++) {
            const a = line[seg]; const b = line[seg + 1];
            const dx = b.x - a.x; const dy = b.y - a.y;
            const len = Math.hypot(dx, dy) || 1e-6;
            const steps = Math.max(1, Math.round(len / STIPPLE_STEP_MM));
            lastDir = { x: dx / len, y: dy / len };
            lastStep = len / steps;
            for (let s = seg === 0 ? 0 : 1; s <= steps; s++) {
              const tt = s / steps;
              const pt = { x: a.x + dx * tt, y: a.y + dy * tt };
              if (ldHash(Math.round(pt.x * 4), Math.round(pt.y * 4)) < keepProb) run.push(pt);
              else flush();
            }
          }
          flush();
        });
        return out;
      };

      // ── A FACE IS A CHART. The planar substrate the tone laws run on ────────
      //
      // The laws in `surface-fill.js` / `surface-fill-mono.js` are written
      // against a PARAMETRIC CHART: they sample `(a, b)` and are handed a
      // position, a normal, an intensity and the local screen pitch. A flat face
      // has no such chart — but `faceUVScaffold` already gives it the exact
      // planar parameterisation one would synthesise: an in-plane (u, v) frame
      // in world millimetres, anchored to a world axis (so adjacent facets carry
      // comparable rulings), with a uv→world and a uv→screen map. Wrapping that
      // frame in `SurfaceFillMono.emit`'s substrate contract — the same
      // `{ sampleAt, pushRun, penWidth, inkWidth, floorPitch, litMaxPitch,
      // minMarkMM, hash, angleDeg }` object `buildObject` builds for a sphere —
      // runs the mono laws' real implementations on faceted geometry with no
      // faceted variant of any law existing anywhere.
      //
      // THE DOMAIN IS THE FACE'S OWN uv BOX, PADDED. Two things follow from the
      // padding and both are load-bearing:
      //
      //   (1) `makeCtx` treats `b` as PERIODIC — right for a chart whose second
      //       coordinate is a wind, wrong for a planar patch. A law stepping off
      //       the right edge would wrap to the left one and keep drawing a
      //       single stroke straight across the face. With the face's polygon
      //       strictly INSIDE the domain, a wrapped `b` lands in the pad, fails
      //       the polygon test and reads as off-surface — which is what the edge
      //       of a face is.
      //   (2) `sampleAt` returning null outside the face polygon is the ONLY
      //       silhouette guard the substrate needs: `emitPts` / `emitScr` bisect
      //       the crossing back onto the boundary, exactly as they do at a
      //       sphere's limb. Marks outside the face are impossible by
      //       construction, not by a post-clip.
      //
      // COST, AND WHY THE CAP IS ALSO THE RIGHT VISUAL CALL. A mono law owns one
      // chart and budgets itself for a whole object — `voronoiWeb` throws a
      // fixed 26 000 darts, `mazeFill` walks a spanning tree, `turingStripe`
      // runs a reaction — so the work does NOT shrink with the patch. Measured
      // on the shadow-anatomy fixture at the shipped 0.3 mm pen: one chart-
      // wrapped sphere costs 3.5 s (mazeFill) to 13.1 s (turingStripe), and one
      // BOX FACE costs about the same, so the faceted path pays that per front
      // face. A geodesic solid with 40 front faces would therefore cost minutes.
      //
      // It would also look wrong. This file already refuses to hatch a fine
      // tessellation per face ("faces too small to hatch individually") and
      // routes it through the continuous region pass instead; forty independent
      // mazes, one per triangle, is that same defect in a louder form. So the
      // cap is stated on FRONT faces — the ones that would actually be filled —
      // and a record above it draws the ordinary faceted hatch, unchanged.
      // Every platonic solid, every box and every plane sits below it.
      const MONO_MAX_FRONT_FACES = 12;
      // `surface-fill.js` states these three as INK_SPREAD 0.12, PLOT_FLOOR_PEN
      // 2.2 and LIT_MAX_PITCH_PEN 12. They are the envelope a law's own tone map
      // interpolates between, so the faceted substrate must hand over the same
      // numbers or the same law would land on a different ramp on the two paths.
      const MONO_INK_SPREAD = 0.12;
      const MONO_PLOT_FLOOR_PEN = (Vectura.Scene3D && Vectura.Scene3D.Regions && Vectura.Scene3D.Regions.PLOT_FLOOR_PEN) || 2.2;
      // Tone model v2 has its own, lower plot floor (config SCENE3D_SURFACE_LOCK.V2.FLOOR_PEN; owner decision "go darker").
      const MONO_V2_PLOT_FLOOR_PEN = (() => { const v = ((Vectura.SCENE3D_SURFACE_LOCK || {}).V2 || {}).FLOOR_PEN; return Number.isFinite(v) && v > 1 ? v : 1.4; })();
      const monoLitMaxPitch = () => {
        const R = Vectura.Scene3D && Vectura.Scene3D.Regions;
        const pen = (R && Number.isFinite(R.LIT_MAX_PITCH_PEN)) ? R.LIT_MAX_PITCH_PEN : 12;
        return pen * penWidth;
      };
      const uvInPoly = (poly, x, y) => {
        let inside = false;
        for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
          const a = poly[i]; const b = poly[j];
          if (!a || !b) continue;
          if ((a.y > y) !== (b.y > y)
            && x < ((b.x - a.x) * (y - a.y)) / ((b.y - a.y) || 1e-12) + a.x) inside = !inside;
        }
        return inside;
      };
      // Returns SCREEN polylines for this face under the asked mono law, or null
      // when the law is not one this path can run — in which case the caller
      // draws the ordinary faceted hatch, unchanged, exactly as before.
      const faceMonoLines = (face, styleParams, normalWorld, mapper, record) => {
        const M = MonoFill();
        const algo = facetedToneLaw(styleParams);
        if (!algo || !M || typeof M.isMono !== 'function' || typeof M.emit !== 'function') return null;
        if (!M.isMono(algo)) return null;
        // Tone off / a draft frame / no lighting to read: the law has nothing to
        // shade with, and a live drag must stay on the cheap hatch.
        if (!toneOn || draft || typeof intensityFn !== 'function') return null;
        if (mapper !== 'hatch' && mapper !== 'crosshatch') return null;
        if (record && Array.isArray(record.faces)) {
          let front = 0;
          for (let i = 0; i < record.faces.length; i++) if (record.faces[i] && record.faces[i].front) front += 1;
          if (front > MONO_MAX_FRONT_FACES) return null;
        }
        const scaf = faceUVScaffold(face, normalWorld);
        if (!scaf || !Array.isArray(scaf.uv) || scaf.uv.length < 3) return null;
        let uLo = Infinity; let uHi = -Infinity; let vLo = Infinity; let vHi = -Infinity;
        for (let i = 0; i < scaf.uv.length; i++) {
          const pt = scaf.uv[i];
          if (!pt || !Number.isFinite(pt.x) || !Number.isFinite(pt.y)) continue;
          if (pt.x < uLo) uLo = pt.x;
          if (pt.x > uHi) uHi = pt.x;
          if (pt.y < vLo) vLo = pt.y;
          if (pt.y > vHi) vHi = pt.y;
        }
        if (!(uHi - uLo > 1e-6) || !(vHi - vLo > 1e-6)) return null;
        const PAD = 0.10;
        const u0 = uLo - (uHi - uLo) * PAD; const uSpan = (uHi - uLo) * (1 + 2 * PAD);
        const v0 = vLo - (vHi - vLo) * PAD; const vSpan = (vHi - vLo) * (1 + 2 * PAD);
        const uvAt = (a, b) => ({ x: u0 + a * uSpan, y: v0 + b * vSpan });
        const scrAt = (a, b) => scene.projectWorld(scaf.toWorld(uvAt(a, b)));
        // `nz` is the camera-space normal's z — the "how close to the contour is
        // this sample" measure. On a flat face it is CONSTANT, which is the whole
        // point: a facet has no limb of its own, and the laws that taper at one
        // correctly do nothing here.
        const camNz = (() => {
          if (!G3 || typeof G3.rotatePoint !== 'function' || !scene || !scene.camera) return 1;
          const n = G3.rotatePoint(normalWorld, scene.camera);
          return (n && Number.isFinite(n.z)) ? n.z : 1;
        })();
        const EPSP = 1 / 4096;
        const sampleAt = (a, b) => {
          if (!(a >= 0 && a <= 1) || !(b >= 0 && b <= 1)) return null;
          const uv = uvAt(a, b);
          if (!uvInPoly(scaf.uv, uv.x, uv.y)) return null;
          const world = scaf.toWorld(uv);
          const scr = scene.projectWorld(world);
          if (!scr || !Number.isFinite(scr.x) || !Number.isFinite(scr.y)) return null;
          // The screen derivatives are PUBLISHED, not left to be measured.
          // `makeCtx.frame` falls back to two extra `sampleAt` calls, and within
          // one step of a face edge those land outside the polygon and return
          // null — which would strand every law along the whole boundary. They
          // are lazy (getters) because the 9 312-point lattice pass reads only
          // x / y / I / nz and would otherwise pay for them 9 312 times.
          const aFwd = a + EPSP <= 1; const bFwd = b + EPSP <= 1;
          return {
            x: scr.x, y: scr.y, z: scr.z,
            front: true,
            nz: camNz,
            I: clamp(finite(intensityFn(normalWorld, world), 0), 0, 1),
            ...(poseV2 ? { L: clamp(finite(intensityFn(normalWorld, world), 0), 0, 1) } : {}),
            S: poseV2
              ? clamp(finite(Regions.shade(normalWorld, world, activeLights, v2LightCtx()).S, 0), 0, 1)
              : ((typeof specularFn === 'function')
                ? clamp(finite(specularFn(normalWorld, world), 0), 0, 1) : 0),
            wN: normalWorld,
            world,
            get dA() {
              const s = scrAt(aFwd ? a + EPSP : a - EPSP, b);
              if (!s || !Number.isFinite(s.x)) return null;
              const g = aFwd ? 1 : -1;
              return { x: ((s.x - scr.x) / EPSP) * g, y: ((s.y - scr.y) / EPSP) * g };
            },
            get dB() {
              const s = scrAt(a, bFwd ? b + EPSP : b - EPSP);
              if (!s || !Number.isFinite(s.x)) return null;
              const g = bFwd ? 1 : -1;
              return { x: ((s.x - scr.x) / EPSP) * g, y: ((s.y - scr.y) / EPSP) * g };
            },
          };
        };
        // The law's base direction, stated on PAPER. The mono laws rotate in
        // screen space (`C.rot = o.angleDeg + deg`), so handing them the raw
        // in-plane angle would let a grazing face's fill run visibly off the
        // direction every other family on that face uses. Project the in-plane
        // direction and measure it where it lands.
        const userAngle = finite(styleParams.fillAngle, 45);
        const baseAngle = refAngleInUV(styleParams.angleRef, scaf) + userAngle;
        const screenAngleDeg = (() => {
          const r = baseAngle * Math.PI / 180;
          const L = Math.max(uSpan, vSpan) * 0.2;
          const c = uvAt(0.5, 0.5);
          const p0 = scene.projectWorld(scaf.toWorld(c));
          const p1 = scene.projectWorld(scaf.toWorld({ x: c.x + Math.cos(r) * L, y: c.y + Math.sin(r) * L }));
          if (!p0 || !p1 || !Number.isFinite(p0.x) || !Number.isFinite(p1.x)) return baseAngle;
          return Math.atan2(p1.y - p0.y, p1.x - p0.x) * 180 / Math.PI;
        })();
        const out = [];
        const sb = spacingBand(normalWorld, styleParams, faceWorldCentroid(face), face, record, null);
        // F5 law draft: same pen scale and substrate coarsening as the curved path.
        const monoPen = lawDraft ? penWidth * MONO_DRAFT_PEN_SCALE : penWidth;
        let handled = false;
        try {
          handled = M.emit({
            algo,
            back: false,
            count: 0,
            mapper: mapper === 'crosshatch' ? 'crosshatch' : 'hatch',
            sampleAt,
            pushRun: (run) => {
              if (Array.isArray(run) && run.length >= 2) out.push(run.map((pt) => ({ x: pt.x, y: pt.y })));
            },
            penWidth: monoPen,
            substrateDraft: lawDraft ? MONO_DRAFT_SUBSTRATE : null,
            inkWidth: monoPen * (1 + MONO_INK_SPREAD),
            floorPitch: (poseV2 ? MONO_V2_PLOT_FLOOR_PEN : MONO_PLOT_FLOOR_PEN) * monoPen,
            // What the facet's own ladder rung asked for, so Density and the
            // tone band still set the scale the law works at.
            masterPitch: Math.max(monoPen, finite(sb.spacing, hatchSpacing(styleParams.fillDensity))),
            litMaxPitch: monoLitMaxPitch(),
            targetArea: null,
            // Never below the structural emission floor this file has carried
            // since Phase 1 — a sub-pen-width fragment is a pen-down dot, not a
            // mark, on the faceted path exactly as on the curved one.
            minMarkMM: Math.max(MIN_RUN_MM, 2 * monoPen),
            hash: ldHash,
            angleDeg: screenAngleDeg,
            densityScale: monoDensityScale(monoDensityOf(styleParams), isToneV2(p)),
            ...(poseV2 ? { toneModel: 'v2', light: v2LightCtx() } : {}),
            // A lone face (a plane / one-face record) is lit evenly: the law caps its tone under the paper band and takes no glint keep.
            // A plane carries a back face too (two-sided, A2), so it is matched by primitive, not only by face count.
            ...(poseV2 && record && (record.primitive === 'plane'
              || (Array.isArray(record.faces) && record.faces.length === 1)) ? { loneFace: true } : {}),
            crossDelta: finite(styleParams.crossAngleDelta, 90),
            stripeAlign: styleParams.stripeAlign,
            chainMarks: styleParams.chainMarks,
            patternMaturity: styleParams.patternMaturity,
            stripeScale: styleParams.stripeScale,
            // etfKang: the object-locked wrap axis (the Wrap origin pad), rotated by the object's own transform.
            ...(algo === 'etfKang' ? { wrapAxis: M.wrapAxisWorld(
              Vectura.SCENE_FILL_CONTROLS && Vectura.SCENE_FILL_CONTROLS.read(styleParams, 'wrapOriginX'),
              Vectura.SCENE_FILL_CONTROLS && Vectura.SCENE_FILL_CONTROLS.read(styleParams, 'wrapOriginY'),
              (objById.get(record.id) || {}).transform, Scene.applyObjectTransform) } : {}),
          });
        } catch (e) {
          return null; // a law that throws must not take the facet with it
        }
        // `emit` returns true for a law it knows even when the substrate was too
        // small to draw on. An empty result falls back rather than leaving the
        // facet bare — a blank face is the one failure mode this cannot tell
        // apart from a law that legitimately drew nothing.
        return (handled && out.length) ? out : null;
      };

      // I8 — LIGHT-DRIVEN faceted fill. The base tone hatch (dark=dense) still
      // runs; on top of it the actual per-sample specular term S carves the lit
      // glint. Because a POSITIONAL light's direction varies across a flat face,
      // S>0 clusters near the light-facing corner and SPANS the two adjacent
      // faces (the semicircular highlight) — NOT the per-face-uniform band the
      // perFace path uses. Sensitivity stages the drop: 1 = binary (the whole
      // region treated uniformly), N = a gradient (brightest = blankest).
      // Returns { base:[screenLines], hl:[screenLines] } or null (no scaffold →
      // caller uses the plain faceHatchLines path). Deterministic.
      const faceLightDrivenLines = (face, styleParams, normalWorld, crossPass, hlCfg) => {
        if (draft || !specularFn) return null;
        const angleRef = styleParams.angleRef === 'worldUp' ? 'worldUp' : (styleParams.angleRef === 'light' ? 'light' : 'face');
        const scaf = faceUVScaffold(face, normalWorld);
        if (!scaf) return null;
        const worldPoint = faceWorldCentroid(face);
        const { spacing, bandIdx } = spacingBand(normalWorld, styleParams, worldPoint);
        const userAngle = finite(styleParams.fillAngle, 45);
        const baseAngle = refAngleInUV(angleRef, scaf) + userAngle;
        const uvLines = [];
        // lightDriven places the glint per SAMPLE, so it has no face zone to
        // read; the darkest band buys the same whole second family T does.
        crossFamilies(scaf.uv, baseAngle, spacing, styleParams, crossPass, bandIdx === 0 ? 1 : 0,
          (segs) => uvLines.push(...segs), undefined, hatchFloorFor(styleParams.fillDensity));
        const SREG = 0.025;
        const N = hlCfg.sensitivity;
        const treat = hlCfg.treatment;
        const routeHL = treat === 'dashed' || treat === 'dotted';
        // O15 — `sparse` and `stippleOut` used to fall into the `blank` arm
        // below, so switching highlightMode to lightDriven silently turned a
        // sparse or stippled highlight into a hole. They now thin ON the
        // highlight channel here, exactly as they do under perFace (and exactly
        // as SurfaceFill already does on the curved path).
        const thinHL = treat === 'sparse' || treat === 'stippleOut';
        const sparseStep = sparseStepFor(hlCfg.density);
        const shade = clamp(1 - finite(intensityFn ? intensityFn(normalWorld, worldPoint) : 0, 0), 0, 1);
        const stippleKeep = clamp((clamp(finite(hlCfg.density, 25), 1, 100) / 100) * (0.3 + shade * 2), 0, 1);
        const STEP_MM = 2.5;                         // resample so S varies smoothly across a big face
        const base = []; const hl = [];
        uvLines.forEach((line, lineIndex) => {
          const lineKept = lineIndex % sparseStep === 0;
          let baseRun = []; let hlRun = [];
          const flushBase = () => { if (baseRun.length >= 2) base.push(baseRun); baseRun = []; };
          const flushHL = () => { if (hlRun.length >= 2) hl.push(hlRun); hlRun = []; };
          for (let seg = 0; seg + 1 < line.length; seg++) {
            const a = line[seg]; const b = line[seg + 1];
            const dx = b.x - a.x; const dy = b.y - a.y;
            const len = Math.hypot(dx, dy) || 1e-6;
            const steps = Math.max(1, Math.round(len / STEP_MM));
            for (let s = seg === 0 ? 0 : 1; s <= steps; s++) {
              const tt = s / steps;
              const uv = { x: a.x + dx * tt, y: a.y + dy * tt };
              const wp = scaf.toWorld(uv);
              const S = specularFn(normalWorld, wp);
              const st = Regions.highlightStage(S, N, SREG);
              const scr = scaf.toScreen(uv);
              if (!st.inRegion) { flushHL(); baseRun.push({ x: scr.x, y: scr.y }); continue; }
              // In the glint: `openness` is the per-sample treatment strength
              // (brightest → ~1). A TREATED sample is rerouted (keep/dashed/dotted
              // → highlight channel) or blanked (blank/sparse → bare paper); an
              // UNTREATED sample stays on the normal base run. sensitivity 1 →
              // openness 1 → whole region treated (binary); N → graded.
              const treated = ldHash(Math.round(scr.x * 4), Math.round(scr.y * 4)) < st.openness;
              if (routeHL) {
                if (treated) { flushBase(); hlRun.push({ x: scr.x, y: scr.y }); }
                else { flushHL(); baseRun.push({ x: scr.x, y: scr.y }); }
              } else if (thinHL) {
                // Untreated samples stay on the base run; treated ones survive
                // only on the HIGHLIGHT channel, sparse by ruling and stippleOut
                // by a shade-weighted per-sample probability.
                if (!treated) { flushHL(); baseRun.push({ x: scr.x, y: scr.y }); }
                else if (treat === 'sparse'
                  ? lineKept
                  : ldHash(Math.round(scr.x * 4) ^ 0x5f3a, Math.round(scr.y * 4)) < stippleKeep) {
                  flushBase(); hlRun.push({ x: scr.x, y: scr.y });
                } else { flushBase(); flushHL(); }
              } else if (treated) { flushBase(); flushHL(); }        // blank glint
              else { flushHL(); baseRun.push({ x: scr.x, y: scr.y }); }
            }
          }
          flushBase(); flushHL();
        });
        return { base, hl };
      };

      // Region fill (contour/spiral/stipple) for a flat face — generated IN THE
      // FACE PLANE (true surface mm) then projected, so density matches hatch and
      // the fill foreshortens with the face. Falls back to a screen-space fill
      // when there is no plane scaffold.
      // True-spiral (Phase 3) controls read off style.params, passed to
      // Mappers.regionFill('spiral', …). pitch omitted ⇒ density-derived spacing;
      // eccentricity omitted ⇒ auto-fit the region aspect.
      const spiralOptsFrom = (styleParams) => ({
        pitch: Number.isFinite(styleParams.spiralPitch) ? styleParams.spiralPitch : undefined,
        center: styleParams.spiralCenter === 'bboxCenter' ? 'bboxCenter' : 'centroid',
        offset: finite(styleParams.spiralAngleOffset, 0),
        axisSnap: styleParams.axisSnap === true,
        eccentricity: Number.isFinite(styleParams.spiralEccentricity) ? styleParams.spiralEccentricity : undefined,
      });

      // Stipple mark options (Phase 2) read off style.params. Absent keys keep
      // the legacy circle / derived radius / 0.7 jitter — a no-op default.
      const stippleOptsFrom = (styleParams) => ({
        dotShape: styleParams.dotShape,
        dotAngle: finite(styleParams.dotAngle, 0),
        stippleJitter: styleParams.stippleJitter,
        ...(Number.isFinite(styleParams.dotSize) ? { dotRadius: clamp(styleParams.dotSize, 0.1, 3) } : {}),
      });

      const faceRegionLines = (face, mapper, normalWorld, styleParams) => {
        if (!Mappers || typeof Mappers.regionFill !== 'function') return [];
        // Region fills (rings/dots/spiral) read the Density slider directly
        // (1–14mm) — NOT the tone spacing, which floors near the pen width for
        // line coverage and would pack thousands of rings/dots. Tone-driven
        // region density is a later refinement.
        const spacing = regionSpacingFor(mapper, styleParams);
        const opts = mapper === 'spiral'
          ? { spacing, ...spiralOptsFrom(styleParams) }
          : mapper === 'stipple'
            ? { spacing, ...stippleOptsFrom(styleParams) }
            : { spacing };
        const scaf = faceUVScaffold(face, normalWorld);
        // Faceted faces are always a flat clip — a genuine spiral in the face
        // plane, projected so it foreshortens with the face.
        if (!scaf) return Mappers.regionFill(mapper, [face.polygon], opts) || [];
        const uvLines = Mappers.regionFill(mapper, [scaf.uv], opts) || [];
        return uvLines.map((line) => line.map(scaf.toScreen));
      };

      // Emit chokepoint — the single home for the shared stroke treatment
      // (line type / wobble / overstroke, Phase 1.1). `tr` is a descriptor from
      // strokeTreatment(style.params); a call site with nothing to apply passes
      // NO_STROKE_TREATMENT. Draft frames keep the (free) dash but skip the
      // geometry-mutating wobble/overstroke so live drags stay responsive.
      // `opts.forceHidden` routes EVERY run (even geometrically-visible ones)
      // through the occluded/dashed branch — this is how x-ray back-face FILLS
      // are emitted (the far surface reads as dashed "seen-through" lines), a
      // generalization of the hiddenTreatment==='dash' edge branch to fills.
      // U5 (R3-7) — Highlight "Burst" and Emissive "halo: burst" are ONE radial-ray
      // emitter: N rays from radius rIn to rOut about (cx, cy) at depth z, each
      // clipped against the occluders. The radii stay per-caller constants, so both
      // callers draw exactly what they drew when each had its own loop.
      function emitRadialRays(clipperRef, ctx, meta, hiddenTreatment, cx, cy, rIn, rOut, N, z) {
        for (let k = 0; k < N; k++) {
          const ang = (k / N) * Math.PI * 2;
          const c = Math.cos(ang); const s = Math.sin(ang);
          const p0 = { x: cx + c * rIn, y: cy + s * rIn, z };
          const p1 = { x: cx + c * rOut, y: cy + s * rOut, z };
          const clip = clipperRef.clipPath([p0, p1], ctx);
          emitRuns(clip.runs, meta, hiddenTreatment, null, NO_STROKE_TREATMENT);
        }
      }

      const emitRuns = (runs, baseMeta, hiddenTreatment, hiddenExtras, tr, opts) => {
        const treat = tr || NO_STROKE_TREATMENT;
        const forceHidden = Boolean(opts && opts.forceHidden);
        // `hiddenOnly` drops visible runs and keeps only the occluded (dashed)
        // ones — an x-ray suppressed crease shows its far side, not its front.
        const hiddenOnly = Boolean(opts && opts.hiddenOnly);
        // Per-edge-class overlays (C-06). Only the structural-edge pass passes
        // these; every other caller leaves them undefined ⇒ byte-identical.
        const visibleMeta = opts && opts.visibleMeta;
        const hiddenMeta = opts && opts.hiddenMeta;
        // `opts.chained` — the caller has ALREADY applied the emission floor, to
        // whole welded CHAINS of runs rather than to each run (see
        // `chainedFloorSurvivors`). Re-applying the per-run floor here would
        // re-punch the very holes the chaining just closed. Only the structural
        // edge pass sets it; every other caller leaves it undefined ⇒ the
        // per-run floor is byte-identical to what it always was.
        const chained = Boolean(opts && opts.chained);
        // T2-8b-3c — a mark-tick chain's APEX run (surface-fill `bcSide`, flagged `apex` with its
        // own floor `apexMin` in mm) is exempt from `MIN_RUN_MM` down to that floor. Only the
        // front fill loop passes it; every other caller leaves it undefined => the 0.6 mm floor.
        const apexMin = (opts && Number.isFinite(opts.apexMin)) ? opts.apexMin : null;
        runs.forEach((run) => {
          if (!chained && runLength(run.pts) < (apexMin != null ? Math.min(MIN_RUN_MM, apexMin) : MIN_RUN_MM)) return;
          if (run.visible && !forceHidden) {
            if (hiddenOnly) return;
            const meta = (treat.active || visibleMeta) ? { ...baseMeta, ...(visibleMeta || {}) } : baseMeta;
            const pts = applyStrokeTreatment(run.pts, treat, meta, draft);
            const path = pathWithMeta(pts, meta);
            if (path.length >= 2) {
              out.push(path);
              if (treat.overstroke && !draft) {
                const dbl = pathWithMeta(overstrokeCopy(pts), meta);
                if (dbl.length >= 2) out.push(dbl);
              }
            }
            return;
          }
          if (hiddenTreatment !== 'dash') return; // solid: hidden runs drop
          const meta = { ...baseMeta, sceneTarget: { ...baseMeta.sceneTarget, occluded: true, ...(hiddenExtras || {}) }, ...(hiddenMeta || {}) };
          const pts = applyStrokeTreatment(run.pts, treat, meta, draft);
          // The hidden class's own dash (when set) is authoritative over the line
          // type applyStrokeTreatment may have stamped; markHidden then keeps it
          // rather than falling back to [3,2].
          if (hiddenMeta && Array.isArray(hiddenMeta.strokeDash)) meta.strokeDash = hiddenMeta.strokeDash.slice();
          const path = pathWithMeta(pts, meta);
          if (path.length >= 2) out.push(markHidden(path));
        });
      };

      // ── Chained emission floor (structural edges) ──────────────────────────
      // `MIN_RUN_MM` exists to suppress visibility CRUMBS: sub-pen-width
      // fragments that draw as a dot at best and only cost pen-down travel.
      // Applied to ONE STICK it does something else entirely. Structural edges
      // are emitted ONE PROJECTED MESH EDGE PER PATH, so raising Fidelity only
      // shortens every stick, until stick after stick falls under the floor and
      // punches a hole in the object OUTLINE — the exact defect the border pass
      // was fixed for, on the Border-OFF path. Measured on a capsule sx18 sy84:
      // 56 of 156 silhouette sticks culled at Fidelity 40, breaking the outline
      // into 14 pieces (28 dangling endpoints); 36 dangling at Fidelity 60.
      // Zeroing MIN_RUN_MM took every one of those to 0, so the cull was the
      // sole cause — the mesh silhouette is one closed loop at every Fidelity.
      //
      // So the floor splits into the two jobs it was always doing at once:
      //
      //   A CLIPPING FRAGMENT — a run on an edge the clipper had to CUT, so one
      //   of its ends is an HLR crossing rather than a mesh vertex — keeps the
      //   per-run floor. That is the floor's original job, and hlr.js's own
      //   bisection comment names it: "corner whiskers collapse below the
      //   emission floor". A whisker is the 0.02mm sliver of an otherwise
      //   occluded crease that survives at a silhouette corner. Dropping it
      //   trims the outline where it ENTERS occlusion; it cannot open a hole,
      //   because a fragment always sits at an occlusion boundary and never in
      //   the interior of a drawn stretch. This trim also SHRINKS as Fidelity
      //   rises (it is bounded by one edge length), so it converges.
      //
      //   A WHOLE EDGE — the clipper returned it uncut — is never a whisker,
      //   however short it is at high Fidelity. It is judged by the WELDED
      //   CHAIN it belongs to, exactly as the border pass judges its stitched
      //   run. A short edge continuing a longer contiguous outline survives; a
      //   genuinely isolated speck, whose ENTIRE chain is under the floor, is
      //   still dropped.
      //
      // Runs are welded on INTEGER MESH VERTEX INDICES, never on screen
      // coordinates, so contiguity cannot depend on float equality and cannot
      // depend on tessellation. Runs come back from the clipper ordered along
      // a→b, so run 0 touches mesh vertex `a` and the last run touches `b`; a
      // single run means the edge was never cut. Visible and hidden (dashed)
      // runs weld in separate classes: they are different ink, and a dashed
      // far-side stretch must not prop up a visible crumb. Only runs that will
      // actually be emitted take part, so an edge whose hidden treatment is
      // 'remove' cannot anchor anything.
      //
      // Returns the Set of runs that clear the floor; the caller passes the
      // filtered runs to `emitRuns` with `chained: true`.
      const chainedFloorSurvivors = (plan) => {
        const runsById = [];
        const lens = [];
        const parent = [];
        const find = (i) => {
          let r = i;
          while (parent[r] !== r) { parent[r] = parent[parent[r]]; r = parent[r]; }
          return r;
        };
        const union = (i, j) => { const a = find(i); const b = find(j); if (a !== b) parent[a] = b; };
        const anchors = new Map();
        plan.forEach((item) => {
          const runs = item.runs || [];
          const last = runs.length - 1;
          // >1 run ⇒ the clipper CUT this edge, so every run on it is a
          // fragment with an HLR crossing for at least one end.
          const cut = runs.length > 1;
          runs.forEach((run, r) => {
            if (!run || !Array.isArray(run.pts) || run.pts.length < 2) return;
            const willEmit = run.visible ? !item.hiddenOnly : item.hidden === 'dash';
            if (!willEmit) return;
            // Sub-floor clipping fragment: a whisker. Dropped outright, and it
            // does not anchor — a whisker must not weld two stretches together.
            if (cut && runLength(run.pts) < MIN_RUN_MM) return;
            const id = runsById.length;
            runsById.push(run);
            lens.push(runLength(run.pts));
            parent.push(id);
            const cls = run.visible ? 'v' : 'h';
            if (r === 0) {
              const k = `${item.a}|${cls}`;
              const prev = anchors.get(k);
              if (prev === undefined) anchors.set(k, id); else union(prev, id);
            }
            if (r === last) {
              const k = `${item.b}|${cls}`;
              const prev = anchors.get(k);
              if (prev === undefined) anchors.set(k, id); else union(prev, id);
            }
          });
        });
        const chainLen = new Map();
        for (let i = 0; i < runsById.length; i++) {
          const root = find(i);
          chainLen.set(root, (chainLen.get(root) || 0) + lens[i]);
        }
        const keep = new Set();
        for (let i = 0; i < runsById.length; i++) {
          if (chainLen.get(find(i)) >= MIN_RUN_MM) keep.add(runsById[i]);
        }
        return keep;
      };

      // Per-vertex normal offset of a screen-space run by `d` mm — used by the
      // silhouette border emphasis to lay parallel over-strikes beside a run.
      // `closed` wraps the tangent window at the seam so an offset LOOP still
      // closes exactly: without it the seam vertex averages a one-sided tangent
      // that no other vertex on the loop shares, and the ring opens by a hair.
      const offsetRun = (pts, d, closed) => {
        const n = pts.length;
        const wrap = closed === true && n > 2;
        const span = n - 1; // distinct vertices on a closed run (pts[0] === pts[n-1])
        const arr = [];
        for (let i = 0; i < n; i++) {
          const ia = wrap ? ((i - 1 + span) % span) : Math.max(0, i - 1);
          const ib = wrap ? ((i + 1) % span) : Math.min(n - 1, i + 1);
          const a = pts[ia];
          const b = pts[ib];
          let tx = b.x - a.x; let ty = b.y - a.y;
          const tl = Math.hypot(tx, ty) || 1; tx /= tl; ty /= tl;
          arr.push({ x: pts[i].x - ty * d, y: pts[i].y + tx * d, z: pts[i].z });
        }
        if (wrap) arr[n - 1] = { ...arr[0] }; // exact closure, not merely near
        return arr;
      };

      // ── Border emphasis (ask #8) ───────────────────────────────────────────
      // Contract: "a border should be a contiguous single outline of the
      // silhouette of a 3d object from the current viewing angle." Multiple
      // loops are legitimate (a torus seen face-on has two); each must be
      // UNBROKEN.
      //
      // WHY THIS IS CHAINED BEFORE IT IS OFFSET
      // ---------------------------------------
      // Structural edges are emitted ONE PROJECTED MESH EDGE PER PATH. The old
      // border offset each 2-point stick along ITS OWN screen normal, so the
      // mesh vertex two adjacent sticks share landed at two different screen
      // points — a gap of 2·d·tan(theta/2) at EVERY vertex. That is the dashed
      // outline. It also defeated the display-stage chain in
      // `Engine._applySceneCurveFinish` (exact-endpoint by design), so 104 of
      // 112 border paths stayed 2-point `meta.straight` sticks even with Curves
      // on and Smoothing 1.00 — and a 2-point path IS a straight line, which no
      // fitter can smooth. That is the lumpy crown. Per-stick `MIN_RUN_MM`
      // culling compounded it: raising Fidelity only shortens every stick, so
      // more of them fell under the floor and punched more holes.
      //
      // So the border is assembled in three stages:
      //   1. CHAIN on integer mesh vertex indices — never on screen coordinates.
      //      Contiguity then cannot depend on float equality, and the loop count
      //      is topological, so it is invariant as Fidelity rises. A vertex of
      //      degree != 2 is a junction and terminates a chain; a branch there
      //      would be arbitrary.
      //   2. STITCH the per-edge HLR runs in traversal order. Each edge is still
      //      clipped individually against its OWN adjacent faces, so hidden-line
      //      removal is bit-for-bit what it was — a genuinely occluded stretch
      //      still breaks the outline, which is correct. Only a run that ends
      //      exactly where the next begins is welded.
      //   3. OFFSET the stitched polyline as a whole (loop-aware), and apply the
      //      MIN_RUN_MM floor to the STITCHED run rather than to each stick.
      //
      // The emitted run is a real polyline with no `straight` flag, so the
      // universal Curves/Smoothing stage can finally fit it.
      //
      // Draft frames skip the border entirely (keeps live drags cheap); a record
      // with no border block never enters here, so default-off output stays
      // byte-identical.
      const BORDER_STEP_MM = 0.12;
      const BORDER_WELD_EPS = 1e-9; // exact-endpoint weld: these ARE the same projected vertex
      // `border.offset` (mm, [-2, 2], negative = inward / positive = outward)
      // shifts the WHOLE multi-pass band by that many mm while preserving the
      // passes' relative spread. Default 0 ⇒ byte-identical to today's output.
      const borderCfg = (record) => {
        const border = record && record.border;
        if (!border || !border.enabled || draft) return null;
        const strength = clamp(finite(border.strength, 1), 0.25, 4);
        return {
          passes: Math.max(1, Math.round(strength * 2)),
          penId: border.penId || null,
          offset: clamp(finite(border.offset, 0), -2, 2),
        };
      };

      // SIGN. A prior pass here hard-coded a single fixed sign, "empirically
      // determined" from one sphere at one fixed camera angle (yaw 0 / pitch
      // 0). That was wrong: offsetRun's per-vertex normal is the LEFT side of
      // the chain's travel direction, and which screen-space winding a
      // silhouette chain gets (CW vs CCW) depends on the camera view and on
      // which edge happens to seed `chainBorderEdges` — it is NOT a fixed
      // property of the codebase. Proof: the exact same sphere at the app's
      // actual default scene camera (yaw -30 / pitch 20 — what every new 3D
      // Scene layer ships with) offset OUTWARD (grows the bbox) at NEGATIVE
      // offset and INWARD at POSITIVE — precisely inverted from the fixed-sign
      // assumption, and reproducible again at yaw 90 (see
      // tests/unit/scene3d-border-offset-geometry.test.js "positive offset
      // stays outward across camera angles (winding-independent)").
      //
      // Fix: determine polarity PER STRIP, not globally. Probe a tiny
      // offsetRun(pts, PROBE_D, loop) and compare each point's distance from
      // the object's projected centroid (avg of record.projected — the WHOLE
      // object's vertices, not just this strip's, so a partial/occluded
      // silhouette segment still reads against the true object center) before
      // vs after the probe nudge. If the probe average distance did not grow,
      // the strip's chain wound the "wrong" way for this view — flip.
      const PROBE_D = 1; // mm; offsetRun is linear in d, so sign is magnitude-independent
      const objectCentroid = (record) => {
        const pts = (record && record.projected) || [];
        let sx = 0; let sy = 0; let n = 0;
        pts.forEach((p) => {
          if (p && Number.isFinite(p.x) && Number.isFinite(p.y)) { sx += p.x; sy += p.y; n += 1; }
        });
        return n ? { x: sx / n, y: sy / n } : { x: 0, y: 0 };
      };
      const stripPolarity = (record, pts, loop, centroid) => {
        if (pts.length < 2) return 1;
        const probe = offsetRun(pts, PROBE_D, loop);
        let before = 0; let after = 0;
        for (let i = 0; i < pts.length; i++) {
          before += Math.hypot(pts[i].x - centroid.x, pts[i].y - centroid.y);
          after += Math.hypot(probe[i].x - centroid.x, probe[i].y - centroid.y);
        }
        return after >= before ? 1 : -1;
      };

      // Chain `items` ({ a, b } integer vertex indices) into maximal runs.
      // Returns [{ seq: [{ i, fwd }], closed }].
      const chainBorderEdges = (items) => {
        const incident = new Map();
        items.forEach((it, i) => {
          [it.a, it.b].forEach((v) => {
            let arr = incident.get(v);
            if (!arr) { arr = []; incident.set(v, arr); }
            arr.push(i);
          });
        });
        // The one continuation off vertex `v` when arriving via edge `from`.
        // Degree != 2 is a junction: never guess a branch.
        const step = (v, from) => {
          const inc = incident.get(v);
          if (!inc || inc.length !== 2) return -1;
          const j = inc[0] === from ? inc[1] : inc[0];
          return j === from ? -1 : j;
        };
        const used = new Array(items.length).fill(false);
        const chains = [];
        items.forEach((_, seed) => {
          if (used[seed]) return;
          used[seed] = true;
          const seq = [{ i: seed, fwd: true }];
          let head = items[seed].a;
          let tail = items[seed].b;
          let closed = false;
          for (;;) {
            const j = step(tail, seq[seq.length - 1].i);
            if (j < 0) break;
            if (used[j]) { if (j === seed) closed = true; break; }
            used[j] = true;
            const fwd = items[j].a === tail;
            seq.push({ i: j, fwd });
            tail = fwd ? items[j].b : items[j].a;
          }
          if (!closed) {
            for (;;) {
              const j = step(head, seq[0].i);
              if (j < 0 || used[j]) break;
              used[j] = true;
              const fwd = items[j].b === head;
              seq.unshift({ i: j, fwd });
              head = fwd ? items[j].a : items[j].b;
            }
          }
          chains.push({ seq, closed });
        });
        return chains;
      };

      // Weld the per-edge HLR runs along one chain into contiguous strips. A
      // hidden run, or a run that does not start exactly where the previous one
      // ended, opens a new strip — those breaks are real occlusion.
      const stitchBorderStrips = (items, chain) => {
        const strips = [];
        let cur = null;
        const flush = () => { if (cur && cur.length >= 2) strips.push(cur); cur = null; };
        chain.seq.forEach(({ i, fwd }) => {
          const runs = items[i].runs || [];
          (fwd ? runs : runs.slice().reverse()).forEach((run) => {
            if (!run || !run.visible || !Array.isArray(run.pts) || run.pts.length < 2) { flush(); return; }
            const pts = fwd ? run.pts : run.pts.slice().reverse();
            if (!cur) { cur = pts.map((q) => ({ ...q })); return; }
            const last = cur[cur.length - 1];
            if (Math.abs(last.x - pts[0].x) > BORDER_WELD_EPS
              || Math.abs(last.y - pts[0].y) > BORDER_WELD_EPS) {
              flush();
              cur = pts.map((q) => ({ ...q }));
              return;
            }
            for (let k = 1; k < pts.length; k++) cur.push({ ...pts[k] });
          });
        });
        flush();
        // The walk starts at an arbitrary edge, so on a closed chain the first
        // and last strips may be two halves of ONE visible stretch. Rejoin them.
        if (chain.closed && strips.length > 1) {
          const first = strips[0];
          const last = strips[strips.length - 1];
          const e = last[last.length - 1];
          const s = first[0];
          if (Math.abs(e.x - s.x) <= BORDER_WELD_EPS && Math.abs(e.y - s.y) <= BORDER_WELD_EPS) {
            strips.pop();
            strips[0] = last.concat(first.slice(1));
          }
        }
        return strips;
      };

      const emitBorderChains = (record, collected) => {
        const cfg = borderCfg(record);
        if (!cfg || !collected.length) return;
        const centroid = objectCentroid(record);
        // Partition by the pen the emphasis will actually draw with, so a chain
        // can never silently recolour halfway round. With an explicit border pen
        // every edge lands in one bucket, which is the common case.
        const buckets = new Map();
        collected.forEach((it) => {
          const key = cfg.penId || (it.baseMeta.penId || '');
          let arr = buckets.get(key);
          if (!arr) { arr = []; buckets.set(key, arr); }
          arr.push(it);
        });
        buckets.forEach((items) => {
          chainBorderEdges(items).forEach((chain) => {
            const src = items[chain.seq[0].i].baseMeta;
            stitchBorderStrips(items, chain).forEach((pts) => {
              if (runLength(pts) < MIN_RUN_MM) return;
              const loop = pts.length > 2
                && Math.abs(pts[0].x - pts[pts.length - 1].x) <= BORDER_WELD_EPS
                && Math.abs(pts[0].y - pts[pts.length - 1].y) <= BORDER_WELD_EPS;
              // Polarity is per-STRIP: this chain's own screen-space winding
              // (camera- and topology-dependent) decides which raw sign of
              // offsetRun's `d` reads as "outward" for it. See stripPolarity.
              const polarity = stripPolarity(record, pts, loop, centroid);
              for (let k = 1; k <= cfg.passes; k++) {
                const sign = (k % 2 === 0) ? 1 : -1;
                // Shift the whole band by `offset`, spread between passes
                // untouched. `polarity` corrects offsetRun's raw `d` so
                // POSITIVE here always means outward regardless of winding.
                const mag = polarity * (sign * BORDER_STEP_MM * Math.ceil(k / 2) + cfg.offset);
                const meta = {
                  ...src,
                  sceneTarget: { ...src.sceneTarget },
                  ...(cfg.penId ? { penId: cfg.penId } : {}),
                };
                // A stitched run is a polyline, not a stick: drop the `straight`
                // refusal so the universal curve stage can fit it.
                if (pts.length > 2) delete meta.straight;
                if (loop) meta.closed = true;
                const path = pathWithMeta(offsetRun(pts, mag, loop), meta);
                if (path.length >= 2) out.push(path);
              }
            });
          });
        });
      };

      // X-ray (Phase 6) config read off a style.params bag. `visibility:'xray'`
      // on the object is the on/off; these shape it. Back-face fills default ON
      // (the actual fix), dashed, at 0.4× density, inheriting the object pen.
      const STROKE_LINE_TYPES = ['solid', 'dashed', 'dotted', 'dashdot'];
      const xrayCfg = (sp) => {
        const s = sp || {};
        // U5 — Depth cue is two flags (R3-8); a bag that still carries the old
        // off/density/weight/both enum (not yet normalized) reads as the same flags.
        const hasFlags = s.xrayCueDensity !== undefined || s.xrayCueWeight !== undefined;
        const legacyCue = XRAY_DEPTH_CUES.includes(s.xrayDepthCue) ? s.xrayDepthCue : 'off';
        const cueD = hasFlags ? s.xrayCueDensity === true : (legacyCue === 'density' || legacyCue === 'both');
        const cueW = hasFlags ? s.xrayCueWeight === true : (legacyCue === 'weight' || legacyCue === 'both');
        return {
          backFaces: s.xrayBackFaces !== false,
          hiddenEdges: s.xrayHiddenEdges !== false,
          backDensity: clamp(finite(s.xrayBackDensity, 0.4), 0.2, 1),
          // 'solid' was never a real option: an occluded line is stamped [3,2] when
          // its own dash is empty, so a stored 'solid' always drew dashed (R3-3).
          backLineType: (s.xrayBackLineType === 'dotted' || s.xrayBackLineType === 'dashdot') ? s.xrayBackLineType : 'dashed',
          backPenId: (typeof s.xrayBackPenId === 'string' && s.xrayBackPenId) ? s.xrayBackPenId : null,
          // R3-2 — "Front: Faded" was lineType:'dotted' on the front fill.
          frontLineType: STROKE_LINE_TYPES.includes(s.xrayFrontLineType) ? s.xrayFrontLineType
            : (s.xrayFront === 'faded' ? 'dotted' : 'solid'),
          depthCue: (cueD && cueW) ? 'both' : (cueD ? 'density' : (cueW ? 'weight' : 'off')),
        };
      };

      // ── Quantitative X-ray, interpretation A (depth-cued see-through fill).
      // Map a NORMALIZED depth gap (0 = flush behind the front surface, 1 =
      // deepest material) to a see-through back-fill look: a DENSITY keep-fraction
      // and/or a stroke WEIGHT scale. Deterministic (no RNG): the density keep is a
      // golden-ratio low-discrepancy dither over a FULL-density hatch, so deeper
      // material keeps more lines (reads denser); weight ramps faint→heavy with
      // depth. 'off' (default) never touches the flat x-ray path ⇒ byte-identical.
      const XRAY_DEPTH_CUES = ['off', 'density', 'weight', 'both'];
      const XRAY_CUE_MIN_KEEP = 0.25; // shallowest kept fraction of the full hatch
      const XRAY_CUE_W_LO = 0.5;      // faint stroke at the front surface
      const XRAY_CUE_W_HI = 2.2;      // heavy stroke deep in the material
      const cueKeepFraction = (norm) => XRAY_CUE_MIN_KEEP + (1 - XRAY_CUE_MIN_KEEP) * clamp(norm, 0, 1);
      const cueWeightScale = (norm) => clamp(XRAY_CUE_W_LO + (XRAY_CUE_W_HI - XRAY_CUE_W_LO) * clamp(norm, 0, 1), 0.1, 6);
      const cueDitherKeep = (idx, keep) => ((idx * 0.6180339887498949) % 1) < keep; // low-discrepancy, deterministic
      const round3 = (val) => Math.round(val * 1000) / 1000;
      const pipXY = (x, y, poly) => {
        let inside = false;
        for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
          const yi = poly[i].y; const yj = poly[j].y;
          if (((yi > y) !== (yj > y))
            && (x < (poly[j].x - poly[i].x) * (y - yi) / (yj - yi) + poly[i].x)) inside = !inside;
        }
        return inside;
      };
      // Screen-depth extent of an object's projected faces, plus the frontmost
      // (nearest, largest-z) FRONT support plane covering a screen point — the
      // reference the back-fill gap is measured against. Falls back to the object
      // near bound where no front plane covers the point (design v1).
      const objDepthBounds = (record) => {
        let zMin = Infinity; let zMax = -Infinity;
        record.faces.forEach((f) => (f.polygon || []).forEach((v0) => {
          if (v0.z < zMin) zMin = v0.z;
          if (v0.z > zMax) zMax = v0.z;
        }));
        const extent = (zMax - zMin) > 1e-6 ? (zMax - zMin) : 1;
        return { zMin, zMax, extent };
      };

      // ── Highlight treatments (Phase 4): the top tone band(s) render as a
      // chosen treatment instead of ALWAYS dropping to bare paper. Read off a
      // style.params bag. `blank` (default) is a strict no-op — every highlight
      // branch below is gated on treatment !== 'blank', so toned output with the
      // default is byte-identical to pre-Phase-4.
      // 'none' (formerly 'keep') is a TOTAL bypass, not a subtle treatment — see
      // the note on HIGHLIGHT_TREATMENTS in params.js. `keep` is accepted as a
      // silent alias so saved documents render identically.
      // U5 — `restyle` (a line type, `highlightLineType`) replaces dashed + dotted and
      // `thin` (a granularity, `highlightThinBy`) replaces sparse + stippleOut. The
      // engine keeps its internal names below (`dashed`/`dotted`, `sparse`/`stippleOut`)
      // so every branch is untouched; the old stored values read identically.
      const HIGHLIGHT_TREATMENTS = ['blank', 'none', 'restyle', 'thin', 'dashed', 'dotted', 'sparse', 'altFill', 'burst', 'stippleOut'];
      const highlightCfg = (sp) => {
        const s = sp || {};
        const raw = s.highlightTreatment === 'keep' ? 'none' : s.highlightTreatment;
        let treatment = HIGHLIGHT_TREATMENTS.includes(raw) ? raw : 'blank';
        let hlLine = 'dashed';
        if (treatment === 'restyle' || treatment === 'dashed' || treatment === 'dotted') {
          hlLine = STROKE_LINE_TYPES.includes(s.highlightLineType) ? s.highlightLineType
            : (treatment === 'dotted' ? 'dotted' : 'dashed');
          treatment = hlLine === 'dotted' ? 'dotted' : 'dashed';
        } else if (treatment === 'thin') {
          treatment = s.highlightThinBy === 'sample' ? 'stippleOut' : 'sparse';
        }
        const altRaw = (s.altFillMapper === 'lines') ? (s.altFillLayers === 2 ? 'crosshatch' : 'hatch') : s.altFillMapper;
        return {
          treatment,
          lineType: hlLine,
          // I8 — light-driven highlight/shadow. mode 'lightDriven' places the
          // highlight by the per-sample specular term; sensitivity/shadowSensitivity
          // are stage counts (1 = binary, N = graded). All default to the no-op.
          mode: s.highlightMode === 'lightDriven' ? 'lightDriven' : 'perFace',
          sensitivity: clamp(Math.round(finite(s.highlightSensitivity, 1)), 1, 6),
          shadowSensitivity: clamp(Math.round(finite(s.shadowSensitivity, 1)), 1, 6),
          bands: clamp(Math.round(finite(s.highlightBands, 1)), 1, 2),
          penId: (typeof s.highlightPenId === 'string' && s.highlightPenId) ? s.highlightPenId : null,
          density: clamp(finite(s.highlightDensity, 25), 1, 100),
          // W-02 follow-up (drift guard) — this used to be a SECOND literal
          // Set([...same five mappers...]) alongside module-scope SURFACE_FILL
          // (line ~195). Both answer "is this one of the five surface-fill
          // mappers?"; reading SURFACE_FILL directly (same IIFE closure, in
          // scope here) collapses the two to ONE literal, so they cannot drift
          // apart. See SURFACE_FILL's own comment and the exported
          // `Vectura.Scene3D.SURFACE_FILL_MAPPERS` mirror below.
          altFillMapper: SURFACE_FILL.has(altRaw) ? altRaw : 'stipple',
          burstCount: clamp(Math.round(finite(s.burstCount, 16)), 6, 48),
          burstCenter: s.burstCenter === 'centroid' ? 'centroid' : 'specular',
          // U7: Alt fill lines turn with `altFillAngle` and cross at the shared
          // Cross angle. Absent = the legacy fixed 45 / 135, byte-identical.
          altAngle: Number.isFinite(s.altFillAngle) ? clamp(s.altFillAngle, 0, 180) : null,
          altCross: clamp(finite(s.crossAngleDelta, 90), 10, 170),
        };
      };
      // Total tone-band count (ladder length is authoritative) and the highlight
      // predicate: a sample/face is in the highlight band when its band index is
      // within the top `bands` of the ladder. Only meaningful when tone is on.
      const nBands = (p.tone && Array.isArray(p.tone.ladder) && p.tone.ladder.length) ? p.tone.ladder.length : 3;
      const isHighlightBand = (I, bands) => toneOn && Regions.band(I, p.tone) >= (nBands - clamp(bands, 1, 2));
      // The line type stamped on dashed/dotted highlight runs.
      const hlLineType = (cfg) => (cfg && cfg.lineType) || 'dashed';

      // Mean WORLD position of every vert across a record's faces — the point a
      // co-located emissive light sits at (the object's centroid). null when the
      // record carries no world verts (e.g. a draft/degenerate assembly).
      const recordWorldCentroid = (record) => {
        let x = 0; let y = 0; let z = 0; let c = 0;
        (record.faces || []).forEach((face) => {
          const wv = face && face.worldVerts;
          if (!Array.isArray(wv)) return;
          for (let i = 0; i < wv.length; i++) {
            const pw = wv[i];
            if (pw && Number.isFinite(pw.x) && Number.isFinite(pw.y) && Number.isFinite(pw.z)) {
              x += pw.x; y += pw.y; z += pw.z; c += 1;
            }
          }
        });
        return c ? { x: x / c, y: y / c, z: z / c } : null;
      };

      // ── Emissive contribution (Phase 7): every ENABLED emissive object injects
      // a co-located POINT light at its world centroid (range 0 ⇒ pure Lambert,
      // no distance falloff — a legible, monotonic lift on the surfaces it faces).
      // `_srcId` lets the per-record reassignment exclude the emitter from lighting
      // ITSELF (its glow is the self-render below). No emissive objects ⇒ empty
      // list ⇒ activeLights stays === p.lights (byte-identical regression pin).
      const emissiveLights = [];
      scene.objects.forEach((record) => {
        const src = objById.get(record.id);
        const em = src && src.emissive;
        if (!em || !em.enabled) return;
        const c = recordWorldCentroid(record);
        if (!c) return;
        emissiveLights.push({ type: 'point', position: c, intensity: em.intensity, range: 0, _srcId: record.id });
      });

      const records = scene.ground ? scene.objects.concat([scene.ground]) : scene.objects;

      records.forEach((record) => {
        // Scene Seed — a seeded object folds its own Seed into the salt (and the
        // group's, when the group is seeded); otherwise it uses the group's.
        const seedSrc = record.id === 'ground' ? null : objById.get(record.id);
        G3.setSeedState(seedSrc && seedSrc.seedMode === 'seeded'
          ? [groupSeeded ? p.seed : -1, 7919, seedSrc.seed]
          : groupSeeds);
        // Shade THIS record under the scene lights plus every OTHER object's
        // emissive point light (self excluded). Empty emissive list ⇒ p.lights.
        activeLights = emissiveLights.length
          ? p.lights.concat(emissiveLights.filter((e) => e._srcId !== record.id))
          : p.lights;
        // Unit D — see shadowFn above: THIS record is the current receiver,
        // so its own faces are excluded from its own occluder test.
        currentReceiverObjectId = record.id;
        // U6 — this object's tone curve + depth fade (null = identity).
        {
          const toneSp = (resolveStyle(record.id, null) || {}).params;
          activeToneShape = toneOn
            ? Regions.toneShapeOf(toneSp, toneSp && toneSp.depthFade === true ? depthContext() : null) : null;
          lockToneShape = lockToneOn
            ? Regions.toneShapeOf(toneSp, toneSp && toneSp.depthFade === true ? depthContext() : null) : null;
        }
        // Emissive self-render config for this object (never the ground).
        const emSrc = objById.get(record.id);
        const emCfg = (emSrc && emSrc.emissive && emSrc.emissive.enabled && record.id !== 'ground')
          ? emSrc.emissive : null;
        const emissiveCoreBlank = Boolean(emCfg && emCfg.coreBlank);
        // F7b — analytic self-occlusion depth source (torus only; see
        // `Scene3D.TorusOcclusion` and `hlr.js`'s `hiddenAt` for why the
        // mesh-based test alone (SELF_OCCLUDE_BIAS) can miss a shallow cusp
        // crossing). Built ONCE per record — cheap closures only, the actual
        // per-vertex quartic solve happens lazily inside `hiddenAt` and only
        // for a genuinely non-convex torus. `null` for every other primitive
        // and for a convex torus-shaped edge case (never happens today, but
        // keeps this strictly additive), so nothing else changes.
        const torusChartSizes = (record.primitive === 'torus' && !record.convex)
          ? (curvedChartParams(emSrc || {}) || {}).sizes : null;
        const torusAnalyticHidden = (torusChartSizes && Vectura.Scene3D && Vectura.Scene3D.TorusOcclusion)
          ? Vectura.Scene3D.TorusOcclusion.buildSelfOcclusionTest(
            (emSrc || {}).transform, scene.camera, scene.projOpts, torusChartSizes,
            { gapMm: TORUS_SELF_OCCLUDE_GAP_MM, marginMm: TORUS_SELF_OCCLUDE_MARGIN_MM })
          : null;
        // X-ray fold: x-ray's SEE-THROUGH FILLS stay coupled to visibility — the
        // occluded BASE-FILL / face-outline dash is a fills concern (the far
        // surface reads through), independent of edgeStyles.hidden. Only the pure
        // hidden-EDGE treatment (dash vs drop of the structural edge pass below)
        // moves to edgeStyles.hidden. So this stays exactly as pre-fold.
        const hiddenTreatment = record.visibility === 'xray' ? 'dash' : 'remove';
        // Object-scope x-ray settings (drive the see-through back-face FILL loop +
        // the hidden-only crease-over-fill). Per-fill details re-read the style below.
        const xrayOn = record.visibility === 'xray';
        const recXray = xrayOn ? xrayCfg((resolveStyle(record.id, null).params) || {}) : null;
        const styleOf = (face) => resolveStyle(record.id, face.faceId);
        // Flat/faceted primitives (box, plane, polyhedra) hatch per face so each
        // planar face fills in its own orientation. Curved primitives are a fine
        // tessellation whose faces are too small to hatch individually — they
        // hatch as ONE continuous surface region (see the union-hatch pass
        // after the face loop).
        const faceted = record.primitive === 'box'
          || record.primitive === 'plane'
          || record.primitive === 'solid'
          || record.id === 'ground';
        // NOTE: a CSG carve is deliberately NOT faceted. Its BSP output splits
        // every coplanar face into many small T-junctioned triangles, so per-face
        // in-plane hatch would phase-fragment across the seam (each fragment
        // hatched independently → broken-looking fill). CSG units therefore route
        // through the continuous front-region path below (the same clean path the
        // curved cut uses), which merges all coplanar front faces into one region
        // and hatches it continuously. `record.csgFaceted` is retained as metadata
        // but no longer steers the hatch path.

        // Edge classification (silhouette | crease | boundary | interior),
        // computed ONCE per record. Round 10 removed its second consumer: the
        // face-outline pass used to re-derive "is this face segment part of the
        // object outline?" from the same table the structural edge pass consults,
        // which is exactly why the two drew the same segments (§5.7). The
        // structural edge pass (further down) is now the sole reader.
        const classified = Edges.classifyEdges(record, {});
        // E2 — "cut-surface" faces of a CURVED carve: a face with a shallow-dihedral (smooth, sub-crease-angle) neighbour.
        // The flat box planes have none. Drives (a) which creases draw as the carve RIM and (b) the per-source-face fill
        // regions (flat planes vs the curved cut). Null for every non-CSG / faceted-CSG record (byte-identical there).
        const csgCurvedFaces = (() => {
          if (record.primitive !== 'csg' || record.csgFaceted) return null;
          const cosCrease = Math.cos(Edges.DEFAULT_CREASE_ANGLE * Math.PI / 180);
          const curved = new Set();
          record.edges.forEach((e) => {
            if (!e.faces || e.faces.length !== 2) return;
            const n0 = record.faces[e.faces[0]] && record.faces[e.faces[0]].normalWorld;
            const n1 = record.faces[e.faces[1]] && record.faces[e.faces[1]].normalWorld;
            if (!n0 || !n1) return;
            const l0 = Math.hypot(n0.x, n0.y, n0.z); const l1 = Math.hypot(n1.x, n1.y, n1.z);
            if (!(l0 > 0.5) || !(l1 > 0.5)) return;
            const d = (n0.x * n1.x + n0.y * n1.y + n0.z * n1.z) / (l0 * l1);
            if (d < 0.99999 && d >= cosCrease) { curved.add(e.faces[0]); curved.add(e.faces[1]); }
          });
          return curved;
        })();
        // E2 — sliver triangles the BSP leaves (zero-thickness fins) have no trustworthy normal, so a "silhouette" between one
        // and its neighbour is noise, not form. Their edges never draw and they never join a fill region.
        const csgThinFaces = (() => {
          if (!csgCurvedFaces) return null;
          let maxAbs = 1;
          record.world.forEach((q) => { maxAbs = Math.max(maxAbs, Math.abs(q.x), Math.abs(q.y), Math.abs(q.z)); });
          const tol = maxAbs * 2.4e-4;
          const thin = new Set();
          record.faceIndexArrays.forEach((idx, fi) => {
            if (!Array.isArray(idx) || idx.length !== 3) return;
            const a = record.world[idx[0]]; const b = record.world[idx[1]]; const c = record.world[idx[2]];
            const ux = b.x - a.x; const uy = b.y - a.y; const uz = b.z - a.z;
            const vx = c.x - a.x; const vy = c.y - a.y; const vz = c.z - a.z;
            const ar = Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx);
            const L = Math.max(Math.hypot(ux, uy, uz), Math.hypot(vx, vy, vz), Math.hypot(c.x - b.x, c.y - b.y, c.z - b.z));
            if (L >= 4 * tol && ar / L < tol) thin.add(fi);
          });
          return thin.size ? thin : null;
        })();
        // ── W-32 Rank 4 — refine the outline onto the TRUE silhouette ──────
        // (W-32r4-plan.md §3.2/§3.3). `silRefine(entry, aScr, bScr)` returns a
        // polyline replacing a straight silhouette/boundary chord, or null to
        // leave the chord alone (non-convex/unsupported charts, torus, box,
        // plane, pyramid, solid/imported, ground — all byte-identical by
        // construction, §3.4). Gated to CONVEX charted primitives: the torus
        // is measured non-convex (a refined point leaves the tessellated hull
        // and is cut by the object's OWN occluder faces, breaking both
        // silhouette/border contiguity guards — §3.3's torus finding) and is
        // therefore excluded here, not an oversight; Rank 2 (FU-1, filed, not
        // attempted) is the same-object-bias fix W-27c already proved for the
        // analytically-snapped slice rings.
        let silRefine = null;
        // A fused (boolean) body borrows its primary operand's id, so rChart below
        // would describe the PRIMARY's analytic surface and bend every other
        // operand's silhouette chords onto it (hiding box edges behind a sphere
        // chart). Refinement is only valid for a lone charted primitive.
        if (SIL_PROTO_ON() && record.id !== 'ground' && record.primitive !== 'csg' && Array.isArray(record.world)) {
          const rObj = objById.get(record.id);
          const rChart = rObj ? curvedChartParams(rObj) : null;
          const rT = rObj && rObj.transform;
          // `window.__SIL_PROTO_TORUS_ON` is a test-only override (never set
          // in production) so O5's mutation proof can show the torus MOVES
          // with the gate bypassed and does NOT move with it in place —
          // proving the gate, not just its absence, is what the byte-identity
          // rests on.
          const torusGateOpen = typeof window !== 'undefined' && window.__SIL_PROTO_TORUS_ON;
          const convexChart = rChart && (rChart.mode !== 'torus' || torusGateOpen);
          if (convexChart && rT && sliceSurfaceFG(rChart.mode, rChart.sizes, { x: rChart.sizes.sx || 1, y: 0, z: 0 })) {
            const pw = (q) => { const P2 = scene.projectWorld(q); return (P2 && Number.isFinite(P2.x)) ? P2 : null; };
            // View direction in LOCAL space at a given WORLD point, derived
            // from the pass's OWN projector: the null direction of
            // d(screen)/d(world) there. The world-space silhouette condition
            // n_w . d_w = 0 is IDENTICALLY g_l . (M^-1 d_w) = 0, so no
            // normal-matrix transpose is needed. Evaluated PER REFINED POINT,
            // not once per record (§3.7): exact for an orthographic camera
            // (constant null direction) and required for correctness under
            // perspective, where the view ray turns across the object —
            // measured to recover only ~10% of the perspective-camera
            // overshoot if taken once at the record origin instead.
            const e = 0.5;
            const viewDirLocalAt = (wp) => {
              const P0 = pw(wp);
              const Px = pw({ x: wp.x + e, y: wp.y, z: wp.z });
              const Py = pw({ x: wp.x, y: wp.y + e, z: wp.z });
              const Pz = pw({ x: wp.x, y: wp.y, z: wp.z + e });
              if (!P0 || !Px || !Py || !Pz) return null;
              const r1 = { x: (Px.x - P0.x) / e, y: (Py.x - P0.x) / e, z: (Pz.x - P0.x) / e };
              const r2 = { x: (Px.y - P0.y) / e, y: (Py.y - P0.y) / e, z: (Pz.y - P0.y) / e };
              const vw = {
                x: r1.y * r2.z - r1.z * r2.y,
                y: r1.z * r2.x - r1.x * r2.z,
                z: r1.x * r2.y - r1.y * r2.x,
              };
              const L = Math.hypot(vw.x, vw.y, vw.z);
              if (L <= 1e-12) return null;
              const o = sliceInverseObjectTransform(wp, rT);
              const q = sliceInverseObjectTransform({ x: wp.x + vw.x / L, y: wp.y + vw.y / L, z: wp.z + vw.z / L }, rT);
              const d = { x: q.x - o.x, y: q.y - o.y, z: q.z - o.z };
              const dl = Math.hypot(d.x, d.y, d.z);
              return dl > 1e-12 ? { x: d.x / dl, y: d.y / dl, z: d.z / dl } : null;
            };
            const c0 = record.world[0] || { x: 0, y: 0, z: 0 };
            if (viewDirLocalAt(c0)) {
              // A vertex shared with a BOUNDARY (open rim) edge is already
              // exactly on the analytic rim — never move it, or the rim and
              // the slant would disconnect.
              const rimVerts = new Set();
              classified.forEach((en) => { if (en.cls === 'boundary') { rimVerts.add(en.a); rimVerts.add(en.b); } });
              const vmemo = new Map();
              const corrWorld = (idx) => {
                if (vmemo.has(idx)) return vmemo.get(idx);
                let outPt = null;
                const w = record.world[idx];
                if (w && !rimVerts.has(idx)) {
                  const vLocal = viewDirLocalAt(w);
                  if (vLocal) {
                    const loc = sliceInverseObjectTransform(w, rT);
                    const fixed = silhouetteProjectLocal(rChart.mode, rChart.sizes, loc, vLocal);
                    if (fixed) {
                      const cw = Scene.applyObjectTransform(fixed, rT);
                      const P2 = pw(cw);
                      if (P2) outPt = { x: P2.x, y: P2.y, z: P2.z };
                    }
                  }
                }
                vmemo.set(idx, outPt);
                return outPt;
              };
              const SUBDIV = 4;
              silRefine = (entry, aScr, bScr) => {
                const wa = record.world[entry.a]; const wb = record.world[entry.b];
                if (!wa || !wb) return null;
                const la = sliceInverseObjectTransform(wa, rT);
                const lb = sliceInverseObjectTransform(wb, rT);
                const isRim = entry.cls === 'boundary';
                let planeN = null;
                if (isRim) {
                  const mid = { x: (la.x + lb.x) / 2, y: (la.y + lb.y) / 2, z: (la.z + lb.z) / 2 };
                  const fgm = sliceSurfaceFG(rChart.mode, rChart.sizes, mid);
                  if (!fgm) return null;
                  const tx = lb.x - la.x; const ty = lb.y - la.y; const tz = lb.z - la.z;
                  const tl = Math.hypot(tx, ty, tz) || 1e-9;
                  if (Math.abs(ty) / tl < 1e-3) {
                    // A chart RIM (cone base, cylinder cap) is a curve of
                    // constant local y — the pole axis is its plane normal.
                    // (`t x grad F` was the first prototype's rule; it tilts
                    // with the cone's own slope and left 0.0707 mm on the
                    // cone's base rim vs 0.0090 mm with this rule — §3.2.)
                    planeN = { x: 0, y: 1, z: 0 };
                  } else {
                    const nx = ty * fgm.gz - tz * fgm.gy;
                    const ny = tz * fgm.gx - tx * fgm.gz;
                    const nz = tx * fgm.gy - ty * fgm.gx;
                    const nl = Math.hypot(nx, ny, nz);
                    if (nl < 1e-9) return null;
                    planeN = { x: nx / nl, y: ny / nl, z: nz / nl };
                  }
                }
                const pts = [];
                const endA = isRim ? null : corrWorld(entry.a);
                const endB = isRim ? null : corrWorld(entry.b);
                pts.push(endA || aScr);
                for (let k = 1; k < SUBDIV; k++) {
                  const t = k / SUBDIV;
                  const m = { x: la.x + (lb.x - la.x) * t, y: la.y + (lb.y - la.y) * t, z: la.z + (lb.z - la.z) * t };
                  let fixed = null;
                  if (isRim) {
                    fixed = sliceAnalyticProjectLocal(rChart.mode, rChart.sizes, m, planeN);
                  } else {
                    const wm = { x: wa.x + (wb.x - wa.x) * t, y: wa.y + (wb.y - wa.y) * t, z: wa.z + (wb.z - wa.z) * t };
                    const vHere = viewDirLocalAt(wm);
                    if (vHere) fixed = silhouetteProjectLocal(rChart.mode, rChart.sizes, m, vHere);
                  }
                  if (!fixed) continue;
                  const cw = Scene.applyObjectTransform(fixed, rT);
                  const P2 = pw(cw);
                  if (P2 && Number.isFinite(P2.x) && Number.isFinite(P2.y)) pts.push({ x: P2.x, y: P2.y, z: P2.z });
                }
                pts.push(endB || bScr);
                return pts.length > 2 ? pts : null;
              };
            }
          }
        }
        // MERGE NOTE (shadow-anatomy R8-10 × p4). Both branches edited this block
        // and they are complementary, not rival, answers to "who owns the object
        // outline". shadow-anatomy retired the per-face outline pass; p4 made the
        // surviving structural edge pass CONTIGUOUS. Composed, the outline has
        // exactly one owner and that owner is unbroken:
        //   • shadow-anatomy deleted the face-outline pass and with it the ONLY
        //     consumer of the `edgeClsById` / `edgeKey3` / `isOutlineFaceEdge`
        //     lookup, so those three are dropped here as dead code.
        //   • p4's `borderEdges` / `edgePlan` never read that lookup. They key on
        //     the RAW `entry.cls` inside the `classified.forEach` edge loop below,
        //     so they are wholly independent of the deletion and are kept verbatim.
        // Net: a faceted 'none' prim no longer double-plots its outline (the face
        // pass and the edge pass used to emit byte-identical coordinates), and the
        // single remaining pass is the chained/welded one, so the silhouette it
        // draws is contiguous at every Fidelity.

        // Border emphasis buffer: the object's silhouette/boundary edges plus
        // their HLR runs, chained + emitted once after the edge loop below.
        const borderWanted = Boolean(borderCfg(record));
        const borderEdges = [];
        // Structural edge buffer: every edge's HLR runs plus the emission
        // decisions already taken for it. Emitted once after the edge loop, so
        // the emission floor can be applied to WELDED CHAINS instead of to each
        // 2-point stick (`chainedFloorSurvivors`). Buffering does not reorder
        // anything — the entries emit in edge order, still ahead of the border
        // pass — so `out` keeps the order it always had.
        const edgePlan = [];

        // ── X-ray back-face fills (faceted prims, Phase 6): the FAR planar
        // faces, hatched at reduced density and dashed so the near surface is
        // seen through. Emitted via forceHidden (the object never occludes its
        // own fill, so these read as dashed "seen-through" lines). Gated strictly
        // on x-ray + fastPreview-off so solid output is byte-identical and live
        // drags stay cheap.
        //
        // PAINT-ORDER FIX (fs-b2): this block runs BEFORE the front-face fill
        // loop below, not after. `out` is array-order paint order for the
        // canvas (Renderer.drawLayers has no z-sort) AND determines the SVG
        // export's first-seen pen-group order (UI.getExportSnapshot buckets
        // by effective pen in the order each pen key is first encountered
        // walking this same array). Emitting back-face fills first makes them
        // BEHIND the front fill on canvas and puts a distinct back pen's <g>
        // ahead of the front pen's <g> in the export — the far/see-through
        // surface no longer paints or plots on top of the near one. Nothing
        // here reads state the front-face loop builds (clipper occlusion is a
        // static precomputed structure, independent of emission order), so
        // the move changes only ordering, not geometry.
        if (faceted && xrayOn && recXray.backFaces && !draft) {
          // Depth-cue reference (interpretation A): the object's screen-depth
          // extent and the frontmost FRONT support plane covering a screen point.
          const bounds = objDepthBounds(record);
          const frontPlanes = [];
          record.faces.forEach((f) => {
            if (!f.front) return;
            const pl = HLR.fitSupportPlane(f.polygon);
            if (pl) frontPlanes.push({ poly: f.polygon, plane: pl });
          });
          const frontDepthAt = (x, y) => {
            let best = -Infinity;
            for (let i = 0; i < frontPlanes.length; i++) {
              const fp = frontPlanes[i];
              if (!pipXY(x, y, fp.poly)) continue;
              const d = fp.plane.A * x + fp.plane.B * y + fp.plane.C;
              if (d > best) best = d; // frontmost = largest depth (nearest)
            }
            return best === -Infinity ? bounds.zMax : best; // fallback: object near bound
          };
          record.faces.forEach((face) => {
            if (face.front) return; // back faces only
            const style = styleOf(face);
            if (!SURFACE_FILL.has(style.mapper)) return;
            const plane = HLR.fitSupportPlane(face.polygon);
            if (!plane) return;
            const sp = style.params || {};
            const xr = xrayCfg(sp);
            if (!xr.backFaces) return;
            const cue = xr.depthCue;
            const cueDensity = cue === 'density' || cue === 'both';
            const cueWeight = cue === 'weight' || cue === 'both';
            // Density-cued fills are generated at FULL density and thinned per-line
            // by depth (deep keeps more); off/weight keep today's uniform reduced
            // density = a scaled-down Density slider (lower ⇒ wider spacing).
            const genDensity = cueDensity
              ? finite(sp.fillDensity, 50)
              : finite(sp.fillDensity, 50) * xr.backDensity;
            const backParams = { ...sp, fillDensity: genDensity };
            const lines = REGION_MAPPERS.has(style.mapper)
              ? faceRegionLines(face, style.mapper, face.normalWorld, backParams)
              : faceHatchLines(face, backParams, face.normalWorld, style.mapper === 'crosshatch');
            const backTreat = strokeTreatment({ ...sp, lineType: xr.backLineType, wobble: 0, overstroke: false });
            const target = sceneTargetMeta(record.id, face, null, face.centroidZ, false);
            const backMeta = {
              algorithm: 'scene3d',
              kind: 'sceneFill',
              sceneTarget: { ...target, xrayBack: true },
              ...(xr.backPenId ? { penId: xr.backPenId } : (style.penId ? { penId: style.penId } : {})),
            };
            // F7: a non-convex object's own far/hidden faces can still hide
            // BEHIND further faces of itself (record.convex gates this —
            // see scene.js's isConvexObject); a convex one keeps the
            // byte-identical "never self-occlude" fast path.
            const backCtx = { objectId: record.id, selfObject: true, selfOcclude: !record.convex, analyticOccluder: torusAnalyticHidden };
            let backLineIdx = 0;
            lines.forEach((line) => {
              const pts = line.map((pt) => ({
                x: pt.x, y: pt.y, z: plane.A * pt.x + plane.B * pt.y + plane.C,
              }));
              if (cue === 'off') {
                const fillClip = clipper.clipPath(pts, backCtx);
                emitRuns(fillClip.runs, backMeta, 'dash', null, backTreat, { forceHidden: true });
                return;
              }
              // Depth gap at the line midpoint: how far this back sample sits
              // BEHIND the nearest front surface, normalized over the object depth.
              const mid = pts[(pts.length / 2) | 0] || pts[0];
              const norm = clamp((frontDepthAt(mid.x, mid.y) - mid.z) / bounds.extent, 0, 1);
              const idx = backLineIdx++;
              if (cueDensity && !cueDitherKeep(idx, cueKeepFraction(norm))) return; // thinned (shallow)
              const lineMeta = {
                ...backMeta,
                sceneTarget: { ...backMeta.sceneTarget, xrayDepth: round3(norm) },
                ...(cueWeight ? { weightScale: round3(cueWeightScale(norm)) } : {}),
              };
              const fillClip = clipper.clipPath(pts, backCtx);
              emitRuns(fillClip.runs, lineMeta, 'dash', null, backTreat, { forceHidden: true });
            });
          });
        }

        // Surface-locked faceted fill (W3-A): the framed marks of ONE face, or null when this face renders in pose mode. The
        // eligibility rule is the curved path's (`effectiveMarkSpace`), with the pose-independent per-face-style gate computed
        // over the whole object (a back-side override must not flip the lock mid-orbit).
        const lockedFaceLines = (rec, face, style, styleParams, hlOff, coreBlank) => {
          const SurfaceLock = Vectura.Scene3D.SurfaceLock;
          const lockObj = objById.get(rec.id);
          if (!SurfaceLock || !lockObj || rec.id === 'ground' || styleParams.markSpace !== 'surface') return null;
          const byFace = styleTable && styleTable.byFace;
          const prefix = `${rec.id}/`;
          const lockFaceStyles = !!(byFace && Object.keys(byFace).some((k) => k.startsWith(prefix)));
          const faceIdx = rec.faces.indexOf(face);
          if (lockFaceStyles || faceIdx < 0) return null;
          const spec = buildSurfaceLockSpec(p, bounds, rec, lockObj, { style }, styleParams, faceIdx);
          if (!spec || SurfaceLock.effectiveMarkSpace(styleParams, {
            spec,
            faceStyles: lockFaceStyles,
            mapper: style.mapper,
            visibility: rec.visibility,
            emissiveCoreBlank: coreBlank,
            csgCarve: rec.primitive === 'csg',
            receiveShadow: typeof shadowFn === 'function' && objectReceives(rec.id),
            areaLight: (p.lights || []).some((l) => l && l.type === 'area'),
          }) !== 'surface') return null;
          const ms = SurfaceLock.bake(spec);
          if (!ms) return null;
          const ta = lockToneArgs(spec, lockObj, hlOff);
          const lines = SurfaceLock.frame([ms], SurfaceLock.poseOf(lockObj.transform, p.camera, bounds), {
            toneFn: ta.toneFn,
            toneKey: ta.toneKey,
            tone: ta.tone,
            penWidth,
            objectId: rec.id,
            toneModel: ta.toneModel,
          });
          return Array.isArray(lines) ? lines : null;
        };

        // ── Faces: outlines (closed when fully visible) + hatch fills.
        record.faces.forEach((face) => {
          if (!face.front) return;
          const style = styleOf(face);
          if (style.mapper === 'wireframe') return; // edges only for this face
          // contourSlice REPLACES per-face outlines/fills with depth-slice
          // cross-sections (emitted once per record, after this loop). Suppress
          // the normal face pass so the slices read as the surface. The object's
          // silhouette still draws via the structural-edge pass below.
          if (style.mapper === 'contourSlice') return;
          // A surface fill (hatch, and later spiral/contour/…) REPLACES the
          // per-face wireframe: the face outline and its crease edges are
          // suppressed so the treatment reads as the surface, not confetti over
          // a mesh. The shape's real outline still comes from silhouette +
          // boundary edges below. Face picking survives via the hatch lines,
          // which carry the full face outline as pickPolygon.
          const surfaceFill = SURFACE_FILL.has(style.mapper);
          const faceTreat = strokeTreatment(style.params);
          const segCtx = { ownerKeys: [face.key], objectId: record.id };
          const target = sceneTargetMeta(record.id, face, null, face.centroidZ, false);
          const pickPolygon = face.polygon.map((pt) => ({ x: pt.x, y: pt.y }));
          // NO per-face outline pass. "None" shows just the object OUTLINE, and
          // the structural edge pass below is its sole owner — for curved
          // (tessellated) prims it always was, and as of Round 10 for faceted
          // prims (box, plane, polyhedra, ground) too.
          //
          // THE GROUND DOUBLE-PLOT (Round 9 scorecard §5.7, Round 10 P0).
          // This used to be `!faceted && !surfaceFill`, so a FACETED prim under a
          // non-surface-fill mapper ran a face-outline pass that walked each front
          // face's edges and drew the ones that are neither `crease` nor
          // `interior` — that is, exactly the silhouette + boundary set. The
          // structural edge pass drops `interior` and (for a non-wireframe)
          // `crease` and draws exactly the same set. The two therefore emitted
          // byte-identical coordinates, and the old comment here said so out loud
          // ("documented double-draw"). Documenting a defect does not discharge
          // it: on the shadow-anatomy fixture's `mapper: 'none'` ground that is 4
          // paths / 1520.96 mm of pen retracing the same four long lines, doubling
          // ink and pen wear for no visual gain. Every D-based measurement was
          // blind to it (a raster counts a pixel inked twice as one dark pixel),
          // which is why it survived nine rounds.
          //
          // WHY THE EDGE PASS IS THE ONE THAT SURVIVES. It is strictly richer: it
          // owns per-edge-class EdgeStyles, border emphasis, the per-object hidden
          // treatment, the x-ray hidden-only crease, and `kind: 'sceneEdge'`, which
          // is what edge-mode picking keys on. The face pass owned none of that.
          //
          // WHY PICKING SURVIVES. `pickPolygon` is only consulted by the renderer
          // for `sceneFace`/`sceneFill` point-in-poly, and a faceted 'none' face is
          // covered without it by the renderer's real projected-face pass
          // (`_scenePickFaces` → `_scenePolyDepthAt`), which re-derives front faces
          // from the scene assembly and needs the object merely to be PRESENT in
          // the emitted paths — the structural edges keep it present. That pass
          // exists precisely for "a 'none'-mapper box (no emitted face) and the
          // ground plane", and it supplies a truer per-pixel depth than the face
          // centroid this pass stamped. `pickPolygon` is still built and attached
          // to the surface-FILL metas below, which do rely on it.

          // coreBlank (emissive self-render): leave the emitter's own surface
          // fill blank so the core reads as bright/glowing. Outlines + edges still
          // draw (the shape stays legible); only the interior fill is dropped.
          if (faceted && surfaceFill && !emissiveCoreBlank) {
            const plane = HLR.fitSupportPlane(face.polygon);
            if (plane) {
              const styleParams = style.params || {};
              // Highlight treatment (Phase 4) on a FACETED prim is per-FACE band:
              // a face in the top tone band(s) renders with the object's chosen
              // treatment. 'blank'/'keep' = the normal hatch (byte-identical);
              // burst/altFill blank the face (the region pass fills it); dashed/
              // dotted dash it on the highlight pen; sparse/stippleOut thin it by
              // scaling the Density down.
              const faceHL = highlightCfg(styleParams);
              // I8 — LIGHT-DRIVEN faceted fill: the highlight is placed by the
              // per-sample specular term (a localized glint spanning faces near a
              // point light), not the per-face tone band. Engaged for LINE mappers
              // (hatch/crosshatch) with tone on and not a draft frame; region
              // mappers fall through to the perFace path. burst/altFill keep using
              // the region pass (the base fill is suppressed as before).
              // `none` is a total bypass — not even lightDriven may re-route this
              // face's ink (Jay, 2026-08-09).
              const faceLD = toneOn && !draft && faceHL.mode === 'lightDriven'
                && faceHL.treatment !== 'none'
                && !REGION_MAPPERS.has(style.mapper)
                && faceHL.treatment !== 'burst' && faceHL.treatment !== 'altFill';
              if (faceLD) {
                const ld = faceLightDrivenLines(face, styleParams, face.normalWorld,
                  style.mapper === 'crosshatch', faceHL);
                if (ld) {
                  const dashLD = faceHL.treatment === 'dashed' || faceHL.treatment === 'dotted';
                  const zAt = (pt) => plane.A * pt.x + plane.B * pt.y + plane.C;
                  const baseMetaLD = {
                    algorithm: 'scene3d', kind: 'sceneFill',
                    sceneTarget: { ...target, pickPolygon },
                    ...(style.penId ? { penId: style.penId } : {}),
                  };
                  ld.base.forEach((line) => {
                    const pts = line.map((pt) => ({ x: pt.x, y: pt.y, z: zAt(pt) }));
                    const clip = clipper.clipPath(pts, segCtx);
                    emitRuns(clip.runs, baseMetaLD, hiddenTreatment, null, faceTreat);
                  });
                  const hlTreatLD = dashLD
                    ? strokeTreatment({ ...styleParams, lineType: hlLineType(faceHL), wobble: 0, overstroke: false })
                    : faceTreat;
                  const hlMetaLD = {
                    algorithm: 'scene3d', kind: 'sceneFill',
                    sceneTarget: { ...target, pickPolygon, highlight: true },
                    ...(faceHL.penId ? { penId: faceHL.penId } : (style.penId ? { penId: style.penId } : {})),
                  };
                  ld.hl.forEach((line) => {
                    const pts = line.map((pt) => ({ x: pt.x, y: pt.y, z: zAt(pt) }));
                    const clip = clipper.clipPath(pts, segCtx);
                    emitRuns(clip.runs, hlMetaLD, hiddenTreatment, null, hlTreatLD);
                  });
                  return; // lightDriven handled this face
                }
              }
              // O14 — the H zone is the SPECULAR GLINT FACET SET (§5.5.2), not
              // "is this face in the top tone band". Under an ordinary sun no
              // face of a cube ever reached the top band, so this predicate was
              // false for every face and every treatment fell through to the
              // same untreated hatch.
              const faceIsHL = toneOn && faceHL.treatment !== 'blank' && faceHL.treatment !== 'none'
                && faceIsGlint(face.normalWorld, faceWorldCentroid(face), record, styleParams);
              const suppressFill = faceIsHL && (faceHL.treatment === 'burst' || faceHL.treatment === 'altFill');
              if (!suppressFill) {
                const fillParams = styleParams;
                // Draft (live drag) always renders the cheap screen-space hatch so
                // a coalesced frame stays responsive; full quality dispatches the
                // real mapper. Line fills (hatch/crosshatch) hatch IN-PLANE for the
                // 3D read; region fills (contour/spiral/stipple) fill the projected
                // face polygon and are mapped back onto the plane below.
                let lines;
                // Surface-locked faceted fill (contract §12, W3-A): this face's baked marks framed for this pose. One MarkSet per
                // face (spec.sizes.face), so every face keeps its own pick target and HLR owner. null (not eligible, no baker, a
                // bake error) falls through to the pose fill below. Deliberately not gated on `draft`.
                const lockedLines = styleParams.markSpace === 'surface'
                  ? lockedFaceLines(record, face, style, styleParams, faceHL.treatment === 'none', emissiveCoreBlank) : null;
                if (lockedLines) {
                  lines = lockedLines;
                } else if (draft || !REGION_MAPPERS.has(style.mapper)) {
                  // The former `keep` branch (render the highlight face at FULL
                  // density instead of the ladder's cap) is gone with the
                  // treatment: `none` must leave the fill exactly as the ladder
                  // made it, which means not overriding the spacing either.
                  // THE TONE LAW GETS FAMILY A FIRST. A mono law owns the whole
                  // of this facet's fill — the same contract it has on the
                  // curved path, where `monoMapper` short-circuits the family /
                  // terminator-cross / shadow-infill schedule outright, because
                  // its spacing IS the complete tone statement and a second
                  // family would put marks at a clearance the law did not
                  // choose. `null` ⇒ the law is not one this path can run, and
                  // the ordinary faceted hatch below is untouched.
                  lines = faceMonoLines(face, fillParams, face.normalWorld, style.mapper, record)
                    || faceHatchLines(face, fillParams, face.normalWorld, style.mapper === 'crosshatch', record, null);
                } else {
                  lines = faceRegionLines(face, style.mapper, face.normalWorld, fillParams);
                }
                // The glint facet's own treatment. `blank` needs nothing here —
                // spacingBand already capped its coverage to the H step.
                if (faceIsHL && faceHL.treatment === 'sparse') {
                  const step = sparseStepFor(faceHL.density);
                  lines = lines.filter((_, i) => i % step === 0);
                } else if (faceIsHL && faceHL.treatment === 'stippleOut') {
                  const shade = clamp(1 - finite(intensityFn
                    ? intensityFn(face.normalWorld, faceWorldCentroid(face)) : 0, 0), 0, 1);
                  lines = stippleOutLines(lines, faceHL.density, shade);
                }
                const dashHL = faceIsHL && (faceHL.treatment === 'dashed' || faceHL.treatment === 'dotted');
                const emitTreat = dashHL
                  ? strokeTreatment({ ...styleParams, lineType: hlLineType(faceHL), wobble: 0, overstroke: false })
                  : faceTreat;
                const fillMeta = {
                  algorithm: 'scene3d',
                  kind: 'sceneFill',
                  // Face pick surface: with the outline suppressed, the hatch
                  // lines carry the face outline so a click still resolves.
                  sceneTarget: { ...target, pickPolygon, ...(faceIsHL ? { highlight: true } : {}) },
                  // O11 — the highlight pen used to be gated on dashed/dotted only,
                  // so `keep` / `sparse` / `stippleOut` ink came out in the object
                  // pen and read as ordinary (slightly thinner) fill. Any treated
                  // highlight face now carries the highlight pen.
                  ...(faceIsHL && faceHL.penId ? { penId: faceHL.penId } : (style.penId ? { penId: style.penId } : {})),
                };
                // U7 `toneBands`: this face's band picks the pen (faceted shapes tone per face).
                let fillMetaB = fillMeta;
                const faceBandN = outBandCount(styleParams);
                if (faceBandN && !faceIsHL) {
                  if (!bandRanges.has(record)) bandRanges.set(record, toneBandRange(record, record.faces.map((_, i) => i)));
                  const br = bandRanges.get(record);
                  const fi = record.faces.indexOf(face);
                  if (br && br.vals.has(fi)) {
                    const band = toneBandIndex(br.vals.get(fi), br, faceBandN);
                    const bp = toneBandPen(styleParams, band);
                    fillMetaB = { ...fillMeta, toneBand: band, ...(bp ? { penId: bp } : {}) };
                  }
                }
                // Locked marks carry their own camera depth (the frame projects the 3D point); the pose fill is 2D on the face's support plane.
                if (lockedLines) { fillMeta.surfaceLocked = true; if (fillMetaB !== fillMeta) fillMetaB.surfaceLocked = true; }
                lines.forEach((line) => {
                  const pts = line.map((pt) => ({
                    x: pt.x,
                    y: pt.y,
                    z: lockedLines ? pt.z : plane.A * pt.x + plane.B * pt.y + plane.C,
                  }));
                  const fillClip = clipper.clipPath(pts, segCtx);
                  emitRuns(fillClip.runs, withHatchFam(fillMetaB, hatchFamOfLine(line)), hiddenTreatment, null, emitTreat);
                });
              }
            }
          }
        });

        // ── Curved-surface hatch: one continuous fill over the visible
        // front-face region (the silhouette boundary), grouped by hatch style.
        // Per-face hatch fails here — the tessellation faces are smaller than
        // the line spacing — so the fill reads as the whole surface.
        if (!faceted && !emissiveCoreBlank) {
          // Depth-cue reference (interpretation A) for curved prims: the object's
          // screen-depth extent; the front surface reference is the near bound
          // (no per-point front support plane on a wrapped surface — design v1).
          const curveBounds = objDepthBounds(record);
          const groups = new Map();
          // Per-source regions for a fused body (each original flat face and each curved source its own fill region). A curved
          // SUBTRACT out of a faceted primary (box minus sphere / cylinder) keeps the continuous carve path with its per-face
          // tone (U7 / U7b), which is tuned for exactly that shape.
          const csgSources = (record.primitive === 'csg' && record.faceSources
            && (record.csgFaceted || record.csgOp !== 'subtract' || curvedChartParams(objById.get(record.id) || {})))
            ? record.faceSources : null;
          // Faces only share a continuous fill region when every parameter that STEERS that fill matches; this is
          // that key (also read, over ALL faces, by the surface-lock face-style gate below).
          const fillStyleKey = (st) => {
            const sp = st.params || {};
            // The crosshatch family-B controls join the key; for any other mapper they are absent and contribute a
            // constant suffix (same partition, same output).
            const crossKey = st.mapper === 'crosshatch'
              ? `|${finite(sp.crossAngleDelta, 90)}|${finite(sp.crossDensityRatio, 1)}|${sp.tripleHatch === true}` : '';
            return `${st.penId || ''}|${st.mapper}|${finite(sp.fillAngle, 45)}|${finite(sp.fillDensity, 50)}${crossKey}`;
          };
          // G8 — POSE-INDEPENDENT: groups above are built from FRONT faces only, so a back-side override would flip
          // the surface-lock gate mid-orbit. True when the object carries any per-face style override, or more than
          // one distinct fill style over ALL its faces.
          const objectHasFaceStyles = () => {
            const byFace = styleTable && styleTable.byFace;
            const prefix = `${record.id}/`;
            if (byFace && Object.keys(byFace).some((k) => k.startsWith(prefix))) return true;
            const keys = new Set();
            record.faces.forEach((face) => { keys.add(fillStyleKey(styleOf(face))); });
            return keys.size > 1;
          };
          record.faces.forEach((face, idx) => {
            if (!face.front) return;
            // A face whose SCREEN-SPACE projection is edge-on (zero width —
            // e.g. a CSG carve's bore side-wall viewed exactly along its own
            // plane, as in the straight-down-axis box-minus-box fixture) has
            // no usable 2D footprint. It can still read `front === true` on
            // floating-point sign noise around an exactly-perpendicular
            // normal (normalCam.z landing at ~1e-16 instead of an exact 0),
            // but folding it into this record's front-region GROUP corrupts
            // frontRegionBoundary's even-odd edge count (a bogus interior
            // sliver) and drags the group's `nearZ` down to this degenerate
            // face's own centroidZ — which then reads as "behind" the
            // object's real near faces once self-occlusion is armed (F7,
            // record.convex === false), hiding the WHOLE region. HLR's own
            // occluder builder already discards exactly this shape
            // (buildOccluders: "edge-on: zero-width footprint, skip" —
            // fitSupportPlane returns null); mirror that same test here so a
            // face with no real screen footprint never joins the fill group
            // either. Every ordinary (non-degenerate) face keeps its usable
            // plane and is unaffected — byte-identical for every existing
            // torus/sphere/box/CSG fixture that doesn't hit this knife-edge.
            if (!HLR.fitSupportPlane(face.polygon)) return;
            if (csgThinFaces && csgThinFaces.has(idx)) return;
            const st = styleOf(face);
            if (!SURFACE_FILL.has(st.mapper)) return;
            const sp = st.params || {};
            // Faces only share a continuous fill region when every parameter
            // that STEERS that fill matches. The crosshatch family-B controls
            // now do, so they join the key — for any other mapper they are
            // absent and contribute a constant suffix (same partition, same
            // output), and two crosshatch faces only split when they genuinely
            // disagree (which used to render one of them with the other's
            // crossing family).
            const srcKey = csgSources && csgSources[idx] ? `|src:${csgSources[idx]}` : '';
            const key = `${fillStyleKey(st)}${srcKey}`;
            let g = groups.get(key);
            if (!g) { g = { style: st, faces: [], src: csgSources ? csgSources[idx] : null }; groups.set(key, g); }
            g.faces.push(idx);
          });
          // E2 — a curved carve's fill splits per SOURCE FACE: every flat box plane is its own region hatched in that
          // plane's own orientation (the way a plain box hatches), and the smooth cut surface is one more region.
          if (csgCurvedFaces && groups.size) {
            const faceArea = (fi) => {
              const idx = record.faceIndexArrays[fi];
              let a2 = 0;
              for (let i = 0; i < idx.length; i += 1) {
                const P0 = record.projected[idx[i]]; const P1 = record.projected[idx[(i + 1) % idx.length]];
                a2 += P0.x * P1.y - P1.x * P0.y;
              }
              return Math.abs(a2) / 2;
            };
            const split = new Map();
            groups.forEach((g, gkey) => {
              const parts = new Map();
              g.faces.forEach((fi) => {
                const f = record.faces[fi];
                const n = f.normalWorld;
                let ck = 'c';
                if (!csgCurvedFaces.has(fi) && n && Math.hypot(n.x, n.y, n.z) > 0.5) {
                  const c = faceWorldCentroid(f);
                  ck = `p${Math.round(n.x * 100)},${Math.round(n.y * 100)},${Math.round(n.z * 100)}:${Math.round((n.x * c.x + n.y * c.y + n.z * c.z) * 2)}`;
                }
                if (!parts.has(ck)) parts.set(ck, []);
                parts.get(ck).push(fi);
              });
              parts.forEach((faces, ck) => {
                const sub = { style: g.style, faces };
                if (ck === 'c') sub.csgBowl = true;
                if (ck !== 'c') {
                  let rep = faces[0]; let best = -1;
                  faces.forEach((fi) => { const a = faceArea(fi); if (a > best) { best = a; rep = fi; } });
                  const sp = g.style.params || {};
                  const angleRef = styleWrapFlat(sp, 'hatch') ? 'screen'
                    : (sp.angleRef === 'worldUp' ? 'worldUp' : (sp.angleRef === 'light' ? 'light' : 'face'));
                  const rf = record.faces[rep];
                  const scaf = (angleRef === 'screen' || !(best > 0)) ? null : faceUVScaffold(rf, rf.normalWorld);
                  if (scaf) {
                    const base = finite(sp.fillAngle, 45) + ((angleRef === 'worldUp' || angleRef === 'light') ? refAngleInUV(angleRef, scaf) : 0);
                    const r = base * Math.PI / 180;
                    const p0 = scaf.toScreen({ x: 0, y: 0 });
                    const p1 = scaf.toScreen({ x: Math.cos(r) * 10, y: Math.sin(r) * 10 });
                    if (p0 && p1 && Number.isFinite(p0.x) && Number.isFinite(p1.x) && Math.hypot(p1.x - p0.x, p1.y - p0.y) > 1e-4) {
                      sub.angleOverride = Math.atan2(p1.y - p0.y, p1.x - p0.x) * 180 / Math.PI;
                    }
                  }
                }
                split.set(`${gkey}|${ck}`, sub);
              });
            });
            groups.clear();
            split.forEach((v, kk) => groups.set(kk, v));
          }
          // U7b — per-face tone on a CURVED CSG carve: each front face reads its OWN light (threshold band of its own
          // normal), faces of one band share a region (polygon union) hatched at that band's spacing on one group-wide
          // lattice origin. Returns merged lines, or null for ANY doubt (a union fails, area lost, > 8 clusters) so the
          // caller keeps today's single region byte-identically.
          const CSG_SNAPS = [1e-3, 1e-2];
          const csgToneClusterLines = (rec, g, sp, angleDeg, boundary) => {
            const byBand = new Map();
            g.faces.forEach((fi) => {
              const face = rec.faces[fi];
              if (!face || !face.normalWorld) return;
              const I = intensityFn(face.normalWorld, faceWorldCentroid(face));
              const b = Regions.band(I, p.tone);
              if (!byBand.has(b)) byBand.set(b, []);
              byBand.get(b).push(fi);
            });
            if (!byBand.size || byBand.size > 8) return null;
            // Reference area: the plain sum of the front faces' projected polygon areas (the whole-group union can fail on
            // a dense BSP mesh, and any overlap between faces only lowers the union below this sum, which the guard catches).
            let single = 0;
            g.faces.forEach((fi) => {
              const idx = rec.faceIndexArrays[fi];
              if (!Array.isArray(idx) || idx.length < 3) return;
              let a2 = 0;
              for (let i = 0; i < idx.length; i += 1) {
                const P0 = rec.projected[idx[i]]; const P1 = rec.projected[idx[(i + 1) % idx.length]];
                a2 += P0.x * P1.y - P1.x * P0.y;
              }
              single += Math.abs(a2) / 2;
            });
            if (!(single > 0)) return null;
            const f0 = rec.faceIndexArrays[g.faces[0]];
            const snapOrigin = f0 && rec.projected[f0[0]] ? { x: rec.projected[f0[0]].x, y: rec.projected[f0[0]].y } : { x: 0, y: 0 };
            const order = Array.from(byBand.keys()).sort((a, b) => a - b);
            const parts = [];
            let sum = 0;
            for (let i = 0; i < order.length; i += 1) {
              const meta = {};
              let bnd = null;
              for (let k = 0; k < CSG_SNAPS.length && !bnd; k += 1) {
                meta.area = 0;
                bnd = csgFrontUnionBoundary(rec, byBand.get(order[i]), meta, CSG_SNAPS[k], snapOrigin);
              }
              if (!bnd) return null;
              sum += meta.area || 0;
              parts.push({ band: order[i], bnd });
            }
            if (sum < 0.95 * single) return null;
            const projMin = (ang) => {
              const r = ang * Math.PI / 180;
              let m = Infinity;
              boundary.forEach(([a, b]) => [a, b].forEach((pt) => { m = Math.min(m, pt.x * -Math.sin(r) + pt.y * Math.cos(r)); }));
              return m;
            };
            const delta = clamp(finite(sp.crossAngleDelta, 90), 10, 170);
            const ratio = clamp(finite(sp.crossDensityRatio, 1), 0.25, 2);
            const cross = g.style.mapper === 'crosshatch';
            const ph0 = projMin(angleDeg);
            const phB = cross ? projMin(angleDeg + delta) : 0;
            const phT = cross && sp.tripleHatch === true ? projMin(angleDeg + 45) : 0;
            const out = [];
            parts.forEach(({ band, bnd }) => {
              const spc = Math.max(penWidth, hatchSpacing(sp.fillDensity) / coverageGain(band));
              let ls = hatchSegments(bnd, angleDeg, spc, hatchFloorFor(sp.fillDensity), ph0);
              if (cross) {
                hatchSegments(bnd, angleDeg + delta, spc * ratio, undefined, phB).forEach((l) => ls.push(l));
                if (sp.tripleHatch === true && band === 0) {
                  hatchSegments(bnd, angleDeg + 45, spc * ratio, undefined, phT).forEach((l) => ls.push(l));
                }
              }
              if (ls.length) ls = mergeHairlineGaps(ls, 0.35);
              ls.forEach((l) => out.push(l));
            });
            const stats = (Vectura.scene3dStats = Vectura.scene3dStats || {});
            stats.csgToneClusters = parts.length;
            stats.csgToneGroups = (stats.csgToneGroups || 0) + 1;
            return out;
          };
          // U7c — the carved CURVED surface reads as a bowl / bore: instead of one screen-straight hatch family it is ruled by
          // parallel WORLD planes cut through its own triangles (planes parallel to the carved face give concentric rings
          // around a dimple / stacked rings down a bore; crosshatch adds the perpendicular plane family). Ring pitch follows each
          // triangle's own tone band (a stride over the finest lattice), so the lit inner wall is sparse and the far wall dense.
          // Returns null for any doubt so the caller keeps the flat hatch.
          const csgBowlLines = (rec, g, sp, cross) => {
            const faceSet = new Set(g.faces);
            const votes = new Map();
            (rec.edges || []).forEach((e) => {
              if (!e.faces || e.faces.length !== 2) return;
              const a = faceSet.has(e.faces[0]); const b = faceSet.has(e.faces[1]);
              if (a === b) return;
              const fo = rec.faces[a ? e.faces[1] : e.faces[0]];
              const n = fo && fo.normalWorld;
              if (!n || Math.abs(Math.hypot(n.x, n.y, n.z) - 1) > 0.05) return;
              if (csgCurvedFaces && csgCurvedFaces.has(a ? e.faces[1] : e.faces[0])) return;
              const key = `${Math.round(n.x * 50)},${Math.round(n.y * 50)},${Math.round(n.z * 50)}`;
              const v = votes.get(key) || { n: { x: 0, y: 0, z: 0 }, c: 0 };
              v.n.x += n.x; v.n.y += n.y; v.n.z += n.z; v.c += 1;
              votes.set(key, v);
            });
            let best = null;
            votes.forEach((v) => { if (!best || v.c > best.c) best = v; });
            if (!best) return null;
            const bl = Math.hypot(best.n.x, best.n.y, best.n.z);
            if (!(bl > 1e-6)) return null;
            const n0 = { x: best.n.x / bl, y: best.n.y / bl, z: best.n.z / bl };
            const tris = [];
            let wl = 0; let pl = 0;
            g.faces.forEach((fi) => {
              const idx = rec.faceIndexArrays[fi];
              const face = rec.faces[fi];
              if (!Array.isArray(idx) || idx.length < 3 || !face || !face.normalWorld) return;
              const band = (toneOn && typeof intensityFn === 'function')
                ? Regions.band(intensityFn(face.normalWorld, faceWorldCentroid(face)), p.tone) : 0;
              for (let i = 1; i + 1 < idx.length; i += 1) {
                const t = [idx[0], idx[i], idx[i + 1]];
                // Foreshortening of this triangle on screen (projected area / world area, relative to the group's mean scale):
                // a wall seen edge-on packs the same ring ink into little screen area, so its ring stride grows to keep the
                // INK PER SCREEN AREA following the tone band rather than the viewing slant.
                const W0 = rec.world[t[0]]; const W1 = rec.world[t[1]]; const W2 = rec.world[t[2]];
                const P0 = rec.projected[t[0]]; const P1 = rec.projected[t[1]]; const P2 = rec.projected[t[2]];
                const wa = Math.hypot((W1.y - W0.y) * (W2.z - W0.z) - (W1.z - W0.z) * (W2.y - W0.y),
                  (W1.z - W0.z) * (W2.x - W0.x) - (W1.x - W0.x) * (W2.z - W0.z),
                  (W1.x - W0.x) * (W2.y - W0.y) - (W1.y - W0.y) * (W2.x - W0.x)) / 2;
                const pa = Math.abs((P1.x - P0.x) * (P2.y - P0.y) - (P2.x - P0.x) * (P1.y - P0.y)) / 2;
                tris.push({ t, band, wa, pa, nrm: face.normalWorld });
                for (let k = 0; k < 3; k += 1) {
                  const a = rec.world[t[k]]; const b = rec.world[t[(k + 1) % 3]];
                  const A = rec.projected[t[k]]; const B = rec.projected[t[(k + 1) % 3]];
                  wl += Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z); pl += Math.hypot(A.x - B.x, A.y - B.y);
                }
              }
            });
            if (!tris.length || !(wl > 0) || !(pl > 0)) return null;
            const scale = pl / wl;
            // Relative foreshortening per triangle (1 = as facing the camera as the group's best-facing triangle).
            let foreMax = 0;
            tris.forEach((tr) => { tr.fore = tr.wa > 0 ? tr.pa / (tr.wa * scale * scale) : 0; foreMax = Math.max(foreMax, tr.fore); });
            if (!(foreMax > 0)) return null;
            tris.forEach((tr) => { tr.fore = clamp(tr.fore / foreMax, 0.35, 1); });
            const spcOf = (band) => Math.max(penWidth, hatchSpacing(sp.fillDensity) / (toneOn ? coverageGain(band) : 1));
            let spcBase = Infinity;
            tris.forEach((tr) => { spcBase = Math.min(spcBase, spcOf(tr.band)); });
            const ds = 0.5 * spcBase / scale; // rings are foreshortened on screen: pitch them tighter than a flat family
            const up = Math.abs(n0.y) < 0.9 ? { x: 0, y: 1, z: 0 } : { x: 1, y: 0, z: 0 };
            let u = { x: n0.y * up.z - n0.z * up.y, y: n0.z * up.x - n0.x * up.z, z: n0.x * up.y - n0.y * up.x };
            const ul = Math.hypot(u.x, u.y, u.z);
            u = { x: u.x / ul, y: u.y / ul, z: u.z / ul };
            const crossRatio = clamp(finite(sp.crossDensityRatio, 1), 0.25, 2);
            // U7d — a SPHERICAL carve (dimple) is ruled by SURFACE distance, not plane offset: rings at equal arc length from
            // the bowl's deepest point (so the floor fills as evenly as the wall) and, for crosshatch, meridians through the
            // bowl axis, thinned toward the pole (halving the count at each octave) so the grid stays even. Any other curved
            // carve (bore) keeps the plane family above, untouched. A least-squares sphere fit that does not hold (residual) falls back.
            const sphereFit = (() => {
              const seen = new Set(); const P = [];
              tris.forEach((tr) => tr.t.forEach((vi) => { if (!seen.has(vi)) { seen.add(vi); P.push(rec.world[vi]); } }));
              if (P.length < 12) return null;
              const M = [[0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0]]; const rhs = [0, 0, 0, 0];
              P.forEach((q) => {
                const row = [2 * q.x, 2 * q.y, 2 * q.z, 1]; const y = q.x * q.x + q.y * q.y + q.z * q.z;
                for (let i = 0; i < 4; i += 1) { rhs[i] += row[i] * y; for (let j = 0; j < 4; j += 1) M[i][j] += row[i] * row[j]; }
              });
              for (let i = 0; i < 4; i += 1) {
                let piv = i;
                for (let r = i + 1; r < 4; r += 1) if (Math.abs(M[r][i]) > Math.abs(M[piv][i])) piv = r;
                if (Math.abs(M[piv][i]) < 1e-9) return null;
                [M[i], M[piv]] = [M[piv], M[i]]; [rhs[i], rhs[piv]] = [rhs[piv], rhs[i]];
                for (let r = i + 1; r < 4; r += 1) {
                  const f = M[r][i] / M[i][i];
                  for (let c2 = i; c2 < 4; c2 += 1) M[r][c2] -= f * M[i][c2];
                  rhs[r] -= f * rhs[i];
                }
              }
              const x = [0, 0, 0, 0];
              for (let i = 3; i >= 0; i -= 1) {
                let v = rhs[i];
                for (let j = i + 1; j < 4; j += 1) v -= M[i][j] * x[j];
                x[i] = v / M[i][i];
              }
              const R2 = x[3] + x[0] * x[0] + x[1] * x[1] + x[2] * x[2];
              if (!(R2 > 0)) return null;
              const R = Math.sqrt(R2); const c = { x: x[0], y: x[1], z: x[2] };
              let err = 0; let mx = { x: 0, y: 0, z: 0 };
              P.forEach((q) => { const e = Math.hypot(q.x - c.x, q.y - c.y, q.z - c.z) - R; err += e * e; mx = { x: mx.x + q.x, y: mx.y + q.y, z: mx.z + q.z }; });
              if (Math.sqrt(err / P.length) > 0.004 * R) return null;
              const ax = { x: mx.x / P.length - c.x, y: mx.y / P.length - c.y, z: mx.z / P.length - c.z };
              const al = Math.hypot(ax.x, ax.y, ax.z);
              if (!(al > 1e-6)) return null;
              return { c, R, a: { x: ax.x / al, y: ax.y / al, z: ax.z / al } };
            })();
            const planeVals = (fam) => (tr) => tr.t.map((vi) => { const w = rec.world[vi]; return w.x * fam.n.x + w.y * fam.n.y + w.z * fam.n.z; });
            // U7f — a CYLINDRICAL carve (bore) gets the same treatment: axis from the wall normals (the direction they never
            // point along), then a least-squares circle of the vertices projected across it. Rings are true circles at equal
            // steps along the axis, crosshatch lines are true straight generators; both sampled, projected and depth-clipped.
            const cylFit = (() => {
              if (sphereFit) return null;
              // Axis = the direction the wall normals never point along (smallest eigenvector of their covariance); a second pass
              // keeps only the wall triangles, so a stray cap sliver cannot tilt it.
              const axisOf = (keep) => {
                const M = [[0, 0, 0], [0, 0, 0], [0, 0, 0]];
                tris.forEach((tr) => {
                  const n = tr.nrm; if (!n || !keep(n)) return;
                  const l = Math.hypot(n.x, n.y, n.z); if (!(l > 0.5)) return;
                  const q = [n.x / l, n.y / l, n.z / l];
                  for (let i = 0; i < 3; i += 1) for (let j = 0; j < 3; j += 1) M[i][j] += tr.wa * q[i] * q[j];
                });
                const trc = M[0][0] + M[1][1] + M[2][2];
                if (!(trc > 0)) return null;
                let ax = [0.57735, 0.57735, 0.57735];
                for (let it = 0; it < 200; it += 1) {
                  const nx = [0, 0, 0];
                  for (let i = 0; i < 3; i += 1) { nx[i] = trc * ax[i]; for (let j = 0; j < 3; j += 1) nx[i] -= M[i][j] * ax[j]; }
                  const l = Math.hypot(nx[0], nx[1], nx[2]); if (!(l > 1e-12)) return null;
                  ax = [nx[0] / l, nx[1] / l, nx[2] / l];
                }
                return { x: ax[0], y: ax[1], z: ax[2] };
              };
              let A = axisOf(() => true);
              if (!A) return null;
              A = axisOf((n) => Math.abs((n.x * A.x + n.y * A.y + n.z * A.z) / (Math.hypot(n.x, n.y, n.z) || 1)) < 0.25) || A;
              // the wall normals must really be perpendicular to the axis (a flat or doubly curved patch is not a bore)
              let perp = 0; let tot = 0;
              tris.forEach((tr) => { const n = tr.nrm; if (!n) return; const l = Math.hypot(n.x, n.y, n.z); if (!(l > 0.5)) return; perp += tr.wa * Math.abs((n.x * A.x + n.y * A.y + n.z * A.z) / l); tot += tr.wa; });
              if (!(tot > 0) || perp / tot > 0.03) return null;
              const ref = Math.abs(A.y) < 0.9 ? { x: 0, y: 1, z: 0 } : { x: 1, y: 0, z: 0 };
              let U = { x: A.y * ref.z - A.z * ref.y, y: A.z * ref.x - A.x * ref.z, z: A.x * ref.y - A.y * ref.x };
              const ul2 = Math.hypot(U.x, U.y, U.z); U = { x: U.x / ul2, y: U.y / ul2, z: U.z / ul2 };
              const V3 = { x: A.y * U.z - A.z * U.y, y: A.z * U.x - A.x * U.z, z: A.x * U.y - A.y * U.x };
              const seen = new Set(); const P = [];
              // Only the wall triangles (normal ~perpendicular to the axis) sit on the cylinder; the odd cap sliver does not.
              tris.forEach((tr) => { const n = tr.nrm; if (!n) return; const l = Math.hypot(n.x, n.y, n.z); if (!(l > 0.5) || Math.abs((n.x * A.x + n.y * A.y + n.z * A.z) / l) > 0.25) return; tr.t.forEach((vi) => { if (!seen.has(vi)) { seen.add(vi); const w = rec.world[vi]; P.push({ x: w.x * U.x + w.y * U.y + w.z * U.z, y: w.x * V3.x + w.y * V3.y + w.z * V3.z, h: w.x * A.x + w.y * A.y + w.z * A.z }); } }); });
              if (P.length < 12) return null;
              const N3 = [[0, 0, 0], [0, 0, 0], [0, 0, 0]]; const r3 = [0, 0, 0];
              P.forEach((q) => { const row = [2 * q.x, 2 * q.y, 1]; const y = q.x * q.x + q.y * q.y; for (let i = 0; i < 3; i += 1) { r3[i] += row[i] * y; for (let j = 0; j < 3; j += 1) N3[i][j] += row[i] * row[j]; } });
              for (let i = 0; i < 3; i += 1) {
                let piv = i; for (let r = i + 1; r < 3; r += 1) if (Math.abs(N3[r][i]) > Math.abs(N3[piv][i])) piv = r;
                if (Math.abs(N3[piv][i]) < 1e-9) return null;
                [N3[i], N3[piv]] = [N3[piv], N3[i]]; [r3[i], r3[piv]] = [r3[piv], r3[i]];
                for (let r = i + 1; r < 3; r += 1) { const f = N3[r][i] / N3[i][i]; for (let c2 = i; c2 < 3; c2 += 1) N3[r][c2] -= f * N3[i][c2]; r3[r] -= f * r3[i]; }
              }
              const xs = [0, 0, 0];
              for (let i = 2; i >= 0; i -= 1) { let v = r3[i]; for (let j = i + 1; j < 3; j += 1) v -= N3[i][j] * xs[j]; xs[i] = v / N3[i][i]; }
              const R2 = xs[2] + xs[0] * xs[0] + xs[1] * xs[1];
              if (!(R2 > 0)) return null;
              const R = Math.sqrt(R2);
              let err = 0; let hMin = Infinity; let hMax = -Infinity;
              P.forEach((q) => { const e = Math.hypot(q.x - xs[0], q.y - xs[1]) - R; err += e * e; hMin = Math.min(hMin, q.h); hMax = Math.max(hMax, q.h); });
              if (Math.sqrt(err / P.length) > 0.004 * R || !(hMax > hMin)) return null;
              const O = { x: xs[0] * U.x + xs[1] * V3.x, y: xs[0] * U.y + xs[1] * V3.y, z: xs[0] * U.z + xs[1] * V3.z };
              return { O, A, U, V: V3, R, hMin, hMax };
            })();
            // One descriptor per analytic surface: pointAt(a, b) -> world point + outward-of-solid normal; rings sit at a = k*dA
            // (b sweeps the full turn), lines sit at b = m/Nmax of a turn (a sweeps [aLo, aHi]).
            const dsArc0 = 0.36 * spcBase / scale; // surface (arc) pitch of the finest ring
            const analytic = (() => {
              if (sphereFit) {
                const { c, R, a } = sphereFit;
                const ref = Math.abs(a.y) < 0.9 ? { x: 0, y: 1, z: 0 } : { x: 1, y: 0, z: 0 };
                let e1 = { x: a.y * ref.z - a.z * ref.y, y: a.z * ref.x - a.x * ref.z, z: a.x * ref.y - a.y * ref.x };
                const el = Math.hypot(e1.x, e1.y, e1.z); e1 = { x: e1.x / el, y: e1.y / el, z: e1.z / el };
                const e2 = { x: a.y * e1.z - a.z * e1.y, y: a.z * e1.x - a.x * e1.z, z: a.x * e1.y - a.y * e1.x };
                let thMax = 0;
                tris.forEach((tr) => tr.t.forEach((vi) => {
                  const w = rec.world[vi]; const vx = w.x - c.x; const vy = w.y - c.y; const vz = w.z - c.z;
                  thMax = Math.max(thMax, Math.acos(clamp((vx * a.x + vy * a.y + vz * a.z) / (Math.hypot(vx, vy, vz) || 1), -1, 1)));
                }));
                const dA = dsArc0 / R;
                return {
                  R, dA, kLo: 1, kHi: Math.floor((thMax + 1e-6) / dA), aLo: 1e-4, aHi: thMax, aStep: 0.5 * Math.PI / 180,
                  pointAt: (th, psi) => {
                    const st = Math.sin(th); const ct = Math.cos(th); const cp = Math.cos(psi); const sp2 = Math.sin(psi);
                    const dx = ct * a.x + st * (cp * e1.x + sp2 * e2.x); const dy = ct * a.y + st * (cp * e1.y + sp2 * e2.y); const dz = ct * a.z + st * (cp * e1.z + sp2 * e2.z);
                    return { w: { x: c.x + R * dx, y: c.y + R * dy, z: c.z + R * dz }, n: { x: -dx, y: -dy, z: -dz } };
                  },
                  lineKeep: (q, m, Nmax, stride, ratio) => {
                    if (R * q.a < 0.6 * dsArc0) return false; // the pole is left to the innermost ring
                    const n = (2 * Math.PI * R * Math.sin(q.a)) / (dsArc0 * stride * ratio);
                    const cnt = clamp(2 ** Math.round(Math.log2(Math.max(1, n))), 1, Nmax);
                    return m % (Nmax / cnt) === 0;
                  },
                };
              }
              if (cylFit) {
                const { O, A, U, V, R, hMin, hMax } = cylFit;
                return {
                  R, dA: dsArc0, kLo: Math.ceil(hMin / dsArc0), kHi: Math.floor(hMax / dsArc0), aLo: hMin, aHi: hMax, aStep: Math.max(0.05, (hMax - hMin) / 200),
                  pointAt: (h, psi) => {
                    const cp = Math.cos(psi); const sp2 = Math.sin(psi);
                    const rx = cp * U.x + sp2 * V.x; const ry = cp * U.y + sp2 * V.y; const rz = cp * U.z + sp2 * V.z;
                    return { w: { x: O.x + h * A.x + R * rx, y: O.y + h * A.y + R * ry, z: O.z + h * A.z + R * rz }, n: { x: -rx, y: -ry, z: -rz } };
                  },
                  lineKeep: (q, m, Nmax, stride, ratio) => {
                    const n = (2 * Math.PI * R) / (dsArc0 * stride * ratio);
                    const cnt = clamp(2 ** Math.round(Math.log2(Math.max(1, n))), 1, Nmax);
                    return m % (Nmax / cnt) === 0;
                  },
                };
              }
              return null;
            })();
            if (analytic && typeof scene.projectWorld === 'function') {
              const lines = (() => {
                const { R, dA, kLo, kHi, aLo, aHi, aStep, pointAt, lineKeep } = analytic;
                const dsArc = dsArc0;
                const depthAt = csgSurfaceDepthFn(rec, g.faces);
                if (!depthAt) return null;
                const tolZ = 0.05 * R * scale;
                const EPS = 1e-3 * R;
                // One analytic surface sample: its screen point, whether it lies on the carved front surface, and its tone
                // stride (band x foreshortening), exactly the quantities the old per-triangle path used.
                const sampleAt = (a, b) => {
                  const { w, n } = pointAt(a, b);
                  const P = scene.projectWorld(w);
                  if (!P || !Number.isFinite(P.x) || !Number.isFinite(P.y)) return null;
                  const Z = depthAt(P.x, P.y);
                  const inside = Z !== null && Math.abs(Z - P.z) < tolZ;
                  if (!inside) return { x: P.x, y: P.y, inside: false };
                  const Pn = scene.projectWorld({ x: w.x + n.x * EPS, y: w.y + n.y * EPS, z: w.z + n.z * EPS });
                  const fore = clamp(Pn ? Math.abs(Pn.z - P.z) / EPS : 1, 0.35, 1);
                  const band = (toneOn && typeof intensityFn === 'function') ? Regions.band(intensityFn(n, w), p.tone) : 0;
                  // Fractional stride (ring k is drawn when it crosses a multiple of it), so the tone ladder is not rounded to whole rings;
                  // the tone ratio is shaped (^1.5) so the dark side reads clearly denser than the lit side, and foreshortening is
                  // corrected by its square root (full correction over-thins the steep wall).
                  return { x: P.x, y: P.y, inside: true, stride: Math.max(1, Math.round(2 * (spcOf(band) / spcBase) ** 1.5 / Math.sqrt(fore)) / 2), a }; // half-ring steps, so a ring does not flicker along its length
                };
                const out = [];
                // Split a sampled curve into runs where `keep` holds; the ends of a run sit on the last kept sample, so strokes
                // stay as smooth as the sampling (never re-meshed).
                const runsOf = (samples, keep, closed) => {
                  const ok = (q) => !!(q && q.inside && keep(q));
                  let runs = []; let cur = [];
                  samples.forEach((q) => { if (ok(q)) cur.push({ x: q.x, y: q.y }); else { if (cur.length) runs.push(cur); cur = []; } });
                  if (cur.length) runs.push(cur);
                  if (closed && runs.length > 1 && ok(samples[0]) && ok(samples[samples.length - 1])) {
                    const first = runs.shift(); runs[runs.length - 1] = runs[runs.length - 1].concat(first); // the ring's seam
                  }
                  runs = runs.filter((r) => r.length > 1);
                  // A stroke shorter than ~1.5 pen widths is a fleck, not a mark.
                  return runs.filter((r) => { let len = 0; for (let i = 1; i < r.length; i += 1) len += Math.hypot(r[i].x - r[i - 1].x, r[i].y - r[i - 1].y); return len >= 1.5 * penWidth + 0.3; });
                };
                const DPSI = Math.PI / 180;
                for (let k = kLo; k <= kHi; k += 1) {
                  const row = [];
                  for (let i = 0; i <= 360; i += 1) row.push(sampleAt(k * dA, i * DPSI));
                  runsOf(row, (q) => Math.floor(k / q.stride + 1e-9) > Math.floor((k - 1) / q.stride + 1e-9), true).forEach((r) => out.push(r));
                }
                if (cross) {
                  const Nmax = clamp(2 ** Math.ceil(Math.log2(Math.max(2, 2 * Math.PI * R / (dsArc * crossRatio)))), 2, 256);
                  const nA = Math.max(2, Math.ceil((aHi - aLo) / aStep));
                  for (let m = 0; m < Nmax; m += 1) {
                    const row = [];
                    const psi = (2 * Math.PI * m) / Nmax;
                    for (let i = 0; i <= nA; i += 1) row.push(sampleAt(aLo + ((aHi - aLo) * i) / nA, psi));
                    runsOf(row, (q) => lineKeep(q, m, Nmax, q.stride, crossRatio), false).forEach((r) => out.push(r));
                  }
                }
                return out;
              })();
              if (lines && lines.length) {
                const st0 = (Vectura.scene3dStats = Vectura.scene3dStats || {});
                st0.csgBowlGroups = (st0.csgBowlGroups || 0) + 1;
                st0.csgBowlAnalytic = (st0.csgBowlAnalytic || 0) + 1;
                return lines;
              }
            }
            let fams;
            {
              fams = [{ vals: planeVals({ n: n0 }), dd: ds, emit: (tr, k) => { const st = Math.max(1, Math.round(spcOf(tr.band) / spcBase / tr.fore)); return ((k % st) + st) % st === 0; } }];
              if (cross) fams.push({ vals: planeVals({ n: u }), dd: ds * crossRatio, emit: (tr, k) => { const st = Math.max(1, Math.round(spcOf(tr.band) / spcBase / tr.fore)); return ((k % st) + st) % st === 0; } });
            }
            const out = [];
            const Q = 1e4;
            fams.forEach((fam) => {
              const dd = fam.dd;
              const planes = new Map();
              tris.forEach((tr) => {
                const d = fam.vals(tr);
                if (!d) return;
                const lo = Math.min(d[0], d[1], d[2]); const hi = Math.max(d[0], d[1], d[2]);
                for (let k = Math.ceil(lo / dd); k * dd <= hi; k += 1) {
                  if (!fam.emit(tr, k)) continue;
                  const lvl = k * dd;
                  const pts = [];
                  for (let e = 0; e < 3; e += 1) {
                    const i0 = tr.t[e]; const i1 = tr.t[(e + 1) % 3];
                    const d0 = d[e]; const d1 = d[(e + 1) % 3];
                    if ((d0 - lvl) * (d1 - lvl) > 0 || d0 === d1) continue;
                    const lo2 = i0 < i1; const a2 = lo2 ? i0 : i1; const b2 = lo2 ? i1 : i0;
                    const da = lo2 ? d0 : d1; const db = lo2 ? d1 : d0;
                    const f = (lvl - da) / (db - da);
                    if (f < 0 || f > 1) continue;
                    const A = rec.projected[a2]; const B = rec.projected[b2];
                    pts.push({ x: A.x + (B.x - A.x) * f, y: A.y + (B.y - A.y) * f });
                  }
                  if (pts.length >= 2 && Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y) > 1e-6) {
                    if (!planes.has(k)) planes.set(k, []);
                    planes.get(k).push([pts[0], pts[1]]);
                  }
                }
              });
              planes.forEach((segs) => {
                const key = (q) => `${Math.round(q.x * Q)},${Math.round(q.y * Q)}`;
                const ends = new Map();
                segs.forEach((sg, i) => sg.forEach((q) => { const kk = key(q); if (!ends.has(kk)) ends.set(kk, []); ends.get(kk).push(i); }));
                const used = new Array(segs.length).fill(false);
                const grow = (line, atEnd) => {
                  for (;;) {
                    const tip = atEnd ? line[line.length - 1] : line[0];
                    const cand = (ends.get(key(tip)) || []).find((i) => !used[i]);
                    if (cand === undefined) return;
                    used[cand] = true;
                    const sg = segs[cand];
                    const nxt = key(sg[0]) === key(tip) ? sg[1] : sg[0];
                    if (atEnd) line.push(nxt); else line.unshift(nxt);
                  }
                };
                segs.forEach((sg, i) => {
                  if (used[i]) return;
                  used[i] = true;
                  const line = [sg[0], sg[1]];
                  grow(line, true); grow(line, false);
                  if (line.length >= 2) out.push(line);
                });
              });
            });
            const stats = (Vectura.scene3dStats = Vectura.scene3dStats || {});
            stats.csgBowlGroups = (stats.csgBowlGroups || 0) + 1;
            return out.length ? out : null;
          };
          groups.forEach((g) => {
            // U7: a curved carve's boundary comes from a polygon union (faceted CSG, every other primitive: unchanged).
            const boundary = (record.primitive === 'csg' && !record.csgFaceted && csgFrontUnionBoundary(record, g.faces))
              || frontRegionBoundary(record, g.faces);
            if (!boundary.length) return;
            const sp = g.style.params || {};
            const angleDeg = Number.isFinite(g.angleOverride) ? g.angleOverride : finite(sp.fillAngle, 45);
            // Curved surface (v1): sample intensity from the GROUP's mean world
            // normal — one spacing for the whole continuous region, deterministic.
            let spacing = hatchSpacing(sp.fillDensity);
            let darkBand = false;
            if (toneOn) {
              let mx = 0; let my = 0; let mz = 0; let cnt = 0;
              // Per-sample point/spot sampling: sample the light at EACH face's
              // own world centroid (not one region centroid) and take the region's
              // brightest reading. A large curved object partly within a near
              // point/spot light no longer collapses to a dark averaged-centroid
              // band — its lit side sets the fallback spacing, matching the
              // per-sample gradient SurfaceFill already wraps onto the surface.
              // Directional lights ignore the world point, so every per-face
              // reading equals intensity(meanN) ⇒ this max is byte-identical to
              // the old single sample (position-independent regression safety).
              let bestI = 0;
              g.faces.forEach((fi) => {
                const face = record.faces[fi];
                const n = face && face.normalWorld;
                if (n) { mx += n.x; my += n.y; mz += n.z; cnt += 1; }
              });
              const meanN = cnt ? { x: mx / cnt, y: my / cnt, z: mz / cnt } : { x: 0, y: 0, z: 1 };
              g.faces.forEach((fi) => {
                const I = intensityFn(meanN, faceWorldCentroid(record.faces[fi]));
                if (I > bestI) bestI = I;
              });
              const bandIdx = Regions.band(bestI, p.tone);
              // Density authoritative, tone a multiplier (Phase-1 density fix) —
              // same law as spacingBand so faceted + curved fills respond alike.
              spacing = Math.max(penWidth, hatchSpacing(sp.fillDensity) / coverageGain(bandIdx));
              darkBand = bandIdx === 0;
            }
            // FULL QUALITY: wrap the fill around the parametric surface so it
            // reads as a 3D form, with per-sample tone (dark→dense, brightest
            // band left blank = the highlight). Falls back to the flat
            // silhouette fill on draft frames or an unsupported primitive.
            let lines = null;
            let csgToneDone = false;
            // spiralMode 'flatClip' opts out of the wrapped surface helix and
            // fills the projected silhouette with the SAME clipped Archimedean
            // spiral the faceted path uses; 'surfaceHelix' (default curved) wraps
            // the parametric form. Non-spiral mappers are unaffected.
            const spiralFlatClip = g.style.mapper === 'spiral' && styleWrapFlat(sp, 'spiral');
            // contourStyle 'region' opts a curved prim OUT of the parametric
            // parallels (SurfaceFill) into the flat silhouette inset rings — a
            // structurally different, topographic contour. 'surface' (default)
            // keeps the wrapped parallels. Non-contour mappers are unaffected.
            const contourRegion = g.style.mapper === 'contour' && styleWrapFlat(sp, 'contour');
            // A fused body's parametric chart only describes its PRIMARY curved
            // operand; every other region (flat faces, cut walls, a second
            // curved operand) takes the flat region fill instead.
            const chartOwnsGroup = !csgSources || g.src === `curved:${record.id}`;
            const chartParams = !draft && SurfaceFill && !spiralFlatClip && !contourRegion && chartOwnsGroup
              ? curvedChartParams(objById.get(record.id) || {}) : null;
            // X-ray: ask SurfaceFill for the far surface too (a tagged, sparser
            // back family) so a hatched sphere shows through (Phase 6, THE FIX).
            const grpXray = xrayOn ? xrayCfg(sp) : null;
            // Depth cue (interpretation A): density mode asks SurfaceFill for the
            // FULL back family (backDensity 1) and thins it per-line by depth at
            // emit; weight/off keep the flat reduced family. 'off' ⇒ byte-identical.
            const grpCue = grpXray ? grpXray.depthCue : 'off';
            const grpCueDensity = grpCue === 'density' || grpCue === 'both';
            const grpCueWeight = grpCue === 'weight' || grpCue === 'both';
            // Highlight (Phase 4): a non-'blank' treatment engages the per-sample
            // band classifier inside SurfaceFill (keep/dashed/dotted/sparse/
            // stippleOut). altFill/burst drop here and are drawn by the region
            // pass below. Only meaningful with tone on.
            const grpHL = highlightCfg(sp);
            // I8 — lightDriven engages the highlight path even with the 'blank'
            // treatment (blank in lightDriven = a graded blank glint), and adds
            // per-sample shadow grading. perFace + blank stays the no-op.
            // `none` — the total highlight bypass (Jay, 2026-08-09): no ink may
            // be removed, thinned, re-spaced, dashed, re-penned or re-tagged on a
            // highlight's account, and the glint cap must not fire. It outranks
            // lightDriven, which is a highlight PLACEMENT mode, not a treatment.
            const grpHLOff = grpHL.treatment === 'none';
            const grpLD = toneOn && !grpHLOff && grpHL.mode === 'lightDriven';
            const hlActive = toneOn && !grpHLOff && (grpHL.treatment !== 'blank' || grpLD);
            // Shadow sensitivity applies in BOTH modes (default 1 = no-op).
            const grpShadowSens = toneOn ? grpHL.shadowSensitivity : 1;
            // Surface-locked fill (contract §12): a baked MarkSet framed for this pose. It replaces buildObject's
            // lines; the clip/emit loop below is unchanged. null (not eligible, no baker, a bake error) falls
            // through to today's path. Deliberately not gated on `draft`.
            const SurfaceLock = Vectura.Scene3D.SurfaceLock;
            let lockedFill = false;
            const lockFaceStyles = sp.markSpace === 'surface' ? objectHasFaceStyles() : false;
            if (sp.markSpace === 'surface' && SurfaceLock && SurfaceFill && groups.size <= 1 && !lockFaceStyles
              && !spiralFlatClip && !contourRegion) {
              const lockObj = objById.get(record.id);
              const spec = surfaceLockSpec(record, lockObj, g, sp);
              if (spec && SurfaceLock.effectiveMarkSpace(sp, {
                spec,
                faceStyles: lockFaceStyles,
                mapper: g.style.mapper,
                visibility: record.visibility,
                emissiveCoreBlank,
                csgCarve: record.primitive === 'csg',
                receiveShadow: typeof shadowFn === 'function' && objectReceives(record.id),
                areaLight: (p.lights || []).some((l) => l && l.type === 'area'),
              }) === 'surface') {
                const ms = SurfaceLock.bake(spec);
                if (ms) {
                  // toneKey: identifies everything the tone function reads besides the camera, so a frame may reuse
                  // evaluations across camera moves (FX-A). null (never reuse) under a shadow caster or a depth fade.
                  const ta = lockToneArgs(spec, lockObj, grpHLOff);
                  lines = SurfaceLock.frame([ms],
                    SurfaceLock.poseOf(lockObj.transform, p.camera, bounds),
                    {
                      toneFn: ta.toneFn,
                      toneKey: ta.toneKey,
                      tone: ta.tone,
                      penWidth,
                      objectId: record.id,
                      toneModel: ta.toneModel,
                    });
                  lockedFill = Array.isArray(lines);
                }
              }
            }
            if (chartParams && !lines) {
              lines = SurfaceFill.buildObject({
                mode: chartParams.mode,
                sizes: chartParams.sizes,
                detail: chartParams.detail,
                // F7 — let ribbonize (surface-fill.js) pre-split a ruling's
                // centreline at the visible/self-occluded boundary BEFORE it
                // builds outline/wall/PenFill geometry for it, using the SAME
                // clipper.hiddenAt oracle the post-hoc clip below uses. `null`
                // for a convex object (record.convex — see scene.js's
                // isConvexObject): its own front surface can never occlude
                // itself, so this is skipped outright, zero added cost.
                selfOcclusionTest: record.convex ? null : (x, y, z) => clipper.hiddenAt(
                  x, y, z, { objectId: record.id, selfOcclude: true, analyticOccluder: torusAnalyticHidden }),
                // Style-tab Fidelity — SAMPLING DENSITY along each fill line
                // (points), not mesh tessellation (facets, still `detail`).
                // Default 1 ⇒ byte-identical.
                fillFidelity: finite(sp.fillFidelity, 1),
                transform: (objById.get(record.id) || {}).transform,
                applyTransform: Scene.applyObjectTransform,
                projectWorld: scene.projectWorld,
                camAngles: scene.camera,
                mapper: g.style.mapper,
                fillAngle: angleDeg,
                fillDensity: finite(sp.fillDensity, 50),
                // The surface-fill TONE LAW, per style group. `undefined` (an old
                // document, or a face override that predates the control) leaves
                // buildObject on its committed default — see surface-fill.js's
                // per-call TONE_ALGO resolution. Not clamped here on purpose:
                // buildObject owns validation against Vectura.SCENE3D_TONE_LAWS.
                // Fill-collapse U0 — resolve (survivor + collapse params) or a
                // raw alias id to the internal id here, one chokepoint for
                // every curved dispatch. Identity when `sp` names no collapse
                // (every id today; see resolveToneLaw's own contract).
                toneLaw: Params.resolveToneLaw(sp),
                toneQuantLevels: sp.toneQuantLevels,
                toneFlowMode: sp.toneFlowMode,
                // U4b: mono-law Density / turingStripe alignment, and the
                // legacy marker that keeps a migrated contField* document on
                // its original L*-linear curve (see cfWantedPitch).
                densityScale: monoDensityScale(monoDensityOf(sp), isToneV2(p)),
                stripeAlign: sp.stripeAlign,
                fieldCurve: sp.fieldCurve,
                // U6: artistic controls. Absent keys keep every engine literal.
                chainMarks: sp.chainMarks,
                patternMaturity: sp.patternMaturity,
                stripeScale: sp.stripeScale,
                wrapOriginX: sp.wrapOriginX,
                wrapOriginY: sp.wrapOriginY,
                nibAngleDeg: sp.nibAngleDeg,
                nibContrast: sp.nibContrast,
                taperLength: sp.taperLength,
                taperTipWidth: sp.taperTipWidth,
                taperSoftness: sp.taperSoftness,
                waveLength: sp.waveLength,
                waveCrest: sp.waveCrest,
                // C4 — how a RIBBON LAW fills its ribbon's interior once the
                // outline is drawn ('spiral' | 'concentric' | 'serpentine' |
                // 'contourParallel'). Forwarded verbatim, for exactly the
                // reason toneLaw is: buildObject owns validation against its
                // own roster, so an old document or an unknown id degrades in
                // ONE place instead of two. Inert under every non-ribbon law.
                // ...and it is read off the LAYER (`p`), not the style cascade
                // (`sp`). W4 writes it to ALGO_DEFAULTS.scene3d.strokeFillStyle
                // — the context bar and the scene3d panel both say so in as many
                // words — so `sp.strokeFillStyle` is a key nothing ever sets and
                // every ribbon filled itself at the default. Measured in the app
                // before this line changed: spiral and concentric produced
                // byte-identical frames and identical ink (19294.0 mm). `sp`
                // stays as an override for a future per-style reading; the
                // layer's value is the one that exists today.
                strokeFillStyle: sp.strokeFillStyle || p.strokeFillStyle,
                // Crosshatch family-B controls. They were already live on faceted
                // geometry and on the flat silhouette fallback below, but were
                // never handed to the curved fill — so on every chart-wrapped
                // primitive the crossing family was hard-wired at +90, at family
                // A's density, with no triple pass. Same clamps, same meaning as
                // crossFamilies(): +delta, spacing × ratio, and the third pass
                // only in the DARKEST tone band (the gate lives here, exactly as
                // it does for the faceted path).
                cross: g.style.mapper === 'crosshatch' ? {
                  angleDelta: clamp(finite(sp.crossAngleDelta, 90), 10, 170),
                  densityRatio: clamp(finite(sp.crossDensityRatio, 1), 0.25, 2),
                  triple: sp.tripleHatch === true && darkBand,
                } : null,
                // Spiral controls (I14): wire angleOffset / eccentricity / centre /
                // axis-snap into the wrapped surfaceHelix so each visibly changes the
                // spiral on curved primitives (they were previously only read by the
                // faceted flat-clip path). Every default is a strict no-op.
                spiral: g.style.mapper === 'spiral' ? {
                  offset: finite(sp.spiralAngleOffset, 0),
                  eccentricity: Number.isFinite(sp.spiralEccentricity) ? clamp(sp.spiralEccentricity, 0.3, 3) : undefined,
                  center: sp.spiralCenter === 'bboxCenter' ? 'bboxCenter' : 'centroid',
                  axisSnap: sp.axisSnap === true,
                } : null,
                // Stipple mark controls (Phase 2) — absent ⇒ legacy dot (no-op).
                dotShape: sp.dotShape,
                dotAngle: finite(sp.dotAngle, 0),
                dotSize: Number.isFinite(sp.dotSize) ? clamp(sp.dotSize, 0.1, 3) : undefined,
                // U4b item 7: curved stipple honours Jitter (absent = lattice).
                stippleJitter: Number.isFinite(sp.stippleJitter) ? clamp(sp.stippleJitter, 0, 100) : undefined,
                toneOn,
                intensityFn,
                // Pass the tone LADDER so SurfaceFill quantizes each sample into
                // band → coverage (not a purely geometric (i+0.5)/count dither):
                // band count, thresholds, coverage ladder, and the specular glint
                // cap all steer the curved fill (items 1+2). Directionally the
                // fill stays dark→dense / bright→sparse (blank cap = highlight).
                tone: p.tone,
                // The FORM-ZONE context (§5.1–§5.3). Handing the curved fill the
                // lights and the object's own footing lets it classify H/L/M/T/F/R
                // through the SAME Regions.formZone the faceted path uses — which
                // is the only reason a cube, a low-poly sphere and a capsule under
                // one light now agree (the I27 parity contract).
                formZone: toneOn ? { lights: activeLights, ground: recordGround(record) } : null,
                // The line budget is floored off the pen so the ladder has a grid
                // to stand on (§5.4 #1); without a pen width it stays exactly
                // `lineCountFor(density)`.
                // F5 law draft: a mono law's whole lattice (pitch, spacing grid,
                // reaction-diffusion cells, seeds) is pen-derived, so a scaled
                // pen coarsens it uniformly and keeps its character.
                penWidth: lawDraft && isMonoToneLaw(Params.resolveToneLaw(sp))
                  ? penWidth * MONO_DRAFT_PEN_SCALE : penWidth,
                // F5 law draft: coarser mono chart lattice / seeds (null otherwise).
                substrateDraft: lawDraft && isMonoToneLaw(Params.resolveToneLaw(sp))
                  ? MONO_DRAFT_SUBSTRATE : null,
                // F5 law draft: ribbon laws emit weighted centrelines.
                ribbonDraft: lawDraft,
                // Density: `hatchSpacing` UNCHANGED at d>=50 (the O27 parity
                // direction: same dial, same monotone sense as the faceted
                // path). Below 50, `curvedSparseTonePitch` widens the same
                // taper so the sparse end actually responds to Density — see
                // its own comment (F-01 / W-01).
                tonePitch: curvedSparseTonePitch(finite(sp.fillDensity, 50)),
                // Density > 100 (I5 follow-up): relax SurfaceFill's own
                // master-grid line-count floor in step, so the curved fill
                // keeps getting denser past ~d=100 instead of going flat (the
                // sphere fixture measured 61/61/61). `undefined` for d<=100,
                // so those documents render byte-identical — see the helper's
                // own comment above.
                masterFloorPen: curvedMasterFloorPen(finite(sp.fillDensity, 50)),
                // I8 — shadow sensitivity (stage count) graded darkening on the
                // dark end; default 1 = no-op. Per-sample specular fn drives the
                // lightDriven highlight region.
                shadowSensitivity: grpShadowSens,
                // The blank highlight is placed by the specular term in BOTH
                // modes now — under perFace it was previously placed by "the top
                // tone band", which is why it covered a quarter of the silhouette
                // and ignored `tone.specular` entirely (O4/O5/O24).
                specularFn: grpHLOff ? null : specularFn,
                specShininess,
                toneModel: poseV2 ? 'v2' : undefined,
                toneDarkness: poseV2 ? shadeDarkOf(p) : undefined, // A23: the Shading slider (undefined at the default)
                lightCtx: v2LightCtx(),
                noHighlight: grpHLOff,
                xray: (grpXray && grpXray.backFaces)
                  ? { backFaces: true, backDensity: grpCueDensity ? 1 : grpXray.backDensity } : null,
                highlight: hlActive ? {
                  treatment: grpHL.treatment,
                  isHL: (I) => isHighlightBand(I, grpHL.bands),
                  density: grpHL.density,
                  // lightDriven: per-sample specular region + sensitivity stages.
                  lightDriven: grpLD,
                  sensitivity: grpHL.sensitivity,
                } : null,
              });
              tagHatchLayers(lines); /* w2-scene3d */
            }
            if (!lines) {
              // Fallback: flat silhouette fill. Draft (live drag) or a primitive
              // SurfaceFill can't chart. Region mappers link the boundary loops;
              // line mappers scanline-fill. Plain hatch is NOT auto-crossed in
              // the dark band any more (that made hatch look like crosshatch).
              if (draft || !REGION_MAPPERS.has(g.style.mapper)) {
                // Family A only gets the lower floor — see hatchSegments'
                // header. Family B below (× crossDensityRatio) keeps the old
                // floor of 1 unconditionally: an existing document at density
                // 100 with ratio 0.25 already relied on being clamped to 1mm.
                // U7c: the carved curved surface is ruled as a bowl / bore (world-plane rings), not one straight family.
                const bowlLines = (g.csgBowl && !draft && record.primitive === 'csg' && !record.csgFaceted && !lockedFill
                  && !chartParams && (g.style.mapper === 'hatch' || g.style.mapper === 'crosshatch'))
                  ? csgBowlLines(record, g, sp, g.style.mapper === 'crosshatch') : null;
                // U7b: each tone cluster of a curved carve hatches by its own light (null = today's single region).
                const toneClusterLines = bowlLines ? null : (!draft && toneOn && record.primitive === 'csg' && !record.csgFaceted && !lockedFill
                  && !chartParams && (g.style.mapper === 'hatch' || g.style.mapper === 'crosshatch'))
                  ? csgToneClusterLines(record, g, sp, angleDeg, boundary) : null;
                if (bowlLines) {
                  lines = bowlLines;
                  csgToneDone = true;
                } else if (toneClusterLines) {
                  lines = toneClusterLines;
                  csgToneDone = true;
                } else {
                lines = hatchSegments(boundary, angleDeg, spacing, hatchFloorFor(sp.fillDensity));
                if (g.style.mapper === 'crosshatch') {
                  // Independent family-B (Phase 1.3): +crossAngleDelta, ×ratio.
                  const delta = clamp(finite(sp.crossAngleDelta, 90), 10, 170);
                  const ratio = clamp(finite(sp.crossDensityRatio, 1), 0.25, 2);
                  hatchSegments(boundary, angleDeg + delta, spacing * ratio).forEach((l) => lines.push(l));
                  if (sp.tripleHatch === true && darkBand) {
                    hatchSegments(boundary, angleDeg + 45, spacing * ratio).forEach((l) => lines.push(l));
                  }
                }
                }
              } else {
                const loops = (linkSegments ? linkSegments(boundary) : [])
                  .filter((lp) => Array.isArray(lp) && lp.length >= 3);
                const regionSpacing = regionSpacingFor(g.style.mapper, sp);
                const regionOpts = g.style.mapper === 'spiral'
                  ? { spacing: regionSpacing, ...spiralOptsFrom(sp) }
                  : g.style.mapper === 'stipple'
                    ? { spacing: regionSpacing, ...stippleOptsFrom(sp) }
                    : { spacing: regionSpacing };
                lines = Mappers && typeof Mappers.regionFill === 'function'
                  ? (Mappers.regionFill(g.style.mapper, loops, regionOpts) || [])
                  : [];
              }
            }
            if (lines && lines.length && record.primitive === 'csg' && !record.csgFaceted && !lockedFill && !chartParams && !csgToneDone) {
              lines = mergeHairlineGaps(lines, 0.35);
            }
            // Nearest front-face depth for the group: hatch draws over farther
            // objects and is hidden behind nearer ones; a CONVEX object never
            // occludes its own fill (selfObject) — a non-convex one (F7:
            // record.convex, see scene.js's isConvexObject) genuinely can,
            // e.g. the torus's near tube wall hiding its own far wall through
            // the hole, and that applies to every path this line's clip
            // reaches: hatch/region fill AND the ribbon/wall/PenFill paths
            // `SurfaceFill.buildObject` emits as plain entries in `lines`.
            let nearZ = Infinity;
            g.faces.forEach((fi) => {
              const z = record.faces[fi] && record.faces[fi].centroidZ;
              if (Number.isFinite(z) && z < nearZ) nearZ = z;
            });
            if (!Number.isFinite(nearZ)) nearZ = 0;
            const fillMeta = {
              algorithm: 'scene3d',
              kind: 'sceneFill',
              sceneTarget: sceneTargetMeta(record.id, null, null, nearZ, false),
              ...(g.style.penId ? { penId: g.style.penId } : {}),
            };
            const segCtx = { objectId: record.id, selfObject: true, selfOcclude: !record.convex, analyticOccluder: torusAnalyticHidden };
            const groupTreat = strokeTreatment(g.style.params);
            // X-ray front 'faded' reads the near surface as dotted (lighter); the
            // back family is dashed at the back line type, on the back pen.
            const frontTreat = (grpXray && grpXray.frontLineType !== 'solid')
              ? strokeTreatment({ ...sp, lineType: grpXray.frontLineType }) : groupTreat;
            const backTreat = grpXray
              ? strokeTreatment({ ...sp, lineType: grpXray.backLineType, wobble: 0, overstroke: false })
              : NO_STROKE_TREATMENT;
            const backMeta = grpXray ? {
              algorithm: 'scene3d',
              kind: 'sceneFill',
              sceneTarget: { ...sceneTargetMeta(record.id, null, null, nearZ, false), xrayBack: true },
              ...(grpXray.backPenId ? { penId: grpXray.backPenId } : (g.style.penId ? { penId: g.style.penId } : {})),
            } : fillMeta;
            // Highlight-band runs (dashed/dotted treatments) carry their own
            // dash line type + optional highlight pen and are tagged so the
            // renderer/tests can find them.
            // dashed/dotted stamp their dash line type; 'keep' stays SOLID (it
            // keeps the lines, just on the highlight channel/pen). Others (sparse/
            // stippleOut) keep the group's line type too.
            const hlDash = grpHL.treatment === 'dashed' || grpHL.treatment === 'dotted';
            const hlTreat = hlActive
              ? strokeTreatment({ ...sp, ...(hlDash ? { lineType: hlLineType(grpHL) } : {}), wobble: 0, overstroke: false })
              : NO_STROKE_TREATMENT;
            const hlMeta = {
              algorithm: 'scene3d',
              kind: 'sceneFill',
              sceneTarget: { ...sceneTargetMeta(record.id, null, null, nearZ, false), highlight: true },
              ...(grpHL.penId ? { penId: grpHL.penId } : (g.style.penId ? { penId: g.style.penId } : {})),
            };
            // Level F marks are the surface's own: the Fill Curves fit leaves them alone (Engine._applySceneCurveFinish).
            if (lockedFill) {
              fillMeta.surfaceLocked = true; hlMeta.surfaceLocked = true;
              if (backMeta !== fillMeta) backMeta.surfaceLocked = true;
            }
            // U7 `toneBands`: split plain front lines by the tone under them.
            const bandN = outBandCount(sp);
            const bandSampler = bandN ? makeToneBandSampler(record, g.faces, bandN) : null;
            if (bandSampler) lines = splitLinesByBand(lines, bandSampler);
            let backLineIdx = 0;
            // PAINT-ORDER FIX (fs-b2): TWO passes over `lines`, back family
            // first, front/highlight second — `lines` interleaves back/front
            // samples in whatever order SurfaceFill (or the flat fallback)
            // produced them, but `out` IS paint order (canvas has no z-sort)
            // and drives the export's first-seen pen-group order, so the back
            // family must land in `out` before the front family regardless of
            // `lines`' own order. `backLineIdx` still only increments while
            // walking back lines, so the depth-cue dither is byte-identical.
            lines.forEach((line) => {
              // SurfaceFill lines carry per-sample camera-depth (they wrap the
              // form); flat-fill lines don't → fall back to the group's nearZ.
              if (line.back !== true) return;
              const pts = line.map((pt) => ({ x: pt.x, y: pt.y, z: Number.isFinite(pt.z) ? pt.z : nearZ }));
              const clip = clipper.clipPath(pts, segCtx);
              // Far surface: force the dashed/occluded treatment so it reads as
              // "seen through" even where self-occlusion is skipped (selfObject).
              if (grpCue !== 'off') {
                // Depth cue (interpretation A): gap = how far this back sample
                // sits behind the object's near bound, normalized over its depth.
                const mid = pts[(pts.length / 2) | 0] || pts[0];
                const midZ = mid ? mid.z : curveBounds.zMax;
                const norm = clamp((curveBounds.zMax - midZ) / curveBounds.extent, 0, 1);
                const idx = backLineIdx++;
                if (grpCueDensity && !cueDitherKeep(idx, cueKeepFraction(norm))) return; // thinned (shallow)
                const backMetaCued = {
                  ...backMeta,
                  sceneTarget: { ...backMeta.sceneTarget, xrayDepth: round3(norm) },
                  ...(grpCueWeight ? { weightScale: round3(cueWeightScale(norm)) } : {}),
                };
                emitRuns(clip.runs, backMetaCued, 'dash', null, backTreat, { forceHidden: true });
              } else {
                emitRuns(clip.runs, backMeta, 'dash', null, backTreat, { forceHidden: true });
              }
            });
            // A fused body is NOT convex, so its own near surface can hide a fill
            // laid at the group's single nearest depth (everything behind that
            // plane reads as occluded). Give each flat-fill vertex the depth of
            // the group's own surface at that screen point instead.
            // The primary's wrapped fill spans its WHOLE parametric surface; a fused
            // body only owns the part inside this group's footprint (the rest was
            // carved away, or is another operand's), so cut the lines to it.
            if (record.primitive === 'csg' && chartParams) {
              lines = lines.flatMap((line) => (line.back === true ? [line] : clipLineToRegion(line, boundary)));
            }
            if (record.primitive === 'csg' && csgSources && !record.convex && !chartParams) {
              const sampler = makeFaceDepthSampler(record, g.faces);
              lines = lines.map((line) => (line.back === true || line.highlight === true ? line : sampler.resample(line, nearZ)));
            }
            // U7: a curved carve's flat-fallback lines ride the visible surface (per-sample depth), not one flat nearZ.
            const csgDepthAt = (!lockedFill && record.primitive === 'csg' && !record.csgFaceted && !record.convex)
              ? csgSurfaceDepthFn(record, g.faces) : null;
            lines.forEach((line) => {
              if (line.back === true) return;
              const isHL = line.highlight === true;
              const pts = (csgDepthAt && line.length && !Number.isFinite(line[0].z))
                ? (() => {
                  // A sample exactly ON a face seam / the outline can miss every face by float noise: borrow the nearest
                  // sampled neighbour's depth instead of the farthest-depth fallback (which would hide it and make the
                  // run ends depend on where the object sits on the page).
                  const dense = densifyLine(line, 1);
                  const zs = dense.map((pt) => csgDepthAt(pt.x, pt.y));
                  let last = null;
                  for (let i = 0; i < zs.length; i += 1) { if (zs[i] === null) zs[i] = last; else last = zs[i]; }
                  last = null;
                  for (let i = zs.length - 1; i >= 0; i -= 1) { if (zs[i] === null) zs[i] = last; else last = zs[i]; }
                  return dense.map((pt, i) => ({ x: pt.x, y: pt.y, z: zs[i] === null ? nearZ : zs[i] }));
                })()
                : line.map((pt) => ({ x: pt.x, y: pt.y, z: Number.isFinite(pt.z) ? pt.z : nearZ }));
              const clip = clipper.clipPath(pts, segCtx);
              if (isHL) {
                emitRuns(clip.runs, hlMeta, hiddenTreatment, null, hlTreat);
              } else {
                // A curved-fill line may carry its OWN pen weight — the
                // 'weightModulated' tone law in surface-fill.js holds the ruling
                // geometry uniform and states the tone as stroke width instead.
                // Absent (every other law), the meta is untouched and the output
                // is byte-identical.
                const rawW = Number(line.weightScale);
                const lineMeta00 = (Number.isFinite(rawW) && rawW !== 1)
                  ? { ...fillMeta, weightScale: round3(clamp(rawW, 0.1, 6)) }
                  : fillMeta;
                // WD-D2: a surface-locked line may carry its own pen (MarkSet runPen, contract A26 / A28)
                const lineMeta0 = (typeof line.penId === 'string' && line.penId) ? { ...lineMeta00, penId: line.penId } : lineMeta00;
                // Three-pen laws tag each run with its pen TIER (0 fine / 1 medium /
                // 2 broad). Keep it on the emitted path so export can route tiers
                // to real pens; absent on every other law ⇒ meta untouched.
                // U6 `tierPens`: tier k is drawn with pen tierPens[k] (the object's
                // own pen palette). The real nib carries the width, so the
                // modelled weightScale drops to 1. Off (null) = today's output.
                const tierPen = (Number.isInteger(line.penTier) && Array.isArray(sp.tierPens))
                  ? sp.tierPens[line.penTier] : null;
                const bandPen = Number.isInteger(line.penBand) ? toneBandPen(sp, line.penBand) : null;
                const lineMeta = Number.isInteger(line.penTier)
                  ? { ...lineMeta0, penTier: line.penTier, ...(tierPen ? { penId: tierPen, weightScale: 1 } : {}) }
                  : (Number.isInteger(line.penBand)
                    ? { ...lineMeta0, toneBand: line.penBand, ...(bandPen ? { penId: bandPen } : {}) }
                    : lineMeta0);
                emitRuns(clip.runs, withHatchFam(lineMeta, hatchFamOfLine(line)), hiddenTreatment, null, frontTreat,
                  line.apex === true ? { apexMin: line.apexMin } : undefined);
              }
            });
          });
        }

        // ── contourSlice (CtS I5): depth-plane cross-sections through the mesh.
        // The mesh is cut by EXACTLY `sliceCount` parallel planes (world +z
        // rotated by sliceRotate/sliceTilt); each cut segment is projected and
        // run through the SAME clipper the surface fills use, so the slices are
        // occluded by other objects AND self-occluded (a far-side slice hides
        // behind the near hemisphere) and shadowed by the compositor.
        //
        // INVARIANT: the plane count is a pure function of sliceCount — it does
        // NOT depend on the occluder count, camera pose, other scene objects, or
        // draft-vs-full. Every plane's per-triangle cuts are LINKED into
        // continuous contour polylines (per plane, front + back separately) so a
        // dense mesh draws long rings — not thousands of sub-MIN_RUN chords that
        // the emission floor would silently drop (that inversion is what made a
        // detail-100 convert render ~8 fragments). Perf is bounded by a FIXED
        // clip-work budget (sampled length × occluders) that degrades gracefully
        // WITHOUT dropping planes: once the budget is spent, the remaining front
        // rings emit RAW (un-occluded) so every plane still draws — only
        // occlusion fidelity degrades on a pathological (detail > 100) density.
        // Draft frames differ from full ONLY by skipping HLR (raw), at the SAME
        // plane count.
        {
          const sliceStyle = resolveStyle(record.id, null);
          if (sliceStyle.mapper === 'contourSlice' && record.id !== 'ground'
            && !emissiveCoreBlank && Array.isArray(record.world)
            && Array.isArray(record.faceIndexArrays) && record.faceIndexArrays.length) {
            const sp = sliceStyle.params || {};
            const visibleOnly = (sp.sliceVisibility || 'visibleOnly') !== 'fullContour';
            const frontFlags = record.faces.map((f) => !!(f && f.front));
            // Plane count depends ONLY on sliceCount (clamped to its param range).
            const planes = clamp(Math.round(finite(sp.sliceCount, 26)), 2, 120);
            const occluderCount = (clipper.occluders && clipper.occluders.length) || 0;
            const sliced = buildSliceSegments({
              world: record.world,
              faces: record.faceIndexArrays,
              front: frontFlags,
              sliceCount: planes,
              sliceRotate: finite(sp.sliceRotate, 0),
              sliceTilt: finite(sp.sliceTilt, 0),
            });
            const sliceTreat = strokeTreatment(sp);
            // W-35 — "end overlap" (USER product request,
            // docs/3d-audit/lane-reports/W-35-plan.md, the stair-step at ring
            // ends). `sliceEndOverlap` is in PEN WIDTHS, the same unit
            // CROWD_CULL_K * penWidth already uses just below. 0 (default) is
            // a byte-identical no-op — see linkFrontExtended's own literal
            // `linkPlane(g.front)` fast path. Positive: each open front run
            // is carried further along ITS OWN ring past the facet cut
            // (subtly more overlap at the silhouette, better outer-edge
            // fidelity — Jay's ask). Negative: each run is trimmed back
            // (less ink piling on the outline, for wet-ink plotting).
            const END_OVER_MM = clamp(finite(sp.sliceEndOverlap, 0), -2, 8) * penWidth;
            // NOT selfObject: a through-body slice SHOULD self-occlude (the far
            // side hides behind the near surface) — only on-surface fills opt out.
            // segCtx.selfOcclude is set below, once analyticProject is known —
            // see the W-27c item 0(b) comment there.
            // Group the flat cut list by (plane, front|back). Insertion order is
            // plane-ascending (buildSliceSegments emits level 1..N), so Map order
            // is deterministic. The 2D link key is unique WITHIN a plane, so
            // linking never fuses two different planes' rings.
            const byPlane = new Map();
            sliced.segments.forEach((s) => {
              let g = byPlane.get(s.plane);
              if (!g) { g = { front: [], back: [] }; byPlane.set(s.plane, g); }
              (s.front ? g.front : g.back).push([s.a, s.b]);
            });
            // W-27: is this object's SURFACE actually round? See
            // SLICE_SMOOTH_EXCLUDED above the pass for why this is deliberately
            // a separate predicate from Params.CURVED_FILL_PRIMITIVES. 'solid'
            // covers both hand-picked FACETED polyhedra (buckyball, star, …
            // real flat faces — stay excluded) and solidType:'importedMesh'
            // (an OBJ/STL import or a baked Convert-to-Scene bake, which may be
            // smooth) — only the former is actually faceted, so 'solid' is
            // excluded HERE, per-object, rather than in the static set.
            const chartObj = objById.get(record.id);
            const solidFaceted = record.primitive === 'solid'
              && (!chartObj || (chartObj.params && chartObj.params.solidType) !== 'importedMesh');
            const smoothSurface = !SLICE_SMOOTH_EXCLUDED.has(record.primitive) && !solidFaceted
              && record.id !== 'ground';
            // W-27b — closed-form surface snap for the primitives it's
            // implemented for (see sliceAnalyticProjectLocal); everything else
            // (capsule/superellipsoid/torusKnot, and any 'solid' — imported
            // meshes have no known implicit equation here) falls back to
            // Catmull-Rom-only smoothing via a null analyticProject.
            const chart = (smoothSurface && chartObj) ? curvedChartParams(chartObj) : null;
            let analyticProject = null;
            if (chart && chartObj && chartObj.transform) {
              const t = chartObj.transform;
              const ayr = (finite(sp.sliceRotate, 0) * Math.PI) / 180;
              const apr = (finite(sp.sliceTilt, 0) * Math.PI) / 180;
              const acy = Math.cos(ayr); const asy = Math.sin(ayr);
              const acp = Math.cos(apr); const asp = Math.sin(apr);
              const anx = -asy * acp; const any = asp; const anz = acy * acp;
              // W-27c — the LOCAL-space plane normal, computed once per
              // object+plane-orientation (constant across every point/round
              // of one ring's refinement), so `sliceAnalyticProjectLocal`'s
              // Newton step can move only WITHIN the plane instead of the old
              // "hold local z fixed" shortcut, which is exact only when the
              // object is unrotated and the plane is the untilted default.
              const localPlaneNormal = sliceLocalPlaneNormal({ x: anx, y: any, z: anz }, t);
              analyticProject = (worldPt) => {
                const local = sliceInverseObjectTransform(worldPt, t);
                const correctedLocal = sliceAnalyticProjectLocal(chart.mode, chart.sizes, local, localPlaneNormal);
                if (!correctedLocal) return null;
                const cw = Vectura.Scene3D.Scene.applyObjectTransform(correctedLocal, t);
                // Re-clamp onto the cutting plane along its own normal — the
                // surface snap moves the point off-plane by a tiny amount.
                const d0 = worldPt.x * anx + worldPt.y * any + worldPt.z * anz;
                const dc = cw.x * anx + cw.y * any + cw.z * anz;
                const diff = dc - d0;
                return { x: cw.x - diff * anx, y: cw.y - diff * any, z: cw.z - diff * anz };
              };
            }
            // W-27c item 0(b) — the ring is snapped onto the object's
            // ANALYTIC surface (above) while the HLR occluder set stays the
            // tessellated mesh; the two differ by the mesh's own inscribed
            // sagitta (0.118mm on the default torus at detail 16), which the
            // clipper's plain 0.05mm bias (HLR_BIAS) does not absorb. With no
            // selfOcclude flag on this segCtx, hiddenAt tests the ring against
            // its OWN facets at that same 0.05mm bias (hlr.js:389), so
            // wherever the analytic ring runs near-tangentially to the view
            // (the torus's hole and tube equator) it dips behind a chordal
            // facet for a fraction of a millimetre and the clipper splits the
            // run into micro-gaps — measured 63 internal gaps, 33 over one
            // 0.3mm pen, max 1.34mm (docs/3d-audit/lane-reports/
            // W-27c-0-W-29-plan.md §1.1). Raising the same-object bias to
            // hlr.js's SELF_OCCLUDE_BIAS (6mm — comfortably above tessellation
            // noise, comfortably below a real ≥10mm self-occlusion crossing,
            // see hlr.js's own header) removes the false splits while leaving
            // genuine self-occlusion (the torus's near tube wall hiding its
            // far wall through the hole) intact. Scoped to records whose ring
            // actually LEFT the mesh (smoothSurface && analyticProject) so a
            // faceted/raw ring (whose points sit exactly on mesh edges, never
            // straying into the tessellation-noise band) is byte-identical —
            // it never had this defect and doesn't need the wider bias.
            const segCtx = { objectId: record.id, selfOcclude: !!(smoothSurface && analyticProject) };
            // W-34 Fix A — supply the pass's own camera as the refinement's
            // device-space projector (see refineSliceRing's own comment).
            // `scene.projectWorld` is the SAME projector `projectPath` below
            // uses, so the stop condition sees exactly the space the pen
            // draws in, not a re-derivation of it.
            const refineProjectFn = (pt) => {
              const P2 = scene.projectWorld(pt);
              return (P2 && Number.isFinite(P2.x) && Number.isFinite(P2.y)) ? { x: P2.x, y: P2.y, z: 0 } : null;
            };
            const linkPlane = (segs) => {
              const rings = linkSegments ? linkSegments(segs) : segs.map((e) => [e[0], e[1]]);
              return smoothSurface
                ? rings.map((ring) => refineSliceRing(ring, analyticProject
                  ? { analyticProject, project: refineProjectFn } : { project: refineProjectFn }))
                : rings;
            };
            // W-35 — sliceEndOverlap's mechanism. At END_OVER_MM === 0 this
            // is EXACTLY `linkPlane(g.front)` (the literal pre-W-35 call),
            // proving T1 (byte-identical default) by construction rather than
            // by numeric equality. Otherwise, for each OPEN front chain (a
            // CLOSED front ring — e.g. a fully-visible equator — has no ends
            // to move and is returned unchanged), relink the WHOLE plane
            // (front + back) into its full ring: the front chain's two
            // endpoints are exact facet-edge crossings shared bit-for-bit by
            // an adjacent back segment (both computed by the same edgeCross
            // arithmetic on the same two vertices), so they are always
            // present, at the same coordinates, in that combined ring.
            // Positive k walks OUTWARD from each endpoint along the full
            // ring (into what was the back-facing arc), accumulating
            // world-space arc length until k mm; negative k instead walks
            // INWARD along the front chain itself, trimming it. Either way
            // the result is refined exactly like `linkPlane` (the SAME
            // `refineSliceRing` call, so added/kept points are re-snapped to
            // the analytic surface, not left as raw chords — this is what
            // keeps the extension ON the surface instead of flying off it).
            // Pure geometry lives in the module-level `extendFrontChains`
            // (exposed at Scene3DNS.Slices.extendFrontChains for direct
            // world-space unit coverage). At END_OVER_MM === 0 it returns
            // `G3.linkSegments(front)` unconditionally, matching the literal
            // pre-W-35 `linkPlane` call's own first step exactly, so T1's
            // byte-identity holds by construction. The result is then
            // refined exactly as `linkPlane` already refines its output.
            // GATED on `smoothSurface` (forced to 0 otherwise) — on a
            // faceted primitive the front/back split is exact geometry, so
            // extending past it would draw onto a genuinely back-facing
            // plane; T5 asserts this inertness (see the plan's §2.1 gate).
            const linkFrontExtended = (front, back) => extendFrontChains(front, back, smoothSurface ? END_OVER_MM : 0)
              .map((ring) => (smoothSurface
                ? refineSliceRing(ring, analyticProject
                  ? { analyticProject, project: refineProjectFn } : { project: refineProjectFn })
                : ring));
            const projectPath = (worldPts) => {
              const proj = [];
              for (let i = 0; i < worldPts.length; i++) {
                const P = scene.projectWorld(worldPts[i]);
                if (P && Number.isFinite(P.x) && Number.isFinite(P.y)) {
                  proj.push({ x: P.x, y: P.y, z: P.z });
                }
              }
              return proj;
            };
            const metaFor = (proj) => {
              let zsum = 0;
              for (let i = 0; i < proj.length; i++) zsum += proj[i].z;
              return {
                algorithm: 'scene3d',
                kind: 'sceneFill',
                sceneTarget: sceneTargetMeta(record.id, null, null, zsum / proj.length, false),
                ...(sliceStyle.penId ? { penId: sliceStyle.penId } : {}),
              };
            };
            // FIXED work budget as occluder-tests (clipPath samples every
            // SLICE_SAMPLE_STEP mm and tests each sample against every occluder).
            // Bounding sampled-length × occluders keeps the work fixed regardless
            // of detail / camera / occluder count; overflow front rings emit raw.
            let workUsed = 0;
            // W-27c-0a — one occupancy grid per RECORD, shared across every
            // plane (crowding is between DIFFERENT levels, not within one),
            // scoped to smoothSurface && analyticProject (see the fix's own
            // header comment above): a faceted/raw ring sits exactly on mesh
            // edges, never strays into the tessellation-noise band, and never
            // had this defect, so it stays byte-identical to any pen width.
            const crowdRadius = CROWD_CULL_K * penWidth;
            const crowdMinArc = CROWD_MIN_ARC_MULT * penWidth;
            const crowdGrid = (smoothSurface && analyticProject)
              ? makeCrowdGrid(crowdRadius) : null;
            byPlane.forEach((g, level) => {
              // Front rings: HLR-clipped (occluded/self-occluded) until the fixed
              // budget is spent, then raw — never dropped.
              linkFrontExtended(g.front, g.back).forEach((worldPts) => {
                const proj = projectPath(worldPts);
                if (proj.length < 2) return;
                // W-27c-0a iteration 3 — the crowding decision is made ONCE,
                // on the WHOLE RING, BEFORE clipping — not per post-clip
                // run. Deciding after clipping (iteration 3's first attempt)
                // let occlusion fragmentation "rescue" a crowded ring: a
                // short occluded-and-reassembled fragment often does not, by
                // itself, reach `crowdMinArc` of contiguous crowding even
                // when the WHOLE unclipped ring plainly does, so full-frame
                // ink came out HIGHER than draft-frame ink for the same
                // ring (measured: ratio 1.106, inverting the W-27c item
                // 0(b) guard's own invariant that real self-occlusion hides
                // SOME ink). Deciding on the ring before either draft or
                // full ever sees it makes the verdict identical in both,
                // so any full-vs-draft difference is once again ONLY real
                // HLR occlusion — 0(b)'s own invariant, untouched by this
                // fix's mechanism.
                // W-27c-0a iteration 4 — `level` (this ring's own slice
                // plane index) re-scopes "crowded" to the saddle/pole zone
                // only: see `makeCrowdGrid.isNear`'s own comment.
                if (crowdGrid && isRunCrowded(proj, crowdGrid, crowdMinArc, level, CROWD_MIN_DISTINCT_LEVELS)) return;
                if (crowdGrid) proj.forEach((pt) => crowdGrid.insert(pt.x, pt.y, level));
                const meta = metaFor(proj);
                if (draft || workUsed >= SLICE_CLIP_WORK) {
                  emitRuns([{ visible: true, pts: proj }], meta, hiddenTreatment, null, sliceTreat);
                  return;
                }
                let len = 0;
                for (let i = 1; i < proj.length; i++) {
                  len += Math.hypot(proj[i].x - proj[i - 1].x, proj[i].y - proj[i - 1].y);
                }
                workUsed += Math.max(2, Math.ceil(len / SLICE_SAMPLE_STEP)) * (occluderCount + 1);
                const clip = clipper.clipPath(proj, segCtx);
                emitRuns(clip.runs, meta, hiddenTreatment, null, sliceTreat);
              });
              // Far-side rings (fullContour only): raw see-through DASHES —
              // forceHidden routes them through the occluded/dashed branch even
              // on a solid object (whose 'remove' would otherwise drop them,
              // making Full ≡ visibleOnly). They never consume the clip budget.
              if (visibleOnly) return;
              linkPlane(g.back).forEach((worldPts) => {
                const proj = projectPath(worldPts);
                if (proj.length < 2) return;
                emitRuns([{ visible: true, pts: proj }], metaFor(proj), 'dash', null, sliceTreat, { forceHidden: true });
              });
            });
          }
        }

        // ── Highlight region pass (Phase 4): altFill / burst fill the specular
        // sub-region on the blank highlight band. altFill runs the alternate
        // mapper clipped to the hotspot disc; burst emits radial rays from the
        // glint (an engraved specular sparkle). Both work for faceted AND curved
        // records — Regions.specularHotspot finds the lit front face on either.
        // The base fill already left this zone blank (curved: SurfaceFill drop;
        // faceted: the highlight-band face was suppressed). Gated on tone +
        // fastPreview-off + a burst|altFill treatment, so 'blank' is untouched.
        if (toneOn && !draft && Regions && typeof Regions.specularHotspot === 'function'
          && record.id !== 'ground') {
          const hcfg = highlightCfg((resolveStyle(record.id, null).params) || {});
          if (hcfg.treatment === 'burst' || hcfg.treatment === 'altFill') {
            const light0 = (p.lights && p.lights[0]) || {};
            const hs = Regions.specularHotspot(record, scene.camera, p.tone && p.tone.specular, light0);
            if (hs) {
              let cx = hs.cx; let cy = hs.cy;
              if (hcfg.burstCenter === 'centroid' && hs.projBounds) {
                cx = (hs.projBounds.minX + hs.projBounds.maxX) / 2;
                cy = (hs.projBounds.minY + hs.projBounds.maxY) / 2;
              }
              const hlMeta = {
                algorithm: 'scene3d',
                kind: 'sceneFill',
                sceneTarget: { ...sceneTargetMeta(record.id, hs.face, null, hs.depth, false), highlight: true },
                ...(hcfg.penId ? { penId: hcfg.penId } : {}),
              };
              const hlCtx = { objectId: record.id, selfObject: true };
              if (hcfg.treatment === 'burst') {
                emitRadialRays(clipper, hlCtx, hlMeta, hiddenTreatment, cx, cy, hs.radius * 0.12, hs.radius, hcfg.burstCount, hs.depth);
              } else {
                // altFill: fill the hotspot disc with the alternate mapper.
                const SEG = 40;
                const circle = [];
                for (let k = 0; k < SEG; k++) {
                  const a = (k / SEG) * Math.PI * 2;
                  circle.push({ x: cx + Math.cos(a) * hs.radius, y: cy + Math.sin(a) * hs.radius });
                }
                // The hotspot disc is SMALL (a few mm), and hatchSpacing(density)
                // is a whole-object pitch — at the default density it came out
                // wider than the disc's diameter, so the alternate mapper landed
                // ZERO marks and altFill silently degenerated into "blank, but
                // with the whole facet removed". Cap the pitch at the disc so the
                // treatment always draws the mark it promises.
                const spacing = Math.max(penWidth, Math.min(hatchSpacing(hcfg.density), hs.radius / 2));
                let alines = [];
                if (REGION_MAPPERS.has(hcfg.altFillMapper) && Mappers && typeof Mappers.regionFill === 'function') {
                  alines = Mappers.regionFill(hcfg.altFillMapper, [circle], { spacing }) || [];
                } else {
                  const edges = [];
                  for (let k = 0; k < SEG; k++) edges.push([circle[k], circle[(k + 1) % SEG]]);
                  const altA = hcfg.altAngle != null ? hcfg.altAngle : 45;
                  alines = hatchSegments(edges, altA, spacing);
                  if (hcfg.altFillMapper === 'crosshatch') {
                    hatchSegments(edges, hcfg.altAngle != null ? altA + hcfg.altCross : 135, spacing).forEach((l) => alines.push(l));
                  }
                }
                alines.forEach((line) => {
                  const pts = line.map((pt) => ({ x: pt.x, y: pt.y, z: hs.depth }));
                  const clip = clipper.clipPath(pts, hlCtx);
                  emitRuns(clip.runs, hlMeta, hiddenTreatment, null, NO_STROKE_TREATMENT);
                });
              }
            }
          }
        }

        // ── Emissive self-render (Phase 7): an enabled emissive object draws its
        // OWN glow — an outward radial BURST (sun rays) or concentric halo RINGS
        // around the projected silhouette, reusing the Phase-4 burst emitter shape
        // (radial rays from a center). Deterministic (no RNG). Independent of tone
        // (a glow reads even with light-made tone off). Scaled by intensity; drawn
        // on emissive.penId if set. Rays sit at the object's near depth (+ a small
        // camera-ward bias) so the object never occludes its own glow, while a
        // NEARER object still can. Skipped only on the ground.
        if (emCfg && emCfg.halo !== 'none') {
          // Projected bounds → glow center + base radius (half the diagonal).
          let minX = Infinity; let minY = Infinity; let maxX = -Infinity; let maxY = -Infinity;
          (record.projected || []).forEach((pt) => {
            if (!pt || !Number.isFinite(pt.x) || !Number.isFinite(pt.y)) return;
            if (pt.x < minX) minX = pt.x; if (pt.x > maxX) maxX = pt.x;
            if (pt.y < minY) minY = pt.y; if (pt.y > maxY) maxY = pt.y;
          });
          if (Number.isFinite(minX)) {
            const cx = (minX + maxX) / 2;
            const cy = (minY + maxY) / 2;
            const radius = Math.max(2, Math.hypot(maxX - minX, maxY - minY) / 2);
            // Near depth = the front-most face (bigger camera z = nearer); + a 1mm
            // camera-ward bias so own faces (at nearZ) never clip the glow.
            let nearZ = -Infinity;
            record.faces.forEach((face) => {
              if (face && face.front && Number.isFinite(face.centroidZ) && face.centroidZ > nearZ) nearZ = face.centroidZ;
            });
            if (!Number.isFinite(nearZ)) nearZ = 0;
            const glowZ = nearZ + 1;
            const norm = clamp(finite(emCfg.intensity, 1), 0, 4) / 4; // 0..1 glow scale
            const emMeta = {
              algorithm: 'scene3d',
              kind: 'sceneFill',
              sceneTarget: {
                objectId: record.id,
                faceId: null,
                edgeClass: null,
                regionClass: 'emissive',
                depth: -glowZ,
                normal: { x: 0, y: 0, z: 1 },
                facingUp: false,
                occluded: false,
                emissive: true,
              },
              ...(emCfg.penId ? { penId: emCfg.penId } : {}),
            };
            const emCtx = { objectId: record.id, selfObject: false };
            if (emCfg.halo === 'burst') {
              const N = clamp(Math.round(finite(emCfg.haloCount, 16)), 4, 48);
              const inner = radius * 0.9;
              const outer = radius * (1.2 + 0.5 * norm);
              emitRadialRays(clipper, emCtx, emMeta, hiddenTreatment, cx, cy, inner, outer, N, glowZ);
            } else {
              // ring: concentric circles expanding outward from the silhouette.
              const rings = clamp(Math.round(finite(emCfg.haloRings, 3)), 1, 6);
              const SEG = 48;
              const step = radius * (0.16 + 0.12 * norm);
              for (let ri = 0; ri < rings; ri++) {
                const rr = radius * 1.02 + ri * step;
                const ring = [];
                for (let k = 0; k <= SEG; k++) {
                  const a = (k / SEG) * Math.PI * 2;
                  ring.push({ x: cx + Math.cos(a) * rr, y: cy + Math.sin(a) * rr, z: glowZ });
                }
                const clip = clipper.clipPath(ring, emCtx);
                emitRuns(clip.runs, emMeta, hiddenTreatment, null, NO_STROKE_TREATMENT);
              }
            }
          }
        }

        // ── Specular highlight: the brightest tone band of the wrap fill is left
        // UN-hatched (SurfaceFill's per-sample ordered dither drops every line
        // toward high intensity), so blank paper reads as the highlight — the
        // line-art-correct treatment. The old solid-white filled disc
        // (Regions.specularRegion) is retired: it obscured the form and read as a
        // pasted-on sphere, not a highlight. (The function stays for reference.)

        // ── Edges: silhouette / crease / boundary (+ every edge of a
        // wireframe-mapped face); hidden runs drop (solid) or dash (x-ray).
        // `classified` was computed once above (shared with the face-outline pass).
        // E2 — a CURVED carve (box minus sphere/cylinder) draws only its RIM as a crease (the loop where a flat face meets
        // the smooth cut surface), like a plain primitive draws only its real outline. A "cut-surface" face is one with a
        // shallow-dihedral (smooth, sub-crease-angle) neighbour; a rim edge is a crease with exactly one such side.
        const csgRim = csgCurvedFaces
          ? (entry) => entry.faceIndices.length === 2
            && (csgCurvedFaces.has(entry.faceIndices[0]) !== csgCurvedFaces.has(entry.faceIndices[1]))
          : null;
        classified.forEach((entry) => {
          const adjacentFaces = entry.faceIndices.map((idx) => record.faces[idx]).filter(Boolean);
          const wireframeFace = adjacentFaces.find((face) => styleOf(face).mapper === 'wireframe');
          const wireframeDemand = Boolean(wireframeFace);
          if (csgThinFaces && entry.faceIndices.some((fi) => csgThinFaces.has(fi))) return;
          const structural = entry.cls !== 'interior';
          if (!structural && !wireframeDemand) return;
          // CSG seam suppression: a boolean RESULT is a closed manifold, so every
          // genuine edge is shared by exactly two faces (silhouette + crease
          // survive, classified separately). The count-1 'boundary' edges on a csg
          // mesh are fan-triangulation T-junction artifacts along the cut seam —
          // drawing them paints spurious solid lines radiating across the carved
          // flat faces (and a confetti of rim whiskers on curved cuts). Skip
          // DRAWING them; HLR occlusion rides on FACES (occluderFaces), not these
          // edges, so hidden-line removal is unaffected. The real carve rim (a
          // wall meeting a face at ~90°) is a count-2 CREASE edge and still draws.
          if (record.primitive === 'csg' && entry.cls === 'boundary') return;
          // CSG triangulation-fan suppression (I32): a boolean RESULT mesh is
          // fan-triangulated, so every flat face is split into many COPLANAR
          // triangles whose shared diagonals classify as 'interior'. On an
          // ordinary primitive those diagonals don't exist (quad faces), so a
          // wireframe mapper surfaces interior edges harmlessly — but on a CSG
          // result a wireframe would paint that whole triangulation fan across
          // the carved faces (Box−Cylinder "stray diagonal edges" defect). Only
          // the FUSED solid's genuine features (silhouette/crease/boundary)
          // read as real geometry; the coplanar diagonals never do — suppress
          // them even under wireframe. Real carve rims are ~90° count-2 CREASE
          // edges (structural) and still draw; this drops ONLY 'interior'.
          if (record.primitive === 'csg' && !structural) return;
          // Wireframe edge classes (Phase 2): a wireframe face publishes which
          // edge classes it draws (default all four = the current all-edges look)
          // and whether occluded edges dash (showHidden). Filter this edge's class
          // and pick its hidden treatment. entry.cls is the RAW class
          // (silhouette|boundary|crease|interior); the edgeClasses keys match it.
          let wfShowHidden = false;
          if (wireframeDemand) {
            const wfParams = styleOf(wireframeFace).params || {};
            const ec = wfParams.edgeClasses;
            if (ec && ec[entry.cls] === false) return; // this class hidden for the wireframe
            wfShowHidden = wfParams.showHidden === true;
          }
          // A crease/interior edge is part of the WIREFRAME look, NOT the object
          // OUTLINE: it is drawn ONLY when an adjacent face is wireframe-mapped.
          // For 'none' (outline only) and for surface fills (the fill replaces the
          // mesh), the crease is suppressed — so a 'none' cube shows just its outer
          // hexagon, not the near-corner Y (I5). Silhouette and boundary edges (the
          // shape's real outline) always survive. UNDER X-RAY (hidden edges on) a
          // crease that borders only SURFACE-FILLED faces still passes as
          // HIDDEN-ONLY: its visible portion drops (no confetti over the fill) but
          // its occluded portion dashes, so the far-side edges of a hatched box read
          // through (Phase 6). A bare 'none' object has no fill to read through, so
          // it drops the crease outright.
          const bordersSurfaceFill = adjacentFaces.length
            && adjacentFaces.every((face) => SURFACE_FILL.has(styleOf(face).mapper));
          // A CSG carve rim (a wall meeting a face at ~90°) is a genuine cut
          // boundary that reads as part of the object outline, not mesh confetti —
          // so on a CSG result a crease is suppressed ONLY when a surface fill
          // would otherwise bury it (legacy). On ordinary primitives 'none' drops
          // every crease (outline only).
          const creaseSuppressed = entry.cls === 'crease' && !wireframeDemand
            && (record.primitive === 'csg'
              ? (csgRim ? !csgRim(entry) : bordersSurfaceFill)
              : true);
          // A suppressed crease over a surface-filled face survives as HIDDEN-ONLY
          // (its visible portion drops, its occluded portion reads through the
          // shown fill) ONLY when the x-ray see-through FILL is active. This is a
          // FILLS concern (gated on visibility, NOT edgeStyles.hidden) so a
          // NON-x-ray surface-filled box with a scene hidden=dash class is
          // unaffected — its creases are not see-through creases.
          const hiddenOnlyEdge = creaseSuppressed && bordersSurfaceFill && xrayOn && recXray.hiddenEdges;
          if (creaseSuppressed && !hiddenOnlyEdge) return;
          // Interior edges surfaced by a wireframe mapper report as creases —
          // the closest CONTRACT B class (the enum has no 'interior').
          const cls = structural ? entry.cls : 'crease';
          const a = record.projected[entry.a];
          const b = record.projected[entry.b];
          if (!a || !b || !Number.isFinite(a.x) || !Number.isFinite(b.x)) return;
          const metaFace = entry.frontFace || entry.metaFace;
          const style = metaFace ? resolveStyle(record.id, metaFace.faceId) : FALLBACK_STYLE;
          const midZ = (finite(a.z, 0) + finite(b.z, 0)) / 2;
          const target = sceneTargetMeta(record.id, entry.frontFace, cls, midZ, false);
          const baseMeta = {
            algorithm: 'scene3d',
            kind: 'sceneEdge',
            straight: true,
            sceneTarget: target,
            ...(style.penId ? { penId: style.penId } : {}),
          };
          const ownerKeys = adjacentFaces.map((face) => face.key);
          // W-32 Rank 4: a refined silhouette/boundary chord is a short
          // polyline on the analytic silhouette/rim instead of the straight
          // mesh chord [a, b]. `meta.straight` is dropped for it — the same
          // rule emitBorderChains already applies to a stitched strip.
          const refinedPts = (silRefine && (cls === 'silhouette' || cls === 'boundary'))
            ? silRefine(entry, a, b) : null;
          if (refinedPts) delete baseMeta.straight;
          const clipped = clipper.clipPath(refinedPts || [a, b], { ownerKeys, objectId: record.id });
          // Per-edge-class EdgeStyle (C-06). VISIBLE runs take the edge's own class
          // style (raw entry.cls, so a wireframe interior edge gets the 'interior'
          // style); HIDDEN runs take the 'hidden' class style. Default table ⇒ both
          // overlays null ⇒ byte-identical.
          const visOverlay = edgeStyleMeta(edgeStyleFor(entry.cls, record.id));
          const hidOverlay = edgeStyleMeta(edgeStyleFor('hidden', record.id));
          // Structural edge: line-type dash only (double-drawn with the face
          // outline, so wobble is fill-scoped — see dashOnly). X-RAY FOLD: x-ray
          // no longer forces hidden edges to dash — the per-object/scene
          // edgeStyles.hidden.hiddenTreatment is the SOLE owner (default 'drop' ⇒
          // 'remove' ⇒ today's non-x-ray look; a migrated x-ray object carries
          // 'dash'). A wireframe face's showHidden stays an orthogonal override.
          // Polish P-B — the hidden treatment resolves per-object too (an object
          // may override Drop→Dash for its OWN occluded edges); a non-overriding
          // object falls through to the scene-wide hidden class.
          const hiddenStyle = edgeStyleFor('hidden', record.id);
          const sceneHidden = (hiddenStyle && hiddenStyle.hiddenTreatment === 'dash') ? 'dash' : 'remove';
          const thisEdgeHidden = wfShowHidden ? 'dash' : sceneHidden;
          const emitOpts = {};
          if (hiddenOnlyEdge) emitOpts.hiddenOnly = true;
          if (visOverlay) emitOpts.visibleMeta = visOverlay;
          if (hidOverlay) emitOpts.hiddenMeta = hidOverlay;
          // BUFFERED, not emitted: the emission floor has to see whole welded
          // chains, so nothing can be culled until every edge has been clipped.
          edgePlan.push({
            a: entry.a,
            b: entry.b,
            runs: clipped.runs,
            baseMeta,
            hidden: thisEdgeHidden,
            hiddenOnly: Boolean(emitOpts.hiddenOnly),
            treat: dashOnly(strokeTreatment(style.params)),
            opts: emitOpts,
          });
          // Border emphasis: silhouette + boundary edges only (the shape's real
          // outline), never creases/interior. Gated on record.border.enabled.
          // COLLECTED here, EMITTED after the loop — the outline has to be
          // chained across edges before it can be offset without gapping.
          if (borderWanted && structural && (cls === 'silhouette' || cls === 'boundary')) {
            borderEdges.push({ a: entry.a, b: entry.b, runs: clipped.runs, baseMeta });
          }
        });
        // Structural edges emit here, in edge order, with the floor already
        // applied per welded chain (so `chained: true` suppresses the per-run
        // floor inside emitRuns — see chainedFloorSurvivors).
        const edgeKeep = chainedFloorSurvivors(edgePlan);
        edgePlan.forEach((item) => {
          const runs = item.runs.filter((run) => edgeKeep.has(run));
          if (!runs.length) return;
          emitRuns(runs, item.baseMeta, item.hidden, { edgeClass: 'hidden' }, item.treat,
            { ...item.opts, chained: true });
        });
        emitBorderChains(record, borderEdges);
      });

      // ── Cast shadows on the ground (stream 2A). Orthogonal to tone: driven by
      // light.castShadows, degrades on grazing light / degenerate geometry.
      // Shadows render on EVERY frame, including live drags: objects and their
      // shadows must not vanish while orbiting or dragging (user contract). A
      // draft frame routes through shadows.js's boolean-free per-caster path
      // (CONTRACT L4) — cheap ground projection, no FillBoolean union — while a
      // full frame does the clean class union. Both are y≥0-clipped so a caster
      // straddling the receiver still projects a correct footprint.
      G3.setSeedState(groupSeeds); // Scene Seed — shadows use the group's salt
      // Ground.receiveShadows === false (absent = receives): the ground takes no cast shadow at all.
      const groundReceivesShadows = !(p.ground && p.ground.receiveShadows === false);
      if (groundReceivesShadows && Shadows && typeof Shadows.build === 'function' && Lighting) {
        const shadowStyleOf = (objectId) => {
          const st = resolveStyle(objectId, null);
          return { penId: st && st.penId ? st.penId : null };
        };
        // Scene-scope stroke treatment (line type / wobble) for every shadow line.
        const shadowStyleParams = (p.styleTable && p.styleTable.scene && p.styleTable.scene.params) || {};
        // Phase 5 — scene-level shadow controls (angle / density / pen / line
        // type / penumbra layers). Absent ⇒ the legacy hardcoded shadow look.
        const shadowBag = p.shadow || {};
        // I26 inverse mode reaches the ground's OWN fill lines (already emitted
        // into `out` above) to THIN them inside the footprint instead of adding
        // hatch. Passed on every build; only consumed when shadowMode==='inverse'.
        const shadowGroundSink = out;
        // Multi-light: every shadow-casting light drops its own footprint
        // (ambient lights don't cast). Directional lights project PARALLEL along
        // their travel dir; point/spot lights project in PERSPECTIVE from their
        // world position (rays diverge → an enlarged umbra). A lone sun → one
        // shadow set, exactly as before.
        (p.lights || []).forEach((lt) => {
          if (!lt || lt.type === 'ambient' || lt.castShadows === false) return;
          if (lt.type === 'point' || lt.type === 'spot' || lt.type === 'area') {
            if (!lt.position) return;
            // Pass the full record so a spot clips its shadow to the cone and a
            // ranged light drops casters it never reaches (point stays omni).
            Shadows.build(scene, p, bounds, clipper, null, { styleOf: shadowStyleOf, styleParams: shadowStyleParams, shadow: shadowBag, lightPosition: lt.position, light: lt, groundFillPaths: shadowGroundSink })
              .forEach((path) => out.push(path));
            return;
          }
          const dir = Lighting.lightWorldDir(lt);
          if (!dir) return;
          Shadows.build(scene, p, bounds, clipper, dir, { styleOf: shadowStyleOf, styleParams: shadowStyleParams, shadow: shadowBag, groundFillPaths: shadowGroundSink })
            .forEach((path) => out.push(path));
        });
      }

      // Boolean group status for the UI: `out.booleanStatus` is a plain object keyed
      // by group id -> 'ok' | 'empty' | 'budget' | 'draft', copied from
      // scene.booleanStatus (set by Scene3D.Boolean when present). Non-enumerable so
      // the result still behaves as a plain path array; absent when the scene
      // reports none.
      if (scene.booleanStatus && typeof scene.booleanStatus === 'object' && Object.keys(scene.booleanStatus).length) {
        Object.defineProperty(out, 'booleanStatus', { value: scene.booleanStatus, enumerable: false, configurable: true, writable: true });
      }
      return out;
    },
    formula: (p = {}) => {
      const count = Array.isArray(p.objects) && p.objects.length ? p.objects.length : 1;
      const projection = (p.camera && p.camera.projection) === 'perspective' ? 'perspective' : 'orthographic';
      return `3D scene: ${count} object${count === 1 ? '' : 's'} assembled, projected (${projection}) and hidden-line resolved into styled face, edge, and fill targets.`;
    },
    // Test seam (§4.2). The object plot floor is a claim about every legal
    // configuration, not about any one drawing — composed coverage is not
    // observable from the emitted paths (see `scene3d-plot-safety.test.js` on
    // why measuring drawn spacing reports the clipping, not the ladder). This
    // publishes the floor the emitter ACTUALLY uses so the criterion can be
    // asserted where the implementation cannot re-bless its own arithmetic.
    __plotFloorForTest: () => ({
      mult: PLOT_FLOOR_MULT_OBJ,
      coverage: singleFamilyCoverage(PLOT_FLOOR_MULT_OBJ),
    }),
    // Test seam (§4.2). Publishes the fillDensity -> hatch-spacing mapping so
    // the 0-100 backward-compat contract and the 100-200 rescale can be
    // asserted exactly, without the float noise of measuring spacing off
    // projected geometry.
    __hatchSpacingForTest: (density) => hatchSpacing(density),
    // Test seam (I5 follow-up). Publishes the density -> curved master-grid
    // floor mapping (`curvedMasterFloorPen`) that fixes SurfaceFill going
    // flat above ~Density 100 on curved primitives, mirroring the seam above.
    __curvedMasterFloorPenForTest: (density) => curvedMasterFloorPen(density),
    // Test seam (F-01 / W-01). Publishes the density -> curved sparse-end
    // tonePitch mapping (`curvedSparseTonePitch`) that opens up Density 1-49
    // on curved primitives, mirroring the seam above.
    __curvedSparseTonePitchForTest: (density) => curvedSparseTonePitch(density),
    // Test seam (fs-v2-facetedangle). Publishes the density -> automatic
    // tone-zone cross-family floor gate (`crossFloorFor`) that stops the
    // faceted hatch's aggregate bearing drifting with Density above 100,
    // mirroring the two seams above.
    __crossFloorForTest: (density) => crossFloorFor(density),
  };
})();
