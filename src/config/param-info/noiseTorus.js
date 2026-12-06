/**
 * Parameter info copy for "noiseTorus". See common.js for the entry schema.
 * Keys are '<type>.<paramId>' (noise rack params: 'noise.<key>').
 */
(() => {
  const G = (typeof window !== 'undefined' ? window : globalThis);
  const Vectura = (G.Vectura = G.Vectura || {});
  Object.assign((Vectura.PARAM_INFO = Vectura.PARAM_INFO || {}), {
    'noiseTorus.preset': {
      title: 'Preset',
      description: 'Loads a saved set of Noise Torus settings in one step. Pick one close to the look you want, then adjust.',
      illustrate: false,
    },
    'noiseTorus.majorRadius': {
      title: 'Major Radius',
      description: 'Sets the radius of the big circle the tube follows, in millimeters. The torus is rescaled to fit, so only the ratio to Minor Radius matters.',
      illustrate: false,
    },
    'noiseTorus.minorRadius': {
      title: 'Minor Radius',
      description: 'Sets the tube thickness in millimeters. The torus is rescaled to fit, so only the ratio to Major Radius matters.',
      illustrate: false,
    },
    'noiseTorus.size': {
      title: 'Fit to Page',
      description: 'Sets how much of the drawing area the torus fills, as a percent.',
      illustrate: false,
    },
    'noiseTorus.ringDirection': {
      title: 'Ring Direction',
      description: 'Chooses which way the rings run. Tube Rings circle the tube like bagel slices. Parallel Rings run around the big loop.',
      illustrate: true,
      preview: {
        base: {
          ringCount: 24,
          ringSamples: 80,
          ringDirection: 'tube',
          hiddenBack: 'remove',
          tubeAspect: 1,
          lobes: 0,
          crossRings: false,
          noiseAmount: 0,
          rotX: 62,
          rotZ: 20,
        },
        variants: [
          {
            label: 'Tube rings',
            overrides: {
              ringDirection: 'tube',
            },
          },
          {
            label: 'Parallel rings',
            overrides: {
              ringDirection: 'parallel',
            },
          },
        ],
      },
    },
    'noiseTorus.ringCount': {
      title: 'Ring Count',
      description: 'Sets how many rings are drawn. More rings give a denser surface.',
      illustrate: false,
    },
    'noiseTorus.ringSamples': {
      title: 'Samples Per Ring',
      description: 'Sets how many points each ring has. Higher values make smoother rings but add more points.',
      illustrate: false,
    },
    'noiseTorus.rotX': {
      title: 'Tilt (X)',
      description: 'Tips the torus toward or away from you, in degrees.',
      illustrate: false,
    },
    'noiseTorus.rotY': {
      title: 'Turn (Y)',
      description: 'Turns the torus left or right around its vertical axis, in degrees.',
      illustrate: false,
    },
    'noiseTorus.rotZ': {
      title: 'Roll (Z)',
      description: 'Spins the torus flat in the picture, like turning a wheel that faces you, in degrees.',
      illustrate: false,
    },
    'noiseTorus.hiddenBack': {
      title: 'Hidden Back',
      description: 'Remove hides lines that lie behind the front of the torus. Show draws every line, as a see-through wireframe.',
      illustrate: true,
      preview: {
        base: {
          ringCount: 24,
          ringSamples: 80,
          ringDirection: 'tube',
          hiddenBack: 'remove',
          tubeAspect: 1,
          lobes: 0,
          crossRings: false,
          noiseAmount: 0,
          rotX: 62,
          rotZ: 20,
        },
        variants: [
          {
            label: 'Remove',
            overrides: {
              hiddenBack: 'remove',
            },
          },
          {
            label: 'Show',
            overrides: {
              hiddenBack: 'show',
            },
          },
        ],
      },
    },
    'noiseTorus.noiseAmount': {
      title: 'Noise Amount',
      description: 'Sets how strongly noise pushes the tube surface in and out. At 0 the torus is smooth.',
      illustrate: false,
    },
    'noiseTorus.noiseScale': {
      title: 'Default Noise Scale',
      description: 'Sets the lump size of the built-in noise. Lower values give larger, smoother lumps. Only used while the Noise Rack has no active layer.',
      illustrate: false,
    },
    'noiseTorus.seed': {
      title: 'Variation (Seed)',
      description: 'Sets the random pattern of the noise. The same seed gives the same lumps.',
      illustrate: false,
    },
    'noiseTorus.twist': {
      title: 'Twist (Turns)',
      description: 'Turns the tube cross-section this many full times around the loop. Only visible when Tube Flatness is below 1.',
      illustrate: false,
    },
    'noiseTorus.tubeAspect': {
      title: 'Tube Flatness',
      description: 'Squashes the round tube into a flat oval. At 1 the tube is round; lower values give a flatter band.',
      illustrate: true,
      preview: {
        base: {
          ringCount: 18,
          ringSamples: 80,
          ringDirection: 'parallel',
          hiddenBack: 'remove',
          tubeAspect: 1,
          lobes: 0,
          crossRings: false,
          noiseAmount: 0,
          rotX: 62,
          rotZ: 20,
        },
        variants: [
          {
            label: 'Flatness 1',
            overrides: {
              tubeAspect: 1,
            },
          },
          {
            label: 'Flatness 0.3',
            overrides: {
              tubeAspect: 0.3,
            },
          },
        ],
      },
    },
    'noiseTorus.lobes': {
      title: 'Lobes',
      description: 'Makes the big loop wavy with this many bulges. At 0 it stays a plain circle. Lobe Depth sets how far they bulge.',
      illustrate: true,
      preview: {
        base: {
          ringCount: 18,
          ringSamples: 80,
          ringDirection: 'parallel',
          hiddenBack: 'remove',
          tubeAspect: 1,
          lobes: 0,
          crossRings: false,
          noiseAmount: 0,
          rotX: 62,
          rotZ: 20,
          lobeDepth: 0.3,
        },
        variants: [
          {
            label: 'Lobes 0',
            overrides: {
              lobes: 0,
            },
          },
          {
            label: 'Lobes 5',
            overrides: {
              lobes: 5,
            },
          },
        ],
      },
    },
    'noiseTorus.lobeDepth': {
      title: 'Lobe Depth',
      description: 'Sets how far the lobes bulge in and out, as a fraction of Major Radius. Needs Lobes above 0.',
      illustrate: false,
    },
    'noiseTorus.crossRings': {
      title: 'Cross Rings (Woven Grid)',
      description: 'Adds a second set of rings that run the other way, half as many, for a woven grid look.',
      illustrate: true,
      preview: {
        base: {
          ringCount: 16,
          ringSamples: 80,
          ringDirection: 'tube',
          hiddenBack: 'show',
          tubeAspect: 1,
          lobes: 0,
          crossRings: false,
          noiseAmount: 0,
          rotX: 62,
          rotZ: 20,
        },
        variants: [
          {
            label: 'Cross rings off',
            overrides: {
              crossRings: false,
            },
          },
          {
            label: 'Cross rings on',
            overrides: {
              crossRings: true,
            },
          },
        ],
      },
    },
    'noiseTorus.centerX': {
      title: 'Center X',
      description: 'Moves the torus sideways, as a percent of the drawing area width.',
      illustrate: false,
    },
    'noiseTorus.centerY': {
      title: 'Center Y',
      description: 'Moves the torus up or down, as a percent of the drawing area height.',
      illustrate: false,
    },
  });
})();
