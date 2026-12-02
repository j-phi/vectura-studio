const { loadSurfaceLockRuntime, buildSurfaceLockScene } = require('../helpers/surface-lock-scene');

// Wave 2 pass stack, level hatching: generator tagging (primary vs crossing hatch), the hatch-layer filter on a fill pass,
// and a tone test that includes real light occlusion (objects shade each other). None of it is a compose input.

describe('Scene3D level hatching', () => {
  let rt; let V; let P;
  beforeAll(async () => { rt = await loadSurfaceLockRuntime(); V = rt.V; P = V.Scene3D.Passes; });
  afterAll(() => rt && rt.cleanup());

  const fillsOf = (paths) => paths.filter((p) => P.familyOf(p) === 'fill');
  const crossOf = (paths) => fillsOf(paths).filter((p) => P.hatchLayerOf(p) === 'cross');
  const stackOf = (s, over) => { s.group.params.passes = over; s.eng.computeAllDisplayGeometry(); return s.group.scenePaths || []; };

  describe('generator tagging', () => {
    it('a crosshatch fill tags its crossing family on the pose path', () => {
      const s = buildSurfaceLockScene(V, { kind: 'sphere', markSpace: 'pose', mapper: 'crosshatch' });
      const paths = s.composeFull();
      expect(fillsOf(paths).length).toBeGreaterThan(20);
      expect(crossOf(paths).length).toBeGreaterThan(5);
      expect(crossOf(paths).length).toBeLessThan(fillsOf(paths).length);
    });
    it('a crosshatch fill tags its crossing family on the surface-locked path', () => {
      const s = buildSurfaceLockScene(V, { kind: 'sphere', markSpace: 'surface', mapper: 'crosshatch' });
      const paths = s.composeFull();
      expect(crossOf(paths).length).toBeGreaterThan(5);
      expect(crossOf(paths).length).toBeLessThan(fillsOf(paths).length);
    });
    it('a faceted crosshatch tags its crossing family', () => {
      const s = buildSurfaceLockScene(V, { kind: 'box', markSpace: 'pose', mapper: 'crosshatch' });
      expect(crossOf(s.composeFull()).length).toBeGreaterThan(3);
    });
    it('a single hatch has no crossing family (primary lines are never stamped)', () => {
      const s = buildSurfaceLockScene(V, { kind: 'sphere', markSpace: 'surface', mapper: 'hatch', style: { fillDensity: 50 } });
      const paths = s.composeFull();
      expect(fillsOf(paths).some((p) => p.meta && p.meta.hatchFam)).toBe(false);
    });
  });

  describe('hatch layer on a pass', () => {
    it('splits the fill into primary and crossing without losing a line', () => {
      const s = buildSurfaceLockScene(V, { kind: 'sphere', markSpace: 'surface', mapper: 'crosshatch' });
      const base = fillsOf(s.composeFull());
      const both = P.newPass('fill', { layer: 'any' });
      const prim = fillsOf(stackOf(s, [P.newPass('fill', { layer: 'primary' })]));
      const cross = fillsOf(stackOf(s, [P.newPass('fill', { layer: 'cross' })]));
      expect(prim.length + cross.length).toBe(base.length);
      expect(cross.length).toBeGreaterThan(0);
      expect(cross.every((p) => p.meta.hatchFam > 0)).toBe(true);
      expect(prim.every((p) => !(p.meta && p.meta.hatchFam))).toBe(true);
      expect(both.layer).toBe('any');
    });
    it('a layer or pen edit does not recompose the scene', () => {
      const s = buildSurfaceLockScene(V, { kind: 'sphere', markSpace: 'surface', mapper: 'crosshatch' });
      s.composeFull();
      stackOf(s, [P.newPass('fill', { layer: 'primary' })]);
      const c0 = s.eng.sceneComposeStats.composes;
      stackOf(s, [P.newPass('fill', { layer: 'cross' }), P.newPass('fill', { layer: 'primary', pen: (V.SETTINGS.pens || [])[0].id })]);
      expect(s.eng.sceneComposeStats.composes).toBe(c0);
    });
    it('a pass saved without a layer or occlusion is the wave 1 pass', () => {
      const old = P.normalizePasses([{ family: 'fill', id: 'a', mask: 'light' }])[0];
      expect(old.layer).toBe('any');
      expect(old.occlusion).toBe(false);
    });
    it('the Level hatching style builds primary and crossing level passes with occlusion on', () => {
      const stack = P.presetStack('level-hatching', [{ id: 'p1' }, { id: 'p2' }]);
      const fills = stack.filter((p) => p.family === 'fill');
      expect(fills.map((p) => p.layer)).toEqual(['primary', 'cross']);
      expect(fills.every((p) => p.occlusion && p.mask === 'shadow')).toBe(true);
      expect(fills[0].threshold).toBeGreaterThan(fills[1].threshold);
      expect(P.matchPreset({ passes: stack }, [{ id: 'p1' }, { id: 'p2' }])).toBe('level-hatching');
    });
  });

  describe('light occlusion in the tone test', () => {
    const twoLit = () => {
      const s = buildSurfaceLockScene(V, { kind: 'two', markSpace: 'pose', mapper: 'hatch' });
      s.composeFull();
      const group = s.group;
      const bounds = { width: s.eng.currentProfile.width, height: s.eng.currentProfile.height };
      return { s, assembled: group._sceneAssembled, bounds };
    };
    it('objects shade each other: the occluded sampler is darker somewhere the plain one is lit', () => {
      const { assembled, bounds } = twoLit();
      // a low sun from the side so the sphere and the box fall across each other
      const a = JSON.parse(JSON.stringify(assembled));
      a.lights = [{ type: 'directional', azimuth: 90, elevation: 12, intensity: 1, castShadows: true }];
      const plain = P.buildToneSampler(a, bounds, { occlusion: false });
      const occ = P.buildToneSampler(a, bounds, { occlusion: true });
      expect(occ.occluded).toBe(true);
      let darker = 0; let lighter = 0;
      for (let y = 0; y < bounds.height; y += 1) {
        for (let x = 0; x < bounds.width; x += 1) {
          const d = occ.at(x, y) - plain.at(x, y);
          if (d < -0.2) darker += 1; else if (d > 0.01) lighter += 1;
        }
      }
      expect(darker).toBeGreaterThan(50);
      expect(lighter).toBe(0);
    });
    it('a scene with one object has nothing to occlude (same tone)', () => {
      const s = buildSurfaceLockScene(V, { kind: 'sphere', markSpace: 'pose' });
      s.composeFull();
      const bounds = { width: 320, height: 220 };
      const plain = P.buildToneSampler(s.group._sceneAssembled, bounds, { occlusion: false });
      const occ = P.buildToneSampler(s.group._sceneAssembled, bounds, { occlusion: true });
      let diff = 0;
      for (let y = 0; y < 220; y += 3) for (let x = 0; x < 320; x += 3) if (Math.abs(occ.at(x, y) - plain.at(x, y)) > 0.02) diff += 1;
      expect(diff).toBe(0);
    });
    it('a draft sampler uses a coarser grid than the full one', () => {
      const { assembled, bounds } = twoLit();
      expect(P.buildToneSampler(assembled, bounds, { occlusion: true, draft: true }).cell)
        .toBeGreaterThan(P.buildToneSampler(assembled, bounds, { occlusion: true }).cell);
    });
    it('an occluded mask pass keeps fewer light lines than the plain mask on a shaded scene', () => {
      const s = buildSurfaceLockScene(V, { kind: 'two', markSpace: 'pose', mapper: 'hatch' });
      s.group.params.lights = [{ type: 'directional', azimuth: 90, elevation: 12, intensity: 1, castShadows: true }];
      s.composeFull();
      const len = (paths) => paths.reduce((n, p) => n + p.length, 0);
      const light = (occlusion) => len(fillsOf(stackOf(s, [P.newPass('fill', { mask: 'light', occlusion })])));
      const plain = light(false); const occ = light(true);
      expect(occ).toBeLessThan(plain);
    });
  });
});
