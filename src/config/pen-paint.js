/**
 * Vectura Studio - Pen Paint brush tool config.
 *
 * Defaults and copy for the Pen Paint tool (src/ui/shell/pen-paint-tool.js).
 * Brush size is in screen pixels so the brush feels the same at any zoom.
 */
(() => {
  const G = (typeof window !== 'undefined' ? window : globalThis);
  const Vectura = G.Vectura = G.Vectura || {};

  Vectura.PEN_PAINT = {
    toolId: 'pen-paint',
    toolKey: 'b',
    radialKey: 'w',
    brush: { size: 24, min: 2, max: 400, step: 1.25 },
    overlayAlpha: 0.35,
    longPressMs: 500,
    longPressSlopPx: 6,
    autoExpand: false,
    strings: {
      groupLabel: 'Pen Paint options',
      penButton: 'Choose brush pen',
      size: 'Size',
      autoExpand: 'Auto-expand algorithms',
      expandTitle: 'Expand to lines?',
      expandConfirm: 'Expand & paint',
      expandCancel: 'Skip',
      expandMessage: (names, extra) => `${names.join(', ')}${extra > 0 ? ` and ${extra} more` : ''} ${names.length + extra === 1 ? 'is a generated layer' : 'are generated layers'}. `
        + 'To paint with a pen, the lines become an editable line layer and you can no longer change their algorithm settings. Undo restores them.',
      expanded: (n) => `Expanded ${n} ${n === 1 ? 'layer' : 'layers'} to lines`,
      nothing: 'Nothing to paint under the brush',
      skippedMirrored: (n) => `Skipped ${n} mirrored ${n === 1 ? 'layer' : 'layers'}`,
      centerLabel: 'Pen',
    },
  };
})();
