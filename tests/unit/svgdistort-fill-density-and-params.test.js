/**
 * SVG Import fills: Fill Density direction, hang-free extremes, sub-control plumbing and the
 * saved-file migration. (deep audit F6 and F8)
 *
 * F6: Fill Density was inverted twice (higher value = sparser) and low values hung.
 * F8: only 14 of the `fill*` params reached the fill generator, so ~60 sub-controls did nothing.
 */
const { loadVecturaRuntime } = require('../helpers/load-vectura-runtime');
const { pathSignature } = require('../helpers/path-signature');

describe('SVG Import fills (F6 density, F8 sub-controls)', () => {
  let runtime;

  beforeAll(async () => {
    runtime = await loadVecturaRuntime();
  });

  afterAll(() => {
    runtime.cleanup();
  });

  const square = (x, y, s) => [
    { x, y }, { x: x + s, y }, { x: x + s, y: y + s }, { x, y: y + s },
  ];
  // A closed star: an irregular outline so seeded and rotated fills have something to bite on.
  const star = () => {
    const pts = [];
    for (let i = 0; i < 10; i += 1) {
      const r = i % 2 ? 20 : 50;
      const a = (i * Math.PI) / 5;
      pts.push({ x: 100 + r * Math.cos(a), y: 100 + r * Math.sin(a) });
    }
    return pts;
  };

  const generate = (overrides = {}, shape = square(0, 0, 80)) => {
    const { AlgorithmRegistry, SeededRNG, SimpleNoise } = runtime.window.Vectura;
    return AlgorithmRegistry.svgDistort.generate(
      {
        importedGroups: [{ paths: [shape], isClosed: true }],
        fillMode: 'hatch',
        fillDensity: 8,
        showOutlines: false,
        autoFit: false,
        scale: 1,
        offsetX: 0,
        offsetY: 0,
        noises: [],
        seed: 0,
        ...overrides,
      },
      new SeededRNG(0),
      new SimpleNoise(0),
      { m: 0, dW: 200, dH: 200 },
    );
  };

  const pointCount = (paths) => paths.reduce((n, p) => n + p.length, 0);

  describe('F6 Fill Density', () => {
    test('a higher Fill Density draws more hatch lines', () => {
      const counts = [2, 4, 8, 16, 50].map((d) => generate({ fillDensity: d }).length);
      for (let i = 1; i < counts.length; i += 1) expect(counts[i]).toBeGreaterThan(counts[i - 1]);
    });

    test('a higher Fill Density draws more dots and wave lines too', () => {
      ['dots', 'wave'].forEach((fillMode) => {
        const lo = pointCount(generate({ fillMode, fillDensity: 4 }));
        const hi = pointCount(generate({ fillMode, fillDensity: 16 }));
        expect(hi).toBeGreaterThan(lo);
      });
    });

    test('Fill Density 16 on a hatch fill gives 1 mm line spacing', () => {
      const lines = generate({ fillDensity: 16 });
      const ys = lines.map((l) => l[0].y).sort((a, b) => a - b);
      const gaps = ys.slice(1).map((y, i) => y - ys[i]);
      gaps.forEach((g) => expect(g).toBeCloseTo(1, 5));
    });

    test.each([0.1, 0.5, 1, 50])('no fill type hangs at Fill Density %s', (fillDensity) => {
      const fills = [
        'hatch', 'wave', 'dots', 'contour', 'spiral', 'radial', 'polygonal', 'flowfield', 'voronoi',
        'truchet', 'maze', 'scribble', 'lsystem', 'halftone', 'stripes', 'spirograph', 'weave',
      ];
      const t0 = Date.now();
      fills.forEach((fillMode) => {
        const out = generate({ fillMode, fillDensity });
        expect(Array.isArray(out)).toBe(true);
      });
      // The old inverted mapping took minutes at 0.1 (dots). All 17 fills together stay far inside this.
      expect(Date.now() - t0).toBeLessThan(25000);
    }, 40000);

    test('migrating a saved density keeps the look it had before the fix', () => {
      const { SvgDistortMigrations } = runtime.window.Vectura;
      // Before the fix a stored 20 drew hatch lines 20 / 4 = 5 mm apart.
      const doc = { layers: [{ type: 'svgDistort', params: { fillDensity: 20 } }, { type: 'grid', params: { fillDensity: 20 } }] };
      SvgDistortMigrations.migrateLegacyFillDensity(doc.layers);
      expect(doc.layers[0].params.fillDensity).toBeCloseTo(3.2, 6);
      expect(doc.layers[1].params.fillDensity).toBe(20); // other layer types are untouched
      const ys = generate({ fillDensity: doc.layers[0].params.fillDensity }).map((l) => l[0].y).sort((a, b) => a - b);
      expect(ys[1] - ys[0]).toBeCloseTo(5, 5);
    });

    test('the default Fill Density (8) is its own fixed point', () => {
      const { SvgDistortMigrations } = runtime.window.Vectura;
      const layers = [{ type: 'svgDistort', params: { fillDensity: 8 } }];
      SvgDistortMigrations.migrateLegacyFillDensity(layers);
      expect(layers[0].params.fillDensity).toBe(8);
    });
  });

  describe('F8 fill sub-controls reach the generator', () => {
    // One sub-control per fill type, set to a clearly different value from its default.
    const CASES = [
      ['hatch', { fillLineCount: 2 }],
      ['wave', { fillWaveFrequency: 3 }],
      ['dots', { fillDotShape: 'square' }],
      ['dots', { fillDotJitter: 0.8 }],
      ['contour', { fillContourDirection: 'outset' }],
      ['spiral', { fillSpiralTightness: 0.8 }],
      ['radial', { fillRadialSkip: 2 }],
      ['polygonal', { fillPolyRotation: 30 }],
      ['polygonal', { fillPolyPadding: 0.4 }],
      ['flowfield', { fillFlowSeed: 9 }],
      ['voronoi', { fillVoronoiSeeds: 20 }],
      ['truchet', { fillTruchetSeed: 7 }],
      ['maze', { fillMazeSeed: 7 }],
      ['scribble', { fillScribbleSeed: 7 }],
      ['lsystem', { fillLsysSeed: 7 }],
      ['halftone', { fillHalftoneMaxR: 3 }],
      ['stripes', { fillStripeBandWidth: 12 }],
      ['spirograph', { fillSpiroRatioA: 7 }],
      ['weave', { fillWeavePattern: 'twill' }],
    ];

    test.each(CASES)('%s: %o changes the output', (fillMode, change) => {
      const shape = star();
      const base = generate({ fillMode }, shape);
      const changed = generate({ fillMode, ...change }, shape);
      expect(base.length).toBeGreaterThan(0);
      expect(pathSignature(changed)).not.toBe(pathSignature(base));
    });

    test('defaults are unchanged when no sub-control is stored', () => {
      // A file that never set a sub-control must draw exactly what it did before the forwarding.
      const shape = star();
      ['hatch', 'wave', 'dots', 'spiral', 'radial', 'polygonal'].forEach((fillMode) => {
        const plain = generate({ fillMode }, shape);
        const explicit = generate({
          fillMode, fillAngle: 0, fillAmplitude: 1, fillWaveSmoothing: 1, fillWaveFrequency: 1, fillDotSize: 1,
          fillPadding: 0, fillShiftX: 0, fillShiftY: 0, fillDotPattern: 'brick', fillRadialSkip: 0, fillAxes: 3,
          fillPolyTile: 'grid',
        }, shape);
        expect(pathSignature(plain)).toBe(pathSignature(explicit));
      });
    });
  });
});
