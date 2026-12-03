# Wave 3 - presentation lane (Mockup studio, minimal version)

## Built
- View > Mockup Studio opens a dialog. The drawing is rasterised once (the plotter SVG, drawn on the page colour, 1800 px long side) and placed on a scene.
- Five scenes: framed print (bevelled frame, mat, inner shadow, glass glare), loose paper with curl (drawn in 2 px strips with a bow, slope shading and a longer shadow where it lifts), stretched canvas (side faces, weave), acrylic panel (two shadow planes, lit edges, standoff pins, glare), book cover (page block, spine crease; the drawing is cover-cropped).
- Four backdrops: plain wall, plaster wall, studio sweep, wood table. Mat colour (framed only), wall colour (not on wood) and paper curl (loose paper only) show only when they apply.
- Draggable key light: drag the sun over the preview (pointer events: mouse, pen, touch) or use the arrow keys (Shift = bigger step). Shadow direction and length, frame bevel sides, edge highlights, paper shading and glare all follow it.
- Export PNG renders the same scene at 2400 x 1600 and downloads `vectura-mockup-<scene>.png`.
- Self-contained canvas 2D renderer (`Vectura.MockupRender`). It takes any 2D context, so unit tests use a recording stub. It does not use Scene3D camera or light code (a 2D scene needs neither; no Scene3D file is touched).

## Files touched
New: `src/config/mockup.js`, `src/core/mockup-render.js`, `src/ui/panels/presentation-mockup.js`, `tests/unit/presentation/mockup-render.test.js`, `tests/integration/presentation-mockup.test.js`, `tests/e2e/presentation-mockup.spec.js`, `docs/punchlist-w3/shots/presentation-*.png`.
Shared (small, additive, `w3-presentation` blocks): `index.html` (View menu item, 3 script tags), `src/main.js` (init line), `src/ui/skin/components.css` (end block).

## CHANGELOG
- Added Mockup Studio (View menu): place the drawing on a framed print, loose paper with curl, stretched canvas, acrylic panel or book cover, over four backdrops, with mat and wall colour, a draggable key light and PNG export.

## README
- Mockup studio: preview the drawing on five simple scenes with a draggable key light, then export a PNG. Drawn live in a canvas 2D renderer; nothing is saved in the `.vectura` file.

## Help guide
- Open View > Mockup Studio. Pick a scene and a backdrop. Drag the sun over the picture to move the key light. Change the mat colour (framed print), wall colour or paper curl. Press Export PNG to save the image. Esc closes the studio.

## Known gaps
- Mockup settings (scene, light, colours) are not saved in the `.vectura` file and reset each session.
- The texture is the plotter SVG on the page colour: paper texture and special-ink glow are not shown. Fills are as exported.
- Scenes are flat 2D with faked depth (no perspective camera, no real 3D). Paper curl is a single bow along the width.
- Acrylic is subtle on light drawings (the slab is mostly edges and glare).
- The texture is built when the dialog opens; edits to the drawing while it is open need a close and reopen.
- No custom wall/backdrop images, no multiple lights, no WebGL.
- JSDOM tests cover layout, shadow maths, calls and wiring; pixels are verified by the Playwright spec and the live screenshots.

## PRH ideas
- Reuse the Scene3D camera for a true perspective paper curl; save mockup settings in the project file; refresh the texture on document change; a batch export of all five scenes.
