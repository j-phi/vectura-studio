/**
 * Parameter info copy for "text". See common.js for the entry schema.
 */
(() => {
  const G = (typeof window !== 'undefined' ? window : globalThis);
  const Vectura = (G.Vectura = G.Vectura || {});
  Object.assign((Vectura.PARAM_INFO = Vectura.PARAM_INFO || {}), {
    'text.outlineStroke': {
      title: 'Stroke Outline',
      description: 'Draws the glyph outline itself. Turn it off (with Fill on) for fill-only typography.',
    },
    'text.outlineThickness': {
      title: 'Outline Weight',
      description: 'Thickens the outline by drawing parallel offset passes. 1 = a single pen line.',
    },
    'text.thickeningMode': {
      title: 'Thickening Mode',
      description: 'How the heavier outline passes are built — parallel offsets, a sinusoidal ribbon, or one continuous snake stroke.',
    },
    'text.inkOverlap': {
      title: 'Ink Overlap',
      description: 'How much adjacent pen passes of a heavier built-in weight overlap, as a percent of the pen width. The bold band is drawn as one concentric snaking stroke spaced at penWidth × (1 − overlap): 0% = passes just touch (fastest, risks hairline gaps if the pen skips), higher = denser ink. Built-in face, Parallel mode only.',
    },
    'text.mergeOverlaps': {
      title: 'Merge Overlaps',
      description: 'Welds overlapping glyph outlines into one clean contour so tight pairs (RA, AV) and connected scripts never draw crossing lines through each other; counters (O, A, e holes) are preserved. Flattens to straight outlines, so it supersedes Bezier Curves. Web outline fonts only.',
    },
    'text.bezierOutline': {
      title: 'Bezier Curves',
      description: "Emits the web font's native cubic curves (handles nudged toward horizontal/vertical) instead of flattened polylines, for the smoothest plotted letterforms. Web outline fonts only.",
    },
    'text.smoothing': {
      title: 'Smoothness',
      description: 'How finely curved outlines are sampled — higher adds points for a smoother flattened curve. Web outline fonts only.',
    },
    'text.plotOrder': {
      title: 'Plot Order',
      description: 'Order the paths are drawn. Left → Right advances the pen across the line with minimal travel; Natural keeps layout/fill order.',
    },
    'text.fillEnabled': {
      title: 'Enable Fill',
      description: 'Fills glyph interiors with a pattern (hatch, dots, spiral…). Web outline fonts only — holes in O, A, e, B are carved out automatically.',
    },
  });
})();
