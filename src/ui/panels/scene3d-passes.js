/**
 * Scene3D "Passes" section: the ordered pass stack of a 3D Scene (Vectura.Scene3D.Passes).
 *
 *   Vectura.UI.Scene3DPasses.mount(host, ctx) -> { render, destroy }
 *     ctx = { layer, ui, pushHist(), store(), regen() }
 *
 * Every edit is one undo step and writes `layer.params.passes` (additive; a scene never edited keeps no key). The first edit
 * of a legacy scene writes the equivalent default stack first, so nothing changes until a control is used. Pen, order, eye and
 * visibility edits re-assemble the cached families: they never recompute the scene.
 */
(function registerScene3DPassesPanel() {
  'use strict';

  const Vectura = (window.Vectura = window.Vectura || {});
  const UI = (Vectura.UI = Vectura.UI || {});

  const BAND_OPTIONS = [
    { value: '0', label: 'Dark tones' },
    { value: '1', label: 'Mid tones' },
    { value: '2', label: 'Light tones' },
  ];

  const icon = (name) => {
    const fn = Vectura.Icons && Vectura.Icons.layer && Vectura.Icons.layer[name];
    return typeof fn === 'function' ? fn() : '';
  };

  const mount = (host, ctx) => {
    const { layer, pushHist, store, regen } = ctx;
    const Passes = () => Vectura.Scene3D && Vectura.Scene3D.Passes;
    let comps = [];
    let destroyed = false;

    const pens = () => (Vectura.SETTINGS && Array.isArray(Vectura.SETTINGS.pens)) ? Vectura.SETTINGS.pens : [];
    const params = () => layer.params || (layer.params = {});
    const clone = (v) => Vectura.Utils.clone(v);
    const resolved = () => Passes().resolve(params(), layer._sceneAssembled);
    const destroyComps = () => { comps.forEach((c) => { try { c.destroy && c.destroy(); } catch (_) { /* */ } }); comps = []; };

    // One undo step per edit; the first edit of a legacy scene starts from its equivalent default stack.
    const edit = (mutate) => {
      const P = Passes();
      if (!P) return;
      const list = clone(resolved().passes);
      pushHist();
      mutate(list);
      params().passes = P.normalizePasses(list);
      store();
      regen();
      render();
    };
    const applyPreset = (id) => {
      const P = Passes();
      if (!P) return;
      pushHist();
      const stack = P.presetStack(id, pens());
      if (stack) params().passes = stack; else delete params().passes;
      store();
      regen();
      render();
    };

    const el = (tag, cls, text) => {
      const n = document.createElement(tag);
      if (cls) n.className = cls;
      if (text != null) n.textContent = text;
      return n;
    };
    const field = (parent, label) => {
      const row = el('div', 'vs3-row s3p-field');
      const lbl = el('label', 'vs3-lbl', label);
      row.appendChild(lbl);
      const ctl = el('div', 'vs3-ctl');
      row.appendChild(ctl);
      parent.appendChild(row);
      return ctl;
    };
    const iconBtn = (cls, svg, title, onClick) => {
      const b = el('button', `s3p-btn ${cls}`);
      b.type = 'button';
      b.title = title;
      b.setAttribute('aria-label', title);
      b.innerHTML = svg;
      b.addEventListener('click', (e) => { e.stopPropagation(); onClick(e); });
      return b;
    };

    const moveTo = (list, id, toIndex) => {
      const from = list.findIndex((p) => p.id === id);
      if (from < 0) return;
      const [item] = list.splice(from, 1);
      list.splice(Math.max(0, Math.min(list.length, toIndex)), 0, item);
    };

    const renderRow = (listEl, pass, index, total) => {
      const P = Passes();
      const card = el('div', `s3p-pass${pass.enabled ? '' : ' is-off'}`);
      card.dataset.passId = pass.id;
      card.dataset.family = pass.family;

      const head = el('div', 's3p-head');
      const grip = el('button', 's3p-btn s3p-grip');
      grip.type = 'button';
      grip.innerHTML = icon('grip');
      grip.title = 'Drag to reorder (or use the arrow keys)';
      grip.setAttribute('aria-label', `Reorder ${pass.name}`);
      // Pointer reorder (mouse, pen and touch) through the shared helper; arrow keys below.
      if (UI.PointerReorder) {
        UI.PointerReorder.bind(grip, {
          container: listEl,
          itemSelector: '.s3p-pass',
          dragEl: card,
          indicatorClass: 'layer-drop-indicator',
          onCommit: (newIndex) => edit((list) => moveTo(list, pass.id, newIndex)),
        });
      }
      grip.addEventListener('keydown', (e) => {
        if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return;
        e.preventDefault();
        const to = index + (e.key === 'ArrowUp' ? -1 : 1);
        if (to < 0 || to >= total) return;
        edit((list) => moveTo(list, pass.id, to));
        const again = host.querySelector(`[data-pass-id="${pass.id}"] .s3p-grip`);
        if (again) again.focus();
      });
      head.appendChild(grip);

      head.appendChild(iconBtn(`s3p-eye${pass.enabled ? ' is-on' : ''}`, icon(pass.enabled ? 'eye' : 'eyeOff'),
        pass.enabled ? 'Bypass this pass' : 'Use this pass', () => edit((list) => { const t = list.find((p) => p.id === pass.id); if (t) t.enabled = !t.enabled; })));
      head.lastChild.setAttribute('aria-pressed', String(pass.enabled));

      const name = el('input', 'vs3-name-input s3p-name');
      name.type = 'text';
      name.value = pass.name;
      name.maxLength = 40;
      name.setAttribute('aria-label', 'Pass name');
      name.addEventListener('change', () => edit((list) => { const t = list.find((p) => p.id === pass.id); if (t) t.name = name.value.trim() || P.familyLabel(t.family); }));
      head.appendChild(name);

      head.appendChild(iconBtn('s3p-dup', icon('dup'), 'Duplicate pass', () => edit((list) => {
        if (list.length >= P.MAX_PASSES) return;
        const at = list.findIndex((p) => p.id === pass.id);
        const copy = { ...clone(list[at]), id: undefined, name: `${list[at].name} copy` };
        list.splice(at + 1, 0, P.newPass(copy.family, copy));
      })));
      head.appendChild(iconBtn('s3p-del', icon('trash'), 'Delete pass', () => edit((list) => {
        const at = list.findIndex((p) => p.id === pass.id);
        if (at >= 0) list.splice(at, 1);
      })));
      card.appendChild(head);

      const body = el('div', 's3p-body');
      const patch = (fn) => edit((list) => { const t = list.find((p) => p.id === pass.id); if (t) fn(t); });

      comps.push(UI.Select(field(body, 'Lines'), {
        options: P.FAMILIES.map((f) => ({ value: f.id, label: f.label })),
        value: pass.family,
        ariaLabel: `${pass.name} line family`,
        onChange: (v) => patch((t) => {
          if (t.name === P.familyLabel(t.family)) t.name = P.familyLabel(v);
          t.family = v;
        }),
      }));
      comps.push(UI.Select(field(body, 'Pen'), {
        options: [{ value: '', label: 'As drawn' }].concat(pens().map((pn) => ({ value: pn.id, label: pn.name || pn.id }))),
        value: pass.pen || '',
        ariaLabel: `${pass.name} pen`,
        onChange: (v) => patch((t) => { t.pen = v || null; }),
      }));
      comps.push(UI.Select(field(body, 'Tones'), {
        options: P.MASKS.map((m) => ({ value: m.id, label: m.label })),
        value: pass.mask,
        ariaLabel: `${pass.name} tone mask`,
        onChange: (v) => patch((t) => { t.mask = v; if (v === 'band') t.bands = 3; }),
      }));
      if (pass.mask === 'band') {
        comps.push(UI.Select(field(body, 'Band'), {
          options: BAND_OPTIONS,
          value: String(Math.min(pass.band, 2)),
          ariaLabel: `${pass.name} tone band`,
          onChange: (v) => patch((t) => { t.band = Number(v); t.bands = 3; }),
        }));
      }
      /* w2-scene3d: level hatching controls */
      if (pass.family === 'fill') {
        comps.push(UI.Select(field(body, 'Hatch'), {
          options: P.LAYERS.map((m) => ({ value: m.id, label: m.label })),
          value: pass.layer || 'any',
          ariaLabel: `${pass.name} hatch layer`,
          onChange: (v) => patch((t) => { t.layer = v; }),
        }));
      }
      if (pass.mask === 'light' || pass.mask === 'shadow') {
        comps.push(UI.Slider(field(body, 'Cut'), {
          value: pass.threshold, min: 0.05, max: 0.95, step: 0.05,
          defaultValue: P.newPass(pass.family).threshold,
          ariaLabel: `${pass.name} tone cut`,
          onCommit: (v) => patch((t) => { t.threshold = Number(v); }),
        }));
      }
      if (pass.mask !== 'all') {
        comps.push(UI.Select(field(body, 'Shading'), {
          options: [{ value: 'self', label: 'Each surface alone' }, { value: 'occluded', label: 'Objects shade each other' }],
          value: pass.occlusion ? 'occluded' : 'self',
          ariaLabel: `${pass.name} light occlusion`,
          onChange: (v) => patch((t) => { t.occlusion = v === 'occluded'; }),
        }));
      }
      comps.push(UI.Select(field(body, 'Echo'), {
        options: [0, 1, 2, 3, 4].map((n) => ({ value: String(n), label: n === 0 ? 'Off' : `${n} cop${n === 1 ? 'y' : 'ies'}` })),
        value: String(pass.echo || 0),
        ariaLabel: `${pass.name} echo copies`,
        onChange: (v) => patch((t) => { t.echo = Number(v); }),
      }));
      if (pass.echo > 0) {
        comps.push(UI.Slider(field(body, 'Echo gap'), {
          value: pass.echoOffset, min: 0.1, max: 5, step: 0.1, defaultValue: P.newPass(pass.family).echoOffset,
          ariaLabel: `${pass.name} echo gap`,
          onCommit: (v) => patch((t) => { t.echoOffset = Number(v); }),
        }));
        comps.push(UI.Slider(field(body, 'Echo angle'), {
          value: pass.echoAngle, min: -180, max: 180, step: 5, defaultValue: P.newPass(pass.family).echoAngle,
          ariaLabel: `${pass.name} echo angle`,
          onCommit: (v) => patch((t) => { t.echoAngle = Number(v); }),
        }));
      }
      comps.push(UI.Slider(field(body, 'Jitter'), {
        value: pass.jitter, min: 0, max: 2, step: 0.05, defaultValue: 0,
        ariaLabel: `${pass.name} jitter`,
        onCommit: (v) => patch((t) => { t.jitter = Number(v); }),
      }));
      /* end w2-scene3d */
      comps.push(UI.Select(field(body, 'Show'), {
        options: P.VISIBILITIES.map((m) => ({ value: m.id, label: m.label })),
        value: pass.visibility,
        ariaLabel: `${pass.name} visibility`,
        onChange: (v) => patch((t) => { t.visibility = v; }),
      }));
      card.appendChild(body);

      listEl.appendChild(card);
    };

    function render() {
      if (destroyed) return;
      const P = Passes();
      destroyComps();
      host.textContent = '';
      if (!P) { host.appendChild(el('div', 'vs3-note', 'Passes are not available in this build.')); return; }
      const { explicit, passes } = resolved();

      const styleRow = el('div', 'vs3-row s3p-style');
      styleRow.appendChild(el('label', 'vs3-lbl', 'Style'));
      const styleCtl = el('div', 'vs3-ctl');
      styleRow.appendChild(styleCtl);
      host.appendChild(styleRow);
      const match = P.matchPreset(params(), pens());
      const options = P.PRESETS.map((p) => ({ value: p.id, label: p.label }));
      if (match === null) options.push({ value: 'custom', label: 'Custom' });
      comps.push(UI.Select(styleCtl, {
        options,
        value: match === null ? 'custom' : match,
        ariaLabel: 'Pass style',
        onChange: (v) => { if (v !== 'custom') applyPreset(v); },
      }));

      const listEl = el('div', 's3p-list');
      listEl.setAttribute('role', 'list');
      host.appendChild(listEl);
      if (!passes.length) listEl.appendChild(el('div', 'vs3-note', 'No passes: nothing is drawn. Add a pass or pick a style.'));
      passes.forEach((pass, i) => renderRow(listEl, pass, i, passes.length));

      const addRow = el('div', 'vs3-row s3p-add');
      addRow.appendChild(el('label', 'vs3-lbl', 'Add'));
      const addCtl = el('div', 'vs3-ctl');
      addRow.appendChild(addCtl);
      host.appendChild(addRow);
      comps.push(UI.Select(addCtl, {
        options: [{ value: '', label: 'Add pass…' }].concat(P.FAMILIES.map((f) => ({ value: f.id, label: f.label }))),
        value: '',
        ariaLabel: 'Add pass',
        onChange: (v) => {
          if (!v) return;
          edit((list) => { if (list.length < P.MAX_PASSES) list.push(P.newPass(v)); });
        },
      }));

      const note = el('div', 'vs3-note s3p-note');
      note.textContent = explicit
        ? 'Passes draw top to bottom. Pens, order, the eye and tone masks reuse the scene’s lines and never recompute it.'
        : 'This scene draws as saved. Change any pass to start a stack; nothing changes until you do.';
      host.appendChild(note);
    }

    render();
    return {
      render,
      destroy: () => { destroyed = true; destroyComps(); host.textContent = ''; },
    };
  };

  UI.Scene3DPasses = { mount };
})();
