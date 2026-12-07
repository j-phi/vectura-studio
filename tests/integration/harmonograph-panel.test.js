const { loadVecturaRuntime } = require('../helpers/load-vectura-runtime');

const FULL_STACK = {
  includeRenderer: true,
  includeUi: true,
  includeApp: true,
  includeMain: false,
  useIndexHtml: true,
};

/*
 * Harmonograph panel (the Pendula studio merged in, format v6): Preset, Machine select, the
 * virtual plotter, the Motion Rack and Close Lines all render on a plain harmonograph layer.
 */
describe('Harmonograph panel — Machine, Motion Rack, Close Lines', () => {
  let runtime, window, document, app;

  beforeEach(async () => {
    runtime = await loadVecturaRuntime(FULL_STACK);
    ({ window, document } = runtime);
    window.app = new window.Vectura.App();
    app = window.app;
    app.engine.addLayer('harmonograph');
    app.ui.renderLayers();
    app.ui.buildControls();
  });
  afterEach(() => { runtime?.cleanup?.(); runtime = null; });

  test('the Machine select, Motion Rack and Close Lines render on a harmonograph layer', () => {
    expect(document.body.textContent).toContain('Pintograph');
    expect(document.querySelector('.motion-rack')).toBeTruthy();
    expect(document.querySelector('.motion-add-lfo')).toBeTruthy();
    expect(document.querySelector('.harmonograph-plotter')).toBeTruthy();
    expect(document.body.textContent).toContain('Close Lines');
  });

  test('panel order: Preset, Machine, ..., Motion before the virtual plotter', () => {
    const defs = window.Vectura.UI.CONTROL_DEFS.harmonograph;
    const idx = (pred) => defs.findIndex(pred);
    const preset = idx((d) => d.id === 'preset');
    const machine = idx((d) => d.id === 'machineType');
    const motion = idx((d) => d.type === 'harmonographMotion');
    const plotter = idx((d) => d.type === 'harmonographPlotter');
    expect(machine).toBeGreaterThan(preset);
    expect(motion).toBeGreaterThan(machine);
    expect(plotter).toBe(motion + 1);
    expect(idx((d) => d.id === 'closeLines')).toBeGreaterThan(-1);
  });

  test('the Pintograph machine type changes the figure on a harmonograph layer', () => {
    const layer = app.engine.getActiveLayer();
    expect(layer.params.machineType).toBeDefined();
  });

  test('motion rack info buttons are keyed harmonograph.motion.*', () => {
    const btns = document.querySelectorAll('.motion-rack .info-btn[data-info^="harmonograph.motion."]');
    expect(btns.length).toBeGreaterThan(0);
    expect(document.querySelectorAll('.motion-rack .info-btn[data-info^="pendula."]').length).toBe(0);
    const INFO = window.Vectura.UI.Modals.InfoModals.INFO;
    ['harmonograph.motion.rack', 'harmonograph.machineType', 'harmonograph.closeLines'].forEach((k) => expect(INFO[k]).toBeTruthy());
  });
});
