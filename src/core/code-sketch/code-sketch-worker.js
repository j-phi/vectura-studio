/* Code layer worker (w3-gen-c), classic worker. One job per worker: the page terminates it afterwards
 * and on timeout.
 *   in   { type:'job', id, payload:{ source, params, seed, width, height, limits } }
 *   out  { type:'started', id }   (the page starts its timeout clock here)
 *        { type:'result', id, result }   or   { type:'error', id, message }
 * The sandbox is installed before the first job: no network, no timers, no importScripts, no
 * nested workers, no eval or Function constructor. See code-sketch-core.js `lockdown`. */
/* global importScripts */
self.window = self;
importScripts('./code-sketch-core.js');
(() => {
  const post = self.postMessage.bind(self);
  const Core = self.Vectura.CodeSketchCore;
  Core.lockdown(self);
  self.onmessage = (e) => {
    const m = e.data || {};
    if (m.type !== 'job') return;
    post({ type: 'started', id: m.id });
    try {
      post({ type: 'result', id: m.id, result: Core.run(m.payload || {}) });
    } catch (err) {
      post({ type: 'error', id: m.id, message: String((err && err.message) || err) });
    }
  };
})();
