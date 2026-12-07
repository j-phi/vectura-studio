/*
 * Vectura Studio - FalloffBlock (layer-effects 1C, spec 11.4).
 *
 * The shared Falloff editor: a list of falloff cards (they multiply), each with a mode, a side or
 * range, Amount, Threshold, Feather and Invert, plus "+ Add falloff". Used by the effect envelope and
 * by wavetable's Edge/Vertical Noise Dampening. It edits plain Falloff objects in the shape of
 * src/core/falloff.js (plan 3.1) and emits fresh copies; it never touches layer state itself.
 *
 *   UI.FalloffBlock.mount(host, {
 *     falloffs: Falloff[], modes?: ['edges','vertical','radial','band','noise'], multi?: true,
 *     lockedMode?: 'edges'|..., removable?: boolean, allowInvert?: boolean, addLabel?: string,
 *     onChange(list), onCommit(list)
 *   }) -> { getValue(), setValue(list), destroy() }
 *
 * lockedMode pins every card to one mode (no mode switcher; "+ Add" creates that mode). removable shows
 * the trash button even on a single, non-multi card (wavetable: removing it is "None"). allowInvert:false
 * hides Invert for hosts whose saved shape has no such key. allowRotation:false hides the Rotation dial (the
 * wavetable legacy keys have no rotation, and its axis loop does not read one).
 *
 * Legacy-key adapter (layer-effects 4C): UI.FalloffBlock.legacy maps a wavetable-style param bag onto
 * ONE locked-mode falloff and back, so a host keeps its saved keys (edgeFade*, verticalFade*) unchanged:
 *   legacy.read(kind, params)         -> Falloff[]   (0 or 1 entries; mode 'none' reads as empty)
 *   legacy.write(kind, list, params)  -> partial params (only that kind's four keys)
 *   legacy.mount(host, { kind, getParams, onWrite(partial, { commit }) }) -> block handle
 *
 * onChange fires on every edit (slider drags included); onCommit when a gesture ends or a discrete
 * edit (mode, side, invert, add, remove) lands, so the caller pushes ONE history entry per commit.
 * Structure edits re-render the block; slider drags patch in place. Vectura.Falloff.create is used
 * for new falloffs when the core module is loaded, else a local default of the same shape.
 */
(() => {
  'use strict';
  const Vectura = (window.Vectura = window.Vectura || {});
  const UI = (Vectura.UI = Vectura.UI || {});

  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

  // Short captions for the one-line mode row; the full name stays in title / aria-label.
  const MODE_SHORT = { edges: 'Edges', vertical: 'Vert.', radial: 'Radial', band: 'Band', noise: 'Noise' };
  const mdraw = (inner) => `<svg viewBox="0 0 28 16" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${inner}</svg>`;
  const MODE_ICONS = {
    edges: mdraw('<rect x="2" y="2" width="24" height="12" rx="1.5" opacity=".45"/><path d="M2 2v12M26 2v12" stroke-width="2.4"/><path d="M5 8h18" stroke-dasharray="1.5 2" opacity=".7"/>'),
    vertical: mdraw('<rect x="2" y="2" width="24" height="12" rx="1.5" opacity=".45"/><path d="M2 2h24M2 14h24" stroke-width="2.4"/><path d="M14 4v8" stroke-dasharray="1.5 2" opacity=".7"/>'),
    radial: mdraw('<circle cx="14" cy="8" r="2"/><circle cx="14" cy="8" r="4.6" opacity=".7"/><circle cx="14" cy="8" r="7.2" opacity=".4"/>'),
    band: mdraw('<rect x="2" y="2" width="24" height="12" rx="1.5" opacity=".45"/><rect x="9" y="2" width="10" height="12" fill="currentColor" fill-opacity=".3"/>'),
    noise: mdraw('<path d="M2 11c2-6 3 3 5-2s3 4 5-1 3 5 5-2 3 2 5-1 2 1 4-1"/><path d="M2 5h24" stroke-dasharray="2 2" opacity=".5"/>'),
  };
  const MODE_LABELS = { edges: 'Edges', vertical: 'Vertical', radial: 'Radial', band: 'Center band', noise: 'Noise threshold' };
  const SIDES = {
    edges: [{ value: 'left', label: 'Left' }, { value: 'right', label: 'Right' }, { value: 'both', label: 'Both' }],
    vertical: [{ value: 'top', label: 'Top' }, { value: 'bottom', label: 'Bottom' }, { value: 'both', label: 'Both' }],
  };
  const RANGE_LABELS = { radial: ['From', 'To'] };
  // Band runs across the width (x) or the height (y) of the layer.
  const AXES = [{ value: 'x', label: 'Left to right' }, { value: 'y', label: 'Top to bottom' }];
  // Noise scale is stored as a per-mm frequency (0.02); the slider shows it x 1000.
  const NOISE_SCALE_UI = 1000;
  // Rotation (degrees, clockwise) applies to every mode but radial (a circle about the anchor); the
  // control is the Mirror panel's angle control (UI.DialSlider), so it looks and snaps the same.
  const rotatableMode = (mode) => {
    const core = Vectura.Falloff;
    return core && typeof core.isRotatable === 'function' ? core.isRotatable(mode) : ['edges', 'vertical', 'band', 'noise'].includes(mode);
  };
  const DEFAULT_MODES = ['edges', 'vertical', 'radial', 'band', 'noise'];

  let seq = 0;
  const newId = () => `fo_${Date.now().toString(36)}${(seq++).toString(36)}${Math.floor(Math.random() * 1296).toString(36)}`;

  function createFalloff(mode) {
    const core = Vectura.Falloff;
    if (core && typeof core.create === 'function') {
      try { const f = core.create(mode); if (f) return f.id ? f : { ...f, id: newId() }; } catch (_) {}
    }
    const f = { id: newId(), mode, amount: 100, threshold: mode === 'noise' ? 50 : 0, feather: 0, invert: false, noise: null };
    if (mode === 'edges') { f.side = 'both'; }
    else if (mode === 'vertical') { f.side = 'both'; }
    else if (mode === 'radial') { f.from = 0; f.to = 100; }
    else if (mode === 'band') { f.axis = 'x'; }
    else if (mode === 'noise') { f.scale = 0.02; f.seed = 0; }
    return f;
  }

  // Info button for a falloff control. o.infoKeys maps a control (side, amount, feather, threshold) to a
  // param-info key; hosts that pass no keys (effects) render no buttons.
  const infoBtn = (o, control) => {
    const key = o.infoKeys && o.infoKeys[control];
    return key ? `<button type="button" class="info-btn" data-info="${esc(key)}">i</button>` : '';
  };

  const clone = (list) => list.map((f) => ({ ...f, noise: f.noise ? window.Vectura.Utils.clone(f.noise) : f.noise }));

  function cardHtml(f, o, index) {
    const modes = o.modes;
    const modeSeg = (!o.lockedMode && modes.length > 1)
      ? `<div class="vx-fo-modes vx-fo-modes--pics" role="group" aria-label="Falloff mode">${modes.map((m) => `<button type="button" class="vx-fo-mode${f.mode === m ? ' active' : ''}" data-fo-mode="${m}" aria-pressed="${f.mode === m}" aria-label="${esc(MODE_LABELS[m] || m)}" title="${esc(MODE_LABELS[m] || m)}">${MODE_ICONS[m] || ''}<span class="vx-fo-mode-lbl">${esc(MODE_SHORT[m] || MODE_LABELS[m] || m)}</span></button>`).join('')}</div>`
      : `<div class="vx-fo-title">${esc(MODE_LABELS[f.mode] || f.mode)}</div>`;
    const remove = `<button type="button" class="vx-icon-btn vx-icon-danger vx-fo-remove" data-fo-remove aria-label="Remove falloff ${index + 1}" title="Remove"><svg><use href="#mp-ic-trash"/></svg></button>`;
    const P = UI.PairedSlider;
    const sides = SIDES[f.mode]
      ? `<div class="vx-fo-side-row">${UI.PictureToggle.html({ param: 'side', value: f.side || 'both', options: SIDES[f.mode], variant: 'text' })}${infoBtn(o, 'side')}</div>`
      : (f.mode === 'band'
        ? UI.PictureToggle.html({ param: 'axis', value: f.axis === 'y' ? 'y' : 'x', options: AXES, variant: 'text' })
        : '');
    const rl = RANGE_LABELS[f.mode];
    const range = rl
      ? P.pairHtml({ left: { param: 'from', label: rl[0], min: 0, max: 100, fmt: 'pct' }, right: { param: 'to', label: rl[1], min: 0, max: 100, fmt: 'pct' } })
      : '';
    // Feather pairs with Amount; Threshold gets its own row.
    const amount = P.pairHtml({ left: { param: 'amount', label: 'Amount', labelHtml: `Amount${infoBtn(o, 'amount')}`, min: 0, max: 100, fmt: 'pct' }, right: { param: 'feather', label: 'Feather', labelHtml: `Feather${infoBtn(o, 'feather')}`, min: 0, max: 100, fmt: 'pct' } });
    const feather = P.fieldHtml({ param: 'threshold', label: 'Threshold', labelHtml: `Threshold${infoBtn(o, 'threshold')}`, min: 0, max: 100, fmt: 'pct' });
    const noiseCtl = f.mode === 'noise'
      ? P.pairHtml({ left: { param: 'scale', label: 'Scale', min: 1, max: 200, step: 1 }, right: { param: 'seed', label: 'Seed', min: 0, max: 9999, step: 1 } })
      : '';
    const rotation = (o.allowRotation !== false && rotatableMode(f.mode) && UI.DialSlider)
      ? `<div class="vx-fo-rotation">${UI.DialSlider.html({ param: 'rotation', label: 'Rotation', value: Number(f.rotation) || 0, min: 0, max: 360, step: 1, fmt: 'deg' })}</div>`
      : '';
    const invert = o.allowInvert === false ? '' : `<div class="vx-fo-invert fx-switch-row"><span class="fx-switch-lbl">Invert</span><span class="vx-fo-invert-host" data-fo-invert-host></span></div>`;
    return `<div class="vx-fo-card" data-fo-id="${esc(f.id)}"><div class="vx-fo-head">${modeSeg}${o.multi || o.removable || index > 0 ? remove : ''}</div>${sides}${rotation}${range}${noiseCtl}${amount}${feather}${invert}</div>`;
  }

  // Threshold and Feather shape how an Amount fades; at Amount 0 the falloff does nothing, so the
  // two are disabled (dimmed, not hidden: the layout stays put and their values survive).
  function syncInert(card, f) {
    if (!card) return;
    const off = !(Number(f.amount) > 0);
    card.classList.toggle('vx-fo-amount-zero', off);
    ['threshold', 'feather'].forEach((param) => {
      const field = card.querySelector(`[data-vx-slider="${param}"]`);
      const grp = field && field.closest('.vx-field, .mp-ctrl-grp');
      if (!grp) return;
      grp.classList.toggle('vx-fo-inert', off);
      grp.setAttribute('aria-disabled', off ? 'true' : 'false');
      grp.querySelectorAll('input, button').forEach((el) => { el.disabled = off; });
    });
  }

  function mount(host, opts = {}) {
    const o = {
      modes: (opts.modes && opts.modes.length ? opts.modes : DEFAULT_MODES).slice(),
      multi: opts.multi !== false,
      lockedMode: opts.lockedMode || null,
      removable: opts.removable === true,
      allowInvert: opts.allowInvert !== false,
      allowRotation: opts.allowRotation !== false,
      addLabel: opts.addLabel || 'Add falloff',
      infoKeys: opts.infoKeys || null,
    };
    let list = clone(Array.isArray(opts.falloffs) ? opts.falloffs : []);
    const emit = (commit) => {
      const v = clone(list);
      if (opts.onChange) opts.onChange(v);
      if (commit && opts.onCommit) opts.onCommit(v);
    };

    let cardSliders = {};
    let cardSwitches = {};
    function render() {
      cardSliders = {};
      cardSwitches = {};
      const cards = list.map((f, i) => cardHtml(f, o, i)).join('');
      const addHtml = (o.multi || list.length === 0)
        ? `<button type="button" class="vx-stack-add vx-fo-add" data-fo-add><svg><use href="#mp-ic-plus"/></svg> ${esc(o.addLabel)}</button>`
        : '';
      host.innerHTML = `<div class="vx-falloff vx-root">${cards}${addHtml}</div>`;
      try { if (UI.MirrorPanel && UI.MirrorPanel.ensureSprite) UI.MirrorPanel.ensureSprite(); } catch (_) {}

      host.querySelectorAll('.vx-fo-card').forEach((card) => {
        const f = list.find((x) => x.id === card.dataset.foId);
        if (!f) return;
        cardSliders[f.id] = UI.PairedSlider.hydrate(card, {
          value: (p) => {
            if (p === 'scale') return Math.round((f.scale != null ? f.scale : 0.02) * NOISE_SCALE_UI);
            return f[p] != null ? f[p] : (p === 'to' ? 100 : 0);
          },
          defaults: (p) => ({ amount: 100, threshold: f.mode === 'noise' ? 50 : 0, feather: 0, from: 0, to: 100, scale: 20, seed: 0, rotation: 0 }[p]),
          onChange: (p, v) => {
            f[p] = p === 'scale' ? Math.max(0.0001, v / NOISE_SCALE_UI) : v;
            if (p === 'amount') syncInert(card, f);
            if (p === 'rotation' && UI.DialSlider) UI.DialSlider.sync(card, 'rotation', v);
            emit(false);
          },
          onCommit: () => emit(true),
        });
        syncInert(card, f);
        if (UI.DialSlider && card.querySelector('.mp-dial')) UI.DialSlider.bind(card, { defaultFor: () => 0 });
        UI.PictureToggle.bind(card, (param, value) => { f[param] = value; emit(true); render(); });
        card.querySelectorAll('[data-fo-mode]').forEach((b) => b.addEventListener('click', () => {
          const mode = b.dataset.foMode;
          if (mode === f.mode) return;
          const fresh = createFalloff(mode);
          // Amount, feather and invert carry across modes; a noise threshold is its own thing (a carried 0 would switch it off).
          Object.assign(fresh, { id: f.id, amount: f.amount, feather: f.feather, invert: f.invert });
          if (mode !== 'noise' && f.mode !== 'noise') fresh.threshold = f.threshold;
          if (rotatableMode(mode) && Number(f.rotation)) fresh.rotation = f.rotation;
          list[list.indexOf(f)] = fresh;
          emit(true);
          render();
        }));
        const invHost = card.querySelector('[data-fo-invert-host]');
        if (invHost && typeof UI.SwToggle === 'function') {
          const sw = UI.SwToggle(invHost, { checked: !!f.invert, ariaLabel: 'Invert', onChange: (on) => { f.invert = on; emit(true); } });
          const box = sw.el.querySelector('input');
          if (box) box.setAttribute('data-fo-invert', '');
          cardSwitches[f.id] = sw;
        }
        const rm = card.querySelector('[data-fo-remove]');
        if (rm) rm.addEventListener('click', () => { list = list.filter((x) => x !== f); emit(true); render(); });
      });
      const add = host.querySelector('[data-fo-add]');
      if (add) add.addEventListener('click', () => {
        list.push(createFalloff(o.lockedMode || o.modes[0]));
        emit(true);
        render();
      });
    }
    render();
    return {
      getValue: () => clone(list),
      setValue(next) { list = clone(next || []); render(); },
      // Follow the model without rebuilding: same cards (ids + modes) just move their sliders.
      update(next) {
        const n = clone(next || []);
        const same = n.length === list.length && n.every((f, i) => f.id === list[i].id && f.mode === list[i].mode);
        if (!same) { list = n; render(); return; }
        n.forEach((f, i) => {
          Object.assign(list[i], f);
          const inst = cardSliders[f.id] || {};
          Object.keys(inst).forEach((p) => {
            const v = p === 'scale' ? Math.round((f.scale != null ? f.scale : 0.02) * NOISE_SCALE_UI) : (f[p] != null ? f[p] : (p === 'to' ? 100 : 0));
            if (inst[p].setValue) inst[p].setValue(v, { silent: true });
            if (p === 'rotation' && UI.DialSlider) UI.DialSlider.sync(host.querySelector(`.vx-fo-card[data-fo-id="${f.id}"]`) || host, 'rotation', v);
          });
          if (cardSwitches[f.id]) cardSwitches[f.id].setChecked(!!f.invert, { silent: true });
          syncInert(host.querySelector(`.vx-fo-card[data-fo-id="${f.id}"]`), list[i]);
        });
      },
      destroy() { host.innerHTML = ''; },
    };
  }

  // Legacy-key adapter. KEYS names the four saved params per kind; the numbers are UI percents on both sides.
  const KEYS = {
    edges: { amount: 'edgeFade', threshold: 'edgeFadeThreshold', feather: 'edgeFadeFeather', side: 'edgeFadeMode', mode: 'edges' },
    vertical: { amount: 'verticalFade', threshold: 'verticalFadeThreshold', feather: 'verticalFadeFeather', side: 'verticalFadeMode', mode: 'vertical' },
  };
  const legacy = {
    KEYS,
    read(kind, params) {
      const core = Vectura.Falloff;
      const f = core && core.fromWavetableParams ? core.fromWavetableParams(params || {})[kind] : null;
      return f ? [{ ...f, id: `legacy_${kind}` }] : [];
    },
    // Only this kind's four keys. An empty list is mode 'none': the amount/threshold/feather numbers stay
    // untouched (the legacy Mode select never cleared them either), so switching back restores them.
    write(kind, list, params) {
      const core = Vectura.Falloff;
      const k = KEYS[kind];
      const f = (list || []).find((x) => x && x.mode === kind) || null;
      if (!f) return { [k.side]: 'none' };
      const all = core.toWavetableParams([f]);
      return { [k.amount]: all[k.amount], [k.threshold]: all[k.threshold], [k.feather]: all[k.feather], [k.side]: all[k.side] };
    },
    mount(host, opts = {}) {
      const kind = opts.kind;
      const k = KEYS[kind];
      const infoKeys = opts.infoType
        ? { amount: `${opts.infoType}.${k.amount}`, threshold: `${opts.infoType}.${k.threshold}`, feather: `${opts.infoType}.${k.feather}`, side: `${opts.infoType}.${k.side}` }
        : null;
      const emit = (list, commit) => { if (opts.onWrite) opts.onWrite(legacy.write(kind, list, opts.getParams && opts.getParams()), { commit }); };
      return mount(host, {
        falloffs: legacy.read(kind, opts.getParams ? opts.getParams() : {}),
        lockedMode: kind, infoKeys, multi: false, removable: true, allowInvert: false, allowRotation: false,
        addLabel: opts.addLabel || (kind === 'edges' ? 'Add edge falloff' : 'Add vertical falloff'),
        onChange: (list) => emit(list, false),
        onCommit: (list) => emit(list, true),
      });
    },
  };

  UI.FalloffBlock = { mount, createFalloff, MODE_LABELS, legacy };
})();
