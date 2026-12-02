/**
 * Pen catalogue browser (Catalog tab of the pen picker) — Vectura.UI.PenCataloguePanel.   (w2-ink-b)
 *
 *   mount(host, { app, onAdded }) -> { refresh }
 *
 * Search + brand / family / width filters over Vectura.PEN_CATALOGUE; each
 * card picks a size and a colour and offers "Add to document" (a pen in
 * SETTINGS.pens, one undo step; layers are NOT reassigned) and "Add to My
 * pens" (the browser-local pen library). All strings live in
 * PEN_CATALOGUE.UI. DOM is built with textContent only.
 */
(() => {
  const G = (typeof window !== 'undefined' ? window : globalThis);
  const Vectura = G.Vectura = G.Vectura || {};
  const UI = Vectura.UI = Vectura.UI || {};
  if (UI.PenCataloguePanel) return;

  const ui = () => (Vectura.PEN_CATALOGUE && Vectura.PEN_CATALOGUE.UI) || {};
  const fmt = (s, vars) => String(s || '').replace(/\{(\w+)\}/g, (_m, k) => (vars && vars[k] != null ? vars[k] : ''));
  const toast = (message, variant = 'info') => {
    const T = UI.overlays && UI.overlays.Toast;
    if (T && typeof T.show === 'function') {
      try { T.show({ message, variant }); } catch (_e) { /* best-effort */ }
    }
  };

  const el = (doc, tag, cls, text) => {
    const n = doc.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  };
  const option = (doc, value, label) => {
    const o = doc.createElement('option');
    o.value = value;
    o.textContent = label;
    return o;
  };

  // Add a pen record to the document's pen list (deduped on model, size,
  // colour, effect and ink). Returns { pen, added }.
  const sameLook = (a, b) => a.model === b.model && a.size === b.size && `${a.color}`.toLowerCase() === `${b.color}`.toLowerCase()
    && (a.effect || '') === (b.effect || '') && JSON.stringify(a.ink || null) === JSON.stringify(b.ink || null)
    && Math.abs(a.width - b.width) < 1e-6;
  const addToDocument = (pens, pen) => {
    const existing = pens.find((p) => p && sameLook(p, pen));
    if (existing) return { pen: existing, added: false };
    pens.push(pen);
    return { pen, added: true };
  };

  const mount = (host, opts = {}) => {
    const C = Vectura.PenCatalogue;
    const doc = host.ownerDocument;
    const L = ui();
    const app = opts.app || G.app || null;
    const picks = new Map(); // family id -> { size, colour }
    const f = { query: '', brand: '', family: '', band: '' };

    host.textContent = '';
    host.classList.add('pen-cat');
    const search = el(doc, 'input', 'pen-cat-search');
    search.type = 'search';
    search.placeholder = L.SEARCH_PLACEHOLDER || 'Search';
    search.setAttribute('aria-label', L.SEARCH_PLACEHOLDER || 'Search');
    search.autocomplete = 'off';
    const filters = el(doc, 'div', 'pen-cat-filters');
    const brandSel = el(doc, 'select', 'pen-cat-brand');
    const familySel = el(doc, 'select', 'pen-cat-family');
    const bandSel = el(doc, 'select', 'pen-cat-band');
    brandSel.setAttribute('aria-label', 'Brand');
    familySel.setAttribute('aria-label', 'Family');
    bandSel.setAttribute('aria-label', 'Width');
    filters.append(brandSel, familySel, bandSel);
    const list = el(doc, 'div', 'pen-cat-list');
    host.append(search, filters, list);

    const fillFilters = () => {
      brandSel.textContent = '';
      brandSel.appendChild(option(doc, '', L.ALL_BRANDS || 'All brands'));
      C.brands().forEach((b) => brandSel.appendChild(option(doc, b, b)));
      brandSel.value = f.brand;
      familySel.textContent = '';
      familySel.appendChild(option(doc, '', L.ALL_FAMILIES || 'All families'));
      C.familiesOf(f.brand).forEach((fam) => familySel.appendChild(option(doc, fam.id, fam.family)));
      familySel.value = f.family;
      bandSel.textContent = '';
      bandSel.appendChild(option(doc, '', L.ALL_WIDTHS || 'Any width'));
      ((Vectura.PEN_CATALOGUE && Vectura.PEN_CATALOGUE.WIDTH_BANDS) || []).forEach((b) => bandSel.appendChild(option(doc, b.id, b.label)));
      bandSel.value = f.band;
    };

    const penFor = (fam) => {
      const pick = picks.get(fam.id) || {};
      return C.makePen(fam, pick.size, pick.colour);
    };

    const addDoc = (fam) => {
      const pen = penFor(fam);
      const S = Vectura.SETTINGS || {};
      if (!pen || !app) return null;
      if (!Array.isArray(S.pens)) S.pens = [];
      if (app.pushHistory) app.pushHistory();
      const res = addToDocument(S.pens, pen);
      if (app.ui) {
        if (app.ui.renderPens) app.ui.renderPens();
        if (app.ui.renderLayers) app.ui.renderLayers();
      }
      if (app.render) app.render();
      toast(fmt(L.TOAST_ADDED, { name: res.pen.name }), 'success');
      if (typeof opts.onAdded === 'function') opts.onAdded(res.pen, 'document');
      return res.pen;
    };

    const addMine = (fam) => {
      const pen = penFor(fam);
      const lib = Vectura.PenLibrary && Vectura.PenLibrary.library ? Vectura.PenLibrary.library() : null;
      if (!pen || !lib) { toast(L.TOAST_SAVE_FAILED, 'danger'); return null; }
      const res = lib.put(Vectura.PenLibrary.toFilePen(pen));
      if (!res || !res.ok) { toast(L.TOAST_SAVE_FAILED, 'danger'); return null; }
      toast(fmt(L.TOAST_SAVED, { name: res.item.name }), 'success');
      if (typeof opts.onAdded === 'function') opts.onAdded(res.item, 'library');
      return res.item;
    };

    const renderCard = (fam) => {
      const card = el(doc, 'div', 'pen-cat-card');
      card.dataset.familyId = fam.id;
      const sizes = C.sizesOf(fam);
      let colours = C.coloursOf(fam);
      const pick = picks.get(fam.id) || { size: fam.defaultSize, colour: colours[0] && colours[0].name };
      picks.set(fam.id, pick);

      const head = el(doc, 'div', 'pen-cat-head');
      const dot = el(doc, 'span', 'pen-cat-dot');
      const title = el(doc, 'span', 'pen-cat-title', `${fam.brand} ${fam.family}`);
      head.append(dot, title);
      if (sizes.some((x) => x.estimated)) {
        const badge = el(doc, 'span', 'pen-cat-badge', L.ESTIMATED || 'estimated');
        badge.title = fam.source.note;
        head.appendChild(badge);
      }
      const meta = el(doc, 'div', 'pen-cat-meta');

      const row = el(doc, 'div', 'pen-cat-row');
      const sizeSel = el(doc, 'select', 'pen-cat-size');
      sizeSel.setAttribute('aria-label', L.SIZE || 'Size');
      sizes.forEach((s) => sizeSel.appendChild(option(doc, s.label, `${s.label} · ${s.displayMm} mm`)));
      sizeSel.value = pick.size && sizes.some((s) => s.label === pick.size) ? pick.size : sizes[0].label;
      pick.size = sizeSel.value;
      const colSel = el(doc, 'select', 'pen-cat-colour');
      colSel.setAttribute('aria-label', L.COLOR || 'Color');
      // Colors are per size: not every size is stocked in every color.
      const fillColors = () => {
        colours = C.coloursOf(fam, sizeSel.value);
        colSel.textContent = '';
        colours.forEach((c) => colSel.appendChild(option(doc, c.name, c.code ? `${c.name} (#${c.code})` : c.name)));
        colSel.value = pick.colour && colours.some((c) => c.name === pick.colour) ? pick.colour : colours[0].name;
        pick.colour = colSel.value;
      };
      fillColors();
      row.append(sizeSel, colSel);

      const buttons = el(doc, 'div', 'pen-cat-actions');
      const addDocBtn = el(doc, 'button', 'pen-cat-add-doc', L.ADD_DOCUMENT || 'Add to document');
      addDocBtn.type = 'button';
      const addMineBtn = el(doc, 'button', 'pen-cat-add-mine', L.ADD_MY_PENS || 'Add to My pens');
      addMineBtn.type = 'button';
      buttons.append(addDocBtn, addMineBtn);

      const note = el(doc, 'div', 'pen-cat-source', fam.source.note);
      note.title = fam.source.note;

      const sync = () => {
        pick.size = sizeSel.value;
        pick.colour = colSel.value;
        const s = sizes.find((x) => x.label === pick.size) || sizes[0];
        const c = colours.find((x) => x.name === pick.colour) || colours[0];
        dot.style.background = c.hex;
        meta.textContent = `${c.name} · laid ${s.laidMm.toFixed(2)} mm${s.estimated ? ` (${L.ESTIMATED || 'estimated'})` : ''}`;
      };
      sizeSel.addEventListener('change', () => { fillColors(); sync(); });
      colSel.addEventListener('change', sync);
      sync();
      addDocBtn.addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); addDoc(fam); });
      addMineBtn.addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); addMine(fam); });

      card.append(head, meta, row, buttons, note);
      return card;
    };

    const renderList = () => {
      list.textContent = '';
      const hits = C.filter(f);
      if (!hits.length) {
        list.appendChild(el(doc, 'div', 'pen-cat-empty', L.NO_RESULTS || 'No pens match.'));
        return hits;
      }
      hits.forEach((fam) => list.appendChild(renderCard(fam)));
      return hits;
    };

    search.addEventListener('input', () => { f.query = search.value; renderList(); });
    brandSel.addEventListener('change', () => {
      f.brand = brandSel.value;
      if (f.family && !C.familiesOf(f.brand).some((x) => x.id === f.family)) f.family = '';
      fillFilters();
      renderList();
    });
    familySel.addEventListener('change', () => { f.family = familySel.value; renderList(); });
    bandSel.addEventListener('change', () => { f.band = bandSel.value; renderList(); });

    fillFilters();
    renderList();
    return { refresh: renderList };
  };

  UI.PenCataloguePanel = { mount, addToDocument };
})();
