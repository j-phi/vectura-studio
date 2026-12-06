/**
 * Parameter info copy for "horizon". See common.js for the entry schema.
 * Keys are '<type>.<paramId>' (noise rack params: 'noise.<key>').
 */
(() => {
  const G = (typeof window !== 'undefined' ? window : globalThis);
  const Vectura = (G.Vectura = G.Vectura || {});
  Object.assign((Vectura.PARAM_INFO = Vectura.PARAM_INFO || {}), {
    'horizon.horizonHeight': {
      title: 'Horizon Height',
      description: 'Sets where the horizon line sits, as a percent of the page height from the top. Higher values lower the horizon and shrink the ground.',
      illustrate: true,
      preview: {
        base: {
          horizontalLines: 12,
          noises: [],
          convergenceLines: 9,
          horizonHeight: 40,
          vanishingPointX: 50,
          horizontalSpacingMode: 'even',
          convergenceSpacingMode: 'perspective',
          terrainNoiseEnabled: false,
          terrainHeight: 0,
          floorHeight: 0,
        },
        variants: [
          {
            label: 'Height 25',
            overrides: {
              horizonHeight: 25,
            },
          },
          {
            label: 'Height 75',
            overrides: {
              horizonHeight: 75,
            },
          },
        ],
      },
    },
    'horizon.vanishingPointX': {
      title: 'Vanishing Point X',
      description: 'Sets where the convergence lines meet, as a percent of the page width from the left. 50 is centered.',
      illustrate: false,
    },
    'horizon.horizontalLines': {
      title: 'Horizontal Lines',
      description: 'Sets how many horizontal rows are drawn on the ground plane.',
      illustrate: false,
    },
    'horizon.convergenceLines': {
      title: 'Convergence Lines',
      description: 'Sets how many lines fan out from the vanishing point. At 0 only the horizontal rows are drawn.',
      illustrate: false,
    },
    'horizon.linkDensities': {
      title: 'Link Densities',
      description: 'Uses the Horizontal Lines count for the convergence lines too, so both sets always have the same number of lines.',
      illustrate: false,
    },
    'horizon.horizontalSpacingMode': {
      title: 'Horizontal Spacing',
      description: 'Chooses how rows are spaced. Even uses equal gaps, Perspective packs rows toward the horizon, and Bias lets you set the packing.',
      illustrate: true,
      preview: {
        base: {
          horizontalLines: 12,
          noises: [],
          convergenceLines: 9,
          horizonHeight: 40,
          vanishingPointX: 50,
          horizontalSpacingMode: 'even',
          convergenceSpacingMode: 'perspective',
          terrainNoiseEnabled: false,
          terrainHeight: 0,
          floorHeight: 0,
          terrainDepth: 20,
        },
        variants: [
          {
            label: 'Even',
            overrides: {
              horizontalSpacingMode: 'even',
            },
          },
          {
            label: 'Perspective',
            overrides: {
              horizontalSpacingMode: 'perspective',
            },
          },
        ],
      },
    },
    'horizon.horizontalSpacingBias': {
      title: 'Horizontal Bias',
      description: 'Packs rows toward the horizon (positive) or toward the viewer (negative). At 0 the rows are even. Only for Bias spacing.',
      illustrate: false,
    },
    'horizon.convergenceSpacingMode': {
      title: 'Convergence Spacing',
      description: 'Chooses how fan lines are spread. Perspective ends the outer lines at the bottom corners. Even and Bias also respond to Fan Reach.',
      illustrate: false,
    },
    'horizon.convergenceSpacingBias': {
      title: 'Convergence Bias',
      description: 'Packs fan lines toward the center (positive) or toward the side edges (negative). At 0 the angles are even. Only for Bias spacing.',
      illustrate: false,
    },
    'horizon.fanReach': {
      title: 'Fan Reach',
      description: 'Flattens the outer fan lines so they leave through the side edges nearer the horizon. Mostly visible above about 60. Not used by Perspective spacing.',
      illustrate: false,
    },
    'horizon.terrainDepth': {
      title: 'Terrain Depth',
      description: 'Sets where Perspective rows bunch up. Low values pack them near the horizon; high values pack them near the viewer.',
      illustrate: true,
      preview: {
        base: {
          horizontalLines: 12,
          noises: [],
          convergenceLines: 9,
          horizonHeight: 40,
          vanishingPointX: 50,
          horizontalSpacingMode: 'perspective',
          convergenceSpacingMode: 'perspective',
          terrainNoiseEnabled: false,
          terrainHeight: 0,
          floorHeight: 0,
        },
        variants: [
          {
            label: 'Depth 0',
            overrides: {
              terrainDepth: 0,
            },
          },
          {
            label: 'Depth 100',
            overrides: {
              terrainDepth: 100,
            },
          },
        ],
      },
    },
    'horizon.terrainHeight': {
      title: 'Terrain Height',
      description: 'Scales how far Center Depth, Shoulder Lift and Ridge Sharpness move the terrain. Has no effect while those three are 0.',
      illustrate: false,
    },
    'horizon.floorHeight': {
      title: 'Floor Height',
      description: 'Raises the whole terrain (positive) or lowers it (negative), as a percent of the ground height. 0 leaves it in place.',
      illustrate: false,
    },
    'horizon.skylineRelief': {
      title: 'Skyline Relief',
      description: 'Sets how much terrain relief shows near the horizon. At 0 the distant rows stay flat; at 100 they bend as much as the near rows.',
      illustrate: true,
      preview: {
        base: {
          horizontalLines: 12,
          noises: [],
          convergenceLines: 0,
          horizonHeight: 40,
          vanishingPointX: 50,
          horizontalSpacingMode: 'even',
          convergenceSpacingMode: 'perspective',
          terrainNoiseEnabled: true,
          terrainHeight: 0,
          floorHeight: 0,
          mountainAmplitude: 10,
          skylineRelief: 0,
          noiseMirror: 0,
          centerNoiseDampening: 0,
        },
        variants: [
          {
            label: 'Relief 0',
            overrides: {
              skylineRelief: 0,
            },
          },
          {
            label: 'Relief 100',
            overrides: {
              skylineRelief: 100,
            },
          },
        ],
      },
    },
    'horizon.centerWidth': {
      title: 'Center Width',
      description: 'Sets how wide the center corridor around the vanishing point is. The corridor shapes the terrain through the other Center Region settings.',
      illustrate: false,
    },
    'horizon.centerSoftness': {
      title: 'Edge Softness',
      description: 'Softens the corridor edges. At 0 the edges are hard and the valley is sharp; at 100 the slopes are smooth and gradual.',
      illustrate: false,
    },
    'horizon.centerCompress': {
      title: 'Compress at Horizon',
      description: 'Narrows the corridor toward the horizon so it tapers like a road. At 0 the corridor keeps the same width at every depth.',
      illustrate: false,
    },
    'horizon.centerDepth': {
      title: 'Center Depth',
      description: 'Sinks the center corridor into a valley. Higher values cut deeper. Scaled by Terrain Height.',
      illustrate: true,
      preview: {
        base: {
          horizontalLines: 12,
          noises: [],
          convergenceLines: 3,
          horizonHeight: 40,
          vanishingPointX: 50,
          horizontalSpacingMode: 'even',
          convergenceSpacingMode: 'perspective',
          terrainNoiseEnabled: false,
          terrainHeight: 60,
          floorHeight: 0,
          centerWidth: 30,
          centerSoftness: 60,
          centerDepth: 0,
        },
        variants: [
          {
            label: 'Depth 0',
            overrides: {
              centerDepth: 0,
            },
          },
          {
            label: 'Depth 80',
            overrides: {
              centerDepth: 80,
            },
          },
        ],
      },
    },
    'horizon.shoulderLift': {
      title: 'Shoulder Lift',
      description: 'Raises the terrain on both sides of the corridor, like hills beside a road. Scaled by Terrain Height.',
      illustrate: false,
    },
    'horizon.ridgeSharpness': {
      title: 'Ridge Sharpness',
      description: 'Adds a raised ridge along each edge of the corridor. Higher values make the ridge taller. Scaled by Terrain Height.',
      illustrate: false,
    },
    'horizon.centerNoiseDampening': {
      title: 'Noise Dampening',
      description: 'Calms the built-in mountain noise inside the corridor. At 0 the noise is untouched. It does not affect extra Noise Rack layers.',
      illustrate: false,
    },
    'horizon.terrainNoiseEnabled': {
      title: 'Enable Mountain Surface',
      description: 'Turns on the built-in mountain noise. Mountain Amplitude sets how tall the mountains are.',
      illustrate: false,
    },
    'horizon.mountainAmplitude': {
      title: 'Mountain Amplitude',
      description: 'Sets how tall the built-in mountains are. At 0 the surface stays flat. Needs Enable Mountain Surface.',
      illustrate: false,
    },
    'horizon.noiseMirror': {
      title: 'Noise Mirror',
      description: 'Blends the noise with its left-right mirror around the vanishing point. At 100 both sides match exactly.',
      illustrate: true,
      preview: {
        base: {
          horizontalLines: 12,
          noises: [],
          convergenceLines: 0,
          horizonHeight: 40,
          vanishingPointX: 50,
          horizontalSpacingMode: 'even',
          convergenceSpacingMode: 'perspective',
          terrainNoiseEnabled: true,
          terrainHeight: 0,
          floorHeight: 0,
          mountainAmplitude: 12,
          skylineRelief: 100,
          noiseMirror: 0,
          centerNoiseDampening: 0,
        },
        variants: [
          {
            label: 'Mirror 0',
            overrides: {
              noiseMirror: 0,
            },
          },
          {
            label: 'Mirror 100',
            overrides: {
              noiseMirror: 100,
            },
          },
        ],
      },
    },
  });
})();
