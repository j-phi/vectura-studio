/*
 * Shared body of tests/integration/control-sweep-roster-*.test.js (punchlist w4 control audit).
 *
 * Every algorithm type gets a fresh layer; every control in its Algorithm Configuration panel is driven through
 * the DOM from the same baseline (tests/helpers/control-sweep.js). A control must change layer.params AND the
 * generated geometry, unless tests/fixtures/control-sweep-expected.json lists it with the reason it legitimately
 * does not (gated by another setting, saturated, needs an image, a view-only control, ...). A new control that
 * does nothing, or a listed one that starts writing nothing to params, fails here.
 *
 * Shards: a test file is the CI shard unit, so the roster is split into SHARD_COUNT files by index.
 */
const fs = require('fs');
const path = require('path');
const { loadVecturaRuntime } = require('./load-vectura-runtime');
const { create: createSweep } = require('./control-sweep');

const SHARD_COUNT = 5;
const EXPECTED_PATH = path.join(__dirname, '..', 'fixtures', 'control-sweep-expected.json');

// type -> reason. Not swept here; each has its own suite.
const SKIP = {
  scene3d: 'bespoke 3D Scene panel; the scene composes through a worker bake (hold-bakes), covered by the scene3d suites',
  object3d: 'scene-tree leaf; draws through its scene group (scene3d suites)',
  booleanGroup3d: 'scene-tree container; draws through its scene group (scene3d suites)',
  sceneLight3d: 'scene-tree light; no geometry of its own (scene3d suites)',
  sceneGround3d: 'scene-tree ground; no geometry of its own (scene3d suites)',
  group: 'not an algorithm (layer group)',
  shape: 'manual shape layer; no algorithm panel controls beyond Post-Processing',
  svgDistort: 'needs an imported SVG source; generates nothing headless',
  codeSketch: 'sketches run only in a Web Worker; jsdom has none',
};

const rosterTypes = (Vectura) => Object.keys(Vectura.ALGO_DEFAULTS).filter((t) => !SKIP[t]).sort();

const readExpected = () => JSON.parse(fs.readFileSync(EXPECTED_PATH, 'utf8'));

const FULL_STACK = { includeRenderer: true, includeUi: true, includeApp: true, includeMain: false, useIndexHtml: true };

const defineRosterShard = (shard) => {
  describe(`control sweep roster, shard ${shard + 1}/${SHARD_COUNT}`, () => {
    let runtime;
    let sweep;
    let types = [];
    const expected = readExpected();

    beforeAll(async () => {
      runtime = await loadVecturaRuntime(FULL_STACK);
      runtime.window.app = new runtime.window.Vectura.App();
      sweep = createSweep(runtime.window);
      types = rosterTypes(runtime.window.Vectura).filter((_, i) => i % SHARD_COUNT === shard);
    }, 60000);
    afterAll(() => { runtime?.cleanup?.(); runtime = null; });

    test('every control changes params and output, or is listed with a reason', async () => {
      expect(types.length).toBeGreaterThan(0);
      const failures = [];
      const dump = {};
      for (const type of types) {
        const { controls } = await sweep.sweepType(type, { fast: true });
        const allowed = expected.types[type] || {};
        expect(controls.length, `${type} has no drivable controls`).toBeGreaterThan(0);
        controls.forEach((c) => {
          if (c.status === 'ok') return;
          dump[type] = dump[type] || {};
          dump[type][c.key] = `${c.status} [${(c.keys || []).join(',')}]`;
          if (!allowed[c.key]) failures.push(`${type} ${c.key}: ${c.status}${c.keys && c.keys.length ? ` [${c.keys.join(',')}]` : ''}${c.error ? ` ${c.error}` : ''}`);
        });
      }
      if (process.env.CONTROL_SWEEP_DUMP) {
        fs.writeFileSync(`${process.env.CONTROL_SWEEP_DUMP}.${shard}.json`, JSON.stringify(dump, null, 1));
      }
      expect(failures, `controls with no effect that are not listed in ${path.relative(process.cwd(), EXPECTED_PATH)}`).toEqual([]);
    }, 240000);
  });
};

module.exports = { defineRosterShard, rosterTypes, SKIP, SHARD_COUNT, EXPECTED_PATH };
