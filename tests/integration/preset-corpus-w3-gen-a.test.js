/**
 * Whole-preset corpus canary for the wave 3 gen-a systems (reaction diffusion, noise torus). Own file so the lane
 * merges without touching the other corpus parts; tests/unit/preset-corpus-roster.test.js checks every bundled
 * system is covered exactly once.
 */
const { definePresetCorpusSuite } = require('../helpers/preset-corpus');

definePresetCorpusSuite('w3-gen-a', ['reactionDiffusion', 'noiseTorus']);
