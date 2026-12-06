/**
 * Vectura Studio - algorithm picker tags.
 *
 * Single source for the Intent / Traits filter chips and the "Good for" line of the algorithm picker pane
 * (src/ui/shell/algorithm-picker-pane.js). Every visible algorithm (non-hidden ALGO_DEFAULTS type) has exactly one
 * intent and one or two traits; tests/unit/algorithm-tags.test.js fails when a new algorithm is added untagged.
 *
 *   Vectura.ALGORITHM_TAGS = { intents: [...], traits: [...], byType: { <type>: { intent, traits, goodFor } } }
 *
 * `goodFor` is three short use-cases shown as chips in the preview rail.
 */
(() => {
  const G = (typeof window !== 'undefined' ? window : globalThis);
  const Vectura = G.Vectura = G.Vectura || {};

  const INTENTS = ['Organic', 'Geometric', 'Harmonic', 'Nature', '3D forms', 'From image'];
  const TRAITS = ['Noise-driven', 'Single line', 'Tiles', 'Growth', 'Physics', 'Curves', 'Contours', 'Image input', 'Hidden-line 3D'];

  // type: [intent, [traits], 'good for A|good for B|good for C']
  const ROWS = {
    aperiodic: ['Geometric', ['Tiles'], 'Mosaic walls|Pattern fills|Geometry studies'],
    attractor: ['Harmonic', ['Physics', 'Curves'], 'Chaotic orbits|Poster centrepieces|Math art'],
    boids: ['Organic', ['Physics'], 'Flocking trails|Organic motion|Texture fields'],
    cellMosaic: ['Geometric', ['Tiles', 'Noise-driven'], 'Stained-glass look|Cell textures|Size gradients'],
    codeSketch: ['Geometric', ['Curves'], 'Custom sketches|Turtle drawings|Parametric tools'],
    conformal: ['Geometric', ['Curves'], 'Warped grids|Optical curves|Math plots'],
    diffGrowth: ['Organic', ['Growth', 'Single line'], 'Coral edges|Organic outlines|Fold patterns'],
    flowfield: ['Organic', ['Noise-driven', 'Curves'], 'Wind textures|Hair and grass|Backgrounds'],
    grid: ['Geometric', ['Noise-driven'], 'Warped meshes|Terrain feel|Clean backdrops'],
    harmonograph: ['Harmonic', ['Physics', 'Curves'], 'Pendulum curves|Signature loops|Vintage geometry'],
    hyphae: ['Organic', ['Growth'], 'Roots and fungi|Branching growth|Organic networks'],
    isoVoxel: ['Geometric', ['Noise-driven', 'Hidden-line 3D'], 'Isometric cities|Block towers|Game-like scenes'],
    lissajous: ['Harmonic', ['Curves'], 'Loop curves|Oscilloscope look|Monograms'],
    marbling: ['Organic', ['Curves'], 'Marbled paper|Ink swirls|Soft textures'],
    moire: ['Geometric', ['Noise-driven', 'Curves'], 'Optical illusions|Curtain effects|Bold patterns'],
    noiseTorus: ['Organic', ['Noise-driven', 'Hidden-line 3D'], 'Ring sculptures|Lumpy donuts|3D-look shapes'],
    pattern: ['Geometric', ['Tiles'], 'Repeat fills|Backgrounds|Simple motifs'],
    pendula: ['Harmonic', ['Physics', 'Curves'], 'Kinetic curves|Layered loops|Pendulum studies'],
    petalisDesigner: ['Nature', ['Noise-driven', 'Curves'], 'Flowers|Radial petals|Custom petal shapes'],
    phylla: ['Nature', ['Noise-driven', 'Curves'], 'Sunflower seeds|Radial dot fields|Golden angle'],
    lsystem: ['Nature', ['Growth'], 'Trees and ferns|Recursive curves|Plant studies'],
    radialRays: ['Geometric', ['Noise-driven'], 'Sunbursts|Targets|Radial rings'],
    rainfall: ['Nature', ['Physics'], 'Rain textures|Weather skies|Falling lines'],
    reactionDiffusion: ['Organic', ['Growth', 'Contours'], 'Maze textures|Coral skins|Organic fills'],
    rings: ['Nature', ['Growth'], 'Tree rings|Ripples|Concentric studies'],
    scaleTess: ['Geometric', ['Tiles', 'Curves'], 'Wave fans|Japanese motifs|Scale textures'],
    shapePack: ['Geometric', ['Tiles'], 'Bubble packs|Polygon mosaics|Dot scatter'],
    spiral: ['Harmonic', ['Noise-driven', 'Single line'], 'Vinyl grooves|Coils|Hypnotic swirls'],
    spirograph: ['Harmonic', ['Curves'], 'Gear curves|Roulettes|Mandalas'],
    squiggleSpiral: ['Harmonic', ['Single line', 'Image input'], 'Wobbly spirals|Continuous lines|Textured coils'],
    stitch: ['Geometric', ['Curves'], 'String art|Curve weaving|Thread looks'],
    svgDistort: ['From image', ['Image input', 'Noise-driven'], 'Logo fills|Hatching shapes|Imported art'],
    topo: ['Organic', ['Contours', 'Noise-driven'], 'Contour maps|Landscapes|Layered ridges'],
    truchet: ['Geometric', ['Tiles', 'Single line'], 'Maze tiles|Weave patterns|Repeat blocks'],
    waveInterference: ['Organic', ['Contours'], 'Ripple fields|Water looks|Sound waves'],
    wavetable: ['Organic', ['Noise-driven'], 'Signal ridges|Terrain lines|Stacked profiles'],
    polyhedron: ['3D forms', ['Hidden-line 3D'], 'Solids|Geometry models|STL imports'],
    rasterPlane: ['3D forms', ['Image input'], 'Relief from photos|Height maps|Warped planes'],
    scene3d: ['3D forms', ['Hidden-line 3D'], 'Posed scenes|Shadowed shapes|Lit objects'],
    spiralizer: ['3D forms', ['Curves'], 'Coiled lines|Marker styles|3D coils'],
    terrain: ['3D forms', ['Contours'], 'Landscapes|Perspective views|Mountain scans'],
    topoform: ['3D forms', ['Contours'], 'Mesh forms|Primitive solids|Contoured 3D'],
    halftone: ['From image', ['Image input'], 'Photo dots|Newspaper look|Tone screens'],
    imageTrace: ['From image', ['Image input'], 'Photo portraits|Hatched tones|Pen shading'],
    smartTrace: ['From image', ['Image input', 'Curves'], 'Logo cleanup|Line art tracing|Editable vectors'],
    imageWeave: ['From image', ['Image input', 'Single line'], 'Woven photos|Wavering lines|Tone-driven lines'],
  };

  const byType = {};
  Object.keys(ROWS).forEach((type) => {
    const [intent, traits, goodFor] = ROWS[type];
    byType[type] = { intent, traits: traits.slice(), goodFor: goodFor.split('|') };
  });

  Vectura.ALGORITHM_TAGS = { intents: INTENTS, traits: TRAITS, byType };
})();
