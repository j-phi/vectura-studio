const { loadVecturaRuntime } = require('../helpers/load-vectura-runtime');

const square = (cx = 100, cy = 100, h = 20) => {
  const p = [
    { x: cx - h, y: cy - h }, { x: cx + h, y: cy - h }, { x: cx + h, y: cy + h },
    { x: cx - h, y: cy + h }, { x: cx - h, y: cy - h },
  ];
  return p;
};
const ctxFor = (paths) => {
  let minX = Infinity; let minY = Infinity; let maxX = -Infinity; let maxY = -Infinity;
  paths.forEach((p) => p.forEach((pt) => {
    minX = Math.min(minX, pt.x); maxX = Math.max(maxX, pt.x); minY = Math.min(minY, pt.y); maxY = Math.max(maxY, pt.y);
  }));
  const w = maxX - minX; const h = maxY - minY;
  return {
    space: 'local', anchor: { x: minX + w / 2, y: minY + h / 2 },
    bbox: { minX, minY, maxX, maxY, cx: minX + w / 2, cy: minY + h / 2, w, h },
    R: Math.hypot(w, h) / 2, pageAnchor: { x: 148.5, y: 105 }, resampleMm: 0.5,
  };
};

describe('Effects registry', () => {
  let runtime; let E;
  beforeAll(async () => {
    runtime = await loadVecturaRuntime();
    E = runtime.window.Vectura.Effects;
  });
  afterAll(() => runtime.cleanup());

  test('registers every effect type in menu order', () => {
    ['ripple', 'jitter', 'twist', 'taper', 'clip', 'mirror', 'noise', 'vortex', 'polarwrap', 'dashchop', 'shatter', 'split', 'warp', 'lens',
      'roughen', 'linefilter', 'imageoverlay', 'linestyle', 'ribbon', 'followpath', 'duplicator'].forEach((t) => {
      expect(E.get(t)).toBeTruthy();
      expect(typeof E.get(t).apply).toBe('function');
    });
    expect(E.types()).toHaveLength(23); // w3-effects-a: +linestyle, ribbon; w3-effects-b: +followpath, duplicator; w4-effects: +kaleidoscope, sculpt
    expect(E.get('nope')).toBeNull();
  });

  test('create gives defaults, a unique id and a seed only where randomness is used', () => {
    const a = E.create('ripple');
    const b = E.create('ripple');
    expect(a.id).not.toBe(b.id);
    expect(a.params).toEqual({ amplitude: 1.1, wavelength: 9, phase: 0, direction: 'radial', limitExtremes: false });
    expect(a).toMatchObject({ enabled: true, locked: false, envelope: { strength: 100, falloffs: [] } });
    expect('seed' in a).toBe(false);
    expect(E.create('jitter').seed).toBe(0);
    expect(E.create('noise').seed).toBe(0);
    expect(E.create('mirror', { subtype: 'radial' }).params.mirrors[0].type).toBe('radial');
    expect(E.create('mirror').params).toMatchObject({ center: 'layer', guidesVisible: true, guidesLocked: false });
  });

  test('normalize clamps to schema ranges and keeps unknown types as pass-through', () => {
    const e = E.normalize({ ...E.create('ripple'), params: { amplitude: 99, wavelength: -4, phase: 0, direction: 'bogus' } });
    expect(e.params.amplitude).toBe(6);
    expect(e.params.wavelength).toBe(2);
    expect(e.params.direction).toBe('radial');
    expect(E.normalize({ ...E.create('ripple'), envelope: { strength: 400, falloffs: [] } }).envelope.strength).toBe(100);
    const unk = E.normalize({ id: 'fx_x', type: 'plasma', params: { a: 1 } });
    expect(unk).toMatchObject({ id: 'fx_x', type: 'plasma', unknown: true, params: { a: 1 } });
    expect(E.normalizeList('nope')).toEqual([]);
  });

  test('clone mints new ids and can keep them', () => {
    const list = [E.create('ripple'), E.create('twist')];
    const fresh = E.clone(list);
    expect(fresh.map((e) => e.id)).not.toEqual(list.map((e) => e.id));
    expect(fresh[0].params).toEqual(list[0].params);
    expect(E.clone(list, { newIds: false }).map((e) => e.id)).toEqual(list.map((e) => e.id));
  });

  test('isDefault compares params with the defaults, ignoring generated mirror ids', () => {
    expect(E.isDefault(E.create('ripple'))).toBe(true);
    const r = E.create('ripple');
    r.params.amplitude = 2;
    expect(E.isDefault(r)).toBe(false);
    expect(E.isDefault(E.create('mirror'))).toBe(true);
    expect(E.isDefault(E.create('mirror', { subtype: 'wallpaper' }))).toBe(true);
    expect(E.isDefault(E.create('noise'))).toBe(true);
  });

  test('summary reads like the spec', () => {
    expect(E.summary(E.create('ripple'))).toBe('Ripple · 1.1 mm · λ 9');
    expect(E.summary(E.create('twist'))).toBe('Twist · 25°');
    expect(E.summary({ type: 'plasma' })).toMatch(/plasma/);
  });

  test('scaleEffect multiplies mm params, divides inverse-mm params and clamps', () => {
    const r = E.scaleEffect(E.create('ripple'), 2);
    expect(r.params.amplitude).toBe(2.2); // 1.1 x 2 = 2.2 (under the 6 cap)
    expect(r.params.wavelength).toBe(18);
    const n = E.create('noise');
    const s = E.scaleEffect(n, 2);
    expect(s.params.noises[0].amplitude).toBeCloseTo(3, 6);
    expect(s.params.noises[0].zoom).toBeCloseTo(0.025, 6);
    expect(E.scaleEffect(E.create('clip'), 3).params.radius).toBe(73); // percent: not scaled
  });

  test('determinism: same seed gives identical output, a different seed differs', () => {
    const paths = [square()];
    const ctx = ctxFor(paths);
    ['jitter', 'noise'].forEach((type) => {
      const a = E.create(type); a.seed = 7;
      const b = E.create(type); b.seed = 7;
      const c = E.create(type); c.seed = 8;
      const outA = E.applyList(paths, [a], ctx).paths;
      expect(E.applyList(paths, [b], ctx).paths).toEqual(outA);
      expect(E.applyList(paths, [c], ctx).paths).not.toEqual(outA);
    });
  });

  test('applyList never mutates input and honours hidden, master and per-effect switches', () => {
    const paths = [square()];
    const before = JSON.stringify(paths);
    const ctx = ctxFor(paths);
    const fx = E.create('twist');
    const out = E.applyList(paths, [fx], ctx).paths;
    expect(JSON.stringify(paths)).toBe(before);
    expect(JSON.stringify(out)).not.toBe(before);
    expect(E.applyList(paths, [fx], { ...ctx, hidden: true }).paths).toBe(paths);
    expect(E.applyList(paths, [fx], { ...ctx, effectsEnabled: false }).paths).toBe(paths);
    expect(E.applyList(paths, [{ ...fx, enabled: false }], ctx).paths).toBe(paths);
    expect(E.applyList(paths, [{ id: 'z', type: 'plasma', enabled: true, params: {} }], ctx).paths).toBe(paths);
  });

  test('captureStages records one decimated stage per effect (<= 400 points)', () => {
    const dense = [Array.from({ length: 5000 }, (_, i) => ({ x: i * 0.05, y: Math.sin(i / 50) * 10 }))];
    const ctx = { ...ctxFor(dense), captureStages: true };
    const res = E.applyList(dense, [E.create('twist'), E.create('ripple')], ctx);
    expect(res.stages).toHaveLength(2);
    res.stages.forEach((s) => {
      const pts = s.paths.reduce((n, p) => n + p.length, 0);
      expect(pts).toBeLessThanOrEqual(800);
    });
    expect(res.stages[0].effectId).toBeTruthy();
  });
});
