/**
 * Vectura controls registry (Phase 2 extraction from src/ui/ui.js:2212-3759).
 *
 * Exposes window.Vectura.UI.CONTROL_DEFS — the per-algorithm control schema
 * dispatched by buildControls() (algo-config-panel in the Phase 2+ tree).
 *
 * Extraction is byte-identical to the original literal. The IIFE prelude
 * mirrors the option-array definitions from legacy ui.js (preset libraries
 * and PETAL_PROFILE_OPTIONS) so the registry stays self-contained — the
 * compile gate at tests/unit/controls-registry-compile.test.js asserts no
 * closure-captured helper escaped notice.
 *
 * Function calls inside CONTROL_DEFS go through window.Vectura.FillPanel
 * (already global) — no other captured helpers.
 */
(() => {
  const {
    petalis: PETALIS_PRESET_LIBRARY = [],
    terrain: TERRAIN_PRESET_LIBRARY = [],
    harmonograph: HARMONOGRAPH_PRESET_LIBRARY = [],
    pendula: PENDULA_PRESET_LIBRARY = [],
  } = (window.Vectura && window.Vectura.PresetLibraries) || {};

  const PETALIS_PRESET_OPTIONS = [
    { value: 'custom', label: 'Custom' },
    ...(Array.isArray(PETALIS_PRESET_LIBRARY)
      ? PETALIS_PRESET_LIBRARY.map((preset) => ({ value: preset.id, label: preset.name }))
      : []),
  ];

  const TERRAIN_PRESET_OPTIONS = [
    { value: 'custom', label: 'Custom' },
    ...(Array.isArray(TERRAIN_PRESET_LIBRARY)
      ? TERRAIN_PRESET_LIBRARY.map((preset) => ({ value: preset.id, label: preset.name }))
      : []),
  ];

  const HARMONOGRAPH_PRESET_OPTIONS = [
    { value: 'custom', label: 'Custom' },
    ...(Array.isArray(HARMONOGRAPH_PRESET_LIBRARY)
      ? HARMONOGRAPH_PRESET_LIBRARY.map((preset) => ({ value: preset.id, label: preset.name }))
      : []),
  ];

  const PENDULA_PRESET_OPTIONS = [
    { value: 'custom', label: 'Custom' },
    ...(Array.isArray(PENDULA_PRESET_LIBRARY)
      ? PENDULA_PRESET_LIBRARY.map((preset) => ({ value: preset.id, label: preset.name }))
      : []),
  ];

  const POLYHEDRON_SIDE_COUNT_SOLIDS = ['flatPolygon', 'prism', 'antiprism', 'bipyramid', 'cone', 'frustum', 'cupola', 'starPrism'];
  const POLYHEDRON_DEPTH_SOLIDS = ['prism', 'antiprism', 'bipyramid', 'cone', 'frustum', 'cupola', 'starPrism'];
  const POLYHEDRON_FREQUENCY_SOLIDS = ['geodesic', 'goldberg'];
  const POLYHEDRON_TAPER_SOLIDS = ['frustum', 'cupola'];
  const POLYHEDRON_STAR_RATIO_SOLIDS = ['starPrism'];
  const polyhedronUsesSideCount = (p = {}) => POLYHEDRON_SIDE_COUNT_SOLIDS.includes(p.solidType);
  const polyhedronUsesDepth = (p = {}) => POLYHEDRON_DEPTH_SOLIDS.includes(p.solidType);
  const polyhedronUsesFrequency = (p = {}) => POLYHEDRON_FREQUENCY_SOLIDS.includes(p.solidType);
  const polyhedronUsesTaper = (p = {}) => POLYHEDRON_TAPER_SOLIDS.includes(p.solidType);
  const polyhedronUsesStarRatio = (p = {}) => POLYHEDRON_STAR_RATIO_SOLIDS.includes(p.solidType);

  const PETAL_PROFILE_OPTIONS = [
    { value: 'oval', label: 'Oval' },
    { value: 'teardrop', label: 'Teardrop' },
    { value: 'lanceolate', label: 'Lanceolate' },
    { value: 'heart', label: 'Heart' },
    { value: 'spoon', label: 'Spoon' },
    { value: 'rounded', label: 'Rounded' },
    { value: 'notched', label: 'Notched' },
    { value: 'spatulate', label: 'Spatulate' },
    { value: 'marquise', label: 'Marquise' },
    { value: 'dagger', label: 'Dagger' },
  ];

  // Shared "Shading & Lines" block appended to every 3D-capable algorithm
  // (spiralizer, polyhedron, topoform, rasterPlane). Drives the four
  // cross-cutting geometry3d.js enhancements: depth-cue dash (#2), silhouette /
  // crease line-weight emphasis (#3), hidden-line removal (#4), Lambert hatching
  // (#5).
  //
  // Capability-driven factory (R-CC): a flat array cannot show a control on one
  // algo and hide it on another. `buildShadingControls(caps)` injects per-algo /
  // per-mode capability predicates ANDed with each control's own self-toggle so
  // that inapplicable controls are HIDDEN where the generator does not wire them.
  // Single source of truth preserved: one factory, four call sites.
  //
  // Each capability flag is a function of `p` (so per-mode algos like rasterPlane
  // can vary by `p.mode`). Defaults to `() => true` (full block, today's behavior).
  //   - allowOutline  → emphasizeOutline / outlineWeight
  //   - allowCrease   → showCreases / creaseAngle
  //   - hiddenLineModes → hiddenLineMode (face-derivable visibility)
  //   - allowDepthBias → depthBias (occlusion bias; defaults to hiddenLineModes
  //     but can be suppressed independently — e.g. spiralizer wires hidden-line
  //     dash/backface but has no occlusion-bias surface).
  //   - allowHatch    → hatchEnable + light/hatchAngle/hatchSpacing/crossHatch
  //   - depthCue / depthCueStrength are ALWAYS present (work on every algo).
  // The section header is ALWAYS emitted (R-CONSIST rule a).
  const TRUE = () => true;
  const buildShadingControls = (caps = {}, options = {}) => {
    const {
      allowOutline = TRUE,
      allowCrease = TRUE,
      hiddenLineModes = TRUE,
      allowHatch = TRUE,
      allowDepthBias = hiddenLineModes,
      // Self-activation predicate for Occlusion Bias. Defaults to "a non-backface
      // Hidden Lines mode is selected" (the face-derived algos). rasterPlane drives
      // its occlusion off the See-Through toggle, not hiddenLineMode, so it supplies
      // its own predicate here.
      depthBiasSelf = (p) => (p.hiddenLineMode || 'backface') !== 'backface',
    } = caps;
    // Topoform opt-in: a master "Scene Lighting" toggle (default OFF) that gates
    // the LIGHTING group (Lambert hatch + depth cue). When the flag is absent
    // (every other 3D algo) the block stays byte-equivalent — `litGate` returns
    // the original gate untouched and no Scene Lighting control is inserted.
    const { sceneLightingMaster = false } = options;
    const lit = (p) => p.sceneLighting === true;
    const litGate = (self) => {
      if (!sceneLightingMaster) return self;
      if (!self) return lit;
      return (p) => lit(p) && !!self(p);
    };
    // Light DIRECTION (azimuth/elevation) positions BOTH the Lambert hatching and
    // the specular highlight, so on Topoform it stays visible whenever Specular
    // Highlight is on — even with Scene Lighting (hatching) off.
    const litDirGate = (self) => {
      if (!sceneLightingMaster) return self;
      const base = litGate(self);
      return (p) => base(p) || p.specularHighlight === true;
    };
    // Compose a capability predicate with a control's own activation predicate
    // via logical AND. When the capability is the always-true default this
    // returns the original self-toggle (or omits showIf entirely), so the full
    // block stays byte-equivalent for polyhedron / topoform.
    const gate = (cap, self) => {
      if (cap === TRUE) return self; // unconditional capability → keep self-toggle as-is
      if (!self) return (p) => !!cap(p);
      return (p) => !!cap(p) && !!self(p);
    };
    return [
      { type: 'section', label: 'Shading & Lines', collapsed: true },
      ...(sceneLightingMaster ? [{ id: 'sceneLighting', label: 'Scene Lighting', type: 'checkbox' }] : []),
      {
        id: 'depthCue',
        label: 'Depth Cue',
        type: 'select',
        options: [
          { value: 'off', label: 'Off' },
          { value: 'dash', label: 'Dash by depth' },
        ],
        ...(sceneLightingMaster ? { showIf: lit } : {}),
      },
      { id: 'depthCueStrength', label: 'Depth Cue Strength', type: 'range', min: 0, max: 100, step: 1, showIf: litGate((p) => (p.depthCue || 'off') !== 'off'), livePreview: true },
      { id: 'emphasizeOutline', label: 'Emphasize Outline', type: 'checkbox', showIf: gate(allowOutline, null) },
      { id: 'outlineWeight', label: 'Outline Weight', type: 'range', min: 1, max: 4, step: 0.1, showIf: gate(allowOutline, (p) => p.emphasizeOutline === true), livePreview: true },
      { id: 'showCreases', label: 'Show Creases', type: 'checkbox', showIf: gate(allowCrease, null) },
      { id: 'creaseAngle', label: 'Crease Angle', type: 'range', min: 10, max: 80, step: 1, displayUnit: '°', showIf: gate(allowCrease, (p) => p.showCreases === true), livePreview: true },
      {
        id: 'hiddenLineMode',
        label: 'Hidden Lines',
        type: 'select',
        options: [
          { value: 'backface', label: 'Back-face only' },
          { value: 'remove', label: 'Remove hidden' },
          { value: 'dash', label: 'Dash hidden' },
        ],
        showIf: gate(hiddenLineModes, null),
      },
      { id: 'depthBias', label: 'Occlusion Bias', type: 'range', min: 0, max: 3, step: 0.1, showIf: gate(allowDepthBias, depthBiasSelf), livePreview: true },
      { id: 'hatchEnable', label: 'Lambert Hatching', type: 'checkbox', showIf: litGate(gate(allowHatch, null)) },
      // Specular Highlight (Topoform only): a light-positioned mirror dot. Its
      // light direction is shared with Lambert hatching, so the Light Position pad
      // + Azimuth/Elevation surface whenever EITHER hatching or the highlight is on.
      ...(sceneLightingMaster ? [
        { id: 'specularHighlight', label: 'Specular Highlight', type: 'checkbox' },
        { id: 'specularSize', label: 'Highlight Size', type: 'range', min: 0, max: 100, step: 1, showIf: (p) => p.specularHighlight === true, livePreview: true },
        { id: 'lightDirection', label: 'Light Position', type: 'lightPad', azParam: 'lightAzimuth', elParam: 'lightElevation', azDefault: 135, elDefault: 45, showIf: litDirGate(gate(allowHatch, (p) => p.hatchEnable === true)) },
      ] : []),
      // UX7: Light Azimuth is a compass heading (0–360 wrap), so the circular
      // angle dial matches the mental model better than a linear slider.
      { id: 'lightAzimuth', label: 'Light Azimuth', type: 'angle', min: 0, max: 360, step: 1, displayUnit: '°', showIf: litDirGate(gate(allowHatch, (p) => p.hatchEnable === true)), livePreview: true },
      { id: 'lightElevation', label: 'Light Elevation', type: 'range', min: 0, max: 90, step: 1, displayUnit: '°', showIf: litDirGate(gate(allowHatch, (p) => p.hatchEnable === true)), livePreview: true },
      { id: 'hatchAngle', label: 'Hatch Angle', type: 'angle', min: 0, max: 180, step: 1, displayUnit: '°', showIf: litGate(gate(allowHatch, (p) => p.hatchEnable === true)), livePreview: true },
      { id: 'hatchSpacing', label: 'Hatch Spacing', type: 'range', min: 2, max: 20, step: 0.5, showIf: litGate(gate(allowHatch, (p) => p.hatchEnable === true)), livePreview: true },
      { id: 'crossHatch', label: 'Cross-Hatch', type: 'checkbox', showIf: litGate(gate(allowHatch, (p) => p.hatchEnable === true)) },
    ];
  };

  // Per-algo capability predicates (WU2). Only SHOW a shading control where the
  // generator actually wires it (verified against the algorithm sources):
  //   - spiralizer: line/dot geometry, NO closed faces. Keeps depthCue + outline +
  //     hiddenLineMode (silhouette rings + backface/dash ARE wired); hides
  //     hatch / crease / depthBias (no surface).
  //   - rasterPlane: per-mode. Only depthCue + hatch are actually wired by the
  //     generator. hatch wired in mesh & bars (pushFaceHatch) → gated there.
  //     hiddenLineMode is DEAD (raster-plane.js never reads p.hiddenLineMode;
  //     the real toggle is the existing seeThrough control) → hidden in all modes.
  //     depthBias self-toggles on that dead hiddenLineMode → unreachable → hidden.
  //     crease never meaningful on a height grid; outline NOT yet wired → hidden.
  const IMG_FACE_MODES = ['mesh', 'bars'];
  const imgFaceCapable = (p = {}) => IMG_FACE_MODES.includes(p.mode || 'lines');
  const SHADING_CAPS = {
    polyhedron: {},
    topoform: {},
    terrain: {
      // Terrain's "Hidden-Line Removal" checkbox is the master occlusion toggle in
      // free-3d (drives the floating-horizon sweep); the "Hidden Lines" select then
      // chooses Remove vs Dash for the occluded spans (the terrain .map below trims
      // the shared select to those two — "backface" is meaningless on an open
      // heightfield). "Occlusion Bias" is the silhouette tolerance. depthCue /
      // outline / crease / hatch all apply to the heightfield surface quads.
      hiddenLineModes: (p = {}) => p.occlusion !== false,
      allowDepthBias: (p = {}) => p.occlusion !== false,
    },
    spiralizer: {
      // KEEP: depthCue, depthCueStrength, emphasizeOutline, outlineWeight,
      // hiddenLineMode. HIDE: showCreases, creaseAngle, hatchEnable, light*,
      // hatch*, crossHatch, depthBias (line/dot geometry, no closed faces; the
      // silhouette rings + hidden-line backface/dash are wired, occlusion bias is not).
      allowHatch: () => false,
      allowCrease: () => false,
      hiddenLineModes: () => true,
      allowDepthBias: () => false,
      allowOutline: () => true,
    },
    rasterPlane: {
      allowHatch: imgFaceCapable,
      allowCrease: () => false,
      // hiddenLineMode is dead on rasterPlane: raster-plane.js never reads
      // p.hiddenLineMode (the real visibility toggle is the existing seeThrough
      // control), so showing it is a dead, misleading, duplicative control.
      hiddenLineModes: () => false,
      // Occlusion Bias IS wired for Lines: it is the floating-horizon tolerance
      // buildLines reads to decide how tightly nearer ridges hide farther ones.
      // That pass runs whenever there is something to occlude — See-Through OFF
      // (hidden spans removed), and Lines as Planes with See-Through ON (hidden
      // spans dashed). Plain wires + See-Through ON is the one no-occlusion
      // render, so the bias is genuinely dead there. Keyed on See-Through (not
      // the dead hiddenLineMode) per the deferred generator-wiring note.
      allowDepthBias: (p = {}) => (p.mode || 'lines') === 'lines',
      depthBiasSelf: (p = {}) => p.seeThrough === false || !!p.horizontalLinesAsPlanes,
      allowOutline: () => false,
    },
  };

  const CONTROL_DEFS = {
    expanded: [],
    svgDistort: [
      { type: 'svgImportButton' },
      {
        id: 'showOutlines',
        label: 'Show Outlines',
        type: 'checkbox',
      },
      ...(window.Vectura.FillPanel?.buildFillControlDefs({
        fillTypeOptions: window.Vectura.FillPanel.FILL_TYPE_OPTIONS,
        typeParam: 'fillMode',
        densityParam: 'fillDensity',
        angleParam: 'fillAngle',
        amplitudeParam: 'fillAmplitude',
        paddingParam: 'fillPadding',
        dotSizeParam: 'fillDotSize',
        shiftXParam: 'fillShiftX',
        shiftYParam: 'fillShiftY',
        showIfBase: (p) => (p.importedGroups || []).some((g) => g.isClosed),
        descKeyPrefix: 'fill',
      }) || []),
      {
        id: 'autoFit',
        label: 'Auto Fit to Canvas',
        type: 'checkbox',
      },
      {
        id: 'noiseTarget',
        label: 'Apply Noise To',
        type: 'select',
        options: [
          { value: 'all', label: 'All Paths' },
          { value: 'outlines', label: 'Outlines Only' },
          { value: 'fills', label: 'Fills Only' },
        ],
        showIf: (p) => (p.noises || []).some((n) => n.enabled !== false),
      },
      { type: 'noiseList' },
    ],
    pattern: [
      {
        id: 'patternFilter',
        label: 'Filter',
        type: 'select',
        options: [
          { value: 'all', label: 'All Patterns' },
          { value: 'lines', label: 'Lines Only' },
          { value: 'fills', label: 'Patterns with Fills' }
        ],
      },
      { type: 'patternSelect' },
      { type: 'patternDesignerInline' },
      { id: 'scale', label: 'Scale', type: 'range', min: 0.1, max: 10, step: 0.1 },
      { id: 'originX', label: 'X Origin Offset', type: 'range', min: -500, max: 500, step: 1 },
      { id: 'originY', label: 'Y Origin Offset', type: 'range', min: -500, max: 500, step: 1 },
      {
        id: 'tileMethod',
        label: 'Tile Method',
        type: 'select',
        options: [
          { value: 'off', label: 'Off (single tile)' },
          { value: 'grid', label: 'Grid' },
          { value: 'brick', label: 'Brick (Offset)' },
          { value: 'hexagonal', label: 'Hexagonal' }
        ]
      },
      { id: 'tileSpacingX', inlineGroup: 'pair-tileSpacingX-1', label: 'Tile Spacing X', type: 'range', min: -100, max: 500, step: 1 },
      { id: 'tileSpacingY', inlineGroup: 'pair-tileSpacingX-1', label: 'Tile Spacing Y', type: 'range', min: -100, max: 500, step: 1 },
      { id: 'removeSeams', label: 'Remove seams at join', type: 'checkbox', showIf: (p) => p.tileMethod !== 'off' },
      { id: 'curves', label: 'Curves', type: 'checkbox' },
      { id: 'tileEdgeCurves', label: 'Curves at tile edges', type: 'checkbox', showIf: (p) => !!p.curves },
      { type: 'patternSubPens' },
    ],
    flowfield: [
      {
        id: 'flowMode',
        label: 'Flow Mode',
        type: 'select',
        options: [
          { value: 'angle', label: 'Angle' },
          { value: 'curl', label: 'Curl' },
        ],
        infoKey: 'flowfield.flowMode',
      },
      { type: 'noiseList' },
      { type: 'section', label: 'Base flow' },
      { type: 'sectionHint', text: 'Underlying flow; noise layers add on top' },
      {
        id: 'baseFlow',
        label: 'Type',
        type: 'select',
        options: [
          { value: 'drift', label: 'Drift' },
          { value: 'waves', label: 'Waves' },
          { value: 'swirl', label: 'Swirl' },
          { value: 'none', label: 'None' },
        ],
        infoKey: 'flowfield.baseFlow',
      },
      {
        id: 'baseFlowScale',
        label: 'Scale',
        type: 'range',
        min: 0.25,
        max: 4,
        step: 0.05,
        showIf: (p) => (p.baseFlow || 'none') !== 'none' && (p.baseFlow || 'none') !== 'swirl',
        infoKey: 'flowfield.baseFlowScale',
      },
      {
        id: 'baseFlowWeight',
        label: 'Weight',
        type: 'range',
        min: 0,
        max: 2,
        step: 0.05,
        showIf: (p) => (p.baseFlow || 'none') !== 'none',
        infoKey: 'flowfield.baseFlowWeight',
      },
      { type: 'section', label: 'Flow' },
      {
        id: 'density',
        label: 'Density',
        type: 'range',
        min: 200,
        max: 12000,
        step: 100,
        confirmAbove: 6000,
        confirmMessage: 'High density can be slow. Continue?',
        randomMax: 1500,
        infoKey: 'flowfield.density',
      },
      { id: 'stepLen', label: 'Step Length', type: 'range', min: 0.5, max: 30, step: 0.5, infoKey: 'flowfield.stepLen' },
      {
        id: 'maxSteps',
        label: 'Max Steps',
        type: 'range',
        min: 20,
        max: 2000,
        step: 10,
        confirmAbove: 1000,
        confirmMessage: 'Large step counts can be slow. Continue?',
        randomMax: 250,
        infoKey: 'flowfield.maxSteps',
      },
      { id: 'force', label: 'Flow Force', type: 'range', min: 0.1, max: 6.0, step: 0.1, infoKey: 'flowfield.force' },
      {
        id: 'angleOffset',
        label: 'Angle Offset',
        type: 'angle',
        min: 0,
        max: 360,
        step: 1,
        displayUnit: '°',
        infoKey: 'flowfield.angleOffset',
      },
      { id: 'chaos', label: 'Chaos', type: 'range', min: 0, max: 3.0, step: 0.05, infoKey: 'flowfield.chaos' },
      // Randomize caps: traces shorter than minSteps/minLength are discarded, so the full slider range blanked 37% of runs (F7).
      { id: 'minSteps', label: 'Minimum Steps', type: 'range', min: 2, max: 200, step: 2, randomMax: 30, infoKey: 'flowfield.minSteps' },
      { id: 'minLength', label: 'Minimum Length', type: 'range', min: 0, max: 200, step: 2, randomMax: 40, infoKey: 'flowfield.minLength' },
    ],
    lissajous: [
      { id: 'freqX', inlineGroup: 'pair-freqX-2', label: 'Freq X', type: 'range', min: 0.5, max: 12, step: 0.1, infoKey: 'lissajous.freqX' },
      { id: 'freqY', inlineGroup: 'pair-freqX-2', label: 'Freq Y', type: 'range', min: 0.5, max: 12, step: 0.1, infoKey: 'lissajous.freqY' },
      { id: 'damping', label: 'Damping', type: 'range', min: 0, max: 0.01, step: 0.0001, infoKey: 'lissajous.damping' },
      { id: 'phase', label: 'Phase', type: 'range', min: 0, max: 6.28, step: 0.1, infoKey: 'lissajous.phase' },
      { id: 'resolution', label: 'Resolution', type: 'range', min: 50, max: 800, step: 10, infoKey: 'lissajous.resolution' },
      { id: 'scale', label: 'Scale', type: 'range', min: 0.2, max: 1.2, step: 0.05, infoKey: 'lissajous.scale' },
      { id: 'truncateStart', inlineGroup: 'pair-truncateStart-3', label: 'Truncate Start', type: 'range', min: 0, max: 100, step: 1, infoKey: 'lissajous.truncateStart' },
      { id: 'truncateEnd', inlineGroup: 'pair-truncateStart-3', label: 'Truncate End', type: 'range', min: 0, max: 100, step: 1, infoKey: 'lissajous.truncateEnd' },
      { id: 'closeLines', label: 'Close Lines', type: 'checkbox', infoKey: 'lissajous.closeLines' },
    ],
    harmonograph: [
      { type: 'section', label: 'Presets' },
      {
        id: 'preset',
        label: 'Preset',
        type: 'select',
        options: HARMONOGRAPH_PRESET_OPTIONS,
        infoKey: 'harmonograph.preset',
      },
      { type: 'section', label: 'Render' },
      {
        id: 'renderMode',
        label: 'Render Mode',
        type: 'select',
        options: [
          { value: 'line', label: 'Line' },
          { value: 'dashed', label: 'Dashed Line' },
          { value: 'points', label: 'Point Field' },
          { value: 'segments', label: 'Segments' },
        ],
        infoKey: 'harmonograph.renderMode',
      },
      { id: 'samples', label: 'Samples', type: 'range', min: 400, max: 12000, step: 100, infoKey: 'harmonograph.samples' },
      { id: 'duration', label: 'Duration (s)', type: 'range', min: 5, max: 600, step: 1, infoKey: 'harmonograph.duration' },
      { id: 'scale', label: 'Scale', type: 'range', min: 0.2, max: 1.5, step: 0.05, infoKey: 'harmonograph.scale' },
      {
        id: 'paperRotation',
        label: 'Paper Rotation (Hz)',
        type: 'range',
        min: -1,
        max: 1,
        step: 0.01,
        infoKey: 'harmonograph.paperRotation',
      },
      {
        id: 'widthMultiplier',
        label: 'Line Thickness',
        type: 'range',
        min: 1,
        max: 6,
        step: 1,
        // Thickened copies multiply path (and dash) counts; 6 froze the app for up to 25 s (F4).
        randomMax: 3,
        infoKey: 'harmonograph.widthMultiplier',
      },
      {
        id: 'thickeningMode',
        label: 'Thickening Mode',
        type: 'select',
        options: [
          { value: 'parallel', label: 'Parallel' },
          { value: 'sinusoidal', label: 'Sinusoidal' },
        ],
        infoKey: 'harmonograph.thickeningMode',
        showIf: (p) => (p.widthMultiplier ?? 1) > 1,
      },
      {
        id: 'loopDrift',
        label: 'Anti-Loop Drift',
        type: 'range',
        min: 0,
        max: 0.08,
        step: 0.0005,
        infoKey: 'harmonograph.loopDrift',
      },
      {
        id: 'settleThreshold',
        label: 'Settle Cutoff',
        type: 'range',
        min: 0,
        max: 40,
        step: 0.5,
        displayUnit: 'mm',
        infoKey: 'harmonograph.settleThreshold',
      },
      {
        id: 'dashLength',
        label: 'Dash Length (mm)',
        type: 'range',
        min: 0.5,
        max: 20,
        step: 0.5,
        infoKey: 'harmonograph.dashLength',
        showIf: (p) => p.renderMode === 'dashed',
      },
      {
        id: 'dashGap',
        label: 'Dash Gap (mm)',
        type: 'range',
        min: 0,
        max: 20,
        step: 0.5,
        infoKey: 'harmonograph.dashGap',
        showIf: (p) => p.renderMode === 'dashed',
      },
      {
        id: 'pointStride',
        label: 'Point Stride',
        type: 'range',
        min: 1,
        max: 20,
        step: 1,
        infoKey: 'harmonograph.pointStride',
        showIf: (p) => p.renderMode === 'points',
      },
      {
        id: 'pointSize',
        label: 'Point Size (mm)',
        type: 'range',
        min: 0.1,
        max: 2,
        step: 0.1,
        infoKey: 'harmonograph.pointSize',
        showIf: (p) => p.renderMode === 'points',
      },
      {
        id: 'segmentStride',
        label: 'Segment Stride',
        type: 'range',
        min: 1,
        max: 20,
        step: 1,
        infoKey: 'harmonograph.segmentStride',
        showIf: (p) => p.renderMode === 'segments',
      },
      {
        id: 'segmentLength',
        label: 'Segment Length (mm)',
        type: 'range',
        min: 1,
        max: 20,
        step: 0.5,
        infoKey: 'harmonograph.segmentLength',
        showIf: (p) => p.renderMode === 'segments',
      },
      {
        id: 'gapSize',
        label: 'Gap Size',
        type: 'range',
        min: 0,
        max: 20,
        step: 0.5,
        displayUnit: 'mm',
        infoKey: 'harmonograph.gapSize',
        showIf: (p) => ['dashed', 'points', 'segments'].includes(p.renderMode),
      },
      {
        id: 'gapOffset',
        label: 'Gap Offset',
        type: 'range',
        min: 0,
        max: 20,
        step: 0.5,
        displayUnit: 'mm',
        infoKey: 'harmonograph.gapOffset',
        showIf: (p) => ['dashed', 'points', 'segments'].includes(p.renderMode),
      },
      {
        id: 'gapRandomness',
        label: 'Spacing Randomness',
        type: 'range',
        min: 0,
        max: 1,
        step: 0.05,
        infoKey: 'harmonograph.gapRandomness',
        showIf: (p) => ['dashed', 'points', 'segments'].includes(p.renderMode),
      },
      { type: 'pendulumList' },
      { type: 'harmonographPlotter' },
      { type: 'section', label: 'Pendulum Guides' },
      {
        id: 'showPendulumGuides',
        label: 'Show Guides',
        type: 'checkbox',
        infoKey: 'harmonograph.showPendulumGuides',
      },
      {
        id: 'pendulumGuideColor',
        label: 'Guide Color',
        type: 'colorModal',
        infoKey: 'harmonograph.pendulumGuideColor',
        showIf: (p) => Boolean(p.showPendulumGuides),
      },
      {
        id: 'pendulumGuideWidth',
        label: 'Guide Thickness (mm)',
        type: 'range',
        min: 0.05,
        max: 2,
        step: 0.05,
        displayUnit: 'mm',
        infoKey: 'harmonograph.pendulumGuideWidth',
        showIf: (p) => Boolean(p.showPendulumGuides),
      },
    ],
    petalis: [
      { type: 'section', label: 'Presets' },
      {
        id: 'preset',
        label: 'Preset',
        type: 'select',
        options: PETALIS_PRESET_OPTIONS,
        infoKey: 'petalis.preset',
      },
      { type: 'section', label: 'Petal Geometry' },
      {
        id: 'petalProfile',
        label: 'Petal Profile',
        type: 'petalProfileGallery',
        options: PETAL_PROFILE_OPTIONS,
        infoKey: 'petalis.petalProfile',
      },
      { id: 'petalScale', label: 'Petal Scale (mm)', type: 'range', min: 1, max: 80, step: 1, infoKey: 'petalis.petalScale' },
      { id: 'bloom', label: 'Bloom', type: 'range', min: 0, max: 100, step: 1, infoKey: 'petalis.bloom' },
      { id: 'petalAsymmetry', label: 'Petal Asymmetry', type: 'range', min: 0, max: 100, step: 1, infoKey: 'petalis.petalAsymmetry' },
      { id: 'petalCupping', label: 'Petal Cupping', type: 'range', min: 0, max: 100, step: 1, infoKey: 'petalis.petalCupping' },
      {
        id: 'petalWidthRatio',
        label: 'Width/Length Ratio',
        type: 'range',
        min: 0.01,
        max: 2,
        step: 0.01,
        infoKey: 'petalis.petalWidthRatio',
      },
      { id: 'petalLengthRatio', label: 'Length Ratio', type: 'range', min: 0.1, max: 5, step: 0.05, infoKey: 'petalis.petalLengthRatio' },
      { id: 'petalSizeRatio', label: 'Size Ratio', type: 'range', min: 0.01, max: 5, step: 0.05, infoKey: 'petalis.petalSizeRatio' },
      { id: 'leafSidePos', label: 'Side Position', type: 'range', min: 0.1, max: 0.9, step: 0.01, infoKey: 'petalis.leafSidePos' },
      { id: 'leafSideWidth', label: 'Side Width', type: 'range', min: 0.2, max: 2, step: 0.01, infoKey: 'petalis.leafSideWidth' },
      { id: 'petalSteps', label: 'Petal Resolution', type: 'range', min: 12, max: 80, step: 2, infoKey: 'petalis.petalSteps' },
      { id: 'layering', label: 'Layering', type: 'checkbox', infoKey: 'petalis.layering' },
      {
        id: 'anchorToCenter',
        label: 'Anchor to Center Ring',
        type: 'select',
        options: [
          { value: 'off', label: 'Off' },
          { value: 'central', label: 'Central Petals Only' },
          { value: 'all', label: 'All Petals' },
        ],
        infoKey: 'petalis.anchorToCenter',
      },
      {
        id: 'anchorRadiusRatio',
        label: 'Anchor Radius Ratio',
        type: 'range',
        min: 0.2,
        max: 3,
        step: 0.05,
        showIf: (p) => p.anchorToCenter && p.anchorToCenter !== 'off',
        infoKey: 'petalis.anchorRadiusRatio',
      },
      { id: 'tipSharpness', label: 'Tip Sharpness', type: 'range', min: 0, max: 1, step: 0.05, infoKey: 'petalis.tipSharpness' },
      { id: 'tipTwist', label: 'Tip Rotate', type: 'range', min: 0, max: 100, step: 1, infoKey: 'petalis.tipTwist' },
      { id: 'centerCurlBoost', label: 'Center Tip Rotate Boost', type: 'range', min: 0, max: 100, step: 1, infoKey: 'petalis.centerCurlBoost' },
      { id: 'tipCurl', label: 'Tip Rounding', type: 'range', min: 0, max: 1, step: 0.05, infoKey: 'petalis.tipCurl' },
      { id: 'baseFlare', label: 'Base Flare', type: 'range', min: 0, max: 5, step: 0.05, infoKey: 'petalis.baseFlare' },
      { id: 'basePinch', label: 'Base Pinch', type: 'range', min: 0, max: 5, step: 0.05, infoKey: 'petalis.basePinch' },
      { id: 'edgeWaveAmp', label: 'Edge Wave Amp', type: 'range', min: 0, max: 0.6, step: 0.01, infoKey: 'petalis.edgeWaveAmp' },
      { id: 'edgeWaveFreq', label: 'Edge Wave Freq', type: 'range', min: 0, max: 14, step: 0.5, infoKey: 'petalis.edgeWaveFreq' },
      { id: 'centerWaveBoost', label: 'Center Wave Boost', type: 'range', min: 0, max: 2, step: 0.05, infoKey: 'petalis.centerWaveBoost' },
      { type: 'section', label: 'Petal Modifiers' },
      { type: 'petalModifierList', label: 'Petal Modifiers' },
      { type: 'section', label: 'Distribution & Spiral' },
      {
        id: 'layoutMode',
        label: 'Layout',
        type: 'select',
        options: [
          { value: 'whorl', label: 'Whorl (clean rings)' },
          { value: 'spiral', label: 'Spiral (phyllotaxis)' },
        ],
        infoKey: 'petalis.layoutMode',
      },
      { id: 'count', label: 'Petal Count', type: 'range', min: 5, max: 800, step: 1, showIf: (p) => p.ringMode !== 'dual', infoKey: 'petalis.count' },
      {
        id: 'ringMode',
        label: 'Ring Mode',
        type: 'select',
        options: [
          { value: 'single', label: 'Single' },
          { value: 'dual', label: 'Dual' },
        ],
        infoKey: 'petalis.ringMode',
      },
      {
        id: 'innerCount',
        label: 'Inner Petal Count',
        type: 'range',
        min: 0,
        max: 400,
        step: 1,
        showIf: (p) => p.ringMode === 'dual',
        infoKey: 'petalis.innerCount',
      },
      {
        id: 'outerCount',
        label: 'Outer Petal Count',
        type: 'range',
        min: 1,
        max: 600,
        step: 1,
        showIf: (p) => p.ringMode === 'dual',
        infoKey: 'petalis.outerCount',
      },
      {
        id: 'ringSplit',
        // Whorl: how far successive rings spread (layer spacing). Spiral: the
        // inner/outer band split.
        label: 'Ring Spacing',
        type: 'range',
        min: 0.15,
        max: 0.85,
        step: 0.01,
        showIf: (p) => p.ringMode === 'dual',
        infoKey: 'petalis.ringSplit',
      },
      {
        id: 'innerOuterLock',
        label: 'Inner = Outer',
        type: 'checkbox',
        infoKey: 'petalis.innerOuterLock',
      },
      {
        id: 'profileTransitionPosition',
        label: 'Profile Transition Position (%)',
        type: 'range',
        min: 0,
        max: 100,
        step: 1,
        displayUnit: '%',
        infoKey: 'petalis.profileTransitionPosition',
      },
      {
        id: 'profileTransitionFeather',
        label: 'Profile Transition Feather (%)',
        type: 'range',
        min: 0,
        max: 100,
        step: 1,
        displayUnit: '%',
        infoKey: 'petalis.profileTransitionFeather',
      },
      {
        id: 'ringOffset',
        label: 'Ring Offset',
        type: 'angle',
        min: 0,
        max: 360,
        step: 1,
        displayUnit: '°',
        showIf: (p) => p.ringMode === 'dual',
        infoKey: 'petalis.ringOffset',
      },
      {
        id: 'spiralMode',
        label: 'Phyllotaxis Mode',
        type: 'select',
        options: [
          { value: 'golden', label: 'Golden Angle' },
          { value: 'custom', label: 'Custom Angle' },
        ],
        showIf: (p) => (p.layoutMode || 'whorl') === 'spiral',
        infoKey: 'petalis.spiralMode',
      },
      {
        id: 'customAngle',
        label: 'Custom Angle',
        type: 'angle',
        min: 0,
        max: 360,
        step: 1,
        displayUnit: '°',
        showIf: (p) => (p.layoutMode || 'whorl') === 'spiral' && p.spiralMode === 'custom',
        infoKey: 'petalis.customAngle',
      },
      { id: 'spiralTightness', label: 'Spiral Tightness', type: 'range', min: 0.5, max: 50, step: 0.1, showIf: (p) => (p.layoutMode || 'whorl') === 'spiral', infoKey: 'petalis.spiralTightness' },
      { id: 'radialGrowth', label: 'Radial Growth', type: 'range', min: 0.05, max: 20, step: 0.05, showIf: (p) => (p.layoutMode || 'whorl') === 'spiral', infoKey: 'petalis.radialGrowth' },
      { id: 'spiralStart', inlineGroup: 'pair-spiralStart-4', label: 'Spiral Start', type: 'range', min: 0, max: 1, step: 0.01, showIf: (p) => (p.layoutMode || 'whorl') === 'spiral', infoKey: 'petalis.spiralStart' },
      { id: 'spiralEnd', inlineGroup: 'pair-spiralStart-4', label: 'Spiral End', type: 'range', min: 0, max: 1, step: 0.01, showIf: (p) => (p.layoutMode || 'whorl') === 'spiral', infoKey: 'petalis.spiralEnd' },
      { type: 'section', label: 'Center Morphing' },
      { id: 'centerSizeMorph', label: 'Size Morph', type: 'range', min: -100, max: 100, step: 1, infoKey: 'petalis.centerSizeMorph' },
      { id: 'centerSizeCurve', label: 'Size Morph Curve', type: 'range', min: 0.5, max: 2.5, step: 0.05, infoKey: 'petalis.centerSizeCurve' },
      { id: 'centerShapeMorph', label: 'Shape Morph', type: 'range', min: 0, max: 1, step: 0.05, infoKey: 'petalis.centerShapeMorph' },
      {
        id: 'centerProfile',
        label: 'Center Profile',
        type: 'select',
        options: PETAL_PROFILE_OPTIONS,
        infoKey: 'petalis.centerProfile',
      },
      { id: 'budMode', label: 'Bud Mode', type: 'checkbox', infoKey: 'petalis.budMode' },
      { id: 'budRadius', label: 'Bud Radius', type: 'range', min: 0.05, max: 2, step: 0.01, showIf: (p) => p.budMode, infoKey: 'petalis.budRadius' },
      { id: 'budTightness', label: 'Bud Tightness', type: 'range', min: 0, max: 10, step: 0.1, showIf: (p) => p.budMode, infoKey: 'petalis.budTightness' },
      { type: 'section', label: 'Central Elements' },
      {
        id: 'centerType',
        label: 'Center Type',
        type: 'select',
        options: [
          { value: 'disk', label: 'Disk' },
          { value: 'dome', label: 'Dome' },
          { value: 'starburst', label: 'Starburst' },
          { value: 'dot', label: 'Dot Field' },
          { value: 'filament', label: 'Filament Cluster' },
        ],
        infoKey: 'petalis.centerType',
      },
      { id: 'centerRadius', label: 'Center Radius (mm)', type: 'range', min: 2, max: 40, step: 1, infoKey: 'petalis.centerRadius' },
      { id: 'centerDensity', label: 'Center Density', type: 'range', min: 4, max: 120, step: 1, infoKey: 'petalis.centerDensity' },
      { id: 'centerFalloff', label: 'Center Falloff', type: 'range', min: 0, max: 1, step: 0.05, infoKey: 'petalis.centerFalloff' },
      { id: 'centerRing', label: 'Secondary Ring', type: 'checkbox', infoKey: 'petalis.centerRing' },
      { id: 'centerRingRadius', label: 'Ring Radius (mm)', type: 'range', min: 3, max: 60, step: 1, showIf: (p) => p.centerRing, infoKey: 'petalis.centerRingRadius' },
      { id: 'centerRingDensity', label: 'Ring Density', type: 'range', min: 6, max: 120, step: 1, showIf: (p) => p.centerRing, infoKey: 'petalis.centerRingDensity' },
      { id: 'centerConnectors', label: 'Connect to Petals', type: 'checkbox', infoKey: 'petalis.centerConnectors' },
      { id: 'connectorCount', label: 'Connector Count', type: 'range', min: 4, max: 120, step: 1, showIf: (p) => p.centerConnectors, infoKey: 'petalis.connectorCount' },
      { id: 'connectorLength', label: 'Connector Length (mm)', type: 'range', min: 2, max: 40, step: 1, showIf: (p) => p.centerConnectors, infoKey: 'petalis.connectorLength' },
      { id: 'connectorJitter', label: 'Connector Jitter', type: 'range', min: 0, max: 1, step: 0.05, showIf: (p) => p.centerConnectors, infoKey: 'petalis.connectorJitter' },
      { type: 'modifierList', label: 'Center Modifiers' },
      { type: 'section', label: 'Randomness & Seed' },
      { id: 'countJitter', label: 'Count Jitter', type: 'range', min: 0, max: 0.5, step: 0.01, infoKey: 'petalis.countJitter' },
      { id: 'sizeJitter', label: 'Size Jitter', type: 'range', min: 0, max: 0.5, step: 0.01, infoKey: 'petalis.sizeJitter' },
      {
        id: 'rotationJitter',
        label: 'Rotation Jitter',
        type: 'angle',
        min: 0,
        max: 45,
        step: 1,
        displayUnit: '°',
        infoKey: 'petalis.rotationJitter',
      },
      {
        id: 'angularDrift',
        label: 'Angular Drift',
        type: 'angle',
        min: 0,
        max: 45,
        step: 1,
        displayUnit: '°',
        infoKey: 'petalis.angularDrift',
      },
      { id: 'driftStrength', label: 'Drift Strength', type: 'range', min: 0, max: 1, step: 0.05, infoKey: 'petalis.driftStrength' },
      { type: 'noiseList', source: 'petalisDrift', label: 'Drift Noise Rack' },
      { id: 'radiusScale', label: 'Radius Scale', type: 'range', min: -1, max: 1, step: 0.05, infoKey: 'petalis.radiusScale' },
      { id: 'radiusScaleCurve', label: 'Radius Scale Curve', type: 'range', min: 0.5, max: 2.5, step: 0.05, infoKey: 'petalis.radiusScaleCurve' },
    ],
    wavetable: [
      {
        id: 'lineStructure',
        label: 'Line Structure',
        type: 'select',
        options: [
          { value: 'horizontal', label: 'Horizontal' },
          { value: 'vertical', label: 'Vertical' },
          { value: 'horizontal-vertical', label: 'Horizontal & Vertical' },
          { value: 'isometric', label: 'Isometric' },
          { value: 'lattice', label: 'Lattice' },
        ],
        infoKey: 'wavetable.lineStructure',
      },
      {
        id: 'lines',
        label: 'Lines',
        type: 'range',
        min: 5,
        max: 500,
        step: 1,
        infoKey: 'wavetable.lines',
      },
      { id: 'gap', label: 'Line Gap', type: 'range', min: 0.5, max: 3.0, step: 0.1, infoKey: 'wavetable.gap' },
      { id: 'tilt', label: 'Row Shift', type: 'range', min: -12, max: 12, step: 1, infoKey: 'wavetable.tilt' },
      {
        id: 'lineOffset',
        label: 'Line Offset Angle',
        type: 'angle',
        min: 0,
        max: 360,
        step: 1,
        displayUnit: '°',
        infoKey: 'wavetable.lineOffset',
      },
      {
        id: 'continuity',
        label: 'Continuity',
        type: 'select',
        options: [
          { value: 'none', label: 'None' },
          { value: 'single', label: 'Single' },
          { value: 'double', label: 'Double' },
        ],
        infoKey: 'wavetable.continuity',
      },
      /* w2-gen-d: envelope pack */
      { type: 'section', label: 'Staircase' },
      { id: 'quantizeLevels', label: 'Quantize Levels', type: 'range', min: 0, max: 32, step: 1, livePreview: true },
      { id: 'quantizeSoftness', label: 'Step Softness', type: 'range', min: 0, max: 1, step: 0.05, showIf: (p) => (p.quantizeLevels || 0) >= 2, livePreview: true },
      { type: 'section', label: 'Spacing and Thickness' },
      {
        id: 'spacingLaw',
        label: 'Spacing Law',
        type: 'select',
        showIf: (p) => (p.lineStructure || 'horizontal') === 'horizontal',
        options: [
          { value: 'even', label: 'Even' },
          { value: 'easeIn', label: 'Tight at Top' },
          { value: 'easeOut', label: 'Tight at Bottom' },
          { value: 'center', label: 'Tight at Center' },
          { value: 'edges', label: 'Tight at Edges' },
        ],
      },
      { id: 'spacingAmount', label: 'Spacing Amount', type: 'range', min: 0, max: 1, step: 0.05, showIf: (p) => (p.lineStructure || 'horizontal') === 'horizontal' && (p.spacingLaw || 'even') !== 'even', livePreview: true },
      {
        id: 'thicknessLaw',
        label: 'Thickness Progression',
        type: 'select',
        showIf: (p) => (p.lineStructure || 'horizontal') === 'horizontal' && (p.continuity || 'none') === 'none',
        options: [
          { value: 'off', label: 'Off' },
          { value: 'grow', label: 'Thicker Toward Bottom' },
          { value: 'shrink', label: 'Thicker Toward Top' },
          { value: 'center', label: 'Thickest at Center' },
        ],
      },
      { id: 'thicknessPasses', label: 'Extra Passes', type: 'range', min: 0, max: 6, step: 1, showIf: (p) => (p.thicknessLaw || 'off') !== 'off' && (p.continuity || 'none') === 'none', livePreview: true },
      { id: 'thicknessGap', label: 'Pass Gap', type: 'range', min: 0.1, max: 2, step: 0.05, displayUnit: 'mm', showIf: (p) => (p.thicknessLaw || 'off') !== 'off' && (p.continuity || 'none') === 'none', livePreview: true },
      { id: 'jitter', label: 'Line Jitter', type: 'range', min: 0, max: 1, step: 0.05, showIf: (p) => (p.lineStructure || 'horizontal') === 'horizontal', livePreview: true },
      { type: 'section', label: 'Envelope' },
      {
        id: 'envelopeShape',
        label: 'Envelope Shape',
        type: 'select',
        options: [
          { value: 'off', label: 'Off' },
          { value: 'bump', label: 'Single Bump' },
          { value: 'notch', label: 'Calm Center' },
        ],
      },
      { id: 'envelopeWidth', label: 'Envelope Width', type: 'range', min: 5, max: 100, step: 1, displayUnit: '%', showIf: (p) => (p.envelopeShape || 'off') !== 'off', livePreview: true },
      { id: 'envelopeCenter', label: 'Envelope Center', type: 'range', min: -50, max: 50, step: 1, displayUnit: '%', showIf: (p) => (p.envelopeShape || 'off') !== 'off', livePreview: true },
      { id: 'envelopeLift', label: 'Bump Lift', type: 'range', min: -60, max: 60, step: 1, displayUnit: 'mm', showIf: (p) => p.envelopeShape === 'bump', livePreview: true },
      { type: 'section', label: 'Polar Fan' },
      {
        id: 'fanMode',
        label: 'Fan Mode',
        type: 'select',
        showIf: (p) => (p.lineStructure || 'horizontal') === 'horizontal',
        options: [
          { value: 'off', label: 'Off' },
          { value: 'polar', label: 'Polar Fan' },
        ],
      },
      { id: 'fanSweep', label: 'Fan Sweep', type: 'range', min: 20, max: 360, step: 1, displayUnit: '\u00b0', showIf: (p) => p.fanMode === 'polar' && (p.lineStructure || 'horizontal') === 'horizontal', livePreview: true },
      { id: 'fanInner', label: 'Inner Radius', type: 'range', min: 0, max: 80, step: 1, displayUnit: '%', showIf: (p) => p.fanMode === 'polar' && (p.lineStructure || 'horizontal') === 'horizontal', livePreview: true },
      { type: 'section', label: 'Dropout' },
      { id: 'dropoutRamp', label: 'Dropout Ramp', type: 'range', min: 0, max: 1, step: 0.05, showIf: (p) => (p.lineStructure || 'horizontal') === 'horizontal' && (p.continuity || 'none') === 'none', livePreview: true },
      {
        id: 'dropoutDirection',
        label: 'Dropout Gradient',
        type: 'select',
        showIf: (p) => (p.dropoutRamp || 0) > 0 && (p.lineStructure || 'horizontal') === 'horizontal' && (p.continuity || 'none') === 'none',
        options: [
          { value: 'down', label: 'Toward Bottom' },
          { value: 'up', label: 'Toward Top' },
          { value: 'right', label: 'Toward Right' },
          { value: 'left', label: 'Toward Left' },
        ],
      },
      { id: 'dropoutDash', label: 'Dash Length', type: 'range', min: 2, max: 40, step: 1, displayUnit: 'mm', showIf: (p) => (p.dropoutRamp || 0) > 0 && (p.lineStructure || 'horizontal') === 'horizontal' && (p.continuity || 'none') === 'none', livePreview: true },
      /* end w2-gen-d */
      { type: 'noiseList' },
      // layer-effects 4C: shared Falloff component, saved keys unchanged (edgeFade*, verticalFade*).
      { type: 'section', label: 'Edge Noise Dampening' },
      { type: 'falloffBlock', kind: 'edges', randomize: false, label: 'Edge falloff', infoKey: 'wavetable.edgeFade' },
      { type: 'section', label: 'Vertical Noise Dampening' },
      { type: 'falloffBlock', kind: 'vertical', randomize: false, label: 'Vertical falloff', infoKey: 'wavetable.verticalFade' },
      // Legacy defs stay (hidden) so Randomize keeps drawing the same keys in the same order.
      {
        id: 'edgeFadeMode',
        uiHidden: true,
        label: 'Edge Noise Dampening Mode',
        type: 'select',
        options: [
          { value: 'none', label: 'None' },
          { value: 'left', label: 'Left' },
          { value: 'right', label: 'Right' },
          { value: 'both', label: 'Both' },
        ],
        infoKey: 'wavetable.edgeFadeMode',
      },
      {
        id: 'edgeFade',
        uiHidden: true,
        label: 'Edge Noise Dampening Amount',
        type: 'range',
        min: 0,
        max: 100,
        step: 1,
        infoKey: 'wavetable.edgeFade',
      },
      {
        id: 'edgeFadeThreshold',
        uiHidden: true,
        label: 'Edge Noise Dampening Threshold',
        type: 'range',
        min: 0,
        max: 100,
        step: 1,
        infoKey: 'wavetable.edgeFadeThreshold',
      },
      {
        id: 'edgeFadeFeather',
        uiHidden: true,
        label: 'Edge Noise Dampening Feather',
        type: 'range',
        min: 0,
        max: 100,
        step: 1,
        infoKey: 'wavetable.edgeFadeFeather',
      },
      {
        id: 'verticalFadeMode',
        uiHidden: true,
        label: 'Vertical Noise Dampening Mode',
        type: 'select',
        options: [
          { value: 'none', label: 'None' },
          { value: 'top', label: 'Top' },
          { value: 'bottom', label: 'Bottom' },
          { value: 'both', label: 'Both' },
        ],
        infoKey: 'wavetable.verticalFadeMode',
      },
      {
        id: 'verticalFade',
        uiHidden: true,
        label: 'Vertical Noise Dampening Amount',
        type: 'range',
        min: 0,
        max: 100,
        step: 1,
        infoKey: 'wavetable.verticalFade',
      },
      {
        id: 'verticalFadeThreshold',
        uiHidden: true,
        label: 'Vertical Noise Dampening Threshold',
        type: 'range',
        min: 0,
        max: 100,
        step: 1,
        infoKey: 'wavetable.verticalFadeThreshold',
      },
      {
        id: 'verticalFadeFeather',
        uiHidden: true,
        label: 'Vertical Noise Dampening Feather',
        type: 'range',
        min: 0,
        max: 100,
        step: 1,
        infoKey: 'wavetable.verticalFadeFeather',
      },
      { id: 'dampenExtremes', label: 'Dampen Extremes', type: 'checkbox', infoKey: 'wavetable.dampenExtremes' },
      {
        id: 'overlapPadding',
        label: 'Overlap Padding (mm)',
        type: 'range',
        min: 0,
        max: 5,
        step: 0.1,
        infoKey: 'wavetable.overlapPadding',
      },
      { id: 'flatCaps', label: 'Flat Top/Bottom', type: 'checkbox', infoKey: 'wavetable.flatCaps' },
    ],
    rings: [
      { type: 'noiseList' },
      { type: 'section', label: 'Ring Structure' },
      { id: 'rings', label: 'Rings', type: 'range', min: 1, max: 120, step: 1, infoKey: 'rings.rings' },
      { id: 'centerDiameter', label: 'Center Diameter', type: 'range', min: 0, max: 500, step: 1, infoKey: 'rings.centerDiameter' },
      { id: 'outerDiameter', label: 'Outer Diameter', type: 'range', min: 1, max: 500, step: 1, infoKey: 'rings.outerDiameter' },
      { type: 'section', label: 'Ring Spacing' },
      { id: 'gap', label: 'Ring Gap', type: 'range', min: 0.4, max: 3.0, step: 0.1, infoKey: 'rings.gap' },
      { id: 'gapCurveStart', label: 'Inner Gap', type: 'range', min: 0.3, max: 10, step: 0.05, infoKey: 'rings.gapCurveStart' },
      { id: 'gapCurveEnd', label: 'Outer Gap', type: 'range', min: 0.3, max: 3.0, step: 0.05, infoKey: 'rings.gapCurveEnd' },
      { id: 'spacingVariance', label: 'Spacing Variance', type: 'range', min: 0, max: 1, step: 0.05, infoKey: 'rings.spacingVariance' },
      { type: 'section', label: 'Growth Character' },
      { id: 'offsetX', inlineGroup: 'pair-offsetX-5', label: 'Center Offset X', type: 'range', min: -200, max: 200, step: 1, infoKey: 'rings.offsetX' },
      { id: 'offsetY', inlineGroup: 'pair-offsetX-5', label: 'Center Offset Y', type: 'range', min: -200, max: 200, step: 1, infoKey: 'rings.offsetY' },
      { id: 'centerDrift', label: 'Center Drift', type: 'range', min: 0, max: 5, step: 0.1, infoKey: 'rings.centerDrift' },
      { id: 'biasStrength', label: 'Bias Strength', type: 'range', min: 0, max: 1, step: 0.05, infoKey: 'rings.biasStrength' },
      { id: 'biasAngle', label: 'Bias Direction', type: 'angle', min: 0, max: 360, step: 1, displayUnit: '°', infoKey: 'rings.biasAngle', showIf: (p) => (p.biasStrength ?? 0) > 0 },
      { type: 'collapsibleGroup', label: 'Tree Ring Parameters' },
      { type: 'section', label: 'Bark Zone' },
      { id: 'barkRings', label: 'Bark Rings', type: 'range', min: 0, max: 24, step: 1, infoKey: 'rings.barkRings' },
      { id: 'barkType', label: 'Bark Style', type: 'select', options: [
          { value: 'smooth',     label: 'Smooth' },
          { value: 'rough',      label: 'Rough' },
          { value: 'furrowed',   label: 'Furrowed' },
          { value: 'plated',     label: 'Plated' },
          { value: 'papery',     label: 'Papery' },
          { value: 'fibrous',    label: 'Fibrous' },
          { value: 'scaly',      label: 'Scaly' },
          { value: 'cracked',    label: 'Cracked' },
          { value: 'lenticular', label: 'Lenticular' },
          { value: 'woven',      label: 'Woven' },
        ], infoKey: 'rings.barkType', showIf: (p) => (p.barkRings ?? 0) > 0 },
      { id: 'barkGap', label: 'Bark Gap', type: 'range', min: 0, max: 10, step: 0.1, infoKey: 'rings.barkGap', showIf: (p) => (p.barkRings ?? 0) > 0 },
      // rough
      { id: 'barkRoughness', label: 'Roughness', type: 'range', min: 0, max: 20, step: 0.5, infoKey: 'rings.barkRoughness', showIf: (p) => (p.barkRings ?? 0) > 0 && (p.barkType ?? 'smooth') === 'rough' },
      { id: 'barkRoughnessConfinement', label: 'Confinement', type: 'range', min: 0, max: 1, step: 0.05, infoKey: 'rings.barkRoughnessConfinement', showIf: (p) => (p.barkRings ?? 0) > 0 && (p.barkType ?? 'smooth') === 'rough' },
      { id: 'barkFreq', label: 'Frequency', type: 'range', min: 1, max: 20, step: 0.5, infoKey: 'rings.barkFreq', showIf: (p) => (p.barkRings ?? 0) > 0 && (p.barkType ?? 'smooth') === 'rough' },
      // furrowed
      { id: 'barkFurrowCount', label: 'Furrow Count', type: 'range', min: 3, max: 40, step: 1, infoKey: 'rings.barkFurrowCount', showIf: (p) => (p.barkRings ?? 0) > 0 && (p.barkType ?? 'smooth') === 'furrowed' },
      { id: 'barkFurrowDepth', label: 'Furrow Depth', type: 'range', min: 0.5, max: 15, step: 0.5, infoKey: 'rings.barkFurrowDepth', showIf: (p) => (p.barkRings ?? 0) > 0 && (p.barkType ?? 'smooth') === 'furrowed' },
      { id: 'barkFurrowWidth', label: 'Furrow Width', type: 'range', min: 0.02, max: 0.5, step: 0.02, infoKey: 'rings.barkFurrowWidth', showIf: (p) => (p.barkRings ?? 0) > 0 && (p.barkType ?? 'smooth') === 'furrowed' },
      // plated
      { id: 'barkPlateCount', label: 'Plate Count', type: 'range', min: 4, max: 32, step: 1, infoKey: 'rings.barkPlateCount', showIf: (p) => (p.barkRings ?? 0) > 0 && (p.barkType ?? 'smooth') === 'plated' },
      { id: 'barkPlateRelief', label: 'Plate Relief', type: 'range', min: 0.5, max: 12, step: 0.5, infoKey: 'rings.barkPlateRelief', showIf: (p) => (p.barkRings ?? 0) > 0 && (p.barkType ?? 'smooth') === 'plated' },
      { id: 'barkPlateVariance', label: 'Plate Variance', type: 'range', min: 0, max: 1, step: 0.05, infoKey: 'rings.barkPlateVariance', showIf: (p) => (p.barkRings ?? 0) > 0 && (p.barkType ?? 'smooth') === 'plated' },
      // papery
      { id: 'barkPaperStrips', label: 'Strip Count', type: 'range', min: 2, max: 20, step: 1, infoKey: 'rings.barkPaperStrips', showIf: (p) => (p.barkRings ?? 0) > 0 && (p.barkType ?? 'smooth') === 'papery' },
      { id: 'barkPaperPeel', label: 'Peel Lift', type: 'range', min: 0, max: 10, step: 0.5, infoKey: 'rings.barkPaperPeel', showIf: (p) => (p.barkRings ?? 0) > 0 && (p.barkType ?? 'smooth') === 'papery' },
      { id: 'barkPaperJitter', label: 'Strip Jitter', type: 'range', min: 0, max: 1, step: 0.05, infoKey: 'rings.barkPaperJitter', showIf: (p) => (p.barkRings ?? 0) > 0 && (p.barkType ?? 'smooth') === 'papery' },
      // fibrous
      { id: 'barkFiberCount', label: 'Fiber Count', type: 'range', min: 6, max: 80, step: 1, infoKey: 'rings.barkFiberCount', showIf: (p) => (p.barkRings ?? 0) > 0 && (p.barkType ?? 'smooth') === 'fibrous' },
      { id: 'barkFiberAmplitude', label: 'Fiber Amplitude', type: 'range', min: 0.5, max: 10, step: 0.5, infoKey: 'rings.barkFiberAmplitude', showIf: (p) => (p.barkRings ?? 0) > 0 && (p.barkType ?? 'smooth') === 'fibrous' },
      { id: 'barkFiberPhaseShift', label: 'Phase Shift', type: 'range', min: 0, max: 1, step: 0.05, infoKey: 'rings.barkFiberPhaseShift', showIf: (p) => (p.barkRings ?? 0) > 0 && (p.barkType ?? 'smooth') === 'fibrous' },
      // scaly
      { id: 'barkScaleColumns', label: 'Scale Count', type: 'range', min: 6, max: 40, step: 1, infoKey: 'rings.barkScaleColumns', showIf: (p) => (p.barkRings ?? 0) > 0 && (p.barkType ?? 'smooth') === 'scaly' },
      { id: 'barkScaleRelief', label: 'Scale Relief', type: 'range', min: 0.5, max: 10, step: 0.5, infoKey: 'rings.barkScaleRelief', showIf: (p) => (p.barkRings ?? 0) > 0 && (p.barkType ?? 'smooth') === 'scaly' },
      { id: 'barkScaleTaper', label: 'Scale Taper', type: 'range', min: 0.1, max: 1, step: 0.05, infoKey: 'rings.barkScaleTaper', showIf: (p) => (p.barkRings ?? 0) > 0 && (p.barkType ?? 'smooth') === 'scaly' },
      // cracked
      { id: 'barkCrackDensity', label: 'Crack Count', type: 'range', min: 2, max: 30, step: 1, infoKey: 'rings.barkCrackDensity', showIf: (p) => (p.barkRings ?? 0) > 0 && (p.barkType ?? 'smooth') === 'cracked' },
      { id: 'barkCrackDepth', label: 'Crack Depth', type: 'range', min: 0.5, max: 15, step: 0.5, infoKey: 'rings.barkCrackDepth', showIf: (p) => (p.barkRings ?? 0) > 0 && (p.barkType ?? 'smooth') === 'cracked' },
      { id: 'barkCrackWidth', label: 'Crack Width', type: 'range', min: 0.01, max: 0.3, step: 0.01, infoKey: 'rings.barkCrackWidth', showIf: (p) => (p.barkRings ?? 0) > 0 && (p.barkType ?? 'smooth') === 'cracked' },
      // lenticular
      { id: 'barkLenticleCount', label: 'Lenticle Count', type: 'range', min: 4, max: 40, step: 1, infoKey: 'rings.barkLenticleCount', showIf: (p) => (p.barkRings ?? 0) > 0 && (p.barkType ?? 'smooth') === 'lenticular' },
      { id: 'barkLenticleDepth', label: 'Lenticle Depth', type: 'range', min: 0.5, max: 10, step: 0.5, infoKey: 'rings.barkLenticleDepth', showIf: (p) => (p.barkRings ?? 0) > 0 && (p.barkType ?? 'smooth') === 'lenticular' },
      { id: 'barkLenticleWidth', label: 'Lenticle Width', type: 'range', min: 0.02, max: 0.4, step: 0.02, infoKey: 'rings.barkLenticleWidth', showIf: (p) => (p.barkRings ?? 0) > 0 && (p.barkType ?? 'smooth') === 'lenticular' },
      // woven
      { id: 'barkWeaveFreq', label: 'Weave Frequency', type: 'range', min: 2, max: 20, step: 0.5, infoKey: 'rings.barkWeaveFreq', showIf: (p) => (p.barkRings ?? 0) > 0 && (p.barkType ?? 'smooth') === 'woven' },
      { id: 'barkWeaveAmplitude', label: 'Weave Amplitude', type: 'range', min: 0.5, max: 8, step: 0.5, infoKey: 'rings.barkWeaveAmplitude', showIf: (p) => (p.barkRings ?? 0) > 0 && (p.barkType ?? 'smooth') === 'woven' },
      { id: 'barkWeaveAngle', label: 'Weave Angle', type: 'angle', min: 0, max: 180, step: 1, infoKey: 'rings.barkWeaveAngle', showIf: (p) => (p.barkRings ?? 0) > 0 && (p.barkType ?? 'smooth') === 'woven' },
      { type: 'section', label: 'Thick Rings' },
      { id: 'thickRingCount', label: 'Cluster Count', type: 'range', min: 0, max: 12, step: 1, infoKey: 'rings.thickRingCount' },
      { id: 'thickRingDensity', label: 'Compression', type: 'range', min: 0, max: 1, step: 0.05, infoKey: 'rings.thickRingDensity', showIf: (p) => (p.thickRingCount ?? 0) > 0 },
      { id: 'thickRingWidth', label: 'Cluster Width', type: 'range', min: 1, max: 12, step: 1, infoKey: 'rings.thickRingWidth', showIf: (p) => (p.thickRingCount ?? 0) > 0 },
      { id: 'thickRingSeed', label: 'Cluster Seed', type: 'range', min: 0, max: 9999, step: 1, infoKey: 'rings.thickRingSeed', showIf: (p) => (p.thickRingCount ?? 0) > 0 },
      { type: 'section', label: 'Medullary Rays' },
      { id: 'rayCount', label: 'Ray Count', type: 'range', min: 0, max: 120, step: 1, infoKey: 'rings.rayCount' },
      { id: 'rayLength', label: 'Ray Length', type: 'rangeDual', minKey: 'rayMinLength', maxKey: 'rayMaxLength', min: 0.1, max: 10, step: 0.1, infoKey: 'rings.rayLength', showIf: (p) => (p.rayCount ?? 0) > 0 },
      { id: 'rayLengthVariance', label: 'Length Variance', type: 'range', min: 0, max: 1, step: 0.05, infoKey: 'rings.rayLengthVariance', showIf: (p) => (p.rayCount ?? 0) > 0 },
      { id: 'rayInnerFraction', label: 'Ray Start', type: 'range', min: 0, max: 0.7, step: 0.05, infoKey: 'rings.rayInnerFraction', showIf: (p) => (p.rayCount ?? 0) > 0 },
      { id: 'raySeed', label: 'Ray Seed', type: 'range', min: 0, max: 9999, step: 1, infoKey: 'rings.raySeed', showIf: (p) => (p.rayCount ?? 0) > 0 },
      { type: 'section', label: 'Knots' },
      { id: 'knotCount', label: 'Knot Count', type: 'range', min: 0, max: 30, step: 1, infoKey: 'rings.knotCount' },
      { id: 'knotSeed', label: 'Knot Seed', type: 'range', min: 0, max: 9999, step: 1, infoKey: 'rings.knotSeed', showIf: (p) => (p.knotCount ?? 0) > 0 },
      { id: 'knotSize', label: 'Knot Ring Reach', type: 'rangeDual', minKey: 'knotMinSize', maxKey: 'knotMaxSize', min: 0.5, max: 20, step: 0.5, infoKey: 'rings.knotSize', showIf: (p) => (p.knotCount ?? 0) > 0 },
      { id: 'knotSizeVariance', label: 'Knot Size Variance', type: 'range', min: 0, max: 1, step: 0.05, infoKey: 'rings.knotSizeVariance', showIf: (p) => (p.knotCount ?? 0) > 0 },
      { id: 'knotIntensity', label: 'Knot Strength', type: 'range', min: 0, max: 2, step: 0.05, infoKey: 'rings.knotIntensity', showIf: (p) => (p.knotCount ?? 0) > 0 },
      { id: 'knotStrengthVariance', label: 'Knot Strength Variance', type: 'range', min: 0, max: 1, step: 0.05, infoKey: 'rings.knotStrengthVariance', showIf: (p) => (p.knotCount ?? 0) > 0 },
      { id: 'knotSpread', label: 'Knot Size', type: 'range', min: 5, max: 90, step: 1, infoKey: 'rings.knotSpread', showIf: (p) => (p.knotCount ?? 0) > 0 },
      { id: 'knotDirection', label: 'Knot Direction', type: 'select', options: [{ value: 'outer', label: 'Outer' }, { value: 'inner', label: 'Inner' }, { value: 'both', label: 'Both' }], infoKey: 'rings.knotDirection', showIf: (p) => (p.knotCount ?? 0) > 0 },
      { type: 'section', label: 'V-Markings' },
      { id: 'vMarkCount', label: 'V-Mark Count', type: 'range', min: 0, max: 10, step: 1, infoKey: 'rings.vMarkCount' },
      { id: 'vMarkDepth', label: 'V-Mark Depth', type: 'range', min: 0, max: 60, step: 1, infoKey: 'rings.vMarkDepth', showIf: (p) => (p.vMarkCount ?? 0) > 0 },
      { id: 'vMarkSpread', label: 'V-Mark Spread', type: 'range', min: 1, max: 60, step: 1, infoKey: 'rings.vMarkSpread', showIf: (p) => (p.vMarkCount ?? 0) > 0 },
      { id: 'vMarkSize', label: 'Ring Reach (%)', type: 'range', min: 0, max: 100, step: 1, infoKey: 'rings.vMarkSize', showIf: (p) => (p.vMarkCount ?? 0) > 0 },
      { id: 'vMarkSeed', label: 'V-Mark Seed', type: 'range', min: 0, max: 9999, step: 1, infoKey: 'rings.vMarkSeed', showIf: (p) => (p.vMarkCount ?? 0) > 0 },
      { type: 'section', label: 'Radial Breaks' },
      { id: 'breakCount', label: 'Break Count', type: 'range', min: 0, max: 20, step: 1, infoKey: 'rings.breakCount' },
      { id: 'breakRadius', label: 'Break Radius (%)', type: 'rangeDual', minKey: 'breakRadiusMin', maxKey: 'breakRadiusMax', min: 0, max: 100, step: 1, infoKey: 'rings.breakRadius', showIf: (p) => (p.breakCount ?? 0) > 0 },
      { id: 'breakLengthVariance', label: 'Radius Variance', type: 'range', min: 0, max: 1, step: 0.05, infoKey: 'rings.breakLengthVariance', showIf: (p) => (p.breakCount ?? 0) > 0 },
      { id: 'breakNoiseSeed', label: 'Break Seed', type: 'range', min: 0, max: 9999, step: 1, infoKey: 'rings.breakNoiseSeed', showIf: (p) => (p.breakCount ?? 0) > 0 },
      { id: 'breakWidth', label: 'Break Width (°)', type: 'rangeDual', minKey: 'breakWidthMin', maxKey: 'breakWidthMax', min: 0.5, max: 30, step: 0.5, infoKey: 'rings.breakWidth', showIf: (p) => (p.breakCount ?? 0) > 0 },
      { id: 'breakWidthVariance', label: 'Width Variance', type: 'range', min: 0, max: 1, step: 0.05, infoKey: 'rings.breakWidthVariance', showIf: (p) => (p.breakCount ?? 0) > 0 },
      { type: 'section', label: 'Cracks' },
      { id: 'crackCount', label: 'Crack Count', type: 'range', min: 0, max: 12, step: 1, infoKey: 'rings.crackCount' },
      { id: 'crackDepth', label: 'Crack Depth', type: 'range', min: 0, max: 1, step: 0.05, infoKey: 'rings.crackDepth', showIf: (p) => (p.crackCount ?? 0) > 0 },
      { id: 'crackSpread', label: 'Crack Width (°)', type: 'range', min: 0.5, max: 20, step: 0.5, infoKey: 'rings.crackSpread', showIf: (p) => (p.crackCount ?? 0) > 0 },
      { id: 'crackNoise', label: 'Crack Roughness', type: 'range', min: 0, max: 1, step: 0.05, infoKey: 'rings.crackNoise', showIf: (p) => (p.crackCount ?? 0) > 0 },
      { id: 'crackSeed', label: 'Crack Seed', type: 'range', min: 0, max: 9999, step: 1, infoKey: 'rings.crackSeed', showIf: (p) => (p.crackCount ?? 0) > 0 },
      { id: 'crackOutline', label: 'Crack Outline', type: 'checkbox', infoKey: 'rings.crackOutline', showIf: (p) => (p.crackCount ?? 0) > 0 },
      { type: 'section', label: 'Scars' },
      { id: 'scarCount', label: 'Scar Count', type: 'range', min: 0, max: 6, step: 1, infoKey: 'rings.scarCount' },
      { id: 'scarDepth', label: 'Scar Depth', type: 'range', min: 0, max: 80, step: 1, infoKey: 'rings.scarDepth', showIf: (p) => (p.scarCount ?? 0) > 0 },
      { id: 'scarWidth', label: 'Scar Width', type: 'range', min: 0.5, max: 180, step: 0.5, infoKey: 'rings.scarWidth', showIf: (p) => (p.scarCount ?? 0) > 0 },
      { id: 'scarSize', label: 'Healing Rate', type: 'range', min: 1, max: 30, step: 1, infoKey: 'rings.scarSize', showIf: (p) => (p.scarCount ?? 0) > 0 },
      { id: 'scarSeed', label: 'Scar Seed', type: 'range', min: 0, max: 9999, step: 1, infoKey: 'rings.scarSeed', showIf: (p) => (p.scarCount ?? 0) > 0 },
      { type: 'collapsibleGroupEnd' },
    ],
    topo: [
      // Generation cost scales with resolution² × levels; randomized upper
      // bounds stay below the slider max (same idiom as flowfield density/
      // maxSteps) so Randomize can't land on a multi-second pathological combo
      // — observed up to 7.4s locally (60s+ on CI) at resolution 215 × levels 35.
      { id: 'resolution', label: 'Resolution', type: 'range', min: 40, max: 240, step: 5, randomMax: 90, infoKey: 'topo.resolution' },
      { id: 'levels', label: 'Contour Levels', type: 'range', min: 4, max: 60, step: 1, randomMax: 20, infoKey: 'topo.levels' },
      /* w2-fills */
      { id: 'indexEvery', label: 'Index Every Nth', type: 'range', min: 0, max: 12, step: 1, randomMax: 0 },
      { id: 'indexPenSlot', label: 'Index Pen (0 = Same)', type: 'range', min: 0, max: 8, step: 1, randomMax: 0, showIf: (p) => Number(p.indexEvery) >= 1 || !!p.indexCoast },
      { id: 'indexCoast', label: 'Coastline At Sea Level', type: 'checkbox' },
      { id: 'seaLevel', label: 'Sea Level', type: 'range', min: 0, max: 1, step: 0.01, showIf: (p) => !!p.indexCoast },
      /* end w2-fills */
      { type: 'noiseList' },
      { id: 'sensitivity', label: 'Sensitivity', type: 'range', min: 0.3, max: 2.5, step: 0.05, infoKey: 'topo.sensitivity' },
      // Randomize stays within +/-0.5: +/-1 pushes every contour level off the field and blanks the layer (F16).
      { id: 'thresholdOffset', label: 'Threshold Offset', type: 'range', min: -1, max: 1, step: 0.05, randomMin: -0.5, randomMax: 0.5, infoKey: 'topo.thresholdOffset' },
      {
        id: 'mappingMode',
        label: 'Mapping Mode',
        type: 'select',
        options: [
          { value: 'marching', label: 'Marching Squares' },
          { value: 'smooth', label: 'Smooth' },
          { value: 'bezier', label: 'Quadratic Bezier' },
          { value: 'gradient', label: 'Gradient Trace' },
        ],
        infoKey: 'topo.mappingMode',
      },
    ],
    rainfall: [
      { id: 'count', label: 'Drop Count', type: 'range', min: 20, max: 2000, step: 10, infoKey: 'rainfall.count' },
      { id: 'traceLength', label: 'Trace Length', type: 'range', min: 0.01, max: 400, step: 0.01, infoKey: 'rainfall.traceLength' },
      {
        id: 'lengthJitter',
        label: 'Length Jitter',
        type: 'range',
        min: 0,
        max: 1,
        step: 0.05,
        infoKey: 'rainfall.lengthJitter',
      },
      { id: 'traceStep', label: 'Trace Step', type: 'range', min: 2, max: 20, step: 1, infoKey: 'rainfall.traceStep' },
      {
        id: 'stepJitter',
        label: 'Step Jitter',
        type: 'range',
        min: 0,
        max: 1,
        step: 0.05,
        infoKey: 'rainfall.stepJitter',
      },
      { id: 'turbulence', label: 'Turbulence', type: 'range', min: 0, max: 1.5, step: 0.05, infoKey: 'rainfall.turbulence' },
      {
        id: 'gustStrength',
        label: 'Gust Strength',
        type: 'range',
        min: 0,
        max: 1,
        step: 0.05,
        infoKey: 'rainfall.gustStrength',
      },
      {
        id: 'rainfallAngle',
        label: 'Rainfall Angle',
        type: 'angle',
        min: 0,
        max: 360,
        step: 1,
        displayUnit: '°',
        inlineGroup: 'rainfallAngles',
        infoKey: 'rainfall.rainfallAngle',
      },
      {
        id: 'angleJitter',
        label: 'Angle Jitter',
        type: 'range',
        min: 0,
        max: 45,
        step: 1,
        displayUnit: '°',
        infoKey: 'rainfall.angleJitter',
      },
      {
        id: 'windAngle',
        label: 'Wind Angle',
        type: 'angle',
        min: 0,
        max: 360,
        step: 1,
        displayUnit: '°',
        inlineGroup: 'rainfallAngles',
        infoKey: 'rainfall.windAngle',
        showIf: (p) => (p.windStrength ?? 0) > 0,
      },
      {
        id: 'dropRotate',
        label: 'Drop Head Rotate',
        type: 'angle',
        min: 0,
        max: 360,
        step: 1,
        displayUnit: '°',
        inlineGroup: 'rainfallAngles',
        infoKey: 'rainfall.dropRotate',
        showIf: (p) => p.dropShape !== 'none',
      },
      { id: 'windStrength', label: 'Wind Strength', type: 'range', min: 0, max: 1.5, step: 0.05, infoKey: 'rainfall.windStrength' },
      { id: 'dropSize', label: 'Droplet Size', type: 'range', min: 0, max: 12, step: 0.5, infoKey: 'rainfall.dropSize', showIf: (p) => p.dropShape !== 'none' || (p.widthMultiplier ?? 1) > 1 },
      {
        id: 'dropSizeJitter',
        label: 'Drop Size Jitter',
        type: 'range',
        min: 0,
        max: 1,
        step: 0.05,
        infoKey: 'rainfall.dropSizeJitter',
        showIf: (p) => p.dropShape !== 'none',
      },
      {
        id: 'dropShape',
        label: 'Droplet Shape',
        type: 'select',
        options: [
          { value: 'none', label: 'None' },
          { value: 'circle', label: 'Circle' },
          { value: 'square', label: 'Square' },
          { value: 'teardrop', label: 'Teardrop' },
        ],
        infoKey: 'rainfall.dropShape',
      },
      ...(window.Vectura.FillPanel?.buildFillControlDefs({
        fillTypeOptions: window.Vectura.FillPanel.FILL_TYPE_OPTIONS_RAINFALL,
        typeParam: 'dropFill',
        densityParam: 'fillDensity',
        angleParam: 'fillAngle',
        amplitudeParam: 'fillAmplitude',
        paddingParam: 'fillPadding',
        dotSizeParam: 'fillDotSize',
        shiftXParam: 'fillShiftX',
        shiftYParam: 'fillShiftY',
        showIfBase: (p) => p.dropShape !== 'none',
        descKeyPrefix: 'fill',
      }) || []),
      {
        id: 'widthMultiplier',
        label: 'Rain Width',
        type: 'range',
        min: 1,
        max: 4,
        step: 1,
        infoKey: 'rainfall.widthMultiplier',
      },
      {
        id: 'thickeningMode',
        label: 'Thickening Mode',
        type: 'select',
        options: [
          { value: 'parallel', label: 'Parallel' },
          { value: 'snake', label: 'Snake' },
          { value: 'sinusoidal', label: 'Sinusoidal' },
        ],
        infoKey: 'rainfall.thickeningMode',
        showIf: (p) => (p.widthMultiplier ?? 1) > 1,
      },
      {
        id: 'trailBreaks',
        label: 'Trail Breaks',
        type: 'select',
        options: [
          { value: 'none', label: 'None' },
          { value: 'sparse', label: 'Sparse' },
          { value: 'regular', label: 'Regular' },
          { value: 'stutter', label: 'Stutter' },
          { value: 'dashes', label: 'Dashes' },
          { value: 'fade', label: 'Fade' },
          { value: 'burst', label: 'Burst' },
          { value: 'drop', label: 'Drop' },
          { value: 'drip', label: 'Drip' },
          { value: 'speckle', label: 'Speckle' },
        ],
        infoKey: 'rainfall.trailBreaks',
      },
      {
        id: 'breakRandomness',
        label: 'Break Randomness',
        type: 'range',
        min: 0,
        max: 1,
        step: 0.05,
        infoKey: 'rainfall.breakRandomness',
        showIf: (p) => p.trailBreaks && p.trailBreaks !== 'none',
      },
      {
        id: 'breakSpacing',
        label: 'Break Spacing',
        type: 'range',
        min: 2,
        max: 40,
        step: 1,
        infoKey: 'rainfall.breakSpacing',
        showIf: (p) => p.trailBreaks && p.trailBreaks !== 'none',
      },
      {
        id: 'breakLengthJitter',
        label: 'Length Randomization',
        type: 'range',
        min: 0,
        max: 1,
        step: 0.05,
        infoKey: 'rainfall.breakLengthJitter',
        showIf: (p) => p.trailBreaks && p.trailBreaks !== 'none',
      },
      {
        id: 'breakWidthJitter',
        label: 'Width Randomization',
        type: 'range',
        min: 0,
        max: 1,
        step: 0.05,
        infoKey: 'rainfall.breakWidthJitter',
        showIf: (p) => p.trailBreaks && p.trailBreaks !== 'none',
      },
      {
        id: 'silhouetteId',
        label: 'Silhouette Image',
        type: 'image',
        accept: 'image/*',
        idKey: 'silhouetteId',
        nameKey: 'silhouetteName',
        infoKey: 'rainfall.silhouette',
        modalTitle: 'Select Silhouette Image',
        modalLabel: 'Silhouette Image',
        modalDescription: 'Drop a PNG/SVG with transparency; rain is generated inside opaque pixels.',
        dropLabel: 'Drop silhouette here',
      },
      {
        id: 'silhouetteWidth',
        label: 'Silhouette Width (mm)',
        type: 'range',
        min: 40,
        max: 400,
        step: 5,
        infoKey: 'rainfall.silhouetteWidth',
        showIf: (p) => Boolean(p.silhouetteId),
      },
      {
        id: 'silhouetteHeight',
        label: 'Silhouette Height (mm)',
        type: 'range',
        min: 40,
        max: 400,
        step: 5,
        infoKey: 'rainfall.silhouetteHeight',
        showIf: (p) => Boolean(p.silhouetteId),
      },
      {
        id: 'silhouetteTilesX',
        label: 'Tiling X',
        type: 'range',
        min: 1,
        max: 6,
        step: 1,
        infoKey: 'rainfall.silhouetteTilesX',
        showIf: (p) => Boolean(p.silhouetteId),
      },
      {
        id: 'silhouetteTilesY',
        label: 'Tiling Y',
        type: 'range',
        min: 1,
        max: 6,
        step: 1,
        infoKey: 'rainfall.silhouetteTilesY',
        showIf: (p) => Boolean(p.silhouetteId),
      },
      {
        id: 'silhouetteSpacing',
        label: 'Tile Spacing (mm)',
        type: 'range',
        min: 0,
        max: 100,
        step: 1,
        infoKey: 'rainfall.silhouetteSpacing',
        showIf: (p) => Boolean(p.silhouetteId),
      },
      {
        id: 'silhouetteOffsetX',
        label: 'Offset X (mm)',
        type: 'range',
        min: -200,
        max: 200,
        step: 1,
        infoKey: 'rainfall.silhouetteOffsetX',
        showIf: (p) => Boolean(p.silhouetteId),
      },
      {
        id: 'silhouetteOffsetY',
        label: 'Offset Y (mm)',
        type: 'range',
        min: -200,
        max: 200,
        step: 1,
        infoKey: 'rainfall.silhouetteOffsetY',
        showIf: (p) => Boolean(p.silhouetteId),
      },
      {
        id: 'silhouetteInvert',
        label: 'Invert Silhouette',
        type: 'checkbox',
        infoKey: 'rainfall.silhouetteInvert',
        showIf: (p) => Boolean(p.silhouetteId),
      },
      { type: 'section', label: 'Noise Stack' },
      {
        id: 'noiseApply',
        label: 'Noise Target',
        type: 'select',
        options: [
          { value: 'trails', label: 'Trails' },
          { value: 'droplets', label: 'Droplets' },
          { value: 'both', label: 'Both' },
        ],
        infoKey: 'rainfall.noiseApply',
      },
      { type: 'noiseList' },
    ],
    spiral: [
      { id: 'loops', label: 'Loops', type: 'range', min: 1, max: 150, step: 1, infoKey: 'spiral.loops' },
      { id: 'res', label: 'Points / Quadrant', type: 'range', min: 4, max: 120, step: 2, infoKey: 'spiral.res' },
      { id: 'startR', label: 'Inner Radius', type: 'range', min: 0, max: 60, step: 1, infoKey: 'spiral.startR' },
      { type: 'noiseList' },
      { id: 'pulseAmp', label: 'Pulse Amp', type: 'range', min: 0, max: 0.4, step: 0.01, infoKey: 'spiral.pulseAmp' },
      { id: 'pulseFreq', label: 'Pulse Freq', type: 'range', min: 0.5, max: 8, step: 0.1, infoKey: 'spiral.pulseFreq', showIf: (p) => (p.pulseAmp ?? 0) > 0 },
      {
        id: 'angleOffset',
        label: 'Angle Offset',
        type: 'angle',
        min: 0,
        max: 360,
        step: 1,
        displayUnit: '°',
        infoKey: 'spiral.angleOffset',
      },
      { id: 'axisSnap', label: 'Axis Snap', type: 'checkbox', infoKey: 'spiral.axisSnap' },
      { id: 'close', label: 'Close Spiral', type: 'checkbox', infoKey: 'spiral.close' },
      {
        id: 'closeFeather',
        label: 'Close Feather',
        type: 'range',
        min: 0,
        max: 1,
        step: 0.05,
        infoKey: 'spiral.closeFeather',
        showIf: (p) => Boolean(p.close),
      },
    ],
    halftone: [
      { type: 'section', label: 'Source' },
      { id: 'imageSrc', label: 'Picture', type: 'imageUpload' },
      { type: 'section', label: 'Screen' },
      { id: 'dotSpacing', label: 'Dot Spacing', type: 'range', min: 1, max: 16, step: 0.1, displayUnit: 'mm' },
      { id: 'maxDotSize', label: 'Max Dot', type: 'range', min: 0.5, max: 14, step: 0.1, displayUnit: 'mm' },
      { id: 'minDotSize', label: 'Min Dot', type: 'range', min: 0, max: 8, step: 0.1, displayUnit: 'mm' },
      { id: 'dotThreshold', label: 'White Cutoff', type: 'range', min: 0, max: 60, step: 1, displayUnit: '%' },
      { id: 'gridAngle', label: 'Screen Angle', type: 'angle', min: -90, max: 90, step: 1, displayUnit: '°' },
      {
        id: 'dotShape',
        label: 'Dot Shape',
        type: 'select',
        options: [
          { value: 'circle', label: 'Circle' },
          { value: 'polygon', label: 'Polygon' },
          { value: 'star', label: 'Star' },
          { value: 'gear', label: 'Gear' },
          { value: 'flower', label: 'Flower' },
          { value: 'cross', label: 'Cross' },
          { value: 'heart', label: 'Heart' },
        ],
      },
      {
        id: 'dotGrid',
        label: 'Tiling',
        type: 'select',
        options: [
          { value: 'square', label: 'Square' },
          { value: 'brick', label: 'Brick' },
          { value: 'hex', label: 'Honeycomb' },
        ],
      },
      // Per-shape count knobs — only the relevant one is shown.
      { id: 'dotSides', label: 'Sides', type: 'range', min: 3, max: 24, step: 1, showIf: (p) => p.dotShape === 'polygon' },
      { id: 'dotPoints', label: 'Points', type: 'range', min: 3, max: 24, step: 1, showIf: (p) => p.dotShape === 'star' },
      { id: 'dotTeeth', label: 'Cogs', type: 'range', min: 3, max: 36, step: 1, showIf: (p) => p.dotShape === 'gear' },
      { id: 'dotPetals', label: 'Petals', type: 'range', min: 2, max: 16, step: 1, showIf: (p) => p.dotShape === 'flower' },
      { id: 'dotAspect', label: 'Aspect', type: 'range', min: 0.25, max: 4, step: 0.05 },
      { id: 'dotJitter', label: 'Jitter', type: 'range', min: 0, max: 100, step: 1, displayUnit: '%' },
      { id: 'smartEdges', label: 'Merge Dots', type: 'checkbox' },
      { type: 'section', label: 'Rotation' },
      { id: 'dotSpin', label: 'Rotation', type: 'angle', min: -180, max: 180, step: 1, displayUnit: '°' },
      { id: 'dotSpinDir', label: 'Offset Direction', type: 'angle', min: 0, max: 360, step: 1, displayUnit: '°' },
      { id: 'dotSpinAmount', label: 'Offset Amount', type: 'range', min: -720, max: 720, step: 1, displayUnit: '°' },
      {
        id: 'dotSpinCurve',
        label: 'Offset Curve',
        type: 'select',
        showIf: (p) => Number(p.dotSpinAmount) !== 0,
        options: [
          { value: 'linear', label: 'Linear' },
          { value: 'ease-in', label: 'Ease In' },
          { value: 'ease-out', label: 'Ease Out' },
          { value: 'ease-in-out', label: 'Ease In-Out' },
          { value: 'exponential', label: 'Exponential' },
        ],
      },
      // Universal Fill dropdown — patterns the interior of each open-outline dot
      // with the shared fill library (hatch / crosshatch / spiral / radial / …).
      ...(window.Vectura.FillPanel?.buildFillControlDefs({
        fillTypeOptions: [
          { value: 'none', label: 'None' },
          { value: 'hatch', label: 'Hatch' },
          { value: 'crosshatch', label: 'Crosshatch' },
          { value: 'spiral', label: 'Spiral' },
          { value: 'radial', label: 'Radial' },
          { value: 'dots', label: 'Dots' },
          { value: 'wave', label: 'Wave' },
        ],
        typeParam: 'markerFill',
        showIfBase: () => true,
        descKeyPrefix: 'fill',
      }) || []),
      /* w2-image-e */
      { type: 'section', label: 'Glyph Field' },
      { id: 'glyphMode', label: 'Glyph Mode', type: 'checkbox' },
      {
        id: 'glyphLattice',
        label: 'Lattice',
        type: 'select',
        options: [
          { value: 'square', label: 'Square' },
          { value: 'hex', label: 'Hex' },
          { value: 'phyllotaxis', label: 'Golden Angle' },
          { value: 'concentric', label: 'Concentric' },
        ],
        showIf: (p) => p.glyphMode === true,
      },
      {
        id: 'glyphShape',
        label: 'Glyph',
        type: 'select',
        options: [
          { value: 'cross', label: 'Cross' },
          { value: 'plus', label: 'Plus' },
          { value: 'x', label: 'X' },
          { value: 'dash', label: 'Dash' },
          { value: 'ellipse', label: 'Ellipse' },
          { value: 'circle', label: 'Circle' },
          { value: 'tap', label: 'Pen Tap' },
        ],
        showIf: (p) => p.glyphMode === true,
      },
      { id: 'glyphMaxSize', label: 'Max Size', type: 'range', min: 0.1, max: 4, step: 0.05, displayUnit: '× pitch', showIf: (p) => p.glyphMode === true },
      { id: 'glyphMinSize', label: 'Min Size', type: 'range', min: 0, max: 2, step: 0.05, displayUnit: '× pitch', showIf: (p) => p.glyphMode === true },
      { id: 'glyphAngle', label: 'Glyph Angle', type: 'angle', min: -180, max: 180, step: 1, displayUnit: '°', showIf: (p) => p.glyphMode === true },
      { id: 'glyphAngleRange', label: 'Angle Range', type: 'range', min: 0, max: 180, step: 1, displayUnit: '°', showIf: (p) => p.glyphMode === true && p.glyphAngleSource !== 'fixed' },
      { id: 'glyphAspectRange', label: 'Aspect Range', type: 'range', min: 1, max: 6, step: 0.1, showIf: (p) => p.glyphMode === true && p.glyphAspectSource !== 'fixed' },
      ...['Size', 'Angle', 'Aspect'].map((name) => ({
        id: `glyph${name}Source`,
        label: `${name} Source`,
        type: 'select',
        options: [
          { value: 'tone', label: 'Tone' },
          { value: 'fixed', label: 'Fixed' },
          { value: 'noise-1', label: 'Noise Channel 1' },
          { value: 'noise-2', label: 'Noise Channel 2' },
          { value: 'noise-3', label: 'Noise Channel 3' },
          { value: 'noise-4', label: 'Noise Channel 4' },
        ],
        showIf: (p) => p.glyphMode === true,
      })),
      { id: 'glyphBands', label: 'Tone Bands (Pens)', type: 'range', min: 1, max: 4, step: 1, showIf: (p) => p.glyphMode === true },
      { id: 'glyphMerge', label: 'Merge Overlapping Arms', type: 'checkbox', showIf: (p) => p.glyphMode === true },
      /* end w2-image-e */
      { type: 'section', label: 'Tone' },
      { id: 'brightness', label: 'Brightness', type: 'range', min: -100, max: 100, step: 1, randomMin: -40, randomMax: 40 },
      { id: 'contrast', label: 'Contrast', type: 'range', min: -50, max: 100, step: 1 },
      { id: 'gamma', label: 'Gamma', type: 'range', min: 0.2, max: 3, step: 0.05 },
      { id: 'invert', label: 'Invert', type: 'checkbox' },
      /* w2-image-e */
      { type: 'noiseList' },
      /* end w2-image-e */
    ],
    imageWeave: [
      { type: 'section', label: 'Source' },
      { id: 'imageSrc', label: 'Picture', type: 'imageUpload' },
      { type: 'section', label: 'Weave' },
      /* w2-image-e */
      {
        id: 'weaveStyle',
        label: 'Style',
        type: 'select',
        options: [
          { value: 'wave', label: 'Wobble (classic)' },
          { value: 'ribbon', label: 'Engraved Ribbon' },
          { value: 'block', label: 'Stepped Bars' },
        ],
      },
      /* end w2-image-e */
      { id: 'lineCount', label: 'Lines', type: 'range', min: 10, max: 600, step: 1 },
      /* w4-image-b */
      {
        id: 'weaveLayout',
        label: 'Layout',
        type: 'select',
        options: [{ value: 'rows', label: 'Rows' }, { value: 'spiral', label: 'Spiral' }],
        showIf: (p) => !p.weaveStyle || p.weaveStyle === 'wave',
      },
      { id: 'spiralCenterX', label: 'Spiral Centre X', type: 'range', min: 0, max: 1, step: 0.01, showIf: (p) => (!p.weaveStyle || p.weaveStyle === 'wave') && p.weaveLayout === 'spiral' },
      { id: 'spiralCenterY', label: 'Spiral Centre Y', type: 'range', min: 0, max: 1, step: 0.01, showIf: (p) => (!p.weaveStyle || p.weaveStyle === 'wave') && p.weaveLayout === 'spiral' },
      {
        id: 'waveShape',
        label: 'Wave Shape',
        type: 'select',
        options: [
          { value: 'sine', label: 'Sine' },
          { value: 'triangle', label: 'Triangle' },
          { value: 'sawtooth', label: 'Sawtooth' },
          { value: 'square', label: 'Square' },
          { value: 'loops', label: 'Small Loops' },
        ],
        showIf: (p) => !p.weaveStyle || p.weaveStyle === 'wave',
      },
      { id: 'crossSet', label: 'Second Perpendicular Set', type: 'checkbox', showIf: (p) => (!p.weaveStyle || p.weaveStyle === 'wave') && p.weaveLayout !== 'spiral' },
      {
        type: 'sectionHint',
        showIf: (p) => Boolean(window.Vectura?.AlgorithmRegistry?.imageWeave?.noticeForParams?.(p)),
        text: (p) => window.Vectura?.AlgorithmRegistry?.imageWeave?.noticeForParams?.(p)?.message || '',
      },
      /* end w4-image-b */
      { id: 'lineAngle', label: 'Line Angle', type: 'angle', min: -90, max: 90, step: 1, displayUnit: '°' },
      { id: 'amplitude', label: 'Amplitude', type: 'range', min: 0, max: 12, step: 0.1, displayUnit: 'mm', showIf: (p) => !p.weaveStyle || p.weaveStyle === 'wave' },
      { id: 'frequency', label: 'Frequency', type: 'range', min: 50, max: 10000, step: 50, showIf: (p) => !p.weaveStyle || p.weaveStyle === 'wave' },
      { id: 'detail', label: 'Detail', type: 'range', min: 10, max: 100, step: 1, displayUnit: '%' },
      {
        id: 'continuity',
        label: 'Continuity',
        type: 'select',
        options: [
          { value: 'none', label: 'None' },
          { value: 'single', label: 'Single' },
          { value: 'double', label: 'Double' },
        ],
        infoKey: 'imageWeave.continuity',
        showIf: (p) => !p.weaveStyle || p.weaveStyle === 'wave',
      },
      { id: 'drawWhiteAreas', label: 'Draw White Areas', type: 'checkbox', showIf: (p) => !p.weaveStyle || p.weaveStyle === 'wave' },
      /* w2-image-e */
      { type: 'section', label: 'Ribbon Width', showIf: (p) => p.weaveStyle === 'ribbon' || p.weaveStyle === 'block' },
      { id: 'ribbonWidth', label: 'Max Width', type: 'range', min: 10, max: 300, step: 5, displayUnit: '% of pitch', showIf: (p) => p.weaveStyle === 'ribbon' || p.weaveStyle === 'block' },
      { id: 'widthGamma', label: 'Width Law (Gamma)', type: 'range', min: 0.2, max: 4, step: 0.05, showIf: (p) => p.weaveStyle === 'ribbon' || p.weaveStyle === 'block' },
      { id: 'ribbonCutoff', label: 'Light Cutoff', type: 'range', min: 0, max: 60, step: 1, displayUnit: '%', showIf: (p) => p.weaveStyle === 'ribbon' || p.weaveStyle === 'block' },
      { id: 'widthPasses', label: 'Width Passes', type: 'range', min: 1, max: 9, step: 1, showIf: (p) => p.weaveStyle === 'ribbon' || p.weaveStyle === 'block' },
      { id: 'passGap', label: 'Pen Gap', type: 'range', min: 0.1, max: 2, step: 0.05, displayUnit: 'mm', showIf: (p) => p.weaveStyle === 'ribbon' || p.weaveStyle === 'block' },
      { id: 'posterLevels', label: 'Posterize Levels', type: 'range', min: 0, max: 16, step: 1, showIf: (p) => p.weaveStyle === 'ribbon' || p.weaveStyle === 'block' },
      { id: 'blockWidth', label: 'Cell Width', type: 'range', min: 0.5, max: 20, step: 0.5, displayUnit: 'mm', showIf: (p) => p.weaveStyle === 'block' },
      { type: 'section', label: 'Relief & Ripple', showIf: (p) => p.weaveStyle === 'ribbon' || p.weaveStyle === 'block' },
      {
        id: 'reliefSource',
        label: 'Relief Source',
        type: 'select',
        options: [
          { value: 'tone', label: 'Tone Relief' },
          { value: 'mask', label: 'Blurred Mask' },
          { value: 'none', label: 'None' },
        ],
        showIf: (p) => p.weaveStyle === 'ribbon' || p.weaveStyle === 'block',
      },
      { id: 'reliefAmount', label: 'Relief', type: 'range', min: -20, max: 20, step: 0.1, displayUnit: 'mm', showIf: (p) => (p.weaveStyle === 'ribbon' || p.weaveStyle === 'block') && p.reliefSource !== 'none' },
      { id: 'reliefBlur', label: 'Mask Blur', type: 'range', min: 0, max: 30, step: 0.5, displayUnit: 'mm', showIf: (p) => (p.weaveStyle === 'ribbon' || p.weaveStyle === 'block') && p.reliefSource === 'mask' },
      { id: 'carrierAmp', label: 'Carrier Wave', type: 'range', min: 0, max: 8, step: 0.1, displayUnit: 'mm', showIf: (p) => p.weaveStyle === 'ribbon' || p.weaveStyle === 'block' },
      { id: 'carrierLength', label: 'Carrier Length', type: 'range', min: 1, max: 60, step: 0.5, displayUnit: 'mm', showIf: (p) => (p.weaveStyle === 'ribbon' || p.weaveStyle === 'block') && Number(p.carrierAmp) > 0 },
      { id: 'carrierShift', label: 'Carrier Row Shift', type: 'range', min: -180, max: 180, step: 1, displayUnit: '°', showIf: (p) => (p.weaveStyle === 'ribbon' || p.weaveStyle === 'block') && Number(p.carrierAmp) > 0 },
      { id: 'secondPenOffset', label: 'Second Pen Offset', type: 'range', min: -3, max: 3, step: 0.05, displayUnit: 'mm', showIf: (p) => p.weaveStyle === 'ribbon' || p.weaveStyle === 'block' },
      /* end w2-image-e */
      { type: 'section', label: 'Tone' },
      { id: 'brightness', label: 'Brightness', type: 'range', min: -100, max: 100, step: 1, randomMin: -40, randomMax: 40 },
      { id: 'contrast', label: 'Contrast', type: 'range', min: -50, max: 100, step: 1 },
      { id: 'blackPoint', label: 'Black Point', type: 'range', min: 0, max: 90, step: 1, displayUnit: '%' },
      { id: 'whitePoint', label: 'White Point', type: 'range', min: 20, max: 100, step: 1, displayUnit: '%' },
      { id: 'invert', label: 'Invert', type: 'checkbox' },
    ],
    imageTrace: [
      { type: 'section', label: 'Source' },
      { id: 'imageSrc', label: 'Picture', type: 'imageTraceSource' },
      { type: 'section', label: 'Tone' },
      { id: 'brightness', label: 'Brightness', type: 'range', min: -100, max: 100, step: 1, randomMin: -40, randomMax: 40 },
      { id: 'contrast', label: 'Contrast', type: 'range', min: -50, max: 100, step: 1 },
      { id: 'gamma', label: 'Gamma', type: 'range', min: 0.2, max: 3, step: 0.05 },
      { id: 'blackPoint', label: 'Black Point', type: 'range', min: 0, max: 90, step: 1, displayUnit: '%' },
      { id: 'whitePoint', label: 'White Point', type: 'range', min: 20, max: 100, step: 1, displayUnit: '%' },
      { id: 'blurMm', label: 'Blur', type: 'range', min: 0, max: 6, step: 0.1, displayUnit: 'mm' },
      { id: 'invert', label: 'Invert', type: 'checkbox' },
      { id: 'autoInvert', label: 'Auto-Invert On Dark Paper', type: 'checkbox', showIf: (p) => p.paperInvert === undefined }, // w4-image-a: old layers only
      /* w4-image-a */
      {
        id: 'paperInvert', label: 'Paper Tone', type: 'select',
        options: [{ value: 'auto', label: 'Auto (flip on dark paper)' }, { value: 'normal', label: 'Never flip' }, { value: 'invert', label: 'Always flip' }],
        showIf: (p) => p.paperInvert !== undefined,
      },
      { type: 'section', label: 'Regions' },
      {
        id: 'regionMode', label: 'Paint Regions', type: 'select',
        options: [{ value: 'off', label: 'Off (one stack)' }, { value: 'tone', label: 'Tone bands (3 regions)' }, { value: 'map', label: 'Region map picture (up to 6)' }],
      },
      { id: 'regionBand1', label: 'Light / Mid Edge', type: 'range', min: 2, max: 97, step: 1, displayUnit: '%', showIf: (p) => p.regionMode === 'tone' },
      { id: 'regionBand2', label: 'Mid / Shadow Edge', type: 'range', min: 3, max: 98, step: 1, displayUnit: '%', showIf: (p) => p.regionMode === 'tone' },
      { id: 'regionMapSrc', label: 'Region Map', type: 'imageTraceRegionMap', showIf: (p) => p.regionMode === 'map' },
      /* end w4-image-a */
      /* w3-image-a */
      { type: 'section', label: 'Inks' },
      {
        id: 'inkSeparation', label: 'Ink Separation', type: 'select',
        options: [{ value: 'off', label: 'Off (one tone)' }, { value: 'black', label: 'Black' }, { value: 'duotone', label: 'Duotone (2 pens)' }, { value: 'cmyk', label: 'CMYK (4 pens)' }],
      },
      { id: 'registrationMarks', label: 'Registration Marks', type: 'checkbox', showIf: (p) => (p.inkSeparation || 'off') !== 'off' },
      /* end w3-image-a */
      { id: 'coverageComp', label: 'Compensate Pen Coverage', type: 'checkbox' }, // w3-ink-a
      { type: 'section', label: 'Styles' },
      /* w3-image-a */
      { id: 'residualStack', label: 'Next layer only fills what is left', type: 'checkbox' },
      /* end w3-image-a */
      { id: 'stack', label: 'Styles', type: 'imageTraceStack' },
    ],
    /* w2-image-c */
    smartTrace: [
      { type: 'section', label: 'Source' },
      { id: 'imageSrc', label: 'Picture', type: 'imageUpload' },
      { type: 'section', label: 'Trace' },
      {
        id: 'mode',
        label: 'Mode',
        type: 'select',
        options: [
          { value: 'shapes', label: 'Shapes (filled outlines)' },
          { value: 'centerline', label: 'Centerline (strokes)' },
        ],
      },
      { id: 'colors', label: 'Colors', type: 'range', min: 2, max: 16, step: 1, showIf: (p) => p.mode !== 'centerline' },
      { id: 'dropBackground', label: 'Skip Background Color', type: 'checkbox', showIf: (p) => p.mode !== 'centerline' },
      { id: 'penPerColor', label: 'One Pen Per Color', type: 'checkbox', showIf: (p) => p.mode !== 'centerline' },
      { id: 'threshold', label: 'Threshold', type: 'range', min: 0, max: 100, step: 1, displayUnit: '%', showIf: (p) => p.mode === 'centerline' },
      { id: 'invert', label: 'Invert', type: 'checkbox', showIf: (p) => p.mode === 'centerline' },
      { type: 'section', label: 'Cleanup' },
      { id: 'speckle', label: 'Speckle Filter', type: 'range', min: 0, max: 20, step: 0.1, displayUnit: 'mm²' },
      { id: 'cornerThreshold', label: 'Corner Threshold', type: 'range', min: 5, max: 175, step: 1, displayUnit: '°', showIf: (p) => p.mode !== 'centerline' },
      { id: 'traceSmoothing', label: 'Smoothing', type: 'range', min: 0, max: 100, step: 1, displayUnit: '%' },
      { id: 'pruneLength', label: 'Prune Length', type: 'range', min: 0, max: 30, step: 0.5, displayUnit: 'mm', showIf: (p) => p.mode === 'centerline' },
    ],
    /* end w2-image-c */
    squiggleSpiral: [
      { type: 'section', label: 'Spiral' },
      { id: 'spacing', label: 'Spacing', type: 'range', min: 0.8, max: 20, step: 0.1, displayUnit: 'mm', randomMin: 1.5, randomMax: 8 },
      { id: 'startRadius', label: 'Start Radius', type: 'range', min: 0, max: 40, step: 0.5, displayUnit: 'mm', randomMin: 0, randomMax: 10 },
      { id: 'centerX', inlineGroup: 'pair-centerX-sqs', label: 'Center X', type: 'range', min: 0, max: 100, step: 1, displayUnit: '%', randomMin: 30, randomMax: 70 },
      { id: 'centerY', inlineGroup: 'pair-centerX-sqs', label: 'Center Y', type: 'range', min: 0, max: 100, step: 1, displayUnit: '%', randomMin: 30, randomMax: 70 },
      { type: 'section', label: 'Squiggle' },
      { id: 'frequency', label: 'Squiggle Frequency', type: 'range', min: 0.5, max: 20, step: 0.1, displayUnit: '/cm', randomMin: 1.5, randomMax: 8 },
      { id: 'maxAmplitude', label: 'Max Amplitude', type: 'range', min: 0, max: 10, step: 0.1, displayUnit: 'mm', randomMin: 0.4, randomMax: 4 },
      { id: 'minAmplitude', label: 'Min Amplitude', type: 'range', min: 0, max: 5, step: 0.05, displayUnit: 'mm', randomMin: 0, randomMax: 0.6 },
      { id: 'detail', label: 'Squiggle Detail', type: 'range', min: 6, max: 48, step: 1, randomMin: 10, randomMax: 24 },
      {
        type: 'sectionHint',
        showIf: (p) => Boolean(window.Vectura?.AlgorithmRegistry?.squiggleSpiral?.noticeForParams?.(p)),
        text: (p) => window.Vectura?.AlgorithmRegistry?.squiggleSpiral?.noticeForParams?.(p)?.message || '',
      },
      { type: 'section', label: 'Amplitude Source' },
      {
        id: 'amplitudeSource',
        label: 'Amplitude From',
        type: 'select',
        options: [
          { value: 'image', label: 'Picture' },
          { value: 'radial', label: 'Radial Ramp' },
          { value: 'noise', label: 'Noise' },
        ],
      },
      { id: 'imageSrc', label: 'Picture', type: 'imageUpload', showIf: (p) => (p.amplitudeSource || 'image') === 'image' },
      { id: 'noiseScale', label: 'Noise Scale', type: 'range', min: 0.005, max: 0.2, step: 0.005, showIf: (p) => p.amplitudeSource === 'noise' },
      { id: 'noiseSeed', label: 'Noise Seed', type: 'range', min: 0, max: 99, step: 1, showIf: (p) => p.amplitudeSource === 'noise' },
      { type: 'section', label: 'Tone' },
      { id: 'brightness', label: 'Brightness', type: 'range', min: -100, max: 100, step: 1, randomMin: -40, randomMax: 40 },
      { id: 'contrast', label: 'Contrast', type: 'range', min: -50, max: 100, step: 1 },
      { id: 'gamma', label: 'Gamma', type: 'range', min: 0.2, max: 3, step: 0.05 },
      { id: 'blackPoint', label: 'Black Point', type: 'range', min: 0, max: 90, step: 1, displayUnit: '%' },
      { id: 'whitePoint', label: 'White Point', type: 'range', min: 20, max: 100, step: 1, displayUnit: '%' },
      { id: 'invert', label: 'Invert', type: 'checkbox' },
    ],
    waveInterference: [
      { type: 'section', label: 'Field' },
      { id: 'sourceCount', label: 'Sources', type: 'range', min: 2, max: 12, step: 1, randomMin: 2, randomMax: 6 },
      {
        id: 'combine',
        label: 'Combine',
        type: 'select',
        options: [
          { value: 'add', label: 'Add' },
          { value: 'multiply', label: 'Multiply' },
        ],
      },
      { type: 'section', label: 'Contours' },
      { id: 'contourCount', label: 'Contour Count', type: 'range', min: 2, max: 60, step: 1, randomMin: 6, randomMax: 30 },
      { id: 'levelSpread', label: 'Level Spread', type: 'range', min: 10, max: 100, step: 1, displayUnit: '%', randomMin: 60, randomMax: 100 },
      { id: 'levelOffset', label: 'Level Offset', type: 'range', min: -50, max: 50, step: 1, displayUnit: '%', randomMin: -20, randomMax: 20 },
      { id: 'contourSmoothing', label: 'Contour Smoothing', type: 'range', min: 0, max: 3, step: 1 },
      { id: 'resolution', label: 'Resolution', type: 'range', min: 40, max: 400, step: 5, randomMin: 100, randomMax: 220 },
      {
        type: 'sectionHint',
        showIf: (p) => Boolean(window.Vectura?.AlgorithmRegistry?.waveInterference?.noticeForParams?.(p)),
        text: (p) => window.Vectura?.AlgorithmRegistry?.waveInterference?.noticeForParams?.(p)?.message || '',
      },
      { type: 'section', label: 'Source 1', collapsed: true, showIf: (p) => (p.sourceCount ?? 3) >= 1 },
      { id: 's1x', inlineGroup: 'pair-s1x-wi', label: 'X', type: 'range', min: -50, max: 150, step: 1, displayUnit: '%', randomMin: 5, randomMax: 95, showIf: (p) => (p.sourceCount ?? 3) >= 1 },
      { id: 's1y', inlineGroup: 'pair-s1x-wi', label: 'Y', type: 'range', min: -50, max: 150, step: 1, displayUnit: '%', randomMin: 5, randomMax: 95, showIf: (p) => (p.sourceCount ?? 3) >= 1 },
      { id: 's1wavelength', label: 'Wavelength', type: 'range', min: 4, max: 200, step: 1, displayUnit: 'mm', randomMin: 14, randomMax: 80, showIf: (p) => (p.sourceCount ?? 3) >= 1 },
      { id: 's1phase', label: 'Phase', type: 'range', min: 0, max: 360, step: 1, displayUnit: 'deg', showIf: (p) => (p.sourceCount ?? 3) >= 1 },
      { id: 's1amplitude', label: 'Amplitude', type: 'range', min: 0, max: 2, step: 0.05, randomMin: 0.5, randomMax: 1.5, showIf: (p) => (p.sourceCount ?? 3) >= 1 },
      { type: 'section', label: 'Source 2', collapsed: true, showIf: (p) => (p.sourceCount ?? 3) >= 2 },
      { id: 's2x', inlineGroup: 'pair-s2x-wi', label: 'X', type: 'range', min: -50, max: 150, step: 1, displayUnit: '%', randomMin: 5, randomMax: 95, showIf: (p) => (p.sourceCount ?? 3) >= 2 },
      { id: 's2y', inlineGroup: 'pair-s2x-wi', label: 'Y', type: 'range', min: -50, max: 150, step: 1, displayUnit: '%', randomMin: 5, randomMax: 95, showIf: (p) => (p.sourceCount ?? 3) >= 2 },
      { id: 's2wavelength', label: 'Wavelength', type: 'range', min: 4, max: 200, step: 1, displayUnit: 'mm', randomMin: 14, randomMax: 80, showIf: (p) => (p.sourceCount ?? 3) >= 2 },
      { id: 's2phase', label: 'Phase', type: 'range', min: 0, max: 360, step: 1, displayUnit: 'deg', showIf: (p) => (p.sourceCount ?? 3) >= 2 },
      { id: 's2amplitude', label: 'Amplitude', type: 'range', min: 0, max: 2, step: 0.05, randomMin: 0.5, randomMax: 1.5, showIf: (p) => (p.sourceCount ?? 3) >= 2 },
      { type: 'section', label: 'Source 3', collapsed: true, showIf: (p) => (p.sourceCount ?? 3) >= 3 },
      { id: 's3x', inlineGroup: 'pair-s3x-wi', label: 'X', type: 'range', min: -50, max: 150, step: 1, displayUnit: '%', randomMin: 5, randomMax: 95, showIf: (p) => (p.sourceCount ?? 3) >= 3 },
      { id: 's3y', inlineGroup: 'pair-s3x-wi', label: 'Y', type: 'range', min: -50, max: 150, step: 1, displayUnit: '%', randomMin: 5, randomMax: 95, showIf: (p) => (p.sourceCount ?? 3) >= 3 },
      { id: 's3wavelength', label: 'Wavelength', type: 'range', min: 4, max: 200, step: 1, displayUnit: 'mm', randomMin: 14, randomMax: 80, showIf: (p) => (p.sourceCount ?? 3) >= 3 },
      { id: 's3phase', label: 'Phase', type: 'range', min: 0, max: 360, step: 1, displayUnit: 'deg', showIf: (p) => (p.sourceCount ?? 3) >= 3 },
      { id: 's3amplitude', label: 'Amplitude', type: 'range', min: 0, max: 2, step: 0.05, randomMin: 0.5, randomMax: 1.5, showIf: (p) => (p.sourceCount ?? 3) >= 3 },
      { type: 'section', label: 'Source 4', collapsed: true, showIf: (p) => (p.sourceCount ?? 3) >= 4 },
      { id: 's4x', inlineGroup: 'pair-s4x-wi', label: 'X', type: 'range', min: -50, max: 150, step: 1, displayUnit: '%', randomMin: 5, randomMax: 95, showIf: (p) => (p.sourceCount ?? 3) >= 4 },
      { id: 's4y', inlineGroup: 'pair-s4x-wi', label: 'Y', type: 'range', min: -50, max: 150, step: 1, displayUnit: '%', randomMin: 5, randomMax: 95, showIf: (p) => (p.sourceCount ?? 3) >= 4 },
      { id: 's4wavelength', label: 'Wavelength', type: 'range', min: 4, max: 200, step: 1, displayUnit: 'mm', randomMin: 14, randomMax: 80, showIf: (p) => (p.sourceCount ?? 3) >= 4 },
      { id: 's4phase', label: 'Phase', type: 'range', min: 0, max: 360, step: 1, displayUnit: 'deg', showIf: (p) => (p.sourceCount ?? 3) >= 4 },
      { id: 's4amplitude', label: 'Amplitude', type: 'range', min: 0, max: 2, step: 0.05, randomMin: 0.5, randomMax: 1.5, showIf: (p) => (p.sourceCount ?? 3) >= 4 },
      { type: 'section', label: 'Source 5', collapsed: true, showIf: (p) => (p.sourceCount ?? 3) >= 5 },
      { id: 's5x', inlineGroup: 'pair-s5x-wi', label: 'X', type: 'range', min: -50, max: 150, step: 1, displayUnit: '%', randomMin: 5, randomMax: 95, showIf: (p) => (p.sourceCount ?? 3) >= 5 },
      { id: 's5y', inlineGroup: 'pair-s5x-wi', label: 'Y', type: 'range', min: -50, max: 150, step: 1, displayUnit: '%', randomMin: 5, randomMax: 95, showIf: (p) => (p.sourceCount ?? 3) >= 5 },
      { id: 's5wavelength', label: 'Wavelength', type: 'range', min: 4, max: 200, step: 1, displayUnit: 'mm', randomMin: 14, randomMax: 80, showIf: (p) => (p.sourceCount ?? 3) >= 5 },
      { id: 's5phase', label: 'Phase', type: 'range', min: 0, max: 360, step: 1, displayUnit: 'deg', showIf: (p) => (p.sourceCount ?? 3) >= 5 },
      { id: 's5amplitude', label: 'Amplitude', type: 'range', min: 0, max: 2, step: 0.05, randomMin: 0.5, randomMax: 1.5, showIf: (p) => (p.sourceCount ?? 3) >= 5 },
      { type: 'section', label: 'Source 6', collapsed: true, showIf: (p) => (p.sourceCount ?? 3) >= 6 },
      { id: 's6x', inlineGroup: 'pair-s6x-wi', label: 'X', type: 'range', min: -50, max: 150, step: 1, displayUnit: '%', randomMin: 5, randomMax: 95, showIf: (p) => (p.sourceCount ?? 3) >= 6 },
      { id: 's6y', inlineGroup: 'pair-s6x-wi', label: 'Y', type: 'range', min: -50, max: 150, step: 1, displayUnit: '%', randomMin: 5, randomMax: 95, showIf: (p) => (p.sourceCount ?? 3) >= 6 },
      { id: 's6wavelength', label: 'Wavelength', type: 'range', min: 4, max: 200, step: 1, displayUnit: 'mm', randomMin: 14, randomMax: 80, showIf: (p) => (p.sourceCount ?? 3) >= 6 },
      { id: 's6phase', label: 'Phase', type: 'range', min: 0, max: 360, step: 1, displayUnit: 'deg', showIf: (p) => (p.sourceCount ?? 3) >= 6 },
      { id: 's6amplitude', label: 'Amplitude', type: 'range', min: 0, max: 2, step: 0.05, randomMin: 0.5, randomMax: 1.5, showIf: (p) => (p.sourceCount ?? 3) >= 6 },
      { type: 'section', label: 'Source 7', collapsed: true, showIf: (p) => (p.sourceCount ?? 3) >= 7 },
      { id: 's7x', inlineGroup: 'pair-s7x-wi', label: 'X', type: 'range', min: -50, max: 150, step: 1, displayUnit: '%', randomMin: 5, randomMax: 95, showIf: (p) => (p.sourceCount ?? 3) >= 7 },
      { id: 's7y', inlineGroup: 'pair-s7x-wi', label: 'Y', type: 'range', min: -50, max: 150, step: 1, displayUnit: '%', randomMin: 5, randomMax: 95, showIf: (p) => (p.sourceCount ?? 3) >= 7 },
      { id: 's7wavelength', label: 'Wavelength', type: 'range', min: 4, max: 200, step: 1, displayUnit: 'mm', randomMin: 14, randomMax: 80, showIf: (p) => (p.sourceCount ?? 3) >= 7 },
      { id: 's7phase', label: 'Phase', type: 'range', min: 0, max: 360, step: 1, displayUnit: 'deg', showIf: (p) => (p.sourceCount ?? 3) >= 7 },
      { id: 's7amplitude', label: 'Amplitude', type: 'range', min: 0, max: 2, step: 0.05, randomMin: 0.5, randomMax: 1.5, showIf: (p) => (p.sourceCount ?? 3) >= 7 },
      { type: 'section', label: 'Source 8', collapsed: true, showIf: (p) => (p.sourceCount ?? 3) >= 8 },
      { id: 's8x', inlineGroup: 'pair-s8x-wi', label: 'X', type: 'range', min: -50, max: 150, step: 1, displayUnit: '%', randomMin: 5, randomMax: 95, showIf: (p) => (p.sourceCount ?? 3) >= 8 },
      { id: 's8y', inlineGroup: 'pair-s8x-wi', label: 'Y', type: 'range', min: -50, max: 150, step: 1, displayUnit: '%', randomMin: 5, randomMax: 95, showIf: (p) => (p.sourceCount ?? 3) >= 8 },
      { id: 's8wavelength', label: 'Wavelength', type: 'range', min: 4, max: 200, step: 1, displayUnit: 'mm', randomMin: 14, randomMax: 80, showIf: (p) => (p.sourceCount ?? 3) >= 8 },
      { id: 's8phase', label: 'Phase', type: 'range', min: 0, max: 360, step: 1, displayUnit: 'deg', showIf: (p) => (p.sourceCount ?? 3) >= 8 },
      { id: 's8amplitude', label: 'Amplitude', type: 'range', min: 0, max: 2, step: 0.05, randomMin: 0.5, randomMax: 1.5, showIf: (p) => (p.sourceCount ?? 3) >= 8 },
      { type: 'section', label: 'Source 9', collapsed: true, showIf: (p) => (p.sourceCount ?? 3) >= 9 },
      { id: 's9x', inlineGroup: 'pair-s9x-wi', label: 'X', type: 'range', min: -50, max: 150, step: 1, displayUnit: '%', randomMin: 5, randomMax: 95, showIf: (p) => (p.sourceCount ?? 3) >= 9 },
      { id: 's9y', inlineGroup: 'pair-s9x-wi', label: 'Y', type: 'range', min: -50, max: 150, step: 1, displayUnit: '%', randomMin: 5, randomMax: 95, showIf: (p) => (p.sourceCount ?? 3) >= 9 },
      { id: 's9wavelength', label: 'Wavelength', type: 'range', min: 4, max: 200, step: 1, displayUnit: 'mm', randomMin: 14, randomMax: 80, showIf: (p) => (p.sourceCount ?? 3) >= 9 },
      { id: 's9phase', label: 'Phase', type: 'range', min: 0, max: 360, step: 1, displayUnit: 'deg', showIf: (p) => (p.sourceCount ?? 3) >= 9 },
      { id: 's9amplitude', label: 'Amplitude', type: 'range', min: 0, max: 2, step: 0.05, randomMin: 0.5, randomMax: 1.5, showIf: (p) => (p.sourceCount ?? 3) >= 9 },
      { type: 'section', label: 'Source 10', collapsed: true, showIf: (p) => (p.sourceCount ?? 3) >= 10 },
      { id: 's10x', inlineGroup: 'pair-s10x-wi', label: 'X', type: 'range', min: -50, max: 150, step: 1, displayUnit: '%', randomMin: 5, randomMax: 95, showIf: (p) => (p.sourceCount ?? 3) >= 10 },
      { id: 's10y', inlineGroup: 'pair-s10x-wi', label: 'Y', type: 'range', min: -50, max: 150, step: 1, displayUnit: '%', randomMin: 5, randomMax: 95, showIf: (p) => (p.sourceCount ?? 3) >= 10 },
      { id: 's10wavelength', label: 'Wavelength', type: 'range', min: 4, max: 200, step: 1, displayUnit: 'mm', randomMin: 14, randomMax: 80, showIf: (p) => (p.sourceCount ?? 3) >= 10 },
      { id: 's10phase', label: 'Phase', type: 'range', min: 0, max: 360, step: 1, displayUnit: 'deg', showIf: (p) => (p.sourceCount ?? 3) >= 10 },
      { id: 's10amplitude', label: 'Amplitude', type: 'range', min: 0, max: 2, step: 0.05, randomMin: 0.5, randomMax: 1.5, showIf: (p) => (p.sourceCount ?? 3) >= 10 },
      { type: 'section', label: 'Source 11', collapsed: true, showIf: (p) => (p.sourceCount ?? 3) >= 11 },
      { id: 's11x', inlineGroup: 'pair-s11x-wi', label: 'X', type: 'range', min: -50, max: 150, step: 1, displayUnit: '%', randomMin: 5, randomMax: 95, showIf: (p) => (p.sourceCount ?? 3) >= 11 },
      { id: 's11y', inlineGroup: 'pair-s11x-wi', label: 'Y', type: 'range', min: -50, max: 150, step: 1, displayUnit: '%', randomMin: 5, randomMax: 95, showIf: (p) => (p.sourceCount ?? 3) >= 11 },
      { id: 's11wavelength', label: 'Wavelength', type: 'range', min: 4, max: 200, step: 1, displayUnit: 'mm', randomMin: 14, randomMax: 80, showIf: (p) => (p.sourceCount ?? 3) >= 11 },
      { id: 's11phase', label: 'Phase', type: 'range', min: 0, max: 360, step: 1, displayUnit: 'deg', showIf: (p) => (p.sourceCount ?? 3) >= 11 },
      { id: 's11amplitude', label: 'Amplitude', type: 'range', min: 0, max: 2, step: 0.05, randomMin: 0.5, randomMax: 1.5, showIf: (p) => (p.sourceCount ?? 3) >= 11 },
      { type: 'section', label: 'Source 12', collapsed: true, showIf: (p) => (p.sourceCount ?? 3) >= 12 },
      { id: 's12x', inlineGroup: 'pair-s12x-wi', label: 'X', type: 'range', min: -50, max: 150, step: 1, displayUnit: '%', randomMin: 5, randomMax: 95, showIf: (p) => (p.sourceCount ?? 3) >= 12 },
      { id: 's12y', inlineGroup: 'pair-s12x-wi', label: 'Y', type: 'range', min: -50, max: 150, step: 1, displayUnit: '%', randomMin: 5, randomMax: 95, showIf: (p) => (p.sourceCount ?? 3) >= 12 },
      { id: 's12wavelength', label: 'Wavelength', type: 'range', min: 4, max: 200, step: 1, displayUnit: 'mm', randomMin: 14, randomMax: 80, showIf: (p) => (p.sourceCount ?? 3) >= 12 },
      { id: 's12phase', label: 'Phase', type: 'range', min: 0, max: 360, step: 1, displayUnit: 'deg', showIf: (p) => (p.sourceCount ?? 3) >= 12 },
      { id: 's12amplitude', label: 'Amplitude', type: 'range', min: 0, max: 2, step: 0.05, randomMin: 0.5, randomMax: 1.5, showIf: (p) => (p.sourceCount ?? 3) >= 12 },
    ],
    /* w3-gen-b */
    lsystem: [
      { type: 'section', label: 'Grammar' },
      {
        id: 'grammar', label: 'Grammar', type: 'select',
        options: [
          { value: 'tree', label: 'Tree' },
          { value: 'shrub', label: 'Shrub' },
          { value: 'grass', label: 'Grass' },
          { value: 'fern', label: 'Fern' },
          { value: 'dragon', label: 'Dragon Curve' },
          { value: 'hilbert', label: 'Hilbert Curve' },
          { value: 'koch', label: 'Koch Snowflake' },
          { value: 'sierpinski', label: 'Sierpinski Arrowhead' },
          { value: 'custom', label: 'Custom' },
        ],
      },
      { id: 'axiom', label: 'Axiom', type: 'textarea', rows: 1, placeholder: 'F', showIf: (p) => p.grammar === 'custom' },
      { id: 'rules', label: 'Rules', type: 'textarea', rows: 4, placeholder: 'X = 0.5: F[+X]\nX = F[-X]', showIf: (p) => p.grammar === 'custom' },
      { id: 'iterations', label: 'Iterations', type: 'range', min: 1, max: 14, step: 1, randomMin: 4, randomMax: 7 },
      {
        type: 'sectionHint',
        showIf: (p) => Boolean(window.Vectura?.AlgorithmRegistry?.lsystem?.noticeForParams?.(p)),
        text: (p) => window.Vectura?.AlgorithmRegistry?.lsystem?.noticeForParams?.(p)?.message || '',
      },
      { type: 'section', label: 'Turtle' },
      { id: 'angleAdjust', label: 'Angle Adjust', type: 'range', min: -40, max: 40, step: 1, displayUnit: 'deg', randomMin: -10, randomMax: 10 },
      { id: 'angleJitter', label: 'Angle Jitter', type: 'range', min: 0, max: 60, step: 1, displayUnit: 'deg', randomMin: 0, randomMax: 15 },
      { id: 'lengthJitter', label: 'Length Jitter', type: 'range', min: 0, max: 90, step: 1, displayUnit: '%', randomMin: 0, randomMax: 40 },
      { id: 'stepDecay', label: 'Length Decay', type: 'range', min: 0.3, max: 1.2, step: 0.01, randomMin: 0.7, randomMax: 0.95 },
      { id: 'wind', label: 'Wind Bend', type: 'range', min: -45, max: 45, step: 1, displayUnit: 'deg', randomMin: -20, randomMax: 20 },
      { type: 'section', label: 'Taper' },
      { id: 'taperPasses', label: 'Trunk Passes', type: 'range', min: 1, max: 8, step: 1, randomMin: 1, randomMax: 4 },
      { id: 'taper', label: 'Taper by Depth', type: 'range', min: 0, max: 1, step: 0.01, showIf: (p) => (p.taperPasses ?? 1) > 1 },
      { id: 'passGap', label: 'Pass Spacing', type: 'range', min: 0.1, max: 3, step: 0.05, displayUnit: 'mm', showIf: (p) => (p.taperPasses ?? 1) > 1 },
      { type: 'section', label: 'Placement' },
      { id: 'size', label: 'Size', type: 'range', min: 10, max: 100, step: 1, displayUnit: '%' },
      { id: 'ground', label: 'Ground Line', type: 'checkbox', showIf: (p) => ['tree', 'shrub', 'grass', 'fern', 'custom'].includes(p.grammar) },
      { id: 'groundExtent', label: 'Ground Width', type: 'range', min: 50, max: 200, step: 1, displayUnit: '%', showIf: (p) => p.ground === true && ['tree', 'shrub', 'grass', 'fern', 'custom'].includes(p.grammar) },
      { id: 'seed', label: 'Variation (Seed)', type: 'range', min: 0, max: 99999, step: 1, randomMax: 9999 },
    ],
    /* end w3-gen-b */
    /* w2-gen-b */
    diffGrowth: [
      { type: 'section', label: 'Boundary' },
      {
        id: 'boundary', label: 'Boundary', type: 'select',
        options: [
          { value: 'circle', label: 'Circle' },
          { value: 'rectangle', label: 'Rectangle' },
          { value: 'margin', label: 'Page Margin' },
        ],
      },
      { id: 'boundarySize', label: 'Boundary Size', type: 'range', min: 20, max: 100, step: 1, displayUnit: '%', randomMin: 60, randomMax: 100, showIf: (p) => p.boundary !== 'margin' },
      { type: 'section', label: 'Start' },
      {
        id: 'startShape', label: 'Start Curve', type: 'select',
        options: [
          { value: 'loop', label: 'Closed Loop' },
          { value: 'line', label: 'Open Line' },
        ],
      },
      { id: 'startSize', label: 'Start Size', type: 'range', min: 2, max: 100, step: 1, displayUnit: 'mm', randomMin: 6, randomMax: 30 },
      { type: 'section', label: 'Growth' },
      { id: 'iterations', label: 'Growth Iterations', type: 'range', min: 10, max: 1500, step: 10, randomMin: 150, randomMax: 600 },
      { id: 'spacing', label: 'Spacing', type: 'range', min: 0.8, max: 8, step: 0.1, displayUnit: 'mm', randomMin: 1.4, randomMax: 3.5 },
      { id: 'maxNodes', label: 'Max Nodes', type: 'range', min: 200, max: 12000, step: 100, randomMin: 2000, randomMax: 6000 },
      { id: 'growth', label: 'Growth Rate', type: 'range', min: 0, max: 10, step: 0.1, randomMin: 0.5, randomMax: 4 },
      {
        type: 'sectionHint',
        showIf: (p) => Boolean(window.Vectura?.AlgorithmRegistry?.diffGrowth?.noticeForParams?.(p)),
        text: (p) => window.Vectura?.AlgorithmRegistry?.diffGrowth?.noticeForParams?.(p)?.message || '',
      },
      { type: 'section', label: 'Forces' },
      { id: 'attraction', label: 'Attraction', type: 'range', min: 0, max: 1, step: 0.01, randomMin: 0.3, randomMax: 0.8 },
      { id: 'repulsion', label: 'Repulsion', type: 'range', min: 0, max: 2, step: 0.01, randomMin: 0.3, randomMax: 1.2 },
      { id: 'alignment', label: 'Alignment', type: 'range', min: 0, max: 1, step: 0.01, randomMin: 0.1, randomMax: 0.7 },
      { id: 'curl', label: 'Curl Bias', type: 'range', min: -1, max: 1, step: 0.01, randomMin: -0.5, randomMax: 0.5 },
      { id: 'seed', label: 'Variation (Seed)', type: 'range', min: 0, max: 99999, step: 1, randomMax: 9999 },
      { type: 'section', label: 'Noise' },
      { id: 'noiseInfluence', label: 'Noise Influence', type: 'range', min: 0, max: 1, step: 0.01, showIf: (p) => (p.noises || []).some((n) => n.enabled !== false) },
      { type: 'noiseList', source: 'flowfield' },
    ],
    cellMosaic: [
      { type: 'section', label: 'Cells' },
      { id: 'cells', label: 'Cells', type: 'range', min: 8, max: 2500, step: 1, randomMin: 80, randomMax: 500 },
      { id: 'relax', label: 'Relaxation', type: 'range', min: 0, max: 20, step: 1, randomMin: 3, randomMax: 10 },
      { id: 'seed', label: 'Variation (Seed)', type: 'range', min: 0, max: 99999, step: 1, randomMax: 9999 },
      {
        id: 'clip', label: 'Clip To', type: 'select',
        options: [
          { value: 'margin', label: 'Page Margin' },
          { value: 'page', label: 'Page' },
        ],
      },
      { type: 'section', label: 'Size Field' },
      {
        id: 'sizeField', label: 'Size Field', type: 'select',
        options: [
          { value: 'radial', label: 'Radial' },
          { value: 'linear', label: 'Linear' },
          { value: 'noise', label: 'Noise' },
          { value: 'uniform', label: 'Uniform' },
        ],
      },
      { id: 'sizeRatio', label: 'Size Ratio', type: 'range', min: 1, max: 12, step: 0.1, displayUnit: 'x', randomMin: 2, randomMax: 7, showIf: (p) => p.sizeField !== 'uniform' },
      { id: 'invertField', label: 'Invert Field', type: 'checkbox', showIf: (p) => p.sizeField !== 'uniform' },
      { id: 'fieldX', inlineGroup: 'pair-fieldX-cm', label: 'Center X', type: 'range', min: 0, max: 100, step: 1, displayUnit: '%', showIf: (p) => (p.sizeField || 'radial') === 'radial' },
      { id: 'fieldY', inlineGroup: 'pair-fieldX-cm', label: 'Center Y', type: 'range', min: 0, max: 100, step: 1, displayUnit: '%', showIf: (p) => (p.sizeField || 'radial') === 'radial' },
      { id: 'fieldAngle', label: 'Direction', type: 'range', min: 0, max: 360, step: 1, displayUnit: 'deg', showIf: (p) => p.sizeField === 'linear' },
      { id: 'noiseScale', label: 'Default Noise Scale', type: 'range', min: 0.002, max: 0.1, step: 0.001, showIf: (p) => p.sizeField === 'noise' && !(p.noises || []).some((n) => n.enabled !== false) },
      { type: 'section', label: 'Drawing' },
      { id: 'gap', label: 'Gap Between Cells', type: 'range', min: 0, max: 10, step: 0.1, displayUnit: 'mm', randomMin: 0.4, randomMax: 3 },
      { id: 'contours', label: 'Contours Per Cell', type: 'range', min: 1, max: 12, step: 1, randomMin: 1, randomMax: 6 },
      { id: 'contourSpacing', label: 'Contour Spacing', type: 'range', min: 0.3, max: 6, step: 0.1, displayUnit: 'mm', randomMin: 0.6, randomMax: 2.5 },
      { id: 'fillet', label: 'Fillet Radius', type: 'range', min: 0, max: 12, step: 0.1, displayUnit: 'mm', randomMin: 0, randomMax: 5 },
      {
        type: 'sectionHint',
        showIf: (p) => Boolean(window.Vectura?.AlgorithmRegistry?.cellMosaic?.noticeForParams?.(p)),
        text: (p) => window.Vectura?.AlgorithmRegistry?.cellMosaic?.noticeForParams?.(p)?.message || '',
      },
      { type: 'section', label: 'Noise' },
      { type: 'noiseList', source: 'flowfield' },
    ],
    /* end w2-gen-b */
    /* w3-gen-a */
    reactionDiffusion: [
      { type: 'section', label: 'Pattern' },
      {
        id: 'pattern', label: 'Pattern', type: 'select',
        options: [
          { value: 'coral', label: 'Coral' },
          { value: 'maze', label: 'Maze' },
          { value: 'spots', label: 'Spots' },
          { value: 'cells', label: 'Dividing Cells' },
          { value: 'custom', label: 'Custom (Feed / Kill)' },
        ],
      },
      { id: 'feed', label: 'Feed', type: 'range', min: 0.01, max: 0.1, step: 0.0005, showIf: (p) => p.pattern === 'custom' },
      { id: 'kill', label: 'Kill', type: 'range', min: 0.04, max: 0.075, step: 0.0005, showIf: (p) => p.pattern === 'custom' },
      { type: 'section', label: 'Growth' },
      { id: 'iterations', label: 'Iterations', type: 'range', min: 0, max: 12000, step: 50, randomMin: 800, randomMax: 5000 },
      { id: 'resolution', label: 'Resolution', type: 'range', min: 30, max: 300, step: 5, randomMin: 100, randomMax: 220 },
      {
        type: 'sectionHint',
        showIf: (p) => Boolean(window.Vectura?.AlgorithmRegistry?.reactionDiffusion?.noticeForParams?.(p)),
        text: (p) => window.Vectura?.AlgorithmRegistry?.reactionDiffusion?.noticeForParams?.(p)?.message || '',
      },
      { id: 'level', label: 'Contour Level', type: 'range', min: 0.05, max: 0.6, step: 0.01, randomMin: 0.12, randomMax: 0.3 },
      { type: 'section', label: 'Container' },
      {
        id: 'container', label: 'Container', type: 'select',
        options: [
          { value: 'circle', label: 'Circle' },
          { value: 'rectangle', label: 'Rectangle' },
          { value: 'margin', label: 'Page Margin' },
        ],
      },
      { id: 'containerSize', label: 'Container Size', type: 'range', min: 20, max: 100, step: 1, displayUnit: '%', showIf: (p) => p.container !== 'margin' },
      { type: 'section', label: 'Seeds' },
      {
        id: 'seedMode', label: 'Seeds', type: 'select',
        options: [
          { value: 'center', label: 'Center' },
          { value: 'ring', label: 'Ring' },
          { value: 'scatter', label: 'Scatter' },
        ],
      },
      { id: 'seedCount', label: 'Seed Count', type: 'range', min: 1, max: 60, step: 1, randomMin: 3, randomMax: 20, showIf: (p) => p.seedMode !== 'center' },
      { id: 'seedSize', label: 'Seed Size', type: 'range', min: 1, max: 20, step: 0.5, randomMin: 2, randomMax: 6 },
      { id: 'seed', label: 'Variation (Seed)', type: 'range', min: 0, max: 99999, step: 1, randomMax: 9999 },
    ],
    noiseTorus: [
      { type: 'section', label: 'Shape' },
      { id: 'majorRadius', label: 'Major Radius', type: 'range', min: 5, max: 200, step: 1, displayUnit: 'mm', randomMin: 40, randomMax: 70 },
      { id: 'minorRadius', label: 'Minor Radius', type: 'range', min: 2, max: 150, step: 1, displayUnit: 'mm', randomMin: 10, randomMax: 35 },
      { id: 'size', label: 'Fit to Page', type: 'range', min: 20, max: 100, step: 1, displayUnit: '%' },
      { type: 'section', label: 'Rings' },
      {
        id: 'ringDirection', label: 'Ring Direction', type: 'select',
        options: [
          { value: 'tube', label: 'Tube Rings (cross-sections)' },
          { value: 'parallel', label: 'Parallel Rings (around)' },
        ],
      },
      { id: 'ringCount', label: 'Ring Count', type: 'range', min: 3, max: 400, step: 1, randomMin: 30, randomMax: 120 },
      { id: 'ringSamples', label: 'Samples Per Ring', type: 'range', min: 24, max: 480, step: 4 },
      {
        type: 'sectionHint',
        showIf: (p) => Boolean(window.Vectura?.AlgorithmRegistry?.noiseTorus?.noticeForParams?.(p)),
        text: (p) => window.Vectura?.AlgorithmRegistry?.noiseTorus?.noticeForParams?.(p)?.message || '',
      },
      { type: 'section', label: 'Rotation' },
      { id: 'rotX', label: 'Tilt (X)', type: 'range', min: -180, max: 180, step: 1, displayUnit: 'deg', randomMin: 20, randomMax: 80 },
      { id: 'rotY', label: 'Turn (Y)', type: 'range', min: -180, max: 180, step: 1, displayUnit: 'deg' },
      { id: 'rotZ', label: 'Roll (Z)', type: 'range', min: -180, max: 180, step: 1, displayUnit: 'deg' },
      {
        id: 'hiddenBack', label: 'Hidden Back', type: 'select',
        options: [
          { value: 'remove', label: 'Remove' },
          { value: 'show', label: 'Show' },
        ],
      },
      { type: 'section', label: 'Noise' },
      { id: 'noiseAmount', label: 'Noise Amount', type: 'range', min: 0, max: 1.5, step: 0.01, randomMin: 0.1, randomMax: 0.8 },
      { id: 'noiseScale', label: 'Default Noise Scale', type: 'range', min: 0.005, max: 0.5, step: 0.005, showIf: (p) => !(p.noises || []).some((n) => n.enabled !== false) },
      { id: 'seed', label: 'Variation (Seed)', type: 'range', min: 0, max: 99999, step: 1, randomMax: 9999 },
      { type: 'noiseList', source: 'flowfield' },
    ],
    /* end w3-gen-a */
    text: [
      { id: 'text', label: 'Text', type: 'textarea', rows: 2, placeholder: 'Type your text…' },
      {
        id: 'font',
        label: 'Font',
        type: 'fontPicker',
        // Built-in single-stroke faces; the picker adds a Google Fonts tab that
        // traces any web family's glyph outlines into pen paths.
        builtins: [
          { value: 'sans', label: 'Vectura Sans' },
          { value: 'italic', label: 'Vectura Italic' },
          { value: 'condensed', label: 'Condensed' },
          { value: 'wide', label: 'Wide' },
          { value: 'oblique', label: 'Backslant' },
        ],
      },
      {
        id: 'align',
        label: 'Align',
        type: 'select',
        options: [
          { value: 'left', label: 'Left' },
          { value: 'center', label: 'Center' },
          { value: 'right', label: 'Right' },
        ],
      },
      { id: 'fitToFrame', label: 'Fit to Frame', type: 'checkbox' },
      { id: 'fillRatio', label: 'Frame Fill', type: 'range', min: 0.3, max: 1, step: 0.02, showIf: (p) => p.fitToFrame !== false },
      { id: 'fontSize', label: 'Size', type: 'range', min: 4, max: 160, step: 1, showIf: (p) => p.fitToFrame === false },
      { id: 'tracking', label: 'Letter Spacing', type: 'range', min: -4, max: 24, step: 0.5 },
      { id: 'lineHeight', label: 'Line Height', type: 'range', min: 0.8, max: 3, step: 0.05 },
      { id: 'offsetX', inlineGroup: 'pair-offsetX-6', label: 'Offset X', type: 'range', min: -200, max: 200, step: 1 },
      { id: 'offsetY', inlineGroup: 'pair-offsetX-6', label: 'Offset Y', type: 'range', min: -200, max: 200, step: 1 },
      { id: 'jitter', label: 'Hand Jitter', type: 'range', min: 0, max: 3, step: 0.05 },
      // ── Outline ──────────────────────────────────────────────────────────
      { type: 'section', label: 'Outline' },
      { id: 'outlineStroke', label: 'Stroke Outline', type: 'checkbox', infoKey: 'text.outlineStroke' },
      { id: 'outlineThickness', label: 'Outline Weight', type: 'range', min: 1, max: 6, step: 1, showIf: (p) => p.outlineStroke !== false, infoKey: 'text.outlineThickness' },
      {
        id: 'thickeningMode',
        label: 'Thickening Mode',
        type: 'select',
        options: [
          { value: 'parallel', label: 'Parallel' },
          { value: 'sinusoidal', label: 'Sinusoidal' },
          { value: 'snake', label: 'Snake' },
        ],
        showIf: (p) => p.outlineStroke !== false && (p.outlineThickness ?? 1) > 1,
        infoKey: 'text.thickeningMode',
      },
      // Ink Overlap drives the banded bold's pass spacing — penW·(1−overlap) —
      // so heavier built-in weights plot gapless with the physical pen. Only the
      // monoline face's parallel (clean-bold) engine reads it.
      {
        id: 'inkOverlap',
        label: 'Ink Overlap %',
        type: 'range',
        min: 0,
        max: 60,
        step: 5,
        showIf: (p) => p.outlineStroke !== false
          && !(window.Vectura.GoogleFonts && window.Vectura.GoogleFonts.isWebFontKey(p.font))
          && (p.thickeningMode ?? 'parallel') === 'parallel'
          && ((p.outlineThickness ?? 1) > 1 || (p.fontWeight ?? 'Regular') !== 'Regular'),
        infoKey: 'text.inkOverlap',
      },
      // Merge Overlaps welds kerned/overlapping glyph contours into clean
      // non-crossing outlines (web faces only — single-stroke faces have no
      // closed contours to union). It flattens to straight polygons, so it
      // supersedes the native-bezier outline; the Bezier/Smoothness controls
      // below only surface when merge is off.
      { id: 'mergeOverlaps', label: 'Merge Overlaps', type: 'checkbox', showIf: (p) => !!(window.Vectura.GoogleFonts && window.Vectura.GoogleFonts.isWebFontKey(p.font)), infoKey: 'text.mergeOverlaps' },
      // Native glyph beziers + smoothness only apply to traced web-font outlines,
      // and only when merge is off (a merged outline is straight polygons).
      { id: 'bezierOutline', label: 'Bezier Curves', type: 'checkbox', showIf: (p) => p.mergeOverlaps === false && !!(window.Vectura.GoogleFonts && window.Vectura.GoogleFonts.isWebFontKey(p.font)), infoKey: 'text.bezierOutline' },
      { id: 'smoothing', label: 'Smoothness', type: 'range', min: 0, max: 6, step: 0.5, showIf: (p) => p.mergeOverlaps === false && !!(window.Vectura.GoogleFonts && window.Vectura.GoogleFonts.isWebFontKey(p.font)), infoKey: 'text.smoothing' },
      {
        id: 'plotOrder',
        label: 'Plot Order',
        type: 'select',
        options: [
          { value: 'leftToRight', label: 'Left → Right' },
          { value: 'natural', label: 'Natural' },
        ],
        infoKey: 'text.plotOrder',
      },
      // ── Fill (web outline faces only — built-in stroke faces have no interior) ─
      { type: 'section', label: 'Fill' },
      { id: 'fillEnabled', label: 'Enable Fill', type: 'checkbox', showIf: (p) => !!(window.Vectura.GoogleFonts && window.Vectura.GoogleFonts.isWebFontKey(p.font)), infoKey: 'text.fillEnabled' },
      ...(window.Vectura.FillPanel?.buildFillControlDefs({
        typeParam: 'fillType',
        densityParam: 'fillDensity',
        angleParam: 'fillAngle',
        amplitudeParam: 'fillAmplitude',
        paddingParam: 'fillPadding',
        dotSizeParam: 'fillDotSize',
        shiftXParam: 'fillShiftX',
        shiftYParam: 'fillShiftY',
        showIfBase: (p) => p.fillEnabled === true && !!(window.Vectura.GoogleFonts && window.Vectura.GoogleFonts.isWebFontKey(p.font)),
        descKeyPrefix: 'fill',
      }) || []),
    ],
    grid: [
      { id: 'rows', label: 'Rows', type: 'range', min: 2, max: 60, step: 1, infoKey: 'grid.rows' },
      { id: 'cols', label: 'Cols', type: 'range', min: 2, max: 60, step: 1, infoKey: 'grid.cols' },
      { id: 'distortion', label: 'Distortion', type: 'range', min: 0, max: 40, step: 1, infoKey: 'grid.distortion' },
      { type: 'noiseList' },
      { id: 'chaos', label: 'Chaos', type: 'range', min: 0, max: 10, step: 0.1, infoKey: 'grid.chaos' },
      {
        id: 'type',
        label: 'Mode',
        type: 'select',
        options: [
          { value: 'warp', label: 'Warp' },
          { value: 'shift', label: 'Shift' },
        ],
        infoKey: 'grid.type',
      },
    ],
    phylla: [
      {
        id: 'shapeType',
        label: 'Shape',
        type: 'select',
        options: [
          { value: 'circle', label: 'Circle' },
          { value: 'polygon', label: 'Polygon' },
        ],
        infoKey: 'phylla.shapeType',
      },
      { id: 'count', label: 'Count', type: 'range', min: 100, max: 2000, step: 50, infoKey: 'phylla.count' },
      { id: 'spacing', label: 'Spacing', type: 'range', min: 1, max: 10, step: 0.1, infoKey: 'phylla.spacing' },
      {
        id: 'angleStr',
        label: 'Angle',
        type: 'angle',
        min: 0,
        max: 360,
        step: 0.01,
        displayUnit: '°',
        infoKey: 'phylla.angleStr',
      },
      { id: 'divergence', label: 'Divergence', type: 'range', min: 0.5, max: 2.5, step: 0.1, infoKey: 'phylla.divergence' },
      { id: 'noiseInf', label: 'Noise Infl.', type: 'range', min: 0, max: 20, step: 1, infoKey: 'phylla.noiseInf' },
      { type: 'noiseList' },
      { id: 'dotSize', label: 'Dot Size', type: 'range', min: 0.5, max: 3, step: 0.1, infoKey: 'phylla.dotSize' },
      {
        id: 'sides',
        label: 'Sides',
        type: 'range',
        min: 3,
        max: 100,
        step: 1,
        infoKey: 'phylla.sides',
        showIf: (params) => params.shapeType === 'polygon',
      },
      {
        id: 'sideJitter',
        label: 'Side Jitter',
        type: 'range',
        min: 0,
        max: 20,
        step: 1,
        infoKey: 'phylla.sideJitter',
        showIf: (params) => params.shapeType === 'polygon',
      },
    ],
    boids: [
      { id: 'count', label: 'Agents', type: 'range', min: 10, max: 300, step: 10, infoKey: 'boids.count' },
      { id: 'steps', label: 'Duration', type: 'range', min: 50, max: 400, step: 10, infoKey: 'boids.steps' },
      { id: 'speed', label: 'Speed', type: 'range', min: 0.5, max: 6, step: 0.1, infoKey: 'boids.speed' },
      { id: 'sepDist', label: 'Separation', type: 'range', min: 5, max: 60, step: 1, infoKey: 'boids.sepDist' },
      { id: 'alignDist', label: 'Alignment', type: 'range', min: 5, max: 80, step: 1, infoKey: 'boids.alignDist' },
      { id: 'cohDist', label: 'Cohesion', type: 'range', min: 5, max: 80, step: 1, infoKey: 'boids.cohDist' },
      { id: 'force', label: 'Steer Force', type: 'range', min: 0.01, max: 0.3, step: 0.01, infoKey: 'boids.force' },
      { id: 'sepWeight', label: 'Separation Weight', type: 'range', min: 0, max: 3, step: 0.1, infoKey: 'boids.sepWeight' },
      { id: 'alignWeight', label: 'Alignment Weight', type: 'range', min: 0, max: 3, step: 0.1, infoKey: 'boids.alignWeight' },
      { id: 'cohWeight', label: 'Cohesion Weight', type: 'range', min: 0, max: 3, step: 0.1, infoKey: 'boids.cohWeight' },
      {
        id: 'mode',
        label: 'Mode',
        type: 'select',
        options: [
          { value: 'birds', label: 'Birds' },
          { value: 'fish', label: 'Fish' },
        ],
        infoKey: 'boids.mode',
      },
    ],
    attractor: [
      {
        id: 'type',
        label: 'Type',
        type: 'select',
        options: [
          { value: 'lorenz', label: 'Lorenz' },
          { value: 'aizawa', label: 'Aizawa' },
        ],
        infoKey: 'attractor.type',
      },
      { id: 'scale', label: 'Scale', type: 'range', min: 1, max: 10, step: 0.1, infoKey: 'attractor.scale' },
      { id: 'iter', label: 'Iterations', type: 'range', min: 300, max: 5000, step: 100, infoKey: 'attractor.iter' },
      { id: 'sigma', label: 'Sigma', type: 'range', min: 1, max: 30, step: 0.1, infoKey: 'attractor.sigma', showIf: (p) => (p.type || 'lorenz') === 'lorenz' },
      { id: 'rho', label: 'Rho', type: 'range', min: 5, max: 50, step: 0.1, infoKey: 'attractor.rho', showIf: (p) => (p.type || 'lorenz') === 'lorenz' },
      { id: 'beta', label: 'Beta', type: 'range', min: 0.5, max: 5, step: 0.1, infoKey: 'attractor.beta', showIf: (p) => (p.type || 'lorenz') === 'lorenz' },
      { id: 'dt', label: 'Time Step', type: 'range', min: 0.002, max: 0.03, step: 0.001, infoKey: 'attractor.dt' },
    ],
    hyphae: [
      { id: 'sources', label: 'Sources', type: 'range', min: 1, max: 10, step: 1, infoKey: 'hyphae.sources' },
      { id: 'steps', label: 'Growth Steps', type: 'range', min: 20, max: 200, step: 10, infoKey: 'hyphae.steps' },
      { id: 'branchProb', label: 'Branch Prob', type: 'range', min: 0, max: 0.2, step: 0.01, infoKey: 'hyphae.branchProb' },
      { id: 'angleVar', label: 'Wiggle', type: 'range', min: 0, max: 2.0, step: 0.1, infoKey: 'hyphae.angleVar' },
      { id: 'segLen', label: 'Segment Len', type: 'range', min: 1, max: 8, step: 0.1, infoKey: 'hyphae.segLen' },
      { id: 'maxBranches', label: 'Max Branches', type: 'range', min: 100, max: 3000, step: 50, infoKey: 'hyphae.maxBranches' },
    ],
    shapePack: [
      {
        id: 'shape',
        label: 'Shape',
        type: 'select',
        options: [
          { value: 'circle', label: 'Circle' },
          { value: 'polygon', label: 'Polygon' },
        ],
        infoKey: 'shapePack.shape',
      },
      { id: 'count', label: 'Max Count', type: 'range', min: 20, max: 800, step: 20, infoKey: 'shapePack.count' },
      {
        id: 'radiusRange',
        label: 'Radius Range',
        type: 'rangeDual',
        min: 0.5,
        max: 200,
        step: 0.5,
        minKey: 'minR',
        maxKey: 'maxR',
        displayUnit: 'mm',
        infoKey: 'shapePack.radiusRange',
      },
      { id: 'padding', label: 'Padding', type: 'range', min: 0, max: 10, step: 0.5, infoKey: 'shapePack.padding' },
      { id: 'attempts', label: 'Attempts', type: 'range', min: 100, max: 5000, step: 100, infoKey: 'shapePack.attempts' },
      { id: 'segments', label: 'Segments', type: 'range', min: 3, max: 64, step: 1, infoKey: 'shapePack.segments' },
      { id: 'rotationStep', label: 'Rotation Step', type: 'range', min: -30, max: 30, step: 1, infoKey: 'shapePack.rotationStep', showIf: (p) => p.shape === 'polygon' },
      {
        id: 'perspectiveType',
        label: 'Perspective',
        type: 'select',
        options: [
          { value: 'none', label: 'None' },
          { value: 'vertical', label: 'Vertical' },
          { value: 'horizontal', label: 'Horizontal' },
          { value: 'radial', label: 'Radial' },
        ],
        infoKey: 'shapePack.perspectiveType',
      },
      { id: 'perspective', label: 'Perspective Amt', type: 'range', min: -1, max: 1, step: 0.05, infoKey: 'shapePack.perspective', showIf: (p) => (p.perspectiveType || 'none') !== 'none' },
      { id: 'perspectiveX', inlineGroup: 'pair-perspectiveX-7', label: 'Perspective X', type: 'range', min: -200, max: 200, step: 5, infoKey: 'shapePack.perspectiveX', showIf: (p) => (p.perspectiveType || 'none') !== 'none' },
      { id: 'perspectiveY', inlineGroup: 'pair-perspectiveX-7', label: 'Perspective Y', type: 'range', min: -200, max: 200, step: 5, infoKey: 'shapePack.perspectiveY', showIf: (p) => (p.perspectiveType || 'none') !== 'none' },
    ],
    horizon: [
      { type: 'section', label: 'Perspective' },
      { id: 'horizonHeight', label: 'Horizon Height', type: 'range', min: 0, max: 100, step: 1 },
      { id: 'vanishingPointX', label: 'Vanishing Point X', type: 'range', min: 0, max: 100, step: 1 },
      { type: 'section', label: 'Plane Density' },
      { id: 'horizontalLines', label: 'Horizontal Lines', type: 'range', min: 1, max: 120, step: 1 },
      { id: 'convergenceLines', label: 'Convergence Lines', type: 'range', min: 0, max: 120, step: 1 },
      { id: 'linkDensities', label: 'Link Densities', type: 'checkbox' },
      { type: 'section', label: 'Plane Spacing' },
      {
        id: 'horizontalSpacingMode',
        label: 'Horizontal Spacing',
        type: 'select',
        options: [
          { value: 'even', label: 'Even' },
          { value: 'perspective', label: 'Perspective' },
          { value: 'bias', label: 'Bias' },
        ],
      },
      { id: 'horizontalSpacingBias', label: 'Horizontal Bias', type: 'range', min: -100, max: 100, step: 1 },
      {
        id: 'convergenceSpacingMode',
        label: 'Convergence Spacing',
        type: 'select',
        options: [
          { value: 'even', label: 'Even' },
          { value: 'perspective', label: 'Perspective' },
          { value: 'bias', label: 'Bias' },
        ],
      },
      { id: 'convergenceSpacingBias', label: 'Convergence Bias', type: 'range', min: -100, max: 100, step: 1 },
      { id: 'fanReach', label: 'Fan Reach', type: 'range', min: 0, max: 100, step: 1 },
      { type: 'section', label: 'Terrain Shape' },
      { id: 'terrainDepth', label: 'Terrain Depth', type: 'range', min: 0, max: 100, step: 1 },
      { id: 'terrainHeight', label: 'Terrain Height', type: 'range', min: 0, max: 100, step: 1 },
      { id: 'floorHeight', label: 'Floor Height', type: 'range', min: -100, max: 100, step: 1 },
      { id: 'skylineRelief', label: 'Skyline Relief', type: 'range', min: 0, max: 100, step: 1 },
      { type: 'section', label: 'Center Region' },
      { id: 'centerWidth', label: 'Width', type: 'range', min: 0, max: 100, step: 1 },
      { id: 'centerSoftness', label: 'Edge Softness', type: 'range', min: 0, max: 100, step: 1 },
      { id: 'centerCompress', label: 'Compress at Horizon', type: 'range', min: 0, max: 100, step: 1 },
      { id: 'centerDepth', label: 'Depth', type: 'range', min: 0, max: 100, step: 1 },
      { id: 'shoulderLift', label: 'Shoulder Lift', type: 'range', min: 0, max: 100, step: 1 },
      { id: 'ridgeSharpness', label: 'Ridge Sharpness', type: 'range', min: 0, max: 100, step: 1 },
      { id: 'centerNoiseDampening', label: 'Noise Dampening', type: 'range', min: 0, max: 100, step: 1, presentation: 'centerBand' },
      { type: 'section', label: 'Terrain Noise' },
      { id: 'terrainNoiseEnabled', label: 'Enable Mountain Surface', type: 'checkbox' },
      { id: 'mountainAmplitude', label: 'Mountain Amplitude', type: 'range', min: 0, max: 100, step: 1 },
      { id: 'noiseMirror', label: 'Noise Mirror', type: 'range', min: 0, max: 100, step: 1 },
      { type: 'section', label: 'Additional Noises' },
      { type: 'noiseList' },
    ],
    terrain: [
      { type: 'section', label: 'Presets' },
      {
        id: 'preset',
        label: 'Style Preset',
        type: 'select',
        options: TERRAIN_PRESET_OPTIONS,
        infoKey: 'terrain.preset',
      },
      { type: 'section', label: 'Perspective' },
      {
        id: 'perspectiveMode',
        label: 'Perspective Mode',
        type: 'select',
        options: [
          { value: 'orthographic', label: 'Top-down (orthographic)' },
          { value: 'one-point', label: 'One-point' },
          { value: 'one-point-landscape', label: 'One-point with Landscape Horizon' },
          { value: 'two-point', label: 'Two-point' },
          { value: 'isometric', label: 'Isometric' },
          { value: 'free-3d', label: 'Free 3D (X/Y/Z rotation)' },
        ],
        infoKey: 'terrain.perspectiveMode',
      },
      {
        id: 'horizonHeight',
        label: 'Horizon Height',
        type: 'range',
        min: 0,
        max: 100,
        step: 1,
        infoKey: 'terrain.horizonHeight',
        showIf: (p) => p.perspectiveMode === 'one-point' || p.perspectiveMode === 'one-point-landscape' || p.perspectiveMode === 'two-point',
      },
      {
        id: 'vanishingPointX',
        label: 'Vanishing Point X',
        type: 'range',
        min: 0,
        max: 100,
        step: 1,
        infoKey: 'terrain.vanishingPointX',
        showIf: (p) => p.perspectiveMode === 'one-point' || p.perspectiveMode === 'one-point-landscape',
      },
      {
        id: 'vpLeftX',
        label: 'Left VP X',
        type: 'range',
        min: 0,
        max: 100,
        step: 1,
        infoKey: 'terrain.vpLeftX',
        showIf: (p) => p.perspectiveMode === 'two-point',
      },
      {
        id: 'vpRightX',
        label: 'Right VP X',
        type: 'range',
        min: 0,
        max: 100,
        step: 1,
        infoKey: 'terrain.vpRightX',
        showIf: (p) => p.perspectiveMode === 'two-point',
      },
      {
        id: 'isoAngle',
        label: 'Isometric Angle',
        type: 'range',
        min: 15,
        max: 60,
        step: 1,
        displayUnit: '°',
        infoKey: 'terrain.isoAngle',
        showIf: (p) => p.perspectiveMode === 'isometric',
      },
      {
        id: 'depthCompression',
        label: 'Depth Compression',
        type: 'range',
        min: 0,
        max: 100,
        step: 1,
        infoKey: 'terrain.depthCompression',
        // Only the three PINHOLE modes read this (it drives the depth exponent in the
        // vanishing-point projector). Orthographic uses Depth Scale, isometric uses the
        // isometric angle, and free-3d routes through the Geometry3D camera entirely —
        // all three return from project() before the exponent is ever applied. The old
        // `!== 'orthographic'` gate therefore showed a control that does nothing in two
        // of the six modes.
        showIf: (p) => p.perspectiveMode === 'one-point' || p.perspectiveMode === 'one-point-landscape' || p.perspectiveMode === 'two-point',
      },
      {
        id: 'depthScale',
        label: 'Depth Scale',
        type: 'range',
        min: 1,
        max: 200,
        step: 1,
        infoKey: 'terrain.depthScale',
        showIf: (p) => p.perspectiveMode === 'orthographic',
      },
      // Free 3D view — orbit the terrain through the shared Geometry3D engine.
      { type: 'section', label: '3D View', showIf: (p) => p.perspectiveMode === 'free-3d' },
      { id: 'projection', label: 'Projection', type: 'select', options: [{ value: 'orthographic', label: 'Orthographic' }, { value: 'perspective', label: 'Perspective' }], infoKey: 'terrain.projection', showIf: (p) => p.perspectiveMode === 'free-3d' },
      { id: 'cameraDistance', label: 'Camera Distance', type: 'range', min: 1, max: 2000, step: 10, infoKey: 'terrain.cameraDistance', showIf: (p) => p.perspectiveMode === 'free-3d' && p.projection === 'perspective', livePreview: true },
      { id: 'focalLength', label: 'Perspective Strength', type: 'range', min: 1, max: 1500, step: 10, infoKey: 'terrain.focalLength', showIf: (p) => p.perspectiveMode === 'free-3d' && p.projection === 'perspective', livePreview: true },
      // Industry-standard axis naming (Photoshop/After Effects/Blender):
      // Rotate X tips toward/away (pitch), Rotate Y turns left/right (yaw),
      // Rotate Z spins in the canvas plane (roll). Param ids are unchanged so
      // saved presets keep deserializing.
      { id: 'pitch', label: 'Rotate X', type: 'range', min: -180, max: 180, step: 1, displayUnit: '°', infoKey: 'terrain.pitch', showIf: (p) => p.perspectiveMode === 'free-3d', livePreview: true },
      { id: 'yaw', label: 'Rotate Y', type: 'range', min: -180, max: 180, step: 1, displayUnit: '°', infoKey: 'terrain.yaw', showIf: (p) => p.perspectiveMode === 'free-3d', livePreview: true },
      { id: 'roll', label: 'Rotate Z', type: 'range', min: -180, max: 180, step: 1, displayUnit: '°', infoKey: 'terrain.roll', showIf: (p) => p.perspectiveMode === 'free-3d', livePreview: true },
      { id: 'topWidth', label: 'Top Width', type: 'range', min: 1, max: 10, step: 0.1, displayUnit: '×', infoKey: 'terrain.topWidth', showIf: (p) => p.perspectiveMode === 'free-3d', livePreview: true },
      { type: 'section', label: 'Depth & Resolution' },
      { id: 'depthSlices', label: 'Depth Slices', type: 'range', min: 10, max: 300, step: 1, infoKey: 'terrain.depthSlices' },
      { id: 'xResolution', label: 'X Resolution', type: 'range', min: 40, max: 600, step: 5, infoKey: 'terrain.xResolution' },
      { id: 'occlusion', label: 'Hidden-Line Removal', type: 'checkbox', infoKey: 'terrain.occlusion' },
      { type: 'section', label: 'Mountains' },
      { id: 'mountainAmplitude', label: 'Mountain Amplitude', type: 'range', min: 0, max: 100, step: 1, infoKey: 'terrain.mountainAmplitude' },
      { id: 'mountainFrequency', label: 'Mountain Frequency', type: 'range', min: 0.001, max: 0.05, step: 0.001, infoKey: 'terrain.mountainFrequency' },
      { id: 'mountainOctaves', label: 'Octaves', type: 'range', min: 1, max: 8, step: 1, infoKey: 'terrain.mountainOctaves' },
      { id: 'mountainLacunarity', label: 'Lacunarity', type: 'range', min: 1.5, max: 3.0, step: 0.05, infoKey: 'terrain.mountainLacunarity' },
      { id: 'mountainGain', label: 'Gain', type: 'range', min: 0.3, max: 0.7, step: 0.01, infoKey: 'terrain.mountainGain' },
      { id: 'peakSharpness', label: 'Peak Sharpness', type: 'range', min: 1.0, max: 4.0, step: 0.05, infoKey: 'terrain.peakSharpness' },
      { type: 'section', label: 'Valleys' },
      { id: 'valleyCount', label: 'Valley Count', type: 'range', min: 0, max: 8, step: 1, infoKey: 'terrain.valleyCount' },
      { id: 'valleyDepth', label: 'Valley Depth', type: 'range', min: 0, max: 100, step: 1, infoKey: 'terrain.valleyDepth', showIf: (p) => (p.valleyCount ?? 0) > 0 },
      { id: 'valleyWidth', label: 'Valley Width', type: 'range', min: 5, max: 50, step: 1, infoKey: 'terrain.valleyWidth', showIf: (p) => (p.valleyCount ?? 0) > 0 },
      { id: 'valleyShape', label: 'V → U Profile', type: 'range', min: 0, max: 1, step: 0.01, infoKey: 'terrain.valleyShape', showIf: (p) => (p.valleyCount ?? 0) > 0 },
      { id: 'valleyMeander', label: 'Valley Meander', type: 'range', min: 0, max: 100, step: 1, infoKey: 'terrain.valleyMeander', showIf: (p) => (p.valleyCount ?? 0) > 0 },
      { type: 'section', label: 'Rivers' },
      { id: 'riversEnabled', label: 'Enable Rivers', type: 'checkbox', infoKey: 'terrain.riversEnabled' },
      { id: 'riverCount', label: 'River Count', type: 'range', min: 1, max: 6, step: 1, infoKey: 'terrain.riverCount', showIf: (p) => p.riversEnabled === true },
      { id: 'riverWidth', label: 'River Width', type: 'range', min: 1, max: 10, step: 0.5, infoKey: 'terrain.riverWidth', showIf: (p) => p.riversEnabled === true },
      { id: 'riverDepth', label: 'River Depth', type: 'range', min: 0, max: 30, step: 1, infoKey: 'terrain.riverDepth', showIf: (p) => p.riversEnabled === true },
      { id: 'riverMeander', label: 'River Meander', type: 'range', min: 0, max: 100, step: 1, infoKey: 'terrain.riverMeander', showIf: (p) => p.riversEnabled === true },
      { type: 'section', label: 'Oceans' },
      { id: 'oceansEnabled', label: 'Enable Oceans', type: 'checkbox', infoKey: 'terrain.oceansEnabled' },
      { id: 'waterLevel', label: 'Water Level', type: 'range', min: 0, max: 100, step: 1, infoKey: 'terrain.waterLevel', showIf: (p) => p.oceansEnabled === true },
      { id: 'drawCoastline', label: 'Draw Coastline', type: 'checkbox', infoKey: 'terrain.drawCoastline', showIf: (p) => p.oceansEnabled === true },
      { type: 'section', label: 'Additional Noises' },
      { type: 'noiseList' },
      // Shading & Lines — only meaningful for the engine-backed free-3d view, so
      // every control (incl. the section header) is gated on perspectiveMode. The
      // shared "Hidden Lines" select is trimmed to Remove/Dash here: on an open
      // heightfield "back-face only" has no meaning (the master Hidden-Line Removal
      // checkbox already governs on/off).
      ...buildShadingControls(SHADING_CAPS.terrain).map((ctrl) => {
        const self = ctrl.showIf;
        const trimmed = ctrl.id === 'hiddenLineMode'
          ? { ...ctrl, options: ctrl.options.filter((o) => o.value === 'remove' || o.value === 'dash') }
          : ctrl;
        return { ...trimmed, showIf: (p) => p.perspectiveMode === 'free-3d' && (self ? self(p) : true) };
      }),
    ],
  };

  /* w3-gen-e */
  CONTROL_DEFS.conformal = [
    { type: 'section', label: 'Map' },
    {
      id: 'mapType',
      label: 'Complex Map',
      type: 'select',
      options: [
        { value: 'bipolar', label: 'Bipolar (two foci)' },
        { value: 'elliptic', label: 'Elliptic (confocal ellipses)' },
        { value: 'logPolar', label: 'Log-Polar (spirals)' },
        { value: 'power', label: 'Power (z to the n)' },
        { value: 'inverse', label: 'Inverse (1 / z)' },
      ],
    },
    { id: 'scale', label: 'Scale', type: 'range', min: 2, max: 200, step: 1, displayUnit: 'mm', randomMin: 20, randomMax: 70, livePreview: true },
    { id: 'extent', label: 'Grid Extent', type: 'range', min: 0.3, max: 8, step: 0.1, randomMin: 1.5, randomMax: 4, livePreview: true },
    { id: 'twist', label: 'Spiral Twist', type: 'range', min: -2, max: 2, step: 0.05, showIf: (p) => p.mapType === 'logPolar', livePreview: true },
    { id: 'exponent', label: 'Power n', type: 'range', min: 0.25, max: 6, step: 0.05, showIf: (p) => p.mapType === 'power', livePreview: true },
    { id: 'rotation', label: 'Rotation', type: 'angle', min: -180, max: 180, step: 1, displayUnit: '\u00b0', livePreview: true },
    { id: 'offsetX', label: 'Center X', type: 'range', min: -150, max: 150, step: 1, displayUnit: 'mm', livePreview: true },
    { id: 'offsetY', label: 'Center Y', type: 'range', min: -100, max: 100, step: 1, displayUnit: 'mm', livePreview: true },
    { type: 'section', label: 'Lines' },
    {
      id: 'output',
      label: 'Draw',
      type: 'select',
      options: [
        { value: 'lines', label: 'Grid Lines' },
        { value: 'dashes', label: 'Field Dashes' },
      ],
    },
    { id: 'uLines', label: 'Ring Lines', type: 'range', min: 1, max: 80, step: 1, randomMin: 8, randomMax: 30, showIf: (p) => p.output !== 'dashes', livePreview: true },
    { id: 'vLines', label: 'Arc Lines', type: 'range', min: 0, max: 80, step: 1, randomMin: 6, randomMax: 30, livePreview: true },
    { id: 'focusDensity', label: 'Focus Density', type: 'range', min: 0, max: 1, step: 0.05, randomMin: 0, randomMax: 0.8, livePreview: true },
    {
      type: 'sectionHint',
      showIf: (p) => Boolean(window.Vectura?.AlgorithmRegistry?.conformal?.noticeForParams?.(p)),
      text: (p) => window.Vectura?.AlgorithmRegistry?.conformal?.noticeForParams?.(p)?.message || '',
    },
    { id: 'dashFamily', label: 'Dashes Follow', type: 'select', showIf: (p) => p.output === 'dashes', options: [{ value: 'u', label: 'Ring Direction' }, { value: 'v', label: 'Arc Direction' }] },
    { id: 'dashRows', label: 'Dash Rows', type: 'range', min: 1, max: 120, step: 1, showIf: (p) => p.output === 'dashes', livePreview: true },
    { id: 'dashCols', label: 'Dash Columns', type: 'range', min: 1, max: 160, step: 1, showIf: (p) => p.output === 'dashes', livePreview: true },
    { id: 'dashLength', label: 'Dash Length', type: 'range', min: 0.4, max: 40, step: 0.2, displayUnit: 'mm', showIf: (p) => p.output === 'dashes', livePreview: true },
    { type: 'section', label: 'Clip' },
    {
      id: 'clip',
      label: 'Clip To',
      type: 'select',
      options: [{ value: 'disc', label: 'Disc' }, { value: 'page', label: 'Page' }],
    },
    { id: 'clipRadius', label: 'Disc Radius', type: 'range', min: 5, max: 200, step: 1, displayUnit: 'mm', showIf: (p) => p.clip !== 'page', livePreview: true },
    { id: 'familyPens', label: 'One Pen per Family', type: 'checkbox' },
  ];
  /* end w3-gen-e */

  /* w2-gen-d */
  CONTROL_DEFS.scaleTess = [
    { type: 'section', label: 'Tiles' },
    {
      id: 'mode',
      label: 'Tile Mode',
      type: 'select',
      options: [
        { value: 'scales', label: 'Fish Scales' },
        { value: 'fans', label: 'Wave Fans' },
        { value: 'hexFan', label: 'Hex String Fan' },
      ],
    },
    { id: 'tileSize', label: 'Tile Size', type: 'range', min: 6, max: 80, step: 1, displayUnit: 'mm', randomMin: 12, randomMax: 36, livePreview: true },
    { id: 'rowStagger', label: 'Row Stagger', type: 'range', min: 0, max: 1, step: 0.05, randomMin: 0, randomMax: 1, livePreview: true },
    {
      type: 'sectionHint',
      showIf: (p) => Boolean(window.Vectura?.AlgorithmRegistry?.scaleTess?.noticeForParams?.(p)),
      text: (p) => window.Vectura?.AlgorithmRegistry?.scaleTess?.noticeForParams?.(p)?.message || '',
    },
    { type: 'section', label: 'Scales and Fans', showIf: (p) => p.mode !== 'hexFan' },
    { id: 'arcsPerTile', label: 'Arcs per Tile', type: 'range', min: 1, max: 10, step: 1, randomMin: 3, randomMax: 7, showIf: (p) => p.mode !== 'hexFan', livePreview: true },
    {
      id: 'baseCurve',
      label: 'Scale Shape',
      type: 'select',
      showIf: (p) => p.mode !== 'hexFan',
      options: [
        { value: 'round', label: 'Round' },
        { value: 'pointed', label: 'Pointed' },
      ],
    },
    { id: 'fanSweep', label: 'Fan Sweep', type: 'range', min: 40, max: 360, step: 5, displayUnit: '\u00b0', randomMin: 120, randomMax: 220, showIf: (p) => p.mode !== 'hexFan', livePreview: true },
    { id: 'fanRibs', label: 'Fan Ribs', type: 'range', min: 0, max: 16, step: 1, showIf: (p) => p.mode === 'fans', livePreview: true },
    {
      id: 'occlusionOrder',
      label: 'Occlusion Order',
      type: 'select',
      showIf: (p) => p.mode !== 'hexFan',
      options: [
        { value: 'topDown', label: 'Top Rows in Front' },
        { value: 'bottomUp', label: 'Bottom Rows in Front' },
        { value: 'off', label: 'No Hiding (Overlap)' },
      ],
    },
    { id: 'dotRing', label: 'Dotted Outer Ring', type: 'checkbox', showIf: (p) => p.mode !== 'hexFan' },
    { id: 'dotSize', label: 'Dot Size', type: 'range', min: 0.2, max: 3, step: 0.1, displayUnit: 'mm', showIf: (p) => p.mode !== 'hexFan' && Boolean(p.dotRing), livePreview: true },
    { id: 'dotCount', label: 'Dots per Ring', type: 'range', min: 4, max: 60, step: 1, showIf: (p) => p.mode !== 'hexFan' && Boolean(p.dotRing), livePreview: true },
    { type: 'section', label: 'Hex String Fan', showIf: (p) => p.mode === 'hexFan' },
    { id: 'threads', label: 'Threads per Fan', type: 'range', min: 3, max: 60, step: 1, randomMin: 8, randomMax: 24, showIf: (p) => p.mode === 'hexFan', livePreview: true },
    { id: 'fansPerTile', label: 'Fans per Tile', type: 'range', min: 1, max: 3, step: 1, showIf: (p) => p.mode === 'hexFan', livePreview: true },
    {
      id: 'fanTurn',
      label: 'Fan Turn per Tile',
      type: 'select',
      showIf: (p) => p.mode === 'hexFan',
      options: [
        { value: 0, label: 'None' },
        { value: 60, label: '60\u00b0 (Pinwheel)' },
        { value: 120, label: '120\u00b0' },
        { value: 180, label: '180\u00b0' },
        { value: 240, label: '240\u00b0' },
        { value: 300, label: '300\u00b0' },
      ],
    },
    { type: 'section', label: 'Pens' },
    { id: 'penCycle', label: 'Pen Cycle', type: 'range', min: 1, max: 4, step: 1, randomMin: 1, randomMax: 4, livePreview: true },
    { type: 'section', label: 'Erosion' },
    { id: 'erosion', label: 'Erosion', type: 'range', min: 0, max: 1, step: 0.01, randomMin: 0, randomMax: 0.7, livePreview: true },
    { id: 'erosionAngle', label: 'Erosion Direction', type: 'range', min: 0, max: 360, step: 5, displayUnit: '\u00b0', showIf: (p) => (p.erosion || 0) > 0, livePreview: true },
    { id: 'erosionNoise', label: 'Erosion Noise Mix', type: 'range', min: 0, max: 1, step: 0.05, showIf: (p) => (p.erosion || 0) > 0, livePreview: true },
    { type: 'noiseList' },
  ];
  /* end w2-gen-d */

  /* w3-gen-d */
  const ISO_PENS = [{ value: 1, label: 'Pen 1' }, { value: 2, label: 'Pen 2' }, { value: 3, label: 'Pen 3' }, { value: 4, label: 'Pen 4' }];
  const ISO_FILLS = [{ value: 0, label: 'Outline Only' }, { value: 1, label: 'Light (every 3rd line)' }, { value: 2, label: 'Medium (every 2nd line)' }, { value: 3, label: 'Full' }];
  CONTROL_DEFS.isoVoxel = [
    { type: 'section', label: 'Blocks' },
    {
      id: 'mode',
      label: 'Occupancy Rule',
      type: 'select',
      options: [
        { value: 'noise', label: 'Noise Heightfield' },
        { value: 'radial', label: 'Radial Tower' },
        { value: 'nested', label: 'Nested Rooms' },
      ],
    },
    { id: 'gridSize', label: 'Grid Size', type: 'range', min: 4, max: 28, step: 1, randomMin: 8, randomMax: 18, livePreview: true },
    { id: 'maxHeight', label: 'Max Height', type: 'range', min: 1, max: 24, step: 1, randomMin: 4, randomMax: 12, livePreview: true },
    {
      type: 'sectionHint',
      showIf: (p) => Boolean(window.Vectura?.AlgorithmRegistry?.isoVoxel?.noticeForParams?.(p)),
      text: (p) => window.Vectura?.AlgorithmRegistry?.isoVoxel?.noticeForParams?.(p)?.message || '',
    },
    { id: 'fill', label: 'Fill', type: 'range', min: 0.05, max: 1, step: 0.01, randomMin: 0.35, randomMax: 0.8, showIf: (p) => p.mode === 'noise', livePreview: true },
    { id: 'radialFalloff', label: 'Tower Falloff', type: 'range', min: 0.2, max: 4, step: 0.05, showIf: (p) => p.mode === 'radial', livePreview: true },
    { id: 'radialNoise', label: 'Tower Noise', type: 'range', min: 0, max: 1, step: 0.05, showIf: (p) => p.mode === 'radial', livePreview: true },
    { id: 'ringWidth', label: 'Wall Thickness', type: 'range', min: 1, max: 6, step: 1, showIf: (p) => p.mode === 'nested', livePreview: true },
    { id: 'ringGap', label: 'Gap between Rooms', type: 'range', min: 0, max: 6, step: 1, showIf: (p) => p.mode === 'nested', livePreview: true },
    { id: 'ringDrop', label: 'Height Drop per Room', type: 'range', min: -4, max: 6, step: 1, showIf: (p) => p.mode === 'nested', livePreview: true },
    { id: 'doorway', label: 'Doorways', type: 'checkbox', showIf: (p) => p.mode === 'nested' },
    { id: 'doorWidth', label: 'Doorway Width', type: 'range', min: 1, max: 5, step: 1, showIf: (p) => p.mode === 'nested' && p.doorway !== false, livePreview: true },
    { type: 'section', label: 'Erosion and Bands' },
    { id: 'erosion', label: 'Erosion Holes', type: 'range', min: 0, max: 0.9, step: 0.01, randomMin: 0, randomMax: 0.5, livePreview: true },
    { id: 'erosionNoise', label: 'Erosion Noise Mix', type: 'range', min: 0, max: 1, step: 0.05, showIf: (p) => (p.erosion || 0) > 0, livePreview: true },
    { id: 'bandHeight', label: 'Band Height', type: 'range', min: 1, max: 12, step: 1, showIf: (p) => (p.bandShift || 0) !== 0, livePreview: true },
    { id: 'bandShift', label: 'Band Shift', type: 'range', min: -4, max: 4, step: 1, livePreview: true },
    { type: 'section', label: 'View' },
    { id: 'sizePct', label: 'Size', type: 'range', min: 10, max: 200, step: 1, displayUnit: '%', livePreview: true },
    { id: 'offsetX', label: 'Offset X', type: 'range', min: -150, max: 150, step: 1, displayUnit: 'mm', livePreview: true },
    { id: 'offsetY', label: 'Offset Y', type: 'range', min: -150, max: 150, step: 1, displayUnit: 'mm', livePreview: true },
    { type: 'section', label: 'Hatching' },
    {
      id: 'hatchMode',
      label: 'Hatch Mode',
      type: 'select',
      options: [
        { value: 'perFace', label: 'Per Face (own angle and pen)' },
        { value: 'shared', label: 'Shared Screen Hatch' },
      ],
    },
    { id: 'hatchSpacing', label: 'Hatch Spacing', type: 'range', min: 0.3, max: 8, step: 0.1, displayUnit: 'mm', randomMin: 0.8, randomMax: 2.5, livePreview: true },
    { id: 'sharedAngle', label: 'Shared Hatch Angle', type: 'range', min: 0, max: 180, step: 1, displayUnit: '\u00b0', showIf: (p) => p.hatchMode === 'shared', livePreview: true },
    { id: 'topAngle', label: 'Top Face Angle', type: 'range', min: 0, max: 180, step: 1, displayUnit: '\u00b0', showIf: (p) => p.hatchMode !== 'shared', livePreview: true },
    { id: 'leftAngle', label: 'Left Face Angle', type: 'range', min: 0, max: 180, step: 1, displayUnit: '\u00b0', showIf: (p) => p.hatchMode !== 'shared', livePreview: true },
    { id: 'rightAngle', label: 'Right Face Angle', type: 'range', min: 0, max: 180, step: 1, displayUnit: '\u00b0', showIf: (p) => p.hatchMode !== 'shared', livePreview: true },
    { id: 'topFill', label: 'Top Face Tone', type: 'select', options: ISO_FILLS },
    { id: 'leftFill', label: 'Left Face Tone', type: 'select', options: ISO_FILLS },
    { id: 'rightFill', label: 'Right Face Tone', type: 'select', options: ISO_FILLS },
    { id: 'shadeFaces', label: 'Full Tone for Faces in Shadow', type: 'checkbox' },
    { id: 'outline', label: 'Draw Edges', type: 'checkbox' },
    { type: 'section', label: 'Pens' },
    { id: 'topPen', label: 'Top Face Pen', type: 'select', options: ISO_PENS },
    { id: 'leftPen', label: 'Left Face Pen', type: 'select', options: ISO_PENS },
    { id: 'rightPen', label: 'Right Face Pen', type: 'select', options: ISO_PENS },
    { id: 'shadowPen', label: 'Shadow Pen', type: 'select', options: ISO_PENS, showIf: (p) => p.castShadow !== false },
    { id: 'outlinePen', label: 'Edge Pen', type: 'select', options: ISO_PENS, showIf: (p) => p.outline !== false },
    { type: 'section', label: 'Light and Shadow' },
    { id: 'castShadow', label: 'Cast Shadow on Ground', type: 'checkbox' },
    { id: 'lightAzimuth', label: 'Light Direction', type: 'range', min: 0, max: 360, step: 5, displayUnit: '\u00b0', livePreview: true },
    { id: 'lightElevation', label: 'Light Height', type: 'range', min: 8, max: 80, step: 1, displayUnit: '\u00b0', livePreview: true },
    { id: 'shadowAngle', label: 'Shadow Hatch Angle', type: 'range', min: 0, max: 180, step: 1, displayUnit: '\u00b0', showIf: (p) => p.castShadow !== false && p.hatchMode !== 'shared', livePreview: true },
    { type: 'noiseList' },
  ];
  /* end w3-gen-d */

  CONTROL_DEFS.stitch = [
    { type: 'section', label: 'Guide Curves' },
    {
      id: 'curveType',
      label: 'Curve Type',
      type: 'select',
      options: [
        { value: 'linePair', label: 'Line Pair' },
        { value: 'circle', label: 'Circle' },
        { value: 'twoArcs', label: 'Two Arcs' },
        { value: 'circleLine', label: 'Circle + Line' },
        { value: 'polygon', label: 'Polygon Edges' },
      ],
    },
    { id: 'sides', label: 'Sides', type: 'range', min: 3, max: 16, step: 1, showIf: (p) => p.curveType === 'polygon', livePreview: true },
    { id: 'spread', label: 'Spread', type: 'range', min: 10, max: 180, step: 1, displayUnit: '\u00b0', showIf: (p) => p.curveType === 'linePair' || p.curveType === 'twoArcs', livePreview: true },
    { id: 'guideSize', label: 'Size', type: 'range', min: 10, max: 150, step: 1, displayUnit: '%', livePreview: true },
    { id: 'guideRotation', label: 'Rotation', type: 'angle', min: -180, max: 180, step: 1, displayUnit: '\u00b0', livePreview: true },
    { id: 'guideX', label: 'Position X', type: 'range', min: -150, max: 150, step: 1, displayUnit: 'mm', livePreview: true },
    { id: 'guideY', label: 'Position Y', type: 'range', min: -150, max: 150, step: 1, displayUnit: 'mm', livePreview: true },
    { id: 'showGuides', label: 'Show Guide Curves', type: 'checkbox' },
    { type: 'section', label: 'Threads' },
    { id: 'points', label: 'Points', type: 'range', min: 4, max: 720, step: 1, livePreview: true },
    { id: 'step', label: 'Step', type: 'range', min: -60, max: 60, step: 0.5, livePreview: true },
    { id: 'offset', label: 'Offset', type: 'range', min: -360, max: 360, step: 1, livePreview: true },
    { id: 'threadSkip', label: 'Thread Skip', type: 'range', min: 0, max: 12, step: 1, livePreview: true },
    {
      type: 'sectionHint',
      text: 'Too many threads: lower Points or Repeats, or raise Thread Skip.',
      showIf: (p) => {
        const m = (window.Vectura || {}).StitchMath;
        return !!m && m.estimateThreads(p) > m.MAX_THREADS;
      },
    },
    { type: 'section', label: 'Repeat' },
    { id: 'repeats', label: 'Repeats', type: 'range', min: 1, max: 24, step: 1, livePreview: true },
    { id: 'repeatRotation', label: 'Repeat Rotation', type: 'angle', min: -180, max: 180, step: 1, displayUnit: '\u00b0', showIf: (p) => (p.repeats || 1) > 1, livePreview: true },
  ];

  /* w2-workflow */
  CONTROL_DEFS.curveShape = [
    { type: 'section', label: 'Shape' },
    {
      id: 'kind',
      label: 'Shape',
      type: 'select',
      options: [
        { value: 'star', label: 'Star' },
        { value: 'heart', label: 'Heart' },
        { value: 'rose', label: 'Rose' },
      ],
    },
    { id: 'points', label: 'Points', type: 'range', min: 3, max: 24, step: 1, showIf: (p) => p.kind === 'star', livePreview: true },
    { id: 'innerRatio', label: 'Inner Radius', type: 'range', min: 0.05, max: 0.98, step: 0.01, showIf: (p) => p.kind === 'star', livePreview: true },
    { id: 'heartWidth', label: 'Width', type: 'range', min: 40, max: 160, step: 1, displayUnit: '%', showIf: (p) => p.kind === 'heart', livePreview: true },
    { id: 'petals', label: 'Petals', type: 'range', min: 1, max: 12, step: 1, showIf: (p) => p.kind === 'rose', livePreview: true },
    { id: 'petalDenominator', label: 'Petal Denominator', type: 'range', min: 1, max: 8, step: 1, showIf: (p) => p.kind === 'rose', livePreview: true },
    { id: 'size', label: 'Size', type: 'range', min: 10, max: 150, step: 1, displayUnit: '%', livePreview: true },
    { id: 'shapeRotation', label: 'Rotation', type: 'angle', min: -180, max: 180, step: 1, displayUnit: '\u00b0', livePreview: true },
  ];
  /* end w2-workflow */

  CONTROL_DEFS.moire = [
    { type: 'section', label: 'Fields' },
    { id: 'fieldCount', label: 'Fields', type: 'range', min: 2, max: 4, step: 1, livePreview: true },
    {
      id: 'lineType',
      label: 'Line Type',
      type: 'select',
      options: [
        { value: 'lines', label: 'Parallel Lines' },
        { value: 'circles', label: 'Concentric Circles' },
      ],
    },
    { id: 'spacing', label: 'Line Spacing', type: 'range', min: 0.8, max: 12, step: 0.1, displayUnit: 'mm', livePreview: true },
    { id: 'spacingStep', label: 'Spacing per Field', type: 'range', min: -30, max: 30, step: 1, displayUnit: '%', livePreview: true },
    {
      type: 'sectionHint',
      text: 'Too many lines: raise Line Spacing or lower Fields.',
      showIf: (p) => {
        const m = (window.Vectura || {}).MoireMath;
        return !!m && m.estimateLines(p, 297, 210) > m.MAX_LINES;
      },
    },
    { id: 'angle', label: 'Angle', type: 'angle', min: -90, max: 90, step: 1, displayUnit: '\u00b0', showIf: (p) => p.lineType !== 'circles', livePreview: true },
    { id: 'angleStep', label: 'Angle per Field', type: 'range', min: -30, max: 30, step: 0.5, displayUnit: '\u00b0', livePreview: true },
    { id: 'circleShift', label: 'Center Shift per Field', type: 'range', min: 0, max: 80, step: 1, displayUnit: 'mm', showIf: (p) => p.lineType === 'circles', livePreview: true },
    { type: 'section', label: 'Warp' },
    { id: 'warpAmp', label: 'Warp Amplitude', type: 'range', min: 0, max: 40, step: 0.5, displayUnit: 'mm', livePreview: true },
    { id: 'warpFreq', label: 'Warp Frequency', type: 'range', min: 0, max: 20, step: 0.5, livePreview: true },
    { id: 'phaseStep', label: 'Phase per Field', type: 'range', min: 0, max: 360, step: 1, displayUnit: '\u00b0', livePreview: true },
    { id: 'fieldPens', label: 'One Pen per Field', type: 'checkbox' },
    { type: 'noiseList' },
  ];

  /* w3-gen-c */
  CONTROL_DEFS.codeSketch = [
    { type: 'section', label: 'Sketch' },
    { type: 'codeSketch' },
    { type: 'section', label: 'Limits' },
    {
      type: 'sectionHint',
      showIf: (p) => Boolean(window.Vectura?.AlgorithmRegistry?.codeSketch?.noticeForParams?.(p)),
      text: (p) => window.Vectura?.AlgorithmRegistry?.codeSketch?.noticeForParams?.(p)?.message || '',
    },
    { id: 'seed', label: 'Variation (Seed)', type: 'range', min: 0, max: 99999, step: 1, randomMax: 9999 },
    { id: 'timeoutMs', label: 'Time Limit', type: 'range', min: 200, max: 30000, step: 100, displayUnit: 'ms' },
    { id: 'maxPaths', label: 'Path Cap', type: 'range', min: 10, max: 50000, step: 10 },
    { id: 'maxPointsK', label: 'Point Cap', type: 'range', min: 5, max: 1000, step: 5, displayUnit: 'k' },
  ];
  /* end w3-gen-c */
  /* w3-gen-e: Perspective tunnel mode of Moire. Curtain controls hide in tunnel mode; the noise list stays last. */
  {
    const curtainOnly = (def) => {
      const self = def.showIf;
      return { ...def, showIf: (p) => p.moireMode !== 'tunnel' && (self ? self(p) : true) };
    };
    const tunnelOnly = (def) => ({ ...def, showIf: (p) => p.moireMode === 'tunnel' && (def.showIf ? def.showIf(p) : true) });
    const noiseDef = CONTROL_DEFS.moire[CONTROL_DEFS.moire.length - 1];
    const curtain = CONTROL_DEFS.moire.slice(0, -1).map(curtainOnly);
    CONTROL_DEFS.moire = [
      {
        id: 'moireMode',
        label: 'Moire Mode',
        type: 'select',
        options: [
          { value: 'curtain', label: 'Curtain (line fields)' },
          { value: 'tunnel', label: 'Perspective Tunnel' },
        ],
      },
      ...curtain,
      ...[
        { type: 'section', label: 'Tunnel' },
        { id: 'tunnelSlices', label: 'Slices', type: 'range', min: 2, max: 40, step: 1, randomMin: 8, randomMax: 24, livePreview: true },
        { id: 'tunnelDepth', label: 'Far End Size', type: 'range', min: 1, max: 90, step: 1, displayUnit: '%', randomMin: 5, randomMax: 40, livePreview: true },
        { id: 'tunnelPerspective', label: 'Depth Spacing', type: 'range', min: 0.3, max: 3, step: 0.05, livePreview: true },
        { id: 'tunnelFrame', label: 'Frame Size', type: 'range', min: 20, max: 160, step: 1, displayUnit: '%', livePreview: true },
        { id: 'tunnelVpX', label: 'Vanishing Point X', type: 'range', min: -150, max: 150, step: 1, displayUnit: 'mm', livePreview: true },
        { id: 'tunnelVpY', label: 'Vanishing Point Y', type: 'range', min: -100, max: 100, step: 1, displayUnit: 'mm', livePreview: true },
        { id: 'tunnelSliceLines', label: 'Draw Slice Frames', type: 'checkbox' },
        { type: 'section', label: 'Wall Hatching' },
        {
          id: 'tunnelHatch',
          label: 'Hatch Style',
          type: 'select',
          options: [
            { value: 'angled', label: 'Angled per Wall' },
            { value: 'depth', label: 'Converging to Vanishing Point' },
          ],
        },
        { id: 'tunnelSpacing', label: 'Hatch Spacing', type: 'range', min: 0.4, max: 12, step: 0.1, displayUnit: 'mm', livePreview: true },
        { id: 'tunnelAngle', label: 'First Wall Angle', type: 'angle', min: -90, max: 90, step: 1, displayUnit: '\u00b0', showIf: (p) => p.tunnelHatch !== 'depth', livePreview: true },
        { id: 'tunnelAngleStep', label: 'Angle per Wall', type: 'range', min: -90, max: 90, step: 1, displayUnit: '\u00b0', showIf: (p) => p.tunnelHatch !== 'depth', livePreview: true },
        { id: 'tunnelMisregister', label: 'Misregistration', type: 'range', min: 0, max: 6, step: 0.1, displayUnit: 'mm', livePreview: true },
        {
          type: 'sectionHint',
          text: 'Too many hatch lines: raise Hatch Spacing or lower Slices.',
          showIf: (p) => {
            const g = window.Vectura?.AlgorithmRegistry?.moire;
            return Boolean(g && g.tunnelWouldTrim && g.tunnelWouldTrim(p));
          },
        },
        { type: 'section', label: 'Tunnel Warp' },
        { id: 'tunnelWarp', label: 'Bend Amount', type: 'range', min: 0, max: 120, step: 1, displayUnit: 'mm', livePreview: true },
        { id: 'tunnelWarpWaves', label: 'Bend Waves', type: 'range', min: 0, max: 6, step: 0.5, showIf: (p) => Number(p.tunnelWarp) > 0, livePreview: true },
        { id: 'tunnelWarpAngle', label: 'Bend Direction', type: 'angle', min: -180, max: 180, step: 1, displayUnit: '\u00b0', showIf: (p) => Number(p.tunnelWarp) > 0, livePreview: true },
      ].map(tunnelOnly),
      noiseDef,
    ];
  }
  /* end w3-gen-e */

  /* w2-gen-c */
  CONTROL_DEFS.marbling = [
    { type: 'section', label: 'Gestures' },
    { type: 'marblingGestures' },
    { type: 'section', label: 'Resample' },
    {
      type: 'sectionHint',
      showIf: (p) => Boolean(window.Vectura?.AlgorithmRegistry?.marbling?.noticeForParams?.(p)),
      text: (p) => window.Vectura?.AlgorithmRegistry?.marbling?.noticeForParams?.(p)?.message || '',
    },
    { id: 'segment', label: 'Resample Step', type: 'range', min: 0.3, max: 6, step: 0.1, displayUnit: 'mm', livePreview: true },
  ];

  CONTROL_DEFS.radialRays = [
    { type: 'section', label: 'Hole and Tilt' },
    { id: 'centerX', label: 'Center X', type: 'range', min: -150, max: 150, step: 1, displayUnit: 'mm', livePreview: true },
    { id: 'centerY', label: 'Center Y', type: 'range', min: -150, max: 150, step: 1, displayUnit: 'mm', livePreview: true },
    { id: 'holeRadius', label: 'Hole Radius', type: 'range', min: 0, max: 120, step: 0.5, displayUnit: 'mm', livePreview: true },
    { id: 'showHole', label: 'Draw Hole Outline', type: 'checkbox' },
    { id: 'tilt', label: 'Tilt', type: 'range', min: 0, max: 80, step: 1, displayUnit: '°', livePreview: true },
    { id: 'tiltDirection', label: 'Tilt Direction', type: 'angle', min: -180, max: 180, step: 1, displayUnit: '°', showIf: (p) => (p.tilt || 0) > 0, livePreview: true },
    { type: 'section', label: 'Rings' },
    { id: 'ringCount', label: 'Rings', type: 'range', min: 1, max: 24, step: 1, livePreview: true },
    { id: 'spokeCount', label: 'Spokes', type: 'range', min: 3, max: 360, step: 1, livePreview: true },
    { id: 'spokeStep', label: 'Spokes per Ring', type: 'range', min: -30, max: 60, step: 1, livePreview: true },
    { id: 'stagger', label: 'Angular Stagger', type: 'range', min: 0, max: 100, step: 1, displayUnit: '%', livePreview: true },
    { id: 'rayLength', label: 'Ray Length', type: 'range', min: 1, max: 60, step: 0.5, displayUnit: 'mm', livePreview: true },
    { id: 'lengthGrowth', label: 'Length Growth', type: 'range', min: -30, max: 60, step: 1, displayUnit: '%', livePreview: true },
    {
      id: 'gapLaw',
      label: 'Gap Law',
      type: 'select',
      options: [
        { value: 'constant', label: 'Constant' },
        { value: 'linear', label: 'Linear' },
        { value: 'geometric', label: 'Geometric' },
      ],
    },
    { id: 'ringGap', label: 'Ring Gap', type: 'range', min: 0, max: 40, step: 0.5, displayUnit: 'mm', livePreview: true },
    { id: 'gapGrowth', label: 'Gap Growth', type: 'range', min: -5, max: 60, step: 0.5, showIf: (p) => p.gapLaw && p.gapLaw !== 'constant', livePreview: true },
    {
      type: 'sectionHint',
      text: 'Too many rays: lower Spokes, Rings, Dashes or Instances.',
      showIf: (p) => {
        const m = (window.Vectura || {}).RadialRaysMath;
        return !!m && m.estimatePaths(p) > m.MAX_PATHS;
      },
    },
    { type: 'section', label: 'Dashes' },
    { id: 'dashCount', label: 'Dashes per Ray', type: 'range', min: 1, max: 8, step: 1, livePreview: true },
    { id: 'dashGap', label: 'Dash Gap', type: 'range', min: 0, max: 90, step: 1, displayUnit: '%', showIf: (p) => (p.dashCount || 1) > 1, livePreview: true },
    { type: 'section', label: 'Wave' },
    { id: 'waveAmp', label: 'Wave Amplitude', type: 'range', min: 0, max: 40, step: 0.5, displayUnit: 'mm', livePreview: true },
    { id: 'waveCycles', label: 'Wave Cycles', type: 'range', min: 0.25, max: 12, step: 0.25, showIf: (p) => (p.waveAmp || 0) > 0, livePreview: true },
    { id: 'waveGrow', label: 'Wave Growth', type: 'range', min: 0, max: 4, step: 0.1, showIf: (p) => (p.waveAmp || 0) > 0, livePreview: true },
    { id: 'waveSpread', label: 'Phase per Ray', type: 'range', min: -90, max: 90, step: 1, displayUnit: '°', showIf: (p) => (p.waveAmp || 0) > 0, livePreview: true },
    { type: 'section', label: 'Arch' },
    { id: 'archMode', label: 'Arch Mode', type: 'checkbox' },
    { id: 'archSweep', label: 'Sweep', type: 'range', min: 10, max: 360, step: 1, displayUnit: '°', showIf: (p) => !!p.archMode, livePreview: true },
    { id: 'archCenter', label: 'Arch Direction', type: 'angle', min: -180, max: 180, step: 1, displayUnit: '°', showIf: (p) => !!p.archMode, livePreview: true },
    { type: 'section', label: 'Halo' },
    { id: 'haloRings', label: 'Halo Rings', type: 'range', min: 0, max: 8, step: 1, livePreview: true },
    { id: 'haloLength', label: 'Halo Length', type: 'range', min: 1, max: 60, step: 0.5, displayUnit: 'mm', showIf: (p) => (p.haloRings || 0) > 0, livePreview: true },
    { id: 'haloJitter', label: 'Halo Ragged', type: 'range', min: 0, max: 100, step: 1, displayUnit: '%', showIf: (p) => (p.haloRings || 0) > 0, livePreview: true },
    { id: 'haloDensity', label: 'Halo Density', type: 'range', min: 20, max: 400, step: 5, displayUnit: '%', showIf: (p) => (p.haloRings || 0) > 0, livePreview: true },
    { type: 'section', label: 'Instances' },
    { id: 'instances', label: 'Instances', type: 'range', min: 1, max: 8, step: 1, livePreview: true },
    { id: 'instanceOffsetX', label: 'Offset X', type: 'range', min: -100, max: 100, step: 1, displayUnit: 'mm', showIf: (p) => (p.instances || 1) > 1, livePreview: true },
    { id: 'instanceOffsetY', label: 'Offset Y', type: 'range', min: -100, max: 100, step: 1, displayUnit: 'mm', showIf: (p) => (p.instances || 1) > 1, livePreview: true },
    { id: 'instanceScale', label: 'Scale per Instance', type: 'range', min: -40, max: 100, step: 1, displayUnit: '%', showIf: (p) => (p.instances || 1) > 1, livePreview: true },
    { id: 'instanceRotation', label: 'Rotation per Instance', type: 'angle', min: -180, max: 180, step: 1, displayUnit: '°', showIf: (p) => (p.instances || 1) > 1, livePreview: true },
    { type: 'section', label: 'Outer Edge Noise' },
    { id: 'noiseRings', label: 'Noisy Outer Rings', type: 'range', min: 0, max: 24, step: 1, livePreview: true },
    { type: 'noiseList' },
  ];
  /* end w2-gen-c */
  /* w2-gen-a */
  CONTROL_DEFS.truchet = [
    { type: 'section', label: 'Tiles' },
    {
      id: 'tileSet',
      label: 'Tile Set',
      type: 'select',
      options: [
        { value: 'smith', label: 'Smith Quarter Arcs' },
        { value: 'nested', label: 'Nested Arcs' },
        { value: 'diagonal', label: 'Diagonal' },
        { value: 'woven', label: 'Woven Ribbons' },
        { value: 'hex', label: 'Hexagon Lattice' },
        { value: 'triangle', label: 'Triangle Lattice' },
      ],
    },
    { id: 'tileSize', label: 'Tile Size', type: 'range', min: 3, max: 60, step: 0.5, displayUnit: 'mm', livePreview: true },
    {
      type: 'sectionHint',
      text: 'Too many tiles: raise Tile Size.',
      showIf: (p) => {
        const m = (window.Vectura || {}).TruchetMath;
        return !!m && m.estimateTiles(p, 297, 210) > m.MAX_TILES;
      },
    },
    { id: 'arcLines', label: 'Lines per Arc', type: 'range', min: 1, max: 5, step: 1, showIf: (p) => (p.tileSet === 'nested' || p.tileSet === 'hex' || p.tileSet === 'triangle') && !p.tubeMode, livePreview: true },
    { id: 'lineGap', label: 'Line Gap', type: 'range', min: 1, max: 20, step: 0.5, displayUnit: '%', showIf: (p) => (p.tileSet === 'nested' || p.tileSet === 'hex' || p.tileSet === 'triangle') && !p.tubeMode && (p.arcLines || 1) > 1, livePreview: true },
    { id: 'weaveMix', label: 'Weave Share', type: 'range', min: 0, max: 100, step: 1, displayUnit: '%', showIf: (p) => p.tileSet === 'hex', livePreview: true },
    { type: 'section', label: 'Tube Mode' },
    { id: 'tubeMode', label: 'Draw Tracks as Tubes', type: 'checkbox', showIf: (p) => p.tileSet !== 'woven' },
    { id: 'tubeWidth', label: 'Tube Width', type: 'range', min: 4, max: 40, step: 1, displayUnit: '%', showIf: (p) => p.tubeMode || p.tileSet === 'woven', livePreview: true },
    { id: 'crossGap', label: 'Crossing Gap', type: 'range', min: 0, max: 20, step: 0.5, displayUnit: '%', showIf: (p) => p.tileSet === 'woven' || (p.tileSet === 'hex' && (p.weaveMix || 0) > 0), livePreview: true },
    { type: 'section', label: 'Placement' },
    {
      id: 'placement',
      label: 'Placement Field',
      type: 'select',
      options: [
        { value: 'random', label: 'Random' },
        { value: 'stripes', label: 'Stripes' },
        { value: 'radial', label: 'Radial' },
        { value: 'wave', label: 'Wave' },
        { value: 'noise', label: 'Noise Rack' },
      ],
    },
    { id: 'fieldScale', label: 'Field Period', type: 'range', min: 8, max: 300, step: 1, displayUnit: 'mm', showIf: (p) => ['stripes', 'radial', 'wave'].includes(p.placement), livePreview: true },
    { id: 'fieldAngle', label: 'Field Angle', type: 'angle', min: -180, max: 180, step: 1, displayUnit: '\u00b0', showIf: (p) => p.placement === 'stripes' || p.placement === 'wave', livePreview: true },
    { id: 'fieldWarp', label: 'Wave Depth', type: 'range', min: 0, max: 200, step: 1, displayUnit: '%', showIf: (p) => p.placement === 'wave', livePreview: true },
    { id: 'fieldBias', label: 'Variant Bias', type: 'range', min: -50, max: 50, step: 1, displayUnit: '%', showIf: (p) => p.placement !== 'random', livePreview: true },
    { id: 'fieldMix', label: 'Random Mix', type: 'range', min: 0, max: 100, step: 1, displayUnit: '%', showIf: (p) => p.placement !== 'random', livePreview: true },
    { type: 'section', label: 'Multi-Scale Splitting', showIf: (p) => ['smith', 'nested', 'diagonal', 'woven'].includes(p.tileSet) },
    { id: 'splitDepth', label: 'Split Depth', type: 'range', min: 0, max: 4, step: 1, showIf: (p) => ['smith', 'nested', 'diagonal', 'woven'].includes(p.tileSet), livePreview: true },
    { id: 'splitChance', label: 'Split Chance', type: 'range', min: 0, max: 100, step: 1, displayUnit: '%', showIf: (p) => ['smith', 'nested', 'diagonal', 'woven'].includes(p.tileSet) && (p.splitDepth || 0) > 0, livePreview: true },
    { type: 'noiseList' },
  ];

  CONTROL_DEFS.aperiodic = [
    { type: 'section', label: 'Tiling' },
    {
      id: 'tiling',
      label: 'Tiling',
      type: 'select',
      options: [
        { value: 'penroseP3', label: 'Penrose Rhombs (P3)' },
        { value: 'penroseP2', label: 'Penrose Kites and Darts (P2)' },
        { value: 'ammannBeenker', label: 'Ammann-Beenker' },
      ],
    },
    { id: 'generations', label: 'Generations', type: 'range', min: 1, max: 9, step: 1, showIf: (p) => p.tiling !== 'ammannBeenker', livePreview: true },
    { id: 'tileScale', label: 'Tile Scale', type: 'range', min: 3, max: 80, step: 0.5, displayUnit: 'mm', livePreview: true },
    {
      type: 'sectionHint',
      text: 'Too many tiles: raise Tile Scale.',
      showIf: (p) => {
        const m = (window.Vectura || {}).AperiodicMath;
        return !!m && m.estimateTiles(p, 297, 210) > m.MAX_TILES;
      },
    },
    { id: 'rotation', label: 'Rotation', type: 'angle', min: -180, max: 180, step: 1, displayUnit: '\u00b0', livePreview: true },
    { type: 'section', label: 'Tile Decoration' },
    { id: 'drawOutline', label: 'Outline (each edge once)', type: 'checkbox' },
    { id: 'drawArcs', label: 'Connected Arc Tracks', type: 'checkbox' },
    { id: 'drawInset', label: 'Inset Outlines', type: 'checkbox' },
    { id: 'insetAmount', label: 'Inset Depth', type: 'range', min: 5, max: 70, step: 1, displayUnit: '%', showIf: (p) => p.drawInset, livePreview: true },
  ];
  /* end w2-gen-a */

  CONTROL_DEFS.spirograph = [
    { type: 'section', label: 'Main Shape' },
    {
      id: 'mainShape',
      label: 'Shape',
      type: 'select',
      options: [
        { value: 'rectangle', label: 'Rectangle' },
        { value: 'roundedRectangle', label: 'Rounded Rectangle' },
        { value: 'pill', label: 'Pill' },
        { value: 'oval', label: 'Oval' },
        { value: 'polygon', label: 'Polygon' },
        { value: 'star', label: 'Star' },
      ],
    },
    { id: 'mainWidth', label: 'Width', type: 'range', min: 20, max: 220, step: 1, displayUnit: 'mm', livePreview: true },
    { id: 'mainHeight', label: 'Height', type: 'range', min: 20, max: 220, step: 1, displayUnit: 'mm', livePreview: true },
    { id: 'mainCornerRadius', label: 'Corner Radius', type: 'range', min: 0, max: 60, step: 0.5, displayUnit: 'mm', showIf: (p) => p.mainShape === 'roundedRectangle', livePreview: true },
    { id: 'mainPoints', label: 'Points', type: 'range', min: 3, max: 18, step: 1, showIf: (p) => ['polygon', 'star'].includes(p.mainShape || 'polygon'), livePreview: true },
    { id: 'mainTeeth', label: 'Main Teeth', type: 'range', min: 4, max: 500, step: 1, livePreview: true },
    { type: 'section', label: 'Gear' },
    {
      id: 'gearShape',
      label: 'Shape',
      type: 'select',
      options: [
        { value: 'circle', label: 'Circle' },
        { value: 'oval', label: 'Oval' },
        { value: 'polygon', label: 'Polygon' },
      ],
    },
    { id: 'gearTeeth', label: 'Gear Teeth', type: 'range', min: 3, max: 499, step: 1, livePreview: true },
    { id: 'gearAspectX', label: 'Aspect X', type: 'range', min: 40, max: 180, step: 1, displayUnit: '%', showIf: (p) => ['oval', 'polygon'].includes(p.gearShape), livePreview: true },
    { id: 'gearAspectY', label: 'Aspect Y', type: 'range', min: 40, max: 180, step: 1, displayUnit: '%', showIf: (p) => ['oval', 'polygon'].includes(p.gearShape), livePreview: true },
    // Gear Corner: gated on the polygon gear (the only shape that hands a corner radius to shapeRadius).
    // Depends on fixC (implement in gearRadiusAt, or remove the control).
    { id: 'gearCornerRadius', label: 'Gear Corner', type: 'range', min: 0, max: 45, step: 1, displayUnit: '%', showIf: (p) => p.gearShape === 'polygon', livePreview: true },
    { id: 'gearPoints', label: 'Gear Points', type: 'range', min: 3, max: 16, step: 1, showIf: (p) => p.gearShape === 'polygon', livePreview: true },
    { type: 'section', label: 'Pen' },
    { id: 'penAngle', label: 'Pen Angle', type: 'angle', min: -180, max: 180, step: 1, displayUnit: '°', livePreview: true },
    { id: 'penOffset', label: 'Pen Offset', type: 'range', min: 0, max: 140, step: 1, displayUnit: '%', livePreview: true },
    {
      id: 'rollMode',
      label: 'Roll Mode',
      type: 'select',
      options: [
        { value: 'inside', label: 'Inside' },
        { value: 'outside', label: 'Outside' },
        { value: 'both', label: 'Both' },
      ],
    },
    { id: 'curveResolution', label: 'Resolution', type: 'range', min: 120, max: 2400, step: 20, livePreview: true },
  ];

  CONTROL_DEFS.spiralizer = [
    { type: 'section', label: 'Surface' },
    {
      id: 'shape',
      label: 'Shape',
      type: 'select',
      options: [
        { value: 'sphere', label: 'Sphere' },
        { value: 'cone', label: 'Cone' },
        { value: 'cylinder', label: 'Cylinder' },
        { value: 'ellipsoid', label: 'Ellipsoid' },
        { value: 'torus', label: 'Torus' },
        { value: 'capsule', label: 'Capsule' },
        { value: 'helix', label: 'Helix' },
      ],
    },
    { id: 'sphereRadius', label: 'Radius', type: 'range', min: 10, max: 140, step: 1, displayUnit: 'mm', showIf: (p) => p.shape === 'sphere', livePreview: true },
    { id: 'baseRadius', label: 'Radius', type: 'range', min: 10, max: 140, step: 1, displayUnit: 'mm', showIf: (p) => p.shape === 'cone', livePreview: true },
    { id: 'coneHeight', label: 'Height', type: 'range', min: 20, max: 220, step: 1, displayUnit: 'mm', showIf: (p) => p.shape === 'cone', livePreview: true },
    { id: 'cylinderRadius', label: 'Radius', type: 'range', min: 10, max: 140, step: 1, displayUnit: 'mm', showIf: (p) => p.shape === 'cylinder', livePreview: true },
    { id: 'cylinderHeight', label: 'Height', type: 'range', min: 20, max: 240, step: 1, displayUnit: 'mm', showIf: (p) => p.shape === 'cylinder', livePreview: true },
    { id: 'ellipsoidEquatorRadius', label: 'Equator Radius', type: 'range', min: 10, max: 140, step: 1, displayUnit: 'mm', showIf: (p) => p.shape === 'ellipsoid', livePreview: true },
    { id: 'ellipsoidPolarRadius', label: 'Polar Radius', type: 'range', min: 10, max: 120, step: 1, displayUnit: 'mm', showIf: (p) => p.shape === 'ellipsoid', livePreview: true },
    { id: 'torusRingRadius', label: 'Ring Radius', type: 'range', min: 10, max: 140, step: 1, displayUnit: 'mm', showIf: (p) => p.shape === 'torus', livePreview: true },
    { id: 'torusTubeRadius', label: 'Tube Radius', type: 'range', min: 4, max: 80, step: 1, displayUnit: 'mm', showIf: (p) => p.shape === 'torus', livePreview: true },
    { id: 'capsuleRadius', label: 'Radius', type: 'range', min: 10, max: 120, step: 1, displayUnit: 'mm', showIf: (p) => p.shape === 'capsule', livePreview: true },
    { id: 'capsuleHeight', label: 'Height', type: 'range', min: 0, max: 220, step: 1, displayUnit: 'mm', showIf: (p) => p.shape === 'capsule', livePreview: true },
    { id: 'helixRadius', label: 'Radius', type: 'range', min: 8, max: 140, step: 1, displayUnit: 'mm', showIf: (p) => p.shape === 'helix', livePreview: true },
    { id: 'helixHeight', label: 'Height', type: 'range', min: 20, max: 260, step: 1, displayUnit: 'mm', showIf: (p) => p.shape === 'helix', livePreview: true },
    { id: 'helixCount', label: 'Twists', type: 'range', min: 1, max: 8, step: 1, showIf: (p) => p.shape === 'helix', livePreview: true },
    // Two or more twists read as a DNA double/multi-helix; the base-pair rungs
    // bridge the strands. Only meaningful once there is a second strand to bridge.
    { id: 'helixRungs', label: 'Base Pairs', type: 'checkbox', showIf: (p) => p.shape === 'helix' && (p.helixCount || 1) >= 2 },
    { id: 'helixRungSpacing', label: 'Rung Spacing', type: 'range', min: 2, max: 60, step: 0.5, displayUnit: 'mm', showIf: (p) => p.shape === 'helix' && (p.helixCount || 1) >= 2 && p.helixRungs !== false, livePreview: true },
    // Backbone phase offset for the DNA double helix (exactly 2 twists). 180° is a
    // symmetric barber-pole; ~160° opens the unequal major/minor grooves of DNA.
    { id: 'helixGrooveOffset', label: 'Groove', type: 'range', min: 120, max: 180, step: 1, displayUnit: '°', showIf: (p) => p.shape === 'helix' && (p.helixCount || 1) === 2, livePreview: true },
    {
      id: 'surfaceMode',
      label: 'Visibility',
      type: 'select',
      options: [
        { value: 'front', label: 'Front Only' },
        { value: 'seeThrough', label: 'See-Through' },
      ],
    },
    {
      id: 'outlineMode',
      label: 'Outline',
      type: 'select',
      options: [
        { value: 'outline', label: 'Show' },
        { value: 'none', label: 'Hide' },
      ],
    },
    { type: 'section', label: 'Wrap' },
    {
      id: 'wrapType',
      label: 'Wrap Type',
      type: 'select',
      // The helix shape always coils as a spiral (its strands ARE the wrap), so
      // the wrap-type toggle is hidden and forced to spiral for it.
      showIf: (p) => p.shape !== 'helix',
      options: [
        { value: 'spiral', label: 'Spiral' },
        { value: 'twistedLines', label: 'Twisted Lines' },
      ],
    },
    {
      id: 'renderStyle',
      label: 'Render Style',
      type: 'select',
      options: [
        { value: 'line', label: 'Lines' },
        { value: 'dots', label: 'Dots' },
        { value: 'points', label: 'Points' },
        { value: 'plusses', label: 'Plusses' },
        { value: 'crosses', label: 'Crosses' },
        { value: 'squares', label: 'Squares' },
        { value: 'triangles', label: 'Triangles' },
        { value: 'dashes', label: 'Dashes' },
      ],
    },
    {
      id: 'thickness',
      label: 'Thickness',
      type: 'select',
      options: [
        { value: '0.5', label: 'Thin' },
        { value: '1', label: 'Medium' },
        { value: '1.5', label: 'Bold' },
        { value: '2', label: 'Heavy' },
        { value: '3', label: 'Extra Heavy' },
      ],
    },
    { id: 'turns', label: 'Turns', type: 'range', min: 1, max: 48, step: 0.5, showIf: (p) => p.shape === 'helix' || p.wrapType !== 'twistedLines', livePreview: true },
    { id: 'twistTurns', label: 'Twist Turns', type: 'range', min: -24, max: 24, step: 0.1, showIf: (p) => p.shape !== 'helix' && p.wrapType === 'twistedLines', livePreview: true },
    { id: 'lineCount', label: 'Line Count', type: 'range', min: 1, max: 160, step: 1, showIf: (p) => p.shape !== 'helix' && p.wrapType === 'twistedLines', livePreview: true },
    { id: 'dotSpacing', label: 'Marker Spacing', type: 'range', min: 0.1, max: 30, step: 0.1, displayUnit: 'mm', showIf: (p) => p.renderStyle && p.renderStyle !== 'line', livePreview: true },
    { id: 'dotSizeStart', label: 'Start Size', type: 'range', min: 0.8, max: 12, step: 0.1, showIf: (p) => p.renderStyle && p.renderStyle !== 'line', livePreview: true },
    { id: 'dotSizeMiddle', label: 'Middle Size', type: 'range', min: 0.8, max: 12, step: 0.1, showIf: (p) => p.renderStyle && p.renderStyle !== 'line', livePreview: true },
    { id: 'dotSizeEnd', label: 'End Size', type: 'range', min: 0.8, max: 12, step: 0.1, showIf: (p) => p.renderStyle && p.renderStyle !== 'line', livePreview: true },
    // Universal Fill dropdown — patterns the interior of the hollow closed glyphs
    // (Dots / Squares / Triangles) with the standard fill library (spiral, hatch,
    // dots, …). Reuses the shared FillPanel control factory + pattern generator.
    ...(window.Vectura.FillPanel?.buildFillControlDefs({
      fillTypeOptions: [
        { value: 'none',       label: 'None' },
        { value: 'hatch',      label: 'Hatch' },
        { value: 'crosshatch', label: 'Crosshatch' },
        { value: 'spiral',     label: 'Spiral' },
        { value: 'radial',     label: 'Radial' },
        { value: 'dots',       label: 'Dots' },
        { value: 'wave',       label: 'Wave' },
      ],
      typeParam: 'markerFill',
      showIfBase: (p) => ['dots', 'squares', 'triangles'].includes(p.renderStyle),
      descKeyPrefix: 'fill',
    }) || []),
    { id: 'startLongitude', label: 'Start Longitude', type: 'angle', min: 0, max: 360, step: 1, displayUnit: '°' },
    { type: 'section', label: 'View' },
    { id: 'projection', label: 'Projection', type: 'select', options: [{ value: 'orthographic', label: 'Orthographic' }, { value: 'perspective', label: 'Perspective' }] },
    { id: 'cameraDistance', label: 'Camera Distance', type: 'range', min: 1, max: 2000, step: 10, showIf: (p) => p.projection === 'perspective', livePreview: true },
    { id: 'focalLength', label: 'Perspective Strength', type: 'range', min: 1, max: 1500, step: 10, showIf: (p) => p.projection === 'perspective', livePreview: true },
    { id: 'pitch', label: 'Rotate X', type: 'range', min: -90, max: 90, step: 1, displayUnit: '°', infoKey: 'view3d.rotateX', livePreview: true },
    { id: 'yaw', label: 'Rotate Y', type: 'range', min: -180, max: 180, step: 1, displayUnit: '°', infoKey: 'view3d.rotateY', livePreview: true },
    { id: 'roll', label: 'Rotate Z', type: 'range', min: -180, max: 180, step: 1, displayUnit: '°', infoKey: 'view3d.rotateZ', livePreview: true },
    { id: 'curveResolution', label: 'Resolution', type: 'range', min: 90, max: 1800, step: 10, livePreview: true },
    ...buildShadingControls(SHADING_CAPS.spiralizer),
  ];

  CONTROL_DEFS.polyhedron = [
    { type: 'section', label: 'Structure' },
    {
      id: 'solidType',
      label: 'Solid',
      type: 'select',
      options: [
        { value: 'flatPolygon', label: 'Flat Polygon' },
        { value: 'prism', label: 'Prism' },
        { value: 'antiprism', label: 'Antiprism' },
        { value: 'bipyramid', label: 'Bipyramid' },
        { value: 'cone', label: 'Cone' },
        { value: 'frustum', label: 'Frustum' },
        { value: 'cupola', label: 'Cupola' },
        { value: 'starPrism', label: 'Star Prism' },
        { value: 'tetrahedron', label: 'Tetrahedron' },
        { value: 'cube', label: 'Cube' },
        { value: 'octahedron', label: 'Octahedron' },
        { value: 'dodecahedron', label: 'Dodecahedron' },
        { value: 'icosahedron', label: 'Icosahedron' },
        { value: 'geodesic', label: 'Geodesic' },
        { value: 'goldberg', label: 'Goldberg' },
        { value: 'buckyball', label: 'Buckyball' },
        { value: 'importedMesh', label: 'STL Mesh…' },
      ],
      // Randomize must not pick the mesh source: with no mesh loaded the layer is blank (F15).
      randomExclude: ['importedMesh'],
    },
    { id: 'stlImport', type: 'stlImport', showIf: (p) => p.solidType === 'importedMesh' },
    { id: 'sideCount', label: 'Sides', type: 'range', min: 3, max: 180, step: 1, showIf: polyhedronUsesSideCount, livePreview: true },
    { id: 'frequency', label: 'Frequency', type: 'range', min: 1, max: 6, step: 1, showIf: polyhedronUsesFrequency, livePreview: true },
    { id: 'radius', label: 'Radius', type: 'range', min: 20, max: 130, step: 1, displayUnit: 'mm', livePreview: true },
    { id: 'depth', label: 'Depth', type: 'range', min: 0, max: 180, step: 1, displayUnit: 'mm', showIf: polyhedronUsesDepth, livePreview: true },
    { id: 'taper', label: 'Taper', type: 'range', min: 1, max: 100, step: 1, displayUnit: '%', showIf: polyhedronUsesTaper, livePreview: true },
    { id: 'starRatio', label: 'Star Inset', type: 'range', min: 5, max: 95, step: 1, displayUnit: '%', showIf: polyhedronUsesStarRatio, livePreview: true },
    { type: 'section', label: 'Visibility' },
    {
      id: 'surfaceMode',
      label: 'Faces',
      type: 'select',
      options: [
        { value: 'front', label: 'Front' },
        { value: 'all', label: 'All' },
      ],
    },
    {
      id: 'faceOpacityMode',
      label: 'Hidden Faces',
      type: 'select',
      options: [
        { value: 'seeThrough', label: 'Dashed' },
        { value: 'opaque', label: 'Pruned' },
      ],
    },
    { id: 'showFaces', label: 'Face Bands', type: 'checkbox' },
    { id: 'faceBands', label: 'Band Count', type: 'range', min: 0, max: 18, step: 1, showIf: (p) => p.showFaces !== false, livePreview: true },
    { id: 'showEdges', label: 'Edges', type: 'checkbox' },
    {
      id: 'edgeStyle',
      label: 'Edge Style',
      type: 'select',
      showIf: (p) => p.showEdges !== false,
      options: [
        { value: 'line', label: 'Line' },
        { value: 'dash', label: 'Dash' },
      ],
    },
    { id: 'edgeSpacing', label: 'Dash Spacing', type: 'range', min: 4, max: 28, step: 0.5, showIf: (p) => p.showEdges !== false && p.edgeStyle === 'dash', livePreview: true },
    { id: 'showVertices', label: 'Vertices', type: 'checkbox' },
    {
      id: 'vertexOcclusionMode',
      label: 'Point Fill',
      type: 'select',
      showIf: (p) => p.showVertices !== false,
      options: [
        { value: 'outline', label: 'Outline Only' },
        { value: 'occlude', label: 'Hide Interior' },
      ],
    },
    { id: 'vertexSize', label: 'Vertex Size', type: 'range', min: 0.8, max: 12, step: 0.2, showIf: (p) => p.showVertices !== false, livePreview: true },
    { id: 'vertexRings', label: 'Vertex Rings', type: 'range', min: 1, max: 4, step: 1, showIf: (p) => p.showVertices !== false, livePreview: true },
    { type: 'section', label: 'Effects' },
    { id: 'bulge', label: 'Bulge', type: 'range', min: -30, max: 30, step: 0.5, displayUnit: 'mm', livePreview: true },
    { id: 'extrude', label: 'Extrude', type: 'range', min: 0, max: 40, step: 0.5, displayUnit: 'mm', livePreview: true },
    { id: 'explode', label: 'Explode', type: 'range', min: 0, max: 46, step: 0.5, displayUnit: 'mm', livePreview: true },
    { id: 'expand', label: 'Expand', type: 'range', min: 50, max: 180, step: 1, displayUnit: '%', livePreview: true },
    { id: 'shard', label: 'Shard', type: 'range', min: 0, max: 100, step: 1, displayUnit: '%', livePreview: true },
    { id: 'twist', label: 'Twist', type: 'range', min: -180, max: 180, step: 1, displayUnit: '°', livePreview: true },
    { type: 'section', label: 'View' },
    { id: 'projection', label: 'Projection', type: 'select', options: [{ value: 'orthographic', label: 'Orthographic' }, { value: 'perspective', label: 'Perspective' }] },
    { id: 'cameraDistance', label: 'Camera Distance', type: 'range', min: 1, max: 2000, step: 10, showIf: (p) => p.projection === 'perspective', livePreview: true },
    { id: 'focalLength', label: 'Perspective Strength', type: 'range', min: 1, max: 1500, step: 10, showIf: (p) => p.projection === 'perspective', livePreview: true },
    { id: 'tilt', label: 'Rotate X', type: 'range', min: 0, max: 89, step: 1, displayUnit: '°', infoKey: 'view3d.rotateX', livePreview: true },
    { id: 'rotate', label: 'Rotate Y', type: 'range', min: -180, max: 180, step: 1, displayUnit: '°', infoKey: 'view3d.rotateY', livePreview: true },
    { id: 'roll', label: 'Rotate Z', type: 'range', min: -180, max: 180, step: 1, displayUnit: '°', infoKey: 'view3d.rotateZ', livePreview: true },
    ...buildShadingControls(SHADING_CAPS.polyhedron),
  ];

  CONTROL_DEFS.topoform = [
    { type: 'section', label: 'Source' },
    {
      id: 'sourceMode',
      label: 'Primitive',
      type: 'select',
      options: [
        { value: 'sphere', label: 'Sphere' },
        { value: 'torus', label: 'Torus' },
        { value: 'cube', label: 'Cube' },
        { value: 'cone', label: 'Cone' },
        { value: 'ellipsoid', label: 'Ellipsoid' },
        { value: 'cylinder', label: 'Cylinder' },
        { value: 'capsule', label: 'Capsule' },
        { value: 'pyramid', label: 'Pyramid' },
        { value: 'superellipsoid', label: 'Superellipsoid' },
        { value: 'torusKnot', label: 'Torus Knot' },
        { value: 'stlMesh', label: 'STL Mesh…' },
      ],
      randomExclude: ['stlMesh'],
    },
    { id: 'stlImport', type: 'stlImport', showIf: (p) => p.sourceMode === 'stlMesh' },
    {
      id: 'renderMode',
      label: 'Render',
      type: 'select',
      options: [
        { value: 'contours', label: 'Contours' },
        { value: 'wireframe', label: 'Wireframe' },
        { value: 'triangleMesh', label: 'Triangle Mesh' },
      ],
    },
    // Randomize cap: pyramid at detail 61 with hatching took 10 s (219 s under jsdom); 32 stays near a second.
    { id: 'primitiveDetail', label: 'Primitive Detail', type: 'range', min: 4, max: 100, step: 1, randomMax: 32, livePreview: true },
    { id: 'primitiveScaleX', label: 'Scale X', type: 'range', min: 10, max: 130, step: 1, displayUnit: 'mm', livePreview: true },
    { id: 'primitiveScaleY', label: 'Scale Y', type: 'range', min: 10, max: 130, step: 1, displayUnit: 'mm', livePreview: true },
    { id: 'primitiveScaleZ', label: 'Scale Z', type: 'range', min: 10, max: 130, step: 1, displayUnit: 'mm', livePreview: true },
    { id: 'simplifyMesh', label: 'Simplify Mesh', type: 'range', min: 0, max: 1, step: 0.05, livePreview: true },
    { type: 'section', label: 'Contours' },
    { id: 'lineCount', label: 'Line Count', type: 'range', min: 2, max: 80, step: 1, showIf: (p) => p.renderMode !== 'wireframe' && p.renderMode !== 'triangleMesh', livePreview: true },
    // UX7: the cutting-plane rotation wraps around a full circle, so the angle
    // dial fits better than a linear slider. (The view Rotate X/Y/Z are
    // separate controls owned elsewhere and intentionally left as ranges.)
    { id: 'planeRotate', label: 'Plane Rotate', type: 'angle', min: -180, max: 180, step: 1, displayUnit: '°', livePreview: true },
    { id: 'planeTilt', label: 'Plane Tilt', type: 'range', min: -90, max: 90, step: 1, displayUnit: '°', livePreview: true },
    {
      id: 'contourVisibility',
      label: 'Visibility',
      type: 'select',
      options: [
        { value: 'visibleOnly', label: 'Visible Only' },
        { value: 'fullContour', label: 'See-Through (dashed)' },
      ],
    },
    { id: 'contourSmoothing', label: 'Contour Smoothing', type: 'range', min: 0, max: 100, step: 1, livePreview: true },
    { id: 'showOutline', label: 'Silhouette', type: 'checkbox' },
    { type: 'section', label: 'View' },
    { id: 'projection', label: 'Projection', type: 'select', options: [{ value: 'orthographic', label: 'Orthographic' }, { value: 'perspective', label: 'Perspective' }] },
    { id: 'cameraDistance', label: 'Camera Distance', type: 'range', min: 1, max: 2000, step: 10, showIf: (p) => p.projection === 'perspective', livePreview: true },
    { id: 'focalLength', label: 'Perspective Strength', type: 'range', min: 1, max: 1500, step: 10, showIf: (p) => p.projection === 'perspective', livePreview: true },
    { id: 'pitch', label: 'Rotate X', type: 'range', min: -180, max: 180, step: 1, displayUnit: '°', infoKey: 'view3d.rotateX', livePreview: true },
    { id: 'yaw', label: 'Rotate Y', type: 'range', min: -180, max: 180, step: 1, displayUnit: '°', infoKey: 'view3d.rotateY', livePreview: true },
    { id: 'roll', label: 'Rotate Z', type: 'range', min: -180, max: 180, step: 1, displayUnit: '°', infoKey: 'view3d.rotateZ', livePreview: true },
    ...buildShadingControls(SHADING_CAPS.topoform, { sceneLightingMaster: true }),
  ];

  CONTROL_DEFS.rasterPlane = [
    { type: 'section', label: 'Noise Preview' },
    { type: 'noisePreview' },
    { type: 'section', label: 'Noise Stack' },
    // The global Noise Mode + Noise Amount were removed: each noise layer's own
    // Blend Mode and Field Weight now fully drive how it embosses the surface
    // (see createNoiseField + the additive fold in raster-plane.js). The stack
    // itself is the only control needed here.
    { type: 'noiseList', source: 'rasterPlane', label: 'Noise Stack' },
    { type: 'section', label: 'Surface' },
    {
      id: 'mode',
      label: 'Mode',
      type: 'select',
      options: [
        { value: 'lines', label: 'Relief Lines' },
        { value: 'mesh', label: 'Deformed Mesh' },
        { value: 'topography', label: 'Topography' },
        { value: 'bars', label: 'Bars' },
      ],
    },
    {
      id: 'mapType',
      label: 'Map Type',
      type: 'select',
      options: [
        { value: 'height', label: 'Height' },
        { value: 'normal', label: 'Normal' },
      ],
    },
    { id: 'normalFlipY', label: 'Flip Normal Y', type: 'checkbox', showIf: (p) => p.mapType === 'normal' },
    { id: 'clipBlackAreas', label: 'Clip Black Areas', type: 'checkbox' },
    { id: 'artworkSize', label: 'Artwork Size', type: 'range', min: 30, max: 260, step: 1, displayUnit: 'mm', livePreview: true },
    // Randomize caps: sampleDetail 176 + amplitude 94 gave 275k paths and froze the app (F4). Hidden-line
    // clipping grows with relief times grid size (amplitude 25 + detail 28 + 36 columns took 5 s), so the
    // caps keep a randomized plane near a second.
    { id: 'amplitude', label: 'Amplitude', type: 'range', min: 0, max: 160, step: 0.5, displayUnit: 'mm', randomMax: 12, livePreview: true },
    { id: 'sampleDetail', label: 'Sample Detail', type: 'range', min: 12, max: 220, step: 1, randomMax: 24, livePreview: true },
    // Map Blur smooths the sampled height source pre-tone for EVERY mode
    // (lines/mesh/topography/bars), so it is no longer gated to topography.
    { id: 'mapBlur', label: 'Map Blur', type: 'range', min: 0, max: 100, step: 1, livePreview: true },
    { id: 'invert', label: 'Invert', type: 'checkbox' },
    { id: 'gamma', label: 'Gamma', type: 'range', min: 0.2, max: 3, step: 0.05, livePreview: true },
    { id: 'contrast', label: 'Contrast', type: 'range', min: -50, max: 100, step: 1, livePreview: true },
    { type: 'section', label: 'Lines / Mesh' },
    { id: 'rows', label: 'Rows', type: 'range', min: 2, max: 120, step: 1, randomMax: 50, showIf: (p) => p.mode === 'lines' || p.mode === 'mesh', livePreview: true },
    { id: 'columns', label: 'Columns', type: 'range', min: 2, max: 120, step: 1, randomMax: 28, showIf: (p) => p.mode === 'mesh' || p.mode === 'topography', livePreview: true },
    { id: 'horizontalLineAngle', label: 'Line Angle', type: 'angle', min: -180, max: 180, step: 1, displayUnit: '°', showIf: (p) => p.mode === 'lines', livePreview: true },
    { id: 'horizontalLinesAsPlanes', label: 'Lines as Planes', type: 'checkbox', showIf: (p) => p.mode === 'lines' },
    { id: 'baseHeight', label: 'Base Height', type: 'range', min: 0, max: 10, step: 0.01, showIf: (p) => p.mode === 'lines' && p.horizontalLinesAsPlanes, livePreview: true },
    { id: 'planeWidth', label: 'Plane Width', type: 'range', min: 1, max: 100, step: 1, displayUnit: '%', showIf: (p) => p.mode === 'lines' && p.horizontalLinesAsPlanes, livePreview: true },
    { id: 'seeThrough', label: 'See-Through', type: 'checkbox', showIf: (p) => p.mode === 'mesh' || p.mode === 'topography' || p.mode === 'bars' || p.mode === 'lines' },
    { type: 'section', label: 'Topography / Bars' },
    { id: 'topographyAngle', label: 'Topo Angle', type: 'angle', min: -180, max: 180, step: 1, displayUnit: '°', showIf: (p) => p.mode === 'topography', livePreview: true },
    { id: 'contourSmoothing', label: 'Curve Smoothing', type: 'range', min: 0, max: 100, step: 1, showIf: (p) => p.mode === 'topography' || (p.curves === true && p.mode !== 'bars'), livePreview: true },
    { id: 'barRows', label: 'Bar Rows', type: 'range', min: 2, max: 120, step: 1, randomMax: 50, showIf: (p) => p.mode === 'bars', livePreview: true },
    { id: 'barColumns', label: 'Bar Columns', type: 'range', min: 2, max: 120, step: 1, randomMax: 50, showIf: (p) => p.mode === 'bars', livePreview: true },
    { id: 'barGap', label: 'Bar Gap', type: 'range', min: 0, max: 12, step: 0.1, displayUnit: 'mm', showIf: (p) => p.mode === 'bars', livePreview: true },
    { id: 'barHeightSteps', label: 'Height Steps', type: 'range', min: 0, max: 24, step: 1, showIf: (p) => p.mode === 'bars', livePreview: true },
    { id: 'showBarBase', label: 'Base Outline', type: 'checkbox', showIf: (p) => p.mode === 'bars' },
    { id: 'barSides', label: 'Bar Sides', type: 'range', min: 3, max: 8, step: 1, showIf: (p) => p.mode === 'bars', livePreview: true },
    { id: 'barRotate', label: 'Bar Rotate', type: 'angle', min: -180, max: 180, step: 1, displayUnit: '°', showIf: (p) => p.mode === 'bars', livePreview: true },
    { id: 'barCornerRadius', label: 'Corner Radius', type: 'range', min: 0, max: 100, step: 1, displayUnit: '%', showIf: (p) => p.mode === 'bars', livePreview: true },
    { type: 'section', label: 'View' },
    { id: 'projection', label: 'Projection', type: 'select', options: [{ value: 'orthographic', label: 'Orthographic' }, { value: 'perspective', label: 'Perspective' }] },
    { id: 'cameraDistance', label: 'Camera Distance', type: 'range', min: 1, max: 2000, step: 10, showIf: (p) => p.projection === 'perspective', livePreview: true },
    { id: 'focalLength', label: 'Perspective Strength', type: 'range', min: 1, max: 1500, step: 10, showIf: (p) => p.projection === 'perspective', livePreview: true },
    { id: 'tilt', label: 'Rotate X', type: 'range', min: 0, max: 89, step: 1, displayUnit: '°', infoKey: 'view3d.rotateX', livePreview: true },
    { id: 'rotate', label: 'Rotate Y', type: 'range', min: -180, max: 180, step: 1, displayUnit: '°', infoKey: 'view3d.rotateY', livePreview: true },
    { id: 'roll', label: 'Rotate Z', type: 'range', min: -180, max: 180, step: 1, displayUnit: '°', infoKey: 'view3d.rotateZ', livePreview: true },
    ...buildShadingControls(SHADING_CAPS.rasterPlane),
  ];

  const PETALIS_DESIGNER_REMOVED_CONTROL_IDS = new Set([
    'tipSharpness',
    'tipTwist',
    'centerCurlBoost',
    'tipCurl',
    'baseFlare',
    'basePinch',
    'count',
    'ringMode',
    'innerCount',
    'outerCount',
    'innerOuterLock',
    'profileTransitionPosition',
    'profileTransitionFeather',
    'petalLengthRatio',
    'petalSizeRatio',
    'leafSidePos',
    'leafSideWidth',
    'edgeWaveAmp',
    'edgeWaveFreq',
    'centerWaveBoost',
    'centerSizeMorph',
    'centerSizeCurve',
    'centerShapeMorph',
    'centerProfile',
    'countJitter',
    'sizeJitter',
    'rotationJitter',
    'angularDrift',
    'driftStrength',
    'driftNoise',
    'radiusScale',
    'radiusScaleCurve',
    // The named-profile picker and the per-petal shape params now live INSIDE the
    // Petal Designer (its profile gallery + per-ring Advanced sliders), so drop the
    // duplicate "Petal Geometry" panel controls. Resolution/layering/anchor-to-center
    // stay — they are not in the designer.
    'petalProfile',
    'petalScale',
    'bloom',
    'petalAsymmetry',
    'petalCupping',
    'petalWidthRatio',
  ]);
  const PETALIS_DESIGNER_REMOVED_SECTION_LABELS = new Set([
    'Petal Modifiers',
    'Center Morphing',
    'Randomness & Seed',
  ]);
  const PETALIS_DESIGNER_REMOVED_CONTROL_TYPES = new Set(['petalModifierList']);
  // Presets-first: a newcomer should pick a bloom from the gallery before the
  // inline designer. Hoist the Presets section/control above the designer, then
  // the rest of the (filtered) petalis controls below it.
  const petalisFiltered = (CONTROL_DEFS.petalis || [])
    .map((def) => (def && typeof def === 'object' ? { ...def } : def))
    .filter((def) => {
      if (!def || typeof def !== 'object') return true;
      if (def.id && PETALIS_DESIGNER_REMOVED_CONTROL_IDS.has(def.id)) return false;
      if (PETALIS_DESIGNER_REMOVED_CONTROL_TYPES.has(def.type)) return false;
      if (def.type === 'section' && PETALIS_DESIGNER_REMOVED_SECTION_LABELS.has(def.label)) return false;
      return true;
    });
  const isPresetDef = (def) =>
    def && typeof def === 'object' &&
    ((def.type === 'section' && def.label === 'Presets') || def.id === 'preset');
  const petalisPresetControls = petalisFiltered.filter(isPresetDef);
  // The designer engine forces ringMode 'dual' (the layer has no ringMode param), so the
  // petalis gate `ringMode === 'dual'` never opened and Ring Offset / Ring Spacing were
  // unreachable (deep-audit F11). Drop that gate for these two in the designer panel.
  const PETALIS_DESIGNER_ALWAYS_DUAL_IDS = new Set(['ringOffset', 'ringSplit']);
  const petalisRest = petalisFiltered
    .filter((def) => !isPresetDef(def))
    .map((def) => {
      if (!def || !PETALIS_DESIGNER_ALWAYS_DUAL_IDS.has(def.id)) return def;
      const { showIf, ...rest } = def;
      return rest;
    });
  const petalisDesignerControls = [
    ...petalisPresetControls,
    { type: 'section', label: 'Petal Designer' },
    { type: 'petalDesignerInline' },
    ...petalisRest,
  ];
  CONTROL_DEFS.petalisDesigner = petalisDesignerControls;

  // Pendula = the kinetic-harmonograph studio. Its control panel is the
  // harmonograph panel (kept in lock-step by deriving from it here, not by
  // duplicating ~190 lines) with two changes: the Preset selector lists the
  // pendula library, and a Motion Rack (temporal LFOs) is grafted in right
  // after the virtual-plotter widget. Motion stays pendula-only — harmonograph
  // is intentionally left untouched.
  CONTROL_DEFS.pendula = (CONTROL_DEFS.harmonograph || []).reduce((acc, def) => {
    if (!def || typeof def !== 'object') { acc.push(def); return acc; }
    const copy = { ...def };
    if (copy.id === 'preset') copy.options = PENDULA_PRESET_OPTIONS;
    if (typeof copy.infoKey === 'string') copy.infoKey = copy.infoKey.replace(/^harmonograph\./, 'pendula.');
    if (copy.type === 'harmonographPlotter') {
      // The Motion Rack sits ABOVE the Virtual Plotter for pendula — you shape
      // the figure with LFOs, then the plotter below previews/plays it.
      acc.push({ type: 'section', label: 'Motion' });
      acc.push({ type: 'harmonographMotion' });
      acc.push(copy);
      return acc;
    }
    acc.push(copy);
    if (copy.id === 'preset') {
      // Machine type (pendula-only): Lateral = damped spiral-in; Pintograph =
      // constant-velocity disks, damping forced to 0 for perpetual loops.
      acc.push({ type: 'section', label: 'Machine' });
      acc.push({
        id: 'machineType',
        label: 'Machine',
        type: 'select',
        options: [
          { value: 'lateral', label: 'Lateral (damped)' },
          { value: 'pintograph', label: 'Pintograph (perpetual)' },
        ],
        infoKey: 'pendula.machineType',
      });
    }
    return acc;
  }, []);
  /* w4-creative: creative-depth controls. addCreativeControls(type, defs, { after: '<control id>' })
     inserts after that control (or before the trailing noiseList / at the end when no anchor). */
  // eslint-disable-next-line no-unused-vars
  const addCreativeControls = (type, defs, opts = {}) => {
    const list = CONTROL_DEFS[type];
    if (!Array.isArray(list) || !Array.isArray(defs) || !defs.length) return;
    let at = opts.after ? list.findIndex((d) => d && d.id === opts.after) + 1 : 0;
    if (at <= 0) {
      const noise = list.findIndex((d) => d && d.type === 'noiseList');
      at = noise >= 0 ? noise : list.length;
    }
    list.splice(at, 0, ...defs);
  };

  // ---- aperiodic ----
  /* w4-creative:aperiodic */
  addCreativeControls('aperiodic', [
    { type: 'section', label: 'Composition' },
    { id: 'offsetX', label: 'Centre X', type: 'range', min: -50, max: 50, step: 1, displayUnit: '%', livePreview: true },
    { id: 'offsetY', label: 'Centre Y', type: 'range', min: -50, max: 50, step: 1, displayUnit: '%', livePreview: true },
    {
      id: 'clipShape',
      label: 'Clip Shape',
      type: 'select',
      options: [
        { value: 'page', label: 'Page (no clip)' },
        { value: 'circle', label: 'Circle' },
        { value: 'hexagon', label: 'Hexagon' },
        { value: 'octagon', label: 'Octagon' },
        { value: 'decagon', label: 'Decagon' },
        { value: 'star', label: 'Five-Point Star' },
      ],
    },
    { id: 'clipSize', label: 'Clip Size', type: 'range', min: 10, max: 150, step: 1, displayUnit: '%', showIf: (p) => !!p.clipShape && p.clipShape !== 'page', livePreview: true },
    { id: 'lens', label: 'Lens', type: 'range', min: -100, max: 100, step: 1, displayUnit: '%', livePreview: true },
    { id: 'warp', label: 'Warp', type: 'range', min: 0, max: 100, step: 1, displayUnit: '%', livePreview: true },
    { id: 'warpScale', label: 'Warp Scale', type: 'range', min: 5, max: 400, step: 1, displayUnit: 'mm', showIf: (p) => (p.warp || 0) > 0, livePreview: true },
    { id: 'scatter', label: 'Tile Scatter', type: 'range', min: 0, max: 90, step: 1, displayUnit: '°', livePreview: true },
    { id: 'dropChance', label: 'Tile Drop', type: 'range', min: 0, max: 95, step: 1, displayUnit: '%', livePreview: true },
    {
      id: 'showClasses',
      label: 'Tile Shapes',
      type: 'select',
      options: [
        { value: 'both', label: 'Both shapes' },
        { value: 'large', label: 'Large only (thick / kite / square)' },
        { value: 'small', label: 'Small only (thin / dart / rhomb)' },
      ],
    },
  ], { after: 'rotation' });
  addCreativeControls('aperiodic', [
    {
      id: 'arcFamily',
      label: 'Arc Family',
      type: 'select',
      options: [
        { value: 'primary', label: 'Primary corners' },
        { value: 'secondary', label: 'Secondary corners' },
        { value: 'both', label: 'Both families' },
      ],
      showIf: (p) => p.drawArcs === true,
    },
    { id: 'arcLines', label: 'Lines per Track', type: 'range', min: 1, max: 5, step: 1, showIf: (p) => p.drawArcs === true, livePreview: true },
    { id: 'arcGap', label: 'Track Line Gap', type: 'range', min: 2, max: 20, step: 0.5, displayUnit: '%', showIf: (p) => p.drawArcs === true && (p.arcLines || 1) > 1, livePreview: true },
  ], { after: 'drawArcs' });
  addCreativeControls('aperiodic', [
    { id: 'insetCount', label: 'Inset Rings', type: 'range', min: 1, max: 8, step: 1, showIf: (p) => p.drawInset, livePreview: true },
    { type: 'section', label: 'Ornament' },
    { id: 'drawStrap', label: 'Star Strapwork (Hankin)', type: 'checkbox' },
    { id: 'contactAngle', label: 'Contact Angle', type: 'range', min: 5, max: 85, step: 0.5, displayUnit: '°', showIf: (p) => p.drawStrap === true, livePreview: true },
    { id: 'strapWidth', label: 'Strap Width', type: 'range', min: 0, max: 40, step: 0.5, displayUnit: '%', showIf: (p) => p.drawStrap === true, livePreview: true },
    {
      id: 'spokes',
      label: 'Centre Spokes',
      type: 'select',
      options: [
        { value: 'off', label: 'Off' },
        { value: 'edges', label: 'To edge midpoints (dual web)' },
        { value: 'corners', label: 'To corners' },
      ],
    },
    { id: 'vertexDots', label: 'Vertex Dots', type: 'range', min: 0, max: 8, step: 0.1, displayUnit: 'mm', livePreview: true },
    {
      id: 'dotScaling',
      label: 'Dot Size By',
      type: 'select',
      options: [
        { value: 'uniform', label: 'Same size' },
        { value: 'degree', label: 'Vertex degree' },
      ],
      showIf: (p) => (p.vertexDots || 0) > 0,
    },
    { type: 'section', label: 'Hatch Fill' },
    {
      id: 'hatchMode',
      label: 'Hatch Tiles',
      type: 'select',
      options: [
        { value: 'off', label: 'Off' },
        { value: 'large', label: 'Large shape' },
        { value: 'small', label: 'Small shape' },
        { value: 'all', label: 'All tiles' },
      ],
    },
    { id: 'hatchSpacing', label: 'Hatch Spacing', type: 'range', min: 0.3, max: 20, step: 0.1, displayUnit: 'mm', showIf: (p) => !!p.hatchMode && p.hatchMode !== 'off', livePreview: true },
    { id: 'hatchAngle', label: 'Hatch Angle', type: 'angle', min: -90, max: 90, step: 1, displayUnit: '°', showIf: (p) => !!p.hatchMode && p.hatchMode !== 'off', livePreview: true },
  ], { after: 'insetAmount' });
  /* end w4-creative:aperiodic */

  // ---- truchet ----
  /* w4-creative:truchet */
  addCreativeControls('truchet', [
    {
      id: 'arcStyle',
      label: 'Corner Style',
      type: 'select',
      options: [
        { value: 'arc', label: 'Round arcs' },
        { value: 'chamfer', label: 'Chamfer (straight cut)' },
        { value: 'circuit', label: 'Circuit bends' },
      ],
      showIf: (p) => ['smith', 'nested', 'hex', 'triangle'].includes(p.tileSet || 'smith'),
    },
  ], { after: 'tileSize' });
  addCreativeControls('truchet', [
    { type: 'section', label: 'Composition' },
    {
      id: 'clipShape',
      label: 'Clip Shape',
      type: 'select',
      options: [
        { value: 'page', label: 'Page (no clip)' },
        { value: 'circle', label: 'Circle' },
        { value: 'hexagon', label: 'Hexagon' },
        { value: 'octagon', label: 'Octagon' },
        { value: 'decagon', label: 'Decagon' },
        { value: 'star', label: 'Five-Point Star' },
      ],
    },
    { id: 'clipSize', label: 'Clip Size', type: 'range', min: 10, max: 150, step: 1, displayUnit: '%', randomMin: 40, showIf: (p) => !!p.clipShape && p.clipShape !== 'page', livePreview: true },
    { id: 'tileDrop', label: 'Tile Drop', type: 'range', min: 0, max: 95, step: 1, displayUnit: '%', randomMax: 50, livePreview: true },
    { id: 'trackDrop', label: 'Track Thinning', type: 'range', min: 0, max: 95, step: 1, displayUnit: '%', randomMax: 50, livePreview: true },
    // Randomize keeps Min Track Length short: a long minimum drops every track and blanks the layer.
    { id: 'minTrackLength', label: 'Min Track Length', type: 'range', min: 0, max: 400, step: 1, displayUnit: 'mm', randomMax: 20, livePreview: true },
  ], { after: 'splitChance' });
  /* end w4-creative:truchet */

  // ---- curveShape ----
  /* w4-creative:curveShape */
  {
    // New kinds join the existing Shape select; Points also sets polygon sides and gear teeth.
    const csDefs = CONTROL_DEFS.curveShape || [];
    const kindDef = csDefs.find((d) => d && d.id === 'kind');
    if (kindDef && Array.isArray(kindDef.options)) {
      kindDef.options.push(
        { value: 'polygon', label: 'Polygon' },
        { value: 'superformula', label: 'Superformula' },
        { value: 'gear', label: 'Gear' },
      );
    }
    const pointsDef = csDefs.find((d) => d && d.id === 'points');
    if (pointsDef) pointsDef.showIf = (p) => !p.kind || p.kind === 'star' || p.kind === 'polygon' || p.kind === 'gear';
  }
  const csStraightKind = (p) => !p.kind || p.kind === 'star' || p.kind === 'polygon' || p.kind === 'gear';
  addCreativeControls('curveShape', [
    { id: 'sfM', label: 'Symmetry (m)', type: 'range', min: 0, max: 32, step: 1, showIf: (p) => p.kind === 'superformula', livePreview: true },
    { id: 'sfN1', label: 'Pinch (n1)', type: 'range', min: 0.1, max: 20, step: 0.1, showIf: (p) => p.kind === 'superformula', livePreview: true },
    { id: 'sfN2', label: 'Lobe A (n2)', type: 'range', min: 0.1, max: 20, step: 0.1, showIf: (p) => p.kind === 'superformula', livePreview: true },
    { id: 'sfN3', label: 'Lobe B (n3)', type: 'range', min: 0.1, max: 20, step: 0.1, showIf: (p) => p.kind === 'superformula', livePreview: true },
    { id: 'toothDepth', label: 'Tooth Depth', type: 'range', min: 0.02, max: 0.9, step: 0.01, showIf: (p) => p.kind === 'gear', livePreview: true },
    { id: 'cornerRound', label: 'Corner Roundness', type: 'range', min: 0, max: 1, step: 0.01, showIf: csStraightKind, livePreview: true },
  ], { after: 'petalDenominator' });
  addCreativeControls('curveShape', [
    { id: 'aspect', label: 'Aspect', type: 'range', min: 10, max: 400, step: 1, displayUnit: '%', livePreview: true },
    { id: 'skew', label: 'Skew', type: 'angle', min: -75, max: 75, step: 1, displayUnit: '°', livePreview: true },
    { type: 'section', label: 'Outline' },
    { id: 'rippleAmp', label: 'Ripple', type: 'range', min: 0, max: 60, step: 1, displayUnit: '%', livePreview: true },
    { id: 'rippleFreq', label: 'Ripple Frequency', type: 'range', min: 1, max: 96, step: 1, showIf: (p) => (p.rippleAmp || 0) > 0, livePreview: true },
    { id: 'wobble', label: 'Wobble', type: 'range', min: 0, max: 60, step: 1, displayUnit: '%', livePreview: true },
    { id: 'wobbleScale', label: 'Wobble Detail', type: 'range', min: 1, max: 24, step: 1, showIf: (p) => (p.wobble || 0) > 0, livePreview: true },
    { type: 'section', label: 'Echo' },
    { id: 'echoCount', label: 'Echoes', type: 'range', min: 1, max: 40, step: 1, livePreview: true },
    { id: 'echoEndSize', label: 'Last Echo Size', type: 'range', min: 0, max: 300, step: 1, displayUnit: '%', showIf: (p) => (p.echoCount || 1) > 1, livePreview: true },
    { id: 'echoTwist', label: 'Twist per Echo', type: 'angle', min: -45, max: 45, step: 0.5, displayUnit: '°', showIf: (p) => (p.echoCount || 1) > 1, livePreview: true },
    { id: 'echoDriftX', label: 'Drift X', type: 'range', min: -150, max: 150, step: 1, displayUnit: 'mm', showIf: (p) => (p.echoCount || 1) > 1, livePreview: true },
    { id: 'echoDriftY', label: 'Drift Y', type: 'range', min: -150, max: 150, step: 1, displayUnit: 'mm', showIf: (p) => (p.echoCount || 1) > 1, livePreview: true },
    { id: 'echoMorph', label: 'Morph', type: 'range', min: -100, max: 100, step: 1, displayUnit: '%', showIf: (p) => (p.echoCount || 1) > 1, livePreview: true },
    { id: 'spiralPath', label: 'One Spiral Line', type: 'checkbox', showIf: (p) => (p.echoCount || 1) > 1 },
    { type: 'section', label: 'Ring Array' },
    { id: 'ringCount', label: 'Ring Copies', type: 'range', min: 1, max: 24, step: 1, livePreview: true },
    { id: 'ringRadius', label: 'Ring Radius', type: 'range', min: 0, max: 400, step: 1, displayUnit: '%', showIf: (p) => (p.ringCount || 1) > 1, livePreview: true },
    { id: 'ringOrient', label: 'Face Outward', type: 'checkbox', showIf: (p) => (p.ringCount || 1) > 1 },
    { type: 'section', label: 'Variation' },
    { id: 'copyJitter', label: 'Copy Jitter', type: 'range', min: 0, max: 100, step: 1, displayUnit: '%', livePreview: true },
    { id: 'variationSeed', label: 'Variation Seed', type: 'range', min: 1, max: 999, step: 1, showIf: (p) => (p.wobble || 0) > 0 || (p.copyJitter || 0) > 0, livePreview: true },
  ], { after: 'shapeRotation' });
  /* end w4-creative:curveShape */

  // ---- stitch ----
  /* w4-creative:stitch */
  addCreativeControls('stitch', [
    { id: 'guideAspect', label: 'Aspect', type: 'range', min: 20, max: 300, step: 1, displayUnit: '%', livePreview: true },
  ], { after: 'guideY' });
  addCreativeControls('stitch', [
    { id: 'stepLayers', label: 'Step Layers', type: 'range', min: 1, max: 6, step: 1, livePreview: true },
    { id: 'threadBow', label: 'Thread Bow', type: 'range', min: -100, max: 100, step: 1, displayUnit: '%', livePreview: true },
  ], { after: 'offset' });
  addCreativeControls('stitch', [
    { type: 'section', label: 'Variation' },
    { id: 'threadDrop', label: 'Drop Threads', type: 'range', min: 0, max: 95, step: 1, displayUnit: '%', livePreview: true },
    { id: 'densityFalloff', label: 'Density Falloff', type: 'range', min: -100, max: 100, step: 1, displayUnit: '%', livePreview: true },
    { id: 'threadJitter', label: 'Thread Jitter', type: 'range', min: 0, max: 100, step: 1, displayUnit: '%', livePreview: true },
    { id: 'stitchSeed', label: 'Variation Seed', type: 'range', min: 1, max: 999, step: 1, showIf: (p) => (p.threadJitter || 0) > 0 || (p.threadDrop || 0) > 0 || (p.densityFalloff || 0) !== 0, livePreview: true },
  ], { after: 'repeatRotation' });
  /* end w4-creative:stitch */

  // ---- cellMosaic ----
  /* w4-creative:cellMosaic */
  addCreativeControls('cellMosaic', [
    {
      id: 'clipShape', label: 'Clip Shape', type: 'select',
      options: [
        { value: 'rectangle', label: 'Rectangle' },
        { value: 'circle', label: 'Circle' },
        { value: 'hexagon', label: 'Hexagon' },
      ],
    },
    { id: 'stretch', label: 'Cell Stretch', type: 'range', min: 0.25, max: 4, step: 0.05, displayUnit: 'x', randomMin: 1, randomMax: 2.5, livePreview: true },
    { id: 'stretchAngle', label: 'Stretch Angle', type: 'range', min: 0, max: 180, step: 1, displayUnit: 'deg', livePreview: true, showIf: (p) => (p.stretch ?? 1) !== 1 },
  ], { after: 'clip' });
  addCreativeControls('cellMosaic', [
    {
      id: 'cellStyle', label: 'Cell Style', type: 'select',
      options: [
        { value: 'contours', label: 'Nested Contours' },
        { value: 'hatch', label: 'Hatched' },
        { value: 'circles', label: 'Circles' },
        { value: 'spokes', label: 'Spokes' },
      ],
    },
  ], { after: 'gap' });
  addCreativeControls('cellMosaic', [
    { id: 'hatchAngle', label: 'Hatch Angle', type: 'range', min: 0, max: 180, step: 1, displayUnit: 'deg', livePreview: true, showIf: (p) => p.cellStyle === 'hatch' },
    { id: 'hatchJitter', label: 'Hatch Angle Jitter', type: 'range', min: 0, max: 90, step: 1, displayUnit: 'deg', randomMin: 0, randomMax: 45, livePreview: true, showIf: (p) => p.cellStyle === 'hatch' },
    { id: 'contourBySize', label: 'Contours by Size', type: 'range', min: 0, max: 1, step: 0.05, livePreview: true, showIf: (p) => p.cellStyle !== 'hatch' && p.cellStyle !== 'spokes' },
    { id: 'dropout', label: 'Cell Dropout', type: 'range', min: 0, max: 95, step: 1, displayUnit: '%', randomMin: 0, randomMax: 40, livePreview: true },
  ], { after: 'fillet' });
  /* end w4-creative:cellMosaic */

  // ---- diffGrowth ----
  /* w4-creative:diffGrowth */
  addCreativeControls('diffGrowth', [
    { id: 'startLobes', label: 'Start Lobes', type: 'range', min: 0, max: 16, step: 1, randomMin: 0, randomMax: 7 },
    { id: 'startX', inlineGroup: 'pair-startX-dg', label: 'Start X', type: 'range', min: 0, max: 100, step: 1, displayUnit: '%' },
    { id: 'startY', inlineGroup: 'pair-startX-dg', label: 'Start Y', type: 'range', min: 0, max: 100, step: 1, displayUnit: '%' },
  ], { after: 'startSize' });
  addCreativeControls('diffGrowth', [
    { id: 'anisotropy', label: 'Anisotropy', type: 'range', min: -0.9, max: 0.9, step: 0.01, randomMin: -0.5, randomMax: 0.5 },
    { id: 'anisoAngle', label: 'Anisotropy Angle', type: 'range', min: 0, max: 180, step: 1, displayUnit: 'deg', showIf: (p) => (p.anisotropy ?? 0) !== 0 },
    { id: 'radialGrowth', label: 'Radial Growth', type: 'range', min: -1, max: 1, step: 0.01, randomMin: -0.6, randomMax: 0.6 },
    { id: 'brownian', label: 'Brownian Jitter', type: 'range', min: 0, max: 1, step: 0.01, randomMin: 0, randomMax: 0.4 },
  ], { after: 'curl' });
  addCreativeControls('diffGrowth', [
    { type: 'section', label: 'Outline' },
    { id: 'outlineCount', label: 'Outline Passes', type: 'range', min: 1, max: 8, step: 1, randomMin: 1, randomMax: 3 },
    { id: 'outlineGap', label: 'Outline Gap', type: 'range', min: 0.1, max: 6, step: 0.1, displayUnit: 'mm', showIf: (p) => (p.outlineCount ?? 1) > 1 },
  ], { after: 'seed' });
  /* end w4-creative:diffGrowth */

  // ---- lsystem ----
  /* w4-creative:lsystem */
  addCreativeControls('lsystem', [
    { id: 'turnBias', label: 'Turn Bias', type: 'range', min: -0.6, max: 0.6, step: 0.01, randomMin: -0.2, randomMax: 0.2, livePreview: true },
    { id: 'gravity', label: 'Gravity', type: 'range', min: -45, max: 45, step: 1, displayUnit: 'deg', randomMin: -20, randomMax: 25, livePreview: true },
    { id: 'pruning', label: 'Pruning', type: 'range', min: 0, max: 90, step: 1, displayUnit: '%', randomMin: 0, randomMax: 35, livePreview: true },
  ], { after: 'wind' });
  addCreativeControls('lsystem', [
    { type: 'section', label: 'Leaves' },
    {
      id: 'leafStyle', label: 'Leaves', type: 'select',
      options: [
        { value: 'none', label: 'None' },
        { value: 'dot', label: 'Dots' },
        { value: 'leaf', label: 'Leaf Shapes' },
      ],
    },
    { id: 'leafSize', label: 'Leaf Size', type: 'range', min: 0.5, max: 15, step: 0.1, displayUnit: 'mm', randomMin: 1.5, randomMax: 5, livePreview: true, showIf: (p) => (p.leafStyle || 'none') !== 'none' },
  ], { after: 'passGap' });
  addCreativeControls('lsystem', [
    { id: 'symmetry', label: 'Radial Symmetry', type: 'range', min: 1, max: 12, step: 1, randomMin: 1, randomMax: 6, livePreview: true },
    { id: 'rotation', label: 'Rotation', type: 'range', min: -180, max: 180, step: 1, displayUnit: 'deg', livePreview: true },
  ], { after: 'size' });
  /* end w4-creative:lsystem */

  // ---- reactionDiffusion ----
  /* w4-creative:reactionDiffusion */
  addCreativeControls('reactionDiffusion', [
    { type: 'section', label: 'Gradient' },
    {
      id: 'gradient', label: 'Feed / Kill Gradient', type: 'select',
      options: [
        { value: 'none', label: 'None' },
        { value: 'linear', label: 'Linear' },
        { value: 'radial', label: 'Radial' },
      ],
    },
    {
      id: 'gradientTo', label: 'Blend To', type: 'select',
      options: [
        { value: 'coral', label: 'Coral' },
        { value: 'maze', label: 'Maze' },
        { value: 'spots', label: 'Spots' },
        { value: 'cells', label: 'Dividing Cells' },
      ],
      showIf: (p) => (p.gradient || 'none') !== 'none',
    },
    { id: 'gradientAngle', label: 'Gradient Angle', type: 'range', min: 0, max: 360, step: 1, displayUnit: 'deg', showIf: (p) => p.gradient === 'linear' },
    { id: 'anisotropy', label: 'Anisotropy', type: 'range', min: 0, max: 0.6, step: 0.01, randomMin: 0, randomMax: 0.5 },
    { id: 'anisoAngle', label: 'Anisotropy Angle', type: 'range', min: 0, max: 180, step: 1, displayUnit: 'deg', showIf: (p) => (p.anisotropy ?? 0) > 0 },
  ], { after: 'kill' });
  addCreativeControls('reactionDiffusion', [
    { id: 'contourLevels', label: 'Contour Levels', type: 'range', min: 1, max: 6, step: 1, randomMin: 1, randomMax: 4, livePreview: true },
    { id: 'levelSpread', label: 'Level Spacing', type: 'range', min: 0.02, max: 0.3, step: 0.01, livePreview: true, showIf: (p) => (p.contourLevels ?? 1) > 1 },
  ], { after: 'level' });
  // New Container shapes and Seed layouts extend the existing selects.
  (CONTROL_DEFS.reactionDiffusion || []).forEach((def) => {
    if (!def || !Array.isArray(def.options)) return;
    if (def.id === 'container') {
      def.options.push({ value: 'hexagon', label: 'Hexagon' }, { value: 'ring', label: 'Ring' });
    } else if (def.id === 'seedMode') {
      def.options.push({ value: 'line', label: 'Lines' }, { value: 'grid', label: 'Grid' });
    }
  });
  /* end w4-creative:reactionDiffusion */

  // ---- moire ----
  /* w4-creative:moire */
  {
    const curtain = (p) => p.moireMode !== 'tunnel';
    addCreativeControls('moire', [
      {
        id: 'warpWave',
        label: 'Warp Waveform',
        type: 'select',
        showIf: curtain,
        options: [
          { value: 'sine', label: 'Sine' },
          { value: 'triangle', label: 'Triangle' },
          { value: 'square', label: 'Square' },
          { value: 'saw', label: 'Sawtooth' },
        ],
      },
      { id: 'warpFalloff', label: 'Warp Falloff', type: 'range', min: -100, max: 100, step: 1, displayUnit: '%', showIf: curtain, livePreview: true },
    ], { after: 'phaseStep' });
    addCreativeControls('moire', [
      { id: 'lineJitter', label: 'Line Jitter', type: 'range', min: 0, max: 100, step: 1, displayUnit: '%', randomMin: 0, randomMax: 40, showIf: curtain, livePreview: true },
      { id: 'dashLength', label: 'Dash Length', type: 'range', min: 0, max: 30, step: 0.5, displayUnit: 'mm', randomMin: 0, randomMax: 0, showIf: curtain, livePreview: true },
      { id: 'dashGap', label: 'Dash Gap', type: 'range', min: 0.2, max: 30, step: 0.1, displayUnit: 'mm', showIf: (p) => curtain(p) && Number(p.dashLength) > 0, livePreview: true },
    ], { after: 'circleShift' });
    addCreativeControls('moire', [
      { type: 'section', label: 'Composition', showIf: curtain },
      { id: 'centerX', label: 'Center X', type: 'range', min: -150, max: 150, step: 1, displayUnit: 'mm', showIf: curtain, livePreview: true },
      { id: 'centerY', label: 'Center Y', type: 'range', min: -100, max: 100, step: 1, displayUnit: 'mm', showIf: curtain, livePreview: true },
      {
        id: 'clipShape',
        label: 'Clip Shape',
        type: 'select',
        showIf: curtain,
        options: [
          { value: 'rect', label: 'Page' },
          { value: 'circle', label: 'Circle' },
        ],
      },
      { id: 'clipRadius', label: 'Clip Radius', type: 'range', min: 5, max: 200, step: 1, displayUnit: 'mm', showIf: (p) => curtain(p) && p.clipShape === 'circle', livePreview: true },
    ], { after: 'fieldPens' });
  }
  /* end w4-creative:moire */

  // ---- waveInterference ----
  /* w4-creative:waveInterference */
  addCreativeControls('waveInterference', [
    {
      id: 'waveform',
      label: 'Waveform',
      type: 'select',
      options: [
        { value: 'sine', label: 'Sine' },
        { value: 'triangle', label: 'Triangle' },
        { value: 'square', label: 'Square (soft)' },
        { value: 'saw', label: 'Sawtooth' },
      ],
    },
    { id: 'attenuation', label: 'Attenuation', type: 'range', min: 0, max: 100, step: 1, displayUnit: '%', randomMin: 0, randomMax: 60, livePreview: true },
    { type: 'section', label: 'Arrangement' },
    {
      id: 'arrangement',
      label: 'Source Layout',
      type: 'select',
      options: [
        { value: 'manual', label: 'Manual (per source)' },
        { value: 'ring', label: 'Ring' },
        { value: 'line', label: 'Line' },
        { value: 'grid', label: 'Grid' },
        { value: 'random', label: 'Random (seed)' },
      ],
    },
    { id: 'arrangeRadius', label: 'Layout Size', type: 'range', min: 0, max: 150, step: 1, displayUnit: '%', showIf: (p) => ['ring', 'line', 'grid'].includes(p.arrangement), livePreview: true },
    { id: 'arrangeRotation', label: 'Layout Rotation', type: 'angle', min: -180, max: 180, step: 1, displayUnit: '\u00b0', livePreview: true },
    { id: 'placementJitter', label: 'Placement Jitter', type: 'range', min: 0, max: 50, step: 1, displayUnit: '%', randomMin: 0, randomMax: 15, livePreview: true },
  ], { after: 'combine' });
  addCreativeControls('waveInterference', [
    {
      id: 'clipShape',
      label: 'Clip Shape',
      type: 'select',
      options: [
        { value: 'rect', label: 'Page' },
        { value: 'circle', label: 'Circle' },
      ],
    },
    { id: 'clipRadius', label: 'Clip Radius', type: 'range', min: 5, max: 200, step: 1, displayUnit: 'mm', showIf: (p) => p.clipShape === 'circle', livePreview: true },
  ], { after: 'resolution' });
  /* end w4-creative:waveInterference */

  // ---- radialRays ----
  /* w4-creative:radialRays */
  addCreativeControls('radialRays', [
    { type: 'section', label: 'Ray Variation' },
    { id: 'lengthJitter', label: 'Length Jitter', type: 'range', min: 0, max: 100, step: 1, displayUnit: '%', randomMin: 0, randomMax: 50, livePreview: true },
    { id: 'angleJitter', label: 'Angle Jitter', type: 'range', min: 0, max: 100, step: 1, displayUnit: '%', randomMin: 0, randomMax: 30, livePreview: true },
    { id: 'rayDropout', label: 'Ray Dropout', type: 'range', min: 0, max: 95, step: 1, displayUnit: '%', randomMin: 0, randomMax: 30, livePreview: true },
    { id: 'lobeCount', label: 'Length Lobes', type: 'range', min: 0, max: 36, step: 1, randomMin: 0, randomMax: 8, livePreview: true },
    { id: 'lobeDepth', label: 'Lobe Depth', type: 'range', min: 0, max: 100, step: 1, displayUnit: '%', showIf: (p) => Number(p.lobeCount) > 0, livePreview: true },
  ], { after: 'gapGrowth' });
  addCreativeControls('radialRays', [
    {
      id: 'rayShape',
      label: 'Ray Shape',
      type: 'select',
      showIf: (p) => !(Number(p.waveAmp) > 0),
      options: [
        { value: 'line', label: 'Hairline' },
        { value: 'wedge', label: 'Wedge (spike)' },
      ],
    },
    { id: 'wedgeWidth', label: 'Wedge Width', type: 'range', min: 0.1, max: 20, step: 0.1, displayUnit: 'mm', showIf: (p) => p.rayShape === 'wedge' && !(Number(p.waveAmp) > 0), livePreview: true },
  ], { after: 'dashGap' });
  /* end w4-creative:radialRays */

  // ---- marbling ----
  /* w4-creative:marbling */
  addCreativeControls('marbling', [
    { type: 'section', label: 'Ink Drops' },
    { id: 'ringBias', label: 'Ring Spacing Bias', type: 'range', min: 0.2, max: 5, step: 0.05, randomMin: 0.5, randomMax: 2, livePreview: true },
    { id: 'dropWobble', label: 'Drop Wobble', type: 'range', min: 0, max: 60, step: 1, displayUnit: '%', randomMin: 0, randomMax: 25, livePreview: true },
    { id: 'wobbleLobes', label: 'Wobble Lobes', type: 'range', min: 1, max: 24, step: 1, showIf: (p) => Number(p.dropWobble) > 0, livePreview: true },
    { type: 'section', label: 'Composition' },
    { id: 'artRotation', label: 'Rotation', type: 'angle', min: -180, max: 180, step: 1, displayUnit: '\u00b0', livePreview: true },
    { id: 'artScale', label: 'Scale', type: 'range', min: 10, max: 400, step: 1, displayUnit: '%', livePreview: true },
    { id: 'artOffsetX', label: 'Offset X', type: 'range', min: -150, max: 150, step: 1, displayUnit: 'mm', livePreview: true },
    { id: 'artOffsetY', label: 'Offset Y', type: 'range', min: -100, max: 100, step: 1, displayUnit: 'mm', livePreview: true },
    {
      id: 'symmetry',
      label: 'Symmetry',
      type: 'select',
      options: [
        { value: 'none', label: 'None' },
        { value: 'x', label: 'Mirror Left / Right' },
        { value: 'y', label: 'Mirror Top / Bottom' },
        { value: 'xy', label: 'Mirror Both (4-fold)' },
        { value: 'rot3', label: 'Rotate 3-fold' },
        { value: 'rot4', label: 'Rotate 4-fold' },
        { value: 'rot6', label: 'Rotate 6-fold' },
      ],
    },
    {
      id: 'trayShape',
      label: 'Tray Clip',
      type: 'select',
      options: [
        { value: 'none', label: 'None (page)' },
        { value: 'circle', label: 'Circle' },
      ],
    },
    { id: 'trayRadius', label: 'Tray Radius', type: 'range', min: 5, max: 200, step: 1, displayUnit: 'mm', showIf: (p) => p.trayShape === 'circle', livePreview: true },
  ], { after: 'segment' });
  /* end w4-creative:marbling */

  // ---- conformal ----
  /* w4-creative:conformal */
  {
    // Two new complex maps join the existing Complex Map select.
    const mapDef = (CONTROL_DEFS.conformal || []).find((d) => d && d.id === 'mapType');
    if (mapDef && Array.isArray(mapDef.options) && !mapDef.options.some((o) => o.value === 'joukowski')) {
      mapDef.options.push({ value: 'joukowski', label: 'Joukowski (airfoil flow)' }, { value: 'sine', label: 'Sine (sin z strip)' });
    }
    addCreativeControls('conformal', [
      { id: 'airfoilCamber', label: 'Airfoil Camber', type: 'range', min: -0.5, max: 0.5, step: 0.01, showIf: (p) => p.mapType === 'joukowski', livePreview: true },
      { id: 'airfoilThickness', label: 'Airfoil Thickness', type: 'range', min: 0, max: 0.45, step: 0.01, showIf: (p) => p.mapType === 'joukowski', livePreview: true },
    ], { after: 'exponent' });
    addCreativeControls('conformal', [
      {
        id: 'lineStyle',
        label: 'Line Style',
        type: 'select',
        showIf: (p) => p.output !== 'dashes',
        options: [
          { value: 'solid', label: 'Solid' },
          { value: 'dashed', label: 'Dashed' },
          { value: 'dotted', label: 'Dotted' },
        ],
      },
      { id: 'lineDashLength', label: 'Dash / Dot Spacing', type: 'range', min: 0.5, max: 40, step: 0.5, displayUnit: 'mm', showIf: (p) => p.output !== 'dashes' && (p.lineStyle === 'dashed' || p.lineStyle === 'dotted'), livePreview: true },
    ], { after: 'focusDensity' });
    addCreativeControls('conformal', [
      { id: 'dashJitter', label: 'Dash Jitter', type: 'range', min: 0, max: 100, step: 1, displayUnit: '%', randomMin: 0, randomMax: 50, showIf: (p) => p.output === 'dashes', livePreview: true },
      {
        id: 'dashScale',
        label: 'Dash Length Mode',
        type: 'select',
        showIf: (p) => p.output === 'dashes',
        options: [
          { value: 'fixed', label: 'Fixed' },
          { value: 'stretch', label: 'Follow Field Stretch' },
        ],
      },
    ], { after: 'dashLength' });
  }
  /* end w4-creative:conformal */

  // ---- isoVoxel ----
  /* w4-creative:isoVoxel */
  addCreativeControls('isoVoxel', [
    { type: 'section', label: 'Footprint and Heights' },
    {
      id: 'clipShape', label: 'Footprint Shape', type: 'select',
      options: [
        { value: 'square', label: 'Square (Full Grid)' },
        { value: 'circle', label: 'Circle' },
        { value: 'diamond', label: 'Diamond' },
        { value: 'cross', label: 'Cross' },
        { value: 'ring', label: 'Ring' },
      ],
    },
    { id: 'terraceStep', label: 'Terrace Step', type: 'range', min: 1, max: 8, step: 1, randomMin: 1, randomMax: 3, livePreview: true },
    { id: 'heightJitter', label: 'Height Jitter', type: 'range', min: 0, max: 1, step: 0.01, randomMin: 0, randomMax: 0.6, livePreview: true },
  ], { after: 'doorWidth' });
  addCreativeControls('isoVoxel', [
    { id: 'hatchJitter', label: 'Hatch Angle Jitter', type: 'range', min: 0, max: 45, step: 1, displayUnit: '\u00b0', randomMin: 0, randomMax: 20, livePreview: true },
    {
      id: 'crossHatch', label: 'Cross-Hatch', type: 'select',
      options: [
        { value: 'off', label: 'Off' },
        { value: 'shaded', label: 'Full-Tone Faces' },
        { value: 'all', label: 'All Hatched Faces' },
      ],
    },
  ], { after: 'rightAngle' });
  /* end w4-creative:isoVoxel */

  // ---- noiseTorus ----
  /* w4-creative:noiseTorus */
  addCreativeControls('noiseTorus', [
    { id: 'tubeAspect', label: 'Tube Flatness', type: 'range', min: 0.15, max: 1, step: 0.01, randomMin: 0.4, randomMax: 1, livePreview: true },
    { id: 'twist', label: 'Twist (Turns)', type: 'range', min: -8, max: 8, step: 1, randomMin: -3, randomMax: 3, livePreview: true },
    { id: 'lobes', label: 'Lobes', type: 'range', min: 0, max: 12, step: 1, randomMin: 0, randomMax: 6, livePreview: true },
    { id: 'lobeDepth', label: 'Lobe Depth', type: 'range', min: 0, max: 0.6, step: 0.01, showIf: (p) => Number(p.lobes) > 0, livePreview: true },
    { id: 'centerX', inlineGroup: 'pair-centerX-ntor', label: 'Center X', type: 'range', min: -50, max: 50, step: 1, displayUnit: '%', livePreview: true },
    { id: 'centerY', inlineGroup: 'pair-centerX-ntor', label: 'Center Y', type: 'range', min: -50, max: 50, step: 1, displayUnit: '%', livePreview: true },
  ], { after: 'size' });
  addCreativeControls('noiseTorus', [
    { id: 'crossRings', label: 'Cross Rings (Woven Grid)', type: 'checkbox' },
  ], { after: 'ringSamples' });
  /* end w4-creative:noiseTorus */

  // ---- scaleTess ----
  /* w4-creative:scaleTess */
  // New outline shapes join the existing Scale Shape select (one control, more families).
  (() => {
    const shapeDef = (CONTROL_DEFS.scaleTess || []).find((d) => d && d.id === 'baseCurve');
    if (shapeDef && Array.isArray(shapeDef.options)) {
      shapeDef.options.push({ value: 'scalloped', label: 'Scalloped' }, { value: 'dented', label: 'Dented (Heart)' });
    }
  })();
  addCreativeControls('scaleTess', [
    { id: 'fanAngle', label: 'Fan Direction', type: 'range', min: -180, max: 180, step: 5, displayUnit: '\u00b0', showIf: (p) => p.mode !== 'hexFan', livePreview: true },
    { id: 'ringGrowth', label: 'Arc Spacing Curve', type: 'range', min: 0.3, max: 3, step: 0.05, randomMin: 0.6, randomMax: 1.8, showIf: (p) => p.mode !== 'hexFan', livePreview: true },
    { type: 'section', label: 'Cell Variation', showIf: (p) => p.mode !== 'hexFan' },
    { id: 'sizeJitter', label: 'Size Jitter', type: 'range', min: 0, max: 0.8, step: 0.01, randomMin: 0, randomMax: 0.4, showIf: (p) => p.mode !== 'hexFan', livePreview: true },
    { id: 'angleJitter', label: 'Turn Jitter', type: 'range', min: 0, max: 90, step: 1, displayUnit: '\u00b0', randomMin: 0, randomMax: 25, showIf: (p) => p.mode !== 'hexFan', livePreview: true },
  ], { after: 'fanSweep' });
  /* end w4-creative:scaleTess */

  // ---- squiggleSpiral ----
  /* w4-creative:squiggleSpiral */
  addCreativeControls('squiggleSpiral', [
    { type: 'section', label: 'Spiral Shape' },
    {
      id: 'spiralShape', label: 'Spiral Shape', type: 'select',
      options: [
        { value: 'circle', label: 'Circle' },
        { value: 'square', label: 'Square' },
        { value: 'rose', label: 'Rose (Lobed)' },
      ],
    },
    { id: 'roseLobes', label: 'Rose Lobes', type: 'range', min: 2, max: 16, step: 1, randomMin: 3, randomMax: 8, showIf: (p) => p.spiralShape === 'rose', livePreview: true },
    { id: 'roseDepth', label: 'Rose Depth', type: 'range', min: 0, max: 0.6, step: 0.01, showIf: (p) => p.spiralShape === 'rose', livePreview: true },
    { id: 'spiralAspect', label: 'Aspect (Squash)', type: 'range', min: 0.2, max: 1, step: 0.01, randomMin: 0.5, randomMax: 1, livePreview: true },
    { id: 'spiralRotation', label: 'Rotation', type: 'range', min: 0, max: 360, step: 1, displayUnit: '\u00b0', livePreview: true },
    { id: 'spiralExtent', label: 'Spiral Extent', type: 'range', min: 5, max: 100, step: 1, displayUnit: '%', livePreview: true },
    { id: 'wobble', label: 'Wobble', type: 'range', min: 0, max: 10, step: 0.1, displayUnit: 'mm', randomMin: 0, randomMax: 3, livePreview: true },
  ], { after: 'centerY' });
  addCreativeControls('squiggleSpiral', [
    {
      id: 'squiggleWave', label: 'Squiggle Wave', type: 'select',
      options: [
        { value: 'sine', label: 'Sine' },
        { value: 'triangle', label: 'Zigzag (Triangle)' },
        { value: 'square', label: 'Square' },
        { value: 'saw', label: 'Sawtooth' },
      ],
    },
  ], { after: 'detail' });
  /* end w4-creative:squiggleSpiral */
  /* end w4-creative */


  // ── Universal preset control ──────────────────────────────────────────────
  // Every remaining algorithm gets a "Presets" section + preset selector at the
  // top of its panel so the universal gallery (which intercepts any `preset`
  // control whose library is non-empty) can mount. Algorithms that already
  // declare a preset control (harmonograph, petalis, terrain, pendula) are left
  // untouched. Options are derived from the per-system library so the <select>
  // fallback (used only if the gallery component is missing) still lists them.
  const PRESET_CONTROL_SYSTEMS = [
    'rings', 'svgDistort', 'flowfield', 'boids', 'attractor', 'hyphae',
    'lissajous', 'wavetable', 'topo', 'grid', 'rainfall', 'phylla',
    'spiral', 'shapePack', 'spirograph', 'spiralizer', 'polyhedron',
    'topoform', 'rasterPlane', 'text', 'halftone', 'imageWeave', 'imageTrace',
    'stitch', 'moire',
    'marbling', 'radialRays', /* w2-gen-c */
    'codeSketch', /* w3-gen-c */
    'smartTrace', /* w2-image-c */
    'squiggleSpiral', 'waveInterference', 'scaleTess', /* w2-gen-d */
    'conformal', /* w3-gen-e */
    /* w2-gen-b */ 'diffGrowth', 'cellMosaic', /* end w2-gen-b */
    /* w3-gen-b */ 'lsystem', /* end w3-gen-b */
    /* w2-gen-a */ 'truchet', 'aperiodic', /* end w2-gen-a */
    /* w3-gen-a */ 'reactionDiffusion', 'noiseTorus', /* end w3-gen-a */
    'curveShape', /* w2-workflow */
    'isoVoxel', /* w3-gen-d */
  ];
  const presetOptionsFor = (system) => {
    const lib = (window.Vectura && window.Vectura.PresetLibraries
      && window.Vectura.PresetLibraries[system]) || [];
    return [
      { value: 'custom', label: 'Custom' },
      ...lib.map((preset) => ({ value: preset.id, label: preset.name })),
    ];
  };
  PRESET_CONTROL_SYSTEMS.forEach((system) => {
    const defs = CONTROL_DEFS[system];
    if (!Array.isArray(defs)) return;
    if (defs.some((def) => def && def.id === 'preset')) return; // already wired
    defs.unshift(
      { type: 'section', label: 'Presets' },
      { id: 'preset', label: 'Preset', type: 'select', options: presetOptionsFor(system) },
    );
  });

  const ns = (window.Vectura = window.Vectura || {});
  const ui = (ns.UI = ns.UI || {});
  ui.CONTROL_DEFS = CONTROL_DEFS;
})();
