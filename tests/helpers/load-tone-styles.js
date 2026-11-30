/*
 * Loads the tone foundation modules plus the tone styles under src/core/tone/styles/ (flow, dots, scribble,
 * stipple) into a fresh vm context. Returns the context's `Vectura` namespace, with a few synthetic ToneMap
 * builders for tests.
 */
const { loadFoundationModules } = require('./load-foundation-modules');

const STYLE_FILES = [
  'src/core/tone/styles/flow.js',
  'src/core/tone/styles/dots.js',
  'src/core/tone/styles/stipple.js',
  'src/core/tone/styles/scribble.js',
];

const loadToneStyles = () => {
  const V = loadFoundationModules([
    'src/core/rng.js',
    'src/config/fields.js', 'src/core/fields/field-map.js',
    'src/core/algorithms/image-source-util.js',
    'src/config/tone.js', 'src/core/tone/tone-map.js', 'src/core/tone/stroke-styles.js',
    ...STYLE_FILES,
  ]);
  return V;
};

// RGBA ImageData-like from a luminance function f(u, v) in 0..1 (u,v are 0..1 across the image).
const imageFrom = (w, h, f) => {
  const data = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const v = Math.round(255 * Math.max(0, Math.min(1, f(x / (w - 1), y / (h - 1)))));
    const i = (y * w + x) * 4; data[i] = data[i + 1] = data[i + 2] = v; data[i + 3] = 255;
  }
  return { width: w, height: h, data };
};
// Horizontal gradient, black (left) to white (right).
const gradientImage = (w = 128, h = 64) => imageFrom(w, h, (u) => u);
// Dark disc (radius 0.3 of the width) centred, on white.
const discImage = (w = 128, h = 128) => imageFrom(w, h, (u, v) => (Math.hypot(u - 0.5, v - 0.5) < 0.3 ? 0.05 : 1));
// Shaded sphere: bright at upper left.
const sphereImage = (w = 160, h = 160) => imageFrom(w, h, (u, v) => {
  const x = (u - 0.5) * 2; const y = (v - 0.5) * 2; const r2 = x * x + y * y;
  if (r2 > 0.8) return 1;
  const z = Math.sqrt(1 - r2 / 0.8 * 0.8);
  const l = Math.max(0, (-x * 0.5 - y * 0.5 + z * 0.7));
  return 0.12 + 0.88 * Math.min(1, l);
});

module.exports = { loadToneStyles, imageFrom, gradientImage, discImage, sphereImage, STYLE_FILES };
