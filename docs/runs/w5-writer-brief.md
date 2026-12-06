# Param-info writer brief (Team B, w5)

Worktree: `/Users/jayphi/Documents/github/vectura-studio/.claude/worktrees/w5-param-tooltips`. Use absolute paths. Never push, reset, rebase, stash, or commit (the lead commits). Edit ONLY the `src/config/param-info/<algo>.js` files you are assigned. Other writers edit other files at the same time.

## Goal
Every user-facing parameter of your algorithms has an entry with `title`, `description`, and a boolean `illustrate`. Schema is in the header of `src/config/param-info/common.js`.

Check progress: `npm run param-info:coverage -- --algo <type>` (lists missing keys). It is a plain node script, not a test.

## Accuracy first
A wrong explanation is worse than none. For each param, read how the algorithm code uses it (`src/core/algorithms/<algo>.js`, its `readParams`/`generate`) and the control def in `src/ui/controls-registry.js` (label, range, `showIf`). Describe what the code really does. Do not guess from the label.
Existing entries (moved from the old INFO table) also count: check each one against the code, fix wrong or vague text, shorten long text, and add `illustrate`. Keep the key and title.

## Writing standard (Simplified Technical English)
- 1-2 short sentences, at most 25 words each. Say what the param does, then the visible effect.
- Active voice, present tense. Start with a verb: "Sets", "Adds", "Bends", "Turns on".
- No jargon without a plain explanation. Say the direction: what "higher" does, and what 0 or off means when that is useful.
- Mention a dependency when `showIf` hides the control (e.g. "Only for Dashes output.").
- Do not repeat the title. No marketing words ("beautiful", "stunning").

Exemplars:
- `conformal.airfoilCamber` (illustrated): "Arches the wing shape up (positive) or down (negative). At 0 the shape is symmetric, and the flow lines bend to follow the arch."
- `conformal.airfoilThickness` (illustrated): "Sets how thick the wing shape is. At 0 the wing is a thin sheet; higher values give a rounder, fatter nose."
- `global.posX` (text only): "Shifts the layer horizontally in millimeters."

## When to illustrate
`illustrate: true` only when the concept is non-obvious and a picture explains it better than words: geometry concepts (camber, phase, damping, curl, octaves, lacunarity, falloff, easing curves, modes/types whose options look different). `illustrate: false` for obvious ones: counts, sizes, seeds, pens/colours, toggles whose effect the text states plainly, output-only settings (line join, optimisation), image-input settings.
Target roughly 15-30% illustrated. Never illustrate a param whose change is not visible in the thumbnail.

## Illustration rules (simplest accurate before/after)
- Always give `preview.variants` with 2 values and short labels showing the value, e.g. `{ label: 'Camber 0', overrides: { airfoilCamber: 0 } }`. Prefer one neutral (0/off) value vs one clear value.
- Use `preview.base` to simplify the scene: fewer lines/particles/rings, other effects off, so ONLY this param differs. Pin any `showIf` prerequisites (e.g. a mode).
- Noise Rack params: `preview.type` (e.g. 'wavetable' with few lines) + `noiseOverrides`.
- Verify every illustrated entry. Run `npm run test:vitest -- run tests/unit/param-info-coverage.test.js` (it checks that both SVGs render, are non-empty and differ; the gated 100% assertion is not your concern). Also LOOK at each pair: write a small Playwright node script in your own scratchpad dir against http://localhost:8412 (start `python3 -m http.server 8412` from the worktree in the background if it is not up), render the pair through the app's real preview path, screenshot to your scratchpad, and view the PNGs. Confirm the picture shows what your text says. If it does not, change base/values or set `illustrate: false`.
- Preview render must be quick (under ~200 ms each). Heavy algorithms: shrink the base a lot or use text only.

## Report back (<=120 words)
Per algorithm: params total / covered / illustrated. Files you changed. Any param you could not explain with confidence (say why). Any code bug you noticed (do not fix it).
