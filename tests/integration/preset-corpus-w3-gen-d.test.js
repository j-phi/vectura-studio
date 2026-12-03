/** Whole-preset corpus canary for the wave 3 gen-d system (Isometric voxel). Own file so it merges cleanly. */
const { definePresetCorpusSuite } = require('../helpers/preset-corpus');

definePresetCorpusSuite('w3-gen-d', ['isoVoxel']);
