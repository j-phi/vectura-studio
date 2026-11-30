/**
 * ToneStyles "crosshatch" — up to four hatch layers at different angles. Each deeper layer only
 * appears where the tone is darker (its coverage is remapped from a rising threshold), so shadows
 * build up crossing lines while lights stay a single pass. Reuses the reference hatch per layer.
 */
(function registerCrossHatchStyle(root) {
  'use strict';

  const Vectura = (root.Vectura = root.Vectura || {});
  const ToneStyles = Vectura.ToneStyles;
  const U = Vectura.ToneLineUtil;
  if (!ToneStyles || !U) return;

  const ANGLE_OFFSETS = [0, 90, 45, 135];

  ToneStyles.register('crosshatch', {
    label: 'Cross-hatch',
    defaults: { angleDeg: 45, spacingMm: 0.9, layers: 3, spread: 0.85, stepMm: 0.25 },
    generate(tone, params, rng) {
      const p = params || {};
      const layers = U.clamp(Math.round(U.num(p.layers, 3)), 1, 4);
      const spread = U.clamp(U.num(p.spread, 0.85), 0, 0.95);
      const base = U.num(p.angleDeg, 45);
      const out = [];
      for (let i = 0; i < layers; i++) {
        const t = (spread * i) / 4;
        const view = i === 0 ? tone : U.mapTone(tone, (c) => (c <= t ? 0 : (c - t) / (1 - t)));
        const part = ToneStyles.generate('hatch', view, { ...p, angleDeg: base + ANGLE_OFFSETS[i] }, rng);
        for (const path of part) { path.meta = { ...(path.meta || {}), algorithm: 'tone-hatch', layer: i }; out.push(path); }
        if (part.notes) part.notes.forEach((n) => U.addNote(out, n.control, n.message));
      }
      return out;
    },
  });
}(typeof window !== 'undefined' ? window : globalThis));
