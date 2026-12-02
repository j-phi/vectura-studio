# Wave 2 - workflow lane

## Built
- **Empty-canvas onboarding** (`src/ui/shell/canvas-onboarding.js`, copy in `src/config/onboarding.js`): an empty sheet shows Draw, Write and Import. Choosing a drawing tool collapses the card to a pill spelling out that tool's gesture, built from `Vectura.HINTS` so it matches the status bar (mouse or touch wording, pen and scissor mode aware). Hidden over the Start Page, during the guided tour, and as soon as the sheet has a layer.
- **Freehand pen mode** (`src/core/freehand-cleanup.js`, `src/ui/shell/freehand-tool.js`, defaults in `src/config/freehand.js`): new "Freehand" sub-tool in the Pen group. Raw pointer samples are de-duplicated, simplified (Douglas-Peucker) and fitted to cubic beziers (Schneider). A stroke that ends near its start auto-closes with a tangent-continuous seam. Smoothing (0 to 100%) and Auto-close sit in a strip over the canvas; all distances are screen-space so zoom does not change the feel. A live preview overlay shows the cleaned curve while drawing. The result goes through the existing pen completion path, so it is a normal editable pen path with undo.
- **Parametric shapes** (`src/core/algorithms/curve-shape.js`, `src/config/parametric-shapes.js`, `src/ui/shell/shape-flyout.js`): Star, Heart, Spiral, Spirograph, Lissajous and Rose sit after rect, oval, line and polygon in the Shape flyout. Drag a box and an algorithm layer appears sized to it; every parameter stays editable in the layer controls. Star, Heart and Rose are the new Curve Shape generator (star is exact straight edges, heart and rose are sampled and fitted to beziers by Curves). Spiral, Spirograph and Lissajous reuse the existing generators with clean starting parameters.
- **JSON path import** (`src/core/json-path-import.js`, `src/ui/shell/path-file-import.js`, limits in `src/config/json-path-import.js`, `docs/json-path-format.md`): File > Import now reads `.json` as well as `.svg`. One shape layer per JSON layer, all offset together so the drawing (or its declared width x height box) is centered. One-point paths are pen taps. Errors name the layer, path and point; budgets (200,000 paths, 2,000,000 points) name their limit.
- **File link with auto-reload** (`src/core/file-link.js`, `src/ui/shell/file-link.js`, `src/config/file-link.js`): File > Link File... links a .svg or JSON path file. With the File System Access API the file is polled (lastModified + size every 400 ms) and reloaded in place, measured under 1 s in the e2e. A reload swaps only layer geometry, so pen, color, stroke width, position, scale, rotation, effects, name and visibility stay. A version that does not parse keeps the last good geometry and the chip says why. Without the API the chip says so and Reload re-reads a re-picked file.

## Files touched
New: `src/config/{onboarding,freehand,parametric-shapes,json-path-import,file-link}.js`, `src/core/{freehand-cleanup,json-path-import,file-link}.js`, `src/core/algorithms/curve-shape.js`, `src/ui/shell/{canvas-onboarding,freehand-tool,shape-flyout,path-file-import,file-link}.js`, `user-presets/curveShape/` (4 presets + .gitkeep), `docs/json-path-format.md`, tests: `tests/unit/{canvas-onboarding,freehand-cleanup,curve-shape,json-path-import,file-link}.test.js`, `tests/integration/{shape-flyout,json-path-import-ui,file-link}.test.js`, `tests/e2e/{canvas-onboarding,freehand-tool,shape-flyout,json-path-import,file-link}.spec.js`.
Shared (small, additive, each in `w2-workflow` comment blocks where the format allows): `index.html` (script tags, File menu "Link File...", "Import SVG or JSON..." label, picker accepts .json), `src/ui/skin/components.css` (one w2-workflow block at the end), `src/ui/ui-petal-designer.js` (toolbar defs: pen-freehand, six shape-* tools, shape group list), `src/ui/icons.js` (7 tool icons, curveShape layer icon), `src/config/hints.js` (pen-freehand, shape-* hints), `src/config/tool-drawer.js` (7 entries), `src/config/defaults.js` (curveShape defaults), `src/ui/controls-registry.js` (curveShape controls, preset system list), `src/config/descriptions.js`, `src/config/start-page-picks.js`, `src/config/preset-name-heuristics.js`, `src/config/user-presets.js` (REGENERATE with `npm run user-presets:bundle` after merging). Updated rosters: `tests/integration/morph-all-algorithms.test.js`, `tests/integration/preset-corpus-fields-and-terrain.test.js`. Not touched: `src/render/renderer.js`, `src/ui/shell/toolbar.js`, `src/ui/ui-file-io.js` (the new modules wrap `ui.setActiveTool`, `renderer.onAlgoDrawComplete` and `ui.importSvgFile` at runtime).

## CHANGELOG lines
- Added an empty-canvas starting card (Draw, Write, Import) and a gesture pill for the chosen tool.
- Added a Freehand pen mode that simplifies and smooths strokes into beziers, with Smoothing and Auto-close.
- Added Star, Heart, Spiral, Spirograph, Lissajous and Rose to the Shape tool flyout, and a Curve Shape generator.
- File > Import reads JSON path files (format in docs/json-path-format.md); one-point paths are pen taps.
- Added File > Link File: a linked SVG or JSON file reloads when it changes, keeping the layers' own settings.

## README lines
- Freehand pen mode: raw strokes are simplified and fitted to beziers (Smoothing, Auto-close).
- Shape tool: rectangle, oval, line, polygon, star, heart, spiral, spirograph, Lissajous, rose; the parametric ones stay editable as layers.
- JSON path import and linked files that auto-reload (File System Access API; Reload button elsewhere).

## Help guide text
- Start: on an empty sheet pick Draw, Write or Import; the pill under the sheet tells you the gesture for the tool you chose.
- Freehand: draw with the Pen group's Freehand mode. Smoothing 0 follows your hand closely; 100% uses the fewest curves. End a stroke near its start to close the shape (turn Auto-close off to keep it open).
- Shapes: hold the Shape button and pick Star, Heart, Spiral, Spirograph, Lissajous or Rose, then drag a box. Edit its parameters in the layer controls.
- Link File: File > Link File..., pick an .svg or .json path file. Save the file in your other tool and Vectura updates within a second; pen, color, stroke width and position stay yours. If a save is unreadable the last good version stays and the chip explains. In browsers that cannot watch files, press Reload after saving.
- No new keyboard shortcuts.

## Known gaps
- Freehand: no pressure or velocity handling, no live "Smoothing" re-fit of an already committed stroke (undo and redraw, or edit anchors).
- The Freehand and Shape sub-tools have no keyboard shortcuts; they are reachable from the flyouts and the tool drawer.
- Spiral, Spirograph and Lissajous are the existing generators (their own control sets, Noise Rack and clip to the page margins like any algorithm layer); a drag box inside the page margin is clipped.
- Linked files: the handle is not persisted, so a reload of the page unlinks; a link is not saved in the .vectura file. SVG groups reload by name then position, so a heavily restructured SVG can swap which layer gets which group. Only the geometry reloads: a stroke color or width changed in the file after linking does not override Vectura's pen.
- Link watching was verified in Chromium against a real origin-private-file-system handle; Firefox and Safari take the Reload path (not exercised here).
- JSON import: straight segments only (no bezier fields), no drag-and-drop route yet (File > Import only).
- Imported colors map to a document pen of the same color if there is one; otherwise the layer is unassigned from its pen and keeps the color.

## PRH ideas
- Persist file handles in IndexedDB so a link survives a page reload and re-requests permission.
- Fuzz the Schneider fit with degenerate strokes (all samples collinear, huge sample counts, NaN pointer coordinates).
- Add `curves` / bezier control points (`in`, `out`) to the JSON path format.

## Review fixes
- Heart outline is centered on its box (y offset sign fixed); it no longer spills at size >= 100.
- JSON import checks finiteness after unit scaling (points, width, height, strokeWidth), so 1e308 in inches is rejected with a clear error.
