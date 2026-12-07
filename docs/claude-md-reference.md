# CLAUDE.md reference (moved sections)

Full text of sections moved out of `CLAUDE.md` to cut per-session context. `CLAUDE.md` keeps a short summary and a link to each.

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

Every heavy test command runs through `scripts/test-queue.js`, a machine-wide lock shared by **all** worktrees, clones, and Claude sessions (lock dir `~/.cache/vectura-studio/test-queue`). Each lane runs one command at a time; the others wait and print who holds the lock. The short lane takes `test:feedback` and `test:vitest -- run` with one to three named unit or integration files; everything else is heavy.

- **Always use the npm entrypoints** (`npm run test:feedback`, `test:unit`, `test:integration`, `test:e2e`, `test:visual`, `test:perf`, `test:ci`, `test:coverage`, `test:update`, `test:vitest`, `test:playwright`). **Never run `npx vitest`, `npx playwright test`, or `node_modules/.bin/{vitest,playwright}` directly** — that bypasses the queue and starves the other sessions. Env-var prefixes still work: `PRESET_CORPUS_RT=all npm run test:vitest -- run <file>`.
- A "Waiting for the test lock held by PID …" line is normal. Do not kill the holder, delete the lock, or set `VECTURA_TEST_QUEUE_DISABLE=1` to skip the line. Check `npm run test:queue:status`. Stale locks (dead or reused PID) are recovered automatically.
- Aggregates (`test:ci`, `test:audit`, `test`) hold the lock once for the whole chain; their nested `npm run test:*` calls pass straight through. Do not wrap a queued command in another queued command by hand.
- CI is unaffected: with `CI` set, the wrapper runs the command directly with no lock. Details in `docs/testing.md` → "Shared Local Test Queue".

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

