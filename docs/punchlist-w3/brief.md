# Feature punchlist wave 3 - brief

Source: the "Proposed features for Vectura" artifact, build plan column "Wave 3".
Base: `origin/main` at v1.5.69 (waves 0, 1 and 2 are merged). Integration branch: `feat/punchlist-w3`.
Lane notes from earlier waves: `docs/punchlist-w1/`, `docs/punchlist-w2/`. Read the wave 2 note for your area first.

## Rules for every lane

1. Work only in your own isolated worktree. First run `git switch -c pw3/<lane>` there. Never touch another worktree.
2. Own your new files. Edits to shared hub files (`index.html` script tags, `src/config/defaults.js`,
   `src/config/descriptions.js`, `src/ui/controls-registry.js`, `src/ui/icons.js`, `src/config/effects*.js`,
   `src/ui/skin/components.css`, etc.) must be small and additive, inside comment blocks marked
   `w3-<lane>`. Do not reformat or reorder shared files.
3. Red-green-refactor: every behavior change gets a test that fails first. Put the RED output in the commit message.
4. Tests only through `npm run test:*` (shared machine-wide queue; waiting for the lock is normal).
   Never `npx vitest` / `npx playwright`. Run `npm run test:feedback` plus your own test files, plus the
   matrix suites for your change class (see CLAUDE.md "Testing Matrix").
5. Verify live in the running app before you call anything done. Serve your worktree with
   `python3 -m http.server <your port>` (run in background, stop it when done) and drive it with a short
   Playwright script (the chrome-devtools MCP browser is shared - do not use it, do not kill it).
   Save screenshots to `docs/punchlist-w3/shots/<lane>-*.png` and commit them.
   If you cannot verify, write "NOT visually verified" in your report.
6. Presets are files: `user-presets/<layerType>/<layerType>-<name>.vectura`, then `npm run user-presets:bundle`.
   A new algorithm needs its `user-presets/<type>/` folder. CSS goes in `src/ui/skin/components.css` only.
   Config values go in `src/config/`, never hardcoded in UI or engine.
7. Heavy generators need a point/path budget and a message that names the slider to move (no silent empty export).
8. Commit on your lane branch, then stop. No push, no PR, no merge. The commit hook bumps the patch version;
   that is fine - the integrator resolves version files at merge. If `node_modules` is missing in your
   worktree, symlink it: `ln -s /Users/jayphi/Documents/github/vectura-studio/node_modules node_modules`
   (do not commit the link).
9. Write `docs/punchlist-w3/<lane>.md` in the wave 2 format: Built, Files touched (new vs shared),
   CHANGELOG lines, README lines, Help guide text, Known gaps, PRH ideas. Do not edit CHANGELOG.md,
   README.md or plans.md - the integrator does that from your note.
10. Final report to the orchestrator: at most 15 lines - branch name and commits, tests run with pass/fail
    counts, what you verified live (screenshot paths), known gaps.

## Lanes

| Lane | Port | Items |
|---|---|---|
| effects-a | 8301 | Line-modifier style stack as one Style selector (squiggle, slashes, sawtooth, single loop, dashed with fade from centre, offset, roughen). Taper and ribbon: centreline to variable-width ribbon (pointed, brush, swollen, custom profile; optional pattern fill). Pens are fixed width, so width = parallel offset passes or a zigzag inside the ribbon. Build both as layer effects on the existing effects registry (`src/core/effects/`). |
| effects-b | 8302 | Follow path: repeat a motif along a guide path, or bend the whole design to follow it. Duplicator with per-copy deltas: N copies with cumulative translate, rotate, scale, pen and width steps plus seeded variation. Both as layer effects on the existing registry. |
| gen-a | 8303 | Reaction-diffusion generator: coral, maze, spots, dividing cells from a Gray-Scott two-chemical sim, grown from seeds inside a container; keep any moment (iteration count); output = contour polylines; runs in a Web Worker with a main-thread fallback and a budget. Noise torus ring stack generator: lumpy donut as a stack of rings, rotated in 3D with the hidden back removed; radii, ring count, noise amount, rotation. |
| gen-b | 8304 | Plants and L-systems generator: bracketed turtle grammar with weighted stochastic rules, angle jitter, per-depth step decay, wind bend, taper by depth, optional ground line; presets for tree, shrub, grass, fern and recursive curves (ref I65). |
| gen-c | 8305 | Code layer: paste a p5-style or turtle sketch; it runs in a sandboxed Web Worker with a timeout and a path cap, exposes declared parameters as controls, and outputs ordinary paths. No network, no DOM, no eval on the main thread. Clear errors with line numbers. |
| gen-d | 8306 | Isometric voxel and block field generator: occupancy grid from noise, radial or nested rules, erosion holes, band shift; visible faces by painter order; per face class a pen and hatch angle, or one shared screen-space hatch line set masked by face and shadow ("shared-screen hatch"); long hard-edged cast shadow on the ground in the same hatch family. Refs I66, I67, I75, I29, I31, I21. |
| gen-e | 8307 | Conformal grid and bipolar field generator: grid lines mapped through bipolar, log-polar and other complex maps; lines or field-tangent dashes; clip to a disc; densify near foci; ellipse-family dipoles (refs I40, I80, I48). Perspective tunnel hatch as a new mode of the existing Moire generator (`src/core/algorithms/moire.js`): frustum slices, each wall hatched in its own pen and angle with slight misregistration, no hidden-line removal, tunnel warp (refs I32, I51). |
| image-a | 8308 | Image Trace: multi-ink separation (Black, Duotone, CMYK) where each ink becomes its own pen, with optional registration marks; style stack with residual darkness (each stacked style can consume the darkness it deposited with a usage amount 0.05-1, so the next style only fills what is left; UI switch "Next layer only fills what is left" and a per-layer usage). This lane owns the stack logic in `image-trace.js` this wave. |
| image-b | 8309 | Image Trace new tone styles in `src/core/tone/styles/`: Point-network marks (one tone-weighted point set joined as Voronoi walls, Delaunay mesh, minimum-spanning branches with long links cut into twigs, or a single route tidied for a time budget; optional small loops round each point). Halftone gradient (screen-print gradient of dot families, lines or banded surfaces, linear or radial, one or two inks; a style or a small generator - your call, say why in the note). |
| image-c | 8310 | Image Trace new tone styles in `src/core/tone/styles/`: Tone-tile hatching (tiles = stones, triangles, recursive rectangles split by tone variance, or tone-coherent regions; each tile hatched with spacing from its tone; light tiles blank; optional outlines; quadtree outline mode). Contour portrait and tick hatch (distance-transform offset iso-lines that break in shadow, plus comma-shaped ticks along folds with length and angle from slope and tone, staggered rows; refs I73, I42, I43). |
| fills-a | 8311 | Fade fill (density ramps start% to end% along a draggable axis, with bias). 2D fill styles on any closed shape: concentric, wave, organic stipple, radial rays, scribble, Hilbert curve, Archimedean chords, octagram spiral. Non-crossing amplitude cap for wave and noise fills (smooth/zigzag/square, phase shift per line, a message plus a "Let lines cross" override). Movable fill centre (drag on canvas, may sit outside the shape) and a shared lattice ("Same centre for all shapes"; hatch rows anchored to one global grid). Put new code in new files under `src/core/fills/`. |
| fills-b | 8312 | Tone from fill colour (spacing follows each shape's grey, up to 10x wider for light shapes, very light stays empty). Flow, triangle, honeycomb and dash fills as shape fills. Flow-following layered hatching (up to four layers following the local flow, each with its own tone threshold, angle offset and pen). New code in new files under `src/core/fills/`; registration edits additive only (fills-a works in parallel). |
| scene3d | 8313 | Serialized, one implementer. In order: Multiview and turntable sheets (plan/elevation/profile/iso, or 2-12 turntable views on one sheet); Vector legend cartouche (ink ramp, scale bar, camera and light angles in single-line lettering); Reading maps with ink bands (height, depth, light, slope, curvature, thickness mapped to inks as bands, dither or density); then Scene3D fill-law pack sub-items as far as time allows (3D scalar-field iso-lines per face such as wood grain through sliced cubes, ring decals, boxes scattered on a surface, dotted 3D lattice, face-normal pen with two-pen ratio blend); principal-curvature flow last (low priority). Existing Scene3D goldens must not change while a new feature is off. |
| ink-a | 8314 | Pen-coverage compensation and printable tone-strip test (predict coverage from pen width and spacing so darks stop clogging; the tone strip tunes it per pen and paper; fits Pen Studio). Stroke opacity profile (opacity along each stroke: linear, middle-peak, wave; previewed in the ink renderer; carried as stroke metadata so machine output can map it to pen depth). |
| ink-b | 8315 | Gradient paper with on-artboard editor: linear or radial paper gradients with named presets, a project-paper field (serialized), renderer path, panel control, and drag handles and stops directly on the sheet. Export stays ink-only (paper is preview). Keep `renderer.js` changes small and isolated. |
| output-a | 8316 | Drying-aware scheduling (reorder strokes and insert waits so no region exceeds a wet-pass cap; reflected in the plot simulation and time estimate). Plot preparation panel (join touching paths, remove duplicates, protect paths that must not change, SVG 1.1 compatibility export). |
| output-b | 8317 | HPGL export beside SVG and G-code. EBB (EiBotBoard) and AxiDraw drivers for Send to Plotter over the existing serial transport; tested only against a simulated transport; profiles marked "untested on hardware". |
| presentation | 8318 | Mockup studio, minimal version: rasterise the drawing to a texture on simple scenes (framed, loose paper with curl, canvas, acrylic, book), four backdrops, a draggable key light, mat and wall colour, PNG export. New files `src/ui/panels/presentation-*`. Reuse Scene3D camera and light code where cheap. |
| workflow | 8319 | Stroke-level selection and separate: pick single strokes inside a layer (click, shift-click, marquee), then "Separate to new layer" lifts them into their own layer with the same pen; undoable. Touches `renderer.js` - keep the hook small and isolated. |
| lettering | 8320 | Broad-nib (parallel pen) mode and swept-nib preview: preview every stroke as a flat nib draws it (wide across, hairline along) from nib width and angle about 40 degrees; a swept-nib specimen; a warning that broad-nib text cannot be rotated; type size can follow the nib. Build on any existing chisel or nib support in the pen model. |
