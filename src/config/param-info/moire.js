/**
 * Parameter info copy for "moire". See common.js for the entry schema.
 * Keys are '<type>.<paramId>' (noise rack params: 'noise.<key>').
 */
(() => {
  const G = (typeof window !== 'undefined' ? window : globalThis);
  const Vectura = (G.Vectura = G.Vectura || {});
  // Simple curtain scene: two plain line fields, no noise, no extra warp.
  const CURTAIN = { moireMode: 'curtain', fieldCount: 2, lineType: 'lines', spacing: 7, spacingStep: 0, angle: 0, angleStep: 6, warpAmp: 0, warpFreq: 0, phaseStep: 0, fieldPens: false, noises: [] };
  // Simple tunnel scene: few slices, wide hatch, no bend.
  const TUNNEL = { moireMode: 'tunnel', tunnelSlices: 5, tunnelDepth: 20, tunnelPerspective: 1, tunnelSpacing: 12, tunnelWarp: 0, tunnelMisregister: 0, tunnelHatch: 'angled', tunnelSliceLines: true, fieldPens: false, noises: [] };
  Object.assign((Vectura.PARAM_INFO = Vectura.PARAM_INFO || {}), {
    'moire.preset': {
      title: 'Preset',
      description: 'Loads a saved set of Moire values. Choose Custom to keep your own values.',
      illustrate: false,
    },
    'moire.moireMode': {
      title: 'Moire Mode',
      description: 'Picks the pattern. Curtain draws overlapping warped line fields. Perspective Tunnel draws a hatched corridor that shrinks to a vanishing point.',
      illustrate: true,
      preview: {
        base: { ...CURTAIN, warpAmp: 4, warpFreq: 2, phaseStep: 90, tunnelSlices: 5, tunnelDepth: 20, tunnelSpacing: 12, tunnelMisregister: 0 },
        variants: [
          { label: 'Curtain', overrides: { moireMode: 'curtain' } },
          { label: 'Perspective Tunnel', overrides: { moireMode: 'tunnel' } },
        ],
      },
    },
    'moire.fieldCount': {
      title: 'Fields',
      description: 'Sets how many line fields overlap. Each field is a full set of lines, so more fields add more interference.',
      illustrate: false,
    },
    'moire.lineType': {
      title: 'Line Type',
      description: 'Picks the shape of each field: parallel straight lines, or rings that share a center.',
      illustrate: true,
      preview: {
        base: { ...CURTAIN, spacing: 8, angleStep: 0, circleShift: 10 },
        variants: [
          { label: 'Parallel Lines', overrides: { lineType: 'lines' } },
          { label: 'Concentric Circles', overrides: { lineType: 'circles' } },
        ],
      },
    },
    'moire.spacing': {
      title: 'Line Spacing',
      description: 'Sets the gap between neighboring lines in the first field, in millimeters. Smaller gaps draw more lines and give a denser pattern.',
      illustrate: false,
    },
    'moire.spacingStep': {
      title: 'Spacing per Field',
      description: 'Changes the line gap of each later field by this percent. At 0 every field has the same gap.',
      illustrate: false,
    },
    'moire.angle': {
      title: 'Angle',
      description: 'Turns the first field of lines by this angle. Only for Parallel Lines.',
      illustrate: false,
    },
    'moire.angleStep': {
      title: 'Angle per Field',
      description: 'Turns each later field by this extra angle. At 0 the fields stay parallel; a small angle makes the wide interference bands.',
      illustrate: true,
      preview: {
        base: { ...CURTAIN },
        variants: [
          { label: 'Angle step 0°', overrides: { angleStep: 0 } },
          { label: 'Angle step 6°', overrides: { angleStep: 6 } },
        ],
      },
    },
    'moire.circleShift': {
      title: 'Center Shift per Field',
      description: 'Moves the center of each later ring field away from the first, in millimeters. Only for Concentric Circles.',
      illustrate: false,
    },
    'moire.warpAmp': {
      title: 'Warp Amplitude',
      description: 'Sets how far each line swings sideways as it follows the wave, in millimeters. At 0 the lines stay straight.',
      illustrate: false,
    },
    'moire.warpFreq': {
      title: 'Warp Frequency',
      description: 'Sets how many waves each line has: waves per 100 mm for straight lines, or lobes around the ring for circles.',
      illustrate: true,
      preview: {
        base: { ...CURTAIN, fieldCount: 1, spacing: 8, warpAmp: 6 },
        variants: [
          { label: 'Frequency 1', overrides: { warpFreq: 1 } },
          { label: 'Frequency 4', overrides: { warpFreq: 4 } },
        ],
      },
    },
    'moire.phaseStep': {
      title: 'Phase per Field',
      description: 'Shifts each later field along its wave and slides its lines sideways. At 0 the fields lie on top of each other.',
      illustrate: true,
      preview: {
        base: { ...CURTAIN, angleStep: 0, warpAmp: 6, warpFreq: 2 },
        variants: [
          { label: 'Phase 0°', overrides: { phaseStep: 0 } },
          { label: 'Phase 180°', overrides: { phaseStep: 180 } },
        ],
      },
    },
    'moire.warpWave': {
      title: 'Warp Waveform',
      description: 'Picks the shape of the wave that bends each line: smooth sine, zigzag triangle, stepped square, or sawtooth ramp.',
      illustrate: true,
      preview: {
        base: { ...CURTAIN, fieldCount: 1, spacing: 8, warpAmp: 6, warpFreq: 2 },
        variants: [
          { label: 'Sine', overrides: { warpWave: 'sine' } },
          { label: 'Square', overrides: { warpWave: 'square' } },
        ],
      },
    },
    'moire.warpFalloff': {
      title: 'Warp Falloff',
      description: 'Fades the warp with distance from the center. Positive values calm the edges; negative values calm the center. 0 warps everywhere equally. Curtain only.',
      illustrate: true,
      preview: {
        base: { ...CURTAIN, fieldCount: 1, spacing: 8, warpAmp: 10, warpFreq: 2 },
        variants: [
          { label: 'Falloff 0%', overrides: { warpFalloff: 0 } },
          { label: 'Falloff 100%', overrides: { warpFalloff: 100 } },
        ],
      },
    },
    'moire.fieldPens': {
      title: 'One Pen per Field',
      description: 'Gives each field its own pen from the pen list, so you can plot fields in different colors. Needs more than one pen.',
      illustrate: false,
    },
    'moire.lineJitter': {
      title: 'Line Jitter',
      description: 'Nudges each line sideways by a random amount, as a percent of the line gap. At 0 the lines are evenly spaced.',
      illustrate: false,
    },
    'moire.dashLength': {
      title: 'Dash Length',
      description: 'Cuts every line into dashes of this length, in millimeters. At 0 the lines are solid.',
      illustrate: false,
    },
    'moire.dashGap': {
      title: 'Dash Gap',
      description: 'Sets the empty space between dashes, in millimeters. Only when Dash Length is above 0.',
      illustrate: false,
    },
    'moire.centerX': {
      title: 'Center X',
      description: 'Moves the pattern center left or right, in millimeters. Rings, falloff, and field rotation all follow this center.',
      illustrate: false,
    },
    'moire.centerY': {
      title: 'Center Y',
      description: 'Moves the pattern center up or down, in millimeters. Rings, falloff, and field rotation all follow this center.',
      illustrate: false,
    },
    'moire.clipShape': {
      title: 'Clip Shape',
      description: 'Trims the lines to the full page or to a circle in the middle of the page.',
      illustrate: false,
    },
    'moire.clipRadius': {
      title: 'Clip Radius',
      description: 'Sets the radius of the circle that trims the lines, in millimeters. Only for the Circle clip shape.',
      illustrate: false,
    },
    'moire.tunnelSlices': {
      title: 'Slices',
      description: 'Sets how many steps the corridor has between the page edge and the far end. More slices give more frames and more hatch cells.',
      illustrate: false,
    },
    'moire.tunnelDepth': {
      title: 'Far End Size',
      description: 'Sets the size of the far end of the corridor as a percent of the near frame. Small values give a deep, narrow tunnel.',
      illustrate: true,
      preview: {
        base: { ...TUNNEL },
        variants: [
          { label: 'Far end 10%', overrides: { tunnelDepth: 10 } },
          { label: 'Far end 60%', overrides: { tunnelDepth: 60 } },
        ],
      },
    },
    'moire.tunnelPerspective': {
      title: 'Depth Spacing',
      description: 'Sets how the slices spread in depth. Above 1 they crowd near the page edge; below 1 they crowd toward the far end.',
      illustrate: true,
      preview: {
        base: { ...TUNNEL, tunnelSlices: 8, tunnelSpacing: 14 },
        variants: [
          { label: 'Spacing 0.5', overrides: { tunnelPerspective: 0.5 } },
          { label: 'Spacing 2', overrides: { tunnelPerspective: 2 } },
        ],
      },
    },
    'moire.tunnelFrame': {
      title: 'Frame Size',
      description: 'Scales the near frame of the tunnel against the page, in percent. At 100 it fills the page; higher values run past the edges.',
      illustrate: false,
    },
    'moire.tunnelVpX': {
      title: 'Vanishing Point X',
      description: 'Moves the far end of the tunnel left or right, in millimeters. The corridor leans toward that side.',
      illustrate: false,
    },
    'moire.tunnelVpY': {
      title: 'Vanishing Point Y',
      description: 'Moves the far end of the tunnel up or down, in millimeters. The corridor leans toward that side.',
      illustrate: false,
    },
    'moire.tunnelSliceLines': {
      title: 'Draw Slice Frames',
      description: 'Draws the outline of every slice as a rectangle. Turn it off to keep only the hatching.',
      illustrate: false,
    },
    'moire.tunnelHatch': {
      title: 'Hatch Style',
      description: 'Picks the hatching on the four walls. Angled uses straight parallel lines per wall. Converging uses lines that run toward the vanishing point.',
      illustrate: true,
      preview: {
        base: { ...TUNNEL, tunnelSlices: 4, tunnelDepth: 15 },
        variants: [
          { label: 'Angled per Wall', overrides: { tunnelHatch: 'angled' } },
          { label: 'Converging', overrides: { tunnelHatch: 'depth' } },
        ],
      },
    },
    'moire.tunnelSpacing': {
      title: 'Hatch Spacing',
      description: 'Sets the gap between hatch lines on the walls, in millimeters. Smaller gaps draw more lines.',
      illustrate: false,
    },
    'moire.tunnelAngle': {
      title: 'First Wall Angle',
      description: 'Sets the hatch angle on the top wall. Only for the Angled hatch style.',
      illustrate: false,
    },
    'moire.tunnelAngleStep': {
      title: 'Angle per Wall',
      description: 'Adds this angle to the hatch of each next wall (top, right, bottom, left). Only for the Angled hatch style.',
      illustrate: false,
    },
    'moire.tunnelMisregister': {
      title: 'Misregistration',
      description: 'Shifts the hatch of each wall by a small random offset, in millimeters, like a print that is slightly out of register. At 0 the walls line up.',
      illustrate: false,
    },
    'moire.tunnelWarp': {
      title: 'Bend Amount',
      description: 'Bends the tunnel sideways toward the far end, in millimeters. At 0 the tunnel runs straight.',
      illustrate: true,
      preview: {
        base: { ...TUNNEL, tunnelWarpWaves: 0, tunnelWarpAngle: 0 },
        variants: [
          { label: 'Bend 0', overrides: { tunnelWarp: 0 } },
          { label: 'Bend 80', overrides: { tunnelWarp: 80 } },
        ],
      },
    },
    'moire.tunnelWarpWaves': {
      title: 'Bend Waves',
      description: 'Sets how often the bend swings back and forth along the tunnel. At 0 it is one simple curve. Only when Bend Amount is above 0.',
      illustrate: false,
    },
    'moire.tunnelWarpAngle': {
      title: 'Bend Direction',
      description: 'Sets the direction of the bend, in degrees. 0 bends right and 90 bends down. Only when Bend Amount is above 0.',
      illustrate: false,
    },
  });
})();
