/**
 * Parameter info copy for "conformal". See common.js for the entry schema.
 * Keys are '<type>.<paramId>' (noise rack params: 'noise.<key>').
 */
(() => {
  const G = (typeof window !== 'undefined' ? window : globalThis);
  const Vectura = (G.Vectura = G.Vectura || {});
  Object.assign((Vectura.PARAM_INFO = Vectura.PARAM_INFO || {}), {
    'conformal.airfoilCamber': {
      title: 'Airfoil Camber',
      description: 'Arches the wing shape up (positive) or down (negative). At 0 the shape is symmetric, and the flow lines bend to follow the arch.',
      illustrate: true,
      preview: {
        base: { mapType: 'joukowski', airfoilThickness: 0.12, scale: 16, uLines: 6, vLines: 8 },
        variants: [
          { label: 'Camber 0', overrides: { airfoilCamber: 0 } },
          { label: 'Camber 0.3', overrides: { airfoilCamber: 0.3 } },
        ],
      },
    },
    'conformal.airfoilThickness': {
      title: 'Airfoil Thickness',
      description: 'Sets how thick the wing shape is. At 0 the wing is a thin sheet; higher values give a rounder, fatter nose.',
      illustrate: true,
      preview: {
        base: { mapType: 'joukowski', airfoilCamber: 0.1, scale: 16, uLines: 6, vLines: 8 },
        variants: [
          { label: 'Thickness 0', overrides: { airfoilThickness: 0 } },
          { label: 'Thickness 0.3', overrides: { airfoilThickness: 0.3 } },
        ],
      },
    },
  });
})();
