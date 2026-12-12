/**
 * Parameter info copy for "isoVoxel". See common.js for the entry schema.
 * Keys are '<type>.<paramId>' (noise rack params: 'noise.<key>').
 */
(() => {
  const G = (typeof window !== 'undefined' ? window : globalThis);
  const Vectura = (G.Vectura = G.Vectura || {});
  // Small, no-shadow scene so previews stay fast and only the tested param differs.
  const B = { mode: 'noise', gridSize: 6, maxHeight: 4, fill: 0.7, hatchSpacing: 8, topFill: 0, leftFill: 0, rightFill: 0, shadeFaces: false, castShadow: false, erosion: 0, bandShift: 0, terraceStep: 1, heightJitter: 0, clipShape: 'square', crossHatch: 'off' };
  const E = (title, description, extra = {}) => ({ title, description, illustrate: false, ...extra });
  Object.assign((Vectura.PARAM_INFO = Vectura.PARAM_INFO || {}), {
    'isoVoxel.preset': E('Preset', 'Loads a saved set of Isometric Voxel values. Choose Custom to keep your own values.'),
    'isoVoxel.mode': E('Occupancy Rule', 'Picks the rule that decides which cells hold blocks. Noise Heightfield makes uneven hills. Radial Tower makes one peak. Nested Rooms makes square walls.', {
      illustrate: true,
      preview: { base: { ...B, gridSize: 7, maxHeight: 3, outline: true, doorway: false }, variants: [
        { label: 'Radial Tower', overrides: { mode: 'radial' } },
        { label: 'Nested Rooms', overrides: { mode: 'nested' } },
      ] },
    }),
    'isoVoxel.gridSize': E('Grid Size', 'Sets how many cells wide and deep the block field is. Higher values give more, smaller blocks.'),
    'isoVoxel.maxHeight': E('Max Height', 'Sets the tallest stack of blocks. Higher values give taller towers.'),
    'isoVoxel.fill': E('Fill', 'Sets how much of the grid holds blocks. Low values leave mostly empty ground. At 1 every cell has blocks. Noise Heightfield only.'),
    'isoVoxel.radialFalloff': E('Tower Falloff', 'Sets how fast the tower drops toward its edge. Higher values make a sharper, narrower peak. Radial Tower only.'),
    'isoVoxel.radialNoise': E('Tower Noise', 'Roughens the tower surface with noise. At 0 the tower is a smooth cone. Radial Tower only.'),
    'isoVoxel.ringWidth': E('Wall Thickness', 'Sets how many cells thick each room wall is. Nested Rooms only.'),
    'isoVoxel.ringGap': E('Gap between Rooms', 'Sets the empty cells between one wall and the next. At 0 the walls touch. Nested Rooms only.'),
    'isoVoxel.ringDrop': E('Height Drop per Room', 'Sets how many blocks each wall is lower than the wall inside it. Negative values make outer walls taller. Nested Rooms only.'),
    'isoVoxel.doorway': E('Doorways', 'Cuts an opening in each wall so you can see into the next room. Nested Rooms only.'),
    'isoVoxel.doorWidth': E('Doorway Width', 'Sets how many cells wide each doorway is. Only when Doorways is on.'),
    'isoVoxel.erosion': E('Erosion Holes', 'Removes blocks at random to leave holes. At 0 every block stays. Higher values remove more.', {
      illustrate: true,
      preview: { base: { ...B, mode: 'radial', radialFalloff: 0.2, radialNoise: 0, gridSize: 5, maxHeight: 3, erosionNoise: 0.5 }, variants: [
        { label: 'Erosion 0', overrides: { erosion: 0 } },
        { label: 'Erosion 0.5', overrides: { erosion: 0.5 } },
      ] },
    }),
    'isoVoxel.erosionNoise': E('Erosion Noise Mix', 'Blends the hole pattern from pure random scatter (0) to smooth noise clumps (1). Only when Erosion Holes is above 0.'),
    'isoVoxel.bandHeight': E('Band Height', 'Sets how many layers thick each sliding band is. Only when Band Shift is not 0.'),
    'isoVoxel.bandShift': E('Band Shift', 'Slides each band of layers sideways, one more cell per band, so the stack steps over. At 0 the layers stay lined up.', {
      illustrate: true,
      preview: { base: { ...B, mode: 'radial', radialFalloff: 0.2, radialNoise: 0, gridSize: 4, maxHeight: 6, bandHeight: 2 }, variants: [
        { label: 'Band Shift 0', overrides: { bandShift: 0 } },
        { label: 'Band Shift 2', overrides: { bandShift: 2 } },
      ] },
    }),
    'isoVoxel.sizePct': E('Size', 'Scales the whole drawing. At 100% it fits the page edge to edge. Larger values grow past the page.'),
    'isoVoxel.offsetX': E('Offset X', 'Shifts the drawing sideways in millimeters.'),
    'isoVoxel.offsetY': E('Offset Y', 'Shifts the drawing up or down in millimeters.'),
    'isoVoxel.hatchMode': E('Hatch Mode', 'Per Face gives the top, left and right faces and the ground shadow their own hatch angle. Shared Screen Hatch draws one set of parallel lines across all faces. Each face keeps its own pen in both modes.'),
    'isoVoxel.hatchSpacing': E('Hatch Spacing', 'Sets the distance between hatch lines in millimeters. Smaller values give denser shading.'),
    'isoVoxel.sharedAngle': E('Shared Hatch Angle', 'Sets the angle of the one hatch line set that every face uses. Only for Shared Screen Hatch.'),
    'isoVoxel.topAngle': E('Top Face Angle', 'Sets the hatch line angle on the top faces of the blocks. Only for Per Face hatching.'),
    'isoVoxel.leftAngle': E('Left Face Angle', 'Sets the hatch line angle on the left faces of the blocks. Only for Per Face hatching.'),
    'isoVoxel.rightAngle': E('Right Face Angle', 'Sets the hatch line angle on the right faces of the blocks. Only for Per Face hatching.'),
    'isoVoxel.topFill': E('Top Face Tone', 'Sets how dense the hatch is on top faces. Outline Only draws no hatch. Full draws every line.'),
    'isoVoxel.leftFill': E('Left Face Tone', 'Sets how dense the hatch is on left faces. Outline Only draws no hatch. Full draws every line.'),
    'isoVoxel.rightFill': E('Right Face Tone', 'Sets how dense the hatch is on right faces. Outline Only draws no hatch. Full draws every line.'),
    'isoVoxel.shadeFaces': E('Full Tone for Faces in Shadow', 'Hatches faces at full density when they turn away from the light or other blocks block it. Off keeps each face tone.'),
    'isoVoxel.outline': E('Draw Edges', 'Draws the edges of the blocks. Off leaves only the hatching.'),
    'isoVoxel.haloGap': E('Depth Break Gap', 'Where a nearer roof lands edge to edge with a farther, lower surface, the drawing can look like an impossible fold. This leaves a gap of this many millimeters on the far surface next to that edge: no hatch, fill or edge line enters it. Edges where faces truly meet are not changed. 0 draws no gap.'),
    'isoVoxel.topPen': E('Top Face Pen', 'Sets the pen that draws the hatch on top faces.'),
    'isoVoxel.leftPen': E('Left Face Pen', 'Sets the pen that draws the hatch on left faces.'),
    'isoVoxel.rightPen': E('Right Face Pen', 'Sets the pen that draws the hatch on right faces.'),
    'isoVoxel.shadowPen': E('Shadow Pen', 'Sets the pen that draws the ground shadow hatch. Only when Cast Shadow is on.'),
    'isoVoxel.outlinePen': E('Edge Pen', 'Sets the pen that draws the block edges. Only when Draw Edges is on.'),
    'isoVoxel.castShadow': E('Cast Shadow on Ground', 'Hatches the ground where the blocks block the light. Off draws no shadow.'),
    'isoVoxel.lightAzimuth': E('Light Direction', 'Where the light comes from on screen. 0 is the top of the page, 90 is the right, 180 is the bottom, 270 is the left. The dial pin points toward the light.'),
    'isoVoxel.lightElevation': E('Light Height', 'Sets how high the light sits above the ground. Low light casts long shadows. High light casts short ones.'),
    'isoVoxel.floatingBlocks': E('Allow Floating Blocks', 'Off: every block is connected to the ground by touching faces. Erosion and Band Shift remove any block that would hang in the air. On: those blocks stay and float.'),
    'isoVoxel.topSpacing': E('Top Spacing', 'Sets the distance between lines on the top group in millimeters. Smaller values give denser lines. Shown when Per-Face Spacing is on.'),
    'isoVoxel.leftSpacing': E('Left Spacing', 'Sets the distance between lines on the left group in millimeters. Smaller values give denser lines. Shown when Per-Face Spacing is on.'),
    'isoVoxel.rightSpacing': E('Right Spacing', 'Sets the distance between lines on the right group in millimeters. Smaller values give denser lines. Shown when Per-Face Spacing is on.'),
    'isoVoxel.shadowSpacing': E('Shadow Spacing', 'Sets the distance between lines on the shadow group in millimeters. Smaller values give denser lines. Shown when Per-Face Spacing is on.'),
    'isoVoxel.perFaceSpacing': E('Per-Face Spacing', 'Off: every group uses Hatch Spacing. On: Top, Left, Right and Shadow each get their own line spacing. Tone still thins the lines of a face group.'),
    'isoVoxel.fillStyle': E('Face Fill Style', 'Hatch draws the native isometric line lattice. Any other style comes from the shared fill library (the same list as the paint bucket) and fills the exact visible area of this group.'),
    'isoVoxel.cross': E('Cross-Hatch', 'Adds a second pass of lines at 90 degrees to this group. For library fill styles, only line styles such as Wave take the second pass.'),
    'isoVoxel.shadowAngle': E('Shadow Hatch Angle', 'Sets the angle of the shadow hatch lines. Only for Per Face hatching with Cast Shadow on.'),
    'isoVoxel.clipShape': E('Footprint Shape', 'Cuts the field to a shape: square, circle, diamond, cross or ring. Cells outside the shape stay empty.', {
      illustrate: true,
      preview: { base: { ...B, gridSize: 12, fill: 1, maxHeight: 1 }, variants: [
        { label: 'Square', overrides: { clipShape: 'square' } },
        { label: 'Circle', overrides: { clipShape: 'circle' } },
      ] },
    }),
    'isoVoxel.terraceStep': E('Terrace Step', 'Rounds each height up to a multiple of this many blocks, so slopes become flat steps. At 1 every height stays.', {
      illustrate: true,
      preview: { base: { ...B, mode: 'radial', gridSize: 5, maxHeight: 8 }, variants: [
        { label: 'Step 1', overrides: { terraceStep: 1 } },
        { label: 'Step 4', overrides: { terraceStep: 4 } },
      ] },
    }),
    'isoVoxel.heightJitter': E('Height Jitter', 'Lowers each column of blocks by a random amount. At 0 heights stay as they are. Higher values give a more ragged skyline.'),
    'isoVoxel.hatchJitter': E('Hatch Angle Jitter', 'Turns the hatch angle of each face by a random amount, up to this many degrees. At 0 all angles stay exact.'),
    'isoVoxel.crossHatch': E('Cross-Hatch', 'Adds a second set of hatch lines across the first. Full-Tone Faces crosses only the darkest faces. All Hatched Faces crosses every hatched face.', {
      illustrate: true,
      preview: { base: { ...B, gridSize: 3, maxHeight: 1, fill: 1, topFill: 1, leftFill: 1, rightFill: 1 }, variants: [
        { label: 'Cross-Hatch Off', overrides: { crossHatch: 'off' } },
        { label: 'All Hatched Faces', overrides: { crossHatch: 'all' } },
      ] },
    }),
  });
})();
