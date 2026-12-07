const { loadVecturaRuntime } = require('../helpers/load-vectura-runtime');

const wait = (ms = 80) => new Promise((r) => setTimeout(r, ms));

// The Noise displace rack builds ONE noise field (all noises sampled at the original point, combined by
// blend). It is framed as "Noise field", and Blend shows only where it changes the result: never on the
// first enabled noise (combineBlend ignores it) and never with a single noise. Algorithm racks keep today's look.
describe('Noise displace rack framing (Noise field, effective Blend only)', () => {
  let runtime; let app; let engine; let doc; let win; let id; let eid;
  const effect = () => engine.getLayerById(id).effects.find((e) => e.id === eid);
  const noises = () => effect().params.noises;
  const rack = () => doc.querySelector('#left-section-effects .fx-noise-rack');
  const cards = () => Array.from(rack().querySelectorAll('.noise-card'));
  const hasBlend = (el) => Array.from(el.querySelectorAll('select')).some((s) => Array.from(s.options).some((o) => o.value === 'multiply'));
  const blendFlags = () => cards().map(hasBlend);

  beforeEach(async () => {
    runtime = await loadVecturaRuntime({ includeRenderer: true, includeUi: true, includeApp: true, useIndexHtml: true });
    win = runtime.window; doc = win.document;
    win.app = new win.Vectura.App();
    await wait();
    app = win.app; engine = app.engine;
    id = engine.addLayer('harmonograph');
    engine.activeLayerId = id;
    app.renderer.setSelection([id], id);
    app.ui.buildControls();
    app.ui.effects.run('add', { ownerIds: [id], type: 'noise' });
    await wait();
    eid = engine.getLayerById(id).effects[0].id;
    doc.getElementById('fx-tab-effects').click();
    app.ui.effects.select(id, eid);
    await wait();
  });
  afterEach(() => { app.ui.effects.dispose && app.ui.effects.dispose(); runtime.cleanup(); });

  it('uses the Noise field header and the Combine add button', () => {
    expect(rack().querySelector('.noise-stack-label').textContent.trim()).toBe('Noise field');
    expect(rack().querySelector('.mp-stack-count').textContent.trim()).toBe('1');
    expect(rack().querySelector('.noise-add').textContent.trim()).toBe('Combine with another noise');
  });

  it('hides Blend with one noise, shows it on noise 2 only, hides it again after delete', async () => {
    expect(blendFlags()).toEqual([false]);
    rack().querySelector('.noise-add').click();
    await wait();
    expect(blendFlags()).toEqual([false, true]);
    expect(noises()[0].blend).toBeTruthy(); // hiding never edits saved params
    rack().querySelector('.noise-card:nth-child(2) .noise-delete').click();
    await wait();
    expect(noises()).toHaveLength(1);
    expect(blendFlags()).toEqual([false]);
  });

  it('follows reorder and toggle: the first enabled noise never shows Blend', async () => {
    rack().querySelector('.noise-add').click();
    await wait();
    rack().querySelector('.noise-add').click();
    await wait();
    expect(blendFlags()).toEqual([false, true, true]);
    // Disable the first noise: noise 2 now acts first, so only noise 3 matters.
    cards()[0].querySelector('[data-act="toggle"]').click();
    await wait();
    expect(blendFlags()).toEqual([false, false, true]);
    cards()[0].querySelector('[data-act="toggle"]').click();
    await wait();
    expect(blendFlags()).toEqual([false, true, true]);
  });
});

describe('Algorithm noise racks keep their labels and Blend', () => {
  let runtime; let app; let engine; let doc; let win;
  beforeEach(async () => {
    runtime = await loadVecturaRuntime({ includeRenderer: true, includeUi: true, includeApp: true, useIndexHtml: true });
    win = runtime.window; doc = win.document;
    win.app = new win.Vectura.App();
    await wait();
    app = win.app; engine = app.engine;
  });
  afterEach(() => { runtime.cleanup(); });

  it('Flowfield shows Noise stack, Add noise, and Blend on its first noise', async () => {
    const id = engine.addLayer('flowfield');
    engine.activeLayerId = id;
    app.renderer.setSelection([id], id);
    app.ui.buildControls();
    await wait();
    const list = doc.querySelector('.noise-list:not(.fx-noise-list)');
    expect(list).toBeTruthy();
    expect(list.querySelector('.noise-stack-label').textContent.trim()).toBe('Noise Stack');
    expect(list.querySelector('.noise-add').textContent.trim()).toBe('Add noise');
    const first = list.querySelector('.noise-card');
    const blend = Array.from(first.querySelectorAll('select')).some((s) => Array.from(s.options).some((o) => o.value === 'multiply'));
    expect(blend).toBe(true);
  });
});
