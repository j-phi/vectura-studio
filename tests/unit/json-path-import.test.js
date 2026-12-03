const { loadFoundationModules } = require('../helpers/load-foundation-modules');

const load = () => {
  const V = loadFoundationModules(['src/config/json-path-import.js', 'src/core/json-path-import.js']);
  return V.JsonPathImport;
};

const doc = (over = {}) => ({
  units: 'mm', width: 200, height: 150,
  layers: [
    { name: 'Ink', color: '#222', paths: [{ points: [[0, 0], [10, 0], [10, 10]], closed: true }, { points: [[5, 5], [6, 6]] }] },
    { name: 'Dots', color: 'crimson', paths: [{ points: [[50, 50]] }] },
  ],
  ...over,
});

describe('JsonPathImport.parse', () => {
  test('parses layers, names, colors and points in millimeters', () => {
    const r = load().parse(JSON.stringify(doc()));
    expect(r.ok).toBe(true);
    expect(r.groups.map((g) => g.name)).toEqual(['Ink', 'Dots']);
    expect(r.groups[0].stroke).toBe('#222');
    expect(r.groups[1].stroke).toBe('crimson');
    expect(r.stats).toMatchObject({ layers: 2, paths: 3, points: 6, taps: 1 });
  });

  test('closed true appends the first point; a 2-point closed path stays open with a warning', () => {
    const P = load();
    const r = P.parse(doc());
    const closed = r.groups[0].paths[0];
    expect(closed).toHaveLength(4);
    expect(closed[3]).toEqual(closed[0]);
    expect(closed.meta.closed).toBe(true);
    const two = P.parse({ layers: [{ paths: [{ points: [[0, 0], [1, 1]], closed: true }] }] });
    expect(two.ok).toBe(true);
    expect(two.groups[0].paths[0]).toHaveLength(2);
    expect(two.warnings.join(' ')).toMatch(/fewer than 3 points/);
  });

  test('a one-point path is a pen tap: a near-zero-length straight stroke', () => {
    const r = load().parse(doc());
    const tap = r.groups[1].paths[0];
    expect(tap).toHaveLength(2);
    expect(tap.meta.tap).toBe(true);
    expect(tap.meta.straight).toBe(true);
    expect(tap[1].x - tap[0].x).toBeCloseTo(0.02, 9);
    expect(tap[1].y).toBe(tap[0].y);
  });

  test('rejects values that overflow to Infinity once scaled to millimeters', () => {
    const r = load().parse({ units: 'in', layers: [{ paths: [{ points: [[1e308, 0], [1, 1]] }] }] });
    expect(r.ok).toBe(false);
    expect(r.error).toMatch(/finite/);
    expect(load().parse({ units: 'in', width: 1e308, height: 1, layers: [{ paths: [{ points: [[0, 0], [1, 1]] }] }] }).ok).toBe(false);
    expect(load().parse({ units: 'in', layers: [{ strokeWidth: 1e308, paths: [{ points: [[0, 0], [1, 1]] }] }] }).ok).toBe(false);
  });

  test('converts units to millimeters', () => {
    const r = load().parse({ units: 'in', width: 2, height: 1, layers: [{ paths: [{ points: [[1, 1], [2, 1]] }] }] });
    expect(r.groups[0].paths[0][0].x).toBeCloseTo(25.4, 9);
    expect(r.extent).toEqual({ minX: 0, minY: 0, maxX: 50.8, maxY: 25.4 });
    const px = load().parse({ units: 'px', layers: [{ paths: [{ points: [[96, 0], [0, 0]] }] }] });
    expect(px.groups[0].paths[0][0].x).toBeCloseTo(25.4, 9);
  });

  test('without width and height the extent is the geometry bounds', () => {
    const r = load().parse({ layers: [{ paths: [{ points: [[10, 20], [30, 60]] }] }] });
    expect(r.extent).toEqual({ minX: 10, minY: 20, maxX: 30, maxY: 60 });
  });

  test('a top-level paths array is read as one layer', () => {
    const r = load().parse({ name: 'Solo', paths: [{ points: [[0, 0], [1, 1]] }] });
    expect(r.ok).toBe(true);
    expect(r.groups[0].name).toBe('Solo');
  });

  test('bad input is refused with a message that names the problem', () => {
    const P = load();
    expect(P.parse('{nope').error).toMatch(/Not valid JSON/);
    expect(P.parse('[]').error).toMatch(/JSON object/);
    expect(P.parse({ units: 'furlong', layers: [] }).error).toMatch(/Unknown units "furlong"/);
    expect(P.parse({ layers: [] }).error).toMatch(/non-empty "layers"/);
    expect(P.parse({ width: -3, layers: [{ paths: [] }] }).error).toMatch(/"width" must be a positive number/);
    expect(P.parse({ layers: [{ paths: [{ points: [[0, 0], [1, 'x']] }] }] }).error).toBe('layers[0].paths[0].points[1] must be [x, y] with finite numbers.');
    expect(P.parse({ layers: [{ paths: [{ points: [[0, 0], [1, null]] }] }] }).ok).toBe(false);
    expect(P.parse({ layers: [{ paths: [{ points: 5 }] }] }).error).toMatch(/layers\[0\]\.paths\[0\] must be an object with a "points" array/);
    expect(P.parse({ layers: [{ paths: [] }] }).error).toMatch(/no paths to import/);
    expect(P.parse({ layers: [{ paths: [{ points: [[0, 0]], closed: 'yes' }] }] }).error).toMatch(/closed must be true or false/);
  });

  test('a bad color is a warning, not a failure; empty paths are skipped', () => {
    const r = load().parse({ layers: [{ color: 'not a color!', paths: [{ points: [] }, { points: [[0, 0], [1, 1]] }] }] });
    expect(r.ok).toBe(true);
    expect(r.groups[0].stroke).toBeUndefined();
    expect(r.warnings).toHaveLength(2);
  });

  test('budgets name the limit instead of silently truncating', () => {
    const V = loadFoundationModules(['src/config/json-path-import.js', 'src/core/json-path-import.js']);
    V.JSON_PATH_IMPORT.maxPoints = 5;
    const r = V.JsonPathImport.parse({ layers: [{ paths: [{ points: [[0, 0], [1, 1], [2, 2]] }, { points: [[0, 0], [1, 1], [2, 2]] }] }] });
    expect(r.ok).toBe(false);
    expect(r.error).toMatch(/More than 5 points/);
  });
});
