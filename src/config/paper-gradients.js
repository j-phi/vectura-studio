/**
 * Gradient paper config (w3-ink-b): limits, named presets and UI strings.
 * Model: src/core/paper.js (normalizeGradient). Editor: src/render/paper-gradient-editor.js.
 *
 * A paper gradient is { kind: 'linear'|'radial', x0, y0, x1, y1, stops: [{ pos, color }] }.
 * Points are fractions of the sheet (0,0 = top left; 1,1 = bottom right) and may lie
 * a little outside it. Linear: x0,y0 -> x1,y1 is the colour axis. Radial: x0,y0 is the
 * centre and the distance to x1,y1 is the radius. Stops sit at 0..1 along the axis or radius.
 * The gradient is a preview of the sheet only. The SVG, G-code and plot exports never contain it.
 */
(() => {
  const G = (typeof window !== 'undefined' ? window : globalThis);
  const Vectura = G.Vectura = G.Vectura || {};

  const stops = (...pairs) => pairs.map(([pos, color]) => ({ pos, color }));

  Vectura.PAPER_GRADIENTS = {
    LIMITS: { minStops: 2, maxStops: 6, coordMin: -0.5, coordMax: 1.5, minSpan: 0.02 },
    PRESETS: [
      { id: 'dawn', name: 'Dawn', kind: 'linear', x0: 0.5, y0: 1, x1: 0.5, y1: 0, stops: stops([0, '#f6d5b8'], [0.55, '#f3e6dc'], [1, '#dfe8f2']) },
      { id: 'dusk', name: 'Dusk', kind: 'linear', x0: 0.5, y0: 0, x1: 0.5, y1: 1, stops: stops([0, '#3b3f6b'], [0.6, '#8a6a8e'], [1, '#e0a68c']) },
      { id: 'sea-mist', name: 'Sea mist', kind: 'linear', x0: 0, y0: 0, x1: 1, y1: 1, stops: stops([0, '#e4efef'], [1, '#bcd3d6']) },
      { id: 'warm-vignette', name: 'Warm vignette', kind: 'radial', x0: 0.5, y0: 0.5, x1: 1, y1: 0.5, stops: stops([0, '#fbf4e4'], [0.7, '#f1e4c8'], [1, '#d9c39a']) },
      { id: 'spotlight', name: 'Spotlight', kind: 'radial', x0: 0.5, y0: 0.4, x1: 1, y1: 0.4, stops: stops([0, '#ffffff'], [1, '#9a9a9a']) },
      { id: 'night-glow', name: 'Night glow', kind: 'radial', x0: 0.5, y0: 0.5, x1: 1, y1: 0.5, stops: stops([0, '#33384f'], [1, '#14151c']) },
      { id: 'grey-ramp', name: 'Grey ramp', kind: 'linear', x0: 0, y0: 0.5, x1: 1, y1: 0.5, stops: stops([0, '#f5f5f5'], [1, '#c8c8c8']) },
    ],
    UI: {
      SECTION: 'Gradient',
      NONE: 'Flat',
      LINEAR: 'Linear',
      RADIAL: 'Radial',
      PRESET: 'Preset',
      PRESET_NONE: 'Choose a preset...',
      EDIT_ON_SHEET: 'Edit on sheet',
      EDIT_ON_SHEET_TITLE: 'Drag the handles and stops on the sheet. Click the line to add a stop. Double-click a stop to remove it.',
      ADD_STOP: 'Add stop',
      REMOVE_STOP: 'Remove stop',
      REVERSE: 'Reverse',
      PREVIEW_NOTE: 'Preview only. Exports contain ink only.',
      STOP_LABEL: 'Stop colour',
      MIN_STOPS_MESSAGE: 'A gradient needs at least 2 stops.',
      MAX_STOPS_MESSAGE: 'A gradient holds at most 6 stops.',
    },
  };
})();
