/*
 * Vectura Studio - TypePicker (layer-effects 1C, spec 11.5).
 *
 * The Mirror panel's two-step "Pick a type" screen: a header (step tag, title chip, Cancel) over a grid
 * of illustrated cards, each with a color dot, a name, a one-line description and a CURRENT tag on the
 * type being replaced. Mirror, the effect types and the (about 45) noise types all use it; the grid can
 * be grouped and searchable.
 *
 *   UI.TypePicker.mount(host, {
 *     stepTag?, title, resetNote?, cancelLabel?,
 *     groups: [{ label?, items: [{ id, label, desc?, thumbSvg? | thumbHref?, color?, ink? }] }],  (ink: text color on the CURRENT tag)
 *     current?, searchable?, onPick(id), onCancel()
 *   }) -> { el, header, body, filter(query), destroy() }
 *
 * `host` is the editor section: the header and body are appended to it, replacing its content. A single
 * unlabeled group renders exactly the Mirror markup. mp-* classes stay as modifiers on the generic vx-*.
 */
(() => {
  'use strict';
  const Vectura = (window.Vectura = window.Vectura || {});
  const UI = (Vectura.UI = Vectura.UI || {});

  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const ensureSprite = () => { try { if (UI.MirrorPanel && UI.MirrorPanel.ensureSprite) UI.MirrorPanel.ensureSprite(); } catch (_) {} };

  function cardHtml(it, current) {
    const color = it.color || 'var(--ui-accent)';
    const thumb = it.thumbSvg ? it.thumbSvg : (it.thumbHref ? `<svg><use href="${esc(it.thumbHref)}"/></svg>` : '');
    const isCurrent = current != null && current === it.id;
    const hay = `${it.label || ''} ${it.desc || ''}`.toLowerCase();
    return `<button type="button" class="mp-type-card vx-type-card ${isCurrent ? 'is-current' : ''}" data-pick="${esc(it.id)}" data-vx-hay="${esc(hay)}" style="--vx-card-color: ${esc(color)}; --mp-card-color: ${esc(color)};${it.ink ? ` --vx-card-ink: ${esc(it.ink)};` : ''}">`
      + `<span class="mp-current-marker vx-current-marker">CURRENT</span>`
      + `<div class="mp-type-preview vx-type-preview">${thumb}</div>`
      + `<div class="mp-type-name vx-type-name"><span class="mp-type-dot vx-type-dot"></span>${esc(it.label)}</div>`
      + `<div class="mp-type-tag vx-type-tag">${it.desc ? esc(it.desc) : ''}</div>`
      + `</button>`;
  }

  function gridHtml(groups, current) {
    const gs = (groups || []).filter((g) => g && g.items && g.items.length);
    if (gs.length === 1 && !gs[0].label) {
      return `<div class="mp-picker-grid vx-picker-grid">${gs[0].items.map((i) => cardHtml(i, current)).join('')}</div>`;
    }
    return gs.map((g) => `<div class="vx-picker-group">${g.label ? `<div class="vx-picker-group-label">${esc(g.label)}</div>` : ''}`
      + `<div class="mp-picker-grid vx-picker-grid">${g.items.map((i) => cardHtml(i, current)).join('')}</div></div>`).join('');
  }

  function mount(host, opts = {}) {
    ensureSprite();
    host.innerHTML = '';
    const hdr = document.createElement('div');
    hdr.className = 'mp-editor-hdr vx-editor-hdr is-picker';
    hdr.innerHTML = `<div class="mp-editor-hdr-left vx-editor-hdr-left"><span class="mp-step-tag vx-step-tag">${esc(opts.stepTag || 'Step 1 / 2 — pick a type')}</span>`
      + `<span class="mp-type-chip vx-type-chip"><span class="mp-chip-dot vx-chip-dot"></span>${esc(opts.title || 'Choose a type')}</span></div>`
      + `<button type="button" class="mp-change-cta vx-change-cta is-cancel" data-act="picker-cancel"><svg><use href="#mp-ic-cross"/></svg> ${esc(opts.cancelLabel || 'Cancel')}</button>`;
    hdr.querySelector('[data-act="picker-cancel"]').addEventListener('click', (e) => {
      e.stopPropagation();
      if (opts.onCancel) opts.onCancel();
    });

    const body = document.createElement('div');
    body.className = 'mp-editor-body vx-editor-body';
    const search = opts.searchable
      ? `<input type="search" class="vx-picker-search" placeholder="Search types" aria-label="Search types" data-vx-picker-search />`
      : '';
    body.innerHTML = `<div class="mp-picker-wrap vx-picker-wrap">${opts.resetNote ? `<div class="mp-picker-prompt vx-picker-prompt">${esc(opts.resetNote)}</div>` : ''}`
      + `${search}<div class="vx-picker-grids">${gridHtml(opts.groups, opts.current)}</div>`
      + `${opts.searchable ? '<div class="vx-picker-empty" hidden>No matching types</div>' : ''}</div>`;
    // A lone unlabeled grid keeps the Mirror DOM: unwrap the helper div.
    const grids = body.querySelector('.vx-picker-grids');
    while (grids.firstChild) grids.parentNode.insertBefore(grids.firstChild, grids);
    grids.remove();

    const filter = (q) => {
      const needle = String(q || '').trim().toLowerCase();
      let shown = 0;
      body.querySelectorAll('.vx-type-card').forEach((c) => {
        const hit = !needle || (c.dataset.vxHay || '').includes(needle);
        c.hidden = !hit;
        if (hit) shown += 1;
      });
      body.querySelectorAll('.vx-picker-group').forEach((g) => {
        g.hidden = !g.querySelector('.vx-type-card:not([hidden])');
      });
      const empty = body.querySelector('.vx-picker-empty');
      if (empty) empty.hidden = shown > 0;
      return shown;
    };
    const input = body.querySelector('[data-vx-picker-search]');
    if (input) {
      input.addEventListener('input', () => filter(input.value));
      input.addEventListener('keydown', (e) => { if (e.key === 'Escape' && input.value) { e.stopPropagation(); input.value = ''; filter(''); } });
    }
    body.querySelectorAll('[data-pick]').forEach((el) => {
      el.addEventListener('click', () => { if (opts.onPick) opts.onPick(el.dataset.pick); });
    });

    host.appendChild(hdr);
    host.appendChild(body);
    return { el: host, header: hdr, body, filter, destroy() { host.innerHTML = ''; } };
  }

  UI.TypePicker = { mount, cardHtml, gridHtml };
})();
