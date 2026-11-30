# Wave 1 lane scene3d: pass stack and style presets

## What was built
- `src/core/scene3d/passes.js` (`Vectura.Scene3D.Passes`): an ordered list of passes. A pass is one line family of the composed ink (Fill, Outline, Creases & interior, Cast shadow, Ground) plus pen (or "As drawn"), tone mask (All / Light / Shadow / Tone band), visibility (Visible / Hidden only, dashed / Both) and an eye (bypass).
- The stack is not a compose input. `Engine._composeSceneGroupInk` strips `params.passes` from the assembled scene (so the compose key and memo ignore it) and assembles the drawn ink from the composed paths afterwards (`Engine._assembleScenePasses`). Pen, order, eye, mask and Hidden-vs-Both edits never run the compose or rebuild the tone sampler.
- Backward compatibility: `params.passes` is additive (no SCENE_VERSION bump). A scene without it is untouched (same array by reference); the panel shows the equivalent default stack and writes it only on the first edit. A stack that changes nothing returns the compose output by reference.
- Panel: "Passes" section (scene groups) in `src/ui/panels/scene3d-passes.js`, with a Style menu above the list (As drawn, Etching, Blueprint, Clean outline, Light and shadow, Shadows only), add / duplicate / delete, drag or Arrow-key reorder, eye. Every edit is one undo step; choosing a style replaces the stack in one step.
- Tone masks sample a depth-tested raster of the front faces' diffuse intensity (`Regions.combinedIntensity`), built once per compose key and cached on the group.

## Files touched
New: `src/core/scene3d/passes.js`, `src/ui/panels/scene3d-passes.js`, `tests/unit/scene3d-passes.test.js`, `tests/integration/scene3d-passes-panel.test.js`.
Shared (small, additive): `src/core/engine.js` (hook, `_assembleScenePasses`), `src/render/renderer.js` (spin ring stands down when a stack changes the ink; pass signature in `_spinStyleSig`), `src/ui/panels/scene3d-panel.js` (Passes section mount), `src/ui/skin/components.css` (w1-scene3d block at the end), `index.html` (two script tags), `tests/helpers/runtime-profiles.js` (SCENE3D_FILES).

## CHANGELOG lines
- Scene 3D: a Passes section stacks the scene's line families (fill, outline, creases, cast shadow, ground) as ordered passes, each with its own pen, a tone mask (light, shadow or a tone band) and a visibility mode (visible, hidden only dashed, both). Add, duplicate, delete, drag to reorder, and bypass with the eye.
- Scene 3D: a Style menu above the pass list loads saved stacks (Etching, Blueprint, Clean outline, Light and shadow, Shadows only); one undo step.
- Changing a pass's pen, order or eye never recomputes the scene. Saved files open unchanged; `passes` is an additive field.

## README lines
- Scene 3D passes: pen per line family, tone masks, hidden-line pass, style presets.

## Help-guide text
"Passes: the scene draws its line families (fill, outline, creases and interior, cast shadow, ground) from top to bottom. Give each pass its own pen, limit it to light, shadow or a tone band, show hidden lines dashed, drag to reorder, or use the eye to bypass. Pick a Style to load a ready-made stack. Deleting a pass removes that family from the drawing; use the eye to hide it for now."
Shortcut: on a focused pass grip, Arrow Up / Arrow Down moves the pass.

## Known gaps / decisions
- Showing hidden lines needs the compose to emit them: the first time any pass uses Hidden only / Both in a scene that does not already emit hidden lines (no x-ray, no scene Dash), the scene composes once more; afterwards every edit reuses the cache. Such a scene is not Level S (hidden lines already disable it), so dragging uses the pose tiers, as any hidden-dash scene does today (Blueprint).
- The spin ring is not used while a stack changes the ink (ring rasters are raw ink).
- Tone masks use the faceted diffuse tone (mesh face normals, no shadow-receive, no tone shaping), cut at the nearest point to a tone change; one-point fragments are dropped; a split path loses its curve anchors (`meta.anchors`).
- Families are by role. Splitting a fill into primary / crossing hatch layers (MarkSet `runFamily`) needs generator tagging: left for wave 2 with level hatching.
- A hidden-only pass in a scene with per-object x-ray shows only what the scene already emits for those objects.
- Style presets live in code (`Passes.PRESETS`), not in `user-presets/`; the pens they pick are document pen slots 1 and 2 (wrapping), "As drawn" when only one pen exists.
- `npm run test:feedback`: 79 vitest tests pass; its Playwright e2e step (`tests/e2e/feedback.spec.js`) fails to launch a browser in the Mac VM sandbox (browserType.launch closed), not a test failure.

## PRH hardening ideas
- Tag fill paths with their hatch layer so passes can split primary / crossing.
- Per-vertex tone for smooth shapes (interpolated normals) to smooth mask boundaries.
