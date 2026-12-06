/**
 * Parameter info copy for "terrain". See common.js for the entry schema.
 *
 * Preview scenes use few rows and few points so each render stays fast.
 */
(() => {
  const G = (typeof window !== 'undefined' ? window : globalThis);
  const Vectura = (G.Vectura = G.Vectura || {});

  // Base scene: coarse rows, no rivers or oceans, so only the pinned parameter changes.
  const TB = { depthSlices: 24, xResolution: 90, perspectiveMode: 'one-point', riversEnabled: false, oceansEnabled: false, occlusion: true };
  // Free 3D base scene: same terrain through the 3D engine at a fixed viewing angle.
  const F3 = { ...TB, depthSlices: 22, xResolution: 80, perspectiveMode: 'free-3d', projection: 'orthographic', yaw: -25, pitch: 58, roll: 0, topWidth: 1 };

  Object.assign((Vectura.PARAM_INFO = Vectura.PARAM_INFO || {}), {
    'terrain.preset': {
      title: 'Style Preset',
      description: 'Loads a ready-made terrain look (alpine, hills, canyon, archipelago, river delta, tundra) into the settings below. Choose Custom to keep your own values.',
      illustrate: false,
    },
    'terrain.perspectiveMode': {
      title: 'Perspective Mode',
      description: 'Sets how the rows are projected: top-down, one-point, two-point, isometric, or free 3D. Each mode shows its own controls.',
      illustrate: true,
      preview: { type: 'terrain', base: TB, variants: [ { label: 'One-point', overrides: { perspectiveMode: 'one-point' } }, { label: 'Isometric', overrides: { perspectiveMode: 'isometric' } } ] },
    },
    'terrain.projection': {
      title: 'Projection (Free 3D)',
      description: 'Orthographic keeps parallel rows with no foreshortening. Perspective makes far rows smaller. Free 3D only.',
      illustrate: false,
    },
    'terrain.cameraDistance': {
      title: 'Camera Distance (Free 3D)',
      description: 'Sets how far the camera sits from the terrain. Larger distances flatten the perspective. Smaller distances exaggerate it. Perspective only.',
      illustrate: false,
    },
    'terrain.focalLength': {
      title: 'Perspective Strength (Free 3D)',
      description: 'Sets the focal length of the camera. Lower values exaggerate the perspective. Higher values flatten it. Perspective only.',
      illustrate: false,
    },
    'terrain.yaw': {
      title: 'Rotate Y (Free 3D)',
      description: 'Turns the terrain left or right around the vertical axis, to view it from another side. Violet ring on the canvas gizmo.',
      illustrate: true,
      preview: { type: 'terrain', base: F3, variants: [ { label: 'Rotate Y -50°', overrides: { yaw: -50 } }, { label: 'Rotate Y 50°', overrides: { yaw: 50 } } ] },
    },
    'terrain.pitch': {
      title: 'Rotate X (Free 3D)',
      description: 'Tilts the terrain toward or away from the camera, from a near top-down view to a low side view. Amber ring on the canvas gizmo.',
      illustrate: true,
      preview: { type: 'terrain', base: F3, variants: [ { label: 'Rotate X 25°', overrides: { pitch: 25 } }, { label: 'Rotate X 80°', overrides: { pitch: 80 } } ] },
    },
    'terrain.roll': {
      title: 'Rotate Z (Free 3D)',
      description: 'Spins the whole terrain in the canvas plane, like tilting a picture. Cyan outer ring on the canvas gizmo.',
      illustrate: false,
    },
    'terrain.topWidth': {
      title: 'Top Width (Free 3D)',
      description: 'Widens the far edge of the terrain compared with the near edge. 1 keeps a rectangle. Higher values open it into a wide fan.',
      illustrate: true,
      preview: { type: 'terrain', base: F3, variants: [ { label: 'Top Width 1×', overrides: { topWidth: 1 } }, { label: 'Top Width 2×', overrides: { topWidth: 2 } } ] },
    },
    'terrain.horizonHeight': {
      title: 'Horizon Height',
      description: 'Moves the horizon line up or down, as a percent of the page height. Rows converge toward it. Not used for Top-down or Isometric.',
      illustrate: true,
      preview: { type: 'terrain', base: TB, variants: [ { label: 'Horizon 20%', overrides: { perspectiveMode: 'one-point', horizonHeight: 20 } }, { label: 'Horizon 65%', overrides: { perspectiveMode: 'one-point', horizonHeight: 65 } } ] },
    },
    'terrain.vanishingPointX': {
      title: 'Vanishing Point X',
      description: 'Moves the vanishing point sideways, as a percent of the page width. Rows converge toward it.',
      illustrate: false,
    },
    'terrain.vpLeftX': {
      title: 'Left Vanishing Point X',
      description: 'Sets the horizontal position of the left vanishing point, as a percent of the page width. Two-point mode only.',
      illustrate: false,
    },
    'terrain.vpRightX': {
      title: 'Right Vanishing Point X',
      description: 'Sets the horizontal position of the right vanishing point, as a percent of the page width. Two-point mode only.',
      illustrate: false,
    },
    'terrain.isoAngle': {
      title: 'Isometric Angle',
      description: 'Sets the angle of the depth direction. Higher angles spread rows farther down the page. Lower angles squeeze them and slide them sideways.',
      illustrate: true,
      preview: { type: 'terrain', base: TB, variants: [ { label: 'Angle 15°', overrides: { perspectiveMode: 'isometric', isoAngle: 15 } }, { label: 'Angle 55°', overrides: { perspectiveMode: 'isometric', isoAngle: 55 } } ] },
    },
    'terrain.depthCompression': {
      title: 'Depth Compression',
      description: 'Sets where rows bunch up. Higher values pack rows toward the horizon. Lower values pack them toward the viewer.',
      illustrate: true,
      preview: { type: 'terrain', base: TB, variants: [ { label: 'Compression 10', overrides: { perspectiveMode: 'one-point', depthCompression: 10 } }, { label: 'Compression 90', overrides: { perspectiveMode: 'one-point', depthCompression: 90 } } ] },
    },
    'terrain.depthScale': {
      title: 'Depth Scale',
      description: 'Sets how far down the page the rows spread. Larger values give a taller map, up to the full page height. Top-down only.',
      illustrate: true,
      preview: { type: 'terrain', base: TB, variants: [ { label: 'Depth Scale 35', overrides: { perspectiveMode: 'orthographic', depthScale: 35 } }, { label: 'Depth Scale 150', overrides: { perspectiveMode: 'orthographic', depthScale: 150 } } ] },
    },
    'terrain.depthSlices': {
      title: 'Depth Slices',
      description: 'Sets how many rows are drawn from far to near. More rows give denser, more detailed lines but take longer.',
      illustrate: false,
    },
    'terrain.xResolution': {
      title: 'X Resolution',
      description: 'Sets how many points sample each row. Higher values follow fine detail more closely but take longer.',
      illustrate: false,
    },
    'terrain.occlusion': {
      title: 'Hidden-Line Removal',
      description: 'Hides parts of rows that sit behind closer terrain. Turn it off to see through the terrain like a wireframe.',
      illustrate: false,
    },
    'terrain.mountainAmplitude': {
      title: 'Mountain Amplitude',
      description: 'Sets the overall height of the mountains. 0 gives a flat plane.',
      illustrate: true,
      preview: { type: 'terrain', base: TB, variants: [ { label: 'Amplitude 15', overrides: { mountainAmplitude: 15 } }, { label: 'Amplitude 70', overrides: { mountainAmplitude: 70 } } ] },
    },
    'terrain.mountainFrequency': {
      title: 'Mountain Frequency',
      description: 'Sets how many mountain shapes fit across the map. Higher values give smaller, closer peaks.',
      illustrate: true,
      preview: { type: 'terrain', base: TB, variants: [ { label: 'Frequency 0.004', overrides: { mountainFrequency: 0.004 } }, { label: 'Frequency 0.02', overrides: { mountainFrequency: 0.02 } } ] },
    },
    'terrain.mountainOctaves': {
      title: 'Mountain Octaves',
      description: 'Sets how many layers of detail are stacked on the mountains. More layers add finer rough detail.',
      illustrate: false,
    },
    'terrain.mountainLacunarity': {
      title: 'Mountain Lacunarity',
      description: 'Sets how much finer each added detail layer is. Higher values add much smaller bumps on top of the peaks.',
      illustrate: false,
    },
    'terrain.mountainGain': {
      title: 'Mountain Gain',
      description: 'Sets how strong each added detail layer is compared with the one before. Lower values give smoother terrain.',
      illustrate: false,
    },
    'terrain.peakSharpness': {
      title: 'Peak Sharpness',
      description: 'Sharpens the peaks. Low values give broad, rounded hills. High values give narrow peaks over flatter ground.',
      illustrate: false,
    },
    'terrain.valleyCount': {
      title: 'Valley Count',
      description: 'Sets how many valleys are carved across the terrain. 0 turns valleys off.',
      illustrate: false,
    },
    'terrain.valleyDepth': {
      title: 'Valley Depth',
      description: 'Sets how deeply each valley cuts into the terrain.',
      illustrate: false,
    },
    'terrain.valleyWidth': {
      title: 'Valley Width',
      description: 'Sets how wide each valley is, in canvas units across the map.',
      illustrate: false,
    },
    'terrain.valleyShape': {
      title: 'Valley Shape (V → U)',
      description: 'Sets the valley profile. 0 gives a sharp V-shaped valley. 1 gives a wide, rounded U-shaped valley.',
      illustrate: false,
    },
    'terrain.valleyMeander': {
      title: 'Valley Meander',
      description: 'Sets how much each valley winds from side to side. Higher values give more curved, snaking valleys.',
      illustrate: false,
    },
    'terrain.riversEnabled': {
      title: 'Enable Rivers',
      description: 'Draws river channels that follow downhill flow and join into branching networks. Each river also cuts a channel into the terrain.',
      illustrate: false,
    },
    'terrain.riverCount': {
      title: 'River Count',
      description: 'Sets how dense the river network is. Higher values add more branches.',
      illustrate: false,
    },
    'terrain.riverWidth': {
      title: 'River Width',
      description: 'Sets how wide the carved channel of each river is.',
      illustrate: false,
    },
    'terrain.riverDepth': {
      title: 'River Depth',
      description: 'Sets how deeply rivers cut into the terrain. It is a fraction of the mountain height.',
      illustrate: false,
    },
    'terrain.riverMeander': {
      title: 'River Meander',
      description: 'Adds a side-to-side wiggle to each river line. 0 keeps the river straight along its path.',
      illustrate: false,
    },
    'terrain.oceansEnabled': {
      title: 'Enable Oceans',
      description: 'Flattens all terrain below the Water Level into a flat sea. Higher ground stays as land.',
      illustrate: true,
      preview: { type: 'terrain', base: TB, variants: [ { label: 'Oceans off', overrides: { oceansEnabled: false } }, { label: 'Oceans on', overrides: { oceansEnabled: true, waterLevel: 45 } } ] },
    },
    'terrain.waterLevel': {
      title: 'Water Level',
      description: 'Sets the sea level as a percent of the mountain height. Terrain below it becomes flat water. Oceans only.',
      illustrate: false,
    },
    'terrain.drawCoastline': {
      title: 'Draw Coastline',
      description: 'Draws a line where the land meets the water. Oceans only.',
      illustrate: false,
    },
    'terrain.creaseAngle': {
      title: 'Crease Angle',
      description: 'Sets how sharp a fold must be to get a crease line, in degrees. Lower values mark more folds. Free 3D only.',
      illustrate: false,
    },
    'terrain.crossHatch': {
      title: 'Cross-Hatch',
      description: 'Adds a second set of hatch lines across the first, which makes shaded areas darker. Free 3D only.',
      illustrate: false,
    },
    'terrain.depthBias': {
      title: 'Occlusion Bias',
      description: 'Lets rows show slightly through the row in front of them. 0 hides them exactly at the edge. Free 3D only.',
      illustrate: false,
    },
    'terrain.depthCue': {
      title: 'Depth Cue',
      description: 'Draws far rows with sparse dashes and near rows nearly solid, to suggest depth. Free 3D only.',
      illustrate: false,
    },
    'terrain.depthCueStrength': {
      title: 'Depth Cue Strength',
      description: 'Sets how open the dashes of far rows are. 0 keeps them nearly solid. Higher values make far rows sparser. Free 3D only.',
      illustrate: false,
    },
    'terrain.emphasizeOutline': {
      title: 'Emphasize Outline',
      description: 'Draws bolder lines where the terrain surface turns away from the viewer. Free 3D only.',
      illustrate: false,
    },
    'terrain.hatchAngle': {
      title: 'Hatch Angle',
      description: 'Sets the direction of the hatch lines, in degrees. Free 3D only.',
      illustrate: false,
    },
    'terrain.hatchEnable': {
      title: 'Lambert Hatching',
      description: 'Fills the terrain with hatch lines that are denser where the surface faces away from the light. Free 3D only.',
      illustrate: false,
    },
    'terrain.hatchSpacing': {
      title: 'Hatch Spacing',
      description: 'Sets the distance between hatch lines. Smaller values give denser shading. Free 3D only.',
      illustrate: false,
    },
    'terrain.hiddenLineMode': {
      title: 'Hidden Lines',
      description: 'Chooses what happens to hidden row parts: Remove deletes them. Dash draws them as dashes. Free 3D only.',
      illustrate: false,
    },
    'terrain.lightAzimuth': {
      title: 'Light Azimuth',
      description: 'Sets the compass direction the light comes from, in degrees. It changes which slopes are shaded. Free 3D only.',
      illustrate: false,
    },
    'terrain.lightElevation': {
      title: 'Light Elevation',
      description: 'Sets how high the light sits, from 0° at the horizon to 90° overhead. Low light gives longer shading. Free 3D only.',
      illustrate: false,
    },
    'terrain.outlineWeight': {
      title: 'Outline Weight',
      description: 'Sets how bold the outline and crease lines are. Higher values draw them thicker. Free 3D only.',
      illustrate: false,
    },
    'terrain.showCreases': {
      title: 'Show Creases',
      description: 'Draws extra lines along sharp folds in the terrain surface. Free 3D only.',
      illustrate: false,
    },
  });
})();
