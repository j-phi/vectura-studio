const {
  loadToneStyles, gradientImage, discImage,
} = require('../../helpers/load-tone-styles');

const W = 80; const H = 60;
const gradTone = (V, extra = {}) => V.ToneMap.fromImageData(gradientImage(96, 64), { widthMm: W, heightMm: H, cellSizeMm: 0.5, ...extra });
const discTone = (V) => V.ToneMap.fromImageData(discImage(96, 96), { widthMm: 80, heightMm: 80, cellSizeMm: 0.5 });
const run = (V, id, tone, params = {}, seed = 5) => V.ToneStyles.generate(id, tone, { penWidthMm: 0.3, ...params }, new V.SeededRNG(seed));

// Representative point(s) of a path: circle centre, or all vertices for lines.
const points = (paths) => paths.flatMap((p) => (p.meta && p.meta.kind === 'circle' ? [{ x: p.meta.cx, y: p.meta.cy }] : p));
// Ink "amount" per path: circles count 1, lines count their vertex count (vertices are evenly stepped).
const inkIn = (paths, pred) => points(paths).filter(pred).length;

const STYLES = ['flow', 'dots', 'stipple', 'scribble'];
const ARGS = { flow: {}, dots: {}, stipple: { relaxIterations: 1 }, scribble: {} };

describe.each(STYLES)('tone style "%s"', (id) => {
  test('is registered with a label and defaults', () => {
    const V = loadToneStyles();
    const s = V.ToneStyles.get(id);
    expect(s).toBeTruthy();
    expect(typeof s.label).toBe('string');
    expect(V.ToneStyles.list()).toContain(id);
  });

  test('darker regions get more ink (left of a black-to-white gradient)', () => {
    const V = loadToneStyles();
    const paths = run(V, id, gradTone(V), ARGS[id]);
    const left = inkIn(paths, (q) => q.x < W / 3);
    const right = inkIn(paths, (q) => q.x > (2 * W) / 3);
    expect(paths.length).toBeGreaterThan(5);
    expect(left).toBeGreaterThan(right * 1.5);
  });

  test('draws inside the disc and nothing far outside it', () => {
    const V = loadToneStyles();
    const paths = run(V, id, discTone(V), ARGS[id]);
    const pts = points(paths);
    expect(pts.length).toBeGreaterThan(20);
    const inside = pts.filter((q) => Math.hypot(q.x - 40, q.y - 40) < 30 + 3).length;
    expect(inside / pts.length).toBeGreaterThan(0.97);
  });

  test('stays inside the tone map rectangle', () => {
    const V = loadToneStyles();
    const tone = V.ToneMap.fromImageData(gradientImage(64, 64), { x0: 10, y0: 20, widthMm: 50, heightMm: 40, cellSizeMm: 0.5 });
    const paths = run(V, id, tone, ARGS[id]);
    for (const q of points(paths)) {
      expect(q.x).toBeGreaterThanOrEqual(10 - 0.01); expect(q.x).toBeLessThanOrEqual(60 + 0.01);
      expect(q.y).toBeGreaterThanOrEqual(20 - 0.01); expect(q.y).toBeLessThanOrEqual(60 + 0.01);
    }
  });

  test('is deterministic for a seed and varies with a different seed', () => {
    const V = loadToneStyles();
    const tone = gradTone(V);
    const a = run(V, id, tone, ARGS[id], 11); const b = run(V, id, tone, ARGS[id], 11); const c = run(V, id, tone, ARGS[id], 12);
    const sig = (paths) => JSON.stringify(paths.map((p) => p.map((q) => [Math.round(q.x * 1000), Math.round(q.y * 1000)])));
    expect(sig(a)).toBe(sig(b));
    if (id !== 'dots') expect(sig(a)).not.toBe(sig(c)); // dots only re-phases its dither matrix
    else expect(a.length).toBeGreaterThan(0);
  });

  test('a work cap trips with a message that names a control, never a silent empty result', () => {
    const V = loadToneStyles();
    const capArg = { flow: { maxLines: 12 }, dots: { maxDots: 150 }, stipple: { maxDots: 150 }, scribble: { maxPoints: 150 } }[id];
    const full = run(V, id, discTone(V), ARGS[id]);
    const capped = run(V, id, discTone(V), { ...ARGS[id], ...capArg });
    expect(capped.capped).toBe(true);
    expect(capped.message).toMatch(/Spacing|Min Distance/);
    expect(capped.length).toBeGreaterThan(0);
    expect(capped.length).toBeLessThan(full.length);
    expect(full.capped).toBe(false);
  });

  test('an all-white tone map yields no paths and no error', () => {
    const V = loadToneStyles();
    const tone = V.ToneMap.fromImageData({ width: 8, height: 8, data: new Uint8ClampedArray(8 * 8 * 4).fill(255) }, { widthMm: 40, heightMm: 40 });
    expect(run(V, id, tone, ARGS[id]).length).toBe(0);
  });

  test('output curves are smooth: lines are densely sampled, circles are closed loops', () => {
    const V = loadToneStyles();
    const paths = run(V, id, gradTone(V), ARGS[id]);
    for (const p of paths.slice(0, 200)) {
      expect(p.meta.straight).toBeFalsy();
      if (p.meta.kind === 'circle') { expect(p.length).toBeGreaterThanOrEqual(13); expect(p[0]).toEqual(p[p.length - 1]); }
    }
  });
});

describe('flow spacing', () => {
  const minPairDist = (paths) => {
    let best = Infinity;
    for (let a = 0; a < paths.length; a++) for (let b = a + 1; b < paths.length; b++) {
      for (const p of paths[a]) for (const q of paths[b]) { const d = Math.hypot(p.x - q.x, p.y - q.y); if (d < best) best = d; }
    }
    return best;
  };
  test('different lines never come closer than ~1.45 x pen width', () => {
    const V = loadToneStyles();
    const pen = 0.5;
    const paths = run(V, 'flow', gradTone(V), { penWidthMm: pen, spacingMm: 0.1 });
    expect(minPairDist(paths)).toBeGreaterThanOrEqual(1.45 * pen * 0.95);
  });
  test('separation tightens with darkness: dark side has more lines per unit width than the light side', () => {
    const V = loadToneStyles();
    const paths = run(V, 'flow', gradTone(V), { flowMode: 'angle', angleDeg: 90 });
    const xs = paths.map((p) => p.reduce((s, q) => s + q.x, 0) / p.length);
    const dark = xs.filter((x) => x < W * 0.3).length; const light = xs.filter((x) => x > W * 0.6).length;
    expect(dark).toBeGreaterThan(light);
  });
  test('angle mode follows angleDeg', () => {
    const V = loadToneStyles();
    const paths = run(V, 'flow', discTone(V), { flowMode: 'angle', angleDeg: 0 });
    const long = paths.filter((p) => p.length > 10);
    expect(long.length).toBeGreaterThan(5);
    for (const p of long) expect(Math.abs(p[p.length - 1].y - p[0].y)).toBeLessThan(0.5);
  });
  test('contour mode on a disc makes lines that bend (not all straight)', () => {
    const V = loadToneStyles();
    const paths = run(V, 'flow', discTone(V), { flowMode: 'contour' });
    const bent = paths.filter((p) => {
      if (p.length < 10) return false;
      const a = p[0]; const b = p[p.length - 1]; const m = p[Math.floor(p.length / 2)];
      const chord = Math.hypot(b.x - a.x, b.y - a.y) || 1;
      return Math.abs((b.x - a.x) * (a.y - m.y) - (a.x - m.x) * (b.y - a.y)) / chord > 0.8;
    });
    expect(bent.length).toBeGreaterThan(2);
  });
});

describe('dots', () => {
  test('neighbouring dot outlines keep the pen gap and the lattice is staggered', () => {
    const V = loadToneStyles();
    const pen = 0.4;
    const paths = run(V, 'dots', V.ToneMap.fromImageData({ width: 4, height: 4, data: new Uint8ClampedArray(64).fill(0).map((v, i) => (i % 4 === 3 ? 255 : 0)) }, { widthMm: 30, heightMm: 30 }), { penWidthMm: pen, spacingMm: 0.1, dotSizeMm: 0.8 });
    const c = paths.map((p) => p.meta);
    let min = Infinity;
    for (let i = 0; i < c.length; i++) for (let j = i + 1; j < c.length; j++) {
      const d = Math.hypot(c[i].cx - c[j].cx, c[i].cy - c[j].cy) - c[i].r - c[j].r;
      if (d < min) min = d;
    }
    expect(min).toBeGreaterThanOrEqual(1.45 * pen - 0.01);
    const ys = [...new Set(c.map((m) => m.cy.toFixed(3)))].sort((a, b) => a - b);
    const row0 = c.filter((m) => m.cy.toFixed(3) === ys[0]).map((m) => m.cx).sort((a, b) => a - b);
    const row1 = c.filter((m) => m.cy.toFixed(3) === ys[1]).map((m) => m.cx).sort((a, b) => a - b);
    expect(Math.abs(row0[0] - row1[0])).toBeGreaterThan(0.1); // odd rows are shifted
  });
  test('sizeByTone makes dots bigger where it is darker', () => {
    const V = loadToneStyles();
    const paths = run(V, 'dots', gradTone(V), { sizeByTone: true, ditherSize: 2, dotSizeMm: 0.8, minDotSizeMm: 0.2 });
    const avg = (arr) => arr.reduce((s, m) => s + m.r, 0) / arr.length;
    const left = paths.map((p) => p.meta).filter((m) => m.cx < W / 4); const right = paths.map((p) => p.meta).filter((m) => m.cx > W / 2);
    expect(avg(left)).toBeGreaterThan(avg(right));
  });
});

describe('stipple', () => {
  test('min distance holds between dots (including after relaxation)', () => {
    const V = loadToneStyles();
    for (const relaxIterations of [0, 3]) {
      const paths = run(V, 'stipple', gradTone(V), { minDistanceMm: 1.2, dotSizeMm: 0.4, relaxIterations });
      const c = paths.map((p) => p.meta);
      let min = Infinity;
      for (let i = 0; i < c.length; i++) for (let j = i + 1; j < c.length; j++) min = Math.min(min, Math.hypot(c[i].cx - c[j].cx, c[i].cy - c[j].cy));
      expect(min).toBeGreaterThanOrEqual(1.2 * 0.999);
    }
  });
  test('tap mode emits near-zero-length pen touches', () => {
    const V = loadToneStyles();
    const paths = run(V, 'stipple', discTone(V), { dotMode: 'tap' });
    expect(paths.length).toBeGreaterThan(50);
    expect(paths[0].meta.tap).toBe(true);
    expect(paths[0].length).toBe(2);
  });
});

describe('scribble', () => {
  test('joins points into a few continuous lines (far fewer lines than points)', () => {
    const V = loadToneStyles();
    const paths = run(V, 'scribble', discTone(V), {});
    expect(paths.stats.points).toBeGreaterThan(300);
    expect(paths.length).toBeLessThan(paths.stats.points / 8);
    expect(paths.length).toBeGreaterThanOrEqual(1);
  });
  test('line samples are closely spaced so curves read as smooth', () => {
    const V = loadToneStyles();
    const paths = run(V, 'scribble', discTone(V), { stepMm: 0.3 });
    for (const p of paths) for (let i = 1; i < p.length; i++) expect(Math.hypot(p[i].x - p[i - 1].x, p[i].y - p[i - 1].y)).toBeLessThan(1.6);
  });
});
