/**
 * Parameter info copy for "flowfield". See common.js for the entry schema.
 */
(() => {
  const G = (typeof window !== 'undefined' ? window : globalThis);
  const Vectura = (G.Vectura = G.Vectura || {});
  // Shared scene for the flow previews: few, short paths and no random jitter.
  const SCENE = { density: 260, maxSteps: 70, stepLen: 4, chaos: 0, baseFlow: 'none' };
  Object.assign((Vectura.PARAM_INFO = Vectura.PARAM_INFO || {}), {
    'flowfield.preset': {
      title: 'Preset',
      description: 'Loads a saved set of flow field values. Choose Custom to keep your own values.',
      illustrate: false,
    },
    'flowfield.noiseScale': {
      title: 'Noise Scale',
      description: 'Sets the zoom of this noise layer. Low values give wide, smooth flow; high values give small, tight turns.',
      illustrate: true,
      preview: {
        base: { ...SCENE },
        variants: [
          { label: 'Scale 0.004', overrides: { noiseOverrides: { zoom: 0.004 } } },
          { label: 'Scale 0.03', overrides: { noiseOverrides: { zoom: 0.03 } } },
        ],
      },
    },
    'flowfield.noiseOffsetX': {
      title: 'Noise Offset X',
      description: 'Slides this noise layer sideways, in millimeters, before the flow reads it. The flow pattern moves with it.',
      illustrate: false,
    },
    'flowfield.noiseOffsetY': {
      title: 'Noise Offset Y',
      description: 'Slides this noise layer up or down, in millimeters, before the flow reads it. The flow pattern moves with it.',
      illustrate: false,
    },
    'flowfield.flowMode': {
      title: 'Flow Mode',
      description: 'Angle turns the noise value directly into a heading. Curl steers by the slope of the noise instead, so lines gather into long, smooth streams.',
      illustrate: true,
      preview: {
        base: { ...SCENE, force: 1 },
        variants: [
          { label: 'Angle', overrides: { flowMode: 'angle' } },
          { label: 'Curl', overrides: { flowMode: 'curl' } },
        ],
      },
    },
    'flowfield.baseFlow': {
      title: 'Base flow',
      description: 'Sets the steady pattern under the noise layers. Drift is soft and random, Waves are diagonal bands, Swirl circles the center, None adds nothing.',
      illustrate: true,
      preview: {
        base: { ...SCENE, density: 90, stepLen: 3, maxSteps: 160 },
        noiseOverrides: { enabled: false },
        variants: [
          { label: 'Waves', overrides: { baseFlow: 'waves' } },
          { label: 'Swirl', overrides: { baseFlow: 'swirl' } },
        ],
      },
    },
    'flowfield.baseFlowScale': {
      title: 'Base flow scale',
      description: 'Zooms the Drift and Waves pattern. Higher values give smaller, tighter features. Swirl ignores it.',
      illustrate: false,
    },
    'flowfield.baseFlowWeight': {
      title: 'Base flow weight',
      description: 'Sets how strongly the base flow steers the lines before noise is added. At 0 the base flow has no effect.',
      illustrate: false,
    },
    'flowfield.fieldWeight': {
      title: 'Field Weight',
      description: 'Sets how strongly this noise layer steers the lines. At 0 the layer has no effect; negative values reverse its steering.',
      illustrate: false,
    },
    'flowfield.noiseType': {
      title: 'Noise Type',
      description: 'Chooses the noise pattern this layer uses to steer the lines.',
      illustrate: false,
    },
    'flowfield.lacunarity': {
      title: 'Lacunarity',
      description: 'Sets how much finer each extra octave of noise is than the one before. Higher values add finer detail. Needs 2 or more octaves.',
      illustrate: false,
    },
    'flowfield.gain': {
      title: 'Gain',
      description: 'Sets how strong each extra octave of noise is compared with the one before. Higher values make the fine detail stand out. Needs 2 or more octaves.',
      illustrate: false,
    },
    'flowfield.density': {
      title: 'Density',
      description: 'Sets how many lines start in the field. Higher values draw more lines.',
      illustrate: false,
    },
    'flowfield.stepLen': {
      title: 'Step Length',
      description: 'Sets how far a line moves before it turns again, in millimeters. Long steps make angular lines; short steps make smooth ones.',
      illustrate: false,
    },
    'flowfield.maxSteps': {
      title: 'Max Steps',
      description: 'Sets the most steps each line can take. A line also stops when it leaves the margins.',
      illustrate: false,
    },
    'flowfield.force': {
      title: 'Flow Force',
      description: 'Scales how sharply the field turns each line. Low values give gentle bends; high values make lines twist and loop.',
      illustrate: true,
      preview: {
        base: { ...SCENE },
        variants: [
          { label: 'Force 0.3', overrides: { force: 0.3 } },
          { label: 'Force 3', overrides: { force: 3 } },
        ],
      },
    },
    'flowfield.angleOffset': {
      title: 'Angle Offset',
      description: 'Turns every line heading by this many degrees, which rotates the whole flow.',
      illustrate: false,
    },
    'flowfield.chaos': {
      title: 'Chaos',
      description: 'Adds a random wobble to each step. At 0 the lines follow the field exactly; higher values make them shaky.',
      illustrate: true,
      preview: {
        base: { ...SCENE },
        variants: [
          { label: 'Chaos 0', overrides: { chaos: 0 } },
          { label: 'Chaos 1.5', overrides: { chaos: 1.5 } },
        ],
      },
    },
    'flowfield.octaves': {
      title: 'Octaves',
      description: 'Sets how many layers of noise detail are stacked in this layer. More octaves add finer wiggles on top of the main flow.',
      illustrate: true,
      preview: {
        base: { ...SCENE },
        variants: [
          { label: 'Octaves 1', overrides: { noiseOverrides: { octaves: 1 } } },
          { label: 'Octaves 5', overrides: { noiseOverrides: { octaves: 5, gain: 0.7 } } },
        ],
      },
    },
    'flowfield.minSteps': {
      title: 'Minimum Steps',
      description: 'Deletes lines that take fewer steps than this. Use it to remove short stubs.',
      illustrate: false,
    },
    'flowfield.minLength': {
      title: 'Minimum Length',
      description: 'Deletes lines shorter than this length, in millimeters. Use it to remove short fragments.',
      illustrate: false,
    },
  });
})();
