/**
 * Parameter info copy for "radialRays". See common.js for the entry schema.
 * Keys are '<type>.<paramId>' (noise rack params: 'noise.<key>').
 */
(() => {
  const G = (typeof window !== 'undefined' ? window : globalThis);
  const Vectura = (G.Vectura = G.Vectura || {});
  // Small burst so previews stay fast and only the tested param differs.
  const B = { ringCount: 2, spokeCount: 24, spokeStep: 0, holeRadius: 8, rayLength: 8, ringGap: 3, lengthGrowth: 0, gapLaw: 'constant', gapGrowth: 0, stagger: 50, tilt: 0, archMode: false, waveAmp: 0, haloRings: 0, noiseRings: 0, instances: 1, lobeCount: 0, rayShape: 'line', lengthJitter: 0, angleJitter: 0, rayDropout: 0, dashCount: 1 };
  const E = (title, description, extra = {}) => ({ title, description, illustrate: false, ...extra });
  Object.assign((Vectura.PARAM_INFO = Vectura.PARAM_INFO || {}), {
    'radialRays.preset': E('Preset', 'Loads a saved set of Radial Rays values. Choose Custom to keep your own values.'),
    'radialRays.centerX': E('Center X', 'Moves the center of the burst sideways in millimeters.'),
    'radialRays.centerY': E('Center Y', 'Moves the center of the burst up or down in millimeters.'),
    'radialRays.holeRadius': E('Hole Radius', 'Sets the radius of the empty center in millimeters. The first ring of rays starts at this distance. At 0 the rays start at the center.'),
    'radialRays.showHole': E('Draw Hole Outline', 'Draws a circle around the empty center. It needs a Hole Radius above 0.'),
    'radialRays.tilt': E('Tilt', 'Leans the burst away from you, which squashes the circles into ovals. At 0 the burst is flat and round.', {
      illustrate: true,
      preview: { base: { ...B, ringCount: 3 }, variants: [
        { label: 'Tilt 0', overrides: { tilt: 0 } },
        { label: 'Tilt 60', overrides: { tilt: 60 } },
      ] },
    }),
    'radialRays.tiltDirection': E('Tilt Direction', 'Sets the compass direction the tilt squashes along. Only when Tilt is above 0.'),
    'radialRays.ringCount': E('Rings', 'Sets how many rings of rays the burst has.'),
    'radialRays.spokeCount': E('Spokes', 'Sets how many rays the first ring has.'),
    'radialRays.spokeStep': E('Spokes per Ring', 'Adds this many rays to each ring further out. Negative values remove rays. At 0 every ring has the same count.'),
    'radialRays.stagger': E('Angular Stagger', 'Turns each ring by this share of the gap between two rays, compared with the ring before. At 0 the rays line up in straight spokes.', {
      illustrate: true,
      preview: { base: { ...B, ringCount: 3 }, variants: [
        { label: 'Stagger 0', overrides: { stagger: 0 } },
        { label: 'Stagger 50', overrides: { stagger: 50 } },
      ] },
    }),
    'radialRays.rayLength': E('Ray Length', 'Sets how long the rays of the first ring are, in millimeters.'),
    'radialRays.lengthGrowth': E('Length Growth', 'Changes the ray length from ring to ring by this percent. Positive values make outer rays longer. Negative values make them shorter.'),
    'radialRays.gapLaw': E('Gap Law', 'Sets how the space between rings changes going outward. Constant keeps one gap. Linear and Geometric widen it ring by ring, using Gap Growth.', {
      illustrate: true,
      preview: { base: { ...B, ringCount: 4, spokeCount: 20, rayLength: 5, gapGrowth: 30, holeRadius: 5 }, variants: [
        { label: 'Constant', overrides: { gapLaw: 'constant' } },
        { label: 'Geometric', overrides: { gapLaw: 'geometric' } },
      ] },
    }),
    'radialRays.ringGap': E('Ring Gap', 'Sets the empty distance between one ring and the next, in millimeters.'),
    'radialRays.gapGrowth': E('Gap Growth', 'Sets how much the ring gap grows with each ring. Linear adds millimeters per ring. Geometric adds a percent per ring. Not used by Constant.'),
    'radialRays.dashCount': E('Dashes per Ray', 'Splits each ray into this many dashes along its length. At 1 each ray is one solid line.'),
    'radialRays.dashGap': E('Dash Gap', 'Sets how much of each dash slot stays empty, in percent. Only when Dashes per Ray is above 1.'),
    'radialRays.waveAmp': E('Wave Amplitude', 'Bends each ray into a wave. The value is the peak sideways swing in millimeters. At 0 the rays stay straight.', {
      illustrate: true,
      preview: { base: { ...B, ringCount: 1, spokeCount: 16, rayLength: 22, holeRadius: 10, waveCycles: 2, waveGrow: 1 }, variants: [
        { label: 'Amplitude 0', overrides: { waveAmp: 0 } },
        { label: 'Amplitude 3', overrides: { waveAmp: 3 } },
      ] },
    }),
    'radialRays.waveCycles': E('Wave Cycles', 'Sets how many full waves fit along each ray. Only when Wave Amplitude is above 0.'),
    'radialRays.waveGrow': E('Wave Growth', 'Sets how the wave swells along the ray. At 0 it keeps one size. At 1 it grows evenly to the tip. Higher values grow it late and sharply.'),
    'radialRays.waveSpread': E('Phase per Ray', 'Shifts the wave start from one ray to the next, in degrees. At 0 every ray waves in step. Only when Wave Amplitude is above 0.'),
    'radialRays.archMode': E('Arch Mode', 'Draws the rays only inside a fan, not a full circle. Set the width of the fan with Sweep.', {
      illustrate: true,
      preview: { base: { ...B, ringCount: 3, archSweep: 140, archCenter: 0 }, variants: [
        { label: 'Arch Off', overrides: { archMode: false } },
        { label: 'Arch On', overrides: { archMode: true } },
      ] },
    }),
    'radialRays.archSweep': E('Sweep', 'Sets the width of the fan in degrees. At 360 the fan is a full circle. Only when Arch Mode is on.'),
    'radialRays.archCenter': E('Arch Direction', 'Points the middle of the fan. At 0 it points up. Positive angles turn it clockwise. Only when Arch Mode is on.'),
    'radialRays.haloRings': E('Halo Rings', 'Adds rings of short, ragged rays outside the main rings. At 0 there is no halo.', {
      illustrate: true,
      preview: { base: { ...B, ringCount: 2, spokeCount: 20, rayLength: 6, holeRadius: 6, haloLength: 8, haloJitter: 60, haloDensity: 100 }, variants: [
        { label: 'Halo 0', overrides: { haloRings: 0 } },
        { label: 'Halo 1', overrides: { haloRings: 1 } },
      ] },
    }),
    'radialRays.haloLength': E('Halo Length', 'Sets the longest length of the halo rays in millimeters. Only when Halo Rings is above 0.'),
    'radialRays.haloJitter': E('Halo Ragged', 'Shortens each halo ray at random by up to this percent. At 0 all halo rays have the same length. Only when Halo Rings is above 0.'),
    'radialRays.haloDensity': E('Halo Density', 'Sets how many rays each halo ring has, as a percent of the outer main ring. At 100 the counts match. Only when Halo Rings is above 0.'),
    'radialRays.instances': E('Instances', 'Draws this many copies of the whole burst. The controls below move, scale and turn each copy.'),
    'radialRays.instanceOffsetX': E('Offset X', 'Moves each copy sideways from the one before, in millimeters. Only with more than one instance.'),
    'radialRays.instanceOffsetY': E('Offset Y', 'Moves each copy up or down from the one before, in millimeters. Only with more than one instance.'),
    'radialRays.instanceScale': E('Scale per Instance', 'Grows (positive) or shrinks (negative) each copy by this percent of the first burst. Only with more than one instance.'),
    'radialRays.instanceRotation': E('Rotation per Instance', 'Turns each copy by this many more degrees than the one before. Only with more than one instance.'),
    'radialRays.noiseRings': E('Noisy Outer Rings', 'Sets how many of the outermost rings get ray ends pushed in or out by the noise. At 0 all rays stay clean.'),
    'radialRays.lengthJitter': E('Length Jitter', 'Shortens each ray at random by up to this percent. At 0 all rays in a ring have the same length.'),
    'radialRays.angleJitter': E('Angle Jitter', 'Nudges each ray off its spot by up to this percent of the gap between rays. At 0 the rays stay evenly spaced.'),
    'radialRays.rayDropout': E('Ray Dropout', 'Removes this percent of the rays at random, which leaves gaps in the rings.'),
    'radialRays.lobeCount': E('Length Lobes', 'Shapes the ray length into this many long and short lobes around the circle. At 0 the lengths are even.', {
      illustrate: true,
      preview: { base: { ...B, ringCount: 1, spokeCount: 48, rayLength: 24, holeRadius: 8, lobeDepth: 70 }, variants: [
        { label: 'Lobes 0', overrides: { lobeCount: 0 } },
        { label: 'Lobes 5', overrides: { lobeCount: 5 } },
      ] },
    }),
    'radialRays.lobeDepth': E('Lobe Depth', 'Sets how much shorter the rays get between the lobes, in percent. Only when Length Lobes is above 0.'),
    'radialRays.rayShape': E('Ray Shape', 'Hairline draws each ray as one line. Wedge draws each ray as a thin closed spike. Hidden when Wave Amplitude is above 0.', {
      illustrate: true,
      preview: { base: { ...B, ringCount: 1, spokeCount: 14, rayLength: 22, holeRadius: 10, wedgeWidth: 4 }, variants: [
        { label: 'Hairline', overrides: { rayShape: 'line' } },
        { label: 'Wedge', overrides: { rayShape: 'wedge' } },
      ] },
    }),
    'radialRays.wedgeWidth': E('Wedge Width', 'Sets how wide the base of each spike is, in millimeters. Only for Wedge rays.'),
  });
})();
