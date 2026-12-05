/**
 * Image Trace panel pieces — the source row and the style picker + stack editor.
 *
 *   Vectura.UI.ImageTracePanel.mount('imageTraceSource' | 'imageTraceStack', { div, layer, app, ui })
 *
 * Mounted by algo-config-panel.js for the `imageTrace` controls. The style picker lists whatever
 * Vectura.ToneStyles.list() holds (so styles registered by other modules show up automatically) and
 * renders each thumbnail from the user's own picture, lazily and latest-wins through PreviewScheduler.
 * Per-style parameters are generated from each style's `defaults` plus the optional label/range
 * table below (unknown keys get an inferred label and range).
 */
(() => {
  const Vectura = (window.Vectura = window.Vectura || {});
  const UI = (Vectura.UI = Vectura.UI || {});

  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

  // Per-style parameter metadata (labels/ranges). Anything not listed is inferred from the default.
  const META = {
    hatch: {
      angleDeg: { label: 'Angle', min: 0, max: 180, step: 1, unit: '°' },
      spacingMm: { label: 'Line Spacing', min: 0.2, max: 8, step: 0.05, unit: ' mm' },
    },
    crosshatch: {
      angleDeg: { label: 'Angle', min: 0, max: 180, step: 1, unit: '°' },
      spacingMm: { label: 'Line Spacing', min: 0.2, max: 8, step: 0.05, unit: ' mm' },
      layers: { label: 'Angle Layers', min: 1, max: 4, step: 1 },
      spread: { label: 'Tonal Spread', min: 0, max: 0.95, step: 0.01 },
    },
    waves: {
      angleDeg: { label: 'Angle', min: 0, max: 180, step: 1, unit: '°' },
      spacingMm: { label: 'Line Spacing', min: 0.2, max: 10, step: 0.05, unit: ' mm' },
      amplitudeMm: { label: 'Amplitude', min: 0, max: 8, step: 0.05, unit: ' mm' },
      wavelengthMm: { label: 'Wavelength', min: 0.5, max: 20, step: 0.1, unit: ' mm' },
      tighten: { label: 'Tighten With Tone', min: 0, max: 0.9, step: 0.01 },
      skipLight: { label: 'Skip White Areas', type: 'checkbox' },
    },
    /* w2-ink-a */
    opticalmix: {
      angleDeg: { label: 'Base Angle', min: 0, max: 180, step: 1, unit: '°' },
      spacingMm: { label: 'Line Spacing', min: 0.2, max: 8, step: 0.05, unit: ' mm' },
      pens: { label: 'Pens (0 = sheet)', min: 0, max: 5, step: 1 },
      spread: { label: 'Tonal Spread', min: 0, max: 0.95, step: 0.01 },
      segmentMm: { label: 'Dither Segment', min: 0.4, max: 8, step: 0.1, unit: ' mm' },
    },
    /* end w2-ink-a */
    contour: {
      levels: { label: 'Levels', min: 1, max: 24, step: 1 },
      detailMm: { label: 'Detail', min: 0.2, max: 3, step: 0.05, unit: ' mm' },
      smoothMm: { label: 'Smoothing', min: 0, max: 8, step: 0.1, unit: ' mm' },
      minTone: { label: 'Lightest Level', min: 0.02, max: 0.9, step: 0.01 },
      maxTone: { label: 'Darkest Level', min: 0.1, max: 0.98, step: 0.01 },
      /* w2-fills */
      indexEvery: { label: 'Index every Nth', min: 0, max: 12, step: 1 },
      indexPenSlot: { label: 'Index pen (0 = same)', min: 0, max: 8, step: 1 },
      /* end w2-fills */
    },
    /* w2-image-a */
    continuous: {
      spacingMm: { label: 'Point Spacing', min: 0.4, max: 8, step: 0.05, unit: ' mm' },
      shadowStart: { label: 'Shadow Starts', min: 0.1, max: 1, step: 0.01 },
      shadowPasses: { label: 'Shadow Passes', min: 0, max: 3, step: 1 },
      looseness: { label: 'Gesture Looseness', min: 0, max: 1, step: 0.01 },
      optimizeEffort: { label: 'Tour Effort (2-opt)', min: 0, max: 100, step: 1 },
    },
    burin: {
      angleDeg: { label: 'Angle', min: 0, max: 180, step: 1, unit: '°' },
      spacingMm: { label: 'Line Spacing', min: 0.4, max: 10, step: 0.05, unit: ' mm' },
      strands: { label: 'Strands (Swell)', min: 1, max: 5, step: 1 },
      relief: { label: 'Relief Bend', min: 0, max: 1, step: 0.01 },
      swellStart: { label: 'Swell Starts', min: 0.01, max: 0.9, step: 0.01 },
    },
    spiral: {
      spacingMm: { label: 'Turn Spacing', min: 0.4, max: 8, step: 0.05, unit: ' mm' },
      amplitudeMm: { label: 'Amplitude', min: 0, max: 6, step: 0.05, unit: ' mm' },
      wavelengthMm: { label: 'Wavelength', min: 0.5, max: 12, step: 0.1, unit: ' mm' },
      centerX: { label: 'Center X', min: 0, max: 100, step: 1, unit: '%' },
      centerY: { label: 'Center Y', min: 0, max: 100, step: 1, unit: '%' },
    },
    radial: {
      spacingMm: { label: 'Ray Spacing', min: 0.4, max: 8, step: 0.05, unit: ' mm' },
      centerX: { label: 'Center X', min: 0, max: 100, step: 1, unit: '%' },
      centerY: { label: 'Center Y', min: 0, max: 100, step: 1, unit: '%' },
      startAngleDeg: { label: 'Start Angle', min: 0, max: 360, step: 1, unit: '°' },
    },
    truchet: {
      spacingMm: { label: 'Tile Size', min: 1, max: 20, step: 0.1, unit: ' mm' },
      bands: { label: 'Arcs Per Corner', min: 1, max: 4, step: 1 },
    },
    hilbert: {
      minCellMm: { label: 'Finest Cell', min: 0.4, max: 8, step: 0.05, unit: ' mm' },
      maxCellMm: { label: 'Coarsest Cell', min: 1, max: 40, step: 0.5, unit: ' mm' },
      roundness: { label: 'Corner Rounding', min: 0, max: 3, step: 1 },
      contrast: { label: 'Tone Contrast', min: 0.2, max: 4, step: 0.05 },
    },
    /* end w2-image-a */
    /* w2-image-b */
    flow: {
      flowMode: { label: 'Direction Field', options: [['contour', 'Tone contours'], ['edges', 'Image edges'], ['noise', 'Flowing noise'], ['circles', 'Circles'], ['rays', 'Rays'], ['straight', 'Straight'], ['waves', 'Waves'], ['petals', 'Petal rings'], ['angle', 'Straight (legacy)']] },
      spacingMm: { label: 'Line Gap', min: 0.2, max: 8, step: 0.05, unit: ' mm' },
      gapPens: { label: 'Gap In Pen Widths (0 = use Line Gap)', min: 0, max: 20, step: 0.1 },
      lightSpacingFactor: { label: 'Light Area Gap Factor', min: 1, max: 8, step: 0.1 },
      angleDeg: { label: 'Angle', min: 0, max: 180, step: 1, unit: '°' },
      edgeBlend: { label: 'Bend Along Edges', min: 0, max: 1, step: 0.01 },
      clearance: { label: 'Clearance Share', min: 0.3, max: 0.95, step: 0.01 },
      turnLimitDeg: { label: 'Turn Limit (per mm)', min: 1, max: 180, step: 1, unit: '°' },
      seedMode: { label: 'Seeds', options: [['random', 'Random'], ['center', 'Center-out'], ['grid', 'Grid']] },
      centerX: { label: 'Center X', min: 0, max: 1, step: 0.01 },
      centerY: { label: 'Center Y', min: 0, max: 1, step: 0.01 },
      noiseScaleMm: { label: 'Noise Scale', min: 2, max: 200, step: 1, unit: ' mm' },
      waveLengthMm: { label: 'Wave Length', min: 2, max: 150, step: 1, unit: ' mm' },
      petalCount: { label: 'Petal Count', min: 2, max: 16, step: 1 }, // w4-image-d
      petalDepth: { label: 'Petal Depth', min: 0, max: 0.9, step: 0.01 }, // w4-image-d
      waveAmpDeg: { label: 'Wave Strength', min: 0, max: 90, step: 1, unit: '°' },
      contourSmoothMm: { label: 'Field Smoothing', min: 1, max: 30, step: 0.5, unit: ' mm' },
      minLengthMm: { label: 'Shortest Line', min: 0, max: 30, step: 0.5, unit: ' mm' },
    },
    topography: {
      spacingMm: { label: 'Contour Spacing', min: 0.2, max: 10, step: 0.05, unit: ' mm' },
      seedX: { label: 'Source X', min: 0, max: 1, step: 0.01 },
      seedY: { label: 'Source Y', min: 0, max: 1, step: 0.01 },
      toneInfluence: { label: 'Tone Influence', min: 0, max: 1, step: 0.01 },
      detailMm: { label: 'Detail', min: 0.2, max: 3, step: 0.05, unit: ' mm' },
      smoothMm: { label: 'Smoothing', min: 0, max: 8, step: 0.1, unit: ' mm' },
      backgroundCutoff: { label: 'Background Cutoff (0 = off)', min: 0, max: 0.9, step: 0.01 },
      minIslandMm2: { label: 'Smallest Island', min: 0, max: 200, step: 1, unit: ' mm²' },
      maxLevels: { label: 'Max Contours', min: 10, max: 1000, step: 10 },
    },
    /* end w2-image-b */
    /* w3-image-b */
    network: {
      mode: { label: 'Join Points As', type: 'select', options: [['voronoi', 'Voronoi walls'], ['delaunay', 'Delaunay mesh'], ['mst', 'Spanning branches'], ['route', 'Single route']], headline: true },
      spacingMm: { label: 'Point Spacing', min: 0.8, max: 12, step: 0.05, unit: ' mm' },
      sparseFactor: { label: 'Light Spacing Factor', min: 1, max: 8, step: 0.1 },
      linkFactor: { label: 'Link Limit (x point gap)', min: 0.8, max: 6, step: 0.05 },
      loops: { label: 'Loop Round Each Point', type: 'checkbox' },
      loopMm: { label: 'Loop Radius', min: 0.1, max: 3, step: 0.05, unit: ' mm' },
      tidyEffort: { label: 'Route Tidy Effort', min: 0, max: 100, step: 5 },
    },
    halftone: {
      family: { label: 'Marks', type: 'select', options: [['dots', 'Dots'], ['lines', 'Lines'], ['bands', 'Bands']], headline: true },
      shape: { label: 'Gradient', type: 'select', options: [['linear', 'Linear'], ['radial', 'Radial']], headline: true },
      inks: { label: 'Inks', min: 1, max: 2, step: 1 },
      spacingMm: { label: 'Screen Spacing', min: 0.8, max: 15, step: 0.05, unit: ' mm' },
      screenAngleDeg: { label: 'Screen Angle', min: 0, max: 180, step: 1, unit: '°' },
      gradientAngleDeg: { label: 'Gradient Direction', min: 0, max: 360, step: 1, unit: '°' },
      centerX: { label: 'Radial Center X', min: 0, max: 1, step: 0.01 },
      centerY: { label: 'Radial Center Y', min: 0, max: 1, step: 0.01 },
      startDensity: { label: 'Start Density', min: 0, max: 1, step: 0.01 },
      endDensity: { label: 'End Density', min: 0, max: 1, step: 0.01 },
      bias: { label: 'Ramp Bias', min: 0.2, max: 5, step: 0.05 },
      imageMix: { label: 'Follow Picture', min: 0, max: 1, step: 0.01 },
      ink2PenSlot: { label: 'Second Ink Pen (0 = same)', min: 0, max: 8, step: 1 },
    },
    /* end w3-image-b */
    /* w4-image-b */
    rdtexture: {
      pattern: { label: 'Pattern', type: 'select', options: [['maze', 'Maze'], ['coral', 'Coral'], ['spots', 'Spots'], ['ridges', 'Aligned ridges']], headline: true },
      scaleMm: { label: 'Pattern Scale', min: 1, max: 20, step: 0.1, unit: ' mm' },
      iterations: { label: 'Iterations', min: 100, max: 8000, step: 50 },
      gain: { label: 'Tone Strength', min: 0, max: 1, step: 0.01 },
      level: { label: 'Contour Level', min: 0.1, max: 0.4, step: 0.005 },
      toneCutoff: { label: 'Light Cutoff', min: 0, max: 0.5, step: 0.01 },
      ridgeAngleDeg: { label: 'Ridge Angle', min: 0, max: 180, step: 1, unit: '°' },
      minLengthMm: { label: 'Shortest Line', min: 0, max: 20, step: 0.1, unit: ' mm' },
      seed: { label: 'Seed', min: 1, max: 999, step: 1 },
    },
    /* end w4-image-b */
  };
  /* w2-image-d */
  // Non-numeric controls (select / text) and which controls are the headline (shown) vs folded away per style.
  Object.assign(META, {
    wander: {
      inkAmount: { label: 'Ink amount', min: 0, max: 1, step: 0.01, headline: true },
      mode: { label: 'Mode', type: 'select', options: [['free', 'Free'], ['maze', 'Maze'], ['curly', 'Curly'], ['swirl', 'Swirl'], ['edge', 'Edge-boosted']] },
      candidates: { label: 'Directions tried', min: 3, max: 25, step: 1 },
      turnLimitDeg: { label: 'Turn limit', min: 5, max: 170, step: 1, unit: '°' },
      minStrokeMm: { label: 'Min stroke', min: 0, max: 60, step: 0.5, unit: ' mm' },
      modeStrength: { label: 'Mode strength', min: 0, max: 2, step: 0.05 },
    },
    letters: {
      cellMm: { label: 'Cell size', min: 1.5, max: 20, step: 0.1, unit: ' mm', headline: true },
      mode: { label: 'Mode', type: 'select', options: [['ranked', 'Ranked letters'], ['word', 'Spell a word']] },
      word: { label: 'Word', type: 'text' },
      charset: { label: 'Letters', type: 'text' },
      font: { label: 'Font', type: 'select', options: [['sans', 'Regular'], ['italic', 'Oblique'], ['condensed', 'Condensed'], ['wide', 'Wide']] },
      variety: { label: 'Variety', min: 0, max: 1, step: 0.01 },
      fill: { label: 'Cell fill', min: 0.3, max: 1, step: 0.01 },
      minSize: { label: 'Lightest size', min: 0.1, max: 1, step: 0.01 },
    },
    worm: {
      threshold: { label: 'Dots to worms at', min: 0.1, max: 1, step: 0.01, headline: true },
      minDistanceMm: { label: 'Min distance', min: 0.4, max: 6, step: 0.05, unit: ' mm' },
      wormLength: { label: 'Worm length', min: 2, max: 40, step: 1 },
      flowSmoothMm: { label: 'Flow smoothing', min: 0.5, max: 12, step: 0.1, unit: ' mm' },
      edgeFadeMm: { label: 'Edge fade', min: 0, max: 40, step: 0.5, unit: ' mm' },
      invert: { label: 'Dark paper (invert)', type: 'checkbox' },
      dotMode: { label: 'Dot', type: 'select', options: [['circle', 'Circle'], ['tap', 'Tap']] },
      sparseFactor: { label: 'Light spacing', min: 1, max: 10, step: 0.1 },
      maxDots: { label: 'Max dots (0 = auto)', min: 0, max: 20000, step: 50 },
    },
  });
  /* end w2-image-d */
  /* w3-image-c */
  Object.assign(META, {
    tonetile: {
      tileMode: { label: 'Tile Shape', type: 'select', options: [['stones', 'Stones'], ['triangles', 'Triangles'], ['rects', 'Recursive rectangles'], ['regions', 'Tone regions'], ['quadtree', 'Quadtree outline only']] },
      tileMm: { label: 'Tile Size', min: 3, max: 40, step: 0.5, unit: ' mm', headline: true },
      minTileMm: { label: 'Smallest Tile', min: 1, max: 20, step: 0.5, unit: ' mm' },
      varLimit: { label: 'Split When Tone Varies', min: 0.02, max: 0.5, step: 0.01 },
      jitter: { label: 'Irregularity', min: 0, max: 1, step: 0.01 },
      spacingMm: { label: 'Darkest Line Gap', min: 0.2, max: 6, step: 0.05, unit: ' mm' },
      maxSpacingMm: { label: 'Lightest Line Gap', min: 0.5, max: 12, step: 0.1, unit: ' mm' },
      lightCut: { label: 'Blank Below Tone', min: 0, max: 0.8, step: 0.01 },
      angleDeg: { label: 'Angle', min: 0, max: 180, step: 1, unit: '°' },
      angleMode: { label: 'Angles', type: 'select', options: [['varied', 'Varied per tile'], ['fixed', 'Same in every tile']] },
      crossAbove: { label: 'Cross-hatch Above Tone', min: 0.3, max: 1, step: 0.01 },
      outlines: { label: 'Tile Outlines', type: 'checkbox' },
    },
    contourportrait: {
      spacingMm: { label: 'Offset Spacing', min: 0.4, max: 10, step: 0.05, unit: ' mm', headline: true },
      bgCutoff: { label: 'Background Cutoff', min: 0, max: 0.9, step: 0.01 },
      breakTone: { label: 'Lines Break Above Tone', min: 0.1, max: 1, step: 0.01 },
      detailMm: { label: 'Detail', min: 0.2, max: 3, step: 0.05, unit: ' mm' },
      smoothMm: { label: 'Smoothing', min: 0, max: 8, step: 0.1, unit: ' mm' },
      minIslandMm2: { label: 'Smallest Island', min: 0, max: 200, step: 1, unit: ' mm²' },
      edgeIsBoundary: { label: 'Picture Edge Is An Outline', type: 'checkbox' },
      maxLevels: { label: 'Max Offset Lines', min: 10, max: 1000, step: 10 },
    },
    tickhatch: {
      rowMm: { label: 'Row Spacing', min: 0.4, max: 8, step: 0.05, unit: ' mm', headline: true },
      tickGapMm: { label: 'Tick Gap', min: 0.4, max: 10, step: 0.05, unit: ' mm' },
      minLenMm: { label: 'Shortest Tick', min: 0.3, max: 10, step: 0.1, unit: ' mm' },
      maxLenMm: { label: 'Longest Tick', min: 0.5, max: 20, step: 0.1, unit: ' mm' },
      curl: { label: 'Comma Curl', min: 0, max: 2, step: 0.05 },
      rowAngleDeg: { label: 'Row Angle', min: 0, max: 180, step: 1, unit: '°' },
      baseAngleDeg: { label: 'Tick Angle (flat areas)', min: 0, max: 180, step: 1, unit: '°' },
      follow: { label: 'Follow Folds', min: 0, max: 1, step: 0.01 },
      slopeSmoothMm: { label: 'Slope Smoothing', min: 0.5, max: 12, step: 0.1, unit: ' mm' },
      lightCut: { label: 'Blank Below Tone', min: 0, max: 0.8, step: 0.01 },
    },
  });
  /* end w3-image-c */
  /* w4-image-d */
  Object.assign(META, {
    superflower: {
      shape: { label: 'Mark Shape', type: 'select', options: [['flower', 'Flower'], ['star', 'Star'], ['blob', 'Blob']] },
      cellMm: { label: 'Cell Size', min: 2, max: 30, step: 0.5, unit: ' mm', headline: true },
      minScale: { label: 'Smallest Mark (share of cell)', min: 0.05, max: 1, step: 0.01 },
      lobes: { label: 'Lobes / Points', min: 2, max: 16, step: 1 },
      sharpness: { label: 'Sharpness', min: 0, max: 1, step: 0.01 },
      rings: { label: 'Rings Per Mark', min: 1, max: 4, step: 1 },
      stagger: { label: 'Stagger Rows', type: 'checkbox' },
      spin: { label: 'Random Spin', min: 0, max: 1, step: 0.01 },
      lightCut: { label: 'Blank Below Tone', min: 0, max: 0.8, step: 0.01 },
    },
  });
  /* end w4-image-d */
  /* w4-image-c */
  Object.assign(META, {
    depthportrait: {
      depthPng: { label: 'Depth Map (16-bit PNG)', type: 'file' },
      source: { label: 'Height From', type: 'select', options: [['depth', 'Depth map (photo if none)'], ['photo', 'Photo brightness']] },
      levels: { label: 'Contour Count', min: 2, max: 60, step: 1, headline: true },
      seaLevel: { label: 'Sea Level', min: 0, max: 0.9, step: 0.01 },
      reliefLimit: { label: 'Relief Limit', min: 0.1, max: 1, step: 0.01 },
      reliefMix: { label: 'Photo Relief', min: 0, max: 1, step: 0.01 },
      invertDepth: { label: 'Flip Near And Far', type: 'checkbox' },
      coastline: { label: 'Draw Coastline', type: 'checkbox' },
      shadowLines: { label: 'Shadow Contours', min: 0, max: 12, step: 1 },
      shadowTone: { label: 'Shadows Start At Tone', min: 0.2, max: 0.98, step: 0.01 },
      minIslandMm2: { label: 'Smallest Island', min: 0, max: 200, step: 1, unit: ' mm²' },
      indexEvery: { label: 'Second-pen Every Nth', min: 0, max: 20, step: 1 },
      indexPenSlot: { label: 'Nth-contour Pen (0 = same)', min: 0, max: 8, step: 1 },
      coastPenSlot: { label: 'Coastline Pen (0 = same)', min: 0, max: 8, step: 1 },
      detailMm: { label: 'Detail', min: 0.2, max: 3, step: 0.05, unit: ' mm' },
      smoothMm: { label: 'Smoothing', min: 0, max: 8, step: 0.1, unit: ' mm' },
    },
    dithermarks: {
      mode: { label: 'Mark Choice', type: 'select', options: [['ordered', 'Ordered threshold'], ['diffusion', 'Error diffusion'], ['sized', 'Tone-sized halftone']] },
      mark: { label: 'Mark', type: 'select', options: [['circle', 'Circle'], ['square', 'Square'], ['dot', 'Dot (one pen tap)'], ['line', 'Angled line'], ['x', 'X'], ['plus', 'Plus']] },
      cellMm: { label: 'Cell Size', min: 0.5, max: 12, step: 0.1, unit: ' mm', headline: true },
      markMm: { label: 'Mark Size', min: 0.2, max: 12, step: 0.1, unit: ' mm' },
      minMarkMm: { label: 'Smallest Mark (sized)', min: 0.1, max: 6, step: 0.1, unit: ' mm' },
      markAngleDeg: { label: 'Mark Angle', min: 0, max: 180, step: 1, unit: '°' },
      lightCut: { label: 'Blank Below Tone', min: 0, max: 0.8, step: 0.01 },
    },
  });
  /* end w4-image-c */
  const HIDDEN = new Set(['stepMm', 'penWidthMm', 'maxLines', 'maxSamples', 'maxPoints', 'toneCutoff', 'maxPaths', 'maxCells']);

  const prettify = (key) => {
    const base = key.replace(/(Mm|Deg)$/, '').replace(/([a-z])([A-Z])/g, '$1 $2');
    return base.charAt(0).toUpperCase() + base.slice(1);
  };

  // Control descriptors for a style: [{ key, label, type, min, max, step, unit, def }].
  const paramDefs = (styleId) => {
    const style = Vectura.ToneStyles && Vectura.ToneStyles.get(styleId);
    if (!style) return [];
    const table = META[styleId] || {};
    const out = [];
    const seeded = (Vectura.TONE_CONFIG && Vectura.TONE_CONFIG.newEntryParams && Vectura.TONE_CONFIG.newEntryParams[styleId]) || {}; // w2-image-b
    const allDefs = { ...(style.defaults || {}), ...seeded };
    Object.keys(allDefs).forEach((key) => {
      if (HIDDEN.has(key)) return;
      const def = allDefs[key];
      const m = table[key] || {};
      /* w2-image-d */
      if (m.type === 'select' || m.type === 'text' || m.type === 'file' /* w4-image-c */ || Array.isArray(m.options) /* w2-image-b */) { out.push({ key, label: m.label || prettify(key), type: m.type || 'select', options: m.options || [], def, headline: !!m.headline }); return; }
      /* end w2-image-d */
      if (typeof def === 'boolean' || m.type === 'checkbox') { out.push({ key, label: m.label || prettify(key), type: 'checkbox', def: !!def, headline: !!m.headline }); return; }
      if (typeof def !== 'number') return;
      const unit = m.unit != null ? m.unit : (/Deg$/.test(key) ? '°' : /Mm$/.test(key) ? ' mm' : '');
      const max = m.max != null ? m.max : Math.max(1, def * 4);
      const min = m.min != null ? m.min : 0;
      const step = m.step != null ? m.step : (max - min > 20 ? 1 : 0.05);
      out.push({ key, label: m.label || prettify(key), type: 'range', min, max, step, unit, def, headline: !!m.headline });
    });
    return out;
  };

  const maskOptions = [
    ['all', 'All tones'], ['light', 'Light'], ['mid', 'Mid'], ['shadow', 'Shadow'], ['custom', 'Custom range'],
  ];

  const penList = () => (Array.isArray(Vectura.SETTINGS && Vectura.SETTINGS.pens) ? Vectura.SETTINGS.pens : []);
  const layerPenWidth = (layer) => {
    const pen = penList().find((pn) => pn && pn.id === layer.penId) || penList()[0];
    return pen && Number(pen.width) > 0 ? Number(pen.width) : 0.35;
  };
  const trace = () => Vectura.ImageTrace;

  const selection = new Map(); // layer id -> selected stack index
  const foldState = new Map(); // layer id:style -> folded section open (w2-image-d)
  const thumbCache = new Map(); // key -> array of polylines (normalized 0..1)
  let scheduler = null;
  const getScheduler = () => {
    if (scheduler) return scheduler;
    try { scheduler = Vectura.PreviewScheduler.create({ adapter: 'idle' }); } catch (e) { scheduler = null; }
    return scheduler;
  };

  /* w4-image-a: net paper-aware flip, so thumbnails match the drawn result */
  const paperFlipped = (p) => {
    const RM = Vectura.RegionMap;
    if (!RM) return !!p.invert;
    const S = Vectura.SETTINGS || {};
    const m = /^#?([0-9a-f]{6})$/i.exec(String((S.paper && S.paper.color) || S.bgColor || ''));
    const n = m ? parseInt(m[1], 16) : 0xffffff;
    const lum = (((n >> 16) & 255) * 0.2126 + ((n >> 8) & 255) * 0.7152 + (n & 255) * 0.0722) / 255;
    return RM.paperFlags(p, (p.paperInvert === 'auto' && !RM.paperChosen(S)) ? 1 : lum).flipped;
  };
  const adjustments = (p) => ({
    brightness: (Number(p.brightness) || 0) / 100,
    contrast: (Number(p.contrast) || 0) / 100,
    gamma: Math.max(0.05, Number(p.gamma) || 1),
    blackPoint: clamp((Number(p.blackPoint) || 0) / 100, 0, 0.98),
    whitePoint: clamp((p.whitePoint == null ? 100 : Number(p.whitePoint)) / 100, 0.02, 1),
    blurMm: 0, // the blur is in document mm; thumbnails use their own scale
    invert: paperFlipped(p), // w4-image-a (was !!p.invert)
  });

  // Computes thumbnail polylines (in 0..1 of the thumbnail box) for one style. Pure given the inputs.
  const computeThumb = (styleId, img, p, penWidthMm, docWidthMm) => {
    const T = trace();
    const W = 60; const aspect = img.height ? img.width / img.height : 1;
    let w = W; let h = W / aspect;
    if (h > W * 0.75) { h = W * 0.75; w = h * aspect; }
    // The thumbnail is a 60 mm swatch drawn at ~1.5x the document's line scale, so the lines stay readable at
    // 70 px wide instead of merging into a solid fill (docWidthMm only caps the scale for tiny documents).
    const f = Math.min(1.5, Math.max(0.2, docWidthMm / 60));
    const tone = Vectura.ToneMap.fromImageData(img, { x0: 0, y0: 0, widthMm: w, heightMm: h, cellSizeMm: Math.max(0.15, w / 90), ...adjustments(p) });
    const style = Vectura.ToneStyles.get(styleId);
    const params = {};
    Object.keys(style.defaults || {}).forEach((k) => { if (typeof style.defaults[k] === 'number' && /Mm$/.test(k)) params[k] = style.defaults[k] * f; });
    params.maxLines = 400; params.maxSamples = 80000; params.maxPoints = 60000;
    const res = T.generateEntry(tone, { style: styleId, mask: 'all', params }, penWidthMm * f, null);
    return { w, h, paths: res.paths.map((path) => path.map((pt) => [pt.x / w, pt.y / h])), aspect: w / h };
  };

  const drawThumb = (canvas, data) => {
    try { drawThumbUnsafe(canvas, data); } catch (e) { /* canvas unavailable (headless) */ }
  };
  const drawThumbUnsafe = (canvas, data) => {
    const ctx = canvas.getContext && canvas.getContext('2d');
    if (!ctx) return;
    const cw = canvas.width; const ch = canvas.height;
    ctx.clearRect(0, 0, cw, ch);
    ctx.fillStyle = '#f4f4f5'; ctx.fillRect(0, 0, cw, ch);
    if (!data) return;
    const s = Math.min(cw / data.w, ch / data.h) * 0.94;
    const ox = (cw - data.w * s) / 2; const oy = (ch - data.h * s) / 2;
    ctx.strokeStyle = '#18181b'; ctx.lineWidth = Math.max(0.8, cw / 110); ctx.lineJoin = 'round'; ctx.lineCap = 'round';
    ctx.beginPath();
    data.paths.forEach((path) => {
      path.forEach((pt, i) => { const x = ox + pt[0] * data.w * s; const y = oy + pt[1] * data.h * s; if (i) ctx.lineTo(x, y); else ctx.moveTo(x, y); });
    });
    ctx.stroke();
  };

  const pushHistoryOnce = (app, gesture) => {
    if (!gesture.pushed && app.pushHistory) app.pushHistory();
    gesture.pushed = true;
  };

  const mountSource = ({ div, layer, app, ui }) => {
    const IS = Vectura.ImageSource;
    const p = layer.params;
    const has = Boolean(p.imageSrc);
    const raster = IS && IS.get(p);
    const dims = p.imageWidth && p.imageHeight ? `${p.imageWidth} × ${p.imageHeight} px` : raster ? `${raster.width} × ${raster.height} px` : '';
    div.classList.add('it-source');
    div.innerHTML = `
      <div class="it-source-row">
        <div class="it-source-thumb">${has ? `<img src="${esc(p.imageSrc)}" alt="" />` : '<canvas width="96" height="96" data-it-builtin aria-hidden="true"></canvas>'}</div>
        <div class="it-source-meta">
          <div class="it-source-name" title="${esc(has ? p.imageName : 'Built-in sphere')}">${esc(has ? (p.imageName || 'picture') : 'Built-in sphere')}</div>
          <div class="it-source-size">${has ? esc(dims) : 'Choose a picture to trace'}</div>
        </div>
        <div class="it-source-actions">
          <button type="button" class="it-btn" data-it-replace>${has ? 'Replace' : 'Choose…'}</button>
          ${has ? '<button type="button" class="it-btn" data-it-clear>Clear</button>' : ''}
        </div>
      </div>
      <input type="file" accept="image/*" data-it-file hidden />`;
    const cv = div.querySelector('[data-it-builtin]');
    if (cv && IS) {
      try {
        const ctx = cv.getContext('2d');
        if (ctx && typeof ctx.createImageData === 'function') {
          const id = ctx.createImageData(96, 96);
          for (let y = 0; y < 96; y++) for (let x = 0; x < 96; x++) {
            const v = Math.round(IS.builtin(x / 95, y / 95) * 255); const i = (y * 96 + x) * 4;
            id.data[i] = id.data[i + 1] = id.data[i + 2] = v; id.data[i + 3] = 255;
          }
          ctx.putImageData(id, 0, 0);
        }
      } catch (e) { /* canvas unavailable (headless): leave blank */ }
    }
    const file = div.querySelector('[data-it-file]');
    div.querySelector('[data-it-replace]').onclick = () => file.click();
    file.onchange = (e) => {
      const f = e.target.files && e.target.files[0];
      if (!f) return;
      const reader = new FileReader();
      reader.onload = () => {
        const dataUrl = String(reader.result || '');
        const im = new Image();
        const finish = (w, h) => {
          if (app.pushHistory) app.pushHistory();
          p.imageSrc = dataUrl; p.imageName = f.name || 'picture'; p.imageSourceKind = 'imported';
          p.imageWidth = w || 0; p.imageHeight = h || 0;
          p.imageId = IS ? IS.decode(dataUrl, () => { app.regen(); }) : '';
          ui.storeLayerParams(layer); app.regen(); ui.buildControls();
        };
        im.onload = () => finish(im.naturalWidth, im.naturalHeight);
        im.onerror = () => finish(0, 0);
        im.src = dataUrl;
      };
      reader.readAsDataURL(f);
    };
    const clear = div.querySelector('[data-it-clear]');
    if (clear) {
      clear.onclick = () => {
        if (app.pushHistory) app.pushHistory();
        Object.assign(p, { imageSrc: '', imageName: '', imageId: '', imageSourceKind: 'builtin', imageWidth: 0, imageHeight: 0 });
        ui.storeLayerParams(layer); app.regen(); ui.buildControls();
      };
    }
  };

  /* w4-image-a: region map picture row (upload, colour swatches, small labelled preview) */
  const mountRegionMap = ({ div, layer, app, ui }) => {
    const IS = Vectura.ImageSource;
    const RM = Vectura.RegionMap;
    const p = layer.params;
    const has = Boolean(p.regionMapSrc);
    div.classList.add('it-source', 'it-region-map');
    div.innerHTML = `
      <div class="it-source-row">
        <div class="it-source-thumb">${has ? `<img src="${esc(p.regionMapSrc)}" alt="" />` : ''}</div>
        <div class="it-source-meta">
          <div class="it-source-name" title="${esc(p.regionMapName || '')}">${esc(has ? (p.regionMapName || 'region map') : 'No region map')}</div>
          <div class="it-source-size" data-it-region-note>${has ? '' : 'Paint flat colours, one per area (up to 6)'}</div>
        </div>
        <div class="it-source-actions">
          <button type="button" class="it-btn" data-it-region-pick>${has ? 'Replace' : 'Choose…'}</button>
          ${has ? '<button type="button" class="it-btn" data-it-region-clear>Clear</button>' : ''}
        </div>
      </div>
      <div class="it-region-swatches" data-it-region-swatches></div>
      <input type="file" accept="image/*" data-it-region-file hidden />`;
    const fillSwatches = () => {
      const host = div.querySelector('[data-it-region-swatches]');
      const note = div.querySelector('[data-it-region-note]');
      let colors = [];
      if (has && RM && IS && IS.store && IS.store[p.regionMapId]) colors = RM.quantize(IS.store[p.regionMapId], RM.MAX_REGIONS).colors;
      host.innerHTML = colors.map((c, i) => `<span class="it-region-chip" data-it-region-chip="${i}"><span class="it-region-dot" style="background:${esc(c)}"></span>Region ${i + 1}</span>`).join('');
      if (has && note) note.textContent = colors.length ? `${colors.length} region${colors.length === 1 ? '' : 's'} found. Each takes the style of the same number below.` : 'Reading the picture…';
    };
    fillSwatches();
    if (has && IS && !(IS.store && IS.store[p.regionMapId])) { RM.ensureMap(p, IS, () => { if (div.isConnected) fillSwatches(); }); }
    const file = div.querySelector('[data-it-region-file]');
    div.querySelector('[data-it-region-pick]').onclick = () => file.click();
    file.onchange = (e) => {
      const f = e.target.files && e.target.files[0];
      if (!f) return;
      const reader = new FileReader();
      reader.onload = () => {
        const dataUrl = String(reader.result || '');
        if (app.pushHistory) app.pushHistory();
        p.regionMapSrc = dataUrl; p.regionMapName = f.name || 'region map';
        p.regionMapId = IS ? IS.decode(dataUrl, () => { app.regen(); if (div.isConnected) ui.buildControls(); }) : '';
        ui.storeLayerParams(layer); app.regen(); ui.buildControls();
      };
      reader.readAsDataURL(f);
    };
    const clear = div.querySelector('[data-it-region-clear]');
    if (clear) clear.onclick = () => {
      if (app.pushHistory) app.pushHistory();
      Object.assign(p, { regionMapSrc: '', regionMapId: '', regionMapName: '' });
      ui.storeLayerParams(layer); app.regen(); ui.buildControls();
    };
  };
  /* end w4-image-a */

  const mountStack = ({ div, layer, app, ui }) => {
    const T = trace();
    const TS = Vectura.ToneStyles;
    const p = layer.params;
    if (!Array.isArray(p.stack)) p.stack = T.defaultStack();
    const stack = p.stack;
    let sel = clamp(selection.get(layer.id) || 0, 0, Math.max(0, stack.length - 1));
    selection.set(layer.id, sel);
    const entry = stack[sel];
    const gesture = { pushed: false };
    const styles = TS.list();
    /* w4-image-a: with regions on, entry N paints region N (up to 6) */
    const regionOn = p.regionMode === 'tone' || p.regionMode === 'map';
    const stackMax = regionOn ? (Vectura.RegionMap ? Vectura.RegionMap.MAX_REGIONS : 6) : T.CONFIG.maxStack;
    const regionRep = regionOn && T.reportFor ? (T.reportFor(p) || {}).region : null;
    const regionColors = (regionRep && regionRep.colors) || [];
    const regionLabel = (i) => (p.regionMode === 'tone' && Vectura.RegionMap ? Vectura.RegionMap.BAND_LABELS[i] : null) || `Region ${i + 1}`;
    /* end w4-image-a */

    const apply = (mutate, { rebuild = true } = {}) => {
      if (app.pushHistory) app.pushHistory();
      mutate();
      ui.storeLayerParams(layer); app.regen();
      if (rebuild) ui.buildControls();
    };

    div.classList.add('it-stack');
    const rowHtml = (e, i) => {
      const pen = penList().find((pn) => pn && pn.id === e.penId);
      const label = (TS.get(e.style) && TS.get(e.style).label) || e.style;
      const maskLabel = (maskOptions.find((m) => m[0] === e.mask) || maskOptions[0])[1];
      return `<div class="it-row${i === sel ? ' is-selected' : ''}${e.visible === false ? ' is-hidden' : ''}" data-it-row="${i}">
        <button type="button" class="it-icon-btn" data-it-eye="${i}" aria-label="${e.visible === false ? 'Show' : 'Hide'} ${esc(label)}" aria-pressed="${e.visible !== false}" title="${e.visible === false ? 'Show' : 'Hide'} style">${e.visible === false ? '○' : '●'}</button>
        <button type="button" class="it-row-main" data-it-select="${i}">${regionOn ? `<span class="it-region-dot" data-it-region-dot="${i}" style="background:${esc(regionColors[i] || 'transparent')}" title="${esc(regionLabel(i))}"></span><span class="it-row-region">${esc(regionLabel(i))}</span>` : ''}<span class="it-row-name">${esc(label)}</span><span class="it-row-mask">${esc(maskLabel)}</span><span class="it-pen-dot" style="background:${esc(pen ? pen.color : 'transparent')}"></span></button>
        <button type="button" class="it-icon-btn" data-it-up="${i}" aria-label="Move ${esc(label)} up" ${i === 0 ? 'disabled' : ''}>↑</button>
        <button type="button" class="it-icon-btn" data-it-down="${i}" aria-label="Move ${esc(label)} down" ${i === stack.length - 1 ? 'disabled' : ''}>↓</button>
        <button type="button" class="it-icon-btn" data-it-del="${i}" aria-label="Delete ${esc(label)}" ${stack.length <= 1 ? 'disabled' : ''}>✕</button>
      </div>`;
    };
    div.innerHTML = `
      <div class="it-label">Style</div>
      <div class="it-picker" role="listbox" aria-label="Style">${styles.map((id) => {
        const st = TS.get(id);
        return `<button type="button" class="it-style${entry && entry.style === id ? ' is-active' : ''}" role="option" aria-selected="${!!(entry && entry.style === id)}" data-it-style="${esc(id)}" title="${esc(st.label)}"><canvas width="144" height="108" aria-hidden="true"></canvas><span>${esc(st.label)}</span></button>`;
      }).join('')}</div>
      <div class="it-label">Style stack <span class="it-sub">(${stack.length} of ${stackMax})</span></div>
      <div class="it-stack-list">${stack.map(rowHtml).join('')}</div>
      <button type="button" class="it-btn it-add" data-it-add ${stack.length >= stackMax ? 'disabled' : ''}>+ Add style</button>
      <div class="it-entry" data-it-entry></div>
      <div class="it-readout" data-it-readout></div>`;

    // Stack actions.
    div.querySelectorAll('[data-it-select]').forEach((b) => { b.onclick = () => { selection.set(layer.id, Number(b.dataset.itSelect)); ui.buildControls(); }; });
    div.querySelectorAll('[data-it-eye]').forEach((b) => { b.onclick = () => apply(() => { const e = stack[Number(b.dataset.itEye)]; e.visible = e.visible === false; }); });
    div.querySelectorAll('[data-it-up]').forEach((b) => { b.onclick = () => { const i = Number(b.dataset.itUp); apply(() => { [stack[i - 1], stack[i]] = [stack[i], stack[i - 1]]; selection.set(layer.id, sel === i ? i - 1 : sel === i - 1 ? i : sel); }); }; });
    div.querySelectorAll('[data-it-down]').forEach((b) => { b.onclick = () => { const i = Number(b.dataset.itDown); apply(() => { [stack[i + 1], stack[i]] = [stack[i], stack[i + 1]]; selection.set(layer.id, sel === i ? i + 1 : sel === i + 1 ? i : sel); }); }; });
    div.querySelectorAll('[data-it-del]').forEach((b) => { b.onclick = () => apply(() => { stack.splice(Number(b.dataset.itDel), 1); selection.set(layer.id, clamp(sel, 0, stack.length - 1)); }); });
    div.querySelector('[data-it-add]').onclick = () => apply(() => {
      const used = new Set(stack.map((e) => e.style));
      const style = styles.find((id) => !used.has(id)) || (entry && entry.style) || 'hatch';
      stack.push(T.newEntry(style, { mask: stack.length ? 'shadow' : 'all' }));
      selection.set(layer.id, stack.length - 1);
    });
    div.querySelectorAll('[data-it-style]').forEach((b) => { b.onclick = () => apply(() => { entry.style = b.dataset.itStyle; entry.params = T.newEntryParams(b.dataset.itStyle); }); });

    // Selected entry editor.
    const host = div.querySelector('[data-it-entry]');
    const defs = paramDefs(entry.style);
    const pensHtml = ['<option value="">Layer pen</option>'].concat(penList().map((pn) => `<option value="${esc(pn.id)}" ${entry.penId === pn.id ? 'selected' : ''}>${esc(pn.name || pn.id)} · ${Number(pn.width).toFixed(2)} mm</option>`)).join('');
    host.innerHTML = `
      <div class="it-grid">
        <label class="it-field"><span class="it-label">Tonal mask</span><select data-it-mask>${maskOptions.map((m) => `<option value="${m[0]}" ${entry.mask === m[0] ? 'selected' : ''}>${m[1]}</option>`).join('')}</select></label>
        <label class="it-field"><span class="it-label">Pen</span><select data-it-pen>${pensHtml}</select></label>
      </div>
      <div class="it-custom" data-it-custom ${entry.mask === 'custom' ? '' : 'hidden'}></div>
      <div class="it-chip it-chip-spacing" data-it-spacing></div>
      <div class="it-params" data-it-params></div>`;
    host.querySelector('[data-it-mask]').onchange = (e) => apply(() => { entry.mask = e.target.value; });
    host.querySelector('[data-it-pen]').onchange = (e) => apply(() => { entry.penId = e.target.value; });

    const penWidth = () => {
      const pen = penList().find((pn) => pn && pn.id === entry.penId);
      return pen && Number(pen.width) > 0 ? Number(pen.width) : layerPenWidth(layer);
    };
    const updateSpacingChip = () => {
      const w = penWidth();
      const el = host.querySelector('[data-it-spacing]');
      el.textContent = `min ${T.minSpacingMm(w).toFixed(2)} mm, ${T.CONFIG.minGapPenFactor} × the ${w.toFixed(2)} mm pen`;
    };
    updateSpacingChip();

    const mkSlider = (target, { label, value, min, max, step, unit, def, onChange, onCommit }) => {
      const row = document.createElement('div');
      row.className = 'it-slider';
      row.innerHTML = `<label class="control-label">${esc(label)}</label>`;
      target.appendChild(row);
      const prec = String(step).includes('.') ? String(step).split('.')[1].length : 0;
      UI.Slider(row, {
        value, min, max, step, precision: prec, ariaLabel: label, defaultValue: def,
        format: (v) => `${Number(v).toFixed(prec)}${unit || ''}`,
        parse: (t) => parseFloat(String(t).replace(unit || '', '')),
        onChange, onCommit,
      });
    };

    if (entry.mask === 'custom') {
      const custom = host.querySelector('[data-it-custom]');
      const bind = (key, label) => mkSlider(custom, {
        label, value: Math.round((Number(entry[key]) || 0) * 100), min: 0, max: 100, step: 1, unit: '%', def: key === 'maskLo' ? 30 : 100,
        onChange: (v) => { pushHistoryOnce(app, gesture); entry[key] = v / 100; ui.storeLayerParams(layer); app.regen({ preview: true }); },
        onCommit: (v) => { pushHistoryOnce(app, gesture); gesture.pushed = false; entry[key] = v / 100; ui.storeLayerParams(layer); app.regen(); },
      });
      bind('maskLo', 'Mask from (ink)'); bind('maskHi', 'Mask to (ink)');
    }

    /* w3-image-a: per-style usage for the residual stack, and the ink-to-pen list for ink separation */
    if (p.residualStack) {
      const usageHost = document.createElement('div');
      usageHost.setAttribute('data-it-usage', '');
      host.querySelector('[data-it-custom]').after(usageHost);
      mkSlider(usageHost, {
        label: 'Usage (share of darkness consumed)', value: Math.round((Number(entry.usage) || 1) * 100), min: 5, max: 100, step: 1, unit: '%', def: 100,
        onChange: (v) => { pushHistoryOnce(app, gesture); entry.usage = v / 100; ui.storeLayerParams(layer); app.regen({ preview: true }); },
        onCommit: (v) => { pushHistoryOnce(app, gesture); gesture.pushed = false; entry.usage = v / 100; ui.storeLayerParams(layer); app.regen(); },
      });
    }
    if (p.inkSeparation && p.inkSeparation !== 'off' && T.reportFor) {
      const rep = T.reportFor(p);
      if (rep && rep.inks && rep.inks.length) {
        const chip = document.createElement('div');
        chip.className = 'it-chip'; chip.setAttribute('data-it-inks', '');
        chip.textContent = `Inks: ${rep.inks.map((k) => `${k.label} = ${(penList().find((pn) => pn && pn.id === k.penId) || {}).name || 'Layer pen'}`).join(', ')}`;
        host.prepend(chip);
      }
    }
    /* end w3-image-a */
    const paramsHost0 = host.querySelector('[data-it-params]');
    const minSp = T.minSpacingMm(penWidth());
    /* w2-image-d: styles that mark a headline control show only that one; the rest fold into "More controls". */
    let foldHost = null;
    const hasHeadline = defs.some((d) => d.headline);
    defs.forEach((d) => {
      let paramsHost = paramsHost0;
      if (hasHeadline && !d.headline) {
        if (!foldHost) {
          const det = document.createElement('details');
          det.className = 'it-fold'; det.setAttribute('data-it-fold', '');
          det.innerHTML = '<summary>More controls</summary>';
          foldHost = document.createElement('div'); det.appendChild(foldHost);
          paramsHost0.appendChild(det);
          if (foldState.get(layer.id + ':' + entry.style)) det.open = true;
          det.addEventListener('toggle', () => foldState.set(layer.id + ':' + entry.style, det.open));
        }
        paramsHost = foldHost;
      }
      const cur = entry.params && entry.params[d.key] != null ? entry.params[d.key] : d.def;
      /* w4-image-c: a file chooser that stores a PNG as a data URL in the style params (depth map) */
      if (d.type === 'file') {
        const row = document.createElement('div');
        row.className = 'it-field it-param-field';
        const has = Boolean(cur);
        row.innerHTML = `<span class="it-label">${esc(d.label)}</span><span class="it-source-actions"><button type="button" class="it-btn" data-it-depth-pick>${has ? 'Replace\u2026' : 'Choose\u2026'}</button>${has ? '<button type="button" class="it-btn" data-it-depth-clear>Clear</button>' : ''}</span><input type="file" accept="image/png" hidden />`;
        const input = row.querySelector('input');
        row.querySelector('[data-it-depth-pick]').onclick = () => input.click();
        input.onchange = (e) => {
          const f = e.target.files && e.target.files[0];
          if (!f) return;
          const reader = new FileReader();
          reader.onload = () => apply(() => { entry.params = { ...entry.params, [d.key]: String(reader.result || '') }; });
          reader.readAsDataURL(f);
        };
        const clr = row.querySelector('[data-it-depth-clear]');
        if (clr) clr.onclick = () => apply(() => { entry.params = { ...entry.params, [d.key]: '' }; });
        paramsHost.appendChild(row);
        return;
      }
      /* end w4-image-c */
      if (d.type === 'select' || d.type === 'text') {
        const row = document.createElement('label');
        row.className = 'it-field it-param-field';
        const ctl = d.type === 'select'
          ? `<select>${d.options.map((o) => `<option value="${esc(o[0])}" ${String(cur) === String(o[0]) ? 'selected' : ''}>${esc(o[1])}</option>`).join('')}</select>`
          : `<input type="text" value="${esc(cur)}" spellcheck="false" />`;
        row.innerHTML = `<span class="it-label">${esc(d.label)}</span>${ctl}`;
        const el = row.querySelector(d.type === 'select' ? 'select' : 'input');
        el.addEventListener(d.type === 'select' ? 'change' : 'change', (e) => apply(() => { entry.params = { ...entry.params, [d.key]: e.target.value }; }, { rebuild: false }));
        paramsHost.appendChild(row);
        return;
      }
      if (d.type === 'checkbox') {
        const row = document.createElement('label');
        row.className = 'it-check';
        row.innerHTML = `<input type="checkbox" ${cur ? 'checked' : ''} /> <span>${esc(d.label)}</span>`;
        row.querySelector('input').onchange = (e) => apply(() => { entry.params = { ...entry.params, [d.key]: e.target.checked }; }, { rebuild: false });
        paramsHost.appendChild(row);
        return;
      }
      const isSpacing = d.key === 'spacingMm';
      const min = isSpacing ? Math.max(d.min, Math.ceil(minSp / d.step) * d.step) : d.min;
      mkSlider(paramsHost, {
        label: d.label, value: Math.max(min, Number(cur)), min, max: Math.max(d.max, min + d.step), step: d.step, unit: d.unit, def: Math.max(min, d.def),
        onChange: (v) => { pushHistoryOnce(app, gesture); entry.params = { ...entry.params, [d.key]: v }; ui.storeLayerParams(layer); app.regen({ preview: true }); },
        onCommit: (v) => { pushHistoryOnce(app, gesture); gesture.pushed = false; entry.params = { ...entry.params, [d.key]: v }; ui.storeLayerParams(layer); app.regen(); updateReadout(); },
      });
    });

    // Ink length + named-control messages from the last full generate.
    const readout = div.querySelector('[data-it-readout]');
    function updateReadout() {
      const rep = T.reportFor(layer.params);
      if (!rep) { readout.innerHTML = ''; return; }
      const m = rep.inkMetres;
      const level = T.inkLevel(m);
      const label = `${m < 10 ? m.toFixed(2) : m.toFixed(1)} m of ink`;
      let html = `<span class="it-chip it-chip-ink it-chip-${level}" data-it-ink="${level}">${esc(label)}</span>`;
      if (level === 'warn') html += `<span class="it-chip it-chip-warn" role="status">Over ${T.CONFIG.inkWarnM} m: raise Line Spacing or hide a style.</span>`;
      if (level === 'strong') html += `<span class="it-chip it-chip-strong" role="alert">Over ${T.CONFIG.inkStrongM} m: this is a very long plot. Raise Line Spacing or hide a style.</span>`;
      (rep.messages || []).forEach((n) => { html += `<span class="it-chip it-chip-note" role="status">${esc(n.control)}: ${esc(n.message)}</span>`; });
      readout.innerHTML = html;
    }
    updateReadout();

    // Thumbnails: lazy, latest-wins, cached. Re-run after every regen so they follow tone edits and the
    // picture finishing its decode (the raster lands after the panel was built).
    const IS = Vectura.ImageSource;
    const refreshThumbs = () => {
      const stored = IS && IS.get(p);
      const img = stored || T.builtinImage(IS);
      const docW = Number(app.engine && app.engine.currentProfile && app.engine.currentProfile.width) || 210;
      const pw = layerPenWidth(layer);
      const toneKey = JSON.stringify([stored ? p.imageId : 'builtin', p.brightness, p.contrast, p.gamma, p.blackPoint, p.whitePoint, p.invert, paperFlipped(p), pw, docW]);
      const sched = getScheduler();
      div.querySelectorAll('[data-it-style]').forEach((b) => {
        const id = b.dataset.itStyle; const canvas = b.querySelector('canvas');
        const key = `${toneKey}|${id}`;
        if (thumbCache.has(key)) { drawThumb(canvas, thumbCache.get(key)); return; }
        const run = () => {
          if (!thumbCache.has(key)) {
            try { thumbCache.set(key, computeThumb(id, img, p, pw, docW)); } catch (e) { thumbCache.set(key, null); }
            if (thumbCache.size > 80) thumbCache.delete(thumbCache.keys().next().value);
          }
          return thumbCache.get(key);
        };
        if (sched) sched.request(`trace-thumb-${layer.id}-${id}`, { delayMs: 120, run, onResult: (data) => drawThumb(canvas, data) });
        else drawThumb(canvas, run());
      });
    };
    div.querySelectorAll('[data-it-style] canvas').forEach((c) => drawThumb(c, null));
    refreshThumbs();
    ui._activeImageTraceRefresh = () => { if (div.isConnected) { updateReadout(); refreshThumbs(); } };
  };

  UI.ImageTracePanel = {
    META, paramDefs, computeThumb,
    mount(kind, ctx) {
      if (kind === 'imageTraceSource') return mountSource(ctx);
      if (kind === 'imageTraceRegionMap') return mountRegionMap(ctx); // w4-image-a
      return mountStack(ctx);
    },
  };
})();
