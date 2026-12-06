/**
 * Parameter info copy for "fill". See common.js for the entry schema.
 */
(() => {
  const G = (typeof window !== 'undefined' ? window : globalThis);
  const Vectura = (G.Vectura = G.Vectura || {});
  Object.assign((Vectura.PARAM_INFO = Vectura.PARAM_INFO || {}), {
    'fill.type': {
      title: 'Fill Type',
      description: 'The pattern style used to fill enclosed shapes (hatch, wave, stipple, contour, etc.).',
    },
    'fill.density': {
      title: 'Fill Density',
      description: 'How tightly fill strokes or dots are packed inside the shape — higher values pack them more densely.',
    },
    'fill.angle': {
      title: 'Fill Angle',
      description: 'Rotates the fill pattern. For hatch fills: rotates line direction. For spiral/radial: sets the start angle.',
    },
    'fill.amplitude': {
      title: 'Fill Amplitude',
      description: 'Wave height or zigzag height as a multiplier (1.0 = default). Only shown for wave-based fills.',
    },
    'fill.dotSize': {
      title: 'Dot Size',
      description: 'Dot radius as a multiplier (1.0 = default). Only shown for stipple and grid fills.',
    },
    'fill.padding': {
      title: 'Fill Padding (mm)',
      description: 'Insets the fill from the shape boundary by this many mm, leaving a visible margin.',
    },
    'fill.shiftX': {
      title: 'Shift X',
      description: 'Shifts the fill pattern origin horizontally, creating a phase offset.',
    },
    'fill.shiftY': {
      title: 'Shift Y',
      description: 'Shifts the fill pattern origin vertically, creating a phase offset.',
    },
    'fill.contourBezier': {
      title: 'Bezier Curves',
      description: 'Smooths contour rings into native cubic curves, removing the grid stairsteps for clean plotted lines. Turn off for raw polylines.',
    },
    'fill.contourSmoothing': {
      title: 'Smoothness',
      description: 'How strongly the bezier-smoothed contour rings round off — higher is smoother. Only applies when Bezier Curves is on.',
    },
  });
})();
