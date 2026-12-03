const fs = require('fs');
const path = require('path');
const { loadVecturaRuntime } = require('../helpers/load-vectura-runtime');
const { pathSignature } = require('../helpers/path-signature');

const clone = (v) => JSON.parse(JSON.stringify(v));
const BOUNDS = { width: 320, height: 220, m: 20, dW: 280, dH: 180, truncate: true };
const PRESET_DIR = path.join(__dirname, '..', '..', 'user-presets', 'moire');

// Signatures taken on v1.5.69 code (before the tunnel mode existed), seed 4242.
const GOLDEN = {
  __defaults: '8c1021d13051db7f3db3a6d58fbd9519942705f261a2834313ef1e131a310ec8',
  'moire-ripple-rings': '6d81a3ecff2d57b5fa427a748682994fd37dc0502010bbfbf4395ebd30a41cdb',
  'moire-silk-curtain': '989316e05ebcb7133f9a6a924571bad377cb6eaa9a946c604d19c8657b94e77f',
  'moire-triple-weave': '014cd01b50d31d4ea1e0c33a73e40d5264a26a96a74dc68b0ffb772cb6668c8e',
};

describe('moire perspective tunnel mode', () => {
  let rt;
  let V;
  beforeAll(async () => {
    rt = await loadVecturaRuntime();
    V = rt.window.Vectura;
    V.SETTINGS.pens = [{ id: 'p1' }, { id: 'p2' }, { id: 'p3' }, { id: 'p4' }];
  });
  afterAll(() => rt.cleanup());

  const run = (p) => V.AlgorithmRegistry.moire.generate({ ...p, seed: 4242 }, new V.SeededRNG(4242), new V.SimpleNoise(4242), BOUNDS);
  const presetExtra = (n) => (n === '__defaults' ? {} : JSON.parse(fs.readFileSync(path.join(PRESET_DIR, `${n}.vectura`), 'utf8')).layers[0].params);
  const tunnel = (ov = {}) => run({ ...clone(V.ALGO_DEFAULTS.moire), moireMode: 'tunnel', ...ov });
  const walls = (paths) => paths.filter((q) => q.meta.kind === 'wall');

  describe('curtain output is byte-identical', () => {
    test.each(Object.keys(GOLDEN))('%s matches the pre-tunnel golden signature', (n) => {
      expect(pathSignature(run({ ...clone(V.ALGO_DEFAULTS.moire), ...presetExtra(n) }))).toBe(GOLDEN[n]);
    });
    test.each(Object.keys(GOLDEN))('%s with every tunnel param set (mode curtain) is identical', (n) => {
      const off = { moireMode: 'curtain', tunnelSlices: 30, tunnelWarp: 80, tunnelMisregister: 5, tunnelHatch: 'depth', tunnelSpacing: 1 };
      expect(pathSignature(run({ ...clone(V.ALGO_DEFAULTS.moire), ...presetExtra(n), ...off }))).toBe(GOLDEN[n]);
    });
    test('the tunnel mode ships off', () => {
      expect(V.ALGO_DEFAULTS.moire.moireMode).toBe('curtain');
    });
  });

  test('builds wall hatching and slice frames, all finite and on the page', () => {
    const paths = tunnel();
    expect(walls(paths).length).toBeGreaterThan(100);
    expect(paths.filter((q) => q.meta.kind === 'slice').length).toBe(15);
    paths.forEach((q) => q.forEach((pt) => {
      expect(Number.isFinite(pt.x) && Number.isFinite(pt.y)).toBe(true);
      expect(pt.x).toBeGreaterThanOrEqual(19.99);
      expect(pt.x).toBeLessThanOrEqual(300.01);
      expect(pt.y).toBeGreaterThanOrEqual(19.99);
      expect(pt.y).toBeLessThanOrEqual(200.01);
    }));
  });

  test('each of the four walls gets its own pen and hatch angle', () => {
    const w = walls(tunnel({ tunnelMisregister: 0 }));
    const pens = new Set();
    const angles = new Set();
    for (let k = 0; k < 4; k++) {
      const set = w.filter((q) => q.meta.wall === k);
      expect(set.length).toBeGreaterThan(10);
      pens.add(set[0].meta.penId);
      const long = set.find((q) => Math.hypot(q[1].x - q[0].x, q[1].y - q[0].y) > 8);
      angles.add(Math.round((Math.atan2(long[1].y - long[0].y, long[1].x - long[0].x) * 180 / Math.PI + 360) % 180));
    }
    expect(pens.size).toBe(4);
    expect(angles.size).toBe(4);
  });

  test('misregistration nudges the walls and zero removes it', () => {
    expect(pathSignature(tunnel({ tunnelMisregister: 0 }))).not.toBe(pathSignature(tunnel({ tunnelMisregister: 2 })));
    expect(pathSignature(tunnel({ tunnelMisregister: 2 }))).toBe(pathSignature(tunnel({ tunnelMisregister: 2 })));
  });

  test('warp bends the far end away from the straight tunnel', () => {
    expect(pathSignature(tunnel({ tunnelWarp: 0 }))).not.toBe(pathSignature(tunnel({ tunnelWarp: 60 })));
    const slice = (ov, k) => tunnel(ov).find((q) => q.meta.kind === 'slice' && q.meta.slice === k);
    const far = slice({ tunnelWarp: 60, tunnelWarpAngle: 0 }, 14);
    const farStraight = slice({ tunnelWarp: 0 }, 14);
    expect(Math.abs(far[0].x - farStraight[0].x)).toBeGreaterThan(20);
  });

  test('converging hatch style draws rays toward the vanishing point', () => {
    const w = walls(tunnel({ tunnelHatch: 'depth', tunnelMisregister: 0 }));
    expect(w.length).toBeGreaterThan(50);
  });

  test('budget widens spacing, keeps paths and names the slider', () => {
    const paths = tunnel({ tunnelSpacing: 0.4, tunnelSlices: 40 });
    expect(paths.length).toBeGreaterThan(100);
    expect(paths.length).toBeLessThanOrEqual(V.MoireMath.MAX_TUNNEL_LINES + 60);
    expect(paths.notice.control).toBe('tunnelSpacing');
    expect(paths.notice.message).toMatch(/Hatch Spacing/);
  });

  test('controls: curtain controls hide in tunnel mode and the noise list stays last', () => {
    const defs = V.UI.CONTROL_DEFS.moire;
    expect(defs[defs.length - 1].type).toBe('noiseList');
    const spacing = defs.find((d) => d.id === 'spacing');
    expect(spacing.showIf({ moireMode: 'tunnel' })).toBe(false);
    expect(spacing.showIf({ moireMode: 'curtain' })).not.toBe(false);
    expect(defs.find((d) => d.id === 'tunnelSlices').showIf({ moireMode: 'curtain' })).toBe(false);
    defs.forEach((d) => { if (d.id && d.id !== 'preset') expect(V.ALGO_DEFAULTS.moire, d.id).toHaveProperty(d.id); });
  });
});
