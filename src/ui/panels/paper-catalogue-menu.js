/**
 * Brand papers menu (Paper panel) — Vectura.UI.PaperCatalogue.   (w2-ink-b)
 *
 *   install(panelHost, app)   adds a "Brand papers…" button to the paper
 *                             panel's custom bar
 *   apply(entry, app)         saves the sheet to My papers (reusing an entry
 *                             of the same name) and applies it to the document
 *   customEntry(entry)        the My papers library entry for a catalogue sheet
 *
 * Data: src/config/paper-catalogue.js. Preview only.
 */
(() => {
  const G = (typeof window !== 'undefined' ? window : globalThis);
  const Vectura = G.Vectura = G.Vectura || {};
  const UI = Vectura.UI = Vectura.UI || {};

  const ui = () => (Vectura.PAPER_CATALOGUE && Vectura.PAPER_CATALOGUE.UI) || {};
  const fmt = (s, vars) => String(s || '').replace(/\{(\w+)\}/g, (_m, k) => (vars && vars[k] != null ? vars[k] : ''));
  const toast = (message, variant = 'info') => {
    const T = UI.overlays && UI.overlays.Toast;
    if (T && typeof T.show === 'function') {
      try { T.show({ message, variant }); } catch (_e) { /* best-effort */ }
    }
  };
  const entries = () => (Vectura.PAPER_CATALOGUE && Vectura.PAPER_CATALOGUE.ENTRIES) || [];
  const labelOf = (e) => `${e.brand} ${e.name}`;

  // The My papers library entry (params default to the base type's values).
  const customEntry = (entry, id = null) => {
    const T = Vectura.PAPERS && Vectura.PAPERS.TYPES;
    const base = (T && T[entry.base]) || {};
    const params = {};
    ((Vectura.PAPERS && Vectura.PAPERS.PARAM_KEYS) || []).forEach((k) => {
      params[k] = Object.prototype.hasOwnProperty.call(entry.params || {}, k) ? entry.params[k] : base[k];
    });
    return {
      id, name: labelOf(entry), base: entry.base, color: entry.color,
      defaultTexture: entry.texture, defaultBleed: entry.bleed, defaultScale: 1, params,
    };
  };

  const apply = (entry, app) => {
    const P = Vectura.Paper;
    const lib = P && P.customLibrary ? P.customLibrary() : null;
    if (!P || !lib || !entry) return null;
    const name = labelOf(entry);
    const prev = lib.list().find((it) => it.name === name);
    const res = lib.put(customEntry(entry, prev ? prev.id : null));
    if (!res || !res.ok) { toast(fmt(ui().TOAST_FAILED, { name }), 'danger'); return null; }
    const next = P.fromCustomEntry(res.item, P.effective());
    if (!next) { toast(fmt(ui().TOAST_FAILED, { name }), 'danger'); return null; }
    if (app && typeof app.setProjectPaper === 'function') app.setProjectPaper(next, { history: true });
    else P.setActive(next, { app, history: true, render: true });
    toast(fmt(ui().TOAST_APPLIED, { name }), 'success');
    return res.item;
  };

  const menuItems = () => {
    const out = [];
    let brand = null;
    entries().forEach((e) => {
      if (e.brand !== brand) { brand = e.brand; out.push({ category: brand, key: `cat-${brand}`, label: brand }); }
      out.push({ key: e.id, label: `${e.name}${e.estimated ? ui().ESTIMATED_SUFFIX || '' : ''}` });
    });
    return out;
  };

  const install = (host, app) => {
    if (!host || !host.querySelector) return null;
    const bar = host.querySelector('.paper-custom-bar');
    if (!bar || bar.querySelector('#btn-paper-catalogue')) return null;
    const doc = host.ownerDocument;
    const btn = doc.createElement('button');
    btn.type = 'button';
    btn.id = 'btn-paper-catalogue';
    btn.className = 'paper-action-btn paper-catalogue-btn';
    btn.setAttribute('aria-haspopup', 'menu');
    btn.textContent = ui().BUTTON || 'Brand papers…';
    btn.title = ui().BUTTON_TITLE || '';
    const libBtn = bar.querySelector('#btn-paper-library-menu');
    bar.insertBefore(btn, libBtn || null);
    let menu = null;
    btn.addEventListener('click', () => {
      const M = UI.overlays && UI.overlays.Menu;
      if (typeof M !== 'function') return;
      const onSelect = (key) => {
        const entry = entries().find((e) => e.id === key);
        if (entry) apply(entry, app);
      };
      if (menu && menu.isOpen()) menu.close();
      if (!menu) menu = M(doc.body, { items: menuItems(), onSelect });
      else menu.update({ items: menuItems(), onSelect });
      menu.el.classList.add('paper-menu');
      menu.open(btn);
    });
    return btn;
  };

  UI.PaperCatalogue = { install, apply, customEntry, menuItems };
})();
