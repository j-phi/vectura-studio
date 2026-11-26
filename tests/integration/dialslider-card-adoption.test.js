// layer-effects W5 (POL): the last legacy angle dials (Pendula / Harmonograph pendulum Phase X/Y, Petalis
// shading Hatch Angle) are the shared DialSlider. Same saved keys and values, one undo per commit, the
// pendulum card's linked views (mini trace, pads) still refresh, disabled cards stay inert.
const { loadVecturaRuntime } = require('../helpers/load-vectura-runtime');

const FULL_STACK = { includeRenderer: true, includeUi: true, includeApp: true, includeMain: false, useIndexHtml: true };

describe('pendulum and petalis shading angles are the shared DialSlider', () => {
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
  const fire = (el, type) => el.dispatchEvent(new window.Event(type, { bubbles: true }));
  const sliderOf = (dial) => dial.closest('.mp-dial-row').querySelector('input[type="range"]');
  const commit = (slider, v) => { slider.value = String(v); fire(slider, 'input'); fire(slider, 'change'); };
  const countHistory = () => {
    const state = { n: 0 };
    const orig = app.pushHistory.bind(app);
    app.pushHistory = (...a) => { state.n += 1; return orig(...a); };
    return state;
  };

  for (const type of ['pendula', 'harmonograph']) {
    test(`${type}: pendulum Phase X / Phase Y are compass DialSliders; no legacy dial remains`, async () => {
      await setup(type);
      const card = document.querySelector('#dynamic-controls .pendulum-card');
      expect(card).toBeTruthy();
      expect(card.querySelector('svg.angle-dial')).toBeNull();
      expect(card.querySelector('.angle-ctrl')).toBeNull();
      for (const key of ['phaseX', 'phaseY']) {
        const dial = card.querySelector(`.mp-dial[data-dial-param="${key}"]`);
        expect(dial, key).toBeTruthy();
        expect(dial.getAttribute('aria-valuemin')).toBe('0');
        expect(dial.getAttribute('aria-valuemax')).toBe('360');
        // The card's own label (with the (i) button) is the only label; the dial row's is hidden by CSS class.
        expect(dial.closest('.pendulum-control').querySelector('.fx-dial-slot')).toBeTruthy();
      }
    });
  }

  test('pendulum Phase X commits one undoable value under the same key and refreshes the linked phase pad', async () => {
    await setup('pendula');
    const pend = layer().params.pendulums[0];
    const before = pend.phaseX;
    const card = document.querySelector('#dynamic-controls .pendulum-card');
    let redraws = 0;
    const padEl = card.querySelector('.pad-phase');
    expect(padEl).toBeTruthy();
    const origRedraw = padEl._redraw;
    padEl._redraw = (...a) => { redraws += 1; return origRedraw && origRedraw(...a); };
    const h = countHistory();
    const dial = card.querySelector('.mp-dial[data-dial-param="phaseX"]');
    const target = before === 200 ? 100 : 200;
    commit(sliderOf(dial), target);
    expect(layer().params.pendulums[0].phaseX).toBe(target);
    expect(h.n).toBe(1);
    expect(redraws).toBeGreaterThan(0);
    expect(dial.getAttribute('aria-valuenow')).toBe(String(target));
    app.undo();
    expect(layer().params.pendulums[0].phaseX).toBe(before);
  });

  test('a disabled pendulum keeps its Phase dials inert', async () => {
    await setup('pendula');
    layer().params.pendulums[0].enabled = false;
    app.ui.buildControls();
    const card = document.querySelector('#dynamic-controls .pendulum-card');
    const dial = card.querySelector('.mp-dial[data-dial-param="phaseX"]');
    expect(dial.getAttribute('aria-disabled')).toBe('true');
    expect(dial.tabIndex).toBe(-1);
    expect(sliderOf(dial).disabled).toBe(true);
  });

  // The shipped registry has no `shadingList` def (the Petal Designer is the live shading UI), but the panel
  // still builds one when a def asks for it, so the migrated control is exercised by injecting the def.
  const withShadingList = () => {
    const defs = window.Vectura.UI.CONTROL_DEFS.petalisDesigner;
    if (!defs.some((d) => d.type === 'shadingList')) defs.push({ type: 'shadingList' });
  };
  const setupPetalis = async (params) => {
    runtime = await loadVecturaRuntime(FULL_STACK);
    ({ window, document } = runtime);
    withShadingList();
    window.app = new window.Vectura.App();
    app = window.app;
    app.engine.addLayer('petalisDesigner');
    Object.assign(app.engine.getActiveLayer().params, params);
    app.ui.renderLayers();
    app.ui.buildControls();
  };
  const shading = (over = {}) => ({ id: 'shade-1', enabled: true, type: 'radial', lineType: 'solid', angle: 30, ...over });

  test('petalis shading Hatch Angle is a compass DialSlider (as the old AngleDial was) and round-trips a negative value in one undo', async () => {
    await setupPetalis({ shadings: [shading()] });
    const card = document.querySelector('#dynamic-controls [data-shading-id="shade-1"]');
    expect(card).toBeTruthy();
    expect(card.querySelector('svg.angle-dial')).toBeNull();
    const dial = card.querySelector('.mp-dial[data-dial-param="angle"]');
    expect(dial).toBeTruthy();
    expect(dial.dataset.dialMode || 'compass').toBe('compass');
    expect(dial.getAttribute('aria-valuemin')).toBe('-90');
    expect(dial.getAttribute('aria-valuemax')).toBe('90');
    expect(dial.getAttribute('aria-valuenow')).toBe('30');
    const h = countHistory();
    commit(sliderOf(dial), -45);
    expect(layer().params.shadings[0].angle).toBe(-45);
    expect(h.n).toBe(1);
    app.undo();
    expect(layer().params.shadings[0].angle).toBe(30);
  });

  test('a disabled petalis shading keeps its Hatch Angle dial inert', async () => {
    await setupPetalis({ shadings: [shading({ enabled: false })] });
    const dial = document.querySelector('#dynamic-controls [data-shading-id="shade-1"] .mp-dial[data-dial-param="angle"]');
    expect(dial).toBeTruthy();
    expect(dial.getAttribute('aria-disabled')).toBe('true');
    expect(sliderOf(dial).disabled).toBe(true);
  });

  // Review P2-5: the Horizon Noise Dampening drawing keeps the wave full outside the center band and calms it only
  // inside, sizes the band from Width (default 28) and softens its edges with Edge Softness.
  test('Horizon Noise Dampening drawing follows the band: calm only inside, width and softness drive it', async () => {
    await setup('horizon', { centerNoiseDampening: 100 });
    const pic = () => document.querySelector('#dynamic-controls .algo-band-pic');
    const rects = () => Array.from(pic().querySelectorAll('rect')).map((r) => Number(r.getAttribute('width')));
    const lineYs = () => {
      const d = pic().querySelector('.algo-band-line').getAttribute('d');
      return d.split('L').map((seg) => Number(seg.replace('M', '').split(' ')[1]));
    };
    const ghostYs = () => pic().querySelector('.algo-band-ghost').getAttribute('d').split('L').map((seg) => Number(seg.replace('M', '').split(' ')[1]));
    // Default Width 28 => band 33.6 units wide of 120 (no softness: one rect).
    expect(rects()).toHaveLength(1);
    expect(rects()[0]).toBeCloseTo(33.6, 1);
    const line = lineYs(); const ghost = ghostYs();
    expect(line[0]).toBe(ghost[0]);                 // x = 0, outside the band: undamped
    expect(line[line.length - 1]).toBe(ghost[ghost.length - 1]);
    const midIdx = 30;                                // x = 60, the band center
    expect(Math.abs(line[midIdx] - 10)).toBeLessThan(Math.abs(ghost[midIdx] - 10) || 1);
    // Width and softness change the drawing.
    layer().params.centerWidth = 60; layer().params.centerSoftness = 50;
    app.ui.buildControls();
    expect(rects()).toHaveLength(2);
    expect(Math.max(...rects())).toBeCloseTo(72, 1);
    expect(Math.min(...rects())).toBeCloseTo(36, 1);
  });
});
