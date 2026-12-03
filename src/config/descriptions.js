/**
 * Algorithm descriptions for the UI.
 */
(() => {
  const Vectura = (window.Vectura = window.Vectura || {});
  window.Vectura.DESCRIPTIONS = {
    flowfield:
      'Particles traverse a vector field, with stacked Noise Rack layers driving angle or curl flow for organic, fluid-like textures. An always-on base flow (drift, waves or swirl) is the foundation the noise layers add on top of, so Flow Force always has a field to act on.',
    lissajous:
      'Parametric curves created by the intersection of two sinusoidal waves. Produces elegant, looping harmonic figures often used in signal physics.',
    harmonograph:
      'Generates damped, multi-pendulum curves by combining decaying sine waves along the X and Y axes.',
    pendula:
      'A kinetic harmonograph studio — damped multi-pendulum curves you set in motion with stacked temporal LFOs (a Motion Rack) that modulate scale, drift, paper rotation, and per-pendulum frequency, detune, amplitude and phase as the virtual plotter loops.',
    wavetable:
      'Generates terrain-like elevations by modulating selectable line structures with one or more stacked noise sources.',
    rings:
      'Generates concentric tree rings with organic variation — uneven spacing, subtle drift, bark texture, and surface details like knots, scars, cracks, and rays.',
    topo:
      'Builds contour lines from a Noise Rack height field, with stacked layers driving the contour extraction and mapping modes.',
    petalisDesigner:
      'Generates layered radial petals with an embedded Petal Designer panel for direct outer/inner profile drawing, live shading iteration, and per-modifier Noise Rack stacks for drift and geometry modulation.',
    rainfall:
      'Simulates falling rain traces with optional droplet shapes, wind influence, and silhouette masking.',
    spiral:
      'An Archimedean spiral distorted by noise. Can create vinyl-like grooves or organic coil patterns.',
    grid:
      'A rectilinear mesh deformed by a stacked Noise Rack field. Supports warping vertices or displacing rows/cols for glitch effects.',
    text:
      'Sets a string in a built-in single-stroke font — or any Google Font, traced as glyph outlines — and fits it to the frame as pen-ready line art. Supports multi-line text, alignment, tracking, absolute or frame-fit sizing, and an optional hand-drawn jitter.',
    halftone:
      'Screens a picture into a rotatable grid of dots — circle, a parametric polygon (any side count), star, gear, flower, cross or heart — whose size grows with local darkness, for a plotter-ready halftone. Dot rotation can ramp across the screen along a 360° direction dial by an amount and easing curve; plus Jitter, Aspect and an optional interior Fill (hatch, spiral, dots…). Shape tone with brightness, contrast and gamma; with no image it screens a built-in sphere. Glyph Mode swaps the dots for one pen glyph per node on a square, hex, golden-angle or concentric lattice, sized and turned by tone or Noise Rack channels.',
    imageWeave:
      'Renders a picture as parallel lines that waver side to side, with darkness driving both the wave amplitude and frequency — shadows wobble tightly, highlights flatten. Lines can join into one continuous boustrophedon stroke. Engraved Ribbon and Stepped Bars styles draw each line as a ribbon of parallel pen passes that swells in shadow, vanishes in light and bows with the picture\'s relief.',
    imageTrace:
      'Traces a photo into pen strokes through the tone engine: pick hatch, cross-hatch, waves or contour (and any other registered style) from thumbnails of your own picture, stack up to three styles with tonal masks and their own pens, and keep every line at least 1.45 times the pen width apart. Shows the metres of ink the layer will use.',
    /* w2-image-c */
    smartTrace:
      'Turns a bitmap (a logo or line drawing) into editable vectors. Shapes mode reduces the picture to a few colors and fits smooth bezier outlines to each one, with holes kept, so existing fills can fill them. Centerline mode thins dark strokes to a single pen line.',
    /* end w2-image-c */
    squiggleSpiral:
      'One continuous Archimedean spiral whose line carries a sine squiggle perpendicular to the path. Darker areas of a picture (or a radial ramp or noise field) make bigger squiggles.',
    /* w2-gen-d */
    scaleTess:
      'Overlapping fish-scale (seigaiha) and wave-fan tiles: each cell is a stack of concentric arcs and hides the neighbor behind it. Hex Fan mode draws straight-thread fans on a hex lattice, cycling up to four pens. An erosion field drops tiles along a gradient.',
    /* end w2-gen-d */
    /* w3-gen-d */
    isoVoxel:
      'An isometric field of blocks from noise, a radial tower or nested rooms, with erosion holes and band shift. Hidden faces are cut by painter order. Each face class gets its own pen and hatch angle, or one shared screen hatch, plus a long cast shadow on the ground.',
    /* end w3-gen-d */
    /* w3-gen-e */
    conformal:
      'A line grid pushed through a complex map: bipolar circles and arcs round two foci, confocal ellipses, log spirals, parabolas or inverted grids. Draw the lines or short dashes that follow the field, crowd lines toward the foci, clip to a disc and give each family its own pen.',
    /* end w3-gen-e */
    waveInterference:
      'Circular wave sources are summed or multiplied into one field, and evenly spaced contour lines of that field are drawn as smooth interference rings. Each source has its own position, wavelength, phase and amplitude.',
    /* w3-gen-b */
    lsystem:
      'A bracketed turtle grammar that grows plants and recursive curves: tree, shrub, grass, fern, dragon, Hilbert, Koch and Sierpinski, or your own axiom and rules. Rules can have weighted alternatives. Angle Jitter, Length Decay and Wind Bend shape the growth, Taper draws thick trunks as parallel passes, and an optional ground line sits under the plant.',
    /* end w3-gen-b */
    /* w3-gen-c */
    codeSketch:
      'Paste a p5-style or turtle sketch. It runs in a sandboxed Web Worker (no network, no page access) with a time limit and a path cap, and draws ordinary paths. Values declared with param() become sliders. Errors show the line number.',
    /* end w3-gen-c */
    /* w2-gen-b */
    diffGrowth:
      'A closed loop or open line that folds like coral as it grows inside a boundary. Nodes pull on their neighbors, align into smooth curves and push away from nearby nodes; long edges split so the line keeps lengthening. Curl Bias twists the folds and a Noise Rack stack makes some regions grow faster. Draws one smooth curve.',
    cellMosaic:
      'Size-graded Voronoi cells: seed points follow a radial, linear or noise size field and are Lloyd-relaxed. Each cell is drawn with nested inset contours, a gap between cells and rounded corners, clipped to the page or margin.',
    /* end w2-gen-b */
    /* w3-gen-a */
    reactionDiffusion:
      'A Gray-Scott two-chemical growth simulation. Seeds inside a circle, rectangle or page margin grow into coral, maze, spots or dividing cells. Iterations picks the moment to keep, and the output is the contour line of the pattern. Heavy runs go to a background worker.',
    noiseTorus:
      'A lumpy donut drawn as a stack of rings, rotated in 3D with the hidden back removed. Radii, ring count, noise amount and rotation shape it; the Noise Rack stack makes the lumps.',
    /* end w3-gen-a */
    phylla:
      'Arranges points in a spiral pattern based on the golden angle, with stacked Noise Rack fields adding controlled organic drift.',
    boids:
      'Simulates the flocking behavior of birds (Agents). Rules for Separation, Alignment, and Cohesion create complex emergent movement trails.',
    attractor:
      'Plots Strange Attractors (Lorenz, Aizawa). These represent chaotic systems where trajectories orbit a fractal set of states.',
    hyphae:
      'Simulates organic growth (like fungi or roots) using a branching algorithm. Sources grow segments and fork based on probability.',
    terrain:
      'Realism-focused heightfield rendered as scanlines under a selectable perspective (orthographic, one-point, two-point, or isometric), with native generators for ridged mountains, V/U valleys, river traces, and an ocean coastline.',
    shapePack:
      'Packs non-overlapping shapes that can be perfect circles or regular polygons. Supports perspective warping for angular forms.',
    expanded:
      'Static sublayer created from an expanded generation. Use transform and common controls to refine the line.',
    group: 'Group container for expanded line sublayers.',
    svgDistort:
      'Imports an external SVG, converts filled shapes to plottable line fills (hatch, wavelines, contour, etc.), and applies Noise Rack point displacement.',
    stitch:
      'String art: pick two guide curves, place points along each, and draw straight threads from point i on one curve to point i x Step + Offset on the other. Repeat with rotation and skip threads for open weaves.',
    /* w2-gen-c */
    marbling:
      'Ink drops as concentric rings, deformed by an editable list of gestures (drop, rake, comb, swirl) replayed in order. Drops push the ink outward without changing its area; undo removes the last gesture exactly.',
    radialRays:
      'Hairline spokes in staggered, dashed rings around a tiltable hole. Wavy rays can fan into an arch, the outer edge can be ragged by the Noise Rack, and several annuli can be stacked with offsets.',
    /* end w2-gen-c */
    /* w2-workflow */
    curveShape:
      'A single parametric outline: a star with straight edges, a heart curve, or a rose curve. Place it from the Shape tool and keep editing Points, Inner Radius, Petals and Size afterward.',
    /* end w2-workflow */
    moire:
      'Two to four fields of parallel lines or concentric circles, each warped by a wave and the Noise Rack and offset by a phase, so they interfere. Each field gets its own pen. Perspective Tunnel mode instead draws frustum slices with each wall hatched in its own pen and angle, slightly misregistered.',
    /* w2-gen-a */
    truchet:
      'Fills a square, hex or triangle lattice with Truchet tiles (quarter arcs, nested arcs, diagonals, woven ribbons) and chains the strands into long continuous tracks. A placement field (random, stripes, radial, wave or the Noise Rack) picks each tile variant; tube mode draws every track as a ribbon with over-under gaps.',
    aperiodic:
      'Tilings that never repeat: Penrose rhombs (P3), Penrose kites and darts (P2) and Ammann-Beenker, grown by deflation. Draw each tile as an outline (every shared edge plots once), connected arc tracks or an inset outline.',
    /* end w2-gen-a */
    spirograph:
      'Rolls primitive gear shapes around a main primitive to generate closed roulette curves with inside, outside, or combined paths.',
    spiralizer:
      'Coils lines or marker styles (dots, filled points, plusses, crosses, squares, triangles, dashes) around sphere, cone, cylinder, ellipsoid, torus, capsule, and a twistable helix shape — two or more twists add DNA base-pair rungs. Markers scatter at mm spacing with selectable thickness, hollow glyphs take a universal fill (spiral, hatch, …), and the whole shape supports front-only or see-through projection, full-shape silhouette outlining, and orthographic or perspective view.',
    polyhedron:
      'Draws polyhedral (or imported STL) face bands, edges, and vertex rings with front-face culling, opaque pruning, dashed hidden-line styling, and orthographic or perspective projection.',
    topoform:
      'Builds primitive 3D meshes — sphere, torus, cube, cone, ellipsoid, cylinder, capsule, pyramid, superellipsoid, torus knot, or an imported STL — and renders them as projected wireframes or plane-sliced topographic contours, with curve smoothing and orthographic or perspective view.',
    scene3d:
      'A 3D scene turned into plotter-ready line art. Add shapes, a light and a ground, pose the camera, and the scene draws clean outlines with hidden lines removed: silhouette, boundary and crease edges plus hatching, each assignable to its own pen.',
    object3d:
      'One 3D shape in a scene: a box, sphere, torus or any other primitive, or an imported model. Move, turn and scale it, then choose how its surface is drawn (hatching, contours, spirals, stipple or plain outlines) and which pen draws each part.',
    sceneLight3d:
      'A light for the scene. It never prints on its own: its direction sets where shading, highlights and cast shadows fall on every object. Aim it by dragging its handle on the canvas, or set its angle and strength here.',
    sceneGround3d:
      'A flat ground plane for the scene. Objects can sit on it and cast shadows across it. Give it a pattern, a plain outline or leave it empty so only the shadows print.',
    booleanGroup3d:
      'Combines the objects inside it into one solid by union, subtraction or intersection, so you can cut holes or carve shapes. Add objects to it and give each one a role; the result is drawn as a single object.',
    rasterPlane:
      'Samples a height source — a built-in relief, a preloaded noise image, an imported picture, or a canvas you paint by hand — and projects it as line relief, deformed mesh, raster topography, or extruded bars.',
  };
  /* w4-creative: About text for the two generators that gained the most range. */
  Object.assign(window.Vectura.DESCRIPTIONS, {
    curveShape:
      'One parametric motif (star, heart, rose, polygon, superformula or gear) that you can repeat and vary. Echoes shrink, twist, drift and morph the motif, and can join into one spiral line. Ring Copies place it around the centre. Ripple, Wobble and Copy Jitter give each copy its own seeded shape. Every value stays editable after you place it.',
    aperiodic:
      'Tilings that never repeat: Penrose rhombs (P3), Penrose kites and darts (P2) and Ammann-Beenker, grown by deflation. Draw each tile as an outline (every shared edge plots once), connected arc tracks, inset rings, Hankin star strapwork, centre spokes, vertex dots or hatching. Clip the patch to a circle or polygon, bend it with Lens and Warp, and scatter or drop tiles with a seed.',
  });
  /* end w4-creative */
})();
