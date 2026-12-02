/**
 * Shared Noise Rack channel reader for the picture algorithms (w2-image-e).
 *
 * Each enabled layer of `p.noises` is one CHANNEL; `channel(i)` returns a sampler (x, y) -> value
 * in roughly [-1, 1] for the i-th layer (1-based), `combined` blends the whole stack. An empty
 * stack gives no channels, so layers saved before the rack existed here behave exactly as before.
 */
(() => {
  const Vectura = (window.Vectura = window.Vectura || {});

  const create = (p, noise, bounds = {}) => {
    const NR = Vectura.NoiseRack;
    const stack = Array.isArray(p && p.noises) ? p.noises : [];
    if (!NR || !stack.length) return { count: 0, channel: () => null, combined: null };
    const rack = NR.createEvaluator({ noise, seed: (p && p.seed) ?? 0 });
    const base = NR.baseLayerShape();
    const width = Number(bounds.width) || 0;
    const height = Number(bounds.height) || 0;
    const layers = stack.map((layer) => ({ ...base, ...(layer || {}) }));
    const sampler = (layer) => (x, y) => {
      const sx = layer.type === 'polygon' ? x - width / 2 : x;
      const sy = layer.type === 'polygon' ? y - height / 2 : y;
      return rack.sampleScalar(sx, sy, layer, { worldX: x, worldY: y });
    };
    const channels = layers.map((layer) => (layer.enabled === false ? null : sampler(layer)));
    const live = layers.filter((layer) => layer.enabled !== false);
    const maxAmp = live.reduce((sum, layer) => sum + Math.abs(layer.amplitude ?? 0), 0) || 1;
    const combined = live.length
      ? (x, y) => {
        let acc;
        live.forEach((layer) => {
          const v = sampler(layer)(x, y) * (layer.amplitude ?? 1);
          acc = NR.combineBlend({ combined: acc, value: v, blend: layer.blend || 'add', maxAmplitude: maxAmp });
        });
        return acc ?? 0;
      }
      : null;
    return { count: channels.length, channel: (i) => channels[i - 1] || null, combined };
  };

  Vectura.ImageNoiseField = { create };
})();
