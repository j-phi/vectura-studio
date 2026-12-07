/**
 * Parameter info copy for "rasterPlane". See common.js for the entry schema.
 * Keys are '<type>.<paramId>' (noise rack params: 'noise.<key>').
 */
(() => {
  const G = (typeof window !== 'undefined' ? window : globalThis);
  const Vectura = (G.Vectura = G.Vectura || {});
  // Light base scene: the built-in relief with few rows, so only the pinned parameter changes.
  const RP = { mode: 'lines', rows: 18, columns: 14, sampleDetail: 40, artworkSize: 64, amplitude: 8, mapBlur: 18, seeThrough: false, horizontalLinesAsPlanes: false, tilt: 55, rotate: -35, roll: 0, depthCue: 'off', hatchEnable: false, barRows: 10, barColumns: 10, barSides: 4, barRotate: 0, barCornerRadius: 0, barGap: 0, barHeightSteps: 6, noises: [] };
  const BARS = { ...RP, mode: 'bars', amplitude: 26, seeThrough: false, barRows: 9, barColumns: 9 };
  const MESH = { ...RP, mode: 'mesh', rows: 12, columns: 12, seeThrough: false };
  const NA = 'Not used by Raster Plane. It draws a height map, not closed faces.';
  Object.assign((Vectura.PARAM_INFO = Vectura.PARAM_INFO || {}), {
    'rasterPlane.preset': {
      title: 'Style Preset',
      description: 'Loads a ready-made relief look, such as a crater, dunes or relief bars, into the settings below. Choose Custom to keep your own values.',
      illustrate: false,
    },
    'rasterPlane.mode': {
      title: 'Mode',
      description: 'Sets how the height map is drawn: Relief Lines stacks wavy rows, Deformed Mesh bends a grid, Topography draws contour lines, Bars raises columns.',
      illustrate: true,
      preview: {
        base: RP,
        variants: [
          { label: 'Relief Lines', overrides: { mode: 'lines' } },
          { label: 'Bars', overrides: { mode: 'bars', amplitude: 26, barRows: 9, barColumns: 9 } },
        ],
      },
    },
    'rasterPlane.mapType': {
      title: 'Map Type',
      description: 'Height reads brighter pixels as higher ground. Normal reads the picture as a normal map and rebuilds the height from its slopes. It only affects imported pictures.',
      illustrate: false,
    },
    'rasterPlane.normalFlipY': {
      title: 'Flip Normal Y',
      description: 'Flips the green channel of the normal map. Use it when the relief looks inside out because the map uses the other Y direction. Normal map type only.',
      illustrate: false,
    },
    'rasterPlane.clipBlackAreas': {
      title: 'Clip Black Areas',
      description: 'Leaves out the darkest parts of the map, so no lines or bars are drawn there. Relief Lines and Bars only.',
      illustrate: false,
    },
    'rasterPlane.artworkSize': {
      title: 'Artwork Size',
      description: 'Sets the width and height of the square relief area in millimeters.',
      illustrate: false,
    },
    'rasterPlane.amplitude': {
      title: 'Amplitude',
      description: 'Sets how tall the relief is, in millimeters. At 0 the surface is flat. Higher values lift bright areas further above dark areas.',
      illustrate: true,
      preview: {
        base: RP,
        variants: [
          { label: 'Amplitude 2', overrides: { amplitude: 2 } },
          { label: 'Amplitude 18', overrides: { amplitude: 18 } },
        ],
      },
    },
    'rasterPlane.sampleDetail': {
      title: 'Sample Detail',
      description: 'Sets how finely the height map is read. Higher values keep small details and take longer to draw.',
      illustrate: false,
    },
    'rasterPlane.mapBlur': {
      title: 'Map Blur',
      description: 'Softens the height map before it is drawn. Higher values round off sharp steps and small bumps. At 0 nothing is blurred.',
      illustrate: false,
    },
    'rasterPlane.invert': {
      title: 'Invert',
      description: 'Flips the height map, so bright areas become low and dark areas become high.',
      illustrate: false,
    },
    'rasterPlane.gamma': {
      title: 'Gamma',
      description: 'Bends the mid heights. Values above 1 push them down, values below 1 lift them. At 1 the heights are unchanged.',
      illustrate: false,
    },
    'rasterPlane.contrast': {
      title: 'Contrast',
      description: 'Widens or narrows the gap between high and low ground. Positive values steepen the relief. Negative values flatten it toward the middle height.',
      illustrate: false,
    },
    'rasterPlane.rows': {
      title: 'Rows',
      description: 'Sets how many lines or mesh rows are drawn. Higher values draw them closer together. Relief Lines and Deformed Mesh only.',
      illustrate: false,
    },
    'rasterPlane.columns': {
      title: 'Columns',
      description: 'Sets how many mesh columns are drawn. In Topography it sets how many contour levels are drawn. Deformed Mesh and Topography only.',
      illustrate: false,
    },
    'rasterPlane.horizontalLineAngle': {
      title: 'Line Angle',
      description: 'Turns the whole relief and its lines around the center, in degrees, like a turntable. The lines stay parallel to the relief edges. Relief Lines only.',
      illustrate: true,
      preview: {
        base: RP,
        variants: [
          { label: 'Angle 0°', overrides: { horizontalLineAngle: 0 } },
          { label: 'Angle 45°', overrides: { horizontalLineAngle: 45 } },
        ],
      },
    },
    'rasterPlane.horizontalLinesAsPlanes': {
      title: 'Lines as Planes',
      description: 'Turns each line into a vertical sheet that drops to the floor, like a paper cut-out slice. Relief Lines only.',
      illustrate: true,
      preview: {
        base: { ...RP, rows: 14, planeWidth: 40, seeThrough: false },
        variants: [
          { label: 'Lines', overrides: { horizontalLinesAsPlanes: false } },
          { label: 'Planes', overrides: { horizontalLinesAsPlanes: true } },
        ],
      },
    },
    'rasterPlane.baseHeight': {
      title: 'Base Height',
      description: 'Adds a minimum height to every plane, as a multiple of Amplitude. Flat areas then still show a sheet. Only for Lines as Planes.',
      illustrate: false,
    },
    'rasterPlane.planeWidth': {
      title: 'Plane Width',
      description: 'Sets how thick each plane is, as a percent of the gap between lines. At 100% the planes touch and form a solid block. Lower values leave gaps. Only for Lines as Planes.',
      illustrate: true,
      preview: {
        base: { ...RP, rows: 14, horizontalLinesAsPlanes: true, seeThrough: false },
        variants: [
          { label: 'Width 25%', overrides: { planeWidth: 25 } },
          { label: 'Width 100%', overrides: { planeWidth: 100 } },
        ],
      },
    },
    'rasterPlane.seeThrough': {
      title: 'See-Through',
      description: 'Off hides the parts of the surface behind nearer ridges. On shows them as dashed lines. Plain Relief Lines, without planes, instead draw every row in full.',
      illustrate: false,
    },
    'rasterPlane.topographyAngle': {
      title: 'Topo Angle',
      description: 'Turns the whole relief and its contour lines around the center, in degrees, like a turntable. Topography only.',
      illustrate: false,
    },
    'rasterPlane.contourSmoothing': {
      title: 'Curve Smoothing',
      description: 'Rounds the lines into smooth curves. Higher values give softer curves. It applies in Topography, or in other modes when Curves is on.',
      illustrate: false,
    },
    'rasterPlane.barRows': {
      title: 'Bar Rows',
      description: 'Sets how many rows of bars the grid has. Higher values give thinner bars and finer detail. Bars only.',
      illustrate: false,
    },
    'rasterPlane.barColumns': {
      title: 'Bar Columns',
      description: 'Sets how many columns of bars the grid has. Higher values give thinner bars and finer detail. Bars only.',
      illustrate: false,
    },
    'rasterPlane.barGap': {
      title: 'Bar Gap',
      description: 'Sets the space between neighboring bars in millimeters. At 0 the bars touch. Bars only.',
      illustrate: false,
    },
    'rasterPlane.barHeightSteps': {
      title: 'Height Steps',
      description: 'Rounds bar heights to this many levels, so the bars rise in steps. At 0 or 1 each bar keeps its exact height. Bars only.',
      illustrate: true,
      preview: {
        base: BARS,
        variants: [
          { label: 'Steps 0', overrides: { barHeightSteps: 0 } },
          { label: 'Steps 3', overrides: { barHeightSteps: 3 } },
        ],
      },
    },
    'rasterPlane.showBarBase': {
      title: 'Base Outline',
      description: 'Draws the square outline of the floor under the bars. Bars only.',
      illustrate: false,
    },
    'rasterPlane.barSides': {
      title: 'Bar Sides',
      description: 'Sets how many sides each bar has. 4 gives square bars, 3 gives triangles and 6 gives hexagons. Bars only.',
      illustrate: true,
      preview: {
        base: BARS,
        variants: [
          { label: '4 sides', overrides: { barSides: 4 } },
          { label: '6 sides', overrides: { barSides: 6 } },
        ],
      },
    },
    'rasterPlane.barRotate': {
      title: 'Bar Rotate',
      description: 'Turns each bar around its own center, in degrees. Bars only.',
      illustrate: false,
    },
    'rasterPlane.barCornerRadius': {
      title: 'Corner Radius',
      description: 'Rounds the corners of each bar. At 0% the corners are sharp. Higher values round them more. Bars only.',
      illustrate: false,
    },
    'rasterPlane.projection': {
      title: 'Projection',
      description: 'Orthographic keeps parallel lines parallel with no foreshortening. Perspective makes far parts smaller than near parts.',
      illustrate: false,
    },
    'rasterPlane.cameraDistance': {
      title: 'Camera Distance',
      description: 'Sets how far the camera sits from the surface. Larger distances flatten the perspective. Smaller distances exaggerate it. Perspective only.',
      illustrate: false,
    },
    'rasterPlane.focalLength': {
      title: 'Perspective Strength',
      description: 'Sets the focal length of the camera. Lower values exaggerate the perspective. Higher values flatten it. Perspective only.',
      illustrate: false,
    },
    'rasterPlane.depthCue': {
      title: 'Depth Cue',
      description: 'Draws far lines with sparse dashes and near lines almost solid, to suggest depth.',
      illustrate: false,
    },
    'rasterPlane.depthCueStrength': {
      title: 'Depth Cue Strength',
      description: 'Sets how open the dashes of far lines are. 0 keeps them nearly solid. Higher values make far lines sparser.',
      illustrate: false,
    },
    'rasterPlane.depthBias': {
      title: 'Occlusion Bias',
      description: 'Lets rows show slightly through the row in front of them, in screen pixels. At 0 they are hidden exactly at the edge. Relief Lines only, with See-Through off or Lines as Planes on.',
      illustrate: false,
    },
    'rasterPlane.hatchEnable': {
      title: 'Lambert Hatching',
      description: 'Shades the top faces with parallel lines. Faces turned away from the light get denser lines. Deformed Mesh and Bars only.',
      illustrate: false,
    },
    'rasterPlane.lightAzimuth': {
      title: 'Light Azimuth',
      description: 'Sets the compass direction the light comes from, in degrees. It changes which faces are shaded. Needs Lambert Hatching on.',
      illustrate: false,
    },
    'rasterPlane.lightElevation': {
      title: 'Light Elevation',
      description: 'Sets how high the light sits, from 0° at the horizon to 90° overhead. Low light gives more shading. Needs Lambert Hatching on.',
      illustrate: false,
    },
    'rasterPlane.hatchAngle': {
      title: 'Hatch Angle',
      description: 'Sets the direction of the hatch lines, in degrees. Needs Lambert Hatching on.',
      illustrate: false,
    },
    'rasterPlane.hatchSpacing': {
      title: 'Hatch Spacing',
      description: 'Sets the distance between hatch lines. Smaller values give denser shading. Needs Lambert Hatching on.',
      illustrate: false,
    },
    'rasterPlane.crossHatch': {
      title: 'Cross-Hatch',
      description: 'Adds a second set of hatch lines across the first, which makes shaded areas darker. Needs Lambert Hatching on.',
      illustrate: false,
    },
    'rasterPlane.emphasizeOutline': { title: 'Emphasize Outline', description: NA, illustrate: false },
    'rasterPlane.outlineWeight': { title: 'Outline Weight', description: NA, illustrate: false },
    'rasterPlane.showCreases': { title: 'Show Creases', description: NA, illustrate: false },
    'rasterPlane.creaseAngle': { title: 'Crease Angle', description: NA, illustrate: false },
    'rasterPlane.hiddenLineMode': { title: 'Hidden Lines', description: 'Not used by Raster Plane. The See-Through setting controls hidden parts.', illustrate: false },
  });
})();
