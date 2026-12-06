/**
 * Parameter info copy for "wavetable". See common.js for the entry schema.
 *
 * Most keys below are Noise Rack controls ('wavetable.amplitude', 'wavetable.noiseTileMode' ...).
 * The wavetable noise definitions are shared, so the same keys also appear in other algorithms
 * that use the Noise Rack. The copy therefore says "this noise layer" and avoids wavetable-only wording.
 */
(() => {
  const G = (typeof window !== 'undefined' ? window : globalThis);
  const Vectura = (G.Vectura = G.Vectura || {});

  // Small stack: few lines so only the pinned parameter changes between the two renders.
  const WT = { lines: 16, lineStructure: 'horizontal', gap: 1, tilt: 0, lineOffset: 180, continuity: 'none' };
  // Noise-layer preview: one layer of the chosen type; the variants then change one control.
  const wtNoise = (noiseOverrides, variants, base = {}) => ({
    type: 'wavetable',
    base: { ...WT, ...base },
    noiseOverrides,
    variants,
  });

  // Modal gallery for Noise Type: one render per noise type. Built on first use because the option
  // list lives in the UI data tables, which load after this file. Registered under a helper key that
  // no control uses, so the coverage script never counts it.
  const GALLERY_KEY = 'wavetable.noiseTypeGallery';
  const noiseTypeGallery = (ui) => {
    const V = G.Vectura;
    const data = V.UI?.ControlDefsData;
    const options = data?.WAVE_NOISE_OPTIONS || [];
    const descriptions = data?.WAVE_NOISE_DESCRIPTIONS || {};
    if (!V.PARAM_INFO[GALLERY_KEY]) {
      V.PARAM_INFO[GALLERY_KEY] = {
        title: 'Noise Type gallery',
        description: 'Every noise type on the same small wavetable.',
        illustrate: true,
        preview: {
          type: 'wavetable',
          base: { lines: 40, gap: 1.2, tilt: 0, lineOffset: 0, noises: [] },
          variants: options.map((opt) => ({
            label: opt.label,
            overrides: { noiseOverrides: { type: opt.value, amplitude: 6, zoom: 0.03, freq: 1, enabled: true } },
          })),
        },
      };
    }
    const items = V.UI?.previewApi?.buildPreviewData?.(GALLERY_KEY, ui, { strokeWidth: 0.8 }) || [];
    const cards = items.map((item, i) => {
      const desc = descriptions[options[i]?.value] || '';
      return `
        <div class="modal-illustration">
          <div class="modal-ill-label">${item.label}</div>
          ${desc ? `<div class="modal-ill-desc">${desc}</div>` : ''}
          ${item.svg}
        </div>`;
    }).join('');
    return `
      <p class="modal-text">
        Each noise type shapes line displacement differently. Image modes use uploaded luminance as the base signal.
      </p>
      <div class="modal-illustrations scrollable">
        ${cards}
      </div>
    `;
  };

  Object.assign((Vectura.PARAM_INFO = Vectura.PARAM_INFO || {}), {
    // ---- Layout of the line stack ----
    'wavetable.preset': {
      title: 'Preset',
      description: 'Loads a saved set of wavetable settings. Choosing one replaces the current values.',
      illustrate: false,
    },
    'wavetable.lineStructure': {
      title: 'Line Structure',
      description:
        'Sets the base line layout that the noise then bends: rows, columns, both, an isometric grid, or crossing diagonals.',
      illustrate: true,
      preview: {
        type: 'wavetable',
        base: { ...WT, lines: 14 },
        variants: [
          { label: 'Horizontal', overrides: { lineStructure: 'horizontal' } },
          { label: 'Isometric', overrides: { lineStructure: 'isometric' } },
        ],
      },
    },
    'wavetable.lines': {
      title: 'Lines',
      description: 'Sets how many rows the stack has. Layouts with two line sets share this count between the sets.',
      illustrate: false,
    },
    'wavetable.gap': {
      title: 'Line Gap',
      description:
        'Scales the spacing between rows. Below 1 the rows bunch toward the middle. Above 1 has no further effect, because rows already fill the page.',
      illustrate: false,
    },
    'wavetable.tilt': {
      title: 'Row Shift',
      description:
        'Slides each row sideways a little more than the row above, which shears the stack. In Isometric, the whole lattice shears together.',
      illustrate: true,
      preview: {
        type: 'wavetable',
        base: { ...WT, noises: [{ enabled: true, type: 'simplex', amplitude: 0 }] },
        variants: [
          { label: 'Shift 0', overrides: { tilt: 0 } },
          { label: 'Shift 8', overrides: { tilt: 8 } },
        ],
      },
    },
    'wavetable.lineOffset': {
      title: 'Line Offset Angle',
      description:
        'Sets the direction the noise pushes each point. 0° and 180° push up and down. 90° and 270° push sideways.',
      illustrate: false,
    },
    'wavetable.continuity': {
      title: 'Continuity',
      description:
        'None draws each row alone. Single joins all rows into one zigzag line. Double adds short joins at both row ends. Horizontal rows only.',
      illustrate: true,
      preview: {
        type: 'wavetable',
        base: { ...WT, lines: 10 },
        variants: [
          { label: 'None', overrides: { continuity: 'none' } },
          { label: 'Single', overrides: { continuity: 'single' } },
        ],
      },
    },

    // ---- Staircase ----
    'wavetable.quantizeLevels': {
      title: 'Quantize Levels',
      description: 'Snaps the noise push to this many height steps, which gives a staircase look. 0 or 1 turns it off.',
      illustrate: true,
      preview: {
        type: 'wavetable',
        base: { ...WT },
        variants: [
          { label: 'Off', overrides: { quantizeLevels: 0 } },
          { label: '5 levels', overrides: { quantizeLevels: 5, quantizeSoftness: 0 } },
        ],
      },
    },
    'wavetable.quantizeSoftness': {
      title: 'Step Softness',
      description: 'Rounds the corners between steps. 0 gives hard steps; 1 gives smooth ramps. Needs 2 or more levels.',
      illustrate: false,
    },

    // ---- Spacing and thickness ----
    'wavetable.spacingLaw': {
      title: 'Spacing Law',
      description: 'Changes how rows are spaced down the page. The tight options bunch rows at the top, bottom, center or edges.',
      illustrate: true,
      preview: {
        type: 'wavetable',
        base: { ...WT, spacingAmount: 0.8 },
        variants: [
          { label: 'Even', overrides: { spacingLaw: 'even' } },
          { label: 'Tight at Top', overrides: { spacingLaw: 'easeIn' } },
        ],
      },
    },
    'wavetable.spacingAmount': {
      title: 'Spacing Amount',
      description: 'Sets how strongly the spacing law bunches rows. 0 spaces rows evenly; 1 bunches them the most.',
      illustrate: false,
    },
    'wavetable.thicknessLaw': {
      title: 'Thickness Progression',
      description:
        'Adds extra copies beside some rows to make them look bolder: toward the bottom, the top, or the center. Needs Extra Passes above 0.',
      illustrate: true,
      preview: {
        type: 'wavetable',
        base: { ...WT, lines: 10, thicknessPasses: 4, thicknessGap: 0.8 },
        variants: [
          { label: 'Off', overrides: { thicknessLaw: 'off' } },
          { label: 'Thicker at Bottom', overrides: { thicknessLaw: 'grow' } },
        ],
      },
    },
    'wavetable.thicknessPasses': {
      title: 'Extra Passes',
      description: 'Sets the most extra copies the boldest rows get. Each copy sits a little lower than the one before.',
      illustrate: false,
    },
    'wavetable.thicknessGap': {
      title: 'Pass Gap',
      description: 'Sets the distance between a row and its extra copies, in millimeters.',
      illustrate: false,
    },
    'wavetable.jitter': {
      title: 'Line Jitter',
      description: 'Moves each row up or down by a random amount, up to half the row spacing at 1. 0 keeps rows evenly spaced.',
      illustrate: false,
    },

    // ---- Envelope ----
    'wavetable.envelopeShape': {
      title: 'Envelope Shape',
      description:
        'Limits where the noise acts across the width. Single Bump keeps it in one zone. Calm Center removes it from that zone. Off applies it everywhere.',
      illustrate: true,
      preview: {
        type: 'wavetable',
        base: { ...WT, envelopeWidth: 50, envelopeCenter: 0, envelopeLift: 0, noises: [{ enabled: true, type: 'simplex', amplitude: 18, zoom: 0.03 }] },
        variants: [
          { label: 'Off', overrides: { envelopeShape: 'off' } },
          { label: 'Single Bump', overrides: { envelopeShape: 'bump' } },
        ],
      },
    },
    'wavetable.envelopeWidth': {
      title: 'Envelope Width',
      description: 'Sets how wide the envelope zone is, as a percent of the width.',
      illustrate: false,
    },
    'wavetable.envelopeCenter': {
      title: 'Envelope Center',
      description: 'Moves the envelope zone left (negative) or right (positive) of the middle, as a percent of the width.',
      illustrate: false,
    },
    'wavetable.envelopeLift': {
      title: 'Bump Lift',
      description: 'Raises the lines inside the bump by this many millimeters. Negative values lower them.',
      illustrate: false,
    },

    // ---- Polar fan ----
    'wavetable.fanMode': {
      title: 'Fan Mode',
      description: 'Polar Fan bends the rows into arcs around one point, like a fan. Off keeps straight rows. Horizontal rows only.',
      illustrate: true,
      preview: {
        type: 'wavetable',
        base: { ...WT, fanSweep: 180, fanInner: 15 },
        variants: [
          { label: 'Off', overrides: { fanMode: 'off' } },
          { label: 'Polar Fan', overrides: { fanMode: 'polar' } },
        ],
      },
    },
    'wavetable.fanSweep': {
      title: 'Fan Sweep',
      description: 'Sets the opening angle of the fan, in degrees. Larger values wrap the rows around more of a circle.',
      illustrate: true,
      preview: {
        type: 'wavetable',
        base: { ...WT, fanMode: 'polar', fanInner: 15 },
        variants: [
          { label: '90°', overrides: { fanSweep: 90 } },
          { label: '300°', overrides: { fanSweep: 300 } },
        ],
      },
    },
    'wavetable.fanInner': {
      title: 'Inner Radius',
      description: 'Leaves an empty hole in the middle of the fan, as a percent of the fan radius. 0 starts the rows at the center.',
      illustrate: false,
    },

    // ---- Dropout ----
    'wavetable.dropoutRamp': {
      title: 'Dropout Ramp',
      description:
        'Breaks rows into dashes by removing random short pieces. 0 keeps solid rows. Higher values remove more, rising along the chosen gradient.',
      illustrate: true,
      preview: {
        type: 'wavetable',
        base: { ...WT, dropoutDirection: 'down', dropoutDash: 8 },
        variants: [
          { label: 'Ramp 0', overrides: { dropoutRamp: 0 } },
          { label: 'Ramp 0.9', overrides: { dropoutRamp: 0.9 } },
        ],
      },
    },
    'wavetable.dropoutDirection': {
      title: 'Dropout Gradient',
      description: 'Sets where rows break up the most. Rows stay solid at the opposite side.',
      illustrate: false,
    },
    'wavetable.dropoutDash': {
      title: 'Dash Length',
      description: 'Sets the length of each piece that can be removed, in millimeters. Short pieces give fine dashes.',
      illustrate: false,
    },

    // ---- Edge and vertical dampening, margins ----
    'wavetable.dampenExtremes': {
      title: 'Dampen Extremes',
      description: 'Scales back noise that would push a line past the top or bottom margin, so lines stay on the page.',
      illustrate: false,
    },
    'wavetable.overlapPadding': {
      title: 'Overlap Padding',
      description: 'Stops rows from crossing by flattening a row where it would touch the row below. Higher values keep rows farther apart. 0 allows overlap.',
      illustrate: false,
    },
    'wavetable.flatCaps': {
      title: 'Flat Top/Bottom',
      description: 'Adds a straight line without noise at the top and at the bottom of the stack to frame it.',
      illustrate: false,
    },
    'wavetable.edgeFadeMode': {
      title: 'Edge Noise Dampening Mode',
      description: 'Chooses whether noise is dampened at the left edge, the right edge, or both.',
      illustrate: false,
    },
    'wavetable.edgeFade': {
      title: 'Edge Noise Dampening Amount',
      description: 'Sets how strongly noise is reduced near the left and right edges (0-100). Needs a Threshold above 0.',
      illustrate: true,
      preview: {
        type: 'wavetable',
        base: { ...WT, edgeFadeMode: 'both', edgeFadeThreshold: 35, edgeFadeFeather: 25 },
        variants: [
          { label: 'Amount 0', overrides: { edgeFade: 0 } },
          { label: 'Amount 100', overrides: { edgeFade: 100 } },
        ],
      },
    },
    'wavetable.edgeFadeThreshold': {
      title: 'Edge Noise Dampening Threshold',
      description: 'Sets how far in from the left and right edges the dampening reaches (0-100). At 100 it covers the full width.',
      illustrate: false,
    },
    'wavetable.edgeFadeFeather': {
      title: 'Edge Noise Dampening Feather',
      description: 'Softens the boundary of the dampened zone over a 0-100 span. 0 gives a hard edge.',
      illustrate: false,
    },
    'wavetable.verticalFade': {
      title: 'Vertical Noise Dampening Amount',
      description: 'Sets how strongly noise is reduced toward the top and bottom (0-100). Needs a Threshold above 0.',
      illustrate: true,
      preview: {
        type: 'wavetable',
        base: { ...WT, verticalFadeMode: 'both', verticalFadeThreshold: 35, verticalFadeFeather: 0 },
        variants: [
          { label: 'Amount 0', overrides: { verticalFade: 0 } },
          { label: 'Amount 100', overrides: { verticalFade: 100 } },
        ],
      },
    },
    'wavetable.verticalFadeThreshold': {
      title: 'Vertical Noise Dampening Threshold',
      description: 'Sets how far in from the top and bottom the dampening reaches (0-100). At 100 it covers the full height.',
      illustrate: false,
    },
    'wavetable.verticalFadeFeather': {
      title: 'Vertical Noise Dampening Feather',
      description: 'Softens the boundary of the dampened zone over a 0-100 span. 0 gives a hard edge.',
      illustrate: false,
    },
    'wavetable.verticalFadeMode': {
      title: 'Vertical Noise Dampening Mode',
      description: 'Chooses whether noise is dampened at the top, the bottom, or both.',
      illustrate: false,
    },

    // ---- Noise layer: type, strength, scale ----
    'wavetable.noiseType': {
      title: 'Noise Type',
      description: 'Sets the pattern this noise layer uses to move the lines. Types range from smooth hills to stripes, cells and images.',
      illustrate: true,
      preview: wtNoise({ type: 'simplex' }, [
        { label: 'Simplex', overrides: { noiseOverrides: { type: 'simplex' } } },
        { label: 'Ridged', overrides: { noiseOverrides: { type: 'ridged' } } },
      ]),
      body: (ui) => noiseTypeGallery(ui),
      hidePreview: true,
    },
    'wavetable.noiseBlend': {
      title: 'Blend Mode',
      description:
        'Sets how this layer mixes with the layers above it: Additive, Subtract, Multiply, Max or Min. Hatching Density modes scale this layer by how far the layers above already push.',
      illustrate: true,
      preview: {
        type: 'wavetable',
        base: { ...WT },
        variants: [
          {
            label: 'Additive',
            overrides: {
              noises: [
                { enabled: true, type: 'simplex', amplitude: 10, zoom: 0.012 },
                { enabled: true, type: 'stripes', amplitude: 3, zoom: 0.08, blend: 'add' },
              ],
            },
          },
          {
            label: 'Max',
            overrides: {
              noises: [
                { enabled: true, type: 'simplex', amplitude: 10, zoom: 0.012 },
                { enabled: true, type: 'stripes', amplitude: 3, zoom: 0.08, blend: 'max' },
              ],
            },
          },
        ],
      },
    },
    'wavetable.noiseApplyMode': {
      title: 'Apply Mode',
      description: 'Top Down samples the noise in page space. Linear samples it along the length of the spiral path.',
      illustrate: false,
    },
    'wavetable.amplitude': {
      title: 'Noise Amplitude',
      description:
        'Sets how far this noise layer moves the lines. Negative values push the opposite way. 0 gives no movement.',
      illustrate: true,
      preview: wtNoise({ type: 'simplex' }, [
        { label: 'Amplitude 3', overrides: { noiseOverrides: { amplitude: 3 } } },
        { label: 'Amplitude 14', overrides: { noiseOverrides: { amplitude: 14 } } },
      ]),
    },
    'wavetable.zoom': {
      title: 'Noise Zoom',
      description:
        'Sets how fine this noise pattern is. Low values give broad, slow waves. High values give tight, busy ones. For Polygon, higher values make a bigger shape.',
      illustrate: true,
      preview: wtNoise({ type: 'simplex' }, [
        { label: 'Zoom 0.01', overrides: { noiseOverrides: { zoom: 0.01 } } },
        { label: 'Zoom 0.05', overrides: { noiseOverrides: { zoom: 0.05 } } },
      ]),
    },
    'wavetable.freq': {
      title: 'Frequency',
      description: 'Squeezes this noise pattern sideways. Higher values give more waves across the width and keep the height the same.',
      illustrate: true,
      preview: wtNoise({ type: 'simplex' }, [
        { label: 'Freq 0.5', overrides: { noiseOverrides: { freq: 0.5 } } },
        { label: 'Freq 3', overrides: { noiseOverrides: { freq: 3 } } },
      ]),
    },
    'wavetable.noiseAngle': {
      title: 'Noise Angle',
      description:
        'Rotates the noise pattern. It shows most on patterns with a direction, such as stripes. Use Line Offset Angle to change the push direction.',
      illustrate: true,
      preview: wtNoise({ type: 'stripes', zoom: 0.02, amplitude: 6 }, [
        { label: 'Angle 0°', overrides: { noiseOverrides: { angle: 0 } } },
        { label: 'Angle 90°', overrides: { noiseOverrides: { angle: 90 } } },
      ]),
    },
    'wavetable.noiseShiftX': {
      title: 'Noise X-Shift',
      description: 'Slides the noise pattern sideways without changing its shape. 0 applies no shift.',
      illustrate: false,
    },
    'wavetable.noiseShiftY': {
      title: 'Noise Y-Shift',
      description: 'Slides the noise pattern up or down without changing its shape. 0 applies no shift.',
      illustrate: false,
    },
    'wavetable.noiseSeed': {
      title: 'Noise Seed',
      description: 'Picks a different random pattern for the Steps, Value, Perlin and Facet types. Other settings stay the same.',
      illustrate: false,
    },

    // ---- Noise layer: tiling ----
    'wavetable.noiseTileMode': {
      title: 'Tile Mode',
      description: 'Repeats one tile of the noise in a pattern such as brick, hex or checker. Off uses one continuous field.',
      illustrate: true,
      preview: wtNoise({ type: 'simplex', zoom: 0.03 }, [
        { label: 'Off', overrides: { noiseOverrides: { tileMode: 'off' } } },
        { label: 'Grid', overrides: { noiseOverrides: { tileMode: 'grid' } } },
      ]),
    },
    'wavetable.noiseTilePadding': {
      title: 'Tile Padding',
      description: 'Holds a border around each tile flat and stretches the pattern inside it. Higher values widen the flat border.',
      illustrate: false,
    },

    // ---- Noise layer: type-specific controls ----
    'wavetable.noisePatternScale': {
      title: 'Pattern Scale',
      description: 'Sets how tight the bands of pattern noises are, such as stripes, checker or moire. Higher values pack in more bands.',
      illustrate: true,
      preview: wtNoise({ type: 'stripes', zoom: 0.02, amplitude: 6 }, [
        { label: 'Scale 0.6', overrides: { noiseOverrides: { patternScale: 0.6 } } },
        { label: 'Scale 3', overrides: { noiseOverrides: { patternScale: 3 } } },
      ]),
    },
    'wavetable.noiseWarpStrength': {
      title: 'Warp Strength',
      description: 'Bends the pattern with extra smooth noise. 0 keeps clean bands. Higher values twist and wobble them.',
      illustrate: true,
      preview: wtNoise({ type: 'stripes', zoom: 0.02, amplitude: 6 }, [
        { label: 'Warp 0', overrides: { noiseOverrides: { warpStrength: 0 } } },
        { label: 'Warp 2.5', overrides: { noiseOverrides: { warpStrength: 2.5 } } },
      ]),
    },
    'wavetable.noiseCellScale': {
      title: 'Cell Scale',
      description: 'Sets how many cells fit in the pattern for Cellular, Voronoi and Crackle noise. Higher values make smaller cells.',
      illustrate: true,
      preview: wtNoise({ type: 'voronoi', zoom: 0.02, amplitude: 6 }, [
        { label: 'Scale 0.8', overrides: { noiseOverrides: { cellularScale: 0.8 } } },
        { label: 'Scale 3', overrides: { noiseOverrides: { cellularScale: 3 } } },
      ]),
    },
    'wavetable.noiseCellJitter': {
      title: 'Cell Jitter',
      description: 'Randomizes where each cell center sits. 0 gives a regular grid of cells. 1 gives irregular, organic cells.',
      illustrate: false,
    },
    'wavetable.noiseSteps': {
      title: 'Step Count',
      description: 'Sets how many flat levels the Steps and Facet types use. Fewer steps look blockier.',
      illustrate: true,
      preview: wtNoise({ type: 'steps', zoom: 0.02, amplitude: 6 }, [
        { label: '3 steps', overrides: { noiseOverrides: { stepsCount: 3 } } },
        { label: '12 steps', overrides: { noiseOverrides: { stepsCount: 12 } } },
      ]),
    },

    // ---- Noise layer: Polygon type ----
    'wavetable.noisePolygonRadius': {
      title: 'Polygon Radius',
      description: 'Sets the size of the polygon shape. Larger values give a bigger shape.',
      illustrate: false,
    },
    'wavetable.noisePolygonSides': {
      title: 'Polygon Sides',
      description: 'Sets the number of sides of the polygon. 3 gives a triangle.',
      illustrate: false,
    },
    'wavetable.noisePolygonRotation': {
      title: 'Polygon Rotation',
      description: 'Turns the polygon around its center, in degrees.',
      illustrate: false,
    },
    'wavetable.noisePolygonOutline': {
      title: 'Polygon Outline Width',
      description: '0 fills the whole polygon. Above 0 only a ring of this thickness around the edge is used.',
      illustrate: false,
    },
    'wavetable.noisePolygonEdge': {
      title: 'Polygon Edge Radius',
      description: 'Softens the polygon edge. 0 gives a hard step. Higher values blend the edge in gradually.',
      illustrate: false,
    },

    // ---- Noise layer: Image type (all need an uploaded image, so none is illustrated) ----
    'wavetable.noiseImage': {
      title: 'Noise Image',
      description: 'Uses an uploaded image as the noise source. Its brightness moves the lines.',
      illustrate: false,
    },
    'wavetable.imageNoiseStyle': {
      title: 'Noise Style',
      description:
        'Sets how image darkness turns into push strength. Linear is proportional. Curved favors dark areas. Angled ignores the light half. Noisy adds grain.',
      illustrate: false,
    },
    'wavetable.imageNoiseThreshold': {
      title: 'Noise Threshold',
      description: 'Sets how dark a pixel must be to push at full strength. Lighter pixels push less. 0 turns this off.',
      illustrate: false,
    },
    'wavetable.imageWidth': {
      title: 'Noise Width',
      description: 'Stretches the image sideways. Higher values widen it. Lower values narrow it.',
      illustrate: false,
    },
    'wavetable.imageHeight': {
      title: 'Noise Height',
      description: 'Stretches the image vertically. Higher values make it taller. Lower values make it shorter.',
      illustrate: false,
    },
    'wavetable.imageMicroFreq': {
      title: 'Micro Frequency',
      description: 'Adds a fine ripple to the dark parts of the image. 0 adds no ripple.',
      illustrate: false,
    },
    'wavetable.imageInvertColor': {
      title: 'Invert Color',
      description: 'Swaps light and dark in the image before any effects run.',
      illustrate: false,
    },
    'wavetable.imageInvertOpacity': {
      title: 'Invert Opacity',
      description: 'Swaps transparent and solid areas of the image, so see-through areas become active.',
      illustrate: false,
    },
    'wavetable.imageAlgo': {
      title: 'Image Effect Mode',
      description: 'Chooses the effect this step applies to the image brightness before the lines move.',
      illustrate: false,
    },
    'wavetable.imageBrightness': {
      title: 'Image Brightness',
      description: 'Adds to or subtracts from every pixel brightness. Positive values brighten; negative values darken.',
      illustrate: false,
    },
    'wavetable.imageLevelsLow': {
      title: 'Levels Low',
      description: 'Sets the dark point. Tones at or below it turn black, and the rest stretch to fill the range.',
      illustrate: false,
    },
    'wavetable.imageLevelsHigh': {
      title: 'Levels High',
      description: 'Sets the light point. Tones at or above it turn white, and the rest stretch to fill the range.',
      illustrate: false,
    },
    'wavetable.imageGamma': {
      title: 'Image Gamma',
      description: 'Shifts the midtones. Values above 1 darken them. Values below 1 lighten them.',
      illustrate: false,
    },
    'wavetable.imageContrast': {
      title: 'Image Contrast',
      description: 'Moves tones away from mid-gray. Above 1 adds contrast. Below 1 reduces it.',
      illustrate: false,
    },
    'wavetable.imageEmbossStrength': {
      title: 'Emboss Strength',
      description: 'Turns brightness changes into a raised-relief look. Higher values give stronger relief.',
      illustrate: false,
    },
    'wavetable.imageSharpenAmount': {
      title: 'Sharpen Amount',
      description: 'Boosts the difference between each pixel and its blurred surroundings, which sharpens edges.',
      illustrate: false,
    },
    'wavetable.imageSharpenRadius': {
      title: 'Sharpen Radius',
      description: 'Sets how many pixels around each point the sharpen step compares against.',
      illustrate: false,
    },
    'wavetable.imageMedianRadius': {
      title: 'Median Radius',
      description: 'Sets the pixel neighborhood for the median filter. Larger values remove more speckle and detail.',
      illustrate: false,
    },
    'wavetable.imageBlurRadius': {
      title: 'Blur Radius',
      description: 'Sets how many pixels around each point the blur averages. Larger values blur more.',
      illustrate: false,
    },
    'wavetable.imageBlurStrength': {
      title: 'Blur Strength',
      description: 'Mixes the blurred image with the sharp one. 0 keeps it sharp. 1 uses the full blur.',
      illustrate: false,
    },
    'wavetable.imageSolarize': {
      title: 'Solarize Threshold',
      description: 'Inverts every tone brighter than this level, which gives a photographic solarize look.',
      illustrate: false,
    },
    'wavetable.imagePixelate': {
      title: 'Pixelate',
      description: 'Sets how many blocks fit across the image. Fewer blocks give larger, chunkier squares.',
      illustrate: false,
    },
    'wavetable.imageDither': {
      title: 'Dither Amount',
      description: 'Applies a fixed dot pattern before turning each pixel black or white. Higher values give a stronger stipple.',
      illustrate: false,
    },
    'wavetable.imageThreshold': {
      title: 'Image Threshold',
      description: 'Turns pixels brighter than this level white and all others black.',
      illustrate: false,
    },
    'wavetable.imagePosterize': {
      title: 'Posterize Levels',
      description: 'Reduces the image to this many tone steps.',
      illustrate: false,
    },
    'wavetable.imageBlur': {
      title: 'Edge Blur Radius',
      description: 'Blurs the image slightly before edges are found, which calms noisy edges.',
      illustrate: false,
    },
    'wavetable.imageHighpassRadius': {
      title: 'High Pass Radius',
      description: 'Sets how large a blur is subtracted to keep only fine detail. Larger values keep more mid-size detail.',
      illustrate: false,
    },
    'wavetable.imageHighpassStrength': {
      title: 'High Pass Strength',
      description: 'Sets how strongly fine detail stands out from mid-gray. Higher values give stronger edges.',
      illustrate: false,
    },
    'wavetable.imageLowpassRadius': {
      title: 'Low Pass Radius',
      description: 'Sets how many pixels the smoothing blur averages. Larger values remove more fine detail.',
      illustrate: false,
    },
    'wavetable.imageLowpassStrength': {
      title: 'Low Pass Strength',
      description: 'Mixes the smoothed image with the original. 0 keeps the original. 1 uses the full smoothing.',
      illustrate: false,
    },
    'wavetable.imageVignetteStrength': {
      title: 'Vignette Strength',
      description: 'Darkens the image toward its edges. 0 adds no darkening.',
      illustrate: false,
    },
    'wavetable.imageVignetteRadius': {
      title: 'Vignette Radius',
      description: 'Sets how far from the center the darkening starts. Lower values start it sooner.',
      illustrate: false,
    },
    'wavetable.imageCurveStrength': {
      title: 'Tone Curve Strength',
      description: 'Applies an S-curve that darkens shadows and lightens highlights. Higher values give more contrast.',
      illustrate: false,
    },
    'wavetable.imageBandCenter': {
      title: 'Band Center',
      description: 'Sets the brightness level that the bandpass keeps. Pixels near this level stay bright; others go dark.',
      illustrate: false,
    },
    'wavetable.imageBandWidth': {
      title: 'Band Width',
      description: 'Sets how wide a range of brightness around the center the bandpass keeps.',
      illustrate: false,
    },
  });
})();
