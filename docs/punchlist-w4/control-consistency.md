# Control consistency (punchlist w4)

Branch `fix/control-consistency`. User request: "improve the marbling ui to make it consistent with the rest. Rotations should use the dial controller etc. review all parameter controls across all algos to ensure consistency".

## The standard controls

The Algorithm Configuration panel (`src/ui/panels/algo-config-panel.js`) renders every `CONTROL_DEFS` entry (`src/ui/controls-registry.js`) through shared components. Each kind of parameter has one component:

| Parameter kind | Def | Component | DOM marker |
|---|---|---|---|
| Bounded number | `type: 'range'` | `UI.Slider` (slider, fill, editable value box) | `.slider-row` + `input.slider-val` |
| Angle or rotation in degrees | `type: 'angle'`, or `type: 'range'` with `displayUnit: '°'` | `UI.DialSlider` (dial, slider and value box) | `.mp-dial[data-dial-param]` |
| Min/max pair | `type: 'rangeDual'` | shared dual-thumb control | `.dual-range` |
| Boolean | `type: 'checkbox'` | `UI.SwToggle` | `.sw-toggle[role=switch]` |
| Enum | `type: 'select'` | the panel select (or a gallery for presets) | `select` |
| Colour | `type: 'color'` / `'colorModal'` | colour pill / pen modal | |
| Seed | `range` or the dice button | `UI.Slider` + dice | |
| Section header | `type: 'section'` | `.control-section` (collapsible variant) | |
| Card actions (reorder, delete) | | `vx-icon-btn` glyph buttons (`Vectura.Icons.layer`) | `.vx-icon-btn` |

Which parameters get the dial is now one shared rule, `UI.DialSlider.modeForDef(def, displayConfig)`:

- `angle` defs and degree `range` defs get a dial.
- Full-circle spans get the compass dial (0 at the top, clockwise).
- Spans wider than one turn (a ±720 twist or spin) get a multi-turn compass dial. Dragging round the dial keeps counting through whole turns, and the slider covers the full span.
- Spans of 180 or less get the Mirror-style range gauge.
- Degree values use one unit, `°`.

The algorithm panel, the card dials and the Marbling gesture editor all call this rule. The guard tests call it too.

## Marbling

The Gestures editor (`src/ui/panels/w2-gen-c-panels.js`) used raw number boxes for every field and text buttons (↑ ↓ ×) on each card. It now uses the panel's own components:

- Number fields (X, Y, Radius, Rings, Pull, Falloff, Tine Spacing, Tines) are `UI.Slider` rows with a label, a slider and a value box. The value box shows the unit (mm).
- Angle fields (Rake and Comb Direction, Swirl Twist) are `UI.DialSlider` rows. Swirl Twist spans ±720°, so it uses the multi-turn compass dial.
- Move up, move down and delete are `vx-icon-btn` glyph buttons (chevron up, chevron down, trash) with labels. On touch they are 44 px.
- The card frame matches the Noise rack card. The Add Gesture select and buttons use the panel's select and action-button styles.
- A drag previews (one history entry per drag). The release commits. The gesture list format and values are unchanged.

## Audit

Method: every algorithm with `CONTROL_DEFS` and `ALGO_DEFAULTS` (46 algorithms, 1593 parameter defs) was classified from the registry. Then a layer of each type was added and its panel was built, as `tests/e2e/preset-pick-dev-mode.spec.js` does, and the rendered widgets were classified. Each parameter was checked for: angle not on the dial, hand-rolled widget, inconsistent unit or label, boolean not a toggle, missing value box.

Counts: 1593 parameter defs in 46 algorithms checked in the registry, and every rendered panel checked in the browser and in jsdom. 34 registry defs fixed (42 panel instances, because the fill defs repeat on 5 algorithms), plus the Marbling gesture editor (19 fields, 3 card buttons, the add row). 5 mismatches deferred. 28 angle-like names are not angles and are exempt with a reason.

| Algorithm | Control | Problem | Fix or deferred |
|---|---|---|---|
| Marbling | Gesture X, Y, Radius, Rings, Pull, Falloff, Tine Spacing, Tines | Raw number boxes, no slider, unit only in the label | Fixed: `UI.Slider` rows with a value box (unit in the box) |
| Marbling | Rake and Comb Direction (±180°) | Raw number box, unit `deg` | Fixed: compass `UI.DialSlider`, unit `°` |
| Marbling | Swirl Twist (±720°) | Raw number box, unit `deg` | Fixed: multi-turn compass dial |
| Marbling | Card move up, move down, delete | Text buttons (↑ ↓ ×) | Fixed: `vx-icon-btn` chevron and trash glyphs, 44 px on touch |
| Marbling | Gesture type, Add, Undo Last Gesture, card frame | Hand-sized select and buttons | Fixed: panel select and action-button styles, Noise-rack card frame |
| Marbling | Rotation (Composition) | None (already a dial) | - |
| Plants & L-Systems | Rotation, Angle Adjust, Angle Jitter, Wind Bend, Gravity | Unit `deg`, so no dial | Fixed: unit `°`; Rotation is a compass dial, the others range gauges |
| Wave Interference | Phase (sources 1-12) | Unit `deg`, no dial | Fixed: unit `°`, compass dial |
| Cellular Mosaic | Direction, Stretch Angle, Hatch Angle, Hatch Angle Jitter | Unit `deg`, no dial | Fixed: unit `°`, dial |
| Differential Growth | Anisotropy Angle | Unit `deg`, no dial | Fixed: unit `°`, range gauge |
| Reaction Diffusion | Gradient Angle, Anisotropy Angle | Unit `deg`, no dial | Fixed: unit `°`, dial |
| Noise Torus | Tilt (X), Turn (Y), Roll (Z) | Unit `deg`, no dial | Fixed: unit `°`, compass dial |
| Lissajous | Phase (0-6.28 rad) | Angle in radians on a plain slider | Fixed: compass dial in degrees (display mapping only; the stored value stays in radians) |
| Rings | Knot Size, V-Mark Spread | Degree values with no unit, no dial | Fixed: unit `°`, range gauge |
| Shape Pack | Rotation Step | Degree value with no unit, no dial | Fixed: unit `°`, range gauge |
| SVG Distort, Rainfall, Halftone, Text, Spiralizer (fill) | Poly Rotation Step, L-System Angle Variance | Degree values with no unit, no dial | Fixed in the shared fill defs (`ui-fill-panel.js`): unit `°`, range gauge |
| Halftone | Offset Amount (±720°) | Rotation on a plain slider (a dial wrapped at 360) | Fixed: multi-turn compass dial |
| Wavetable | Fan Sweep (20-360°) | Angular extent on a plain slider | Deferred: an extent is not a direction; needs an arc-extent dial design |
| Scale Tessellation | Fan Sweep (40-360°) | Same | Deferred: same |
| Radial Rays | Sweep (10-360°) | Same | Deferred: same |
| SVG Distort, Rainfall, Halftone, Text, Spiralizer (fill) | Invert | On/off boolean as a select | Deferred: values are the strings `on`/`off`; a toggle needs a value-mapped toggle in the panel, Randomize and the variant strip |
| Pattern | Pattern Designer density, sensitivity, margins, per-fill angle, amplitude, dot size | Raw number boxes (one is an angle) | Deferred: the designer is a bespoke editor; moving it to shared sliders and dials is a redesign |
| Harmonograph, Pendula | Plot start/end, scrub | Bare range inputs | Exempt: virtual-plotter transport, not parameters |
| Text | XY pad max-offset slider | Bare range input | Exempt: part of the shared 2D pad widget |
| Shape Pack (and other `rangeDual`) | Min/max pair | Bare range inputs | Exempt: the shared dual-thumb control |
| All other algorithms | Every other control | None found | - |

Not angles (exempt with reasons in the fixture): turn and count controls (Twist (Turns), Twists, Turns, Rotations), Hz rates (Paper Rotation), percentages (Tip Rotate, Level Spread, Angle Jitter on Radial Rays), fractions and bias factors (Phase Shift, Turn Bias), Hyphae Wiggle (radian jitter strength), Conformal Spiral Twist (a map exponent), direction selects, and the Topoform light pad.

## Guard tests

- `tests/unit/control-consistency-registry.test.js`: every angle-like def in `CONTROL_DEFS` resolves to the dial through `UI.DialSlider.modeForDef`. No def uses `deg` or `rad` as a unit. The Marbling gesture angle fields resolve to the dial. Each exemption names a real parameter.
- `tests/integration/control-consistency-panels.test.js`: for every algorithm, the rendered panel has a dial for every visible angle, and no raw number box, bare range input or bare checkbox. The Marbling cards use sliders with value boxes, dials and icon buttons. A dial or slider edit commits one undoable history entry.
- Exemptions, each with a reason: `tests/fixtures/control-consistency-exemptions.json`.

## Output

Only the UI changed. Keys, stored values and drawing output are the same. The lissajous Phase dial shows degrees, but the stored value stays in radians (display mapping 0..360° to 0..6.28). Golden and visual tests are unchanged.
