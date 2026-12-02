const { loadFoundationModules } = require('../../helpers/load-foundation-modules');
const { gradientImage, discImage, imageFrom } = require('../../helpers/load-tone-styles');

const load = () => loadFoundationModules([
  'src/core/rng.js',
  'src/config/fields.js', 'src/core/fields/field-map.js',
  'src/core/algorithms/image-source-util.js',
  'src/config/tone.js', 'src/core/tone/tone-map.js', 'src/core/tone/stroke-styles.js',
  'src/core/tone/styles/stipple.js',
  'src/core/algorithms/stroke-font.js',
  'src/core/tone/styles/wander.js', 'src/core/tone/styles/letters.js', 'src/core/tone/styles/worm.js',
]);
const tone = (V, img, w = 80, h = 60) => V.ToneMap.fromImageData(img, { widthMm: w, heightMm: h, cellSizeMm: 0.5 });
const run = (V, id, t, params = {}, seed = 3) => V.ToneStyles.generate(id, t, { penWidthMm: 0.3, ...params }, new V.SeededRNG(seed));
const len = (paths) => paths.reduce((s, p) => { let l = 0; for (let i = 1; i < p.length; i++) l += Math.hypot(p[i].x - p[i - 1].x, p[i].y - p[i - 1].y); return s + l; }, 0);
const flat = (paths) => paths.flatMap((p) => Array.from(p));
const uniform = (v) => imageFrom(64, 48, () => v);

describe('wander (darkness-consuming wandering pen)', () => {
  test('is registered', () => {
    const V = load();
    expect(V.ToneStyles.list()).toEqual(expect.arrayContaining(['wander', 'letters', 'worm']));
  });

  test('ink amount is a budget: more ink amount draws more, and zero draws nothing', () => {
    const V = load();
    const t = tone(V, discImage(96, 96), 70, 70);
    const none = run(V, 'wander', t, { inkAmount: 0 });
    const low = run(V, 'wander', t, { inkAmount: 0.15 });
    const high = run(V, 'wander', t, { inkAmount: 0.6 });
    expect(none.length).toBe(0);
    expect(len(low)).toBeGreaterThan(30);
    expect(len(high)).toBeGreaterThan(len(low) * 2);
  });

  test('stays within the ink budget (spent share does not exceed ink amount by more than one stroke)', () => {
    const V = load();
    const t = tone(V, discImage(96, 96), 70, 70);
    const out = run(V, 'wander', t, { inkAmount: 0.3 });
    expect(out.stats.spentShare).toBeGreaterThan(0.2);
    expect(out.stats.spentShare).toBeLessThan(0.36);
  });

  test('darker picture gets more pen length at the same ink amount', () => {
    const V = load();
    const dark = len(run(V, 'wander', tone(V, uniform(0.2)), { inkAmount: 0.3, maxPoints: 80000 }));
    const light = len(run(V, 'wander', tone(V, uniform(0.65)), { inkAmount: 0.3, maxPoints: 80000 }));
    expect(light).toBeGreaterThan(10);
    expect(dark).toBeGreaterThan(light * 1.4);
  });

  test('pen never wanders onto blank paper', () => {
    const V = load();
    const out = run(V, 'wander', tone(V, discImage(96, 96), 80, 80), { inkAmount: 0.5 });
    const pts = flat(out);
    expect(pts.length).toBeGreaterThan(50);
    const far = pts.filter((q) => Math.hypot(q.x - 40, q.y - 40) > 0.3 * 80 + 4);
    expect(far.length).toBe(0);
  });

  test.each(['free', 'maze', 'curly', 'swirl', 'edge'])('mode %s draws smoothed strokes inside the picture, deterministically', (mode) => {
    const V = load();
    const t = tone(V, discImage(96, 96), 60, 60);
    const a = run(V, 'wander', t, { mode, inkAmount: 0.3 });
    const b = run(V, 'wander', t, { mode, inkAmount: 0.3 });
    expect(a.length).toBeGreaterThan(0);
    expect(JSON.stringify(a)).toBe(JSON.stringify(b));
    flat(a).forEach((q) => { expect(q.x).toBeGreaterThanOrEqual(-1e-6); expect(q.x).toBeLessThanOrEqual(60 + 1e-6); expect(q.y).toBeGreaterThanOrEqual(-1e-6); });
    a.forEach((s) => expect(s.length).toBeGreaterThanOrEqual(2));
  });

  test('maze mode turns at right angles on a lattice (long straight runs)', () => {
    const V = load();
    const out = run(V, 'wander', tone(V, uniform(0.1), 40, 40), { mode: 'maze', inkAmount: 0.4 });
    expect(out.length).toBeGreaterThan(0);
    // After corner rounding, most segment directions are axis-aligned.
    let aligned = 0; let total = 0;
    out.forEach((s) => { for (let i = 1; i < s.length; i++) { const dx = Math.abs(s[i].x - s[i - 1].x); const dy = Math.abs(s[i].y - s[i - 1].y); total += dx + dy; if (Math.min(dx, dy) < 1e-6) aligned += dx + dy; } });
    expect(aligned / total).toBeGreaterThan(0.5);
  });

  test('work limit stops early with a message that names the slider', () => {
    const V = load();
    const out = run(V, 'wander', tone(V, uniform(0.05)), { inkAmount: 1, maxPoints: 300 });
    expect(out.capped).toBe(true);
    expect(out.message).toMatch(/Ink Amount/);
    expect(out.notes[0].control).toBe('Ink Amount');
    expect(out.stats.steps).toBeLessThanOrEqual(300);
  });

  test('min stroke drops short strokes', () => {
    const V = load();
    const t = tone(V, imageFrom(96, 96, (u, v) => ((Math.floor(u * 12) + Math.floor(v * 12)) % 2 === 0 && (u * 12) % 1 < 0.6 && (v * 12) % 1 < 0.6 ? 0.05 : 1)), 60, 60);
    const loose = run(V, 'wander', t, { inkAmount: 0.3, minStrokeMm: 0 });
    const strict = run(V, 'wander', t, { inkAmount: 0.3, minStrokeMm: 20 });
    const shortest = (o) => Math.min(...o.map((s) => len([s])));
    expect(shortest(strict)).toBeGreaterThan(15);
    expect(shortest(loose)).toBeLessThan(shortest(strict));
  });
});

describe('letters (letter mosaic)', () => {
  test('ranking is ascending by drawn length', () => {
    const V = load();
    const r = V.ToneStyles.letterRank('IWMO.', 'sans');
    expect(r.length).toBeGreaterThanOrEqual(4);
    for (let i = 1; i < r.length; i++) expect(r[i].length).toBeGreaterThanOrEqual(r[i - 1].length);
    expect(r[0].ch === 'I' || r[0].ch === '.').toBe(true);
    expect(['W', 'M']).toContain(r[r.length - 1].ch);
  });

  test('dark cells get busier letters than light cells (ranked mode)', () => {
    const V = load();
    const out = run(V, 'letters', tone(V, gradientImage(128, 64)), { cellMm: 5, variety: 0 });
    expect(out.length).toBeGreaterThan(20);
    const rank = V.ToneStyles.letterRank(V.ToneStyles.get('letters').defaults.charset, 'sans');
    const pos = Object.fromEntries(rank.map((e, i) => [e.ch, i]));
    const avg = (pred) => { const cs = out.filter((s) => pred(s[0].x)).map((s) => pos[s.meta.char]); return cs.reduce((a, b) => a + b, 0) / cs.length; };
    expect(avg((x) => x < 25)).toBeGreaterThan(avg((x) => x > 50) + 8);
  });

  test('word mode spells the word and letter size follows tone', () => {
    const V = load();
    const out = run(V, 'letters', tone(V, gradientImage(128, 64)), { mode: 'word', word: 'ABC', cellMm: 5 });
    const chars = new Set(out.map((s) => s.meta.char));
    expect([...chars].sort()).toEqual(['A', 'B', 'C']);
    const height = (pred) => { const g = out.filter((s) => pred(s[0].x)); const ys = g.flatMap((s) => s.map((q) => q.y)); return Math.max(...ys) - Math.min(...ys); };
    // overall extent is cell-bound; compare mean stroke length instead
    const meanLen = (pred) => { const g = out.filter((s) => pred(s[0].x)); return len(g) / g.length; };
    expect(meanLen((x) => x < 25)).toBeGreaterThan(meanLen((x) => x > 55));
    expect(height(() => true)).toBeGreaterThan(5);
  });

  test('empty paper gets no letters; glyph count cap raises the cell size with a message', () => {
    const V = load();
    expect(run(V, 'letters', tone(V, uniform(1))).length).toBe(0);
    const out = run(V, 'letters', tone(V, uniform(0.1)), { cellMm: 2.6, maxGlyphs: 50 });
    expect(out.capped).toBe(true);
    expect(out.notes[0].control).toBe('Cell Size');
    expect(out.stats.glyphs).toBeLessThanOrEqual(50);
  });
});

describe('worm (tone stipple and worm dither)', () => {
  test('dots in light tone, worm curves in dark tone', () => {
    const V = load();
    const out = run(V, 'worm', tone(V, gradientImage(160, 64), 100, 60), { threshold: 0.55, dotSizeMm: 0.4 });
    const worms = out.filter((s) => s.meta.kind === 'worm');
    const dots = out.filter((s) => s.meta.kind === 'circle');
    expect(worms.length).toBeGreaterThan(10);
    expect(dots.length).toBeGreaterThan(10);
    const mean = (a) => a.reduce((s, v) => s + v, 0) / a.length;
    // gradient is black on the left: worms live on the left, dots on the right
    expect(mean(worms.map((w) => w[0].x))).toBeLessThan(mean(dots.map((d) => d.meta.cx)));
    worms.forEach((w) => expect(w.length).toBeGreaterThan(4));
  });

  test('invert flips which side is inked', () => {
    const V = load();
    const t = tone(V, gradientImage(160, 64), 100, 60);
    const a = run(V, 'worm', t, {});
    const b = run(V, 'worm', t, { invert: true });
    const meanX = (o) => { const xs = flat(o).map((q) => q.x); return xs.reduce((s, v) => s + v, 0) / xs.length; };
    expect(meanX(a)).toBeLessThan(50);
    expect(meanX(b)).toBeGreaterThan(50);
  });

  test('edge fade thins dots away from the silhouette edge', () => {
    const V = load();
    const t = tone(V, discImage(128, 128), 80, 80);
    const count = (o) => o.filter((s) => s.meta.kind === 'circle' || s.meta.kind === 'worm').length;
    const plain = run(V, 'worm', t, { threshold: 1, edgeFadeMm: 0 });
    const faded = run(V, 'worm', t, { threshold: 1, edgeFadeMm: 10 });
    expect(count(faded)).toBeLessThan(count(plain) * 0.8);
    const inner = (o) => o.filter((s) => Math.hypot(s.meta.cx - 40, s.meta.cy - 40) < 6).length;
    const edge = (o) => o.filter((s) => { const r = Math.hypot(s.meta.cx - 40, s.meta.cy - 40); return r > 20 && r < 24; }).length;
    expect(edge(faded) / Math.max(1, inner(faded))).toBeGreaterThan(edge(plain) / Math.max(1, inner(plain)));
  });

  test('work cap enlarges the spacing and names Min Distance', () => {
    const V = load();
    const out = run(V, 'worm', tone(V, uniform(0.05)), { maxDots: 400 });
    expect(out.capped).toBe(true);
    expect(out.notes[0].control).toBe('Min Distance');
    expect(out.stats.points).toBeLessThanOrEqual(400);
  });
});

describe('A4 defaults stay interactive (review fix)', () => {
  const a4 = (V) => V.ToneMap.fromImageData(gradientImage(256, 360), { widthMm: 190, heightMm: 277, cellSizeMm: 0.5 });
  test('wander: default work budget keeps an A4 gradient fast and names the control when hit', () => {
    const V = load();
    const t = a4(V);
    const t0 = Date.now();
    const out = V.ToneStyles.generate('wander', t, { penWidthMm: 0.3 }, new V.SeededRNG(3));
    const ms = Date.now() - t0;
    expect(out.stats.steps).toBeLessThanOrEqual(7000);
    expect(ms).toBeLessThan(1500); // was ~3.9 s; typically ~250 ms
    expect(out.capped).toBe(true);
    expect(out.notes.some((n) => n.control === 'Ink Amount')).toBe(true);
  });
  test('worm: default point budget keeps an A4 gradient fast and names Min Distance', () => {
    const V = load();
    const t = a4(V);
    const t0 = Date.now();
    const out = V.ToneStyles.generate('worm', t, { penWidthMm: 0.3 }, new V.SeededRNG(3));
    const ms = Date.now() - t0;
    expect(out.stats.points).toBeLessThanOrEqual(800);
    expect(ms).toBeLessThan(1500); // was ~3.4 s; typically ~200 ms
    expect(out.capped).toBe(true);
    expect(out.notes.some((n) => n.control === 'Min Distance')).toBe(true);
    // spacing was widened up front, so the whole picture is still covered (not truncated)
    const ys = out.flatMap((p) => Array.from(p).map((q) => q.y));
    expect(Math.max(...ys)).toBeGreaterThan(250);
  });
  test('explicit Max Dots / Max Points still override the auto budget', () => {
    const V = load();
    const t = a4(V);
    const big = V.ToneStyles.generate('worm', t, { penWidthMm: 0.3, maxDots: 3000 }, new V.SeededRNG(3));
    expect(big.stats.points).toBeGreaterThan(800);
    expect(big.stats.points).toBeLessThanOrEqual(3000);
    const more = V.ToneStyles.generate('wander', t, { penWidthMm: 0.3, maxPoints: 12000 }, new V.SeededRNG(3));
    expect(more.stats.steps).toBeGreaterThan(7000);
  });
});
