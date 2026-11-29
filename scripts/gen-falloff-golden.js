#!/usr/bin/env node
// Regenerates tests/fixtures/falloff/wavetable-dampening-golden.json.
// Run ONLY when wavetable dampening output is meant to change; the parity
// test (tests/integration/wavetable-dampening-parity.test.js) pins it.
const fs = require('fs');
const path = require('path');
const { computeGolden } = require('../tests/helpers/wavetable-dampening-grid');

computeGolden().then((golden) => {
  const file = path.join(__dirname, '..', 'tests', 'fixtures', 'falloff', 'wavetable-dampening-golden.json');
  fs.writeFileSync(file, `${JSON.stringify(golden, null, 1)}\n`);
  console.log(`wrote ${Object.keys(golden).length} cases to ${file}`);
});
