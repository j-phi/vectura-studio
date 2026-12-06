/**
 * Parameter info copy for "marbling". See common.js for the entry schema.
 * Keys are '<type>.<paramId>' (noise rack params: 'noise.<key>').
 */
(() => {
  const G = (typeof window !== 'undefined' ? window : globalThis);
  const Vectura = (G.Vectura = G.Vectura || {});
  // One simple ink drop, so only the tested param changes the picture.
  const ONE_DROP = [{ type: 'drop', x: -25, y: 0, radius: 20, rings: 5 }];
  Object.assign((Vectura.PARAM_INFO = Vectura.PARAM_INFO || {}), {
    'marbling.preset': {
      title: 'Preset',
      description: 'Loads a saved marbling pattern with its gestures. Choose Custom to keep your own values.',
      illustrate: false,
    },
    'marbling.segment': {
      title: 'Resample Step',
      description: 'Sets the longest straight piece, in millimeters, that each ink ring is built from. Smaller steps follow bends more closely but add many points.',
      illustrate: false,
    },
    'marbling.ringBias': {
      title: 'Ring Spacing Bias',
      description: 'Sets how the rings of each drop are spaced. At 1 they are even. Above 1 they crowd the center; below 1 they crowd the edge.',
      illustrate: true,
      preview: {
        base: { gestures: ONE_DROP, ringBias: 1, dropWobble: 0, symmetry: 'none', trayShape: 'none' },
        variants: [
          { label: 'Bias 0.5', overrides: { ringBias: 0.5 } },
          { label: 'Bias 2', overrides: { ringBias: 2 } },
        ],
      },
    },
    'marbling.dropWobble': {
      title: 'Drop Wobble',
      description: 'Makes the edge of each new drop wavy, as a percent of its radius. At 0 the drops are perfect circles.',
      illustrate: true,
      preview: {
        base: { gestures: ONE_DROP, ringBias: 1, wobbleLobes: 5, symmetry: 'none', trayShape: 'none' },
        variants: [
          { label: 'Wobble 0%', overrides: { dropWobble: 0 } },
          { label: 'Wobble 30%', overrides: { dropWobble: 30 } },
        ],
      },
    },
    'marbling.wobbleLobes': {
      title: 'Wobble Lobes',
      description: 'Sets how many bumps the wavy edge of each drop has. Only when Drop Wobble is above 0.',
      illustrate: false,
    },
    'marbling.artRotation': {
      title: 'Rotation',
      description: 'Turns the whole pattern around the page center, in degrees.',
      illustrate: false,
    },
    'marbling.artScale': {
      title: 'Scale',
      description: 'Resizes the whole pattern around the page center, in percent. 100 keeps the size; the pattern can run past the page.',
      illustrate: false,
    },
    'marbling.artOffsetX': {
      title: 'Offset X',
      description: 'Moves the whole pattern left or right, in millimeters.',
      illustrate: false,
    },
    'marbling.artOffsetY': {
      title: 'Offset Y',
      description: 'Moves the whole pattern up or down, in millimeters.',
      illustrate: false,
    },
    'marbling.symmetry': {
      title: 'Symmetry',
      description: 'Adds mirrored or rotated copies of the pattern around the page center, to build a mandala or a tiled look.',
      illustrate: true,
      preview: {
        base: { gestures: ONE_DROP, ringBias: 1, dropWobble: 0, trayShape: 'none' },
        variants: [
          { label: 'None', overrides: { symmetry: 'none' } },
          { label: 'Rotate 4-fold', overrides: { symmetry: 'rot4' } },
        ],
      },
    },
    'marbling.trayShape': {
      title: 'Tray Clip',
      description: 'Cuts the pattern at the edge of a round tray, like a marbling bath. None keeps the full page.',
      illustrate: true,
      preview: {
        base: { gestures: [{ type: 'drop', x: 0, y: 0, radius: 60, rings: 8 }], ringBias: 1, dropWobble: 0, symmetry: 'none', trayRadius: 38 },
        variants: [
          { label: 'None (page)', overrides: { trayShape: 'none' } },
          { label: 'Circle', overrides: { trayShape: 'circle' } },
        ],
      },
    },
    'marbling.trayRadius': {
      title: 'Tray Radius',
      description: 'Sets the radius of the round tray, in millimeters. Lines outside it are cut off. Only for the Circle tray clip.',
      illustrate: false,
    },
  });
})();
