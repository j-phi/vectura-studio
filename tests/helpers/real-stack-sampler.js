/**
 * The real NoiseRack.createStackSampler, for unit tests that stub the rest of
 * NoiseRack with a mock. The stack loop is shared code (consolidation study
 * 5.6), so a mock must not re-implement it: it runs the real loop over the
 * mock's evaluator (pass it as opts.rack).
 */
const fs = require('fs');
const path = require('path');
const vm = require('vm');

let cached = null;
const realStackSampler = () => {
  if (cached) return cached;
  const filePath = path.resolve(__dirname, '../../src/core/noise-rack.js');
  const context = {
    window: { Vectura: { AlgorithmUtils: { clamp01: (v) => Math.max(0, Math.min(1, v)) } } },
    Math,
  };
  vm.createContext(context);
  vm.runInContext(fs.readFileSync(filePath, 'utf8'), context, { filename: filePath });
  cached = context.window.Vectura.NoiseRack.createStackSampler;
  return cached;
};

module.exports = { realStackSampler };
