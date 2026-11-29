/**
 * Rainfall spiral drop fill point budget (deep audit F17).
 * Fill Density 50 with a spiral fill used to emit 6,000 points per drop (1.26 M points, 6.5 s).
 * The hashes were recorded on base commit 50c370d: defaults, bundled presets and ordinary spiral
 * densities must stay bit-identical.
 */
const { loadVecturaRuntime } = require('../helpers/load-vectura-runtime');
const { pathSignature } = require('../helpers/path-signature');

const RECORDED = {
  "default": "5c1edae172fd3ea4531d13baacca884db298e0d1d738798148013035c53e1066:3799",
  "preset:rainfall-default": "5c1edae172fd3ea4531d13baacca884db298e0d1d738798148013035c53e1066:3799",
  "preset:rainfall-downpour": "3d34fa531b512b169ffd1ae3829ff41b537109c7bdc53b43a1938c396a94dec7:10573",
  "preset:rainfall-drizzle": "66671b322567f0110872e95302bb73671ff72431697505baf573fb9f7e389d2b:874",
  "preset:rainfall-summer-rain": "de6c2c0b81fa09a279a378bd3780096c1e13b6250111bd885111fa670ff4f7df:3593",
  "preset:rainfall-windswept": "fdf4b4583f725b1d42a77721c06997129b3fde3e0909408c355a725d0f05a2ed:2668",
  "fill:spiral:1:2": "0778b50c8ef03ce48622528b1687a5f79a00ccda37cd021ed7f4518bd24ee8fc:28999",
  "fill:spiral:1:6": "41a3f3f38df0fac6c6398ba3185ac0d9353a0dd29ad477bceb73e62232aae266:28999",
  "fill:spiral:1:12": "01c3ecdc594977a5fdfe8f8ae05cd5be4c58acbf97d8907a4dddb9e7c0cece20:28999",
  "fill:spiral:2:2": "dad3431cc4f56661e18dd030e411a488a162778d07ebc2de1cce050f6de0a22b:54199",
  "fill:spiral:2:6": "0ded832e963315781006eb8a59fed302f73972e02cd1ac348cc2ce54755b9a36:54199",
  "fill:spiral:2:12": "b63b1ef134fdf84b14c445dc8dfa6027330f9033051f1adedb4571a6a83c56cf:54199",
  "fill:spiral:3:2": "31d25d49563646e67bc355973c405a1d1494385efc642a8a11b6811995919262:79399",
  "fill:spiral:3:6": "bf446e5e35f37b4fa1926654c8fa7ce8c6c63361f54831421cf97dfd5adfceda:79399",
  "fill:spiral:3:12": "3a1d36b630be4afc88dc25839eacb3052add7850f55f007a20f6e508c1a50a48:79399",
  "fill:spiral:5:2": "a1e687b45034bf3b28a174c3898c725f6de95b62edb4317677cffb0fad72d352:129799",
  "fill:spiral:5:6": "4ef9abfc192ca7fa15c8c334ce7668b49240cc76c0da268b57b6fcab3debadf9:129799",
  "fill:spiral:5:12": "66830386204fe5fa93e821409dd13757cda58e49d48f13e5143ff19942758f15:129799",
  "fill:spiral:8:6": "9deb8dd1c066a9482272bc9af9b890802644b2a887a9489ed3314fbeb321a2f2:205399",
  "fill:spiral:8:12": "b5f1d71c1705e284f0398c3a3bcfbc0bed03fa59628fe2c6ee4f523d287064ed:205399"
};

describe('rainfall spiral fill budget', () => {
  let runtime;
  let V;
  beforeAll(async () => { runtime = await loadVecturaRuntime(); V = runtime.window.Vectura; });
  afterAll(() => runtime.cleanup());

  const run = (params) => {
    const e = new V.VectorEngine();
    const id = e.addLayer('rainfall');
    Object.assign(e.getLayerById(id).params, JSON.parse(JSON.stringify(params)), { seed: 4242 });
    e.generate(id);
    const paths = e.getLayerById(id).paths;
    return { sig: `${pathSignature(paths)}:${paths.reduce((n, p) => n + p.length, 0)}`, points: paths.reduce((n, p) => n + p.length, 0) };
  };
  const fill = (fillDensity, dropSize) => ({ dropFill: 'spiral', fillDensity, dropShape: 'circle', dropSize, fillPadding: 0 });

  test('default and every bundled preset are unchanged', () => {
    expect(run({}).sig).toBe(RECORDED.default);
    (V.PresetLibraries.rainfall || []).forEach((p) => expect(run(p.params).sig).toBe(RECORDED['preset:' + p.id]));
  });

  test.each(Object.keys(RECORDED).filter((k) => k.startsWith('fill:')))('%s is unchanged', (key) => {
    const [, , d, size] = key.split(':');
    expect(run(fill(Number(d), Number(size))).sig).toBe(RECORDED[key]);
  });

  test('Fill Density 50 stays inside a point budget', () => {
    const t0 = Date.now();
    const { points } = run(fill(50, 6));
    expect(points).toBeLessThan(400000);
    expect(Date.now() - t0).toBeLessThan(5000);
  });
});
