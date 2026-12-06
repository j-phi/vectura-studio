# Repo layout and cleanup

Where each kind of file goes. `CLAUDE.md` links here. Run `npm run cleanup` for a dry run.

## Where files go

| Kind | Location | Tracked |
|---|---|---|
| Worktrees | `.claude/worktrees/<slug>` only | no (ignored) |
| Session temp (scripts, intermediate output) | the session scratchpad dir; in-repo need: `.scratch/<slug>/` | no |
| Before/after shots, crops, diffs for a fix | `screenshots/<slug>/` | no |
| Evidence a PR must keep (manifests, reports) | `docs/<area>/evidence/` | yes, small files only |
| Run logs and handoffs | `docs/runs/<slug>.md` | yes |
| Design explorations, mockups | `design-explorations/` or `mockups/` | explorations yes, mockups no |
| Test output | `test-results/`, `playwright-report/`, `coverage/` | no (generated) |
| Graph output | `graphify-out/` | no (generated) |
| Build output | `dist/` | no (generated) |
| Presets | `user-presets/<layer_type>/` | yes |

Rules:
- Never put images, `_*.svg`, `_*.mjs`, or `tmp-*` files in the repo root.
- Never create a worktree outside `.claude/worktrees/` (no `vectura-worktrees/`, no sibling folders).
- Name worktrees and branches `<slug>`. Delete both when the branch merges.
- Never commit files over 1 MB without asking.

## Automatic cleanup

`scripts/repo-cleanup.js` (dry run by default; `--apply` deletes). It removes:
- Worktrees under `.claude/worktrees/` whose branch is merged (ancestor of `origin/main`, or the head of a merged PR) when the tree is clean, unlocked, not the current directory, and has no live session.
- Local branches that are merged and not checked out.
- Scratch dirs (`.scratch`, `tmp-*`, `test-results`, `playwright-report`, `coverage`, `.playwright-mcp`, `.x_test`) untouched for 7 days.

It only reports (never deletes) dirty, locked, unmerged, or out-of-place worktrees and stray root files.

Triggers:
- `post-merge` git hook (after local merge or pull). Installed by `npm run hooks:install`, which `npm install` runs automatically.
- `SessionStart` hook in `.claude/settings.json`.
- Manual: `npm run cleanup` / `npm run cleanup:apply`.

GitHub-side squash merges fire no local hook. The next pull or session start catches them.
