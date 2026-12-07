/**
 * Vectura Studio - parametric shapes offered in the Shape tool flyout (wave 2, workflow lane).
 *
 * Each entry is placed with the algorithm-draw gesture (drag a box) and stays an ordinary algorithm
 * layer, so every parameter remains editable from the layer controls afterward.
 *   algo   algorithm layer type to create
 *   params default parameter overrides for the new layer (applied through ALGO_DEFAULTS at creation)
 */
/* w2-workflow */
(() => {
  const G = (typeof window !== 'undefined' ? window : globalThis);
  const Vectura = G.Vectura = G.Vectura || {};

  Vectura.PARAMETRIC_SHAPES = [
    { id: 'spiral', label: 'Spiral', algo: 'spiral', params: { loops: 5, noiseAmp: 0, noises: [] } },
    { id: 'spirograph', label: 'Spirograph', algo: 'spirograph', params: { mainShape: 'oval', gearTeeth: 37, penOffset: 70, rollMode: 'inside', curveResolution: 1000 } },
    // Lissajous is a two-pendulum Harmonograph (format v6). The figure is still described by the
    // Lissajous numbers; HarmonographMigrations maps them to pendulums when the shape is placed.
    {
      id: 'lissajous',
      label: 'Lissajous',
      algo: 'harmonograph',
      get params() {
        const mig = Vectura.HarmonographMigrations;
        const mapped = mig ? mig.lissajousToHarmonograph({ freqX: 3, freqY: 2, phase: 1.57, damping: 0, resolution: 400, closeLines: true, preset: 'custom' }, null) : {};
        return mapped;
      },
    },
  ];
})();
/* end w2-workflow */
