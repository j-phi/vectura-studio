/**
 * w4-creative: default-unchanged guard.
 *
 * The creative-depth pass adds many new parameters to the wave 1-3 generators. Every new parameter
 * defaults to today's behaviour, so the factory Default and every bundled preset of those types must
 * draw exactly what they drew before the pass. The fixture holds one geometry signature per factory
 * Default and per bundled preset, recorded on the base commit before any generator changed.
 *
 * Refresh only for a deliberate look change: CREATIVE_GUARD_UPDATE=1 npm run test:vitest -- run <this file>.
 * A NEW preset is added to the fixture automatically on the next update; a missing entry fails here.
 */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { loadVecturaRuntime } = require('../helpers/load-vectura-runtime');

const FIXTURE = path.join(__dirname, '..', 'fixtures', 'creative-params-default-signatures.json');
const UPDATE = process.env.CREATIVE_GUARD_UPDATE === '1';
const FIXED_SEED = 4242;

const TYPES = [
  'aperiodic', 'curveShape', 'truchet', 'cellMosaic', 'conformal', 'diffGrowth', 'isoVoxel', 'lsystem',
  'marbling', 'moire', 'noiseTorus', 'radialRays', 'reactionDiffusion', 'scaleTess', 'squiggleSpiral',
  'stitch', 'waveInterference',
];

const signature = (paths) => {
  const h = crypto.createHash('sha256');
  let count = 0;
  let points = 0;
  (paths || []).forEach((p) => {
    count += 1;
    const meta = p && p.meta;
    if (meta && meta.kind === 'circle') {
      h.update(`c${Number(meta.cx ?? meta.x).toFixed(3)},${Number(meta.cy ?? meta.y).toFixed(3)},${Number(meta.r ?? meta.rx).toFixed(3)};`);
      return;
    }
    (Array.isArray(p) ? p : []).forEach((pt) => {
      points += 1;
      h.update(`${Number(pt.x).toFixed(3)},${Number(pt.y).toFixed(3)} `);
    });
    h.update(';');
  });
  return `${count}/${points}/${h.digest('hex').slice(0, 16)}`;
};

describe('w4-creative: factory Defaults and bundled presets draw exactly as before', () => {
  let rt;
  let V;
  beforeAll(async () => {
    rt = await loadVecturaRuntime();
    V = rt.window.Vectura;
  });
  afterAll(() => rt && rt.cleanup());

  const render = (type, presetParams) => {
    const engine = new V.VectorEngine();
    const id = engine.addLayer(type);
    const layer = engine.getLayerById(id);
    // New layers draw a random seed (src/core/layer.js); pin it so the signature is stable.
    layer.params.seed = FIXED_SEED;
    if (presetParams) Object.assign(layer.params, JSON.parse(JSON.stringify(presetParams)));
    engine.generate(id);
    return signature(layer.paths);
  };

  const cases = () => {
    const out = [];
    TYPES.forEach((type) => {
      out.push({ key: `${type}:factory`, type, params: null });
      (V.PRESETS || [])
        .filter((p) => p.preset_system === type && p.params && !/-default$/.test(p.id))
        .forEach((p) => out.push({ key: `${type}:${p.id}`, type, params: p.params }));
    });
    return out;
  };

  test('every in-scope type has a factory Default and a stable signature', () => {
    const fixture = fs.existsSync(FIXTURE) ? JSON.parse(fs.readFileSync(FIXTURE, 'utf8')) : {};
    const actual = {};
    cases().forEach(({ key, type, params }) => { actual[key] = render(type, params); });
    if (UPDATE) {
      const merged = { ...actual };
      fs.writeFileSync(FIXTURE, `${JSON.stringify(merged, null, 2)}\n`);
      return;
    }
    const mismatches = Object.keys(fixture)
      .filter((key) => actual[key] !== undefined && actual[key] !== fixture[key])
      .map((key) => `${key}: expected ${fixture[key]}, got ${actual[key]}`);
    expect(mismatches).toEqual([]);
    const missing = Object.keys(fixture).filter((key) => actual[key] === undefined);
    expect(missing).toEqual([]);
    TYPES.forEach((type) => expect(fixture[`${type}:factory`]).toBeTruthy());
  }, 600000);
});
