/**
 * Noise stack sampler parity harness (consolidation study 5.6).
 *
 * The shared `NoiseRack.createStackSampler` replaced the per-layer loop that
 * every noise-rack consumer hand-copied. That move is a pure refactor, so each
 * consumer must draw exactly what it drew before. The fixture
 * (tests/fixtures/noise-stack-sampler-signatures.json) holds one geometry
 * signature per case, recorded on the commit BEFORE any consumer moved.
 *
 * Cases per type: the factory Default, every bundled preset, and two synthetic
 * multi-layer stacks (rotation, shift, zoom, octaves, tiling, a disabled layer,
 * and every blend mode) laid over the factory params.
 *
 * PER ARCHITECTURE (the tests/helpers/golden-values.js pattern). V8's Math
 * rounds the last ULP differently on arm64 and x86_64. Most cases agree at 4
 * decimals, but long integrations do not (Flowfield's whirlpool preset drifts
 * past 4 decimals), so the fixture keeps one section per architecture. Both
 * sections were recorded on the pre-refactor commit 64f70bdc; the x64 one in
 * a linux/amd64 node:24 container. Signatures hold on Node 24 only.
 *
 * Refresh only for a deliberate look change (this architecture's section):
 *   NOISE_STACK_UPDATE=1 npm run test:vitest -- run <parity test file>
 * Exact (full-precision) local check, not committed:
 *   NOISE_STACK_EXACT=1 NOISE_STACK_FIXTURE=/abs/path.json [NOISE_STACK_UPDATE=1] npm run test:vitest -- run <file>
 */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const FIXED_SEED = 4242;
const EXACT = process.env.NOISE_STACK_EXACT === '1';
const UPDATE = process.env.NOISE_STACK_UPDATE === '1';
const FIXTURE = process.env.NOISE_STACK_FIXTURE
  || path.join(__dirname, '..', 'fixtures', 'noise-stack-sampler-signatures.json');

const ARCH = process.arch === 'arm64' ? 'arm64' : 'x64';

const fmt = (n) => (EXACT ? String(n) : Number(n).toFixed(4));

const signature = (paths) => {
  const h = crypto.createHash('sha256');
  let count = 0;
  let points = 0;
  (paths || []).forEach((p) => {
    count += 1;
    const meta = p && p.meta;
    if (meta && meta.kind === 'circle') {
      h.update(`c${fmt(meta.cx ?? meta.x)},${fmt(meta.cy ?? meta.y)},${fmt(meta.r ?? meta.rx)};`);
      return;
    }
    (Array.isArray(p) ? p : []).forEach((pt) => {
      points += 1;
      h.update(`${fmt(pt.x)},${fmt(pt.y)} `);
    });
    h.update(';');
  });
  return `${count}/${points}/${h.digest('hex').slice(0, 16)}`;
};

const valueSignature = (values) => {
  const h = crypto.createHash('sha256');
  values.forEach((v) => h.update(`${v === null || v === undefined ? 'n' : fmt(v)} `));
  return `${values.length}/${h.digest('hex').slice(0, 16)}`;
};

// Every blend mode, rotation, shift, zoom, octaves, a disabled layer.
const STACK_A = [
  { enabled: true, type: 'simplex', blend: 'add', amplitude: 1.2, zoom: 0.02, freq: 1.3, angle: 30, shiftX: 12, shiftY: -5 },
  { enabled: true, type: 'fbm', blend: 'multiply', amplitude: 0.7, zoom: 0.015, angle: -45, shiftY: -7, octaves: 3, gain: 0.6, lacunarity: 2.2 },
  { enabled: false, type: 'billow', blend: 'add', amplitude: 5, zoom: 0.05 },
  { enabled: true, type: 'cellular', blend: 'hatch-dark', amplitude: 0.8, zoom: 0.03, cellularJitter: 0.7 },
];
// Tiling, polygons, first-layer non-add blend, remaining blend modes.
const STACK_B = [
  { enabled: true, type: 'ridged', blend: 'subtract', amplitude: 0.9, zoom: 0.01, octaves: 2 },
  { enabled: true, type: 'polygon', blend: 'max', amplitude: 0.6, zoom: 0.02, tileMode: 'brick', tilePadding: 0.1, polygonSides: 5 },
  { enabled: true, type: 'value', blend: 'subtract', amplitude: 0.5, zoom: 0.04, angle: 15 },
  { enabled: true, type: 'perlin', blend: 'min', amplitude: 0.4, zoom: 0.025, shiftX: 3 },
  { enabled: true, type: 'stripes', blend: 'hatch-light', amplitude: 0.3, zoom: 0.05, angle: 60 },
];
const SYNTHETIC = { stackA: STACK_A, stackB: STACK_B };

// type -> the param keys that hold a rack stack.
const STACK_KEYS = {
  petalisDesigner: ['driftNoises', 'centerFilamentNoises'],
};

// type -> params that switch the noise stack on (the factory leaves it unused), so the synthetic
// stacks also run with the stack live. Cases: <type>:<stack>:gated.
const STACK_GATES = {
  phylla: { noiseInf: 5 },
  cellMosaic: { sizeField: 'noise' },
  scaleTess: { erosion: 0.6, erosionNoise: 1 },
  truchet: { placement: 'noise' },
  petalisDesigner: { driftStrength: 0.8, centerType: 'filament' },
};

const clone = (v) => JSON.parse(JSON.stringify(v));

const createParity = (V) => {
  const render = (type, presetParams, stack) => {
    const engine = new V.VectorEngine();
    // Horizon is a hidden legacy type with no ALGO_DEFAULTS entry: run it on a Terrain layer.
    const addType = type === 'horizon' ? 'terrain' : type;
    const id = engine.addLayer(addType);
    const layer = engine.getLayerById(id);
    if (type === 'horizon') layer.type = 'horizon';
    layer.params.seed = FIXED_SEED;
    if (presetParams) Object.assign(layer.params, clone(presetParams));
    if (stack) (STACK_KEYS[type] || ['noises']).forEach((key) => { layer.params[key] = clone(stack); });
    engine.generate(id);
    return signature(layer.paths);
  };

  const cases = (type) => {
    const out = [{ key: `${type}:factory`, run: () => render(type, null, null) }];
    (V.PRESETS || [])
      .filter((p) => p.preset_system === type && p.params && !/-default$/.test(p.id))
      .forEach((p) => out.push({ key: `${type}:${p.id}`, run: () => render(type, p.params, null) }));
    Object.entries(SYNTHETIC).forEach(([name, stack]) => {
      out.push({ key: `${type}:${name}`, run: () => render(type, null, stack) });
      if (STACK_GATES[type]) out.push({ key: `${type}:${name}:gated`, run: () => render(type, STACK_GATES[type], stack) });
    });
    return out;
  };

  // ImageNoiseField has no layer type of its own (Halftone reads it with an image): sample it directly.
  const imageNoiseFieldCases = () => Object.entries(SYNTHETIC).map(([name, stack]) => ({
    key: `imageNoiseField:${name}`,
    run: () => {
      const noise = new V.SimpleNoise(FIXED_SEED);
      const field = V.ImageNoiseField.create({ noises: clone(stack), seed: FIXED_SEED }, noise, { width: 200, height: 150 });
      const values = [];
      for (let y = 0; y <= 150; y += 10) {
        for (let x = 0; x <= 200; x += 10) {
          values.push(field.combined(x, y));
          for (let i = 1; i <= field.count; i += 1) {
            const ch = field.channel(i);
            values.push(ch ? ch(x, y) : null);
          }
        }
      }
      return valueSignature(values);
    },
  }));

  return { cases, imageNoiseFieldCases };
};

const readDoc = () => (fs.existsSync(FIXTURE) ? JSON.parse(fs.readFileSync(FIXTURE, 'utf8')) : {});
const readFixture = () => readDoc()[ARCH] || {};

// Records into the fixture (update mode) or returns the mismatches against it.
const checkCases = (cases) => {
  const fixture = readFixture();
  const actual = {};
  cases.forEach(({ key, run }) => { actual[key] = run(); });
  if (UPDATE) {
    const doc = readDoc();
    const merged = { ...(doc[ARCH] || {}), ...actual };
    const sorted = {};
    Object.keys(merged).sort().forEach((k) => { sorted[k] = merged[k]; });
    doc[ARCH] = sorted;
    fs.writeFileSync(FIXTURE, `${JSON.stringify(doc, null, 2)}\n`);
    return { mismatches: [], missing: [], actual };
  }
  const mismatches = Object.keys(actual)
    .filter((key) => fixture[key] !== undefined && actual[key] !== fixture[key])
    .map((key) => `${key}: expected ${fixture[key]}, got ${actual[key]}`);
  const missing = Object.keys(actual).filter((key) => fixture[key] === undefined);
  return { mismatches, missing, actual };
};

module.exports = { ARCH, createParity, checkCases, signature, STACK_A, STACK_B, FIXED_SEED };
