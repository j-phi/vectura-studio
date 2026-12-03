# Wave 3 - gen-c lane (Code layer)

## Built
- New layer type `codeSketch` ("Code"): paste a p5-style or turtle sketch; it draws ordinary polylines (`meta.algorithm = 'codeSketch'`).
- **Sandbox.** The source runs only inside a dedicated classic Web Worker (`src/core/code-sketch/code-sketch-worker.js`), one worker per job. Before the first job the worker calls `CodeSketchCore.lockdown`: `fetch`, `XMLHttpRequest`, `WebSocket`, `EventSource`, `WebTransport`, `importScripts`, `Worker`, `SharedWorker`, `BroadcastChannel`, `indexedDB`, `caches`, timers, `eval` and the `Function` / async / generator constructors are replaced by stubs that throw "X is not available in sketches", on the scope and on every prototype in its chain (so `Object.getPrototypeOf(globalThis).fetch` and `(()=>{}).constructor(...)` fail too). The sketch also runs in a wrapper that shadows `self`, `globalThis`, `window`, `document`, `location`, `postMessage` and similar as `undefined`. Source that contains the word `import` is rejected before it compiles (closes dynamic `import()`, the one network route a classic worker cannot remove). `CodeSketchCore.run` refuses to run unless the scope is a `WorkerGlobalScope`, so the main thread never evals user code (a unit test calls it from the page runtime and expects the throw).
- **Timeout.** The worker posts `started`; the page then arms a timer (Time Limit slider, 200 ms to 30 s, default 3 s). On expiry the page terminates the worker and the layer shows "The sketch ran longer than ... Look for an endless loop, or raise Time Limit." A 10 s start watchdog covers a worker that never boots.
- **Caps.** Path Cap (default 5000, hard 50000) and Point Cap (default 200k, hard 1M). The sketch stops at the cap, keeps what it drew, and the panel hint names the slider ("Raise Path Cap or draw fewer shapes").
- **Async behaviour.** `generate()` never blocks. It returns the cached result when the source, slider values, seed, work-area size and caps are unchanged. Otherwise it returns the last good result of that layer (empty on the first run) and starts a worker; the result is cached and the app regenerates. A newer edit terminates the older worker (latest wins; edits are debounced 220 ms). An error keeps the last good paths on canvas and the panel says "Showing the last good result."
- **Jsdom and tests.** Without a Worker (jsdom, `file://`) nothing runs: the layer is empty and the panel says Web Workers are not available. Tests drive the real worker script inside a node `vm` context shaped like a worker scope, with a network that counts calls (`tests/helpers/code-sketch-sandbox.js`).
- **Saved files.** A project stores only `source`, `sketchParams` (slider values), the caps and the seed. Opening a file re-runs the sketch; `random()` and `noise()` use the layer seed, so the result repeats exactly.
- **Language.** p5 subset: `line rect ellipse circle triangle quad arc bezier polygon point beginShape vertex endShape(CLOSE)`, `translate rotate scale push pop resetMatrix angleMode rectMode ellipseMode`, `random randomSeed randomGaussian noise noiseSeed noiseDetail`, `map constrain lerp dist norm mag radians degrees` and the common math functions, `createCanvas noFill stroke fill ...` accepted and ignored. Turtle (degrees, heading 0 is up, right is clockwise): `forward back left right penUp penDown goto jump heading setHeading home save restore` (aliases `fd bk lt rt pu pd`). `param(name, default, {min,max,step,label})` declares a slider (or a checkbox for a boolean default); `width`, `height`, `seed`, `print()`. Top-level code runs, then `setup()` and `draw()` once each. Units are millimetres, y grows down, origin is the top-left of the margin. A sketch may reuse API names with `const`/`let`.
- **Errors.** Syntax errors are located by line (prefix compile search); runtime errors read the line from the stack (offset calibrated at start). The panel shows "Line N: message" with a "Go to line" button that selects the line in the editor.
- **Panel.** Monospace editor (Tab inserts two spaces), example picker (Turtle spiral, p5 flower, Noise scribble), status line, declared-parameter sliders, `print()` log, a "Sketch commands" cheat sheet, then Seed, Time Limit, Path Cap, Point Cap.
- 3 presets (p5 Flower, Noise Lines, Koch Snowflake) plus the synthesized default.

## Files touched
New: `src/config/code-sketch.js`, `src/core/code-sketch/code-sketch-core.js`, `src/core/code-sketch/code-sketch-worker.js`, `src/core/algorithms/code-sketch.js`, `src/ui/panels/w3-gen-c-panels.js`, `user-presets/codeSketch/` (`.gitkeep` + 3 `.vectura`), `tests/helpers/code-sketch-sandbox.js`, `tests/unit/code-sketch-core.test.js`, `tests/integration/code-sketch-layer.test.js`, `tests/integration/preset-corpus-w3-gen-c.test.js`, `docs/punchlist-w3/shots/gen-c-*.png`.
Shared (small, additive, `w3-gen-c` blocks): `index.html` (4 script tags), `src/config/defaults.js` (one `ALGO_DEFAULTS` entry), `src/config/descriptions.js`, `src/config/preset-name-heuristics.js`, `src/config/start-page-picks.js`, `src/ui/controls-registry.js` (control list and `PRESET_CONTROL_SYSTEMS`), `src/ui/icons.js`, `src/ui/panels/algo-config-panel.js` (`codeSketch` control type), `src/config/user-presets.js` (regenerated: re-run `npm run user-presets:bundle` after merging), `tests/helpers/preset-corpus.js` (`codeSketch` in `EMPTY_BY_DESIGN`), `tests/integration/randomize-never-blank.test.js` (`codeSketch` in `NON_RANDOMIZABLE`).
`src/core/algorithms/index.js` needs no edit. The worker is found through the `code-sketch-core.js` script tag, like Smart Trace.

## CHANGELOG lines (Unreleased / Added)
- Added the Code layer: paste a p5-style or turtle sketch; it runs in a sandboxed Web Worker (no network, no page access, time limit, path and point caps), turns `param()` declarations into sliders, and reports errors with line numbers.

## README lines
- Code layer: p5-style and turtle sketches in a sandboxed Web Worker, with sliders from `param()`.

## Help guide text
- **Code.** Write a sketch in the editor. Turtle: `forward(20); right(90);`. Drawing: `line`, `rect`, `ellipse`, `beginShape` / `vertex` / `endShape(CLOSE)`. `param('size', 40, {min: 5, max: 100})` adds a slider. `random()` and `noise()` follow the layer Seed. Units are millimetres from the top-left of the margin. The sketch runs in a sandbox: it cannot reach the network or the page. If the sketch is too slow, raise Time Limit; if output is cut off, raise Path Cap or Point Cap. An error keeps the last good drawing and shows the line number.
- No new shortcuts.

## Known gaps
- No canvas interaction (mouse, `mouseX`), animation (`frameCount`) or `loop()`; `draw()` runs once.
- No fills: closed shapes are outlines. `fill`, `stroke` and `strokeWeight` are accepted and ignored. Pens and per-path colours cannot be set from code yet.
- No curve vertices (`curveVertex`), text, image or 3D calls. `point()` draws nothing.
- Dynamic `import()` is blocked by a source scan and by removing the `Function` constructors, not by a browser-level CSP. A static host could add a `Content-Security-Policy: connect-src 'none'` header on the worker script for defense in depth.
- A saved file has no cached geometry: until the worker returns, an opened file shows an empty Code layer for a moment. No `file://` support (browsers refuse module-less worker URLs there; the layer says so).
- The scan rejects the word `import` even inside a comment or a string.
- The timeout covers run time only, not time to build a very large result (the point cap bounds that).
- Syntax-error lines are found by searching prefixes of the source (up to 4000 lines).
- The editor is a plain textarea: no syntax highlighting, line numbers or autocomplete.

## PRH ideas
- PRH: Fuzz the sandbox with obfuscated escapes (`Reflect`, `Proxy`, `Object.getOwnPropertyDescriptors(globalThis)`) and a huge `param()` count; add a CSP header on the worker file in the hosted build.
- PRH: Cache the last good geometry in saved files (opt-in) so large sketches open instantly.
