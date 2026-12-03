/**
 * Vectura Studio - stroke-level selection and separate: strings and limits (wave 3, workflow lane).
 * Consumed by src/core/stroke-select.js and src/ui/shell/stroke-select.js.
 */
/* w3-workflow */
(() => {
  const G = (typeof window !== 'undefined' ? window : globalThis);
  const Vectura = G.Vectura = G.Vectura || {};

  Vectura.STROKE_SELECT = {
    // Pick reach in screen px. Divided by the view scale before use.
    pickPx: 6,
    // A marquee smaller than this (screen px) counts as a click.
    dragSlopPx: 4,
    strings: {
      groupLabel: 'Stroke selection',
      menuLabel: 'Select Strokes',
      count: (n) => `${n} stroke${n === 1 ? '' : 's'} selected`,
      empty: 'Click a stroke, or drag a box',
      separate: 'Separate to new layer',
      done: 'Done',
      generatedLayer: (name) => `${name} is generated, so its strokes cannot be lifted. Draw or import it as a shape layer first.`,
      keepOne: (name) => `${name}: leave at least one stroke behind, or move the whole layer.`,
      separated: (n, layers) => `Moved ${n} stroke${n === 1 ? '' : 's'} to ${layers} new layer${layers === 1 ? '' : 's'}`,
      newLayerName: (name) => `${name} strokes`,
    },
  };
})();
