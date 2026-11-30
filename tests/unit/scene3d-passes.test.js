const fs = require('fs');
const path = require('path');
const { loadSurfaceLockRuntime, buildSurfaceLockScene, signature } = require('../helpers/surface-lock-scene');

// Scene3D pass stack (src/core/scene3d/passes.js): an ordered list of line passes assembled from the line families a
// compose already made. The stack is not a compose input: pen / order / eye / visibility edits never recompute geometry,
// and a scene without a stack renders exactly as before.

const ROOT = path.resolve(__dirname, '../..');
const sigOf = (paths) => signature(paths, 6);

describe('Scene3D pass stack', () => {
  let rt; let V; let P;
  beforeAll(async () => { rt = await loadSurfaceLockRuntime(); V = rt.V; P = V.Scene3D.Passes; });
  afterAll(() => rt && rt.cleanup());

  const setStack = (s, passes) => { s.group.params.passes = passes; };
  const recompose = (s) => { s.eng.computeAllDisplayGeometry(); return s.group.scenePaths || []; };
  // The real compose (the family builders) is counted by the engine; the tone sampler by the module.
  const spyCompose = (s) => {
    const c0 = s.eng.sceneComposeStats.composes; const sp0 = P.stats.samplers;
    return {
      get generate() { return s.eng.sceneComposeStats.composes - c0; },
      get assemble() { return P.stats.samplers - sp0; },
      restore() {},
    };
  };

  describe('classification', () => {
    it('puts every composed path in exactly one family', () => {
      const s = buildSurfaceLockScene(V, { kind: 'two', markSpace: 'pose' });
      s.group.params.edgeStyles = { hidden: { hiddenTreatment: 'dash' } };
      const paths = s.composeFull();
      const seen = {};
      paths.forEach((p) => { const f = P.familyOf(p); seen[f] = (seen[f] || 0) + 1; });
      expect(Object.keys(seen).every((f) => P.FAMILIES.some((x) => x.id === f))).toBe(true);
      expect(seen.fill).toBeGreaterThan(0);
      expect(seen.outline).toBeGreaterThan(0);
      expect(seen.shadow).toBeGreaterThan(0);
      expect(seen.ground).toBeGreaterThan(0);
      expect(paths.some((p) => P.isOccluded(p))).toBe(true);
      expect(paths.filter((p) => P.isOccluded(p)).every((p) => P.familyOf(p) === 'outline')).toBe(true);
    });
  });

  describe('backward compatibility', () => {
    it('a scene with no stack is the compose output, untouched, and saves no passes key', () => {
      const s = buildSurfaceLockScene(V, { kind: 'two' });
      const paths = s.composeFull();
      expect(s.group.params.passes).toBeUndefined();
      expect(s.group._scenePassesActive).toBeFalsy();
      const state = JSON.stringify(s.eng.exportState());
      expect(state.includes('"passes"')).toBe(false);
      expect(paths.length).toBeGreaterThan(0);
    });

    it('the default stack of a legacy scene renders byte-identically to no stack', () => {
      [{ kind: 'sphere' }, { kind: 'box' }, { kind: 'two' }, { kind: 'two', markSpace: 'pose' }].forEach((opts) => {
        const s = buildSurfaceLockScene(V, opts);
        const before = sigOf(s.composeFull());
        const stack = P.resolve(s.group.params, s.group._sceneAssembled);
        expect(stack.explicit).toBe(false);
        setStack(s, stack.passes);
        const after = recompose(s);
        expect(sigOf(after), JSON.stringify(opts)).toBe(before);
        expect(s.group._scenePassesActive).toBe(false);
      });
    });

    it('keeps a legacy x-ray scene identical (its occluded lines stay)', () => {
      const s = buildSurfaceLockScene(V, { kind: 'box', markSpace: 'pose' });
      s.objectsOf()[0].params.visibility = 'xray';
      const before = sigOf(s.composeFull());
      setStack(s, P.resolve(s.group.params, s.group._sceneAssembled).passes);
      expect(sigOf(recompose(s))).toBe(before);
    });

    it('old saved scenes open unchanged: an exported legacy scene round-trips with no stack and the same ink', () => {
      ['1.3.35-scene-monolith.vectura', '1.4.0-scene.vectura'].forEach((file) => {
        const text = fs.readFileSync(path.join(ROOT, 'tests/fixtures/legacy-vectura', file), 'utf8');
        const state = JSON.parse(text).state.engine;
        const eng = new V.VectorEngine();
        eng.currentProfile = { width: 320, height: 220, name: 'x' };
        eng.importState(state);
        eng.computeAllDisplayGeometry();
        const group = eng.layers.find((l) => l.type === 'scene3d' && l.isGroup);
        expect(group, file).toBeTruthy();
        expect(group.params.passes, file).toBeUndefined();
        const before = sigOf(group.scenePaths);
        expect(before.length).toBeGreaterThan(10);
        const again = new V.VectorEngine();
        again.currentProfile = eng.currentProfile;
        again.importState(JSON.parse(JSON.stringify(eng.exportState())));
        again.computeAllDisplayGeometry();
        const group2 = again.layers.find((l) => l.type === 'scene3d' && l.isGroup);
        expect(group2.params.passes, file).toBeUndefined();
        expect(sigOf(group2.scenePaths), file).toBe(before);
        // and with the materialized default stack
        group2.params.passes = P.resolve(group2.params, group2._sceneAssembled).passes;
        again.computeAllDisplayGeometry();
        expect(sigOf(group2.scenePaths), file).toBe(before);
      });
    });

    it('the stack survives a save and reopen as an additive field', () => {
      const s = buildSurfaceLockScene(V, { kind: 'sphere' });
      s.composeFull();
      setStack(s, P.presetStack('clean-outline', []));
      const state = JSON.parse(JSON.stringify(s.eng.exportState()));
      const eng = new V.VectorEngine();
      eng.currentProfile = s.eng.currentProfile;
      eng.importState(state);
      const g = eng.layers.find((l) => l.type === 'scene3d' && l.isGroup);
      expect(Array.isArray(g.params.passes)).toBe(true);
      expect(g.params.passes.map((p) => p.family)).toEqual(['outline', 'detail', 'fill', 'shadow', 'ground']);
    });
  });

  describe('assembling from the cached families', () => {
    it('pen, order, eye and visibility edits never recompute the families', () => {
      const s = buildSurfaceLockScene(V, { kind: 'two', markSpace: 'pose' });
      s.group.params.edgeStyles = { hidden: { hiddenTreatment: 'dash' } };
      const base = s.composeFull();
      const stack = P.resolve(s.group.params, s.group._sceneAssembled).passes;
      expect(stack.every((p) => p.visibility === 'both')).toBe(true);
      setStack(s, stack);
      recompose(s); // the stack is stripped from the compose key: the scene's own compose is reused
      const spy = spyCompose(s);
      try {
        const penId = (V.SETTINGS.pens || [])[0].id;
        const edits = [
          (st) => { st[0].pen = penId; },
          (st) => { st.reverse(); },
          (st) => { st[1].enabled = false; },
          (st) => { st[1].enabled = true; st[0].visibility = 'hidden'; },
          (st) => { st[0].visibility = 'both'; },
          (st) => { st[0].pen = null; st.reverse(); },
        ];
        edits.forEach((edit, i) => {
          const next = JSON.parse(JSON.stringify(s.group.params.passes));
          edit(next);
          setStack(s, next);
          recompose(s);
          expect(spy.generate, `edit ${i}: generate`).toBe(0);
          expect(spy.assemble, `edit ${i}: assembleScene`).toBe(0);
        });
        expect(s.group.scenePaths.length).toBeGreaterThan(0);
        expect(base.length).toBeGreaterThan(0);
      } finally { spy.restore(); }
    });

    it('the first pass that wants occluded lines asks the compose for them once; later edits reuse it', () => {
      const s = buildSurfaceLockScene(V, { kind: 'two', markSpace: 'pose' });
      s.composeFull();
      setStack(s, P.defaultStack(s.group.params, s.group._sceneAssembled)); // legacy: no hidden lines
      recompose(s);
      expect(recompose(s).some((p) => P.isOccluded(p))).toBe(false);
      const spy = spyCompose(s);
      const next = JSON.parse(JSON.stringify(s.group.params.passes));
      next.find((p) => p.family === 'outline').visibility = 'both';
      setStack(s, next);
      expect(recompose(s).some((p) => P.isOccluded(p))).toBe(true);
      expect(spy.generate).toBe(1);
      next.find((p) => p.family === 'outline').visibility = 'hidden';
      setStack(s, next);
      recompose(s);
      expect(spy.generate).toBe(1);
    });

    it('a pen change re-pens only that pass; order sets the draw order; the eye drops it', () => {
      const s = buildSurfaceLockScene(V, { kind: 'two' });
      s.composeFull();
      const pens = V.SETTINGS.pens;
      const penB = pens[1] ? pens[1].id : 'pen-b';
      const stack = P.defaultStack(s.group.params, s.group._sceneAssembled);
      const outline = stack.find((p) => p.family === 'outline');
      outline.pen = penB;
      setStack(s, stack);
      let out = recompose(s);
      const outlines = out.filter((p) => P.familyOf(p) === 'outline');
      expect(outlines.length).toBeGreaterThan(0);
      expect(outlines.every((p) => p.meta.penId === penB)).toBe(true);
      expect(out.filter((p) => P.familyOf(p) === 'fill').every((p) => p.meta.penId !== penB)).toBe(true);
      // order: the outline pass first puts outlines first
      const reordered = [stack.find((p) => p.family === 'outline'), ...stack.filter((p) => p.family !== 'outline')];
      setStack(s, reordered);
      out = recompose(s);
      expect(P.familyOf(out[0])).toBe('outline');
      // eye: bypassed fill leaves no fill
      reordered.find((p) => p.family === 'fill').enabled = false;
      setStack(s, reordered);
      out = recompose(s);
      expect(out.some((p) => P.familyOf(p) === 'fill')).toBe(false);
    });

    it('a duplicated pass draws the family twice without sharing point objects', () => {
      const s = buildSurfaceLockScene(V, { kind: 'box' });
      const rawFills = s.composeFull().filter((p) => P.familyOf(p) === 'fill');
      const stack = P.defaultStack(s.group.params, s.group._sceneAssembled);
      const fill = stack.find((p) => p.family === 'fill');
      stack.push(P.newPass('fill', { name: 'Fill copy', pen: (V.SETTINGS.pens[1] || V.SETTINGS.pens[0]).id }));
      setStack(s, stack);
      const out = recompose(s);
      const fills = out.filter((p) => P.familyOf(p) === 'fill');
      expect(fill).toBeTruthy();
      expect(rawFills.length).toBeGreaterThan(0);
      expect(fills.length).toBe(rawFills.length * 2);
      const pts = new Set();
      let shared = 0;
      fills.forEach((p) => p.forEach((pt) => { if (pts.has(pt)) shared += 1; pts.add(pt); }));
      expect(shared).toBe(0);
    });

    it('hidden-only passes show the occluded lines, dashed, in their own pen', () => {
      const s = buildSurfaceLockScene(V, { kind: 'two', markSpace: 'pose' });
      s.composeFull();
      const penB = (V.SETTINGS.pens[1] || V.SETTINGS.pens[0]).id;
      const stack = [
        P.newPass('outline', { name: 'Outline' }),
        P.newPass('outline', { name: 'Hidden', visibility: 'hidden', pen: penB }),
      ];
      setStack(s, stack);
      const out = recompose(s);
      const hidden = out.filter((p) => P.isOccluded(p));
      expect(hidden.length).toBeGreaterThan(0);
      hidden.forEach((p) => { expect(p.meta.penId).toBe(penB); expect(Array.isArray(p.meta.strokeDash)).toBe(true); });
      expect(out.filter((p) => !P.isOccluded(p)).every((p) => p.meta.penId !== penB || penB === undefined)).toBe(true);
      // the first pass is visible-only: no occluded line in the first run of paths
      const firstPassCount = out.findIndex((p) => P.isOccluded(p));
      expect(firstPassCount).toBeGreaterThan(0);
    });

    it('asks the compose for occluded lines only when a pass wants them', () => {
      const a = { edgeStyles: undefined, objects: [] };
      const none = P.prepare(a, { passes: [P.newPass('fill')] });
      expect(none.assembled.edgeStyles).toBeUndefined();
      const some = P.prepare(a, { passes: [P.newPass('outline', { visibility: 'hidden' })] });
      expect(some.assembled.edgeStyles.hidden.hiddenTreatment).toBe('dash');
      expect(some.assembled.passes).toBeUndefined();
      expect(P.prepare(a, {}).passes).toBeNull();
    });
  });

  describe('tone masks', () => {
    it('light and shadow masks split a fill and together keep every mark point', () => {
      const s = buildSurfaceLockScene(V, { kind: 'sphere', ground: false });
      const base = s.composeFull();
      const baseFill = base.filter((p) => P.familyOf(p) === 'fill');
      const total = baseFill.reduce((n, p) => n + p.length, 0);
      expect(total).toBeGreaterThan(200);
      const stack = [P.newPass('fill', { name: 'Light', mask: 'light' }), P.newPass('fill', { name: 'Shadow', mask: 'shadow' })];
      setStack(s, stack);
      const out = recompose(s);
      const lightN = out.filter((p, i) => i < out.length).slice(0).length;
      expect(lightN).toBeGreaterThan(0);
      // measure each pass separately
      const count = (mask) => {
        setStack(s, [P.newPass('fill', { mask })]);
        return recompose(s).reduce((n, p) => n + p.length, 0);
      };
      const light = count('light'); const shadow = count('shadow');
      expect(light).toBeGreaterThan(0);
      expect(shadow).toBeGreaterThan(0);
      // a one-point run is not a stroke: at most a few points at a tone boundary drop
      expect(light + shadow).toBeLessThanOrEqual(total);
      expect(light + shadow).toBeGreaterThan(total * 0.98);
    });

    it('the light mask keeps the marks on the lit side', () => {
      const s = buildSurfaceLockScene(V, { kind: 'sphere', ground: false, legacySun: true });
      s.composeFull();
      const centroidX = (mask) => {
        setStack(s, [P.newPass('fill', { mask })]);
        let sx = 0; let n = 0;
        recompose(s).forEach((p) => p.forEach((pt) => { sx += pt.x; n += 1; }));
        return sx / n;
      };
      const light = centroidX('light'); const shadow = centroidX('shadow');
      expect(Math.abs(light - shadow)).toBeGreaterThan(2); // the two halves sit on different sides of the sphere
    });

    it('tone bands partition the marks', () => {
      const s = buildSurfaceLockScene(V, { kind: 'sphere', ground: false });
      const total = s.composeFull().filter((p) => P.familyOf(p) === 'fill').reduce((n, p) => n + p.length, 0);
      let sum = 0;
      [0, 1, 2].forEach((band) => {
        setStack(s, [P.newPass('fill', { mask: 'band', band, bands: 3 })]);
        sum += recompose(s).reduce((n, p) => n + p.length, 0);
      });
      expect(sum).toBeLessThanOrEqual(total);
      expect(sum).toBeGreaterThan(total * 0.97);
    });

    it('masks reuse the cached tone sampler (no second assembleScene on a pen edit)', () => {
      const s = buildSurfaceLockScene(V, { kind: 'sphere', ground: false });
      s.composeFull();
      setStack(s, [P.newPass('fill', { mask: 'shadow' })]);
      recompose(s);
      const spy = spyCompose(s);
      try {
        const next = JSON.parse(JSON.stringify(s.group.params.passes));
        next[0].pen = (V.SETTINGS.pens[1] || V.SETTINGS.pens[0]).id;
        setStack(s, next);
        recompose(s);
        expect(spy.assemble).toBe(0);
        expect(spy.generate).toBe(0);
      } finally { spy.restore(); }
    });
  });

  describe('style presets', () => {
    it('every preset builds a valid stack and is recognised again', () => {
      const pens = [{ id: 'p1' }, { id: 'p2' }];
      P.PRESETS.forEach((preset) => {
        const stack = P.presetStack(preset.id, pens);
        if (!preset.passes) { expect(stack).toBeNull(); return; }
        expect(stack.length).toBeGreaterThan(1);
        expect(P.matchPreset({ passes: stack }, pens)).toBe(preset.id);
      });
      expect(P.matchPreset({}, pens)).toBe('default');
      expect(P.matchPreset({ passes: [P.newPass('fill')] }, pens)).toBeNull();
    });

    it('Blueprint draws hidden lines dashed in the second pen and no fill', () => {
      const s = buildSurfaceLockScene(V, { kind: 'two', markSpace: 'pose' });
      s.composeFull();
      const pens = V.SETTINGS.pens;
      expect(pens.length).toBeGreaterThan(1);
      setStack(s, P.presetStack('blueprint', pens));
      const out = recompose(s);
      expect(out.some((p) => P.familyOf(p) === 'fill')).toBe(false);
      const hidden = out.filter((p) => P.isOccluded(p));
      expect(hidden.length).toBeGreaterThan(0);
      expect(hidden.every((p) => p.meta.penId === pens[1].id && p.meta.strokeDash)).toBe(true);
    });
  });
});
