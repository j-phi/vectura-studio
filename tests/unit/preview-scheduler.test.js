const { loadFoundationModules } = require('../helpers/load-foundation-modules');

// Fake timers are installed after the vm context is built, so hand the scheduler dynamic wrappers.
const timers = {
  setTimeout: (fn, ms) => globalThis.setTimeout(fn, ms),
  clearTimeout: (h) => globalThis.clearTimeout(h),
};
const make = (opts = {}) => loadFoundationModules(['src/core/preview-scheduler.js']).PreviewScheduler.create({ timers, ...opts });
const flush = async () => { for (let i = 0; i < 5; i++) await Promise.resolve(); };

class FakeWorker {
  constructor() { this.posted = []; this.terminated = false; }
  postMessage(m) { this.posted.push(m); }
  terminate() { this.terminated = true; }
  reply(m) { this.onmessage({ data: m }); }
}

describe('PreviewScheduler (main thread)', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  test('runs a job and applies the result', async () => {
    const s = make();
    const onResult = vi.fn();
    const h = s.request('a', { run: () => 42, onResult });
    expect(onResult).not.toHaveBeenCalled(); // asynchronous
    expect(await h.promise).toEqual({ status: 'applied', result: 42 });
    expect(onResult).toHaveBeenCalledWith(42);
  });

  test('latest wins: a newer request for the same key drops the stale result, even if the old one resolves later', async () => {
    const s = make();
    const applied = [];
    let releaseOld;
    const oldDone = new Promise((r) => { releaseOld = r; });
    const h1 = s.request('k', { run: () => oldDone.then(() => 'old'), onResult: (r) => applied.push(r) });
    await flush();
    const h2 = s.request('k', { run: () => 'new', onResult: (r) => applied.push(r) });
    expect(await h1.promise).toEqual({ status: 'stale' });
    releaseOld();
    expect(await h2.promise).toEqual({ status: 'applied', result: 'new' });
    await flush();
    expect(applied).toEqual(['new']);
    expect(s.stats.stale).toBeGreaterThanOrEqual(1);
  });

  test('a superseded job that has not started never runs; ctx.isStale reports supersession', async () => {
    const s = make();
    const first = vi.fn(() => 1);
    s.request('k', { run: first });
    const seen = [];
    const h2 = s.request('k', { run: (ctx) => { seen.push(ctx.isStale()); return 2; } });
    expect((await h2.promise).result).toBe(2);
    expect(first).not.toHaveBeenCalled();
    expect(seen).toEqual([false]);
  });

  test('different keys are independent', async () => {
    const s = make();
    const a = s.request('a', { run: () => 'A' });
    const b = s.request('b', { run: () => 'B' });
    expect([(await a.promise).result, (await b.promise).result]).toEqual(['A', 'B']);
  });

  test('draft-then-refine: draft first, refine on a later task, draft dropped if superseded in between', async () => {
    const s = make();
    const order = [];
    const h = s.request('k', { draft: () => 'd', run: () => 'f', onDraft: (r) => order.push(r), onResult: (r) => order.push(r) });
    await flush();
    expect(order).toEqual(['d']); // full pass waits for a timer task so the UI can paint the draft
    vi.advanceTimersByTime(1);
    expect((await h.promise).result).toBe('f');
    expect(order).toEqual(['d', 'f']);

    const order2 = [];
    const h1 = s.request('j', { draft: () => 'd1', run: () => 'f1', onDraft: (r) => order2.push(r), onResult: (r) => order2.push(r) });
    await flush();
    const h2 = s.request('j', { run: () => 'f2', onResult: (r) => order2.push(r) });
    vi.advanceTimersByTime(5);
    expect((await h1.promise).status).toBe('stale');
    expect((await h2.promise).result).toBe('f2');
    expect(order2).toEqual(['d1', 'f2']); // f1 never applied
  });

  test('cancel resolves cancelled and nothing is applied', async () => {
    const s = make();
    const onResult = vi.fn();
    const h = s.request('k', { run: () => 1, onResult });
    h.cancel();
    expect(await h.promise).toEqual({ status: 'cancelled' });
    await flush();
    expect(onResult).not.toHaveBeenCalled();
    expect(s.isBusy('k')).toBe(false);
    const h2 = s.request('x', { run: () => 1 });
    s.cancelAll();
    expect((await h2.promise).status).toBe('cancelled');
  });

  test('errors reach onError only for the current request', async () => {
    const s = make();
    const onError = vi.fn();
    const h = s.request('k', { run: () => { throw new Error('boom'); }, onError });
    const r = await h.promise;
    expect(r.status).toBe('error');
    expect(onError).toHaveBeenCalledTimes(1);
    let rejectLate;
    const h1 = s.request('q', { run: () => new Promise((_, rej) => { rejectLate = rej; }), onError });
    await flush();
    s.request('q', { run: () => 'ok' });
    rejectLate(new Error('late'));
    await h1.promise;
    await flush();
    expect(onError).toHaveBeenCalledTimes(1);
  });

  test('delayMs debounces: rapid requests run only the last', async () => {
    const s = make();
    const runs = [];
    s.request('k', { delayMs: 50, run: () => runs.push(1) });
    vi.advanceTimersByTime(20);
    s.request('k', { delayMs: 50, run: () => runs.push(2) });
    vi.advanceTimersByTime(20);
    const h = s.request('k', { delayMs: 50, run: () => { runs.push(3); return 3; } });
    vi.advanceTimersByTime(60);
    await h.promise;
    expect(runs).toEqual([3]);
  });

  test('idle adapter uses the injected idle callback', async () => {
    const queue = [];
    const s = make({ adapter: 'idle', idle: (fn) => queue.push(fn) });
    const h = s.request('k', { run: () => 'i' });
    await flush();
    expect(queue.length).toBe(1);
    queue.shift()();
    expect((await h.promise).result).toBe('i');
  });
});

describe('PreviewScheduler (worker adapter)', () => {
  test('posts a job, applies the matching result', async () => {
    const w = new FakeWorker();
    const s = make({ adapter: 'worker', worker: w });
    const onResult = vi.fn();
    const h = s.request('k', { payload: { n: 1 }, onResult });
    expect(w.posted).toEqual([{ type: 'job', id: h.id, key: 'k', stage: 'full', payload: { n: 1 } }]);
    w.reply({ type: 'result', id: h.id, stage: 'full', result: 'R' });
    expect(await h.promise).toEqual({ status: 'applied', result: 'R' });
    expect(onResult).toHaveBeenCalledWith('R');
  });

  test('stale worker replies are dropped and the worker is told to cancel', async () => {
    const w = new FakeWorker();
    const s = make({ adapter: 'worker', worker: w });
    const onResult = vi.fn();
    const h1 = s.request('k', { payload: 1, onResult });
    const h2 = s.request('k', { payload: 2, onResult });
    expect(w.posted.some((m) => m.type === 'cancel' && m.id === h1.id)).toBe(true);
    w.reply({ type: 'result', id: h1.id, stage: 'full', result: 'old' }); // late
    w.reply({ type: 'result', id: h2.id, stage: 'full', result: 'new' });
    expect((await h1.promise).status).toBe('stale');
    expect((await h2.promise).result).toBe('new');
    expect(onResult.mock.calls).toEqual([['new']]);
  });

  test('draft then full from the worker; a draft arriving after full is dropped', async () => {
    const w = new FakeWorker();
    const s = make({ adapter: 'worker', worker: w });
    const seen = [];
    const h = s.request('k', { draft: true, payload: 1, onDraft: (r) => seen.push(`d:${r}`), onResult: (r) => seen.push(`f:${r}`) });
    expect(w.posted.map((m) => m.stage)).toEqual(['draft', 'full']);
    w.reply({ type: 'result', id: h.id, stage: 'draft', result: 1 });
    w.reply({ type: 'result', id: h.id, stage: 'full', result: 2 });
    await h.promise;
    w.reply({ type: 'result', id: h.id, stage: 'draft', result: 3 });
    expect(seen).toEqual(['d:1', 'f:2']);
  });

  test('worker errors surface; terminateOnSupersede with createWorker recreates the worker lazily', async () => {
    const made = [];
    const s = make({ adapter: 'worker', createWorker: () => { const w = new FakeWorker(); made.push(w); return w; }, terminateOnSupersede: true });
    const onError = vi.fn();
    const h1 = s.request('k', { payload: 1, onError });
    s.request('k', { payload: 2 });
    expect(made[0].terminated).toBe(true);
    expect(made.length).toBe(2);
    expect((await h1.promise).status).toBe('stale');
    const w2 = made[1];
    const h3 = s.request('k', { payload: 3, onError });
    w2.reply({ type: 'error', id: h3.id, message: 'bad' });
    expect((await h3.promise).status).toBe('error');
    expect(onError).toHaveBeenCalledTimes(1);
  });

  test('a worker adapter without a worker reports an error instead of throwing', async () => {
    const s = make({ adapter: 'worker' });
    const h = s.request('k', {});
    expect((await h.promise).status).toBe('error');
  });

  test('terminate-on-supersede settles the other in-flight keys as stale and clears busy', async () => {
    const made = [];
    const s = make({ adapter: 'worker', createWorker: () => { const w = new FakeWorker(); made.push(w); return w; }, terminateOnSupersede: true });
    const a = s.request('A', { payload: 1 });
    await flush();
    const b = s.request('B', { payload: 2 });
    await flush();
    const seen = {};
    a.promise.then((r) => { seen.a = r; });
    b.promise.then((r) => { seen.b = r; });
    s.request('B', { payload: 3 }); // supersedes B and terminates the shared worker running A
    await flush();
    expect(made[0].terminated).toBe(true);
    expect(seen.b && seen.b.status).toBe('stale');
    expect(seen.a && seen.a.status).toBe('stale'); // must not hang
    expect(s.isBusy('A')).toBe(false);
  });

  test('a throwing onResult / onDraft settles the job as error instead of hanging', async () => {
    const w = new FakeWorker();
    const s = make({ adapter: 'worker', worker: w });
    const h = s.request('k', { draft: true, payload: 1, onResult() { throw new Error('boom-r'); } });
    const seen = {};
    h.promise.then((r) => { seen.r = r; });
    try { w.reply({ type: 'result', id: h.id, stage: 'full', result: 'R' }); } catch (e) { seen.threw = true; }
    await flush();
    expect(seen.threw).toBeUndefined();
    expect(seen.r && seen.r.status).toBe('error');
    expect(seen.r.error.message).toBe('boom-r');
    expect(s.isBusy('k')).toBe(false);

    const w2 = new FakeWorker();
    const s2 = make({ adapter: 'worker', worker: w2 });
    const h2 = s2.request('d', { draft: true, payload: 1, onDraft() { throw new Error('boom-d'); } });
    const seen2 = {};
    h2.promise.then((r) => { seen2.r = r; });
    w2.reply({ type: 'result', id: h2.id, stage: 'draft', result: 'D' });
    await flush();
    expect(seen2.r && seen2.r.status).toBe('error');
    expect(s2.isBusy('d')).toBe(false);
  });
});
