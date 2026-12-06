/**
 * Parameter info copy for "imageTrace". See common.js for the entry schema.
 * All text only: the effects depend on the picture, the pens and the style stack,
 * so a before/after thumbnail of the built-in sample is not a reliable guide.
 */
(() => {
  const G = (typeof window !== 'undefined' ? window : globalThis);
  const Vectura = (G.Vectura = G.Vectura || {});
  Object.assign((Vectura.PARAM_INFO = Vectura.PARAM_INFO || {}), {
    'imageTrace.preset': {
      title: 'Style Preset',
      description: 'Loads a ready-made Image Trace look, such as hatch, contours or halftone dots, into the settings below. Choose Custom to keep your own values.',
      illustrate: false,
    },
    'imageTrace.imageSrc': {
      title: 'Picture',
      description: 'Sets the picture to draw. Dark areas get more strokes. With no picture, a built-in shaded sample is used.',
      illustrate: false,
    },
    'imageTrace.brightness': {
      title: 'Brightness',
      description: 'Lightens or darkens the picture before drawing. Positive values give fewer strokes. Negative values give more.',
      illustrate: false,
    },
    'imageTrace.contrast': {
      title: 'Contrast',
      description: 'Widens or narrows the gap between dark and light areas. Positive values push the picture toward black and white.',
      illustrate: false,
    },
    'imageTrace.gamma': {
      title: 'Gamma',
      description: 'Bends the mid tones. Values above 1 lighten them, so there are fewer strokes. Values below 1 darken them. At 1 nothing changes.',
      illustrate: false,
    },
    'imageTrace.blackPoint': {
      title: 'Black Point',
      description: 'Sets the tone treated as full black, in percent. Anything darker gets the most strokes. Higher values darken more of the picture.',
      illustrate: false,
    },
    'imageTrace.whitePoint': {
      title: 'White Point',
      description: 'Sets the tone treated as pure white, in percent. Anything lighter gets no strokes. Lower values lighten more of the picture.',
      illustrate: false,
    },
    'imageTrace.blurMm': {
      title: 'Blur',
      description: 'Softens the picture before drawing, in millimeters. Higher values remove small detail and give smoother stroke patterns. At 0 nothing is blurred.',
      illustrate: false,
    },
    'imageTrace.invert': {
      title: 'Invert',
      description: 'Swaps light and dark, so strokes fill the light areas and leave the dark ones empty.',
      illustrate: false,
    },
    'imageTrace.autoInvert': {
      title: 'Auto-Invert On Dark Paper',
      description: 'Flips light and dark when the paper color is dark, so a light picture still draws light strokes on dark paper. Used by older layers.',
      illustrate: false,
    },
    'imageTrace.paperInvert': {
      title: 'Paper Tone',
      description: 'Sets how a dark paper changes the picture. Auto flips light and dark on dark paper. Never flip keeps it. Always flip swaps it on any paper.',
      illustrate: false,
    },
    'imageTrace.regionMode': {
      title: 'Paint Regions',
      description: 'Off draws every style over the whole picture. Tone bands splits it into light, mid and shadow areas. Region map splits it by the flat colors of a second picture, up to six. Area 1 gets style 1, area 2 gets style 2, and so on.',
      illustrate: false,
    },
    'imageTrace.regionBand1': {
      title: 'Light / Mid Edge',
      description: 'Sets the darkness, in percent, where the light region ends and the mid region starts. Tone bands only.',
      illustrate: false,
    },
    'imageTrace.regionBand2': {
      title: 'Mid / Shadow Edge',
      description: 'Sets the darkness, in percent, where the mid region ends and the shadow region starts. Tone bands only.',
      illustrate: false,
    },
    'imageTrace.inkSeparation': {
      title: 'Ink Separation',
      description: 'Splits the picture into inks and draws each with its own pen. Off draws one tone. Black uses one ink, Duotone two and CMYK four. Each ink needs a pen in the Pens tab.',
      illustrate: false,
    },
    'imageTrace.registrationMarks': {
      title: 'Registration Marks',
      description: 'Draws small marks in the four corners, so the inks can be lined up when you swap pens. The picture shrinks to leave room for them.',
      illustrate: false,
    },
    'imageTrace.coverageComp': {
      title: 'Compensate Pen Coverage',
      description: 'Adjusts line spacing to the width the pen really lays down on this paper, so dark areas keep their tone and do not clog.',
      illustrate: false,
    },
    'imageTrace.residualStack': {
      title: 'Next layer only fills what is left',
      description: 'Makes each style remove the darkness it already drew, so the next style only fills what is left. Off lets every style see the full picture.',
      illustrate: false,
    },
  });
})();
