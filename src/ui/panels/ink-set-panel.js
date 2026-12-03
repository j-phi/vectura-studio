/**
 * Ink set panel — window.Vectura.UI.InkSetPanel.
 *
 * The "Ink set" section of the right pane's Pen / Paper tab (between Paper and Pens):
 *   - a set picker (built-in sets, then My ink sets from Vectura.InkLibrary) with a menu for
 *     Export my ink sets / Import ink sets… and, for a saved set, Rename / Delete
 *   - role swatches (Key, Shadow, Accent, Tint, Paper); roles beyond the pen count are dimmed and
 *     named after the role that stands in for them (Vectura.InkMix fallback chain)
 *   - the pen-count stepper (1 to 5): sets Vectura.SETTINGS.inkMix.count, adds the pens the count
 *     needs (never recolors existing ones) and regenerates layers that follow ink roles
 *   - Apply (adds missing pens only) and Apply and recolor (also recolors the pens in use), each one
 *     undo step; Save as set… stores the first n pens' colors in My ink sets
 *
 * Applying a set changes pen colors only; strokes that name a role (meta.penId resolved at generation)
 * recolor on the next paint without regenerating geometry.
 * Strings and ranges: Vectura.INK_SETS. Installed on the UI prototype: initInkSetSection(), refreshInkSetUI().
 */
(() => {
  const G = (typeof window !== 'undefined' ? window : globalThis);
  const Vectura = G.Vectura = G.Vectura || {};
  const UI = Vectura.UI = Vectura.UI || {};

  let DEPS = null;
  const cfg = () => Vectura.INK_SETS || {};
  const S = () => cfg().UI || {};
  const settings = () => Vectura.SETTINGS || {};
  const fmt = (t, vars) => String(t || '').replace(/\{(\w+)\}/g, (_m, k) => (vars && vars[k] != null ? String(vars[k]) : ''));
  const esc = (v) => (UI.utils && UI.utils.escapeHtml ? UI.utils.escapeHtml(v) : String(v).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])));
  const toast = (message, variant = 'info') => {
    const T = UI.overlays && UI.overlays.Toast;
    if (T && typeof T.show === 'function') T.show(message, { variant });
  };
  const promptName = (opts) => {
    const Prompt = UI.overlays && UI.overlays.Prompt;
    if (Prompt && typeof Prompt.show === 'function') return Prompt.show(opts);
    const v = typeof G.prompt === 'function' ? G.prompt(opts.message || '', opts.value || '') : null;
    return Promise.resolve(v);
  };

  // The chosen set id lives in SETTINGS.inkMix.setId (a view choice; the pens carry the document's colors).
  const state = {
    get setId() { return (settings().inkMix && settings().inkMix.setId) || null; },
    set setId(id) { settings().inkMix = { ...(settings().inkMix || {}), setId: id }; },
  };
  const currentSet = () => {
    const L = Vectura.InkLibrary;
    if (!L) return null;
    return L.find(state.setId) || L.all()[0] || null;
  };
  const count = () => Vectura.InkMix.sheetCount(settings());

  // Does an Image Trace layer have a stack entry whose pen follows an ink role (role set, or Optical mix)?
  const layerUsesRoles = (layer) => {
    if (!layer || layer.type !== 'imageTrace') return false;
    const stack = layer.params && layer.params.stack;
    return Array.isArray(stack) && stack.some((e) => e && (e.role || e.style === 'opticalmix'));
  };

  // Regenerate layers whose strokes follow ink roles (Image Trace) after the pen count changes.
  const regenRoleLayers = (app) => {
    const engine = app && app.engine;
    if (!engine || !Array.isArray(engine.layers)) return;
    let any = false;
    engine.layers.forEach((layer) => {
      if (layerUsesRoles(layer)) { engine.generate(layer.id); any = true; }
    });
    if (any && engine.computeAllDisplayGeometry) engine.computeAllDisplayGeometry();
  };

  const newPen = (color, name) => {
    const taken = new Set((settings().pens || []).map((p) => p.id));
    const PL = Vectura.PenLibrary;
    let id = PL && PL.newPenId ? PL.newPenId(taken) : `pen-${Math.random().toString(36).slice(2, 9)}`;
    while (taken.has(id)) id = `pen-${Math.random().toString(36).slice(2, 9)}`;
    return { id, name, color, width: settings().strokeWidth ?? 0.3 };
  };

  /** Apply a set at n pens. Adds missing pens; recolors the pens in use only with opts.recolor. */
  function applySet(ui, set, n, opts = {}) {
    const M = Vectura.InkMix;
    const S0 = settings();
    if (!set || !M) return null;
    const app = ui && ui.app;
    const pens = Array.isArray(S0.pens) ? S0.pens : (S0.pens = []);
    const plan = M.planApply(set, pens, n, { recolor: opts.recolor });
    if (!plan.add.length && !plan.recolor.length && M.sheetCount(S0) === M.clampCount(n)) return plan;
    if (app && app.pushHistory) app.pushHistory();
    const roleMapChanged = plan.add.length > 0 || M.sheetCount(S0) !== M.clampCount(n);
    const labels = M.roles();
    plan.add.forEach((i) => {
      const pen = newPen(plan.colors[i], (labels[i] && labels[i].label) || `Pen ${i + 1}`);
      pens[i] = pen;
    });
    // The list may have had holes if i skipped; compact (indexes are contiguous in practice).
    S0.pens = pens.filter(Boolean);
    plan.recolor.forEach((i) => {
      const pen = S0.pens[i];
      if (!pen) return;
      pen.color = plan.colors[i];
      pen.themeManaged = false;
      if (app && app.engine) app.engine.layers.forEach((layer) => { if (layer.penId === pen.id) layer.color = pen.color; });
    });
    M.setSheetCount(n, S0);
    state.setId = set.id;
    if (ui && ui.renderPens) ui.renderPens();
    if (ui && ui.renderLayers) ui.renderLayers();
    // Recoloring only changes pen colors (strokes name pens), so geometry regenerates only when the role map changed.
    if (roleMapChanged) regenRoleLayers(app);
    if (app && app.render) app.render();
    refreshInkSetUI();
    return plan;
  }

  function setCount(ui, n) {
    const M = Vectura.InkMix;
    const S0 = settings();
    const next = M.clampCount(n);
    if (next === M.sheetCount(S0)) return next;
    const set = currentSet();
    // Stepping up adds the pens the new count needs, colored by the set; existing pens keep their color.
    if (set) return applySet(ui, set, next, { recolor: false }) && next;
    if (ui && ui.app && ui.app.pushHistory) ui.app.pushHistory();
    M.setSheetCount(next, S0);
    regenRoleLayers(ui && ui.app);
    refreshInkSetUI();
    return next;
  }

  const buildBody = (body) => {
    body.innerHTML = `
      <div class="ink-set-panel">
        <div class="ink-set-row">
          <label class="control-label mb-0" for="ink-set-select">${esc(S().SET_LABEL || 'Set')}</label>
          <select id="ink-set-select" class="ink-set-select" aria-label="${esc(S().SET_LABEL || 'Set')}"></select>
          <button id="btn-ink-set-menu" class="pens-more-btn" type="button" aria-haspopup="menu" aria-label="${esc(S().SECTION_TITLE || 'Ink set')}">⋯</button>
        </div>
        <div id="ink-set-swatches" class="ink-set-swatches" role="list"></div>
        <div class="ink-set-row">
          <span class="control-label mb-0">${esc(S().COUNT_LABEL || 'Pens')}</span>
          <div class="ink-set-stepper" role="group" aria-label="${esc(S().COUNT_LABEL || 'Pens')}">
            <button id="btn-ink-count-dec" type="button" class="ink-set-step" aria-label="${esc(S().COUNT_DEC || 'Fewer pens')}">−</button>
            <output id="ink-set-count" class="ink-set-count" aria-live="polite"></output>
            <button id="btn-ink-count-inc" type="button" class="ink-set-step" aria-label="${esc(S().COUNT_INC || 'More pens')}">+</button>
          </div>
        </div>
        <div class="ink-set-actions">
          <button id="btn-ink-apply" type="button" class="ink-set-btn">${esc(S().APPLY || 'Apply')}</button>
          <button id="btn-ink-apply-recolor" type="button" class="ink-set-btn">${esc(S().APPLY_RECOLOR || 'Apply and recolor')}</button>
          <button id="btn-ink-save" type="button" class="ink-set-btn">${esc(S().SAVE || 'Save as set…')}</button>
        </div>
        <p class="ink-set-hint">${esc(S().APPLY_HINT || '')}</p>
        <input type="file" id="inp-ink-set-import" class="hidden" accept=".json,application/json" aria-label="${esc(S().MENU_IMPORT || 'Import ink sets')}" tabindex="-1" />
      </div>`;
  };

  function refreshInkSetUI() {
    const doc = G.document;
    const sel = doc && doc.getElementById('ink-set-select');
    if (!sel || !Vectura.InkLibrary || !Vectura.InkMix) return;
    const L = Vectura.InkLibrary;
    const M = Vectura.InkMix;
    const mine = L.mine();
    const keep = state.setId || L.builtin()[0].id;
    state.setId = L.find(keep) ? keep : L.builtin()[0].id;
    const opt = (s) => `<option value="${esc(s.id)}"${s.id === state.setId ? ' selected' : ''}>${esc(s.name)}</option>`;
    sel.innerHTML = `<optgroup label="${esc(S().GROUP_BUILTIN || 'Built in')}">${L.builtin().map(opt).join('')}</optgroup>`
      + (mine.length ? `<optgroup label="${esc(S().GROUP_MINE || 'My ink sets')}">${mine.map(opt).join('')}</optgroup>` : '');
    const set = currentSet();
    const n = count();
    const sw = doc.getElementById('ink-set-swatches');
    if (sw && set) {
      sw.innerHTML = M.roles().map((role, i) => {
        const active = i < n;
        const stand = M.resolveRole(role.id, n);
        const color = M.colorFor(set, role.id, n);
        const note = active ? '' : fmt(S().FALLBACK_NOTE, { role: role.label, from: (M.roles().find((r) => r.id === stand) || {}).label, count: n });
        return `<div class="ink-set-swatch${active ? '' : ' is-fallback'}" role="listitem" data-role="${esc(role.id)}" title="${esc(note || role.label)}">
          <span class="ink-set-chip" style="background:${esc(set.roles[role.id] || color || '#000000')}"></span>
          <span class="ink-set-role">${esc(role.label)}</span></div>`;
      }).join('');
    }
    const out = doc.getElementById('ink-set-count');
    if (out) out.textContent = String(n);
    const dec = doc.getElementById('btn-ink-count-dec');
    const inc = doc.getElementById('btn-ink-count-inc');
    if (dec) dec.disabled = n <= (cfg().MIN_PENS || 1);
    if (inc) inc.disabled = n >= (cfg().MAX_PENS || 5);
  }

  function initInkSetSection() {
    const doc = G.document;
    const section = doc.getElementById('ink-set-global-section');
    const header = doc.getElementById('ink-set-section-header');
    const body = doc.getElementById('ink-set-section-body');
    if (!section || !header || !body || !Vectura.InkLibrary || !Vectura.InkMix) return;
    const ui = this;
    buildBody(body);
    const setCollapsed = (next) => {
      section.classList.toggle('collapsed', Boolean(next));
      body.style.display = next ? 'none' : '';
      header.setAttribute('aria-expanded', next ? 'false' : 'true');
    };
    setCollapsed(true);
    header.onclick = () => setCollapsed(!section.classList.contains('collapsed'));

    const L = Vectura.InkLibrary;
    const M = Vectura.InkMix;
    const $ = (id) => doc.getElementById(id);
    $('ink-set-select').onchange = (e) => { state.setId = e.target.value; refreshInkSetUI(); };
    $('btn-ink-count-dec').onclick = () => { setCount(ui, count() - 1); refreshInkSetUI(); };
    $('btn-ink-count-inc').onclick = () => { setCount(ui, count() + 1); refreshInkSetUI(); };
    const apply = (recolor) => {
      const set = currentSet();
      if (!set) return;
      applySet(ui, set, count(), { recolor });
      toast(fmt(S().TOAST_APPLIED, { name: set.name, count: count() }), 'success');
      refreshInkSetUI();
    };
    $('btn-ink-apply').onclick = () => apply(false);
    $('btn-ink-apply-recolor').onclick = () => apply(true);

    const saveCurrent = () => promptName({
      title: S().SAVE_PROMPT_TITLE || 'Save ink set',
      message: S().SAVE_PROMPT_MESSAGE || 'Name',
      value: S().DEFAULT_NAME || 'My ink set',
      confirmLabel: S().SAVE_PROMPT_CONFIRM || 'Save',
    }).then((name) => {
      if (name == null || !String(name).trim()) return null;
      const res = L.saveFromPens(String(name), settings().pens || [], count());
      if (res && res.ok) { state.setId = res.item.id; toast(fmt(S().TOAST_SAVED, { name: res.item.name }), 'success'); refreshInkSetUI(); }
      else toast(res && res.reason === 'full' ? S().TOAST_FULL : S().TOAST_FAILED, 'danger');
      return res;
    });
    $('btn-ink-save').onclick = () => { saveCurrent(); };

    const input = $('inp-ink-set-import');
    const doImport = (text) => {
      const res = L.importText(text);
      if (res && res.ok) { toast(fmt(S().TOAST_IMPORTED, { count: res.added.length }), 'success'); refreshInkSetUI(); } else toast(S().TOAST_FAILED, 'danger');
      return res;
    };
    input.addEventListener('change', () => {
      const file = input.files && input.files[0];
      input.value = '';
      if (!file || file.size > ((cfg().LIBRARY || {}).maxBytes || 131072)) { if (file) toast(S().TOAST_FAILED, 'danger'); return; }
      file.text().then(doImport, () => toast(S().TOAST_FAILED, 'danger'));
    });
    const exportMine = () => {
      if (!L.mine().length) { toast(S().TOAST_NOTHING, 'info'); return null; }
      const res = L.exportMine();
      if (res && res.ok) {
        const D = Vectura.Download;
        try { const blob = new Blob([res.text], { type: 'application/json' }); if (D && D.saveBlob) D.saveBlob(blob, res.filename); } catch (_e) { /* ignore */ }
        toast(fmt(S().TOAST_EXPORTED, { count: res.count }), 'success');
      }
      return res;
    };
    let menu = null;
    $('btn-ink-set-menu').onclick = (e) => {
      e.preventDefault(); e.stopPropagation();
      const Menu = UI.overlays && UI.overlays.Menu;
      if (typeof Menu !== 'function') return;
      const set = currentSet();
      const items = [
        { key: 'export', label: S().MENU_EXPORT || 'Export my ink sets' },
        { key: 'import', label: S().MENU_IMPORT || 'Import ink sets…' },
      ];
      if (set && !set.builtin) items.push({ separator: true }, { key: 'rename', label: S().MENU_RENAME || 'Rename…' }, { key: 'delete', label: S().MENU_DELETE || 'Delete from my sets' });
      const onSelect = (key) => {
        if (key === 'export') exportMine();
        else if (key === 'import') input.click();
        else if (key === 'rename' && set) {
          promptName({ title: S().MENU_RENAME, message: S().SAVE_PROMPT_MESSAGE, value: set.name, confirmLabel: S().SAVE_PROMPT_CONFIRM })
            .then((name) => { if (name && String(name).trim()) { L.library().rename(set.id, String(name)); refreshInkSetUI(); } });
        } else if (key === 'delete' && set) { L.library().remove(set.id); state.setId = null; refreshInkSetUI(); }
      };
      if (menu && menu.isOpen()) { menu.close(); return; }
      if (!menu) menu = Menu(doc.body, { items, onSelect }); else menu.update({ items, onSelect });
      menu.open(e.currentTarget);
    };
    if (L.library()) L.library().onChange(() => refreshInkSetUI());
    refreshInkSetUI();
    // Test/automation seam: the same flows the controls drive.
    ui._inkSetActions = { applySet: (set, n, o) => applySet(ui, set, n, o), setCount: (n) => setCount(ui, n), saveCurrent, exportMine, doImport, apply, refresh: refreshInkSetUI };
  }

  UI.InkSetPanel = {
    bind(deps) { DEPS = deps || {}; },
    applySet,
    setCount,
    refreshInkSetUI,
    installOn(proto) {
      proto.initInkSetSection = function () { return initInkSetSection.call(this); };
      proto.refreshInkSetUI = function () { return refreshInkSetUI.call(this); };
    },
  };
})();
