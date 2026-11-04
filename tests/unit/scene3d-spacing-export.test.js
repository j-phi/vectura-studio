const { loadVecturaRuntime } = require('../helpers/load-vectura-runtime');

describe('Scene3D.Spacing — shared auto-spacing helpers and explicit-value floors', () => {
  let runtime; let V;
  beforeAll(async () => { runtime = await loadVecturaRuntime(); V = runtime.window.Vectura; });
  afterAll(() => runtime.cleanup());

  test('exports the pure helpers', () => {
    const S = V.Scene3D.Spacing;
    expect(typeof S.hatchSpacing).toBe('function');
    expect(typeof S.regionSpacingFor).toBe('function');
    expect(typeof S.spiralPitchFor).toBe('function');
  });

  test('auto values are unchanged', () => {
    const S = V.Scene3D.Spacing;
    expect(S.hatchSpacing(50)).toBeCloseTo(7.5, 9);
    expect(S.spiralPitchFor(50)).toBeCloseTo(14 - 0.136 * 50, 9);
    expect(S.regionSpacingFor('contour', { fillDensity: 50 })).toBeCloseTo(7.5, 9);
    expect(S.regionSpacingFor('spiral', { fillDensity: 100 })).toBeCloseTo(0.4, 9);
  });

  test('an explicit contourStep keeps values >= 0.5 and now allows down to 0.18', () => {
    const S = V.Scene3D.Spacing;
    [0.5, 3, 12, 40].forEach((v) => expect(S.regionSpacingFor('contour', { contourStep: v })).toBe(v));
    expect(S.regionSpacingFor('contour', { contourStep: 0.18 })).toBe(0.18);
    expect(S.regionSpacingFor('contour', { contourStep: 0.01 })).toBe(0.18);
    expect(S.regionSpacingFor('contour', { contourStep: 99 })).toBe(40);
  });

  test('params normalization: spiralPitch floor 0.35, contourStep floor 0.18, >= 0.5 unchanged', () => {
    const norm = (style) => V.Scene3D.Params.normalizeStyle({ penId: null, mapper: 'hatch', params: style }).params;
    const a = norm({ spiralPitch: 0.35, contourStep: 0.18 });
    expect(a.spiralPitch).toBe(0.35);
    expect(a.contourStep).toBe(0.18);
    const b = norm({ spiralPitch: 0.5, contourStep: 0.5 });
    expect(b.spiralPitch).toBe(0.5);
    expect(b.contourStep).toBe(0.5);
    const c = norm({ spiralPitch: 0.01, contourStep: 0.01 });
    expect(c.spiralPitch).toBe(0.35);
    expect(c.contourStep).toBe(0.18);
  });
});
