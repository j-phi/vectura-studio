const { loadVecturaRuntime } = require('../helpers/load-vectura-runtime');
const { pathSignature } = require('../helpers/path-signature');

const clone = (v) => JSON.parse(JSON.stringify(v));
const BOUNDS = { width: 320, height: 220, m: 20, dW: 280, dH: 180, truncate: true };
const SEEDS = [1, 777, 4242];

// Signatures captured from the pre-change flowfield (active-noise output must never move).
const ACTIVE_NOISE_HASHES = {
  "flowfield-default@1": "a5a33d68439be4da1a4d395215cadf483400b1cb410a7ce7ff003955848a0db2",
  "flowfield-default@777": "db2b5307dcde01c3281006f6b696821f7425bc5598e3a4e71eb7dac9c4c7b42f",
  "flowfield-default@4242": "535a2d9e495c35a616e7d6deb7cf0b5ff141a9853b52f0231839d4516b177fb0",
  "flowfield-river-current@1": "d55c21f22eae845b6711fca260dc90e0b60079f457985f47e985e16192821bb9",
  "flowfield-river-current@777": "697c1efa5dd05d2efaa3532d47ff011a41be121190a33a964887dbd59f7f1421",
  "flowfield-river-current@4242": "a1caa23a0508540f6060ddb0390038f02e6069190bf5274f6b8c2d67b0704dc9",
  "flowfield-still-pool@1": "d318eb21574d5009f829b8bb1ed5772c2b883615fb7b5c371628b95d389bdeec",
  "flowfield-still-pool@777": "f53ec38cb1de1397663225c18bb776263c462087071d8cbce0997b943b5eddb5",
  "flowfield-still-pool@4242": "212c267a90f6148305fe7a0ef425d33492763e4f21aae409ca0ae4e048272c6a",
  "flowfield-storm-cell@1": "6eb64dda0468b045dd1d8a965106d4b49b2c4a77f8b807e1b250b92f658e0230",
  "flowfield-storm-cell@777": "eb6ca9ca3099d16174cbc48eed2f7a3db034b8bb6b37022b223535d66d802702",
  "flowfield-storm-cell@4242": "3bcaf6a0fbf0468f16e3ba6a2a59a6cf2b33e588d59e32b44a0200bf0e7c6ff9",
  "flowfield-whirlpool@1": "cf1df01d388434257d1126725c20d77ecee54b68c6b49dd9ead2c0bf76a503ac",
  "flowfield-whirlpool@777": "1ed1a296b5e3036571469cc5ae7c3827db4d76cc339bca86a9dc7587c34be299",
  "flowfield-whirlpool@4242": "cab55bd39409865209620c030741cce019335f5ae58714775d2a2c22564615ca"
};
const LEGACY_EMPTY_HASH = '5b22d31d14d57016ab41d7ea3f131ddb8c5bb5d2472335c1518a6a6ae411ba99';

describe('Flowfield base flow', () => {
  let runtime;
  let V;
  beforeAll(async () => {
    runtime = await loadVecturaRuntime();
    V = runtime.window.Vectura;
  });
  afterAll(() => runtime.cleanup());

  const run = (params, seed) => {
    const p = { ...clone(V.ALGO_DEFAULTS.flowfield), density: 300, maxSteps: 60, ...clone(params), seed };
    return V.Algorithms.flowfield.generate(p, new V.SeededRNG(seed), new V.SimpleNoise(seed), BOUNDS);
  };
  const hiddenStack = () => {
    const noises = clone(V.ALGO_DEFAULTS.flowfield.noises);
    noises.forEach((n) => { n.enabled = false; });
    return noises;
  };
  const stepAngles = (paths) => {
    const out = [];
    paths.forEach((path) => {
      for (let i = 1; i < path.length; i += 1) out.push(Math.atan2(path[i].y - path[i - 1].y, path[i].x - path[i - 1].x));
    });
    return out;
  };
  const spread = (paths) => {
    const a = stepAngles(paths);
    let sx = 0; let sy = 0;
    a.forEach((t) => { sx += Math.cos(t); sy += Math.sin(t); });
    return 1 - Math.hypot(sx, sy) / a.length; // 0 = all one direction
  };

  test('active-noise output is unchanged for every flowfield preset and several seeds', () => {
    const presets = (V.PresetLibraries.flowfield || []);
    expect(presets.length).toBeGreaterThan(3);
    const got = {};
    presets.forEach((preset) => {
      SEEDS.forEach((seed) => {
        got[`${preset.id}@${seed}`] = pathSignature(run(preset.params || {}, seed));
      });
    });
    expect(got).toEqual(ACTIVE_NOISE_HASHES);
  });

  test('an all-hidden stack flows with the base field instead of running straight', () => {
    const paths = run({ flowMode: 'angle', noises: hiddenStack(), angleOffset: 90, chaos: 0, force: 1 }, 1);
    expect(paths.length).toBeGreaterThan(20);
    expect(spread(paths)).toBeGreaterThan(0.05);
  });

  test('an empty stack with drift equals the legacy simplex output (stored hash)', () => {
    const base = { flowMode: 'angle', noises: [], force: 1.7, angleOffset: 30, chaos: 0.2 };
    const a = pathSignature(run(base, 4242));
    const b = pathSignature(run({ ...base, baseFlow: 'drift', baseFlowScale: 1 }, 4242));
    expect(a).toBe(b);
    expect(a).toBe(LEGACY_EMPTY_HASH);
  });

  test('Flow Force acts on every base type and none stays straight', () => {
    ['drift', 'waves', 'swirl'].forEach((baseFlow) => {
      const lo = run({ noises: hiddenStack(), baseFlow, force: 0.5, chaos: 0 }, 1);
      const hi = run({ noises: hiddenStack(), baseFlow, force: 2, chaos: 0 }, 1);
      expect(pathSignature(lo), baseFlow).not.toBe(pathSignature(hi));
    });
    const none = run({ noises: hiddenStack(), baseFlow: 'none', angleOffset: 90, chaos: 0, force: 3 }, 1);
    expect(spread(none)).toBeLessThan(1e-9);
  });

  test('Curl with a flat field runs at the angle offset regardless of force', () => {
    [1, 3.4].forEach((force) => {
      const paths = run({ flowMode: 'curl', noises: hiddenStack(), baseFlow: 'none', angleOffset: 90, chaos: 0, force }, 1);
      const a = stepAngles(paths);
      expect(a.length).toBeGreaterThan(50);
      a.forEach((t) => expect(Math.abs(t - Math.PI / 2)).toBeLessThan(1e-9));
    });
  });

  test('Curl with a smooth base field has a varying direction', () => {
    const paths = run({ flowMode: 'curl', noises: hiddenStack(), baseFlow: 'drift', chaos: 0, force: 1 }, 1);
    expect(spread(paths)).toBeGreaterThan(0.05);
  });
});
