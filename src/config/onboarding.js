/**
 * Vectura Studio - empty-canvas onboarding copy (wave 2, workflow lane).
 *
 * Single source of truth for the four starting actions shown on an empty sheet (algorithm and
 * import on the top row, draw and write below) and for the gesture pill that appears once a tool is chosen. The pill text itself is built from
 * `Vectura.HINTS` (src/config/hints.js) so the wording never drifts from the status bar.
 * Consumed by `src/ui/shell/canvas-onboarding.js`.
 */
/* w2-workflow */
(() => {
  const G = (typeof window !== 'undefined' ? window : globalThis);
  const Vectura = G.Vectura = G.Vectura || {};

  Vectura.ONBOARDING = {
    // How often (ms) the overlay re-checks layer count, tool and Start Page / tour state.
    pollMs: 120,
    strings: {
      title: 'Start your drawing',
      subtitle: 'Pick a way to begin. You can change your mind at any time.',
      pillSeparator: '  ·  ',
      pillToolLabel: '{tool}:',
      regionLabel: 'Empty sheet: choose how to start',
      pillLabel: 'How to use the current tool',
      /* w3-start-algo */
      algorithmPickerLabel: 'Choose an algorithm to start from',
      // Algorithm picker pane (src/ui/shell/algorithm-picker-pane.js).
      pickerTitle: 'Start from an algorithm',
      pickerSubtitle: 'Pick one to add a layer to the sheet. You can change every setting afterwards.',
      pickerSearchLabel: 'Search algorithms',
      pickerSearchPlaceholder: 'Search {n} algorithms',
      pickerEscHint: 'Esc',
      pickerClose: 'Close picker',
      pickerCategoryAll: 'All',
      pickerCategoryLabel: 'Algorithm category',
      pickerTags: 'Tags',
      pickerTagsLabel: 'Filter by tags',
      pickerIntent: 'Intent',
      pickerTraits: 'Traits',
      pickerClear: 'Clear',
      pickerClearAll: 'Clear all',
      pickerFilteredBy: 'Filtered by',
      pickerRemoveTag: 'Remove tag {tag}',
      pickerMatches: '{n} of {total} match',
      pickerPreview: 'Preview',
      pickerPreviewCollapse: 'Collapse preview',
      pickerPreviewExpand: 'Expand preview',
      pickerModeOpen: 'Click to preview \u00b7 double-click to start',
      pickerModeClosed: 'Click to start',
      pickerRecent: 'Recently used',
      pickerGoodFor: 'Good for',
      pickerRailTags: 'Tags',
      pickerStarterLooks: 'Starter looks',
      pickerStart: 'Start with {name}',
      pickerBrowsePresets: 'Browse presets',
      pickerNoDescription: 'No description is available for this algorithm yet.',
      pickerEmptyTitle: 'No algorithms match',
      pickerEmptyHint: 'Try a shorter name, remove a tag, or switch to the All tab.',
      pickerEmptyClear: 'Clear search and filters',
      pickerRendering: 'Rendering\u2026',
      pickerLookLabel: 'Start with the {look} look',
      pickerOverflowChip: '+{n}',
      /* end w3-start-algo */
    },
    // `tool` + optional `penMode` select the tool; `action` names a top-menu button id to trigger.
    actions: [
      /* w3-start-algo: `picker: 'algorithm'` opens the Add Layer algorithm list (#lvl-algo-submenu). */
      {
        id: 'algorithm', label: 'Start from algorithm',
        description: 'Add a generator layer with its usual settings',
        icon: 'algorithm', picker: 'algorithm',
      },
      /* end w3-start-algo */
      {
        id: 'import', label: 'Import',
        description: 'Bring in an SVG or JSON path file',
        icon: 'import', action: 'btn-import-svg',
      },
      {
        id: 'draw', label: 'Draw',
        description: 'Sketch freehand lines and curves',
        icon: 'pen-draw', tool: 'pen', penMode: 'draw',
      },
      {
        id: 'write', label: 'Write',
        description: 'Type text onto the sheet',
        icon: 'type', tool: 'type',
      },
    ],
    // Tools that are idle states, not a "chosen drawing tool": no pill for them.
    idleTools: ['select', 'direct', 'lasso', 'hand'],
  };
})();
/* end w2-workflow */
