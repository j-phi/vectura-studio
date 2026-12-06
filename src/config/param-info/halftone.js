/**
 * Parameter info copy for "halftone" (Dotscreen). See common.js for the entry schema.
 * Previews use the built-in shaded sphere (no picture needed), with a coarse screen so the
 * thumbnail stays under the path cap.
 */
(() => {
  const G = (typeof window !== 'undefined' ? window : globalThis);
  const Vectura = (G.Vectura = G.Vectura || {});
  const coarse = { dotSpacing: 9, maxDotSize: 8, minDotSize: 0, dotJitter: 0, dotSpin: 0, dotSpinAmount: 0, dotShape: 'circle', dotGrid: 'square', smartEdges: false, glyphMode: false, noises: [] };
  const pv = (extra, variants) => ({ base: { ...coarse, ...extra }, variants });
  Object.assign((Vectura.PARAM_INFO = Vectura.PARAM_INFO || {}), {
    'halftone.preset': {
      title: 'Preset',
      description: 'Loads a saved set of Dotscreen settings in one step. Pick one close to the look you want, then adjust.',
      illustrate: false,
    },
    'halftone.imageSrc': {
      title: 'Picture',
      description: 'Sets the picture to turn into dots. Dark areas get big dots and light areas get small ones. With no picture, a shaded sphere is used.',
      illustrate: false,
    },
    'halftone.dotSpacing': {
      title: 'Dot Spacing',
      description: 'Sets the distance between dot centers, in millimeters. Lower values give more, finer dots.',
      illustrate: false,
    },
    'halftone.maxDotSize': {
      title: 'Max Dot',
      description: 'Sets the diameter, in millimeters, of the dots in the darkest parts of the picture.',
      illustrate: false,
    },
    'halftone.minDotSize': {
      title: 'Min Dot',
      description: 'Sets the diameter, in millimeters, of the smallest dots. At 0 the lightest areas shrink to nothing.',
      illustrate: false,
    },
    'halftone.dotThreshold': {
      title: 'White Cutoff',
      description: 'Leaves out dots in areas lighter than this percent of darkness. Higher values clear more of the light areas.',
      illustrate: true,
      preview: pv({}, [
        { label: 'Cutoff 4%', overrides: { dotThreshold: 4 } },
        { label: 'Cutoff 50%', overrides: { dotThreshold: 50 } },
      ]),
    },
    'halftone.gridAngle': {
      title: 'Screen Angle',
      description: 'Rotates the whole dot grid, in degrees. Dot shapes turn with it.',
      illustrate: false,
    },
    'halftone.dotShape': {
      title: 'Dot Shape',
      description: 'Sets the outline drawn for each dot: circle, polygon, star, gear, flower, cross or heart.',
      illustrate: true,
      preview: pv({ maxDotSize: 9 }, [
        { label: 'Circle', overrides: { dotShape: 'circle' } },
        { label: 'Star', overrides: { dotShape: 'star' } },
      ]),
    },
    'halftone.dotGrid': {
      title: 'Tiling',
      description: 'Sets how the dot grid is laid out. Square lines dots up, Brick shifts every second row, and Honeycomb packs them in triangles.',
      illustrate: true,
      preview: pv({ maxDotSize: 8.5 }, [
        { label: 'Square', overrides: { dotGrid: 'square' } },
        { label: 'Honeycomb', overrides: { dotGrid: 'hex' } },
      ]),
    },
    'halftone.dotSides': {
      title: 'Sides',
      description: 'Sets how many sides each polygon dot has. 3 gives triangles and higher values approach a circle. Only for Polygon dots.',
      illustrate: false,
    },
    'halftone.dotPoints': {
      title: 'Points',
      description: 'Sets how many points each star dot has. Only for Star dots.',
      illustrate: false,
    },
    'halftone.dotTeeth': {
      title: 'Cogs',
      description: 'Sets how many teeth each gear dot has. Only for Gear dots.',
      illustrate: false,
    },
    'halftone.dotPetals': {
      title: 'Petals',
      description: 'Sets how many petals each flower dot has. Only for Flower dots.',
      illustrate: false,
    },
    'halftone.dotAspect': {
      title: 'Aspect',
      description: 'Stretches each dot wider than tall (above 1) or taller than wide (below 1) while keeping its area.',
      illustrate: false,
    },
    'halftone.dotJitter': {
      title: 'Jitter',
      description: 'Moves each dot a random distance from its grid spot, up to half the spacing at 100%. At 0% the grid is regular.',
      illustrate: false,
    },
    'halftone.smartEdges': {
      title: 'Merge Dots',
      description: 'Joins overlapping dots into one outline, so dark areas are drawn once instead of as stacked circles.',
      illustrate: true,
      preview: pv({ dotSpacing: 8, maxDotSize: 12 }, [
        { label: 'Merge off', overrides: { smartEdges: false } },
        { label: 'Merge on', overrides: { smartEdges: true } },
      ]),
    },
    'halftone.dotSpin': {
      title: 'Rotation',
      description: 'Turns every dot by this angle, in degrees, around its own center. Round dots look the same.',
      illustrate: false,
    },
    'halftone.dotSpinDir': {
      title: 'Offset Direction',
      description: 'Sets the direction across the picture along which the extra dot rotation builds up.',
      illustrate: false,
    },
    'halftone.dotSpinAmount': {
      title: 'Offset Amount',
      description: 'Adds extra rotation that grows across the picture, up to this many degrees. At 0 every dot turns the same.',
      illustrate: true,
      preview: pv({ dotShape: 'heart', dotSpacing: 10, maxDotSize: 6.5 }, [
        { label: 'Offset 0', overrides: { dotSpinAmount: 0 } },
        { label: 'Offset 180', overrides: { dotSpinAmount: 180 } },
      ]),
    },
    'halftone.dotSpinCurve': {
      title: 'Offset Curve',
      description: 'Sets how the offset rotation grows along the Offset Direction, when Offset Amount is not 0. Linear grows steadily; Ease In and Exponential start slow; Ease Out starts fast; Ease In-Out is slow at both ends.',
      illustrate: false,
    },
    'halftone.glyphMode': {
      title: 'Glyph Mode',
      description: 'Replaces closed dots with single pen marks such as crosses or dashes, one per lattice point.',
      illustrate: false,
    },
    'halftone.glyphLattice': {
      title: 'Lattice',
      description: 'Sets where the glyphs sit: on a square grid, a hex grid, in a golden-angle spiral, or in concentric rings.',
      illustrate: true,
      preview: pv({ glyphMode: true, dotSpacing: 12, glyphShape: 'plus', glyphMaxSize: 0.8, glyphMinSize: 0.3 }, [
        { label: 'Square', overrides: { glyphLattice: 'square' } },
        { label: 'Golden Angle', overrides: { glyphLattice: 'phyllotaxis' } },
      ]),
    },
    'halftone.glyphShape': {
      title: 'Glyph',
      description: 'Sets the pen mark drawn at each point: cross, plus, X, dash, ellipse, circle or a single pen tap.',
      illustrate: false,
    },
    'halftone.glyphMaxSize': {
      title: 'Max Size',
      description: 'Sets the largest glyph size as a multiple of the dot spacing. Values above 1 make glyphs reach past their neighbors.',
      illustrate: false,
    },
    'halftone.glyphMinSize': {
      title: 'Min Size',
      description: 'Sets the smallest glyph size as a multiple of the dot spacing.',
      illustrate: false,
    },
    'halftone.glyphAngle': {
      title: 'Glyph Angle',
      description: 'Turns every glyph by this angle, in degrees, before any angle variation is added.',
      illustrate: false,
    },
    'halftone.glyphAngleRange': {
      title: 'Angle Range',
      description: 'Sets how far, in degrees, the glyph angle can vary either side of Glyph Angle. Not used when Angle Source is Fixed.',
      illustrate: false,
    },
    'halftone.glyphAspectRange': {
      title: 'Aspect Range',
      description: 'Sets how much glyphs can stretch. 1 keeps them even; higher values allow longer, thinner glyphs. Not used when Aspect Source is Fixed.',
      illustrate: false,
    },
    'halftone.glyphSizeSource': {
      title: 'Size Source',
      description: 'Chooses what sets the glyph size: picture tone, a fixed size, or one of the Noise Rack channels.',
      illustrate: false,
    },
    'halftone.glyphAngleSource': {
      title: 'Angle Source',
      description: 'Chooses what sets the glyph angle: picture tone, a fixed angle, or one of the Noise Rack channels.',
      illustrate: false,
    },
    'halftone.glyphAspectSource': {
      title: 'Aspect Source',
      description: 'Chooses what sets the glyph stretch: picture tone, a fixed shape, or one of the Noise Rack channels.',
      illustrate: false,
    },
    'halftone.glyphBands': {
      title: 'Tone Bands (Pens)',
      description: 'Splits glyphs into this many tone bands and draws each band with a different pen. Needs more than one pen.',
      illustrate: false,
    },
    'halftone.glyphMerge': {
      title: 'Merge Overlapping Arms',
      description: 'Joins glyph arms that lie on the same line into one stroke, so overlapping marks are plotted once.',
      illustrate: false,
    },
    'halftone.brightness': {
      title: 'Brightness',
      description: 'Lightens (positive) or darkens (negative) the picture before dots are sized. Lighter pictures give smaller dots.',
      illustrate: false,
    },
    'halftone.contrast': {
      title: 'Contrast',
      description: 'Spreads tones apart (positive) or squeezes them together (negative) around mid-gray before dots are sized.',
      illustrate: false,
    },
    'halftone.gamma': {
      title: 'Gamma',
      description: 'Bends the midtones. Values above 1 lighten them and give smaller dots; values below 1 darken them.',
      illustrate: true,
      preview: pv({ contrast: 0 }, [
        { label: 'Gamma 0.5', overrides: { gamma: 0.5 } },
        { label: 'Gamma 2', overrides: { gamma: 2 } },
      ]),
    },
    'halftone.invert': {
      title: 'Invert',
      description: 'Swaps light and dark, so light areas of the picture get the big dots.',
      illustrate: false,
    },
  });
})();
