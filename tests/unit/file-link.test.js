const { loadFoundationModules } = require('../helpers/load-foundation-modules');

const load = () => loadFoundationModules(['src/config/file-link.js', 'src/core/file-link.js']).FileLink;

describe('FileLink.matchGroups', () => {
  const entries = [{ layerId: 'L1', name: 'Frame' }, { layerId: 'L2', name: 'Wave' }, { layerId: 'L3', name: 'Dots' }];

  test('matches by name, so reordering layers in the file keeps each layer on its own geometry', () => {
    const groups = [{ name: 'Dots', n: 1 }, { name: 'Frame', n: 2 }, { name: 'Wave', n: 3 }];
    const r = load().matchGroups(entries, groups);
    expect(Object.fromEntries(r.updates.map((u) => [u.layerId, u.group.n]))).toEqual({ L1: 2, L2: 3, L3: 1 });
    expect(r.additions).toEqual([]);
    expect(r.removed).toEqual([]);
  });

  test('a renamed group lands on the leftover layer by position', () => {
    const r = load().matchGroups(entries, [{ name: 'Frame' }, { name: 'Sine' }, { name: 'Dots' }]);
    expect(r.updates.find((u) => u.layerId === 'L2').group.name).toBe('Sine');
    expect(r.additions).toEqual([]);
    expect(r.removed).toEqual([]);
  });

  test('new groups are additions; layers whose group vanished are reported as removed', () => {
    const more = load().matchGroups(entries, [{ name: 'Frame' }, { name: 'Wave' }, { name: 'Dots' }, { name: 'New' }]);
    expect(more.additions.map((g) => g.name)).toEqual(['New']);
    const fewer = load().matchGroups(entries, [{ name: 'Frame' }]);
    expect(fewer.removed).toEqual(['L2', 'L3']);
    expect(fewer.updates).toHaveLength(1);
  });

  test('duplicate names pair up in order', () => {
    const r = load().matchGroups([{ layerId: 'A', name: 'x' }, { layerId: 'B', name: 'x' }], [{ name: 'x', n: 1 }, { name: 'x', n: 2 }]);
    expect(r.updates.map((u) => [u.layerId, u.group.n])).toEqual([['A', 1], ['B', 2]]);
  });
});

describe('FileLink.createWatcher', () => {
  const makeSource = () => {
    const src = { text: 'v1', lastModified: 1000, size: 2, fail: false, reads: 0 };
    src.getFile = async () => {
      if (src.fail === 'getFile') throw new Error('gone');
      return {
        lastModified: src.lastModified, size: src.size,
        text: async () => { src.reads += 1; if (src.fail === 'read') throw new Error('mid-write'); return src.text; },
      };
    };
    return src;
  };

  test('reports a change only when lastModified or size moves, and reads once per change', async () => {
    const F = load();
    const src = makeSource();
    const seen = [];
    const w = F.createWatcher({ getFile: src.getFile, initial: { lastModified: 1000, size: 2 }, onChange: (t) => seen.push(t) });
    expect(await w.check()).toBe(false);
    expect(src.reads).toBe(0); // unchanged: the file body is never read
    src.text = 'v2'; src.lastModified = 2000; src.size = 2;
    expect(await w.check()).toBe(true);
    expect(await w.check()).toBe(false);
    src.text = 'v3!'; src.size = 3; // same mtime, different size still counts
    expect(await w.check()).toBe(true);
    expect(seen).toEqual(['v2', 'v3!']);
  });

  test('a failed read is reported and retried on the next poll', async () => {
    const F = load();
    const src = makeSource();
    const seen = []; const errors = [];
    const w = F.createWatcher({ getFile: src.getFile, initial: { lastModified: 1000, size: 2 }, onChange: (t) => seen.push(t), onError: (e) => errors.push(e.message) });
    src.lastModified = 2000; src.fail = 'read';
    expect(await w.check()).toBe(false);
    expect(errors).toEqual(['mid-write']);
    src.fail = false; src.text = 'ok';
    expect(await w.check()).toBe(true);
    expect(seen).toEqual(['ok']);
  });

  test('polls on the injected timer and stops cleanly; overlapping polls are skipped', async () => {
    const F = load();
    const src = makeSource();
    let tick; let cleared = false;
    let release;
    const slow = { ...src, getFile: () => new Promise((res) => { release = () => res({ lastModified: 5, size: 1, text: async () => 'x' }); }) };
    const w = F.createWatcher({
      getFile: slow.getFile, onChange: () => {}, intervalMs: 400,
      setInterval: (fn, ms) => { tick = fn; expect(ms).toBe(400); return 7; },
      clearInterval: (id) => { cleared = id === 7; },
    });
    w.start();
    expect(w.isRunning()).toBe(true);
    const first = tick();
    expect(await tick()).toBe(false); // busy: skipped
    release();
    await first;
    w.stop();
    expect(cleared).toBe(true);
    expect(w.isRunning()).toBe(false);
  });

  test('the default poll interval keeps reloads under about one second', () => {
    const V = loadFoundationModules(['src/config/file-link.js']);
    expect(V.FILE_LINK.pollMs).toBeLessThanOrEqual(500);
  });
});
