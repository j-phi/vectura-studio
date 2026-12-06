# Run log: w5 param tooltips (Team B)

Goal: every user-facing param of every algorithm has an info tooltip; non-obvious params get an accurate before/after illustration rendered by the real algorithm.

## Findings (scout)
- Info affordance exists: `.info-btn[data-info=key]`, rendered only when a control def has `infoKey` (many renderers in algo-config-panel.js, noise-rack-panel.js, ui-petal-designer.js).
- Copy table: `INFO` in src/ui/modals/info-modals.js (~590 entries). Hover = text teaser (UI.overlays.Tooltip); click/tap = modal + `buildPreviewPair` (src/ui/ui.js), which already renders the real algorithm at two values (lazy).
- Control defs: CONTROL_DEFS in src/ui/controls-registry.js; noise defs in src/ui/panels/control-defs-data.js. Roster helper: tests/helpers/control-sweep-roster.js.

## Plan / phases
1. [ ] Infra (Sonnet): per-algorithm copy files src/config/param-info/<algo>.js, derived infoKey for every def, `illustrate` + `preview` spec, hover tooltip shows illustration, coverage script + RED test.
2. [ ] Writers (Sonnet batches, disjoint per-algo files).
3. [ ] QA: spot-check 15, live verify via Playwright, screenshots docs/runs/w5-shots/teamB-*.png.
4. [ ] Docs: README/CHANGELOG/plans.md/help.

## Phase 1 done (team B infra)
Param-info system landed: src/config/param-info/*.js (one file per algorithm), merged into InfoModals.INFO; Vectura.UI.resolveInfoKey/infoButtonHtml; illustrated hover tooltip; npm run param-info:coverage. Writers: edit only your own file; check with npm run param-info:coverage -- --algo <type>.
