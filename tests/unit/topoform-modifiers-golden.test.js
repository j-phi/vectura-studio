/**
 * Golden: Topoform output must not change when the mesh modifier stack is empty, absent, or fully
 * disabled. Signatures were captured from the pre-wiring Topoform (commit b449c26f). Regenerate only with
 * UPDATE_GOLDEN=1 and only when Topoform output changes on purpose.
 */
const fs = require('fs');
const path = require('path');
const { loadVecturaRuntime } = require('../helpers/load-vectura-runtime');
const { pathSignature } = require('../helpers/path-signature');

const FIXTURE = path.join(__dirname, '..', 'fixtures', 'topoform-modifiers-golden.json');
const torusPreset = JSON.parse(
  fs.readFileSync(path.join(__dirname, '..', '..', 'user-presets', 'topoform', 'torus-contours.vectura'), 'utf8'),
).layers[0].params;

const base = { primitiveScaleX: 60, primitiveScaleY: 60, primitiveScaleZ: 60, primitiveDetail: 14, lineCount: 12 };
const CONFIGS = {
  sphereContoursDefault: { sourceMode: 'sphere' },
  torusContoursPreset: { ...torusPreset, primitiveDetail: 24 },
  torusWireframe: { ...base, sourceMode: 'torus', renderMode: 'wireframe' },
  cubeTriangleMesh: { ...base, sourceMode: 'cube', renderMode: 'triangleMesh' },
  capsuleHiddenRemove: { ...base, sourceMode: 'capsule', renderMode: 'wireframe', hiddenLineMode: 'remove' },
  cylinderCurves: { ...base, sourceMode: 'cylinder', curves: true, contourSmoothing: 30 },
  sphereHatching: { ...base, sourceMode: 'sphere', sceneLighting: true, hatchEnable: true, hatchSpacing: 8 },
};

describe('Topoform modifier-stack golden', () => {
  let runtime;
  beforeAll(async () => { runtime = await loadVecturaRuntime(); });
  afterAll(() => runtime.cleanup());

  const run = (params) => {
    const { AlgorithmRegistry, SeededRNG, SimpleNoise } = runtime.window.Vectura;
    return AlgorithmRegistry.topoform.generate({ ...params }, new SeededRNG(0), new SimpleNoise(0), { width: 400, height: 400 });
  };
  const bake = (params) => runtime.window.Vectura.AlgorithmRegistry.topoform.bakeMesh({ ...params });
  const sigs = (extra = {}) => {
    const out = {};
    Object.keys(CONFIGS).forEach((k) => { out[k] = pathSignature(run({ ...CONFIGS[k], ...extra })); });
    out.bakeTorus = pathSignature([[...bake({ ...base, sourceMode: 'torus', ...extra }).vertices.map((v) => ({ x: v.x, y: v.y, z: v.z }))]]);
    return out;
  };

  test('fixture matches current output', () => {
    const current = sigs();
    if (process.env.UPDATE_GOLDEN === '1') fs.writeFileSync(FIXTURE, `${JSON.stringify(current, null, 2)}\n`);
    expect(current).toEqual(JSON.parse(fs.readFileSync(FIXTURE, 'utf8')));
  });
  test('empty stack is identical', () => {
    expect(sigs({ meshModifiers: [] })).toEqual(JSON.parse(fs.readFileSync(FIXTURE, 'utf8')));
  });
  test('only-disabled stack is identical', () => {
    const stack = [
      { id: 'a', type: 'displace', enabled: false, amount: 9 },
      { id: 'b', type: 'twist', enabled: false, amount: 40 },
    ];
    expect(sigs({ meshModifiers: stack })).toEqual(JSON.parse(fs.readFileSync(FIXTURE, 'utf8')));
  });
});
