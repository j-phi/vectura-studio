// layer-effects 4C: every generic angle control in the algorithm panels is the shared DialSlider
// (dial + slider + chip), keeps its saved key and value, and commits one undoable history entry.
const { loadVecturaRuntime } = require('../helpers/load-vectura-runtime');

const FULL_STACK = { includeRenderer: true, includeUi: true, includeApp: true, includeMain: false, useIndexHtml: true };

describe('algorithm panels adopt DialSlider', () => {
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
  const fire = (el, type) => el.dispatchEvent(new window.Event(type, { bubbles: true }));

  test('angle def (wavetable Line Offset Angle) is a compass DialSlider, no legacy AngleDial', async () => {
    await setup('wavetable');
    const dial = dialFor('lineOffset');
    expect(dial).toBeTruthy();
    expect(dial.getAttribute('aria-valuemax')).toBe('360');
    expect(dial.closest('.algo-dial').querySelector('svg.angle-dial')).toBeNull();
    const slider = dial.closest('.mp-dial-row').querySelector('input[type="range"]');
    const before = layer().params.lineOffset;
    let pushes = 0;
    const orig = app.pushHistory.bind(app);
    app.pushHistory = (...a) => { pushes += 1; return orig(...a); };
    slider.value = '90';
    fire(slider, 'input');
    fire(slider, 'change');
    expect(layer().params.lineOffset).toBe(90);
    expect(pushes).toBe(1);
    expect(dial.getAttribute('aria-valuenow')).toBe('90');
    app.pushHistory = orig;
    app.undo();
    expect(app.engine.getActiveLayer().params.lineOffset).toBe(before);
  });

  test('degree range def (Terrain Rotate X, -180..180) is a signed compass dial', async () => {
    await setup('terrain', { perspectiveMode: 'free-3d' });
    const dial = dialFor('pitch');
    expect(dial).toBeTruthy();
    expect(dial.getAttribute('aria-valuemin')).toBe('-180');
    const slider = dial.closest('.mp-dial-row').querySelector('input[type="range"]');
    slider.value = '-45';
    fire(slider, 'input');
    fire(slider, 'change');
    expect(layer().params.pitch).toBe(-45);
    expect(dial.querySelector('.mp-dial-pin').style.getPropertyValue('--angle')).toBe('-45deg');
  });

  test('narrow degree range def (Rings Crack Width) is a range gauge and keeps fractional steps', async () => {
    await setup('rings', { crackCount: 3 });
    const dial = dialFor('crackSpread');
    expect(dial).toBeTruthy();
    expect(dial.dataset.dialMode).toBe('range');
    const slider = dial.closest('.mp-dial-row').querySelector('input[type="range"]');
    slider.value = '2.5';
    fire(slider, 'input');
    fire(slider, 'change');
    expect(layer().params.crackSpread).toBe(2.5);
  });

  test('mouse drag on the signed dial maps 270 deg to -90, Mirror 0..360 dials are unchanged', async () => {
    const { DialSlider } = (await loadVecturaRuntime(FULL_STACK).then((r) => { runtime = r; return r.window.Vectura.UI; }));
    expect(DialSlider.touchDialValue(350, 40, 'compass', 0, 360)).toBe(10);
    expect(DialSlider.touchDialValue(170, 40, 'compass', -180, 180)).toBe(-170);
    expect(DialSlider.touchDialValue(0, -10, 'compass')).toBe(355);
  });

  // control-consistency: a +-720 spin amount is a multi-turn compass dial. The slider spans the full range and
  // a drag round the dial keeps whole turns (it used to stay a plain slider because a dial wrapped at 360).
  test('a +-720 spin amount is a multi-turn compass dial that keeps whole turns', async () => {
    await setup('halftone');
    const dial = dialFor('dotSpinAmount');
    expect(dial).toBeTruthy();
    expect(dial.getAttribute('aria-valuemin')).toBe('-720');
    expect(dial.getAttribute('aria-valuemax')).toBe('720');
    expect(dial.dataset.dialMode || 'compass').toBe('compass');
    const { DialSlider } = window.Vectura.UI;
    expect(DialSlider.modeForDef({ type: 'range', min: -720, max: 720, displayUnit: '°' })).toBe('compass');
    // Bearing 30 near a current value of 400 is 390 (second turn), not 30; near -350 it is -330.
    expect(DialSlider.nearestTurn(30, 400, -720, 720)).toBe(390);
    expect(DialSlider.nearestTurn(30, -350, -720, 720)).toBe(-330);
    expect(DialSlider.nearestTurn(350, 715, -720, 720)).toBe(710);
    expect(DialSlider.nearestTurn(10, 715, -720, 720)).toBe(720); // clamped at the end of the span
    // Touch fine drag counts on past a full turn instead of wrapping.
    expect(DialSlider.touchDialValue(350, 40, 'compass', -720, 720)).toBe(370);
  });
});
