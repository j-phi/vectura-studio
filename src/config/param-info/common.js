/**
 * Parameter info copy: shared and global keys ("global.*", "common.*", "view3d.*").
 *
 * ENTRY SCHEMA (every file in src/config/param-info/ uses it). One file per
 * algorithm type (exact layer type name); 'noise.js' holds shared Noise Rack
 * params; this file holds shared keys. Each file merges into
 * window.Vectura.PARAM_INFO, which src/ui/modals/info-modals.js exposes as
 * Modals.InfoModals.INFO.
 *
 *   '<type>.<paramId>': {
 *     title: string,                 // required
 *     description: string,           // required, short (one or two sentences)
 *     illustrate: true | false,      // required for new copy. false = text only.
 *                                    // true = before/after pair in tooltip + modal.
 *                                    // Missing = legacy behaviour (modal pair, 140-char teaser).
 *     preview?: {
 *       type?: string,               // render this algorithm instead of the owner
 *                                    // (Noise Rack params: e.g. 'wavetable')
 *       base?: { ...params },        // params pinned for BOTH renders (simplify the scene)
 *       noiseOverrides?: { ... },    // fields merged into noises[0] of the preview layer
 *       variants?: [ { label, overrides: { ...params } }, ... ]  // 2 or 3 renders;
 *                                    // overrides may include 'noiseOverrides' too
 *     },                             // no variants = auto LOW/HIGH (20%/80% of range)
 *     body?: string | (ui) => string,// custom modal HTML
 *     hidePreview?: boolean,         // legacy: hide the modal illustration
 *   }
 *
 * The info button for a control appears when its key resolves in this table.
 * Key resolution (Vectura.UI.resolveInfoKey): def.infoKey, else '<type>.<id|key>'.
 * Check coverage with: npm run param-info:coverage -- --algo <type>
 */
(() => {
  const G = (typeof window !== 'undefined' ? window : globalThis);
  const Vectura = (G.Vectura = G.Vectura || {});
  Object.assign((Vectura.PARAM_INFO = Vectura.PARAM_INFO || {}), {
    'global.algorithm': {
      title: 'Algorithm',
      description: 'Switches the generator used by the active layer. This resets the layer settings to the defaults of the new algorithm.',
      illustrate: false,
    },
    'global.seed': {
      title: 'Seed',
      description: 'Sets the random pattern the layer uses. The same seed gives the same result every time.',
      illustrate: false,
    },
    'global.posX': {
      title: 'Pos X',
      description: 'Shifts the layer horizontally in millimeters.',
      illustrate: false,
    },
    'global.posY': {
      title: 'Pos Y',
      description: 'Shifts the layer vertically in millimeters.',
      illustrate: false,
    },
    'global.scaleX': {
      title: 'Scale X',
      description: 'Stretches or shrinks the layer horizontally around its center. 1 keeps the original width.',
      illustrate: false,
    },
    'global.scaleY': {
      title: 'Scale Y',
      description: 'Stretches or shrinks the layer vertically around its center. 1 keeps the original height.',
      illustrate: false,
    },
    'global.rotation': {
      title: 'Rotation',
      description: 'Turns the active layer around its center, in degrees.',
      illustrate: false,
    },
    'global.paperSize': {
      title: 'Paper Size',
      description: 'Sets the paper size. The drawing area, centering and SVG export all use it.',
      illustrate: false,
    },
    'global.defaultPaper': {
      title: 'Default Paper',
      description: 'Sets the paper type and color that new documents start with. Paper is a preview only, and SVG export never includes it.',
      illustrate: false,
    },
    'global.margin': {
      title: 'Margin',
      description: 'Sets a blank border around the drawing area, in millimeters. Art can be cropped at this border.',
      illustrate: false,
    },
    'global.truncate': {
      title: 'Crop Art to Margins',
      description: 'Hides the parts of strokes that fall outside the margin on the canvas.',
      illustrate: false,
    },
    'global.cropExports': {
      title: 'Crop Exports to Margin',
      description: 'Cuts paths at the margin when you export an SVG, so the plotter never draws outside it. Recommended for plotters.',
      illustrate: false,
    },
    'global.removeHiddenGeometry': {
      title: 'Remove Hidden Geometry',
      description: 'Exports only the visible lines. It trims segments hidden by masks or frames instead of keeping the hidden source paths.',
      illustrate: false,
    },
    'global.outsideOpacity': {
      title: 'Outside Opacity',
      description: 'Sets how faint strokes outside the margin look on the canvas when Crop Art to Margins is off.',
      illustrate: false,
    },
    'global.marginLineVisible': {
      title: 'Margin Outline',
      description: 'Shows the margin as a guide line on the canvas. The guide is never exported.',
      illustrate: false,
    },
    'global.marginLineWeight': {
      title: 'Margin Line Weight',
      description: 'Sets the thickness of the margin guide line, in millimeters.',
      illustrate: false,
    },
    'global.marginLineColor': {
      title: 'Margin Line Color',
      description: 'Sets the color of the margin guide line.',
      illustrate: false,
    },
    'global.marginLineDotting': {
      title: 'Margin Line Dotting',
      description: 'Sets the dash length of the margin guide. At 0 the guide is a solid line.',
      illustrate: false,
    },
    'global.selectionOutline': {
      title: 'Selection Outline',
      description: 'Shows an outline around the lines you select, so they stand out on the canvas.',
      illustrate: false,
    },
    'global.selectionOutlineColor': {
      title: 'Selection Outline Color',
      description: 'Sets the color of the selection outline.',
      illustrate: false,
    },
    'global.selectionOutlineWidth': {
      title: 'Selection Outline Width',
      description: 'Sets the thickness of the selection outline.',
      illustrate: false,
    },
    'global.cookiePreferences': {
      title: 'Cookie Preferences',
      description: 'Lets the app save your interface choices in a browser cookie, so they stay the same on your next visit.',
      illustrate: false,
    },
    'global.speedDown': {
      title: 'Draw Speed',
      description: 'Sets the pen speed that the time estimate uses while the pen is drawing. It does not change the SVG.',
      illustrate: false,
    },
    'global.speedUp': {
      title: 'Travel Speed',
      description: 'Sets the pen speed that the time estimate uses while the pen is lifted and travelling. It does not change the SVG.',
      illustrate: false,
    },
    'global.precision': {
      title: 'Export Precision',
      description: 'Sets how many decimal places SVG coordinates keep. Higher values add detail but make the file larger.',
      illustrate: false,
    },
    'global.stroke': {
      title: 'Default Stroke',
      description: 'Sets the base line width for all layers, in millimeters.',
      illustrate: false,
    },
    'global.plotterOptimize': {
      title: 'Plotter Optimization',
      description: 'Removes overlapping paths of the same pen. The tolerance, in millimeters, sets how close two paths must be to count as the same.',
      illustrate: false,
    },
    'common.smoothing': {
      title: 'Smoothing',
      description: 'Rounds the curve through bends by moving its Bézier handles. It never moves the generated points, so you can undo it fully. At 0 the curve follows the shape closely.',
      illustrate: false,
    },
    'common.curves': {
      title: 'Curves',
      description: 'Fits Bézier curves through the generated points instead of drawing straight segments. The canvas and the SVG show the same curve. Real corners stay sharp.',
      illustrate: false,
    },
    'common.simplify': {
      title: 'Simplify',
      description: 'Removes points and anchors while keeping the overall shape. Higher values remove more. With Curves on, it thins the Bézier anchors and keeps the curve.',
      illustrate: false,
    },
    // Shared help for the View → Rotate X/Y/Z sliders on every 3D algorithm
    // (spiralizer, topoform, polyhedron, raster plane). Axis naming follows
    // the industry standard (Photoshop/After Effects/Blender): X tips, Y
    // turns, Z spins — matching the amber/violet/cyan rings of the on-canvas
    // rotation gizmo.
    'view3d.rotateX': {
      title: 'Rotate X',
      description: 'Tips the object toward or away from you around the horizontal axis. Drag the amber ring on the canvas gizmo, or drag its center pad up or down.',
      illustrate: false,
    },
    'view3d.rotateY': {
      title: 'Rotate Y',
      description: 'Turns the object left or right around the vertical axis. Drag the violet ring on the canvas gizmo, or drag its center pad sideways.',
      illustrate: false,
    },
    'view3d.rotateZ': {
      title: 'Rotate Z',
      description: 'Spins the object flat on the canvas, around the axis that points at you. Drag the cyan outer ring on the canvas gizmo.',
      illustrate: false,
    },
  });
})();
