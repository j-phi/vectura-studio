/**
 * Scene3D.ComposeClient — runs scene composes in a Web Worker (compose-worker.js).
 *
 *   available()       -> true when Workers exist and the page's script tags can be resolved
 *   warm()            -> start the worker and load the Scene3D modules in it (idempotent)
 *   run(job)          -> { promise, cancel }  promise resolves { paths, ms } (unpacked ink) or rejects
 *   cancel()          -> drop the in-flight job (the worker is terminated and re-started lazily)
 *   stats             -> counters for tests
 *
 * Nothing here runs the compositor on the calling thread: the main thread only posts the job
 * and unpacks the result (one Float64Array per path).
 */
(function registerSceneComposeClient() {
  'use strict';

  const globalScope = typeof window !== 'undefined' ? window : globalThis;
  const Vectura = (globalScope.Vectura = globalScope.Vectura || {});
  const Scene3D = (Vectura.Scene3D = Vectura.Scene3D || {});

  // The modules the compositor needs, index.html-relative, in load order (the same manifest the
  // DOM-free test runtime uses for the Scene3D path; tests/unit/scene3d-compose-worker.test.js
  // keeps it in step with index.html).
  const WORKER_SCRIPTS = Object.freeze([
    'src/config/machines.js', 'src/config/defaults.js', 'src/config/modifiers.js', 'src/core/utils.js',
    'src/config/context-bar.js', 'src/config/scene3d-tone-laws.js', 'src/config/scene3d-fill-controls.js',
    'src/config/scene3d-surface-lock.js',
    'src/core/algorithm-utils.js', 'src/core/algorithms/geometry3d.js', 'src/core/rng.js', 'src/core/noise.js',
    'src/core/noise-rack.js', 'src/core/geometry-utils.js', 'src/core/optimization-utils.js', 'src/core/path-draw.js',
    'src/core/path-boolean.js', 'src/vendor/polygon-clipping.umd.js', 'src/core/fill-boolean.js', 'src/core/masking.js',
    'src/core/modifiers.js', 'src/core/scene3d/charts.js', 'src/core/scene3d/ray-torus.js',
    'src/core/scene3d/torus-occlusion.js', 'src/core/scene3d/mesh.js', 'src/core/scene3d/csg.js',
    'src/core/scene3d/style-cascade.js', 'src/core/scene3d/params.js', 'src/core/scene3d/boolean.js',
    'src/core/scene3d/scene.js', 'src/core/scene3d/edges.js', 'src/core/scene3d/depth.js', 'src/core/scene3d/hlr.js',
    'src/core/scene3d/regions.js', 'src/core/scene3d/shadows.js', 'src/core/scene3d/shadow-receive.js',
    'src/core/scene3d/mappers.js', 'src/core/scene3d/ribbon-geometry.js', 'src/core/pen-fill.js',
    'src/core/scene3d/surface-fill-mono.js', 'src/core/scene3d/surface-fill.js',
    'src/core/scene3d/surface-lock-markset.js', 'src/core/scene3d/surface-lock-chart.js',
    'src/core/scene3d/surface-lock-mezzo.js', 'src/core/scene3d/surface-lock-ladder.js',
    'src/core/scene3d/surface-lock-laws.js', 'src/core/scene3d/surface-lock-faceted.js', 'src/core/scene3d/surface-lock-webs.js',
    'src/core/scene3d/surface-lock-visibility.js', 'src/core/scene3d/surface-lock-shadow.js',
    'src/core/scene3d/surface-lock.js', 'src/core/algorithms/spiralizer.js',
    'src/core/algorithms/polyhedron.js', 'src/core/algorithms/topoform.js', 'src/core/algorithms/scene3d.js',
    'src/core/algorithms/object3d.js', 'src/core/algorithms/booleanGroup3d.js', 'src/core/algorithms/sceneLight3d.js',
    'src/core/algorithms/sceneGround3d.js', 'src/core/algorithms/index.js', 'src/core/layer.js', 'src/core/engine.js',
    'src/core/scene3d/compose-job.js',
  ]);

  const stats = { starts: 0, jobs: 0, cancels: 0, failures: 0, workers: 0 };
  let broken = false;

  const resolveScripts = () => {
    if (typeof document === 'undefined') return null;
    const tags = Array.prototype.slice.call(document.querySelectorAll('script[src]'));
    const urls = [];
    for (const rel of WORKER_SCRIPTS) {
      const hit = tags.find((t) => {
        const raw = t.getAttribute('src') || '';
        return raw.replace(/^\.\//, '').replace(/\?.*$/, '') === rel;
      });
      if (!hit) return null;
      urls.push(hit.src);
    }
    return urls;
  };
  const workerUrl = () => {
    const tag = Array.prototype.slice.call(document.querySelectorAll('script[src]'))
      .find((t) => /src\/core\/scene3d\/compose-client\.js/.test(t.getAttribute('src') || ''));
    if (!tag) return null;
    return tag.src.replace('compose-client.js', 'compose-worker.js');
  };

  // The page's script tags do not change, so whether the worker can be built is worked out once (it was a script-tag walk per call,
  // and the renderer asks on every frame).
  let supported = null;
  const available = () => {
    if (broken || typeof Worker !== 'function' || typeof document === 'undefined' || location.protocol === 'file:') return false;
    if (supported === null) supported = !!resolveScripts() && !!workerUrl();
    return supported;
  };

  // One worker + one in-flight job. The shared `client` below serves the release settle; the spin
  // baker (spin-ring.js) makes its own with `create()` so a bake never queues behind (or cancels) a settle.
  const makeClient = () => {
    let worker = null;
    let ready = null; // Promise resolved when the worker has loaded its modules
    let isReady = false;
    let pending = null; // { id, resolve, reject, lazy }
    let nextId = 1;

    const stop = () => {
      if (worker) { try { worker.terminate(); } catch (_) { /* gone */ } }
      worker = null; ready = null; isReady = false;
      if (pending) { const p = pending; pending = null; p.reject(new Error('cancelled')); }
    };

    const warm = () => {
      if (ready) return ready;
      if (!available()) return Promise.reject(new Error('worker unavailable'));
      stats.starts += 1; stats.workers += 1;
      ready = new Promise((resolve, reject) => {
        let w;
        try { w = new Worker(workerUrl()); } catch (err) { broken = true; reject(err); return; }
        worker = w;
        w.onmessage = (e) => {
          const m = e.data || {};
          if (m.type === 'ready') { isReady = true; resolve(); return; }
          if (m.type === 'result' && pending && pending.id === m.id) {
            const p = pending; pending = null;
            const tU = (globalScope.performance || Date).now();
            try {
              // `lazy` keeps the ink packed (one Float64Array per path): the spin baker stores frames this way
              // and unpacks only the one it installs.
              p.resolve(p.lazy
                ? { packed: m.packed, finishedPacked: m.finished || null, bakes: m.bakes || [], ms: m.ms, booleanStatus: m.booleanStatus }
                : { paths: Scene3D.ComposeJob.unpack(m.packed), finished: m.finished ? Scene3D.ComposeJob.unpack(m.finished) : null, packed: m.packed, bakes: m.bakes || [], ms: m.ms, booleanStatus: m.booleanStatus });
            } catch (err) { p.reject(err); }
            stats.lastUnpackMs = (globalScope.performance || Date).now() - tU;
          } else if (m.type === 'error') {
            stats.failures += 1; stats.lastError = m.message; if (typeof console !== 'undefined') console.warn('[ComposeClient]', m.message);
            if (pending && pending.id === m.id) { const p = pending; pending = null; p.reject(new Error(m.message)); }
            else { broken = true; reject(new Error(m.message)); }
          }
        };
        w.onerror = (e) => { broken = true; stats.failures += 1; reject(new Error(e && e.message || 'worker error')); if (pending) { const p = pending; pending = null; p.reject(new Error('worker error')); } };
        w.postMessage({ type: 'init', scripts: resolveScripts().concat([]) });
      });
      ready.catch(() => { stop(); });
      return ready;
    };

    // `opts.lazy` resolves the packed ink instead of unpacked paths. When the worker is already warm the job is
    // posted SYNCHRONOUSLY (structured clone happens now, so the caller may mutate the scene right after);
    // a cold worker posts when it is ready, so callers that edit the scene in between must clone first.
    const run = (job, opts) => {
      stats.jobs += 1;
      const id = nextId++;
      const lazy = !!(opts && opts.lazy);
      const post = (resolve, reject) => {
        if (!worker) { reject(new Error('cancelled')); return; }
        pending = { id, resolve, reject, lazy };
        try { worker.postMessage({ type: 'job', id, job }); } catch (err) { pending = null; reject(err); }
      };
      const promise = (isReady && worker && !pending)
        ? new Promise(post)
        : warm().then(() => new Promise(post));
      return { promise, cancel: () => { if (pending && pending.id === id) { stats.cancels += 1; stop(); } } };
    };

    return { available, warm, run, isReady: () => isReady, busy: () => !!pending, cancel: () => { if (pending) { stats.cancels += 1; stop(); } }, terminate: stop };
  };

  const client = makeClient();
  Scene3D.ComposeClient = Object.assign({}, client, { create: makeClient, stats, WORKER_SCRIPTS });
  if (typeof module !== 'undefined' && module.exports) module.exports = Scene3D.ComposeClient;
})();
