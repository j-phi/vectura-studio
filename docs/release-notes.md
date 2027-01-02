# Release Notes

[← Back to the README](../README.md)

The full per-version history. A human-curated summary also lives in [CHANGELOG.md](../CHANGELOG.md).

### 1.5.96 - Touch fixes
- **Value chips.** A tap on a value chip always selects the whole value, also when the app is busy.
- **Pattern Designer.** The inline canvas fits its pane on phones; it could stay 1 px wide.

### 1.5.87 - Pendula and Lissajous merged into Harmonograph
- **Harmonograph.** Machine select, Motion Rack and Close Lines on every Harmonograph layer. The 11 Pendula and Lissajous presets are Harmonograph presets now.
- **Old files.** Pendula and Lissajous layers open as Harmonograph layers that look the same (format version 7).

### 1.5.84 - Spirograph fix
- **Spirograph Randomize.** Randomize always gives a closed curve (no more open tails or sparse meshes).
- **Spirograph.** The draft preview keeps at least 12 samples per pen turn, so loops no longer show notches and steps on the edges. Final renders are unchanged.

### 1.5.78 - Main CI fixes
- **Faster.** Topoform hidden-line removal about 10x faster; Reaction Diffusion simulation faster. Both draw the same lines as before.
- **Tests.** Control-sweep roster split by cost into six files; TUX-038 touch gestures aim at the label text, not its reset dot.

### 1.5.77 - Feature punchlist wave 4
- **Effects.** Kaleidoscope and Sculpt brushes.
- **Image.** Image Trace painted regions, Paper Tone, Reaction texture, Depth Contours, Dither Marks, Flow direction fields and Superformula Marks; Weave wave shapes and spiral.
- **Generators.** Deeper controls (155 new controls, 39 presets) on 17 generators; Scene 3D shared hatch.
- **Output and presentation.** Resumable plots, Dry run, Plot log, per-pen speed, Alignment Test Sheet, ink build-up heat map, Gallery as editable copies, Generator Field Guide, nib-sized blackletter faces.
- **Fixes.** Add Noise on six algorithms, preset picker in Developer Mode, Curves toggle redraw, numeric selects, seed range, Petal Designer band, Randomize on Truchet and Reaction Diffusion, a clearer Live and Generate hint.

### 1.5.76 - Feature punchlist wave 3
- **Generators.** Plants & L-Systems, Isometric Voxel Field, Reaction Diffusion, Noise Torus, Conformal Grid and the Code layer (sandboxed sketches), plus a Moire Perspective Tunnel.
- **Effects.** Line style, Ribbon, Follow path and Duplicator, and picker drawings for every effect type.
- **Image and fills.** Image Trace ink separation (CMYK, Duotone) with registration marks, a residual style stack, and Point network, Halftone gradient, Tone Tiles, Contour Portrait and Tick Hatch styles. Fade, eight 2D fill styles, a movable fill centre, Tone from fill color and Layered flow hatch.
- **Scene 3D, ink and paper.** Multiview and turntable sheets, a Legend and reading maps; pen-coverage compensation, opacity along stroke and gradient paper.
- **Output, presentation and workflow.** Drying-aware scheduling, Plot Preparation, HP-GL export and experimental EBB (AxiDraw) profiles; Mockup Studio; stroke selection with Separate to new layer; Start from algorithm; Broad Nib lettering. Fixes: Text fills with Character Jitter and a 200x faster Expand layer. Details: `CHANGELOG.md`.

### 1.5.69 - One mirror per effect, Noise field, falloff rotation
- **Mirror.** Each Mirror effect holds one mirror; add more with Effect > Mirror. Older multi-axis Mirror effects split into one effect per axis with the same drawing.
- **Noise displace.** The noises inside it are now a "Noise field" with "Combine with another noise"; Blend shows only where it changes the result.
- **Falloff rotation.** Edges, Vertical, Band and Noise falloffs rotate with a dial and canvas handles, like Mirror.

### 1.5.68 - Feature punchlist wave 2
- **Effects.** Shatter, Split, Warp, Lens, Roughen, Line filter and Image overlay.
- **Generators.** Truchet Tiles, Aperiodic Tiles, Differential Growth, Cellular Mosaic, Marbling, Radial Rays and Scale Tessellation, plus a Wavetable envelope pack (quantize, spacing laws, jitter, polar fan, dropout).
- **Image.** Eleven new Image Trace styles, Smart Trace (bitmap to editable vectors), Weave ribbon and bar styles, and Dotscreen Glyph Mode.
- **Fills, Scene 3D, ink and paper.** Guided fill, pen-down hatching and index contours; hatch, light-occlusion, Echo and Jitter passes; ink sets, a pen catalog and brand papers.
- **Output and workflow.** Device Output (G-code, AxiDraw and NextDraw), Snapshot Sequence with animated SVG export, Freehand pen mode, more Shape tool shapes, JSON path import, Link File, and stroke-font import, box drawing, accents and Signature text. Details: `CHANGELOG.md`.

### 1.5.67 - December 1 punchlist
- **Effects.** Expand effects also splits an algorithm into line layers, expanding a layer with effects keeps the drawing unchanged with live group effects, and the Effects row has Expand, Duplicate and Clear buttons. Mirror rotate handles are back on the page.
- **Pens.** Auto-colorization None mode and pen-adding work as labelled, and metallic inks keep their sheen during playback.
- **UI and tutorial.** New layers open on Algorithm, the tutorial no longer covers menus or controls, labels match the app, icons are larger and the Pen / Paper tab scrolls. Details: `CHANGELOG.md`.

### 1.5.64 - Layer hint and touch drag hardening
- **Layers.** The "add an effect" hint pulses three times and then rests instead of pulsing forever. Touch drag tests are hardened. Details: `CHANGELOG.md`.

### 1.5.62 - Timing budgets in the perf suite
- **Tests only.** Two timing budgets that flaked under coverage instrumentation now run in the uninstrumented perf suite, with the same limits. No change to the app.

### 1.5.61 - Touch nightly fixes
- **Tests only.** Four WebKit iPhone landscape touch specs and one flaky effects unit test were made reliable. No change to the app. Details: `CHANGELOG.md`.

### 1.5.60 - Touch fixes
- **Touch.** Pressing a slider label no longer resets the value, the Change type picker shows its first card on a short landscape phone, and a control scrolled to the top of the Generator pane stays clear of the Algorithm / Effects tabs. Fill angle and the legacy Mirror Convert button keep full 44 px targets.

### 1.5.59 - Layer Effects touch fixes
- **Touch.** The Transform "Scale effects" checkbox and the Tile Spacing / Fill angle sliders meet the 44 px target. A row's ⋯ menu closes with Escape on 3D scene children and reports its open state, and a long-press no longer sends a ghost click.

### 1.5.58 - Feature punchlist wave 0
- **Lock marks to surface** stays available on 3D objects that receive shadows (current light model).
- **Groundwork for upcoming features:** shared field and brush maps, a tone engine with a hatch style, a parameter schema and a latest-wins preview scheduler. No visible change yet; APIs in `docs/foundation-interfaces.md`.

### 1.5.57 - Touch fixes
- **Touch.** The selected 3D Scene row keeps a full-size More button, Camera Reset view is finger-sized, and the Insert menu fits a short landscape phone. Details: `CHANGELOG.md`.

### 1.5.56 - About panel touch fix
- The About panel's hidden Shift+Click also works with the touch modifier bar's Constrain key.

### 1.5.55 - About panel
- **Help ▸ About Vectura Studio** shows the version (matching GitHub `main`), the developer and a GitHub link, with a Copy version info button for bug reports. There is a hidden extra for the curious.

### 1.5.52 - Layer Effects
- **Effects on any layer or group.** Ripple, Noise displace, Jitter, Twist, Taper, Clip and Mirror stack non-destructively in a new Effects tab, with strength, falloff, canvas guides, an `fx` badge in Layers, an Effect menu, context menus and `Alt/Option`-drag copy.
- **Mirror is an effect.** Old Mirror containers are migrated on open (a few stay as "legacy mirror" rows you can convert). Files are now format v3; older Vectura versions open them without effects or mirrors.
- **New controls.** A noise type picker, dials for angles, paired sliders and a falloff block across algorithm panels. See the CHANGELOG for details and known limits.

### 1.5.46 - Scene 3D review
- **Receive shadow, Camera, Insert entries.** Each 3D object has Receive shadow (Auto / On / Off). The Scene tab has a Camera section. Insert adds 3D Scene, Object, Light, Boolean group and Import 3D Model. The orbit control says Orbit view or Rotate object.
- **Fixes.** Switching a layer to 3D Scene builds a full scene tree. Boolean Union, Subtract and Intersect now differ, and group Style applies. The 3D gizmo follows the cursor. Contour fill on big meshes no longer hangs. Details: `CHANGELOG.md`.

### 1.5.45 - Test tooling refresh
- **Dev dependencies updated:** vitest 5.1 (with matching coverage), jsdom 31 and Playwright 1.65.1. No change to the app itself.

### 1.5.44 - Ready for Cloudflare
- **Much smaller example files.** The three largest examples are re-encoded losslessly (the 81 MB rain example is now 0.7 MB) and look the same.
- **`npm run build`** writes the deployable site to `dist/` for Cloudflare, and fails if any file is over Cloudflare's 25 MiB limit.

### 1.5.43 - Surface-locked fills stay wrapped, Etf Kang wrap origin, smooth carved hatching
- **Maze, Voronoi and Turing Stripe no longer flatten on release.** They follow the object at rest, in export and while you drag, including a torus with a ground shadow; dragging is faster (baked once, idle prewarm, coarser first frame for Voronoi).
- **Etf Kang rings are anchored to the object** ("Follows the object (Kang)") with a **Wrap origin** XY pad for where the rings are centred; a cylinder keeps cap and side apart at the rim.
- **Carved dimples and holes follow the curve:** smooth analytic rings, a bowl or bore look, per-face tone and a clean rim.
- **Pen laws preview while dragging.** Also: multi-object move / rotate / scale gizmo, sun handle follows Scene Transform, a raised ground hides what is below it. Taper is not included.

### Unreleased - Flaky-test cleanup
- **Scene 3D group move arrow is reliable.** Dragging a combined shape's move arrow right after grabbing it no longer occasionally does nothing.
- **Steadier CI.** Six intermittently failing tests now wait for the real condition (or tolerate real timing variance) and still fail when the feature breaks.

### Unreleased - Bottom pane tidy
- **Document Overview no longer overlaps.** The stats and the Plot Physics table stack, and long values in the Mathematical Model wrap instead of widening the pane.
- **Copy the Mathematical Model.** A Copy button at the top right of the formula block copies the formula, every value and the seed as plain text.

### Unreleased - Big works get plates; open several files at once
- **Much smaller project files.** Image noise is saved compactly (a 244 MB file with two photo images is now about 13 MB). Old files still open.
- **Every work shows on the Start Page.** Large works keep their stored copy, a work without one shows its thumbnail, and a work with nothing stored shows a visible "open it again" plate instead of vanishing.
- **Open several projects at once** from File ▸ Open, Open file… or by dropping them on the window; each becomes a plate.

### 1.5.30 - Touch fix for the Shading row
- On phones and tablets the Scene3D **Shading** slider gets its own full-width line, and the Threshold 1 control is a full finger-sized target again.

### 1.5.29 - Scene3D light realism
- **Realistic light for new 3D Scenes.** Ambient and bounce light, no flat lit floor, a small bare-paper glint and a front key light. Surface-locked and pose fills share one model, so dragging matches the export. A darker, even shadow (Duty Cycle included). Saved scenes keep their old look.
- **Shading slider.** The scene Tone section's **Shading** (0-100, default 50) sets how dark the shading gets; Density still sets how many lines are drawn. The light panel also tells you whether the key light is in front of or behind the subject.
- **Movable ground.** A ground **Height (Y)** slider plus on-canvas handles (corners, edges, a Y arrow, body drag); shadows follow the floor and Drop to ground rests objects on it.
- **Shadow and transform controls.** A per-object and ground **Takes shadow** toggle, Cast Off honoured between objects, Scale X/Y/Z on every object (uniform Scale keeps the shape), and move / rotate / scale for combined shapes. Lit and two-sided planes keep their fill.
- **Faster turning.** Surface-locked drags are cheaper per frame (sphere about 31 to 19 ms, two objects 73 to about 46 ms per pose); Duty Cycle (about 61 ms) is still being tuned.

### Unreleased - 3D Scene Transform and Seed work
- **Transform moves the whole Scene.** Pos, Scale and Rotation on a 3D Scene now apply to the finished drawing about the page centre, including while you drag. Seed is live again on the default surface-locked scene. Single objects, lights and the ground hide the Transform rows (place them from the Scene panel).

### Unreleased - 3D Scene marks lock to the surface
- **Hatch, crosshatch, contour, spiral and stipple marks lock to the object.** New objects bake their marks once on the surface and re-frame them per angle, so a drag frame is the export and turns at frame rate (about 10-12 ms a drag frame on a Mezzotint or Hatch sphere; a whole-scene generate takes about 8-15 ms, against about 150-230 ms before).
- **Saved files and presets look the same.** They open with **Lock marks to surface** off and render byte-identically; switch it on per object when you want it.
- **Lock marks to surface** in the Style tab turns it off or on per object. When it cannot lock (receive shadow, an area light, Wrap set to Flat and a few others) the row is greyed with the reason.
- **Mezzotint and the fixed-pitch fill styles lock too** (constant dash, shortened ends), and box, plane and polyhedron lock for Hatch and Crosshatch. Locked Mezzotint wraps with the form and draws about 40% of the ink of the unlocked fill, in strokes of about 5 mm; locked fills skip curve smoothing.
- **Edits bake in the background.** The previous drawing stays until the new one is ready; export and save are always exact. Dragging a scale handle re-bakes on release instead of previewing live.
- **Pose (unlocked) scenes** keep the earlier behavior: the drag preview carries the last settled drawing through the new angle, and the drawing re-renders exactly on release.

### Unreleased - Start Page stays responsive with heavy 3D Scenes
- **No more Start Page freezes from heavy 3D Scenes.** Slow scenes rock less and render only where you let go, background renders wait for a quiet page, each scene reuses one renderer, and several live 3D pieces share a lighter sway.

### Unreleased - Plates stay painted on a fast fling
- **No white or black flashes when flinging the Start Page.** Plates stay built (short pages) or are released only far away, the rest are built in idle time after load, and a 3D plate loaded off screen arrives drawn.

### Unreleased - Plates keep their drawing on a fast scroll
- **No more flicker on a fast scroll.** A plate you have already seen comes back drawn instead of fading in and re-plotting, and plates now load as they near the screen whether or not you have saved works.

### Unreleased - Start Page: live 3D models turn, animate-in plays on scroll
- **Live 3D models turn again; Scenes stay still.** Topoform, Spiralizer, Terrain and Polyhedron plates are drag-to-rotate again; only Scene 3D / Object 3D pieces are still plates. Every plate, the community lead and the studio picks now draw in when scrolled into view (30 % visible), once per page view, not at mount. The header no longer says "Start Page".

### Earlier - 3D pieces are still plates on the Start Page
- **3D pieces no longer rotate.** A Scene 3D, Object 3D or other 3D piece on a plate, the Portfolio band or the cover is a still drawing framed on the object with some air, drawn in with the same animate-in as every other plate. There is no drag, no sway and no hint.

### Superseded - 3D Scenes rotate on the Start Page
- **Drag to rotate a 3D Scene.** 3D Scene pieces on the Start Page (your saved scenes and the Studio Shadows pick) turn: drag or use the arrow keys to rotate them, and they rock gently when idle, like the other 3D pieces.
- **Drawn exactly as the app draws them.** Every angle is a real render of the scene, so fills, shadow shapes, ground and line weights match the app; a drag steps to the exact angle a few times a second.

### Unreleased - Pen Studio
- **Pen Studio.** Pens ⋯ ▸ **Pen Studio…** (or **Open Pen Studio** in the pen picker) opens boxes, a lab and a pair view: keep the pens you own in boxes, test any pen on every paper, tune its ink as a draft and save it (or save it as a new pen), pick a complementary ink and see both woven together. **Use in document** applies it in one undo step.
- **Pen files are schema v2.** Older versions of Vectura refuse v2 pen files; v1 files still import. Micron size `1` is now `10` (old files still load).

### Unreleased - Cover art in Start Page settings
- **Pick the cover's art and colors.** Start Page settings > Cover > **Cover art** chooses the piece (Automatic, one of your pieces, or a template) and the colorway (the page colorway, a piece's own colors, or an alternate) for each cover style. Name in Ink gets one choice per letter. **Reset cover art** returns to automatic.

### Unreleased - Plot-order Play buttons
- **Play the plot order.** The Draw Order pane has a Play/Pause button beside its % readout, and the Export SVG **Line Sort Print Order** legend has one that draws the preview path by path in print order.

### Unreleased - every angle of a heavy 3D Scene, smooth plates
- **All 72 angles fit.** A heavy 3D Scene (Mezzotint sphere, box, two objects) now bakes every 5 degrees in 11-23 MB (a few frames stay exact, the rest are compact playback drawings plus a low-res picture each, 40 MB total per scene), so a drag no longer steps 10-20 degrees. Letting go on a compact angle shows it at once and sharpens to the exact drawing a moment later.
- **Start Page plates stay smooth while they bake.** Scene plates finish each pose in short slices that pause while you scroll or use the page.

### Unreleased - 3D Scene pre-baked spin
- **Spin a heavy 3D Scene smoothly.** The editor bakes a selected Scene's exact drawing for 72 angles in background workers and a drag shows the nearest baked frame (about 60 fps); release installs the baked frame nearest your pointer, byte-identical to a normal render (export and plot stats too). Memory per scene is capped (about 24 MB of exact drawings plus 16 MB of pictures; less on a phone, fewer angles under the cap), and baking never blocks editing. A free-orbit drag on a ready ring turns the scene around the vertical axis until you move the pointer vertically by more than 5 degrees of tilt, then the earlier preview takes over (pitch always follows the pointer; the drag snaps to the nearest baked 5 degrees). Paper swatch thumbnails wait for the bake, drag and release to be quiet and fill one swatch at a time. Start Page plates bake their angles ahead around where the piece is now and drag only through baked ones (Up / Down keys render the pitched pose live).

### Unreleased - Start Page tidy
- **Cover typeface and size.** Start Page settings > Cover has a Typeface menu (Space Grotesk, JetBrains Mono, System sans, Serif) and a Size slider (50-100%), saved with your preferences. Administrators set the global defaults (and can lock them) in the `ADMIN` block of `src/config/start-page.js`.
- **Vectura cover: tighter letters, bigger type.** The Name in Ink word sits closer together (V-e and u-r a touch more) and grows to fill the column. Until you have saved works, its seven letters carry High Sierra, Alpine Ridge, Cybersigil, Still Pool, Dahlia 'Cornel', Downpour and Old Growth Oak, each on a fixed paper and pen in the Curated mode.
- **Examples note behind an (i).** The examples explainer moves from a box under Plates into a note on an **(i)** after the EXAMPLES count (hover, focus or click). The count line drops "your own work will join them".
- **No cover Colorways button.** The Colorways button at the top of the title section is gone; plates keep theirs.
- **Back to canvas** now shows (and Esc works) whenever the canvas has unsaved changes, not only when it has layers.
- **New blank canvas starts clean.** It no longer keeps the paper and inks of the last plate you opened: you get your default paper (or the theme's sheet) and the stock pens.

### 1.5.0 - Start Page
- **A Start Page on launch.** A cover in your own ink, Recent files, Studio picks and a Community note ("coming later", with a Notify toggle) sit over the editor. Open it with `Shift+Cmd/Ctrl+H`, the wordmark or `File → Start Page…`; `Cmd/Ctrl+N` starts a blank canvas and `Alt/Option+Cmd/Ctrl+1` to `8` reopen recents. Turn it off with **Show Start Page on launch** (Settings or Document Setup). The page opens without an editor flash or late layout.
- **Plates.** Your work set as an editorial run: a plate editor with manual colors (now including Title and Band), Arrange (`Alt/Option+Up/Down`), a Colorways fan and **Use as cover**; Open always keeps the colors shown. Ten example plates fill the page on a first run; the **Show example plates** switch in Start Page settings hides them, and Developer Mode lets contributors edit them.
- **Motion.** Seven animate-in styles, twelve hover effects, 3D pieces framed on the object, and a **Still** toggle that stops it all.
- **File > Close** closes the current project (with a discard prompt when it has unsaved changes) and returns to the Start Page.
- **Harmonograph curves stay on the figure** (no stray arc with Curves on), and a **Trinodal** preset joins Harmonograph (Geometric).
- **Paper, pens and inks.** Eleven paper types with realistic scale and lighting, a Scale slider, My papers and photo papers; fifteen pen models with ink edge bleed; special inks (metallic, neon, glow-in-the-dark, glitter, opaque white), View ▸ Lights Off, pen files and My pens; a System theme.
- **Touch and Apple Pencil across the whole app.** Drawers on phones and iPad portrait, 44 px targets, pinch and two-finger pan with every tool, finger-sized handles and iOS file I/O. Real-device results are pending, so the release label for touch is not yet claimed. Details: `CHANGELOG.md` and `docs/touch-audit/`.

<details>
<summary>Older releases (1.4.20 and earlier)</summary>

### 1.4.20 - Touch nightly on Linux
- **Holds and drags.** A long-press on the canvas no longer opens its menu in the middle of a slow drag and reverts it (gizmo rings, handles, pen anchors, objects).
- **Touch layout on every OS.** Info buttons, the modifier bar, the right-pane tabs and toasts no longer depend on font metrics. On iOS, the slider value chip and the min/max editor commit when you tap outside them.
- **Faster, steadier touch nightly.** Timer-dependent touch tests run on a frozen page clock, target sweeps run in one browser call, and the nightly runs in 21 per-project legs (target 25 minutes each). Details: `CHANGELOG.md` and `docs/testing.md`.

### 1.4.18 - Test and CI overhaul
- **One required check.** `ci-ok` gates every PR. PRs run the whole Vitest roster in 8 uninstrumented shards, a 4-leg browser smoke, perf and the routed Scene3D audits. Coverage, the full touch roster and linux pixel snapshots run on `main` and nightly, and a red run opens an issue.
- **New canaries.** Every bundled preset, 13 legacy saved files, every algorithm in a real browser, SVG goldens for 11 more algorithms and 35 canonical 3D scenes. They found 6 product defects (PRH-029 to PRH-034), logged in `plans.md`.
- **Leaner suite.** Tests no longer read git history; golden values regenerate with `npm run test:update`. Duplicate Scene3D tests were cut with mutation proofs.
- **Timing.** PR wall time is projected at about 6 minutes (from about 17). This is not yet measured on hosted runners. Details: `docs/testing.md`.

### 1.4.15
- **3D Scene — Duty Cycle · Constant responds to Density above 50.** Density 50 to 100 now
  tightens the rulings past the plot floor, evenly in ink coverage, down to one pen width (lines
  touching) near the top of the slider, so the deepest shadow floods to solid ink. Density 50 and
  below draw exactly as before.

### 1.4.6
- **3D Scene — pen routing, chaining and cleanups (U7).** **Tone bands** (2 to 4) split any Fill Style by
  the tone under each mark and draw band 1 to N with the pens you pick in the *Band pen* rows; the
  three-pen styles get *Tier N pen* pickers in the same way. The SVG export puts each pen in its own
  group. **Voronoi Web** gains **Chain edges** (path count and pen travel drop sharply). **Stipple**
  shows **Simplify** where it changes the dots. **Alt fill** lines gain **Alt angle** and cross at the
  shared Cross angle. The wireframe *Show hidden* switch is folded into *Edge Styles > Hidden > Occluded*
  (old documents load unchanged). X-ray *Front line* stays visible on box, plane and solid, greyed with a
  reason. The Help Guide has a **3D Scene** section (Algorithms tab). Every default is unchanged.
- **3D Scene — new artistic controls in the Style tab (U6).** *Tone shaping* adds **Gamma** and **Contrast**
  (one curve every Fill Style reads) and **Depth fade** (far surfaces draw lighter: strength, start, full).
  **Wave** gains *Wavelength* and *Crest phase*. **Width Ribbon** gains *Nib angle / Nib contrast* and
  *Taper length / Tip width / Softness*. **Turing Stripe** gains *Maturity* and *Stripe scale*. Hatch
  *Angle ref* gains **Light** (the hatch turns with the sun, faceted shapes). The three-pen Fill Styles
  gain **Tier pens** (tier 1 to 3 draw with pens 1 to 3 of the palette; the SVG export groups them by pen).
  **Maze** gains **Chain walls** (touching walls join into polylines: far fewer pen lifts, same ink).
  Every default is unchanged; a control writes nothing until you move it.
- **3D Scene — the Object 3D Style tab reaches every style control.** In a scene tree the scene
  Style editor only styles the ground; the Object 3D panel now offers all of its rows (cross,
  spiral, dot, wireframe, Stroke, Highlight, X-ray), plus Wobble scale, Overstroke, spiral Pitch,
  contour Step, quantised-field Levels and the shadow's Tone depth. Density reaches 500.
- **3D Scene — honest controls.** Rows that cannot apply to the shape are removed; rows the Fill
  Style ignores are greyed with an (i) reason. The Fill Style picker greys only styles that draw
  exactly like Ladder (measured), so curved Spiral / Stipple offer their full range again.
- **3D Scene — Layers-panel "Assign pen" on an Object 3D row now routes its ink.**
- **3D Scene — the Fill Style picker merges to 20 styles; every old look is still one pick away.**
  *Ladder* now also covers Fine / Perceptual rungs, the Continuous Field laws (Spacing: Continuous
  field) and the flick and deep-shadow-traverse overlays. *Width Ribbon* (was Tapered Ends) covers White
  Band, Nib Angle and Isophote Width as Width from + Ends. *Bundle* covers Sub-Nib and Lozenge (Closest
  approach, Bundle ends). *Wave* (was Amplitude Spacing) covers Interlock Weave, Weave Depth, Trochoid
  Loop, Amplitude Only and One Pen Down as Phase + Waveform + Pen down. *Flow Field* covers Defect Split.
  Origin Spiral is now Spiral > Centre: Glint. Saved documents open unchanged. The shadow Fill Style row
  has the same sub-controls, so the shadow textures the earlier merges hid are reachable again.
- **3D Scene — one setting per idea.** *Wrap* (Surface / Flat) replaces Contour Style: Region, Spiral
  Mode: Flat and Hatch Angle ref: Screen. X-ray Front is a line type, Depth cue is two toggles, the
  hidden-edge style is one select, and highlight Dashed / Dotted and Sparse / Stipple are Restyle line
  and Thin with their own sub-controls. A legacy monoline document keeps its look when Density went live.

### 1.4.3
- **3D Scene — curved-primitive borders now sit on the true silhouette.** A sphere, ellipsoid,
  cone, cylinder, or capsule's drawn outline used to fall up to 0.72 pen short of the real edge
  (a projected-mesh chord polygon), so rulings that correctly reached the surface's edge read as
  breaking out past the grey border. The border now sits on the analytic silhouette instead —
  worst overshoot falls to 0.02 pen — with fill ink unchanged. The torus keeps its previous
  outline (its silhouette isn't convex enough for this fix); every faceted or unsupported
  primitive is untouched.
- **3D Scene — Dash Ramp draws discrete dashes at low Density.** Below a density threshold each
  mark is a single pass instead of a band of parallel passes, and its length is bounded, so a
  sparse sphere reads as discrete dashes riding the rulings. Mid and high Density are unchanged.
- **3D Scene — tick fills grade toward the dark edge of each band**, narrowing (not yet closing)
  the bare strip at the bottom of a wave band, and no longer grow a single tick past its own band
  on a wide one.
- **Known open.** Whether to retune the crosshatch cap's onset — measured infeasible without a
  different mechanism this round — and whether the tick fills' residual gap is acceptable, are
  both open product decisions not settled by this release.

</details>

<details>
<summary>Older releases (1.4.2 and earlier)</summary>

### 1.4.2
- **3D Scene — "Min rulings" (per fill style).** Hatch and Crosshatch styles gain a *minimum
  facet rulings* control (1–8, default 3) setting the fewest rulings a flat facet may receive
  when Density asks for fewer. Default 3 is byte-identical to previous releases; no effect on
  smooth shapes, on Contour / Spiral / Stipple fills, or on the ground plane.
- **3D Scene — the Fill Style roster collapses further, to 30.** *Pen Stipple*, *Pen Pitch
  Match* and *Pen Facing* now appear as modes of **Pen Interleave**. Every folded style now
  explains itself in plain language on both the Fill Style row and the Shadow row, on the
  docked panel and the context-bar flyout. A shadow using a folded style shows that style's own
  recipe rather than the surviving style's.
- **3D Scene — Dash Ramp fixed at both ends.** A full dark tone returns at maximum Density
  (drawn as a short band of parallel passes); a readable row of dashes returns at Density 1,
  rising smoothly across the range.
- **3D Scene — tick fills and wave-ribbon fills are placed evenly.** Tick fills no longer leave
  an un-ticked band where rows line up. Wave-ribbon fills (the twelve pen-width RIBBON laws) no
  longer leave a deep bare strip on the lower front of curved forms, and no longer collapse to a
  bare centreline when an internal geometry step silently failed.
- **3D Scene — crosshatch spends a full hatch budget per family**, with a new cap so maximum
  Density does not fill solid.
- **Context-bar flyout labels no longer cut off mid-word** — a long fill-style label now ends
  in an ellipsis instead of a clipped fragment.
- **Known open.** Whether to retune the crosshatch cap's onset, and whether to restore
  wave-ribbon weight while keeping the new even placement, are both open product decisions not
  settled by this release.

<details>
<summary>Older releases (1.4.1 and earlier)</summary>

### 1.4.1
- **3D Scene · crosshatch draws a real crossing grid again.** The two crosshatch line families now
  split one shared coverage budget evenly instead of the second family receiving roughly a tenth of
  the first's. Measured gap ratio between the families falls from 5.4–31.2× to 0.81–1.06 across
  every primitive and density tested, with total ink essentially preserved.
- **3D Scene · curved rulings and slice rings lose their invented corners.** Ring refinement now
  stops on a device-space measurement — millimetres on paper, where the eye sees it — instead of a
  world-space one, and the capsule gains its own true cross-section. Worst per-vertex turn on
  contour fill rulings falls from 18.5–38.4° to at or under 8° everywhere; the capsule's slice
  rings from 297% over their analytic truth to 2.6%. Slices also keeps its evenly-spaced rings:
  the crowding cull is now scoped to genuine multi-level pileups, lifting ink retention on a torus
  from 70.8% to 96.2% while leaving cone and cylinder untouched.
- **3D Scene · shadows that land on other objects follow the light.** A point, spot, or area
  light's shadow-receive footprint is built from the light's real position rather than a fixed
  default direction; area lights keep their soft edge when partially occluded; an ambient light
  listed first no longer deletes the next light's cast shadow; and a torus casts a visible,
  correctly-holed shadow instead of none at all. **Known limitation:** a razor-thin torus still
  casts a blank shadow at a major:minor tube ratio of roughly 465:1 — unreachable through the UI
  (the `sx` slider caps at 200) but reachable via a hand-edited or imported `.vectura`.
- **3D Scene · the Fill Style roster collapses two rows further, to 33.** `weaveDepth` now lives
  behind a **Nesting** control on Amplitude Spacing and `onePenDown` behind a **Pen down** control
  on Interlock Weave; both render exactly as before, and saved documents resolve to the surviving
  option at load. **Counting convention, stated once so the notes stop disagreeing with
  themselves:** `PICKER_IDS` — the collapsed list — is **33**; the picker *offers* **34** (that
  list plus `ladder`); `IDS`, the engine's own vocabulary, stays **48** forever. The 1.4.0 entry
  below reports the same series at its own shipped figure of 35, and is left as shipped;
  post-1.4.1 the correct figures are **48 → 33 with 15 aliases across 7 collapse clusters**.
  A picker showing a pre-collapse law now also displays the right sub-control value, and a saved
  torus using Origin Spiral opens as Ladder — that one pairing cannot be plotted cleanly.
- **3D Scene · Slices gains End overlap.** How far each depth-slice ring is carried past (or pulled
  back from) the silhouette, in pen widths (−2…8). The default is 0 and is byte-identical to
  previous builds; the control is inert on box, plane and pyramid.
- **Known open.** T2/T3 (mark-length tone laws — T2 was measured, rejected and reverted),
  W-31b, W-32 Rank 3/4 (refine the fill border to the true silhouette), F-14, and nine frozen
  design decisions awaiting a call.

### 1.4.0
- **3D Scene Studio — the headline feature.** 3D Scene grew from a single mesh into a full
  scene-tree editor: objects, the ground, and lights are independent tree children you can
  click-select, transform with a unified move/rotate/scale gizmo, and re-style individually. A
  scene can hold multiple solids (box, sphere, cylinder, cone, torus, capsule, polyhedron,
  buckyball, or a converted Topoform/Polyhedron layer) plus imported OBJ/STL meshes, which are
  welded, budgeted, and rested on the ground automatically. Boolean groups (union / intersect /
  subtract, curved and faceted) carve real CSG holes with per-fragment styling, and six light
  types — directional, ambient, point, spot, area, and emissive — drive shading, reflected light,
  a terminator dip, and controllable cast shadows with real anatomy (contact collar, umbra wedge,
  penumbra), including shadows landing on other objects in the receiver's own fill style.
- **3D Scene fill styles, unified and audited.** Roughly 35 tone/fill laws — ladder, crosshatch,
  spiral, contourSlice, voronoi web, and the twelve pen-width RIBBON laws among them — were
  fixed to shade correctly on curved surfaces, including a torus-wide inverted-normal bug that had
  silently deleted 40-58% of several laws' output. The Fill Style picker also collapsed 13
  near-duplicate options into 5 canonical entries (48 → 35 total); saved documents resolve to the
  canonical option automatically with no change to any drawing.
- **Pen-width stroke fill.** Variable-width tone laws now build a true pen-width outline, clipped
  exactly to the visible silhouette, instead of asking the renderer for an unplottable fatter
  line. A new `strokeFillStyle` control (spiral / concentric / serpentine / contourParallel)
  chooses how the interior fills.
- **Draw Order and a plot-physics readout.** The on-canvas colour preview, playback, and exported
  SVG now agree on pen order, and the Document Overview shows a per-pen ink/time breakdown of the
  plot.
- **Stroke Divisions editor**, with a pen-assignment mode (Cycle / Random / …) for multi-pen
  divided strokes.
- **Industry-parity Live Corner styles** — Round, Inverted Round, and Chamfer — with live
  freeform corner dragging.
- Also: paint-bucket venn faces for overlapping shapes, `.vectura` schema versioning, and a
  coverage-threshold ratchet in CI.

### 1.3.99
- **3D Scene — the ladder-family fill styles no longer skip alternate rulings on flat-toned
  surfaces.** Ladder, Fine Ladder and Phase Fine Ladder used to select a subset of a fixed grid on
  a cone, cylinder, capsule barrel or any evenly lit region, drawing doubled-width white gaps with
  no shading behind them. Rulings now place continuously, and the spiral no longer drops whole
  turns. A related over-inking regression in crosshatch's second family, found while closing this,
  is also fixed.
- **3D Scene — several curved-surface and contourSlice fill defects fixed:** the master grid's
  sparse (low-Density) end on curved primitives now actually opens up instead of drawing the same
  ruling count from Density 1 to 49; chart-walked tick and dash marks bend with the local surface
  instead of drawing a straight chord (torus ticks no longer read as straight spoke fans);
  originSpiral respects the plot floor on torus and cone; a ground plane (or any single-orientation
  faceted object) now tracks Density properly instead of a fixed ruling count; thin sliver faces on
  curved primitives get a genuine spiral curl instead of a near-straight stub; and contourSlice
  rings snap onto the true analytic surface, fixing torus ring fragmentation and open buckyball
  rings. **Origin Spiral now greys out with a "no effect here" note on a torus** in the Fill Style
  picker, instead of silently producing a defective plot — saved documents that already picked it
  are unaffected.
- **3D Scene — cast shadows can land on other 3D objects, in the receiver's own fill style**, and
  overlapping shadows from multiple casters darken through a genuinely tighter ruling pitch instead
  of drawing invisible duplicate lines. Off by default (`shadow.shadowReceiveOnObjects`).
- **3D Scene — the Fill Style picker roster collapses 13 near-duplicate options into 5 canonical
  entries plus a sub-parameter, 48 options down to 35, with no change to any option's rendered
  output.** A saved document that named one of the folded options resolves it to its canonical
  survivor plus the matching parameter on load — the drawing is unchanged either way.
- **Known open:** a residual streak defect on five self-crossing ribbon fill laws
  (`interlockWeave`/`onePenDown`/`trochoidLoop`/`ampSpacing`/`weaveDepth`) is measured but not yet
  fixed; contourSlice's ink-merging at a torus/sphere's saddle and pole points is improved, not
  eliminated; and the shadow-receive footprint projector above is tested but not yet reachable from
  any real scene.

### 1.3.85
- **3D Scene: a new scene arrives with ink on it.** Inserting a 3D Scene seeded a **box** under the
  **wireframe** mapper, and that pair puts no ink on the object at all — wireframe never reaches the
  surface-fill emitter, so the object drew only its structural edges, nine straight lines on a cube.
  A freshly dropped scene composed 113 paths of which **zero** were the object's surface (100 were
  the ground's cast shadow, 4 the ground quad), and on canvas it read as an empty cube outline. The
  seed is now a **sphere** under **hatch**, resting on the ground, so lighting, tone and the mapper
  are visible the instant the object appears. Box and wireframe are unchanged and stay one click
  away — the Add Objects shelf and the object Style flyout. The scene-scope fallback deliberately
  stays wireframe: it is what the ground fixture resolves to, and hatching it floods the ground quad.

### 1.3.84
- **Draw Order: the colours, the playback and the exported SVG finally agree.** The on-canvas
  gradient sorted every optimized path globally by its line-sort order and ignored pen grouping,
  while both playback and export finish one pen before swapping to the next. Export is the
  authority — a plotter cannot swap pens mid-sweep — so the gradient had been promising a
  top-to-bottom pass the pen would never make. All three now read one plot sequence. Two related
  faults went with it: with stroke divisions on, the overlay and the reveal were looking at
  different path objects, so the gradient never revealed in lock-step; and the optimizer ran one
  layer at a time when no explicit config was passed, quietly demoting "Combined" and "Per Pen"
  grouping to per-layer.
- **Draw Order: the overlay is pinned to where the ink actually lands.** A previous attempt at the
  fix drew the coloured preview offset from the real artwork, with stray segments in empty corners
  of the canvas, and the test suite never noticed — every draw-order test checked the *order* of
  paths, none checked their *position*. There is now a regression test that records what the canvas
  draws with the overlay off and on, and fails if the overlay puts ink anywhere the artwork did
  not.
- **Known gap: 3D scenes still have no draw order.** A scene's composed geometry lives on the group,
  which is never an optimization target, so no scene path carries a line-sort order. Rather than
  colour composition order as if it were plot order, the Draw Order overlay leaves scenes alone.
  Giving scenes a real draw order (and a non-empty SVG export) is tracked separately.

### 1.3.83
- **3D Scene: the border is a real outline again.** Style ▸ Border drew each mesh edge as its own
  two-point segment and offset it along its own screen normal, so the outline broke at every shared
  vertex — and raising Fidelity only made it worse. 104 of 112 border paths were two-point straight
  sticks, which no curve fitter can smooth, so Curves and Smoothing had nothing to work on and the
  border came out lumpy. The border is now chained on mesh topology and offset as one polyline, so
  it is contiguous at every Fidelity and a torus seen face-on keeps both of its loops.
- **3D Scene: the plain silhouette stops fragmenting.** Same cause on the Border-off path — the
  0.6 mm emission floor judged each segment instead of the outline. A sphere lost 92 endpoints at
  Fidelity 60 and a capsule outline shattered into 18 pieces; both are now unbroken at every
  Fidelity, while the sub-millimetre whiskers the floor exists to cull are still culled.
- **3D Scene: line output splits by role.** The Object tab's Curves / Smoothing / Simplify now
  govern the **border** — silhouette, creases, face outlines — and a new **Fill lines** group on
  the Style tab governs internal fill lines, so a crisp outline over softly fitted hatching is
  finally expressible. A new **Style ▸ Fidelity** sets sampling density *along* each fill line; the
  Object tab's Fidelity still sets mesh tessellation.
- **3D Scene: shadows get anatomy.** Shadow ▸ Layers (Off / 2 / 3 / 4) built nested inset rings
  that read as a flat blob. It now builds shading in stages — a contact accent at the base, a
  retreating umbra wedge, graded penumbra, a dissolving tail — redistributing ink rather than
  adding it. Cast shadows meet all fifteen of their design criteria; object shading is much
  improved but still under review. Reflected light and a terminator dip are new, a cube's faces now
  order correctly by incident light, the faceted highlight treatments are distinct marks again, and
  Density is live on curved objects (ball fill ink 3001 → 6618 mm across Density 10 → 100).
- **3D Scene: labels that tell the truth.** Shadow "Falloff" is now **Softness**, the highlight
  "Keep" is now **None** (and hides the rows it never used), and the Geometry rows name the
  quantity they show — an 80 mm torus was 125 mm across. No saved document changes.
- Also fixed: a Buckyball is built at the Radius it states (it was 13.1% under), expanding a scene
  monolith no longer drops a scene-scoped fill, and every contextual-task-bar dropdown now opens
  away from the nearest viewport edge with its caret pointing the right way.

### 1.3.0
- **Parameter-space morphing.** The Morph modifier now interpolates two same-algorithm children's
  *parameters* per step and regenerates real geometry instead of blending baked polylines — rotated
  or resized copies morph through true in-between transforms, and 3D rotation params tween cleanly
  instead of tangling. A new `Pair Paths` multi-path strategy pairs paths across children by
  centroid + size correspondence and is now the default, replacing the old blob-averaging fallback.
- **One curve system.** Curves, Smoothing, and Simplify were eight, five, and six independently
  drifted implementations spread across the canvas, exporter, and editor. They now share one
  path-drawing module and one real Bézier fit computed in the engine, so the preview, export, and
  plotter can no longer disagree — and output shrinks (Rings −96%, Harmonograph −73%) instead of
  ballooning the way the old draw-time quadratics did.
- **3D rotation gizmo, rebuilt.** Three axes (amber/violet/cyan, no more backing-disc blob) on
  every 3D algorithm, with real Rotate Z support added to Polyhedron and Raster-Plane.
- **Raster-Plane hidden-line fixes.** See-Through now shows occluded slices as dashed lines instead
  of deleting them; Mesh and Topography get true analytic hidden-line removal; Lines-as-Planes
  curtains clip exactly at their border with no leaked ink.
- **Every parameter control now speaks one language.** Sliders, dials, and toggles across the app
  share one component library, one changed-from-default marker, and one-click reset.
- Dozens of smaller fixes: welded script-font outlines, left-aligned text no longer drifting while
  typing, angle-dial corruption on non-[0,360] domains, keyboard shortcuts leaking through open
  modals, and CI hardening (a birpc RPC-timeout tolerance and real coverage instrumentation).

### 1.2.69
- **Terrain: hidden lines stop poking through the ridge in front of them.** Terrain used the same
  occlusion slack that caused the Raster-Plane whiskers — up to 12.8px of line drawn *inside* the
  terrain it should have been behind. Occlusion Bias now defaults to 0 (clip exactly at the
  silhouette); nothing is lost but the protruding ink.
- **Two-point perspective converges again.** Terrain's default preset was quietly pinning the
  vanishing points to the canvas edges, which flattened two-point mode into a rectangle with no
  perspective at all. The curated vanishing points are back, and a new guard stops any preset from
  pinning a value for a control it does not even show.

### 1.2.68
- **Raster-Plane: See-Through makes the planes see-through instead of deleting them.** With **Lines
  as Planes** on, ticking **See-Through** used to throw the slices away — the vertical planes
  vanished and you were left with the bare top profiles. It now does what it says: the same slices,
  occluded the same way, with everything hidden behind them drawn as dotted lines. You see exactly
  where each plane stands inside the solid. Works for both a solid slab and free-standing slices,
  so **Plane Width** — which See-Through used to ignore — now applies there too, alongside
  **Occlusion Bias**.

### 1.2.67
- **Changed parameters are marked, and one click resets them.** Any control sitting away from its
  default now carries a small dot — including values you never set yourself, because a preset
  carried them or enabling a mode seeded them. Click the dot to put that one control back.
- **Presets stop shadowing the defaults.** A factory preset now carries only the values it
  deliberately curates instead of a full 50+ key dump, so the app's defaults are the defaults —
  no invisible overrides. Your presets and layers look exactly as before.

### 1.2.66
- **Raster-Plane: Lines as Planes now starts thin, with no occlusion slack.** Plane Width defaults
  to `1` — free-standing curtains are the look the mode exists for. Ticking **Lines as Planes** no
  longer seeds an Occlusion Bias of 1.5, which was the largest single cause of lines poking through
  the curtains in front of them (over a pixel of protrusion). All five shipped Raster-Plane presets
  were zeroed to match; the `Crater` preset went from 925 breakthrough points to none.

### 1.2.65
- **Raster-Plane: Lines-as-Planes stop exactly at the curtain border.** With See-Through off,
  every row used to leak a little ink through the curtain in front of it — hooks and whiskers
  along each border, worst at thin Plane Widths. **Occlusion Bias** now defaults to `0`, which
  means "clip exactly at the silhouette"; the old `0.5` default *was* the slack that let a
  farther row poke through. The slider stays for anyone who wants grazing lines kept whole.
  Clipped lines also now end precisely *on* the border rather than a fraction short of it, so
  the fix doesn't trade hooks for gaps. Bars, Mesh and Topography are unchanged.

### 1.2.64
- **Raster-Plane: Mesh and Topography get true hidden-line removal.** With See-Through off, the
  wires are now clipped against the surface itself instead of only back-face culled, so a valley
  behind a hill no longer draws through it. The clip is exact (analytic, not rastered): each wire
  is split precisely where it crosses the surface's silhouette, so lines end on the edge with no
  protruding stubs, no chewed crests, and no gaps at an overlap join. See-Through output is
  unchanged.

### 1.2.59
- **Raster-Plane: hidden lines stay hidden.** Lines-as-Planes occlusion order now derives from
  each slice's plan position instead of its sampled height, so back rows no longer break through
  front curtains on high-contrast sources (worst at narrow Plane Width). Fix applies to cardboard
  slices, the solid slab, and plain ridgelines.
- **Raster-Plane: Map Blur works in every mode.** The blur now smooths the height source at the
  sampler, so Relief Lines, Mesh, and Bars benefit — not just Topography. Blur 0 stays
  byte-identical to previous output.
- **Raster-Plane: Map Type "Normal" is real.** Tangent-space normal maps now reconstruct height by
  integrating the encoded slope field (cached per source), replacing the old placeholder transform.
  Flip Y is the green-channel convention switch.

### 1.2.40
- **Type tool gets a live web font, per-pair kerning, and an Outline Text action.** New Type-tool layers
  now default to a vendored Inter web font parsed at boot, so they're editable with real letterforms
  the instant you start typing. Kerning gains a per-pair manual override alongside the existing uniform
  tracking, and the context bar can convert a text layer straight to its outline.
- **Eyedropper gets a sampling loupe.** The color picker and pen-picker popover's eyedropper now shows a
  magnified preview circle that follows the pointer while you sample a color.
- **Minimal-anchor path re-trace.** A new geometry op re-traces a bezier contour into the fewest
  editable anchors that reproduce it within a sub-pixel tolerance, surfaced through the renderer's node
  overlay.
- **Fixed:** cutting a closed path with the scissors tool no longer silently re-closes it on the next
  selection refresh.

### 1.2.39
- **Tools Parity — feedback pass (15 fixes).** **Shift/Cmd-click** now multi-selects (and a Shift-marquee adds to the selection); **isolating a group** locks selection to that group until you press Escape. The **contextual task bar** gets a working drag handle (it follows your pointer now), **Font / Font Style dropdowns** with carets that open beneath the control, a **Point Type ↔ Area Type** toggle, and a **"Show Properties panel"** action that opens the Text panel and hides the ABOUT blurb. The **edit-path** buttons now light up based on what you select (one anchor → remove / cut / convert; two endpoints → connect), and **Smooth** opens a live rounding slider with Done + Auto. Every right-click and task-bar command is now also in the top menu — including a new **Object** menu and a **Contextual Task Bar** toggle under View. Each **pen** gets its own stroke-weight slider and number box; the standalone stroke-weight menu is gone. Plus: context-menu **Flip** now actually redraws, and smart-guide labels stop drifting on Retina displays.

### 1.2.38
- **Tools Parity — Phase 3 (final).** The finishing lanes land: the Transform section gains editable **X / Y / W / H** fields (with a link-ratio toggle and per-anchor X/Y in Direct-Selection) plus **Flip Horizontal / Vertical** buttons; the Text panel's font picker **live-previews a family on hover** and swaps the size scrub for a real **size-preset dropdown**; a rail **"…" All Tools drawer** lists every tool grouped by category with a grid/list toggle and rail cross-highlighting; and **right-clicking the canvas** opens a context menu of the usual verbs (Duplicate, Delete, Group, Isolate, Simplify, Smooth, Flip, Transform). A new **Align centers (both axes)** button snaps a selection concentric in one step, and multi-selections with differing stroke weights now show a **"mixed"** indicator. This completes the Tools-Parity effort across all 13 lanes; no AI tooling anywhere.

### 1.2.37
- **Tools Parity — Phase 2: the Contextual Task Bar.** Selecting an object now floats a small **contextual toolbar** below it with exactly the actions that make sense — edit path, pen, **stroke weight** and **Simplify** inline sub-modes, **shape properties** (corner radius / side count) for live rectangles and polygons, group / align / isolate, and text. Double-clicking into a group shows an **isolation breadcrumb** across the top of the canvas so you always know how deep you are and can step back out one level at a time. The bar's enabled state and pinned position persist with your document and preferences. Toggle it under Document Setup → Guides & Display; no AI tooling anywhere.

### 1.2.36
- **direct-manipulation editing (Phase 1).** A big foundation drop toward parity with pro vector tools: an **8-handle selection box** (edge-midpoint resize), **Flip Horizontal / Vertical**, **object-to-object smart guides** with labeled magenta guides + live `dX/dY` chips, a full **Stroke Options** surface (caps / joins / miter / align / dashed lines), an anchored **Pen Picker** popover, **Simplify / Smooth / anchor** path verbs, **Outline Text** (a Text layer → per-glyph editable paths), and a **contextual hint bar** with live tool / zoom / rotation readouts. Most of these become one-click actions in the upcoming floating Task Bar; no AI tooling anywhere.

### 1.2.35
- **Bold edges are now clean at any zoom.** The tiny notches along bold letter silhouettes came from coarse join-disk sampling in the band build (a geometry bug older than the banded bold itself); adaptive arc resolution removes them — and as a bonus makes first-render of bold text ~6× faster.

### 1.2.34
- **Bold text coverage, mathematically honest.** The bold band is a pen-disk sweep, so a round pen can reach every point of it — sharp junction corners included. The fill now honors that: 22/26 letters measure exactly 0.00% uncovered, the rest are within a hair of measurement noise at a single junction pocket.

### 1.2.33
- **Bold text now plots truly solid.** Fixes from in-app review of the banded bold: interior passes no longer vanish on curved glyphs (the hollow-ring look), the letterform silhouette is bump-free, bowl spines are fully inked, and pass spacing now follows your **actual pen's width** (changing a pen's width regenerates text that uses it).

### 1.2.32
- **Type fills gain the full Paint Bucket control set.** The Text panel's Fill tab used to offer only five fill types (Hatch / Spiral / Dots / Stripe / Cross-Hatch) and a density slider. It now shows the **same variant grid and per-variant parameters as the paint bucket tool** — every fill type (Hatch, Wave, Dots, Contour, Spiral, Radial, Polygonal, Truchet, Maze, Stripes, Weave) with its complete set of knobs — because both surfaces render from one shared module and pour through the same fill engine. The Text-only main Angle dial, Fill Offset pad, and Inset control are kept alongside it.

### 1.2.31
- **Google Fonts are listed by popularity.** The web-font picker now leads with the most-used families (Roboto, Open Sans, Lato, Montserrat, …) and falls back to alphabetical for the rest; the Built-in single-stroke faces move below the Google Fonts section.

### 1.2.30
- **Built-in bold plots as one snaking, gapless stroke.** Heavier weights of the built-in Vectura font used to draw stacked parallel copies of every stroke, which crossed into doubled-ink lattices at junctions (the t crossbar, the e bar) and splayed open at terminals. Each glyph is now swept into a single welded **band** and filled with **concentric passes stitched into a continuous snake** — junctions weld clean, terminals get round caps, and the ink edge lands exactly on the letterform. A new **Ink Overlap** control (Text panel → Stroke, default 15 %) sets how much adjacent passes overlap as a fraction of the pen width: spacing is `penWidth × (1 − overlap)`, so the fill is gapless at your actual pen size.

### 1.2.29
- **Editing the Text panel specimen no longer swaps fonts.** The live traced letterforms stay visible while you type in the specimen; the CSS stand-in stays hidden.

### 1.2.28
- **Built-in font curves are now truly smooth.** The Vectura stroke font's bowls, arcs and splines render as native béziers instead of faceted chords — designed curves read smooth at any size while stems and serifs stay faithfully sharp.

### 1.2.27
- **Edit web-font text on the canvas.** Point and Area type set in Google Fonts faces now supports full on-canvas editing (caret, selection, typing), exactly like the built-in face.

### 1.2.26
- **Bolder built-in text stays legible.** Heavier weights of the built-in Vectura font draw as extra pen passes; those passes now **widen each letter's advance** so stems don't merge, and their thickness is **optically clamped by size** so small text keeps open counters while large caps still get the full weight. One pure metric source (`StrokeFont.weightMetrics`) drives both.
- **Fill Angle dial now matches the plot.** The text Fill Angle dial drew hatch lines *perpendicular* to the needle — a "/" pick rendered "\". The canvas fill and the panel specimen now both draw parallel to the dial. Also fixes a winding-epsilon glitch on glyphs that fall back to coarse contours.

### 1.2.25
- **Convert text between Point and Area type in one click.** A conversion dot at the right edge of a selected text layer toggles the mode — a **hollow ring** for point type, a **filled dot** for area type. Point→area frames the text at its current size (it stays put, now wrapping); area→point unwraps.

### 1.2.24
- **Area Type frames resize and reflow.** Dragging a corner handle on an area text layer resizes its **frame** and re-wraps the text live at constant point size (it no longer scales the glyphs). When text overflows the frame, a red **"+"** out-port appears at the bottom-right, just like professional area-type tools. Undo restores the prior frame.

### 1.2.23
- **Area Type — draw a text box on the canvas.** With the Type tool, a plain click still makes point type; now a **click-drag** creates an Area Type frame the size of the drag, and text typed into it **word-wraps** at the frame width at constant point size. Wrapped area text is fully editable (caret, selection, insert, delete) and round-trips through save/load.

### 1.2.22
- **Text underline & strikethrough, refined.** Strikethrough now sits at each typeface's **optical midpoint** (the centre of the x-height) instead of a fixed line that read too low. Selecting a decoration reveals its own controls — both underline and strikethrough get a position offset, a pen **Weight**, a **Thicken Mode** (Parallel / Sinusoidal / Snake / Hatch / Cross-Hatch), and a **Line Style** (Solid / Dashed / Dotted / Dash-Dot / Long Dash / Dense Dots). Underline also has **Descender Breaks** with a **Break Padding** slider that opens a gap *centred on each letter tail* (g, j, p, q, y…). All Caps ↔ Small Caps and Superscript ↔ Subscript are now mutually exclusive, the Small Caps / Superscript / Subscript button icons read clearly, and a new Text layer starts as `Vectura`.
- **Plots now follow reading order by default.** The default **Line Sort** plot order changed to **As drawn**, so art plots in the order it was authored — a word plots left-to-right instead of hopping between height bands. The old travel-minimizing sorts (Nearest / Greedy, with horizontal / vertical / radial banding) are still available in the export **Line Sort** card. Also fixes the Export SVG **"Line Sort Print Order"** gear opening an **empty settings pane** when a Text layer was the active (or only) layer.

### 1.2.21
- **Redesigned Text panel.** The Text layer gains a dedicated tabbed panel — **Type / Layout / Stroke / Fill** — with a live specimen preview that *is* the editable text field (type straight into the preview). New typographic controls: vertical/horizontal scale, manual kerning, baseline shift, per-character rotation, all-caps and small-caps/superscript/subscript, underline & strikethrough, indents and paragraph spacing, justification, font weight, and fill inset/offset placement — backed by a rich font picker over the full Google Fonts catalog. (OpenType features beyond standard ligatures, and hyphenation, are surfaced but not yet active — they need a richer font shaper / a wrap width.)

### 1.2.20
- **Contour fills smooth into bezier curves.** Contour rings are extracted from a grid distance field, so they carried sub-cell stairsteps on every plotted letter. A new **Bezier Curves** toggle + **Smoothness** slider in the Fill panel rebuilds each ring as a native cubic curve (decimated to grid scale first, so it can't bulge into a counter). Both the fill and outline **Bezier Curves** now default on for the smoothest letterforms.

### 1.2.19
- **Prism renders cleanly in Faces → Front.** The prism's side faces were wound inward, so selecting *Faces → Front* culled the near sides and drew the far ones — leaving gaps. The sides are now wound outward like every other solid; antiprism, caps, and other solids are unchanged.

### 1.2.17
- **Polyhedron gains four swept-profile solids — Cone, Frustum, Cupola, and Star Prism.** They extend the existing side-count sweep family (flat polygon, prism, antiprism, bipyramid): Cone is a faceted pyramid, Frustum a truncated pyramid with a new **Taper** control, Cupola lifts a 2n-gon base to an n-gon top, and Star Prism extrudes a star profile with a new **Star Inset** control. Also fixes concave-face shading — `faceNormal` now uses Newell's method, so the Star Prism caps (and any concave face) get a correct outward normal instead of an inverted one. Existing solids are byte-for-byte unchanged.

### 1.2.16
- **Contour fill is clean on every typeface.** Contour rings are now traced from a distance field (chamfer transform + marching squares) instead of polygon offsetting, which tangled into chaotic geometry on script/display faces and at high density. Rings now follow each letterform cleanly, fill evenly, and stay bounded at any density — on uniform, high-contrast, and connected-script faces alike.

### 1.2.15
- **Contour fill now fills every letter.** Counter-less letters (V, E, C, T, …) used to come out nearly blank under a Contour fill because the ring spacing was sized to the whole letter rather than the stroke; thin strokes now carry several concentric rings while thicker shapes are unchanged.
- **Type fills are watertight on connected scripts too.** Building on 1.2.14, cursive faces whose letters join (Pacifico, Dancing Script, Great Vibes, …) now fill their counters cleanly. Text fills use the **nonzero winding** rule that glyph outlines are designed for, so overlapping joined strokes merge into solid ink while the holes inside letters stay empty — with no change to any other typeface or fill. Verified across 11 typefaces (5 connected scripts) × 15 fills × 4 words × 3 densities with zero counter bleed.

### 1.2.14
- **Type fills are watertight across every fill type.** Filling text used to be inconsistent — dots filled the holes (counters) inside R/A/O, contour drew only the first letter, and scribble left whole letters empty. Every fill type (dots, contour, scribble, halftone, voronoi, weave, and the rest) now carves letter counters correctly, fills every letter, and behaves identically to hatch and wave. Hairline-walled letters on high-contrast and script faces (Playfair, Lobster) fill cleanly instead of vanishing. Verified across 8 typefaces × 15 fills × 4 words × 3 densities with zero counter bleed.

### 1.2.10
- **Raster-Plane base noise now dials up real relief.** The Image (Base) layer's **Field Weight** used to flatten the surface into a binary mask when you turned it up; it now scales the actual 3D relief height, so cranking it raises towering relief while keeping the smooth gradient — and its range widened so you can push it much further. **Bars** mode now defaults to **See-Through OFF**, rendering as a watertight solid relief instead of a hollow wireframe.

### 1.2.9
- **Text typography overhaul.** The Font experience is now first-class. The default Text layer ships on a vendored **Inter** face that renders offline (headless/offline falls back to the built-in `sans` stroke font, so baselines are unchanged). The picker previews each Google family **in its own typeface** and each built-in face as an inline stroke sample, with search on both tabs; switching fonts no longer flashes the built-in placeholder before the real outlines arrive. New outline options: an opt-in **Bezier Curves** toggle that exports native cubic curves (handles nudged to 0/90/180/270°) with a **Smoothness** control; **stroke emphasis** via *Outline Weight* + *Thickening Mode* (Parallel/Sinusoidal/Snake, shared with Harmonograph/Rainfall); **pattern fills** of glyph interiors using the full shared fill engine (every fill type, holes carved automatically) for fill-only or filled-and-outlined type; and a **Plot Order** control that defaults to drawing left-to-right.

### 1.2.8
- **Text can now use any Google Font.** The Font control is a two-tab picker — *Built-in* keeps the five single-stroke faces, and a new *Google Fonts* tab searches the full ~2000-family web catalogue and traces a chosen family's glyph **outlines** into pen-ready polylines (the fill and optimization systems then treat them like any other geometry). The selection is stored as `google:<slug>` so it survives save/load. Catalogue and font files load lazily and cache locally; while a family is still downloading the layer shows the built-in stroke font and swaps to the real letterforms when its outlines arrive. The default Text layer still ships on the built-in `sans` face, so existing presets are unchanged.

### 1.2.5
- **Raster-Plane Bars render as a clean solid heightmap relief** when See-Through is off. The bars used to draw as hollow wireframes you could see straight through. They now use analytic hidden-line removal — a cell draws a top edge only where a neighbour is shorter (touching equal cells merge, no internal walls) plus each camera-facing step's exposed riser, and every edge is clipped against the bars in front of it. The result is clean plotter-ready line art with no see-through, no internal walls, and no floating fragments at any angle. See-Through on still gives the transparent wireframe.

### 1.2.0
- **A large feature release.** A **universal preset system** lands across every algorithm — a thumbnail gallery, one-click Save with a dirty-state pip, two-way folder-sync to disk, and a portable bundle. A new **Morph Modifier** blends 2+ layers into graduated in-between shapes with group/child isolation. **Pendula** debuts — a kinetic-harmonograph studio with a Motion Rack of bakeable LFOs, machine types, a pop-out Virtual Plotter, and Export Animated SVG — and **Harmonograph** gains presets and a live plotter. **Petalis** is overhauled with real petal geometry, a thumbnail gallery, Bloom/Asymmetry/Cupping macros, venation, and ~10–12× faster generation. Four new **3D algorithms** arrive — **Spiralizer** (coils lines/markers around a surface or a DNA-style helix), **Topoform** (primitive/STL mesh wireframes and depth contours, with Scene Lighting and a Specular Highlight), **Polyhedron** (Platonic/Archimedean solids and STL meshes), and **Raster-Plane** (a height source projected as relief, mesh, topography, or bars) — sharing STL import, perspective projection, and four rendering powers (depth cueing, silhouette emphasis, hidden-line removal, Lambert hatching). **Terrain** gains a **Free 3D** projection mode with floating-horizon hidden-line removal and a fully reworked river-hydrology pipeline (real drainage networks instead of "drips"), and its Octaves/Lacunarity/Gain controls now work. **Wallpaper** becomes gallery-first with one-click style cards, a "surprise me" dice, and on-canvas handles. Plus version-stamped cache-busting so JS/CSS changes always take effect, and a masking fix so masks no longer distort curve-based algorithms.

### 1.1.10
- **Meridian cleanup chain — closed.** `_ui-legacy.js` (drained across units 1.5–1.10) and `styles.css` (drained across units 2.1–2.7) are both deleted. Every `var(--color-*)` reference under `src/` was rewritten to `var(--ui-*)`, the classic-skin alias maps were inlined and the `--color-*` defaults dropped from `components.css`, and the `data-theme` root mirror attribute is gone. New CSS now lands exclusively in `src/ui/skin/`.
- Added **bezier handle editing in the pen reticule subtool** — direct-select an anchor to drag its handles, with snap-to-origin (5 px) and handle-collapse-to-anchor behavior.
- Added **direct-select drag-to-merge anchors** — dragging an anchor onto another anchor on the same path merges them; also fixes `sourcePaths.meta.anchors` being silently lost through Undo/Redo and `.vectura` save/load.
- Replaced the **Topo algorithm icon** with a new brand mark.
- Fixed **scissor on closed pen paths** — no more spurious extra split near the start anchor.
- Fixed **recurring subagent termination** during `npm run test:e2e` runs.

### 1.1.0
- **Wallpaper groups — correctness pass.** Nine of the 17 wallpaper groups (`pmg`, `pgg`, `cmm`, `p4g`, `p3`, `p3m1`, `p31m`, `p6`, `p6m`) were producing partial coverage, double-covered regions, or asymmetric overlaps from misplaced ops or wrong fundamental-domain shapes. All 17 now tile the cell exactly once, verified numerically.
- Added **Domain scale** slider (0.30–2.00×) on every wallpaper mirror — scales the clip polygon around its centroid for intentional gaps (`<1`) or overlap (`>1`); 1.00 keeps exact tiling. Composes with all 17 groups.
- Added **Tile layout v1/v2 toggle** on `p3`, `p3m1`, `p4g`, `p6`, and `p6m` — keeps the corrected v2 as default but recovers the pre-1.1 v1 aesthetic on demand (canonical "alternating triangles" for p3, open spacing for p3m1/p4g, dense overlap for p6/p6m).
- Refactored: extracted the 320-line mirror-modifier panel out of `_ui-legacy.js` into its own module at `src/ui/panels/mirror-panel.js`.

### 1.0.0
- **First stable release.** From here on, breaking changes follow semver.
- Added **welcome-screen "take the tour" CTA** — gradient ghost button kicks off onboarding from a cold start.
- Added **toolbar dock-and-drag anchoring**: grabbing a docked toolbar's drag handle places the handle directly under the cursor (no snap-to-corner, no jump from float-vs-docked size differences, no clamp at viewport edges).
- Fixed **mirror children unlock when parent is deleted** — children that auto-locked on entry are restored to an editable state on parent deletion.
- Fixed **manual version bumps no longer get double-stomped** by the auto-patch hook when `package.json` is already staged.
- Fixed **left/right pane flicker and snap on page load** and **toolbar flicker on initial paint**.
- Fixed **GitHub Pages deploy** — added `.nojekyll` so Jekyll stops stripping `_ui-legacy.js`.
- Changed **onboarding tour rebuilt** around an extensible step engine with `When.*` completion factories, multi-phase steps, and a draggable popover (`movable: true`); content rewritten across all 7 steps.
- Changed **disclosure chevrons unified** on the Lucide `chevron-down` glyph with directional rotation.
- Internal: drained ~100 delegator stubs from `_ui-legacy.js` across panels, persistence, shell satellites, pens, pane-left, export-svg, modals, shortcuts, and grouping methods (continuation of the Meridian Blue UI architecture refactor).

### 0.9.10
- Added **Meridian Blue** skin family (Dark / Light / Lark) — fourth, fifth, and sixth shipping skins, sourced from `themes-mockup.html`. Space Grotesk + JetBrains Mono typography, tighter pane geometry, slider/dial release halos, indeterminate progress bar, and family-scoped petal/pattern designer chrome.
- Added **skin-authoring SDK**: `npm run skin:new -- <id>` scaffolds a new skin from `src/ui/skin/_template.css`. Full guide at `docs/skin-authoring.md`. New skins ship with one CSS file + one manifest entry — no JavaScript edits.
- Added **empty-state illustrations** in the layer list and pattern fill panel (monochrome SVGs sourced from `--ui-muted`).
- Added **indeterminate progress bar** wired into save / SVG export / engine generations exceeding ~200 ms.
- Added **reduced-motion compliance pass**: every keyframe in `motion.css` has a matching `prefers-reduced-motion: reduce` fallback paired with a universal `*, *::before, *::after` guard.
- Refactored UI from a single 16k-line `ui.js` into ~60 satellite modules under `src/ui/{shell,panels,components,overlays,modals,menus,skin}` while keeping the legacy class as a thin orchestrator. Renderer's `getThemeToken` cache supports both `--ui-*` and legacy `--color-*` aliases for cross-skin compatibility.

### 0.9.0
- Added **mirror modifier "Expand to Folder"**: each mirrored path becomes its own editable shape layer.
- Added **mirror-axis path joining on expand**: source/reflection pairs that share an axis endpoint are auto-joined into one continuous path, cutting pen lifts at every axis crossing.
- Added **layer grouping and ungrouping** via the layer panel action menu.
- Fixed **Add Layer ▾ → Mirror Modifier Group** to wrap the current selection by default (now matches `Insert > Mirror Modifier`).
- Redesigned scissor/cut subtool icons; updated pattern fill, terrain, trash, and mask-source icons.

### 0.8.27
- Added **custom canvas cursors** for Selection (V), Direct Selection (A), Pen (P), and Fill (F) tools.
- Added **Fill loupe overlay**: paint-bucket cursor + 96 px circular magnifier (~4×) that flips quadrants near edges.
- Added **Line shape primitive** (`U`): drag two endpoints, Shift-snap to 45° increments.
- Fixed **XSS via imported SVG pattern tile**: new shared `Vectura.SvgSanitize.sanitize()` strips `<script>`, `<foreignObject>`, all `on*` attributes, and `javascript:` hrefs.
- **Toolbar consolidation**: Rectangle, Oval, Line, and Polygon share a single long-press shape group button.

### 0.8.0
- Added **Lark theme**: dark UI with white canvas, purpose-built for a plotter-on-paper workflow.
- Added **Algorithm Drawing Tool** with a dedicated subtool submenu.

### 0.7.0
- Added **Terrain** algorithm: heightfield-driven scanlines with Top-down, One-point, Two-point, and Isometric perspectives; ridged-multifractal mountains, V/U-profile valleys, steepest-descent rivers, ocean clamping, and six style presets — all with full Noise Rack integration.
- Added global dark/light theme toggle and full-shell CSS-variable theming.
- Added `Insert > Mirror Modifier` container with a full mirror-axis stack, dashed canvas guide overlays, per-axis show/hide/lock/reorder controls, and mirrored closed-mask silhouette support.
- Added Rectangle, Oval, and Polygon shape tools with editable expanded layers and shape-aware corner-rounding handles.
- Added parent masks: visible mask parents clip their full descendant subtree on canvas and in SVG export, with optional `Hide Mask Layer`.
- Added redesigned Export SVG modal with large left-side preview, right-side settings panel, and preview zoom/pan controls.
- Added custom Pattern registry: local library + project-carried tiles, `.vectura` round-trip, `Import SVG Tile`, live 3×3 seam-validation preview, and `Fill`/`Erase Fill` toolbar tools.
- Added Document Setup unit switch (Metric/Imperial) with unit-aware paper, margin, stroke, and tolerance controls.
- Fixed Undo/Redo for all layer-structure edits: grouping, reparenting, masking, modifier/container changes, and structural selections all round-trip correctly.
- Improved accessibility across all UI: `prefers-reduced-motion`, `aria-live` toasts, modal focus management, visible focus rings, and a minimum 11 px text-size floor.

### 0.6.80
- Relaxed the post-occlusion reconnect rule so verticals can disappear behind a ridge and reappear where they become visible again.

### 0.6.79

<details>
<summary>Older releases (0.6.78 and earlier)</summary>

### 0.6.78
- Fixed the Layers-panel `Clip` trigger so the clipping-mask popover opens reliably in the saved masking workflow.


### 0.6.77

### 0.6.76

### 0.6.75

### 0.6.74

### 0.6.73
- Added a masking-specific SVG visual baseline and gave the new masking checkboxes explicit `id`/`name` wiring.

### 0.6.72
- Added live non-destructive layer masking for silhouette-capable layers, including layer-row `Mask` controls, mirrored left-panel masking controls, optional hidden mask-parent artwork, and `Convert To Geometry` materialization into expanded lines.

### 0.6.71

### 0.6.70

### 0.6.69

### 0.6.68

### 0.6.67

### 0.6.66

### 0.6.65

### 0.6.64

### 0.6.63

### 0.6.62

### 0.6.61

### 0.6.60
- Added Petal Designer silhouette picking in overlay mode.
- Made the `Inner Shape` / `Outer Shape` profile editor cards explicitly clickable selection targets.

### 0.6.59
- Replaced the remaining Petalis one-off modifier noise sliders with nested Noise Rack stacks.
- Preserved backward compatibility for older Petalis documents by treating legacy modifier `scale` values as fallback zoom.

### 0.6.58
- Reworked `Rings` `Concentric` sampling into a true seam-corrected ring-path field.
- Added a `Center Diameter` control for `Rings` to widen the innermost ring.
- Improved Rings apply-mode help text for `Top Down`, `Concentric`, and `Orbit Field`.

### 0.6.57
- Fixed shared image-noise controls so `Invert Color` renders as a checkbox.
- Corrected `Noise Width` sampling so increasing it widens image-based noise fields.
- Centered polygon noise by default in `Wavetable` and other top-left-biased samplers.

### 0.6.56
- Moved Petalis angular drift onto a Noise Rack stack.
- Restored local Playwright smoke reliability by patching the runtime compatibility script.

### 0.6.55
- Migrated `flowfield`, `grid`, and `phylla` onto Noise Rack stacks with per-layer engine selection, blends, offsets, and octave shaping.

### 0.6.54
- Clarified `Rings` apply-mode semantics for `Top Down`, `Concentric`, and `Orbit Field`.
- Restored the orbit-style ring-local sampler as an explicit Rings apply mode.

### 0.6.53
- Updated Rings control language to describe `Top Down` and `Concentric` as distinct sampling models.

### 0.6.52
- Migrated `Topo` onto the Noise Rack stack while preserving all contour mapping modes.
- Moved Topo's fractal controls into per-noise-layer behavior.

### 0.6.51
- Migrated `Rings` onto the Noise Rack stack with multi-noise layering and per-noise `Concentric` / `Top Down` projection.

### 0.6.50
- Added canonical app-version plumbing through `src/config/version.js` and `npm run version:sync`.
- Added a maintained repository punchlist in `plans.md` and a human-curated `CHANGELOG.md`.
- Started the Noise Rack extraction with a shared core blend-combination module used by `wavetable`, `spiral`, and `rainfall`.

</details>
</details>
