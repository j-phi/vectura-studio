/**
 * Parameter info copy for "lissajous". See common.js for the entry schema.
 */
(() => {
  const G = (typeof window !== 'undefined' ? window : globalThis);
  const Vectura = (G.Vectura = G.Vectura || {});
  Object.assign((Vectura.PARAM_INFO = Vectura.PARAM_INFO || {}), {
    'lissajous.freqX': {
      title: 'Freq X',
      description: 'Oscillation rate along the X axis.',
    },
    'lissajous.freqY': {
      title: 'Freq Y',
      description: 'Oscillation rate along the Y axis.',
    },
    'lissajous.damping': {
      title: 'Damping',
      description: 'How quickly the curve decays over time. Higher values shorten the trail.',
    },
    'lissajous.phase': {
      title: 'Phase',
      description: 'Shifts the X wave relative to Y, changing the knot shape.',
    },
    'lissajous.resolution': {
      title: 'Resolution',
      description: 'Number of samples along the curve. Higher values create smoother lines.',
    },
    'lissajous.scale': {
      title: 'Scale',
      description: 'Overall size of the Lissajous curve.',
    },
    'lissajous.truncateStart': {
      title: 'Truncate Start',
      description: 'Removes 0-100% of the curve length from the starting endpoint before any close-line trimming runs.',
    },
    'lissajous.truncateEnd': {
      title: 'Truncate End',
      description: 'Removes 0-100% of the curve length from the ending endpoint before any close-line trimming runs.',
    },
    'lissajous.closeLines': {
      title: 'Close Lines',
      description: 'Trims loose tail ends back to self-intersection cutpoints instead of forcing the curve to loop closed.',
    },
  });
})();
