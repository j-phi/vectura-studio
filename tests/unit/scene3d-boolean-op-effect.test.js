/**
 * Boolean group Op / fused Style must visibly drive the result. The scene tree
 * seeds a group's first operand 'solid' and every later one 'hole', which used
 * to make union / intersect / subtract identical (the hole always subtracted),
 * and the group's own Style was keyed on the group id but the fused unit
 * resolves styles on its primary operand — so neither control did anything.
 */
const { loadVecturaRuntime } = require('../helpers/load-vectura-runtime');

describe('boolean group op + style are not inert', () => {
  let runtime; let V; let B; let Params;
  beforeAll(async () => {
    runtime = await loadVecturaRuntime();
    V = runtime.window.Vectura; B = V.Scene3D.Boolean; Params = V.Scene3D.Params;
  });
  afterAll(() => runtime.cleanup());

  const obj = (id, x, role) => ({
    id, name: id, primitive: 'box', params: { sx: 40, sy: 40, sz: 40 },
    transform: { x, y: 0, z: 0, yaw: 0, pitch: 0, roll: 0, scale: 1 }, visibility: 'solid', role,
  });
  const make = (op, styleTable) => Params.normalizeParams({
    sceneVersion: 1, lights: [], camera: {}, styleTable,
    objects: [obj('a', 0, 'solid'), obj('b', 20, 'hole')],
    groups: [{ id: 'g', op, children: ['a', 'b'] }],
  });
  const minMax = (u) => {
    const xs = u.meshData.vertices.map((q) => q.x);
    return [Math.min(...xs), Math.max(...xs)];
  };

  it('solid + hole operands: union, intersect and subtract give three different bodies', () => {
    const sub = minMax(B.resolveAssembly(make('subtract'), 1, {})[0]);
    const uni = minMax(B.resolveAssembly(make('union'), 1, {})[0]);
    const int = minMax(B.resolveAssembly(make('intersect'), 1, {})[0]);
    expect(sub[0]).toBeCloseTo(-20, 3); expect(sub[1]).toBeCloseTo(0, 3);   // a - b
    expect(uni[0]).toBeCloseTo(-20, 3); expect(uni[1]).toBeCloseTo(40, 3);  // a + b
    expect(int[0]).toBeCloseTo(0, 3); expect(int[1]).toBeCloseTo(20, 3);    // a & b
  });

  it('roles apply to subtract only: union and intersect ignore a hole role', () => {
    const p = Params.normalizeParams({
      sceneVersion: 1, lights: [], camera: {},
      objects: [obj('a', 0, 'solid'), obj('b', 20, 'solid'), obj('h', 80, 'hole')],
      groups: [{ id: 'g', op: 'union', children: ['a', 'b', 'h'] }],
    });
    const r = minMax(B.resolveAssembly(p, 1, {})[0]);
    expect(r[0]).toBeCloseTo(-20, 3); expect(r[1]).toBeCloseTo(100, 3); // a + b + h
  });

  it("the group's own Style restyles the fused body", () => {
    const grpStyle = { penId: 'pen-G', mapper: 'none', params: {} };
    const u = B.resolveAssembly(make('union', { byObject: { g: grpStyle } }), 1, {})[0];
    const ov = u.meshData.faceStyleOverrides;
    expect(ov).toBeTruthy();
    expect(new Set(Object.values(ov).map((s) => s.penId))).toEqual(new Set(['pen-G']));
    expect(Object.keys(ov).length).toBe(u.meshData.faces.length);
  });

  it('the legacy wireframe placeholder is NOT a declared style; a deliberate Wireframe (userSet) is', () => {
    const legacy = { penId: null, mapper: 'wireframe', params: {} };
    expect(B.resolveAssembly(make('union', { byObject: { g: legacy } }), 1, {})[0].meshData.faceStyleOverrides).toBeUndefined();
    const chosen = { penId: null, mapper: 'wireframe', params: { userSet: true } };
    const ov = B.resolveAssembly(make('union', { byObject: { g: chosen } }), 1, {})[0].meshData.faceStyleOverrides;
    expect(ov).toBeTruthy();
    expect(Object.values(ov)[0].mapper).toBe('wireframe');
    expect(Object.values(ov)[0].params.userSet).toBeUndefined();
  });

  it('a default-created group (no style) is byte-identical to the unstyled carve', () => {
    const u = B.resolveAssembly(make('subtract'), 1, {})[0];
    expect(u.meshData.faceStyleOverrides).toBeUndefined();
    expect(V.ALGO_DEFAULTS.booleanGroup3d.style).toBeUndefined();
  });

  it('no group style declared: no overrides added (byte-identical)', () => {
    const u = B.resolveAssembly(make('union'), 1, {})[0];
    expect(u.meshData.faceStyleOverrides).toBeUndefined();
  });

  describe('booleanStatus', () => {
    const grp = (op, a, b) => Params.normalizeParams({
      sceneVersion: 1, lights: [], camera: {},
      objects: [a, b], groups: [{ id: 'g', op, children: [a.id, b.id] }],
    });
    it('is ok for a carve that leaves something', () => {
      const u = B.resolveAssembly(make('subtract'), 1, {});
      expect(u.booleanStatus).toEqual({ g: 'ok' });
    });
    it('is empty when the op removes everything (children are then drawn uncarved)', () => {
      const big = { ...obj('b', 0, 'hole'), params: { sx: 90, sy: 90, sz: 90 } };
      const u = B.resolveAssembly(grp('subtract', obj('a', 0, 'solid'), big), 1, {});
      expect(u.booleanStatus.g).toBe('empty');
      expect(u.length).toBe(2);
    });
    it('is budget when the triangle cap is hit, draft on a live-drag frame', () => {
      const old = B.CONFIG.maxTriangles;
      B.CONFIG.maxTriangles = 4;
      try {
        expect(B.resolveAssembly(make('subtract'), 1, {}).booleanStatus.g).toBe('budget');
      } finally { B.CONFIG.maxTriangles = old; }
      expect(B.resolveAssembly(make('subtract'), 1, { draft: true }).booleanStatus.g).toBe('draft');
    });
    it('does not change the unit list shape (non-enumerable)', () => {
      const u = B.resolveAssembly(make('subtract'), 1, {});
      expect(Object.keys(u)).toEqual(['0']);
    });
  });
});
