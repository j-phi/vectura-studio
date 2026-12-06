/**
 * Parameter info copy for "squiggleSpiral". See common.js for the entry schema.
 * Keys are '<type>.<paramId>' (noise rack params: 'noise.<key>').
 */
(() => {
  const G = (typeof window !== 'undefined' ? window : globalThis);
  const Vectura = (G.Vectura = G.Vectura || {});
  // Small, quick scene: a loose spiral with a gentle squiggle.
  const B = { spacing: 6, frequency: 3, detail: 12, maxAmplitude: 1.8, amplitudeSource: 'radial', contrast: 0 };
  const V = (label, overrides) => ({ label, overrides });
  Object.assign((Vectura.PARAM_INFO = Vectura.PARAM_INFO || {}), {
    'squiggleSpiral.preset': {
      title: 'Preset',
      description: 'Loads a saved set of settings for this algorithm. It replaces the current values of this layer.',
      illustrate: false,
    },
    'squiggleSpiral.spacing': {
      title: 'Spacing',
      description: 'Sets the distance between neighbouring turns of the spiral in millimeters. Higher values give fewer, wider turns.',
      illustrate: false,
    },
    'squiggleSpiral.startRadius': {
      title: 'Start Radius',
      description: 'Sets the radius where the spiral begins, in millimeters. At 0 the spiral starts at a point; higher values leave a hole in the middle.',
      illustrate: false,
    },
    'squiggleSpiral.centerX': {
      title: 'Center X',
      description: 'Moves the spiral center across the drawing area, from 0% (left) to 100% (right). The spiral stops at the nearest page edge.',
      illustrate: false,
    },
    'squiggleSpiral.centerY': {
      title: 'Center Y',
      description: 'Moves the spiral center down the drawing area, from 0% (top) to 100% (bottom). The spiral stops at the nearest page edge.',
      illustrate: false,
    },
    'squiggleSpiral.frequency': {
      title: 'Squiggle Frequency',
      description: 'Sets how many squiggle waves fit in each centimeter of line. Higher values give tighter, busier waves.',
      illustrate: false,
    },
    'squiggleSpiral.maxAmplitude': {
      title: 'Max Amplitude',
      description: 'Sets the tallest squiggle in millimeters. It is used where the tone is darkest. At 0 the line is a plain spiral.',
      illustrate: false,
    },
    'squiggleSpiral.minAmplitude': {
      title: 'Min Amplitude',
      description: 'Sets the smallest squiggle in millimeters. It is used where the tone is lightest. Raise it so light areas still wiggle.',
      illustrate: false,
    },
    'squiggleSpiral.detail': {
      title: 'Squiggle Detail',
      description: 'Sets how many points draw each squiggle wave. Higher values give smoother waves but more points to plot.',
      illustrate: false,
    },
    'squiggleSpiral.squiggleWave': {
      title: 'Squiggle Wave',
      description: 'Picks the wave shape of the squiggle: smooth sine, pointed zigzag, flat-topped square, or sawtooth with a sudden drop.',
      illustrate: true,
      preview: {
        base: { ...B, spacing: 9, maxAmplitude: 3, frequency: 1.5, detail: 24 },
        variants: [V('Sine', { squiggleWave: 'sine' }), V('Sawtooth', { squiggleWave: 'saw' })],
      },
    },
    'squiggleSpiral.amplitudeSource': {
      title: 'Amplitude From',
      description: 'Picks what sets the squiggle size. Picture uses dark and light areas, Radial Ramp grows the squiggle outward, and Noise uses a smooth random field.',
      illustrate: true,
      preview: {
        base: { ...B, contrast: 60, maxAmplitude: 3, spacing: 7, frequency: 2 },
        variants: [V('Radial Ramp', { amplitudeSource: 'radial' }), V('Picture', { amplitudeSource: 'image' })],
      },
    },
    'squiggleSpiral.imageSrc': {
      title: 'Picture',
      description: 'Sets the picture that controls the squiggle size. Dark areas get big squiggles and light areas get small ones. With no picture, a shaded sphere is used.',
      illustrate: false,
    },
    'squiggleSpiral.noiseScale': {
      title: 'Noise Scale',
      description: 'Sets how fast the noise changes across the page. Lower values give broad, smooth patches; higher values give small, busy ones.',
      illustrate: false,
    },
    'squiggleSpiral.noiseSeed': {
      title: 'Noise Seed',
      description: 'Picks a different noise pattern for the squiggle size. It also changes the wobble pattern of the spiral line.',
      illustrate: false,
    },
    'squiggleSpiral.brightness': {
      title: 'Brightness',
      description: 'Lightens (positive) or darkens (negative) the tone before the squiggle is sized. Lighter tones give smaller squiggles.',
      illustrate: false,
    },
    'squiggleSpiral.contrast': {
      title: 'Contrast',
      description: 'Spreads tones apart (positive) or squeezes them together (negative) around mid-gray before the squiggle is sized.',
      illustrate: false,
    },
    'squiggleSpiral.gamma': {
      title: 'Gamma',
      description: 'Bends the midtones. Values above 1 lighten them and give smaller squiggles; values below 1 darken them.',
      illustrate: false,
    },
    'squiggleSpiral.blackPoint': {
      title: 'Black Point',
      description: 'Sets the tone level that counts as pure black. Tones darker than this all get the biggest squiggle.',
      illustrate: false,
    },
    'squiggleSpiral.whitePoint': {
      title: 'White Point',
      description: 'Sets the tone level that counts as pure white. Tones lighter than this all get the smallest squiggle.',
      illustrate: false,
    },
    'squiggleSpiral.invert': {
      title: 'Invert',
      description: 'Swaps light and dark, so light areas get the big squiggles.',
      illustrate: false,
    },
    'squiggleSpiral.spiralShape': {
      title: 'Spiral Shape',
      description: 'Picks the outline that the spiral follows: circle, square, or a lobed rose.',
      illustrate: true,
      preview: {
        base: { ...B, maxAmplitude: 0.8 },
        variants: [V('Circle', { spiralShape: 'circle' }), V('Square', { spiralShape: 'square' })],
      },
    },
    'squiggleSpiral.roseLobes': {
      title: 'Rose Lobes',
      description: 'Sets how many bumps the rose outline has around each turn. Only for the Rose shape.',
      illustrate: false,
    },
    'squiggleSpiral.roseDepth': {
      title: 'Rose Depth',
      description: 'Sets how far the rose lobes bulge in and out. At 0 the turns are plain circles. Only for the Rose shape.',
      illustrate: true,
      preview: {
        base: { ...B, maxAmplitude: 0.8, spiralShape: 'rose', roseLobes: 6 },
        variants: [V('Depth 0', { roseDepth: 0 }), V('Depth 0.4', { roseDepth: 0.4 })],
      },
    },
    'squiggleSpiral.spiralAspect': {
      title: 'Aspect (Squash)',
      description: 'Squashes the spiral into an oval by shrinking its height. At 1 the spiral is round; lower values flatten it.',
      illustrate: true,
      preview: {
        base: { ...B, maxAmplitude: 0.8 },
        variants: [V('Aspect 1', { spiralAspect: 1 }), V('Aspect 0.5', { spiralAspect: 0.5 })],
      },
    },
    'squiggleSpiral.spiralRotation': {
      title: 'Rotation',
      description: 'Turns the whole spiral outline in degrees. It matters most for squashed ovals, squares and roses.',
      illustrate: false,
    },
    'squiggleSpiral.spiralExtent': {
      title: 'Spiral Extent',
      description: 'Sets how far the spiral grows toward the page edge. At 100% it reaches the edge; lower values stop it sooner.',
      illustrate: false,
    },
    'squiggleSpiral.wobble': {
      title: 'Wobble',
      description: 'Pushes the spiral line in and out with smooth random noise, up to this many millimeters. At 0 the turns are even.',
      illustrate: true,
      preview: {
        base: { ...B, maxAmplitude: 0.6 },
        variants: [V('Wobble 0', { wobble: 0 }), V('Wobble 4', { wobble: 4 })],
      },
    },
  });
})();
