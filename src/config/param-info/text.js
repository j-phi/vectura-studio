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
    'text.vScale': {
      title: 'V-Scale',
      description: 'Stretches or squashes the letters vertically, as a percent. 100 keeps the font height; 200 doubles it.',
      illustrate: true,
      preview: { base, variants: [
        { label: 'Scale 100%', overrides: { vScale: 100 } },
        { label: 'Scale 160%', overrides: { vScale: 160 } },
      ] },
    },
    'text.hScale': {
      title: 'H-Scale',
      description: 'Stretches or squashes the letters horizontally, as a percent. It also changes the space each letter takes. 100 keeps the font width.',
      illustrate: true,
      preview: { base, variants: [
        { label: 'Scale 100%', overrides: { hScale: 100 } },
        { label: 'Scale 160%', overrides: { hScale: 160 } },
      ] },
    },
    'text.kernPairs': {
      title: 'Kerning',
      description: 'Adds space (positive) or removes space (negative) between the two letters at the text cursor. Click between two letters while typing to edit it.',
      illustrate: false,
    },
    'text.baselineShift': {
      title: 'Baseline',
      description: 'Raises the whole text block by this many millimeters. Negative values lower it.',
      illustrate: false,
    },
    'text.charRotation': {
      title: 'Character Rotation',
      description: 'Turns each letter about its own center by this angle, in degrees. At 0 the letters stay upright.',
      illustrate: true,
      preview: { base, variants: [
        { label: 'Rotation 0°', overrides: { charRotation: 0 } },
        { label: 'Rotation 25°', overrides: { charRotation: 25 } },
      ] },
    },
    'text.indentLeft': {
      title: 'Left Indent',
      description: 'Moves every line in from the left edge, in millimeters. The text wraps earlier to make room.',
      illustrate: false,
    },
    'text.indentRight': {
      title: 'Right Indent',
      description: 'Moves every line in from the right edge, in millimeters. The text wraps earlier to make room.',
      illustrate: false,
    },
    'text.indentFirst': {
      title: 'First-Line Indent',
      description: 'Moves the first line of each paragraph in from the left edge, in millimeters. A paragraph ends where you press Enter.',
      illustrate: false,
    },
    'text.spaceBefore': {
      title: 'Space Before',
      description: 'Adds vertical space above each paragraph, in millimeters. A paragraph ends where you press Enter.',
      illustrate: false,
    },
    'text.spaceAfter': {
      title: 'Space After',
      description: 'Adds vertical space below each paragraph, in millimeters. A paragraph ends where you press Enter.',
      illustrate: false,
    },
    'text.fillInset': {
      title: 'Fill Inset Distance',
      description: 'Pulls the fill pattern away from the letter outline by this distance, in millimeters. Only when Inset fill from edge is on.',
      illustrate: false,
    },
    'text.strikethroughOffset': {
      title: 'Strike Height',
      description: 'Moves the strikethrough line up (positive) or down (negative), in millimeters, from the middle of the lowercase letters.',
      illustrate: false,
    },
    'text.strikethroughThickness': {
      title: 'Strike Weight',
      description: 'Sets the strikethrough weight as a number of pen passes. At 1 the line is drawn once.',
      illustrate: false,
    },
    'text.underlineOffset': {
      title: 'Underline Position',
      description: 'Moves the underline down (positive) or up (negative) from the baseline, in millimeters.',
      illustrate: false,
    },
    'text.underlineThickness': {
      title: 'Underline Weight',
      description: 'Sets the underline weight as a number of pen passes. At 1 the line is drawn once.',
      illustrate: false,
    },
    'text.underlineBreakGap': {
      title: 'Underline Break Padding',
      description: 'Sets the gap, in millimeters, left in the underline around letter parts that cross it. Only when Descender Breaks is on.',
      illustrate: false,
    },
    'text.boldOffset': {
      title: 'Bold Offset',
      description: 'Sets the gap, in millimeters, between the two passes that make the Bold style. At 0 it uses one pen width. Built-in fonts only.',
      illustrate: false,
    },
    'text.italicAngle': {
      title: 'Italic Angle',
      description: 'Sets the slant of the Italic style, in degrees. Negative values lean backward. Built-in fonts only.',
      illustrate: true,
      preview: { base, variants: [
        { label: 'Angle 0°', overrides: { fontItalic: true, italicAngle: 0 } },
        { label: 'Angle 25°', overrides: { fontItalic: true, italicAngle: 25 } },
      ] },
    },
    'text.signatureInset': {
      title: 'Signature Inset',
      description: 'Sets how far the signature sits in from the sheet corner, in millimeters. Only in Signature mode.',
      illustrate: false,
    },
    'text.signaturePadding': {
      title: 'Knockout Padding',
      description: 'Sets the clear space around each signature line, in millimeters. Lines of other layers inside it are removed. Only when the signature knocks out lines behind it.',
      illustrate: false,
    },
    'text.nibWidth': {
      title: 'Nib Width',
      description: 'Sets the width of the flat nib, in millimeters. Strokes across the nib look this wide; strokes along it look like hairlines. Only with Broad Nib on.',
      illustrate: false,
    },
    'text.nibAngle': {
      title: 'Nib Angle',
      description: 'Sets the angle of the flat nib, in degrees. About 40° gives the thick and thin strokes of italic hands. Only with Broad Nib on.',
      illustrate: false,
    },
  });
})();
