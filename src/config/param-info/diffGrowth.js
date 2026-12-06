/**
 * Parameter info copy for "diffGrowth". See common.js for the entry schema.
 * Keys are '<type>.<paramId>' (noise rack params: 'noise.<key>').
 * This is a simulation, so illustrations use very few iterations to stay quick.
 */
(() => {
  const G = (typeof window !== 'undefined' ? window : globalThis);
  const Vectura = (G.Vectura = G.Vectura || {});
  const B = { iterations: 40, spacing: 3, maxNodes: 600, startSize: 30, boundary: 'circle', startShape: 'loop', startLobes: 0, outlineCount: 1, noises: [] };
  const V = (label, overrides) => ({ label, overrides });
  Object.assign((Vectura.PARAM_INFO = Vectura.PARAM_INFO || {}), {
    'diffGrowth.preset': {
      title: 'Preset',
      description: 'Loads a saved set of settings for this algorithm. It replaces the current values of this layer.',
      illustrate: false,
    },
    'diffGrowth.boundary': {
      title: 'Boundary',
      description: 'Sets the wall the growing line cannot cross: a circle, a rectangle, or the full page margin. Nodes stop at the wall.',
      illustrate: false,
    },
    'diffGrowth.boundarySize': {
      title: 'Boundary Size',
      description: 'Sets the size of the circle or rectangle wall as a share of the drawing area. Not used for Page Margin.',
      illustrate: false,
    },
    'diffGrowth.startShape': {
      title: 'Start Curve',
      description: 'Picks what grows: a closed loop that folds around itself, or an open line with two free ends.',
      illustrate: true,
      preview: {
        base: { ...B, startSize: 40, iterations: 60 },
        variants: [V('Closed Loop', { startShape: 'loop' }), V('Open Line', { startShape: 'line' })],
      },
    },
    'diffGrowth.startSize': {
      title: 'Start Size',
      description: 'Sets the diameter of the starting loop, or the length of the starting line, in millimeters.',
      illustrate: false,
    },
    'diffGrowth.startLobes': {
      title: 'Start Lobes',
      description: 'Gives the start curve this many bumps (a wave for an open line). At 0 it starts as a plain circle or straight line.',
      illustrate: true,
      preview: {
        base: { ...B, iterations: 6 },
        variants: [V('Lobes 0', { startLobes: 0 }), V('Lobes 6', { startLobes: 6 })],
      },
    },
    'diffGrowth.startX': {
      title: 'Start X',
      description: 'Moves the start curve across the boundary, from 0% (left) to 100% (right). 50% is the center.',
      illustrate: false,
    },
    'diffGrowth.startY': {
      title: 'Start Y',
      description: 'Moves the start curve down the boundary, from 0% (top) to 100% (bottom). 50% is the center.',
      illustrate: false,
    },
    'diffGrowth.iterations': {
      title: 'Growth Iterations',
      description: 'Sets how many growth steps run. Higher values give more folds and a denser line, and take longer to compute.',
      illustrate: false,
    },
    'diffGrowth.spacing': {
      title: 'Spacing',
      description: 'Sets the target distance between nodes in millimeters. It also sets how far nodes push each other: lower values give finer, tighter folds.',
      illustrate: false,
    },
    'diffGrowth.maxNodes': {
      title: 'Max Nodes',
      description: 'Sets the most points the line may grow to. Growth stops when it reaches this limit, even if iterations remain.',
      illustrate: false,
    },
    'diffGrowth.growth': {
      title: 'Growth Rate',
      description: 'Sets how often a random edge gets a new node, as a percent chance per step. At 0 the line only grows when an edge stretches too long.',
      illustrate: false,
    },
    'diffGrowth.attraction': {
      title: 'Attraction',
      description: 'Sets how hard each node is pulled to keep its neighbours at the Spacing distance. Higher values hold the line tighter.',
      illustrate: false,
    },
    'diffGrowth.repulsion': {
      title: 'Repulsion',
      description: 'Sets how hard nearby nodes push each other apart. Higher values make the line fold more and fill the boundary faster.',
      illustrate: false,
    },
    'diffGrowth.alignment': {
      title: 'Alignment',
      description: 'Pulls each node toward the midpoint of its two neighbours. Higher values smooth the line; at 0 it can turn jagged.',
      illustrate: false,
    },
    'diffGrowth.curl': {
      title: 'Curl Bias',
      description: 'Turns the push between nodes to one side. Positive and negative values curl the folds in opposite directions; at 0 the folds bulge straight out.',
      illustrate: false,
    },
    'diffGrowth.anisotropy': {
      title: 'Anisotropy',
      description: 'Makes the push stronger in one direction than across it. Positive values push more along the angle; negative values push more across it.',
      illustrate: false,
    },
    'diffGrowth.anisoAngle': {
      title: 'Anisotropy Angle',
      description: 'Sets the direction of the stronger push, in degrees. Only when Anisotropy is not 0.',
      illustrate: false,
    },
    'diffGrowth.radialGrowth': {
      title: 'Radial Growth',
      description: 'Makes growth stronger near the boundary wall (positive) or near the center (negative). At 0 growth is even.',
      illustrate: false,
    },
    'diffGrowth.brownian': {
      title: 'Brownian Jitter',
      description: 'Nudges every node by a small random amount each step. Higher values make the line rougher and less regular.',
      illustrate: false,
    },
    'diffGrowth.seed': {
      title: 'Variation (Seed)',
      description: 'Picks a different random sequence for the start jitter and the places where new nodes appear. The same seed gives the same growth.',
      illustrate: false,
    },
    'diffGrowth.outlineCount': {
      title: 'Outline Passes',
      description: 'Draws the grown line this many times as parallel copies, centered on the original. At 1 there is a single line.',
      illustrate: true,
      preview: {
        base: { ...B, iterations: 30, outlineGap: 1.5 },
        variants: [V('Passes 1', { outlineCount: 1 }), V('Passes 3', { outlineCount: 3 })],
      },
    },
    'diffGrowth.outlineGap': {
      title: 'Outline Gap',
      description: 'Sets the distance between the parallel outline copies in millimeters. Only when Outline Passes is above 1.',
      illustrate: false,
    },
    'diffGrowth.noiseInfluence': {
      title: 'Noise Influence',
      description: 'Sets how strongly the Noise Rack changes the push between nodes. Growth is faster where noise is high. At 0 noise has no effect.',
      illustrate: false,
    },
  });
})();
