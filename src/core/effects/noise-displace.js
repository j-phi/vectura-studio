/*
 * Vectura Studio - Noise displace effect (registers into Vectura.Effects).
 * Hosts a full Noise Rack stack and displaces every point through
 * NoiseRack.displacePaths (parity oracle: svgdistort's displacement).
 */
(() => {
  const Vectura = (window.Vectura = window.Vectura || {});
  const E = Vectura.Effects;
  const CFG = Vectura.EFFECTS_CONFIG || {};
  if (!E || !E.register) return;
  const D = (CFG.defaults || {}).noise || {};
  const R = (CFG.ranges || {}).noise || {};

  const baseNoise = () => {
    const shape = Vectura.NoiseRack?.baseLayerShape?.() || { enabled: true, type: 'simplex', blend: 'add', amplitude: 1, zoom: 0.02 };
    return { ...shape, amplitude: D.amplitude ?? 1.5, zoom: D.zoom ?? 0.05 };
  };

  const clampLayer = (nl, s) => ({
    ...nl,
    amplitude: Math.min(R.amplitude?.max ?? 20, Math.max(R.amplitude?.min ?? 0, (nl.amplitude ?? 1) * s)),
    zoom: Math.min(R.zoom?.max ?? 0.5, Math.max(R.zoom?.min ?? 0.001, (nl.zoom ?? 0.02) / s)),
  });

  E.register('noise', {
    label: (CFG.labels || {}).noise || 'Noise displace',
    category: 'noise',
    menuGroup: 'Distort',
    defaults: () => ({ noises: [baseNoise()], limitExtremes: false }),
    schema: [
      { key: 'noises', label: 'Noise', type: 'custom' },
      { key: 'limitExtremes', label: 'Limit extremes', type: 'checkbox' },
    ],
    envelope: { strength: true, falloff: true, seed: true },
    pointwise: true,
    needsResample: true,
    apply(paths, p, ctx) {
      const Noise = Vectura.SimpleNoise;
      const seed = ctx.seed || 0;
      const noise = new Noise(seed);
      return Vectura.NoiseRack.displacePaths(paths, p.noises, {
        noise,
        seed,
        offset: CFG.noiseOffset,
        limitExtremes: Boolean(p.limitExtremes),
      });
    },
    scaleParams(p, s) {
      return { ...p, noises: (p.noises || []).map((nl) => clampLayer(nl, s)) };
    },
    summary(p) {
      const layers = (p.noises || []).filter((n) => n && n.enabled !== false);
      if (!layers.length) return 'no noise';
      const first = layers[0];
      const more = layers.length > 1 ? ` +${layers.length - 1}` : '';
      return `${first.type || 'simplex'} · ${E.fmt(first.amplitude ?? 1)} mm${more}`;
    },
  });
})();
