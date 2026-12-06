/**
 * Parameter info copy for "codeSketch". See common.js for the entry schema.
 */
(() => {
  const G = (typeof window !== 'undefined' ? window : globalThis);
  const Vectura = (G.Vectura = G.Vectura || {});
  Object.assign((Vectura.PARAM_INFO = Vectura.PARAM_INFO || {}), {
    'codeSketch.preset': {
      title: 'Preset',
      description: 'Loads a saved sketch with its code and settings. It replaces the current sketch.',
      illustrate: false,
    },
    'codeSketch.seed': {
      title: 'Variation (Seed)',
      description: 'Sets the seed for the random functions in the sketch. The same seed gives the same result. Change it for a new variation.',
      illustrate: false,
    },
    'codeSketch.timeoutMs': {
      title: 'Time Limit',
      description: 'Sets how long the sketch may run, in milliseconds. A sketch that runs longer is stopped and shows an error.',
      illustrate: false,
    },
    'codeSketch.maxPaths': {
      title: 'Path Cap',
      description: 'Sets the most paths the sketch may output. Extra paths are dropped and a notice appears.',
      illustrate: false,
    },
    'codeSketch.maxPointsK': {
      title: 'Point Cap',
      description: 'Sets the most points the sketch may output, in thousands. Extra points are dropped and a notice appears.',
      illustrate: false,
    },
  });
})();
