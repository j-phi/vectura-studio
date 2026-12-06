# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Mandatory Reading

**Always read `AGENTS.md` first.** It is the repository-level contributor guideline and takes precedence over this file. `docs/agentic-harness-strategy.md` is the source-of-truth for agentic workflow, testing matrix, and documentation contracts.

## Non-Negotiable Work Discipline

- **Proof of done for user-visible changes.** A visual fix is done only when the report includes:
  1. Before and after screenshots of the same view, from the running app, at the version the user serves (state the version badge you saw).
  2. Zoomed crops of the exact spot the user reported, plus one other affected example.
  3. A pixel or path diff showing that the before and after images differ. If they do not differ, the fix is not done.
  If you cannot match the user's environment (cache, port, version), start the report with "NOT verified in your browser" and say what differs.
- When the user reports a visual bug, also add an automated check (visual baseline or geometry assertion) that fails on the bug, so the same class cannot come back unseen.
- When the user sends a numbered/multi-item feedback list, track every item as an explicit checklist and account for each one in the final report — silently dropping items from multi-part lists is a recurring failure mode.
- Testing rules live in [Testing & Pre-Commit Validation](#testing--pre-commit-validation-redgreenrefactor) below — RGR for every change; CI (`ci-ok`) is the full gate.

## Commit Hygiene

- Before staging, run `git status` and explicitly list files to be included; never `git add -A` if there is unrelated WIP
- If unrelated WIP files are present, stop and ask the user before proceeding
- A PreToolUse hook **auto-bumps the patch version** (and runs `version:sync`, staging `package.json`, `src/config/version.js`, `index.html`) on any `git commit` that stages `src/`, `tests/`, or `index.html` without `package.json` already staged. Expect those extra staged files; if you bumped manually and staged `package.json` yourself, the hook skips.
- Stage + commit when work is ready, then **stop**: print the commit hash + one-line summary. Do **not** `git push` until the user explicitly says to ("push" / "ship it"). The same applies to opening PRs, merging, and tagging/releases — those are publishing operations that require explicit approval.

## Concurrent Development & Working-Tree Safety

Simultaneous development paths (parallel agents, multiple worktrees, the user editing `main` while agents run) have repeatedly collided — the worst case wiped uncommitted work when a `git reset` hit a tree holding two independent efforts at once. These rules are non-negotiable and are backed by a PreToolUse guard hook in `.claude/settings.json`.

**Checkpoint discipline**

- One active workstream per worktree. Before starting a *second, unrelated* effort in a worktree that already has uncommitted changes, checkpoint first — commit it to a branch, or `git stash push -m "<slug>"` and pin it (`git tag recover-<slug> $(git stash create)`) so it survives a reset. **Never layer a new effort's edits on top of another effort's uncommitted edits in the same tracked files.**
- Never let the main worktree accumulate uncommitted changes spanning more than one concern. If `git status` shows unrelated prior-effort WIP, commit/stash it or ask the user before making new edits.

**Destructive git ops — checkpoint + explicit approval required**

- Never run `git reset` (any mode), `git checkout -- <tracked>` / `git restore`, `git clean`, `git stash drop|clear`, `git rebase`, or `git push --force` while the tree is dirty, unless you have (a) created a recovery point (`git tag recover-<slug> $(git stash create)` or a WIP commit) **and** (b) the user explicitly named/approved that operation. Treat the safety classifier's block on unnamed `reset --hard` as a hard rule, not a hurdle to route around.
- Before any reset/rebase/merge/checkout, run `git status` + `git stash list` in the *current* worktree — never act on the session-start snapshot (it goes stale).

**Parallel agents & worktrees**

- Parallel implementers edit **disjoint file sets** in **isolated worktrees** — never two implementers in one worktree, and never in the main worktree while the user may be editing it. Confirm disjointness in the scout phase; if a collision is found mid-work, stop and re-partition rather than both committing the shared file.
- Sync a worktree branch to main via rebase/merge — **never `git reset --hard main`**. Get approval.
- Treat `graphify-out/*` as generated: in any conflict take either side and regenerate; disable the graphify post-checkout/pre-commit hooks during a rebase.

**Shared-file contention**

- `CHANGELOG.md`, `plans.md`, `README.md`, `src/config/defaults.js`, and whatever file is the current feature's hub are the highest-collision files across parallel sessions. Read (or re-read) the target region **immediately before** editing them. On a "file modified since read" error, re-read and merge your change into the new content — never overwrite with your remembered version.

**Recovery-first**

- If work seems lost, check `git reflog`, `git stash list`, and `git fsck --lost-found` before redoing it; pin recovered work as a tag immediately.
- Untracked files surviving an op do **not** mean tracked edits survived — verify tracked files explicitly.

## Shared MCP Browser (chrome-devtools)

The chrome-devtools MCP browser is a **singleton shared by every live session** (one profile at `~/.cache/chrome-devtools-mcp/chrome-profile`). The error "The browser is already running… Use --isolated" almost always means **another live session owns it right now** — not a stale lock.

- **Never** `pkill` the chrome-devtools browser or delete its `SingletonLock` while other sessions are live (the SessionStart hook lists them). That kills the browser out from under the owning session and triggers a lock-fight where every session repeatedly clears the others' locks.
- Only clear the lock when no other session is active **and** `pgrep -f chrome-devtools-mcp/chrome-profile` shows no live process (then it really is stale).
- If the browser is owned elsewhere, don't wait or retry-loop: verify with **Playwright** instead (already a dev dependency) — a short script or the `tests/e2e` helpers can load `http://localhost:8000`, drive the UI, and screenshot.

## File Placement & Cleanup

Full table and rules: [docs/repo-layout.md](docs/repo-layout.md). Short form:

- Worktrees go in `.claude/worktrees/<slug>` only. Delete the worktree and branch when the branch merges.
- Temp files go in the session scratchpad, or `.scratch/<slug>/` if they must live in the repo. Screenshots go in `screenshots/<slug>/`. Run logs go in `docs/runs/<slug>.md`.
- Never leave images, `_*` scripts, or `tmp-*` files in the repo root.
- Cleanup is automatic: `post-merge` hook (`npm run hooks:install`) and a SessionStart hook run `scripts/repo-cleanup.js`. Preview with `npm run cleanup`. It never removes dirty, locked, unmerged, or live-session worktrees.

## CSS & Layout Rules

- Prefer container queries over viewport media queries for panel/component-level responsiveness
- When changing CSS, audit for specificity conflicts and pre-existing rules that could override the new styles (grep for the selector first)
- For collapse/expand animations, avoid `display:none` ↔ `max-height` swaps (causes visual gap); use `max-height + visibility` or `grid-template-rows` transitions instead
- **All CSS lands in the skin system at `src/ui/skin/`.** The legacy `styles.css` was deleted in v1.1.10 as the final step of the Meridian cleanup chain; there is no other CSS surface. New panel/component/feature rules go in `src/ui/skin/components.css`; motion/transition rules in `src/ui/skin/motion.css`; new design tokens/CSS variables in `src/ui/skin/tokens.css`. Per-skin palette overrides live in the relevant `src/ui/skin/<skin>.css` file.

## What This Project Is

Vectura Studio is a **no-build, browser-native** physics-inspired vector generator for plotter-ready line art. It uses vanilla JavaScript in an IIFE module pattern with `window.Vectura` namespace registration — there is no bundler, no transpilation, and no framework.

## Commands

```bash
# Run locally (two options)
python -m http.server          # serve at http://localhost:8000
# OR open index.html directly in a browser

# Tests: npm run test:{feedback,unit,integration,e2e,visual,perf,update}
# — suite purposes and CI policy in docs/testing.md; pick suites via the Testing Matrix below
# Single files / custom flags (queued — never call npx vitest / npx playwright test directly):
npm run test:vitest -- run tests/unit/foo.test.js
npm run test:playwright -- tests/e2e/foo.spec.js --reporter=line
npm run test:queue:status      # who holds the shared test lock, who is waiting

# Maintenance
npm run version:sync           # sync package.json version → src/config/version.js + index.html badge
npm run profiles:bundle        # rebuild Petal profile library from JSON
```

Use npm test scripts (`npm run test:vitest -- run <test-path>` for focused checks) for Vitest; direct
`npx vitest` bypasses worker cleanup. A detached supervisor enforces the per-attempt
deadline even while model usage is paused. See `docs/testing.md` for cancellation,
`VECTURA_TEST_TIMEOUT_MS`, and platform limitations.

Node 20.19+ required; use Node 24 (`.nvmrc`, CI, golden values). `package.json` is the canonical version source — run `version:sync` whenever the version changes.

**Versioning:** Use plain semver patch increments — `0.8.9` → `0.8.10` → `0.8.11`. Never reset the patch digit after 9; the third number is unbounded (no rollover to a new minor).

## Testing Matrix

| Change class | Minimum checks |
|---|---|
| Core logic / algorithm behavior | `test:unit` + `test:integration` + `test:visual` |
| Export / serialization | `test:unit` + `test:integration` + `test:e2e` |
| UI interaction behavior | `test:integration` + `test:e2e` |
| Rendering output or baselines | `test:visual` (+ `test:perf` for heavy paths) |
| Docs-only | Link/path sanity review only |
| Any PR / full confidence | CI `ci-ok` (local `test:ci` is optional) |

## Test Performance Budget

Keep PR validation under 10 minutes. Rules and history: [docs/test-performance-lessons.md](docs/test-performance-lessons.md).

- A test file is the unit of sharding. Aim for at most ~120 s hosted coverage time per file. Split above ~240 s (by describe, shared helpers in `tests/helpers/`).
- Prefer the cheapest layer. Do not repeat full scene renders. Every render must feed an assertion.
- Every cache or trim needs a mutation proof that the witness still fails. Never compare a cached copy to itself.
- Refresh shard weights only from Vitest blob durations (`scripts/test-shard-weights-refresh.js`). Keep 2 workers on CI.
- Never lower a threshold, add a skip or raise a timeout to save time. Every test runs pre-merge on every PR that can affect it (path-routed, shared dependencies included), and every test runs on `main` nightly with an auto-issue on red.
- Scene3D tests: at most 50 % of coverage file-seconds (reported, not gated; now about 55 %).
- Measure wall time from workflow creation to the last check, with at least two hosted runs. A local timing is not proof.

## Shared Local Test Queue

Every heavy test command runs through `scripts/test-queue.js`, a machine-wide lock shared by **all** worktrees, clones, and Claude sessions (lock dir `~/.cache/vectura-studio/test-queue`). Only one Vitest/Playwright run executes at a time; the others wait and print who holds the lock.

- **Always use the npm entrypoints** (`npm run test:feedback`, `test:unit`, `test:integration`, `test:e2e`, `test:visual`, `test:perf`, `test:ci`, `test:coverage`, `test:update`, `test:vitest`, `test:playwright`). **Never run `npx vitest`, `npx playwright test`, or `node_modules/.bin/{vitest,playwright}` directly** — that bypasses the queue and starves the other sessions. Env-var prefixes still work: `PRESET_CORPUS_RT=all npm run test:vitest -- run <file>`.
- A "Waiting for the test lock held by PID …" line is normal. Do not kill the holder, delete the lock, or set `VECTURA_TEST_QUEUE_DISABLE=1` to skip the line. Check `npm run test:queue:status`. Stale locks (dead or reused PID) are recovered automatically.
- Aggregates (`test:ci`, `test:audit`, `test`) hold the lock once for the whole chain; their nested `npm run test:*` calls pass straight through. Do not wrap a queued command in another queued command by hand.
- CI is unaffected: with `CI` set, the wrapper runs the command directly with no lock. Details in `docs/testing.md` → "Shared Local Test Queue".

## Testing & Pre-Commit Validation (Red–Green–Refactor)

**Every behavior change is covered by a test, and every test passes in CI before merge.** `ci-ok` is the full gate. Locally, run `npm run test:feedback` plus the test files you touched.

For every change, follow Red–Green–Refactor:

1. **Red.** Identify or write a test that *currently fails* without your change and would catch a regression. For pure refactors with no behavior change, confirm the existing tests already exercise the touched paths; if they don't, add coverage first.
2. **Green.** Make the change. The new/affected test must pass. Put the RED proof (failing output before the fix) in the commit message or PR; the committed test guards the *current* contract. Never rebuild an old tree from git history in a test (`no-git-history-in-tests` enforces it).
3. **Refactor.** Clean up. All tests still pass.

**Mandatory pre-commit checklist** — run before `git commit`:

- [ ] Run `npm run test:feedback`, the touched test files, and the [Testing Matrix](#testing-matrix) suites for a broad change. After a CSS or layout change, also run the affected e2e specs.
- [ ] Every behavior change has at least one test that **fails without the change and passes with it** (RGR proof). UI-only changes get integration or e2e coverage; renderer/algorithm changes get unit coverage.
- [ ] When a test fails after a refactor, decide deliberately:
  - **Stale assertion** (product behavior intentionally changed) → update the test to reflect the new contract; never delete coverage to "make it pass."
  - **Real regression** → fix the source. Do not silence the test.
- [ ] No skipped or `.only` tests left in the diff.
- [ ] If you removed a public API/method that tests called, update the tests to use the replacement API in the same commit. Don't leave orphaned `TypeError: app.ui.foo is not a function` failures for the next push.

If CI on a previous commit is red, fixing it blocks any new commit on the branch. Until branch protection requires `ci-ok` (see `docs/testing.md` → "Push-Gated Follow-Ups"), also run `npm run test:ci` for broad changes.

## Architecture

### Module Loading

`index.html` is the app shell. Script load order matters: `src/config/` files must load before core, before UI/render, before `src/main.js`. All modules register on `window.Vectura` as IIFEs. `main.js` waits for the `load` event then instantiates `new App()`.

### Major Subsystems

**`src/app/app.js` — App (orchestrator)**
Bootstrap, theme switching, cookie-based preference persistence, and undo/redo history management. Entry point for all user actions.

**`src/core/engine.js` — VectorEngine**
Layer lifecycle and state, algorithm execution, display geometry pipeline (masking, modifiers), serialization/deserialization for `.vectura` project files, and document/machine setup.

**`src/core/algorithms/` — Algorithm Registry**
13+ algorithm implementations (flowfield, boids, attractors, hyphae, lissajous, harmonograph, wavetable, rings, topo, grid, rainfall, phylla, petalis, spiral, shapepack). Each exports `generate(params, rng)`. Central registry at `src/core/algorithms/index.js`.

**`src/render/renderer.js` — Renderer**
Canvas rendering with pan/zoom, multi-layer selection and transform handles (drag, resize, rotate), guide overlays, snapping, and touch/pointer interactions.

**`src/ui/ui.js` — UI**
Panel management, algorithm parameter controls, Petal Designer editor, SVG export with optimization pipeline, and file I/O (open/save `.vectura`, import SVG).

**`src/core/modifiers.js` — Modifiers**
Mirror modifier containers with per-axis show/hide, angle controls, and geometry reflection/clipping.

**`src/core/masking.js` + `src/core/path-boolean.js` — Masking**
Layer masking, silhouette capability detection, hidden geometry filtering.

**`src/core/noise-rack.js` — Noise Rack**
Universal multi-algorithm noise stacking system. New algorithm noise work must converge on this shared model — do not introduce algorithm-specific noise stacks.

**`src/core/optimization-utils.js` + `src/core/geometry-utils.js` — Optimization**
Path simplification (Visvalingam, Curve modes), line sorting for plotter efficiency, path offset, closure detection.

### Data Flow

```
index.html → main.js → App → VectorEngine + Renderer + UI
                                    ↓
                         Algorithm execution → Noise/RNG → Paths
                                    ↓
                         Display geometry (masking, modifiers)
                                    ↓
                         Optimization (simplify, sort, filter)
                                    ↓
                         Renderer (canvas display + SVG export)
```

### Configuration

All defaults, machine profiles, palettes, and descriptions live in `src/config/`. Never hardcode values in UI or engine — put them in config.

**Presets are file-based (single source of truth).** `src/config/presets.js` was deleted in v1.1.68 — there is no hand-authored preset file. Every preset is a `.vectura` file under `user-presets/<layer_type>/`; `npm run user-presets:bundle` regenerates `src/config/user-presets.js` (the only generated library file, loaded into `window.Vectura.PRESETS`). Do not hand-edit `user-presets.js`. The directory name must exactly match the layer `type` / `preset_system`, including camelCase (e.g. `shapePack`, `svgDistort`, `petalisDesigner`). When adding a new algorithm, create its `user-presets/<layer_type>/` directory (with a `.gitkeep`).

**On-disk file format:** identity/category live in a canonical `meta:{presetId, group, system, savedAt}` block (written by `PresetSync.buildDoc`; the bundler also reads it, falling back to top-level `id`/`group`, then a computed user id + `User` group).

**Where a default actually comes from (read this before changing one).** A `<type>-default` marker is synthesized by the bundler from `ALGO_DEFAULTS[type].preset`, but **a `user-presets/<type>/default.vectura` file, if present, wins over it** — and ~20 algorithms have one. `Layer` (`src/core/layer.js`) clones `ALGO_DEFAULTS[type]` and then `Object.assign`s the factory preset **on top**, so *the preset is what a new layer actually gets*. A default therefore has up to four origins: the algorithm's own `finite(p.x, <literal>)` fallback, `ALGO_DEFAULTS`, the factory preset, and any UI cascade that writes `layer.params` on toggle.

Consequences, learned the hard way (a stale Occlusion Bias survived being "fixed" three times):
- **Unit tests calling `generate(params)` directly cannot see three of the four origins** — they *supply* the value they are testing. A default change is not verified until it is driven through `engine.addLayer` + the UI, or observed in the running app.
- The bundler **strips any key a `<type>-default` preset merely restates**, so a factory preset carries only its deliberate overrides (it prints them at build time) and `ALGO_DEFAULTS` is live for everything else. Named artworks that double as a default (`wavetable-rolling-hills`) are exempt — they stay self-contained snapshots.
- A **cascade must pin every mode-critical param** (it is the last word, and legitimately overrides upstream). It must never restate a value it doesn't need to control — that is how a bad bias hides.

**Preset naming:** both the `id` and the file name are lowercase kebab-case prefixed by system: `<preset_system>-<preset-name>` / `<preset_system>-<preset-name>.vectura` (example: `petalis-camellia-pink-perfection.vectura`).

## Coding Style

See `AGENTS.md` → "Coding Style & Naming Conventions" (single source: `.editorconfig` rules, IIFE/`window.Vectura` pattern, naming, CSS placement).

## Agent Delegation Rules

**Spawn an Explore subagent for:**
- Any open-ended file search where the location is unknown
- Multi-file grep spanning more than 3 files
- Architecture questions touching more than 2 subsystems
- "Where is X implemented?" questions

**Use direct tools (Glob/Grep/Read) for:**
- Reading a known file path
- Searching for a specific known symbol
- Single-file reads or targeted lookups

Always specify thoroughness when spawning Explore agents: `quick` (targeted lookup), `medium` (moderate scan), or `very thorough` (comprehensive cross-codebase analysis).

**Context-preserving delegation (large multi-part efforts).** On big batches, the orchestrator must **delegate the actual implementation to subagents rather than doing it inline** — the goal is to protect the orchestrator's context window so it can steer the whole effort to completion. Rules:
- Hand each coherent work unit (implement → RGR regression test → run the required suites → live-verify → commit) to an implementer subagent. The orchestrator reads only the subagent's **concise final report**, never its internal thinking/tool logs.
- Serialize units that touch **shared files** (e.g. `src/core/algorithms/scene3d.js`, `src/render/renderer.js`, `src/ui/panels/*`, `src/core/scene3d/*`) — run one implementer at a time so they don't collide. Only fan out in parallel across **provably disjoint file sets** (confirm in a scout pass).
- Adversarial-review and judge subagents are encouraged after an implementer lands a unit, but the orchestrator ingests only their verdict/summary, not their full transcript.
- The orchestrator still owns the checklist, the final live verification, and the commit-then-stop discipline.

**Knowledge graph:** After `graphify .` has been run, read `graphify-out/GRAPH_REPORT.md` before any broad file search — navigate by god-nodes and community clusters rather than raw grep.

## Documentation Contracts

Every PR must assess whether these docs need updates:

| Change | Required doc updates |
|---|---|
| UI behavior / shortcuts / help | `README.md`, in-app help guide, in-app shortcut list, version increment |
| Feature capability | `README.md`, `plans.md`, `CHANGELOG.md` |
| Workflow / test policy | `docs/agentic-harness-strategy.md`, `AGENTS.md`, `docs/testing.md` |
| Any repository change | `plans.md`, `CHANGELOG.md`, README release notes; run `version:sync` if version changed |
| Hardening idea (not needed for beta) | Log in `docs/pre-release-hardening-log.md` as `PRH-###`; do not implement unless explicitly requested |

Architecture diagrams use Mermaid — update them when architecture meaningfully changes.

## README Standards

The README is the primary human-facing document. Follow these conventions so it stays readable as the project grows:

- **Top-level sections are scannable.** Limit top-level prose to a short paragraph + ≤5 bullets. Move exhaustive detail into a `<details><summary>Full feature list</summary>` panel beneath.
- **Feature groups, not flat lists.** Organize features into logical groups (Layers & Modifiers, Canvas & Tools, Algorithms, Export, UI & Workflow, Mobile). Each group gets one paragraph at the top level and an expandable detail panel for the full list.
- **Algorithm library is a table.** Use a Markdown table (Algorithm | Description) — not a bullet list.
- **Testing commands are a table.** Use a Markdown table (Command | Purpose) — not a bullet list. Keep the testing matrix table beside it.
- **Keyboard shortcuts live in a `<details>` table.** Never embed shortcuts as inline run-on prose.
- **Release notes:** 3 most recent releases inline; all prior releases in `<details><summary>Older releases (0.6.x and earlier)</summary>`.
- **Reference-only content in `<details>` panels:** project structure, architecture diagrams, workflow docs list, extension guide.
- **Gallery near the top.** Keep the gallery table immediately after the intro paragraph.

## graphify

This project has a graphify knowledge graph at graphify-out/.

Rules:
- Before answering architecture or codebase questions, read graphify-out/GRAPH_REPORT.md for god nodes and community structure
- If graphify-out/wiki/index.md exists, navigate it instead of reading raw files
- The pre-commit hook (`scripts/hooks/pre-commit`) auto-runs graphify AST update and stages output before every commit — no manual `graphify update .` needed
- **Exclude graphify-out from routine git output** — its generated churn is noise. Use `git status -- . ':!graphify-out'` and `git diff [--cached] -- . ':!graphify-out'` for habitual checks; only look at it when diagnosing the graphify hooks themselves
