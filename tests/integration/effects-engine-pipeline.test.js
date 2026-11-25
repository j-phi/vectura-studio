const { loadVecturaRuntime } = require('../helpers/load-vectura-runtime');

const ring = (cx, cy, r, n = 90) =>
  Array.from({ length: n + 1 }, (_, i) => ({ x: cx + r * Math.cos((i / n) * Math.PI * 2), y: cy + r * Math.sin((i / n) * Math.PI * 2) }));
const lines = (x0, x1, ys) => ys.map((y) => [{ x: x0, y }, { x: x1, y }]);
const pts = (paths) => (paths || []).map((p) => p.map((pt) => [Math.round(pt.x * 1e6) / 1e6, Math.round(pt.y * 1e6) / 1e6]));
const bboxOf = (paths) => {
  let minX = Infinity; let minY = Infinity; let maxX = -Infinity; let maxY = -Infinity;
  paths.forEach((p) => p.forEach((pt) => {
    minX = Math.min(minX, pt.x); maxX = Math.max(maxX, pt.x); minY = Math.min(minY, pt.y); maxY = Math.max(maxY, pt.y);
  }));
  return { minX, minY, maxX, maxY, cx: (minX + maxX) / 2, cy: (minY + maxY) / 2 };
};

describe('Layer Effects engine pipeline', () => {
  let runtime; let V; let E; let engine;
  beforeAll(async () => {
    runtime = await loadVecturaRuntime();
    V = runtime.window.Vectura;
    E = V.Effects;
  });
  afterAll(() => runtime.cleanup());
  beforeEach(() => { engine = new V.VectorEngine(); });

  const shape = (paths, name = 'S') => {
    const id = engine.addShapeLayer(name, paths);
    return engine.layers.find((l) => l.id === id);
  };
  const fx = (type, params = {}, extra = {}) => {
    const e = E.create(type);
    e.params = { ...e.params, ...params };
    return Object.assign(e, extra);
  };
  const grp = () => { const id = engine.addGroupLayer(); return engine.layers.find((l) => l.id === id); };
  const regen = (layer) => engine.regenerateEffects([layer.id]);

  test('a layer effect changes layer.paths and leaves the base origin alone', () => {
    const layer = shape([ring(100, 100, 30)]);
    const base = pts(layer.paths);
    const origin = { ...layer.origin };
    layer.effects.push(fx('ripple', { amplitude: 2 }));
    regen(layer);
    expect(pts(layer.paths)).not.toEqual(base);
    expect(layer.origin).toEqual(origin);
    expect(layer.paths[0].length).toBeGreaterThan(90); // displacement resamples
    expect(layer._fxStages).toHaveLength(1);
  });

  test('layer effects run in the local frame: they move with posX', () => {
    const layer = shape([ring(100, 100, 30)]);
    layer.effects.push(fx('ripple', { amplitude: 2 }));
    regen(layer);
    const at0 = layer.paths[0].map((p) => ({ ...p }));
    layer.params.posX = 25;
    engine.generate(layer.id);
    expect(layer.paths[0]).toHaveLength(at0.length);
    layer.paths[0].forEach((p, i) => {
      expect(p.x - at0[i].x).toBeCloseTo(25, 6);
      expect(p.y).toBeCloseTo(at0[i].y, 6);
    });
  });

  test('effects are scaled by the layer transform (pre-fit)', () => {
    const layer = shape([ring(100, 100, 30)]);
    layer.effects.push(fx('ripple', { amplitude: 2 }));
    regen(layer);
    const w1 = bboxOf(layer.paths).maxX - bboxOf(layer.paths).minX;
    layer.params.scaleX = 2;
    engine.generate(layer.id);
    const w2 = bboxOf(layer.paths).maxX - bboxOf(layer.paths).minX;
    expect(w2 / w1).toBeCloseTo(2, 1);
  });

  test('effectsHidden and effectsEnabled=false both restore the base geometry', () => {
    const plain = shape([ring(100, 100, 30)], 'plain');
    const layer = shape([ring(100, 100, 30)], 'fx');
    layer.effects.push(fx('twist', { angle: 80 }));
    regen(layer);
    expect(pts(layer.paths)).not.toEqual(pts(plain.paths));
    engine.setEffectsHidden(true);
    expect(pts(layer.paths)).toEqual(pts(plain.paths));
    engine.setEffectsHidden(false);
    expect(pts(layer.paths)).not.toEqual(pts(plain.paths));
    layer.effectsEnabled = false;
    regen(layer);
    expect(pts(layer.paths)).toEqual(pts(plain.paths));
    layer.effectsEnabled = true;
    layer.effects[0].enabled = false;
    regen(layer);
    expect(pts(layer.paths)).toEqual(pts(plain.paths));
  });

  test('a document with no effects is untouched by the pipeline', () => {
    const a = shape([ring(100, 100, 30)], 'a');
    const before = JSON.stringify([a.paths, a.displayPaths, a.effectivePaths]);
    engine.computeAllDisplayGeometry();
    engine.generate(a.id);
    expect(JSON.stringify([a.paths, a.displayPaths, a.effectivePaths])).toBe(before);
    expect(a.effects).toEqual([]);
    expect(a._fxStages).toEqual([]);
  });

  test('generate({effectsOnly}) never calls the algorithm and a normal generate refreshes the cache', () => {
    const id = engine.addLayer('spiral');
    const layer = engine.layers.find((l) => l.id === id);
    const algo = V.Algorithms.spiral;
    const realGenerate = algo.generate;
    let calls = 0;
    algo.generate = function counted(...args) { calls += 1; return realGenerate.apply(this, args); };
    try {
      layer.effects.push(fx('twist', { angle: 40 }));
      const baseCount = layer.paths.length;
      regen(layer);
      expect(calls).toBe(0);
      expect(layer.paths.length).toBeGreaterThan(0);
      engine.generate(id, { effectsOnly: true });
      expect(calls).toBe(0);
      expect(layer.paths.length).toBe(baseCount);
      // a param change through the normal path replaces the raw cache
      layer.params.posX = 10;
      engine.generate(id);
      expect(calls).toBe(1);
      engine.generate(id, { effectsOnly: true });
      expect(calls).toBe(1);
    } finally {
      algo.generate = realGenerate;
    }
  });

  test('effectsOnly without a cache falls back to a full generate', () => {
    const id = engine.addLayer('spiral');
    const layer = engine.layers.find((l) => l.id === id);
    layer._fxRaw = null;
    layer.effects.push(fx('twist'));
    engine.generate(id, { effectsOnly: true });
    expect(layer._fxRaw).toBeTruthy();
    expect(layer._fxStages).toHaveLength(1);
  });

  test('expand picks up effected geometry because it reads layer.paths (D14)', () => {
    const plain = shape([ring(100, 100, 30)], 'plain');
    const layer = shape([ring(100, 100, 30)], 'fx');
    layer.effects.push(fx('ripple', { amplitude: 3 }));
    regen(layer);
    // Adaptive resampling + simplify keep the count close to the input, so assert
    // on the geometry itself: the effected ring is bezier-anchored and displaced.
    // (a centred ring under a radial ripple is a uniformly grown circle, so few anchors suffice)
    expect(layer.paths[0].meta.anchors.length).toBeGreaterThanOrEqual(4);
    const dev = Math.max(...layer.paths[0].map((pt) => Math.abs(Math.hypot(pt.x - 100, pt.y - 100) - 30)));
    expect(dev).toBeGreaterThan(1.5);
    expect(plain.paths[0].meta && plain.paths[0].meta.anchors).toBeFalsy();
  });

  // ---------------------------------------------------------------- groups
  const buildNested = (innerFx, outerFx) => {
    const leaf = shape([ring(100, 100, 30), ring(100, 100, 12)], 'leaf');
    const inner = grp();
    const outer = grp();
    leaf.parentId = inner.id;
    inner.parentId = outer.id;
    inner.effects = innerFx;
    outer.effects = outerFx;
    engine.computeAllDisplayGeometry();
    return { leaf, inner, outer };
  };

  test('a group effect runs on its descendants in document space', () => {
    const { leaf } = buildNested([fx('twist', { angle: 70 })], []);
    const plain = shape([ring(100, 100, 30), ring(100, 100, 12)], 'plain');
    expect(pts(leaf.effectivePaths)).not.toEqual(pts(plain.effectivePaths));
    // layer.paths (the layer's own output) is untouched by group effects
    expect(pts(leaf.paths)).toEqual(pts(plain.paths));
  });

  test('group effects run innermost-first: twist then clip differs from clip then twist', () => {
    const a = buildNested([fx('twist', { angle: 90 })], [fx('clip', { radius: 120, center: 'page' })]);
    const first = pts(a.leaf.effectivePaths);
    engine = new V.VectorEngine();
    const b = buildNested([fx('clip', { radius: 120, center: 'page' })], [fx('twist', { angle: 90 })]);
    const second = pts(b.leaf.effectivePaths);
    expect(first.length).toBeGreaterThan(0);
    expect(second.length).toBeGreaterThan(0);
    expect(first).not.toEqual(second);
    // and the engine result equals an explicit innermost-first fold
    const fold = E.applyList(
      E.applyList(a.leaf.paths, a.inner.effects, { ...a.inner._fxCtx }).paths,
      a.outer.effects, { ...a.outer._fxCtx },
    ).paths;
    expect(pts(fold)).toEqual(first);
  });

  test('a group context is the union of the descendants base bboxes (not the effected ones)', () => {
    const a = shape([ring(60, 100, 20)], 'a');
    const b = shape([ring(180, 100, 20)], 'b');
    const g = grp();
    a.parentId = g.id; b.parentId = g.id;
    g.effects = [fx('twist', { angle: 90 })];
    engine.computeAllDisplayGeometry();
    const ctx = engine.getEffectContext(g.id);
    expect(ctx.space).toBe('document');
    expect(ctx.anchor.x).toBeCloseTo(120, 6);
    expect(ctx.bbox.w).toBeCloseTo(160, 6);
    const frame = engine.getEffectFrame(g.id);
    expect(frame.toDoc({ x: 3, y: 4 })).toEqual({ x: 3, y: 4 });
  });

  test('getEffectFrame on a rotated and scaled layer round-trips', () => {
    const l = shape([ring(100, 100, 30)], 'r');
    l.params.rotation = 33; l.params.scaleX = 1.5; l.params.posX = 7;
    engine.generate(l.id);
    const f = engine.getEffectFrame(l.id);
    expect(f.space).toBe('local');
    const p = { x: 111, y: 87 };
    const back = f.toLocal(f.toDoc(p));
    expect(back.x).toBeCloseTo(p.x, 6);
    expect(back.y).toBeCloseTo(p.y, 6);
  });

  test('a group effect outside a mask runs on the masked result', () => {
    const content = shape(lines(0, 300, [90, 100, 110, 120]), 'content');
    const maskLayer = shape([ring(100, 105, 40)], 'mask');
    const g = grp();
    maskLayer.parentId = g.id;
    content.parentId = maskLayer.id;
    maskLayer.mask = { enabled: true, sourceIds: [], mode: 'parent', hideLayer: false, invert: false, materialized: false };
    engine.computeAllDisplayGeometry();
    expect(content.displayMaskActive).toBe(true);
    const maskedRaw = JSON.parse(JSON.stringify(content.displayPaths));
    const maskedOnly = pts(content.displayPaths);
    expect(maskedOnly.length).toBeGreaterThan(0);
    const baseEffective = pts(content.effectivePaths);

    g.effects = [fx('twist', { angle: 80 })];
    engine.computeAllDisplayGeometry();
    // the twist is OUTSIDE the mask: effective geometry is unchanged ...
    expect(pts(content.effectivePaths)).toEqual(baseEffective);
    // ... and the display geometry is the twist of the masked result
    const expected = pts(engine.applyEffectsToPaths(g.id, maskedRaw));
    expect(pts(content.displayPaths)).toEqual(expected);
    expect(pts(content.displayPaths)).not.toEqual(maskedOnly);
  });

  // ----------------------------------------------------------------- morph
  const buildMorph = () => {
    const a = shape([ring(70, 100, 25, 60)], 'A');
    const b = shape([ring(170, 100, 25, 60)], 'B');
    const mid = engine.addModifierLayer('morph');
    const morph = engine.layers.find((l) => l.id === mid);
    a.parentId = morph.id; b.parentId = morph.id;
    engine.computeAllDisplayGeometry();
    return { a, b, morph };
  };

  test('morph: child effects run before the blend, the morph group effect after it', () => {
    const { a, morph } = buildMorph();
    const plainRaw = JSON.parse(JSON.stringify(morph.morphedPaths));
    const plain = pts(morph.morphedPaths);
    expect(plain.length).toBeGreaterThan(2);

    a.effects.push(fx('twist', { angle: 120 }));
    regen(a);
    const childFx = pts(morph.morphedPaths);
    expect(childFx).not.toEqual(plain);
    expect(morph.morphedPaths.length).toBe(plain.length);

    a.effects = [];
    regen(a);
    expect(pts(morph.morphedPaths)).toEqual(plain);
    morph.effects = [fx('ripple', { amplitude: 2 })];
    engine.regenerateEffects([morph.id]);
    const afterBlend = pts(morph.morphedPaths);
    expect(afterBlend).not.toEqual(plain);
    const expected = pts(engine.applyEffectsToPaths(morph.id, plainRaw));
    expect(afterBlend).toEqual(expected);
  });

  test('morph: a group above the morph does not touch the children but does touch the blend', () => {
    const { a, morph } = buildMorph();
    const outer = grp();
    morph.parentId = outer.id;
    engine.computeAllDisplayGeometry();
    const plainChild = pts(a.effectivePaths);
    const plainBlend = pts(morph.morphedPaths);
    outer.effects = [fx('twist', { angle: 90 })];
    engine.regenerateEffects([outer.id]);
    expect(pts(a.effectivePaths)).toEqual(plainChild);
    expect(pts(morph.morphedPaths)).not.toEqual(plainBlend);
  });

  // ------------------------------------------------------------------ scene
  test('3D scene groups and their children take no effects', () => {
    const gid = engine.addSceneTree();
    const group = engine.layers.find((l) => l.id === gid);
    const child = engine.layers.find((l) => l.parentId === gid);
    engine.computeAllDisplayGeometry();
    const before = JSON.stringify(engine.getRenderablePaths(group));
    group.effects = [fx('twist', { angle: 90 })];
    if (child) child.effects = [fx('ripple', { amplitude: 3 })];
    engine.computeAllDisplayGeometry();
    expect(engine.getEffectContext(gid)).toBeNull();
    if (child) expect(engine.getEffectContext(child.id)).toBeNull();
    expect(JSON.stringify(engine.getRenderablePaths(group))).toBe(before);
  });
});
