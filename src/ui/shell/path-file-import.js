/**
 * Vectura Studio - JSON path import UI glue (wave 2, workflow lane).
 *
 * File > Import already opens the SVG file picker. This module widens it to JSON path files
 * (see docs/json-path-format.md) by wrapping `ui.importSvgFile`: a `.json` file is parsed by
 * `Vectura.JsonPathImport` and turned into one layer per JSON layer; anything else goes to the
 * original SVG importer untouched.
 *
 * Public API (window.Vectura.UI.PathFileImport):
 *   isJsonFile(file)                        -> boolean
 *   createLayersFromGroups(ui, groups, extent, opts) -> Layer[]   (shared with the file link)
 *   importJsonText(ui, text, fileName)      -> { ok, layers?, error? }
 *   importJsonFile(ui, file)
 *   install()
 */
(() => {
  const G = (typeof window !== 'undefined' ? window : globalThis);
  const Vectura = G.Vectura = G.Vectura || {};
  const UI = Vectura.UI = Vectura.UI || {};

  const toast = (message, variant = 'info', duration = 3500) => {
    const T = Vectura.UI && Vectura.UI.overlays && Vectura.UI.overlays.Toast;
    if (T && typeof T.show === 'function') {
      try { T.show({ message, variant, duration }); } catch (_) { /* noop */ }
    }
  };

  const isJsonFile = (file) => {
    const name = String((file && file.name) || '').toLowerCase();
    return name.endsWith('.json') || (file && file.type === 'application/json');
  };

  const showError = (ui, title, text) => {
    toast(title, 'danger', 6000);
    if (ui && typeof ui.openModal === 'function' && G.document) {
      const body = G.document.createElement('p');
      body.className = 'modal-text';
      body.textContent = text;
      ui.openModal({ title, body });
    }
  };

  // A layer's pen decides its drawn color, so an imported color reuses a pen of the same color when the
  // document has one; otherwise the layer is unassigned from its pen and keeps the color itself.
  const applyStroke = (layer, color) => {
    const pens = (Vectura.SETTINGS && Vectura.SETTINGS.pens) || [];
    const want = String(color).trim().toLowerCase();
    const pen = pens.find((p) => String(p.color || '').trim().toLowerCase() === want);
    layer.color = color;
    if (pen) { layer.penId = pen.id; layer.color = pen.color; } else layer.penId = null;
  };

  // structuredClone drops the `meta` property of a point array, which carries tap / closed flags.
  const clonePathsKeepMeta = (paths) => (paths || []).map((path) => {
    const copy = path.map((pt) => ({ x: pt.x, y: pt.y }));
    if (path.meta) copy.meta = JSON.parse(JSON.stringify(path.meta));
    return copy;
  });

  /**
   * One shape layer per group, all offset together so the drawing (or its declared width x height
   * box) is centered on the page. `groups` hold millimeter point arrays (see json-path-import.js).
   */
  const createLayersFromGroups = (ui, groups, extent, opts = {}) => {
    const Layer = Vectura.Layer;
    const engine = ui.app.engine;
    const { width, height } = engine.currentProfile;
    const dx = opts.offset ? opts.offset.dx
      : (extent && Number.isFinite(extent.minX) ? width / 2 - (extent.minX + extent.maxX) / 2 : 0);
    const dy = opts.offset ? opts.offset.dy
      : (extent && Number.isFinite(extent.minY) ? height / 2 - (extent.minY + extent.maxY) / 2 : 0);
    const created = [];
    groups.forEach((group) => {
      const id = Vectura.generateId();
      const name = ui.getUniqueLayerName ? ui.getUniqueLayerName(group.name || 'Imported Paths', id) : (group.name || 'Imported Paths');
      const layer = new Layer(id, 'shape', name);
      layer.params.seed = 0;
      layer.params.smoothing = 0;
      layer.params.simplify = 0;
      layer.params.curves = false;
      layer.params.posX = dx;
      layer.params.posY = dy;
      layer.sourcePaths = clonePathsKeepMeta(group.paths);
      if (group.stroke) applyStroke(layer, group.stroke);
      if (Number.isFinite(group.strokeWidth)) layer.strokeWidth = group.strokeWidth;
      if (opts.source) layer.linkedSource = opts.source;
      engine.layers.push(layer);
      engine.generate(layer.id);
      created.push(layer);
    });
    created.offset = { dx, dy };
    return created;
  };

  const finishImport = (ui, created) => {
    const primary = created[created.length - 1];
    if (primary && ui.app.renderer) {
      ui.app.engine.activeLayerId = primary.id;
      ui.app.renderer.setSelection([primary.id], primary.id);
    }
    ui.renderLayers();
    ui.buildControls();
    ui.updateFormula();
    ui.app.render();
  };

  const importJsonText = (ui, text, fileName = '') => {
    const parser = Vectura.JsonPathImport;
    if (!parser) return { ok: false, error: 'JSON path import is not loaded.' };
    const res = parser.parse(text);
    if (!res.ok) return res;
    if (ui.app.pushHistory) ui.app.pushHistory();
    const created = createLayersFromGroups(ui, res.groups, res.extent);
    finishImport(ui, created);
    const s = res.stats;
    const tapNote = s.taps ? `, ${s.taps} tap${s.taps === 1 ? '' : 's'}` : '';
    toast(`Imported ${created.length} layer${created.length === 1 ? '' : 's'} (${s.paths} path${s.paths === 1 ? '' : 's'}${tapNote})`, 'success');
    if (res.warnings.length) toast(res.warnings.slice(0, 3).join(' '), 'warning', 8000);
    return { ok: true, layers: created, warnings: res.warnings, stats: s, fileName };
  };

  const importJsonFile = (ui, file) => {
    const reader = new FileReader();
    reader.onload = () => {
      const res = importJsonText(ui, String(reader.result || ''), file.name);
      if (!res.ok) showError(ui, 'JSON Import Failed', `${file.name || 'The file'}: ${res.error}`);
    };
    reader.onerror = () => showError(ui, 'JSON Import Failed', `Could not read "${file.name}" from disk.`);
    reader.readAsText(file);
  };

  const state = { installed: false, timer: 0 };

  const install = () => {
    const app = G.app;
    if (!app || !app.ui || typeof app.ui.importSvgFile !== 'function') return false;
    if (state.installed) return true;
    const ui = app.ui;
    const origSvg = ui.importSvgFile;
    ui.importSvgFile = function importSvgOrJson(file) {
      if (file && isJsonFile(file)) return importJsonFile(ui, file);
      return origSvg.call(this, file);
    };
    state.installed = true;
    return true;
  };

  const start = () => {
    if (install() || state.timer) return;
    state.timer = G.setInterval(() => { if (install()) { G.clearInterval(state.timer); state.timer = 0; } }, 100);
  };

  UI.PathFileImport = { isJsonFile, createLayersFromGroups, finishImport, importJsonText, importJsonFile, clonePathsKeepMeta, install, _state: state };

  if (G.document && typeof G.addEventListener === 'function') {
    if (G.document.readyState === 'complete') start();
    else G.addEventListener('load', start, { once: true });
  }
})();
