/** Receive ON must stay within 2x the cast-only cost for 10 mixed objects (CPU time ratio, not wall). */
const { loadVecturaRuntime } = require('../helpers/load-vectura-runtime');
const S = require('../helpers/shadow-receive-scene');

test('10 mixed objects: Receive ON costs at most 2x the cast-shadow-only render (CPU time)', async () => {
  const rt = await loadVecturaRuntime(); const V = rt.window.Vectura; const render = S.makeRender(V);
  const prims = ['box', 'sphere', 'cylinder', 'cone', 'torus', 'box', 'sphere', 'torus', 'cylinder', 'cone'];
  const objects = prims.map((pr, i) => ({ id: `o${i}`, name: `o${i}`, primitive: pr,
    params: pr === 'torus' ? { sx: 18, sy: 6, sz: 18, detail: 14 } : (pr === 'sphere' ? { radius: 12, detail: 14 } : { sx: 20, sy: 20, sz: 20, detail: 14 }),
    transform: S.T(((i % 5) - 2) * 38, 15 + (i > 4 ? 40 : 0), (i > 4 ? 20 : -20)), visibility: 'solid' }));
  const cpu = (fn) => { const a = process.cpuUsage(); fn(); const b = process.cpuUsage(a); return (b.user + b.system) / 1000; };
  render({ objects });
  const best = (o) => Math.min(...[0, 1, 2].map(() => cpu(() => render({ objects, ...o }))));
  const castOnly = best({ receive: false, ground: true });
  const receive = best({ receive: true, ground: true });
  expect(receive / castOnly).toBeLessThan(2);
  rt.cleanup();
}, 300000);
