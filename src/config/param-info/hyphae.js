/**
 * Parameter info copy for "hyphae". See common.js for the entry schema.
 */
(() => {
  const G = (typeof window !== 'undefined' ? window : globalThis);
  const Vectura = (G.Vectura = G.Vectura || {});
  const B = { sources: 1, steps: 40, branchProb: 0.05, angleVar: 0.5, segLen: 3, maxBranches: 1000 };
  Object.assign((Vectura.PARAM_INFO = Vectura.PARAM_INFO || {}), {
    'hyphae.preset': {
      title: 'Preset',
      description: 'Loads a saved set of settings for this algorithm. It replaces the current values of this layer.',
      illustrate: false,
    },
    'hyphae.sources': {
      title: 'Sources',
      description: 'Sets how many growth tips start at random places. Each one grows its own branching tree.',
      illustrate: false,
    },
    'hyphae.steps': {
      title: 'Growth Steps',
      description: 'Sets how many steps each tip grows. Higher values give longer branches.',
      illustrate: false,
    },
    'hyphae.branchProb': {
      title: 'Branch Probability',
      description: 'Sets the chance that a tip sprouts a side branch at each step. Branches leave at a right angle. At 0 there are no side branches.',
      illustrate: true,
      preview: { base: { ...B }, variants: [{ label: 'Branching 0', overrides: { branchProb: 0 } }, { label: 'Branching 0.1', overrides: { branchProb: 0.1 } }] },
    },
    'hyphae.angleVar': {
      title: 'Wiggle',
      description: 'Sets how much each tip turns at random at every step. At 0 the branches run straight.',
      illustrate: true,
      preview: { base: { ...B }, variants: [{ label: 'Wiggle 0', overrides: { angleVar: 0 } }, { label: 'Wiggle 1.5', overrides: { angleVar: 1.5 } }] },
    },
    'hyphae.segLen': {
      title: 'Segment Length',
      description: 'Sets how far a tip moves at each step, in millimeters.',
      illustrate: false,
    },
    'hyphae.maxBranches': {
      title: 'Max Branches',
      description: 'Sets the most branches allowed. Growth stops when this number is reached, which prevents runaway growth.',
      illustrate: false,
    },
  });
})();
