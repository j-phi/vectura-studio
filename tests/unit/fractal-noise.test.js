/**
 * Fractal noise type (`fbm`), format v4.
 *
 * Before v4 the "Fractal" type drew exactly like Simplex (evaluate had no fbm case; sampleScalar
 * looped octaves for every type; the algorithms that call rack.evaluate directly ignored Octaves,
 * Lacunarity and Gain). It is now a real fractal sum owned by `evaluate`, so every consumer of the
 * rack gets it, and saved documents / presets from before v4 are rewritten to Simplex on load so
 * they keep drawing as they always did.
 */
const { loadVecturaRuntime } = require('../helpers/load-vectura-runtime');
const { pathSignature } = require('../helpers/path-signature');

const clone = (v) => JSON.parse(JSON.stringify(v));

// Hashes per consumer recorded by running the UNMODIFIED v1.5.48 code (s1/s4: Simplex at 1 and 4 octaves,
// f4: the old 'fbm' at 4 octaves, which equals s4). Simplex must keep s1/s4, and a pre-v4 'fbm' layer must
// reproduce f4 after migration.
const GOLDEN = {"flowfield": {"s1": "dc6856ea1507af088ef39abebeef71f30c2f94327966570e03c7c86bc28c58b6", "s4": "71a552b131c86766ad18f30ba57de4ab964d844e2ce0d282a64a8c3b1404031c", "f4": "71a552b131c86766ad18f30ba57de4ab964d844e2ce0d282a64a8c3b1404031c"}, "wavetable": {"s1": "9279a01a69cad2e199f48e15e592a5037e95aa8567ce6b7ac907b2037a99a139", "s4": "9279a01a69cad2e199f48e15e592a5037e95aa8567ce6b7ac907b2037a99a139", "f4": "9279a01a69cad2e199f48e15e592a5037e95aa8567ce6b7ac907b2037a99a139"}, "rings": {"s1": "d387933f579e727bd6b0addac412a28b92a5acc85945420573db85f141bdc9bf", "s4": "d387933f579e727bd6b0addac412a28b92a5acc85945420573db85f141bdc9bf", "f4": "d387933f579e727bd6b0addac412a28b92a5acc85945420573db85f141bdc9bf"}, "topo": {"s1": "8bf2a2087100702c9b9b82575dacddd6d06590b3762077fa3ee4fc808d9579ae", "s4": "8bf2a2087100702c9b9b82575dacddd6d06590b3762077fa3ee4fc808d9579ae", "f4": "8bf2a2087100702c9b9b82575dacddd6d06590b3762077fa3ee4fc808d9579ae"}, "rainfall": {"s1": "8040b75a62c84933bdd6bfa037e5925f23f9025303af7d47be1554ec8517a67d", "s4": "8040b75a62c84933bdd6bfa037e5925f23f9025303af7d47be1554ec8517a67d", "f4": "8040b75a62c84933bdd6bfa037e5925f23f9025303af7d47be1554ec8517a67d"}, "spiral": {"s1": "2eafdd379fe2a56077425f99a4513fce8aae2b2b1a67b441528cd60703d28c95", "s4": "2eafdd379fe2a56077425f99a4513fce8aae2b2b1a67b441528cd60703d28c95", "f4": "2eafdd379fe2a56077425f99a4513fce8aae2b2b1a67b441528cd60703d28c95"}, "grid": {"s1": "d7bef2f4384f6cb15146cdc543f245bfb64c8b02efcac3ebfd283123bf4d776d", "s4": "960e204525aa3b87c148012e87c92eb8dec279d66afe8018560dc0dd32a91038", "f4": "960e204525aa3b87c148012e87c92eb8dec279d66afe8018560dc0dd32a91038"}, "phylla": {"s1": "12112b88596b73ae9cef890d2c7c67d4d3a752aa63dbbd6592e4c31b80db94c6", "s4": "ef4d4bdd0d29010d17bf1d919ab6b008447a0a5e11080410b515926021dde555", "f4": "ef4d4bdd0d29010d17bf1d919ab6b008447a0a5e11080410b515926021dde555"}, "terrain": {"s1": "dfc943945c9d2753eae043457830dd154e8593d3b5cb5e1056e1c644f1986ee3", "s4": "dfc943945c9d2753eae043457830dd154e8593d3b5cb5e1056e1c644f1986ee3", "f4": "dfc943945c9d2753eae043457830dd154e8593d3b5cb5e1056e1c644f1986ee3"}, "horizon": {"s1": "d6cb91361558dbe4d152682cf98fd33271ed0450cbb2f7c5261ec76812a1f3c0", "s4": "d6cb91361558dbe4d152682cf98fd33271ed0450cbb2f7c5261ec76812a1f3c0", "f4": "d6cb91361558dbe4d152682cf98fd33271ed0450cbb2f7c5261ec76812a1f3c0"}, "svgDistort": {"s1": "70d9147c3c95adaf0832d3d809ba926a70311e42b67960fbd57f53f8c4aa8206", "s4": "9836d921231da2d66c1ce305598d8a7b965cbd7c5cad89b7fb5b83b2d2a4f143", "f4": "9836d921231da2d66c1ce305598d8a7b965cbd7c5cad89b7fb5b83b2d2a4f143"}, "rasterPlane": {"s1": "ac5eaa8583db364809c3d77b19e47c5beb679cbf4fb6d3ef5a0f30712b847263", "s4": "4dd12bbb6e135feb279d0bed1e160f40c7117af697d3fe3e106ab98e47185109", "f4": "4dd12bbb6e135feb279d0bed1e160f40c7117af697d3fe3e106ab98e47185109"}};

const OV = {
  flowfield: { density: 80, maxSteps: 30 },
  wavetable: { lines: 20 },
  rings: { rings: 14 },
  topo: { resolution: 60, levels: 12 },
  rainfall: { count: 80, traceLength: 60, traceStep: 4, noiseApply: 'both' },
  spiral: { loops: 8, res: 40 },
  grid: { rows: 12, cols: 12 },
  phylla: { count: 200, noiseInf: 12, shapeType: 'polygon' },
  terrain: {},
  horizon: { terrainNoiseEnabled: true },
  svgDistort: {
    importedGroups: [{ paths: [[{ x: 10, y: 10 }, { x: 90, y: 10 }, { x: 90, y: 70 }, { x: 10, y: 70 }]], isClosed: true }],
    fillMode: 'hatch', fillDensity: 64 / 6, showOutlines: true, autoFit: false, scale: 1, offsetX: 0, offsetY: 0,
  },
  rasterPlane: { sampleDetail: 20, rows: 8, columns: 8, barRows: 4, barColumns: 4 },
};
const CONSUMERS = Object.keys(OV);
const GOLDEN_COMPARABLE = new Set(Object.keys(GOLDEN));

const layer = (type, octaves, extra = {}) => ({
  id: 'n1', enabled: true, type, blend: 'add', amplitude: 8, zoom: 0.02, freq: 1, angle: 0, shiftX: 0, shiftY: 0,
  tileMode: 'off', tilePadding: 0, patternScale: 1, warpStrength: 1, cellularScale: 1, cellularJitter: 1, stepsCount: 5,
  seed: 0, octaves, lacunarity: 2, gain: 0.5, noiseStyle: 'linear', noiseThreshold: 0, imageWidth: 1, imageHeight: 1,
  microFreq: 0, imageInvertColor: false, imageInvertOpacity: false, imageId: '', imageName: '', imagePreview: '',
  imageAlgo: 'luma', imageEffects: [], polygonZoomReference: 0.02, polygonRadius: 2, polygonSides: 6, polygonRotation: 0,
  polygonOutline: 0, polygonEdgeRadius: 0, ...extra,
});

describe('Fractal noise type', () => {
  let runtime; let V; let A;
  const bounds = { width: 320, height: 220, m: 20, dW: 280, dH: 180, truncate: true };

  beforeAll(async () => {
    runtime = await loadVecturaRuntime();
    V = runtime.window.Vectura;
    A = V.Algorithms || V.AlgorithmRegistry;
  });
  afterAll(() => runtime.cleanup());

  const gen = (t, noises, extra = {}) => {
    const p = {
      ...clone(V.ALGO_DEFAULTS[t] || {}), ...clone(OV[t]), ...extra,
      seed: 4242, posX: 0, posY: 0, scaleX: 1, scaleY: 1, rotation: 0, smoothing: 0, simplify: 0,
      noises: clone(noises),
    };
    return pathSignature(A[t].generate(p, new V.SeededRNG(4242), new V.SimpleNoise(4242), bounds) || []);
  };

  describe('evaluator', () => {
    const rack = () => V.NoiseRack.createEvaluator({ noise: new V.SimpleNoise(7), seed: 7 });
    const grid = (fn) => { const out = []; for (let i = 0; i < 24; i++) out.push(fn(i * 3.1, (i % 5) * 7.7)); return out; };

    test('evaluate has its own fbm case: fbm differs from simplex and responds to octaves', () => {
      const r = rack();
      const at = (type, octaves) => grid((x, y) => r.evaluate(x * 0.05, y * 0.05, layer(type, octaves)));
      expect(at('fbm', 4)).not.toEqual(at('simplex', 4));
      expect(at('fbm', 1)).not.toEqual(at('simplex', 1));
      expect(at('fbm', 1)).not.toEqual(at('fbm', 4));
      expect(at('fbm', 4)).not.toEqual(at('fbm', 6));
    });

    test('lacunarity and gain change evaluate output', () => {
      const r = rack();
      const at = (extra) => grid((x, y) => r.evaluate(x * 0.05, y * 0.05, layer('fbm', 4, extra)));
      expect(at({ lacunarity: 3 })).not.toEqual(at({ lacunarity: 2 }));
      expect(at({ gain: 0.8 })).not.toEqual(at({ gain: 0.3 }));
    });

    test('sampleScalar applies fbm octaves exactly once (equals one evaluate at the transformed point)', () => {
      const r = rack();
      const def = layer('fbm', 5, { zoom: 0.03, freq: 1.3, angle: 0, shiftX: 0.2, shiftY: -0.1 });
      const x = 41.5; const y = 12.25;
      const viaScalar = r.sampleScalar(x, y, def);
      const viaEval = r.evaluate(x * 0.03 * 1.3 + 0.2, y * 0.03 * 1.3 - 0.1, def);
      expect(viaScalar).toBeCloseTo(viaEval, 12);
    });

    test('non-fbm types keep sampleScalar octave looping (simplex octaves still change output)', () => {
      const r = rack();
      const at = (o) => grid((x, y) => r.sampleScalar(x, y, layer('simplex', o, { zoom: 0.03 })));
      expect(at(1)).not.toEqual(at(4));
    });

    test('output stays in [-1, 1] and is smooth (no step between close samples)', () => {
      const r = rack();
      let prev = null; let worst = 0;
      for (let i = 0; i < 800; i++) {
        const v = r.sampleScalar(i * 0.4, 30, layer('fbm', 6, { zoom: 0.01 }));
        expect(Math.abs(v)).toBeLessThanOrEqual(1 + 1e-9);
        if (prev !== null) worst = Math.max(worst, Math.abs(v - prev));
        prev = v;
      }
      expect(worst).toBeLessThan(0.2);
    });
  });

  describe('every rack consumer', () => {
    test.each(CONSUMERS)('%s: Fractal differs from Simplex and Octaves change it', (t) => {
      const simplex4 = gen(t, [layer('simplex', 4)]);
      const fbm1 = gen(t, [layer('fbm', 1)]);
      const fbm4 = gen(t, [layer('fbm', 4)]);
      const fbm6 = gen(t, [layer('fbm', 6)]);
      expect(fbm4).not.toBe(simplex4);
      expect(fbm1).not.toBe(fbm4);
      expect(fbm4).not.toBe(fbm6);
    });

    test.each(CONSUMERS)('%s: lacunarity and gain change Fractal output', (t) => {
      const base = gen(t, [layer('fbm', 4)]);
      expect(gen(t, [layer('fbm', 4, { lacunarity: 3 })])).not.toBe(base);
      expect(gen(t, [layer('fbm', 4, { gain: 0.85 })])).not.toBe(base);
    });

    test.each(CONSUMERS.filter((t) => GOLDEN_COMPARABLE.has(t)))('%s: Simplex output is unchanged (recorded before v4)', (t) => {
      expect(gen(t, [layer('simplex', 1)])).toBe(GOLDEN[t].s1);
      expect(gen(t, [layer('simplex', 4)])).toBe(GOLDEN[t].s4);
    });

    test('petalis: modifier noise stacks respond to Fractal and to its Octaves', () => {
      const build = (type, octaves) => ({
        ...clone(V.ALGO_DEFAULTS.petalisDesigner), seed: 4242, count: 40, innerCount: 20, outerCount: 30,
        centerModifiers: [{ id: 'c1', enabled: true, type: 'radialNoise', amount: 2.5, seed: 77, noises: [layer(type, octaves, { zoom: 0.16, amplitude: 1 })] }],
        petalModifiers: [{ id: 'p1', enabled: true, type: 'noise', target: 'both', amount: 1.4, seed: 91, noises: [layer(type, octaves, { zoom: 0.22, amplitude: 1 })] }],
      });
      const run = (type, o) => pathSignature(A.petalisDesigner.generate(build(type, o), new V.SeededRNG(4242), new V.SimpleNoise(4242), bounds) || []);
      expect(run('fbm', 4)).not.toBe(run('simplex', 4));
      expect(run('fbm', 1)).not.toBe(run('fbm', 4));
    });

    test('Noise displace effect: Fractal differs from Simplex and responds to Octaves', () => {
      const E = V.Effects;
      const path = Array.from({ length: 80 }, (_, i) => ({ x: 10 + i * 2, y: 50 + Math.sin(i / 7) * 10 }));
      const run = (type, octaves) => {
        const fx = E.create('noise');
        fx.params = { ...fx.params, noises: [layer(type, octaves, { zoom: 0.05, amplitude: 4 })] };
        const out = E.applyList([path.map((p) => ({ ...p }))], [fx], {
          space: 'local', anchor: { x: 100, y: 50 }, bbox: { minX: 10, minY: 40, maxX: 170, maxY: 60, cx: 90, cy: 50, w: 160, h: 20 },
          R: 80, pageAnchor: { x: 148.5, y: 105 }, resampleMm: 0.5,
        }).paths;
        return pathSignature(out);
      };
      expect(run('fbm', 4)).not.toBe(run('simplex', 4));
      expect(run('fbm', 1)).not.toBe(run('fbm', 5));
    });
  });

  describe('legacy fbm (pre-v4) keeps drawing as Simplex', () => {
    test('migrateLegacyFbm rewrites only fbm noise layers, in nested stacks, leaving every other param', () => {
      const doc = {
        params: { noises: [layer('fbm', 3), layer('ridged', 2)], centerModifiers: [{ type: 'radialNoise', noises: [layer('fbm', 5)] }], note: { type: 'fbm' } },
        effects: [{ type: 'noise', params: { noises: [layer('fbm', 4)] } }],
      };
      const before = clone(doc);
      expect(V.NoiseRack.migrateLegacyFbm(doc)).toBe(3);
      expect(doc.params.noises[0]).toEqual({ ...before.params.noises[0], type: 'simplex' });
      expect(doc.params.noises[1].type).toBe('ridged');
      expect(doc.params.centerModifiers[0].noises[0].type).toBe('simplex');
      expect(doc.effects[0].params.noises[0].type).toBe('simplex');
      expect(doc.params.note.type).toBe('fbm'); // not a noise layer
      expect(doc.params.noises[0].octaves).toBe(3);
    });

    test.each(CONSUMERS.filter((t) => GOLDEN_COMPARABLE.has(t)))('%s: an old fbm layer migrates to the recorded pre-change hash', (t) => {
      const old = { noises: [layer('fbm', 4)] };
      V.NoiseRack.migrateLegacyFbm(old);
      expect(gen(t, old.noises)).toBe(GOLDEN[t].f4);
    });

    const docWith = (formatVersion, type) => ({
      formatVersion,
      layers: [{
        id: 'l1', type: 'wavetable', name: 'W', isGroup: false,
        params: { ...clone(V.ALGO_DEFAULTS.wavetable), seed: 4242, lines: 20, noises: [layer(type, 4)] },
        effects: [],
      }],
      activeLayerId: 'l1',
    });
    const importHash = (state) => {
      const e = new V.VectorEngine();
      e.importState(clone(state));
      const l = e.layers.find((x) => x.id === 'l1');
      return { hash: pathSignature(l.paths), type: l.params.noises[0].type, octaves: l.params.noises[0].octaves, e };
    };

    test('engine: a v3 document with fbm opens as Simplex with the same output and params', () => {
      const old = importHash(docWith(3, 'fbm'));
      const simplex = importHash(docWith(3, 'simplex'));
      expect(old.type).toBe('simplex');
      expect(old.octaves).toBe(4);
      expect(old.hash).toBe(simplex.hash);
    });

    test('engine: a document with no formatVersion (v0) with fbm also opens as Simplex', () => {
      const state = docWith(0, 'fbm'); delete state.formatVersion;
      expect(importHash(state).type).toBe('simplex');
    });

    test('engine: a v4 document keeps Fractal, and re-saving stamps the current format', () => {
      const fresh = importHash(docWith(4, 'fbm'));
      expect(fresh.type).toBe('fbm');
      expect(fresh.hash).not.toBe(importHash(docWith(4, 'simplex')).hash);
      expect(fresh.e.exportState().formatVersion).toBe(V.VECTURA_FORMAT_VERSION);
    });

    test('engine: a v3 document migrates fbm inside layer effects too, without mutating the payload', () => {
      const state = docWith(3, 'simplex');
      state.layers[0].effects = [{ id: 'fx1', type: 'noise', enabled: true, params: { noises: [layer('fbm', 3)], limitExtremes: false } }];
      const frozen = clone(state);
      const e = new V.VectorEngine();
      e.importState(state);
      expect(e.layers[0].effects[0].params.noises[0].type).toBe('simplex');
      expect(state).toEqual(frozen);
    });

    test('presets: stored entries without a formatVersion migrate; v4 entries and the bundled library are left alone', () => {
      const legacy = { id: 'u1', params: { noises: [layer('fbm', 4)] } };
      V.NoiseRack.migrateLegacyPresetEntry(legacy);
      expect(legacy.params.noises[0].type).toBe('simplex');
      expect(legacy.formatVersion).toBe(4);
      const current = { id: 'u2', formatVersion: 4, params: { noises: [layer('fbm', 4)] } };
      V.NoiseRack.migrateLegacyPresetEntry(current);
      expect(current.params.noises[0].type).toBe('fbm');
      // No bundled preset carries a Fractal layer, so the shipped library draws as before.
      expect(JSON.stringify(V.PRESETS || [])).not.toContain('"fbm"');
    });

    test('preset hash: a legacy preset applied to a layer matches the Simplex render', () => {
      const entry = { id: 'u3', params: { noises: [layer('fbm', 4)] } };
      V.NoiseRack.migrateLegacyPresetEntry(entry);
      expect(gen('wavetable', entry.params.noises)).toBe(GOLDEN.wavetable.f4);
    });
  });
});
