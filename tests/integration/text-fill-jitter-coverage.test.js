/*
 * w3-text-jitter — fills stay correct on every glyph when Character Jitter is on.
 *
 * Real path: engine.addLayer('text') → engine.generate (text.generate → shared
 * pattern-fill engine) → the layer's display geometry (what the renderer draws).
 * Default face Inter (vendored TTF, parsed headless).
 *
 * Coverage samplers per glyph (tests/helpers/text-fill-coverage.js): probe
 * points deep inside the clean ink must have a fill stroke nearby; probes deep
 * inside a counter (o, e, a, B, 8) or outside every glyph must have none. "Deep"
 * = farther than the largest jitter displacement (jitter·√2) plus a margin from
 * every clean outline edge, so the jittered glyph classifies the probe the same.
 *
 * RED (before the fix): jitter turned glyph fill regions into jagged rings whose
 * safety-inset ears straddled vertex 0; the pattern engine's self-intersection
 * cleanup then kept the ear and dropped the body — whole letters lost their fill
 * (e.g. "e" 0 strokes at jitter 0.6 seed 2) and counters flooded (hundreds of
 * strokes inside the o/8 counters).
 */
const { loadVecturaRuntime } = require('../helpers/load-vectura-runtime');
const { loadInter, measureGlyphFill, groupGlyphs } = require('../helpers/text-fill-coverage');

const WORD = 'oeaB8';
const BASE = { text: WORD, font: 'google:inter', fillEnabled: true, fitToFrame: false, fontSize: 90, tracking: 6, bezierOutline: false, mergeOverlaps: true };

describe('Text fill with character jitter covers every glyph (w3-text-jitter)', () => {
  let runtime; let V; let engine; let layer;

  beforeAll(async () => {
    runtime = await loadVecturaRuntime();
    V = runtime.window.Vectura;
    V.WEBFONT_GLYPHS = V.WEBFONT_GLYPHS || {};
    V.WEBFONT_GLYPHS.inter = loadInter();
    engine = new V.VectorEngine();
    const id = engine.addLayer('text');
    layer = engine.layers.find((l) => l.id === id);
  });
  afterAll(() => runtime.cleanup());

  const render = (params) => {
    Object.assign(layer.params, BASE, params);
    engine.generate(layer.id);
    return layer.displayPaths || [];
  };
  const isFill = (p) => p.meta && p.meta.textFill;

  const check = ({ fillType, jitter, seed, minCoverage, extra = {} }) => {
    const clean = render({ fillType, jitter: 0, seed, ...extra }).filter((p) => !isFill(p));
    const fills = render({ fillType, jitter, seed, ...extra }).filter(isFill);
    const glyphs = measureGlyphFill({ cleanRings: clean, fills, margin: jitter * 1.45 + 0.6, reach: 3 });
    expect(glyphs.length, 'glyph count').toBe(WORD.length);
    glyphs.forEach((g, i) => {
      const tag = `${fillType} jitter=${jitter} seed=${seed} glyph "${WORD[i]}"`;
      expect(g.inkProbes, `${tag}: ink probes`).toBeGreaterThan(10);
      expect(g.segs, `${tag}: fill strokes`).toBeGreaterThan(0);
      expect(g.inkCoverage, `${tag}: ink coverage`).toBeGreaterThanOrEqual(minCoverage);
      expect(g.counterHit, `${tag}: strokes in a counter`).toBe(0);
      expect(g.outsideHit, `${tag}: strokes outside the letter`).toBe(0);
    });
    // Counters really were probed (o, e, a, B, 8 all have one).
    expect(glyphs.filter((g) => g.counterProbes > 0).length).toBe(WORD.length);
  };

  test.each([
    [0.6, 1], [0.6, 2], [0.6, 3],
    [1.5, 1], [1.5, 2], [1.5, 3],
    [3, 1], [3, 2], [3, 3],
  ])('hatch: jitter %s seed %s fills every glyph, counters open', (jitter, seed) => {
    check({ fillType: 'hatch', jitter, seed, minCoverage: 0.95 });
  });

  // Radial rays fan from one centre, so glyphs far from it are sparse even with
  // jitter 0 (~0.33 coverage on "o"); its floor guards "no glyph left empty".
  // Wave is the slowest engine path, so it runs one strong-jitter case.
  const FULL = [[1.5, 1], [1.5, 2], [3, 1], [3, 2]];
  test.each([
    ['crosshatch', 0.9, FULL], ['dots', 0.9, FULL], ['stipple', 0.9, FULL], ['contour', 0.9, FULL],
    ['radial', 0.25, FULL], ['scribble', 0.5, FULL], ['wave', 0.9, [[3, 2]]],
  ])('%s: strong jitter fills every glyph, counters open', (fillType, minCoverage, cases) => {
    for (const [jitter, seed] of cases) check({ fillType, jitter, seed, minCoverage });
  });

  test('jitter together with per-character rotation keeps every glyph filled', () => {
    for (const seed of [1, 2]) check({ fillType: 'hatch', jitter: 1.5, seed, minCoverage: 0.95, extra: { charRotation: 12 } });
  });

  test('built-in stroke faces: banded bold inks every glyph under jitter; no outline fill', () => {
    for (const font of ['sans', 'ss-serif']) {
      for (const jitter of [0, 1.5]) {
        const paths = render({ font, fontWeight: 'Bold', fillType: 'hatch', jitter, seed: 2, bezierOutline: true });
        expect(paths.filter(isFill).length, `${font}: pattern fill is web-face only`).toBe(0);
        expect(groupGlyphs(paths.filter((p) => p.length >= 3)).length, `${font} jitter=${jitter}: glyphs with ink`).toBe(WORD.length);
      }
    }
  });
});
