/**
 * Parameter info copy for "flowfield". See common.js for the entry schema.
 */
(() => {
  const G = (typeof window !== 'undefined' ? window : globalThis);
  const Vectura = (G.Vectura = G.Vectura || {});
  Object.assign((Vectura.PARAM_INFO = Vectura.PARAM_INFO || {}), {
    'flowfield.noiseScale': {
      title: 'Noise Scale',
      description: 'Controls the scale of this Noise Rack layer inside the flow field. For polygon noise, larger values produce a larger polygon footprint.',
    },
    'flowfield.noiseOffsetX': {
      title: 'Noise Offset X',
      description: 'Shifts a flow-field noise layer on the X axis before sampling.',
    },
    'flowfield.noiseOffsetY': {
      title: 'Noise Offset Y',
      description: 'Shifts a flow-field noise layer on the Y axis before sampling.',
    },
    'flowfield.flowMode': {
      title: 'Flow Mode',
      description: 'Angle mode maps the stacked Noise Rack field directly to direction. Curl mode derives flow direction from the field gradient.',
    },
    'flowfield.baseFlow': {
      title: 'Base flow',
      description: 'The always-on foundation of the flow field; noise layers are blended on top of it. Drift is a soft, low-frequency simplex field, Waves are sinusoidal bands, Swirl circles the canvas center, None is no base (a uniform field at the angle offset when no noise is active). Hiding every noise layer, or setting every Field weight to 0, leaves just the base flow.',
    },
    'flowfield.baseFlowScale': {
      title: 'Base flow scale',
      description: 'Zooms the Drift and Waves base flow. Larger values give tighter features.',
    },
    'flowfield.baseFlowWeight': {
      title: 'Base flow weight',
      description: 'How strongly the base flow contributes before the noise layers are blended on top. 0 removes it, 2 doubles it.',
    },
    'flowfield.fieldWeight': {
      title: 'Field Weight',
      description: 'Controls how strongly this noise layer contributes to the combined flow field.',
    },
    'flowfield.noiseType': {
      title: 'Noise Type',
      description: 'Chooses the engine used by a Noise Rack layer in the flow field.',
    },
    'flowfield.lacunarity': {
      title: 'Lacunarity',
      description: 'Controls how quickly layer frequency increases across stacked octaves.',
    },
    'flowfield.gain': {
      title: 'Gain',
      description: 'Controls how much each octave contributes to the layer field.',
    },
    'flowfield.density': {
      title: 'Density',
      description: 'Number of particles seeded. Higher density adds more paths.',
    },
    'flowfield.stepLen': {
      title: 'Step Length',
      description: 'Distance a particle moves per step. Larger steps create more angular paths.',
    },
    'flowfield.maxSteps': {
      title: 'Max Steps',
      description: 'Caps how long each particle travels before stopping.',
    },
    'flowfield.force': {
      title: 'Flow Force',
      description: 'Amplifies the influence of the active noise layers, or of the base flow when none is active, on direction.',
    },
    'flowfield.angleOffset': {
      title: 'Angle Offset',
      description: 'Rotates the entire flow field direction.',
    },
    'flowfield.chaos': {
      title: 'Chaos',
      description: 'Adds random angular jitter on top of the flow field.',
    },
    'flowfield.octaves': {
      title: 'Octaves',
      description: 'Number of octave samples inside this Noise Rack layer. More octaves add structure.',
    },
    'flowfield.minSteps': {
      title: 'Minimum Steps',
      description: 'Removes very short paths by requiring a minimum number of steps.',
    },
    'flowfield.minLength': {
      title: 'Minimum Length',
      description: 'Removes short fragments by requiring a minimum path length.',
    },
  });
})();
