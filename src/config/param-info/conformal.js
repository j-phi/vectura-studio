/**
 * Parameter info copy for "conformal". See common.js for the entry schema.
 * Keys are '<type>.<paramId>' (noise rack params: 'noise.<key>').
 */
(() => {
  const G = (typeof window !== 'undefined' ? window : globalThis);
  const Vectura = (G.Vectura = G.Vectura || {});
  Object.assign((Vectura.PARAM_INFO = Vectura.PARAM_INFO || {}), {
    'conformal.preset': {
      title: 'Preset',
      description: 'Loads a saved set of settings for this algorithm. It replaces the current values of this layer.',
      illustrate: false,
    },
    'conformal.mapType': {
      title: 'Complex Map',
      description: 'Picks the formula that bends a plain grid into curves: two-focus circles, ellipses, spirals, powers, inversion, airfoil flow or a sine strip.',
      illustrate: true,
      preview: {
        base: { scale: 22, uLines: 6, vLines: 8, extent: 2.4 },
        variants: [
          { label: 'Bipolar', overrides: { mapType: 'bipolar' } },
          { label: 'Log-Polar', overrides: { mapType: 'logPolar' } },
        ],
      },
    },
    'conformal.scale': {
      title: 'Scale',
      description: 'Sets how large the mapped pattern is, in millimeters per map unit. Higher values enlarge the pattern, and the clip cuts off the rest.',
      illustrate: false,
    },
    'conformal.extent': {
      title: 'Grid Extent',
      description: 'Sets how much of the source grid is mapped. Higher values reach further toward the foci and edges, so more lines crowd in.',
      illustrate: false,
    },
    'conformal.twist': {
      title: 'Spiral Twist',
      description: 'Turns the rings and rays of the Log-Polar map into spirals. At 0 they are plain circles and straight rays. Only for Log-Polar.',
      illustrate: true,
      preview: {
        base: { mapType: 'logPolar', scale: 22, uLines: 6, vLines: 8, extent: 2.4 },
        variants: [
          { label: 'Twist 0', overrides: { twist: 0 } },
          { label: 'Twist 0.6', overrides: { twist: 0.6 } },
        ],
      },
    },
    'conformal.exponent': {
      title: 'Power n',
      description: 'Sets the power n of the map z to the n. At 1 the grid stays square; at 2 it becomes parabolas. Higher values fold it more. Only for Power.',
      illustrate: true,
      preview: {
        base: { mapType: 'power', scale: 22, uLines: 6, vLines: 6, extent: 1.5 },
        variants: [
          { label: 'n 1', overrides: { exponent: 1 } },
          { label: 'n 3', overrides: { exponent: 3 } },
        ],
      },
    },
    'conformal.rotation': {
      title: 'Rotation',
      description: 'Turns the whole pattern around its center, in degrees.',
      illustrate: false,
    },
    'conformal.offsetX': {
      title: 'Center X',
      description: 'Moves the pattern center to the left (negative) or right (positive) of the page center, in millimeters.',
      illustrate: false,
    },
    'conformal.offsetY': {
      title: 'Center Y',
      description: 'Moves the pattern center up (negative) or down (positive) from the page center, in millimeters.',
      illustrate: false,
    },
    'conformal.output': {
      title: 'Draw',
      description: 'Picks the output: full grid lines, or short dashes that point along the field at each point of a regular lattice.',
      illustrate: true,
      preview: {
        base: { mapType: 'bipolar', scale: 22, uLines: 6, vLines: 0, dashRows: 8, dashCols: 12, dashLength: 3 },
        variants: [
          { label: 'Grid Lines', overrides: { output: 'lines' } },
          { label: 'Field Dashes', overrides: { output: 'dashes' } },
        ],
      },
    },
    'conformal.uLines': {
      title: 'Ring Lines',
      description: 'Sets how many lines of the first family are drawn: the rings, circles or ellipses. Hidden for Field Dashes.',
      illustrate: false,
    },
    'conformal.vLines': {
      title: 'Arc Lines',
      description: 'Sets how many lines of the second family are drawn: the arcs, rays or hyperbolas that cross the rings. At 0 only rings are drawn.',
      illustrate: false,
    },
    'conformal.focusDensity': {
      title: 'Focus Density',
      description: 'Crowds the ring lines toward the ends of their range, such as the foci of the Bipolar map. At 0 the lines are evenly spaced.',
      illustrate: true,
      preview: {
        base: { mapType: 'bipolar', scale: 22, uLines: 10, vLines: 0 },
        variants: [
          { label: 'Density 0', overrides: { focusDensity: 0 } },
          { label: 'Density 0.9', overrides: { focusDensity: 0.9 } },
        ],
      },
    },
    'conformal.lineStyle': {
      title: 'Line Style',
      description: 'Draws the lines solid, dashed, or as a row of dots. Not used for Field Dashes.',
      illustrate: false,
    },
    'conformal.lineDashLength': {
      title: 'Dash / Dot Spacing',
      description: 'Sets the dash length in millimeters for Dashed lines, or the distance between dots for Dotted lines.',
      illustrate: false,
    },
    'conformal.dashFamily': {
      title: 'Dashes Follow',
      description: 'Picks which direction the dashes point: along the rings, or along the arcs that cross them. Only for Field Dashes.',
      illustrate: false,
    },
    'conformal.dashRows': {
      title: 'Dash Rows',
      description: 'Sets how many dash positions run across the ring direction of the field. Only for Field Dashes.',
      illustrate: false,
    },
    'conformal.dashCols': {
      title: 'Dash Columns',
      description: 'Sets how many dash positions run along each ring or arc of the field. Only for Field Dashes.',
      illustrate: false,
    },
    'conformal.dashLength': {
      title: 'Dash Length',
      description: 'Sets the length of each dash in millimeters. Only for Field Dashes.',
      illustrate: false,
    },
    'conformal.dashJitter': {
      title: 'Dash Jitter',
      description: 'Moves and turns each dash by a random amount. At 0 the dashes sit on a neat lattice. Only for Field Dashes.',
      illustrate: false,
    },
    'conformal.dashScale': {
      title: 'Dash Length Mode',
      description: 'Fixed keeps every dash the same length. Follow Field Stretch makes dashes longer where the map stretches the grid. Only for Field Dashes.',
      illustrate: false,
    },
    'conformal.clip': {
      title: 'Clip To',
      description: 'Cuts the pattern to a disc around the page center, or to the whole page.',
      illustrate: false,
    },
    'conformal.clipRadius': {
      title: 'Disc Radius',
      description: 'Sets the radius of the clip disc in millimeters. Only when Clip To is Disc.',
      illustrate: false,
    },
    'conformal.familyPens': {
      title: 'One Pen per Family',
      description: 'Gives the rings and the arcs different pens, in the order of your pen list. It needs at least two pens.',
      illustrate: false,
    },
    'conformal.airfoilCamber': {
      title: 'Airfoil Camber',
      description: 'Arches the wing shape up (positive) or down (negative). At 0 the shape is symmetric, and the flow lines bend to follow the arch.',
      illustrate: true,
      preview: {
        base: { mapType: 'joukowski', airfoilThickness: 0.12, scale: 16, uLines: 6, vLines: 8 },
        variants: [
          { label: 'Camber 0', overrides: { airfoilCamber: 0 } },
          { label: 'Camber 0.3', overrides: { airfoilCamber: 0.3 } },
        ],
      },
    },
    'conformal.airfoilThickness': {
      title: 'Airfoil Thickness',
      description: 'Sets how thick the wing shape is. At 0 the wing is a thin sheet; higher values give a rounder, fatter nose.',
      illustrate: true,
      preview: {
        base: { mapType: 'joukowski', airfoilCamber: 0.1, scale: 16, uLines: 6, vLines: 8 },
        variants: [
          { label: 'Thickness 0', overrides: { airfoilThickness: 0 } },
          { label: 'Thickness 0.3', overrides: { airfoilThickness: 0.3 } },
        ],
      },
    },
  });
})();
