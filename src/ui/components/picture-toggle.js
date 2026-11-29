/*
 * Vectura Studio - PictureToggle (layer-effects 1C, spec 11.5).
 *
 * 2-4 option toggle whose options carry a small explanatory drawing, like Mirror's Outer/Inner and
 * Clip to arc/Free. Use it only where a drawing explains the difference; otherwise use the plain
 * segmented control (UI.SegCtrl). Options without a drawing render as the text-only variant.
 *
 *   UI.PictureToggle.html({ param, value, options:[{ value, label, svg? | href? }], variant? })
 *   UI.PictureToggle.bind(root, onChange)     onChange(param, value, rawString, button)
 *
 * variant: 'side' (default; two tiles, drawing left and name right), 'mode' (three tiles, drawing over
 * the name) or 'text' (no drawing). `svg` is a ready <svg> string, `href` a sprite id ("#mp-side-inner").
 * The tiles are <button aria-pressed> with data-set / data-val, which is what the Mirror panel and its
 * tests key off. The 'true' and 'false' strings are parsed to booleans for the callback.
 */
(() => {
  'use strict';
  const Vectura = (window.Vectura = window.Vectura || {});
  const UI = (Vectura.UI = Vectura.UI || {});

  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

  const VARIANTS = {
    side: { row: 'mp-side-row', tile: 'mp-side-tile', name: 'mp-st-name' },
    mode: { row: 'mp-mode-row', tile: 'mp-mode-tile', name: 'mp-mt-name' },
    text: { row: 'mp-side-row mp-side-row--text', tile: 'mp-side-tile mp-side-tile--text', name: 'mp-st-name' },
  };

  function html({ param, value, options = [], variant } = {}) {
    const v = VARIANTS[variant] || (options.every((o) => !o.svg && !o.href) ? VARIANTS.text : VARIANTS.side);
    const tiles = options.map((o) => {
      const active = String(o.value) === String(value);
      const art = o.svg ? o.svg : (o.href ? `<svg><use href="${esc(o.href)}"/></svg>` : '');
      const name = `<div class="${v.name}">${esc(o.label)}</div>`;
      return `<button type="button" class="${v.tile} vx-pic-tile${active ? ' active' : ''}" aria-pressed="${active}" data-set="${esc(param)}" data-val="${esc(o.value)}">${art}${name}</button>`;
    }).join('');
    return `<div class="${v.row} vx-pic-row">${tiles}</div>`;
  }

  const parse = (raw) => (raw === 'true' ? true : raw === 'false' ? false : raw);

  // Wires every [data-set] button under root. The handler stops propagation (rows and headers above
  // may be clickable) and leaves rendering to the caller.
  function bind(root, onChange) {
    root.querySelectorAll('[data-set]').forEach((el) => {
      el.addEventListener('click', (e) => {
        e.stopPropagation();
        if (el.disabled) return;
        if (onChange) onChange(el.dataset.set, parse(el.dataset.val), el.dataset.val, el);
      });
    });
  }

  function mount(host, opts = {}) {
    host.innerHTML = html(opts);
    bind(host, (param, value) => {
      host.querySelectorAll('[data-set]').forEach((b) => {
        const on = b.dataset.val === String(value);
        b.classList.toggle('active', on);
        b.setAttribute('aria-pressed', String(on));
      });
      if (opts.onChange) opts.onChange(value, param);
    });
    return { el: host.firstElementChild, destroy() { host.innerHTML = ''; } };
  }

  UI.PictureToggle = { html, bind, mount };
})();
