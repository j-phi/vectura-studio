/**
 * Parameter info copy for "noise". See common.js for the entry schema.
 * Keys are '<type>.<paramId>' (noise rack params: 'noise.<key>').
 * Most Noise Rack controls use the 'wavetable.*' and 'topo.*' keys; see those files.
 */
(() => {
  const G = (typeof window !== 'undefined' ? window : globalThis);
  const Vectura = (G.Vectura = G.Vectura || {});
  const POLY = { lines: 16, lineStructure: 'horizontal', gap: 1, tilt: 0, lineOffset: 180, continuity: 'none' };
  const polygonLayer = { type: 'polygon', amplitude: 8, zoom: 0.02, polygonSides: 6, polygonRadius: 1.2 };
  Object.assign((Vectura.PARAM_INFO = Vectura.PARAM_INFO || {}), {
    'noise.polygonTileScale': {
      title: 'Tile Scale',
      description: 'Scales the polygon field before the shape is drawn. Higher values make the polygon smaller and the surrounding area larger.',
      illustrate: true,
      preview: {
        type: 'wavetable',
        base: POLY,
        noiseOverrides: polygonLayer,
        variants: [
          { label: 'Scale 0.7', overrides: { noiseOverrides: { polygonTileScale: 0.7 } } },
          { label: 'Scale 2', overrides: { noiseOverrides: { polygonTileScale: 2 } } },
        ],
      },
    },
    'noise.polygonTileShiftX': {
      title: 'Tile X-Shift',
      description: 'Moves the polygon sideways inside the noise field, in field units. 0 keeps it centered.',
      illustrate: false,
    },
    'noise.polygonTileShiftY': {
      title: 'Tile Y-Shift',
      description: 'Moves the polygon up or down inside the noise field, in field units. 0 keeps it centered.',
      illustrate: false,
    },
    'noise.waveSourceCount': {
      title: 'Sources',
      description: 'How many wave sources Point Waves places on the page, from 1 to 12. Each source sends out circular waves, and the waves add together.',
      illustrate: false,
      hidePreview: true,
    },
    'noise.waveSources': {
      title: 'Source List',
      description: 'Position, wavelength, phase and amplitude for each source. X and Y are percent of the drawable area and only apply to the Manual layout. Wavelength is in millimetres. Phase shifts the wave in degrees. Amplitude scales one source against the others.',
      illustrate: false,
      hidePreview: true,
    },
    'noise.waveArrangement': {
      title: 'Source Layout',
      description: 'Manual uses the X and Y of each source. Ring, Line and Grid place the sources by pattern around the page centre. Random scatters them with the noise seed.',
      illustrate: false,
    },
    'noise.waveArrangeRadius': {
      title: 'Layout Size',
      description: 'How far from the page centre the Ring, Line and Grid layouts reach, as a percent of half the shorter page side.',
      illustrate: false,
    },
    'noise.waveArrangeRotation': {
      title: 'Layout Rotation',
      description: 'Turns the placed sources about the page centre. It has no effect on one source in the centre.',
      illustrate: false,
    },
    'noise.waveJitter': {
      title: 'Placement Jitter',
      description: 'Moves each source a random distance from its place, up to this percent of the shorter page side. The noise seed picks the offsets.',
      illustrate: false,
    },
    'noise.waveform': {
      title: 'Waveform',
      description: 'Shape of each wave: Sine is smooth, Triangle has sharp crests, Square makes flat bands with hard edges, Saw ramps and drops.',
      illustrate: false,
    },
    'noise.waveAttenuation': {
      title: 'Attenuation',
      description: 'Fades each wave with distance from its source. 0% keeps the waves at full strength across the page. Higher values make each source a local ripple.',
      illustrate: false,
    },
  });
})();
