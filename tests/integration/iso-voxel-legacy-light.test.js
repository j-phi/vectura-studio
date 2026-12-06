// isoVoxel: legacy documents stored lightAzimuth as a WORLD azimuth; load converts it to the screen bearing once.
const { loadVecturaRuntime } = require('../helpers/load-vectura-runtime');

const clone = (v) => JSON.parse(JSON.stringify(v));

describe('isoVoxel legacy light azimuth load conversion', () => {
  let rt;
  let V;
  beforeAll(async () => {
    rt = await loadVecturaRuntime();
    V = rt.window.Vectura;
  });
  afterAll(() => rt.cleanup());

  const legacyState = (worldAz) => {
    const engine = new V.VectorEngine();
    engine.layers = [];
    const id = engine.addLayer('isoVoxel');
    const state = clone(engine.exportState());
    const layer = state.layers.find((l) => l.id === id);
    Object.assign(layer.params, { mode: 'radial', gridSize: 8, maxHeight: 8, castShadow: true, hatchMode: 'shared', seed: 5, lightElevation: 25, lightAzimuth: worldAz });
    delete layer.params.lightDirectionSpace;
    return state;
  };
  const centroid = (paths) => {
    let sx = 0; let sy = 0; let n = 0;
    paths.forEach((p) => p.forEach((q) => { sx += q.x; sy += q.y; n++; }));
    return { x: sx / n, y: sy / n };
  };

  test('world 135 (light from screen left) imports as bearing 270; shadow falls right; re-import does not convert again', () => {
    const engine = new V.VectorEngine();
    engine.importState(legacyState(135));
    const layer = engine.layers.find((l) => l.type === 'isoVoxel');
    expect(layer.params.lightDirectionSpace).toBe('screen');
    expect(layer.params.lightAzimuth).toBeCloseTo(270, 1);
    engine.generate(layer.id);
    const shadow = layer.paths.filter((p) => p.meta && p.meta.kind === 'shadow' && p.meta.on === 'ground');
    const body = layer.paths.filter((p) => p.meta && p.meta.kind !== 'shadow');
    expect(shadow.length).toBeGreaterThan(0);
    expect(centroid(shadow).x).toBeGreaterThan(centroid(body).x);

    const again = new V.VectorEngine();
    again.importState(clone(engine.exportState()));
    const l2 = again.layers.find((l) => l.type === 'isoVoxel');
    expect(l2.params.lightAzimuth).toBeCloseTo(270, 1);
    expect(l2.params.lightDirectionSpace).toBe('screen');
  });

  test('world 45 (toward screen-down) imports as bearing 180; shadow falls up', () => {
    const engine = new V.VectorEngine();
    engine.importState(legacyState(45));
    const layer = engine.layers.find((l) => l.type === 'isoVoxel');
    expect(layer.params.lightAzimuth).toBeCloseTo(180, 1);
    engine.generate(layer.id);
    const shadow = layer.paths.filter((p) => p.meta && p.meta.kind === 'shadow' && p.meta.on === 'ground');
    const body = layer.paths.filter((p) => p.meta && p.meta.kind !== 'shadow');
    expect(centroid(shadow).y).toBeLessThan(centroid(body).y);
  });

  test('upgradeParams maps world azimuths to screen bearings and is idempotent', () => {
    const up = V.AlgorithmRegistry.isoVoxel.upgradeParams;
    const cases = [[135, 270], [90, 240], [0, 120], [45, 180], [180, 300], [270, 60], [315, 90]];
    cases.forEach(([world, screen]) => {
      const p = up({ lightAzimuth: world });
      expect(p.lightAzimuth).toBeCloseTo(screen, 1);
      expect(p.lightDirectionSpace).toBe('screen');
      expect(up(p).lightAzimuth).toBeCloseTo(screen, 1);
    });
    expect(up({}).lightAzimuth).toBeCloseTo(270, 1);
    expect(up({ lightAzimuth: 77, lightDirectionSpace: 'screen' }).lightAzimuth).toBe(77);
    expect(V.ALGO_DEFAULTS.isoVoxel.lightDirectionSpace).toBe('screen');
  });
});
