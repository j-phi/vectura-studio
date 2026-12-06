/**
 * Parameter info copy for "rings". See common.js for the entry schema.
 */
(() => {
  const G = (typeof window !== 'undefined' ? window : globalThis);
  const Vectura = (G.Vectura = G.Vectura || {});
  Object.assign((Vectura.PARAM_INFO = Vectura.PARAM_INFO || {}), {
    'rings.preset': {
      title: 'Style Preset',
      description: 'Load a tree-ring style preset. Applies all parameters at once. Switch to Custom to adjust parameters manually.',
    },
    'rings.rings': {
      title: 'Rings',
      description: 'Number of concentric rings to generate.',
    },
    'rings.centerDiameter': {
      title: 'Center Diameter',
      description: 'Inner opening diameter in canvas units (mm). Cannot exceed Outer Diameter — clamped automatically. 0 = no center hole.',
    },
    'rings.outerDiameter': {
      title: 'Outer Diameter',
      description: 'Sets the outer boundary diameter in canvas units (mm). The outermost bark ring always anchors exactly here. 0 = no rings drawn. New layers default to the canvas short-edge diameter.',
    },
    'rings.noiseProjection': {
      title: 'Noise Projection',
      body: `
        <p class="modal-text"><strong>Top Down</strong> treats the noise as one global XY plane under the full artwork, so every ring passes through the same field.</p>
        <p class="modal-text"><strong>Concentric</strong> unwraps each ring into path space, runs noise from one end of the loop to the other, then seam-corrects the result so the ring still closes cleanly.</p>
        <p class="modal-text"><strong>Orbit Field</strong> preserves the legacy ring-local sampler, orbiting noise around each ring instead of reading from a shared world field.</p>
      `,
    },
    'rings.noiseType': {
      title: 'Noise Type',
      description: 'Chooses the noise field used to perturb ring radii.',
    },
    'rings.amplitude': {
      title: 'Noise Amplitude',
      description: 'Strength of the ring displacement from the base radius.',
    },
    'rings.noiseScale': {
      title: 'Noise Scale',
      description: 'Controls the frequency of the selected Rings noise field. For polygon noise, larger values produce a larger polygon footprint.',
    },
    'rings.noiseOffsetX': {
      title: 'Noise Offset X',
      description: 'Shifts the Rings noise field on the X axis before sampling.',
    },
    'rings.noiseOffsetY': {
      title: 'Noise Offset Y',
      description: 'Shifts the Rings noise field on the Y axis before sampling.',
    },
    'rings.noiseLayer': {
      title: 'Ring Drift',
      description:
        'Offsets each ring to a different slice of the current Rings sampler. In Concentric it moves stacked rings onto neighboring path bands; in Orbit Field it shifts the legacy ring-local orbit.',
    },
    'rings.noisePathSpan': {
      title: 'Path Span',
      description:
        'Controls how much path-space is traversed over one full revolution in Concentric mode. Larger values reveal more of the noise field around each ring; smaller values stretch the same field across the loop.',
    },
    'rings.noiseOrbitRadius': {
      title: 'Orbit Radius',
      description: 'Sets the radius of the orbital sampling path used by Orbit Field mode.',
    },
    'rings.gap': {
      title: 'Ring Gap',
      description: 'Base spacing multiplier between rings. Combined with the inner/outer gap curve for variable spacing.',
    },
    'rings.gapCurveStart': {
      title: 'Inner Gap',
      description: 'Gap multiplier at the innermost ring. Values above 1 make inner rings wider than the base gap, simulating fast early growth.',
    },
    'rings.gapCurveEnd': {
      title: 'Outer Gap',
      description: 'Gap multiplier at the outermost non-bark ring. Values below 1 compress outer rings, simulating slower late growth.',
    },
    'rings.spacingVariance': {
      title: 'Spacing Variance',
      description: 'Adds per-ring noise perturbation to gap width, simulating boom and stress growth years. 0 = uniform spacing.',
    },
    'rings.barkRings': {
      title: 'Bark Rings',
      description: 'Number of outermost rings treated as bark and compressed to the Bark Gap fraction. 0 disables the bark zone.',
    },
    'rings.barkGap': {
      title: 'Bark Gap',
      description: 'Absolute spacing between bark rings in canvas units (mm). Independent of wood ring count, gap, or noise — only barkGap controls bark-ring spacing.',
    },
    'rings.barkType': {
      title: 'Bark Style',
      description: 'Surface texture applied to bark rings. Smooth = plain concentric circles (default). Each style has its own parameter set that appears below the selector.',
    },
    'rings.barkRoughness': {
      title: 'Roughness',
      description: 'Amplitude of high-frequency bumps added to each bark ring. Higher values create more jagged, irregular bark edges.',
    },
    'rings.barkRoughnessConfinement': {
      title: 'Confinement',
      description: 'Scales roughness displacement relative to full amplitude. Lower values tighten the bark lines closer to their nominal radius, preventing excessive spreading between rings.',
    },
    'rings.barkFreq': {
      title: 'Frequency',
      description: 'Number of bump cycles around each bark ring. Low values produce large rolling waves; high values produce fine jagged serrations.',
    },
    'rings.barkFurrowCount': {
      title: 'Furrow Count',
      description: 'Number of radial grooves running around the bark zone. Grooves are placed at random angles and shared across all bark rings.',
    },
    'rings.barkFurrowDepth': {
      title: 'Furrow Depth',
      description: 'How deeply each groove cuts into the bark ring radius.',
    },
    'rings.barkFurrowWidth': {
      title: 'Furrow Width',
      description: 'Angular half-width of each groove as a fraction of π. Larger values make wide, shallow trenches; smaller values make narrow, knife-cut slots.',
    },
    'rings.barkPlateCount': {
      title: 'Plate Count',
      description: 'Number of bark plates around the circumference. Each plate is a raised arc segment separated from its neighbors by narrow troughs.',
    },
    'rings.barkPlateRelief': {
      title: 'Plate Relief',
      description: 'Height of each plate above the base bark radius. Higher values produce more pronounced raised plateaus.',
    },
    'rings.barkPlateVariance': {
      title: 'Plate Variance',
      description: 'Per-ring randomization of plate height and angular offset, so successive bark rings do not align perfectly.',
    },
    'rings.barkPaperStrips': {
      title: 'Strip Count',
      description: 'Number of peeling strip sections per ring. Each strip lifts away from the base radius as a smooth arc, like curling paper bark.',
    },
    'rings.barkPaperPeel': {
      title: 'Peel Lift',
      description: 'How far each strip peels outward from the base bark ring. Zero = flat; high values = pronounced curling arcs.',
    },
    'rings.barkPaperJitter': {
      title: 'Strip Jitter',
      description: 'Random angular offset applied to each strip boundary per ring, so strips on adjacent rings do not align.',
    },
    'rings.barkFiberCount': {
      title: 'Fiber Count',
      description: 'Number of longitudinal fiber strands modulating each bark ring. High counts produce a fine, closely-packed fibrous texture.',
    },
    'rings.barkFiberAmplitude': {
      title: 'Fiber Amplitude',
      description: 'Radial oscillation strength of each fiber strand. Higher values make each ring visibly corrugated.',
    },
    'rings.barkFiberPhaseShift': {
      title: 'Phase Shift',
      description: 'How much the fiber pattern rotates between successive bark rings. Values near 0.5 create a woven interlocking appearance across rings.',
    },
    'rings.barkScaleColumns': {
      title: 'Scale Count',
      description: 'Number of scales around the circumference. Each scale is a one-sided raised arc, like overlapping fish scales.',
    },
    'rings.barkScaleRelief': {
      title: 'Scale Relief',
      description: 'Height of each scale arc above the base ring radius.',
    },
    'rings.barkScaleTaper': {
      title: 'Scale Taper',
      description: 'Controls the sharpness of the scale shape. Lower values produce flatter, broader scales; higher values produce more pointed tips.',
    },
    'rings.barkCrackDensity': {
      title: 'Crack Count',
      description: 'Number of V-notch cracks cut into the bark ring circumference. Cracks appear at random angles and span all bark rings.',
    },
    'rings.barkCrackDepth': {
      title: 'Crack Depth',
      description: 'How deeply each crack cuts inward from the base bark ring radius.',
    },
    'rings.barkCrackWidth': {
      title: 'Crack Width',
      description: 'Angular half-width of each crack as a fraction of π. Narrow values produce sharp fissures; wider values produce broad valleys.',
    },
    'rings.barkLenticleCount': {
      title: 'Lenticle Count',
      description: 'Number of lens-shaped pore depressions per ring. Lenticels are evenly spaced with a small per-ring angular stagger.',
    },
    'rings.barkLenticleDepth': {
      title: 'Lenticle Depth',
      description: 'How deeply each lenticle presses inward from the ring surface.',
    },
    'rings.barkLenticleWidth': {
      title: 'Lenticle Width',
      description: 'Angular width of each lenticle opening. Smaller values produce narrow slots; larger values produce wide oval indentations.',
    },
    'rings.barkWeaveFreq': {
      title: 'Weave Frequency',
      description: 'Number of oscillation cycles projected along the weave axis. Higher values tighten the weave grid.',
    },
    'rings.barkWeaveAmplitude': {
      title: 'Weave Amplitude',
      description: 'Radial oscillation strength of each ring in the woven pattern. Alternating rings go in opposite phase, producing an interlocking herringbone.',
    },
    'rings.barkWeaveAngle': {
      title: 'Weave Angle',
      description: 'Direction of the weave axis (0–180°). Rotating this changes the orientation of the diagonal pattern.',
    },
    'rings.breakCount': {
      title: 'Break Count',
      description: 'Number of radial breaks — narrow gaps cut through all rings at random angles, like axe splits in a cross-section. 0 = no breaks.',
    },
    'rings.breakRadius': {
      title: 'Break Radius',
      description: 'Radial range (as % of total radius) within which breaks can appear. Drag the min and max handles to restrict breaks to a ring zone.',
    },
    'rings.breakLengthVariance': {
      title: 'Radius Variance',
      description: 'Randomly varies how far each break extends across the radius range. 0 = all breaks span the full range; 1 = high length variation.',
    },
    'rings.breakNoiseSeed': {
      title: 'Break Seed',
      description: 'Seed for break placement, independent of the global seed. Change this to reposition breaks without affecting rings, rays, or knots.',
    },
    'rings.breakWidth': {
      title: 'Break Width',
      description: 'Angular width of each break gap in degrees. Drag min/max handles to set the range — each break draws a random width from that range.',
    },
    'rings.breakWidthVariance': {
      title: 'Width Variance',
      description: 'Randomly varies the angular width of each break within the Break Width range. 0 = all breaks are the same width.',
    },
    'rings.centerDrift': {
      title: 'Center Drift',
      description: 'Maximum pixels of random walk applied to each successive ring center, simulating eccentric off-center growth.',
    },
    'rings.biasStrength': {
      title: 'Bias Strength',
      description: 'Elliptical deformation strength (0–1). One side of the ring grows wider, like a tree on a slope or in prevailing wind.',
    },
    'rings.biasAngle': {
      title: 'Bias Direction',
      description: 'Compass direction (degrees) of the wider side of the elliptical bias.',
    },
    'rings.rayCount': {
      title: 'Medullary Rays',
      description: 'Number of short radial grain segments scattered across the cross-section, simulating medullary ray cells visible in wood.',
    },
    'rings.rayLength': {
      title: 'Ray Length',
      description: 'Length of each medullary ray expressed in ring-gap units. 2.5 means each ray spans roughly 2.5 inter-ring spacings.',
    },
    'rings.rayInnerFraction': {
      title: 'Ray Start',
      description: 'Radial fraction (0–0.7) where rays begin. 0 starts rays at the center; 0.15 starts them 15% of the way from center to edge.',
    },
    'rings.raySeed': {
      title: 'Ray Seed',
      description: 'Seed for medullary ray placement, independent of the global seed. Changing this repositions rays without affecting rings or knots.',
    },
    'rings.rayLengthVariance': {
      title: 'Length Variance',
      description: 'Random variation in individual ray lengths (0 = uniform, 1 = high variation around the base Ray Length).',
    },
    'rings.knotCount': {
      title: 'Knot Count',
      description: 'Number of knot distortions, placed randomly by seed. Knots warp rings inward or outward where a branch once attached.',
    },
    'rings.knotSeed': {
      title: 'Knot Seed',
      description: 'Seed for knot placement, independent of the global seed. Change this to reposition knots without affecting rings, rays, or breaks.',
    },
    'rings.knotIntensity': {
      title: 'Knot Strength',
      description: 'Maximum radial warp of a knot, in multiples of the average ring gap. Higher values create more dramatic bulges.',
    },
    'rings.knotStrengthVariance': {
      title: 'Knot Strength Variance',
      description: 'Random variation in strength across individual knots (0 = all equal, 1 = high variation).',
    },
    'rings.knotDirection': {
      title: 'Knot Direction',
      description: 'Outer: rings bulge outward. Inner: rings indent inward. Both: each knot randomly picks a direction.',
    },
    'rings.knotSpread': {
      title: 'Knot Size',
      description: 'Angular width (degrees) of each knot\'s influence zone. Larger values create wider, softer distortions.',
    },
    'rings.knotSizeVariance': {
      title: 'Knot Size Variance',
      description: 'Random variation in angular size across individual knots (0 = all equal, 1 = high variation).',
    },
    'rings.knotSize': {
      title: 'Knot Ring Reach',
      description: 'How many ring-gap widths each knot\'s warp extends radially. Higher values spread the distortion across more rings.',
    },
    'rings.vMarkCount': {
      title: 'V-Mark Count',
      description: 'Number of V-marking distortions. V-marks create sharp inward chevron dips where bark inclusions compressed the growth rings.',
    },
    'rings.vMarkDepth': {
      title: 'V-Mark Depth',
      description: 'Maximum inward displacement at the tip of each V-mark, in canvas units. Higher values make the V more pronounced.',
    },
    'rings.vMarkSpread': {
      title: 'V-Mark Spread',
      description: 'Angular half-width of each V-mark in degrees. Smaller values produce a sharper, more pointed V; larger values widen it.',
    },
    'rings.vMarkSize': {
      title: 'V-Mark Ring Reach',
      description: 'Radial extent of each V-mark across ring layers. Higher values spread the V across more rings.',
    },
    'rings.vMarkSeed': {
      title: 'V-Mark Seed',
      description: 'Seed for V-mark placement, independent of the global seed. Change this to reposition V-marks without affecting other features.',
    },
    'rings.scarCount': {
      title: 'Scar Count',
      description: 'Number of healed wound scars. Scars create inward depressions that narrow and shallow toward outer rings as the tree heals over time.',
    },
    'rings.scarDepth': {
      title: 'Scar Depth',
      description: 'Maximum inward depth of the scar at the wound ring, in canvas units. Depth decreases toward outer rings as healing progresses.',
    },
    'rings.scarWidth': {
      title: 'Scar Width',
      description: 'Angular width of the scar at the wound ring, in degrees. Narrows progressively toward outer rings as the tree closes over the wound.',
    },
    'rings.scarSize': {
      title: 'Healing Rate',
      description: 'Number of rings over which the scar fully heals. Lower values produce rapid closure; higher values leave a long trailing scar.',
    },
    'rings.scarSeed': {
      title: 'Scar Seed',
      description: 'Seed for scar placement, independent of the global seed. Change this to reposition scars without affecting other features.',
    },
    'rings.thickRingCount': {
      title: 'Cluster Count',
      description: 'Number of thick-ring clusters — zones where rings grow tightly together, simulating drought or stress years visible as dense banding.',
    },
    'rings.thickRingDensity': {
      title: 'Compression',
      description: 'How tightly rings are compressed within each cluster (0 = no compression, 1 = rings nearly touching). Other rings spread to compensate.',
    },
    'rings.thickRingWidth': {
      title: 'Cluster Width',
      description: 'Number of rings on each side of the cluster center that are compressed. Higher values create wider, more gradual compression bands.',
    },
    'rings.thickRingSeed': {
      title: 'Cluster Seed',
      description: 'Seed for thick-ring cluster placement, independent of the global seed. Change this to redistribute clusters without affecting other features.',
    },
    'rings.crackCount': {
      title: 'Crack Count',
      description: 'Number of radial cracks radiating inward from the outer bark — called radial shakes or heart checks in lumber science.',
    },
    'rings.crackDepth': {
      title: 'Crack Depth',
      description: 'How far each crack penetrates inward as a fraction of the outer radius (0 = surface only, 1 = nearly to center).',
    },
    'rings.crackSpread': {
      title: 'Crack Width',
      description: 'Angular width of each crack opening at the outer edge, in degrees. The crack tapers to a point as it goes inward.',
    },
    'rings.crackNoise': {
      title: 'Crack Roughness',
      description: 'Amount of lateral wobble along each crack arm, for an organic hand-split appearance. 0 = straight geometric lines.',
    },
    'rings.crackSeed': {
      title: 'Crack Seed',
      description: 'Seed for crack placement, independent of the global seed. Change this to reposition cracks without affecting other features.',
    },
    'rings.crackOutline': {
      title: 'Crack Outline',
      description: 'When enabled, draws each crack as a single closed outline path instead of two separate arm strokes.',
    },
    'rings.offsetX': {
      title: 'Ring Offset X',
      description: 'Moves the ring stack horizontally before transforms.',
    },
    'rings.offsetY': {
      title: 'Ring Offset Y',
      description: 'Moves the ring stack vertically before transforms.',
    },
  });
})();
