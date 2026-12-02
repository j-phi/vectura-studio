/*
 * Presentation (snapshot sequence) settings: the limits, defaults and choice lists behind the
 * Snapshot Sequence strip, its playback and its animated SVG export. UI and core read from here.
 */
(() => {
  'use strict';
  const G = (typeof window !== 'undefined' ? window : globalThis);
  const Vectura = (G.Vectura = G.Vectura || {});

  Vectura.PRESENTATION_CONFIG = {
    // Document schema of the optional top-level `presentation` field in a .vectura file.
    version: 1,
    maxSnapshots: 24,
    maxNameLength: 48,
    defaultDurationMs: 2000,
    minDurationMs: 100,
    maxDurationMs: 60000,
    defaultEasing: 'ease-in-out',
    easings: [
      { value: 'linear', label: 'Linear' },
      { value: 'ease-in', label: 'Ease In' },
      { value: 'ease-out', label: 'Ease Out' },
      { value: 'ease-in-out', label: 'Ease In-Out' },
      { value: 'cubic-in', label: 'Cubic In' },
      { value: 'cubic-out', label: 'Cubic Out' },
    ],
    // Numeric keys that are identifiers or counters, not quantities: they switch at the midpoint.
    discreteNumberKeys: ['seed', 'id', 'index', 'order', 'version', 'formatVersion'],
    // Animated SVG export: frames per second and the hard frame cap (the file holds every frame's paths).
    export: { fps: 8, maxFrames: 96, maxPaths: 60000 },
    // Playback runs on requestAnimationFrame, drawing at most this often.
    playbackMaxFps: 30,
  };
})();
