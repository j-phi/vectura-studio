# Wave 3 lane: fills-b (Tone from fill colour, Flow, Triangles, Honeycomb, Dashes, Layered flow hatch)

## Built
- Tone from fill colour (`Vectura.FillsB`, `src/core/fills/fills-b.js`): a Paint Bucket switch on every spacing-driven fill (hatch family, wave, dots, radial, spiral, meander, triaxial, polygonal, scribble, voronoi and the new fills). Spacing follows the shape grey: black keeps the Density spacing, grey widens it linearly up to 10x, a grey at or above 0.95 leaves the shape empty (a note names Shape grey). Implementation re-runs the normal generator with a smaller density, so existing fills need no change. With the switch off nothing runs: output is byte-identical (18 fill/shape hashes pinned in the test). There is no per-shape colour in the document yet, so the grey is a record field (`toneGrey` slider, or a `toneColor` hex on the record). Black is 0.
- New shape fills in the Paint Bucket variant list: Flow lines, Triangles, Honeycomb, Dashes, Layered flow hatch.
  - Dashes: parallel rows cut into dashes. Dash length, Dash gap, Dash stagger (shifts each row by a fraction of the period). Budgeted (60 000 dashes); the note names Density.
  - Honeycomb: pointy-top hexagon lattice as zigzag rows plus short verticals, so every wall is drawn once and rows are long strokes. Angle rotates it. Cell size follows Density.
  - Triangles: gap 0 = three line families 60 degrees apart. Triangle gap > 0 = separate closed triangle outlines shrunk about their centroids.
  - Flow lines: evenly spaced streamlines (Jobard-Lefer, RK2) of a seeded noise angle field around the base Angle. Flow scale, Flow swing (degrees), Flow seed. Line and point budgets raise the spacing and name Density.
  - Layered flow hatch: 1 to 4 layers on the same local flow. Each layer has a tone threshold, an angle offset from the local flow, and a pen slot (0 = the fill pen, N = Nth pen; written as `meta.penId`). A layer draws only where the tone (1 minus shape grey, times the painted density map if the layer has one) reaches its threshold. So darker shapes, or painted-dark areas, get more layers.
- Shared fill panel and record: parameters come from one table, `src/config/fills-b.js` (record key, panel key, default), same pattern as wave 2.

## Files touched
New: `src/config/fills-b.js`, `src/core/fills/fills-b.js`, `tests/unit/fills-b.test.js`, `docs/punchlist-w3/fills-b.md`, `docs/punchlist-w3/shots/fills-b-*.png`.
Shared (small, wrapped in `w3-fills-b` comments): `index.html` (2 script tags), `src/core/algorithms/pattern.js` (one dispatch hook before the w2 hook), `src/core/paint-bucket-ops.js` (record fields; Expand fill keeps a per-path `meta.penId`), `src/render/renderer.js` (retarget map), `src/ui/fill-control-surface.js` (type options, controls, `bucketOnly` filter), `src/ui/ui-fill-panel.js` (FILL_CAPS for the new types and the tone flag), `src/ui/panels/paint-bucket-panel.js` (defaults and record-to-params).

## CHANGELOG lines
- Added Tone from fill colour to the Paint Bucket: line spacing follows each shape's grey (up to 10x wider for light shapes; very light shapes stay empty).
- Added Flow lines, Triangles, Honeycomb and Dashes as Paint Bucket fills.
- Added Layered flow hatch: up to four hatch layers that follow the local flow, each with its own tone threshold, angle offset and pen.

## README lines
- Paint Bucket: Tone from fill colour, Flow lines, Triangles, Honeycomb, Dashes and Layered flow hatch fills.

## Help guide text
"Tone from fill colour: set it to On, then set Shape grey (0 is black). Lighter shapes get wider spacing, up to 10x; a very light shape stays empty. Layered flow hatch: choose Layers (1 to 4). Each layer draws only where the tone reaches its threshold. Angle offset turns the layer against the local flow. Layer pen 0 uses the fill pen; 1 and up pick that pen from the Pens list."

## Shortcuts
None.

## Known gaps
- Shapes have no fill colour of their own in the document, so the grey is a Paint Bucket setting (`Shape grey`, or `toneColor` on the record). It does not read colour from the layer, a swatch or an imported SVG fill.
- Tone does not apply to fills with their own size knob (Maze, Truchet, Weave, L-System, Spirograph, Flow field, Halftone, Stripes, Contour, Pattern tile). The switch is hidden for them.
- Layered flow hatch follows its own noise flow (Flow scale, swing, seed) and the host layer's painted density map. It does not yet follow a guide layer's curves or the painted angle map (Guided fill does).
- Layer pen is a slot number (0 = same), not a dropdown, like the index-contour pen.
- Paint Bucket only; the Type fill tab, Pattern Designer and Rainfall do not offer the new fills or tone.
- No variant icons for the five new types (the grid shows the label tooltip); `src/ui/icons.js` is a shared hub file and was not touched.
- The honeycomb and triangle lattices are anchored on the shape box centre, not a global grid (fills-a owns the shared lattice).
- The Paint Bucket variant grid was not visible in the scripted run (the panel was driven through its DOM and a real canvas pour); the controls list and the pour were verified, not a framed screenshot of the panel.

## PRH hardening ideas
- Read the grey from a real shape fill colour once documents carry one; per-shape tone then needs no setting.
- Move Flow lines tracing to the preview scheduler for very large regions.
- A Pen dropdown for the layer pens.
