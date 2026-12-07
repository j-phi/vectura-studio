const fs = require('fs');
const path = require('path');

const { loadVecturaRuntime } = require('../helpers/load-vectura-runtime');
const { pathsToSvg } = require('../helpers/svg');

const clone = (value) => JSON.parse(JSON.stringify(value));
const UPDATE_BASELINES = process.env.VECTURA_UPDATE_BASELINES === '1';

const square = (x, y, w, h) => [
  { x, y }, { x: x + w, y }, { x: x + w, y: y + h }, { x, y: y + h }, { x, y },
];

const SCENARIOS = [
  {
    id: 'flowfield-canonical',
    type: 'flowfield',
    seed: 101,
    overrides: { density: 120, maxSteps: 40, stepLen: 4, octaves: 2 },
  },
  {
    // A two-pendulum harmonograph (one pendulum per axis) draws a damped two-frequency figure.
    id: 'harmonograph-figure-canonical',
    type: 'harmonograph',
    seed: 202,
    overrides: {
      pendulums: [
        { id: 'pend-1', enabled: true, ampX: 84, ampY: 0, phaseX: 63, phaseY: 0, freq: 4.6, micro: 0, damp: 0.0075 },
        { id: 'pend-2', enabled: true, ampX: 0, ampY: 84, phaseX: 0, phaseY: 0, freq: 7.2, micro: 0, damp: 0.0075 },
      ],
      duration: 30,
      samples: 2400,
      scale: 0.9,
    },
  },
  {
    id: 'petalis-canonical',
    type: 'petalisDesigner',
    seed: 303,
    overrides: {
      // Representative double-whorl flower: two clean concentric rings with a
      // quincuncial phase offset — exercises the whorl layout (even TAU/count
      // spacing, constant per-ring radius) that is the default since v1.1.78.
      layoutMode: 'whorl',
      innerCount: 6,
      outerCount: 12,
      ringSplit: 0.45,
      ringOffset: 15,
      radialGrowth: 1,
      centerDensity: 12,
      centerRing: false,
      centerConnectors: false,
      shadings: [],
      petalModifiers: [],
    },
  },
  {
    id: 'rainfall-canonical',
    type: 'rainfall',
    seed: 404,
    overrides: {
      count: 110,
      traceLength: 75,
      traceStep: 4,
      dropShape: 'none',
      dropFill: 'none',
      trailBreaks: 'sparse',
      noises: [],
    },
  },
  {
    id: 'wavetable-isometric-canonical',
    type: 'wavetable',
    seed: 456,
    overrides: {
      lineStructure: 'isometric',
      lines: 9,
      gap: 1.4,
      tilt: 0,
      noises: [
        {
          id: 'noise-1',
          enabled: true,
          type: 'simplex',
          blend: 'add',
          amplitude: 0,
          zoom: 0.02,
          freq: 1,
          angle: 0,
          shiftX: 0,
          shiftY: 0,
          seed: 11,
        },
      ],
    },
  },
  {
    id: 'wavetable-isometric-row-shift-canonical',
    type: 'wavetable',
    seed: 457,
    overrides: {
      lineStructure: 'isometric',
      lines: 9,
      gap: 1.4,
      tilt: 6,
      noises: [
        {
          id: 'noise-1',
          enabled: true,
          type: 'simplex',
          blend: 'add',
          amplitude: 0,
          zoom: 0.02,
          freq: 1,
          angle: 0,
          shiftX: 0,
          shiftY: 0,
          seed: 11,
        },
      ],
    },
  },
  {
    id: 'shape-pack-canonical',
    type: 'shapePack',
    seed: 505,
    overrides: { shape: 'circle', count: 120, minR: 1, maxR: 14, padding: 0.5, attempts: 1800 },
  },
  // Horizon algorithm shelved — fixtures kept for restoration. Re-enable by uncommenting.
  // { id: 'horizon-flat-grid', type: 'horizon', seed: 601, overrides: { horizonHeight: 40, vanishingPointX: 50, horizontalLines: 10, convergenceLines: 10, terrainHeight: 0, terrainNoiseEnabled: false, noises: [{ id: 'noise-1', enabled: true, type: 'simplex', blend: 'add', amplitude: 0, zoom: 0.02, freq: 1, angle: 0, shiftX: 0, shiftY: 0, tileMode: 'off', seed: 0 }] } },
  // { id: 'horizon-valley', type: 'horizon', seed: 602, overrides: { horizonHeight: 40, vanishingPointX: 50, horizontalLines: 18, convergenceLines: 14, terrainHeight: 55, centerDepth: 60, centerWidth: 30, skylineRelief: 15, terrainNoiseEnabled: true, mountainAmplitude: 35, centerNoiseDampening: 0 } },
  // { id: 'horizon-shoulders', type: 'horizon', seed: 603, overrides: { horizonHeight: 45, vanishingPointX: 50, horizontalLines: 16, convergenceLines: 12, terrainHeight: 45, shoulderLift: 50, ridgeSharpness: 30, skylineRelief: 10, terrainNoiseEnabled: true, mountainAmplitude: 35, centerNoiseDampening: 0 } },
  {
    id: 'terrain-orthographic-canonical',
    type: 'terrain',
    seed: 701,
    overrides: {
      perspectiveMode: 'orthographic',
      depthScale: 100,
      depthSlices: 40,
      xResolution: 160,
      mountainAmplitude: 30,
      mountainFrequency: 0.01,
      peakSharpness: 1.6,
      valleyCount: 0,
      occlusion: false,
      noises: [],
    },
  },
  {
    id: 'terrain-onepoint-alpine',
    type: 'terrain',
    seed: 702,
    overrides: {
      perspectiveMode: 'one-point',
      horizonHeight: 45,
      vanishingPointX: 50,
      depthCompression: 70,
      depthSlices: 50,
      xResolution: 180,
      mountainAmplitude: 60,
      mountainFrequency: 0.012,
      mountainOctaves: 5,
      peakSharpness: 2.6,
      valleyCount: 2,
      valleyDepth: 35,
      valleyWidth: 20,
      valleyShape: 0.6,
      noises: [],
    },
  },
  {
    id: 'terrain-landscape-occluded-horizon',
    type: 'terrain',
    seed: 704,
    overrides: {
      perspectiveMode: 'one-point-landscape',
      horizonHeight: 50,
      vanishingPointX: 50,
      depthCompression: 60,
      depthSlices: 60,
      xResolution: 200,
      mountainAmplitude: 80,
      mountainFrequency: 0.012,
      peakSharpness: 1.6,
      valleyCount: 0,
      occlusion: true,
      noises: [],
    },
  },
  // The free-3d pose is the one a fresh terrain layer actually opens at, and it is the
  // ONLY one that routes through G3.occludeRowsFloatingHorizon — the vanishing-point
  // modes above use a separate min-Y envelope and never read Occlusion Bias at all. So
  // until this fixture existed, the whole hidden-line pass (and the bias that shipped
  // slack into it) had no visual baseline.
  {
    id: 'terrain-free3d-occluded',
    type: 'terrain',
    seed: 705,
    overrides: {
      perspectiveMode: 'free-3d',
      yaw: -0.4,
      pitch: 17.3,
      roll: 0,
      projection: 'orthographic',
      depthSlices: 33,
      xResolution: 210,
      mountainAmplitude: 22,
      mountainFrequency: 0.008,
      mountainOctaves: 5,
      peakSharpness: 2,
      valleyCount: 2,
      occlusion: true,
      hiddenLineMode: 'remove',
      noises: [],
    },
  },
  {
    id: 'rings-old-growth-oak',
    type: 'rings',
    seed: 3714,
    overrides: {
      rings: 32,
      outerDiameter: 180, // 2 * (220/2 - 20) = canvas-filling for test bounds
      gap: 1.1,
      gapCurveStart: 1.6,
      gapCurveEnd: 0.7,
      spacingVariance: 0.4,
      barkRings: 6,
      barkGap: 1.5,
      breakCount: 0,
      centerDrift: 0,
      biasStrength: 0.12,
      biasAngle: 210,
      rayCount: 0,
      rayLength: 2.8,
      rayInnerFraction: 0.12,
      knotCount: 0,
      knotIntensity: 0.7,
      knotSpread: 28,
      noises: [{ id: 'noise-1', enabled: true, type: 'simplex', blend: 'add', amplitude: 6, zoom: 0.015, freq: 1.2, angle: 0, shiftX: 0, shiftY: 0, applyMode: 'concentric', ringDrift: 0.5, ringRadius: 90, tileMode: 'off', noiseStyle: 'linear', imageWidth: 1, imageHeight: 1 }],
    },
  },
  {
    id: 'terrain-isometric-archipelago',
    type: 'terrain',
    seed: 703,
    overrides: {
      perspectiveMode: 'isometric',
      isoAngle: 30,
      depthSlices: 45,
      xResolution: 160,
      mountainAmplitude: 35,
      mountainFrequency: 0.011,
      peakSharpness: 1.5,
      valleyCount: 3,
      valleyDepth: 35,
      valleyWidth: 22,
      valleyShape: 0.6,
      oceansEnabled: true,
      waterLevel: 30,
      drawCoastline: true,
      noises: [],
    },
  },
  {
    id: 'spirograph-canonical',
    type: 'spirograph',
    seed: 801,
    overrides: {
      mainShape: 'polygon',
      mainPoints: 7,
      mainTeeth: 210,
      gearTeeth: 53,
      penOffset: 78,
      rollMode: 'both',
      curveResolution: 420,
    },
  },
  {
    id: 'spiralizer-canonical',
    type: 'spiralizer',
    seed: 802,
    overrides: {
      shape: 'ellipsoid',
      surfaceMode: 'seeThrough',
      // Pin the outline on: this scenario validates the ellipsoid silhouette, and
      // the helix-shape redesign flipped the default outlineMode to 'none'.
      outlineMode: 'outline',
      renderStyle: 'line',
      turns: 12,
      twistTurns: 4,
      lineCount: 8,
      curveResolution: 260,
      yaw: -18,
      pitch: 32,
    },
  },
  {
    id: 'spiralizer-single-coil',
    type: 'spiralizer',
    seed: 811,
    overrides: {
      shape: 'helix',
      helixCount: 1,
      turns: 3,
      curveResolution: 300,
    },
  },
  {
    id: 'spiralizer-dna-double',
    type: 'spiralizer',
    seed: 812,
    overrides: {
      shape: 'helix',
      helixCount: 2,
      turns: 3,
      helixGrooveOffset: 160,
      helixRungSpacing: 10,
      curveResolution: 300,
    },
  },
  {
    id: 'polyhedron-canonical',
    type: 'polyhedron',
    seed: 803,
    overrides: {
      solidType: 'cube',
      surfaceMode: 'front',
      faceOpacityMode: 'opaque',
      faceBands: 3,
      showVertices: true,
      rotate: -24,
      tilt: 30,
    },
  },
  {
    id: 'topoform-canonical',
    type: 'topoform',
    seed: 804,
    overrides: {
      sourceMode: 'sphere',
      renderMode: 'contours',
      primitiveDetail: 12,
      lineCount: 14,
      contourVisibility: 'visibleOnly',
      yaw: -32,
      pitch: 36,
      roll: 14,
    },
  },
  {
    id: 'raster-plane-canonical',
    type: 'rasterPlane',
    seed: 805,
    overrides: {
      mode: 'lines',
      artworkSize: 142,
      amplitude: 14,
      sampleDetail: 36,
      rows: 16,
      horizontalLineAngle: -8,
    },
  },
  {
    id: 'polyhedron-buckyball-hidden-lines',
    type: 'polyhedron',
    seed: 806,
    overrides: {
      solidType: 'buckyball',
      surfaceMode: 'all',
      faceOpacityMode: 'seeThrough',
      faceBands: 2,
      showEdges: true,
      edgeStyle: 'dash',
      showVertices: true,
      rotate: -18,
      tilt: 28,
    },
  },
  {
    id: 'raster-plane-bars',
    type: 'rasterPlane',
    seed: 807,
    overrides: {
      mode: 'bars',
      artworkSize: 140,
      amplitude: 16,
      barRows: 8,
      barColumns: 10,
      barGap: 2.4,
      barHeightSteps: 6,
      rotate: -36,
      tilt: 56,
    },
  },
  {
    id: 'raster-plane-bars-solid',
    type: 'rasterPlane',
    seed: 807,
    overrides: {
      mode: 'bars',
      seeThrough: false,
      artworkSize: 150,
      amplitude: 22,
      barRows: 14,
      barColumns: 14,
      barGap: 0,
      barHeightSteps: 6,
      rotate: -35,
      tilt: 34,
    },
  },
  {
    id: 'raster-plane-topography',
    type: 'rasterPlane',
    seed: 808,
    overrides: {
      mode: 'topography',
      artworkSize: 144,
      amplitude: 12,
      sampleDetail: 38,
      columns: 14,
      contourSmoothing: 18,
      topographyAngle: 12,
    },
  },
  // One canonical scene per algorithm that had no SVG golden (attractor, boids, grid,
  // halftone, hyphae, image weave, pattern, harmonograph, phylla, SVG distort, topo). Sizes are
  // kept small (each renders in a few ms, SVG under ~120 KB). Byte-identical on arm64 and
  // x64 (checked in a linux/amd64 Node 20 container when they were added).
  { id: 'attractor-canonical', type: 'attractor', seed: 901, overrides: {} },
  { id: 'boids-canonical', type: 'boids', seed: 902, overrides: { count: 40, steps: 80 } },
  { id: 'grid-canonical', type: 'grid', seed: 903, overrides: {} },
  // Built-in image source (imageSourceKind: builtin), so no image fixture is needed.
  { id: 'halftone-canonical', type: 'halftone', seed: 904, overrides: { dotSpacing: 8, maxDotSize: 7 } },
  { id: 'hyphae-canonical', type: 'hyphae', seed: 905, overrides: { sources: 4, steps: 120 } },
  { id: 'image-weave-canonical', type: 'imageWeave', seed: 906, overrides: { lineCount: 20, detail: 16, frequency: 1200 } },
  { id: 'pattern-canonical', type: 'pattern', seed: 907, overrides: {} },
  { id: 'harmonograph-canonical', type: 'harmonograph', seed: 908, overrides: {} },
  { id: 'phylla-canonical', type: 'phylla', seed: 909, overrides: { count: 220 } },
  {
    id: 'svgdistort-canonical',
    type: 'svgDistort',
    seed: 910,
    overrides: {
      // SVG Distort draws nothing without an import: two closed squares stand in for one.
      importedGroups: [
        { paths: [square(0, 0, 60, 60)], isClosed: true },
        { paths: [square(70, 10, 40, 50)], isClosed: true },
      ],
      fillMode: 'hatch',
      // Fill Density is higher = denser; 64 / 6 draws what the pre-fix stored value 6 drew (1.5 mm lines).
      fillDensity: 64 / 6,
      fillAngle: 30,
    },
  },
  { id: 'topo-canonical', type: 'topo', seed: 911, overrides: {} },
];

const buildMirroredMaskedSceneSvg = (runtime) => {
  const { VectorEngine, Layer } = runtime.window.Vectura;
  const engine = new VectorEngine();
  engine.layers = [];

  const modifierId = engine.addModifierLayer('mirror');
  const modifier = engine.layers.find((layer) => layer.id === modifierId);
  modifier.modifier.mirrors = [
    {
        ...modifier.modifier.mirrors[0],
        enabled: true,
        angle: 90,
        xShift: -18,
        yShift: 0,
        replacedSide: 'positive',
      },
    ];

  const maskPath = [];
  maskPath.meta = { kind: 'circle', cx: 176, cy: 110, r: 30 };
  const maskParent = new Layer('mirror-mask-parent', 'shape', 'Mirror Mask');
  maskParent.parentId = modifierId;
  maskParent.sourcePaths = [maskPath];
  maskParent.mask.enabled = true;

  const waveform = new Layer('mirror-masked-wave', 'shape', 'Mirror Wave');
  waveform.parentId = maskParent.id;
  waveform.sourcePaths = [];
  for (let row = 0; row < 9; row += 1) {
    const y = 86 + row * 6;
    waveform.sourcePaths.push([
      { x: 148, y },
      { x: 160, y: y + (row % 2 === 0 ? -4 : 4) },
      { x: 176, y },
      { x: 192, y: y + (row % 2 === 0 ? 4 : -4) },
      { x: 204, y },
    ]);
  }

  engine.layers.push(maskParent, waveform);
  engine.generate(maskParent.id);
  engine.generate(waveform.id);
  engine.computeAllDisplayGeometry();

  return pathsToSvg({
    width: 297,
    height: 210,
    paths: [...(maskParent.effectivePaths || []), ...(waveform.displayPaths || [])],
    precision: 3,
  });
};

describe('SVG visual baselines', () => {
  let runtime;

  beforeAll(async () => {
    runtime = await loadVecturaRuntime();
  });

  afterAll(() => {
    runtime.cleanup();
  });

  test.each(SCENARIOS)('matches baseline: $id', ({ id, type, seed, overrides }) => {
    const { Algorithms, ALGO_DEFAULTS, SeededRNG, SimpleNoise } = runtime.window.Vectura;
    const baselineDir = path.resolve(__dirname, '../baselines/svg');
    const baselinePath = path.join(baselineDir, `${id}.svg`);

    const params = {
      ...clone(ALGO_DEFAULTS[type] || {}),
      ...clone(overrides || {}),
      seed,
      posX: 0,
      posY: 0,
      scaleX: 1,
      scaleY: 1,
      rotation: 0,
      smoothing: 0,
      simplify: 0,
    };

    const bounds = {
      width: 320,
      height: 220,
      m: 20,
      dW: 280,
      dH: 180,
      truncate: true,
    };

    const paths = Algorithms[type].generate(params, new SeededRNG(seed), new SimpleNoise(seed), bounds) || [];
    const actual = pathsToSvg({ width: bounds.width, height: bounds.height, paths, precision: 3 });

    if (UPDATE_BASELINES) {
      fs.mkdirSync(baselineDir, { recursive: true });
      fs.writeFileSync(baselinePath, actual, 'utf8');
      expect(fs.existsSync(baselinePath)).toBe(true);
      return;
    }

    expect(fs.existsSync(baselinePath)).toBe(true);
    const expected = fs.readFileSync(baselinePath, 'utf8');
    expect(actual).toBe(expected);
  });

  test('matches baseline: mirrored-masked-circles', () => {
    const baselineDir = path.resolve(__dirname, '../baselines/svg');
    const baselinePath = path.join(baselineDir, 'mirrored-masked-circles.svg');
    const actual = buildMirroredMaskedSceneSvg(runtime);

    if (UPDATE_BASELINES) {
      fs.mkdirSync(baselineDir, { recursive: true });
      fs.writeFileSync(baselinePath, actual, 'utf8');
      expect(fs.existsSync(baselinePath)).toBe(true);
      return;
    }

    expect(fs.existsSync(baselinePath)).toBe(true);
    const expected = fs.readFileSync(baselinePath, 'utf8');
    expect(actual).toBe(expected);
  });
});
