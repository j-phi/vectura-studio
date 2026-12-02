const { loadSurfaceLockRuntime, buildSurfaceLockScene } = require('../helpers/surface-lock-scene');

// Wave 2 pass stack: echo (offset copies) and jitter (smooth hand drift) are pure post-passes on the composed lines.

describe('Scene3D pass echo and jitter', () => {
  let rt; let V; let P;
  beforeAll(async () => { rt = await loadSurfaceLockRuntime(); V = rt.V; P = V.Scene3D.Passes; });
  afterAll(() => rt && rt.cleanup());

  const mk = (pts, meta) => { const a = pts.map(([x, y]) => ({ x, y, z: 0 })); a.meta = { kind: 'sceneFill', ...(meta || {}) }; return a; };
  const line2 = () => mk([[10, 10], [40, 20]]);
  const long = () => mk(Array.from({ length: 40 }, (_, i) => [10 + i * 2, 30 + Math.sin(i / 5) * 4]));
  const run = (paths, over) => P.assemble(paths, [P.newPass('fill', over)], {});

  it('echo adds N offset copies along the echo angle and leaves the original', () => {
    const src = [line2()];
    const out = run(src, { echo: 2, echoOffset: 1, echoAngle: 0 });
    expect(out.length).toBe(3);
    expect(out[0][0].x).toBe(10);
    expect(out[1][0].x).toBeCloseTo(11, 6);
    expect(out[2][0].x).toBeCloseTo(12, 6);
    expect(out[2][0].y).toBeCloseTo(10, 6);
    expect(src[0][0].x).toBe(10); // the composed path is never mutated
  });
  it('echo 0 and jitter 0 is the wave 1 pass (same array when nothing changes)', () => {
    const src = [line2()];
    expect(run(src, {})).toBe(src);
  });
  it('jitter is deterministic per seed and differs between seeds', () => {
    const a = run([long(), line2()], { jitter: 1, jitterSeed: 3 });
    const b = run([long(), line2()], { jitter: 1, jitterSeed: 3 });
    const c = run([long(), line2()], { jitter: 1, jitterSeed: 4 });
    expect(JSON.stringify(a)).toBe(JSON.stringify(b));
    expect(JSON.stringify(a)).not.toBe(JSON.stringify(c));
  });
  it('jitter keeps a straight line straight and a long path smooth (no zigzag)', () => {
    const out = run([line2(), long()], { jitter: 1.5, jitterSeed: 2 });
    expect(out[0].length).toBe(2);
    const o = long(); const j = out[1];
    let maxStep = 0;
    for (let i = 1; i < j.length; i++) {
      const d0 = { x: j[i].x - o[i].x, y: j[i].y - o[i].y }; const d1 = { x: j[i - 1].x - o[i - 1].x, y: j[i - 1].y - o[i - 1].y };
      maxStep = Math.max(maxStep, Math.hypot(d0.x - d1.x, d0.y - d1.y));
    }
    expect(maxStep).toBeLessThan(0.7); // points 2 mm apart drift together (slope < 0.35)
    expect(Math.hypot(j[0].x - o[0].x, j[0].y - o[0].y)).toBeGreaterThan(0);
  });
  it('anchors follow a rigid echo shift', () => {
    const p = mk([[0, 0], [5, 5], [10, 0]], { anchors: [{ x: 0, y: 0 }, { x: 10, y: 0, out: { x: 12, y: 1 } }], closed: false });
    const out = run([p], { echo: 1, echoOffset: 2, echoAngle: 0 });
    expect(out[1].meta.anchors[1].x).toBeCloseTo(12, 6);
    expect(out[1].meta.anchors[1].out.x).toBeCloseTo(14, 6);
    expect(p.meta.anchors[1].x).toBe(10);
  });
  it('normalizes and bounds echo / jitter on a saved pass', () => {
    const q = P.newPass('fill', { echo: 99, jitter: -3, echoOffset: 50 });
    expect(q.echo).toBe(4); expect(q.jitter).toBe(0); expect(q.echoOffset).toBe(5);
    expect(P.normalizePasses([{ family: 'fill', id: 'a' }])[0].echo).toBe(0);
  });
  it('an echo / jitter edit does not recompose the scene', () => {
    const s = buildSurfaceLockScene(V, { kind: 'sphere', markSpace: 'surface', mapper: 'hatch' });
    s.composeFull();
    const set = (over) => { s.group.params.passes = [P.newPass('fill', over)]; s.eng.computeAllDisplayGeometry(); return s.group.scenePaths || []; };
    const base = set({}).length;
    const c0 = s.eng.sceneComposeStats.composes;
    expect(set({ echo: 2, jitter: 0.8 }).length).toBeGreaterThanOrEqual(base * 3 - 0);
    expect(s.eng.sceneComposeStats.composes).toBe(c0);
  });
});
