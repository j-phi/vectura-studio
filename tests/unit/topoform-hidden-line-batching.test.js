/**
 * Regression test: Topoform hidden-line removal must occlude its segments in batches.
 *
 * Cause: occludePaths called G3.occludeSegments once per 2-point segment. Each call re-filters the
 * whole occluder list and recomputes every occluder's bounding box, so a default sphere with
 * Hidden Lines = Remove did ~7000 x ~600 setups: 5.2 s in Chrome, 80+ s in jsdom (the w4 control
 * sweep timed out on CI). Batched, the same output takes 0.5 s in Chrome.
 *
 * The witness counts occluder-list scans (one `filter` per occludeSegments call), so it does not
 * depend on machine speed. It also pins the output order around a path that is not occluded.
 */
const { loadVecturaRuntime } = require('../helpers/load-vectura-runtime');

describe('Topoform hidden-line occlusion batching', () => {
  let runtime;

  beforeAll(async () => {
    runtime = await loadVecturaRuntime();
  });

  afterAll(() => runtime.cleanup());

  const straight = (i) => {
    const path = [{ x: i, y: 0 }, { x: i, y: 10 }];
    path.meta = { straight: true, depthA: 0, depthB: 0, tag: `s${i}` };
    return path;
  };

  test('one occluder scan per run of straight segments, output order kept', () => {
    const { occludePaths } = runtime.window.Vectura.AlgorithmRegistry.topoform;
    const curved = [{ x: 0, y: 0 }, { x: 5, y: 5 }, { x: 9, y: 0 }];
    curved.meta = { tag: 'curved' };
    const paths = [];
    for (let i = 0; i < 40; i++) paths.push(straight(i));
    paths.push(curved);
    for (let i = 40; i < 80; i++) paths.push(straight(i));

    // A nearer occluder far from every segment: nothing is hidden, every segment survives whole.
    const occluders = [{ polygon: [{ x: 500, y: 500 }, { x: 510, y: 500 }, { x: 505, y: 510 }], depth: 100 }];
    let scans = 0;
    const realFilter = occluders.filter;
    occluders.filter = function countedFilter(...args) { scans += 1; return realFilter.apply(this, args); };

    const out = occludePaths(paths, occluders, 'remove', 0.5);

    expect(scans, 'occluder list scans (was one per segment: 80)').toBe(2);
    expect(out.map((p) => p.meta && p.meta.tag)).toEqual(paths.map((p) => p.meta.tag));
    expect(out[40]).toBe(curved);
  });
});
