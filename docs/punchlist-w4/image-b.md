# Wave 4 - image-b lane (Reaction texture tone style, Weave wave shapes)

## Built
- **Reaction texture** Image Trace style (`rdtexture`, label "Reaction texture", `src/core/tone/styles/reaction-diffusion.js`).
  - One Gray-Scott growth fills the picture from seed blobs. It reuses `runGrayScott`, `contours`, `runInWorker`, `PATTERNS` and the work budget of the Reaction Diffusion generator.
  - The picture moves the iso-line: drawn field = V + Tone Strength x (tone - 0.5), contoured at Contour Level. Dark thickens the pattern. Light thins it until it vanishes. Below Light Cutoff it stays blank.
  - Pattern menu: Maze, Coral, Spots, Aligned ridges (maze seeded as blob chains along Ridge Angle, so stripes run mostly one way).
  - The growth does not depend on the picture. It is cached by geometry, pattern, iterations and seed. A picture change only redoes the contour step.
  - Big growths run in a Web Worker. A short preview shows, then the Image Trace layers regenerate. The main thread is the fallback. The note names Iterations.
  - If the growth dies out (seeds too tight) it retries with sparser seeds, twice, in the worker and on the main thread.
  - Budgets: grid at most 300 cells on the long side (the note names Pattern Scale), work cap from the generator (the note names Iterations), 6000 lines (note names Pattern Scale). A blank result names Iterations.
  - Pen clamp: Pattern Scale is never finer than 2.4 x the pen gap.
- **Weave wave shapes** (`src/core/algorithms/image-weave.js`, classic "Wobble" style only):
  - Wave Shape menu: Sine (default), Triangle, Sawtooth, Square, Small Loops. Loops add an along-row shift a quarter turn out of phase, so the line folds back on itself.
  - Layout menu: Rows (default) or Spiral. The spiral is one Archimedean line from a movable centre (Spiral Centre X / Y). The wiggle runs across the arm. Lines = number of turns. Line Angle turns the start.
  - Second Perpendicular Set: a second set of rows at +90 degrees (rows layout only).
  - Rows linked into one line: the existing Continuity = Single already joins row ends into one boustrophedon line. Spiral with Continuity = Single joins the pieces that leave the picture.
  - Spiral point budget (250,000 points): the sample step grows and a hint under the controls names **Lines** and **Detail**.
- **Default output is unchanged.** The unit test pins the pre-wave-4 hashes of four default configurations.
- Presets: `user-presets/imageTrace/reaction-maze-portrait`, `reaction-coral-photo`, `reaction-aligned-ridges`; `user-presets/imageWeave/spiral-loops`, `triangle-cross-weave`, `square-wave-rows`. `src/config/user-presets.js` regenerated.

## Files touched
New: `src/core/tone/styles/reaction-diffusion.js`, `tests/unit/tone/w4-image-b-rdtexture.test.js`, `tests/unit/w4-image-b-weave-shapes.test.js`, six presets, `docs/punchlist-w4/shots/image-b-*.png`, this note.
Image-b-owned: `src/core/algorithms/image-weave.js` (rows refactored into `buildRows`, `assemble`; spiral added).
Shared (additive, `w4-image-b` blocks): `index.html` (1 script tag), `src/config/defaults.js` (5 imageWeave defaults), `src/ui/controls-registry.js` (imageWeave controls and hint), `src/ui/panels/image-trace-panel.js` (META for `rdtexture`), `src/config/user-presets.js` (generated).

## CHANGELOG lines
- Added a Reaction texture style to Image Trace: a Turing pattern (maze, coral, spots or aligned ridges) that thickens in the dark parts of the photo and thins out in the light parts.
- Added wave shapes to Weave: sine, triangle, sawtooth, square and small loops, a spiral layout with a movable centre, and an optional second perpendicular set.

## README lines
- Image Trace: Reaction texture (Gray-Scott maze, coral, spots, aligned ridges; tone thickens and thins the pattern; worker-backed).
- Weave: wave shape menu, spiral layout with movable centre, second perpendicular set.

## Help guide text
Reaction texture grows a maze, coral, spots or ridge pattern across the picture. Dark parts get thick pattern and light parts get thin pattern or stay blank. Pattern Scale sets how wide the pattern is. Iterations sets how far it has grown. Tone Strength sets how much the picture changes the pattern. A hint tells you when the pattern computes in the background. If a message appears, change the control it names.
Weave has a Wave Shape menu (Sine, Triangle, Sawtooth, Square, Small Loops) and a Layout menu (Rows or Spiral). Spiral draws one line that winds out from the centre you set. Second Perpendicular Set adds a second set of rows across the first. Set Continuity to Single to join the row ends into one line.

## Shortcuts
None.

## Known gaps
- Aligned ridges are a seeding trick, not a true anisotropic reaction. Stripes lean towards the angle but bend and branch.
- The main-thread fallback blocks for about 1 to 4 s on a big sheet with 2500 iterations. The worker path does not.
- A very fine Pattern Scale on a big sheet is widened to the 300-cell grid cap (the note says so).
- Dark areas stay as thick pattern lines, not as solid fill (the iso-line shift is limited so the background never fills).
- The spiral and Second Perpendicular Set do not combine (the second set is rows only). The spiral ignores Draw White Areas = off pieces other than breaking the line.
- Wave shapes use the existing sample rate, so a square or sawtooth edge is coarse at the default high Frequency. Lower Frequency for clean steps.
- Square and sawtooth shapes do not apply to Engraved Ribbon and Stepped Bars.
- Visual check used the built-in shaded sphere, not a real photograph.

## PRH ideas
- Real anisotropic Gray-Scott (direction-dependent diffusion) for true aligned ridges.
- Keep the field between Iterations changes so the slider scrubs a growth.
- Per-shape sample-rate boost so square waves keep sharp edges at high Frequency.
- Spiral with cross set (a counter-wound second spiral).
