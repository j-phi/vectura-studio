#!/usr/bin/env node
/**
 * Generates tests/fixtures/mirror-migration/*.json: engine states at format
 * version 2 that hold legacy Mirror Modifier containers (layer-effects 3B).
 *
 *   node scripts/gen-mirror-migration-fixtures.js
 *
 * Each fixture is built with engine.addModifierLayer('mirror') (the legacy
 * container path, which stays in the engine as the geometry oracle) and saved
 * with formatVersion forced to 2, so opening it runs the container -> group
 * effect migration. tests/integration/mirror-migration.test.js opens each file
 * twice (v2 = migrated, v3 = legacy oracle) and compares the geometry.
 */
const fs = require('fs');
const path = require('path');
const { loadVecturaRuntime } = require('../tests/helpers/load-vectura-runtime');

const OUT = path.resolve(__dirname, '../tests/fixtures/mirror-migration');

const line = (over = {}) => ({ angle: 90, xShift: 0, yShift: 0, replacedSide: 'positive', ...over });

(async () => {
  const runtime = await loadVecturaRuntime();
  const { VectorEngine, Layer } = runtime.window.Vectura;
  fs.mkdirSync(OUT, { recursive: true });

  const fresh = () => {
    const engine = new VectorEngine();
    engine.layers = [];
    return engine;
  };

  // An asymmetric zigzag so a mirror visibly changes it.
  const zig = (x, y) => [
    [{ x, y }, { x: x + 18, y: y + 7 }, { x: x + 30, y: y - 6 }, { x: x + 44, y: y + 12 }],
    [{ x: x + 4, y: y + 22 }, { x: x + 36, y: y + 30 }],
  ];
  const leaf = (engine, id, parentId, x, y, over = {}) => {
    const l = new Layer(id, 'shape', over.name || id);
    l.parentId = parentId;
    l.params.curves = false;
    l.sourcePaths = zig(x, y);
    if (over.visible === false) l.visible = false;
    engine.layers.push(l);
    engine.generate(l.id);
    return l;
  };
  const container = (engine, id, parentId, mirrors, over = {}) => {
    const mid = engine.addModifierLayer('mirror');
    const m = engine.layers.find((l) => l.id === mid);
    m.id = id;
    m.name = over.name || id;
    m.parentId = parentId;
    m.modifier.mirrors = mirrors;
    if (over.enabled === false) m.modifier.enabled = false;
    return m;
  };
  const withType = (type, over) => {
    const M = runtime.window.Vectura.Modifiers;
    if (type === 'radial') return M.createRadialMirror(0, { count: 5, mode: 'dihedral', ...over });
    if (type === 'arc') return M.createArcMirror(0, { radius: 70, arcStart: -90, arcEnd: 90, ...over });
    if (type === 'wallpaper') return M.createWallpaperMirror(0, { group: 'p4m', tileWidth: 60, tileHeight: 60, ...over });
    return M.createMirrorLine(0, line(over));
  };
  const save = (name, engine) => {
    engine.computeAllDisplayGeometry();
    const state = engine.exportState();
    state.formatVersion = 2;
    fs.writeFileSync(path.join(OUT, `${name}.json`), `${JSON.stringify(state)}\n`);
    console.log('wrote', name, state.layers.length, 'layers');
  };
  const reset = () => { runtime.window.Vectura.SETTINGS.globalLayerCount = 0; };

  // 1-4: each axis type on one leaf.
  [['line', { angle: 60, xShift: 12 }], ['radial', { xShift: 4 }], ['arc', {}], ['wallpaper', {}]].forEach(([type, over]) => {
    reset();
    const e = fresh();
    container(e, 'mc', null, [withType(type, over)], { name: `Mirror ${type}` });
    leaf(e, 'leaf', 'mc', 150, 80);
    save(`${type}-leaf`, e);
  });

  // 5: 3-deep linear chain (exact merge).
  reset();
  let e = fresh();
  container(e, 'm1', null, [withType('line', { angle: 90, xShift: 10 })]);
  container(e, 'm2', 'm1', [withType('line', { angle: 0, yShift: -8 })]);
  container(e, 'm3', 'm2', [withType('line', { angle: 45 })]);
  leaf(e, 'leaf', 'm3', 160, 70);
  save('chain-3-deep', e);

  // 6: line then radial in a chain.
  reset();
  e = fresh();
  container(e, 'm1', null, [withType('line', { angle: 90 })]);
  container(e, 'm2', 'm1', [withType('radial', { count: 3 })]);
  leaf(e, 'leaf', 'm2', 170, 60);
  save('chain-line-radial', e);

  // 7: branching nested, commuting axes (vertical outer, horizontal inner).
  reset();
  e = fresh();
  container(e, 'm1', null, [withType('line', { angle: 90 })]);
  container(e, 'm2', 'm1', [withType('line', { angle: 0 })]);
  leaf(e, 'a', 'm2', 160, 60);
  leaf(e, 'b', 'm1', 40, 140);
  save('branching-commuting', e);

  // 8: branching nested, non-commuting axes.
  reset();
  e = fresh();
  container(e, 'm1', null, [withType('line', { angle: 90, xShift: 20 })]);
  container(e, 'm2', 'm1', [withType('line', { angle: 30, yShift: 10 })]);
  leaf(e, 'a', 'm2', 150, 60);
  leaf(e, 'b', 'm1', 40, 140);
  save('branching-noncommuting', e);

  // 9: masked group inside a mirror (mask source with a masked child).
  reset();
  e = fresh();
  container(e, 'm1', null, [withType('line', { angle: 90, xShift: -18 })]);
  const circle = [];
  circle.meta = { kind: 'circle', cx: 176, cy: 110, r: 30 };
  const maskParent = new Layer('mask-src', 'shape', 'Mask');
  maskParent.parentId = 'm1';
  maskParent.params.curves = false;
  maskParent.sourcePaths = [circle];
  maskParent.mask.enabled = true;
  e.layers.push(maskParent);
  e.generate(maskParent.id);
  const wave = new Layer('masked-wave', 'shape', 'Wave');
  wave.parentId = 'mask-src';
  wave.params.curves = false;
  wave.sourcePaths = [];
  for (let row = 0; row < 9; row += 1) {
    const y = 86 + row * 6;
    wave.sourcePaths.push([{ x: 148, y }, { x: 160, y: y + (row % 2 ? -4 : 4) }, { x: 176, y }, { x: 192, y: y + (row % 2 ? 4 : -4) }, { x: 204, y }]);
  }
  e.layers.push(wave);
  e.generate(wave.id);
  save('masked-group-inside-mirror', e);

  // 10: mirror inside a masked group.
  reset();
  e = fresh();
  const mask2 = new Layer('mask-src', 'shape', 'Mask');
  const circ2 = [];
  circ2.meta = { kind: 'circle', cx: 120, cy: 105, r: 60 };
  mask2.params.curves = false;
  mask2.sourcePaths = [circ2];
  mask2.mask.enabled = true;
  e.layers.push(mask2);
  e.generate(mask2.id);
  container(e, 'm1', 'mask-src', [withType('line', { angle: 90, xShift: -30 })]);
  leaf(e, 'leaf', 'm1', 100, 80);
  save('mirror-inside-masked-group', e);

  // 11/12: Morph inside Mirror, Mirror inside Morph.
  const morphKids = (eng, parent, ids) => ids.forEach((id, i) => {
    const l = new Layer(id, 'shape', id);
    l.parentId = parent;
    l.params.curves = false;
    const off = i * 30;
    l.sourcePaths = [[{ x: 150 + off, y: 70 }, { x: 190 + off, y: 70 }, { x: 190 + off, y: 110 }, { x: 150 + off, y: 110 }, { x: 150 + off, y: 70 }]];
    eng.layers.push(l);
    eng.generate(l.id);
  });
  reset();
  e = fresh();
  container(e, 'm1', null, [withType('line', { angle: 90, xShift: 5 })]);
  const mg = e.addModifierLayer('morph');
  e.layers.find((l) => l.id === mg).parentId = 'm1';
  morphKids(e, mg, ['k0', 'k1']);
  save('morph-inside-mirror', e);

  reset();
  e = fresh();
  const mg2 = e.addModifierLayer('morph');
  container(e, 'm1', mg2, [withType('line', { angle: 90, xShift: 5 })]);
  morphKids(e, 'm1', ['k0']);
  morphKids(e, mg2, ['k1']);
  save('mirror-inside-morph', e);

  // 13: disabled container.
  reset();
  e = fresh();
  container(e, 'm1', null, [withType('line', { angle: 60 })], { enabled: false });
  leaf(e, 'leaf', 'm1', 150, 80);
  save('disabled-container', e);

  // 14: hidden child next to a visible one.
  reset();
  e = fresh();
  container(e, 'm1', null, [withType('line', { angle: 90, xShift: 8 })]);
  leaf(e, 'shown', 'm1', 150, 60);
  leaf(e, 'hidden', 'm1', 60, 120, { visible: false });
  save('hidden-child', e);

  // 15: two axes in one container on an algorithm layer with a transform.
  reset();
  e = fresh();
  container(e, 'm1', null, [withType('line', { angle: 90 }), withType('radial', { count: 4 })]);
  const lid = e.addLayer('harmonograph');
  const lj = e.layers.find((l) => l.id === lid);
  lj.parentId = 'm1';
  lj.params.rotation = 25;
  lj.params.scaleX = 0.6;
  lj.params.posX = 60;
  e.generate(lid);
  save('multi-axis-algorithm-leaf', e);

  runtime.cleanup();
})().catch((err) => { console.error(err); process.exit(1); });
