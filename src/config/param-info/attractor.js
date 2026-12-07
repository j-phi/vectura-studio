/**
 * Parameter info copy for "attractor". See common.js for the entry schema.
 */
(() => {
  const G = (typeof window !== 'undefined' ? window : globalThis);
  const Vectura = (G.Vectura = G.Vectura || {});
  Object.assign((Vectura.PARAM_INFO = Vectura.PARAM_INFO || {}), {
    'attractor.preset': {
      title: 'Preset',
      description: 'Loads a saved set of Attractor values. Choose Custom to keep your own values.',
      illustrate: false,
    },
    'attractor.type': {
      title: 'Attractor Type',
      description: 'Picks the chaotic system that draws the path. Lorenz draws two tilted wings that the line loops around. Aizawa draws rings that spiral around a center.',
      illustrate: true,
      preview: {
        base: { iter: 5000, dt: 0.005, sigma: 10, rho: 28, beta: 2.66 },
        variants: [
          { label: 'Lorenz', overrides: { type: 'lorenz', scale: 1.4 } },
          { label: 'Aizawa', overrides: { type: 'aizawa', scale: 22 } },
        ],
      },
    },
    'attractor.scale': {
      title: 'Scale',
      description: 'Sets how many millimeters one unit of the system covers. Higher values draw a bigger shape.',
      illustrate: false,
    },
    'attractor.iter': {
      title: 'Iterations',
      description: 'Sets how many steps the path takes. More steps draw a longer, denser line. Fewer steps stop early.',
      illustrate: false,
    },
    'attractor.sigma': {
      title: 'Sigma',
      description: 'Sets how quickly X follows Y in the Lorenz equations. It changes how fast the path swings between the two wings. Lorenz only.',
      illustrate: false,
    },
    'attractor.rho': {
      title: 'Rho',
      description: 'Sets how hard the Lorenz system is driven. Low values (below about 14) settle into a small spot. High values (about 25 and up) loop between the two wings. Lorenz only.',
      illustrate: true,
      preview: {
        base: { type: 'lorenz', iter: 5000, dt: 0.005, sigma: 10, beta: 2.66, scale: 1.4 },
        variants: [
          { label: 'Rho 10', overrides: { rho: 10 } },
          { label: 'Rho 28', overrides: { rho: 28 } },
        ],
      },
    },
    'attractor.beta': {
      title: 'Beta',
      description: 'Sets how fast the Z value fades back toward zero in the Lorenz equations. It changes the height and shape of the wings. Lorenz only.',
      illustrate: false,
    },
    'attractor.dt': {
      title: 'Time Step',
      description: 'Sets how far each step moves along the path. Small values draw a smooth line. Large values draw longer, more angular steps.',
      illustrate: false,
    },
  });
})();
