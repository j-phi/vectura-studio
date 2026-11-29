/*
 * Vectura Studio - Bespoke effect editors for Ripple, Jitter, Twist, Taper and Clip
 * (layer-effects 4B, spec 10.2, 11.2-11.5).
 *
 * Each editor is a layout over the effect's registry schema, in Mirror's visual language: a picture
 * toggle where a drawing explains the choice, paired two-column sliders, a dial + slider for angles,
 * info triggers and a plain-language hint. Every schema key is reachable (the integration test walks
 * def.schema), edits go through ui.effects (one undo entry per drag), and the universal envelope
 * (Strength, Falloff, Seed) stays under the type controls. Jitter owns its Seed row, which sits
 * first because the seed is the effect's main control.
 *
 * Copy lives here as presentation (labels come from the schema, info text from EFFECTS_CONFIG.info).
 */
(() => {
  'use strict';
  const Vectura = (window.Vectura = window.Vectura || {});
  const UI = (Vectura.UI = Vectura.UI || {});
  UI.BasicEditors = UI.BasicEditors || {};

  const COPY = {
    twistHint: 'Twists about the layer’s center: the farther a point is from it, the more it turns. The center follows the layer, so it has no handle of its own.',
    jitterHint: 'Every point moves a random distance, up to Amount, in a random direction. The same seed always gives the same wobble.',
  };

  const LAYOUTS = {
    ripple: [
      { type: 'picture', key: 'direction', variant: 'mode' },
      { type: 'pair', keys: ['amplitude', 'wavelength'] },
      { type: 'angle', key: 'phase' },
      { type: 'switch', key: 'limitExtremes' },
    ],
    jitter: [
      { type: 'seed' },
      { type: 'range', key: 'amount' },
      { type: 'switch', key: 'limitExtremes' },
      { type: 'note', text: COPY.jitterHint },
    ],
    twist: [
      { type: 'angle', key: 'angle' },
      { type: 'note', text: COPY.twistHint },
    ],
    taper: [
      { type: 'picture', key: 'axis', variant: 'side' },
      { type: 'range', key: 'amount' },
    ],
    clip: [
      { type: 'range', key: 'radius' },
      { type: 'picture', key: 'center', variant: 'side' },
    ],
  };

  const register = () => {
    const ED = UI.EffectEditor;
    const REG = UI.EffectEditors;
    if (!ED || !ED.layoutEditor || !REG || typeof REG.register !== 'function') return;
    Object.keys(LAYOUTS).forEach((type) => {
      REG.register(type, ED.layoutEditor(LAYOUTS[type], { ownsSeed: type === 'jitter' }));
    });
  };
  register();

  UI.BasicEditors = Object.assign(UI.BasicEditors, { LAYOUTS, COPY, register });
})();
