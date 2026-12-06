/**
 * Parameter info copy for "shapePack". See common.js for the entry schema.
 */
(() => {
  const G = (typeof window !== 'undefined' ? window : globalThis);
  const Vectura = (G.Vectura = G.Vectura || {});
  const B = { shape: 'circle', count: 120, minR: 4, maxR: 14, padding: 1, attempts: 600, perspectiveType: 'none', perspective: 0, perspectiveX: 0, perspectiveY: 0, rotationStep: 0, curves: false };
  Object.assign((Vectura.PARAM_INFO = Vectura.PARAM_INFO || {}), {
    'shapePack.preset': {
      title: 'Preset',
      description: 'Loads a saved set of settings for this algorithm. It replaces the current values of this layer.',
      illustrate: false,
    },
    'shapePack.shape': {
      title: 'Shape',
      description: 'Chooses circles or polygons. Polygons use the Segments count and Rotation Step. Both shapes warp with Perspective.',
      illustrate: false,
    },
    'shapePack.count': {
      title: 'Max Count',
      description: 'Sets the most shapes to place. Packing stops earlier when no room is left or the Attempts run out.',
      illustrate: false,
    },
    'shapePack.radiusRange': {
      title: 'Radius Range',
      description: 'Sets the smallest and largest shape radius in millimeters. Each shape starts at a random size in this range and may shrink to fit.',
      illustrate: false,
    },
    'shapePack.padding': {
      title: 'Padding',
      description: 'Sets the smallest gap between shapes, in millimeters.',
      illustrate: false,
    },
    'shapePack.attempts': {
      title: 'Attempts',
      description: 'Sets how many placement tries the packer makes. More tries fill more gaps but take longer.',
      illustrate: false,
    },
    'shapePack.segments': {
      title: 'Segments',
      description: 'Sets how many sides each polygon has, at least 3. Circles ignore it unless Perspective warps them.',
      illustrate: false,
    },
    'shapePack.rotationStep': {
      title: 'Rotation Step',
      description: 'Turns each polygon by this many degrees more than the one placed before it. Only for the Polygon shape.',
      illustrate: true,
      preview: { base: { ...B, shape: 'polygon', segments: 4 }, variants: [{ label: 'Step 0°', overrides: { rotationStep: 0 } }, { label: 'Step 15°', overrides: { rotationStep: 15 } }] },
    },
    'shapePack.perspectiveType': {
      title: 'Perspective Type',
      description: 'Pushes the packed shapes away from an origin point and resizes them. Radial grows shapes with distance; Horizontal and Vertical grow one side and shrink the other.',
      illustrate: true,
      preview: { base: { ...B, count: 60, perspective: 0.5 }, variants: [{ label: 'None', overrides: { perspectiveType: 'none' } }, { label: 'Horizontal', overrides: { perspectiveType: 'horizontal' } }, { label: 'Radial', overrides: { perspectiveType: 'radial' } }] },
    },
    'shapePack.perspective': {
      title: 'Perspective Amount',
      description: 'Sets the warp strength. Positive values enlarge shapes far from the origin. Negative values shrink them. At 0 there is no warp.',
      illustrate: true,
      preview: { base: { ...B, shape: 'polygon', segments: 6, perspectiveType: 'radial' }, variants: [{ label: 'Amount 0', overrides: { perspective: 0 } }, { label: 'Amount 0.4', overrides: { perspective: 0.4 } }] },
    },
    'shapePack.perspectiveX': {
      title: 'Perspective X',
      description: 'Moves the warp origin horizontally from the canvas center, in millimeters.',
      illustrate: false,
    },
    'shapePack.perspectiveY': {
      title: 'Perspective Y',
      description: 'Moves the warp origin vertically from the canvas center, in millimeters.',
      illustrate: false,
    },
  });
})();
