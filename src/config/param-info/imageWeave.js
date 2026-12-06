/**
 * Parameter info copy for "imageWeave". See common.js for the entry schema.
 */
(() => {
  const G = (typeof window !== 'undefined' ? window : globalThis);
  const Vectura = (G.Vectura = G.Vectura || {});
  Object.assign((Vectura.PARAM_INFO = Vectura.PARAM_INFO || {}), {
    'imageWeave.continuity': {
      title: 'Continuity',
      description: 'Threads adjacent weave rows into one boustrophedon stroke (single) or stitches them with ladder connectors on both ends (double).',
    },
  });
})();
