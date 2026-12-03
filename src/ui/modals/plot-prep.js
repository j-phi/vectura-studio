/* w3-output-a */
/**
 * Plot Preparation panel (File > Plot Preparation...): clean the geometry before it is plotted or exported.
 * Join touching paths, remove duplicates, protect layers that must not change, then export a plain SVG 1.1 file.
 *
 * Files only. This panel never opens a serial port and never touches a plotter. It does not change the drawing:
 * the prepared geometry goes into the exported file only.
 *
 * Exposes window.Vectura.UI.Modals.PlotPrep { open(ui), getActive(), Panel, installOn(proto) }.
 */
(() => {
  const G = (typeof window !== 'undefined' ? window : globalThis);
  const Vectura = G.Vectura = G.Vectura || {};
  const UI = Vectura.UI = Vectura.UI || {};
  const Modals = UI.Modals = UI.Modals || {};

  const SETTLE_MS = 120;
  let active = null;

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
  const fmtLen = (mm) => (mm >= 1000 ? `${(mm / 1000).toFixed(2)} m` : `${Math.round(mm)} mm`);
  const slug = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'vectura';

  class Panel {
    constructor(ui) {
      const d = (Vectura.PLOT_PREP && Vectura.PLOT_PREP.PREP_DEFAULTS) || {};
      this.ui = ui;
      this.opts = { join: d.join !== false, joinTolerance: d.joinTolerance, removeDuplicates: d.removeDuplicates !== false, duplicateTolerance: d.duplicateTolerance, protectLayers: [] };
      this.geo = null; this.result = null; this.timer = 0; this.destroyed = false; this.exported = null;
    }

    open() {
      const Modal = UI.overlays && UI.overlays.Modal;
      if (typeof Modal !== 'function') throw new Error('The modal primitive is unavailable.');
      this.modal = Modal(document.body, {
        ariaLabel: 'Plot preparation',
        dismissOnBackdrop: false,
        render: (body) => { this.body = body; this.geo = this.readGeometry(); this.render(); this.recompute(); },
        onClose: () => {
          this.destroyed = true; clearTimeout(this.timer); if (active === this) active = null;
          const m = this.modal; if (m && typeof m.destroy === 'function') setTimeout(() => { try { m.destroy(); } catch (e) { /* already gone */ } }, 0);
        },
      });
      this.modal.dialog.classList.add('dvo-dialog', 'ppr-dialog');
      this.modal.body.classList.add('dvo-modal-body');
      this.modal.open();
    }
    close() { if (this.modal) this.modal.close(); }

    readGeometry() {
      const B = Vectura.ExportSvgBuilder; const OP = Vectura.OutputPaths;
      if (!B || !OP || !this.ui || typeof this.ui.getExportSnapshot !== 'function') return { error: 'The export pipeline is unavailable.' };
      const snapshot = this.ui.getExportSnapshot();
      const groups = OP.layersFromSnapshot(snapshot, 0.05);
      const prof = (snapshot && snapshot.prof) || {};
      if (!groups.length) return { error: 'There is nothing to prepare yet. Add a layer with visible lines first.' };
      const names = []; const seen = new Set();
      groups.forEach((g) => g.layers.forEach((l) => { if (!seen.has(l.name)) { seen.add(l.name); names.push(l.name); } }));
      return { groups, docSize: { width: Number(prof.width) || 0, height: Number(prof.height) || 0 }, layerNames: names };
    }

    set(key, value) { this.opts[key] = value; this.exported = null; clearTimeout(this.timer); this.timer = setTimeout(() => this.recompute(), SETTLE_MS); }
    toggleProtect(name, on) {
      const list = this.opts.protectLayers.filter((n) => n !== name);
      if (on) list.push(name);
      this.set('protectLayers', list);
    }

    recompute() {
      if (this.destroyed) return;
      const PP = Vectura.PlotPrep;
      if (!this.geo || this.geo.error || !PP) { this.result = null; this.renderResult(); return; }
      try { this.result = PP.run(this.geo.groups, this.opts); } catch (err) { this.result = { error: err && err.message ? err.message : String(err) }; }
      this.renderResult();
    }

    svgText() {
      const PP = Vectura.PlotPrep; const r = this.result;
      if (!PP || !r || r.error) return null;
      return PP.toSvg11(r.groups, this.geo.docSize, { title: (this.ui && this.ui.app && this.ui.app.projectName) || 'Vectura plot' });
    }

    exportSvg() {
      const text = this.svgText();
      if (!text) return;
      const name = `${slug((this.ui && this.ui.app && this.ui.app.projectName) || 'vectura')}-prepared-svg11.svg`;
      const D = Vectura.Download;
      if (D && D.saveBlob) D.saveBlob(new Blob([text], { type: 'image/svg+xml;charset=utf-8' }), name);
      this.exported = name; this.renderResult();
    }

    render() {
      if (!this.body || this.destroyed) return;
      this.body.textContent = '';
      const root = h('div', { class: 'dvo-root ppr-root' });
      root.appendChild(h('div', { class: 'dvo-head' }, [
        h('h2', { class: 'dvo-title', text: 'Plot preparation' }),
        h('span', { class: 'dvo-spacer' }),
        h('span', { class: 'dvo-files-only', text: 'Files only. The drawing on the canvas is not changed.' }),
        h('button', { class: 'dvo-btn', type: 'button', id: 'ppr-close', text: 'Close', onclick: () => this.close() }),
      ]));
      const main = h('div', { class: 'dvo-main is-split' });
      const left = h('div', { class: 'dvo-col' });
      left.appendChild(h('h3', { class: 'dvo-h', text: 'Clean up' }));
      left.appendChild(this.checkField('join', 'Join touching paths', this.opts.join));
      left.appendChild(this.numField('joinTolerance', 'Join when ends are closer than (mm)', this.opts.joinTolerance, { step: 0.01, min: 0.001, max: 5 }));
      left.appendChild(this.checkField('removeDuplicates', 'Remove duplicate paths', this.opts.removeDuplicates));
      left.appendChild(this.numField('duplicateTolerance', 'Treat as duplicate within (mm)', this.opts.duplicateTolerance, { step: 0.01, min: 0.001, max: 5 }));
      left.appendChild(h('h3', { class: 'dvo-h', text: 'Protect layers' }));
      left.appendChild(h('p', { class: 'dvo-msg', text: 'A protected layer keeps its paths, their order and their direction. Nothing is joined to it.' }));
      const list = h('ul', { class: 'ppr-layers', id: 'ppr-layers' });
      ((this.geo && this.geo.layerNames) || []).forEach((n, i) => {
        const id = `ppr-protect-${i}`;
        list.appendChild(h('li', {}, h('label', { class: 'dvo-field dvo-adv-field is-bool', for: id }, [
          h('span', { class: 'dvo-label', text: n }),
          h('input', { type: 'checkbox', id, 'data-layer': n, checked: this.opts.protectLayers.includes(n), onchange: (e) => this.toggleProtect(n, e.target.checked) }),
        ])));
      });
      left.appendChild(list);
      this.resultHost = h('div', { class: 'dvo-col', id: 'ppr-result', 'aria-live': 'polite' });
      main.appendChild(left); main.appendChild(this.resultHost);
      root.appendChild(main);
      this.body.appendChild(root);
    }

    checkField(key, label, val) {
      const id = `ppr-f-${key}`;
      return h('label', { class: 'dvo-field dvo-adv-field is-bool', for: id }, [h('span', { class: 'dvo-label', text: label }), h('input', { type: 'checkbox', id, 'data-key': key, checked: !!val, onchange: (e) => this.set(key, e.target.checked) })]);
    }
    numField(key, label, val, attrs) {
      const id = `ppr-f-${key}`;
      return h('label', { class: 'dvo-field dvo-adv-field', for: id }, [h('span', { class: 'dvo-label', text: label }),
        h('input', Object.assign({ type: 'number', id, 'data-key': key, value: val === undefined ? '' : String(val), onchange: (e) => { const n = parseFloat(e.target.value); if (Number.isFinite(n)) this.set(key, n); } }, attrs))]);
    }

    renderResult() {
      const host = this.resultHost; if (!host || this.destroyed) return;
      host.textContent = '';
      const geoErr = this.geo && this.geo.error;
      if (geoErr) { host.appendChild(h('p', { class: 'dvo-msg is-error', id: 'ppr-geo-error', text: geoErr })); return; }
      const r = this.result;
      if (!r) { host.appendChild(h('p', { class: 'dvo-status', text: 'Working...' })); return; }
      if (r.error) { host.appendChild(h('p', { class: 'dvo-msg is-error', id: 'ppr-error', text: r.error })); return; }
      const b = r.report.before; const a = r.report.after;
      host.appendChild(h('h3', { class: 'dvo-h', text: 'Before and after' }));
      const row = (name, bf, af, f) => h('tr', {}, [h('td', { text: name }), h('td', { text: f(bf) }), h('td', { text: f(af) }), h('td', { text: `${af - bf < 0 ? '-' : ''}${f(Math.abs(af - bf))}` })]);
      const n = (v) => String(Math.round(v));
      host.appendChild(h('table', { class: 'dvo-table', id: 'ppr-table' }, [
        h('thead', {}, h('tr', {}, ['', 'Before', 'After', 'Change'].map((t) => h('th', { text: t })))),
        h('tbody', {}, [
          row('Paths (pen lifts)', b.paths, a.paths, n),
          row('Points', b.points, a.points, n),
          row('Drawing', b.drawLength, a.drawLength, fmtLen),
          row('Pen travel', b.travelLength, a.travelLength, fmtLen),
        ]),
      ]));
      host.appendChild(h('p', { class: 'dvo-msg', id: 'ppr-summary', text: `${r.report.joined} join${r.report.joined === 1 ? '' : 's'}, ${r.report.duplicatesRemoved} duplicate${r.report.duplicatesRemoved === 1 ? '' : 's'} removed, ${r.report.protectedPaths} protected path${r.report.protectedPaths === 1 ? '' : 's'} untouched.` }));
      host.appendChild(h('h3', { class: 'dvo-h', text: 'SVG 1.1 compatibility export' }));
      host.appendChild(h('p', { class: 'dvo-msg', text: 'Plain SVG 1.1 for older software and plotter tools: millimetre units, one group per pen, absolute lines only. No CSS, transforms, clip paths or extension tags.' }));
      host.appendChild(h('div', { class: 'dvo-exportbar' }, [
        h('button', { class: 'dvo-btn is-primary', type: 'button', id: 'ppr-export', disabled: a.paths === 0, onclick: () => this.exportSvg(), text: 'Export SVG 1.1' }),
        this.exported ? h('p', { class: 'dvo-msg is-ok', id: 'ppr-exported', text: `Saved ${this.exported}.` }) : null,
      ]));
    }
  }

  function open(ui) {
    if (active && !active.destroyed) return active;
    const p = new Panel(ui);
    active = p;
    try { p.open(); } catch (err) { active = null; throw err; }
    return p;
  }

  Modals.PlotPrep = {
    open,
    getActive: () => active,
    Panel,
    installOn(proto) {
      proto.openPlotPrep = function () {
        if (typeof this.setTopMenuOpen === 'function') this.setTopMenuOpen(null, false);
        return open(this);
      };
      proto.bindPlotPrepButton = function () {
        const btn = document.getElementById('btn-plot-prep');
        if (btn) btn.onclick = () => this.openPlotPrep();
      };
    },
  };
})();
/* end w3-output-a */
