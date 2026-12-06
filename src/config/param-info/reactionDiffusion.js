/**
 * Parameter info copy for "reactionDiffusion". See common.js for the entry schema.
 * Keys are '<type>.<paramId>' (noise rack params: 'noise.<key>').
 */
(() => {
  const G = (typeof window !== 'undefined' ? window : globalThis);
  const Vectura = (G.Vectura = G.Vectura || {});
  Object.assign((Vectura.PARAM_INFO = Vectura.PARAM_INFO || {}), {
    'reactionDiffusion.preset': {
      title: 'Preset',
      description: 'Loads a saved set of Reaction Diffusion settings in one step. Pick one close to the look you want, then adjust.',
      illustrate: false,
    },
    'reactionDiffusion.pattern': {
      title: 'Pattern',
      description: 'Chooses the growth style: Coral, Maze, Spots or Dividing Cells. Custom lets you set Feed and Kill yourself.',
      illustrate: true,
      preview: {
        base: {
          resolution: 50,
          iterations: 900,
          pattern: 'coral',
          container: 'circle',
          containerSize: 90,
          seedMode: 'scatter',
          seedCount: 6,
          seedSize: 2,
          gradient: 'none',
          anisotropy: 0,
          contourLevels: 1,
          level: 0.22,
        },
        variants: [
          {
            label: 'Maze',
            overrides: {
              pattern: 'maze',
            },
          },
          {
            label: 'Spots',
            overrides: {
              pattern: 'spots',
            },
          },
        ],
      },
    },
    'reactionDiffusion.feed': {
      title: 'Feed',
      description: 'Sets how fast fresh chemical flows in. With Kill it decides the pattern, and small changes can switch it. Only for Custom.',
      illustrate: false,
    },
    'reactionDiffusion.kill': {
      title: 'Kill',
      description: 'Sets how fast the growing chemical is removed. With Feed it decides the pattern, and small changes can switch it. Only for Custom.',
      illustrate: false,
    },
    'reactionDiffusion.iterations': {
      title: 'Iterations',
      description: 'Sets how long the growth runs. Low values show young growth, high values show the full pattern. At 0 you see only the seeds.',
      illustrate: true,
      preview: {
        base: {
          resolution: 50,
          iterations: 900,
          pattern: 'coral',
          container: 'circle',
          containerSize: 90,
          seedMode: 'scatter',
          seedCount: 6,
          seedSize: 2,
          gradient: 'none',
          anisotropy: 0,
          contourLevels: 1,
          level: 0.22,
        },
        variants: [
          {
            label: 'Iterations 150',
            overrides: {
              iterations: 150,
            },
          },
          {
            label: 'Iterations 900',
            overrides: {
              iterations: 900,
            },
          },
        ],
      },
    },
    'reactionDiffusion.resolution': {
      title: 'Resolution',
      description: 'Sets the size of the simulation grid. Higher values give finer detail but run slower.',
      illustrate: false,
    },
    'reactionDiffusion.level': {
      title: 'Contour Level',
      description: 'Sets the chemical amount where the outline is traced. Lower values draw bigger shapes; higher values shrink them.',
      illustrate: false,
    },
    'reactionDiffusion.contourLevels': {
      title: 'Contour Levels',
      description: 'Draws this many nested outlines, each Level Spacing above the last, like a contour map.',
      illustrate: true,
      preview: {
        base: {
          resolution: 50,
          iterations: 900,
          pattern: 'coral',
          container: 'circle',
          containerSize: 90,
          seedMode: 'scatter',
          seedCount: 6,
          seedSize: 2,
          gradient: 'none',
          anisotropy: 0,
          contourLevels: 1,
          level: 0.22,
        },
        variants: [
          {
            label: '1 level',
            overrides: {
              contourLevels: 1,
            },
          },
          {
            label: '3 levels',
            overrides: {
              contourLevels: 3,
              levelSpread: 0.12,
            },
          },
        ],
      },
    },
    'reactionDiffusion.levelSpread': {
      title: 'Level Spacing',
      description: 'Sets the gap between the nested outlines. Needs Contour Levels above 1.',
      illustrate: false,
    },
    'reactionDiffusion.container': {
      title: 'Container',
      description: 'Chooses the shape the pattern grows inside. Growth stops at its wall. Page Margin fills the whole drawing area.',
      illustrate: false,
    },
    'reactionDiffusion.containerSize': {
      title: 'Container Size',
      description: 'Sets the container size as a percent of the drawing area. Not used by Page Margin.',
      illustrate: false,
    },
    'reactionDiffusion.seedMode': {
      title: 'Seeds',
      description: 'Chooses where growth starts: Center, Ring, Scatter, Lines or Grid.',
      illustrate: false,
    },
    'reactionDiffusion.seedCount': {
      title: 'Seed Count',
      description: 'Sets how many starting blobs are placed (or how many rows in Lines mode). Not used by Center.',
      illustrate: false,
    },
    'reactionDiffusion.seedSize': {
      title: 'Seed Size',
      description: 'Sets the radius of each starting blob. Larger blobs start more growth.',
      illustrate: false,
    },
    'reactionDiffusion.seed': {
      title: 'Variation (Seed)',
      description: 'Sets the random seed positions and their ragged edges. The same seed gives the same result.',
      illustrate: false,
    },
    'reactionDiffusion.gradient': {
      title: 'Feed / Kill Gradient',
      description: 'Blends the pattern across the page into the Blend To pattern. Linear changes along a direction; Radial changes from center to edge.',
      illustrate: false,
    },
    'reactionDiffusion.gradientTo': {
      title: 'Blend To',
      description: 'Sets the pattern the gradient blends into. It starts as the main Pattern and ends as this one.',
      illustrate: false,
    },
    'reactionDiffusion.gradientAngle': {
      title: 'Gradient Angle',
      description: 'Sets the direction of the linear gradient in degrees. The pattern changes along this direction.',
      illustrate: false,
    },
    'reactionDiffusion.anisotropy': {
      title: 'Anisotropy',
      description: 'Lets the chemicals spread more easily in one direction, which stretches the pattern into stripes. At 0 they spread evenly.',
      illustrate: true,
      preview: {
        base: {
          resolution: 50,
          iterations: 900,
          pattern: 'maze',
          container: 'circle',
          containerSize: 90,
          seedMode: 'scatter',
          seedCount: 6,
          seedSize: 2,
          gradient: 'none',
          anisotropy: 0,
          contourLevels: 1,
          level: 0.22,
        },
        variants: [
          {
            label: 'Anisotropy 0',
            overrides: {
              anisotropy: 0,
            },
          },
          {
            label: 'Anisotropy 0.5',
            overrides: {
              anisotropy: 0.5,
              anisoAngle: 0,
            },
          },
        ],
      },
    },
    'reactionDiffusion.anisoAngle': {
      title: 'Anisotropy Angle',
      description: 'Sets the preferred spreading direction in degrees. Needs Anisotropy above 0.',
      illustrate: false,
    },
  });
})();
