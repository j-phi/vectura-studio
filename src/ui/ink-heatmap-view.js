/**
 * Ink build-up heat map view - window.Vectura.UI.InkHeatmapView (w4 heatmap).
 *
 * The canvas side of the heat map. The renderer calls draw() once per frame (one line in renderer.js) when the
 * View > Ink Build-up Heat Map toggle is on. The map is computed from the layers' renderable paths and pen widths,
 * in a worker when one exists, and cached until the geometry changes. Overlay only: it never touches an export.
 *
 *   InkHeatmapView.toggle(renderer) / set(renderer, on)
 *   InkHeatmapView.draw(renderer, ctx, profile)     ctx is in paper millimetres
 *   InkHeatmapView.paint(ctx, heat, offscreenFactory?)  draw a computed map in the ctx's current coordinates
 *   InkHeatmapView.legend(max)                      { low, high, text } for a legend row
 */
(() => {
  const G = (typeof window !== 'undefined' ? window : globalThis);
  const Vectura = G.Vectura = G.Vectura || {};
  const UI = Vectura.UI = Vectura.UI || {};

  const fmt = (s, o) => String(s).replace(/\{(\w+)\}/g, (m, k) => (o && o[k] != null ? o[k] : m));
  const IH = () => Vectura.InkHeatmap;
  const CFG = () => Vectura.INK_HEATMAP;
  const TXT = () => Vectura.INK_HEATMAP_TEXT || {};

  let tokenSeq = 0;
  const tokens = typeof WeakMap === 'function' ? new WeakMap() : null;
  const tokenOf = (obj) => {
    if (!tokens || !obj || typeof obj !== 'object') return 0;
    let t = tokens.get(obj);
    if (!t) { tokenSeq += 1; t = tokenSeq; tokens.set(obj, t); }
    return t;
  };

  const penWidthFor = (layer) => {
    const pens = (Vectura.SETTINGS && Vectura.SETTINGS.pens) || [];
    const pen = pens.find((p) => p && p.id === layer.penId);
    return Number(pen && pen.width) > 0 ? Number(pen.width) : (Number(layer.strokeWidth) > 0 ? Number(layer.strokeWidth) : 0.35);
  };

  const layerPaths = (engine, layer) => {
    const raw = (engine.getRenderablePaths ? engine.getRenderablePaths(layer, { useOptimized: false }) : layer.paths) || [];
    const GU = Vectura.GeometryUtils;
    return raw.map((p) => {
      if (!Array.isArray(p)) return null;
      return GU && typeof GU.flattenSmoothedPath === 'function' ? (GU.flattenSmoothedPath(p) || p) : p;
    }).filter(Boolean);
  };

  // Cheap geometry signature: layer ids, widths and the identity of each path array.
  const signature = (engine) => {
    const parts = [];
    (engine.layers || []).forEach((l) => {
      if (!l || l.visible === false || l.isGroup) return;
      const raw = (engine.getRenderablePaths ? engine.getRenderablePaths(l, { useOptimized: false }) : l.paths) || [];
      parts.push(`${l.id}:${penWidthFor(l)}:${raw.length}:${tokenOf(raw)}:${raw.length ? tokenOf(raw[0]) : 0}:${raw.length ? tokenOf(raw[raw.length - 1]) : 0}`);
    });
    return parts.join('|');
  };

  const state = { sig: '', heat: null, pending: false, error: '' };

  const paint = (ctx, heat, makeCanvas) => {
    if (!ctx || !heat || !heat.ok) return false;
    const mk = makeCanvas || (() => (typeof document !== 'undefined' ? document.createElement('canvas') : null));
    const off = mk();
    if (!off) return false;
    off.width = heat.cols; off.height = heat.rows;
    const octx = off.getContext('2d');
    if (!octx || typeof octx.createImageData !== 'function') return false;
    const img = octx.createImageData(heat.cols, heat.rows);
    img.data.set(IH().toRGBA(heat));
    octx.putImageData(img, 0, 0);
    ctx.save();
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(off, heat.originX, heat.originY, heat.cols * heat.cell, heat.rows * heat.cell);
    ctx.restore();
    return true;
  };

  const legend = (max) => {
    const sat = (CFG() && CFG().saturateAt) || 6;
    const t = TXT();
    const top = Math.min(sat, Math.max(2, max || sat));
    return { low: fmt(t.LEGEND_LOW || '1 pass'), high: fmt(t.LEGEND_HIGH || '{max}+ passes', { max: top }), text: fmt(t.NOTE || '', { max: sat }) };
  };

  const ensure = (renderer) => {
    const engine = renderer.engine;
    if (!engine || !IH()) return;
    const sig = signature(engine);
    if (sig === state.sig && (state.heat || state.pending)) return;
    state.sig = sig; state.pending = true; state.error = '';
    const paths = IH().fromLayers(engine.layers, (l) => layerPaths(engine, l), penWidthFor);
    IH().computeAsync({ paths }).then((heat) => {
      if (state.sig !== sig) return;
      state.pending = false;
      state.heat = heat;
      state.error = heat && heat.error === 'too-many-segments' ? fmt(TXT().TOO_MANY || '', { n: heat.segments }) : '';
      if (state.error && typeof console !== 'undefined') console.warn(state.error);
      if (renderer.inkHeatmap && typeof renderer.draw === 'function') renderer.draw();
    });
  };

  const draw = (renderer, ctx) => {
    if (!renderer || !renderer.inkHeatmap) return;
    ensure(renderer);
    const heat = state.heat;
    if (!heat || !heat.ok) return;
    ctx.save();
    paint(ctx, heat);
    ctx.restore();
  };

  const syncUI = (renderer) => {
    if (typeof document === 'undefined') return;
    const on = Boolean(renderer && renderer.inkHeatmap);
    const item = document.getElementById('btn-view-ink-heatmap');
    if (item) item.setAttribute('aria-checked', on ? 'true' : 'false');
    const check = document.getElementById('view-ink-heatmap-checkmark');
    if (check) check.style.visibility = on ? 'visible' : 'hidden';
    const chip = document.getElementById('ink-heatmap-chip');
    if (chip) chip.hidden = !on;
  };

  const set = (renderer, on) => {
    if (!renderer) return false;
    const next = Boolean(on);
    renderer.inkHeatmap = next;
    if (!next) { state.sig = ''; state.heat = null; state.pending = false; }
    syncUI(renderer);
    if (typeof renderer.draw === 'function') renderer.draw();
    return next;
  };

  const toggle = (renderer) => set(renderer, !(renderer && renderer.inkHeatmap));

  UI.InkHeatmapView = { draw, paint, legend, set, toggle, syncUI, _state: state };
  if (typeof module !== 'undefined' && module.exports) module.exports = UI.InkHeatmapView;
})();
