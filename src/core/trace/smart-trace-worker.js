/* Smart Trace worker (classic worker) speaking the PreviewScheduler worker protocol:
 *   in  { type:'job', id, key, stage, payload:{ raster:{width,height,data}, params } }
 *   out { type:'result', id, stage, result }  or  { type:'error', id, message }
 * The core is a plain IIFE on window.Vectura, so `window` is shimmed to the worker scope. */
/* global importScripts */
self.window = self;
importScripts('../../config/smart-trace.js', './smart-trace-core.js');
self.onmessage = (e) => {
  const m = e.data || {};
  if (m.type !== 'job') return;
  try {
    const { raster, params } = m.payload;
    self.postMessage({ type: 'result', id: m.id, stage: m.stage, result: self.Vectura.SmartTraceCore.trace(raster, params) });
  } catch (err) {
    self.postMessage({ type: 'error', id: m.id, message: String((err && err.message) || err) });
  }
};
