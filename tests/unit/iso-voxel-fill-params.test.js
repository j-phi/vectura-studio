// Isometric Voxel Field: each face group carries the controls of its own library fill style (dot size, wave amplitude ...).
const { loadVecturaRuntime } = require('../helpers/load-vectura-runtime');

const clone = (v) => JSON.parse(JSON.stringify(v));
const BOUNDS = { width: 200, height: 140, m: 10, dW: 180, dH: 120, truncate: true };
const CELLS = [];
for (let x = 0; x < 3; x++) for (let y = 0; y < 3; y++) CELLS.push([x, y, 0]);
CELLS.push([1, 1, 1], [1, 1, 2]);

describe('isoVoxel per-group fill style parameters', () => {
  let rt;
  let V;
  beforeAll(async () => {
    rt = await loadVecturaRuntime();
    V = rt.window.Vectura;
  });
  afterAll(() => rt.cleanup());

  const run = (ov = {}, bare = false) => {
    const p = { ...clone(V.ALGO_DEFAULTS.isoVoxel), ...ov, seed: 5 };
    if (bare) Object.keys(V.ISO_VOXEL_FILL.DEFAULTS).forEach((k) => { if (!(k in ov)) delete p[k]; });
    p._occupancyOverride = { n: 3, maxH: 3, cells: CELLS };
    return V.AlgorithmRegistry.isoVoxel.generate(p, new V.SeededRNG(5), new V.SimpleNoise(5), BOUNDS);
  };
  const sig = (paths) => JSON.stringify(paths.map((q) => [q.meta.kind, q.meta.face || q.meta.on, q.map((pt) => [Math.round(pt.x * 1000), Math.round(pt.y * 1000)])]));
  const shadow = (paths) => paths.filter((q) => q.meta.kind === 'shadow');
  const face = (paths, f) => paths.filter((q) => q.meta.kind === 'hatch' && q.meta.face === f);

  test('every group has a default for every record key, so a new layer shows real values', () => {
    const IV = V.ISO_VOXEL_FILL;
    expect(IV.PARAMS.length).toBeGreaterThan(40);
    IV.GROUPS.forEach((g) => IV.PARAMS.forEach(([rec, def]) => {
      expect(V.ALGO_DEFAULTS.isoVoxel[IV.paramKey(g, rec)], `${g}/${rec}`).toEqual(def);
    }));
    expect(IV.paramKey('shadow', 'dotLength')).toBe('shadowDotLength');
  });

  test('Dot Size and Dot Pattern of the shadow group change the shadow dots', () => {
    const dots = run({ shadowFillStyle: 'dots' });
    const big = run({ shadowFillStyle: 'dots', shadowDotLength: 1.5 });
    const hex = run({ shadowFillStyle: 'dots', shadowDotPattern: 'hex' });
    const cross = run({ shadowFillStyle: 'dots', shadowDotShape: 'cross' });
    expect(shadow(dots).length).toBeGreaterThan(5);
    expect(sig(shadow(big))).not.toBe(sig(shadow(dots)));
    expect(sig(shadow(hex))).not.toBe(sig(shadow(dots)));
    expect(sig(shadow(cross))).not.toBe(sig(shadow(dots)));
  });

  test('a group parameter changes only its own group', () => {
    const base = run({ shadowFillStyle: 'dots', topFillStyle: 'dots' });
    const shadowEdit = run({ shadowFillStyle: 'dots', topFillStyle: 'dots', shadowDotLength: 1.5 });
    expect(sig(face(shadowEdit, 'top'))).toBe(sig(face(base, 'top')));
    expect(sig(shadow(shadowEdit))).not.toBe(sig(shadow(base)));
    const topEdit = run({ shadowFillStyle: 'dots', topFillStyle: 'dots', topDotPattern: 'hex' });
    expect(sig(shadow(topEdit))).toBe(sig(shadow(base)));
    expect(sig(face(topEdit, 'top'))).not.toBe(sig(face(base, 'top')));
  });

  test('wave controls of a group reach the wave output', () => {
    const base = run({ leftFillStyle: 'wave' });
    expect(sig(face(run({ leftFillStyle: 'wave', leftAmplitude: 3 }), 'left'))).not.toBe(sig(face(base, 'left')));
    expect(sig(face(run({ leftFillStyle: 'wave', leftWaveFrequency: 3 }), 'left'))).not.toBe(sig(face(base, 'left')));
  });

  test('a file without the new keys draws the same as one holding every default (all styles)', () => {
    const styles = ['wave', 'dots', 'contour', 'spiral', 'radial', 'polygonal', 'truchet', 'maze', 'stripes', 'weave', 'dashes', 'triangles', 'honeycomb', 'flowlines', 'concentric', 'wave2d', 'organic', 'rays', 'scribble2d', 'hilbert', 'chords', 'octagram'];
    styles.forEach((style) => {
      const ov = { topFillStyle: style, leftFillStyle: style, rightFillStyle: style, shadowFillStyle: style };
      expect(sig(run(ov, true)), style).toBe(sig(run(ov, false)));
      ['top', 'left', 'right'].forEach((f) => expect(face(run(ov), f).length, `${style}/${f}`).toBeGreaterThan(0));
    });
  });

  test('group controls change nothing while the group style is hatch', () => {
    expect(sig(run({ shadowDotLength: 2, topAmplitude: 3 }))).toBe(sig(run()));
  });

  test('stripped-down params still generate (absent record keys fall back to the engine)', () => {
    expect(face(run({ topFillStyle: 'maze' }, true), 'top').length).toBeGreaterThan(0);
  });
});
