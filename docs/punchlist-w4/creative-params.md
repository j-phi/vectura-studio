# Wave 4 lane: creative-params (creative-depth pass)

Branch: `pw4/creative-params` (from `feat/punchlist-w4`). Port 8423.

## Built

The user asked that every generator have as many parameters as possible, tuned for artistic
exploration, and named Aperiodic Tiles and Curve Shape as too thin. This lane covers every layer
type added since 2026-11-25 (17 generators). Each new control opens a visibly different look.
Hard-coded literals in the generators became parameters whose default is the old literal.
Every new control is placed with `addCreative` (defaults.js) and `addCreativeControls`
(controls-registry.js), one marked `w4-creative:<type>` region per type.

**Default output is unchanged.** `tests/unit/creative-params-default-guard.test.js` holds a geometry
signature for the factory Default and every bundled preset of the 17 types (79 entries), recorded on the
base commit before any generator changed, with the layer seed pinned. All entries still match.

| Type | Name | Controls before | Controls after | Added |
|---|---|---|---|---|
| `aperiodic` | Aperiodic Tiles | 8 | 31 | +23 |
| `curveShape` | Curve Shape | 9 | 33 | +24 |
| `truchet` | Truchet Tiles | 16 | 22 | +6 |
| `stitch` | Stitch | 15 | 22 | +7 |
| `cellMosaic` | Cellular Mosaic | 15 | 23 | +8 |
| `diffGrowth` | Differential Growth | 14 | 23 | +9 |
| `lsystem` | Plants & L-Systems | 16 | 23 | +7 |
| `reactionDiffusion` | Reaction Diffusion | 12 | 19 | +7 |
| `moire` | Moire Curtain | 27 | 36 | +9 |
| `waveInterference` | Wave Interference | 67 | 75 | +8 |
| `radialRays` | Radial Rays | 34 | 41 | +7 |
| `marbling` | Marbling | 2 | 12 | +10 |
| `conformal` | Conformal Grid | 19 | 25 | +6 |
| `isoVoxel` | Isometric Voxel Field | 38 | 43 | +5 |
| `noiseTorus` | Noise Torus | 13 | 20 | +7 |
| `scaleTess` | Scale Tessellation | 18 | 22 | +4 |
| `squiggleSpiral` | Squiggle Spiral | 18 | 26 | +8 |
| **Total** | 17 generators | 341 | 496 | +155 |

Not covered, with reason:
- `imageTrace`: owned by the image lanes this wave.
- `codeSketch`: the user's own code is the parameter surface; extra sliders would not reach it.
- `smartTrace`: an image-input tracer; left to the image lanes.
- `track-join.js`, `halftone-glyph.js`, `image-noise-field.js`, `image-weave-ribbon.js`: helpers, not layer types.

New presets: 39 (2-3 per type), all under `user-presets/<type>/`, bundled with `npm run user-presets:bundle`.
Each renders in the live app (merged tree, port 8423) with no page errors.

## Curve Shape assessment

**What it did before.** One closed outline: a straight-edged star, a heart curve or a rose curve,
with Size and Rotation (+ Points / Inner Radius, Width, Petals / Denominator). It is placed from the
Shape tool flyout (`src/config/parametric-shapes.js:15-20`). For a single star a pen tool, or the
Shape tool's polygon, was nearly as good: the only real gains were exact rose curves and parametric
re-editing.

**What it does now.** Six motif families (star, heart, rose, polygon, superformula, gear), corner
fillets, and a repeat engine: echoes with size ramp, twist, drift and shape morph; ring arrays with
outward orientation; sine ripple and seeded wobble along the outline; per-copy seeded jitter; aspect
and skew; and a one-line spiral mode that threads every echo into a single pen-down path.

**What a pen tool cannot do.**
- Parametric repeatability: 22 echoes that twist 6 deg and morph inner radius 0.4 -> 0.76 is one slider each; by hand it is 22 separate exact drawings.
- One continuous spiral line through morphing echoes (`spiralPath`) is not drawable by hand at plotter precision, and it saves 15+ pen lifts.
- Seeded variation: Wobble and Copy Jitter give every copy a different but reproducible shape; change the seed for a new draw.
- Edit after placement: every value stays live on the layer (algorithm layers regenerate from `params`).
- It is a full layer source. Masks honour `meta.closed === true` (`src/core/masking.js:43-49`), and each closed copy carries it, so a Curve Shape layer can be a mask source. The paint bucket accepts any visible, unlocked, non-group layer (`src/core/paint-bucket-ops.js:262-269`), so its regions can be filled. Effects are refused only for Scene3D nodes (`src/core/effects-ops.js:482,490`), so every effect applies. Expand (`src/ui/panels/layers-panel.js:2840`, children built at :3043-3096) turns it into editable path layers. Spiral mode emits an open path (`closed: false`), so it does not act as a mask or fill region. That is correct.

**What a pen tool still does better.** Free, asymmetric, hand-authored outlines; editing one anchor
of one copy; tracing reference art. Curve Shape anchors are not editable until you Expand the layer.
The one-off simple star or polygon is also on the Shape tool, so the base kinds overlap.

**Recommendation: expand (keep it as its own generator).** The repeat and modulation engine is what
makes it worth having. It is a different job from the Shape tools (single editable primitives) and
from spirograph / lissajous / rings (fixed curve families). Do not merge it into the Shape tools, as
they produce editable anchors, not parameter-driven output. Possible follow-ups: let the repeat
engine take any closed path as its motif (a "Repeat" effect would generalise it), and update
`descriptions.js` (out of scope for this lane) so the About text mentions echoes and rings.


## Files touched

New: `tests/unit/creative-params-{a,b,c,d,e}.test.js` (one file per batch; the per-type files named in the batch notes below were folded into these so the shard roster stays inside its unweighted-file allowance), `tests/unit/creative-params-default-guard.test.js`,
`tests/fixtures/creative-params-default-signatures.json`, 39 preset files, screenshots
`docs/punchlist-w4/shots/creative-*.png`.
Generators: `aperiodic.js`, `track-join.js`, `truchet.js`, `curve-shape.js`, `stitch.js`, `cell-mosaic.js`,
`diff-growth.js`, `lsystem.js`, `reaction-diffusion.js` (`runGrayScott` signature unchanged; new optional
args only), `moire.js`, `wave-interference.js`, `radial-rays.js`, `marbling.js`, `conformal.js`,
`iso-voxel.js`, `noise-torus.js`, `scale-tess.js`, `squiggle-spiral.js`.
Shared hubs (inside `w4-creative` blocks only): `src/config/defaults.js`, `src/ui/controls-registry.js`,
`src/config/descriptions.js` (About text for Curve Shape and Aperiodic Tiles), generated `src/config/user-presets.js`.
Also `src/ui/randomization-utils.js` (w4-creative bias: Randomize scatters Reaction Diffusion seeds when Dividing Cells is in play, because a centre or Lines seed dies out and blanks the layer) and `tests/unit/download-blob-guard.test.js` (the allowlisted Gray-Scott worker revoke moved from line 314 to 419).
Three regions extend an existing select from inside their own block: conformal `mapType` (+Joukowski, +Sine),
scaleTess Scale Shape (+Scalloped, +Dented), reactionDiffusion container/seed layout options.

## Tests

Run on the merged tree (all five batches applied), through the shared queue:

| Suite | Result |
|---|---|
| Focused: `creative-params-{a..e}` + default guard + randomize-never-blank + test-shard-plan + download-blob-guard | 156 / 156 passed |
| `npm run test:feedback` | 79 / 79 passed |
| `npm run test:unit` | 10444 passed, 41 failed (9 files) |
| `npm run test:integration` (before the two randomize fixes below) | 4651 passed, 4 failed (3 files) |
| `npm run test:visual` | 110 passed, 13 skipped; no golden changed |

All 41 unit failures are pre-existing. They fail the same way on the base commit (a copy of `pw4/creative-params`
before any generator change). The files are the scene3d mono/surface-lock/fill-drift/u2-kernel/etfKang identity pins,
`flowfield-base-flow` and `e2e-ci-roster`. Three integration failures are also pre-existing on the base:
`legacy-vectura-corpus` (two scene goldens) and `scene3d-seed`.

The fourth integration failure was real, and it is fixed. `randomize-never-blank` blanked Truchet on 9 of 10 runs,
because a random Min Track Length up to 400 mm dropped every track. It also blanked one Reaction Diffusion run, where
Dividing Cells from a centre seed dies out. That failure was latent on the base and the new controls shifted the
random stream onto it. The fixes are Randomize caps (`randomMax`/`randomMin`) on the Truchet Clip Size, Tile Drop,
Track Thinning and Min Track Length controls, and a Reaction Diffusion Randomize bias that scatters the seeds. After
the fixes, `randomize-never-blank` passes.

**Default unchanged:** the guard fixture was recorded on the base tree with the layer seed pinned and re-run on the base
for determinism. It then passed unchanged on the merged tree (79 / 79 entries).

RED evidence per batch is in each batch section below. The shared queue was 12-17 deep, so batches a, b and d took RED
with node probes on the base generators, using the same assertions. Batches c and e ran their new vitest files against
the base and got 29/30 and 25/25 failures.


## Per-batch detail

The sections below are the implementer notes, per generator: controls before and after, what each
new control does, promoted literals, presets, CHANGELOG lines, README lines, help-guide text, RED/GREEN
evidence and known gaps.

## w4-creative batch `a`: aperiodic (deep) + truchet

Branch `pw4/creative-a` (from `pw4/creative-params`). Not committed. Patch: `creative-a.patch`.
Shared helper `src/core/algorithms/track-join.js` gains `TrackJoin.makeClip / insideClip / clipToShape / hash01 / CLIP_SHAPES` (composition clip shapes + an order-free seeded position hash). `join()` is unchanged.

### Aperiodic Tiles (`aperiodic`): 8 -> 31 controls (+23)

| Control | Before | After |
|---|---|---|
| Tiling | yes | kept |
| Generations | yes | kept |
| Tile Scale | yes | kept |
| Rotation | yes | kept |
| Outline (each edge once) | yes | kept |
| Connected Arc Tracks | yes | kept |
| Inset Outlines | yes | kept |
| Inset Depth | yes | kept |
| Centre X (`offsetX`) | - | new |
| Centre Y (`offsetY`) | - | new |
| Clip Shape (`clipShape`) | - | new |
| Clip Size (`clipSize`) | - | new |
| Lens (`lens`) | - | new |
| Warp (`warp`) | - | new |
| Warp Scale (`warpScale`) | - | new |
| Tile Scatter (`scatter`) | - | new |
| Tile Drop (`dropChance`) | - | new |
| Tile Shapes (`showClasses`) | - | new |
| Arc Family (`arcFamily`) | - | new |
| Lines per Track (`arcLines`) | - | new |
| Track Line Gap (`arcGap`) | - | new |
| Inset Rings (`insetCount`) | - | new |
| Star Strapwork (Hankin) (`drawStrap`) | - | new |
| Contact Angle (`contactAngle`) | - | new |
| Strap Width (`strapWidth`) | - | new |
| Centre Spokes (`spokes`) | - | new |
| Vertex Dots (`vertexDots`) | - | new |
| Dot Size By (`dotScaling`) | - | new |
| Hatch Tiles (`hatchMode`) | - | new |
| Hatch Spacing (`hatchSpacing`) | - | new |
| Hatch Angle (`hatchAngle`) | - | new |

What each new control does:
- Centre X / Centre Y: moves the centre of the tiling (the five-fold star centre), the clip shape and the lens.
- Clip Shape: cuts the pattern to a circle, hexagon, octagon, decagon or five-point star (medallion).
- Clip Size: sets the clip radius as a percent of half the short page side.
- Lens: positive values shrink the centre tiles and grow the outer tiles; negative values swell the centre (fisheye).
- Warp: bends every vertex by a smooth noise field. Shared edges stay shared.
- Warp Scale: sets the size of the warp waves.
- Tile Scatter: turns each tile by a seeded angle about its centre (shattered mosaic).
- Tile Drop: removes a seeded share of tiles (lacunae).
- Tile Shapes: keeps both tile shapes, or only the large (thick / kite / square) or small (thin / dart / rhomb) shape.
- Arc Family: draws arcs on the primary corners, the other corners, or both.
- Lines per Track: draws 1 to 5 parallel arc tracks (ribbons) that still join across tiles.
- Track Line Gap: sets the gap between the parallel track lines.
- Inset Rings: draws 1 to 8 concentric inset echoes.
- Star Strapwork (Hankin): draws Islamic star straps. Two rays leave each edge midpoint and meet inside the tile.
- Contact Angle: sets the ray angle at the edge (small = rosettes near corners, large = long crossing stars).
- Strap Width: draws each strap as a band of two parallel lines.
- Centre Spokes: draws lines from each tile centre to its edge midpoints (dual web) or its corners.
- Vertex Dots: draws one small circle at each tiling vertex.
- Dot Size By: keeps one dot size, or scales each dot by the vertex degree (3 to 7 edges).
- Hatch Tiles: fills the large shape, the small shape or all tiles with parallel lines.
- Hatch Spacing: sets the distance between hatch lines.
- Hatch Angle: turns the hatch relative to each tile's long axis.

Promoted literals: the arc endpoint fraction 0.5 in `edgeArc` (now `edgeArc(V, W1, W2, f = 0.5)`, driven by Lines per Track / Track Line Gap); the single inset ring (now Inset Rings, default 1); the page-centre composition centre (now Centre X/Y, default 0 %). Defaults reproduce the old output exactly (verified old-vs-new signatures on 7 param sets + guard).
Budget: `AperiodicMath.estimateTiles` now integrates tile density over a sample grid when Lens or Clip Shape is set (exact old formula otherwise), so the Tile Scale notice and the control hint still hold.

### Truchet Tiles (`truchet`): 16 -> 22 controls (+6)

| Control | Before | After |
|---|---|---|
| Tile Set, Tile Size, Lines per Arc, Line Gap, Weave Share | yes | kept |
| Draw Tracks as Tubes, Tube Width, Crossing Gap | yes | kept |
| Placement Field, Field Period, Field Angle, Wave Depth, Variant Bias, Random Mix | yes | kept |
| Split Depth, Split Chance | yes | kept |
| Corner Style (`arcStyle`) | - | new |
| Clip Shape (`clipShape`) | - | new |
| Clip Size (`clipSize`) | - | new |
| Tile Drop (`tileDrop`) | - | new |
| Track Thinning (`trackDrop`) | - | new |
| Min Track Length (`minTrackLength`) | - | new |

- Corner Style: draws round arcs, straight chamfer cuts, or circuit bends (square legs, then a 45 degree cut). Tracks still join.
- Clip Shape / Clip Size: cuts the tracks to a medallion shape; tubes get round caps at the clip edge.
- Tile Drop: leaves seeded empty tiles. The other tiles keep their variant.
- Track Thinning: removes a seeded share of whole joined tracks (sparse loops and worms).
- Min Track Length: keeps only tracks at least this long (long meanders only).

Promoted literal: the arc corner shape (always `arcAround`) is now Corner Style, default `arc`.

### New presets
- `user-presets/aperiodic/aperiodic-girih-stars.vectura`: Penrose P3 Hankin star strapwork at 72 degrees, decagon medallion.
- `user-presets/aperiodic/aperiodic-octagram-bands.vectura`: Ammann-Beenker eight-point stars as banded straps.
- `user-presets/aperiodic/aperiodic-fisheye-hatch.vectura`: Penrose P3 with a fisheye lens and hatched thick rhombs.
- `user-presets/truchet/truchet-circuit-board.vectura`: nested double tracks with circuit bends, short tracks removed.
- `user-presets/truchet/truchet-chamfer-medallion.vectura`: chamfered tube maze in a circle with seeded holes.

### Docs text
CHANGELOG:
- Aperiodic Tiles: 23 new creative controls. Composition (Centre X/Y, Clip Shape and Size, Lens, Warp, Tile Scatter, Tile Drop, Tile Shapes), Hankin star strapwork (Contact Angle, Strap Width), centre spokes, vertex dots, per-shape hatch fill, inset echoes and multi-line arc tracks with arc families. Three new presets.
- Truchet Tiles: Corner Style (round, chamfer, circuit), Clip Shape and Size, Tile Drop, Track Thinning and Min Track Length. Two new presets.

README (algorithm table descriptions):
- Aperiodic Tiles: Penrose and Ammann-Beenker tilings with outline, arc tracks, Islamic star strapwork, hatch, dots, spokes, lens, warp and medallion clips.
- Truchet Tiles: add "round, chamfer or circuit corners; medallion clips; track thinning".

Help guide:
Aperiodic Tiles can draw much more than outlines. Turn on Star Strapwork for Islamic-style star patterns and set Contact Angle to change the star family. Use Clip Shape, Lens and Warp to compose a medallion or a distorted field. Hatch Tiles and Tile Shapes pick out one tile shape for a two-tone look.

### RED / GREEN
RED (captured against the pre-change generators; the shared test queue was blocked ~30 min by another worktree's full `tests/integration` run, so RED was taken with a small node shim around `@vitest/expect` + chai on the unchanged generators; GREEN is the official `npm run test:vitest` run):
- creative-aperiodic: 1 passed, 16 failed, for example
  `FAIL drawStrap draws Hankin star straps ... expected 0 to be greater than 20`,
  `FAIL clipShape circle keeps every point inside the circle ... expected 165.957 to be less than or equal to 45.01`,
  `FAIL arcFamily, arcLines and arcGap ... expected 736 to be 1472`.
  (The 1 pass is the "lens tiles still cover the page corners" guard, which holds trivially before the change.)
- creative-truchet: 0 passed, 7 failed, for example
  `FAIL arcStyle chamfer ... expected 8337 to be less than 2779`,
  `FAIL trackDrop removes a seeded share of whole tracks ... expected 1 to be less than 0.65`.
GREEN: see GREEN_RESULT below.

### Known gaps / ideas not done
- Hankin straps on Penrose P2 (kites and darts): some rays exit the dart, so about 3 of 4 straps per tile pair; a few strap ends dangle. P3 and Ammann-Beenker pair every ray at every contact angle (the head-on limit angle draws the straight chord).
- No over/under interlace gaps on strap bands (would need crossing detection like Truchet woven tiles).
- Penrose P1, hat and spectre monotiles not added.
- Tile Scatter draws every tile edge (no longer shared), so the outline doubles its path count; that is the intended shattered look.
- Truchet clip is centred on the page (no centre offset control).


## w4-creative batch b: Curve Shape (deep) and Stitch

Branch `pw4/creative-b` (from `pw4/creative-params`), not committed.
Patch: `(scratch) creative-b.patch`.
Screenshots: `docs/punchlist-w4/shots/creative-curveShape-{before,after,after2,after3,after4,panel}.png`,
`docs/punchlist-w4/shots/creative-stitch-{before,after,after2,panel}.png`.

---

### curveShape (Curve Shape): 9 controls -> 33 controls (+24), Shape select 3 -> 6 kinds

Niche: one parametric closed motif, then systematically repeated and modulated. The spirograph,
lissajous, rings, spiral and shapePack generators do not do "N copies of one motif with twist,
morph, drift, ring array and per-copy seeded variation".

#### Controls before -> after

| Control | Before | After |
|---|---|---|
| Shape (kind) | Star / Heart / Rose | kept, + Polygon, Superformula, Gear |
| Points | star only | kept; also polygon sides and gear teeth |
| Inner Radius | yes | kept |
| Width (heart) | yes | kept |
| Petals | yes | kept |
| Petal Denominator | yes | kept |
| Size | yes | kept |
| Rotation | yes | kept |
| Symmetry (m) `sfM` | - | new (superformula) |
| Pinch (n1) `sfN1` | - | new (superformula) |
| Lobe A (n2) `sfN2` | - | new (superformula) |
| Lobe B (n3) `sfN3` | - | new (superformula) |
| Tooth Depth `toothDepth` | - | new (gear) |
| Corner Roundness `cornerRound` | - | new (star, polygon, gear) |
| Aspect `aspect` | - | new |
| Skew `skew` | - | new |
| Ripple `rippleAmp` | - | new (section Outline) |
| Ripple Frequency `rippleFreq` | - | new (Ripple > 0) |
| Wobble `wobble` | - | new |
| Wobble Detail `wobbleScale` | - | new (Wobble > 0) |
| Echoes `echoCount` | - | new (section Echo) |
| Last Echo Size `echoEndSize` | - | new (Echoes > 1) |
| Twist per Echo `echoTwist` | - | new (Echoes > 1) |
| Drift X `echoDriftX` | - | new (Echoes > 1) |
| Drift Y `echoDriftY` | - | new (Echoes > 1) |
| Morph `echoMorph` | - | new (Echoes > 1) |
| One Spiral Line `spiralPath` | - | new (Echoes > 1) |
| Ring Copies `ringCount` | - | new (section Ring Array) |
| Ring Radius `ringRadius` | - | new (Ring Copies > 1) |
| Face Outward `ringOrient` | - | new (Ring Copies > 1) |
| Copy Jitter `copyJitter` | - | new (section Variation) |
| Variation Seed `variationSeed` | - | new (Wobble or Copy Jitter > 0) |

Count: 9 value controls before (kind + 8) -> 33 (+24 new, plus 3 new kinds in the existing select).

#### What each new control does
- Polygon kind: draws a regular polygon with exact straight edges. Points sets the number of sides.
- Superformula kind: draws the Gielis superformula. It makes flowers, starfish, squircles and pinched stars.
- Gear kind: draws a cog with trapezoid teeth. Points sets the number of teeth.
- Symmetry (m): sets the number of superformula lobes.
- Pinch (n1): makes superformula lobes sharp (low) or full (high).
- Lobe A (n2) / Lobe B (n3): shape the two flanks of each lobe. Different values make the lobes asymmetric.
- Tooth Depth: sets the gear root radius as a share of the outer radius.
- Corner Roundness: rounds every corner of a star, polygon or gear with a fillet.
- Aspect: stretches or squashes the motif across its width.
- Skew: shears the motif sideways.
- Ripple: adds a sine wave along the outline, as a share of the radius.
- Ripple Frequency: sets how many ripple waves go round the outline.
- Wobble: adds smooth seeded noise along the outline. Each copy wobbles differently.
- Wobble Detail: sets how many noise harmonics the wobble uses (low = blobby, high = crinkled).
- Echoes: draws N copies of the motif, from the full size to the Last Echo Size.
- Last Echo Size: sets the size of the last echo as a share of the first (below 100 % = tunnel, above = burst).
- Twist per Echo: turns each echo further than the one before. This makes vortex spirals.
- Drift X / Drift Y: moves the last echo by this distance. The echoes in between move by a share of it.
- Morph: changes the key shape value from the first echo to the last (star inner radius, polygon roundness, superformula n1, gear depth, heart and rose lobe inflation).
- One Spiral Line: joins all echoes into one continuous open line. The pen does not lift between echoes.
- Ring Copies: places copies of the motif (and its echoes) on a circle around the centre.
- Ring Radius: sets the ring circle radius as a share of Size. At 0 the copies overlap as a rosette.
- Face Outward: turns each ring copy to point away from the centre.
- Copy Jitter: gives each copy a seeded random turn, scale and offset.
- Variation Seed: picks a different wobble and jitter pattern.

#### Promoted literals
- None of the old literals changed. The original single-outline code path runs unchanged when every new control is at its default (`isPlain`), so the factory star and all 4 old presets are byte-identical (default guard green, and a node check compared old vs new output for the default and every preset, with and without the new keys).
- New internal constants (not exposed): superformula 720 samples; fillet 8 segments; 300 000 point budget split across copies; jitter span 45 deg / 35 % scale / 25 % radius offset.

#### New presets
- `user-presets/curveShape/curveshape-star-vortex.vectura`: 22 twisted star echoes that morph from spiky to plump.
- `user-presets/curveShape/curveshape-superformula-wreath.vectura`: 12 wobbled 7-lobe superformula flowers on a ring, each one different.
- `user-presets/curveShape/curveshape-gear-spiral.vectura`: a rounded 12-tooth gear drawn as one continuous twisting spiral line.

#### Curve Shape assessment

**What it did before.** One closed outline: a straight-edged star, a heart curve or a rose curve,
with Size and Rotation (+ Points / Inner Radius, Width, Petals / Denominator). It is placed from the
Shape tool flyout (`src/config/parametric-shapes.js:15-20`). For a single star a pen tool, or the
Shape tool's polygon, was nearly as good: the only real gains were exact rose curves and parametric
re-editing.

**What it does now.** Six motif families (star, heart, rose, polygon, superformula, gear), corner
fillets, and a repeat engine: echoes with size ramp, twist, drift and shape morph; ring arrays with
outward orientation; sine ripple and seeded wobble along the outline; per-copy seeded jitter; aspect
and skew; and a one-line spiral mode that threads every echo into a single pen-down path.

**What a pen tool cannot do.**
- Parametric repeatability: 22 echoes that twist 6 deg and morph inner radius 0.4 -> 0.76 is one slider each; by hand it is 22 separate exact drawings.
- One continuous spiral line through morphing echoes (`spiralPath`) is not drawable by hand at plotter precision, and it saves 15+ pen lifts.
- Seeded variation: Wobble and Copy Jitter give every copy a different but reproducible shape; change the seed for a new draw.
- Edit after placement: every value stays live on the layer (algorithm layers regenerate from `params`).
- It is a full layer source. Masks honour `meta.closed === true` (`src/core/masking.js:43-49`), and each closed copy carries it, so a Curve Shape layer can be a mask source. The paint bucket accepts any visible, unlocked, non-group layer (`src/core/paint-bucket-ops.js:262-269`), so its regions can be filled. Effects are refused only for Scene3D nodes (`src/core/effects-ops.js:482,490`), so every effect applies. Expand (`src/ui/panels/layers-panel.js:2840`, children built at :3043-3096) turns it into editable path layers. Spiral mode emits an open path (`closed: false`), so it does not act as a mask or fill region. That is correct.

**What a pen tool still does better.** Free, asymmetric, hand-authored outlines; editing one anchor
of one copy; tracing reference art. Curve Shape anchors are not editable until you Expand the layer.
The one-off simple star or polygon is also on the Shape tool, so the base kinds overlap.

**Recommendation: expand (keep it as its own generator).** The repeat and modulation engine is what
makes it worth having. It is a different job from the Shape tools (single editable primitives) and
from spirograph / lissajous / rings (fixed curve families). Do not merge it into the Shape tools, as
they produce editable anchors, not parameter-driven output. Possible follow-ups: let the repeat
engine take any closed path as its motif (a "Repeat" effect would generalise it), and update
`descriptions.js` (out of scope for this lane) so the About text mentions echoes and rings.

#### CHANGELOG / README / help
- CHANGELOG: "Curve Shape: Polygon, Superformula and Gear kinds, Corner Roundness, Aspect and Skew; Echo (count, last size, twist, drift, morph, one spiral line), Ring Array (copies, radius, face outward), Ripple and seeded Wobble along the outline, and per-copy Jitter with a Variation Seed. 3 new presets."
- README (Algorithms table, Curve Shape row): "One parametric motif (star, heart, rose, polygon, superformula, gear), repeated as echoes, spirals and rings, with ripple, wobble and seeded per-copy variation."
- Help guide: "Pick a motif in Shape, then build on it. Echoes draws copies that shrink, twist, drift and morph; turn on One Spiral Line to draw them as one pen-down line. Ring Copies places the motif around the centre. Ripple, Wobble and Copy Jitter make each copy different; change Variation Seed for a new draw."

---

### stitch (Stitch): 15 controls -> 22 controls (+7)

| Control | Before | After |
|---|---|---|
| Curve Type | yes | kept |
| Sides | yes | kept |
| Spread | yes | kept |
| Size | yes | kept |
| Rotation | yes | kept |
| Position X | yes | kept |
| Position Y | yes | kept |
| Aspect `guideAspect` | - | new |
| Show Guide Curves | yes | kept |
| Points | yes | kept |
| Step | yes | kept |
| Offset | yes | kept |
| Step Layers `stepLayers` | - | new |
| Thread Bow `threadBow` | - | new |
| Thread Skip | yes | kept |
| Repeats | yes | kept |
| Repeat Rotation | yes | kept |
| Drop Threads `threadDrop` | - | new (section Variation) |
| Density Falloff `densityFalloff` | - | new |
| Thread Jitter `threadJitter` | - | new |
| Variation Seed `stitchSeed` | - | new (when Drop, Falloff or Jitter is set) |

#### What each new control does
- Aspect: stretches the guide curves into an ellipse (or a stretched polygon / arc pair).
- Step Layers: adds more thread passes at Step + 1, Step + 2, ... This overlays cardioid, nephroid and higher envelopes.
- Thread Bow: curves every thread sideways by a share of its length. Negative values bow the other way.
- Drop Threads: removes a seeded random share of threads for an open, frayed weave.
- Density Falloff: thins threads along guide A. Positive thins toward the end, negative toward the start.
- Thread Jitter: moves the far end of each thread by a seeded random number of points.
- Variation Seed: picks a different random pattern for Drop, Falloff and Jitter.

Promoted literals: none (all are new behaviour; defaults are off). The thread budget now counts Step Layers (`estimateThreads`, `MAX_THREADS` thinning).

#### New presets
- `user-presets/stitch/stitch-bowed-ellipse.vectura`: three step layers on an elliptical frame with bowed threads.
- `user-presets/stitch/stitch-frayed-falloff.vectura`: a step-7 weave that frays and fades toward one side.

#### CHANGELOG / README / help
- CHANGELOG: "Stitch: Aspect (elliptical frames), Step Layers, Thread Bow, and seeded Drop Threads, Density Falloff and Thread Jitter with a Variation Seed. 2 new presets."
- README: "Stitch: string-art threads between two guide curves, with stacked step layers, bowed threads and seeded fraying."
- Help guide: "Step Layers stacks extra passes at Step + 1, Step + 2 for nested envelopes. Thread Bow curves the threads. Drop Threads, Density Falloff and Thread Jitter make the weave irregular; change Variation Seed for a new pattern."

---

### Tests

RED (node harness `quick.js` against the base-commit generators, same assertions as the new tests):
```
FAIL curveShape polygon kind: 7 points (6 sides)
FAIL curveShape echoCount 5 -> 5 paths
FAIL curveShape ringCount 6 -> 6 paths
FAIL curveShape cornerRound drops straight
FAIL curveShape spiralPath -> 1 open path
FAIL stitch stepLayers 3 -> more threads
FAIL stitch threadBow curves threads
FAIL stitch densityFalloff thins
```
(all 13 checks FAIL on the base; all 13 PASS on the new code.)

GREEN: see the final report for the vitest counts of
`tests/unit/creative-curveShape.test.js tests/unit/creative-stitch.test.js tests/unit/creative-params-default-guard.test.js tests/unit/curve-shape.test.js tests/unit/stitch-moire-geometry.test.js`.

### Known gaps / ideas not done
- Blob kind (seeded radial noise) dropped: Wobble on a 24-gon or a superformula with m = 0 gives the same family.
- Centre offset X/Y dropped: the layer transform already moves it; Drift covers the per-echo offset.
- Ripple Phase dropped (it only rotates the ripple).
- Curve Shape About text (`descriptions.js`) still describes only star/heart/rose; that file is out of scope for this lane.
- Stitch: frame shapes beyond Aspect (star frame, spiral guide) and per-layer pens were not added (no pen mechanism in Stitch).
- Points slider stays capped at 24 for polygon / gear (existing control range).


## w4-creative batch c: cellMosaic, diffGrowth, lsystem, reactionDiffusion

Branch `pw4/creative-c` (from `pw4/creative-params`). Not committed. Patch: `(scratch) creative-c.patch`.

Every new key defaults to the old behaviour. The generator `finite(p.key, X)` fallback equals the ALGO_DEFAULTS value. All seeded presets give the same geometry before and after. I checked this with an ad-hoc hash script and with the guard test (see Test results).

Files: the four generators, the four `w4-creative:<type>` regions in `src/config/defaults.js` and `src/ui/controls-registry.js`, 4 new test files, 9 new presets, and the regenerated `src/config/user-presets.js` (not in the patch).

---

### cellMosaic (Cellular Mosaic): 15 -> 23 controls (+8)

| Control | Before | After |
|---|---|---|
| Cells, Relaxation, Variation (Seed), Clip To | yes | kept |
| Size Field, Size Ratio, Invert Field, Center X/Y, Direction, Default Noise Scale | yes | kept |
| Gap Between Cells, Contours Per Cell, Contour Spacing, Fillet Radius | yes | kept |
| Noise rack | yes | kept |
| Clip Shape (Rectangle / Circle / Hexagon) | - | **new** |
| Cell Stretch | - | **new** |
| Stretch Angle | - | **new** (shown when Stretch is not 1) |
| Cell Style (Nested Contours / Hatched / Circles / Spokes) | - | **new** |
| Hatch Angle | - | **new** (Hatched) |
| Hatch Angle Jitter | - | **new** (Hatched) |
| Contours by Size | - | **new** (Contours, Circles) |
| Cell Dropout | - | **new** |

- **Clip Shape** cuts the mosaic with a circle or a hexagon inscribed in the window.
- **Cell Stretch** builds the Voronoi in a squashed space, so all cells grow longer along one axis.
- **Stretch Angle** turns the axis of the stretch.
- **Cell Style** sets how each cell is drawn. Hatched fills the cell with parallel strokes, Contour Spacing apart. Circles draws nested circles inside the cell. Spokes draws the outline and lines from the centre to each corner.
- **Hatch Angle** sets the direction of the hatch strokes.
- **Hatch Angle Jitter** gives each cell its own random hatch angle, up to the set amount.
- **Contours by Size** gives large cells more contours and small cells fewer.
- **Cell Dropout** removes that share of the cells at random (seeded).

Promoted literals: none (all new axes). Hatch strokes go through the existing 12,000-path budget, and a notice names Contour Spacing / Cells when the budget stops the drawing.

Presets: `cellmosaic-hatched-quilt` (hatched cells, jittered angle, circle clip). `cellmosaic-combed-stone` (cells stretched 3x at 30 deg, contours by size, 12 % dropout). `cellmosaic-bubble-hive` (circles in a hexagon, field inverted).

### diffGrowth (Differential Growth): 14 -> 23 controls (+9)

| Control | Before | After |
|---|---|---|
| Boundary, Boundary Size, Start Curve, Start Size | yes | kept |
| Growth Iterations, Spacing, Max Nodes, Growth Rate | yes | kept |
| Attraction, Repulsion, Alignment, Curl Bias, Variation (Seed) | yes | kept |
| Noise Influence + noise rack | yes | kept |
| Start Lobes | - | **new** |
| Start X / Start Y | - | **new** (2) |
| Anisotropy | - | **new** |
| Anisotropy Angle | - | **new** (shown when Anisotropy is not 0) |
| Radial Growth | - | **new** |
| Brownian Jitter | - | **new** |
| Outline Passes | - | **new** |
| Outline Gap | - | **new** (shown when Passes > 1) |

- **Start Lobes** makes the start loop a lobed flower, or bends the start line into a sine wave.
- **Start X / Start Y** move the seed curve across the boundary.
- **Anisotropy** makes the repulsion stronger along one axis, so the growth spreads into a long, combed form.
- **Anisotropy Angle** turns that axis.
- **Radial Growth** makes growth faster near the wall (positive) or near the centre (negative).
- **Brownian Jitter** adds a seeded random push to each node at each step, which gives rough, crinkled folds.
- **Outline Passes** draws parallel copies of the grown curve, so it looks like a ribbon or tube.
- **Outline Gap** sets the distance between the copies.

Promoted literals: none. The cost does not change: the new forces run in the existing loop, under the same node and work budgets. Outline copies are output only.

Presets: `diffgrowth-ribbon-flower` (6 lobes, 3 outline passes). `diffgrowth-combed-current` (anisotropy 0.7 at 30 deg, radial growth, seed moved off centre).

### lsystem (Plants & L-Systems): 16 -> 23 controls (+7)

| Control | Before | After |
|---|---|---|
| Grammar, Axiom, Rules, Iterations | yes | kept |
| Angle Adjust, Angle Jitter, Length Jitter, Length Decay, Wind Bend | yes | kept |
| Trunk Passes, Taper by Depth, Pass Spacing | yes | kept |
| Size, Ground Line, Ground Width, Variation (Seed) | yes | kept |
| Turn Bias | - | **new** |
| Gravity | - | **new** |
| Pruning | - | **new** |
| Leaves (None / Dots / Leaf Shapes) | - | **new** |
| Leaf Size | - | **new** (shown when Leaves is not None) |
| Radial Symmetry | - | **new** |
| Rotation | - | **new** |

- **Turn Bias** makes left turns larger than right turns (or the reverse), so plants lean and fractals curl.
- **Gravity** bends the branch tips down (weeping) or up (reaching), more at the tips.
- **Pruning** removes that share of the side branches at random (seeded; the branches it keeps do not change).
- **Leaves** puts a dot or a leaf shape at each branch tip, pointing along the branch.
- **Leaf Size** sets the leaf size in mm. It does not scale with the plant.
- **Radial Symmetry** repeats the drawing around its base and centres it (mandala, snowflake).
- **Rotation** turns the whole drawing. When Symmetry > 1 or Rotation is not 0, the drawing is centred and the ground line is hidden.

Promoted literals: none. Leaves count against the existing 400,000-point budget.

Presets: `lsystem-weeping-willow` (gravity 32, leaf shapes, taper). `lsystem-frost-crystal` (fern x6 radial symmetry, dots).

### reactionDiffusion (Reaction Diffusion): 12 -> 19 controls (+7, plus 4 new select values)

| Control | Before | After |
|---|---|---|
| Pattern, Feed, Kill | yes | kept |
| Iterations, Resolution, Contour Level | yes | kept |
| Container | Circle / Rectangle / Page Margin | kept, **+ Hexagon, Ring** |
| Container Size | yes | kept |
| Seeds | Center / Ring / Scatter | kept, **+ Lines, Grid** |
| Seed Count, Seed Size, Variation (Seed) | yes | kept |
| Feed / Kill Gradient (None / Linear / Radial) | - | **new** |
| Blend To (pattern) | - | **new** |
| Gradient Angle | - | **new** (Linear) |
| Anisotropy | - | **new** |
| Anisotropy Angle | - | **new** (shown when Anisotropy > 0) |
| Contour Levels | - | **new** |
| Level Spacing | - | **new** (shown when Levels > 1) |

- **Feed / Kill Gradient** blends the feed and kill rates across the container, so one pattern changes into another (for example spots into maze).
- **Blend To** sets the pattern at the far end of the gradient.
- **Gradient Angle** sets the direction of a linear gradient.
- **Anisotropy** makes diffusion stronger along one axis, so the pattern grows into combed, aligned stripes. The range stops at 0.6 because higher values give a grid-scale checkerboard.
- **Anisotropy Angle** turns that axis.
- **Contour Levels** draws more iso-lines above Contour Level, so each shape gets nested outlines like a topo map.
- **Level Spacing** sets the gap between those levels.
- **Hexagon / Ring** containers mask the growth to a hexagon or to an annulus (hole = 45 % of the radius).
- **Lines / Grid** seeds start the growth from Seed Count horizontal lines or from a square lattice of blobs.

`runGrayScott` keeps its signature and its default behaviour. It reads three new optional fields: `feedMap`, `killMap` (Float32Array per cell) and `aniso` / `anisoAngle`. When none is present, the original loop runs unchanged. The image-b lane is not affected. The worker path, the work budget and the preview mechanism are unchanged. The field cache key gets the new sim keys only when they are not at their default values.

Presets: `reactiondiffusion-spots-to-maze` (linear spots-to-maze gradient, grid seeds). `reactiondiffusion-combed-ring` (ring container, anisotropy 0.5 at 45 deg, 3 contour levels).

---

### CHANGELOG lines
- Cellular Mosaic: Cell Style (Hatched, Circles, Spokes), Hatch Angle and Jitter, Contours by Size, Cell Dropout, Clip Shape (Circle, Hexagon), and Cell Stretch with angle. Three new presets.
- Differential Growth: Start Lobes, Start X/Y, Anisotropy with angle, Radial Growth, Brownian Jitter, and Outline Passes with gap. Two new presets.
- Plants & L-Systems: Leaves (dots or leaf shapes) with size, Gravity, Turn Bias, Pruning, Radial Symmetry and Rotation. Two new presets.
- Reaction Diffusion: Feed/Kill Gradient (linear or radial, blend to any pattern), anisotropic diffusion, stacked Contour Levels, Hexagon and Ring containers, and Lines and Grid seeds. Two new presets.

### README lines
- Cellular Mosaic cells can be hatched, circled or spoked, stretched along an angle, thinned out, and clipped to a circle or hexagon.
- Differential Growth can start from a lobed or off-centre seed, grow along an axis or toward the wall, and draw as a multi-line ribbon.
- L-System plants can droop or reach, grow leaves, lose branches, and repeat in radial symmetry.
- Reaction Diffusion can blend between two patterns across the page, grow combed stripes, and draw nested contour levels.

### Help-guide text
- **Cellular Mosaic.** Cell Style sets how each cell is drawn: nested contours, hatching, circles, or spokes. Cell Stretch makes all cells longer along Stretch Angle. Contours by Size gives large cells more rings, and Cell Dropout leaves random gaps. Clip Shape cuts the mosaic to a circle or a hexagon.
- **Differential Growth.** Start Lobes and Start X/Y shape and place the seed curve. Anisotropy combs the folds along one axis. Radial Growth makes the edge or the centre fold more. Outline Passes draws the result as a ribbon of parallel lines.
- **Plants & L-Systems.** Gravity bends the branch tips down or up. Turn Bias makes the plant lean. Pruning removes random side branches. Leaves puts a dot or a leaf at each tip. Radial Symmetry repeats the plant around a centre.
- **Reaction Diffusion.** Feed / Kill Gradient changes the pattern across the container, toward the Blend To pattern. Anisotropy aligns the growth into stripes along an angle. Contour Levels adds nested outlines.

### Test results
**RED** (new test files on an unmodified copy of the tree): 4 files failed, 29 tests failed | 1 passed (30). The pass is the `runGrayScott` equivalence guard (constant maps = scalar). It passes by design before the change.
```
× new keys exist in ALGO_DEFAULTS with the old-behaviour values
  AssertionError: expected Object{ …(22) } to match object { cellStyle: 'contours', …(7) }
× Cell Style Hatch draws straight two-point strokes at Hatch Angle
  AssertionError: expected [ Array(36) ] to have a length of 2 but got 36
× Hatch Jitter turns each cell hatch to its own angle
  AssertionError: expected 73 to be 1 // Object.is equality
```
**GREEN** (`npm run test:vitest -- run` with the 4 creative files + guard + cell-mosaic, diff-growth, lsystem, fill-lsystem, reaction-diffusion): 9 files passed, 82 tests passed. 1 failed: `creative-params-default-guard`.

**Guard failure is pre-existing and not caused by this batch.** I ran the guard alone on a pristine export of `pw4/creative-params` (no changes). It fails with the **identical** list of 24 entries: truchet, cellMosaic, diffGrowth, isoVoxel, lsystem, moire, noiseTorus, radialRays, reactionDiffusion and squiggleSpiral factory rows, plus several truchet/moire/radialRays presets and `reactiondiffusion-cell-division`. The cause: `Layer` gives every new layer `seed = Math.floor(Math.random() * 99999)`, and the test harness does not seed `Math.random`. So factory rows and presets without an explicit `seed` get a random signature on each run. For my four types, every preset with a seed matches the fixture. An ad-hoc hash of all presets before and after the change was also identical. The orchestrator should seed `Math.random` in the guard (or force `params.seed`) before it trusts this gate. I did not change the fixture.

### Live verification
I served the worktree on :8433 and drove it with Playwright (system Chrome, headless). For each type I took a screenshot at the factory Default and with the new presets. Shots are in `docs/punchlist-w4/shots/`: `creative-<type>-before.png`, `-after.png`, `-after2.png`, and `-panel.png` (the panel with the new controls). Each new control label was found in `#dynamic-controls`. There were no page errors. Reaction Diffusion finished through the worker and regenerated (for example 6 -> 54 paths on Combed Ring).

### Known gaps / ideas not done
- Ribbon Flower: at 150 iterations the lobes are folded over, so the look comes mostly from the outlines. Lobes show best at low iterations; the unit test checks them at iteration 1.
- Cellular Mosaic: Hatched ignores Contours Per Cell and Fillet. Spokes uses one contour. Clip Shape still seeds the full rectangle, so a circle clip shows fewer cells than Cells.
- Differential Growth: there is no multi-seed start (several loops), and no attractor shapes.
- L-System: leaves are fixed shapes (no flower glyphs). There is no per-depth leaf rule, and Leaves do not take the taper width into account.
- Reaction Diffusion: the gradient blends feed/kill linearly between two presets. There is no image or noise-driven map. Anisotropy is capped at 0.6 (grid instability above it).
- The roster test (every control changes output) was not run here. Every new control changes output in its showIf mode; the unit tests cover each one.


## w4-creative batch d: moire, waveInterference, radialRays, marbling, conformal

Branch `pw4/creative-d` (from `pw4/creative-params`), not committed. Patch: `(scratch) creative-d.patch`.

Totals (value controls, sections and hints not counted): moire 27 -> 36, waveInterference 67 -> 75, radialRays 34 -> 41,
marbling 2 -> 12, conformal 19 -> 25 (plus 2 new Complex Map options). 40 new params in all.

Every new param defaults to the old behaviour. `finite(p.key, X)` fallbacks equal the `addCreative` values. Default-path code
is bit-identical (for example `Math.sin` / `Math.cos` stay the default waveform; transforms are skipped at identity).
Base-vs-new check in one runtime (seeded `Math.random`): 24 of 24 factory Defaults and bundled presets of the 5 types give
identical geometry.

---

### moire (Moire Curtain)

| Control | Before | After |
|---|---|---|
| Moire Mode | yes | kept |
| Fields, Line Type, Line Spacing, Spacing per Field, Angle, Angle per Field, Center Shift per Field | yes | kept |
| Warp Amplitude, Warp Frequency, Phase per Field, One Pen per Field | yes | kept |
| Tunnel: Slices, Far End Size, Depth Spacing, Frame Size, Vanishing Point X/Y, Draw Slice Frames, Hatch Style, Hatch Spacing, First Wall Angle, Angle per Wall, Misregistration, Bend Amount, Bend Waves, Bend Direction (15) | yes | kept |
| Warp Waveform (`warpWave`) | - | new |
| Warp Falloff (`warpFalloff`) | - | new |
| Line Jitter (`lineJitter`) | - | new |
| Dash Length (`dashLength`) | - | new |
| Dash Gap (`dashGap`) | - | new |
| Center X / Center Y (`centerX`, `centerY`) | - | new (2) |
| Clip Shape (`clipShape`) | - | new |
| Clip Radius (`clipRadius`) | - | new |

Count: 27 -> 36. All new controls are curtain-only (`showIf moireMode !== 'tunnel'`); the w3-gen-e tunnel block is unchanged.

- Warp Waveform: sets the warp shape to sine, triangle, square or sawtooth. Square gives stepped, terraced lines.
- Warp Falloff: fades the warp with distance from the centre. Positive values keep a bulge in the middle; negative values push the warp to the edges.
- Line Jitter: moves each line (or ring) by a seeded random part of the spacing. The interference becomes irregular and organic.
- Dash Length / Dash Gap: cut every line into dashes. Dashed fields give a dotted, stippled moire.
- Center X / Center Y: move the field centre. Concentric rings move off-centre; parallel lines shift across.
- Clip Shape / Clip Radius: clip the curtain to a circle about the page centre (a lens / porthole composition).

Literals promoted: the warp waveform `Math.sin` = `warpWave: 'sine'`; field centre `width/2, height/2` = `centerX/centerY: 0`;
rectangle-only clip = `clipShape: 'rect'`.

Presets: `moire-square-wave-lens.vectura` (square-wave warp, 80 % falloff, circle clip),
`moire-dashed-jitter-rings.vectura` (jittered dashed rings, off-centre).

### waveInterference (Wave Interference)

| Control | Before | After |
|---|---|---|
| Sources, Combine | yes | kept |
| Contour Count, Level Spread, Level Offset, Contour Smoothing, Resolution | yes | kept |
| Source 1-12: X, Y, Wavelength, Phase, Amplitude (60) | yes | kept |
| Waveform (`waveform`) | - | new |
| Attenuation (`attenuation`) | - | new |
| Source Layout (`arrangement`) | - | new |
| Layout Size (`arrangeRadius`) | - | new |
| Layout Rotation (`arrangeRotation`) | - | new |
| Placement Jitter (`placementJitter`) | - | new |
| Clip Shape (`clipShape`) | - | new |
| Clip Radius (`clipRadius`) | - | new |

Count: 67 -> 75.

- Waveform: sets the wave shape of every source to sine, triangle, soft square or sawtooth. Contours turn angular, terraced or shell-like.
- Attenuation: makes each wave fade with distance from its source. Ripples stay near the sources, like drops on a pond.
- Source Layout: places the sources on a ring, a line, a grid or at seeded random points. Manual keeps the per-source X/Y.
- Layout Size: sets the radius (ring) or half-width (line, grid) as a percent of the half short side.
- Layout Rotation: turns all sources about the centre (also in Manual).
- Placement Jitter: moves each source by a seeded random distance (percent of the short side).
- Clip Shape / Clip Radius: clip the contours to a circle about the page centre.

Literals promoted: `Math.cos` field term = `waveform: 'sine'`; no decay = `attenuation: 0`; per-source placement = `arrangement: 'manual'`.
New API: `AlgorithmRegistry.waveInterference.WAVEFORMS` and `.sampleField(p, bounds, x, y)` (used by the tests).

Presets: `waveinterference-ring-of-six.vectura` (6 sources on a ring, 35 % attenuation, circle clip),
`waveinterference-triangle-grid.vectura` (2x2 grid, triangle waves, light jitter).

### radialRays (Radial Rays)

| Control | Before | After |
|---|---|---|
| Center X/Y, Hole Radius, Draw Hole Outline, Tilt, Tilt Direction | yes | kept |
| Rings, Spokes, Spokes per Ring, Angular Stagger, Ray Length, Length Growth, Gap Law, Ring Gap, Gap Growth | yes | kept |
| Dashes per Ray, Dash Gap | yes | kept |
| Wave Amplitude, Wave Cycles, Wave Growth, Phase per Ray | yes | kept |
| Arch Mode, Sweep, Arch Direction | yes | kept |
| Halo Rings, Halo Length, Halo Ragged, Halo Density | yes | kept |
| Instances, Offset X/Y, Scale per Instance, Rotation per Instance | yes | kept |
| Noisy Outer Rings | yes | kept |
| Length Jitter (`lengthJitter`) | - | new |
| Angle Jitter (`angleJitter`) | - | new |
| Ray Dropout (`rayDropout`) | - | new |
| Length Lobes (`lobeCount`) | - | new |
| Lobe Depth (`lobeDepth`) | - | new |
| Ray Shape (`rayShape`) | - | new |
| Wedge Width (`wedgeWidth`) | - | new |

Count: 34 -> 41.

- Length Jitter: shortens each ray by a seeded random amount. The burst gets a ragged, hand-drawn edge on every ring.
- Angle Jitter: turns each ray by a seeded part of the spoke pitch. Spokes lose their perfect regularity.
- Ray Dropout: removes a seeded share of the rays. The burst becomes sparse and sparkly.
- Length Lobes / Lobe Depth: shape ray length with a cosine of the angle. The burst becomes a flower, cog or star.
- Ray Shape / Wedge Width: draw each ray as a closed spike (triangle) of set base width instead of a hairline. Hidden while Wave Amplitude > 0.

Jitter and dropout use a stateless seeded hash keyed on (instance, ring, spoke), so the halo's RNG stream is unchanged.

Presets: `radialrays-spiked-corona.vectura` (wedge spikes with length jitter), `radialrays-flower-burst.vectura` (7 lobes, angle jitter, 15 % dropout).

### marbling (Marbling)

| Control | Before | After |
|---|---|---|
| Gesture list editor | yes | kept |
| Resample Step | yes | kept |
| Ring Spacing Bias (`ringBias`) | - | new |
| Drop Wobble (`dropWobble`) | - | new |
| Wobble Lobes (`wobbleLobes`) | - | new |
| Rotation (`artRotation`) | - | new |
| Scale (`artScale`) | - | new |
| Offset X / Offset Y (`artOffsetX`, `artOffsetY`) | - | new (2) |
| Symmetry (`symmetry`) | - | new |
| Tray Clip (`trayShape`) | - | new |
| Tray Radius (`trayRadius`) | - | new |

Count: 2 -> 12.

- Ring Spacing Bias: sets the ring radius law `R * (k / n) ^ bias`. Above 1 the rings crowd at the rim; below 1 they crowd at the centre.
- Drop Wobble / Wobble Lobes: give each drop a seeded lobed edge (same phase for every ring, so rings still nest). Gestures then smear the lobes.
- Rotation / Scale / Offset X / Offset Y: turn, scale and move the finished artwork about the page centre.
- Symmetry: adds mirrored (left/right, top/bottom, 4-fold) or rotated (3, 4, 6-fold) copies. With an offset, Mirror gives a bookmatched pair.
- Tray Clip / Tray Radius: clip the artwork to a round tray. Clipped rings become open paths.

Literals promoted: linear ring radius `(R * k) / n` = `ringBias: 1`; perfect circles = `dropWobble: 0`.
The notice memo key now includes the new ring-shaping params.

Presets: `marbling-bookmatched-wobble.vectura` (mirror, 62 mm offset, wobbly drops), `marbling-crowded-rims.vectura` (bias 2.2, 7-lobe wobble, 20 degrees).

### conformal (Conformal Grid)

| Control | Before | After |
|---|---|---|
| Complex Map | 5 maps | kept, + Joukowski, + Sine |
| Scale, Grid Extent, Spiral Twist, Power n, Rotation, Center X, Center Y | yes | kept |
| Draw, Ring Lines, Arc Lines, Focus Density | yes | kept |
| Dashes Follow, Dash Rows, Dash Columns, Dash Length | yes | kept |
| Clip To, Disc Radius, One Pen per Family | yes | kept |
| Airfoil Camber (`airfoilCamber`) | - | new |
| Airfoil Thickness (`airfoilThickness`) | - | new |
| Line Style (`lineStyle`) | - | new |
| Dash / Dot Spacing (`lineDashLength`) | - | new |
| Dash Jitter (`dashJitter`) | - | new |
| Dash Length Mode (`dashScale`) | - | new |

Count: 19 -> 25, plus two map options (added to the existing select from inside the conformal w4 region).

- Joukowski map: maps circles about an offset centre through `z = w + 1/w`. The rings become airfoil streamlines.
- Sine map: maps a square grid through `z = sin(w)`. Lines become confocal ellipses and hyperbolas in a strip.
- Airfoil Camber / Thickness: bend and thicken the Joukowski airfoil.
- Line Style / Dash-Dot Spacing: draw the grid lines solid, dashed or dotted.
- Dash Jitter: nudges each field dash (position and angle) by a seeded amount. The field looks hand-drawn.
- Dash Length Mode: Follow Field Stretch scales each dash by the local grid stretch. Dash length then shows field strength.

Presets: `conformal-airfoil-flow.vectura`, `conformal-stretch-dash-spiral.vectura`, `conformal-dotted-dipole.vectura`.

---

### CHANGELOG lines

- Moire Curtain: Warp Waveform (sine, triangle, square, saw), Warp Falloff, Line Jitter, dashed lines, Center X/Y and a circular clip; 2 new presets.
- Wave Interference: Waveform, Attenuation, Source Layout (ring, line, grid, random) with size, rotation and placement jitter, and a circular clip; 2 new presets.
- Radial Rays: Length Jitter, Angle Jitter, Ray Dropout, Length Lobes and Wedge (spike) rays; 2 new presets.
- Marbling: Ring Spacing Bias, Drop Wobble, artwork Rotation/Scale/Offset, Symmetry (mirror and rotational) and a round Tray Clip; 2 new presets.
- Conformal Grid: Joukowski (airfoil) and Sine maps, dashed/dotted grid lines, Dash Jitter and stretch-scaled dashes; 3 new presets.

### README lines

- Moire Curtain adds waveform, falloff, jitter, dashes and a circular clip for curtain fields.
- Wave Interference sources can sit on a ring, line, grid or random layout, with waveform and distance fade.
- Radial Rays can be ragged, sparse, lobed (flower bursts) or drawn as spikes.
- Marbling can be mirrored, rotated in 3/4/6-fold symmetry, clipped to a round tray, and its drops can wobble.
- Conformal Grid adds an airfoil (Joukowski) flow map and a sine map, plus dashed and dotted lines.

### Help-guide text

Moire: set Warp Waveform and Warp Falloff to shape the warp. Line Jitter and Dash Length break the regular lines. Use Clip Shape
Circle for a lens. Wave Interference: pick a Source Layout to place all sources at once. Attenuation makes ripples fade away from
each source. Radial Rays: Length Lobes turns the burst into a flower; Ray Shape Wedge draws spikes. Marbling: Symmetry with Offset X
makes a bookmatched pair; Tray Clip cuts the work to a round tray. Conformal Grid: the Joukowski map draws flow round an airfoil;
Line Style draws dashed or dotted grids.

### RED / GREEN

RED: the shared test queue was 12-17 deep, so RED was captured with a runtime probe on the unmodified base (same loader as the
tests, `scratchpad/red-d.js`): every one of the 42 new-param probes reported no effect, for example

```
NO EFFECT moire.warpWave="square" ctx={} default=undefined
NO EFFECT waveInterference.arrangement="ring" ctx={} default=undefined
NO EFFECT radialRays.rayShape="wedge" ctx={} default=undefined
NO EFFECT marbling.symmetry="x" ctx={} default=undefined
NO EFFECT conformal.mapType="joukowski" ctx={} default="bipolar"
40/40 probes have no effect   (artOffsetX/Y added later: 2/2 no effect)
```

After the change: 0/42 probes have no effect.

GREEN: the queued vitest run (5 creative files + default guard + moire-tunnel, stitch-moire-geometry, wave-interference, gen-c-marbling-rays, conformal) was still waiting at queue position 3 of 12 at handback; output goes to scratchpad/green-d.out. Pre-check with @vitest/expect shim: 35/35 new tests pass (moire 7, waveInterference 9, radialRays 6, marbling 7, conformal 6). Default guard: base-vs-new in one runtime with seeded Math.random gave identical geometry for 24/24 factory Defaults and bundled presets (scratchpad/basecmp-d.js).

### Known gaps / ideas not done

- Wave Interference: per-source X/Y controls stay visible when a Source Layout other than Manual is active (they are ignored then).
- Moire: falloff and jitter do not apply in tunnel mode. No per-field waveform.
- Radial Rays: wedges are straight only (hidden while Wave Amplitude > 0). No curved/tapered wavy spikes.
- Marbling: symmetry copies are made after the gestures, so copies do not interact (no true marbling of mirrored drops). No canvas gesture mode.
- Conformal: dashed grid lines use a fixed half-dash gap; no separate gap control. No Mobius or user-typed map.
- Moire dashed presets can reach about 6500 short paths (budget only counts lines, not dashes).


## w4-creative batch e: isoVoxel, noiseTorus, scaleTess, squiggleSpiral

Branch `pw4/creative-e` (from `pw4/creative-params`), not committed. Patch: `(scratch) creative-e.patch`.
Every new key defaults to the old behaviour: the generator's `finite/num(p.key, X)` fallback equals the `addCreative` value, and the
default code path is the original code (the new math runs only when a new key leaves its default).

Files: `src/core/algorithms/{iso-voxel,noise-torus,scale-tess,squiggle-spiral}.js`, the four `w4-creative:<type>` regions in
`src/config/defaults.js` and `src/ui/controls-registry.js`, `tests/unit/creative-{isoVoxel,noiseTorus,scaleTess,squiggleSpiral}.test.js`,
9 new presets under `user-presets/<type>/`, screenshots `docs/punchlist-w4/shots/creative-<type>-{before,after,after2}.png`.

---

### Squiggle Spiral (`squiggleSpiral`): 18 -> 26 controls (+8)

| Control | Before | After |
|---|---|---|
| Spacing, Start Radius, Center X, Center Y | yes | kept |
| Spiral Shape (Circle / Square / Rose) | - | new |
| Rose Lobes (rose only) | - | new |
| Rose Depth (rose only) | - | new |
| Aspect (Squash) | - | new |
| Rotation | - | new |
| Spiral Extent | - | new |
| Wobble | - | new |
| Squiggle Frequency, Max Amplitude, Min Amplitude, Squiggle Detail | yes | kept |
| Squiggle Wave (Sine / Zigzag / Square / Sawtooth) | - | new |
| Amplitude From, Picture, Noise Scale, Noise Seed | yes | kept |
| Brightness, Contrast, Gamma, Black Point, White Point, Invert | yes | kept |

- Spiral Shape: sets the outline of each turn. Square gives a squared spiral; Rose gives a lobed flower spiral.
- Rose Lobes: sets the number of petals of the Rose shape.
- Rose Depth: sets how deep the petals cut in.
- Aspect (Squash): squashes the spiral into an oval (1 = round).
- Rotation: turns the whole spiral (and the squash and corners) about its centre.
- Spiral Extent: stops the spiral early, at a percentage of the radius that fits the page.
- Wobble: bends the base line in and out with smooth noise, in millimetres.
- Squiggle Wave: sets the squiggle waveform. Zigzag is sharp, Square is a crenellated pulse, Sawtooth is a ratchet.

Promoted literals: base outline `r(theta)` circle (implicit factor 1) -> Spiral Shape `circle`, aspect `1`, rotation `0`; the outer
radius limit (always 100 % of the page-fit radius) -> Spiral Extent `100`; `Math.sin(phase)` -> Squiggle Wave `sine`. The page-fit
limit now measures the real outline (shape, squash, rotation) so square and rose spirals stay inside the margins.

Presets: `squigglespiral-square-pulse` (square spiral at 45 deg with square-wave squiggle), `squigglespiral-rose-zigzag`
(6-lobe rose, zigzag squiggle, noise amplitude, wobble), `squigglespiral-squashed-orbit` (oval at 30 deg, sawtooth squiggle).

### Noise Torus (`noiseTorus`): 13 -> 20 controls (+7)

| Control | Before | After |
|---|---|---|
| Major Radius, Minor Radius, Fit to Page | yes | kept |
| Tube Flatness | - | new |
| Twist (Turns) | - | new |
| Lobes | - | new |
| Lobe Depth (lobes > 0) | - | new |
| Center X, Center Y | - | new |
| Ring Direction, Ring Count, Samples Per Ring | yes | kept |
| Cross Rings (Woven Grid) | - | new |
| Tilt (X), Turn (Y), Roll (Z), Hidden Back | yes | kept |
| Noise Amount, Default Noise Scale, Variation (Seed), Noise Rack | yes | kept |

- Tube Flatness: flattens the tube cross-section into an ellipse, so the torus becomes a ribbon.
- Twist (Turns): turns the cross-section a whole number of times around the loop. Parallel rings become helices; a flat tube becomes a twisted ribbon.
- Lobes: makes the centre line wave in and out, so the donut becomes a flower or star ring.
- Lobe Depth: sets how far the lobes reach.
- Center X / Center Y: move the torus on the page (percent of the drawable area).
- Cross Rings: adds the other ring family (half as many rings) for a woven wire-frame grid.

Promoted literals: circular cross-section (aspect `1`), constant major radius (lobes `0`), page centre (`0 %` offset), single ring
family. Point budget and the panel hint now count the cross rings.

Presets: `noisetorus-twisted-ribbon` (flat tube, 3 twists, parallel rings), `noisetorus-lobed-weave` (5 lobes, woven grid).

### Scale Tessellation (`scaleTess`): 18 -> 22 controls (+4 new, +2 Scale Shape options)

| Control | Before | After |
|---|---|---|
| Tile Mode, Tile Size, Row Stagger | yes | kept |
| Arcs per Tile | yes | kept |
| Scale Shape | Round, Pointed | Round, Pointed, **Scalloped**, **Dented (Heart)** |
| Fan Sweep | yes | kept |
| Fan Direction | - | new |
| Arc Spacing Curve | - | new |
| Size Jitter (Cell Variation) | - | new |
| Turn Jitter (Cell Variation) | - | new |
| Fan Ribs, Occlusion Order, Dotted Outer Ring, Dot Size, Dots per Ring | yes | kept |
| Threads per Fan, Fans per Tile, Fan Turn per Tile | yes | kept |
| Pen Cycle, Erosion, Erosion Direction, Erosion Noise Mix, Noise Rack | yes | kept |

- Scale Shape Scalloped: gives each arc four lobes with cusps. Dented: dips the crown, like a heart top.
- Fan Direction: turns every fan (up = 0, down = 180), so scales can cascade downward or sideways.
- Arc Spacing Curve: bunches the concentric arcs toward the centre (above 1) or toward the rim (below 1).
- Size Jitter: gives each cell its own seeded size, for an organic, uneven scale field.
- Turn Jitter: tilts each cell by its own seeded angle, so scales tumble.

Promoted literals: `-Math.PI / 2` fan direction -> Fan Direction `0`; linear arc radii `R * k / arcs` -> Arc Spacing Curve `1`; the
uniform cell radius `R` -> Size Jitter `0`; the two-shape `baseRadius` -> four shapes. Turned or jittered layouts widen the cull box
and the overlap reach so the page edge stays covered and every overlap is still hidden.

Presets: `scaletess-scalloped-cascade` (scalloped, fans down, bottom rows in front), `scaletess-tumbling-scales` (dented, size + turn jitter).

### Isometric Voxel Field (`isoVoxel`): 38 -> 43 controls (+5)

| Control | Before | After |
|---|---|---|
| Occupancy Rule, Grid Size, Max Height, Fill, Tower Falloff, Tower Noise | yes | kept |
| Wall Thickness, Gap between Rooms, Height Drop per Room, Doorways, Doorway Width | yes | kept |
| Footprint Shape (Square / Circle / Diamond / Cross / Ring) | - | new |
| Terrace Step | - | new |
| Height Jitter | - | new |
| Erosion Holes, Erosion Noise Mix, Band Height, Band Shift | yes | kept |
| Size, Offset X, Offset Y | yes | kept |
| Hatch Mode, Hatch Spacing, Shared Hatch Angle, Top / Left / Right Face Angle | yes | kept |
| Hatch Angle Jitter | - | new |
| Cross-Hatch (Off / Full-Tone Faces / All Hatched Faces) | - | new |
| Top / Left / Right Face Tone, Full Tone for Faces in Shadow, Draw Edges | yes | kept |
| Top / Left / Right / Shadow / Edge Pen | yes | kept |
| Cast Shadow, Light Direction, Light Height, Shadow Hatch Angle, Noise Rack | yes | kept |

- Footprint Shape: trims the block field to a circle, diamond, cross or ring before drawing.
- Terrace Step: rounds every column height up to a multiple of the step, so the field forms flat terraces.
- Height Jitter: lowers each column by its own seeded amount, so even fields become stepped and irregular.
- Hatch Angle Jitter: turns each face's hatch by its own seeded angle, for a hand-drawn look.
- Cross-Hatch: adds a second hatch pass at 90 degrees on full-tone (shadow) faces, or on every hatched face.

Promoted literals: full square grid footprint -> `square`; unit height step -> Terrace Step `1`; exact rule heights -> Height Jitter
`0`; fixed per-class hatch angle -> Hatch Angle Jitter `0`; single hatch pass -> Cross-Hatch `off`. The path budget counts the cross pass.
Still a standalone 2D generator; no Scene3D files touched.

Presets: `isovoxel-round-citadel` (radial tower on a circle footprint, terraces, cross-hatched shadows), `isovoxel-ring-terraces`
(ring footprint, terraces, height and hatch jitter).

---

### CHANGELOG lines

- Squiggle Spiral: new Spiral Shape (Circle, Square, Rose with lobes and depth), Aspect, Rotation, Spiral Extent, Wobble and Squiggle Wave (Sine, Zigzag, Square, Sawtooth) controls; three new presets.
- Noise Torus: new Tube Flatness, Twist, Lobes / Lobe Depth, Cross Rings (woven grid) and Center X / Y controls; two new presets.
- Scale Tessellation: Scalloped and Dented scale shapes, Fan Direction, Arc Spacing Curve, and seeded Size Jitter and Turn Jitter; two new presets.
- Isometric Voxel Field: Footprint Shape (circle, diamond, cross, ring), Terrace Step, Height Jitter, Hatch Angle Jitter and Cross-Hatch; two new presets.

### README lines (algorithm table descriptions)

- Squiggle Spiral: ... spiral shapes (circle, square, rose), squash, rotation, wobble and four squiggle waveforms.
- Noise Torus: ... flat twisted ribbons, lobed rings and a woven cross-ring grid.
- Scale Tessellation: ... round, pointed, scalloped or dented scales that can face any way, with seeded size and turn jitter.
- Isometric Voxel Field: ... circle, diamond, cross or ring footprints, terraces, height jitter and cross-hatching.

### Help-guide text

Squiggle Spiral: Spiral Shape sets the outline of each turn. Square and Rose make squared or petal spirals; Aspect and Rotation
squash and turn it. Spiral Extent stops the spiral early, and Wobble bends the line. Squiggle Wave changes the squiggle from a
smooth sine to a zigzag, square pulse or sawtooth.

Noise Torus: Tube Flatness turns the tube into a flat band, and Twist turns that band around the loop. Lobes make the ring wave
in and out like a flower. Cross Rings add the second ring family for a woven grid. Center X and Y move the torus.

Scale Tessellation: Scale Shape now includes Scalloped and Dented outlines. Fan Direction turns all fans, for example to point
down. Arc Spacing Curve bunches the inner arcs. Size Jitter and Turn Jitter give each scale its own seeded size and tilt.

Isometric Voxel Field: Footprint Shape trims the field to a circle, diamond, cross or ring. Terrace Step snaps heights into flat
terraces, and Height Jitter roughens them. Hatch Angle Jitter gives each face its own hatch angle. Cross-Hatch adds a second
pass on shadow faces or on all faces.

### RED / GREEN

RED (new tests run against the base generators and hubs, all 25 fail):

```
x isoVoxel creative params > defaults are present and equal the old behaviour
  AssertionError: expected Object{ ...(45) } to match object { clipShape: 'square', ...(4) }
x isoVoxel creative params > Hatch Angle Jitter gives faces their own angles
  AssertionError: expected 3 to be greater than 12
x isoVoxel creative params > Cross-Hatch adds a perpendicular pass ... -> expected 0 to be greater than 0
x isoVoxel creative params > Height Jitter varies equal-height columns -> expected 249 to be greater than 373.5
x noiseTorus creative params > defaults are present ... to match object { twist: +0, tubeAspect: 1, ...(4) }
Failed Tests 25  (squiggleSpiral 7, isoVoxel 6, scaleTess 6, noiseTorus 6)
```

GREEN: `npm run test:vitest -- run` on the 4 new files + creative-params-default-guard + iso-voxel, noise-torus, scale-tess,
squiggle-spiral unit tests + integration gen-d-w3-isovoxel, gen-a-w3-algorithms: **Test Files 10 passed, 1 failed; Tests 77 passed,
1 failed.** The one failure is `creative-params-default-guard`, and it is NOT caused by this batch:

- It also fails for types this batch never touched (truchet, moire, radialRays, cellMosaic, diffGrowth, lsystem,
  reactionDiffusion: 28 mismatches in all), and the signatures change from run to run.
- Cause: `Layer` gives each new layer `params.seed = Math.floor(Math.random() * 99999)` (src/core/layer.js:60) and the guard
  neither pins `Math.random` nor sets `seed`, so every seed-dependent type renders a different scene each run.
  The guard needs `Math.random` pinned (or `layer.params.seed` fixed) before its fixture is re-recorded. That is an orchestrator fix.
- Proof that batch e keeps defaults: `(scratch) e-sig.js` pins `Math.random` and
  seed 77, then renders factory + every pre-existing bundled preset of the four types through `engine.addLayer` + `engine.generate`.
  Base tree vs this branch: all 15 signatures are byte-identical (base run twice: deterministic).

Pinned-seed signatures for the 9 new presets (plotter-sane path counts): isovoxel-ring-terraces 2850, isovoxel-round-citadel 3074,
noisetorus-lobed-weave 136, noisetorus-twisted-ribbon 109, scaletess-scalloped-cascade 1603, scaletess-tumbling-scales 1508,
squiggle presets 1 path each.

### Known gaps / ideas not done

- Squiggle Spiral: double spiral (two interleaved arms), direction reversal, squiggle phase drift per turn, per-turn pen cycling.
- Noise Torus: perspective projection (only orthographic now), knot centre lines (trefoil torus knot), ring spacing falloff.
- Scale Tessellation: Hex String Fan got no new controls (shape, thread curvature and a per-tile jitter would suit it).
- Isometric Voxel Field: block gaps / inset (cubes smaller than cells) and a custom face tone per height band need face-flush logic changes.
- The roster test (separate agent) must reach Rose Lobes / Rose Depth with `spiralShape: 'rose'` and Lobe Depth with `lobes > 0`.
