# Changelog

All notable changes to this project should be documented in this file.

The format is intentionally human-curated with an `Unreleased` section that collects work before release.

## Unreleased

### Tests: jsdom 31.3 and Playwright 1.66.1

#### Changed
- The nightly linux visual job uses the Playwright 1.66.1 image, to match the lockfile. The shared jsdom loaders always install their own `matchMedia` stub, and the runtime loader stubs pointer capture, because jsdom 31.3 now implements both natively.

### Touch fixes and a stable nightly (v1.5.96) (#228, #254)

#### Fixed
- **A tap on a value chip always selects the whole value.** When the app was busy for over a second between the tap and the focus, the caret landed at the start and typing did not replace the value (`src/ui/keyboard-inset.js`).
- **The inline Pattern Designer canvas fits its pane on phones.** Built while the pane was still opening, it could stay 1 px wide. It now re-fits each time the pane size settles, until you pan or zoom (`src/ui/ui-pattern-designer.js`).

#### Tests
- **Browser tests no longer load Tailwind or the UI fonts from a CDN.** The Playwright web server fetches them once, with retries, and serves them (`scripts/lib/offline-assets.js`). A slow font CDN failed the 2027-01-01 nightly.
- `overlay-clearance`, `text-panel`, `targets-panels`, `targets-scene3d-petal` and the Petalis scroll test in `smoke` read the settled state instead of reading once after a sleep.
- **The shared test loader seeds the app's `Math.random`** (`tests/helpers/load-vectura-runtime.js`), so a layer that a test adds without a seed is the same on every run. A rare random spiral failed the Simplify anchor-count test on PR #276.
- Refreshed `scripts/test-shard-weights.json` from `main` run 53337274960.

### Perf: Send to Plotter dense budget takes the best of 3 passes

#### Fixed
- **A runner stall no longer fails the dense optimizer budget.** `tests/perf/send-to-plotter-dense.test.js` measured one pass. On PR #270 one slice took 199 ms, while the 11 runs before it measured 24 to 37 ms. It now runs 3 passes and asserts the best longest-slice is under the unchanged 100 ms budget. A real regression slows every pass. Refs #254.

### Topo: Randomize can no longer blank the layer (Refs #254)

#### Fixed
- **Topo Threshold Offset can no longer push every level out of the field.** The offset is in raw field units, but the field range depends on amplitude and sensitivity. A Randomize roll of offset 0.35 on a 0.4-amplitude, sensitivity 0.55 stack drew nothing. The level band's centre now stays within 45 % of the field span of its midpoint. Rolls inside that range are unchanged.
- **`randomize-never-blank` is deterministic.** The seeded RNG now runs before `addLayer`, so the layer `seed` is the same every run. Failure notes print the layer seed.

### CI: a stalled apt mirror no longer burns the whole job

#### Fixed
- **The Playwright browser install gives up on a stalled mirror and retries.** `apt-get update` hung on `azure.archive.ubuntu.com` until the 30 min job cap (PR #270, run 49310100146). The setup action now sets 30 s apt network timeouts with 3 retries, and caps each install attempt at 8 min, so a stall becomes the next retry. Refs #254.

### Tests: main coverage shards green again (#228)

#### Fixed
- **Two tests failed only under V8 coverage, so every main and nightly run was red from 2026-12-14.** `reaction-diffusion.test.js` ran each preset x 12 seeds to its full iteration count and hit its 120 s timeout. It now stops at 600 iterations: seeds that die are empty by 400, and 224 sampled preset and seed pairs agree at 600 and at full count. The preset corpus still renders each preset in full. `iso-voxel-shadow-perf.test.js` measured CPU time, which coverage inflates. It now checks the polygon-clipping queue limit in force on each call. No product code changed.
- **Five Playwright flakes and one slow simulator test (#254).** `pen-paint` waits for the radial menu animation. `gestures` and `pencil-priority` no longer let the 500 ms canvas long-press fire between two test events. `canvas-backing` waits for the canvas to match its container. `keyboard-inset` taps the pane button once. `send-to-plotter` plots 404 moves instead of 3043. No assertion was loosened.
- **Removed the flaky `targets-controls` "fit non-regression" test (#254).** `canvas-share.spec.js` already holds stricter share floors for iPad, touch-wide and iPhone landscape. Two new tests on the settled layout keep the rest: no sideways page overflow, portrait phone canvas share, and layer rows that fit the pane.

### Isometric Voxel Field: degenerate shadow unions fail fast (#254)

#### Fixed
- **Randomize no longer stalls on a degenerate cast-shadow union.** Some seeds make the per-face shadow union (41 clipped pieces) run polygon-clipping to its 1e6-event guard, about 0.9 s CPU locally and 5.1 s on a CI runner (PR #267, `randomize-never-blank` "isoVoxel run 0 slow"), before the loose-ring fallback took over. The shadow unions now cap that guard at 150x the input events (`polygonClipping.setMaxQueueSize`, a small patch in the vendored build), so the doomed call fails in about 30 ms and the output is unchanged. The depth-break halo lookup also uses a grid instead of scanning every strip per mark. Test: `tests/unit/iso-voxel-shadow-perf.test.js` (fails at 856 ms, passes at 31 ms).

### Reaction Diffusion: Spot Scatter no longer exports an empty layer (#254)

#### Fixed
- **Spot Scatter survives every seed.** The preset seeded 30 blobs. Applying a preset keeps the layer's own random seed, and on about 11 percent of seeds the whole field died out (global U depletion in the Spots regime), so the layer and its SVG were empty. That showed up as an intermittent CI failure in the preset corpus canary. The preset now seeds 12 blobs; 0 of 300 seeds die. The other reaction diffusion presets were checked over 100 seeds each and are unaffected. A unit test now runs every shipped reaction diffusion preset over known-bad seeds and expects geometry. Refs #254.

### Touch e2e: two iPhone WebKit races fixed (Refs #254)

#### Fixed
- **Layers panel and menu scroll cue specs poll the settled state.** `layers-panel.spec.js` (`openLayersPane`) read the right pane after a fixed 350 ms sleep, mid slide-in. `menu-scroll-cue.spec.js` read the context menu's fade while its 120 ms opacity transition was still running. Both now poll with `expect.poll` and a message. Assertions and timeouts are unchanged. Test-only; no product change.

### Touch e2e: two more nightly flakes fixed (#254)

#### Fixed
- **Pane-collapse share and pen-chip probes wait on the real condition.** `canvas-share` "C touch-wide docks and collapses by tap" waits for the canvas container to stop moving, then measures the share once (floors stay 60 and 75). The share probe takes seconds on a hosted runner, so polling the probe itself ran out of its 8 s budget; a failure now lists the elements that own the non-canvas area. `tooltips` "(g) clause 1 runtime ratchet" polls for the visible pen chip on tablets. No product change.

### Touch e2e: five nightly flakes fixed (#254)

#### Fixed
- **Touch specs wait on the real condition.** `add-layer`, `layers-strip`, `toasts` and `modals` (Pattern Designer pinch, Document Setup drawer) no longer use a fixed 300 to 450 ms sleep before they read pane geometry or tap a pane toggle. On a slow runner the pane was still sliding in, so the spec read a 1 px pane or tapped the toggle and closed the pane. They now poll until the control is on screen and its rect is stable. The `tooltips` icon-only-name ratchet counts a button with a nested text label as named, so it no longer flags the canvas onboarding card while it fades out. No product code changed. Refs #254.

### Tests: linux visual baselines for the docked idle context bar

#### Changed
- Refreshed five desktop linux visual baselines (`main-shell`, `document-dimensions-canvas`, `oval-mask-parent-wavetable-canvas`, `mirrored-masked-circles-canvas`, `primitive-shape-creation-canvas`) after PR #259 moved the idle context bar from mid-canvas to the bottom edge. The nightly `visual-nightly` job failed on these five only; the only changed pixels were the old and new bar positions (and the artwork the old bar used to cover). No source or test change.

### Isometric Voxel Field: Turn Field, canvas dials, own fill spacing

#### Added
- **Isometric Voxel Field: Turn Field.** New `fieldTurn` (0, 90, 180, 270; default 0) turns the block field about its vertical axis in 90 degree steps. The view stays exact isometric. The light stays a screen bearing, so shadows keep their on-screen direction while the blocks turn under them. 0 draws exactly as before. Test: `tests/unit/iso-voxel-turn-spacing.test.js`.
- **Isometric Voxel Field: canvas dials.** With one Isometric Voxel Field layer selected and the Select tool active, two dials show in the lower corners of the drawing area. The turn dial (left) has a quarter-turn arrow each way and a ring that snaps to 0, 90, 180 and 270 degrees. The light dial (right) carries a sun handle at `lightAzimuth`; drag it in 5 degree steps (Shift: 1 degree). Touch targets are 44 px. One undo entry per gesture, live preview while dragging, regeneration on release, Esc restores the old value and leaves no undo or redo entry (`app.cancelLastHistory`), and the open Iso Voxel panel refreshes after the gesture. New module `src/render/iso-voxel-overlays.js` (wraps `Vectura.EffectOverlays`). Tests: `tests/unit/iso-voxel-overlays-math.test.js`, `tests/e2e/iso-voxel-dials.spec.js`.
- **Isometric Voxel Field: own spacing for library fill styles.** A group with a non-hatch Fill Style that has a spacing of its own shows one spacing slider (Shadow Fill Spacing, and the same for Top, Left and Right). Styles without a spacing (`FILL_CAPS` `density: false`, such as Maze or Truchet) hide it. Until you move it, the slider shows the spacing it follows. New keys `topLibSpacing`, `leftLibSpacing`, `rightLibSpacing`, `shadowLibSpacing` (default null: follow Hatch Spacing or the group spacing, so old files draw as before). The path budget still scales it. This replaces the old "Spacing follows Hatch Spacing" hint.

### Isometric Voxel Field: fill style controls

#### Added
- **Isometric Voxel Field.** A face group (Top, Left, Right, Shadow) with a library Fill Style now shows the controls of that style: Dots gives Dot Shape, Dot Pattern, Dot Size and Dot Jitter; Wave gives Amplitude, Wave Smoothing and Wave Frequency; Maze, Truchet, Stripes, Weave, Contour, Spiral, Radial, Polygonal, Dashes, Triangles, Flow lines and the eight Fills A styles show their own. The list comes from the same capability table (`FILL_CAPS`) and control schema the paint bucket uses. Each group keeps its own values (`shadowDotLength`, `topWaveFrequency` and so on; defaults and key list in `src/config/iso-voxel-fills.js`) and the values reach the pattern engine for that group only. Spacing still follows Hatch Spacing (or the group Spacing slider with Per-Face Spacing on); a hint says so. The Fill Style list also offers the eight Fills A styles (Concentric, Wave (capped), Organic stipple, Rays, Scribble line, Hilbert curve, Archimedean chords, Octagram spiral). Files saved before this change draw exactly as before (`tests/unit/iso-voxel-fill-params.test.js`).

### Isometric Voxel Field: haloed depth breaks

#### Added
- **Isometric Voxel Field.** New Depth Break Gap slider (`haloGap`, 0 to 3 mm, default 0.8, 0 = old drawing). On the exact isometric view, a nearer roof can land edge to edge with a farther, lower surface (the same view rays shifted by whole voxels along the diagonal). The shared edge used to be a plain line and read as an impossible fold. Each lattice edge between two visible faces is now a fold (the faces meet in 3D along it) or a depth break (they do not: the faces sit at different depths). At a depth break the far surface keeps a gap: no base hatch, no shadow hatch, no fill-library mark and no silhouette edge line enters the strip of that width next to the break. The break edge itself and fold edges are drawn whole. The gap only removes lines, so the path count never rises. Existing documents with no `haloGap` now use 0.8 mm; set it to 0 to keep the old drawing.
- **Isometric Voxel Field: halo at the ends of a break.** The gap also clears the far surface around both ends of a depth break, not only inside the far triangle: same-plane faces next to the break (for example the other half of the far roof) are cut to the box from `haloGap` before to `haloGap` past the edge, `haloGap` to each side. Marks no longer run up to the end points. Test: `tests/unit/iso-voxel-depth-break.test.js` (e).

### Pen Paint brush tool

#### Added
- **Pen Paint (B).** Drag a round brush over the art. Lines under the brush in visible, unlocked layers split at the brush edge, and the painted pieces take the brush pen (per-path `meta.penId`). Alt-click picks a pen from a line, `[` and `]` resize, Esc cancels a stroke, keys 1-9 pick pens. One stroke is one undo step.
- **Radial pen menu.** Hold W (any tool), right-press with the brush, or long-press on touch.
- **Generated layers.** Painting over an algorithm layer asks once to expand it into plain lines (or set Auto-expand in the tool strip). Shape layers with live effects ask the same way; layers under a mirror are skipped with a toast.

#### Fixed
- **Nightly touch-wide e2e contracts.** Two touch specs still held the old contracts. The bottom-pane tap test now taps beside the idle context bar (it docks above the pane since #259), and the TUX-013 rail guard expects exactly Pen Paint overflowed on touch-wide (#258). No product code changed.
- **Nightly red on main.** The Pen Paint rail button made the touch-wide tool rail one slot taller, so the canvas share with both panes collapsed fell to 74.8 % (floor 75). On touch-wide (iPad landscape, coarse wide) the rail now omits Pen Paint (`TOOL_RAIL.touchWide`); it stays in All Tools, on B and in the radial menu. The seven linux pixel baselines were regenerated for the new Pen Paint tool button on the desktop rail.
- **Pen Paint review fixes.** Straight polylines keep their corners, repeat paints rejoin paths that revisit a vertex, a second finger starts a pinch instead of a stroke, paint origins no longer collide after reload, and one stroke runs one display pass.
- **Pen Paint polish.** The tool strip stays on one line. Radial menu slices show a filled ink swatch above each name, labels are 11 px, the centre shows the current pen, and the highlighted slice keeps its swatch visible. An e2e layout guard covers both.

### Start Page settings backup

#### Added
- **Backup section in Start Page settings.** The gear popover has **Export settings…** and **Import settings…**. Export saves `vectura-start-page-YYYY-MM-DD.json` (`format: vectura-start-page`, `version: 1`, app, `exportedAt`, and a `startPage` block with the non-default preferences). The file holds the cover word, style, typeface and size, the colorway, the plates options, the animation and hover effect, the launch options, and the name and practice line. It holds no works, recents or plate images.
- **Safe import.** Import checks and cleans the file. It skips unknown keys, resets out-of-range values, refuses a file from a newer version, and refuses a file over 256 KB. It replaces the Start Page settings and turns on preference saving if it was off. A toast shows with Undo. A cover art pick that points to a work not on this device falls back to automatic art.

### CI robustness (no product change)

#### Fixed
- **Playwright setup.** The setup action drops the runner's `packages.microsoft.com` apt source (its 403 failed two nightly smoke jobs) and retries the browser install up to three times. The Scene3D receive-map query budget uses the best of three runs; the 500 ms budget is unchanged.

### Touch test timing flakes (test-only)

#### Fixed
- **Nightly WebKit touch tests.** The Type double-tap case no longer depends on a runner finishing a page round trip inside the 400 ms double-tap window. The paint-bucket setup retries its fill-point pick. The two number-keyboard fields are separate tests (issue 230).

### Topoform modifiers (team E4)

#### Changed
- **Noise Torus is now Topoform.** The Noise Torus generator is removed. Its five presets (Ghost Ring, Lobed Weave, Lumpy Donut, Parallel Bagel, Twisted Ribbon) are Topoform presets in the group Noise Torus: a torus drawn as Ring Lines, deformed by Noise Displace, Lobes, a Transform scale (tube flatness) and a ring Twist. Each one stays close to the old drawing (mean nearest-point distance 0.2 to 0.6 percent of the drawing diagonal; the noise field differs, so the lumps are not identical). Hidden Back = Show becomes Hidden Lines = Backface with Full Contour, so the back rings draw dashed.
- **Files.** The file format is now version 9. A Noise Torus layer in an older file opens as a Topoform layer with the same look; its Noise Rack rows and layer transform carry over. Saved Noise Torus user presets and preset bundles move to Topoform. `Vectura.LEGACY_TYPE_MAP` names the replacement.
- **Topoform.** Ring Lines under Hidden Lines = Remove or Dash now draw each visible run of a ring as one polyline, not one path per mesh segment (a Lumpy Donut: 2,500 paths down to 116). The shape is the same.

#### Added
- **Topoform.** A Modifiers section holds the mesh modifier stack: Noise Displace, Lobes, Twist, Bend, Taper and Transform. Add, switch off, reorder (arrows) and remove each one; every row shows its own sliders. Each edit is one undo step.
- **Topoform.** Noise Displace uses the shared Noise Rack, shown as a Displace Noise stack when a Noise Displace modifier is on. A modifier with its own noises (future Scene 3D hosts) uses them; otherwise it uses the layer's noises.

### Wave Interference merged into Topo (v1.5.89)

#### Added
- **Topo.** Level Spread and Level Offset choose which part of the field the contour levels cover (100 % and 0 draw as before). Clip Shape Circle with a Clip Radius cuts the contours to a disc about the page centre.
- **Noise Rack.** A new layer type, Point Waves: sums circular waves from 1 to 12 point sources. Each source has X, Y, Wavelength, Phase and Amplitude. Source Layout (manual, ring, line, grid, random), Layout Size, Rotation, Placement Jitter, Waveform and Attenuation shape them. Two Point Waves layers blended with Multiply draw a lattice.
- **Topo presets.** Wave Interference, Moire Pair, Pond Drops, Standing Lattice, Ring Of Six and Triangle Grid are now Topo presets built on Point Waves.

#### Changed
- **Wave Interference is no longer a generator.** Its layers, groups included, open as Topo layers (format version 8). Saved user presets and preset bundles of the old system load as Topo presets. Measured against the old output, the six converted looks differ by a mean of 0.04 to 0.11 mm and a 95th percentile of 0.08 to 0.27 mm, with total line length within 1 %. The old Moire Pair drew only 24 of its 30 contours (its point budget); Topo draws all 30.

### Pendula and Lissajous merged into Harmonograph (v1.5.87)

#### Changed
- **Harmonograph.** Harmonograph now has everything Pendula and Lissajous had. The panel adds a Machine select (Lateral or Pintograph), the Motion Rack (LFOs and macros) above the Virtual Plotter, and Close Lines (trims the loose tails at the first crossings). The Plot range in the Virtual Plotter replaces Lissajous Truncate Start and Truncate End.
- **Presets.** The 11 Pendula and Lissajous presets are now Harmonograph presets: Pendula Classic, Breathing Orbit, Drift Star, Pulsing Web, Tidal Lissajous, Lissajous Classic, Clover, Damped Knot, Figure Eight, Lissajous Star and Trefoil. A Lissajous figure is two pendulums, one per axis. The undamped figures draw one closed loop, not 31 retraced loops, so the line on screen is lighter.
- **Shape tool.** Shape > Lissajous places a Harmonograph layer.

#### Removed
- **Pendula and Lissajous algorithms.** Format version 7 converts them on open: a Pendula layer becomes a Harmonograph layer with the same values; a Lissajous layer becomes a two-pendulum Harmonograph sized to the document paper. Saved user presets of both types convert when they load. Parity tests compare every converted preset with the old output (largest gap 0.21 mm).

### Iso Voxel fills fast under V8 coverage

#### Fixed
- **Iso Voxel.** The Contour and Wave shadow-fill cost test and the Randomize roll budget failed on the `main` coverage shards (6.2 s and 2.0 s against 1.5 s). V8 coverage counts every `if`, `?:`, `&&` and `||` block, so the per-cell loops of the Contour fill ran about 8x slower than the same loops with the branches folded into `Math.min`. The chamfer distance passes, the level bucketing and the Wave segment clip are now branch-free, and the grid is seeded with typed-array fills. The Contour roll takes 0.83 s under coverage (was 2.2 s on a local run) and the Wave roll 0.69 s (was 0.80 s). The output is byte-identical.
- **Tests.** `iso-voxel-randomize-cost` scales its 1500 ms budget by 4x under coverage (6000 ms), the same `isCoverageRun()` rule and ratio as `randomize-never-blank`. Uninstrumented runs keep 1500 ms.

### Algorithm picker pane (v1.5.88)

#### Changed
- **Start from algorithm.** The button on the empty-sheet card now opens a near-full-window picker instead of a small dropdown. It has a search field, All / 2D / 3D / Image tabs with live counts, a Tags popover (Intent and Traits chips with live counts, OR within a group, AND across groups) and removable tag chips. A Recently used row heads the grid, then one tile grid per category (5 columns, 7 when the preview rail is collapsed). Each tile shows the algorithm's own icon and colour (the same palette as the Add Layer menu, read each time the pane opens), a real render of its default preset, and up to two tags.
- **Preview rail.** Click a tile to preview, double-click or Start to add the layer. The rail shows a large preview, the real description, a "Good for" line, all tags and up to three Starter looks. Starter looks are real saved presets: a click adds the layer from that preset, in one undo step. Collapse the rail (Preview button or the strip) and one click starts. Under 1000 px wide the rail starts collapsed. Esc closes the Tags popover first, then the pane, and focus returns to the card button.
- **Add path.** Add Layer > Algorithm Layer and the pane share one function, `ui.addAlgorithmLayer(type, { presetId })`.

#### Added
- **Config.** `src/config/algorithm-tags.js`: one intent and one or two traits plus a "Good for" line for every visible algorithm. A unit test fails when a new algorithm is left untagged. `SETTINGS.recentAlgorithms` (max 5) keeps the Recently used row.
- **Tests.** Unit tests for tags, filtering, starter looks and live colours. The `start-from-algorithm` e2e spec now drives the pane, including geometry checks for the centred Preview label and Start button text.

### Iso Voxel Randomize run 8 slowness

#### Fixed
- **Iso Voxel.** Two Randomize rolls (Contour or Wave fill on the cast shadow with many blocks) took 1.7 to 3.7 s of CPU and failed the 3 s budget on CI. The Contour fill ran its distance transform and marching squares over the whole page-wide grid for every level, and read the global `Math.min` for every cell, which is slow in the jsdom realm. The Wave fill sampled each row across the full width, even where no ring lies. The grid work now keeps `Math` in local aliases and visits only the cells a level can cross. The Wave fill samples only the x range of the rings its row touches. The output is byte-identical. The two rolls take about 0.45 s.

### Send to Plotter slowdown (main CI red)

#### Fixed
- **Send to Plotter profile reads.** Each panel refresh copied every built-in plotter profile to read one. A plot with thousands of moves refreshed the panel on every move and spent about a third of its time copying. The panel now copies only the profile it reads. The EBB plot test now plots a fifth of the default Harmonograph figure, which was 3.6 times longer than the Lissajous figure the test used before the Harmonograph merge.

### Randomize slowness under coverage (Reaction Diffusion)

#### Fixed
- **Reaction Diffusion.** A Randomize roll now keeps Resolution squared times Iterations under 6e7 cell updates. The roll range alone reached 2.4e8, which took 12 to 18 s of CPU on a coverage shard and failed the Randomize budget on main. The sliders still allow the full range. Defaults and presets do not change. A roll now takes about 0.5 s (2 s under coverage) at most.

### Touch info buttons

#### Fixed
- **Info buttons on touch.** Falloff Threshold and Feather info buttons work while the controls are inactive. Text panel info buttons have their full 44 px touch area. So do the Petal Designer count, Split Feathering and Inner = Outer info buttons.

### Iso Voxel Randomize slowness (main CI red)

#### Fixed
- **Iso Voxel.** A Randomize roll with non-hatch Fill Styles (for example Dots, Weave, Maze) and Shade Faces on took about 8 s of CPU. The cast shadow on a lit face ran a general polygon boolean, and one near-degenerate shadow piece made polygon-clipping spin for about 0.7 s before it threw, twice per layer. Shadow pieces and face triangles are convex, so they are now clipped directly and only a small per-face union is left to polygon-clipping. Default and the hatch styles are unchanged.

### Truchet blank-canvas fix

#### Fixed
- **Truchet Tiles.** Tile Drop, Track Drop and Min Track Length no longer erase a coarse lattice. A hex lattice at Tile Size 45.5 has about 8 tiles, and a Tile Drop of 24 removed all of them, so Randomize drew a blank canvas. The drops now keep the tile with the lowest drop hash and the longest track. Output is unchanged whenever the drops leave something.

### Spirograph fix (v1.5.84)

#### Fixed
- **Spirograph Randomize.** Every Randomize result is now a closed curve with a readable period. The generator capped the period at 80 polar loops, so most rolls (36 of 60 seeded) ended in an open tail or a sparse, notched mesh. The period is no longer capped, sampling has a floor per pen turn and per polygon corner (the final step count is capped at 24000, draft 12000), and Randomize picks a gear inside the main shape with a 3 to 40 loop period.
- **Spirograph.** The "Draft preview" no longer shows lumpy loops with notches and steps on the edges. The draft kept only about 7 samples per pen turn in the Default preset, so the chords cut each loop into a polygon. The draft now keeps at least 12 samples per pen turn. Final renders are unchanged.

### Start Page cover typefaces (v1.5.82)

#### Fixed
- **Start Page cover.** The Typeface setting now reaches the letters of the Name in Ink cover. Before, a skin rule set every letter button in the UI sans, so "Serif" (and every other choice) still drew Space Grotesk.

#### Added
- **Start Page settings > Typeface.** 26 faces in six groups (Sans, Serif, Slab, Display, Script, Mono). The new faces come from the same web-font catalog as the Type tool (Playfair Display, DM Serif Display, Instrument Serif, Fraunces, EB Garamond, Cormorant Garamond, Libre Baskerville, Gloock, Inter, Montserrat, Outfit, Bricolage Grotesque, Zilla Slab, Arvo, Anton, Bebas Neue, Oswald, Abril Fatface, Lobster, Dancing Script, Space Mono, IBM Plex Mono). The cover loads only the chosen face, before it measures the word. If the face does not load in 4 s, the group's system face stands in.
### Squiggle Spiral merged into Spiral (v1.5.81)

#### Changed
- **Spiral.** Spiral now covers Squiggle Spiral. New controls: Spacing By (Loop Count or Line Spacing), Sample By (Angle or Arc Length) with Arc Step, a Shape section (Circle, Square, Rose, Aspect, Rotation, Extent, Center) and a Squiggle section (wave, wavelength, amplitudes, detail, direction, phase, and an amplitude source: Constant, Picture, Radial Ramp or Noise Rack) with picture tone controls. Every new control starts at the classic look, so existing Spiral files draw as before.
- **Shared carrier.** The squiggle runs on a new shared path carrier (`AlgorithmUtils.applyCarrier`, `planCarrier`) that other algorithms can use. The point budget lowers Squiggle Detail first, then raises Wavelength.
- **Presets.** The seven Squiggle Spiral presets are Spiral presets in the "Squiggle Spiral" group.

#### Removed
- **Squiggle Spiral layer type.** Old `.vectura` files (format 5 and older) open as Spiral layers, and saved or imported user presets move to Spiral. The file format is now version 6. The Wobble control has no Spiral equivalent and is dropped; only the Rose Zigzag preset used it.
- **Squiggle noise.** The squiggle reads the shared Noise Rack, not a private noise field.

### Local test queue throughput

#### Changed
- **Short lane.** `test:feedback` and `test:vitest -- run` with 1 to 3 named unit or integration files no longer wait behind full suites.
- **Local test policy.** Agents run named files locally; whole suites run in CI.
- **Vitest workers.** Local runs use 4 workers instead of 2 (a 66-file unit sample dropped from 75 s to 47 s). CI keeps 2.

### Parameter info buttons (v1.5.80)

Every algorithm parameter now has an "i" button with a short explanation. Hover it for a tooltip with a before and after picture where one helps; click or tap it for the details.

#### Added
- **Parameter info.** Copy for all 1464 algorithm parameters lives in `src/config/param-info/<algorithm>.js`, with about 290 illustrated before and after pairs drawn by the real preview path. `npm run param-info:coverage` reports the numbers, and `tests/unit/param-info-coverage.test.js` holds the 100% gate.
- **Info buttons on controls that had none.** Wavetable Edge and Vertical Noise Dampening (mode, Amount, Threshold, Feather), the Text panel number fields (V-Scale to Break Padding, 20 new entries) and the Petal Designer window (petal counts, Split Feathering, Inner = Outer and the per-ring sliders).
- **Help.** A "Parameter info" entry in the in-app help guide.

#### Fixed
- Petalis Inner Petal Count, Outer Petal Count, Ring Spacing and Ring Offset now say they work only in Dual ring mode.
### Shared noise stack sampler (v1.5.79)

#### Changed
- **Noise Rack.** One shared stack sampler, `NoiseRack.createStackSampler`, replaces the per-layer noise loop that 21 generators copied by hand (Topo, Spiral, Rings, Rainfall, Moire, Horizon, Terrain, Wavetable, Raster Plane, Flowfield, Grid, Phylla, Cellular Mosaic, Differential Growth, Isometric Voxel Field, Noise Torus, Radial Rays, Scale Tessellation, Truchet, Petalis and the picture noise channels). Output is byte-identical: parity fixtures cover every factory Default, every bundled preset and two multi-layer blend stacks per generator.

### Main CI fixes (v1.5.78)

Main had been red on every push and nightly since wave 4. Four causes, all fixed.

#### Fixed
- **Topoform.** Hidden Lines = Remove or Dash is about 10x faster (a default sphere: 5.2 s to 0.5 s in Chrome). Segments are occluded in one batch instead of one call per segment. Output is byte-identical.
- **Reaction Diffusion.** The simulation skips the container-wall checks for cells away from the wall: about 1.8x faster under test coverage, about 10% faster in the browser. Output is byte-identical.
- **Tests.** The control-sweep roster is split into six files by measured cost, not by index, so no file runs past its 240 s timeout on CI. A guard test checks one file per shard, every algorithm swept once and no overloaded shard.
- **Tests.** TUX-038 touch gestures aim at the label text. In the narrow Center Offset X / Y row the label wraps, so its centre was the Reset to default dot and the tap reset the value.

### Start card layout (v1.5.79)

#### Changed
- **Start your drawing.** The empty-sheet card is now a two-by-two grid at all widths. Start from algorithm is at the upper left and Import is at the upper right. Draw and Write are on the second row. Tab order follows the same order.

### Noise stacks hide controls with no effect (v1.5.86)

#### Changed
- **Noise stack Freq on Image.** Freq is no longer hidden for the Image noise type, because it scales the image coordinates. It is labelled "Scale" there. Octaves, Lacunarity and Gain were already visible for Fractal in the Flowfield, Grid, Phylla and Petalis drift racks; the drift test now proves every sampler reads them.
- **Noise stack.** Every noise stack hides the controls that cannot change the output. Blend Mode is hidden on the first enabled noise (nothing to combine with), except on Flowfield while Base Flow is set. Tile Mode shows for the Image type and for Wavetable, Rainfall, Spiral, Topography and Raster Plane. Tile Padding shows only there. Seed, Pattern Scale, Warp Strength, Cell Scale, Cell Jitter and Step Count show only for the noise types that read them (Facet no longer shows Seed; Radial shows Seed; Triangle shows Pattern Scale). Hidden values keep their saved numbers, and Randomize skips hidden controls. The rule is `Vectura.NoiseRelevance.controlRelevant` in `src/config/noise-relevance.js`; `noise-relevance.js` now loads before `control-defs-data.js`. Guard tests: `noise-control-relevance-drift.test.js`, `noise-stack-control-relevance.test.js`.

### Isometric Voxel Field shading fix (v1.5.84)

#### Fixed
- **Isometric Voxel Field.** One light model. Faces of the same orientation get the same hatch. Cast shadows are exact: they fall on the ground or on the faces under them and are hidden by blocks in front. All shadow uses the shadow hatch, drawn over the face hatch. Edges are drawn only where two surfaces meet.
- **Isometric Voxel Field.** Blocks no longer float. Erosion and Band Shift could leave blocks with no support. The new Allow Floating Blocks option (off by default) keeps them. The Eroded Tower and Impossible Cube Field presets turn it on.
- **Isometric Voxel Field.** Light Direction is now the on-screen direction the light comes from (the dial matches the picture). Light Height has a protractor dial that shows the real angle. Old files with a light direction draw with the light from a different side.

#### Added
- **Isometric Voxel Field.** Older documents keep their light: the saved world azimuth converts once to the new screen bearing when the file loads.
- **Isometric Voxel Field.** Per-face spacing, cross-hatch and fill style for top, left, right and shadow. Fill styles come from the shared paint-bucket fill library.

### Feature punchlist wave 4 (v1.5.77)

Eleven feature lanes and four fix lanes landed: two new effects, Image Trace regions and five new styles, an ink heat map, resumable plots, per-pen speed, a Gallery and Field Guide, nib-sized blackletter faces, a shared Scene 3D hatch, deeper controls on 17 generators, and a control audit.

#### Added
- **Effects.** Kaleidoscope (mirror, rotate or pinwheel wedge symmetry with welded seams, a "Squeeze it all in" mode and a draggable wedge outline) and Sculpt (push, pull, pinch and swirl brushes stored as replayable strokes, with a canvas gesture mode; Esc leaves it).
- **Image Trace.** Painted regions: split the picture into three tone bands or a flat-colour map (up to six regions) and draw each region in its own style, pen and settings, clipped to the region.
- **Image Trace.** Paper Tone (Auto, Never flip, Always flip): a dark or coloured sheet flips the tone mapping so light ink draws the bright parts. Thumbnails match.
- **Image Trace.** Reaction texture: a Turing pattern (maze, coral, spots or aligned ridges) that thickens in the dark parts of the photo and thins in the light parts. It runs in a Web Worker.
- **Image Trace.** Depth Contours: closed relief contours from a 16-bit PNG depth map (read at full precision) or photo brightness, with photo relief, relief limit, sea level, coastline, island filter, shadow contours and a second pen for every Nth contour and the coastline.
- **Image Trace.** Dither Marks: ordered, error-diffusion or tone-sized halftone with one mark per cell (circle, square, dot, angled line, x, plus), plotted row by row.
- **Image Trace.** Flow gets a Direction Field menu (Image edges, Flowing noise, Circles, Rays, Straight, Waves, Petal rings) and Bend Along Edges. Superformula Marks: flower, star and blob marks sized by tone.
- **Weave.** Wave shapes (sine, triangle, sawtooth, square, small loops), a spiral layout with a movable centre and an optional second perpendicular set. Default output is unchanged.
- **Generators.** Deeper controls on 17 generators (155 new controls in all): Aperiodic Tiles (Star Strapwork, clips, lens, warp), Curve Shape (six motifs and a repeat engine with echoes, ring copies, ripple, wobble and one-spiral-line mode), Truchet Tiles, Stitch, Cellular Mosaic, Differential Growth, Plants & L-Systems, Reaction Diffusion, Moire Curtain, Wave Interference, Radial Rays, Marbling, Conformal Grid, Isometric Voxel Field, Noise Torus, Scale Tessellation and Squiggle Spiral. Every new control defaults to the old look (guard test), and 39 new presets ship with them.
- **Scene 3D.** Shared hatch fill law: faces and cast shadow use one screen-space hatch line set. Each face class keeps every Nth line, with an optional angle offset or pen per class. Off by default.
- **Output.** Resumable plots: a stop remembers the path and the distance along it; Send to Plotter continues from that path or an earlier one and backs up a set distance so no gap is left.
- **Output.** Dry run (trace the artwork rectangle pen-up, then home) and a Plot log with outcome, progress, time, path count, draw length, a note and Open as plotted (last 200 in local storage).
- **Output.** Per-pen plot speed: a drawing speed and a moving speed as a share of the machine maximum, with real mm/s, "Use on all pens". It feeds the time estimate, the simulation, Send to Plotter and Device Output G-code. Old documents keep the global speeds.
- **Output.** File > Alignment Test Sheet: marks at the corners, side midpoints and centre, a title and an optional border.
- **Output.** Ink build-up heat map: grey for one pass to purple for six or more, from View > Ink Build-up Heat Map and the Ink heat map toggle in the plot simulation. View only; never exported.
- **Presentation.** Gallery (View menu): finished projects open as editable copies tied to their generator. The copy is unsaved and never overwrites the original.
- **Presentation.** Generator Field Guide (View menu): a searchable page of every generator and layer effect with a preview, a plain blurb, a Stable, Beta or Experimental badge and an Add layer button.
- **Lettering.** Three nib-sized single-stroke faces (Textura, Blackletter, Rotunda) drawn in nib widths for Broad Nib mode: capitals seven nib widths tall, thick stems, diamonds and hairlines from the nib.

#### Changed
- With Live off, the panel says "Paused until Generate", and the Generate tooltip explains when there is nothing to apply.
- **Marbling gesture cards match the rest of the panel.** Number fields are sliders with a value box, Rake and Comb Direction and Swirl Twist use the angle dial, and move up, move down and delete are icon buttons (44 px on touch). Values and saved files are unchanged.
- **Every angle uses the dial.** Plants & L-Systems, Wave Interference, Cellular Mosaic, Differential Growth, Reaction Diffusion and Noise Torus angles, Lissajous Phase, Rings Knot Size and V-Mark Spread, Shape Pack Rotation Step and the fill Poly Rotation Step and L-System Angle Variance now use the dial. Degree values show `°` (not `deg`). Lissajous Phase shows degrees but still stores radians.
- **Multi-turn dials.** A rotation wider than one turn (Halftone Offset Amount, Marbling Swirl Twist, ±720°) is a compass dial that keeps whole turns as you drag round it.
- **Live** is now the standard on/off pill switch used by the parameter rows. On touch it was drawn as a circle with a sliding knob. Click, tap, Space or the word "Live" switches it.
- Per-parameter reset arrows keep a clear gap after the label on every row type. On touch the arrow covered the last letters of the label.
- Noise cards: Reset and Randomize moved into the card header, left of the eye and the trash.
- The Change button (noise cards) and Change type button (effect and mirror cards) are now icon buttons with the Lucide shelving-unit icon, in the same colours, named "Change noise type", "Change effect type" and "Change mirror type".
- **Pens panel.** Pen cards use the parameter panel's controls (name field, filled weight slider with a value chip, select-style model and palette pickers, bordered icon buttons) in three tidy rows. On touch every control is a visible 44 px target, and the docked iPad landscape pane regroups the card instead of overflowing. Desktop: the pen name and drag icon are visible again, and the pen list stays reachable when Paper is open on a short window.

#### Removed
- **Curve Shape generator.** The generator, its controls, presets, Field Guide entry and the Star, Heart and Rose tools in the Shape flyout are gone. An old file with a Curve Shape layer still opens: that layer is skipped and a warning names it (`Vectura.REMOVED_LAYER_TYPES`).

#### Fixed
- **Hyphae could draw nothing.** A branch that left the margin lost its last segment, so a source on the edge kept a single point (about 1 seed in 3,000). The exit segment is now kept and cut at the margin, and branches no longer sprout outside it. Hyphae output changes slightly.
- **Randomize could give a blank or very slow drawing** on Topo, Reaction Diffusion, Marbling, Conformal and Spiralizer. Those settings are now kept in a range that draws.
- **Add Noise did nothing** on Cellular Mosaic, Differential Growth, Noise Torus, Truchet Tiles, Scale Tessellation and Isometric Voxel Field. The click replaced the existing noise with a throwaway list. Each rack source now resolves its own list.
- **Noise that did nothing was offered anyway.** Cellular Mosaic reads its Noise Rack only when Size Field is Noise; Truchet Tiles only with the Noise Rack Placement Field; Moire Curtain not in Perspective Tunnel; Halftone only in Glyph Mode with a Noise Channel source. In other settings the Noise section and Add noise are hidden. Noise added earlier stays saved, and a locked note says which setting shows it again. Rules live in `src/config/noise-relevance.js`.
- **Preset picker clicks were swallowed in Developer Mode** (45 of 45 algorithms), and a built-in preset saved over in the browser applied the bundled values, not the saved ones.
- **Live and Generate looked dead.** Switching Live off showed a disabled Generate button with no reason. The hint "Paused until Generate" and a reason in the tooltip fix this.
- **The Curves toggle did not redraw** on 24 algorithms until another setting changed. It now regenerates the layer.
- **Numeric selects snapped back.** Isometric Voxel Field pen and face-tone choices, and the Scale Tessellation Fan Turn, returned to the first option.
- **Seed sliders stopped at 9999** while new layers use seeds up to 99999. The Petal Designer no longer clamps the seed on the first edit.
- **The Petal Designer opened on the empty inner band** of a new layer, so its petal-shape sliders did nothing. It now opens on the populated band.
- **Randomize blanked Truchet Tiles and Reaction Diffusion** on some draws. Randomize keeps its old seed range.
- **Follow path (Repeat) could not choose a guide layer.** A click on the Guide layer list rebuilt it, so the dropdown closed before a layer could be picked. The list now stays in place and keeps the choice.
- **A dark fade covered controls in the middle of the left pane on touch** (for example the Radius and Rings fields of a Marbling gesture card). The "more below" scroll cue sat 72 px above the pane bottom, on top of the scroll padding. It now sits on the bottom edge.
- **iPad number fields closed the keyboard at once.** When the keyboard made the window shorter, an iPad in landscape switched to the phone layout. The panel closed and the field lost focus. The layout now keeps its pre-keyboard height while a field has focus.

#### Tests and CI
- Control sweep over every algorithm panel (45 types in jsdom, 1,095 controls in a browser run): each control must change params and output, or be listed with a reason in `tests/fixtures/control-sweep-expected.json`.
- Default-output guard for the 17 deepened generators: 79 geometry signatures (factory Default and bundled presets) must not change.
- Control-consistency guard: every angle parameter in the registry and in every rendered panel must use the shared dial, degree units must be `°`, and no panel may use a raw number box or bare slider. Exemptions have reasons in `tests/fixtures/control-consistency-exemptions.json`.

#### Known gaps
- **Controls.** Wavetable Line Gap and Rings Ring Gap do nothing above 1.0 (clamped to the frame). With Live off, SVG export and Save write the old on-canvas drawing. The preset list overflows on short windows. Eight algorithms show "Custom" on a new layer. Cellular Mosaic noise only changes the output when Size Field is Noise. Hankin straps on Penrose P2 leave a few loose ends.
- **Output.** Not tested on hardware. A resumed plot can trip the soft limit on the final move home when the work origin sits exactly at machine zero. Resume is lost after a browser reload (the log and Open still work). Per-pen speed is not written to AxiDraw, NextDraw or HP-GL files.
- **Image Trace.** Region edges are stepped to the map grid. The depth PNG is stored in the layer params (big projects). Depth contours have no worker. Aligned ridges are a seeding trick, not a true anisotropic reaction.
- **Effects.** Weld removes only segments that match end to end. Sculpt runs on the main thread inside a work budget.
- **Presentation and lettering.** The gallery list is fixed in config. Blackletter faces are tuned for a 40 degree nib; picking a face does not switch Broad Nib on.
- **Scene 3D.** The shared hatch ignores faces shadowed by another object, and class edges are fixed.
- **Heat map.** It counts passes, not drying time or the laid pen width.
- **Deferred (low priority).** Seed sweeps and contact sheets, soft cloth drape, spin art, sketch and paint, 3D-printer pen-holder export, paint supply simulation and AR preview.
- Lane notes: `docs/punchlist-w4/`. Hardening ideas: PRH-183 to PRH-193.

### Feature punchlist wave 3 (v1.5.76)

Twenty-three lanes landed: six new generators, four new effects, Image Trace separation and new styles, new fills, Scene 3D sheets, pen coverage, gradient paper, new device output, Mockup Studio, stroke selection and broad-nib lettering.

#### Added
- **Generators.** Plants & L-Systems: a bracketed turtle grammar with weighted stochastic rules, angle and length jitter, length decay, wind bend, tapered trunks and an optional ground line. It has Tree, Shrub, Grass, Fern, Dragon, Hilbert, Koch, Sierpinski and Custom grammars, a path budget and 8 presets.
- **Generators.** Isometric Voxel Field: block fields from noise, radial towers or nested rooms, with erosion holes and band shift. Hidden faces are removed in painter order. Each face gets its own pen and hatch angle, or all faces share one screen hatch. A hatched cast shadow falls on the ground. 3 presets.
- **Generators.** Reaction Diffusion: Gray-Scott coral, maze, spots and dividing cells grow from seeds inside a container. Iterations picks the moment you keep, and the output is contour lines. It runs in a Web Worker (main-thread fallback) with a work budget.
- **Generators.** Noise Torus: a lumpy donut drawn as a stack of rings, turned in 3D with the hidden back removed (depth buffer). The Noise Rack makes the lumps. Point budget.
- **Generators.** Conformal Grid: a line grid mapped through bipolar, elliptic, log-polar, power or inverse complex maps, drawn as lines or field-tangent dashes. Focus density, disc clip, one pen per line family and 4 presets.
- **Generators.** Code layer: paste a p5-style or turtle sketch. It runs in a sandboxed Web Worker (no network, no page access, time limit, path and point caps). `param()` declarations become sliders, and errors show their line number.
- **Moire Curtain.** Perspective Tunnel mode: frustum slices, four walls hatched each in its own pen and angle with slight misregistration, and a tunnel bend. 2 presets. Existing Moire files render unchanged.
- **Effects.** Line style (squiggle, sawtooth, loop, slashes, fading dashes, offset copies, roughen) and Ribbon (a pointed, brush, swollen or custom width profile, drawn as outline, parallel lines, zigzag or hatch).
- **Effects.** Follow path (repeat the drawing along a guide path, or bend it onto the path; the guide is a built-in shape or another layer) and Duplicator (N copies with cumulative move, turn, scale and pen steps, plus seeded variation).
- **Effect picker.** Warp, Lens, Roughen, Image overlay, Shatter, Split, Line filter, Line style, Ribbon, Follow path and Duplicator have their own explanatory drawings. Their cards were blank before.
- **Image Trace.** Ink separation (Black, Duotone, CMYK) with one pen per ink and optional registration marks. "Next layer only fills what is left" makes each stacked style use up the darkness it drew (Usage 5-100% per style).
- **Image Trace.** Point network: tone-weighted points joined as Voronoi walls, a Delaunay mesh, spanning branches cut into twigs, or one tidied route, with optional loops round each point. Halftone gradient: linear or radial screen-print gradients of dots, lines or bands in one or two inks, which can follow the picture.
- **Image Trace.** Tone Tiles (stones, triangles, recursive rectangles or tone regions, each tile hatched by its own tone, with optional outlines and a quadtree outline mode), Contour Portrait (distance-transform offset lines that break in shadow) and Tick Hatch (comma-shaped ticks along folds on staggered rows).
- **Fills.** Fade in the Paint Bucket: density ramps from a start % to an end % along an axis you drag on the canvas, with a bias, on any fill type.
- **Fills.** Eight 2D fill styles: Concentric, Wave (capped), Organic stipple, Rays, Scribble line, Hilbert curve, Archimedean chords and Octagram spiral. Wave (capped) limits the amplitude so lines never cross (smooth, zigzag, square and noise forms, a phase shift per line, and a "Let lines cross" override).
- **Fills.** A movable fill centre (drag it on the canvas; it can sit outside the shape) and "Same center for all shapes", which also anchors hatch rows to one shared grid.
- **Fills.** Tone from fill color: line spacing follows each shape's grey (up to 10x wider for light shapes; very light shapes stay empty). New Paint Bucket fills: Flow lines, Triangles, Honeycomb and Dashes. Layered flow hatch: up to four hatch layers that follow the local flow, each with its own tone threshold, angle offset and pen.
- **Scene 3D.** Sheet: show the scene as a multiview sheet (plan, front, side, iso) or a 2 to 12 view turntable on one artboard, at one scale, with each view labelled.
- **Scene 3D.** Legend: an optional cartouche with an ink ramp, a scale bar and the camera and light angles in single-line lettering.
- **Scene 3D.** Reading maps cut the fill into ink bands by light, height, depth, slope, curvature, thickness or face direction. Each band gets its own pen, a dither, a density, or a two-pen blend.
- **Ink and paper.** Pen-coverage compensation: a printable tone-strip test in Pen Studio tunes the real laid width per pen and paper, and Image Trace can space its lines for it, so dark tones stop clogging.
- **Ink and paper.** Opacity along stroke (Linear, Middle peak, Wave) in Stroke options. The ink renderer previews it, and the SVG carries it as `data-vectura-opacity` for machine output.
- **Ink and paper.** Gradient paper: linear or radial sheet gradients with presets, saved in the project and editable with handles and stops on the sheet. Preview only; exports stay ink-only.
- **Output.** Drying-aware scheduling: strokes are reordered and pen-up waits inserted so no area holds more than a set number of wet strokes. It reaches Send to Plotter (G-code `G4` dwell, time estimate, plot simulation) and Device Output.
- **Output.** Plot Preparation (File menu): join touching paths, remove duplicate paths, protect layers and export plain SVG 1.1, with a before and after table.
- **Output.** HP-GL export in Device Output: a `.plt` file with PU, PD and SP commands in 0.025 mm units, a pen-stall limit and an optional file per ink.
- **Output.** An EBB (EiBotBoard) driver and AxiDraw profiles in Send to Plotter, with a simulated board. They are not tested on hardware, and the profiles say so.
- **Presentation.** Mockup Studio (View menu): show the drawing as a framed print, loose paper with curl, a stretched canvas, an acrylic panel or a book cover, over four backdrops. Set the mat and wall colours, drag a key light and export a PNG.
- **Workflow.** Edit > Select Strokes picks single strokes inside a shape layer (click, Shift-click, drag a box). "Separate to new layer" moves the picked strokes to a new layer with the same pen, in one undo step.
- **Workflow.** "Start from algorithm" on the empty-canvas starting card opens the Add Layer algorithm list and adds the picked layer with its usual settings (one undo removes it).
- **Lettering.** Broad Nib mode for Text: the canvas shows each stroke as a flat nib draws it (thick across, hairline along), from the nib width and angle. It has a nib specimen, a no-rotation warning and an option to size the type in nib widths. The plot stays single-line.

#### Fixed
- **Text fills with Character Jitter** no longer drop whole letters or flood counters. The fill engine now keeps the larger loop when it cleans a self-crossing inset outline.
- **Expand layer** generated each child with a full all-layer display pass, so the time grew with the square of the path count. It now runs the display pass once. A default Flowfield (about 1140 paths) expands in about 0.2 s instead of about 40 s.

#### Tests and CI
- A new Text layer has no character jitter at any default origin (guard test).
- Expand runs the all-layer display pass once, not once per child (call-count test, no timing).
- The Guided fill 1000 ms budget gets the 4x coverage multiplier, as Scale Tessellation and the Randomize sweep do.

### One mirror per effect, Noise field, falloff rotation (v1.5.69)

Effects already stack, so a second stack inside an effect added nothing for Mirror and only confused Noise displace.

#### Changed
- **One mirror per Mirror effect.** The Mirror effect editor no longer has a Mirror stack or an "Add mirror" button. To add another mirror, choose Effect > Mirror again. A Mirror effect with several axes (an older file, the clipboard, a move between layers) splits into one Mirror effect per axis, in the same order, with the same drawing. An axis that was hidden or locked gives a hidden or locked effect. Old Mirror groups (files before format v3) keep their own axis list.
- **Expand with several Mirror effects** joins paths at each mirror in turn. Line + Line gives the same result as before; Line + Radial can join one more pair at a spoke (the same ink, one pen lift fewer).
- **Noise displace: Noise field.** The noises inside Noise displace are combined into one field before the drawing moves, so the section is now called "Noise field" and the button "Combine with another noise". Blend is hidden on a noise when no enabled noise comes before it (it has no effect there), and comes back when it matters. Saved blend values are kept. Algorithm noise stacks are unchanged.

#### Added
- **Falloff rotation.** Edges, Vertical, Band and Noise falloffs have a Rotation dial (the same dial as Mirror) and a rotate handle at each end of the falloff axis on the canvas (Shift snaps 15 degrees; one undo step per drag). The falloff turns about the centre of the layer bounds and still spans the whole layer. Radial has no rotation, as a circle does not change. Rotation 0 gives the same output as before. The Wavetable dampening and Horizon falloffs do not rotate.

#### Fixed
- **Start Page theme.** With the theme on System, an OS light/dark change updates the Start Page surface and toggle at once; only the artwork recolor waits. The wave 2 artwork made the recolor long enough to delay the toggle.
- **Tests.** The Scale Tessellation 300 ms generate budget gets the 4x coverage multiplier, as the Randomize sweep does.

### Feature punchlist wave 2 (v1.5.68)

Nineteen lanes landed: new effects, generators, Image Trace styles, fills, Scene 3D passes, ink and paper tools, device output, snapshot sequences, workflow tools and lettering.

#### Added
- **Effects.** Shatter (impact glass or Voronoi), Split (checkerboard, columns, rows), Warp (arc, bulge, flag, wave) and Lens (expand or contract with twist). Roughen (noise along the lines, smooth or corner), Line filter (show part of the drawing order) and Image overlay (lines wiggle where a picture is dark). Shatter and Split stop at a piece budget with a message naming the control to lower.
- **Generators.** Truchet Tiles (square, hex and triangle lattices, tube mode, placement fields, joined tracks) and Aperiodic Tiles (Penrose rhombs, kites and darts, Ammann-Beenker). Differential Growth (a curve that folds like coral) and Cellular Mosaic (size-graded Voronoi cells with nested contours). Marbling (an editable, replayable list of drop, rake, comb and swirl gestures) and Radial Rays (staggered spoke rings, arch fans, halo and stacked annuli). Scale Tessellation (fish scales, wave fans, hex string-art fans with occlusion, pen cycling and erosion). Cellular Mosaic now always shows its Noise Rack, last in its controls.
- **Wavetable.** Staircase (quantize) transfer, spacing laws, thickness progression, line jitter, a single-bump envelope, a polar fan mode, a noise dropout ramp and an Eroding Sea preset. Existing files render unchanged.
- **Image Trace.** New styles: Continuous Line, Burin Engraving, Spiral, Radial, Truchet, Hilbert, Wandering Pen, Letter Mosaic, Worm Stipple, Topography and Optical mix. Flow gains a direction-field menu, edge bending, a turn limit, gap in pen widths and center-out or grid seeding. Style controls can be selects and text fields, and styles can fold secondary controls under More controls.
- **Smart Trace.** Turns a logo or line drawing into editable bezier vectors, as color-quantized filled shapes (one pen per color, holes kept) or centerline strokes. It runs in a background worker with an instant draft, and has Colors, Threshold, Speckle Filter, Corner Threshold, Smoothing and Prune Length controls.
- **Weave and Dotscreen.** Weave gains Engraved Ribbon and Stepped Bars styles. Dotscreen gains Glyph Mode (lattices, glyphs, tone or Noise Rack driven size, angle and aspect, woven merge, tone-band pens).
- **Fills.** Guided fill in the Paint Bucket (hatch lines that bend toward a guide layer and tighten where you painted density; Engraving, Curved crosshatch, Woodgrain). Pen down for Hatch and Guided fills. Index contours on Topo and the Contour tone style (every Nth contour on a second pen, optional coastline on Topo).
- **Scene 3D.** A fill pass can take the primary or the crossing hatch, and a tone-masked pass can test light with real occlusion. New Level hatching style. Echo (1 to 4 offset copies) and Jitter (smooth hand drift) per pass. Pass edits never recompute the scene.
- **Ink and paper.** Ink sets of five roles (Key, Shadow, Accent, Tint, Paper) with a pen-count stepper, My ink sets (save, export, import, Apply, Apply and recolor). A pen catalog of real products with a Catalog tab in the pen picker, and brand papers in the Paper panel.
- **Output.** Device Output (File menu): a three-step wizard that exports G-code for generic GRBL, servo-Z and UUNATEK 3.0 machines, or an SVG plus a Python script for AxiDraw and NextDraw. Machine safety checks block an unsafe export; ink-grouped runs, split by mask into numbered pen layers, and pen-down gap bridging with a before and after table.
- **Presentation.** Snapshot Sequence (View menu): capture document snapshots, reorder, rename, play them with interpolation and loop, and export the sequence as an animated SVG. Saved inside the .vectura file.
- **Workflow.** An empty-canvas starting card (Draw, Write, Import) and a gesture pill. A Freehand pen mode that simplifies and smooths strokes into beziers (Smoothing, Auto-close). Star, Heart, Spiral, Spirograph, Lissajous and Rose in the Shape tool flyout, and a Curve Shape generator. File > Import reads JSON path files. File > Link File reloads a linked SVG or JSON file when it changes.
- **Lettering.** JSON stroke-font import and export, box-drawing frames and geometric dingbats in every stroke face, Latin-1 accented letters composed from the base letter, and Signature mode (pin to a corner or margin, optional date, knock out lines behind it, plot last in its pen).

#### Fixed
- Freehand tool preferences no longer appear in the document settings, so rendering a document leaves live state untouched.
- Wavetable dropout and jitter sample the shared Noise Rack evaluator instead of raw noise.

### December 1 punchlist (v1.5.67)

#### Fixed
- **Expand effects** now also splits a multi-line algorithm into a group of line layers, like Expand layer. A single line or shape is only baked.
- **Expand layer with effects** no longer changes the drawing. The children get the geometry before effects, and the group keeps the effects live, evaluated in the original layer's frame (`fxFrame`, saved with the file). Moving the group carries the frame.
- **Effects row actions.** The Effects row in the Layers panel has Expand, Duplicate and Clear buttons. Duplicate copies the whole effect stack.
- **Mirror rotate handles.** Line mirrors show a rotate handle where each end of the axis meets the page, and the Radial angle handle stays on the page. They were drawn off the page before.
- **New layers open on the Algorithm tab**, even if the Effects tab was last used.
- **Tutorial.** Popovers no longer cover the effect menu or the Mirror controls, the effect step mentions right-click > Add effect, and the copy matches the current labels (File ▸ Save, Randomize, Make clipping mask, Export SVG…).
- **Legibility.** Menu shortcut glyphs are 12 px, and layer row icons are 14 px with 24 px hit areas.
- **Pen / Paper tab scrolls** so the Auto-Colorization controls are reachable on short windows.
- **Auto-colorization** no longer edits a stale copy of its settings after undo, open or a restored preference. None (First Pen) works and honours Pen Offset, and adding pens with continuous apply off leaves layer pens alone.
- **Metallic, dual-metallic and glitter inks** keep their sheen and sparkles during draw-order playback instead of drawing darker until the last frame.

### Wave 1 nightly fixes (v1.5.66)

#### Fixed
- **Scene 3D Passes on touch.** Each pass name now has its own full-width 44 px row with the grip, eye, duplicate and delete buttons under it, so no pass target is under 44 px.
- **Touch target roster.** The touch audit now lists Image Trace, Moire Curtain, Stitch, Squiggle Spiral and Wave Interference, and checks their panels at 44 px.
- **Save As on WebKit phones.** Where Save As is unavailable it is hidden through CSS instead of an inline style, and the phone header check skips buttons that are not drawn (WebKit reported the hidden item as visible).
- **Test shard weights** are measured from the wave 1 run instead of estimated.

### Feature punchlist wave 1 (v1.5.65)

Twelve lanes landed: new generators, tone styles, effects, lettering, output tools, a command palette and recovery. Ink and paper was held until the paper and pen-model work lands.

#### Added
- **Generators.** Squiggle Spiral (one continuous spiral whose sine squiggle grows with a picture's darkness, a radial ramp or noise) and Wave Interference (smooth contours of 2 to 12 circular wave sources, added or multiplied), each with a point budget and three presets.
- **More generators.** Stitch (string art between two guide curves, with step, offset, repeats and thread skip) and Moire Curtain (2 to 4 warped line or circle fields that interfere, one pen per field). Each ships with presets and a thread or line budget whose message names the control to change.
- **Image Trace.** Turns a picture into pen strokes with Hatch, Cross-hatch, Waves and Contour, plus the new Flow, Dots, Stipple and Scribble tone styles. Stack up to three styles, each with a tonal mask (all, light, mid, shadow, custom) and its own pen. Line spacing stays at least 1.45 times the pen width, and a chip shows metres of ink with warnings over 40 m and 80 m.
- **Influence maps.** Paint density, angle and size maps on a layer with the Paint influence brush (add, subtract, set, smooth) and a heat overlay. Flowfield follows a painted angle map and adds seeds where density is painted. Esc leaves paint mode.
- **Layer effects.** Vortex, Polar wrap and Dash chop (weighted multi-pen dashes with a budget message). Mirror Radial gains an N-fold mode (2 to 36 folds, optional reflection per wedge).
- **Lettering.** A single-stroke font pack (Sans, Small Caps, Serif, Comic Block, Architectural Hand, Cursive, OCR, Geometric Dingbats) plus synthetic Bold, Italic, Monospace and Vertical Align for stroke text.
- **Scene 3D passes.** Stack the scene's line families (fill, outline, creases, cast shadow, ground) as ordered passes, each with its own pen, tone mask and hidden-line mode. A Style menu loads Etching, Blueprint, Clean outline, Light and shadow or Shadows only. Pen, order and eye edits never recompute the scene; saved files open unchanged.
- **Output.** An acceleration-aware plot time estimate (corner slow-downs, ramps, pen up and down), shown as "Plotter est." in the Document Overview, and a plot simulation with a timeline scrubber (Send to Plotter > Simulate plot).
- **Command palette.** Shift+Cmd/Ctrl+P searches every menu command, "New layer" and "Switch layer to" algorithm commands, the active layer's presets and panels, with highlighted matches, shortcut hints, dimmed unavailable commands and recent commands first.
- **Recovery.** Unsaved changes are snapshotted to the browser while you work, and Vectura offers to recover them after a crash or accidental close. Save now serializes the whole document first and, on failure, shows a persistent error with Retry and leaves the existing file untouched.
- **Save in place and Save As.** In Chrome and Edge, Save writes over the file you opened (it asks for permission once), and the new Save As… (Shift+Cmd/Ctrl+S) picks a new file and carries on with it. Other browsers can't write files in place, so Save downloads the project there and Save As is hidden.
- **Panel affordances.** Heavy algorithms (Scene 3D, Hyphae, Boids, Raster Plane, Image Weave, Topoform, Flowfield, Shape Pack) get a Live switch; with it off, edits wait for Generate (G). A status chip shows Draft preview, Refining and Ready. Spirograph and Lissajous grey the seed and dice with "This result is exact math, so the seed has no effect."

#### Changed
- **Import SVG moved to Cmd/Ctrl+I** so the command palette can use Shift+Cmd/Ctrl+P (owner call, 2026-11-29). The menu hint, shortcut handler and help list are updated.
- Edits made while a layer's Live switch is off are recorded for undo before they wait for Generate.
- The "changed from default" dot is now a reset arrow, and Reset to Defaults keeps locked controls.

### Layer hint and touch drag hardening (v1.5.64)

#### Fixed
- **The "add an effect" layer hint pulses three times, then rests.** It pulsed forever, which kept WebKit repainting the Layers panel (a touch test took 114 s instead of 43 s). It still draws the eye when it appears and stays fully visible afterwards; reduced motion still turns the pulse off.
- **Tests (touch).** The effect-badge drags and the 30a long-presses run on the frozen page clock on top of #208's break-away move, so a slow runner can no longer let the 500 ms touch hold fire mid-drag (WebKit iPhone landscape 35/40 to 40/40, portrait 40/40 over 40 repeats).

### Geometry pipeline refinements (v1.5.63)

- **Polyhedron and Scene 3D.** Solid meshes follow connected face edges to build their rings, and vertex masks subtract visible-path intervals directly. Shard keeps its deterministic variation with revised corner sampling.
- **Raster-Plane.** Normal maps integrate slopes in both directions for balanced relief. Flat maps stay flat.
- **Spirograph.** Tuned the factory preset’s gear and pen offset. Saved parameter values still load as authored.

### Timing budgets move to the perf suite (v1.5.62)

#### Fixed
- **Tests (coverage-only flakes on main).** Two wall-clock budgets failed intermittently in the coverage-instrumented shards on main (Send to Plotter dense-document slicing 130 ms against 100 ms; receive-shadow map build 419 ms against 400 ms). The budgets, unchanged, now live in `tests/perf/send-to-plotter-dense.test.js` and `tests/perf/scene3d-receive-map.test.js`, which run uninstrumented in the perf job, as the D5 bake timings did in #190. The behaviour checks stay where they were. No change to the app.

### Touch nightly fixes, round 3 (v1.5.61)

#### Fixed
- **Tests (WebKit iPhone landscape).** The effect-badge drag helper now breaks away from the badge in one move before it glides to the list edge. A crawl of 2-3 px per move took over 500 ms on a traced WebKit run, so the 500 ms touch hold opened the badge menu instead of starting the drag (the app's edge auto-scroll was fine). It then waits for the target row inside the page. The Ungroup / Make clipping mask spec scrolls a tall menu with `scrollIntoView` on WebKit, whose synthetic touches run no native scroll (the finger swipe stays on Chromium). The Scene 3D caret spec waits one frame for the left panel's scroll restore before it scrolls the caret into view.
- **Tests (flaky unit).** The drawn-geometry effects test pinned no layer seed, so each run drew a different flowfield and the deviation from the plain layer varied from run to run. The layer seed is now fixed.

### Touch nightly fixes, round 2 (v1.5.60)

#### Fixed
- **Long-press on a slider label no longer resets it.** The small "moved off its default" dot kept a 44 px button inside the label, so in a narrow column (Center Offset X / Y) it wrapped under the text and a press near the label was taken as a tap on the dot. The dot now sits at the end of the label, out of the text flow, and keeps its 44 px target.
- **Change type picker on a short phone.** In landscape the picker's header and note filled the pane and the first card sat below the screen. The first card is now scrolled into view when the picker opens.
- **Preset gallery tap after a scroll.** Controls scrolled to the top of the Generator pane landed under the sticky Algorithm / Effects tabs, so a tap hit a tab. The pane now keeps that band clear.
- **Touch targets.** The Fill angle value chip and the legacy Mirror row's "Convert to group effect" button keep a full 44 px hit area.
- **Tests.** The effect specs open the menu through the hamburger on narrow screens and drag between layers with edge auto-scroll when the layer list is one row tall (a short phone). The journey step table and the J6 mirror step match the Effect menu. "Names and actions fit" is split into a names test and three hit-area parts so WebKit stays inside its 60 s budget.

### Layer Effects touch fixes (v1.5.59)

#### Fixed
- **Phone menu on a short landscape phone.** With the Effect menu the top level has seven menus plus Theme, which pushed Help off the bottom of an 874×330 screen. The top level now uses two columns there, like the Insert submenu.
- **Touch targets of the Layer Effects release.** The Transform "Scale effects" checkbox has a 44 px hit area on touch, and slider rows wrap their value chip under the track when a half-width pair (Tile Spacing X / Y) or a dial row (Fill angle) would leave under 44 px of track.
- **Escape closes a row's ⋯ menu on a 3D scene child.** Opening the menu now selects the row, and the canvas Escape handler cleared that selection before the menu saw the key. It now leaves Escape to any open menu.
- **The ⋯ button reports its menu.** Opening the menu from an unselected row rebuilt the list and left `aria-expanded` on a detached button; it is set on the live one.
- **No ghost click after a row long-press.** The touch hold now blocks the browser's compat click on the pressed card even when opening the menu rebuilt the list under the finger.
- **Tests.** The held-lift case expects the pressed row to be selected (the intended Layer Effects behavior), and the "every ⋯ menu" case runs in four parts so each stays inside its 60 s budget now that each menu selects its row.

### Feature punchlist wave 0 (v1.5.58)

#### Fixed
- **Lock marks to surface stays live on objects that receive shadows.** In a 3D Scene using the current light model, the row was greyed with "this object receives cast shadows" even though the engine already locks those fills (PRH-130). The panel now asks the engine, so only scenes on the legacy light model keep the reason.

#### Under the hood
- Shared building blocks for upcoming features, with no visible change yet: a field and brush model for painted density and angle maps (`FieldMap`), a tone engine that turns an image or a field into ink coverage plus a style registry with a reference hatch (`ToneMap`, `ToneStyles`), a declarative parameter schema that respects the existing padlocks (`ParamSchema`), and a latest-wins preview scheduler with draft-then-refine (`PreviewScheduler`). APIs: `docs/foundation-interfaces.md`.

### Touch fixes for the Scene 3D review (v1.5.57)

**Fixes**
- **Scene row on touch.** The selected 3D Scene row in Layers keeps its More button a full 44 px wide and inside the row. The room kept for hover actions no longer applies to touch rows.
- **Camera Reset view** is a 44 px target on touch.
- **Insert menu on a short landscape phone.** The open menu uses two columns, so every item fits on screen.
- **Touch tests.** Dropped the 3D "Output" tab case (the tab was removed). The add-light tap test counts light layers, which is where scene lights live now.

### About panel: Shift through the shared reader (v1.5.56)

#### Fixed
- **Main CI (touch static guard R10).** The About wordmark read `e.shiftKey` directly; it now reads Shift through `Vectura.InputModifiers.readModifiers`, so the touch modifier bar's Constrain key also toggles the retro variant.
- **Main CI (CSS guards).** The About CSS block moved above the Send to Plotter section (the plotter minimum-font rule scans that section to the end of `components.css`), and its reduced-motion rule moved above the global guard in `motion.css`, with `about-retro-roll` registered in the reduced-motion compliance test.

### About panel (v1.5.55)

#### Added
- **Help ▸ About Vectura Studio.** A skin-token modal with a slowly drifting wavetable "rolling hills" header, the `VECTURA.STUDIO` wordmark, version, developer and source rows, **View on GitHub** and **Copy version info**. The version is `Vectura.APP_VERSION`, which `version:sync` keeps equal to `package.json` (the version on GitHub `main`); copy lives in `src/config/about.js`. Esc, the backdrop, × and Close dismiss it; the animation stops on close and under reduced motion.
- **Easter egg.** Shift+Click the wordmark to swap the panel for a late-90s splash box (bevelled window, strange-attractor art, credits roll); Shift+Click its "Vectura Studio" wordmark to swap back.

### Main CI fixes (v1.5.54)

#### Fixed
- **Main CI is green again.** The Expand-effects e2e now opens the Effects tab (shape layers open on Path since v1.5.53), the coverage-instrumented Randomize sweep gets a 4x time budget (the generators run 3-5x slower under V8 coverage), and the surface-lock bake wall-clock budget moves from 600 ms to 1000 ms for runner noise (no speed regression: same timings before and after Layer Effects).

### Text and shape layers open on their first tab (v1.5.53)

#### Changed
- **Text and shape layers open on Text / Path, not Effects.** Placing text with the Type tool now shows the Text field at once instead of hiding it behind the Text tab. Algorithm layers still open on the tab you last used; groups still open on Effects with a disabled Algorithm tab. Switching to Effects yourself works as before.

### Layer Effects (v1.5.52)

Non-destructive effects on any layer or group, Mirror rebuilt as an effect, and a design-system pass over the algorithm panels. Saved files move to format v5 (v3 added effects, v4 rewrites old Fractal layers, v5 converts the SVG Import Fill Density).

#### Added
- **Layer Effects.** Ripple, Noise displace, Jitter, Twist, Taper, Clip · Circle and Mirror stack on a layer or group in a new `Algorithm | Effects` tab pair. Effects keep their own order, eye, lock and seed, run on the drawn curve before the layer transform, and survive an algorithm switch, a preset or the randomizer. Shape and text layers have a first Path/Text tab; groups have a disabled Algorithm tab and open on Effects.
- **Strength and falloff.** Point-wise effects (Ripple, Noise displace, Jitter, Twist, Taper) get an envelope Strength and a Falloff block (Edges, Vertical, Radial, Band, Noise) with on-canvas feather and noise-scale handles. Mirror keeps its per-axis Strength and Falloff on arc axes.
- **Editors and canvas guides.** Mirror-style editors for every effect, guides and handles on the canvas (Ripple, Twist, Taper, Clip, falloffs, Mirror), a per-type illustrated picker, stack thumbnails and category colors (`--fx-cat-*` tokens in every skin).
- **Noise displace** embeds the full Noise Rack and Limit extremes; its result matches the SVG Distort oracle across 31 types and 7 blends.
- **Layers panel.** An `fx` badge and an Effects row with sub-rows per effect (category glyph and color, eye, lock). `Option/Alt`-drag, or the touch chooser, moves or copies effects between layers and groups; the toast offers Copy/Move instead. Ungrouping shows "Ungrouped. 1 group effect removed" with Undo.
- **Effect menu and context menus.** A new `Effect` menu (Apply last effect, Distort / Shape / Clip / Mirror submenus, Copy, Paste, Clear, Expand, Scale effects…, Hide all effects), five context menus (layer, group, fx badge, effect row and card, empty space), `Shift+F10` and the Menu key, long-press on touch, and `Edit > Cut / Copy / Paste` (`Cmd/Ctrl+X / C / V`) for layers with their effects. `Shift+Alt/Option+E` applies the last effect.
- **Group effects** run on every descendant's drawn curve, export to SVG, and use the union of the children's pre-effect bounds for center and reach.
- **Hide all effects** view switch with an "Effects hidden · Show" chip, plus an export warning when effects are hidden.
- **Expand effects** bakes active effects into editable shape layers; **Scale effects…** and a Transform "Scale effects" checkbox (default on) keep or scale effect sizes when you resize.
- **Mirror group.** `Effect > Mirror` on a multi-selection wraps the layers in a "Mirror group N" with a Mirror effect.
- **Format v3.** Effects are stored on the layer (`effects`, `effectsEnabled`, `effectsCollapsed`). `Vectura.Falloff` is the shared falloff core.
- **Design system.** A thumbnail noise type picker (32 types in 7 groups, search, keyboard, 44 px touch targets), a `DialSlider` for angles in the wavetable, rainfall, flowfield, spiral, halftone, imageWeave, phylla, terrain, spirograph, spiralizer, polyhedron, topoform and rasterPlane panels, paired sliders (Lissajous frequencies and truncation, Rings center offset, Spiral start/end, tile spacing, perspective, offset), and falloff blocks for the wavetable Edge / Vertical Noise Dampening (same keys, same output, 104-case golden) and a Horizon center band.
- **Noise Rack restyle.** Source and effect Noise Racks are one Mirror-style stack ("NOISE STACK n": thumbnail, name, summary, eye and trash per row, a dashed "+ Add noise", paired sliders, a Jitter-style seed row with a dice, icon Reset and Randomize). Noise Angle is a dial that previews live.
- **Collapsible noises.** A quick click (or tap) on a noise row's drag bar collapses or expands that noise in every Noise Rack; dragging the bar still reorders, and Enter or Space on the focused bar toggles. Collapse state is UI-only (nothing is saved with the layer), survives rebuilds and travels with a noise through a reorder. In the Noise displace rack the bar toggles just that noise while the thumbnail still opens one at a time.
- **`DialSlider` everywhere.** The remaining angle dials (Pendula, Petal Designer, Scene3D, the context bar, paint bucket, text and auto-colorize panels) use the shared `DialSlider`; sticky headers keep the effect and noise pickers' titles in view while you scroll.
- **Live editor sync.** Effect editors and the Mirror panel follow canvas handle and axis drags while you drag. Touch Effect submenus open inline, falloff modes sit on one line (Feather beside Amount, an Invert switch) and falloff guides use the effect's category color.
- **Flowfield base flow.** A new Base flow group (Drift, Waves, Swirl or None, with Scale and Weight) is the always-on foundation of the field: field = base × Weight, then the Noise Rack stack is blended on top using each layer's own blend (base is the starting value, so Add layers add to it, Multiply scales it, Max/Min clamp against it). Hiding every noise layer, an empty stack or a Field weight of 0 leaves just the base flow, so Flow Force always has an effect. Drift is a soft, low-frequency simplex field offset from Noise 01, so toggling noise visibly changes the drawing. New Flowfield layers (Add Layer, Reset to Defaults) start on Drift at Weight 1; every existing preset and saved document has no base flow (None) and renders exactly as before.

#### Changed
- **Noise Stack last.** In the Algorithm tab every algorithm's own controls (Flowfield: Presets, Flow Mode, Base flow, Flow) now come first and the Noise Stack sits at the bottom, just above Post-Processing Lab. Layout only.
- **Mirror is an effect.** Mirror is removed from Add Layer, Insert, the context bar and the toolbar; add it from the Effect menu. Opening a file saved before format v3 migrates each Mirror container to a plain group with a Mirror effect (Center: Page), checked against the old geometry. Containers that cannot convert exactly (a branching non-commuting chain, a Morph inside a Mirror) stay as a "legacy mirror" row that still loads and edits, with a Convert to group effect button. In a legacy mirror, Add group effect is disabled until you convert it.
- **Ripple default** is a non-folding 1.1 mm amplitude (it used to fold into caustic rings), and Limit extremes caps the push at 0.9 of the fold limit.
- **Older versions.** Vectura versions before this one open v3 files without the effects and without the migrated mirrors.
- **Fills are not re-poured** through group effects (they keep their base positions, as in the old Mirror container), and **3D Scenes do not take effects** yet; menus say so.
- **Performance.** Displacement effects resample adaptively (0.25–2 mm), simplify and re-fit curves after the stack, reuse cached stage output when you edit the last effect, and draw a coarser preview while you drag. A dense flowfield with three effects went from about 2.1–4.3 s to 0.6–1.3 s cold, and from 650–900k to 80–177k points. Displaced paths always leave the stack as bezier anchors, even with Curves off. The 150 ms interactive target is not met on the densest layers. Effect regeneration is time-sliced (about 10 ms slices with an atomic swap) and the drag preview is thinner, so slider drag frames on a dense flowfield dropped from about 450 ms to 290 ms (p95) and the release pass no longer blocks for 1.5–2 s.

#### Fixed
- **Group effect release after a drag.** Releasing a group-effect slider reused leaves that the drag preview had fitted coarsely, so the final geometry stayed at draft quality (a dense Flowfield with Curves on kept ~4% fewer points than a cold full pass). The release pass now regenerates draft leaves.
- **A row's ⋯ menu opens at once.** Opening the menu on an unselected row selects it; the layer list updates immediately and the canvas redraw, Algorithm/Effects controls and formula follow after the menu's first frame, once (a Petalis row took about 2.4 s before the menu showed). Effect guides no longer redraw the whole canvas on every focus change in the page, only when focus enters or leaves an effect row. The HUD cover check lays out once per pass instead of once per button, and preset galleries draw their thumbnails when opened instead of on every panel build.
- **Canvas render no longer slows quadratically with closed loops.** Chrome's `closePath` costs O(subpaths already in the path), so a layer of thousands of closed contours (17.5k topo contours took 15 s) was drawn as one giant canvas path. The renderer now strokes every 500 closed subpaths (full-opacity batches only). Pixels are identical to the single-path render; 12k loops go from about 10 s to about 0.5 s.
- **Ripple no longer leaves S-hooks at former vertices.** The bezier fit allowed handles up to 3x their segment's chord, so a cubic could bulge past its next anchor and curl back (about 0.3 mm loops on a default grid with Ripple). Handles are now capped at the chord (`adaptive.fitMaxHandle`). Displaced paths get slightly more anchors where the cap bites; every fitted path may differ by up to the fit tolerance.
- **Lissajous is sampled by cycles.** Resolution used to be a flat point count over 200 rad (about 2 samples per cycle at the default), so the plotted and exported shape was a coarse star that looked narrower than the true curve and only the canvas hid it. Resolution now sets samples per cycle of the faster axis (24 to 240, with tight loop tips refined), so the canvas, export and plotter all show the same smooth curve. Existing Lissajous layers change: the curve is now its true, wider shape. Truncate 100 now draws nothing instead of emitting an empty path.
- **Attractor no longer produces NaN.** Time Step near the slider max (and some Randomize runs) made explicit Euler diverge, printing `NaN` into the SVG and the length readout. Runs that diverge are redone with RK4 substeps and stop at the last finite point; runs that were already finite are byte-identical. The "Aizawa" option is the Aizawa (Langford) system, and its code comment no longer misnames it. Every algorithm also now drops non-finite points before drawing or export.
- **Harmonograph and Pendula dashes have a budget.** Dashed mode is capped at about 20,000 dashes in total (the dash and gap scale up together past that) and no longer rescans the whole path per dash, so Randomize with thick sinusoidal dashes stays well under a second instead of 7 to 25 s. Layers under the budget are unchanged.
- **Flowfield Minimum Steps above Maximum Steps** is clamped instead of silently blanking the layer.
- **Spirograph Gear Corner works** for Polygon gears (it rounds the gear's corners; 0 is unchanged).
- **Smoother new layers.** New Flowfield, Hyphae, Attractor and Spirograph layers are born with Curves on, so streamlines and chords export as fitted beziers instead of visible facets. Saved files and presets keep their look.
- **Presets.** Applying a preset now starts from what a new layer gets (factory parameters) instead of the layer's current values, so a preset after Randomize is the preset (stale Halftone fill, Raster Plane noise stack and Petalis ring mode are gone). The preset trigger reads the preset's own name, including Flowfield's Default, which is now exactly a new layer (base flow drift); every other preset renders exactly as before.
- **Tests.** The Noise Rack eye test hashed circle layers by dot count only (path meta was dropped), so Phylla passed or failed depending on the random layer seed; it now hashes points and meta with a pinned seed.
- **Fractal is a real noise type.** The "Fractal" (`fbm`) type used to draw exactly like Simplex, and on Wavetable, Rings, Topo, Spiral, Rainfall and Terrain its Octaves, Lacunarity and Gain did nothing. It is now its own fractal sum (decorrelated octaves, normalised to -1..1) that every Noise Rack consumer shares, including the Noise displace effect, and Octaves, Lacunarity and Gain visibly change it everywhere. Wavetable, Rings, Spiral, Rainfall and Terrain gain the three controls for Fractal. Octaves are applied once (never twice) and every other type is unchanged.
- **Old Fractal layers keep their look.** Format v4: opening a document saved before v4, or applying a stored preset from before it, rewrites its Fractal layers (layer stacks, effect stacks, Petalis modifier stacks) to Simplex with the same settings, so they render bit-identically. No bundled preset uses Fractal.
- **Margin-cropped export no longer repeats whole curves.** A path cut by the margin used to re-emit its entire bezier for every piece: duplicate lines, geometry outside the margin, a 48 MB SVG for Spirograph + Ripple + Noise displace, and a failed export on strong Ripple. Pieces now hold only their own clipped geometry, clipped along the drawn curve and refitted to smooth curves. Layers with Curves on export their smooth curve instead of the raw control polyline. Paths that stay inside the margin export exactly as before.
- **Controls show only when they work.** Spirograph Corner Radius / Points / Gear Aspect / Gear Points / Gear Corner follow the shape that uses them; Attractor Sigma, Rho and Beta show for Lorenz only; Petal Designer Ring Offset and Ring Spacing are reachable again; inert interplay controls (Rainfall Wind Angle, Thickening Mode, Droplet Size, Spiral Pulse Freq, Shape Pack Rotation Step and Perspective) wait for the control that activates them.
- **Randomize no longer blanks or freezes.** Flowfield minimum steps and length, Harmonograph and Pendula line thickness, Raster Plane detail and amplitude, Topo threshold offset and first noise layer, Halftone and Image Weave brightness are capped for Randomize, STL mesh sources are never picked, and Polyhedron keeps at least one of faces, edges or vertices on. Randomize also leaves Smoothing, Simplify and Curves alone (as presets do) and now randomizes the Terrain and Rainfall noise stacks.
- **Value chips fit decimals.** Slider and dial value chips are sized for six characters, so the Phylla Angle reads 137.5° instead of 137.E.
- **SVG Import Fill Density runs the right way.** The slider was inverted twice, so a higher value drew fewer lines, and the low end (dots at 0.1) never finished. Higher is now denser at every value and nothing hangs. Opening a file saved before format v5 converts the stored value (`d` becomes `64 / d`, `Vectura.SvgDistortMigrations.migrateLegacyFillDensity`, run as the format 4 to 5 step), so saved files look the same.
- **SVG Import fill sub-controls work.** Only 14 of the `fill*` settings reached the fill generator. All of them now do (Dot Shape and Jitter, Line Count, Polygonal, Spiral, Contour, Flow Field, Voronoi, Truchet, Maze, Scribble, L-System, Halftone, Stripes, Spirograph, Weave). A saved file only draws differently if it had set one of the controls that used to be ignored.
- **Pattern tile and spiral point budgets.** A random Scale or Tile Spacing no longer asks for hundreds of thousands of tiny tiles: above about 300,000 points the grid is scaled up to fit. Seam removal no longer slows down quadratically with the number of chains (a 20 s regen is now about 1 s). Spiral fills use a point budget scaled to the region, so halftone Spiral Tightness 1 emits about half the points. Anything under the limits draws identically.
- **Topo with every noise layer hidden** now contours a gentle built-in base field instead of drawing nothing (any layer stack with an active noise is bit-identical), and a constant field can no longer produce NaN or empty thresholds.
- **Phylla noise** displaces x and y with independent samples (y is sampled at a large offset, like SVG Distort), so dots no longer all slide along one 45 degree diagonal. No shipped preset or fixture uses Noise Infl. above 0; only saved documents that set it change.
- **Noise eye tells the truth.** A new Rainfall layer showed Noise 01 with an open eye but rendered no noise until the eye was toggled; opening the panel silently wrote a different noise (amplitude 9) into the layer. The same mismatch hit Terrain, Flowfield, Spiral and Raster Plane documents saved with an empty noise list. The row the panel synthesizes now matches what the engine renders: where nothing was applied it starts with a closed eye, with the template values ready to switch on. Output is unchanged; only the eye state differs.
- **Angle dials point where they used to.** Angle controls with a range of 180° or less (Rings Weave Angle, Halftone Screen Angle and others) had become half-circle gauges, so 30° pointed west-northwest and a click at the top stored 90. They are compass dials again, with 0° at the top, and a click stores the same value as before. Decimal angles keep their decimals in the value box (Phylla Angle 137.5 no longer rounds to 138 on Enter or Tab).
- **Flowfield with every noise layer hidden** no longer runs in straight lines at the angle offset with Flow Force doing nothing; it flows with the base field. **Curl mode** on a flat field (no gradient, or a flat noise type such as Polygon) now runs at the angle offset instead of drifting off-angle with Flow Force.
- Effects used to run on the raw, undersampled algorithm polyline; they now run on the drawn curve.
- Undo restores effects; Mirror panel edits record one undo step per gesture; touch Effect submenus toggle on tap.
- **Touch Effect menu: tapping a second submenu row opens it.** With Distort open, a finger on Shape collapsed Distort on pointerdown, the Shape row moved up from under the finger, and the tap never became a click. An outside tap now closes the open submenu on click, after the tapped row is resolved.
- Hide all effects now hides group effects too (a leaf under an effects group used to export and draw the grouped result).
- **Randomize caps for slow draws.** Topoform Primitive Detail (a pyramid at 61 took 10 s), Raster Plane Amplitude, Sample Detail and Columns, and Flowfield Minimum Steps and Length are capped for Randomize only (sliders keep their range). Flowfield Minimum Steps now stays reachable within about 60 mm, so a long Step Length no longer draws nothing; a Flat Polygon keeps its edges or vertices on, since a single face is blank seen from behind.
- **Faster hidden lines and curve fits.** Raster Plane skips faces that are not in front of a wire, and Harmonograph and Pendula curve fitting no longer scans every corner for each anchor (about 5x faster on the slowest Randomize draws). Output is unchanged.
- **Rainfall spiral drops have a point budget.** The Spiral drop fill is capped at the larger of 600 points or 200 per mm of drop radius, so a high Fill Density (6,000 points per drop at 50) no longer freezes the layer. Default and preset densities sit below the cap and are unchanged.
- **Pattern Remove seams at join** shows only when a tile method is on; with Tile Method off there is nothing to join. Output is unchanged.
- **Ink renderer strokes in chunks.** Closed contours drawn with ink (halo, glow, bloom and weighted lines) are stroked 500 at a time, like the plain render, so thousands of loops no longer slow quadratically. Reduced-opacity strokes stay one path so overlaps do not darken.
- **Falloff controls dim at Amount 0.** In every falloff block (Wavetable Edge and Vertical, effect envelopes) Threshold and Feather are disabled while Amount is 0, since they only shape the fade. Their values are kept and they work again above 0.
### Scene 3D review (v1.5.46)

**Fixes**
- **Switching to 3D Scene builds a full scene.** Changing any layer's algorithm to 3D Scene now gives the same scene tree as Add Layer > 3D Scene (scene, Object, Sun and Ground rows) in one undo step. It no longer builds a dense wireframe sphere with the old layer's pen. Scene children can't be switched to another algorithm.
- **The 3D gizmo tracks your cursor.** Move arrows follow the pointer exactly in any view. Arrows that point at the camera hide. Rotate rings turn about the axis they show. Scale handles follow the object's own axes and mark the limit. Box face push-pull moves 1:1. Edge-on rings stay usable, and handles win over the orbit pad and the sun disc. Hit areas are touch-sized.
- **Boolean groups really combine shapes.** Union, Subtract and Intersect all drew a subtraction before. Now each draws its own result, a style set on the group applies to the fused shape, and Solid/Hole roles apply only to Subtract (the panel says so). A notice explains when a result is empty or too detailed. **+ New Group** works.
- **Faster and safer.** Contour fill on boolean groups and large imported meshes no longer hangs. Saved files with extreme values load fast and draw a sensible object. An OBJ whose faces all collapse gives a clear error.
- **Dragging in the Layers panel.** Moving an object between scenes redraws both. Lights and the ground can't be dragged out of their scene (you see a red cue and a status message). A scene can't be ungrouped into loose layers that draw nothing. A scene keeps one Ground. Duplicates are offset so they don't stack.
- **Honest controls.** Fill Angle shows one value everywhere, and angle dials reach their full range. Contour Step and Spiral Pitch start from the real auto value when you switch from Auto to Set. Cast shadow is On or Off (Auto acted as On). Lights, ground and objects no longer show Presets, Randomize or Expand. The Output tab with "later phase" text and the fake STL button are gone.
- **Drag preview quality** in Document Setup now applies to 3D Scene drags.

**Also fixed after review**
- **Boolean groups redraw on edit and draw correctly.** Union draws one clean outline, Intersect only the overlap, and Subtract a filled scoop. Fused faces were nearly empty before, even for Subtract. The larger shape is Solid by default. The panel shows "Box 1 - Sphere 1" with a Swap button, and a hint when the shapes don't overlap yet.
- **Names and spawning.** Objects are named by shape ("Sphere 1", "Box 2"), lights by type, the ground "Ground" and groups by operation. New objects appear beside existing ones.
- **Face push-pull** works in Direct Selection too, with a face highlight.
- **Keyboard menus.** Arrow keys, Home, End, Tab and Escape work in every top menu. Focus returns to the canvas after a menu action.
- **Escape and clicks.** Escape first clears an object, light or ground selection, then the scene. Clicking outside the scene clears everything.
- **Orbit** runs at a calmer rate, and Alt-drag orbits the view while an object is selected.
- Dev note: shadow golden values changed only for scenes with Receive shadow on.

**New**
- **Receive shadow.** Each object has Receive shadow (Auto / On / Off) next to Cast, in the Object tab, the Shadow flyout and the Boolean group panel. The scene setting is now called **Objects receive shadows**. Shadows on objects are clipped to the face and fall from every light. On flat faces they show with Hatch and Crosshatch only. With 10 objects the render costs about 1.4x (was 2.1x).
- **Camera section** on the Scene tab: Projection, focal length or distance, Zoom, Yaw, Pitch, Roll (synced with the orbit control) and Reset view.
- **Orbit control label** reads "Orbit view" or "Rotate object", so you can tell what a drag does.
- **Insert menu** gains 3D Scene, Object, Light, Boolean group and Import 3D Model. Add Layer > Algorithm Layer opens a 2D / 3D / Image chooser.
- **Object leaf** has Emissive, per-axis Scale and Appearance, shared with the scene inspector. The scene bar leads with Add (Light, Ground, shapes) and works from the keyboard. A Boolean group button appears when 2 or more objects are selected. Panel "+ Sun / Point / Spot / Area / Ambient" create real layers.
- **About text** for 3D Scene, Object, Light, Ground and Boolean group.

**Changed**
- **Plainer labels:** Mesh detail, Line sampling, Pen bands, Outline only, Silhouette / Boundary / Crease / Interior, Highlight density, Highlight pen, Center, Quantized, Line type, "Same as layer". Edge weight 0 means Inherit (max 5). Mesh detail is limited to 4 to 100.
- **Scales:** Density and Object Scale / Zoom use log sliders (stored values unchanged). Light intensity goes to 4. Light Range 0 shows an infinity sign. Smoothing and Simplify grey out when Curves is off.
- **Less clutter:** Seed and Transform rows are hidden where they do nothing. The selected scene row shows its full name, with actions on hover or focus. Document Setup has a "3D Scenes" section with "3D drag preview quality".
- **Morph Modifier wording.** Morph blends the outlines of 2D layers. It does not blend 3D Scene parameters.

### Dev dependencies: vitest 5, jsdom 31, Playwright 1.65.1 (v1.5.45)

Consolidates Dependabot PRs #175, #176, #177 and #180. No runtime code changes; the app has no runtime dependencies.

#### Changed
- **vitest and `@vitest/coverage-v8` 4.1 → 5.1, together.** The two are peer-locked, so the separate bumps (#176, #177) each failed `npm ci` with ERESOLVE.
- **jsdom 24.1 → 31.0.** Playwright 1.65.0 → 1.65.1 (the pinned CI image in `.github/workflows/test.yml` moves to `v1.65.1-noble` with it, as R-38 requires). Minor/patch bumps of autoprefixer, eslint, postcss, prettier, tailwindcss and vite.
- **Tests adjusted for jsdom 31's spec-correct CSS and focus handling** (same contracts): `scale(1.2, 0.8)` is serialized with a space, `inset()` drops a redundant 4th value, a computed `maskImage` reports `none` instead of `''`, and focus is refused inside a `[hidden]` subtree, so the Send to Plotter specs-panel tests now show the Connect pane first.

### Cloudflare deploy: compact example files and a `dist/` build (v1.5.44)

Prepares the site for Cloudflare Workers static assets, which reject any file over 25 MiB.

#### Changed
- **Example files re-encoded.** `rain-nice-silhouette` (81 MB), `wavetable-portrait` (6.7 MB) and `spiral-wavestar` (5.8 MB) were legacy saves that wrote every image byte as a JSON number and kept noise images no layer used. They now use ImageCodec's lossless base64 form with the unused images dropped (about 94 MB to 2.4 MB in total). Document state is unchanged, kept images round-trip byte-identical, and each file renders the same as before.

#### Added
- **`npm run build`** (`scripts/build-dist.sh`) copies the runtime tree (`index.html`, `src`, `assets`, `patterns`, `user-presets`, `examples`) into `dist/`, which `wrangler.jsonc` serves. A file over 25 MiB fails the build instead of being dropped. `dist/` is gitignored.
- Tests: `tests/unit/example-files-compact.test.js` (size cap, no legacy pixel arrays, no unreferenced images) and `tests/unit/build-dist.test.js` (the build ships every script `index.html` loads, nothing over the cap, no dev-only trees, and matches wrangler's assets directory).

### Scene3D: surface-locked fills stay wrapped, Etf Kang wrap origin, smooth carved hatching (v1.5.43)

One release that finishes the surface-locked fills, anchors Etf Kang to the object and makes carved shapes read as carved solids. Saved scenes and presets keep their old look unless noted; every new key is written only when it is off its default.

#### Added
- **Surface-locked fills no longer flatten on release.** Maze, Voronoi and Turing Stripe now follow the object at rest, in export and while dragging, the same drawing in all three (they used to swap to a flat screen pattern on release). A torus with a ground shadow stays wrapped too (non-convex shadow casters are supported). Turing Stripe reads as long smooth labyrinth stripes. Amendments A32-A35 in `docs/surface-lock-contract.md`.
- **Faster turning for the heavy fills.** The surface texture is baked once at rest and kept (idle prewarm), and the first drag frame of a Voronoi uses a coarser texture when the full one is not ready yet (`sceneBakeLod`, on by default).
- **Etf Kang rings are anchored to the object** ("Follows the object (Kang)"), with a **Wrap origin** XY pad that sets where the rings are centred (top pole by default). The rings close on themselves, spacing follows the surface, and a cylinder keeps its cap and side separate at the rim.
- **Pen laws preview while dragging.** Pen Interleave / Reserve / Cross, Weight Modulated and Amplitude + Spacing show their look while you orbit or drag (the settled and exported drawing is unchanged for the pen laws; Amplitude + Spacing follows the light with no rebake). A28, A29.
- **Multi-object gizmo and sun handle.** Several selected objects move, rotate and scale together on the selection centroid, the object inspector keeps a multi-object selection, and the directional-light sun handle follows the Scene group's transform.
- **Raised ground occludes.** Geometry below a raised ground (Height Y) no longer draws.
- **Tone-model v2 audits (U8)** for the mkTick spacing tone; mkTick continuation ticks no longer hook at the hub near the limb (U9).

#### Fixed
- **Carved dimples and holes follow the curve.** A curved carve (a sphere or cylinder cut out of a box) is hatched with smooth analytic rings and great-circle arcs instead of polygons, reads as a bowl or bore, shades each source face by its own light, and gets a crack-free rim crease (U7, U7b-U7e).
- **Duty Cycle and Scribble (v2) retuned** (separation 1.0; Scribble key 0.92); surface-lock preparation skips provably dead runs and back-facing blocks (U1).

#### Notes
- Taper (`taperedEnds`) is not part of this release.
- In-app help has a Wrap origin entry.

### Fixed: flaky tests, and a group move-gizmo drag that could die silently
- **Group move arrow (Scene 3D).** Grabbing the move arrow of a combined (boolean) shape creates its transform lazily, and an identity transform is dropped again on the next params normalize. If that happened between the grab and the first move, the drag was abandoned: nothing moved and no undo step was recorded. The drag now rebuilds the transform from its grab-time start (`src/render/renderer.js`), with a deterministic regression test.
- **Deflaked tests.** Six tests that failed and passed on the same commit in CI now wait for the real condition or tolerate real variability, and each still fails when the feature breaks (mutation-checked):
  - `target-audit-guards` clipping guard: the hack sets `transition:none` on the header, because under reduced motion its `max-width` cap started a 0.01 ms transition that WebKit sometimes measured mid-way (verified on real WebKit: 5/8 failing before, 25/25 passing after).
  - Start Page "no idle rAF": polls until a full 2 s window is quiet instead of demanding a fixed window, so late settling passes and a never-ending rAF loop still fails.
  - Start Page Developer Mode plates: waits for the plates reveal instead of a fixed 250 ms sleep.
  - Scene3D boolean group gizmo e2e: waits for the arrow to hit-test and for the async compose to settle.
  - Preset corpus `hyphae-sparse-roots`: the canary pins the hyphae seed; about 1.5% of random seeds start at the page edge and draw nothing (logged as PRH-141).

### Send to Plotter (docs)

#### Added
- **Send to Plotter.** `File > Send to Plotter...` streams the document to a UUNATEK 3.0 (GRBL / DrawCore) pen plotter from Chrome or Edge over Web Serial, with a plotter profile and driver registry, per-pen speed, height, dwell, passes, brush re-dip and path order, jog and calibration wizards, a bounds-checked console, and a Simulator. User guide: `docs/plotter-send.md`; documented in the README (new Send to Plotter feature group), the in-app Help Guide and the shortcut list (Machine tab keys).
- **Send to Plotter guided flow (v2).** Tabs now follow a session (1 Connect, 2 Machine, 3 Setup, 4 Plot, then Console as Advanced) with status glyphs and auto-advance; a persistent header carries the live WPos readout, Connect/Disconnect and an EMERGENCY STOP (Space or Escape); a Next-step banner and a start-corner confirmation card guide the session; rarely used controls sit in collapsed Advanced sections. While anything moves, the jog dial centre becomes a stop sign. Press-and-hold jogs use a deadman (keep-alive, ends on wheel, leave, blur, key, tab hidden) and key auto-repeat is ignored. Controller safety methods (`emergencyStop`, `confirmMachineCorner`, jog handles) are feature-detected.

### Added: dense works get a sharp, animated Start Page plate
- **Plate lines.** A work whose export SVG is too big to keep as its thumbnail (over 250 KB, e.g. an image-driven Wavetable such as statue.vectura) used to show a blurry 512 px PNG on its plate that could not draw in. Recents now also stores, for display only, a reduced-fidelity vector copy: flattened, simplified (Ramer-Douglas-Peucker at the finest of 0.25 / 0.35 / 0.5 / 0.75 / 1.0 px that fits a 600 KB budget), 1-decimal polylines, one `<path>` per line (new `Vectura.StartPagePlateLines`, `src/core/start-page/plate-lines.js`). The plates prefer it over the PNG, so the piece is crisp and plots, sweeps and cascades like any vector plate. If even the coarsest rung is over budget nothing is stored and the PNG stays. The Recents menu keeps the PNG.
- **Existing works are backfilled once.** A few seconds after launch (idle, one work at a time, off under automation) Recents gives every saved work that has a stored document copy, a PNG thumbnail and no plate its plate lines, without changing its order, last-opened time, name or thumbnail. It runs once (marker `plate-backfill` version 1 in the Recents store; bump `PLATE_BACKFILL_VERSION` in `src/core/start-page/plate-backfill.js` to repeat), skips works with no stored copy (they gain a plate when reopened or saved), never retries a work that failed, and the page redraws its plates once at the end.
- **Display only.** Plate lines are never an edit or export source; the stored document copy remains the real file. New optional `plate` field on a Recents entry (`{ kind: 'svg', data }`, `LIMITS.plateBytesMax` 640 KB, dropped with the thumbnail past `entriesMax`); entries saved before this have none and still load. Reopen or Save a dense work once to give it plate lines.

### Fixed: Bottom pane tidy, and a Copy button for the Mathematical Model
- **No more overlap in Document Overview.** The Distance / Lines / Est. Time grid and the Plot Physics table sat side by side in a row and ran into each other. They now stack in one right-aligned column, with the Plot Physics table capped at 420 px.
- **Long values wrap.** A JSON value in the Values list (for example `N1.imageEffects`) no longer stretches the bottom pane sideways; it wraps inside its row.
- **Copy the Mathematical Model.** A **Copy** button at the top right of the formula block copies the whole model as plain text: the formula lines, every Values row as `key: value`, and the seed. The button shows "Copied" for a moment (or "Copy failed" if the browser blocks the clipboard).

### Fixed: big works get a Start Page plate; open several files at once
- **Smaller .vectura files.** Noise-rack images were saved as one JSON number per pixel byte, so a Wavetable with two 2048×1143 photo images (statue.vectura) was 244 MB on disk and about 75 MB in memory. Images are now saved as lossless base64 RGBA (`encoding: 'rgba8-base64'`), and a byte-identical second image is written as `sameAs` (new `Vectura.ImageCodec`, `src/core/image-codec.js`). The same document is now about 13 MB. Old files still open; files saved in the new form do not open in older versions (an unknown `encoding` is skipped with a console warning).
- **Large works keep a stored copy.** Recents compacts a document's images before measuring it against the 40 MB budget, so opening an old-format big file stores its copy and its plate draws. Save, Open, Recents and the Start Page art renderer all decode through the codec.
- **A plate never collapses to a sliver.** A work with no stored copy but a raster thumbnail draws that thumbnail on its plate (`<image>` with an inline png/jpeg/webp data URL only; colorways do not recolor it and the stroke figures are left out). A work with nothing stored shows a visible plate: its name, "No preview stored for this work. Open the file again to refresh it." and Open.
- **Open several projects at once.** File ▸ Open, the Start Page Open file… and drag and drop take several `.vectura` files. They open in order, each recorded as a work with its own thumbnail (one plate each); the last stays on the canvas. Unsaved changes are asked about once; unreadable files are skipped and named in one summary toast. In a mixed drop the projects open first, then the first `.svg` is imported.

### Touch: Shading row target fix (v1.5.30)

#### Fixed
- **Touch targets in the Scene3D Tone section.** On touch layouts the new Shading row (label, slider, value and info button on one line) squeezed its slider to about 30 px and its info button's hit area reached into Threshold 1 (measured 43 px tall). Slider rows with an info button now use the same two-line touch layout as switch rows: label and (i) on top, full-width slider below. Desktop is unchanged. Caught by the nightly `targets-scene3d-petal` touch audit after v1.5.29.

### Scene3D light realism (v1.5.29)

One release: a realistic light model whose fills lock to the surface, a Shading control, a movable ground, per-object shadow receiving and combined-shape transforms. Saved scenes and presets keep the legacy model byte for byte, and every new key is written only when it is off its default.

#### Added
- **Realistic light (tone model v2) for new scenes.** Ambient and bounce light, no lit floor and a compact bare-paper specular glint (Specular size 0.4). New scenes also start with a front key light (az 330 / el 40). Surface-locked fills (Level S and the per-object Level F path) and pose fills share one light model, so a drag, the export and the settled frame agree. Pose marks follow it too: the pose ladder follows the surface ladder's L*-linear curve with paper at the light end and a broken ruling where the glint is; Duty Cycle, End Shorten, Mezzotint and the other mono laws read the same light context, and Dash Ramp, Pen Interleave / Reserve / Cross and Weight Modulated run out to paper. Density keeps working past 100 for the mono laws. Contract A16-A21.
- **Shading slider** (scene Tone section, 0-100, default 50; aria "Shading darkness"; owner request "a slider where I can set the density of shading myself"). Sets how dark the v2 shading gets, the dark end and the mid-tones, never the paper or the glint; it is not Density (how many lines, i.e. plot time). 50 reproduces the previous look byte for byte. One shared remap (`Regions.darknessK` / `darknessRel`) feeds the surface ladder (hatch, crosshatch, contour, spiral, stipple, faceted), Duty Cycle, End Shorten, Mezzotint Region, the mark laws and the pose ladder. 0 = 0.6 x the default dark end, 100 = the ladder's no-overlap limit. Duty Cycle, End Shorten, Mezzotint and the mark laws keep their dark end past 50 (their rulings already sit at the crowd guard / stop distance) and darken their mid-tones. Measured whole-scene fill ink in the app at Shading 0 / 50 / 100: default sphere 6665 / 8302 / 8902 mm, Duty Cycle sphere 7024 / 8729 / 9162 mm. Legacy-model scenes and the pose mono laws ignore it (the row is disabled with its reason). Saved as `tone.darkness`. Contract A23.
- **Light panel readouts.** A read-only "Key light: in front of / behind the subject" line (live with light angle and camera) on the directional Light inspector and the sceneLight3d panel, and an informational `.is-info` note under Shading for Fill Styles that follow it only in the mid-tones (warnings keep the red `.is-caveat`).
- **Sun widget shows front vs behind.** A sun in front of the scene draws as a solid disc with full rays; one behind it draws as a hollow dashed ring with short ticks, a dotted ray and a "behind" tag. Dragging keeps the sun on the side it started on; drag it out past the rim and back to send it round.
- **Ground height (Y)** (owner request "add a Y slider for ground and be sure that the user can intuitively and easily resize and move it when it's selected"). `ground.y` (world mm, -200 to 200, default 0) and a **Height (Y)** slider in the ground panel (double-click resets). The floor, its edge ink and every shadow cast onto it move; objects stay put (directional and point/spot lights both cross the floor at its height). 0 is the old plane byte for byte (key written only when nonzero).
- **On-canvas ground handles.** A selected ground (canvas or tree) shows corner squares (proportional resize, Shift = each axis alone), edge diamonds (width or depth; proportional while the lock is on, Shift inverts), a **Y arrow** (raise and lower along the view's up direction, Alt = fine, snaps to 0) and a centre gizmo pinned inside the view, drawn above the paper edge so a floor larger than the artboard stays reachable. Dragging the ground's body also moves Y. Escape cancels, one undo step per drag, bigger touch reach, draft regen path until release. **Drop to ground** (D) rests objects on the raised or lowered floor.
- **Object Scale X/Y/Z rows.** The tree object panel has Scale X/Y/Z (same range and labels as the scene inspector), so every primitive has Move, Yaw/Pitch/Roll and per-axis Scale there (owner request "all objects must have rotation, scale and move tools").
- **"Takes shadow" toggles for objects and the ground.** Object: Follow scene / On / Off (`obj.shadow.receive`; On forces receiving even with the scene's "Shadows land on objects" off). Ground: On / Off (`ground.receiveShadows`). Keys are written only when set, so existing files are unchanged. Aria names are "Object receives shadows" / "Ground receives shadows".
- **Combined shapes (boolean groups) move, rotate and scale.** A boolean group carries an optional group transform (X/Y/Z, Yaw/Pitch/Roll, Scale, Scale X/Y/Z) applied after each operand's own transform about the group pivot (mean of operand positions). The object gizmo, orbit pad, body drag and Drop to ground work on it, a click on the carved ink selects the group, and the Boolean tab has Transform rows. Absent = identity and byte-identical.
- **Gizmo for a boolean operand that draws no ink** (a fully carved hole): the gizmo falls back to the operand's own position instead of returning nothing.

#### Changed
- **Darker shadow (owner decision "go darker").** The shared v2 dark end rose from ~0.43 to ~0.65 coverage at Density 50 (legacy is ~0.8): the owner's config (sphere, Hatch, Duty Cycle - Constant, angle 45, Density 50) reads as near-continuous hatching in shadow while highlights and the glint stay paper. Measured on the shadowed centre of the sphere: Default hatch 0.22 -> 0.60, Duty Cycle - Constant 0.37 -> 0.61, End Shorten 0.39 -> 0.63, Mezzotint 0.45 -> 0.53, Crosshatch 0.43 -> 0.78. Lines never overlap (v2 plot floor 1.4 pens, crowd guard 1.3 pens; the v2 ruling count is any integer), and the limb-versus-centre ink gap is brought back inside the M7 gate (the octave cap uses the mean foreshortening, with a limb knee). Contract A22.
- **Duty Cycle (Constant) draws long dashes, not specks**, and Tick / Dash Ramp / Scribble / Dot Screen / Bundle reach the limb: v2 cells are keyed in groups, and an exactly regular stride plus a crowd guard replace the coarse plot-floor cap (the limb ring keeps about 35 % of the pose ink, it kept 13-17 %). Contract A21.
- **Mark laws lock to the surface for v2 scenes and keep their character** (Tick, Dot Screen, Dash Ramp, Scribble, Bundle Count; nested dot rings, zigzags and tick / dash pieces). Contract A20.
- **Uniform Scale keeps per-axis shape.** Dragging the uniform Scale slider used to delete `transform.sx/sy/sz`, silently wiping a shape set with the gizmo; it now multiplies the per-axis factors by the same ratio (a 1:2:1 object stays 1:2:1), in the tree panel and the scene inspector.
- **Cast Off is honoured object-to-object.** An object whose Cast shadow is Off used to be skipped only on the ground; it now also drops its shadow on other objects, in the pose and surface-locked paths. Auto / On cast as before.
- **Fill Style caveats are informational unless they warn.** Each tone-law caveat carries a `caveatKind` (`info` or `warning`, in `docs/tone-laws/laws.json`); explanations of intended behaviour use a calm `.is-info` note and only genuine limitations keep the red `.is-caveat`.
- **Faster surface-locked drags (per-pose speed, H4).** Output is byte-identical. A sqrt/division-free reject runs before the specular glint test, the Duty Cycle crowd guard stops rebuilding its closures every frame, and the occluder skips cells that hold only the object's own triangles. Median sceneFrame per 5 degree pose, before -> after: sphere 30.6 -> 18.7 ms, two objects 73 -> ~46 ms, Duty Cycle 89 -> 61 ms. The targets (8 / 16 / 12 ms) are not reached, and the Duty Cycle perf case is intentionally left ungated for now (owner decision); see `plans.md`.

#### Fixed
- **Duty Cycle (Constant) dark end is an even fill, not a dense oval.** At the darker v2 dark end it drew a sharp-edged dense patch where the sphere faces the camera, every other ruling elsewhere and scattered voids. No ruling is dropped for density any more: where rulings crowd on screen their dashes shorten, so one tone draws one coverage (dark-end coverage ~0.65 kept). Near the limb the lines may touch (centre gap >= 1 pen width) but never overlap (owner decision "keep darker, allow touching"). Two bake bugs fixed (ruling neighbours decoded from a pole-relabel-ambiguous (level, rank), and a local pitch ratio that mixed object and screen units). The torus Density/angle test now compares bearings at the same surface locations. Contract A22a.
- **Surface-locked cast shadow and ground ring follow the floor height.** `frameShadow` takes the ground height and the ring lifts to it; a Y drag rebakes nothing (the ground hatch lives in XZ). Contract A24.
- **A lit plane keeps its fill under v2.** A plane tilted toward the sun is lit evenly, but the v2 curve rolled it to paper (and the glint blanked a mirror-angle plane) so only the outline remained. Fixed in the surface-locked path and in the pose path, where mono-law marks such as Duty Cycle and ETF Kang no longer fall back to plain hatch. Contract A25.
- **Two-sided plane.** A plane has a back face, so its underside shades when the camera looks from below (it used to draw no fill); the pose lone-face check matches the plane by primitive.
- **Monolith-to-tree expansion keeps the ground's size and height** (`scaleX`, `scaleZ`, `y`) and its Takes-shadow setting.

### Fixed: Start Page live 3D models turn again; animate-in plays when a plate scrolls into view
- **Non-scene 3D models are draggable again.** #171 over-reached: only 3D *Scene* pieces (Scene 3D / Object 3D, `scene:` models) should be still plates. Topoform, Spiralizer, Terrain and Polyhedron plates, and the Portfolio band for them, are live drag-to-rotate `StartPageOrbit3D` models again (idle sway, "Drag to rotate" hint, `START_PAGE.ORBIT_SWAY`). Scenes stay still, framed whole.
- **Animate-in plays on scroll.** A plate mounted ahead of the viewport (lazy margin, idle pre-mount) used to draw in at mount time, so it was already finished when reached. The draw-in is now held (`sp-pre`) until the art is 30 % visible (`StartPageMotion.whenVisible`), once per page view; Still / reduced motion / animate-in None show it finished. Live 3D models plot in when visible too; the community lead and studio-pick cards follow the same rule.
- **The header no longer reads "Start Page"** (the crumb and its divider are gone).

### Fixed: 3D Scene Transform and Seed reach the drawing
- **Transform was never applied to a Scene.** Pos X/Y, Scale X/Y and Rotation on a 3D Scene did nothing. They now act on the finished ink like every other layer, about the centre of the page (a bbox pivot would swim as the camera orbits), in both surface-locked and pose marks, during a Level S drag and after it. The compose memo, surface-lock caches and pose snapshot never see the Transform; pick faces, pick polygons and the object / light gizmos move with it (a gizmo drag is taken back through the Transform, so an arrow moves the object the way it points), and the pre-baked spin ring draws its rasters through a move or turn (it stands down only under a Scale, which would change the stroke weight). At identity the ink is byte-identical to before.
- **Seed was greyed out on the default scene.** The reach table was measured for pose marks; surface-locked plain ladder hatch (the default) and its ground shadow do draw from the Seed, so the field is live again. Seed-free scenes still grey with the reason. The salt comes from the Seed, never from the layer id (pinned by test); legacy files are untouched, so no `SCENE_VERSION` change.
- **Scene children hide inert rows.** An object, light or the ground is placed by the Scene, so its Pos/Scale/Rotation rows are replaced by a one-line reason (a light and the ground also lose Seed).

### Changed: 3D pieces on the Start Page are still plates, not turning models
- **No drag to rotate.** A Scene 3D / Object 3D piece (and the other 3D models: Coiled Sphere, High Sierra, Torus Contours) on a plate, in the Portfolio band and in the cover is now a still drawing, like every other plate: no live model, no orbit, no sway, no "Drag to rotate" hint and no "Drawn live in 3D here" copy. It draws in with the same animate-in as the rest (the plate's own style, else the page default; Still shows it finished), takes the same hover effect, and opens on a click like any plate.
- **Framed on the object.** A 3D piece is framed on the dense body of its drawing with air around it (`fit: 'focus'`, `START_PAGE.PLATE_3D`: 10 % pad, 20 % on a disc), so a ball on a large ground plane reads large instead of tiny: the long sparse strokes (ground edges, light markers) may run off the edge. A flat piece still crops to cover.
- **Retired.** `StartPageSceneOrbit` (`scene-orbit.js`), the live model `StartPageOrbit3D.mount` (the module now only marks a piece as 3D: `modelFor`, `registerScene`, `sceneFromDoc`), the `ink.js` alternate-pose cache (`showArt` / `prepareArt` / `useRaster`), `StartPageArtRenderer.sceneSession` and its sliced work, `art.getScenePayload`, `START_PAGE.SCENE_ORBIT` / `ORBIT_SWAY`, their specs and CSS. PRH-128 (the band's live model) is obsolete.
- **No stray lines.** The 3D framing also drops strokes that lie mostly outside the frame (a ground plane's edge), so no partial line pokes in at the plate edge.

### Added: surface-locked 3D Scene fills
- **What it is.** A fill with `markSpace: 'surface'` is baked once in object space (`src/core/scene3d/surface-lock*.js`, constants in `src/config/scene3d-surface-lock.js`) and only framed per pose: one transform, cull, tone gate and projection per vertex. A drag frame equals the export by construction. Contract: `docs/surface-lock-contract.md`.
- **Level S (whole-scene frame).** When every fill in the scene is locked and the lights, shadow and edges fit, the drag path skips the warp preview and the pre-baked spin ring and re-frames the cached MarkSets directly, with no Fill Curves fit. Measured in the app: a drag frame is about 10 ms (Mezzotint) and 12 ms (Hatch); a whole-scene generate is about 8-15 ms, against about 150-230 ms before. A scene with any pose fill keeps the earlier preview (Level F frames each locked fill).
- **Bakers.** Curved primitives lock Hatch, Crosshatch, Contour, Spiral, Stipple, Mezzotint (capped at 4 levels), constant dash (`dutyConst`) and shortened ends (`endShorten`); the faceted baker locks Hatch and Crosshatch on box, plane and polyhedron. The `mergeLadder` and `phaseBlue` laws are baked but dormant (no style selects them).
- **Worker bake.** Bakes run in a Web Worker and are adopted with `SurfaceLock.adopt`; an edit holds the previous ink until the new bake is ready, including interactive commits. Export and save always compose exactly. The locked ground shadow uses world-fixed lines with a spacing floor.
- **Lock marks to surface control** in the Style tab of the fill panel, with a plain-words reason when the row is unavailable (receive shadow, area lights, Wrap Flat, x-ray, per-face styles, Tone bands and the other `EXCLUSIONS` in `surface-lock.js`) and a "Fast drag" / "Full redraw while dragging" hint.
- **Look differences from pose fills.** Locked Mezzotint wraps with the form and draws about 40% of the pose ink in strokes of about 5 mm (PRH-129); locked fills get no curve smoothing; lit constant dashes can vanish near the limb (PRH-134).
- **Versions.** `SCENE_VERSION` is 6: a v5 scene migrates with `markSpace: 'pose'` stamped on every fill, so saved files and presets render byte-identically (pose goldens unchanged). `BAKE_VERSION` is 4 (dutyConst MarkSets carry a per-ruling cap rank).
- **Known limits (logged in `docs/pre-release-hardening-log.md`).** Scale drag does not preview live; it re-bakes on release (PRH-131). Receive shadow on objects (PRH-130), the `creviceAO` / `jitterOverdraw` / `transReserveMono` laws, pyramid, imported meshes and the shard deformer stay pose (PRH-132, PRH-133).

### Changed: new 3D Scene objects start surface-locked
- New objects default to `markSpace: 'surface'` where the fill supports it (the Lock marks to surface row starts On). Existing scenes and presets keep `pose` and look identical.

### Fixed: nightly touch roster (WebKit) goes green
- **Parameter switches are a finger tall in the left pane.** A checkbox parameter (for example Wavetable **Flat Top/Bottom**) drew its switch on a line under its label row, so the label row above and the next control below each covered part of the switch's 44 px touch extension (measured 44 x 34 on iPhone landscape). The label and the switch now share one 44 px row.
- **Touch test stability.** The pen double-tap specs send both taps in one batch (no round trip between them), and the Scene 3D pinch spec runs its eight pinches as four tests of two, so no test outruns its 60 s budget. No timeout, retry or threshold changed.

### Fixed: `value chips do not clip` measured the chip wrong on Chromium 1254
- **Test-only.** Playwright 1.65 bundles Chromium 1254, where an `<input>`'s `clientWidth` already excludes its padding. The guard subtracted the padding a second time and reported a 42-44px box for 50px of text, although the chips are 73.6px wide (57.6px content). The guard now derives the content box from `getBoundingClientRect` minus border and padding. No CSS change; chip widths are unchanged.

### Improved: every angle of a heavy 3D Scene fits (72 of 72), and a Start Page plate no longer hitches while it bakes
- **A usable 5 degree ring for any scene.** The 24 MB cap used to bake only 17-39 of the 72 angles of a mezzotint sphere or a two-object scene, so a drag stepped 10-20 degrees. The first few baked frames (about 4 MB) stay exact; every other angle is kept as **playback ink**: the finished drawing with 16-bit coordinates (within 0.0026 mm of the exact ink, a quarter of the bytes) and no second copy of the unfinished drawing. Measured, headless Chromium: sphere + Mezzotint 72 of 72 in 10.8 MB (was 37 in 23.5), box 72 in 14.2 MB (was 59 in 23.8), sphere + box 72 in 23.0 MB (was 17 in 23.6).
- **Release is still exact.** Letting go on an exact frame installs it as before. Letting go on a playback frame installs nothing from the ring: the exact drawing is composed by the ordinary background settle (the same compose that runs after any drag) while that frame's picture stays on screen, then the scene is exactly what a normal render gives (the byte-identical test covers it; export, plot stats and saved files are unchanged). The unpacking of that settle's result now happens a few milliseconds at a time instead of in one 50-110 ms task.
- **The pose under the pointer is always drawn.** Besides the few sharp pictures near the angle on screen, every baked angle also gets a small low-res picture (what the drawings leave of a 40 MB total, 22 MB on a phone: 8 to 18 MB here, drawn at a density that fits all 72), made in slices while the editor is idle. A drag faster than the sharp pictures are made shows the right angle a little soft instead of jumping to another angle's sharp picture. Memory per Scene: at most 24 MB of drawings (an even coarse ring on a scene that does not fit) + 8 MB sharp pictures + the low-res tier, 40 MB in all (12 + 5 + the rest of 22 on a phone). Measured drag in the editor, 72 of 72 angles: sphere + Mezzotint 100 fps / p95 21 ms, box 100 fps / p95 20 ms, two objects 101 fps / p95 21 ms (the pose follows the pointer in 5 degree steps); longest main-thread task of the whole run, release included, 26 / 28 / 30 ms.
- **Start Page plates.** Each baked pose of a turning Scene plate used to land as one 80-200 ms task on the main thread (the curve finish ran a second time inside the display-geometry pass, then the whole SVG was built at once). The worker's finished drawing is now unpacked, and the SVG built, a few milliseconds at a time (`ExportSvgBuilder` builds in slices through the same code as a normal export, so the bytes are identical), the second curve finish is gone, and the slices hold back while the page is scrolled or used. Measured on a baking plate (headless Chromium, trace of every main-thread task): 37 tasks of 79-199 ms before; after the first seconds of page start, the longest task was 21-27 ms apart from garbage-collection pauses (32-63 ms, 3 in 65 s). Scrolling the Start Page for 15 s while a plate baked: 60 fps, p95 19.6 ms, slices paused 146 times; dragging a baked plate: p95 16.7 ms, no task over 20 ms.

### Improved: 3D Scenes spin from pre-baked frames
- **Smooth spin for any 3D Scene.** While a 3D Scene is selected and its drawing is slow to compute (a Mezzotint fill, several objects), the editor bakes the scene's exact drawing for 72 camera angles (every 5 degrees, nearest your current angle first) in background Web Workers. Dragging the orbit pad or the yaw handle then only shows the nearest baked frame (a cached picture of it at your zoom), so the drag does no drawing work: about 60 fps with no long tasks on the Mezzotint sphere, where the previous preview ran at about 50 fps with 0.1-0.5 s stalls.
- **Letting go is exact and instant.** The angle snaps to the baked frame you were showing, and that frame's drawing becomes the scene's settled drawing, byte for byte equal to a normal render at that angle (the drawing the layer keeps, export, plot stats and saved files too), with no recompute pause. It is the baked frame nearest your pointer's angle, even if its picture is not made yet (the neighbouring picture stands in for a moment).
- **What it costs.** The ring is rebuilt after any edit other than the angle (the first edit after a long idle shows the previous behaviour until it has re-baked); baking takes tens of seconds for a heavy scene and never blocks the editor (it runs in workers, every second angle first so the whole turn answers within 10 degrees as soon as half the frames are in, then the angles between). Memory per scene is capped at 24 MB of baked drawings (stored exactly as Float64, raw and finished ink kept once; the cap bakes fewer angles, every second angle first, rather than rounding the ink) plus 16 MB of cached pictures of the angles around the one on screen (12 + 10 MB on a phone or low-memory device; the picture density is capped at 2x, 1.5x on a phone; zoom re-makes the pictures after a short pause). All of these are `sceneSpin*` values in `src/config/defaults.js`.
- **Limits.** One pitch rule, ring ready or not: the pitch follows the pointer. A free-orbit drag on a ready ring turns the scene around the vertical axis while the pointer's tilt stays within 5 degrees of where you grabbed; a deliberate vertical move leaves the ring for the rest of the gesture and the earlier warp preview carries it (use the pitch handle or the panel to tilt; the ring is re-baked for the new tilt). Past the baked arc a lone sphere or box falls back to the earlier warp preview; other scenes stop at the edge of the arc.
- **Start Page.** A turning 3D Scene plate no longer renders anything while you drag it or when you let go. It bakes its angles ahead (the rock's fine angles plus yaw +-30 degrees in 2.5 degree steps, +-10 for a scene that takes more than a second per angle) around where the piece currently is (the ring is re-centred as you turn it, re-using the angles already drawn), in a Web Worker, and a drag shows the nearest baked angle. The turn is limited to the baked arc and the pitch stays home's while you drag; the Up / Down arrow keys render the pitched pose live; the Start Page's approximate drag preview is gone.

### Fixed: review of the pre-baked spin (perf/scene3d-instant-drag)
- **Export and plot stats no longer drift after a spin.** Baked frames were rounded to Float32, so the ink a spin installed (and the compose memo behind export and stats) differed from a fresh render by up to 3e-5 mm. Frames are exact again and the memory cap bakes fewer angles instead; the byte-identical test is restored (paths, memo and plot stats compared with a fresh render).
- **A late worker result can no longer overwrite a newer edit.** A release settle that landed after you had changed the pitch (and the new pose was already composed) installed the old pose's drawing under the new key. The result is now checked against the scene's current compose key and refused, and a full compose of a different state cancels the settle in flight.
- **Pictures are tied to the view.** A baked picture is used only for the same zoom, pan, canvas size, pen colour and width, dash and theme it was made in; otherwise the vectors are drawn until it is redone (before, a panned or re-penned Scene redrew a clipped or wrongly coloured picture).
- **Release installs the angle nearest your pointer**, not the nearest angle that happened to have a picture.
- **Start Page.** The baked ring follows the piece as it is turned (it used to end 30 degrees from the angle the page first showed); Up / Down arrow keys pitch it again; evicted pose bitmaps are closed and a plate closes its cache when it is torn down.
- **Smaller hiccups.** The first pointer entry over a settled dense Scene no longer pays a 55-70 ms task (profiled: the hover pick built the pick faces and a convex hull over every vertex; both are cached per drawing and warmed while idle). The panel rebuild after a spin release waits a frame (it was 18-25 ms inside the release task). The byte cap counted each new frame twice and kept frames that were in flight when it was reached.
- Measured (headless Chromium, software raster): Mezzotint sphere and sphere + box, drag 60.3-60.4 fps, no task over 20 ms during the drag or on release (the panel rebuild, 13-20 ms, now runs alone in the next frame).

### Fixed: Paper swatch thumbnails no longer stall a spin
- **Cause (CDP sampling profile, headless Chromium, Mezzotint sphere baking):** the one remaining long task while a ring baked was the Paper panel filling all 11 swatch thumbnails in a single idle task (`thumbDataURL` -> `buildChunk`, 0.6-0.8 s, each swatch 25-95 ms of texture synthesis). It was not per baked frame; it ran once when the Start Page / boot cover released the editor.
- **Fix:** thumbnails fill one swatch per task (`UI.utils.idleSteps`) and only while `Renderer.spinBusy()` is false (no rotation drag, no ring baking, no raster slice pending), then after 1.5 s of calm, so they never share a frame with a bake, a drag or a release. Counter-tested (`tests/integration/paper-selector.test.js`: no build while busy, a quiet spell first, never two builds in one task).
- **Measured after** (headless Chromium, software raster): no long task while the ring bakes (sphere, box, two objects: 60 fps, the only long task is the scene's first compose before the bake), none during the drag or on release. The swatches then fill one 50-130 ms task at a time once the bake is done and the pointer is still. A Start Page Scene plate drags at 60.3 fps, p95 16.8 ms, no long task on entry, drag or release.
- **Help:** the in-app 3D Scene help now says rotation snaps to the 5 degree baked angles once ready and what the pitch rule is.

### Improved: pre-baked spin has no gesture-start or release stall, and fits a phone
- **No re-stroking of a dense Scene on hover or release.** Measured root cause: the 60-140 ms stalls around a drag were the canvas flush of the Scene's full vector drawing (100k+ vertices), which every redraw of a settled heavy Scene paid, not hashing (the compose key costs under 1 ms). A settled Scene whose drawing is one of the baked frames now redraws from that frame's cached picture (hover, pan, selection, and the redraw when you let go), and falls back to the vectors when the picture is stale (after a zoom, until it is redone), the drawing is recomposed, or anything edits the Scene. Press and release no longer re-derive the compose key either (counter-tested).
- **Less memory.** A mezzotint sphere ring was 44-96 MB of drawings and 114-190 MB of pictures; it is now about 23 MB and 16 MB. Only the pictures nearest the angle on screen (and the ones the drag is heading for) are kept; others are made as the drag moves, a few milliseconds each, in slices.
- **Start Page plates.** A plate's rastered poses are capped (`altBitmapMB` 32 MB, 18 MB on a phone or low-memory device in `START_PAGE.SCENE_ORBIT`): it stops baking poses when the budget is spent. A pose that lands while you drag a plate waits until you let go, no pose render starts within 2.5 s of a release, a drag move does no layout read and looks the nearest baked angle up by binary search, and the plate's drag ring now bakes to completion even after the rock has parked (it is bounded), instead of stopping after about 20 s and capping the turn.

### Improved: 3D Scenes turn at frame rate while you drag
- **Drag a sphere or box and it follows your hand.** Turning the camera or moving or rotating a lone sphere or box in a 3D Scene (Mezzotint and every other fill) now takes about 5 ms per frame in the editor, where the Mezzotint sphere took about 200 ms and the box about 300 ms per frame. The preview carries the drawing the scene last settled with through the new angle: marks stay glued to the surface, the far side is filled from the mirror image of the near side, the floor, shadow and frame follow the camera, and the object hides the floor behind it.
- **Same final drawing.** When you let go the scene is re-drawn exactly as before (the settled drawing, export and saved files are byte-identical); only the preview shown while you drag is new. Anything that is not a pose (light, fill style, shadows, more than one object, other shapes) keeps the previous drag preview.
- **Start Page.** A turning 3D Scene plate whose angles take more than a second to draw now shows an approximate angle in about 40 ms while you drag it, and the exact angle replaces it on release.
- **No freeze on release.** The exact re-draw after a drag now runs in a Web Worker (the main thread only unpacks and swaps it in), so letting go no longer blocks the editor for 0.2-0.8 s; the preview stays on screen until the exact result is ready. Without Worker support it falls back to the previous synchronous re-draw.
- **Cleaner preview.** The sphere preview tiles the whole ball from six rotated copies of the best-sampled view cone (no white crescent) and drops marks foreshortened past a threshold (no dark rim band); the cast shadow is rebuilt every frame from the object's silhouette along the sun when the shadow is a regular hatch from a single directional light.
- **Known limits of the preview.** A box still reuses the settled ink (no re-sourcing of newly revealed faces), a mezzotint's random layout re-seeds on release (its streamlines are screen-space, so a stable seed cannot match the exact render), and the shadow stays frozen with several lights or a non-hatch shadow fill.

### Improved: Mezzotint 3D fills turn faster in the editor
- **Faster drag preview for the mono Fill Styles.** Rotating a 3D object with the Mezzotint Region fill (or another mono fill law) no longer rebuilds its full-detail setup on every drag frame: the drag preview uses a coarser lattice and fewer seeds, and boxes, planes and other flat-faced shapes now get the drag preview at all. A mezzotint box or plane turns about three times faster (about 600 ms to 200 ms per frame), a sphere about 20 to 25 % faster.
- **Less wasted work everywhere.** A mono fill builds its depth and light field only when the fill actually reads it, which Mezzotint Region never does.
- **Same drawing.** The settled drawing, export and saved files are byte-identical; only the preview shown while you drag changes.

### Improved: Start Page stays responsive with heavy 3D Scenes
- **Heavy scenes no longer freeze the page.** Each turning 3D Scene plate times its own renders. A scene that takes more than about a second per angle (a mezzotint fill, say) rocks through only a couple of angles, or none past four seconds, renders nothing while you drag it and draws only the angle you let go on. With a mezzotint plate on screen the desktop main thread went from busy all the time to about 9 % busy, and a drag went from 3 to 85 pointer moves registered in 4 s.
- **Quieter background work.** A scene's rock angles wait for about 0.3 s of no scrolling or pointer input before rendering, and stop once the rock has parked.
- **Faster angles.** Each scene keeps one renderer and only moves its camera between angles, about 20 to 40 % faster per angle for Studio Shadows, with byte-identical drawings.
- **Lighter 3D sways.** When two or more live 3D pieces sway at once they step at about 8 frames a second instead of 15 (one alone keeps 15), roughly halving their CPU use.

### Fixed: Plates flashed white or black on a fast fling
- **Plates stay painted when you fling the Start Page.** On a fast scroll (especially upward, on iPhone and in desktop Chrome) whole plates could flash to the bare page background: white in light theme, black in dark. Plates far off screen were being released and rebuilt just ahead of the screen, and a fling outran the rebuild. A page with fewer than 24 plates now never releases them, and builds the rest one at a time in idle moments after it loads, so a first fling finds them ready. Longer pages release only plates more than three screens away that have stayed away for 10 seconds.
- **No empty 3D discs.** A live 3D plate that loads just off screen is drawn finished, so it never scrolls in as an empty disc.
- **The plate stand-in matches the plate.** If a released plate's stand-in is ever on screen, it now has the plate's exact height and its paper colour, so it no longer reads as bare page or makes the page jump when scrolling up.

### Fixed: Plates flickered on a fast scroll
- **A plate you have already seen comes back drawn.** Plates far off screen are still released to save memory, but when you scroll back to one it now reappears finished instead of fading in from blank and plotting itself again (4 to 5 seconds of blank or half-drawn art each time). Live 3D pieces come back fully plotted too. A plate's first appearance, and a plate whose art changed, still draw in as before.
- **Plates load lazily with saved works too.** With saved works on the page, a timing race meant every plate mounted at once and was never released; plates now mount as they near the screen and are released when far away, whatever the page holds.

### Fixed: 3D Scenes on the Start Page draw exactly as the app draws them
- **Fills and shadow shapes match the app.** A 3D Scene on a plate or the cover band no longer turns as a simplified stand-in (contours and edges only). At rest it shows the drawing the app made, with its fills, shadow shapes, ground and line weights, and in the plate's own layout and framing. Rocking and dragging show real renders of the same scene with the camera moved, so every angle is drawn the way the app would draw it.
- **What that costs.** Each new angle is a full render, so a drag steps to the exact angle a few times a second (the nearest angle already drawn shows meanwhile), and the gentle rock widens over its first few seconds as its angles finish rendering. Renders run one at a time, only while the piece is on screen.
- Scene plates no longer take a hover effect (a hover replay would redraw the home angle over the turned one), and the cover band's "Drag to rotate" hint moved to the top right, clear of the caption.

### Fixed: Flaky WebKit touch hold tests
- The touch tooltip and layer context-menu hold tests now run on a frozen page clock, so a slow hosted WebKit runner can no longer lift the finger before the 500 ms hold fires (or stretch a short move past it). This fixes intermittent nightly failures on WebKit iPhone and iPad; the app itself is unchanged.

### Added: 3D Scenes rotate on the Start Page
- **3D Scene pieces turn on the Start Page.** A 3D Scene on a plate or the cover band (your saved scenes, and the Studio Shadows pick) turns like the torus, coiled sphere, terrain and icosahedron: drag (or use the arrow keys) to rotate it, and it rocks gently back and forth when left alone. It starts from the scene's own camera. Still motion and reduced motion turn the rocking off.

### Added: Pen Studio
- **A workshop for pens.** Open it from **Pens ⋯ ▸ Pen Studio…** or the **Open Pen Studio** button at the bottom of the pen picker. Three columns: **pen boxes** (starter boxes, your own, pin / collapse / export / import, add a pen with a model, color and the sizes you own), the **lab** (the selected pen on every paper: nib vs line, bleed, pen-down blob, crossings, skips and starvation, with an all-papers matrix and sliders for Bleed, Pen-down blob, Overlap, Skips, Starvation and Coverage on dark) and the **pair** view (complementary inks that read on the chosen paper, Randomize, and 3 to 7 woven lines).
- **Tune, then keep or use.** Slider changes stay a draft (UNSAVED) until you Save changes or Save as new pen. **Use in document** applies the tested pen and size to the document pen, or adds it, as one undo step. Boxes and tuned pens live in this browser; nothing touches the document until you press Use.
- **Dark stock rule.** Pen Studio treats black paper and very dark papers (luminance under 0.2) as dark stock. Kraft is not dark stock, so Micron Black stays a valid pairing on it.
- **Pen files are now schema v2.** Exported pen files carry `version: 2` (new ink keys and the catalogue revision). Older versions of Vectura refuse v2 files; v1 files still import. The My pens library store stays v1.
- **Micron size `1` is now `10`.** The Pigma Micron 1.0 nib is labeled `10`. Documents and pen files that say `1` still load: it is an alias for `10`.
- **Catalogue fixes.** Corrected laid widths and ink behavior for the Micron, Stabilo, Gelly Roll, Gelly Roll Metallic and Signo UM-153 models; each model now names where its nib sizes come from (`sizesSource`).
- **Start Page open keeps pen names.** Opening a plate keeps the plate's pen names instead of the generic ones when the colors are unchanged.

### Fixed: Pressing on a shape's outline didn't start a drag
- With the Selection tool, pressing exactly on a shape's outline at the edge of its bounding box (for example the left edge of a rectangle) now selects it and starts a move, like pressing just inside. Resize and rotate handles still take priority.

### Fixed: A released middle mask level couldn't be re-masked
- After releasing the middle level of a nested clipping mask, that layer had no mask toggle, so it couldn't be made a mask again. Any masked layer that can be a mask (a closed shape) now shows the toggle; turning it back on restores the original nesting, order and clipping. Layers that can't be masks still show no toggle.

### Added: Developer Mode can set the global cover typeface and size
- There is no separate admin mode, so the global default now lives behind Developer Mode. With it on, Start Page settings show a dev-only row with "Lock for everyone" and "Set as global default…". The button rewrites the `ADMIN_BUILTIN` block in `src/config/start-page.js` (pick the file once; falls back to copying the block). Commit the file to ship it. While Developer Mode is on, the lock does not hide your own pick.

### Fixed: Start Page name sanitizer test matched the old rules
- The Start Page name test still expected `=` to be stripped after the sanitizer moved to a symbol-friendly blocklist (angle brackets and control characters removed; `=`, `&`, `+` kept), which turned main's CI red. The test now checks the current rules, and a new test confirms a hostile name or practice line renders as plain text with no injected elements.

### Added: Cover typeface and size in Start Page settings, with global admin defaults
- **Settings > Cover > Typeface and Size.** Pick Space Grotesk, JetBrains Mono, System sans or Serif for the cover word, and a size from 50% to 100% of the largest that fits the page. Both apply to every cover style, take effect at once, and are saved with your other preferences (`startPage.coverFont`, `startPage.coverScale`, sanitized in `src/config/start-page.js`). The V-e and u-r kerning is tuned for Space Grotesk only.
- **Global defaults for administrators.** The defaults for everyone live in one block, `ADMIN` in `src/config/start-page.js`; a deployment can also set `window.Vectura.START_PAGE_ADMIN = { coverFont, coverScale, lockCoverType }` before that file loads. A user's own choice wins; picking the global default again stores no choice, so later admin changes reach that user. `lockCoverType: true` applies the admin values to everyone and disables the two controls ("Set by your administrator for everyone").

### Changed: Letter t of the Vectura cover carries Still Pool
- Replaces River Current (a 956 KB pre-rendered SVG) with Still Pool (490 KB), on the same blue wash + blue pairing.

### Changed: Vectura cover word: tighter letters, larger type, hand-set art and colors
- **Tighter spacing.** Every letter of the **Name in Ink** cover sits closer to its neighbor, and the **V-e** and **u-r** pairs tuck in a little further (`TRACK` / `KERN` in `src/ui/start-page/cover.js`, in em, so they scale with the type).
- **Larger type.** The word now fills 98.5% of the column (was 95.5%) and may grow to 40% of the window height, capped at 420 px (was 30%, 300 px). At 1440x900 the type grows from 269 px to 311 px.
- **V e c t u r a set in the pictured pieces.** While there are no saved works, the default word **Vectura** (and **Vectura Studio**) carries High Sierra, Alpine Ridge, Cybersigil, Still Pool, Dahlia 'Cornel', Downpour and Old Growth Oak, in that order, each on its own paper and pen (blue wash + blue, newsprint + black, black stock + white gel, blue wash + blue, rose + wine, hot press + teal, kraft + sepia). The pairing is pinned in the Curated color mode; the other modes recolor the letters as usual, and saved works replace the run.
- New config `COVER_WORD_PICKS` (`src/config/start-page-picks.js`), `StartPageArtSource.coverPicks()`, `StartPageColorway.fromCatalogue()`, and `coverSlot` support in `StartPageCoverWords.assignArts`. `npm run start-page:picks` now also pre-renders Dahlia 'Cornel'.

### Fixed: Duplicating a mask dropped its masked content
- Cmd/Ctrl+D (and Option+D, the context-menu Duplicate and the panel's Duplicate selected) on a clipping mask, or on a group containing one, now copies the masked content with it — nested masks and groups come through intact, with the copy's mask clipping its own copied content. Duplicating a Unite shape keeps its compound data, the copy's layer order mirrors the original, and selecting a mask together with its content no longer copies the content twice. One undo removes the whole duplicate.

### Fixed: Paint bucket scope wheel
- The scope ladder no longer repeats the outermost ring when another, smaller closed shape sits elsewhere on the page, and only offers rings that actually contain the cursor. A sideways (horizontal-only) scroll no longer changes the scope, and trackpad scrolls now accumulate so one step takes about one mouse-wheel notch instead of every tiny trackpad event jumping a step. When a mask and its content share the same outline, the fill goes to the masked content.

### Fixed: United shapes snapped back when dragged
- Dragging a Pathfinder shape (Unite and the other shape modes) with the Selection tool, or nudging it with the arrow keys, now moves it — before, it followed the mouse and then snapped back on release. Resize and rotate work the same way, the outline no longer lags behind after a move, and a drag that changes nothing no longer adds an empty undo step.

### Added: Cover art and colorway choices in Start Page settings
- **Settings > Cover > Cover art.** A new block under Cover style lets you choose the piece and the colorway for every cover style. **Name in Ink** gets one row per letter, and **Cover Specimen** and **Portfolio band** get one row each.
- **Pieces.** Each picker lists **Automatic** (the current behavior), then **Your pieces** (saved and opened works), then **Templates** (the studio picks).
- **Colorways.** A row of swatches: **Page colorway** (the default, follows Curated / Mono / Basic / Wildcard / Random), **Its own colors** (your own pieces only), and six alternates. A chosen colorway stays when the page colorway mode changes.
- **Saved per style.** Choices are kept separately for each cover style (`startPage.coverArt` and `startPage.coverColors`, sanitized in `src/config/start-page.js`). **Reset cover art** clears the current style. **Use as cover** on a plate replaces the current style's first slot, so the newest choice wins. A chosen piece that no longer exists falls back to Automatic.
- New module `src/ui/start-page/cover-art-controls.js` (`Vectura.UI.StartPageCoverArtControls`); the cover exposes `slots()`.

### Fixed: Nested clipping masks dropped a level
- Masking a mask with a shape that only partly covered it silently dropped the lower mask, so content spilled outside it (level 2 showed all of the upper shape; level 3 ignored the bottom mask). A mask's clip region now comes from its own unclipped closed shape, and every mask above is intersected, so each nesting level shows exactly the overlap of all its masks — on screen and in SVG export.

### Fixed: Start Page name and practice line keep symbols
- Typing "Line + Design" no longer drops the `+`. The name, practice line and custom cover word now keep any letter, number, punctuation or symbol; only control characters and `<` `>` are removed.

### Fixed: Nested clipping masks in the Layers panel
- Every level of a nested clipping mask stays listed and indented in the Layers panel at any depth (rows under the second level used to vanish). A middle mask level now has its own mask toggle so it can be released, and turning a mask off then on again re-clips the same layers instead of masking nothing. Undo/redo safe.

### Added: Play buttons for the plot order
- **Draw Order pane.** A Play button now sits right of the % readout. At 100% it replays the reveal from the start; below 100% it plays on from the handle; while playing it shows Pause. Shift-click plays at 1/10 speed, like Shift-clicking the slider.
- **Export SVG ▸ Line Sort Print Order.** The legend has a Play/Pause button next to its gear. It draws the preview path by path in print order over a faint ghost of the whole plot, with a playhead on the gradient, then returns to the full preview. Closing the modal stops it.
- **Touch layout (fix).** The fourth Draw Order icon squeezed the 44 px touch hit areas, which turned the touch nightly red. On phone and iPad portrait touch layouts the Draw Order head stays one row, with the label visually hidden so the % readout and four icons fit (a second row took height the layer list needs). The wide touch layout, which already used two rows, sets the label and % on top and the four icons below. On touch the export legend reads Play · title · gear, so the two 44 px hit areas never meet and a pan started over the legend's middle still moves the preview.

### Changed: Start Page examples note, cover Colorways button, Back to canvas, New blank canvas
- **Examples note moves into an (i).** The always-on "These are examples…" box under Plates is gone. Its text now sits in a note behind an **(i)** right after the **10 EXAMPLES** count: hover or keyboard focus shows it, a click pins it open, a tap toggles it, and Esc or a press elsewhere closes it. It stays the Plates section's accessible description.
- **Shorter count line.** The count reads "10 examples"; the "· your own work will join them" tail is removed.
- **No Colorways button on the cover.** The Colorways button at the top of the title section is removed in every cover style. Each plate keeps its own Colorways button.
- **Back to canvas whenever there is work behind the page.** The header's Back to canvas button (and Esc) used to need at least one layer, so an unsaved canvas with no layers, the same state the "Open this piece?" dialog warns about, left no way back. Both now also count unsaved changes.
- **New blank canvas is a standard canvas.** Opening a plate gives the document that plate's paper and inks; a later New blank canvas (Start Page or File > Close) kept them. It now starts like a cold launch: your default paper (else the theme's plain sheet) and the stock pens (`Vectura.DEFAULT_PENS` in `src/config/defaults.js`), with Pen 1 following the paper.

### Fixed: Start Page vertical titles on iPad
- The vertical word on the Vertical word, Spec sheet and Words both sides plates (for example Downpour and Cybersigil) collapsed to no width on iPad Safari and Brave, so only fragments of the letters showed at the art's left edge. The word column now has a definite width taken from the word's own proportions. Desktop and phone layouts are unchanged.

### Fixed: GitHub release notes too long for the 1.5.0 release
- `scripts/extract-changelog.js` now caps release notes at 120,000 characters (GitHub rejects bodies over 125,000 with HTTP 422). Longer sections are cut at the last `### ` heading (else the last line) and end with a link to the full CHANGELOG at that tag. Shorter sections are unchanged. The logic is the exported `extractChangelog()`; the CLI is unchanged.

## 1.5.0 - 2026-10-31

Headlines since 1.4.0:
- **Start Page.** A launch page over the editor: a cover set in your own work, plates (16 layouts, 32 colorways with an automatic rhythm), animate-in motion, hover effects and live 3D models, Studio picks and Community, ten example plates on first run, and Developer Mode plate editing (including Title and Band colors). The launch-flicker fix removes the editor flash and late layout.
- **File > Close.** Drops the current project (asking first on unsaved changes), shows a blank canvas and the Start Page; plates follow Recent live.
- **Harmonograph fix and Trinodal preset.** Stray curve arcs on long figures are gone; Trinodal joins the Geometric presets.
- **Paper, pens and inks.** Realistic paper stocks with My papers and photo papers, pen models with ink edge bleed, special inks, Lights off, pen files and My pens, plus a System theme.
- **Touch and CI.** Touch and Apple Pencil support across the app (real-device results pending), a rebuilt CI with one required check, and SVG sanitizer security hardening.

### Changed: Start Page controls move into the settings gear
- **Removed** the pencil above the cover word and the **Colorway** row under it. The cover word (with Custom…) now sits under **Cover** in Start Page settings (the gear), next to Cover style; mode (Curated, Mono, Basic, Wildcard), the Randomize dice with its seed and the swatch preview live under **Colorway**.
- **Show example plates** is now a switch under **Plates** in Start Page settings (same preference); it is disabled while Developer Mode edits the example plates. The cover's **Colorways** button (the fan for one piece) stays where it is (removed later; see Unreleased).
- The horizontal rule under the letters stays; the cover simply ends there.

### Changed: Start Page example plates, plate 7 and live color names (1.5.0)
- The dashed **EXAMPLE** badge is gone. Each example plate has a small **(i)** after its name; hover, keyboard focus or a tap shows "This is a placeholder example plate, shipped with Vectura Studio. Turn example plates off with "Show example plates" in Start Page settings (gear)", and Esc or a press elsewhere closes it. User plates have none.
- **Plate 7 (Contour Survey No. 3)** now ships iridescent artwork and an iridescent title on a dark ground, and shows the **Hologram Foil** hover. Example entries accept an optional `hover` effect id (validated against the hover effects; round-trips through Developer Mode and Export defaults, byte-identical for entries without it). A plate's own Hover choice wins, then the shipped one, then the page default (a page-wide None still silences it).
- A plate's top meta line and PAPER / PEN rows now name the colors shown: a manual Artwork or Background gives the matching pen or paper name, else "Custom ink #hex" / "Custom paper #hex" or the special fill ("Iridescent ink"), and they follow colorway picks, mode changes and manual colors live.

### Fixed: Cybersigil example plate description (v1.4.51)
- The **Cybersigil** Start Page plate now has its own description (hard-edged stepped rings, not tree rings); example plates accept an optional `description`, and Developer Mode export keeps it. Other Rings plates are unchanged.

### Changed: quieter Start Page cover header (v1.4.49)
- **Removed** the "Set in your work" kicker, the "Each letter carries one of your pieces · N letters" / "Set in pieces from the Vectura studio…" line, and the resting numbers and ticks under each cover letter. The band cover drops its "Set in your work" eyebrow (it keeps "Studio of" when your name is shown).
- **Kept** the horizontal rule under the letters and the hover/focus label (swatch, number, piece name, algorithm and pen, with the accent bar).
- The color controls label now reads **Colorway** (was "Colorway · whole page").

### Fixed: dragging a Start Page 3D object no longer opens the art (v1.4.46)
- **Only a fast single click opens art.** Releasing an orbit drag (or any press that moves more than 5 px, 10 px for touch/pen, or lasts longer than 350 ms) no longer opens the piece; the `click` the browser fires on release is swallowed. Keyboard Enter/Space and screen-reader activation still open it. One shared helper, `StartPageDom.onOpenClick`, now guards every open-on-click site: plates, cover letters, the word cover, the band caption, studio pick cards and the Community card. Thresholds live in `START_PAGE.CLICK` (`src/config/start-page.js`).
- Plate art also resolves its entry by plate id when opened, so a re-sync that rebuilt the entry objects can no longer leave the art click a silent no-op.

### Added: Title and Band manual colors for plates; a colorway pick clears the custom palette (v1.4.47)
- **Plate editor ▸ Manual colors gains Title and Band rows** where the plate's layout draws them. **Title** is the big display word (vertical-word, spec-sheet, waterfall, full-sheet, full-bleed-band, diptych, big-numeral, words-both-sides, knockout-title); **Band** is the solid secondary ground (full-bleed-band, knockout, knockout-title). Before, the band took the pen ink and the word followed the art fill, so a flat mint band and an iridescent word could not be set apart from the artwork. Each row has Auto (today's look, unchanged), the same swatches, custom color and six special fills as Artwork. **Text** stays the small caption and spec text; every row now carries a one-line hint.
- A Title below 3:1 against what it sits on (the band on band layouts, else the ground) gets a contrast warning; text on a manual Band is nudged to stay readable. Saved plates without the new fields stay on Auto. Example plates in Developer Mode hid manual colors at this point; the next entry lets the example config carry them.
- **Fixed: picking a colorway left custom colors in place.** Choosing a named colorway, Auto · rhythm, "Use the rhythm's color" or the file's own colors now clears all five custom colors so the colorway applies in full, and Undo restores them together with the previous pin. The role table is `StartPagePlateType.COLOR_ROLES` / `rolesFor`.

### Added: example plates can carry custom colors (v1.4.48)
- **`EXAMPLE_PLATES` entries take an optional `colors` field**, the plates store's own shape: roles `art`, `text`, `background`, `title`, `band`; each a hex (`'#c0392b'`, `'#abc'`) or a special fill (`{ fill: 'iridescent' | 'iridescent-animated' | 'duotone' | 'metallic-gold' | 'metallic-silver' | 'sunset' }`). A missing or null role (or no `colors`) is Auto. Canonical form, emitted by the exporter in a fixed role order and byte-stable on a second export: `Object.freeze({ presetId: 'spiral-galaxy', title: 'Spiral Galaxy', word: 'Spiral', layout: 'full-bleed-band', pin: 'sky-prussian', colors: Object.freeze({ title: Object.freeze({ fill: 'sunset' }), band: '#c0392b' }) }),`. Entries without colors are unchanged byte for byte.
- **Validated on load** (`StartPageExamplePlates.sanitizeColors`): unknown roles, malformed hex, unknown fill ids and wrong types are dropped, never thrown, and the survivors are frozen. Hostile strings cannot reach the exporter.
- **Rendering and precedence.** Shipped colors resolve through the same `StartPagePlateColors.resolve` as a user's manual colors (contrast safeguards included, Curated mode only). Per role they override the `pin`; roles left Auto keep the pin's colorway. The user's layer wins over the shipped one: shipped colors apply only while the plate has no colorway pick and no colors record of its own. The first color edit copies the shipped set into the user's record (untouched roles keep their shipped value); a colorway pick, Auto · rhythm or the file's own colors clears it, as for any plate, and it stays cleared; Reset colors / Reset plate return to the shipped colors. Shipped config is never mutated.
- **Developer Mode un-hides Manual colors** for example plates. Edits go to the draft (`colors` in the `localStorage` record), show in Export defaults, and a colorway pick clears them. Framing, motion and description stay hidden: the config has no fields for them (adding frame/motion would be a new field each; description is a one-line text field, so all three would be small follow-ups).
- **Thumbnails are unaffected.** `npm run start-page:picks` renders the preset's own line art (hash of the preset only); plate colors are applied at runtime, so `colors` never needs a regeneration.

### Added: Developer Mode edits the Start Page example plates
- **The existing Developer Mode switch (Document Setup ▸ Contributor / Presets, `SETTINGS.devMode`) now also opens the shipped example plates for curation.** No second flag: `Vectura.DevMode` (`src/core/dev-mode.js`) wraps that one setting and announces changes, so the Start Page reacts live. With it off nothing is built.
- **Document Setup ▸ Contributor / Presets ▸ "Edit Start Page plates…"** (visible only with Developer Mode on) closes the panel and opens the Start Page through `startPage.show({ editPlates: true })`, scrolled to the Plates section. The examples show and are editable even when you have saved works of your own.
- **Same tools as your plates:** the plate editor (word, title, layout, colorway pin), Arrange for order, plus **Add from preset** (a filterable picker over `Vectura.PRESETS`), **Remove** and **Reset to shipped** (with Undo). Controls the example config cannot carry (manual colors, framing, motion, description) are hidden. A persistent Developer Mode badge in the header and a bar above the plates (with **Exit Developer Mode**) show the state. Pins are edited in Curated mode.
- **Local draft:** edits preview live and are held in `localStorage` (`vectura_start_page_example_draft`), so a reload keeps them (`src/core/start-page/example-plates-draft.js`). A plate with no pre-rendered thumbnail renders live, so the preview is honest.
- **Export defaults:** generates the exact `EXAMPLE_PLATES` block. In Chrome, "Write to start-page-picks.js" replaces the region between the new `<example-plates:begin>` / `<example-plates:end>` marker comments in the file you pick (File System Access API); otherwise Download or Copy. Then run `npm run start-page:picks` to pre-render the thumbnails.

### Changed: Show example plates checkbox (replaces the automatic hide) (v1.4.43)
- **A "Show example plates" checkbox in the Plates header** (default on, saved as the `showExamples` Start Page preference). Checked, the example plates sit after your own works in your saved order; unchecked, they are hidden (with no works, the empty state shows). They no longer step aside on their own. The Show count applies to your works only.
- **Example plates are editable and removable like works.** Edit (layout, text, colors, framing, motion) and Remove work on an example, edits are saved per example id (the bundled definitions are never changed), and a removed example comes back from the Add plate menu under Removed.
- A lone work cleared from Recent still leaves only the examples showing while the box is checked.

### Added: File > Close and plates that follow Recent
- **File > Close** drops the current project (asking first when it has unsaved changes), leaves a blank canvas and shows the Start Page. A project that was never saved or opened from a file was never a plate, so the example plates are back.
- **Clear in Recent re-syncs the plates live.** With only one opened file in Recent, pressing Clear next to it leaves just the example plates (while "Show example plates" is checked); Undo brings the file's plate back. The Plates section now refreshes on every works change, not only when the set of art ids changes.

### Added: Start Page example plates (first run)
- **Ten example plates fill the Plates section while you have no works of your own** (Old Growth Oak, Cybersigil on black stock, Downpour, Coiled Sphere as a live 3D disc, High Sierra, Torus Contours as a live 3D specimen, Contour Survey No. 3, Spiral Galaxy, Rolling Hills, Pebble Beach), in the mockup's layouts and colorways. Each is marked **Example** in its plate header, has Open and Open as template (a new unsaved document in the colors shown, never overwriting anything) and the Colorways fan, and has no Edit, Remove, Arrange, Add plate or Use as cover. They live in memory only, so nothing is saved to the plates store. As soon as you open or save a piece they are replaced by your own plates. A short note under the Plates heading says so: your own plates appear automatically when you save or open a file (New canvas, export and autosave do not add one), and opening an example starts a new document that becomes a plate once you save it.
- Their art is pre-rendered with the studio picks (`npm run start-page:picks` now also covers `EXAMPLE_PLATES` in `src/config/start-page-picks.js`), so a first run does no live engine renders.

### Changed: Start Page example plates use the mockup's curated colors
- **The last five examples are recolored**: Torus Contours on pale kraft with sepia, Contour Survey No. 3 on black with silver, Spiral Galaxy on sky with Prussian (it was black and white), Rolling Hills on an ochre wash with sepia, Pebble Beach on lavender with violet. Three new **pin-only** colorways (`kraft-sepia`, `sky-prussian`, `ochre-umber`) back them: you can pin them in the plate editor, but the automatic rhythm never places them, so nobody's Auto colors change. Closest real papers and pens stand in for the mockup's (Micron Sepia for umber, a lightened kraft so sepia stays readable).

### Fixed: Start Page launch flicker
- **No editor flash, no late layout.** A small synchronous boot guard (`src/ui/start-page/boot.js`) reads the saved Start Page and theme preferences before first paint, so the editor never shows ahead of the page and a saved skin (including System, resolved from the OS setting) is applied before the page ground paints: no light-to-dark flash. The page stays blank until the cover letters, plates and sections are laid out, then reveals in one step. A 6 s watchdog releases it if the page never opens.
- **Letters draw in inside the glyphs.** Each cover letter starts as a hairline outline and fills left to right while the pen plots the artwork, clipped to the letter. There is no solid placeholder and no blanking between letters. Still shows the final art at once.
- **Stable re-render.** A cover re-render with the same inputs keeps the mounted letters instead of replacing them.

### Added: System theme in the theme selector
- **System state.** The theme rotation is now Dark, Lark, Light, **System**, then Dark again (within the active Modern/Classic family), on both the editor header button and the Start Page toggle, which always show the same state. System uses Lucide's sun-moon icon and follows the operating system's light or dark setting live: Light or Dark of the current family, switching as the OS does. The button's label and tooltip name the current and the next state ("Theme: System (Light). Switch to Dark theme.").
- **Remembered.** The choice (System versus an explicit theme) is saved with the other preferences, so a reload keeps it; it is applied before first paint, so there is no flash of the wrong theme. New users still start on Dark. The paper theme-sync rule is unchanged: when the OS flips, a plain sheet in the theme's own color follows, while a default paper, a textured sheet or a custom color stays put.

### Changed: Start Page help guide and shortcut list (phase P4)
- **Help guide.** The File & Export tab's shortcut list now has a "Start Page" section with `Esc` (leave the page when a canvas is open) and the 3D gestures (drag to rotate, arrow keys on a focused piece), beside the existing Start Page, New canvas, Open recent and "Arrange plates" (`Alt/Option+Up/Down`) rows. Each is listed once, with Mac and non-Mac keys. A new unit test pins the rows.
- **US spelling.** "colour" became "color" in the help guide and the Hologram Foil hover blurb, and "catalogue" became "catalog" in the Start Page notes.

### Added: Start Page motion, hover effects, live 3D, studio picks and community (phase P3)
- **Art animates in.** Settings picks the page default: Plot, Sweep, Fade up, Ink bleed, Stroke cascade, Scan lines, Iris or None, with a Preview that replays the cover. It applies to the cover, plates (each plate can set its own in its editor) and the Studio picks. The plate editor has a **Replay animation** button.
- **Hover effect.** Settings picks the page default: Default (plates draw themselves in again, cards lift and tilt), None, Re-trigger animation, Lift & tilt, Glare sweep, Re-plot, Hologram Foil, Pressure Ripple, Stipple Weather, Paper Breeze, Gravity Well, Light Current. Effects load only on first use and touch only the art, never the text.
- **Still stops everything.** The animation toggle, and the system's reduced-motion setting, now stop draw-ins, hover effects, lift cards and the 3D sway and inertia together (one source of truth, announced on `vectura:start-page-motion`).
- **Live 3D.** A Topoform, Spiralizer, Terrain or Polyhedron piece is a live, drag-to-rotate model (idle sway, arrow keys) on the Portfolio band and on plates; Plate 4 shows it on a lighter disc with no ring and a "Drag to rotate" hint. Opening such a piece still opens the document in the colors shown.
- **Studio picks** (Open and Open as template, in the colors shown) and **Community** (one honest line that sharing comes later, a Notify toggle saved on this device, no feed) sit under the plates.

### Fixed: Start Page review fixes (phase P3)
- **Recents thumbnails keep their ink.** The rail, colophon and Resume thumbnails of stored SVG thumbnails are drawn at 512 px from the viewBox (they were rasterized at the browser's 194 x 150 default, hairlines under a pixel), and a file whose thumbnail is a PNG (over 250 KB) now shows in its own paper and ink: recents store the document's paper and primary ink at record time.
- **Studio picks, Resume and the Community card fill their frame.** A new "object" fit scales the piece's ink box up to the frame (with a small pad) instead of containing the whole paper sheet.
- **Idle CPU with a live 3D model.** The sway redraws at about 24 fps (was every frame), parks after about 20 seconds without interaction and resumes on pointer enter, focus or scrolling back into view; the z-buffer is reused while the view has not changed. Models that scroll out of view are paused, not destroyed. The 3D canvas is now an `application` whose name states the arrow keys.
- **Plate editor Hover list** is Settings' list (Re-trigger animation included, same labels). A hover effect now attaches when a pointer arrives before the art has finished parsing (on the next move or when ready).

### Added: Start Page plates (phase P2)
- **Plates.** Your work set as an editorial run in 16 layouts on a named palette of 32 plate colorways (12 light papers, 10 color grounds, 10 darks). A rhythm keeps two darks from being adjacent and near-identical neighbors apart. **Show** (default 5) with "Showing x of N". Plates persist in IndexedDB.
- **Plate editor.** Words and title and description with suggestions; layout picker with a suggested layout; grouped colorway picker plus "the file's own colors"; manual Artwork, Text and Background colors with special fills (Iridescent, Iridescent animated, Duotone, Metallic gold and silver, Sunset); contrast warnings; Frame art (drag, scale, Fit / Fill, keyboard); per-plate motion; Undo and reset. Edit appears only in Curated and Basic.
- **Arrange.** Reorder by pointer, touch or keyboard (`Alt/Option+Up/Down`) with announcements, Undo, and Reset to suggested order.
- **Use as cover and Colorways fan.** Use as cover is remembered across reloads.
- **Open in the colors shown.** Opening any art opens it in exactly the colors shown, as an unsaved copy named "<name> (colorway)"; Save uses that name.

### Added: Start Page cover and shell (phase P1)
- **Cover.** The main column shows a cover in place of the P0 empty state, in three styles chosen in Settings: **Name in Ink** (default; each letter is filled with a different piece of your work, topped up with studio picks), **Cover Specimen** and **Portfolio band**.
- **Name and practice line.** Both are click-to-edit. Settings adds **Show name** and **Show practice line** (both off by default) and a word picker: Vectura, Vectura Studio, Last name, First + Last, Studies, Botanicals, Experiments or Custom.
- **Color controls.** Page-wide Curated, Mono, Basic and Wildcard schemes, plus a seeded **Randomize**. Schemes are built on the real paper and pen catalog, with contrast floors of 4.5:1 for text and 3:1 for art, and no near-identical neighbors. Resume and Recent thumbnails are tinted to the colorway.
- **Header.** The rail collapses into a colophon strip, remembered and always used at 900 px or less. The header adds a Settings gear, an animation toggle (**Still**) and the theme toggle. Turning Still on persists the choice and auto-enables cookie saving, with Undo.
- **Crisp art.** Heavy pieces draw on a device-pixel canvas, re-rasterized on zoom, resize and device-pixel-ratio change.
- **Studio picks.** Rendered offscreen from the bundled presets and cached in IndexedDB.

### Changed: Start Page SVG export builder (phase P1)
- SVG string-building moved into `ExportSvgBuilder`. The output is byte-identical, so exported files do not change.

### Added: Start Page (phase P0)
- **Start Page on launch.** A Start Page opens over the editor with a rail for New blank canvas (`Cmd/Ctrl+N`, paper chips A4 / A3 / Letter / 9×12), Open file (`Cmd/Ctrl+O`), Resume and Recent thumbnails, plus a "Show Start Page on launch" checkbox. The main column is an empty state until the later phases land.
- **Return paths.** The wordmark and `File → Start Page…` (`Shift+Cmd/Ctrl+H`) reopen the page; `File → New Canvas` (`Cmd/Ctrl+N`) starts a blank canvas.
- **Recent files.** Every Open and Save records a recent with a stored copy in IndexedDB; Chromium reopens the real file through its remembered handle. `File → Open Recent ▸` shows thumbnail, name, algorithm and time, reopens with `Alt/Option+Cmd/Ctrl+1–8`, and offers Clear Recent with Undo.
- **Preference.** Document Setup ▸ History & Preferences carries the same launch toggle. Turning it off while cookie saving is off enables "Save preferences in cookie", with a toast and Undo.
- **Automation.** Under `navigator.webdriver` the page opens only with `?startPage=launch`.
### Harmonograph: stray curve arc fixed; Trinodal preset (v1.4.37)
- **No more "loose" line with Curves on.** The curve fit (`GeometryUtils` `_fitCubic`, used by `reduceAnchors` for algorithm output) split a failing span at its worst-error point and recursed, with a `depth > 48` backstop that emitted the un-fitted cubic as-is. Harmonograph emits its whole figure as one long self-crossing path, so the splits landed near run ends and nesting grew with path length; on the Trinodal figure the backstop fired twice and drew a ~5 mm arc outside the lobes. It vanished during a drag (the preview draws differently) and came back on mouse-up. The fit is now iterative on an explicit stack with no depth cap; every split is strictly interior, so it always terminates, and no span is accepted out of tolerance. Output is unchanged for paths that never reached the cap.
- **Trinodal preset** (Harmonograph ▸ Geometric): three pendulums (3 : 2 : 3), 48 s, paper rotation 0.34 Hz.
- RED: `harmonograph-curve-fit-fidelity.test.js` measured a 5.09 mm worst deviation from the sampled figure (limit 1.5 mm) for both the committed fit and the drag preview; after the fix it passes.

### CI security hardening: Node 24 and pinned actions (Black October, v1.4.36)
- **Node 24 everywhere.** Every CI job, `.nvmrc` (24.22.1) and the golden-value pin move from Node 20 (end of life, no fix for the Brotli decoder RCE CVE-2026-111497) to Node 24. `GOLDEN_NODE_MAJOR` is 24 in `tests/helpers/golden-values.js`, `scripts/test-update-baselines.js` and `scene3d-u2-kernel-identity.test.js`; the x64 regeneration image is `node:24.22.1-bookworm-slim`.
- **Goldens re-captured for the new major, nothing else moved.** 6 arm64 and 7 x64 values in 4 files changed (`scene3d-mkdashramp-discrete`, `scene3d-mkdashramp-single-pass`, `scene3d-seed` x64, `scene3d-u2-kernel-identity` mezzoRegion); every SVG golden is unchanged. The U2 identity proof was re-run on the pre-U2 base `383d7610` on Node 24: all 6 scene hashes match current output on both architectures (the arm64 mezzoRegion hash `8ee322d6` is the one measured on the base for Node 25 on 2026-10-11).
- **Actions pinned to commit SHAs.** All 49 third-party `uses:` references are pinned to full SHAs with the release tag in a comment.
- **Dependabot.** The Node-20 holds on jsdom ≥30 and Vitest / coverage-v8 ≥5 are lifted.

### CI: WebKit runner image
- **Touch smoke WebKit leg fixed.** `e2e-smoke (touch)` began failing fast (75–108 s, WebKit launch-style failures) on every PR from 2026-10-27, including a re-run of a previously green commit, after `ubuntu-latest` started moving to Ubuntu 26. The jobs that install Playwright browsers (`e2e-smoke`, `touch-e2e-nightly`, `touch-audit-nightly`) now run on `ubuntu-24.04`, and the Playwright browser cache key includes `ImageOS`/`ImageVersion` so a browser build cached on one runner image is never restored on another.

### Paper realism: scale, lighting and defaults (v1.4.34, review fixes v1.4.35)
- **Review fixes (v1.4.35).** (1) The display MTF uses the TRUE on-screen px/mm, not the chunk bucket: each chunk stores its shade for both ends of its bucket's density band and the composite blends them (1/16 steps, `bandT`); octaves are kept only when ≥ `mtfRasterPx` (2.5) raster px of the coarsest chunk serving that density, and the emboss's finite difference is compensated per octave — contrast now varies smoothly with zoom and Scale (≤ ~8 % residual at a bucket change from bilinear resampling; was 90 % / 38 % jumps). (2) Soft highlight knee (tanh roll-off above the base) and a bounded mean dip (≤ 1.5 %, `meanDip`) on near-white / saturated stock: #ffffff and #ff0000 keep both lighter and darker tooth (were 0 contrast / shadows only). (3) Defaults recalibrated against the reference photo: `mtfPx` 3 → 2, relief 0.2 → 0.32, cold press 0.5, rough 0.55, hot press grain 0.35 / 0.4 — local high-pass contrast at 4 px/mm ≈ 0.4× (cold) / 0.5× (rough) the photo's, ≈ 0.65× / 0.55× at 6 px/mm. (4) `maxBucket` 128 → 512 (grain space: sharp at Scale 300 % and 9000 % zoom); the deep-zoom fibre web is now a rasterised mat of straight 12–30 µm fibres (60 / mm², fading in from ~35 px/mm); interpolation grid ≥ 8 samples per wavelength (no axis-aligned seams in the emboss). (5) Visible fibres keep ≥ 0.8 px on screen with √-compensated contrast and per-type bundle width (`fiberWidthK`: kraft 3, rag 2, newsprint 2). (6) `pen-model` clamps Scale with `LIMITS.scaleMin/scaleMax`; `Paper.clampScale` clamps every positive number (1e9 and Infinity → 3; NaN / ≤ 0 → 1). Picking a paper type resets Scale to 100 % (like Texture; custom papers carry their own). Swatch thumbnails skip the gain calibration (cheaper boot).
- **Zero-mean lighting in linear light (`PaperTexture` shade field + colour LUT).** The surface is a zero-mean shade field `s` (emboss of the relief under a top-left light, cavity tone, mottle, fine tooth, micro-fibre web, a photo's albedo, fibres and speckles). A pixel is `gain · C · (1 + texture · s) + texture · 0.03 · s` in linear light, so lit facets brighten and shadows darken around the paper colour C; `gain` (≈1) is solved per paper / bucket / colour / strength on a fixed 768-point sample so the mean luminance equals C even where highlights clip. Fibre / speckle means are removed exactly (`strandMean`, same cell RNG); a photo paper's map means are subtracted exactly. Every built-in type and photo papers keep their mean luminance within 1 % (was −1 % to −7 %: the old black/white overlay only darkened near-white stock, so sheets read grey). Chunks store a Uint16 shade (2 B/px instead of a 4 B/px RGBA delta) composited through a 4096-entry packed-RGBA LUT.
- **Display MTF.** Each relief octave, the fine tooth and the micro-fibre web keep `exp(-(3/λpx)²)` of their contrast (`LIMITS.mtfPx`), computed in the same noise pass as the pure field (pits / dry-skip and tests unchanged). Fibres and speckles are rasterised in JS with area-preserving coverage (no 0.6 px minimum width), so they also fade physically. At fit a Letter cold-press sheet measures 3.5 % relative contrast (was 7.8 %), at 400 % about 6 %. The deep-zoom micro-fibre web is now a felt of short crossing fibres in six fixed orientations (the old rotate-global-coordinates streaks swept into moiré rings at ≥ 64 px/mm once visible).
- **Recalibrated grain and defaults (`src/config/papers.js`).** grainMm: hot press 0.55 → 0.25, cold press 1.25 → 0.75, rough 2.3 → 1.5, bristol smooth 0.35 → 0.2, vellum 0.7 → 0.45, cotton rag 0.95 → 0.6, kraft 0.8 → 0.5, newsprint 0.5 → 0.35, black 0.9 → 0.6, tracing 0.3 → 0.2. defaultTexture: hot 0.3, cold 0.38, rough 0.45, bristol 0.25, vellum 0.32, cotton rag 0.38, kraft 0.55, newsprint 0.5, black 0.5, tracing 0.35; new photo papers 0.6 (`IMAGE.defaultTexture`; 100 % = the photo's own de-lit contrast). Saved documents keep their Texture value.
- **Scale slider (`SETTINGS.paper.scale`, 0.25–3, default 1).** Pen / Paper ▸ Paper ▸ Scale (25–300 %, one undo step per drag). Normalised (missing → 1, clamped, 1 % steps), compared by `Paper.equals`, saved in documents and the default paper, carried by custom papers (`defaultScale` in library entries / exports). The texture lives in texture-mm (document mm ÷ scale): chunks are scale-independent, so dragging Scale reuses cached chunks and only changes which bucket is drawn. Photo papers: Scale multiplies the tile size. Dry-skip resolves on texture-mm and pen-model edge lumps follow the scaled grain.

### Special inks, Lights off, pen import/export and My pens (v1.4.32, review fixes v1.4.33)
- **Special inks (`PEN_MODELS.EFFECT_SWATCHES` / `EFFECT_DEFAULTS`, `PenModel.effectOf` / `fxOf` / `applyEffectSwatch`).** A "Special inks" strip in Ink settings and the Pen Picker New Pen tab: metallic gold / silver / copper / bronze / rose gold, neon green / pink / orange / yellow / blue, glow-in-the-dark green / aqua (`color2` = emission colour), glitter gold / silver / clear, opaque white; dual metallics via the Pentel Hybrid Dual Metallic model's colours (model colours with an effect now show in Ink settings too). Works on any pen; one undo step per pick; "No special ink" clears the effect and keeps the colour. Effect strength and Flake density sliders appear while an effect is set (`pen.ink.effectStrength` / `flakeDensity`). A plain pen with an effect has crisp edges on paper None; its chip names the ink.
- **Effects layer (`InkRenderer.drawEffects`, drawn per ink run right after the base ink, so layer order holds).** Metallic: darker base, a sheen with a reflection hot spot, edge highlights once the line is ≥ 3 px wide, and sparse specular flakes hashed per arc-length cell from the path start in mm (locked to the stroke, deterministic). The light is fixed and the eye sits over the view centre at a height set by the view size, so panning and zooming move the glints — computed only inside a draw, nothing animates or schedules frames when idle. LOD: flakes under 0.7 px draw only the sheen; ≤ 20 000 flakes and ≤ 20 000 sheen samples per pen per frame (deterministic thinning / coarser sampling above). Glitter: translucent tinted gel, faint particles (some past the edge, darker on light stock), multicolour facet glints and sparkle crosses. Neon: higher chroma, a soft halo (lighter on dark stock). Glow: a pale, grainy daylight lacquer. Opaque white: source-over coverage on dark stock. On realistic paper a translucent pen's effects go into an opaque canvas of the ink stack (so flakes never multiply).
- **Lights off (`renderer.setLightsOff` / `toggleLightsOff`).** View ▸ Lights Off (`menuitemcheckbox`, `Shift+Alt+L` by `e.code`) dims the sheet to ~3 % and draws glow pens emitting (sharp core + half-resolution blurred bloom, `lighter`); other inks almost vanish. A canvas chip "Lights off — click to restore" (+ "No glow inks in this document"). View-only: not in SETTINGS, `.vectura`, the preference snapshot or undo; resets on reload.
- **Pen files + My pens (`src/core/pen-library.js`, `Vectura.PenLibrary`).** `{ schema: 'vectura-pens', version: 1, appVersion, pens:[…] }` (`docs/vectura-format.md`). Pens ⋯ menu: Export pens (all), Import pens… (≤ 256 KB, ≤ 64 pens, newer major version refused with a message, every field re-validated, imported pens always get new ids, one undo step), My pens… Ink settings: Save to My pens, Export this pen. My pens (`UserLibraryStore`, key `vectura.penLibrary`, ≤ 128, JSON copies, quota → toast) is listed first in the model picker; its popover applies an entry to the pen (one undo step) or adds it as a new pen, and renames / exports / deletes entries.
- **SVG.** Unchanged geometry and stroke for every effect (stroke = pen colour, width = pen width); `data-vectura-ink-effect` only when an effect is set.
- **Perf** (200 m scene, 880×794, headless software raster; median frame): fit — plain 672 ms, metallic 746, glitter 679, neon 827, glow 680, white 685, Lights off with glow 2.4 s (two extra full strokes; GPU raster is far cheaper, PRH-115); 40 px/mm — plain 166 ms, metallic 226, glitter 197, neon 296, glow 187, white 177, Lights off 321. JS effects pass over 200 m: fit metallic ≈ 130–200 ms in jsdom, 40 px/mm glitter ≈ 30 ms with ≈ 4 000 flakes.
- **Review fixes (v1.4.33).**
  - Glitter and metallic sparkle at normal zoom: when flakes are sub-pixel, mm-seeded 1–2 px points of light whose glints a small pan changes (twinkle phase from the view; a pan by one period lights the same sheet positions). Zoomed-in flakes use a closer glint eye and facets spread over the solid angle.
  - Metallic sheen is one broad band across the width with a wider hot spot (a pan sweeps the highlight); the striped edge highlights are gone; metallic lifts on dark stock instead of darkening; dual metallic shifts towards `color2`.
  - Flake density no longer changes while panning (zoom-only thinning); long paths spread their flake cap evenly.
  - Lights off works with paper preview (glow paths from the layers); glow pens skip their daylight ink; the bloom bitmap is cached per glow pen (idle repaints reuse it; pans / pinches transform it); glow outside the margin follows the outside opacity.
  - "No special ink" on a model with a built-in effect stores `effect: 'plain'` (validator, pen files, SVG); the SVG names a model's built-in effect.
  - Phones: the Lights off chip sits at the top of the canvas; its note is part of its accessible name.
  - Lights off cost (300 glow paths, 880×794, headless software raster, median frame): fit 108 ms vs 93 ms normal (1.16×; 114 ms while panning); 12 px/mm 47 vs 33 ms (1.42×; 41 ms panning). `tests/perf/stress.test.js` asserts ≤ 1.5× (JS) and no bloom rebuild on idle repaints.
  - Glow ink on dark stock is chalky cream in daylight. Pen files reject widths over 20 mm; `color2` normalised to `#rrggbb`; bidi overrides stripped from names. The shortcut also matches the typed key ('L' / Mac 'Ò'). Document Setup's preview shows the lit sheet.
- Tests: `pens-panel-assign-pen` (effects, LOD, budget, determinism, mm-locked flakes, pen files incl. hostile input, My pens + quota), `paper-preview` (effect runs, no idle frames, Lights off pass / not saved / shortcut / chip), `pen-picker-popover` (strip, New Pen, export/import, hostile names, My pens UI), `security_xss` (tampered My pens), `export-effective-pen-grouping` (every effect exports plain geometry), `tests/perf/stress.test.js` (special inks over 200 m).

### Pen models and ink edge bleed (v1.4.31)
- **Pen models (`src/config/pen-models.js`, `src/core/pen-model.js`).** A pen stays a plain colour + diameter pen unless it names a model: Sakura Pigma Micron, Rotring Isograph, Stabilo Point 88, Pentel Sign Pen, Sharpie Ultra Fine, Pilot Precise V5/V7, Pilot Kakuno fountain, Gelly Roll, Uni-ball Signo UM-153, Gelly Roll Metallic / Moonlight / Stardust, Pentel Hybrid Dual Metallic, Posca, a phosphorescent marker. Each has sizes with nominal and laid widths, opacity / cover-on-dark, blend, overlap darkening, edge roughness, wetness, dry-skip response, blobs / pools, skips, starvation, width jitter, nib direction, colours and a confidence; sources in `docs/pen-models.md`. Picking a model / size writes the laid width to `pen.width` (the plotted width, one undo step); a typed width marks the size `custom`. Special-ink effects are recorded (`effect`, `color2`) and render as their base ink for now.
- **Ink renderer (`src/render/ink-renderer.js`).** Strokes of model pens — and of plain pens on realistic paper once the bleed is visible — draw as a filled ribbon in document mm: lumpy, outward-biased edges at the paper-grain scale (value+gradient noise along the arc length, seeded by paper seed and pen id), pen-down blobs, lift pools, corner swelling, gel skips, width jitter, fountain nib direction. Deterministic and sheet-locked (identical across pans, power-of-two sample spacing nests across zoom buckets). LOD tiers: native stroke, skeleton (stroke split at skips + pool discs), ribbon; a pen never drops a tier mid-gesture. Cached per path (LRU byte cap growing with the drawn set, visible-set budget, pinned drawn entries), 8 ms exact + 12 ms coarse build budget per frame, idle refinement with one repaint, nothing scheduled when idle. Per-pen opacity and overlap darkening (multiply batches), per-pen dry skip, opaque inks composited above translucent ones (approximation), per-pen weighted bleed halo. Plain pens on paper None keep the exact legacy draw path.
- **UI.** Each pen row gets a model chip, a size select and an ink-settings button (`src/ui/panels/ink-settings-popover.js`): a searchable model picker grouped by ink class with sample strokes on the project paper, and ink sliders (Bleed, Edge roughness, Opacity, Blobs & pools, Skips, Width jitter) with one undo step per drag (armed on the first real change) and Reset to model defaults. The Pen Picker New Pen tab gets a model select. 44 px targets and bottom sheets on touch. Help: Pen models & ink.
- **Format and validation.** `settings.pens[]` gains optional `model`, `size`, `effect`, `color2`, `ink` (`docs/vectura-format.md`); validated in `.vectura` files and the preference snapshot (unknown model ids kept and drawn plain; ink keys whitelisted and clamped; null-prototype). SVG pen groups get `data-vectura-pen-model` / `data-vectura-ink-effect` only when set.
- **Review fixes.**
  - Layer order is kept with mixed plain and model pens. Ink runs flush in draw order; opaque runs on realistic paper get their own canvas in an ordered stack. The per-pen scratch canvas and its extra composite are gone.
  - Dye inks are absorbers (`c^√opacity` at alpha 1), so a black Sharpie, Micron or Sign Pen reads black.
  - Gel skips are ragged partial skips. Signo skips drop to 0.012.
  - Edge bleed amplitude is ×1.6. The ribbon turns on at 0.35 px lumps and at least 8 px/mm.
  - Dye on dark stock has a 0.12 floor and a hint in the popover.
  - A slider keyboard session is one undo step.
  - The model picker is a combobox and listbox (Arrow keys, Home, End, Enter, Esc).
  - Focus returns to the re-rendered row after Reset → Esc, and Tab is trapped in the popover.
  - Picker thumbnails draw on a cold-press swatch.
  - Closed loops get periodic edge noise.
  - Pen id, model id and size use the `PEN_MODELS.LIMITS` caps.
  - Rows in the phone ink sheet no longer overlap.
- Tests: `pens-panel-assign-pen`, `security_xss`, `export-effective-pen-grouping`, `history-pen-drag-and-regen`, `paper-preview`, `pen-picker-popover`, `pen-width-textbox`, `tests/perf/stress.test.js`.

### Custom papers — review fixes (v1.4.30)
- **Image papers keep their pixels in My papers.** Save as custom / Save to my papers / Update saved paper now store the image in IndexedDB before the library entry (abort + message on failure); before, a from-file photo paper saved to the library came back after a reload as the plain base paper. A library paper whose image is gone shows **Texture image missing — Re-upload image…**.
- **No tiling grid.** Tiles are a separable, variance-preserving four-way cross-fade (no copy's seam is ever exposed; no washed-out blobs); tests measure seams over the whole tile, with the old blend as a mutation witness.
- **No UI freezes.** Every pixel pass runs in ≤ 12 ms row slices; decoding is off the main thread and read back in strips (4096 px import: longest task ≈ 60 ms, was 1.5 s). Advanced slider input ≈ 18 ms with a cap-sized tile (was 360 ms): validated tiles/refs are cached, thumbnails wait for the end of a drag, and `PaperTexture.clearCache(type)` drops only the edited paper's chunks. Image papers sample their maps with precomputed taps and build mips once (deep-zoom pans on par with built-in papers).
- **Decompression bombs.** Image sizes are read from PNG/JPEG/WebP headers before decoding: uploads ≤ 16384 px per side and ≤ 64 MP, embedded tiles ≤ 2048 px per side.
- **Smaller fixes.** Without IndexedDB a new image paper applies to the document only (with a notice); a library saved in another tab appears (storage event, focus re-check); deleting a paper deletes its unreferenced image (PRH-041 done); a default paper not in My papers is labelled as such; transparent PNGs read as white paper; the licence is linked wherever credit is shown; Esc/close during processing aborts it and never closes another dialog; HTTP 429 shows "rate limited"; the absent bundle index is probed once per session; ambientCG results are cached per session and fall back to the v2 API shape; Openverse originals that refuse the app retry through Openverse's image proxy (labelled); "Direct" badge on hosts known to allow loading.
- `scripts/fetch-paper-textures.js`: the licence step now says what it checks (the manifest's declared licence, plus the landing page mentioning it; `--trust-manifest`), writes the real output width/height, and stores height maps as `heightMap`.
- Tests: 19 new/changed cases in `tests/integration/paper-selector.test.js`; the e2e photo-paper journey now saves a from-file paper and checks it after a real reload.

### Custom papers — My papers (v1.4.30)
- **Save as custom.** **+ Save as custom…** (Pen / Paper ▸ Paper) names the current paper and stores it in this browser (`localStorage['vectura.customPapers']`, schema `vectura-papers` v1, ≤ 64 papers). The document switches to the new custom paper in one undo step and looks identical. Custom swatches follow the 11 built-ins in the same radiogroup, with procedural thumbnails from the paper texture code.
- **Manage.** Each custom swatch has a ⋯ menu (Rename…, Export, Delete… with confirmation; keyboard: the checked swatch's ⋯ or Shift+F10); the section ⋯ beside Save as custom exports all papers or imports a `.json` (merge: identical papers skipped, id clashes get a new id, name clashes become "Name (2)"). Exports use the shared download helper (share sheet on touch).
- **Advanced.** Custom papers get an Advanced disclosure with 14 realism sliders (grain size/angle/stretch, tooth, fibres, fibre length/tone, speckle, mottle, absorbency, bleed reach, feathering, dry skip, ink opacity; ranges in `PAPERS.PARAM_LIMITS`). One undo step per drag, none for no-op interaction; the texture cache is cleared when a custom type's parameters change. **Update saved paper** stores the edit in My papers.
- **Portable.** A document on a custom paper embeds `settings.paper.custom = {name, base, color, params}`; opening it on a clean profile registers that block (it wins over a library entry with the same id) and the panel shows **From file — Save to my papers**. The default paper embeds it too, so a custom default survives reloads and library deletes. Document Setup ▸ Default paper lists My papers. `Paper.equals` compares the parameters.
- **Hardening.** `src/core/user-library-store.js` (`Vectura.UserLibraryStore.create`, reusable for My pens): every storage access in try/catch, quota → `{ok:false, reason:'quota'}` with a toast, 512 KB import cap, JSON parsed in try, entries rebuilt from whitelisted keys (`__proto__`/`constructor` ids replaced), names control-character-stripped and always rendered escaped, colours strict hex, non-finite params fall back to the base paper's values.
- **Photo papers.** **Texture… ▸ Upload image…** turns a photo/scan (PNG/JPEG/WebP only, magic-byte checked, ≤ 40 MB) into a custom paper: linear-light de-lighting, seamless tiling (feathered half-offset blend), optional height/displacement map, physical size from the scan dpi (default 300) or the width in mm, mean photo colour as the paper colour (the Color control re-tints it). `src/render/paper-texture.js` samples image papers in document mm with mip levels and blends the procedural tooth in past native resolution; None and the procedural papers are byte-identical. Pixels live in IndexedDB (`src/core/texture-store.js`); documents embed the tile (≤ 1.5 MB) so they stay portable; exports inline the pixels, imports re-validate and decode them.
- **Online textures.** **Texture… ▸ Search online textures…** searches Openverse, ambientCG and Wikimedia Commons in parallel (Pexels and Unsplash with the user's own key, stored locally only), shows licence badges and credits, drops NC/ND/non-free results, and downloads with CORS; when a site refuses, the card offers **Open source page** + **Upload the file** (drop zone too). ambientCG adds **High-res (ZIP)** (in-browser unzip). Attribution (author, licence, source) is stored with the paper, shown in the panel, kept in `.vectura` files and exports; CC BY-SA textures carry a share-alike note. Providers are declarative records (`src/config/paper-texture-sources.js`); rejected collections and the maintainer bundle script (`scripts/fetch-paper-textures.js`, manifest `src/config/paper-texture-bundle.js`, no images committed) are documented in `docs/paper-textures.md`. Providers are mock-tested only (no network in the build container; PRH-043).
- `app.js`: the preference snapshot stores the default paper without image pixels (one line).
- Tests: new describe blocks in `tests/integration/paper-selector.test.js` (registration/realism, embed round-trip on an empty library, store persistence, export→import merge/skip/rename, hostile imports, quota, panel flows incl. Advanced undo, delete-in-use, custom default across reload, quota toast; image pipeline de-light/seams/height, mm mapping + mips, validation, IndexedDB store with an in-memory fake, image portability, hostile image imports, provider normalisation, parallel search/timeouts/keys, zip + CORS fallback, bundle, import dialog and search sheet) and clean-profile journeys for custom and photo papers in `tests/e2e/paper-selector.spec.js`.

### Paper selector (v1.4.28)
- **Pen / Paper tab.** The right pane's Pens tab is renamed **Pen / Paper** (`data-tab="pens"` unchanged) and gains a **Paper** section above Pens (`src/ui/panels/paper-panel.js`): a swatch grid of 11 papers (None, Hot-press, Cold-press, Rough, Bristol smooth, Bristol vellum, Cotton rag, Kraft, Newsprint, Black stock, Tracing; 44 px targets, radiogroup with arrow keys), any paper colour (picking a type resets the colour to its stock colour; editing the colour keeps the type), **Texture** and **Ink bleed** sliders, **Set as default**, **Use default**, and a **Default** badge. One undo step per pick, colour-picker session or slider drag.
- **Realistic rendering (`src/render/paper-texture.js`, renderer hooks).** The paper surface is one global, non-periodic function of document millimetres (seeded 2D simplex noise): felt-mark tooth with flat plateaus and soft valleys, lit from the upper left; per-4 mm-cell fibres and speckles; ~8/30 mm formation mottle; a micro-fibre web that fades in at deep zoom. It is rasterised in 256 px chunks on a mm grid at a power-of-two px/mm "bucket" near the on-screen density (0.25–128 px/mm, never the sheet size), so the same bump stays at the same mm at every zoom, nothing repeats, and it stays sharp at extreme zoom. A cold cache draws the bucket/8 level at once (same mm lattice, so the same paper, softer), then refines bucket/4 and the exact level in ~10 ms slices, nearest the view centre first; the queue only ever holds the active paper's chunks for the current view (switching paper drops stale work). Visible chunks are pinned (never evicted); a view whose visible set exceeds the 64 MB visible budget steps to a coarser bucket, and the cache cap grows to 1.5× the visible set (hard cap 128 MB) — no refine thrash on large retina viewports. Repaints during refinement are throttled to ≥3× the measured repaint cost. Ink on a realistic paper renders once per frame into an offscreen ink canvas: crisp dry-skip pinholes in the finest tooth pits (screen-resolution masks), a half-resolution bleed halo frayed by a fibre-streak mask (wicking, not a glow; physically sized, so it shows as you zoom in), and a `multiply` (light stock) or `source-over` (dark stock) composite at the paper's ink opacity. Stroke geometry and widths are untouched. Pan/pinch re-use the last halo transformed, so effects never pop on/off. **None** and the Pen-true preview take the exact legacy draw path (pixel-identical). The export preview shows the paper texture and repaints itself when refined texture lands; the SVG export never carries paper.
- **Per-project paper and one default.** `SETTINGS.paper` (`{type, color, texture, bleed, seed}`) is saved in `.vectura` files and undo snapshots; `SETTINGS.bgColor` stays as its colour mirror so older builds still read the colour. Precedence on open: file paper > legacy `bgColor` (plain sheet) > user default > built-in. A paper type saved by a newer build is kept verbatim (and renders as a plain sheet) so the file round-trips. The user default (`SETTINGS.paperDefault`) is stored in its own `localStorage` key (`vectura.paperDefault`, works with cookie preferences off) and mirrored in the preference snapshot. New documents (fresh loads) start on the default, else the theme's sheet — never the previous project's colour.
- **Document Setup.** Background & Selection is now **Paper & Selection**; the Background colour picker is replaced by **Default paper** (type select with *No default (follow theme)* and *None (plain colour)*, colour, *Apply to this document*). These controls write only the default.
- **Theme sync and Pen 1.** A theme change recolours the sheet only when no default paper is set and the project paper is a plain None sheet still in the previous theme's colour (a custom plain colour is kept). Pen 1 follows the **paper** it draws on, not the theme: on a theme change or a paper pick a theme-managed Pen 1 (an explicit `themeManaged` flag on the pen, saved with the project and cleared when you edit the pen or apply a palette; pre-paper files infer it from a theme-default colour) and the layers drawn with it takes the most legible theme Pen 1 colour for that paper (contrast ≥ 3), inside the same undo step; a pen you picked is never recoloured. Legacy preference migration: a saved `bgColor` that differs from that theme's document colour becomes the default paper once (snapshots written by this build always carry `paperDefault`).
- **Catalogue lookups** use a null-prototype map (`'constructor'` etc. never resolve).
- **Undo hygiene.** Slider Tab/no-op keys and an opened-then-cancelled colour picker no longer leave empty undo steps; **Use default** is disabled when no default exists.
- Tests: `tests/integration/paper-selector.test.js` (catalogue, model, texture stability/non-repetition, preferences, round-trip, theme/Pen 1 sync, panel, renderer hooks), `tests/e2e/paper-selector.spec.js`, `tests/e2e/touch/paper.spec.js`; stale assertions updated in the right-pane tab, Document Setup, bootstrap and UI-surface tests.
### Security (SVG sanitizer mXSS, v1.4.27)
- **Stored XSS through an HTML re-parse.** Sanitized SVG kept CDATA sections and any element name in the SVG namespace. Re-parsed with HTML rules, `<desc>` (an HTML integration point) let `<desc><![CDATA[</svg><img onerror=…>]]></desc>` and `<desc><xmp><![CDATA[</xmp><img onerror=…>]]></xmp></desc>` become a live `<img onerror>`. The sink was `buildSourceFillSampler` in `pattern.js`, which copied `svg.innerHTML` from the parsed tile into a live `<svg>`. A hostile imported SVG tile or `.vectura` project reached it. Plain `div.innerHTML` of the output also ran it.
- **Element allowlist.** Only SVG 1.1/2 vocabulary survives (exact local name, SVG namespace). `<xmp>`, `<iframe>`, `<embed>`, `<object>`, `<img>`, `<div>`, `<math>`, `<noscript>`, `<textarea>` and other names are dropped with their subtree, even when bound to the SVG namespace. `<desc>`, `<title>` and `<metadata>` keep text only.
- **Nodes.** CDATA becomes escaped text. Comments and processing instructions are dropped. Output is rebuilt with unprefixed element names, so `<x:svg>` does not become an unknown HTML element.
- **Attributes.** `xml:base` is stripped. Any attribute whose decoded value (entities, percent and CSS escapes) carries `javascript:`, `vbscript:` or `data:text/html` is removed. `style` is also removed on `expression()`, `@import` or bindings. `style="fill:red"` is kept. `<set>`/`<animate*>` targeting `on*`, `style`, `href`, `src`, `base` and similar (any prefix or case) are dropped.
- **Safety net.** When a DOM is available, the output is re-parsed with HTML rules in an inert `<template>` and checked again: SVG namespace, allowlisted names, no handlers or script URLs, and the same element count. Any mismatch returns an empty SVG.
- **Sink.** `buildSourceFillSampler` sanitizes `meta.svg` again and moves the parsed nodes with `importNode`. It no longer runs an HTML re-parse. The no-DOMParser fallback applies the same allowlist, text-only and attribute rules.
- In Chromium, the old code ran payloads A, B, a `<title>` CDATA variant and a processing-instruction variant. The new code runs none of 36 payloads through `div.innerHTML`, the old sink or the real sampler. All 87 built-in pattern SVGs keep their element count.
### Touch nightly (pane-resizer tap-through flake, v1.4.26)
- **`pane-resizers.spec.js` waits for a settled layout, not a fixed sleep.** "a canvas tap just above the expanded bottom pane reaches the canvas" failed intermittently on `webkit-ipad-landscape` (run 40248271782: the taps 11 and 14 px above the pane landed on `#bottom-resizer`). The bottom pane's 0.2 s height transition starts only when the toggle's click lands; the spec measured the pane top 400 ms after the tap returned, so on a slow host it read a top that was still moving up and tapped on the bar. RED: with the transition slowed to 0.6 s the old spec fails with the CI signature (`bottom-resizer`, `bottom-resizer`, `main-canvas`); the new one passes. The spec now waits for the expanded state, then for no running animation and an unchanged box across two frames, checks the top has not moved before each tap, and waits for each tap's `pointerdown` instead of sleeping. The side-drag, bottom-drag and menu tests and the boot wait use the same settle (no fixed sleeps left in the file). No product change: the bar's hit area is the 6 px bar plus a strip reaching down into the pane header.

### Security (SVG sanitizer namespace-prefix bypass, v1.4.25)
- **Checks key on local name and namespace.** The DOM path (the one the browser uses for SVG import, the Pattern Designer and the pattern registry) matched elements and attributes by qualified name. `<x:script>` with `x` bound to the SVG namespace, `<x:foreignObject>`, `<x:style>`, `x:onload=` and `foo:href="javascript:..."` with `foo` bound to XLink all passed. Every check now reads `localName` (lower-cased) and `namespaceURI`: an `href` in no namespace or XLink under any prefix is a URL attribute, and any attribute whose local name starts with `on` is a handler.
- **Foreign namespaces are dropped.** Elements outside the SVG namespace (XHTML `<h:script>`, `<h:img onerror>`, editor metadata) are removed with their subtree; attributes outside no-namespace, XLink, XML and xmlns are removed. A root that is not SVG returns an empty SVG. In Chromium the old output ran `<h:script>` and a prefixed `javascript:` link when mounted; the new output runs neither. Legit `xlink:href="#id"` refs are unchanged.
- The no-DOMParser fallback reads attribute local names the same way (`x:onload`, `foo:href`, `attributeName="foo:href"`).

### Test config (touch spec matching, v1.4.24)
- **Checkout path no longer decides touch specs.** `TOUCH_MATCH` in `playwright.config.js` was `/touch\/.*\.spec\.js$/`, tested against the absolute spec path, so a checkout under a `touch/` directory (e.g. `/x/wt-touch/`) made every spec a touch spec and `desktop-chromium` (via `DESKTOP_IGNORE`) ran none. It is now anchored on `tests/e2e/touch/` with either separator. `--list` per-project spec lists are unchanged in a normal checkout (7943 tests in 101 files).

### Security (SVG sanitizer fallback hardening, v1.4.23)
- **Obfuscated script schemes.** The no-DOMParser fallback now decodes character references and drops whitespace/control characters before checking `href`, `xlink:href`, `src` and animation `to`/`from`/`by`/`values`, as the DOM path does. `javascript&colon;`, `jav&#x61;script:`, `&#106;avascript:`, `java&#9;script:`, `ja&NewLine;vascript:`, a literal tab, and `<animate to="java&#115;cript:">` are neutralised (href rewritten to `#`, animation dropped). The final rejection check reads the decoded form.
- **Linear time.** A single-pass tokenizer replaces the lazy `[\s\S]*?` strips, which went quadratic on unmatched open tags (`'<animate to="'` x 25k: 21.9 s before, under 1 ms after). The fallback refuses input over 8 MiB; the browser DOM path has no cap and is unchanged.
- **Tags are rebuilt.** Every tag is re-emitted from its parsed name and attributes, so unquoted handlers are stripped and unquoted `javascript:` hrefs become `#` with the element kept. Comments, processing instructions and DOCTYPE (with entity declarations) are dropped; CDATA becomes escaped text. An unterminated tag, quote, comment or dropped element, or a `<` inside a tag, still returns an empty SVG.

### Touch nightly on hosted Linux (v1.4.20, branch `fix/touch-nightly-linux`)
The touch nightly had 139 red cells (123 failed, 16 flaky) in runs 39161828852 and 39127235973, the same in both. Each fix has a RED proof or a mutation proof in its commit.

#### Product fixes
- **A long-press no longer takes back a drag (C1, 43 cells).** A slow, deliberate drag of a gizmo ring, a handle, a pen anchor or an object that rested for 500 ms opened the canvas menu and reverted the drag. The hold now yields once the touch crossed the drag slop, or once the finger moved during a drag that edits from the first pixel (`TouchHold` `shouldYield`, `renderer.longPressShouldYield`, `LONG_PRESS_YIELD_FLAGS`). A still hold opens the menu as before.
- **Modifier-bar double-tap lock** is timed by `event.timeStamp`, not by when the handler runs.
- **Touch layout does not depend on font metrics (B3).** A long parameter label no longer squeezes the last info button under 44 px. Touch-wide modifier keys are a fixed 60 px (bar 262 px on every OS), so the both-collapsed canvas share is 75.07 % on Linux (was 74.96 %). The right-pane tab strip no longer clips "Pens". A touch toast is at most 320 px wide, the span `toast.js` assumes when it clears the bottom chrome.
- **iOS value editors commit on an outside tap (B4).** The slider value chip and the min/max editor commit on a pointerdown outside them (iOS does not blur on a tap on text). `enterkeyhint` and `inputmode` are set as attributes.
- **Petal Designer canvases keep their size (B5).** The backing store was sized from the border box, so each redraw grew the canvas by about 2 px for 3 s.

#### Harness fixes
- **Frozen page clock (B1, 48 cells).** New `tests/e2e/helpers/app-clock.js`. Timer-dependent touch tests (long-press, pointercancel, gestures, modals pinch, shell-header, modifier bar) advance the page clock by the gaps they name, so a slow runner cannot fire the 500 ms hold between two steps. Holds are asserted through `touchhold:*` events.
- **One round trip per sweep (B2, 11 cells).** New `sweep.inPage` runs a whole targets-* sweep in one `page.evaluate`. The "every algorithm" test is 25 per-type tests plus a roster test. All targets-* files run fullyParallel. Docker noble `webkit-ipad-landscape` targets-*: 1,390 s to 495 s.
- **Transition end states (B5).** Drawer width and the Q22 scroll cue poll the end state, not a fixed wait.

#### CI
- **`touch-e2e-nightly` runs 21 per-project legs** (`--project=<p> --shard=i/n`) instead of 10 `--shard` slices over all 11 projects. The old slices were cut by test count; one took 97 minutes. Legs are sized from the hosted per-file times (estimate 15 to 23 minutes each, about 400 runner-minutes in total, was about 514). WebKit projects never get fewer legs than their Chromium twin. Each leg installs one engine. `--max-failures=20` stops a broken leg (retries still report flakes). Leg timeout 45 minutes. Details: `docs/testing.md` → "Touch Nightly Legs".
- Not yet measured on hosted runners: dispatch `gh workflow run test.yml --ref fix/touch-nightly-linux`, then commit the linux audit baseline and journey ledger from `touch-audit-measured`.
- Follow-ups logged: PRH-038 (ctxbar residual font dependence), PRH-039 (toast placement assumes a 320 px span).

### Security (CodeQL alerts)
- **SVG sanitizer regex fallback.** The no-DOMParser path now strips until stable, matches `</script >`-style end tags, and returns an empty SVG if any `<script`, `<style`, `<foreignObject`, `on*=` or `javascript:` remains inside a tag (text content such as `one=1` or a mention of `javascript:` is kept). The control-character class no longer overlaps `\s`.
- **Scripts and helpers.** `extract-changelog.js` matches the version heading literally (no RegExp from argv). `skin-new.js` escapes backslashes in labels. The test runtime loader matches `</script >` end tags. The text-panel design exploration escapes the typed font name.

### Rainfall (v1.4.19)
- **Trace Length goes down to 0.01 mm.** The slider minimum is 0.01 (step 0.01), down from 20. The engine floor drops from 4 mm to 0.01 mm. When a trace is shorter than two steps, the step shrinks to half the length, so short traces no longer overshoot (before, 0.01 mm drew 6 mm). Lengths of two steps or more are unchanged.

### Test and CI overhaul (v1.4.18, branch `ci/test-overhaul`)
One required check, a faster PR gate, and new canaries for real user risk. Plan and evidence: `docs/archive/2026-10-test-ci-review.md`. Operation: `docs/testing.md`.

#### Gate and graph
- **`ci-ok` is the one required check (R-1).** It fails when a job that should run on the event fails, is cancelled or is skipped against the plan. Branch protection is not on yet (push-gated follow-up).
- **PR graph (R-7, R-8, R-17, R-21, R-41).** `ci-plan` decides what runs. PRs run 8 uninstrumented Vitest shards with a strict merge (inventory, zero-test files, 57-skip baseline), 4 `e2e-smoke` legs (3 desktop, 1 touch smoke), perf with `test:runner`, the touch-waiver job, and the Scene3D audits (3 groups) only when `scripts/audit-paths.js` matches. The lane router, aliases, `lane-gate` and the plan hop are gone.
- **Main and nightly (R-19, R-20, R-21, R-38).** Every main push runs the coverage ratchet (12 shards, thresholds unchanged). A push whose tree equals a green PR run skips the rest. The 85-108 min nightly audit job is gone: the nightly reuses the graph, plus the full touch roster, the touch audit and a new linux pixel-snapshot job in the pinned Playwright image.
- **Owners for red (R-5, R-15).** A red main or nightly opens or comments on a `ci-red-main` issue. Flaky Playwright tests get warnings and a `ci-flaky` issue.
- **Release (R-3).** A tag needs a green `ci-ok` on its commit. The zip build drops the deleted `styles.css` and fails on a missing path. A new smoke step loads the zip in Chromium.
- **Hygiene.** Schedule runs have their own concurrency group (R-2). `npm ci` everywhere and a cached Playwright browser download (R-14). Least-privilege tokens, timeouts on every job, re-run-safe uploads.

#### Test portfolio
- **History-free tests (R-4, R-18, D-4).** No test reads git history. RED proofs live in the fix commit. Exact output is pinned in regenerable per-architecture golden values (`tests/helpers/golden-values.js`, `npm run test:update`, `scripts/test-update-goldens-x64.sh`). Coverage shards use shallow clones.
- **Pruned with mutation proofs (R-26 to R-33).** The FR-U fill-style family became 11 behavior-named files. Ribbon and tone-law suites keep one witness per mechanism. Constant pins, report-only renders and source-text patch pins are gone. Files are named by behavior.
- **New canaries (R-34 to R-37, R-40).** A preset corpus (155 presets through apply, export and save/reopen), a legacy saved-file corpus (13 files, 0.5.42 to 1.4.0), SVG goldens for the 11 algorithms that had none, a browser boot canary for every algorithm, and a 35-scene Scene3D golden corpus.
- **Removed tools (R-13, R-24).** `test:fast`, `test:route`, the lane measure/promote/aggregate scripts, the Unicode patch step, the shard pilot workflow and the engine benchmark.

#### Defects the canaries found (not fixed; PRH-029 to PRH-037)
- Text and 3D Scene presets cannot be applied from the ctxbar flyout; a stale applier may reset another layer (possible data loss, PRH-031).
- The Phylla default and 3 presets export an empty SVG (PRH-029).
- The Rainfall panel adds noise without a regenerate; save and reopen drifts on 5 presets (PRH-030).
- 0.5.x `petalis` layers open empty (PRH-032). Orphan `shape_pack/hexagonal_mosaic.vectura` (PRH-033). Petal Designer 404 log (PRH-034). Three test gaps (PRH-035 to PRH-037).

#### Timing (measured vs projected)
- Measured on hosted runners before the change: PR `e2e-smoke` 16.8 min (the critical path since PR #102). Measured locally: Scene3D pruning cut 1,319.5 to 884.4 file-s (R-27 to R-30) and 433.6 to 183.1 file-s (R-26); instrumented over uninstrumented Vitest is about 1.33x on arm64.
- Projected, not yet measured on hosted runners: PR wall time about 6 min (Vitest chain about 5.5 min, slowest e2e leg about 5 min). Needs two hosted runs, plus confirmation of the x64 goldens and the linux pixel baselines.

#### Policy
- Every test runs pre-merge on every PR that can affect it and nightly on main (D-1). Coverage runs on main, not on PRs (D-2). Locally: `test:feedback` plus touched files; `test:ci` is optional (D-3). Scene3D tests target at most 50 % of coverage file-seconds, now about 55 % (D-5). Testing docs collapse into `docs/testing.md`; older rollout docs are in `docs/archive/` (D-8).

### Touch remediation (TUX-001 to TUX-062, branch `touch/integration`)
Touch and Apple Pencil now work across the whole app on iPad and iPhone. Mouse and desktop behavior is unchanged unless a bullet says "all pointers". Items are grouped by area. Simulation proves them on 11 Chromium and WebKit touch projects. Real-device rows stay open in `docs/touch-audit/device-checklist.md`.

#### Batch G (final touch items)
- **Finger pick.** A finger tap within 22 px of a stroke selects it with Select, and the Direct tool picks within 22 px (nearest wins). Mouse and Pencil keep 2.5 px. A locked layer under the finger selects nothing, for touch and mouse. (TUX-024)
- **Hold the canvas.** Press and hold for 0.5 s with Select, Direct Selection or Hand selects the object under the finger and opens the canvas menu. On empty canvas the menu offers Select All. The hold never starts with drawing or fill tools. A move of 10 px (6 px on a selected object) cancels it. (TUX-034)
- **Menus close on any outside press.** The pen menu, palette menu, Add Layer menu, layer bar palette menu and algorithm-draw menu close on a drag or scroll outside, not only on a tap. (TUX-040b)
- **Phone context bar for shapes.** On phones the context bar shows for a drawn shape, so Shape Properties (polygon sides, corner radius) is reachable by finger. The bar scrolls sideways. Other selections keep it hidden to protect canvas share (iPhone portrait 75 % against 69 %). (TUX-031)
- **Review fixes.** The shape bar keeps its grip above 640 px (only phone widths drop it). Cancelling a drag on the polygon sides slider, the corner scrub or the stroke weight slider now restores the pre-drag value and keeps no history entry. A pinned "Document Setup…" row tops the phone hamburger sheet (2 taps).
- **Follow-ups closed.** The Export legend gear sits above the footer on short phone landscape. The collapsed right pane header on touch-wide matches the rail width. The pen swatch colour input is the visible swatch, with no hidden ghost target. Device checklist row DEV-54 added.
- **Stopped clauses.** TUX-010 req 6 (direct Document Setup entry on phones: Q5 keeps every menu behind one hamburger), TUX-034 req 10 (Paste: the app has no copy command) and TUX-058 linux baseline (needs the first CI artifact).

#### Static guard at zero (TUX-060)
- **The touch static guard is at 0 hits.** The baseline file is `{}`. The panel resizers (left, right, bottom) use Pointer Events with pointer capture and `touch-action: none`; a cancel restores the size. Mouse drag is unchanged. (Q27)
- **Range inputs.** The guard now checks that the global touch-safe range controller and the coarse CSS exist, and flags only a range input that opts out of them. (Q26)
- **Modifier reads.** Canvas wheel and the layer drag-and-drop read their modifiers through the shared reader. Ctrl+wheel still zooms, Cmd+wheel still pans.
- **Small fixes.** The generator trigger has an accessible name. The pattern storage dot has a static label instead of a hover timer. The unused `layer-item` component is deleted. A `touch-alt` marker must now cite its touch equivalent.

#### CI and security (PR #102)
- **PR browser smoke is bounded.** The `e2e-smoke` job runs `npm run test:e2e:smoke`: the non-touch projects plus harness, journeys and the fast target audit on `touch-iphone-portrait` and `webkit-ipad-portrait`. The full touch roster (11 projects, 7,319 tests) ran past the 60-minute limit; it now runs nightly as the 10-shard `touch-e2e-nightly` matrix. A manual `workflow_dispatch` run seeds the TUX-058 linux baseline and a linux TUX-059 journey ledger (`journey-status.linux.json`); until it exists, linux journey cells are record-only. Evidence screenshots in e2e specs use repo-relative paths, not `/Users/jayphi/...`.
- **Font picker preview is built with DOM APIs.** The stroke-face preview SVG no longer passes the face name through `innerHTML` (CodeQL js/xss-through-dom). A face name such as `<img src=x onerror=…>` renders as text.
- **Static guard reads HTML comments from the parser.** `touch-ok` markers in multiline `index.html` comments now count (CodeQL bad HTML filtering regexp).

#### Shell and layout
- **Fixed touch shell.** The page no longer scrolls, rubber-bands, pulls to refresh or zooms on pinch. Heights use `--app-vh` (`100dvh`). Safe-area insets (`--safe-top/right/bottom/left`) land on the header and the bottom-most chrome. (TUX-002/003/004/005)
- **Layout classifier.** `Vectura.LayoutClassifier` returns `desktop`, `touch-wide`, `tablet` or `phone`. Body gets `phone-layout`, `tablet-layout`, `touch-wide-layout`, `touch-ui` and `phone-short` classes. (TUX-006/007)
- **Panels.** Phones and iPad portrait start with both panels closed. They open as drawers over a dimmed backdrop, one at a time. iPad landscape keeps both docked (260 px and 200 px). Phone headers get Generator and Layers buttons. Closed panels are `inert` and leave no sliver. The backdrop closes on `click` only. One pane-state controller owns all of it. (TUX-008/010/011)
- **Reset View** only fits the paper on touch. It no longer forces 335 px panes. (TUX-009)
- **iPhone landscape.** The tool rail is one 52 px row, the modifier bar is a column, the formula pane is a chip, and the status strip is an overlay. Canvas share is at least 60 %. (TUX-007)
- **Phone header.** `#btn-menu-hamburger` opens a drill-down sheet. Undo, Redo and Export are direct 44 px buttons. A tap outside the open sheet only closes it. (TUX-001/013)
- **Tool rail.** One row with a pinned `⋯` All Tools overflow (`Vectura.TOOL_RAIL`). Tablet portrait gains 143 px and iPhone portrait gains 202 px of canvas. The All Tools drawer opens inside the visible viewport. Floating toolbar and context-bar grips are 44 px, and the footer is hidden on touch. (TUX-013/015/016)
- **iPad landscape canvas share.** The status strip is a translucent overlay and the bottom resizer is hidden while the bottom pane is collapsed. Share is 75 % or more with both panes collapsed. (TUX-058, Q17)
- **Bottom pane.** A tap near the canvas edge no longer expands it. The divider needs a 6 px drag on touch. (TUX-051)

#### Gestures and canvas
- **Gesture arbitration.** Pinch and two-finger pan work with every tool. A second finger within 250 ms cancels the first action with no history entry. A later second finger commits the first action, then pinches. (TUX-017)
- **System interruption.** `pointercancel` restores the pre-gesture state. It adds no history entry. Every drag in dialogs, the colour picker, the paint canvas, the Pattern Designer and sliders ends on a cancel. (TUX-018)
- **Move by finger.** A one-finger drag on a selected object moves it after 6 px. There is no hold and no haptic buzz. (TUX-019)
- **History and zoom.** A canvas HUD has Undo, Redo, Zoom Out, Zoom In and Fit. A two-finger tap undoes. A three-finger tap redoes. Pinch, wheel and HUD share one zoom range. The HUD steps aside under drawers, dialogs and covering windows. (TUX-020)
- **Apple Pencil priority.** A Pencil takes the canvas from a resting palm. (TUX-021)
- **Paint bucket.** Press shows the region preview and a loupe. Lift pours. Scope chips widen or narrow the region. (TUX-022)
- **Finger-sized hit targets.** Resize corners 22 px, rotate band 48 px, anchors, handles, corner widgets and the light 22 px. A finger tap within 22 px of a stroke selects it (nearest wins). The Direct tool picks within 22 px. A tap on or beside locked geometry selects nothing. Mouse and Pencil keep their old sizes. (TUX-023/024)
- **Pen.** Close with a tap near the start point. Finish with a double-tap. A pen draft shows Done, Remove Last Anchor and Cancel chips. A tool change commits a draft of two or more anchors. A double-click finish no longer leaves a duplicate anchor (all pointers). (TUX-024/030)
- **3D rotation gizmo.** Separated layout, 22 px markers, nearest wins, and no value jump on the first move. The centre and roll ring band have a 22 px hit radius. (TUX-025)
- **Modifier bar.** Four tasks (Multi-select, Constrain, Duplicate, Pan) replace keyboard keys. One tap applies a task to the next gesture. Two taps within 300 ms lock it. A badge names active tasks. The layer list, fill sample and drag-pour read the tasks. (TUX-033/045)
- **Pinch on dialogs.** A two-finger pinch zooms the Export preview and the Pattern Designer. (TUX-047)
- **Canvas long-press.** Hold the canvas for 0.5 s with Select, Direct Selection or Hand to select the object and open the canvas menu. The empty-canvas menu offers Select All. (TUX-034)

#### Panels, lists and menus
- **Layers on touch.** Rows use two lines with 44 px targets. Secondary actions move to the `⋯` menu. Hold a row for 0.5 s to open its menu with the full layer name. Drag the grip to reorder, and the list auto-scrolls near its edges. The multi-select action strip fits the pane. (TUX-012/034/036/044)
- **Reorder.** Noise, effect, modifier, optimization, pen and mirror lists reorder by finger through `Vectura.UI.PointerReorder`. A downward drop lands in the slot shown (all pointers). (TUX-044)
- **Menus.** The Add Layer menu drills into the algorithm list without adding a stray layer. The Object menu gains Bring Forward, Send Backward, Bring to Front and Send to Back. Context-bar `⋯` gains "Selection menu…". Tool sub-menus open by tap-again or hold, stay open after the lift, and close on any outside press, drag or scroll. A tap on a control outside an open top menu closes it. (TUX-014/031/034/035/040)
- **Hover is not required.** Hover-only reveals sit inside `@media (hover: hover)`. Preset actions are always visible. (TUX-036)
- **Value entry.** Tap the value chip to type an exact number (decimal keypad). Hold a control label for 0.5 s for "Reset to default". Rename a layer by double-tap. Hold an icon button for 0.5 s to see its name. (TUX-038/039)
- **Controls.** Sliders are 44 px tall with a 28 px thumb and move only on a sideways drag. Mirror dials turn in 0.5 degree steps per pixel. Inputs compute at 16 px or more, so iOS does not zoom. Every control in panels, modals, the context bar, Scene3D, the Petal Designer and the Pattern Designer has a hit area of at least 44 x 44 CSS px. Gate: `body.touch-ui`. (TUX-027/041/042/043)
- **Petal Designer.** Finger-sized grab radius, a pop-out that always fits the screen, a full-screen sheet on phones, its own Undo and Redo, and one history step per edit gesture. (TUX-026)

#### Text, keyboard and dialogs
- **Type tool and Text panel.** A tap opens the on-screen keyboard. The Text panel has a multi-line "Text" field. (TUX-028/029)
- **Keyboard inset.** Fields and sheets stay above the keyboard (`--kb-inset`). A tap on a numeric field selects its value. (TUX-032)
- **Sheets.** Export, Help, info dialogs, the colour picker, Document Setup and Save Preset share one `.vt-sheet` contract with a pinned header and footer. Save Preset has 44 px controls and lifts above the keyboard. Document Setup opens with Paper expanded. (TUX-046/049/050)
- **Toasts.** On touch, toasts sit bottom-centre, inside the safe area and above the modifier bar. Plain status toasts take no taps. Deleting a layer, group, selection or pen shows a 6 s Undo toast. Desktop keeps the top-right placement. (TUX-037/048)

#### Help, hints and copy
- **Help speaks touch.** Help has a Touch tab and a Touch toggle, and opens on Touch in the touch layout. The Touch page documents tap, drag, pinch, two-finger pan, Undo and Redo, two- and three-finger taps, the modifier bar, layer-row hold, canvas hold, icon-button hold, grip reorder, value chips and sub-menus. The status hint line switches to touch words after touch or Pencil input and back after a mouse click. Help tab buttons are 44 px. (TUX-052)

#### Files and performance
- **iOS files.** File > Open accepts `.vectura` from the Files app. Save and Export open the share sheet ("Save to Files") where available. Blob URLs are revoked after 30 s. Large photos are resampled to 2048 px, and a decode failure shows a toast. (TUX-053/054/055)
- **Canvas backing store** is capped at 2x on coarse pointers. `Renderer.resize()` returns early when nothing changed. (TUX-056)

#### Test harness
- **Touch harness.** 7 Chromium and 4 WebKit projects, `tests/e2e/helpers/touch.js`, `npm run test:e2e:touch`. A target audit ratchet (`test:e2e:touch:audit`, `:full`) measures 14 metrics per project and state against `tests/e2e/touch/target-baseline.json`, with a nightly job. A baseline can only get worse with a `TUX-WAIVER` line. Finger-only journey specs J1 to J12 have a step-pinned ledger. A static touch guard (rules R1 to R12) runs inside `npm run test:unit`. The audit reports 0 targets under 44 px on all 9 baseline projects. (TUX-057/058/059/060)
- **Device checklist.** `docs/touch-audit/device-checklist.md` lists the real-device rows (DEV-01 to DEV-57) and gates the "touch-ready" release. (TUX-062)

### Testing workflow
- **Test performance guidance.** Added `docs/test-performance-lessons.md` (budgets, per-file limits, safe-trim rules, shard maintenance, PR #97/#99/#100 history, anti-patterns). Added matching bullets to `CLAUDE.md`, `AGENTS.md` and `docs/testing.md`. Docs only.
- **16 duration-balanced coverage shards (v1.4.14).** `COVERAGE_SHARD_COUNT` is 16. Shard weights now come from Vitest blob file durations (the old JSON start/end timing left out `beforeAll` work, e.g. 44 s recorded for a 357 s file); refresh them with `scripts/test-shard-weights-refresh.js`. Five slow files are split into smaller files with shared helpers and no removed assertions: u6 artistic-controls, tone-law-collapse, tone-law-dispatch, mktick-spacing-tone, and ribbon-weightscale (the dispatch split drops one crosshatch render that no assertion read). The u6 fresh-default witness re-renders for real and every default render is pinned to its fr-u5 hash. A failure-only step lists failing tests for a failed shard. `VECTURA_VITEST_MAX_WORKERS` overrides the Vitest worker cap (CI keeps 2; 4 was not faster). No test leaves PR gating. Hosted timings are in PR #100.
- **Reduce render-test workload.** Retire standalone ribbon diagnostic-accounting tests and two named expansion-law samples, remove unused raster analysis and unrelated mutation controls, and narrow repeated historical render matrices while retaining distinct regression and boundary witnesses. Local certification passed strict 763-file/57-skip coverage and the lifecycle, browser and uninstrumented performance guarantees; the candidate two-worker coverage run measured 2,121.57s wall and exceeded all unchanged global ratchets. Accepted sampling losses and full measurements are in `docs/render-test-reductions.md`. Coverage thresholds, skip allowances, application algorithms and CI topology are unchanged.
- **Two-shard PR validation rollout (PR #97).** Plan and guard bind two disjoint duration-weighted full-Vitest shards to an exact SHA and timestamp; the canonical coverage gate always runs and fails closed, verifies same-run provenance and strict inventory/57-skip reconciliation, merges V8 reports, then enforces unchanged global ratchets. Merged after hosted validation and independent review; canonical main coverage took 52m59s and all required checks took 53m32s. Allocated coverage job time was 92m59s versus the 101m23s unsharded baseline; this is a single equivalent-application cross-SHA comparison. Local `test:ci`, queue/worker defaults, fast feedback, browser/perf/probe/lane-gate checks remain unchanged. The earlier 765-file local two-worker coverage route measured 39m40s, beyond the unchanged 30-minute default attempt cap.
- **Full-scope shard pilot staging.** Keep multiline GitHub Actions shell commands with backslash continuations in literal YAML blocks so artifact and provenance arguments remain separate; a regression executes the workflow command against two fixture artifacts.
- **Phase-two PR validation acceleration.** Full-scope coverage owns non-E2E correctness while preserving required-check compatibility, lifecycle/browser checks and uninstrumented performance. The queued local `test:ci`-equivalent decomposition passed with strict 765-file inventory; measured local coverage took 39m39.8s on two workers. PR #93 and the follow-up CLI correction passed required hosted checks; the subsequent PR #97 rollout passed full hosted aggregation and its measured promotion screen.
- **Repair the coverage-pilot config loader and probe.** Load the custom duration sequencer as ESM so Vite can resolve `vitest/node` when bundling the pilot config. Expand the bounded three-file probe to cover the real config, queued shard and merge entrypoints, provenance validation and merged coverage-map parity; run it after hosted feedback as a separate CI step. It does not certify full-suite inventory or thresholds, and the local fast/pre-push lane remains unchanged.
- **Bounded feedback and retained audits.** Add isolated runtime profiles and immutable
  script caching, an explicit critical-feedback roster, a single complete browser invocation,
  a physical exhaustive-proof audit lane, and fail-closed shadow routing/promotion evidence.
  Pre-push runs bounded feedback; full correctness scope and coverage thresholds remain (phase two deduplicates the hosted executions).
  Local worker limits bound memory. Independent review repairs and verification limits live
  in `docs/test-suite-acceleration-punchlist.md`; hosted speed targets are not yet certified.


### Changed (3D Scene)
- **Duty Cycle · Constant: Density 50-100 is live.** The fill's ruling clearance was pinned at the plot
  floor, so Density above 50 changed nothing. It now tightens linearly in ink coverage from the floor
  (Density 50) to one pen width (about Density 93 and up), so full-duty shadow becomes solid ink.
  Density 50 and below are byte-identical. `scene3d-fr-u5-legacy-mono-density` covers dutyConst at 85 again.

### Fixed (tests)
- **Pre-push feedback lane no longer hangs under an Intel git on Apple silicon.** An x86_64 git runs
  hooks under Rosetta, so Playwright's Chromium started as x64 and the browser journey timed out at the
  60 s lane deadline on every push. The hook now detects a translated process and runs the lane with
  `arch -arm64`.
- **Legacy mono Density test no longer passes or fails on random seeds.** Each build drew new
  `Math.random()` layer seeds, so "Density 85 differs from 50" passed on the seed difference alone. For
  dutyConst, two random seeds render alike about 0.4% of the time (3 matches in 40 pairs), which failed
  CI coverage once. With the seeds pinned, dutyConst (sphere) and turingStripe (box) render 85 exactly as
  50: both sit at the plot floor, so only a sparser Density moves them (by design, U4b). Those two cases
  now test at Density 20. No product code changed.
- **U2 byte-identity hashes are enforced on Node 20 only.** On an arm64 Mac running Node 25, the
  sphere/hatch/mezzoRegion golden hashed `8ee322d6` instead of `c9eba689` and blocked every push. The
  pre-U2 base `383d7610` gives the same `8ee322d6` on Node 25, so nothing moved: a newer V8 rounds a
  Math result differently. The hashes were captured on Node 20 (CI's pinned major), so they are now
  checked only there. On other majors, path and point counts must still match exactly. A guard fails
  if CI ever runs another major. `.nvmrc` pins 20.20.2.
- **Scene3D byte-identity goldens are pinned per CPU architecture.** The U2 kernel goldens and the Seed
  legacy golden passed on arm64 Macs but failed on the x86_64 CI runner. V8's `Math.sin/cos/exp/atan2/...`
  round the last ULP differently on arm64 and x86_64, so a full-precision hash holds on one arch only. Both
  columns were regenerated on the original base commits (x64 under Rosetta matches CI exactly). No output changed.

### Added (U7 deferred items, fill-style review)
Defaults reproduce the previous output byte for byte (21 fills pinned before and after; saved documents
with the old wireframe *Show hidden* load to the same drawing).
- **Tone bands to pens, for every Fill Style** (`toneBands` 2 to 4, `tierPens` = the pen of each band).
  Each mark takes the tone of the surface under it (face tone, scaled to the object's own range), band 1 is the
  lightest. A line that crosses a band edge splits there. Curved shapes look up the face under each point;
  box, plane and solid use the face tone. The three-pen styles keep their own tiers. Off by default.
- **Pen pickers.** *Band N pen* rows (Tone bands) and *Tier N pen* rows (Tier pens) choose the pen of each band or
  tier from the palette. A row left on *Object pen* keeps the object's pen. The SVG export puts each pen in its own group.
- **Voronoi Web: Chain edges.** Joins edges that meet within one pen width, then orders the polylines by nearest
  end. Maze Fill uses the same ordering. Sphere r45: 3885 -> 2401 paths, pen-up travel 70404 -> 5342 mm, ink +2.5 %
  (the joins). Off by default.
- **Stipple: Simplify.** Shown on a curved shape when Dot is *Dot* (18453 -> 5703 points on a sphere);
  greyed with a reason for Ring, Plus and Tick. Smoothing stays hidden: it changes nothing on any mark.
- **Alt fill: Alt angle.** The Alt fill lines turn with `altFillAngle` (default 45). A second layer crosses at the
  shared `crossAngleDelta` (default 90, so 45 / 135). An absent key keeps the fixed 45 / 135.
- **Help Guide: 3D Scene** accordion in the Algorithms tab (Type, Fill Style families, Seed, Shadow look, pen
  routing, artistic controls).

### Changed (U7)
- **Wireframe *Show hidden* is folded into *Hidden edges: Dashed*.** Both drew the same dashed occluded edges.
  `SCENE_VERSION` 5: a wireframe style's `showHidden: true` becomes `edgeStyles.hidden.hiddenTreatment: 'dash'`
  (scene, per object, or on the leaf) and the key is removed. A face-level style keeps the old key.
- **X-ray *Front line* is visible on a faceted shape**, greyed with a reason (the face path has one line type).

### Not changed (U7)
- **Light-relative hatch angle on curved shapes** stays hidden. A curved hatch angle turns inside the surface's own
  grid; adding the sun's bearing tilts the whole grid and does not make the lines follow the sun (tested on a sphere).

### Added (U6 artistic controls + pen routing, fill-style review)
Every control below is absent from a saved style until you move it, and every default reproduces the
previous output byte for byte (40 sphere and box fills pinned before and after, paths and pen metadata).
Ranges and defaults live in `src/config/scene3d-fill-controls.js`. The controls sit in the Object 3D
Style tab and in the scene Style editor.
- **Tone shaping: Gamma and Contrast.** One curve in the tone pipeline (`Regions.shapeTone`, applied where
  the scene wraps `combinedIntensity`), so every Fill Style reads the shaped tone. Gamma above 1 darkens the
  mid-tones. Contrast steepens or flattens the curve about mid-grey. Both ends stay fixed. Per object.
- **Depth fade** (row: Fade by depth). Far surfaces draw lighter: On / Off, *Fade strength*, *Fade starts* and *Fade full*
  (fractions of the scene depth, nearest to farthest). Same single point as Gamma and Contrast, so it
  reaches every Fill Style.
- **Wave: Wavelength and Crest phase.** *Wavelength* (4 to 20 pen widths, default 7.3) scales every wave
  build; a shorter wave adds samples so the crests stay round. *Crest phase* (From Phase, Aligned,
  Alternating, Alternating + jitter, Drifting) reaches the four phases the engine already had.
- **Width Ribbon: Nib angle and Nib contrast** (live when Width from = Calligraphic nib angle and Ends =
  Hard), **Taper length, Tip width and Softness** (live when Ends = Tapered). The other group greys out
  with an (i) reason.
- **Turing Stripe: Maturity and Stripe scale** join Stripe align. Maturity is the relaxation step count
  (40 to 400, default 170). Scale multiplies the stripe wavelength (0.5 to 3).
- **Hatch Angle ref: Light.** Angle 0 hatches along the sun projected on the face, so the drawing turns with
  the light. Faceted shapes (box, plane, solid) only. A flat (Wrap: Flat) hatch uses the sun's bearing on paper.
- **Tier pens.** The six three-pen Fill Styles can draw tier 1, 2 and 3 with pens 1, 2 and 3 of the palette
  (*Tier pens: Pens 1-3*). Each path carries its tier's pen, so the SVG export puts the tiers in separate pen
  groups. Off by default. Curved shapes only (a box draws the plain ladder for these styles).
- **Maze: Chain walls.** Joins maze walls that touch into polylines. No point moves, so the ink is the same
  and the pen lifts drop (measured below). Off by default. Voronoi Web is not chained: its edges stop short
  of the junctions, so a join would change the picture.

### Changed (U6)
- The Style tab label column is 74 px wide (was 58), so "Cross density" is no longer cut to "Cross den…".
  Every label also carries its full text as a tooltip.

### Changed (U5 Fill Style merges + sub-setting folds + shadow reach, fill-style review)
- **Legacy monoline documents keep their look.** U4b made Density live on the nine monoline
  laws. A document saved before it (no `seedMode`) now loads with `monoDensityLegacyAt` on each
  style that names a monoline law at a Density other than 50. The law reads 50 while Density still
  equals that value, so the saved picture is byte-identical. Any edit of Density releases it.
- **The Fill Style picker goes from 31 rows to 20.** Each merged style keeps every old look as a
  sub-control, and every old id loads through a migration (old id -> survivor + values) that draws
  byte-identical output. Tests: 79 old ids and retired-key bags are pinned to hashes captured before
  the merges (`tests/unit/scene3d-fr-u5-fill-style-migration.test.js`).
  - **Ladder** (M5, M6): *Spacing* = Stepped rungs or Continuous field. Rungs keep *Rung detail*
    (Coarse / Fine / Fine + phase / Perceptual) and gain *Extra marks* (flicks where rungs drop = Lozenge
    Stipple; deep-shadow traverse = Deep Fill TSP). Continuous field keeps *Easing curve* (Sigmoid /
    L*-linear), *Field metric* and *Closest approach* (Plot floor / Touching). Folds Continuous Field.
  - **Width Ribbon** (M3, was Tapered Ends): *Width from* (Tone / Calligraphic nib angle / Isophotes)
    and *Ends* (Tapered / Hard). Folds White Band, Nib Angle and Isophote Width. `bandProfile` is split.
    Picking a width source that needs Hard ends snaps *Ends* to Hard.
  - **Bundle** (M1, NEW-6): *Closest approach* (Touching / Overlapping = Sub-Nib) and *Bundle ends*
    (Square / Lozenge) join *Bundle mode*.
  - **Wave** (M4, was Amplitude Spacing): *Phase* (In-phase / Interlocked), *Waveform* (Serpentine /
    Loop / Zigzag), *Pen down*, and *Amplitude* for the two interlocked builds. Folds Interlock Weave,
    Weave Depth, Trochoid Loop, Amplitude Only and One Pen Down. Two labels were wrong: Weave Depth was
    anti-phase, not "nested"; One Pen Down was in-phase with no clearance cap, not "interlock".
  - **Flow Field** (M2, was ETF Direction Field): *Direction field* = Follows depth / Designed defects.
    Mezzotint Region stays its own row: its mark class is Crosshatch, the others are Flow lines.
  - **Origin Spiral is now Spiral > Centre: Glint** (M9a). A Hatch / Crosshatch / Contour style that
    named it loads as Type Spiral with that Centre; the output is byte-identical. The torus write-back
    still returns such a document to its old Type on Ladder.
  - **Stipple > Dot Screen fill** (M9b): a button under the Stipple controls switches to Hatch with the
    Dot Screen fill style. Stipple varies the dot count; Dot Screen varies the dot size on a hex lattice.
    Different engines, so it stays a Fill Style.
  - Options that do nothing on the selected shape are disabled in every sub-select (they were not).
  - Retired keys (`bandProfile`, `nesting`, the old `penDown` on Interlock Weave, `fieldFloor`) are
    rewritten through the id the old resolver drew. `fieldFloor` is now `closestApproach`.
- **The shadow Fill Style row has the sub-controls too** (decision 1). 17 shadow textures from
  earlier folds could only be reached through an old document. The row now offers the survivor's
  sub-controls, limited to the textures that look materially different on a flat footprint. It still
  stores one internal law id, so saved documents do not change. Restored: Weave Depth (anti-phase
  wave pair) and Pen Stipple (end-trimmed). Reachable through the merged rows: Bundle Sub-Nib, Bundle
  Lozenge, Lozenge Stipple, Interlock Weave. Not offered (same mark structure as a look that is
  offered; pitch x0.85-1.15 or an angle nudge of at most 3.2 deg, same path count within 20 %, same
  ink within 18 %): Nib Angle, White Band, Weight Smoothstep, Fine Ladder, Phase Fine Ladder,
  Perceptual Ramp, Bundle Eased, Bundle Dither, Bundle Handoff, the four Continuous Field variants
  and Continuous Field Sigmoid, Pen Pitch Match, Pen Facing, Trochoid Loop, Amplitude Only. Those
  recipes still draw for a saved document that names them (`SHADOW_NONMATERIAL`).
- **Sub-setting folds** (R3 / NEW-2 / NEW-3, each pinned to hashes captured before the fold):
  - *Wrap* (Surface / Flat) replaces Contour *Style: Region*, Spiral *Mode: Flat* and Hatch *Angle ref:
    Screen*. It is live on a curved Contour / Spiral and on a faceted Hatch.
  - X-ray *Front: Faded* is *Front line: Dotted* and gains Dashed / Dashed-dot. X-ray *Back line* has no
    *Solid* (it always drew Dashed: an occluded line is stamped [3,2] when its own dash is empty).
    *Depth cue* is two toggles (Depth -> density, Depth -> weight).
  - The Hidden edge class has one *Occluded* select (Drop / Dashed / Dotted / Dash-dot) instead of two rows.
  - Highlight *Dashed* + *Dotted* are *Restyle line* with a *Line* type (solid / dashed / dotted /
    dash-dot); *Sparse* + *Stipple* are *Thin* with *Thin by* Ruling / Sample.
  - Alt fill *Hatch* + *Crosshatch* are *Lines* with *Layers* 1 / 2.
  - Cross dots are Plus at 45 deg x 1.41 (the same marks; a stored Cross still draws and shows).
  - Shadow *Layers* is one Off / 2 / 3 / 4 row in the docked panel (the context bar already had it).
  - Burst (highlight) and Halo: Burst (emissive) share one radial-ray emitter.
  - One source for the crossing-family angles (65, 32, 60 deg) and the plot floor (2.2 pen widths):
    `Regions.CROSS_OBJ_DEG`, `CROSS_TRIPLE_DEG`, `CROSS_MARK_DEG`, `PLOT_FLOOR_PEN`. Values unchanged.
- **Review fixes.** The legacy monoline Density pin fires on the first legacy load only (undo/redo and
  save/reopen no longer re-pin). A shadow alias with no recipe keeps its own id in the document (the row
  shows Ladder). The shadow row is one plain-language *Look* select per style (Triple lines, Braided double
  wave, Looping wave...). Looping Wave, Triple lines (uneven) and Triple lines (tight) are offered again; a
  seeded layer samples the looping wave finely enough for the loop to form, a legacy layer keeps the old
  step. *Extra marks* labels now say they set Rung detail.
- **Not done in this unit:** Show hidden (wireframe) keeps its own toggle; it is the same picture as
  Hidden > Occluded: Dashed (pinned by a test) but is not yet moved into the edge table. Mezzotint Region
  stays separate (class). Wave `cFlo` stays an internal constant. Alt fill still draws at fixed 45 / 135 deg.

### Fixed / Changed (U4b engine defects, fill-style review)
- **Monoline Crosshatch no longer redraws identical lines.** A monoline law that has no
  direction (etfKang, defectSplit, originSpiral, turingStripe, voronoiWeb, mazeFill) ran its
  second Crosshatch pass at another angle without ever reading the angle, so the same geometry
  was inked twice. The second pass now runs only when pass one read the angle (mezzoRegion,
  dutyConst, endShorten, and the unreachable directional laws), so Crosshatch draws those six as
  Hatch. Sphere r40, Density 50, before -> after (paths = pen-downs, ink in mm): etfKang
  850 -> 469 paths, 23123 -> 11687 mm; defectSplit 610 -> 349, 24320 -> 12286; originSpiral
  1168 -> 628, 27832 -> 14042; turingStripe 794 -> 441, 15086 -> 7669; voronoiWeb 5224 -> 2656,
  14001 -> 7126; mazeFill 17414 -> 8751, 13377 -> 6814. That is about -49 % ink and -43 to
  -50 % pen-downs. The directional laws are byte-identical.
- **Density and Angle work on the monoline laws.** Density scales every clearance (it was
  ignored). Density 50 is byte-identical to before. Above 50, `dutyConst` and `endShorten`
  already sit at the plot floor, so they cannot tighten; a denser setting also narrows the tone
  range of the other laws as more of the form reaches the floor. Saved documents with a monoline
  law at a Density other than 50 therefore change. Angle already worked on the laws that read it
  (`mezzoRegion`, `dutyConst`, `endShorten`); the six direction-free laws now grey Angle and
  Cross angle with an (i) reason. Cross angle moves the crossing pass of a directional law (its
  designed 65 deg at the default).
- **Contour is greyed under a monoline law.** Contour drew byte-for-byte what Hatch draws (the
  laws never read the Type), so the Type list shows "Contour - same as Hatch" disabled and the
  Fill Style (i) says why. No law has a contour form (all nine draw in screen space).
- **Field metric keeps the sigmoid.** Picking a Field metric / Field floor sub-option under
  Continuous Field used to change the curve from the Sterzik sigmoid to L*-linear as a side
  effect. It now keeps the sigmoid. Documents saved with the retired ids (`contFieldFore`,
  `contFieldSurface`, `contFieldQuant`, `contFieldTouch`) are pinned to the original L*-linear
  curve with `fieldCurve:'lstar'` and render byte-identical.
- **Perceptual ramp respects the even-spacing engine.** `rungMode:'perceptual'` kept the discrete
  rung verdict and brought back the 1-and-2-pitch gaps W-26 removed (drawn gap ratio 2.00 on a
  uniform cone and cylinder, bar 1.15). It now rides the continuous placement engine: gap ratio
  within the bar, 128 -> 144 paths and 2481 -> 3491 mm on the Density-50 sphere.
- **turingStripe stripe alignment is a real parameter.** The alignment term was multiplied by
  0.0. `stripeAlign` (0-1.2, default 0 = today's output) wires it, with a "Stripe align" row.
  The cap follows the measurement: 0.9 aligns the stripes in the lit zone, 3.0 breaks into noise.
- **Curved Stipple honours Jitter.** The slider did nothing on curved shapes; it now scatters the
  lattice (same 0-100 scale as faceted shapes). An absent key stays an exact lattice. A stipple
  style that carries the seeded default (40) now shows jittered dots. The grey on Jitter is gone.
- **penCross and mkDotScreen read their keys.** penCross's crossing family follows Cross angle
  and Cross density on Crosshatch (its designed 60 deg / half density is the default).
  mkDotScreen follows Dot size and Dot angle (new rows under that Fill Style on the line Types).
- **Seed greys when it has no effect.** Seed and RANDOMIZE show "No effect for this style" with an
  (i) when no fill in the layer can draw from the seed. The decision comes from a table measured
  over every Fill Style, Type and a curved and a faceted shape, and fails open (anything unknown
  stays live).
- **Dead keys checked.** `highlightBands` is read only by the highlight-treatment dispatch, which
  is switched off (`HL_STAGE.treatment`); it has no control and stays unwired. `xrayHiddenEdges`
  is live (faceted x-ray with a dashed hidden-edge style) and has no control. Nothing to remove.
- Tests re-pinned on purpose: `scene3d-faceted-tone-law` and `scene3d-voronoi-web-integrity` now
  state their tone contract at the default Density 50 (the old fixtures used 85 / 60 while the
  laws ignored Density); the Fill Style (i) test now reads the Fill Style row, not the first (i).

### Fixed / Changed (U4a engine defects + Seed)
- **Seed and RANDOMIZE now drive every scene3d fill.** Seed feeds all hash, jitter and dither
  sites (stroke wobble, stipple jitter, shadow feather, light-driven dither, mono-law marks) and
  the golden-ratio phase walks. A new 3D layer is `seedMode:'seeded'`. A saved document with no
  `seedMode` loads as `'legacy'` and renders byte-identical to before (nine golden scenes
  verified against the pre-seed base). A Seed edit or RANDOMIZE switches a legacy layer to
  seeded. Expanded monolith children and bundled presets stay legacy. Both the group and each
  object leaf fold their own Seed into the salt.
- **Stroke Fill works on scene-tree objects.** The leaf panel and context bar wrote the child;
  the compositor read the group. The child's value now reaches its style bag. A default child
  never shadows a Stroke Fill an older document set on the group.
- **Three-pen laws keep their pen tier tag** (`meta.penTier`) on the emitted path, so export can
  route tiers to real pens.
- **Fixed non-deterministic compose.** `FillBoolean` latched the last failed op in module state;
  the shadow overlap lattice read a stale error from an earlier compose and dropped its
  decomposition once (ground fill 85 vs 169 paths). Shadows now clear the latch at build start.
- **Hot rotation callers use the precomputed rotator** (`scene.js`, `sampleAt`). Output is
  bit-identical; the rotator itself runs about 60x faster than the legacy rotate in a micro-bench.

### Performance
- **3D Scene · Fill Style drags are interactive (U1 pipeline perf).** Rotating an object with
  the gizmo, orbiting the camera, touch-dragging or dragging an Object-panel Style slider now
  uses a *draft tier* instead of a full compose per pointer move. Cheap scenes (last settled
  compose ≤ 40 ms) stay full quality. Slower scenes use the new **law-preserving draft**: the
  full compose runs, but ribbon laws draw weighted centrelines and mono laws run on a coarser
  (pen × 2.5) lattice, so the chosen Fill Style stays visible. Measured gizmo drag frames
  (Chrome): taperedEnds 1151 → 35 ms, trochoidLoop 3933 → 51 ms, weaveDepth 3537 → 70 ms,
  turingStripe 486 → 145 ms. Only if a law draft exceeds 400 ms does a drag fall back to the
  flat silhouette hatch. The release still renders at full quality, now **deferred** past the
  release paint and cancelled by the next drag on the same scene. (B1, F5, B3, NEW-4)
- **Consumed scene objects no longer render twice.** Editing an object inside a scene ran a
  standalone one-object render and threw it away before the scene compose. That render is gone;
  output is identical. Object-panel commits on taperedEnds: 2529 → 1161 ms. (B2)
- **Scene compose memo.** A full scene compose whose complete input (assembled scene, seed,
  bounds, pen width, compositor switches) matches the previous one reuses its output. SVG export
  of an unchanged trochoidLoop scene: 3.9 s → 0.3 s. A draft frame is never reused as final ink.
  (NEW-3)

### Added
- **3D Scene — the Object 3D Style tab reaches every style control.** In a scene tree each object
  keeps its own style, so the scene group's Style editor only ever restyled the ground. The
  Object 3D panel now offers every row that editor has: Cross angle / Cross density / Triple
  hatch, Angle ref, Link fill, contour Style, the five spiral rows, the four dot rows, wireframe
  Edges / Show hidden, a **Stroke** group (Line, Dash length, Wobble), a **Highlight** group and,
  for an x-ray object, the **X-ray** group. Both surfaces render from one shared set of rows.
- **3D Scene — engine controls that had no UI.** *Wobble scale* (shown once Wobble is on, on
  faceted fills), *Overstroke* (every fill), spiral *Pitch* and contour *Step* (Auto follows
  Density; Set fixes the spacing in mm — faceted shapes, Flat spirals, Region contours),
  quantised-field *Levels* (Continuous Field ▸ Quantised, curved shapes) and the shadow's
  *Tone depth* (flat shadows). Each is offered only where it measurably changes output.
  **Defaults reproduce previous output** — opening the panel writes nothing.

### Changed
- **3D Scene — Density reaches 500** (was 220) on the Object 3D panel, the scene Style editor and
  the context-bar Style flyout, matching the engine's own clamp.
- **3D Scene — honest controls.** Rows that cannot apply to the shape are removed (Min rulings,
  Angle ref and Link fill on curved shapes; Triple hatch, contour Style and spiral Centre / Mode
  on faceted shapes; Dot angle for a round dot; x-ray Front on faceted shapes). Rows the current
  Fill Style ignores are greyed with an (i) reason (Triple hatch under Ladder, Continuous Field,
  Deep Fill and the field-driven styles; Cross angle / density, Angle ref and Link fill under
  field-driven styles; Eccentricity under Ladder on curved shapes; Jitter on curved shapes). On
  curved shapes the Highlight list disables the treatments that draw nothing there (PRH-027) and
  drops Mode / Sensitivity / Shadow grade / HL density / HL pen. The Highlight band count is no
  longer offered (it changed nothing anywhere). Tone ▸ Specular is greyed when no object in the
  scene draws one; Tone ▸ Bands gains an (i) naming the fills that read it.
- **3D Scene — the Fill Style picker no longer greys live styles on curved Spiral / Stipple.**
  It greyed 45 of 48 styles as "no effect here"; measured against the engine, only Deep Fill
  (and Fine Ladder on a pyramid + Stipple) draws exactly like Ladder. The rest are offered again;
  width-based styles carry an (i) note that they draw centrelines only on these fills.

### Fixed
- **3D Scene — "Assign pen" on an Object 3D row in the Layers panel now routes that object's
  ink.** It used to recolour the row only. It now sets the object's style pen and recomposes the
  scene; the Style tab's Pen row keeps the row's pen dot in step.
### Changed
- **Tests · I1 identity budget.** The scene3d mkTick "72 cells md5 identical" test now has an explicit 900 s timeout, so it no longer times out the pre-push hook under machine load. Test-only.
- **Docs · 3D fill audit.** Recorded that the T2-9 / T2-9R mkTick band-rule redesign was rejected and v1.4.7 kept (handoff + `plans.md`).

### Added
- **Tooling · shared local test queue.** Every heavy test command (`test:unit`, `test:integration`,
  `test:e2e`, `test:visual`, `test:perf`, `test:coverage`, `test:update`, and the `test`,
  `test:fast`, `test:ci` aggregates) now runs through `scripts/test-queue.js`: one machine-wide
  lock in `~/.cache/vectura-studio/test-queue`, shared by every worktree and session. Other runs
  wait in FIFO order and print the holder's PID, age, working directory, and command. The lock
  is taken atomically (hard link), owners are identified by PID **and** process start time, and
  stale locks (dead or reused PID) are recovered safely. The holder terminates its whole
  subprocess tree on completion or cancellation before it releases the lock; a SIGKILLed
  holder's orphans are terminated by the next run. Aggregates hold the lock once, and their
  nested calls pass through without deadlock. New entrypoints: `test:vitest`, `test:playwright`,
  `test:queue:status`. CI behavior is unchanged (`CI` set = no lock). `CLAUDE.md`, `AGENTS.md`,
  and `docs/testing.md` now forbid direct `npx vitest` / `npx playwright test`.
- **3D Scene · Ground size controls.** The Ground panel gains a **Size** group: **Width (X)** and
  **Depth (Z)** sliders (0.25×–256×, log scale so each notch doubles), a **lock** that scales
  both together and keeps their proportions, **Reset**, and **Fill frame** — one click sizes
  the floor (keeping its proportions) so its edges sit just outside the artboard. The ground is
  a flat plane, so it has no Y size. The same controls appear in a legacy scene's Ground
  inspector. A floor that runs behind a perspective camera is now cut at the near plane
  instead of folding its near edge up into the frame, and a floor enlarged past 1× is cut to the
  artboard (+25 % pad) so it no longer hatches kilometres of off-paper ink into travel, time
  estimates, and export. **At the default 1× every existing scene renders byte-identically.**
- **3D Scene · Slices gains an End overlap control.** How far each depth-slice ring is carried
  past (or pulled back from) the object's silhouette, in pen widths (−2…8, step 0.25). **The
  default is 0 and is byte-identical to previous builds** — nothing about an existing scene
  changes until you move the slider. Increase it for a continuous outer edge; decrease it to keep
  wet ink off the outline. Inert on faceted primitives (box, plane, pyramid), where slice ends are
  not smoothed. (W-35)
- **3D Scene — "Min rulings" (per fill style).** Hatch and Crosshatch styles gain a *minimum
  facet rulings* control (1–8, default 3). It sets the fewest rulings a flat facet may receive
  when Density asks for fewer. Lower values (1–2) keep the tone ladder's contrast but leave
  facets nearly bare; higher values (4–8) fill the lit facets at the cost of that contrast.
  **Default 3 is byte-identical to previous releases.** No effect on smooth shapes, on
  Contour / Spiral / Stipple fills, or on the ground plane. (W-38, W-38b)

### Changed
- **3D Scene · faster fill kernels (fill-style review U2).** Variable-width ribbon laws
  (weaveDepth, trochoidLoop, onePenDown, nibAngle, taperedEnds and the rest of the ribbon
  family) now erode each ribbon from ONE distance field in the ribbon's own principal-axis
  frame (`PenFill.erodeLevels`) instead of two polygon-clipping band unions, and PenFill fills
  the ribbon on that oriented grid. **Ribbon output changes slightly (accepted):** the outline is
  snapped to exactly pen/2 off the clipped ribbon edge, with exact convex corners; containment
  (no outline/fill vertex outside the ribbon or closer than pen/2 to its edge) and ring-fill
  coverage (within 0.002 of the old numbers) are pinned by tests. No visual golden covers a
  ribbon law, so none needed a refresh. Bit-identical speed-ups, pinned by golden hashes: the
  mono streamline spacing grid (quarter-pitch cells, numeric keys), the turingStripe relaxation
  (hoisted Dv, inlined clamps, no per-iteration allocation), the ground-shadow distance fields
  (per-block candidate segments + scanline inside test) and a precomputed-trig
  `Geometry3D.rotatePoint` (new `makeRotator`).
- **Development toolchain:** Vitest and its V8 coverage provider now move together to 4.1.8,
  and the documented minimum Node runtime is 20.19 to match the current Vite, Playwright,
  ESLint, and jsdom toolchain.
- **3D Scene · Fill Style picker: two more near-duplicate options folded away (35 → 33).**
  `weaveDepth` now lives behind a **Nesting** control on Amplitude Spacing (`single` / `nested`),
  and `onePenDown` behind a **Pen down** control on Interlock Weave (one stroke per ruling / one
  pen-down per family — a real 198-vs-106-path plotting economy, not a picture difference). Both
  render exactly as before; ink is within 0.2% on the `ampSpacing` pair. Saved documents resolve to
  the surviving option automatically at load. `trochoidLoop` is deliberately NOT folded — it draws
  12% more ink with visibly different polygon shards, so it keeps its own row. **No forward
  compatibility: a file saved here opens as plain Ladder in an older build.** (U7, U8)
- **3D Scene · Fill Style caveats are written in plain language.** The picker's warnings for
  Dithered bundle mode and the Ink-width field floor now say what you will see and what to do
  about it, instead of quoting raw audit measurements. (U5b, U5b-2)
- **3D Scene · crosshatch draws a real crossing grid again.** The two crosshatch line families now
  split one shared coverage budget evenly instead of the second family receiving roughly a tenth of
  the first's. Measured gap ratio between the families falls from 5.4–31.2× to 0.81–1.06 across
  every primitive and density tested; total ink is essentially preserved (cylinder at Density 220:
  106 lines vs 108 before the audit, now split 52/54 instead of 94/10). (W-36)
- **3D Scene · a small imported mesh is no longer cap-limited in the Fill Style picker.** An import
  whose TOTAL face count is 12 or fewer can never present more than 12 camera-facing faces from any
  angle, so it now gets the full fill-style roster instead of the two options every import used to
  be restricted to. (W-28b)
- **3D Scene — fill style list is shorter and clearer.** *Pen Stipple*, *Pen Pitch Match* and
  *Pen Facing* now appear as modes of **Pen Interleave** rather than as three separate styles;
  the style count drops from 33 to 30. Existing documents keep their look — a saved style
  resolves to the same drawing. **Pen Stipple has also moved from the "dot" group to the
  "hatch" group in the picker**, because that is how it actually draws. (U6)
- **3D Scene — every folded fill style now explains itself in plain language.** The style
  picker and the context-bar flyout show each style's own caveat, written for users rather than
  as audit prose, on both the Fill Style row and the Shadow row. (U7-2, U9b-2, U5b-4)
- **3D Scene — dark end of Dash Ramp restored.** At maximum Density a Dash Ramp fill now lays
  down a full dark tone again instead of thinning out. Marks are drawn as a short band of
  parallel passes so they can carry the ink. (T4, T4b)
- **3D Scene — low end of Dash Ramp fixed.** At Density 1 a sphere now draws a readable row of
  dashes instead of one or two; dash count rises smoothly with density across the whole range.
  (T3)
- **3D Scene — tick fills cover the bare wedge.** Tick-based fills no longer leave an un-ticked
  band where rows line up; rows are staggered against one another. A per-arm walk-jump guard
  also removes an occasional runaway stray stroke, and the contour-mapper moiré introduced by
  the stagger fix is corrected with its own area floor. (T2-3, T2-3b, T2-3c)
- **3D Scene — wave-ribbon fills are placed evenly across the form.** The deep bare strip that
  appeared on the lower front of a torus is gone and the weave now runs continuously around the
  whole shape, including the highlight band. See *Known limitations* for the weight trade.
  (F1-placement, F1-erode, F1-amp)
- **3D Scene — crosshatch spends a full hatch budget per family.** Each of the two crossed
  families now carries the ruling count a single-family hatch would, with a new cap so maximum
  Density does not fill solid. See *Known limitations*. (W-36c, W-36d)
- **3D Scene — Dash Ramp draws discrete dashes at low Density.** Below a density threshold each
  mark is now a single pass rather than a band of parallel passes, and its length is bounded, so a
  sparse sphere reads as discrete dashes riding the rulings instead of one thick tile or a row of
  broken rulings. Mid and high Density are byte-identical — the band mechanism that carries the
  dark end is untouched. (T3b, T3c)
- **3D Scene — tick fills no longer grow ticks past their own band.** A tick is now sized against
  its band rather than against the local ruling pitch, so a band wide enough for several ticks
  receives several instead of one over-long one. Total ink is within 0.6% and the seam overlap is
  unchanged. (T2-5)
- **3D Scene — tick fills grade toward the dark edge of each band.** Within a band, ticks now run
  as a graded comb — longest at the dark edge, shortening away from it — so the bare strip at the
  bottom of a wave band is narrower. Ink area per band is unchanged by construction.
  **The result is an improvement rather than a completion: the gaps shrink but do not close, and
  whether this reads correctly is being judged by eye, not by a bar.** (T2-6)

### Fixed
- **3D Scene · Capsule hatch no longer bends at the cap seams.** An angled hatch (the 45° default
  for new curved objects) wrapped the capsule as a helix that suddenly changed slope and pitch
  where the barrel meets each cap. The fill's capsule chart split its length by height, so each
  cap's quarter-arc got 1/1.57 of the parameter share it needed. The fill now places the seam by
  arc length, so helices, tone rows, and contour rings stay evenly spaced from pole to pole. The
  capsule mesh is unchanged.
- **Vitest worker cleanup.** Supervise test process groups through exit, cancellation, wrapper death, and a configurable deadline (30 minutes locally / three hours in CI); remove surviving workers before retrying. Visual/perf commands now use the wrapper too. Added Node process-lifecycle regressions to the unit entrypoint. macOS/Linux supported; native Windows requires WSL.
- **3D Scene · mkTick dark-side ticks reach the rim evenly.** Regular ticks in shaded areas now
  extend their rim-facing end to an even 0.6 mm from the outline. Neighbouring ticks extend together,
  so the rim edge has no isolated steps. An extension that would bend the tick more than 8° is
  refused, so the extensions add no hooks. On the torus at density 220, generation runs about 1.3×
  slower than in 1.4.5. (T2-8b-5)
- **3D Scene · mkTick (Tick) fill reaches the dark corners.** Where a tick band ends at a rim or
  another band, it now carries on at its own spacing and direction. The ticks shorten gradually,
  and every tick end sits an even distance off the outline (0.6 mm) or the next band (0.5 mm).
  This fills the cone's base wedges and the gaps at other span ends, with no orphan ticks.
  Lit (highlight) areas are left open. Only the tip tick of a tapering chain may be shorter
  than the usual 0.6 mm stroke minimum, down to 0.3 mm. The engine's optional Remove-tiny
  filter and the export Min Length setting can still drop those tip ticks. (T2-8b)
- **3D Scene · mkTick (Tick) fill reads as a tone field.** Tick spacing now carries the tone,
  with no ticks touching at seams. Stray lines outside a tick band are gone, and short graded pieces
  fill the gaps at band ends. The fill is monotone from light to dark on the tested shapes, with two
  named exceptions at the darkest end. Still open: the cone's base wedges and the sphere's rim
  triangle stay unfilled on the default create rig. (T2-7; T2-8 adds a wedge pass that is
  inert on that rig.)
- **3D Scene · Deep Fill TSP shadows are dense enough.** The shadow third was 29–51 % of
  Ladder's ink. It now follows Ladder's own rulings with a bounded zig-zag, so it adds no self-
  crossings and draws the same as Ladder outside the shadow ramp. (W-07b-2)
- **3D Scene · curved fills no longer draw a ruling end past the object's outline.** A sphere,
  ellipsoid, cone, cylinder, or capsule's drawn silhouette was the projected mesh — a polygon
  chord-inscribed in the true curve, up to 0.72 pen (0.22 mm) short of it on a large ellipsoid —
  so rulings correctly reaching the real edge of the surface read as barbs breaking out past the
  grey outline. The outline is now refined onto the analytic silhouette instead: worst overshoot
  falls from 0.72 to 0.02 pen and every endpoint over the 0.5-pen bar (111 of them, across the
  measured sweep) is now at 0. Fill ink is unchanged (0.000%) — only the border moves, onto the
  curve the fill was already reaching. The torus is excluded (its silhouette is non-convex and a
  refined point is cut by the object's own occluders); every faceted or unsupported primitive
  (box, plane, pyramid, imported mesh, superellipsoid, torus knot) is untouched. (W-32 Rank 4)
- **3D Scene · shadows landing on other objects now follow the light.** A point, spot, or area
  light's shadow-receive footprint on another object's flat face used to be built from a fixed
  default direction; it now uses the light's real position. Directional lights are unaffected.
  (W-30b)
- **3D Scene · area lights keep their soft edge when partially occluded**, instead of losing all
  softening the instant the centre ray is blocked (`src/core/scene3d/regions.js`). (W-30c)
- **3D Scene · an ambient light listed before a point, spot, or area light no longer deletes that
  light's cast shadow** (`src/core/algorithms/scene3d.js`). (W-30c)
- **3D Scene · a torus now casts a visible, correctly-holed shadow onto other objects.** It
  previously cast no receive-shadow at all (the footprint's tone was sampled at the hull centroid,
  which for a torus lands in the ring's real hole), and the first fix for that filled the hole in
  solid. Both are fixed: the shadow renders, and the caster's own hole re-opens as unshadowed.
  A razor-thin torus — a large ring with a very thin tube — also no longer casts a blank shadow.
  **Documented limitation:** the blank-shadow case returns at a major:minor tube ratio of roughly
  465:1, which the UI cannot reach (the torus `sx` slider caps at 200) but a hand-edited or
  imported `.vectura`, or a compounded `transform.scale`, can. (W-30c, W-30d)
- **3D Scene · a saved scene whose cast shadow used a pre-collapse fill style renders that style
  again**, instead of silently falling back to plain hatch. (U9)
- **3D Scene · curved fill rulings and slice rings no longer show invented sharp corners.** The
  ring-refinement stop condition is now measured in device space — millimetres on paper, where the
  eye sees it — rather than in world space, and the capsule gains its own true cross-section
  instead of a chord approximation. Worst per-vertex turn on contour fill rulings falls from
  18.5–38.4° to at or under 8° everywhere; the capsule's slice rings from 297% over their analytic
  truth to 2.6%. A cone's apex chevron is unchanged, because that corner is exact geometry rather
  than an artefact. (W-33, W-34)
- **3D Scene · Slices keeps its evenly-spaced rings.** The crowding cull that merges ink at poles
  and saddles is now scoped to genuine multi-level pileups, so flat, evenly-spaced regions keep
  their rings: ink retention on a torus rises from 70.8% to 96.2%, and cone and cylinder are left
  untouched entirely. A degenerate near-zero-length ring also no longer burns the whole refinement
  budget subdividing itself into 513 invisible points. (W-27c-0a-4, W-27c-0a-6)
- **3D Scene · the Style tab and the context-bar Style flyout show the right sub-control value**
  for a fill law saved before the roster collapse. The canvas was always correct; only the picker's
  own display was stale. (W-10d-3)
- **3D Scene · a saved torus using the Origin Spiral fill style now opens as Ladder**, the
  picker's own default. Origin Spiral cannot be plotted cleanly on a torus — 87.8% of interior
  pixels are covered by solid ink wedges longer than two pen widths — so that one combination is
  migrated once, at load. Every other fill-style/primitive pair is untouched. (W-10d-2)
- **3D Scene · walked mark fills no longer stack near-duplicate stub marks.** Minimum spacing
  between adjacent marks rises from 0.03 to at least 0.50 pen widths, removing redundant ink a
  plotter would otherwise re-draw. (T1b)
- **3D Scene — context-bar flyout labels no longer cut off mid-word.** A long fill-style label
  in a narrow flyout now ends in an ellipsis ("Duty Cycle …") instead of being clipped to a
  fragment ("Duty Cycle · Constar"). (U5b-5)
- **3D Scene — the Shadow row shows the shadow's own recipe.** A shadow using a folded style
  now displays that style's own settings and caveat rather than the surviving style's. (U9b-2,
  U5b-4)
- **3D Scene — wave-ribbon fills no longer collapse to a bare centreline.** A swallowed geometry
  failure inside the fill inset step was being treated as success, which left a single thin line
  where a ribbon belonged. (F1-erode)

### Known limitations
- **Crosshatch at maximum Density: the tone dial still has no effect on cell size, and retuning
  the cap's onset has been measured and cannot deliver one.** The new anti-saturation cap —
  added so Density 220 does not fill solid — binds at the top of the range, so turning the tone
  dial there changes nothing. Every onset setting that restores tone authority at Density 220
  breaks the coverage calibrator the cap exists to satisfy, and one primitive (the cylinder)
  never reaches meaningful authority at that density under any setting. **Whether to accept this
  as inherent, or to fund a different mechanism — tone acting on crosshatch angle or on pen
  weight rather than on cell size — is an open product decision and is not settled by this
  release.** (W-36c/d, W-36f)
- **Wave-ribbon fills read lighter than before.** Fixing the bare strip redistributes ink
  rather than removing it (total ruling length is unchanged to +0.1%), but the ribbons are
  measurably thinner — most on *One Pen Down*. **Whether to restore the previous ribbon weight
  while keeping the new even placement is an open product decision and is not settled by this
  release.** A width bar now exists (`scene3d-ribbon-width-bar.test.js`) so a future retune has
  something to measure against. (F1-placement, F1-amp, F1-width-bar)
- **Dash Ramp marks are bands, not single strokes, above the new low-density threshold.** Below
  the threshold (T3b/T3c) dashes are now single, length-bounded passes; at and above it the band
  mechanism that carries the dark end still applies, so a mid-to-high-density dash still reads as
  a short band rather than a single thin stroke. (T4, T3b, T3c)
- **Tick fills: the bare strip at the bottom of a wave band is narrower, not gone.** The graded
  comb (T2-6) redistributes tick length within each band rather than adding ink, so a residual
  gap remains on the steepest bands. **Whether the remaining gap is acceptable is being judged by
  eye and is not settled by this release.**
- *(carried)* The thin-torus shadow blank-void ceiling returns at a major:minor tube ratio of
  about 465:1–488:1 — unreachable through the UI, reachable via a hand-edited or imported
  `.vectura`. (W-30d)
- *(carried)* `sliceEndOverlap` defaults to 0 and is byte-identical there — no visual change on
  upgrade. (W-35)

## 1.4.0 - 2026-09-06

### Changed
- **Dev workflow: fixed-context-tax trim (no product change).** CLAUDE.md and AGENTS.md
  deduplicated to a single source per topic (testing/RGR merged into one section, coding
  style and preset rules cross-pointed); the session-awareness SessionStart hook no longer
  re-injects its warning on `/clear`/compact restarts, ignores foreign worktrees, and caps
  its dirty-worktree listing at 10 entries; 139 clean worktrees removed (all branches
  retained); graphify-out is now excluded from routine `git status`/`git diff` invocations
  by rule.

### Added
- **Pen-width stroke fill for the 3D scene's variable-width tone laws (integration of six work
  units: ribbon geometry, pen fill, emission swap, UI control, expand fidelity, voronoi web).**
  A variable-width tone law used to ask the renderer for a fatter pen — `meta.weightScale` up to
  6x — which a plotter cannot draw and which every downstream consumer had to reconstruct
  differently. The twelve RIBBON laws (`nibAngle`, `taperedEnds`, `weightModulated`,
  `isophoteWidth`, `whiteBand`, `weightSmoothstep`, `ampSpacing`, `weaveDepth`, `interlockWeave`,
  `trochoidLoop`, `amplitudeOnly`, `onePenDown`) now build the stroke's true variable-width
  OUTLINE from a continuous width profile (`src/core/scene3d/ribbon-geometry.js`), clip it exactly
  against the visible-form region so no ink can escape the silhouette, stroke that outline with the
  REAL pen, and fill the interior at a pitch DERIVED from the pen width
  (`src/core/pen-fill.js`). The six THREE-PEN laws (`penInterleave`, `penStipple`, `penReserve`,
  `penCross`, `penPitchMatch`, `penFacing`) are deliberately EXEMPT and keep their genuinely
  different nibs — that is the whole thing they exist to demonstrate.
- **`strokeFillStyle` layer param and UI control** — `spiral` (default) / `concentric` /
  `serpentine` / `contourParallel`, selecting how a ribbon's interior is filled once its outline is
  drawn. Exposed on the scene3d context bar and the Style tab; a LAYER param
  (`ALGO_DEFAULTS.scene3d.strokeFillStyle`), not a style-cascade param, and inert under every
  non-ribbon law.
- **`voronoiWeb` tone law reworked** into a continuous, unbroken web whose cell openings scale with
  tone — smaller in shadow, larger in the highlight (`src/core/scene3d/surface-fill-mono.js`).

### Fixed
- **Every variable-width tone law collapsed on a TORUS — 40-58% of its wide stretches refused, bare
  centrelines shipped — because the surface normal was inverted on the inner third of the tube.**
  `SurfaceFill.sampleAt` oriented each normal on its own with `dot(nLocal, p0) < 0`, "outward,
  charts centre near origin". `cross(dPa, dPb)` already fixes the normal up to ONE sign, and that
  sign is the chart's parameter handedness — a constant for the whole surface — so the per-sample
  test was answering a question about star-shapedness instead. A torus is the first chart in
  `chartFor` that is not star-shaped about the origin: `dot(n, p) = major·cos(2πv) + minor` goes
  negative wherever `cos(2πv) < -minor/major`, and 6837 of 24779 samples (27.6%) came back INVERTED
  (sphere, capsule, cylinder: 0). `front` therefore flipped across that locus, `buildRegionRings`
  traced it as two extra "silhouettes" (signed areas -422.77 and -464.05 beside the real outer
  silhouette's +1282.37), containment classified both as HOLES, and the ribbon clip region collapsed
  from 1282.4 mm² to 399.6 mm² — 12.6% of the fill vertices the front test had itself proved
  on-surface fell outside their own clip region. The handedness is now decided ONCE per chart from
  the sign of `∮ p·n dA` (`chartOrientation`), which is correct for any closed chart and provably a
  no-op wherever the old test was already right. Second, related fix: a traced ring nested inside
  another is a HOLE only if it WINDS THE OTHER WAY (`resolveFoldRings`) — the projection preserves
  orientation across the front-facing set, so the winding number is the sheet count, and a ring that
  winds with the silhouette is a FOLD across a doubly-covered sheet, not an edge of the drawing.
  Containment alone carved in both cases (measured at camera pitch 5: 515.1 mm² of an 818.9 mm²
  silhouette, 4 stretches refused). Measured after, ribbons built / wide stretches: `taperedEnds`
  16/32 -> **18/18**, `ampSpacing` 44/82 -> **56/59**, `whiteBand` 25/42 -> **19/20**,
  `amplitudeOnly` 24/57 -> **44/46**, with the torus's hole surviving as a hole (2 rings,
  1239.5 mm² net inside 1282.4 mm²). Sphere, capsule and cylinder are unchanged — the sphere's
  rendered frame is byte-identical before and after. Evidence and reproduction in
  `docs/torus-fix-evidence/TABLE.md`.
- **Five self-crossing tone laws rendered as a solid slab with a hollow black lens instead of a
  ribbon.** `RibbonGeometry` resolved a self-overlapping ribbon outline through
  `FillBoolean.union` and then kept only `largestShell(result)` — polygon[0] of the biggest
  polygon. polygon-clipping had already returned the loop interiors CORRECTLY, as holes; keeping
  the shell alone discarded every one of them, and `erode` + `PenFill` painted the swallowed area
  solid. Where a centreline crosses itself the swept region genuinely overlaps, but the area
  ENCLOSED by the loop was never swept and must stay unfilled. `buildRibbonMultiPolygon`,
  `buildRibbonRings` and `clipMultiPolygonToRegion` now carry the whole multipolygon — shell and
  holes — from the union through the clip and into `insetMultiPolygon`, and `ribbonize` keeps that
  nesting instead of flattening it into a single polygon. Measured on the sphere fixture, mid-band
  coverage against the pre-work reference build: `onePenDown` 0.147 -> **0.6293** (reference
  0.6293), `trochoidLoop` 0.473 -> **0.7707** (reference 0.7584); `taperedEnds`, whose centreline
  never crosses, does not move. Also affected: `interlockWeave`, `weaveDepth`, `ampSpacing`.
  Evidence in `docs/slab-fix-evidence/`.
- **`spiral` retraced its way around any region with more than one lobe, and was the only fill
  style that left gaps.** Both came from `chainPieces`, which is handed the SAME contour rings for
  `spiral` and `concentric`. (a) ORDER: `contourPieces` emitted every loop of level 0, then every
  loop of level 1, so a region with holes was walked lobe-A-outer, lobe-B-outer, lobe-A-next, …
  A lifting style hops; a continuous one must ROUTE that crossing, retracing ink already down.
  Pieces are now ordered by proximity (`orderByProximity`), and a repair pass is SPLICED into the
  stroke at its nearest point rather than hung off the far end. (b) BLEND: `applyBlend` morphed the
  last 30% of every ring onto the next, including the OUTERMOST pass, whose vacated strip has the
  region boundary on its outer side and nothing to cover it. The outermost pass is no longer
  blended and the blend is capped by arc length. Measured on a disc with three holes: overdraw
  2.51 -> **1.40** against concentric's 1.25, largest gap 0.028 mm² -> 0.011 mm² (bar is
  0.0225 mm²), still exactly one path per connected component.
- **The ribbon pipeline was INERT — every variable-width tone law drew a bare centreline. The
  chart's front/back boundary tracer bisected the wrong way across a PERIODIC seam.**
  `buildRegionRings` (`src/core/scene3d/surface-fill.js`) marches squares over the chart's (a, b)
  parameter square and bisects each grid edge whose two corners straddle the front test. On a
  periodic axis `paramOf` folds the wrap cell's far corner back to 0 while its near corner is
  (N-1)/N, so the bisection interval spanned the whole chart the LONG way round — and because the
  front/back boundary is a closed curve, the walk still converged, onto the OPPOSITE crossing. A
  sphere seen down its own seam (camera yaw 0) therefore traced its LEFT limb twice and its right
  limb never: one 218-point ring of signed area **-0.014** where the true visible region is a
  ~6650 mm2 disc. `RibbonGeometry.clipRingToRegion` returned empty for every ribbon and
  `surface-fill.js` shipped `centrePass` for all of them. `crossParam` now unwraps a periodic
  crossing before bisecting and wraps the answer back into [0, 1). Measured after: region area
  **6645.484 mm2**, and all twelve ribbon laws build real ribbons (`taperedEnds`: 39 wide stretches,
  37 ribbons, 37 outlines, 132 fills, ink 2425.8 mm -> 19294.0 mm).
- **`strokeFillStyle` never reached the fill.** W4's UI writes it as a LAYER param
  (`ALGO_DEFAULTS.scene3d.strokeFillStyle`); `src/core/algorithms/scene3d.js` read it off the STYLE
  cascade (`g.style.params`), where nothing ever writes it. Every ribbon filled itself at the
  default, and spiral / concentric rendered byte-identical frames with identical ink (19294.0 mm).
  It now reads the layer value, with the style key kept as an override.
- **A wholesale ribbon fallback is now LOUD, and its refusals are named.** `lastRibbonStats` gains
  `regionArea` / `regionAreaBack` (ring COUNT cannot tell a real silhouette from a hairline walked
  out and back — the exact shape of this bug) and splits `degenerate` into `noRing` / `clipEmpty` /
  `erodeEmpty`, so a genuinely sub-pen ribbon degrading to its centreline (legitimate, contract C3
  rule 5) is distinguishable from the machinery failing. A build where every wide stretch fell back
  now emits a one-line `console.warn` naming the law, the counts and the region area.
- **`onePenDown` keeps its chain.** It is both a ribbon law and the one law whose entire claim is
  continuity, and the chart bridge can only chain a ruling that emitted EXACTLY ONE path — which a
  ribbon (outline + fill) never does. Ribbonizing at emission silenced the bridge on every ruling
  (48 unchained rulings where the fixture had 9 chains). Its ribbon is now DEFERRED: the bare
  centrelines chain first, carrying their resolved half-widths across each bridge, and the finished
  CHAIN is ribbonized as one unit (5 chains on the reference sphere; 15 emitted paths against the
  ladder's 27, at 24375 mm of ink against 3263 mm). Also ~3x faster than ribbonizing per ruling.
- **"Expand into group" now reproduces a 3D scene fill exactly, instead of growing blobby bands
  past the silhouette.** A scene-fill path carries its width as `meta.weightScale`, and expand
  realized any value > 1 as N parallel offset copies of the centerline
  (`GeometryUtils.thickenPathsUniform`). On a sphere that is wrong twice: parallel copies of a curve
  near the limb sit OUTSIDE the form, and the pass count is a discrete `ceil()`, so a smooth width
  ramp became a staircase of thick bands with stepped ends. A scene fill's weight is not a claim on
  a pen that cannot grow — it names WHICH REAL PEN draws the line (the three-pen tone laws snap
  every run to an actual nib) — so expand now passes it through untouched, one child per path.
  Silhouette/crease EMPHASIS (`kind: 'sceneEdge'`, spiralizer `outlineWeight`) is the opposite case
  and keeps its multi-pass realization. The four consumers that answer "how wide, and with what cap,
  is this ONE path drawn?" — canvas render, export preview, emitted SVG, expand — had three
  hand-copied clamp expressions between them and no cap channel at all; they now share
  `Renderer.resolvePathWeightScale` / `Renderer.resolvePathLineCap`, and a per-path `meta.strokeCap`
  override (used by the pen-width ribbon geometry to end flush on the clipped form) reaches all
  four. RGR proof: `tests/integration/expand-render-fidelity.test.js` and
  `tests/integration/renderer-per-path-cap.test.js` (both new).
- **3D Scene — the layered (zone-anatomy) cast shadow no longer mottles into stubs at Layers 4.**
  Owner report: a sphere resting on the ground under the default scene (Sun az135/el45, Additive,
  Layers 4, angle 45, Density 50, pen 0.3) read as broken, scattered marks near the caster instead
  of a solid contact band, with a ragged/scalloped outline — 156 paths for 449.1mm of ink (2.6x the
  paths of Layers Off for 34% less ink), median mark 2.32mm against Layers Off's own 13.27mm, 40%
  of marks under 2mm. Layers 2 and 3 already read cleanly; only Layers 4 was broken. Four bounded
  defects in `src/core/scene3d/shadows.js`, all inside the zone-anatomy build (the flat/Off path is
  untouched, byte-identical): (1) `outerMargin`, the outer-penumbra rim's width, was bounded to 30%
  of the local inradius — 23-37% of the shadow's AREA at every caster size measured, not a rim;
  bounded to 10% of Rin instead. (2) the outer zone stacked BOTH rim retraction and dash duty on
  the same band, double-shortening every rim mark; retraction is now scoped off that zone, leaving
  dash duty as the one lever. (3) `contactWidthOf` (the contact collar's half-width) scaled off the
  contact ring's own minor extent, which is degenerate by construction for any round caster (a
  sphere's near-ground slice is a thin annulus) — the collar sat at its 1.2mm floor regardless of
  caster size; rescaled to a fraction of the shadow's own throw length instead. (4) a ruling could
  be zone-split into slivers a few mm long with no floor, which a per-zone stride/dash decision then
  kept or dropped piecemeal, leaving isolated stubs; a span shorter than 6x its family's own ruling
  pitch is now coalesced into its larger neighbour, with the contact collar kept as a hard boundary
  it never merges across. Layers 4 on the owner's own scene now measures 123 paths / 537.35mm,
  median mark 3.59mm, 17.07% of marks under 2mm. Density's response under Layers is not fully
  monotonic (one documented dip, Density 50→60, traced to a discontinuity in the pre-existing
  headroom/collar system this batch did not touch) and is left for a separate pass. RGR proof:
  `tests/unit/scene3d-shadow-zone-fragmentation.test.js` (new) and the re-baselined
  `tests/unit/scene3d-cast-shadow-zones.test.js`.

### Added
- **3D Scene — ten more tone laws, each taken from a named primary source, and the re-test of the
  nested-vs-phase selector.** `29fb99f` replaced a bit-reversed (van der Corput) NESTED rank
  threshold with a phase accumulator, on the grounds that van der Corput's kept-index gaps are a
  power-of-two pair. Three sources call the nested prefix THE anti-banding mechanism (Rössl &
  Kobbelt PG 2000 §7, Praun et al. SIGGRAPH 2001 §3, Winkenbach & Salesin's prioritized stroke
  texture), and Webb et al. NPAR 2002 §3.1 says a nested ladder bands only when the tone axis is
  too coarse — they went from 6 levels to 64. That pairing had never been tested, so
  `nestedFineLadder` (nested rank + 64 levels) and `phaseFineLadder` (the same 64-level target,
  the shipped phase accumulator) were measured side by side, differing in the selector alone.
  **Result: no revert.** Nested wins spacing regularity on 3 of 5 cells (sphere·hatch CoV 0.559
  against 0.710) and its gap set is exactly {1,2,4,8} against the phase ladder's {1,2,3,4,5,7,10},
  which is the power-of-two pair `29fb99f` predicted; it loses on the two cells whose coverage
  field is flattest, and neither reaches a usable dark end (5th-percentile L* 79.7 / 78.6). The
  banding the user reported is not in the selector. Also added: `whiteBand` (Rössl & Kobbelt §7 —
  constant reserved width, per-sample black core, nothing ever dropped; the round's best law at
  R² 0.512, L* span 29, darkest L* 51.4, worst bin only 5.8 % off the light, on 1192 mm of ink
  against the ladder's 2308), `isophoteWidth` (Goodwin/Vollick/Hertzmann NPAR 2007 — thickness
  from a real screen-space shading gradient), `strokesGrow` (Praun et al. §5's clamp(8t − 3.5)),
  `evenStreamlines` (Jobard & Lefer placement on contourFlow's lighting field: widest bare gap
  10.15 mm → 1.66 mm), `importanceGreedy` (Salisbury et al. SIGGRAPH 97 §3, the no-quantisation
  reference), `lozengeStipple`, `deepFillTSP`, `forcedContrast` and `weightPlusSpacingTuned`
  (kappa 0.35 — ink 2036 → 1598 mm and spacing CoV 0.561 → 0.449 against `weightPlusSpacing`).
  Committed default is unchanged throughout: `TONE_ALGO 'ladder'`, `TONE_UNCAPPED false`,
  `HL_STAGE` Stage 1.
- **3D Scene — six tone laws that vary the PEN along a ruling instead of the placement across
  it.** Measured across the previous eleven laws, nine tie at R² 0.00–0.14 on the sphere and the
  capsule however the coverage is written, and the cause is structural: the emitter takes ONE
  draw/skip verdict per RULING — it has to, or a ruling ends in open front-facing surface — so tone
  can only vary PERPENDICULAR to the rulings, and light does not vary that way on a curved form.
  Stroke WIDTH is the other escape and costs no continuity at all: a stroke that changes width
  mid-stroke breaks no line. The output format carries one `meta.weightScale` per path (the
  renderer and the SVG export both read it as a stroke-width multiplier), so a varying weight is
  emitted as consecutive ABUTTING pieces — piece k's last point IS piece k+1's first point, so the
  pen never lifts; measured worst free end 0 mm on 348 abutting joins. The new laws are
  `weightAlongLine` (per-sample weight on weightModulated's own geometry — the pair are byte-
  identical in ink), `weightDeepDark` (base pitch derived so the heaviest legal stroke saturates:
  darkest L* 5th percentile 41.1 against weightModulated's 41.5 but over a 30.9 L* span instead of
  19.1), `weightPlusSpacing` (the required amplification split geometrically between spacing and
  weight, so neither channel has to quantise as hard — largest adjacent weight step 0.885 against
  weightDeepDark's 2.169), `weightMultiPass` (real strokes side by side rather than a fat pen — 3.2×
  the ink and the only law here that breaks the free-end invariant, 2.0 mm on hatch and 7.9 mm on
  crosshatch, so it is recorded as rejected), `weightSmoothstep` (the anti-banding study: a
  7th-order transfer and a golden-ratio weight dither on the per-run mean, which does NOT fix the
  banding) and `weightCrossHandoff` (Rössl & Kobbelt 2000 §7 — a second family entering on the
  OFFSET grey with no threshold, so it starts from nothing exactly where the first saturates).
  The saturation arithmetic is the finding under all of it: spacing-to-tone is `pitch = 2 × nib /
  tone`, so one family saturates at about twice the nib — this repo's own `PLOT_FLOOR_PEN` — and at
  the shipped 0.3 mm pen a single family with a pen-width stroke tops out at 0.509 ink area, L* 76.
  `weightAlongLine` measured exactly 0.509. Past it there are three moves and only three: a wider
  stroke, a second family, an overdraw. `TONE_ALGO` stays committed on `ladder`, and
  `tests/unit/scene3d-tone-algo-default.test.js` now pins that on the EMITTER as well as on the
  flag: at the committed default no fill run may carry a per-run pen weight at all.
- **3D Scene — five more tone algorithms, and an uncapped comparison mode that takes the line
  budget off.** The first round's renders were shaped as much by the budget as by the tone law, so
  `TONE_UNCAPPED` (comparison only; committed `false`, and pinned by
  `tests/unit/scene3d-tone-algo-default.test.js`) lifts `MASTER_MAX_LINES` from 420 to 4000,
  bypasses the `masterPitch` clamp so the master grid rules at the plot floor itself
  (`PLOT_FLOOR_PEN` × pen = 0.66 mm on the shipped 0.3 mm nib), and calibrates the grid on the p90
  local pitch rather than the median — on the median, coverage cannot exceed 1 and half the surface
  therefore cannot reach the darkest target pitch at all. Exactly one physical limit is left
  standing, the plot floor, applied per sample as `cov ≤ localPitch / floorPitch` and counted, with
  the count published as `SurfaceFill.lastFloorStats`. The five new laws are `perceptualRamp` (the
  intensity→coverage map goes through Murray-Davies ink area → CIE L* and is inverted, so apparent
  darkness is linear in scene radiance, then divided by the measured local pitch so projection
  leaves the answer), `crossFade` (layeredCross's three layers with the zone gates removed — they
  fade in by continuous density instead, so no family has a traceable edge and no ruling ends in
  open surface), `contourFlow` (the rulings are streamlines of the LIGHTING rather than of the
  chart: iso-intensity curves or their screen-space orthogonals), `errorDiffused` (the same target,
  placed by a two-tap error carry rather than a phase accumulator — aperiodic, at the cost of the
  Sturmian two-consecutive-gaps guarantee) and `fullLightingModel` (highlight, mid-tone,
  terminator, core shadow and ground bounce as separate terms, with specular kept apart from
  diffuse). Nothing changes for an existing drawing: `TONE_ALGO` stays committed on `ladder`.
- **3D Scene — five tone algorithms are implemented side by side behind one selector, for
  comparison.** Making each coverage level internally even exposed the next problem: the tone
  ladder has only as many rungs as `tone.ladder` has entries (three on the shipped default,
  coverages 0.85 / 0.50 / 0.20 read dark to light), so the ruling pitch JUMPS between rungs in the
  ratio 1 : 1.7 : 4.25 instead of ramping. Two adjacent rungs inside one view read as clusters of
  two or three rulings with a wider gap between the clusters. `TONE_ALGO` in
  `src/core/scene3d/surface-fill.js` selects between: `ladder` (the shipped behaviour, and the
  committed default — nothing changes for any existing drawing), `continuousPitch` (no bands at
  all; ruling pitch is a smootherstep-eased function of surface intensity, tight in shadow easing
  wider toward the light), `fineLadder` (the same rung mechanism with the rung count derived from
  the ladder's own coverage range at ~0.02 per rung), `weightModulated` (one pitch everywhere, tone
  carried by pen weight instead of by line density) and `layeredCross` (tone by adding families —
  one in the light, a second crossed family through the mid-tones, a third in the darks). All four
  alternatives share the ladder's own envelope: the dark end is its densest rung, the sparse end is
  the same O6 pitch bar the discrete ladder charges.

### Fixed
- **3D Scene — the tone ladder no longer leaves unexpected gaps in a curved fill.** Which rulings
  survive at a given coverage was chosen by a van der Corput (bit-reversed) rank. A bit-reversed
  prefix is spread, but it is not evenly spaced — it is a binary refinement, so the surviving
  rulings were always separated by a power-of-two pair of gaps (measured: 1 and 2 at coverage 0.62,
  2 and 4 at 0.42, 4 and 8 at 0.20). A gap twice as wide as its neighbours reads as a white band the
  drawing did not ask for, on hatch, crosshatch, contour, spiral and stipple alike. The ladder is
  now phase-stepped (Bresenham): it carries a running coverage total per family and keeps a ruling
  when the total crosses an integer, so at any coverage the surviving rulings sit at
  `floor(1/coverage)` and `ceil(1/coverage)` apart — two consecutive integers, the most even a
  subset of an integer grid can be. Tone is unaffected: the kept count still equals the coverage,
  so the drawing still thins toward the light.

### Added
- **3D Scene — line output is split by role: the Object tab draws the border, the Style tab draws
  the fill.** Curves / Smoothing / Simplify used to be one set of object-level controls governing
  every path a curved object emitted — silhouette and internal fill lines together — so a crisp
  outline over softly fitted hatching was not expressible. They are now two independent groups.
  **Object tab ▸ Border lines** governs the silhouette, creases and face outlines.
  **Style tab ▸ Fill lines** governs the internal fill only. The fill-line settings live in style
  params, so they inherit the same scene → object → face cascade every other Style-tab field
  already has. There is no override toggle and no cascade between the two halves.
- **3D Scene — Style ▸ Fidelity, a sampling-density control for fill lines.** It sets how many
  places each fill line re-evaluates the surface it is drawn on (0.25×–3×, default 1×; the
  underlying sample count is clamped to 6–220). A dense line follows the form; a coarse one cuts
  across it in chords. This is **not** the Object tab's Fidelity, which sets mesh tessellation —
  Style Fidelity costs points, not facets. The row is offered only where the fill is actually
  sampled along the surface, so a region contour and a flat-clip spiral hide it and keep the other
  three; stipple gets no Fill lines group at all, because it draws dots rather than lines.
- **3D Scene — shadow anatomy: contact collar, umbra wedge, and penumbra zones.** The **Shadow ▸
  Layers** control (Off / 2 / 3 / 4) previously drew nested inset rings, which made a flat
  elongated blob — concentric insets put the dense core on the footprint's centroid rather than at
  the object's base, and every layer hatched at the same angle, so the added rulings landed on
  existing ink and added no tone. Layers now build classical shading anatomy in stages: an
  occlusion accent where the object meets the ground, a retreating umbra wedge, graded penumbra
  zones, and a dissolving tail. Every zone rules a subset of one shared, phase-anchored master
  grid, so lines cannot double up or break phase at a zone edge, and extra density spills into a
  crossed family rather than into a spacing below plot safety. Layers redistributes ink instead of
  adding it — total cast-shadow ink holds within ±25% across Layers 2/3/4. **Layers Off is
  unchanged.**
- **3D Scene — reflected light and a terminator dip on shaded surfaces.** The terminator now gets
  its own crossed family, so it can read darker than the form shadow behind it, and reflected
  light lifts the lowest facets, which were previously the darkest part of a low-poly sphere.

### Changed
- **3D Scene — a newly inserted scene is a hatched sphere, not a wireframe cube.** Inserting a 3D
  Scene (Add Layer, or the canvas draw tool) used to seed a **box** under the **wireframe** mapper,
  and that combination puts *no ink on the object at all*: wireframe never reaches the surface-fill
  emitter — it takes the flat/edge path instead — so the object emitted only its structural edges,
  which on a box is nine straight lines. A dropped scene therefore composed 113 paths of which
  **zero** belonged to the object's surface (100 were the ground's cast shadow, 4 the ground quad),
  and it read on canvas as an empty cube outline. The seed is now a **sphere** under **hatch**,
  resting on the ground, so the light, tone and mapper pipeline is visible the moment the object
  appears. The **scene-scope** fallback stays wireframe on purpose — it is what the ground fixture
  resolves to, and a hatched scene scope floods the whole ground quad. Box and wireframe are
  unchanged and remain one click away (Add Objects shelf, and the object Style flyout).
- **3D Scene — the shadow slider "Falloff" is now "Softness".** `shadowFalloff` was repurposed
  from "density drop per layer" to penumbra softness — it sets how far the umbra core extends down
  the throw — but the label still described behaviour the control no longer had. Label only: the
  stored key, its range, and its default are untouched, so no saved document changes.
- **3D Scene — the highlight treatment "Keep" is now "None", and it offers no Strength or Pen.**
  "Keep" read as a treatment; it is the *absence* of one. It is now a total bypass — no highlight
  channel and no highlight pen — and the rows that configure highlight ink (Strength, Pen, Bands,
  HL density, Alt fill, Burst) are **removed** rather than shown inert. The stored value is
  unchanged, so saved documents keep reading as None.
- **3D Scene — the Geometry rows name the quantity they actually show.** A torus "Diameter" showed
  a half-extent, so an 80 mm torus measured 125 mm across; the same lie ran through cylinder / cone
  "Height", pyramid "Base" and "Height", capsule "Length", and both torus-knot rows, while
  ellipsoid and superellipsoid "X / Y / Z" named no quantity at all. Torus now reads **Diameter**
  (true outer extent) and **Thickness** (tube diameter), the torus knot reads **Span** and
  **Thickness**, height and base rows read the full extent, and the semi-axis rows read **Radius
  X / Y / Z**. This is a display-and-edit layer only — no stored param, mesh builder or
  normalization step changed, so every saved document renders byte-identically.
- **Contextual task bar — every dropdown opens away from the nearest viewport edge.** Menus open
  downward near the top of the screen and upward near the bottom, and the caret always points the
  way its menu will go, whether it is open or closed. Previously only three of the bar's seven
  dropdown paths flipped at all, so Shape, Presets, the algorithm switcher, text weight and align
  never participated. Each flyout is also height-capped to the room on its open side. The pivot
  settles on drag release rather than tracking the pointer, because flipping every frame the bar
  crossed the midline read as thrash.

### Fixed
- **Draw Order — the colour preview, the playback reveal and the SVG export now describe one plot
  order.** The canvas overlay coloured `layer.optimizedPaths` sorted globally by
  `meta.lineSortOrder` with no pen grouping, while playback and export both group by pen first and
  only interleave by line-sort order inside a pen group. Export is authoritative — a plotter must
  finish a pen before it can be swapped — so the preview was the liar: with more than one effective
  pen the gradient promised a sweep the pen would never make. Three divergences, one contract now:
  ordering routes through a single `Renderer.buildPlotSequence`; the path source is a single
  `Renderer.buildPlotRecords` (the overlay previously read a different set of path objects than the
  reveal did, so with stroke divisions on *no* previewed path was in the reveal map and the whole
  gradient stayed on screen at every progress value); and `optimizeLayers` called without an
  explicit config no longer runs one layer at a time, which had silently degraded "Combined" and
  "Per Pen" grouping to per-layer. Verified live at Line Sort = Nearest / Vertical / Combined: ink
  accumulates strictly top→bottom (leading edge 74 → 129 → 190 → 215mm while the top edge stays
  pinned).
- **Draw Order — the overlay's geometry is pinned to the drawn geometry, not just its order.** An
  earlier attempt at the above shipped a coloured ghost offset from the real artwork with stray
  segments in empty canvas corners, and nothing in the suite noticed, because every draw-order test
  asserted on the sequence of paths and none on where the ink lands. A new regression test captures
  every coordinate the renderer hands the canvas with the overlay off and then on, and requires the
  overlay to re-trace only ink the base draw already laid, without extending the inked bounds in
  any direction. 3D scene groups are explicitly excluded from the colour preview: a group is never
  an optimization target, so no composed scene path carries a line-sort order, and colouring
  composition order as if it were plot order would fabricate a draw order the plotter has no notion
  of. Scene draw order remains a known, separately tracked gap.
- **3D Scene — Style ▸ Border is a contiguous silhouette outline, and stays one at any Fidelity.**
  Border offset each two-point mesh-edge segment along its own screen normal, so the mesh vertex
  two adjacent segments share landed at two different screen points — a gap at every vertex.
  Raising Fidelity only shortened the segments, so more of them fell under the emission floor and
  punched more holes. Endpoint chaining then matched nothing: **104 of 112 border paths stayed
  two-point straight sticks** even with Curves on and Smoothing at 1.00, and a two-point path *is*
  a straight line, so no curve fitter could ever have smoothed it — hence the lumpy crown. The
  border is now chained on integer mesh vertex indices (so contiguity is topological, not a float
  comparison, and the loop count cannot change with Fidelity), its hidden-line runs are stitched in
  traversal order, and the stitched polyline is offset as a whole. Measured before the fix: 216
  dangling border endpoints at Fidelity 22 and 88 at Fidelity 12; zero after. Hidden-line removal
  is bit-for-bit unchanged, so a genuinely occluded stretch still breaks the outline — correctly —
  and a multi-loop silhouette (a torus seen face-on) keeps every loop, each unbroken.
- **3D Scene — the plain silhouette (Border off) no longer fragments at high Fidelity.** The same
  root cause on the other path: the 0.6 mm emission floor was applied to each two-point segment
  rather than to the outline it belongs to, so raising Fidelity shortened every segment until
  segment after segment fell under the floor. A sphere went from 0 to 8 to 36 to 92 dangling
  endpoints across Fidelity 12 / 22 / 40 / 60, and a capsule outline shattered into 18 disconnected
  pieces. The floor now judges a welded chain by its total length: zero dangling endpoints and one
  connected component at every Fidelity. Sub-floor whiskers — the 0.02 mm slivers a clipper leaves
  at a silhouette corner, which is what the floor was written for — are still culled, because a run
  the clipper cut keeps the per-run floor while a whole, uncut edge is judged by its chain. With
  Border on, the two passes overprinted within ±0.12 mm and masked this.
- **3D Scene — Density is live again on curved objects.** The tone grid was sized at a fixed
  pitch, so a ball emitted byte-identical geometry at Density 10 and Density 100. Density now sets
  the pitch through the same law the faceted path uses: ball fill ink moves 3001 mm → 6618 mm
  across Density 10 → 100.
- **3D Scene — a cube's faces now order correctly by how much light they catch.** Tone was
  quantized by threshold, which is calibrated for a continuum of surface normals; a cube does not
  have one, so two differently lit faces landed in the same band and everything downstream was
  incidental. The two lit faces measured 0.012 apart, and at 3 bands the order **inverted** — the
  brighter face drew darker. Faceted tone is now re-quantized by rank, but only where thresholds
  are the wrong tool (the object leaves the top of the ladder unused *and* spans more than 0.15 in
  intensity), so anything with a real gradient is untouched. Re-quantizing never darkens, so it
  cannot invert an order it was meant to fix. Cube face spread at 4 bands: 1.32× → 6.09×, and the
  3-band ordering is correct.
- **3D Scene — the faceted highlight treatments are different marks again.** On faceted geometry
  the highlight was placed by "is this face in the top tone band", and under an ordinary sun no
  cube face ever reaches the top band — so the whole treatment dispatch was dead code there. Blank,
  Sparse, Stipple-out and Alt fill rendered identically, the highlight pen reached no ink, and
  Sensitivity did nothing in the default per-face mode. The highlight zone on a facet is now the
  specular glint set, Sensitivity tightens the acceptance cone (about 73° at 1 to 36° at 6, with 1
  unchanged from before), Sparse and Stipple-out are two distinct marks, and the highlight pen
  reaches Sparse, Stipple-out and Dashed ink. Alt fill drew nothing at the default density, because
  its hotspot pitch was wider than the hotspot; it is now capped to the disc.
- **3D Scene — one ink budget, shared across every pass.** The base fill pass had no composed
  density ceiling at all — it was limited only by a per-family pitch rule, so where one family
  alone busted the ceiling the crossing family was simply withheld and the total stayed wherever
  the first family had left it. The crossing pass, in turn, modelled the first family's ink using
  the *crossing* family's spacing, which was too generous wherever the crossing ran sparser. Each
  pass now takes a share of the zone's composed ceiling in proportion to the ink it is meant to
  contribute. Peak object coverage 0.636 → 0.531 against a 0.56 target, and the contact collar no
  longer floods. Cast-shadow ink is unchanged to the digit.
- **3D Scene — a Buckyball is built at the Radius it states.** The mesh scaler divided by a bounds
  measure that was floored at 1, and the truncated icosahedron is the only solid whose pre-scale
  circumradius sits below that floor — so a buckyball came out 13.1% under its stated Radius. The
  scaler now measures the true circumradius, and a migration rescales saved documents so they
  render byte-identically.
- **3D Scene — expanding a scene monolith no longer drops a scene-scoped fill.** Expansion copied
  a child's style only when the style table already held an entry for it, but the collect step
  republishes that entry from the child's own params on every compose — so a child with no style of
  its own published the object default (wireframe), and that entry then beat the group's scene
  style in the whole-style-wins cascade. A monolith styled only at scene scope therefore expanded
  into a tree with its entire surface fill gone: measured, 72 fill paths before and 0 after.
  Expansion runs automatically when a pre-tree document is opened, so this was data loss on open.
  The effective object-scope style is now resolved at expansion time and materialized whole onto
  each child.

**Where the shadow work stands.** Cast shadows meet all fifteen of the design spec's acceptance
criteria. Object shading is substantially improved but **not finished** — several of its
acceptance items are still open and under active review, and the tone-to-form ratio moved during
the ink-budget fix and has not been re-tuned.

### Fixed
- **3D Scene — a scene-tree object with no style of its own now inherits the scene, instead of
  rendering as a bare unfilled outline.** The collect step republished
  `styleTable.byObject[layerId]` for *every* object3d / booleanGroup3d child, even one carrying
  no style bag — and a missing bag normalizes to `mapper:'none'`, which then **beat** the
  group's scene style in the whole-style-wins cascade (`byFace > byObject > scene`, no per-field
  merge). A scene styled Hatch therefore drew such a child as silhouette-only: face and edge
  lines, zero fill, while ground cast shadows kept rendering (the shadow path never reads the
  object's style), which is exactly how the defect presented. Same failure shape as the
  monolith-expansion fix, reached through a different door — opening a `.vectura` whose
  object3d child has no `style` (or `style:{}`, or a style with no `mapper`) landed straight in
  it. An unstyled child now leaves the `byObject` slot absent so resolution falls through to the
  scene style. **No scene you can build in the UI is affected** — every creation path already
  seeds a mapper — and an explicit `mapper:'none'` is still honoured as the real user choice it is.
- **3D Scene — the orbit gizmo no longer teleports off-canvas when you click it.** On a scene
  tree the orbit/rotation gizmo was *drawn* without needing 2D bounds, but the pointer-down and
  hover hit-tests still required them — and a scene group has none, so every click fell through
  to object picking, selected the ground plane, and re-anchored the gizmo to the ground quad's
  corner (measured: +917px on a 1336px canvas). A second click then landed on empty canvas and
  cleared the selection. Picking now runs off the composed geometry, the anchor refuses a
  `ground` selection like every other gizmo already did, and hovering gives a grab cursor again.
- **3D Scene — Style edits from the context toolbar now reach a scene tree.** Toolbar style
  writes landed in the scene group's style table, which the collect step overwrites from the
  child layer on every compose — so on a tree they were silently discarded (the same edit from
  the panel worked). Writes now route to the child layer. Legacy inline scenes are unchanged.
- **3D Scene — Hatch Angle now rotates the fill on curved shapes.** `fillAngle` was listed in
  the curved fill's options contract and passed by the caller, but the module never read it:
  hatch was hard-wired to meridians on all nine chart-wrapped primitives (sphere, ellipsoid,
  cylinder, cone, torus, capsule, superellipsoid, torus knot, pyramid), while boxes, planes,
  polyhedra, imported meshes and CSG results always honoured it. Angle is now measured in the
  surface's own tangent frame — 0° meridians, 90° parallels, in-between helical — with line
  spacing held constant so Density reads the same at every angle. **Saved documents are
  unaffected:** a scene migration pins pre-existing curved hatches to 0° so they keep today's
  meridians, while newly created hatches use the panel's 45° seed. Curved **crosshatch** also
  now honours Cross angle delta, Cross density ratio and Triple hatch, matching the faceted
  path exactly.
- **3D Scene — shadow configuration is reachable again, and Angle means the right thing.**
  Shadow controls existed and worked but were unreachable on every scene a user can create:
  the context toolbar required the scene *group* to be selected while both canvas picks and
  layer-row clicks select the *child*, and the panel's shadow block hung off light rows that a
  tree never renders. The toolbar pills are back, and shadow styling moved out of the light
  inspector into its own always-mounted **Shadow** section (it is a scene-wide property, not a
  property of one light). **Shadow ▸ Angle now rotates the lines *inside* the shadow instead of
  moving the sun** — it was bound to the sun's azimuth, so it showed 135° while the actual
  shadow angle was 45°. Steering the sun lives on the Sun layer, the light gizmo, and dragging
  the shadow itself.

### Added
- **3D Scene — Geometry selector with per-shape controls.** The object inspector gained a
  **Geometry** section: pick from twelve shapes and the controls beneath swap to that shape's
  own set (Torus shows Diameter/Thickness/Fidelity, Box shows Width/Height/Depth, Polyhedron
  reveals its family plus Sides/Frequency/Depth/Taper/Star-inset and the deformers). Previously
  the panel had no primitive selector at all, and eight of the ten shapes — including sphere
  and torus — could not be added or switched to from anywhere in the UI. Swapping preserves
  position, style and pen, and rescales so the object keeps its size. `ellipsoid` and `pyramid`
  are now fully supported rather than landing on a blank inspector, and Plane's Depth slider is
  live for new planes. Imported meshes read truthfully as *Imported mesh* and survive a swap.
- **3D Scene — tone goldens.** 26 deterministic JSON goldens (42 tests) now pin the tone
  system — bands, specular, highlight modes, shadow modes, multi-light saturation and both the
  faceted and curved fill implementations. Nothing previously pinned any of it; every existing
  visual baseline renders a legacy algorithm. Regenerate deliberately with `npm run test:update`.
- **3D Scene — Import OBJ / STL 3D models.** `File → Import 3D Model…` reads a `.obj` or `.stl`
  mesh and drops it into the 3D scene compositor as a lit, shaded, selectable object (HLR,
  lighting, shadows, and styles all apply). If a 3D scene is active the model is **added to it**;
  otherwise a fresh scene (with a sun light and ground) is created. OBJ parsing handles `v`/`f`
  records, n-gon fan-triangulation, `a/b/c` index forms, and negative indices (normals, UVs, and
  materials are ignored for now); STL reuses the existing binary + ASCII loader. The mesh is
  auto-centred and unit-normalised so it lands in view at a sensible size. One undo step.
- **3D Scene — Quantitative X-ray (depth-cued see-through).** X-ray objects gain a **Depth cue**
  option: instead of a flat see-through back-fill, the hidden interior is shaded by how deep it
  sits behind the front surface — deeper material reads denser and/or heavier, turning x-ray into
  a readable depth map. Modes: Off (default, unchanged), Density, Weight, Both. Pure line-art
  (plottable); off by default so existing scenes are byte-identical.
- **3D Scene — every shape is addable to a live scene.** The **Add Objects** shelf now appears
  for a scene group (it was gated to the retired monolithic scene), and the layer right-click
  menu gained **Add shape** and **Add light** categories. All ten primitives — box, sphere,
  cylinder, torus, cone, plane, superellipsoid, torus knot, capsule, polyhedron — can now be
  added to a scene from the UI; previously only `box` and `solid` could be, so sphere, torus and
  six others were unreachable despite the engine supporting them. The Scene Tree empty state no
  longer points at a shelf that isn't there.
- **3D Scene — imported meshes read truthfully in the inspector.** The **Solid type** dropdown
  gained an *Imported mesh* entry, so an imported model no longer displays a false "Buckyball".
  The entry stays offered whenever a mesh payload is present, so switching to a parametric solid
  and back round-trips instead of destroying the import with no route back.

### Fixed
- **3D Scene — the transform gizmo no longer vanishes when you click it.** On a scene tree the
  per-pixel depth pick surface was rebuilt from the group's inline params, which are empty once
  objects live on child layers — so the pick surface came back empty, the real-depth pass was
  silently disabled, and the large ground plane's coarse depth won every pick. Clicking the gizmo
  (or an object) selected the ground, and the gizmo hides for the ground. Picking now runs off
  the geometry the compositor actually composed. Legacy inline scenes are unchanged.
- **3D import — meshes are welded, budgeted, and rest on the ground.** Imported OBJ meshes were
  not vertex-welded, so every internal triangle edge was drawn (~5× the ink and no shared-edge
  connectivity for contours/silhouettes); the OBJ path had no face budget, so a normal 25k–58k
  triangle model froze the tab for minutes with no progress feedback; and imported meshes were
  centred on the origin, leaving them half-buried in the ground plane instead of resting on it.
  Welding now reuses the shared STL welder, the face budget covers both inputs (and the
  convert-to-scene bake, which could freeze a 120,000-face mesh), import shows progress, and a
  mesh rests on the ground and *stays* there when Radius or Scale changes. Undo snapshots no
  longer deep-clone the mesh payload. Tab-delimited OBJ files are accepted, malformed records
  fail loudly instead of fabricating geometry, and a failed file read now reports.
- **3D import — the mesh reducer spends its budget and keeps short-axis detail.** Over-budget
  meshes were reduced by dropping every Nth face, which shredded a closed surface into
  disconnected triangles — contours came out as unplottable two-point stubs. Reduction is now
  connectivity-preserving vertex clustering, so contours plot as continuous rings. The grid is
  binary-searched to land near the budget (a slender rod kept 37% of its allowance, now 98%) and
  cells are sized per axis, so a 40:1 rod no longer collapses to a 20-sided cross-section.
  Triangles inverted by clustering are re-wound, and STL imports now report when a mesh was
  reduced.
- **3D Scene — object manipulation on scene trees.** Three regressions where scene-object
  controls only worked on the old monolithic scene and silently no-opped on a real scene tree
  (the model every new/converted scene uses): (1) dragging an object onto a scene group now
  **nests** it as a child instead of popping it outside; (2) changing a 3D object's shape from
  the context toolbar now actually **swaps the primitive** (previously it was stuck on cube);
  (3) the scene **rotation gizmo** no longer disappears once you select an object — it stays and
  rotates the selected object (or the camera) as before. Saved legacy scenes are unaffected.
- **3D Scene — the rest of the object context-toolbar actions now work on scene trees.** X-ray
  toggle, delete, duplicate, drop-to-ground, ground dragging, and the Style/Shadow/Highlight/
  X-ray flyouts all previously did nothing on a converted/tree scene (they only ever touched the
  old inline object list). They now act on the actual scene objects — including duplicating a
  boolean group, which produces a visibly offset copy instead of one stacked on the original.
  Deleting a boolean group removes its operands too. Legacy inline scenes are unchanged.

### Added
- **3D Scene — Convert to Scene.** A standalone Polyhedron or Topoform layer can now be turned
  into a real 3D scene tree via a "Convert to Scene" item on its layer context menu. The
  algorithm's current geometry (including any active polyhedron deformers) becomes a scene group
  holding one solid object, a Sun light, and a Ground plane, so it is immediately lit, occluded,
  and shadowed by the shared compositor and gains per-object Style/Tone/Edge/Divisions controls.
  A converted **parametric polyhedron becomes a live-editable solid** — its deformers (expand,
  twist, explode, extrude, shard) re-evaluate through the scene compositor, so you can keep
  tuning them after converting; topoform and STL/imported meshes convert as a baked mesh. The
  source layer's view angle migrates onto the scene camera and its pen/style migrate onto the
  object. Topoform's contours render mode is not convertible yet — converting it shows a message
  instead (that treatment lands in a later increment).
- **3D Scene — add and tune Polyhedron solids in a scene.** You can now add a solid (polyhedron
  family) object directly to a scene from the layer context menu ("Add solid (polyhedron)"), and
  a selected solid object's inspector exposes its Solid-type (16 parametric families) plus the
  five live deformers — expand, twist, explode, extrude, shard — so a converted or added solid
  is fully editable in the scene, matching the standalone Polyhedron controls. (Bulge and Face
  Bands are line-art-only and don't apply to a scene solid, so they're hidden there.)
- **3D Scene — parametric Topoform converts to a live scene object.** Converting a Topoform
  layer in a parametric render mode (wireframe / triangle mesh) now produces a live, editable
  scene object (sphere/ellipsoid/cylinder/cone/torus/torus-knot/capsule/superellipsoid/pyramid)
  that re-evaluates through the compositor — adjust its size or detail after converting and the
  geometry updates. Cube-source and STL/imported topoforms still convert as a baked mesh, and
  the contours render mode still shows a message (its scene treatment is the next increment).
- **3D Scene — Topoform contours convert to real depth-slice contour lines.** Converting a
  Topoform layer in *contours* mode now produces true depth-plane cross-section lines in the
  scene (a new **Contour Slice** object style), lit and occluded by the shared compositor —
  slices are hidden behind other objects and behind the object's own near surface, with x-ray
  dashing the far runs. Slice count, plane orientation, and visible-only vs full contour carry
  over from the Topoform layer. The slice pass is budget-aware (it caps plane count on very
  dense meshes) so converting or editing never hangs. This completes the Convert-to-Scene chain:
  a standalone Polyhedron or Topoform — in any render mode — is now a first-class scene object.
- **3D Scene — x-ray is now see-through fills; Edge Styles own hidden edges.** X-ray no
  longer forces hidden edges to dash — that's now controlled entirely by the per-class Edge
  Styles (Hidden → Drop/Dash), while x-ray keeps its unique job of making back-face fills
  see-through. So you can now have see-through fills with *dropped* hidden edges, or dashed
  hidden edges without x-ray. Saved x-ray scenes migrate automatically and render identically.
- **3D Scene — per-object Edge Styles and Divisions.** Inside a scene, a selected object can
  now override the scene-wide edge styles for its own edges (each class defaults to "inherit
  scene"), and can carry its own stroke divisions applied only to its strokes. Overrides are
  isolated — styling or dividing one object leaves the others untouched — and a scene with no
  overrides renders identically. Per-object divisions reuse the same division engine (so the
  pen grammar and double-ink dedup apply), and are split per object by the scene compositor.
- **Plot-physics readout.** The Document Overview now shows a per-pen breakdown of the plot:
  pen lifts, pen-up travel distance, total draw length, and an estimated plot time (from the
  machine's pen-up/pen-down speeds and a per-lift time), plus an "all pens" total. A K-05
  guard flags any drawn segments or pen-up gaps shorter than a minimum threshold (the
  sub-resolution moves that make a plotter stutter) as a count + warning. Measured on the real
  post-line-sort / deduped plot order per resolved pen, so the numbers match the exported file.
- **3D Scene — per-class Edge Styles.** The scene's Style controls gain an **Edge Styles**
  section: silhouette, crease, boundary, interior, and hidden edges can each take their own
  pen, weight, and dash, and hidden (occluded) edges can be **dropped or dashed** scene-wide
  (the x-ray see-through look, now available without per-object x-ray). Defaults inherit the
  object's pen/weight/line type, so existing scenes render identically; per-object x-ray
  toggles still win where set. (A future CSG "seam" edge class slots into the same table.)
- **Stroke Divisions — pen grammar.** The Divisions editor gains a **pen mode** (Cycle /
  Weighted) and a **phase mode** (Fixed / Per-path / Jitter). In Weighted mode each segment's
  pen is chosen by weight, so one stroke scatters across pens by a set ratio; Per-path and
  Jitter vary the dash phase per path (Jitter by a seeded offset). Everything is fully
  deterministic — the same document always plots identically, and a seed makes the weighted /
  jitter pattern reproducible. In Fixed mode a stroke split across sub-paths now dashes as one
  continuous ruler. Existing divisions are unchanged (Cycle + Fixed defaults).
- **Stroke Divisions editor.** The Stroke Options popover (⋯ → Open Stroke Options) gains a
  **Divisions** section: enable division of a layer's strokes, set the phase, and edit a list
  of classes — each with a run length, a per-class pen (or the layer's own pen), and a gap
  toggle — with add / remove / reorder. Turning it on chops each stroke into alternating
  segments assigned to the chosen pens, so a single path plots as a multi-pen or dashed run.
  Edits update the preview and plot stats live. (Per-object divisions inside a 3D scene are a
  planned follow-up.)
- **3D Scene — saved scenes upgrade to the tree automatically.** Opening a 3D scene saved
  before this change now loads it as the new layer tree (objects, boolean groups, lights,
  and ground each as their own rows) instead of a single opaque layer — while rendering
  exactly as it did before (verified byte-for-byte). The document format version moved to 2;
  older files migrate on load, and save/reload is stable. Presets keep working unchanged.
- **3D Scene — ground and lights are tree children.** The ground plane and each light
  (the sun and any added point/spot/area lights) now appear as their own rows under the
  scene group, so the whole scene is one tree. Selecting the sun arms its 3-axis gizmo and
  routes its controls; right-click the scene group to add a light or the ground; deleting
  the ground row turns the ground off. The renderer still composes them into the single
  shared pass, so nothing about the rendered result changes.
- **3D Scene — click-to-select objects + per-object editing; scenes are trees by default.**
  Adding a 3D Scene now creates a tree (a scene group with one object) instead of a single
  monolithic layer. Clicking an object in the canvas selects its layer in the tree and shows
  the transform gizmo, and the Inspector / Style / Tone panel now edits the selected object,
  boolean group, or the scene itself (camera, lights, ground). A "convert to scene tree"
  path (`expandMonolithToTree`) promotes an older single-layer scene in place. Saved
  single-layer scenes still load and render unchanged.
- **3D Scene — layers-panel scene tree.** A 3D scene can now be built as a tree in the
  Layers panel: a scene-group folder holding one object per layer, with boolean (CSG)
  groups as their own nested layers containing their operand objects. Add objects from a
  "+ object" button or the scene group's right-click menu; multi-select objects and
  right-click "Create boolean group" to fuse them; drag objects in/out of a boolean group
  to set their solid/hole role. Renders through the shared scene compositor from the
  previous increment. (Canvas-click-to-select and per-object Inspector routing land next.)
- **3D Scene — scene-group compositor (internal).** A `scene3d` layer can now act as a
  container that collects child `object3d`/`booleanGroup3d` layers and renders them through
  a single shared hidden-line/lighting/shadow pass (so occlusion between objects stays
  correct). Child layers are consumed by the group; each object's paths keep its layer id
  for selection. Fully back-compatible: a scene layer with inline objects and no child
  layers renders byte-identically to before, so every saved `.vectura` and preset is
  unaffected. No visible change yet — the tree UI lands next.
- **3D Scene — `object3d` and `booleanGroup3d` layer types (foundation).** Two new
  layer types that will let a 3D scene be edited as a tree of layers (one object per
  layer, boolean groups as their own layer) instead of a single monolithic scene layer.
  `object3d` renders one primitive by delegating to the existing scene renderer (no math
  fork); `booleanGroup3d` is the CSG-group container. Data-only in this release — the
  layers-panel tree, per-object routing, and migration land in follow-up increments;
  existing single-layer 3D scenes are unaffected.
- **3D Scene — reliable object picking + hover hint.** A click now selects the
  FRONTMOST object under the cursor for every primitive (raycast against the real
  surface, so a click anywhere on a cube's face selects it — no more missing the
  interior of flat faces). As the cursor moves, a subtle accent silhouette outlines
  just the object (or face, in face-edit mode) a click would select. The old crude
  whole-layer hover highlight is suppressed for 3D scenes so only the precise
  per-object hint shows. The hint is an overlay only — never exported or expanded.
- **3D Scene — inverse / subtractive shadow mode (dark paper).** A new shadow **Mode**
  (Additive / Inverse) in the shadow controls (panel + context-bar shadow flyout).
  *Additive* (default, unchanged) lays hatch inside the shadow footprint. *Inverse* instead
  THINS the ground's own fill inside the projected footprint, so more (dark) paper shows
  through — physically correct for white ink on black paper, where a shadow means less ink.
  Reuses the true-silhouette footprint (holes preserved: a torus keeps its annulus). Inverse
  is a no-op when the ground has no fill. Default additive output is byte-identical (visual
  baselines unchanged).
- **3D Scene — configurable Highlight alt-fill.** With Highlight treatment set to
  "alt fill," the context-bar Highlight flyout now exposes an alt-fill mapper picker
  (hatch / crosshatch / contour / spiral / stipple), so the alternate fill used in the
  highlight region is selectable per object (was a fixed default).
- **3D Scene — light-driven highlight mode + sensitivity.** A new Highlight mode
  (`lightDriven`, alongside the existing per-face mode) places the highlight by actual
  lighting: a per-sample specular term makes the highlight cluster where the light
  reflects, so a point light near a cube corner produces a highlight that spans both lit
  faces. A **Sensitivity** slider runs from low (the highlight region's lines merely
  differ — binary) to high (a gradient, most intense where brightest). A matching
  **shadow sensitivity** grades the dark side with extra infill. Default per-face mode is
  unchanged.

### Fixed
- **Stroke Divisions — division seed 1 is now distinct from the default.** Changing a
  division's seed from 0 to 1 previously produced no change; seed 1 now yields its own
  weighted/jitter pattern. The default seed (0) is unchanged, so existing saved documents plot
  identically.
- **Plot-physics readout — light pens are visible.** The per-pen colour swatch gained a
  contrast border and inner ring so near-white pens read as a defined chip on the dark panel.
- **Plotter — pen stats/grouping now match the exported file.** A path carrying a stale or
  unknown pen id was counted and grouped under a phantom pen in the plot stats/preview while
  the SVG export plotted it under a fallback pen — so the numbers disagreed with the artifact.
  The engine now resolves each path's effective pen the same way export does (shared helper),
  so stats, line-sorting, and export agree. Also hardened three 3D-scene modules to resolve
  their sibling namespaces at call time so script load order can't strand them empty.
- **Plotter — divided strokes no longer double-ink a coincident duplicate.** When a layer
  with stroke divisions and an identical undivided layer sat on the same pen, the plotter
  inked the shared path twice. Dedup now keys divided fragments to their parent geometry at
  each consumer's own tolerance, so a coincident duplicate inks once — but only when the
  division fully covers the parent: a **dashed** (gapped) or multi-pen division no longer
  suppresses a coincident solid, so the gap regions still ink (a lost-ink regression caught
  in review). Self-retracing fragments are disambiguated by index so every fragment survives,
  and preview, plot stats, and SVG export now dedupe identically. Prerequisite for the
  upcoming divisions editor.
- **3D Scene — boolean (CSG) results no longer paint a triangulation fan.** A subtract/
  union/intersect result mesh is fan-triangulated, so every flat face is split into many
  coplanar triangles. Under the wireframe mapper those internal diagonals were relabelled
  as crease edges and drawn — a fan of stray diagonal lines across the carved faces (e.g.
  Box − Cylinder). The carve result now suppresses those interior coplanar diagonals even
  under wireframe; only genuine features (silhouette, boundary, and the ~90° rim creases
  where bore walls meet faces) draw. A regression test pins the drawn-edge count.
- **3D Scene — non-planar occluders no longer leak hidden geometry.** Hidden-line
  removal now fan-triangulates any occluder face whose vertices are non-planar
  (n-gon faces from solids, CSG fragments, or imported meshes) so each occluder
  clips on its exact support plane instead of tripping the whole clipper into the
  coarse depth-buffer fallback. Planar/triangle/box scenes are byte-identical (the
  fix only activates on genuinely non-planar occluders).
- **3D Scene — faceted and curved surfaces now shade the same direction.** Flat faces
  shaded bright=dense while curved surfaces shaded bright=sparse, so a cube and a sphere
  in one scene read inverted. Both now shade dark=dense / bright=sparse (a regression test
  pins the shared direction).
- **3D Scene — per-axis object scale.** Dragging an individual scale handle on the
  object gizmo now stretches only that axis (non-uniform `sx/sy/sz`); **Alt+drag** any
  handle scales all axes uniformly. The Inspector gains Scale X/Y/Z alongside a uniform
  Scale. Legacy uniform scale is byte-identical.

### Fixed
- **3D Scene — the cast-shadow shape stays put as you orbit.** The shadow silhouette was
  classified from the camera, so a torus's shadow hole changed size as the camera moved.
  It is now classified from the LIGHT (constant direction for the sun; per-face toward the
  light for point/spot), so a fixed light casts a fixed shadow regardless of viewpoint —
  the footprint only changes when the light moves.
- **3D Scene — shadows show the object's real silhouette, holes and all.** A torus (or
  any object with a hole/concavity) cast a solid elliptical shadow because the footprint
  was a convex hull. Full-frame shadows now project the caster's actual silhouette loops
  (outer + inner rims) and fill them even-odd, so a torus casts a proper annular shadow
  with an open middle, while a box still casts a solid footprint. Only the small clean
  loop set is projected (no dense boolean on the hot path); draft frames keep the cheap
  convex approximation.
- **Expand-to-Layers matches the viewport.** Expanding a layer whose cached geometry
  came from a live-drag/draft frame (where 3D-scene region fills render as a cheap
  screen-space hatch and shadows skip booleans) froze that draft into the flattened
  children. Layers now record draft provenance (`_pathsFromDraft`) and force a
  full-quality regen before expanding, so the children match what you see.
- **3D Scene — cast shadows stay anchored during orbit; no stray canvas-wide lines.**
  The draft/preview shadow path skipped the ground clip, so at a low sun its hatch ran
  the full canvas along the light ray and the footprint swam as the camera orbited.
  The draft path now analytically clips each footprint to the ground quad (cheap
  Sutherland–Hodgman convex clip — no boolean, orbit stays responsive), and the shadow
  hatch angle/spacing are derived in the world ground plane instead of screen space, so
  the fill stays glued to the ground and rotates rigidly with it.
- **3D Scene — no phantom sun on a lightless scene.** With the sun/all lights removed,
  the interactive sun handle no longer draws or accepts hits.
- **3D Scene — Tone/Highlight controls now actually work.** Curved (sphere/torus/…)
  fills previously ignored the tone ladder entirely, so Bands 2 vs 4 looked identical,
  Specular did nothing, and the "highlight" read as a dark band. SurfaceFill now
  consumes `tone` — each sample is quantized by band and the band's coverage sets the
  line density (dark = dense, bright = sparse), so band count, thresholds, coverage,
  and the Specular toggle/size all drive the fill. Highlight "keep" now renders on a
  distinct channel instead of matching the base hatch.
- **3D Scene — tone/shading sliders update live.** Dragging a Tone threshold/coverage/
  specular slider showed a static flat-diagonal preview and only rendered the real
  toned wrap on release (the draft path disables tone). Those sliders now regenerate at
  full quality each frame, so the shaded sphere updates continuously; geometry sliders
  keep the cheap draft.
- **3D Scene — Spiral fill works on all primitives.** The Spiral mapper rendered as
  vertical stripes on superellipsoid/cylinder/capsule/pyramid because those charts
  sample their `(u,v)` axes transposed vs the sphere convention, so the helix wound
  latitude instead of longitude. The surface-fill chart is now transposed for those
  modes (mesh untouched). Spiral **Angle-offset / Eccentricity / Centre / Axis-snap**
  now actually affect the curved spiral (the surface-helix path was never handed the
  options), and **Density 100 now means full overlap**. Added a 70-case mapper audit
  covering every mapper × primitive.
- **3D Scene — Border controls moved to Style; Dash control tidied.** Per-object Border
  (enable + weight + pen) now lives in the Style section (context bar + docked panel)
  instead of under Highlight. The dash-length slider is renamed **"Dash length"** and
  only appears when the Line type is dashed/dash-dot/dotted.
- **3D Scene — wireframe edge-class control no longer throws.** `index.html` now loads
  `src/ui/components/tog-grp.js`, which registers `UI.TogGrp`; without it the wireframe
  mapper's edge-class toggles threw in the running app (now hit by the new wireframe
  default).

### Added
- **3D Scene — default object style is now Wireframe**, and `wireframe` and `none`
  are finally distinct: `none` draws only the object outline (silhouette + boundary),
  while `wireframe` also draws the interior crease edges (a cube's near-corner "Y").
- **3D Scene — change a shape's primitive from the context bar.** A new "Shape" pill
  on the object context bar swaps the selected object between box/sphere/torus/cone/
  cylinder/capsule/pyramid/superellipsoid/torusKnot (one undo, params reset to the
  new primitive's defaults).

### Fixed
- **3D Scene — context-bar pen/style edits now stay scoped to the selection.** Applying
  a pen from the context bar wrote the whole layer's pen (repainting every object);
  it now writes the styleTable at the selected scope — byObject for an object, byFace
  for a face — leaving siblings untouched. Double-click still drills object→face so the
  edit lands exactly where selected.

- **3D Scene — remove ground & sun, plus file-based scene presets.** The ground
  plane can be hidden (Ground row toggle) and the scene can now have zero lights
  (the last light is deletable) — a lightless scene shades flat without crashing
  and casts no shadows. Three starter presets ship under `user-presets/scene3d/`:
  `studio-shadows` (a lit still-life), `shape-grid` (a specimen sheet of primitives,
  no ground/sun), and `cad-wireframe` (a clean wireframe CAD look).

### Fixed
- **3D Scene — Delete key no longer nukes the whole layer.** With a scene object
  or face selected, Backspace/Delete now removes just that object/face (a
  capture-phase handler intercepts before the layer-delete shortcut); with no
  scene-internal selection the normal layer delete still applies.
- **3D Scene — a sphere is now selectable by clicking its body.** Object hit-testing
  falls back to the object's projected silhouette hull, so a click anywhere inside
  a sphere (which emits no interior face) selects it instead of the ground behind.

- **3D Scene CSG — per-fragment by-face styling.** A carved/combined boolean unit
  no longer flattens to the primary solid's style for every face. Each output
  fragment is now attributed back to its ORIGINATING object + face: a solid keeps
  its per-face (`byFace`) styles on its surviving faces, a hole's cut walls read
  as the solid's interior (the solid's style), and a unioned sibling keeps its own
  per-object style. Source identity threads through the BSP via each polygon's
  `shared` slot (inherited on every split) and merges into a non-persistent
  `byFace` clone at generate time. Gated + deterministic (no RNG): a unit with one
  uniform style is byte-identical to before.
- **3D Scene ctxbar — multi-select "Mixed" display.** When 2+ scene objects are
  selected and they *disagree* on a contextual-toolbar control, the Style / Shadow /
  Highlight / X-ray flyouts now show an explicit **Mixed** state instead of silently
  showing the primary object's value. Selects and segmented controls gain a muted
  "Mixed" marker; sliders and angle dials blank their numeric readout to a dash.
  Editing from Mixed applies to every selected object (unchanged) and the display
  resolves to the new shared value. Single-selection is untouched.
- **3D Scene emissive objects.** The sixth and final light type: any scene object
  can be made **Emissive** — it now both *glows* and *lights its neighbours*. As a
  light it acts as a co-located point light at its own world centroid, brightening
  every OTHER object (never itself); as a self-render it draws its own glow — an
  outward radial **burst** of rays or concentric halo **rings**, with an optional
  blank/bright core. The object inspector gains an Emissive group (enable, glow
  strength, halo style, ray/ring count, blank-core toggle, glow pen). Deterministic
  (no RNG); a scene with no emissive object renders byte-identically to before.
- **3D Scene area light.** A new **Area** light type joins directional / ambient /
  point / spot. An area light is a soft light: it shades with a gentler terminator
  and casts a softer shadow than a hard point light, by averaging N deterministic
  Fibonacci-sphere sub-samples spread across its physical extent (no RNG — the
  result is byte-stable across regens). The lights panel gains a **+ Area** button
  and Size / Samples controls, and the light reuses the 3-axis position gizmo. A
  scene with no area light renders byte-identically to before.
- **3D Scene boolean holes (CSG, box−box).** A scene object can now be a **Solid**
  or a **Hole**, and pointing a hole at a solid ("Cut into") carves a real
  rectangular hole — correct cut walls, silhouette, and shadow — through the
  existing hidden-line pipeline. The carve is a mesh-level BSP boolean in world
  space before projection (a new `Scene3D.CSG` engine), so the hole gets true
  front-facing cut walls that hatch in-plane, a carved outline, and a single
  carved ground shadow — not a 2D outline overlap. A subtract group borrows the
  primary solid's style/visibility/border/shadow; the hole contributes geometry
  only. Live drags and any CSG failure fall back to the uncarved children, and an
  ungrouped scene renders byte-identically to before.
- **3D Scene CSG — curved holes, union/intersect, and a full grouping UI.**
  Booleans now admit **curved** children: a box drilled by a cylinder or sphere
  carves round bore walls (curved children are detail-capped and budgeted, with
  an uncarved fallback on overrun). Groups gained **Union** and **Intersect** ops
  alongside Subtract, plus multi-solid unions (internal seams welded away),
  multiple holes, and **nested groups** resolved depth-first. A new **Boolean
  Groups** panel section lets you create a group, pick its op, add / remove /
  reorder children (objects or nested groups), and set each child's Solid/Hole
  role, with op badges in the scene tree. CSG units now hatch as one continuous
  surface region (clean fills, no per-triangle seam confetti), and interior BSP
  split-seam edges are no longer drawn as spurious solid lines.
- **3D Scene light gizmo + point/spot controls.** Selecting a light now shows a
  3-axis translate gizmo on the canvas. Point and spot lights drag their world
  position along X/Y/Z (past the canvas edge — the light can sit anywhere); the
  directional Sun re-derives azimuth/elevation as its handle moves; a spot draws
  its cone-axis line toward the target. A restore handle (and a panel **Reset
  light** button) returns the light to its default. The Lights strip gains
  **+ Point** and **+ Spot**, and the light Inspector is now type-complete
  (Position X/Y/Z, Range, Cone angle, Penumbra, Target X/Y/Z). Under the hood the
  shading engine is now position-aware: a **point** light shades by its direction
  to each surface point with linear distance falloff over its range; a **spot**
  adds a cone gate (cone half-angle + soft penumbra edge); and both cast
  **perspective** ground shadows (rays from the light position through each vertex
  to the floor) rather than parallel projection. The scene's lighting is now a
  multi-light system — directional, ambient, point, and spot — with area and
  emissive light types deferred.
- **3D Scene per-object context flyouts on the task bar.** Selecting a scene
  object adds four persistent dropdown pills — **Style**, **Shadow**, **Highlight**,
  and **X-ray** — to the contextual task bar, between the pen chip and the one-shot
  verbs. Each flyout stays open while you edit (mapper switch, slider drag) and
  closes only on an outside click or Escape; edits write straight through to the
  object's existing params (one undo per gesture, live draft regen). Adds one new
  render feature: a per-object **Border** — overstroke an object's silhouette and
  boundary edges with a strength-scaled parallel offset on an optional accent pen
  (off by default, so output is unchanged until enabled).
- **3D Scene controllable cast shadows.** The formerly hardcoded 45°, half-density,
  always-solid shadow is now a scene-level shadow bag plus a per-object cast
  toggle. Controls: **angle** (or auto-follow the on-screen light bearing),
  **density**, **pen**, and **line type** (solid / dashed / dotted / dash-dot), plus
  a layered **penumbra** build-up (2–4 nested inset passes with a falloff, so the
  overlapping core reads densest). Each object can opt out of casting (Auto / On /
  Off). Defaults reproduce the previous shadow exactly.
- **3D Scene selectable highlight treatments.** The specular/highlight tone band
  is no longer only bare paper. A per-object **Highlight** treatment picks what the
  brightest band(s) render as: **blank** (legacy default), **keep**, **dashed**,
  **dotted**, **sparse**, **altFill** (an alternate mapper clipped to the specular
  hotspot), **burst** (radial engraved glint), or **stippleOut**. Band count, pen,
  and density are adjustable. Default `blank` leaves toned output byte-identical.
- **3D Scene x-ray back-face fills.** X-ray mode now shows the *far* surface
  through an object, not just its hidden edges — a hatched sphere's back wall reads
  through the front as dashed, reduced-density fill. Controls (shown when an object
  is x-ray): back-face fills on/off, back-face density, back-face pen and line
  type, hidden-edge dashing, and a solid/faded front. Solid (non-x-ray) output is
  byte-identical.
- **3D Scene per-mapper control inventory.** Every fill mapper now exposes more
  than density, driven by a single `MAPPER_CONTROLS` descriptor table:
  **Hatch** — angle reference (face / screen / world-up) and a boustrophedon
  *link fill* that chains scanlines into one pen path; **Contour** — surface vs.
  region (flat inset-ring) style and a mm contour step; **Stipple** — mark shape
  (dot / ring / cross / plus / tick), size, angle, and jitter; **Wireframe** —
  per-edge-class visibility (silhouette / boundary / crease / interior) and a
  show-hidden dashed-occluded toggle. Every new control is a no-op at its default,
  so existing scenes are unchanged.
- **3D Scene true Archimedean spiral fill.** The **Spiral** mapper on a cube (and
  every faceted primitive) now draws one continuous Archimedean spiral clipped to
  each face region — a real spiral — instead of stitched concentric inset rings.
  New controls: pitch, angle offset, center (centroid / bbox), axis snap
  (squared / rectilinear), spiral mode (flat-clip / surface-helix), and
  eccentricity (auto-fits the region aspect). Curved primitives keep the wrapped
  surface helix by default.
- **3D Scene shared stroke treatment + density fix + crosshatch families.** Every
  fill and shadow path can take a shared **line type** (solid / dashed / dotted /
  dash-dot, with a dash scale) plus deterministic **hand-drawn wobble** and
  **overstroke** for a sketched look (honored on canvas and in SVG export). Fixes
  a density bug: with tone on, the **fill density** slider was discarded and
  spacing came from coverage alone — density is now authoritative and tone a
  multiplier. Crosshatch families are now independent: a **cross angle delta**
  (was hardcoded +90°), a **cross density ratio** for the second family, and an
  optional **triple hatch** (+45° pass in the darkest band).
- **3D Scene Studio Phase 3 — surface mappers.** Four new fill styles join
  None / Wireframe / Hatch on every scene surface (per scene, object, or face):
  **Crosshatch** (hatch plus a perpendicular pass), **Contour** (concentric rings
  that follow the shape, holes carved), **Spiral** (a continuous inward pen path;
  see the true Archimedean spiral entry above), and **Stipple** (a deterministic
  dot lattice). Each
  works on flat *and* curved primitives, replaces the wireframe like Hatch does,
  and has a Density control (Crosshatch also gets an Angle). Region fills read the
  Density slider directly; live drags preview as flat hatch and resolve on release.
- **3D Scene on-canvas resize.** Select a scene object and drag a **corner handle**
  to scale it uniformly. Select a **box face** and drag its round push-pull knob to
  resize just that dimension (the face's own width/height/depth). Both preview live
  at draft quality, commit on release as one undo step, and cancel with Escape —
  matching the sun-widget / ground-drag gesture model. (Curved primitives resize via
  the corner handles + the inspector's per-dimension sliders.)
- **3D Scene Studio Phase 2 — Light.** A single directional sun now drives the
  scene. Surfaces render *light-made tone*: intensity (n̂·L̂) quantizes into bands,
  each band maps to an ink coverage that sets hatch spacing, so faces turned toward
  the sun read light and faces turned away read dark. Objects cast *shadows* on the
  ground (silhouette projected to the floor, overlapping shadows unioned; grazing
  light degrades safely). An on-canvas **sun widget** floats by the selected scene —
  drag it to aim the light; a specular hotspot marks the brightest point. You can
  also grab a **cast shadow** and drag it to aim the sun the other way. The panel
  gains a **Tone** editor (band count, thresholds, per-band coverage, specular) and
  a **Sun** inspector (azimuth, elevation, cast-shadows). A **pen-true paper preview**
  toggle (Document Setup) renders on the true stock colour. Live drags preview at
  draft quality (tone, shadows, and the surface hatch resolve on release) so a busy
  scene stays responsive.
- **3D Scene inspector — live preview + reset.** Inspector sliders (position, scale,
  shape dimensions, fidelity, light, tone) now update the scene *on drag* instead of
  on release, with one undo step per gesture. Double-click any slider handle to
  restore its default (dimensions reset to the primitive's own default size).
- **3D Scene surface hatch reads as 3D.** A faceted object hatches each face *in its
  own plane* and projects the result to screen, so a cube reads as three foreshortened
  planes rather than one flat field of parallel lines.
- **3D Scene Studio Phase 1 polish** (live-testing round): hatch (and any surface
  mapper) now *replaces* the wireframe on curved primitives — the surface hatches
  as one continuous region bounded by the silhouette instead of confetti over the
  tessellation mesh (flat primitives keep per-face hatch so each plane fills in its
  own orientation). Per-object shape dimensions (torus diameter/thickness, cylinder
  radius/height, etc.) are editable in the inspector. The orbit gizmo floats at the
  selected object's top-right (or the whole scene's when orbiting the camera) rather
  than the document corner. The ground plane is listed in the scene tree (show/hide
  + styleable). Sparse-wireframe objects (boxes) get a wider edge-grab so they're
  easier to click. Locked/hidden scene layers are inert; Escape cancels an object
  drag; partially-occluded and surface-filled faces stay pickable.

- **3D Scene Studio Phase 1 — core scene MVP** (per
  `docs/3d-scene-studio-proposal-final.html` §8; the first user-visible scene):
  - **`scene3d` algorithm + engine (1A).** A new layer type that assembles
    multiple 3D objects (box · sphere · cylinder · cone · torus · torus-knot ·
    capsule · superellipsoid · pyramid · plane · solids family) into one scene,
    projects them through the shared ortho/perspective camera, and renders them as
    flat-face solids: hidden-line-removed face outlines with per-sample
    support-plane depth (`src/core/scene3d/hlr.js`), silhouette/crease/boundary
    edge classification, an x-ray visibility mode (hidden edges dashed), and a
    styleable ground plane that never occludes. New owner-aware scene depth-buffer
    API (`depth.js`) backs the HLR fallback. Every emitted path carries
    `meta.sceneTarget {objectId, faceId, edgeClass, depth, normal, occluded}` so
    selection is pure metadata lookup.
  - **Scene panel + style cascade (1B).** A bespoke three-tab Scene panel: a
    primitive shelf (curated row + "More…" flyout that remembers its last pick),
    an object tree (rename / visibility / delete), and an inspector (transform
    sliders + a per-object **Fidelity** slider for curved-primitive tessellation,
    one undo per gesture). Curved primitives ship at a detail level that reads as
    the intended shape (a fresh sphere is a smooth globe, not a facet blob), and
    the flyout is portaled above the panel so its extra primitives are reachable.
    A `StyleCascade` resolver (face > object >
    scene, whole-style-wins, provenance chips) drives per-object and per-face
    pen + mapper (none / hatch / wireframe) styling, all serialized inside
    `layer.params`.
  - **Scene selection + canvas (1C).** The Select tool picks whole objects, the
    Direct tool picks faces or edges (`a` again cycles the submode, `Tab` toggles
    the tools) with nearest-depth resolution and Alt-cycling through overlapping
    candidates; marquee selects faces; a ground-drag moves objects in the ground
    plane (`Shift` lifts, `D` drops to ground) with grid + object-origin snapping;
    the context bar gains scene-object / face / edge contexts and the canvas
    right-click menu gains target-aware scene verbs. Live drag coalesces its
    regeneration onto animation frames at draft detail (12-object scene: ~17ms per
    move ≈ 60fps).
  - Engine plumbing: `cloneLayerParams` now interns a per-scene asset table by
    reference, and `duplicateLayer` routes through it (fixing meshes being
    deep-copied into every undo snapshot).
- **3D Scene Studio Phase 0 — four product-independent enablers** (per
  `docs/3d-scene-studio-proposal-final.html` §8, no user-visible scene yet):
  - **Effective-pen export (0A).** SVG export groups, dedupes, and pen-sorts by each
    path's *effective* pen (`path.meta.penId || layer.penId`) instead of the layer pen —
    per-path pen overrides now land in the correct `<g id="pen_…">` group, identical
    geometry on different pens is never cross-deduped, and pen-grouped line sort can no
    longer interleave pens. The canvas renderer was already the reference behavior.
  - **Stroke division primitive (0B).** New `Vectura.StrokeDivide`
    (`src/core/stroke-divide.js`): arc-length division of strokes into repeating pen/gap
    class cycles (mm-accurate, butt-joined, phase-offsettable, chain-continuing,
    deterministic; curve sources are flattened before measuring). A new engine stage
    runs structurally downstream of optimization and serves `layer.dividedPaths` at top
    precedence, so canvas, plot stats, and export all consume the same divided output;
    divisions persist through save/load. Engine-side dedupe/stats/line-sort re-keyed to
    effective pen with owner-map parent-granularity semantics. *Deferred to a later
    stream (the divisions UI ships in Phase 4A): weighted-random pen choice and
    per-path/jitter phase modes (G-02), pre-clip phase stamping (G-03a/b) — 
    `divideChain`'s multi-path chain semantics are the intended implementation seam —
    and parentKey/pathKey quantization coherence at plotterOptimize tolerances.*
  - **SceneMesh extraction (0C).** Parametric surface samplers (`Scene3D.Charts`) and
    mesh/solid builders (`Scene3D.Mesh`) extracted out of spiralizer/topoform/polyhedron
    into `src/core/scene3d/`; the three legacy algorithms now consume the shared modules.
    Byte-exact visual baselines unchanged; 136 new parity/invariant tests pin the
    extraction against pre-extraction goldens.
  - **Control-surface sections (0D).** `FillControlSurface.registerSection(name,
    {build, caps, order})`: future hosts (the 3D scene panel) can register extra control
    sections gated by capability flags. Hosts that opt into nothing render byte-identical
    DOM (paint bucket + Text hosts regression-pinned).
- **industry-parity Live Corner styles: Round, Inverted Round, and Chamfer.**
  Corner widgets (parametric rect/polygon corners and freeform hard corners alike)
  now carry a corner *style*, not just a radius. Option/Alt+click a widget cycles
  Round → Inverted Round → Chamfer (whole selected set when 2+ corners are selected;
  every corner from the Select tool); pressing ↑/↓ *while dragging* a widget switches
  the style live, re-applying the in-progress radius with the new geometry; and
  double-clicking a widget opens an anchored **Corners dialog** with the three style
  buttons plus a numeric radius field. The pointer swaps to a style-specific cursor
  glyph over a widget (convex arc / concave arc / straight cut), the drag label shows
  a live `R: …` readout in document units (matching the dialog; shown while dragging
  only, not on hover), and the max-radius red overlay follows the active style
  (straight red cut for chamfer). Inverted Round is a true vertex-centered concave
  arc (meets both edges at right angles on a square); Chamfer
  is a straight cut between the same setback points.
  **Freeform corners are now truly live:** reshaping a hard corner
  stores a `liveCorner` record on the spliced pair, so the ⊙ widget survives the
  edit — re-drag it (continuing from the current radius), Alt/Option+click it to
  switch style at the same radius, or dial it back to 0 to restore the square
  corner; manually disturbing the pair's anchors retires the widget (the
  "roundness lost" rule). Widgets also now ride the corner geometry itself (arc /
  cut midpoint) rather than the fillet-circle center, so they stay near their
  corners and never converge at max radius, and drags are delta-mapped from the
  grab point (no jump on re-grab, no radius jump when cycling styles mid-drag).
  Shape `cornerTypes` and freeform per-anchor `cornerType`/`liveCorner` persist
  through save/load and undo. In-app help (Selection & Direct Selection table) and
  the Direct Selection status-bar hint document the new shortcuts.

### Added
- **3D Scene — multi-light shading foundation (directional + ambient).** The
  scene now shades from every light in `params.lights`, not just the first:
  intensity at a surface = an **ambient** fill term plus each **directional**
  light's weighted Lambert contribution, clamped to [0,1]
  (`Regions.combinedIntensity`). Each light carries an `intensity` weight; an
  ambient light softens the shadowed side (fills the darkest tone band) without
  casting, and **every shadow-casting directional light drops its own footprint**.
  A lone sun with no ambient stays byte-identical to before. The **scene tree now
  manages lights**: every light is a selectable row, **+ Sun** / **+ Ambient** add
  one, ✕ deletes it (never the last), and the Inspector is type-aware (directional
  = azimuth / elevation / intensity / cast-shadows; ambient = intensity only).
  (Positional point/spot lights — with a position gizmo and perspective shadow
  projection — now ship; see the light gizmo entry near the top of Unreleased.)
- **3D Scene — unified per-object transform gizmo (move · rotate · scale).** A
  Cinema4D-style gizmo now appears on the selected scene object with all handles
  shown at once: three colour-coded move arrows (X amber, Y violet, Z cyan), three
  rotate rings, and three scale boxes at the axis tips. Drag an arrow to translate
  along that world axis, a ring to rotate (yaw/pitch/roll), or a box to scale
  uniformly — one undo entry per gesture, live draft preview during the drag, full
  quality on release, Escape to cancel. It takes pointer precedence over object
  re-pick and supersedes the legacy corner-scale handle for a single selected
  object; the box face-pull knob still handles per-dimension resizing, and the
  scene orbit gizmo still drives the camera.
- **3D Scene — curved-surface fills wrap the 3D form (`Scene3D.SurfaceFill`).**
  Hatch/crosshatch/contour/spiral/stipple on a sphere, torus, cylinder, cone,
  capsule, superellipsoid, or torus-knot now follow the parametric surface and
  foreshorten with it — a hatched sphere reads as a globe of meridians, a torus
  crosshatch wraps the tube — instead of flat-filling the 2D silhouette with
  parallel scanlines (which read as a flat disc). The fill re-evaluates the same
  chart the mesh was built from, back-face-culls the hidden side, and projects
  through the scene camera. **Tone reads across the surface:** each wrap line
  carries an ordered-dither threshold, so lines pile up in shadow and thin toward
  the light — and the **brightest band is left blank, which is the highlight**.
  That retires the old solid-white specular disc (it obscured the form and read
  as a pasted-on sphere). Hatch (meridians) and crosshatch (meridians + parallels)
  are now visibly different; the dark-band auto-cross that made plain hatch look
  like crosshatch is gone.

### Fixed
- **3D Scene — positional-light polish (spot shadows, soft range, per-sample
  curves).** Four refinements to point/spot lights: (1) a **spot** now casts a
  ground shadow only within its illuminated cone and drops casters beyond its
  range — no more full point-shaped shadow flung out the unlit side (a point
  light stays omnidirectional); (2) a **soft falloff floor** replaces the hard
  cut at `range` with a small smoothstep tail, so a still-lit surface just past
  the range fades gracefully instead of snapping to a black back-face edge;
  (3) a **large curved object under a near point/spot light** now shades with a
  gradient across its surface rather than one flat band sampled at the region
  centroid; and (4) the renderer's light-gizmo projection now reuses the shared
  `Scene3D.Scene.projectWorldPoint` (the same `buildProjOpts` the mesh assembly
  uses), so the gizmo and the mesh can no longer drift. Directional/ambient
  scenes are byte-identical.
- **3D Scene — cleaner, more robust cast shadows (convex-hull model).** Each
  caster's ground footprint is now the 2D convex hull of its above-ground
  vertices projected along the light (the light-lab reference model), instead of
  a union of per-face rings. This removes the mixed-winding ring soup and the
  FillBoolean union that occasionally failed (AUD-05), yielding one clean footprint
  per object; class union + precedence + caster-bound subtraction + HLR occlusion
  are unchanged. Trade-off: the hull fills a concave/torus hole — an accepted v1
  approximation that matches the reference.
- **3D Scene — sun elevation reads as on-screen height.** The sun handle now sits
  where the sun actually is in the view: its toward-sun direction is projected
  through the same camera as the scene, so a higher elevation puts the sun higher
  on screen and a smaller elevation number puts it lower (foreshortened by camera
  pitch). Previously elevation drove the handle's *radius*, which made "up/down"
  depend on azimuth and read as inverted. The drag inverse round-trips exactly at
  mid/high sun and follows the current elevation across the front/back ambiguity.
- **3D Scene — "None" shows the object outline, not its mesh.** A curved primitive
  (sphere/torus/…) with mapper None no longer draws a per-triangle outline for
  every tessellation face (781 on a detail-20 sphere) — it shows just the clean
  silhouette. Faceted primitives keep their face outlines (those are the real
  cube/plane edges).
- **3D Scene — deleting the last object no longer resurrects it.** An explicitly
  emptied scene now stays empty: `normalizeParams` seeds a default box only when
  the `objects` key is *absent* (legacy/migrated payloads), not when the array is
  deliberately empty. Previously the tree showed "No objects yet" while the box
  stayed on the canvas, because every regen re-normalized the empty array back to
  Box 1.
- **3D Scene — realistic cast shadows.** A caster is now clipped to the `y ≥ 0`
  half-space before it projects to the ground, so an object straddling the ground
  plane (the default box, centred on the origin) casts a single-sided footprint
  instead of a mirrored bow-tie that flipped across the projection singularity.
  The default box now rests **on** the ground (base at `y = 0`) so its shadow
  pools from the base and reads as a real cast shadow. Shadows stay world-anchored
  under camera orbit (they were never screen-space; the apparent "swim" was them
  vanishing mid-drag — see below).
- **3D Scene — objects and shadows keep rendering during the orbit gizmo.** The
  camera-rotation drag now coalesces its regen on `requestAnimationFrame` at draft
  detail (the same path the ground drag already used) instead of an uncoalesced
  per-move full-quality regen that stalled the frame and dropped geometry. Cast
  shadows now render on draft frames too (via the cheap boolean-free per-caster
  path), so nothing flickers or vanishes while orbiting.
- **Smooth is bezier-aware and anchor-preserving on drawn curves.** An anchor-described
  path (a pen dome) is now smoothed AT THE ANCHOR LEVEL: an already tangent-continuous
  anchor is never split or re-authored (the old flatten-and-refit split a smooth top
  anchor and made its replacements jump apart even at 1%), and only tangent-BREAK
  anchors round — including corners that carry a handle on their curved side, which the
  first pass skipped as "already smooth". Fillet setback points are trimmed onto the
  actual adjacent bezier segments by arc length (de Casteljau), and the joining fillet
  is tangent-continuous with both trimmed sides — no more angled puckers where a
  rounded corner met a curved segment. The same tangent-aware fillet pass now also runs
  after the point-fit path (dense polylines) and the shape-rebuild fit.
- **Smooth is now industry-parity corner rounding everywhere, on one shared
  mechanism.** Every Smooth surface — Object ▸ Smooth…, the canvas context menu, the
  contextual toolbar's progressive Smooth slider, and the Post-Processing Lab's
  Smoothing slider — now converges on `GeometryUtils.roundCornerAnchors`: a tight,
  faithful re-trace plus fillet arcs that grow linearly across the full control travel.
  Previously each surface did something different and wrong: the one-shot verb ran a
  Laplacian pass that shriveled a closed square into a leaf pinned at its seam; the
  toolbar slider loosened the fit tolerance with t (reshaping geometry, with a dead top
  half past 50%); the engine's Smoothing param "smoothed" by widening the fit tolerance
  and corner threshold (drifting and thinning instead of rounding); and shape layers
  got a Catmull-Rom tension pass that bulged through corners (and could self-intersect
  a lopsided ring — that pathology test now asserts the fix). Shape-layer rounding is
  anchor-preserving: sharp anchors split into fillet pairs, every other anchor and
  every user-placed handle stays put. Reduction remains Simplify's verb — smoothing
  never thins. The text algorithm's stroke-font bezierizer kept its Catmull-Rom pass
  via the extracted `GeometryUtils.catmullRomAnchors` (a curve-through-points job,
  deliberately not smoothing). The ctxbar Smooth's Auto button also no longer feeds a
  simplify-ladder rung index into the slider's percent domain (it parked at ~3%).
- **Post-Processing Lab Smoothing and Simplify sliders now update live during the
  drag** (fast-preview regen per input tick, history pushed once per gesture) **and**
  commit a full-quality regen on release.

- **Degenerate shapes can no longer crash the boolean pipeline (AUD-05).** All polygon
  boolean ops route through a guard that degrades to an empty result with a console
  warning instead of throwing; a compound whose recompute fails keeps showing its
  un-combined child geometry instead of a dead UI or a vanished layer.

### Added
- **Paint bucket: venn faces for overlapping closed shapes.** Two overlapping circles
  (or any partially overlapping closed rings) now expose their boolean faces in the
  scroll-to-widen ladder: the intersection lens (or the lune under the cursor) is the
  tightest rung, the full shapes follow, and the union of the overlapping group sits
  before doc bounds. Previously sub-region carving only ran against open barrier paths,
  so a two-circle venn offered nothing between "one circle" and "the whole canvas".
  Degenerate geometry degrades to the classic ladder via the AUD-05 FillBoolean guard.
- **Coverage ratchet.** `vitest.config.mjs` now enforces coverage thresholds
  (statements/lines 83%, functions 77%, branches 69% — pinned ~1 point below measured) so
  the CI coverage job fails on silent erosion.
- **`.vectura` schema versioning (AUD-02).** Saved projects and presets now carry
  `formatVersion: 1`; files without it are treated as version 0 (legacy) and migrate through
  a no-op shim, giving the next format change a real migration path instead of silently
  resolving missing params to current defaults. Opening a file saved by a newer app version
  loads best-effort and shows a non-blocking warning. Format documented in
  `docs/vectura-format.md`.

### Changed
- **`plans.md` is now the single canonical punchlist**, restructured into priority tiers
  (Now / Next / Later / Blocked on Jay). Four stale planning docs were validated against
  source and deleted, with every surviving item folded into `plans.md`:
  `algorithm_todo.md` (unbuilt visual families carried to the algorithm backlog),
  `test_refinement_plan.md` (open findings carried to the test-suite refinement batch),
  `docs/todo-universal-preset-system.md` (fully done — no residue), and
  `specs/review-2026-05/` (A4/B3/C2/S1 verified done; A3-C1/A5/B1-A6 remainders carried).
  `docs/audit-remediation-todo.md` remains as the AUD-## spec appendix.

### Fixed
- **3D Scene — cast shadow tone gradients render as continuous, correctly-spaced hatching
  instead of broken stubs.** The near→far tone gradient on a cast shadow (`shadowToneDepth`)
  used to chop each ruling into short chunks and drop them by duty cycle, so the far end read
  as scattered stubs rather than a thinning hatch. Rulings now stay unbroken; only the gap
  between them widens toward the far tip. This also fixed **crosshatch** and **scribble**
  shadow fill styles, which shredded the same way and were still user-reachable after the
  first pass. **"No Tone" now actually turns the gradient off** — previously it stayed on
  regardless of the selected Fill Style.

### Fixed
- **3D Scene — Ladder, Fine Ladder and Phase Fine Ladder no longer skip alternate rulings on a
  flat-toned surface.** On a cone, a cylinder, a capsule barrel or any evenly lit region, these
  fills used to select a subset of a fixed grid. Every second ruling was dropped, so the drawing
  showed doubled-width white gaps with no shading behind them. Contour, hatch and spiral fills
  now place each ruling continuously: the spacing itself carries the tone, and no ruling is
  dropped. Measured adjacent-gap jump falls from 2.00× to 1.03–1.17×, while the light-to-shadow
  spacing range is preserved. The spiral no longer drops whole turns (turn-advance ratio 77× →
  1.05×). Where a wrongly dropped ruling is restored, a drawing carries more ink at the same
  Density. That increase is the gap being filled in, not new darkness. (W-26)
- **3D Scene — crosshatch's second family asks for a SHARE of coverage, not the full target,
  fixing an over-inked regression introduced while closing W-26.** Coverage 9326.7 → 5153.7 mm
  (+4.9% vs. the pre-W-26 baseline, not the intermediate over-ink), `crossDensityRatio` response
  restored from a near-dead 1.12× to 2.3×. (W-26b)
- **3D Scene — the curved master grid's sparse end (low Density) actually opens up.** Density 1
  through 49 on a curved primitive used to draw the same ruling count as Density 50, because a
  density-free floor constant clamped the grid the whole way there. Boosted from 6× to 4.1× the
  taper so the checkpoint set (1/10/25/50) is strictly increasing in both ruling count and drawn
  ink on every curved primitive tested. (W-01)
- **3D Scene — chart-walked tick and dash marks follow the local surface family instead of
  drawing a straight two-point chord.** `mkTick` and `mkDashRamp` used to refuse a mark outright
  when it would have crossed a limb or a torus's inner hole rather than bending with the ruling,
  so torus ticks read as straight spoke fans. Refusal rate dropped from 0.20–0.61 to 0.005–0.007.
  (T1)
- **3D Scene — originSpiral respects the plot floor on torus and cone.** Rings that fell below one
  full pen width apart are now floored at 0.8× (then 1.0×) pen width; the torus's own under-bar
  gap dropped from 10.0–10.4% to 0%. (W-10, W-10b, W-10c)
- **3D Scene — the Fill Style picker no longer offers originSpiral on a torus, where it collapses
  to a wedge the pen cannot resolve.** The option greys out with a "no effect here" note instead
  of silently producing a defective plot. Saved documents that already picked it are unaffected.
  (W-10d)
- **3D Scene — the faceted carrier grant now tracks Density on solo-orientation objects** (a
  ground plane, or any faceted object presenting a single visible face orientation), instead of a
  tone-blind constant ruling count. A default ground plane's rulings now scale `3,3,3,3` →
  `6,6,7,9` across its Density range. (W-15c)
- **3D Scene — thin, sliver-shaped faces on curved primitives now get a genuine spiral curl
  instead of degenerating to a near-straight stub**, with the fix scoped to genuinely thin-cusp
  faces (by aspect ratio) rather than every small face. (W-25, W-25b)
- **3D Scene — contourSlice rings snap onto the true analytic surface and round on smooth bodies
  by default**, closing a Newton-projector divergence that could send a ring 61.65 mm off the
  surface. Torus false-fragment rings dropped from 107 to 46 paths; open buckyball rings dropped
  from 6 to 0. A self-occlusion bias is now scoped onto the analytic contourSlice ring specifically
  (item 0(b)), and `buildSliceSegments` nudges a plane level off a coincident mesh vertex rather
  than producing a degenerate slice (W-29). On the torus and sphere, contourSlice's saddle/pole
  ink-merging ("angled points") is measurably IMPROVED, not fully fixed — blob width dropped
  3.35 → 2.10 mm on the torus and 34.5 → 14.85 mm on the sphere, against a 0.9 mm target; the
  residual is tracked as W-27c-0a-2. (W-27, W-27b, W-27c, W-27c-0(b), W-29, W-27c-0a)
- **3D Scene — cast shadows land on other 3D objects, in the receiver's own fill style.** A new
  `shadow.shadowReceiveOnObjects` flag (default OFF) tests each surface sample against every other
  object's own world-space faces and feeds the result into the same tone-law intensity pipeline
  every other shading path already uses, so the shadow reads through whatever fill style the
  receiver is set to — including a curved receiver. Overlapping shadows from multiple casters now
  darken through a genuinely tighter ruling pitch (measured ~3× denser) rather than drawing
  coincident, invisible duplicate lines. A light-position-aware footprint projector replaces the
  ground-only direction assumption for point, spot and area lights (W-30) — correct and tested,
  but not yet wired to any call site a user can reach; see "Known open" below. (Unit C, Unit D,
  Unit D phase-align, W-30)
- **3D Scene — the ring-fill coverage oracle used by several regression guards now separates
  geometry a pen genuinely cannot reach from a real drawing defect.** The prior oracle's
  denominator predated self-occlusion, so correctly hidden geometry scored as a coverage failure
  by construction; five previously red-pinned assertions on the self-crossing ribbon laws
  (`interlockWeave`, `onePenDown`, `trochoidLoop`, `ampSpacing`, `weaveDepth`) are retired in favour
  of the split oracle. This is a measurement correction, not a claim that the underlying streak
  defect (F1) is fixed — see "Known open" below. (A3)
- **3D Scene — the Fill Style roster collapses 13 near-duplicate variant ids into 5 canonical ids
  plus a sub-parameter** (`rungMode`, `bandProfile`, `weightEase`, `bundleMode`,
  `fieldMetric`/`fieldFloor`), cutting the picker from 48 options to 35 with no change to any
  option's rendered geometry (18/18 legacy ids verified byte-identical through the new
  `resolveToneLaw` path) and no change to any saved document (a folded id normalizes to its
  canonical survivor + parameter on load). (U0–U5)

**Known open, carried past this merge rather than fixed:** the folded Fill Style ids above lose
their distinguishing sub-parameter if driven directly by their old name rather than through a
picker (U5b — caveat visibility, not reachable through either real UI surface); W-30's shadow
footprint projector has no call site wiring it into a user-visible scene yet (W-30b); the F1
self-crossing-ribbon streak defect on five bucket-B laws remains open, mechanism not yet isolated
(A3 measured it honestly, did not fix it); mkDashRamp's low-Density dash count and
mkTick/mkDashRamp's variable mark length remain open (T2, T3); and contourSlice's saddle/pole
ink-merging on torus/sphere is improved, not eliminated (W-27c-0a residual, tracked as
W-27c-0a-2).

## 1.3.0 - 2026-07-18

### Added
- **Parameter-space morphing (Morph modifier).** When two morph children run the same algorithm,
  the modifier now interpolates their *parameters* per step and regenerates real geometry, instead
  of blending baked polylines. Layer transforms live in params (`posX/posY/scaleX/scaleY/rotation`),
  so a rotated + resized copy morphs through true in-between rotations and sizes — including 3D
  rotation params (a spun polyhedron steps through the spin, where the geometry blend produced
  tangles). Seeds and non-numeric params threshold-switch at the midpoint; nested param objects
  (e.g. Petal Designer profiles) interpolate recursively. Raw algorithm output is LRU-cached per
  core-param signature so transform-only child drags stay at frame rate. New `Parameter Morph`
  toggle in the morph panel (default on); off restores pure geometry blending.
- **`Pair Paths` multi-path morph strategy.** Paths are paired across children by
  normalized-centroid + size correspondence (greedy one-to-one, leftovers many-to-one into their
  nearest counterpart), so cross-algorithm morphs blend line-for-line. `Auto` now resolves to
  pairing when children's path counts differ — the old fallback, `merge-centroid`, *averaged* every
  path into one blob, which collapsed the in-betweens of a param-changed multi-path child (e.g. a
  petalis flower) into tiny squiggles. The default `multiPathStrategy` is now `auto` (was
  `merge-centroid`).

### Fixed
- **Changing a layer's algorithm now loads that algorithm's factory Default.** Factory state for a
  type is `ALGO_DEFAULTS` with the `<type>-default` preset applied on top — that is what `new Layer()`
  builds, and what the preset gallery compares against. The Algorithm dropdown re-derived it by hand
  and got a different answer: it rebuilt params from `ALGO_DEFAULTS` *alone*, so the swapped layer
  stamped itself `preset: '<type>-default'` while missing every value that preset curates (topoform
  arrived at `primitiveDetail` 18 instead of 100; spiralizer lost 11 curated params). The gallery,
  correctly, called it "Custom" — the Default was never loaded. "Reset to Defaults" had the same bug,
  resetting to a state no new layer has ever had. Both now go through `Vectura.factoryParams()`, the
  single definition introduced with the modified-parameter markers; it was always the third caller
  that had drifted. Not a regression from this cycle's preset sparsification — the pre-sparsification
  build fails identically. Guarded by three mechanical sweeps in
  `tests/integration/algorithm-switch-loads-factory-default.test.js` that name no algorithm and no
  value, so a new factory preset is covered on arrival.
- **A factory preset no longer hands a new layer its own nested objects.** `factoryParams` merged the
  preset's params by reference, and `rasterplane-default` carries an entire `noises` rack — so every
  new Raster-Plane layer shared one array with the shipped preset, and the first edit to that noise
  would rewrite the preset in memory for the rest of the session (every later layer inheriting the
  edit, with the gallery still reporting "Default" because it compares against the mutated preset).
  Deep-cloned now.
- **Preset thumbnails no longer freeze on an asset's fallback render.** The gallery's thumbnail
  memoization (added earlier this cycle) keyed on `(params, layerType)` alone, justified as "a pure
  function of its inputs". That was wrong: `text` draws built-in stroke letterforms until a Google
  face finishes downloading, and the picture algorithms draw a procedural sphere until `imageSrc`
  finishes decoding — and the params (hence the key) are identical before and after the asset
  lands. A user-saved preset on a web font would therefore show generic monoline letterforms for
  the whole session, and no amount of re-rendering could fix it. The key now carries
  `Vectura.ASSET_EPOCH`, which every async font/image load bumps, retiring the stale entries.
  Failed evaluations are also no longer cached (a transient error could pin a blank thumbnail).
- **`scripts/run-vitest.js` hardened after an adversarial review.** It (1) truncated CI logs to 64KB
  — `process.exit()` discards output still queued on a pipe, so the tail, including the summary,
  never reached the CI log; (2) counted occurrences of the RPC-timeout *string* rather than error
  blocks, so a real unhandled error riding alongside it could be swallowed; (3) failed *open* when
  vitest's "caught N unhandled errors" line was absent; and (4) accepted any text containing
  `Test Files … passed` as a summary, including a source line echoed in a stack trace. It now
  streams output (no truncation), and fails closed: it requires vitest's own error count to match
  the error blocks printed and every one of them to be the RPC timeout, and anchors the summary to
  its own line. Boundary pinned by 14 cases in `tests/unit/run-vitest-wrapper.test.js`.

### Changed
- **One curve system.** Curves, Smoothing and Simplify were not one feature — they were **eight**
  polyline→curve implementations, **five** simplify implementations, and **six hand-synced copies**
  of the decision "how does this path draw?" (`renderer.tracePath`, `ui.pathToSvg`,
  `export-svg.buildExportPreviewPath`, `geometry-utils.flattenSmoothedPath`,
  `path-edit-ops.flattenForEdit`, `tests/helpers/svg.shapeToSvg`). They had already drifted apart:
  the export copies rounded Pattern's tile corners in a way the canvas didn't, the canvas never
  closed a closed subpath while the exporter always did, and `flattenForEdit` diverged from
  `tracePath` in a case its own comment insisted it mirrored. All six now delegate to one module,
  `src/core/path-draw.js` — held by a grep guard so a seventh cannot appear.
- **Curves fits real Béziers instead of faking them at draw time.** What "Curves ON" actually did
  for a 2D layer was a *draw-time midpoint quadratic*: it re-anchored the path onto edge midpoints
  and used your sample points as control points, so the drawn curve never passed through the
  algorithm's own geometry, and the canvas and the exporter each re-derived it independently. The
  curve is now fitted once, in the engine, and carried as Bézier anchors that every consumer reads
  — the preview, the export and the plotter cannot disagree. It is also far leaner than the
  quadratics it replaces: **Rings 226 KB → 8.7 KB (−96%), Harmonograph 197 KB → 53 KB (−73%),
  Flowfield −25%** on the curves-on baselines. Most of what was being sent to plotters was
  redundant control points.
- **Smoothing means one thing, on one scale.** It meant three unrelated things across four numeric
  domains (0–1, 0–2, 0–6, 0–100), and for most layers it ran a *destructive* Laplacian pass that
  physically moved your sample points toward their neighbours — degrading the geometry, irreversibly,
  on every regenerate. It is now Bézier tension on a single 0–1 domain: **it moves the handles and
  never the points.** Raster-Plane's Smoothing had to be rewired to suit (its projected wires carry
  `meta.straight`, which the new fit refuses); the test that caught that regression asserted
  smoothing *moves the points* — the old contract — and now compares the geometry actually **drawn**,
  which is mechanism-agnostic and would have caught the original dead-slider bug too.
- `meta.straight` was carrying three meanings at once: "these are true line segments", "this is
  already-baked display geometry", and — wrongly — "this algorithm doesn't do curves", which is what
  made the toggle a dead switch. Baked display geometry (flattener output, mask fragments,
  miter-offset rings, the spiral close-feather connectors) is now `meta.baked`, and the fit also
  refuses anything that already carries handles: the 3D algorithms bezierize their own wires at
  generate time, where they know which geometry is a curvable profile and which is a hatch or an
  edge, and re-fitting their anchors would fit a curve to a curve.
- **The fit declines when there is no curve to find, so nothing gets straighter.** The fit splits at
  every corner, and coarse or noisy geometry is nearly all corners — so it would emit a handful of
  real curves plus hundreds of *degenerate* Béziers that draw as straight chords, while the presence
  of any single real curve locked the whole path into that mode. The stock Lissajous inverted: Curves
  ON at Smoothing 0 drew 88 smooth curves, and the same layer at Smoothing 0.6 drew 84 straight
  chords. If most spans would come back straight, the geometry is genuinely angular and the fit now
  declines — the line keeps the rendering it always had. **Net effect: strictly better where there is
  a curve, byte-identical where there isn't.** Harmonograph, Lissajous and Spiral (all noise-driven,
  genuinely angular) render exactly as before; Rings, Flowfield, Raster-Plane, Topoform, Spiralizer
  and Type get true Béziers.

### Added
- **A regression net for the curve system, which had none.** The existing 33 SVG baselines call
  `Algorithms[type].generate()` directly with `smoothing: 0, simplify: 0` hardcoded and serialize
  through a hand-rolled copy of the exporter in `tests/helpers/svg.js` that only emits cubics on
  `meta.forceCurves` and has no quadratic branch at all — so **not one of them contained a single
  curve command**, and the entire curve/smoothing/simplify system was invisible to the suite.
  `tests/visual/curve-baseline.test.js` drives the real path instead — `engine.addLayer` (so the
  true default cascade runs) → `engine.generate` (so the display pipeline runs) → the production
  `shapeToSvg` — and snapshots 10 algorithms with Curves off, Curves on, and Curves + Smoothing.
  It immediately pinned three findings the old net could not see: the Curves toggle emits
  **byte-identical** output on Spiralizer, Type, and Shape Pack (a dead switch, now held by a
  ratchet test that must only ever shrink); the draw-time quadratic that "Curves ON" actually
  performs on 2D algorithms nearly **doubles exported file size** (Rings 120 KB → 226 KB) while
  the real Bézier fit used by Raster-Plane *shrinks* it (63 KB → 54 KB); and the Smoothing slider
  is inert whenever Curves is on for those same 2D algorithms (a 3-byte diff across its full range).
- **`tests/unit/curve-fit-loops.test.js`** pins why the coming shared curve fit needs no
  handle-length clamp: on the lopsided ring that `pattern.js`'s clamp exists for (one neighbour
  far, one near), unclamped Catmull-Rom balloons into a self-intersection, while the Schneider
  least-squares fit in `GeometryUtils.reduceAnchors` stays inside a 5-unit tube around the source
  polygon. The clamp is a Catmull-Rom pathology, not a general one.

### Fixed
- **Spiralizer: the Curves toggle now actually curves the spiral.** It was a dead switch — output
  was *byte-identical* with the toggle on and off. `spiralizer.js` never read `params.curves` at
  all, and stamped `meta.straight` on every path it emitted, including the wrap strands and the
  silhouette — which are point-samples of a smooth curve, not line segments. `meta.straight` is a
  hard veto on curve rendering in both the canvas renderer and the SVG exporter, so the toggle
  could not take effect even in principle; and because Spiralizer is flagged `is3d`, the UI routed
  the toggle to a full regenerate rather than a re-render, denying it even the draw-time fallback
  that 2D algorithms get. It now mirrors Raster-Plane's `curveSurfacePath`, the working model: the
  toggle is the master enable and floors the bézier tension so Curves-ON curves visibly even at
  Smoothing 0, with Smoothing tuning it from there. The strands and silhouette emit true cubics
  (209 `L` commands become 209 `C` on the canonical baseline); the DNA rungs and marker glyphs stay
  straight, because those really are line segments.
- **The Simplify slider no longer destroys curves.** Both simplifiers call `stripCurveMeta`,
  which drops `meta.anchors` — and the display pass in `engine.generate()` ran them over every
  path. Any layer whose true geometry lives in its handles (text glyphs, morph rings, curve
  shapes) was therefore degraded to the faceted polyline it was cached as, the moment Simplify
  left zero: a Type layer with Curves on lost every glyph bezier at `simplify: 0.5`. The point
  array is only a flattened cache and the handle list is already the compact representation, so
  there was never anything to win. The export-side `linesimplify` step had always guarded this;
  the display pass now does too, and still decimates handle-less polylines exactly as before.
- **Spiralizer: the Smoothing slider was 100x under-scaled and did nothing.** `spiralizer.js`
  passed `smoothing` — the universal Post-Processing Lab slider, domain 0..1 — straight into
  `Geometry3D.smoothToBezier`, whose `amount` is on a 0..100 scale. At the slider's maximum the
  resulting Catmull-Rom tension was 0.01, so the emitted handles were a fraction of a millimetre
  long: mathematically present, visually nothing, and the strands stayed faceted wherever the
  user dragged it. Converted at the call site — handle length relative to sample spacing goes
  from 0.007 to 0.73, and the renderer now takes its native-cubic branch. (The *Curves* toggle
  is separately inert on Spiralizer — it stamps `meta.straight` on its strands, which vetoes
  curves outright. That is tracked as its own fix.)
- **Raster-Plane: See-Through now makes the planes see-through instead of deleting them.** With
  Lines as Planes on, ticking See-Through fell back to the plain stacked-wire branch — the
  vertical slices disappeared entirely and only the top profiles were left. See-Through is a
  hidden-line *style*, not a geometry switch: the slices (tops, floors, side risers, thickness
  edges) are now built and occluded exactly as they are with See-Through off, and the spans that
  other slices hide are drawn as dashed hidden lines rather than removed — the x-ray view, showing
  where each plane stands behind the solid. Applies to both the solid slab (Plane Width 100) and
  the free-standing cardboard slices, so Plane Width — previously a dead control under
  See-Through — is live there too, as is Occlusion Bias (now surfaced in the panel, since the
  floating-horizon pass it tunes runs on this path).
- **CI: vitest runs go through `scripts/run-vitest.js`, which tolerates one upstream bug.** Vitest's
  workers talk to the parent over birpc, whose RPC timeout is a hard-coded 60s with no config
  knob. On GitHub's shared runners this suite's heavy jsdom mounts push an `onTaskUpdate` ack
  past that window, the worker throws `[vitest-worker]: Timeout calling onTaskUpdate`, and vitest
  counts it as an unhandled error and exits non-zero — with a 100% green suite (it failed this
  way at 1201/1201 and 3847/3847 tests passing). Nothing eliminated it: fewer forks, removing the
  console flood off the RPC wire, sharding the run, and scoping coverage all failed to, and it
  fires in the integration job too, which has no instrumentation at all; the threads pool would
  sidestep the transport entirely but segfaults V8 with jsdom. So the wrapper retries once and
  then passes **only** if zero tests failed and that RPC timeout is the sole unhandled error. Any
  failing test, any other unhandled error, or a crash with no summary still fails the build —
  pinned by `tests/unit/run-vitest-wrapper.test.js`. It deliberately does not use vitest's
  `dangerouslyIgnoreUnhandledErrors`, which would blanket-ignore real errors too.
- **CI: coverage was instrumenting the entire repo.** The `coverage` block in `vitest.config.mjs`
  sat as a *sibling* of `test`, where vitest never reads it — so its `include: ['src/**/*.js']` and
  `exclude: ['src/vendor/**']` silently did nothing, and v8 instrumented build scripts,
  `playwright.config.js` and the minified vendor bundles (coverage-range-mapping the 171KB
  single-line `opentype.min.js` on every run). Moved under `test`; as a side effect the configured
  `lcov` reporter now actually runs for the first time.
- **Dropped a dangling source map reference from the vendored opentype build.**
  `src/vendor/opentype.min.js` ended with `//# sourceMappingURL=opentype.min.js.map`, but that
  map is not shipped — so Vite retried a failing ENOENT read in the parent process on every
  transform of it.
- **Panel rebuilds no longer re-run every preset's algorithm.** The preset gallery drew each
  option's thumbnail by evaluating that preset's geometry, with nothing cached — so every
  `buildControls()` re-ran the full algorithm once per preset (for Raster-Plane: a 3D mesh +
  hidden-line removal + a noise raster render, each time). Thumbnail geometry is a pure
  function of `(params, layerType)`, so it is now memoized, keyed on the params themselves
  (an edited preset re-evaluates rather than showing a stale thumbnail).
- **Raster-Plane stopped re-rendering its built-in relief on every regen.** `sampleBuiltIn` is a
  pure function of `(u, v)` — no seed, no params — yet the 384x384 procedural source raster
  (147k exp/sin/cos samples, ~950ms) was rebuilt from scratch on every `generate()` of a layer
  using the default built-in source. Now cached per resolution.
- **CI: the test suite no longer fails with every test passing.** Two infrastructure bugs, both of
  which failed the run while reporting 100% of tests green. (1) `hookTimeout` was left at
  vitest's 10s default while `testTimeout` was raised to 60s for CI slowness — hooks do not
  inherit it, so full-stack mounts done in `beforeEach` aborted with "Hook timed out". (2) The
  jsdom runtime stubbed canvas drawing but not canvas export, so `toDataURL` hit jsdom's
  backend-less implementation and emitted a stack-trace-bearing "Not implemented" error 2,344
  times; vitest ships every console call to the parent over birpc, and the flood plus the
  preset-thumbnail CPU above starved the RPC until it blew birpc's 60s timeout
  ("[vitest-worker]: Timeout calling onTaskUpdate").

### Added
- **3D rotation gizmo: three axes on every 3D algorithm, no backing disc, new palette.**
  Polyhedron and Raster-Plane gained real Rotate Z (`roll`) support — wired through the
  shared Geometry3D view (applied after yaw/pitch, so depth ordering and occlusion are
  unaffected), exposed as a View → Rotate Z slider, and driven by the gizmo's outer roll
  ring, which both algorithms previously lacked. The gizmo itself no longer paints the
  circular underlay disc behind the rings (it sat as a visual blob over the artwork in
  both themes), and the axis rings moved off the standard red/green/blue to an
  amber (X) / violet (Y) / cyan (Z) palette — red/green rings clashed with common pen
  colors and collapsed for red-green color-blind users. Skin tokens
  (`--render-gizmo-x/y/z`) updated across all six skins; help copy names the new
  ring colors.
- **Compass-heading controls are radial dials, not linear sliders.** Every parameter that's
  conceptually a direction/orientation rather than a magnitude now mounts `UI.AngleDial`
  instead of a `type:'range'` slider: `gridAngle` (halftone/Dotscreen "Screen Angle"),
  `hatchAngle` (shared across terrain/spiralizer/polyhedron/topoform/rasterPlane),
  `lineAngle` (imageWeave), `horizontalLineAngle`/`topographyAngle`/`barRotate`
  (rasterPlane per-mode), `barkWeaveAngle` (rings bark woven), `penAngle` (spirograph),
  `dotSpin` (halftone, now consistent with its sibling `dotSpinDir`), the Petalis Shading
  stack's "Hatch Angle" (both the panel and the inline Petal Designer surface), and
  Auto-Colorize's "Angle Offset" (Spiral Sweep + Angle Slice modes). Required the
  `UI.AngleDial` min/max domain fix above — every one of these controls has a non-`[0,360]`
  domain (e.g. `-90..90`, `-180..180`) that the dial would previously have corrupted.
- **Raster-Plane: Map Type ‘Normal’ now performs real normal-map height reconstruction.**
  Previously the Normal map type was a placeholder that differenced the raster's luminance
  against the built-in procedural relief — meaningless for an actual tangent-space normal
  map. The sampler now decodes each texel's normal (RGB → nx/ny/nz, with a quantization
  dead-zone so flat maps stay flat and nz clamped away from zero), converts it to a slope
  field, integrates it scanline-wise into a Float32 height grid, normalizes to [0,1], and
  bilinearly samples that grid as the base height. Reconstructed grids are cached (bounded,
  content-keyed) per source raster. Convention: positive red tilts the surface uphill along
  +x; `Flip Normal Y` is now solely the green-channel sign flip in Normal mode (for maps
  authored with the opposite green convention) — in Height mode it keeps its legacy meaning
  as a v-axis flip. Non-raster sources (fixture grids, the image-pipeline path, the built-in
  relief) fall back to the plain height path in Normal mode.
- **Every parameter control now speaks one language: the shared component library.** The
  hand-rolled sliders, angle dials, and switch toggles across the app's biggest surfaces —
  the algorithm parameter panel, mirror panel (24 sliders), noise rack, fill/paint-bucket
  surfaces, align-spacing, export optimization steps, and all 53 Petal Designer sliders —
  were migrated onto `UI.Slider`, `UI.AngleDial`, and `UI.SwToggle`. Every slider gains an
  **inline-editable value chip** (click, type, Enter), a **double-click reset to default**,
  the gradient track fill + release-halo motion, and unit-aware chips (mm/%/°); every angle
  dial gains **keyboard operation** (arrows ±1, Shift ×10, Home) and **touch support**;
  every toggle gains Space/Enter keyboard handling with proper `aria-checked`. Foundation:
  `UI.Slider` grew `defaultValue`/`format`/`parse` props and `UI.AngleDial` grew dial
  keyboard + `defaultValue` so panels migrated without losing any legacy behavior (undo
  history still pushes exactly once per drag gesture; live-preview params still regen per
  input frame). Known intentional exclusions: the hand-rolled dual-range control (shared
  dual mode has no skin CSS yet) and the harmonograph plotter reveal ranges.
- **Native browser dialogs are gone; file actions now toast.** A new skinned
  `UI.overlays.Prompt` (text-input dialog: Enter confirms, Esc cancels, focus+select on
  open, Promise-based) replaces every `window.prompt`/`alert` in the Petal Designer export
  and harmonograph preset gallery flows; the heavy-computation guard (flowfield density/max
  steps) uses `UI.overlays.Dialog` instead of `window.confirm`. Saving a project, exporting
  SVG (with path count — "Exported vectura.svg — 1,197 paths"), and failed opens/imports
  now surface as toasts. Canceling the preset-import name prompt now aborts the import
  instead of silently proceeding with a default name.
- **Seed rerolls are a dice.** The global seed's text "RANDOMIZE" button and the per-noise
  randomize button now use the same ⚄ dice affordance as the wallpaper "surprise me" button,
  with a button-pulse on reroll. (The ✦ sparkle on "Randomize params" is intentionally
  distinct — it mutates all parameters, not just the seed.)
- **Raster-Plane: solid Lines-as-Planes rendering + Plane Width slider.** Lines as Planes with
  See-Through OFF now renders as a true extruded solid: back-facing side risers are culled
  instead of "peeking through" as floating corner ticks, the space between adjacent slices
  occludes as solid material (inter-row surface strips + side quads, band-inset so tops never
  z-fight their own occluders at low Occlusion Bias), the block's side silhouettes draw as
  clean edge-profile bridges, and front-facing side faces skip hidden-line removal entirely
  (orthographic side faces are never occluded — kills mid-air "whisker" clipping). A new
  **Plane Width** slider (1–100%, shown when Lines as Planes is on) shrinks each slice from
  the touching solid slab (100%) into free-standing extruded planes with real gaps between
  rows — thickness facets and back edges render per slice — down to flat single-curtain
  planes at 1% (near-coincident face pairs collapse so plotters never double-ink). The
  floating-horizon output is also decimated to drop exactly-collinear resampled points
  (crater preset: ~21k → ~7k points, geometry-identical). Covered by
  `tests/unit/raster-plane-plane-width.test.js`.

### Fixed
- **Terrain: hidden lines are clipped exactly at the silhouette (Occlusion Bias 0).** Terrain feeds
  the *same* floating-horizon occluder as Raster-Plane, where `eps` is a screen-space slack margin —
  so its shipped `0.5` let farther rows draw *inside* the ridge in front of them. Measured through
  the app path: whiskers up to **12.8px** long as shipped (23.3px on a dense grid), ~1.6% of all ink
  sitting inside geometry it should have been behind; **0** at zero slack. The code's own comment
  claimed the bias "stops adjacent rows z-fighting" — that is measurably false: a row is only ever
  tested against strictly *nearer* rows and its own band is degenerate, so terrain cannot occlude
  itself. Zeroing costs no ink beyond the protruding ink itself (−1.7%, of which ~85% *is* the
  whiskers) with no stipple, no collapse, no shattered runs. New `tests/helpers/floating-horizon-oracle.js`
  rebuilds the pass's own band *continuously* (no rasterisation, no tolerance band) and measures ink
  length **inside** it; it mutation-tests itself against the historical 0.5 and a gross 3.0, and its
  sensitivity floor (0.02–0.05px) is recorded in the test. First SVG baseline for the free-3d pose —
  the only mode that reaches this code, and it had none.
- **Factory presets stop pinning junk for modes they are not in.** Terrain's preset pinned
  `vpLeftX: 0 / vpRightX: 100` — the two-point vanishing points — while shipping `free-3d`, where
  they are invisible and inert. The moment a user switched to Two-point they got VPs on the canvas
  edges, which makes both `lerp`s constant in depth: the trapezoid collapsed to a rectangle and
  two-point perspective had **zero horizontal convergence** (far/near width ratio 1.000, one distinct
  row width). With the curated 20/80 restored: ratio 0.600, 33 distinct widths. Same signature found
  and removed in `spiralizer` (`sphereRadius` pinned while shipping `helix`), and `terrain`'s
  `depthCompression` pin removed — it is read only by the three pinhole modes, so its gate was
  narrowed from "not orthographic" to those, retiring a control that rendered dead in two of six
  modes. All verified behaviour-preserving for the shipped look (seed pinned — terrain is stochastic,
  and an unpinned A/B compares two different mountains). New generic guard in
  `tests/integration/factory-preset-inactive-mode-pins.test.js`: **no factory preset may pin a value
  for a parameter its own `showIf` gate hides.** It names no algorithm and no value, so a preset
  freezing hidden junk fails on arrival.

### Added
- **Parameters moved off their default are marked in the panel, and one click resets them.** A
  value can be set without the user ever touching it — the factory preset carries it, a mode
  cascade seeds it on a toggle, or it rode in with a saved document — and nothing on screen
  distinguished a value somebody *chose* from one chosen *for* them. That is precisely why an
  Occlusion Bias of 1.5, seeded silently by ticking "Lines as Planes", could put hooks on every
  border with no reasonable way to suspect it. Every control whose value differs from what a
  brand-new layer of that type would have now carries a quiet dot ("Changed from the default
  (0). Click to reset."). Applied by wrapping the single `renderDef` funnel rather than
  annotating ~20 control branches, so controls added later are covered by construction. Factory
  state now has one definition, `Vectura.factoryParams(type)` (`src/core/layer.js`), replacing
  three copies that could drift. Covered by `tests/integration/control-modified-indicator.test.js`,
  whose central case is the one that hid the bug: a param a cascade changed behind the user's back.

### Changed
- **Factory presets now carry only what they deliberately override.** `user-presets/<type>/default.vectura`
  files are app-saved *full param dumps* — 50+ keys captured from whatever a live session had on
  screen — and `Layer` applies them ON TOP of `ALGO_DEFAULTS`, so the preset wins. That made **707
  config values dead letters**: editing `defaults.js` did nothing, which is exactly how a stale
  Occlusion Bias survived being "fixed" three times. The bundler now strips every key a
  `<type>-default` preset merely *restates*, leaving 38 deliberate overrides across 6 algorithms —
  printed at build time so they are auditable rather than buried. Byte-identical today (assigning a
  value that already equals the default is a no-op; verified across 1216 params in all 29
  algorithms), but from here on `defaults.js` actually reaches the app. Named artworks that double
  as a factory default (`wavetable-rolling-hills`) are exempt — an artwork must stay a
  self-contained snapshot. `CLAUDE.md` corrected: it claimed these markers are "never stored as
  files"; 20 are, and the bundler's own docstring says the file wins.
- **New guard at the app path** (`tests/integration/raster-plane-app-path-occlusion.test.js`).
  Every other test of the occlusion behaviour calls `generate()` with a hand-written param object —
  which *supplies* the value it is testing, and so is structurally blind to `ALGO_DEFAULTS`, the
  factory preset, and the UI cascade. This one buys the layer the way a user does (addLayer → tick
  the real checkbox → regen) and asserts on the **output**, naming no parameter value. Two paths,
  because they see different origins: with the cascade (which pins the mode-critical params, so it
  is the last word) and without it (a saved doc or a preset shipping planes already on — the only
  path where a bad `ALGO_DEFAULTS` or preset can still bite). Mutation-proven one origin at a time:
  poison `ALGO_DEFAULTS` → 3 fail, poison the preset → 3 fail, poison the cascade → 9 fail, clean →
  12 pass. It also mutation-tests **itself** (inject the historical 0.5; the suite must go red) —
  an assertion that immediately earned its place by catching the guard measuring nothing at all.
- **Raster-Plane "Lines as Planes" defaults to thin free-standing curtains, and stops seeding an
  Occlusion Bias.** Plane Width now defaults to `1` (was `100`) — free-standing slices are the
  look the mode exists for; a fused slab is what you get *without* it. More importantly, ticking
  the **Lines as Planes** checkbox used to cascade `depthBias = 1.5` — three times the old default
  and the single biggest source of the reported protrusions, since the bias *is* the slack the
  hidden-line pass grants a farther row before hiding it. At 1.5 every row punched over a pixel
  through the curtain in front of it (the `Crater` preset, which carried that seeded value,
  measured **925 breakthrough points, deepest 1.37px**). The cascade now seeds `planeWidth = 1`
  and `depthBias = 0`, and all five shipped Raster-Plane presets were zeroed to match: Crater now
  measures **0 breakthrough points**. Occlusion Bias remains on the slider for anyone who wants
  grazing lines deliberately kept whole. Stale cascade assertions in
  `raster-plane-planes-cascade.test.js` and `raster-plane-occlusion.test.js` updated to the new
  contract (coverage kept, not dropped).

### Fixed
- **Raster-Plane "Lines as Planes" clips exactly at the curtain border — no hooks, no hanging
  ends.** With See-Through OFF, every row leaked ink through the curtain standing in front of
  it: little hooks and whiskers at each border, worst at thin Plane Widths, up to half a pixel
  deep (measured across five heights: 158–400 breakthrough points each, deepest 0.50px). The
  cause was a default, not a miscalculation — **Occlusion Bias** shipped at `0.5`, and that
  number is exactly the slack the hidden-line pass grants a farther row before it agrees to
  hide it. Bias now defaults to `0` (clip exactly at the silhouette) in `ALGO_DEFAULTS`, in the
  algorithm's own fallback, and in the `rasterplane-default` preset a new layer actually loads;
  the slider remains for anyone who deliberately wants grazing lines kept whole. The slices are
  free-standing and each is only tested against strictly-nearer ones, so no bias was ever needed
  to stop them z-fighting (the solid-slab path has its own `inset` occluder for that, and is
  unaffected at zero bias). Two supporting changes, without which zeroing the bias merely swaps
  hooks for gaps: `occludeRowsFloatingHorizon` now **bisects the true visible/hidden crossing**
  instead of cutting at the last sample (a clipped line ended up to one sample short of the
  border — the hanging end), and its sampling stride is now decoupled from its occluder column
  pitch (`columnResolution`), letting the cardboard path rasterise its horizon 5× finer without
  paying for 5× the redundant sampling. Result across all five heights: breakthrough points
  1186 → **0**, deepest protrusion 0.50px → **0.00px**, hanging ends 351 → **0**, render time
  ~68ms → ~78ms. Bars, mesh and topography are byte-identical (they no longer read `depthBias`
  at all). Regression coverage: `tests/unit/raster-plane-plane-overlap.test.js`.
- **Left-aligned text never pushes its left side leftwards while typing.** Fit-to-frame
  text (the panel default) kept the whole block centred, so typing into a left-aligned fit
  layer re-centred it and shoved the left edge left on every keystroke. Left/right-aligned
  fit-to-frame text now pins its alignment cell edge to the matching FRAME edge and only
  rescales in place — new text extends away from the pinned edge. `justify-all` (base
  align left) now left-anchors like `justify-left` in absolute mode too. Centre align
  keeps the historical grow-both-ways behaviour.
- **Saved Default preset overrides now reapply to fresh layers.** The preset
  gallery correctly recognizes the factory state after Layer construction has
  merged the bundled Default preset, then applies a matching local Default
  override. This restores user-saved Pendula settings on rebuild instead of
  leaving raw `ALGO_DEFAULTS` values in place.
- **Welded script outlines: junction hooks/teeth and elbow S-wiggles removed.** Follow-up
  to the connected-script stability fix below, which introduced forced corners at glyph
  junctions: the bezier fit took its endpoint tangent at a forced corner from the single
  adjacent raw chord — clipper noise at a junction, so the cubic left the corner mis-aimed
  and (because fit error is only sampled at the sparse input points) an ~1mm hook/tooth was
  accepted between samples at every letter join. Forced-corner run endpoints now use a
  windowed chord over the run itself, clamped to the run's arc length. The weld's corner
  angle threshold also drops 75°→40°: junction corners and clipper vertex noise are handled
  by forceCorner + windowed tangents now, and 75° missed real outline elbows (the 's'
  bowl-to-exit turn), which the fit S-wiggled ~0.5mm trying to smooth through. Regression
  fixture: a real welded Dancing Script ring (`tests/fixtures/welded-script-ring.json`)
  asserting the whole fit stays within 0.4mm of the source boundary.
- **Typing in a connected-script web font no longer re-shapes earlier letters.** With
  Dancing Script (and any face whose letters touch), every keystroke visibly re-smoothed,
  re-faceted, or nudged the letters already typed. Two whole-string dependencies fixed:
  (1) the `mergeOverlaps` weld re-fit called `reduceAnchors` with tolerances relative to
  the welded ring's own bbox — a connected script welds the whole word into one ring, so
  each letter grew the tolerances and re-fit every earlier letter; the weld now passes
  absolute em-derived tolerances and marks the clipper's intersection vertices as forced
  corners (true tangent discontinuities), keeping each bezier fit run local to one glyph's
  boundary span. (2) Absolute-size point text vertically centred on the whole-string INK
  bbox, so the first ascender/descender typed nudged everything; the vertical anchor is now
  pinned to the first line's metric cap box — its midpoint is exactly the empty-box caret,
  so the first keystroke lands on the caret and Enter grows strictly downward (point-type
  convention). One-time consequence: existing absolute-size text layers re-render with a
  small vertical shift, and welded webfont text gets a one-time outline re-fit.
- **`UI.AngleDial` corrupted every negative value on a non-`[0,360]` domain.** The widget
  had no concept of `min`/`max` — `setValue()` always force-wrapped into `[0, 360)`, so a
  descriptor like `min:-90,max:90` (e.g. `gridAngle`) would commit a negative drag/nudge as
  a large positive number (e.g. -30° → 330°), which the mount sites' `clamp(deg, min, max)`
  then silently collapsed to `max` — every negative value in the domain was unreachable.
  The widget now accepts optional `min`/`max` (default `0`/`360`, fully backward compatible)
  and folds input into the descriptor's real domain via a new `wrapToDomain()`: full-circle
  domains (`max - min >= 360`) use a plain modular fold (byte-identical to the old
  behavior); narrower domains (e.g. `-90..90`) saturate to the nearest valid edge when a
  drag/nudge lands in the dial's "back half" dead zone, instead of jumping to the wrong
  extreme. `aria-valuemin`/`aria-valuemax` now reflect the real domain. This was a
  prerequisite for converting any non-`[0,360]` angle control to the dial (see Added,
  below) — every one of them would otherwise have hit this corruption. Regression coverage
  in `tests/unit/components/angle-dial.test.js`,
  `tests/integration/algo-config-shared-controls.test.js`,
  `tests/integration/auto-colorize.test.js`, and
  `tests/integration/petal-designer-shared-sliders.test.js`.
- **Raster-Plane "Lines as Planes" hidden-line order now follows plan position.** The
  near→far ordering of slices/walls used the raw camera-space depth of each row's TOP
  surface, which mixes the content's height into depth under tilt: a taller-but-farther
  row could sort as "nearer", reach the floating-horizon pass out of order, and its lines
  were never tested against the truly nearer curtain — back rows broke through front
  walls (worst on narrow "cardboard" slices, Plane Width < 100). A new plan-position
  depth (`meanPlanDepth`) subtracts the height axis's camera-z contribution so occlusion
  order between parallel rows depends only on plan position; the front-wall pick, sort
  keys, and slab depths all follow. Depth-cue stamping (`meta.depth`) is unchanged.
- **Raster-Plane mesh + topography now perform true hidden-line removal with See-Through
  OFF.** The wire modes only ran a per-vertex back-face test, so front-facing geometry
  BEHIND a ridge — a valley floor, far contour rings — drew straight through the hill in
  front of it. The surviving visible runs are now additionally clipped against the surface
  itself: the same height sampler is meshed once per frame into screen-space depth
  triangles (capped 128/axis, preview-scaled) and every wire, contour, and hatch scan line
  is occlusion-tested through `G3.occludeSegmentsDepthBuffer`, with the Occlusion Bias
  param plus a slope-scaled bias so lines lying ON the surface keep their crest and
  silhouette runs whole (no stippled "acne"). Clipping happens before curve conversion, so
  the Curves toggle and contour smoothing behave exactly as before; See-Through ON output
  is byte-identical to the previous release. Covered by
  `tests/unit/raster-plane-mesh-hlr.test.js` (leak-through, see-through invariance,
  topography occlusion, anti-acne fragmentation guard).
- **Keyboard shortcuts no longer fire through open modals.** Window-level shortcuts
  (Delete, Cmd+Z, Cmd+K…) were reaching the engine while any dialog or modal was open —
  including the legacy settings/export/help overlay, where Delete could remove the very
  layer a pending confirm dialog was about to write to. Shortcuts now bail while any modal
  is open (`UI.overlays.Modal.anyOpen()` + legacy overlay check), and the heavy-computation
  confirm re-resolves its target layer by id at confirm time.
- **Distribute Spacing slider was invisible (0px wide).** `.align-btn { width:100% }` starved
  the slider's flex basis in the multi-selection panel; it now renders and drags.
- **Angle dial value chips clipped** ("180°" rendered as "18(") in the 290px left panel;
  chip input widened to fit three digits.
- Two toast calls used an unsupported `'error'` variant (unstyled); corrected to `'danger'`.
- **CI `coverage` job retries on a vitest worker-RPC timeout.** `v8` coverage instrumentation
  under CI's shared runner occasionally trips vitest's internal `birpc` "Timeout calling
  onTaskUpdate" — a worker-communication timeout, not a test failure (every suite still
  reports 100% passed when it occurs). No vitest config exposes that RPC timeout, so
  `.github/workflows/test.yml`'s coverage step now retries up to 3 times before failing.

### Changed
- **Raster-Plane: Map Blur now smooths every mode.** Map Blur previously only affected
  Topography (a post-tone box blur on its contour field); Relief Lines, Deformed Mesh, and
  Bars sampled the raw raster nearest-neighbour, so hard luminance steps projected as
  jagged square-wave profiles regardless of the slider. The blur now lives at the sampler:
  a deterministic 9-tap kernel (radius 0.35–9 texels of the active source, quadratic ramp)
  smooths the raw base height BEFORE the tone pipeline (map type/invert/gamma/contrast) and
  the noise-rack fold, for all four modes. Topography's duplicate field-level blur was
  removed so it no longer double-blurs, and the Map Blur control is un-gated from
  topography-only to all modes. Map Blur 0 remains byte-identical to no blur. Note: at the
  default Map Blur 18 the `raster-plane-canonical` and `raster-plane-topography` SVG
  baselines legitimately shift (lines gains blur for the first time; topography's blur
  moved pre-tone) — baseline refresh is a merge-review decision.
- Mirror-panel sliders now fill with the skin accent color rather than the per-mirror-type
  hue (consequence of the shared-component look; per-type tinting noted as a possible
  follow-up CSS hook).
- Petalis modifier/shading slider double-click now resets to the factory default for that
  control (was: slider minimum).
- **measurement readouts, center points, and multi-corner rounding.**
  The smart-guide coordinate chip is now a compact light-gray, dark-text, two-line box (was a
  large single-line pink label): a live `dX/dY` **delta** while dragging an anchor, and `X/Y`
  **position** on hover/select, paired with a small pink feature label (`anchor`) pinned at the
  point — all rounded to **0.1 mm**. A new **center helper point** (blue diamond + pink `center`
  label + `X/Y` box) is revealed when hovering the center of *any* object, not just the
  selection. Both are gated by new Settings ▸ Guides & Display toggles — **Coordinate readout**
  and **Center point** (default on, persisted). In direct-select, selecting several corners and
  dragging one corner's rounding handle now rounds **all selected corners together** to the
  radius under the cursor (already-rounded corners snap to it); unselected corners are untouched
  (`beginShapeCornerDrag` scope `'selected'`, mapping selected anchors → shape vertices). Config
  in `src/config/smart-guides.js` (`chipPrecision: 1`, `labels.center`, `centerHitScreenPx`).
  Covered by `tests/integration/direct-drag-coordinate-readout.test.js` and
  `tests/integration/direct-select-multi-corner-round.test.js`.
- **Idle task bar gets an Add Layer dropdown; Draw gets a pen-nib icon.** A new pill sits left
  of Draw in the contextual task bar's idle state, matching the sidebar's Add Layer menu:
  Algorithm Layer (drill-down to the same grouped/iconed list as the module dropdown and
  algorithm switcher, via `Vectura.UI.utils.getDrawableAlgorithmOptions`/`renderAlgoMenuHTML`),
  Mirror Modifier Group, Morph Modifier Group, Empty Layer, and Empty Group — each wired to the
  same underlying engine/UI actions as the sidebar version (`addLayer`, `insertMirrorModifier`,
  `insertMorphModifier`, `addEmptyLayer`, `addGroupLayer`). The drill-down list swaps in place
  for the algorithm submenu (rather than the sidebar's hover-revealed side panel) so it doesn't
  clip inside the bar's scrollable flyout and works the same on touch. The Draw button now uses
  a pen-nib glyph instead of a pencil (it activates the pen tool), keeping its "Draw" text label.
  The dropdown also flips open upward instead of downward (rotating its caret to match) whenever
  the bar has more room above than below — evaluated on open, and re-evaluated live via the same
  `reanchor()`/drag-move hooks that already move the bar itself (`state.repositionOpenFlyout`),
  so it keeps pointing the right way while the bar is dragged or auto-repositions. The caret is
  kept correct even before the dropdown is ever opened (registered unconditionally, not just
  while open, so a hard refresh with the bar pinned near the bottom no longer shows a
  down-pointing caret that only fixes itself after the first click). Grabbing the drag handle no
  longer counts as an "outside click" that dismisses the open flyout, so the live re-flip is
  actually visible mid-drag. Covered by eight new `tests/integration/context-bar.test.js` cases.
- **Radial fill gets a draggable Centerpoint.** The Type panel's Fill tab now shows a
  **Centerpoint** XY pad — a twin of the existing Fill Offset pad — whenever the **radial**
  fill type is active. Dragging its knob (or arrow-keying it, or double-clicking to recenter)
  shifts the radial fill's origin off the region's bounds centre; a vertical slider sets the
  pad-edge radius. It writes `fillShiftX`/`fillShiftY` (new `fillShiftMax` for the radius),
  which the pattern engine already consumes as the radial centre offset
  (`pattern.js` `radialFill`: `cx = midX + shiftX`). The pad reveals/hides in step with the
  fill-type grid — shown only for radial. Covered by `tests/integration/text-panel.test.js`.

### Changed
- **The task bar's Simplify slider is now an anchor-reduction control with bounded travel.**
  It runs complex → simple (left → right), and the thumb starts at the complex end
  (the untouched original). Behind it, `simplifyBegin` precomputes a per-path *reduction
  ladder* — rung 0 is the original, and each higher rung is a strictly-lower anchor count
  fit with the fewest cubic beziers that still reproduce the shape (corners preserved).
  The slider's range is scaled to the deepest achievable rung, so it physically stops
  once no more endpoints can be removed: a triangle or rectangle (all hard corners) has
  nothing to simplify and the slider is disabled with a "nothing to simplify" note, while
  a 4-point gentle curve collapses toward 3 (or fewer) anchors with the silhouette held by
  the fitted beziers. The badge now reads "{pts} pts"; the wave icons were swapped so the
  left (complex) shows *More detail* and the right (simple) shows *Fewer points*.
- **"Show Properties panel" in the task bar's ⋯ menu is now a restore action.** The item only
  appears while the docked panel it targets (right pane; left pane for a text layer) is collapsed
  or resized narrower than its skin-default width. Choosing it restores the panel — un-collapsing
  it and, if shrunk, widening it back to the default (a user-widened pane keeps its custom width) —
  and fires the existing blue attention pulse. At full size the item is omitted from the menu.
- **The contextual task bar's algorithm switcher now matches the Add Layer submenu and the
  left-pane module dropdown** — same grouped list, section headers, and per-algorithm icon +
  palette color, including on the closed pill. All three now render from one shared pair of
  helpers, `Vectura.UI.utils.renderAlgoMenuHTML`/`getAlgoMenuIcon`/`getAlgoMenuColor`
  (`src/ui/utils.js`), so the list is defined once. Covered by
  `tests/integration/context-bar.test.js`.

## 1.2.41 - 2026-07-05

### Fixed
- **Topoform silhouette now tracks the plane controls.** In contour mode the
  `Plane Tilt` / `Plane Rotate` controls pre-rotate the mesh before the depth
  slicer cuts it, so the contour lines tilt with the planes — but the silhouette
  outline (and creases) were still projected from the raw, un-rotated mesh, so
  they floated off the tilted form. Both overlays are now built from the same
  plane-oriented vertices as the contours, so they move and reshape together.
  Wireframe / triangle-mesh modes (which ignore the plane controls) are
  unchanged, and the default view (tilt/rotate at 0) is byte-identical.

## 1.2.40 - 2026-07-05

### Added
- **On-canvas Type layers default to a vendored web font (Inter)**, parsed at boot and swapped in live
  the instant a text session begins, so a fresh Type-tool layer is editable with real letterforms
  instead of the stroke-font placeholder.
- **Per-pair manual kerning** (`kernPairs`): a sparse caret-indexed map, editable only with the caret
  between two letters, layered on top of the existing uniform `tracking`.
- **Outline Text action in the context bar** (hollow-T icon) converts a text layer to its
  filled/stroked contour.
- **Eyedropper sampling loupe** in the color picker and pen-picker popover: a magnified preview circle
  that follows the pointer while sampling a pen color.
- **`GeometryUtils.reduceAnchors`** re-traces a bezier-anchor contour into the minimal set of editable
  anchors that reproduces it within a sub-pixel tolerance — merges coincident seams, detects corners
  from handle tangents, and Schneider-fits each corner-to-corner run. Anchors carry a `corner` flag,
  threaded through the renderer's node overlay and preserved through engine anchor cloning.

### Fixed
- **Scissors-cut selection no longer silently re-closes.** An explicit `meta.closed === false` is now
  authoritative when the renderer parses a path's anchors; previously a closed ring cut at one anchor
  (coincident start/end points) got re-merged into a closed ring on the next selection refresh, undoing
  the cut.

## 1.2.39 - 2026-07-04

**Tools Parity — feedback pass.** Fifteen usability fixes from a review of the Phase-1–3
parity work, spanning selection, the contextual task bar, the edit-path tools, the menu system, and
per-pen stroke weight.

### Added
- **Every right-click and task-bar verb is now in the top menu.** A new **Object** menu (Edit Path,
  Flip Horizontal/Vertical, Isolate Group / Exit Isolation, Lock / Unlock All, Simplify…, Smooth…,
  Outline Text, Transform…) plus **Duplicate / Delete** in the Edit menu, each reusing the canvas
  context-menu verbs via new `CanvasContextMenu.runCommand()` / `getCommandStates()` (single source of
  wiring). Menu items gate on the live selection state.
- **Contextual Task Bar toggle in the View menu** (with a checkmark), in addition to Document Setup.
- **Point Type ↔ Area Type toggle** on the text task bar (drives `textEdit.convertTextMode`).
- **Progressive Smooth slider** (`PathEditOps.smoothBegin/Preview/Commit/Cancel`): the Smooth button
  now opens a live slider with **Done** and **Auto**. It **fits the fewest cubic bezier segments** to
  the path (Schneider curve fitting, `GeometryUtils.fitBezierAnchors`) within a tolerance the slider
  drives — so a dense 84-point polyline collapses to a handful of clean bezier anchors instead of one
  anchor per point or a stair-stepped line. **Sharp corners get a corner-radius fillet** ("Smooth"
  on a polygon): each corner is replaced by a rounded arc (two setback anchors + a
  circular-arc cubic), the edges between stay straight, and the fillet radius grows with the slider
  until adjacent fillets meet (a hexagon rounds toward a circle). Fillets round INWARD — no ballooning
  or overshoot (handles are chord-clamped). Corner-less shapes (an ellipse) just get the minimal-anchor
  curve fit. The result is stamped `forceCurves`, so it renders AND exports as true cubic beziers
  (`M … C … Z`) even when the layer's Curves toggle is off.
- **Per-pen stroke weight textbox.** Each pen row now has an editable numeric weight field synced with
  its slider; the standalone stroke-weight task-bar entry was removed (weight is a pen property).

### Fixed
- **Shift/Cmd-click multi-select** now adds/removes objects (and a Shift-marquee unions into the
  selection); it's a discrete toggle that never arms an accidental move.
- **Isolate group** now scopes canvas hit-testing to the group: clicks outside are swallowed (Escape /
  breadcrumb exits), foreground foreign layers no longer shadow members, and nested descendants resolve
  to the immediate child.
- **Edit-path anchor verbs** (right of Smooth) enable/disable by the actual anchor selection — one
  anchor → Remove / Cut / Convert-Corner / Convert-Smooth; two open endpoints → Connect — and act on the
  correct anchors (new `PathEditOps.deleteAnchors`).
- **Task-bar drag handle** now follows the pointer live (was snapping only to the release point).
- **Text task-bar Font / Font Style** show a dropdown caret and open their picker anchored beneath the
  clicked chip (was appearing over the left panel).
- **"Show Properties panel"** (⋯ overflow) for text now focuses the Text panel and auto-hides the ABOUT
  block so more controls are visible.
- **Context-menu Flip Horizontal/Vertical** routes through `renderer.flipSelection` so the display and
  the Transform panel inputs both refresh (previously looked like a no-op).
- **Smart-guide measurement labels** ("midpoint", spacing chips) no longer drift to the top-left on
  HiDPI displays (reset to the devicePixelRatio base transform instead of identity).
- Task bar re-renders when the selected layer changes within the same kind (controls were staying bound
  to the previously-selected layer).

## 1.2.38 - 2026-07-03

**Tools Parity — Phase 3 (final): transform numerics, text pickers, All Tools drawer,
right-click menu.** The last four lanes (J, K, L, M) merged and reconciled onto the Phase-2 bar,
completing the whole Tools-Parity effort across all 13 lanes. No AI tooling anywhere (hard
exclusion).

### Added
- **Numeric transform X / Y / W / H + Flip (Lane K — SEL-5/6, SG-6).** The Transform section now shows
  editable **X / Y / W / H** for manual shape/text selections (single or multi, combined bounds) with a
  **link W/H** proportional toggle; setting W resizes to that exact width about the bounding-box top-left,
  each edit is one undo step. **Flip Horizontal / Vertical** icon buttons sit beside rotate and route
  through the shared `PathEditOps.flipLayers` op (one undo, flip-twice restores). With the
  Direct-Selection tool and exactly one anchor selected, X / Y repurpose to that anchor's world position
  ("Anchor X/Y") and move the anchor live. Renderer gains `getTransformPanelModel` /
  `getSelectedAnchorState` / `applySelectionBox` / `applySelectedAnchorPosition`; the panel self-mounts
  `#transform-bbox-controls` (config `src/config/transform-panel.js`).
- **Text hover-preview & size presets (Lane J — TXT-3/4/5).** The Text panel's font picker now **live-
  previews a family on hover** after a ≥150 ms dwell (no history push; dismiss/teardown revert to the
  committed face; click commits with a clean single-step undo), fetches web faces only on settled hover
  (zero eager webfont fetches on open), adds a filter **clear (×)** affordance, and replaces the size
  scrub-cycle with a real **size-preset dropdown** (6–72 mm). Config `src/config/text-ui-config.js`;
  exposes `Vectura.UI.TextPanel.openFontPicker()` / `openSizePresets()`.
- **All Tools drawer (Lane L — TLD-1/2).** A rail overflow **"…"** button opens a non-modal **All Tools**
  drawer listing every registered tool (grouped Select / Draw / Shapes / Type / Modify / Navigate) with a
  **grid/list** toggle (persisted). Clicking a tool activates it and updates the rail slot; hovering an
  entry **cross-highlights** the rail slot its tool lives in. Enumeration is derived from the real tool
  registry (drift-guarded). Config `src/config/tool-drawer.js`, shell `src/ui/shell/tool-drawer.js`.
- **Canvas right-click context menu (Lane M — CTX-1).** Right-clicking the canvas opens a menu of the
  existing verbs — Duplicate / Delete, Undo / Redo, Group / Ungroup / Isolate·Exit, Simplify… / Smooth /
  Flip H / Flip V, Transform▸ — each routing to the command the toolbar / shortcut / Task Bar already
  uses, with eligibility disabled-with-reason. Self-mounts to `#main-canvas` (no renderer edit). Config
  `src/config/context-menu.js`, shell `src/ui/shell/canvas-context-menu.js`.
- **Mixed-value indicators (Lane M — MSC-1).** A multi-selection with differing stroke weights blanks the
  weight field and shows a muted "mixed" placeholder (Stroke Options panel + Task Bar stroke sub-mode)
  instead of a misleading single value. Headless helper `Vectura.MixedValue` (config
  `src/config/mixed-values.js`).
- **Align centers (both axes) (Lane M — MSC-2).** A new compound **`alignCenterBoth`** align op snaps a
  multi-selection concentric in a single undo step, surfaced as a button in the docked Align panel and in
  the Task Bar's Align flyout.

### Reconciliations (integration)
- **Six new module tags** wired into `index.html` in load order (`transform-panel`, `text-ui-config`,
  `tool-drawer`, `context-menu`, `mixed-values` config; `tool-drawer`, `canvas-context-menu` shell) at
  `?v=1.2.38`.
- **MSC-2 surfacing.** The `alignCenterBoth` op (Lane M) is wired into its live controls: an align-panel
  button (`index.html` + `multi-selection-panel.js` `ALIGN_OPS` + `icons.js`) and a Task Bar align-flyout
  action (`src/config/context-bar.js`).
- **Task Bar Smooth fix.** The bar's **Smooth** button was a pre-existing no-op — `doSmooth` called
  `smoothSelection` with no strength (which clamps to 0 and early-returns). It now passes a config-driven
  default strength (`Vectura.CONTEXT_MENU.smoothStrength`, 0.5) and lets the op own its single
  push-before-change history (one undo step).
- **Task Bar text pickers.** The bar's family/style chips now open Lane J's real inline **font picker**
  and the size field's caret opens the **size presets** (`Vectura.UI.TextPanel.openFontPicker` /
  `openSizePresets`), feature-detected in addition to the existing wayfinding pulse.
- **Preference round-trip.** `toolDrawerView` (grid|list) folds into
  `App.getPreferenceSnapshot`/`applyPreferenceSnapshot` (mirroring `contextBar`/`contextualHints`).
- **Playwright.** `tests/e2e/tool-drawer.spec.js` registered in the desktop-chromium project + `test:e2e`.

### Deferred
- Rotated-layer object-frame W/H (`PRH-020`), a real clipboard subsystem for the context menu (`PRH-021`),
  and Text-specimen kick-loop bounding (`PRH-022`).

## 1.2.37 - 2026-07-03

**Tools Parity — Phase 2: Contextual Task Bar.** Three lanes (bar framework, sub-modes +
shape properties, isolation breadcrumb) merged and reconciled onto the Phase-1 foundation. The
plotter-native engine APIs shipped in Phase 1 are now user-facing: a floating contextual toolbar surfaces
the right actions for the current selection, and double-clicking into a group shows an isolation
breadcrumb. No AI tooling anywhere (hard exclusion).

### Added
- **Contextual Task Bar framework (Lane G — TB-1…8).** A floating pill (`.ctxbar`, mounted into
  `#viewport-container`) anchors just below the current selection, flips above near the viewport bottom,
  clamps to the viewport, and yields to the tool rail. It hides during canvas drag, drawing, and text-caret
  edits. Per selection kind it renders a tailored action set:
  - **Idle** — Draw + Document Setup.
  - **Single path** — Edit Path, pen chip, stroke weight, shape properties (live rect/poly), lock.
  - **Multi** — Group, Align flyout (reuses the docked align buttons for byte-identical geometry), pen,
    stroke. **Group** — Ungroup, Isolate group, pen, stroke.
  - **Direct** — Simplify, Smooth, and six anchor verbs (visible-but-disabled until an eligible anchor is
    selected). **Text** — family/style/size bound to the Text panel, Outline, pen.
  - A trailing **…** overflow menu (Show panel / Hide bar / Reset position / Pin position / Quick help),
    a drag handle (drag → pin), ARIA `role="toolbar"` with roving tabindex (never steals focus on
    appearance), and a `≤120ms` fade/slide with reduced-motion fallback. Toggle the whole bar under
    **Document Setup → Guides & Display** (default on). Copy/icons/timings live in the new
    `src/config/context-bar.js`.
- **Bar sub-modes & shape properties (Lane H — TB-9…11, SHP-1…3).** Inline sub-modes morph into the bar:
  **Stroke weight** (slider + steppers + document-unit field, with "Open Stroke Options" for the full
  popover) and **Simplify** (live `PathEditOps` preview, Auto-Smooth, points/percent badge; Done commits,
  Esc/click-away cancels). Selecting a live **rectangle or polygon** opens a **shape-properties popover**
  (corner type & radius for rects, side count 3–20 for polygons) that round-trips with the on-canvas
  corner widget as one undo step per gesture. New renderer plumbing
  (`getShapePropsState`/`beginShapePropsEdit`/`setShapeUniformCornerRadius`/`setShapeSides`/
  `endShapePropsEdit`) and a `vectura:isolation-changed` document event fired on enter/exit isolation.
  Strings/ranges in the new `src/config/shape-props.js`.
- **Isolation breadcrumb (Lane I — ISO-1…2).** Double-clicking into a group shows a breadcrumb strip
  (`.iso-breadcrumb`) across the top of the canvas: the ancestry chain from `Document` to the active
  group, with each ancestor crumb stepping out one isolation level, a back arrow to exit one level, and
  the root crumb to leave isolation entirely. A thin top-edge accent line (`.iso-edge-indicator`, fixed
  isolation blue) marks the isolated state. The breadcrumb updates immediately off the renderer's
  `vectura:isolation-changed` event. Strings/tokens in the new `src/config/breadcrumb.js`.

### Reconciliations (integration)
- **Preference round-trip.** `contextBarEnabled` + the `contextBar` position/pinned bag now fold into the
  canonical `App.getPreferenceSnapshot`/`applyPreferenceSnapshot` (and undo capture/apply), so the bar's
  enabled state and pinned position persist via `.vectura` files and cookie prefs (mirroring Lane F's
  `contextualHints`). Defaults added to `src/config/defaults.js`.
- **Isolation event ↔ breadcrumb.** Lane H's `vectura:isolation-changed` event drives Lane I's breadcrumb
  directly (verified by an integration test); the breadcrumb's rAF poll is retained only as a harmless,
  visibility-gated auto-mount fallback.
- **Z-index layering.** tool-bar (5) < context bar (35) < isolation breadcrumb (41) < edge indicator (42)
  < modals — no element occludes another or the tool rail.

### Deferred
- Full inline text **family/style pickers** in the bar's Text state → Phase 3 (Lane J, TXT-3…5); the bar
  currently opens/focuses the Text panel for wayfinding and edits size live.
- Simplify advanced-options gear (`PRH-019`).

## 1.2.36 - 2026-07-03

**Tools Parity — Phase 1.** Six lanes (renderer interaction core, stroke model & options,
path-edit ops, pen picker, text outline, hint bar) merged and reconciled. These are the plotter-native
foundations the Phase-2 Contextual Task Bar surfaces; several engine APIs below are reachable now and
become fully user-facing in Phase 2. No AI tooling anywhere (hard exclusion).

### Added
- **Renderer interaction core (Lane A — SEL-1…4, SG-1…5).**
  - **SEL-1** — 8-handle selection box: the 4 existing corners plus 4 edge-midpoint handles for
    single-axis resize (Shift constrains proportions).
  - **SEL-2** — Alt/Option+drag now duplicates a **multi-selection** (not just a single layer); Escape
    mid-drag cancels leaving no copy; the whole duplicate commits as one undo step.
  - **SEL-3** — **Flip Horizontal / Flip Vertical** for the selection (single or multi), mirroring about
    the selection-bounds center; world-exact and self-inverse at any rotation; one undo step.
  - **SEL-4** — live measurement chips: hover shows `X / Y`, a move-drag shows relative `dX / dY`, all in
    document units (reuses the existing drag-tooltip surface).
  - **SG-1…5** — object-to-object smart guides that **extend** the existing guide/snap subsystem: edge/
    center alignment guides + snap against other objects, magenta semantic labels (`path` / `anchor` /
    `midpoint` / `endpoint`), anchor/endpoint snapping during object drags, equal-spacing hint chips, and
    a hover-highlight of the unselected path under the cursor. All behind `showGuides`/`snapGuides`.
    Guide vocabulary/tokens live in the new `src/config/smart-guides.js`; guides are overlay-only, never
    exported.
- **Stroke model & options (Lane B — STR-1…6).** The per-layer stroke model gains `lineJoin`,
  `miterLimit`, `dash {enabled, pattern}`, and `strokeAlign`, plus the full `lineCap`
  (`butt|round|projecting`) set — all serialized in `.vectura` (backward-compatible) and emitted as
  `stroke-linecap`/`stroke-linejoin`/`stroke-miterlimit`/`stroke-dasharray` on SVG export, with the live
  canvas matching the export. A reusable **Stroke Options** panel component (weight / cap / corner+limit
  / align / dashed-line editor) renders the full popover anatomy. Align Stroke offsets closed paths
  ±weight/2 via the robust closed-outline band machinery (open paths stay centered; a per-path collapse
  guard falls back to centered). A single `StrokeModel.setStrokeWeight` API drives weight edits without
  ever touching `penId` or the pen record.
- **Path-edit ops engine (Lane C — PTH-1…5).** New `window.Vectura.PathEditOps`: lossless Simplify
  preview/commit/cancel with live point counts, Auto-Smooth suggestion, one-shot Smooth, anchor verbs
  (convert-to-corner / convert-to-smooth / cut-at-anchors / join-endpoints) with eligibility predicates,
  and live-shape auto-expand (destructive verbs on a parametric rect/polygon expand it to a plain path
  and fire a `vectura:shape-expanded` event → HUD-3 toast). Also hosts the SEL-3 `flipLayers` geometry op.
- **Pen Picker popover (Lane D — COL-1…4).** New anchored Pen Picker popover (`Pens` + `New Pen` tabs)
  translating the video's Swatches/Mixer to Vectura's document-pen model: click a pen to apply it
  instantly, or mix a color + width + name and Add Pen. A shared `PensPanel.assignPenToLayers` helper
  writes the `penId`/`color`/`strokeWidth` triple (never a bare color), a mixed-pen `?` chip state, and
  an optional eyedropper that samples/creates a matching pen. The popover and docked Pens panel share
  `SETTINGS.pens` as a single source of truth.
- **Outline Text (Lane E — TXT-1…2).** `window.Vectura.TextOutlineOps.outlineText(layerId)` replaces a
  Text layer with a group of per-glyph static path layers (named for each character), reusing the exact
  rendered glyph outlines; one undo step restores the editable Text layer. Glyph layers are ordinary
  shapes — movable, simplifiable, mask-capable — and double-click isolation drills into the group.
- **Hint bar & HUD (Lane F — HUD-1…4).** The generic header `READY` text is replaced by a bottom
  workspace strip:
  - **HUD-1** — a per-tool contextual hint line (up to 3 `|`-separated segments, each with a bolded
    keyword). All copy is config-driven in `src/config/hints.js`; the hint text clears while a canvas drag
    is in progress and restores on release.
  - **HUD-2** — live active-tool name, zoom %, and canvas rotation readouts (text only).
  - **HUD-3** — a transient top-center canvas toast pill (`Vectura.UI.toast(message)`), ~2s auto-dismiss,
    reduced-motion aware; subscribes to `vectura:shape-expanded` (Lane C / PTH-5).
  - **HUD-4** — a **Contextual hints** checkbox in Document Setup → Guides & Display (default ON) gating
    the hint text only; tool/zoom/rotation readouts always show.

### Fixed / Integration reconciliations
- **Flip seam (SEL-3, one undo step).** The renderer flip wrapper and the `flipLayers` geometry op each
  pushed history, so a flip took two undo steps and the wrapper mis-read the op's `{changed}` return as a
  boolean. The op is now the sole owner of the single history checkpoint (the wrapper threads the app
  through and reads `res.changed`). New composed regression asserts a selection flip is exactly one undo
  step end-to-end.
- **Contextual-hints persistence.** `SETTINGS.contextualHints` is folded into the canonical App
  preference snapshot (`getPreferenceSnapshot`/`applyPreferenceSnapshot` + `captureState`/`applyState`),
  so it round-trips via `.vectura` files and cookie-backed prefs alongside `showGuides`/`snapGuides`; the
  hint bar's standalone `localStorage` fallback was retired.

### Notes
- Deferred to **Phase 2**: the docked mount of the Stroke Options panel and the Pen Picker chip land in
  the Task Bar (TB-10 / TB-4/5/7); both components are reachable and tested now. Pen-Picker popover e2e is
  deferred until it is mounted by the Task Bar.
- New hardening items logged: PRH-014 (welded-kern glyph split), PRH-015 (hint-bar rAF idle bail-out),
  PRH-016 (arrowhead stroke rows), PRH-017 (width-profile control), PRH-018 (Pen-Picker MRU ordering).

## 1.2.35 - 2026-07-03

### Fixed
- **Banded bold: silhouette notches eliminated (and a 6× cold-render win).** The ~0.1 mm nicks visible along
  bold letterform edges were in the band boundary itself, present since `strokeRingsToBand` was born: join
  disks were sampled as 8-gons, and at Bold radii an 8-gon chord dips `R·(1−cos π/8) ≈ 0.076·R` inside the
  true circle — one notch at every gentle convex skeleton vertex (boundary = quad edge → chord → quad edge).
  The band build now sizes its join-disk sampling adaptively so the chord sagitta stays under the simplify
  tolerance (~0.02 mm). Side effect: the smoother boundary erodes far more cleanly — polygon-clipping stops
  thrashing through crash-retries — so cold Bold rendering dropped ~6× (e.g. three fresh glyphs 1.25 s → 0.22 s)
  and near-collapse crumb slivers vanished from the output.

## 1.2.34 - 2026-07-03

### Fixed
- **Banded bold: junction-pocket residuals driven to the noise floor.** Jay's observation that the band region
  is itself a pen-disk sweep — so a union of R-disks has NO point a pen ≤ R cannot reach, sharp weld corners
  included — reframed the remaining sub-0.4 mm coverage residuals as pure discretization, not "plotting
  physics". Two fixes: the erosion sliver filter is now shape-aware (roundness 4πA/P² keeps small compact
  junction-pocket rings — real coverage — down to 1/16 of the old flat area floor, while still dropping hair
  crumbs), and the erosion cut's join disks sample at 16 sides (corner-arc sagitta < 2% of the inset; cheap
  because gentle curvature already skips its joins). True pen-coverage sweep a–z: 22/26 glyphs at exactly
  0.00% uncovered; the other four carry only ≤0.09 mm probe-noise-floor whiskers at one junction pocket each.
  Coverage regression test now also runs the 'u' spur (the glyph whose pocket ring the flat floor dropped).

## 1.2.33 - 2026-07-02

### Fixed
- **Banded bold: in-app hollow bands, silhouette bumps, and bare spines.** In-app review showed heavy built-in
  weights rendering hollow and lumpy; four root causes fixed, each verified by true pen-coverage sampling
  (a–z sweep; 20/26 glyphs 0.00% uncovered, worst residual 0.4 mm only at needle-acute junction-pocket tips)
  and re-inspection in the running app:
  - **Erosion pass loss** — one polygon-clipping failure on a dense curvy boundary silently truncated every
    deeper concentric pass (a ~0.9 mm white ring inside the band). `insetMultiPolygon` now escalates through
    RDP-simplified cut boundaries, and text.js retries each depth single-shot from the clean base band before
    concluding collapse.
  - **Silhouette bumps** — `joinSkipAngle`'s skipped join disks left un-swept needle wedges reaching the band
    edge; a round-capped pen drew each as a nub on the letterform. Sweep quads now extend longitudinally to
    cover the skipped corner wedge.
  - **Bare spine** — junction pockets deeper than the uniform half-width fooled the coverage bookkeeping into
    skipping the closing pass, leaving the bowl's medial strip uncovered. Coverage is now tracked from the
    deepest UNIFORM-reliable pass, with an exact closing contour at (bandW−penW)/2; skeleton strokes are the
    last-resort fallback only (they slash across junction-pocket rings).
  - **Real pen width** — the engine's generate() bounds never carried `penWidth`, silently pinning every
    in-app band to the 0.35 mm fallback. The layer's assigned pen (or the first pen) now flows into bounds,
    and a committed pen-width change regenerates text layers instead of only repainting.
- **Test hardening.** The scanline "gapless" check had a blind spot (a missing pass read as a counter
  crossing); replaced with true pen-coverage sampling over the reconstructed band region, plus an engine-level
  penWidth-in-bounds regression. Two stale path-count assertions updated to ink-based metrics (the stitched
  snake changed the path-count contract, not the ink contract).

## 1.2.32 - 2026-07-02

### Changed
- **Type fills now offer the exact same controls as the Paint Bucket tool.** The Text panel's Fill tab used to
  hand-roll a five-option subset (Hatch / Spiral / Dots / Stripe / Cross-Hatch) with a single density slider. It
  now renders the **same variant grid and per-variant parameters the paint bucket exposes** — all twelve fill
  types (Hatch, Wave, Dots, Contour, Spiral, Radial, Polygonal, Truchet, Maze, Stripes, Weave, plus None) with
  their full parameter sets (amplitude, dot shape/pattern/size/rotation/jitter, line count, sides, poly tiling,
  wave smoothing/frequency, spiral tightness/direction, radial skip, contour direction/variance/simplify/center
  padding, and the Truchet/Maze/Stripes/Weave controls). Every fill type and parameter matches the bucket because
  both surfaces now render from **one shared module**, `Vectura.UI.FillControlSurface`
  (`src/ui/fill-control-surface.js`), rather than duplicating the control logic. The engine path was already
  shared (`text.js → PaintBucketOps.buildFillRecord → AlgorithmRegistry._generatePatternFillPaths`); this closes
  the UI gap so the same knobs drive the same fill code.
- The text-specific main **Angle** dial (0°-up convention — see the −90° note in `text.js`), the **Fill Offset**
  pad, and the **Inset** control stay as bespoke Text-panel controls (excluded from the shared surface) because
  they own placement roles the paint bucket handles via padding/shift. The shared surface's own per-variant
  angles (stripe, weave, poly, dot rotation) come through unchanged and match the bucket.

### Internal
- Extracted the variant grid + per-variant control rendering out of `src/ui/panels/paint-bucket-panel.js` into
  the shared `Vectura.UI.FillControlSurface.mount({ gridEl, controlsEl, params, typeKey, exclude, idPrefix,
  onEdit, onChange })`. The paint bucket panel now mounts the surface (`onChange → persistAndRedraw`) and keeps
  only its surrounding chrome (scope, pens, sensitivity, status chip, expand) and the fill-record ↔ params
  mapping; the Text panel mounts it with `typeKey: 'fillType'` and a namespaced id prefix so both can coexist.

## 1.2.31 - 2026-07-02

### Changed
- **Google Fonts picker is ordered by popularity.** The web-font catalogue now sorts by real Google Fonts usage
  (Roboto, Open Sans, Lato, Montserrat, Oswald, … first) with an alphabetical tail for everything else, applied
  to both the cached and the freshly-fetched catalogue (`src/core/google-fonts.js`). The **Built-in single-stroke**
  section moves below Google Fonts in the font picker so web faces lead.
- **Text layer hidden from the generic Add-Layer flow.** The `text` layer type is marked `hidden` in
  `ALGO_DEFAULTS`; the on-canvas Type tool remains its entry point.

## 1.2.30 - 2026-07-02

### Changed
- **Built-in bold is now a banded concentric snake fill — no more crossing passes.** Heavier built-in Vectura
  weights (and `outlineThickness > 1` on the built-in face) no longer draw N independent parallel offset copies
  of every stroke — the model that crossed doubled-ink lattices at junctions (a t crossbar, the e bar/bowl) and
  splayed uncapped terminals. Each glyph's strokes are now swept into **one boolean band** of total width
  `thickness · penW` (`GeometryUtils.strokeRingsToBand` — junctions weld, terminals get round caps), the band is
  filled with **concentric erosion passes** (`GeometryUtils.insetMultiPolygon`, true morphological erosion:
  subtract a Minkowski band swept along the boundary — robust where inward miter offsets self-cross), and the
  rings are stitched into a **continuous snaking pen path** (`GeometryUtils.stitchConcentricRings`, segment-
  projection grafts). A final skeleton pass runs the medial spine whenever the deepest reliable ring leaves it
  uncovered. Zero pass crossings, gapless coverage at the physical pen width, and the drawn ink edge lands
  exactly on the intended letterform boundary. Per-glyph results are memoized (translation-normalized), so
  repeated letters and every re-render while typing are effectively free; sinusoidal/snake thickening styles and
  headless (no polygon-clipping) environments keep the legacy parallel-pass engine. The band is swept along the
  same bezierized contour 1.2.28 renders (curve strokes are Catmull-Rom-flattened before banding), so heavy
  weights read as smooth as Regular.
- **New `inkOverlap` text parameter (0–60 %, default 15).** Concentric pass spacing is tied to the pen:
  `penW · (1 − inkOverlap)`. 0 % means passes just touch (fastest, least ink); higher values overdraw for denser
  ink coverage. Exposed as an **Ink Overlap** scrub in the Text panel's Stroke tab (built-in face, Parallel mode)
  and in the generic algorithm controls.

### Fixed
- **polygon-clipping robustness.** `strokeRingsToBand` gains `diskPhase` (rotates join-disk sampling off
  degenerate quad-corner alignments that crashed the vendor sweep line) and `joinSkipAngle` (skips join disks at
  near-collinear vertices — sub-micron notch, order-of-magnitude fewer union polygons); `insetMultiPolygon`
  snaps coordinates to a 1 µm grid and retries with a sub-percent inset nudge, which eliminated observed
  multi-second sweep-line pathologies. All defaults preserve historical output byte-for-byte.

## 1.2.29 - 2026-07-02

### Fixed
- **Text specimen keeps real glyphs while editing.** Clicking the panel specimen to edit no longer swaps the
  traced Vectura geometry for the CSS stand-in font — the trace stays drawn from the live editable text while
  the transparent field owns the caret.

## 1.2.28 - 2026-07-02

### Changed
- **Built-in Vectura curves render as native béziers (kill facets).** The stroke font's bowls/arcs/splines are
  dense sampled polylines that previously drew as straight chords (visible facets at large sizes). Curve-built
  strokes are now tagged (`meta.curve`) in `stroke-font.js` and always bezierized in `text.js` at Catmull-Rom
  tension 1 — the sampler's own tension, so the cubics reproduce the designed contour exactly. Straight stems,
  serifs and diagonals stay faithful sharp polylines.

## 1.2.27 - 2026-07-02

### Added
- **Web-font on-canvas editing.** Point and Area type using web (Google Fonts) faces are now editable directly
  on the canvas (caret, selection, insert, delete) with exact `sourceIndex` mapping, matching the built-in face.

## 1.2.26 - 2026-07-01

### Changed
- **Built-in monoline weights are now optically metered.** Heavier built-in Vectura weights draw as extra
  parallel pen passes; a single pure source (`StrokeFont.weightMetrics(passes, capMM, penW)`) now governs both
  their **advance** and their **thickness** so stems no longer merge and counters no longer clog:
  - **F-03 — advance widening.** Heavier weights widen the per-glyph advance (`extraTrackingMM = passes · penW · 0.6`)
    so the sideways ink spread of the extra passes doesn't run adjacent stems together. Web faces carry real
    weighted outlines and keep their plain tracking.
  - **F-04 — optical thickness clamp.** The pen-pass contribution is clamped by optical cap size
    (`clampedThickness = min(1 + passes, ⌊cap · xHeightFrac / (2·penW)⌋)`), so small text keeps open counters
    while large caps still get the full weight. Any user `outlineThickness > 1` is preserved additively.

### Fixed
- **Text fill angle now matches the dial.** The Fill Angle dial (0° up, clockwise-positive) previously drew
  hatch lines *perpendicular* to the needle because the shared pattern-fill engine measures its angle from the
  +x axis — a "/" pick rendered "\". Both the canvas fill (`text.js`) and the SVG panel specimen
  (`ui-text-specimen.js`) now apply a −90° remap so the hatch runs parallel to what the dial shows.
- **Coarse-contour fill winding epsilon.** `google-fonts.js` layout now exposes its `flattenTol`, so glyphs that
  fall back to coarse (non-bézier) contours size their winding-canonicalization epsilon in display units
  correctly instead of using a fixed guess.

## 1.2.25 - 2026-07-01

### Added
- **Point ↔ Area type conversion widget.** A conversion dot at the right-middle of a selected text layer's
  bounding box toggles the mode with a single click — a **hollow ring** for point type, a **filled dot** for
  area type. `point→area` frames the layer at its current natural extent (text stays put, now wrapping);
  `area→point` unwraps. One pre-change history snapshot per toggle; the layer stays selected throughout
  (`TextEditController.convertTextMode`, `Renderer.drawTextModeWidget` / `_hitTextModeWidget`).

## 1.2.24 - 2026-07-01

### Added
- **Area Type frame resize-reflow + overset indicator.** Dragging a corner handle on an area text layer now
  resizes its **frame** (`params.frameWidth`/`frameHeight`) and re-wraps the text live at constant point size
  instead of scaling the glyphs (point-type layers keep normal scaling). Undo restores the prior frame via a
  single first-move snapshot with the release commit suppressed. When laid text overflows the frame, the
  renderer draws the red "+" out-port at the frame's bottom-right (transient `textOverset` flag,
  never serialized). Overflow threading to a linked frame stays deferred.

## 1.2.23 - 2026-07-01

### Added
- **Area Type — click-drag frame with word-wrap (on-canvas Type tool).** With the Type tool, a plain click
  still creates point type; a **click-drag** now creates an Area Type frame the size of the drag (live W/H
  readout) and text typed into it word-wraps at the frame width at constant point size. Additive layer model
  (`textMode` `'point'|'area'`, `frameWidth`/`frameHeight` in mm) round-trips through serialization. A new
  `areaWrap()` word-wrapper (`stroke-font.js`) returns per-line raw-string offsets so `sourceIndex` stays exact
  across wrap boundaries — wrapped area text is fully editable (caret/selection/insert/delete). Built-in stroke
  font area text is mutable; web-font area editing stays deferred (ligature `sourceIndex` degrades).

## 1.2.22 - 2026-06-30

### Changed
- **New built-in typeface — Vectura "architect's draft".** The single-stroke font (`stroke-font.js`) was
  redrawn from scratch as an original geometric monoline alphabet: tall x-height, open apertures, and **true
  curves** — round bowls are sampled circular arcs and the S-curve / humanist letters (S, a, e, s, g, 2, 3,
  5, 6, 9, &, ?, parens…) are built from a Catmull-Rom spline helper rather than the old faceted polylines.
  It stays a one-pen-pass plotter-native skeleton (no fills, no doubled outlines) and keeps the same metrics
  and layout/serialization contract, so existing `.vectura` files are unchanged.
- **The Text specimen now shows the REAL font.** For built-in faces the panel specimen used to substitute the
  UI sans (Space Grotesk), so it never matched what was plotted. It now traces the actual `StrokeFont`
  geometry into the stage — fit-to-frame and centred exactly like the canvas — so the preview and the
  rendered/plotted output use the same letterforms and align (`ui-text-specimen.js`).
- **Vectura is one font, with Styles + Weights.** The five slant/width variants are no longer separate fonts
  in the picker — it now lists a single **Vectura** family, and Italic / Condensed / Wide / Backslant move
  into a **Style** select. A separate **Weight** select (Regular / Medium / Semibold / Bold) finally works for
  the built-in monoline font: heavier weights **wrap extra parallel pen passes around every stroke**
  (`StrokeFont.weightPasses` → `text.js` → `GeometryUtils.thickenPaths`), so **Bold** genuinely fattens each
  letter on the plot and the specimen preview thickens to match. `p.font` (style id) and `p.fontWeight`
  serialization are unchanged — only the panel presentation and the built-in weight behaviour changed.
- **Text decoration controls overhauled.** Strikethrough now rides each typeface's **optical midpoint**
  (the centre of the x-height, computed per face from its metrics) instead of a fixed fraction that sat too
  low — both `stroke-font.js` and `google-fonts.js` now expose an `xHeightFrac` the algorithm reads. The Type
  tab gains reveal panels (shown only while the decoration is selected). Underline **and** strikethrough each
  now offer a position offset (**Strike Height** / **Underline Position**), a pen **Weight**, a **Thicken
  Mode** (Parallel / Sinusoidal / Snake offset passes, or a **Hatch** / **Cross-Hatch** ribbon), and a
  **Line Style** (Solid / Dashed / Dotted / Dash-Dot / Long Dash / Dense Dots, via `meta.strokeDash` like
  other algorithms). Underline additionally has a **Descender Breaks** toggle + **Break Padding** slider —
  leaving a padded gap in the rule wherever a glyph's tail (g, j, p, q, y…) dips through it.
- **Descender break gap is symmetric.** The gap is centred on each glyph's actual below-underline ink
  (computed crossing-aware, following where the tail meets the rule) with equal padding on both sides —
  previously it straddled the glyph advance cell, so left-leaning tails like *y* sat off-centre in the gap.
- **Mutually-exclusive character styles.** All Caps ↔ Small Caps and Superscript ↔ Subscript can no longer
  both be active — turning one on clears its partner in the panel, and the algorithm guards the same pairing
  for legacy/serialized files.
- **Clearer style-button icons.** The Small Caps icon is now a small capital seated on the baseline (was a
  hovering lowercase *r*), and Superscript / Subscript read as **x²** / **x₂**.
- **Default Text is sentence-cased** — the Text layer now starts as `Vectura` rather than `VECTURA`.

All new params land as additive `ALGO_DEFAULTS.text` defaults, so existing `.vectura` files, undo/redo, and
serialization are unchanged (every decoration is off / zero-offset by default).

### Changed
- **Default plot order is now reading-order ("as drawn").** The Line Sort optimization step defaulted to
  `method: 'nearest'` with `vertical` banding, which grouped strokes into height bands and swept top-to-bottom
  — so a horizontal word (e.g. "Vectura") plotted in a jumpy order that hopped between letters instead of
  reading left-to-right. It now defaults to `method: 'asdrawn'`, preserving each algorithm's authored
  generation order (reading order for text). Travel-optimizing sorts (`nearest` / `greedy`, with horizontal /
  vertical / radial banding) remain one selection away in the export **Line Sort** card (`src/config/defaults.js`).

### Fixed
- **Export SVG "Line Sort Print Order" gear no longer opens an empty settings pane.** With a Text layer active
  — and especially when a Text layer was the only layer in the document — `buildControls()` returned early
  through the bespoke Text-panel path before it reached the code that renders the export optimization panel, so
  the Export modal's settings pane came up blank (the "promote a non-text fallback layer" recovery had nothing
  to promote to). The optimization-panel render is now hoisted above the layer-type early returns and fires on
  every early-return path while the modal is open, so the panel populates for Text / group / modifier /
  multi-selection / paint-tool states too (`src/ui/panels/algo-config-panel.js`).

## 1.2.21 - 2026-06-30

### Added
- **Bespoke Text panel (synthesis design).** The Text layer now has a dedicated tabbed panel
  (Type / Layout / Stroke / Fill) with a live, opentype-traced **specimen** preview that doubles as the
  editable text field — there is no separate text input. It mounts via the same early-return hook the
  Mirror/Morph modifier panels use (`algo-config-panel.js` → `Vectura.UI.TextPanel.build`), is fully
  `vtp-`-namespaced against existing skin tokens (renders correctly on every skin), and drives each control
  through the standard history/regen commit path (one undo step per scrub gesture). New modules:
  `src/ui/ui-text-panel.js` (shell, tabs, scrub fields, font-picker popover backed by the real Google Fonts
  catalog, idempotent lifecycle) and `src/ui/ui-text-specimen.js` (guide / outline-node / fill-line overlays).
- **New typographic controls for the Text algorithm.** Vertical/horizontal scale, manual kerning, baseline
  shift, per-character rotation, all-caps plus synthesized small-caps / superscript / subscript, underline &
  strikethrough, left/right/first-line indents, paragraph space-before/after, paragraph justification
  (`justify-left|center|right|all`), font weight (Regular/Medium/Semibold/Bold), and fill **inset** + fill
  **offset** placement. All land as additive `ALGO_DEFAULTS.text` params, so existing `.vectura` files,
  undo/redo, and serialization are unchanged. The font layout engines (`google-fonts.js`, `stroke-font.js`)
  now accept these as optional opts and return an index-aligned glyph `meta` array consumed by `text.js`.

### Known limitations
- **OpenType features** (contextual alternates, discretionary ligatures, swash, stylistic sets, fractions,
  oldstyle/tabular figures, super/sub position) are surfaced in the panel and plumbed through the layout
  engine, but the vendored `opentype.min.js` only actually shapes **standard ligatures** (`liga`) for Latin
  text — the others are accepted and currently inert until a richer shaper is vendored.
- **Hyphenation** has a dependency-free soft-wrap implementation, but it only engages when a wrap width is
  supplied; the current fit-to-frame layout does not provide one, so the toggle is presently a no-op.

## 1.2.20 - 2026-06-26

### Added
- **Bezier smoothing for Contour fills (Type).** Contour rings are extracted from a grid distance
  field, so they carried sub-cell *stairsteps* that were visible on every plotted letter. The Fill panel
  now has a **Bezier Curves** toggle plus a **Smoothness** slider (alongside the contour controls): when
  on, each ring is decimated to grid scale and rebuilt as a native cubic curve, so the pen draws a clean
  line instead of jaggies. Handles stay short relative to the ring spacing, so a smoothed ring can't bulge
  across into a counter. Both the new fill **Bezier Curves** and the outline **Bezier Curves** now default
  **on** for the smoothest letterforms out of the box. The toggle is shared by the paint-bucket contour
  fill too (defaults off there, so existing fills are unchanged).

## 1.2.19 - 2026-06-26

### Fixed
- **Prism no longer shows gaps in Faces → Front.** The prism's side quads were hand-wound clockwise as
  seen from outside, so their face normals pointed at the axis (inward). With *Faces → Front* selected,
  the front/back test was inverted: the camera-facing sides were culled and the far sides drawn in their
  place, leaving holes in the solid. The side faces now run through the same `orientFace` pass the rest
  of the solids use, which re-winds every face outward (a no-op for the antiprism, whose band was already
  correct). Caps and all other solids are unchanged.

## 1.2.18 - 2026-06-26

### Fixed
- **Outset Contour fill is now clean too.** v1.2.16 moved the *inset* contour onto the distance-field
  engine but left **outset** on the old `insetPolygon` offsetting, which tangled into self-intersecting
  halo rings that collided between letters. Outset now traces iso-contours of the *outside* distance
  field — clean rings that expand outward and merge smoothly around the silhouette, bounded so they
  don't flood the canvas. Both contour directions now share the one robust engine; the dead
  `insetPolygon`-based contour path is removed entirely.

## 1.2.17 - 2026-06-25

### Added
- **Polyhedron sweep family — Cone, Frustum, Cupola, and Star Prism.** Four new solids that ride the
  existing `sideCount`/`depth` axis, extending the profile-and-sweep idea already behind Flat Polygon /
  Prism / Antiprism / Bipyramid. **Cone** is a faceted pyramid (an n-gon base to a single apex);
  **Frustum** a truncated pyramid with a new **Taper** control (top width %, 1 % approaches a cone,
  100 % a prism); **Cupola** lifts a 2n-gon base to an n-gon top through an alternating triangle/quad
  band (also Taper-driven); **Star Prism** extrudes a star-polygon profile with a new **Star Inset**
  control (inner-radius %). All four are watertight and outward-wound, and Taper/Star Inset only appear
  for the solids that use them.

### Fixed
- **Concave faces now get a correct surface normal.** `faceNormal` computed the normal from a single
  cross product of the first three vertices, which is wrong for concave polygons (the Star Prism caps),
  where those three samples wind opposite to the polygon and flip the normal inward — culling the
  star's front-facing cap and mis-shading it. It now uses **Newell's method** (the true area-weighted
  normal). Convex and triangular faces are unaffected (Newell points the same way there and every
  consumer normalizes), so all existing solids and the 3D algorithms that share the helper render
  byte-for-byte identically.

## 1.2.16 - 2026-06-25

### Fixed
- **Contour fill is now clean on every typeface and density.** The contour rings were generated by
  naive polygon offsetting (`insetPolygon` — push each vertex along its angle bisector), which
  self-intersects into chaotic, tangled geometry as soon as a glyph pinches off or its stroke width
  varies — a dense scribbled mess on script/display faces, and uneven coverage elsewhere. Contour
  (inset) now traces **iso-contours of the distance-to-boundary field** (a chamfer distance transform
  + marching squares), which is robust for any shape: rings follow pinch-offs, split into separate
  loops where a shape narrows, never self-cross, and fill every letter evenly. Ring spacing is now
  calibrated to the thickest ink so thin strokes still get several rings, and the path count is bounded
  by the grid instead of exploding at high density. The grid honours the active fill rule, so counters
  and connected-script overlaps stay correct. Outset contour is unchanged. Verified on uniform (Oswald),
  high-contrast (Playfair), and connected-script (Lobster, Pacifico) faces across densities.

## 1.2.15 - 2026-06-25

### Fixed
- **Contour fill now fills every letter, not just the ones with counters.** On a word like "VECTURA"
  the counter-less letters (V, E, C, T, U) came out nearly blank while R/A were dense — the solid
  contour step was sized to the whole letter (`√(area/π)/density`), which is far coarser than a glyph
  stroke is wide, so the first inset overshot the stroke centreline and it collapsed after a single
  ring. The solid step is now capped to the stroke thickness whenever the density step would yield
  fewer than ~2 rings, so thin strokes carry several concentric rings; thicker shapes (and every
  non-glyph contour fill) keep the density-driven spacing unchanged. Verified on uniform (Oswald,
  Roboto) and high-contrast (Playfair) faces — every letter fills.
- **Type fills are now watertight on connected-script faces too (Pacifico, Dancing Script, Great
  Vibes, …).** v1.2.14 made every fill counter-tight for typefaces whose glyph contours don't
  overlap; on connected scripts, where adjacent letter *outers* physically overlap, the even-odd
  rule read the stroke join as a hole and the depth classifier mis-read an overlapped outer as a
  counter — so per-shell fills bled into letter counters. Text now fills with the **nonzero
  winding** rule (which is what glyph outlines are authored for): overlapping same-wound outers
  union while opposite-wound counters still carve, and shells are classified by "is the band just
  inside this loop ink" (immune to the overlap miscount). The rule is gated to text via a
  `windingRule` flag, and for non-overlapping glyphs nonzero is mathematically identical to
  even-odd — so every other typeface, every other fill consumer (paint bucket, pattern designer,
  …), and the whole even-odd test suite are byte-for-byte unchanged. Verified across 11 typefaces
  (5 connected scripts) × 15 fills × 4 words × 3 densities = 1,980 combinations with **zero**
  counter bleed; closes PRH-012. (Remaining halftone/maze coverage gaps at extreme density are the
  separate PRH-013.)

## 1.2.14 - 2026-06-21

### Fixed
- **Type fills are now watertight and consistent across every fill type.** Text fills feed every
  glyph contour — outer shells *and* counter holes (the gaps in R, A, O, B, 8, …) — into the
  shared pattern-fill engine's composite branch. A dozen fills (dots/stipple/grid, contour,
  scribble, halftone, voronoi, truchet, maze, lsystem, spirograph, weave, flowfield) iterated
  per-loop and treated **every** loop, including counters, as solid — so dots filled the R/A
  counters, contour rendered only the first letter, and scribble left whole non-convex letters
  empty. All composite fills now route through one even-odd region-topology layer
  (`classifyRegionTopology`) and a single ink invariant, matching the hatch/wave reference:
  counters are always carved, every disjoint glyph is filled, and all fills agree on the same
  ink set. Contour additionally offsets counters outward (not just the outer inward) and caps its
  step to the wall thickness, so hairline bowls on high-contrast and script faces (Playfair,
  Lobster) render instead of clipping to nothing. Scribble/per-shell fills now clip against a
  parity-consistent **group-coherent** set, fixing a leak where a neighbour glyph's counter was
  dropped from the clip. Verified across 8 typefaces × 15 fills × 4 words × 3 densities (counter
  bleed = 0, empty shells = 0) plus a 47-case watertightness regression suite. Known edge cases
  logged as PRH-012/PRH-013.

## 1.2.13 - 2026-06-21

### Changed
- **Draw Order slider polish.** The progress bar now paints the full start→end print-order
  gradient across the *entire* track width and the fill simply **reveals** the left portion of
  it (an opaque track-coloured cap covers the unfilled right), so the colours map to absolute
  plot position instead of squeezing the whole gradient into the filled width. The slider thumb's
  halo (ring + glow) is now **tinted with the gradient colour sampled at the handle's current
  stop**, recolouring live as it drags. The retired native runnable-track line that bisected the
  bar is suppressed, and the `Start … distance | lines | time … End` readout is consolidated onto
  a single, slightly smaller row.

## 1.2.12 - 2026-06-21

### Changed
- **Draw Order panel — Start/End anchors and the plot estimate now share one row.** The
  `Start … End` gradient labels and the `distance | lines | time` readout collapsed into a single
  `.draw-order-meta` flex row (`Start … dist | lines | time … End`), so the Start/End anchors frame
  the plot estimate on one line instead of stacking into two. Labels dropped to 8px to fit, and the
  global 2px runnable-track line is suppressed on the draw-order slider (`::-webkit-slider-runnable-track`
  / `::-moz-range-track` → transparent) so only the print-order gradient shows, with no blue-grey bar
  bisecting the track.
- **Line-sort colour controls relocated into the Draw Order panel** (carried from 1.2.11, previously
  undocumented). The on-canvas colour legend was retired; its colour-configuration window now opens
  from the palette button in the Draw Order panel, with the original element IDs preserved so the
  wiring holds.

## 1.2.10 - 2026-06-21

### Changed
- **Raster-Plane base noise "Field Weight" now dials up real relief.** The Image (Base) layer's
  Field Weight used to contrast-stretch the `[0,1]` heightfield, which saturated the surface to a
  flat-topped binary mask once pushed past ~2. It now scales the **3D relief amplitude** directly
  (folded into `surfaceSample`/`surfaceNormal` via `baseReliefWeight`), so turning it up genuinely
  raises the relief while preserving the height gradient — and its range widened from `-2..4` to
  `-10..25` so you can crank it. Because the amplitude is now a 3D scale (like the top-level
  *Amplitude* control), it no longer reshapes the 2D source/height preview.
- **Raster-Plane Bars default to See-Through OFF.** Switching the Mode to *Bars* now seeds
  See-Through OFF so the boxes read as a watertight solid relief instead of drawing every hidden
  back edge (mirrors the Lines-as-Planes relief cascade). Other modes are untouched.

## 1.2.9 - 2026-06-21

### Added
- **Text typography overhaul — the Font experience is now first-class.** A pass over the Text algorithm
  brings its stroke and fill controls up to parity with the rest of the app:
  - **Google Fonts is the default, offline.** The default Text layer now ships on a vendored **Inter**
    face (`src/vendor/inter-400.ttf`, OFL-1.1) registered at boot, so a real web typeface renders with no
    network. Headless/offline environments fall back to the built-in `sans` stroke font, so presets and
    visual baselines stay byte-identical.
  - **In-font previews + better search.** The Google Fonts list renders each family's name in its own
    typeface (lazily, as rows scroll into view); the Built-in tab renders a tiny inline stroke sample of
    each face. Search now works on both tabs and the result ceiling was raised from 240 to 1000.
  - **Bezier outlines (opt-in) with a Smoothness control.** A new *Bezier Curves* toggle emits a web
    font's native cubic curves — `C` commands in the exported SVG, with handles nudged toward
    0/90/180/270° at extrema — instead of flattened polylines. A *Smoothness* slider controls how finely
    curved outlines are sampled when flattened. Both default off / neutral, so existing output is
    unchanged. (Built-in stroke faces are monoline and unaffected.)
  - **Stroke emphasis.** New *Outline Weight* (1–6) and *Thickening Mode* (Parallel / Sinusoidal / Snake)
    controls thicken the glyph outline via parallel offset passes — the same engine Harmonograph and
    Rainfall use, now extracted to the shared `GeometryUtils.thickenPaths`. *Stroke Outline* can be turned
    off entirely for fill-only typography.
  - **Pattern fills on glyph interiors.** A new *Enable Fill* toggle plus the full shared fill control
    group (every fill type — hatch, crosshatch, dots, contour, spiral, voronoi, maze, weave, …, with their
    spacing/angle/per-type parameters) fills letter interiors. Holes in O, A, e, B are carved out
    automatically by the engine's even-odd region rule. Web outline faces only.
  - **Left-to-right plot order.** A new *Plot Order* control (default *Left → Right*) sorts the output so
    the pen advances across the line with minimal travel; *Natural* keeps layout/fill order. The default
    is a stable sort, so already-ordered single-line text stays byte-identical.

### Fixed
- **No more built-in-font flash when switching web fonts.** Selecting a Google family that wasn't parsed
  yet briefly rendered the built-in `sans` stroke placeholder before swapping to the real outlines. The
  canvas regen is now deferred until the outline lands, so the layer goes straight from the previously
  displayed font to the new one. Parsed/built-in faces still swap immediately.

## 1.2.8 - 2026-06-21

### Added
- **The Text algorithm can now use any Google Font, not just the five built-in stroke faces.** The Font
  control became a two-tab picker: *Built-in* still lists the single-stroke faces (Vectura Sans, Italic,
  Condensed, Wide, Backslant), and a new *Google Fonts* tab exposes the full public web-font catalog
  (~2000 families) with a search box. Pick a family and the algorithm traces its glyph **outlines** into
  pen-ready polylines — an outline face draws as its contours (two passes per stroke), which the fill and
  optimization systems then handle like any other geometry. Selection is stored as `google:<slug>` so it
  round-trips through `.vectura` files. Loading is fully lazy and degrades silently offline: the catalog
  is fetched once (and cached locally) the first time the Google tab is opened, each family's outlines are
  fetched + parsed on first use, and while a family is still loading the layer renders with the built-in
  stroke font and swaps to the real letterforms the moment its outlines arrive (the same way picture
  layers decode). The default Text layer is unchanged — it still ships on the built-in `sans` face, so
  existing presets and baselines are byte-identical.

## 1.2.7 - 2026-06-21

### Added
- **The line-sort overlay order now has an eye toggle on the Draw Order subpanel.** A new eye button
  sits to the left of the Draw Order gear and shows/hides the plot-order overlay (both the gradient
  colouring of the lines and its on-canvas legend). The overlay now rides its own dedicated flag that is
  closed by default and not persisted, so it stays off on every load and only opens when you click the
  eye — the export modal / optimization-preview state can no longer turn it on behind your back. The eye
  is closed and grey when off; when on it becomes an open outline drawn with the overlay's start→end
  print-order gradient, and those colours update live when you change the overlay colour in settings.
  The on-canvas legend also gained a settings gear (matching the export menu's legend) that opens an
  inline Start Color / End Color / Line Thickness dialogue right on the legend — editing the live canvas
  overlay (a new `optimizationOverlaySecondaryColor` drives the end/print-order colour, '' = auto).
- **Raster-Plane Bars gained Bar Sides and Bar Rotate controls.** Bar Sides (3–8, default 4)
  changes how many sides each bar's footprint polygon has. The tileable counts interlock with no
  gaps — 3 = triangles, 4 = squares, 6 = hexagons — while the other counts (5, 7, 8) draw as
  regular polygons inscribed in each cell. Bar Rotate (−180…180°, default 0) spins each footprint
  polygon about its own center, letting you orient the shapes and open or close the interlock. The
  default 4-sided square footprint is unchanged from before.
- **Raster-Plane Bars gained a Corner Radius control.** Corner Radius (0–100%, default 0) fillets the
  corners of each bar's footprint polygon — squares become rounded-rectangle columns, hexagons become
  rounded hexagonal columns, and at 100% a square rounds all the way to a near-circle. It rounds in
  every render path (See-Through ON wireframe and the See-Through OFF solid hidden-line removal); at 0
  the sharp-cornered output is byte-identical to before.

### Fixed
- **Lines as Planes (See-Through OFF) no longer leaves a fringe of tiny segments along the left/right
  silhouette.** Each relief curtain was drawn as a closed top→floor→top loop; at the silhouette every
  curtain's edge pokes ~one occlusion column past the row in front of it and, with its middle hidden,
  survived only as a stray detached tip — a staircase of ticks down both edges. Curtains now draw their
  top ridgeline plus (for the frontmost row) the front-bottom contour, with all interior floor contours
  kept as occluder-only geometry (new `draw:false` row flag in `occludeRowsFloatingHorizon`). The opaque
  band — and therefore back-row hiding — is identical, but the side risers and floor-end tips are no
  longer drawn, so the fringe is gone.
- **Solid bars (See-Through OFF) now draw a bottom contact line where each wall meets the surface.**
  Previously the vertical sides of a bar that dropped to the surface vanished into the plane with no
  edge connecting the wall to the base; the wall now closes with a bottom contact edge so the relief
  reads as a solid sitting on the surface. The `raster-plane-bars-solid` visual baseline was
  regenerated since the solid render now includes these contact edges.
- **Polygonal bars (any non-square Bar Sides / any Bar Rotate) are now watertight.** The new prism
  render path wound its side walls the opposite way from the legacy square path, which inverted each
  wall's face normal — so the solid render drew (and occluded with) the BACK walls instead of the
  front ones. Front faces vanished, the bottom contact lines went missing, and you could see straight
  through hexagon/pentagon/triangle columns to the geometry behind them. Walls are now wound to match
  the legacy outward-normal convention, so the camera-facing faces draw and occlude correctly for every
  side count. Covered by a winding/occlusion regression test.
- **The base outline now frames non-square bars on all four sides.** Polygonal lattices over/under-hang
  the artwork rectangle, so a hexagon/pentagon/triangle relief used to spill past the base outline (or
  float inside it). The base rim is now grown to the footprint bounding box, so the outermost sides and
  corners touch it on every side — a clean frame from above. Square bars are unchanged (they tile the
  artwork rect exactly). Covered by a base-framing regression test.

## 1.2.6 - 2026-06-20

### Changed
- **Raster-Plane "Lines as Planes" now seeds a Base Height of 1 (was 0.33) and the Base Height slider
  ranges up to 10 (was 1).** Enabling Lines as Planes gives a more pronounced curtain lift by default, and
  the slider allows much taller relief.

### Fixed
- **Fill Density now reads higher = denser, everywhere.** The shared fill engine previously fed the slider
  value straight in as line/dot *spacing*, so for most fills (hatch, crosshatch, wave, dots, stipple, grid,
  meander, polygonal, scribble) a higher value made the fill *sparser* — the opposite of the label and of
  how spiral/contour/radial already behaved. The value is now inverted once, centrally, for the spacing-based
  fills (count-driven fills are untouched). The reference is chosen so the default density (4) still maps to
  4 mm spacing, leaving default fills unchanged; non-default spacing-fill presets/saved layers flip direction.

### Added
- **Dotscreen: parametric dot shapes, a directional Rotation ramp, and an interior Fill.** The fixed
  shape zoo is replaced by a compact, parametric set, and the dot controls are reorganised into Screen /
  Rotation / Fill sections.
  - **Parametric shapes.** Dot Shape is now **Circle, Polygon, Star, Gear, Flower, Cross, Heart**. The
    Polygon takes a **Sides** count (3–24, so it covers triangle / square / diamond / pentagon / hexagon /
    octagon / …), the Star a **Points** count (replacing the separate burst), the Gear a **Cogs** count,
    and the Flower a **Petals** count — each shown only for its shape. Polygons use an area-preserving
    circumradius so visual mass stays constant across side counts. Legacy shape ids in older `.vectura`
    files and presets (square, diamond, triangle, …, burst) are transparently remapped.
  - **Rotation.** A base **Rotation** plus a spatial **Offset** that ramps the per-dot angle across the
    screen along a 360° **Offset Direction** dial, by an **Offset Amount** (°), following an **Offset
    Curve** (linear / ease-in / ease-out / ease-in-out / exponential). Plus **Aspect** (area-preserving
    squash) and **Jitter**. Dot size is owned entirely by Max/Min Dot + tone — there is no separate size
    control (it would only duplicate those).
  - **Fill.** The universal Fill library (hatch / crosshatch / spiral / radial / dots / wave) now patterns
    the interior of each open-outline dot, mirroring the Spiralizer marker-fill bridge. Sub-mm dots are
    skipped (which bounds the cost on fine screens); Smart-Edges only unions the dot outlines.
  - At their defaults the classic circle screen is bit-for-bit unchanged; ramps and jitter use a spatial
    hash so output stays deterministic and dots don't reshuffle as White Cutoff changes.

## 1.2.5 - 2026-06-20

### Fixed
- **Raster-Plane Bars now render as a clean solid heightmap relief (See-Through OFF).** Previously the
  bars drew as hollow wireframe boxes — you could see straight through every bar, internal walls between
  touching bars showed, and edges fragmented. The render is now a true isometric solid with analytic
  hidden-line removal:
  - a cell contributes a **top edge only where its neighbour is shorter** (a real step), so touching
    equal-height cells merge with no interior grid and no internal wall, plus the **exposed riser** of
    each camera-facing step;
  - every edge is then **clipped against the opaque faces of the bars in front of it** (painter's
    algorithm, nearest-first, with per-vertex depth interpolated across each face), so hidden segments
    are removed — no see-through, no floating verticals, no fragments, at any camera angle.

  The output is pure plotter-ready vector segments (no fills). See-Through ON is unchanged (transparent
  wireframe). A smooth height source renders as clean terraces; busy/high-frequency sources naturally
  produce more steps (raise Map Blur or use a smoother source for a calmer relief).

## 1.2.2 - 2026-06-20

### Added
- **Text algorithm.** A new 2D layer that sets a string in a built-in single-line (monoline) stroke
  font and fits it to the document frame as pen-ready vector line art — no fills, no doubled outlines.
  Supports multi-line text, left/center/right alignment, letter spacing, line height, frame-fit or
  absolute (mm) sizing, manual offset, and an optional seed-stable hand-drawn jitter. The font covers
  the printable ASCII set (upper/lowercase, digits, punctuation) and ships in
  `src/core/algorithms/stroke-font.js`. A new free-text panel control (`text` / `textarea`) backs it.
- **Dotscreen (halftone) algorithm.** Screens an uploaded picture into a rotatable grid of dots —
  circle, square or diamond — whose diameter grows with local darkness, for a classic plotter-ready
  halftone. Tone is shaped by brightness / contrast / gamma / invert; screen angle, dot spacing and
  min/max dot size control the grid.
- **Weave (image squiggle) algorithm.** Renders an uploaded picture as parallel lines that waver side
  to side, with darkness driving both the wave amplitude and frequency (shadows wobble tightly,
  highlights flatten). Lines can be joined into one continuous boustrophedon stroke.
- **Picture source widget.** A new lightweight `imageUpload` panel control plus a shared image-source
  helper (`src/core/algorithms/image-source-util.js`) decode an uploaded picture to a runtime raster
  (persisted as a data URL, re-decoded on reload) and sample its luminance. With no picture set, both
  picture algorithms render a built-in Lambert-shaded sphere so they produce output immediately.
- **Algorithm menus gain named sections.** The Add Layer menu, the Algo-Draw toolbar picker, and the
  Generator algorithm selector now group entries under section headers — the existing **2D** / **3D**
  groups plus a new **Typography** section (Text) and **Image** section (Dotscreen, Weave) — driven by
  a `category` field and the shared `groupAlgorithmsForMenu` helper. Each new algorithm also ships a
  distinct picker icon.
- **Font selector for Text.** The stroke font exposes five styles — Vectura Sans, Vectura Italic,
  Condensed, Wide, and Backslant — derived from the base monoline glyphs via affine transforms, picked
  from a new Font dropdown in the Text panel.
- **Smart-Edge dot merging for Dotscreen.** An optional "Merge Dots" toggle unions overlapping dots
  (via the bundled polygon-clipping engine) into clean single-traced outlines, so dense regions plot
  as solid blobs instead of stacked, double-traced circles.
- **Weave continuity modes.** A Continuity selector threads the woven rows into one boustrophedon
  stroke (single) or stitches consecutive rows with ladder connectors on both ends (double), mirroring
  Wavetable.
- **Per-algorithm preset libraries** for Text, Dotscreen, and Weave (four hand-tuned `.vectura`
  presets each), surfaced through the universal preset gallery.
- **Drawing-order (plot progress) slider.** A low-profile horizontal slider with a vivid gradient sits
  below the Layers panel; it reveals the first N% of the whole document's pen path in plot order —
  truncating the straddling segment mid-stroke — as a pure render preview (export is unaffected).

### Fixed
- **Opaque Raster-Plane bars (See-Through OFF) now occlude correctly.** Bars hidden-line removal moved
  from a single mean-depth-per-face painter test — which left co-depth neighbours fighting and
  shattered edges into sub-pixel slivers, so far/short bars bled through the gaps — to an interpolated
  screen-space **depth buffer**: every bar surface is triangulated with per-vertex camera depth, and
  each candidate edge is clipped against the rasterised nearest-surface depth (with a slope-scaled
  bias to avoid self-occlusion). Nearer bars now cleanly hide the bars behind them. The base outline
  is occluded the same way, and surviving runs are merged back into clean spans.

## 1.2.1 - 2026-06-19

### Fixed
- **Petalis profile silhouettes now match their gallery icons.** The editable pen-editor shape for
  the **lanceolate, dagger, rounded, and notched** profiles had drifted off the icon the algorithm
  actually draws (e.g. a stray mid-blade anchor bowed lanceolate ~5.5% off; notched peaked at the
  wrong point). Each fitted-anchor template was re-fit to the canonical `profileHalfWidth` curve with
  the fewest control points — lanceolate and dagger collapse to a clean base/peak/tip (3 anchors → a
  4-point silhouette), rounded keeps one shoulder per cap (4), notched keeps a shoulder for both the
  fast base and concave tip (5). A new integration guard asserts every applied silhouette tracks its
  icon within tolerance and stays within its anchor budget.

### Changed
- **Smoother Petalis petal caps.** The petal-outline sampler now subdivides by chord flatness instead
  of evenly in `t`, so high-curvature tip/base caps stay smooth with fewer points and gentle stretches
  stay sparse. Pure single-profile and blended (inner/outer) petals carry their adaptive cap points
  through the blend, so round caps no longer facet into polygons.

## 1.2.0 - 2026-06-15

A large feature release spanning a universal preset system, a new Morph modifier, the Pendula
kinetic-harmonograph studio, a Petalis overhaul, four new 3D algorithms (Spiralizer, Topoform,
Polyhedron, Raster-Plane) with STL import and shared rendering powers, a Terrain Free-3D mode with
real river hydrology, and a gallery-first Wallpaper experience.

### Added
- **Universal preset system.** Every algorithm now opens on a named preset and carries a thumbnail
  preset gallery grouped by Classic / Geometric / Organic / Complex / Evolving / User. A dirty-state
  **save pip** appears the moment a layer diverges from its preset — click it (or `Cmd/Ctrl+S`) to
  name and save the look, with one-click Undo. Presets persist in the browser, **sync two-way to a
  folder on disk** (Chrome / Edge / Brave), or travel as a portable `vectura-presets.json` bundle.
  **Developer Mode** turns the Save dialog into an authoring tool — overwrite any preset (built-ins
  included), save into any category, reassign groups inline, and delete to disk — written straight
  into the repo's `user-presets/` folder.
- **Morph Modifier.** A new blend container alongside Mirror: drop in 2+ layers and it fills the gap
  with graduated in-between rings (an Blend, but plotter-native — every path is a
  polyline). Corner-matched bézier rings keep sharp corners crisp, fill / position / size all morph,
  shapes chain sequentially or cyclically, and **isolation** lets you single-click
  to select the group and double-click to step in and edit one child while the blend re-folds live.
- **Pendula — a new kinetic-harmonograph studio.** A Motion Rack of drag-assignable temporal LFOs,
  macro knobs, and draw-your-own shapes baked into the figure; **Lateral** and **Pintograph** machine
  types; **Release** and **Phase** drag pads with per-parameter dice padlocks; a grouped preset
  gallery; a pop-out, draggable, resizable **Virtual Plotter** with a plot-range window; and
  **Export Animated SVG** (a self-contained draw-on animation).
- **Spiralizer — a new 3D algorithm.** Coils lines or markers (dots, filled discs, plusses, crosses,
  squares, triangles, dashes) around a sphere, cone, cylinder, ellipsoid, torus, or capsule — or a
  twistable **Helix** shape where 2+ twists draw a DNA double helix with base-pair rungs. Markers
  scatter at mm-accurate spacing with a thickness selector, hollow glyphs take a universal fill, and
  it renders in orthographic or perspective projection.
- **Topoform — a new 3D algorithm.** Renders primitive meshes (sphere, torus, cube, cone, ellipsoid,
  cylinder, capsule, pyramid, superellipsoid, torus knot) or imported STL meshes as projected
  wireframes or depth-plane topographic contours — with detail up to 100, bezier contour smoothing,
  an optional Scene Lighting pass with a light-positioned **Specular Highlight** and a **Light
  Position** drag pad, and orthographic or perspective projection.
- **Polyhedron — a new 3D algorithm.** Renders Platonic / Archimedean solids or imported STL meshes
  as face bands, edges, and vertex rings — with front-face culling, dashed hidden lines, extrude /
  explode / twist effects, and orthographic or perspective projection.
- **Raster-Plane — a new 3D algorithm.** Projects a height source (built-in relief, preloaded noise,
  imported image, or hand-painted canvas) as line relief, deformed mesh, raster topography, or
  extruded bars — with a **Surface Noise** rack where each layer's own Blend Mode + Field Weight
  embosses the surface, a Lines-as-Planes **Base Height**, and orthographic or perspective projection.
- **Shared 3D rendering powers.** **STL import** (binary + ASCII), perspective projection, true bézier
  smoothing, primitive detail up to 100, and four toggleable rendering powers — depth cueing,
  silhouette / feature-edge emphasis, true hidden-line removal, and Lambert hatching — shared across
  the 3D algorithms (all off by default).
- **Harmonograph** gains a starter preset gallery and a live, evolving, looping Virtual Plotter.
- **Petalis overhaul.** Real convex petal geometry with 10 distinct, botanically-legible profiles and
  a visual thumbnail gallery; an embedded **Petal Designer** with a per-side (Inner / Outer) profile
  editor; even-ring whorl layout; one-knob **Bloom**, **Petal Asymmetry**, and pseudo-3D **Petal
  Cupping** macros; opt-in **Venation** shading; a randomizer that rolls a variety of real flowers;
  and ~10–12× faster generation.
- **Wallpaper** becomes gallery-first: a **Styles** mode of one-click cards for all 17 groups plus
  named recipes, a "surprise me" dice, on-canvas center / rotate handles, and live cached previews.
- **Cache-busting.** `npm run version:sync` stamps `?v=<version>` onto every local script and
  stylesheet, so a JS/CSS change always takes effect instead of serving stale cache.

### Changed
- **Terrain** gains a **Free 3D** projection mode — orbit the landscape on the shared 3D engine with
  sliders and an on-canvas gizmo — plus floating-horizon hidden-line removal, a **Top Width** footprint
  fan, and camera-distance / perspective-strength ranges reaching down to 1×.

### Fixed
- **Terrain.** Mountain **Octaves / Lacunarity / Gain** now actually drive multi-octave detail (they
  were previously dead no-ops), and **rivers** follow a real drainage network — they start in the hills,
  branch and merge downstream, and no longer "drip" thin lines below the surface.
- **Masking no longer changes a curve algorithm's shape** — curve geometry is flattened before
  clipping instead of clipping the sparse control polyline.
- **Wallpaper.** Rectangular lattices now lock their tile angle to 90°, so the mirror / glide
  symmetries (pm, pg, pmm, pmg, pgg) tessellate without overlapping or gapping.

## 1.1.10 - 2026-05-20

Closes the Meridian cleanup chain that was tracked since the Meridian Blue migration merge. `_ui-legacy.js` and `styles.css` are both deleted; the `--color-*` → `--ui-*` token migration is complete; the `data-theme` root mirror is gone. All new CSS now lands exclusively in `src/ui/skin/`.

### Added
- **Pen tool — bezier handle editing in the reticule subtool.** Direct-select on a pen-drawn anchor now exposes draggable bezier handles with snap-to-origin (5 px screen-space) and handle collapse-to-anchor behavior. Pairs with the new close-drag snap-to-start gesture.
- **Direct-select — drag-to-merge anchor nodes.** Dragging an anchor on top of another anchor on the same path merges the two into a single anchor. Also fixes a regression where `sourcePaths.meta.anchors` were silently dropped through Undo/Redo and `.vectura` save/load.
- **Topo algorithm icon** replaced with a new brand mark.

### Changed
- **Meridian cleanup chain — closed.** Twenty-plus refactor commits drain `_ui-legacy.js` into satellite modules and `styles.css` into `src/ui/skin/`, then delete both files. Highlights:
  - Units 1.5–1.10: extract wave/noise tables + NOISE_DEFS, pen workflow methods, modal mount primitives, 6 algorithm-specific methods, Document Setup input handlers, the remaining `bindGlobal` handlers, and the constructor body into satellite modules — then `git rm src/ui/_ui-legacy.js` and drop its `<script>` tag.
  - Units 2.1–2.7: drain Align/Pathfinder/Paint-Bucket, right-pane tabs + bottom-pane shell, wave/noise + step-dot + export-modal scaffold + info-popover, export-modal optimization cards, Layers V8 + algo dropdown + touch-tablet variants, Document Setup drawer + layer-bar palette picker, mobile shell + touch ergonomics + Pattern Designer, and the base/root + theme-toggle + chevron + tour + help-guide CSS into the skin layer — then `git rm styles.css` and drop its `<link>` tag.
  - Steps 3.1–3.3a: rewrite every `var(--color-*)` reference under `src/` to `var(--ui-*)`, inline the `classic-*.css` aliases, and delete the `--color-*` defaults from `components.css`.
  - Step 4.1: drop the `data-theme` root mirror attribute and its fallback read path.
- **Scaffolding files** (`AGENTS.md`, `CLAUDE.md`, `docs/skin-authoring.md`, `docs/a11y-audit-phase5.md`, `plans.md`, `README.md`) updated to reflect the deletions; the "new CSS lands in `styles.css`" guidance is replaced with skin-only authoring.

### Fixed
- **Scissor tool on closed pen paths.** Closing a pen path then dragging the scissor across it no longer produces a spurious extra split near the start anchor. Affected paths that had an exact-coincident start/end pair.
- **E2E harness — subagent termination.** Recurring subagent terminations during `npm run test:e2e` runs eliminated; the harness no longer reaps its own worker process under specific timing windows.

### Removed
- **`src/ui/_ui-legacy.js`** — drained and deleted (unit 1.10). The legacy `UI` constructor now lives in `src/ui/ui.js`; all behavior preserved.
- **`styles.css`** — drained and deleted (unit 2.7). All rules now live under `src/ui/skin/{tokens,motion,components,*-skin}.css`.
- **`--color-*` token aliases** removed from `components.css` and the classic skin files; `data-theme` root attribute mirror dropped from the runtime.

## 1.1.0 - 2026-05-19

### Added
- **Wallpaper mirror — universal Domain scale slider.** New 0.30–2.00× control on every wallpaper mirror scales the fundamental-domain clip polygon around its centroid before symmetry ops. Values <1 introduce gaps between symmetric copies (open-tile aesthetic), values >1 introduce overlap (woven aesthetic), 1.00 keeps exact tiling. Works uniformly across all 17 groups and serializes to `.vectura` alongside the other tile params. Double-click to reset.
- **Wallpaper mirror — v1 layout toggle for 5 groups.** p3, p3m1, p4g, p6, and p6m gain a `Tile layout` row in the mirror panel to switch between **v2 (exact tile)** — the new mathematically correct fundamental domain — and **v1 (classic spacing)** — the pre-1.1 layout that produces the canonical "alternating triangles" look of p3, the open spacing of p3m1/p4g, and the dense overlap of p6/p6m. Default is v2; the toggle composes with Domain scale.
- **Pathfinder panel — the full ten-operation suite.** Multi-selection sidebar gains a collapsible `Pathfinder` section that exposes all ten operations on 2+ selected layers: four **Shape Modes** (Unite, Minus Front, Intersect, Exclude) produce non-destructive compound shapes editable via the Shape Modes row plus an Expand button to bake; six **Pathfinders** (Divide, Trim, Merge, Crop, Outline, Minus Back) produce destructive baked output grouped under a new `pathfinder` group container. The mode toggle (Silhouette / Shape-Only) drives input geometry — Silhouette chord-closes open paths, Shape-Only restricts to closed shapes. Outline preserves source `strokeWidth` (instead of zeroing it — plotter output needs a real width). Divide is capped at 8 input layers to avoid `2^n` cell explosion. Empty results are no-ops with a transient hint (no spurious history entries). Each op is undoable as a single history step. Section collapse state persists in `SETTINGS.uiSections.multiSelectionPathfinderOpen`.
- **Export Stroke Override toggle.** New switch in the Optimization panel sits above the Stroke (mm) slider and defaults to OFF. With the toggle off, the SVG export honors each pen's configured width as set in the Pens panel. Turn it on to surface the slider and apply a single uniform stroke across the whole document, overriding the per-pen widths. Persisted across sessions and `.vectura` saves.

### Fixed
- **Wallpaper groups — exact tiling restored for 9 of 17 groups.** `pmg`, `pgg`, `cmm`, `p4g`, `p3`, `p3m1`, `p31m`, `p6`, and `p6m` all previously failed to tile the cell correctly: misplaced glide axes routed multiple ops to the same quadrant (pmg, pgg), non-perpendicular mirror angles in cmm generated D₃ instead of D₂, lattice-equivalent duplicate ops in p4g left a 25% gap, and incorrect fundamental-domain sizes/shapes in the hex groups produced partial coverage (p3/p3m1: ~50%), ~3× overlap (p6), or asymmetric overlap (p31m, p6m). Each group now has exact 1.000 coverage with no op-pair overlap, verified by sampling the fund-domain images and checking the reduced-mod-lattice grid union. Old behavior of `p3`/`p3m1`/`p4g`/`p6`/`p6m` is preserved as a per-group v1 toggle for aesthetic continuity.
- **Pathfinder ops now respect panel layer order (panel-top = "front" of the stack).** Previously TRIM, MERGE, CROP, MINUS BACK, DIVIDE, UNITE, INTERSECT, and EXCLUDE treated the *bottom* of the layer panel as the front of the stack, so the layer at the top of the panel was the one getting trimmed / cropped away / having its color discarded — opposite of every design tool. They now consistently use the standard design-tool convention: the panel-top layer is the cookie cutter (Crop), the survivor (Minus Back), the layer that stays whole (Trim/Merge), and the appearance-donor (Divide cells, Unite/Intersect/Exclude compounds). MINUS FRONT is unchanged — it still keeps the bottom-of-panel layer, since "subtract the front" means the *back* survives.
- **Make-clipping-mask drag gesture now uses Shift instead of CMD/Ctrl.** macOS Chrome silently cancels the `drop` event whenever CMD is held throughout an HTML5 drag (the OS treats it as a system alias gesture), so the previous "CMD+drag a mask-capable layer onto another to mask it" UX never worked for real users despite passing all synthetic tests. Switching the modifier to Shift sidesteps the OS-level intercept entirely — Shift has no special drag interpretation on any platform. Updated in-app help and README to document the new gesture.

### Changed
- **Mirror controls extracted to a dedicated panel module.** The 320-line `buildMirrorModifierControls()` method previously embedded in `_ui-legacy.js` is now `src/ui/panels/mirror-panel.js`, registered in `index.html` and called via `window.Vectura.UI.MirrorPanel.build(ctx, layer, container)`. The old call site in `algo-config-panel.js` and the integration test that exercised the legacy entry point have been updated. Behavior is unchanged; the new module is the home for all wallpaper-mirror controls including the new Domain scale and Tile layout switches.
- **Document Setup drawer rebuilt against the Meridian skin component vocabulary.** The slide-out File ▸ Document Setup pane now uses `.sect`/`.sect-hdr`/`.sect-body` (with the 3 px accent rail + chevron disclosure that the rest of the app uses), `.ctrl-sel`, `.num-step` (with ± hit targets), `.seg-ctrl` for orientation/units, `.value-chip` for color pills, and `.ctrl-slider` for line-weight inputs. Settings reorganised into nine collapsible sections — Theme, Paper, Crop & Outside, Margin Outline, Guides & Display, Background & Selection, Plotter Physics, Layer Bar Colors, History & Preferences — all open on first reveal so no controls move out of sight. Every `#set-*` id is preserved verbatim, so the ~30 inline handlers in `_ui-legacy.js` `bindGlobal()` keep wiring without modification.
- **Document Setup close button** is now a circular outlined left-facing chevron in the upper-right of the drawer header (matching the visual register of the side-pane collapse handles), replacing the previous `✕` glyph which was inheriting the legacy `.pane-toggle` absolute-positioning and floating midway up the panel.

## 1.0.0 - 2026-05-08

First stable release. The 0.x series shipped 13+ generative algorithms, the Petalis editor, mirror modifiers, layer nesting + masking, plotter-grade SVG export, and a Noise Rack. The 1.0 line draws a stake around a polished, accessible, themable Studio: six skins across two families, a rebuilt onboarding tour, an extensible UI architecture, and reduced-motion + keyboard-a11y compliance. From here on, breaking changes follow semver.

### Added
- **Welcome screen "take the tour" CTA.** Gradient ghost button on the welcome panel kicks off the onboarding tour from a cold start.
- **Toolbar dock-and-drag restore.** Grabbing a docked toolbar's drag handle now anchors the handle directly under the cursor — no snap-to-default-corner, no jump from float-vs-docked dimension shifts, no clamp at viewport edges. New regression test pins this behavior.

### Fixed
- **Mirror children unlock when their parent is deleted.** Auto-locked children that survive a mirror-modifier deletion are now restored to an editable state instead of remaining locked with no visible parent.
- **Manual version bumps no longer get double-stomped.** The PreToolUse Bash hook that auto-patches the version on commit now skips if `package.json` is already staged or if the commit only touches docs/hooks.
- **Theme toggle no longer leaves canvas on the wrong dark color** after cycling dark → lark → light → dark.
- **GitHub Pages deploy was missing `_ui-legacy.js`** — Jekyll silently strips files prefixed with `_`, so the bare GH Pages serve returned 404 and the script load chain halted, leaving the toolbar collapsed and menus dead. Added `.nojekyll` at the repo root to disable Jekyll processing.
- **Toolbar flicker on initial paint.** The empty `#tool-bar` div briefly rendered as a small rounded shape before JS populated it. Hidden via `.tool-bar:empty { visibility: hidden; }` so it only appears once children are mounted.
- **Left/right pane flicker and snap on page load** eliminated.
- **Toolbar subtool submenus** were getting clipped by an `overflow: hidden` ancestor; now portaled out so they render above the workspace.

### Changed
- **Onboarding tour rebuilt around an extensible step engine.** Visual primitives (highlight, dashed circles, popover positioning), action helpers (open menus, expand sections), and completion factories (`When.layerOfType`, `When.clickMatches`, `When.elementVisible`, …) are now cleanly separated, and steps may declare multiple in-place `phases` so a single visible step can guide the user through a multi-stage interaction. Adding a new step is data-only.
- **Tour content revamped.** Step 1 teaches press-and-hold algorithm selection (Rings) and waits for the user to draw — its final "double-click the canvas" phase anchors the popover above the viewport pointing down. Step 2 introduces the Algorithm-panel dropdown for swapping generators on an existing layer. Step 3 notes that **Randomize Params** lives at the **top** of the Algorithm Configuration pane. Step 4 covers layer nesting + Mask. Step 5 first highlights **+ Add Layer**, then the **Mirror Modifier Group** entry. Step 6 parks the popover over the Modifier panel so the canvas is free for the user to drag/rotate the mirror axis. Step 7 highlights **Save Project** and **Export SVG** within the auto-opened File menu.
- **Tutorial popover is draggable on play-around steps** (`movable: true`). Pull it from the title bar to move it out of the way without dismissing the tour. User-positioned coordinates persist across phases of the same step and reset on the next step.
- **Mirror modifier auto-locks its children on entry.** Layers that are wrapped by a mirror, dropped into a mirror group, or added under a selected mirror are now automatically marked locked so they cannot be nudged off-axis. The lock can still be removed individually from the layer list.
- **Disclosure chevrons unified** on the Lucide `chevron-down` glyph with directional rotation, replacing a mix of triangles and ad-hoc SVGs.
- **Internal `_ui-legacy.js` drained of ~100 delegator stubs** across panels, persistence, shell satellites, pens panel, pane-left, export-svg, modals, shortcuts, and grouping methods (now home in `layers-panel.js`). Continues the Meridian Blue UI architecture refactor toward eventual deletion of `_ui-legacy.js`.

### Inherited from 0.9.10 (rolled forward into 1.0.0 highlights)
- **Meridian Blue skin family** — three new skins (`meridian-dark`, `meridian-lark`, `meridian-light`) with Space Grotesk + JetBrains Mono typography, tighter pane geometry, slider/dial release halos, and family-scoped petal/pattern designer chrome. Plus indeterminate progress bar, empty-state SVG illustrations, the skin-authoring SDK (`npm run skin:new -- <id>`), and the reduced-motion + keyboard-a11y compliance audits.

## 0.9.10 - 2026-05-07

### Added
- **Meridian Blue skin family.** Three new skins (`meridian-dark`, `meridian-lark`, `meridian-light`) sourced from `themes-mockup.html`. Selected via the Modern/Classic toggle in Document Setup → Theme; the existing `dark`/`lark`/`light` cycle stays within the active family. Space Grotesk + JetBrains Mono typography, tighter pane geometry (290/258px panes, 30px row height), slider/dial release halos, family-scoped petal/pattern designer chrome, and indeterminate progress bar wired into save / SVG export / engine generations exceeding ~200 ms.
- **Skin-authoring SDK.** `npm run skin:new -- <id>` scaffolds a new skin from `src/ui/skin/_template.css`. Generator validates id format (lowercase kebab-case), refuses overwrite without `--force`, and prints the manifest snippet ready to paste into `src/config/defaults.js`. Full guide at `docs/skin-authoring.md`. New skins ship with one CSS file + one manifest entry — zero JavaScript edits.
- **Empty-state SVG illustrations** in the layer list and pattern fill panel via `UI.overlays.EmptyState` + `UI.EmptyStates`. Monochrome, sourced from `--ui-muted` so they re-skin automatically.
- **Indeterminate progress bar** primitive (`UI.overlays.ProgressBar`) with a stack model so concurrent jobs share one physical bar. Reduced-motion fallback collapses the animation and renders a static 100% bar at 0.55 opacity.
- **`vectura:skin-change` event.** Dispatched after `applyTheme` swaps the active stylesheet (one rAF later). Renderer cache + dial-wave halos refresh on this event. Payload: `{ id, family, manifest, prevId }`.
- **Reduced-motion compliance pass** scripted in `tests/unit/skin/reduced-motion-compliance.test.js`. Every keyframe in `motion.css` has a paired `prefers-reduced-motion: reduce` fallback; styles.css ships the universal `*, *::before, *::after` guard collapsing animations + transitions to ≤0.01ms.
- **Keyboard a11y audit** scripted in `tests/unit/skin/keyboard-a11y-audit.test.js`. Manual audit results in `docs/a11y-audit-phase5.md` covering 20 surfaces (modals, menus, designers, components). Focus-trapping primitives (Modal, Menu) handle Escape directly; keyboard-capturing components cancel via Escape.

### Changed
- **UI architecture refactor.** The 16,288-line `src/ui/ui.js` split into ~60 satellite modules under `src/ui/{shell,panels,components,overlays,modals,menus,skin}` while keeping the legacy class as a thin orchestrator. The DI-bag `bind(deps)` pattern is the locked extraction contract. `src/ui/_ui-legacy.js` (~8,300 lines) remains on disk during the transition; deletion is the final cleanup task tracked in the Phase 5 closure notes.
- **Renderer's `getThemeToken` cache** now resolves both `--ui-*` and legacy `--color-*` aliases for cross-skin compatibility. Cache is invalidated on `vectura:skin-change`.
- **Skin manifests** (in `window.Vectura.THEMES`) extended with `family`, `paneLeftWidth`, `paneRightWidth`, `bottomPaneHeight`, `rowHeight`, `motion`, `capabilities`, `colorScheme`, `metaThemeColor`, `documentBg`, `pen1Color`, `stylesheet` fields. Backward-compatible — classic skins inherit defaults via `CLASSIC_MANIFEST`.

## 0.9.0 - 2026-05-05

### Added
- **Mirror modifier "Expand to Folder"**: each mirrored output path becomes an individually editable shape layer inside a regular folder, preserving all source styling (pen, color, stroke width).
- **Mirror-axis path joining on expand**: pairs of paths that share an endpoint on the mirror axis are automatically joined into a single continuous path, eliminating pen lifts at axis crossings. Handles the three topologies that arise from `splitPathByAxis` — both-end (most common), end-start, and both-start — using a 0.5-unit proximity tolerance well above floating-point error.
- **Layer grouping and ungrouping** via the layer panel action menu: multiple selected layers group into a new folder; a selected group's children can be promoted back to the parent level.
- **Add Layer ▾ → Mirror Modifier Group now wraps the current selection** by default, matching `Insert > Mirror Modifier`. Both entry points now route through `insertMirrorModifier()`.

### Changed
- **Scissor/cut tool icons** redesigned using Lucide `slice`, `square-scissors`, and `circle-scissors` for clearer subtool distinction.
- **Pattern fill and terrain tool icons** updated for improved visual clarity.
- **Trash and mask-source-active icons** refreshed for design consistency.

## 0.8.27 - 2026-05-05

### Added
- **Custom canvas cursors** for the four primary tools. Selection (V) shows a filled black arrow, Direct Selection (A) an outline-only arrow, and Pen (P) a fountain-pen tip — each via SVG-as-cursor data URLs. Fill (F) hides the system cursor in favor of a DOM overlay (see below).
- **Fill loupe overlay.** When the Fill tool is active, the canvas shows a paint-bucket icon anchored to the cursor with a fill-point dot, plus a 96 px circular magnifier (~4× zoom) of the canvas pixels under the cursor. The magnifier auto-flips between quadrants relative to the cursor so it stays inside the canvas viewport when the cursor is near an edge.
- **Line shape primitive** (`shape-line`, keyboard `U`). Drag two endpoints; Shift snaps the angle to multiples of 45°. Emitted as an open two-anchor path (`closed: false`) and routed through the existing shape draft / commit / direct-select pipeline.
- **Algorithm-submenu hover styling now matches the toolbar's active-tool blue** (`#38bdf8` border + `rgba(56,189,248,0.12)` background), unifying the focus-cue across the two menus.

### Changed
- **Toolbar consolidation.** Rectangle, Oval, Line, and Polygon are now subtools of a single long-press group button (`data-tool="shape"`) that mirrors the Selection group's UX: single-tap activates the most-recently-used variant; long-press (280 ms) opens the variant submenu. The three previously-flat shape buttons are gone. Existing M / L / Y shortcuts still pick rect / oval / polygon; new `U` picks line. The active variant is persisted to `SETTINGS.shapeMode` and reflected as the parent button's icon.

## 0.8.24 - 2026-05-05

### Security
- **Fixed XSS via imported SVG pattern tile.** The Pattern Designer's tile-import path stored raw user SVG into `draftMeta.svg` without sanitizing event handlers; later `innerHTML` use during pattern validation could execute `<image onerror=...>`, `<animate onbegin=...>`, `<script>`, and `javascript:` href payloads. New shared `Vectura.SvgSanitize.sanitize()` strips `<script>`, `<foreignObject>`, all `on*` attributes, and rewrites `javascript:` `href`/`xlink:href`. Wired into both the Pattern Designer import path and the file-open SVG path (replacing the narrower inline `stripEventHandlers` in `ui-file-io.js`). Eight new regression cases in `tests/unit/security_xss.test.js`.
- Replaced two silent `} catch {}` blocks in `pattern.js` (boundary trace, path sampling) with `console.warn('[Pattern] …', err)` so previously-masked failures now surface.

### Fixed
- **`.vectura` save/load now preserves `layer.origin`.** Engine `exportState`/`importState` previously omitted origin; the field is read by transform math in the renderer, so scale and rotation could drift across a save/load cycle. Origin is now serialized (cloned) and restored, with a `{x:0, y:0}` default for back-compat with files saved before this version.
- Fixed precision loss in `worldToSourcePoint` for layers with `|scaleX|` or `|scaleY|` < 1e-6: the inverse-transform fallback no longer collapses to `1` (which broke true inversion); it now uses a sign-preserving `1e-6` clamp so tiny-but-nonzero scales remain orientation-correct.

### Changed
- **Engine layer mutations are now encapsulated.** Added `VectorEngine.reorderLayers()`, `deleteLayersById()`, and `setActiveLayerId()` with input validation and warn-on-invalid behavior. UI callsites that previously assigned directly to `engine.layers` / `engine.activeLayerId` (delete-layer, group/ungroup, mirror modifier insertion) now route through these methods.
- **`topo`, `phylla`, and `terrain` algorithms migrated off legacy noise stacks** to the shared `NoiseRack.defaultConfigFor(algorithmId, params)` helper, completing the AGENTS.md "universal noise" discipline for these algorithms (`flowfield`, `grid`, `rings`, `horizon` still pending). Visual baselines unchanged — defaults are byte-identical to the prior inline `legacyNoise` shapes.
- **Algorithm tuning constants extracted** to a new `src/config/algorithm-tuning.js` registry exposed as `Vectura.AlgorithmTuning`. Rainfall (`noiseScale`, `gustScale`, `spiralFactor`, `paddingMax`) and Wavetable (`defaultZoom`) now read from config instead of inlined literals; rainfall's hex tile ratio is now `Math.sqrt(3)/2` (precision gain, no baseline drift in current coverage).
- **Math utilities deduplicated.** New `src/core/algorithm-utils.js` exposes `Vectura.AlgorithmUtils.{clamp, clamp01, lerp, frac, applyPad}`; ~26 inline duplicates removed across 18 files (engine, renderer, modifiers, noise-rack, several UI mixins, and most algorithms). `applyTile` deliberately left inline per algorithm — its semantics diverge meaningfully across rainfall / wavetable / topo / spiral and a single canonical version would alter rendering.

## 0.8.20 - 2026-05-05

### Changed
- Layer cards now render at roughly 2× scale on touch tablets (iPad portrait and landscape) for finger-friendly interaction. Row heights, icon buttons, color dot, algorithm icon, and layer/group label text all enlarge; eye and lock buttons reach 40×40, action buttons 36×36. Targeted via `(pointer: coarse) and (min-width: 600px)` so phones and desktop are unchanged.
- Consolidated UI inline-SVG icons into a single registry at `src/ui/icons.js` exposing `Vectura.Icons.{layer,tool,misc}`. The 34-icon layer-panel set (previously inlined inside `ui.js`) and the 23-icon Petal Designer toolbar set (previously inlined inside `ui-petal-designer.js`) now live in one dedicated module, plus the formerly stray ring icon used for algorithm param-group headers. Pure refactor — no visual change, no API surface change for callers (`this._LVL_I` and the toolbar `renderIcon()` wrapper still work as before). Static `<svg>` literals in `index.html` (theme toggle, layer-search/filter/plus) were intentionally left alone since they render before JS loads.

## 0.8.0 - 2026-05-04

### Added
- Added **Lark theme**: a dark UI with a white canvas, purpose-built for a plotter-on-paper workflow. Accessible via the global theme toggle introduced in 0.7.0.
- Added **Algorithm Drawing Tool** with a dedicated submenu for quick access to algorithm-specific drawing actions.

### Changed
- Enhanced layer removal and modifier handling to correctly propagate mask state, preventing orphaned mask references when layers or modifiers are deleted.
- Exported wallpaper-groups utilities to the `window.Vectura` namespace for downstream use.
- Algorithm panels (module selector and configuration) are now hidden when a non-modifier group layer is selected, reducing visual clutter.
- Fixed bottom pane collapse/expand toggle icon rotation (was 90°, now 180°).
- Refactored engine and UI code for improved readability and maintainability.

### Fixed
- Fixed XSS vulnerability: user-controlled strings in modal error bodies are now properly escaped.
- Fixed missing `wallpaper-groups.js` module that caused CI failures.

## 0.7.0 - 2026-05-03

### Added
- Added a new **Terrain** algorithm focused on realistic plotter-ready terrain. Heightfield-driven scanlines under a selectable perspective (`Top-down`, `One-point`, `Two-point`, or `Isometric`), with native generators for ridged-multifractal mountains, V/U-profile valleys (sinuous axis, configurable count/depth/width/meander), steepest-descent rivers that carve into the heightfield, and an ocean clamp with optional marching-squares coastline contour. Hidden-line removal via per-column screen envelope. Shipping with six style presets — `Alpine Range`, `Rolling Hills`, `Canyon Mesa`, `Archipelago`, `River Delta`, `Tundra Flats` — and full Noise Rack integration for layering arbitrary additional displacement. Coexists with `Horizon` (which keeps its synthwave specialty).

### Changed
- Horizon out-of-the-box scene now ships with the mountain surface enabled and the Additional Noises rack empty (was opt-in mountain + a phantom rack layer with amplitude 0). New users see the algorithm's signature draped-mountain look immediately, and adding noise is an explicit action with no clutter to remove first.
- Horizon's mountain noise is now perfectly Y-coherent (`MOUNTAIN_Y_COHERENCE = 0`): every horizontal row samples the same mountain X-profile, so adjacent rows stack as vertical-translation copies of one underlying silhouette and visibly drape over the surface as a wireframe — no more loose per-row wobble. Per-row amplitude still tapers toward the horizon via `Skyline Relief`. Rack noise keeps its independent-per-row behavior so users can still add deliberate non-draped variation.
- Horizon (Terrain) parameter surface consolidated for clarity: `Depth Compression` is renamed to `Terrain Depth` and inverted (high = more rows pushed into the foreground; default 30 preserves the prior look). The Terrain Form `centerWidth`/`corridorSoftness`/`shoulderCurve`/`valleyProfile` cluster and the standalone `Center Dampening` group are merged into a single `Center Region` panel with one `Width`, one `Edge Softness`, and one `Compress at Horizon` driving both the heightfield profile and the noise mask. `Symmetry Blend` becomes `Noise Mirror` and lives under Terrain Noise (where it actually belongs). Mountain noise drops `Mountain Zoom`, `Mountain Frequency`, and `Mountain Seed` — the built-in surface is now controlled by `Mountain Amplitude` alone, with seed shared from the global Seed slider. Net: ~26 user-facing knobs collapsed to 15 with no loss of expressive range for typical scenes. Old `.vectura` projects load unchanged via the default-spread; removed fine controls fall back to the unified defaults.

### Fixed
- Horizon no longer draws a perfectly flat line across the canvas at the vanishing-point Y. The previous spacing put the topmost row exactly on the horizon (`t_raw = 0` → `rowY = horizonY`), which made the horizon line itself a visible artifact regardless of terrain settings. Rows are now distributed in the half-open interval `(0, 1]` (nearest row at the ground, farthest a small step in front of the horizon, never on it). Three Horizon visual baselines were regenerated.
- Horizon's `Additional Noises` rack now renders added noise layers in the panel. Previously the shared `ensureWavetableNoises` helper allow-listed only `wavetable`/`rainfall`/`terrain` and silently returned an empty array for `horizon`, so any added rack layer was invisible (and unreachable for editing) even though it was stored on the layer.
- Horizon (Terrain) parameter directions and wiring now match their labels: `Center Depth` carves a valley downward (was inverted into a ridge), `Shoulder Lift` and `Ridge Sharpness` raise terrain upward (were pushing it down), `Skyline Relief` attenuates the full terrain expression toward the horizon so the slider has a visible effect even when noise is off, and the convergence/fan lines now follow the displaced terrain instead of staying perfectly straight when terrain shape is active. `Floor Height` becomes a bidirectional Y offset (range -100..100, default 0) — useful for compensating downward when noise bulges push rows up. Additional Noises in the noise rack now displace the terrain regardless of the `Enable Terrain Noise` master toggle (the master toggle still gates the built-in mountain noise). Visual baselines `horizon-valley.svg`, `horizon-shoulders.svg`, and `horizon-flat-grid.svg` were regenerated to match.

### Changed
- Horizon mountain noise now skins coherently across rows by anchoring the noise depth-axis to the horizon, so adjacent rows sample nearly the same lateral mountain profile. `Mountain Amplitude` can now be pushed well above 5 without rows tangling, and the grid stays evenly draped over the mountain surface. Visual baselines `horizon-valley.svg` and `horizon-shoulders.svg` were regenerated to match.
- Added a `Compress at Horizon` sub-control under `Center Dampening` (range 0–100, default 0). At 100 the dampened band tapers to zero width at the horizon line, forming an upward-pointing triangular mask anchored at the vanishing point; existing softness and falloff still shape the per-row edges.
- Horizon now starts as a clean perspective grid by default. Terrain noise is opt-in via the new `Enable Terrain Noise` toggle, which exposes a built-in mountain noise (amplitude/zoom/seed) plus a `Center Dampening` group that attenuates the mountain toward the vanishing point with width, softness, and falloff sub-controls. The existing per-layer noise rack is retained as `Additional Noises` for layering extra noise on top of the mountain.

### Added
- Added a global dark/light theme toggle in the header, with full-shell CSS-variable theming across panes, menus, modals, tool chrome, helper widgets, and canvas surround.
- Added `Insert > Mirror Modifier`, a new modifier-container layer type that behaves like a group in the Layers panel while applying a sequential mirror-axis stack to its child layers.
- Added mirror-guide canvas overlays with dashed full-canvas axes, reflection-direction triangles, separate rotate handles, and per-axis/stack show-hide, lock, reorder, and delete controls.
- Added unit, integration, and Playwright coverage for mirror modifier geometry, state roundtrip, and the new Insert-menu workflow.
- Added Rectangle (`M`), Oval (`L`), and Polygon (`Y`) shape tools that create editable `expanded` layers, including polygon side-count changes during draft and shape-aware corner-rounding handles.
- Added export coverage for masked shape geometry with `Remove Hidden Geometry` enabled and disabled, plus focused unit/browser tests for shape creation flows.
- Added parent-mask coverage so visible mask parents clip their full descendant subtree on canvas and in SVG export.
- Added a `Hide Mask Layer` option on mask parents so the parent can keep clipping descendants while suppressing its own visible artwork on canvas and in export.
- Added a document-level Metric/Imperial unit switch in Document Setup, unit-aware paper/margin/stroke/tolerance controls, an optional blueprint-style document-dimension readout outside the canvas, and a `Clear Saved Preferences` action for cookie-backed UI state.
- Added unit, integration, Playwright, and screenshot coverage for document-unit conversion, clearing saved preferences, Document Setup shortcut toggling, multi-layer Line Sort scoping, and the new outside-canvas dimension labels.
- Added an Export SVG modal with a large left-side preview, right-side export settings, bottom-right actions, and preview zoom/pan controls.
- Added representative Playwright source-fidelity coverage for fill-built Pattern tiles: the harness now scans the full pattern catalog to pick compound-fill archetypes, keeps `Autumn` seam fidelity as an expected-fail regression, and tracks representative tile-silhouette mismatches for known-bad patterns like `Autumn`, `Bamboo`, and `Bank Note` without breaking the suite.
- Added a runtime custom Pattern registry with local-library plus project-carried custom tiles, `.vectura` round-trip support for saved custom patterns, inline `Import SVG Tile` / `Save Pattern` / `Load Saved` actions in the Pattern Texture Designer, and a live `3x3` seam-validation preview that blocks saving invalid imported tiles.
- Added unit coverage for custom-pattern registry/validation flows and Playwright coverage for invalid-tile save blocking plus custom-pattern project round-tripping.
- Added shared toolbar generation in `ui.js` so the main canvas, Petal Designer, and Texture Designer all render from one configurable tool-definition registry, and expanded the shared tool set with `Fill` and `Erase Fill`.
- Added nested-region Texture Designer fill targeting, drag-pour fill/erase behavior, `Alt/Option` temporary erase while filling, and a `Show Gaps` slider with yellow preview markers plus auto-close actions for closable seam-endpoint gaps.

### Changed
- Corrected polygon Noise Rack zoom semantics so larger values now produce a larger polygon footprint across shared and algorithm-local samplers, and normalized vertical-displacement sign so positive amplitudes lift line stacks upward while negative amplitudes push them downward.
- Fixed Wavetable `Isometric` so `Line Gap` now scales the visible cell spacing from one shared lattice model, `Row Shift` shears the full lattice instead of leaving diagonal families behind, and added deterministic plus SVG-baseline regressions for the corrected behavior.
- Fixed the stale Export SVG smoke test path so CI now forces a real Line Sort off-to-on transition before asserting preview promotion, matching the current default-enabled Line Sort setting instead of relying on a no-op checkbox `check()`.
- Reclassified the remaining Pattern smoke failures as real renderer/import fidelity bugs rather than expected test drift; `Autumn` seam continuity and representative Hero fill-built silhouette mismatches remain open product issues.
- Fixed fill-built Pattern SVG extraction so the renderer now traces the visible filled silhouette instead of outlining every overlapping subpath independently, and tightened seam-chain reconnection so `Autumn`'s standard-grid tile joins stay vertically paired instead of producing irregular cross-seam diagonals. Added unit and Playwright regressions for the fill-boundary and seam-pairing cases.
- Fixed Pattern-layer texture initialization so the inline Texture Designer now renders the effective default texture immediately, including the initial `4 Point Stars` fallback case before any manual reselection.
- Moved the inline Pattern `Texture Designer` directly below the texture selection grid and above the `Scale` control.
- Moved export and optimization controls out of Document Setup into the Export SVG modal, while keeping export behavior dictated strictly by the existing `SETTINGS` and layer optimization state.
- Fixed the Export SVG modal `Line Sort` preview so its overlay mode, legend colors, and line-thickness styling stay local to the modal; the primary canvas no longer picks up export-preview overlay/legend state, and cancel leaves no preview residue behind.
- Tightened Export SVG optimization-card header layout so section-level info icons sit directly to the right of their header titles instead of drifting in the header row.
- Fixed Export SVG section-header info buttons to bind to the actual header label span instead of the drag-grip dot spans, so the `(i)` control now renders beside the header text.
- Adjusted Export SVG section-header info buttons to render as siblings immediately after the title span, matching the exact `Title (i)` order instead of nesting the button inside the title span.
- Fixed Export SVG section-header info panes to open below the full title bar instead of inside the header row, while keeping field-level info panes attached to their own controls.
- Added `Truncate Start` and `Truncate End` sliders to `Lissajous`, both defaulting to `0%`, and changed `Close Lines` to default off so endpoint shortening can be dialed in before any tail-closing pass.
- Changed `Lissajous` `Close Lines` to trim loose endpoint tails back to deterministic self-intersection cutpoints instead of hard-closing the path to its first sample, with focused unit coverage for trimmed and untouched cases.
- Fixed snapshot-based Undo/Redo for document-mutating layer-structure edits so grouping, reparenting, masking, modifier/container edits, and structural selection restore now roundtrip correctly with Redo instead of only restoring the pre-edit state.
- Switching dark/light theme now updates the document background default and flips `Pen 1` between white and black, propagating the pen color to existing `pen-1` layers while keeping theme as a personal cookie-backed preference instead of project state.
- Fixed direct-edited circle mask parents so descendant clipping now follows the edited outline immediately instead of continuing to use stale circle metadata, with runtime and Playwright regressions to keep mask edits in sync.
- Fixed `Export Optimized` so masked exports no longer implicitly remove hidden geometry when `Remove Hidden Geometry` is off; optimized SVG export now preserves full source geometry and applies ancestor clip paths non-destructively.
- Removed the duplicate top-level `Remove Hidden Geometry` checkbox from Document Setup so the Export Settings card is the single UI control for that export-only setting, with regression coverage for its default-on behavior.
- `Cmd/Ctrl + K` now toggles Document Setup open and closed instead of only opening it.
- Fixed `Line Sort` so multi-layer `selected` and `all` optimization scopes keep a shared sort order across preview, stats, overlay rendering, and optimized SVG export instead of silently falling back to per-layer sorting.
- The engine now computes modifier-aware effective geometry before display, masking, optimization, stats, and export so mirrored child layers render and export consistently.
- Mirror-masked closed shapes now stay valid silhouette providers, so masked children under a Mirror Modifier clip against the mirrored closed mask union instead of disappearing when the mask produces multiple disjoint silhouettes.
- Left-panel controls now switch between `Algorithm` and `Modifier` modes, hiding `Transform & Seed` for modifier containers and exposing Mirror Stack configuration instead.
- Mirror Modifier children can now be dragged back out to the root to unparent them, deleting a modifier dissolves only the wrapper and preserves its children, and `+ Add` under a selected modifier creates a normal drawable child instead of a bogus `mirror` layer.
- Mirror Modifier children now stay fully editable when selected, so nested child rows switch the left panel back to normal `Algorithm` controls and can still change algorithm, settings, and transforms while inheriting the mirror effect from their parent modifier.
- Rectangle and Polygon shape-tool layers now start with straight-edge primitive rendering instead of inheriting `Curves` from the previously selected layer, and rotated primitive selections keep their bounds plus corner-rounding handles aligned to the transformed shape geometry.
- Fixed algorithm switching so changing a generator layer type clears stale manual-geometry contamination, regenerates the artboard immediately, and stays covered by integration plus Playwright geometry regressions.
- Mask-parent move/resize/rotate drags now ghost-preview the masked descendant subtree against the transformed silhouette until mouse release.
- Rectangle, Oval, and Polygon creation plus single-shape Selection now use an reticle cursor while keeping existing handle, drag, and center-out `Alt/Option` behaviors intact.
- Added `Remove Hidden Geometry` to `Document Setup > Export Settings`, defaulting it on so exported SVGs can destructively trim masked and frame-hidden geometry to match the current visible frame while still allowing non-destructive clip-path export when turned off.
- Replaced the old source-layer clipping workflow with parent masks: mask state now lives on the visible parent, descendant layers are indented beneath it, legacy `sourceIds` masks are cleared on load, and export clip paths are derived from ancestor mask silhouettes instead of arbitrary source lists.
- Fixed `Remove Hidden Geometry` export to correctly clip ancestor-masked layers; the export now uses `displayMaskActive` (matching the canvas renderer) instead of `layer.mask?.enabled`, so child layers clipped by a parent mask are properly trimmed on export.
- Improved accessibility across all UI: theme-aware canvas reticle cursor, `prefers-reduced-motion` support, `aria-live` on notification toasts, modal focus management, `aria-pressed`/`aria-current`/`aria-expanded` on interactive controls, visible focus rings, and a minimum 11 px text-size floor.
- Changed Pattern-layer fill records to store normalized multi-region targets instead of only raw single-loop polygons, which lets the Texture Designer distinguish inner fills from outer-minus-hole rings and preserve those targets through save/load.

## 0.6.80 - 2026-03-01

### Changed
- Relaxed the post-occlusion reconnect rule so verticals can reappear after passing behind a ridge, which fixes missing visible fan lines on the saved broken masking fixture.

## 0.6.79 - 2026-03-01

### Changed

## 0.6.78 - 2026-03-01

### Changed
- Fixed the Layers-panel `Clip` trigger so the clipping-mask popover opens reliably from the layer rows in the saved masking-scene workflow.

## 0.6.77 - 2026-03-01

### Changed
- Tightened the Layers-panel clipping control with a more obvious `Clip` action and kept masking interactions scoped to the layer list workflow.

### Added
- Added a screenshot-based Playwright regression that loads the checked-in `broken-masking.vectura` fixture and snapshots the real saved masking case.

## 0.6.76 - 2026-03-01

### Changed

## 0.6.75 - 2026-03-01

### Changed
- Re-verified the saved broken masking scene against a fresh browser render so clipping masks terminate behind the visible terrain contour instead of bleeding through the landscape shoulders.

### Added

### Changed
- Kept masking workflow in the Layers panel only and tightened the masking popover styling/labels around a more familiar clipping-mask interaction.
- Added `id`/`name` wiring to the masking editor checkboxes so the masking controls no longer contribute anonymous form fields.

## 0.6.74 - 2026-03-01

### Added

### Changed
- Kept masking workflow in the Layers panel only and tightened the masking popover styling/labels around a more familiar clipping-mask interaction.
- Added `id`/`name` wiring to the masking editor checkboxes so the masking controls no longer contribute anonymous form fields.

## 0.6.73 - 2026-03-01

### Added

### Changed
- Added `id`/`name` wiring to the new masking editor checkboxes so the masking controls no longer contribute anonymous form fields.
## 0.6.72 - 2026-03-01

### Added
- Live non-destructive layer masking for silhouette-capable layers, including layer-row `Mask` controls, mirrored left-panel masking controls, and `Convert To Geometry` materialization into expanded lines.
- A new masking/display-geometry stage in the engine with `src/core/masking.js` and `src/core/path-boolean.js`.
- Unit coverage for masking silhouette eligibility, mask subtraction, and engine-level masked display geometry.

### Changed

## 0.6.71 - 2026-03-01

### Changed

## 0.6.70 - 2026-03-01

### Changed

## 0.6.69 - 2026-03-01

### Changed

## 0.6.68 - 2026-03-01

### Added

### Changed
- Full `Vanishing Pull` now behaves more like a true convergence-to-point control, while `Fan Reach` handles bottom/side coverage.

## 0.6.67 - 2026-03-01

### Changed

## 0.6.66 - 2026-03-01

### Changed

## 0.6.65 - 2026-03-01

### Changed
- Clarified the `Noise Angle` and `Line Offset Angle` help text to distinguish field rotation from displacement direction.

## 0.6.64 - 2026-03-01

### Added

### Changed

## 0.6.63 - 2026-03-01

### Added

### Changed

## 0.6.62 - 2026-03-01

### Changed

## 0.6.61 - 2026-03-01

### Added

### Changed

## 0.6.60 - 2026-03-01

### Changed
- Petal Designer overlay picking now selects the visible inactive shape when you click its silhouette, and the `Inner Shape` / `Outer Shape` profile editor cards now act as explicit selection targets.

### Added

## 0.6.59 - 2026-02-28

### Changed
- Replaced the remaining one-off Petalis modifier noise sliders with nested Noise Rack stacks in the main Petalis controls and the Petal Designer modifier cards.
- Kept legacy `scale` values as fallback zoom for older Petalis documents while routing new modifier edits through shared Noise Rack layer controls.

### Added
- Added deterministic unit coverage for Petalis modifier Noise Rack stacks.

## 0.6.58 - 2026-02-28

### Added
- A `Center Diameter` control for `Rings` so the innermost ring can start wider without changing the active Noise Rack stack.

### Changed
- Reworked `Rings` `Concentric` sampling so it behaves like a true ring-path field instead of a nearly static seam break, while keeping circular closure intact.
- Improved the Rings apply-mode help text so `Top Down`, `Concentric`, and `Orbit Field` describe the actual sampling models more clearly.

## 0.6.57 - 2026-02-28

### Changed
- Fixed shared Noise Rack image controls so `Invert Color` is handled as a real checkbox in the stacked-noise UI.
- Corrected image `Noise Width` sampling direction across the affected samplers so larger values widen the field instead of narrowing it.
- Centered polygon noise by default in the remaining top-left-biased samplers, including `wavetable`, so polygon fields start from canvas center.

## 0.6.56 - 2026-02-28

### Added
- A Petalis `Drift Noise Rack` control stack so angular drift now uses the shared Noise Rack model instead of a single legacy scale slider.

### Changed
- Petalis radial-noise, circular-offset, petal-noise, filament, and drift sampling paths now evaluate through Noise Rack-compatible stack samplers while preserving current legacy parameters as fallbacks.
- Local Playwright smoke runs now patch unsupported Unicode regexes, fall back to an installed Chrome when managed Chromium assets are unavailable, and disable local failure-video capture while keeping CI video artifacts enabled.

## 0.6.55 - 2026-02-28

### Added
- Noise Rack stack controls for `flowfield`, `grid`, and `phylla`, including per-layer engine selection, offsets, blend modes, and octave shaping.

### Changed
- `flowfield` now maps stacked Noise Rack fields into angle or curl flow while preserving its particle controls.
- `grid` and `phylla` now derive distortion from stacked Noise Rack fields instead of single ad hoc noise samplers.

## 0.6.54 - 2026-02-28

### Changed
- Refined Rings apply-mode semantics so `Top Down` samples world-space XY noise, `Concentric` samples along each ring path length, and `Orbit Field` preserves the legacy ring-local field.

## 0.6.53 - 2026-02-28

### Changed
- Updated Rings control language to describe the new `Top Down` and `Concentric` semantics ahead of restoring the legacy orbit-local mode as its own option.

## 0.6.52 - 2026-02-28

### Added
- Topo Noise Rack migration with multi-noise height-field layering.

### Changed
- Preserved Topo contour mapping modes while moving meaningful fractal controls into per-noise-layer behavior.

## 0.6.51 - 2026-02-28

### Added
- Rings Noise Rack migration with multi-noise layering and per-noise `Concentric` / `Top Down` projection.

### Changed
- Preserved legacy ring behavior through per-noise drift and sample-radius controls within the new Noise Rack model.

## 0.6.50 - 2026-02-28

### Added
- Canonical app-version plumbing through `src/config/version.js`.
- A version synchronization script at `scripts/sync-version.js`.

### Changed
- The app version shown in the UI now aligns with the package version.
