#!/usr/bin/env node
/**
 * Captures tests/fixtures/harmonograph-merge/<old-id>.json: the geometry the OLD Pendula and Lissajous
 * layers drew on the default A4 document, for the 11 presets that became Harmonograph presets plus the
 * Lissajous parametric shape. The Harmonograph parity tests compare the converted presets to these.
 *
 *   node scripts/capture-harmonograph-merge-fixtures.js
 *
 * It needs the OLD pendula/lissajous algorithms, so it only works while they exist in the tree.
 * Each layer is built through the real path (engine.addLayer + the preset apply of the algo panel).
 */
const fs = require('fs');
const path = require('path');
const { loadVecturaRuntime } = require('../tests/helpers/load-vectura-runtime');
const { clone, applyPresetHeadless, layerPaths, PRESET_TABLE } = require('../tests/helpers/harmonograph-merge');

const OUT = path.resolve(__dirname, '../tests/fixtures/harmonograph-merge');
// Ramer-Douglas-Peucker with a 0.1 mm tolerance: keeps every path within 0.1 mm of the original while
// dropping the redundant samples of the dense curves (a blind stride downsample bows chords off a tight curve).
const RDP_TOLERANCE = 0.1;
const round = (v) => Math.round(v * 100) / 100;

const downsample = (pts) => {
  if (pts.length <= 2) return pts;
  const keep = new Uint8Array(pts.length);
  keep[0] = 1;
  keep[pts.length - 1] = 1;
  const stack = [[0, pts.length - 1]];
  while (stack.length) {
    const [lo, hi] = stack.pop();
    const a = pts[lo];
    const b = pts[hi];
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const len = Math.hypot(dx, dy);
    let best = -1;
    let bestD = RDP_TOLERANCE;
    for (let i = lo + 1; i < hi; i += 1) {
      const d = len > 0 ? Math.abs((pts[i].x - a.x) * dy - (pts[i].y - a.y) * dx) / len
        : Math.hypot(pts[i].x - a.x, pts[i].y - a.y);
      if (d > bestD) { bestD = d; best = i; }
    }
    if (best >= 0) { keep[best] = 1; stack.push([lo, best], [best, hi]); }
  }
  return pts.filter((_, i) => keep[i]);
};

(async () => {
  const runtime = await loadVecturaRuntime();
  const { window } = runtime;
  const { VectorEngine, ALGO_DEFAULTS, PARAMETRIC_SHAPES } = window.Vectura;
  fs.mkdirSync(OUT, { recursive: true });

  const write = (id, type, params, layer) => {
    const paths = layerPaths(layer);
    const total = paths.reduce((n, p) => n + p.length, 0);
    const doc = {
      oldId: id,
      layerType: type,
      paper: { width: 279.4, height: 215.9, note: 'app default document: Letter landscape' },
      params,
      pointCountBeforeDownsample: total,
      paths: paths.map((p) => downsample(p).map((pt) => [round(pt.x), round(pt.y)])),
    };
    fs.writeFileSync(path.join(OUT, `${id}.json`), `${JSON.stringify(doc)}\n`);
    console.log(id, type, 'paths', paths.length, 'points', total);
  };

  for (const [oldId] of PRESET_TABLE) {
    const type = oldId.split('-')[0];
    const engine = new VectorEngine();
    engine.layers = [];
    const id = engine.addLayer(type);
    const layer = engine.getLayerById(id);
    applyPresetHeadless(window, layer, oldId);
    engine.generate(id);
    const params = clone(layer.params);
    delete params.seed;
    write(oldId, type, params, layer);
  }

  // Parametric shape: the shape flyout writes entry.params over ALGO_DEFAULTS, then creates the layer.
  const shape = PARAMETRIC_SHAPES.find((s) => s.id === 'lissajous');
  const defs = ALGO_DEFAULTS[shape.algo];
  const saved = {};
  Object.keys(shape.params).forEach((k) => { saved[k] = defs[k]; defs[k] = shape.params[k]; });
  const engine = new VectorEngine();
  engine.layers = [];
  const lid = engine.addLayer(shape.algo);
  const layer = engine.getLayerById(lid);
  engine.generate(lid);
  const params = clone(layer.params);
  delete params.seed;
  Object.keys(saved).forEach((k) => { defs[k] = saved[k]; });
  write('shape-lissajous', 'lissajous', params, layer);
  runtime.cleanup();
})().catch((err) => { console.error(err); process.exit(1); });
