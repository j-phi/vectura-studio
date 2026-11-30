# Development Guide

[← Back to the README](../README.md)

Testing, tooling, architecture notes, deployment and the extension guide.

## Local setup and tests

**Option A — open directly:**
```
Double-click index.html
```

**Option B — serve locally:**
```bash
python -m http.server
# then visit http://localhost:8000
```

**For tests:**
```bash
npm install
npm run hooks:install   # one-time: installs pre-commit + pre-push (test:feedback) hooks
npm run test:feedback   # bounded local check; CI (`ci-ok`) is the full gate
```

Node 20.19 or newer is required for the development and test toolchain; use Node 24 (`.nvmrc`), the CI major and the only one where golden values are checked.

CI is the full gate: the required `ci-ok` check covers the whole Vitest roster, the browser smoke,
perf and the routed Scene3D audits on every PR. Coverage, the full touch roster and pixel snapshots
run on `main` and nightly. Details: [testing guide](testing.md).

> The `pre-push` hook runs `test:feedback` (bounded local feedback) before every push. A minimal browser journey runs locally; CI retains the full browser roster. Bypass with `SKIP_PREPUSH=1 git push`.

---

---

### Testing

| Command | Purpose |
|---|---|
| `npm run test:feedback` | Bounded local feedback: critical contracts and one real browser journey |
| `npm run test:audit:proofs` | Scene3D proof audits (`tests/audit`); CI runs them when `scripts/audit-paths.js` matches |
| `npm run test:runner` | Process cleanup and cancellation regression checks |
| `npm run test:unit` | Deterministic unit coverage for RNG/noise, algorithms, and utility helpers |
| `npm run test:integration` | Engine workflow, layer lifecycle, optimization pipeline, state roundtrip, export, UI bootstrap |
| `npm run test:e2e` | The whole Playwright roster (desktop, tablet, phone and the 11 touch projects) |
| `npm run test:e2e:smoke` | The PR browser smoke: desktop projects plus a 2-project touch smoke |
| `npm run test:e2e:touch` | Touch specs on 7 Chromium and 4 WebKit device projects (`PW_PORT` picks the dev-server port) |
| `npm run test:e2e:touch:audit` | Touch target and layout audit against `tests/e2e/touch/target-baseline.json` (`:full` for every state) |
| `npm run test:visual` | SVG baseline regression checks against `tests/baselines/svg` |
| `npm run test:visual:screenshots` | Linux pixel snapshots in the pinned Playwright image (docker); runs nightly in CI |
| `npm run test:perf` | Stress/performance checks for generation and optimization |
| `npm run test:ci` | Optional full local pass: lifecycle + coverage + audits + browser roster + perf |
| `npm run test:update` | Regenerates SVG goldens and this architecture's golden values (Node 24; review before commit) |
| `npm run test:vitest -- <args>` | Vitest with any arguments, e.g. one file: `npm run test:vitest -- run tests/unit/foo.test.js` |
| `npm run test:playwright -- <args>` | `playwright test` with any arguments, e.g. one spec |
| `npm run test:queue:status` | Shows who holds the shared local test lock and who is waiting |

All test commands run through a **shared local test queue** (`scripts/test-queue.js`): one heavy run at a time across every worktree and session on the machine; other runs wait and say who holds the lock. Do not call `npx vitest` / `npx playwright test` directly. CI bypasses the queue. Details: `docs/testing.md` → "Shared Local Test Queue".

Vitest scripts clean up owned workers on completion/cancellation and enforce a
30-minute local per-attempt deadline (three hours in CI), even if the launching wrapper dies. Use
`VECTURA_TEST_TIMEOUT_MS` to override it; see [cleanup behavior and platform limits](testing.md#vitest-process-cleanup).

CI graph, goldens, corpora and push-gated follow-ups: [testing guide](testing.md).

Vitest config: `vitest.config.mjs` · Playwright config: `playwright.config.js`

Manual CI-equivalent setup:
- `npm ci`
- `npx playwright install --with-deps chromium`
- `npx playwright show-trace test-results/<failing-test>/trace.zip` opens a saved Playwright trace locally after a failed smoke run

| Change | Minimum test run |
|---|---|
| Core logic / algorithm behavior | `test:unit` + `test:integration` + `test:visual` |
| Export / serialization | `test:unit` + `test:integration` + `test:e2e` |
| UI interaction behavior | `test:integration` + `test:e2e` |
| Rendering output or baselines | `test:visual` (+ `test:perf` for heavy paths) |
| Docs-only | Link/path sanity review only |
| Full gate | CI `ci-ok` (local `test:ci` optional) |

### Knowledge Graph (graphify)

This repository uses [graphify](https://graphify.net) to build an AST-based code map for efficient codebase navigation. After each commit and branch switch, git hooks automatically rebuild the graph—no API cost, just local parsing.

**Setup:**
```bash
pip install graphify
```

The knowledge graph lives in `graphify-out/`. Consult `GRAPH_REPORT.md` to navigate by community clusters and god-nodes before raw file searches.

To update manually:
```bash
graphify update .
```

### Operations

- `package.json` is the canonical version source. Run `npm run version:sync` after changing it so the UI badge and `src/config/version.js` stay aligned.
- `plans.md` is the active punchlist. Keep `Inbox`, `In Progress`, `Done`, and `Decisions` current in the same PR as the implementation.
- `CHANGELOG.md` is intentionally human-curated. Keep `Unreleased` current during development and cut versioned entries when shipping.
- Architecture documentation uses Mermaid diagrams-as-code. Update diagrams whenever the system structure materially changes.
- The universal multi-engine noise system is called `Noise Rack`; all future noise-capable algorithms should converge on that shared model.
- `npm run start-page:picks` pre-renders the Start Page studio picks to `assets/start-page/picks/<id>.svg` plus the `src/config/start-page-picks-art.js` manifest; run it after changing a pick's preset, `START_PAGE_PICKS` or the example plates (Developer Mode > Export defaults edits the marker-delimited `EXAMPLE_PLATES` region) (a unit test fails when the files are stale; `-- --check` reports without writing).
- `npm run profiles:bundle` rebuilds `src/config/petal-profiles/library.js` from `index.json` + profile JSON files for `file://` local runs; run this after editing profile JSON files.

### Deployment (Cloudflare)

The site deploys as a static-assets Worker (`wrangler.jsonc`, assets directory `./dist`).

- **Build command:** `npm run build` (`scripts/build-dist.sh` copies `index.html`, `src`, `assets`, `patterns`, `user-presets` and `examples` into `dist/`; any file over 25 MiB fails the build).
- **Deploy command:** `npx wrangler deploy` · **Version command:** `npx wrangler versions upload` · **Root directory:** `/`.

### Deployment (GitHub Pages)

1. Push this repo to GitHub.
2. In **Settings > Pages**, set Source to "Deploy from a branch".
3. Select your branch (e.g. `main`) and the root (`/`) folder.

All asset paths are relative (`./...`), so the site works under a GitHub Pages subpath.

<details>
<summary>Extension guide — adding algorithms, machines, palettes, and presets</summary>

**New algorithm:** create `src/core/algorithms/<name>.js`, register it in `src/core/algorithms/index.js`, wire defaults in `src/config/defaults.js`, add a description in `src/config/descriptions.js`, and add UI controls in `src/ui/ui.js`. Algorithm noise work must use the Noise Rack — do not introduce algorithm-specific noise stacks.

**Machine sizes:** live in `src/config/machines.js` and are used for bounds and export dimensions.

**Pen palettes:** live in `src/config/palettes.js` — edit or extend freely.

**Presets:** are file-based — every preset is a `.vectura` file under `user-presets/<layer_type>/` (the directory name matches the layer `type` / `preset_system`, camelCase included). Run `npm run user-presets:bundle` to regenerate `src/config/user-presets.js` (the single generated library, loaded into `window.Vectura.PRESETS`); don't hand-edit it. Identity/category live in a `meta:{presetId, group, system, savedAt}` block; the 15 `<type>-default` "reset to factory" markers are synthesized by the bundler from `ALGO_DEFAULTS`. `id` is lowercase kebab-case prefixed by system (e.g. `petalis-camellia-pink-perfection`). With **Developer Mode** on, the in-app Save dialog can write these files directly into a connected `user-presets/` folder.

**Petalis profiles:** add `.json` files to `src/config/petal-profiles/`, list them in `index.json`, then run `npm run profiles:bundle` to update `library.js`. Keep profiles anchor-based (`inner`/`outer` shape payloads).

**Script order:** keep `src/config/` files before core, before UI/render, before `src/main.js` in `index.html`. All modules register on `window.Vectura` as IIFEs.

</details>

<details>
<summary>System architecture diagrams</summary>

```mermaid
flowchart LR
  HTML[index.html] --> Main[src/main.js]
  Main --> App[src/app/app.js]

  App --> UI[src/ui/ui.js]
  App --> Engine[src/core/engine.js]
  App --> Renderer[src/render/renderer.js]

  UI --> Controls[Panels & Controls]
  UI --> Export[SVG Export]
  Renderer --> Canvas[(Canvas)]

  Engine --> Layer[src/core/layer.js]
  Engine --> Algorithms[src/core/algorithms/index.js]
  Engine --> RNG[src/core/rng.js]
  Engine --> Noise[src/core/noise.js]
  Engine --> Modifiers["src/core/modifiers.js"]
  Engine --> Effects["Layer Effects: registry, kernels, Falloff"]
  Algorithms --> Effects
  Effects --> Display["Display Geometry / Masking"]
  Modifiers --> Display
  Display --> Renderer
  Display --> Export
  Display --> Masking["src/core/masking.js"]
  Masking --> Boolean["src/core/path-boolean.js"]

  Effects --> Modifiers
  UI --> EffectsUI["src/ui/effects: Effects tab, menus, editors"]
  EffectsUI --> Engine
  Config[src/config/*.js] --> UI
  Config --> Engine
  Skin[src/ui/skin/*.css] --> HTML
```

```mermaid
flowchart LR
  Gen["scene3d generate"] --> Frm{"frameable?"}
  Frm -- "yes (Level S)" --> SF["sceneFrame (cached MarkSets)"]
  Frm -- "no" --> Pose["pose generate / warp preview"]
  SF --> Asm["assembleScene"]
  Asm --> LF["Level F frame per locked fill"]
  LF --> Out["paths: drag frame = export"]
  Pose --> LF
  Job["ComposeJob (worker)"] --> Bakes["bakes (MarkSets)"]
  Bakes --> Adopt["SurfaceLock.adopt"]
  Adopt --> SF
```

```mermaid
flowchart TD
  Package["package.json (Canonical Version)"] --> Sync["npm run version:sync"]
  Sync --> Version["src/config/version.js"]
  Sync --> Badge["index.html app badge"]
  Work["Feature / Fix Work"] --> Plans["plans.md"]
  Work --> Changelog["CHANGELOG.md"]
  Work --> Readme["README.md"]
  Work --> Harness["docs/agentic-harness-strategy.md"]
  Harness --> PR[".github/pull_request_template.md"]
```

```mermaid
flowchart LR
  App[App] <--> SP[StartPage controller]
  SP --> Cover[cover]
  SP --> Colors[color controls]
  SP --> Plates["plates section: layouts, editor, arrange, fan"]
  SP --> Picks[studio picks]
  SP --> Community[community]
  SP --> Rail[rail + recents]

  Rail --> Recents[(RecentsStore, IndexedDB)]
  Plates --> PlatesDb[(PlatesStore, IndexedDB)]
  Cover --> Thumbs[(art thumbs cache, IndexedDB)]
  SP --> Prefs[(startPage prefs, cookie / localStorage snapshot)]

  Source[ArtSource] --> Renderer["ArtRenderer (offscreen VectorEngine)"]
  Renderer --> Builder[ExportSvgBuilder]
  Builder --> Ink["StartPageInk (sanitized SVG / DPR canvas)"]
  Ink --> Cover
  Ink --> Plates
  Ink --> Picks

  Cover --> OpenArt[OpenArt]
  Plates --> OpenArt
  Picks --> OpenArt
  OpenArt --> Apply[App.applyState]
  Apply --> App
```

</details>

<details>
<summary>Project structure reference</summary>

| Path | Purpose |
|---|---|
| `index.html` | App shell, Tailwind CDN config, and script load order |
| `src/ui/skin/` | Multi-skin theme system: `tokens.css` + `motion.css` + `components.css` plus per-skin palette files (classic + Meridian families) |
| `src/app/app.js` | Application orchestration, theme switching, cookie persistence, undo/redo history |
| `src/core/engine.js` | Layer lifecycle, algorithm execution, display geometry pipeline, serialization |
| `src/core/algorithms/` | One file per algorithm; `index.js` assembles the registry |
| `src/core/layer.js` | Layer state model |
| `src/core/rng.js` | Seeded random number generator |
| `src/core/noise.js` | Core noise primitives |
| `src/core/noise-rack.js` | Universal multi-algorithm noise stacking system |
| `src/core/modifiers.js` | Mirror-axis geometry, clipping, and reflection routines (shared by the Mirror effect and legacy containers) |
| `src/core/effects/` | Layer Effects registry, kernels (`basic.js`, `noise-displace.js`, `mirror.js`) and the pipeline (`Effects.applyList`) |
| `src/core/effects-ops.js`, `src/core/effects-expand.js` | Effect list edits (add, move, copy, lock, wrap) and Expand effects |
| `src/core/falloff.js` | `Vectura.Falloff`: shared falloff weights for effects and wavetable dampening |
| `src/ui/effects/` | Effects tab, effect editors, Layers effect rows, effect menus, drag, Scale effects dialog |
| `src/core/morph-modifier.js` | Morph blend math: arc-length/uniform resampling, correspondence alignment, path interpolation, and the multi-child dispatch path |
| `src/core/masking.js` | Silhouette capability detection, mask unions, live display-geometry masking |
| `src/core/path-boolean.js` | Polygon normalization and path segmentation used by masking |
| `src/core/geometry-utils.js` | Shared path smoothing, simplification, and cloning helpers |
| `src/core/optimization-utils.js` | Path length, sort, offset helpers used by the optimization pipeline |
| `src/render/renderer.js` | Canvas rendering, pan/zoom, multi-layer selection and transform handles |
| `src/ui/ui.js` | Panel management, parameter controls, Petal Designer, SVG export, file I/O |
| `src/ui/randomization-utils.js` | Shared parameter randomization engine with algorithm-specific bias profiles |
| `src/config/effects.js`, `src/config/effects-ui.js` | Effect types, defaults, ranges, and all Layer Effects UI copy |
| `src/config/` | Machine profiles, algorithm defaults, modifier defaults/descriptions, palette library, preset registry |
| `src/config/petal-profiles/` | Petalis profile library: `index.json` + `.json` files + `library.js` bundle |
| `tests/` | Unit, integration, e2e smoke, visual baseline, and performance suites |
| `docs/agentic-harness-strategy.md` | Agentic workflow source of truth |
| `docs/testing.md` | Test command details and CI policy |
| `docs/pre-release-hardening-log.md` | Deferred beta hardening ideas tracked for final-release prep |
| `dist/` | Optional prebuilt output (not required for local dev) |

</details>

<details>
<summary>Workflow docs reference</summary>

| File | Purpose |
|---|---|
| `AGENTS.md` | Repository guardrails and mandatory contributor/agent instructions |
| `CHANGELOG.md` | Human-curated release history with an `Unreleased` section |
| `plans.md` | Active punchlist: Inbox, In Progress, Done, Decisions |
| `docs/agentic-harness-strategy.md` | Source-of-truth harness for task intake, evidence standards, testing matrix, and doc sync policy |
| `docs/github-governance.md` | GitHub-side setup targets for Projects, rulesets, release notes, and review policy |
| `docs/noise-rack-architecture.md` | Migration plan and target architecture for the universal Noise Rack system |
| `docs/testing.md` | Test command guidance and CI policy details |
| `docs/pre-release-hardening-log.md` | Deferred hardening items for final-release prep |

CI lives in `.github/workflows/test.yml`:
- **Pull requests:** unit, integration, and e2e smoke + dependency review
- **`main` + nightly:** visual regression and perf stress lanes
- **`main` + weekly:** CodeQL analysis

</details>

---

