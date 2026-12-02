/*
 * w2-image-b: layers saved before the Flow turn limit existed must draw exactly what v1.5.67 drew.
 * Golden values were produced by the v1.5.67 flow.js on the same picture and seed.
 */
const crypto = require('crypto');
const { loadFoundationModules } = require('../../helpers/load-foundation-modules');

const FILES = [
  'src/core/rng.js', 'src/core/noise.js', 'src/config/fields.js', 'src/core/fields/field-map.js',
  'src/core/algorithms/image-source-util.js', 'src/config/tone.js', 'src/core/tone/tone-map.js',
  'src/core/tone/stroke-styles.js', 'src/core/tone/line-style-util.js', 'src/core/tone/contour-trace.js',
  'src/core/tone/styles/flow.js', 'src/core/algorithms/image-trace.js',
];
const GOLDEN = {
  contour: { lines: 62, hash: 'eac10fce339402fc917de8bdd81dd20eb411f902' },
  angle: { lines: 46, hash: '36986e3ef3e93347853fb7edb5d62d58e7400d44' },
};

describe('Flow legacy layers (no turnLimitDeg)', () => {
  let V; let tone;
  beforeAll(() => {
    V = loadFoundationModules(FILES);
    const w = 96; const h = 96; const data = new Uint8ClampedArray(w * h * 4);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const u = x / (w - 1); const v = y / (h - 1);
      const val = Math.round(255 * (Math.hypot(u - 0.5, v - 0.5) < 0.35 ? 0.1 : 1)); const i = (y * w + x) * 4;
      data[i] = data[i + 1] = data[i + 2] = val; data[i + 3] = 255;
    }
    tone = V.ToneMap.fromImageData({ width: w, height: h, data }, { widthMm: 60, heightMm: 60, cellSizeMm: 0.5 });
  });
  const run = (params) => V.ToneStyles.generate('flow', tone, { penWidthMm: 0.3, ...params }, new V.SeededRNG(3));
  const hashOf = (paths) => crypto.createHash('sha1').update(JSON.stringify(paths.map((p) => p.map((q) => [Math.round(q.x * 1000), Math.round(q.y * 1000)])))).digest('hex');

  test.each(['contour', 'angle'])('%s mode matches v1.5.67 output', (mode) => {
    const paths = run({ flowMode: mode });
    expect(paths.length).toBe(GOLDEN[mode].lines);
    expect(hashOf(paths)).toBe(GOLDEN[mode].hash);
  });

  test('new Image Trace flow entries get the 45 degree turn limit from config', () => {
    expect(V.ImageTrace.newEntry('flow').params.turnLimitDeg).toBe(45);
    expect(V.ImageTrace.newEntry('hatch').params).toEqual({});
  });
});
