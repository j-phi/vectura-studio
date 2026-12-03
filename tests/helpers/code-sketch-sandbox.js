/**
 * Test harness for the Code layer worker (w3-gen-c). Loads the REAL worker script and core in a node `vm`
 * context that imitates a dedicated worker scope: a WorkerGlobalScope prototype chain, a network that
 * counts every call, importScripts, postMessage. Production code never evaluates sketches anywhere else.
 */
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.resolve(__dirname, '../..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

const createSandbox = () => {
  const out = [];
  const network = { calls: [] };
  const context = vm.createContext({ console });
  const run = (code, filename) => vm.runInContext(code, context, { filename });

  run(`
    globalThis.WorkerGlobalScope = class WorkerGlobalScope {};
    Object.setPrototypeOf(globalThis, WorkerGlobalScope.prototype);
    globalThis.self = globalThis;
  `, 'scope-setup.js');
  // Network and friends: the originals live on the prototype (as in a browser) and on the scope.
  context.__net = (name) => (...args) => { network.calls.push({ name, args: args.map(String) }); throw new Error(`REAL ${name} CALLED`); };
  run(`
    for (const n of ['fetch', 'importScripts']) {
      Object.defineProperty(WorkerGlobalScope.prototype, n, { value: __net(n), writable: true, configurable: true });
    }
    for (const n of ['XMLHttpRequest', 'WebSocket', 'EventSource', 'Worker', 'SharedWorker', 'BroadcastChannel']) {
      globalThis[n] = function () { __net(n)(); };
    }
    globalThis.setTimeout = __net('setTimeout');
  `, 'net-setup.js');
  context.__post = (msg) => { out.push(msg); };
  context.__loadScript = (rel) => { run(read(path.join('src/core/code-sketch', rel.replace(/^\.\//, ''))), rel); };
  run(`
    globalThis.postMessage = (m) => __post(m);
    globalThis.importScripts = (rel) => __loadScript(rel);
  `, 'worker-env.js');
  // The real importScripts is replaced by the loader above for the single load of the worker script.
  run(read('src/core/code-sketch/code-sketch-worker.js'), 'code-sketch-worker.js');

  let id = 0;
  const job = (payload) => {
    const start = out.length;
    id += 1;
    context.__msg = { type: 'job', id, payload };
    run('globalThis.onmessage({ data: __msg })', 'dispatch.js');
    const msgs = out.slice(start);
    const result = msgs.find((m) => m.type === 'result');
    const error = msgs.find((m) => m.type === 'error');
    return { messages: msgs, started: msgs.some((m) => m.type === 'started'), result: result ? JSON.parse(JSON.stringify(result.result)) : null, error };
  };
  const exec = (code) => run(code, 'probe.js');
  return { job, exec, network, context, out };
};

const sketch = (source, extra = {}) => ({
  source, params: {}, seed: 7, width: 200, height: 150, limits: { maxPaths: 5000, maxPoints: 200000 }, ...extra,
});

module.exports = { createSandbox, sketch };
