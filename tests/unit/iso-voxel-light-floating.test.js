// w5 U1: Isometric Voxel Field floating blocks (explicit, default off), screen-bearing light, elevation dial.
const { loadVecturaRuntime } = require('../helpers/load-vectura-runtime');

const clone = (v) => JSON.parse(JSON.stringify(v));
const BOUNDS = { width: 200, height: 140, m: 10, dW: 180, dH: 120, truncate: true };

describe('isoVoxel floating blocks, light bearing, elevation dial', () => {
  let rt;
  let V;
  beforeAll(async () => {
    rt = await loadVecturaRuntime({ includeUi: true });
    V = rt.window.Vectura;
  });
  afterAll(() => rt.cleanup());

  const run = (ov = {}) => {
    const p = { ...clone(V.ALGO_DEFAULTS.isoVoxel), ...ov, seed: 5 };
    return V.AlgorithmRegistry.isoVoxel.generate(p, new V.SeededRNG(5), new V.SimpleNoise(5), BOUNDS);
  };

  // Independent flood fill from the ground layer; returns the number of occupied voxels it cannot reach.
  const unsupported = ({ occ, n, maxH }) => {
    const at = (x, y, z) => x >= 0 && y >= 0 && z >= 0 && x < n && y < n && z < maxH && occ[(z * n + y) * n + x] === 1;
    const seen = new Set();
    const stack = [];
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (at(x, y, 0)) { seen.add(`${x},${y},0`); stack.push([x, y, 0]); }
    while (stack.length) {
      const [x, y, z] = stack.pop();
      [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]].forEach(([a, b, c]) => {
        const k = `${x + a},${y + b},${z + c}`;
        if (at(x + a, y + b, z + c) && !seen.has(k)) { seen.add(k); stack.push([x + a, y + b, z + c]); }
      });
    }
    let total = 0;
    for (let i = 0; i < occ.length; i++) total += occ[i];
    return total - seen.size;
  };

  const FLOAT_SETUP = { erosion: 0.35, bandShift: 1, maxHeight: 10 };

  test('floatingBlocks defaults to false and the default look has no unsupported blocks', () => {
    expect(V.ALGO_DEFAULTS.isoVoxel.floatingBlocks).toBe(false);
    const paths = run(FLOAT_SETUP);
    const occ = paths.occupancy;
    expect(occ.count).toBeGreaterThan(0);
    let total = 0;
    for (let i = 0; i < occ.occ.length; i++) total += occ.occ[i];
    expect(occ.count).toBe(total);
    expect(unsupported(occ)).toBe(0);
  });

  test('floatingBlocks: true keeps floating blocks', () => {
    expect(unsupported(run({ ...FLOAT_SETUP, floatingBlocks: true }).occupancy)).toBeGreaterThan(0);
  });

  test('shipped floating presets keep their look', () => {
    ['isoVoxel-impossible-cube-field', 'isoVoxel-eroded-tower'].forEach((id) => {
      const preset = V.PresetLibraries.isoVoxel.find((x) => x.id === id);
      expect(preset.params.floatingBlocks, id).toBe(true);
    });
  });

  // ---- light direction = screen bearing of the light source ----
  const centroid = (paths) => {
    let sx = 0; let sy = 0; let n = 0;
    paths.forEach((p) => p.forEach((q) => { sx += q.x; sy += q.y; n++; }));
    return { x: sx / n, y: sy / n };
  };
  const shadowOf = (az) => {
    const paths = run({ mode: 'radial', gridSize: 8, maxHeight: 8, castShadow: true, lightAzimuth: az, lightElevation: 25, hatchMode: 'shared' });
    const shadow = paths.filter((p) => p.meta && p.meta.kind === 'shadow');
    const body = paths.filter((p) => p.meta && p.meta.kind !== 'shadow');
    expect(shadow.length).toBeGreaterThan(0);
    const bb = centroid([].concat(...body.map((p) => [p])));
    return { s: centroid(shadow), b: bb, paths };
  };

  test('ground shadow falls away from the screen side the light comes from', () => {
    const right = shadowOf(90);
    const left = shadowOf(270);
    expect(right.s.x).toBeLessThan(right.b.x);
    expect(left.s.x).toBeGreaterThan(left.b.x);
    const top = shadowOf(0);
    const bottom = shadowOf(180);
    expect(top.s.y).toBeGreaterThan(bottom.s.y);
  });

  test('light from screen right lights right faces and shades left faces', () => {
    const { paths } = shadowOf(90);
    const hatch = (face) => paths.filter((p) => p.meta && p.meta.kind === 'hatch' && p.meta.face === face);
    const left = hatch('left');
    const right = hatch('right');
    expect(left.length).toBeGreaterThan(0);
    expect(left.every((p) => p.meta.shaded)).toBe(true);
    expect(right.some((p) => !p.meta.shaded)).toBe(true);
  });

  // ---- elevation dial ----
  test('Light Height uses the elevation dial: pin is the protractor angle', () => {
    const D = V.UI.DialSlider;
    const def = V.UI.CONTROL_DEFS.isoVoxel.find((d) => d.id === 'lightElevation');
    expect(def.dialMode).toBe('elevation');
    expect(D.modeForDef(def, { min: 8, max: 80 })).toBe('elevation');
    expect(D.elevationPinAngle(28)).toBe(62);
    expect(D.elevationPinAngle(0)).toBe(90);
    expect(D.elevationPinAngle(90)).toBe(0);
    expect(D.elevationValueFromCompass(62, 8, 80)).toBe(28);
    expect(D.elevationValueFromCompass(120, 8, 80)).toBe(8);
    expect(D.elevationValueFromCompass(300, 8, 80)).toBe(80);
    const html = D.html({ param: 'lightElevation', label: 'Light Height', value: 28, min: 8, max: 80, step: 1, mode: 'elevation' });
    expect(html).toContain('data-dial-mode="elevation"');
    expect(html).toContain('--angle: 62deg');
  });
});
