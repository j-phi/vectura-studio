import { describe, it, expect, beforeAll, afterAll } from 'vitest';

const { loadVecturaRuntime } = require('../helpers/load-vectura-runtime');
const { SCENE3D_FILES } = require('../helpers/runtime-profiles');
const { buildSurfaceLockScene, signature } = require('../helpers/surface-lock-scene');

// Wave 4 scene3d lane: the shared-screen hatch fill law. Off or absent, the ink is what it was.

describe('Scene3D w4: shared-screen hatch fill law', () => {
  let runtime; let V; let SH; let Passes;
  beforeAll(async () => {
    runtime = await loadVecturaRuntime({ profile: 'feature', files: [...SCENE3D_FILES, 'src/core/algorithms/stroke-font.js'] });
    V = runtime.window.Vectura;
    SH = V.Scene3D.SharedHatch; Passes = V.Scene3D.Passes;
  });
  afterAll(() => runtime && runtime.cleanup());

  const helpers = () => ({ familyOf: Passes.familyOf, isOccluded: Passes.isOccluded });

  describe('module', () => {
    it('is absent unless enabled, clamps numbers, and defaults to a graded density', () => {
      expect(SH.normalize(undefined)).toBeNull();
      expect(SH.normalize({ enabled: false })).toBeNull();
      const n = SH.normalize({ enabled: true, spacing: 0, angle: 999, classes: { dark: { every: 99, angle: 500 } } });
      expect(n.spacing).toBe(SH.SPACING_MIN);
      expect(n.angle).toBe(180);
      expect(n.classes.dark).toMatchObject({ every: SH.EVERY_MAX, angle: 90 });
      const d = SH.normalize({ enabled: true });
      expect(d.classes.lit.every).toBeGreaterThan(d.classes.dark.every);
    });

    it('every class draws every Nth line of ONE lattice: line positions are shared across classes', () => {
      // a flat field: left half dark, right half lit, no shadow
      const field = { at: (x) => (x < 50 ? 0.9 : 0.1) };
      const spec = SH.normalize({ enabled: true, angle: 90, spacing: 2, classes: { lit: { every: 2 }, shade: { every: 0 }, dark: { every: 1 }, shadow: { every: 0 } } });
      const { paths } = SH.apply([], field, spec, helpers(), { width: 100, height: 40 });
      const dark = paths.filter((p) => p.meta.sharedHatch === 'dark');
      const lit = paths.filter((p) => p.meta.sharedHatch === 'lit');
      expect(dark.length).toBeGreaterThan(20);
      expect(lit.length).toBeGreaterThan(10);
      // angle 90: vertical lines, x = k * 2. Dark keeps every line, lit every second one, all on the same lattice.
      const xs = (list) => list.map((p) => p[0].x);
      xs(dark).forEach((x) => expect(Math.abs(x / 2 - Math.round(x / 2))).toBeLessThan(1e-6));
      xs(lit).forEach((x) => expect(Math.abs(x / 4 - Math.round(x / 4))).toBeLessThan(1e-6));
      expect(dark.every((p) => p.every((q) => q.x < 50.6))).toBe(true);
      expect(lit.every((p) => p.every((q) => q.x > 49.4))).toBe(true);
      // the run edge is bisected to a fraction of a sample step
      const edgeDark = Math.max(...xs(dark));
      expect(edgeDark).toBeLessThan(50);
    });

    it('cuts a line where the class changes, so faces and shadow never overlap', () => {
      const field = { at: (x, y) => (y > 20 ? 0.9 : NaN) };
      const ring = [{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 20 }, { x: 0, y: 20 }];
      const sh = [Object.assign([{ x: 0, y: 0 }, { x: 1, y: 1 }], { meta: { kind: 'sceneFill', sceneTarget: { regionClass: 'castShadow', objectId: 'ground', pickPolygon: ring } } })];
      const spec = SH.normalize({ enabled: true, angle: 90, spacing: 5, classes: { dark: { every: 1 }, shadow: { every: 1 } } });
      const { paths } = SH.apply(sh, field, spec, helpers(), { width: 100, height: 40 });
      const shadow = paths.filter((p) => p.meta.sharedHatch === 'shadow');
      const dark = paths.filter((p) => p.meta.sharedHatch === 'dark');
      expect(shadow.length).toBeGreaterThan(10);
      expect(dark.length).toBeGreaterThan(10);
      shadow.forEach((p) => p.forEach((q) => expect(q.y).toBeLessThanOrEqual(20.01)));
      dark.forEach((p) => p.forEach((q) => expect(q.y).toBeGreaterThanOrEqual(19.9)));
      // the old shadow ink is gone
      expect(paths.some((p) => p.meta && !p.meta.sharedHatch && p.meta.sceneTarget.regionClass === 'castShadow')).toBe(false);
    });

    it('a class angle offset moves that class off the shared family; pen is carried', () => {
      const field = { at: () => 0.9 };
      const spec = SH.normalize({ enabled: true, angle: 0, spacing: 4, classes: { dark: { every: 1, angle: 90, pen: 'pen-x' }, lit: { every: 0 }, shade: { every: 0 }, shadow: { every: 0 } } });
      const { paths } = SH.apply([], field, spec, helpers(), { width: 40, height: 40 });
      expect(paths.length).toBeGreaterThan(5);
      expect(paths.every((p) => p.meta.penId === 'pen-x')).toBe(true);
      // angle 0 + 90 = vertical lines
      expect(paths.every((p) => Math.abs(p[0].x - p[p.length - 1].x) < 1e-6)).toBe(true);
    });

    it('raises a too-fine spacing and says so', () => {
      const field = { at: () => 0.9 };
      const spec = SH.normalize({ enabled: true, angle: 0, spacing: 0.4, classes: { dark: { every: 1 } } });
      const res = SH.apply([], field, spec, helpers(), { width: 4000, height: 4000 });
      expect(res.notice).toMatch(/Spacing/);
    });

    it('keeps outlines, hidden fill and the ground edges', () => {
      const edge = Object.assign([{ x: 0, y: 0 }, { x: 5, y: 5 }], { meta: { kind: 'sceneEdge', sceneTarget: { edgeClass: 'silhouette' } } });
      const hidden = Object.assign([{ x: 0, y: 0 }, { x: 5, y: 5 }], { meta: { kind: 'sceneFill', sceneTarget: { occluded: true } } });
      const vis = Object.assign([{ x: 0, y: 0 }, { x: 5, y: 5 }], { meta: { kind: 'sceneFill', sceneTarget: { occluded: false } } });
      const spec = SH.normalize({ enabled: true });
      const { paths } = SH.apply([edge, hidden, vis], { at: () => NaN }, spec, helpers(), { width: 20, height: 20 });
      expect(paths).toEqual([edge, hidden]);
    });
  });

  describe('on a real scene', () => {
    const profile = { width: 320, height: 220, name: 'w4' };
    const scene = (opts) => buildSurfaceLockScene(V, { kind: 'two', profile, ...(opts || {}) });
    const compose = (s) => { s.eng.invalidateSceneCompose(s.group); s.eng.computeAllDisplayGeometry(); return s.eng.getLayerById(s.gid).scenePaths || []; };

    it('off or absent is the existing ink, byte for byte', () => {
      const s = scene();
      const base = compose(s);
      expect(s.eng._w3Spec(s.group)).toBeNull();
      s.group.params.sharedHatch = { enabled: false };
      const out = compose(s);
      expect(signature(out)).toBe(signature(base));
      expect(s.eng._w3Spec(s.group)).toBeNull();
      expect(s.group._scenePassesActive).toBe(false);
    });

    it('on, faces and cast shadow share one lattice and the scene lines are kept', () => {
      const s = scene();
      const base = compose(s);
      s.group.params.sharedHatch = { enabled: true, angle: 45, spacing: 2 };
      const out = compose(s);
      const shared = out.filter((p) => p.meta && p.meta.sharedHatch);
      const classes = new Set(shared.map((p) => p.meta.sharedHatch));
      expect(shared.length).toBeGreaterThan(50);
      expect(classes.has('shadow')).toBe(true);
      expect(classes.size).toBeGreaterThanOrEqual(2);
      // one family: every line lies on 45 degrees, offsets are multiples of the spacing
      shared.forEach((p) => {
        const a = p[0]; const b = p[p.length - 1];
        const ang = (Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI;
        expect(Math.abs(((ang % 180) + 180) % 180 - 45)).toBeLessThan(0.01);
        const off = (-Math.sin(Math.PI / 4)) * a.x + Math.cos(Math.PI / 4) * a.y;
        expect(Math.abs(off / 2 - Math.round(off / 2))).toBeLessThan(1e-6);
      });
      // edges are untouched; the old shadow hatch and the old fill are gone
      const edges = (list) => list.filter((p) => p.meta && p.meta.kind === 'sceneEdge');
      expect(signature(edges(out))).toBe(signature(edges(base)));
      expect(out.some((p) => p.meta && p.meta.sceneTarget && p.meta.sceneTarget.regionClass === 'castShadow' && !p.meta.sharedHatch)).toBe(false);
      expect(s.group._scenePassesActive).toBe(true);
    });

    it('turning it off again restores the original ink', () => {
      const s = scene();
      const base = compose(s);
      s.group.params.sharedHatch = { enabled: true };
      compose(s);
      delete s.group.params.sharedHatch;
      expect(signature(compose(s))).toBe(signature(base));
    });
  });
});
