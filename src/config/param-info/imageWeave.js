/**
 * Parameter info copy for "imageWeave". See common.js for the entry schema.
 * Previews use the built-in shaded sphere, so they work without a picture.
 */
(() => {
  const G = (typeof window !== 'undefined' ? window : globalThis);
  const Vectura = (G.Vectura = G.Vectura || {});
  // Light base scenes: few lines, so only the pinned parameter changes.
  const W = { weaveStyle: 'wave', weaveLayout: 'rows', lineCount: 40, amplitude: 2.4, frequency: 3000, detail: 40, continuity: 'none', waveShape: 'sine', crossSet: false, drawWhiteAreas: true };
  const R = { weaveStyle: 'ribbon', lineCount: 36, ribbonWidth: 95, widthPasses: 3, passGap: 0.4, posterLevels: 0, reliefSource: 'none', carrierAmp: 0, secondPenOffset: 0, detail: 40 };
  const RIB = 'Ribbon and Stepped Bars styles only.';
  Object.assign((Vectura.PARAM_INFO = Vectura.PARAM_INFO || {}), {
    'imageWeave.preset': {
      title: 'Style Preset',
      description: 'Loads a ready-made Weave look, such as a tight weave, a spiral or an engraved portrait, into the settings below. Choose Custom to keep your own values.',
      illustrate: false,
    },
    'imageWeave.imageSrc': {
      title: 'Picture',
      description: 'Sets the picture to weave. Dark areas get stronger lines. With no picture, a built-in shaded sphere is used.',
      illustrate: false,
    },
    'imageWeave.weaveStyle': {
      title: 'Style',
      description: 'Wobble bends each line side to side. Engraved Ribbon swells each line into a band in dark areas. Stepped Bars builds the bands from blocks.',
      illustrate: true,
      preview: {
        base: { ...W, ...R },
        variants: [
          { label: 'Wobble', overrides: { weaveStyle: 'wave' } },
          { label: 'Engraved Ribbon', overrides: { weaveStyle: 'ribbon' } },
        ],
      },
    },
    'imageWeave.lineCount': {
      title: 'Lines',
      description: 'Sets how many lines cross the picture. Higher values give a finer weave and more pen work.',
      illustrate: false,
    },
    'imageWeave.weaveLayout': {
      title: 'Layout',
      description: 'Rows draws straight parallel lines. Spiral draws one coil that winds out from a center point. Wobble style only.',
      illustrate: true,
      preview: {
        base: { ...W, lineCount: 18 },
        variants: [
          { label: 'Rows', overrides: { weaveLayout: 'rows' } },
          { label: 'Spiral', overrides: { weaveLayout: 'spiral' } },
        ],
      },
    },
    'imageWeave.spiralCenterX': {
      title: 'Spiral Centre X',
      description: 'Sets where the spiral starts across the picture. 0 is the left edge, 0.5 the middle and 1 the right edge. Spiral layout only.',
      illustrate: false,
    },
    'imageWeave.spiralCenterY': {
      title: 'Spiral Centre Y',
      description: 'Sets where the spiral starts down the picture. 0 is the top edge, 0.5 the middle and 1 the bottom edge. Spiral layout only.',
      illustrate: false,
    },
    'imageWeave.waveShape': {
      title: 'Wave Shape',
      description: 'Sets the shape of the wobble: smooth sine, zigzag triangle, sawtooth, square steps or small loops. Wobble style only.',
      illustrate: true,
      preview: {
        base: { ...W, lineCount: 22, frequency: 500, amplitude: 3.5 },
        variants: [
          { label: 'Sine', overrides: { waveShape: 'sine' } },
          { label: 'Small Loops', overrides: { waveShape: 'loops' } },
        ],
      },
    },
    'imageWeave.crossSet': {
      title: 'Second Perpendicular Set',
      description: 'Adds a second set of lines at a right angle to the first, so the picture is woven both ways. Rows layout only.',
      illustrate: false,
    },
    'imageWeave.lineAngle': {
      title: 'Line Angle',
      description: 'Turns the direction of the lines, in degrees. At 0 the lines run left to right.',
      illustrate: false,
    },
    'imageWeave.amplitude': {
      title: 'Amplitude',
      description: 'Sets how far the lines wobble to each side, in millimeters. The wobble is strongest in dark areas and fades to straight lines in light areas. Wobble style only.',
      illustrate: true,
      preview: {
        base: W,
        variants: [
          { label: 'Amplitude 0.5', overrides: { amplitude: 0.5 } },
          { label: 'Amplitude 4', overrides: { amplitude: 4 } },
        ],
      },
    },
    'imageWeave.frequency': {
      title: 'Frequency',
      description: 'Sets how many wobbles each line has. Higher values pack the waves closer together, most of all in dark areas. Wobble style only.',
      illustrate: true,
      preview: {
        base: { ...W, lineCount: 16, amplitude: 3 },
        variants: [
          { label: 'Frequency 150', overrides: { frequency: 150 } },
          { label: 'Frequency 600', overrides: { frequency: 600 } },
        ],
      },
    },
    'imageWeave.detail': {
      title: 'Detail',
      description: 'Sets how many points are drawn along each line. Higher values follow the picture and the wave more closely and give larger files.',
      illustrate: false,
    },
    'imageWeave.continuity': {
      title: 'Continuity',
      description: 'None draws separate lines. Single joins all lines into one back-and-forth stroke. Double keeps the lines and joins the two ends of each line to the next line, like a ladder. Wobble style only.',
      illustrate: false,
    },
    'imageWeave.drawWhiteAreas': {
      title: 'Draw White Areas',
      description: 'Draws lines across the white parts of the picture too. Off leaves the white parts empty, so the lines break there. Wobble style only.',
      illustrate: true,
      preview: {
        base: { ...W, lineCount: 30, amplitude: 1.5 },
        variants: [
          { label: 'White areas on', overrides: { drawWhiteAreas: true } },
          { label: 'White areas off', overrides: { drawWhiteAreas: false } },
        ],
      },
    },
    'imageWeave.ribbonWidth': {
      title: 'Max Width',
      description: `Sets the widest a band can get, as a percent of the gap between lines. Above 100% neighboring bands overlap. ${RIB}`,
      illustrate: false,
    },
    'imageWeave.widthGamma': {
      title: 'Width Law (Gamma)',
      description: `Bends how band width follows darkness. Above 1 only the darkest areas get wide bands. Below 1 mid tones widen too. ${RIB}`,
      illustrate: false,
    },
    'imageWeave.ribbonCutoff': {
      title: 'Light Cutoff',
      description: `Leaves out bands in areas lighter than this percent of darkness. Higher values clear more of the light areas. ${RIB}`,
      illustrate: false,
    },
    'imageWeave.widthPasses': {
      title: 'Width Passes',
      description: `Sets how many parallel pen lines fill each band. Higher values give a denser, darker band. ${RIB}`,
      illustrate: true,
      preview: {
        base: { ...W, ...R, passGap: 0.6, ribbonWidth: 150 },
        variants: [
          { label: 'Passes 1', overrides: { widthPasses: 1 } },
          { label: 'Passes 5', overrides: { widthPasses: 5 } },
        ],
      },
    },
    'imageWeave.passGap': {
      title: 'Pen Gap',
      description: `Sets the distance between the pen lines inside a band, in millimeters. It never goes below 1.45 times the pen width. ${RIB}`,
      illustrate: false,
    },
    'imageWeave.posterLevels': {
      title: 'Posterize Levels',
      description: `Rounds band widths to this many steps, so the picture shows flat tone levels. The lightest step draws no band. At 0 or 1 the widths change smoothly. ${RIB}`,
      illustrate: true,
      preview: {
        base: { ...W, ...R, lineCount: 14 },
        variants: [
          { label: 'Levels 0', overrides: { posterLevels: 0 } },
          { label: 'Levels 3', overrides: { posterLevels: 3 } },
        ],
      },
    },
    'imageWeave.blockWidth': {
      title: 'Cell Width',
      description: 'Sets the length of each bar along its line, in millimeters. Smaller values give finer steps. Stepped Bars style only.',
      illustrate: false,
    },
    'imageWeave.reliefSource': {
      title: 'Relief Source',
      description: `Sets what bends the lines sideways. Tone Relief follows the picture darkness. Blurred Mask follows a softened copy. None keeps them straight. ${RIB}`,
      illustrate: false,
    },
    'imageWeave.reliefAmount': {
      title: 'Relief',
      description: `Sets how far dark areas push the lines sideways, in millimeters. Negative values push the other way. At 0 there is no bend. ${RIB}`,
      illustrate: true,
      preview: {
        base: { ...W, ...R, reliefSource: 'tone', widthPasses: 1 },
        variants: [
          { label: 'Relief 0', overrides: { reliefAmount: 0 } },
          { label: 'Relief 6', overrides: { reliefAmount: 6 } },
        ],
      },
    },
    'imageWeave.reliefBlur': {
      title: 'Mask Blur',
      description: `Sets how much the picture is softened before it bends the lines, in millimeters. Higher values give broader, smoother bends. ${RIB}`,
      illustrate: false,
    },
    'imageWeave.carrierAmp': {
      title: 'Carrier Wave',
      description: `Adds a steady ripple to every line, in millimeters. At 0 there is no ripple. Use it for a wavy texture under the picture. ${RIB}`,
      illustrate: true,
      preview: {
        base: { ...W, ...R, widthPasses: 1 },
        variants: [
          { label: 'Carrier 0', overrides: { carrierAmp: 0 } },
          { label: 'Carrier 3', overrides: { carrierAmp: 3, carrierLength: 9 } },
        ],
      },
    },
    'imageWeave.carrierLength': {
      title: 'Carrier Length',
      description: `Sets the length of one ripple along the line, in millimeters. Smaller values give tighter ripples. Needs Carrier Wave above 0. ${RIB}`,
      illustrate: false,
    },
    'imageWeave.carrierShift': {
      title: 'Carrier Row Shift',
      description: `Shifts the ripple of each line against the one before it, in degrees. At 0 all ripples line up. Needs Carrier Wave above 0. ${RIB}`,
      illustrate: false,
    },
    'imageWeave.secondPenOffset': {
      title: 'Second Pen Offset',
      description: `Draws a second copy of the lines, moved sideways by this many millimeters, for a second pen. At 0 only one copy is drawn. ${RIB}`,
      illustrate: false,
    },
    'imageWeave.brightness': {
      title: 'Brightness',
      description: 'Lightens or darkens the picture before weaving. Positive values reduce the wobble. Negative values increase it.',
      illustrate: false,
    },
    'imageWeave.contrast': {
      title: 'Contrast',
      description: 'Widens or narrows the gap between dark and light areas. Positive values make dark areas wobble more and light areas lie flatter.',
      illustrate: false,
    },
    'imageWeave.blackPoint': {
      title: 'Black Point',
      description: 'Sets the tone treated as full black, in percent. Anything darker gets the strongest weave. Higher values darken more of the picture.',
      illustrate: false,
    },
    'imageWeave.whitePoint': {
      title: 'White Point',
      description: 'Sets the tone treated as pure white, in percent. Anything lighter gets straight lines. Lower values lighten more of the picture.',
      illustrate: false,
    },
    'imageWeave.invert': {
      title: 'Invert',
      description: 'Swaps light and dark, so the lines wobble in the light areas and run straight in the dark ones.',
      illustrate: false,
    },
  });
})();
