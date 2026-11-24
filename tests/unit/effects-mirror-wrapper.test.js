const { loadVecturaRuntime } = require('../helpers/load-vectura-runtime');

// Parity P1a: the Mirror effect is the legacy Mirror kernels with the anchor
// handed over as synthetic bounds, so it must equal applyModifierToPaths exactly.
describe('Mirror effect wrapper (parity P1a)', () => {
  let runtime; let V; let E; let engine;
  beforeAll(async () => {
    runtime = await loadVecturaRuntime();
    V = runtime.window.Vectura;
    E = V.Effects;
    engine = new V.VectorEngine();
  });
  afterAll(() => runtime.cleanup());

  const input = () => [
    [{ x: 120, y: 40 }, { x: 160, y: 70 }, { x: 190, y: 55 }, { x: 140, y: 110 }],
    [{ x: 60, y: 90 }, { x: 100, y: 130 }, { x: 150, y: 150 }],
    [{ x: 150, y: 100 }, { x: 175, y: 112 }, { x: 160, y: 125 }],
  ];
  const docCtx = () => {
    const b = engine.getBounds();
    return {
      space: 'document', anchor: { x: b.width / 2, y: b.height / 2 }, pageAnchor: { x: b.width / 2, y: b.height / 2 },
      bbox: { minX: 60, minY: 40, maxX: 190, maxY: 150, cx: 125, cy: 95, w: 130, h: 110 }, R: 85,
    };
  };

  const axes = {
    line: () => V.Modifiers.createMirrorLine(0, { angle: 60, xShift: 5 }),
    radial: () => V.Modifiers.createRadialMirror(0, { count: 5, mode: 'dihedral', centerX: 4 }),
    arc: () => V.Modifiers.createArcMirror(0, { radius: 70, arcStart: -120, arcEnd: 120 }),
    wallpaper: () => V.Modifiers.createWallpaperMirror(0, { group: 'p4m', tileWidth: 50, tileHeight: 50 }),
  };

  Object.keys(axes).forEach((kind) => {
    test(`${kind}: center page equals applyModifierToPaths with the document bounds`, () => {
      const mirrors = [axes[kind]()];
      const expected = V.Modifiers.applyModifierToPaths(input(), { type: 'mirror', enabled: true, mirrors }, engine.getBounds());
      const actual = E.get('mirror').apply(input(), { center: 'page', mirrors }, docCtx());
      expect(expected.length).toBeGreaterThan(0);
      expect(actual).toEqual(expected);
    });
  });

  test('center layer reflects about the bbox center', () => {
    const mirrors = [V.Modifiers.createMirrorLine(0, { angle: 90 })];
    const ctx = { ...docCtx(), anchor: { x: 125, y: 95 } };
    const out = E.get('mirror').apply([[{ x: 160, y: 60 }, { x: 170, y: 70 }]], { center: 'layer', mirrors }, ctx);
    // vertical axis through cx = 125: x 170 mirrors to 80
    const xs = out.flat().map((p) => p.x).sort((a, b) => a - b);
    expect(xs[0]).toBeCloseTo(80, 6);
    expect(xs[xs.length - 1]).toBeCloseTo(170, 6);
  });

  test('a mirror in applyList keeps meta, is not enveloped and summarizes its axes', () => {
    const fx = E.create('mirror');
    expect(E.get('mirror').pointwise).toBe(false);
    expect(E.summary(fx)).toBe('Mirror · line · layer');
    const res = E.applyList(input(), [fx], docCtx());
    expect(res.paths.length).toBeGreaterThan(0);
  });
});
