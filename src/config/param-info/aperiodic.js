/**
 * Parameter info copy for "aperiodic". See common.js for the entry schema.
 * Keys are '<type>.<paramId>' (noise rack params: 'noise.<key>').
 */
(() => {
  const G = (typeof window !== 'undefined' ? window : globalThis);
  const Vectura = (G.Vectura = G.Vectura || {});
  // Small, quick scene: large tiles, outline only.
  const B = { tiling: 'penroseP3', generations: 4, tileScale: 30, rotation: 0, drawOutline: true, drawArcs: false, drawInset: false, drawStrap: false, spokes: 'off', vertexDots: 0, hatchMode: 'off', lens: 0, warp: 0, scatter: 0, dropChance: 0, showClasses: 'both', clipShape: 'page' };
  const V = (label, overrides) => ({ label, overrides });
  Object.assign((Vectura.PARAM_INFO = Vectura.PARAM_INFO || {}), {
    'aperiodic.preset': {
      title: 'Preset',
      description: 'Loads a saved set of settings for this algorithm. It replaces the current values of this layer.',
      illustrate: false,
    },
    'aperiodic.tiling': {
      title: 'Tiling',
      description: 'Picks the tile set: Penrose rhombs, Penrose kites and darts, or Ammann-Beenker squares and rhombs. None of them ever repeats.',
      illustrate: true,
      preview: {
        base: { ...B },
        variants: [V('Penrose P3', { tiling: 'penroseP3' }), V('Ammann-Beenker', { tiling: 'ammannBeenker' })],
      },
    },
    'aperiodic.generations': {
      title: 'Generations',
      description: 'Sets how many times the starting shape is split into smaller tiles. Higher values cover a larger area, so raise it if the page is not filled.',
      illustrate: false,
    },
    'aperiodic.tileScale': {
      title: 'Tile Scale',
      description: 'Sets the edge length of one tile in millimeters. Higher values give fewer, larger tiles.',
      illustrate: false,
    },
    'aperiodic.rotation': {
      title: 'Rotation',
      description: 'Turns the whole tiling around its center, in degrees.',
      illustrate: false,
    },
    'aperiodic.offsetX': {
      title: 'Centre X',
      description: 'Moves the center of the tiling left (negative) or right (positive), as a percent of the page width.',
      illustrate: false,
    },
    'aperiodic.offsetY': {
      title: 'Centre Y',
      description: 'Moves the center of the tiling up (negative) or down (positive), as a percent of the page height.',
      illustrate: false,
    },
    'aperiodic.clipShape': {
      title: 'Clip Shape',
      description: 'Cuts the tiling to a shape around its center, such as a circle or a star. Page keeps the whole sheet.',
      illustrate: true,
      preview: {
        base: { ...B, tileScale: 16, generations: 5 },
        variants: [V('Page', { clipShape: 'page' }), V('Hexagon', { clipShape: 'hexagon', clipSize: 90 })],
      },
    },
    'aperiodic.clipSize': {
      title: 'Clip Size',
      description: 'Sets the size of the clip shape as a percent of half the shorter page side. Only when a clip shape is chosen.',
      illustrate: false,
    },
    'aperiodic.lens': {
      title: 'Lens',
      description: 'Bends the tiling like a lens. Positive values shrink tiles near the center and stretch them outward; negative values enlarge the center tiles.',
      illustrate: true,
      preview: {
        base: { ...B, tileScale: 22, generations: 5 },
        variants: [V('Lens 0', { lens: 0 }), V('Lens 70', { lens: 70 })],
      },
    },
    'aperiodic.warp': {
      title: 'Warp',
      description: 'Pushes every tile corner by smooth random noise, so the tiling ripples. At 0 the tiles are exact.',
      illustrate: false,
    },
    'aperiodic.warpScale': {
      title: 'Warp Scale',
      description: 'Sets the size of the ripples in millimeters. Higher values give broad, slow waves; lower values give fine ones. Only when Warp is above 0.',
      illustrate: false,
    },
    'aperiodic.scatter': {
      title: 'Tile Scatter',
      description: 'Turns each tile at random around its own center, up to this many degrees either way. At 0 the tiles stay locked together.',
      illustrate: true,
      preview: {
        base: { ...B },
        variants: [V('Scatter 0', { scatter: 0 }), V('Scatter 25', { scatter: 25 })],
      },
    },
    'aperiodic.dropChance': {
      title: 'Tile Drop',
      description: 'Removes this percent of the tiles at random, leaving holes. At 0 every tile is kept.',
      illustrate: false,
    },
    'aperiodic.showClasses': {
      title: 'Tile Shapes',
      description: 'Keeps both tile shapes, or only the larger or only the smaller one. The large shapes are the thick rhomb, kite and square.',
      illustrate: false,
    },
    'aperiodic.drawOutline': {
      title: 'Outline (each edge once)',
      description: 'Draws the tile edges, with each shared edge plotted once. If every layer of drawing is off, the outline is drawn anyway.',
      illustrate: false,
    },
    'aperiodic.drawArcs': {
      title: 'Connected Arc Tracks',
      description: 'Draws curved tracks across the tile corners that join into long flowing paths from tile to tile.',
      illustrate: true,
      preview: {
        base: { ...B, drawOutline: false },
        variants: [V('Arcs off', { drawArcs: false, drawOutline: true }), V('Arcs on', { drawArcs: true })],
      },
    },
    'aperiodic.arcFamily': {
      title: 'Arc Family',
      description: 'Picks which corners of each tile get arcs: the primary corners, the other corners, or both. Only when Connected Arc Tracks is on.',
      illustrate: false,
    },
    'aperiodic.arcLines': {
      title: 'Lines per Track',
      description: 'Sets how many parallel lines make up each arc track. Only when Connected Arc Tracks is on.',
      illustrate: false,
    },
    'aperiodic.arcGap': {
      title: 'Track Line Gap',
      description: 'Sets the spacing of the parallel lines in a track as a percent of the edge length. Only with more than one line per track.',
      illustrate: false,
    },
    'aperiodic.drawInset': {
      title: 'Inset Outlines',
      description: 'Draws a smaller copy of each tile outline inside the tile, like a picture frame.',
      illustrate: false,
    },
    'aperiodic.insetAmount': {
      title: 'Inset Depth',
      description: 'Sets how far the innermost ring sits inside each tile, as a percent of the tile inner radius. Only when Inset Outlines is on.',
      illustrate: false,
    },
    'aperiodic.insetCount': {
      title: 'Inset Rings',
      description: 'Sets how many nested rings are drawn in each tile, evenly spaced up to the inset depth. Only when Inset Outlines is on.',
      illustrate: false,
    },
    'aperiodic.drawStrap': {
      title: 'Star Strapwork (Hankin)',
      description: 'Draws straps that leave the midpoint of each tile edge at an angle and meet inside the tile. They continue across tiles into star shapes.',
      illustrate: false,
    },
    'aperiodic.contactAngle': {
      title: 'Contact Angle',
      description: 'Sets the angle at which straps leave each tile edge. Low values give sharp, narrow points; high values give wider, rounder shapes. Only when Strapwork is on.',
      illustrate: true,
      preview: {
        base: { ...B, drawStrap: true, drawOutline: false, tileScale: 36, generations: 4 },
        variants: [V('Angle 30', { contactAngle: 30 }), V('Angle 70', { contactAngle: 70 })],
      },
    },
    'aperiodic.strapWidth': {
      title: 'Strap Width',
      description: 'Turns each strap into a band of two parallel lines. The width is a percent of the edge length; at 0 each strap is one line.',
      illustrate: false,
    },
    'aperiodic.spokes': {
      title: 'Centre Spokes',
      description: 'Draws lines from the center of each tile to the midpoints of its edges, or to its corners. Off draws none.',
      illustrate: false,
    },
    'aperiodic.vertexDots': {
      title: 'Vertex Dots',
      description: 'Draws a small circle at every tile corner, with this diameter in millimeters. At 0 there are no dots.',
      illustrate: false,
    },
    'aperiodic.dotScaling': {
      title: 'Dot Size By',
      description: 'Sets whether all dots match, or whether the dot size follows how many tile edges meet at the corner. Only when Vertex Dots is above 0.',
      illustrate: false,
    },
    'aperiodic.hatchMode': {
      title: 'Hatch Tiles',
      description: 'Fills tiles with parallel lines. Choose the large tile shape, the small one, or all tiles. Off draws no hatching.',
      illustrate: false,
    },
    'aperiodic.hatchSpacing': {
      title: 'Hatch Spacing',
      description: 'Sets the distance between hatch lines in millimeters. Only when Hatch Tiles is on.',
      illustrate: false,
    },
    'aperiodic.hatchAngle': {
      title: 'Hatch Angle',
      description: 'Turns the hatch lines of every tile by this many degrees from the direction of the tile long axis. Only when Hatch Tiles is on.',
      illustrate: false,
    },
  });
})();
