/**
 * Gradient paper controls (Paper panel) - Vectura.UI.PaperGradientPanel.   (w3-ink-b)
 *
 *   install(panelHost, app)   adds a "Gradient" block to the Paper panel body:
 *                             Flat / Linear / Radial, presets, stop colours,
 *                             Add stop, Reverse and the "Edit on sheet" toggle
 *
 * Data: src/config/paper-gradients.js. Model: src/core/paper.js. Editor: src/render/paper-gradient-editor.js.
 * Preview only: exports never contain the gradient.
 */
(() => {
  const G = (typeof window !== 'undefined' ? window : globalThis);
  const Vectura = G.Vectura = G.Vectura || {};
  const UI = Vectura.UI = Vectura.UI || {};

  const cfg = () => Vectura.PAPER_GRADIENTS || { LIMITS: {}, PRESETS: [], UI: {} };
  const ui = () => cfg().UI || {};
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const Ed = () => Vectura.PaperGradientEditor;
  const toast = (message) => {
    const T = UI.overlays && UI.overlays.Toast;
    if (T && typeof T.show === 'function') { try { T.show({ message, variant: 'info' }); } catch (_e) { /* best-effort */ } }
  };

  const html = () => {
    const S = ui();
    const presets = cfg().PRESETS.map((p) => `<option value="${esc(p.id)}">${esc(p.name)}</option>`).join('');
    return `<div class="paper-gradient" id="paper-gradient-block">
      <div class="paper-row">
        <span class="paper-row-label">${esc(S.SECTION || 'Gradient')}</span>
        <div class="paper-gradient-modes" role="radiogroup" aria-label="${esc(S.SECTION || 'Gradient')}">
          <button type="button" class="paper-action-btn" data-grad-kind="flat" role="radio">${esc(S.NONE || 'Flat')}</button>
          <button type="button" class="paper-action-btn" data-grad-kind="linear" role="radio">${esc(S.LINEAR || 'Linear')}</button>
          <button type="button" class="paper-action-btn" data-grad-kind="radial" role="radio">${esc(S.RADIAL || 'Radial')}</button>
        </div>
      </div>
      <div class="paper-row">
        <label class="paper-row-label" for="paper-gradient-preset">${esc(S.PRESET || 'Preset')}</label>
        <select id="paper-gradient-preset" class="paper-gradient-preset"><option value="">${esc(S.PRESET_NONE || '')}</option>${presets}</select>
      </div>
      <div class="paper-gradient-stops" id="paper-gradient-stops" hidden></div>
      <div class="paper-gradient-actions" id="paper-gradient-actions" hidden>
        <button type="button" class="paper-action-btn" id="btn-paper-gradient-add">${esc(S.ADD_STOP || 'Add stop')}</button>
        <button type="button" class="paper-action-btn" id="btn-paper-gradient-reverse">${esc(S.REVERSE || 'Reverse')}</button>
        <button type="button" class="paper-action-btn" id="btn-paper-gradient-edit" aria-pressed="false" title="${esc(S.EDIT_ON_SHEET_TITLE || '')}">${esc(S.EDIT_ON_SHEET || 'Edit on sheet')}</button>
      </div>
      <p class="paper-attribution paper-gradient-note">${esc(S.PREVIEW_NOTE || '')}</p>
    </div>`;
  };

  const install = (host, app) => {
    if (!host || !host.querySelector || host.querySelector('#paper-gradient-block')) return null;
    const anchor = host.querySelector('.paper-custom-bar');
    const wrap = host.ownerDocument.createElement('div');
    wrap.innerHTML = html();
    const block = wrap.firstElementChild;
    if (anchor && anchor.parentNode) anchor.parentNode.insertBefore(block, anchor.nextSibling);
    else host.appendChild(block);
    const E = Ed();
    if (E) E.setEditing(app, false); // remembers the app for the editor's writes
    const stopsEl = block.querySelector('#paper-gradient-stops');
    const actions = block.querySelector('#paper-gradient-actions');
    const editBtn = block.querySelector('#btn-paper-gradient-edit');
    const curGrad = () => (Vectura.Paper && Vectura.Paper.effective ? Vectura.Paper.effective().gradient || null : null);
    let colorSession = false;
    const put = (g, history = true) => { if (Ed()) Ed().write(g, { history }); };

    const refresh = () => {
      const g = curGrad();
      const kind = g ? g.kind : 'flat';
      block.querySelectorAll('[data-grad-kind]').forEach((b) => {
        const on = b.dataset.gradKind === kind;
        b.classList.toggle('is-active', on);
        b.setAttribute('aria-checked', on ? 'true' : 'false');
      });
      stopsEl.hidden = !g;
      actions.hidden = !g;
      if (!g) {
        if (E && E.isEditing()) { E.setEditing(app, false); }
        editBtn.setAttribute('aria-pressed', 'false');
        editBtn.classList.remove('is-active');
        stopsEl.innerHTML = '';
        return;
      }
      const dragging = stopsEl.querySelector('input[type="color"]:focus');
      if (!dragging) {
        stopsEl.innerHTML = g.stops.map((st, i) => `<div class="paper-gradient-stop" data-stop="${i}">
          <input type="color" value="${esc(st.color)}" aria-label="${esc(ui().STOP_LABEL || 'Stop colour')} ${i + 1}" data-stop-color="${i}" />
          <span class="paper-gradient-stop-pos">${Math.round(st.pos * 100)}%</span>
          <button type="button" class="paper-icon-btn" data-stop-remove="${i}" aria-label="${esc(ui().REMOVE_STOP || 'Remove stop')} ${i + 1}" title="${esc(ui().REMOVE_STOP || 'Remove stop')}">x</button>
        </div>`).join('');
      }
      const on = Boolean(E && E.isEditing());
      editBtn.setAttribute('aria-pressed', on ? 'true' : 'false');
      editBtn.classList.toggle('is-active', on);
    };

    block.querySelectorAll('[data-grad-kind]').forEach((b) => b.addEventListener('click', () => {
      const kind = b.dataset.gradKind;
      const g = curGrad();
      if (kind === 'flat') { if (g) put(null); return; }
      if (g) { put(E.withKind(g, kind)); return; }
      const start = E.fromPreset(kind === 'radial' ? 'warm-vignette' : 'dawn');
      put(E.withKind(start, kind));
    }));
    block.querySelector('#paper-gradient-preset').addEventListener('change', (e) => {
      const g = E.fromPreset(e.target.value);
      if (g) put(g);
      e.target.value = '';
    });
    stopsEl.addEventListener('input', (e) => {
      const i = e.target && e.target.dataset ? e.target.dataset.stopColor : undefined;
      const g = curGrad();
      if (i === undefined || !g) return;
      put(E.setStopColor(g, Number(i), e.target.value), !colorSession); // one undo step per colour pick
      colorSession = true;
    });
    stopsEl.addEventListener('change', (e) => {
      colorSession = false;
      if (e.target && e.target.dataset && e.target.dataset.stopColor !== undefined) refresh();
    });
    stopsEl.addEventListener('click', (e) => {
      const btn = e.target && e.target.closest ? e.target.closest('[data-stop-remove]') : null;
      const g = curGrad();
      if (!btn || !g) return;
      const next = E.removeStop(g, Number(btn.dataset.stopRemove));
      if (next) put(next); else toast(ui().MIN_STOPS_MESSAGE || '');
    });
    block.querySelector('#btn-paper-gradient-add').addEventListener('click', () => {
      const g = curGrad();
      if (!g) return;
      // Insert at the widest gap.
      let best = { gap: -1, pos: 0.5 };
      for (let i = 1; i < g.stops.length; i += 1) {
        const gap = g.stops[i].pos - g.stops[i - 1].pos;
        if (gap > best.gap) best = { gap, pos: (g.stops[i].pos + g.stops[i - 1].pos) / 2 };
      }
      const next = E.addStopAt(g, best.pos);
      if (next) put(next); else toast(ui().MAX_STOPS_MESSAGE || '');
    });
    block.querySelector('#btn-paper-gradient-reverse').addEventListener('click', () => {
      const g = curGrad();
      if (g) put(E.reverse(g));
    });
    editBtn.addEventListener('click', () => {
      E.setEditing(app, !E.isEditing());
      refresh();
    });
    if (typeof G.addEventListener === 'function') G.addEventListener('vectura:paper-change', refresh);
    refresh();
    return block;
  };

  UI.PaperGradientPanel = { install };
})();
