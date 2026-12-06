/**
 * The control-sweep roster (tests/integration/control-sweep-roster-N.test.js) is split by measured sweep cost.
 *
 * Guards: every roster type is swept by exactly one shard file, there is one file per shard, and no shard
 * carries far more than its share. The old index split (i % 5) put Reaction Diffusion, Wave Interference,
 * Image Weave, Moire and Terrain in one file: 115 s locally under coverage against a 58 s average, and past
 * its 240 s timeout on CI.
 */
const fs = require('fs');
const path = require('path');
const { loadVecturaRuntime } = require('../helpers/load-vectura-runtime');
const { rosterTypes, assignShards, sweepCost, SHARD_COUNT } = require('../helpers/control-sweep-roster');

describe('control sweep roster split', () => {
  let types;

  beforeAll(async () => {
    const runtime = await loadVecturaRuntime();
    types = rosterTypes(runtime.window.Vectura);
    runtime.cleanup();
  });

  test('one roster file per shard, each defining its own index', () => {
    const dir = path.join(__dirname, '..', 'integration');
    const indexes = fs.readdirSync(dir)
      .filter((f) => /^control-sweep-roster-\d+\.test\.js$/.test(f))
      .map((f) => Number(fs.readFileSync(path.join(dir, f), 'utf8').match(/defineRosterShard\((\d+)\)/)[1]))
      .sort((a, b) => a - b);
    expect(indexes).toEqual(Array.from({ length: SHARD_COUNT }, (_, i) => i));
  });

  test('every type lands in exactly one shard, and no shard is overloaded', () => {
    const shardOf = assignShards(types);
    expect(Object.keys(shardOf).sort()).toEqual(types.slice().sort());
    const cost = sweepCost;
    const load = new Array(SHARD_COUNT).fill(0);
    types.forEach((t) => {
      expect(shardOf[t]).toBeGreaterThanOrEqual(0);
      expect(shardOf[t]).toBeLessThan(SHARD_COUNT);
      load[shardOf[t]] += cost(t);
    });
    const average = load.reduce((a, b) => a + b, 0) / SHARD_COUNT;
    const heaviest = Math.max(...types.map(cost));
    load.forEach((l, s) => {
      expect(l, `shard ${s + 1} load ${l} s (average ${average.toFixed(0)} s)`).toBeLessThanOrEqual(Math.max(heaviest, average * 1.3));
    });
  });
});
