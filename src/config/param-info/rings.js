/**
 * Parameter info copy for "rings". See common.js for the entry schema.
 */
(() => {
  const G = (typeof window !== 'undefined' ? window : globalThis);
  const Vectura = (G.Vectura = G.Vectura || {});
  // Shared scene for the ring previews: eight plain wood rings, no bark and no noise.
  const SCENE = { rings: 8, outerDiameter: 70, gap: 1, barkRings: 0 };
  const FLAT = { amplitude: 0 };
  Object.assign((Vectura.PARAM_INFO = Vectura.PARAM_INFO || {}), {
    'rings.preset': {
      title: 'Style Preset',
      description: 'Loads a saved set of tree-ring values. Choose Custom to keep your own values.',
      illustrate: false,
    },
    'rings.rings': {
      title: 'Rings',
      description: 'Sets how many wood rings are drawn. Bark rings are added on top of this number.',
      illustrate: false,
    },
    'rings.centerDiameter': {
      title: 'Center Diameter',
      description: 'Sets the width of the empty hole in the middle, in millimeters. At 0 there is no hole.',
      illustrate: false,
    },
    'rings.outerDiameter': {
      title: 'Outer Diameter',
      description: 'Sets the width of the outermost ring, in millimeters. The other rings fill the space inside it.',
      illustrate: false,
    },
    'rings.noiseProjection': {
      title: 'Noise Projection',
      description: 'Chooses how the noise maps onto the rings: one flat field under all rings, a path along each ring, or a circle around each ring.',
      body: `
        <p class="modal-text"><strong>Top Down</strong> treats the noise as one global XY plane under the full artwork, so every ring passes through the same field.</p>
        <p class="modal-text"><strong>Concentric</strong> unwraps each ring into path space, runs noise from one end of the loop to the other, then seam-corrects the result so the ring still closes cleanly.</p>
        <p class="modal-text"><strong>Orbit Field</strong> samples the noise around a circle for each ring instead of reading from a shared world field.</p>
      `,
      illustrate: true,
      preview: {
        base: { ...SCENE },
        noiseOverrides: { amplitude: 8, zoom: 0.02, ringDrift: 3 },
        variants: [
          { label: 'Top Down', overrides: { noiseOverrides: { applyMode: 'topdown' } } },
          { label: 'Concentric', overrides: { noiseOverrides: { applyMode: 'concentric' } } },
        ],
      },
    },
    'rings.noiseType': {
      title: 'Noise Type',
      description: 'Chooses the noise pattern that pushes the rings in and out.',
      illustrate: false,
    },
    'rings.amplitude': {
      title: 'Noise Amplitude',
      description: 'Sets how far the noise pushes the rings in or out, in millimeters. At 0 the rings are perfect circles.',
      illustrate: false,
    },
    'rings.noiseScale': {
      title: 'Noise Scale',
      description: 'Sets the zoom of the noise. Low values give wide, gentle waves; high values give tight, busy wobbles.',
      illustrate: true,
      preview: {
        base: { ...SCENE },
        noiseOverrides: { amplitude: 6 },
        variants: [
          { label: 'Scale 0.004', overrides: { noiseOverrides: { zoom: 0.004 } } },
          { label: 'Scale 0.04', overrides: { noiseOverrides: { zoom: 0.04 } } },
        ],
      },
    },
    'rings.noiseOffsetX': {
      title: 'Noise Offset X',
      description: 'Slides the noise sideways, in millimeters, without moving the rings. The wobbles shift around the rings.',
      illustrate: false,
    },
    'rings.noiseOffsetY': {
      title: 'Noise Offset Y',
      description: 'Slides the noise up or down, in millimeters, without moving the rings. The wobbles shift around the rings.',
      illustrate: false,
    },
    'rings.noiseLayer': {
      title: 'Ring Drift',
      description: 'Moves each ring to a different part of the noise, so neighbors wobble differently. At 0 all rings wobble the same way. Not for Top Down.',
      illustrate: false,
    },
    'rings.noisePathSpan': {
      title: 'Path Span',
      description: 'Sets how much of the noise one full turn of a ring covers. Higher values give more wiggles around each ring. Only for Concentric.',
      illustrate: false,
    },
    'rings.noiseOrbitRadius': {
      title: 'Orbit Radius',
      description: 'Sets the size of the circle that reads the noise around each ring. Higher values give more wiggles around each ring. Only for Orbit Field.',
      illustrate: false,
    },
    'rings.gap': {
      title: 'Ring Gap',
      description: 'Scales the space between rings. Below 1 the rings move toward the outer edge and leave the center empty. Values above 1 are scaled back to fit.',
      illustrate: true,
      preview: {
        base: { ...SCENE },
        noiseOverrides: FLAT,
        variants: [
          { label: 'Gap 0.5', overrides: { gap: 0.5 } },
          { label: 'Gap 1', overrides: { gap: 1 } },
        ],
      },
    },
    'rings.gapCurveStart': {
      title: 'Inner Gap',
      description: 'Sets the space between the inner rings, compared with the outer rings. Higher values spread the inner rings and squeeze the outer ones.',
      illustrate: true,
      preview: {
        base: { ...SCENE, gapCurveEnd: 1 },
        noiseOverrides: FLAT,
        variants: [
          { label: 'Inner gap 1', overrides: { gapCurveStart: 1 } },
          { label: 'Inner gap 3', overrides: { gapCurveStart: 3 } },
        ],
      },
    },
    'rings.gapCurveEnd': {
      title: 'Outer Gap',
      description: 'Sets the space between the outer rings, compared with the inner rings. Values below 1 squeeze the outer rings together.',
      illustrate: false,
    },
    'rings.spacingVariance': {
      title: 'Spacing Variance',
      description: 'Randomly widens or narrows each gap between rings, like good and bad growth years. At 0 the spacing is even.',
      illustrate: true,
      preview: {
        base: { ...SCENE },
        noiseOverrides: FLAT,
        variants: [
          { label: 'Variance 0', overrides: { spacingVariance: 0 } },
          { label: 'Variance 0.8', overrides: { spacingVariance: 0.8 } },
        ],
      },
    },
    'rings.barkRings': {
      title: 'Bark Rings',
      description: 'Sets how many outer rings are drawn as bark. They sit close to the edge at the Bark Gap spacing and can take a Bark Style. At 0 there is no bark.',
      illustrate: false,
    },
    'rings.barkGap': {
      title: 'Bark Gap',
      description: 'Sets the space between bark rings, in millimeters. Higher values spread the bark rings farther apart.',
      illustrate: false,
    },
    'rings.barkType': {
      title: 'Bark Style',
      description: 'Sets the surface texture of the bark rings, such as Smooth, Furrowed or Scaly. Each style shows its own settings below.',
      illustrate: true,
      preview: {
        base: { ...SCENE, rings: 5, barkRings: 4, barkGap: 3 },
        noiseOverrides: FLAT,
        variants: [
          { label: 'Smooth', overrides: { barkType: 'smooth' } },
          { label: 'Furrowed', overrides: { barkType: 'furrowed' } },
        ],
      },
    },
    'rings.barkRoughness': {
      title: 'Roughness',
      description: 'Sets how tall the bumps on the bark rings are, in millimeters. Higher values make jagged, uneven bark.',
      illustrate: false,
    },
    'rings.barkRoughnessConfinement': {
      title: 'Confinement',
      description: 'Holds the bark rings close to their round shape. At 0 the bumps are full size; at 1 the bark rings stay round.',
      illustrate: false,
    },
    'rings.barkFreq': {
      title: 'Frequency',
      description: 'Sets how many bumps appear around each bark ring. Low values give big rolling waves; high values give fine serrations.',
      illustrate: false,
    },
    'rings.barkFurrowCount': {
      title: 'Furrow Count',
      description: 'Sets how many grooves cut into the bark. The grooves sit at random angles and line up across all bark rings.',
      illustrate: false,
    },
    'rings.barkFurrowDepth': {
      title: 'Furrow Depth',
      description: 'Sets how deep each groove cuts inward, in millimeters.',
      illustrate: false,
    },
    'rings.barkFurrowWidth': {
      title: 'Furrow Width',
      description: 'Sets how wide each groove is. Low values cut narrow slots; high values cut broad trenches.',
      illustrate: false,
    },
    'rings.barkPlateCount': {
      title: 'Plate Count',
      description: 'Sets how many raised plates the bark has around the circle. Each plate is a smooth arch.',
      illustrate: false,
    },
    'rings.barkPlateRelief': {
      title: 'Plate Relief',
      description: 'Sets how high each plate rises above the bark ring, in millimeters.',
      illustrate: false,
    },
    'rings.barkPlateVariance': {
      title: 'Plate Variance',
      description: 'Varies the plate height from ring to ring. At 0 every bark ring has plates of the same height.',
      illustrate: false,
    },
    'rings.barkPaperStrips': {
      title: 'Strip Count',
      description: 'Sets how many peeling strips each bark ring has. Each strip lifts away from the ring in a smooth arc.',
      illustrate: false,
    },
    'rings.barkPaperPeel': {
      title: 'Peel Lift',
      description: 'Sets how far each strip lifts outward, in millimeters. At 0 the bark is flat.',
      illustrate: false,
    },
    'rings.barkPaperJitter': {
      title: 'Strip Jitter',
      description: 'Shifts the strip edges by a random amount on each ring. At 0 the strips line up on all rings.',
      illustrate: false,
    },
    'rings.barkFiberCount': {
      title: 'Fiber Count',
      description: 'Sets how many waves run around each bark ring. High values give a fine, close fiber texture.',
      illustrate: false,
    },
    'rings.barkFiberAmplitude': {
      title: 'Fiber Amplitude',
      description: 'Sets how tall the fiber waves are, in millimeters. Higher values make the rings look more ribbed.',
      illustrate: false,
    },
    'rings.barkFiberPhaseShift': {
      title: 'Phase Shift',
      description: 'Sets how far the waves shift from one bark ring to the next. At 0 all rings wave together; at 1 neighbors are opposite.',
      illustrate: false,
    },
    'rings.barkScaleColumns': {
      title: 'Scale Count',
      description: 'Sets how many scales each bark ring has. Neighboring rings are offset by half a scale.',
      illustrate: false,
    },
    'rings.barkScaleRelief': {
      title: 'Scale Relief',
      description: 'Sets how high each scale rises above the ring, in millimeters.',
      illustrate: false,
    },
    'rings.barkScaleTaper': {
      title: 'Scale Taper',
      description: 'Multiplies the scale height. Lower values flatten the scales; 1 gives full height.',
      illustrate: false,
    },
    'rings.barkCrackDensity': {
      title: 'Crack Count',
      description: 'Sets how many V-shaped notches cut into the bark. The notches sit at random angles and line up across all bark rings.',
      illustrate: false,
    },
    'rings.barkCrackDepth': {
      title: 'Crack Depth',
      description: 'Sets how deep each notch cuts inward, in millimeters.',
      illustrate: false,
    },
    'rings.barkCrackWidth': {
      title: 'Crack Width',
      description: 'Sets how wide each notch is. Low values give sharp, narrow cracks; high values give broad valleys.',
      illustrate: false,
    },
    'rings.barkLenticleCount': {
      title: 'Lenticle Count',
      description: 'Sets how many lens-shaped bumps each bark ring has. They are evenly spaced and line up across rings.',
      illustrate: false,
    },
    'rings.barkLenticleDepth': {
      title: 'Lenticle Depth',
      description: 'Sets how far each bump pushes outward, in millimeters.',
      illustrate: false,
    },
    'rings.barkLenticleWidth': {
      title: 'Lenticle Width',
      description: 'Sets how wide each bump is. Low values give narrow ridges; high values give wide ovals.',
      illustrate: false,
    },
    'rings.barkWeaveFreq': {
      title: 'Weave Frequency',
      description: 'Sets how many waves run around each bark ring. Higher values make a tighter weave.',
      illustrate: false,
    },
    'rings.barkWeaveAmplitude': {
      title: 'Weave Amplitude',
      description: 'Sets how tall the waves are, in millimeters. Neighboring rings wave in opposite directions, which makes an interlocking pattern.',
      illustrate: false,
    },
    'rings.barkWeaveAngle': {
      title: 'Weave Angle',
      description: 'Sets how much each bark ring shifts against the one before it, from 0 to 180 degrees. This tilts the diagonal weave.',
      illustrate: false,
    },
    'rings.breakCount': {
      title: 'Break Count',
      description: 'Sets how many narrow gaps cut through the rings at random angles, like splits in a log. At 0 there are no breaks.',
      illustrate: true,
      preview: {
        base: { ...SCENE },
        noiseOverrides: FLAT,
        variants: [
          { label: 'Breaks 0', overrides: { breakCount: 0 } },
          { label: 'Breaks 4', overrides: { breakCount: 4, breakWidthMin: 10, breakWidthMax: 16 } },
        ],
      },
    },
    'rings.breakRadius': {
      title: 'Break Radius',
      description: 'Sets how far each break cuts inward from the outer edge, as a percent of the radius. Only the upper handle changes the result.',
      illustrate: false,
    },
    'rings.breakLengthVariance': {
      title: 'Radius Variance',
      description: 'Randomly makes some breaks reach deeper toward the center. At 0 all breaks reach the same depth.',
      illustrate: false,
    },
    'rings.breakNoiseSeed': {
      title: 'Break Seed',
      description: 'Sets the random pattern for break placement. Change it to move the breaks without changing other features. At 0 the layer seed is used.',
      illustrate: false,
    },
    'rings.breakWidth': {
      title: 'Break Width',
      description: 'Sets the width of each break in degrees. Each break picks a random width between the two handles.',
      illustrate: false,
    },
    'rings.breakWidthVariance': {
      title: 'Width Variance',
      description: 'Randomly widens or narrows each break within the width range. At 0 the widths are not varied further.',
      illustrate: false,
    },
    'rings.centerDrift': {
      title: 'Center Drift',
      description: 'Moves the center of each ring a small random step from the one before, up to this many millimeters. This makes the growth look off-center.',
      illustrate: true,
      preview: {
        base: { ...SCENE },
        noiseOverrides: FLAT,
        variants: [
          { label: 'Drift 0', overrides: { centerDrift: 0 } },
          { label: 'Drift 5', overrides: { centerDrift: 5 } },
        ],
      },
    },
    'rings.biasStrength': {
      title: 'Bias Strength',
      description: 'Stretches one side of the rings outward, like a tree on a slope or in wind. At 0 the rings are centered.',
      illustrate: true,
      preview: {
        base: { ...SCENE },
        noiseOverrides: FLAT,
        variants: [
          { label: 'Bias 0', overrides: { biasStrength: 0 } },
          { label: 'Bias 0.4', overrides: { biasStrength: 0.4 } },
        ],
      },
    },
    'rings.biasAngle': {
      title: 'Bias Direction',
      description: 'Sets which side of the rings is wider, in degrees. Only for Bias Strength above 0.',
      illustrate: false,
    },
    'rings.rayCount': {
      title: 'Medullary Rays',
      description: 'Sets how many short straight lines cross the rings, like the grain lines seen in wood.',
      illustrate: false,
    },
    'rings.rayLength': {
      title: 'Ray Length',
      description: 'Sets the shortest and longest ray, counted in ring gaps. A value of 2.5 spans about 2.5 gaps.',
      illustrate: false,
    },
    'rings.rayInnerFraction': {
      title: 'Ray Start',
      description: 'Sets how far from the center rays can begin, as a fraction of the outer radius. At 0 they can start at the center.',
      illustrate: false,
    },
    'rings.raySeed': {
      title: 'Ray Seed',
      description: 'Sets the random pattern for ray placement. Change it to move the rays without changing other features.',
      illustrate: false,
    },
    'rings.rayLengthVariance': {
      title: 'Length Variance',
      description: 'Randomly makes some rays longer or shorter. At 0 the lengths only follow the Ray Length range.',
      illustrate: false,
    },
    'rings.knotCount': {
      title: 'Knot Count',
      description: 'Sets how many knots bend the rings, like the spot where a branch once grew. Each knot is placed at random.',
      illustrate: true,
      preview: {
        base: { ...SCENE, rings: 12 },
        noiseOverrides: FLAT,
        variants: [
          { label: 'Knots 0', overrides: { knotCount: 0 } },
          { label: 'Knots 3', overrides: { knotCount: 3, knotIntensity: 0.8, knotSeed: 7 } },
        ],
      },
    },
    'rings.knotSeed': {
      title: 'Knot Seed',
      description: 'Sets the random pattern for knot placement. Change it to move the knots without changing other features. At 0 the layer seed is used.',
      illustrate: false,
    },
    'rings.knotIntensity': {
      title: 'Knot Strength',
      description: 'Sets how far each knot pushes the rings sideways. Higher values give bigger bulges.',
      illustrate: false,
    },
    'rings.knotStrengthVariance': {
      title: 'Knot Strength Variance',
      description: 'Randomly makes some knots stronger or weaker. At 0 all knots have the same strength.',
      illustrate: false,
    },
    'rings.knotDirection': {
      title: 'Knot Direction',
      description: 'Outer pushes the rings outward. Inner pushes them inward. Both pairs an outward and an inward push at each knot.',
      illustrate: false,
    },
    'rings.knotSpread': {
      title: 'Knot Size',
      description: 'Sets how wide each knot is around the circle, in degrees. Larger values spread the bulge over more of each ring.',
      illustrate: false,
    },
    'rings.knotSizeVariance': {
      title: 'Knot Size Variance',
      description: 'Randomly makes some knots wider or narrower. At 0 all knots have the same width.',
      illustrate: false,
    },
    'rings.knotSize': {
      title: 'Knot Ring Reach',
      description: 'Sets how many rings a knot reaches in and out. Higher values bend more rings around each knot.',
      illustrate: false,
    },
    'rings.vMarkCount': {
      title: 'V-Mark Count',
      description: 'Sets how many sharp V-shaped dips are cut into the rings, like a mark left by bark growing into the wood.',
      illustrate: false,
    },
    'rings.vMarkDepth': {
      title: 'V-Mark Depth',
      description: 'Sets how far the tip of each V dips inward, in millimeters.',
      illustrate: false,
    },
    'rings.vMarkSpread': {
      title: 'V-Mark Spread',
      description: 'Sets the half-width of each V in degrees. Small values give a sharp point; large values give a wide V.',
      illustrate: false,
    },
    'rings.vMarkSize': {
      title: 'V-Mark Ring Reach',
      description: 'Sets how far in and out from its center ring each V reaches, as a percent of the outer radius. Higher values dent more rings.',
      illustrate: false,
    },
    'rings.vMarkSeed': {
      title: 'V-Mark Seed',
      description: 'Sets the random pattern for V-mark placement. Change it to move the marks without changing other features.',
      illustrate: false,
    },
    'rings.scarCount': {
      title: 'Scar Count',
      description: 'Sets how many healed wounds mark the rings. A scar dents the rings from the wound outward and fades as the rings close over it.',
      illustrate: false,
    },
    'rings.scarDepth': {
      title: 'Scar Depth',
      description: 'Sets how far the scar dents the wound ring inward, in millimeters. The dent gets smaller on outer rings. It cannot pass a neighbor ring.',
      illustrate: false,
    },
    'rings.scarWidth': {
      title: 'Scar Width',
      description: 'Sets the width of the scar at the wound ring, in degrees. The scar narrows on outer rings.',
      illustrate: false,
    },
    'rings.scarSize': {
      title: 'Healing Rate',
      description: 'Sets how many rings the scar takes to heal. Low values close fast; high values leave a long trailing scar.',
      illustrate: false,
    },
    'rings.scarSeed': {
      title: 'Scar Seed',
      description: 'Sets the random pattern for scar placement. Change it to move the scars without changing other features.',
      illustrate: false,
    },
    'rings.thickRingCount': {
      title: 'Cluster Count',
      description: 'Sets how many zones of tightly packed rings appear, like dry years in a tree. At 0 there are none.',
      illustrate: false,
    },
    'rings.thickRingDensity': {
      title: 'Compression',
      description: 'Sets how tightly the rings press together in each cluster. At 0 there is no squeeze; at 1 the rings nearly touch.',
      illustrate: false,
    },
    'rings.thickRingWidth': {
      title: 'Cluster Width',
      description: 'Sets how many rings on each side of a cluster center are squeezed. Higher values make wider, softer bands.',
      illustrate: false,
    },
    'rings.thickRingSeed': {
      title: 'Cluster Seed',
      description: 'Sets the random pattern for cluster placement. Change it to move the clusters without changing other features.',
      illustrate: false,
    },
    'rings.crackCount': {
      title: 'Crack Count',
      description: 'Sets how many wedge-shaped cracks run inward from the outer edge, like splits in dried wood. The rings break at each crack.',
      illustrate: true,
      preview: {
        base: { ...SCENE },
        noiseOverrides: FLAT,
        variants: [
          { label: 'Cracks 0', overrides: { crackCount: 0 } },
          { label: 'Cracks 3', overrides: { crackCount: 3, crackDepth: 0.6, crackSpread: 10 } },
        ],
      },
    },
    'rings.crackDepth': {
      title: 'Crack Depth',
      description: 'Sets how far each crack reaches inward, as a fraction of the outer radius. At 1 it nearly reaches the center.',
      illustrate: false,
    },
    'rings.crackSpread': {
      title: 'Crack Width',
      description: 'Sets the width of each crack at the outer edge, in degrees. The crack narrows to a point as it goes inward.',
      illustrate: false,
    },
    'rings.crackNoise': {
      title: 'Crack Roughness',
      description: 'Adds side-to-side wobble to the crack edges. At 0 the edges are straight.',
      illustrate: false,
    },
    'rings.crackSeed': {
      title: 'Crack Seed',
      description: 'Sets the random pattern for crack placement. Change it to move the cracks without changing other features.',
      illustrate: false,
    },
    'rings.crackOutline': {
      title: 'Crack Outline',
      description: 'Draws a closed outline around each crack wedge. Off leaves only the gap in the rings.',
      illustrate: false,
    },
    'rings.offsetX': {
      title: 'Ring Offset X',
      description: 'Moves the center of the rings sideways, in millimeters.',
      illustrate: false,
    },
    'rings.offsetY': {
      title: 'Ring Offset Y',
      description: 'Moves the center of the rings up or down, in millimeters.',
      illustrate: false,
    },
  });
})();
