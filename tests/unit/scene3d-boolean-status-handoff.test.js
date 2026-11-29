const { loadVecturaRuntime } = require('../helpers/load-vectura-runtime');
const S = require('../helpers/shadow-receive-scene');

describe('generate() boolean status handoff (feature-detected)', () => {
  let runtime; let V; let render;
  beforeAll(async () => { runtime = await loadVecturaRuntime(); V = runtime.window.Vectura; render = S.makeRender(V); });
  afterAll(() => runtime.cleanup());

  test('without a booleanStatus on the scene the result has none, and nothing throws', () => {
    const out = render({});
    expect(out.length).toBeGreaterThan(0);
    expect(out.booleanStatus).toBeUndefined();
  });

  test('scene.booleanStatus is exposed on the result (non-enumerable) and resetOpWarnings runs per compose', () => {
    const Scene = V.Scene3D.Scene;
    const orig = Scene.assembleScene;
    const calls = [];
    V.FillBoolean = V.FillBoolean || {};
    const origReset = V.FillBoolean.resetOpWarnings;
    V.FillBoolean.resetOpWarnings = () => calls.push('reset');
    Scene.assembleScene = (...a) => { const sc = orig(...a); sc.booleanStatus = { g1: 'empty' }; return sc; };
    try {
      const out = render({});
      expect(out.booleanStatus).toEqual({ g1: 'empty' });
      expect(Object.keys(out)).not.toContain('booleanStatus');
      expect(calls).toEqual(['reset']);
    } finally {
      Scene.assembleScene = orig;
      if (origReset) V.FillBoolean.resetOpWarnings = origReset; else delete V.FillBoolean.resetOpWarnings;
    }
  });
});
