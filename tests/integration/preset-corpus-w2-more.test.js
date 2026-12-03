/**
 * Whole-preset corpus canary for the remaining wave 2 systems (marbling, radial rays, scale tessellation, smart
 * trace). Own file so it merges without touching the other corpus parts; tests/unit/preset-corpus-roster.test.js
 * checks every bundled system is covered exactly once.
 */
const { definePresetCorpusSuite } = require('../helpers/preset-corpus');

definePresetCorpusSuite('w2-more', ['marbling', 'radialRays', 'scaleTess', 'smartTrace']);
