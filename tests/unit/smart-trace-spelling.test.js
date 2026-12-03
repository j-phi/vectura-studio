/* w2-image-c: American spelling in Smart Trace copy ("Centerline"); stored mode value stays 'centerline'. */
const fs = require('fs');
const path = require('path');
const read = (p) => fs.readFileSync(path.join(__dirname, '../..', p), 'utf8');

describe('smart trace spelling', () => {
  test('control label, description and preset name use Centerline', () => {
    const controls = read('src/ui/controls-registry.js');
    expect(controls).toMatch(/value: 'centerline', label: 'Centerline \(strokes\)'/);
    expect(controls).not.toMatch(/Centre-line/);
    const desc = read('src/config/descriptions.js');
    expect(desc).not.toMatch(/Centre-line/i);
    const preset = JSON.parse(read('user-presets/smartTrace/line-drawing-centerline.vectura'));
    expect(preset.name).toBe('Line Drawing, Centerline');
    expect(preset.layers[0].params.mode).toBe('centerline');
    expect(read('src/config/user-presets.js')).not.toMatch(/Centre-line/);
    expect(read('src/config/user-presets.js')).toMatch(/Line Drawing, Centerline/);
  });
});
