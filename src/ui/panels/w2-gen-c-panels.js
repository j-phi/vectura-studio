/* w2-gen-c: Marbling gesture list editor (add, edit numbers, reorder, delete, undo last). */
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
  const BTN = 'border border-vectura-border px-2 hover:bg-vectura-border text-vectura-accent transition-colors';

  // hooks: { commit() rebuilds the panel after structural edits, live() regenerates in place,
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
    const head = mk('div', 'text-[10px] text-vectura-muted mb-2', `${list.length} of ${cfg.maxGestures} gestures, replayed in order.`);
    root.appendChild(head);

    if (!list.length) root.appendChild(mk('div', 'control-section-hint', 'No gestures yet. Add a drop to put ink on the tray.'));

    list.forEach((op, index) => {
      const spec = cfg.gestures[op.type];
      if (!spec) return;
      const card = mk('div', 'w2gc-card border border-vectura-border mb-2 p-2');
      card.setAttribute('data-gesture-index', String(index));
      const bar = mk('div', 'flex items-center justify-between mb-1');
      bar.appendChild(mk('span', 'text-xs text-vectura-accent', `${index + 1}. ${spec.label}`));
      const btns = mk('div', 'flex gap-1');
      const addBtn = (label, aria, onClick, disabled) => {
        const b = mk('button', `${BTN} w2gc-btn text-xs`, label);
        b.type = 'button';
        b.setAttribute('aria-label', aria);
        b.style.minWidth = '28px';
        b.style.minHeight = '28px';
        if (disabled) { b.disabled = true; b.style.opacity = '0.4'; }
        b.onclick = onClick;
        btns.appendChild(b);
      };
      addBtn('↑', `Move gesture ${index + 1} up`, () => setList(M.moveGesture(list, index, -1)), index === 0);
      addBtn('↓', `Move gesture ${index + 1} down`, () => setList(M.moveGesture(list, index, 1)), index === list.length - 1);
      addBtn('×', `Delete gesture ${index + 1}`, () => setList(M.removeAt(list, index)));
      bar.appendChild(btns);
      card.appendChild(bar);

      const grid = mk('div', 'grid grid-cols-2 gap-x-2 gap-y-1');
      spec.fields.forEach((field) => {
        const cell = mk('label', 'flex flex-col text-[10px] text-vectura-muted');
        cell.appendChild(mk('span', '', field.unit ? `${field.label} (${field.unit})` : field.label));
        const input = document.createElement('input');
        input.type = 'number';
        input.min = String(field.min);
        input.max = String(field.max);
        input.step = String(field.step);
        input.value = String(op[field.key] ?? spec.defaults[field.key]);
        input.setAttribute('data-field', field.key);
        input.className = 'bg-vectura-bg border border-vectura-border p-1 text-xs text-vectura-text focus:outline-none focus:border-vectura-accent';
        input.style.minHeight = '28px';
        let pushed = false;
        input.addEventListener('focus', () => { pushed = false; });
        input.addEventListener('input', () => {
          const v = Number(input.value);
          if (!Number.isFinite(v)) return;
          if (!pushed) { hooks.pushHistory(); pushed = true; }
          op[field.key] = Math.max(field.min, Math.min(field.max, v));
          hooks.live();
        });
        cell.appendChild(input);
        grid.appendChild(cell);
      });
      card.appendChild(grid);
      root.appendChild(card);
    });

    const actions = mk('div', 'flex items-center gap-2 mt-2');
    const select = document.createElement('select');
    select.className = 'flex-1 bg-vectura-bg border border-vectura-border p-1 text-xs focus:outline-none focus:border-vectura-accent';
    select.setAttribute('data-w2gc', 'gesture-type');
    select.style.minHeight = '30px';
    cfg.gestureOrder.forEach((type) => {
      const o = document.createElement('option');
      o.value = type;
      o.textContent = cfg.gestures[type].label;
      select.appendChild(o);
    });
    const hint = mk('div', 'text-[10px] text-vectura-muted mt-1', cfg.gestures[select.value].hint);
    select.onchange = () => { hint.textContent = cfg.gestures[select.value].hint; };
    const add = mk('button', `${BTN} text-xs`, 'Add Gesture');
    add.type = 'button';
    add.setAttribute('data-w2gc', 'add-gesture');
    add.style.minHeight = '30px';
    add.disabled = list.length >= cfg.maxGestures;
    add.onclick = () => setList(M.addGesture(list, select.value));
    actions.appendChild(select);
    actions.appendChild(add);
    root.appendChild(actions);
    root.appendChild(hint);

    const undo = mk('button', `${BTN} w-full text-xs mt-2`, 'Undo Last Gesture');
    undo.type = 'button';
    undo.setAttribute('data-w2gc', 'undo-gesture');
    undo.style.minHeight = '30px';
    undo.disabled = !list.length;
    if (!list.length) undo.style.opacity = '0.4';
    undo.onclick = () => setList(M.undoLast(list));
    root.appendChild(undo);

    target.appendChild(root);
    return root;
  };
})();
