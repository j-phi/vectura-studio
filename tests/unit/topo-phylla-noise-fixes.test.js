const { loadVecturaRuntime } = require('../helpers/load-vectura-runtime');
const { pathSignature } = require('../helpers/path-signature');

// Topo with every noise layer hidden used to contour a flat field and draw nothing; phylla moved every
// dot along one 45 degree diagonal because x and y were displaced by the same noise sample.
describe('topo all-hidden base field and phylla independent x/y noise', () => {
  let runtime;
  beforeAll(async () => { runtime = await loadVecturaRuntime(); });
  afterAll(() => runtime.cleanup());

  const bounds = { width: 320, height: 220, m: 20, dW: 280, dH: 180, truncate: true };
  const run = (type, extra) => {
    const { Algorithms, ALGO_DEFAULTS, SeededRNG, SimpleNoise } = runtime.window.Vectura;
    const p = { ...JSON.parse(JSON.stringify(ALGO_DEFAULTS[type])), seed: 7, ...extra };
    return Algorithms[type].generate(p, new SeededRNG(7), new SimpleNoise(7), bounds) || [];
  };
  const active = [
    { enabled: true, type: 'simplex', blend: 'add', amplitude: 1, zoom: 0.01 },
    { enabled: false, type: 'simplex', amplitude: 1, zoom: 0.03 },
  ];
  const allFinite = (paths) => paths.every((path) => path.every((pt) => Number.isFinite(pt.x) && Number.isFinite(pt.y)));

  test('topo with every noise layer hidden still draws finite contours', () => {
    const hidden = run('topo', { resolution: 80, levels: 12, noises: active.map((l) => ({ ...l, enabled: false })) });
    expect(hidden.length).toBeGreaterThan(5);
    expect(allFinite(hidden)).toBe(true);
  });

  test('topo with a constant field (zero amplitude) is empty but never NaN', () => {
    const flat = run('topo', { resolution: 80, levels: 12, noises: [{ ...active[0], amplitude: 0 }] });
    expect(allFinite(flat)).toBe(true);
  });

  test('topo with an active noise layer is bit-identical to before the base field existed', () => {
    expect(pathSignature(run('topo', { resolution: 80, levels: 12 }))).toBe(
      '09734bc9aa0ce257986dd8beeea2607ce8a40edc8a21296e4ff0116a8a075f76');
    expect(pathSignature(run('topo', { resolution: 80, levels: 12, noises: active }))).toBe(
      '0d4cf39e4634f2bddce9467d8817fc44f51b30530e93b07fd7f1360e60e54498');
  });

  test('phylla noise displaces x and y independently (not along one diagonal)', () => {
    const still = run('phylla', { count: 200, noiseInf: 0, noises: active });
    const moved = run('phylla', { count: 200, noiseInf: 6, noises: active });
    const byKey = (paths) => paths.map((p) => p.meta);
    const a = byKey(still);
    const b = byKey(moved);
    const d = [];
    for (let i = 0; i < Math.min(a.length, b.length); i++) {
      if (a[i] && b[i]) d.push({ dx: b[i].cx - a[i].cx, dy: b[i].cy - a[i].cy });
    }
    expect(d.length).toBeGreaterThan(50);
    const offDiagonal = d.filter((v) => Math.abs(v.dx - v.dy) > 1e-6).length;
    expect(offDiagonal / d.length).toBeGreaterThan(0.9);
  });

  test('phylla without noise influence is bit-identical', () => {
    expect(pathSignature(run('phylla', { count: 200 }))).toBe(
      '138dd5c627f7e90755c96073e3b7f1aa5bee3dcf5be5249571b47f115b1dc760');
    expect(pathSignature(run('phylla', { count: 200, noiseInf: 0, noises: active }))).toBe(
      '138dd5c627f7e90755c96073e3b7f1aa5bee3dcf5be5249571b47f115b1dc760');
  });
});
