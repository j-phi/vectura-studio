/*
 * Mockup studio settings (w3-presentation): scenes, backdrops, defaults and limits.
 * UI and the renderer (src/core/mockup-render.js) read from here.
 */
(() => {
  'use strict';
  const G = (typeof window !== 'undefined' ? window : globalThis);
  const Vectura = (G.Vectura = G.Vectura || {});

  Vectura.MOCKUP_CONFIG = {
    scenes: [
      { value: 'framed', label: 'Framed print', usesMat: true },
      { value: 'paper', label: 'Loose paper (curl)', usesMat: false },
      { value: 'canvas', label: 'Stretched canvas', usesMat: false },
      { value: 'acrylic', label: 'Acrylic panel', usesMat: false },
      { value: 'book', label: 'Book cover', usesMat: false },
    ],
    backdrops: [
      { value: 'wall', label: 'Plain wall', usesWall: true },
      { value: 'plaster', label: 'Plaster wall', usesWall: true },
      { value: 'studio', label: 'Studio sweep', usesWall: true },
      { value: 'wood', label: 'Wood table', usesWall: false },
    ],
    defaults: {
      scene: 'framed',
      backdrop: 'wall',
      matColor: '#f4f1ea',
      wallColor: '#d9d4cb',
      frameColor: '#3a2b20',
      light: { x: 0.2, y: 0.15 }, // key light position, 0..1 over the picture
      curl: 0.6, // loose paper curl, 0..1
    },
    // Preview canvas size and PNG export size (pixels).
    previewSize: { width: 960, height: 640 },
    export: { width: 2400, height: 1600 },
    // The drawing texture is rasterised at this long side (pixels).
    textureLongSide: 1800,
    // Longest distance (fraction of the picture size) a shadow falls from an object lifted off the wall.
    shadowReach: 0.06,
  };
})();
