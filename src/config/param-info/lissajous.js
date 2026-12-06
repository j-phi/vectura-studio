/**
 * Parameter info copy for "lissajous". See common.js for the entry schema.
 */
(() => {
  const G = (typeof window !== 'undefined' ? window : globalThis);
  const Vectura = (G.Vectura = G.Vectura || {});
  Object.assign((Vectura.PARAM_INFO = Vectura.PARAM_INFO || {}), {
    'lissajous.preset': {
      title: 'Preset',
      description: 'Loads a saved set of Lissajous values. Choose Custom to keep your own values.',
      illustrate: false,
    },
    'lissajous.freqX': {
      title: 'Freq X',
      description: 'Sets how fast the line swings left and right. The ratio of Freq X to Freq Y sets how many lobes the knot has across and down.',
      illustrate: true,
      preview: {
        base: { freqY: 2, phase: 1.5, damping: 0, resolution: 200 },
        variants: [
          { label: 'Freq X 1', overrides: { freqX: 1 } },
          { label: 'Freq X 3', overrides: { freqX: 3 } },
        ],
      },
    },
    'lissajous.freqY': {
      title: 'Freq Y',
      description: 'Sets how fast the line swings up and down. The ratio of Freq X to Freq Y sets how many lobes the knot has across and down.',
      illustrate: false,
    },
    'lissajous.damping': {
      title: 'Damping',
      description: 'Sets how fast the curve shrinks toward the center as it draws. At 0 it keeps its size; higher values spiral inward faster.',
      illustrate: true,
      preview: {
        base: { freqX: 0.5, freqY: 0.5, phase: 1.57, resolution: 100 },
        variants: [
          { label: 'Damping 0', overrides: { damping: 0 } },
          { label: 'Damping 0.01', overrides: { damping: 0.01 } },
        ],
      },
    },
    'lissajous.phase': {
      title: 'Phase',
      description: 'Delays the left-right swing against the up-down swing. Changing it opens or closes the knot, from a flat line to a full loop.',
      illustrate: true,
      preview: {
        base: { freqX: 3, freqY: 3, damping: 0, resolution: 200 },
        variants: [
          { label: 'Phase 0°', overrides: { phase: 0 } },
          { label: 'Phase 90°', overrides: { phase: 1.57 } },
        ],
      },
    },
    'lissajous.resolution': {
      title: 'Resolution',
      description: 'Sets how many points draw each swing. Higher values give a smoother line and more points to plot.',
      illustrate: false,
    },
    'lissajous.scale': {
      title: 'Scale',
      description: 'Sets the size of the curve. At 1 it spans 80% of the shorter canvas side.',
      illustrate: false,
    },
    'lissajous.truncateStart': {
      title: 'Truncate Start',
      description: 'Cuts this percent of the line length off the start of the curve. Use it to drop the outer start of a damped curve.',
      illustrate: false,
    },
    'lissajous.truncateEnd': {
      title: 'Truncate End',
      description: 'Cuts this percent of the line length off the end of the curve. Use it to drop the inner end of a damped curve.',
      illustrate: false,
    },
    'lissajous.closeLines': {
      title: 'Close Lines',
      description: 'Trims loose line ends back to the point where they cross the curve, so the ends do not stick out.',
      illustrate: false,
    },
  });
})();
