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
 *     lockedMode?: 'edges'|..., onChange(list), onCommit(list)
 *   }) -> { getValue(), setValue(list), destroy() }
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

  const clone = (list) => list.map((f) => ({ ...f, noise: f.noise ? JSON.parse(JSON.stringify(f.noise)) : f.noise }));

  function cardHtml(f, o, index) {
    const modes = o.modes;
    const modeSeg = (!o.lockedMode && modes.length > 1)
      ? `<div class="vx-fo-modes" role="group" aria-label="Falloff mode">${modes.map((m) => `<button type="button" class="vx-fo-mode${f.mode === m ? ' active' : ''}" data-fo-mode="${m}" aria-pressed="${f.mode === m}">${esc(MODE_LABELS[m] || m)}</button>`).join('')}</div>`
      : `<div class="vx-fo-title">${esc(MODE_LABELS[f.mode] || f.mode)}</div>`;
    const remove = `<button type="button" class="vx-icon-btn vx-icon-danger vx-fo-remove" data-fo-remove aria-label="Remove falloff ${index + 1}" title="Remove"><svg><use href="#mp-ic-trash"/></svg></button>`;
    const P = UI.PairedSlider;
    const sides = SIDES[f.mode]
      ? UI.PictureToggle.html({ param: 'side', value: f.side || 'both', options: SIDES[f.mode], variant: 'text' })
      : (f.mode === 'band'
        ? UI.PictureToggle.html({ param: 'axis', value: f.axis === 'y' ? 'y' : 'x', options: AXES, variant: 'text' })
        : '');
    const rl = RANGE_LABELS[f.mode];
    const range = rl
      ? P.pairHtml({ left: { param: 'from', label: rl[0], min: 0, max: 100, fmt: 'pct' }, right: { param: 'to', label: rl[1], min: 0, max: 100, fmt: 'pct' } })
      : '';
    const amount = P.pairHtml({ left: { param: 'amount', label: 'Amount', min: 0, max: 100, fmt: 'pct' }, right: { param: 'threshold', label: 'Threshold', min: 0, max: 100, fmt: 'pct' } });
    const feather = P.pairHtml({ left: { param: 'feather', label: 'Feather', min: 0, max: 100, fmt: 'pct' }, right: null });
    const noiseCtl = f.mode === 'noise'
      ? P.pairHtml({ left: { param: 'scale', label: 'Scale', min: 1, max: 200, step: 1 }, right: { param: 'seed', label: 'Seed', min: 0, max: 9999, step: 1 } })
      : '';
    const invert = `<label class="vx-fo-invert"><input type="checkbox" data-fo-invert${f.invert ? ' checked' : ''}> Invert</label>`;
    return `<div class="vx-fo-card" data-fo-id="${esc(f.id)}"><div class="vx-fo-head">${modeSeg}${o.multi || index > 0 ? remove : ''}</div>${sides}${range}${noiseCtl}${amount}${feather}${invert}</div>`;
  }

  function mount(host, opts = {}) {
    const o = {
      modes: (opts.modes && opts.modes.length ? opts.modes : DEFAULT_MODES).slice(),
      multi: opts.multi !== false,
      lockedMode: opts.lockedMode || null,
    };
    let list = clone(Array.isArray(opts.falloffs) ? opts.falloffs : []);
    const emit = (commit) => {
      const v = clone(list);
      if (opts.onChange) opts.onChange(v);
      if (commit && opts.onCommit) opts.onCommit(v);
    };

    function render() {
      const cards = list.map((f, i) => cardHtml(f, o, i)).join('');
      const addHtml = (o.multi || list.length === 0)
        ? `<button type="button" class="vx-stack-add vx-fo-add" data-fo-add><svg><use href="#mp-ic-plus"/></svg> Add falloff</button>`
        : '';
      host.innerHTML = `<div class="vx-falloff vx-root">${cards}${addHtml}</div>`;
      try { if (UI.MirrorPanel && UI.MirrorPanel.ensureSprite) UI.MirrorPanel.ensureSprite(); } catch (_) {}

      host.querySelectorAll('.vx-fo-card').forEach((card) => {
        const f = list.find((x) => x.id === card.dataset.foId);
        if (!f) return;
        UI.PairedSlider.hydrate(card, {
          value: (p) => {
            if (p === 'scale') return Math.round((f.scale != null ? f.scale : 0.02) * NOISE_SCALE_UI);
            return f[p] != null ? f[p] : (p === 'to' ? 100 : 0);
          },
          defaults: (p) => ({ amount: 100, threshold: f.mode === 'noise' ? 50 : 0, feather: 0, from: 0, to: 100, scale: 20, seed: 0 }[p]),
          onChange: (p, v) => { f[p] = p === 'scale' ? Math.max(0.0001, v / NOISE_SCALE_UI) : v; emit(false); },
          onCommit: () => emit(true),
        });
        UI.PictureToggle.bind(card, (param, value) => { f[param] = value; emit(true); render(); });
        card.querySelectorAll('[data-fo-mode]').forEach((b) => b.addEventListener('click', () => {
          const mode = b.dataset.foMode;
          if (mode === f.mode) return;
          const fresh = createFalloff(mode);
          // Amount, feather and invert carry across modes; a noise threshold is its own thing (a carried 0 would switch it off).
          Object.assign(fresh, { id: f.id, amount: f.amount, feather: f.feather, invert: f.invert });
          if (mode !== 'noise' && f.mode !== 'noise') fresh.threshold = f.threshold;
          list[list.indexOf(f)] = fresh;
          emit(true);
          render();
        }));
        const inv = card.querySelector('[data-fo-invert]');
        if (inv) inv.addEventListener('change', () => { f.invert = inv.checked; emit(true); });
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
      destroy() { host.innerHTML = ''; },
    };
  }

  UI.FalloffBlock = { mount, createFalloff, MODE_LABELS };
})();
