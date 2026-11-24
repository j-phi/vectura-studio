/*
 * Vectura Studio - Layer Effects UI copy (Vectura.EFFECTS_UI).
 *
 * Every label, toast, disabled reason, shortcut pair and timing for the Layer
 * Effects surfaces (spec sections 1-6). American English, sentence case,
 * curly quotes. Templates use {name} placeholders, filled by EFFECTS_UI.format().
 * Pure data plus three tiny helpers (plural, format, typeName); no DOM.
 *
 * Consumers: Vectura.UI.EffectsCommands (1D), then the menus (2C), Layers rows
 * (2B), Effects tab (2A) and canvas chip (2D).
 */
(() => {
  const Vectura = (window.Vectura = window.Vectura || {});

  // Effect type display names (card titles, toasts). Registry labels win when present.
  const typeNames = {
    ripple: 'Ripple',
    noise: 'Noise displace',
    jitter: 'Jitter',
    twist: 'Twist',
    taper: 'Taper',
    clip: 'Clip · Circle',
    mirror: 'Mirror',
  };

  // Menu item labels (effect-type items apply at once: no ellipsis).
  const itemNames = {
    ripple: 'Ripple',
    noise: 'Noise displace',
    jitter: 'Jitter',
    twist: 'Twist',
    taper: 'Taper',
    clip: 'Circle',
    'mirror:line': 'Line',
    'mirror:radial': 'Radial',
    'mirror:arc': 'Arc',
    'mirror:wallpaper': 'Wallpaper',
  };

  // Add-effect menu content (Effect menu, Add effect submenu, footer fx menu).
  const categories = [
    { id: 'distort', label: 'Distort', items: ['ripple', 'noise', 'jitter', 'twist'] },
    { id: 'shape', label: 'Shape', items: ['taper'] },
    { id: 'clip', label: 'Clip', items: ['clip'] },
    { id: 'mirror', label: 'Mirror', items: ['mirror:line', 'mirror:radial', 'mirror:arc', 'mirror:wallpaper'] },
  ];

  const EFFECTS_UI = {
    typeNames,
    itemNames,
    categories,

    // Shortcut pairs for data-shortcut-mac / data-shortcut-win. `code` is the
    // KeyboardEvent.code to match (on a Mac, Option+E makes e.key an accent).
    shortcuts: {
      applyLast: { mac: 'Shift+Opt+E', win: 'Shift+Alt+E', code: 'KeyE' },
      moveUp: { mac: 'Opt+Up', win: 'Alt+Up', code: 'ArrowUp' },
      moveDown: { mac: 'Opt+Down', win: 'Alt+Down', code: 'ArrowDown' },
      deleteEffect: { mac: 'Backspace', win: 'Delete', code: 'Backspace' },
    },

    // Toast timing (spec 6.3): 3 s, or 8 s when the toast carries actions.
    timing: { toast: 3000, toastWithActions: 8000, maxCappedValues: 0 },

    // Menu and button labels. A string is final; a template takes variables.
    labels: {
      addEffect: 'Add effect',
      addGroupEffect: 'Add group effect',
      applyLast: 'Apply last effect',
      applyLastNamed: 'Apply “{name}”',
      effectOptions: 'Effect options…',
      enableEffect: 'Enable effect',
      disableEffect: 'Disable effect',
      duplicateEffect: 'Duplicate effect',
      copyEffect: 'Copy effect',
      copyEffects: 'Copy effects',
      copyEffectsFrom: 'Copy effects from {name}',
      pasteEffects: 'Paste effects',
      pasteEffectsTo: 'Paste effects to {count}',
      pasteNamed: 'Paste “{name}”',
      moveUp: 'Move up',
      moveDown: 'Move down',
      moveToGroup: 'Move to “{group}”',
      moveEffectsToGroup: 'Move effects to “{group}”',
      resetToDefaults: 'Reset to defaults',
      deleteEffect: 'Delete effect',
      clearEffects: 'Clear effects',
      clearEffectsOn: 'Clear effects on {count}',
      hideEffects: 'Hide effects',
      showEffects: 'Show effects',
      expandEffects: 'Expand effects',
      expandEffectsGroup: 'Expand effects (group and layers)',
      scaleEffects: 'Scale effects…',
      hideAllEffects: 'Hide all effects',
      expandAllRows: 'Expand all effect rows',
      collapseAllRows: 'Collapse all effect rows',
      changeType: 'Change type',
      addEffectButton: '+ Add effect',
      effectsTab: 'Effects',
      algorithmTab: 'Algorithm',
      mirrorCaption: 'Groups the {count} selected layers',
      mirrorOrderCaption: 'Effects above Mirror are mirrored. Effects below it are not.',
    },

    // Disabled reasons (title on aria-disabled items).
    reasons: {
      locked: 'Layer is locked',
      noTarget: 'Select a layer or group',
      selectOne: 'Select one layer',
      nothingToPaste: 'Nothing to paste',
      noEffectsToCopy: 'No effects to copy',
      noEffectsToClear: 'No effects to clear',
      noEffectsToExpand: 'No effects to expand',
      noEffectsToScale: 'No effects to scale',
      noEffectApplied: 'No effect applied yet',
      alreadyDefaults: 'Already at defaults',
      noParent: 'This layer is not in a group',
      noEffects: 'No effects',
      effectLocked: 'Effect is locked',
      first: 'Already first',
      last: 'Already last',
      unsupported: 'Effects aren’t available on 3D scenes yet.',
      expandUnavailable: 'Expand is not available yet',
    },

    // Toast messages. `undo` toasts carry an Undo action.
    toasts: {
      added: 'Added {name} to {count}. To share one effect, group them and add it to the group.',
      deleted: 'Deleted {name}',
      pastedList: 'Pasted {effects} to {target}',
      replacedList: 'Replaced {effects} on {target}',
      pastedOne: 'Pasted {name} to {target}',
      cleared: 'Cleared {effects}',
      expanded: 'Expanded effects into paths',
      movedToGroup: 'Moved {what} to “{group}”',
      scaled: 'Scaled effects to {percent}%',
      scaledCapped: ' · {values} capped at {their} maximum',
      moved: 'Moved {what} to {target}',
      copied: 'Copied {what} to {target}',
      movedReplacing: 'Moved {what} to {target}, replacing {replaced}',
      copiedReplacing: 'Copied {what} to {target}, replacing {replaced}',
      copyInstead: 'Copy instead',
      moveInstead: 'Move instead',
      undo: 'Undo',
      ungrouped: 'Ungrouped. {effects} removed',
      nothingToUndo: 'Nothing to undo.',
      lockedSkipped: '{count} locked skipped',
    },

    // Drag and drop feedback (Layers rows, Effects cards, touch chooser).
    drag: {
      moveOne: 'Move {name}',
      copyOne: 'Copy {name}',
      moveHere: 'Move here',
      copyHere: 'Copy here',
      moveAll: 'Move effects',
      copyAll: 'Copy effects',
      copyReplace: 'Copy · replace {effects}',
      moveReplace: 'Move · replace {effects}',
      cancel: 'Cancel',
      locked: 'Layer is locked',
      hint: '⌥-drag fx onto this layer to copy effects',
      ghostMove: 'fx',
      ghostCopy: 'fx +',
      announceMoved: '{name} moved to position {to} of {total}',
    },

    // Document-wide hide.
    hidden: {
      chip: 'Effects hidden',
      chipAction: 'Show',
      exportWarning: 'Effects are hidden. The export will not include them.',
    },

    // Multi-selection banner at the top of the Effects tab.
    banner: '{count} selected. Showing {name}. Effect menu commands apply to all {count}.',

    // Scale effects dialog (opened by 3D's dialog; copy lives here).
    scaleDialog: {
      title: 'Scale effects',
      field: 'Scale (%)',
      caption: 'Scales mm amounts: amplitude, wavelength, jitter and noise. Angles, percentages and mirror axes stay as they are.',
      cancel: 'Cancel',
      confirm: 'Scale',
      min: 1,
      max: 1000,
      default: 100,
    },

    // Nouns for plural(): word -> [singular, plural].
    nouns: {
      layer: ['layer', 'layers'],
      effect: ['effect', 'effects'],
      value: ['value', 'values'],
      groupEffect: ['group effect', 'group effects'],
    },

    // 1 layer / 2 layers. Unknown nouns just get an "s".
    plural(n, noun) {
      const forms = EFFECTS_UI.nouns[noun];
      const word = forms ? (n === 1 ? forms[0] : forms[1]) : (n === 1 ? noun : `${noun}s`);
      return `${n} ${word}`;
    },

    // Fill {placeholders}; unknown names are left untouched.
    format(template, vars = {}) {
      return String(template).replace(/\{(\w+)\}/g, (m, k) => (vars[k] === undefined || vars[k] === null ? m : String(vars[k])));
    },

    // Display name for an effect type or an effect object.
    typeName(typeOrEffect) {
      const type = typeOrEffect && typeof typeOrEffect === 'object' ? typeOrEffect.type : typeOrEffect;
      const reg = Vectura.Effects && typeof Vectura.Effects.get === 'function' ? Vectura.Effects.get(type) : null;
      return (reg && reg.label) || typeNames[type] || String(type || 'Effect');
    },
  };

  Vectura.EFFECTS_UI = Object.assign(Vectura.EFFECTS_UI || {}, EFFECTS_UI);
})();
