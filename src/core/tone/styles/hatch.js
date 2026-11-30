/**
 * ToneStyles "hatch" — user-facing wrapper around the reference hatch in stroke-styles.js.
 * Re-registers the id with a label, panel defaults and a named-control note when the line cap
 * enlarges the pitch. The generation itself is the reference implementation (not duplicated).
 */
(function registerHatchStyle(root) {
  'use strict';

  const Vectura = (root.Vectura = root.Vectura || {});
  const ToneStyles = Vectura.ToneStyles;
  const U = Vectura.ToneLineUtil;
  if (!ToneStyles || !U) return;
  const reference = ToneStyles.get('hatch');
  if (!reference) return;
  const cfg = () => Vectura.TONE_CONFIG || { hatch: { maxLines: 4000 }, defaultPenWidthMm: 0.3 };

  ToneStyles.register('hatch', {
    label: 'Hatch',
    defaults: { angleDeg: 45, spacingMm: 0.8, stepMm: 0.25 },
    generate(tone, params, rng) {
      const p = params || {};
      const paths = reference.generate(tone, p, rng);
      const diag = Math.hypot(tone.widthMm, tone.heightMm);
      const maxLines = Math.max(1, Math.floor(U.num(p.maxLines, cfg().hatch.maxLines || 4000)));
      const pitch = Math.max(U.num(p.spacingMm, 0.6), ToneStyles.minGapMm(U.num(p.penWidthMm, cfg().defaultPenWidthMm)));
      if (diag / pitch > maxLines) U.addNote(paths, 'Spacing', 'Hatch line cap reached: raise Spacing to keep the full picture.');
      return paths;
    },
  });
}(typeof window !== 'undefined' ? window : globalThis));
