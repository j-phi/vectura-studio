/*
 * Vectura Studio - Bespoke editors for Vortex, Polar wrap and Dash chop (wave 1 effects lane).
 *
 * Same layout engine and visual language as the other basic effects (picture toggles where a drawing explains
 * the choice, a dial + slider for angles, paired sliders, info triggers). Dash chop adds a pen weight list:
 * one slider per document pen, with the pen's color as a swatch, and a status line that shows the path budget
 * message when the effect had to stop.
 */
(() => {
  'use strict';
  const Vectura = (window.Vectura = window.Vectura || {});
  const UI = (Vectura.UI = Vectura.UI || {});
  UI.W1Editors = UI.W1Editors || {};

  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const draw = (inner) => `<svg viewBox="0 0 36 22" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${inner}</svg>`;

  const COPY = {
    vortexHint: 'Turns the art around the center by Strength, fading to nothing at the Radius. Drag the center or the ring on the canvas.',
    polarHint: 'Wraps the art’s width around the circle and its height outward from the center. Horizontal lines become arcs.',
    pens: 'Pens',
    pensHint: 'Each dash is handed to a pen by a slow noise field. A higher weight gives that pen more of the field; 0 leaves it out.',
    noPens: 'This document has no pens.',
    weight: 'Weight',
  };

  const DRAWINGS = {
    'vortex.direction.cw': draw('<path d="M18 11m-2 0a2 2 0 1 0 4 0"/><path d="M18 11c0-4 4-6 7-4s3 7-1 9-9 0-10-5" /><path d="M23.5 17l1-3 3 1" />'),
    'vortex.direction.ccw': draw('<path d="M18 11m-2 0a2 2 0 1 1 4 0"/><path d="M18 11c0-4-4-6-7-4s-3 7 1 9 9 0 10-5" /><path d="M12.5 17l-1-3-3 1" />'),
    'polarwrap.flip.false': draw('<circle cx="18" cy="11" r="3" opacity=".4"/><path d="M18 8V2" /><path d="M15.5 4.5L18 2l2.5 2.5"/><circle cx="18" cy="11" r="8" opacity=".7"/>'),
    'polarwrap.flip.true': draw('<circle cx="18" cy="11" r="3" opacity=".4"/><path d="M18 2v6" /><path d="M15.5 5.5L18 8l2.5-2.5"/><circle cx="18" cy="11" r="8" opacity=".7"/>'),
    'vortex.center.layer': draw('<rect x="3" y="2" width="30" height="18" rx="1.5" opacity=".4"/><rect x="9" y="6" width="14" height="10" rx="1"/><circle cx="16" cy="11" r="1" fill="currentColor"/>'),
    'vortex.center.page': draw('<rect x="3" y="2" width="30" height="18" rx="1.5"/><rect x="5" y="6" width="12" height="10" rx="1" opacity=".5"/><circle cx="18" cy="11" r="1" fill="currentColor"/>'),
  };
  DRAWINGS['polarwrap.center.layer'] = DRAWINGS['vortex.center.layer'];
  DRAWINGS['polarwrap.center.page'] = DRAWINGS['vortex.center.page'];

  const LAYOUTS = {
    vortex: [
      { type: 'picture', key: 'direction', variant: 'side' },
      { type: 'angle', key: 'strength' },
      { type: 'pair', keys: ['radius', 'falloff'] },
      { type: 'picture', key: 'center', variant: 'side' },
      { type: 'pair', keys: ['cx', 'cy'] },
      { type: 'note', text: COPY.vortexHint },
    ],
    polarwrap: [
      { type: 'pair', keys: ['innerRadius', 'outerRadius'] },
      { type: 'angle', key: 'startAngle' },
      { type: 'angle', key: 'sweep' },
      { type: 'picture', key: 'flip', variant: 'side' },
      { type: 'picture', key: 'center', variant: 'side' },
      { type: 'pair', keys: ['cx', 'cy'] },
      { type: 'note', text: COPY.polarHint },
    ],
    dashchop: [
      { type: 'seed' },
      { type: 'pair', keys: ['minRun', 'maxRun'] },
      { type: 'pair', keys: ['minGap', 'maxGap'] },
      { type: 'range', key: 'fieldScale' },
      { type: 'pair', keys: ['penScale'] },
      { type: 'angle', key: 'bandAngle' },
    ],
  };

  const docPens = () => {
    const S = Vectura.SETTINGS;
    return S && Array.isArray(S.pens) ? S.pens.filter((p) => p && p.id) : [];
  };

  // Dash chop: the generic layout plus the pen weight list and the budget notice.
  const dashEditor = {
    ownsSeed: true,
    mount(host, ctx) {
      const ED = UI.EffectEditor;
      const schema = (ctx.def && ctx.def.schema) || [];
      const main = document.createElement('div');
      main.className = 'fx-dash-main';
      const pensBox = document.createElement('div');
      pensBox.className = 'fx-ctl fx-dash-pens';
      pensBox.setAttribute('data-fx-keys', 'pens');
      pensBox.setAttribute('data-fx-kind', 'pens');
      const notice = document.createElement('p');
      notice.className = 'fx-hint fx-dash-notice';
      notice.setAttribute('role', 'status');
      notice.setAttribute('data-fx-dash-notice', '');
      notice.hidden = true;
      host.appendChild(main);
      host.appendChild(pensBox);
      host.appendChild(notice);
      const base = ED.mountGroups(main, ctx, ED.groupsFromLayout(schema, LAYOUTS.dashchop), schema);

      const weights = () => {
        const list = (ctx.liveParams().pens) || [];
        const map = new Map(list.map((x) => [x.id, Number.isFinite(Number(x.weight)) ? Number(x.weight) : 1]));
        return docPens().map((pn) => ({ id: pn.id, weight: map.has(pn.id) ? map.get(pn.id) : 0 }));
      };
      const pens = docPens();
      pensBox.innerHTML = `<div class="mp-ctrl-lbl vx-field-lbl">${esc(COPY.pens)}</div>`
        + (pens.length
          ? pens.map((pn) => UI.PairedSlider.fieldHtml({
            param: `pen:${pn.id}`, label: pn.name || pn.id, min: 0, max: 10, step: 0.5,
            labelHtml: `<span class="fx-pen-swatch" style="background:${esc(pn.color || '#888')}"></span>${esc(pn.name || pn.id)}`,
          })).join('')
          : `<div class="fx-empty-note">${esc(COPY.noPens)}</div>`)
        + `<p class="fx-hint">${esc(COPY.pensHint)}</p>`;
      const setWeight = (id, v) => (pr) => {
        const cur = new Map((pr.pens || []).map((x) => [x.id, x.weight]));
        cur.set(id, v);
        pr.pens = docPens().map((pn) => ({ id: pn.id, weight: cur.has(pn.id) ? Number(cur.get(pn.id)) : 0 }));
      };
      const idOf = (p) => String(p).replace(/^pen:/, '');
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
      const sliders = pens.length ? UI.PairedSlider.hydrate(pensBox, {
        value: (p) => { const w = weights().find((x) => x.id === idOf(p)); return w ? w.weight : 0; },
        defaults: () => 1,
        onChange: (p, v) => { ctx.preview(setWeight(idOf(p), v)); later(); },
        onCommit: (p, v) => { ctx.commit(setWeight(idOf(p), v), { gestureKey: `${ctx.ownerId}:${ctx.effectId}:pens` }); later(); },
      }) : {};
      // The base sliders report changes through ctx.preview/commit too; refresh the notice after them.
      host.addEventListener('input', later);
      host.addEventListener('change', later);
      host.addEventListener('click', later);
      showNotice();
      return {
        unmount() {
          Object.values(sliders).forEach((i) => i && i.destroy && i.destroy());
          if (base && base.unmount) base.unmount();
          host.innerHTML = '';
        },
        syncParams(next) {
          if (base && base.syncParams) base.syncParams(next);
          weights().forEach((w) => { const s = sliders[`pen:${w.id}`]; if (s && s.setValue) s.setValue(w.weight, { silent: true }); });
          showNotice();
        },
      };
    },
  };

  const register = () => {
    const ED = UI.EffectEditor;
    const REG = UI.EffectEditors;
    if (!ED || !ED.layoutEditor || !REG || typeof REG.register !== 'function') return;
    Object.keys(DRAWINGS).forEach((k) => { if (ED.DRAWINGS && !ED.DRAWINGS[k]) ED.DRAWINGS[k] = DRAWINGS[k]; });
    REG.register('vortex', ED.layoutEditor(LAYOUTS.vortex));
    REG.register('polarwrap', ED.layoutEditor(LAYOUTS.polarwrap));
    REG.register('dashchop', dashEditor);
  };
  register();

  UI.W1Editors = Object.assign(UI.W1Editors, { LAYOUTS, COPY, DRAWINGS, register });
})();
