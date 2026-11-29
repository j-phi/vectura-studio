// Dial regression: every `angle` param is a compass dial (0 at the top, clockwise) like the old AngleDial, so the
// needle and a click give the value main gave; the half-circle gauge is an explicit opt-in. A fractional step
// keeps its decimals in the value box (phyllotaxis golden angle 137.5, not 138).
const { loadVecturaRuntime } = require('../helpers/load-vectura-runtime');

const FULL_STACK = { includeRenderer: true, includeUi: true, includeApp: true, includeMain: false, useIndexHtml: true };

describe('angle dials are compass dials', () => {
  let runtime; let window; let document; let app;
  const setup = async (type, params = {}) => {
    runtime = await loadVecturaRuntime(FULL_STACK);
    ({ window, document } = runtime);
    window.app = new window.Vectura.App();
    app = window.app;
    app.engine.addLayer(type);
    Object.assign(app.engine.getActiveLayer().params, params);
    app.ui.renderLayers();
    app.ui.buildControls();
  };
  afterEach(() => { runtime?.cleanup?.(); runtime = null; });
  const layer = () => app.engine.getActiveLayer();
  const dialFor = (param) => document.querySelector(`#dynamic-controls .mp-dial[data-dial-param="${param}"]`);
  const press = (dial, x, y) => {
    dial.getBoundingClientRect = () => ({ left: 0, top: 0, width: 50, height: 50, right: 50, bottom: 50 });
    dial.setPointerCapture = () => {};
    const ev = (type) => { const e = new window.MouseEvent(type, { bubbles: true, cancelable: true, clientX: x, clientY: y }); e.pointerId = 1; e.pointerType = 'mouse'; return e; };
    dial.dispatchEvent(ev('pointerdown'));
    dial.dispatchEvent(ev('pointerup'));
  };

  test('rings Weave Angle (0..180) points at its angle: 30 deg is 30deg from the top', async () => {
    await setup('rings', { barkRings: 3, barkType: 'woven', barkWeaveAngle: 30 });
    const dial = dialFor('barkWeaveAngle');
    expect(dial).toBeTruthy();
    expect(dial.dataset.dialMode || 'compass').toBe('compass');
    expect(dial.querySelector('.mp-dial-pin').style.getPropertyValue('--angle')).toBe('30deg');
  });

  test('a click stores what the old AngleDial stored: top 0, right 90, bottom 180, far side to the nearest edge', async () => {
    await setup('rings', { barkRings: 3, barkType: 'woven', barkWeaveAngle: 30 });
    const dial = dialFor('barkWeaveAngle');
    const cases = [[25, 0, 0], [50, 25, 90], [25, 50, 180], [0, 25, 0], [46, 46, 135]];
    for (const [x, y, want] of cases) {
      press(dial, x, y);
      expect(layer().params.barkWeaveAngle).toBe(want);
      press(dial, 50, 25); // move away so the next press is a change
    }
  });

  test('a signed -90..90 angle (halftone grid angle) saturates the far side to the nearest edge', async () => {
    await setup('halftone');
    const dial = dialFor('gridAngle');
    expect(dial).toBeTruthy();
    press(dial, 0, 25);
    expect(layer().params.gridAngle).toBe(-90);
    press(dial, 50, 25);
    expect(layer().params.gridAngle).toBe(90);
    press(dial, 25, 0);
    expect(layer().params.gridAngle).toBe(0);
  });

  test('def.dialMode "range" is the only way onto the gauge for an angle def', async () => {
    const { DialSlider } = (await loadVecturaRuntime(FULL_STACK).then((r) => { runtime = r; return r.window.Vectura.UI; }));
    expect(DialSlider.wrapToDomain(270, 0, 180)).toBe(0);
    expect(DialSlider.wrapToDomain(225, -90, 90)).toBe(-90);
    expect(DialSlider.wrapToDomain(135, -90, 90)).toBe(90);
    expect(DialSlider.wrapToDomain(370, 0, 360)).toBe(10);
    expect(DialSlider.touchDialValue(170, 40, 'compass', 0, 180)).toBe(180);
  });

  test('phyllotaxis Angle 137.5 keeps its decimal in the value box and on a focus + Enter commit', async () => {
    await setup('phylla');
    const dial = dialFor('angleStr');
    expect(dial).toBeTruthy();
    const chip = dial.closest('.mp-dial-row').querySelector('.slider-val');
    expect(chip.value).toBe('137.5°');
    chip.dispatchEvent(new window.Event('focus'));
    chip.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
    expect(layer().params.angleStr).toBe(137.5);
    expect(chip.value).toBe('137.5°');
    chip.value = '137.55°';
    chip.dispatchEvent(new window.Event('blur'));
    expect(layer().params.angleStr).toBe(137.55);
  });

  test('whole-degree sliders and fractional percent sliders format as before / with decimals', async () => {
    const { PairedSlider } = (await loadVecturaRuntime(FULL_STACK).then((r) => { runtime = r; return r.window.Vectura.UI; }));
    expect(PairedSlider.chipFmtFor('deg', 1).format(29.6)).toBe('30°');
    expect(PairedSlider.chipFmtFor('deg', 0.01).format(137.5)).toBe('137.5°');
    expect(PairedSlider.chipFmtFor('pct', 0.5).format(12.5)).toBe('12.5%');
    expect(PairedSlider.chipFmtFor('pct', 1).format(12.5)).toBe('13%');
    expect(PairedSlider.chipFmtFor('scale', 0.05).format(1.25)).toBe('1.25×');
  });
});
