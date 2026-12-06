/**
 * Parameter info copy for "lsystem". See common.js for the entry schema.
 * Keys are '<type>.<paramId>' (noise rack params: 'noise.<key>').
 */
(() => {
  const G = (typeof window !== 'undefined' ? window : globalThis);
  const Vectura = (G.Vectura = G.Vectura || {});
  // Small, quick scene: a plain tree with every random and bending effect off.
  const B = {
    grammar: 'tree', iterations: 4, angleAdjust: 0, angleJitter: 0, lengthJitter: 0, stepDecay: 0.85,
    wind: 0, gravity: 0, turnBias: 0, pruning: 0, taperPasses: 1, leafStyle: 'none', symmetry: 1, rotation: 0, ground: false, size: 90,
  };
  const V = (label, overrides) => ({ label, overrides });
  Object.assign((Vectura.PARAM_INFO = Vectura.PARAM_INFO || {}), {
    'lsystem.preset': {
      title: 'Preset',
      description: 'Loads a saved set of settings for this algorithm. It replaces the current values of this layer.',
      illustrate: false,
    },
    'lsystem.grammar': {
      title: 'Grammar',
      description: 'Picks the growth rules: plants (tree, shrub, grass, fern), classic curves (dragon, Hilbert, Koch, Sierpinski), or your own rules.',
      illustrate: true,
      preview: {
        base: { ...B, iterations: 4 },
        variants: [V('Tree', { grammar: 'tree' }), V('Koch', { grammar: 'koch' })],
      },
    },
    'lsystem.axiom': {
      title: 'Axiom',
      description: 'Sets the starting string that the rules rewrite. F draws a line, + and - turn, and [ ] start and end a branch. Only for Custom.',
      illustrate: false,
    },
    'lsystem.rules': {
      title: 'Rules',
      description: 'Lists the rewrite rules, one per line, such as X = F[+X][-X]. Add a weight before the colon to pick between rules for one symbol. Only for Custom.',
      illustrate: false,
    },
    'lsystem.iterations': {
      title: 'Iterations',
      description: 'Sets how many times the rules rewrite the string. Each step adds detail, and high values can get very large.',
      illustrate: false,
    },
    'lsystem.angleAdjust': {
      title: 'Angle Adjust',
      description: 'Adds degrees to the turn angle of the grammar. Positive values open the branches wider; negative values close them.',
      illustrate: true,
      preview: {
        base: { ...B },
        variants: [V('Adjust -10', { angleAdjust: -10 }), V('Adjust +15', { angleAdjust: 15 })],
      },
    },
    'lsystem.angleJitter': {
      title: 'Angle Jitter',
      description: 'Adds a random error to every turn, up to this many degrees. At 0 the plant is perfectly regular.',
      illustrate: false,
    },
    'lsystem.lengthJitter': {
      title: 'Length Jitter',
      description: 'Varies the length of each segment at random by up to this percent. At 0 all segments at one level match.',
      illustrate: false,
    },
    'lsystem.stepDecay': {
      title: 'Length Decay',
      description: 'Multiplies the segment length at each branch level. Below 1 the twigs are shorter than the trunk; above 1 they are longer.',
      illustrate: false,
    },
    'lsystem.wind': {
      title: 'Wind Bend',
      description: 'Leans the branches toward the right (positive) or left (negative), more at the tips. At 0 there is no lean.',
      illustrate: true,
      preview: {
        base: { ...B },
        variants: [V('Wind 0', { wind: 0 }), V('Wind 45', { wind: 45 })],
      },
    },
    'lsystem.turnBias': {
      title: 'Turn Bias',
      description: 'Makes left turns and right turns different sizes. Positive values turn right more sharply; negative values turn left more sharply.',
      illustrate: false,
    },
    'lsystem.gravity': {
      title: 'Gravity',
      description: 'Bends the branches down (positive) or up (negative), more at the tips. Positive values give a weeping shape.',
      illustrate: true,
      preview: {
        base: { ...B },
        variants: [V('Gravity -45', { gravity: -45 }), V('Gravity 45', { gravity: 45 })],
      },
    },
    'lsystem.pruning': {
      title: 'Pruning',
      description: 'Removes this percent of the branches at random, with everything that grows from them. At 0 nothing is removed.',
      illustrate: false,
    },
    'lsystem.taperPasses': {
      title: 'Trunk Passes',
      description: 'Draws the trunk as this many parallel lines, to look thick with a fixed-width pen. At 1 every branch is a single line.',
      illustrate: false,
    },
    'lsystem.taper': {
      title: 'Taper by Depth',
      description: 'Sets how fast the parallel lines drop away on higher branches. At 0 every branch keeps all lines; at 1 the tips get one. Needs Trunk Passes above 1.',
      illustrate: false,
    },
    'lsystem.passGap': {
      title: 'Pass Spacing',
      description: 'Sets the distance between the parallel trunk lines in millimeters. Needs Trunk Passes above 1.',
      illustrate: false,
    },
    'lsystem.leafStyle': {
      title: 'Leaves',
      description: 'Adds a mark at the end of each branch: a small circle, or a leaf shape that points along the branch.',
      illustrate: true,
      preview: {
        base: { ...B, leafSize: 4 },
        variants: [V('None', { leafStyle: 'none' }), V('Leaf shapes', { leafStyle: 'leaf' })],
      },
    },
    'lsystem.leafSize': {
      title: 'Leaf Size',
      description: 'Sets the length of each leaf, or the width of each dot, in millimeters. It does not change when the plant is resized.',
      illustrate: false,
    },
    'lsystem.size': {
      title: 'Size',
      description: 'Scales the drawing to this percent of the drawing area. The drawing is centered on the page.',
      illustrate: false,
    },
    'lsystem.symmetry': {
      title: 'Radial Symmetry',
      description: 'Repeats the drawing this many times around its base point, like petals. At 1 there is a single copy.',
      illustrate: true,
      preview: {
        base: { ...B, iterations: 3 },
        variants: [V('Symmetry 1', { symmetry: 1 }), V('Symmetry 5', { symmetry: 5 })],
      },
    },
    'lsystem.rotation': {
      title: 'Rotation',
      description: 'Turns the whole drawing around its base point, in degrees. A turned plant no longer stands on the ground line.',
      illustrate: false,
    },
    'lsystem.ground': {
      title: 'Ground Line',
      description: 'Draws a horizontal line under the plant. Only for plant grammars that stand upright.',
      illustrate: false,
    },
    'lsystem.groundExtent': {
      title: 'Ground Width',
      description: 'Sets the length of the ground line as a percent of the plant area width. Only when Ground Line is on.',
      illustrate: false,
    },
    'lsystem.seed': {
      title: 'Variation (Seed)',
      description: 'Picks a different random sequence for rule choices and jitter. The same seed gives the same plant.',
      illustrate: false,
    },
  });
})();
