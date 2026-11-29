/*
 * Loads DOM-free core modules (IIFEs that register on window.Vectura) into a fresh vm context.
 * Returns the context's `Vectura` namespace. Used by the Wave 0 foundation tests.
 */
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.resolve(__dirname, '../..');

const loadFoundationModules = (files, extra = {}) => {
  const sandbox = { console, setTimeout, clearTimeout, queueMicrotask, ...extra };
  sandbox.window = sandbox;
  sandbox.globalThis = sandbox;
  vm.createContext(sandbox);
  files.forEach((rel) => {
    vm.runInContext(fs.readFileSync(path.join(ROOT, rel), 'utf8'), sandbox, { filename: rel });
  });
  return sandbox.Vectura;
};

module.exports = { loadFoundationModules };
