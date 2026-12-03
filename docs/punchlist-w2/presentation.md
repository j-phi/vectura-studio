# Wave 2 - presentation lane

## Built
- Snapshot sequence (View > Snapshot Sequence): a strip over the bottom of the canvas. Capture stores the whole document (the engine's `.vectura` state) with a small thumbnail; cards reorder by pointer drag (mouse, pen, finger), Move earlier/later buttons or Alt+Arrow, rename by double-click, long-press or the pencil button, delete with the x, and each card carries the seconds to the next one (the last card's value is the Loop closing segment).
- Playback: every numeric value of a layer present in both frames (matched by layer id) and the page colour (and paper colour) interpolate; strings, booleans, selects, seeds/ids, layer lists, pens and sheet size switch at the midpoint. Easing (linear, ease in/out/in-out, cubic in/out), Loop (last to first). Stop, Esc, or the end of a pass restores the user's document exactly; the canvas and panels are locked while it plays; saving during playback writes the user's document.
- Export: File > Export Snapshot Sequence as Animated SVG (and an Export SVG button in the strip). `AnimatedSvg.buildSequence` renders the sequence as a looping flipbook (8 fps, at most 96 frames, 60000 paths; over the limits the message says what to shorten, never a silent result).
- Storage: optional top-level `presentation` field in the `.vectura` file (`{ version, easing, loop, snapshots: [{ id, name, durationMs, thumb?, state }] }`), validated on open. Files without it open unchanged and re-save without the field. New Canvas clears the sequence.
- Command palette: both menu items are harvested automatically (no registration code).

## Files touched
New: src/core/snapshot-sequence.js, src/config/presentation.js, src/ui/panels/presentation-controller.js, src/ui/panels/presentation-panel.js, tests/unit/presentation/snapshot-sequence.test.js, tests/integration/presentation-sequence.test.js.
Shared (small, additive, `w2-presentation` blocks): index.html (4 script tags, View and File menu items), src/main.js (init call), src/app/app.js (newCanvas: 2 one-line hooks), src/ui/ui-file-io.js (save/open hooks), src/ui/export-animated-svg.js (buildSequence), src/ui/skin/components.css (end block), tests/unit/export-animated-svg.test.js.

## CHANGELOG
- Added a Snapshot Sequence strip (View menu): capture document snapshots, reorder, rename, play them with interpolation, loop, and export the sequence as an animated SVG.

## README
- Snapshot sequences: capture whole-document frames, play between them (numbers and page colour blend), export as a looping animated SVG. Saved inside the `.vectura` file.

## Help guide
- Open View > Snapshot Sequence. Change the document, press Capture, change it again, capture again, then Play. Set the seconds between cards, the easing and Loop. Stop (or Esc) puts your document back exactly as it was. Export SVG makes a looping animated SVG you can share.
- Shortcuts: Esc or Space stops playback; Alt+Left/Right on a focused card moves it.

## Known gaps
- Review fixes: any key ending in "seed" switches at the midpoint; integer-step range controls (from the control registry) blend then round, select controls switch; margin, stroke width and precision count as heavy keys; export allows fps below 1 (toast says "one frame every N seconds"); export locks the canvas/panes and keys, and a document replace cancels it without restoring the old document. Integer params of a layer type with no registry entry still blend as fractions.
- Layers present in only one frame do not fade: they appear or vanish at the midpoint. Pens, sheet size and text/select values switch at the midpoint.
- Each playback frame rebuilds the document, so heavy documents play below 30 fps (frames are dropped by time, never slowed). Frames whose pens or sheet differ take the slower full restore path.
- Thumbnails are the canvas at capture time (including selection handles); about 3 KB each, up to 24 snapshots.
- The Animated SVG sequence is a flipbook at 8 fps, not a morph; colours are the pen colours of each frame.
- Pointer drag reorder is verified in the browser run only (JSDOM has no layout); the unit/integration tests cover the move path and the buttons.
- Autosave recovery taken mid-playback would store a frame (the manual save path is guarded).

## PRH ideas
- Fuzz `normalizeSequence` with huge thumbs, 1e9 durations, cyclic or deep state; export with 24 snapshots of 60 s each (frame cap message); delete or load a file while playing.
