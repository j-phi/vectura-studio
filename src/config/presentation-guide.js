/*
 * Presentation wave 4 settings (w4-presentation): the Gallery and the Generator field guide.
 * Window.Vectura.PRESENTATION_W4. No DOM. UI reads every list and label from here.
 */
(() => {
  'use strict';
  const G = (typeof window !== 'undefined' ? window : globalThis);
  const Vectura = (G.Vectura = G.Vectura || {});

  Vectura.PRESENTATION_W4 = Object.freeze({
    gallery: Object.freeze({
      // Each item is a full project. `file` is a .vectura project file served with the app; `presetId` is a bundled
      // preset that the Start Page turns into a one-layer project. An item whose source is missing is left out.
      items: Object.freeze([
        Object.freeze({ id: 'g-harmonograph-trinodal', title: 'Trinodal Harmonograph', file: './examples/harmonograph-trinodal.vectura' }),
        Object.freeze({ id: 'g-chrysanthemum', title: 'Chrysanthemum', presetId: 'chrysanthemum-morifolium' }),
        Object.freeze({ id: 'g-rings-collide', title: 'Colliding Rings', file: './examples/rings-collide.vectura' }),
        Object.freeze({ id: 'g-spiral-eye', title: 'Spiral Eye', file: './examples/spiral-eye.vectura' }),
        Object.freeze({ id: 'g-spiral-wavestar', title: 'Spiral Wavestar', file: './examples/spiral-wavestar.vectura' }),
        Object.freeze({ id: 'g-spiral-cybertunnel', title: 'Cyber Tunnel', file: './examples/spiral-cybertunnel.vectura' }),
        Object.freeze({ id: 'g-topo-island', title: 'Topographic Island', presetId: 'topo-island' }),
        Object.freeze({ id: 'g-terrain-alpine', title: 'Alpine Ridge', presetId: 'terrain-alpine' }),
        Object.freeze({ id: 'g-rings-redwood', title: 'Ancient Redwood', presetId: 'rings-ancient-redwood' }),
        Object.freeze({ id: 'g-flowfield-pool', title: 'Still Pool', presetId: 'flowfield-still-pool' }),
        Object.freeze({ id: 'g-harmonograph-star', title: 'Four-Three Star', presetId: 'harmonograph-4-3-star' }),
        Object.freeze({ id: 'g-wavetable-hills', title: 'Rolling Hills', presetId: 'wavetable-rolling-hills' }),
        Object.freeze({ id: 'g-pebble-beach', title: 'Pebble Beach', presetId: 'shapepack-pebble-beach' }),
        Object.freeze({ id: 'g-spiral-galaxy', title: 'Spiral Galaxy', presetId: 'spiral-galaxy' }),
      ]),
      copySuffix: ' copy',
      thumbPaper: '#f4efe4',
    }),
    guide: Object.freeze({
      badges: Object.freeze({
        stable: Object.freeze({ label: 'Stable', hint: 'Settled controls and output. Safe to build on.' }),
        beta: Object.freeze({ label: 'Beta', hint: 'Newer. Controls may still change a little.' }),
        experimental: Object.freeze({ label: 'Experimental', hint: 'Heavy or still moving. Save often.' }),
      }),
      defaultBadge: 'stable',
      // Anything not listed here is stable.
      generatorBadges: Object.freeze({
        truchet: 'beta', aperiodic: 'beta', reactionDiffusion: 'beta', noiseTorus: 'beta', marbling: 'beta',
        radialRays: 'beta', smartTrace: 'beta', curveShape: 'beta', pendula: 'beta',
        codeSketch: 'experimental', scene3d: 'experimental', object3d: 'experimental',
        booleanGroup3d: 'experimental', polyhedron: 'experimental', topoform: 'experimental',
      }),
      effectBadges: Object.freeze({
        followpath: 'beta', duplicator: 'beta', kaleidoscope: 'beta', sculpt: 'beta',
        shatter: 'beta', split: 'beta', warp: 'beta', lens: 'beta', roughen: 'beta', linefilter: 'beta',
        imageoverlay: 'beta', linestyle: 'beta', ribbon: 'beta', polarwrap: 'beta', vortex: 'beta',
      }),
      // Generators that draw no preview in the guide (3D scenes are heavy; code and image types need input).
      noPreviewTypes: Object.freeze(['scene3d', 'object3d', 'booleanGroup3d', 'polyhedron', 'topoform', 'codeSketch', 'imageTrace', 'smartTrace', 'imageWeave', 'halftone', 'rasterPlane', 'svgDistort']),
      blurbMaxChars: 150,
      fallbackBlurb: 'No description yet. Add a layer of this type and try the controls.',
      // Plain blurbs for the layer effects (generators use descriptions.js).
      effectBlurbs: Object.freeze({
        ripple: 'Adds a sine wave to every line. Set the height and the wavelength.',
        jitter: 'Shakes every point by a small random amount for a hand-drawn edge.',
        twist: 'Turns the drawing more the farther a point sits from the centre.',
        taper: 'Squeezes the drawing toward one end like a wedge.',
        clip: 'Keeps only the part of the drawing inside a circle or a box.',
        mirror: 'Reflects the drawing across one or more axes and joins the halves.',
        noise: 'Pushes points around with a smooth noise field for a flowing, organic bend.',
        vortex: 'Swirls the drawing around a centre point, strongest near the middle.',
        polarwrap: 'Wraps a flat drawing around a ring or a fan.',
        dashchop: 'Cuts every line into dashes of random length with gaps between them.',
        shatter: 'Breaks the drawing into glass-like pieces that drift apart and turn.',
        split: 'Cuts the drawing into tiles and slides neighbouring tiles apart.',
        warp: 'Bends the whole drawing into an arch, a wave or a flag shape.',
        lens: 'Magnifies or pinches the middle of the drawing like a glass lens.',
        roughen: 'Gives smooth lines a rough, irregular edge.',
        linefilter: 'Shows only some lines: a window, every Nth line, or a share of the order.',
        imageoverlay: 'Makes lines wiggle where a picture is dark.',
        linestyle: 'Redraws each line as a squiggle, zigzag, dashes, a double line or copies.',
        ribbon: 'Turns each line into a ribbon with a width profile and hatch fill.',
        followpath: 'Repeats the drawing along a guide path, turning each copy to follow the curve.',
        duplicator: 'Makes copies of the drawing in a row, a grid or a ring, with a step for each copy.',
        kaleidoscope: 'Copies one wedge of the drawing round a centre, mirrored, rotated or as pinwheel blades.',
        sculpt: 'Push, pull, pinch or swirl the lines with brush strokes you drag on the canvas.',
      }),
    }),
  });
})();
