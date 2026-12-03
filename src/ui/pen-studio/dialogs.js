/**
 * Pen Studio dialogs — window.Vectura.UI.PenStudioDialogs.render(ctx).
 *
 * Returns the element for the session's `overlay` ({kind:'add'|'export'|
 * 'import'|'saveNew', …}) or null. The shell mounts it in a scrim inside the
 * Studio modal and rebuilds it on every render; typing mutates the overlay
 * object in place so no keystroke triggers a rebuild. Esc is handled by the
 * shell (closes the dialog only, not the Studio).
 */
(() => {
  const G = typeof window !== 'undefined' ? window : globalThis;
  const Vectura = G.Vectura = G.Vectura || {};
  const UI = Vectura.UI = Vectura.UI || {};
  if (UI.PenStudioDialogs) return;

  const h = (tag, cls, text) => {
    const el = document.createElement(tag);
    if (cls) el.className = cls;
    if (text != null) el.textContent = text;
    return el;
  };
  const btn = (cls, text, onClick, attrs) => {
    const b = h('button', cls, text);
    b.type = 'button';
    if (attrs) Object.keys(attrs).forEach((k) => b.setAttribute(k, attrs[k]));
    if (onClick) b.addEventListener('click', onClick);
    return b;
  };
  const store = () => Vectura.PenStudioStore;
  const draftApi = () => Vectura.PenStudioDraft;
  const MODELS = () => (Vectura.PEN_MODELS && Vectura.PEN_MODELS.MODELS) || {};

  const importError = (L, reason) => L[`IMPORT_ERR_${String(reason || '').toUpperCase().replace(/-/g, '_')}`] || L.IMPORT_ERR_GENERIC || '';
  const nameMax = (ctx) => {
    const n = ctx.cfg().LIMITS && ctx.cfg().LIMITS.nameMax;
    return Number.isFinite(n) ? n : null;
  };
  const clip = (text, max) => (max == null ? String(text) : String(text).slice(0, max));
  const FOCUSABLE = 'button, input, select, textarea, a[href], [tabindex]';

  function frame(ctx, ov, title, sub, kindClass) {
    const L = ctx.L();
    const scrim = h('div', 'pen-studio-scrim');
    const dlg = h('div', `pen-studio-dialog ${kindClass}`);
    dlg.setAttribute('role', 'dialog');
    dlg.setAttribute('aria-modal', 'true');
    dlg.setAttribute('aria-label', title);
    dlg.appendChild(h('h3', 'pen-studio-dialog-title', title));
    if (sub) dlg.appendChild(h('p', 'pen-studio-dialog-sub', sub));
    const body = h('div', 'pen-studio-dialog-body');
    const foot = h('div', 'pen-studio-dialog-foot');
    dlg.appendChild(body);
    dlg.appendChild(foot);
    scrim.appendChild(dlg);
    // Tab cycles inside the dialog (the Studio behind it is inert while it is open).
    scrim.addEventListener('keydown', (e) => {
      if (e.key !== 'Tab') return;
      const items = Array.from(dlg.querySelectorAll(FOCUSABLE)).filter((n) => !n.disabled && !n.hidden && n.tabIndex >= 0);
      if (!items.length) { e.preventDefault(); return; }
      const first = items[0];
      const last = items[items.length - 1];
      const active = document.activeElement;
      if (!dlg.contains(active)) { e.preventDefault(); (e.shiftKey ? last : first).focus(); }
      else if (e.shiftKey && active === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && active === last) { e.preventDefault(); first.focus(); }
    });
    const cancel = (label) => btn('pen-studio-btn pen-studio-dialog-cancel', label || L.CANCEL || 'Cancel', () => ctx.set({ overlay: null }));
    const focusOnce = (el, key) => {
      el.setAttribute('data-ps-focus', key);
      if (!ov._focused) { ov._focused = true; ctx.afterRender(() => el.focus()); }
    };
    return { scrim, dlg, body, foot, cancel, focusOnce };
  }

  const field = (label, control) => {
    const wrap = h('label', 'pen-studio-field');
    wrap.appendChild(h('span', 'pen-studio-field-label', label));
    wrap.appendChild(control);
    return wrap;
  };

  // ---- add pen -----------------------------------------------------------------

  const coloursFor = (ctx, modelId) => {
    const m = modelId ? MODELS()[modelId] : null;
    if (m && Array.isArray(m.colours) && m.colours.length) return m.colours;
    const pc = ctx.cfg().PLAIN_COLORS;
    const list = typeof pc === 'function' ? pc() : pc;
    return Array.isArray(list) && list.length ? list : [{ name: 'Black', hex: '#000000' }];
  };

  const defaultName = (ctx, modelId, colourName) => {
    const m = modelId ? MODELS()[modelId] : null;
    return clip(`${m && m.short ? `${m.short} ` : ''}${colourName}`, nameMax(ctx));
  };

  const defaultSizeLabel = (modelId) => {
    const m = modelId ? MODELS()[modelId] : null;
    const sizes = store().sizesOf(modelId || null);
    return m && m.defaultSize && sizes.some((s) => s.label === m.defaultSize) ? m.defaultSize : sizes[0].label;
  };

  function initAdd(ctx, ov) {
    if (ov.form) return ov.form;
    const order = (Vectura.PEN_MODELS && Vectura.PEN_MODELS.ORDER) || Object.keys(MODELS());
    const model = order[0] || '';
    const c0 = coloursFor(ctx, model)[0];
    ov.form = { model, color: c0.hex, colorName: c0.name, name: defaultName(ctx, model, c0.name), nameTouched: false, sizes: [defaultSizeLabel(model)] };
    return ov.form;
  }

  function addDialog(ctx, ov) {
    const L = ctx.L();
    const f = initAdd(ctx, ov);
    const doc = ctx.getDoc();
    const box = doc.boxes.find((b) => b.id === ov.boxId) || doc.boxes[0];
    const fr = frame(ctx, ov, ctx.fmt(L.ADD_TITLE || 'Add a pen to {box}', { box: box ? box.name : '' }).trim(),
      L.ADD_SUB || 'Choose a model and color, then tick the sizes you own.', 'pen-studio-add');

    const sel = h('select', 'pen-studio-add-model');
    const order = (Vectura.PEN_MODELS && Vectura.PEN_MODELS.ORDER) || Object.keys(MODELS());
    order.forEach((id) => {
      const o = h('option', null, MODELS()[id].label);
      o.value = id;
      sel.appendChild(o);
    });
    const plain = h('option', null, L.ADD_PLAIN_MODEL || 'Plain pen');
    plain.value = '';
    sel.appendChild(plain);
    sel.value = f.model;
    sel.addEventListener('change', () => {
      f.model = sel.value;
      const c0 = coloursFor(ctx, f.model)[0];
      f.color = c0.hex; f.colorName = c0.name;
      if (!f.nameTouched) f.name = defaultName(ctx, f.model, c0.name);
      f.sizes = [defaultSizeLabel(f.model)];
      ctx.set({ overlay: ov });
    });
    fr.body.appendChild(field(L.FIELD_MODEL || 'Model', sel));

    const colorsWrap = h('div', 'pen-studio-field');
    colorsWrap.appendChild(h('span', 'pen-studio-field-label', L.FIELD_COLOR || 'Color'));
    const swatches = h('div', 'pen-studio-swatches');
    coloursFor(ctx, f.model).forEach((c) => {
      const on = String(c.hex).toLowerCase() === String(f.color).toLowerCase();
      const b = btn(`pen-studio-color${on ? ' is-on' : ''}`, null, () => {
        f.color = c.hex; f.colorName = c.name;
        if (!f.nameTouched) f.name = defaultName(ctx, f.model, c.name);
        ctx.set({ overlay: ov });
      }, { title: c.name, 'aria-label': c.name, 'aria-pressed': on ? 'true' : 'false' });
      b.style.background = c.hex;
      swatches.appendChild(b);
    });
    colorsWrap.appendChild(swatches);
    const custom = h('input', 'pen-studio-color-custom');
    custom.type = 'color';
    custom.value = /^#[0-9a-f]{6}$/i.test(f.color) ? f.color : '#000000';
    custom.setAttribute('aria-label', L.CUSTOM_COLOR || 'Custom color');
    custom.title = L.CUSTOM_COLOR || 'Custom color';
    colorsWrap.appendChild(custom);
    fr.body.appendChild(colorsWrap);

    const name = h('input', 'pen-studio-add-name');
    name.type = 'text';
    if (nameMax(ctx) != null) name.maxLength = nameMax(ctx);
    name.value = f.name;
    fr.focusOnce(name, 'add-name');
    name.addEventListener('input', () => { f.name = name.value; f.nameTouched = true; });
    name.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); confirm(); } });
    fr.body.appendChild(field(L.FIELD_NAME || 'Name', name));

    const sizesWrap = h('div', 'pen-studio-field');
    sizesWrap.appendChild(h('span', 'pen-studio-field-label', L.FIELD_SIZES || 'Sizes you own'));
    const row = h('div', 'pen-studio-sizes');
    store().sizesOf(f.model || null).forEach((s) => {
      const on = f.sizes.indexOf(s.label) >= 0;
      row.appendChild(btn(`pen-studio-size${on ? ' is-on' : ''}`, `${s.label} · ${Number(s.nominalWidthMm).toFixed(2)} mm`, () => {
        let next = on ? f.sizes.filter((x) => x !== s.label) : f.sizes.concat([s.label]);
        if (!next.length) next = f.sizes;
        const order2 = store().sizesOf(f.model || null).map((z) => z.label);
        f.sizes = next.slice().sort((a, b) => order2.indexOf(a) - order2.indexOf(b));
        ctx.set({ overlay: ov });
      }, { 'aria-pressed': on ? 'true' : 'false', 'data-size': s.label }));
    });
    sizesWrap.appendChild(row);
    fr.body.appendChild(sizesWrap);

    const fit = h('p', 'pen-studio-fit-warn');
    fit.setAttribute('role', 'status');
    const refreshFit = () => {
      const Lab = Vectura.PenStudioLab;
      const type = ctx.getState().paperType;
      let msg = '';
      if (Lab && Lab.fit) {
        const sizes = store().sizesOf(f.model || null);
        const sz = sizes.find((s) => s.label === f.sizes[0]) || sizes[0];
        const res = Lab.fit(f.color, type, { color: f.color, width: sz.laidWidthMm, model: f.model || undefined, size: sz.label });
        if (res && (res.faint || res.note === 'barely')) {
          const papers = Lab.papers ? Lab.papers() : [];
          const p = papers.find((x) => x.type === type);
          msg = (L.FIT_WARN || 'Heads-up: this ink barely shows on {paper}.').replace('{paper}', p ? p.name : type);
        }
      }
      fit.textContent = msg;
      fit.hidden = !msg;
    };
    refreshFit();
    custom.addEventListener('input', () => { f.color = custom.value; refreshFit(); });
    custom.addEventListener('change', () => {
      f.color = custom.value;
      f.colorName = L.CUSTOM_NAME || 'Custom';
      if (!f.nameTouched) f.name = defaultName(ctx, f.model, f.colorName);
      ctx.set({ overlay: ov });
    });
    fr.body.appendChild(fit);

    function confirm() {
      const nm = clip(String(f.name || '').replace(/\s+/g, ' ').trim(), nameMax(ctx)) || (L.NEW_PEN_NAME || 'New pen');
      const res = store().addPen(ctx.getDoc(), box.id, { name: nm, color: f.color, model: f.model || null, sizes: f.sizes.slice() });
      if (!res || !res.doc) return;
      Object.assign(ctx.getState(), {
        selPenId: res.penId, selBoxId: box.id, testSize: null, comp: null, overlay: null, editing: null,
        note: { text: (L.NOTE_ADDED || 'Added {name} to {box}').replace('{name}', nm).replace('{box}', box.name), tone: 'ok' },
      });
      ctx.setDoc(res.doc);
    }
    fr.foot.appendChild(fr.cancel());
    fr.foot.appendChild(btn('pen-studio-btn primary pen-studio-add-confirm', L.ADD_PEN || 'Add pen', confirm));
    return fr.scrim;
  }

  // ---- export --------------------------------------------------------------------

  function exportDialog(ctx, ov) {
    const L = ctx.L();
    // A pen-scoped overlay (the Lab's Export) carries no text: build it here,
    // draft tuning included, exactly like the header's "Export pen".
    let view = ov;
    if (ov.scope === 'pen' && ov.text == null) {
      const pen = ctx.getDoc().pens.find((p) => p.id === ov.penId);
      const res = pen && ctx.exportPen ? ctx.exportPen(ov.penId, ov.sizeLabel) : null;
      const title = ctx.fmt(L.EXPORT_PEN_TITLE || '', { name: pen ? pen.name : '' });
      view = res && res.ok ? { title, text: res.text, filename: res.filename } : { title, text: '', error: true, filename: '' };
    }
    const fr = frame(ctx, view, view.title || L.EXPORT || 'Export', view.filename || '', 'pen-studio-export');
    if (view.error || !view.text) {
      fr.body.appendChild(h('p', 'pen-studio-error', L.EXPORT_NOTHING || 'Nothing to export.'));
    } else {
      const ta = h('textarea', 'pen-studio-textarea');
      ta.readOnly = true;
      ta.value = view.text;
      ta.setAttribute('aria-label', view.title || L.EXPORT || '');
      fr.body.appendChild(ta);
      fr.focusOnce(ta, 'export-text');
    }
    fr.foot.appendChild(fr.cancel(L.CLOSE || 'Close'));
    if (view.text) {
      fr.foot.appendChild(btn('pen-studio-btn pen-studio-copy', L.EXPORT_COPY || 'Copy', () => {
        const nav = G.navigator;
        if (nav && nav.clipboard && nav.clipboard.writeText) nav.clipboard.writeText(view.text).catch(() => {});
      }));
      fr.foot.appendChild(btn('pen-studio-btn primary pen-studio-download', L.EXPORT_DOWNLOAD || 'Download', () => {
        const D = Vectura.Download;
        if (D && D.saveBlob) D.saveBlob(new Blob([view.text], { type: 'application/json' }), view.filename || 'pens.vectura-pens.json');
      }));
    }
    return fr.scrim;
  }

  // ---- import --------------------------------------------------------------------

  function importDialog(ctx, ov) {
    const L = ctx.L();
    const fr = frame(ctx, ov, L.IMPORT_TITLE || 'Import box', L.IMPORT_SUB || 'Paste a .vectura-pens file, or choose one.', 'pen-studio-import');
    const ta = h('textarea', 'pen-studio-textarea');
    ta.value = ov.text || '';
    ta.spellcheck = false;
    ta.setAttribute('aria-label', L.IMPORT_TITLE || 'Import box');
    ta.addEventListener('input', () => { ov.text = ta.value; });
    fr.focusOnce(ta, 'import-text');
    fr.body.appendChild(ta);
    const file = h('input', 'pen-studio-file');
    file.type = 'file';
    file.accept = '.json,application/json';
    file.setAttribute('aria-label', L.IMPORT_CHOOSE_FILE || 'Choose a file');
    file.addEventListener('change', () => {
      const f = file.files && file.files[0];
      if (!f) return;
      const limit = Vectura.PEN_MODELS && Vectura.PEN_MODELS.FILE_LIMITS && Vectura.PEN_MODELS.FILE_LIMITS.maxBytes;
      if (Number.isFinite(limit) && f.size > limit) {
        ov.msg = { text: importError(L, 'too-large'), tone: 'error' };
        ctx.set({ overlay: ov });
        return;
      }
      const reader = new G.FileReader();
      reader.onload = () => { ov.text = String(reader.result || ''); ov.msg = null; ctx.set({ overlay: ov }); };
      reader.readAsText(f);
    });
    fr.body.appendChild(file);
    if (ov.msg) {
      const m = h('p', `pen-studio-msg tone-${ov.msg.tone}`, ov.msg.text);
      m.setAttribute('role', 'status');
      fr.body.appendChild(m);
    }
    fr.foot.appendChild(fr.cancel(L.CLOSE || 'Close'));
    fr.foot.appendChild(btn('pen-studio-btn primary pen-studio-import-go', L.IMPORT_GO || 'Import', () => {
      const res = store().importBox(ctx.getDoc(), ov.text || '');
      if (!res || !res.ok) {
        ov.msg = { text: importError(L, res && res.reason ? res.reason : 'schema'), tone: 'error' };
        ctx.set({ overlay: ov });
        return;
      }
      const box = res.doc.boxes.find((b) => b.id === res.boxId);
      ov.msg = { text: ctx.fmt(L.IMPORT_OK || 'Added “{name}” · {n} pens', { name: box ? box.name : '', n: res.count }), tone: 'ok' };
      const first = box && box.items[0];
      Object.assign(ctx.getState(), { selBoxId: res.boxId, selPenId: first ? first.penId : ctx.getState().selPenId, testSize: null, comp: null, editing: null });
      ctx.setDoc(res.doc);
    }));
    return fr.scrim;
  }

  // ---- save as new -----------------------------------------------------------------

  const saveNewError = (L, reason) => {
    if (reason === 'full') return L.ERR_PEN_LIMIT || '';
    if (reason === 'missing') return L.ERR_PEN_MISSING || '';
    return L.ERR_NAME_EMPTY || '';
  };

  function saveNewDialog(ctx, ov) {
    const L = ctx.L();
    const pen = ctx.selPen();
    if (!pen) return null;
    const st = ctx.getState();
    const D = draftApi();
    const draft = st.drafts[pen.id] || { ink: {} };
    const doc = ctx.getDoc();
    const cur = ctx.selBox();
    if (ov.name == null) {
      const d = D && D.defaultSaveNewName ? D.defaultSaveNewName(pen, draft) : `${pen.name} (custom)`;
      ov.name = clip(d, nameMax(ctx));
    }
    if (!ov.boxId) ov.boxId = cur ? cur.id : (doc.boxes[0] && doc.boxes[0].id);
    const fr = frame(ctx, ov, L.SAVE_NEW_TITLE || 'Save as a new pen', ctx.fmt(L.SAVE_NEW_SUB || '', { name: pen.name }), 'pen-studio-save-new');

    const name = h('input', 'pen-studio-savenew-name');
    name.type = 'text';
    if (nameMax(ctx) != null) name.maxLength = nameMax(ctx);
    name.value = ov.name;
    fr.focusOnce(name, 'savenew-name');
    const err = h('p', 'pen-studio-error', ov.err || '');
    err.setAttribute('role', 'alert');
    err.hidden = !ov.err;
    name.addEventListener('input', () => { ov.name = name.value; ov.err = ''; err.textContent = ''; err.hidden = true; });
    name.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); save(); } });
    fr.body.appendChild(field(L.FIELD_NAME || 'Name', name));

    const box = h('select', 'pen-studio-savenew-box');
    store().sortedBoxes(doc).forEach((b) => {
      const o = h('option', null, b.name);
      o.value = b.id;
      if (b.id === ov.boxId) o.selected = true;
      box.appendChild(o);
    });
    box.addEventListener('change', () => { ov.boxId = box.value; ov.err = ''; err.textContent = ''; err.hidden = true; });
    fr.body.appendChild(field(L.MOVE_TO || 'Box', box));
    fr.body.appendChild(err);

    function save() {
      const eff = D && D.effectiveInk ? D.effectiveInk(pen, draft) : Object.assign({}, pen.ink, draft.ink);
      const desc = draft.desc != null ? draft.desc : pen.desc;
      const res = store().saveAsNew(doc, pen.id, ov.boxId, ov.name, eff, desc);
      if (!res || !res.ok) {
        const target = doc.boxes.find((b) => b.id === ov.boxId);
        ov.err = res && res.reason === 'name-taken'
          ? (L.ERR_NAME_TAKEN || 'There is already a pen called “{name}” in {box}.').replace('{name}', String(ov.name).trim()).replace('{box}', target ? target.name : '')
          : saveNewError(L, res && res.reason);
        ctx.set({ overlay: ov });
        return;
      }
      const target = res.doc.boxes.find((b) => b.id === ov.boxId);
      const drafts = Object.assign({}, st.drafts);
      delete drafts[pen.id];
      Object.assign(st, {
        drafts, selPenId: res.penId, selBoxId: ov.boxId, overlay: null, editing: null,
        note: { text: (L.NOTE_SAVED_NEW || 'Saved new pen “{name}” in {box}').replace('{name}', String(ov.name).trim()).replace('{box}', target ? target.name : ''), tone: 'ok' },
      });
      ctx.setDoc(res.doc);
    }
    fr.foot.appendChild(fr.cancel());
    fr.foot.appendChild(btn('pen-studio-btn primary pen-studio-savenew-go', L.SAVE_NEW || 'Save as new', save));
    return fr.scrim;
  }

  /* w3-ink-a: Tune coverage — which patch of the printed tune row turned solid */
  function coverageDialog(ctx, ov) {
    const PC = Vectura.PenCoverage;
    const T = Vectura.PEN_COVERAGE_TEXT || {};
    const SH = UI.PenStudioShared;
    const D = SH && SH.derive ? SH.derive(ctx) : null;
    if (!PC || !D) return null;
    const fr = frame(ctx, ov, T.DIALOG_TITLE || 'Tune coverage', T.DIALOG_SUB || '', 'pen-studio-coverage');
    const pen = D.docPen;
    const eff = PC.effectiveWidth(pen, D.paperType);
    const spacings = PC.tuneSpacings(eff.laidMm, (Vectura.PEN_COVERAGE.strip || {}).steps || 10);
    if (!(ov.patch >= 1)) ov.patch = PC.hasGain(pen, D.paperType) ? Math.max(1, spacings.findIndex((s) => s <= eff.effMm) + 1) : Math.ceil(spacings.length / 2);
    const table = h('div', 'pen-studio-coverage-patches');
    spacings.forEach((s, i) => {
      const cell = h('span', 'pen-studio-coverage-patch', `${i + 1}: ${s.toFixed(2)} mm`);
      cell.dataset.patch = String(i + 1);
      table.appendChild(cell);
    });
    fr.body.appendChild(table);
    const sel = h('select', 'pen-studio-coverage-select');
    spacings.forEach((_s, i) => { const o = h('option', null, String(i + 1)); o.value = String(i + 1); if (i + 1 === ov.patch) o.selected = true; sel.appendChild(o); });
    const readout = h('p', 'pen-studio-coverage-readout');
    const preview = () => {
      const g = PC.calibrateFromStrip(eff.laidMm, spacings, Number(sel.value));
      readout.textContent = `${(eff.laidMm * g).toFixed(3)} mm (x${g.toFixed(2)})`;
    };
    sel.addEventListener('change', () => { ov.patch = Number(sel.value); preview(); });
    preview();
    fr.body.appendChild(field(T.PATCH_LABEL || 'First solid patch', sel));
    fr.body.appendChild(readout);
    const save = () => {
      const g = PC.calibrateFromStrip(eff.laidMm, spacings, Number(sel.value));
      PC.setGain(pen, D.paperType, g);
      ctx.getState().note = { text: ctx.fmt(T.SAVED || '', { mm: (eff.laidMm * g).toFixed(3) }), tone: 'ok' };
      ctx.set({ overlay: null });
    };
    const reset = () => {
      PC.clearGain(pen, D.paperType);
      ctx.getState().note = { text: T.CLEARED || '', tone: 'ok' };
      ctx.set({ overlay: null });
    };
    fr.foot.appendChild(fr.cancel(T.CANCEL));
    fr.foot.appendChild(btn('pen-studio-btn pen-studio-coverage-reset', T.RESET || 'Reset', reset));
    fr.foot.appendChild(btn('pen-studio-btn primary pen-studio-coverage-save', T.SAVE || 'Save', save));
    return fr.scrim;
  }
  /* end w3-ink-a */

  function render(ctx) {
    const ov = ctx.getState().overlay;
    if (!ov) return null;
    switch (ov.kind) {
      case 'add': return addDialog(ctx, ov);
      case 'export': return exportDialog(ctx, ov);
      case 'import': return importDialog(ctx, ov);
      case 'saveNew': return saveNewDialog(ctx, ov);
      case 'coverage': return coverageDialog(ctx, ov); // w3-ink-a
      default: return null;
    }
  }

  UI.PenStudioDialogs = { render };
})();
