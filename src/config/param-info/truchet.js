/**
 * Parameter info copy for "truchet". See common.js for the entry schema.
 * Keys are '<type>.<paramId>' (noise rack params: 'noise.<key>').
 */
(() => {
  const G = (typeof window !== 'undefined' ? window : globalThis);
  const Vectura = (G.Vectura = G.Vectura || {});
  Object.assign((Vectura.PARAM_INFO = Vectura.PARAM_INFO || {}), {
    'truchet.preset': {
      title: 'Preset',
      description: 'Loads a saved set of Truchet settings in one step. Pick one close to the look you want, then adjust.',
      illustrate: false,
    },
    'truchet.tileSet': {
      title: 'Tile Set',
      description: 'Chooses the tile pattern: quarter arcs, nested arcs, diagonals, woven ribbons, or hex and triangle lattices. Tile strands join into long tracks.',
      illustrate: true,
      preview: {
        base: {
          tileSize: 30,
          tileSet: 'smith',
          placement: 'random',
          tubeMode: false,
          splitDepth: 0,
          clipShape: 'page',
          arcStyle: 'arc',
        },
        variants: [
          {
            label: 'Smith arcs',
            overrides: {
              tileSet: 'smith',
            },
          },
          {
            label: 'Hex lattice',
            overrides: {
              tileSet: 'hex',
              tileSize: 16,
            },
          },
        ],
      },
    },
    'truchet.tileSize': {
      title: 'Tile Size',
      description: 'Sets the width of each tile in millimeters. Smaller tiles give a finer pattern with more lines.',
      illustrate: false,
    },
    'truchet.arcStyle': {
      title: 'Corner Style',
      description: 'Chooses the corner shape: round arcs, straight chamfer cuts, or circuit-board bends. Not for Diagonal or Woven.',
      illustrate: true,
      preview: {
        base: {
          tileSize: 30,
          tileSet: 'smith',
          placement: 'random',
          tubeMode: false,
          splitDepth: 0,
          clipShape: 'page',
          arcStyle: 'arc',
        },
        variants: [
          {
            label: 'Round arcs',
            overrides: {
              arcStyle: 'arc',
            },
          },
          {
            label: 'Circuit bends',
            overrides: {
              arcStyle: 'circuit',
            },
          },
        ],
      },
    },
    'truchet.arcLines': {
      title: 'Lines per Arc',
      description: 'Sets how many parallel lines run along each arc. Only for Nested, Hex and Triangle sets with Tube Mode off.',
      illustrate: false,
    },
    'truchet.lineGap': {
      title: 'Line Gap',
      description: 'Sets the space between the parallel arc lines, as a percent of the tile. Needs Lines per Arc above 1.',
      illustrate: false,
    },
    'truchet.weaveMix': {
      title: 'Weave Share',
      description: 'Sets the share of hex tiles drawn as over-under weave instead of arcs. Ignored while Lines per Arc is above 1.',
      illustrate: false,
    },
    'truchet.tubeMode': {
      title: 'Draw Tracks as Tubes',
      description: 'Draws every track as a ribbon with two outlines and rounded ends, instead of a single line. Tube Width sets the ribbon width.',
      illustrate: true,
      preview: {
        base: {
          tileSize: 30,
          tileSet: 'smith',
          placement: 'random',
          tubeMode: false,
          splitDepth: 0,
          clipShape: 'page',
          arcStyle: 'arc',
        },
        variants: [
          {
            label: 'Tubes off',
            overrides: {
              tubeMode: false,
            },
          },
          {
            label: 'Tubes on',
            overrides: {
              tubeMode: true,
            },
          },
        ],
      },
    },
    'truchet.tubeWidth': {
      title: 'Tube Width',
      description: 'Sets the ribbon width as a percent of the tile size. Used by Tube Mode and Woven Ribbons.',
      illustrate: false,
    },
    'truchet.crossGap': {
      title: 'Crossing Gap',
      description: 'Sets the gap left in the lower ribbon where two ribbons cross, as a percent of the tile. Used by Woven and Hex weave tiles.',
      illustrate: false,
    },
    'truchet.placement': {
      title: 'Placement Field',
      description: 'Chooses how each tile picks its variant. Random mixes freely. Stripes, Radial and Wave make ordered bands. Noise Rack follows the noise stack.',
      illustrate: true,
      preview: {
        base: {
          tileSize: 30,
          tileSet: 'smith',
          placement: 'random',
          tubeMode: false,
          splitDepth: 0,
          clipShape: 'page',
          arcStyle: 'arc',
          fieldScale: 40,
        },
        variants: [
          {
            label: 'Random',
            overrides: {
              placement: 'random',
            },
          },
          {
            label: 'Stripes',
            overrides: {
              placement: 'stripes',
            },
          },
        ],
      },
    },
    'truchet.fieldScale': {
      title: 'Field Period',
      description: 'Sets the distance in millimeters between repeats of the Stripes, Radial or Wave pattern.',
      illustrate: false,
    },
    'truchet.fieldAngle': {
      title: 'Field Angle',
      description: 'Turns the Stripes or Wave bands by this angle in degrees.',
      illustrate: false,
    },
    'truchet.fieldWarp': {
      title: 'Wave Depth',
      description: 'Sets how strongly the Wave placement bends its bands. At 0 the bands are straight stripes.',
      illustrate: false,
    },
    'truchet.fieldBias': {
      title: 'Variant Bias',
      description: 'Makes one tile variant appear more often than the other. At 0 the mix is even. Not used by Random placement.',
      illustrate: false,
    },
    'truchet.fieldMix': {
      title: 'Random Mix',
      description: 'Replaces this share of tiles with random picks, which breaks up the ordered pattern. At 0 the pattern stays pure.',
      illustrate: false,
    },
    'truchet.splitDepth': {
      title: 'Split Depth',
      description: 'Lets tiles split into four smaller tiles, down to this many levels. At 0 no tile splits.',
      illustrate: true,
      preview: {
        base: {
          tileSize: 30,
          tileSet: 'smith',
          placement: 'random',
          tubeMode: false,
          splitDepth: 0,
          clipShape: 'page',
          arcStyle: 'arc',
          splitChance: 60,
        },
        variants: [
          {
            label: 'Depth 0',
            overrides: {
              splitDepth: 0,
            },
          },
          {
            label: 'Depth 2',
            overrides: {
              splitDepth: 2,
            },
          },
        ],
      },
    },
    'truchet.splitChance': {
      title: 'Split Chance',
      description: 'Sets the chance that a tile splits into four at each level. Needs Split Depth above 0.',
      illustrate: false,
    },
    'truchet.clipShape': {
      title: 'Clip Shape',
      description: 'Clips the pattern to a shape centered on the page. Page leaves the pattern unclipped.',
      illustrate: true,
      preview: {
        base: {
          tileSize: 30,
          tileSet: 'smith',
          placement: 'random',
          tubeMode: false,
          splitDepth: 0,
          clipShape: 'page',
          arcStyle: 'arc',
        },
        variants: [
          {
            label: 'Page',
            overrides: {
              clipShape: 'page',
            },
          },
          {
            label: 'Circle',
            overrides: {
              clipShape: 'circle',
              clipSize: 130,
            },
          },
        ],
      },
    },
    'truchet.clipSize': {
      title: 'Clip Size',
      description: 'Sets the size of the clip shape, as a percent of half the shorter page side.',
      illustrate: false,
    },
    'truchet.tileDrop': {
      title: 'Tile Drop',
      description: 'Removes this share of tiles at random, which leaves holes. At 0 every tile stays.',
      illustrate: false,
    },
    'truchet.trackDrop': {
      title: 'Track Thinning',
      description: 'Removes this share of whole tracks at random, which thins the pattern. At 0 every track stays.',
      illustrate: false,
    },
    'truchet.minTrackLength': {
      title: 'Min Track Length',
      description: 'Removes tracks shorter than this length in millimeters, so only long tracks remain. At 0 every track stays.',
      illustrate: false,
    },
  });
})();
