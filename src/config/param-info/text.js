/**
 * Parameter info copy for "text". See common.js for the entry schema.
 * Previews use the built-in single-line font, fit to the frame.
 */
(() => {
  const G = (typeof window !== 'undefined' ? window : globalThis);
  const Vectura = (G.Vectura = G.Vectura || {});
  const base = { text: 'Vectura', font: 'sans', fitToFrame: true, fillRatio: 0.85, outlineStroke: true, outlineThickness: 1, jitter: 0, offsetX: 0, offsetY: 0 };
  Object.assign((Vectura.PARAM_INFO = Vectura.PARAM_INFO || {}), {
    'text.preset': {
      title: 'Preset',
      description: 'Loads a saved set of text settings in one step. Pick one close to the look you want, then adjust.',
      illustrate: false,
    },
    'text.text': {
      title: 'Text',
      description: 'Sets the words to draw. Press Enter to start a new line.',
      illustrate: false,
    },
    'text.font': {
      title: 'Font',
      description: 'Picks the typeface. Built-in faces plot as single pen lines; web fonts plot their letter outlines and can be filled.',
      illustrate: false,
    },
    'text.align': {
      title: 'Align',
      description: 'Sets how lines sit against each other and the frame: flush left, centered, or flush right.',
      illustrate: true,
      preview: { base: { ...base, text: 'Short\nA longer line', fillRatio: 0.7 }, variants: [
        { label: 'Left', overrides: { align: 'left' } },
        { label: 'Right', overrides: { align: 'right' } },
      ] },
    },
    'text.fitToFrame': {
      title: 'Fit to Frame',
      description: 'Scales the text to fill the drawing area. Turn it off to set the size yourself with Size.',
      illustrate: false,
    },
    'text.fillRatio': {
      title: 'Frame Fill',
      description: 'Sets how much of the drawing area the fitted text covers. 1 reaches the edges; lower values leave a margin.',
      illustrate: false,
    },
    'text.fontSize': {
      title: 'Size',
      description: 'Sets the letter size in millimeters. Only used when Fit to Frame is off.',
      illustrate: false,
    },
    'text.tracking': {
      title: 'Letter Spacing',
      description: 'Adds space between letters (positive) or pulls them closer (negative). At 0 the font spacing is used.',
      illustrate: false,
    },
    'text.lineHeight': {
      title: 'Line Height',
      description: 'Sets the distance between lines as a multiple of the letter size. Higher values spread the lines apart.',
      illustrate: false,
    },
    'text.offsetX': {
      title: 'Offset X',
      description: 'Moves the text horizontally, in millimeters, after it is laid out.',
      illustrate: false,
    },
    'text.offsetY': {
      title: 'Offset Y',
      description: 'Moves the text vertically, in millimeters, after it is laid out.',
      illustrate: false,
    },
    'text.jitter': {
      title: 'Hand Jitter',
      description: 'Adds a small random wobble to every point of the letters, like a shaky hand. At 0 the lines are clean.',
      illustrate: true,
      preview: { base, variants: [
        { label: 'Jitter 0', overrides: { jitter: 0 } },
        { label: 'Jitter 1.5', overrides: { jitter: 1.5 } },
      ] },
    },
    'text.outlineStroke': {
      title: 'Stroke Outline',
      description: 'Draws the letter outline itself. Turn it off, with Fill on, to draw fill only.',
      illustrate: false,
    },
    'text.outlineThickness': {
      title: 'Outline Weight',
      description: 'Makes the lines heavier by drawing extra pen passes next to each other. 1 is a single pen line.',
      illustrate: true,
      preview: { base, variants: [
        { label: 'Weight 1', overrides: { outlineThickness: 1 } },
        { label: 'Weight 3', overrides: { outlineThickness: 3 } },
      ] },
    },
    'text.thickeningMode': {
      title: 'Thickening Mode',
      description: 'Sets how the extra weight is drawn: side-by-side parallel passes, a wavy ribbon, or one continuous snaking stroke. Needs Outline Weight above 1.',
      illustrate: false,
    },
    'text.inkOverlap': {
      title: 'Ink Overlap',
      description: 'Sets how much neighboring heavy-weight passes overlap, as a percent of pen width. 0% just touches; higher values leave fewer gaps. Built-in fonts, Parallel mode.',
      illustrate: false,
    },
    'text.mergeOverlaps': {
      title: 'Merge Overlaps',
      description: 'Joins overlapping letter outlines into one clean contour, so lines never cross where letters touch. Web fonts only.',
      illustrate: false,
    },
    'text.bezierOutline': {
      title: 'Bezier Curves',
      description: 'Keeps the web font curves as smooth curves instead of many short straight segments. Web fonts only, with Merge Overlaps off and no jitter.',
      illustrate: false,
    },
    'text.smoothing': {
      title: 'Smoothness',
      description: 'Sets how finely curves are sampled. Higher values add more points for smoother curves. Web fonts only, with Merge Overlaps off.',
      illustrate: false,
    },
    'text.plotOrder': {
      title: 'Plot Order',
      description: 'Sets the order the pen draws the paths. Left to Right moves across the line with little travel; Natural keeps the layout order.',
      illustrate: false,
    },
    'text.fillEnabled': {
      title: 'Enable Fill',
      description: 'Fills the inside of each letter with a pattern such as hatch or dots. Holes in letters like O and A stay empty. Web fonts only.',
      illustrate: false,
    },
  });
})();
