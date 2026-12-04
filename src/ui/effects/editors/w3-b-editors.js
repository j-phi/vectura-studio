/*
 * Vectura Studio - Bespoke editors for Follow path and Duplicator (wave 3, effects lane B).
 * Same layout engine and visual language as the other effects. Follow path adds a guide-layer picker (a list of the
 * document's other layers, shown when Guide is Layer) and a status line for budget and guide notes.
 */
(() => {
  'use strict';
  const Vectura = (window.Vectura = window.Vectura || {});
  const UI = (Vectura.UI = Vectura.UI || {});
  UI.W3BEditors = UI.W3BEditors || {};

  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const draw = (inner) => `<svg viewBox="0 0 36 22" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${inner}</svg>`;

  const COPY = {
    followHint: 'Repeat puts copies of the drawing along the guide. Bend wraps the drawing onto it. Move Start and End to use part of the guide.',
    dupHint: 'Each copy is the one before it, moved, turned and scaled by one more step. Pen step cycles the document’s pens. Use Seed to re-roll the random part.',
    guideLayer: 'Guide layer',
    pick: 'Choose a layer…',
    noLayers: 'No other layers to follow.',
  };

  const stroke = (d, extra = '') => `<path d="${d}" ${extra}/>`;
  const DRAWINGS = {
    'followpath.mode.repeat': draw('<circle cx="6" cy="14" r="2.2"/><circle cx="14" cy="9" r="2.2"/><circle cx="22" cy="9" r="2.2"/><circle cx="30" cy="14" r="2.2"/>'),
    'followpath.mode.bend': draw('<path d="M3 17c8-1 12-12 30-12" opacity=".4"/><path d="M3 13c8-1 12-12 30-12M3 21c8-1 12-12 30-12" />'),
    'followpath.guide.line': draw(stroke('M4 11h28')),
    'followpath.guide.arc': draw(stroke('M5 18a13 13 0 0 1 26 0')),
    'followpath.guide.wave': draw(stroke('M3 11c4-8 7-8 10 0s7 8 10 0 7-6 10 0')),
    'followpath.guide.circle': draw('<circle cx="18" cy="11" r="8"/>'),
    'followpath.guide.spiral': draw(stroke('M18 11c1 0 1.5 1 .5 2s-3 1-4-1 0-5 4-5 7 4 6 8-6 6-11 3')),
    'followpath.guide.layer': draw('<rect x="6" y="3" width="24" height="16" rx="2" opacity=".4"/>' + stroke('M9 15c4-9 8 2 12-4s4-3 6-2')),
    'followpath.stretch.fit': draw('<path d="M3 11h30" opacity=".35"/><path d="M3 7h30M3 15h30"/>'),
    'followpath.stretch.keep': draw('<path d="M3 11h30" opacity=".35"/><path d="M3 7h16M3 15h16"/>'),
    'duplicator.pivot.layer': draw('<rect x="12" y="6" width="12" height="10" rx="1.5"/><circle cx="18" cy="11" r="1.6" fill="currentColor"/>'),
    'duplicator.pivot.page': draw('<rect x="3" y="2" width="30" height="18" rx="1.5" opacity=".4"/><rect x="6" y="6" width="9" height="8" rx="1.5"/><circle cx="18" cy="11" r="1.6" fill="currentColor"/>'),
  };

  const LAYOUTS = {
    followpath: [
      { type: 'picture', key: 'mode', variant: 'side' },
      { type: 'picture', key: 'guide', variant: 'mode' },
      { type: 'range', key: 'guideSize' },
      { type: 'pair', keys: ['guideX', 'guideY'] },
      { type: 'range', key: 'count' },
      { type: 'pair', keys: ['start', 'end'] },
      { type: 'switch', key: 'align' },
      { type: 'range', key: 'rotate' },
      { type: 'pair', keys: ['scaleStart', 'scaleEnd'] },
      { type: 'picture', key: 'stretch', variant: 'side' },
      { type: 'range', key: 'offset' },
      { type: 'switch', key: 'flip' },
      { type: 'note', text: COPY.followHint },
    ],
    duplicator: [
      { type: 'seed' },
      { type: 'range', key: 'count' },
      { type: 'pair', keys: ['dx', 'dy'] },
      { type: 'pair', keys: ['rotate', 'scale'] },
      { type: 'picture', key: 'pivot', variant: 'side' },
      { type: 'range', key: 'penStep' },
      { type: 'range', key: 'varMove' },
      { type: 'pair', keys: ['varRotate', 'varScale'] },
      { type: 'switch', key: 'keepOriginal' },
      { type: 'note', text: COPY.dupHint },
    ],
  };

  // Other layers that can be a guide: any leaf layer that is not the owner of this effect.
  const guideCandidates = (ownerId) => {
    const eng = (window.app && window.app.engine) || (Vectura.app && Vectura.app.engine);
    const layers = eng && Array.isArray(eng.layers) ? eng.layers : [];
    return layers.filter((l) => l && !l.isGroup && l.id !== ownerId);
  };

  const followEditor = (base) => ({
    ...base,
    mount(host, ctx) {
      const inner = base.mount(host, ctx);
      const wrap = document.createElement('div');
      wrap.className = 'fx-ctl fx-guide-layer';
      wrap.setAttribute('data-fx-keys', 'guideLayerId');
      wrap.setAttribute('data-fx-kind', 'custom');
      const notice = document.createElement('p');
      notice.className = 'fx-hint fx-dash-notice';
      notice.setAttribute('role', 'status');
      notice.setAttribute('data-fx-follow-notice', '');
      notice.hidden = true;
      // After the Guide picker (second control), before the sliders.
      const guideRow = host.querySelector('[data-fx-keys="guide"]');
      if (guideRow && guideRow.nextSibling) host.insertBefore(wrap, guideRow.nextSibling); else host.appendChild(wrap);
      host.appendChild(notice);

      // Build the picker once and update it in place. Rebuilding it on every host click destroyed the
      // <select> while its dropdown was open, so a layer could never be chosen with the mouse.
      wrap.innerHTML = `<div class="mp-ctrl-lbl vx-field-lbl">${esc(COPY.guideLayer)}</div>`
        + `<select class="fx-guide-select" data-act="guide-layer" aria-label="${esc(COPY.guideLayer)}"></select>`;
      const sel = wrap.querySelector('select');
      sel.onchange = () => ctx.commit((pr) => { pr.guideLayerId = sel.value; }, { gestureKey: `${ctx.ownerId}:${ctx.effectId}:guide` });
      let optSig = null;
      const renderPicker = () => {
        const p = ctx.liveParams();
        wrap.hidden = p.guide !== 'layer';
        const list = guideCandidates(ctx.ownerId);
        const cur = p.guideLayerId || '';
        const sig = JSON.stringify([list.length ? COPY.pick : COPY.noLayers].concat(list.map((l) => [l.id, l.name || l.id])));
        if (sig !== optSig) {
          optSig = sig;
          sel.innerHTML = [`<option value="">${esc(list.length ? COPY.pick : COPY.noLayers)}</option>`]
            .concat(list.map((l) => `<option value="${esc(l.id)}">${esc(l.name || l.id)}</option>`)).join('');
        }
        const want = list.some((l) => l.id === cur) ? cur : '';
        if (sel.value !== want) sel.value = want;
      };
      const showNotice = () => {
        const E = Vectura.Effects;
        const msg = E && typeof E.notice === 'function' ? E.notice(ctx.effectId) : '';
        notice.textContent = msg || '';
        notice.hidden = !msg;
      };
      const later = () => {
        renderPicker();
        showNotice();
        if (typeof requestAnimationFrame === 'function') requestAnimationFrame(() => requestAnimationFrame(() => { renderPicker(); showNotice(); }));
        setTimeout(showNotice, 300);
      };
      const fromPicker = (e) => !!(e && e.target && wrap.contains(e.target));
      host.addEventListener('input', (e) => { if (!fromPicker(e)) later(); });
      host.addEventListener('change', (e) => { if (!fromPicker(e)) later(); else showNotice(); });
      host.addEventListener('click', (e) => { if (!fromPicker(e)) later(); });
      renderPicker();
      showNotice();
      return {
        ...inner,
        unmount() { if (inner && inner.unmount) inner.unmount(); host.innerHTML = ''; },
        syncParams(next) {
          if (inner && inner.syncParams) inner.syncParams(next);
          renderPicker();
          showNotice();
        },
      };
    },
  });

  const dupEditor = (base) => ({
    ...base,
    mount(host, ctx) {
      const inner = base.mount(host, ctx);
      const notice = document.createElement('p');
      notice.className = 'fx-hint fx-dash-notice';
      notice.setAttribute('role', 'status');
      notice.hidden = true;
      host.appendChild(notice);
      const showNotice = () => {
        const E = Vectura.Effects;
        const msg = E && typeof E.notice === 'function' ? E.notice(ctx.effectId) : '';
        notice.textContent = msg || '';
        notice.hidden = !msg;
      };
      const later = () => {
        showNotice();
        if (typeof requestAnimationFrame === 'function') requestAnimationFrame(() => requestAnimationFrame(showNotice));
        setTimeout(showNotice, 300);
      };
      host.addEventListener('input', later);
      host.addEventListener('change', later);
      showNotice();
      return { ...inner, syncParams(next) { if (inner && inner.syncParams) inner.syncParams(next); showNotice(); } };
    },
  });

  const register = () => {
    const ED = UI.EffectEditor;
    const REG = UI.EffectEditors;
    if (!ED || !ED.layoutEditor || !REG || typeof REG.register !== 'function') return;
    Object.keys(DRAWINGS).forEach((k) => { if (ED.DRAWINGS && !ED.DRAWINGS[k]) ED.DRAWINGS[k] = DRAWINGS[k]; });
    REG.register('followpath', followEditor(ED.layoutEditor(LAYOUTS.followpath)));
    REG.register('duplicator', dupEditor(ED.layoutEditor(LAYOUTS.duplicator, { ownsSeed: true })));
  };
  register();

  UI.W3BEditors = Object.assign(UI.W3BEditors, { LAYOUTS, COPY, DRAWINGS, register });
})();
