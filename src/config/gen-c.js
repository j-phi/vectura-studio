/* w2-gen-c: shared config for Marbling (gesture field specs) and Radial Rays. */
(() => {
  const Vectura = (window.Vectura = window.Vectura || {});

  // Marbling gestures are stored in params.gestures as an ordered list of plain objects
  // ({ type, ...fields }) and replayed from the empty tray on every generate, so editing,
  // reordering, deleting and "Undo last gesture" are exact. Field values are in millimeters from
  // the page center unless the unit says otherwise.
  const MARBLING = {
    maxGestures: 60,
    maxPoints: 160000,
    gestureOrder: ['drop', 'rake', 'comb', 'swirl'],
    gestures: {
      drop: {
        label: 'Drop',
        hint: 'Ink drop: concentric rings that push everything already on the tray outward.',
        defaults: { x: 0, y: 0, radius: 24, rings: 6 },
        fields: [
          { key: 'x', label: 'X', min: -200, max: 200, step: 1, unit: 'mm' },
          { key: 'y', label: 'Y', min: -150, max: 150, step: 1, unit: 'mm' },
          { key: 'radius', label: 'Radius', min: 2, max: 120, step: 0.5, unit: 'mm' },
          { key: 'rings', label: 'Rings', min: 1, max: 14, step: 1, unit: '' },
        ],
      },
      rake: {
        label: 'Rake',
        hint: 'One tine dragged along a direction; the pull fades with distance from its path.',
        defaults: { x: 0, y: 0, angle: 0, alpha: 40, lambda: 12 },
        fields: [
          { key: 'x', label: 'X', min: -200, max: 200, step: 1, unit: 'mm' },
          { key: 'y', label: 'Y', min: -150, max: 150, step: 1, unit: 'mm' },
          { key: 'angle', label: 'Direction', min: -180, max: 180, step: 1, unit: '\u00b0' },
          { key: 'alpha', label: 'Pull', min: -200, max: 200, step: 1, unit: 'mm' },
          { key: 'lambda', label: 'Falloff', min: 0.5, max: 80, step: 0.5, unit: 'mm' },
        ],
      },
      comb: {
        label: 'Comb',
        hint: 'Several evenly spaced tines dragged together, each with a sinusoidal profile.',
        defaults: { x: 0, y: 0, angle: 90, alpha: 30, spacing: 14, tines: 7 },
        fields: [
          { key: 'x', label: 'X', min: -200, max: 200, step: 1, unit: 'mm' },
          { key: 'y', label: 'Y', min: -150, max: 150, step: 1, unit: 'mm' },
          { key: 'angle', label: 'Direction', min: -180, max: 180, step: 1, unit: '\u00b0' },
          { key: 'alpha', label: 'Pull', min: -200, max: 200, step: 1, unit: 'mm' },
          { key: 'spacing', label: 'Tine Spacing', min: 2, max: 60, step: 0.5, unit: 'mm' },
          { key: 'tines', label: 'Tines', min: 1, max: 24, step: 1, unit: '' },
        ],
      },
      swirl: {
        label: 'Swirl',
        hint: 'Rotates the ink about a point; the twist fades smoothly to zero at the radius.',
        defaults: { x: 0, y: 0, angle: 120, radius: 50 },
        fields: [
          { key: 'x', label: 'X', min: -200, max: 200, step: 1, unit: 'mm' },
          { key: 'y', label: 'Y', min: -150, max: 150, step: 1, unit: 'mm' },
          { key: 'angle', label: 'Twist', min: -720, max: 720, step: 5, unit: '\u00b0' },
          { key: 'radius', label: 'Radius', min: 5, max: 200, step: 1, unit: 'mm' },
        ],
      },
    },
  };

  Vectura.GEN_C_CONFIG = { marbling: MARBLING };
})();
