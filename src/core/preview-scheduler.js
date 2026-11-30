/**
 * PreviewScheduler — keyed, latest-wins job scheduling for previews. UI-free.
 * Generalises the Scene3D ComposeClient pattern (one in-flight job, a newer one supersedes it, stale
 * results are never applied) to any number of independent keys, with optional draft-then-refine.
 *
 *   const sched = Vectura.PreviewScheduler.create({ adapter: 'microtask' | 'idle' | 'worker', worker, createWorker });
 *   const h = sched.request('layer-3', {
 *     delayMs: 0,                         // optional debounce before anything runs
 *     draft(ctx) { return quick(); },     // optional fast pass  -> onDraft
 *     run(ctx)   { return full(); },      // the full pass       -> onResult   (main-thread adapters)
 *     payload: {...},                     // structured-cloneable job input     (worker adapter)
 *     onDraft(r), onResult(r), onError(e),
 *   });
 *   h.promise  -> resolves { status: 'applied'|'stale'|'cancelled'|'error', result?, error? } (never rejects)
 *   h.cancel() / sched.cancel(key) / sched.cancelAll()
 *
 * ctx = { key, id, isStale() }: long main-thread jobs can poll isStale() and bail out early.
 *
 * Worker protocol (the caller supplies the worker, or createWorker for terminate-on-supersede):
 *   to worker:   { type: 'job', id, key, stage: 'draft'|'full', payload }   and   { type: 'cancel', id, key }
 *   from worker: { type: 'result', id, stage, result }   or   { type: 'error', id, message }
 * Results for any id other than the key's current one are dropped. A draft that arrives after the
 * full result is dropped too.
 */
(function registerPreviewScheduler(root) {
  'use strict';

  const Vectura = (root.Vectura = root.Vectura || {});

  const create = (options = {}) => {
    const adapter = options.adapter || 'microtask';
    const timers = options.timers || {};
    const setT = (fn, ms) => (timers.setTimeout || root.setTimeout)(fn, ms);
    const clearT = (h) => (timers.clearTimeout || root.clearTimeout)(h);
    const queueTask = (fn) => {
      if (typeof options.microtask === 'function') return options.microtask(fn);
      if (typeof root.queueMicrotask === 'function') return root.queueMicrotask(fn);
      return Promise.resolve().then(fn);
    };
    const idle = (fn) => {
      if (typeof options.idle === 'function') return options.idle(fn);
      if (typeof root.requestIdleCallback === 'function') return root.requestIdleCallback(fn);
      return setT(fn, 0);
    };
    const defer = adapter === 'idle' ? idle : queueTask;

    const stats = { requests: 0, applied: 0, stale: 0, cancelled: 0, errors: 0, drafts: 0 };
    const current = new Map(); // key -> entry
    let worker = options.worker || null;
    let workerBound = null;
    let nextId = 1;

    const ensureWorker = () => {
      if (!worker && typeof options.createWorker === 'function') worker = options.createWorker();
      if (!worker) throw new Error('PreviewScheduler: worker adapter needs options.worker or options.createWorker');
      if (workerBound !== worker) {
        workerBound = worker;
        const w = worker;
        w.onmessage = (e) => {
          const m = (e && e.data) || {};
          const entry = Array.from(current.values()).find((x) => x.id === m.id);
          if (!entry) { stats.stale += 1; return; } // superseded or cancelled: drop
          if (m.type === 'result') {
            if (m.stage === 'draft') { if (!entry.fullDone) onDraft(entry, m.result); } else onFull(entry, m.result);
          } else if (m.type === 'error') onFail(entry, new Error(m.message || 'worker error'));
        };
        w.onerror = (e) => {
          const err = new Error((e && e.message) || 'worker error');
          Array.from(current.values()).forEach((entry) => onFail(entry, err));
        };
      }
      return worker;
    };

    const finish = (entry, status, extra) => {
      if (entry.done) return;
      entry.done = true;
      if (entry.timer != null) { clearT(entry.timer); entry.timer = null; }
      if (current.get(entry.key) === entry) current.delete(entry.key);
      entry.resolve({ status, ...(extra || {}) });
    };

    const isCurrent = (entry) => !entry.done && current.get(entry.key) === entry;

    const onDraft = (entry, result) => {
      if (!isCurrent(entry)) { stats.stale += 1; return; }
      stats.drafts += 1;
      try { if (entry.job.onDraft) entry.job.onDraft(result); } catch (err) { onFail(entry, err, true); }
    };
    const onFull = (entry, result) => {
      if (!isCurrent(entry)) { stats.stale += 1; return; }
      entry.fullDone = true;
      try {
        if (entry.job.onResult) entry.job.onResult(result);
      } catch (err) { onFail(entry, err, true); return; }
      stats.applied += 1;
      finish(entry, 'applied', { result });
    };
    // A throwing user callback must still settle the job; onError itself is isolated the same way.
    const onFail = (entry, error) => {
      if (!isCurrent(entry)) return;
      stats.errors += 1;
      try { if (entry.job.onError) entry.job.onError(error); } catch (_) { /* never let onError leave the job hanging */ }
      finish(entry, 'error', { error });
    };

    const guard = (entry, fn) => () => {
      if (!isCurrent(entry)) return;
      try { fn(); } catch (err) { onFail(entry, err); }
    };

    const startMain = (entry) => {
      const ctx = { key: entry.key, id: entry.id, isStale: () => !isCurrent(entry) };
      const runFull = guard(entry, () => {
        const r = entry.job.run(ctx);
        if (r && typeof r.then === 'function') r.then((v) => onFull(entry, v), (err) => onFail(entry, err));
        else onFull(entry, r);
      });
      const runDraft = guard(entry, () => {
        const r = entry.job.draft(ctx);
        const next = () => (adapter === 'idle' ? idle(runFull) : setT(runFull, entry.job.refineDelayMs || 0));
        if (r && typeof r.then === 'function') r.then((v) => { onDraft(entry, v); next(); }, (err) => onFail(entry, err));
        else { onDraft(entry, r); next(); }
      });
      defer(entry.job.draft ? runDraft : runFull);
    };

    const startWorker = (entry) => {
      const w = ensureWorker();
      if (entry.job.draft !== undefined && entry.job.draft !== false) w.postMessage({ type: 'job', id: entry.id, key: entry.key, stage: 'draft', payload: entry.job.payload });
      w.postMessage({ type: 'job', id: entry.id, key: entry.key, stage: 'full', payload: entry.job.payload });
    };

    const retire = (entry, status) => {
      if (entry.started && adapter === 'worker' && worker) {
        if (options.createWorker && options.terminateOnSupersede) {
          try { worker.terminate(); } catch (_) { /* already gone */ }
          worker = null; workerBound = null;
          // The shared worker is gone, so every other started job on it can never answer: settle them
          // as stale (finish() clears busy) rather than leave their promises pending forever.
          Array.from(current.values()).forEach((other) => {
            if (other !== entry && other.started && !other.done) { stats.stale += 1; finish(other, 'stale'); }
          });
        } else {
          try { worker.postMessage({ type: 'cancel', id: entry.id, key: entry.key }); } catch (_) { /* ignore */ }
        }
      }
      if (status === 'stale') stats.stale += 1; else stats.cancelled += 1;
      finish(entry, status);
    };

    const scheduler = {
      stats,
      request(key, job = {}) {
        stats.requests += 1;
        const prev = current.get(key);
        if (prev) retire(prev, 'stale');
        const entry = { key, id: nextId++, job, done: false, started: false, timer: null, fullDone: false };
        entry.promise = new Promise((resolve) => { entry.resolve = resolve; });
        current.set(key, entry);
        const start = () => {
          entry.timer = null;
          if (!isCurrent(entry)) return;
          entry.started = true;
          try { (adapter === 'worker' ? startWorker : startMain)(entry); } catch (err) { onFail(entry, err); }
        };
        if (job.delayMs > 0) entry.timer = setT(start, job.delayMs); else start();
        return { id: entry.id, key, promise: entry.promise, cancel: () => { if (isCurrent(entry)) retire(entry, 'cancelled'); } };
      },
      cancel(key) { const e = current.get(key); if (e) retire(e, 'cancelled'); },
      cancelAll() { Array.from(current.values()).forEach((e) => retire(e, 'cancelled')); },
      isBusy(key) { return key === undefined ? current.size > 0 : current.has(key); },
      destroy() {
        scheduler.cancelAll();
        if (worker && options.createWorker) { try { worker.terminate(); } catch (_) { /* gone */ } worker = null; workerBound = null; }
      },
    };
    return scheduler;
  };

  Vectura.PreviewScheduler = { create };
  if (typeof module !== 'undefined' && module.exports) module.exports = Vectura.PreviewScheduler;
}(typeof window !== 'undefined' ? window : globalThis));
