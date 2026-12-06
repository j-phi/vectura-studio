/**
 * Parameter info copy for "waveInterference". See common.js for the entry schema.
 * Keys are '<type>.<paramId>' (noise rack params: 'noise.<key>').
 */
(() => {
  const G = (typeof window !== 'undefined' ? window : globalThis);
  const Vectura = (G.Vectura = G.Vectura || {});
  Object.assign((Vectura.PARAM_INFO = Vectura.PARAM_INFO || {}), {
    'waveInterference.preset': {
      title: 'Preset',
      description: 'Loads a saved set of Wave Interference settings. Pick one close to what you want, then adjust it.',
      illustrate: false
    },
    'waveInterference.sourceCount': {
      title: 'Sources',
      description: 'Sets how many wave sources are used, from 2 to 12. Each source sends out circular ripples that mix into the pattern.',
      illustrate: false
    },
    'waveInterference.combine': {
      title: 'Combine',
      description: 'Sets how the waves mix. Add sums the ripples into the classic interference pattern. Multiply multiplies them for a more blobby, cell-like pattern.',
      illustrate: true,
      preview: {
        base: {
          sourceCount: 3,
          contourCount: 6,
          resolution: 50,
          contourSmoothing: 1,
          combine: 'add',
          waveform: 'sine',
          attenuation: 0,
          arrangement: 'manual',
          arrangeRotation: 0,
          placementJitter: 0,
          clipShape: 'rect',
          levelSpread: 90,
          levelOffset: 0,
          s1x: 35,
          s1y: 50,
          s1wavelength: 40,
          s1phase: 0,
          s1amplitude: 1,
          s2x: 65,
          s2y: 50,
          s2wavelength: 40,
          s2phase: 0,
          s2amplitude: 1,
          s3x: 50,
          s3y: 75,
          s3wavelength: 45,
          s3phase: 0,
          s3amplitude: 1
        },
        variants: [
          { label: 'Add', overrides: { combine: 'add' } },
          { label: 'Multiply', overrides: { combine: 'multiply' } }
        ]
      }
    },
    'waveInterference.waveform': {
      title: 'Waveform',
      description: 'Sets the wave shape. Sine gives smooth ripples. Triangle is sharper at the crests. Square (soft) is flat with fast steps. Sawtooth ramps up, then drops.',
      illustrate: true,
      preview: {
        base: {
          sourceCount: 3,
          contourCount: 6,
          resolution: 50,
          contourSmoothing: 1,
          combine: 'add',
          waveform: 'sine',
          attenuation: 0,
          arrangement: 'manual',
          arrangeRotation: 0,
          placementJitter: 0,
          clipShape: 'rect',
          levelSpread: 90,
          levelOffset: 0,
          s1x: 35,
          s1y: 50,
          s1wavelength: 40,
          s1phase: 0,
          s1amplitude: 1,
          s2x: 65,
          s2y: 50,
          s2wavelength: 40,
          s2phase: 0,
          s2amplitude: 1,
          s3x: 50,
          s3y: 75,
          s3wavelength: 45,
          s3phase: 0,
          s3amplitude: 1
        },
        variants: [
          { label: 'Sine', overrides: { waveform: 'sine' } },
          { label: 'Triangle', overrides: { waveform: 'triangle' } },
          { label: 'Sawtooth', overrides: { waveform: 'saw' } }
        ]
      }
    },
    'waveInterference.attenuation': {
      title: 'Attenuation',
      description: 'Fades each wave as it travels away from its source. At 0 the ripples keep full strength; higher values make them die out with distance.',
      illustrate: true,
      preview: {
        base: {
          sourceCount: 2,
          contourCount: 6,
          resolution: 50,
          contourSmoothing: 1,
          combine: 'add',
          waveform: 'sine',
          attenuation: 0,
          arrangement: 'manual',
          arrangeRotation: 0,
          placementJitter: 0,
          clipShape: 'rect',
          levelSpread: 90,
          levelOffset: 0,
          s1x: 35,
          s1y: 50,
          s1wavelength: 40,
          s1phase: 0,
          s1amplitude: 1,
          s2x: 65,
          s2y: 50,
          s2wavelength: 40,
          s2phase: 0,
          s2amplitude: 1
        },
        variants: [
          { label: 'Attenuation 0', overrides: { attenuation: 0 } },
          { label: 'Attenuation 80', overrides: { attenuation: 80 } }
        ]
      }
    },
    'waveInterference.arrangement': {
      title: 'Source Layout',
      description: 'Sets where the sources sit. Manual uses the X and Y of each source. Ring, Line, Grid and Random place them for you and ignore X and Y.',
      illustrate: true,
      preview: {
        base: {
          sourceCount: 4,
          contourCount: 6,
          resolution: 50,
          contourSmoothing: 1,
          combine: 'add',
          waveform: 'sine',
          attenuation: 0,
          arrangement: 'manual',
          arrangeRotation: 0,
          placementJitter: 0,
          clipShape: 'rect',
          levelSpread: 90,
          levelOffset: 0,
          s1x: 35,
          s1y: 50,
          s1wavelength: 40,
          s1phase: 0,
          s1amplitude: 1,
          s2x: 65,
          s2y: 50,
          s2wavelength: 40,
          s2phase: 0,
          s2amplitude: 1,
          arrangeRadius: 50
        },
        variants: [
          { label: 'Ring', overrides: { arrangement: 'ring' } },
          { label: 'Line', overrides: { arrangement: 'line' } },
          { label: 'Grid', overrides: { arrangement: 'grid' } }
        ]
      }
    },
    'waveInterference.arrangeRadius': {
      title: 'Layout Size',
      description: 'Sets the size of the Ring, Line or Grid layout, as a percent of half the smaller drawable side. Only for Ring, Line and Grid.',
      illustrate: false
    },
    'waveInterference.arrangeRotation': {
      title: 'Layout Rotation',
      description: 'Turns the whole source layout around the page center, in degrees. It works with every layout, including Manual.',
      illustrate: true,
      preview: {
        base: {
          sourceCount: 3,
          contourCount: 6,
          resolution: 50,
          contourSmoothing: 1,
          combine: 'add',
          waveform: 'sine',
          attenuation: 0,
          arrangement: 'line',
          arrangeRotation: 0,
          placementJitter: 0,
          clipShape: 'rect',
          levelSpread: 90,
          levelOffset: 0,
          s1x: 35,
          s1y: 50,
          s1wavelength: 40,
          s1phase: 0,
          s1amplitude: 1,
          s2x: 65,
          s2y: 50,
          s2wavelength: 40,
          s2phase: 0,
          s2amplitude: 1,
          arrangeRadius: 50
        },
        variants: [
          { label: 'Rotation 0', overrides: { arrangeRotation: 0 } },
          { label: 'Rotation 60', overrides: { arrangeRotation: 60 } }
        ]
      }
    },
    'waveInterference.placementJitter': {
      title: 'Placement Jitter',
      description: 'Moves each source a random distance, up to this percent of the smaller drawable side. The same seed gives the same shift. 0 turns it off.',
      illustrate: false
    },
    'waveInterference.contourCount': {
      title: 'Contour Count',
      description: 'Sets how many contour lines are drawn. Each line follows one level of the combined wave field.',
      illustrate: false
    },
    'waveInterference.levelSpread': {
      title: 'Level Spread',
      description: 'Sets how much of the field height range the contour levels cover. Low values bunch the lines near the middle level. 100% reaches close to the peaks and troughs.',
      illustrate: true,
      preview: {
        base: {
          sourceCount: 3,
          contourCount: 6,
          resolution: 50,
          contourSmoothing: 1,
          combine: 'add',
          waveform: 'sine',
          attenuation: 0,
          arrangement: 'manual',
          arrangeRotation: 0,
          placementJitter: 0,
          clipShape: 'rect',
          levelSpread: 90,
          levelOffset: 0,
          s1x: 35,
          s1y: 50,
          s1wavelength: 40,
          s1phase: 0,
          s1amplitude: 1,
          s2x: 65,
          s2y: 50,
          s2wavelength: 40,
          s2phase: 0,
          s2amplitude: 1,
          s3x: 50,
          s3y: 75,
          s3wavelength: 45,
          s3phase: 0,
          s3amplitude: 1
        },
        variants: [
          { label: 'Spread 25%', overrides: { levelSpread: 25 } },
          { label: 'Spread 100%', overrides: { levelSpread: 100 } }
        ]
      }
    },
    'waveInterference.levelOffset': {
      title: 'Level Offset',
      description: 'Shifts all contour levels up or down the field height range. Positive values keep lines near the peaks. Negative values keep lines near the troughs.',
      illustrate: true,
      preview: {
        base: {
          sourceCount: 3,
          contourCount: 6,
          resolution: 50,
          contourSmoothing: 1,
          combine: 'add',
          waveform: 'sine',
          attenuation: 0,
          arrangement: 'manual',
          arrangeRotation: 0,
          placementJitter: 0,
          clipShape: 'rect',
          levelSpread: 90,
          levelOffset: 0,
          s1x: 35,
          s1y: 50,
          s1wavelength: 40,
          s1phase: 0,
          s1amplitude: 1,
          s2x: 65,
          s2y: 50,
          s2wavelength: 40,
          s2phase: 0,
          s2amplitude: 1,
          s3x: 50,
          s3y: 75,
          s3wavelength: 45,
          s3phase: 0,
          s3amplitude: 1
        },
        variants: [
          { label: 'Offset -35%', overrides: { levelOffset: -35 } },
          { label: 'Offset 35%', overrides: { levelOffset: 35 } }
        ]
      }
    },
    'waveInterference.contourSmoothing': {
      title: 'Contour Smoothing',
      description: 'Rounds the contour corners with extra passes, from 0 to 3. At 0 the lines show the grid steps. Higher values give smoother curves and more points.',
      illustrate: true,
      preview: {
        base: {
          sourceCount: 2,
          contourCount: 4,
          resolution: 30,
          contourSmoothing: 1,
          combine: 'add',
          waveform: 'sine',
          attenuation: 0,
          arrangement: 'manual',
          arrangeRotation: 0,
          placementJitter: 0,
          clipShape: 'rect',
          levelSpread: 90,
          levelOffset: 0,
          s1x: 35,
          s1y: 50,
          s1wavelength: 40,
          s1phase: 0,
          s1amplitude: 1,
          s2x: 65,
          s2y: 50,
          s2wavelength: 40,
          s2phase: 0,
          s2amplitude: 1
        },
        variants: [
          { label: 'Smoothing 0', overrides: { contourSmoothing: 0 } },
          { label: 'Smoothing 3', overrides: { contourSmoothing: 3 } }
        ]
      }
    },
    'waveInterference.resolution': {
      title: 'Resolution',
      description: 'Sets how many grid cells the field uses along the longer page side. Higher values trace finer detail but take longer and add points. Low values look blocky.',
      illustrate: false
    },
    'waveInterference.clipShape': {
      title: 'Clip Shape',
      description: 'Sets the outline that cuts the lines. Page keeps everything on the page. Circle keeps only the part inside a disc around the page center.',
      illustrate: true,
      preview: {
        base: {
          sourceCount: 3,
          contourCount: 6,
          resolution: 50,
          contourSmoothing: 1,
          combine: 'add',
          waveform: 'sine',
          attenuation: 0,
          arrangement: 'manual',
          arrangeRotation: 0,
          placementJitter: 0,
          clipShape: 'rect',
          levelSpread: 90,
          levelOffset: 0,
          s1x: 35,
          s1y: 50,
          s1wavelength: 40,
          s1phase: 0,
          s1amplitude: 1,
          s2x: 65,
          s2y: 50,
          s2wavelength: 40,
          s2phase: 0,
          s2amplitude: 1,
          s3x: 50,
          s3y: 75,
          s3wavelength: 45,
          s3phase: 0,
          s3amplitude: 1
        },
        variants: [
          { label: 'Page', overrides: { clipShape: 'rect' } },
          { label: 'Circle', overrides: { clipShape: 'circle', clipRadius: 32 } }
        ]
      }
    },
    'waveInterference.clipRadius': {
      title: 'Clip Radius',
      description: 'Sets the radius of the circular clip, in millimeters. Only for the Circle clip shape.',
      illustrate: false
    },
    'waveInterference.s1x': {
      title: 'Source 1 X',
      description: 'Sets the horizontal position of source 1 as a percent of the page width inside the margins. 50% is the center. Ignored unless Source Layout is Manual. Only when Sources is 1 or more.',
      illustrate: false
    },
    'waveInterference.s1y': {
      title: 'Source 1 Y',
      description: 'Sets the vertical position of source 1 as a percent of the page height inside the margins. 50% is the center. Ignored unless Source Layout is Manual. Only when Sources is 1 or more.',
      illustrate: false
    },
    'waveInterference.s1wavelength': {
      title: 'Source 1 Wavelength',
      description: 'Sets the distance between the ripples of source 1, in millimeters. Smaller values give tighter, denser rings. Only when Sources is 1 or more.',
      illustrate: true,
      preview: {
        base: {
          sourceCount: 2,
          contourCount: 6,
          resolution: 50,
          contourSmoothing: 1,
          combine: 'add',
          waveform: 'sine',
          attenuation: 0,
          arrangement: 'manual',
          arrangeRotation: 0,
          placementJitter: 0,
          clipShape: 'rect',
          levelSpread: 90,
          levelOffset: 0,
          s1x: 35,
          s1y: 50,
          s1wavelength: 40,
          s1phase: 0,
          s1amplitude: 1,
          s2x: 65,
          s2y: 50,
          s2wavelength: 40,
          s2phase: 0,
          s2amplitude: 1
        },
        variants: [
          { label: 'Wavelength 14', overrides: { s1wavelength: 14 } },
          { label: 'Wavelength 70', overrides: { s1wavelength: 70 } }
        ]
      }
    },
    'waveInterference.s1phase': {
      title: 'Source 1 Phase',
      description: 'Shifts the ripples of source 1, in degrees. It moves the rings in or out and changes how they line up with the other sources. Only when Sources is 1 or more.',
      illustrate: true,
      preview: {
        base: {
          sourceCount: 2,
          contourCount: 6,
          resolution: 50,
          contourSmoothing: 1,
          combine: 'add',
          waveform: 'sine',
          attenuation: 0,
          arrangement: 'manual',
          arrangeRotation: 0,
          placementJitter: 0,
          clipShape: 'rect',
          levelSpread: 90,
          levelOffset: 0,
          s1x: 35,
          s1y: 50,
          s1wavelength: 40,
          s1phase: 0,
          s1amplitude: 1,
          s2x: 65,
          s2y: 50,
          s2wavelength: 40,
          s2phase: 0,
          s2amplitude: 1
        },
        variants: [
          { label: 'Phase 0', overrides: { s1phase: 0 } },
          { label: 'Phase 180', overrides: { s1phase: 180 } }
        ]
      }
    },
    'waveInterference.s1amplitude': {
      title: 'Source 1 Amplitude',
      description: 'Sets the strength of source 1. At 0 it adds nothing in Add mode. Higher values let it dominate the pattern. Only when Sources is 1 or more.',
      illustrate: false
    },
    'waveInterference.s2x': {
      title: 'Source 2 X',
      description: 'Sets the horizontal position of source 2 as a percent of the page width inside the margins. 50% is the center. Ignored unless Source Layout is Manual. Only when Sources is 2 or more.',
      illustrate: false
    },
    'waveInterference.s2y': {
      title: 'Source 2 Y',
      description: 'Sets the vertical position of source 2 as a percent of the page height inside the margins. 50% is the center. Ignored unless Source Layout is Manual. Only when Sources is 2 or more.',
      illustrate: false
    },
    'waveInterference.s2wavelength': {
      title: 'Source 2 Wavelength',
      description: 'Sets the distance between the ripples of source 2, in millimeters. Smaller values give tighter, denser rings. Only when Sources is 2 or more.',
      illustrate: true,
      preview: {
        base: {
          sourceCount: 2,
          contourCount: 6,
          resolution: 50,
          contourSmoothing: 1,
          combine: 'add',
          waveform: 'sine',
          attenuation: 0,
          arrangement: 'manual',
          arrangeRotation: 0,
          placementJitter: 0,
          clipShape: 'rect',
          levelSpread: 90,
          levelOffset: 0,
          s1x: 35,
          s1y: 50,
          s1wavelength: 40,
          s1phase: 0,
          s1amplitude: 1,
          s2x: 65,
          s2y: 50,
          s2wavelength: 40,
          s2phase: 0,
          s2amplitude: 1
        },
        variants: [
          { label: 'Wavelength 14', overrides: { s2wavelength: 14 } },
          { label: 'Wavelength 70', overrides: { s2wavelength: 70 } }
        ]
      }
    },
    'waveInterference.s2phase': {
      title: 'Source 2 Phase',
      description: 'Shifts the ripples of source 2, in degrees. It moves the rings in or out and changes how they line up with the other sources. Only when Sources is 2 or more.',
      illustrate: true,
      preview: {
        base: {
          sourceCount: 2,
          contourCount: 6,
          resolution: 50,
          contourSmoothing: 1,
          combine: 'add',
          waveform: 'sine',
          attenuation: 0,
          arrangement: 'manual',
          arrangeRotation: 0,
          placementJitter: 0,
          clipShape: 'rect',
          levelSpread: 90,
          levelOffset: 0,
          s1x: 35,
          s1y: 50,
          s1wavelength: 40,
          s1phase: 0,
          s1amplitude: 1,
          s2x: 65,
          s2y: 50,
          s2wavelength: 40,
          s2phase: 0,
          s2amplitude: 1
        },
        variants: [
          { label: 'Phase 0', overrides: { s2phase: 0 } },
          { label: 'Phase 180', overrides: { s2phase: 180 } }
        ]
      }
    },
    'waveInterference.s2amplitude': {
      title: 'Source 2 Amplitude',
      description: 'Sets the strength of source 2. At 0 it adds nothing in Add mode. Higher values let it dominate the pattern. Only when Sources is 2 or more.',
      illustrate: false
    },
    'waveInterference.s3x': {
      title: 'Source 3 X',
      description: 'Sets the horizontal position of source 3 as a percent of the page width inside the margins. 50% is the center. Ignored unless Source Layout is Manual. Only when Sources is 3 or more.',
      illustrate: false
    },
    'waveInterference.s3y': {
      title: 'Source 3 Y',
      description: 'Sets the vertical position of source 3 as a percent of the page height inside the margins. 50% is the center. Ignored unless Source Layout is Manual. Only when Sources is 3 or more.',
      illustrate: false
    },
    'waveInterference.s3wavelength': {
      title: 'Source 3 Wavelength',
      description: 'Sets the distance between the ripples of source 3, in millimeters. Smaller values give tighter, denser rings. Only when Sources is 3 or more.',
      illustrate: false
    },
    'waveInterference.s3phase': {
      title: 'Source 3 Phase',
      description: 'Shifts the ripples of source 3, in degrees. It moves the rings in or out and changes how they line up with the other sources. Only when Sources is 3 or more.',
      illustrate: false
    },
    'waveInterference.s3amplitude': {
      title: 'Source 3 Amplitude',
      description: 'Sets the strength of source 3. At 0 it adds nothing in Add mode. Higher values let it dominate the pattern. Only when Sources is 3 or more.',
      illustrate: false
    },
    'waveInterference.s4x': {
      title: 'Source 4 X',
      description: 'Sets the horizontal position of source 4 as a percent of the page width inside the margins. 50% is the center. Ignored unless Source Layout is Manual. Only when Sources is 4 or more.',
      illustrate: false
    },
    'waveInterference.s4y': {
      title: 'Source 4 Y',
      description: 'Sets the vertical position of source 4 as a percent of the page height inside the margins. 50% is the center. Ignored unless Source Layout is Manual. Only when Sources is 4 or more.',
      illustrate: false
    },
    'waveInterference.s4wavelength': {
      title: 'Source 4 Wavelength',
      description: 'Sets the distance between the ripples of source 4, in millimeters. Smaller values give tighter, denser rings. Only when Sources is 4 or more.',
      illustrate: false
    },
    'waveInterference.s4phase': {
      title: 'Source 4 Phase',
      description: 'Shifts the ripples of source 4, in degrees. It moves the rings in or out and changes how they line up with the other sources. Only when Sources is 4 or more.',
      illustrate: false
    },
    'waveInterference.s4amplitude': {
      title: 'Source 4 Amplitude',
      description: 'Sets the strength of source 4. At 0 it adds nothing in Add mode. Higher values let it dominate the pattern. Only when Sources is 4 or more.',
      illustrate: false
    },
    'waveInterference.s5x': {
      title: 'Source 5 X',
      description: 'Sets the horizontal position of source 5 as a percent of the page width inside the margins. 50% is the center. Ignored unless Source Layout is Manual. Only when Sources is 5 or more.',
      illustrate: false
    },
    'waveInterference.s5y': {
      title: 'Source 5 Y',
      description: 'Sets the vertical position of source 5 as a percent of the page height inside the margins. 50% is the center. Ignored unless Source Layout is Manual. Only when Sources is 5 or more.',
      illustrate: false
    },
    'waveInterference.s5wavelength': {
      title: 'Source 5 Wavelength',
      description: 'Sets the distance between the ripples of source 5, in millimeters. Smaller values give tighter, denser rings. Only when Sources is 5 or more.',
      illustrate: false
    },
    'waveInterference.s5phase': {
      title: 'Source 5 Phase',
      description: 'Shifts the ripples of source 5, in degrees. It moves the rings in or out and changes how they line up with the other sources. Only when Sources is 5 or more.',
      illustrate: false
    },
    'waveInterference.s5amplitude': {
      title: 'Source 5 Amplitude',
      description: 'Sets the strength of source 5. At 0 it adds nothing in Add mode. Higher values let it dominate the pattern. Only when Sources is 5 or more.',
      illustrate: false
    },
    'waveInterference.s6x': {
      title: 'Source 6 X',
      description: 'Sets the horizontal position of source 6 as a percent of the page width inside the margins. 50% is the center. Ignored unless Source Layout is Manual. Only when Sources is 6 or more.',
      illustrate: false
    },
    'waveInterference.s6y': {
      title: 'Source 6 Y',
      description: 'Sets the vertical position of source 6 as a percent of the page height inside the margins. 50% is the center. Ignored unless Source Layout is Manual. Only when Sources is 6 or more.',
      illustrate: false
    },
    'waveInterference.s6wavelength': {
      title: 'Source 6 Wavelength',
      description: 'Sets the distance between the ripples of source 6, in millimeters. Smaller values give tighter, denser rings. Only when Sources is 6 or more.',
      illustrate: false
    },
    'waveInterference.s6phase': {
      title: 'Source 6 Phase',
      description: 'Shifts the ripples of source 6, in degrees. It moves the rings in or out and changes how they line up with the other sources. Only when Sources is 6 or more.',
      illustrate: false
    },
    'waveInterference.s6amplitude': {
      title: 'Source 6 Amplitude',
      description: 'Sets the strength of source 6. At 0 it adds nothing in Add mode. Higher values let it dominate the pattern. Only when Sources is 6 or more.',
      illustrate: false
    },
    'waveInterference.s7x': {
      title: 'Source 7 X',
      description: 'Sets the horizontal position of source 7 as a percent of the page width inside the margins. 50% is the center. Ignored unless Source Layout is Manual. Only when Sources is 7 or more.',
      illustrate: false
    },
    'waveInterference.s7y': {
      title: 'Source 7 Y',
      description: 'Sets the vertical position of source 7 as a percent of the page height inside the margins. 50% is the center. Ignored unless Source Layout is Manual. Only when Sources is 7 or more.',
      illustrate: false
    },
    'waveInterference.s7wavelength': {
      title: 'Source 7 Wavelength',
      description: 'Sets the distance between the ripples of source 7, in millimeters. Smaller values give tighter, denser rings. Only when Sources is 7 or more.',
      illustrate: false
    },
    'waveInterference.s7phase': {
      title: 'Source 7 Phase',
      description: 'Shifts the ripples of source 7, in degrees. It moves the rings in or out and changes how they line up with the other sources. Only when Sources is 7 or more.',
      illustrate: false
    },
    'waveInterference.s7amplitude': {
      title: 'Source 7 Amplitude',
      description: 'Sets the strength of source 7. At 0 it adds nothing in Add mode. Higher values let it dominate the pattern. Only when Sources is 7 or more.',
      illustrate: false
    },
    'waveInterference.s8x': {
      title: 'Source 8 X',
      description: 'Sets the horizontal position of source 8 as a percent of the page width inside the margins. 50% is the center. Ignored unless Source Layout is Manual. Only when Sources is 8 or more.',
      illustrate: false
    },
    'waveInterference.s8y': {
      title: 'Source 8 Y',
      description: 'Sets the vertical position of source 8 as a percent of the page height inside the margins. 50% is the center. Ignored unless Source Layout is Manual. Only when Sources is 8 or more.',
      illustrate: false
    },
    'waveInterference.s8wavelength': {
      title: 'Source 8 Wavelength',
      description: 'Sets the distance between the ripples of source 8, in millimeters. Smaller values give tighter, denser rings. Only when Sources is 8 or more.',
      illustrate: false
    },
    'waveInterference.s8phase': {
      title: 'Source 8 Phase',
      description: 'Shifts the ripples of source 8, in degrees. It moves the rings in or out and changes how they line up with the other sources. Only when Sources is 8 or more.',
      illustrate: false
    },
    'waveInterference.s8amplitude': {
      title: 'Source 8 Amplitude',
      description: 'Sets the strength of source 8. At 0 it adds nothing in Add mode. Higher values let it dominate the pattern. Only when Sources is 8 or more.',
      illustrate: false
    },
    'waveInterference.s9x': {
      title: 'Source 9 X',
      description: 'Sets the horizontal position of source 9 as a percent of the page width inside the margins. 50% is the center. Ignored unless Source Layout is Manual. Only when Sources is 9 or more.',
      illustrate: false
    },
    'waveInterference.s9y': {
      title: 'Source 9 Y',
      description: 'Sets the vertical position of source 9 as a percent of the page height inside the margins. 50% is the center. Ignored unless Source Layout is Manual. Only when Sources is 9 or more.',
      illustrate: false
    },
    'waveInterference.s9wavelength': {
      title: 'Source 9 Wavelength',
      description: 'Sets the distance between the ripples of source 9, in millimeters. Smaller values give tighter, denser rings. Only when Sources is 9 or more.',
      illustrate: false
    },
    'waveInterference.s9phase': {
      title: 'Source 9 Phase',
      description: 'Shifts the ripples of source 9, in degrees. It moves the rings in or out and changes how they line up with the other sources. Only when Sources is 9 or more.',
      illustrate: false
    },
    'waveInterference.s9amplitude': {
      title: 'Source 9 Amplitude',
      description: 'Sets the strength of source 9. At 0 it adds nothing in Add mode. Higher values let it dominate the pattern. Only when Sources is 9 or more.',
      illustrate: false
    },
    'waveInterference.s10x': {
      title: 'Source 10 X',
      description: 'Sets the horizontal position of source 10 as a percent of the page width inside the margins. 50% is the center. Ignored unless Source Layout is Manual. Only when Sources is 10 or more.',
      illustrate: false
    },
    'waveInterference.s10y': {
      title: 'Source 10 Y',
      description: 'Sets the vertical position of source 10 as a percent of the page height inside the margins. 50% is the center. Ignored unless Source Layout is Manual. Only when Sources is 10 or more.',
      illustrate: false
    },
    'waveInterference.s10wavelength': {
      title: 'Source 10 Wavelength',
      description: 'Sets the distance between the ripples of source 10, in millimeters. Smaller values give tighter, denser rings. Only when Sources is 10 or more.',
      illustrate: false
    },
    'waveInterference.s10phase': {
      title: 'Source 10 Phase',
      description: 'Shifts the ripples of source 10, in degrees. It moves the rings in or out and changes how they line up with the other sources. Only when Sources is 10 or more.',
      illustrate: false
    },
    'waveInterference.s10amplitude': {
      title: 'Source 10 Amplitude',
      description: 'Sets the strength of source 10. At 0 it adds nothing in Add mode. Higher values let it dominate the pattern. Only when Sources is 10 or more.',
      illustrate: false
    },
    'waveInterference.s11x': {
      title: 'Source 11 X',
      description: 'Sets the horizontal position of source 11 as a percent of the page width inside the margins. 50% is the center. Ignored unless Source Layout is Manual. Only when Sources is 11 or more.',
      illustrate: false
    },
    'waveInterference.s11y': {
      title: 'Source 11 Y',
      description: 'Sets the vertical position of source 11 as a percent of the page height inside the margins. 50% is the center. Ignored unless Source Layout is Manual. Only when Sources is 11 or more.',
      illustrate: false
    },
    'waveInterference.s11wavelength': {
      title: 'Source 11 Wavelength',
      description: 'Sets the distance between the ripples of source 11, in millimeters. Smaller values give tighter, denser rings. Only when Sources is 11 or more.',
      illustrate: false
    },
    'waveInterference.s11phase': {
      title: 'Source 11 Phase',
      description: 'Shifts the ripples of source 11, in degrees. It moves the rings in or out and changes how they line up with the other sources. Only when Sources is 11 or more.',
      illustrate: false
    },
    'waveInterference.s11amplitude': {
      title: 'Source 11 Amplitude',
      description: 'Sets the strength of source 11. At 0 it adds nothing in Add mode. Higher values let it dominate the pattern. Only when Sources is 11 or more.',
      illustrate: false
    },
    'waveInterference.s12x': {
      title: 'Source 12 X',
      description: 'Sets the horizontal position of source 12 as a percent of the page width inside the margins. 50% is the center. Ignored unless Source Layout is Manual. Only when Sources is 12 or more.',
      illustrate: false
    },
    'waveInterference.s12y': {
      title: 'Source 12 Y',
      description: 'Sets the vertical position of source 12 as a percent of the page height inside the margins. 50% is the center. Ignored unless Source Layout is Manual. Only when Sources is 12 or more.',
      illustrate: false
    },
    'waveInterference.s12wavelength': {
      title: 'Source 12 Wavelength',
      description: 'Sets the distance between the ripples of source 12, in millimeters. Smaller values give tighter, denser rings. Only when Sources is 12 or more.',
      illustrate: false
    },
    'waveInterference.s12phase': {
      title: 'Source 12 Phase',
      description: 'Shifts the ripples of source 12, in degrees. It moves the rings in or out and changes how they line up with the other sources. Only when Sources is 12 or more.',
      illustrate: false
    },
    'waveInterference.s12amplitude': {
      title: 'Source 12 Amplitude',
      description: 'Sets the strength of source 12. At 0 it adds nothing in Add mode. Higher values let it dominate the pattern. Only when Sources is 12 or more.',
      illustrate: false
    },
  });
})();
