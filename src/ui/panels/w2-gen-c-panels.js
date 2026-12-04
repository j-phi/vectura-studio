/* w2-gen-c: Marbling gesture list editor (add, edit fields, reorder, delete, undo last). */
/* control-consistency: every gesture field is a shared panel control. Numbers are UI.Slider rows (slider + value
 * box), angles are UI.DialSlider rows (the same dial as every other angle), and the card actions are the shared
 * vx-icon-btn glyph buttons. Values, keys and the gesture list format are unchanged. */
(() => {
  const G = typeof window !== 'undefined' ? window : globalThis;
  const Vectura = (G.Vectura = G.Vectura || {});
  const UI = (Vectura.UI = Vectura.UI || {});
  const W2GenC = (UI.W2GenC = UI.W2GenC || {});

  const mk = (tag, cls, text) => {
    const el = document.createElement(tag);
    if (cls) el.className = cls;
    if (text !== undefined) el.textContent = text;
    return el;
  };
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  // The algorithm panel's own select and action-button classes (algo-config-panel.js select / actionButton).
  const SELECT_CLS = 'w-full bg-vectura-bg border border-vectura-border p-2 text-xs focus:outline-none focus:border-vectura-accent';
  const ACTION_CLS = 'text-xs border border-vectura-border px-2 py-2 hover:bg-vectura-border text-vectura-accent transition-colors';

  const ICONS = {
    up: () => (Vectura.Icons?.layer?.chevronUp ? Vectura.Icons.layer.chevronUp() : ''),
    down: () => (Vectura.Icons?.layer?.chevronDown ? Vectura.Icons.layer.chevronDown() : ''),
    del: () => (Vectura.Icons?.layer?.trash ? Vectura.Icons.layer.trash() : ''),
  };

  const clampTo = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  const roundTo = (v, step) => {
    if (!(step > 0)) return v;
    const dec = (String(step).split('.')[1] || '').length;
    return Number((Math.round(v / step) * step).toFixed(dec));
  };

  // One gesture field as a standard panel control row. `onLive(v)` previews a drag step; `onCommit(v)` lands it.
  const mountField = (card, index, field, value, defaultValue, { onLive, onCommit }) => {
    const unit = field.unit || '';
    const fieldDef = { type: 'range', min: field.min, max: field.max, step: field.step, displayUnit: unit };
    const dialMode = UI.DialSlider && UI.DialSlider.modeForDef ? UI.DialSlider.modeForDef(fieldDef) : null;
    const row = mk('div', 'w2gc-field');
    row.setAttribute('data-field', field.key);
    if (dialMode) {
      row.classList.add('algo-dial');
      const slot = mk('div', 'vx-root');
      row.appendChild(slot);
      card.appendChild(row);
      const param = `gesture-${index}-${field.key}`;
      UI.DialSlider.mount(slot, {
        param, label: field.label, ariaLabel: `${field.label} (gesture ${index + 1})`,
        value, min: field.min, max: field.max, step: field.step,
        fmt: field.step >= 1 ? 'deg' : undefined, mode: dialMode, defaultValue,
        onChange: (v) => onLive(v),
        onCommit: (v) => onCommit(v),
      });
      // The DialSlider row prints the label beside the slider; keep the panel's .control-label class on it.
      const lbl = slot.querySelector('.vx-field-lbl');
      if (lbl && !lbl.querySelector('.control-label')) lbl.innerHTML = `<span class="control-label">${esc(field.label)}</span>`;
      return row;
    }
    row.innerHTML = `<div class="flex items-center gap-2 mb-1"><label class="control-label mb-0">${esc(field.label)}</label></div>`;
    card.appendChild(row);
    const precision = (String(field.step).split('.')[1] || '').length;
    UI.Slider(row, {
      value, min: field.min, max: field.max, step: field.step, precision,
      ariaLabel: `${field.label} (gesture ${index + 1})`,
      defaultValue,
      format: (v) => `${Number(v).toFixed(precision)}${unit}`,
      parse: (text) => parseFloat(String(text).replace(unit, '')),
      onChange: (v) => onLive(v),
      onCommit: (v) => onCommit(v),
    });
    return row;
  };

  // hooks: { commit() rebuilds the panel after structural edits, live(preview) regenerates in place,
  // pushHistory() snapshots for undo }.
  W2GenC.mountMarblingGestures = (target, layer, hooks) => {
    const M = Vectura.MarblingMath;
    const cfg = Vectura.GEN_C_CONFIG && Vectura.GEN_C_CONFIG.marbling;
    if (!M || !cfg) return null;
    const params = layer.params;
    if (!Array.isArray(params.gestures)) params.gestures = [];
    const list = params.gestures;
    const setList = (next) => {
      hooks.pushHistory();
      params.gestures = next;
      hooks.commit();
    };

    const root = mk('div', 'w2gc-gestures mb-4');
    root.setAttribute('data-w2gc', 'marbling-gestures');
    root.appendChild(mk('div', 'control-section-hint', `${list.length} of ${cfg.maxGestures} gestures, replayed in order.`));

    if (!list.length) root.appendChild(mk('div', 'control-section-hint', 'No gestures yet. Add a drop to put ink on the tray.'));

    list.forEach((op, index) => {
      const spec = cfg.gestures[op.type];
      if (!spec) return;
      const card = mk('div', 'w2gc-card vx-root');
      card.setAttribute('data-gesture-index', String(index));
      const bar = mk('div', 'w2gc-card-head');
      bar.appendChild(mk('span', 'w2gc-card-title', `${index + 1}. ${spec.label}`));
      const btns = mk('div', 'w2gc-card-actions');
      const addBtn = (act, icon, aria, onClick, disabled, danger) => {
        const b = mk('button', `vx-icon-btn w2gc-btn${danger ? ' vx-icon-danger' : ''}`);
        b.type = 'button';
        b.innerHTML = icon;
        b.title = aria;
        b.setAttribute('aria-label', aria);
        b.setAttribute('data-gesture-act', act);
        if (disabled) b.disabled = true;
        b.onclick = onClick;
        btns.appendChild(b);
      };
      addBtn('up', ICONS.up(), `Move gesture ${index + 1} up`, () => setList(M.moveGesture(list, index, -1)), index === 0);
      addBtn('down', ICONS.down(), `Move gesture ${index + 1} down`, () => setList(M.moveGesture(list, index, 1)), index === list.length - 1);
      addBtn('delete', ICONS.del(), `Delete gesture ${index + 1}`, () => setList(M.removeAt(list, index)), false, true);
      bar.appendChild(btns);
      card.appendChild(bar);

      spec.fields.forEach((field) => {
        // One history entry per drag or edit session: the first live step (or a bare commit) pushes it.
        let pushed = false;
        const write = (v) => {
          if (!Number.isFinite(v)) return false;
          op[field.key] = clampTo(roundTo(v, field.step), field.min, field.max);
          return true;
        };
        mountField(card, index, field, op[field.key] ?? spec.defaults[field.key], spec.defaults[field.key], {
          onLive: (v) => {
            if (!pushed) { hooks.pushHistory(); pushed = true; }
            if (write(v)) hooks.live(true);
          },
          onCommit: (v) => {
            if (!pushed) hooks.pushHistory();
            pushed = false;
            if (write(v)) hooks.live(false);
          },
        });
      });
      root.appendChild(card);
    });

    const addRow = mk('div', 'w2gc-add mb-2');
    addRow.innerHTML = '<div class="flex items-center gap-2 mb-1"><label class="control-label mb-0">Add Gesture</label></div>';
    const actions = mk('div', 'w2gc-add-row');
    const select = document.createElement('select');
    select.className = `w2gc-type ${SELECT_CLS}`;
    select.setAttribute('data-w2gc', 'gesture-type');
    select.setAttribute('aria-label', 'Gesture type');
    cfg.gestureOrder.forEach((type) => {
      const o = document.createElement('option');
      o.value = type;
      o.textContent = cfg.gestures[type].label;
      select.appendChild(o);
    });
    const hint = mk('div', 'control-section-hint mt-1', cfg.gestures[select.value].hint);
    select.onchange = () => { hint.textContent = cfg.gestures[select.value].hint; };
    const add = mk('button', `${ACTION_CLS} w2gc-action`, 'Add');
    add.type = 'button';
    add.setAttribute('data-w2gc', 'add-gesture');
    add.setAttribute('aria-label', 'Add gesture');
    add.disabled = list.length >= cfg.maxGestures;
    add.onclick = () => setList(M.addGesture(list, select.value));
    actions.appendChild(select);
    actions.appendChild(add);
    addRow.appendChild(actions);
    addRow.appendChild(hint);
    root.appendChild(addRow);

    const undo = mk('button', `${ACTION_CLS} w2gc-action w-full`, 'Undo Last Gesture');
    undo.type = 'button';
    undo.setAttribute('data-w2gc', 'undo-gesture');
    undo.disabled = !list.length;
    undo.onclick = () => setList(M.undoLast(list));
    root.appendChild(undo);

    target.appendChild(root);
    return root;
  };
})();
