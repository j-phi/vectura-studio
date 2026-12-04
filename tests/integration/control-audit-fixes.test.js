const { loadVecturaRuntime } = require('../helpers/load-vectura-runtime');
const { create: createSweep } = require('../helpers/control-sweep');

const FULL_STACK = {
  includeRenderer: true,
  includeUi: true,
  includeApp: true,
  includeMain: false,
  useIndexHtml: true,
};

/*
 * Punchlist w4 control audit: one regression test per broken control the sweep found
 * (docs/punchlist-w4/control-audit.md).
 */
describe('control audit fixes (w4)', () => {
  let runtime, window, document, app, sweep;

  beforeEach(async () => {
    runtime = await loadVecturaRuntime(FULL_STACK);
    ({ window, document } = runtime);
    window.app = new window.Vectura.App();
    app = window.app;
    window.Vectura.LiveGate.reset();
    sweep = createSweep(window);
  });
  afterEach(() => { runtime?.cleanup?.(); runtime = null; });

  const host = () => document.getElementById('dynamic-controls');
  const toggleFor = (label) => host().querySelector(`.sw-toggle[aria-label="${label}"] input[type="checkbox"]`)
    || Array.from(host().querySelectorAll('input[type="checkbox"]')).find((el) => el.closest('.sw-toggle')?.getAttribute('aria-label') === label);
  const selectFor = (label) => {
    const lab = Array.from(host().querySelectorAll('.control-label')).find((el) => el.textContent.trim() === label);
    return lab ? lab.closest('.mb-4').querySelector('select') : null;
  };
  const fire = (el, type) => el.dispatchEvent(new window.Event(type, { bubbles: true }));

  test('Curves toggle regenerates, so the generate-time curve fit follows it (lissajous)', () => {
    const layer = sweep.freshLayer('lissajous');
    expect(layer.params.curves).toBe(true);
    expect(layer.paths[0].meta && Array.isArray(layer.paths[0].meta.anchors)).toBe(true);
    const before = sweep.pathSig(layer);
    const cb = toggleFor('Curves');
    expect(cb).toBeTruthy();
    cb.checked = false;
    fire(cb, 'change');
    const live = app.engine.getActiveLayer();
    expect(live.params.curves).toBe(false);
    expect(sweep.pathSig(live)).not.toBe(before);
    expect(Array.isArray(live.paths[0].meta?.anchors)).toBe(false);
  });

  test('the Variation (Seed) slider spans every seed a new layer can get (cellMosaic)', () => {
    const layer = sweep.freshLayer('cellMosaic');
    layer.params.seed = 89789; // new layers roll 0..99999 (src/core/layer.js)
    app.ui.buildControls();
    const slider = host().querySelector('input[type="range"][aria-label="Variation (Seed)"]');
    expect(Number(slider.max)).toBeGreaterThanOrEqual(99999);
    expect(Number(slider.value)).toBe(89789);
  });

  test('numeric select options are stored as numbers, not snapped to the first option (isoVoxel)', () => {
    sweep.freshLayer('isoVoxel');
    const tone = selectFor('Top Face Tone');
    expect(tone).toBeTruthy();
    const full = Array.from(tone.options).find((o) => /Full/i.test(o.textContent));
    tone.value = full.value;
    fire(tone, 'change');
    const layer = app.engine.getActiveLayer();
    expect(layer.params.topFill).toBe(3);
    app.ui.buildControls(); // the rebuild used to snap "3" back to options[0]
    expect(layer.params.topFill).toBe(3);
    expect(selectFor('Top Face Tone').value).toBe('3');

    const pen = selectFor('Edge Pen');
    const other = Array.from(pen.options).find((o) => o.value !== pen.value);
    pen.value = other.value;
    fire(pen, 'change');
    app.ui.buildControls();
    expect(layer.params.outlinePen).toBe(Number(other.value)); // ISO_PENS values are numbers
  });

  test('Petal Designer opens on the populated band, so its per-ring sliders change the flower', () => {
    const layer = sweep.freshLayer('petalisDesigner');
    expect(Number(layer.params.innerCount ?? 0)).toBe(0);
    const before = sweep.pathSig(layer);
    // The visible Bloom slider (each band has its own card; only the active band's card is shown).
    const bloom = sweep.enumerate().find((c) => c.label === 'Bloom');
    expect(bloom).toBeTruthy();
    expect(bloom.el.closest('[data-petal-ring-params]').dataset.petalRingParams).toBe('outer');
    sweep.drive(bloom);
    expect(sweep.pathSig(app.engine.getActiveLayer())).not.toBe(before);
  });

  test('a Petal Designer edit keeps a five-digit seed', () => {
    const layer = sweep.freshLayer('petalisDesigner');
    layer.params.seed = 39536;
    app.ui.buildControls();
    sweep.drive(sweep.enumerate().find((c) => c.label === 'Bloom'));
    expect(app.engine.getActiveLayer().params.seed).toBe(39536);
  });

  test('Live off says it is paused until an edit is queued, then shows Pending changes', () => {
    const layer = sweep.freshLayer('cellMosaic');
    const gate = () => host().querySelector('.live-gate');
    const hint = () => gate().querySelector('.live-gate-hint');
    const btn = () => gate().querySelector('.live-gate-generate');
    expect(hint().hidden).toBe(true); // Live on: nothing to say
    gate().querySelector('.live-gate-switch').click();
    expect(hint().hidden).toBe(false);
    expect(hint().textContent).toMatch(/Generate/);
    expect(btn().disabled).toBe(true);
    expect(btn().title).toMatch(/Nothing to apply/);
    const before = sweep.pathSig(layer);
    const cells = host().querySelector('input[type="range"][aria-label="Cells"]');
    sweep.drive({ kind: 'range', el: cells });
    expect(sweep.pathSig(layer)).toBe(before); // held
    expect(hint().hidden).toBe(true);
    expect(gate().querySelector('.live-gate-pending').hidden).toBe(false);
    expect(btn().disabled).toBe(false);
    btn().click();
    expect(sweep.pathSig(app.engine.getActiveLayer())).not.toBe(before);
    expect(hint().hidden).toBe(false);
  });
});
