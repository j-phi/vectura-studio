/*
 * Vectura Studio - StackRow (layer-effects 1C, spec 10.2 and 11.5).
 *
 * The Mirror panel's stack: a compact row per item with drag grip, thumbnail, category dot, name,
 * one-line summary, eye, lock and trash; a selected row takes its category color for its border; an
 * "Add" button closes the stack. Extracted from mirror-panel.js so the Effects tab, the nested
 * Mirror axes and the Noise layers all use the same rows. The legacy mp-* classes stay as modifiers
 * on top of the generic vx-* classes (both resolve to the same CSS), so Mirror renders unchanged.
 *
 *   UI.StackRow.html({ id, name, summary, color, catIcon?, thumbHref? | thumbSvg?, enabled, locked,
 *                      selected, draggable?, keyscope?, index?, total?, menu?, idAttr?, noun?, labels? })
 *   UI.StackRow.stackHtml({ id?, label, count, badgeHtml?, rowsHtml, addLabel, addActive? })
 *   UI.StackRow.bind(root, { onSelect, onToggle, onLock, onDelete, onMenu, onReorder, onAdd })
 *   UI.FxCategories -> { distort|noise|shape|clip|mirror|extra: { id, label, color, icon() } }
 *
 * `color` is any CSS color (a category token or a type hue). It feeds --vx-row-color (and the legacy
 * --mp-row-color) on the row. With `keyscope` a row is focusable and carries data-fx-keyscope so the
 * global shortcuts (nudge, delete) never see its keys: Enter selects, Space toggles the eye, the
 * arrows move focus between rows.
 *
 * onReorder(id, newIndex): newIndex is the target index in the list with the moved item removed.
 */
(() => {
  'use strict';
  const Vectura = (window.Vectura = window.Vectura || {});
  const UI = (Vectura.UI = Vectura.UI || {});

  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

  /* ---------- category palette (tokens live in tokens.css and every skin file) ---------- */
  const CAT_LABELS = { distort: 'Distort', shape: 'Shape', clip: 'Clip', mirror: 'Mirror', noise: 'Noise', extra: 'Other' };
  const FxCategories = {};
  Object.keys(CAT_LABELS).forEach((id) => {
    FxCategories[id] = {
      id,
      label: CAT_LABELS[id],
      color: `var(--fx-cat-${id})`,
      icon: () => (Vectura.Icons && Vectura.Icons.fxCategory && Vectura.Icons.fxCategory[id] ? Vectura.Icons.fxCategory[id]() : ''),
    };
  });
  UI.FxCategories = FxCategories;

  // The row glyphs (eye, lock, trash, plus) are <use> references into the Mirror panel's SVG sprite.
  const ensureSprite = () => { try { if (UI.MirrorPanel && UI.MirrorPanel.ensureSprite) UI.MirrorPanel.ensureSprite(); } catch (_) {} };

  const L = (o, k, d) => (o && o[k]) || d;

  function html(o = {}) {
    ensureSprite();
    const noun = o.noun || 'mirror';
    const on = o.enabled !== false;
    const locked = !!o.locked;
    const lb = o.labels || {};
    const color = o.color || 'var(--ui-accent)';
    const coarse = !!(typeof window !== 'undefined' && window.matchMedia && window.matchMedia('(pointer: coarse)').matches);
    const drag = o.draggable === false ? 'false' : (coarse ? 'false' : 'true');
    const thumb = o.thumbSvg ? o.thumbSvg : (o.thumbHref ? `<svg><use href="${esc(o.thumbHref)}"/></svg>` : '');
    const idAttr = o.idAttr ? ` ${o.idAttr}="${esc(o.id)}"` : '';
    const keyscope = o.keyscope ? ' tabindex="0" data-fx-keyscope' : '';
    const pos = o.total != null ? ` data-vx-index="${o.index}" data-vx-total="${o.total}"` : '';
    const cls = 'mp-row vx-row noise-card' + (o.selected ? ' is-selected' + (o.markSelected ? ' mp-selected' : '') : '') + (on ? '' : ' is-disabled');
    const cat = o.catIcon ? `<span class="vx-row-cat" aria-hidden="true">${o.catIcon}</span>` : '';
    const menu = o.menu
      ? `<button type="button" class="mp-icon-btn vx-icon-btn" data-act="menu" title="More" aria-label="${esc(L(lb, 'menu', `More ${noun} actions`))}" aria-haspopup="menu">${(Vectura.Icons && Vectura.Icons.layer && Vectura.Icons.layer.more) ? Vectura.Icons.layer.more() : ''}</button>`
      : '';
    return `<div class="${cls}" style="--vx-row-color: ${esc(color)}; --mp-row-color: ${esc(color)};"${idAttr} data-vx-id="${esc(o.id)}"${pos} draggable="${drag}"${keyscope}>`
      + `<button class="mp-row-grip vx-row-grip" type="button" aria-label="${esc(L(lb, 'reorder', `Reorder ${noun}`))}"><span class="dot"></span><span class="dot"></span><span class="dot"></span><span class="dot"></span><span class="dot"></span><span class="dot"></span></button>`
      + `<button class="mp-row-thumb vx-row-thumb" type="button" aria-label="${esc(L(lb, 'select', `Select ${noun}`))}" tabindex="-1">${thumb}</button>`
      + `<div class="mp-row-meta vx-row-meta"><div class="mp-row-name vx-row-name"><span class="mp-row-dot vx-row-dot"></span>${cat}<span class="mp-row-name-text vx-row-name-text">${esc(o.name)}</span></div><div class="mp-row-summary vx-row-summary">${esc(o.summary)}</div></div>`
      + `<div class="mp-row-actions vx-row-actions">`
      + `<button type="button" class="mp-icon-btn vx-icon-btn ${on ? 'active' : ''}" data-act="toggle" title="${on ? 'Hide' : 'Show'}" aria-label="${esc(on ? L(lb, 'disable', `Disable ${noun}`) : L(lb, 'enable', `Enable ${noun}`))}" aria-pressed="${on}"><svg><use href="#${on ? 'mp-ic-eye' : 'mp-ic-eye-off'}"/></svg></button>`
      + `<button type="button" class="mp-icon-btn vx-icon-btn ${locked ? 'active' : ''}" data-act="lock" title="${locked ? 'Unlock' : 'Lock'}" aria-label="${esc(locked ? L(lb, 'unlock', `Unlock ${noun}`) : L(lb, 'lock', `Lock ${noun}`))}" aria-pressed="${locked}"><svg><use href="#mp-ic-lock"/></svg></button>`
      + `<button type="button" class="mp-icon-btn mp-icon-danger vx-icon-btn vx-icon-danger" data-act="delete" title="Delete" aria-label="${esc(L(lb, 'delete', `Delete ${noun}`))}"><svg><use href="#mp-ic-trash"/></svg></button>`
      + menu
      + `</div></div>`;
  }

  function stackHtml(o = {}) {
    ensureSprite();
    const idAttr = o.id ? ` id="${esc(o.id)}"` : '';
    const badge = o.badgeHtml ? ` ${o.badgeHtml}` : '';
    return `<section class="mp-stack vx-stack"${idAttr}>`
      + `<div class="mp-stack-hdr vx-stack-hdr"><div class="mp-stack-lbl vx-stack-lbl">${esc(o.label)} <span class="mp-stack-count vx-stack-count">${esc(o.count)}</span>${badge}</div></div>`
      + `<div class="mp-stack-list vx-stack-list">${o.rowsHtml || ''}`
      + `<button type="button" class="mp-stack-add vx-stack-add${o.addActive ? ' is-active' : ''}"><svg><use href="#mp-ic-plus"/></svg> ${esc(o.addLabel || 'Add')}</button>`
      + `</div></section>`;
  }

  function rowsIn(list) {
    return Array.from(list.querySelectorAll('.vx-row'));
  }

  function bind(root, h = {}) {
    const list = root.matches && root.matches('.vx-stack-list') ? root : root.querySelector('.vx-stack-list') || root;
    const idOf = (row) => row.dataset.vxId;
    const orderWithout = (id) => rowsIn(list).map(idOf).filter((x) => x !== id);

    rowsIn(list).forEach((row) => {
      const id = idOf(row);
      const grip = row.querySelector('.vx-row-grip');

      // TUX-044: native row DnD stays for a desktop mouse; under coarse input the grip reorders by
      // pointer events instead.
      row.addEventListener('pointerdown', (e) => {
        if (e.pointerType !== 'mouse') row.setAttribute('draggable', 'false');
      });
      if (grip && UI.PointerReorder) {
        UI.PointerReorder.bind(grip, {
          container: list,
          itemSelector: '.vx-row',
          dragEl: row,
          indicatorClass: 'mp-drop-indicator',
          onCommit: (newIndex) => { if (h.onReorder) h.onReorder(id, newIndex); },
        });
      }
      row.addEventListener('dragstart', (e) => {
        e.dataTransfer.effectAllowed = 'move';
        e.dataTransfer.setData('text/plain', id);
        row.classList.add('mp-row--dragging');
      });
      row.addEventListener('dragend', () => {
        row.classList.remove('mp-row--dragging');
        list.querySelectorAll('.mp-drop-indicator').forEach((el) => el.remove());
      });
      row.addEventListener('dragover', (e) => {
        e.preventDefault();
        e.dataTransfer.dropEffect = 'move';
        const rect = row.getBoundingClientRect();
        const before = (e.clientY - rect.top) < rect.height / 2;
        list.querySelectorAll('.mp-drop-indicator').forEach((el) => el.remove());
        const ind = document.createElement('div');
        ind.className = 'mp-drop-indicator';
        list.insertBefore(ind, before ? row : row.nextSibling);
      });
      row.addEventListener('drop', (e) => {
        e.preventDefault();
        const sourceId = e.dataTransfer.getData('text/plain');
        if (!sourceId || sourceId === id) return;
        const rect = row.getBoundingClientRect();
        const before = (e.clientY - rect.top) < rect.height / 2;
        const order = orderWithout(sourceId);
        const target = order.indexOf(id) + (before ? 0 : 1);
        if (h.onReorder) h.onReorder(sourceId, target);
      });

      row.addEventListener('click', (e) => {
        if (e.target.closest('.vx-row-grip')) return;
        const act = e.target.closest('[data-act]');
        if (act && row.contains(act)) {
          e.stopPropagation();
          const a = act.dataset.act;
          if (a === 'toggle' && h.onToggle) h.onToggle(id, row);
          else if (a === 'lock' && h.onLock) h.onLock(id, row);
          else if (a === 'delete' && h.onDelete) h.onDelete(id, row);
          else if (a === 'menu' && h.onMenu) h.onMenu(id, act, row);
          return;
        }
        if (h.onSelect) h.onSelect(id, row);
      });

      if (row.hasAttribute('data-fx-keyscope')) {
        row.addEventListener('keydown', (e) => {
          if (e.target !== row) return;
          if (e.key === 'Enter') {
            e.preventDefault(); e.stopPropagation();
            if (h.onSelect) h.onSelect(id, row);
          } else if (e.key === ' ' || e.key === 'Spacebar') {
            e.preventDefault(); e.stopPropagation();
            if (h.onToggle) h.onToggle(id, row);
          } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
            e.preventDefault(); e.stopPropagation();
            const rows = rowsIn(list);
            const next = rows[rows.indexOf(row) + (e.key === 'ArrowDown' ? 1 : -1)];
            if (next) next.focus();
          } else if (e.key === 'Delete' || e.key === 'Backspace') {
            // Never reach the canvas delete handler; deleting is the trash button's job.
            e.stopPropagation();
          }
        });
      }
    });

    const add = list.querySelector('.vx-stack-add');
    if (add) add.addEventListener('click', (e) => { if (h.onAdd) h.onAdd(e); });
    return { list, destroy() {} };
  }

  UI.StackRow = { html, stackHtml, bind, FxCategories };
})();
