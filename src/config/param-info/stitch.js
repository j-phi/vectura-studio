/**
 * Parameter info copy for "stitch". See common.js for the entry schema.
 * Keys are '<type>.<paramId>' (noise rack params: 'noise.<key>').
 */
(() => {
  const G = (typeof window !== 'undefined' ? window : globalThis);
  const Vectura = (G.Vectura = G.Vectura || {});
  Object.assign((Vectura.PARAM_INFO = Vectura.PARAM_INFO || {}), {
    'stitch.preset': {
      title: 'Preset',
      description: 'Loads a saved set of Stitch settings in one step. Pick one close to the look you want, then adjust.',
      illustrate: false,
    },
    'stitch.curveType': {
      title: 'Curve Type',
      description: 'Chooses the two guide shapes the threads connect: a line pair, a circle, two arcs, a circle and a line, or a polygon.',
      illustrate: true,
      preview: {
        base: {
          curveType: 'circle',
          points: 48,
          step: 2,
          offset: 0,
          stepLayers: 1,
          threadBow: 0,
          densityFalloff: 0,
          threadDrop: 0,
          threadJitter: 0,
          repeats: 1,
          showGuides: false,
        },
        variants: [
          {
            label: 'Circle',
            overrides: {
              curveType: 'circle',
            },
          },
          {
            label: 'Line Pair',
            overrides: {
              curveType: 'linePair',
              points: 20,
              step: 1,
            },
          },
        ],
      },
    },
    'stitch.sides': {
      title: 'Sides',
      description: 'Sets how many edges the polygon guide has. Only for Polygon Edges.',
      illustrate: false,
    },
    'stitch.spread': {
      title: 'Spread',
      description: 'Sets the opening angle between the two lines or arcs in degrees. Only for Line Pair and Two Arcs.',
      illustrate: false,
    },
    'stitch.guideSize': {
      title: 'Size',
      description: 'Scales the guide shapes as a percent of the largest size that fits the page.',
      illustrate: false,
    },
    'stitch.guideRotation': {
      title: 'Rotation',
      description: 'Rotates the guide shapes and their threads around the guide center, in degrees.',
      illustrate: false,
    },
    'stitch.guideX': {
      title: 'Position X',
      description: 'Moves the guide shapes horizontally from the page center, in millimeters.',
      illustrate: false,
    },
    'stitch.guideY': {
      title: 'Position Y',
      description: 'Moves the guide shapes vertically from the page center, in millimeters.',
      illustrate: false,
    },
    'stitch.guideAspect': {
      title: 'Aspect',
      description: 'Stretches the guides horizontally. At 100 they keep their true shape; lower values narrow them and higher values widen them.',
      illustrate: false,
    },
    'stitch.showGuides': {
      title: 'Show Guide Curves',
      description: 'Draws the guide shapes as lines on top of the threads.',
      illustrate: false,
    },
    'stitch.points': {
      title: 'Points',
      description: 'Sets how many points sit on each guide. Each point starts one thread, so more points give denser threads.',
      illustrate: false,
    },
    'stitch.step': {
      title: 'Step',
      description: 'Sets the multiplier that picks each thread end. Point i on guide A joins point i x Step on guide B. On a circle, 2 draws a heart shape.',
      illustrate: true,
      preview: {
        base: {
          curveType: 'circle',
          points: 48,
          step: 2,
          offset: 0,
          stepLayers: 1,
          threadBow: 0,
          densityFalloff: 0,
          threadDrop: 0,
          threadJitter: 0,
          repeats: 1,
          showGuides: false,
        },
        variants: [
          {
            label: 'Step 2',
            overrides: {
              step: 2,
            },
          },
          {
            label: 'Step 7',
            overrides: {
              step: 7,
            },
          },
        ],
      },
    },
    'stitch.offset': {
      title: 'Offset',
      description: 'Moves every thread end along guide B by this many points. It turns or skews the whole pattern.',
      illustrate: true,
      preview: {
        base: {
          curveType: 'circle',
          points: 48,
          step: 2,
          offset: 0,
          stepLayers: 1,
          threadBow: 0,
          densityFalloff: 0,
          threadDrop: 0,
          threadJitter: 0,
          repeats: 1,
          showGuides: false,
        },
        variants: [
          {
            label: 'Offset 0',
            overrides: {
              offset: 0,
            },
          },
          {
            label: 'Offset 20',
            overrides: {
              offset: 20,
            },
          },
        ],
      },
    },
    'stitch.stepLayers': {
      title: 'Step Layers',
      description: 'Adds extra passes, each with Step raised by 1 more than the pass before. At 1 only one pass is drawn.',
      illustrate: true,
      preview: {
        base: {
          curveType: 'circle',
          points: 24,
          step: 2,
          offset: 0,
          stepLayers: 1,
          threadBow: 0,
          densityFalloff: 0,
          threadDrop: 0,
          threadJitter: 0,
          repeats: 1,
          showGuides: false,
        },
        variants: [
          {
            label: '1 layer',
            overrides: {
              stepLayers: 1,
            },
          },
          {
            label: '3 layers',
            overrides: {
              stepLayers: 3,
            },
          },
        ],
      },
    },
    'stitch.threadBow': {
      title: 'Thread Bow',
      description: 'Curves each thread into an arc. Positive values bow it one way and negative values the other. At 0 threads are straight.',
      illustrate: true,
      preview: {
        base: {
          curveType: 'circle',
          points: 48,
          step: 2,
          offset: 0,
          stepLayers: 1,
          threadBow: 0,
          densityFalloff: 0,
          threadDrop: 0,
          threadJitter: 0,
          repeats: 1,
          showGuides: false,
        },
        variants: [
          {
            label: 'Bow 0',
            overrides: {
              threadBow: 0,
            },
          },
          {
            label: 'Bow 60',
            overrides: {
              threadBow: 60,
            },
          },
        ],
      },
    },
    'stitch.threadSkip': {
      title: 'Thread Skip',
      description: 'Skips this many points between drawn threads. At 0 every point gets a thread.',
      illustrate: false,
    },
    'stitch.threadDrop': {
      title: 'Drop Threads',
      description: 'Removes this share of threads at random. At 0 every thread stays.',
      illustrate: false,
    },
    'stitch.densityFalloff': {
      title: 'Density Falloff',
      description: 'Removes threads at random, more at one end of guide A. Positive values thin the end; negative values thin the start. At 0 it is off.',
      illustrate: true,
      preview: {
        // Two arcs joined by level rungs (step -1, offset points-1), so the thinning reads clearly.
        base: {
          curveType: 'twoArcs',
          spread: 120,
          points: 40,
          step: -1,
          offset: 39,
          stepLayers: 1,
          threadBow: 0,
          densityFalloff: 0,
          threadDrop: 0,
          threadJitter: 0,
          repeats: 1,
          showGuides: false,
        },
        variants: [
          {
            label: 'Falloff 0',
            overrides: {
              densityFalloff: 0,
            },
          },
          {
            label: 'Falloff 80',
            overrides: {
              densityFalloff: 80,
            },
          },
        ],
      },
    },
    'stitch.threadJitter': {
      title: 'Thread Jitter',
      description: 'Moves the far end of each thread by a random amount along guide B. At 0 the pattern stays exact.',
      illustrate: false,
    },
    'stitch.stitchSeed': {
      title: 'Variation Seed',
      description: 'Sets the random choices for Drop Threads, Density Falloff and Thread Jitter. The same seed gives the same result.',
      illustrate: false,
    },
    'stitch.repeats': {
      title: 'Repeats',
      description: 'Draws this many copies of the pattern, each turned further by Repeat Rotation.',
      illustrate: false,
    },
    'stitch.repeatRotation': {
      title: 'Repeat Rotation',
      description: 'Sets the angle between one repeated copy and the next, in degrees. Needs Repeats above 1.',
      illustrate: false,
    },
  });
})();
