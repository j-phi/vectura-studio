/**
 * Parameter info copy for "terrain". See common.js for the entry schema.
 */
(() => {
  const G = (typeof window !== 'undefined' ? window : globalThis);
  const Vectura = (G.Vectura = G.Vectura || {});
  Object.assign((Vectura.PARAM_INFO = Vectura.PARAM_INFO || {}), {
    'terrain.preset': {
      title: 'Style Preset',
      description: 'Loads a curated set of terrain parameters (alpine, hills, canyon, archipelago, river delta, tundra) into all groups below. Switch back to Custom to keep your tweaks.',
    },
    'terrain.perspectiveMode': {
      title: 'Perspective Mode',
      description: 'Top-down draws scanlines without convergence. One-point projects rows toward a single vanishing point. One-point with Landscape Horizon adds an explicit horizontal line at the horizon to anchor the scene. Two-point converges to two distinct vanishing points along the horizon for an off-axis terrain look. Isometric uses parallel-oblique projection — no convergence but with a tilted depth axis. Free 3D routes the terrain through the shared 3D engine for free X/Y/Z rotation plus the Shading & Lines powers (depth cue, silhouette, creases, hatching).',
    },
    'terrain.projection': {
      title: 'Projection (Free 3D)',
      description: 'Orthographic keeps parallel scanlines (no foreshortening). Perspective adds one-point pinhole convergence governed by Camera Distance and Perspective Strength.',
    },
    'terrain.cameraDistance': {
      title: 'Camera Distance (Free 3D)',
      description: 'Perspective only: how far the pinhole camera sits from the terrain. Larger distances flatten the perspective; smaller distances exaggerate it.',
    },
    'terrain.focalLength': {
      title: 'Perspective Strength (Free 3D)',
      description: 'Perspective only: focal length of the pinhole projection. Higher values strengthen the foreshortening of distant terrain.',
    },
    'terrain.yaw': {
      title: 'Rotate Y (Free 3D)',
      description: 'Turns the terrain left/right about the vertical axis (yaw) — view the landscape from a different compass bearing. Violet ring on the on-canvas gizmo.',
    },
    'terrain.pitch': {
      title: 'Rotate X (Free 3D)',
      description: 'Tilts the terrain toward or away from the camera (pitch) — from a near top-down map to a low grazing horizon view. Amber ring on the on-canvas gizmo.',
    },
    'terrain.roll': {
      title: 'Rotate Z (Free 3D)',
      description: 'Spins the terrain within the canvas plane (roll), banking the whole scene. Cyan outer ring on the on-canvas gizmo.',
    },
    'terrain.topWidth': {
      title: 'Top Width (Free 3D)',
      description: 'Fans the rectangular footprint into a trapezoid by widening the far (top) edge relative to the near (base) edge — 1× leaves it square, up to 10× opens the back of the scene out like a wide vista.',
    },
    'terrain.horizonHeight': {
      title: 'Horizon Height',
      description: 'Vertical position of the horizon line where distant terrain converges (pinhole modes only).',
    },
    'terrain.vanishingPointX': {
      title: 'Vanishing Point X',
      description: 'Horizontal location of the single vanishing point on the horizon line.',
    },
    'terrain.vpLeftX': {
      title: 'Left Vanishing Point X',
      description: 'X position of the left-side vanishing point in two-point mode.',
    },
    'terrain.vpRightX': {
      title: 'Right Vanishing Point X',
      description: 'X position of the right-side vanishing point in two-point mode.',
    },
    'terrain.isoAngle': {
      title: 'Isometric Angle',
      description: 'Tilt of the depth axis in isometric mode (30° is the classic isometric look).',
    },
    'terrain.depthCompression': {
      title: 'Depth Compression',
      description: 'Strength of the perspective power-law that pulls distant rows toward the horizon. Higher values cluster scanlines at the back.',
    },
    'terrain.depthScale': {
      title: 'Depth Scale',
      description: 'Top-down only: spacing of scanlines down the canvas in pixel units.',
    },
    'terrain.depthSlices': {
      title: 'Depth Slices',
      description: 'Number of scanlines from horizon to viewer. More slices = denser linework but slower.',
    },
    'terrain.xResolution': {
      title: 'X Resolution',
      description: 'Sample points per scanline. Higher values pick up finer mountain detail.',
    },
    'terrain.occlusion': {
      title: 'Hidden-Line Removal',
      description: 'Clips occluded segments where closer terrain blocks the view of more distant rows. Disable for see-through wireframe.',
    },
    'terrain.mountainAmplitude': {
      title: 'Mountain Amplitude',
      description: 'Overall vertical scale of the mountain heightfield. 0 produces a flat plane.',
    },
    'terrain.mountainFrequency': {
      title: 'Mountain Frequency',
      description: 'Spatial frequency of the ridged base noise. Higher values make smaller, denser ridges.',
    },
    'terrain.mountainOctaves': {
      title: 'Mountain Octaves',
      description: 'Number of fractal noise octaves stacked. More octaves = rougher, more detailed terrain.',
    },
    'terrain.mountainLacunarity': {
      title: 'Mountain Lacunarity',
      description: 'Frequency multiplier between octaves. Standard fractal noise uses 2.0.',
    },
    'terrain.mountainGain': {
      title: 'Mountain Gain',
      description: 'Amplitude falloff per octave. Lower values produce smoother, less spiky terrain.',
    },
    'terrain.peakSharpness': {
      title: 'Peak Sharpness',
      description: 'Power applied to ridged noise to sharpen peaks. Low values give rounded hills, high values give jagged knife-edge ridges.',
    },
    'terrain.valleyCount': {
      title: 'Valley Count',
      description: 'Number of carved valleys layered onto the heightfield. 0 disables valleys.',
    },
    'terrain.valleyDepth': {
      title: 'Valley Depth',
      description: 'How deep each valley carves into the heightfield.',
    },
    'terrain.valleyWidth': {
      title: 'Valley Width',
      description: 'Cross-sectional width of each valley in pixel units.',
    },
    'terrain.valleyShape': {
      title: 'Valley Shape (V → U)',
      description: '0 = sharp V-shaped riverine valley. 1 = wide U-shaped glacial valley.',
    },
    'terrain.valleyMeander': {
      title: 'Valley Meander',
      description: 'Sinuosity of the valley axis. Higher values produce more curved, snaking valleys.',
    },
    'terrain.riversEnabled': {
      title: 'Enable Rivers',
      description: 'Traces steepest-descent flow from high points down to the canvas edge or water level. Each trace also carves into the heightfield.',
    },
    'terrain.riverCount': {
      title: 'River Count',
      description: 'Number of river traces to draw.',
    },
    'terrain.riverWidth': {
      title: 'River Width',
      description: 'Carving radius of each river in pixel units.',
    },
    'terrain.riverDepth': {
      title: 'River Depth',
      description: 'How much each river carves the underlying heightfield.',
    },
    'terrain.riverMeander': {
      title: 'River Meander',
      description: 'Side-to-side wiggle applied to the steepest-descent path.',
    },
    'terrain.oceansEnabled': {
      title: 'Enable Oceans',
      description: 'Clamps heights below the water level to a flat sea plane.',
    },
    'terrain.waterLevel': {
      title: 'Water Level',
      description: 'Sea-level height threshold. Anything below becomes flat water.',
    },
    'terrain.drawCoastline': {
      title: 'Draw Coastline',
      description: 'Renders the iso-contour where land meets water as an additional path.',
    },
  });
})();
