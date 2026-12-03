const { loadVecturaRuntime, isCoverageRun } = require('../helpers/load-vectura-runtime');
const { pathSignature } = require('../helpers/path-signature');

const clone = (v) => JSON.parse(JSON.stringify(v));
const BOUNDS = { width: 200, height: 140, m: 10, dW: 180, dH: 120, truncate: true };

describe('scaleTess generator', () => {
  let rt;
  let V;
  beforeAll(async () => {
    rt = await loadVecturaRuntime();
    V = rt.window.Vectura;
  });
  afterAll(() => rt.cleanup());

  const gen = (ov = {}) => {
    const p = { ...clone(V.ALGO_DEFAULTS.scaleTess), ...ov, seed: 7 };
    return V.AlgorithmRegistry.scaleTess.generate(p, new V.SeededRNG(7), new V.SimpleNoise(7), BOUNDS);
  };
  const kinds = (paths, kind) => paths.filter((p) => p.meta && p.meta.kind === kind);
  const ink = (paths) => paths.reduce((s, p) => s + p.length, 0);

  test('is registered with off-by-default erosion and one pen', () => {
    expect(V.AlgorithmRegistry.scaleTess).toBeTruthy();
    expect(V.ALGO_DEFAULTS.scaleTess.erosion).toBe(0);
    expect(V.ALGO_DEFAULTS.scaleTess.penCycle).toBe(1);
  });

  test('scales: every path stays inside the page and points are finite', () => {
    const paths = gen();
    expect(paths.length).toBeGreaterThan(50);
    paths.forEach((p) => p.forEach((pt) => {
      expect(Number.isFinite(pt.x) && Number.isFinite(pt.y)).toBe(true);
      expect(pt.x).toBeGreaterThanOrEqual(10 - 1e-6);
      expect(pt.x).toBeLessThanOrEqual(190 + 1e-6);
      expect(pt.y).toBeGreaterThanOrEqual(10 - 1e-6);
      expect(pt.y).toBeLessThanOrEqual(130 + 1e-6);
    }));
  });

  test('painter-order clipping hides the neighbor: ink drops versus no hiding, and flips with order', () => {
    const off = gen({ occlusionOrder: 'off' });
    const top = gen({ occlusionOrder: 'topDown' });
    const bottom = gen({ occlusionOrder: 'bottomUp' });
    expect(ink(top)).toBeLessThan(ink(off) * 0.85);
    expect(pathSignature(top)).not.toBe(pathSignature(bottom));
    expect(ink(bottom)).toBeLessThan(ink(off) * 0.85);
  });

  test('arcs per tile sets the number of concentric rings; the stagger offsets alternate rows', () => {
    const one = gen({ occlusionOrder: 'off', arcsPerTile: 1, tileSize: 40 });
    const four = gen({ occlusionOrder: 'off', arcsPerTile: 4, tileSize: 40 });
    expect(kinds(four, 'arc').length).toBeGreaterThan(kinds(one, 'arc').length * 3);
    const flush = gen({ occlusionOrder: 'off', rowStagger: 0, tileSize: 40 });
    const half = gen({ occlusionOrder: 'off', rowStagger: 0.5, tileSize: 40 });
    expect(pathSignature(flush)).not.toBe(pathSignature(half));
  });

  test('dotted outer ring adds dot paths that are hidden behind a front scale', () => {
    expect(kinds(gen(), 'dot').length).toBe(0);
    const dots = gen({ dotRing: true });
    const dotsOff = gen({ dotRing: true, occlusionOrder: 'off' });
    expect(kinds(dots, 'dot').length).toBeGreaterThan(20);
    expect(kinds(dots, 'dot').length).toBeLessThan(kinds(dotsOff, 'dot').length);
  });

  test('fan sweep narrows each scale', () => {
    const wide = gen({ occlusionOrder: 'off', fanSweep: 200 });
    const narrow = gen({ occlusionOrder: 'off', fanSweep: 90 });
    expect(ink(narrow)).toBeLessThan(ink(wide));
  });

  test('fans mode adds straight ribs', () => {
    const fans = gen({ mode: 'fans', fanRibs: 5, occlusionOrder: 'off' });
    const ribs = kinds(fans, 'rib');
    expect(ribs.length).toBeGreaterThan(20);
    ribs.forEach((r) => expect(r.length).toBe(2));
  });

  test('erosion drops tiles along the gradient, none when off', () => {
    const full = gen({ occlusionOrder: 'off' });
    const eroded = gen({ occlusionOrder: 'off', erosion: 0.5, erosionAngle: 90, erosionNoise: 0 });
    expect(ink(eroded)).toBeLessThan(ink(full) * 0.7);
    const meanY = (paths) => paths.reduce((s, p) => s + p[0].y, 0) / paths.length;
    expect(meanY(eroded)).toBeLessThan(meanY(full));
    const noisy = gen({ occlusionOrder: 'off', erosion: 0.5, erosionNoise: 1, noises: [{ ...clone(V.ALGO_DEFAULTS.scaleTess.noises[0]), amplitude: 1 }] });
    expect(pathSignature(noisy)).not.toBe(pathSignature(gen({ occlusionOrder: 'off', erosion: 0.5, erosionNoise: 1, noises: [] })));
  });

  test('hex string fan: straight two-point threads on a hex lattice, deterministic', () => {
    const a = gen({ mode: 'hexFan', threads: 10, tileSize: 30 });
    expect(a.length).toBeGreaterThan(200);
    a.forEach((p) => expect(p.length).toBe(2));
    expect(pathSignature(a)).toBe(pathSignature(gen({ mode: 'hexFan', threads: 10, tileSize: 30 })));
    expect(gen({ mode: 'hexFan', threads: 20, tileSize: 30 }).length).toBeGreaterThan(a.length * 1.6);
    expect(pathSignature(gen({ mode: 'hexFan', fanTurn: 0, tileSize: 30 }))).not.toBe(pathSignature(gen({ mode: 'hexFan', fanTurn: 60, tileSize: 30 })));
  });

  test('pen cycle spreads strokes over up to four pens', () => {
    const saved = V.SETTINGS.pens;
    V.SETTINGS.pens = ['a', 'b', 'c', 'd', 'e'].map((id) => ({ id, color: '#000', width: 0.3 }));
    try {
      const used = (n) => new Set(gen({ mode: 'hexFan', tileSize: 30, penCycle: n }).map((p) => p.meta.penId));
      expect(used(1).size).toBe(1);
      expect(used(1).has(undefined)).toBe(true);
      expect(used(3).size).toBe(3);
      expect(used(4).size).toBe(4);
      expect(new Set(gen({ penCycle: 4 }).map((p) => p.meta.penId)).size).toBe(4);
    } finally {
      V.SETTINGS.pens = saved;
    }
  });

  test('budget: a tiny tile size raises it, never returns empty, and the notice names the slider', () => {
    const paths = gen({ tileSize: 4, mode: 'hexFan', threads: 60, fansPerTile: 3 });
    expect(paths.length).toBeGreaterThan(0);
    expect(paths.length).toBeLessThan(40000);
    expect(paths.notice.message).toMatch(/Tile Size/);
    expect(V.AlgorithmRegistry.scaleTess.noticeForParams({ tileSize: 4 })).toBeTruthy();
    expect(V.AlgorithmRegistry.scaleTess.noticeForParams({ tileSize: 22 })).toBeNull();
  });

  test('is a heavy algorithm and the default generates well under 300 ms', () => {
    expect(V.HEAVY_ALGORITHMS).toContain('scaleTess');
    gen();
    const t0 = Date.now();
    gen();
    // V8 coverage instrumentation makes generators 3-5x slower (401 ms seen on a coverage shard), so the coverage
    // shards get a 4x budget, as in randomize-never-blank; uninstrumented runs keep 300 ms.
    expect(Date.now() - t0).toBeLessThan(isCoverageRun() ? 1200 : 300);
  });

  test('grid occlusion output is unchanged (golden signatures)', () => {
    expect(pathSignature(gen())).toBe('71e8e02b047414902af4c9a80b9a13adac0f0e6cd0394f57d30f3e86cc9a0a2d');
    expect(pathSignature(gen({ occlusionOrder: 'bottomUp', mode: 'fans', fanRibs: 6 }))).toBe('bc62ee39d37ef26f2aeb0367715a5b8515c7a01196370788fcf6855c013ffa6d');
  });

  test('dot rings cut by the page edge are open, uncut ones stay closed', () => {
    const dots = kinds(gen({ dotRing: true, tileSize: 40, dotSize: 3, dotCount: 60 }), 'dot');
    expect(dots.length).toBeGreaterThan(10);
    const cut = dots.filter((d) => !d.meta.closed);
    expect(cut.length).toBeGreaterThan(0);
    dots.filter((d) => d.meta.closed).forEach((d) => {
      expect(d[0].x).toBeCloseTo(d[d.length - 1].x, 9);
      expect(d.length).toBe(15);
    });
    cut.forEach((d) => expect(d.length === 15 && d[0].x === d[14].x && d[0].y === d[14].y).toBe(false));
  });
});
