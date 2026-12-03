/*
 * Plants & L-Systems (lsystem, w3-gen-b): grammar rewriting, turtle, jitter, decay, wind, taper, ground, budgets.
 */
const { loadVecturaRuntime } = require('../helpers/load-vectura-runtime');
const { pathSignature } = require('../helpers/path-signature');

describe('lsystem', () => {
  let runtime;
  let V;
  beforeAll(async () => { runtime = await loadVecturaRuntime(); V = runtime.window.Vectura; });
  afterAll(() => runtime.cleanup());

  const bounds = { width: 210, height: 297, m: 20, dW: 170, dH: 257 };
  const algo = () => V.AlgorithmRegistry.lsystem;
  const run = (extra) => algo().build({ ...V.ALGO_DEFAULTS.lsystem, ...extra }, bounds);
  const gen = (extra) => algo().generate({ ...V.ALGO_DEFAULTS.lsystem, ...extra }, new V.SeededRNG(1), new V.SimpleNoise(1), bounds);
  const flat = (paths) => paths.flatMap((p) => p);
  const bbox = (paths) => {
    const pts = flat(paths);
    return {
      x0: Math.min(...pts.map((q) => q.x)), x1: Math.max(...pts.map((q) => q.x)),
      y0: Math.min(...pts.map((q) => q.y)), y1: Math.max(...pts.map((q) => q.y)),
    };
  };
  const exact = { angleJitter: 0, lengthJitter: 0, stepDecay: 1 };

  test('is registered with defaults and a control list', () => {
    expect(algo()).toBeTruthy();
    expect(V.ALGO_DEFAULTS.lsystem.label).toBe('Plants & L-Systems');
    expect(V.HEAVY_ALGORITHMS).toContain('lsystem');
  });

  test('derive rewrites the axiom: F -> FF doubles per iteration', () => {
    const grammar = { axiom: 'F', rules: algo().parseCustomRules('F = FF') };
    const rng = new V.SeededRNG(1);
    expect(algo().derive(grammar, 3, rng).s).toBe('FFFFFFFF');
  });

  test('parseCustomRules reads weights and plain rules and skips junk', () => {
    const r = algo().parseCustomRules('X = 0.25: F[+X]\nX = F[-X]\nnot a rule\nF -> FF');
    expect(r.X).toEqual([{ w: 0.25, to: 'F[+X]' }, { w: 1, to: 'F[-X]' }]);
    expect(r.F).toEqual([{ w: 1, to: 'FF' }]);
  });

  test('weighted stochastic rules choose every alternative, in proportion to weight', () => {
    const grammar = { axiom: 'A'.repeat(4000), rules: algo().parseCustomRules('A = 3: F\nA = 1: f') };
    const s = algo().derive(grammar, 1, new V.SeededRNG(9)).s;
    const draws = (s.match(/F/g) || []).length;
    const moves = (s.match(/f/g) || []).length;
    expect(draws + moves).toBe(4000);
    expect(draws / 4000).toBeGreaterThan(0.7);
    expect(draws / 4000).toBeLessThan(0.8);
  });

  test('Koch snowflake with no jitter draws 3 x 4^n unit segments and is closed in shape', () => {
    const r = run({ grammar: 'koch', iterations: 3, ...exact });
    expect(r.segments).toBe(3 * 4 ** 3);
    expect(r.paths).toHaveLength(1);
    const p = r.paths[0];
    expect(Math.hypot(p[0].x - p[p.length - 1].x, p[0].y - p[p.length - 1].y)).toBeLessThan(1e-6);
  });

  test('dragon curve is a single path of 2^n segments', () => {
    const r = run({ grammar: 'dragon', iterations: 8, ...exact });
    expect(r.paths).toHaveLength(1);
    expect(r.paths[0]).toHaveLength(2 ** 8 + 1);
  });

  test('is deterministic for a seed and changes with the seed', () => {
    expect(pathSignature(gen({ seed: 3 }))).toBe(pathSignature(gen({ seed: 3 })));
    expect(pathSignature(gen({ seed: 3 }))).not.toBe(pathSignature(gen({ seed: 4 })));
  });

  test('every built-in grammar draws and fits inside the margins', () => {
    Object.keys(algo().GRAMMARS).forEach((grammar) => {
      const paths = gen({ grammar, iterations: grammar === 'dragon' ? 8 : 4 });
      expect(paths.length, grammar).toBeGreaterThan(0);
      const b = bbox(paths);
      expect(b.x0, grammar).toBeGreaterThanOrEqual(20 - 1e-6);
      expect(b.x1, grammar).toBeLessThanOrEqual(190 + 1e-6);
      expect(b.y0, grammar).toBeGreaterThanOrEqual(20 - 1e-6);
      expect(b.y1, grammar).toBeLessThanOrEqual(277 + 1e-6);
    });
  });

  test('angle jitter changes the drawing and zero jitter does not depend on the seed', () => {
    const a = pathSignature(gen({ grammar: 'koch', iterations: 3, ...exact, seed: 1 }));
    const b = pathSignature(gen({ grammar: 'koch', iterations: 3, ...exact, seed: 2 }));
    expect(a).toBe(b);
    expect(pathSignature(gen({ grammar: 'koch', iterations: 3, ...exact, angleJitter: 8 }))).not.toBe(a);
  });

  test('length decay shortens deeper branches (smaller decay = shorter twigs, same trunk-to-twig order)', () => {
    const len = (p) => Math.hypot(p[1].x - p[0].x, p[1].y - p[0].y);
    const r = run({ grammar: 'tree', iterations: 5, angleJitter: 0, lengthJitter: 0, stepDecay: 0.6 });
    const tw = r.paths.map((p) => len(p));
    expect(Math.max(...tw)).toBeGreaterThan(Math.min(...tw) * 3);
  });

  test('grass spreads blades sideways (a meadow, not one tall stalk) and every blade points up', () => {
    const paths = gen({ grammar: 'grass', iterations: 6, ground: false });
    const b = bbox(paths);
    expect(b.x1 - b.x0).toBeGreaterThan((b.y1 - b.y0) * 3);
    expect(paths.length).toBeGreaterThan(20);
    paths.forEach((p) => expect(p[p.length - 1].y).toBeLessThan(p[0].y));
  });

  test('wind bend leans the tips toward the chosen side and mirrors with the sign', () => {
    // Lean = mean x of the highest 15% of points minus the trunk-base x.
    const lean = (w) => {
      const paths = gen({ grammar: 'tree', iterations: 6, wind: w, angleJitter: 0, lengthJitter: 0 });
      const b = bbox(paths);
      const tips = flat(paths).filter((q) => q.y < b.y0 + (b.y1 - b.y0) * 0.15);
      return tips.reduce((s, q) => s + q.x, 0) / tips.length - paths[0][0].x;
    };
    expect(lean(30)).toBeGreaterThan(lean(0) + 3);
    expect(lean(-30)).toBeLessThan(lean(0) - 3);
  });

  test('taper: Trunk Passes adds parallel passes at low depth and fewer toward the tips', () => {
    const one = run({ grammar: 'tree', iterations: 4, taperPasses: 1 });
    const four = run({ grammar: 'tree', iterations: 4, taperPasses: 4, taper: 1 });
    expect(four.paths.length).toBeGreaterThan(one.paths.length);
    expect(four.paths.length).toBeLessThan(one.paths.length * 4);
    const full = run({ grammar: 'tree', iterations: 4, taperPasses: 4, taper: 0 });
    expect(full.paths.length).toBe(one.paths.length * 4);
  });

  test('parallel passes sit Pass Spacing apart', () => {
    const r = run({
      grammar: 'custom', axiom: 'F', rules: '', iterations: 1, ...exact, angleJitter: 0, taperPasses: 3, taper: 0, passGap: 2, size: 50,
    });
    expect(r.paths).toHaveLength(3);
    expect(Math.abs(r.paths[1][0].x - r.paths[0][0].x)).toBeCloseTo(2, 5);
  });

  test('ground line is an extra horizontal path under the plant, and only for plants', () => {
    const off = run({ grammar: 'tree', ground: false });
    const on = run({ grammar: 'tree', ground: true });
    expect(on.paths.length).toBe(off.paths.length + 1);
    const g = on.paths[on.paths.length - 1];
    expect(g).toHaveLength(2);
    expect(g[0].y).toBe(g[1].y);
    expect(g[0].y).toBeGreaterThanOrEqual(bbox(off.paths).y1 - 1e-6);
    expect(run({ grammar: 'dragon', ground: true, iterations: 5 }).paths).toHaveLength(1);
  });

  test('custom grammar uses Axiom and Rules, and reports missing rules by name', () => {
    const ok = run({ grammar: 'custom', axiom: 'X', rules: 'X = F[+X][-X]', iterations: 3 });
    expect(ok.paths.length).toBeGreaterThan(3);
    const bad = run({ grammar: 'custom', axiom: 'X', rules: 'junk', iterations: 3 });
    expect(bad.paths).toHaveLength(0);
    expect(bad.notices[0].message).toMatch(/rules/i);
  });

  test('budget: a runaway grammar stops, still draws, and the notice names Iterations', () => {
    const r = run({ grammar: 'custom', axiom: 'F', rules: 'F = F[+F]F[-F]F', iterations: 14 });
    expect(r.notices.length).toBeGreaterThan(0);
    expect(r.notices[0].message).toMatch(/Iterations/);
    expect(r.paths.length).toBeGreaterThan(0);
    expect(r.points).toBeLessThanOrEqual(algo().MAX_POINTS);
  });

  test('noticeForParams returns the notice of the latest matching run', () => {
    const p = { ...V.ALGO_DEFAULTS.lsystem, grammar: 'custom', axiom: 'F', rules: 'F = F[+F]F[-F]F', iterations: 14 };
    algo().generate(p, new V.SeededRNG(1), new V.SimpleNoise(1), bounds);
    expect(algo().noticeForParams(p, bounds).message).toMatch(/Iterations/);
  });

  test('paths are straight by default and carry the algorithm meta', () => {
    const [path] = gen({});
    expect(path.meta.algorithm).toBe('lsystem');
    expect(path.meta.straight).toBe(true);
  });
});
