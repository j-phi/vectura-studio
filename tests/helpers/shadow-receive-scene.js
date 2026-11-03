// Shared fixture for the object-on-object shadow tests: a sphere floating over a
// box under a sun, rendered through the real scene3d.generate() pipeline.
const clone = (val) => JSON.parse(JSON.stringify(val));

const BOUNDS = { width: 320, height: 260, m: 10, dW: 300, dH: 240, penWidth: 0.3, truncate: 4 };
const CAMERA = { projection: 'orthographic', yaw: -25, pitch: 35, roll: 0, cameraDistance: 620, focalLength: 520, zoom: 1 };
const SUN = { id: 'sun', type: 'directional', azimuth: 135, elevation: 55, intensity: 1, castShadows: true };

const T = (x, y, z) => ({ x, y, z, yaw: 0, pitch: 0, roll: 0, scale: 1 });
const box = (id, extra = {}) => ({
  id, name: id, primitive: 'box', params: { sx: 70, sy: 30, sz: 70 }, transform: T(0, 15, 0), visibility: 'solid', ...extra,
});
const sphere = (id, extra = {}) => ({
  id, name: id, primitive: 'sphere', params: { radius: 12, detail: 20 }, transform: T(0, 50, 0), visibility: 'solid', ...extra,
});

const makeRender = (V) => (opts = {}) => {
  const Params = V.Scene3D.Params;
  const p = clone(V.ALGO_DEFAULTS.scene3d);
  p.seed = 1;
  p.camera = { ...clone(CAMERA), ...(opts.camera || {}) };
  p.ground = { enabled: !!opts.ground };
  p.backdrop = { enabled: false };
  p.objects = clone(opts.objects || [box('receiver'), sphere('caster')]);
  p.groups = clone(opts.groups || []);
  p.lights = clone(opts.lights || [SUN]);
  p.tone = { enabled: true, bands: 4, thresholds: [0.25, 0.5, 0.75], ladder: [0.2, 0.4, 0.65, 0.9], ...(opts.tone || {}) };
  const style = opts.style || { penId: null, mapper: 'hatch', params: { fillAngle: 0, fillDensity: 80, toneLaw: 'ladder' } };
  const byObject = {};
  p.objects.forEach((o) => { byObject[o.id] = clone(style); });
  p.styleTable = { scene: clone(style), byObject, byFace: {} };
  p.shadow = { ...p.shadow, shadowReceiveOnObjects: !!opts.receive, ...(opts.shadow || {}) };
  const np = Params.normalizeParams(p);
  return V.AlgorithmRegistry.scene3d.generate(
    Params.collectSceneParams(np, []), new V.SeededRNG(1), new V.SimpleNoise(1), BOUNDS,
  ) || [];
};

const fillsOf = (paths, objectId) => paths.filter((q) => q.meta && q.meta.kind === 'sceneFill'
  && q.meta.sceneTarget && q.meta.sceneTarget.objectId === objectId);
const pts = (q) => (q.points || q);
const sig = (paths) => JSON.stringify(paths.map((q) => pts(q).map((pt) => [
  Math.round(pt.x * 1000) / 1000, Math.round(pt.y * 1000) / 1000,
])));
const inkLength = (paths) => paths.reduce((sum, q) => {
  const a = pts(q);
  let l = 0;
  for (let i = 1; i < a.length; i++) l += Math.hypot(a[i].x - a[i - 1].x, a[i].y - a[i - 1].y);
  return sum + l;
}, 0);

module.exports = { BOUNDS, CAMERA, SUN, T, box, sphere, makeRender, fillsOf, sig, inkLength, clone, pts };
