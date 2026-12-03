/**
 * Whole-preset corpus canary for the wave 3 gen-c system (Code layer). Its own file so the lane merges without
 * touching the other corpus parts; tests/unit/preset-corpus-roster.test.js checks every bundled system is covered once.
 * jsdom has no Web Worker, so codeSketch presets pass through the corpus as empty-by-design (see EMPTY_BY_DESIGN).
 */
const { definePresetCorpusSuite } = require('../helpers/preset-corpus');

definePresetCorpusSuite('w3-gen-c', ['codeSketch']);
