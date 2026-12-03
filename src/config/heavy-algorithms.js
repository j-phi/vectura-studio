/*
 * Algorithms whose regeneration is slow enough to deserve a Live / Generate switch (wave 1, foundation).
 * Measured with a default layer through engine.generate (jsdom): imageWeave, topoform, flowfield, hyphae,
 * boids, shapePack and rasterPlane all sit at 150-600 ms; scene3d is heavier still once a scene has fills.
 * Add a layer type here to give it the switch. Order is irrelevant.
 */
(function registerHeavyAlgorithms(root) {
  'use strict';
  const Vectura = (root.Vectura = root.Vectura || {});
  Vectura.HEAVY_ALGORITHMS = Object.freeze([
    'scene3d', 'hyphae', 'boids', 'rasterPlane', 'imageWeave', 'topoform', 'flowfield', 'shapePack',
    /* w2-gen-b */ 'diffGrowth', 'cellMosaic', /* end w2-gen-b */
    /* w3-gen-b */ 'lsystem', /* end w3-gen-b */
    'marbling', /* w2-gen-c */
    'scaleTess', /* w2-gen-d */
    'isoVoxel', /* w3-gen-d */
    /* w3-gen-a */ 'reactionDiffusion', 'noiseTorus', /* end w3-gen-a */
  ]);
  if (typeof module !== 'undefined' && module.exports) module.exports = Vectura.HEAVY_ALGORITHMS;
}(typeof window !== 'undefined' ? window : globalThis));
