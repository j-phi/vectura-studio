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
    types: ['ripple', 'jitter', 'twist', 'taper', 'clip', 'mirror', 'noise', 'vortex', 'polarwrap', 'dashchop', /* w2-effects-a */ 'shatter', 'split', 'warp', 'lens' /* end w2-effects-a */, /* w2-effects-b */ 'roughen', 'linefilter', 'imageoverlay' /* end w2-effects-b */, /* w3-effects-a */ 'linestyle', 'ribbon' /* end w3-effects-a */],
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
      /* w2-effects-a */
      shatter: { mode: 'glass', pieces: 40, spread: 6, falloff: 40, rotation: 12, scaleVar: 10, center: 'layer', cx: 0, cy: 0 },
      split: { mode: 'checker', cols: 4, rows: 4, gap: 2, offset: 4, angle: 0, rotation: 4, alternate: true, scatter: 0 },
      warp: { style: 'arc', bend: 40, hDistort: 0, vDistort: 0 },
      lens: { mode: 'expand', amount: 60, twist: 0, radius: 50, center: 'layer', cx: 0, cy: 0 },
      /* end w2-effects-a */
      /* w2-effects-b */
      roughen: { size: 1, sizeUnit: 'mm', detail: 1, mode: 'smooth' },
      linefilter: { mode: 'window', start: 0, end: 100, offset: 0, every: 2, phase: 0, show: 'inside' },
      imageoverlay: {
        amplitude: 0.8, frequency: 0.8, invert: false, contrast: 0, fit: 'fit', shape: 'sine',
        imageSrc: '', imageId: '', imageThumb: '', imageName: '', imageSourceKind: 'builtin',
      },
      /* end w2-effects-b */
      /* w3-effects-a */
      linestyle: { style: 'squiggle', amplitude: 1.5, period: 8, slant: 60, dash: 6, gap: 3, fade: 10, copies: 2, distance: 2, side: 'both', keep: true },
      ribbon: { profile: 'pointed', width: 4, reverse: false, c1: 10, c2: 70, c3: 100, c4: 60, c5: 5, fill: 'lines', passes: 5, spacing: 1, outline: true },
      /* end w3-effects-a */
    },
    /* w3-effects-a */
    // Line style and Ribbon budgets: total output points per effect run.
    lineStyle: { maxPoints: 600000 },
    ribbon: { maxPoints: 600000 },
    /* end w3-effects-a */
    /* w2-effects-a */
    // Shatter and Split cut every path at cell boundaries. Past maxPieces the effect stops cutting, leaves the
    // remaining paths whole and says which control to lower. Pieces shorter than minPieceMm are dropped.
    cutBudget: { maxPieces: 60000, minPieceMm: 0.05 },
    /* end w2-effects-a */
    // Dash chop budget: dashes are separate paths, so a dense layer with short runs multiplies the path count.
    // Past maxDashes the effect stops chopping, leaves the rest as it was and says which control to raise.
    dashChop: { maxDashes: 60000, minDashMm: 0.3 },
    /* w2-effects-b */
    // Roughen: noise feature size as a share of the point spacing (Smooth fits curves through the points, so it
    // wants neighbors that move together; Corner wants them nearly independent), and the point budget.
    roughen: { smoothZoomPerPoint: 0.25, cornerZoomPerPoint: 0.9, maxPointsTotal: 600000, previewMaxPointsTotal: 60000, minSpacingMm: 0.05 },
    // Image overlay: a wiggle may not be tighter than this many pen widths per wavelength (half a wavelength
    // is then 1.5 pens, the same gap the tone styles keep between parallel lines), samples per wavelength for
    // the sine, the tone raster cell, the picture's long side kept in the effect, and the vertex budget.
    imageOverlay: {
      minWavelengthPenFactor: 3, samplesPerWavelength: 8, minSamplesPerWavelength: 5, cellMm: 0.5,
      defaultPenWidthMm: 0.3, curveStepMm: 0.5, storedLongSide: 1024, maxPointsTotal: 800000,
    },
    /* end w2-effects-b */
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
      /* w2-effects-a */
      shatter: {
        pieces: { min: 4, max: 200, step: 1, unit: null },
        spread: { min: 0, max: 80, step: 0.5, unit: 'mm', scale: 'mm' },
        falloff: { min: 0, max: 100, step: 1, unit: '%' },
        rotation: { min: 0, max: 90, step: 1, unit: 'deg' },
        scaleVar: { min: 0, max: 60, step: 1, unit: '%' },
        cx: { min: -300, max: 300, step: 0.5, unit: 'mm', scale: 'mm' },
        cy: { min: -300, max: 300, step: 0.5, unit: 'mm', scale: 'mm' },
      },
      split: {
        cols: { min: 1, max: 24, step: 1, unit: null },
        rows: { min: 1, max: 24, step: 1, unit: null },
        gap: { min: 0, max: 40, step: 0.5, unit: 'mm', scale: 'mm' },
        offset: { min: 0, max: 60, step: 0.5, unit: 'mm', scale: 'mm' },
        angle: { min: 0, max: 360, step: 1, unit: 'deg' },
        rotation: { min: 0, max: 45, step: 1, unit: 'deg' },
        scatter: { min: 0, max: 100, step: 1, unit: '%' },
      },
      warp: {
        bend: { min: -100, max: 100, step: 1, unit: '%' },
        hDistort: { min: -100, max: 100, step: 1, unit: '%' },
        vDistort: { min: -100, max: 100, step: 1, unit: '%' },
      },
      lens: {
        amount: { min: 0, max: 100, step: 1, unit: '%' },
        twist: { min: -360, max: 360, step: 1, unit: 'deg' },
        radius: { min: 2, max: 400, step: 1, unit: 'mm', scale: 'mm' },
        cx: { min: -300, max: 300, step: 0.5, unit: 'mm', scale: 'mm' },
        cy: { min: -300, max: 300, step: 0.5, unit: 'mm', scale: 'mm' },
      },
      /* end w2-effects-a */
      /* w3-effects-a */
      linestyle: {
        amplitude: { min: 0.1, max: 12, step: 0.1, unit: 'mm', scale: 'mm' },
        period: { min: 0.5, max: 60, step: 0.5, unit: 'mm', scale: 'mm' },
        slant: { min: 10, max: 170, step: 1, unit: 'deg' },
        dash: { min: 0.5, max: 60, step: 0.5, unit: 'mm', scale: 'mm' },
        gap: { min: 0.3, max: 60, step: 0.1, unit: 'mm', scale: 'mm' },
        fade: { min: 0, max: 100, step: 1, unit: '%' },
        copies: { min: 1, max: 12, step: 1, unit: null },
        distance: { min: 0.2, max: 30, step: 0.1, unit: 'mm', scale: 'mm' },
      },
      ribbon: {
        width: { min: 0.5, max: 40, step: 0.5, unit: 'mm', scale: 'mm' },
        stop: { min: 0, max: 100, step: 1, unit: '%' },
        passes: { min: 2, max: 40, step: 1, unit: null },
        spacing: { min: 0.3, max: 20, step: 0.1, unit: 'mm', scale: 'mm' },
      },
      /* end w3-effects-a */
      /* w2-effects-b */
      roughen: {
        size: { min: 0, max: 20, step: 0.1 },
        detail: { min: 0.1, max: 5, step: 0.1, unit: 'per mm', scale: 'inv-mm' },
      },
      linefilter: {
        start: { min: 0, max: 100, step: 1, unit: '%' },
        end: { min: 0, max: 100, step: 1, unit: '%' },
        offset: { min: 0, max: 100, step: 1, unit: '%' },
        every: { min: 2, max: 50, step: 1 },
        phase: { min: 0, max: 49, step: 1 },
      },
      imageoverlay: {
        amplitude: { min: 0, max: 5, step: 0.05, unit: 'mm', scale: 'mm' },
        frequency: { min: 0.1, max: 3, step: 0.05, unit: 'per mm', scale: 'inv-mm' },
        contrast: { min: -100, max: 100, step: 1, unit: '%' },
      },
      /* end w2-effects-b */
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
      /* w2-effects-a */
      'shatter.mode': 'Impact glass cracks outward from one point in rays and rings; Voronoi cuts the art into irregular cells.',
      'shatter.pieces': 'About how many pieces the art breaks into.',
      'shatter.spread': 'How far pieces slide away from the impact point, in millimeters.',
      'shatter.falloff': 'At 0 every piece moves the same; higher values move pieces near the impact more than far ones.',
      'shatter.rotation': 'The most a piece may turn, in degrees. Each piece picks its own turn.',
      'shatter.scaleVar': 'How much a piece may grow or shrink, as a percent.',
      'shatter.center': 'Layer places the impact relative to the layer’s center; Page relative to the page center.',
      'split.mode': 'Checkerboard cuts a grid; Columns and Rows cut straight strips.',
      'split.cols': 'How many columns the art is cut into.',
      'split.rows': 'How many rows the art is cut into.',
      'split.gap': 'Extra space opened between neighboring pieces, in millimeters.',
      'split.offset': 'How far each piece slides along the direction, in millimeters.',
      'split.angle': 'Direction pieces slide. 0 slides along the strip: up for columns, sideways for rows.',
      'split.rotation': 'How far each piece turns, in degrees.',
      'split.alternate': 'Neighboring pieces slide and turn in opposite directions.',
      'split.scatter': 'Randomizes each piece’s slide and turn. The seed picks the pattern.',
      'warp.style': 'Arc lifts the middle; Bulge swells it outward; Flag waves with the left edge fixed; Wave ripples across.',
      'warp.bend': 'How strongly the style bends the art. Negative values bend the other way.',
      'warp.hDistort': 'Squeezes the top and stretches the bottom (or the reverse when negative).',
      'warp.vDistort': 'Squeezes the left and stretches the right (or the reverse when negative).',
      'lens.mode': 'Expand magnifies the middle of the lens; Contract pulls the art in toward it.',
      'lens.amount': 'How strongly the lens pushes the art outward or pulls it inward.',
      'lens.twist': 'Turns the art inside the lens, most at the center. Nothing turns at the rim.',
      'lens.radius': 'Size of the lens in millimeters. Nothing beyond it moves.',
      'lens.center': 'Layer centers the lens on the layer; Page centers it on the page.',
      /* end w2-effects-a */
      /* w2-effects-b */
      'roughen.size': 'How far a point can stray from its line. In millimeters, or as a percent of the art’s longest side.',
      'roughen.detail': 'Roughened points per millimeter. Higher is finer, busier roughness.',
      'roughen.mode': 'Smooth fits curves through the roughened points. Corner joins them with straight, sharp edges.',
      'linefilter.mode': 'Window shows a stretch of the drawing order. Every Nth shows one path in every N.',
      'linefilter.start': 'Where the window opens, as a percent of the way through the drawing order.',
      'linefilter.end': 'Where the window closes, as a percent of the way through the drawing order.',
      'linefilter.offset': 'Slides the window along the order and wraps around the end. Move it to scrub through the drawing.',
      'linefilter.every': 'Shows one path in every N.',
      'linefilter.phase': 'Which path of each N the pattern starts on.',
      'linefilter.show': 'Inside keeps the chosen paths. Outside keeps all the others.',
      'imageoverlay.amplitude': 'How far the lines wiggle where the picture is at its strongest, in millimeters.',
      'imageoverlay.frequency': 'Wiggles per millimeter along each line. Tighter than your pen can draw is capped, and a note says so.',
      'imageoverlay.invert': 'Off wiggles the dark parts of the picture. On wiggles the light parts.',
      'imageoverlay.contrast': 'Pushes the picture toward black and white so the wiggle switches on and off more sharply.',
      'imageoverlay.fit': 'Fit shows the whole picture. Fill covers the art and crops the picture. Stretch squeezes it to the art’s shape.',
      'imageoverlay.shape': 'Sine is a smooth wave. Zigzag is straight segments meeting at the peaks.',
      /* end w2-effects-b */
      /* w3-effects-a */
      'linestyle.style': 'Replaces each line with a squiggle, sawtooth, loop, slashes, fading dashes, parallel copies, or a rough hand-drawn edge.',
      'linestyle.amplitude': 'How far the wave, loop or slash reaches from the line, in millimeters.',
      'linestyle.period': 'Length of one wave, loop or slash step. Each line fits a whole number of them.',
      'linestyle.slant': 'Angle of each slash against the line. 90 degrees crosses it square.',
      'linestyle.dash': 'Length of the longest dash, in the middle of the line.',
      'linestyle.gap': 'Space between dashes.',
      'linestyle.fade': 'How long the dashes at the two ends are, as a percent of the middle dash. 0 fades them out.',
      'linestyle.copies': 'How many parallel copies to draw on each side.',
      'linestyle.distance': 'Space between the line and its first copy, and between copies.',
      'linestyle.side': 'Draw copies on both sides of the line or on one.',
      'linestyle.keep': 'Keep the original line along with the copies.',
      'ribbon.profile': 'Shape of the width along the line: pointed at both ends, brush (thin start, long taper), swollen, or your own.',
      'ribbon.width': 'Widest point of the ribbon, in millimeters.',
      'ribbon.reverse': 'Run the profile from the other end of the line.',
      'ribbon.fill': 'A pen has one width, so the ribbon is drawn as an outline, parallel lines, a zigzag, or cross hatching.',
      'ribbon.passes': 'Parallel lines across the ribbon. They bunch up where it narrows.',
      'ribbon.spacing': 'Distance along the line between zigzag turns or hatch strokes.',
      'ribbon.outline': 'Also draw the two edges of the ribbon.',
      /* end w3-effects-a */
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
      /* w2-effects-a */
      shatter: 'Shatter',
      split: 'Split',
      warp: 'Warp',
      lens: 'Lens',
      /* end w2-effects-a */
      /* w2-effects-b */
      roughen: 'Roughen',
      linefilter: 'Line filter',
      imageoverlay: 'Image overlay',
      /* end w2-effects-b */
      /* w3-effects-a */
      linestyle: 'Line style',
      ribbon: 'Ribbon',
      /* end w3-effects-a */
    },
  };

  Vectura.EFFECTS_CONFIG = EFFECTS_CONFIG;
  Vectura.EFFECTS = EFFECTS_CONFIG;
})();
