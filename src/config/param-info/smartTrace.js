/**
 * Parameter info copy for "smartTrace". See common.js for the entry schema.
 * All text only: the trace needs a picture, and a worker computes the full result,
 * so a before/after thumbnail is not reliable.
 */
(() => {
  const G = (typeof window !== 'undefined' ? window : globalThis);
  const Vectura = (G.Vectura = G.Vectura || {});
  Object.assign((Vectura.PARAM_INFO = Vectura.PARAM_INFO || {}), {
    'smartTrace.preset': {
      title: 'Preset',
      description: 'Loads a saved set of Smart Trace settings in one step. Pick one close to your picture, then adjust.',
      illustrate: false,
    },
    'smartTrace.imageSrc': {
      title: 'Picture',
      description: 'Sets the picture to trace, such as a logo or line drawing. With no picture, a sample logo is traced.',
      illustrate: false,
    },
    'smartTrace.mode': {
      title: 'Mode',
      description: 'Shapes traces each color area as a closed outline. Centerline traces thin dark lines as single strokes along their middle.',
      illustrate: false,
    },
    'smartTrace.colors': {
      title: 'Colors',
      description: 'Sets how many colors the picture is reduced to before tracing. Each color becomes its own set of outlines.',
      illustrate: false,
    },
    'smartTrace.dropBackground': {
      title: 'Skip Background Color',
      description: 'Leaves out the color that fills most of the picture border, so no outline is drawn around the whole page.',
      illustrate: false,
    },
    'smartTrace.penPerColor': {
      title: 'One Pen Per Color',
      description: 'Draws each traced color with a different pen, in order. Needs more than one pen.',
      illustrate: false,
    },
    'smartTrace.threshold': {
      title: 'Threshold',
      description: 'Sets how dark a pixel must be to count as a line. Higher values pick up lighter, fainter marks. Centerline mode only.',
      illustrate: false,
    },
    'smartTrace.invert': {
      title: 'Invert',
      description: 'Traces light marks on a dark background instead of dark marks on a light one. Centerline mode only.',
      illustrate: false,
    },
    'smartTrace.speckle': {
      title: 'Speckle Filter',
      description: 'Removes traced blobs smaller than this area, in square millimeters. Higher values clear more dust and noise.',
      illustrate: false,
    },
    'smartTrace.cornerThreshold': {
      title: 'Corner Threshold',
      description: 'Sets how sharp a turn must be, in degrees, to stay a corner. Lower values keep more corners; higher values round more of them.',
      illustrate: false,
    },
    'smartTrace.traceSmoothing': {
      title: 'Smoothing',
      description: 'Smooths the traced outlines. Higher values use fewer points and rounder curves; lower values follow the picture more closely.',
      illustrate: false,
    },
    'smartTrace.pruneLength': {
      title: 'Prune Length',
      description: 'Removes short side branches of the traced lines, up to this length in millimeters. Centerline mode only.',
      illustrate: false,
    },
  });
})();
