/**
 * Per-object shadow Receive toggle and Cast gating for object-on-object shadows.
 *   shadow.receive: null = follow the scene default, true / false = override.
 *   An object whose Cast is Off never occludes another object.
 *   Boolean groups carry the toggles on the group def.
 */
const { loadVecturaRuntime } = require('../helpers/load-vectura-runtime');
const S = require('../helpers/shadow-receive-scene');

describe('shadow Receive / Cast toggles', () => {
  let runtime; let V; let render;
  beforeAll(async () => { runtime = await loadVecturaRuntime(); V = runtime.window.Vectura; render = S.makeRender(V); });
  afterAll(() => runtime.cleanup());

  const recvSig = (opts) => S.sig(S.fillsOf(render(opts), 'receiver'));
  const withShadow = (o, shadow) => ({ ...o, shadow });
  const base = () => [S.box('receiver'), S.sphere('caster')];

  test('anti-vacuity: the scene default ON changes the receiver', () => {
    expect(recvSig({ receive: true })).not.toBe(recvSig({ receive: false }));
  });

  test('receive:false on the receiver overrides a scene default of ON', () => {
    const objs = [withShadow(S.box('receiver'), { enabled: null, receive: false }), S.sphere('caster')];
    expect(recvSig({ receive: true, objects: objs })).toBe(recvSig({ receive: false }));
  });

  test('receive:true on the receiver works with the scene default OFF, and equals scene ON', () => {
    const objs = [withShadow(S.box('receiver'), { enabled: null, receive: true }), S.sphere('caster')];
    const forced = recvSig({ receive: false, objects: objs });
    expect(forced).not.toBe(recvSig({ receive: false }));
    expect(forced).toBe(recvSig({ receive: true }));
  });

  test('receive on the CASTER does not make the receiver receive', () => {
    const objs = [S.box('receiver'), withShadow(S.sphere('caster'), { enabled: null, receive: true })];
    expect(recvSig({ receive: false, objects: objs })).toBe(recvSig({ receive: false }));
  });

  test('a caster with Cast Off drops no shadow on another object', () => {
    const objs = [S.box('receiver'), withShadow(S.sphere('caster'), { enabled: false, receive: null })];
    expect(recvSig({ receive: true, objects: objs })).toBe(recvSig({ receive: false }));
  });

  test('Cast On and Auto are the same', () => {
    const on = [S.box('receiver'), withShadow(S.sphere('caster'), { enabled: true, receive: null })];
    expect(recvSig({ receive: true, objects: on })).toBe(recvSig({ receive: true }));
  });

  test('a light with castShadows:false lands no shadow on objects', () => {
    const lights = [{ ...S.SUN, castShadows: false }];
    expect(recvSig({ receive: true, lights })).toBe(recvSig({ receive: false, lights }));
  });

  test('defaults normalize to no receive key (inherit) and survive a JSON round trip', () => {
    const P = V.Scene3D.Params;
    const np = P.normalizeParams({ ...JSON.parse(JSON.stringify(V.ALGO_DEFAULTS.scene3d)), objects: base() });
    // Main's saved-file contract (kept): an inherit receive is simply absent, so a default file is byte-identical.
    expect(np.objects[0].shadow).toEqual({ enabled: null });
    const again = P.normalizeParams(JSON.parse(JSON.stringify(np)));
    expect(again.objects[0].shadow).toEqual({ enabled: null });
    expect(P.normalizeParams({ ...np, objects: [withShadow(base()[0], { receive: 'yes' }), base()[1]] }).objects[0].shadow.receive ?? null).toBe(null);
  });

  describe('boolean groups', () => {
    const groupObjs = () => [
      S.box('receiver'),
      S.sphere('a', { transform: S.T(-10, 50, 0) }),
      S.sphere('b', { transform: S.T(10, 50, 0) }),
    ];
    const groups = (shadow) => [{ id: 'g1', op: 'union', children: ['a', 'b'], ...(shadow ? { shadow } : {}) }];

    test('the group def keeps its toggles through normalize and omits them when inherit', () => {
      const P = V.Scene3D.Params;
      const mk = (shadow) => P.normalizeParams({
        ...JSON.parse(JSON.stringify(V.ALGO_DEFAULTS.scene3d)), objects: groupObjs(), groups: groups(shadow),
      }).groups[0];
      expect(mk({ enabled: false, receive: null }).shadow).toEqual({ enabled: false });
      expect('shadow' in mk(null)).toBe(false);
    });

    test('cast / receive lookup resolves a group id and the group primary id', () => {
      const P = V.Scene3D.Params;
      const np = P.normalizeParams({
        ...JSON.parse(JSON.stringify(V.ALGO_DEFAULTS.scene3d)), objects: groupObjs(), groups: groups({ enabled: false, receive: true }),
      });
      const t = V.Scene3D.ShadowReceive.resolveToggles(np);
      expect(t.castOf('g1')).toBe(false);
      expect(t.castOf('a')).toBe(false);   // primary of the group
      expect(t.castOf('b')).toBe(true);    // non-primary member keeps its own toggle
      expect(t.receiveOf('g1')).toBe(true);
      expect(t.receiveOf('receiver')).toBe(null);
    });

    test('a boolean group with Cast Off drops no shadow on the receiver', () => {
      const off = recvSig({ receive: false, objects: groupObjs(), groups: groups(null) });
      const on = recvSig({ receive: true, objects: groupObjs(), groups: groups(null) });
      expect(on).not.toBe(off);                                  // anti-vacuity
      expect(recvSig({ receive: true, objects: groupObjs(), groups: groups({ enabled: false }) })).toBe(off);
    });

    test('a boolean group with Receive Off ignores the scene default', () => {
      const objs = [S.box('receiver'), S.sphere('a', { transform: S.T(0, 50, 0) }), S.box('b', { transform: S.T(0, 15, 0) })];
      const g = [{ id: 'g1', op: 'union', children: ['receiver', 'b'], shadow: { receive: false } }];
      const caster = S.sphere('c', { transform: S.T(0, 50, 0) });
      const all = [objs[0], objs[2], caster];
      const withG = recvSig({ receive: true, objects: all, groups: g });
      const noG = recvSig({ receive: true, objects: all, groups: [] });
      expect(withG).not.toBe(noG);
    });
  });
});
