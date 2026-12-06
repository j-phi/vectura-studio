/**
 * Parameter info copy for "rainfall". See common.js for the entry schema.
 */
(() => {
  const G = (typeof window !== 'undefined' ? window : globalThis);
  const Vectura = (G.Vectura = G.Vectura || {});
  // Simple rain scene: few straight trails, no wind, no breaks, no noise, no drop heads.
  const RAIN = { count: 24, traceLength: 50, traceStep: 4, lengthJitter: 0, stepJitter: 0, turbulence: 0, gustStrength: 0, rainfallAngle: 180, angleJitter: 0, windAngle: 90, windStrength: 0, dropShape: 'none', dropFill: 'none', widthMultiplier: 1, thickeningMode: 'parallel', trailBreaks: 'none', noises: [] };
  Object.assign((Vectura.PARAM_INFO = Vectura.PARAM_INFO || {}), {
    'rainfall.preset': {
      title: 'Preset',
      description: 'Loads a saved set of Rainfall values. Choose Custom to keep your own values.',
      illustrate: false,
    },
    'rainfall.count': {
      title: 'Drop Count',
      description: 'Sets how many rain traces to draw. A trace that cannot fit on the page or in the silhouette is skipped and retried.',
      illustrate: false,
    },
    'rainfall.traceLength': {
      title: 'Trace Length',
      description: 'Sets how long each rain streak is, in millimeters. A streak stops early when it reaches the page margin.',
      illustrate: false,
    },
    'rainfall.lengthJitter': {
      title: 'Length Jitter',
      description: 'Makes each streak longer or shorter by a random amount, up to this fraction of its length. At 0 all streaks match.',
      illustrate: false,
    },
    'rainfall.traceStep': {
      title: 'Trace Step',
      description: 'Sets the distance between points along a streak, in millimeters. Large steps make bends look angular and give fewer points.',
      illustrate: false,
    },
    'rainfall.stepJitter': {
      title: 'Step Jitter',
      description: 'Varies the point spacing along each streak by a random fraction. At 0 the spacing is even.',
      illustrate: false,
    },
    'rainfall.turbulence': {
      title: 'Turbulence',
      description: 'Bends each streak sideways with a small wobble. At 0 the streaks are straight; higher values wiggle more.',
      illustrate: true,
      preview: {
        base: { ...RAIN },
        variants: [
          { label: 'Turbulence 0', overrides: { turbulence: 0 } },
          { label: 'Turbulence 1', overrides: { turbulence: 1 } },
        ],
      },
    },
    'rainfall.gustStrength': {
      title: 'Gust Strength',
      description: 'Bends the streaks with a slower, wider wave than Turbulence. Nearby streaks bend the same way. At 0 there are no gusts.',
      illustrate: false,
    },
    'rainfall.rainfallAngle': {
      title: 'Rainfall Angle',
      description: 'Sets the direction the rain falls toward, in degrees. 0 is up, 90 is right, and 180 is down. The trail extends behind each drop.',
      illustrate: true,
      preview: {
        base: { ...RAIN },
        variants: [
          { label: 'Angle 180°', overrides: { rainfallAngle: 180 } },
          { label: 'Angle 135°', overrides: { rainfallAngle: 135 } },
        ],
      },
    },
    'rainfall.angleJitter': {
      title: 'Angle Jitter',
      description: 'Turns each streak by a random angle, up to this many degrees either way. At 0 all streaks run parallel.',
      illustrate: false,
    },
    'rainfall.windAngle': {
      title: 'Wind Angle',
      description: 'Sets the direction the wind pushes the rain, in degrees. 0 is up, 90 is right, and 180 is down. Only when Wind Strength is above 0.',
      illustrate: false,
    },
    'rainfall.windStrength': {
      title: 'Wind Strength',
      description: 'Tilts the fall direction toward the wind angle. At 0 the wind has no effect; higher values tilt the rain further.',
      illustrate: true,
      preview: {
        base: { ...RAIN, windAngle: 90 },
        variants: [
          { label: 'Wind 0', overrides: { windStrength: 0 } },
          { label: 'Wind 0.8', overrides: { windStrength: 0.8 } },
        ],
      },
    },
    'rainfall.dropRotate': {
      title: 'Drop Head Rotate',
      description: 'Turns each drop head around its own center, in degrees, away from the fall direction. Only when a Droplet Shape is set.',
      illustrate: false,
    },
    'rainfall.dropSize': {
      title: 'Droplet Size',
      description: 'Sets the size of the drop head at the start of each streak, in millimeters. It also sets the gap between lines when Rain Width is above 1.',
      illustrate: false,
    },
    'rainfall.dropSizeJitter': {
      title: 'Drop Size Jitter',
      description: 'Makes each drop head bigger or smaller by a random fraction. At 0 all drop heads match. Only when a Droplet Shape is set.',
      illustrate: false,
    },
    'rainfall.dropShape': {
      title: 'Droplet Shape',
      description: 'Draws a shape at the start of each streak: a circle, a square, or a teardrop. None draws trails only.',
      illustrate: true,
      preview: {
        base: { ...RAIN, count: 12, traceLength: 30, dropSize: 4 },
        variants: [
          { label: 'None', overrides: { dropShape: 'none' } },
          { label: 'Teardrop', overrides: { dropShape: 'teardrop' } },
        ],
      },
    },
    'rainfall.dropFill': {
      title: 'Droplet Fill',
      description: 'Fills each drop head with lines, such as hatching or a spiral. None leaves the outline empty. Only when a Droplet Shape is set.',
      illustrate: true,
      preview: {
        base: { ...RAIN, count: 6, traceLength: 25, dropShape: 'circle', dropSize: 8, fillDensity: 1 },
        variants: [
          { label: 'Fill None', overrides: { dropFill: 'none' } },
          { label: 'Fill Crosshatch', overrides: { dropFill: 'crosshatch' } },
        ],
      },
    },
    'rainfall.widthMultiplier': {
      title: 'Rain Width',
      description: 'Sets how many parallel lines draw each streak. At 1 each streak is a single line.',
      illustrate: false,
    },
    'rainfall.thickeningMode': {
      title: 'Thickening Mode',
      description: 'Picks how the extra lines of a wide streak are drawn: straight copies, one zigzag line, or wavy copies. Only when Rain Width is above 1.',
      illustrate: true,
      preview: {
        base: { ...RAIN, count: 10, traceLength: 40, widthMultiplier: 3, dropSize: 4 },
        variants: [
          { label: 'Parallel', overrides: { thickeningMode: 'parallel' } },
          { label: 'Sinusoidal', overrides: { thickeningMode: 'sinusoidal' } },
        ],
      },
    },
    'rainfall.trailBreaks': {
      title: 'Trail Breaks',
      description: 'Cuts each streak into pieces with gaps. Each style changes the length of pieces and gaps along the streak. None keeps streaks whole.',
      illustrate: true,
      preview: {
        base: { ...RAIN, count: 14, breakSpacing: 8 },
        variants: [
          { label: 'None', overrides: { trailBreaks: 'none' } },
          { label: 'Dashes', overrides: { trailBreaks: 'dashes' } },
        ],
      },
    },
    'rainfall.breakRandomness': {
      title: 'Break Randomness',
      description: 'Varies the length of each piece and gap by a random amount. At 0 the breaks follow the style exactly. Only when Trail Breaks is on.',
      illustrate: false,
    },
    'rainfall.breakSpacing': {
      title: 'Break Spacing',
      description: 'Sets the base length of a piece or gap, in millimeters. The break style scales it. Only when Trail Breaks is on.',
      illustrate: false,
    },
    'rainfall.breakLengthJitter': {
      title: 'Length Randomization',
      description: 'Varies the length of each drawn piece by a random fraction. At 0 the pieces follow the style. Only when Trail Breaks is on.',
      illustrate: false,
    },
    'rainfall.breakWidthJitter': {
      title: 'Width Randomization',
      description: 'Varies the length of each gap by a random fraction. At 0 the gaps follow the style. Only when Trail Breaks is on.',
      illustrate: false,
    },
    'rainfall.silhouette': {
      title: 'Silhouette Image',
      description: 'Keeps the rain inside the solid area of an image. Streaks start there and stop at its edge.',
      illustrate: false,
    },
    'rainfall.silhouetteWidth': {
      title: 'Silhouette Width',
      description: 'Sets the width of each silhouette image tile, in millimeters.',
      illustrate: false,
    },
    'rainfall.silhouetteHeight': {
      title: 'Silhouette Height',
      description: 'Sets the height of each silhouette image tile, in millimeters.',
      illustrate: false,
    },
    'rainfall.silhouetteTilesX': {
      title: 'Tiling X',
      description: 'Sets how many copies of the silhouette sit side by side across the page.',
      illustrate: false,
    },
    'rainfall.silhouetteTilesY': {
      title: 'Tiling Y',
      description: 'Sets how many copies of the silhouette sit stacked down the page.',
      illustrate: false,
    },
    'rainfall.silhouetteSpacing': {
      title: 'Tile Spacing',
      description: 'Sets the gap between silhouette tiles, in millimeters.',
      illustrate: false,
    },
    'rainfall.silhouetteOffsetX': {
      title: 'Offset X',
      description: 'Moves the whole silhouette tile grid left or right, in millimeters.',
      illustrate: false,
    },
    'rainfall.silhouetteOffsetY': {
      title: 'Offset Y',
      description: 'Moves the whole silhouette tile grid up or down, in millimeters.',
      illustrate: false,
    },
    'rainfall.silhouetteInvert': {
      title: 'Invert Silhouette',
      description: 'Swaps the areas: rain falls outside the image shape instead of inside it.',
      illustrate: false,
    },
    'rainfall.noiseApply': {
      title: 'Noise Target',
      description: 'Picks what the Noise Rack pushes sideways: the trails, the drop heads, or both.',
      illustrate: false,
    },
  });
})();
