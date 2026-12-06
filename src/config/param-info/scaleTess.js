/**
 * Parameter info copy for "scaleTess". See common.js for the entry schema.
 * Keys are '<type>.<paramId>' (noise rack params: 'noise.<key>').
 */
(() => {
  const G = (typeof window !== 'undefined' ? window : globalThis);
  const Vectura = (G.Vectura = G.Vectura || {});
  Object.assign((Vectura.PARAM_INFO = Vectura.PARAM_INFO || {}), {
    'scaleTess.preset': {
      title: 'Preset',
      description: 'Loads a saved set of Scale Tessellation settings in one step. Pick one close to the look you want, then adjust.',
      illustrate: false,
    },
    'scaleTess.mode': {
      title: 'Tile Mode',
      description: 'Chooses the tile type. Fish Scales and Wave Fans stack overlapping arcs. Hex String Fan draws straight threads on hex tiles.',
      illustrate: true,
      preview: {
        base: {
          mode: 'scales',
          tileSize: 60,
          arcsPerTile: 2,
          rowStagger: 0.5,
          baseCurve: 'round',
          fanSweep: 180,
          occlusionOrder: 'topDown',
          erosion: 0,
          ringGrowth: 1,
          fanTurn: 60,
          threads: 4,
        },
        variants: [
          {
            label: 'Fish Scales',
            overrides: {
              mode: 'scales',
            },
          },
          {
            label: 'Hex String Fan',
            overrides: {
              mode: 'hexFan',
            },
          },
        ],
      },
    },
    'scaleTess.tileSize': {
      title: 'Tile Size',
      description: 'Sets the width of each tile in millimeters. Smaller tiles give a finer pattern.',
      illustrate: false,
    },
    'scaleTess.rowStagger': {
      title: 'Row Stagger',
      description: 'Shifts every other row sideways, as a fraction of the tile width. At 0.5 the rows interlock; at 0 they line up.',
      illustrate: false,
    },
    'scaleTess.arcsPerTile': {
      title: 'Arcs per Tile',
      description: 'Sets how many concentric arcs are drawn in each scale or fan.',
      illustrate: false,
    },
    'scaleTess.baseCurve': {
      title: 'Scale Shape',
      description: 'Chooses the arc outline: Round, Pointed, Scalloped (four lobes with cusps) or Dented (a heart-like dip at the crown).',
      illustrate: true,
      preview: {
        base: {
          mode: 'scales',
          tileSize: 60,
          arcsPerTile: 3,
          rowStagger: 0.5,
          baseCurve: 'round',
          fanSweep: 180,
          occlusionOrder: 'topDown',
          erosion: 0,
          ringGrowth: 1,
          fanTurn: 60,
          threads: 4,
        },
        variants: [
          {
            label: 'Round',
            overrides: {
              baseCurve: 'round',
            },
          },
          {
            label: 'Scalloped',
            overrides: {
              baseCurve: 'scalloped',
            },
          },
        ],
      },
    },
    'scaleTess.fanSweep': {
      title: 'Fan Sweep',
      description: 'Sets how many degrees each arc spans. At 180 each arc is a half circle; at 360 it closes into a full circle.',
      illustrate: true,
      preview: {
        base: {
          mode: 'scales',
          tileSize: 70,
          arcsPerTile: 2,
          rowStagger: 0.5,
          baseCurve: 'round',
          fanSweep: 180,
          occlusionOrder: 'off',
          erosion: 0,
          ringGrowth: 1,
          fanTurn: 60,
          threads: 4,
        },
        variants: [
          {
            label: 'Sweep 90',
            overrides: {
              fanSweep: 90,
            },
          },
          {
            label: 'Sweep 300',
            overrides: {
              fanSweep: 300,
            },
          },
        ],
      },
    },
    'scaleTess.fanRibs': {
      title: 'Fan Ribs',
      description: 'Sets how many straight spokes cross the arcs in Wave Fans mode. At 0 only arcs are drawn.',
      illustrate: false,
    },
    'scaleTess.occlusionOrder': {
      title: 'Occlusion Order',
      description: 'Chooses which rows sit in front and hide the arcs behind them. No Hiding draws every arc through its neighbors.',
      illustrate: true,
      preview: {
        base: {
          mode: 'scales',
          tileSize: 60,
          arcsPerTile: 2,
          rowStagger: 0.5,
          baseCurve: 'round',
          fanSweep: 180,
          occlusionOrder: 'topDown',
          erosion: 0,
          ringGrowth: 1,
          fanTurn: 60,
          threads: 4,
        },
        variants: [
          {
            label: 'Top rows in front',
            overrides: {
              occlusionOrder: 'topDown',
            },
          },
          {
            label: 'No hiding',
            overrides: {
              occlusionOrder: 'off',
            },
          },
        ],
      },
    },
    'scaleTess.dotRing': {
      title: 'Dotted Outer Ring',
      description: 'Adds a ring of small dots just outside the outer arc of each scale or fan.',
      illustrate: false,
    },
    'scaleTess.dotSize': {
      title: 'Dot Size',
      description: 'Sets the radius of each dot in millimeters. Needs Dotted Outer Ring.',
      illustrate: false,
    },
    'scaleTess.dotCount': {
      title: 'Dots per Ring',
      description: 'Sets how many dots sit on each ring. Needs Dotted Outer Ring.',
      illustrate: false,
    },
    'scaleTess.threads': {
      title: 'Threads per Fan',
      description: 'Sets how many straight threads each hex fan draws between its two edges. More threads give a denser fan.',
      illustrate: false,
    },
    'scaleTess.fansPerTile': {
      title: 'Fans per Tile',
      description: 'Sets how many fans each hex tile carries. Two fans use opposite corners; three use every other corner.',
      illustrate: false,
    },
    'scaleTess.fanTurn': {
      title: 'Fan Turn per Tile',
      description: 'Turns the fan corner by this angle from one tile to the next. At None every fan points the same way; 60 makes a pinwheel.',
      illustrate: false,
    },
    'scaleTess.penCycle': {
      title: 'Pen Cycle',
      description: 'Spreads tiles across this many pens in turn. At 1 every tile uses one pen. Needs at least two pens in the document.',
      illustrate: false,
    },
    'scaleTess.erosion': {
      title: 'Erosion',
      description: 'Drops tiles from one side of the page, with a rough edge. At 0 every tile stays; higher values remove more of the page.',
      illustrate: true,
      preview: {
        base: {
          mode: 'scales',
          tileSize: 60,
          arcsPerTile: 2,
          rowStagger: 0.5,
          baseCurve: 'round',
          fanSweep: 180,
          occlusionOrder: 'topDown',
          erosion: 0,
          ringGrowth: 1,
          fanTurn: 60,
          threads: 4,
          erosionAngle: 0,
          erosionNoise: 0,
        },
        variants: [
          {
            label: 'Erosion 0',
            overrides: {
              erosion: 0,
            },
          },
          {
            label: 'Erosion 0.5',
            overrides: {
              erosion: 0.5,
            },
          },
        ],
      },
    },
    'scaleTess.erosionAngle': {
      title: 'Erosion Direction',
      description: 'Sets which side of the page loses tiles first, in degrees. 90 erodes from the bottom and 0 from the right.',
      illustrate: false,
    },
    'scaleTess.erosionNoise': {
      title: 'Erosion Noise Mix',
      description: 'Roughens the erosion edge with the Noise Rack. At 0 the edge is a clean straight line.',
      illustrate: false,
    },
    'scaleTess.fanAngle': {
      title: 'Fan Direction',
      description: 'Turns every scale or fan around its center by this angle in degrees. At 0 they point up.',
      illustrate: false,
    },
    'scaleTess.ringGrowth': {
      title: 'Arc Spacing Curve',
      description: 'Changes how arcs are spaced inside a cell. At 1 the spacing is even. Above 1 the inner arcs pack together; below 1 the outer arcs do.',
      illustrate: true,
      preview: {
        base: {
          mode: 'scales',
          tileSize: 60,
          arcsPerTile: 3,
          rowStagger: 0.5,
          baseCurve: 'round',
          fanSweep: 180,
          occlusionOrder: 'topDown',
          erosion: 0,
          ringGrowth: 1,
          fanTurn: 60,
          threads: 4,
        },
        variants: [
          {
            label: 'Curve 0.5',
            overrides: {
              ringGrowth: 0.5,
            },
          },
          {
            label: 'Curve 2',
            overrides: {
              ringGrowth: 2,
            },
          },
        ],
      },
    },
    'scaleTess.sizeJitter': {
      title: 'Size Jitter',
      description: 'Varies the size of each cell at random. At 0 all cells have the same size.',
      illustrate: false,
    },
    'scaleTess.angleJitter': {
      title: 'Turn Jitter',
      description: 'Turns each cell by a random angle, up to this many degrees. At 0 all cells point the same way.',
      illustrate: false,
    },
  });
})();
