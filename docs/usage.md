# Using Vectura Studio

[← Back to the README](../README.md)

1. **Pick an algorithm** in the left panel and adjust its parameters.
2. **Transform the layer** — expand `Transform & Seed` inside the Algorithm panel to adjust seed, position, scale, and rotation.
3. **Post-process** — use the Post-Processing Lab for smoothing/curves/simplify and optimization passes.
4. **Manage layers** on the right: add, reorder (drag the grip), duplicate, hide, rename (double-click), and expand into sublayers.

<details>
<summary>Layer masking workflow</summary>

Use `Mask` on a silhouette-capable parent row to clip all indented descendants with that parent's visible silhouette. Inside the mask editor, `Hide Mask Layer` keeps the parent as the clipping silhouette while removing its own artwork from view and export. Mask parents ghost-preview their masked descendants outside the silhouette while you transform them, then restore normal masking on release.

</details>

<details>
<summary>Layer Effects and Mirror workflow</summary>

Select a layer or group and open the **Effects** tab, or use the **Effect** menu: pick Ripple, Noise displace, Jitter, Twist, Taper, Clip or Mirror, then tune the card. Drag a card by its head to reorder (`Alt/Option+Up/Down` with the keyboard), toggle the eye to compare, and use the lock to protect an effect. Select several layers and choose `Effect > Mirror` to wrap them in a Mirror group. `Alt/Option`-drag an Effects row (or one effect) onto another layer or group to copy it; a plain drag moves it.

Select a child inside a group with effects to edit it normally; the group's effects stay inherited from the parent. The Mirror effect owns a Mirror Stack with per-axis show/hide, lock, delete, reorder, angle, and XY shift controls plus stack-level actions. Removing the effect preserves the layers; ungrouping removes the group's effects and shows an Undo toast.

Mirror containers from older files open as migrated groups. A container that could not convert exactly shows as a **legacy mirror** row; it keeps working and `Convert to group effect` upgrades it.

Wallpaper mirrors open in a gallery-first **Styles** mode: a grid of cards, each a canonical thumbnail icon of that symmetry. Cards cover all 17 groups (in plain language) plus curated named recipes (Op-Art Weave, Courtyard, Switchback, Brick Path, Kasbah Tile, Snowflake Lace, Trefoil, …) — click one to apply it. A **Surprise me** dice rolls a random valid group with tasteful tile parameters (Shift-click locks the lattice family). On the canvas, drag the **center puck** to move the symmetry center and the **rotate ring** to spin the whole lattice (Shift snaps).

Switch to **Build** mode for the composable picker: pick a **Lattice** (parallelogram / rectangle / rhombus / square / hexagon), a **Rotation order** (1 / 2 / 3 / 4 / 6), and a **Mirror set** (None / Straight / Glide / …). The 17 crystallographic groups (`p4m`, `p3m1`, …) are derived from that tuple — invalid combinations snap deterministically to the closest valid group, flashing the auto-changed chips with a plain-language note. ⌘← / ⌘→ cycles through every group sharing the current lattice. Enable **Show crystallographic group names** in Document Setup → History & Preferences to surface the IDs alongside the chips.

</details>

<details>
<summary>Morph Modifier workflow</summary>

Use `Insert > Morph Modifier` to add a blend container, then drop 2 or more layers into it in the Layers panel. The modifier fills the space between consecutive children with N graduated in-between rings — child A's shape progressively becoming child B's, including its **size, position, and rotation**. When two children run the **same algorithm**, the morph interpolates their *parameters* and regenerates each step (**Parameter Morph**, on by default) — a rotated and resized Polyhedron copy steps through the actual intermediate rotations and sizes (2D and 3D), and a changed setting (petal count, spin, density…) steps through its in-between values. Different algorithms or hand-drawn shapes blend geometry line-for-line instead, pairing paths spatially across the two children. Child layer order sets the morph direction; with 3+ children the chain runs sequentially (A→B→C, each pair its own segment) and **Cyclic** mode closes the loop back to A. The originals stay visible unless you turn off **Emit Sources**.

The morph also transitions **fill**: if the children carry paint-bucket fills, each in-between ring is re-filled with interpolated fill parameters (density, angle, and so on lerp between the two children when they share a fill type; a different fill type or seed switches at the midpoint). Toggle **Morph Fill** off for outline-only output. Pens stay discrete — each ring takes its nearest source child's pen.

The Morph panel exposes: **Steps** (intermediate rings per pair), **Easing** (Linear / Ease In / Ease Out / Ease In-Out / Cubic In / Cubic Out), **Sequence** (Sequential / Cyclic), **Resample Count** (common vertex count) and mode (Arc Length / Uniform Index), **Correspondence** (how start vertices align: Centroid + Angle / Nearest / Arc Length), **Parameter Morph** (same-algorithm pairs regenerate at interpolated parameters), **Multi-Path** handling when children have different path counts (Auto / Pair Paths / Index Match / Merge Centroid / Merge Longest), **Morph Fill** (on/off), **Closure**, and **Smoothing**. A live readout shows the child count and total step budget, with a warning when the point budget gets large.

Children dropped into a Morph group auto-lock (like Mirror). Morph output is plotter-ready polylines and is included in SVG export; **Expand** bakes each ring into its own shape layer.

</details>

<details>
<summary>Petalis & Petal Designer workflow</summary>

Switch to the Petalis algorithm to access the embedded inline Petal Designer panel. Use `⧉` to pop it out into a floating window or `↩` to dock it back in.

Petal shape is driven by visible inner/outer designer curves. Controls include: always-on inner/outer count + split controls, a `PETAL VISUALIZER` (`Overlay` / `Side by Side`), a `PROFILE EDITOR` with an `Inner | Outer` toggle that shows one side at a time (it auto-switches to whichever side you interact with) plus per-side profile import/export and a shared `Export Pair` button, and `Shading Stack` + `Modifier Stack` cards where each entry has its own `Petal Shape` target (`Inner`/`Outer`/`Both`). Picking a named profile thumbnail also resets that side's `Advanced` sliders to a clean baseline so the shape isn't distorted by a leftover tweak; every `Advanced` slider (Base Flare, Base Pinch, Edge Wave, Tip Sharpness, …) shapes the designer profile.

In overlay view, clicking the visible inactive silhouette selects that shape directly. Designer interactions support `Shift` to constrain, `Alt/Option` to convert/break/remove handles, `Cmd/Ctrl` for temporary direct mode, middle-drag pan, and wheel zoom-to-cursor.

</details>

<details>
<summary>Document Setup & theming</summary>

`File > Document Setup` (`Cmd/Ctrl+K`) covers: machine size, the document-level Metric/Imperial switch, optional blueprint-style dimension labels outside the canvas, margin, on-canvas crop, margin guides, the **Default paper** (Paper & Selection: a paper type or *No default (follow theme)*, its colour, and *Apply to this document*), selection-outline styling, plotter physics, optional 10mm grid overlay, and cookie preference saving with `Clear Saved Preferences`.

The theme button in the upper-right header (and the matching toggle on the Start Page) rotates **Dark, Lark, Light, System** within the active skin family. **System** (the Lucide sun-moon icon) follows the operating system's light or dark setting live and is remembered across reloads; new users start on Dark. Its tooltip and label name the current and the next state. A theme change recolours the sheet only while the document is on a plain (None) sheet in the theme's own colour and no default paper is set; an untouched Pen 1 always stays legible on the paper.

</details>

<details>
<summary>Export workflow</summary>

Export from `File > Export SVG`, which opens a large preview modal. Zoom/pan the left-side preview to inspect detail. The right side controls:

- **Optimization scope** — single layer or all layers
- **Line Sort** — nearest-neighbor print-order optimization with overlay preview
- **Line Simplify** — curve simplification with adjustable tolerance
- **Remove Hidden Geometry** — physically trims masked/frame-hidden geometry (on by default)
- **Export Stroke Override** — off by default, so the export honors each pen's configured width; turn on to surface the global Stroke (mm) slider and apply a single uniform width across the whole document
- **Export Optimized** — bundles the active optimization passes into the exported SVG

Click `Export SVG` to download.

</details>

<details>
<summary>Keyboard shortcuts</summary>

| Action | Shortcut |
|---|---|
| **Tools** | |
| Selection tool | `V` |
| Lasso | `Q` |
| Direct selection | `A` |
| Hand / pan | `Space` |
| Pen tool | `P` |
| Fill | `F` |
| Erase fill | `Shift+F` |
| Add anchor | `+` |
| Delete anchor | `-` |
| Convert anchor | `Shift+C` |
| Rectangle | `M` |
| Oval | `L` |
| Line | `U` |
| Polygon | `Y` |
| Scissor | `C` |
| **Canvas** | |
| Pan | `Shift + Drag` |
| Zoom | `Mouse Wheel` |
| Touch pan | Two-finger drag |
| Touch zoom | Pinch |
| **Layers** | |
| Select all drawable layers | `Cmd/Ctrl+A` |
| Shift-click range | Range select |
| `Cmd/Ctrl`-click | Toggle select |
| Drag marquee | Marquee select |
| Duplicate selection | `Cmd/Ctrl+D` |
| Duplicate by dragging | `Alt-drag` |
| Copy / cut / paste layers | `Cmd/Ctrl+C`, `Cmd/Ctrl+X`, `Cmd/Ctrl+V` |
| Delete selection | `Delete` / `Backspace` |
| Nudge | `Arrow keys` |
| Nudge large | `Shift + Arrow keys` |
| Expand layer | `Cmd/Ctrl+E` |
| Group layers | `Cmd/Ctrl+G` |
| Ungroup | `Cmd/Ctrl+Shift+G` |
| Rename layer | Double-click layer name (touch: double-tap) |
| Make clipping mask | `Shift + Drag` layer onto another in the layers panel |
| **Effects** | |
| Apply last effect | `Shift+Alt/Option+E` |
| Move focused effect up / down | `Alt/Option+Up` / `Alt/Option+Down` |
| Delete focused effect | `Delete` / `Backspace` |
| Copy effects to another layer | `Alt/Option-drag` the effects row or one effect onto a layer or group |
| Open the menu for the focused row or card | `Shift+F10` (or the Menu key) |
| **Editing** | |
| Help guide / shortcuts | `F1` / `?` |
| Undo | `Cmd/Ctrl+Z` |
| Redo | `Cmd/Ctrl+Shift+Z` |
| Rotate (snap) | `Shift + rotate handle` |
| Constrain shape | `Shift` while drawing |
| Draw from center | `Alt/Option` while drawing |
| Polygon sides | `Arrow Up/Down` while dragging |
| Pen: close path | Double-click near start point |
| Pen: freeze mirror handle | `Alt/Option` while dragging a bezier point |
| Pen: commit | `Enter` |
| Pen: cancel | `Esc` |
| Reset value to default | Double-click control (touch: hold the label) |
| Save current settings as a preset | `Cmd/Ctrl+S` (config panel focused, after editing a preset) |
| Cycle wallpaper group within current lattice | `Cmd/Ctrl + ←` / `Cmd/Ctrl + →` |
| **UI** | |
| Lights Off (glow-in-the-dark inks emit; view only) | `Shift+Alt+L` |
| Document Setup | `Cmd/Ctrl+K` |
| Start Page (show, or leave when a canvas is open) | `Shift+Cmd/Ctrl+H` |
| New canvas | `Cmd/Ctrl+N` |
| Reopen recent 1–8 | `Alt/Option+Cmd/Ctrl+1` to `8` |
| Move plate (Start Page, Arrange mode) | `Alt/Option+Up` / `Alt/Option+Down` |
| Leave the Start Page (when a canvas is open) | `Esc` |
| Rotate a 3D piece (Start Page) | Drag it, or focus it and use the arrow keys (`Shift` for bigger turns) |
| Help / shortcuts | `?` |

</details>

<details>
<summary>Touch gestures</summary>

| Gesture | Action |
|---|---|
| Tap | Select an object or layer |
| Drag a selected object | Move it (starts after 6 px) |
| Drag empty canvas | Marquee select |
| Two-finger drag | Pan the canvas |
| Pinch | Zoom the canvas |
| Two-finger tap | Undo |
| Three-finger tap | Redo |
| Double-tap | Finish a pen path |
| Press and hold the canvas (0.5 s) | Select the object and open the canvas menu (Select, Direct Selection, Hand). On empty canvas the menu offers Select All |
| Press and hold a layer row (0.5 s) | Open the layer menu (or tap `⋯`) |
| Drag a grip | Reorder layers and panel list rows |
| Tap a value chip | Type an exact value |
| Press and hold a control label (0.5 s) | Reset to default |
| Press and hold an icon button (0.5 s) | Show its name |
| Press and hold a tool marked `▸` | Open its variants (or tap the active tool again) |
| Modifier bar: tap a task | Apply Multi-select, Constrain, Duplicate or Pan to the next gesture |
| Modifier bar: double-tap a task | Lock it on |
| Canvas HUD buttons | Undo, Redo, Zoom Out, Zoom In, Fit |

</details>

---

