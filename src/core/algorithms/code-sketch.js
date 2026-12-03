/**
 * codeSketch algorithm: "Code".
 *
 * The user pastes a p5-style or turtle sketch. It runs in a dedicated Web Worker
 * (src/core/code-sketch/code-sketch-worker.js) with the network, timers, eval and DOM removed, a hard
 * timeout that terminates the worker, and a path and point cap. The main thread never evaluates the
 * source: it posts the text, then turns the returned polylines into ordinary paths.
 *
 * Generation is asynchronous. generate() returns at once:
 *   - the cached result when the sketch, its parameters, seed, bounds and caps are unchanged;
 *   - otherwise the last good result of this layer (empty on first run) while a worker computes the new
 *     one; the worker result is cached and the app regenerates.
 * Where Web Workers do not exist (jsdom tests, file://) nothing runs and the layer stays empty with a
 * notice. Saved files keep only the source and values, so opening a file re-runs the sketch (the
 * seed makes random() and noise() repeat exactly).
 */
(() => {
  const Vectura = (window.Vectura = window.Vectura || {});
  window.Vectura.AlgorithmRegistry = window.Vectura.AlgorithmRegistry || {};

  const finite = (v, d) => (v !== null && v !== '' && Number.isFinite(Number(v)) ? Number(v) : d);
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  const cfg = () => Vectura.CODE_SKETCH_CONFIG || {};
  const requestRegen = () => {
    try { const app = Vectura.app || window.app; if (app && app.regen) app.regen(); } catch (e) { /* ignore */ }
  };

  /* ------------------------------------------------------------------ caches */
  const results = new Map(); // key -> core result
  const remember = (key, value) => {
    results.delete(key); results.set(key, value);
    while (results.size > 12) results.delete(results.keys().next().value);
  };
  const lastGood = new WeakMap(); // params object -> { paths, bounds }
  const reports = new WeakMap(); // params object -> report for the panel
  const listeners = new Set();
  const notify = (p) => { listeners.forEach((fn) => { try { fn(p); } catch (e) { /* a dead panel must not break generation */ } }); };

  /* ------------------------------------------------------------------ worker client */
  let workerBroken = false;
  let supported = null;
  const workerUrl = () => {
    if (typeof document === 'undefined') return null;
    const tag = Array.prototype.slice.call(document.querySelectorAll('script[src]'))
      .find((t) => /src\/core\/code-sketch\/code-sketch-core\.js/.test(t.getAttribute('src') || ''));
    return tag ? tag.src.replace('code-sketch-core.js', 'code-sketch-worker.js').replace(/\?.*$/, '') : null;
  };
  const workerSupported = () => {
    if (workerBroken || typeof Worker !== 'function' || typeof location === 'undefined' || location.protocol === 'file:') return false;
    if (supported === null) supported = !!workerUrl();
    return supported;
  };

  // One in-flight job per layer (keyed by its params object). A newer request terminates the older worker.
  const jobs = new WeakMap(); // params -> { key, worker, timers[] }
  const stopJob = (p) => {
    const job = jobs.get(p);
    if (!job) return;
    job.timers.forEach((t) => clearTimeout(t));
    try { job.worker.terminate(); } catch (e) { /* gone */ }
    jobs.delete(p);
  };

  const timeoutError = (ms) => ({
    kind: 'timeout',
    message: `The sketch ran longer than ${(ms / 1000).toFixed(ms % 1000 ? 1 : 0)} s and was stopped. Look for an endless loop, or raise Time Limit.`,
    line: null,
    col: null,
  });

  const startJob = (p, key, payload, timeoutMs) => {
    stopJob(p);
    const job = { key, worker: null, timers: [] };
    jobs.set(p, job);
    const settle = (result) => {
      if (jobs.get(p) !== job) return; // superseded
      stopJob(p);
      remember(key, result);
      requestRegen();
    };
    const fail = (message, kind = 'worker') => settle({ ok: false, paths: [], declared: [], logs: [], error: { kind, message, line: null, col: null }, capped: null, stats: { paths: 0, points: 0, ms: 0 } });
    try {
      job.worker = new Worker(workerUrl());
    } catch (e) {
      workerBroken = true;
      jobs.delete(p);
      return false;
    }
    const delay = finite(cfg().debounceMs, 0);
    job.worker.onmessage = (e) => {
      const m = (e && e.data) || {};
      if (m.type === 'started') {
        job.timers.push(setTimeout(() => settle({ ok: false, paths: [], declared: [], logs: [], error: timeoutError(timeoutMs), capped: null, stats: { paths: 0, points: 0, ms: timeoutMs } }), timeoutMs));
      } else if (m.type === 'result') settle(m.result);
      else if (m.type === 'error') fail(m.message || 'The sketch worker failed.');
    };
    job.worker.onerror = (e) => fail((e && e.message) || 'The sketch worker could not start.');
    // Watchdog: the worker must report 'started' soon, or the page gives up on it.
    job.timers.push(setTimeout(() => { if (jobs.get(p) === job) fail('The sketch worker did not start. Reload the page and try again.'); }, finite(cfg().workerWatchdogMs, 10000) + timeoutMs));
    // Debounce typing: a superseding request terminates this worker before it posts.
    job.timers.push(setTimeout(() => { try { job.worker.postMessage({ type: 'job', id: 1, payload }); } catch (e) { fail('The sketch could not be sent to the worker.'); } }, delay));
    return true;
  };

  /* ---------------------------------------------------------- param handling */
  const limitsFor = (p) => {
    const c = cfg();
    const hard = c.hard || {};
    return {
      timeoutMs: clamp(Math.round(finite(p.timeoutMs, c.timeoutMs?.default ?? 3000)), c.timeoutMs?.min ?? 200, c.timeoutMs?.max ?? 30000),
      maxPaths: clamp(Math.round(finite(p.maxPaths, c.maxPaths?.default ?? 5000)), 1, hard.maxPaths ?? 50000),
      maxPoints: clamp(Math.round(finite(p.maxPointsK, c.maxPointsK?.default ?? 200)), 1, hard.maxPointsK ?? 1000) * 1000,
    };
  };
  const valuesFor = (p) => (p.sketchParams && typeof p.sketchParams === 'object' && !Array.isArray(p.sketchParams) ? p.sketchParams : {});

  const buildPaths = (result, m) => {
    const out = [];
    (result.paths || []).forEach((item) => {
      const flat = item.pts; const n = flat.length / 2;
      if (n < 2) return;
      const pts = new Array(n);
      for (let i = 0; i < n; i++) pts[i] = { x: m + flat[i * 2], y: m + flat[i * 2 + 1] };
      pts.meta = { algorithm: 'codeSketch', closed: !!item.closed, straight: true };
      out.push(pts);
    });
    return out;
  };

  const capMessage = (capped, limits) => {
    if (!capped) return null;
    return capped.kind === 'paths'
      ? `The sketch drew more than ${limits.maxPaths} paths and was cut off. Raise Path Cap or draw fewer shapes.`
      : `The sketch passed ${limits.maxPoints / 1000}k points and was cut off. Raise Point Cap or use fewer segments.`;
  };

  const report = (p, partial) => { reports.set(p, partial); notify(p); };

  const generate = (p, rng, noise, bounds = {}) => {
    const source = String(p.source == null ? '' : p.source);
    const hard = cfg().hard || {};
    const m = finite(bounds.m, 0);
    const dW = finite(bounds.dW, finite(bounds.width, 210) - m * 2);
    const dH = finite(bounds.dH, finite(bounds.height, 297) - m * 2);
    const limits = limitsFor(p);
    const seed = Math.floor(finite(p.seed, 1));
    const values = valuesFor(p);
    const sig = { source, values, seed, w: +dW.toFixed(3), h: +dH.toFixed(3), maxPaths: limits.maxPaths, maxPoints: limits.maxPoints, timeoutMs: limits.timeoutMs };
    const key = JSON.stringify(sig);
    const prior = lastGood.get(p);
    const stale = () => (prior ? buildPaths(prior.result, m) : []);

    if (source.length > (hard.maxSourceChars || 60000)) {
      report(p, { state: 'error', error: { kind: 'size', message: `The sketch is longer than ${hard.maxSourceChars || 60000} characters.`, line: null, col: null }, declared: prior ? prior.result.declared : [], logs: [], limits });
      return stale();
    }
    if (!source.trim()) {
      report(p, { state: 'empty', error: null, declared: [], logs: [], limits });
      return [];
    }

    const cached = results.get(key);
    if (cached) {
      stopJob(p);
      if (cached.ok) lastGood.set(p, { result: cached });
      const paths = cached.ok || !prior ? buildPaths(cached, m) : stale();
      const cap = capMessage(cached.capped, limits);
      const declared = cached.declared && cached.declared.length ? cached.declared : (prior ? prior.result.declared : []);
      report(p, { state: cached.ok ? (cap ? 'capped' : 'ok') : 'error', error: cached.error, notice: cap, declared, logs: cached.logs || [], stats: cached.stats, limits, showingLastGood: !cached.ok && !!prior });
      const out = paths;
      if (cap) Object.defineProperty(out, 'notice', { value: { control: 'maxPaths', message: cap }, enumerable: false, configurable: true, writable: true });
      return out;
    }

    if (!workerSupported()) {
      report(p, { state: 'noworker', error: null, notice: 'This environment has no Web Worker, so code sketches cannot run here.', declared: prior ? prior.result.declared : [], logs: [], limits });
      return stale();
    }
    const job = jobs.get(p);
    if (!job || job.key !== key) {
      const ok = startJob(p, key, { source, params: values, seed, width: dW, height: dH, limits: { maxPaths: limits.maxPaths, maxPoints: limits.maxPoints } }, limits.timeoutMs);
      if (!ok) {
        report(p, { state: 'noworker', error: null, notice: 'The sketch worker could not start in this browser.', declared: [], logs: [], limits });
        return stale();
      }
    }
    report(p, { state: 'running', error: null, declared: prior ? prior.result.declared : [], logs: [], limits });
    return stale();
  };

  Vectura.CodeSketch = {
    report: (p) => reports.get(p) || null,
    subscribe: (fn) => { listeners.add(fn); return () => listeners.delete(fn); },
    isRunning: (p) => jobs.has(p),
    workerSupported,
    limitsFor,
    cancel: (p) => stopJob(p),
    _resultsForTest: () => results,
  };
  window.Vectura.AlgorithmRegistry.codeSketch = {
    generate,
    noticeForParams: (p) => {
      const r = reports.get(p);
      return r && r.notice ? { control: 'maxPaths', message: r.notice } : null;
    },
    formula: () => 'sandboxed Web Worker runs the sketch (p5 subset + turtle) -> polylines',
  };
})();
