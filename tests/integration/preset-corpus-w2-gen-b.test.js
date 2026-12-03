/**
 * Whole-preset corpus canary for the wave 2 gen-b systems (differential growth, cellular mosaic). Kept in its own
 * file so the lane merges without touching the other corpus parts; tests/unit/preset-corpus-roster.test.js checks
 * every bundled system is covered exactly once.
 */
const { definePresetCorpusSuite } = require('../helpers/preset-corpus');

definePresetCorpusSuite('w2-gen-b', ['diffGrowth', 'cellMosaic']);
