/**
 * Ink sets configuration — window.Vectura.INK_SETS.
 *
 * Pure data for ink sets (named palettes of pen roles), the pen-count fallback chain, the ink-set
 * library and the Ink set section copy. Logic lives in src/core/ink-mix.js and src/core/ink-library.js;
 * the panel is src/ui/panels/ink-set-panel.js.
 *
 *   ROLES            ordered roles; choosing n pens uses the first n
 *   FALLBACK         role -> roles to try, in order, when the role has no pen at the current count
 *   MAX_PENS / MIN_PENS / DEFAULT_COUNT   pen-count stepper range
 *   BUILTIN          starter sets (hex per role); read-only, copied into the document by Apply
 *   LIBRARY          "My ink sets" UserLibraryStore settings
 *   OPTICAL          defaults + limits for the Optical mix tone style
 *   UI               copy (American English)
 */
(() => {
  const G = (typeof window !== 'undefined' ? window : globalThis);
  const Vectura = G.Vectura = G.Vectura || {};

  const ROLES = Object.freeze([
    Object.freeze({ id: 'key', label: 'Key' }),
    Object.freeze({ id: 'shadow', label: 'Shadow' }),
    Object.freeze({ id: 'accent', label: 'Accent' }),
    Object.freeze({ id: 'tint', label: 'Tint' }),
    Object.freeze({ id: 'paper', label: 'Paper' }),
  ]);

  // Tint -> Accent -> Shadow -> Key. Paper (a paper-colored highlight pen) borrows the Tint chain.
  const FALLBACK = Object.freeze({
    key: Object.freeze([]),
    shadow: Object.freeze(['key']),
    accent: Object.freeze(['shadow', 'key']),
    tint: Object.freeze(['accent', 'shadow', 'key']),
    paper: Object.freeze(['tint', 'accent', 'shadow', 'key']),
  });

  const set = (id, name, key, shadow, accent, tint, paper) => Object.freeze({
    id, name, roles: Object.freeze({ key, shadow, accent, tint, paper }),
  });

  const BUILTIN = Object.freeze([
    set('builtin-sepia', 'Sepia study', '#2a1d14', '#5b3a29', '#a8552f', '#d9a35a', '#fff8ec'),
    set('builtin-kraft', 'Kraft and white', '#1d1a17', '#5a3e2b', '#b5483a', '#d9a35a', '#ffffff'),
    set('builtin-process', 'Process mix', '#1a1a1a', '#0077b6', '#d6336c', '#f2c500', '#ffffff'),
    set('builtin-night', 'Night sheet', '#e9e6f2', '#6f7ff5', '#e05fa0', '#59d8c9', '#ffffff'),
    set('builtin-forest', 'Forest', '#16231b', '#2f5d46', '#b6623a', '#c9c27a', '#f6f1e0'),
  ]);

  Vectura.INK_SETS = Object.freeze({
    ROLES,
    FALLBACK,
    MIN_PENS: 1,
    MAX_PENS: 5,
    DEFAULT_COUNT: 3,
    BUILTIN,
    LIBRARY: Object.freeze({
      key: 'vectura.inkSets',
      schema: 'vectura-ink-sets',
      version: 1,
      itemsKey: 'sets',
      idPrefix: 'myink-',
      max: 64,
      maxBytes: 128 * 1024,
      nameMax: 48,
      fileStem: 'vectura-ink-sets',
    }),
    OPTICAL: Object.freeze({
      minGapPenFactor: 1.45, // pen spacing never below this x the pen width
      maxSegments: 400000,
      bayer: Object.freeze([0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5]),
    }),
    UI: Object.freeze({
      SECTION_TITLE: 'Ink set',
      SET_LABEL: 'Set',
      COUNT_LABEL: 'Pens',
      COUNT_DEC: 'Fewer pens',
      COUNT_INC: 'More pens',
      APPLY: 'Apply',
      APPLY_RECOLOR: 'Apply and recolor',
      APPLY_HINT: 'Apply adds the pens the set needs and leaves your existing inks alone. Apply and recolor also changes the colors of the pens in use.',
      SAVE: 'Save as set…',
      SAVE_PROMPT_TITLE: 'Save ink set',
      SAVE_PROMPT_MESSAGE: 'Name',
      SAVE_PROMPT_CONFIRM: 'Save',
      DEFAULT_NAME: 'My ink set',
      MENU_EXPORT: 'Export my ink sets',
      MENU_IMPORT: 'Import ink sets…',
      MENU_RENAME: 'Rename…',
      MENU_DELETE: 'Delete from my sets',
      GROUP_BUILTIN: 'Built in',
      GROUP_MINE: 'My ink sets',
      TOAST_APPLIED: 'Applied "{name}" ({count} pens)',
      TOAST_SAVED: 'Saved "{name}"',
      TOAST_EXPORTED: 'Exported {count} ink sets',
      TOAST_IMPORTED: 'Imported {count} ink sets',
      TOAST_NOTHING: 'No saved ink sets to export',
      TOAST_FAILED: 'Could not read that ink set file',
      TOAST_FULL: 'My ink sets is full',
      ROLE_HINT: 'Roles: Key carries the darks, Shadow the deep mixes, Accent the color, Tint the light washes, Paper a paper-colored highlight pen.',
      FALLBACK_NOTE: '{role} uses {from} at {count} pens',
    }),
  });
})();
