/** Whole-preset corpus canary for the wave 3 gen-e system (Conformal grid). Own file so it merges cleanly. */
const { definePresetCorpusSuite } = require('../helpers/preset-corpus');

definePresetCorpusSuite('w3-gen-e', ['conformal']);
