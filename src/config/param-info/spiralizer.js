/**
 * Parameter info copy for "spiralizer". See common.js for the entry schema.
 * Keys are '<type>.<paramId>' (noise rack params: 'noise.<key>').
 */
(() => {
  const G = (typeof window !== 'undefined' ? window : globalThis);
  const Vectura = (G.Vectura = G.Vectura || {});
  // Light base scene: a sphere coil at low resolution, no outline, so only the pinned parameter changes.
  const SPH = { shape: 'sphere', sphereRadius: 46, wrapType: 'spiral', renderStyle: 'line', turns: 8, curveResolution: 360, surfaceMode: 'front', outlineMode: 'none', hiddenLineMode: 'backface', depthCue: 'off', yaw: 0, pitch: 30, roll: 0 };
  const CYL = { ...SPH, shape: 'cylinder', cylinderRadius: 38, cylinderHeight: 100 };
  const NA = 'Not used by Spiralizer, which draws lines and markers, not faces.';
  Object.assign((Vectura.PARAM_INFO = Vectura.PARAM_INFO || {}), {
    'spiralizer.preset': {
      title: 'Style Preset',
      description: 'Loads a ready-made Spiralizer look, such as a sphere coil, a torus coil or a helix, into the settings below. Choose Custom to keep your own values.',
      illustrate: false,
    },
    'spiralizer.shape': {
      title: 'Shape',
      description: 'Sets the form the line winds around: sphere, cone, cylinder, ellipsoid, torus, capsule or helix. Each shape shows its own size controls.',
      illustrate: true,
      preview: {
        base: { ...SPH, cylinderRadius: 38, cylinderHeight: 100 },
        variants: [
          { label: 'Sphere', overrides: { shape: 'sphere' } },
          { label: 'Cylinder', overrides: { shape: 'cylinder' } },
        ],
      },
    },
    'spiralizer.sphereRadius': {
      title: 'Radius',
      description: 'Sets the radius of the sphere in millimeters. Only for the Sphere shape.',
      illustrate: false,
    },
    'spiralizer.baseRadius': {
      title: 'Radius',
      description: 'Sets the radius of the cone base in millimeters. The cone narrows from this width to a point. Only for the Cone shape.',
      illustrate: false,
    },
    'spiralizer.coneHeight': {
      title: 'Height',
      description: 'Sets the height of the cone from base to tip in millimeters. Only for the Cone shape.',
      illustrate: false,
    },
    'spiralizer.cylinderRadius': {
      title: 'Radius',
      description: 'Sets the radius of the cylinder in millimeters. Only for the Cylinder shape.',
      illustrate: false,
    },
    'spiralizer.cylinderHeight': {
      title: 'Height',
      description: 'Sets the height of the cylinder in millimeters. Only for the Cylinder shape.',
      illustrate: false,
    },
    'spiralizer.ellipsoidEquatorRadius': {
      title: 'Equator Radius',
      description: 'Sets the radius of the ellipsoid around its middle, in millimeters. Larger than the polar radius gives a flattened ball. Ellipsoid only.',
      illustrate: false,
    },
    'spiralizer.ellipsoidPolarRadius': {
      title: 'Polar Radius',
      description: 'Sets the distance from the center of the ellipsoid to its top and bottom, in millimeters. Larger than the equator radius gives a stretched ball. Ellipsoid only.',
      illustrate: false,
    },
    'spiralizer.torusRingRadius': {
      title: 'Ring Radius',
      description: 'Sets the distance from the center of the donut to the middle of its tube, in millimeters. Larger values widen the hole. Torus only.',
      illustrate: false,
    },
    'spiralizer.torusTubeRadius': {
      title: 'Tube Radius',
      description: 'Sets the thickness of the donut tube, as a radius in millimeters. Larger values fatten the tube and shrink the hole. Torus only.',
      illustrate: false,
    },
    'spiralizer.capsuleRadius': {
      title: 'Radius',
      description: 'Sets the radius of the capsule and of its two rounded ends, in millimeters. Only for the Capsule shape.',
      illustrate: false,
    },
    'spiralizer.capsuleHeight': {
      title: 'Height',
      description: 'Sets the length of the straight middle part in millimeters. At 0 the capsule is a sphere. Only for the Capsule shape.',
      illustrate: false,
    },
    'spiralizer.helixRadius': {
      title: 'Radius',
      description: 'Sets the radius of the coil in millimeters. Larger values give a wider coil. Only for the Helix shape.',
      illustrate: false,
    },
    'spiralizer.helixHeight': {
      title: 'Height',
      description: 'Sets the length of the coil from bottom to top in millimeters. Only for the Helix shape.',
      illustrate: false,
    },
    'spiralizer.helixCount': {
      title: 'Twists',
      description: 'Sets how many strands wind around the same axis. 2 gives a DNA-style double helix. Higher values give a multi-strand cable. Only for the Helix shape.',
      illustrate: false,
    },
    'spiralizer.helixRungs': {
      title: 'Base Pairs',
      description: 'Draws short cross links between neighboring strands, like the rungs of DNA. Needs 2 or more twists.',
      illustrate: false,
    },
    'spiralizer.helixRungSpacing': {
      title: 'Rung Spacing',
      description: 'Sets the distance between rungs along the helix height, in millimeters. Smaller values draw more rungs. Needs Base Pairs on.',
      illustrate: false,
    },
    'spiralizer.helixGrooveOffset': {
      title: 'Groove',
      description: 'Sets the angle between the two strands, in degrees. At 180 they sit evenly apart. Lower values open one wide and one narrow groove, as in DNA. Helix with exactly 2 strands only.',
      illustrate: false,
    },
    'spiralizer.surfaceMode': {
      title: 'Visibility',
      description: 'Front Only hides the part of the line on the far side of the shape. See-Through shows that part as dashed lines.',
      illustrate: false,
    },
    'spiralizer.outlineMode': {
      title: 'Outline',
      description: 'Shows or hides a line around the whole shape. A torus also gets a ring around its hole, and a helix gets a center axis line.',
      illustrate: false,
    },
    'spiralizer.wrapType': {
      title: 'Wrap Type',
      description: 'Spiral winds one continuous coil around the shape. Twisted Lines draws several lines from end to end, each twisted along the way. Not for Helix, which always coils.',
      illustrate: true,
      preview: {
        base: { ...CYL, lineCount: 10, twistTurns: 1.5, turns: 6 },
        variants: [
          { label: 'Spiral', overrides: { wrapType: 'spiral' } },
          { label: 'Twisted Lines', overrides: { wrapType: 'twistedLines' } },
        ],
      },
    },
    'spiralizer.renderStyle': {
      title: 'Render Style',
      description: 'Sets what is drawn along the path: a continuous line, or repeated markers such as dots, plusses, squares or dashes.',
      illustrate: true,
      preview: {
        base: { ...SPH, turns: 5, dotSpacing: 7, dotSizeStart: 3, dotSizeMiddle: 3, dotSizeEnd: 3 },
        variants: [
          { label: 'Lines', overrides: { renderStyle: 'line' } },
          { label: 'Squares', overrides: { renderStyle: 'squares' } },
        ],
      },
    },
    'spiralizer.thickness': {
      title: 'Thickness',
      description: 'Sets the line weight of the whole drawing, from Thin to Extra Heavy. It scales every line and marker outline.',
      illustrate: false,
    },
    'spiralizer.turns': {
      title: 'Turns',
      description: 'Sets how many times the coil winds around the shape. Higher values pack the coil lines closer together. Not used by Twisted Lines.',
      illustrate: true,
      preview: {
        base: SPH,
        variants: [
          { label: 'Turns 4', overrides: { turns: 4 } },
          { label: 'Turns 16', overrides: { turns: 16 } },
        ],
      },
    },
    'spiralizer.twistTurns': {
      title: 'Twist Turns',
      description: 'Sets how many turns each line twists between the two ends of the shape. Negative values twist the other way. At 0 the lines run straight. Only for Twisted Lines.',
      illustrate: true,
      preview: {
        base: { ...CYL, wrapType: 'twistedLines', lineCount: 12 },
        variants: [
          { label: 'Twist 0', overrides: { twistTurns: 0 } },
          { label: 'Twist 1', overrides: { twistTurns: 1 } },
        ],
      },
    },
    'spiralizer.lineCount': {
      title: 'Line Count',
      description: 'Sets how many twisted lines are drawn around the shape. Higher values give a denser weave. Only for Twisted Lines.',
      illustrate: false,
    },
    'spiralizer.dotSpacing': {
      title: 'Marker Spacing',
      description: 'Sets the distance between markers along the path, in millimeters. Smaller values pack the markers closer. Not used by the Lines style.',
      illustrate: false,
    },
    'spiralizer.dotSizeStart': {
      title: 'Start Size',
      description: 'Sets the marker size at the start of the path. Sizes change smoothly through the Middle Size to the End Size. Not used by the Lines style.',
      illustrate: false,
    },
    'spiralizer.dotSizeMiddle': {
      title: 'Middle Size',
      description: 'Sets the marker size halfway along the path. It is also the size of markers on the outline. Not used by the Lines style.',
      illustrate: false,
    },
    'spiralizer.dotSizeEnd': {
      title: 'End Size',
      description: 'Sets the marker size at the end of the path. Sizes change smoothly from the Middle Size to this size. Not used by the Lines style.',
      illustrate: false,
    },
    'spiralizer.startLongitude': {
      title: 'Start Longitude',
      description: 'Sets the angle around the shape where the line starts, in degrees. It turns the coil without changing its form.',
      illustrate: false,
    },
    'spiralizer.projection': {
      title: 'Projection',
      description: 'Orthographic keeps parallel lines parallel with no foreshortening. Perspective makes far parts smaller than near parts.',
      illustrate: true,
      preview: {
        base: { ...CYL, turns: 6, pitch: 55, cameraDistance: 260, focalLength: 900 },
        variants: [
          { label: 'Orthographic', overrides: { projection: 'orthographic' } },
          { label: 'Perspective', overrides: { projection: 'perspective' } },
        ],
      },
    },
    'spiralizer.cameraDistance': {
      title: 'Camera Distance',
      description: 'Sets how far the camera sits from the shape. Larger distances flatten the perspective. Smaller distances exaggerate it. Perspective only.',
      illustrate: false,
    },
    'spiralizer.focalLength': {
      title: 'Perspective Strength',
      description: 'Sets the focal length of the camera. Lower values exaggerate the perspective. Higher values flatten it. Perspective only.',
      illustrate: false,
    },
    'spiralizer.curveResolution': {
      title: 'Resolution',
      description: 'Sets how many points are sampled along the path. Higher values give smoother curves and larger files.',
      illustrate: false,
    },
    'spiralizer.depthCue': {
      title: 'Depth Cue',
      description: 'Draws far parts of the line with sparse dashes and near parts almost solid, to suggest depth.',
      illustrate: false,
    },
    'spiralizer.depthCueStrength': {
      title: 'Depth Cue Strength',
      description: 'Sets how open the dashes of far parts are. 0 keeps them nearly solid. Higher values make far parts sparser.',
      illustrate: false,
    },
    'spiralizer.emphasizeOutline': {
      title: 'Emphasize Outline',
      description: 'Draws the outline bolder. With marker styles it places more markers along the outline instead. Needs Outline set to Show.',
      illustrate: false,
    },
    'spiralizer.outlineWeight': {
      title: 'Outline Weight',
      description: 'Sets how much heavier the outline is than other lines. Higher values draw it thicker. Lines style only.',
      illustrate: false,
    },
    'spiralizer.hiddenLineMode': {
      title: 'Hidden Lines',
      description: 'Dash hidden draws the far side of the shape as dashes. The other two choices leave it out. See-Through visibility always shows it dashed.',
      illustrate: false,
    },
    'spiralizer.showCreases': { title: 'Show Creases', description: NA, illustrate: false },
    'spiralizer.creaseAngle': { title: 'Crease Angle', description: NA, illustrate: false },
    'spiralizer.depthBias': { title: 'Occlusion Bias', description: NA, illustrate: false },
    'spiralizer.hatchEnable': { title: 'Lambert Hatching', description: NA, illustrate: false },
    'spiralizer.lightAzimuth': { title: 'Light Azimuth', description: NA, illustrate: false },
    'spiralizer.lightElevation': { title: 'Light Elevation', description: NA, illustrate: false },
    'spiralizer.hatchAngle': { title: 'Hatch Angle', description: NA, illustrate: false },
    'spiralizer.hatchSpacing': { title: 'Hatch Spacing', description: NA, illustrate: false },
    'spiralizer.crossHatch': { title: 'Cross-Hatch', description: NA, illustrate: false },
  });
})();
