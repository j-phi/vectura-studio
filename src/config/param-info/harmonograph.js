/**
 * Parameter info copy for "harmonograph". See common.js for the entry schema.
 */
(() => {
  const G = (typeof window !== 'undefined' ? window : globalThis);
  const Vectura = (G.Vectura = G.Vectura || {});
  Object.assign((Vectura.PARAM_INFO = Vectura.PARAM_INFO || {}), {
    'harmonograph.preset': {
      title: 'Preset',
      description: 'Loads a complete harmonograph recipe — every pendulum, frequency ratio, and damping value at once — as a starting point. Pick one that is close to what you want, then tune from there; classic ratios like 3:2 and 4:3 are where the most pleasing figures live.',
    },
    'harmonograph.renderMode': {
      title: 'Render Mode',
      description: 'Decides how the traced path is drawn: a continuous Line, broken Dashes, a Point Field of dots, or short Segments. The same underlying figure can read as a crisp line drawing or a soft stippled field depending on which you choose.',
    },
    'harmonograph.samples': {
      title: 'Samples',
      description: 'How many points are computed along the pen path. More samples render the curve smoothly and capture fine detail in fast-moving sections; fewer samples draw faster and can leave tight loops looking faceted.',
    },
    'harmonograph.duration': {
      title: 'Duration',
      description: 'How long the simulated pendulums are left to swing, in seconds. Because the swing decays over time, a longer duration lets the figure spiral further inward and lay down more overlapping loops before it settles to the center.',
    },
    'harmonograph.scale': {
      title: 'Scale',
      description: 'Sizes the whole figure up or down on the page without changing its shape. Use it to fit the drawing comfortably inside your margins.',
    },
    'harmonograph.paperRotation': {
      title: 'Paper Rotation',
      description: 'Slowly turns the paper under the pen as it draws, in revolutions per second — exactly like a real harmonograph turntable. Even a gentle rate twists clean Lissajous loops into the dense, rosette-like spirals that make the machine special; small whole-number ratios against the pendulum frequencies give the cleanest results.',
    },
    'harmonograph.dashLength': {
      title: 'Dash Length',
      description: 'Length of each inked dash when drawing in Dashed mode (mm). Longer dashes feel like a solid line with breathing room; shorter ones read as a fine stitched trail.',
    },
    'harmonograph.dashGap': {
      title: 'Dash Gap',
      description: 'The blank space between dashes (mm). Widen it for an airy, dotted-line feel; tighten it toward zero for an almost-continuous stroke.',
    },
    'harmonograph.pointStride': {
      title: 'Point Stride',
      description: 'In Point Field mode, plots only every Nth sample as a dot. Raise it to thin the stipple into sparse constellations; lower it to pack the dots into a dense, tonal field.',
    },
    'harmonograph.pointSize': {
      title: 'Point Size',
      description: 'Radius of each plotted dot in the Point Field (mm). Small points keep the figure delicate; larger ones build weight and read almost like a brushed tone.',
    },
    'harmonograph.segmentStride': {
      title: 'Segment Stride',
      description: 'Spacing between the short tick-marks drawn in Segments mode. Larger strides scatter the segments sparsely along the path; smaller strides line them up into a near-continuous dashed feel.',
    },
    'harmonograph.segmentLength': {
      title: 'Segment Length',
      description: 'How long each individual tick-mark is in Segments mode (mm). Short segments read as crisp tally marks following the curve; longer ones start to merge back into a flowing line.',
    },
    'harmonograph.gapSize': {
      title: 'Gap Size',
      description: 'Adds extra breathing room between elements in Dashed, Point, or Segment modes (mm). A quick way to loosen up a pattern that feels too dense without touching its underlying spacing.',
    },
    'harmonograph.gapOffset': {
      title: 'Gap Offset',
      description: 'Slides the whole dash/point/segment pattern forward along the path. Useful for nudging marks off an awkward alignment so they fall where you want them.',
    },
    'harmonograph.gapRandomness': {
      title: 'Spacing Randomness',
      description: 'Loosens the perfectly even spacing between marks (0 = mechanical and regular, 1 = freely scattered). A touch of randomness gives the broken-line modes a more hand-made, organic rhythm.',
    },
    'harmonograph.widthMultiplier': {
      title: 'Line Thickness',
      description: 'Builds a heavier line by stacking several parallel passes of the pen — the way a plotter fakes a thick stroke from a thin nib. Higher values give bolder, more present lines at the cost of extra plot time.',
    },
    'harmonograph.thickeningMode': {
      title: 'Thickening Mode',
      description: 'Arranges the stacked thickness passes. Parallel keeps them an even distance apart for a clean uniform weight; Sinusoidal lets the spacing swell and pinch along the path for a calligraphic, ribbon-like line.',
    },
    'harmonograph.loopDrift': {
      title: 'Anti-Loop Drift',
      description: 'Adds a slow, continuous frequency drift so the figure never quite retraces the same loop twice. With it the overlapping passes fan out into a richer web instead of stacking exactly on top of one another.',
    },
    'harmonograph.settleThreshold': {
      title: 'Settle Cutoff',
      description: 'Stops drawing once the decaying swing shrinks below this distance from the center (mm), trimming the long fade into a tiny knot at the middle. Set it to 0 to let the figure spiral all the way down.',
    },
    'harmonograph.showPendulumGuides': {
      title: 'Pendulum Guides',
      description: 'Overlays a helper trace for each pendulum so you can see how the individual swings combine into the final figure — a teaching aid for reading the machine, not part of the export.',
    },
    'harmonograph.pendulumGuideColor': {
      title: 'Guide Color',
      description: 'Color of the pendulum helper overlay. Pick something that contrasts with your line so the guides stay easy to read against the figure.',
    },
    'harmonograph.pendulumGuideWidth': {
      title: 'Guide Thickness',
      description: 'Line weight of the pendulum helper overlay (mm). Keep it thin so the guides inform without crowding the artwork.',
    },
    'harmonograph.pluckPad': {
      title: 'Release',
      description: 'Drag to "release" this pendulum: the handle is its swing amplitude on the X (horizontal) and Y (vertical) axes at once. Far from the center is a big swing; out along one axis swings mostly that way; the center is no swing at all. It only sets the swing size — the phase (timing) that gives the figure its shape stays under Advanced, and the exact X/Y numbers live there too.',
    },
    'harmonograph.phasePad': {
      title: 'Phase',
      description: 'The companion to the Release pad: the handle sets this pendulum\'s phase (the point in its swing where it starts) on both axes at once — horizontal is Phase X, vertical is Phase Y, each running 0° to 360° across the pad (centre = 180°). The offset between the two is what turns a flat line into an ellipse or a circle, so sweeping the handle reshapes the figure without changing its size. The exact degrees live under Advanced.',
    },
    'harmonograph.ampX': {
      title: 'Amplitude X',
      description: 'How far this pendulum swings the pen left-to-right — the size of its release. Larger amplitudes throw the figure wider across the page on the horizontal axis; a value of 0 takes this pendulum out of the X motion entirely.',
    },
    'harmonograph.ampY': {
      title: 'Amplitude Y',
      description: 'How far this pendulum swings the pen up-and-down — its vertical release size. Pairing a large X amplitude with a small Y (or vice versa) is what stretches a circle into an ellipse or a flat ribbon.',
    },
    'harmonograph.phaseX': {
      title: 'Phase X',
      description: 'Where in its swing the X oscillator starts, in degrees — the direction the pendulum was released. Shifting it slides the figure between open and pinched forms; a 90° offset between X and Y is the classic way to turn a line into a circle.',
    },
    'harmonograph.phaseY': {
      title: 'Phase Y',
      description: 'The starting point of the Y swing, in degrees. On a real harmonograph the relative phase of the pendulums changes every time you release them — sweep it to find the "eye"-shaped figures that live between the clean poses.',
    },
    'harmonograph.freq': {
      title: 'Frequency',
      description: 'How fast this pendulum swings — on a real machine, set by the length of the rod (shorter swings faster). The ratios between pendulum frequencies define the figure: simple ones like 2:1, 3:2, and 4:3 produce the recognizable star and petal shapes, while off-ratios drift toward chaos.',
    },
    'harmonograph.micro': {
      title: 'Micro Tuning',
      description: 'A tiny detune added on top of this pendulum\'s Frequency — a small ± nudge, not an absolute frequency (it ranges only about −0.2 to +0.2). It is the secret to lush figures: with the frequencies sitting on a clean ratio the loops close into a static shape, but a Micro Tuning of just 0.001 makes them slowly precess and bloom. To change the actual pitch, use Frequency instead.',
    },
    'harmonograph.damp': {
      title: 'Damping',
      description: 'How quickly this pendulum loses energy and its swing shrinks toward the center — the source of the harmonograph\'s signature inward spiral. Low damping spreads the figure into many wide overlapping loops; high damping pulls it tight and quickly to rest. Different damping per pendulum gives the figure its organic, lopsided decay.',
    },
    'harmonograph.enabled': {
      title: 'Pendulum On/Off',
      description: 'Mutes or activates this pendulum without deleting it. Switch one off to hear what it was contributing, or to stage a build-up — turn pendulums on one at a time to watch a simple loop grow into a complex figure.',
    },
    'harmonograph.plotStart': {
      title: 'Plot Start',
      description: 'Trims the start of the drawn line: nothing is inked before this point along the figure\'s path (as a percent of total length). Leave it at 0% to draw from the very beginning, or raise it to skip past the wide opening loops and start mid-figure. It affects both the main canvas and the virtual plotter.',
    },
    'harmonograph.plotEnd': {
      title: 'Plot End',
      description: 'Trims the end of the drawn line: nothing is inked after this point along the figure\'s path (as a percent of total length). Leave it at 100% to draw the whole figure, or pull it in to stop before the long fade into the center. Together with Plot Start it acts as a window onto any slice of the path — and applies to both the main canvas and the virtual plotter.',
    },
  });
})();
