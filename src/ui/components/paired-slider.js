/*
 * Vectura Studio - PairedSlider (layer-effects 1C, spec 11.5).
 *
 * The Mirror panel's two-column "label + slider + value box" layout, extracted so every effect editor
 * uses the same pairing for related values (start/end, X/Y, threshold/feather). It is also the one
 * place that turns a slider host into a live UI.Slider, so DialSlider and the Mirror panel share it.
 *
 *   UI.PairedSlider.fieldHtml(def)               one label + slider host group
 *   UI.PairedSlider.pairHtml({ left, right })    two groups in a row (right may be null: empty cell)
 *   UI.PairedSlider.hydrate(root, opts)          mount a UI.Slider in every [data-vx-slider] host
 *   UI.PairedSlider.mount(host, { left, right, onChange, onCommit })
 *
 * SliderDef: { param, label, min, max, step?, fmt?: 'deg'|'pct'|'scale', value?, defaultValue?,
 *              locked?, labelHtml? }
 *
 * History contract (same as the Mirror panel's): onChange(param, value, { first }) fires on every
 * input, `first` is true on the first change of a gesture so the caller can push history BEFORE it
 * assigns the value, exactly once per gesture. onCommit(param) closes the gesture (release, chip
 * commit, double-click reset).
 *
 * Classes: the Mirror look is carried by the legacy mp-* classes, which stay as modifiers on top of
 * the generic vx-* classes. Both resolve to the same CSS (components.css, selector aliases).
 */
(() => {
  'use strict';
  const Vectura = (window.Vectura = window.Vectura || {});
  const UI = (Vectura.UI = Vectura.UI || {});

  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

  // Unit-suffixed chip renderers for UI.Slider's format/parse hooks. parseFloat ignores the trailing
  // unit glyph, so one parser covers all three.
  const CHIP_FMT = {
    deg:   { format: (v) => `${Math.round(v)}°`, parse: (t) => parseFloat(t) },
    pct:   { format: (v) => `${Math.round(v)}%`, parse: (t) => parseFloat(t) },
    scale: { format: (v) => `${Number(v).toFixed(2)}×`, parse: (t) => parseFloat(t) },
  };

  // A fractional step shows its decimals (137.5°, not 138°): the integer renderers above would round the
  // chip text, and a focus + Enter/Tab commit parses that text back. Integer steps keep the whole-number chip.
  const UNIT = { deg: '°', pct: '%' };
  function chipFmtFor(name, step) {
    const base = CHIP_FMT[name];
    if (!base || !UNIT[name] || !Number.isFinite(step) || step <= 0 || Number.isInteger(step)) return base || null;
    const dec = Math.min(6, (String(step).split('.')[1] || '').length);
    return { format: (v) => `${Number(Number(v).toFixed(dec))}${UNIT[name]}`, parse: base.parse };
  }

  function hostHtml(def) {
    const p = esc(def.param);
    const step = def.step != null ? ` data-step="${def.step}"` : '';
    const fmt = def.fmt ? ` data-fmt="${def.fmt}"` : '';
    const locked = def.locked ? ' data-locked="1"' : '';
    const label = def.label ? ` data-label="${esc(def.label)}"` : '';
    return `<div class="mp-sld-host vx-sld-host" data-mp-slider="${p}" data-vx-slider="${p}" data-min="${def.min}" data-max="${def.max}"${step}${fmt}${locked}${label}></div>`;
  }

  function fieldHtml(def) {
    return `<div class="mp-ctrl-grp vx-field"><div class="mp-ctrl-lbl vx-field-lbl">${def.labelHtml != null ? def.labelHtml : esc(def.label)}</div>${hostHtml(def)}</div>`;
  }

  function pairHtml({ left, right } = {}) {
    return `<div class="mp-ctrl-row-2 vx-paired">${left ? fieldHtml(left) : '<div class="mp-ctrl-grp vx-field"></div>'}${right ? fieldHtml(right) : '<div class="mp-ctrl-grp vx-field"></div>'}</div>`;
  }

  // Mount one UI.Slider into a host element. Returns the UI.Slider instance (or null when UI.Slider
  // is not loaded). Reads min/max/step/fmt/locked/label from the host's data attributes.
  function mountSlider(host, cfg = {}) {
    if (typeof UI.Slider !== 'function') return null;
    const param = host.dataset.vxSlider || host.dataset.mpSlider;
    const min = parseFloat(host.dataset.min);
    const max = parseFloat(host.dataset.max);
    const step = host.dataset.step != null ? parseFloat(host.dataset.step) : 1;
    const fmt = chipFmtFor(host.dataset.fmt, step);
    const isLocked = host.dataset.locked === '1';
    const cur = Number(cfg.value);
    const def = cfg.defaultValue;
    let gestureOpen = false;
    const inst = UI.Slider(host, {
      value: Number.isFinite(cur) ? cur : (def != null ? def : min),
      min, max, step,
      ariaLabel: host.dataset.label || param,
      // TUX-038: the row's label is the touch reset target (long-press).
      labelEl: host.closest('.vx-field, .mp-ctrl-grp')?.querySelector('.vx-field-lbl, .mp-ctrl-lbl') || undefined,
      defaultValue: def != null ? def : undefined,
      format: fmt ? fmt.format : undefined,
      parse: fmt ? fmt.parse : undefined,
      onChange: (v) => {
        const first = !gestureOpen;
        gestureOpen = true;
        if (cfg.onChange) cfg.onChange(param, v, { first });
      },
      onCommit: (v) => {
        gestureOpen = false;
        if (cfg.onCommit) cfg.onCommit(param, v);
      },
    });
    // Annotate the inner range input so DialSlider (and tests) can target it per param, and honor
    // locks by disabling both the range and its chip.
    const rangeEl = inst.el.querySelector('input[type=range]');
    if (rangeEl) {
      rangeEl.dataset.param = param;
      if (isLocked) rangeEl.disabled = true;
    }
    if (isLocked) {
      const chip = inst.el.querySelector('.slider-val');
      if (chip) chip.disabled = true;
    }
    return inst;
  }

  // opts: { value(param) | values{}, defaults(param) | defaults{}, onChange, onCommit }
  function hydrate(root, opts = {}) {
    const pick = (src, param) => (typeof src === 'function' ? src(param) : (src ? src[param] : undefined));
    const instances = {};
    root.querySelectorAll('[data-vx-slider]').forEach((host) => {
      const param = host.dataset.vxSlider;
      const inst = mountSlider(host, {
        value: pick(opts.value != null ? opts.value : opts.values, param),
        defaultValue: pick(opts.defaults, param),
        onChange: (p, v, info) => { if (opts.onChange) opts.onChange(p, v, info); },
        onCommit: (p, v) => { if (opts.onCommit) opts.onCommit(p, v); },
      });
      if (inst) instances[param] = inst;
    });
    return instances;
  }

  function mount(host, opts = {}) {
    const defs = [opts.left, opts.right].filter(Boolean);
    host.innerHTML = pairHtml(opts);
    const byParam = Object.fromEntries(defs.map((d) => [d.param, d]));
    const instances = hydrate(host, {
      value: (p) => byParam[p]?.value,
      defaults: (p) => (byParam[p]?.defaultValue != null ? byParam[p].defaultValue : undefined),
      onChange: opts.onChange,
      onCommit: opts.onCommit,
    });
    return {
      el: host.firstElementChild,
      instances,
      setValue(param, v) { instances[param]?.setValue?.(v); },
      destroy() { Object.values(instances).forEach((i) => i.destroy && i.destroy()); host.innerHTML = ''; },
    };
  }

  UI.PairedSlider = { CHIP_FMT, chipFmtFor, hostHtml, fieldHtml, pairHtml, mountSlider, hydrate, mount };
})();
