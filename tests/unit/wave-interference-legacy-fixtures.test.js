/*
 * The legacy Wave Interference fixtures (tests/fixtures/wave-interference-legacy) are the parity target for the
 * Wave Interference -> Topo merge (tests/integration/wave-interference-to-topo.test.js). They were captured from the
 * removed generator, so this only checks that they are intact: six files, each within 250 KB, with params and paths.
 */
const fs = require('fs');
const path = require('path');
const { pathsFromFlat, totalLength } = require('../helpers/point-cloud-distance');

const dir = path.join(__dirname, '../fixtures/wave-interference-legacy');
const files = fs.readdirSync(dir).filter((f) => f.endsWith('.json')).sort();

describe('legacy Wave Interference fixtures', () => {
  test('default plus the five shipped presets are captured, each within 250 KB', () => {
    expect(files).toEqual([
      'waveinterference-default.json', 'waveinterference-moire-pair.json', 'waveinterference-pond-drops.json',
      'waveinterference-ring-of-six.json', 'waveinterference-standing-lattice.json', 'waveinterference-triangle-grid.json',
    ]);
    files.forEach((f) => expect(fs.statSync(path.join(dir, f)).size).toBeLessThanOrEqual(250 * 1024));
  });

  test.each(files)('%s holds the capture bounds, the old params and non-empty paths', (f) => {
    const fx = JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8'));
    expect(fx._capture.bounds).toEqual({ width: 210, height: 297, m: 20, dW: 170, dH: 257, truncate: false });
    expect(fx._capture.spacingMm).toBeGreaterThan(0);
    expect(fx.params.sourceCount).toBeGreaterThanOrEqual(2);
    const paths = pathsFromFlat(fx.paths, fx._capture.coordScale);
    expect(paths.length).toBeGreaterThan(50);
    expect(totalLength(paths)).toBeGreaterThan(1000);
  });
});
