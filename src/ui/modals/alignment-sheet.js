/* w4-output-b */
/**
 * Paper alignment test sheet (File > Alignment Test Sheet...). Makes a sheet for the current paper size with marks at
 * the corners, side midpoints and centre, a title and an optional border. Plot it first to check that the paper sits
 * square on the plotter bed.
 *
 * "Add to document" puts the sheet on the canvas as layers (through the JSON path import). "Download SVG" saves a
 * plain SVG 1.1 file. Files and layers only: this panel never opens a serial port.
 *
 * Exposes window.Vectura.UI.Modals.AlignmentSheet { open(ui), getActive(), Panel, installOn(proto) }.
 */
(() => {
  const G = (typeof window !== 'undefined' ? window : globalThis);
  const Vectura = G.Vectura = G.Vectura || {};
  const UI = Vectura.UI = Vectura.UI || {};
  const Modals = UI.Modals = UI.Modals || {};

  let active = null;
  const cfg = () => Vectura.ALIGN_SHEET || {};

  const h = (tag, attrs, kids) => {
    const el = document.createElement(tag);
    Object.keys(attrs || {}).forEach((k) => {
      const v = attrs[k];
      if (v === null || v === undefined || v === false) return;
      if (k === 'class') el.className = v;
      else if (k === 'text') el.textContent = v;
      else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
      else if (v === true) el.setAttribute(k, '');
      else el.setAttribute(k, v);
    });
    [].concat(kids || []).forEach((c) => { if (c !== null && c !== undefined && c !== false) el.appendChild(typeof c === 'string' ? document.createTextNode(c) : c); });
    return el;
  };

  class Panel {
    constructor(ui) {
      const C = cfg();
      this.ui = ui;
      this.opts = { title: C.defaultTitle || 'Paper alignment test', border: C.border !== false, markSize: C.markSize };
      this.destroyed = false; this.note = '';
    }

    paper() {
      const prof = this.ui && this.ui.app && this.ui.app.engine && this.ui.app.engine.currentProfile;
      return { width: Number(prof && prof.width) || 0, height: Number(prof && prof.height) || 0 };
    }

    sheet() {
      const AS = Vectura.AlignmentSheet;
      if (!AS) return { error: 'The alignment sheet module is not loaded.' };
      const face = Vectura.StrokeFontData && Vectura.StrokeFontData[cfg().fontId];
      const p = this.paper();
      return AS.build({ width: p.width, height: p.height, title: this.opts.title, border: this.opts.border, markSize: this.opts.markSize }, face);
    }

    open() {
      const Modal = UI.overlays && UI.overlays.Modal;
      if (typeof Modal !== 'function') throw new Error('The modal primitive is unavailable.');
      this.modal = Modal(document.body, {
        ariaLabel: 'Alignment test sheet',
        dismissOnBackdrop: false,
        render: (body) => { this.body = body; this.render(); },
        onClose: () => {
          this.destroyed = true; if (active === this) active = null;
          const m = this.modal; if (m && typeof m.destroy === 'function') setTimeout(() => { try { m.destroy(); } catch (e) { /* already gone */ } }, 0);
        },
      });
      this.modal.dialog.classList.add('dvo-dialog', 'als-dialog');
      this.modal.body.classList.add('dvo-modal-body');
      this.modal.open();
    }
    close() { if (this.modal) this.modal.close(); }

    set(key, value) { this.opts[key] = value; this.note = ''; this.renderResult(); }

    addToDocument() {
      const r = this.sheet();
      const PFI = UI.PathFileImport;
      if (r.error || !PFI) return;
      const res = PFI.importJsonText(this.ui, JSON.stringify(Vectura.AlignmentSheet.toJson(r)), 'alignment-sheet.json');
      this.note = res.ok ? 'Added the sheet to the document as three layers (marks, title, border).' : res.error;
      this.renderResult();
    }

    downloadSvg() {
      const r = this.sheet();
      if (r.error) return;
      const D = Vectura.Download;
      const name = 'alignment-test-sheet.svg';
      if (D && D.saveBlob) D.saveBlob(new Blob([Vectura.AlignmentSheet.toSvg(r)], { type: 'image/svg+xml;charset=utf-8' }), name);
      this.note = `Saved ${name}.`;
      this.renderResult();
    }

    render() {
      if (!this.body || this.destroyed) return;
      this.body.textContent = '';
      const C = cfg();
      const root = h('div', { class: 'dvo-root als-root' });
      root.appendChild(h('div', { class: 'dvo-head' }, [
        h('h2', { class: 'dvo-title', text: 'Alignment test sheet' }),
        h('span', { class: 'dvo-spacer' }),
        h('button', { class: 'dvo-btn', type: 'button', id: 'als-close', text: 'Close', onclick: () => this.close() }),
      ]));
      const main = h('div', { class: 'dvo-main is-split' });
      const left = h('div', { class: 'dvo-col' });
      left.appendChild(h('p', { class: 'dvo-msg', text: 'Plot this sheet first to check that the paper sits square on the bed. It has a mark at each corner, each side midpoint and the centre.' }));
      left.appendChild(h('label', { class: 'dvo-field dvo-adv-field', for: 'als-title' }, [
        h('span', { class: 'dvo-label', text: 'Title' }),
        h('input', { type: 'text', id: 'als-title', maxlength: String(C.titleMaxChars || 60), value: this.opts.title, oninput: (e) => this.set('title', e.target.value) }),
      ]));
      left.appendChild(h('label', { class: 'dvo-field dvo-adv-field is-bool', for: 'als-border' }, [
        h('span', { class: 'dvo-label', text: 'Border' }),
        h('input', { type: 'checkbox', id: 'als-border', checked: !!this.opts.border, onchange: (e) => this.set('border', e.target.checked) }),
      ]));
      left.appendChild(h('label', { class: 'dvo-field dvo-adv-field', for: 'als-mark' }, [
        h('span', { class: 'dvo-label', text: 'Mark size (mm)' }),
        h('input', { type: 'number', id: 'als-mark', min: '2', max: '20', step: '1', value: String(this.opts.markSize), onchange: (e) => { const n = parseFloat(e.target.value); if (Number.isFinite(n)) this.set('markSize', n); } }),
      ]));
      this.resultHost = h('div', { class: 'dvo-col', id: 'als-result', 'aria-live': 'polite' });
      main.appendChild(left); main.appendChild(this.resultHost);
      root.appendChild(main);
      this.body.appendChild(root);
      this.renderResult();
    }

    renderResult() {
      const host = this.resultHost; if (!host || this.destroyed) return;
      host.textContent = '';
      const p = this.paper();
      host.appendChild(h('p', { class: 'dvo-status', id: 'als-paper', text: `Paper: ${Math.round(p.width * 10) / 10} x ${Math.round(p.height * 10) / 10} mm (Document Setup)` }));
      const r = this.sheet();
      if (r.error) { host.appendChild(h('p', { class: 'dvo-msg is-error', id: 'als-error', text: r.error })); return; }
      const prev = h('div', { class: 'als-preview', id: 'als-preview', role: 'img', 'aria-label': 'Preview of the alignment sheet' });
      const svg = Vectura.AlignmentSheet.toSvg(r);
      prev.innerHTML = svg.slice(svg.indexOf('<svg')); // our own generator output, title text escaped
      host.appendChild(prev);
      r.warnings.forEach((w) => host.appendChild(h('p', { class: 'dvo-msg', text: w })));
      host.appendChild(h('div', { class: 'dvo-exportbar' }, [
        h('button', { class: 'dvo-btn is-primary', type: 'button', id: 'als-add', onclick: () => this.addToDocument(), text: 'Add to document' }),
        h('button', { class: 'dvo-btn', type: 'button', id: 'als-svg', onclick: () => this.downloadSvg(), text: 'Download SVG' }),
      ]));
      if (this.note) host.appendChild(h('p', { class: 'dvo-msg is-ok', id: 'als-note', text: this.note }));
    }
  }

  function open(ui) {
    if (active && !active.destroyed) return active;
    const p = new Panel(ui);
    active = p;
    try { p.open(); } catch (err) { active = null; throw err; }
    return p;
  }

  Modals.AlignmentSheet = {
    open,
    getActive: () => active,
    Panel,
    installOn(proto) {
      proto.openAlignmentSheet = function () {
        if (typeof this.setTopMenuOpen === 'function') this.setTopMenuOpen(null, false);
        return open(this);
      };
      proto.bindAlignmentSheetButton = function () {
        const btn = document.getElementById('btn-align-sheet');
        if (btn) btn.onclick = () => this.openAlignmentSheet();
      };
    },
  };
})();
/* end w4-output-b */
