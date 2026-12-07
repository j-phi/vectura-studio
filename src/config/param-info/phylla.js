/**
 * Parameter info copy for "phylla". See common.js for the entry schema.
 */
(() => {
  const G = (typeof window !== 'undefined' ? window : globalThis);
  const Vectura = (G.Vectura = G.Vectura || {});
  const B = { count: 80, spacing: 9, divergence: 1, noiseInf: 0, dotSize: 1, shapeType: 'circle' };
  Object.assign((Vectura.PARAM_INFO = Vectura.PARAM_INFO || {}), {
    'phylla.preset': {
      title: 'Preset',
      description: 'Loads a saved set of settings for this algorithm. It replaces the current values of this layer.',
      illustrate: false,
    },
    'phylla.shapeType': {
      title: 'Shape',
      description: 'Chooses what is drawn at each point: a true circle or a polygon.',
      illustrate: false,
    },
    'phylla.count': {
      title: 'Count',
      description: 'Sets how many points the spiral places. Points that fall outside the margins are dropped.',
      illustrate: false,
    },
    'phylla.spacing': {
      title: 'Spacing',
      description: 'Scales the distance between points. Higher values spread the spiral wider.',
      illustrate: false,
    },
    'phylla.angleStr': {
      title: 'Angle',
      description: 'Sets the turn between successive points, in degrees. Near 137.5 the points fill the space evenly. Other values form visible arms.',
      illustrate: true,
      preview: { base: { ...B }, variants: [{ label: 'Angle 137.5°', overrides: { angleStr: 137.5 } }, { label: 'Angle 90°', overrides: { angleStr: 90 } }] },
    },
    'phylla.divergence': {
      title: 'Divergence',
      description: 'Multiplies the spiral radius. It works like Spacing, because both scale the distance from the center.',
      illustrate: false,
    },
    'phylla.noiseInf': {
      title: 'Noise Influence',
      description: 'Sets how far the Noise Rack field pushes each point, in millimeters. At 0 the spiral stays regular.',
      illustrate: true,
      preview: { base: { ...B }, variants: [{ label: 'Influence 0', overrides: { noiseInf: 0 } }, { label: 'Influence 10', overrides: { noiseInf: 10 } }] },
    },
    'phylla.noiseScale': {
      title: 'Noise Scale',
      description: 'Sets the size of the noise features. Lower values give broad, smooth shifts. Higher values give fine, busy wobble. Needs Noise Influence above 0.',
      illustrate: false,
    },
    'phylla.noiseOffsetX': {
      title: 'Noise Offset X',
      description: 'Slides the noise field along X before it is sampled. The wobble pattern changes but its size does not.',
      illustrate: false,
    },
    'phylla.noiseOffsetY': {
      title: 'Noise Offset Y',
      description: 'Slides the noise field along Y before it is sampled. The wobble pattern changes but its size does not.',
      illustrate: false,
    },
    'phylla.fieldWeight': {
      title: 'Field Weight',
      description: 'Sets how strongly this noise layer counts in the combined field. Negative values flip the effect.',
      illustrate: false,
    },
    'phylla.octaves': {
      title: 'Octaves',
      description: 'Sets how many noise layers of growing detail this layer adds together. Higher values add finer detail.',
      illustrate: false,
    },
    'phylla.lacunarity': {
      title: 'Lacunarity',
      description: 'Sets how much finer each octave is than the one before. Higher values add fine detail faster.',
      illustrate: false,
    },
    'phylla.gain': {
      title: 'Gain',
      description: 'Sets how strongly each extra octave counts. Lower values keep the fine detail faint.',
      illustrate: false,
    },
    'phylla.dotSize': {
      title: 'Dot Size',
      description: 'Sets the radius of each marker in millimeters.',
      illustrate: false,
    },
    'phylla.sides': {
      title: 'Sides',
      description: 'Sets how many sides each polygon marker has. Only for the Polygon shape.',
      illustrate: false,
    },
    'phylla.sideJitter': {
      title: 'Side Jitter',
      description: 'Randomly adds or removes up to this many sides on each marker. Only for the Polygon shape.',
      illustrate: false,
    },
  });
})();
