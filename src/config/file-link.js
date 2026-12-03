/**
 * Vectura Studio - linked file (auto-reload) settings and copy (wave 2, workflow lane).
 * Consumed by src/core/file-link.js and src/ui/shell/file-link.js.
 */
/* w2-workflow */
(() => {
  const G = (typeof window !== 'undefined' ? window : globalThis);
  const Vectura = G.Vectura = G.Vectura || {};

  Vectura.FILE_LINK = {
    // How often the watcher compares the file's lastModified and size. A change is reloaded within
    // about one poll plus the read, so 400 ms keeps it under the 1 s target.
    pollMs: 400,
    accept: { '.svg': 'image/svg+xml', '.json': 'application/json' },
    acceptAttr: '.svg,image/svg+xml,.json,application/json',
    strings: {
      menuLabel: 'Link File…',
      regionLabel: 'Linked files',
      watching: 'Watching for changes',
      manual: 'This browser cannot watch files. Use Reload after you save.',
      reloaded: 'Reloaded {time}',
      kept: 'Could not read the new version. {reason} Keeping the last good one.',
      reload: 'Reload',
      unlink: 'Unlink',
      unsupported: 'Only .svg and .json files can be linked.',
      lost: 'Access to the file was lost. Link it again.',
      layersGone: 'All linked layers were deleted, so the link was removed.',
    },
  };
})();
/* end w2-workflow */
