/* w2-output */
/**
 * Device output wizard (File > Device Output...): choose a machine type, pick a model, review defaults-first
 * settings, then export FILES. Three steps; advanced settings stay collapsed.
 *
 * Files only. This module never opens a serial port, never calls WebSerial and never connects to a device: the
 * result is a G-code file, or an SVG plus a Python script for AxiDraw / NextDraw. Safety checks (travel limits, pen
 * heights, Z direction) run live, and an error-level check disables the export button until it is fixed.
 *
 * Exposes window.Vectura.UI.Modals.DeviceOutput { open(ui), installOn(proto), state helpers for tests }.
 */
(() => {
  const G = (typeof window !== 'undefined' ? window : globalThis);
  const Vectura = G.Vectura = G.Vectura || {};
  const UI = Vectura.UI = Vectura.UI || {};
  const Modals = UI.Modals = UI.Modals || {};

  const ARC_LIVE_BUDGET = 120000; // points the live preview will arc-fit; the real export has no limit
  const POINT_BUDGET = 600000; // points the live preview will process before it asks for a lighter job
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
  const fmtTime = (s) => { const E = Vectura.PlotEstimate; return E && E.formatDuration ? E.formatDuration(s) : `${Math.round(s)} s`; };

  // Advanced fields: [key, label, kind, extra]. Defaults come from the model (src/config/output-machines.js).
  const ADV_GCODE = [
    ['ordering', 'Path order', 'select', [['nearest', 'Nearest path first'], ['document', 'Document order']]],
    ['arcs', 'Use arcs (G2/G3) where they fit', 'bool'],
    ['arcTolerance', 'Arc tolerance (mm)', 'num', { step: 0.01, min: 0.005, max: 1 }],
    ['simplify', 'Simplify (mm)', 'num', { step: 0.01, min: 0, max: 1 }],
    ['smoothAmount', 'Smooth passes', 'num', { step: 1, min: 0, max: 4 }],
    ['pause', 'Pen-change pause', 'select', [['M0', 'M0 (always stop)'], ['M1', 'M1 (optional stop)']], { needs: 'honorsM1' }],
    ['penChangePosition', 'Pen change position', 'select', [['origin', 'Go to the origin first'], ['none', 'Stay where it is']]],
    ['returnToOrigin', 'Return to origin at the end', 'bool'],
    ['drawFeed', 'Draw speed (mm/min)', 'num', { step: 100, min: 100, feed: true }],
    ['travelFeed', 'Travel speed (mm/min)', 'num', { step: 100, min: 100, feed: true }],
    ['penUp', 'Pen up', 'num', { step: 0.1, pen: true }],
    ['penDown', 'Pen down', 'num', { step: 0.1, pen: true }],
    ['grouping', 'Ink grouping', 'select', [['per-pen', 'One run per ink (fewest pen changes)'], ['canvas-order', 'Follow layer order']]],
    ['files', 'Files', 'select', [['single', 'One file with pauses'], ['per-pen', 'One file per ink']]],
    ['bridgeGap', 'Bridge pen-down gaps up to (mm, 0 = off)', 'num', { step: 0.1, min: 0, max: 5 }],
    ['closedStart', 'Start closed shapes at the nearest point', 'bool'],
    /* w3-output-a */
    ['dryingOn', 'Drying: reorder strokes and wait so no area stays too wet', 'bool'],
    ['dryingMaxWet', 'Drying: wet strokes allowed per cell', 'num', { step: 1, min: 1, max: 20 }],
    ['dryingSeconds', 'Drying: seconds for a stroke to dry', 'num', { step: 1, min: 0, max: 600 }],
    ['dryingCellMm', 'Drying: cell size (mm)', 'num', { step: 1, min: 1, max: 100 }],
    /* end w3-output-a */
  ];
  const ADV_AXI = [
    ['ordering', 'Path order', 'select', [['nearest', 'Nearest path first'], ['document', 'Document order']]],
    ['speedPenDown', 'Pen-down speed (percent)', 'num', { step: 1, min: 1, max: 100 }],
    ['speedPenUp', 'Pen-up speed (percent)', 'num', { step: 1, min: 1, max: 100 }],
    ['penPosDown', 'Pen down position (percent)', 'num', { step: 1, min: 0, max: 100 }],
    ['penPosUp', 'Pen up position (percent)', 'num', { step: 1, min: 0, max: 100 }],
    ['grouping', 'Ink grouping', 'select', [['per-pen', 'One layer per ink'], ['canvas-order', 'Follow layer order']]],
    ['bridgeGap', 'Bridge pen-down gaps up to (mm, 0 = off)', 'num', { step: 0.1, min: 0, max: 5 }],
    ['closedStart', 'Start closed shapes at the nearest point', 'bool'],
  ];

  /* w3-output-b */
  const ADV_HPGL = [
    ['ordering', 'Path order', 'select', [['nearest', 'Nearest path first'], ['document', 'Document order']]],
    ['simplify', 'Simplify (mm)', 'num', { step: 0.01, min: 0, max: 1 }],
    ['smoothAmount', 'Smooth passes', 'num', { step: 1, min: 0, max: 4 }],
    ['returnToOrigin', 'Return to origin at the end', 'bool'],
    ['speedCmS', 'Pen speed (cm/s, 0 = plotter default)', 'num', { step: 1, min: 0, max: 100 }],
    ['grouping', 'Ink grouping', 'select', [['per-pen', 'One run per ink (fewest pen changes)'], ['canvas-order', 'Follow layer order']]],
    ['files', 'Files', 'select', [['single', 'One file, pens selected with SP'], ['per-pen', 'One file per ink']]],
    ['bridgeGap', 'Bridge pen-down gaps up to (mm, 0 = off)', 'num', { step: 0.1, min: 0, max: 5 }],
    ['closedStart', 'Start closed shapes at the nearest point', 'bool'],
  ];
  /* end w3-output-b */

  class Wizard {
    constructor(ui) {
      this.ui = ui;
      this.step = 1;
      this.typeId = null;
      this.modelId = null;
      this.settings = {};
      this.geo = null;
      this.result = null;
      this.timer = 0;
      this.destroyed = false;
    }

    machines() { return Vectura.OUTPUT_MACHINES; }
    model() { return this.machines().modelOf(this.modelId); }
    penIsZ() { const m = this.model(); return !!m && !!m.pen && m.pen.mechanism === 'z'; }
    penUnitLabel() { return this.penIsZ() ? (this.settings.units === 'in' ? 'Z, inches' : 'Z, mm') : 'S value, not a length'; }
    // value shown in a pen field: the model default is stored in mm, so show it in the chosen units
    penShown(key) {
      const m = this.model(); const pen = (m && m.pen) || {};
      const v = this.settings[key] !== undefined ? this.settings[key] : (key === 'penUp' ? pen.up : pen.down);
      if (this.settings[key] === undefined && this.penIsZ() && this.settings.units === 'in') return Number((v / 25.4).toFixed(4));
      return v;
    }
    refreshPenFields() {
      if (!this.body) return;
      [['penUp', 'Pen up'], ['penDown', 'Pen down']].forEach(([k, t]) => {
        const input = this.body.querySelector(`#dvo-f-${k}`); if (!input) return;
        input.value = String(this.penShown(k));
        const lab = input.parentNode && input.parentNode.querySelector('.dvo-label'); if (lab) lab.textContent = `${t} (${this.penUnitLabel()})`;
      });
    }
    feedCap() { const m = this.model(); const GE = Vectura.GcodeExport; if (!m || !GE) return 0; const o = GE.resolveOptions(m, {}); return (o.limits && o.limits.maxFeedXY) || 0; }
    isHpgl() { const m = this.model(); return !!m && m.typeId === 'hpgl'; } // w3-output-b
    isAxi() { const m = this.model(); return !!m && (m.typeId === 'axidraw' || m.typeId === 'nextdraw'); }

    open() {
      const Modal = UI.overlays && UI.overlays.Modal;
      if (typeof Modal !== 'function') throw new Error('The modal primitive is unavailable.');
      this.modal = Modal(document.body, {
        ariaLabel: 'Device output',
        dismissOnBackdrop: false,
        render: (body) => { this.body = body; this.render(); },
        onClose: () => {
          this.destroyed = true; clearTimeout(this.timer); if (active === this) active = null;
          const m = this.modal; if (m && typeof m.destroy === 'function') setTimeout(() => { try { m.destroy(); } catch (e) { /* already gone */ } }, 0);
        },
      });
      this.modal.dialog.classList.add('dvo-dialog');
      this.modal.body.classList.add('dvo-modal-body');
      this.modal.open();
    }
    close() { if (this.modal) this.modal.close(); }

    // ---- geometry (read once, on entering step 3) ----
    readGeometry() {
      const B = Vectura.ExportSvgBuilder; const OP = Vectura.OutputPaths;
      if (!B || !OP || !this.ui || typeof this.ui.getExportSnapshot !== 'function') return { error: 'The export pipeline is unavailable.' };
      const snapshot = this.ui.getExportSnapshot();
      const groups = OP.layersFromSnapshot(snapshot, 0.05);
      const prof = (snapshot && snapshot.prof) || {};
      let points = 0; groups.forEach((g) => g.polylines.forEach((p) => { points += p.length; }));
      if (!groups.length) return { error: 'There is nothing to export yet. Add a layer with visible lines first.' };
      if (points > POINT_BUDGET) return { error: `This drawing has about ${Math.round(points / 1000)}k points, over the ${POINT_BUDGET / 1000}k the wizard can check live. Lower the Resolution (or Density) slider on the biggest layers, then reopen Device Output.` };
      const layerNames = []; const seen = new Set();
      groups.forEach((g) => g.layers.forEach((l) => { if (!seen.has(l.name) && l.polylines.some((p) => p.length >= 4 && Math.hypot(p[0].x - p[p.length - 1].x, p[0].y - p[p.length - 1].y) < 1e-3)) { seen.add(l.name); layerNames.push(l.name); } }));
      return { groups, docSize: { width: Number(prof.width) || 0, height: Number(prof.height) || 0 }, points, layerNames };
    }

    chooseType(id) {
      this.typeId = id;
      const first = this.machines().modelsOf(id)[0];
      this.modelId = first ? first.id : null;
      this.step = 2; this.render();
    }
    chooseModel(id) {
      this.modelId = id;
      this.settings = this.machines().defaultsFor(id);
      this.advanced = false;
      this.step = 3;
      this.geo = this.readGeometry();
      this.render();
      this.recompute();
    }

    set(key, value) {
      if (key === 'maskLayer') this.settings.splitMask = value ? { layer: value } : null;
      else {
        // Z pen heights are lengths: keep what the user typed meaning the same distance when the units switch.
        if (key === 'units' && value !== this.settings.units && this.penIsZ()) {
          const f = value === 'in' ? 1 / 25.4 : 25.4; const d = value === 'in' ? 4 : 2;
          ['penUp', 'penDown'].forEach((k) => { if (Number.isFinite(this.settings[k])) this.settings[k] = Number((this.settings[k] * f).toFixed(d)); });
        }
        this.settings[key] = value;
        if (key === 'units') this.refreshPenFields();
      }
      this.scheduleRecompute();
    }
    scheduleRecompute() { clearTimeout(this.timer); this.timer = setTimeout(() => this.recompute(), SETTLE_MS); this.renderStatusBusy(); }

    recompute() {
      if (this.destroyed || this.step !== 3) return;
      const GE = Vectura.GcodeExport;
      if (!this.geo || this.geo.error || !GE) { this.result = null; this.renderResult(); return; }
      try {
        this.result = GE.build(this.buildInput(), this.settings, this.model(), { arcBudget: ARC_LIVE_BUDGET });
        if (Number(this.settings.bridgeGap) > 0) this.bridgeTable = this.bridgeCompare();
        else this.bridgeTable = null;
      } catch (err) { this.result = { error: err && err.message ? err.message : String(err), files: [], blocked: true, blockers: [String(err && err.message || err)], checks: [], inks: [] }; }
      this.renderResult();
    }

    buildInput() { return { groups: this.geo.groups, docSize: this.geo.docSize, name: (this.ui && this.ui.app && this.ui.app.projectName) || 'vectura' }; }

    // before/after for the bridging table, per whole job, through the same estimator
    bridgeCompare() {
      const r = this.result;
      if (!r || !r.before) return null;
      return { before: r.before, after: r.stats, bridged: r.sections.reduce((n, s) => n + (s.bridged || 0), 0) };
    }

    exportFiles() {
      let r = this.result;
      if (!r || r.blocked || !r.files.length) return;
      // the live preview skipped arc fitting on a big job; the real file gets the full treatment
      if (r.arcsSkipped) {
        try { r = Vectura.GcodeExport.build(this.buildInput(), this.settings, this.model()); } catch (err) { return; }
        if (r.blocked || !r.files.length) { this.result = r; this.renderResult(); return; }
      }
      const D = Vectura.Download;
      r.files.forEach((f) => {
        const blob = new Blob([f.text], { type: `${f.mime};charset=utf-8` });
        if (D && D.saveBlob) D.saveBlob(blob, f.name);
      });
      this.exported = r.files.map((f) => f.name);
      this.renderResult();
    }

    // ---- rendering ----
    render() {
      if (!this.body || this.destroyed) return;
      this.body.textContent = '';
      const root = h('div', { class: 'dvo-root', 'data-step': String(this.step) });
      const steps = ['Machine type', 'Model', 'Settings and export'];
      root.appendChild(h('div', { class: 'dvo-head' }, [
        h('h2', { class: 'dvo-title', text: 'Device output' }),
        h('ol', { class: 'dvo-steps' }, steps.map((s, i) => h('li', { class: `dvo-step${this.step === i + 1 ? ' is-active' : ''}${this.step > i + 1 ? ' is-done' : ''}` }, `${i + 1}. ${s}`))),
        h('span', { class: 'dvo-spacer' }),
        h('span', { class: 'dvo-files-only', text: 'Files only. Nothing is sent to a machine.' }),
        h('button', { class: 'dvo-btn', type: 'button', id: 'dvo-close', text: 'Close', onclick: () => this.close() }),
      ]));
      const main = h('div', { class: `dvo-main${this.step === 3 ? ' is-split' : ''}` });
      root.appendChild(main);
      if (this.step === 1) this.renderTypes(main);
      else if (this.step === 2) this.renderModels(main);
      else this.renderSettings(main);
      this.body.appendChild(root);
    }

    renderTypes(main) {
      main.appendChild(h('p', { class: 'dvo-lead', text: 'What are you plotting on?' }));
      const grid = h('div', { class: 'dvo-cards' });
      this.machines().OUTPUT_MACHINE_TYPES.forEach((t) => {
        grid.appendChild(h('button', { class: 'dvo-card', type: 'button', 'data-type': t.id, onclick: () => this.chooseType(t.id) }, [
          h('span', { class: 'dvo-card-title', text: t.name }),
          h('span', { class: 'dvo-card-blurb', text: t.blurb }),
          h('span', { class: 'dvo-card-out', text: t.kind === 'axidraw' ? 'Writes: SVG + Python script' : t.kind === 'hpgl' ? 'Writes: HP-GL file (.plt)' : 'Writes: G-code file' }),
        ]));
      });
      main.appendChild(grid);
    }

    renderModels(main) {
      const type = this.machines().typeOf(this.typeId);
      main.appendChild(h('p', { class: 'dvo-lead', text: `Which ${type ? type.name : 'machine'}?` }));
      const grid = h('div', { class: 'dvo-cards' });
      this.machines().modelsOf(this.typeId).forEach((m) => {
        grid.appendChild(h('button', { class: 'dvo-card', type: 'button', 'data-model': m.id, onclick: () => this.chooseModel(m.id) }, [
          h('span', { class: 'dvo-card-title', text: m.name }),
          h('span', { class: 'dvo-card-blurb', text: `Travel ${m.workArea.width} x ${m.workArea.height} mm${m.tested ? '' : ' (not yet tested on hardware)'}` }),
          h('span', { class: 'dvo-card-verify' }, [h('strong', { text: 'Verify first: ' }), m.verify]),
        ]));
      });
      main.appendChild(grid);
      main.appendChild(h('div', { class: 'dvo-actions' }, [h('button', { class: 'dvo-btn', type: 'button', id: 'dvo-back', text: 'Back', onclick: () => { this.step = 1; this.render(); } })]));
    }

    segmented(key, label, options) {
      const cur = this.settings[key];
      return h('div', { class: 'dvo-field' }, [
        h('span', { class: 'dvo-label', text: label }),
        h('div', { class: 'dvo-seg', role: 'group', 'aria-label': label }, options.map(([v, t]) => h('button', {
          type: 'button', class: `dvo-seg-btn${cur === v ? ' is-on' : ''}`, 'aria-pressed': cur === v ? 'true' : 'false', 'data-key': key, 'data-value': String(v),
          onclick: () => { this.set(key, v); this.syncSeg(key); },
        }, t))),
      ]);
    }
    syncSeg(key) {
      this.body.querySelectorAll(`.dvo-seg-btn[data-key="${key}"]`).forEach((b) => {
        const on = String(this.settings[key]) === b.getAttribute('data-value');
        b.classList.toggle('is-on', on); b.setAttribute('aria-pressed', on ? 'true' : 'false');
      });
    }
    advField([key, label, kind, extra, opts]) {
      const m = this.model(); const pen = (m && m.pen) || {};
      let val = this.settings[key];
      if (val === undefined && /^drying/.test(key)) { // w3-output-a
        const dd = (Vectura.PLOT_PREP && Vectura.PLOT_PREP.DRYING_DEFAULTS) || {};
        val = { dryingOn: false, dryingMaxWet: dd.maxWet, dryingSeconds: dd.drySeconds, dryingCellMm: dd.cellMm }[key];
      }
      if (extra && extra.pen) { val = this.penShown(key); label = `${label} (${this.penUnitLabel()})`; }
      const id = `dvo-f-${key}`;
      let input;
      if (kind === 'bool') input = h('input', { type: 'checkbox', id, 'data-key': key, checked: !!val, onchange: (e) => this.set(key, e.target.checked) });
      else if (kind === 'select') input = h('select', { id, 'data-key': key, onchange: (e) => this.set(key, e.target.value) }, extra.map(([v, t]) => h('option', { value: v, selected: v === val }, t)));
      else {
        const attrs = Object.assign({}, extra || {});
        delete attrs.pen; delete attrs.feed;
        if (extra && extra.feed) { const cap = this.feedCap(); if (cap) attrs.max = cap; }
        input = h('input', Object.assign({ type: 'number', id, 'data-key': key, value: val === undefined ? '' : String(val), onchange: (e) => { const n = parseFloat(e.target.value); if (Number.isFinite(n)) this.set(key, n); } }, attrs));
      }
      return h('label', { class: `dvo-field dvo-adv-field${kind === 'bool' ? ' is-bool' : ''}`, for: id }, [h('span', { class: 'dvo-label', text: label }), input]);
    }

    renderSettings(main) {
      const m = this.model(); const axi = this.isAxi();
      const left = h('div', { class: 'dvo-col dvo-col-settings' });
      left.appendChild(h('h3', { class: 'dvo-h', text: m.name }));
      left.appendChild(h('p', { class: 'dvo-verify' }, [h('strong', { text: 'What to verify: ' }), m.verify]));
      left.appendChild(this.segmented('pathMode', 'Path style', [['exact', 'Exact'], ['optimised', 'Optimised'], ['smooth', 'Smooth']]));
      if (!axi && !this.isHpgl()) {
        left.appendChild(this.segmented('units', 'Units', [['mm', 'Millimeters'], ['in', 'Inches']]));
        left.appendChild(this.segmented('origin', 'Origin (0, 0)', [['top-left', 'Top left'], ['bottom-left', 'Bottom left'], ['center', 'Center']]));
      }
      left.appendChild(this.segmented('crop', 'Crop to page', [[true, 'On'], [false, 'Off']]));
      if (this.geo && this.geo.layerNames && this.geo.layerNames.length) {
        const sel = h('select', { id: 'dvo-f-maskLayer', 'data-key': 'maskLayer', onchange: (e) => this.set('maskLayer', e.target.value) },
          [h('option', { value: '' }, 'Off')].concat(this.geo.layerNames.map((n) => h('option', { value: n }, n))));
        left.appendChild(h('label', { class: 'dvo-field', for: 'dvo-f-maskLayer' }, [h('span', { class: 'dvo-label', text: 'Split by mask layer into numbered pen layers' }), sel]));
      }
      const det = h('details', { class: 'dvo-adv', id: 'dvo-advanced' });
      if (this.advanced) det.setAttribute('open', '');
      det.addEventListener('toggle', () => { this.advanced = det.open; });
      det.appendChild(h('summary', { text: 'Advanced settings' }));
      (axi ? ADV_AXI : this.isHpgl() ? ADV_HPGL : ADV_GCODE).filter((f) => !(f[4] && f[4].needs && !m[f[4].needs])).forEach((f) => det.appendChild(this.advField(f)));
      left.appendChild(det);
      left.appendChild(h('div', { class: 'dvo-actions' }, [h('button', { class: 'dvo-btn', type: 'button', id: 'dvo-back', text: 'Back', onclick: () => { this.step = 2; this.render(); } })]));

      this.resultHost = h('div', { class: 'dvo-col dvo-col-result', id: 'dvo-result', 'aria-live': 'polite' });
      main.appendChild(left); main.appendChild(this.resultHost);
      this.renderResult();
    }

    renderStatusBusy() {
      const n = this.resultHost && this.resultHost.querySelector('.dvo-status');
      if (n) n.textContent = 'Updating...';
    }

    renderResult() {
      const host = this.resultHost; if (!host || this.destroyed) return;
      host.textContent = '';
      const geoErr = this.geo && this.geo.error;
      if (geoErr) { host.appendChild(h('p', { class: 'dvo-msg is-error', id: 'dvo-geo-error', text: geoErr })); host.appendChild(this.exportBar(true)); return; }
      const r = this.result;
      if (!r) { host.appendChild(h('p', { class: 'dvo-status', text: 'Working...' })); return; }
      host.appendChild(h('p', { class: 'dvo-status', text: '' }));
      const s = r.stats || { seconds: 0, drawLength: 0, travelLength: 0, penLifts: 0, pathCount: 0 };
      host.appendChild(h('div', { class: 'dvo-facts' }, [
        this.fact('Estimated time', fmtTime(s.seconds), 'dvo-time'),
        this.fact('Drawing', fmtLen(s.drawLength)),
        this.fact('Pen travel', fmtLen(s.travelLength)),
        this.fact('Pen lifts', String(s.penLifts)),
      ]));
      /* w3-output-a */
      if (r.drying) {
        host.appendChild(h('p', { class: 'dvo-msg', id: 'dvo-drying', text: r.drying.totalWait > 0
          ? `Drying: ${Math.round(r.drying.totalWait)} s of waits added and ${r.drying.reordered} strokes moved. Busiest area went from ${r.drying.peakBefore} to ${r.drying.peakAfter} wet strokes (cap ${r.drying.maxWet}). The time above includes the waits.`
          : `Drying: no waits needed. The busiest area holds ${r.drying.peakAfter} wet strokes (cap ${r.drying.maxWet}).` }));
      }
      (r.warnings || []).filter((w) => /^Drying/.test(w)).forEach((w) => host.appendChild(h('p', { class: 'dvo-msg is-error', text: w })));
      /* end w3-output-a */
      if (r.arcsSkipped) host.appendChild(h('p', { class: 'dvo-msg', id: 'dvo-arcs-note', text: `This drawing has a lot of points, so the preview skips arc fitting (G2/G3) to stay responsive. The exported file still uses arcs. Turn "Use arcs" off, or lower Resolution on the biggest layers, to make the preview match.` }));
      const checks = (r.checks || []).filter((c) => c.level !== 'ok');
      const list = h('ul', { class: 'dvo-checks', id: 'dvo-checks' });
      (r.errors || []).forEach((e) => list.appendChild(h('li', { class: 'dvo-check is-error' }, [h('strong', { text: 'Cannot export. ' }), e])));
      checks.forEach((c) => list.appendChild(h('li', { class: `dvo-check is-${c.level}`, 'data-check': c.id }, [
        h('strong', { text: `${c.level === 'error' ? 'Fix before export: ' : 'Check: '}${c.title}. ` }), c.message, h('span', { class: 'dvo-fix', text: ` Fix: ${c.fix}` }),
      ])));
      if (!list.children.length) list.appendChild(h('li', { class: 'dvo-check is-ok', text: this.isHpgl() ? 'Safety checks passed: travel limits and pen count.' : 'Safety checks passed: travel limits, pen heights and Z direction.' }));
      host.appendChild(h('h3', { class: 'dvo-h', text: 'Safety checks' }));
      host.appendChild(list);
      // ink table
      if (r.inks && r.inks.length) {
        const rows = r.inks.map((k) => h('tr', {}, [h('td', { text: String(k.index) }), h('td', {}, [h('span', { class: 'dvo-dot', style: `background:${k.color}` }), ` ${k.name}`]), h('td', { text: String(k.paths) }), h('td', { text: fmtLen(k.drawLength) })]));
        host.appendChild(h('h3', { class: 'dvo-h', text: `Pens in plot order (${r.inks.length})` }));
        host.appendChild(h('table', { class: 'dvo-table', id: 'dvo-inks' }, [h('thead', {}, h('tr', {}, ['#', 'Pen', 'Paths', 'Drawing'].map((t) => h('th', { text: t })))), h('tbody', {}, rows)]));
      }
      // bridging before / after
      if (this.bridgeTable) {
        const b = this.bridgeTable;
        const row = (name, bf, af, f) => h('tr', {}, [h('td', { text: name }), h('td', { text: f(bf) }), h('td', { text: f(af) }), h('td', { text: f(af - bf) })]);
        host.appendChild(h('h3', { class: 'dvo-h', text: `Pen-down gap bridging (${b.bridged} gap${b.bridged === 1 ? '' : 's'} joined)` }));
        host.appendChild(h('table', { class: 'dvo-table', id: 'dvo-bridge' }, [
          h('thead', {}, h('tr', {}, ['', 'Before', 'After', 'Change'].map((t) => h('th', { text: t })))),
          h('tbody', {}, [
            row('Pen lifts', b.before.penLifts, b.after.penLifts, (v) => String(Math.round(v))),
            row('Pen travel', b.before.travelLength, b.after.travelLength, (v) => `${v < 0 ? '-' : ''}${fmtLen(Math.abs(v))}`),
            row('Time', b.before.seconds, b.after.seconds, (v) => `${v < 0 ? '-' : ''}${fmtTime(Math.abs(v))}`),
          ]),
        ]));
      }
      host.appendChild(this.exportBar(false));
    }

    fact(label, value, id) { return h('div', { class: 'dvo-fact' }, [h('span', { class: 'dvo-fact-v', id, text: value }), h('span', { class: 'dvo-fact-l', text: label })]); }

    exportBar(disabled) {
      const r = this.result;
      const blocked = disabled || !r || r.blocked || !r.files || !r.files.length;
      const names = r && r.files && r.files.length ? r.files.map((f) => f.name).join(', ') : '';
      return h('div', { class: 'dvo-exportbar' }, [
        h('button', { class: 'dvo-btn is-primary', type: 'button', id: 'dvo-export', disabled: blocked, onclick: () => this.exportFiles(), text: r && r.files && r.files.length > 1 ? `Export ${r.files.length} files` : 'Export file' }),
        blocked && r && r.blockers && r.blockers.length ? h('p', { class: 'dvo-msg is-error', id: 'dvo-blocked' }, `Export is off until this is fixed: ${r.blockers[0]}`) : null,
        names ? h('p', { class: 'dvo-names', id: 'dvo-names', text: `Writes: ${names}` }) : null,
        this.exported ? h('p', { class: 'dvo-msg is-ok', id: 'dvo-exported', text: `Saved ${this.exported.length} file${this.exported.length === 1 ? '' : 's'}. Check the machine "verify" note above before the first run.` }) : null,
      ]);
    }
  }

  function open(ui) {
    if (active && !active.destroyed) return active;
    const w = new Wizard(ui);
    active = w;
    try { w.open(); } catch (err) { active = null; throw err; }
    return w;
  }

  Modals.DeviceOutput = {
    open,
    getActive: () => active,
    Wizard,
    installOn(proto) {
      proto.openDeviceOutput = function () {
        if (typeof this.setTopMenuOpen === 'function') this.setTopMenuOpen(null, false);
        return open(this);
      };
      proto.bindDeviceOutputButton = function () {
        const btn = document.getElementById('btn-device-output');
        if (btn) btn.onclick = () => this.openDeviceOutput();
      };
    },
  };
})();
/* end w2-output */
