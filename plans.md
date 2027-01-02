# Plans

This file is the **single canonical punchlist** for the repository. Every open work item lives
here, in one of four priority tiers. Update it whenever meaningful work starts, changes scope,
or completes.

## Operating Rules
- This is the only punchlist. Detailed per-task specs may live in companion docs
  (`docs/audit-remediation-todo.md` holds the executable specs for `AUD-##` items), but an item
  is open only if it appears in a tier below.
- Tiers: **Now** (highest-importance, do next) · **Next** (real bugs and lost coverage) ·
  **Later** (debt, polish, feature backlog) · **Blocked on Jay** (needs a decision — do not
  start). Move items between tiers instead of duplicating them.
- Keep the tiers, `Done`, and `Decisions` current in the same PR as the implementation.
- Record architecture-level decisions in `Decisions` so future work has a stable reference.
- **Consolidation note (2026-07-18).** `algorithm_todo.md`, `test_refinement_plan.md`,
  `docs/todo-universal-preset-system.md`, and `specs/review-2026-05/` were each validated
  against current source and deleted; every item that survived validation was folded into the
  tiers below (originals remain in git history). `docs/todo-universal-preset-system.md` was
  fully done. Of the May review specs, A4/B3/C2/S1 were verified done; the A3-C1/A5/B1-A6
  remainders are under **Later**. The unbuilt algorithm families from `algorithm_todo.md` and
  the open findings from `test_refinement_plan.md` are under **Later**.

## Now
- **DONE - Pen Paint brush tool (unit B).** Tool `pen-paint` (key B) in `src/ui/shell/pen-paint-tool.js` on the core in `src/core/pen-paint.js`; radial pen menu (W hold, right-press, touch long-press); expand dialog for generated layers. Tests: `tests/integration/pen-paint-tool.test.js`, `tests/e2e/pen-paint.spec.js`.
- **DONE (awaiting merge) - Start Page settings backup.** A Backup section in the Start Page settings popover. **Export settings…** saves `vectura-start-page-YYYY-MM-DD.json` (`{format:'vectura-start-page', version:1, app, exportedAt, startPage}`) with the non-default prefs: cover word, style, typeface and size, colorway, plates options, animation and hover effect, launch options, name and practice line. No works, recents or plate images. **Import settings…** validates and sanitizes (unknown keys skipped, out-of-range values reset, newer versions refused, 256 KB cap), replaces the settings, turns on preference saving if it was off, and shows a toast with Undo. Cover art picks for works not on this device fall back to automatic art.
- **DONE (2026-12-06) - Noise Torus folded into Topoform (E4 U4).** The generator, its defaults, controls, icon, Field Guide row and five presets are removed. The presets are now `topoform-noise-torus-*` (Ring Lines + Noise Displace, Lobes, Transform, ring Twist). `Vectura.LegacyMigrations.noiseTorusToTopoform` is the one mapping; engine format 5 to 6 rewrites old `noiseTorus` layers with it, and saved user presets and preset bundles fold into Topoform. Fixtures in `tests/fixtures/noise-torus-legacy/` and `tests/helpers/ring-distance.js` (chamfer metric) guard the match. Open: Cross Rings with Parallel Rings as the main family cannot map exactly (Topoform draws twice as many tube rings as loops); the back rings of a Show preset draw dashed.
- **DONE (w5) - Noise stack control relevance.** Blend (first enabled noise), Tile Mode / Tile Padding (tile algorithms and Image only) and the per-type keys (seed, pattern scale, warp, cells, steps) are hidden where they cannot change the output, in every algorithm stack, the Noise displace rack and the Petalis modifier rack (`NoiseRelevance.controlRelevant`; drift test against the sampler). Follow-up: Freq now shows for Image (labelled "Scale"); Octaves / Lacunarity / Gain were already shown for Fractal in the Flowfield, Grid, Phylla and Petalis-drift racks and the drift test proves every sampler reads them. Still hidden by design: Octaves / Lacunarity / Gain on non-Fractal types in the Wave and Topo lists (`HIDDEN_BY_DESIGN`). Decision for Jay: show or keep hiding those.
- **DONE (v1.5.82) - Start Page cover typefaces.** The Typeface setting reaches the cover letters (the `[data-ui-skin] button` font rule beat `:where(.sp) button`, so every face drew Space Grotesk). 26 grouped faces; web faces come from the Type tool's fontsource catalog and load on demand (`START_PAGE.coverFontUrl`). Guarded by `tests/e2e/start-page-cover-typeface.spec.js`.
- **DONE (v1.5.81) - Squiggle Spiral merged into Spiral (consolidation study).** Spiral gained Line Spacing, Arc Length sampling, a Shape section (Circle, Square, Rose, Aspect, Rotation, Extent, Center) and a Squiggle section on a new shared path carrier (`src/core/path-carrier.js`; `applyCarrier`, `planCarrier`). The squiggleSpiral layer type, defaults, controls, icon, description and `squiggle-spiral.js` are gone. Format 6 converts old layers (`SpiralMigrations.migrateSquiggleLayers`); saved user presets and bundle imports move to Spiral (`moveLegacyUserPresets`); the seven presets are Spiral presets in the "Squiggle Spiral" group. Wobble is dropped (Rose Zigzag differs by ~0.3 mm). Fixture and comparator: `tests/fixtures/squiggle-spiral-legacy.json`, `tests/helpers/path-similarity.js`.
- **DONE - Local test queue throughput.** Two lanes (heavy and short) in `scripts/test-queue.js`; local policy is focused files, whole suites run in CI.
- **DONE (v1.5.79) - Shared noise stack sampler (consolidation study 5.6).** `NoiseRack.createStackSampler` (and the one-shot `sampleStack`) is the one per-layer stack loop: drop disabled layers, project (rotate / shift / zoom / evaluate, per-algorithm `project` hook), scale by amplitude, blend (first-layer blend no-op, optional base value). All 21 hand-copied consumers use it: Topo, Spiral, Rings, Rainfall, Moire, Horizon, Terrain, Wavetable, Raster Plane, Flowfield, Grid, Phylla, Cellular Mosaic, Differential Growth, Isometric Voxel Field, Noise Torus, Radial Rays, Scale Tessellation, Truchet, Petalis (drift + filaments) and ImageNoiseField. Pure refactor: `noise-stack-sampler-parity-{a,b}` fixtures recorded before the move match. **Not moved:** SVG Distort and `NoiseRack.displacePaths` (2D x/y displacement; SVG Distort stays the parity oracle). Unblocks 5.2 (Spiral) and 5.4 (Topo).
- **DONE - Isometric Voxel Field Turn Field, canvas dials and own fill spacing.** `fieldTurn` (0/90/180/270) turns the occupancy about the vertical axis after build and the floating filter; the light stays a screen bearing. `src/render/iso-voxel-overlays.js` draws a turn dial (lower-left) and a light dial (lower-right) for one selected Iso Voxel layer (wraps `Vectura.EffectOverlays`; one undo per gesture, Esc cancels). Per-group `<group>LibSpacing` (null = follow Hatch Spacing). Tests: `iso-voxel-turn-spacing`, `iso-voxel-overlays-math`, e2e `iso-voxel-dials`.
- **DONE - Isometric Voxel Field fill style controls.** Each face group with a library Fill Style shows that style's own controls (Dots: shape, pattern, size, jitter; Wave: amplitude, smoothing, frequency; and so on), driven by `FILL_CAPS` + `VARIANT_CONTROLS`. Keys `<group><RecordKey>` with defaults in `src/config/iso-voxel-fills.js`. Fills A styles added to the list. Tests: `tests/unit/iso-voxel-fill-params.test.js`, `tests/integration/iso-voxel-fill-style-controls.test.js`.
- **DONE - Isometric Voxel Field haloed depth breaks.** Edges between two visible triangles are classified fold (faces meet in 3D) or depth break (a nearer roof abuts a farther surface on the same view rays). The far surface keeps a `haloGap` mm strip (default 0.8, 0 = off) free of base hatch, shadow hatch, library fills and silhouette edge ends. Test: `tests/unit/iso-voxel-depth-break.test.js`.
- **DONE (w5 team C) - Isometric Voxel Field shading.** Exact visibility, edges and cast shadows on the iso triangle lattice; one shadow treatment; Allow Floating Blocks (default off); Light Direction is a screen bearing and Light Height a protractor dial; per-face spacing, cross-hatch and shared-library fill style. Notes: `docs/runs/teamC-iso-voxel.md`.
- **DONE (2026-12-03) - Curve Shape generator removed.** Algorithm, defaults, controls, presets, icons, Field Guide entry and the Star, Heart and Rose Shape-flyout tools are gone. `Vectura.REMOVED_LAYER_TYPES` lets `importState` skip such layers in old files; the file loader names them in a warning.
- **DONE (v1.5.78) - Parameter info buttons.** Every algorithm parameter has an "i" button with short copy (`src/config/param-info/`), about 290 illustrated before and after tooltips, a coverage script (`npm run param-info:coverage`) and a 100% gate test. Falloff blocks, Text panel number fields and the Petal Designer window got their buttons. Open gaps are under **Next > Parameter info follow-ups**.
- **DONE (v1.5.77) - Feature punchlist wave 4.** Eleven feature lanes and four fix lanes merged: effects (Kaleidoscope, Sculpt), image-a (painted regions, Paper Tone), image-b (Reaction texture, Weave wave shapes and spiral), image-c (Depth Contours, Dither Marks), image-d (Flow direction fields, Superformula Marks), heatmap (ink build-up heat map), output-a (resumable plots, Dry run, Plot log), output-b (per-pen speed, Alignment Test Sheet), presentation (Gallery as editable copies, Generator Field Guide), lettering (Textura, Blackletter, Rotunda nib faces), scene3d (shared hatch fill law), creative-params (155 new controls and 39 presets on 17 generators; Curve Shape repeat engine), control-audit (Live hint, Curves redraw, numeric selects, seed range, Petal band, control sweep test), fix-add-noise and fix-preset-switch. Lane notes: `docs/punchlist-w4/`; hardening ideas PRH-183 to PRH-193. Deferred (low priority): seed sweeps and contact sheets, soft cloth drape, spin art, sketch and paint, 3D-printer pen-holder export, paint supply simulation, AR preview. Open gaps are under **Next > Wave 4 follow-ups**.
- **DONE (v1.5.76) - Feature punchlist wave 3.** Twenty lanes plus three side lanes merged: effects-a (Line style, Ribbon), effects-b (Follow path, Duplicator), gen-a (Reaction Diffusion, Noise Torus), gen-b (Plants & L-Systems), gen-c (Code layer), gen-d (Isometric Voxel Field), gen-e (Conformal Grid, Moire Perspective Tunnel), image-a (ink separation, residual style stack), image-b (Point network, Halftone gradient), image-c (Tone Tiles, Contour Portrait, Tick Hatch), fills-a (Fade, eight 2D fills, movable centre, shared lattice), fills-b (Tone from fill color, Flow lines, Triangles, Honeycomb, Dashes, Layered flow hatch), scene3d (sheets, Legend, reading maps), ink-a (pen-coverage compensation, opacity along stroke), ink-b (gradient paper), output-a (drying schedule, Plot Preparation), output-b (HP-GL, EBB driver), presentation (Mockup Studio), workflow (stroke selection, Separate to new layer) and lettering (Broad Nib); side lanes effect-icons (picker drawings; the integrator added drawings for Line style, Ribbon, Follow path and Duplicator), text-jitter (fill engine keeps the larger loop) and start-algo (Start from algorithm). CI fix: Expand layer runs the display pass once (O(N^2) to O(N); `docs/ci-fix-w3.md`) and Guided fill gets the coverage budget. Lane notes: `docs/punchlist-w3/`; hardening ideas PRH-160 to PRH-182. Open gaps are under **Next > Wave 3 follow-ups**.
- **DONE (v1.5.69) - One mirror per effect, Noise field, falloff rotation.** A Mirror effect holds one mirror; multi-axis Mirror effects split into one effect per axis on load, paste and move (`Effects.splitMirrorEffects`, called from `normalizeList` and `effects-ops`); legacy pre-v3 Mirror groups keep their axis list. Expand on Line + Radial joins one more pair than the old single effect (pinned in `effects-mirror-split.test.js`). Noise displace rack framed as "Noise field" with "Combine with another noise"; Blend hidden where it is a no-op (`effectiveBlendOnly`). Falloff `rotation` for edges / vertical / band / noise (`Falloff.rotatedFrame`), `DialSlider` row and rotate handles in `effect-overlays.js`. **Not done:** Wavetable dampening (1D `axisFn`) and Horizon falloffs do not rotate; SVG Distort could be retired in favour of Noise displace once Noise displace gets a `noiseTarget` (outlines / fills) option.
- **DONE (v1.5.68) - Feature punchlist wave 2.** Nineteen lanes merged: effects-a (Shatter, Split, Warp, Lens), effects-b (Roughen, Line filter, Image overlay), gen-a (Truchet Tiles, Aperiodic Tiles), gen-b (Differential Growth, Cellular Mosaic), gen-c (Marbling, Radial Rays), gen-d (Scale Tessellation, Wavetable envelope pack), image-a (Continuous Line, Burin, Spiral, Radial, Truchet, Hilbert), image-b (Flow fields, Topography), image-c (Smart Trace), image-d (Wandering Pen, Letter Mosaic, Worm Stipple), image-e (Weave ribbon and bars, Dotscreen Glyph Mode), fills (Guided fill, pen-down, index contours), scene3d (hatch, light-occlusion and level-hatching passes, Echo, Jitter), ink-a (ink sets, Optical mix), ink-b (pen catalog, brand papers), output (Device Output wizard), presentation (Snapshot Sequence), workflow (Freehand, parametric shapes, JSON import, Link File, starting card) and lettering (JSON fonts, box drawing, accents, Signature). Lane notes: `docs/punchlist-w2/`. Integration fixes: freehand prefs kept out of document SETTINGS, Cellular Mosaic Noise Rack always shown, wavetable dropout and jitter routed through the Noise Rack evaluator. **Deferred gaps:** Scene 3D form-following engraving, halos and horizon profiles are not built; Marbling has no canvas gesture mode; Smart trace has no click-to-prune; Flow has no hand-drawn guide curves; gradient paper is not built; several heavy styles (Continuous Line, Differential Growth, Wandering Pen, Worm Stipple) still run on the main thread with point budgets, not in a worker; test-shard weights were measured locally and are to be refreshed from CI. Next: wave 3.
- **DONE (v1.5.67) - December 1 punchlist.** Expand effects splits algorithms; expand with effects keeps live group effects in the source frame (`fxFrame`); Effects row actions; mirror rotate handles on the page; new layers open on Algorithm; tutorial placement and copy; larger menu glyphs and row icons; Pen / Paper scroll; auto-colorization stale-config fix; metallic playback sheen.
- **DONE (v1.5.66) - Wave 1 touch nightly fixes.** Scene 3D pass rows give the name its own 44 px row on coarse pointers, the touch roster lists the five wave 1 generators, and `scripts/test-shard-weights.json` is refreshed from the wave 1 push run 46476346807.
- **DONE (v1.5.64) - Layer hint and touch drag hardening.** `.l6-hint` pulses 3 times (was infinite; WebKit repaint cost) and the fx drag / long-press touch specs run on the frozen page clock on top of #208.
- **DONE (v1.5.62) - Coverage-only timing flakes.** The Send to Plotter dense-document and receive-shadow map timing budgets moved, unchanged, to `tests/perf` (uninstrumented), following #190; behaviour assertions stay in the unit and integration files.
- **DONE (v1.5.61) - Touch nightly fixes, round 3.** The last red nightly tests on WebKit iPhone landscape: the effect-badge drag helper breaks away in one move and waits in-page for the edge auto-scroll, tall menus scroll programmatically on WebKit, the Scene 3D caret spec waits for the panel's scroll restore, and the drawn-geometry unit test pins its layer seed.
- **DONE (v1.5.60) - Touch nightly fixes, round 2.** Slider label long-press no longer hits the modified dot, the Change type picker shows its first card on a short phone, the Generator pane keeps the sticky tabs clear when scrolling, Fill angle chip and legacy Mirror Convert keep 44 px, effect and journey specs match the Effect menu and a one-row layer list, and "names and actions fit" is split for WebKit.
- **DONE (v1.5.59) - Layer Effects touch fixes (nightly touch-e2e).** Scale effects checkbox and paired / dial slider tracks reach 44 px on touch, Escape closes a row menu opened on a 3D scene child, `aria-expanded` lands on the live ⋯ button, long-press keeps its compat-click blocker after the list rebuilds, and the ⋯ reachability spec is split in four. Header Insert menu and scene-row / Camera Reset targets ride on PR #197. Short landscape phones show the top-level menu in two columns so Help stays on screen.
- **DONE (v1.5.58) - Feature punchlist wave 0.** Plan: the "Proposed features for Vectura" artifact (parallel implementation plan, checked against the repo on 2026-11-29). Landed: `FieldMap`, `ToneMap`/`ToneStyles` (hatch reference style with work caps), `ParamSchema`, `PreviewScheduler` (`docs/foundation-interfaces.md`), and PRH-130 closed for v2 scenes (panel reason lifted). Next: wave 1 (Effects builds on the merged Layer Effects; Ink and paper after the paper and pen-model work).
- **DONE (v1.5.65) - Feature punchlist wave 1.** Twelve lanes merged: foundation affordances (Live/Generate for heavy algorithms, reset arrows, seed-relevance notice, draft/refine chip), gen-a (Stitch, Moire Curtain), gen-b (Squiggle Spiral, Wave Interference; sources are controls, on-canvas dragging is a follow-up), image-a (Image Trace with a tonal-mask style stack and 1.45x pen spacing clamp), image-b (Flow, Dots, Stipple, Scribble tone styles), fills (influence maps and the Paint influence brush, consumed by Flowfield), effects (Vortex, Polar wrap, Dash chop, Mirror N-fold), lettering (eight single-stroke faces, synthetic bold/italic, monospace, vertical align), scene3d (pass stack and style presets), output (acceleration-aware estimate and plot simulation), palette (command palette, Shift+Cmd/Ctrl+P) recovery (IndexedDB autosave, safe Save) and save (Save writes over the opened file and Save As in Chrome/Edge; Save As hidden where the browser cannot save in place). **Held:** the Ink and paper lane waits on the paper and pen-model work. Lane notes: `docs/punchlist-w1/`; hardening ideas PRH-147 to PRH-159. Deferred gaps worth tracking: the influence `size` channel has no consumer yet; the palette has no touch entry point and skips the hidden Effect menu; Scene 3D pass families cannot yet split primary and crossing hatch (needs generator tagging, wave 2 level hatching); Live state is session-only. Next: wave 2.
- **DONE (v1.5.57) - Touch fixes after the Scene 3D review.** Scene row More button back to 44 px on touch, Camera Reset view 44 px, Insert menu two columns on a short landscape phone, and two stale touch-target cases updated (Output tab removed, add-light counts light layers).
- **DONE (v1.5.45) - Dev dependency refresh.** Dependabot #175/#176/#177/#180 consolidated into one PR: vitest + coverage-v8 5.1 together, jsdom 31 (tests follow its spec-correct CSS serialization and hidden-subtree focus rules), Playwright 1.65.1 with the CI image pin.
- **IN PROGRESS - Send to Plotter (branch `feat/plotter-docs`, not merged).** Streams the document to a UUNATEK 3.0 plotter over Web Serial (spec: `docs/plotter-send-spec.md`; guide: `docs/plotter-send.md`). Docs, README group, Help Guide entry and shortcut rows landed; hardware verification of the Axis check, Pen height and Scale check wizards on a real machine is still open, as is the EBB / AxiDraw driver (registry slot only).
- **DONE (v1.5.43, PR "Scene3D: surface-locked fills stay wrapped, Etf Kang wrap origin, smooth carved hatching") - Scene3D follow-ups U1-U9 and Wave D.** Maze / Voronoi / Turing Stripe are Level S at rest (A32-A35, torus with ground shadow included), prewarm + coarse-LOD drag, Etf Kang object-locked rings with the Wrap origin pad, carved dimple / hole hatching on analytic curves with per-face tone, pen-law drag previews (A26-A29), multi-object gizmo, raised-ground occlusion. Taper dropped by the owner; `voronoi-closed` rejected.
- **DONE (v1.5.30) - Touch fix for the Shading row.** Slider rows with an info button use the two-line touch layout, so the Shading slider keeps a 44 px track and Threshold 1 keeps its full hit area (nightly touch target audit, webkit and chromium touch projects).
- **DONE (v1.5.29, branch `feat/light-realism`, ships as PR "Scene3D light realism") - Scene3D light realism.** Realistic light (tone model v2, A16-A22a) driving surface-locked and pose fills alike, darker dark end (owner "go darker") and an even Duty Cycle dark end, Shading slider (A23), light panel front/behind readout and Shading info note, per-pose speed-up (H4), ground Height (Y) with on-canvas handles and floor-following locked shadows (A24), lit / two-sided plane fixes (A25), object Scale X/Y/Z rows with ratio-keeping uniform Scale, ink-less boolean operand gizmo, Takes shadow toggles for objects and the ground with Cast Off honoured object-to-object, combined-shape (boolean group) move / rotate / scale, and monolith-to-tree expansion keeping ground size and height. See CHANGELOG (Scene3D light realism) and `docs/surface-lock-contract.md`.
  - **Open - Duty Cycle per-pose speed.** sceneFrame measures 61-78 ms against a 12 ms budget (gate 60 ms); the perf case in `tests/perf/scene3d-surface-lock-pose.test.js` was removed, not loosened, and stays ungated until this pass (owner decision). Sphere (18.7 ms) and two objects (~46 ms) also miss their 8 / 16 ms targets; remaining cost is the per-vertex prepass, occluder clip and emit.
  - **DONE in v1.5.43 except Tapered Ends (dropped by the owner)** - **Wave D fill styles did not follow the light:** Weight Modulated, Tapered Ends, Pen Interleave / Reserve / Cross, ampSpacing, etfKang, turingStripe, voronoiWeb and mazeFill.
  - **DONE in v1.5.43** - **directional-light sun handle** does not rotate under Scene Rotation.
  - **DONE in v1.5.43** - **a raised ground does not occlude** object parts below it (they still draw, and cast no shadow).
  - **Open - `V2_DUTY_SEP` test margin** is narrow (the Duty Cycle even-fill witness has little headroom); widen or re-derive it before the constant is touched.
  - **Open - multi-select** shows only the corner resize box, no 3-axis gizmo.
  - **Open - carved curved booleans draw little fill** (pre-existing, also on main): a settled box-minus-sphere draws 0-8 fill paths on the carved body where a plain rotated box draws ~120. The curved-carve fill path needs work.
- **DONE (branch `feat/surface-lock`, not merged) - surface-locked Scene3D fills.** Decisions: Q1-Q5 and rollout option C (new objects lock fills to the surface; `markSpace: 'pose'` keeps today's look; saved files and presets render byte-identically through the SCENE_VERSION 6 migration; pose goldens unchanged). Shipped: Level S whole-scene frame, Level F per fill, worker bake with the previous ink held, the Lock marks to surface control with reasons, the faceted baker (box, plane, polyhedron) and the fixed-pitch laws, locked ground shadow. Measured in the app: drag frame about 10 ms (Mezzotint) and 12 ms (Hatch); whole-scene generate about 8-15 ms (was about 150-230 ms). Contract: `docs/surface-lock-contract.md`. Open items are logged as PRH-129 to PRH-135. Next steps: W2-B3 live scale preview (PRH-131), W3-C receive shadow on objects (PRH-130), the region-ruled mezzo bake (PRH-129), then the remaining laws and primitives (PRH-132, PRH-133).
- **DONE (branch `feat/plates-dev-mode`, merge into `feat/start-page`) - Developer Mode edits the Start Page example plates.** Reuses the existing Document Setup Developer mode switch (`SETTINGS.devMode`, `Vectura.DevMode`); "Edit Start Page plates…" button there opens `startPage.show({ editPlates: true })`; draft in localStorage; Export defaults write-back to the marker-delimited `EXAMPLE_PLATES` region. Follow-ups: pre-rendered thumbnails still come from `npm run start-page:picks`; framing/motion/description are not part of the example config. Colors followed in v1.4.48 (optional `colors` field).
- **DONE (branch `feat/layer-effects`, not merged) - Layer Effects.** Non-destructive per-layer and per-group effects (Ripple, Noise displace, Jitter, Twist, Taper, Clip, Mirror), the Effects tab, Layers fx badge, Effect menu, context menus and layer clipboard, Mirror as an effect with migration, and format v3. Details under Done and Decisions; follow-ups under Next. Owner confirmation items: D2 (Mirror strength and falloff stay per axis), D3 (fills are not re-poured) and D7 (no effects on 3D Scenes in v1). The orchestrator does the single version bump at merge.
- **IN PROGRESS - Start Page (owner-approved handoff, branch `feat/start-page`, not merged).** Phases: **P0 DONE** (launch page over the editor with the New / Open / Resume / Recent rail, paper chips, return paths, recent files in IndexedDB, Open Recent with ⌥⌘1–8 and Clear Recent with Undo, launch toggle in Document Setup with cookie auto-enable). **P1 DONE** (cover in three styles, Settings with name and practice line, word picker, click-to-edit identity, page-wide color schemes with Randomize, colophon strip and header toggles, Still with cookie auto-enable, tinted thumbnails, crisp art canvas, IndexedDB studio picks, ExportSvgBuilder extraction with byte-identical output). **P2 DONE** (plates: 16 layouts on a 32-colorway palette with the rhythm, Show dropdown, plate editor with manual and special-fill colors and contrast warnings, Arrange with keyboard moves, Use as cover, Colorways fan, open-in-colors-shown as "<name> (colorway)", IndexedDB persistence). **P3 DONE** (animate-in styles and hover effects in Settings and the plate editor, Still and reduced motion stopping everything, live 3D band and Plate 4, Studio picks, Community with Notify). **P4 IN PROGRESS** (documentation pass, help guide and shortcut list check, and hardening follow-ups logged as PRH-119 to PRH-126); its scope is in the owner-approved handoff, not in this file. Documented in README (UI & Workflow), CHANGELOG (Unreleased) and Decisions (2026-10-30). Follow-ups merged in v1.4.42: five example plates on first run, a System state on the theme selector, and the launch-flicker fix (boot guard, outline-first letter draw-in); see CHANGELOG (Unreleased).
- **IN PROGRESS - touch remediation (TUX-001 to TUX-062, branch `touch/integration`, not merged).** All requirements are done in simulation on 11 Chromium and WebKit touch projects (target audit: 0 targets under 44 px on 9 baseline projects). Batch G landed (finger pick, canvas hold with Select All, outside-press menu dismissal, phone shape context bar). Remaining follow-ups:
  - Run the real-device checklist (`docs/touch-audit/device-checklist.md`, DEV-01 to DEV-57; results log is empty). The README may claim the touch release label only when every row is `pass` or `deferred-by-Jay`.
  - Seed the `linux` section of `tests/e2e/touch/target-baseline.json`: after merge, run `gh workflow run test.yml --ref main`, then commit the `target-baseline.json` from the `touch-audit-measured` artifact (steps in `docs/testing.md`, TUX-058). Until then linux audit cells are record-only. The same manual run measures `tests/e2e/touch/journey-status.linux.json` (TUX-059 linux journey ledger); triage and commit it. Until then linux journey cells are record-only.
  - PR CI runs only a touch smoke (`e2e-smoke`); the full touch roster runs nightly in `touch-e2e-nightly` (21 per-project legs, v1.4.20). Check its first runs after merge.
  - Stopped clauses: TUX-034 req 10 Paste (the app has no copy command); TUX-010 req 6 direct Document Setup entry on phones (Q5 keeps every top-level menu behind one hamburger).
  - Jay's calls: default the All Tools drawer to list view on touch (TUX-015); a View-menu "Reset toolbar position" entry (TUX-016).
  - Debt: one add-layer drill-down shared by the Layers panel and the context bar (TUX-035); `Renderer.setTool(tool, {temporary})` keeps a pen draft (PRH-300); log in `docs/pre-release-hardening-log.md`: move algorithm generation off the main thread (TUX-056) and a compact `images` payload in `.vectura` (TUX-055).
  - The audit baseline can only get lower. A raise needs a `TUX-WAIVER` line (`tests/unit/touch-baseline-waiver.test.js`).
- **IN REVIEW — touch nightly green on hosted Linux (branch `fix/touch-nightly-linux`, v1.4.20, not pushed).** The 139 red cells of runs 39161828852 and 39127235973 are fixed: the canvas long-press yields to a started drag (C1, product), timer-dependent touch tests run on a frozen page clock (B1), targets-* sweeps run in one `page.evaluate` and fullyParallel (B2), font-independent touch layout and the iOS value-editor commit (B3/B4, product), a settled Petal Designer canvas (B5, product). The nightly runs in 21 per-project legs (target ≤ 25 min each, `--max-failures=20`). Next: `gh workflow run test.yml --ref fix/touch-nightly-linux` (Jay), then commit the linux audit baseline and journey ledger from `touch-audit-measured`, and re-size the legs from the measured wall times. Follow-ups: PRH-038, PRH-039.
- **IN REVIEW — test and CI overhaul (branch `ci/test-overhaul`, v1.4.18, not pushed).** One required check `ci-ok`; PRs run 8 uninstrumented Vitest shards + strict merge, 4 `e2e-smoke` legs, perf, routed Scene3D audits and the touch-waiver job; coverage ratchet (12 shards) on every main push; nightly touch roster, touch audit and linux pixel snapshots; red-main and flaky-main issues; release gated on `ci-ok` with a zip smoke. Test portfolio pruned with mutation proofs (R-26..R-33); new canaries: preset corpus, legacy-file corpus, SVG goldens for 11 algorithms, browser boot canary, Scene3D golden corpus. PR wall time projected about 6 min (from about 17 min); not yet measured on hosted runners. Plan: `docs/archive/2026-10-test-ci-review.md`. Push-gated follow-ups (branch protection, seed the nightly, confirm x64 goldens and linux pixels, refresh weights, R-32 touch trim, worker-aware packing): `docs/testing.md` → "Push-Gated Follow-Ups". Defects the canaries found: **Next** → "Canary findings".
- **DONE — sub-10-minute PR validation (PR #100, 2026-10-16, v1.4.14).** 16 blob-weighted coverage shards and split heavy files; the full required-check graph measured under 10 minutes on hosted PR runs (numbers in PR #100). Follow-ups: refresh shard weights when heavy files change. (Superseded by the October 2026 overhaul: PR Vitest shards may be re-run on their own.)
- **DONE — test performance guidance (2026-10-16).** New durable ledger `docs/test-performance-lessons.md` plus short budget bullets in `CLAUDE.md`, `AGENTS.md` and `docs/testing.md`, so the PR #97/#99/#100 savings hold.
- **DONE (merged as PR #99) — approved render-test reductions (2026-10-15).** The independently reviewed cuts are implemented and local certification passed: strict 763-file/57-skip coverage, 16 lifecycle tests, 68 browser tests plus 15 configured skips, and 13 uninstrumented performance tests. The refreshed profile-derived weights balance a fresh 763-file plan 381/382. Exact-SHA hosted PR checks and review remain before publication. Accepted losses and measured evidence: `docs/archive/render-test-reductions.md`.
- **DONE — phase-two full PR validation acceleration (2026-10-14, PR #97).** Merged as 1050bc01 after independent review; main run 38601029835 passed strict 765-file/57-skip inventory and unchanged ratchets. Coverage graph took 52m59s; all required checks 53m32s; allocated coverage subtree 92m59s versus 101m23s unsharded baseline. Cross-SHA equivalent-application comparison, not a controlled benchmark. Routing remains shadow-only. See `docs/archive/test-suite-phase2.md`.
- **DONE — first-phase test-suite acceleration (2026-10-11, PR #90).** Focused isolated runtimes, exhaustive-proof separation, bounded feedback and fail-closed shadow routing merged. Completed PR run38282702522 passed full-scope coverage (8,863 tests;57 existing skips) and all required checks on `ae1de017`; coverage still took96m32s. Shadow routing is not promoted and hosted latency targets remain unmet; phase two above owns further acceleration.
- **DONE — shared local test queue (2026-10-04, branch `chore/test-queue`).** All heavy
  `npm run test:*` scripts route through `scripts/test-queue.js` (machine-wide lock, FIFO
  waiters, PID + start-time identity, safe stale recovery, subprocess-tree cleanup, nested
  pass-through, CI bypass). Covered by `tests/unit/test-queue.test.js`. Follow-up idea, not
  built: a PreToolUse hook that blocks direct `npx vitest` / `npx playwright test` in agent Bash
  calls.
- **DONE — 3D Scene ground size controls (2026-10-02, branch `3d-scene/ground-scale`).** Ground
  leaf + legacy inspector gain Width (X) / Depth (Z) log sliders, proportion lock, Reset, and
  Fill frame (`Scene.groundCoverScale`). Ground quad is near-plane and artboard clipped in
  world space. No Y control (flat plane; Jay's call).
- **DONE — dependency PR consolidation (2026-09-20).** Keep Vitest and
  `@vitest/coverage-v8` paired at 4.1.8 on the Node 20 toolchain; the separate Dependabot PRs
  could not install independently, and Vitest 5 requires Node 22.12+.
  jsdom 30 likewise requires Node 22.22+ (PR #80 closed 2026-09-28). `.github/dependabot.yml` ignores
  jsdom ≥30 and Vitest/coverage-v8 ≥5 until CI moves to Node 22; jsdom 29.x is the last Node-20 major.
- **3D fill audit round 4 — post-merge queue (2026-09-18, integration branch
  `3d-scene/integrate-r4`, v1.4.3, NOT pushed and `main` NOT fast-forwarded pending merge
  review).** Round 3's queue above is superseded — the round-3 items it carried forward are now
  resolved or re-filed below. Round 4 merged two lanes (`border-4`: W-32r4 + W-32r4b + W-32r4c;
  `fill-audit-a4`: T3b, W-36e, F1-count, T2-5, T3c, T2-6 — see
  `docs/3d-audit/lane-reports/MERGE-impl-r4.md` for the full unit list, the twelve re-derived
  `scene3d-mktick-wedge.test.js` goldens, and test counts). Open items carried forward:
  1. **Jay's decisions 10 and 11-amended** (see `Blocked on Jay`) — decisions 9-amendment and 12
     are now DECIDED and shipped (W-32 Rank 4; T3b/T3c). Neither open decision is pre-empted by
     this merge; each Changed/Known-limitations line in this release's CHANGELOG entry states the
     consequence and leaves the choice open.
  2. **T2-5 clause (b)** — the `L0` 1.16 → 1.05 seam-overlap trade, measured but not shipped;
     Jay's ruling owed.
  3. **T2-6's residual gap** — narrower, not closed; judged by eye, not settled by this release.
  4. **T2-4** — unscheduled follow-up, not yet scoped. (F1-count and W-36e, previously listed
     alongside it, landed this round.)
  5. **W-39 — `tests/unit/scene3d-slice-end-overlap.test.js`'s vacuous `git show HEAD:` leg**
     (merge checklist item 23; assigned at the round-4 merge, item R4-4a — third round unowned)
     — replace with an absent-key/equality oracle plus a mutation proof, or pin a fixed historical
     sha the way `scene3d-hlr-spatial-index-identity.test.js` does. Tests-only, not touched at
     merge.
  6. **`MK_BAND_ONSET_D` re-derivation** — T3c's reviewer measured the true dash-length cliff at
     d ≈ 32, not the shipped constant's 35; a follow-up should re-derive the constant rather than
     leave the two diverging.
  7. **The refined silhouette border's torus exclusion** (W-32 Rank 4) — the torus keeps the
     previous mesh-chord outline; a non-convex-silhouette refinement is a separate mechanism and
     unscheduled.
  8. **`tests/unit/text-fill-watertight.test.js`** (merge checklist item 25) — re-classified at
     the round-3 merge: **68/68 GREEN on both unmodified `main` and the merged tree.** The file's
     own header comment ("EXPECTED TO FAIL until the composite fills are fixed") is stale
     documentation, not a live failing assertion — no W-id needed; the comment should be updated
     or removed by whoever next touches that file.
  9. **Filed follow-ups still open from round 2:** the **"3D Scene" tab in the in-app Help
     Guide** (`src/ui/modals/help-shortcuts.js` still has no 3D section at all — no control or
     shortcut changed this round, so nothing new is owed, but the standing gap remains); and
     W-35 review item (a) (coarse monotonic run-count tripwire, still unwritable honestly until
     the W-27c-0a crowd-cull confound is resolved).
  10. **Merge-interaction findings from round 4's reconciliation, not fixed inside the merge**
      (full numbers in `MERGE-impl-r4.md` §3): **(a)** `scene3d-mkdashramp-discrete.test.js` and
      `scene3d-mkdashramp-single-pass.test.js` each carry one T4b-fixture ink assertion
      (`toBeCloseTo(1501.0636578167772, 3)`) that now reads 1501.267 (Δ 0.203 mm, ~0.014%) once
      border-4's silhouette refinement reaches that sphere fixture — a real, small, measured
      cross-lane ink delta, left red rather than re-pinned without a dedicated unit's proof.
      **(b)** `scene3d-mktick-gap-fill.test.js`'s "SEMANTIC PRE reconstruction proof" self-test
      compares the CURRENT tree against a `git archive` export of base sha `75777240`; that
      premise breaks once `scene3d.js`'s edge pass (border-4) also differs between the two trees,
      independent of the tick mechanism the test exists to check — the actual A1/A1b bars and
      O-C2 census (this file's real oracle) are unaffected and green. Both need a follow-up W-id
      to either patch the reconstruction's base-sha export to include the edge-pass change too,
      or narrow the comparison to the tick-affected geometry only.
- **3D fill audit — per-lane resume order (2026-09-06, after the local merge into
  `3d-scene/integrate`).** No item below is auto-started; each needs a fresh worktree off the
  merged integration branch (or main, once fast-forwarded). Per lane:
  - **fill-audit-a:** T1b (plot safety) → **W-31 → W-32 → W-33** (user-reported, outrank T2) →
    F1-placement (Prototype B, ruled) → T2 → T3 → T4 (needs Jay's W-06 call, see Blocked on Jay).
  - **fill-collapse:** **U5b** (fold-caveat visibility, was carried past the merge rather than
    blocking it) → W-30b (wires W-30's shadow-footprint projector to a real call site — until this
    lands, W-30 changes nothing a user can see) → U6 (needs Jay's penStipple call, see Blocked on
    Jay) → U7 → U8 → U9.
  - **fill-audit-d:** W-27c-0a iter-4 (re-scope the crowding cull to saddle/pole, land the four
    disclosed floors) → **W-34 → W-35** (user-reported; W-35 is cross-lane, touches params.js +
    context-bar.js) → W-27c-0a-2 (the residual blob-width defect needs a different mechanism than
    the crowding cull).
  - **fill-audit:** W-15c design D (the graded/gradient case is still Density-blind).
  - **handoff-c:** U9 (rebases onto W-30, gated on the U1→U8 collapse chain) → W-30-adjacent
    follow-ups.
  - **unscheduled:** F1-amp, W-07b, W-10d-2/-3, W-28 threshold, W-25 hlr seam,
    `insetMultiPolygon` ladder, U10–U12 (blocked on W-26, lossy).
  Five new user-reported defects land after the merge, not in it — see the report images and
  verbatim quotes in `docs/3d-audit/fill-audit/user-reports/README.md`. Full state:
  `docs/3d-audit/lane-reports/SESSION-SUMMARY.md`, `STILL-OPEN.md`.
- **DONE — 3D Scene pen-width stroke fill: judge A's F2 (torus collapse) is fixed.** Branch
  `sf/integration`. Evidence and reproduction commands in `docs/torus-fix-evidence/TABLE.md`.
  Changing nothing but `params.primitive` to `torus` made all twelve variable-width laws refuse
  40-58% of their wide stretches and ship bare centrelines; sphere, capsule and cylinder were clean.
  Cause: `SurfaceFill.sampleAt` oriented each normal per sample with `dot(nLocal, p0) < 0`, a
  star-shapedness test standing in for the chart's handedness. On a torus
  `dot(n, p) = major·cos(2πv) + minor` goes negative on the inner third of the tube — 6837 of 24779
  samples (27.6%) inverted, 0 on the other three primitives — so `front` flipped across that locus,
  the region tracer read it as two extra silhouettes, containment classified them as HOLES, and the
  clip region collapsed from 1282.4 mm² to 399.6 mm². Fix: `chartOrientation()` decides the
  handedness ONCE per chart from the sign of `∮ p·n dA`; and `resolveFoldRings()` keeps a nested
  ring as a hole only when it WINDS THE OTHER WAY, since the projection preserves orientation on the
  front-facing set and a same-winding nested ring is a fold across a doubly-covered sheet, not an
  edge. Ribbons built / wide: `taperedEnds` 16/32 -> **18/18**, `ampSpacing` 44/82 -> **56/59**,
  `whiteBand` 25/42 -> **19/20**, `amplitudeOnly` 24/57 -> **44/46**; the hole survives as a hole;
  the sphere's rendered frame is byte-identical before and after. Regression matrix covers all four
  curved primitives (`tests/unit/scene3d-ribbon-primitives.test.js`) — a sphere-only matrix is
  exactly how this hid. Two stale absolute-fingerprint expectations that carry a torus were
  rebaselined with the reason recorded in-file (`scene3d-hlr-spatial-index-identity`,
  `scene3d-hatch-density-500`). Residual: 6 refusals of 143 on the torus, all at the two cusps of
  its barely-open hole, each a sub-pen sliver degenerating to a centreline per contract C3 rule 5.
- **DONE — 3D Scene pen-width stroke fill: judge C's two defects are fixed.** Branch
  `sf/integration`. Evidence and reproduction commands in `docs/slab-fix-evidence/TABLE.md`.
  - **D1 (blocker) — self-crossing centrelines collapsed into solid slabs.**
    `RibbonGeometry` unioned a self-overlapping ribbon outline and then kept only
    `largestShell(result)`. polygon-clipping had already returned the loop interiors CORRECTLY, as
    holes; the shell-only view discarded every one, and `erode` + `PenFill` painted the swallowed
    area solid. Five of the twelve ribbon laws rendered as a slab with a hollow black lens.
    Fix: `buildRibbonMultiPolygon` / `buildRibbonRings` / `clipMultiPolygonToRegion` carry the whole
    multipolygon through the clip, and `ribbonize` keeps that nesting into `insetMultiPolygon`.
    Measured mid-band coverage (running app, reference sphere) — `onePenDown` 0.147 -> **0.6293**
    against the pre-work build's 0.6293; `trochoidLoop` 0.473 -> **0.7707** against 0.7584;
    `taperedEnds` (control, never crosses) unmoved.
  - **D2 — `spiral` overdrew ~2x concentric and was the only style leaving gaps.** Both came from
    `chainPieces`: pieces arrived LEVEL-major, so a holey region's lobes were walked in an order a
    continuous style had to route between (measured: 457 mm of connector against 1130 mm of passes
    on a three-holed disc, most of it the repair pass); and `applyBlend` morphed the OUTERMOST pass
    inward, vacating a strip whose outer neighbour is the region boundary. Fix: `orderByProximity`,
    repair segments SPLICED into the stroke at their nearest point, no blend on the outermost pass,
    blend capped by arc length. Real-region overdraw `taperedEnds` 3.112 -> **1.704**,
    `trochoidLoop` 2.401 -> **1.761**, `onePenDown` 2.151 -> **1.981** (concentric 1.53 / 1.46 /
    1.77); spiral's two gap breaches are gone; still exactly one path per connected component.
  - **Known residuals (recorded, not fixed):** one `onePenDown` region (308 mm², 13 holes) leaves a
    0.13 mm² blob — `concentric` leaves the identical blob, so it is PenFill's coarsened distance
    field, not the chain. `serpentine` still overdraws 4.1–12.0x and got worse on `onePenDown`
    (3.53 -> 9.50) because the corrected region has real holes for its scanlines to turn around.
    `onePenDown` build time is 12.6 s on the reference scene.
- **DONE — 3D Scene pen-width stroke fill: the inert-ribbon blocker is fixed.** Branch
  `sf/integration`. Root cause was NOT in the ribbon modules: `buildRegionRings`
  (`src/core/scene3d/surface-fill.js`) bisected the front/back crossing the wrong way across a
  PERIODIC chart seam. `paramOf` folds the wrap cell's far corner to 0 while its near corner is
  (N-1)/N, so the bisection interval spanned the chart the long way round and converged on the
  OPPOSITE limb. The reference sphere seen down its own seam (camera yaw 0) traced its left limb
  twice and its right limb never — one 218-point ring of signed area **-0.014** where the visible
  region is a ~6650 mm2 disc — so `clipRingToRegion` returned empty for every ribbon.
  - **Fixes:** (1) `crossParam` unwraps a periodic crossing before bisecting and wraps the result
    back into [0, 1). (2) `strokeFillStyle` is now read off the LAYER in
    `src/core/algorithms/scene3d.js` — W4 writes it there, W3 was reading the style cascade, which
    nothing writes; that alone kept spiral and concentric byte-identical. (3) `onePenDown`'s ribbon
    is DEFERRED to the end of the build so the chart bridge can still chain its bare centrelines
    first — a ribbon emits an outline plus a fill, and the bridge only chains a ruling that emitted
    exactly one path.
  - **Measured after (running app, reference sphere, `SurfaceFill.lastRibbonStats`):** region area
    6645.484 mm2 (was 0.014); every one of the twelve ribbon laws builds real ribbons.
    `taperedEnds` 39 wide / 37 ribbons / 37 outlines / 132 fills / 0 clipEmpty, ink 2425.8 mm ->
    19294.0 mm. `penCross` untouched at weightScales [1.733, 3.1]. Expand bbox growth still 0 px on
    all four sides.
  - **Timings (running app, same sphere, `computeAllDisplayGeometry`):** `ladder` 10 ms,
    `penCross` 14 ms, `weightSmoothstep` 1.4 s, `weightModulated` 1.6 s, `nibAngle` 3.0 s,
    `taperedEnds` 3.1 s, `whiteBand` 3.2 s, `isophoteWidth` 3.4 s, `onePenDown` 3.7 s,
    `trochoidLoop` 5.6 s, `amplitudeOnly` 6.2 s, `ampSpacing` 8.5 s, `interlockWeave` 10.1 s,
    `weaveDepth` 10.2 s. The ribbon laws now KEEP the work they pay for — `taperedEnds` went 1.5 s
    -> 3.1 s and `onePenDown` 11.5 s -> 3.7 s (deferring its ribbon to the chain is a large win).
    The heavy end (8–10 s) is boolean cost in `insetMultiPolygon` and is the next optimization
    target; the coverage guarantee must not be traded away for it.
  - **Coverage guard:** `tests/integration/scene3d-ribbon-region-clip.test.js` (new) asserts
    `regionArea`, `ribbons > 0`, `outlines > 0`, `fills > 0`, `noRing == 0`, `clipEmpty == 0`, that
    the fallback is never wholesale, and that two `strokeFillStyle` values produce DIFFERENT ink.
    All six cases fail with the seam unwrap alone removed.
  - **Open, for the judges rather than for this fix:** bucket-B laws are now MUCH heavier than they
    look on the base branch, because the width profile finally renders (`taperedEnds` inks 19294 mm
    into a 6645 mm2 disc). Whether that weight is correctly calibrated against `ladder` is a tone
    question, not a plumbing one, and nothing here changed a width profile. `concentric` inks
    11568 mm where `spiral` inks 19294 mm for the same ribbons — worth checking against W2's
    coverage contract (>= 0.995).
  - **`tests/unit/scene3d-tone-law-dispatch.test.js` — measured, not flaky.** It walks all 46 laws
    four times, and twelve of those are now real ribbon builds instead of microsecond centreline
    fallbacks. Its two matrix tests came in at 143 s / 142 s under a full run — just past the 120 s
    ceiling the file sets for itself — and timed out. The ceiling (`SLOW`) is raised to 600 s with
    the measurement recorded beside it; the fixture is NOT cheapened, because this file's whole job
    is to prove all 46 laws dispatch and a thinner fixture is how a law starts looking identical to
    `ladder` for the wrong reason. Verified standalone after the raise: **7/7 pass in 346.8 s**
    (test 2 135.4 s, test 3 134.0 s, test 7 75.8 s).
  - Evidence (real app, Playwright): `docs/ribbon-fix-evidence/`. The pre-fix set is kept beside it
    at `docs/integration-evidence/` for comparison.

- **3D Scene: pick a tone algorithm — round 2, ten laws, no line budget.** Jay: "do these again
  but with no limit on the number of lines you may use — focus on nailing the lighting." A
  `TONE_UNCAPPED` mode (comparison only; committed `false`) lifts `MASTER_MAX_LINES` 420 → 4000,
  bypasses the `masterPitch` clamp so the master grid rules at the plot floor itself
  (`PLOT_FLOOR_PEN` 2.2 × pen = 0.66 mm), and calibrates the grid on the p90 local pitch instead
  of the median. The plot floor is the only limit left and every clamp is counted
  (`SurfaceFill.lastFloorStats`). Five more laws join the original five: `perceptualRamp`
  (Murray-Davies ink area → CIE L*, inverted, then divided by the measured LOCAL pitch so the
  chart's foreshortening leaves the answer), `crossFade` (layeredCross's three layers un-gated and
  faded in by continuous density), `contourFlow` (rulings are streamlines of the lighting — iso
  curves or their screen orthogonals), `errorDiffused` (the same target, two-tap error carry) and
  `fullLightingModel` (diffuse + terminator + core shadow + ground bounce + a separate specular
  term). The new metric is APPARENT-TONE LINEARITY: apparent tone (CIE L* from ink area in a 3 mm
  window) fitted against scene radiance, measured on the render.
  **THE RESULT, and it is a structural finding, not a ranking.** Nine of the ten sit at R² 0.00–0.14
  on the sphere and capsule however the coverage law is written, because the dither takes ONE
  verdict per RULING: a drawing whose rulings run along the chart can only vary its tone
  perpendicular to the chart, and the light does not run that way. Only `contourFlow` escapes it,
  by making the ruling direction the light's — sphere · hatch R² 0.444 and L* span 16.5 against
  `ladder`'s 0.037 / 8.1 — at the cost of streamline separation that leaves 10.6 mm free ends and
  10.2 mm bare gaps. `crossFade` is the strongest where the chart happens to agree with the light
  (cylinder R² 0.397, L* span 48.9, zero free ends) and is a strict improvement on `layeredCross`
  everywhere (which ends rulings 13–19 mm inside open surface on every cell). Renders in
  `scratchpad/fillcmp/tonealgo2-*.png`, side-by-side sheet `tonealgo2-lighting-compare.png`, full
  table `tonealgo2-table.tsv`. Needs Jay's pick before the staged unwire moves past Stage 1.
- **3D Scene: pick a tone algorithm.** Five laws are implemented side by side in
  `src/core/scene3d/surface-fill.js` behind `TONE_ALGO`, which is committed on `ladder` (no change
  to any existing drawing). Measured on the app-default scene across sphere/capsule/cylinder hatch,
  sphere crosshatch and ellipsoid contour: `continuousPitch` is the only one whose kept-ruling gaps
  collapse to a single consecutive pair {1,2} at every cell, with no free ends and the narrowest
  bare gaps; `fineLadder` measures within 0.01 of `ladder` (the residual coarseness is the master
  grid, not the rung size); `weightModulated` is the most even geometry possible (one pitch, CoV
  0.20) but moves the tone onto stroke width, which is a plotter/pen decision as much as a drawing
  one; `layeredCross` gives by far the strongest tone (ramp 3.5x) and the most even spacing (CoV
  0.10) but its zone boundaries are traceable edges and its confined families end 19 mm inside open
  surface. Renders in `scratchpad/fillcmp/tonealgo-*.png`. Needs Jay's pick before the staged
  unwire moves past Stage 1.

## Next
- **DONE (v1.5.82) - Wave Interference merged into Topo.** Topo gained Level Spread / Level Offset and a circle clip; the Noise Rack gained the Point Waves layer type; the six Wave Interference looks are Topo presets; `waveInterference` layers, saved presets and bundles migrate (format version 8, `LEGACY_TYPE_MAP`). Parity fixtures of the old output stay in `tests/fixtures/wave-interference-legacy/`. Follow-up: on-canvas source handles for Point Waves.
- **Parameter info follow-ups (2026-12-06).** Code issues found while writing the copy. None is fixed yet.
  - **Flowfield.** Curl flow mode returns a mirrored gradient, not a direction that follows the contours (`flowfield.js`, about line 127).
  - **Rings.** `breakRadiusMin` is read nowhere.
  - **Petalis.** `leafSidePos` is unused. `profileTransitionPosition` is overridden in the Petal Designer.
  - **Raster-Plane.** The angle sliders rotate the whole relief.
  - **Spiralizer.** Hidden Line mode "remove" behaves like "backface".
  - **Polyhedron.** Hidden Lines is ignored when Extrude, Explode or Shard is not 0.
  - **Fills.** Halftone and Voronoi fill are missing from `SPACING_LIKE_FILLS`, so their density is inverted. Maze fill is blank above 4000 cells.
  - **Horizon.** It has no `ALGO_DEFAULTS` entry, so the tooltip preview leaks the active layer params.
  - **Tooltip previews** cannot draw dashed hidden lines.
  - **Smoothness range.** The registry uses 0 to 6, the Text panel uses 0 to 1.
  - **Text panel.** The selects and toggles (Weight, Corner, Placement, Date line, Thicken Mode, Line Style and the style toggles) still have no info button; only the number fields do.
  - **Petal Designer.** The Inner/Outer petal counts reuse the Petalis copy, which says "Only in Dual ring mode"; the designer is always dual.
- **Wave 4 follow-ups (2026-12-03).** Known gaps from the lane notes in `docs/punchlist-w4/`.
  - **Control consistency (open).** Arc-extent controls (Wavetable and Scale Tessellation Fan Sweep, Radial Rays Sweep, 10-360°) need an arc-extent dial. The on/off Invert select in the fill controls should be a toggle (needs a value-mapped toggle in Randomize and variants). The Pattern Designer still uses its own number boxes. See `docs/punchlist-w4/control-consistency.md`.
  - **Control audit (open).** Wavetable Line Gap and Rings Ring Gap do nothing above 1.0 (the height is clamped to the frame; the fix needs a slider-range decision because saved files depend on it). With Live off, SVG export and Save write the old on-canvas drawing; flush pending layers first. The preset list overflows on short windows. Eight algorithms show "Custom" on a new layer. Cellular Mosaic noise only changes the output when Size Field is Noise. Some controls stay visible while they do nothing (showIf gaps: Smoothing, Simplify and Curves on 16 types; Halftone without Glyph mode).
  - **Generators.** Hankin straps on Penrose P2 leave a few loose ends. No over/under gaps on strap bands. Moire falloff and jitter do not apply in tunnel mode. Dashed Moire presets can reach 6500 paths. Marbling symmetry copies do not interact; no canvas gesture mode. Cellular Mosaic Hatched ignores Contours Per Cell. L-System leaves are fixed shapes. Noise Torus is orthographic only. Many more ideas are listed per type in the lane note.
  - **General Repeat effect.** A layer effect that repeats any closed path (echoes, ring copies, ripple, wobble, jitter, one spiral line). The Curve Shape generator that held this engine was removed (2026-12-03).
  - **Effects.** Kaleidoscope weld removes only segments that match end to end, and joins only where two path ends meet. Mirror mode rounds an odd Segments count up to even. Sculpt has no per-stroke editing, works with the Select tool only and runs on the main thread inside a work budget. Neither effect has a picker drawing.
  - **Image Trace.** Region edges are stepped to the map grid and clipped without a gap; the map cannot be reordered; the region lookup uses base tone, not each ink's tone. Paper flip uses luminance only. Aligned ridges are a seeding trick; the main-thread fallback blocks for 1 to 4 s on big sheets. Depth map: stretched to the picture, stored as a data URL in params, main-thread decode, no worker, only non-interlaced non-palette PNG. Dither Marks: no screen angle, hex stagger or jitter; dot marks are zero-length strokes. Flow Petal rings are level sets, not petal outlines; Superformula marks ignore image direction. Weave: spiral and the second set do not combine; square and sawtooth are coarse at high Frequency.
  - **Output.** Not tested on hardware. Resume: a soft-limit trip at the final move home when the work origin is exactly at machine zero (about 1 run in 4 in the simulator); resume is lost after a browser reload; GRBL rewinds by the planner depth so a resume can repeat a few segments; backing up never crosses a pen change; the run bar counts trimmed-job paths. Log snapshots live in local storage and heavy projects are skipped. Per-pen speed is not written to AxiDraw, NextDraw or HP-GL files, and the controllers do not call `PenSpeed.overrides` yet. Heat map counts passes, not drying time or laid width, and has no readout.
  - **Presentation and lettering.** The gallery list is fixed in config, with no save-to-gallery, and needs http(s) to load files. Stability badges are a hand-kept map. Nib faces are drawn for a 40 degree nib; picking a face does not switch Broad Nib on (`StrokeFont.faceNib` is the hook); capitals are simplified; the face preview shows the centreline.
  - **Scene 3D.** The shared hatch ignores faces shadowed by another object, hatches holes in a shadow as shadow, replaces per-object fill styles, has fixed class edges and runs once per view on the main thread. `scene3d-surface-lock-config` fingerprint tests fail on unmodified main in some sandboxes.
- **Wave 3 follow-ups (2026-12-02).** Known gaps from the lane notes in `docs/punchlist-w3/`.
  - **Hardware (do first).** The EBB driver and HP-GL files are not tested on hardware. Confirm SC,4 pen-up and SC,5 pen-down, the default servo values (18000 up, 14500 down), the QM and ES reply formats, 80 steps per mm after EM,1,1 and the 25 kHz step limit on a real board. The Axis check and Pen height wizards were written for GRBL and were not run with EBB. The `ebb` profile block has no editor. Ink re-dip is refused for EBB; resume does not re-read a hand-moved carriage. HP-GL has no force, acceleration, rotation, labels or HP-GL/2.
  - **Code layer.** No mouse, animation, `loop()`, fills, pens, `curveVertex`, text, image or 3D calls; `point()` draws nothing. `import` is blocked by a source scan (also inside comments and strings), not by a CSP. Opened files show an empty layer until the worker returns; no `file://` support. Plain textarea editor.
  - **Effects.** Ribbon treats a closed path as open (pointed seam); wide ribbons and Offset copies can self-overlap at inside corners; loops and waves overlap on curves tighter than Size; Slashes and Dashed raise the path count. Custom ribbon profile is five sliders. Duplicator has no per-copy width step. Follow path: the built-in guide has no canvas handle, a layer guide uses its longest path only, regeneration is one level deep, Bend uses the whole layer width, Repeat copies do not vary. Add effect menus show no per-type icons (`menu.js` ignores `icon`); Warp and Split drawings do not change with style or mode.
  - **Generators.** Reaction Diffusion: the worker regenerates every RD layer and pushes no undo step; no freeze-and-continue; zero-flux walls only; no feed/kill gradient or image seeds. Noise Torus: depth-buffer hidden lines can break a ring early at grazing silhouettes; orthographic only; no per-ring noise; no per-theme palette colours. Plants & L-Systems: context-free rules only; taper passes can overlap at sharp bends; fixed wind lean; Custom draws only `F` at a 25 degree base angle; switching Grammar does not reset iterations; main thread. Isometric Voxel Field: no ground plate, library fill styles take their per-style controls and own spacing per group (null spacing follows Hatch Spacing), the canvas dials show only for the Select tool with one layer selected and sit in fixed corners (elevation is on the panel only), one grid, no image or Scene 3D occupancy, Pen 1-4 only. Conformal Grid: no Noise Rack or image density, fixed maps, lattice-spaced dashes, 360 samples per line. Moire tunnel: Bend near maximum can drop hatch pieces, no per-wall pen picker or hidden-line removal, depth-correct spacing only in Converging.
  - **Image Trace.** Inks map to pens by list order; residual usage is an area estimate; duotone curves are fixed; residual walk is slow on very dense stacks; registration marks are fixed size. Point network and Halftone gradient: radial Lines and Bands stay straight; route tidy uses a pass budget; Delaunay is O(n^2) to the 3500-point cap; stepped `lines` fades; dots at the edge are skipped; default Screen Angle 45 suits dots only; no per-mode control hiding. Tone Tiles regions are Voronoi cells, hatch angle is random; Contour Portrait measures inward only; Tick Hatch ticks are a fixed curl; presets not tuned on real photographs; all three run on the main thread.
  - **Fills.** Radial, Spiral, Contour and Scribble ignore the movable centre; a canvas drag writes one centre to the whole batch; the 13 new fill types have no icons; Hilbert is capped at order 8; Pen down does not apply to the new types; Fade and the new fills are Paint Bucket only (not Type fill, Pattern Designer or Rainfall); the shared lattice moves with a later layer transform; Scribble line hits the point budget on big shapes. Tone from fill color uses a Shape grey setting (shapes carry no fill colour) and is hidden for own-size fills. Layered flow hatch ignores guide layers and the painted angle map; layer pen is a slot number. Honeycomb and Triangles anchor on the shape box centre.
  - **Scene 3D.** The fill-law pack (scalar-field iso-lines, ring decals, scattered boxes, dotted lattice) and principal-curvature flow are not built. Reading maps cut, recolour or thin lines but never add ink (0.6 mm band edges). Thickness reads the first back wall; face direction of an up or down face reads 0. Sheets are slow at 12 views with no point budget message; pose-warp drag, spin ring and worker settle do not run for a sheet; ground stubs at cell edges; the legend scale bar is exact for orthographic only. `scene3d-surface-lock-config` and `-frame-identity` fingerprint tests fail on unmodified main in the agent sandbox.
  - **Ink and paper.** Pen-coverage compensation reaches only Image Trace styles with `spacingMm`; calibration lives in the browser, not the file; the Tune row relies on the eye; strip angle has no UI. Opacity along stroke previews only in the ink renderer, draws single-pass with butt ends, has no per-path UI and reaches only the SVG attribute (no HPGL, G-code or simulation). Gradient paper: no numeric stop field, native colour boxes, not drawn on the Start Page, Presentation or export preview, texture draws over it, 9 px touch handles, add-stop click covered only by a unit test.
  - **Output.** Wetness is per path, not per length; cap and drying time are not calibrated; one cap for all pens and inks; reordering stays inside one pen run; scheduling is on the main thread. Plot Preparation exports SVG 1.1 only, is not a stage in Send to Plotter or Device Output, and joins within one layer and one pen group. Drying waits are not written to AxiDraw or NextDraw files. Layer names are the protect key.
  - **Presentation.** Mockup settings are not saved; no paper texture or ink glow; flat 2D scenes with one-bow curl; subtle acrylic; the texture needs a close and reopen after edits; no custom backdrops, multiple lights or WebGL.
  - **Workflow, lettering and text.** Stroke selection: shape layers only (no Convert to shape layer yet); picks show source strokes, not effect output; whole-layer moves are refused; 6 px reach; no toolbar button, key, touch polish or checked menu state. Start from algorithm: on a phone the list can overlap the top bar and the controls pane does not open; no search or thumbnails; `role`/`tabindex` stay on `#lvl-algo-submenu` rows. Broad Nib: flat-fill preview (no ink renderer); Size field shows the old value while Size Follows Nib is on; web faces ignore the sweep; the rotation warning updates on panel refresh; no machine use of `meta.nib`; hidden from optimization and draw-order views. Text jitter: run `test:visual` and the fill suites on the merged branch (the `pattern.js` change was not run there); Spiral and Radial leave far glyphs nearly empty at default parameters; no per-glyph offset, rotate or scale jitter.
  - **CI.** Only hosted CI can prove `coverage-shard (7)` and `(9)` pass on Linux x64 with coverage. The nightly visual (`main-shell.png`, `document-dimensions-canvas.png`) and 22 touch legs (canvas-share pane widths) were red on c69756dd and are a different class, not fixed here. `src/config/user-presets.js` is generated: regenerate it after any lane merge conflict.
- **Layer Effects follow-ups (2026-11-25).**
  - **Re-pour fills under effects (D3).** Fills are appended after modifiers and group effects and never displaced. Re-pour them through the effect stack, then re-check the migrated Mirror parity corpus.
  - **Effects on 3D Scenes (D7).** Scene ink is composed asynchronously with bake holds; effects on scene3d groups and children are disabled with "Effects aren't available on 3D scenes yet."
  - **Petalis and polyhedron registry convergence (D9).** Their own effects stay in the Algorithm tab; converge them onto the registry kernels.
  - **Clip rectangle.** Clip is circle-only (kernel and "Clip · Circle" label); add a rect option.
  - **Effect presets and looks**, plus more types (Shear, Offset, Trim) and scope handles.
  - **150 ms interactive target.** Dense flowfield plus three effects still takes 0.4–1.3 s; the remaining cost is display and optimize on 100k+ points.
  - **Pendula, Petalis shading and Scene3D angle dials** still use `AngleDial`; move them to `DialSlider` (one dial everywhere).
  - **Noise rack inside an effect is long** on the densest stacks; thumbnails for Twist, Jitter and Noise rows look alike and the Noise stack thumbnail is a plain block; the Lissajous row thumbnail reads as a blob.
  - **Cleanups.** Menubar "Group Cmd+G" label consistency; move the legacy-mirror Convert and open-toast strings into `EFFECTS_UI`; the Mirror editor still uses a probe workaround in `mirror-panel.js` (use `editEnvelope`); typing Scale X/Y in the legacy numeric fields is not compensated when "Scale effects" is off; Lissajous with Curves off stays a raw polyline.
  - **Test follow-ups.** New test files need shard-weight refresh (`scripts/test-shard-weights-refresh.js`); run the full touch roster, `test:visual` and the preset-corpus suites on the merged branch (the 8189-test e2e roster is not runnable on the 2-core agent box); verify the integration shim "undo restores effects" is active.
  - **Hardening ideas** are logged as PRH-142 to PRH-146 in `docs/pre-release-hardening-log.md`.
- **3D Scene review follow-ups (2026-11-04).**
  - SVG import MVP: extrude an SVG into a 3D object, live, not baked. File > Import 3D Model also accepts `.svg`. New `solidType:'svgExtrusion'` in `buildSolidBaseMesh`, a pure `src/core/scene3d/svg-extrude.js` and a DOM-free `src/core/svg-shapes.js`. Params store the Bezier shape list; tessellate with the earcut vendor and FillBoolean, curve detail from a slider, ring points capped near 1,500 with a toast. One object per SVG, holes by fill rule; depth 0 gives a flat card. Effort M. Known risk: hatch on triangulated caps fragments (per-face frames), so ship with an outline default and fix cap regions in v1.1; then Split shapes, bevel, Extrude Selection to Scene, 3D Text. Details in the review report `svg.md`.
  - topoform / polyhedron removal: nothing removed. First hide both from the pickers. Removal needs gaps closed (projection and camera UI, detail-100 perf, pose parity, Fidelity cap 48 to 100, import STL/OBJ per object, morph for scene groups) and a format-version-3 load-time migration with fixtures saved at 1.5.17. Converting a detail-100 topoform costs about 15 s, so migrate lazily. Do not seed a sun and ground when migrating. Estimate 12-16 days (topoform), 8-10 (polyhedron). Details in `overlap.md`.
  - Contour, Spiral and Stipple object shadows on flat faces do not draw; only Hatch and Crosshatch do.
  - Directional-sun gizmo is approximate.
  - Ambient light default is inconsistent (0.3, 0.25, 0.28 in different places). Left unchanged; pick one.
  - Morph Modifier does not morph 3D Scene parameters (README wording fixed). Add scene-group param morph or leave out of scope.
  - arm64 golden sections need regenerating on an arm64 machine (`npm run test:update`) for scene3d-golden-corpus 'box-minus-sphere/subtract', scene3d-shadow-footprint-wiring and scene3d-shadow-receive-lighttypes.
  - Fused boolean faces are hatched flat, not tone-modulated.
  - Hidden tool-drawer active row does not sync (`tool-drawer.js` `syncRailState`).
  - Radius/Scale and uniform/per-axis Scale overlap in the object panel.
  - The scene and object Style tabs repeat each other; Style tab wording is jargon-heavy.
  - The default ground is drawn as four fragments.
  - Scale on a local axis and face pull grow the object symmetrically about its center; decide whether to anchor the opposite side.
- **Fast local golden regeneration for both architectures (Jay, 2026-10-27).** Goal: one command on the Mac regenerates arm64 and x64 golden values, with no Docker emulation. Today x64 needs `scripts/test-update-goldens-x64.sh` (linux/amd64 Docker, emulated on Apple silicon and slow), and `npm run test:update` runs every file in one process. Plan:
  - `npm run test:update:all`: run the golden-value files sharded across cores (one Vitest process per file group, under the test queue lock), arm64 natively and x64 at the same time under Rosetta 2 (`arch -x86_64` with a darwin-x64 Node of the pinned major, installed once with `arch -x86_64 nvm install`), then a strict compare pass (`CI=1`) on both.
  - Prove first that darwin-x64 under Rosetta rounds exactly like GitHub's linux x64 runner: regenerate x64 both ways on the same commit and require byte-identical JSON (the U2 x64 section was once captured under Rosetta, which suggests it does). If it does not, keep Docker but turn on Docker Desktop's Rosetta emulation for amd64 and shard inside the container.
  - Fallback with no local cost: a `workflow_dispatch` "Regenerate goldens" job on ubuntu x64 that uploads the updated JSON as an artifact.
  - Reference timings (2026-10-27 Node 24 move): arm64, 26 golden files plus `tests/visual`, file by file, about 3 min; x64 on a 2-core linux x64 host about 3.3 min.
- **Canary findings (v1.4.18 test overhaul, 2026-10-18).** The new preset, legacy-file and boot canaries found these defects. None is fixed. Each one has an inverted known-defect test entry: the fix fails that test until the entry is removed. Details and the entry to remove: `docs/pre-release-hardening-log.md`.
  - **PRH-031 (do first: possible data loss).** Text and 3D Scene presets cannot be applied from the UI. The ctxbar preset flyout calls a stale applier bound to the previously built layer, which may reset that layer to defaults. Not browser-verified. Entry: `NO_UI_APPLY_PATH` in `tests/helpers/preset-corpus.js`.
  - **PRH-029.** The Phylla factory default and 3 presets (sunflower, dense-field, pinecone) export an empty SVG. Entry: `KNOWN_DEFECTS` `emptyExport`.
  - **PRH-030.** The Rainfall panel adds a default noise without a regenerate, so all 5 rainfall presets draw something else after save and reopen. Entry: `KNOWN_DEFECTS` `roundTrip`.
  - **PRH-032.** 0.5.x files with the `petalis` layer type open empty (no alias to `petalisDesigner`). Entry: `KNOWN_EMPTY` in `tests/integration/legacy-vectura-corpus.test.js`.
  - **PRH-033.** Orphan `user-presets/shape_pack/hexagonal_mosaic.vectura` (no such layer type). Entry: `NOT_PRESETS` in `tests/unit/preset-corpus-roster.test.js`.
  - **PRH-034.** Petal Designer's directory probe logs a 404 console error. Entry: `EXPECTED_404` in `tests/e2e/algorithm-boot.spec.js`.
  - Test gaps (no known product defect): PRH-035 faceted-path mono Density / Cross angle untested; PRH-036 the ribbon wall-centre companion can be disabled with every test green; PRH-037 `scene3d-seed` still pins panel-handler source text.
- **3D fill audit — T2-9 / T2-9R REJECTED (2026-10-11).** Jay judged v1.4.7 mkTick better than the band-rule redesign; `main` keeps v1.4.7. Work is parked on `3d-scene/fill-audit-a11` (tag `t2-9r-rejected-2026-10-11`). Do not restart a T2-9-style rewrite without a whole-object prototype review with Jay first. See `docs/3d-audit/fill-audit-handoff.md`.
- **3D fill audit — mkTick follow-ups (2026-10-03).** (1) Sphere pole hooks in REGULAR mkTick ticks
  (create sphere/hatch: 39/689 ticks bend >30°, worst 134°, near the top pole) violate Jay's no-hooks rule;
  Jay ruled "later". (2) T2-8b-5 rim extension fades with density (sphere rim candidates 29 at d=50 → 2 at
  d=220); all bars are d=50 only. (3) Thin mutation margins (nostraight 0.01 mm; nocoh/nocohstrip trip on 1
  cell). (4) Sphere d=220 runtime 1.32–1.44× of 1.4.5. See docs/3d-audit/lane-reports/T2-8b-5-review.md.
  (5) T2-7 picture leftovers still open: G1 (partial), G3 (short horizontal bar below the cone apex),
  G6 (highlight, tone-limited), and the two named T4 exceptions (create torus/hatch, create cone/hatch).
  (6) Test-rig cone/hatch W_L residual 1.89 mm² bare ≥0.5 mm after T2-8b-5 (between bands / at the length
  cap; extension cannot close it). (7) T2-3e row-lattice pattern — pre-existing, measured, filed unbuilt.
  (8) Sphere G5 rim triangle: effectively closed by T2-8b-3's envelope rule (create bare ≥0.5 mm
  1.44 → 0.06 mm²); test rig unchanged (1.95). Confirm with Jay's eye before closing.
- **3D Scene: parentKey/pathKey quantization coherence (before the Phase 4A divisions
  UI ships).** `StrokeDivide.parentKeyOf` quantizes at a fixed 0.001mm while export/engine
  `pathKey` quantizes at `max(0.001, plotterOptimize)` — at any tolerance above 0.001 a
  divided layer duplicating an undivided layer's geometry on the same pen double-plots
  (keys never collide). Fix direction (judged): let consumers compute the parent key at
  their own tolerance (e.g. stamp parent points, not a pre-quantized string), or document
  parentKey as an opaque namespace and normalize float stringification. Add a regression
  test driving a divided layer against an undivided duplicate at `plotterOptimize = 0.5`.
- **3D Scene: minor division follow-ups (judged non-blocking).** (a) Engine
  dedupe/stats/linesort bucket by RAW `meta.penId` while export validates ids against the
  pen set — a stale/unknown per-path penId can drift stats vs export; align by validating
  in the engine too. (b) Division always cuts from `optimizedPaths` — with optimization
  preview off the canvas still shows fragments cut from optimized geometry (documented
  v1 scope; revisit if artists want an unoptimized divided view). (c)
  `scene3d/mesh.js` captures the Charts namespace at IIFE load (`|| {}` form) — same
  hardening family as PRH-024.
- **3D Scene: 0B deferred grammar items (Phase 4A prerequisites).** Weighted-random pen
  choice and per-path/jitter phase modes (G-02) plus pre-clip phase stamping (G-03a/b)
  are deferred; `divideChain`'s multi-path chain semantics are the intended seam, and
  `sanitizeDivisions`/`ensureLayerDivisions` must be extended in lockstep when the new
  class fields land (today they strip unknown fields on every recompute).
- **Morph parameter-space follow-ups.** (a) A Morph group nested *under* another modifier
  (e.g. Mirror) renders its rings un-mirrored — the outer modifier isn't applied to
  `morphedPaths` (logged PRH-005); (b) fill morphing is skipped on param-morph pairs (rings are
  whole regenerated path sets, not single regions); (c) curve-fit anchors are not re-fitted on
  regenerated intermediates (`p.curves` layers get dense polyline rings).
- **Strict Playwright Pattern fidelity regressions** — product bugs, not test debt: `Autumn`
  horizontal-seam mismatch and representative `Bamboo` / `Bathroom Floor` / `Dominos`
  silhouette drift still fail source-faithful smoke coverage.
- **AUD-06 — re-land the three regression tests stranded in the 2026-06-13 stash.** Note the
  audit doc calls it `stash@{0}`; the stash list has since shifted — it is currently
  `stash@{5}: On main: vectura-wip-inplace-repair+tests (pre-revert-merge)`. Verify by message,
  not index. Full spec: `docs/audit-remediation-todo.md` § AUD-06.
- **AUD-08 — surface silent persistence failures.** Cookie is ~230 B from the 4096-byte limit
  with no length guard; 6 sites swallow localStorage quota errors so a preset "saved" in
  private mode is silently lost. Full spec: `docs/audit-remediation-todo.md` § AUD-08.
- **Simplify follow-ups from the 2026-07-14 fix** (see Done + Decisions for the full record):
  (a) **P2 rename, don't unify** — three controls named "Simplify" with three different verbs:
  the Lab's is a non-destructive re-fit, the toolbar's a destructive anchor re-trace, the
  export step's a plotter tolerance in mm. Rename rather than converge behavior. (b) The
  latent **fillet-vs-gate ordering** in `toCurveAnchors`: `cornerRadius` is vetoed before the
  fillet pass runs — no production caller today, but a landmine if the Smooth slider is ever
  pointed at it. (c) Delete the false "windowed detection is strictly better" comment left in
  `geometry-utils.js` near the `CURVE_CORNER_*` constants.
- **Curve/smoothing unification — Stage E (the real work left).** `controls-registry.js:1608`
  — text's "Smoothness" (0..6) writes the SAME `smoothing` key as the universal 0..1 slider;
  rename it to `textSmoothness` (it feeds `optimizeAnchorsCardinal`, it is not a tension).
  `engine.js:55` shape smoothing still clamps 0..2. `EXTRA_PRESERVED`
  (`algo-config-panel.js:1751`) should move `[smoothing, simplify, curves]` into the base
  preserve set *(verify first — the preset-system validation found `OUTPUT_CONTROL_KEYS` may
  already cover this)*. Thread the saved `.vectura` version to `sanitizeImportedParams` for a
  migration shim — lands naturally with AUD-02. (All 38 shipped presets carry `smoothing: 0`,
  so the semantic change is invisible to them; only user-saved files with non-zero smoothing
  are affected.) Context: stages 0/A/B/C landed 2026-07-13 — the regression net
  (`tests/visual/curve-baseline.test.js`), Simplify no longer strips bezier anchors,
  Spiralizer honours `p.curves`, `src/core/path-draw.js` collapses all six trace copies,
  `GeometryUtils.toCurveAnchors`/`applyCurveFit` is the one fit. Plan:
  `~/.claude/plans/assess-why-enabling-curves-shimmering-hopcroft.md`.
- **Pattern Fill as a fill *type* inside the standard paint bucket.** Today Pattern Fill is a
  separate toolbar child of the paint-bucket group (`fill-pattern` / `fill-pattern-erase`).
  Instead, make "Pattern" one of the fill-type options within the standard paint bucket flow:
  pick the fill type, and choosing "Pattern" expands the pattern picker menu (swatch grid +
  scale/tile/spacing settings) inline in the same panel. This likely subsumes/retires the
  dedicated `fill-pattern*` toolbar children (which would remove the paint-bucket last-picked-
  child interplay for pattern). Touches `ui-fill-panel.js` (the paint-bucket panel + the
  `_buildPatternFillPanel` picker), the fill-type registry in `FillPanel.FILL_TYPE_OPTIONS`,
  and the toolbar group in `ui-petal-designer.js` / `shell/toolbar.js`.

## Later
- **Save only referenced noise images.** `ui-file-io` save encodes every `NOISE_IMAGES` entry, so images from deleted or re-pointed layers ride along in every save (how three examples reached 81 MB). Prune to ids referenced by the saved state.
- **3D Scene: shadow tone gradient still renders flat when the hatch bearing runs parallel to
  the shadow's throw axis.** Spacing is a transverse quantity, so when the hatch bearing runs
  parallel to the throw axis no pitch can express a gradient. The parallel-to-throw fix (see
  Done) correctly stopped stripping ink in that regime, but the shadow still shows zero gradient
  there. Proper fix: express tone as ruling **termination**, with feathered per-ruling cut
  points — the pattern `emitFamily` already uses in `shadows.js` (~lines 1500-1535). This is
  design work inside a tuned file, not a quick fix.
- **3D Scene: object-on-object shadow receiving.** Today shadows are **ground-only** — objects
  occlude shadow ink via the HLR clipper but never *receive* it. Measured 2026-08-21: a sphere
  floating directly above a slab casts through it onto the floor; all 180 `castShadow` paths carry
  `sceneTarget.objectId:'ground'` and zero carry the slab. `src/core/scene3d/shadows.js:1493`
  hardcodes the receiver (`objectId:'ground'`, `faceId:'face:ground'`, normal `{0,1,0}`); there is
  no receiver-selection code at all, and `:1630-1633` builds a single `groundFace`/`groundPlane`
  used by every emit. Jay confirmed 2026-08-21 that shadows stay floor-only for now, and that a
  per-object "receives shadow" toggle must NOT ship meanwhile — with no receiver logic it would
  change zero emitted paths, i.e. a false affordance of exactly the kind the fill-style audit
  removed. Scope if picked up: replace the closed-form `y=0` drop (`G = P - (P.y/d.y)*d`) with
  per-receiver-face ray-plane intersection, clip the projected silhouette to the receiver polygon,
  add caster/receiver ordering and self-shadow suppression, and reconcile with the receiving
  face's own mapper fill (the `inverse` problem, per face). Receiver count goes 1 -> O(3000) faces
  per object, so it needs a receiver-granularity decision (per-object plane = only correct for
  flat/boxy receivers; per-face = correct but combinatorial) plus a bbox prefilter to hold draft
  responsiveness. Estimate 3-5 days, ~800-1500 lines across `shadows.js` + `scene3d.js` + perf
  gating. When it lands, the param is `obj.shadow.receives` (extend `normalizeObjectShadow`,
  `src/core/scene3d/params.js:775-779`, default true) with the receiver filter beside `objectCasts`
  at `shadows.js:1740-1746`; the ground itself is layer-scoped (`params.ground`) and must omit the
  row, per the precedent already documented at `src/ui/shell/context-bar.js:1615-1617`. Red test
  must assert emitted geometry (>=1 path with `sceneTarget.objectId==='table' && regionClass===
  'castShadow'` on, 0 off) — it fails 0-vs-0 today, which is the proof the toggle would be inert.
  Full evidence: `scratchpad/recv/findings.md`.
- **In-app help guide has no 3D Scene Studio content.** `src/ui/modals/help-shortcuts.js` contains
  zero occurrences of `3D`, `scene`, `shadow`, `highlight`, `hatch`, `fidelity`, `x-ray` or
  `border`. The Algorithms tab's table stops at SVG Distort, so 3D Scene Studio — plus spirograph,
  spiralizer, polyhedron, topoform and raster-plane — is absent from it, and the scene-scoped
  keyboard shortcuts in `src/ui/shortcuts.js` (`getSceneShortcutLayer`,
  `dropSceneSelectionToGround`) are documented nowhere, in the app or the README. Nothing in the
  guide is *stale*; the whole subsystem is simply missing. Scope: add the algorithm rows, a 3D
  group under Tools or a Scene tab (Object vs Style tab split, Border lines vs Fill lines,
  Geometry, Shadow Layers/Softness, Highlight, X-ray), and the scene shortcuts. This is a `src/`
  change with integration coverage, so it did not belong in the v1.3.83 docs-only commit.
- **3D Scene: exact smooth curved−curved CSG cut curves.** CSG booleans that involve a curved
  primitive ship a **tessellation approximation** — curved children are detail-capped (~16 tris)
  and share the triangle budget, so a box−cylinder bore fills cleanly but the cut rim is faceted,
  not an analytic intersection curve. Deriving true smooth curved−curved cut curves
  (surface–surface intersection) is the remaining geometry work. Everything else from the
  v1.3.25–1.3.33 backlog — area + emissive light types, CSG solid/hole + group boolean,
  the ctxbar multi-select mixed-value display, and the point/spot polish list — shipped in
  v1.3.34–1.3.39 (see Done).
- **Curves Stage D (cosmetic).** The liveness ratchet proves no algorithm's Curves toggle is
  wrongly dead, so the remaining `meta.straight` → `meta.baked` reclassifications
  (`halftone.js:187/326`, `spirograph.js:121`) are semantic clean-up with zero behavior
  change. Polyhedron's edges are legitimately straight — consider `showIf`-hiding its Curves
  control rather than leaving a dead switch.
- **Curves Stage F.** Collapse the remaining private RDP/decimator copies (`pattern.js:2403`,
  `geometry3d.js:878`) onto `GeometryUtils.simplifyPath`.
- **Audit P2 debt** (specs in `docs/audit-remediation-todo.md`): AUD-04 stale `styles.css` in
  `release.yml` zip list (cosmetic); AUD-12 8 silently-passing `if (el) expect(...)` guards;
  AUD-13 CLAUDE.md algorithm counts stale + CHANGELOG behind; AUD-14 `loadInJSDOM` ×21 /
  `makeEngine` ×10 copy-paste divergence; AUD-15 items 1/4/5 (hooks:install parity,
  settings.local leftovers, `window.app` alias).
- **Math-utils consolidation remainder (May review A3-C1, re-verified 2026-07-18).**
  `Vectura.AlgorithmUtils` exists but the sweep is incomplete: local `clamp` still redefined in
  `src/ui/utils.js:18`, `ui-text-panel.js:111`, `algorithms/text.js:14`, `geometry3d.js:14`,
  `halftone.js:19`, `image-weave.js:16`, `image-source-util.js:15`; local `applyTile` in
  `rainfall.js:67`, `wavetable.js:56`, `topo.js:25`, `spiral.js:26`, `raster-plane.js:60`;
  `lerp`/`clamp01` in `geometry-utils.js:278/474`, `renderer.js:207`. Fold this together with
  the applyTile-reconciliation item below — they are the same sweep.
- **Engine state encapsulation remainder (May review B1-A6, re-verified 2026-07-18).**
  `reorderLayers`/`deleteLayersById`/`setActiveLayerId` exist but direct assignments remain:
  `layers-panel.js:208/218/676` (`engine.layers =`), `:959/983/1609/1858`
  (`engine.activeLayerId =`), plus `shell/header.js:191`, `ui-tutorial.js:671/1144/1155/1162`,
  `context-bar.js:357/1561`, `algorithm-panel.js:173`, `ui-file-io.js:201`, `shortcuts.js:313`.
- **Algorithm-tuning config remainder (May review A5).** Add `hexRatio: Math.sqrt(3)/2` to the
  frozen `rainfall` block of `src/config/algorithm-tuning.js` and have `rainfall.js:16` read it
  instead of the local `HEX_RATIO`. Fold into the wider magic-number extraction: wavetable
  `0.45`/`0.866`/`0.5`, topo `0.45`/`0.866`, spiral tile constants.
- **Reconcile the divergent `applyTile` implementations** across `rainfall`/`wavetable`/`topo`/
  `spiral` — unify into `algorithm-utils.js` or formally document the per-algorithm contract.
- **Noise Rack convergence.** Extract the remaining shared runtime primitives from the
  duplicated `wavetable`/`spiral`/`rainfall` implementations into `src/core/noise-rack.js`
  (stack blend-combination is centralized; deeper sampler extraction pending); extend to the
  remaining bespoke samplers after Petalis per-modifier stack UI parity; migrate the
  algorithm-local legacy noise paths (`flowfield`, `grid`, `rings`, `horizon`) onto
  `NoiseRack.defaultConfigFor`; add tests for determinism, serialization, UI normalization,
  and parity across migrated systems.
- **Test-suite refinement batch (from the 2026-05 review, re-verified 2026-07-18 — coverage
  thresholds graduated to Now).** Remove the vestigial `runtimeScene` wrapper in
  `tests/integration/mask-preview-group-drag.test.js:84`. Add error-path tests: corrupt /
  missing-viewBox SVG import; undo history driven past `maxHistory`; recursive mask hierarchy
  (A masks B masks A); `engine.generate()` with NaN/Infinity coordinates; 0-layer document
  save/open roundtrip. Add unit tests for `pen-validate.js`, `src/core/utils.js`,
  `validators.js`. Add `tests/perf/baselines.json` + `baseline × 1.5` gate to
  `tests/perf/stress.test.js` (replace the bare `<10000ms`). Trim DOM-selector coupling from
  `tests/unit/components/slider.test.js`. Replace the 2 remaining `waitForTimeout(80)` in
  `tests/e2e/smoke.spec.js:1601/1608` with `expect.poll()`.
- **Petalis overhaul — remaining delight/UX follow-ups** (core shipped v1.2.0): species morph
  A→B crossfade (reuse `blendProfilePoints`/`profileBlendWeight`, needs two-source picker +
  blend slider); Petal Designer undo (zero `pushHistory` calls today — hook point exists near
  `applyPetalDesignerToLayer`); per-type shading cards (render only the controls a shading
  type uses; surface `veinCount`/`veinReach` on the Venation card).
- **Pendula studio — Phase 3/4 remaining** (shipped v1.2.0): per-loop morph animation export
  (blocked on a frame-packaging decision — no zip lib in the no-build repo); plotter hygiene
  on export (randomize closed-loop seam start to avoid the pen ink-blot artifact); optional
  node/matrix view over the existing edge data. Deferred by design: the skeuomorphic Bench,
  the Patchbench node graph, Twin-Elliptic machine, true-physics RK4 mode, elastic linkage.
- **Meridian branch e2e shape-rect drift.** `tests/e2e/smoke.spec.js:1044` fails on
  `meridian-blue-skin` with a ~0.6 px Alt-drag rect midpoint drift vs `worldStart`; passes on
  `main`. Pre-existing relative to Phase 5; likely a Phases 2-4 layout shift nudging
  `getBoundingClientRect` between capture and mouse-down. Investigate canvas-bounding-rect
  timing in `src/render/renderer.js`. Precision drift, not a behavioral break.
- **Meridian Phase 3 menu deferrals.** (a) Layer-add submenu (`src/ui/shortcuts.js:517-565`)
  needs `UI.overlays.Menu` submenu + custom item renderer support; (b) pen palette dropdown
  (`src/ui/panels/pens-panel.js:141-219`) needs a `UI.Menus.Palette`; (c) promote the 7
  centered `this.openModal` modals onto `UI.overlays.Modal` (pick CSS rewrite vs class-name
  shim during the work).
- **Layer Modifiers — more types.** Layer new modifier types onto the
  `applyModifierToMultiChildPaths` multi-child / single-child contract now that Mirror and
  Morph both ride the group-like container model.
- **Algorithm backlog — genuinely unbuilt visual families** (from the 2026-05 inspiration
  roadmap, re-triaged 2026-07-18 against the shipped registry; halftone/image-weave/topoform/
  raster-plane/spiralizer already cover the rest): `polarLouver` (sunburst bars, louvered
  spheres, radial dash rings — fully unbuilt); `lSystem` (grammar/turtle branching — distinct
  from stochastic hyphae); `tessellationWeave` non-isometric modes (hex fan, hex labyrinth,
  scallop, Y-motif); `glyphField` field/vector/wells grammar (noise-driven mark fields,
  plotter glyph set); `scanlineWeaver` polar/cross/posterize modes; true swept
  `parametricTube` (parallel-transport frames + depth occlusion); `perspectiveMesh`
  projection modes (polarTunnel, globeGrid, fisheye). Shared-infra prerequisites: an SDF
  library and a reusable glyph emitter.
- **3D Scene Studio — discovery proposal complete; implementation not started.** Product
  thesis, visual audit, detailed `SCE`/`SEL`/`STY`/`LGT`/`PEN`/`SYS` requirements, architecture,
  and a phased parallel delivery plan live in
  [`docs/3d-scene-studio-proposal.html`](docs/3d-scene-studio-proposal.html). Await product
  approval before promoting Phase 0 (contracts, visual/export parity, and ownership
  boundaries) into active work. Do not auto-migrate Spiralizer, Polyhedron, or Topoform;
  require explicit conversion plus parity gates.
- **Drag-to-mask layer assignment + richer silhouette providers** for currently open-line-only
  algorithms once their envelope rules are stable.
- **Repo hygiene.** GitHub-side rulesets/branch protection, merge queue, Project fields once
  repository settings are configurable. Decide whether to gate PRs on lint after introducing a
  repo-wide ESLint config compatible with the browser-IIFE codebase. Optional cosmetic: delete
  the four unused `*_PRESET_OPTIONS` arrays in `src/ui/controls-registry.js:24-50`.
- **Investigate `layer.origin` back-compat default.** Whether the `{x:0, y:0}` default for
  pre-0.8.24 `.vectura` files preserves the prior bounds-derived behavior (renderer falls back
  to `profile.{width,height}/2` only when `origin` is absent — the new default may shift
  visuals on legacy saves).
- **Known limitations, kept visible (not defects).** SHP-1: the Shape Properties popover is
  uniform-corner-mode only — a side-count change resizes `cornerRadii` by refilling with the
  max radius, losing per-corner variation (per-corner editing stays on-canvas; a future
  enhancement could preserve/rescale the pattern). TXT-1: welded-kern glyph pairs on parsed
  web faces can merge two glyphs' ink into one contour so the sibling glyph gets no layer
  (geometry fully preserved; fix options logged as PRH-014; current behavior pinned by
  `tests/unit/text-outline-ops.test.js`).

## Blocked on Jay
**Round 3 additions (2026-09-16, `MERGE-plan-r3.md` §8, none pre-empted by the merge):**
- **Decision 9-amendment, 10, 11, 12** — the merge's CHANGELOG discloses each as a consequence
  and leaves the choice open rather than picking one:
  - **9-amendment / 10 — wave-ribbon weight.** F1-placement + F1-erode + F1-amp closed the bare
    strip and the amplitude floor, but ribbons now read measurably thinner (most on One Pen
    Down; total ruling length unchanged to +0.1%). Restore the previous ribbon weight while
    keeping the new even placement (F1-weight), or accept the thinner look as final? A width bar
    (`scene3d-ribbon-width-bar.test.js`) now exists as that unit's acceptance instrument either
    way.
  - **11 — crosshatch cap onset.** W-36c/W-36d's anti-saturation cap (added so Density 220
    doesn't fill solid) means the tone dial has no effect on cell size at the top of the range.
    Retune the cap's onset so some tone authority survives at maximum density, or accept the
    trade as shipped?
  - **12 — Dash Ramp band tiles at Density 1 — DECIDED (round 4) = B: a new unit, T3b, draws
    single-pass dashes below a threshold, keeping the band mechanism where it earns its keep.**
    Shipped as T3b (single-pass threshold) + T3c (bound the dash length below
    `MK_BAND_ONSET_D`, true cliff re-derived at d ≈ 32, so dashes read as discrete marks riding
    the rulings rather than abutting into an unbroken run). Mid/high Density unaffected.
- **11-amended — the crosshatch cap's onset: retuning it has been MEASURED INFEASIBLE this round.**
  Every onset setting that restores tone authority at Density 220 breaks the coverage calibrator
  the cap exists to satisfy, and the cylinder never reaches meaningful authority at that density
  under any setting (W-36f, closed MEASURED/PARKED, no code shipped). **Jay's call is still owed:
  accept the trade as inherent, or fund a different mechanism (tone acting on crosshatch angle or
  pen weight instead of cell size)?** Nothing in round 4 pre-empts this.
- **T2-4** — unscheduled follow-up, not yet scoped.
- **T2-5 clause (b) — the `L0` 1.16 → 1.05 seam-overlap trade.** Measured but not shipped in T2-5;
  Jay's ruling owed on whether to take the tighter seam bound.
- **T2-6's residual gap** — the graded band comb narrows the bare strip at the bottom of a wave
  band but does not close it; whether the remaining gap is acceptable is judged by eye, not a
  bar, and is not settled by this release.
- **W-38's "Min rulings" control is docked-panel-only — the ctxbar Style flyout never got it**
  (found live at the round-3 merge: `context-bar.js`'s Style flyout only builds the Fill Style
  select + `FS.styleParams(law)` collapse sub-controls + Angle/Density; it never reads
  `MAPPER_CONTROLS[mapper]`, which is where `D_FACETFLOOR` lives in `scene3d-panel.js`).
  Confirmed live: the caveat paragraph and Angle/Density both render correctly on both
  surfaces; Min Rulings renders only on the docked panel. Not a regression, not tested by any
  landed unit either way — a real completeness gap in W-38's own scope, disclosed rather than
  fixed at merge. Not blocking (Min Rulings still fully reachable from the docked panel).

Nine 3D-fill-audit decisions from round 2 are frozen and must NOT be implemented at merge or by a lane; each
needs a call. In `docs/3d-audit/lane-reports/MERGE-plan-r2.md` §7 and `LEDGER.md`: **(1)** W-06 max
density / T4 · **(2)** `penStipple` mark class / U6 · **(3)** ground-plane density after W-15c ·
**(4)** F1 "which white did you mean?" · **(5)** W-27c-0a — which defect do you mean: the thicker
line (already inside one pen width at 0.783/0.849 mm) or the smear · **(6)** W-36's budget
convention (a three-way choice, not a yes/no) · **(7)** F-14 graded — close as by-design, or expose
`FACET_MIN_RULINGS` · **(8)** W-34 Fix C, cone apex-band warping (a look change to exact geometry) ·
**(9)** W-32 Rank 3/4, refine the fill border to the true silhouette (which would also satisfy
W-35) — **DECIDED (round 4), amended to B: RESOLVED.** The fill was already correct (≤0.01 pen
of the true silhouette on every measured cell); the drawn outline — a mesh-chord polygon inscribed
in it — fell short by up to 0.72 pen, which is what read as a ruling breaking out past the border.
Shipped: the outline is refined onto the analytic silhouette for convex charted primitives (torus
excluded, filed as its own follow-up). Worst overshoot 0.72 → 0.02 pen; fill ink byte-identical.
**Correction to the round-2 framing:** it satisfies only W-35's outer-edge-fidelity half — the
spiral's alternation (W-35b's own FU-2) is untouched and remains open. (W-32 Rank 4,
`docs/3d-audit/lane-reports/W-32r4-plan.md`, `W-32r4-impl.md`)
Details for 1–7 below and in `docs/audit-remediation-todo.md`.

Seven audit decisions (full options in `docs/audit-remediation-todo.md`) plus two design
questions. Do not start these without a decision:
- **3D fill audit — W-06 max density (2995 → 529 mm ink).** Accept the lighter mkDashRamp max as
  final, or restore the band in a follow-up unit (T4)? *Recommended: CONDITIONAL — sign off the
  lost byte-identity (the old max was the slab defect at higher density), but not the ink
  collapse; T4 should bring the max back to >= 1500 mm.* If the lighter look wins, mkDashRamp
  becomes the lightest of 12 mark laws and its roster text drops to "dot → dash".
- **3D fill audit — U6 `penStipple` mark class.** Recategorize `'dot'` → `'hatch'` (a visible
  picker re-categorisation), or keep `'dot'` and record the known mismatch? U6 cannot proceed
  until decided.
- **3D fill audit — ground-plane density after W-15c.** Confirm the ~2.5× denser ground hatch at
  defaults (ink 12164 → 30215 mm) as intended, or exclude the ground from the solo-orientation
  carrier gate? The app's own default scene is unaffected (its ground carries a style override).
- **3D fill audit — F1 "which white did you mean?"** No F1 screenshot exists in the repo; the
  current working theory is a 41.7 × 6.6 mm bare strip on the lower front torus. A bench look
  would confirm before F1-placement's evidence is judged.
- **3D fill audit — W-27c-0a: accept "improved, not fixed"?** contourSlice blob width dropped
  3.35 → 2.10 mm (torus) and 34.5 → 14.85 mm (sphere) against a 0.9 mm target. Iter-4 (re-scoped
  crowding cull) goes first regardless; the residual is routed to W-27c-0a-2 either way.
- **`torus/crosshatch` needs the boundary-ends exception the sibling cell already has**
  (`3d-scene/unwire-highlight`). With the phase-stepped tone ladder, `scene3d-fill-boundary-ends`
  reports one free end of 1.48 mm on `torus · crosshatch`. That end is at x 122.6 — the exact
  coordinate, on the exact latitude ring, that the file's own `ALLOW` table already names and
  permits at 2.0 mm for `torus · contour` ("the near and far sheets meet TANGENTIALLY, so a
  0.35 mm raster cannot separate them"). Crosshatch's second family IS the contour family
  (`emitSecondary(+90)` → `emitFamily('a')`), so the exception belongs to the (primitive, family)
  pair and the table is keyed on (primitive, mapper). The even ladder now keeps that ring at every
  phase origin tried (0, 0.25, 0.35, 0.4, 0.5, 0.6, 0.65), which is expected: even spacing covers
  the whole index range where a bit-reversed subset could skip it. Decide: add
  `'torus/crosshatch': 2.0` to `ALLOW` (and let the meta-test's exception count follow), or ask for
  a different remedy. The test was left RED rather than edited.
- **The lit-cap pitch bar is stated in parameter space, measured in projection**
  (`3d-scene/unwire-highlight`). `scene3d-appdefault-lit-floor`'s "no gap wider than
  litMaxPitchPen × pen" now measures 5.60 mm against a 4.68 mm bar (was 4.47 mm). Its `QUANT = 1.3`
  slack was granted, in the test's own words, "because the ordered dither's rank quantization
  legitimately leaves the occasional DOUBLE step" — i.e. it was calibrated to the mechanism that
  has been replaced. With an evenly spaced family the parameter-space pitch is exactly
  `1/litFloorCov`, but equally spaced meridians do NOT project equally: on a sphere their projected
  pitch is widest at the centre of the disc, so the widest lit-cap gap is now the uniform pitch seen
  at its widest point. Stage 0 (every ruling drawn, perfectly even by construction) measures the
  same effect: worst bare gap 2.25 mm against a p50 nearest-ink of 0.99 mm. Honouring the bar in
  PROJECTION means raising `litFloorCov` ~1.5×, which is a tone change, not a spacing fix. Decide:
  restate the bar in projected millimetres, lift the lit floor, or accept and re-baseline.
- **AUD-07** — revive vs delete the orphaned Playwright screenshot suite (baselines ~3 months
  stale, runs in no CI job); either way, `mask-shift-drag.spec.js` must join `test:e2e`.
- **AUD-10** — delete vs adopt the dead 16-component "Phase 1" library kept green by 16 tests.
- **AUD-11** — destination for the 85 MB example + the history-rewrite proposal
  ([APPROVAL GATE]; the untrack step already landed under AUD-20).
- **AUD-15.2** — drop `tests/` from the version-bump hook trigger?
- **AUD-16** — license choice; the public repo has no LICENSE (cheap, arguably urgent).
- **AUD-18** — multi-tab storage coordination scope.
- **AUD-19** — cache strategy (every version bump busts all ~184 script/CSS URLs per visitor).
- **Text's Curves toggle is inert by design** — glyph outlines arrive already bezierized and
  the engine deliberately does not re-fit them. Making Curves-off actually de-curve a glyph is
  a text-specific change. Held by the ratchet in `curve-baseline.test.js`. Decide: hide the
  control for text, or build the de-curve.

## Done

- **jsdom 31.3 and Playwright 1.66.1 (2026-12-30, branch `fix/deps-jsdom-playwright`, PR #272).** Pinned the test loaders' `matchMedia` and pointer-capture stubs and bumped the nightly visual image. Open: Dependabot does not change that image tag, so each Playwright bump fails R-38 until someone edits it.
- **Nightly stability (2027-01-02, branch `fix/nightly-stability`, v1.5.96).** Two product bugs behind nightly flakes: value chip select-all after a slow tap, and the 1 px inline Pattern Designer canvas on phones. Browser tests serve Tailwind and the fonts from the Playwright server. Not proven, left alone: fixed sleeps in `targets-modals`, `target-audit-guards`, `ctxbar-menu` and `targets-ctxbar` (`retries: 0`), which passed under a 1 s forced delay.
- **Main coverage red (2026-12-30, branch `fix/coverage-red-main`).** Two tests added in #267 and #269 passed on PRs and failed under coverage on main. Reworked `reaction-diffusion.test.js` (600-iteration cap) and `iso-voxel-shadow-perf.test.js` (queue limit instead of CPU ms). Known gap: the cap on the per-face `union(parts)` call in `iso-voxel.js` has no witness. Five Playwright flakes are fixed on the same branch. The flaky `targets-controls.spec.js` "fit non-regression" test is replaced by two tests on the settled layout; `canvas-share.spec.js` owns the iPad share floors. Open: the darwin cells in `target-baseline.json` are stale (all 11 `default` cells fail locally), and linux has no baseline, so the target audit is record-only in CI. The cause of its 4.5 share reading on webkit-ipad-portrait is not known.
- **Nightly red on main (2026-12-12, branch `fix/nightly-main-red`).** Pen Paint (#257) added a rail slot: seven linux visual baselines refreshed (toolbar only, matched the CI actuals pixel for pixel) and the touch-wide rail drops Pen Paint (`TOOL_RAIL.touchWide`) so the canvas share with both panes collapsed is back above 75 %. Guards: `tests/e2e/touch/canvas-share.spec.js`, `tests/e2e/touch/drawers.spec.js`.
- **Topoform modifier stack UI (2026-12-06, branch `w5/e-mesh-modifiers`, team E4 U3).** Topoform panel Modifiers section (`meshModifierList` control, noise-card rows, arrow reorder) over `params.meshModifiers`; Noise Displace reads the shared Noise Rack (`noiseList` source `flowfield`, gated by `NoiseRelevance.topoform`) with the rule own `noises` first, else layer `params.noises` (topoform.js `buildMesh`). Tests: `tests/integration/topoform-modifier-stack-ui.test.js`, `tests/e2e/topoform-modifiers.spec.js`.
- **Pendula + Lissajous into Harmonograph (2026-12-06, branch `w5/e-harmonograph`, v1.5.81).** Study sections 5.1 and 5.5. Harmonograph panel gains Machine, Motion Rack and Close Lines (always on; no mode switch). `HarmonographMigrations` (src/core/algorithms/harmonograph-migrations.js) holds the Lissajous mapping (t_h = t_l / 2pi: freq unchanged, damp x 2pi, phase rad to deg, amplitude 0.4 x short paper side, truncate to plotStart/plotEnd), the preset id map and the 5 -> 6 step; `LEGACY_TYPE_MAP` resolves `addLayer('pendula'|'lissajous')`. Saved user presets convert in preset-sync, preset-bundle, the gallery store and the panel lookup. Not ported: Lissajous adaptive loop-tip refinement (Samples covers it; parity max 0.21 mm). Old-output fixtures in tests/fixtures/harmonograph-merge/. Screenshots: archive/decision-support/2026-12-06-team-e-shots/e1-harmonograph/.
- **Spirograph Randomize (2026-12-06, v1.5.84).** Randomize rolled teeth uniformly; the period cap (80) left an open tail for 36 of 60 seeds, 10 had notched/aliased edges (mostly star main). Fixed: no cap, sample floors (16 per pen turn, 24 per polygon/star point), `applySpirographBias`. Test: `tests/integration/spirograph-randomize-sweep.test.js`. Finding, not fixed: Randomize leaves the preset dropdown on the old preset name. Sharp polygon/star corners still come from scaling the gear with the polar radius, not true edge rolling.
- **Spirograph draft sampling (2026-12-06, v1.5.84).** The draft step count scaled with resolution and loops only (about 36 samples per polar loop, 7 per pen turn in the Default preset), so draft previews showed notched, wobbly loops. Draft now floors at 16 samples per pen turn (`MIN_SAMPLES_PER_TURN`); full renders are byte-identical (fixC hash unchanged). Test: `tests/unit/spirograph-draft-sampling.test.js`. Not done: the full-detail curve still scales each gear with the polar radius of the main shape, so it is not a true polygon roulette; left as is because the shipped look depends on it.
- **Main CI fixes (2026-12-05, branch `fix/main-ci`, v1.5.78).** Main Tests red on every push and nightly since #219. Causes: (1) Topoform Hidden Lines = Remove called `occludeSegments` once per segment, re-filtering and re-boxing every occluder each time (5.2 s in Chrome, 83 s in jsdom; the control sweep drives it). Batched: 0.5 s, byte-identical (5 hashed cases). (2) Reaction Diffusion's Randomize regenerates and its gen-a test exceeded budgets under coverage on hosted runners; interior-cell fast path in `runGrayScott` (bit-identical, pinned hashes), 1.8x faster under coverage. CI looks ~1.6 to 2.6x slower than an M-series Mac under coverage. (3) The control-sweep roster split by index put five heavy sweeps in one file (115 s locally, past 240 s on CI); now a cost-balanced greedy split over six files with a guard test. (4) TUX-038 tapped the label box centre, which in the wrapped Center Offset X label is the new Reset to default dot. Follow-up: refresh `scripts/test-shard-weights.json` from hosted coverage blobs after merge (roster weights are stale; four new files are unweighted).
- **Algorithm picker pane (2026-12-06, branch `claude/funny-montalcini-daa6a7`, v1.5.87).** "Start from algorithm" on the empty-sheet card opens a near-full-window pane (mockup Option G) instead of the `#lvl-algo-submenu` dropdown. Module `src/ui/shell/algorithm-picker-pane.js`, tags in `src/config/algorithm-tags.js`, copy in `src/config/onboarding.js`, CSS in `components.css` / `motion.css`. Colours and icons come live from `getAlgoMenuColor` / `getAlgoMenuIcon`; Starter looks are the first three real presets of the type, rendered lazily by `StartPageArtRenderer.renderPreset`; Start goes through the new `ui.addAlgorithmLayer(type, { presetId })`. Recently used = `SETTINGS.recentAlgorithms`. Tests: `tests/unit/algorithm-tags.test.js`, `tests/unit/algorithm-picker-pane.test.js`, `tests/e2e/start-from-algorithm.spec.js`. Screenshots: `screenshots/algo-picker-pane/`. Run log: `docs/runs/algo-picker-pane.md`.
- **Start card layout (2026-12-06, branch `w5/onboarding-layout`).** The "Start your drawing" card puts Start from algorithm upper left and Import upper right (fixed 2x2 grid; action order in `src/config/onboarding.js`). E2E asserts the positions at 1440 px and 820 px. Screenshots: `docs/runs/w5-shots/teamA-*.png`.
- **Geometry pipeline refinements.** Updated Polyhedron topology, deformation and vertex masks, balanced Raster-Plane normal-map integration, and tuned the Spirograph factory preset. Old files continue to use the existing parameter fallbacks.
- **About panel touch-guard fix (2026-11-29, branch `fix/about-touch-modifiers`, v1.5.56).** Main CI after #199: `touch-static-guard` R10 flagged a raw `e.shiftKey` in `src/ui/modals/about.js` (baseline 0). Now uses `Vectura.InputModifiers.readModifiers(e).shift`; the unit test loads `input-modifiers.js`. Also `plotter-panel-css` (no text under 15px: the plotter rule scans from the machine-tools marker to EOF, so the appended About block counted) and `reduced-motion-compliance` (unknown keyframe; global guard must be the last reduce block): About CSS moved above the Send to Plotter section, motion rule moved above the guard, keyframe registered. Lesson: run every test that reads `components.css` / `motion.css` after a skin change.
- **About panel (2026-11-29, branch `feat/about-panel`, v1.5.55).** Help ▸ About Vectura Studio: option E of the five mockups (Meridian-native modal, drifting wavetable header) built on `UI.overlays.Modal`; module `src/ui/modals/about.js`, copy in `src/config/about.js`, CSS in `components.css` / `motion.css`. Version = `Vectura.APP_VERSION` (package.json, the version on GitHub `main`; git tags lag, e.g. latest tag v1.5.0). Owner asked for no space in `VECTURA.STUDIO` (one button, one text run; e2e measures a 0 px gap). Easter egg: Shift+Click the wordmark toggles to mockup A (retro splash) and back. Verified in Chromium (dark and light skins). Tests: `tests/unit/modals/about.test.js`, `tests/e2e/about-panel.spec.js`.
- **Layer Effects (2026-11-25, branch `feat/layer-effects`, not merged).** Waves W0 to W5. Engine: `layer.effects` (top level), registry and kernels in `src/core/effects/`, `Vectura.Falloff`, adaptive resampling with a stage cache, format v3. UI: `Algorithm | Effects` tabs with Mirror-style editors for Ripple, Jitter, Twist, Taper, Clip, Noise displace (full Noise Rack) and Mirror (the real Mirror panel), canvas guides and handles, Layers fx badge and effect rows, `Option/Alt`-drag move and copy with a touch chooser, five context menus, the Effect menu, `Shift+Alt/Option+E`, Edit Cut/Copy/Paste, Hide all effects chip and export warning, Expand effects, Scale effects… and the Transform option. Mirror is an effect: insert points removed, legacy containers migrated on open (corpus of 19 files: 17 converted, 2 kept as "legacy mirror"). Design system: shared `vx-*` components, `--fx-cat-*` tokens in all skins, noise type picker, `DialSlider` across algorithm panels, paired sliders, falloff blocks (wavetable dampening and Horizon through `FalloffBlock`). Group effects export to SVG and run on drawn curves. Env note: `test-queue` (2 of 18) and `scene3d-mono-laws-v2` (11 of 46) fail in the agent sandbox on the unmodified base too; confirm on the owner's Mac and CI.
- **Scene 3D review (2026-11-04, branches `3d-review/integration`, `3d-review/docs`, v1.5.46).** Multi-unit review of the 3D Scene Studio: swap-to-3D builds the full scene tree; gizmo tracking fixes; live boolean Union / Subtract / Intersect and group Style; Receive shadow; Camera section; Insert-menu 3D entries; Contour fill hang fix; load clamps for extreme values; drag refusals; label and scale cleanups. Docs: CHANGELOG, README, Help Guide 3D Scene section. Assessments (no code changed): SVG import plan, topoform / polyhedron overlap audit.
- **Cloudflare deploy prep (2026-11-28, branch `chore/compact-example-files`).** The 81 MB `examples/rain-nice-silhouette.vectura` broke Cloudflare's 25 MiB per-asset cap. Finding: three examples were legacy saves (number-array pixels plus unreferenced noise images: 3 of 4 in rain, 1 of 1 in spiral-wavestar). Re-encoded through `Vectura.ImageCodec` and pruned to the images referenced in `state` (round-trip byte-identical; rendered old vs new in the app: rain pixel-identical, the other two identical apart from toolbar anti-aliasing). Added `npm run build` (`scripts/build-dist.sh` to `dist/`, fails on any file over 25 MiB) for `wrangler.jsonc`. Follow-up in Later: save writes every loaded `NOISE_IMAGES` entry, not just referenced ones.
- **Flaky-test cleanup (2026-11-25, branch `fix/flaky-tests`).** Surveyed 267 Tests runs since 2026-10-25; a test counts as flaky only if it failed and passed on the same SHA. Fixed: target-audit-guards clipping guard (header `transition:none`; WebKit verified locally on macOS 25/25), Start Page no-idle-rAF (poll for a quiet 2 s window), dev-mode-plates (`vi.waitFor` on the reveal), Scene3D boolean group gizmo (product race: drag rebuilds a dropped identity transform; e2e waits for hit-test + compose), hyphae corpus canary (pinned seed; product quirk logged as PRH-141). The older WebKit touch flakes (canvas-share C, value-entry e, R8 modals, pinch, pen-finger, tooltips g, context-menus b, add-layer A, Pattern Designer pinch) passed 6/6 each on real WebKit and have not recurred in CI since 2026-11-19: left unchanged. Not flaky: test-shard-plan weights (fails deterministically when a new test file lacks a weight).
- **Start Page: one-time plate-lines backfill (2026-11-25).** Existing Recents entries (PNG/no thumb, stored doc, no `plate`) get plate lines without a reopen. `Vectura.StartPagePlateBackfill.run({ store, renderer, plateLines, yieldFn, shouldAbort, log, version })` (`src/core/start-page/plate-backfill.js`): re-reads each entry, `getDoc` -> `StartPageArtRenderer.renderDocument` (plain export SVG, what `StartPagePlateLines.build` expects; paper = entry.paperColor else the render's) -> `store.setPlate(id, plate, { onlyIfAbsent, notify:false })` (plate only; lastOpened/addedAt/name/hash/thumb/bytes/cleared untouched; no-op if the entry vanished), then ONE `store.notifyChanged()` so plates redraw once. Marker: `store.getMeta/setMeta('plate-backfill')`, a `__meta:` record in the `docs` object store (never enumerated, so no IndexedDB schema bump), written after the pass even when entries were skipped or failed; failures are warned once and not retried; an abort leaves no marker. Trigger: `RecentsController.scheduleBackfill()` called from `app.js` after the first refresh, `LIMITS.plateBackfillDelayMs` (4 s) then idle-yielded per entry; off under `navigator.webdriver` / jsdom or without the renderer. Tests: `plate-backfill.test.js` (real store over fake IndexedDB), `recents-plate-thumb.test.js`. Not visually verified.
- **Start Page: plate lines for dense works (2026-11-25).** Owner call: a dense work (statue.vectura) over the 250 KB SVG-thumbnail limit got a blurry upscaled 512 px PNG plate that cannot draw in (draw-in strokes polylines parsed from SVG). Decision: keep the PNG for the Recents menu AND store, display-only, a reduced-fidelity vector `plate` on the entry. `Vectura.StartPagePlateLines.build(exportSvg, { paperColor })` (`src/core/start-page/plate-lines.js`): `StartPageArtGeometry.parseArtSvg` flattens the export (cubics included), rescales the viewBox long side to 2600 units, `GeometryUtils.simplifyPath` (RDP, not Visvalingam: its tolerance is sqrt-area, 3-5x weaker) at the finest of 0.25/0.35/0.5/0.75/1.0 px (2 units per px) whose output is <= `LIMITS.plateLinesBytes` (600 KB), 1 decimal, one absolute `M x y x y ...` path per line (art-geometry parseD reads every command as absolute; ink.js `goodAttr` rejects attribute values > 200,000 chars), `stroke-width="0.3"` kept as the relative multiplier; null when nothing fits. `recents.js buildThumb` returns `{ thumb, plate }`; `recents-store.js` carries `plate` (cleanPlate, `plateBytesMax` 640 KB, copied in publicEntry, dropped with the thumb past `entriesMax`); `art-source.js workArt.getSvg` prefers an SVG thumb, then `plate` (ground stripped like a thumb), then the document render, then the PNG `<image>`. Measured on a 300-line proxy: 537 KB export -> 447 KB at 0.25 px in ~55 ms. Finding: a plate-lines SVG over `RASTER_OVER` (250 KB) mounts as a canvas tile, but draw-in plots the parsed polylines on its own overlay canvas, so it still animates (characterization test in `start-page-ink-mount.test.js`); no ink.js change. Tests: `plate-lines`, `plate-store`, `plate-art-source`, `recents-plate-thumb` (unit/start-page), config LIMITS pin, ink-mount canvas plot. Not visually verified in the running app (no browser on the implementing machine).
- **Bottom pane tidy + Mathematical Model copy (2026-11-25).** `.bottom-pane-bg-slot` is a right-aligned column (stats grid over the Plot Physics table, max 420 px); `.formula-val` wraps (`overflow-wrap:anywhere`). `FormulaPanel.updateFormula` stores the model as plain text on a `#formula-display` JS property (not a data-* attribute: that mutation broke the Start Page no-idle-rAF test) and renders a `.formula-copy-btn` handled by one delegated listener (clipboard API, textarea fallback). Tests: `tests/integration/formula-copy-button.test.js`, three new cases in `tests/e2e/bottom-pane-desktop.spec.js` (not run locally: Playwright browser download blocked in the agent VM).
- **Start Page: big works get plates; multi-file open (2026-11-13, branch `fix/start-page-large-works`).** Owner report: statue.vectura opened but made no plate. Finding: its plate existed but errored ("no stored copy to draw from") and collapsed to 28 px; the doc copy was refused by Recents (`docsMaxBytes` 40 MB) because Save wrote noise images as JSON number arrays (244 MB on disk, ~75 MB compact; two identical 2048×1143 images). Decisions: lossless `rgba8-base64` + `sameAs` dedupe via `Vectura.ImageCodec` (sync, so Save keeps its user activation; PNG/deflate not taken: async and, for PNG, alpha-premultiply risk); legacy arrays still decode; Recents compacts before measuring; plates fall back to the raster thumb, and a work with nothing stored gets a visible missing-art plate; `openVecturaFiles` opens files in order and awaits each Recents record (the thumb is taken from the canvas). Measured: statue 244 MB → 12.9 MB, stored copy 13.5 MB. Not done: images no longer referenced by a layer are still saved (`NOISE_IMAGES` is saved whole).
- **Scene3D Transform & Seed reach the ink (2026-11-11, branch `fix/scene3d-transform-seed`).** Owner report: both did nothing. Findings: the group Transform was never applied (Engine._composeSceneGroup had no post-transform); Seed did change surface-locked ink but the reach table greyed the field on the default scene; the salt is not the layer UUID. Decisions: transform the finished ink about the page centre in a wrapper around the compose (memo, caches and pose snapshot stay untransformed); surface ladder is seed-live; scene children hide inert rows; gizmos draw through the Transform's linear part and drag deltas go back through its inverse; the spin ring blits through a rigid Transform and stands down under a Scale (a raster cannot keep stroke weight there). Not done: the directional sun handle's offset direction does not turn with a Rotation. No SCENE_VERSION change.
- **Start Page: live 3D models restored, animate-in on scroll (2026-11-13, branch `fix/plate-model-orbit`).** Narrows #171: only `scene:` 3D pieces are still plates; Topoform / Spiralizer / Terrain / Polyhedron are drag-to-rotate `StartPageOrbit3D` models again (orbit3d.js restored, `ORBIT_SWAY` back). Plate / band / community / picks draw-ins are deferred to `StartPageMotion.whenVisible` (30 %), once per page view. Header crumb removed.
- **Start Page: 3D pieces are still plates (2026-11-11, branch `feat/plates-static`).** Owner call: 3D rotation on a plate is no good; an Object 3D / Scene 3D is framed on the plate for visual interest and rendered normally with the shared animate-in, no drag. Plates (`plates/layouts.js`, `section.js`), the Portfolio band and the cover no longer mount `StartPageOrbit3D` / `StartPageSceneOrbit`; `art.is3d` marks the piece (square plate aspect, `data-3d`) and the ink tile uses the new `focus` fit (`art-geometry.js focusInfo`: the box of the cells holding real ink, so ground-plane edges do not shrink the object; `START_PAGE.PLATE_3D` pad). `scene-orbit.js`, its specs and its CSS removed. Dead code removed in the same branch: `orbit3d.js mount()` and specs (module is now a detector only), the `ink.js` alternate-pose cache, `StartPageArtRenderer.sceneSession` (+ sliced work, `scene-session.test.js`), `art.getScenePayload`, `SCENE_ORBIT` / `ORBIT_SWAY`; PRH-128 closed as obsolete. Strokes mostly outside the 3D frame are dropped (`focusSvg`).
- **Scene3D spin: 72 of 72 angles and sliced plate poses (2026-11-09, branch `perf/scene3d-instant-drag`).** (1) Frames: the first ~4 MB of landed frames stay exact Float64 (installable); the rest are PLAYBACK ink (`ComposeJob.quantizePacked`: finished ink only, Uint16 steps from each path corner, step max(0.005, extent/65000) mm so <= 0.0026 mm for paths up to 325 mm, no raw copy). A playback frame is never installed (`installSpinFrame` refuses `exact === false`); release on one leaves `layer._spinHold` (its raster stays up) and runs the ordinary worker settle (`generateAsync`, now `lazy` with the finished ink unpacked in 4 ms slices), then `_spinHoldResolve` hands the layer to `_spinShown`. Alternative not taken: re-composing the exact frame in the ring's own worker (same cost, more state). (2) Low-res tier: `frame.rasterLo` for every angle (`sceneSpinLowResMB` 8 / mobile 5; density chosen to fit, floor `sceneSpinLowResMinScale` 0.15; it holds what `sceneSpinTotalMB` leaves after the drawings and the sharp window), made in idle slices when no sharp raster is wanted; the drag draws sharp > low-res of the same pose > nearest sharp of another pose. Budgets: 24 vector + 8 sharp + low-res = 40 MB total (12 + 5 + rest of 22 mobile). Measured 72/72: sphere 10.8 vec + 17.9 lo, box 14.2 + 15.7, two objects 23.0 + 8.1 MB; drag 100 fps. Known: tests/integration/start-page/perf2-defer.test.js 'paper swatch thumbnails' fails at HEAD too (not from this branch). (3) Plates: `finishPose` in `art-renderer.js` unpacks the lazy worker result in slices, skips `computeAllDisplayGeometry` for a scene-only document (it re-ran `_applySceneCurveFinish` on the memo hit: 49 ms/pose, 66 % of the pose's main-thread time), and builds the SVG with `ExportSvgBuilder.snapshotSteps` / `documentSteps` (generators; the sync builders run them to completion, so the bytes are the same); slices are 4 ms (`StartPageArtRenderer.tuning`) and wait 120 ms after a scroll / wheel / pointer / touch / key event. Measured: see CHANGELOG. Not done: (a) the first pose of a plate (engine build + first compose, 0.6-1 s) and each plate's initial document render are still one long task apiece (a worker-side engine would fix both); (b) one long path (a 2500-point silhouette) still makes a 12-23 ms snapshot slice about once per pose, and V8 major GC pauses of 30-60 ms remain (allocation of point objects: a typed-array stroke path would remove both); (c) Paper swatch thumbnails (25-95 ms each) still run in the first seconds after the Start Page shows; (d) the sharp raster window is 2-3 frames at 8 MB, so a very fast drag is served by the soft low-res tier: sharp rasters are made at about 7 per second on the main thread (an OffscreenCanvas worker raster would lift that).
- **Scene3D spin: Paper thumbnails and measurements (2026-11-09, branch `perf/scene3d-instant-drag`).** CDP profile of a baking sphere+mezzo showed the last long task was the Paper panel filling every swatch in one idle task (`afterEditorCover` -> `thumbDataURL`, 0.8 s; each swatch 25-95 ms). Fix: `UI.utils.idleSteps` (one item per task, waits on `Renderer.spinBusy()`, 1.5 s calm after a busy spell). Not done: a single swatch is still 25-95 ms of `buildChunk` (feather + pit mask a 96 px swatch does not need); slice it or draw the swatch from a smaller chunk if the idle-time tasks matter. Start Page plate bake: each pose landing is a 70-155 ms main-thread task (`art-renderer` compose finish: `_applySceneCurveFinish` curve fit about 40 %, `buildSvg` / `buildExportSnapshot` about 35 %), so a plate still hitches while baking; the drag itself is clean. Harness note: a mid-drag vertical wobble of more than 5 degrees of tilt leaves the ring by design (fallback counter 1, p95 about 35 ms), so ring measurements drag horizontally. At the 24 MB cap a mezzotint sphere bakes 37-39 of 72 angles (10 degree spacing).
- **Scene3D spin review fixes (2026-11-09, branch `perf/scene3d-instant-drag`).** Decisions: (1) frames stay Float64 (exactness of the kept geometry beats 2x frames; the 24 MB cap bakes ~35 of 72 angles for a mezzotint sphere, coarse pass first = 10 degree spacing); alternative kept in mind: Float32 for display plus an exact swap-in compose. (2) `finishSceneAsync` derives the current key through `sceneJobOnly` (never the memo) and `_composeSceneGroup` cancels an in-flight settle when a different state composes (`_sceneAsyncKey`). (3) Raster validity = `_spinViewNow` (scale, dpr, offsets, canvas size, style signature); alternative not taken: rastering the full document extent (unbounded size at zoom). (4) Pitch rule: pitch follows the pointer; the ring serves a free-orbit gesture within `SPIN_PITCH_EPS` = 5 degrees. (5) Start Page ring re-centres on home (grid-aligned so drawn poses are re-used). Profiled the 54-67 ms first-entry task with a CDP sampling profile: `_recomputeSceneHoverHint` -> `_sceneCandidatesAtPoint` -> `_scenePickFaces` (assembleScene, ~21 ms) + a convex hull over every vertex (~8 ms plus the collection); now cached per composed ink and warmed in idle (`_pickWarm`). Other main-thread costs seen while a ring bakes are not spin: the Paper panel thumbnails (`thumbDataURL`, 0.6-0.8 s, paper-texture.js) and the first scene compose (1 s). Follow-ups: Paper panel thumbnail work should be chunked or lazy; plate bake in the headless harness is slow (about 10 s per pose with main-thread tails of 60-70 ms), so a plate measurement needs a completed ring.
- **Scene3D spin: gesture stalls, memory, plate drag (2026-11-08, branch `perf/scene3d-instant-drag`).** Findings: (1) the gesture-start/release long tasks were the canvas flush of the full vector re-stroke of a dense scene (hover state change, and the redraw after the blit ends), 60-140 ms; NOT hashing (the compose key is under 1 ms, measured). Fix: a settled scene whose ink is a baked frame redraws from that frame's raster (`_spinAdopt` / `_spinIdleFrame`), guarded by ink identity, settled key and raster zoom; the hash-free gesture path (`installSpinFrame` trusted + `knownKey`) is kept as hygiene. (2) The plate "scales with pose count" slowness was a harness artefact plus design: with the Tailwind CDN blocked `#viewport-container` grows 6 px per frame (resize loop), and a plate stopped baking after ~20 s parked, so rings never completed; in-flight pose tails (parse/raster, 60-150 ms) also landed mid-drag. Fixed: tails wait for the gesture, ring bakes to completion, per-move layout read and pose scan removed. (3) Memory: Float32 ink, raw/finished dedupe, 24+16 MB budgets (12+10 mobile), raster window of a few frames with drag-direction prefetch, density cap. (4) Bake order is coarse (every 10 degrees) then fill. Follow-ups: Int16-quantized ink if 24 MB is still too much for heavy multi-object scenes; OffscreenCanvas rasters in a worker; adaptive raster density so a very large viewport still fits 4 rasters.
- **Scene3D pre-baked spin (2026-11-08, branch `perf/scene3d-instant-drag`).** Decision: bake exact compose frames over yaw (`Scene3D.SpinRing`, worker pool via `ComposeClient.create()`) and play them back as cached rasters (`Renderer._spin*`, drawImage) instead of approximating or removing rotation. Prototype first: drawImage of a pre-rastered canvas hit 60 fps in headless software raster against 48 fps for the full vector draw (a ImageBitmap path stalled 0.6 s on first use). Raster must be flushed (one-pixel read) at raster time or the first drawImage pays the stroking. Memory: curve metadata (JSON, pick polygons) dominated a frame (4 MB per sphere frame), now interned (about 0.6 MB). Plates bake through the same worker compose (`sceneSession`), drag never renders. Follow-ups: pitch ring (2D grid) if locked pitch hurts; rasterizing in a worker (OffscreenCanvas) to remove the idle top-up slices; ring for sceneObject yaw gizmo.
- **Scene3D instant drag (2026-11-08, branch `perf/scene3d-instant-drag`).** Profile (Node 24, mezzoRegion sphere, law draft tier): 100 % of a drag frame is the generator (`lawMezzo` -> `streamFamily` -> `inv` / `sampleAt`, `memoTrig`, `projectPoint`); the mono laws walk streamlines in SCREEN space, so there is no rotation-invariant mark set inside the generator to cache (a rotated sphere's exact render is ~90 % pixel-identical, but its marks are re-seeded, and light is world-fixed). Fix: `Scene3D.PosePreview` (`src/core/scene3d/pose-preview.js`) lifts the settled ink to object space once per full compose (`Engine._composeSceneGroup` -> `group._scenePose`: sphere analytic / box slab ray-cast, ground marks to y = 0) and a pose-only preview frame warps it (3x3 matrix per vertex, facing cull, centre-mirrored copy for the hidden side, ground clipped by the object's current silhouette). Eligibility: one sphere or box, everything except object transform and camera angle / zoom equal to the settled scene (`SETTINGS.scenePoseWarp = false` disables). The full / release compose is untouched. Start Page: `sceneSession.preview(pose)` + a drag preview in `scene-orbit.js` for heavy scenes. Measured: see CHANGELOG. Test: `tests/unit/scene3d-pose-preview.test.js` (counters: no generator run, no re-lift; warp extent vs exact; non-pose refusal; release byte identity). Not done: a Worker for the release compose (it is still one synchronous task after the settle timer), path-level Start Page drawing (the 40 ms is `buildExportSnapshot` + SVG), other primitives (cylinder, torus, imports), multi-object scenes, a light-aware tone for the mirrored side.
- **Mono fill draft cost (2026-11-06, branch `perf/mezzo-draft`).** Diagnosis (CPU profile, `toneLaw: 'mezzoRegion'`): `inv()` (Newton inverse) was about 75 % of `emit`; `attachFields` built a 133x133 screen raster every frame that `lawMezzo` never reads; `makeCtx`'s 97x97 chart lattice and fallback seeds ignored the draft (`MONO_DRAFT_PEN_SCALE` only coarsened the pitch); `faceMonoLines` ignored `lawDraft`. Fix: lazy `attachFields` (built on first `depthAt` / `gradZ` / `lightDir` read; `diag.fieldBuilds`); `MONO_DRAFT_LG_SCALE`, `MONO_DRAFT_LAT_MM_SCALE`, `MONO_DRAFT_SEED_STRIDE_SCALE` (`MONO_DRAFT_SUBSTRATE`, scene3d.js) passed as `substrateDraft` on the law tier only (lattice 96 -> 48, refine 0.75 -> 1.5 mm, seed stride 2 -> 4); `faceMonoLines` applies the draft pen scale and substrate. Dropped: reusing walk samples in `streamFamily` (the Newton seed differs, so byte identity is not guaranteed). Measured law/full ms: mezzo sphere about 235/430 -> 190/405, box about 645/680 -> 200/530, plane about 570/590 -> 235/620; default fill unchanged. Identity: `test:visual` unchanged (110 passed); `tests/baselines/golden-values/scene3d-mono-draft-substrate.json` pins full-tier hashes for mezzoRegion sphere, box and plane and etfKang sphere, plus the field accessors, recorded from the pre-change tree on x64 and arm64 (Node 24). Test: `tests/unit/scene3d-mono-draft-substrate.test.js`. Next, if the sphere drag is still slow: cache the lattice in object space across frames.
- **Start Page plate render budget (2026-11-06, branch `perf/plates-scene-budget`).** Assessment (headless Chrome, desktop and phone at 4x CPU): a mezzotint (`mezzoRegion`) scene plate cost 6.6-9.8 s per pose (23.9 s at 4x) and blocked the main thread 81 % of the time; Studio Shadows 230-350 ms per pose; one engine per scene with only the camera changed was byte-identical and about 2x faster; 3 orbit3d sways cost 43 % CPU. Fix: `START_PAGE.SCENE_ORBIT { heavyMs: 1000, haltMs: 4000, heavyLevels: 1, yieldMs: 300 }`, so `scene-orbit.js` times each pose (`lastMs`), shrinks or stops the rock for heavy scenes, renders only the release pose of a heavy drag, holds rock renders for `yieldMs` after scroll or pointer or wheel input, and stops precompute once parked (`swayOK` respects `parked`); `StartPageArtRenderer.sceneSession(payload)` (one engine, SETTINGS re-applied and restored per call inside the idle queue; `loadDocumentImages` extracted); `START_PAGE.ORBIT_SWAY { fps: 15, crowdFps: 8, crowdAt: 2, overrunMs: 24 }`, so orbit3d drops to 8 fps per model when 2 or more sway or frames overrun. Measured (4x): mezzo desktop idle busy 113 % -> 9 %, long tasks after 10 s 29.2 s -> 3.4 s; Shadows desktop idle busy 63 % -> 17 %; mezzo drag 3 -> 85 moves in 4 s. Not fixed here: one mezzo pose render is still a single 21-23 s task at 4x (the fill's own cost; see the mezzotint compose work), and 3 sways at 4x stay about 84 % busy. Tests: `tests/integration/start-page/scene-session.test.js` (byte identity), `tests/unit/start-page/scene-orbit-budget.test.js`, `tests/unit/start-page/orbit3d-crowd.test.js`, `start-page-config.test.js`. Next options: an IndexedDB pose cache, scene renders in a Worker.
- **Plate fling flash (2026-11-06, branch `fix/plates-no-drop-flash`).** User report after v1.5.21: whole plates flashed to the bare page background on a fast upward fling (iPhone Brave, desktop Chrome); screenshots showed no placeholder and a straight tile cut through a plate. Diagnosis (pixel detector, phone 390x844@3x, compositor fling): remount churn, not paint cost (0.1-2.2 ms per plate paint): plates dropped 1.5 s after leaving the 800 px margin were rebuilt about 800 px ahead and the compositor outran the async rebuild; plates mounted at load never armed the drop timer, so only the trip back up rebuilt. Dropping saved little (10 plates, about 15 canvases, about 13 MB). Fix: `START_PAGE.PLATE_DROP { minPlates: 24, screens: 3, idleMs: 10000 }` (a short list never drops; a long one drops via a second `ioFar` observer, `screens*100%` margin, after `idleMs`, re-armed for plates mounted while far); `START_PAGE.PLATE_PREMOUNT` (short lists mount the rest one at a time in `requestIdleCallback`, below then above, nearest first; draw-in plays at mount, so a pre-mounted plate arrives drawn); `offscreen()` passes `art.plotted` so an off-screen 3D model mounts plotted; placeholder is border-box with `calc(var(--sp-pl-h) - var(--sp-pl-pad))` and the plate's `--sp-ph-paper`. Measured: cold up-fling 3-26 -> 0-1 bad frames, scrolled-past up-fling 0-9 -> 0; cold down-fling still 1-3 frames with no blank plate (a gap of at most about 160 px, not traced). Test: `tests/integration/start-page/plates-seen-remount.test.js` (20 tests).
- **Plate scroll flicker (2026-11-05, branch `fix/plates-scroll-flicker`).** Diagnosis: the plate IntersectionObserver (800 px margin) drops a plate 1.5 s after it leaves (`dropPlate`, `plates/section.js`), which cleared `st.artId`, so `renderPlate`'s `fresh` was true on return: `sp-pre` (opacity 0) plus a draw-in replay, and orbit3d models re-plotted. Fix: `st.seenArtId` outlives `dropPlate` and `fresh = st.seenArtId !== e.art.id`; a seen plate's live model mounts with new `StartPageOrbit3D.mount({ plotted: true })`. Race: `onWorksChanged` -> `plates.refresh()` ran before `plates.render()` created the observer, so with saved works `applyVisibility` rendered every plate directly and the `visInit` early return left them unobserved; `applyVisibility` now calls `setupObserver()` first (no-IO fallback unchanged). Measured (headless Chrome, `flk.js`): fast wheel scroll 359 -> 41 blank or mid-draw frames (the rest are 3D models' first plot-in), scroll away and back 554-558 -> 6 (3 placeholder frames before the observer fires after a big jump). Not a v1.5.18/v1.5.20 regression (same on a545d99f and 9e4f1153). Test: `tests/integration/start-page/plates-seen-remount.test.js`. Left as is: a plate scrolling under a resting pointer can still replay its hover draw-in.
- **3D Scenes draw as the app draws them on the Start Page (2026-11-03, branch `feat/start-page-scene-identical`).** Replaces the `orbit3d` stand-in scene model (contours/creases/silhouette, no fills or shadows). New `StartPageSceneOrbit` (`src/ui/start-page/scene-orbit.js`): the plate / cover band mounts the scene's own drawing through the normal `StartPageInk.mount` path (identical by construction), then `attach(el, { payload })` adds a drag/keys overlay; other poses are `StartPageArtRenderer.renderDocument(posed(payload, {yaw, pitch}))` (only the scene camera changes; verified byte-identical to the plate art at the home pose for a preset) shown via new Ink tile methods `prepareArt` / `showArt` / `shownArt`, which keep the HOME window and line look (svg: swap a pre-sanitized node; canvas: re-raster the alt). Rock: 2·6+1 poses (±5.7° yaw, ±2.3° pitch, 8.5 s), idle 1.8 s, parks after 20 s; drag snaps to 1°, nearest drawn pose shows until the exact one lands; one render at a time, only while visible. `orbit3d.mount` returns null for `scene:` ids; `modelFor` / `registerScene` / `sceneFromDoc` only detect. Plates: scene pieces keep the drawing's orientation/layout (not '3d'), get `art.scene`, no hover effect; art carries `getScenePayload` (stored doc for works, `presetPayload` for scene3d picks). Known: an object3d preset has no scene3d camera, so it stays flat. Sandbox note: with the Tailwind CDN blocked, `#viewport-container` grows 3 px/frame behind the Start Page and starves idle callbacks (a test-environment artefact; pin its height when verifying headless). Tests: `tests/unit/start-page/scene-orbit.test.js`, `orbit3d-scene.test.js`, `art-source.test.js`, `tests/integration/start-page-ink-mount.test.js`, `start-page-plate-layouts.test.js`.
- **Touch hold tests on the frozen clock (2026-11-03, branch `fix/touch-hold-frozen-clock`).** Nightly WebKit flakes in `tooltips.spec.js:270` (11-03, ipad-portrait) and `context-menus.spec.js:247` (11-02, iphone-portrait): wall-clock `longPress(600)` / `sleep(300)` raced the 500 ms `TOUCH_HOLD.holdMs` timer. New `app-clock.js` helpers `frozen`, `holdMsOf`, `frozenLongPress`; all hold/timed-move steps in both specs run on app time. Detection check: forcing holdMs high fails 14/26 hold tests.
- **Live 3D Scenes on the Start Page (2026-11-02, branch `feat/start-page-scene-orbit`; drawing superseded 2026-11-03 by `StartPageSceneOrbit`, above).** `StartPageOrbit3D` built a `scene:<key>` model from a scene's objects (`Scene3D.Scene.buildPrimitiveMesh` + `applyObjectTransform`, posed by `camera` yaw/pitch/roll): horizontal contours + crease/boundary edges (static), per-frame silhouette edges, ground ring, z-buffer hidden lines; drag, keys, idle sway and Still come from the shared orbit loop. Keys: a scene3d/object3d preset id (`modelFor(type, presetId)`), or a saved work registered by `StartPageArtSource` (`registerScene('work:<id>', sceneFromDoc(payload), name)` → `art.sceneId`, read by `StartPageMotion.modelFor`). `sceneFromDoc` takes a monolith scene3d layer or collects a scene group tree via `Scene3D.Params.collectSceneParams`. Tests: `tests/unit/start-page/orbit3d-scene.test.js`, `art-source.test.js`, `motion-wiring.test.js`. Verified in headless Chrome (scene tree + Studio Shadows works).
- **Pen Studio (2026-11-01, branch `pen-studio/integration`, units A-G).** `UI.PenStudio` (`src/ui/pen-studio/*`): boxes | lab | pair modal over `PenStudioStore` / `Draft` / `Lab` / `Complement` (`src/core/pen-studio/*`, config `src/config/pen-studio.js`, strings `UI_CONSTANTS.PEN_STUDIO`). Entry points: Pens panel menu first item, pen picker footer. Pen files are schema v2 (`catalogueRev`, three new ink keys; v1 imports, v3 refused); Micron `1` aliases `10`; each curated model has `sizesSource`. `drawSample` takes `opts.paths` / `paperFill`. Shared view helpers live in `UI.PenStudioShared`. Tests: `tests/unit/pen-studio/*`, `tests/integration/pen-studio/*` (incl. `real-modules`, `entry-points`), `tests/e2e/pen-studio.spec.js` (not run in the VM).
- **Vectura cover word: spacing, size, hand-set run (2026-11-01).** Name in Ink letters tighten (`TRACK` -0.045 em, `KERN` V-e -0.075 em, u-r -0.065 em in `cover.js`), the fit uses 98.5% of the column and `maxFs` rises to min(420, 40% of the window height). While there are no saved works the default words carry `COVER_WORD_PICKS` (V High Sierra, e Alpine Ridge, c Cybersigil, t River Current, u Dahlia 'Cornel', r Downpour, a Old Growth Oak) on pinned catalogue papers and pens (Curated mode only; `StartPageColorway.fromCatalogue`, `coverSlot` in `assignArts`). Verified in headless Chromium at 1440x900 and 1920x1080. Follow-up: River Current's pre-rendered SVG is 956 KB; trim it if first-run weight matters.
- **Outline-press drag (2026-11-01, branch `fix/outline-press-drag`).** In `down()` mouse/pen armed a move only on strict `pointInBounds`; a stroke hit by `findLayerAtPoint` (screen-px tolerance) just outside the bbox fell into the `else if (topLayer) { // no-op }` branch. Mouse/pen now arm the move within `BOUNDS_PRESS_SLOP_PX` (1 CSS px, `ui-constants.js`) of the selection bounds; touch keeps its TUX-019 stroke-hit rule, and a press 2 px off a 0-height line stays strict (smoke TUX-019 mouse parity). Test: `tests/e2e/outline-press-drag.spec.js`.
- **Re-mask released middle level (2026-11-01, branch `fix/remask-released-middle`).** `rowActions` (`layer-context-menu.js`) showed the mask toggle on masked rows only when already an enabled source; it now also shows it when `maskCapabilities.canSource`. Re-enabling uses #142's existing clip-the-layer-below path. Tests: `tests/e2e/layers-nested-masks.spec.js` (release/re-mask middle, top and bottom; no toggle on a non-source masked row).
- **Start Page sanitizer test (2026-11-01, branch `fix/startpage-name-sanitize`).** `shell.test.js` asserted `not.toMatch(/[<>=]/)` after c24d35cd's blocklist (`/[\p{C}<>]/gu`); now `/[<>\p{C}]/u` + exact value, plus an inert-render test (no `img`/`[onerror]`/`[onload]` on the cover, also in edit mode). Audit: name/practice line render only via textContent/setAttribute; all start-page `html:` sinks are static markup.
- **Cover typeface + size setting, global admin defaults (2026-11-01).** `startPage.coverFont` (grotesk / mono / sans / serif) and `startPage.coverScale` (50-100, step 5, share of the fitted size); `START_PAGE.ADMIN` (from `window.Vectura.START_PAGE_ADMIN` or the built-in block) sets the global defaults and `lockCoverType`; `START_PAGE.coverType(prefs)` resolves the effective type (lock wins). Defaults are the admin values, so `compactStartPage` stores only a user's divergence. Cover letter t switched to Still Pool.
- **Vectura cover word: spacing, size, hand-set run (2026-11-01).** Name in Ink letters tighten (`TRACK` -0.045 em, `KERN` V-e -0.075 em, u-r -0.065 em in `cover.js`), the fit uses 98.5% of the column and `maxFs` rises to min(420, 40% of the window height). While there are no saved works the default words carry `COVER_WORD_PICKS` (V High Sierra, e Alpine Ridge, c Cybersigil, t Still Pool, u Dahlia 'Cornel', r Downpour, a Old Growth Oak) on pinned catalogue papers and pens (Curated mode only; `StartPageColorway.fromCatalogue`, `coverSlot` in `assignArts`). Verified in headless Chromium at 1440x900 and 1920x1080.
- **Duplicate masked content (2026-11-01, branch `fix/duplicate-masked-content`).** `engine.duplicateLayer` copied descendants only when `source.isGroup`; it now copies the full parentId subtree (mask children, nested masks/groups), remaps `compound.childIds` / `mask.sourceIds`, mirrors original order, keeps the `compound` bag; removed unused `state` param. `_lvlDupSel` routes through `duplicateLayers` (ancestor filtering); selection includes any copied subtree. Tests: `engine-duplicate-subtree`, `layers-panel-duplicate-mask`.
- **Paint bucket wheel (2026-11-01, branch `fix/paint-bucket-wheel`).** `findFillTargetStack` band loop pushed the clamped outer ring again and took non-containing rings as rungs; outer rungs now come only from cursor-containing rings, deduped by area+centroid. `wheel()` ignores deltaY 0 and accumulates deltas (`PAINT_BUCKET_WHEEL_STEP_PX`=50 etc. in `ui-constants.js`). Equal-area ties resolve to the masked content layer. Tests: `paint-bucket-ladder-dedupe`, `paint-bucket-pointer-parity`, `paint-bucket-venn-regions` (now 2 rungs for disjoint circles).
- **Move united shapes (2026-11-01, branch `fix/unite-drag-move`).** `_expandTransformTargets` returned no targets for non-morph groups; `containerRole==='compound'` now fans out to leaf children (move/resize/rotate, `applySelectionBox`). New `renderer.nudgeSelection` for arrow keys. `up()` commits history only for non-identity transforms. Compounds refresh after display geometry (`engine.computeAllDisplayGeometry`) and `cacheSignature` includes a geometry checksum. Plain groups stay a no-op (contract in `morph-child-transform.test.js`). Tests: `tests/e2e/unite-drag-move.spec.js`, `pathfinder-ops.test.js`. Pre-existing: a press exactly on an outline pixel starts no drag.
- **Cover art in Start Page settings (2026-11-01, v1.5.5, branch `feat/cover-art-settings`).** Settings > Cover > Cover art picks the piece (Automatic / Your pieces / Templates) and the colorway (Page colorway / Its own colors / six alternates) for every cover style; Name in Ink is per letter. Prefs `startPage.coverArt` + `startPage.coverColors` (sanitized in `src/config/start-page.js`, compared by value in `App#compactStartPage`); precedence explicit choice > Use as cover > automatic, and Use as cover clears the current style's slot 0. UI `src/ui/start-page/cover-art-controls.js`; cover API `slots()`; wiring `setCoverArt` / `setCoverColor` / `resetCoverArt` / `coverColorOptions` in `start-page.js`. Known pre-existing issue: at 400 px the settings popover is 410 px wide and starts at x = -18.
- **Nested mask clipping (2026-11-01, branch `fix/mask-nested-clip`).** `buildClosedPathSilhouettes` used clipped `displayPaths` (open arcs) for a mask that is itself clipped, so `buildLayerMaskedPaths` skipped it and `canSource` flipped false. New `isClippedByAncestorMask` → silhouette from unclipped `effectivePaths`. Test: `tests/unit/masking.test.js` (partial-overlap levels 2/3).
- **Start Page tidy (2026-11-01, v1.5.3, branch `start-page-examples-info`).** The examples explainer box moved into an (i) note after the EXAMPLES count (`makeInfo` in `plates/section.js`, shared with the per-plate (i)); the count drops "your own work will join them"; the cover Colorways button (`.sp-cv-fan`) is removed; Back to canvas / Esc show when the document is dirty, not only with layers (`hasWorkInProgress` in `start-page.js`). `App#newCanvas` resets paper (user default, else theme sheet) and pens (`Vectura.DEFAULT_PENS`) so an opened plate's colorway never carries into a new canvas.
- **Layers panel nested masks (2026-11-01, branch `fix/layers-panel-nested-masks`).** `_lvlBuildMaskedChildren` renders mask sources recursively (`.lvl-mask-nest` indent); `_lvlIsMaskSrc` also counts a layer that still owns masked children; middle levels get the mask toggle (`layer-context-menu.js` rowActions); release re-seats the former mask above its released children so off→on round-trips. Test: `tests/e2e/layers-nested-masks.spec.js`. Follow-up: a released middle layer has no toggle to re-mask it.
- **Plot-order Play buttons (2026-11-01, branch `feat/draw-order-play`).** `#draw-order-play` (right of `#draw-order-value`) drives the existing Draw Order playback in `shortcuts.js` (restart at 100%, pause/resume, Shift = 1/10 speed). Export modal legend `#export-legend-play` toggles `exportModalState.playProgress` (0→1, `null` = full); `renderExportPreview` reveals `getExportPlayRevealCount()` ordered paths over a ghosted base, with a gradient playhead. Test: `tests/integration/draw-order-play-buttons.test.js`. Touch follow-up: the 4th head icon broke the TUX-041 44 px audits (nightly run 41323962570); touch-wide-layout lays the head out as label + % / icon row (`display: contents` + a full-width `::before` break); other touch layouts and short coarse viewports keep one row with a visually hidden label (a second row broke TUX-033 @needs-tall-pane, nightly run 41339822126), and on touch the legend actions use `display: contents` with Play ordered first (Play · title · gear) so the 44 px hit areas never meet and a centre pan over the legend (TUX-047 B) still reaches the canvas. `targets-panels` now asserts all four draw-order icons.
- **Release notes length cap (2026-11-01, branch `fix/release-notes-cap`).** The v1.5.0 Release workflow failed at `gh release create` (`HTTP 422: body is too long`, 129,229 chars vs GitHub's 125,000). `scripts/extract-changelog.js` now exports `extractChangelog()` with `MAX_NOTES_CHARS = 120000`, truncating at the last `### ` heading (line fallback) plus a link footer; test `tests/unit/extract-changelog.test.js`.
- **Release 1.5.0 (2026-10-31, branch `feat/start-page`).** Version bump, CHANGELOG Unreleased cut to `## 1.5.0 - 2026-10-31` with headline bullets, README release notes consolidated (3 inline, older in `<details>`). Not pushed or tagged.
- **Example plate (i) note, plate 7 hologram, live color names (2026-10-31, branch `feat/sp-example-info`, in the unmerged 1.5.0).** Removed the EXAMPLE badge for an accessible (i) popover after the plate name (hover / focus / tap, Esc). `EXAMPLE_PLATES[].hover` (hover-fx id) wired through art-source `exampleMeta`, the plates section (precedence: plate motion > shipped > page pref, page None wins) and the draft serialize/parse; plate 7 is iridescent art + title + `hover: 'holo'`. `StartPagePlateColors.resolve` now sets `paperName` / `penName` from manual Artwork / Background so the meta line and spec rows match the colors shown. Tests: `plate-color-names`, `example-plates-draft` / `-config`, `example-plate-info`. Follow-up: the Developer Mode editor still hides Motion, so a draft hover is set in the config file, not the editor.
- **Quieter Start Page cover header (2026-10-31, v1.4.49, branch `fix/start-page-header-trim`).** Dropped the generic kicker, the letter-count line, the resting key numbers/ticks (`.sp-kk:not(.on)` hidden) and "· whole page"; kept the rule and the hover label. Verified in real Chromium at rest and on hover.
- **Start Page drag no longer opens art (2026-10-31, v1.4.46, branch `fix/start-page-drag-click`).** `StartPageDom.onOpenClick` swallows the click after a drag/long press (`START_PAGE.CLICK`: 5/10 px, 350 ms); used by plates, cover, band, picks, Community. Tests: `open-click-guard.test.js`, plates-section and picks-community specs. Verified in real Chromium (Playwright): drag and 800 ms press on the 3D Coiled Sphere plate do not open it; quick click and a 2 px wobble do.
- **Start Page settings consolidation (2026-10-31, branch `feat/sp-settings-consolidate`).** The cover pencil (word picker, `word-picker.js` deleted), the Colorway row under the cover and the Plates-header examples checkbox moved into the gear panel as Cover / Colorway / Plates sections; `plates.setShowExamples` + `plates.examplesState` back the switch (disabled in Developer Mode).. The cover's per-piece **Colorways** fan button is unchanged.
- **Show example plates checkbox (2026-10-31, branch `feat/file-close`).** `showExamples` pref + Plates-header checkbox replace the auto-hide; examples go through the plates store (edit/remove/restore via Add plate ▸ Removed); the Show count covers own works only. Tests: `example-plates-toggle.test.js` (+ updated `example-plates`, `clear-recent-plates`, config).
- **File > Close (2026-10-31, branch `feat/file-close`).** `app.closeProject()` + File menu item: confirm-discard, blank canvas, Start Page. Plates: a lone work flagged `cleared` (Clear in Recent) hands the Plates section back to the example plates; several works keep theirs. Tests: `tests/integration/start-page/file-close.test.js`, `example-plates.test.js`.
- **Harmonograph stray curve arc + Trinodal preset (2026-10-31, v1.4.37, branch `fix/harmonograph-loose-stroke`).** `_fitCubic` recursion backstop (`depth > 48`) emitted an un-fitted cubic on long self-crossing paths (a ~5 mm stray arc on Trinodal, hidden during drag); fit made iterative with no depth cap. Trinodal preset added. Regression: `tests/unit/harmonograph-curve-fit-fidelity.test.js`.
- **CI WebKit runner pin (2026-10-28).** Touch smoke WebKit leg failed on every PR (control re-run of a green commit failed too) after the ubuntu-latest → Ubuntu 26 move; Playwright jobs pinned to ubuntu-24.04 and the browser cache keyed on ImageOS/ImageVersion. Follow-up: unpin once Playwright supports the new image (re-test the touch leg on ubuntu-latest).
- **Paper realism: scale, lighting, defaults (2026-10-27, v1.4.34, branch `fix/paper-realism-scale`).** User feedback: textures too large, too bold, grey, shadows only. Zero-mean linear-light lighting with a calibrated gain (mean luminance within 1 % of the paper colour), display-MTF attenuation of tooth near pixel size, grain sizes recalibrated against real hot / cold / rough sheets, lower default Texture per type, and a Scale slider (25–300 %) saved per document and in custom papers. Review fixes (v1.4.35): true-px MTF with band blending (no contrast steps), soft highlight knee for white / saturated stock, defaults at ≈ 0.4–0.65× the reference photo's contrast, maxBucket 512 + fibre mat at deep zoom, visible kraft / rag fibres. Follow-up idea: calibrate against a real scanned sheet set at known dpi (the reference photo has no scale).
- **Special inks, Lights off, pen files + My pens (2026-10-27, v1.4.32; review fixes v1.4.33 — sparkle at normal zoom, sweeping sheen, Lights off with paper preview + cached bloom, 'plain' override; branch `feature/ink-effects`).** Special inks strip (metallic, neon, glow-in-the-dark, glitter, opaque white; dual metallic via the Pentel model) on any pen, effects layer with view-driven glints (mm-locked flakes, no idle frames), View ▸ Lights Off (`Shift+Alt+L`) with a restore chip, pen export / import (`vectura-pens` v1) and the My pens library. Follow-ups: PRH-115 (Lights off raster cost on GPU), PRH-116 (UV view for fluorescent inks), PRH-117 (glow decay), PRH-118 (glitter / metallic pixel baselines).
- **Pen models + ink edge bleed (2026-10-26, v1.4.31, branch `feature/pen-models`).** 15 pen models with laid widths, ink traits and sources; mm-locked cached ribbon renderer with LOD (edge bleed for plain pens on realistic paper too); model chip / size / ink-settings popovers. Follow-ups: special-ink effects, Lights off, pen import/export and My pens (PR 3); PRH-110 to PRH-114.
- **Custom papers — My papers (2026-10-26, v1.4.30, branch `feature/custom-papers`).** Save the current paper as a custom paper (browser-local library `vectura.customPapers` via the reusable `Vectura.UserLibraryStore`), custom swatches after the built-ins with ⋯ Rename / Delete / Export, section ⋯ Export all / Import (merge, identical-skip, collision rename, hostile-file hardening, quota errors reported), Advanced realism sliders for custom papers (one undo step per drag, Update saved paper), custom papers in Document Setup ▸ Default paper, and portability: the paper's realism is embedded in `settings.paper.custom` and the stored default, so a project opens the same on a clean profile ("From file — Save to my papers"). Photo papers: upload or search (Openverse, ambientCG, Wikimedia; Pexels/Unsplash with a user key) → de-lit, seamless, mm-scaled image papers (IndexedDB pixels, embedded tile in documents, attribution kept). Reuse: PR 3 "My pens" builds on `UserLibraryStore`. Review fixes (v1.4.30): pixels stored before library save, seamless variance-preserving tiling, time-sliced/off-thread processing, header size caps, cached tile validation, PRH-041 done. Follow-ups: PRH-042 (worker), PRH-043 (live CORS + ambientCG v3 + Openverse proxy check); fetch + review the curated CC0 bundle (`scripts/fetch-paper-textures.js`).
- **Paper selector (2026-10-26, v1.4.28).** Pen / Paper tab with 11 papers, any colour, Texture / Ink bleed, Set as default / Use default; realistic texture + ink (dry-skip, bleed halo, ink blend) sized in document mm; paper saved per project; Document Setup Default paper replaces the Background colour. Follow-ups (Later): PNG/raster export with paper (no PNG export exists today); a seed control ("reshuffle grain"); per-pen ink behaviour (gel vs. fineliner); stroke-direction-aware dry-skip; Pen 2/3 legibility on paper picks (only Pen 1 follows the paper); persist the Paper section's collapsed state.
- **SVG sanitizer mXSS (2026-10-26, v1.4.27).** CDATA and non-SVG names in the SVG namespace (`xmp`, `iframe`, `embed` …) survived, and `pattern.js` re-parsed tile SVG as HTML, so `<desc>` broke out to a live `<img onerror>`. Now: element allowlist, text-only `desc`/`title`/`metadata`, CDATA to text, comments/PIs/`xml:base` dropped, script-URL attribute and style checks, hostile animation targets dropped, an HTML re-parse safety net, and an `importNode` sink.
- **Pane-resizer tap-through nightly flake (2026-10-26, v1.4.26).** `pane-resizers.spec.js` measured the bottom pane top after a fixed 400 ms sleep while its height transition was still running on slow hosted WebKit; it now waits for a settled box (no running animation, stable across two frames) everywhere in the file. Test-only.
- **SVG sanitizer namespace-prefix bypass (2026-10-26, v1.4.25).** DOM path keyed on `tagName`/`attr.name`, so `x:script`, `h:script` (XHTML), `x:foreignObject`, `x:onload` and XLink-bound `foo:href="javascript:"` passed. Checks now key on `localName` + `namespaceURI`; non-SVG elements and unexpected attribute namespaces are dropped.
- **Touch spec match anchored (2026-10-26, v1.4.24).** `TOUCH_MATCH` matched any `touch/` in the absolute path, so a `wt-touch` checkout excluded every desktop spec. Anchored on `tests/e2e/touch/`; roster unit test covers it; `--list` unchanged.
- **SVG sanitizer fallback hardening (2026-10-26, v1.4.23).** Adversarial-review follow-up: entity/whitespace-obfuscated `javascript:` URLs and animation values, and quadratic strip regexes, in the no-DOMParser fallback. Linear tokenizer rebuilds tags under the DOM path's policy; 8 MiB fallback cap; DOM path unchanged.
- **CodeQL alerts (2026-10-18).** 13 open alerts fixed (SVG sanitizer fallback, script regexes, design-exploration XSS); `scene3d-capture.js --only` regex is an intentional operator filter and was dismissed.
- **Rainfall Trace Length to 0.01 mm (2026-10-18).** Slider min 0.01; engine floor 0.01; step capped at half the length so short traces keep their length. Checked in the app: 210 traces at 0.0098-0.014 mm (spread from the default trail noise).
- **Touch remediation (TUX-001 to TUX-062; branch `touch/integration`).** Done in simulation: fixed touch shell and safe areas (001-005), layout classifier and pane controller (006-011), Layers rows, menus and hold gestures (012, 014, 015, 034-036, 040, 044), one-row tool rail (013), toolbar grips (016), gesture arbiter, cancel handling and finger drag (017-019, 033), HUD with Undo/Redo/Zoom and two-/three-finger taps (020), Apple Pencil priority (021), paint bucket loupe (022), finger hit radii for handles, pen, Direct, 3D gizmo and Petal Designer (023-026), mirror dials (027), Type tool keyboard and Text field (028, 029, 032), pen draft chips and Arrange menu (030, 031), exact entry and reset hold (038, 039), 44 px targets and 16 px inputs (041-043), modifier bar (045), sheets, pinch and Save Preset (046-050), bottom pane (051), Help Touch tab and touch status hints (052), iOS file I/O and DPR cap (053-056), harness and guards (057-062). Details: `CHANGELOG.md` Unreleased and `docs/touch-audit/`.
- **dutyConst Density > 50 (2026-10-16).** Clearance tightens from the plot floor to one pen width (touching rulings, solid shadow) across Density 50-~93; <= 50 byte-identical. The "crosshatch at the sphere's base" seen in review renders was a probe artifact (a second, raised sphere in the scene); a single sphere's cast shadow stops at its outline (max overrun 0.06 mm, under a pen width).
- **Pre-push Rosetta hang (2026-10-14).** Intel `/usr/local/bin/git` ran the hook as x86_64 → x64 Chromium hung the feedback e2e; hook re-enters arm64 via `arch -arm64` when `sysctl.proc_translated` is 1.
- **Mono Density test seed flake (2026-10-12).** `scene3d-fr-u5-legacy-mono-density` relied on random layer seeds; seeds pinned, dutyConst/turingStripe cases moved to Density 20 (85 is inert at the plot floor by design).
- **U2 golden Node-major gate (2026-10-11).** mezzoRegion hash failed on Node 25 arm64 (V8 ULP drift, verified on base 383d7610); hashes now enforced on Node 20 only, counts everywhere; `.nvmrc` added.

- **2026-10-04 — Fill-style review U7: deferred items (branch `3d-scene/fr-u7`, NOT pushed).** (1) **Tone bands**
  (`toneBands` 2-4, `tierPens`) route any Fill Style's marks to pens by the tone under each mark (curved: face lookup
  under each point, lines split at band edges; faceted: per-face tone); (2) *Band N pen* / *Tier N pen* pickers (shared
  `UI.Select`); (3) **Voronoi Web chaining** at emit within one pen width + nearest-end ordering (sphere r45: 3885 ->
  2401 paths, travel 70404 -> 5342 mm, ink +2.5 %); Maze uses the same ordering; (4) **light-relative hatch angle on
  curved shapes: NOT done.** The curved hatch angle lives in each chart's own tangent frame (poles, seams). Adding the sun's
  screen bearing rotates the whole grid and the lines do not follow the sun (tested). The hidden gate stays. A real
  version needs a per-sample flow field along the projected sun, which is a new Fill Style, not an angle ref;
  (5) **Stipple Simplify** exposed (Dot only); **Smoothing stays hidden** because it changes nothing on any mark
  (measured: dot, ring, plus, tick, cross, all unchanged); (6) wireframe **Show hidden folded** into Hidden edges: Dashed
  with `SCENE_MIGRATIONS[4]` (SCENE_VERSION 5), **Alt fill angle** wired to `altFillAngle` + shared Cross angle, **X-ray
  Front line** shown greyed on faceted shapes (measured dead there); (7) Help Guide **3D Scene** accordion. Tests:
  `tests/unit/scene3d-fr-u7-deferred.test.js`, `tests/integration/scene3d-fr-u7-panel.test.js`. Open: a `toneBands`
  UI note when Tone is off; face-level `showHidden` keeps the old key.
- **2026-10-04 — Fill-style review U6: artistic controls + pen routing (branch `3d-scene/fr-u6`, NOT
  pushed).** New table `src/config/scene3d-fill-controls.js` (ranges + defaults). Tone **Gamma / Contrast**
  and **Depth fade** at one point (`Regions.shapeTone`, wrapped around `combinedIntensity` in scene3d.js),
  so every Fill Style reads them. Wave **Wavelength / Crest phase**; Width Ribbon **Nib angle / contrast**
  and **Taper length / Tip width / Softness**; Turing **Maturity / Stripe scale**; hatch **Angle ref: Light**
  (faceted); three-pen laws **Tier pens** (tier k -> pen k, `meta.penId` + `meta.penTier`, SVG groups by
  pen); Maze **Chain walls**. All defaults byte-identical (40 fills pinned). Style-tab label column 58 -> 74 px.
  Deferred: tone bands (N bands) -> pens for non-three-pen fills (no per-ruling band tag yet); Voronoi Web
  chaining (edges stop 0.3-0.6 mm short of junctions, needs a change inside the law, before the inset);
  Light-relative hatch on curved shapes (the curved angle is in the chart frame); Crest phase on the
  legacy loop / zigzag waves changes the phase only (their clearance model is unchanged); a scene-level
  (not per-object) Tone shaping group; a per-tier pen picker (today: pens 1-3 of the palette).
- **2026-10-03 — Fill-style review U5: Fill Style merges, sub-setting folds, shadow reach (branch
  `3d-scene/fr-u5`, NOT pushed).** Item 0: legacy documents keep their look under the monoline laws
  (`monoDensityLegacyAt`, released by a Density edit). Picker 31 -> 20: Ladder (+ Continuous Field,
  flicks, traverse), Width Ribbon (+ White Band, Nib Angle, Isophote Width), Bundle (+ Sub-Nib, Lozenge),
  Wave (+ Interlock, Weave Depth, Trochoid, Amplitude Only, One Pen Down), Flow Field (+ Defect Split);
  Origin Spiral is Spiral > Centre: Glint; Stipple links to the Dot Screen fill. Multi-key survivors use a
  pattern table (`ENTRIES`) and a shared resolver (`scripts/tone-law-resolver.js`), so a pick that is not a
  real combination snaps the other sub-controls. Every old id and retired key (`bandProfile`, `nesting`,
  `penDown`, `fieldFloor`) loads byte-identical (hash goldens captured before the merges). Shadow Fill Style
  row has the sub-controls: Weave Depth and Pen Stipple restored, 18 near-duplicate recipes not offered.
  Sub-setting folds: Wrap, X-ray Front line / Back line / Depth cue toggles, Occluded select, Restyle line,
  Thin, Alt fill Lines + Layers, shared ray emitter, one source for cross angles and plot floor.
  Deferred: Mezzotint Region stays separate (mark class); wireframe Show hidden keeps its toggle (same
  picture as Occluded: Dashed, pinned by a test); Alt fill still draws at fixed 45 / 135 deg; wave `cFlo`
  stays internal; a faceted port of X-ray Front line (the row is hidden on faceted shapes); the 11
  sub-setting rows' Playwright coverage rides on the e2e smoke only.
- **2026-10-03 — Fill-style review U4b: engine defects (branch `3d-scene/fr-u4b`, NOT pushed).**
  Mono Crosshatch duplicate pass removed (about -49 % ink, -43 to -50 % pen-downs on six direction-free laws); mono
  Density live, Angle greyed where the law has no direction, Contour greyed (screen-space laws);
  fieldMetric keeps the sigmoid (legacy ids pinned `fieldCurve:'lstar'`); Perceptual ramp on the
  W-26 engine; `stripeAlign` param + row; curved Stipple Jitter wired; penCross / mkDotScreen read
  their keys; Seed greys with an (i) from a measured reach table (`Params.styleUsesSeed`).
  Dead keys: `highlightBands` (stage off, no control) and `xrayHiddenEdges` (live, no control).
  Deferred: Density above 50 cannot tighten `dutyConst` / `endShorten` (already at the plot floor);
  U6 owns the remaining turingStripe controls; the seed-reach table covers curved shapes by
  sphere only (other curved shapes are assumed to share the generic engine) and is a fixed
  table, so a new Fill Style needs its row.
- **U4a (fill-review): Seed wired to all scene3d fills (legacy migration), tree Stroke Fill, pen-tier tag, compose determinism (stale FillBoolean latch), makeRotator callers.** Deferred: golden-ratio low-discrepancy walks outside the listed sites stay structural; per-tier pen routing at export is U6.
- **2026-10-02 — Fill-style review U3: Object 3D panel reach (branch `3d-scene/fr-u3`, NOT
  pushed).** Leaf Style tab parity with the scene Style editor through shared row renderers;
  hidden-but-live keys exposed (wobbleScale, overstroke, spiralPitch, contourStep,
  toneQuantLevels, shadowToneDepth); Density cap 500; measured gating (CONTROL_GATES) for
  rows that do nothing in context; Fill Style curved Spiral/Stipple gate re-measured (45 → 1
  greyed); Layers-panel Assign pen on object3d rows routes ink. Engine-side follow-ups for U4/U5:
  wire Jitter on curved stipple (then drop its gate), Seed / Stroke Fill plumbing, mark shapes
  and curvature-field hatch need roster entries (not exposed here), xrayHiddenEdges stays unread.
- **2026-10-02 — Fill-style review U2 (kernel perf), branch `3d-scene/fr-u2`, NOT merged.**
  Ribbon erosion from one oriented distance field + oriented PenFill (output change accepted by
  Jay; invariants pinned in `tests/unit/scene3d-ribbon-raster-erode.test.js`); bit-identical
  mono streamline grid, turingStripe allocations, ground-shadow fields and rotator memo (pinned
  in `tests/unit/scene3d-u2-kernel-identity.test.js` + `geometry3d-rotator-identity.test.js`);
  perf ratios in `tests/perf/u2-kernel-perf.test.js`. Follow-up: switch the hot
  `rotatePoint` / `Scene.applyObjectTransform` callers in scene.js / surface-fill.js `sampleAt`
  to `Geometry3D.makeRotator` (outside U2's files).
- **2026-10-02 — Fill Style review U1: pipeline perf (branch `3d-scene/fr-u1`, NOT merged/pushed).**
  B1 draft flag forwarded to scene groups; F5 law-preserving draft tier (ribbon laws as weighted
  centrelines via SurfaceFill `ribbonDraft`, mono laws at pen × 2.5) with adaptive tier choice
  (full ≤ 40 ms settled, flat if a law draft > 400 ms); B2 consumed object3d skips its standalone
  render and child previews route to the owning group; B3 deferred + cancellable release settle;
  NEW-3 full-compose memo keyed on the complete input signature. Open: mono laws still pay a
  ~130–250 ms fixed cost per draft frame (field set-up inside surface-fill-mono.js, U2 scope).
- **Capsule cap-seam hatch bend (2026-10-11).** SurfaceFill's capsule chart is now arc-length parameterised (`capsuleArcChart`); angled hatch no longer kinks at the barrel/cap seam. Shadow-anatomy band-order clause re-pinned as a near-tie.
- **Vitest process cleanup (2026-10-04).** Added independent supervision, per-attempt deadlines, owned-group cleanup, and process-level regression coverage; preserved the narrow RPC retry policy. Integrated inside the shared test queue.
- **2026-09-10 — 3D fill audit round 2: five lanes merged, roster collapsed 48 → 33, v1.4.1
  (local integration branch `3d-scene/integrate-r2`, NOT pushed, `main` NOT fast-forwarded).**
  Merged `3d-scene/handoff-c2` → `3d-scene/fill-collapse-2` → `3d-scene/fill-audit-2` →
  `3d-scene/fill-audit-d2` → `3d-scene/fill-audit-a2`, in that order, with `git merge --no-ff`
  (no rebase — a rebase would have re-asked each collision once per replayed commit). Landed:
  crosshatch budget parity (W-36/W-36b), the curved-corner fidelity cluster (W-33/W-34/W-34b),
  the shadow-receive cluster (W-30b/W-30c/W-30d) with its documented ~465:1 thin-torus
  limitation, the U7/U8 roster folds, U5b/U5b-2/3's plain-language caveats, U9's shadow-bag
  resolve, W-28b's small-import cap fix, W-10d-2/W-10d-3's picker-display fixes, T1b's mark
  spacing, and W-35's `sliceEndOverlap`. **Two textual conflicts** — `src/config/context-bar.js`
  (add/add: `effectiveLaw` and `displayParams` are different lookups on different mechanisms;
  took BOTH) and the `torus + contour + ladder @ d=50` md5 in
  `scene3d-curved-density-sparse-end.test.js` (neither side correct; re-measured on the merged
  source as `bc212164fdc8e72486dcef4e200eaa8d`). **One semantic conflict** — W-10d-3's
  `ALIASES.length` pin of 13 against U7's 14th and U8's 15th alias; a stale assertion, corrected
  to 15 and disclosed. Also discharged at merge: the U1–U5 clusters re-run through U7's
  multi-primitive × density harness, four evidence scripts relocated to `scripts/audit/` and
  re-run byte-identical, the C-05 "byte-identical" claim corrected in `findings.json` /
  `worklist.json`, the W-26 hygiene pair, and Unit F's stale "intentionally RED" bar (measured 0
  on both the integration tree and unmodified `main`, tightened `<= 2` → `=== 0`).
- **2026-09-06 — 3D fill audit merge: seven lanes, ~35 W-ids landed, roster collapsed 48 → 35
  (local integration branch `3d-scene/integrate`, NOT pushed).** Merged `3d-scene/handoff-c` →
  `3d-scene/handoff-b` → `3d-scene/fill-audit` → `3d-scene/fill-audit-a` → `3d-scene/fill-audit-c`
  → `3d-scene/fill-audit-d` → `3d-scene/fill-collapse` in that order. **P0 closed:** the user's
  ladder-gap rule (W-26) — Ladder/Fine Ladder/Phase Fine Ladder no longer skip alternate rulings on
  a flat-toned surface (adjacent-gap jump 2.00× → 1.03–1.17×), with a crosshatch over-ink
  regression found and fixed in the same unit (W-26b). Also landed: the curved master grid's
  sparse (low-Density) end (W-01); chart-walked tick/dash marks that bend with the surface (T1);
  originSpiral's plot floor on torus/cone plus its Fill Style picker greyout on torus (W-10/10b/10c/10d);
  a Density-tracking carrier grant on solo-orientation faceted objects (W-15c); a spiral-curl floor
  on thin sliver faces (W-25/W-25b); contourSlice analytic-surface snapping, rounding, and fragment
  fixes (W-27/27b/27c/27c-0(b)/W-29); shadows landing on other 3D objects in the receiver's own fill
  style plus tighter-pitch overlap darkening (Unit C, Unit D, Unit D phase-align); a per-light-type
  shadow-footprint projector, correct and tested but not yet wired to a call site (W-30 — see Next);
  an honest split of the ring-fill coverage oracle into pen-unreachable vs. genuine streak defects,
  retiring 5 stale red-pinned assertions without hiding the underlying F1 defect (A3); and the
  Fill Style roster collapse (U0–U5, 48 ids → 35, byte-identical rendering for every folded id).
  Two branch-merge conflicts required re-measuring combined effects rather than picking either
  side's pin (torus self-occlusion × W-15c/W-26 on `scene3d-hlr-spatial-index-identity.test.js` and
  `scene3d-curved-density-sparse-end.test.js`; a pre-existing shadow-tone-law-uniqueness test's
  premise went stale against the new `PICKER_IDS`/`IDS` split and was updated, not widened). Full
  details: `docs/3d-audit/lane-reports/MERGE-impl.md`, `SESSION-SUMMARY.md`. **Not pushed to
  origin; main not fast-forwarded** — both are follow-up actions for the orchestrator/Jay.
- **2026-08-30 — Fixed-context-tax trim (dev workflow, no product change).** Deduped
  CLAUDE.md↔AGENTS.md (single source per topic with cross-pointers; all rules preserved);
  session-awareness hook now skips re-injection on `/clear`/compact restarts, ignores foreign
  (`~/.gemini/`) worktrees, and caps the dirty-worktree listing at 10; removed 139 clean
  worktrees (branches untouched; 39 dirty worktrees left as-is); project settings disable 8
  never-used plugins; graphify-out excluded from routine git status/diff by rule.
- **3D Scene — layered cast shadow: Layers 4 mottled-stubs/ragged-outline fixed
  (`3d-scene/fs-z3-zoneanatomy`, v1.3.90, not merged).** Owner's default-scene sphere at Layers 4
  measured 156 paths / 449.1mm ink / median mark 2.32mm (Layers Off: 61 paths / 683.4mm / median
  13.27mm) — 2.6x the paths for 34% less ink, 40% of marks under 2mm. Layers 2/3 already read
  clean; only Layers 4 broke. Four bounded fixes in `shadows.js`'s zone-anatomy build (flat/Off
  path untouched): `outerMargin` (Z3 rim width) bounded to 10% of Rin instead of 30% (was 23-37%
  of the shadow's AREA, not a rim); Z3 no longer stacks rim retraction AND dash duty on the same
  band (retraction scoped off it, dash duty is the one lever); `contactWidthOf` (collar half-width)
  scaled off the shadow's own throw length instead of the contact ring's own minor extent, which
  is degenerate for any round caster (pinned at its 1.2mm floor regardless of caster size); a
  ruling is no longer zone-split into slivers shorter than 6x its family's own pitch — such spans
  now coalesce into their larger neighbour, with the contact collar (C3) kept as a hard boundary.
  Layers 4 now measures 123 paths / 537.35mm / median 3.59mm, 17.07% under 2mm. Density's response
  under Layers is NOT fully monotonic — one documented dip (Density 50→60), root-caused to a
  pre-existing discontinuity in `headroomScale`/`strideLadder` this batch did not touch — and is
  deliberately deferred with evidence rather than risking that already-tuned system. RGR:
  `tests/unit/scene3d-shadow-zone-fragmentation.test.js` (new, 12 tests) + re-baselined
  `tests/unit/scene3d-cast-shadow-zones.test.js`. Full unit/integration/visual suites green
  (4 pre-existing failures in `scene3d-faceted-tone-law.test.js` /
  `scene3d-hlr-spatial-index-identity.test.js` confirmed unrelated — reproduce identically on
  unmodified `b0f600e8`, in subsystems this batch never touched).
- **3D Scene — cast shadow tone gradients: shredded rulings fixed, "No Tone" now works,
  crosshatch/scribble covered too (`443b4800` + follow-ups, `3d-scene/fs-z2-shadowfrag`, not
  merged).** `applyShadowToneGradient` used to chop each ruling into ~6mm chunks and hash-drop
  them by duty cycle, so the far end read as scattered stubs. Path count rose 535 → 2174 while
  ink *fell* 16110mm → 11583mm. Re-expressed as ruling **spacing**: `buildGradedSpacing` returns
  a `spacingAt(x,y) => mm` function that `hatchRingsEvenOdd`'s marching scan consumes, driven by
  the scene tone ladder through `Regions.coverageToSpacing` — the same primitive the uniform
  baseline already used. Result: 389 paths / 11529mm ink, path count now monotone *decreasing*
  in depth (535/487/438/389/342 at depth 0/.25/.5/.75/1), median ruling length constant at
  24.33mm across all depths, draft frames ~17% faster than the chunker. An audit found the first
  pass covered only the `hatch` mark class: the Fill Style picker filters on `toneLawApplies`,
  which knows nothing about the private `GRADEABLE_MARK_CLASSES` the fix introduced, so 9 laws
  in `cross` (`penReserve`, `penCross`, `mezzoRegion`) and `wave` (`mkScribble`, `ampSpacing`,
  `weaveDepth`, `interlockWeave`, `trochoidLoop`, `amplitudeOnly`) were still shredding and still
  user-reachable. Root cause: those recipes did raw `spacing * N` arithmetic, which is `NaN`
  once `spacing` is a function — wave silently dropped every mark. Fixed by routing `cross`
  through `scaleSpacing` and `wave` through `numericHint(spacing)` for amplitude only, leaving
  pitch to the graded scan; `GRADEABLE_MARK_CLASSES` is now `hatch`/`cross`/`wave`. Three more
  defects fixed in the same pass: **"No Tone" now disables the gradient** (gated in `build()` on
  the raw `shadowBag.shadowToneLaw === 'none'`, deliberately above the clamp, mirroring
  `surface-fill.js`'s Stage-0 sentinel); a **false warning** that was muting real unknown-toneLaw
  reports (`clampStyleParam`/`clampToneLawId` now accept the roster's own `DEFAULT`, `'ladder'`,
  which the roster deliberately excludes from `IDS` — every scene had been interning `'ladder'`
  into the warned-set and silencing the one channel meant to catch a genuinely unknown id); and
  **parallel-to-throw**, where pitch was pinned at 1.7×`sBase` and stripped 44% of the shadow's
  ink for zero gradient — now clamped to `sBase` within 30° of the throw axis, blending smoothly
  to unclamped by 60°. Test state at handoff: unit 4393 passed / 4 failed / 44 skipped,
  integration 1826/1826, visual 99 passed / 0 failed. The 4 unit failures are pre-existing and
  independently verified as such: 2 in `scene3d-faceted-tone-law` (it disables the ground, and
  `Shadows.build` returns empty with no ground, so shadow code never runs there) and 2 in
  `scene3d-hlr-spatial-index-identity` (the guarded invariant is intact — forcing the brute-force
  path by nulling the occluder index gives byte-identical output to the indexed path on all 6
  scenario×mode combinations, on this tree and on clean `421d4ac3`/`443b4800`; only the
  hard-coded fingerprints are stale). Verified in the running app: Ladder and Crosshatch show
  continuous rulings with widening gaps, No Tone is a uniform hatch, no `unknown toneLaw`
  warning in the console. **Known gap, deliberately not fixed here:** in the parallel-to-throw
  regime the shadow is now correctly left un-lightened, but it still renders no gradient at all —
  see Later.
- **Unreleased — 3D Scene: a fresh insert is a hatched sphere, and it actually has ink
  (`3d-scene/scene-defaults`).** Reported as "dropping a 3D scene gives an object with no lines,
  just a cube outline". Measured through the real insert path (`engine.addLayer('scene3d')` →
  `addSceneTree`, ink read off `group.scenePaths`, never `layer.paths`): the scene was never
  literally empty — it composed 113 paths — but **zero** of them were the object's surface. The
  seed was a **box** under **wireframe**, and `wireframe` (like `contourSlice`) returns false from
  `Scene3D.SurfaceFill` and takes the flat/edge path in `algorithms/scene3d.js`, so it never
  reaches the surface-fill emitter. The object contributed 9 structural edges; the other 104 paths
  were the ground quad (4) and its cast-shadow hatch (100). Wireframe itself is not broken — it is
  bypassing by design. Fix: the fresh-object default is now a **sphere** under **hatch**
  (`ALGO_DEFAULTS.object3d.primitive` / `.params` / `.style.mapper`, mirrored by
  `ALGO_DEFAULTS.scene3d.objects[0]`), and `addSceneTree` seeds that primitive from config and
  rests it on the ground (`transform.y = radius`). The **scene-scope** style stays `wireframe`
  deliberately: it is the fallback the ground fixture resolves to, and hatching it floods the whole
  ground quad. Box and wireframe stay explicitly choosable (Add Objects shelf; object Style
  flyout), pinned by tests. RGR: `tests/unit/scene3d-insert-default-ink.test.js` drives the real
  insert and asserts object-owned `sceneFill` on `group.scenePaths` (a bare `scenePaths.length > 0`
  check would have passed before the fix too). Two test fixtures that built a scene tree and then
  forgot to drop the auto-seeded child were repaired in the same pass (`scene3d-curves`,
  `visual/curve-baseline`).
- **v1.3.84 — Draw Order: one plot order, and an overlay pinned to the drawn geometry
  (`fix/draw-order-playback-v2`, `19c1149`..`ddd3905`).** Restores the order-agreement fix that was
  reverted in `1dc1e53`, and adds the contract that was missing when it shipped a visible
  regression.
  - **Order (`19c1149`).** Preview / playback / export were three implementations of "plot order".
    The overlay sorted `layer.optimizedPaths` globally by `meta.lineSortOrder` with no pen grouping;
    the reveal and the SVG export both group by pen first. Export is authoritative, so the preview
    was wrong. Unified on `Renderer.buildPlotSequence` + `Renderer.buildPlotRecords`, and
    `optimizeLayers` without an explicit config no longer degrades Combined/Per-Pen grouping to
    per-layer. RGR is behavioural, not API-absence: 5/5 green, 3/5 red with the old preview
    ordering restored, 1/5 red with the old per-layer dispatch restored.
  - **Position (`0a89fc5`).** The reverted attempt's follow-up drew a coloured ghost offset from the
    real capsule plus stray segments in empty corners; every existing test asserted on path
    sequence, none on ink position. New test captures the canvas coordinate stream with the overlay
    off vs on and requires the overlay to re-trace only existing ink without extending the inked
    bounds. Red proven by injecting a −15mm overlay offset and by pushing group `scenePaths` into
    the preview.
  - **Decision — scene groups stay OUT of the colour preview.** `engine.optimizeLayers` filters
    `!layer.isGroup`, so a group never gets `optimizedPaths` and no composed scene path carries
    `meta.lineSortOrder` (measured live: 966 scene paths, 0 with an order). Colouring composition
    order as plot order would fabricate a draw order. The guard is now explicit in
    `getDrawOrderPreviewItems` rather than implied by `getOptimizationTargetIds`.
  - **Archaeology (`ddd3905`).** Re-verified before re-applying: `19c1149` renders byte-identical
    canvases to `1dc1e53` on a scene-only document at every reveal value, and the naive
    groups-in-preview follow-up draws in the correct place in that configuration too — so the exact
    document that misplaced was not reproduced. Said plainly rather than claimed fixed; the
    position test guards the defect class regardless of which edit introduced it.
  - **Known gap, unchanged and out of scope here.** A 3D scene still has no draw order: at Line Sort
    Nearest/Vertical the reveal shows the whole capsule at 25% and 50%, then the ground and shadow
    arrive together at 75% — composition order, not a vertical sweep. A scene-only document also
    still exports an empty SVG (Impact Preview reads PATHS 0). Tracked separately.
- **v1.3.83 — border/silhouette contiguity, line output split by role, and seven rounds of
  shadow/tone anatomy (`3d-scene/p4`, `25fb800`..`e66c692`).** Six merges, documented as one
  release. The through-line on the geometry half: **structural edges are emitted one projected
  mesh edge per path**, and every defect below is a consequence of treating that stick as if it
  were a finished path.
  - **Border contiguity (`0ff4962` RED → `25bca1d`).** Border offset each two-point stick along
    its *own* screen normal, so a shared mesh vertex landed at two screen points — a gap at every
    vertex, widening with Fidelity. Endpoint chaining matched nothing: 104 of 112 border paths
    stayed two-point `meta.straight` sticks even at Smoothing 1.00, and a two-point path *is* a
    straight line, so the fitter was structurally unable to smooth it (the "lumpy border"). Now
    chained on **integer mesh vertex indices** (topological, hence Fidelity-invariant), HLR runs
    stitched in traversal order, offset as a whole loop-aware polyline. RED 216 dangling endpoints
    at Fidelity 22 / 88 at 12 → 0. Multi-loop silhouettes (torus face-on) keep every loop. Border
    defaults OFF and the off path was untouched, so no golden moved.
  - **Plain silhouette, Border OFF (`bec3334` RED → `d9b67cb` → `5823104`).** Same root cause,
    other door — `MIN_RUN_MM` (0.6 mm) was applied per stick, so raising Fidelity shortened every
    stick until stick after stick fell under the floor. Sphere dangling 0/0/8/36/92 at Fidelity
    8/12/22/40/60; capsule outline shattered into 1/1/1/14/18 components. Floor now judges the
    **welded chain** (union-find over integer vertex indices; visible and hidden runs weld in
    separate classes). `5823104` restores the floor's original job: a run on an edge the **clipper
    cut** keeps the per-run floor (that is a sub-floor whisker, ~0.02 mm at a silhouette corner,
    and must not weld two stretches together); a whole uncut edge is judged by its chain. Sweep of
    42 scenes: unchanged 16/42 → 24/42. With Border ON the two passes overprint at ±0.12 mm and
    had been **masking** this.
  - **Style-less child inherits the scene (`ee91289`).** `collectSceneParams` unconditionally
    republished `byObject[id] = normalizeStyle(child.params.style)`, and `normalizeStyle(undefined)`
    yields `mapper:'none'` — which *beats* scene scope in the whole-style-wins cascade. User-facing
    through `importState`: a `.vectura` with a style-less `object3d` child loaded unfilled (0 →
    32 `sceneFill` measured). Same shape as `5cfdbeb` (monolith expansion, 72 fill → 0), reached
    through a second door. An unstyled child now leaves the slot **absent**.
  - **Line output split by role (`1eb4c3f` → `74d149e` → `5b45891`).** Curves / Smoothing /
    Simplify were one object-level set governing silhouette *and* fill together. Now: Object tab
    **Border lines** (object bag) vs Style tab **Fill lines** (`fillCurves` / `fillSmoothing` /
    `fillSimplify` / `fillFidelity` in style params, riding the existing StyleCascade — not a
    third scoping model). `meta.kind === 'sceneFill'` is the whole dividing line; chaining is
    border work and is gated on the border side alone. **Style Fidelity is sampling density along
    a fill line**, not tessellation: it scales `SurfaceFill.steps` (clamped 6–220; slider
    0.25–3×, default 1), while mesh Fidelity (`params.detail`) stays on the Object tab. Gating is
    *absent*, not inert — stipple gets no group, and Fidelity additionally requires the
    chart-sampled fill, so region contours and flat-clip spirals drop that row. Defaults
    byte-identical; visual 111/111.
  - **Shadow + tone anatomy, rounds 1–7 (merged from tag `round7-accepted`).** **Shadow ▸ Layers**
    (Off / 2 / 3 / 4) replaced nested inset rings — which put the dense core on the footprint
    *centroid*, hatched every layer at the same angle so added rulings landed on existing ink, and
    had no contact band at all — with contact collar / umbra wedge / penumbra zones over one
    phase-anchored master grid. Layers **redistributes** ink (C11: ±25% across 2/3/4). Also:
    reflected light and a terminator dip; Density live again on curved objects (ball fill ink
    3001 → 6618 across Density 10→100); one composed density budget split across every pass (peak
    object coverage 0.636 → 0.531 against 0.56); rank-quantized faceted tone (cube face spread
    1.32× → 6.09×, the 3-band **inversion** fixed); a working faceted highlight dispatch (blank /
    sparse / stippleOut / altFill had been byte-identical, `highlightSensitivity` inert in
    perFace). **Cast shadow scores 15/15 (C1–C15). The object-shading half is NOT done** — open
    O-items remain and T/F moved during `2823321` and was deliberately reported rather than tuned.
    Layers Off keeps the legacy flat path.
  - **Label truth.** Shadow "Falloff" → **Softness** (`a6fff9b`; label only, key/clamp/default
    untouched — and `src/config/context-bar.js` lost its stale pre-RC1 sun copy). Highlight
    "Keep" → **None** (`0188e01`; a total bypass, Strength/Pen *removed* not disabled; persisted
    value still `'keep'`, with `'none'` folded onto the same option). Geometry rows now name the
    quantity they show (`0a2239b`; display/edit layer only — torus Diameter/Thickness, torusKnot
    Span/Thickness, full-extent Height/Base, capsule Length, ellipsoid/superellipsoid Radius
    X/Y/Z. An sx-80 torus is 125 mm across).
  - **Buckyball radius (`a26379d` → `1e5476a`).** `scaleMeshToRadius` divided by a
    `Math.max(1, …)`-floored bounds measure; the truncated icosahedron is the only solid whose
    pre-scale circumradius (0.8685) sits under that floor, so a buckyball built **13.1% under**
    its stated Radius. Now measures the true circumradius; `SCENE_MIGRATIONS[3]` rescales saved
    documents.
  - **Ctxbar dropdown direction (`1f422db`).** One shared `refreshMenuDirection()` pass on the bar
    replaces seven per-menu call sites (only three of which flipped at all, and closed carets
    lied). Rule is "away from the nearest viewport edge"; overflow is handled by a
    `--ctxbar-menu-space` height cap folded into each flyout's `max-height: min()`, not a second
    branch. Direction freezes mid-drag and settles on pointerup.
  - **Open / deliberately not carried.** The in-app help guide (`src/ui/modals/help-shortcuts.js`)
    still has **no 3D Scene Studio content at all** — not in the Algorithms table, not in Tools or
    Canvas, and the scene-scoped shortcuts in `src/ui/shortcuts.js` are undocumented. Logged under
    `Later` rather than folded into this docs commit, which is docs-only by class.
- **Unreleased — scene-tree reachability batch: gizmo, geometry, hatch angle, shadows, tone
  goldens (`3d-scene/p4`, commits `edf8242`, `686eacf`/`57d699a`/`7c82597`, `8e94090`,
  `eee11eb`).** Seven units built in parallel isolated worktrees, cherry-picked in, gated
  together (unit 3707 / integration 1557 / visual 109 = 67 byte-identical + 42 new / e2e 62 /
  perf 7). **The through-line: a control that exists, is labelled plausibly, and is bound to
  nothing.** Five separate instances found this batch, all consequences of the monolith→tree
  restructure never being followed through the UI layer.
  - **Orbit gizmo (`edf8242` precursor `18f1306`).** Drawn without 2D bounds; hit-tested only
    *with* them. A scene group has none, so clicks fell through to picking, took the ground,
    and re-anchored to the ground quad (+917px on a 1336px canvas); the next click cleared the
    selection. Fixed at three sites (down gate, anchor ground-refusal, hover gate). An
    independent investigator reached the same root cause separately; both agreed the earlier
    `b113151` fix was correct but for a *different* gizmo, and that its 141-point sweep and its
    `_sceneDownSelect`-entry tests could not have observed a caller-side gate.
  - **ctxbar Style writes (`edf8242`).** Landed in the group style table, which
    `collectSceneParams` overwrites from the child on every compose. A/B on composed
    `group.scenePaths`: tree child 1 hash (dead) → 3 distinct; monolith 3 → 3 unchanged. Routed
    to the child layer; `params.js` deliberately untouched (merging there would resurrect stale
    group-table entries and risk the inline back-compat path).
  - **Geometry controls (`fcef5af`, earlier).** The panel had no primitive selector at all and
    8 of 10 shapes were UI-unreachable. Twelve geometries, per-shape control table mirroring
    `MAPPER_CONTROLS`, size-preserving swap via a new engine-side `setObjectPrimitive`.
  - **Hatch angle (`c131b56` + `8e94090`).** `fillAngle` was in the curved fill's opts contract
    and passed by the caller but never read; also part of the group key, so changing it
    regrouped the fill and re-emitted identical geometry. Nine chart-wrapped primitives
    affected (ellipsoid included — found empirically by spying on `SurfaceFill.buildObject`
    across every primitive × mapper, not from a list). SCENE_VERSION 2→3 migration pins
    pre-existing curved hatches to 0°; **an absent `fillAngle` is 45, not 0**, so the shipped
    `scene3d-studio-shadows` preset needed pinning too, and `applyPreset` had to run the
    migration because a preset's own `sceneVersion` wins over the default. Curved crosshatch
    threaded through, mirroring `crossFamilies()` exactly.
  - **Shadows (`686eacf`+).** Two root causes: ctxbar required the group in `selectedLayerIds`
    (both entry points select the child), and the panel's shadow block hung off light rows a
    tree never renders because tree conversion empties `params.lights`. Implementer rejected
    both framings offered and moved shadow styling out of the light inspector entirely —
    correct: it is scene-wide, and `collectSceneParams` unions inline *then* child lights, so
    un-emptying would light every tree scene twice. **Jay's semantic fix: Shadow ▸ Angle
    rotates the fill lines, it does not move the shadow** — measured, dial 45→306: bearing
    51.92°→171.16°, footprint bbox drift ≤0.16px, sun untouched.
  - **Tone goldens (`eee11eb`).** 26 JSON goldens / 42 tests, the first pins on scene3d tone.
    Determinism proven (3× per run permanently + 4 cross-process regenerations, identical
    digest). Sensitivity proven by monkeypatching the coverage read: they detect a flipped
    ladder at *both* complement sites. The `layer.paths` false-positive trap that misled five
    agents is now itself a test.
  - **Method note.** Adversarial review and independent second-opinion agents caught real
    defects repeatedly this batch; the composed-output measurement warning
    (`group.scenePaths`, never `layer.paths`) had to be issued five times and prevented at
    least two fictional result matrices.
  - **Found, NOT fixed (queued):** `expandMonolithToTree` drops a scene-scoped fill (leaf style
    copied only `if (byObject[obj.id])` while collect always writes it → 0 `sceneFill` paths);
    **`tone.specular` is live on the curved fill and ignored by the faceted `coverageGain`**
    (same family as I27); `highlightPenId` never reaches `stippleOut`/`sparse` ink (applied
    only when `dashHL` is set); torus "Diameter" label lies (`major = 0.75·sx`); stale
    "sun bearing" strings in `src/config/context-bar.js`; `booleanGroup3d` Cast row shows a
    default because `_sceneObjectById` rejects non-`object3d` children; a union/intersect group
    with a faceted primary + differing curved child style at 45 will shift to 0.
- **Unreleased — OBJ/STL 3D-model import → scene object (`3d-scene/p4`).** `File → Import
  3D Model…` parses a `.obj` (new `src/core/scene3d/obj-import.js`: v/f, n-gon fan, slash +
  negative indices) or `.stl` (reuses `src/core/stl-parser.js`) mesh and wraps it via the new
  `engine.importMeshAsScene` as an object3d `solid` `{solidType:'importedMesh'}` — no new mesh/
  render plumbing (rides the existing Convert-to-Scene importedMesh path). Lands in the active
  scene when one is selected, else builds a fresh scene tree (group + sun + ground). Shared
  `buildImportedMeshParams` centres + unit-normalises like convert. RGR: `tests/unit/obj-import`,
  `tests/integration/import-mesh-scene`. Follow-up (the "Buckyball" fallback label) fixed below.
- **Unreleased — 3D scene live-defect batch: gizmo picking, addable shapes, import hardening
  (`3d-scene/p4`, commits `b113151`, `bcdf420`, `1937413`, `446ea02`).** Four units built in
  parallel in isolated worktrees off `1d7e951`, cherry-picked in, gated together.
  - **Gizmo picking (`b113151`).** Jay: "the 3d gizmo disappears when I click on it." Root cause
    was a *fourth* instance of the inline-only scene shape: `_scenePickFaces` rebuilt the depth
    pick surface from `layer.params`, which is empty on a tree, so the real-depth pass was
    silently disabled and the ground plane's coarse centroid depth (−170) beat the box (−32).
    Fix: `_composeSceneGroup` publishes `_sceneAssembled` (cleared each compute pass, never
    serialized) and the pick builder reads it; pick cache re-keyed on `scenePaths || paths`.
    RGR `tests/unit/scene-tree-pick-depth`.
  - **Addable shapes (`bcdf420`).** Jay: "I can't find where to add other shapes." Not merely
    undiscoverable — 8 of 10 primitives (incl. sphere and torus) were **unreachable from the UI**:
    the Add Objects shelf was gated `if (!isSceneGroup)` after the tree restructure, leaving two
    context-menu items hardcoded to `box`/`solid`. Shelf un-gated for scene groups and routed via
    `addObjectToScene`; context menu gained Add shape / Add light categories; empty-state copy
    corrected. Also the imported-mesh `solidType` readout + reversible round-trip.
    RGR `tests/integration/scene3d-add-shape`; one stale assertion in `scene3d-panel` updated.
  - **Import hardening (`1937413`).** Adversarial review of the import found 3 HIGH defects with
    measurements: no vertex welding (5× ink, no shared-edge connectivity), no face budget on the
    OBJ path (57.6k tris = 11.2 min frozen tab), and meshes centred on the origin so they sat
    half-buried. Plus nested-mesh undo bloat, tab-delimited rejection, and silent failures.
  - **Reducer + ground-rest (`446ea02`).** Review of the above returned KEEP WITH FIXES: the
    stride reducer shredded closed surfaces (contours became unplottable 2-point stubs) so it
    became connectivity-preserving vertex clustering — but that clustering wasted budget (a 40:1
    rod kept 36.7%) and collapsed short-axis detail (239 → 27 cross-section angles). Now
    binary-searched grid + per-axis cells (98% budget, 140 angles), re-wound inverted triangles,
    a lower-bound guard (a mutant emitting 3.2% of budget had passed all 9 tests), ground rest
    that survives Radius/Scale, and the convert-to-scene bake capped (was 120,000 faces).
    `package.json`'s `test:e2e` enumeration was also missing `import-3d.spec.js`, so the new
    9-case spec was not gated despite the `playwright.config.js` edit.
  - Gate on the integrated tree: unit 3596 / integration 1516 / visual 67 byte-identical /
    e2e 62 (import-3d 9 executing) / perf 7, `scene3d-drag` flat.
  - **Open for Jay:** adding a shape selects it (shelf disappears — rapid multi-add?); new
    children named `Object 05` not `Torus 05`; ~24-row context menu; the Scene panel's in-panel
    Scene Tree / Boolean Groups sections still read `params.objects` and are permanently empty
    for a scene group (a fifth inline-only site, untouched); `playwright.config.js` pins port
    4173 with `reuseExistingServer`, so concurrent e2e across worktrees can cross-attach.
- **Unreleased — Phase 4A divisions/pen-grammar + hidden-edge EdgeStyle (v1.3.62–1.3.66,
  `3d-scene/p4`, commits `5d232e2`..`8239db7`).** The stroke-division phase (engine already
  shipped divisions) plus the deferred pen grammar and the Phase-4 tail edge styling:
  - **Inc-0 dedup (5d232e2, v1.3.62).** Divided-stroke fragments no longer double-ink a
    coincident undivided duplicate on the same pen. Fragments carry raw parent geometry +
    fragIndex; one shared `createPlotDeduper` keys at each consumer's tol (engine/stats/export
    parity). A fragment claims the parent key only when it gaplessly retraces the whole parent
    on one pen — so a **dashed/multi-pen division no longer suppresses a coincident solid**
    (a lost-ink regression caught by adversarial review). fragIndex keeps self-retracing
    siblings alive. Stack-order independent.
  - **Inc-1 divisions editor (4f99da5, v1.3.63).** First registered `FillControlSurface`
    section: enable + phaseMm + a class list (lenMm / per-class pen / gap) with add/remove/
    reorder, mounted in the ctxbar Stroke Options popover (universal per-layer). Writes route
    `ensureLayerDivisions` → recompute → live preview.
  - **Inc-3 pen grammar (604c5b7, v1.3.64).** `penMode: cycle|weighted` (+ per-class weight),
    `phaseMode: fixed|perPath|jitter`, a serialized seed. Weighted picks each fragment's pen by
    weight via a deterministic FNV-1a hash (no live RNG); fixed now dashes continuously across
    sub-path seams. sanitize/ensure accept the fields in lockstep; defaults no-op. Adversarially
    reviewed sound. (Minor: `_divisionSeed` folds div-seed 0 and 1 — cosmetic.)
  - **Inc-4 hardening (c78babb, v1.3.65).** `PenValidate.resolveEffectivePenId` gives engine
    stats/grouping the same effective-pen rule as export (stale penId no longer mis-counted);
    `mesh.js`/`csg.js`/`scene.js` resolve their sibling Scene3D namespaces at call time.
  - **Hidden-edge EdgeStyle (8239db7, v1.3.66, C-06).** Per-class `edgeStyles`
    {pen, weightMm, dash} for silhouette/crease/boundary/interior + hidden (drop|dash),
    scene-wide on the scene group's Style tab. Defaults no-op (byte-identical); per-object
    x-ray/showHidden stay authoritative and are layered under the scene-wide default. `seam`
    class deferred (open hook for CSG). Adversarial byte-identity confirmed via visual suite.
  - **Inc-2 plot-physics readout (6abd890, v1.3.67).** Document Overview shows per effective
    pen (real plot order): lifts, pen-up travel, draw length, estimated time (machine speeds +
    per-lift time), an all-pens total, and a K-05 min-segment/gap guard (count + warning).
    Extends `computeStats` with `{physics:true}`; read-only (no geometry drift).
  - **Polish follow-ups (v1.3.68–1.3.69, `6728925`..`e4a3bd4`).** (PA) `_divisionSeed` seed 1
    now distinct from the default (seed 0 byte-identical, no saved-doc drift); plot-physics
    swatch contrast on the dark panel. (PB) per-object EdgeStyle overrides (per class,
    inherit-scene default) + per-object stroke Divisions in a scene — the compositor
    partitions emitted paths by objectId and runs the shared `divideChain` per contiguous
    object run (byte-identical default; hardened per adversarial review: no-op skip +
    per-run splice fallback). Overrides are isolated per object.
  - **X-ray fold (ef66c8e, v1.3.70).** Reconciled x-ray with per-class Edge Styles (Jay:
    Option A pure). X-ray = see-through back-face FILLS only; the per-class `edgeStyles.hidden`
    (Drop|Dash) is the sole owner of hidden-EDGE treatment. `SCENE_VERSION` 1→2 migration seeds
    existing x-ray objects to `hidden='dash'` (byte-identical); `edgeStyleFor` became per-field
    merge; the FILL see-through terms stay `visibility`-coupled. New capability: see-through
    fills with dropped hidden edges (or dashed edges without x-ray). Three adversarial-review
    byte-identity regressions found + fixed, pinned by pre-fold goldens.
  - **Convert-to-Scene I1 (b27f43b, v1.3.72).** "Convert to Scene" on a Polyhedron/Topoform
    layer context menu. `engine.convertAlgoToScene(layerId)` calls the algo's new `bakeMesh`
    (polyhedron applies `applyVertexEffects`/`renderedFace` deformers during the bake; topoform
    replicates its `generate()` mesh), normalizes to unit extent, and wraps it as one
    `object3d {primitive:'solid', solidType:'importedMesh', importedMesh, radius}` under a fresh
    scene group seeded with a directional light + ground (mirrors `addSceneTree`). Standalone
    view angles map onto the scene camera; pen/style migrate onto the child; source layer is
    removed (undoable). Rides the existing `solid`+`importedMesh` mesh path — fixed a latent
    `buildPrimitiveMesh` bug that dropped `importedMesh` from the whitelist (undefined for every
    parametric solid → byte-identical). Topoform `contours` mode blocks with a Toast (its scene
    treatment = I5, next). 8 integration + 5 menu-compile tests (RGR); baselines byte-identical.
    Next: I2 (deformers → live `solid` params), I3 (panel/add-object parity), I4 (topoform
    parametric live), **I5 (scene-level depth-slice contour treatment — do next, not deferred)**.
  - **Convert-to-Scene I2 (5017481, v1.3.73).** Parametric polyhedron now converts to a LIVE
    `solid` object3d instead of a frozen mesh. Extracted the deformer math (`hash01`,
    `applyVertexEffects`, `renderedFace`, `applyPolyhedronDeformers`) into `scene3d/mesh.js`
    (exported on `Scene3D.Mesh`); `polyhedron.js` now destructures the one implementation (no
    fork — standalone output byte-identical). `createSolidMesh` applies deformers only when
    `p.applyDeformers` is set (standalone never sets it; the compositor does). Inert deformer
    defaults (expand 100, twist/explode/extrude/shard 0) added to `PRIMITIVE_PARAM_DEFAULTS.solid`
    + `OBJECT3D_PRIMITIVE_DEFAULTS.solid` and forwarded by `buildPrimitiveMesh` → undeformed solid
    renders identically (baselines byte-identical). `convertAlgoToScene` emits a live `solid`
    (solidType + deformer params) for a parametric polyhedron; keeps the importedMesh bake for
    topoform + STL/imported polyhedra. `bulge`/`faceBands` are line-art-only, excluded from the
    solid mesh. New `convert-to-scene-live-solid.test.js`; live-verified (edit deformer on a
    converted object → geometry re-evaluates).
  - **Convert-to-Scene I3 (f885827, v1.3.74).** Panel/inspector parity for `solid`. New scenes
    are always scene-trees (the monolith Add-Objects shelf is retired for scene-groups), so the
    live add path is a layer-context-menu verb **"Add solid (polyhedron)"** →
    `addObjectToScene(id,'solid')` (default solidType `buckyball`, radius 20 scene-consistent,
    inert deformers). The object3d inspector (`buildObjectPanel`, `if(prim==='solid')`) now shows
    a Solid-type dropdown (16 parametric families; `importedMesh` omitted — no STL affordance in
    the panel) + the 5 live deformer sliders (expand/twist/explode/extrude/shard, standalone
    ranges); edits ride the existing commit/liveSlider → `app.regen()` recompute. `bulge`/
    `faceBands` hidden (line-art-only). Box/other prims gate them out; existing scenes byte-
    identical. New `scene-solid-inspector.test.js`. I5 seam: mapper controls live in the Style tab's
    `MAPPER_CONTROLS` table — `contourSlice` extends that, reusing the `SOLID_DEFORMERS` idiom.
  - **Convert-to-Scene I4 (1f546d4, v1.3.75).** Parametric topoform (renderMode wireframe/
    triangleMesh) converts to a LIVE `object3d` chart primitive instead of a frozen mesh.
    `convertAlgoToScene` maps each `sourceMode` → the matching object3d chart primitive
    (sphere/ellipsoid→`ellipsoid`, others name-for-name) with `{sx,sy,sz,detail}` resolved
    exactly as `bakeMesh`/`createPrimitiveMesh` do. **Gotcha fixed:** topoform's `ellipsoid`
    chart applies cosmetic axis factors (rx×1.18, ry×0.72, charts.js:240) the object3d ellipsoid
    doesn't — baked into the mapped sizes so geometry is byte-identical (9-mode parity sweep).
    **Mapper = `hatch`, not `wireframe`** (justified deviation): the scene `wireframe` mapper
    HLR-clips every face edge and is intractable at topoform's default `primitiveDetail 100`
    (~40k faces → convert hangs); `hatch` composes the same mesh in ~1.5s and matches the I1
    bake's own look. A faithful live wireframe treatment is deferred to a compositor-perf pass
    (edge dedup / face budget). **Live:** the 9 chart sourceModes. **Bake fallback:** `cube` (no
    chart analog) + `stlMesh`/imported. **Blocked (unchanged):** `contours` at engine.js:770-772.
    Topoform inspector deferred (generic size/detail controls already cover adjustability). New
    `convert-to-scene-live-topoform.test.js` (14). **I5 seam:** flip the engine.js:770-772 block
    to a live `contourSlice` emit; NOTE the same wireframe-density limit — a contour mapper must
    be budget-aware to survive default detail 100.
  - **Convert-to-Scene I5 (70becd3, v1.3.76) — CONVERT CHAIN COMPLETE.** New `contourSlice`
    object3d mapper: depth-plane cross-sections of a mesh, occluded/self-occluded/shadowed by the
    shared compositor. Slice helper `Scene3D.Slices.buildSliceSegments` (pure/deterministic,
    registered on the namespace — no new script file / no index.html edit) cuts `record.world` by
    N planes (normal = world +z rotated by sliceRotate/sliceTilt, so the cut point stays in world
    space → exact projected depth), reusing topoform's `trianglePlaneSegment` (quads fan-tri'd);
    standalone topoform slicer untouched. Per-record pass in scene3d.js `records.forEach` (after
    curved-surface fill): projects via `scene.projectWorld`, runs each segment through the
    existing `clipper.clipPath(pts,{objectId})` (NO selfObject → through-body self-occludes),
    `emitRuns('sceneFill', hiddenTreatment)`; normal face outline/fill suppressed for
    contourSlice (silhouette still draws). Params (inert): sliceCount 26, sliceAxis 'z',
    sliceRotate/sliceTilt 0, sliceVisibility 'visibleOnly'. **Budget-aware (I4 perf constraint):**
    tri×plane cap (SLICE_TRI_BUDGET) + occluder-adaptive plane reduction (maxClip =
    clamp(SLICE_TEST_BUDGET/(occluders+1),400,12000)) + hard per-record clip counter (overflow →
    raw front-only) + draft frames skip HLR + MIN_RUN_MM sliver floor; guard test (detail-80
    sphere × 120 slices ~660ms); convert at default detail ~3.9s incl. full recompute. Convert
    block at engine.js flipped: contours → contourSlice child (lineCount→sliceCount,
    planeRotate→sliceRotate, planeTilt→sliceTilt, contourVisibility→sliceVisibility). I5.5
    controls in scene3d-panel Style tab. Only intended baseline flips: convert-to-scene (d)/(d2)
    + live-topoform (d) block-asserts → emit; visual 67/67 byte-identical. New
    `scene3d-contour-slice.test.js`. **Adversarial review (new render output) found + fixed a
    SEVERE budget-model defect** (e177b81, v1.3.76): the original derived plane count from the
    global occluder count, so at raised `primitiveDetail` the contour output collapsed to ~8
    fragments, flickered with camera pose, disagreed draft-vs-full, and was perturbed by unrelated
    objects (all confirmed empirically). Fix: **plane count is now a pure function of `sliceCount`
    alone** (occluder count / camera / draft / other objects never change it); each plane's cuts
    are **linked into continuous rings** (a second collapse — thousands of sub-`MIN_RUN_MM` chords
    the floor silently dropped); perf bounded by a **fixed HLR clip-work budget** (sampled length ×
    occluders) that degrades by emitting overflow rings RAW, never by dropping planes; draft = full
    minus HLR at the same plane count; `fullContour` back rings now dash on solids via `forceHidden`
    (not only x-ray); dead `sliceAxis` removed; budget comment corrected. 5 RGR regression tests
    (non-collapse at detail 80/100, camera invariance, draft/full parity, scene-content invariance,
    solid fullContour) fail on 70becd3, pass after; count now flat ~1 ring/plane across detail;
    detail-100 convert ~2.6s; visual 67/67 byte-identical. **Capped/deferred:** on pathological
    (detail > 100) density only occlusion fidelity degrades (overflow rings raw), never the count.
  - **Scene-tree object-manipulation regression fixes (751c159, v1.3.77).** Three live bugs Jay
    hit after the scene-tree migration, one root cause: object-manipulation code saw only the
    legacy inline `params.objects` (empty on a tree; objects live on child object3d layers at
    `child.params.*`). Fixes: (1) drag-nest — `sceneNestContainerFor` (layers-panel.js ~:2231)
    + `_lvlDoMove` redirect (~:176) so an object3d dropped resolving to a scene container nests
    (parentId=container), preserving booleanGroup3d→role:'solid' revert; reorder-within-scene
    still falls through. (2) primitive swap — `setSceneObjectPrimitive` (renderer.js:12147) maps
    ids via child-aware `_sceneObjectById` and writes `child.params.primitive` + resets
    `child.params.params`; ctxbar reads current primitive via `getSceneObjectRecord`. (3) rotation
    gizmo — `_sceneRotationOwner` resolves any scene descendant → scene3d group; get/hit/draw
    3DRotation accept the group; `bounds.corners` guard relaxed when a `_sceneGizmoAnchor` exists.
    Deliberately kept `_sceneObjects` inline-only (array-identity writers would corrupt a tree);
    reads/writes route through `_sceneObjectById` (returns `child.params` view). 12 RGR tests.
    Adversarial-reviewed: SAFE, byte-identical for monoliths. **Follow-up (task #93, NOT fixed):**
    other ctxbar bridges still inline-only on trees — x-ray toggle, delete, duplicate,
    drop-to-ground, ground-drag, style-flyout writer, name readout.
  - **Scene-tree bridge cluster fix (0aad1b3 + d03f1d0, v1.3.78).** The follow-up from the row
    above: made the remaining scene-object bridges child-aware via `_sceneObjectById` /
    `_allSceneObjectRecords` (kept `_sceneObjects` inline-only by design). Fixed on a tree:
    x-ray/visibility toggle (writes `child.params.visibility`), delete (child layer via
    `engine.removeLayer` — boolean groups cascade their operands), duplicate (child layer via
    `engine.duplicateLayer`; **boolean-group clone offsets its OPERAND transforms +10 x/z** since
    the group itself carries no transform — a bug caught by adversarial review, was stacking the
    clone on the original), drop-to-ground, ground-drag (all 3 sites), Style/Shadow/Highlight/
    X-ray flyout writer `setSceneObjectField`, object-name readout. `_allSceneObjectRecords`
    enumerates only DIRECT top-level object3d children (not boolean operand grandchildren —
    fixes ground-drag snap asymmetry). 15 RGR tests incl. boolean-group dup/delete + monolith
    parity. Adversarial-reviewed (1 confirmed bug found+fixed, monolith byte-identical). Full
    gate green. Closes task #93.
  - **Phase 5 #3 — Quantitative X-ray, interpretation A (ad4f0bf, v1.3.79).** Depth-cued
    see-through back-fill: new opt-in `xrayDepthCue` param (off|density|weight|both, default off
    → byte-identical). When on + object is x-ray + `!draft`, the back-face fill is modulated by
    depth-behind-front-surface: `norm=clamp((frontDepth−backSampleDepth)/objDepthExtent,0,1)`
    (front ref = frontmost `HLR.fitSupportPlane` covering the back-line midpoint, faceted;
    near-z bound for curved). `density` = full hatch then deterministic golden-ratio dither keyed
    to norm (floor XRAY_CUE_MIN_KEEP=0.25, bypasses backDensity, no double-thin); `weight` =
    `meta.weightScale` ramp 0.5→2.2 (geometry unchanged, honored by renderer+SVG export). No RNG.
    Rides existing depth data + per-stroke hooks — no renderer/export change. Faceted + curved
    both done (curved uses near-bound front ref; per-point is a future fidelity upgrade). 8 RGR
    tests (deep>shallow, monotonic weight, off golden byte-identical, solid unaffected,
    determinism). Adversarial-reviewed SAFE. Was Jay's Phase-5 #3 (first in his order #3/#1/#4/#2);
    interpretations B (thickness readout) + C (iso-depth contours) noted NOT built. Design:
    scratchpad/design-quantitative-xray.md.
  - **Deferred:** Phase 5 backlog (OBJ import, Manifold WASM booleans, curved−curved CSG,
    turntable export, v2 modifiers, etc. — needs prioritization). Known
    flaky test: `divisions-editor-section` weighted-pen-spread (probabilistic; passes isolated,
    intermittently fails under parallel load) — de-flake candidate.
- **Unreleased — 3D Scene Studio → layers-panel scene tree (v1.3.56–1.3.61, `3d-scene/p4`,
  commits `541231e`..`a2ff2cf`).** Decomposed the monolithic single `scene3d` layer into a
  real layer tree, in six increments: **A** new `object3d` + `booleanGroup3d` layer types
  (delegate to the scene renderer; no math fork). **B** scene-GROUP compositor —
  `_composeSceneGroup`/`collectSceneParams` mirror the morph-group pattern, collecting child
  object/boolean-group layers into the existing whole-scene HLR/lighting/shadow pass;
  `_sceneConsumed` children emit nothing; the collection UNIONs children with any inline
  `params.objects/groups`, so a scene layer with no child layers renders byte-identically
  (permanent back-compat safety net). **C** layers-panel tree rendering + add-object (button +
  right-click) + multiselect→create-boolean-group + drag-in/out role, via the existing
  parentId/isGroup nesting. **D** `Add Layer → 3D Scene` now makes a tree; canvas click selects
  the child object layer (sceneTarget.objectId == layer id, no lookup); the Inspector/Style/Tone
  panel re-keys to the selected object / boolean group / scene; `expandMonolithToTree` promotes a
  monolith in place. **E** ground + lights as `sceneGround3d`/`sceneLight3d` child rows (sun
  gizmo arms on selecting the light child; delete-ground → ground off). **F** migration —
  `VECTURA_FORMAT_VERSION` 1→2 + `STATE_MIGRATIONS[1]` expands saved monoliths to trees on
  import (identity-preserving, idempotent, render byte-identical; presets stay monolith via the
  inline-union). Every increment: full suite green + live-verified. Deferred (plan §5): nested
  boolean-in-boolean deep migration/UI.
- **Unreleased — 3D Scene Studio live-acceptance batch (v1.3.53–1.3.55, `3d-scene/p4`).**
  CSG triangulation-fan suppression under wireframe (`0869b72`), inverse/subtractive shadow mode
  for dark paper (`9785656`), and frontmost-object click picking + per-object hover hint
  (`959619f`, with the crude whole-layer hover highlight suppressed for scene3d).
- **Unreleased — 3D Scene Studio CSG + light-model completion (v1.3.34–1.3.39, `3d-scene/p4`,
  commits `2fa2fee`..`37c5754`).** Closes the deferred artistic + geometry backlog that trailed
  the v1.3.25–1.3.33 controls batch:
  - **CSG boolean solid/hole (2fa2fee, v1.3.34).** Objects are Solid or Hole; a subtract group
    carves a real rectangular hole (correct cut walls, silhouette, shadow) through the existing
    HLR pipeline. New `Scene3D.CSG` (Evan-Wallace BSP on the repo index-mesh, volume/winding
    pinned) + `Scene3D.Boolean` (`resolveAssembly` — ungrouped objects stay byte-identical,
    a subtract group collapses to one `csg` unit; draft/failure/budget-overrun fall back to
    uncarved children).
  - **CSG curved holes, union/intersect, grouping UI (cb293a9, v1.3.35).** Booleans admit curved
    children (box−cylinder, sphere−box; detail-capped, shared triangle budget); `CSG.union` /
    `CSG.intersect` via op-aware group resolution (union = ⋃solids − ⋃holes, intersect =
    ⋂solids − ⋃holes), multi-solid seam-weld, depth-first nested groups with a cycle guard.
    New **Boolean Groups** panel (create group, op, add/remove/reorder object-or-group children,
    per-child Solid/Hole role) + scene-tree op-glyph badges. Interior fan-triangulation
    T-junctions no longer drawn (kills spurious radiating lines on carved/curved faces).
  - **Point/spot light polish (3e554ec, v1.3.36).** All four backlog items: spot shadows respect
    the cone + range, a soft range/falloff floor, per-sample light evaluation for large curved
    objects, and consolidation of the world-projection helpers onto one shared `_sceneProjectWorld`.
    Directional projection stays byte-identical.
  - **Area light (377d846, v1.3.37).** Fifth light type — gentler terminator + softer shadow by
    averaging N deterministic Fibonacci-sphere sub-samples across its Size (Size/Samples controls,
    reuses the 3-axis position gizmo). No-area-light scenes are byte-identical.
  - **Emissive objects (69b0089, v1.3.38).** Sixth and final light type — an enabled
    `object.emissive` acts as a co-located point light (range 0) shading every other object and
    self-renders its glow via the burst emitter (radial rays / concentric halo, optional
    blank/bright core).
  - **Ctxbar multi-select "Mixed" display (163db3b, v1.3.39).** When 2+ objects disagree on a
    contextual-toolbar control, the Style/Shadow/Highlight/X-ray flyouts show an explicit **Mixed**
    state (per-control agree/differ fold over the selection); editing from Mixed applies to all
    selected objects. Mirrors the MSC-1 stroke-weight pattern.
  - **Per-fragment by-face CSG styling (37c5754).** A combined boolean unit no longer flattens to
    the primary solid's style — each output fragment is attributed back to its originating
    `{objectId, faceId}` (threaded through the BSP `shared` slot, carried through weld/sliver-drop)
    so faces, edges, x-ray, and highlight resolve each fragment through the ordinary style cascade.
    Gated + deterministic: a uniform-style unit adds no override and stays byte-identical.
  - **Still deferred (tracked under Later):** exact smooth curved−curved CSG cut curves — booleans
    on curved prims ship a detail-capped tessellation approximation, not an analytic intersection.
- **Unreleased — 3D Scene Studio artistic-controls batch (v1.3.25–1.3.33, `3d-scene/p4`,
  commits `a756202`..`8920f55`).** Nine commits closing Jay's artistic-requirement asks:
  - **Positional point + spot lights (a756202, 9ccfa4f).** Engine is now position-aware —
    point = direction-to-surface Lambert with linear distance falloff over a range; spot adds
    a cone gate (half-angle + soft penumbra); both cast **perspective** ground shadows. On the
    canvas a selected light shows a **3-axis translate gizmo** (point/spot drag world XYZ,
    unclamped; the Sun re-derives azimuth/elevation; a spot draws its cone axis) with a restore
    handle + panel **Reset light**. Lights strip adds **+ Point** / **+ Spot**; the light
    Inspector is type-complete. The lighting model is now directional/ambient/point/spot.
  - **Shared stroke treatment + density fix + crosshatch families (4bef991).** Line type
    (solid/dashed/dotted/dash-dot + dash scale), deterministic hand-drawn wobble, and
    overstroke, stamped at the emit chokepoint (canvas + SVG). Density-under-tone bug fixed
    (fill density is authoritative, tone a multiplier). Independent crosshatch families
    (cross angle delta, cross density ratio, triple hatch).
  - **True Archimedean spiral fill (c4ee71a).** The spiral mapper on faceted prims draws one
    continuous Archimedean spiral clipped to each face region (was stacked concentric rings);
    curved prims keep the wrapped surface helix. New pitch/offset/center/axis-snap/mode/
    eccentricity controls.
  - **Per-mapper control inventory (41f3c30).** A `MAPPER_CONTROLS` descriptor table drives the
    panel: hatch angle-reference + boustrophedon link-fill; contour surface/region + step;
    stipple mark shape/size/angle/jitter; wireframe per-edge-class visibility + show-hidden.
    Every control is a no-op at default.
  - **Selectable highlight treatments (358c8e9).** The specular band renders as blank / keep /
    dashed / dotted / sparse / altFill / burst / stipple-out (band count, pen, density);
    default `blank` is byte-identical.
  - **X-ray back-face fills (18a1d91).** X-ray now shows the far surface through spheres and all
    primitives (dashed, reduced-density back family) plus hidden-edge dashing; solid output
    unchanged.
  - **Controllable cast shadows (8f06433).** Scene shadow bag — angle (or follow light), density,
    pen, line type, and a layered penumbra (2–4 nested inset passes) — plus a per-object
    Auto/On/Off cast toggle; defaults reproduce the old shadow exactly.
  - **Per-object context-bar flyouts + border (8920f55).** Persistent Style / Shadow / Highlight
    / X-ray dropdown pills on the contextual task bar (stay open through mapper switch + slider
    drag, one undo per gesture); the one new render feature is a per-object **Border**
    (silhouette + boundary overstroke on an optional accent pen, off by default).
  - **Deferred at the time (now shipped in v1.3.34–1.3.39 — see the CSG + light-model completion
    entry above):** area + emissive light types; CSG solid/hole + group boolean; multi-select
    mixed-value display in the ctxbar flyouts; the point/spot polish list. Only exact smooth
    curved−curved CSG cut curves remain deferred (tessellation approximation ships).
- **Unreleased — 3D Scene Studio acceptance fixes D/E/F/H/I + convex-hull shadows (v1.3.19–1.3.21).**
  On `3d-scene/p4`, from Jay's live-test batch 2: (E) the sun widget projects the toward-sun
  vector through the scene camera so elevation reads as on-screen height (was radius-encoded →
  inverted); (H) mapper None on a curved primitive shows the clean silhouette, not the whole
  tessellation mesh; (B2) cast shadows adopt the light-lab convex-hull footprint per caster
  (drops the fragile per-face boolean union); (D/I/F) new `Scene3D.SurfaceFill` wraps
  hatch/crosshatch/contour/spiral/stipple around the parametric surface with per-sample
  tone-driven density, the brightest band left blank as the highlight (retiring the solid-white
  specular disc), and hatch ≠ crosshatch. (J) a unified Cinema4D-style per-object transform
  gizmo (move arrows + rotate rings + scale boxes, all shown at once) drives
  params.objects[i].transform and supersedes the legacy corner-scale handle; the scene orbit
  gizmo still drives the camera. (G) multi-light shading FOUNDATION landed (v1.3.23): scene
  shades from every light — ambient fill + per-directional weighted Lambert
  (`Regions.combinedIntensity`, clamped), each shadow-casting directional light drops its own
  footprint, lone sun byte-identical. Still open on this branch (G, next increments): the panel
  UI to add/manage lights (per-light inspector, add ambient/directional, delete), and positional
  point/spot lights (position gizmo + per-face light direction + point-shadow projection); area
  and emissive lights are later.
- **Unreleased — 3D Scene Studio acceptance fixes A/B/C (v1.3.18).** On `3d-scene/p4`:
  (A) deleting the last object no longer resurrects a default box — `normalizeParams`
  seeds Box 1 only when the `objects` key is absent, never for an explicit empty array;
  (B) cast shadows clip casters to `y ≥ 0` before projecting (no mirrored bow-tie for a
  straddling caster) and the default box rests on the ground so its shadow pools from the
  base; (C) the orbit gizmo coalesces its regen on rAF at draft detail and shadows render
  on draft frames, so objects/shadows no longer vanish mid-orbit. RGR tests added
  (scene3d-generate: empty-scene; scene3d-shadows: single-sided footprint). Still open on
  this branch (Jay live-test batch 2): sun-elevation inversion in the widget mapping,
  the specular "white disc" on the dark side, "None = outline" on curved objects, and
  curved-surface tone/mappers that follow the form (leverage topoform/terrain/polyhedron/
  spiralizer/rasterPlane surface-wrapping code) — plus the future multi-light-type system.
- **Unreleased — 3D Scene Studio Phase 3 (Mappers, feedback #5).** Off `3d-scene/p2r` on
  branch `3d-scene/p3`: four surface-fill mappers — **crosshatch** (hatch + perpendicular pass),
  **contour** (concentric inset rings), **spiral** (rings stitched into one inward snake),
  **stipple** (deterministic jittered dot lattice, no RNG) — joining none/hatch/wireframe. New
  `Scene3D.Mappers` module (`regionFill(mapper, loops, {spacing})`, pure 2D on closed screen
  loops); reuses `GeometryUtils.insetMultiPolygon`/`stitchConcentricRings` (hole- and
  concavity-safe boolean offset) + `circlePath` + `PathBoolean.pointInPolygon`. scene3d.js
  dispatch: SURFACE_FILL (outline+crease suppression) / REGION_MAPPERS routing; flat faces fill
  IN THE FACE PLANE (uv scaffold → project back, correct mm density + foreshorten), curved fills
  the linked silhouette loops; region spacing reads the Density slider (decoupled from tone);
  draft uses the cheap screen hatch for all mappers. params.js whitelist + panel Select picker.
  Review gate (8 confirmed) all fixed: stipple blank on triangular faces (pointInPolygon needs the
  closed ring), stipple cap → uniform thinning, contour/spiral hole-carving + concave via boolean
  offset, mapper-switch preserves Density/Angle. 16 mapper tests + panel coverage; verified live
  on box/sphere/torus/icosahedron.
- **Unreleased — 3D Scene on-canvas resize (feedback #1).** Off `3d-scene/p2` on branch
  `3d-scene/p2r`: a uniform-scale gizmo (corner handles on the selected object's projected
  bbox → `transform.scale` about centre) and a box **face-pull** knob (a box face selection
  maps `face:±X/±Y/±Z` → `sx/sy/sz`; drag the face out to grow that dimension). Both reuse
  the once-per-gesture history + rAF draft-regen machinery (`_scheduleSceneDragRegen`),
  commit full-quality on release, and Escape-restore. Curved primitives resize via the corner
  handles + the inspector's per-dimension live sliders. Verified live (scale 1→1.6; face-pull
  sx 40→68) + 8 RGR tests.
- **Unreleased — 3D Scene Studio Phase 2 (Light).** Two file-disjoint streams (2A
  core: lighting/regions/shadows; 2B UI: sun widget, tone editor, paper preview) built
  in parallel against a frozen contract (L1–L5), adversarially reviewed + judged, and
  integrated on branch `3d-scene/p2`: a single directional sun drives light-made **tone**
  (intensity → band → coverage → hatch spacing, per-face for flat prims, group-mean for
  curved, darkest-band cross-pass, specular hotspot) and ground **cast shadows**
  (silhouette → y=0 projection, class-union via `FillBoolean.safeOp`, grazing clamp). An
  on-canvas **sun widget** and a draggable **cast shadow** both aim the light; the panel
  gains a Tone editor + Sun inspector; a pen-true **paper preview** toggle renders on the
  true stock colour. Also folded in from live feedback: per-face **plane-projected surface
  hatch** (a cube reads as three foreshortened 3D planes), inspector **live-preview on drag**
  (one undo/gesture) and **double-click-to-default**. Draft drags skip shadows + tone + the
  plane hatch for a responsive frame (≈60fps at 12 objects); full quality resolves on release.
  Review gate found 13 confirmed (2 must-fix: sun drawn on the shadow side; light inspector
  never opened) — all fixed and live-verified. Deferred: `PRH-025` (coarse live draft shadow),
  `PRH-026` (track double-click reset). Verified live: Golden-Hour hero (tone bands + cast
  shadows), sun-widget aim, live inspector.
- **Unreleased — 3D Scene Studio Phase 1 (core scene MVP).** Three file-disjoint streams
  (1A engine, 1B panel+cascade, 1C selection/canvas) built in parallel against a frozen
  contract, adversarially reviewed and judged, integrated on branch `3d-scene/p1`: the
  `scene3d` layer type with flat-face HLR (support-plane depth + owner-aware depth buffer),
  edge classification, x-ray mode and styleable ground; the bespoke Scene panel (shelf /
  tree / inspector) + `StyleCascade` (face>object>scene, provenance) driving per-object and
  per-face pen + none/hatch/wireframe mappers; scene selection (V objects, A faces/edges,
  Alt-cycle, marquee, ground-drag + `D` drop, snapping) with scene context-bar contexts and
  right-click verbs; asset-aware `cloneLayerParams`/`duplicateLayer`. Live drag coalesces
  regen onto rAF at draft detail (12-object ≈ 60fps). Default camera pitch corrected to +20
  so object tops are visible. Verified live: 6-box gate composition styled per object AND
  face, per-pen SVG export, full selection/menu/drag flow. Follow-ups under **Next**.
- **Unreleased — 3D Scene Studio Phase 0 (enablers).** Four file-disjoint streams built in
  parallel, adversarially reviewed and judged, integrated on branch `3d-scene/p0`:
  effective-pen SVG export (grouping/dedupe/sort by `path.meta.penId || layer.penId`),
  `Vectura.StrokeDivide` + engine division stage downstream of optimization
  (`layer.dividedPaths` served at top precedence to canvas/stats/export, persisted),
  SceneMesh extraction (`Scene3D.Charts`/`Scene3D.Mesh` consumed by
  spiralizer/topoform/polyhedron, byte-exact baselines unchanged, 136 parity tests),
  and `FillControlSurface.registerSection` (caps-gated sections, bit-identical legacy
  hosts). Three judge-confirmed defects fixed pre-commit (export sibling-fragment
  dedupe, stale `dividedPaths` on direct `optimizeLayers`, curves-on flattening in the
  divider). Follow-ups tracked under **Next**; deferrals recorded in CHANGELOG.
- **Unreleased — Live Corner styles (Round / Inverted Round / Chamfer).**
  Corner widgets on parametric shapes and freeform hard corners carry a per-corner
  style: Alt/Option+click cycles it (selected set when 2+ corners selected), ↑/↓ cycles
  it live mid-drag with a style-specific cursor glyph, double-click opens an anchored
  Corners dialog (style buttons + radius). Inverted Round = vertex-centered concave
  arc; Chamfer = straight cut; both share the round widget/drag/label/max-red plumbing.
  `shape.cornerTypes` + per-anchor `cornerType` serialize. Covered by
  `tests/integration/live-corners-styles.test.js` (12 tests) + Playwright in-app pass.
- **Unreleased — Smooth unified on industry-parity corner rounding
  (`GeometryUtils.roundCornerAnchors`).** All four Smooth surfaces (Object menu /
  context menu one-shot, ctxbar progressive slider, Post-Processing Lab Smoothing,
  shape-layer rebuild) now share one mechanism: tight faithful re-trace + fillet arcs,
  linear across the full control travel. Killed: the Laplacian one-shot (shriveled
  closed shapes), the slider's tolerance-loosening (reshaping + dead top half past 50),
  the engine's loose-fit "smoothing", and the shape-layer Catmull-Rom bulge (the
  lopsided-ring self-intersection test now asserts the fix). Shape-layer rounding is
  anchor-preserving (`filletSharpAnchors`); text's stroke-font bezierizer kept its
  Catmull pass via the extracted `catmullRomAnchors`. Post-Processing Smoothing +
  Simplify sliders regen live during drag (`regen({preview:true})`, history once per
  gesture) and full-quality on release. Note for the "fillet-vs-gate ordering" follow-up
  above: smoothing now routes through `applyCornerRounding`, NOT `toCurveAnchors`'
  `cornerRadius` — that gate ordering stays latent/uncalled. Five
  `*-curves-on-smooth` visual baselines deliberately regenerated (the old loose fit had
  visible distortion, e.g. a spurious spike on the stock lissajous).
- **Unreleased — paint bucket venn faces: overlapping closed rings expose lens/lune/union
  rungs in the fill ladder.** Root cause of "can't fill the venn overlap of two circles":
  `findFillTargetStack` only carved sub-regions against OPEN barrier paths
  (`collectBarrierPaths` skips closed rings), so two closed circles laddered
  circle → circle → doc bounds in every prior version — verified empirically at v1.3.2 and
  v1.2.73 (identical stacks; NOT a regression from AUD-05 or the curve rework, which were
  both ruled out). Fix: when the cursor ring partially overlaps sibling rings (vertex
  in/out crossing test, bbox-gated), boolean-carve the cursor face (∩ of all
  cursor-containing rings − ∪ of the overlapping rest) via `FillBoolean` and prepend it;
  append the group union before doc bounds. Ladder for a venn lens is now
  lens → circle → circle → union → canvas. Degenerate input degrades to the classic ladder
  (AUD-05 guard). Covered by `tests/unit/paint-bucket-venn-regions.test.js` (RGR-proved);
  verified in the running app (hover highlight, scroll rungs, hatch fill clipped to lens).
- **Unreleased — coverage ratchet: `vitest.config.mjs` gains `coverage.thresholds`.**
  Pinned ~1 point below measured coverage (2026-07-18: lines 84.14%, functions 78.48%,
  branches 70.68% → thresholds 83/77/69) so the CI `test:coverage` job fails on silent
  erosion instead of never failing on a drop. Mechanism red-proved (a single-file coverage
  run trips all four thresholds, exit 1); full `test:coverage` green with the ratchet in
  place. Move thresholds up as coverage rises; never down without a decision recorded here.
  (Last item graduated from the 2026-05 test-suite review's "Immediate" tier; the remaining
  review items live under Later → test-suite refinement batch.)
- **Unreleased — AUD-05: degenerate geometry can no longer crash the boolean pipeline.**
  polygon-clipping throws ("Unable to complete output ring") on degenerate input; the four
  `FillBoolean` ops now route through a `safeOp` guard that warns and returns `[]` instead of
  throwing, and records the failure (`FB.consumeLastOpError`) so `recomputeCompound` can tell
  a failure from a genuinely empty result — on failure it writes the un-combined child paths
  (user geometry stays visible) and leaves the cache unset so a repaired shape retries the
  real op. Scope note: the audit's "~25 raw sites" had consolidated — `halftone.js` and
  `ui-text-specimen.js` already guard locally and everything else routes through
  `FillBoolean`, so the four ops are the single choke point. RGR:
  `tests/unit/fill-boolean-safe-op.test.js` (red-proved the crash: the injected throw
  propagated through `refreshAllCompounds`; a real geometric repro was attempted first — the
  vendored build absorbs bowties/issue-tracker cases — so the throw is monkeypatched per
  spec). Verified in-app: healthy compounds recompute byte-identically.
- **Unreleased — AUD-02: `.vectura` files carry a schema version with a migration path.**
  `exportState()` stamps `formatVersion: 1`; `importState()` runs the new `STATE_MIGRATIONS`
  table (absent field = version 0 legacy, 0→1 no-op) so the next incompatible format change
  has exactly one place to live; opening a file saved by a NEWER build loads best-effort and
  surfaces a non-blocking warning toast; `PresetSync.buildDoc` stamps preset docs too. Format
  documented in `docs/vectura-format.md`. RGR: `tests/unit/vectura-format-version.test.js` +
  `tests/integration/vectura-format-version.test.js` (stamp + toast red-failed pre-fix; legacy
  round-trip and no-false-warning armor). Preset-bundler output verified byte-identical.
- **The three Simplifies — FIXED 2026-07-14 (`de9a9f9`).** The Lab's Simplify now re-fits the curve
  with the toolbar's fitter (`fitBezierAnchors`) instead of stripping its handles into chords;
  deviation from the true curve drops from **83.9 mm to under 2% of the path diagonal**. Also fixed:
  the quality gate's decline-to-raw-polyline (which made Simplify *invert* — a flowfield went 8,899
  points at 0.75 to 10,224 at 1.0 while ~30% of paths silently lost their curves), the readout's
  mismatched units (and its shape-layer `Points 6→6`), and a bug where re-fitting on every generate
  silently re-authored anchors the user had hand-placed. A concurrent session's stranded fix
  (delegate to `toCurveAnchors`) was checkpointed, its tests kept, and its approach discarded —
  verified in the running app, that fit DECLINES the real input and changed nothing. The remaining
  follow-ups (P2 rename; fillet-vs-gate ordering) are tracked under **Next**; the full review
  record lives under **Decisions**.
- **Unreleased — the Algorithm dropdown never loaded the factory Default.** Reported as "Default presets
  are no longer being loaded during algorithm load". They never were, on that path: `restoreLayerParams`
  rebuilt a swapped layer's params from `ALGO_DEFAULTS` alone, so the layer claimed
  `preset: '<type>-default'` while carrying none of what that preset curates, and the gallery honestly
  read "Custom". Same bug in "Reset to Defaults". Three things worth keeping:
  1. **The bug was older than the work it was blamed on.** Serving the pre-sparsification commit and
     driving the real `<select>` reproduced it exactly. This cycle's preset work did not break it — it
     made it *visible* (a sparse factory preset means the divergence is now precisely the curation, and
     the new modified-parameter dots light it up). Worth confirming *when* a regression started before
     reaching for the revert: the fix here extends this cycle's work rather than undoing it.
  2. **A "single definition" only holds if every caller uses it.** `Vectura.factoryParams()` was
     introduced as the one definition of factory state because it "was previously re-derived in three
     places that could drift apart" — and then only the first of the three was switched over. The other
     two kept their hand-rolled copy and kept drifting. Introducing the canonical helper is half the
     job; retiring the duplicates is the other half.
  3. **Shipped config handed out by reference is a time bomb.** `factoryParams` merged preset params with
     `Object.assign`, so every new Raster-Plane layer shared `rasterplane-default`'s `noises` array with
     the library itself. Deep-cloned now.
  Known, separate, still open: after a swap, terrain's gallery still shows "Custom" although its params
  are now correct. The gallery compares a live noise rack (normalized to 53 keys on first regen) against
  `ALGO_DEFAULTS`' 36-key entry, which can never match; a fresh layer only reads "Default" because its
  label is computed before the normalization lands. Adjacent to the in-flight noise legacy-key work, so
  deliberately left alone.
- **Unreleased — the same Occlusion Bias bug in Terrain, and the preset-pins-junk bug class.** Two
  follow-ups from the Raster-Plane work, each investigated in an isolated worktree. Both were
  confirmed real and fixed. Three things worth keeping:
  1. **A stochastic A/B must pin the seed.** Terrain mints a random seed per layer, so
     `render(bias 0)` vs `render(bias 0.5)` built two *different mountains* and reported the
     difference as the effect of the change. The delivered anti-stipple guard was flaky for exactly
     this reason and passed only by luck. It fooled *me* too: my first check of the vanishing-point
     change concluded it had moved terrain's render (125 vs 136 paths) — that was seed noise, and
     with the seed pinned the change is byte-identical. An A/B on a stochastic algorithm measures
     nothing until the seed is held still.
  2. **A comment is not evidence.** `terrain.js` asserted its bias "stops adjacent rows z-fighting";
     measurement showed terrain cannot occlude itself at all (a row is tested only against strictly
     nearer rows, and its own band is degenerate). The claim had been true of a different design and
     outlived it.
  3. **The preset-pins-hidden-junk signature is now guarded generically.** A full-dump preset freezes
     values for modes it is not in — invisible until the user switches mode, then they bite
     (terrain's two-point vanishing points collapsed the trapezoid to a rectangle: zero horizontal
     convergence). The guard in `factory-preset-inactive-mode-pins.test.js` names no algorithm and no
     value — no factory preset may pin a param its own `showIf` gate hides. It caught
     `spiralizer.sphereRadius` on arrival.
- **Unreleased — Raster-Plane See-Through makes the planes see-through, not absent.** With Lines
  as Planes on, See-Through routed to the plain stacked-wire branch: the slices were never built,
  so the vertical geometry vanished and only the top profiles drew. It is now a hidden-line
  *style* layered on the same builders — `buildLines`' slab path and `buildCardboardPlanes` both
  take a `dash` flag, keep the identical occluder set, and run the floating horizon in `'dash'`
  mode, so an occluded span comes back as a dashed hidden line instead of being dropped. Back-
  facing edges (culled under HLR as interior) are kept when dashing — in an x-ray view the far
  side of a slice is exactly the line you want to see. Consequences: Plane Width is live under
  See-Through (slab vs cardboard both x-ray), and Occlusion Bias — the horizon tolerance this
  path reads — is no longer hidden by the panel's `depthBiasSelf` gate. The one genuinely
  occlusion-free render, plain wires + See-Through, is untouched.
- **Unreleased — Raster-Plane Lines-as-Planes clips exactly at the curtain border.** Occlusion
  Bias defaulted to `0.5`, and in the floating-horizon pass that number *is* the slack a farther
  row gets before it is hidden — so every row poked up to half a pixel through the curtain in
  front of it (hooks/whiskers at each border, worst at thin Plane Widths). Now `0` everywhere a
  new layer can pick it up. Three architectural notes worth keeping:
  1. **A default lives in three places here, and the app reads the one the tests don't.**
     `ALGO_DEFAULTS.rasterPlane`, the algorithm's own `finite(p.depthBias, …)` fallback, and
     `user-presets/rasterPlane/default.vectura` — the preset a fresh layer actually loads, which
     *overrides* `ALGO_DEFAULTS`. Unit tests call `generate()` directly and see only the fallback,
     so they went green while the running app still shipped the bug. Any default change to a
     preset-backed algorithm has to touch the `.vectura` file and re-run `user-presets:bundle`,
     and has to be confirmed in the browser — this is precisely the case the "not done until
     observed in the running app" rule exists for.
  2. **Bias and rasterisation are two different errors, in opposite directions.** Bias lets ink
     *overshoot* into an occluder; the horizon's sample grid makes a clipped run stop *short* of
     it. Fixing one alone just trades it for the other, so both must be pinned by tests at once
     (`raster-plane-plane-overlap.test.js` does). The horizon now bisects the true crossing rather
     than cutting at the last sample.
  3. **Occluder pitch and sampling stride are separate concerns.** They were one `resolution`
     option, so buying a sharper silhouette also bought proportionally more redundant sampling
     (5× finer columns cost +75% render time). Split into `columnResolution`; the same accuracy
     now costs ~+15%. A rasterised horizon still has an irreducible sub-pitch rounding floor — the
     exactly-zero route is the analytic polygon clip already used by mesh/topography.
- **Unreleased — left/right-aligned text pins its alignment edge in ALL modes.** Fit-to-frame
  left/right-aligned text now pins the alignment cell edge to the matching frame edge
  (was: block re-centred every keystroke, pushing the left side leftwards while typing);
  `justify-all` left-anchors like `justify-left`. Centre align unchanged. RGR in
  `tests/unit/text-point-anchor.test.js` (stale fit-stays-centred assertion replaced with
  the new contract); verified in-app with Dancing Script fit-mode typing.
- **Unreleased — 3D rotation gizmo: 3 axes everywhere, no backing disc, amber/violet/cyan
  palette.** Polyhedron + Raster-Plane gained real Rotate Z (`roll` param through the shared
  Geometry3D view, View → Rotate Z slider, gizmo outer roll ring); the gizmo's circular
  underlay disc is gone (rings draw directly over the artwork); axis rings recolored off
  red/green/blue → amber X / violet Y / cyan Z across all six skins (pen-color clash +
  red-green color-blindness). RGR coverage in `tests/unit/3d-gizmo-three-axes.test.js`;
  verified in-app via Playwright (both themes, roll-ring drag drives `params.roll`).
- **Unreleased — welded-script junction fit quality (hooks/teeth/S-wiggles).** Follow-up to
  the keystroke-stability fix: forced-corner run endpoints in `GU.reduceAnchors` now take a
  windowed chord over the run (clamped to run arc length) instead of the single adjacent
  raw chord — clipper noise at junctions mis-aimed the cubic and ~1mm hooks were accepted
  between sparse error samples. Weld `cornerAngleDeg` 75→40 (junctions are forceCorner-
  handled now; 75 missed real elbows → 0.5mm S-wiggles). Regression: real Dancing Script
  ring fixture in `tests/unit/reduce-anchors-forced-corner-fit.test.js`; junction deviation
  0.648mm → 0.109mm, keystroke stability re-verified at zero drift.
- **Saved Default preset overrides hydrate fresh layers again.** The preset
  gallery now compares against the bundled Default state (not raw
  `ALGO_DEFAULTS`) before applying a local override, fixing the Pendula
  regression that failed both integration and coverage CI on 2026-07-12.
- **Unreleased — audit remediation: AUD-15.3, AUD-20, AUD-03, AUD-09, AUD-17.** Five
  independent Tier-1 fixes from the audit punchlist (`docs/audit-remediation-todo.md`),
  one commit each. Deleted the orphaned `scripts/benchmark_clone.js` (`cab94d9`).
  Untracked the 11 stale-tracked `src/inspiration/*.png` (~25 MB; already gitignored,
  images stay on disk) (`2229064`). Fixed `SeededRNG(0)` falling back to
  `Math.random()` — seed 0 is falsy, so every seed-0 construction (SVG import hard-sets
  it) reseeded randomly; switched to an explicit `seed == null` check and pinned the LCG
  constants with a constants-lock test (`6e8ac1c`). `saveVecturaFile` gained a
  catch (was try/finally with none) that toasts + logs distinctly from success;
  `openVecturaFile`'s existing catch now `console.error`s the real error instead of
  swallowing it (`dc14b1d`). Added a global `window.onerror`/`unhandledrejection`
  handler — previously zero listeners existed anywhere, so any uncaught exception left
  the UI silently dead; new handler logs + shows a rate-limited (1/10s) danger toast,
  filters ResizeObserver/cross-origin noise, installed once per window (`53e2365`).
  Full unit/integration/visual/e2e suites green throughout (one pre-existing, unrelated
  `pendula-preset-gallery.test.js` integration failure traced to a concurrent session's
  uncommitted `user-presets/pendula/default.vectura` edit, confirmed unrelated by
  reverting each fix in isolation).
  **Commit-hygiene note:** the follow-up docs commit `6efa3a3` ("Docs: add a 'pick up
  here' status section...") was intended as docs-only (`plans.md` +
  `docs/audit-remediation-todo.md`) but a shared-index race with another live session
  in this same main worktree meant the pre-commit hooks (graphify + user-presets
  bundler) staged and committed that session's in-flight files too (`renderer.js`,
  `controls-registry.js`, `info-modals.js`, six skin CSS files, `index.html`,
  regenerated `user-presets.js`). Nothing was lost or pushed — verified via
  `git reflog` — Jay reviewed and chose to leave the commit as-is rather than rewrite
  history. Flagging for future sessions: a `git commit` in a worktree another live
  session is actively `git add`-ing into can sweep in their staged files even when you
  only `git add` your own — this is a real gap in the existing concurrent-safety rules
  (which cover destructive ops and dirty-tree collisions but not this shared-index
  staging race).
- **Unreleased — connected-script keystroke stability (Dancing Script drift).** Typing in a
  connected-script web face no longer re-shapes earlier letters. Weld re-fit
  (`text.js` mergeOverlaps → `GU.reduceAnchors`) now uses absolute em-derived tolerances
  instead of cluster-bbox-relative defaults, and clipper-created intersection vertices are
  forced corners (`forceCorner` input flag on `reduceAnchors`) so each bezier fit run stays
  local to one glyph's boundary span. Absolute-size point text now pins its vertical anchor
  to the first line's metric cap box (matches the empty-box caret; Enter grows downward)
  instead of the whole-string ink midpoint. RGR: `tests/unit/text-weld-refit-stability.test.js`
  + `tests/unit/text-point-vertical-anchor.test.js`; verified in-app with real Dancing Script
  (zero drift of earlier-letter geometry across keystrokes). One-time visual consequence:
  absolute-size text layers shift vertically; `text-outline-parity` baseline regenerated.
- **Unreleased — compass-heading controls converted to the radial `UI.AngleDial`.** Fixed a
  data-corruption bug in the widget first: it had no `min`/`max` concept and always
  force-wrapped into `[0,360)`, so any non-`[0,360]` domain (e.g. `-90..90`) silently
  clamped every negative value to `max`. Added `wrapToDomain()` (full-circle domains fold
  modularly, byte-identical to old behavior; narrower domains saturate to the nearest edge
  on dead-zone input) and threaded `min`/`max` through the widget + its three panel mount
  sites. Then converted 9 `controls-registry.js` descriptors (`gridAngle`, `hatchAngle`,
  `lineAngle`, `horizontalLineAngle`, `topographyAngle`, `barRotate`, `barkWeaveAngle`,
  `penAngle`, `dotSpin`) plus two bespoke non-generic-renderer surfaces (the Petalis Shading
  stack's Hatch Angle — both `algo-config-panel.js` and the inline Petal Designer in
  `ui-petal-designer.js` — and Auto-Colorize's Angle Offset) from `type:'range'` to
  `type:'angle'`. Full test:ci gate green; new regression coverage in
  `tests/unit/components/angle-dial.test.js`,
  `tests/integration/algo-config-shared-controls.test.js`,
  `tests/integration/auto-colorize.test.js`, and
  `tests/integration/petal-designer-shared-sliders.test.js`.
- **Unreleased — UI-consistency migration: every parameter control on the shared component
  library.** Five parallel implement teams + two adversarial reviewers + two fix teams
  (branch `ui-delight`). All hand-rolled sliders/dials/toggles across algo-config-panel,
  mirror-panel (24), noise-rack, fill-control-surface, paint-bucket, multi-selection,
  export optimization, and the Petal Designer (53) migrated to `UI.Slider`/`UI.AngleDial`/
  `UI.SwToggle` — inline-editable chips, dblclick reset-to-default, dial keyboard + touch
  everywhere. New `UI.overlays.Prompt`; all `window.prompt/alert/confirm` call sites
  replaced; export/save/error toasts; seed + noise rerolls use the ⚄ dice. Foundation:
  Slider `defaultValue`/`format`/`parse`, AngleDial keyboard/`defaultValue`. Fixed en route:
  shortcuts leaking through open modals (new `Modal.anyOpen()` guard), invisible
  Distribute Spacing slider, clipped dial chips, `'error'`→`'danger'` toast variants.
  Known exclusions (deliberate): hand-rolled dual-range (shared dual mode lacks skin CSS),
  harmonograph plotter reveal ranges, ✦ params-randomize glyph kept distinct from ⚄ seed
  dice. Follow-up candidates: per-mirror-type slider tinting CSS hook, dual-mode skin CSS
  + chip editing, migrating the legacy `openModal` content modals onto the focus-trapping
  `UI.overlays.Modal`, `UI.Section` adoption for the four divergent collapse systems.
- **Unreleased — Raster-Plane solid Lines-as-Planes + Plane Width slider.** Lines as Planes
  (See-Through OFF) now renders as a true solid: back-facing side risers culled (no floating
  corner ticks), inter-row slab strips + side quads occlude the material between slices
  (band-inset against self-z-fighting), side silhouettes drawn as edge-profile bridges, and
  front-facing side faces bypass HLR (orthographic side faces are never occluded). New
  `planeWidth` param + **Plane Width** slider (1–100%, planes mode only): 100% = solid slab,
  lower = free-standing "cardboard" slices with real gaps (per-slab edge culling; flat
  single-curtain collapse below ~0.6 px projected thickness). Floating-horizon output now
  drops exactly-collinear resampled points (~3× fewer points, geometry-identical).
  (`src/core/algorithms/raster-plane.js` `buildLines`/`buildCardboardPlanes`,
  `src/core/algorithms/geometry3d.js` `occludeRowsFloatingHorizon`,
  `tests/unit/raster-plane-plane-width.test.js`.)
- **Unreleased — measurement readouts, center points, and multi-corner rounding.**
  Smart-guide chip redesigned to a compact gray two-line box (dark text) rounded to 0.1 mm: `dX/dY`
  delta while dragging, `X/Y` on hover/select with a pink feature label (`anchor`) pinned at the
  point (`src/render/renderer.js` `_formatChipText`/`updateDirectDrag`/`showAnchorLabel`,
  `src/ui/skin/components.css` `.drag-value-tooltip`/`.drag-anchor-label`). New center helper point
  (blue diamond + `center` label + `X/Y`) on hovering any object's center (`_hitObjectCenter`,
  `drawCenterMarker`). New Settings ▸ Guides & Display toggles **Coordinate readout**
  (`showCoordinateReadout`) and **Center point** (`showCenterPoint`), persisted via the App
  preference snapshot. Direct-select multi-corner rounding rounds all selected corners to the
  cursor radius (`beginShapeCornerDrag` scope `'selected'` + `_selectedCornerIndices`/
  `_reselectCornerAnchors`). Config: `src/config/smart-guides.js`. Tests:
  `direct-drag-coordinate-readout.test.js`, `direct-select-multi-corner-round.test.js`.
- **Unreleased — radial fill gets a draggable Centerpoint pad.** The Type panel Fill tab
  (`src/ui/ui-text-panel.js`) mounts a second XY pad — identical to the Fill Offset pad but
  wired to `fillShiftX`/`fillShiftY` — shown only when `fillType === 'radial'`
  (`syncCenterVisibility()` toggles it from the shared fill grid's `onChange`). The engine path
  was already there: `PaintBucketOps.buildFillRecord` maps `fillShiftX/Y → shiftX/Y`, and
  `pattern.js` `radialFill`/`radialFillComposite` add them to the bounds centre. New text defaults
  `fillShiftX`/`fillShiftY`/`fillShiftMax` in `src/config/defaults.js`. Verified in-app (Playwright:
  centre `50,50 → 70,60` for shift `+20,+10`) and covered by three `tests/integration/text-panel.test.js`
  cases (hidden for non-radial, shown for radial, drag writes the shift + dbl-click recenters).
- **Unreleased — task-bar Simplify is an anchor-reduction ladder with bounded travel.** The
  slider runs complex → simple (L → R) with the thumb starting at the untouched original.
  `PathEditOps.simplifyBegin` (`src/core/path-edit-ops.js`) precomputes a per-path reduction
  ladder: rung 0 = original, higher rungs = strictly-fewer-anchor `GeometryUtils.fitBezierAnchors`
  fits (corners preserved via `cornerRadiusFrac 0`). `simplifyPreview(index)` applies a rung;
  `simplifyBegin`/`getSimplifyState` return `maxSteps` (deepest rung across the selection).
  The `context-bar-modes.js` simplify sub-mode scales the slider's `max` to `maxSteps`, disables
  it when nothing is reducible (triangle/rectangle → 0), swaps the wave icons to complex-left /
  simple-right, and shows a "{pts} pts" badge. `autoSmooth` now returns a suggested rung index.
  Covered by `tests/unit/path-edit-ops-simplify.test.js` (ladder/maxSteps/clamp/triangle/quad)
  and `tests/integration/{path-edit-ops,context-bar-modes}.test.js`.
- **Unreleased — task-bar "Show Properties panel" is now a restore action.** The ⋯-menu item only
  renders while the context's docked panel (right pane; left pane for single-text) is collapsed or
  narrower than its skin-default width; clicking it un-collapses / re-widens the panel (a
  user-widened pane keeps its custom width) and fires the existing blue attention pulse. Gating +
  restore live in `src/ui/shell/context-bar.js` (`showPanelNeedsRestore`/`restorePane`); covered by
  the TB-2b describe in `tests/integration/context-bar.test.js`.
- **v1.2.40 — Type tool web font + kerning, pen-picker loupe, minimal-anchor re-trace, scissors fix.**
  Type layers default to a vendored Inter web font parsed at boot (editable with real letterforms
  immediately); new per-pair `kernPairs` map alongside uniform tracking; context-bar Outline Text
  action. Pen picker + color picker eyedropper gain a magnified sampling loupe
  (`LOUPE_SIZE_PX`/`LOUPE_ZOOM`/`LOUPE_OFFSET_PX`). New `GeometryUtils.reduceAnchors` re-traces a
  bezier contour to its minimal editable anchor set (merge coincident seams, tangent-based corner
  detection, Schneider-fit each run), anchors carry a `corner` flag through the renderer's node overlay
  and engine anchor cloning. Fixed: renderer now treats an explicit `meta.closed === false` as
  authoritative, so a scissors-cut ring no longer gets silently re-closed on the next selection
  refresh. Full `test:ci`; version bumped + `version:sync`.
- **v1.2.39 — Tools Parity feedback pass (15 fixes).** Selection: Shift/Cmd-click + Shift-marquee
  multi-select (discrete toggle, no accidental move); isolate-group hit-test scoping (outside clicks
  swallowed, foreground layers don't shadow members). Task bar: drag-handle live preview; text Font/Style
  dropdown carets + chip-anchored pickers; Point/Area toggle; "Show Properties panel" focuses the Text
  panel + hides ABOUT; edit-path anchor verbs enable by selection (new `PathEditOps.deleteAnchors`);
  progressive **Smooth** slider (`smoothBegin/Preview/Commit/Cancel`); removed the standalone stroke-weight
  entry; re-render on primary-layer change. Menu: new **Object** menu + Duplicate/Delete reuse the
  context-menu verbs (`CanvasContextMenu.runCommand`/`getCommandStates`); Contextual Task Bar toggle added
  to View. Pens: per-pen weight textbox. Rendering: HiDPI smart-guide label fix. Flip H/V routes through
  `renderer.flipSelection`. Full `test:ci`; version bumped + `version:sync`.
- **v1.2.38 — Tools Parity, Phase 3 (FINAL): transform numerics / text pickers / All Tools
  drawer / right-click menu (Lanes J, K, L, M merged + reconciled). This completes the whole
  Tools-Parity effort across all 13 lanes (A–M).** Merge order K→J→L→M onto v1.2.37; full `test:ci`;
  version bumped + `version:sync`. Delivered:
  - **Lane K (SEL-5/6, SG-6)** — Transform section true **X / Y / W / H** for manual shape/text selections
    (single + combined multi bounds) with **link W/H** proportional toggle (setting W resizes to the exact
    width about the bbox top-left, one undo); **Flip H / V** icon buttons via the shared
    `PathEditOps.flipLayers` (one undo, flip-twice restores); Direct-Selection single-anchor mode repurposes
    X/Y to the anchor's world position. Renderer gains `getTransformPanelModel` / `getSelectedAnchorState` /
    `applySelectionBox` / `applySelectedAnchorPosition` (single additive hunk, 4 methods); the panel
    self-mounts `#transform-bbox-controls`. New `src/config/transform-panel.js`.
  - **Lane J (TXT-3/4/5)** — Text font picker **hover live-preview** (≥150 ms dwell, no history push,
    dismiss/teardown revert, click commits with clean single-step undo, web faces fetched only on settled
    hover, zero eager fetches on open), filter **clear (×)**, and a real **size-preset dropdown** (6–72 mm).
    New `src/config/text-ui-config.js`; exposes `Vectura.UI.TextPanel.openFontPicker()` / `openSizePresets()`.
  - **Lane L (TLD-1/2)** — rail **"…" All Tools drawer**: registry-derived list of every tool grouped
    Select/Draw/Shapes/Type/Modify/Navigate, **grid/list** toggle (persisted `SETTINGS.toolDrawerView`),
    click-activates + rail-slot cross-highlight on hover. New `src/config/tool-drawer.js`,
    `src/ui/shell/tool-drawer.js` (attached via one optional-chained line in `toolbar.js`).
  - **Lane M (CTX-1, MSC-1/2)** — canvas **right-click context menu** of existing verbs (self-mounts to
    `#main-canvas`, no renderer edit); **mixed-value** stroke-weight indicator on multi-selections; compound
    **`alignCenterBoth`** align op (concentric in one undo). New `src/config/context-menu.js`,
    `src/config/mixed-values.js`, `src/ui/shell/canvas-context-menu.js`.
  - **Integration reconciliations / integrator wiring:**
    - **Six new module tags** wired into `index.html` (config: transform-panel, text-ui-config, tool-drawer,
      context-menu, mixed-values; shell: tool-drawer, canvas-context-menu) at `?v=1.2.38`; all `?v=` bumped.
    - **MSC-2 surfaced** (SPEC MSC-2 "align surfaces SHALL include it"): align-panel button (`index.html` +
      `multi-selection-panel.js` `ALIGN_OPS` + `icons.js` icon) and Task Bar align-flyout action
      (`src/config/context-bar.js`). New test, now folded into `align-center-both.test.js` (button → concentric, one undo).
    - **Task Bar Smooth no-op fixed** (pre-existing Phase-2 bug found by Lane M): `context-bar.js` `doSmooth`
      called `smoothSelection(ids)` with no strength → clamped to 0 → early return. Now passes the config
      default `Vectura.CONTEXT_MENU.smoothStrength` (0.5) and lets the op own its single history push (dropped
      the bar's duplicate `pushHistory`). New test `context-bar-smooth-strength.test.js`.
    - **Task Bar text pickers wired** (closes the Lane G deferral): the bar's family/style chips call
      `TextPanel.openFontPicker()` and the size caret calls `openSizePresets()`, feature-detected on top of
      the existing wayfinding pulse. New test `context-bar-text-pickers.test.js`.
    - **`toolDrawerView`** (grid|list) folded into `App.getPreferenceSnapshot`/`applyPreferenceSnapshot`
      (both snapshot pairs) mirroring `contextBar`/`contextualHints`.
    - **Playwright** `tests/e2e/tool-drawer.spec.js` registered in the desktop-chromium testMatch + `test:e2e`.
    - **PRH renumber** (three-way 020 collision): PRH-020 = K (rotated-W/H object frame), PRH-021 = M
      (clipboard subsystem), PRH-022 = J (Text-specimen kick-loop bound). Log verified PRH-001…022 each once.
  - **In-lane decisions:** manual layer = shape|text leaves (algorithm/group keep native Pos/Scale, gain
    Flip); resize reference = bbox top-left (X/Y fixed on W/H); link toggle default off, not persisted; panel
    self-mounts via rAF (no index.html/ui.js edit); size presets = **mm** (matches the Size scrub unit),
    6–72; zero eager webfont fetches on picker open; font/size preview reverts on dismiss and restores the
    committed value *before* `pushHistory` so undo targets the original; drawer grid default + persisted,
    shortcut source = rail labels (no separate map), scissors/fill/light-source under Modify, Escape also
    closes; context menu = EXISTING verbs only (`alignCenterBoth` kept OUT of the menu per CTX-1 "no new
    behavior", surfaced via the align panel instead); Smooth default strength 0.5; contextmenu bound to
    `#main-canvas` specifically.
  - **Deferred:** rotated-layer object-frame W/H (`PRH-020`); real clipboard subsystem for the context menu
    Cut/Copy/Paste (`PRH-021`); Text-specimen kick-loop bounding (`PRH-022`); Simplify advanced gear
    (`PRH-019`, from Phase 2).
- **v1.2.37 — Tools Parity, Phase 2: Contextual Task Bar (Lanes G, H, I merged + reconciled).**
  Merge order G→H→I onto v1.2.36; full `test:ci` run; version bumped + `version:sync`. Delivered:
  - **Lane G (TB-1…8)** — the floating `.ctxbar` framework: anchor-below-selection with viewport-flip +
    tool-rail yielding, hide-on-drag/draw/caret, per-kind state renderers (idle / single-path /
    single-shape / single-text / multi / group / direct), a 5-item overflow menu (Show panel / Hide bar /
    Reset / Pin / Quick help), drag-to-pin handle, `role="toolbar"` roving tabindex (no focus steal),
    Document Setup toggle. New `src/config/context-bar.js`, `src/ui/shell/context-bar.js`. Exposes
    `Vectura.UI.ContextBar` (getContentHost / restoreState / getContext / anchorRectForBar / setBusy).
  - **Lane H (TB-9…11, SHP-1…3)** — `context-bar-modes.js` sub-mode framework + Stroke-weight and Simplify
    inline modes, and a standalone shape-properties popover (corner radius / side count) with minimal,
    additive renderer plumbing (`getShapePropsState`/`beginShapePropsEdit`/`setShapeUniformCornerRadius`/
    `setShapeSides`/`endShapePropsEdit`) and a `vectura:isolation-changed` document event. New
    `src/config/shape-props.js`.
  - **Lane I (ISO-1…2)** — self-mounting `breadcrumb-bar.js`: `.iso-breadcrumb` ancestry strip + fixed-blue
    `.iso-edge-indicator`, driven immediately by Lane H's isolation event (rAF poll retained only as a
    harmless auto-mount fallback). New `src/config/breadcrumb.js`.
  - **Integration reconciliations:** `contextBarEnabled` + `contextBar` bag folded into
    `App.getPreferenceSnapshot`/`applyPreferenceSnapshot` + undo capture/apply + `defaults.js` (mirrors
    Lane F `contextualHints`); z-index audit (tool-bar 5 < bar 35 < breadcrumb 41 < edge 42 < modals);
    all 6 Phase-2 script tags wired in `index.html` (config → shell → main) at `?v=1.2.37`; in-app help
    gains a "Contextual Task Bar" section; new Playwright smoke for bar-appears + breadcrumb-visible.
  - **In-lane decisions:** idle bar adds Document Setup as a 2nd item (real `#btn-settings` trigger); group
    semantics = "one group + only its descendants"; add-anchor eligibility ≈ "an anchor selected"; Align
    flyout reuses docked panel buttons via click-dispatch (byte-identical geometry); shape-props popover is
    standalone (works without the bar) in uniform-corner mode; `SIDES_MAX` raised to 32 to avoid clamp data
    loss; breadcrumb root crumb labelled "Document", back-arrow steps one isolation level.
  - **Deferred to Phase 3 (Lane J, TXT-3…5):** full inline text family/style pickers in the bar's Text
    state — the bar currently opens/focuses the Text panel for wayfinding and edits size live. Simplify
    advanced-options gear tracked as `PRH-019`.
- **v1.2.36 — Tools Parity, Phase 1 (all six lanes merged + reconciled).** Merge order
  A→C→E→B→D→F onto v1.2.34; full `test:ci` green; version bumped + `version:sync`. Delivered:
  - **Lane A (SEL-1…4, SG-1…5)** — 8-handle selection (edge-midpoint resize), multi-select Alt-drag
    duplicate, Flip H/V wrapper, live `X/Y` + `dX/dY` chips, and object-to-object smart guides that
    **extend** `computeGuides`/`computeSnap` (labels, anchor/endpoint snap, equal-spacing chips, hover
    highlight). New `src/config/smart-guides.js`; renderer also applies Lane B's stroke ctx on-canvas.
  - **Lane B (STR-1…6)** — per-layer stroke model (`lineJoin`/`miterLimit`/`dash`/`strokeAlign` + full
    `lineCap`), reusable Stroke Options panel, dash render-side, Align Stroke via closed-band offset,
    `StrokeModel.setStrokeWeight` (no pen mutation). Arrowheads + width Profile deferred (PRH-016/017).
  - **Lane C (PTH-1…5 + flipLayers)** — `window.Vectura.PathEditOps`: lossless Simplify preview/commit,
    Auto-Smooth, Smooth, anchor verbs + eligibility, live-shape auto-expand (`vectura:shape-expanded`),
    world-exact self-inverse `flipLayers`.
  - **Lane D (COL-1…4)** — anchored Pen Picker popover (Pens + New Pen), shared
    `PensPanel.assignPenToLayers` triple-write, mixed-pen `?` chip, eyedropper. MRU ordering deferred
    (PRH-018).
  - **Lane E (TXT-1…2)** — `TextOutlineOps.outlineText` → per-glyph path-layer group, one undo step;
    isolation drills into glyphs. Welded-kern gap deferred (PRH-014).
  - **Lane F (HUD-1…4)** — bottom hint-bar strip (config-driven per-tool hints, tool/zoom/rotation
    readouts, `Vectura.UI.toast()` canvas pill on `vectura:shape-expanded`, Contextual-hints toggle).
    rAF idle bail-out deferred (PRH-015).
  - **Integration reconciliations:** (1) **Flip seam (FLIP-1/2)** — the renderer flip wrapper no longer
    double-pushes history; `flipLayers` is the sole checkpoint owner (wrapper threads `app`, reads
    `res.changed`); a new composed regression `tests/integration/flip-one-undo-step.test.js` asserts a
    selection flip is exactly one undo step. (2) **contextualHints** folded into the App preference
    snapshot (`getPreferenceSnapshot`/`applyPreferenceSnapshot` + `captureState`/`applyState`); hint-bar
    localStorage fallback retired. (3) All new-module `<script>` tags added to `index.html` in load
    order. (4) PRH renumbered 014–018 (collisions resolved). (5) Dropped dead `alignClosedOnlyHint`
    string; wired `stroke-options.spec.js` into the e2e run.
  - **Deferred to Phase 2:** docked mount of the Stroke Options panel + Pen Picker chip (land in the
    Task Bar, TB-10 / TB-4/5/7); Pen-Picker popover e2e (until mounted). Both components reachable +
    tested now.
  - **Visual baselines:** re-ran `test:visual` post-merge — the v1.2.34 banded-bold change did **not**
    shift any Lane E/B baseline (all 34 pass); no re-baselining was required.
- **v1.2.35 — Band notches → adaptive join-disk sampling.** The silhouette nicks were 8-gon chord sagitta
  (0.076·R) in `strokeRingsToBand` join disks at every convex skeleton vertex; the band build now picks the
  side count so sagitta ≤ SIMP_TOL. Cleaner boundary → polygon-clipping retries vanish → ~6× faster cold Bold
  render and crumb-free output.
- **v1.2.34 — Banded bold residuals → noise floor.** Disk-sweep insight (Jay): a union of R-disks is fully
  pen-coverable — no "unreachable corner" physics for the built-in face. Shape-aware sliver filter (roundness
  4πA/P² ≥ 0.3 keeps compact pocket rings to minArea/16), 16-side join disks on erosion cuts. a–z coverage:
  22/26 at 0.00%, rest ≤0.09 mm whiskers. Coverage test extended to the 'u' spur.
- **v1.2.33 — Banded bold in-app fixes.** Post-review hardening of the v1.2.30 banded bold: erosion pass loss
  on dense curvy boundaries (simplified-boundary retries + single-shot-from-base fallback), silhouette bumps
  (sweep quads extended over skipped join-disk wedges), bare bowl spines (uniform-reliable coverage bookkeeping
  + exact closing contour at (bandW−penW)/2; skeleton demoted to last resort), and real pen width plumbed into
  engine bounds (pens panel regenerates text on committed width change). Gapless verified by true pen-coverage
  sampling a–z and in-browser; scanline test blind spot replaced with coverage sampling.
- **v1.2.32 — Type fills share the Paint Bucket control surface.** Extracted the paint bucket panel's variant
  grid + per-variant control rendering into a single shared module, `Vectura.UI.FillControlSurface`
  (`src/ui/fill-control-surface.js`), and mounted it in both the paint bucket panel and the Text panel's Fill
  tab. Type fills now expose the exact same twelve fill types and their full parameter sets as the bucket, driven
  by the same code (the engine path — `text.js → PaintBucketOps.buildFillRecord → _generatePatternFillPaths` —
  was already shared). Text keeps its bespoke main Angle dial (0°-up / −90° convention), Fill Offset pad, and
  Inset (excluded from the shared surface). RGR: new `tests/unit/fill-control-surface.test.js` +
  updated `tests/integration/text-panel.test.js`.
- **v1.2.30 — Built-in bold → banded concentric snake fill.** Replaced the built-in face's parallel-pass heavy
  weights (crossing lattices at junctions, splayed terminals) with a region-first model: per-glyph
  `strokeRingsToBand(thickness·penW)` → incremental morphological erosion (`GeometryUtils.insetMultiPolygon`,
  boundary-Minkowski subtraction — inward miter offsets self-cross near collapse and were rejected) at spacing
  `penW·(1 − inkOverlap)` (new `inkOverlap` param, default 15 %) → rings stitched into continuous snakes
  (`stitchConcentricRings`, segment-projection grafts) → skeleton medial pass when the deepest *reliable* ring
  leaves the spine bare (the deepest ring near bandW/2 pinches off locally and cannot be trusted for coverage).
  Per-glyph translation-normalized memo cache makes typing re-renders ~free. polygon-clipping hardening:
  `diskPhase`, `joinSkipAngle`, 1 µm coordinate snap + inset nudge-retry (fixed crashes and a 3 s sweep-line
  pathology). Legacy engine kept for sinusoidal/snake styles and headless. Covered by
  `tests/unit/geometry-band-fill.test.js` + `tests/integration/text-weight-band.test.js`. Merge note: the band
  is swept along the same bezierized contour v1.2.28 renders (curve strokes flattened via
  `rebuildShapeAnchors` + `buildPolylineFromAnchors`), so Bold reads as smooth as Regular.
- **v1.2.29 — Text specimen keeps real glyphs while editing** (no font swap on click; live trace from the
  contenteditable text).
- **v1.2.28 — Built-in stroke-font curves as native béziers.** Curve-built strokes tagged `meta.curve` in
  `stroke-font.js`; `text.js` bezierizes them at Catmull-Rom tension 1 (facets killed, corners preserved).
- **v1.2.27 — Web-font on-canvas editing** (point + area, exact `sourceIndex`).
- **v1.2.26 — Built-in text weight optics + fill-angle fix.** Built-in Vectura weights (extra parallel pen
  passes) are now metered by one pure source, `StrokeFont.weightMetrics(passes, capMM, penW)`:
  **F-03** widens the per-glyph advance (`extraTrackingMM = passes·penW·0.6`) so heavier stems don't merge, and
  **F-04** clamps the pen-pass thickness by optical cap size (`min(1+passes, ⌊cap·xHeightFrac/(2·penW)⌋)`) so
  small text keeps open counters. `text.js` applies both; web faces (real weighted outlines) keep plain
  tracking. Also fixed the text **Fill Angle** dial drawing perpendicular to the needle — canvas (`text.js`)
  and specimen (`ui-text-specimen.js`) now subtract 90° before the shared fill engine — and exposed
  `google-fonts.js` `flattenTol` so coarse-contour glyphs size their winding-canonicalization epsilon in
  display units. RGR: `tests/unit/stroke-font-quality.test.js` (29), `tests/integration/text-weight-optical.test.js`,
  `tests/integration/draw-order-reveal-smooth-tip.test.js`, updated `text-synthesis-features.test.js`.
- **v1.2.23–1.2.25 — Area Type on the Type tool.** Click-drag with the Type tool creates an Area Type frame
  (v1.2.23): additive `textMode`/`frameWidth`/`frameHeight` layer model, an `areaWrap()` word-wrapper keeping
  `sourceIndex` exact across wrap boundaries, fully editable wrapped text. Corner-handle **resize-reflow** re-wraps
  at constant point size (no glyph scale) with a red "+" overset out-port (v1.2.24). A **point↔area conversion
  dot** (hollow ring / filled dot) toggles the mode in one click (v1.2.25). Web-font area editing deferred
  (ligature `sourceIndex` degrades). Verified live in-browser; suites green.
- **v1.2.22 — Export plot-order fixes.** (1) The Export SVG "Line Sort Print Order" gear opened an empty
  settings pane when a Text layer was active (the bespoke Text-panel early return in `buildControls()` skipped
  the optimization-panel render, and the modal's fallback-layer recovery had nothing to promote in a Text-only
  doc). Hoisted the optimization render above the layer-type early returns and fire it on every early-return
  path while the export modal is open (`src/ui/panels/algo-config-panel.js`). (2) Changed the default Line Sort
  `method` from `nearest`+`vertical` to `asdrawn` so plots follow authored/reading order (left-to-right for
  text) instead of jumping between height bands (`src/config/defaults.js`). RGR:
  `export-text-layer-optimization.test.js` + a default-config case in `engine-workflow.test.js`.
- **v1.2.22 — Text decoration polish.** Strikethrough now rides the typeface's optical midpoint (x-height
  centre, from a new `xHeightFrac` exposed by `stroke-font.js` + `google-fonts.js`). Underline **and**
  strikethrough each gain a position offset, pen weight, a thickening mechanism (parallel / sinusoidal / snake
  offset passes + hatch / cross-hatch ribbon), and a 6-way line style (`meta.strokeDash`). Underline also has
  descender tail breaks whose padded gap is centred on each glyph's crossing-aware below-underline ink (equal
  padding both sides — fixed the off-centre `y` gap). All Caps↔Small Caps and Superscript↔Subscript are
  mutually exclusive (panel + algorithm guard), the Small Caps / Super / Subscript icons read clearly, and the
  default Text is sentence-cased (`Vectura`). Reveal panels show each decoration's controls only while it's
  selected. RGR coverage in `text-synthesis-features.test.js` + `text-panel.test.js`.
- **v1.2.21 — Bespoke Text panel (synthesis port).** Replaced the generic Text control list with a tabbed
  Type/Layout/Stroke/Fill panel + live opentype-traced specimen (the specimen is the editable text field).
  Ported from `design-explorations/text-panel-synthesis.html` via parallel implement→adversarial-review→judge
  teams. New modules `src/ui/ui-text-panel.js` + `src/ui/ui-text-specimen.js`, mounted through an early-return
  hook in `algo-config-panel.js`; CSS appended to `components.css` (`vtp-` namespace, token-driven). Added a
  large set of additive `ALGO_DEFAULTS.text` params (V/H scale, kerning, baseline shift, per-char rotation,
  caps/super/sub/underline/strike, indents, paragraph spacing, justification, font weight, fill inset/offset),
  consumed by `text.js` and the `google-fonts.js`/`stroke-font.js` layout engines (now returning glyph `meta`).
  Follow-ups: OpenType features beyond `liga` need a richer shaper than the vendored opentype build; hyphenation
  needs a wrap-width plumbed from the frame; specimen preview ignores a few typography params (cosmetic).
  **Decision:** the panel's per-layer **Plot Order** control (+ pen animation) was removed — the global
  **Line Sort** optimization (`defaults.js` linesort step, default `nearest`) governs final plot order and the
  draw-order scrub renders the optimized geometry, so a per-text plot-order hint was overridden/dead. `text.js`
  still honors the `plotOrder` param (kept for the algorithm + serialization); only the redundant UI was dropped.
- **v1.2.20 — Bezier smoothing for Contour fills.** Distance-field contour rings carried grid stairsteps.
  Added a fill **Bezier Curves** toggle + **Smoothness** slider (`fillContourBezier` / `fillContourSmoothing`):
  `_contourFieldFill` decimates each ring to ~grid scale and rebuilds it via `GeometryUtils.rebuildShapeAnchors`
  as a native cubic (short handles, so no counter bulge); `text.js` preserves the curve meta on fill paths.
  Both the fill and outline `bezierOutline` defaults flipped on. Shared with the paint-bucket contour fill
  (off by default there, no regression). RGR: contour-bezier on/off coverage through `text.generate` in
  `tests/unit/google-fonts.test.js`.
- **v1.2.19 — Prism Faces → Front gaps fixed.** The prism's hand-built side quads wound inward, so the
  `surfaceMode: 'front'` front/back test was inverted (near sides culled, far sides drawn) — visible holes.
  Routed the prism/antiprism side faces through the shared `orientFace` pass (`src/core/algorithms/polyhedron.js`),
  re-winding outward; no-op for the already-correct antiprism. RGR: a perspective front-cull regression test
  (the far side face must not survive `Faces → Front`), proven red against the inward winding. Suite green
  (unit 2126 / integration 652 / visual 24 — no baseline shift).
- **v1.2.17 — Polyhedron swept-profile family (Cone / Frustum / Cupola / Star Prism) + concave-normal fix.**
  Extended the existing `sideCount`/`depth` sweep family in `createSolidMesh` (`src/core/algorithms/polyhedron.js`)
  with four solids: `cone` (faceted pyramid), `frustum` (truncated pyramid, new `taper` param), `cupola`
  (2n-gon base → n-gon top, alternating triangle/quad band, `taper`-driven), and `starPrism` (extruded
  star profile, new `starRatio` param). New `taper`/`starRatio` controls gated by `polyhedronUsesTaper`/
  `polyhedronUsesStarRatio` in `controls-registry.js`; defaults added. Root-caused and fixed a latent
  concave-face bug found during adversarial review: `faceNormal` (`geometry3d.js`) used a first-three-points
  cross product that flips inward on concave polygons (the star caps), inverting the render-time front/back
  flag and Lambert shading — replaced with Newell's method (convex/triangular faces unchanged, all baselines
  hold). RGR: topology-scaling + winding-survival + a concave-cap regression test (proven red against the old
  normal); full suite green (unit 2125 / integration 652 / visual 24).
  still used naive polygon offsetting (`insetPolygon`), which self-intersects into chaotic tangled
  geometry on non-convex/varying-width glyph shapes at depth — reported as a scribbled-mess "VECTURA"
  contour on a script face at high density. Replaced inset contour with iso-contours of the
  distance-to-boundary field: a two-pass chamfer distance transform on a scanline-filled grid (grid
  honours the active even-odd/nonzero rule), then marching squares per ring level with edge-keyed
  segment stitching. Robust for any topology (pinch-off, varying stroke width, counters, overlaps);
  ring spacing calibrated to the thickest ink so thin strokes still get rings; path count grid-bounded
  (no high-density explosion). Outset kept on the old path. ~4–300ms/word depending on density+grid;
  acceptable for generation, a `fastPreview` downsample is a possible follow-up. +4 regression tests
  (non-convex chevron clean + bounded). Full unit/integration/visual/perf green. Verified visually on
  Oswald/Playfair/Lobster/Pacifico across densities. Reinforces [[feedback_verify_text_fills_real_path]]
  — the bug only showed at real density on a real script face.
- **v1.2.15 — Contour fills every letter + Type fills watertight on connected scripts (PRH-012).** Two
  fixes. (1) Contour's solid-shape branch sized its inset step to the whole letter (`√(area/π)/density`),
  far coarser than a glyph stroke is wide, so counter-less letters (V/E/C/T/U) collapsed after one ring
  and looked blank while R/A were dense — reported on a "VECTURA" contour fill. The solid step is now
  capped to the stroke thickness when the density step would give <2 rings; thick shapes and non-glyph
  contours are unchanged. (2) Connected-script faces (Pacifico, Dancing Script, Great Vibes) physically
  overlap adjacent glyph outers, which even-odd read as holes (counter bleed) and whose depth classifier
  left overlapped letters empty. Text now fills with the **nonzero winding** rule (gated via a
  `windingRule` flag): `compositeContainsPoint`/`scanLineClipComposite` accumulate signed winding and
  `classifyRegionTopology` classifies shells by "inner band is ink". For non-overlapping glyphs nonzero ≡
  even-odd, so non-script faces and every non-text consumer (paint bucket, pattern designer) are
  byte-identical. Verified across 11 typefaces (5 scripts) × 15 fills × 4 words × 3 densities = 1,980
  combos, 0 counter bleed; +14 regression tests; full unit/integration/visual/perf green. NOTE: real-app
  verification (via the actual `text.generate` algorithm path + visual renders) caught a contour defect
  that v1.2.14's isolated `_generatePatternFillPaths` tests missed — always verify text fills through the
  real algorithm path, not just the fill engine. Remaining: PRH-013 (halftone/maze extreme-density gaps).
- **v1.2.14 — Type fills made watertight & consistent across all fill types.** Text feeds every glyph
  contour (outer shells + counter holes) into the pattern-fill engine's composite branch; a dozen fills
  (dots/stipple/grid, contour, scribble, halftone, voronoi, truchet, maze, lsystem, spirograph, weave,
  flowfield) iterated per-loop and treated counters as solid (dots filled R/A counters; contour rendered
  only the first letter; scribble left non-convex letters empty). Introduced a shared region-topology
  layer (`classifyRegionTopology` + `interiorPointOf` + `groupCoherentClip`) and routed all composite
  fills through one even-odd ink invariant matching hatch/wave. Contour rewritten as a wall-aware annulus
  (offset outer inward + counters outward, step capped to wall thickness, thin-solid-shell fallback) so
  hairline bowls on Playfair/Lobster render; scribble/per-shell fills clip against a parity-consistent
  group-coherent set (fixing a neighbour-counter leak). Verified in-browser across 8 typefaces × 15 fills
  × 4 words × 3 densities (0 counter bleed, 0 empty shells) + a 47-case watertightness regression suite;
  full unit/integration/visual/perf suites green. Residual edge cases logged as PRH-012 (connected-script
  overlap) and PRH-013 (halftone/maze extreme-density coverage). Built via SWE+adversarial-reviewer+judge
  agent teams; the real-typeface browser pass caught two defects the synthetic tests missed.
- **v1.2.13 — Draw Order slider polish: single-row readout, full-width reveal, position-tinted halo.** The
  `Start … End` gradient labels and the `distance | lines | time` readout collapsed into a single
  `.draw-order-meta` flex row (`Start … dist | lines | time … End`) instead of stacking; labels
  dropped to 8px, and the global 2px runnable-track line is suppressed on the draw-order slider
  (`::-webkit-slider-runnable-track` / `::-moz-range-track` → transparent) so only the print-order
  gradient shows. The bar now paints the full start→end gradient across the **entire** track width
  and the fill **reveals** the left portion (an opaque track-coloured cap covers the unfilled right
  via a `calc(100% - var(--draw-order-fill))` background layer), so colours map to absolute plot
  position rather than a squeezed copy. The thumb halo (ring + glow) is tinted with the gradient
  colour sampled at the handle's current stop — `Renderer.refreshDrawOrderHalo` mixes the parsed
  start/end stops (`parseCssColor` handles hex + `rgba()`) at the fill fraction into
  `--draw-order-halo`, called from `updateDrawOrderOverlayToggle` and live on every slider `input`.
  Also documents the 1.2.11 relocation of the line-sort colour controls into this panel (on-canvas
  legend retired; colour-config window opens from the palette button, IDs preserved).
- **v1.2.10 — Raster-Plane base-noise Field Weight dials real relief + Bars default to solid.** The Image (Base) layer's *Field Weight* (the `imageSource` rack entry's `amplitude`) no longer contrast-stretches the `[0,1]` heightfield — which binary-saturated the surface once dialed past ~2 — but scales the **3D relief amplitude** directly: a new `baseReliefWeight(p)` reads the base layer's weight and `reliefAmp(p) = amplitude × baseReliefWeight` feeds both `surfaceSample` and `surfaceNormal`. The contrast-stretch and its `imageSourceCustomControls` amplitude gate were removed, so changing Field Weight keeps the faithful raw-sample base and just adds height. Range widened `-2..4` → `-10..25` in `RASTER_PLANE_NOISE_DEFS` (the deliberate exception to the shared Field-Weight cap). Switching Mode → **Bars** now cascades **See-Through OFF** (watertight solid relief; mirrors the Lines-as-Planes cascade). RGR: a neutralized-fix red proof on the new 3D dial-up unit test, a rewritten image-base preview-contract test (amplitude is a 3D scale, leaves the heightfield preview untouched), an identity test (Field Weight 1 ≡ no base layer), the bars-mode cascade integration test, and an updated control-defs contract. Full unit (2058) + integration (652) + visual (24) green.
- **v1.2.9 — Text typography overhaul (Font selection, stroke emphasis, fills, bezier outlines).** The Text algorithm's Font experience is now first-class. **Default font** is a vendored **Inter** face (`src/vendor/inter-400.ttf`, OFL-1.1) registered at boot via a new browser-only, silent-fail `GoogleFonts.registerVendored` (node/offline falls back to `sans` so baselines stay byte-identical). **Picker** renders in-font previews — Google rows in their own typeface (lazy via IntersectionObserver), built-in faces as inline `StrokeFont` SVG samples — with search on both tabs and the result cap raised to 1000. **Switching fonts no longer flashes the built-in placeholder**: `choose()` defers `app.regen()` until an unparsed web outline lands (the existing regen hook swaps it in). New `text.js` outline pipeline: **Bezier Curves** toggle converts opentype glyph commands to the engine's `meta.anchors` (via new `GoogleFonts.commandsToAnchors` + cardinal-handle cleanup `optimizeAnchorsCardinal`) so SVG export emits native cubic `C` (default off → polylines unchanged); a **Smoothness** slider drives the flatten tolerance. **Stroke emphasis** via *Outline Weight* + *Thickening Mode* (parallel/sinusoidal/snake) extracted into the shared `GeometryUtils.thickenPaths` (Harmonograph refactored onto it, output unchanged; Rainfall left on its specialised single-perp + trail-break path). **Pattern fills** on glyph interiors reuse the shared engine (`_generatePatternFillPaths` + `PaintBucketOps.buildFillRecord`, all fill types) with even-odd holes; *Stroke Outline* off → fill-only text. **Plot Order** (default Left → Right) stable-sorts paths by min-x. Covered by new unit tests (`commandsToAnchors`, `optimizeAnchorsCardinal`, smoothing→tolerance, `thickenPaths`, and the text fill/bezier/thickening/plot-order branches) and integration tests (in-font preview SVG, search, deferred-regen). Full fast lane green; visual baselines byte-identical.
- **v1.2.8 — Text algorithm gains the full Google Fonts catalogue.** The Font control is now a two-tab `fontPicker` (Built-in stroke faces + a searchable Google Fonts tab). A new `src/core/google-fonts.js` (`window.Vectura.GoogleFonts`) lazily fetches the CORS-friendly web-font catalogue (cached in `localStorage`), and on first use of a family lazy-loads a vendored outline parser (`src/vendor/opentype.min.js`), fetches that family's TTF, parses it, and registers a preview `FontFace`. `text.js` branches on a `google:<slug>` font key: when the family is parsed it traces glyph **outlines** into polylines via `GoogleFonts.layout` (adaptive de Casteljau flattening, cap-height mapped to the Size knob, alignment/tracking/line-height honoured); while it is still loading it renders the built-in stroke font and re-renders the layer when the outlines land (app registers a regen hook, mirroring the picture-decode pattern). Default Text layer stays on `sans` so presets/baselines are byte-identical. Covered by `tests/unit/google-fonts.test.js` (key scheme, weight/URL resolution, bezier flattening, layout positioning, the algorithm's swap/fallback branch) and `tests/integration/text-font-picker.test.js` (picker tabs render, built-in selection updates the layer, Google tab degrades gracefully offline).
- **v1.2.7 — Raster-Plane Bars gain a Corner Radius control.** `barCornerRadius` (0–100%, default 0) fillets each bar's footprint polygon via a `roundFootprint` helper (per-corner quadratic-Bézier fillet, trimmed up to half the shorter adjacent edge). Routed through the general N-gon prism builder (the legacy square fast-path stays byte-identical at radius 0); rounds in both See-Through ON wireframe and See-Through OFF solid hidden-line paths since they iterate footprint vertices generically. Covered by a new `raster-plane-bars.test.js` case (rounding multiplies top-edge count, radius-0 identity, finiteness through the solid path).
- **v1.2.7 — Lines as Planes silhouette fringe removed.** The closed top→floor→top curtain loop left a staircase of tiny detached segments down the left/right silhouette (each curtain edge pokes ~one occlusion column past the nearer row and survives as a stray tip once its middle is occluded). Curtains now draw the top ridgeline + the frontmost row's front-bottom contour; all interior floor contours are occluder-only via a new `draw:false` row flag in `geometry3d.occludeRowsFloatingHorizon` (the opaque band and back-row hiding are unchanged). Rewrote the three planes-mode occlusion tests to measure genuine top-on-top hidden-line removal at a low tilt (the old tests measured occlusion of the now-undrawn curtain bodies at a non-overlapping high tilt) and added a fringe-regression test.
- **v1.2.7 — Raster-Plane Bars gain Bar Sides + Bar Rotate, plus a bottom-contact-line fix.** Added a **Bar Sides** control (3–8, default 4) to the Bars render mode — tileable counts interlock gap-free (3 = triangles, 4 = squares, 6 = hexagons) while 5/7/8 inscribe a regular polygon per cell — and a **Bar Rotate** dial (−180…180°, default 0) that spins each footprint polygon about its center to orient the shapes and open/close the interlock. Defaults preserve the prior 4-sided square footprint. Also fixed the solid (See-Through OFF) render: bar walls that drop to the surface now draw a **bottom contact line** where the wall meets the plane, instead of vanishing into it. Regenerated the `raster-plane-bars-solid` visual baseline for the added contact edges.
- **v1.2.6 — Raster-Plane "Lines as Planes" base-height tuning.** The enable-cascade now seeds `baseHeight = 1` (was 0.33) and the Base Height slider maxes at 10 (was 1) for taller relief curtains. Updated `raster-plane-planes-cascade.test.js` to the new seed value.
- **v1.2.6 — Fill Density slider direction fixed (higher = denser, app-wide).** The shared `generatePatternFillPaths` engine consumed the slider value as raw spacing, so spacing-based fills (hatch/crosshatch/wave/dots/stipple/grid/meander/polygonal/triaxial/scribble) got *sparser* as the value rose — contradicting the label and the already-correct spiral/contour/radial. Inverted once at the dispatch chokepoint (`SPACING_LIKE_FILLS` set + `DENSITY_SPACING_REF=16`), so count-driven/own-knob fills are untouched and the default density (4) still maps to 4 mm (default fills unchanged). Added a `fill-param-effects.test.js` contract block (higher density → more geometry for spacing fills; contour/radial keep their direction) and updated the `fill.density` info text.
- **v1.2.6 — Dotscreen parametric dot shapes + directional Rotation ramp + interior Fill.** Replaced the fixed shape zoo with parametric shapes — Circle, Polygon (Sides), Star (Points), Gear (Cogs), Flower (Petals), Cross, Heart — with per-shape count knobs gated by `showIf` and area-preserving polygon circumradius. Added base Rotation + directional offset (Direction dial / Amount / easing Curve), plus Aspect and Jitter (dot size stays owned by Max/Min Dot + tone — no separate size control). Wired the universal Fill rack (`markerFill` + `fill*`) into each open-outline dot, mirroring the Spiralizer marker-fill bridge (sub-mm dots skipped; Smart-Edges unions only outlines). Legacy shape ids (square/diamond/…/burst) remap transparently; the two affected presets (Newsprint, Diamond Screen) were migrated to `polygon`+`dotSides` and re-bundled. Defaults preserve the classic circle screen bit-for-bit. Covered by rewritten `tests/unit/image-algorithms.test.js` cases (per-shape vertex counts, legacy remap, defaults-identity, rotation ramp via a uniform-tone fixture, aspect squash, jitter determinism, fill gating).
- **v1.2.5 — Raster-Plane Bars are a clean solid heightmap (See-Through OFF).** Replaced the wireframe
  bar render with analytic hidden-line removal in `raster-plane.js`: per cell, emit a top edge only
  where the neighbour is shorter (equal cells merge → no interior grid/walls) plus each camera-facing
  step's exposed riser, then clip every edge against the accumulated opaque faces of nearer bars
  (painter's nearest-first; faces carry a per-vertex depth plane). Pure plotter-ready vector segments,
  no fills. No see-through, no internal walls, no floating verticals at any angle; a smooth source
  renders as clean terraces. Verified across camera angles and a smooth-gradient control.
- **v1.2.2 — Text + picture algorithms, and an opaque-bars fix.** Three new 2D algorithms: **Text**
  (built-in single-line stroke font in `src/core/algorithms/stroke-font.js`, fit-to-frame layout with
  alignment/tracking/line-height/jitter), **Dotscreen** (halftone — picture → size-by-darkness dot
  screen), and **Weave** (image squiggle — picture → tone-modulated wavering lines). Both picture
  algorithms share a lightweight image-source helper (`image-source-util.js`) + a new `imageUpload`
  panel control, and fall back to a built-in shaded sphere. Also fixed **Raster-Plane opaque bars**:
  See-Through OFF now uses an interpolated screen-space depth buffer (per-vertex camera depth) instead
  of mean-depth painter faces, so nearer bars cleanly occlude the bars behind them with no sliver
  shatter or bleed-through. Follow-ups: per-algorithm preset files (the dirs exist but ship only the
  synthesized factory default); a richer built-in font set (weights / a true italic); optional
  smart-edge dot merging for Dotscreen (Clipper union) to reduce overlapping-dot pen passes.
- **v1.2.0 release.** All feature work since v1.1.0 — the universal preset system, the Morph
  modifier, the Pendula kinetic-harmonograph studio, the Petalis overhaul, four new 3D algorithms
  (Spiralizer, Topoform, Polyhedron, Raster-Plane) with STL import + shared rendering powers, the
  Terrain Free-3D mode with reworked river hydrology, and the gallery-first Wallpaper experience —
  shipped as **v1.2.0**. See `CHANGELOG.md` for the consolidated notes.

## Decisions
- **Command palette shortcut (2026-11-29).** Owner call: the palette opens on Shift+Cmd/Ctrl+P (the VS Code convention). Import SVG moves from Shift+Cmd/Ctrl+P to Cmd/Ctrl+I; the menu hint, shortcut handler and help list follow. Cmd/Ctrl+K stays Document Setup. The shortcut is one constant (`OPEN_SHORTCUT` in `src/ui/shell/command-palette.js`).
- **Layer Effects (2026-11-25).** (D1) Effects live top level on the layer (`effects`, `effectsEnabled`, `effectsCollapsed`), not in `params`: an algorithm switch replaces `params`, and presets, the randomizer, param states and param-morph all iterate it. Presets never carry effects. (D2, owner confirmation) Mirror's Strength and Falloff stay per arc axis (angular, interleaved in the reflection blend); the envelope Strength and Falloff apply only to point-wise effects (Ripple, Noise displace, Jitter, Twist, Taper). Mirror and Clip show eye, lock and seed only. (D3, owner confirmation) Fills are not re-poured through group effects; this matches the old Mirror container and keeps migration output unchanged. (D4) `modifiers-panel.js` keeps its Morph half. (D5) The page anchor calls the existing mirror kernels with synthetic bounds `{width: 2*ax, height: 2*ay}`: exact, no math change. (D6) An effect's anchor and reach come from pre-effect bounds (center of the bbox, max distance to the corners; a group uses the union of its descendants), so values stay put while you edit. (D7, owner confirmation) No effects on 3D Scenes in v1. (D8) All Mirror insert points are removed. (D9) Petalis and polyhedron effects stay in the Algorithm tab. (D10) The legacy container path stays as the oracle; only imported files with `formatVersion < 3` migrate, and legacy modifiers run before group effects. Migration is checked per leaf ink set at 0.01 mm and falls back to a "legacy mirror" row on mismatch. (D11) Effect locks use layer/group lock semantics (self or ancestor); a per-effect `locked` is saved. (D12) Hide all effects is a runtime flag (`engine.effectsHidden`), not saved and not in undo, but it affects export (hence the warning). (D13) "Scale effects" is on by default, which is a no-op because effects run before the transform; off divides mm params by the scale factor; it is stored in `SETTINGS.scaleEffectsOnTransform` and localStorage, not in file preferences. (D14) Expand into a group picks up effects automatically. Expand effects bakes only leaves with active effects. (D15) Older versions open v3 files best-effort, without effects or migrated mirrors (said in the CHANGELOG). (D16) Categories: distort (Ripple, Jitter, Twist), noise (Noise displace), shape (Taper), clip, mirror; the menu headers still list Noise displace under Distort. (D17) The overlay menu gained submenus, category rows and disabled reasons. (D18) Effects flatten anchors and circles and drop `straight` and `baked` before any point-wise effect; displacement resamples adaptively (0.25–2 mm, config `adaptive`), and displaced paths always leave the stack as bezier anchors (`smoothDisplaced: false` reverts). (D19) Helper, mask-polygon and glyph sidecars are not effected. Also: effects run on the drawn curve, not the raw algorithm polyline; the Ripple default is non-folding (1.1 mm); angle dials apply to `angle` defs and degree `range` defs, and spins over 180 degrees stay sliders; shortcuts match on `e.code` (Option+E types a dead key on a Mac).
- **Pen Studio (2026-11-01).** (1) Studio state (boxes, tuned pens, drafts) is separate from the document: only **Use in document** writes `SETTINGS.pens`, as one history entry with `themeManaged: false`; it never touches the paper. (2) Dark stock = black paper or luminance under 0.2; Kraft is not dark (so Micron Black fits Kraft; dye pens are hidden on black). (3) Pen files move to schema v2 and older apps refuse them on purpose; the My pens library store stays v1. (4) The note / unsaved indicator is owned by the Studio header; the lab bar renders none. (5) Lab and pair share helpers through `UI.PenStudioShared` instead of duplicated blocks.
- **Start Page persistence (2026-10-30).** (1) Preferences, including the Start Page identity (name, practice line, cover word), live in the cookie / localStorage preference snapshot and are never written into `.vectura` files. (2) Bulky data (recent thumbnails, stored documents, file handles) lives in IndexedDB (`vectura-start`), independent of the cookie-preference setting. (3) Recents and works are separate lists: Recent is the visible, clearable list; Clear Recent hides entries but keeps them in the works list. (4) Save stays a file download; the browser keeps only the recent copy. (5) Under `navigator.webdriver` the page does not auto-show unless the URL has `?startPage=launch`; turning the launch setting off still wins over the opt-in. (6) Turning "Show Start Page on launch" off while cookie saving is off still auto-enables "Save preferences in cookie", with a toast and Undo, so the choice survives a reload.
- **Paper realism (2026-10-27).** (1) The paper colour is the sheet's MEAN appearance: lighting is zero-mean in linear light and a per-bucket gain absorbs highlight clipping; nothing may bias it (new shade terms must be zero-mean or have an exact mean correction). (2) Scale is a texture-space transform (document mm ÷ scale), so chunk cache keys deliberately do NOT include scale — a chunk's pixels depend only on type/seed/bucket/i/j; scale changes the bucket and placement only (no cache thrash while dragging). (3) Scale lives at the paper level (`settings.paper.scale`, library `defaultScale`), not inside the embedded realism block. (4) Saved Texture values are not migrated; only the per-type defaults changed.
- **Custom papers (2026-10-26).** (1) Custom types are registered at runtime into `PAPERS.TYPES[id]` (`custom: true`); `ORDER` stays the 11 shipped papers (`Paper.isBuiltinType`), so renderer/texture code needs no change. (2) A project's embedded `custom` block wins over a library entry with the same id (files are self-contained; the panel offers to save/update). (3) Deleting a library paper never touches documents or the default: they carry their own block. (4) The library is not cleared by Clear Saved Preferences (it is user content, not a preference), like the default paper's own key. (5) Advanced sliders write the document's block (undoable); the library changes only on Save / Update saved paper. (6) Photo papers: pixels in IndexedDB keyed by content hash, tile embedded in documents (≤ 1.5 MB) for portability, refs only in localStorage/preferences; no CORS proxy — refused downloads fall back to source page + upload; NC/ND never listed; no texture images committed (maintainer bundle script instead).
- **Paper selector (2026-10-26).** (1) Paper is **preview-only**: static SVG export stays plotter-clean; the animated SVG keeps a `background` of the paper colour. (2) `SETTINGS.paper` is the project paper; `SETTINGS.bgColor` is kept as its **colour mirror** (single writer `Vectura.Paper.setActive`) so legacy readers and older builds keep working; the `.vectura` format version is unchanged (additive `settings.paper`). (3) **Theme sync rule:** a theme change recolours the sheet only when `paperDefault` is null and the project paper is a `none` sheet still in the previous theme's `documentBg`. **Pen 1 follows the paper:** a theme-managed Pen 1 (explicit `pen.themeManaged`, saved with the project, cleared on any user edit; pre-paper files infer it from a theme-default colour) is recoloured for legibility on the effective paper (contrast ≥ 3), on theme changes and paper picks (same undo step); user-picked pens never change. (4) **Legacy preference migration:** every old preference snapshot carries `bgColor` (theme toggles write it), so only a saved `bgColor` that differs from that snapshot theme's `documentBg` becomes the default paper; otherwise no default is set and theme sync is preserved. (5) The default paper is stored in its own `localStorage` key (`vectura.paperDefault`) because "Set as default" is an explicit save that must survive with cookie preferences off (precedent: tool drawer / context bar keys). (6) Texture is one global non-periodic function of document mm (seeded simplex), rasterised in mm-grid chunks at a power-of-two px/mm bucket (0.25–128) from the on-screen density, never the sheet size: stable across zoom, no repetition, sharp at extreme zoom; bucket/8 drawn at once, bucket/4 then exact refined in time-sliced batches nearest the centre; visible chunks pinned, coarser bucket when the visible set exceeds 64 MB, cache cap ≤ 128 MB. (7) Dry-skip strength follows the **Texture** slider (it is the paper's tooth that causes it), not the Ink bleed slider.
- **2026-10-04 — Vitest cleanup belongs to a supervisor, not model follow-up.** POSIX process groups isolate each attempt; a configurable deadline (30 minutes locally / three hours in CI) bounds unattended runs. Vitest supervision runs inside the shared queue; Playwright retains queue ownership.
- **One machine-wide local test lock (2026-10-04).** Local test runs serialize through
  `scripts/test-queue.js` with its lock outside every worktree (`~/.cache/vectura-studio/test-queue`),
  not per worktree: the contention is for this machine's CPU and the Playwright port, not for a
  checkout. CI is excluded on purpose (`CI` set = no lock), so CI job concurrency is unchanged.
- **Coverage ratchet re-pinned for Vitest 4 (2026-09-25, Jay).** `vitest.config.mjs` thresholds moved
  83/83/77/69 → statements 74 / lines 76 / functions 74 / branches 62. Vitest 4's AST-based v8 remapping
  measures the same 729 test files ~6–11 points lower than Vitest 3 did (lines 86.95 → 77.44). This is a
  measurement change, not erosion. The ratchet rule still holds: raise the floor as coverage rises.
- In Wavetable `Isometric`, `Line Gap` refers to visible cell spacing and `Row Shift` applies as a coherent lattice shear across all three line families rather than offsetting only the horizontal rows.
- Positive Noise Rack amplitude only implies “up” for generators that convert noise directly into screen-space vertical displacement; radial, orbit, and vector-field consumers keep their existing amplitude semantics.
- Export configuration stays single-sourced through the existing `SETTINGS` object and layer optimization state; the Export SVG modal is only a preview/configuration surface and must not introduce a second export rules path.
- Document Setup unit choice is serialized with the project, but all internal physical geometry, paper, margin, stroke, and optimization math stays normalized in millimeters.
- Blueprint-style document-dimension labels are editor-only canvas chrome and never export.
- `Lissajous` exposes explicit endpoint truncation before `Close Lines`: `Truncate Start` and `Truncate End` remove 0-100% of arc length from each end, and `Close Lines` defaults to off.
- `Lissajous` `Close Lines` is a tail-trimming affordance, not a forced path-closure toggle: it preserves open paths and only replaces loose endpoints with exact self-intersection cutpoints when valid tail crossings exist.
- UI theme is a personal preference rather than project state: dark/light persists only through the existing cookie-preference snapshot, while `.vectura` project files continue to serialize document colors and pens without carrying a UI theme switch.
- `Noise Rack` is the product and architecture name for the universal multi-engine noise stack.
- `Universal` means every current noise-capable algorithm, not only new features and not only `wavetable`.
- `package.json` is the canonical app version source. Sync derived version surfaces with `npm run version:sync`.
- `README.md`, `plans.md`, `CHANGELOG.md`, the visible app version, and any affected in-app help/shortcut text are part of the required documentation surface for meaningful feature work.
- Layer Modifiers use explicit modifier-container layers (`containerRole = 'modifier'`) instead of overloading ordinary generator layers, so drag/drop nesting, export, and future modifier types share one tree model.
- Mirror Modifier axes are infinite reflection lines clipped only for guide drawing; multiple mirrors apply in stack order from top to bottom, and later mirrors operate on already-mirrored geometry.
- Mirror guide visibility/locking is editor-only state; dashed guides, triangles, and rotate handles never export, but mirrored child geometry does.
- Masking now follows an parent-owned model: the visible parent layer is the mask, all descendants are clipped recursively, and the legacy source-layer mask workflow is retired rather than migrated.
- Mask parents can optionally hide their own artwork while still contributing silhouette clipping to descendants and export clip paths.
- `sourcePaths` are reserved for manual `expanded` geometry; generator-backed layers must always regenerate from their algorithm when the layer type changes.
- Live mask preview is editor-only: it never mutates layer geometry or export data, and it uses the active mask parent’s temporary transformed silhouette only while the drag is in progress.
- In `Rings`, `Top Down` means a universal world-space XY field beneath the artwork; `Concentric` means seam-corrected path-space sampling around each full ring loop; `Orbit Field` preserves the legacy ring-local orbital sampler.
- Live masking is non-destructive by default. Parent masks affect only descendants at display/export time; checked `Remove Hidden Geometry` trims hidden export geometry destructively while unchecked export preserves hidden source paths with SVG clip paths.
- `Remove Hidden Geometry` is export-only and defaults to on: checked exports physically trim hidden geometry to the current visible frame, unchecked exports preserve hidden source paths and recreate visibility with SVG clip paths.
- **Tools Parity — Phase 1 in-lane decisions.**
  - SEL-3 flip geometry lives entirely in Lane C's `PathEditOps.flipLayers` (renderer is a pure invoker); the op reflects in **world** space and resets the transform, making flip world-exact and self-inverse at any rotation. `flipLayers` silently flattens live parametric shapes (rect `cornerRadii` / polygon `sides`) on flip (flip is not a PTH-5 verb, so no "Shape Expanded" toast).
  - Object smart guides **extend** the existing `computeGuides`/`computeSnap` pass (never a second guide system); magenta `#e6007e` token reconciled in one `drawGuides` pass with the existing cyan-center / yellow-equal-size styling; per-session candidate cache + N-nearest cap; grid and object snap compose (nearest per axis wins). SG-3 equal-spacing shipped in Phase 1 (perf headroom).
  - STR-4 Align Stroke inside/outside applies to **closed** subpaths only via the robust closed-band offset (`miterOffsetClosedRing`, not the collapse-prone `thickenPaths`); open paths stay centered; a per-path collapse guard silently reverts to centered (no tooltip). STR-5 pushes one history step per gesture on begin.
  - PTH: anchor-set contract is `[{layerId, pathIndex, anchorIndex}]`; `t→tolerance = (t/100)^2 · diagonal · 0.25`; `cutAtAnchors` splits at the named anchor (parametric), not region-based; smooth/convert/join deliberately also auto-expand + fire `vectura:shape-expanded` (a correct superset of the spec's simplify/cut, firing exactly once).
  - COL: the document pen list **is** the recent/available-colors surface (no separate recent row); popover↔docked panel stay in sync via a `#pen-list` MutationObserver; `createHsvHexPicker` was extracted from `openColorModal` (identical DOM/behavior).
  - TXT: glyph identity via the `layer.glyphs` sidecar (nearest-ink-centroid, inside-quad wins); group named `"<TextLayerName> Outlines"`, child names the raw char; pixel-identity asserted order-canonically.
  - HUD: zoom 100% = CSS-physical baseline; 4 px drag threshold clears hints; derived hint copy for pen/scissor/fill/lasso/hand/algo-draw/light-source; rotation readout is 0° until a viewport-rotation API lands.
  - Integration: FLIP-1/2 resolved by making `flipLayers` the sole history-checkpoint owner; `SETTINGS.contextualHints` is canonical in the App preference snapshot (localStorage fallback retired).
- Raster-Plane hidden-line ordering: occlusion order between parallel slices/walls must derive from plan position only (`meanPlanDepth`); sampled height stays in `meanDepth` strictly for depth-cue stamping. Any future stacked-profile renderer must not sort occlusion by height-inclusive camera z.
- Raster-Plane parity findings deferred (documented, not implemented): whole-path minimum-visible-ratio culling after hidden-line removal; aspect-aware sample density for angled line families; skipping hidden-line removal during active slider drags as a fast preview.
- Raster-Plane mesh/topography hidden-line removal is ANALYTIC, not rastered: wire segments are split exactly where they cross a projected face boundary, and self-occlusion is settled by source-space identity (does the point lie on that patch of surface?) rather than a depth-buffer bias. A screen-space depth buffer cannot be pixel-perfect here — its bias must be loose enough not to eat wires lying on the surface, which is exactly loose enough to let wires behind it protrude past a ridge.
- An occluder must represent the SAME surface the wires draw. Mesh mode occludes against its own interpolated vertex grid (a tessellation ramps a hard edge across one cell; the raw sampler resolves it sharply — occluding wires with the raw sampler eats a wedge out of the lower plane at a step). Topography keeps the fine sampler occluder because its contours come from the continuous field, not a tessellation.
- **The three Simplifies — reviewed + judged 2026-07-13. Do NOT unify them.** Jay observed that the
  Post-Processing Lab's Simplify was much worse than the contextual toolbar's (on an expanded spiral:
  Lab Simplify 1 → an ugly 6-point polygon; toolbar → 2 anchors tracing the curve exactly). Two
  adversarial reviewers + an independent judge re-derived everything against the running code. The
  findings overturned the obvious plan, so they are recorded here before anyone "fixes" it again.
  (The P1 defects found by this review were fixed 2026-07-14, `de9a9f9` — see Done.)
  - **Root cause of Jay's case:** `GeometryUtils.rebuildShapeAnchors` — step 2 (`if (smoothing > 0)`)
    was the ONLY thing that wrote handles, so at Smoothing 0 (which Expand sets) it *stripped the
    handles the source anchors already carried* and emitted a raw decimated polyline. Measured max
    deviation from the true curve: **83.9 mm**, vs 3.46 mm for the toolbar.
  - **REJECTED — unifying `fitBezierAnchors` onto `reduceAnchors`/`toCurveAnchors`.** The claim that
    windowed corner detection is "strictly better" is **false and measurably backwards**. On the
    DENSE flattened paths the toolbar actually operates on (`flattenForEdit` output), naive detection
    returns exactly 4 anchors for a square at any sampling density, while windowed detection smears
    each real corner into a band — **4 vs 28 anchors on a dense square; 6 vs 140 on a dense hexagon.**
    Swapping the fit would not shift the toolbar's ladder, it would **delete** it (`maxSteps` → 0 on
    3 of 5 representative inputs). Conversely the naive detector is just as broken on COARSE input
    (192 of 200 Lissajous samples read as corners). **Neither detector is better — the discriminator
    is pre-conditioning, not the detector.** One Schneider core, two corner policies, two genuinely
    different regimes. That is the correct design, not tech debt.
  - **REJECTED — porting the toolbar's ladder to the whole-layer slider.** 59x the cost (587 ms vs
    10 ms over 500 paths; the stock flowfield has 1,165), and a rung *index* is incoherent for a
    scalar serialized into `.vectura` files and presets — reseed the layer and rung 7 means something
    else, or nothing.

- Test acceleration publication: PR #90 merged after completed run38282702522 passed corrected full coverage and the aggregate gate. The exhaustive dispatch audit repair retained its ladder reference and known-defect witness. Full PR runtime remains far above target; phase two owns additional acceleration.
