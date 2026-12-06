/**
 * Shared helpers for the Pendula + Lissajous -> Harmonograph merge tests and the fixture capture script.
 *
 * applyPresetHeadless mirrors the preset apply of the algo-config panel
 * (algo-config-panel.js applyPreset): the preset lands on what a NEW layer of that type gets,
 * never on the layer's current params. layerPaths reads the generated geometry of a layer
 * (before export transforms), flattened to plain {x, y} polylines.
 */
const clone = (value) => JSON.parse(JSON.stringify(value));
const KEEP = ['seed', 'posX', 'posY', 'scaleX', 'scaleY', 'rotation'];

const applyPresetHeadless = (window, layer, presetId) => {
  const V = window.Vectura;
  const preset = (V.PRESETS || []).find((p) => p.id === presetId && p.preset_system === layer.type);
  if (!preset) throw new Error(`preset ${presetId} not found for ${layer.type}`);
  const algoDefaults = V.ALGO_DEFAULTS[layer.type] ? clone(V.ALGO_DEFAULTS[layer.type]) : {};
  const factory = V.factoryParams(layer.type);
  const base = algoDefaults.preset && presetId === algoDefaults.preset ? factory : { ...factory, ...algoDefaults };
  const next = { ...base, ...clone(preset.params || {}) };
  KEEP.forEach((key) => { if (layer.params[key] !== undefined) next[key] = layer.params[key]; });
  next.preset = presetId;
  layer.params = next;
};

const layerPaths = (layer) =>
  (layer.paths || []).map((path) => (Array.isArray(path) ? path : []).map((pt) => ({ x: pt.x, y: pt.y })))
    .filter((path) => path.length > 1);

// Symmetric nearest-distance metric: for each point of A, the distance to the nearest SEGMENT of B.
const buildSegments = (paths) => {
  const segs = [];
  paths.forEach((path) => {
    for (let i = 1; i < path.length; i += 1) segs.push([path[i - 1], path[i]]);
  });
  return segs;
};
const distToSegment = (p, a, b) => {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len2 = dx * dx + dy * dy;
  let t = len2 > 0 ? ((p.x - a.x) * dx + (p.y - a.y) * dy) / len2 : 0;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy));
};
const oneWay = (aPaths, bPaths) => {
  const segs = buildSegments(bPaths);
  if (!segs.length) return { mean: Infinity, max: Infinity };
  // Coarse spatial grid keeps the 12000-sample paths fast.
  const CELL = 10;
  const grid = new Map();
  segs.forEach((s, idx) => {
    const x0 = Math.floor(Math.min(s[0].x, s[1].x) / CELL);
    const x1 = Math.floor(Math.max(s[0].x, s[1].x) / CELL);
    const y0 = Math.floor(Math.min(s[0].y, s[1].y) / CELL);
    const y1 = Math.floor(Math.max(s[0].y, s[1].y) / CELL);
    for (let gx = x0; gx <= x1; gx += 1) for (let gy = y0; gy <= y1; gy += 1) {
      const key = `${gx},${gy}`;
      if (!grid.has(key)) grid.set(key, []);
      grid.get(key).push(idx);
    }
  });
  const nearest = (p) => {
    const cx = Math.floor(p.x / CELL);
    const cy = Math.floor(p.y / CELL);
    let best = Infinity;
    for (let ring = 0; ring < 60; ring += 1) {
      for (let gx = cx - ring; gx <= cx + ring; gx += 1) for (let gy = cy - ring; gy <= cy + ring; gy += 1) {
        if (Math.max(Math.abs(gx - cx), Math.abs(gy - cy)) !== ring) continue;
        (grid.get(`${gx},${gy}`) || []).forEach((idx) => {
          const d = distToSegment(p, segs[idx][0], segs[idx][1]);
          if (d < best) best = d;
        });
      }
      // Anything in a farther ring is at least (ring) * CELL away from p.
      if (best <= ring * CELL) break;
    }
    return best;
  };
  let sum = 0;
  let max = 0;
  let n = 0;
  aPaths.forEach((path) => path.forEach((p) => {
    const d = nearest(p);
    sum += d;
    if (d > max) max = d;
    n += 1;
  }));
  return { mean: n ? sum / n : Infinity, max };
};
const symmetricDistance = (aPaths, bPaths) => {
  const ab = oneWay(aPaths, bPaths);
  const ba = oneWay(bPaths, aPaths);
  return { meanAB: ab.mean, maxAB: ab.max, meanBA: ba.mean, maxBA: ba.max,
    mean: Math.max(ab.mean, ba.mean), max: Math.max(ab.max, ba.max) };
};

// The 11 converted presets: old id -> new id.
const PRESET_TABLE = [
  ['pendula-default', 'harmonograph-pendula-classic'],
  ['pendula-breathing-orbit', 'harmonograph-breathing-orbit'],
  ['pendula-drift-star', 'harmonograph-drift-star'],
  ['pendula-pulsing-web', 'harmonograph-pulsing-web'],
  ['pendula-tidal-lissajous', 'harmonograph-tidal-lissajous'],
  ['lissajous-default', 'harmonograph-lissajous-classic'],
  ['lissajous-clover', 'harmonograph-clover'],
  ['lissajous-damped-knot', 'harmonograph-damped-knot'],
  ['lissajous-figure-eight', 'harmonograph-figure-eight'],
  ['lissajous-star', 'harmonograph-lissajous-star'],
  ['lissajous-trefoil', 'harmonograph-trefoil'],
];

module.exports = { clone, applyPresetHeadless, layerPaths, symmetricDistance, PRESET_TABLE };
