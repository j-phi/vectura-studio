/*
 * Vectura Studio - Bespoke editors for Line style and Ribbon (wave 3, effects lane A).
 * Same layout engine and visual language as the other effects: picture toggles where a drawing explains the
 * choice, paired sliders, info triggers. Both show the budget message when the effect had to stop early.
 */
(() => {
  'use strict';
  const Vectura = (window.Vectura = window.Vectura || {});
  const UI = (Vectura.UI = Vectura.UI || {});
  UI.W3AEditors = UI.W3AEditors || {};

  const draw = (inner) => `<svg viewBox="0 0 36 22" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${inner}</svg>`;

  const COPY = {
    styleHint: 'Pick a style. Wave, loop and slash styles fit a whole number of steps into each line, so ends stay on the line. Seed re-rolls Roughen.',
    ribbonHint: 'Turns each line into a ribbon whose width follows the profile. A pen has one width, so the ribbon is drawn with lines, a zigzag or hatching.',
  };

  const DRAWINGS = {
    'linestyle.style.squiggle': draw('<path d="M3 11c3-8 6-8 9 0s6 8 9 0 6-8 9 0 2 3 3 2" />'),
    'linestyle.style.sawtooth': draw('<path d="M3 15l6-10v10l6-10v10l6-10v10l6-10v10" />'),
    'linestyle.style.loop': draw('<path d="M3 15c4 0 6-10 4-10s-2 10 4 10 6-10 4-10-2 10 4 10 6-10 4-10-2 10 6 10" />'),
    'linestyle.style.slashes': draw('<path d="M5 16l4-10M12 16l4-10M19 16l4-10M26 16l4-10" />'),
    'linestyle.style.dashed': draw('<path d="M14 11h8M25 11h4M5 11h4M31 11h1M2 11h1" />'),
    'linestyle.style.offset': draw('<path d="M3 6c8 0 12 8 30 8M3 11c8 0 12 8 30 8M3 1c8 0 12 8 30 8" />'),
    'linestyle.style.roughen': draw('<path d="M3 11l3-2 3 3 3-4 3 5 3-4 3 3 3-5 3 4 3-2 3 2" />'),
    'linestyle.side.both': draw('<path d="M3 11h30M3 6h30M3 16h30" />'),
    'linestyle.side.left': draw('<path d="M3 11h30" opacity=".4"/><path d="M3 6h30" />'),
    'linestyle.side.right': draw('<path d="M3 11h30" opacity=".4"/><path d="M3 16h30" />'),
    'ribbon.profile.pointed': draw('<path d="M3 11c8-8 22-8 30 0-8 8-22 8-30 0z" />'),
    'ribbon.profile.brush': draw('<path d="M3 10c2-3 6-5 10-5 8 0 14 5 20 6-6 1-12 2-20 2-4 0-8-1-10-3z" />'),
    'ribbon.profile.swollen': draw('<path d="M3 9h30v4c-6-1-12-1-15 3-3-4-9-4-15-3z" opacity=".0"/><path d="M3 9c8 0 12-4 15-4s7 4 15 4v4c-8 0-12 4-15 4s-7-4-15-4z" />'),
    'ribbon.profile.custom': draw('<path d="M3 11h4M11 11h4M19 11h4M27 11h4" opacity=".4"/><path d="M5 6v10M13 4v14M21 8v6M29 6v10" />'),
    'ribbon.fill.outline': draw('<path d="M3 11c8-8 22-8 30 0-8 8-22 8-30 0z" />'),
    'ribbon.fill.lines': draw('<path d="M3 11c8-8 22-8 30 0M3 11c8-4 22-4 30 0M3 11h30M3 11c8 4 22 4 30 0M3 11c8 8 22 8 30 0" />'),
    'ribbon.fill.zigzag': draw('<path d="M3 11l3-4 3 8 3-10 3 12 3-12 3 12 3-12 3 12 3-10 3 6 3-2" />'),
    'ribbon.fill.hatch': draw('<path d="M6 10v2M10 7v8M14 5v12M18 4v14M22 5v12M26 7v8M30 10v2" />'),
  };

  const LAYOUTS = {
    linestyle: [
      { type: 'seed' },
      { type: 'picture', key: 'style', variant: 'mode' },
      { type: 'pair', keys: ['amplitude', 'period'] },
      { type: 'angle', key: 'slant' },
      { type: 'pair', keys: ['dash', 'gap'] },
      { type: 'range', key: 'fade' },
      { type: 'pair', keys: ['copies', 'distance'] },
      { type: 'picture', key: 'side', variant: 'mode' },
      { type: 'switch', key: 'keep' },
      { type: 'note', text: COPY.styleHint },
    ],
    ribbon: [
      { type: 'picture', key: 'profile', variant: 'mode' },
      { type: 'range', key: 'width' },
      { type: 'switch', key: 'reverse' },
      { type: 'pair', keys: ['c1', 'c2'] },
      { type: 'pair', keys: ['c3', 'c4'] },
      { type: 'range', key: 'c5' },
      { type: 'picture', key: 'fill', variant: 'mode' },
      { type: 'range', key: 'passes' },
      { type: 'range', key: 'spacing' },
      { type: 'switch', key: 'outline' },
      { type: 'note', text: COPY.ribbonHint },
    ],
  };

  // Wrap a layout editor with a status line that shows the effect's budget notice.
  const withNotice = (layout, ownsSeed) => {
    const base = UI.EffectEditor.layoutEditor(layout, { ownsSeed });
    return {
      ownsSeed,
      layout,
      mount(host, ctx) {
        const main = document.createElement('div');
        const note = document.createElement('p');
        note.className = 'fx-hint fx-cut-notice';
        note.setAttribute('role', 'status');
        note.setAttribute('data-fx-cut-notice', '');
        note.hidden = true;
        host.appendChild(main);
        host.appendChild(note);
        const inner = base.mount(main, ctx);
        const show = () => {
          const E = Vectura.Effects;
          const msg = E && E.notice ? E.notice(ctx.effectId) : '';
          note.textContent = msg || '';
          note.hidden = !msg;
        };
        const later = () => { show(); setTimeout(show, 300); };
        host.addEventListener('input', later);
        host.addEventListener('change', later);
        host.addEventListener('click', later);
        show();
        return {
          unmount() { if (inner && inner.unmount) inner.unmount(); host.innerHTML = ''; },
          refresh(next) { if (inner && inner.refresh) inner.refresh(next); show(); },
          syncParams(next) { if (inner && inner.syncParams) inner.syncParams(next); show(); },
        };
      },
    };
  };

  const register = () => {
    const ED = UI.EffectEditor;
    const REG = UI.EffectEditors;
    if (!ED || !ED.layoutEditor || !REG || typeof REG.register !== 'function') return;
    Object.keys(DRAWINGS).forEach((k) => { if (ED.DRAWINGS && !ED.DRAWINGS[k]) ED.DRAWINGS[k] = DRAWINGS[k]; });
    REG.register('linestyle', withNotice(LAYOUTS.linestyle, true));
    REG.register('ribbon', withNotice(LAYOUTS.ribbon, false));
  };
  register();

  UI.W3AEditors = Object.assign(UI.W3AEditors, { LAYOUTS, COPY, DRAWINGS, register });
})();
