/**
 * Parameter info copy for "spiral". See common.js for the entry schema.
 */
(() => {
  const G = (typeof window !== 'undefined' ? window : globalThis);
  const Vectura = (G.Vectura = G.Vectura || {});
  // Shared scene for the spiral previews: few loops and no noise, so only one setting differs.
  const SCENE = { loops: 4, res: 40, startR: 5, pulseAmp: 0 };
  Object.assign((Vectura.PARAM_INFO = Vectura.PARAM_INFO || {}), {
    'spiral.preset': {
      title: 'Preset',
      description: 'Loads a saved set of spiral values. Choose Custom to keep your own values.',
      illustrate: false,
    },
    'spiral.loops': {
      title: 'Loops',
      description: 'Sets how many full turns the spiral makes from the inner radius to the outer edge. More loops pack the lines closer.',
      illustrate: false,
    },
    'spiral.res': {
      title: 'Resolution',
      description: 'Sets how many points draw each turn. Higher values give a smoother line. With Axis Snap on, it counts points per quarter turn.',
      illustrate: false,
    },
    'spiral.startR': {
      title: 'Inner Radius',
      description: 'Sets the radius where the spiral starts, in millimeters. Higher values leave a bigger empty hole in the middle.',
      illustrate: false,
    },
    'spiral.noiseAmp': {
      title: 'Noise Amp',
      description: 'Sets how far the noise pushes the line in or out, in millimeters.',
      illustrate: false,
    },
    'spiral.noiseFreq': {
      title: 'Noise Freq',
      description: 'Sets how fast the noise changes along the line. Higher values give tighter wobbles.',
      illustrate: false,
    },
    'spiral.pulseAmp': {
      title: 'Pulse Amp',
      description: 'Makes the radius swell and shrink in a regular rhythm. At 0 the spiral stays round; higher values give a wavy, breathing edge.',
      illustrate: true,
      preview: {
        base: { ...SCENE, pulseFreq: 6 },
        noiseOverrides: { enabled: false },
        variants: [
          { label: 'Pulse 0', overrides: { pulseAmp: 0 } },
          { label: 'Pulse 0.2', overrides: { pulseAmp: 0.2 } },
        ],
      },
    },
    'spiral.pulseFreq': {
      title: 'Pulse Freq',
      description: 'Sets how many swells appear per turn. Higher values give more, smaller waves. Only for Pulse Amp above 0.',
      illustrate: false,
    },
    'spiral.angleOffset': {
      title: 'Angle Offset',
      description: 'Turns the start of the spiral by this many degrees, which rotates the whole shape.',
      illustrate: false,
    },
    'spiral.axisSnap': {
      title: 'Axis Snap',
      description: 'Places the points so one lands exactly on each axis at every quarter turn. The Resolution value then counts points per quarter turn.',
      illustrate: false,
    },
    'spiral.close': {
      title: 'Close Spiral',
      description: 'Adds two smooth curves that join the inner and outer ends of the spiral back to the nearest turn.',
      illustrate: false,
    },
    'spiral.closeFeather': {
      title: 'Close Feather',
      description: 'Sets how far the closing curves run along the line before they bend away. Higher values give wider, softer bends. Only for Close Spiral.',
      illustrate: false,
    },
    // Shape, Line Spacing and Squiggle (merged from Squiggle Spiral).
    'spiral.spacingMode': {
      title: 'Spacing By',
      description: 'Choose how the turns are spaced. Loop Count fits a set number of turns. Line Spacing sets the gap between turns in millimeters.',
      illustrate: false,
    },
    'spiral.pitch': {
      title: 'Line Spacing',
      description: 'The gap between one turn and the next, in millimeters. The spiral grows to fill the frame.',
      illustrate: false,
    },
    'spiral.sampleBy': {
      title: 'Sample By',
      description: 'Choose how points are placed. Angle uses a fixed number of points per quadrant. Arc Length places points at an even distance along the line.',
      illustrate: false,
    },
    'spiral.arcStep': {
      title: 'Arc Step',
      description: 'The distance between points along the line, in millimeters. Smaller values give a smoother line and more points.',
      illustrate: false,
    },
    'spiral.spiralShape': {
      title: 'Spiral Shape',
      description: 'The outline each turn follows. Choose Circle, Square or Rose.',
      illustrate: false,
    },
    'spiral.roseLobes': {
      title: 'Rose Lobes',
      description: 'The number of petals on a Rose spiral.',
      illustrate: false,
    },
    'spiral.roseDepth': {
      title: 'Rose Depth',
      description: 'How deep the petals cut into each turn. Zero gives a plain circle.',
      illustrate: false,
    },
    'spiral.spiralAspect': {
      title: 'Aspect (Squash)',
      description: 'Squashes the spiral into an oval. One keeps it round. Lower values make it flatter.',
      illustrate: false,
    },
    'spiral.spiralRotation': {
      title: 'Rotation',
      description: 'Turns the whole spiral shape by this angle.',
      illustrate: false,
    },
    'spiral.spiralExtent': {
      title: 'Spiral Extent',
      description: 'How much of the spiral to draw. Lower values stop the line closer to the center.',
      illustrate: false,
    },
    'spiral.centerX': {
      title: 'Center X',
      description: 'The horizontal position of the spiral center, as a percentage of the frame.',
      illustrate: false,
    },
    'spiral.centerY': {
      title: 'Center Y',
      description: 'The vertical position of the spiral center, as a percentage of the frame.',
      illustrate: false,
    },
    'spiral.carrierEnabled': {
      title: 'Squiggle',
      description: 'Adds a wave to the spiral line. The wave moves the line sideways as it runs along the path.',
      illustrate: false,
    },
    'spiral.carrierWave': {
      title: 'Squiggle Wave',
      description: 'The shape of the wave. Choose Sine, Zigzag, Square or Sawtooth.',
      illustrate: false,
    },
    'spiral.carrierWavelength': {
      title: 'Wavelength',
      description: 'The length of one wave along the line, in millimeters.',
      illustrate: false,
    },
    'spiral.carrierAmp': {
      title: 'Max Amplitude',
      description: 'The largest sideways swing of the wave, in millimeters.',
      illustrate: false,
    },
    'spiral.carrierMinAmp': {
      title: 'Min Amplitude',
      description: 'The smallest sideways swing of the wave, in millimeters. Light areas use this value.',
      illustrate: false,
    },
    'spiral.carrierDetail': {
      title: 'Squiggle Detail',
      description: 'The number of points in each wave. Higher values give a smoother wave and more points.',
      illustrate: false,
    },
    'spiral.carrierDirection': {
      title: 'Direction',
      description: 'Choose which way the wave moves the line. Across the Line pushes sideways from the path. Radial pushes toward or away from the center.',
      illustrate: false,
    },
    'spiral.carrierPhase': {
      title: 'Phase',
      description: 'Shifts the wave along the line. The value is in degrees.',
      illustrate: false,
    },
    'spiral.carrierEnvelope': {
      title: 'Amplitude From',
      description: 'Choose what sets the wave size. Constant uses one size. Picture makes dark areas swing more. Radial Ramp grows with distance from the center. Noise Rack uses the noise stack.',
      illustrate: false,
    },
    'spiral.brightness': {
      title: 'Brightness',
      description: 'Makes the picture lighter or darker before it sets the wave size.',
      illustrate: false,
    },
    'spiral.contrast': {
      title: 'Contrast',
      description: 'Increases or decreases the difference between light and dark areas of the picture.',
      illustrate: false,
    },
    'spiral.gamma': {
      title: 'Gamma',
      description: 'Changes the mid tones of the picture. Values above one lighten them.',
      illustrate: false,
    },
    'spiral.blackPoint': {
      title: 'Black Point',
      description: 'Picture tones below this level count as full black.',
      illustrate: false,
    },
    'spiral.whitePoint': {
      title: 'White Point',
      description: 'Picture tones above this level count as full white.',
      illustrate: false,
    },
    'spiral.invert': {
      title: 'Invert',
      description: 'Swaps light and dark. Light areas then swing more.',
      illustrate: false,
    },
    'spiral.imageSrc': {
      title: 'Picture',
      description: 'Loads the picture that sets the squiggle size. Dark areas get big squiggles; light areas get small ones. With no picture, a shaded sphere is used.',
      illustrate: false,
    },
  });
})();
