const { loadVecturaRuntime } = require('../helpers/load-vectura-runtime');
const { pathSignature } = require('../helpers/path-signature');

const clone = (v) => JSON.parse(JSON.stringify(v));
const BOUNDS = { width: 320, height: 220, m: 20, dW: 280, dH: 180, truncate: true };
const SEEDS = [1, 777, 4242];
const LEGACY_EMPTY_HASH = '5b22d31d14d57016ab41d7ea3f131ddb8c5bb5d2472335c1518a6a6ae411ba99';

// Signatures captured from the pre-change flowfield (active-noise output must never move).
// Captured on x64 (hosted CI). arm64 V8 rounds trig differently in the vortex/curl presets,
// so ARM64_HASHES pins those few keys for arm64 only; every x64 value stays exact.
const X64_HASHES = {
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
const ARM64_HASHES = {
  "flowfield-storm-cell@777": "69660a5e325847518ed50f2af4429f776ae5534cbbff6056ec83d83761c5185c",
  "flowfield-storm-cell@4242": "12bf7325ad8503ff6501cb9a7ee79158a47ba695bcc2bc3d39450607a928f412",
  "flowfield-whirlpool@4242": "5fa81651f744f5ab5dfc0ad9d6b52bc558f8deb7934a20fc1db7301b16225c0a"
};
const ACTIVE_NOISE_HASHES = process.arch === 'arm64' ? { ...X64_HASHES, ...ARM64_HASHES } : X64_HASHES;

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

  const sig = (params, seed = 1) => pathSignature(run(params, seed));
  const withNoise = (over = {}) => {
    const noises = clone(V.ALGO_DEFAULTS.flowfield.noises);
    Object.assign(noises[0], over);
    return noises;
  };

  test('legacy params (no baseFlow) mean None: ALGO_DEFAULTS carries none, a new layer gets drift', () => {
    expect(V.ALGO_DEFAULTS.flowfield.baseFlow).toBe('none');
    const fresh = V.factoryParams('flowfield');
    expect(fresh.baseFlow).toBe('drift');
    expect(fresh.baseFlowWeight).toBe(1);
    const raw = clone(V.ALGO_DEFAULTS.flowfield);
    delete raw.baseFlow; delete raw.baseFlowWeight; delete raw.baseFlowScale;
    const a = V.Algorithms.flowfield.generate({ ...raw, density: 300, maxSteps: 60, seed: 1 }, new V.SeededRNG(1), new V.SimpleNoise(1), BOUNDS);
    expect(pathSignature(a)).toBe(ACTIVE_NOISE_HASHES['flowfield-default@1']);
  });

  test('a v1.5.44-style saved document loads and renders bit-identically', () => {
    const presets = V.PresetLibraries.flowfield || [];
    presets.forEach((preset) => {
      SEEDS.forEach((seed) => {
        const params = { ...clone(V.ALGO_DEFAULTS.flowfield), density: 300, maxSteps: 60, ...clone(preset.params || {}), seed };
        delete params.baseFlow; delete params.baseFlowWeight; delete params.baseFlowScale;
        const engine = new V.VectorEngine();
        engine.importState({ formatVersion: 2, layers: [{ id: 'L1', type: 'flowfield', name: 'Flow', params }] });
        const layer = engine.getLayerById('L1');
        expect(layer.params.baseFlow === undefined || layer.params.baseFlow === 'none').toBe(true);
        const paths = V.Algorithms.flowfield.generate(layer.params, new V.SeededRNG(seed), new V.SimpleNoise(seed), BOUNDS);
        expect(pathSignature(paths), `${preset.id}@${seed}`).toBe(ACTIVE_NOISE_HASHES[`${preset.id}@${seed}`]);
      });
    });
  });

  test('a saved document with an empty noise stack keeps its old built-in simplex look', () => {
    const params = { ...clone(V.ALGO_DEFAULTS.flowfield), density: 300, maxSteps: 60, seed: 4242, flowMode: 'angle', noises: [], force: 1.7, angleOffset: 30, chaos: 0.2 };
    delete params.baseFlow; delete params.baseFlowWeight; delete params.baseFlowScale;
    const engine = new V.VectorEngine();
    engine.importState({ formatVersion: 2, layers: [{ id: 'L1', type: 'flowfield', name: 'Flow', params }] });
    const layer = engine.getLayerById('L1');
    const paths = V.Algorithms.flowfield.generate(layer.params, new V.SeededRNG(4242), new V.SimpleNoise(4242), BOUNDS);
    expect(pathSignature(paths)).toBe(LEGACY_EMPTY_HASH);
  });

  test('base flow is always on: hiding noise changes a new default layer', () => {
    const fresh = V.factoryParams('flowfield');
    const hidden = clone(fresh.noises); hidden.forEach((n) => { n.enabled = false; });
    expect(sig({ ...fresh })).not.toBe(sig({ ...fresh, noises: hidden }));
    expect(sig({ ...fresh, noises: [] })).toBe(sig({ ...fresh, noises: hidden }));
  });

  test('field weight 0 on the noise leaves exactly the base-only output', () => {
    ['drift', 'waves', 'swirl'].forEach((baseFlow) => {
      const base = { baseFlow, chaos: 0, force: 1 };
      const baseOnly = sig({ ...base, noises: [] });
      expect(sig({ ...base, noises: withNoise({ amplitude: 0 }) }), baseFlow).toBe(baseOnly);
      expect(sig({ ...base, noises: withNoise({ amplitude: 1 }) }), baseFlow).not.toBe(baseOnly);
    });
  });

  test('each base type changes the output while noise is active', () => {
    const sigs = ['none', 'drift', 'waves', 'swirl'].map((baseFlow) => sig({ baseFlow, noises: withNoise() }));
    expect(new Set(sigs).size).toBe(4);
  });

  test('baseFlowWeight scales the base contribution and weight 0 equals None', () => {
    const n = withNoise();
    expect(sig({ baseFlow: 'waves', baseFlowWeight: 0, noises: n })).toBe(sig({ baseFlow: 'none', noises: n }));
    expect(sig({ baseFlow: 'waves', baseFlowWeight: 2, noises: n })).not.toBe(sig({ baseFlow: 'waves', baseFlowWeight: 1, noises: n }));
  });

  test('drift is distinct from the default Noise 01 simplex', () => {
    expect(sig({ baseFlow: 'drift', noises: [] })).not.toBe(sig({ baseFlow: 'none', noises: V.ALGO_DEFAULTS.flowfield.noises }));
  });

  test('None with no active noise runs straight at the angle offset', () => {
    const none = run({ noises: hiddenStack(), baseFlow: 'none', angleOffset: 90, chaos: 0, force: 3 }, 1);
    expect(spread(none)).toBeLessThan(1e-9);
  });

  test('an all-hidden stack flows with the base field instead of running straight', () => {
    const paths = run({ flowMode: 'angle', noises: hiddenStack(), baseFlow: 'drift', angleOffset: 90, chaos: 0, force: 1 }, 1);
    expect(paths.length).toBeGreaterThan(20);
    expect(spread(paths)).toBeGreaterThan(0.05);
  });

  test('Flow Force acts on every base type', () => {
    ['drift', 'waves', 'swirl'].forEach((baseFlow) => {
      const lo = run({ noises: hiddenStack(), baseFlow, force: 0.5, chaos: 0 }, 1);
      const hi = run({ noises: hiddenStack(), baseFlow, force: 2, chaos: 0 }, 1);
      expect(pathSignature(lo), baseFlow).not.toBe(pathSignature(hi));
    });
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
