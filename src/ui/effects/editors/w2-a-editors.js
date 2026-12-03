/*
 * Vectura Studio - Bespoke editors for Shatter, Split, Warp and Lens (wave 2, effects-a lane).
 *
 * Same visual language as the other basic effects: picture toggles where a drawing explains the choice, a circular
 * dial + slider for angles (Split direction, Lens twist), paired sliders, info triggers and a short hint. The
 * impact and lens centers are also draggable on the canvas (see each effect's guides).
 */
(() => {
  'use strict';
  const Vectura = (window.Vectura = window.Vectura || {});
  const UI = (Vectura.UI = Vectura.UI || {});
  UI.W2AEditors = UI.W2AEditors || {};

  const draw = (inner) => `<svg viewBox="0 0 36 22" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${inner}</svg>`;

  const COPY = {
    shatterHint: 'Cracks the art into pieces that slide, turn and scale apart. Drag the impact dot on the canvas to move the crack origin.',
    splitHint: 'Cuts the art into tiles and slides them apart. Turn Alternate on for neighbors that move in opposite directions.',
    warpHint: 'Bends the art’s whole box. Pick a style, then set Bend; the outline on the canvas shows the result.',
    lensHint: 'Expands or contracts art inside a circle. Drag the center or the ring on the canvas.',
    notice: 'Piece budget',
  };

  const frame = '<rect x="3" y="2" width="30" height="18" rx="1.5"';
  const DRAWINGS = {
    'shatter.mode.glass': draw('<path d="M18 11L6 3M18 11L31 4M18 11L30 19M18 11L7 18M18 11V2M18 11V20"/><circle cx="18" cy="11" r="4" opacity=".6"/><circle cx="18" cy="11" r="8" opacity=".4"/>'),
    'shatter.mode.voronoi': draw('<path d="M4 5l9 3 6-5M13 8l-2 8-7 3M13 8l9 4 10-3M22 12l-3 8M22 12l10 6" />'),
    'split.mode.checker': draw('<rect x="4" y="3" width="12" height="7" opacity=".5"/><rect x="20" y="3" width="12" height="7" transform="translate(0 2)"/><rect x="4" y="13" width="12" height="7" transform="translate(0 -2)"/><rect x="20" y="13" width="12" height="7" opacity=".5"/>'),
    'split.mode.columns': draw('<rect x="3" y="3" width="7" height="16" opacity=".5"/><rect x="14.5" y="1" width="7" height="16"/><rect x="26" y="5" width="7" height="16" opacity=".5"/>'),
    'split.mode.rows': draw('<rect x="3" y="2" width="16" height="5" opacity=".5"/><rect x="1" y="8.5" width="16" height="5"/><rect x="5" y="15" width="16" height="5" opacity=".5" transform="translate(12 0)"/>'),
    'warp.style.arc': draw('<path d="M3 17C10 3 26 3 33 17"/><path d="M3 19C10 8 26 8 33 19" opacity=".4"/>'),
    'warp.style.bulge': draw('<path d="M5 4C12 7 24 7 31 4M5 18C12 15 24 15 31 18M5 4C1 9 1 13 5 18M31 4C35 9 35 13 31 18"/>'),
    'warp.style.flag': draw('<path d="M5 3v17M5 5c6-4 9 4 15 0s9 2 12-1M5 12c6-4 9 4 15 0s9 2 12-1" />'),
    'warp.style.wave': draw('<path d="M3 11c4-8 7-8 10 0s6 8 10 0 7-8 10 0"/><path d="M3 16c4-8 7-8 10 0s6 8 10 0 7-8 10 0" opacity=".4"/>'),
    'lens.mode.expand': draw('<circle cx="18" cy="11" r="9" opacity=".5"/><circle cx="18" cy="11" r="3"/><path d="M18 11l5-5M21 5h3v3" />'),
    'lens.mode.contract': draw('<circle cx="18" cy="11" r="9" opacity=".5"/><circle cx="18" cy="11" r="3"/><path d="M24 5l-3 3M21 5v3h3" />'),
    'shatter.center.layer': draw(`${frame} opacity=".4"/><rect x="9" y="6" width="14" height="10" rx="1"/><circle cx="16" cy="11" r="1" fill="currentColor"/>`),
    'shatter.center.page': draw(`${frame}/><rect x="5" y="6" width="12" height="10" rx="1" opacity=".5"/><circle cx="18" cy="11" r="1" fill="currentColor"/>`),
  };
  DRAWINGS['lens.center.layer'] = DRAWINGS['shatter.center.layer'];
  DRAWINGS['lens.center.page'] = DRAWINGS['shatter.center.page'];

  const LAYOUTS = {
    shatter: [
      { type: 'picture', key: 'mode', variant: 'side' },
      { type: 'seed' },
      { type: 'pair', keys: ['pieces', 'spread'] },
      { type: 'pair', keys: ['falloff', 'rotation'] },
      { type: 'range', key: 'scaleVar' },
      { type: 'picture', key: 'center', variant: 'side' },
      { type: 'pair', keys: ['cx', 'cy'] },
      { type: 'note', text: COPY.shatterHint },
    ],
    split: [
      { type: 'picture', key: 'mode', variant: 'mode' },
      { type: 'seed' },
      { type: 'pair', keys: ['cols', 'rows'] },
      { type: 'pair', keys: ['offset', 'gap'] },
      { type: 'angle', key: 'angle' },
      { type: 'range', key: 'rotation' },
      { type: 'switch', key: 'alternate' },
      { type: 'range', key: 'scatter' },
      { type: 'note', text: COPY.splitHint },
    ],
    warp: [
      { type: 'picture', key: 'style', variant: 'mode' },
      { type: 'range', key: 'bend' },
      { type: 'pair', keys: ['hDistort', 'vDistort'] },
      { type: 'note', text: COPY.warpHint },
    ],
    lens: [
      { type: 'picture', key: 'mode', variant: 'side' },
      { type: 'pair', keys: ['amount', 'radius'] },
      { type: 'angle', key: 'twist' },
      { type: 'picture', key: 'center', variant: 'side' },
      { type: 'pair', keys: ['cx', 'cy'] },
      { type: 'note', text: COPY.lensHint },
    ],
  };

  // Shatter and Split also show the piece budget message when the cut had to stop.
  const withNotice = (layout) => {
    const base = UI.EffectEditor.layoutEditor(layout, { ownsSeed: true });
    return {
      ownsSeed: true,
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
          const CC = Vectura.Effects && Vectura.Effects.CellCut;
          const msg = CC ? CC.notice(ctx.effectId) : '';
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
    REG.register('shatter', withNotice(LAYOUTS.shatter));
    REG.register('split', withNotice(LAYOUTS.split));
    REG.register('warp', ED.layoutEditor(LAYOUTS.warp));
    REG.register('lens', ED.layoutEditor(LAYOUTS.lens));
  };
  register();

  UI.W2AEditors = Object.assign(UI.W2AEditors, { LAYOUTS, COPY, DRAWINGS, register });
})();
