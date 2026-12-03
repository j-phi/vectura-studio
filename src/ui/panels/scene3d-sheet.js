/**
 * Scene3D "Sheet, legend and reading map" section (w3-scene3d): Vectura.UI.Scene3DSheet.mount(host, ctx) -> { render, destroy }
 *   ctx = { layer, ui, pushHist(), store(), regen() }
 *
 * Writes `layer.params.sheet`, `.legend` and `.readMap` (additive: a scene that never used them keeps no key). Every edit is one
 * undo step. None of the three recomputes the scene's own geometry beyond the extra views a sheet needs.
 */
(function registerScene3DSheetPanel() {
  'use strict';

  const Vectura = (window.Vectura = window.Vectura || {});
  const UI = (Vectura.UI = Vectura.UI || {});

  const mount = (host, ctx) => {
    const { layer, pushHist, store, regen } = ctx;
    let comps = [];
    const S3 = () => Vectura.Scene3D || {};
    const pens = () => (Vectura.SETTINGS && Array.isArray(Vectura.SETTINGS.pens)) ? Vectura.SETTINGS.pens : [];
    const params = () => layer.params || (layer.params = {});
    const destroyComps = () => { comps.forEach((c) => { try { c.destroy && c.destroy(); } catch (_) { /* */ } }); comps = []; };
    const el = (tag, cls, text) => {
      const n = document.createElement(tag);
      if (cls) n.className = cls;
      if (text != null) n.textContent = text;
      return n;
    };
    const field = (parent, label) => {
      const row = el('div', 'vs3-row s3p-field');
      row.appendChild(el('label', 'vs3-lbl', label));
      const ctl = el('div', 'vs3-ctl');
      row.appendChild(ctl);
      parent.appendChild(row);
      return ctl;
    };
    const heading = (text) => host.appendChild(el('div', 'vs3-note s3w3-head', text));
    const penOptions = (blankLabel) => [{ value: '', label: blankLabel }].concat(pens().map((pn) => ({ value: pn.id, label: pn.name || pn.id })));

    // One undo step per edit.
    const edit = (key, mutate) => {
      pushHist();
      const cur = params()[key];
      const next = mutate(cur && typeof cur === 'object' ? { ...cur } : {});
      if (next === null) delete params()[key]; else params()[key] = next;
      store();
      regen();
      render();
    };
    const toggle = (parent, label, checked, onChange) => {
      comps.push(UI.SwToggle(field(parent, label), { checked, ariaLabel: label, onChange }));
    };

    const renderSheet = () => {
      const Sheet = S3().Sheet;
      if (!Sheet) return;
      heading('Sheet');
      const cur = params().sheet || {};
      const mode = Sheet.normalizeSheet(cur) ? cur.mode : 'off';
      comps.push(UI.Select(field(host, 'Views'), {
        options: Sheet.MODES.map((m) => ({ value: m.id, label: m.label })),
        value: mode,
        ariaLabel: 'Sheet views',
        onChange: (v) => edit('sheet', (s) => (v === 'off' ? null : { ...s, mode: v })),
      }));
      if (mode === 'off') return;
      if (mode === 'turntable') {
        comps.push(UI.Slider(field(host, 'Turntable views'), {
          value: Sheet.normalizeSheet(cur).views, min: Sheet.TURNTABLE_MIN, max: Sheet.TURNTABLE_MAX, step: 1, defaultValue: 6,
          ariaLabel: 'Turntable views',
          onCommit: (v) => edit('sheet', (s) => ({ ...s, views: Number(v) })),
        }));
      }
      toggle(host, 'View labels', cur.labels !== false, (on) => edit('sheet', (s) => ({ ...s, labels: Boolean(on) })));
    };

    const renderLegend = () => {
      const Sheet = S3().Sheet;
      if (!Sheet) return;
      heading('Legend');
      const lg = params().legend || {};
      toggle(host, 'Show legend', lg.enabled === true, (on) => edit('legend', (s) => ({ ...s, enabled: Boolean(on) })));
      if (lg.enabled !== true) return;
      comps.push(UI.Select(field(host, 'Corner'), {
        options: Sheet.CORNERS.map((c) => ({ value: c.id, label: c.label })),
        value: Sheet.normalizeLegend(lg).corner,
        ariaLabel: 'Legend corner',
        onChange: (v) => edit('legend', (s) => ({ ...s, corner: v })),
      }));
      const title = el('input', 'vs3-name-input s3p-name');
      title.type = 'text'; title.value = typeof lg.title === 'string' ? lg.title : ''; title.maxLength = 32;
      title.placeholder = 'Title (optional)';
      title.setAttribute('aria-label', 'Legend title');
      title.addEventListener('change', () => edit('legend', (s) => ({ ...s, title: title.value.trim() })));
      field(host, 'Title').appendChild(title);
      comps.push(UI.Select(field(host, 'Pen'), {
        options: penOptions('As scene'),
        value: lg.pen || '',
        ariaLabel: 'Legend pen',
        onChange: (v) => edit('legend', (s) => ({ ...s, pen: v || null })),
      }));
      toggle(host, 'Scale bar', lg.scaleBar !== false, (on) => edit('legend', (s) => ({ ...s, scaleBar: Boolean(on) })));
      toggle(host, 'Camera and light', lg.angles !== false, (on) => edit('legend', (s) => ({ ...s, angles: Boolean(on) })));
    };

    const renderReadMap = () => {
      const RM = S3().ReadingMap;
      if (!RM) return;
      heading('Reading map');
      const cur = params().readMap || {};
      toggle(host, 'Ink bands', cur.enabled === true, (on) => edit('readMap', (s) => ({ ...s, enabled: Boolean(on) })));
      if (cur.enabled !== true) return;
      const spec = RM.normalize(cur);
      comps.push(UI.Select(field(host, 'Map'), {
        options: RM.CHANNELS.map((c) => ({ value: c.id, label: c.label })),
        value: spec.channel,
        ariaLabel: 'Reading map channel',
        onChange: (v) => edit('readMap', (s) => ({ ...s, channel: v })),
      }));
      comps.push(UI.Select(field(host, 'Ink by'), {
        options: RM.MODES.map((c) => ({ value: c.id, label: c.label })),
        value: spec.mode,
        ariaLabel: 'Reading map mode',
        onChange: (v) => edit('readMap', (s) => ({ ...s, mode: v })),
      }));
      if (spec.mode === 'bands') {
        comps.push(UI.Slider(field(host, 'Bands'), {
          value: spec.bands, min: RM.BANDS_MIN, max: RM.BANDS_MAX, step: 1, defaultValue: 3,
          ariaLabel: 'Reading map bands',
          onCommit: (v) => edit('readMap', (s) => ({ ...s, bands: Number(v) })),
        }));
      }
      const count = spec.mode === 'bands' ? spec.bands : (spec.mode === 'blend' ? 2 : 1);
      for (let i = 0; i < count; i += 1) {
        const label = spec.mode === 'bands' ? `Band ${i + 1}${i === 0 ? ' (lightest)' : i === count - 1 ? ' (darkest)' : ''}`
          : (spec.mode === 'blend' ? `Pen ${i + 1}${i === 0 ? ' (low end)' : ' (high end)'}` : 'Pen');
        comps.push(UI.Select(field(host, label), {
          options: penOptions('As drawn'),
          value: spec.pens[i] || '',
          ariaLabel: spec.mode === 'bands' ? `Band ${i + 1} pen` : (spec.mode === 'blend' ? `Blend pen ${i + 1}` : 'Reading map pen'),
          onChange: (v) => edit('readMap', (s) => { const p = RM.normalize({ ...s, enabled: true }).pens.slice(); p[i] = v || null; return { ...s, pens: p }; }),
        }));
      }
      toggle(host, 'Invert', spec.invert, (on) => edit('readMap', (s) => ({ ...s, invert: Boolean(on) })));
      host.appendChild(el('div', 'vs3-note s3p-note', 'Each fill line is cut where the map crosses a band edge. Band 1 is the lightest ink, the last band is the darkest.'));
    };

    function render() {
      destroyComps();
      host.textContent = '';
      renderSheet();
      renderLegend();
      renderReadMap();
    }

    render();
    return { render, destroy: () => { destroyComps(); host.textContent = ''; } };
  };

  UI.Scene3DSheet = { mount };
})();
