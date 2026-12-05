/**
 * Vectura Studio - parametric shapes in the Shape tool flyout (wave 2, workflow lane).
 *
 * The flyout buttons (`shape-spiral`, `shape-spirograph`, ...) are ordinary toolbar tools. Choosing one
 * switches to the existing algorithm-draw gesture with the matching algorithm: drag a box and a
 * layer of that algorithm appears sized to it, editable from the layer controls afterward.
 * Entries come from `Vectura.PARAMETRIC_SHAPES`.
 *
 * Implementation: wraps `app.ui.setActiveTool` (to translate the tool id) and
 * `renderer.onAlgoDrawComplete` (to seed the new layer's defaults for one placement). Nothing in
 * renderer.js or toolbar.js changes.
 */
(() => {
  const G = (typeof window !== 'undefined' ? window : globalThis);
  const Vectura = G.Vectura = G.Vectura || {};
  const UI = Vectura.UI = Vectura.UI || {};

  const entries = () => Vectura.PARAMETRIC_SHAPES || [];
  const byTool = (tool) => {
    const m = /^shape-(.+)$/.exec(String(tool || ''));
    return m ? entries().find((e) => e.id === m[1]) || null : null;
  };

  const st = { pending: null, installed: false, timer: 0 };

  // Seed ALGO_DEFAULTS for exactly one layer creation, then put them back.
  const withSeededDefaults = (entry, fn) => {
    const defs = Vectura.ALGO_DEFAULTS && Vectura.ALGO_DEFAULTS[entry.algo];
    const saved = {};
    const keys = Object.keys(entry.params || {});
    if (defs) keys.forEach((k) => { saved[k] = defs[k]; defs[k] = entry.params[k]; });
    try { return fn(); } finally {
      if (defs) keys.forEach((k) => { if (saved[k] === undefined) delete defs[k]; else defs[k] = saved[k]; });
    }
  };

  const select = (ui, entry) => {
    const renderer = ui.app && ui.app.renderer;
    if (!renderer) return;
    st.pending = entry;
    renderer.algoDraftType = entry.algo;
  };

  const install = () => {
    const app = G.app;
    if (!app || !app.ui || !app.renderer || typeof app.ui.setActiveTool !== 'function' || typeof app.renderer.onAlgoDrawComplete !== 'function') return false;
    if (st.installed) return true;
    const ui = app.ui;
    const renderer = app.renderer;
    const origSet = ui.setActiveTool;
    ui.setActiveTool = function setActiveToolWithShapes(tool, options) {
      const entry = byTool(tool);
      if (entry) {
        select(ui, entry);
        return origSet.call(this, 'algo-draw', options);
      }
      if (tool === 'algo-draw' && !(options && options.keepPending)) {
        // The plain algorithm-draw tool never inherits a pending shape's defaults.
        if (st.pending && renderer.algoDraftType !== st.pending.algo) st.pending = null;
      }
      return origSet.call(this, tool, options);
    };
    const origDone = renderer.onAlgoDrawComplete;
    renderer.onAlgoDrawComplete = function onAlgoDrawWithShapes(payload) {
      const entry = st.pending && payload && payload.algoType === st.pending.algo ? st.pending : null;
      if (!entry) return origDone.call(this, payload);
      return withSeededDefaults(entry, () => origDone.call(this, payload));
    };
    st.installed = true;
    return true;
  };

  const start = () => {
    if (install() || st.timer) return;
    st.timer = G.setInterval(() => { if (install()) { G.clearInterval(st.timer); st.timer = 0; } }, 100);
  };

  UI.ShapeFlyout = { byTool, install, withSeededDefaults, _state: st };

  if (G.document && typeof G.addEventListener === 'function') {
    if (G.document.readyState === 'complete') start();
    else G.addEventListener('load', start, { once: true });
  }
})();
