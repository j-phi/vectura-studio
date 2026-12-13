<h1 align="center">Vectura Studio</h1>

<p align="center">
  <strong>Generative line art, built for pen plotters.</strong><br>
  Physics, noise and 3D, turned into clean, millimeter-accurate SVG, right in your browser.
</p>

<p align="center">
  <a href="https://vecturastudio.com"><strong>Launch the app →</strong></a>
</p>

<p align="center">
  <img alt="Live demo" src="https://img.shields.io/badge/demo-live-2ea44f">
  <img alt="Vanilla JavaScript" src="https://img.shields.io/badge/vanilla-JavaScript-f7df1e">
  <img alt="No build step" src="https://img.shields.io/badge/build%20step-none-blue">
  <img alt="Output: SVG" src="https://img.shields.io/badge/output-SVG-orange">
</p>

<p align="center">
  <a href="https://vecturastudio.com">
    <img src="assets/readme/start-page.png" alt="Vectura Studio start page: the word Vectura with each letter filled by a different generated plotter drawing" width="900">
  </a>
</p>

Vectura Studio is a full vector-art studio for people who draw with machines. Pick an algorithm, shape it with sliders, stack layers and effects, preview it on realistic paper with a real pen, then export SVG or stream it straight to your plotter. No install, no framework, no build step: it is plain JavaScript that runs from a single `index.html`.

## Why Vectura

- **40+ generators.** Flowfields, boids, strange attractors, harmonographs, topographic contours, phyllotaxis, terrain, 3D meshes and more. Every result is seeded, so it is repeatable.
- **Made for the pen, not the screen.** Output is real vector paths in millimeters, grouped by pen, with overlap removal and line sort to cut plot time.
- **Non-destructive layers and effects.** Ripple, Noise displace, Twist, Line style, Ribbon, Follow path, Duplicator, Kaleidoscope, Sculpt, Mirror and more stack on any layer or group, with full undo.
- **Noise Rack.** One shared stack of 32 noise types with blend modes drives most algorithms, so one skill carries across the whole library.
- **See the plot before you plot.** Preview 11 papers and 15 real pen models, with ink bleed, blobs and skips. The exported SVG stays clean.
- **Send to Plotter.** Stream the drawing over Web Serial from Chrome or Edge. The first supported machine is the UUNATEK 3.0, and a built-in Simulator needs no hardware.

## Gallery

Every drawing below was made in Vectura. Open them as editable files from the Start Page.

<table>
  <tr>
    <td><img src="assets/readme/gallery-topo-mountain-range.svg" alt="Topographic contours of a mountain range"></td>
    <td><img src="assets/readme/gallery-harmonograph.svg" alt="A harmonograph figure with a four-point star"></td>
    <td><img src="assets/readme/gallery-rings.svg" alt="Concentric tree rings with knots and radial cracks"></td>
  </tr>
  <tr>
    <td><img src="assets/readme/gallery-spiralizer.svg" alt="A line coiled around a 3D form"></td>
    <td><img src="assets/readme/gallery-shapepack.svg" alt="Packed circles forming a pebble beach"></td>
    <td><img src="assets/readme/gallery-topo-island.svg" alt="Contour lines of an island"></td>
  </tr>
</table>

## Quick start

**Use it online:** open **[vecturastudio.com](https://vecturastudio.com)**.

**Run it locally:** clone the repo and either double-click `index.html` or serve the folder:

```bash
git clone https://github.com/j-phi/vectura-studio.git
cd vectura-studio
python3 -m http.server   # then visit http://localhost:8000
```

Try the sample files in [`examples/`](examples/) (`.vectura` documents) via **File → Open**, or start from a plate on the Start Page.

<p align="center">
  <img src="assets/readme/editor.png" alt="The Vectura editor with a Rings layer open: generator controls on the left, the drawing on a cotton-rag paper preview, and the layers panel on the right" width="900">
</p>

## What is inside

| Family | Algorithms |
| --- | --- |
| **Fields and flow** | Flowfield, Boids, Attractors, Hyphae, Phylla, Rainfall, Differential Growth, Marbling, Reaction Diffusion, Plants & L-Systems |
| **Curves and waves** | Harmonograph (with Lissajous figures, Motion Rack and Pintograph machine), Spirograph, Spiral, Wavetable, Conformal Grid |
| **Rings, contours and landscapes** | Rings, Topo (Noise Rack contours, with Point Waves for interference patterns), Terrain, Horizon, Grid, Radial Rays |
| **Shapes and patterns** | Petalis, Shape Pack, Pattern, Truchet Tiles, Aperiodic Tiles, Cellular Mosaic, Scale Tessellation, Isometric Voxel Field |
| **Image and type** | Image Trace (painted regions, paper-aware tone, Reaction texture, Depth Contours, Dither Marks, Flow direction fields, Superformula Marks), Smart Trace, Dotscreen, Weave (wave shapes, spiral), Text (monoline, Google Fonts, JSON stroke fonts, nib-sized blackletter), SVG Distort |
| **3D** | Spiralizer, Polyhedron, Topoform (including `.stl` import, Ring Lines and a modifier stack: Noise Displace, Lobes, Twist, Bend, Taper, Transform), Raster-Plane, 3D Scene Studio |
| **Code** | Code layer (p5-style and turtle sketches in a sandboxed worker, with sliders from `param()`) |

**Deeper controls (wave 4).** 13 generators gained creative controls and presets: Aperiodic Tiles, Truchet Tiles, Stitch, Cellular Mosaic, Differential Growth, Plants & L-Systems, Reaction Diffusion, Moire Curtain, Radial Rays, Marbling, Conformal Grid, Isometric Voxel Field and Scale Tessellation. New controls default to the old look. Isometric Voxel Field now leaves a Depth Break Gap (default 0.8 mm) on the far surface where a nearer roof lands edge to edge with it, so the drawing never reads as an impossible fold; it also draws exact cast shadows, keeps blocks grounded unless Allow Floating Blocks is on, and lets each face group pick a spacing, cross-hatch and fill style from the shared fill library. A group with a library style also shows that style's own controls (for Dots: Dot Shape, Dot Pattern, Dot Size, Dot Jitter; for Wave: Amplitude, Smoothing, Frequency). It also gets its own spacing slider (Shadow Dot Spacing, Top Fill Spacing and so on), which follows Hatch Spacing until you move it. Turn Field rotates the blocks about the vertical axis in 90 degree steps (the view stays exact isometric and the light keeps its direction on the page). Select the layer and two dials appear on the canvas: a turn dial (arrows for a quarter turn, drag to snap) and a light dial (drag the sun to aim Light Direction in 5 degree steps, Shift for 1 degree). Esc cancels a drag; each gesture is one undo step. The Curve Shape generator was removed; old files open without its layers. **Squiggle Spiral was merged into Spiral:** Spiral now has Line Spacing, Arc Length sampling, a Shape section (Circle, Square, Rose) and a Squiggle section. The old presets are in Spiral under "Squiggle Spiral". Old files and saved presets open as Spiral. The old Wobble control is gone. **Wave Interference is now part of Topo:** add a Point Waves layer to the Noise Rack. Old files and saved presets open as Topo layers that draw nearly the same lines (format version 8).

On top of the generators:

- **Layers, groups and masks** with undo for every structural edit, plus a Morph modifier that blends shapes into graduated in-between rings.
- **Start from an algorithm:** on an empty sheet, one button opens a searchable picker of every generator with live tag filters, a preview rail, and starter looks taken from the saved presets.
- **Start Page backup:** the Start Page settings (gear) have a Backup section. **Export settings…** saves your cover, colorway, plates, motion, launch options, name and practice line as one small JSON file. **Import settings…** restores them on another device, with Undo. Works, recents and plate images are not included.
- **A familiar editor:** selection, direct selection, pen, shape, text, fill, Pen Paint brush (B; hold W for a radial pen menu) and scissor tools, pathfinder, align and distribute, and a contextual task bar.
- **Plotter-aware export:** SVG in millimeters grouped by pen, hidden-geometry trimming, path optimization, multi-layer line sort, a plot-time estimate, and an animated "draw-on" SVG for sharing.
- **Layer effects and fills:** Kaleidoscope (welded seams), Sculpt brushes, Line style, Ribbon, Follow path, Duplicator, Shatter, Split, Warp, Lens and more, plus Guided fill, Fade, tone from fill colour, layered flow hatch and eight 2D fill styles.
- **Ink and paper:** ink sets, a catalog of real pens and brand papers, gradient paper, and pen-coverage compensation from a printable tone strip.
- **Output:** Device Output for G-code, HP-GL, AxiDraw and NextDraw files with safety checks, drying-aware scheduling, Plot Preparation, per-pen plot speed, an alignment test sheet, an ink build-up heat map, and experimental EBB (AxiDraw) streaming. Plots resume from the stop point with a back-up distance, and a Plot log keeps the last 200.
- **Drawing and presentation:** Freehand pen mode, stroke selection, broad-nib lettering, JSON path import, linked files, Snapshot Sequences, Mockup Studio, a Gallery of editable copies, a searchable Generator Field Guide, and Scene 3D multiview sheets and shared hatch.
- **Parameter info:** every algorithm parameter has an "i" button. Hover it for a short explanation with a before and after picture where one helps; click or tap it for the details.
- **Touch layout** for iPad and iPhone (real-device verification is still pending).

The complete feature list lives in [docs/features.md](docs/features.md), and a walkthrough is in [docs/usage.md](docs/usage.md).

## Documentation

| | |
| --- | --- |
| [Features and algorithm library](docs/features.md) | Everything Vectura can do, by area |
| [Using Vectura](docs/usage.md) | Step-by-step workflow |
| [Send to Plotter](docs/plotter-send.md) | Connecting and plotting from the browser |
| [File format](docs/vectura-format.md) | The `.vectura` document format |
| [Development guide](docs/development.md) | Testing, architecture, deployment, extending |
| [Release notes](docs/release-notes.md) and [changelog](CHANGELOG.md) | What changed and when |

## Contributing

```bash
npm install
npm run hooks:install   # runs automatically on npm install; re-run after hook changes (pre-commit, pre-push, post-merge)
npm run test:feedback   # fast local check; CI is the full gate
```

Use Node 24 (see `.nvmrc`; Node 20.19 or newer is the minimum). The testing approach, CI layout and extension guide are in the [development guide](docs/development.md) and [docs/testing.md](docs/testing.md).
