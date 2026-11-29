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
 *     groups: [{ label?, items: [{ id, label, desc?, keywords?, thumbSvg? | thumbHref?, color?, ink? }] }],  (ink: text color on the CURRENT tag)
 *     current?, searchable?, onPick(id), onCancel()
 *   }) -> { el, header, body, filter(query), focusInitial(preferSearch), destroy() }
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

  function cardHtml(it, current, groupLabel) {
    const color = it.color || 'var(--ui-accent)';
    const thumb = it.thumbSvg ? it.thumbSvg : (it.thumbHref ? `<svg><use href="${esc(it.thumbHref)}"/></svg>` : '');
    const isCurrent = current != null && current === it.id;
    // The search haystack also holds the id, the group name and any extra keywords, so "pattern" finds the
    // Pattern group and "fbm" finds Fractal.
    const hay = `${it.label || ''} ${it.desc || ''} ${it.id || ''} ${groupLabel || ''} ${it.keywords || ''}`.toLowerCase();
    return `<button type="button" class="mp-type-card vx-type-card ${isCurrent ? 'is-current' : ''}"${isCurrent ? ' aria-current="true"' : ''} data-pick="${esc(it.id)}" data-vx-hay="${esc(hay)}" style="--vx-card-color: ${esc(color)}; --mp-card-color: ${esc(color)};${it.ink ? ` --vx-card-ink: ${esc(it.ink)};` : ''}">`
      + `<span class="mp-current-marker vx-current-marker">CURRENT</span>`
      + `<div class="mp-type-preview vx-type-preview">${thumb}</div>`
      + `<div class="mp-type-name vx-type-name"><span class="mp-type-dot vx-type-dot"></span>${esc(it.label)}</div>`
      + `<div class="mp-type-tag vx-type-tag">${it.desc ? esc(it.desc) : ''}</div>`
      + `</button>`;
  }

  function gridHtml(groups, current) {
    const gs = (groups || []).filter((g) => g && g.items && g.items.length);
    if (gs.length === 1 && !gs[0].label) {
      return `<div class="mp-picker-grid vx-picker-grid">${gs[0].items.map((i) => cardHtml(i, current, '')).join('')}</div>`;
    }
    return gs.map((g) => `<div class="vx-picker-group">${g.label ? `<div class="vx-picker-group-label">${esc(g.label)}</div>` : ''}`
      + `<div class="mp-picker-grid vx-picker-grid">${g.items.map((i) => cardHtml(i, current, g.label)).join('')}</div></div>`).join('');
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

    // Keyboard: arrows move between the visible cards (Up/Down by grid row, Home/End jump), Enter/Space pick
    // (native button), Escape cancels. Tab still walks every card; the arrows are the fast path.
    const visibleCards = () => Array.from(body.querySelectorAll('.vx-type-card')).filter((c) => !c.hidden);
    const moveFocus = (from, key) => {
      const cards = visibleCards();
      const i = cards.indexOf(from);
      if (i < 0 || !cards.length) return null;
      if (key === 'Home') return cards[0];
      if (key === 'End') return cards[cards.length - 1];
      if (key === 'ArrowRight') return cards[Math.min(cards.length - 1, i + 1)];
      if (key === 'ArrowLeft') return cards[Math.max(0, i - 1)];
      const r = from.getBoundingClientRect();
      const cx = r.left + r.width / 2;
      const down = key === 'ArrowDown';
      let best = null;
      let bestScore = Infinity;
      cards.forEach((c) => {
        if (c === from) return;
        const b = c.getBoundingClientRect();
        const dy = down ? b.top - r.top : r.top - b.top;
        if (dy < r.height / 2) return; // not on a later/earlier row
        const score = dy * 1000 + Math.abs(b.left + b.width / 2 - cx);
        if (score < bestScore) { bestScore = score; best = c; }
      });
      return best;
    };
    body.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        if (e.defaultPrevented) return;
        e.preventDefault(); e.stopPropagation();
        if (opts.onCancel) opts.onCancel();
        return;
      }
      const card = e.target && e.target.closest ? e.target.closest('.vx-type-card') : null;
      if (card && ['ArrowRight', 'ArrowLeft', 'ArrowUp', 'ArrowDown', 'Home', 'End'].includes(e.key)) {
        const next = moveFocus(card, e.key);
        e.preventDefault();
        if (next) next.focus();
      } else if (!card && e.target === input && e.key === 'ArrowDown') {
        const first = visibleCards()[0];
        if (first) { e.preventDefault(); first.focus(); }
      }
    });

    host.appendChild(hdr);
    host.appendChild(body);
    const focusInitial = (preferSearch) => {
      const cur = body.querySelector('.vx-type-card.is-current');
      const target = (preferSearch && input) ? input : (cur || visibleCards()[0] || input);
      if (target) { try { target.focus({ preventScroll: false }); } catch (_) {} }
      if (cur && cur.scrollIntoView) { try { cur.scrollIntoView({ block: 'nearest' }); } catch (_) {} }
    };
    return { el: host, header: hdr, body, filter, focusInitial, destroy() { host.innerHTML = ''; } };
  }

  UI.TypePicker = { mount, cardHtml, gridHtml };
})();
