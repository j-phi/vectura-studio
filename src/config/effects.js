/*
 * Vectura Studio - Layer Effects configuration (Vectura.EFFECTS_CONFIG).
 *
 * Single home for effect types, categories, defaults, ranges and pipeline
 * constants. The registry (src/core/effects/registry.js) and the kernels read
 * from here, so no literal lives in engine or UI code. `Vectura.EFFECTS` is
 * kept as an alias of the same object (W0 stub name).
 */
(() => {
  const Vectura = (window.Vectura = window.Vectura || {});

  const EFFECTS_CONFIG = {
    // Plotter-friendly resample step for displacement effects (mm) and the
    // vertex budget that bounds it (the step grows when a layer is too dense).
    resampleMm: 0.5,
    maxPointsPerPath: 20000,
    maxTotalPoints: 1500000,
    // Adaptive resampling (perf). A displacing effect only densifies where it
    // bends geometry: the step comes from the effect's own spatial frequency
    // (ripple wavelength, noise cell size, twist sag), clamped to this range.
    // Displaced paths leave the effect stack as bezier anchors (Catmull-Rom through the
    // samples, source corners kept), whatever the layer's Curves toggle says.
    smoothDisplaced: true,
    adaptive: {
      minStepMm: 0.25,
      maxStepMm: 2,
      // Samples per ripple wavelength / per noise cell (cubic fits stay smooth well below 8).
      rippleSamplesPerWavelength: 8,
      rippleFitSamplesPerWavelength: 6,
      noiseSamplesPerCell: 6,
      // Twist chords may sag at most this far from the true arc before they are split (mm).
      twistSagMm: 0.05,
      // A drag preview samples this much more coarsely; the release pass is full quality.
      previewStepFactor: 2,
      // ...and never adds more than this many vertices per effect (a draft stays interactive on dense layers).
      previewMaxPoints: 20000,
      // A preview frame's FINAL output is thinned to about this many vertices (Visvalingam-free: coarse
      // simplify first, then a stride), so dragging a slider on a dense layer redraws in a frame.
      previewOutputPoints: 15000,
      previewSimplifyTolMm: 0.12,
      // Time-sliced release (engine.regenerateEffectsAsync): a leaf whose cached source has at least this many
      // vertices runs its full pass in slices of about sliceBudgetMs, each step working on ~sliceChunkPoints.
      sliceMinPoints: 12000,
      sliceBudgetMs: 10,
      sliceChunkPoints: 4000,
      // Post-effect polyline simplification (mm). Far below pen width, so invisible on the plot.
      simplifyTolMm: 0.03,
      // The layer's Simplify slider (0-1) widens the tolerance by up to this much (mm).
      simplifySpanMm: 0.2,
      // A source vertex that turns more than this is a corner (kept sharp through the effect stack).
      // Bezier compaction: every sample stays within this many mm of its cubic.
      fitTolMm: 0.04,
      fitMaxRun: 28,
      // Longest bezier handle, as a fraction of its segment's chord. Longer least-squares handles bulge past
      // the next anchor and leave S-hooks at former vertices (layer-effects F22).
      fitMaxHandle: 1,
      cornerMinDeg: 40,
      // Intermediate stage outputs kept for suffix-only re-runs (total points across stages).
      cacheMaxPoints: 900000,
    },
    // Stage thumbnails decimate each effect's output to this many points.
    thumbPoints: 400,
    // Noise displace samples the second axis at this offset (world units), as svgdistort does.
    noiseOffset: 4000,
    // A displacement r' = r + A*sin(2*pi*r/L) folds back on itself once 2*pi*A/L > 1. Limit extremes caps
    // A at this share of the fold limit (L / 2*pi), so the displaced line never crosses itself.
    rippleFoldSafe: 0.9,
    categories: {
      distort: { label: 'Distort' },
      noise: { label: 'Noise' },
      shape: { label: 'Shape' },
      clip: { label: 'Clip' },
      mirror: { label: 'Mirror' },
    },
    // Registration order (the order the kernel files load).
    types: ['ripple', 'jitter', 'twist', 'taper', 'clip', 'mirror', 'noise', 'vortex', 'polarwrap', 'dashchop'],
    defaults: {
      ripple: { amplitude: 1.1, wavelength: 9, phase: 0, direction: 'radial', limitExtremes: false },
      jitter: { amount: 0.6, limitExtremes: false },
      twist: { angle: 25 },
      taper: { amount: 40, axis: 'vertical' },
      clip: { shape: 'circle', radius: 73, center: 'anchor' },
      noise: { amplitude: 1.5, zoom: 0.05, limitExtremes: false },
      mirror: { center: 'layer', guidesVisible: true, guidesLocked: false },
      vortex: { strength: 120, radius: 60, falloff: 60, direction: 'cw', center: 'layer', cx: 0, cy: 0 },
      polarwrap: { innerRadius: 15, outerRadius: 60, startAngle: 0, sweep: 360, flip: false, center: 'layer', cx: 0, cy: 0 },
      dashchop: { minRun: 2, maxRun: 6, minGap: 1, maxGap: 3, fieldScale: 40, penScale: 80, bandAngle: 0 },
    },
    // Dash chop budget: dashes are separate paths, so a dense layer with short runs multiplies the path count.
    // Past maxDashes the effect stops chopping, leaves the rest as it was and says which control to raise.
    dashChop: { maxDashes: 60000, minDashMm: 0.3 },
    ranges: {
      ripple: {
        amplitude: { min: 0, max: 6, step: 0.1, unit: 'mm', scale: 'mm' },
        wavelength: { min: 2, max: 30, step: 0.5, unit: 'mm', scale: 'mm' },
        phase: { min: 0, max: 360, step: 1, unit: 'deg' },
      },
      jitter: { amount: { min: 0, max: 3, step: 0.05, unit: 'mm', scale: 'mm' } },
      twist: { angle: { min: -180, max: 180, step: 1, unit: 'deg' } },
      taper: { amount: { min: 0, max: 100, step: 1, unit: '%' } },
      clip: { radius: { min: 5, max: 200, step: 1, unit: '%' } },
      noise: {
        amplitude: { min: 0, max: 20, step: 0.1, unit: 'mm', scale: 'mm' },
        zoom: { min: 0.001, max: 0.5, step: 0.001, unit: null, scale: 'inv-mm' },
      },
      vortex: {
        strength: { min: 0, max: 360, step: 1, unit: 'deg' },
        radius: { min: 2, max: 400, step: 1, unit: 'mm', scale: 'mm' },
        falloff: { min: 0, max: 100, step: 1, unit: '%' },
        cx: { min: -300, max: 300, step: 0.5, unit: 'mm', scale: 'mm' },
        cy: { min: -300, max: 300, step: 0.5, unit: 'mm', scale: 'mm' },
      },
      polarwrap: {
        innerRadius: { min: 0, max: 300, step: 0.5, unit: 'mm', scale: 'mm' },
        outerRadius: { min: 1, max: 400, step: 0.5, unit: 'mm', scale: 'mm' },
        startAngle: { min: 0, max: 360, step: 1, unit: 'deg' },
        sweep: { min: 5, max: 360, step: 1, unit: 'deg' },
        cx: { min: -300, max: 300, step: 0.5, unit: 'mm', scale: 'mm' },
        cy: { min: -300, max: 300, step: 0.5, unit: 'mm', scale: 'mm' },
      },
      dashchop: {
        minRun: { min: 0.3, max: 40, step: 0.1, unit: 'mm', scale: 'mm' },
        maxRun: { min: 0.3, max: 80, step: 0.1, unit: 'mm', scale: 'mm' },
        minGap: { min: 0.1, max: 40, step: 0.1, unit: 'mm', scale: 'mm' },
        maxGap: { min: 0.1, max: 80, step: 0.1, unit: 'mm', scale: 'mm' },
        fieldScale: { min: 2, max: 300, step: 1, unit: 'mm', scale: 'mm' },
        penScale: { min: 5, max: 400, step: 1, unit: 'mm', scale: 'mm' },
        bandAngle: { min: 0, max: 360, step: 1, unit: 'deg' },
      },
    },
    // Presentation hints for the editors ("type.key" -> info trigger text).
    info: {
      'ripple.direction': 'Radial waves spread out from the center; Horizontal and Vertical bend lines along one axis.',
      'ripple.amplitude': 'How far a wave pushes a point sideways, in millimeters.',
      'ripple.wavelength': 'Distance from one wave crest to the next, in millimeters.',
      'ripple.phase': 'Slides the waves along their direction without changing their size.',
      'ripple.limitExtremes': 'Rounds off the strongest pushes so lines never fold back on themselves.',
      'jitter.amount': 'The farthest a point can move from where it was, in millimeters.',
      'jitter.limitExtremes': 'Softly caps the strongest wobbles so no point strays far.',
      'twist.angle': 'How far the outer edge turns. The center stays put and the turn grows toward the edge.',
      'taper.axis': 'Vertical narrows the shape toward its bottom; Horizontal narrows it toward its right.',
      'taper.amount': 'How much the far end shrinks, as a percent of the shape’s size.',
      'clip.radius': 'Size of the circle that is kept, as a percent of the layer’s reach.',
      'clip.center': 'Layer centers the circle on the layer’s geometry; Page centers it on the page.',
      'vortex.strength': 'How far the art turns at the center. The turn fades out toward the radius.',
      'vortex.radius': 'How far from the center the swirl reaches, in millimeters. Nothing beyond it moves.',
      'vortex.falloff': 'Low values taper the turn in a straight ramp; high values ease it out smoothly.',
      'vortex.center': 'Layer swirls around the layer’s center; Page swirls around the page center.',
      'polarwrap.startAngle': 'Where the left edge of the art lands on the circle. 0 is straight up.',
      'polarwrap.sweep': 'How much of the circle the art’s width covers. 360 closes the ring.',
      'polarwrap.flip': 'Top out puts the top of the art on the outer edge; Top in puts it on the inner edge.',
      'polarwrap.innerRadius': 'Radius of the art’s bottom (or top, when flipped), in millimeters.',
      'polarwrap.outerRadius': 'Radius of the art’s top (or bottom, when flipped), in millimeters.',
      'dashchop.minRun': 'Shortest dash. Raise it, or Min gap, if the path budget message appears.',
      'dashchop.maxRun': 'Longest dash. A smooth noise field picks each dash between Min run and Max run.',
      'dashchop.minGap': 'Shortest gap between dashes.',
      'dashchop.maxGap': 'Longest gap between dashes.',
      'dashchop.fieldScale': 'Size of the noise cells that vary dash and gap lengths. Larger is smoother.',
      'dashchop.penScale': 'Size of the bands that hand dashes to different pens. Larger bands are broader.',
      'dashchop.bandAngle': 'Direction the pen bands run across the art.',
    },
    labels: {
      ripple: 'Ripple',
      jitter: 'Jitter',
      twist: 'Twist',
      taper: 'Taper',
      clip: 'Clip · Circle',
      noise: 'Noise displace',
      mirror: 'Mirror',
      vortex: 'Vortex',
      polarwrap: 'Polar wrap',
      dashchop: 'Dash chop',
    },
  };

  Vectura.EFFECTS_CONFIG = EFFECTS_CONFIG;
  Vectura.EFFECTS = EFFECTS_CONFIG;
})();
