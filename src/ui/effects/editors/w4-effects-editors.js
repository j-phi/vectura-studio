/*
 * Vectura Studio - Bespoke editors for Kaleidoscope and Sculpt (wave 4, effects lane).
 * Same layout engine and visual language as the other effects. Kaleidoscope adds a status line (point budget).
 * Sculpt adds a Gesture mode button (paint strokes on the canvas), Undo stroke, Clear strokes and a stroke count.
 */
(() => {
  'use strict';
  const Vectura = (window.Vectura = window.Vectura || {});
  const UI = (Vectura.UI = Vectura.UI || {});
  UI.W4EffectsEditors = UI.W4EffectsEditors || {};

  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const draw = (inner) => `<svg viewBox="0 0 36 22" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${inner}</svg>`;

  const COPY = {
    kaleidoHint: 'One wedge of the art is copied around the center. Drag the wedge edge on the canvas to turn it, and the dot to move the center. Weld seams joins lines across seams so each line plots once.',
    sculptHint: 'Turn on Gesture mode, then drag on the canvas to paint strokes. Strokes replay in order, so Undo stroke takes the last one away. Hold Shift to swirl the other way. Esc leaves the mode.',
    gesture: 'Gesture mode',
    gestureOn: 'Gesture mode: on (Esc leaves)',
    undo: 'Undo stroke',
    clear: 'Clear strokes',
    none: 'No strokes yet.',
  };

  const stroke = (d, extra = '') => `<path d="${d}" ${extra}/>`;
  const DRAWINGS = {
    'kaleidoscope.mode.mirror': draw(stroke('M18 3v16M18 11L8 5M18 11l10-6M18 11L8 17M18 11l10 6', 'opacity=".6"') + stroke('M18 11l-6 2 2-6')),
    'kaleidoscope.mode.rotate': draw(stroke('M18 11L10 4M18 11l8 7M18 11L8 18M18 11l10-7', 'opacity=".6"') + stroke('M18 11l-5-1 2-4')),
    'kaleidoscope.mode.pinwheel': draw(stroke('M18 11c4-1 6-4 5-8M18 11c-1 4-4 6-8 5M18 11c-4 1-6 4-5 8M18 11c1-4 4-6 8-5')),
    'kaleidoscope.center.layer': draw('<rect x="12" y="6" width="12" height="10" rx="1.5"/><circle cx="18" cy="11" r="1.6" fill="currentColor"/>'),
    'kaleidoscope.center.page': draw('<rect x="3" y="2" width="30" height="18" rx="1.5" opacity=".4"/><circle cx="18" cy="11" r="1.6" fill="currentColor"/>'),
    'sculpt.tool.push': draw(stroke('M6 11h16M17 6l5 5-5 5') + '<circle cx="28" cy="11" r="3" opacity=".5"/>'),
    'sculpt.tool.pull': draw('<circle cx="18" cy="11" r="2" fill="currentColor"/>' + stroke('M5 4l8 5M31 4l-8 5M5 18l8-5M31 18l-8-5', 'opacity=".7"')),
    'sculpt.tool.pinch': draw(stroke('M4 4c8 0 8 5 14 5s6-5 14-5M4 18c8 0 8-5 14-5s6 5 14 5')),
    'sculpt.tool.swirl': draw(stroke('M18 11c1 0 1.5 1 .5 2s-3 1-4-1 0-5 4-5 7 4 6 8-6 6-11 3')),
  };

  const LAYOUTS = {
    kaleidoscope: [
      { type: 'picture', key: 'mode', variant: 'mode' },
      { type: 'range', key: 'segments' },
      { type: 'angle', key: 'startAngle' },
      { type: 'picture', key: 'center', variant: 'side' },
      { type: 'pair', keys: ['cx', 'cy'] },
      { type: 'range', key: 'twist' },
      { type: 'switch', key: 'squeeze' },
      { type: 'switch', key: 'weld' },
      { type: 'note', text: COPY.kaleidoHint },
    ],
    sculpt: [
      { type: 'picture', key: 'tool', variant: 'mode' },
      { type: 'pair', keys: ['radius', 'strength'] },
      { type: 'note', text: COPY.sculptHint },
    ],
  };

  const statusLine = (host, ctx) => {
    const notice = document.createElement('p');
    notice.className = 'fx-hint fx-dash-notice';
    notice.setAttribute('role', 'status');
    notice.hidden = true;
    host.appendChild(notice);
    const show = () => {
      const E = Vectura.Effects;
      const msg = E && typeof E.notice === 'function' ? E.notice(ctx.effectId) : '';
      notice.textContent = msg || '';
      notice.hidden = !msg;
    };
    const later = () => {
      show();
      if (typeof requestAnimationFrame === 'function') requestAnimationFrame(() => requestAnimationFrame(show));
      setTimeout(show, 300);
    };
    host.addEventListener('input', later);
    host.addEventListener('change', later);
    host.addEventListener('click', later);
    show();
    return show;
  };

  const kaleidoEditor = (base) => ({
    ...base,
    mount(host, ctx) {
      const inner = base.mount(host, ctx);
      const show = statusLine(host, ctx);
      return { ...inner, syncParams(next) { if (inner && inner.syncParams) inner.syncParams(next); show(); } };
    },
  });

  const sculptEditor = (base) => ({
    ...base,
    mount(host, ctx) {
      const inner = base.mount(host, ctx);
      const bar = document.createElement('div');
      bar.className = 'fx-ctl fx-sculpt-bar';
      bar.setAttribute('data-fx-kind', 'custom');
      bar.setAttribute('data-fx-keys', 'strokes');
      const SM = () => Vectura.SculptMode;
      const strokes = () => { const p = ctx.liveParams(); return Array.isArray(p.strokes) ? p.strokes : []; };
      const render = () => {
        const on = !!(SM() && SM().active && SM().effectId === ctx.effectId);
        const n = strokes().length;
        bar.innerHTML = `<button type="button" class="fx-sculpt-mode${on ? ' is-on' : ''}" data-act="sculpt-mode" aria-pressed="${on}">${esc(on ? COPY.gestureOn : COPY.gesture)}</button>`
          + `<div class="fx-sculpt-row"><button type="button" data-act="sculpt-undo"${n ? '' : ' disabled'}>${esc(COPY.undo)}</button>`
          + `<button type="button" data-act="sculpt-clear"${n ? '' : ' disabled'}>${esc(COPY.clear)}</button></div>`
          + `<p class="fx-hint" data-sculpt-count>${n ? `${n} stroke${n === 1 ? '' : 's'}, replayed in order.` : esc(COPY.none)}</p>`;
        bar.querySelector('[data-act="sculpt-mode"]').onclick = () => {
          if (on) SM().stop(); else SM().start(ctx.ownerId, ctx.effectId);
          render();
        };
        bar.querySelector('[data-act="sculpt-undo"]').onclick = () => {
          const S = Vectura.Sculpt;
          ctx.commit((p) => { p.strokes = S.undoStroke(p.strokes); });
          render();
        };
        bar.querySelector('[data-act="sculpt-clear"]').onclick = () => { ctx.commit((p) => { p.strokes = []; }); render(); };
      };
      const first = host.firstElementChild;
      if (first && first.nextSibling) host.insertBefore(bar, first.nextSibling); else host.appendChild(bar);
      const show = statusLine(host, ctx);
      const onMode = () => render();
      const onLive = () => { render(); show(); };
      window.addEventListener('vectura:sculpt-mode', onMode);
      window.addEventListener('vectura:effect-live', onLive);
      window.addEventListener('vectura:effects-changed', onLive);
      render();
      return {
        ...inner,
        unmount() {
          window.removeEventListener('vectura:sculpt-mode', onMode);
          window.removeEventListener('vectura:effect-live', onLive);
          window.removeEventListener('vectura:effects-changed', onLive);
          if (SM() && SM().active && SM().effectId === ctx.effectId) SM().stop();
          if (inner && inner.unmount) inner.unmount();
          host.innerHTML = '';
        },
        syncParams(next) { if (inner && inner.syncParams) inner.syncParams(next); render(); show(); },
      };
    },
  });

  const register = () => {
    const ED = UI.EffectEditor;
    const REG = UI.EffectEditors;
    if (!ED || !ED.layoutEditor || !REG || typeof REG.register !== 'function') return;
    Object.keys(DRAWINGS).forEach((k) => { if (ED.DRAWINGS && !ED.DRAWINGS[k]) ED.DRAWINGS[k] = DRAWINGS[k]; });
    REG.register('kaleidoscope', kaleidoEditor(ED.layoutEditor(LAYOUTS.kaleidoscope)));
    REG.register('sculpt', sculptEditor(ED.layoutEditor(LAYOUTS.sculpt)));
  };
  register();

  UI.W4EffectsEditors = Object.assign(UI.W4EffectsEditors, { LAYOUTS, COPY, DRAWINGS, register });
})();
