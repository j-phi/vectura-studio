# Feature punchlist wave 4 - brief

Source: the "Proposed features for Vectura" artifact, build plan column "Wave 4".
Base: `origin/main` at v1.5.76 (waves 0 to 3 are merged). Integration branch: `feat/punchlist-w4`.
Lane notes from earlier waves: `docs/punchlist-w1/`, `docs/punchlist-w2/`, `docs/punchlist-w3/`.
Read the wave 3 note for your area first: it says what already exists and what was left open.

## Scope

Wave 4 builds every chip in the "Wave 4" column that is not marked low priority.
Deferred (low priority, dimmed in the plan): seed sweeps and contact sheets, soft cloth drape, spin art,
sketch and paint, 3D-printer pen-holder export, paint supply simulation, AR preview.

## Rules for every lane

1. Work only in your own isolated worktree. First run `git switch -c pw4/<lane> feat/punchlist-w4` there.
   Never touch another worktree.
2. Own your new files. Edits to shared hub files (`index.html` script tags, `src/config/defaults.js`,
   `src/config/descriptions.js`, `src/ui/controls-registry.js`, `src/ui/icons.js`, `src/config/effects*.js`,
   `src/ui/skin/components.css`, `src/core/algorithms/index.js`, `src/render/renderer.js`, etc.) must be small and
   additive, inside comment blocks marked `w4-<lane>`. Do not reformat or reorder shared files.
3. Red-green-refactor: every behavior change gets a test that fails first. Put the RED output in the commit message.
4. Tests only through `npm run test:*` (shared machine-wide queue; waiting for the lock is normal).
   Never `npx vitest` / `npx playwright`. Run `npm run test:feedback` plus your own test files, plus the
   matrix suites for your change class (see CLAUDE.md "Testing Matrix"). Existing goldens must not change
   while your new feature is off.
5. Verify live in the running app before you call anything done. Serve your worktree with
   `python3 -m http.server <your port>` (run in background, stop it when done) and drive it with a short
   Playwright script (the chrome-devtools MCP browser is shared - do not use it, do not kill it).
   Save screenshots to `docs/punchlist-w4/shots/<lane>-*.png` and commit them.
   If you cannot verify, write "NOT visually verified" in your report.
6. Presets are files: `user-presets/<layerType>/<layerType>-<name>.vectura`, then `npm run user-presets:bundle`.
   A new algorithm needs its `user-presets/<type>/` folder. CSS goes in `src/ui/skin/components.css` only.
   Config values go in `src/config/`, never hardcoded in UI or engine.
7. Heavy work needs a budget and a message that names the slider to move (no silent empty export).
   Simulations run in a Web Worker with a main-thread fallback.
8. Commit on your lane branch, then stop. No push, no PR, no merge. The commit hook bumps the patch version;
   that is fine - the integrator resolves version files at merge. If `node_modules` is missing in your
   worktree, symlink it: `ln -s /Users/jayphi/Documents/github/vectura-studio/node_modules node_modules`
   (do not commit the link).
9. Write `docs/punchlist-w4/<lane>.md` in the wave 3 format: Built, Files touched (new vs shared),
   CHANGELOG lines, README lines, Help guide text, Known gaps, PRH ideas. Do not edit CHANGELOG.md,
   README.md or plans.md - the integrator does that from your note.
10. Final report to the orchestrator: at most 15 lines - branch name and commits, tests run with pass/fail
    counts, what you verified live (screenshot paths), known gaps.

## Lanes

| Lane | Port | Items |
|---|---|---|
| effects | 8401 | Kaleidoscope with seam welding as a layer effect (new `src/core/effects/kaleidoscope.js` on the existing registry): wedge-sampled symmetry in mirror, rotate or pinwheel modes; duplicate seam segments removed so lines plot once; a "squeeze it all in" mode that bends the whole artwork into each wedge; wedge outline draggable on the canvas (centre and start angle). Sculpt and swirl brushes: push, pull and pinch brushes plus a swirl brush that smears art like wet ink, stored as replayable stroke operations on a layer effect (non-destructive, like Marbling gestures), with a gesture mode on the canvas (Esc leaves it). Reuse the Marbling swirl field where it fits. Keep any `renderer.js` hook small and isolated. |
| image-a | 8402 | Image Trace, owns `image-trace.js` and the image-trace panel this wave. Painted region map assigns styles per area: a flat-colour map image, or three automatic tone bands, gives up to six regions; each region is drawn in its own style with its own settings, clipped to the region. Paper-aware tone inversion: a black or coloured paper flips the tone mapping automatically so light ink draws the bright parts and the preview matches; an override stays available. |
| image-b | 8403 | Photo reaction-diffusion tone style (new `src/core/tone/styles/reaction-diffusion.js`): the photo appears as a Turing texture (maze, coral, spots, aligned ridges) that thickens and thins with tone; reuse `runGrayScott` from `src/core/algorithms/reaction-diffusion.js` (worker + fallback, budget). Weave wave shapes (update `image-weave.js`): rows or a spiral whose wiggle height and tightness follow tone, with a shape menu (sine, triangle, sawtooth, square, small loops), an optional second perpendicular set, row ends linked into one line and a movable spiral centre. Default output must not change. |
| image-c | 8404 | Depth-map contour portrait tone style (new file under `src/core/tone/styles/`): closed contours from a depth map (16-bit PNG read at full precision) or photo brightness; photo relief mixes darkness into depth; a relief limit; extra shadow contours in the darks; sea level leaves the background blank; an islands filter drops specks; every Nth contour and the coastline go to a second pen. Reuse the contour/topography engines. Dither marks: pattern-filled halftone mode with one mark per cell by ordered threshold, error diffusion or tone-sized halftone, from a glyph set (circle, square, dot as a single pen tap, angled line, x, plus), plotted row by row (new style file). |
| image-d | 8405 | Direction-field menu for the flow / portrait streamline style (`src/core/tone/styles/flow.js`): field choice of follow image edges, flowing noise, circles, rays, straight, petal rings or waves; a "bend along edges" share; gaps set in pen widths; clearance-based even spacing; seeds random, centre-out or grid. Superformula flower marks: a new style of flower, star and blob marks sized by tone (new file). Default flow output must not change. |
| heatmap | 8406 | Ink build-up heat map: compute how many passes hit each region (a shared module, e.g. `src/core/ink-heatmap.js`, from pen widths and paths) and show it as a grey-to-purple overlay in the Output simulation view (`src/ui/panels/output-sim.js`) and as a View toggle on the canvas. Overlay only; never exported. |
| output-a | 8407 | Resumable plots with back-up distance: a stop, pen failure or cable pull remembers "path 37 of 120, 42 mm along"; continue from that path or an earlier one, backing up a set distance so there is no gap; Pause/Resume return to the exact spot. Build on the existing resume points in `plotter-controller.js` and `ebb-controller.js`. Dry run: trace the artwork rectangle pen-up, then home. Plot log with notes and open-as-plotted: each plot recorded with outcome, progress, time, path count, draw length and a free note; Open reloads the artwork as plotted; last 200 in local storage. Simulated transports only; no real hardware in tests. |
| output-b | 8408 | Per-pen draw and travel speed: each pen gets a drawing speed and moving speed as a share of the maximum, real mm/s beside each, "Use on all pens"; feeds the time estimate (`plot-estimate.js`), the simulation and device output. Old documents load with today's global speeds. Paper-alignment test sheet: a command that makes a sheet with marks at the corners, side midpoints and centre, a title and optional border. Do not edit the plotter controllers (output-a owns them). |
| presentation | 8409 | Gallery as editable copies: gallery items are full project files; one click opens an editable copy tied to its generator (never overwrites the source). Generator field guide: a searchable page of generators and effects with previews, plain blurbs (from `descriptions.js`) and stability badges. New files under `src/ui/panels/presentation-*` or a new modal. |
| lettering | 8410 | Nib-sized blackletter, Gothic (Textura) and Rotunda faces authored in nib widths, building on the wave 3 broad-nib mode: thick stems, diamonds and hairlines come from the nib; capitals about seven nib widths tall. We draw our own glyph data from scratch; copy nothing from another font. New files under `src/core/text/fonts/`. Cover A-Z, a-z, 0-9 and basic punctuation. |
| scene3d | 8411 | Shared-screen hatch fill law for Scene3D meshes: one screen-space hatch line set masked by face class and cast shadow (the voxel-field generator already does this in 2D, see `docs/punchlist-w3/gen-d.md`), so faces and shadow share one hatch family with per-class density or angle offset. Serialized Scene3D files; existing Scene3D goldens must not change while the law is off. |

The lead lane (orchestrator) handles serial merges, the renderer.js slot, CHANGELOG, README, plans.md,
the help guide and the version.
