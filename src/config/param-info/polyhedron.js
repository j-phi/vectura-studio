/**
 * Parameter info copy for "polyhedron". See common.js for the entry schema.
 * Keys are '<type>.<paramId>' (noise rack params: 'noise.<key>').
 */
(() => {
  const G = (typeof window !== 'undefined' ? window : globalThis);
  const Vectura = (G.Vectura = G.Vectura || {});
  // Tiny scene (plain edges, no bands or vertex circles) so previews stay fast and only the tested param differs.
  const B = {
    solidType: 'cube', radius: 34, depth: 60, sideCount: 5, surfaceMode: 'front', faceOpacityMode: 'seeThrough',
    showFaces: true, faceBands: 0, showEdges: true, edgeStyle: 'line', showVertices: false,
    bulge: 0, extrude: 0, explode: 0, expand: 100, shard: 0, twist: 0,
    rotate: -30, tilt: 30, roll: 0, projection: 'orthographic',
    depthCue: 'off', emphasizeOutline: false, showCreases: false, hiddenLineMode: 'backface', hatchEnable: false,
  };
  const E = (title, description, extra = {}) => ({ title, description, illustrate: false, ...extra });
  Object.assign((Vectura.PARAM_INFO = Vectura.PARAM_INFO || {}), {
    'polyhedron.preset': E('Preset', 'Loads a saved set of Polyhedron values. Choose Custom to keep your own values.'),
    'polyhedron.solidType': E('Solid', 'Picks the shape to draw. Some shapes show extra controls, such as Sides, Frequency or Depth. STL Mesh uses a file you load.', {
      illustrate: true,
      preview: { base: B, variants: [
        { label: 'Cube', overrides: { solidType: 'cube' } },
        { label: 'Icosahedron', overrides: { solidType: 'icosahedron' } },
      ] },
    }),
    'polyhedron.stlImport': E('STL Mesh', 'Loads an STL file to use as the solid. The Radius slider scales the mesh. Only when Solid is STL Mesh.'),
    'polyhedron.sideCount': E('Sides', 'Sets how many sides the base polygon has. Only for flat, prism, pyramid, cone and star solids.'),
    'polyhedron.frequency': E('Frequency', 'Sets how finely the surface is divided. Higher values give more, smaller faces and a rounder ball. Geodesic and Goldberg only.'),
    'polyhedron.radius': E('Radius', 'Sets the size of the solid in millimeters, measured from the center.'),
    'polyhedron.depth': E('Depth', 'Sets the length of the solid along its axis, in millimeters. Only for prism, cone and star solids.'),
    'polyhedron.taper': E('Taper', 'Sets the size of the top as a percent of the base. 100 gives straight sides. Low values pull the top in toward a point. Frustum and Cupola only.', {
      illustrate: true,
      preview: { base: { ...B, solidType: 'frustum', sideCount: 6, depth: 50, radius: 30 }, variants: [
        { label: 'Taper 100', overrides: { taper: 100 } },
        { label: 'Taper 30', overrides: { taper: 30 } },
      ] },
    }),
    'polyhedron.starRatio': E('Star Inset', 'Sets how deep the notches between the star points are, as a percent of the radius. Low values give sharp points. Star Prism only.', {
      illustrate: true,
      preview: { base: { ...B, solidType: 'starPrism', sideCount: 5, depth: 10, radius: 34, tilt: 8, rotate: 0, showFaces: false }, variants: [
        { label: 'Inset 20', overrides: { starRatio: 20 } },
        { label: 'Inset 70', overrides: { starRatio: 70 } },
      ] },
    }),
    'polyhedron.surfaceMode': E('Faces', 'Front draws only the faces that turn toward you. All also includes faces on the far side.'),
    'polyhedron.faceOpacityMode': E('Hidden Faces', 'Sets how far-side faces look when Faces is All. Dashed draws them as dashes. Pruned leaves them out.'),
    'polyhedron.showFaces': E('Face Bands', 'Draws the outline of each face, plus the inner bands set by Band Count. Off hides the faces.'),
    'polyhedron.faceBands': E('Band Count', 'Sets how many shrinking rings are drawn inside each face. At 0 there are no inner rings. Only when Face Bands is on.'),
    'polyhedron.showEdges': E('Edges', 'Draws the edges where faces meet. Off leaves only the face outlines and bands.'),
    'polyhedron.edgeStyle': E('Edge Style', 'Line draws solid edges. Dash draws dashed edges. Only when Edges is on.'),
    'polyhedron.edgeSpacing': E('Dash Spacing', 'Sets the size of the dashes and gaps on edges. Higher values give longer dashes. Only for Dash edges.'),
    'polyhedron.showVertices': E('Vertices', 'Draws a small circle at each corner of the solid.'),
    'polyhedron.vertexOcclusionMode': E('Point Fill', 'Outline Only draws the circles over the other lines. Hide Interior cuts away the lines that pass through each circle. Only when Vertices is on.'),
    'polyhedron.vertexSize': E('Vertex Size', 'Sets the radius of the vertex circles in millimeters. Only when Vertices is on.'),
    'polyhedron.vertexRings': E('Vertex Rings', 'Sets how many circles are drawn inside each other at every vertex. Only when Vertices is on.'),
    'polyhedron.bulge': E('Bulge', 'Lifts the inner bands of each face out (positive) or pushes them in (negative), in millimeters. It needs Face Bands on and a Band Count above 0.', {
      illustrate: true,
      preview: { base: { ...B, faceBands: 3, radius: 30, tilt: 40, rotate: -35 }, variants: [
        { label: 'Bulge 0', overrides: { bulge: 0 } },
        { label: 'Bulge 20', overrides: { bulge: 20 } },
      ] },
    }),
    'polyhedron.extrude': E('Extrude', 'Pushes each face out along its own direction, in millimeters. The faces separate and leave gaps between them.'),
    'polyhedron.explode': E('Explode', 'Pushes each face away from the center of the solid, in millimeters. At 0 the faces stay joined.', {
      illustrate: true,
      preview: { base: { ...B, radius: 26 }, variants: [
        { label: 'Explode 0', overrides: { explode: 0 } },
        { label: 'Explode 20', overrides: { explode: 20 } },
      ] },
    }),
    'polyhedron.expand': E('Expand', 'Scales the whole solid in percent. At 100 it keeps the size set by Radius.'),
    'polyhedron.shard': E('Shard', 'Moves the corners of each face by random amounts, which breaks the solid into jagged faces. At 0 the faces stay clean.', {
      illustrate: true,
      preview: { base: { ...B, radius: 30 }, variants: [
        { label: 'Shard 0', overrides: { shard: 0 } },
        { label: 'Shard 70', overrides: { shard: 70 } },
      ] },
    }),
    'polyhedron.twist': E('Twist', 'Twists the solid around its length. Parts farther from the middle turn more. Negative values twist the other way.', {
      illustrate: true,
      preview: { base: { ...B, solidType: 'prism', sideCount: 4, depth: 60, radius: 20, tilt: 60, rotate: -20 }, variants: [
        { label: 'Twist 0', overrides: { twist: 0 } },
        { label: 'Twist 90', overrides: { twist: 90 } },
      ] },
    }),
    'polyhedron.projection': E('Projection', 'Orthographic keeps parallel edges parallel. Perspective makes far parts smaller, like a camera lens.', {
      illustrate: true,
      preview: { base: { ...B, radius: 24, cameraDistance: 0, focalLength: 110 }, variants: [
        { label: 'Orthographic', overrides: { projection: 'orthographic' } },
        { label: 'Perspective', overrides: { projection: 'perspective' } },
      ] },
    }),
    'polyhedron.cameraDistance': E('Camera Distance', 'Sets how far the camera sits from the solid. Closer cameras exaggerate the perspective. Perspective only.'),
    'polyhedron.focalLength': E('Perspective Strength', 'Sets the lens strength. Lower values act like a wide-angle lens and exaggerate depth. Perspective only.'),
    'polyhedron.depthCue': E('Depth Cue', 'Dash by depth draws far lines with sparse dashes and near lines almost solid, to suggest depth. Off draws normal lines.'),
    'polyhedron.depthCueStrength': E('Depth Cue Strength', 'Sets how open the dashes of far lines are. At 0 they stay nearly solid. Higher values make far lines sparser. Only when Depth Cue is on.'),
    'polyhedron.emphasizeOutline': E('Emphasize Outline', 'Draws the outer edge of the solid as a bolder line.'),
    'polyhedron.outlineWeight': E('Outline Weight', 'Sets how bold the outline and crease lines are. Higher values draw them thicker. Only when Emphasize Outline is on.'),
    'polyhedron.showCreases': E('Show Creases', 'Draws bolder lines on edges where two faces meet at a sharp angle. Crease Angle sets how sharp.'),
    'polyhedron.creaseAngle': E('Crease Angle', 'Sets the smallest angle between two faces that counts as a crease, in degrees. Lower values mark more edges. Only when Show Creases is on.'),
    'polyhedron.hiddenLineMode': E('Hidden Lines', 'Back-face only hides edges whose faces turn away. Remove hidden cuts edges blocked by nearer faces, and Dash hidden dashes them. Edges only, with Extrude, Explode and Shard at 0.'),
    'polyhedron.depthBias': E('Occlusion Bias', 'Sets how far in front a face must be to hide a line. Higher values keep more lines visible. Only when Hidden Lines is not Back-face only and Edges is on.'),
    'polyhedron.hatchEnable': E('Lambert Hatching', 'Fills the visible faces with hatch lines. Faces that turn away from the light get denser lines.'),
    'polyhedron.lightAzimuth': E('Light Azimuth', 'Sets the compass direction the light comes from on the screen, in degrees. It changes which faces get denser hatching. Only when Lambert Hatching is on.'),
    'polyhedron.lightElevation': E('Light Elevation', 'Sets how far the light points toward you. At 0 it skims the screen. At 90 it shines straight at the solid. Only when Lambert Hatching is on.'),
    'polyhedron.hatchAngle': E('Hatch Angle', 'Sets the direction of the hatch lines, in degrees. Only when Lambert Hatching is on.'),
    'polyhedron.hatchSpacing': E('Hatch Spacing', 'Sets the distance between hatch lines. Smaller values give denser shading. Only when Lambert Hatching is on.'),
    'polyhedron.crossHatch': E('Cross-Hatch', 'Adds a second set of hatch lines across the first on the darker faces. Only when Lambert Hatching is on.'),
  });
})();
