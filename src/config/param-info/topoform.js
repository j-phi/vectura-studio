/**
 * Parameter info copy for "topoform". See common.js for the entry schema.
 * Keys are '<type>.<paramId>' (noise rack params: 'noise.<key>').
 */
(() => {
  const G = (typeof window !== 'undefined' ? window : globalThis);
  const Vectura = (G.Vectura = G.Vectura || {});
  // Simple scene: low-detail sphere, few contour lines, every optional effect off.
  const TOPO = {
    sourceMode: 'sphere', renderMode: 'contours', primitiveDetail: 12, primitiveScaleX: 30, primitiveScaleY: 30, primitiveScaleZ: 30, lineCount: 10, simplifyMesh: 0, planeRotate: 0, planeTilt: 0,
    contourVisibility: 'visibleOnly', contourSmoothing: 0, showOutline: true, projection: 'orthographic', sceneLighting: false,
    specularHighlight: false, depthCue: 'off', emphasizeOutline: false, showCreases: false, hiddenLineMode: 'backface', hatchEnable: false, crossHatch: false,
  };
  Object.assign((Vectura.PARAM_INFO = Vectura.PARAM_INFO || {}), {
    'topoform.preset': {
      title: 'Preset',
      description: 'Loads a saved set of Topoform values. Choose Custom to keep your own values.',
      illustrate: false,
    },
    'topoform.sourceMode': {
      title: 'Primitive',
      description: 'Picks the 3D shape to draw. STL Mesh uses a mesh file that you import instead.',
      illustrate: false,
    },
    'topoform.stlImport': {
      title: 'STL Mesh',
      description: 'Loads an STL mesh file to use as the shape. Only for the STL Mesh primitive.',
      illustrate: false,
    },
    'topoform.renderMode': {
      title: 'Render',
      description: 'Picks how the shape is drawn. Contours slices it into level lines. Wireframe draws the mesh edges. Triangle Mesh draws edges of the same mesh.',
      illustrate: true,
      preview: {
        base: { ...TOPO, primitiveDetail: 7 },
        variants: [
          { label: 'Contours', overrides: { renderMode: 'contours' } },
          { label: 'Wireframe', overrides: { renderMode: 'wireframe' } },
        ],
      },
    },
    'topoform.primitiveDetail': {
      title: 'Primitive Detail',
      description: 'Sets how many segments build the shape. Higher values give a smoother surface and more lines to plot. Slow when set very high.',
      illustrate: false,
    },
    'topoform.primitiveScaleX': {
      title: 'Scale X',
      description: 'Sets the width of the shape, in millimeters.',
      illustrate: false,
    },
    'topoform.primitiveScaleY': {
      title: 'Scale Y',
      description: 'Sets the height of the shape, in millimeters.',
      illustrate: false,
    },
    'topoform.primitiveScaleZ': {
      title: 'Scale Z',
      description: 'Sets the depth of the shape, in millimeters.',
      illustrate: false,
    },
    'topoform.simplifyMesh': {
      title: 'Simplify Mesh',
      description: 'Cuts the segment count of the shape, up to about two thirds at 1. The shape gets blockier and draws fewer lines.',
      illustrate: true,
      preview: {
        base: { ...TOPO, renderMode: 'wireframe', primitiveDetail: 10 },
        variants: [
          { label: 'Simplify 0', overrides: { simplifyMesh: 0 } },
          { label: 'Simplify 1', overrides: { simplifyMesh: 1 } },
        ],
      },
    },
    'topoform.lineCount': {
      title: 'Line Count',
      description: 'Sets how many level lines slice the shape. More lines show finer detail. Only for Contours.',
      illustrate: false,
    },
    'topoform.planeRotate': {
      title: 'Plane Rotate',
      description: 'Turns the shape around the vertical axis, in degrees, before it is sliced. The level lines and outline follow the new angle.',
      illustrate: false,
    },
    'topoform.planeTilt': {
      title: 'Plane Tilt',
      description: 'Tips the shape forward or back, in degrees, before it is sliced. The level lines cut the shape at a new angle. Only for Contours.',
      illustrate: true,
      preview: {
        base: { ...TOPO, sourceMode: 'torus', primitiveScaleX: 30, primitiveScaleY: 30, primitiveScaleZ: 30, lineCount: 8, primitiveDetail: 14 },
        variants: [
          { label: 'Tilt 0°', overrides: { planeTilt: 0 } },
          { label: 'Tilt 60°', overrides: { planeTilt: 60 } },
        ],
      },
    },
    'topoform.contourVisibility': {
      title: 'Visibility',
      description: 'Visible Only draws the lines on the front of the shape. See-Through also draws the back lines, dashed.',
      illustrate: true,
      preview: {
        base: { ...TOPO },
        variants: [
          { label: 'Visible Only', overrides: { contourVisibility: 'visibleOnly' } },
          { label: 'See-Through', overrides: { contourVisibility: 'fullContour' } },
        ],
      },
    },
    'topoform.contourSmoothing': {
      title: 'Contour Smoothing',
      description: 'Rounds each level line into a smooth curve with fewer points. At 0 the lines keep the sharp mesh steps.',
      illustrate: false,
    },
    'topoform.showOutline': {
      title: 'Silhouette',
      description: 'Draws a line around the edge of the shape, where the front surface turns away from the camera.',
      illustrate: false,
    },
    'topoform.projection': {
      title: 'Projection',
      description: 'Orthographic keeps parallel lines parallel. Perspective makes far parts smaller, like a camera lens.',
      illustrate: true,
      preview: {
        base: { ...TOPO, sourceMode: 'cube', primitiveScaleX: 20, primitiveScaleY: 20, primitiveScaleZ: 20, renderMode: 'wireframe', primitiveDetail: 4, cameraDistance: 40, focalLength: 100 },
        variants: [
          { label: 'Orthographic', overrides: { projection: 'orthographic' } },
          { label: 'Perspective', overrides: { projection: 'perspective' } },
        ],
      },
    },
    'topoform.cameraDistance': {
      title: 'Camera Distance',
      description: 'Sets how far the camera is from the shape. A closer camera gives stronger perspective. Only for Perspective projection.',
      illustrate: false,
    },
    'topoform.focalLength': {
      title: 'Perspective Strength',
      description: 'Sets the lens length. Low values exaggerate perspective like a wide-angle lens; high values flatten it. Only for Perspective projection.',
      illustrate: false,
    },
    'topoform.sceneLighting': {
      title: 'Scene Lighting',
      description: 'Turns on the light effects: Lambert hatching and depth cue. Specular Highlight works with or without it.',
      illustrate: false,
    },
    'topoform.depthCue': {
      title: 'Depth Cue',
      description: 'Dash by depth draws near lines as tight dashes and far lines as open dashes. Off keeps solid lines. Needs Scene Lighting.',
      illustrate: false,
    },
    'topoform.depthCueStrength': {
      title: 'Depth Cue Strength',
      description: 'Sets how open the dashes of far lines get. At 0 the lines stay almost solid. Only when Depth Cue is on.',
      illustrate: false,
    },
    'topoform.emphasizeOutline': {
      title: 'Emphasize Outline',
      description: 'Draws the silhouette (and crease) lines heavier than the other lines.',
      illustrate: false,
    },
    'topoform.outlineWeight': {
      title: 'Outline Weight',
      description: 'Sets how much heavier the outline and crease lines are, as a multiple of the normal line weight. Only when Emphasize Outline is on.',
      illustrate: false,
    },
    'topoform.showCreases': {
      title: 'Show Creases',
      description: 'Draws a line along each sharp edge of the shape, such as the corners of a cube. Smooth surfaces get none.',
      illustrate: true,
      preview: {
        base: { ...TOPO, sourceMode: 'cube', primitiveScaleX: 20, primitiveScaleY: 20, primitiveScaleZ: 20, primitiveDetail: 4, lineCount: 2, creaseAngle: 35 },
        variants: [
          { label: 'Creases off', overrides: { showCreases: false } },
          { label: 'Creases on', overrides: { showCreases: true } },
        ],
      },
    },
    'topoform.creaseAngle': {
      title: 'Crease Angle',
      description: 'Sets how sharp an edge must be to get a crease line, in degrees. Low values mark gentle bends too. Only when Show Creases is on.',
      illustrate: false,
    },
    'topoform.hiddenLineMode': {
      title: 'Hidden Lines',
      description: 'Back-face only hides lines on the far side. Remove hidden also hides lines behind nearer surfaces. Dash hidden draws those as dashes.',
      illustrate: false,
    },
    'topoform.depthBias': {
      title: 'Occlusion Bias',
      description: 'Sets how far behind a surface a line must sit before it is hidden. Raise it if lines on the surface vanish; lower it to hide more. Not used in Back-face mode.',
      illustrate: false,
    },
    'topoform.hatchEnable': {
      title: 'Lambert Hatching',
      description: 'Fills the front faces with hatch lines. Faces turned away from the light get tighter lines, so the shape looks shaded. Needs Scene Lighting.',
      illustrate: true,
      preview: {
        base: { ...TOPO, sourceMode: 'cube', primitiveScaleX: 20, primitiveScaleY: 20, primitiveScaleZ: 20, primitiveDetail: 4, lineCount: 2, sceneLighting: true, hatchSpacing: 4, lightAzimuth: 135, lightElevation: 45, hatchAngle: 45 },
        variants: [
          { label: 'Hatching off', overrides: { hatchEnable: false } },
          { label: 'Hatching on', overrides: { hatchEnable: true } },
        ],
      },
    },
    'topoform.specularHighlight': {
      title: 'Specular Highlight',
      description: 'Adds a small dot where a shiny surface would mirror the light toward you. The dot moves with the light position.',
      illustrate: true,
      preview: {
        base: { ...TOPO, specularSize: 100 },
        variants: [
          { label: 'Highlight off', overrides: { specularHighlight: false } },
          { label: 'Highlight on', overrides: { specularHighlight: true } },
        ],
      },
    },
    'topoform.specularSize': {
      title: 'Highlight Size',
      description: 'Sets the size of the highlight dot, as a share of the shape size. At 0 no dot is drawn. Only when Specular Highlight is on.',
      illustrate: false,
    },
    'topoform.lightDirection': {
      title: 'Light Position',
      description: 'Sets where the light comes from by dragging a dot. It moves the highlight dot and changes which faces get dense hatching.',
      illustrate: false,
    },
    'topoform.lightAzimuth': {
      title: 'Light Azimuth',
      description: 'Turns the light around the view, in degrees. It sets which side of the shape is lit and where the highlight dot sits.',
      illustrate: false,
    },
    'topoform.lightElevation': {
      title: 'Light Elevation',
      description: 'Sets how high the light is, in degrees. At 0 it grazes the shape from the side; at 90 it shines straight from the camera.',
      illustrate: false,
    },
    'topoform.hatchAngle': {
      title: 'Hatch Angle',
      description: 'Sets the direction of the hatch lines, in degrees. Only when Lambert Hatching is on.',
      illustrate: false,
    },
    'topoform.hatchSpacing': {
      title: 'Hatch Spacing',
      description: 'Sets the base gap between hatch lines, in millimeters. Faces facing the light use a wider gap, up to 2.5 times this.',
      illustrate: false,
    },
    'topoform.crossHatch': {
      title: 'Cross-Hatch',
      description: 'Adds a second set of hatch lines, at a right angle, on the darkest faces. Only when Lambert Hatching is on.',
      illustrate: false,
    },
    'topoform.ringFamily': {
      title: 'Ring Family',
      description: 'Picks which set of rings to draw. Around the tube (u) and Around the loop (v) give one set each. Both draws the two sets as a woven grid. Only for Ring Lines.',
      illustrate: false,
    },
    'topoform.ringStride': {
      title: 'Ring Stride',
      description: 'Draws every Nth ring and skips the rest. 1 draws all rings. Only for Ring Lines.',
      illustrate: false,
    },
    'topoform.modifiers': {
      title: 'Modifier Stack',
      description: 'Deforms the mesh before it is drawn. Add Noise Displace, Lobes, Twist, Bend, Taper or Transform. They run from top to bottom, so the order matters. Use the arrows to reorder, the switch to turn one off and the bin to remove it. Noise Displace pushes the surface along its normals with the Displace Noise stack.',
      illustrate: false,
    },
  });
})();
