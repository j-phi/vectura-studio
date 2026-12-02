# image-d: three more tone styles for Image Trace

## What was built
Three `Vectura.ToneStyles` styles (one file each, DOM-free, deterministic from the rng, bounded):
- `wander` (Wandering Pen): keeps a working copy of the darkness, tries K headings per step, follows the darkest lookahead,
  subtracts a pen-width footprint, restarts at the darkest remaining spot, and stops when `inkAmount` (share of total
  darkness) is spent. Modes: free, maze (90-degree lattice turns with small corner fillets), curly, swirl, edge-boosted.
  Chaikin-smoothed strokes. Work caps `maxPoints` / `maxPaths` give `.capped` plus a message naming Ink Amount / Min Stroke.
- `letters` (Letter Mosaic): single-stroke glyphs (StrokeFont, read-only) on a grid. Ranked mode sorts the charset by drawn
  length so dark cells get the busiest letters; word mode spells a word with size by tone. `ToneStyles.letterRank`. Cap names Cell Size.
- `worm` (Worm Stipple): stipple points (wave 1 `ToneStyles.poissonPoints`); dots below a tone threshold, self-avoiding worms
  along an iso-tone flow field above it; optional edge fade by distance to the silhouette; invert for dark paper. Cap names Min Distance.
Image Trace panel: select and text controls, plus a "More controls" fold for styles that mark a `headline` control in META
(Wandering Pen shows only Ink amount; Letter Mosaic shows Cell size; Worm Stipple shows the dots-to-worms threshold).

## Files touched
New: `src/core/tone/styles/{wander,letters,worm}.js`, `tests/unit/tone/tone-styles-image-d.test.js`,
`tests/integration/image-trace-w2-image-d.test.js`, this file.
Shared (w2-image-d blocks): `index.html` (three script tags after scribble.js), `src/ui/panels/image-trace-panel.js` (META entries,
select/text/fold support), `src/ui/skin/components.css` (end block).

## CHANGELOG lines
- Added three Image Trace styles: Wandering Pen (a darkness-eating pen with an Ink amount slider and maze, curly, swirl and edge modes), Letter Mosaic (single-stroke letters, busiest where it is darkest, or a spelled word) and Worm Stipple (dots in light tones, worms in dark tones).
- Image Trace style controls can now be selects and text fields, and styles can fold their secondary controls under "More controls".

## README lines
- Tone styles: Wandering Pen, Letter Mosaic and Worm Stipple join Hatch, Flow, Stipple and the rest.

## Help-guide text
Wandering Pen draws with one wandering line that eats the darkness it covers; Ink amount is how much of the picture's darkness it
uses before stopping. Open More controls for Mode (Maze, Curly, Swirl, Edge-boosted). Letter Mosaic fills a grid with letters: dark
areas get busy letters such as W and M, light areas get I or a period; or type a word and it is spelled out, bigger where dark.
Worm Stipple uses dots in light areas and short worms in dark areas; turn on Dark paper for white-on-black art.

## Shortcuts
None.

## Known gaps
- Interactive budgets: Wandering Pen defaults to 6500 pen steps and a 80k-cell working grid; Worm Stipple to 700 points with Min Distance widened up front (Max Dots, 0 = auto, raises it). An A4 gradient takes about 250 ms / 200 ms instead of 3.9 s / 3.4 s, at the cost of a sparser default look; Wandering Pen has no visible step control (Ink Amount is the named control). Not checked visually in the running app.
- No worker path: Image Trace generates on the main thread in this app; the styles are DOM-free and bounded so they can move to one.
- Maze can leave long rectangular spirals along the silhouette; no dead-end backtracking.
- Letter Mosaic fonts offered in the panel are the StrokeFont style variants only.
- Worm Stipple worms shorter than 3 points are drawn as dots.
- No presets were added for these styles.

## PRH hardening ideas
- Fuzz wander with huge sheets and 0.02 mm pens against the step/path caps.
- Property test: wander spent share never exceeds ink amount by more than one stroke across random photos.
