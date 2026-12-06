/**
 * Parameter info copy for "phylla". See common.js for the entry schema.
 */
(() => {
  const G = (typeof window !== 'undefined' ? window : globalThis);
  const Vectura = (G.Vectura = G.Vectura || {});
  Object.assign((Vectura.PARAM_INFO = Vectura.PARAM_INFO || {}), {
    'phylla.shapeType': {
      title: 'Shape',
      description: 'Switch between true circles or polygonal markers.',
    },
    'phylla.count': {
      title: 'Count',
      description: 'Number of points in the phyllotaxis spiral.',
    },
    'phylla.spacing': {
      title: 'Spacing',
      description: 'Distance between successive points.',
    },
    'phylla.angleStr': {
      title: 'Angle',
      description: 'Divergence angle in degrees; near 137.5 yields sunflower-like spacing.',
    },
    'phylla.divergence': {
      title: 'Divergence',
      description: 'Scales radial growth rate.',
    },
    'phylla.noiseInf': {
      title: 'Noise Influence',
      description: 'Adds organic wobble to point positions.',
    },
    'phylla.noiseScale': {
      title: 'Noise Scale',
      description: 'Controls the scale of this Noise Rack layer inside the phyllotaxis field. For polygon noise, larger values produce a larger polygon footprint.',
    },
    'phylla.noiseOffsetX': {
      title: 'Noise Offset X',
      description: 'Shifts a phyllotaxis noise layer on the X axis before sampling.',
    },
    'phylla.noiseOffsetY': {
      title: 'Noise Offset Y',
      description: 'Shifts a phyllotaxis noise layer on the Y axis before sampling.',
    },
    'phylla.fieldWeight': {
      title: 'Field Weight',
      description: 'Controls how strongly this noise layer contributes to the combined phyllotaxis field.',
    },
    'phylla.octaves': {
      title: 'Octaves',
      description: 'Number of octave samples inside this phyllotaxis noise layer.',
    },
    'phylla.lacunarity': {
      title: 'Lacunarity',
      description: 'Controls how quickly frequency increases across phyllotaxis-layer octaves.',
    },
    'phylla.gain': {
      title: 'Gain',
      description: 'Controls how much each octave contributes to the phyllotaxis-layer field.',
    },
    'phylla.dotSize': {
      title: 'Dot Size',
      description: 'Radius of each dot marker.',
    },
    'phylla.sides': {
      title: 'Sides',
      description: 'Number of sides for polygon markers.',
    },
    'phylla.sideJitter': {
      title: 'Side Jitter',
      description: 'Random variation applied to polygon side count.',
    },
  });
})();
