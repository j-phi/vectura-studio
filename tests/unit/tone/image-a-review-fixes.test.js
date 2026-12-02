/*
 * w2-image-a review fixes: continuous point cap covers the whole picture, truchet tiles never shrink below the
 * pen-safe size, and every note names a control by its visible panel label.
 */
const fs = require('fs');
const path = require('path');
const { loadFoundationModules } = require('../../helpers/load-foundation-modules');

const ROOT = path.resolve(__dirname, '../../..');
const FILES = [
  'src/core/rng.js', 'src/config/fields.js', 'src/core/fields/field-map.js', 'src/core/algorithms/image-source-util.js',
  'src/config/tone.js', 'src/core/tone/tone-map.js', 'src/core/tone/stroke-styles.js', 'src/core/tone/line-style-util.js',
  'src/core/tone/styles/continuous-line.js', 'src/core/tone/styles/truchet.js', 'src/core/tone/styles/hilbert.js',
];
const solid = (v) => ({ width: 4, height: 4, data: new Uint8ClampedArray(64).map((_, i) => (i % 4 === 3 ? 255 : v)) });
const PEN = 0.3;

describe('image-a review fixes', () => {
  let V;
  beforeAll(() => { V = loadFoundationModules(FILES); });
  const gen = (id, tone, params = {}) => V.ToneStyles.generate(id, tone, { penWidthMm: PEN, ...params }, new V.SeededRNG(5));

  test('continuous: a black 200 mm picture over the point cap still reaches the bottom edge', () => {
    const tone = V.ToneMap.fromImageData(solid(0), { widthMm: 200, heightMm: 200, cellSizeMm: 2 });
    const paths = gen('continuous', tone, { shadowPasses: 3, optimizeEffort: 0, looseness: 0 });
    const ys = paths[0].map((q) => q.y);
    expect(Math.min(...ys)).toBeLessThan(15);
    expect(Math.max(...ys)).toBeGreaterThan(185);
    expect(paths.notes.some((n) => n.control === 'Point Spacing')).toBe(true);
  });

  test('truchet: tiles are never smaller than the pen-safe minimum, so arcs keep the pen gap', () => {
    const tone = V.ToneMap.fromImageData(solid(0), { widthMm: 16, heightMm: 16, cellSizeMm: 0.5 });
    const paths = gen('truchet', tone, { spacingMm: 3.4, bands: 3 });
    const clamp = V.ToneStyles.minGapMm(PEN);
    // Arcs of neighboring tiles meet at tile edges by design (16 / 4 tiles = 4 mm pitch), so ignore the 0.8 mm
    // around each edge and compare everything else between different paths.
    const nearEdge = (v) => { const r = v % 4; return Math.min(r, 4 - r) < 0.8; };
    const pts = paths.map((p) => p.filter((q) => !nearEdge(q.x - 0) && !nearEdge(q.y - 0)));
    let best = Infinity;
    for (let a = 0; a < pts.length; a++) for (let b = a + 1; b < pts.length; b++) {
      for (const p of pts[a]) for (const q of pts[b]) best = Math.min(best, Math.hypot(p.x - q.x, p.y - q.y));
    }
    expect(best).toBeGreaterThanOrEqual(clamp * 0.97);
  });

  test('every note names a control by its visible panel label', () => {
    const panel = fs.readFileSync(path.join(ROOT, 'src/ui/panels/image-trace-panel.js'), 'utf8');
    const styleFiles = { continuous: 'continuous-line', burin: 'burin', spiral: 'spiral', radial: 'radial', truchet: 'truchet', hilbert: 'hilbert' };
    Object.entries(styleFiles).forEach(([id, file]) => {
      const src = fs.readFileSync(path.join(ROOT, `src/core/tone/styles/${file}.js`), 'utf8');
      const block = panel.split(new RegExp(`\\n    ${id}: \\{`))[1].split('\n    },')[0];
      const labels = [...block.matchAll(/label: '([^']+)'/g)].map((m) => m[1]);
      const controls = [...src.matchAll(/addNote\(paths, '([^']+)'/g)].map((m) => m[1]);
      expect(controls.length).toBeGreaterThan(0);
      controls.forEach((c) => expect({ id, c, ok: labels.includes(c) }).toEqual({ id, c, ok: true }));
    });
  });
});
