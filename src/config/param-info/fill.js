/**
 * Parameter info copy for "fill". See common.js for the entry schema.
 * Shared fill controls (Vectura.FillPanel). Illustrations render through the
 * SVG Import layer (svgDistort) with one closed circle as the shape to fill.
 */
(() => {
  const G = (typeof window !== 'undefined' ? window : globalThis);
  const Vectura = (G.Vectura = G.Vectura || {});

  // One closed circle (40 points) for the fill previews. The layer auto-fits it to the preview frame.
  const circle = [];
  for (let i = 0; i < 40; i += 1) {
    const a = (i / 40) * Math.PI * 2;
    circle.push({ x: Math.round(Math.cos(a) * 500) / 10, y: Math.round(Math.sin(a) * 500) / 10 });
  }
  const shape = { importedGroups: [{ isClosed: true, paths: [circle] }], autoFit: true, showOutlines: true };
  const pv = (fill, extra, variants) => ({
    type: 'svgDistort',
    base: { ...shape, fillMode: fill, ...extra },
    variants,
  });

  Object.assign((Vectura.PARAM_INFO = Vectura.PARAM_INFO || {}), {
    'fill.type': {
      title: 'Fill Type',
      description: 'Picks the pattern that fills each closed shape. Hatch draws straight lines; other types draw waves, dots, mazes, tiles and more.',
      illustrate: true,
      preview: pv('hatch', { fillDensity: 4, fillContourDirection: 'inset' }, [
        { label: 'Hatch', overrides: { fillMode: 'hatch' } },
        { label: 'Contour', overrides: { fillMode: 'contour', fillDensity: 6 } },
        { label: 'Maze', overrides: { fillMode: 'maze', fillMazeCellSize: 7 } },
      ]),
    },
    'fill.density': {
      title: 'Fill Density',
      description: 'Sets how closely the fill marks are packed. For most fill types, higher values put lines or dots closer together.',
      illustrate: false,
    },
    'fill.angle': {
      title: 'Fill Angle',
      description: 'Rotates the whole fill pattern, in degrees. For spiral and radial fills it turns the start angle.',
      illustrate: false,
    },
    'fill.amplitude': {
      title: 'Fill Amplitude',
      description: 'Scales the height of waves and zigzags. 1 is the default; higher values give taller peaks. Only for wave-based fills.',
      illustrate: false,
    },
    'fill.dotSize': {
      title: 'Dot Size',
      description: 'Scales the size of each dot or mark. 1 is the default; higher values give bigger dots. Only for stipple and grid fills.',
      illustrate: false,
    },
    'fill.padding': {
      title: 'Fill Padding (mm)',
      description: 'Insets the fill from the shape edge by this many millimeters. At 0 the fill reaches the outline.',
      illustrate: true,
      preview: pv('hatch', { fillDensity: 4 }, [
        { label: 'Padding 0', overrides: { fillPadding: 0 } },
        { label: 'Padding 8', overrides: { fillPadding: 8 } },
      ]),
    },
    'fill.shiftX': {
      title: 'Shift X',
      description: 'Slides the fill pattern horizontally, in millimeters, without moving the shape. Lines that run along the shift look unchanged.',
      illustrate: false,
    },
    'fill.shiftY': {
      title: 'Shift Y',
      description: 'Slides the fill pattern vertically, in millimeters, without moving the shape. Lines that run along the shift look unchanged.',
      illustrate: false,
    },
    'fill.dotPattern': {
      title: 'Dot Pattern',
      description: 'Sets how dots are laid out. Brick offsets every second row, Grid lines them up, Hex packs them in triangles, Jitter scatters them.',
      illustrate: false,
    },
    'fill.dotShape': {
      title: 'Dot Shape',
      description: 'Sets the mark drawn at each point: circle, square outline, filled square, cross or tick. Only for the Dots fill.',
      illustrate: true,
      preview: pv('dots', { fillDensity: 1.6, fillDotSize: 2, fillDotPattern: 'grid' }, [
        { label: 'Circle', overrides: { fillDotShape: 'circle' } },
        { label: 'Cross', overrides: { fillDotShape: 'cross' } },
      ]),
    },
    'fill.dotJitter': {
      title: 'Dot Jitter',
      description: 'Moves each dot a random distance from its grid spot. At 0 the grid is regular; at 1 dots move by up to half the spacing.',
      illustrate: false,
    },
    'fill.axes': {
      title: 'Sides',
      description: 'Sets how many sides each tile polygon has. 3 gives triangles and 6 gives hexagons. Some counts leave gaps between tiles.',
      illustrate: true,
      preview: pv('polygonal', { fillDensity: 1 }, [
        { label: 'Sides 3', overrides: { fillAxes: 3 } },
        { label: 'Sides 6', overrides: { fillAxes: 6 } },
      ]),
    },
    'fill.polyTile': {
      title: 'Tile Method',
      description: 'Sets how the polygon tiles are arranged: in a grid, in offset brick rows, in honeycomb rows, or as one single tile.',
      illustrate: false,
    },
    'fill.polyPadding': {
      title: 'Poly Padding',
      description: 'Shrinks every tile polygon by this many millimeters, which opens gaps between the tiles.',
      illustrate: false,
    },
    'fill.polyRotation': {
      title: 'Poly Rotation',
      description: 'Turns every tile polygon by this angle, in degrees, around its own center.',
      illustrate: false,
    },
    'fill.polyRotationStep': {
      title: 'Poly Rotation Step',
      description: 'Adds extra turn to each ring of tiles moving out from the center. Each ring turns this many degrees more than the ring inside it.',
      illustrate: true,
      preview: pv('polygonal', { fillDensity: 1.2, fillAxes: 4, fillPolyPadding: 0.4 }, [
        { label: 'Step 0', overrides: { fillPolyRotationStep: 0 } },
        { label: 'Step 15', overrides: { fillPolyRotationStep: 15 } },
      ]),
    },
    'fill.polyScaleStep': {
      title: 'Poly Scale Step',
      description: 'Changes tile size ring by ring away from the center. Positive values grow the outer tiles; negative values shrink them.',
      illustrate: false,
    },
    'fill.polyScale': {
      title: 'Poly Scale',
      description: 'Scales every tile polygon. Below 1 the tiles shrink and gaps open; above 1 they grow until they overlap.',
      illustrate: false,
    },
    'fill.lineCount': {
      title: 'Line Count',
      description: 'Sets how many hatch directions are drawn. 1 is parallel lines, 2 is a crosshatch at 90 degrees, 3 adds directions 60 degrees apart.',
      illustrate: false,
    },
    'fill.waveSmoothing': {
      title: 'Wave Smoothing',
      description: 'Blends the wave shape from a sharp zigzag at 0 to a smooth curve at 1.',
      illustrate: true,
      preview: pv('wave', { fillDensity: 1.5, fillAmplitude: 1.2 }, [
        { label: 'Smoothing 0', overrides: { fillWaveSmoothing: 0 } },
        { label: 'Smoothing 1', overrides: { fillWaveSmoothing: 1 } },
      ]),
    },
    'fill.waveFrequency': {
      title: 'Wave Frequency',
      description: 'Sets how many wave cycles fit along each line. Higher values give shorter, tighter waves.',
      illustrate: false,
    },
    'fill.spiralTightness': {
      title: 'Spiral Tightness',
      description: 'Sets how the spiral arms spread. At 1 the arms are evenly spaced. Lower values make the gap grow toward the outside; at 0 it doubles every turn.',
      illustrate: true,
      preview: pv('spiral', { fillDensity: 0.4 }, [
        { label: 'Tightness 0', overrides: { fillSpiralTightness: 0 } },
        { label: 'Tightness 1', overrides: { fillSpiralTightness: 1 } },
      ]),
    },
    'fill.spiralDirection': {
      title: 'Spiral Direction',
      description: 'Sets whether the spiral winds clockwise or counterclockwise as it moves out from the center.',
      illustrate: false,
    },
    'fill.contourDirection': {
      title: 'Contour Direction',
      description: 'Sets whether the rings shrink inward from the outline (Inset) or grow outward around the shape like a halo (Outset).',
      illustrate: true,
      preview: pv('contour', { fillDensity: 3 }, [
        { label: 'Inset', overrides: { fillContourDirection: 'inset' } },
        { label: 'Outset', overrides: { fillContourDirection: 'outset' } },
      ]),
    },
    'fill.contourBezier': {
      title: 'Bezier Curves',
      description: 'Turns the stepped contour rings into smooth curves. Turn it off to keep raw straight-segment lines.',
      illustrate: false,
    },
    'fill.contourSmoothing': {
      title: 'Smoothness',
      description: 'Sets how strongly the contour curves round off. Higher values give rounder corners. Only applies when Bezier Curves is on.',
      illustrate: false,
    },
    'fill.contourStepVariance': {
      title: 'Step Variance',
      description: 'Randomizes the gap between successive rings. At 0 the rings are evenly spaced; higher values space them unevenly.',
      illustrate: false,
    },
    'fill.contourSimplify': {
      title: 'Simplify',
      description: 'Removes small bumps from the rings by dropping points that sit closer than this distance, in millimeters. Higher values give straighter lines.',
      illustrate: false,
    },
    'fill.contourCenterPadding': {
      title: 'Center Padding',
      description: 'Stops the rings this many millimeters short of the center, leaving an empty core. At 0 the rings run all the way in.',
      illustrate: false,
    },
    'fill.radialSkip': {
      title: 'Radial Skip',
      description: 'Skips spokes to open regular gaps. 1 drops every second spoke, 2 drops every third, and so on. 0 keeps every spoke.',
      illustrate: true,
      preview: pv('radial', { fillDensity: 6 }, [
        { label: 'Skip 0', overrides: { fillRadialSkip: 0 } },
        { label: 'Skip 2', overrides: { fillRadialSkip: 2 } },
      ]),
    },
    'fill.flowFieldType': {
      title: 'Field Type',
      description: 'Chooses the direction field the flow lines follow. Perlin and Curl use noise; Radial circles the center; Spiral winds outward.',
      illustrate: true,
      preview: pv('flowfield', { fillFlowSeparation: 3.5, fillFlowTraceLen: 40 }, [
        { label: 'Perlin', overrides: { fillFlowFieldType: 'perlin' } },
        { label: 'Radial', overrides: { fillFlowFieldType: 'radial' } },
        { label: 'Spiral', overrides: { fillFlowFieldType: 'spiral' } },
      ]),
    },
    'fill.flowNoiseScale': {
      title: 'Noise Scale',
      description: 'Sets how large the noise swirls are. Higher values give broader, smoother bends. Perlin and Curl types only.',
      illustrate: false,
    },
    'fill.flowSeed': {
      title: 'Seed',
      description: 'Changes the random flow pattern and where the lines start. The same value always gives the same result.',
      illustrate: false,
    },
    'fill.flowTraceLen': {
      title: 'Trace Length',
      description: 'Sets the most steps each flow line takes in each direction. Lines also stop at the shape edge or when they meet another line.',
      illustrate: false,
    },
    'fill.flowSeparation': {
      title: 'Separation',
      description: 'Sets the smallest gap allowed between flow lines, in millimeters. Lower values pack the lines closer together.',
      illustrate: false,
    },
    'fill.voronoiSeeds': {
      title: 'Seeds',
      description: 'Sets how many cells the shape is split into. More seeds give smaller cells.',
      illustrate: false,
    },
    'fill.voronoiJitter': {
      title: 'Jitter',
      description: 'Sets how irregular the cell layout is. Low values give even, similar cells; high values give uneven cells.',
      illustrate: false,
    },
    'fill.voronoiStroke': {
      title: 'Stroke',
      description: 'Chooses what is drawn for each cell: its boundary, a spoke from seed to cell center, rings around the seed, or boundary plus spoke.',
      illustrate: true,
      preview: pv('voronoi', { fillDensity: 3, fillVoronoiSeeds: 24, fillVoronoiJitter: 0.8 }, [
        { label: 'Spokes', overrides: { fillVoronoiStroke: 'centroid-spokes' } },
        { label: 'Concentric', overrides: { fillVoronoiStroke: 'concentric' } },
      ]),
    },
    'fill.voronoiSeedMode': {
      title: 'Seed Mode',
      description: 'Sets how cell centers are placed: scattered at random, or on a regular hex or square grid that Jitter then disturbs.',
      illustrate: false,
    },
    'fill.truchetTileSet': {
      title: 'Tile Set',
      description: 'Chooses the small tile pattern repeated across the shape: Quarter Arcs, Diagonals, Dots & Lines, Triangle Split or Scribble.',
      illustrate: true,
      preview: pv('truchet', { fillTruchetTileSize: 14 }, [
        { label: 'Quarter Arcs', overrides: { fillTruchetTileSet: 'quarter-arcs' } },
        { label: 'Diagonals', overrides: { fillTruchetTileSet: 'diagonals' } },
        { label: 'Triangle Split', overrides: { fillTruchetTileSet: 'triangle-split' } },
      ]),
    },
    'fill.truchetTileSize': {
      title: 'Tile Spacing',
      description: 'Sets the width of each square tile, in millimeters. Smaller tiles give a finer pattern.',
      illustrate: false,
    },
    'fill.truchetSeed': {
      title: 'Seed',
      description: 'Changes which way each tile is turned. The same value always gives the same layout.',
      illustrate: false,
    },
    'fill.truchetRotations': {
      title: 'Rotations',
      description: 'Limits how many quarter-turn positions a tile can take. 1 keeps all tiles upright; 4 allows every turn for the classic random look.',
      illustrate: false,
    },
    'fill.mazeCellSize': {
      title: 'Cell Spacing',
      description: 'Sets the width of each maze cell, in millimeters. Smaller cells give a denser maze.',
      illustrate: false,
    },
    'fill.mazeAlgorithm': {
      title: 'Algorithm',
      description: 'Chooses the method used to carve the maze, which sets its texture. DFS gives long winding paths; Recursive Division gives long straight walls.',
      illustrate: true,
      preview: pv('maze', { fillMazeCellSize: 7 }, [
        { label: 'DFS', overrides: { fillMazeAlgorithm: 'dfs' } },
        { label: 'Recursive Division', overrides: { fillMazeAlgorithm: 'recursive-division' } },
      ]),
    },
    'fill.mazeBranchBias': {
      title: 'Branch Bias',
      description: 'Sets how often the maze turns toward a random neighbor. Low values give straight runs; high values give more twists. DFS only.',
      illustrate: false,
    },
    'fill.mazeSeed': {
      title: 'Seed',
      description: 'Changes the random maze layout. The same value always gives the same maze.',
      illustrate: false,
    },
    'fill.mazeWallMode': {
      title: 'Render',
      description: 'Chooses what is drawn. Walls draws the maze walls, Path draws the route through the cells, and Both draws the two together.',
      illustrate: true,
      preview: pv('maze', { fillMazeCellSize: 7 }, [
        { label: 'Walls', overrides: { fillMazeWallMode: 'walls' } },
        { label: 'Path', overrides: { fillMazeWallMode: 'path' } },
      ]),
    },
    'fill.scribbleSmoothness': {
      title: 'Smoothness',
      description: 'Sets how gently the scribble line turns. High values give long smooth curves; low values give sharp, jittery turns.',
      illustrate: false,
    },
    'fill.scribbleSeed': {
      title: 'Seed',
      description: 'Changes the random path of the scribble. The same value always gives the same scribble.',
      illustrate: false,
    },
    'fill.scribbleCoverage': {
      title: 'Coverage',
      description: 'Sets how long the scribble line runs. Higher values add more line, so the shape fills in more densely.',
      illustrate: false,
    },
    'fill.lsysPreset': {
      title: 'Preset',
      description: 'Chooses the branching growth rules: Coral, Lichen, Plant, Dendritic or Algae. Each rule set grows a different branch shape.',
      illustrate: false,
    },
    'fill.lsysIterations': {
      title: 'Iterations',
      description: 'Sets how many times the growth rules repeat. More repeats add finer branches, and each branch segment gets shorter.',
      illustrate: false,
    },
    'fill.lsysAngleVariance': {
      title: 'Angle Variance',
      description: 'Randomly varies each branch angle by up to this many degrees. At 0 the branching is perfectly regular.',
      illustrate: false,
    },
    'fill.lsysSeed': {
      title: 'Seed',
      description: 'Changes the random angle variations. The same value gives the same growth. Has no effect when Angle Variance is 0.',
      illustrate: false,
    },
    'fill.lsysScale': {
      title: 'Scale',
      description: 'Scales the length of every branch segment. Above 1 the growth gets bigger and the shape edge clips it.',
      illustrate: false,
    },
    'fill.halftoneSource': {
      title: 'Source',
      description: 'Chooses what sets the mark size. Radial grows outward from the center, Linear ramps across the shape, Noise makes patches, Distance to Edge grows toward the middle.',
      illustrate: true,
      preview: pv('halftone', { fillDensity: 9, fillHalftoneMinR: 0.1, fillHalftoneMaxR: 4 }, [
        { label: 'Radial', overrides: { fillHalftoneSource: 'radial' } },
        { label: 'Linear', overrides: { fillHalftoneSource: 'linear' } },
      ]),
    },
    'fill.halftoneMinR': {
      title: 'Min Radius',
      description: 'Sets the smallest mark radius, in millimeters. Each mark is a short line that is twice its radius long.',
      illustrate: false,
    },
    'fill.halftoneMaxR': {
      title: 'Max Radius',
      description: 'Sets the largest mark radius, in millimeters. Each mark is a short line that is twice its radius long.',
      illustrate: false,
    },
    'fill.halftoneFrequency': {
      title: 'Noise Grid Spacing',
      description: 'Sets the size of the noise patches, in millimeters. Larger values give broader patches. Only for the Noise source.',
      illustrate: false,
    },
    'fill.halftoneAngle': {
      title: 'Gradient Angle',
      description: 'Turns the tick marks to this angle, in degrees. For the Linear source it also sets the direction of the size ramp.',
      illustrate: false,
    },
    'fill.halftoneInvert': {
      title: 'Invert',
      description: 'Reverses the size ramp, so marks that were small become large and the other way round.',
      illustrate: false,
    },
    'fill.stripeBandWidth': {
      title: 'Band Spacing',
      description: 'Sets the width of each stripe band, in millimeters, measured across the stripes.',
      illustrate: false,
    },
    'fill.stripeGap': {
      title: 'Gap',
      description: 'Sets the gap between bands, in millimeters. The gap stays empty unless you pick a Secondary Fill.',
      illustrate: false,
    },
    'fill.stripeAngle': {
      title: 'Angle',
      description: 'Turns the stripe bands to this angle, in degrees.',
      illustrate: false,
    },
    'fill.stripePrimary': {
      title: 'Primary Fill',
      description: 'Chooses the fill pattern drawn inside each stripe band.',
      illustrate: false,
    },
    'fill.stripeSecondary': {
      title: 'Secondary Fill',
      description: 'Chooses an optional fill pattern drawn in the gaps between bands. None leaves the gaps empty.',
      illustrate: false,
    },
    'fill.stripeSecondaryDensity': {
      title: 'Secondary Density',
      description: 'Scales the density of the Secondary Fill compared with the main Fill Density. Higher values pack it tighter.',
      illustrate: false,
    },
    'fill.spiroRatioA': {
      title: 'Ratio A',
      description: 'Sets the horizontal frequency of the curve. Together with Ratio B it decides how many loops the figure has.',
      illustrate: false,
    },
    'fill.spiroRatioB': {
      title: 'Ratio B',
      description: 'Sets the vertical frequency of the curve. Together with Ratio A it decides how many loops the figure has.',
      illustrate: false,
    },
    'fill.spiroPhase': {
      title: 'Phase',
      description: 'Shifts the start of the horizontal motion, in degrees. This reshapes the loops without changing how many there are.',
      illustrate: false,
    },
    'fill.spiroTurns': {
      title: 'Turns',
      description: 'Sets how many times the pen goes around. Higher values draw more loops and a denser figure.',
      illustrate: false,
    },
    'fill.spiroDeformation': {
      title: 'Deformation',
      description: 'Blends the figure from a Lissajous curve at 0 to a spirograph-style hypotrochoid at 1.',
      illustrate: true,
      preview: pv('spirograph', { fillSpiroTurns: 6 }, [
        { label: 'Deformation 0', overrides: { fillSpiroDeformation: 0 } },
        { label: 'Deformation 1', overrides: { fillSpiroDeformation: 1 } },
      ]),
    },
    'fill.weavePattern': {
      title: 'Pattern',
      description: 'Sets the over-and-under order of the crossing strands: Plain alternates, Twill steps diagonally, Basket pairs strands, Satin floats long.',
      illustrate: true,
      preview: pv('weave', { fillWeaveStrandWidth: 7, fillWeaveGap: 1.5 }, [
        { label: 'Plain', overrides: { fillWeavePattern: 'plain' } },
        { label: 'Twill', overrides: { fillWeavePattern: 'twill' } },
      ]),
    },
    'fill.weaveStrandWidth': {
      title: 'Strand Spacing',
      description: 'Sets the width of each strand, in millimeters. Strands sit one strand width plus Gap apart.',
      illustrate: false,
    },
    'fill.weaveGap': {
      title: 'Gap',
      description: 'Sets the extra space between strands, in millimeters. It also sets the size of the breaks where a strand passes under.',
      illustrate: false,
    },
    'fill.weaveAngle': {
      title: 'Angle',
      description: 'Rotates the whole weave, in degrees.',
      illustrate: false,
    },
    'fill.weaveOver': {
      title: 'Over',
      description: 'Sets how many crossing strands each strand floats over before it dips under. Only for Twill, Basket and Satin.',
      illustrate: false,
    },
    'fill.weaveUnder': {
      title: 'Under',
      description: 'Sets how many crossing strands each strand passes under before it comes back over. Only for Twill, Basket and Satin.',
      illustrate: false,
    },
  });
})();
