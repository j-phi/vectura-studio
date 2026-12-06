/**
 * Parameter info copy for "harmonograph" (absorbed Pendula and Lissajous in v1.5.81). See common.js for the entry schema.
 */
(() => {
  const G = (typeof window !== 'undefined' ? window : globalThis);
  const Vectura = (G.Vectura = G.Vectura || {});
  Object.assign((Vectura.PARAM_INFO = Vectura.PARAM_INFO || {}), {
    'harmonograph.preset': {
      title: 'Preset',
      description: 'Loads a saved set of pendulums and render settings. Pick one close to what you want, then adjust it.',
      illustrate: false
    },
    'harmonograph.renderMode': {
      title: 'Render Mode',
      description: 'Sets how the path is drawn: a solid Line, a Dashed Line, a Point Field of dots, or short Segments.',
      illustrate: true,
      preview: {
        base: {
          renderMode: 'line',
          samples: 1500,
          duration: 8,
          scale: 0.3,
          paperRotation: 0,
          widthMultiplier: 1,
          loopDrift: 0,
          settleThreshold: 0,
          plotStart: 0,
          plotEnd: 100,
          showPendulumGuides: false,
          pendulums: [
            {
              id: 'pend-1',
              enabled: true,
              ampX: 100,
              ampY: 100,
              phaseX: 90,
              phaseY: 0,
              damp: 0.15,
              freq: 1,
              micro: 0
            }
          ],
          dashLength: 4,
          dashGap: 3,
          pointStride: 6,
          pointSize: 0.5
        },
        variants: [
          { label: 'Line', overrides: { renderMode: 'line' } },
          { label: 'Dashed Line', overrides: { renderMode: 'dashed' } },
          { label: 'Point Field', overrides: { renderMode: 'points' } }
        ]
      }
    },
    'harmonograph.samples': {
      title: 'Samples',
      description: 'Sets how many points are calculated along the path. Higher values give smoother curves. Lower values draw faster but can show corners in tight loops.',
      illustrate: false
    },
    'harmonograph.duration': {
      title: 'Duration',
      description: 'Sets how many seconds the pendulums swing. A longer time adds more loops. With damping, the line spirals further toward the center.',
      illustrate: false
    },
    'harmonograph.scale': {
      title: 'Scale',
      description: 'Enlarges or shrinks the whole figure without changing its shape. It multiplies every pendulum amplitude.',
      illustrate: false
    },
    'harmonograph.paperRotation': {
      title: 'Paper Rotation',
      description: 'Turns the paper under the pen, in turns per second. Negative values turn the other way. At 0 the paper stays still, and a small value twists the figure into rosettes.',
      illustrate: true,
      preview: {
        base: {
          renderMode: 'line',
          samples: 3000,
          duration: 12,
          scale: 0.18,
          paperRotation: 0,
          widthMultiplier: 1,
          loopDrift: 0,
          settleThreshold: 0,
          plotStart: 0,
          plotEnd: 100,
          showPendulumGuides: false,
          pendulums: [
            {
              id: 'pend-1',
              enabled: true,
              ampX: 100,
              ampY: 100,
              phaseX: 90,
              phaseY: 0,
              damp: 0,
              freq: 3,
              micro: 0
            },
            {
              id: 'pend-2',
              enabled: true,
              ampX: 100,
              ampY: 100,
              phaseX: 0,
              phaseY: 90,
              damp: 0,
              freq: 2,
              micro: 0
            }
          ]
        },
        variants: [
          { label: 'Rotation 0', overrides: { paperRotation: 0 } },
          { label: 'Rotation 0.05', overrides: { paperRotation: 0.05 } }
        ]
      }
    },
    'harmonograph.dashLength': {
      title: 'Dash Length',
      description: 'Sets the length of each drawn dash in millimeters. Only for Dashed Line.',
      illustrate: false
    },
    'harmonograph.dashGap': {
      title: 'Dash Gap',
      description: 'Sets the empty space between dashes in millimeters. Near 0 the dashes almost touch. Only for Dashed Line.',
      illustrate: false
    },
    'harmonograph.pointStride': {
      title: 'Point Stride',
      description: 'Draws one dot for every N path points. Higher values space the dots further apart. Only for Point Field.',
      illustrate: false
    },
    'harmonograph.pointSize': {
      title: 'Point Size',
      description: 'Sets the radius of each dot in millimeters. Only for Point Field.',
      illustrate: false
    },
    'harmonograph.segmentStride': {
      title: 'Segment Stride',
      description: 'Spaces the short segments by N path points. Higher values leave larger gaps between them. Only for Segments.',
      illustrate: false
    },
    'harmonograph.segmentLength': {
      title: 'Segment Length',
      description: 'Sets the length of each short segment in millimeters. Each segment follows the path direction. Only for Segments.',
      illustrate: false
    },
    'harmonograph.gapSize': {
      title: 'Gap Size',
      description: 'Adds extra space between marks, in millimeters. Only for Dashed Line, Point Field and Segments.',
      illustrate: false
    },
    'harmonograph.gapOffset': {
      title: 'Gap Offset',
      description: 'Moves the start of the mark pattern along the path, in millimeters. Only for Dashed Line, Point Field and Segments.',
      illustrate: false
    },
    'harmonograph.gapRandomness': {
      title: 'Spacing Randomness',
      description: 'Varies the spacing between marks at random. 0 gives even spacing; 1 changes each gap by up to its own size. Only for Dashed Line, Point Field and Segments.',
      illustrate: false
    },
    'harmonograph.widthMultiplier': {
      title: 'Line Thickness',
      description: 'Draws the line as several passes side by side, 0.35 mm apart. 1 is a single line. Higher values give a bolder line and a longer plot.',
      illustrate: false
    },
    'harmonograph.thickeningMode': {
      title: 'Thickening Mode',
      description: 'Sets how the extra passes sit. Parallel keeps them evenly spaced. Sinusoidal makes each pass wobble slightly, so the lines weave. Only when Line Thickness is above 1.',
      illustrate: false
    },
    'harmonograph.loopDrift': {
      title: 'Anti-Loop Drift',
      description: 'Raises every pendulum frequency a little more as time passes. The loops no longer retrace the same path, so they fan out. 0 turns it off.',
      illustrate: true,
      preview: {
        base: {
          renderMode: 'line',
          samples: 3000,
          duration: 12,
          scale: 0.18,
          paperRotation: 0,
          widthMultiplier: 1,
          loopDrift: 0,
          settleThreshold: 0,
          plotStart: 0,
          plotEnd: 100,
          showPendulumGuides: false,
          pendulums: [
            {
              id: 'pend-1',
              enabled: true,
              ampX: 100,
              ampY: 100,
              phaseX: 90,
              phaseY: 0,
              damp: 0,
              freq: 3,
              micro: 0
            },
            {
              id: 'pend-2',
              enabled: true,
              ampX: 100,
              ampY: 100,
              phaseX: 0,
              phaseY: 90,
              damp: 0,
              freq: 2,
              micro: 0
            }
          ]
        },
        variants: [
          { label: 'Drift 0', overrides: { loopDrift: 0 } },
          { label: 'Drift 0.02', overrides: { loopDrift: 0.02 } }
        ]
      }
    },
    'harmonograph.settleThreshold': {
      title: 'Settle Cutoff',
      description: 'Stops the line once the pen stays within this distance of the center, in millimeters. 0 draws the whole path. It only matters when damping shrinks the swing.',
      illustrate: true,
      preview: {
        base: {
          renderMode: 'line',
          samples: 3000,
          duration: 60,
          scale: 0.3,
          paperRotation: 0,
          widthMultiplier: 1,
          loopDrift: 0,
          settleThreshold: 0,
          plotStart: 0,
          plotEnd: 100,
          showPendulumGuides: false,
          pendulums: [
            {
              id: 'pend-1',
              enabled: true,
              ampX: 100,
              ampY: 100,
              phaseX: 90,
              phaseY: 0,
              damp: 0.02,
              freq: 0.25,
              micro: 0
            }
          ]
        },
        variants: [
          { label: 'Cutoff 0', overrides: { settleThreshold: 0 } },
          { label: 'Cutoff 22 mm', overrides: { settleThreshold: 22 } }
        ]
      }
    },
    'harmonograph.showPendulumGuides': {
      title: 'Pendulum Guides',
      description: 'Shows the path of each pendulum on its own, on top of the figure. Use it to see how the swings add together.',
      illustrate: false
    },
    'harmonograph.pendulumGuideColor': {
      title: 'Guide Color',
      description: 'Sets the color of the pendulum guide lines. Only when Show Guides is on.',
      illustrate: false
    },
    'harmonograph.pendulumGuideWidth': {
      title: 'Guide Thickness',
      description: 'Sets the line weight of the pendulum guide lines in millimeters. Only when Show Guides is on.',
      illustrate: false
    },
    'harmonograph.pluckPad': {
      title: 'Release',
      description: 'Sets this pendulum amplitude on both axes at once. Horizontal position sets the X swing, and vertical position sets the Y swing. The center means no swing.',
      illustrate: false
    },
    'harmonograph.phasePad': {
      title: 'Phase',
      description: 'Sets this pendulum phase on both axes at once, from 0 to 360 degrees. Horizontal position sets Phase X, and vertical position sets Phase Y.',
      illustrate: false
    },
    'harmonograph.ampX': {
      title: 'Amplitude X',
      description: 'Sets how far this pendulum swings the pen left and right. 0 removes its horizontal motion. Scale multiplies this value.',
      illustrate: false
    },
    'harmonograph.ampY': {
      title: 'Amplitude Y',
      description: 'Sets how far this pendulum swings the pen up and down. 0 removes its vertical motion. Scale multiplies this value.',
      illustrate: false
    },
    'harmonograph.phaseX': {
      title: 'Phase X',
      description: 'Sets the point in the swing where the X motion starts, in degrees. A 90 degree gap between Phase X and Phase Y turns a line into a circle.',
      illustrate: false
    },
    'harmonograph.phaseY': {
      title: 'Phase Y',
      description: 'Sets the point in the swing where the Y motion starts, in degrees. Equal phases draw a diagonal line; a 90 degree gap draws a circle.',
      illustrate: true,
      preview: {
        base: {
          renderMode: 'line',
          samples: 2500,
          duration: 10,
          scale: 0.3,
          paperRotation: 0,
          widthMultiplier: 1,
          loopDrift: 0,
          settleThreshold: 0,
          plotStart: 0,
          plotEnd: 100,
          showPendulumGuides: false,
          pendulums: [
            {
              id: 'pend-1',
              enabled: true,
              ampX: 100,
              ampY: 100,
              phaseX: 90,
              phaseY: 0,
              damp: 0,
              freq: 2,
              micro: 0
            }
          ]
        },
        variants: [
          {
            label: 'Phase Y 0',
            overrides: {
              pendulums: [
                {
                  id: 'pend-1',
                  enabled: true,
                  ampX: 100,
                  ampY: 100,
                  phaseX: 90,
                  phaseY: 0,
                  damp: 0,
                  freq: 2,
                  micro: 0
                }
              ]
            }
          },
          {
            label: 'Phase Y 90',
            overrides: {
              pendulums: [
                {
                  id: 'pend-1',
                  enabled: true,
                  ampX: 100,
                  ampY: 100,
                  phaseX: 90,
                  phaseY: 90,
                  damp: 0,
                  freq: 2,
                  micro: 0
                }
              ]
            }
          }
        ]
      }
    },
    'harmonograph.freq': {
      title: 'Frequency',
      description: 'Sets how many swings this pendulum makes each second. The ratios between pendulums shape the figure. Simple ratios such as 3:2 give clean loops.',
      illustrate: false
    },
    'harmonograph.micro': {
      title: 'Micro Tuning',
      description: 'Adds a tiny offset to this pendulum frequency, from -0.2 to 0.2. On a clean ratio the loops close; a small offset makes them slowly turn and fill in.',
      illustrate: true,
      preview: {
        base: {
          renderMode: 'line',
          samples: 4000,
          duration: 30,
          scale: 0.18,
          paperRotation: 0,
          widthMultiplier: 1,
          loopDrift: 0,
          settleThreshold: 0,
          plotStart: 0,
          plotEnd: 100,
          showPendulumGuides: false,
          pendulums: [
            {
              id: 'pend-1',
              enabled: true,
              ampX: 100,
              ampY: 100,
              phaseX: 90,
              phaseY: 0,
              damp: 0,
              freq: 3,
              micro: 0
            },
            {
              id: 'pend-2',
              enabled: true,
              ampX: 100,
              ampY: 100,
              phaseX: 0,
              phaseY: 90,
              damp: 0,
              freq: 2,
              micro: 0
            }
          ]
        },
        variants: [
          {
            label: 'Micro 0',
            overrides: {
              pendulums: [
                {
                  id: 'pend-1',
                  enabled: true,
                  ampX: 100,
                  ampY: 100,
                  phaseX: 90,
                  phaseY: 0,
                  damp: 0,
                  freq: 3,
                  micro: 0
                },
                {
                  id: 'pend-2',
                  enabled: true,
                  ampX: 100,
                  ampY: 100,
                  phaseX: 0,
                  phaseY: 90,
                  damp: 0,
                  freq: 2,
                  micro: 0
                }
              ]
            }
          },
          {
            label: 'Micro 0.02',
            overrides: {
              pendulums: [
                {
                  id: 'pend-1',
                  enabled: true,
                  ampX: 100,
                  ampY: 100,
                  phaseX: 90,
                  phaseY: 0,
                  damp: 0,
                  freq: 3,
                  micro: 0
                },
                {
                  id: 'pend-2',
                  enabled: true,
                  ampX: 100,
                  ampY: 100,
                  phaseX: 0,
                  phaseY: 90,
                  damp: 0,
                  freq: 2,
                  micro: 0.02
                }
              ]
            }
          }
        ]
      }
    },
    'harmonograph.damp': {
      title: 'Damping',
      description: 'Sets how fast this pendulum swing shrinks. At 0 the swing never fades. Higher values pull the line into a spiral toward the center.',
      illustrate: true,
      preview: {
        base: {
          renderMode: 'line',
          samples: 3000,
          duration: 60,
          scale: 0.3,
          paperRotation: 0,
          widthMultiplier: 1,
          loopDrift: 0,
          settleThreshold: 0,
          plotStart: 0,
          plotEnd: 100,
          showPendulumGuides: false,
          pendulums: [
            {
              id: 'pend-1',
              enabled: true,
              ampX: 100,
              ampY: 100,
              phaseX: 90,
              phaseY: 0,
              damp: 0.02,
              freq: 0.25,
              micro: 0
            }
          ]
        },
        variants: [
          {
            label: 'Damping 0',
            overrides: {
              pendulums: [
                {
                  id: 'pend-1',
                  enabled: true,
                  ampX: 100,
                  ampY: 100,
                  phaseX: 90,
                  phaseY: 0,
                  damp: 0,
                  freq: 0.25,
                  micro: 0
                }
              ]
            }
          },
          {
            label: 'Damping 0.02',
            overrides: {
              pendulums: [
                {
                  id: 'pend-1',
                  enabled: true,
                  ampX: 100,
                  ampY: 100,
                  phaseX: 90,
                  phaseY: 0,
                  damp: 0.02,
                  freq: 0.25,
                  micro: 0
                }
              ]
            }
          }
        ]
      }
    },
    'harmonograph.enabled': {
      title: 'Pendulum On/Off',
      description: 'Turns this pendulum on or off. An off pendulum adds nothing to the figure but keeps its settings.',
      illustrate: false
    },
    'harmonograph.plotStart': {
      title: 'Plot Start',
      description: 'Skips the first part of the line. The value is a percent of the path length. At 0% the line starts at the beginning.',
      illustrate: false
    },
    'harmonograph.plotEnd': {
      title: 'Plot End',
      description: 'Cuts off the last part of the line. The value is a percent of the path length. At 100% the whole path is drawn.',
      illustrate: false
    },
    'harmonograph.machineType': {
      title: 'Machine',
      description: 'Lateral swings fade with their damping, so the line spirals to the center. Pintograph forces damping to 0, so the loops never fade.',
      illustrate: true,
      preview: {
        base: {
          renderMode: 'line',
          samples: 3000,
          duration: 60,
          scale: 0.3,
          paperRotation: 0,
          widthMultiplier: 1,
          loopDrift: 0,
          settleThreshold: 0,
          plotStart: 0,
          plotEnd: 100,
          showPendulumGuides: false,
          pendulums: [
            {
              id: 'pend-1',
              enabled: true,
              ampX: 100,
              ampY: 100,
              phaseX: 90,
              phaseY: 0,
              damp: 0.02,
              freq: 0.25,
              micro: 0
            }
          ],
          machineType: 'lateral'
        },
        variants: [
          { label: 'Lateral', overrides: { machineType: 'lateral' } },
          { label: 'Pintograph', overrides: { machineType: 'pintograph' } }
        ]
      }
    },

    'harmonograph.motion.rack': {
      title: 'Motion Rack',
      description: 'A patch bay of modulators — LFOs and macros — wired onto the figure\'s parameters to animate it as the virtual plotter loops. Every edit here is playback-only: it never regenerates the static figure, it just makes the live performance breathe, drift, and evolve. Patch a slow source onto a detune or amplitude and watch a locked shape come alive.',
    },

    'harmonograph.motion.addLfo': {
      title: 'Add LFO',
      description: 'Drops a new oscillator source into the rack — a time-varying signal you can shape (sine, saw, square, sample-and-hold, or a hand-drawn curve) and route onto any parameter. The LFO does nothing until you assign it to a target; once patched, it sweeps that parameter every cycle to give the figure continuous motion.',
    },

    'harmonograph.motion.addMacro': {
      title: 'Add Macro',
      description: 'Drops in a Macro source — a single static knob (0–1) rather than an oscillator. Patch one macro onto many parameters at once and a single slider becomes a master control that reshapes the whole figure in one move. Use it for poses and instant variations rather than continuous animation.',
    },

    'harmonograph.motion.macroValue': {
      title: 'Macro Value',
      description: 'The macro\'s current position from 0 to 1. Every parameter this macro is patched to follows it through its signed Amount, so sweeping this one slider drives all of those targets together. It is a static value — it holds where you leave it rather than oscillating.',
    },

    'harmonograph.motion.drawn': {
      title: 'Drawn Curve',
      description: 'A hand-drawn modulator shape: the editor traces an arbitrary waveform the LFO plays back instead of a stock sine or saw. Double-click empty space to add a point, drag a point to shape the curve (height is the output, left-to-right is one cycle), and double-click a point to remove it. The endpoints stay pinned so the curve loops cleanly.',
    },

    'harmonograph.motion.shape': {
      title: 'LFO Shape',
      description: 'The waveform this modulator sweeps through each cycle. Sine and Triangle glide smoothly for organic drift and breathing figures; Saw ramps in one direction then snaps back; Square jumps between two states to toggle the figure between poses; Sample & Hold and Random freeze a fresh value each cycle for stair-stepped, ever-reconfiguring motion.',
    },

    'harmonograph.motion.syncMode': {
      title: 'Sync',
      description: 'Sets the modulator\'s time base. Synced ties its rate to the figure\'s loop length, so it repeats exactly with the drawing — a clean, shareable, perfectly looping animation. Free runs in real Hz, independent of the loop, so the figure never quite repeats and drifts continuously into new territory.',
    },

    'harmonograph.motion.rate': {
      title: 'Rate',
      description: 'How fast the modulator oscillates. In Synced mode it counts cycles per figure loop (so 1 = one full sweep per drawing); in Free mode it is a frequency in Hz. Slow rates give a gentle evolving drift; fast rates add visible shimmer and texture to the figure.',
    },

    'harmonograph.motion.depth': {
      title: 'Depth',
      description: 'An attenuator on the modulator\'s output — how much of its full swing reaches the routings, from 0 (silent) to 1 (full strength). Pull it back to keep modulation subtle; the per-routing Amount then scales it further for each target.',
    },

    'harmonograph.motion.phase': {
      title: 'Phase',
      description: 'Shifts where in its cycle the modulator begins (0–1 of a full turn). Offsetting the phase of two modulators lets them push and pull against each other rather than moving in lockstep — useful for keeping a multi-LFO figure lively.',
    },

    'harmonograph.motion.polarity': {
      title: 'Polarity',
      description: 'Sets which way the modulation pushes from the parameter\'s base value. Bipolar swings both above and below the base (the base sits at center) — ideal for wobbling a locked circle symmetrically both ways. Unipolar only pushes in one direction, so the parameter is nudged away from its base and back, never past it.',
    },

    'harmonograph.motion.targetParamPath': {
      title: 'Modulation Target',
      description: 'The parameter this routing drives — assigned by dragging the modulator onto a control. One modulator can fan out to many targets at once, so a single slow sweep can detune a frequency, breathe an amplitude, and turn the paper together for a coordinated evolution.',
    },

    'harmonograph.motion.amount': {
      title: 'Amount',
      description: 'The signed strength of this one routing — how far, and in which direction, the modulator moves its target. Positive and negative values flip the direction of the effect, and a small amount on a frequency or micro-detune is exactly the recipe for slowly drifting a locked figure into a snake-like evolving shape.',
    },

    'harmonograph.closeLines': {
      title: 'Close Lines',
      description: 'Trims loose line ends back to the point where they cross the curve, so the ends do not stick out.',
      illustrate: false,
    },
  });
})();
