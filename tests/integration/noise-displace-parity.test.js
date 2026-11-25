const { loadVecturaRuntime } = require('../helpers/load-vectura-runtime');

// P2 parity: the Noise displace effect (Vectura.Effects 'noise') moves points exactly as the
// svgDistort algorithm's Noise Rack displacement does. svgDistort stays the oracle.
const ROUND = 1e-9;
const sq = (x, y, s, n = 24) => {
  const pts = [];
  for (let i = 0; i < n; i += 1) pts.push({ x: x + (s * i) / n, y });
  for (let i = 0; i < n; i += 1) pts.push({ x: x + s, y: y + (s * i) / n });
  for (let i = 0; i < n; i += 1) pts.push({ x: x + s - (s * i) / n, y: y + s });
  for (let i = 0; i <= n; i += 1) pts.push({ x: x, y: y + s - (s * i) / n });
  return pts;
};
const GROUPS = [
  { paths: [sq(10, 10, 60), sq(30, 30, 20)], isClosed: true },
  { paths: [[{ x: 0, y: 80 }, { x: 40, y: 90 }, { x: 80, y: 70 }, { x: 120, y: 95 }]], isClosed: false },
];

describe('Noise displace parity with svgDistort (P2)', () => {
  let runtime; let V; let defs;
  beforeAll(async () => {
    runtime = await loadVecturaRuntime({ includeRenderer: true, includeUi: true, includeApp: true, useIndexHtml: true });
    V = runtime.window.Vectura;
    defs = V._UINoiseDefs.FLOWFIELD_NOISE_DEFS;
  });
  afterAll(() => runtime.cleanup());

  const layer = (over = {}) => ({ ...V.NoiseRack.baseLayerShape(), id: `n${Math.random()}`, ...over });
  const svgOut = (noises, seed = 7) => {
    const p = { importedGroups: GROUPS, noises, seed, showOutlines: true, fillMode: 'none', autoFit: false, scale: 1 };
    const bounds = { m: 0, dW: 200, dH: 200 };
    return V.AlgorithmRegistry.svgDistort.generate(p, null, new V.SimpleNoise(seed), bounds);
  };
  const effectOut = (noises, seed = 7) => {
    const flat = svgOut([], seed); // the same outlines, undisplaced (document space)
    const def = V.Effects.get('noise');
    return def.apply(flat, { noises, limitExtremes: false }, { seed });
  };
  const same = (a, b) => {
    expect(a.length).toBe(b.length);
    a.forEach((pa, i) => {
      expect(pa.length).toBe(b[i].length);
      pa.forEach((pt, j) => {
        expect(Math.abs(pt.x - b[i][j].x)).toBeLessThan(ROUND);
        expect(Math.abs(pt.y - b[i][j].y)).toBeLessThan(ROUND);
      });
    });
  };

  test('the default Noise displace stack equals svgDistort with the same noises and seed', () => {
    const noises = V.Effects.create('noise').params.noises;
    same(effectOut(noises), svgOut(noises));
  });

  test('a multi-layer stack with different blends equals svgDistort', () => {
    const noises = [
      layer({ type: 'simplex', amplitude: 2, zoom: 0.03 }),
      layer({ type: 'ridged', amplitude: 1.2, zoom: 0.08, blend: 'multiply', angle: 30, shiftX: 5 }),
      layer({ type: 'cellular', amplitude: 0.8, zoom: 0.05, blend: 'max', octaves: 2 }),
    ];
    same(effectOut(noises), svgOut(noises));
  });

  test('every noise type and every blend mode appears in the matrix and matches', () => {
    const types = defs.find((d) => d.key === 'type').options.map((o) => o.value).filter((v) => v !== 'image');
    const blends = defs.find((d) => d.key === 'blend').options.map((o) => o.value);
    expect(types.length).toBeGreaterThanOrEqual(30);
    expect(blends.length).toBeGreaterThanOrEqual(7);
    const covered = { t: new Set(), b: new Set() };
    const n = Math.max(types.length, blends.length);
    for (let i = 0; i < n; i += 1) {
      const type = types[i % types.length];
      const blend = blends[i % blends.length];
      const noises = [layer({ type: 'simplex', amplitude: 1.5, zoom: 0.04 }), layer({ type, blend, amplitude: 1, zoom: 0.05 })];
      covered.t.add(type); covered.b.add(blend);
      same(effectOut(noises, 3), svgOut(noises, 3));
    }
    expect(covered.t.size).toBe(types.length);
    expect(covered.b.size).toBe(blends.length);
  });

  test('disabled layers are skipped and the result stays finite', () => {
    const noises = [layer({ amplitude: 3 }), layer({ type: 'ridged', enabled: false, amplitude: 50 })];
    const out = effectOut(noises);
    same(out, svgOut(noises));
    out.forEach((p) => p.forEach((pt) => { expect(Number.isFinite(pt.x) && Number.isFinite(pt.y)).toBe(true); }));
  });

  test('serialization shape: effect.params.noises round-trips through JSON unchanged', () => {
    const eff = V.Effects.create('noise');
    const back = JSON.parse(JSON.stringify(eff));
    expect(back.params.noises).toEqual(eff.params.noises);
    expect(Object.keys(back.params.noises[0])).toEqual(expect.arrayContaining(Object.keys(V.NoiseRack.baseLayerShape())));
  });
});
