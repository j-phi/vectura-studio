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
      description: 'Switches the generator for the active layer. Changing this resets that layer parameters to defaults.',
    },
    'global.seed': {
      title: 'Seed',
      description: 'Controls the random sequence used to generate the layer. Same seed equals the same output.',
    },
    'global.posX': {
      title: 'Pos X',
      description: 'Shifts the layer horizontally in millimeters.',
      illustrate: false,
    },
    'global.posY': {
      title: 'Pos Y',
      description: 'Shifts the layer vertically in millimeters.',
    },
    'global.scaleX': {
      title: 'Scale X',
      description: 'Scales the layer horizontally around the center.',
    },
    'global.scaleY': {
      title: 'Scale Y',
      description: 'Scales the layer vertically around the center.',
    },
    'global.rotation': {
      title: 'Rotation',
      description: 'Rotates the active layer around its center in degrees.',
    },
    'global.paperSize': {
      title: 'Paper Size',
      description: 'Sets the paper dimensions used for bounds, centering, and export.',
    },
    'global.defaultPaper': {
      title: 'Default Paper',
      description: 'The paper new documents start on: a paper type (or the plain theme colour) and its colour. Change the paper of the open document in the Pen / Paper tab; "Apply to this document" copies the default onto it. Paper is a preview only: SVG export never includes it.',
    },
    'global.margin': {
      title: 'Margin',
      description: 'Keeps a safety border around the drawing area in millimeters.',
    },
    'global.truncate': {
      title: 'Crop Art to Margins',
      description: 'Clips strokes to stay inside the margin boundary.',
    },
    'global.cropExports': {
      title: 'Crop Exports to Margin',
      description: 'Physically clips paths at the margin boundary during SVG export (recommended for plotters).',
    },
    'global.removeHiddenGeometry': {
      title: 'Remove Hidden Geometry',
      description: 'Exports only the visible geometry by trimming masked or frame-hidden segments instead of preserving hidden source paths.',
    },
    'global.outsideOpacity': {
      title: 'Outside Opacity',
      description: 'Opacity for strokes drawn outside the margin when truncation is disabled.',
    },
    'global.marginLineVisible': {
      title: 'Margin Outline',
      description: 'Shows a non-exported margin boundary on the canvas.',
    },
    'global.marginLineWeight': {
      title: 'Margin Line Weight',
      description: 'Line weight for the on-canvas margin guide (mm).',
    },
    'global.marginLineColor': {
      title: 'Margin Line Color',
      description: 'Stroke color for the on-canvas margin guide.',
    },
    'global.marginLineDotting': {
      title: 'Margin Line Dotting',
      description: 'Dash length for the margin guide. Set to 0 for a solid line.',
    },
    'global.selectionOutline': {
      title: 'Selection Outline',
      description: 'Toggles the selection silhouette around chosen lines.',
    },
    'global.selectionOutlineColor': {
      title: 'Selection Outline Color',
      description: 'Sets the color used for the selection silhouette.',
    },
    'global.selectionOutlineWidth': {
      title: 'Selection Outline Width',
      description: 'Controls the thickness of the selection silhouette.',
    },
    'global.cookiePreferences': {
      title: 'Cookie Preferences',
      description: 'Stores UI preferences in a browser cookie so they persist between visits.',
    },
    'global.speedDown': {
      title: 'Draw Speed',
      description: 'Used for time estimation when the pen is down.',
    },
    'global.speedUp': {
      title: 'Travel Speed',
      description: 'Used for time estimation when the pen is up.',
    },
    'global.precision': {
      title: 'Export Precision',
      description: 'Decimal precision for SVG coordinates. Higher values increase file size.',
    },
    'global.stroke': {
      title: 'Default Stroke',
      description: 'Sets the base line width for all layers in millimeters.',
    },
    'global.plotterOptimize': {
      title: 'Plotter Optimization',
      description: 'Enable overlap removal and set a tolerance in millimeters for deduplicating same-pen paths.',
    },
    'common.smoothing': {
      title: 'Smoothing',
      description: 'How much the curve rounds THROUGH bends rather than tracking them. It bends the line by moving the Bézier handles — it never moves the points the algorithm generated, so nothing is lost and it is fully reversible. 0 fits the shape faithfully, keeping genuine corners crisp; higher values dissolve fine detail and sampling noise first, so the curve flows through it.',
    },
    'common.curves': {
      title: 'Curves',
      description: 'Fits true Bézier curves to the line instead of drawing it as straight segments. The curve passes through the generated points, and the same curve is what the canvas shows and what the plotter gets — so the preview and the SVG can never disagree. Real corners stay sharp; use Smoothing to round them.',
    },
    'common.simplify': {
      title: 'Simplify',
      description: 'Reduces point (and anchor) density while keeping the overall form. Higher values simplify more. With Curves on it never strips the curve — the Bézier handles ARE the compact form, so it thins them rather than flattening them back to a polyline.',
    },
    // Shared help for the View → Rotate X/Y/Z sliders on every 3D algorithm
    // (spiralizer, topoform, polyhedron, raster plane). Axis naming follows
    // the industry standard (Photoshop/After Effects/Blender): X tips, Y
    // turns, Z spins — matching the amber/violet/cyan rings of the on-canvas
    // rotation gizmo.
    'view3d.rotateX': {
      title: 'Rotate X',
      description: 'Tilts the object toward or away from you, rotating about the horizontal axis (also called pitch). Drag the amber ring on the on-canvas gizmo, or drag its center pad up/down.',
    },
    'view3d.rotateY': {
      title: 'Rotate Y',
      description: 'Turns the object left or right, rotating about the vertical axis (also called yaw). Drag the violet ring on the on-canvas gizmo, or drag its center pad sideways.',
    },
    'view3d.rotateZ': {
      title: 'Rotate Z',
      description: 'Spins the object flat within the canvas, rotating about the axis pointing at you (also called roll). Drag the cyan outer ring on the on-canvas gizmo.',
    },
  });
})();
