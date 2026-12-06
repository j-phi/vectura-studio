/**
 * Parameter info copy for "svgDistort". See common.js for the entry schema.
 */
(() => {
  const G = (typeof window !== 'undefined' ? window : globalThis);
  const Vectura = (G.Vectura = G.Vectura || {});
  Object.assign((Vectura.PARAM_INFO = Vectura.PARAM_INFO || {}), {
    'svgDistort.preset': {
      title: 'Preset',
      description: 'Loads a saved set of settings for this algorithm. It replaces the current values of this layer.',
      illustrate: false,
    },
    'svgDistort.showOutlines': {
      title: 'Show Outlines',
      description: 'Draws the outlines of the imported artwork. Off leaves only the fills.',
      illustrate: false,
    },
    'svgDistort.autoFit': {
      title: 'Auto Fit to Canvas',
      description: 'Scales the imported artwork to fit inside the margins. Off keeps its original size.',
      illustrate: false,
    },
    'svgDistort.noiseTarget': {
      title: 'Apply Noise To',
      description: 'Chooses which paths the Noise Rack distorts: all paths, only outlines, or only fills. Only when a noise layer is on.',
      illustrate: false,
    },
  });
})();
