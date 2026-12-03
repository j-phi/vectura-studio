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
    vortex: 'Vortex',
    polarwrap: 'Polar wrap',
    dashchop: 'Dash chop',
    /* w2-effects-a */
    shatter: 'Shatter',
    split: 'Split',
    warp: 'Warp',
    lens: 'Lens',
    /* end w2-effects-a */
    /* w2-effects-b */
    roughen: 'Roughen',
    linefilter: 'Line filter',
    imageoverlay: 'Image overlay',
    /* end w2-effects-b */
    /* w3-effects-a */
    linestyle: 'Line style',
    ribbon: 'Ribbon',
    /* end w3-effects-a */
  };

  // Menu item labels (effect-type items apply at once: no ellipsis).
  const itemNames = {
    ripple: 'Ripple',
    noise: 'Noise displace',
    jitter: 'Jitter',
    twist: 'Twist',
    taper: 'Taper',
    clip: 'Circle',
    vortex: 'Vortex',
    polarwrap: 'Polar wrap',
    dashchop: 'Dash chop',
    /* w2-effects-a */
    shatter: 'Shatter',
    split: 'Split',
    warp: 'Warp',
    lens: 'Lens',
    /* end w2-effects-a */
    /* w2-effects-b */
    roughen: 'Roughen',
    linefilter: 'Line filter',
    imageoverlay: 'Image overlay',
    /* end w2-effects-b */
    /* w3-effects-a */
    linestyle: 'Line style',
    ribbon: 'Ribbon',
    /* end w3-effects-a */
    'mirror:line': 'Line',
    'mirror:radial': 'Radial',
    'mirror:arc': 'Arc',
    'mirror:wallpaper': 'Wallpaper',
  };

  // One-line description under each picker card (type picker, like Mirror's "Reflect across a straight axis").
  const itemDescs = {
    ripple: 'Waves outward from a center',
    noise: 'Pushes lines with layered noise',
    jitter: 'Rough, hand-drawn wobble',
    twist: 'Rotates more toward the edge',
    taper: 'Narrows toward one side',
    clip: 'Keeps what is inside a circle',
    vortex: 'Swirls art around a center',
    polarwrap: 'Bends art into a ring or fan',
    dashchop: 'Cuts lines into varied dashes and pens',
    /* w2-effects-a */
    shatter: 'Cracks art into pieces that drift apart',
    split: 'Cuts art into tiles that slide apart',
    warp: 'Bends art with an arc, bulge, flag or wave',
    lens: 'Expands or contracts art with a twist',
    /* end w2-effects-a */
    /* w2-effects-b */
    roughen: 'Rough, hand-drawn edges from noise',
    linefilter: 'Shows part of the drawing order',
    imageoverlay: 'Lines wiggle to reveal a picture',
    /* end w2-effects-b */
    /* w3-effects-a */
    linestyle: 'Squiggle, sawtooth, loop, slashes, dashes or copies',
    ribbon: 'Turns lines into variable-width ribbons',
    /* end w3-effects-a */
    'mirror:line': 'Reflect across a straight axis',
    'mirror:radial': 'N-fold kaleidoscope around a point',
    'mirror:arc': 'Reflect through a circular surface',
    'mirror:wallpaper': 'Tile with one of 17 symmetries',
  };

  // Add-effect menu content (Effect menu, Add effect submenu, footer fx menu).
  const categories = [
    { id: 'distort', label: 'Distort', items: ['ripple', 'noise', 'jitter', 'twist', 'vortex', 'polarwrap', /* w2-effects-a */ 'warp', 'lens' /* end w2-effects-a */, /* w2-effects-b */ 'roughen', 'imageoverlay' /* end w2-effects-b */] },
    { id: 'shape', label: 'Shape', items: ['taper', 'dashchop', /* w2-effects-a */ 'shatter', 'split' /* end w2-effects-a */, /* w2-effects-b */ 'linefilter' /* end w2-effects-b */, /* w3-effects-a */ 'linestyle', 'ribbon' /* end w3-effects-a */] },
    { id: 'clip', label: 'Clip', items: ['clip'] },
    { id: 'mirror', label: 'Mirror', items: ['mirror:line', 'mirror:radial', 'mirror:arc', 'mirror:wallpaper'] },
  ];

  const EFFECTS_UI = {
    typeNames,
    itemNames,
    itemDescs,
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
      duplicateEffects: 'Duplicate effects',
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
      hideEffectsOn: 'Hide effects on {count}',
      showEffectsOn: 'Show effects on {count}',
      lockEffect: 'Lock effect',
      unlockEffect: 'Unlock effect',
      expandAllRows: 'Expand all effect rows',
      collapseAllRows: 'Collapse all effect rows',
      changeType: 'Change type',
      addEffectButton: '+ Add effect',
      effectsTab: 'Effects',
      algorithmTab: 'Algorithm',
      mirrorCaption: 'Groups the {count} selected layers',
      mirrorOrderCaption: 'Effects above Mirror are mirrored. Effects below it may not be.',
    },

    // Disabled reasons (title on aria-disabled items).
    reasons: {
      locked: 'Layer is locked',
      convertFirst: 'Convert to group effect first',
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
      scaleUnavailable: 'Scale effects is not available yet',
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
      hintTouch: 'Drag fx here to move or copy effects',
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

    // Dimming notices at the top of the Effects tab.
    notices: {
      masterOff: 'Effects on this layer are hidden',
      allHidden: 'All effects are hidden',
      show: 'Show',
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

    // Layers menus (spec 1.2-1.5) and the Effect menubar caption: labels and reasons that are
    // not about one effect. Kept apart from `labels` so 1D's copy is untouched.
    menus: {
      labels: {
        rename: 'Rename',
        duplicate: 'Duplicate',
        delete: 'Delete',
        deleteN: 'Delete {count}',
        cut: 'Cut',
        copy: 'Copy',
        paste: 'Paste',
        hideLayer: 'Hide layer',
        showLayer: 'Show layer',
        hideN: 'Hide {count}',
        showN: 'Show {count}',
        hideGroup: 'Hide group',
        showGroup: 'Show group',
        lock: 'Lock',
        unlock: 'Unlock',
        group: 'Group',
        ungroup: 'Ungroup',
        isolateGroup: 'Isolate group',
        makeMask: 'Make clipping mask',
        removeMask: 'Remove clipping mask',
        expandIntoGroup: 'Expand into group',
        selectAll: 'Select all',
        addLayer: 'Add Layer',
        algorithmLayer: 'Algorithm Layer',
        morphGroup: 'Morph Modifier Group',
        emptyLayer: 'Empty Layer',
        emptyGroup: 'Empty Group',
        convertToGroupEffect: 'Convert to group effect',
      },
      reasons: {
        selectOne: 'Select one layer',
        group: 'Select 2 or more layers to group',
        ungroup: 'Select a group to ungroup',
        isolate: 'Select a single group to isolate',
        expand: 'This layer has no algorithm to expand',
        nothingToPaste: 'Nothing to paste',
        locked: 'Layer is locked',
      },
      // Shortcut pairs for menu items (data-shortcut-mac / data-shortcut-win).
      shortcuts: {
        cut: { mac: 'Cmd+X', win: 'Ctrl+X' },
        copy: { mac: 'Cmd+C', win: 'Ctrl+C' },
        paste: { mac: 'Cmd+V', win: 'Ctrl+V' },
        duplicate: { mac: 'Cmd+D', win: 'Ctrl+D' },
        delete: { mac: 'Del', win: 'Del' },
        group: { mac: 'Cmd+G', win: 'Ctrl+G' },
        ungroup: { mac: 'Cmd+Shift+G', win: 'Ctrl+Shift+G' },
        expand: { mac: 'Cmd+E', win: 'Ctrl+E' },
        selectAll: { mac: 'Cmd+A', win: 'Ctrl+A' },
      },
      // Layer clipboard toasts.
      toasts: {
        copied: 'Copied {what}',
        cut: 'Cut {what}',
        pasted: 'Pasted {what}',
      },
    },

    // The rack inside Noise displace builds ONE noise field (all noises sampled together, combined by blend),
    // so it is framed as a field, not as a stack of effects.
    noiseField: {
      header: 'Noise field',
      add: 'Combine with another noise',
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
