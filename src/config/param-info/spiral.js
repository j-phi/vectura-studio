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
  });
})();
